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

// ---------------------------------------------------------------------------
// 2단계: 대여·임시잠금 해제·단말 증거(API-RNT-01~05, 07~08) 및 가상 단말(API-SIM-12~15)
// ---------------------------------------------------------------------------

/** Rent API 1.3 · 서명 대상 바이트와 Ed25519 서명(표준 Base64) */
export type SignedPayloadBlob = {
  signedPayload: string;
  signature: string;
};

export type DeviceEventType =
  | 'UNLOCK_EXEC'
  | 'UNLOCK_RESULT'
  | 'TEMP_UNLOCK'
  | 'LOCK_RESULT'
  | 'SESSION_END';

export type ParsedDeviceEvent = {
  eventSeq: number;
  eventType: DeviceEventType;
  rentalId: string | null;
  requestId: string | null;
  bootNo: number;
  elapsedMs: number | null;
  content: Record<string, unknown>;
};

export type ParsedDeviceResponsePayload = {
  purpose: 'RENT' | 'TEMP_UNLOCK' | 'STATUS_CHECK' | 'SESSION_END';
  bikeNo: string;
  requestId: string;
  issueNo?: number;
  deviceNonce?: string | null;
  ephemeralPublicKey?: string | null;
  lockState: 'LOCKED' | 'OPEN';
  hasSession: boolean;
  recentEvents: ParsedDeviceEvent[];
  bootNo: number;
  elapsedMs: number;
};

/** API-RNT-01 · POST /me/rental/rent-tickets */
export type RentTicketResultKind = 'ISSUED' | 'STATUS_CHECK';

export type RentTicketResponse = {
  result: RentTicketResultKind;
  rentRequestId: string | null;
  attemptDeadlineAt: string | null;
  permitToken: SignedPayloadBlob;
  devicePublicKeys: string[];
  passId: string | null;
  rideMinutes: number | null;
  returnableTenantId: string;
};

/** API-RNT-02 · POST /me/rental/rent-requests/{rentRequestId}/permit-tokens */
export type ReissuePermitTokenResponse = {
  rentRequestId: string;
  issueNo: number;
  permitToken: SignedPayloadBlob;
  attemptDeadlineAt: string;
};

/** API-RNT-03 · POST /me/rental/rent-requests/{rentRequestId}/approvals */
export type ApproveRentResultKind = 'PERMIT_ISSUED' | 'CONFIRMED';

export type ApproveRentResponse = {
  result: ApproveRentResultKind;
  rentRequestId: string;
  permit: SignedPayloadBlob | null;
  sessionKey: string | null;
  permitIssuedAt: string | null;
  deliverBy: string | null;
  attemptDeadlineAt: string;
  passId: string;
  rideMinutes: number;
  rental: RentRequestConfirmedRental | null;
};

/** API-RNT-04 · POST /me/rental/bikes/{bikeNo}/device-evidences */
export type DeviceEvidenceKind =
  | 'EVENT'
  | 'DEVICE_RESPONSE'
  | 'NOT_EXECUTED_PROOF'
  | 'SEALED_RECORDS';

export type DeviceEvidenceItem = {
  clientRef: string;
  kind: DeviceEvidenceKind;
  signedPayload: string;
  signature: string;
};

export type DeviceEvidenceResultStatus = 'ACCEPTED' | 'DISCARDED' | 'DEFERRED';

export type ReturnDenyReason =
  | 'NO_BEACON'
  | 'BEACON_UNKNOWN'
  | 'STATION_CLOSED'
  | 'GPS_TOO_FAR'
  | 'OTHER_TENANT';

export type DeviceEvidenceRentalSnapshot = {
  rentalId: string;
  status: ActiveRentalStatus | 'ENDED';
  usageStatus: ActiveBikeUsageStatus | string;
  endedAt: string | null;
  returnStationId: string | null;
  feeAmount: number | null;
};

export type SubmitDeviceEvidencesResponse = {
  results: { clientRef: string; result: DeviceEvidenceResultStatus }[];
  rentRequest: RentRequestResult | null;
  rental: DeviceEvidenceRentalSnapshot | null;
  returnDenyReason: ReturnDenyReason | null;
  isLockIncomplete: boolean;
};

/** API-RNT-05 · POST /me/rental/bikes/{bikeNo}/signature-mismatch-reports */
export type SignatureMismatchCandidateReport = {
  rssi: number;
  lastResponse?: SignedPayloadBlob;
};

export type SignatureMismatchReportResponse = {
  reportId: string;
  recheckResult: 'MISMATCH' | 'MATCH';
  isCounted: boolean;
};

/** API-RNT-07 · POST /me/rental/rentals/{rentalId}/temp-unlock-tickets */
export type TempUnlockFallbackReason = 'NO_SESSION' | 'KEY_LOST';

export type TempUnlockTicketResponse = {
  unlockRequestId: string;
  permitToken: SignedPayloadBlob;
  devicePublicKeys: string[];
  attemptDeadlineAt: string;
};

/** API-RNT-08 · POST /me/rental/temp-unlock-requests/{unlockRequestId}/approvals */
export type ApproveTempUnlockResponse = {
  unlockRequestId: string;
  permit: SignedPayloadBlob;
  sessionKey: string;
  deliverBy: string;
  attemptDeadlineAt: string;
};

/** Simulator API-SIM-12 · GET /me/simulator/candidates */
export type DeviceCandidate = {
  candidateId: string;
  rssi: number;
  order: number;
};

/** Simulator API-SIM-13 · POST /me/simulator/candidates/{candidateId}/permit-tokens */
export type DevicePermitTokenResponse = {
  result: 'OK' | 'NO_RESPONSE';
  deviceResponse: SignedPayloadBlob | null;
  sealedRecords: SignedPayloadBlob | null;
};

/** Simulator API-SIM-14 · POST /me/simulator/candidates/{candidateId}/permits */
export type DevicePermitDeliveryResponse = {
  result: 'OK' | 'REJECTED' | 'NOT_EXECUTED' | 'NO_RESPONSE';
  unlockResult: SignedPayloadBlob | null;
  notExecutedProof: SignedPayloadBlob | null;
};

/** Simulator API-SIM-15 · POST /me/simulator/candidates/{candidateId}/session-requests */
export type SimulatorSessionRequestType = 'TEMP_UNLOCK' | 'SESSION_END' | 'LOCK_RESULT';

export type DeviceSessionRequestResponse = {
  result: 'OK' | 'NO_SESSION' | 'SESSION_EXPIRED' | 'REJECTED' | 'NO_RESPONSE';
  evidenceType: SimulatorSessionRequestType | null;
  evidenceKind: 'EVENT' | 'DEVICE_RESPONSE' | null;
  evidence: SignedPayloadBlob | null;
};
