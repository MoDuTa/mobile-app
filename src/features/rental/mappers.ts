import { stations } from '@/features/citizen/data';
import { extractTenantCodeFromScopedId, isValidTenantCode } from '@/features/report/tenants';
import type {
  RentalEndReason,
  RentalReportResolution,
  RentalReportStatus,
  RentalReportType,
  RentRequestBadge,
  RentRequestFailReason,
  RideDetailSource,
} from './types';

export const END_REASON_LABELS: Record<RentalEndReason, string> = {
  RETURNED: '정상 반납',
  ADMIN_RETURN: '관리자 반납 보정',
  THEFT_CONVERTED: '도난 전환 종료',
  THEFT_REPORTED: '분실·도난 신고 종료',
  ADMIN_CLOSED: '관리자 종료 보정',
};

export const RENT_REQUEST_BADGE_LABELS: Record<RentRequestBadge, string> = {
  CHECKING: '결과 확인 중',
  ADMIN_CHECKING: '관리자 확인 중',
};

export const RENT_REQUEST_FAIL_REASON_LABELS: Record<RentRequestFailReason, string> = {
  SLOT_REJECTED: '진행 중인 다른 대여나 탈퇴 잠금으로 대여가 거절됐어요.',
  PASS_REJECTED: '이용권 또는 미납 요금 확인에 실패해 대여가 취소됐어요.',
  CALL_TIMEOUT: '서버 확인 시간이 초과돼 대여가 취소됐어요. 요금은 청구되지 않아요.',
  NOT_EXECUTED: '자전거 잠금이 열리지 않아 대여가 취소됐어요. 요금은 청구되지 않아요.',
  NO_PERMIT: '대여 허가가 완료되지 않아 요청이 취소됐어요. 요금은 청구되지 않아요.',
  ADMIN_FAILED: '관리자 확인 결과 잠금이 열리지 않아 실패로 처리됐어요. 요금은 청구되지 않아요.',
};

export const RENTAL_REPORT_TYPE_LABELS: Record<RentalReportType, string> = {
  UNLOCK_FAIL: '잠금 해제 실패 신고',
  RETURN_FAIL: '반납 확인 실패 신고',
};

export const RENTAL_REPORT_STATUS_LABELS: Record<RentalReportStatus, string> = {
  RECEIVED: '접수됨',
  FIXED: '보정 완료',
  CLOSED: '처리 종료',
};

export const RENTAL_REPORT_RESOLUTION_LABELS: Record<RentalReportResolution, string> = {
  RETURN_FIX: '반납 보정',
  NO_CHARGE_END: '요금 없이 종료',
  END_AND_CHECK: '종료 후 점검',
  NO_FIX: '보정 없이 종료',
  SYSTEM_CLOSED: '시스템 자동 종료',
};

export type RideHistoryPeriodPreset = '3m' | '6m' | '1y' | 'prev1y' | 'prev2y' | 'prev3y' | 'prev4y';

export const RIDE_HISTORY_PERIOD_OPTIONS: readonly {
  id: RideHistoryPeriodPreset;
  label: string;
}[] = [
  { id: '3m', label: '최근 3개월' },
  { id: '6m', label: '최근 6개월' },
  { id: '1y', label: '최근 1년' },
  { id: 'prev1y', label: '1~2년 전(유료)' },
  { id: 'prev2y', label: '2~3년 전(유료)' },
  { id: 'prev3y', label: '3~4년 전(유료)' },
  { id: 'prev4y', label: '4~5년 전(유료)' },
];

/**
 * 한국 시간대(KST, UTC+9) 기준 YYYY-MM-DD 포맷
 */
