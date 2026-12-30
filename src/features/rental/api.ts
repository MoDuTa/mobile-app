import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest, apiRequestWithPage } from '@/lib/api/client';
import { createUuid, isApiConfigured } from '@/lib/api/config';
import { ApiError } from '@/lib/api/errors';
import { getMemoryAuthSession, loadAuthSession } from '@/lib/api/token-store';
import {
  extractTenantCodeFromScopedId,
  isValidBikeNo,
  isValidTenantCode,
} from '@/features/report/tenants';
import { enqueueDeviceEvidence, flushEvidenceQueue } from './evidence-queue';
import { getRentalErrorMessage, isRentalTemporarilyUnavailable } from './errors';
import type {
  ActiveRentalDetail,
  ApproveRentResponse,
  ApproveTempUnlockResponse,
  CachedRentalSlot,
  CurrentRentalSlot,
  CurrentRentalState,
  DeviceEvidenceItem,
  DeviceEvidenceKind,
  ListMyRidesParams,
  ListMyRidesResponse,
  ReissuePermitTokenResponse,
  RentRequestResult,
  RentTicketResponse,
  RideDetail,
  RideDetailSource,
  RideHistoryItem,
  SignatureMismatchCandidateReport,
  SignatureMismatchReportResponse,
  SignedPayloadBlob,
  SubmitDeviceEvidencesResponse,
  TempUnlockFallbackReason,
  TempUnlockTicketResponse,
} from './types';

/**
 * 대여(rental-central / rental-regional) 1단계 API 클라이언트
 * 기준: MoDuTa/backend@cfc039a2 docs/rental/Rent_API명세서.md
 * - 중앙(rental-central): API-RNT-23, API-RNT-24, API-RNT-25
 * - 지역(rental-regional): API-RNT-06, API-RNT-09, API-RNT-10
 */

const ACTIVE_SLOT_STORAGE_KEY = 'moduta_rental_active_slot_v1';

