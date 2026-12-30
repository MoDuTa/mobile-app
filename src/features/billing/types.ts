/**
 * 청구(billing) · 결제(payment) API 1단계(조회 계열 6개 API) 타입 정의
 * 기준: MoDuTa/backend@62adcca3
 * - docs/billing/Billing_API명세서.md (API-BIL-03, 04, 06, 08)
 * - docs/payment/Payment_API명세서.md (API-PAY-03, 06)
 */

export type PassDisplayStatus =
  | 'UNUSED'
  | 'VALID'
  | 'UNAVAILABLE'
  | 'EXPIRED'
  | 'REFUNDING'
  | 'REFUNDED'
  | 'VOID'
  | 'SUCCESSION_WAITING';

export type PassStoredStatus = 'ISSUED' | 'REFUNDING' | 'REFUNDED' | 'VOID';
export type PassEntryType = 'PASS' | 'SUCCESSION_WAITING';
export type PassIssueType = 'PURCHASE' | 'SUCCESSION';
export type PassScope = 'ALL' | 'HOLDING' | 'PAST';

export type BillingBlockReason =
  | 'WITHDRAWAL_IN_PROGRESS'
  | 'ARREARS'
  | 'TENANT_RESTRICTED'
  | 'PASS_OWNED'
  | 'PASS_REFUNDING'
  | 'ORDER_PENDING'
  | 'PRODUCT_NOT_ON_SALE'
  | 'PRODUCT_NOT_SYNCED'
  | 'PASS_NOT_FOUND'
  | 'PASS_EXPIRED';

export type PassDisplayReason = 'ARREARS' | 'TENANT_RESTRICTED';

export type PassRefundRule = 'FULL' | 'PRORATED';
export type PassRefundAttemptStatus = 'CHECKING' | 'COMPLETED' | 'REJECTED';
export type PassRefundBlockReason =
  | 'SUCCESSION_PASS'
  | 'EXPIRED'
  | 'WINDOW_PASSED'
  | 'NO_PARTIAL_REFUND'
  | 'FREE_PASS'
  | 'IN_USE'
  | 'NOT_ISSUED'
  | 'WITHDRAWAL_IN_PROGRESS'
  | 'ZERO_AMOUNT';

export type PassLastRefund = {
  refundAttemptId: string;
  status: PassRefundAttemptStatus;
  amount: number;
  refundRule: PassRefundRule;
  cardCancelAmount: number | null;
  mileageRestoreAmount: number | null;
};

/** API-BIL-03 · GET /me/billing/passes */
export type MyPassItem = {
  entryType: PassEntryType;
  passId: string | null;
  successionId: string | null;
  tenantId: string;
  tenantName: string | null;
  issueType: PassIssueType;
  productName: string;
  price: number;
  rideMinutes: number;
  validDays: number;
  status: PassStoredStatus | null;
  displayStatus: PassDisplayStatus;
  displayReasons: PassDisplayReason[];
  issuedAt: string | null;
  startedAt: string | null;
  expiresAt: string | null;
  isRefundable: boolean;
  expectedRefundAmount: number | null;
  refundRule: PassRefundRule | null;
  refundBlockReason: PassRefundBlockReason | null;
  lastRefund: PassLastRefund | null;
};

export type ListMyPassesParams = {
  tenantId?: string;
  scope?: PassScope;
  cursor?: string;
  size?: number;
};

export type ListMyPassesResponse = {
  data: MyPassItem[];
  page: {
    nextCursor: string | null;
    size: number;
  };
};

/** API-BIL-04 · GET /me/billing/pass-guide */
export type TenantPassGuide = {
  tenantId: string;
  canPurchase: boolean;
  canRide: boolean;
  blockReasons: BillingBlockReason[];
  passId: string | null;
  displayStatus: PassDisplayStatus | null;
  expiresAt: string | null;
  pendingOrderId: string | null;
  unpaidTotal: string | null;
};

