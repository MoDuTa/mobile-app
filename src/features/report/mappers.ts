import type {
  BreakdownSubType,
  CloseReason,
  IntakeResult,
  IntakeStatus,
  ReportStatus,
  ReportSubType,
  ReportType,
} from './types';

export type BadgeTone = 'green' | 'amber' | 'red' | 'plain';

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  USAGE_RETURN: '이용·반납 문제',
  BREAKDOWN: '자전거 고장',
  LOSS: '자전거 분실·도난',
  INQUIRY: '기타 문의',
};

export const REPORT_SUBTYPE_LABELS: Record<ReportSubType, string> = {
  RETURN_ISSUE: '반납 확인 실패',
  UNLOCK_FAIL: '잠금 해제 실패',
  BRAKE: '브레이크',
  PEDAL: '페달',
  LOCK: '잠금장치',
  OTHER: '기타',
};

export const BREAKDOWN_SUBTYPE_OPTIONS: readonly { id: BreakdownSubType; label: string }[] = [
  { id: 'BRAKE', label: '브레이크' },
  { id: 'PEDAL', label: '페달' },
  { id: 'LOCK', label: '잠금장치' },
  { id: 'OTHER', label: '기타' },
];

export const REPORT_STATUS_META: Record<ReportStatus, { label: string; tone: BadgeTone }> = {
  RECEIVED: { label: '접수', tone: 'amber' },
  IN_PROGRESS: { label: '처리 중', tone: 'green' },
  CLOSED: { label: '종료', tone: 'plain' },
};

export const INTAKE_STATUS_META: Record<IntakeStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: '접수 확인 중', tone: 'amber' },
  CONFIRMED: { label: '접수 완료', tone: 'green' },
  REJECTED: { label: '접수 거절', tone: 'red' },
};

export const CLOSE_REASON_LABELS: Record<CloseReason, string> = {
  ADMIN: '관리자 종결',
  UNREGISTERED_BIKE: '미등록 자전거 거절 마감',
  INTAKE_DONE: '정비센터 입고 완료',
  LONG_UNRECOVERED: '장기 미회수 종결',
  BREAKDOWN_CLEARED: '고장 사유 해제',
};

export const INTAKE_RESULT_NOTES: Record<IntakeResult, string> = {
  SLOT_RELEASED: '대여 요청 자리가 비워졌어요.',
  THEFT_HOLD: '잠금·반납 확인이 끝날 때까지 도난 전환이 보류돼요.',
  RECEIVED_ONLY: '신고가 정상 접수됐어요.',
  ENDED: '신고 시각 기준으로 대여가 종료 처리됐어요.',
  CORRECTED: '도난 전환 내역이 대여자 도난 신고로 정정됐어요.',
  INSPECTION_REQUESTED: '해당 자전거의 점검 지정이 요청됐어요.',
};

export function formatReportTitle(reportType: ReportType, subType: ReportSubType | null | undefined): string {
  if (reportType === 'USAGE_RETURN' && subType && subType in REPORT_SUBTYPE_LABELS) {
    return REPORT_SUBTYPE_LABELS[subType];
  }
  if (reportType === 'BREAKDOWN' && subType && subType in REPORT_SUBTYPE_LABELS) {
    return `${REPORT_TYPE_LABELS.BREAKDOWN} (${REPORT_SUBTYPE_LABELS[subType]})`;
  }
  return REPORT_TYPE_LABELS[reportType];
}

export function formatKoreanDateTime(isoOrMs: string | number | null | undefined): string {
  if (isoOrMs === null || isoOrMs === undefined) return '';
  const date = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return String(isoOrMs);
  return date.toLocaleString('ko-KR');
}

const REMOTE_ROUTE_PREFIX = 'remote:';

/**
 * `/citizen/[screen]`의 기존 `id` 파라미터로 `tenantId`와 `reportId`를 함께 전달하기 위한 인코더.
 * 라우트 파일(`src/app/citizen/[screen].tsx`) 수정 없이 다중 지자체 상세 조회(API-RPT-03)를 지원한다.
 */
export function encodeRemoteReportRouteId(tenantId: string, reportId: string): string {
  return `${REMOTE_ROUTE_PREFIX}${tenantId}:${reportId}`;
}

export function decodeRemoteReportRouteId(
  rawId: string | undefined,
): { tenantId: string; reportId: string } | null {
  if (!rawId || !rawId.startsWith(REMOTE_ROUTE_PREFIX)) return null;
  const rest = rawId.slice(REMOTE_ROUTE_PREFIX.length);
  const sepIndex = rest.indexOf(':');
  if (sepIndex <= 0) return null;
  const tenantId = rest.slice(0, sepIndex);
  const reportId = rest.slice(sepIndex + 1);
  if (!tenantId || !reportId) return null;
  return { tenantId, reportId };
}
