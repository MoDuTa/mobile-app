import { apiRequest, apiRequestEnvelope, apiRequestWithPage } from '@/lib/api/client';
import { isApiConfigured } from '@/lib/api/config';
import { ApiError } from '@/lib/api/errors';
import { isValidTenantCode } from '@/features/report/tenants';
import type {
  ArrearsItem,
  ArrearsSummary,
  ListMyArrearsParams,
  ListMyArrearsResponse,
  ListMyPassesParams,
  ListMyPassesResponse,
  ListMyPaymentsParams,
  ListMyPaymentsResponse,
  MyPassItem,
  MyPaymentHistoryItem,
  MyPaymentStatusDetail,
  RentalChargeItem,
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
