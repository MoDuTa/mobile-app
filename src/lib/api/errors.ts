export type ApiErrorResponse = {
  code?: string;
  message?: string;
  requestId?: string;
};

export const ACCOUNT_ERROR_MESSAGES: Record<string, string> = {
  ACC_INVALID_REQUEST: '입력값을 확인해 주세요.',
  ACC_LOGIN_FAILED: '아이디 또는 비밀번호를 확인해 주세요.',
  ACC_TOKEN_INVALID: '세션이 만료됐어요. 다시 로그인해 주세요.',
  ACC_TOKEN_REUSED: '보안을 위해 로그아웃됐어요. 다시 로그인해 주세요.',
  ACC_LOGOUT_ONLY: '지금은 로그아웃만 할 수 있어요.',
  ACC_PASSWORD_MISMATCH: '현재 비밀번호가 맞지 않아요.',
  ACC_PASSWORD_SAME: '지금 비밀번호나 로그인 아이디와 다른 비밀번호를 입력해 주세요.',
  ACC_CREDENTIAL_CHANGED: '비밀번호나 세션이 바뀌었어요. 다시 로그인해 주세요.',
  ACC_SESSION_NOT_ISSUED: '로그인을 완료하지 못했어요. 다시 로그인해 주세요.',
  ACC_SESSION_SYNC_FAILED: '일시적인 오류가 발생했어요. 잠시 후 다시 시도해 주세요.',
  ACC_WITHDRAWAL_IN_PROGRESS: '탈퇴를 처리하고 있어요. 결과를 확인해 주세요.',
  ACC_RECENT_LOGIN_REQUIRED: '보안을 위해 다시 로그인한 뒤 진행해 주세요.',
  ACC_ACCOUNT_NOT_ACTIVE: '지금 계정 상태에서는 진행할 수 없어요.',
  ACC_TEMPORARY_UNAVAILABLE: '잠시 후 다시 시도해 주세요.',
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
