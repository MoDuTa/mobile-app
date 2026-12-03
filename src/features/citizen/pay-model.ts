import { productFor } from './city-passes';
import { bikeTenant } from './data';

export const demoCards = [
  { id: 'demo-card-1', issuer: '모두타 체험카드 A', last4: '1024' },
  { id: 'demo-card-2', issuer: '모두타 체험카드 B', last4: '3680' },
  { id: 'demo-card-3', issuer: '모두타 체험카드 C', last4: '7042' },
] as const;

export type PayCard = { id: string; issuer: string; last4: string };
export type ConfirmedCard = { card: PayCard; termsVersion: string; confirmedAt: number };
export type Debt = { id: string; tenant: string; amount: number; rideId?: string };
export type Payment = {
  id: string;
  kind: 'pass' | 'arrears' | 'overage';
  tenant?: string;
  productId?: string;
  rideId?: string;
  debtIds?: string[];
  amount: number;
  points: number;
  created: number;
  status: 'pending' | 'approving' | 'paid' | 'failed' | 'canceled' | 'expired' | 'refunded';
  card?: PayCard;
  resolveAt?: number;
  fulfillAt?: number;
  fulfilled?: boolean;
  failure?: boolean;
  approvedAt?: number;
  refundedAt?: number;
  providerTransactionId?: string;
  providerRefundId?: string;
  providerFee?: number;
};

export const payTermsVersion = 'demo-1';
export const demoOveragePolicy = { version: 'demo-1', intervalMinutes: 5, rate: 200 } as const;

export function overageFee(minutes: number, elapsedMs: number, policy = demoOveragePolicy) {
  const extra = Math.max(0, elapsedMs - minutes * 60_000);
  return Math.ceil(extra / (policy.intervalMinutes * 60_000)) * policy.rate;
}

export function paymentTenant(payment: Payment) {
  return payment.tenant ?? productFor(payment.productId)?.tenant ?? bikeTenant;
}

export function payEnabled(tenant: string) {
  return tenant === bikeTenant || tenant === 'seoul';
}

export function cardLabel(card: PayCard) {
  return card.issuer + ' · 끝 ' + card.last4 + '자리';
}

export const paymentTitles: Record<Payment['status'], string> = {
  pending: '결제 대기 중',
  approving: '결제 결과를 확인하고 있어요',
  paid: '결제가 완료됐어요',
  failed: '결제에 실패했어요',
  canceled: '결제를 취소했어요',
  expired: '결제 시간이 지났어요',
  refunded: '환불이 완료됐어요',
};

export const paymentStatusLabels: Record<Payment['status'], string> = {
  pending: '결제 대기', approving: '결제 확인 중', paid: '결제 완료', failed: '결제 실패',
  canceled: '결제 취소', expired: '결제 만료', refunded: '환불 완료',
};

export function paymentName(payment: Payment) {
  if (payment.kind === 'overage') return '초과 요금 자동 결제';
  if (payment.kind === 'arrears') return '미납 요금 결제';
  return productFor(payment.productId)?.name ?? '이용권 주문';
}

export type SettlementEntry = {
  paymentId: string;
  tenant: string;
  kind: 'approval' | 'refund';
  orderId?: string;
  rideId?: string;
  at: number;
  providerTransactionId?: string;
  providerRefundId?: string;
  total: number;
  points: number;
  cardAmount: number;
  providerFee?: number;
};

// Each event retains its own timestamp so later refunds can be reconciled to the original approval.
export function settlementEntries(payments: readonly Payment[]): SettlementEntry[] {
  return payments.flatMap((payment) => {
    if (payment.status !== 'paid' && payment.status !== 'refunded') return [];
    const approval: SettlementEntry = {
      paymentId: payment.id, tenant: paymentTenant(payment), kind: 'approval',
      orderId: payment.kind === 'pass' ? payment.id : undefined, rideId: payment.rideId,
      at: payment.approvedAt ?? payment.created, providerTransactionId: payment.providerTransactionId,
      total: payment.amount, points: payment.points, cardAmount: payment.amount - payment.points, providerFee: payment.providerFee,
    };
    return payment.refundedAt === undefined ? [approval] : [approval, {
      ...approval, kind: 'refund', at: payment.refundedAt, providerRefundId: payment.providerRefundId, providerFee: undefined,
      total: -approval.total, points: -approval.points, cardAmount: -approval.cardAmount,
    }];
  });
}
