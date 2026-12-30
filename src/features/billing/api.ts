import { apiRequest, apiRequestEnvelope, apiRequestWithPage } from '@/lib/api/client';
import { createUuid, isApiConfigured } from '@/lib/api/config';
import { ApiError } from '@/lib/api/errors';
import { isValidTenantCode } from '@/features/report/tenants';
import type {
  ApprovePaymentResponse,
  ArrearsItem,
  ArrearsSummary,
  BillingPaymentResult,
  BillingPaymentResultQuery,
  CancelPaymentResponse,
  CreateArrearsPaymentResponse,
  CreatePassOrderResponse,
  ListMyArrearsParams,
  ListMyArrearsResponse,
  ListMyPassesParams,
  ListMyPassesResponse,
  ListMyPaymentsParams,
  ListMyPaymentsResponse,
  MockCardType,
  MyPassItem,
  MyPaymentHistoryItem,
  MyPaymentStatusDetail,
  PurchaseEligibility,
  RentalChargeItem,
  RequestPassRefundResponse,
  TenantPassGuide,
} from './types';

/**
 * 청구(billing) · 결제(payment) 1단계 조회 API 클라이언트 (중앙 서비스, X-Tenant-ID 미사용)
 * 기준: MoDuTa/backend@62adcca3
 * - API-BIL-03, API-BIL-04, API-BIL-06, API-BIL-08
 * - API-PAY-03, API-PAY-06
 */

export function isBillingApiConfigured(): boolean {
  return isApiConfigured();
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.append(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

/**
 * API-BIL-03 · GET /api/me/billing/passes
 * 내 이용권 목록 (일반 세션, 커서 페이징)
 */
export async function listMyPasses(params: ListMyPassesParams = {}): Promise<ListMyPassesResponse> {
  if (params.tenantId && !isValidTenantCode(params.tenantId)) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '지자체 번호 형식이 올바르지 않습니다.',
    });
  }
  const size =
    params.size !== undefined ? Math.min(100, Math.max(1, Math.floor(params.size))) : 20;
  const qs = buildQuery({
    tenantId: params.tenantId,
    scope: params.scope,
    cursor: params.cursor,
    size,
  });
  return apiRequestWithPage<MyPassItem>(`/me/billing/passes${qs}`, {
    method: 'GET',
    auth: true,
  });
}

/**
 * API-BIL-04 · GET /api/me/billing/pass-guide
 * 선택 지자체의 구매·대여 안내 (일반 세션)
 */
export async function getTenantPassGuide(tenantId: string): Promise<TenantPassGuide> {
  if (!isValidTenantCode(tenantId)) {
    throw new ApiError({
      status: 400,
      code: 'BIL_TENANT_REQUIRED',
      message: '지자체를 선택해 주세요.',
    });
  }
  const qs = buildQuery({ tenantId });
  return apiRequest<TenantPassGuide>(`/me/billing/pass-guide${qs}`, {
    method: 'GET',
    auth: true,
  });
}

/**
 * API-BIL-06 · GET /api/me/billing/arrears
 * 내 미납 내역 조회 (일반 세션 + 탈퇴 처리 중 제한 세션 허용)
 */
export async function listMyArrears(
  params: ListMyArrearsParams = {},
): Promise<ListMyArrearsResponse> {
  if (params.tenantId && !isValidTenantCode(params.tenantId)) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '지자체 번호 형식이 올바르지 않습니다.',
    });
  }
  const size =
    params.size !== undefined ? Math.min(100, Math.max(1, Math.floor(params.size))) : 20;
  const qs = buildQuery({
    tenantId: params.tenantId,
    status: params.status,
    cursor: params.cursor,
    size,
  });
  const envelope = await apiRequestEnvelope<{
    data: { summary: ArrearsSummary; items: ArrearsItem[] };
    page?: { nextCursor: string | null; size: number };
  }>(`/me/billing/arrears${qs}`, {
    method: 'GET',
    auth: true,
  });

  const items = Array.isArray(envelope.data?.items) ? envelope.data.items : [];
  return {
    data: {
      summary: envelope.data?.summary ?? {
        unpaidTotal: '0',
        unpaidCount: 0,
        isRentalRestricted: false,
        byTenant: [],
      },
      items,
    },
    page: envelope.page ?? { nextCursor: null, size },
  };
}

