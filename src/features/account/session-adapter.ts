import { ApiError, isApiError } from '@/lib/api/errors';
import {
  clearAuthSession,
  getMemoryAuthSession,
  isIsoExpired,
  loadAuthSession,
  saveAuthSession,
  type SessionType,
  type StoredAuthSession,
} from '@/lib/api/token-store';
import {
  changeMyPassword,
  citizenLogin,
  completeSocialLoginCallback,
  getMyAccount,
  logoutCurrentSession,
  startSocialLoginAuth,
} from './api';
import { openSocialOAuthSession } from './social-oauth';
import type { LoginSessionPayload, MyAccountResponse, SocialProviderCode } from './types';

export type CitizenApiLoginOutcome =
  | {
      result: 'LOGGED_IN';
      session: StoredAuthSession;
      account: MyAccountResponse | null;
      profileUnavailable: boolean;
    }
  | {
      result: 'PHONE_REQUIRED';
      rephoneProof: string;
      rephoneProofExpiresAt: string | null;
    };

export type CitizenApiLogoutOutcome = {
  result: 'ENDED' | 'NOT_CURRENT' | 'UNCONFIRMED';
  notice?: string;
};

export type CitizenApiPasswordChangeOutcome = {
  result: 'CHANGED' | 'CHANGED_LOGIN_REQUIRED';
  sessionType?: SessionType;
};

export function toStoredAuthSession(
  payload: LoginSessionPayload,
  isAutoLogin: boolean,
  loggedInAt = Date.now(),
): StoredAuthSession {
  return {
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
    accessExpiresAt: payload.accessExpiresAt,
    sessionAbsoluteExpiresAt: payload.sessionAbsoluteExpiresAt,
    sessionType: payload.sessionType,
    roleCode: payload.roleCode,
    tenantId: payload.tenantId,
    isChangeRequired: payload.isChangeRequired,
    isReadyPending: payload.isReadyPending,
    isAutoLogin,
    loggedInAt,
  };
}

export type CitizenSocialApiLoginOutcome =
  | CitizenApiLoginOutcome
  | { result: 'NOT_LINKED' }
  | { result: 'CANCELLED' };

async function hydrateSessionAfterLogin(
  payload: LoginSessionPayload,
  isAutoLogin: boolean,
): Promise<Extract<CitizenApiLoginOutcome, { result: 'LOGGED_IN' }>> {
  const stored = toStoredAuthSession(payload, isAutoLogin, Date.now());
  await saveAuthSession(stored);

  if (stored.sessionType === 'PROCESSING_RESTRICTED') {
    return {
      result: 'LOGGED_IN',
      session: stored,
      account: null,
      profileUnavailable: true,
    };
  }

  try {
    const account = await getMyAccount();
    const latest = getMemoryAuthSession() ?? stored;
    return {
      result: 'LOGGED_IN',
      session: latest,
      account,
      profileUnavailable: false,
    };
  } catch (error) {
    // Per API-ACC-21 & boot restore policy: keep newly issued session on 503/403/504/network/timeout
    // and show profileUnavailable instead of discarding a valid login.
    if (
      isApiError(error) &&
      (error.status === 503 || error.status === 403 || error.status === 504 || error.isNetworkError || error.isTimeout)
    ) {
      const latest = getMemoryAuthSession() ?? stored;
      return {
        result: 'LOGGED_IN',
        session: latest,
        account: null,
        profileUnavailable: true,
      };
    }
    await clearAuthSession();
    throw error;
  }
}

/**
 * API-ACC-08 + API-ACC-21:
 * Logs in via citizen credentials, persists tokens according to `isAutoLogin`,
 * and fetches `/me/account` to hydrate the citizen profile.
 */
export async function performCitizenApiLogin(
  loginId: string,
  password: string,
  isAutoLogin: boolean,
): Promise<CitizenApiLoginOutcome> {
  const loginRes = await citizenLogin({ loginId, password, isAutoLogin });

  if (loginRes.result === 'PHONE_REQUIRED') {
    return {
      result: 'PHONE_REQUIRED',
      rephoneProof: loginRes.rephoneProof ?? '',
      rephoneProofExpiresAt: loginRes.rephoneProofExpiresAt,
    };
  }

  if (!loginRes.session) {
    throw new Error('로그인 세션 정보를 받지 못했습니다.');
  }

  return hydrateSessionAfterLogin(loginRes.session, isAutoLogin);
}

