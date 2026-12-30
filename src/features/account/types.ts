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

// =========================================================================
// Phase 3: Social Login / Link / Unlink · Member Withdrawal & Result
// =========================================================================

export type SocialProviderCode = 'KAKAO' | 'NAVER';

/** API-ACC-05 · API-ACC-22 · API-ACC-24 공통 소셜 인가 시작 응답 */
export type SocialAuthorizationResponse = {
  authorizationId: string;
  authorizeUrl: string;
  expiresAt: string;
};

/** API-ACC-06 소셜 콜백 완료(로그인) (POST /api/account/social/login-callbacks) */
export type SocialLoginCallbackRequest = {
  authorizationId: string;
  code: string;
  isAutoLogin: boolean;
};

export type SocialLoginCallbackResult = 'LOGGED_IN' | 'NOT_LINKED' | 'PHONE_REQUIRED';

export type SocialLoginCallbackResponse = {
  result: SocialLoginCallbackResult;
  session: LoginSessionPayload | null;
  rephoneProof: string | null;
  rephoneProofExpiresAt: string | null;
};

/** API-ACC-23 소셜 콜백 완료(연결) (POST /api/me/account/social-links/callbacks) */
export type SocialLinkCallbackRequest = {
  authorizationId: string;
  code: string;
};

export type SocialLinkCallbackResponse = {
  result: 'LINKED' | 'ALREADY_LINKED';
  provider: SocialProviderCode;
};

/** API-ACC-95 소셜 계정 연결 해제 (POST /api/me/account/social-links/unlinks) */
export type SocialUnlinkRequest = {
  provider: SocialProviderCode;
  currentPassword: string;
};

export type SocialUnlinkResponse = {
  result: 'UNLINKED' | 'ALREADY_UNLINKED';
  provider: SocialProviderCode;
};

/** API-ACC-76 탈퇴 결과 확인 증표 사전 발급 (POST /api/me/account/withdrawal-receipts) */
export type WithdrawalReceiptResponse = {
  receipt: string;
  expiresAt: string;
};

/** API-ACC-25 소셜 콜백 완료(탈퇴 재인증) (POST /api/me/account/withdrawal-reauths/callbacks) */
export type WithdrawalReauthCallbackRequest = {
  authorizationId: string;
  code: string;
};

export type WithdrawalReauthCallbackResponse = {
  reauthProof: string;
  expiresAt: string;
};

/** API-ACC-26 · API-ACC-15 거절 사유 범주 */
export type WithdrawalRejectCategory =
  | 'RENTAL_IN_PROGRESS'
  | 'FEE_PENDING'
  | 'PAYMENT_ARREARS'
  | 'REFUND_IN_PROGRESS'
  | 'REQUEST_IN_PROGRESS';

export const WITHDRAWAL_REJECT_MESSAGES: Record<WithdrawalRejectCategory, string> = {
  RENTAL_IN_PROGRESS: '진행 중인 대여 요청이나 대여가 끝난 뒤 다시 신청해 주세요.',
  FEE_PENDING: '요금 처리가 끝난 뒤 다시 신청해 주세요.',
  PAYMENT_ARREARS: '결제 결과 확인·미납 납부 뒤 다시 신청해 주세요.',
  REFUND_IN_PROGRESS: '환불이 끝난 뒤 다시 신청해 주세요.',
  REQUEST_IN_PROGRESS: '대여 요청 결과를 확인한 뒤 다시 신청해 주세요.',
};

/** API-ACC-26 탈퇴 신청 (POST /api/me/account/withdrawals) */
export type WithdrawalVerification =
  | { type: 'PASSWORD'; password: string }
  | { type: 'SOCIAL_REAUTH'; reauthProof: string };

export type WithdrawalSubmitRequest = {
  receipt: string;
  verification: WithdrawalVerification;
  isWithdrawalAgreed: boolean;
  isForfeitAgreed: boolean;
};

export type WithdrawalSubmitResponse = {
  withdrawalRequestId: string;
  status: 'CONFIRMED' | 'PENDING' | 'RESTORED';
  rejectCategory: WithdrawalRejectCategory | null;
  acceptedAt: string;
};

/** API-ACC-15 탈퇴 결과 조회 (POST /api/account/withdrawal-results) */
export type WithdrawalResultStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'RESTORED'
  | 'NOT_RECEIVED'
  | 'EXPIRED';

export type WithdrawalResultResponse = {
  status: WithdrawalResultStatus;
  rejectCategory: WithdrawalRejectCategory | null;
  canResubmit: boolean;
};

// =========================================================================
// Phase 4: Security Reauth · Phone Change · Rephone · Recovery · Reissue
// =========================================================================

/** API-ACC-80 인증 시작 (POST /api/account/phone-verifications) */
export type SecurityPhoneVerificationPurpose = 'CHANGE' | 'RECOVERY';

export type SecurityPhoneVerificationRequest = {
  phone: string;
  purpose: SecurityPhoneVerificationPurpose;
  flowId: string;
  bindingProof: string;
};

/** API-ACC-86 기존 수단 재인증 (POST /api/me/account/security-reauths) */
export type SecurityReauthPurpose = 'CHANGE' | 'REISSUE';

export type SecurityReauthRequest =
  | { purpose: SecurityReauthPurpose; currentPassword: string; socialProof?: never }
  | { purpose: SecurityReauthPurpose; socialProof: string; currentPassword?: never };

export type SecurityReauthResponse = {
  reauthProof: string;
  expiresAt: string;
};

/** API-ACC-87 소셜 재인증 시작 (POST /api/account/security-social-authorizations) */
export type SecuritySocialPurpose = 'CHANGE' | 'RECOVERY' | 'REISSUE';

export type SecuritySocialAuthRequest = {
  provider: SocialProviderCode;
  purpose: SecuritySocialPurpose;
  flowId: string;
};

export type SecuritySocialAuthResponse = {
  authorizationId: string;
  authorizationUrl: string;
};

/** API-ACC-88 소셜 재인증 완료 (POST /api/account/security-social-callbacks) */
export type SecuritySocialCallbackRequest = {
  authorizationId: string;
  state: string;
  code: string;
};

export type SecuritySocialCallbackResponse = {
  socialProof: string;
  expiresAt: string;
};

/** API-ACC-82 번호 변경 (POST /api/me/account/phone-changes) */
export type PhoneChangeRequest = {
  newPhone: string;
  verificationId: string;
  reauthProof: string;
};

export type PhoneChangeResponse = {
  result: 'CHANGED' | 'UNCHANGED';
  isMigrationLinked: boolean;
};

/** API-ACC-91 번호가 떼인 계정의 새 번호 등록 (POST /api/account/phone-registrations) */
export type PhoneRegistrationRequest = {
  rephoneProof: string;
  newPhone: string;
  verificationId: string;
};

export type PhoneRegistrationResponse = {
  result: 'REGISTERED';
  isMigrationLinked: boolean;
};

/** API-ACC-83 계정 복구 (POST /api/account/recoveries) */
export type AccountRecoveryRequest = {
  previousPhone: string;
  newPhone: string;
  verificationId: string;
  socialProof?: string;
  recoveryCode?: string;
  currentPassword?: string;
  newPassword?: string;
};

export type AccountRecoveryResponse = {
  result: 'RECOVERED';
  recoveryCode: string | null;
  isMigrationLinked: boolean;
};

/** API-ACC-84 복구 코드 교체 (POST /api/me/account/recovery-codes) */
export type RecoveryCodeReissueRequest = {
  reauthProof: string;
};

export type RecoveryCodeReissueResponse = {
  result: 'REISSUED';
  recoveryCode: string | null;
};