export function isRentalApiConfigured(): boolean {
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

function assertTenantMatchesScopedId(tenantId: string, scopedId: string, fieldName: string): void {
  if (!isValidTenantCode(tenantId)) {
    throw new ApiError({
      status: 400,
      code: 'RNT_INVALID_REQUEST',
      message: '유효한 지자체 번호(001~999)가 필요합니다.',
    });
  }
  const trimmed = scopedId.trim();
  if (!trimmed) {
    throw new ApiError({
      status: 400,
      code: 'RNT_INVALID_REQUEST',
      message: `${fieldName}가 비어 있습니다.`,
    });
  }
  const prefix = extractTenantCodeFromScopedId(trimmed);
  if (prefix && prefix !== tenantId) {
    throw new ApiError({
      status: 403,
      code: 'RNT_TENANT_MISMATCH',
      message: '이 지역의 자전거·대여가 아닙니다.',
    });
  }
}

export async function loadCachedActiveSlot(): Promise<CachedRentalSlot | null> {
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_SLOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed as Partial<CachedRentalSlot>;
    if (
      typeof candidate.tenantId === 'string' &&
      isValidTenantCode(candidate.tenantId) &&
      typeof candidate.rentRequestId === 'string' &&
      candidate.rentRequestId.trim().length > 0
    ) {
      return {
        tenantId: candidate.tenantId,
        rentRequestId: candidate.rentRequestId.trim(),
        occupiedAt: typeof candidate.occupiedAt === 'string' ? candidate.occupiedAt : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveCachedActiveSlot(slot: CachedRentalSlot): Promise<void> {
  try {
    await AsyncStorage.setItem(ACTIVE_SLOT_STORAGE_KEY, JSON.stringify(slot));
  } catch {
    // Best-effort cache for central 503 fallback.
  }
}

export async function clearCachedActiveSlot(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ACTIVE_SLOT_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup error.
  }
}

/**
 * API-RNT-23 · GET /api/me/rental-history/current-slot (중앙 rental)
 * 로그인한 본인의 이용자 선점 자리에 있는 대여 요청·대여의 지자체와 번호 조회.
 * 자리가 비어 있거나 탈퇴 잠금이면 data: null. 탈퇴 처리 중 세션도 허용.
 */
export async function getCurrentRentalSlot(): Promise<CurrentRentalSlot | null> {
  return apiRequest<CurrentRentalSlot | null>('/me/rental-history/current-slot', {
    method: 'GET',
    auth: true,
  });
}

/**
 * API-RNT-09 · GET /api/me/rental/rentals/{rentalId} (지역 rental)
 * 진행 중 대여 조회. 본인 것이 아니거나 진행 중이 아니면 data: null. 탈퇴 처리 중 세션도 허용.
 */
export async function getActiveRental(
  tenantId: string,
  rentalId: string,
): Promise<ActiveRentalDetail | null> {
  assertTenantMatchesScopedId(tenantId, rentalId, '대여 번호');
  const encodedId = encodeURIComponent(rentalId.trim());
  return apiRequest<ActiveRentalDetail | null>(`/me/rental/rentals/${encodedId}`, {
    method: 'GET',
    auth: true,
    headers: { 'X-Tenant-ID': tenantId },
  });
}

/**
 * API-RNT-06 · GET /api/me/rental/rent-requests/{rentRequestId} (지역 rental)
 * 대여 결과 확인. 본인의 대여 요청이 없으면 data: null.
 */
export async function getRentRequestResult(
  tenantId: string,
  rentRequestId: string,
): Promise<RentRequestResult | null> {
  assertTenantMatchesScopedId(tenantId, rentRequestId, '대여 요청 번호');
  const encodedId = encodeURIComponent(rentRequestId.trim());
  return apiRequest<RentRequestResult | null>(`/me/rental/rent-requests/${encodedId}`, {
    method: 'GET',
    auth: true,
    headers: { 'X-Tenant-ID': tenantId },
  });
}

/**
 * API-RNT-24 · GET /api/me/rental-history/rides (중앙 rental)
 * 중앙 이용 내역 목록 조회 (종료 시각 역순, 기간 최대 1년, 커서 페이지네이션).
 */
export async function listMyRides(params: ListMyRidesParams = {}): Promise<ListMyRidesResponse> {
  const size =
    params.size !== undefined ? Math.min(100, Math.max(1, Math.floor(params.size))) : 20;
  const qs = buildQuery({
    from: params.from,
    to: params.to,
    cursor: params.cursor,
    size,
  });
  return apiRequestWithPage<RideHistoryItem>(`/me/rental-history/rides${qs}`, {
    method: 'GET',
    auth: true,
  });
}

/**
 * API-RNT-10 · GET /api/me/rental/rides/{rideId} (지역 rental · 조회 전환 전)
 */
export async function getRegionRideDetail(tenantId: string, rideId: string): Promise<RideDetail> {
  assertTenantMatchesScopedId(tenantId, rideId, '이용 번호');
  const encodedId = encodeURIComponent(rideId.trim());
  return apiRequest<RideDetail>(`/me/rental/rides/${encodedId}`, {
    method: 'GET',
    auth: true,
    headers: { 'X-Tenant-ID': tenantId },
  });
}

/**
 * API-RNT-25 · GET /api/me/rental-history/rides/{rideId} (중앙 rental · 조회 전환 후)
 */
export async function getCentralRideDetail(tenantId: string, rideId: string): Promise<RideDetail> {
  assertTenantMatchesScopedId(tenantId, rideId, '이용 번호');
  const encodedId = encodeURIComponent(rideId.trim());
  return apiRequest<RideDetail>(`/me/rental-history/rides/${encodedId}`, {
    method: 'GET',
    auth: true,
    headers: { 'X-Tenant-ID': tenantId },
  });
}

/**
 * 목록(API-RNT-24)의 `detailSource`에 따라 지역(API-RNT-10) 또는 중앙(API-RNT-25) 상세 호출.
 */
export async function getRideDetailBySource(
  detailSource: RideDetailSource,
  tenantId: string,
  rideId: string,
): Promise<RideDetail> {
  return detailSource === 'CENTRAL'
    ? getCentralRideDetail(tenantId, rideId)
    : getRegionRideDetail(tenantId, rideId);
}

/**
 * API-RNT-01 · POST /api/me/rental/rent-tickets (지역 rental)
 * 대여 사전 조회 및 시도권(60초)·허가 토큰 발급 (또는 이전 대여 미종료 시 200 STATUS_CHECK)
 */
export async function issueRentTicket(bikeNo: string): Promise<RentTicketResponse> {
  const trimmed = bikeNo.trim();
  if (!isValidBikeNo(trimmed)) {
    throw new ApiError({
      status: 400,
      code: 'RNT_INVALID_REQUEST',
      message: '자전거 번호를 001-012345 형식으로 입력해 주세요.',
    });
  }
  const tenantId = extractTenantCodeFromScopedId(trimmed)!;
  return apiRequest<RentTicketResponse>('/me/rental/rent-tickets', {
    method: 'POST',
    auth: true,
    headers: { 'X-Tenant-ID': tenantId },
    body: { bikeNo: trimmed },
  });
}

/**
 * API-RNT-02 · POST /api/me/rental/rent-requests/{rentRequestId}/permit-tokens (지역 rental)
 * 허가 토큰 다시 받기 (시도 마감까지 최대 3회)
 */
export async function reissuePermitToken(
  tenantId: string,
  rentRequestId: string,
): Promise<ReissuePermitTokenResponse> {
  assertTenantMatchesScopedId(tenantId, rentRequestId, '대여 요청 번호');
  const encodedId = encodeURIComponent(rentRequestId.trim());
  return apiRequest<ReissuePermitTokenResponse>(
    `/me/rental/rent-requests/${encodedId}/permit-tokens`,
    {
      method: 'POST',
      auth: true,
      headers: { 'X-Tenant-ID': tenantId },
    },
  );
}

/**
 * API-RNT-03 · POST /api/me/rental/rent-requests/{rentRequestId}/approvals (지역 rental)
 * 대여 승인 (PERMIT_ISSUED 또는 이미 열림 CONFIRMED)
 */
export async function approveRentRequest(params: {
  tenantId: string;
  rentRequestId: string;
  deviceResponse: SignedPayloadBlob;
  sealedRecords?: SignedPayloadBlob | null;
}): Promise<ApproveRentResponse> {
  assertTenantMatchesScopedId(params.tenantId, params.rentRequestId, '대여 요청 번호');
  const encodedId = encodeURIComponent(params.rentRequestId.trim());
  return apiRequest<ApproveRentResponse>(`/me/rental/rent-requests/${encodedId}/approvals`, {
    method: 'POST',
    auth: true,
    headers: { 'X-Tenant-ID': params.tenantId },
    body: {
      deviceResponse: params.deviceResponse,
      ...(params.sealedRecords ? { sealedRecords: params.sealedRecords } : {}),
    },
  });
}

/**
 * API-RNT-04 · POST /api/me/rental/bikes/{bikeNo}/device-evidences (지역 rental)
 * 단말 증거 전달 (EVENT, DEVICE_RESPONSE, NOT_EXECUTED_PROOF, SEALED_RECORDS)
 */
export async function submitDeviceEvidences(params: {
  tenantId: string;
  bikeNo: string;
  evidences: DeviceEvidenceItem[];
}): Promise<SubmitDeviceEvidencesResponse> {
  assertTenantMatchesScopedId(params.tenantId, params.bikeNo, '자전거 번호');
  const encodedBike = encodeURIComponent(params.bikeNo.trim());
  return apiRequest<SubmitDeviceEvidencesResponse>(
    `/me/rental/bikes/${encodedBike}/device-evidences`,
    {
      method: 'POST',
      auth: true,
      headers: { 'X-Tenant-ID': params.tenantId },
      body: { evidences: params.evidences },
    },
  );
}

function isRetryableEvidenceError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  if (error.isNetworkError || error.isTimeout || error.status === 0) return true;
  return error.status >= 500 || error.status === 429;
}

/**
 * API-RNT-04 신뢰 전달: 즉시 전송을 시도하고,
 * `DEFERRED` 응답(1분 후 재시도)이나 통신/5xx 등 재시도 가능한 오류일 때만 오프라인 큐에 저장한다.
 */
export async function deliverDeviceEvidenceReliable(params: {
  tenantId: string;
  bikeNo: string;
  kind: DeviceEvidenceKind;
  blob: SignedPayloadBlob;
}): Promise<SubmitDeviceEvidencesResponse | null> {
  const clientRef = `ev-${createUuid().slice(0, 32)}`;
  try {
    const res = await submitDeviceEvidences({
      tenantId: params.tenantId,
      bikeNo: params.bikeNo,
      evidences: [
        {
          clientRef,
          kind: params.kind,
          signedPayload: params.blob.signedPayload,
          signature: params.blob.signature,
        },
      ],
    });
    const outcome = res.results.find((item) => item.clientRef === clientRef);
    if (outcome?.result === 'DEFERRED') {
      await enqueueDeviceEvidence({
        tenantId: params.tenantId,
        bikeNo: params.bikeNo,
        kind: params.kind,
        blob: params.blob,
        retryDelayMs: 60_000,
      });
    } else {
      // 전송 성공 시 기존에 쌓여 있던 오프라인 증거도 함께 비운다.
      void flushPendingDeviceEvidences();
    }
    return res;
  } catch (err) {
    if (isRetryableEvidenceError(err)) {
      await enqueueDeviceEvidence({
        tenantId: params.tenantId,
        bikeNo: params.bikeNo,
        kind: params.kind,
        blob: params.blob,
        retryDelayMs: 0,
      });
    }
    return null;
  }
}

export async function flushPendingDeviceEvidences(force = false): Promise<void> {
  if (!isApiConfigured()) return;
  await flushEvidenceQueue(submitDeviceEvidences, { force });
}

/**
 * API-RNT-05 · POST /api/me/rental/bikes/{bikeNo}/signature-mismatch-reports (지역 rental)
 * 서명 불일치 보고 (같은 식별번호의 모든 후보가 각각 2회 실패했을 때)
 */
export async function reportSignatureMismatch(params: {
  tenantId: string;
  bikeNo: string;
  rentRequestId: string;
  candidates: SignatureMismatchCandidateReport[];
}): Promise<SignatureMismatchReportResponse> {
  assertTenantMatchesScopedId(params.tenantId, params.bikeNo, '자전거 번호');
  const encodedBike = encodeURIComponent(params.bikeNo.trim());
  return apiRequest<SignatureMismatchReportResponse>(
    `/me/rental/bikes/${encodedBike}/signature-mismatch-reports`,
    {
      method: 'POST',
      auth: true,
      headers: { 'X-Tenant-ID': params.tenantId },
      body: {
        rentRequestId: params.rentRequestId,
        candidateCount: params.candidates.length,
        candidates: params.candidates,
      },
    },
  );
}

/**
 * API-RNT-07 · POST /api/me/rental/rentals/{rentalId}/temp-unlock-tickets (지역 rental)
 * 임시잠금 해제 예비 경로 시도권 발급 (NO_SESSION / KEY_LOST)
 */
export async function issueTempUnlockTicket(
  tenantId: string,
  rentalId: string,
  reason: TempUnlockFallbackReason,
): Promise<TempUnlockTicketResponse> {
  assertTenantMatchesScopedId(tenantId, rentalId, '대여 번호');
  const encodedId = encodeURIComponent(rentalId.trim());
  return apiRequest<TempUnlockTicketResponse>(
    `/me/rental/rentals/${encodedId}/temp-unlock-tickets`,
    {
      method: 'POST',
      auth: true,
      headers: { 'X-Tenant-ID': tenantId },
      body: { reason },
    },
  );
}

/**
 * API-RNT-08 · POST /api/me/rental/temp-unlock-requests/{unlockRequestId}/approvals (지역 rental)
 * 임시잠금 해제 예비 경로 승인
 */
export async function approveTempUnlockRequest(params: {
  tenantId: string;
  unlockRequestId: string;
  deviceResponse: SignedPayloadBlob;
  sealedRecords?: SignedPayloadBlob | null;
}): Promise<ApproveTempUnlockResponse> {
  assertTenantMatchesScopedId(params.tenantId, params.unlockRequestId, '임시잠금 해제 요청 번호');
  const encodedId = encodeURIComponent(params.unlockRequestId.trim());
  return apiRequest<ApproveTempUnlockResponse>(
    `/me/rental/temp-unlock-requests/${encodedId}/approvals`,
    {
      method: 'POST',
      auth: true,
      headers: { 'X-Tenant-ID': params.tenantId },
      body: {
        deviceResponse: params.deviceResponse,
        ...(params.sealedRecords ? { sealedRecords: params.sealedRecords } : {}),
      },
    },
  );
}

/**
 * F-RNT-10 / F-RNT-02 통합 조회 흐름:
 * 1) 중앙 `API-RNT-23`으로 진행 중 슬롯(tenantId, rentRequestId) 확인
 *    - 자리가 비어 있어도(data: null) 앱에 남은 마지막 요청 번호가 있으면(F-RNT-02)
 *      일반 세션에서 `API-RNT-06`을 한 번 확인해 실패 사유·해제 실패 신고 버튼을 노출한다.
 * 2) 중앙 503/네트워크 오류 시 로컬에 캐시된 슬롯으로 폴백 (F-RNT-10 E2, F-RNT-02 E2)
 * 3) 지역 `API-RNT-09`(진행 중 대여) → null이면(일반 세션일 때만) 지역 `API-RNT-06`(대여 결과 확인) 순으로 조회
 *    - 반납 직후 `EV-RNT-11` 반영 전(09=null, 06=CONFIRMED)에는 09를 한 번 더 확인하고 여전히 null이면 종료된 대여(`none`)로 처리한다.
 */
export async function fetchCurrentRentalState(): Promise<CurrentRentalState> {
  const session = getMemoryAuthSession() ?? (await loadAuthSession());
  const isRestrictedSession = session?.sessionType === 'PROCESSING_RESTRICTED';

  let slot: CachedRentalSlot | null = null;
  let fromFallbackCache = false;
  let slotClearedInCentral = false;

  try {
    const remoteSlot = await getCurrentRentalSlot();
    if (!remoteSlot) {
      slotClearedInCentral = true;
      const cached = await loadCachedActiveSlot();
      if (!cached || isRestrictedSession) {
        await clearCachedActiveSlot();
        return { kind: 'none' };
      }
      slot = cached;
    } else {
      slot = {
        tenantId: remoteSlot.tenantId,
        rentRequestId: remoteSlot.rentRequestId,
        occupiedAt: remoteSlot.occupiedAt,
      };
      await saveCachedActiveSlot(slot);
    }
  } catch (error) {
    if (isRentalTemporarilyUnavailable(error)) {
      const cached = await loadCachedActiveSlot();
      if (cached) {
        slot = cached;
        fromFallbackCache = true;
      } else {
        return { kind: 'unavailable', message: getRentalErrorMessage(error) };
      }
    } else {
      return { kind: 'unavailable', message: getRentalErrorMessage(error) };
    }
  }

  try {
    if (!slotClearedInCentral) {
      const activeRental = await getActiveRental(slot.tenantId, slot.rentRequestId);
      if (activeRental) {
        return {
          kind: 'active-rental',
          slot,
          rental: activeRental,
          fromFallbackCache,
        };
      }
    }

    // 탈퇴 처리 중 제한 세션은 API-RNT-06을 호출할 수 없음(RT-GWY-02)
    if (isRestrictedSession) {
      await clearCachedActiveSlot();
      return { kind: 'none' };
    }

    const rentRequest = await getRentRequestResult(slot.tenantId, slot.rentRequestId);
    if (rentRequest) {
      if (rentRequest.status === 'CONFIRMED') {
        const rentalIdToCheck = rentRequest.rental?.rentalId ?? slot.rentRequestId;
        const confirmedRental = await getActiveRental(slot.tenantId, rentalIdToCheck);
        if (confirmedRental) {
          return {
            kind: 'active-rental',
            slot: {
              tenantId: slot.tenantId,
              rentRequestId: confirmedRental.rentalId,
              occupiedAt: slot.occupiedAt,
            },
            rental: confirmedRental,
            fromFallbackCache,
          };
        }
        // 반납이 이미 끝난 대여(09=null, 06=CONFIRMED)는 종료 처리해 "대여가 확정됐어요" 루프를 막는다.
        await clearCachedActiveSlot();
        return { kind: 'none' };
      }

      return {
        kind: 'rent-request',
        slot,
        request: rentRequest,
        fromFallbackCache,
      };
    }

    await clearCachedActiveSlot();
    return { kind: 'none' };
  } catch (error) {
    return { kind: 'unavailable', message: getRentalErrorMessage(error) };
  }
}
