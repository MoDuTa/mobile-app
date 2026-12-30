import { isApiError } from '@/lib/api/errors';

/**
 * 대여(rental) API 오류 코드 → 시민 안내 메시지 매핑
 * 기준: MoDuTa/backend@cfc039a2 docs/rental/Rent_API명세서.md 6.1
 */
const RENTAL_ERROR_MESSAGES: Record<string, string> = {
  RNT_INVALID_REQUEST: '입력값을 확인해 주세요.',
  RNT_PERIOD_TOO_LONG: '한 번에 최대 1년까지 조회할 수 있어요.',
  RNT_TENANT_MISMATCH: '이 지역의 자전거·대여가 아니에요.',
  RNT_RENT_REQUEST_NOT_FOUND: '대여 요청을 찾을 수 없어요. QR부터 다시 시도해 주세요.',
  RNT_RENTAL_NOT_FOUND: '진행 중인 대여를 찾을 수 없어요.',
  RNT_RIDE_NOT_FOUND: '이용 내역을 찾을 수 없어요. 1년이 지난 대여는 상세 조회가 제한돼요.',
  RNT_DETAIL_NOT_SWITCHED: '상세 정보를 지금 불러올 수 없어요. 잠시 후 목록을 새로고침한 뒤 다시 시도해 주세요.',
  RNT_TEMPORARILY_UNAVAILABLE: '대여 정보를 일시적으로 확인할 수 없어요. 잠시 후 다시 시도해 주세요.',
  RNT_DEPENDENCY_UNAVAILABLE: '일시적으로 서비스를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.',
  GWY_AUTH_REQUIRED: '로그인이 필요해요. 다시 로그인해 주세요.',
  GWY_TOKEN_EXPIRED: '로그인 세션이 만료됐어요. 다시 로그인해 주세요.',
  GWY_SESSION_ENDED: '다른 기기에서 로그인했거나 세션이 종료됐어요. 다시 로그인해 주세요.',
  GWY_FORBIDDEN: '접근 권한이 없어요.',
  GWY_TENANT_NOT_FOUND: '해당 지자체 정보를 찾을 수 없어요.',
  GWY_TENANT_REMOVED: '운영이 종료되어 철거된 지자체예요.',
  NETWORK_ERROR: '네트워크 연결을 확인한 뒤 다시 시도해 주세요.',
  CLIENT_TIMEOUT: '요청 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.',
};

export function getRentalErrorMessage(
  error: unknown,
  fallback = '대여 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
): string {
  if (isApiError(error)) {
    if (error.code && RENTAL_ERROR_MESSAGES[error.code]) {
      return RENTAL_ERROR_MESSAGES[error.code];
    }
    if (error.isTimeout) return RENTAL_ERROR_MESSAGES.CLIENT_TIMEOUT;
    if (error.isNetworkError) return RENTAL_ERROR_MESSAGES.NETWORK_ERROR;
    if (error.message.trim()) return error.message;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export function isRentalTemporarilyUnavailable(error: unknown): boolean {
  if (!isApiError(error)) return false;
  return (
    error.status === 503 ||
    error.status === 504 ||
    error.code === 'RNT_TEMPORARILY_UNAVAILABLE' ||
    error.code === 'RNT_DEPENDENCY_UNAVAILABLE' ||
    error.isNetworkError ||
    error.isTimeout
  );
}

export function isDetailNotSwitchedError(error: unknown): boolean {
  return isApiError(error) && error.status === 409 && error.code === 'RNT_DETAIL_NOT_SWITCHED';
}
