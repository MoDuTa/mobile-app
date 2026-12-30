import { isApiError } from '@/lib/api/errors';

/**
 * 대여소(Station) API 오류 코드 → 시민 안내 메시지 매핑
 * 기준: MoDuTa/backend@62adcca3 docs/station/Station_API명세서.md 6장
 */
const STATION_ERROR_MESSAGES: Record<string, string> = {
  STN_INVALID_INPUT: '지도 범위 또는 요청 형식을 확인해 주세요.',
  STN_QUERY_REQUIRED: '대여소 이름을 한 글자 이상 입력해 주세요.',
  STN_MAP_HIDDEN: '현재 지도에서 볼 수 없는 지역이에요.',
  STN_PUBLIC_STATION_NOT_FOUND: '공개된 대여소를 찾을 수 없어요.',
  STN_MAP_UNAVAILABLE: '선택한 지역의 대여소 정보를 조회할 수 없어요. 잠시 후 다시 시도해 주세요.',
  STN_SERVICE_UNAVAILABLE: '잠시 후 다시 확인해 주세요.',
  GWY_TENANT_NOT_FOUND: '등록되지 않은 지자체예요.',
  GWY_TENANT_REMOVED: '운영이 종료되어 철거된 지자체예요. 이전 이용 내역은 내역 화면에서 확인할 수 있어요.',
  NETWORK_ERROR: '네트워크 연결을 확인한 뒤 다시 시도해 주세요.',
  CLIENT_TIMEOUT: '요청 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.',
};

export function getStationErrorMessage(
  error: unknown,
  fallback = '대여소 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
): string {
  if (isApiError(error)) {
    if (error.code && STATION_ERROR_MESSAGES[error.code]) {
      return STATION_ERROR_MESSAGES[error.code];
    }
    if (error.isTimeout) return STATION_ERROR_MESSAGES.CLIENT_TIMEOUT;
    if (error.isNetworkError) return STATION_ERROR_MESSAGES.NETWORK_ERROR;
    if (error.message.trim()) return error.message;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export function isTenantRemovedError(error: unknown): boolean {
  return isApiError(error) && (error.status === 410 || error.code === 'GWY_TENANT_REMOVED');
}

export function isMapHiddenError(error: unknown): boolean {
  return isApiError(error) && (error.code === 'STN_MAP_HIDDEN' || error.code === 'GWY_TENANT_NOT_FOUND');
}

export function isPublicStationNotFoundError(error: unknown): boolean {
  return isApiError(error) && error.code === 'STN_PUBLIC_STATION_NOT_FOUND';
}