/**
 * API-BIL-08 · POST /api/me/billing/rental-charge-queries
 * 대여별 청구 상태 조회(본인, 1~100건). 응답에 없는 대여는 미확정으로 처리한다.
 */
export async function queryRentalCharges(
  rentalIds: readonly string[],
): Promise<RentalChargeItem[]> {
  const cleaned = rentalIds.map((id) => id.trim()).filter(Boolean);
  if (cleaned.length === 0) return [];
  if (cleaned.length > 100) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '대여별 청구 상태는 한 번에 최대 100건까지 조회할 수 있습니다.',
    });
  }
  return apiRequest<RentalChargeItem[]>('/me/billing/rental-charge-queries', {
    method: 'POST',
    auth: true,
    body: { rentalIds: cleaned },
  });
}

/**
 * API-PAY-03 · GET /api/me/payment/payments
 * 내 결제·환불 내역 조회 (일반 세션, 커서 페이징, MIGRATED 포함)
 */
export async function listMyPayments(
  params: ListMyPaymentsParams = {},
): Promise<ListMyPaymentsResponse> {
  const size =
    params.size !== undefined ? Math.min(100, Math.max(1, Math.floor(params.size))) : 20;
  const qs = buildQuery({
    from: params.from,
    to: params.to,
    cursor: params.cursor,
    size,
  });
  return apiRequestWithPage<MyPaymentHistoryItem>(`/me/payment/payments${qs}`, {
    method: 'GET',
    auth: true,
  });
}

/**
 * API-PAY-06 · GET /api/me/payment/payments/{paymentId}
 * 내 결제 상태 조회 (일반 세션 + 탈퇴 처리 중 제한 세션 허용; MIGRATED는 호출 금지)
 */
export async function getMyPaymentStatus(paymentId: string): Promise<MyPaymentStatusDetail> {
  const trimmed = paymentId.trim();
  if (!trimmed) {
    throw new ApiError({
      status: 400,
      code: 'PAY_INVALID_INPUT',
      message: '결제 번호가 필요합니다.',
    });
  }
  const encoded = encodeURIComponent(trimmed);
  return apiRequest<MyPaymentStatusDetail>(`/me/payment/payments/${encoded}`, {
    method: 'GET',
    auth: true,
  });
}

export function createBillingIdempotencyKey(): string {
  return createUuid();
}

/**
 * API-BIL-01 · GET /api/me/billing/purchase-eligibility
 * 이용권 구매 가능 여부 확인 (일반 세션)
 */
export async function checkPurchaseEligibility(
  tenantId: string,
  productId: string,
): Promise<PurchaseEligibility> {
  if (!isValidTenantCode(tenantId)) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '지자체 번호 형식이 올바르지 않습니다.',
    });
  }
  const trimmedProduct = productId.trim();
  if (!trimmedProduct) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '상품 번호가 필요합니다.',
    });
  }
  const qs = buildQuery({ tenantId, productId: trimmedProduct });
  return apiRequest<PurchaseEligibility>(`/me/billing/purchase-eligibility${qs}`, {
    method: 'GET',
    auth: true,
  });
}

/**
 * API-BIL-02 · POST /api/me/billing/orders
 * 이용권 구매 요청 (일반 세션, Idempotency-Key 필수)
 */
export async function createPassOrder(params: {
  tenantId: string;
  productId: string;
  confirmedChangeSeq: number;
  idempotencyKey: string;
}): Promise<CreatePassOrderResponse> {
  if (!isValidTenantCode(params.tenantId)) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '지자체 번호 형식이 올바르지 않습니다.',
    });
  }
  const key = params.idempotencyKey.trim();
  if (!key || key.length > 80) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '요청 고유값(Idempotency-Key)이 올바르지 않습니다.',
    });
  }
  return apiRequest<CreatePassOrderResponse>('/me/billing/orders', {
    method: 'POST',
    auth: true,
    idempotencyKey: key,
    body: {
      tenantId: params.tenantId,
      productId: params.productId.trim(),
      confirmedChangeSeq: params.confirmedChangeSeq,
    },
  });
}

/**
 * API-BIL-05 · POST /api/me/billing/passes/{passId}/refunds
 * 이용권 환불 요청 (일반 세션, Idempotency-Key 필수)
 */