/**
 * API-ACC-05 + OAuth Browser + API-ACC-06 + API-ACC-21:
 * Starts social login authorization, exchanges the callback code, and hydrates profile.
 * Per D-ACC-12: unlinked social accounts return NOT_LINKED without creating an account.
 */
export async function performCitizenSocialApiLogin(
  provider: SocialProviderCode,
  isAutoLogin: boolean,
): Promise<CitizenSocialApiLoginOutcome> {
  const authStart = await startSocialLoginAuth(provider);
  const oauthResult = await openSocialOAuthSession(authStart.authorizeUrl, authStart.authorizationId);

  if (oauthResult.status === 'cancelled') {
    return { result: 'CANCELLED' };
  }
  if (oauthResult.status === 'error') {
    throw new ApiError({
      status: 0,
      code: 'SOCIAL_OAUTH_ERROR',
      message: oauthResult.message,
    });
  }

  const callbackRes = await completeSocialLoginCallback({
    authorizationId: authStart.authorizationId,
    code: oauthResult.code,
    isAutoLogin,
  });

  if (callbackRes.result === 'NOT_LINKED') {
    return { result: 'NOT_LINKED' };
  }
  if (callbackRes.result === 'PHONE_REQUIRED') {
    return {
      result: 'PHONE_REQUIRED',
      rephoneProof: callbackRes.rephoneProof ?? '',
      rephoneProofExpiresAt: callbackRes.rephoneProofExpiresAt,
    };
  }
  if (!callbackRes.session) {
    throw new Error('소셜 로그인 세션 정보를 받지 못했습니다.');
  }

  return hydrateSessionAfterLogin(callbackRes.session, isAutoLogin);
}

/**
 * API-ACC-12:
 * Ends the current server session using `accessToken` when valid, or `refreshToken`
 * when access has expired (F-ACC-05 A1). Always clears local device tokens.
 */
export async function performCitizenApiLogout(): Promise<CitizenApiLogoutOutcome> {
  const current = getMemoryAuthSession() ?? (await loadAuthSession());
  if (!current) {
    await clearAuthSession();
    return {
      result: 'UNCONFIRMED',
      notice: '기기 로그아웃 완료, 서버 종료 미확인',
    };
  }

  const useAccess = !isIsoExpired(current.accessExpiresAt);
  const body = useAccess
    ? { accessToken: current.accessToken }
    : { refreshToken: current.refreshToken };

  let outcome: CitizenApiLogoutOutcome;
  try {
    const res = await logoutCurrentSession(body);
    if (res.result === 'ENDED') {
      outcome = { result: 'ENDED' };
    } else {
      // Per API-ACC-12 table: NOT_CURRENT clears device credentials & informs user
      outcome = {
        result: 'NOT_CURRENT',
        notice: '기기 로그아웃 완료, 서버 종료 미확인',
      };
    }
  } catch {
    outcome = {
      result: 'UNCONFIRMED',
      notice: '기기 로그아웃 완료, 서버 종료 미확인',
    };
  } finally {
    await clearAuthSession();
  }

  return outcome;
}

/**
 * API-ACC-20:
 * Changes the logged-in citizen's password.
 * If `CHANGED_LOGIN_REQUIRED` is returned, clears local session so user re-logs in.
 */
export async function performCitizenApiPasswordChange(
  currentPassword: string,
  newPassword: string,
): Promise<CitizenApiPasswordChangeOutcome> {
  const res = await changeMyPassword({ currentPassword, newPassword });

  if (res.result === 'CHANGED_LOGIN_REQUIRED') {
    await clearAuthSession();
    return { result: 'CHANGED_LOGIN_REQUIRED' };
  }

  if (res.session) {
    const existing = getMemoryAuthSession();
    const updated = toStoredAuthSession(
      res.session,
      existing?.isAutoLogin ?? false,
      Date.now(),
    );
    await saveAuthSession(updated);
    return { result: 'CHANGED', sessionType: updated.sessionType };
  }

  return { result: 'CHANGED' };
}
