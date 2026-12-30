import { isApiError } from '@/lib/api/errors';

/**
 * 청구(billing) · 결제(payment) API 오류 코드 → 시민 안내 메시지 매핑
 * 기준: MoDuTa/backend@62adcca3
 */
const BILLING_PAYMENT_ERROR_MESSAGES: Record<string, string> = {
  BIL_INVALID_INPUT: '요청 정보를 확인해 주세요.',
  BIL_FORBIDDEN: '접근 권한이 없어요.',
  BIL_TENANT_REQUIRED: '지자체를 선택해 주세요.',
  BIL_TENANT_COPY_MISSING: '선택한 지자체의 이용권 정보를 확인하고 있어요. 잠시 후 다시 시도해 주세요.',
  BIL_ATTEMPT_NOT_FOUND: '요청한 결제 반영 정보를 찾을 수 없어요.',
  PAY_INVALID_INPUT: '결제 요청 형식을 확인해 주세요.',
  PAY_PERIOD_INVALID: '조회 기간이 올바르지 않아요. 시작일과 종료일을 확인해 주세요.',
  PAY_CURSOR_INVALID: '목록을 처음부터 다시 불러와 주세요.',
  PAY_PAYMENT_NOT_FOUND: '결제 정보를 찾을 수 없어요.',
  PAY_SERVICE_UNAVAILABLE: '결제 서비스를 일시적으로 이용할 수 없어요. 잠시 후 다시 시도해 주세요.',
  GWY_AUTH_REQUIRED: '로그인이 필요해요. 다시 로그인해 주세요.',
  GWY_TOKEN_EXPIRED: '로그인 세션이 만료됐어요. 다시 로그인해 주세요.',
  GWY_SESSION_ENDED: '다른 기기에서 로그인했거나 세션이 종료됐어요. 다시 로그인해 주세요.',
  GWY_FORBIDDEN: '현재 세션에서는 이용할 수 없는 기능이에요.',
  NETWORK_ERROR: '네트워크 연결을 확인한 뒤 다시 시도해 주세요.',
  CLIENT_TIMEOUT: '요청 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.',
};

export function getBillingPaymentErrorMessage(
  error: unknown,
  fallback = '정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
): string {
  if (isApiError(error)) {
    if (error.code && BILLING_PAYMENT_ERROR_MESSAGES[error.code]) {
      return BILLING_PAYMENT_ERROR_MESSAGES[error.code];
    }
    if (error.isTimeout) return BILLING_PAYMENT_ERROR_MESSAGES.CLIENT_TIMEOUT;
    if (error.isNetworkError) return BILLING_PAYMENT_ERROR_MESSAGES.NETWORK_ERROR;
    if (error.message.trim()) return error.message;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}
