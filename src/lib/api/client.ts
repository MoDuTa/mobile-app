import * as Network from 'expo-network';
import { buildApiUrl, createRequestId, DEFAULT_TIMEOUT_MS, isApiConfigured } from './config';
import { ApiError, type ApiErrorResponse } from './errors';
import {
  clearAuthSessionIfGeneration,
  getAuthGeneration,
  getMemoryAuthSession,
  isIsoExpired,
  loadAuthSession,
  replaceAuthSessionIfGeneration,
  type SessionType,
  type StoredAuthSession,
} from './token-store';

type ApiSuccessEnvelope<T> = {
  data: T;
};

export type ApiPage = {
  nextCursor: string | null;
  size: number;
};

export type ApiPagedEnvelope<TItem> = {
  data: TItem[];
  page: ApiPage;
};

type TokenRefreshData = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  sessionAbsoluteExpiresAt: string;
  sessionType: SessionType;
};

export type ApiRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  /** Attach Authorization Bearer token and auto-refresh once on 401 GWY_TOKEN_EXPIRED. */
  auth?: boolean;
  idempotencyKey?: string;
  timeoutMs?: number;
};

type RefreshSlot = {
  generation: number;
  promise: Promise<StoredAuthSession | null>;
};

let refreshInFlight: RefreshSlot | null = null;

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const seconds = Number(headerValue.trim());
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

