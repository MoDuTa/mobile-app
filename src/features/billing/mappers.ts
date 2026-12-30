import type {
  ArrearsItemStatus,
  ArrearsReason,
  BillingApplyStatus,
  BillingBlockReason,
  MockCardType,
  PartialRefundPolicy,
  PassDisplayReason,
  PassDisplayStatus,
  PassRefundAttemptStatus,
  PassRefundBlockReason,
  PassRefundRule,
  PaymentPendingReason,
  PaymentRefundStatus,
  PaymentSourceType,
  PaymentStatus,
  RentalChargeStatus,
  TimestampPrecision,
} from './types';

export const PASS_DISPLAY_STATUS_LABELS: Record<PassDisplayStatus, string> = {
  UNUSED: '사용 전',
  VALID: '유효',
  UNAVAILABLE: '사용 불가',
  EXPIRED: '만료',
  REFUNDING: '환불 중',
  REFUNDED: '환불 완료',
  VOID: '소멸',
  SUCCESSION_WAITING: '승계 대기',
};

export const PASS_DISPLAY_REASON_LABELS: Record<PassDisplayReason, string> = {
  ARREARS: '미납 요금이 있어 사용할 수 없어요.',
  TENANT_RESTRICTED: '해당 지자체 운영 제한으로 사용할 수 없어요.',
};

export const BILLING_BLOCK_REASON_LABELS: Record<BillingBlockReason, string> = {
  WITHDRAWAL_IN_PROGRESS: '탈퇴 처리 중에는 이용권을 구매하거나 대여할 수 없어요.',
  ARREARS: '미납 요금을 먼저 납부해 주세요.',
  TENANT_RESTRICTED: '현재 이 지자체에서는 이용권 구매나 대여가 제한돼 있어요.',
  PASS_OWNED: '이 지자체에 보유 중인 이용권이 이미 있어요.',
  PASS_REFUNDING: '환불 처리 중인 이용권이 있어요.',
  ORDER_PENDING: '결제 확인 중인 구매 주문이 있어요.',
  PRODUCT_NOT_ON_SALE: '현재 판매 중지된 상품이에요.',
  PRODUCT_NOT_SYNCED: '상품 정책을 확인 중이에요. 잠시 후 다시 시도해 주세요.',
  PASS_NOT_FOUND: '이 지자체에서 사용할 수 있는 이용권이 없어요.',
  PASS_EXPIRED: '보유한 이용권이 만료됐어요.',
};

export const PASS_REFUND_RULE_LABELS: Record<PassRefundRule, string> = {
  FULL: '전액 환불',
  PRORATED: '남은 일수 비례 부분환불',
};

export const PASS_REFUND_BLOCK_REASON_LABELS: Record<PassRefundBlockReason, string> = {
  SUCCESSION_PASS: '승계 이용권은 기존 운영기관에 문의해 주세요.',
  EXPIRED: '만료된 이용권은 환불할 수 없어요.',
  WINDOW_PASSED: '환불 신청 기한이 지났어요.',
  NO_PARTIAL_REFUND: '사용 후 부분환불이 지원되지 않는 상품이에요.',
  FREE_PASS: '무료 이용권은 환불 대상이 아니에요.',
  IN_USE: '진행 중인 대여 또는 요금 정산이 남아 있어 환불할 수 없어요.',
  NOT_ISSUED: '발급 상태가 아니어서 환불할 수 없어요.',
  WITHDRAWAL_IN_PROGRESS: '탈퇴 처리 중에는 환불을 신청할 수 없어요.',
  ZERO_AMOUNT: '환불 가능한 금액이 0원이에요.',
};

export const ARREARS_STATUS_LABELS: Record<ArrearsItemStatus, string> = {
  UNPAID: '미납',
  PAID: '납부 완료',
  CANCELED: '취소',
};

export const ARREARS_REASON_LABELS: Record<ArrearsReason, string> = {
  RETURNED: '초과 요금 미납',
  ADMIN_RETURN: '관리자 반납 보정 요금',
  THEFT_CONVERTED: '도난 전환 요금',
  THEFT_REPORTED: '분실·도난 신고 요금',
  ADMIN_CLOSED: '관리자 종료 보정 요금',
};

export const RENTAL_CHARGE_STATUS_LABELS: Record<RentalChargeStatus, string> = {
  NO_CHARGE: '추가 요금 없음',
  UNPAID: '미납',
  PAID: '납부 완료',
  CANCELED: '취소',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: '결제 대기',
  APPROVING: '승인 확인 중',
  SUCCEEDED: '결제 완료',
  FAILED: '결제 실패',
  CANCELED: '결제 취소',
  EXPIRED: '결제 만료',
};

export const PAYMENT_REFUND_STATUS_LABELS: Record<PaymentRefundStatus, string> = {
  PROCESSING: '환불 처리 중',
  COMPLETED: '환불 완료',
  FAILED: '환불 실패',
};

export const PAYMENT_SOURCE_TYPE_LABELS: Record<PaymentSourceType, string> = {
  PASS_PURCHASE: '이용권 구매',
  ARREARS_PAYMENT: '미납 요금 납부',
  MIGRATED: '기존 서비스 결제',
};

export function formatDecimalWon(amount: string | number | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '-';
  const num = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(num)) return `${amount}원`;
  return `${num.toLocaleString('ko-KR')}원`;
}

