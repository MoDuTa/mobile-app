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

// =========================================================================
// Phase 2: MO SMS Challenge · Signup · First Login · Find ID · Reset PW
// =========================================================================

/** 공통 문자 확인 시작 응답 (API-ACC-02·13·16·80·89) */
export type PhoneChallengeResponse = {
  verificationId: string;
  receiver: string;
  message: string;
  expiresAt: string;
  resendAvailableAt: string;
};

export type PhoneVerificationStatus = 'VERIFIED' | 'PENDING' | 'CODE_UNUSABLE';

/** Policy API-POL-04 가입 제시 목록 발급 (POST /api/policy/signup-presentations) */
export type ConsentFlowType = 'PHONE' | 'FIRST_LOGIN';

export type PolicyPresentationItem = {
  itemCode: string;
  isRequired: boolean;
};

export type PolicyPresentationDocument = {
  versionId: string;
  documentType: 'TERMS' | 'LOCAL';
  tenantId: string | null;
  tenantName: string | null;
  effectiveAt: string;
  documentPath: string;
  items: PolicyPresentationItem[];
};

export type SignupPresentationRequest = {
  flowType: ConsentFlowType;
  flowId: string;
};

export type SignupPresentationResponse = {
  presentationId: string;
  presentedAt: string;
  expiresAt: string;
  documents: PolicyPresentationDocument[];
};

/** Policy API-POL-02 공개 문서 원문 (GET /api/policy/documents/{versionId}) */
export type PolicyDocumentDetailResponse = {
  versionId: string;
  documentType: 'TERMS' | 'LOCAL';
  tenantId: string | null;
  tenantName: string | null;
  status: 'PLANNED' | 'ACTIVE' | 'PAST' | 'CANCELLED';
  effectiveAt: string;
  summary: string | null;
  body: string | null;
  cancelledAt: string | null;
  currentVersionId: string | null;
};

export type ConsentChoice = {
  versionId: string;
  itemCode: string;
  isAgreed: boolean;
};

export type ConsentSubmission = {
  flowType: ConsentFlowType;
  flowId: string;
  presentationId: string;
  choices: ConsentChoice[];
};

/** API-ACC-01 전화번호 가입 가능 확인 (POST /api/account/signups/phone-checks) */
export type PhoneSignupCheckResponse = {
  result: 'AVAILABLE';
};

/** API-ACC-03 가입 문자 확인 (POST /api/account/signups/phone-verifications) */
export type PhoneSignupVerifyRequest = {
  phone: string;
  verificationId: string;
};

export type PhoneSignupVerifyResponse = {
  result: PhoneVerificationStatus;
  signupProof: string | null;
  signupProofExpiresAt: string | null;
  flowId: string | null;
  remainingAttempts: number | null;
};

/** API-ACC-04 전화번호 회원가입 (POST /api/account/signups/phone) */
export type FirstLoginNextStep = 'CONSENT' | 'CONSENT_RETRY' | 'COMPLETION' | 'LOGIN';

export type PhoneSignupRequest = {
  signupProof: string;
  phone: string;
  loginId: string;
  password: string;
  name: string;
  birthDate: string;
  consent: ConsentSubmission;
};

export type PhoneSignupResponse = {
  result: 'COMPLETED' | 'PENDING' | 'FIRST_LOGIN_REQUIRED';
  userId: string | null;
  recoveryCode: string | null;
  signupRequestId: string | null;
  firstLoginProof?: string | null;
  firstLoginProofExpiresAt?: string | null;
  flowId?: string | null;
  nextStep?: Exclude<FirstLoginNextStep, 'LOGIN'> | null;
};

/** API-ACC-17 첫 로그인용 번호 인증·이름·생년월일 대조 */
export type FirstLoginVerifyRequest = {
  phone: string;
  verificationId: string;
  name: string;
  birthDate: string;
};

export type FirstLoginVerifyResponse = {
  result: PhoneVerificationStatus;
  firstLoginProof: string | null;
  firstLoginProofExpiresAt: string | null;
  flowId: string | null;
  remainingAttempts: number | null;
  nextStep: FirstLoginNextStep | null;
};

/** API-ACC-18 첫 로그인 동의 제출·재개 */
export type FirstLoginConsentRequest = {
  firstLoginProof: string;
  consent?: ConsentSubmission;
};

export type FirstLoginConsentResponse = {
  result: 'APPROVED' | 'PENDING';
  signupRequestId: string;
};

/** API-ACC-19 첫 로그인 아이디·비밀번호 설정 */
export type FirstLoginCompleteRequest = {
  firstLoginProof: string;
  loginId: string;
  newPassword: string;
};

export type FirstLoginCompleteResponse = {
  result: 'COMPLETED' | 'ALREADY_ACTIVE';
  recoveryCode: string | null;
};

/** API-ACC-81 문자 확인 (POST /api/account/phone-verifications/checks) */
export type PhoneVerificationCheckRequest = {
  verificationId: string;
  flowId?: string;
};

export type PhoneVerificationCheckResponse = {
  result: PhoneVerificationStatus;
  expiresAt: string;
};

/** API-ACC-90 아이디 찾기 (POST /api/account/login-id-lookups) */
export type FindLoginIdRequest = {
  phone: string;
  verificationId: string;
  name: string;
  birthDate: string;
};

export type FindLoginIdResponse = {
  result: 'FOUND' | 'FIRST_LOGIN_REQUIRED';
  loginId: string | null;
};

/** API-ACC-14 비밀번호 재설정 (POST /api/account/password-resets) */
export type PasswordResetRequest = {
  phone: string;
  verificationId: string;
  name: string;
  birthDate: string;
  newPassword: string;
};

export type PasswordResetResponse = {
  result: 'RESET';
};