export async function requestPassRefund(params: {
  passId: string;
  idempotencyKey: string;
}): Promise<RequestPassRefundResponse> {
  const passId = params.passId.trim();
  const key = params.idempotencyKey.trim();
  if (!passId || !key || key.length > 80) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '환불 요청 정보를 확인해 주세요.',
    });
  }
  const encoded = encodeURIComponent(passId);
  return apiRequest<RequestPassRefundResponse>(`/me/billing/passes/${encoded}/refunds`, {
    method: 'POST',
    auth: true,
    idempotencyKey: key,
  });
}

/**
 * API-BIL-07 · POST /api/me/billing/arrears-payments
 * 미납 요금 납부 요청 (일반 세션 + 탈퇴 처리 중 제한 세션 허용, Idempotency-Key 필수)
 */
export async function createArrearsPayment(params: {
  tenantId: string;
  arrearsIds?: string[];
  idempotencyKey: string;
}): Promise<CreateArrearsPaymentResponse> {
  if (!isValidTenantCode(params.tenantId)) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '지자체 번호 형식이 올바르지 않습니다.',
    });
  }
  const key = params.idempotencyKey.trim();
  if (!key || key.length > 80) {
    throw new ApiError({
      status: 400,
      code: 'BIL_INVALID_INPUT',
      message: '요청 고유값(Idempotency-Key)이 올바르지 않습니다.',
    });
  }
  return apiRequest<CreateArrearsPaymentResponse>('/me/billing/arrears-payments', {
    method: 'POST',
    auth: true,
    idempotencyKey: key,
    body: {
      tenantId: params.tenantId,
      ...(params.arrearsIds && params.arrearsIds.length > 0
        ? { arrearsIds: params.arrearsIds }
        : {}),
    },
  });
}

/**
 * API-BIL-10 · GET /api/me/billing/payment-results
 * 결제별 청구 반영 결과 조회 (일반 세션 + 탈퇴 처리 중 제한 세션 허용)
 */
export async function getBillingPaymentResult(
  query: BillingPaymentResultQuery,
): Promise<BillingPaymentResult> {
  const qs =
    'paymentId' in query
      ? buildQuery({ paymentId: query.paymentId })
      : 'orderId' in query
        ? buildQuery({ orderId: query.orderId })
        : buildQuery({ arrearsPaymentId: query.arrearsPaymentId });
  return apiRequest<BillingPaymentResult>(`/me/billing/payment-results${qs}`, {
    method: 'GET',
    auth: true,
  });
}

/**
 * API-PAY-01 · POST /api/me/payment/payments/{paymentId}/approvals
 * 결제 승인 요청 (일반 세션 + 탈퇴 처리 중 제한 세션 허용, 결제 시뮬레이터 상한 10초 고려 timeout 15초)
 */
export async function approvePayment(params: {
  paymentId: string;
  mileageAmount: number;
  mockCard?: MockCardType;
}): Promise<ApprovePaymentResponse> {
  const paymentId = params.paymentId.trim();
  if (!paymentId) {
    throw new ApiError({
      status: 400,
      code: 'PAY_INVALID_INPUT',
      message: '결제 번호가 필요합니다.',
    });
  }
  const encoded = encodeURIComponent(paymentId);
  return apiRequest<ApprovePaymentResponse>(`/me/payment/payments/${encoded}/approvals`, {
    method: 'POST',
    auth: true,
    timeoutMs: 15_000,
    body: {
      mileageAmount: Math.max(0, Math.floor(params.mileageAmount)),
      ...(params.mockCard ? { mockCard: params.mockCard } : {}),
    },
  });
}

/**
 * API-PAY-02 · POST /api/me/payment/payments/{paymentId}/cancellations
 * 결제 화면 취소 (일반 세션 + 탈퇴 처리 중 제한 세션 허용)
 */
export async function cancelPayment(paymentId: string): Promise<CancelPaymentResponse> {
  const trimmed = paymentId.trim();
  if (!trimmed) {
    throw new ApiError({
      status: 400,
      code: 'PAY_INVALID_INPUT',
      message: '결제 번호가 필요합니다.',
    });
  }
  const encoded = encodeURIComponent(trimmed);
  return apiRequest<CancelPaymentResponse>(`/me/payment/payments/${encoded}/cancellations`, {
    method: 'POST',
    auth: true,
  });
}