export function formatKstDate(date: Date): string {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * KST 기준 날짜에서 N개월 전 날짜를 계산(해당 월에 같은 일이 없으면 말일로 보정, D-RNT-213)
 */
function subtractKstMonths(baseDate: Date, months: number): Date {
  const kst = new Date(baseDate.getTime() + 9 * 60 * 60 * 1000);
  const year = kst.getUTCFullYear();
  const month = kst.getUTCMonth();
  const day = kst.getUTCDate();

  const targetMonthTotal = year * 12 + month - months;
  const targetYear = Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(Date.UTC(targetYear, targetMonth, clampedDay) - 9 * 60 * 60 * 1000);
}

/**
 * 프리셋별 `from`/`to` (YYYY-MM-DD, KST) 계산.
 * API-RNT-24: 한 번에 최대 1년(`from`은 `to`의 1년 전 날짜 이후), 1년 경과 유료 내역은 최대 5년까지 제공.
 */
export function getRideHistoryDateRange(
  preset: RideHistoryPeriodPreset,
  now: Date = new Date(),
): { from: string; to: string } {
  if (preset === '3m') {
    return { from: formatKstDate(subtractKstMonths(now, 3)), to: formatKstDate(now) };
  }
  if (preset === '6m') {
    return { from: formatKstDate(subtractKstMonths(now, 6)), to: formatKstDate(now) };
  }
  if (preset === '1y') {
    return { from: formatKstDate(subtractKstMonths(now, 12)), to: formatKstDate(now) };
  }
  const yearsBack =
    preset === 'prev1y' ? 1 : preset === 'prev2y' ? 2 : preset === 'prev3y' ? 3 : 4;
  const endBoundary = subtractKstMonths(now, yearsBack * 12);
  const prevEnd = new Date(endBoundary.getTime() - 24 * 60 * 60 * 1000);
  const prevStart = subtractKstMonths(prevEnd, 12);
  return { from: formatKstDate(prevStart), to: formatKstDate(prevEnd) };
}

export function formatKoreanDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatKoreanDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

export function formatRideDurationMinutes(startedAt: string, endedAt: string): string {
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(endedAt);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return '-';
  const minutes = Math.max(0, Math.floor((endMs - startMs) / 60_000));
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}시간 ${rest}분` : `${hours}시간`;
}

export function formatRideFee(feeAmount: number | null, legacyFeeUnit: string | null): string {
  if (feeAmount === null || feeAmount === undefined) return '요금 정산 확인 중';
  if (feeAmount === 0) return '추가 요금 없음 (0원)';
  if (legacyFeeUnit && legacyFeeUnit !== 'KRW') {
    return `${feeAmount.toLocaleString('ko-KR')} ${legacyFeeUnit}`;
  }
  return `${feeAmount.toLocaleString('ko-KR')}원`;
}

/**
 * Station API 연동 전까지 대여소 ID를 표시 이름으로 변환한다.
 * - API-RNT-25(중앙 보존본)에서 제공한 `stationName`이 있으면 최우선 사용
 * - 없으면 로컬 정적 대여소 목록 매칭 후, 미매칭 시 ID 그대로 표시
 * TODO(station API 연동): 대여소 이름 일괄 조회 연동 시 교체
 */
export function resolveStationDisplayName(
  stationId: string | null | undefined,
  preservedName?: string | null,
): string {
  if (preservedName && preservedName.trim()) return preservedName.trim();
  if (!stationId) return '-';
  const matched = stations.find((item) => item.id === stationId);
  return matched ? matched.name : stationId;
}

const REMOTE_RIDE_PREFIX = 'remote-ride:';

export function encodeRemoteRideRouteId(
  detailSource: RideDetailSource,
  tenantId: string,
  rideId: string,
): string {
  return `${REMOTE_RIDE_PREFIX}${detailSource}:${tenantId}:${rideId}`;
}

export function decodeRemoteRideRouteId(rawId: string | undefined): {
  detailSource: RideDetailSource;
  tenantId: string;
  rideId: string;
} | null {
  if (!rawId || !rawId.startsWith(REMOTE_RIDE_PREFIX)) return null;
  const rest = rawId.slice(REMOTE_RIDE_PREFIX.length);
  const firstColon = rest.indexOf(':');
  if (firstColon <= 0) return null;
  const sourceRaw = rest.slice(0, firstColon);
  if (sourceRaw !== 'REGION' && sourceRaw !== 'CENTRAL') return null;

  const afterSource = rest.slice(firstColon + 1);
  const secondColon = afterSource.indexOf(':');
  if (secondColon <= 0) return null;
  const tenantId = afterSource.slice(0, secondColon);
  const rideId = afterSource.slice(secondColon + 1);
  if (!isValidTenantCode(tenantId) || !rideId.trim()) return null;

  const scopedTenant = extractTenantCodeFromScopedId(rideId);
  if (scopedTenant && scopedTenant !== tenantId) return null;

  return { detailSource: sourceRaw, tenantId, rideId };
}