export function formatPaymentDateTime(
  iso: string | null | undefined,
  precision?: TimestampPrecision | null,
): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  // Payment API 1.2 · 2.3: 모든 시각은 한국 시간(KST, UTC+9) 기준으로 표시한다.
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  if (precision === 'DATE') {
    return `${y}. ${m}. ${d}.`;
  }
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mm = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${y}. ${m}. ${d}. ${hh}:${mm}`;
}

export type PaymentPeriodPreset = '3m' | '6m' | '1y' | '5y';

export const PAYMENT_PERIOD_OPTIONS: readonly {
  id: PaymentPeriodPreset;
  label: string;
}[] = [
  { id: '3m', label: '최근 3개월' },
  { id: '6m', label: '최근 6개월' },
  { id: '1y', label: '최근 1년' },
  { id: '5y', label: '최근 5년' },
];

function formatKstDate(date: Date): string {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function subtractKstMonths(base: Date, months: number): Date {
  const kst = new Date(base.getTime() + 9 * 60 * 60 * 1000);
  const year = kst.getUTCFullYear();
  const month = kst.getUTCMonth();
  const day = kst.getUTCDate();
  const total = year * 12 + month - months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, lastDay)) - 9 * 60 * 60 * 1000);
}

export function getPaymentDateRange(
  preset: PaymentPeriodPreset,
  now: Date = new Date(),
): { from: string; to: string } {
  const months = preset === '3m' ? 3 : preset === '6m' ? 6 : preset === '1y' ? 12 : 60;
  return {
    from: formatKstDate(subtractKstMonths(now, months)),
    to: formatKstDate(now),
  };
}

export const PARTIAL_REFUND_POLICY_LABELS: Record<PartialRefundPolicy, string> = {
  NONE: '사용 후 부분환불 불가',
  PRORATED: '남은 일수 비례 부분환불',
};

export const PASS_REFUND_ATTEMPT_STATUS_LABELS: Record<PassRefundAttemptStatus, string> = {
  CHECKING: '환불 확인 중',
  COMPLETED: '환불 완료',
  REJECTED: '환불 거절',
};

export const BILLING_APPLY_STATUS_LABELS: Record<BillingApplyStatus, string> = {
  CHECKING: '청구 반영 확인 중',
  APPLIED: '반영 완료',
  ENDED: '종료(미반영)',
};

export const PAYMENT_PENDING_REASON_LABELS: Record<PaymentPendingReason, string> = {
  MILEAGE_INSUFFICIENT: '보유 마일리지가 부족해요. 마일리지 사용액을 조정해 다시 시도해 주세요.',
  MILEAGE_UNAVAILABLE: '마일리지 서비스가 일시적으로 응답하지 않아요. 잠시 후 다시 시도해 주세요.',
};

export const MOCK_CARD_OPTIONS: readonly { id: MockCardType; label: string }[] = [
  { id: 'APPROVE', label: '정상 승인' },
  { id: 'DECLINE', label: '승인 거절' },
  { id: 'NO_RESPONSE_APPROVE', label: '응답 지연 후 승인' },
  { id: 'NO_RESPONSE_DECLINE', label: '응답 지연 후 거절' },
  { id: 'UNREACHABLE', label: '결제사 무응답' },
  { id: 'LATE_APPROVE', label: '지연 승인' },
];

const REMOTE_PAYMENT_PREFIX = 'remote-pay:';
const REMOTE_ORDER_PREFIX = 'remote-order:';
const REMOTE_ARREARS_PAY_PREFIX = 'remote-arrears-pay:';

export function encodeRemotePaymentRouteId(paymentId: string): string {
  return `${REMOTE_PAYMENT_PREFIX}${paymentId}`;
}

export function encodeRemoteOrderRouteId(orderId: string): string {
  return `${REMOTE_ORDER_PREFIX}${orderId}`;
}

export function encodeRemoteArrearsPaymentRouteId(arrearsPaymentId: string): string {
  return `${REMOTE_ARREARS_PAY_PREFIX}${arrearsPaymentId}`;
}

export function decodeRemotePaymentRouteId(rawId: string | undefined): string | null {
  if (!rawId || !rawId.startsWith(REMOTE_PAYMENT_PREFIX)) return null;
  const id = rawId.slice(REMOTE_PAYMENT_PREFIX.length).trim();
  return id || null;
}

export type RemotePaymentResultTarget =
  | { kind: 'payment'; paymentId: string }
  | { kind: 'order'; orderId: string }
  | { kind: 'arrears-payment'; arrearsPaymentId: string };

export function decodeRemotePaymentResultTarget(
  rawId: string | undefined,
): RemotePaymentResultTarget | null {
  if (!rawId) return null;
  if (rawId.startsWith(REMOTE_PAYMENT_PREFIX)) {
    const paymentId = rawId.slice(REMOTE_PAYMENT_PREFIX.length).trim();
    return paymentId ? { kind: 'payment', paymentId } : null;
  }
  if (rawId.startsWith(REMOTE_ORDER_PREFIX)) {
    const orderId = rawId.slice(REMOTE_ORDER_PREFIX.length).trim();
    return orderId ? { kind: 'order', orderId } : null;
  }
  if (rawId.startsWith(REMOTE_ARREARS_PAY_PREFIX)) {
    const arrearsPaymentId = rawId.slice(REMOTE_ARREARS_PAY_PREFIX.length).trim();
    return arrearsPaymentId ? { kind: 'arrears-payment', arrearsPaymentId } : null;
  }
  return null;
}
