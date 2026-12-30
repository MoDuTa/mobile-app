export type ApiErrorResponse = {
  code?: string;
  message?: string;
  requestId?: string;
};

export const ACCOUNT_ERROR_MESSAGES: Record<string, string> = {
  ACC_INVALID_REQUEST: '입력값을 확인해 주세요.',
  ACC_CODE_NOT_VERIFIED: '인증 근거를 확인할 수 없어요. 다시 확인해 주세요.',
  ACC_CODE_RESEND_LIMITED: '아직 다시 인증을 요청할 수 없어요.',
  ACC_LOGIN_FAILED: '아이디 또는 비밀번호를 확인해 주세요.',
  ACC_TOKEN_INVALID: '세션이 만료됐어요. 다시 로그인해 주세요.',
  ACC_TOKEN_REUSED: '보안을 위해 로그아웃됐어요. 다시 로그인해 주세요.',
  ACC_LOGOUT_ONLY: '지금은 로그아웃만 할 수 있어요.',
  ACC_PASSWORD_MISMATCH: '현재 비밀번호가 맞지 않아요.',
  ACC_PASSWORD_SAME: '지금 비밀번호나 로그인 아이디와 다른 비밀번호를 입력해 주세요.',
  ACC_CREDENTIAL_CHANGED: '비밀번호나 세션이 바뀌었어요. 다시 로그인해 주세요.',
  ACC_SESSION_NOT_ISSUED: '로그인을 완료하지 못했어요. 다시 로그인해 주세요.',
  ACC_SESSION_SYNC_FAILED: '일시적인 오류가 발생했어요. 잠시 후 다시 시도해 주세요.',
  ACC_PHONE_UNAVAILABLE: '이 전화번호로는 진행할 수 없어요. 로그인, 이관 회원 첫 로그인, 아이디 찾기 또는 고객센터를 이용해 주세요.',
  ACC_SIGNUP_IN_PROGRESS: '가입이 진행 중이에요. 잠시 후 다시 시도해 주세요.',
  ACC_LOGIN_ID_TAKEN: '이미 쓰이는 아이디예요. 다른 아이디를 입력해 주세요.',
  ACC_SIGNUP_PROOF_INVALID: '가입 인증이 만료됐거나 입력이 처음과 달라요. 전화번호 인증부터 다시 진행해 주세요.',
  ACC_CONSENT_REJECTED: '동의 내용을 확인할 수 없어요. 약관을 다시 확인하고 제출해 주세요.',
  ACC_CONSENT_INPUT_CONFLICT: '처음 제출한 동의 내용과 달라요.',
  ACC_CONSENT_NOT_APPROVED: '동의가 아직 확인되지 않았어요. 약관 동의 단계를 먼저 완료해 주세요.',
  ACC_FIRST_LOGIN_PROOF_INVALID: '인증이 만료됐어요. 전화번호 인증부터 다시 진행해 주세요.',
  ACC_FIRST_LOGIN_IDENTITY_MISMATCH: '입력한 정보가 기존 서비스의 등록 정보와 달라요. 등록 정보를 확인해 주세요.',
  ACC_SERVICE_NOT_OPENED: '아직 서비스 개시 전이에요. 개시 뒤에 이용해 주세요.',
  ACC_FIRST_LOGIN_UNAVAILABLE: '첫 로그인을 진행할 수 없어요. 로그인하거나 기존 기관에 문의해 주세요.',
  ACC_RESET_FAILED: '비밀번호를 재설정하지 못했어요. 처음부터 다시 진행해 주세요.',
  ACC_SOCIAL_AUTH_INVALID: '소셜 인증을 처음부터 다시 진행해 주세요.',
  ACC_SOCIAL_PROVIDER_UNAVAILABLE: '소셜 로그인 제공자가 응답하지 않아요. 잠시 후 다시 시도해 주세요.',
  ACC_SOCIAL_IDENTITY_MISMATCH: '로그인한 계정에 연결된 소셜 계정이 아니에요.',
  ACC_SOCIAL_LINK_EXISTS: '이미 연결된 소셜 계정이 있어요.',
  ACC_SOCIAL_LINKED_TO_OTHER: '이미 다른 모두타 계정에 연결된 소셜 계정이에요.',
  ACC_CONSENT_REQUIRED: '탈퇴 동의와 소멸 동의가 모두 필요해요.',
  ACC_REAUTH_PROOF_INVALID: '본인 확인이 만료됐어요. 다시 인증해 주세요.',
  ACC_WITHDRAWAL_RECEIPT_EXPIRED: '확인 기간이 지났어요. 탈퇴를 새로 신청해 주세요.',
  ACC_RESULT_UNCONFIRMED: '결과를 확인할 수 없어요. 다시 신청하지 말고 잠시 후 결과 조회만 다시 시도해 주세요.',
  ACC_REPHONE_PROOF_INVALID: '인증이 만료됐어요. 다시 로그인해 주세요.',
  ACC_KEY_CONFLICT: '같은 요청 번호에 다른 내용이 들어왔어요. 다시 시도해 주세요.',
  ACC_WITHDRAWAL_IN_PROGRESS: '탈퇴를 처리하고 있어요. 결과를 확인해 주세요.',
  ACC_RECENT_LOGIN_REQUIRED: '보안을 위해 다시 로그인한 뒤 진행해 주세요.',
  ACC_ACCOUNT_NOT_ACTIVE: '지금 계정 상태에서는 진행할 수 없어요.',
  ACC_TEMPORARY_UNAVAILABLE: '잠시 후 다시 시도해 주세요.',
  POL_PRESENTATION_UNAVAILABLE: '약관 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
  GWY_AUTH_REQUIRED: '로그인이 필요해요. 다시 로그인해 주세요.',
  GWY_TOKEN_EXPIRED: '세션이 만료됐어요. 다시 로그인해 주세요.',
  GWY_SESSION_ENDED: '로그인이 만료됐거나 다른 기기에서 로그인했어요. 다시 로그인해 주세요.',
  GWY_FORBIDDEN: '현재 세션에서는 이용할 수 없는 기능이에요.',
  GWY_RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
  GWY_LIMIT_UNAVAILABLE: '일시적으로 요청을 처리할 수 없어요. 잠시 후 다시 시도해 주세요.',
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly serverMessage: string;
  readonly requestId?: string;
  readonly retryAfterSeconds?: number;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId?: string;
    retryAfterSeconds?: number;
    isNetworkError?: boolean;
    isTimeout?: boolean;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.serverMessage = params.message;
    this.requestId = params.requestId;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.isNetworkError = Boolean(params.isNetworkError);
    this.isTimeout = Boolean(params.isTimeout);
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function getUserErrorMessage(error: unknown, fallback = '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'): string {
  if (!isApiError(error)) {
    return fallback;
  }
  if (error.isTimeout) {
    return '서버 응답이 지연되고 있어요. 잠시 후 다시 시도해 주세요.';
  }
  if (error.isNetworkError) {
    return '네트워크 연결을 확인한 뒤 다시 시도해 주세요.';
  }
  if (error.status === 429 && error.retryAfterSeconds && error.retryAfterSeconds > 0) {
    return `요청이 너무 많아요. ${error.retryAfterSeconds}초 뒤에 다시 시도해 주세요.`;
  }
  if (error.code && ACCOUNT_ERROR_MESSAGES[error.code]) {
    return ACCOUNT_ERROR_MESSAGES[error.code];
  }
  return error.serverMessage || fallback;
}
