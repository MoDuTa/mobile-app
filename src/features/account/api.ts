import { apiRequest } from '@/lib/api/client';
import type {
  AccountRecoveryRequest,
  AccountRecoveryResponse,
  ChangePasswordRequest,
  ChangePasswordResponse,
  CitizenLoginRequest,
  CitizenLoginResponse,
  FindLoginIdRequest,
  FindLoginIdResponse,
  FirstLoginCompleteRequest,
  FirstLoginCompleteResponse,
  FirstLoginConsentRequest,
  FirstLoginConsentResponse,
  FirstLoginVerifyRequest,
  FirstLoginVerifyResponse,
  LogoutRequest,
  LogoutResponse,
  MyAccountResponse,
  PasswordResetRequest,
  PasswordResetResponse,
  PhoneChallengeResponse,
  PhoneChangeRequest,
  PhoneChangeResponse,
  PhoneRegistrationRequest,
  PhoneRegistrationResponse,
  PhoneSignupCheckResponse,
  PhoneSignupRequest,
  PhoneSignupResponse,
  PhoneSignupVerifyRequest,
  PhoneSignupVerifyResponse,
  PhoneVerificationCheckRequest,
  PhoneVerificationCheckResponse,
  PolicyDocumentDetailResponse,
  RecoveryCodeReissueRequest,
  RecoveryCodeReissueResponse,
  SecurityPhoneVerificationRequest,
  SecurityReauthRequest,
  SecurityReauthResponse,
  SecuritySocialAuthRequest,
  SecuritySocialAuthResponse,
  SecuritySocialCallbackRequest,
  SecuritySocialCallbackResponse,
  SignupPresentationRequest,
  SignupPresentationResponse,
  SocialAuthorizationResponse,
  SocialLinkCallbackRequest,
  SocialLinkCallbackResponse,
  SocialLoginCallbackRequest,
  SocialLoginCallbackResponse,
  SocialProviderCode,
  SocialUnlinkRequest,
  SocialUnlinkResponse,
  TokenRefreshRequest,
  TokenRefreshResponse,
  WithdrawalReauthCallbackRequest,
  WithdrawalReauthCallbackResponse,
  WithdrawalReceiptResponse,
  WithdrawalResultResponse,
  WithdrawalSubmitRequest,
  WithdrawalSubmitResponse,
} from './types';
import { normalizeDomesticPhoneDigits } from './validation';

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

// =========================================================================
// Phase 2: Policy Presentation · Signup · First Login · Find ID · Reset PW
// =========================================================================

/** Policy API-POL-04: 가입/이관 첫 로그인 필수 동의 제시 목록 발급 */
export function issueSignupPresentation(
  payload: SignupPresentationRequest,
): Promise<SignupPresentationResponse> {
  return apiRequest<SignupPresentationResponse>('/policy/signup-presentations', {
    method: 'POST',
    body: payload,
  });
}

/** Policy API-POL-02: 공개 약관·지자체 정책 원문 조회 */
export function getPolicyDocument(documentPath: string): Promise<PolicyDocumentDetailResponse> {
  const normalizedPath = documentPath.startsWith('/api/')
    ? documentPath.slice(4)
    : documentPath.startsWith('/')
      ? documentPath
      : `/${documentPath}`;
  return apiRequest<PolicyDocumentDetailResponse>(normalizedPath, {
    method: 'GET',
  });
}

/** API-ACC-01: 전화번호 가입 가능 확인 */
export function checkPhoneSignupAvailability(phone: string): Promise<PhoneSignupCheckResponse> {
  return apiRequest<PhoneSignupCheckResponse>('/account/signups/phone-checks', {
    method: 'POST',
    body: { phone: normalizeDomesticPhoneDigits(phone) },
  });
}

/** API-ACC-02: 가입 문자 확인 시작 */
export function startPhoneSignupChallenge(phone: string): Promise<PhoneChallengeResponse> {
  return apiRequest<PhoneChallengeResponse>('/account/signups/phone-challenges', {
    method: 'POST',
    body: { phone: normalizeDomesticPhoneDigits(phone) },
  });
}

/** API-ACC-03: 가입 문자 확인 */
export function verifyPhoneSignupChallenge(
  payload: PhoneSignupVerifyRequest,
): Promise<PhoneSignupVerifyResponse> {
  return apiRequest<PhoneSignupVerifyResponse>('/account/signups/phone-verifications', {
    method: 'POST',
    body: {
      phone: normalizeDomesticPhoneDigits(payload.phone),
      verificationId: payload.verificationId,
    },
  });
}

