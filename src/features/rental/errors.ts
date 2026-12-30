import { isApiError } from '@/lib/api/errors';

/**
 * 대여(rental) API 오류 코드 → 시민 안내 메시지 매핑
 * 기준: MoDuTa/backend@cfc039a2 docs/rental/Rent_API명세서.md 6.1
 */
const RENTAL_ERROR_MESSAGES: Record<string, string> = {
  RNT_INVALID_REQUEST: '입력값을 확인해 주세요.',
  RNT_PERIOD_TOO_LONG: '한 번에 최대 1년까지 조회할 수 있어요.',
  RNT_DEVICE_RESPONSE_INVALID: '자전거 응답을 확인하지 못했어요. 다시 시도해 주세요.',
  RNT_TENANT_MISMATCH: '이 지역의 자전거·대여가 아니에요.',
  RNT_NOT_OWNER: '본인의 대여 요청이 아니에요.',
  RNT_BIKE_NOT_FOUND: '자전거 번호를 다시 확인해 주세요.',
  RNT_RENT_REQUEST_NOT_FOUND: '대여 요청을 찾을 수 없어요. QR부터 다시 시도해 주세요.',
  RNT_RENTAL_NOT_FOUND: '진행 중인 대여를 찾을 수 없어요.',
  RNT_UNLOCK_REQUEST_NOT_FOUND: '임시잠금 해제 요청을 찾을 수 없어요. 다시 시도해 주세요.',
  RNT_RIDE_NOT_FOUND: '이용 내역을 찾을 수 없어요. 1년이 지난 대여는 상세 조회가 제한돼요.',
  RNT_SLOT_REQUEST_IN_PROGRESS: '결과 확인 중인 대여 요청이 있어요. 안 풀렸으면 신고해 주세요.',
  RNT_SLOT_RENTAL_IN_PROGRESS: '이용 중인 대여가 있어요. 먼저 반납해 주세요.',
  RNT_SLOT_OCCUPIED_OTHER_TENANT: '다른 지역에서 진행 중인 대여가 있어요.',
  RNT_RETURN_PROCESSING: '이전 대여를 정리하고 있어요. 잠시 후 다시 시도해 주세요.',
  RNT_WITHDRAWAL_IN_PROGRESS: '탈퇴 처리 중에는 대여할 수 없어요.',
  RNT_FEE_PENDING: '요금 반영 대기 중이에요. 잠시 후 다시 시도해 주세요.',
  RNT_BIKE_NOT_AVAILABLE: '대여할 수 없는 자전거예요. 다른 자전거를 이용해 주세요.',
  RNT_BIKE_DEVICE_CHECK: '단말 확인이 필요한 자전거예요. 다른 자전거를 이용해 주세요.',
  RNT_BIKE_DEVICE_NOT_LINKED: '대여할 수 없는 자전거예요. 다른 자전거를 이용해 주세요.',
  RNT_TENANT_NOT_RENTABLE: '지금은 대여할 수 없는 지역이에요.',
  RNT_POLICY_NOT_READY: '운영 정책 확인 중이에요. 잠시 후 다시 시도해 주세요.',
  RNT_UNPAID_EXISTS: '미납 요금이 있어 대여가 제한돼요. 미납 요금을 납부해 주세요.',
  RNT_PASS_REQUIRED: '이용권이 없거나 만료됐어요. 이용권을 구매해 주세요.',
  RNT_PASS_REFUNDING: '환불 중인 이용권이에요. 환불 완료 후 이용해 주세요.',
  RNT_TICKET_EXPIRED: '대여 시도 시간이 지났어요. QR부터 다시 시도해 주세요.',
  RNT_ATTEMPT_CLOSED: '이 요청으로는 더 시도할 수 없어요. 대여 결과를 확인해 주세요.',
  RNT_BIKE_TAKEN: '다른 이용자가 먼저 대여했어요. 다른 자전거를 이용해 주세요.',
  RNT_UNAUTHORIZED_OPEN: '대여할 수 없는 자전거예요. 다른 자전거를 이용해 주세요.',
  RNT_NOT_TEMP_LOCKED: '임시잠금 상태가 아니에요. 반납 확인을 눌러 주세요.',
  RNT_RENTAL_ENDED: '이미 종료된 대여예요.',
  RNT_DETAIL_NOT_SWITCHED: '상세 정보를 지금 불러올 수 없어요. 잠시 후 목록을 새로고침한 뒤 다시 시도해 주세요.',
  RNT_TEMPORARILY_UNAVAILABLE: '대여 정보를 일시적으로 확인할 수 없어요. 잠시 후 다시 시도해 주세요.',
  RNT_DEPENDENCY_UNAVAILABLE: '일시적으로 서비스를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.',
  SIM_INVALID_REQUEST: '가상 단말 요청 형식이 올바르지 않아요.',
  GWY_AUTH_REQUIRED: '로그인이 필요해요. 다시 로그인해 주세요.',
  GWY_TOKEN_EXPIRED: '로그인 세션이 만료됐어요. 다시 로그인해 주세요.',
  GWY_SESSION_ENDED: '다른 기기에서 로그인했거나 세션이 종료됐어요. 다시 로그인해 주세요.',
  GWY_FORBIDDEN: '접근 권한이 없어요.',
  GWY_TENANT_NOT_FOUND: '해당 지자체 정보를 찾을 수 없어요.',
  GWY_TENANT_REMOVED: '운영이 종료되어 철거된 지자체예요.',
  GWY_RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
  NETWORK_ERROR: '네트워크 연결을 확인한 뒤 다시 시도해 주세요.',
  CLIENT_TIMEOUT: '요청 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.',
};

export const RETURN_DENY_REASON_MESSAGES: Record<string, string> = {
  NO_BEACON: '대여소 구역이 아니에요. 등록된 대여소 안에서 잠가 주세요.',
  BEACON_UNKNOWN: '대여소 비콘을 확인할 수 없어요. 조금 이동한 뒤 다시 확인해 주세요.',
  STATION_CLOSED: '현재 운영하지 않는 대여소예요. 가까운 운영 대여소에 반납해 주세요.',
  GPS_TOO_FAR: '대여소와 위치가 떨어져 있어요. 대여소 구역 안에서 다시 확인해 주세요.',
  OTHER_TENANT: '다른 지자체 대여소예요. 대여한 지자체의 대여소에 반납해 주세요.',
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
