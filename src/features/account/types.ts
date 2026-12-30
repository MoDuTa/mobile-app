import type { RoleCode, SessionType } from '@/lib/api/token-store';

/** Account API 1.2 공통 로그인 응답 (S2 세션 발급) */
export type LoginSessionPayload = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  sessionAbsoluteExpiresAt: string;
  sessionType: SessionType;
  roleCode: RoleCode;
  tenantId: string | null;
  isChangeRequired: boolean;
  isReadyPending: boolean;
};

/** API-ACC-08 시민 로그인 (POST /api/account/logins/citizen) */
export type CitizenLoginRequest = {
  loginId: string;
  password: string;
  isAutoLogin: boolean;
};

export type CitizenLoginResult = 'LOGGED_IN' | 'PHONE_REQUIRED';

export type CitizenLoginResponse = {
  result: CitizenLoginResult;
  session: LoginSessionPayload | null;
  rephoneProof: string | null;
  rephoneProofExpiresAt: string | null;
};

/** API-ACC-11 토큰 재발급 (POST /api/account/token-refreshes) */
export type TokenRefreshRequest = {
  refreshToken: string;
};

export type TokenRefreshResponse = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  sessionAbsoluteExpiresAt: string;
  sessionType: SessionType;
};

/** API-ACC-12 현재 세션 직접 종료 (POST /api/account/logouts) */
export type LogoutRequest =
  | { accessToken: string; refreshToken?: never }
  | { refreshToken: string; accessToken?: never };

export type LogoutResult = 'ENDED' | 'NOT_CURRENT';

export type LogoutResponse = {
  result: LogoutResult;
};

/** API-ACC-21 내 정보 조회 (GET /api/me/account) */
export type AccountLoginMethods = {
  hasPassword: boolean;
  isKakaoLinked: boolean;
  isNaverLinked: boolean;
};

export type AccountMigrationSource = {
  tenantId: string;
  orgName: string;
  serviceName: string;
};

export type AccountMigrationNotice = {
  orgName: string;
  reason: string;
  endedAt: string;
  contact: string;
  expiresAt: string;
};

export type MyAccountResponse = {
  userId: string;
  loginId: string;
  phone: string;
  name: string;
  joinedAt: string;
  loginMethods: AccountLoginMethods;
  migrationSources: AccountMigrationSource[];
  migrationNotices: AccountMigrationNotice[];
  isMigrationInfoAvailable: boolean;
};

/** API-ACC-20 비밀번호 변경 (PUT /api/me/account/password) */
export type ChangePasswordRequest = {
  currentPassword: string;
  newPassword: string;
};

export type ChangePasswordResult = 'CHANGED' | 'CHANGED_LOGIN_REQUIRED';

export type ChangePasswordResponse = {
  result: ChangePasswordResult;
  session: LoginSessionPayload | null;
};