/** API-ACC-04: 전화번호 회원가입 (제출·재제출·완료 결과 조회·이관 첫 로그인 전환) */
export function submitPhoneSignup(payload: PhoneSignupRequest): Promise<PhoneSignupResponse> {
  return apiRequest<PhoneSignupResponse>('/account/signups/phone', {
    method: 'POST',
    body: {
      ...payload,
      phone: normalizeDomesticPhoneDigits(payload.phone),
      loginId: payload.loginId.trim().toLowerCase(),
      name: payload.name.trim(),
      birthDate: payload.birthDate.trim(),
    },
  });
}

/** API-ACC-16: 첫 로그인 문자 확인 시작 */
export function startFirstLoginChallenge(phone: string): Promise<PhoneChallengeResponse> {
  return apiRequest<PhoneChallengeResponse>('/account/first-logins/challenges', {
    method: 'POST',
    body: { phone: normalizeDomesticPhoneDigits(phone) },
  });
}

/** API-ACC-17: 첫 로그인용 번호 인증·이름·생년월일 대조 */
export function verifyFirstLoginIdentity(
  payload: FirstLoginVerifyRequest,
): Promise<FirstLoginVerifyResponse> {
  return apiRequest<FirstLoginVerifyResponse>('/account/first-logins/verifications', {
    method: 'POST',
    body: {
      phone: normalizeDomesticPhoneDigits(payload.phone),
      verificationId: payload.verificationId,
      name: payload.name.trim(),
      birthDate: payload.birthDate.trim(),
    },
  });
}

/** API-ACC-18: 첫 로그인 동의 제출·재개 */
export function submitFirstLoginConsent(
  payload: FirstLoginConsentRequest,
): Promise<FirstLoginConsentResponse> {
  return apiRequest<FirstLoginConsentResponse>('/account/first-logins/consents', {
    method: 'POST',
    body: payload.consent
      ? { firstLoginProof: payload.firstLoginProof, consent: payload.consent }
      : { firstLoginProof: payload.firstLoginProof },
  });
}

/** API-ACC-19: 첫 로그인 아이디·비밀번호 설정 */
export function completeFirstLogin(
  payload: FirstLoginCompleteRequest,
): Promise<FirstLoginCompleteResponse> {
  return apiRequest<FirstLoginCompleteResponse>('/account/first-logins/completions', {
    method: 'POST',
    body: {
      firstLoginProof: payload.firstLoginProof,
      loginId: payload.loginId.trim().toLowerCase(),
      newPassword: payload.newPassword,
    },
  });
}

/** API-ACC-81: 문자 확인 (비밀번호 재설정·아이디 찾기·보안 변경 공용) */
export function checkPhoneVerification(
  payload: PhoneVerificationCheckRequest,
): Promise<PhoneVerificationCheckResponse> {
  return apiRequest<PhoneVerificationCheckResponse>('/account/phone-verifications/checks', {
    method: 'POST',
    body: payload.flowId
      ? { verificationId: payload.verificationId, flowId: payload.flowId }
      : { verificationId: payload.verificationId },
  });
}

/** API-ACC-89: 아이디 찾기 문자 확인 시작 */
export function startFindLoginIdChallenge(phone: string): Promise<PhoneChallengeResponse> {
  return apiRequest<PhoneChallengeResponse>('/account/login-id-lookups/challenges', {
    method: 'POST',
    body: { phone: normalizeDomesticPhoneDigits(phone) },
  });
}

/** API-ACC-90: 아이디 찾기 */
export function lookupCitizenLoginId(payload: FindLoginIdRequest): Promise<FindLoginIdResponse> {
  return apiRequest<FindLoginIdResponse>('/account/login-id-lookups', {
    method: 'POST',
    body: {
      phone: normalizeDomesticPhoneDigits(payload.phone),
      verificationId: payload.verificationId,
      name: payload.name.trim(),
      birthDate: payload.birthDate.trim(),
    },
  });
}

/** API-ACC-13: 재설정 문자 확인 시작 */
export function startPasswordResetChallenge(phone: string): Promise<PhoneChallengeResponse> {
  return apiRequest<PhoneChallengeResponse>('/account/password-resets/challenges', {
    method: 'POST',
    body: { phone: normalizeDomesticPhoneDigits(phone) },
  });
}

