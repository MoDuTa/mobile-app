/**
 * Report 서비스(API-RPT-01~03) 및 Gateway 공통 오류 코드 정의
 * 기준: MoDuTa/backend@c50a764 docs/report/Report_API명세서.md 6장
 */

export type ReportErrorCode =
  | 'RPT_INVALID_INPUT'
  | 'RPT_TENANT_MISMATCH'
  | 'RPT_SESSION_TYPE_INVALID'
  | 'RPT_WITHDRAWING_NOT_ALLOWED'
  | 'RPT_REPORTER_MISMATCH'
  | 'RPT_REPORT_NOT_FOUND'
  | 'RPT_BIKE_NOT_REGISTERED'
  | 'RPT_NO_REPORTABLE_RENTAL'
  | 'RPT_DUPLICATE_REPORT'
  | 'RPT_REQUEST_KEY_CONFLICT'
  | 'GWY_AUTH_REQUIRED'
  | 'GWY_TOKEN_EXPIRED'
  | 'GWY_SESSION_ENDED'
  | 'GWY_FORBIDDEN'
  | 'GWY_TENANT_NOT_FOUND'
  | 'GWY_TENANT_REMOVED'
  | 'GWY_RATE_LIMITED'
  | 'GWY_UPSTREAM_UNAVAILABLE'
  | 'GWY_UPSTREAM_TIMEOUT';

export type ApiErrorBody = {
  code?: string;
  message?: string;
  requestId?: string;
};

export const REPORT_ERROR_MESSAGES: Record<string, string> = {
  RPT_INVALID_INPUT: '입력 항목을 확인해 주세요.',
  RPT_TENANT_MISMATCH: '신고 대상의 지자체가 맞지 않습니다.',
  RPT_SESSION_TYPE_INVALID: '신고할 수 없는 로그인 상태입니다. 다시 로그인해 주세요.',
  RPT_WITHDRAWING_NOT_ALLOWED: '탈퇴 처리 중에는 반납 확인 실패 신고만 할 수 있습니다.',
  RPT_REPORTER_MISMATCH: '본인의 대여만 신고할 수 있습니다.',
  RPT_REPORT_NOT_FOUND: '신고를 조회할 수 없습니다.',
  RPT_BIKE_NOT_REGISTERED: '등록되지 않은 자전거입니다. 번호를 다시 확인해 주세요.',
  RPT_NO_REPORTABLE_RENTAL: '신고할 수 있는 대여가 없습니다.',
  RPT_DUPLICATE_REPORT: '이미 접수된 신고가 있습니다. 내 신고 내역에서 확인해 주세요.',
  RPT_REQUEST_KEY_CONFLICT: '이전 요청과 내용이 다릅니다. 다시 시도해 주세요.',
  GWY_AUTH_REQUIRED: '로그인이 필요합니다. 다시 로그인해 주세요.',
  GWY_TOKEN_EXPIRED: '세션이 만료됐어요. 다시 로그인해 주세요.',
  GWY_SESSION_ENDED: '로그인이 만료됐거나 다른 기기에서 로그인했어요. 다시 로그인해 주세요.',
  GWY_FORBIDDEN: '현재 세션에서는 이용할 수 없는 기능이에요.',
  GWY_TENANT_NOT_FOUND: '선택한 지자체 정보를 찾을 수 없습니다.',
  GWY_TENANT_REMOVED: '운영이 종료되어 조회할 수 없는 지자체입니다.',
  GWY_RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
  GWY_UPSTREAM_UNAVAILABLE: '신고 서비스가 잠시 응답하지 않아요. 잠시 후 다시 시도해 주세요.',
  GWY_UPSTREAM_TIMEOUT: '응답이 지연되고 있어요. 같은 요청으로 결과를 다시 확인해 주세요.',
};

export class ReportApiError extends Error {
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
    this.name = 'ReportApiError';
    this.status = params.status;
    this.code = params.code;
    this.serverMessage = params.message;
    this.requestId = params.requestId;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.isNetworkError = Boolean(params.isNetworkError);
    this.isTimeout = Boolean(params.isTimeout);
  }
}

export function isReportApiError(error: unknown): error is ReportApiError {
  return error instanceof ReportApiError;
}

export function getReportErrorMessage(
  error: unknown,
  fallback = '신고 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
): string {
  if (!isReportApiError(error)) {
    return fallback;
  }
  if (error.isTimeout) {
    return '서버 응답이 지연되고 있어요. 같은 요청으로 접수 상태를 다시 확인해 주세요.';
  }
  if (error.isNetworkError) {
    return '네트워크 연결을 확인한 뒤 다시 시도해 주세요.';
  }
  if (error.status === 429 && error.retryAfterSeconds && error.retryAfterSeconds > 0) {
    return `요청이 너무 많아요. ${error.retryAfterSeconds}초 뒤에 다시 시도해 주세요.`;
  }
  if (error.code && REPORT_ERROR_MESSAGES[error.code]) {
    return REPORT_ERROR_MESSAGES[error.code];
  }
  return error.serverMessage || fallback;
}

/**
 * API-RPT-01 멱등 키 정책:
 * - 네트워크 오류·타임아웃·504·503 등 응답 유실 가능 오류는 같은 Idempotency-Key를 유지해 재확인한다.
 * - 입력/대상 오류 또는 미등록 자전거 거절(404 RPT_BIKE_NOT_REGISTERED) 등 확정된 거절 뒤
 *   사용자가 내용을 고쳐 다시 제출할 때는 새 Idempotency-Key를 발급해야 한다.
 */
export function shouldKeepIdempotencyKeyForRetry(error: unknown): boolean {
  if (!isReportApiError(error)) return false;
  if (error.isTimeout || error.isNetworkError) return true;
  if (error.status === 503 || error.status === 504 || error.status >= 500) return true;
  return false;
}
