import { apiRequest, apiRequestEnvelope } from '@/lib/api/client';
import { isApiConfigured } from '@/lib/api/config';
import { ApiError } from '@/lib/api/errors';
import { extractTenantCodeFromScopedId, isValidTenantCode } from '@/features/report/tenants';
import type {
  PublicStationDetail,
  PublicStationSummary,
  StationMapBounds,
  StationMapCluster,
  StationMapPage,
  StationMapResponse,
  StationSearchPage,
  StationSearchResponse,
} from './types';

/**
 * 대여소(Station) 공개 조회 API 클라이언트 (비로그인 허용)
 * 기준: MoDuTa/backend@62adcca3 docs/station/Station_API명세서.md (API-STN-01, 02, 03)
 */

export function isStationApiConfigured(): boolean {
  return isApiConfigured();
}

function assertValidTenantId(tenantId: string): void {
  if (!isValidTenantCode(tenantId)) {
    throw new ApiError({
      status: 400,
      code: 'STN_INVALID_INPUT',
      message: '유효한 지자체 번호(001~999)가 필요합니다.',
    });
  }
}

/**
 * API-STN-01 · GET /api/station/maps
 * 지도 범위 조회 (500곳 이하 POINTS, 501곳 이상 CLUSTERS 최대 400칸)
 */
export async function getStationMap(
  tenantId: string,
  bounds: StationMapBounds,
): Promise<StationMapResponse> {
  assertValidTenantId(tenantId);
  if (
    !Number.isFinite(bounds.south) ||
    !Number.isFinite(bounds.west) ||
    !Number.isFinite(bounds.north) ||
    !Number.isFinite(bounds.east) ||
    bounds.south < -90 ||
    bounds.north > 90 ||
    bounds.west < -180 ||
    bounds.east > 180 ||
    bounds.south >= bounds.north ||
    bounds.west >= bounds.east
  ) {
    throw new ApiError({
      status: 400,
      code: 'STN_INVALID_INPUT',
      message: '지도 조회 범위 좌표가 올바르지 않습니다.',
    });
  }

  const qs = new URLSearchParams({
    south: String(bounds.south),
    west: String(bounds.west),
    north: String(bounds.north),
    east: String(bounds.east),
  }).toString();

  const envelope = await apiRequestEnvelope<{
    data: (PublicStationSummary | StationMapCluster)[];
    page: StationMapPage;
  }>(`/station/maps?${qs}`, {
    method: 'GET',
    auth: false,
    headers: { 'X-Tenant-ID': tenantId },
  });

  const mode = envelope.page?.mode === 'CLUSTERS' ? 'CLUSTERS' : 'POINTS';
  const page: StationMapPage = envelope.page ?? {
    nextCursor: null,
    size: mode === 'CLUSTERS' ? 400 : 500,
    mode,
    tenantGuide: 'NORMAL',
    hasReturnStation: true,
  };

  if (mode === 'CLUSTERS') {
    return {
      mode: 'CLUSTERS',
      data: Array.isArray(envelope.data) ? (envelope.data as StationMapCluster[]) : [],
      page,
    };
  }
  return {
    mode: 'POINTS',
    data: Array.isArray(envelope.data) ? (envelope.data as PublicStationSummary[]) : [],
    page,
  };
}

/**
 * API-STN-02 · GET /api/station/searches
 * 대여소 이름 검색 (공백 제거 후 1글자 이상, 최대 500곳, hasMore)
 */
export async function searchStations(
  tenantId: string,
  query: string,
): Promise<StationSearchResponse> {
  assertValidTenantId(tenantId);
  const trimmed = query.trim();
  if (!trimmed) {
    throw new ApiError({
      status: 400,
      code: 'STN_QUERY_REQUIRED',
      message: '대여소 이름을 입력해 주세요.',
    });
  }

  const qs = new URLSearchParams({ q: trimmed }).toString();
  const envelope = await apiRequestEnvelope<{
    data: PublicStationSummary[];
    page: StationSearchPage;
  }>(`/station/searches?${qs}`, {
    method: 'GET',
    auth: false,
    headers: { 'X-Tenant-ID': tenantId },
  });

  return {
    data: Array.isArray(envelope.data) ? envelope.data : [],
    page: envelope.page ?? {
      nextCursor: null,
      size: 500,
      hasMore: false,
      tenantGuide: 'NORMAL',
      hasReturnStation: true,
    },
  };
}

/**
 * API-STN-03 · GET /api/station/stations/{stationId}
 * 공개 대여소 상세 조회 (주소, 거치대 수, 운영시간, 휴무 안내 포함)
 */
export async function getPublicStationDetail(
  tenantId: string,
  stationId: string,
): Promise<PublicStationDetail> {
  assertValidTenantId(tenantId);
  const trimmedId = stationId.trim();
  if (!trimmedId) {
    throw new ApiError({
      status: 400,
      code: 'STN_INVALID_INPUT',
      message: '대여소 번호가 필요합니다.',
    });
  }
  const prefix = extractTenantCodeFromScopedId(trimmedId);
  if (prefix && prefix !== tenantId) {
    throw new ApiError({
      status: 404,
      code: 'STN_PUBLIC_STATION_NOT_FOUND',
      message: '공개된 대여소를 찾을 수 없습니다.',
    });
  }

  const encodedId = encodeURIComponent(trimmedId);
  return apiRequest<PublicStationDetail>(`/station/stations/${encodedId}`, {
    method: 'GET',
    auth: false,
    headers: { 'X-Tenant-ID': tenantId },
  });
}