/** API-ACC-14: 비밀번호 재설정 */
export function submitPasswordReset(
  payload: PasswordResetRequest,
): Promise<PasswordResetResponse> {
  return apiRequest<PasswordResetResponse>('/account/password-resets', {
    method: 'POST',
    body: {
      phone: normalizeDomesticPhoneDigits(payload.phone),
      verificationId: payload.verificationId,
      name: payload.name.trim(),
      birthDate: payload.birthDate.trim(),
      newPassword: payload.newPassword,
    },
  });
}

// =========================================================================
// Phase 3: Social Login / Link / Unlink · Member Withdrawal & Result
// =========================================================================

/** API-ACC-05: 소셜 인가 시작(로그인) */
export function startSocialLoginAuth(
  provider: SocialProviderCode,
): Promise<SocialAuthorizationResponse> {
  return apiRequest<SocialAuthorizationResponse>('/account/social/login-authorizations', {
    method: 'POST',
    body: { provider },
  });
}

/** API-ACC-06: 소셜 콜백 완료(로그인) */
export function completeSocialLoginCallback(
  payload: SocialLoginCallbackRequest,
): Promise<SocialLoginCallbackResponse> {
  return apiRequest<SocialLoginCallbackResponse>('/account/social/login-callbacks', {
    method: 'POST',
    body: payload,
  });
}

/** API-ACC-22: 소셜 연결 시작 */
export function startSocialLinkAuth(
  provider: SocialProviderCode,
): Promise<SocialAuthorizationResponse> {
  return apiRequest<SocialAuthorizationResponse>('/me/account/social-links/authorizations', {
    method: 'POST',
    auth: true,
    body: { provider },
  });
}

/** API-ACC-23: 소셜 콜백 완료(연결) */
export function completeSocialLinkCallback(
  payload: SocialLinkCallbackRequest,
): Promise<SocialLinkCallbackResponse> {
  return apiRequest<SocialLinkCallbackResponse>('/me/account/social-links/callbacks', {
    method: 'POST',
    auth: true,
    body: payload,
  });
}

/** API-ACC-95: 소셜 계정 연결 해제 */
export function unlinkSocialAccount(
  payload: SocialUnlinkRequest,
): Promise<SocialUnlinkResponse> {
  return apiRequest<SocialUnlinkResponse>('/me/account/social-links/unlinks', {
    method: 'POST',
    auth: true,
    body: payload,
  });
}

/** API-ACC-76: 탈퇴 결과 확인 증표 사전 발급 */
export function issueWithdrawalReceipt(): Promise<WithdrawalReceiptResponse> {
  return apiRequest<WithdrawalReceiptResponse>('/me/account/withdrawal-receipts', {
    method: 'POST',
    auth: true,
  });
}

/** API-ACC-24: 소셜 인가 시작(탈퇴 재인증) */
export function startWithdrawalReauthAuth(
  provider: SocialProviderCode,
): Promise<SocialAuthorizationResponse> {
  return apiRequest<SocialAuthorizationResponse>('/me/account/withdrawal-reauths/authorizations', {
    method: 'POST',
    auth: true,
    body: { provider },
  });
}

/** API-ACC-25: 소셜 콜백 완료(탈퇴 재인증) */
export function completeWithdrawalReauthCallback(
  payload: WithdrawalReauthCallbackRequest,
): Promise<WithdrawalReauthCallbackResponse> {
  return apiRequest<WithdrawalReauthCallbackResponse>('/me/account/withdrawal-reauths/callbacks', {
    method: 'POST',
    auth: true,
    body: payload,
  });
}

/** API-ACC-26: 탈퇴 신청 */
export function submitWithdrawal(
  payload: WithdrawalSubmitRequest,
): Promise<WithdrawalSubmitResponse> {
  return apiRequest<WithdrawalSubmitResponse>('/me/account/withdrawals', {
    method: 'POST',
    auth: true,
    body: payload,
  });
}

/** API-ACC-15: 탈퇴 결과 조회 (비로그인 공개 경로) */
export function lookupWithdrawalResult(receipt: string): Promise<WithdrawalResultResponse> {
  return apiRequest<WithdrawalResultResponse>('/account/withdrawal-results', {
    method: 'POST',
    body: { receipt },
  });
}

