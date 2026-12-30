import { buildApiUrl, createRequestId, DEFAULT_TIMEOUT_MS, isApiConfigured } from './config';
import { ApiError, type ApiErrorResponse } from './errors';
import {
  clearAuthSession,
  getMemoryAuthSession,
  isIsoExpired,
  loadAuthSession,
  saveAuthSession,
  type SessionType,
  type StoredAuthSession,
} from './token-store';

type ApiSuccessEnvelope<T> = {
  data: T;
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
  /** Attach Authorization Bearer token and auto-refresh once on 401. */
  auth?: boolean;
  idempotencyKey?: string;
  timeoutMs?: number;
};

let refreshInFlight: Promise<StoredAuthSession | null> | null = null;

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const seconds = Number(headerValue.trim());
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined;
}

async function performFetch<T>(
  path: string,
  options: ApiRequestOptions,
  accessToken?: string,
): Promise<T> {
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
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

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

  let response: Response;
  try {
    response = await fetch(buildApiUrl(path), {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    throw new ApiError({
      status: 0,
      code: isTimeout ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
      message: isTimeout ? '요청 시간이 초과되었습니다.' : '네트워크 연결에 실패했습니다.',
      isNetworkError: true,
      isTimeout,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  const retryAfterSeconds = parseRetryAfter(response.headers.get('Retry-After'));
  const contentType = response.headers.get('Content-Type') ?? '';
  const isJson = contentType.includes('application/json');

  let parsedBody: unknown = null;
  if (isJson) {
    try {
      parsedBody = await response.json();
    } catch {
      parsedBody = null;
    }
  }

  if (!response.ok) {
    const errPayload = (parsedBody && typeof parsedBody === 'object' ? parsedBody : {}) as ApiErrorResponse;
    throw new ApiError({
      status: response.status,
      code: errPayload.code ?? (response.status === 401 ? 'GWY_UNAUTHORIZED' : response.status === 403 ? 'GWY_FORBIDDEN' : `HTTP_${response.status}`),
      message: errPayload.message ?? `요청에 실패했습니다. (HTTP ${response.status})`,
      requestId: errPayload.requestId,
      retryAfterSeconds,
    });
  }

  if (parsedBody && typeof parsedBody === 'object' && 'data' in parsedBody) {
    return (parsedBody as ApiSuccessEnvelope<T>).data;
  }

  throw new ApiError({
    status: response.status,
    code: 'INVALID_RESPONSE_ENVELOPE',
    message: '서버 응답 형식이 올바르지 않습니다.',
  });
}

/**
 * Single-flight token refresh (API-ACC-11 · POST /api/account/token-refreshes).
 * Per F-ACC-04 E4: never retry with the previous refreshToken on network/timeout failure;
 * clear local session and require re-login instead.
 */
export async function refreshAuthSessionSingleFlight(): Promise<StoredAuthSession | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    const current = getMemoryAuthSession() ?? (await loadAuthSession());
    if (!current || isIsoExpired(current.sessionAbsoluteExpiresAt)) {
      await clearAuthSession();
      return null;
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
      await saveAuthSession(nextSession);
      return nextSession;
    } catch (error) {
      // Clear local session on 401/409 OR missing response (network/timeout per F-ACC-04 E4).
      await clearAuthSession();
      throw error;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  if (!options.auth) {
    return performFetch<T>(path, options);
  }

  let session = getMemoryAuthSession() ?? (await loadAuthSession());
  if (!session) {
    throw new ApiError({
      status: 401,
      code: 'GWY_UNAUTHORIZED',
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
    return await performFetch<T>(path, options, session.accessToken);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      const refreshed = await refreshAuthSessionSingleFlight();
      if (!refreshed) {
        throw error;
      }
      return performFetch<T>(path, options, refreshed.accessToken);
    }
    throw error;
  }
}