async function isDeviceOffline(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    if (state.isConnected === false || state.isInternetReachable === false) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function performFetchEnvelope<TEnvelope extends { data: unknown }>(
  path: string,
  options: ApiRequestOptions,
  accessToken?: string,
): Promise<TEnvelope> {
  if (!isApiConfigured()) {
    throw new ApiError({
      status: 0,
      code: 'API_NOT_CONFIGURED',
      message: 'API 서버 주소가 설정되지 않았습니다.',
      isNetworkError: true,
    });
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Request-ID': createRequestId(),
    ...options.headers,
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  try {
    let response: Response;
    try {
      response = await fetch(buildApiUrl(path), {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      const isTimeout = timedOut || (err instanceof Error && err.name === 'AbortError');
      throw new ApiError({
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
          throw new ApiError({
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
      const errPayload = (parsedBody && typeof parsedBody === 'object' ? parsedBody : {}) as ApiErrorResponse;
      throw new ApiError({
        status: response.status,
        code:
          errPayload.code ??
          (response.status === 401
            ? 'GWY_AUTH_REQUIRED'
            : response.status === 403
              ? 'GWY_FORBIDDEN'
              : `HTTP_${response.status}`),
        message: errPayload.message ?? `요청에 실패했습니다. (HTTP ${response.status})`,
        requestId: errPayload.requestId,
        retryAfterSeconds,
      });
    }

    if (parsedBody && typeof parsedBody === 'object' && 'data' in parsedBody) {
      return parsedBody as TEnvelope;
    }

    throw new ApiError({
      status: response.status,
      code: 'INVALID_RESPONSE_ENVELOPE',
      message: '서버 응답 형식이 올바르지 않습니다.',
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function performFetch<T>(
  path: string,
  options: ApiRequestOptions,
  accessToken?: string,
): Promise<T> {
  const envelope = await performFetchEnvelope<ApiSuccessEnvelope<T>>(path, options, accessToken);
  return envelope.data;
}

/**
 * Single-flight token refresh (API-ACC-11 · POST /api/account/token-refreshes).
 * - Checks device connectivity before sending so offline boots do NOT wipe 14-day auto-login.
 * - Guards against cross-session races via `authGeneration` (logout / re-login mid-flight).
 * - Per F-ACC-04 E4: once sent, never retry with the previous refreshToken on lost response;
 *   clear only the matching session generation and require re-login.
 */
export async function refreshAuthSessionSingleFlight(): Promise<StoredAuthSession | null> {
  const startGen = getAuthGeneration();
  if (refreshInFlight && refreshInFlight.generation === startGen) {
    return refreshInFlight.promise;
  }

  const slot: RefreshSlot = {
    generation: startGen,
    promise: Promise.resolve(null),
  };

  slot.promise = (async () => {
    try {
      const current = getMemoryAuthSession() ?? (await loadAuthSession());
      if (getAuthGeneration() !== startGen) {
        return null;
      }
      if (!current || isIsoExpired(current.sessionAbsoluteExpiresAt)) {
        await clearAuthSessionIfGeneration(startGen);
        return null;
      }

      if (await isDeviceOffline()) {
        throw new ApiError({
          status: 0,
          code: 'NETWORK_ERROR',
          message: '네트워크 연결에 실패했습니다.',
          isNetworkError: true,
        });
      }

      try {
        const refreshed = await performFetch<TokenRefreshData>('/account/token-refreshes', {
          method: 'POST',
          body: { refreshToken: current.refreshToken },
        });

        const nextSession: StoredAuthSession = {
          ...current,
          accessToken: refreshed.accessToken,
          refreshToken: refreshed.refreshToken,
          accessExpiresAt: refreshed.accessExpiresAt,
          sessionAbsoluteExpiresAt: refreshed.sessionAbsoluteExpiresAt,
          sessionType: refreshed.sessionType,
        };
        const saved = await replaceAuthSessionIfGeneration(startGen, nextSession);
        return saved ? nextSession : null;
      } catch (error) {
        // Clear ONLY if this session generation is still active (F-ACC-04 E4).
        await clearAuthSessionIfGeneration(startGen);
        throw error;
      }
    } finally {
      if (refreshInFlight === slot) {
        refreshInFlight = null;
      }
    }
  })();

  refreshInFlight = slot;
  return slot.promise;
}

export async function apiRequestEnvelope<TEnvelope extends { data: unknown }>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<TEnvelope> {
  if (!options.auth) {
    return performFetchEnvelope<TEnvelope>(path, options);
  }

  let session = getMemoryAuthSession() ?? (await loadAuthSession());
  const requestGen = getAuthGeneration();
  if (!session) {
    throw new ApiError({
      status: 401,
      code: 'GWY_AUTH_REQUIRED',
      message: '로그인이 필요합니다.',
    });
  }

  // Proactively refresh if access token is within 15s of expiry.
  if (isIsoExpired(session.accessExpiresAt, 15_000)) {
    session = await refreshAuthSessionSingleFlight();
    if (!session) {
      throw new ApiError({
        status: 401,
        code: 'ACC_TOKEN_INVALID',
        message: '다시 로그인해 주세요.',
      });
    }
  }

  try {
    return await performFetchEnvelope<TEnvelope>(path, options, session.accessToken);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      // Gateway API 2.2: only GWY_TOKEN_EXPIRED warrants token refresh.
      // GWY_SESSION_ENDED / GWY_AUTH_REQUIRED end the local session immediately.
      if (error.code === 'GWY_TOKEN_EXPIRED') {
        if (getAuthGeneration() !== requestGen) {
          throw error;
        }
        const refreshed = await refreshAuthSessionSingleFlight();
        if (!refreshed || getAuthGeneration() !== requestGen) {
          throw error;
        }
        try {
          return await performFetchEnvelope<TEnvelope>(path, options, refreshed.accessToken);
        } catch (retryError) {
          if (
            retryError instanceof ApiError &&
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

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const envelope = await apiRequestEnvelope<ApiSuccessEnvelope<T>>(path, options);
  return envelope.data;
}

export async function apiRequestWithPage<TItem>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<ApiPagedEnvelope<TItem>> {
  const envelope = await apiRequestEnvelope<{ data: TItem[]; page?: ApiPage }>(path, options);
  return {
    data: Array.isArray(envelope.data) ? envelope.data : [],
    page: envelope.page ?? { nextCursor: null, size: Array.isArray(envelope.data) ? envelope.data.length : 0 },
  };
}