/** API-BIL-06 · GET /me/billing/arrears */
export type ArrearsQueryStatus = 'UNPAID' | 'ALL';
export type ArrearsItemStatus = 'UNPAID' | 'PAID' | 'CANCELED';
export type ArrearsReason =
  | 'RETURNED'
  | 'ADMIN_RETURN'
  | 'THEFT_CONVERTED'
  | 'THEFT_REPORTED'
  | 'ADMIN_CLOSED';

export type TenantArrearsSummary = {
  tenantId: string;
  tenantName: string | null;
  unpaidTotal: string;
  unpaidCount: number;
};

export type ArrearsSummary = {
  unpaidTotal: string;
  unpaidCount: number;
  isRentalRestricted: boolean;
  byTenant: TenantArrearsSummary[];
};

export type ArrearsItem = {
  arrearsId: string;
  rentalId: string;
  tenantId: string;
  reason: ArrearsReason;
  occurredAt: string;
  amount: number;
  status: ArrearsItemStatus;
  activeArrearsPaymentId: string | null;
  paidAmount: number | null;
  refundRequestedTotal: number;
  refundedTotal: number;
};

export type ListMyArrearsParams = {
  tenantId?: string;
  status?: ArrearsQueryStatus;
  cursor?: string;
  size?: number;
};

export type ListMyArrearsResponse = {
  data: {
    summary: ArrearsSummary;
    items: ArrearsItem[];
  };
  page: {
    nextCursor: string | null;
    size: number;
  };
};

/** API-BIL-08 · POST /me/billing/rental-charge-queries */
export type RentalChargeStatus = 'NO_CHARGE' | 'UNPAID' | 'PAID' | 'CANCELED';

export type RentalChargeItem = {
  rentalId: string;
  chargeStatus: RentalChargeStatus;
  amount: number;
  arrearsId: string | null;
  refundRequestedTotal: number;
  refundedTotal: number;
};

/** API-PAY-03 · GET /me/payment/payments */
export type PaymentSourceType = 'PASS_PURCHASE' | 'ARREARS_PAYMENT' | 'MIGRATED';
export type PaymentStatus =
  | 'PENDING'
  | 'APPROVING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELED'
  | 'EXPIRED';
export type PaymentRefundStatus = 'PROCESSING' | 'COMPLETED' | 'FAILED';
export type PaymentItemType = 'PASS' | 'ARREARS';
export type TimestampPrecision = 'SECOND' | 'DATE';

export type PaymentLineItem = {
  paymentItemId: string;
  itemType: PaymentItemType;
  sourceItemId: string;
  amount: number;
};

export type PaymentRefundItem = {
  refundId: string | null;
  paymentItemId: string | null;
  amount: number;
  cardCancelAmount: number | null;
  mileageRestoreAmount: number | null;
  status: PaymentRefundStatus;
  isMock: boolean;
  acceptedAt: string;
  completedAt: string | null;
  completedAtPrecision: TimestampPrecision | null;
};

export type MyPaymentHistoryItem = {
  paymentId: string;
  sourceType: PaymentSourceType;
  sourceId: string | null;
  productName: string | null;
  tenantId: string;
  amount: number;
  cardAmount: number | null;
  mileageAmount: number | null;
  legacyMethod: string | null;
  methodType: string | null;
  status: PaymentStatus;
  isMock: boolean;
  createdAt: string;
  closedAt: string | null;
  closedAtPrecision: TimestampPrecision | null;
  items: PaymentLineItem[];
  refunds: PaymentRefundItem[];
};

export type ListMyPaymentsParams = {
  from?: string;
  to?: string;
  cursor?: string;
  size?: number;
};

export type ListMyPaymentsResponse = {
  data: MyPaymentHistoryItem[];
  page: {
    nextCursor: string | null;
    size: number;
  };
};

/** API-PAY-06 · GET /me/payment/payments/{paymentId} */
export type MyPaymentStatusDetail = {
  paymentId: string;
  status: PaymentStatus;
  amount: number;
  cardAmount: number;
  mileageAmount: number;
  expiresAt: string;
  closedAt: string | null;
};
