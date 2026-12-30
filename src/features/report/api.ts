import { refreshAuthSessionSingleFlight } from '@/lib/api/client';
import {
  API_BASE_URL,
  API_PREFIX,
  createRequestId,
  createUuid as createSharedUuid,
  DEFAULT_TIMEOUT_MS,
  isApiConfigured,
} from '@/lib/api/config';
import {
  clearAuthSessionIfGeneration,
  getAuthGeneration,
  getMemoryAuthSession,
  isIsoExpired,
  loadAuthSession,
  subscribeAuthSession,
  type SessionType,
} from '@/lib/api/token-store';
import {
  getReportErrorMessage,
  ReportApiError,
  type ApiErrorBody,
} from './errors';
import {
  extractTenantCodeFromScopedId,
  getTenantDisplayName,
  isValidBikeNo,
  isValidTenantCode,
} from './tenants';
import type {
  CreateReportRequest,
  CreateReportResponseData,
  CreateReportResult,
  ListMyReportsParams,
  ListMyReportsResponse,
  MultiTenantReportsResult,
  MyReportDetail,
  MyReportSummary,
  ReportStatus,
  ReportType,
  TenantLoadFailure,
} from './types';

/**
 * Report API 클라이언트 (API-RPT-01, API-RPT-02, API-RPT-03)
 * 기준: MoDuTa/backend@c50a764 docs/report/Report_API명세서.md, docs/공통_API·DB규격.md
 *
 * 공통 토큰 저장소(`src/lib/api/token-store.ts`)와 단일 락 토큰 재발급(`refreshAuthSessionSingleFlight`)을
 * 그대로 사용해 모바일(SecureStore)·웹(AsyncStorage)·비자동로그인(메모리) 세션과 401 재발급을 일관 처리한다.
 */

export type ReportSessionType = SessionType;

type PersistedAuthSession = {
  accessToken: string;
  accessExpiresAt?: string;
  sessionAbsoluteExpiresAt?: string;
  sessionType?: ReportSessionType;
};

export function isReportApiConfigured(): boolean {
  return isApiConfigured();
}

export const subscribeReportAuth = subscribeAuthSession;

function buildUrl(path: string, query?: Record<string, string | number | undefined>): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = `${API_BASE_URL}${API_PREFIX}${normalized}`;
  if (!query) return base;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') {
      search.append(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `${base}?${qs}` : base;
}

export function createUuid(): string {
  return createSharedUuid();
}

export function createReportIdempotencyKey(): string {
  return createSharedUuid();
}

export async function loadStoredReportAuth(): Promise<PersistedAuthSession | null> {
  const session = getMemoryAuthSession() ?? (await loadAuthSession());
  if (!session || !session.accessToken.trim()) {
    return null;
  }
  return {
    accessToken: session.accessToken,
    accessExpiresAt: session.accessExpiresAt,
    sessionAbsoluteExpiresAt: session.sessionAbsoluteExpiresAt,
    sessionType: session.sessionType,
  };
}

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const seconds = Number(headerValue.trim());
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

