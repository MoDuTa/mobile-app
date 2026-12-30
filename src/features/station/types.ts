/**
 * 대여소(Station) 공개 조회 API 타입 정의 (API-STN-01, 02, 03)
 * 기준: MoDuTa/backend@62adcca3 docs/station/Station_API명세서.md
 */

export type StationTenantGuide = 'NORMAL' | 'SUSPENDED_RETURN_ONLY' | 'ENDED_RETURN_ONLY';
export type PublicStationStatus = 'OPERATING' | 'PAUSED';
export type StationInventoryStatus = 'INITIAL' | 'CURRENT' | 'DELAYED' | 'READ_FAILED';

export type StationInventory = {
  status: StationInventoryStatus;
  availableCount: number | null;
  stockChangedAt: string | null;
  appliedAt: string | null;
};

/** API-STN-01 (POINTS) 및 API-STN-02 개별 대여소 항목 */
export type PublicStationSummary = {
  stationId: string;
  stationName: string;
  tenantId: string;
  tenantName: string | null;
  tenantGuide: StationTenantGuide;
  returnAllowed: boolean;
  latitude: number;
  longitude: number;
  status: PublicStationStatus;
  inventory: StationInventory;
};

/** API-STN-01 (CLUSTERS) 묶음 항목 */
export type StationMapCluster = {
  latitude: number;
  longitude: number;
  stationCount: number;
};

export type StationMapBounds = {
  south: number;
  west: number;
  north: number;
  east: number;
};

export type StationMapPage = {
  nextCursor: string | null;
  size: number;
  mode: 'POINTS' | 'CLUSTERS';
  tenantGuide: StationTenantGuide;
  hasReturnStation: boolean;
};

export type StationMapResponse =
  | {
      mode: 'POINTS';
      data: PublicStationSummary[];
      page: StationMapPage;
    }
  | {
      mode: 'CLUSTERS';
      data: StationMapCluster[];
      page: StationMapPage;
    };

/** API-STN-02 · GET /station/searches */
export type StationSearchPage = {
  nextCursor: string | null;
  size: number;
  hasMore: boolean;
  tenantGuide: StationTenantGuide;
  hasReturnStation: boolean;
};

export type StationSearchResponse = {
  data: PublicStationSummary[];
  page: StationSearchPage;
};

/** API-STN-03 · GET /station/stations/{stationId} */
export type PublicStationDetail = PublicStationSummary & {
  hasReturnStation: boolean;
  address: string;
  rackCount: number;
  operatingHours: string | null;
  closedDays: string | null;
};
