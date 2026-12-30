/**
 * Report 서비스(API-RPT-01 ~ API-RPT-03) 요청·응답 타입 정의
 * 기준: MoDuTa/backend@c50a764 docs/report/Report_API명세서.md
 */

export type ReportType = 'USAGE_RETURN' | 'BREAKDOWN' | 'LOSS' | 'INQUIRY';

export type UsageReturnSubType = 'RETURN_ISSUE' | 'UNLOCK_FAIL';
export type BreakdownSubType = 'BRAKE' | 'PEDAL' | 'LOCK' | 'OTHER';
export type ReportSubType = UsageReturnSubType | BreakdownSubType;

export type UnlockTarget = 'RENT_REQUEST' | 'TEMP_LOCK';

export type ReportStatus = 'RECEIVED' | 'IN_PROGRESS' | 'CLOSED';

export type IntakeStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED';

export type IntakeResult =
  | 'SLOT_RELEASED'
  | 'THEFT_HOLD'
  | 'RECEIVED_ONLY'
  | 'ENDED'
  | 'CORRECTED'
  | 'INSPECTION_REQUESTED';

export type CloseReason =
  | 'ADMIN'
  | 'UNREGISTERED_BIKE'
  | 'INTAKE_DONE'
  | 'LONG_UNRECOVERED'
  | 'BREAKDOWN_CLEARED';

export type SessionEndEvidence = Record<string, unknown>;

export type CreateReturnIssueReportRequest = {
  reportType: 'USAGE_RETURN';
  subType: 'RETURN_ISSUE';
  rentalId: string;
  locationLat: number;
  locationLng: number;
  content?: string;
  lockedStationId?: string;
  sessionEndEvidence?: SessionEndEvidence;
};

export type CreateUnlockFailRentRequestReportRequest = {
  reportType: 'USAGE_RETURN';
  subType: 'UNLOCK_FAIL';
  unlockTarget: 'RENT_REQUEST';
  rentRequestId: string;
  content?: string;
  locationLat?: number;
  locationLng?: number;
};

export type CreateUnlockFailTempLockReportRequest = {
  reportType: 'USAGE_RETURN';
  subType: 'UNLOCK_FAIL';
  unlockTarget: 'TEMP_LOCK';
  rentalId: string;
  content?: string;
  locationLat?: number;
  locationLng?: number;
};

export type CreateBreakdownReportRequest = {
  reportType: 'BREAKDOWN';
  subType: BreakdownSubType;
  bikeNo: string;
  content: string;
};

export type CreateInUseLossReportRequest = {
  reportType: 'LOSS';
  rentalId: string;
  content: string;
};

export type CreateOffUseLossReportRequest = {
  reportType: 'LOSS';
  bikeNo: string;
  content: string;
};

export type CreateInquiryReportRequest = {
  reportType: 'INQUIRY';
  content: string;
};

export type CreateReportRequest =
  | CreateReturnIssueReportRequest
  | CreateUnlockFailRentRequestReportRequest
  | CreateUnlockFailTempLockReportRequest
  | CreateBreakdownReportRequest
  | CreateInUseLossReportRequest
  | CreateOffUseLossReportRequest
  | CreateInquiryReportRequest;

/** API-RPT-01 응답 data */
export type CreateReportResponseData = {
  reportId: string;
  tenantId: string;
  reportType: ReportType;
  subType: ReportSubType | null;
  status: ReportStatus;
  intakeStatus: IntakeStatus;
  intakeResult: IntakeResult | null;
  isTheftHold: boolean;
  rentalId: string | null;
  rentRequestId: string | null;
  bikeNo: string | null;
  receivedAt: string;
};

export type CreateReportResult = {
  /** 201 신규 확정, 200 동일 Idempotency-Key 기존 확정 반환, 202 접수 반영 확인 중(PENDING) */
  httpStatus: 200 | 201 | 202;
  data: CreateReportResponseData;
};

/** API-RPT-02 목록 항목 */
export type MyReportSummary = {
  reportId: string;
  tenantId: string;
  reportType: ReportType;
  subType: ReportSubType | null;
  bikeNo: string | null;
  status: ReportStatus;
  intakeStatus: IntakeStatus;
  isCorrectionPending: boolean;
  closeReason: CloseReason | null;
  hasReply: boolean;
  receivedAt: string;
};

/** API-RPT-03 상세 응답 data */
export type MyReportDetail = MyReportSummary & {
  content: string | null;
  locationLat: number | null;
  locationLng: number | null;
  rentalId: string | null;
  publicReply: string | null;
  repliedAt: string | null;
};

export type CursorPage = {
  nextCursor: string | null;
  size: number;
};

export type ListMyReportsParams = {
  status?: ReportStatus;
  reportType?: ReportType;
  cursor?: string;
  size?: number;
};

export type ListMyReportsResponse = {
  data: MyReportSummary[];
  page: CursorPage;
};

export type TenantLoadFailure = {
  tenantId: string;
  label: string;
  message: string;
};

export type MultiTenantReportsResult = {
  items: MyReportSummary[];
  failedTenants: TenantLoadFailure[];
  nextCursorsByTenant: Record<string, string | null>;
};