async function executeReportFetch<TEnvelope>(params: {
  path: string;
  method?: 'GET' | 'POST';
  tenantId: string;
  accessToken: string;
  idempotencyKey?: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  timeoutMs?: number;
}): Promise<{ status: number; envelope: TEnvelope }> {
  if (!isReportApiConfigured()) {
    throw new ReportApiError({
      status: 0,
      code: 'API_NOT_CONFIGURED',
      message: 'API 서버 주소가 설정되지 않았습니다.',
      isNetworkError: true,
    });
  }

  if (!isValidTenantCode(params.tenantId)) {
    throw new ReportApiError({
      status: 400,
      code: 'RPT_TENANT_MISMATCH',
      message: '유효한 지자체 번호(001~999)가 필요합니다.',
    });
  }

  const controller = new AbortController();
  const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${params.accessToken}`,
    'X-Tenant-ID': params.tenantId,
    'X-Request-ID': createRequestId(),
  };

  if (params.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (params.idempotencyKey) {
    headers['Idempotency-Key'] = params.idempotencyKey;
  }

  try {
    let response: Response;
    try {
      response = await fetch(buildUrl(params.path, params.query), {
        method: params.method ?? 'GET',
        headers,
        body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      const isTimeout = timedOut || (err instanceof Error && err.name === 'AbortError');
      throw new ReportApiError({
        status: 0,
        code: isTimeout ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
        message: isTimeout ? '요청 시간이 초과되었습니다.' : '네트워크 연결에 실패했습니다.',
        isNetworkError: true,
        isTimeout,
      });
    }

    const retryAfterSeconds = parseRetryAfter(response.headers.get('Retry-After'));
    const contentType = response.headers.get('Content-Type') ?? '';
    const isJson = contentType.includes('application/json');

    let parsedBody: unknown = null;
    if (isJson) {
      try {
        parsedBody = await response.json();
      } catch (err) {
        if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
          throw new ReportApiError({
            status: 0,
            code: 'CLIENT_TIMEOUT',
            message: '요청 시간이 초과되었습니다.',
            isNetworkError: true,
            isTimeout: true,
          });
        }
        parsedBody = null;
      }
    }

    if (!response.ok) {
      const errBody = (parsedBody && typeof parsedBody === 'object' ? parsedBody : {}) as ApiErrorBody;
      throw new ReportApiError({
        status: response.status,
        code:
          errBody.code ??
          (response.status === 401
            ? 'GWY_AUTH_REQUIRED'
            : response.status === 403
              ? 'GWY_FORBIDDEN'
              : `HTTP_${response.status}`),
        message: errBody.message ?? `요청에 실패했습니다. (HTTP ${response.status})`,
        requestId: errBody.requestId,
        retryAfterSeconds,
      });
    }

    if (!parsedBody || typeof parsedBody !== 'object' || !('data' in parsedBody)) {
      throw new ReportApiError({
        status: response.status,
        code: 'INVALID_RESPONSE_ENVELOPE',
        message: '서버 응답 형식이 올바르지 않습니다.',
      });
    }

    return { status: response.status, envelope: parsedBody as TEnvelope };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function performReportFetch<TEnvelope>(params: {
  path: string;
  method?: 'GET' | 'POST';
  tenantId: string;
  accessToken?: string;
  idempotencyKey?: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  timeoutMs?: number;
}): Promise<{ status: number; envelope: TEnvelope }> {
  const requestGen = getAuthGeneration();
  let activeToken = params.accessToken ?? '';
  const currentSession = getMemoryAuthSession() ?? (await loadAuthSession());
  if (currentSession && getAuthGeneration() === requestGen) {
    activeToken = currentSession.accessToken;
    if (isIsoExpired(currentSession.accessExpiresAt, 15_000)) {
      try {
        const refreshed = await refreshAuthSessionSingleFlight();
        if (refreshed && getAuthGeneration() === requestGen) {
          activeToken = refreshed.accessToken;
        }
      } catch (err) {
        if (err instanceof ReportApiError) throw err;
        const message = err instanceof Error ? err.message : '세션이 만료됐어요. 다시 로그인해 주세요.';
        const code =
          err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
            ? err.code
            : 'GWY_TOKEN_EXPIRED';
        const status =
          err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
            ? err.status
            : 401;
        const isNetworkError = Boolean(
          err && typeof err === 'object' && 'isNetworkError' in err && err.isNetworkError,
        );
        const isTimeout = Boolean(
          err && typeof err === 'object' && 'isTimeout' in err && err.isTimeout,
        );
        throw new ReportApiError({ status, code, message, isNetworkError, isTimeout });
      }
    }
  }

  if (!activeToken.trim()) {
    throw new ReportApiError({
      status: 401,
      code: 'GWY_AUTH_REQUIRED',
      message: '로그인이 필요합니다. 다시 로그인해 주세요.',
    });
  }

  try {
    return await executeReportFetch<TEnvelope>({ ...params, accessToken: activeToken });
  } catch (error) {
    if (error instanceof ReportApiError && error.status === 401) {
      if (error.code === 'GWY_TOKEN_EXPIRED') {
        if (getAuthGeneration() !== requestGen) {
          throw error;
        }
        let refreshed = null;
        try {
          refreshed = await refreshAuthSessionSingleFlight();
        } catch {
          throw error;
        }
        if (!refreshed || getAuthGeneration() !== requestGen) {
          throw error;
        }
        try {
          return await executeReportFetch<TEnvelope>({
            ...params,
            accessToken: refreshed.accessToken,
          });
        } catch (retryError) {
          if (
            retryError instanceof ReportApiError &&
            retryError.status === 401 &&
            retryError.code !== 'GWY_TOKEN_EXPIRED'
          ) {
            await clearAuthSessionIfGeneration(requestGen);
          }
          throw retryError;
        }
      }
      await clearAuthSessionIfGeneration(requestGen);
    }
    throw error;
  }
}

export function validateCreateReportRequest(tenantId: string, body: CreateReportRequest): string | null {
  if (!isValidTenantCode(tenantId)) {
    return '담당 지자체를 선택해 주세요.';
  }

  const content = 'content' in body && typeof body.content === 'string' ? body.content.trim() : undefined;
  if (body.reportType === 'USAGE_RETURN') {
    if (content && (content.length < 5 || content.length > 500)) {
      return '신고 내용은 5자 이상 500자 이하로 입력해 주세요.';
    }
  } else {
    if (!content || content.length < 5 || content.length > 500) {
      return body.reportType === 'INQUIRY'
        ? '문의 내용은 5자 이상 500자 이하로 입력해 주세요.'
        : '신고 내용은 5자 이상 500자 이하로 입력해 주세요.';
    }
  }

  if (body.reportType === 'USAGE_RETURN' && body.subType === 'RETURN_ISSUE') {
    if (!body.rentalId.trim()) return '연결된 대여 정보가 없습니다.';
    const rentalTenant = extractTenantCodeFromScopedId(body.rentalId);
    if (rentalTenant && rentalTenant !== tenantId) {
      return '대여 정보의 지자체와 신고 대상 지자체가 일치하지 않습니다.';
    }
    if (
      !Number.isFinite(body.locationLat) ||
      body.locationLat < -90 ||
      body.locationLat > 90 ||
      !Number.isFinite(body.locationLng) ||
      body.locationLng < -180 ||
      body.locationLng > 180
    ) {
      return '신고 위치 좌표가 올바르지 않습니다.';
    }
    if (body.lockedStationId) {
      const stationTenant = extractTenantCodeFromScopedId(body.lockedStationId);
      if (stationTenant && stationTenant !== tenantId) {
        return '선택한 대여소의 지자체가 신고 대상 지자체와 일치하지 않습니다.';
      }
    }
  }

  if (body.reportType === 'USAGE_RETURN' && body.subType === 'UNLOCK_FAIL') {
    if (body.unlockTarget === 'RENT_REQUEST') {
      if (!body.rentRequestId.trim()) return '연결된 대여 요청 정보가 없습니다.';
      const reqTenant = extractTenantCodeFromScopedId(body.rentRequestId);
      if (reqTenant && reqTenant !== tenantId) {
        return '대여 요청의 지자체와 신고 대상 지자체가 일치하지 않습니다.';
      }
    } else {
      if (!body.rentalId.trim()) return '연결된 대여 정보가 없습니다.';
      const rentalTenant = extractTenantCodeFromScopedId(body.rentalId);
      if (rentalTenant && rentalTenant !== tenantId) {
        return '대여 정보의 지자체와 신고 대상 지자체가 일치하지 않습니다.';
      }
    }
    const hasLat = body.locationLat !== undefined;
    const hasLng = body.locationLng !== undefined;
    if (hasLat !== hasLng) {
      return '신고 위치의 위도와 경도는 함께 전달되어야 합니다.';
    }
  }

  if (body.reportType === 'BREAKDOWN') {
    if (!isValidBikeNo(body.bikeNo)) {
      return '자전거 번호를 001-012345 형식으로 입력해 주세요.';
    }
    if (extractTenantCodeFromScopedId(body.bikeNo) !== tenantId) {
      return '자전거 번호의 지자체 코드가 선택한 지자체와 맞지 않습니다.';
    }
  }

  if (body.reportType === 'LOSS') {
    if ('bikeNo' in body) {
      if (!isValidBikeNo(body.bikeNo)) {
        return '자전거 번호를 001-012345 형식으로 입력해 주세요.';
      }
      if (extractTenantCodeFromScopedId(body.bikeNo) !== tenantId) {
        return '자전거 번호의 지자체 코드가 선택한 지자체와 맞지 않습니다.';
      }
    } else if (!body.rentalId.trim()) {
      return '연결된 대여 정보가 없습니다.';
    }
  }

  return null;
}

/**
 * API-RPT-01 · POST /api/me/report/reports
 * 시민 신고 등록 · 접수 (201 신규 확정, 200 멱등 재응답, 202 확인 중 PENDING)
 */
export async function createReport(params: {
  tenantId: string;
  idempotencyKey: string;
  accessToken?: string;
  body: CreateReportRequest;
}): Promise<CreateReportResult> {
  const trimmedKey = params.idempotencyKey.trim();
  if (!trimmedKey || trimmedKey.length > 80) {
    throw new ReportApiError({
      status: 400,
      code: 'RPT_INVALID_INPUT',
      message: '요청 고유값(Idempotency-Key)이 올바르지 않습니다.',
    });
  }

  const validationError = validateCreateReportRequest(params.tenantId, params.body);
  if (validationError) {
    throw new ReportApiError({
      status: 400,
      code: 'RPT_INVALID_INPUT',
      message: validationError,
    });
  }

  const { status, envelope } = await performReportFetch<{ data: CreateReportResponseData }>({
    path: '/me/report/reports',
    method: 'POST',
    tenantId: params.tenantId,
    accessToken: params.accessToken,
    idempotencyKey: trimmedKey,
    body: params.body,
  });

  const normalizedStatus: 200 | 201 | 202 = status === 202 ? 202 : status === 200 ? 200 : 201;
  return {
    httpStatus: normalizedStatus,
    data: envelope.data,
  };
}

/**
 * API-RPT-02 · GET /api/me/report/reports
 * 단일 지자체 내 신고 목록 조회 (커서 페이지네이션)
 */
export async function listMyReports(params: {
  tenantId: string;
  accessToken?: string;
} & ListMyReportsParams): Promise<ListMyReportsResponse> {
  const size = params.size !== undefined ? Math.min(50, Math.max(1, Math.floor(params.size))) : 20;
  const { envelope } = await performReportFetch<ListMyReportsResponse>({
    path: '/me/report/reports',
    method: 'GET',
    tenantId: params.tenantId,
    accessToken: params.accessToken,
    query: {
      status: params.status,
      reportType: params.reportType,
      cursor: params.cursor,
      size,
    },
  });

  return {
    data: Array.isArray(envelope.data) ? envelope.data : [],
    page: envelope.page ?? { nextCursor: null, size },
  };
}

/**
 * API-RPT-03 · GET /api/me/report/reports/{reportId}
 * 내 신고 상세 조회
 */
export async function getMyReportDetail(params: {
  tenantId: string;
  reportId: string;
  accessToken?: string;
}): Promise<MyReportDetail> {
  const encodedId = encodeURIComponent(params.reportId.trim());
  const { envelope } = await performReportFetch<{ data: MyReportDetail }>({
    path: `/me/report/reports/${encodedId}`,
    method: 'GET',
    tenantId: params.tenantId,
    accessToken: params.accessToken,
  });

  return envelope.data;
}

export function compareReportNewestFirst(a: MyReportSummary, b: MyReportSummary): number {
  const timeA = Date.parse(a.receivedAt);
  const timeB = Date.parse(b.receivedAt);
  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
    return timeB - timeA;
  }
  return b.reportId.localeCompare(a.reportId);
}

/**
 * F-RPT-04 · D-RPT-14 다중 지자체 내 신고 목록 집계 조회
 * 지자체별로 API-RPT-02를 병렬 호출해 최신순(접수 시각 내림차순, 동시각은 reportId 내림차순)으로 합치고,
 * 응답하지 않은 지자체는 failedTenants로 반환해 화면에 '불러오지 못함'으로 표시한다.
 */
export async function listMyReportsAcrossTenants(params: {
  tenantIds: readonly string[];
  accessToken?: string;
  status?: ReportStatus;
  reportType?: ReportType;
  size?: number;
  cursorsByTenant?: Record<string, string | null>;
}): Promise<MultiTenantReportsResult> {
  const targetTenants = params.tenantIds.filter((tenantId) => {
    if (!params.cursorsByTenant) return true;
    return params.cursorsByTenant[tenantId] !== null;
  });

  const settled = await Promise.allSettled(
    targetTenants.map((tenantId) =>
      listMyReports({
        tenantId,
        accessToken: params.accessToken,
        status: params.status,
        reportType: params.reportType,
        cursor: params.cursorsByTenant?.[tenantId] ?? undefined,
        size: params.size ?? 20,
      }).then((res) => ({ tenantId, res })),
    ),
  );

  const items: MyReportSummary[] = [];
  const failedTenants: TenantLoadFailure[] = [];
  const nextCursorsByTenant: Record<string, string | null> = {
    ...(params.cursorsByTenant ?? {}),
  };

  settled.forEach((outcome, index) => {
    const tenantId = targetTenants[index];
    if (outcome.status === 'fulfilled') {
      items.push(...outcome.value.res.data);
      nextCursorsByTenant[tenantId] = outcome.value.res.page.nextCursor;
    } else {
      failedTenants.push({
        tenantId,
        label: getTenantDisplayName(tenantId),
        message: getReportErrorMessage(outcome.reason, '불러오지 못함'),
      });
    }
  });

  items.sort(compareReportNewestFirst);

  return {
    items,
    failedTenants,
    nextCursorsByTenant,
  };
}
