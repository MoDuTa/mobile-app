import { apiRequest } from '@/lib/api/client';
import type {
  ChangePasswordRequest,
  ChangePasswordResponse,
  CitizenLoginRequest,
  CitizenLoginResponse,
  LogoutRequest,
  LogoutResponse,
  MyAccountResponse,
  TokenRefreshRequest,
  TokenRefreshResponse,
} from './types';

/** API-ACC-08: 시민 로그인 (아이디·비밀번호) */
export function citizenLogin(payload: CitizenLoginRequest): Promise<CitizenLoginResponse> {
  return apiRequest<CitizenLoginResponse>('/account/logins/citizen', {
    method: 'POST',
    body: {
      loginId: payload.loginId.trim().toLowerCase(),
      password: payload.password,
      isAutoLogin: payload.isAutoLogin,
    },
  });
}

/** API-ACC-11: 토큰 재발급 */
export function refreshTokens(payload: TokenRefreshRequest): Promise<TokenRefreshResponse> {
  return apiRequest<TokenRefreshResponse>('/account/token-refreshes', {
    method: 'POST',
    body: payload,
  });
}

/** API-ACC-12: 현재 세션 직접 종료 */
export function logoutCurrentSession(payload: LogoutRequest): Promise<LogoutResponse> {
  return apiRequest<LogoutResponse>('/account/logouts', {
    method: 'POST',
    body: payload,
  });
}

/** API-ACC-21: 시민 내 정보 조회 */
export function getMyAccount(): Promise<MyAccountResponse> {
  return apiRequest<MyAccountResponse>('/me/account', {
    method: 'GET',
    auth: true,
  });
}

/** API-ACC-20: 비밀번호 변경 */
export function changeMyPassword(payload: ChangePasswordRequest): Promise<ChangePasswordResponse> {
  return apiRequest<ChangePasswordResponse>('/me/account/password', {
    method: 'PUT',
    auth: true,
    body: payload,
  });
}