// =========================================================================
// Phase 4: Security Reauth · Phone Change · Rephone · Recovery · Reissue
// =========================================================================

/** API-ACC-80: 보안 목적 문자 인증 시작 (CHANGE · RECOVERY) */
export function startSecurityPhoneVerification(
  payload: SecurityPhoneVerificationRequest,
): Promise<PhoneChallengeResponse> {
  return apiRequest<PhoneChallengeResponse>('/account/phone-verifications', {
    method: 'POST',
    body: {
      phone: normalizeDomesticPhoneDigits(payload.phone),
      purpose: payload.purpose,
      flowId: payload.flowId,
      bindingProof: payload.bindingProof,
    },
  });
}

/** API-ACC-86: 기존 수단 재인증 (CHANGE · REISSUE) */
export function reauthenticateSecurity(
  payload: SecurityReauthRequest,
): Promise<SecurityReauthResponse> {
  return apiRequest<SecurityReauthResponse>('/me/account/security-reauths', {
    method: 'POST',
    auth: true,
    body: payload,
  });
}

/** API-ACC-87: 소셜 재인증 시작 (CHANGE · RECOVERY · REISSUE) */
export function startSecuritySocialAuth(
  payload: SecuritySocialAuthRequest,
): Promise<SecuritySocialAuthResponse> {
  return apiRequest<SecuritySocialAuthResponse>('/account/security-social-authorizations', {
    method: 'POST',
    body: payload,
  });
}

/** API-ACC-88: 소셜 재인증 완료 */
export function completeSecuritySocialCallback(
  payload: SecuritySocialCallbackRequest,
): Promise<SecuritySocialCallbackResponse> {
  return apiRequest<SecuritySocialCallbackResponse>('/account/security-social-callbacks', {
    method: 'POST',
    body: payload,
  });
}

/** API-ACC-82: 번호 변경 (Idempotency-Key 필수) */
export function changePhoneNumber(
  payload: PhoneChangeRequest,
  idempotencyKey: string,
): Promise<PhoneChangeResponse> {
  return apiRequest<PhoneChangeResponse>('/me/account/phone-changes', {
    method: 'POST',
    auth: true,
    idempotencyKey,
    body: {
      newPhone: normalizeDomesticPhoneDigits(payload.newPhone),
      verificationId: payload.verificationId,
      reauthProof: payload.reauthProof,
    },
  });
}

/** API-ACC-91: 번호가 떼인 계정의 새 번호 등록 */
export function registerDetachedPhone(
  payload: PhoneRegistrationRequest,
): Promise<PhoneRegistrationResponse> {
  return apiRequest<PhoneRegistrationResponse>('/account/phone-registrations', {
    method: 'POST',
    body: {
      rephoneProof: payload.rephoneProof,
      newPhone: normalizeDomesticPhoneDigits(payload.newPhone),
      verificationId: payload.verificationId,
    },
  });
}

/** API-ACC-83: 계정 복구 (Idempotency-Key 필수) */
export function recoverAccount(
  payload: AccountRecoveryRequest,
  idempotencyKey: string,
): Promise<AccountRecoveryResponse> {
  const body: Record<string, string> = {
    previousPhone: normalizeDomesticPhoneDigits(payload.previousPhone),
    newPhone: normalizeDomesticPhoneDigits(payload.newPhone),
    verificationId: payload.verificationId,
  };
  if (payload.socialProof) body.socialProof = payload.socialProof;
  if (payload.recoveryCode) body.recoveryCode = payload.recoveryCode.trim();
  if (payload.currentPassword) body.currentPassword = payload.currentPassword;
  if (payload.newPassword) body.newPassword = payload.newPassword;

  return apiRequest<AccountRecoveryResponse>('/account/recoveries', {
    method: 'POST',
    idempotencyKey,
    body,
  });
}

/** API-ACC-84: 복구 코드 교체 (Idempotency-Key 필수) */
export function reissueRecoveryCode(
  payload: RecoveryCodeReissueRequest,
  idempotencyKey: string,
): Promise<RecoveryCodeReissueResponse> {
  return apiRequest<RecoveryCodeReissueResponse>('/me/account/recovery-codes', {
    method: 'POST',
    auth: true,
    idempotencyKey,
    body: payload,
  });
}
