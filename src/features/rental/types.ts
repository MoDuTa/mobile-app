/**
 * 대여(rental-central / rental-regional) API 1단계(조회·상태 계열) 타입 정의
 * 기준: MoDuTa/backend@cfc039a2 docs/rental/Rent_API명세서.md (API-RNT-06, 09, 10, 23, 24, 25)
 */

export type ActiveRentalStatus = 'RIDING' | 'OVERDUE';
export type ActiveBikeUsageStatus = 'RIDING' | 'TEMP_LOCKED';

export type RentRequestStatus = 'PENDING_UNLOCK' | 'CONFIRMED' | 'FAILED';
export type RentRequestBadge = 'CHECKING' | 'ADMIN_CHECKING';
export type RentRequestFailReason =
  | 'SLOT_REJECTED'
  | 'PASS_REJECTED'
  | 'CALL_TIMEOUT'
  | 'NOT_EXECUTED'
  | 'NO_PERMIT'
  | 'ADMIN_FAILED';

export type RentalEndReason =
  | 'RETURNED'
  | 'ADMIN_RETURN'
  | 'THEFT_CONVERTED'
  | 'THEFT_REPORTED'
  | 'ADMIN_CLOSED';

export type RideDetailSource = 'REGION' | 'CENTRAL';

export type RentalReportType = 'UNLOCK_FAIL' | 'RETURN_FAIL';
export type RentalReportStatus = 'RECEIVED' | 'FIXED' | 'CLOSED';
export type RentalReportResolution =
  | 'RETURN_FIX'
  | 'NO_CHARGE_END'
  | 'END_AND_CHECK'
  | 'NO_FIX'
  | 'SYSTEM_CLOSED';

/** API-RNT-23 · GET /me/rental-history/current-slot */
export type CurrentRentalSlot = {
  tenantId: string;
  rentRequestId: string;
  occupiedAt: string;
};

/** API-RNT-09 · GET /me/rental/rentals/{rentalId} */
export type ActiveRentalDetail = {
  rentalId: string;
  tenantId: string;
  bikeNo: string;
  status: ActiveRentalStatus;
  usageStatus: ActiveBikeUsageStatus;
  startedAt: string;
  dueAt: string;
  remainingSeconds: number;
  estimatedOverFee: number | null;
  theftConvertAt: string | null;
  isTheftHold: boolean;
  canConfirmReturn: boolean;
  canReportReturnFailure: boolean;
  canReportUnlockFailure: boolean;
};

/** API-RNT-06 · GET /me/rental/rent-requests/{rentRequestId} */
export type RentRequestConfirmedRental = {
  rentalId: string;
  startedAt: string;
  dueAt: string;
};

export type RentRequestResult = {
  rentRequestId: string;
  status: RentRequestStatus;
  badge: RentRequestBadge | null;
  rental: RentRequestConfirmedRental | null;
  failReason: RentRequestFailReason | null;
  canReportUnlockFailure: boolean;
};

/** API-RNT-24 · GET /me/rental-history/rides */
export type RideHistoryItem = {
  rideId: string;
  tenantId: string;
  bikeNo: string | null;
  startedAt: string;
  endedAt: string;
  rentStationId: string | null;
  returnStationId: string | null;
  endReason: RentalEndReason | null;
  feeAmount: number | null;
  legacyFeeUnit: string | null;
  detailSource: RideDetailSource | null;
};

export type ListMyRidesParams = {
  /** YYYY-MM-DD (KST), 없으면 to의 3개월 전 */
  from?: string;
  /** YYYY-MM-DD (KST), 없으면 오늘 */
  to?: string;
  cursor?: string;
  /** 1~100, 기본 20 */
  size?: number;
};

export type ListMyRidesResponse = {
  data: RideHistoryItem[];
  page: {
    nextCursor: string | null;
    size: number;
  };
};

/** API-RNT-10 (지역) / API-RNT-25 (중앙 조회 전환 후) */
export type RideDetailReport = {
  reportId: string;
  reportType: RentalReportType;
  reportedAt: string;
  status: RentalReportStatus;
  resolution: RentalReportResolution | null;
  resolvedAt: string | null;
};

export type RideDetail = {
  rideId: string;
  tenantId: string;
  bikeNo: string;
  startedAt: string;
  endedAt: string;
  rentStationId: string;
  returnStationId: string | null;
  endReason: RentalEndReason;
  feeAmount: number | null;
  legacyFeeUnit: string | null;
  reports: RideDetailReport[];
  /** API-RNT-25(중앙 보존본)에서만 제공 */
  rentStationName?: string | null;
  /** API-RNT-25(중앙 보존본)에서만 제공 */
  returnStationName?: string | null;
};

/** 중앙 503 시 지역 폴백 조회용 로컬 캐시 (F-RNT-10 E2, F-RNT-02 E2) */
export type CachedRentalSlot = {
  tenantId: string;
  rentRequestId: string;
  occupiedAt?: string;
};

export type CurrentRentalState =
  | { kind: 'none' }
  | { kind: 'active-rental'; slot: CachedRentalSlot; rental: ActiveRentalDetail; fromFallbackCache: boolean }
  | { kind: 'rent-request'; slot: CachedRentalSlot; request: RentRequestResult; fromFallbackCache: boolean }
  | { kind: 'unavailable'; message: string };
