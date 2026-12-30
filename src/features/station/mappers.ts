import type { LiveStation } from '@/features/citizen/station-feed';
import {
  extractTenantCodeFromScopedId,
  getTenantDisplayName,
  isValidTenantCode,
  tenantOptionForCode,
} from '@/features/report/tenants';
import type {
  PublicStationSummary,
  StationInventory,
  StationMapBounds,
  StationTenantGuide,
} from './types';

/**
 * 활성 지자체별 기본 지도 조회 범위(API-TNT-01 연동 전 활성 배포 지역 기준).
 * TODO(tenant API 연동): API-TNT-01(GET /tenant/tenants?purpose=MAP) 연동 시 동적 지자체 목록·중심 좌표로 교체.
 */
export const DEFAULT_TENANT_BOUNDS: Record<string, StationMapBounds> = {
  '001': { south: 37.413, west: 126.764, north: 37.701, east: 127.184 },
  '002': { south: 36.18, west: 127.24, north: 36.49, east: 127.56 },
};

export function getDefaultBoundsForTenant(tenantId: string): StationMapBounds {
  return DEFAULT_TENANT_BOUNDS[tenantId] ?? DEFAULT_TENANT_BOUNDS['001'];
}

/**
 * Station API 2장 재고 표시 기준:
 * - INITIAL: 최초 변경 전 0대
 * - CURRENT: 실제 확인 수량(0대 포함)
 * - DELAYED / READ_FAILED: availableCount가 null이며 절대 0대로 표시하지 않음
 */
export function formatStationInventoryLabel(inventory: StationInventory): string {
  if (inventory.status === 'DELAYED') return '수량 갱신 지연';
  if (inventory.status === 'READ_FAILED') return '수량 조회 실패';
  const count = inventory.availableCount ?? 0;
  return `${count}대 대여 가능`;
}

export function formatStationStatusLabel(status: PublicStationSummary['status'], returnAllowed: boolean): string {
  if (status === 'PAUSED' || !returnAllowed) {
    return '일시 중지 · 반납 불가';
  }
  return '운영 중';
}

export function getBoundsForZoom(
  tenantId: string,
  zoom: number,
  center?: { latitude: number; longitude: number },
): StationMapBounds {
  const base = getDefaultBoundsForTenant(tenantId);
  const centerLat = center?.latitude ?? (base.south + base.north) / 2;
  const centerLng = center?.longitude ?? (base.west + base.east) / 2;
  const baseLatSpan = base.north - base.south;
  const baseLngSpan = base.east - base.west;
  // zoom 11 이하에서는 지자체 전체 범위, 확대할수록 반경을 절반씩 축소해 CLUSTERS → POINTS 전환
  const scale = zoom <= 11 ? 1 : 1 / Math.pow(2, Math.min(8, zoom - 11));
  const halfLat = Math.max(0.002, (baseLatSpan * scale) / 2);
  const halfLng = Math.max(0.002, (baseLngSpan * scale) / 2);

  return {
    south: Math.max(-89.999, Number((centerLat - halfLat).toFixed(6))),
    north: Math.min(89.999, Number((centerLat + halfLat).toFixed(6))),
    west: Math.max(-179.999, Number((centerLng - halfLng).toFixed(6))),
    east: Math.min(179.999, Number((centerLng + halfLng).toFixed(6))),
  };
}

/**
 * Station API 2장 지도 공개 판정 및 대여 지역 비교 안내:
 * 1) 진행 중 대여의 지자체와 지도 선택 지자체가 다르면 타 지역 반납 불가 안내만 우선 표시
 * 2) hasReturnStation === false면 "반납만 가능"보다 "현재 이 지역에는 반납할 곳이 없습니다"를 먼저 표시
 *    (같은 지역 대여 중이면 대여 화면 확인 및 잠금 후 미반납 시 요금 지속·반납 문제 신고 안내 포함)
 * 3) 그 외 SUSPENDED_RETURN_ONLY / ENDED_RETURN_ONLY 안내
 */
export function getStationRegionBanner(params: {
  tenantGuide: StationTenantGuide;
  hasReturnStation: boolean;
  selectedTenantId: string;
  activeRentalTenantId?: string;
}): { tone: 'amber' | 'plain'; message: string; showReturnReportAction?: boolean } | null {
  if (params.activeRentalTenantId && params.activeRentalTenantId !== params.selectedTenantId) {
    return {
      tone: 'amber',
      message: `자전거를 빌린 지역(${getTenantDisplayName(params.activeRentalTenantId)})에서만 반납할 수 있어요.`,
    };
  }
  if (!params.hasReturnStation) {
    if (params.activeRentalTenantId && params.activeRentalTenantId === params.selectedTenantId) {
      return {
        tone: 'amber',
        message:
          '현재 이 지역에는 반납할 곳이 없어요. 대여 화면에서 반납 결과를 확인해 주세요. 잠금 후에도 반납이 확인되지 않으면 요금이 계속 계산될 수 있으니 위치와 함께 반납 문제를 신고해 주세요.',
        showReturnReportAction: true,
      };
    }
    return {
      tone: 'amber',
      message: '현재 이 지역에는 반납할 곳이 없어요.',
    };
  }
  if (params.tenantGuide === 'SUSPENDED_RETURN_ONLY') {
    return {
      tone: 'amber',
      message: '운영 중지 지역이에요 · 반납만 가능해요.',
    };
  }
  if (params.tenantGuide === 'ENDED_RETURN_ONLY') {
    return {
      tone: 'amber',
      message: '운영 종료 지역이에요 · 반납만 가능해요.',
    };
  }
  return null;
}

export function toLiveStationFromPublicSummary(item: PublicStationSummary): LiveStation {
  const tenantSlug = tenantOptionForCode(item.tenantId)?.slug ?? 'seoul';
  const countKnown = item.inventory.status === 'INITIAL' || item.inventory.status === 'CURRENT';
  return {
    id: item.stationId,
    tenant: tenantSlug,
    name: item.stationName,
    address: item.tenantName ?? getTenantDisplayName(item.tenantId),
    latitude: item.latitude,
    longitude: item.longitude,
    bikes: countKnown ? (item.inventory.availableCount ?? 0) : null,
    stale: item.inventory.status === 'DELAYED' || item.inventory.status === 'READ_FAILED',
    remoteStation: item,
  };
}

const REMOTE_STATION_PREFIX = 'remote-stn:';

export function encodeRemoteStationRouteId(tenantId: string, stationId: string): string {
  return `${REMOTE_STATION_PREFIX}${tenantId}:${stationId}`;
}

export function decodeRemoteStationRouteId(
  rawId: string | undefined,
): { tenantId: string; stationId: string } | null {
  if (!rawId) return null;
  if (rawId.startsWith(REMOTE_STATION_PREFIX)) {
    const rest = rawId.slice(REMOTE_STATION_PREFIX.length);
    const sep = rest.indexOf(':');
    if (sep <= 0) return null;
    const tenantId = rest.slice(0, sep);
    const stationId = rest.slice(sep + 1);
    if (!isValidTenantCode(tenantId) || !stationId.trim()) return null;
    return { tenantId, stationId };
  }
  // `{지자체3자리}-{uuid}` 형식의 원격 대여소 ID 직접 전달도 지원
  const prefix = extractTenantCodeFromScopedId(rawId);
  if (prefix && rawId.trim().length >= 36) {
    return { tenantId: prefix, stationId: rawId.trim() };
  }
  return null;
}
