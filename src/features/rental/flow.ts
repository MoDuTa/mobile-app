import { isApiError } from '@/lib/api/errors';
import { extractTenantCodeFromScopedId } from '@/features/report/tenants';
import {
  approveRentRequest,
  approveTempUnlockRequest,
  deliverDeviceEvidenceReliable,
  issueTempUnlockTicket,
  reissuePermitToken,
  reportSignatureMismatch,
  saveCachedActiveSlot,
} from './api';
import {
  createSessionRequestProof,
  parseSignedJsonPayload,
  verifyEd25519SignedBlob,
} from './crypto';
import { defaultDeviceTransport, type DeviceTransport } from './device-transport';
import { getRentalErrorMessage, RETURN_DENY_REASON_MESSAGES } from './errors';
import {
  clearRentalSessionKey,
  loadRentalSessionKey,
  saveRentalSessionKey,
} from './session-key-store';
import type {
  DeviceCandidate,
  DeviceEvidenceRentalSnapshot,
  ParsedDeviceEvent,
  ParsedDeviceResponsePayload,
  RentRequestConfirmedRental,
  RentTicketResponse,
  ReturnDenyReason,
  SignatureMismatchCandidateReport,
  SignedPayloadBlob,
  TempUnlockFallbackReason,
} from './types';

function isBeforeDeadline(deadlineIso: string | null | undefined): boolean {
  if (!deadlineIso) return true;
  const ms = Date.parse(deadlineIso);
  return Number.isNaN(ms) || Date.now() < ms;
}

function hasOpenEvidenceForRequest(
  deviceResponse: SignedPayloadBlob,
  rentRequestId: string,
): boolean {
  const parsed = parseSignedJsonPayload<ParsedDeviceResponsePayload>(deviceResponse.signedPayload);
  if (!parsed || !Array.isArray(parsed.recentEvents)) return false;
  const hasConfirmedOpen = parsed.recentEvents.some(
    (ev) =>
      ev.requestId === rentRequestId &&
      ev.eventType === 'UNLOCK_RESULT' &&
      ev.content?.result === 'OPEN_CONFIRMED',
  );
  if (hasConfirmedOpen) return true;
  const hasExecWhileOpen =
    parsed.lockState === 'OPEN' &&
    parsed.recentEvents.some(
      (ev) => ev.requestId === rentRequestId && ev.eventType === 'UNLOCK_EXEC',
    );
  return hasExecWhileOpen;
}

type ProbeResult =
  | {
      kind: 'verified';
      candidate: DeviceCandidate;
      deviceResponse: SignedPayloadBlob;
      sealedRecords: SignedPayloadBlob | null;
    }
  | { kind: 'signature-mismatch'; recheckMatch: boolean }
  | { kind: 'no-device' };

async function probeVerifiedCandidate(params: {
  tenantId: string;
  bikeNo: string;
  permitToken: SignedPayloadBlob;
  devicePublicKeys: readonly string[];
  attemptDeadlineAt: string | null;
  expectedRequestId?: string;
  reportMismatchRentRequestId?: string;
  transport: DeviceTransport;
}): Promise<ProbeResult> {
  const candidates = await params.transport.findCandidates(params.bikeNo);
  if (candidates.length === 0) {
    return { kind: 'no-device' };
  }

  const mismatchReports: SignatureMismatchCandidateReport[] = [];
  let allCandidatesTried = true;

  for (const candidate of candidates) {
    if (!isBeforeDeadline(params.attemptDeadlineAt)) {
      allCandidatesTried = false;
      break;
    }

    let lastFailedResponse: SignedPayloadBlob | undefined;
    let sawMismatchTwice = false;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (!isBeforeDeadline(params.attemptDeadlineAt)) {
        allCandidatesTried = false;
        break;
      }

      const tokenRes = await params.transport.sendPermitToken(
        candidate.candidateId,
        params.permitToken,
      );
      if (tokenRes.result !== 'OK' || !tokenRes.deviceResponse) {
        break;
      }

      const sigValid = verifyEd25519SignedBlob(tokenRes.deviceResponse, params.devicePublicKeys);
      const parsed = parseSignedJsonPayload<ParsedDeviceResponsePayload>(
        tokenRes.deviceResponse.signedPayload,
      );
      if (sigValid) {
        // S1 E1: 서명이 유효하지만 자전거 번호나 요청 번호가 다르면 서명 불일치(API-RNT-05)로 세지 않고 다음 후보로 넘어간다.
        const matchesBike = Boolean(parsed && parsed.bikeNo === params.bikeNo);
        const matchesRequest = Boolean(
          !params.expectedRequestId || (parsed && parsed.requestId === params.expectedRequestId),
        );
        if (matchesBike && matchesRequest) {
          return {
            kind: 'verified',
            candidate,
            deviceResponse: tokenRes.deviceResponse,
            sealedRecords: tokenRes.sealedRecords,
          };
        }
        break;
      }

      lastFailedResponse = tokenRes.deviceResponse;
      if (attempt === 1) {
        sawMismatchTwice = true;
      }
    }

    if (sawMismatchTwice) {
      mismatchReports.push({
        rssi: candidate.rssi,
        lastResponse: lastFailedResponse,
      });
    }
  }

  // API-RNT-05: 같은 식별번호의 모든 후보가 각각 2번 틀렸고, 상태 확인 용도가 아니며 마감 전일 때만 보고
  if (
    params.reportMismatchRentRequestId &&
    allCandidatesTried &&
    mismatchReports.length === candidates.length &&
    mismatchReports.length > 0 &&
    isBeforeDeadline(params.attemptDeadlineAt)
  ) {
    try {
      const report = await reportSignatureMismatch({
        tenantId: params.tenantId,
        bikeNo: params.bikeNo,
        rentRequestId: params.reportMismatchRentRequestId,
        candidates: mismatchReports,
      });
      return {
        kind: 'signature-mismatch',
        recheckMatch: report.recheckResult === 'MATCH',
      };
    } catch {
      return { kind: 'signature-mismatch', recheckMatch: false };
    }
  }

  return { kind: 'no-device' };
}

export type RemoteRentFlowOutcome =
  | { kind: 'confirmed'; rentRequestId: string; rental: RentRequestConfirmedRental | null }
  | { kind: 'pending'; rentRequestId: string; message: string }
  | { kind: 'status-checked'; message: string }
  | { kind: 'error'; code?: string; message: string };

/**
 * F-RNT-01 · QR 대여 전체 실행 흐름 (사전 조회 이후)
 * - `STATUS_CHECK`(A5): 단말 응답/봉인 기록 전달 후 재시도 안내
 * - `ISSUED`: 단말 탐색(API-SIM-12) → 허가 토큰 전달(API-SIM-13) → Ed25519 검증
 *   → 대여 승인(API-RNT-03) → 허가값 전달(API-SIM-14) → 증거 전달(API-RNT-04)
 *   → 필요 시 허가 토큰 재발급(API-RNT-02, 최대 3회)
 */
export async function executeRemoteRentFlow(
  ticket: RentTicketResponse,
  bikeNo: string,
  transport: DeviceTransport = defaultDeviceTransport,
): Promise<RemoteRentFlowOutcome> {
  const tenantId = extractTenantCodeFromScopedId(bikeNo);
  if (!tenantId) {
    return { kind: 'error', code: 'RNT_INVALID_REQUEST', message: '유효한 자전거 번호가 아니에요.' };
  }

  // A5: 이전 대여가 끝나지 않은 자전거 → 상태 확인 토큰으로 증거 전달
  if (ticket.result === 'STATUS_CHECK' || !ticket.rentRequestId) {
    try {
      const probe = await probeVerifiedCandidate({
        tenantId,
        bikeNo,
        permitToken: ticket.permitToken,
        devicePublicKeys: ticket.devicePublicKeys,
        attemptDeadlineAt: ticket.attemptDeadlineAt,
        transport,
      });
      if (probe.kind !== 'verified') {
        return {
          kind: 'status-checked',
          message: '이전 이용 상태를 확인하지 못했어요. 잠시 후 다시 시도하거나 다른 자전거를 이용해 주세요.',
        };
      }
      await deliverDeviceEvidenceReliable({
        tenantId,
        bikeNo,
        kind: 'DEVICE_RESPONSE',
        blob: probe.deviceResponse,
      });
      if (probe.sealedRecords) {
        await deliverDeviceEvidenceReliable({
          tenantId,
          bikeNo,
          kind: 'SEALED_RECORDS',
          blob: probe.sealedRecords,
        });
      }
      return {
        kind: 'status-checked',
        message: '이전 대여 상태를 서버에 전달했어요. 잠시 후 다시 QR 대여를 시도해 주세요.',
      };
    } catch (err) {
      return { kind: 'error', message: getRentalErrorMessage(err) };
    }
  }

  const rentRequestId = ticket.rentRequestId;
  let currentPermitToken = ticket.permitToken;
  let attemptDeadlineAt = ticket.attemptDeadlineAt;
  let reissueCount = 0;
  let hasApprovedOnce = false;
  let firstApprovalInvalidRetries = 0;
  let lastNotExecutedProof: SignedPayloadBlob | null = null;

  const flushDeferredNotExecutedProof = async () => {
    if (!lastNotExecutedProof) return;
    const proofToSend = lastNotExecutedProof;
    lastNotExecutedProof = null;
    await deliverDeviceEvidenceReliable({
      tenantId,
      bikeNo,
      kind: 'NOT_EXECUTED_PROOF',
      blob: proofToSend,
    });
  };

  const tryAutoRecheckReissue = async (): Promise<'reissued' | 'retry-same-token' | 'closed'> => {
    if (reissueCount >= 3 || !isBeforeDeadline(attemptDeadlineAt)) {
      await flushDeferredNotExecutedProof();
      return 'closed';
    }
    try {
      const reissued = await reissuePermitToken(tenantId, rentRequestId);
      currentPermitToken = reissued.permitToken;
      attemptDeadlineAt = reissued.attemptDeadlineAt;
      reissueCount += 1;
      return 'reissued';
    } catch (reissueErr) {
      if (isApiError(reissueErr) && reissueErr.code === 'RNT_TEMPORARILY_UNAVAILABLE') {
        // API-RNT-02: 중앙 자리 잡기 미기록 503 시 기존 허가 토큰으로 승인 재시도
        return 'retry-same-token';
      }
      await flushDeferredNotExecutedProof();
      return 'closed';
    }
  };

  for (let round = 0; round < 6; round += 1) {
    if (!isBeforeDeadline(attemptDeadlineAt)) {
      await flushDeferredNotExecutedProof();
      return hasApprovedOnce
        ? {
            kind: 'pending',
            rentRequestId,
            message: '대여 시도 시간이 지났어요. 대여 결과 화면에서 상태를 확인해 주세요.',
          }
        : {
            kind: 'error',
            code: 'RNT_TICKET_EXPIRED',
            message: '대여 시도 시간이 지났어요. QR부터 다시 시도해 주세요.',
          };
    }

    let probe: ProbeResult;
    try {
      probe = await probeVerifiedCandidate({
        tenantId,
        bikeNo,
        permitToken: currentPermitToken,
        devicePublicKeys: ticket.devicePublicKeys,
        attemptDeadlineAt,
        expectedRequestId: rentRequestId,
        reportMismatchRentRequestId: rentRequestId,
        transport,
      });
    } catch (err) {
      await flushDeferredNotExecutedProof();
      return { kind: 'error', message: getRentalErrorMessage(err) };
    }

    if (probe.kind === 'no-device') {
      await flushDeferredNotExecutedProof();
      return hasApprovedOnce
        ? {
            kind: 'pending',
            rentRequestId,
            message: '자전거 단말 응답을 확인하지 못했어요. 대여 결과를 확인해 주세요.',
          }
        : {
            kind: 'error',
            message: '근처 자전거 단말과 연결하지 못했어요. 자전거 가까이에서 다시 시도해 주세요.',
          };
    }
    if (probe.kind === 'signature-mismatch') {
      await flushDeferredNotExecutedProof();
      return {
        kind: 'error',
        message: probe.recheckMatch
          ? '자전거 응답을 다시 확인해야 해요. QR부터 다시 시도해 주세요.'
          : '자전거 서명이 일치하지 않아 점검이 필요해요. 다른 자전거를 이용해 주세요.',
      };
    }

    // 승인 요청 직전 슬롯 캐시 기록(중앙 503 폴백 및 실패 결과 확인 대비)
    await saveCachedActiveSlot({ tenantId, rentRequestId });

    let approval;
    try {
      try {
        approval = await approveRentRequest({
          tenantId,
          rentRequestId,
          deviceResponse: probe.deviceResponse,
          sealedRecords: probe.sealedRecords,
        });
      } catch (firstApproveErr) {
        // 승인 응답을 못 받은(통신/시간 초과) 경우 같은 deviceResponse로 1회 재전송해 저장된 허가값을 받는다.
        if (
          isApiError(firstApproveErr) &&
          (firstApproveErr.isNetworkError || firstApproveErr.isTimeout) &&
          isBeforeDeadline(attemptDeadlineAt)
        ) {
          approval = await approveRentRequest({
            tenantId,
            rentRequestId,
            deviceResponse: probe.deviceResponse,
            sealedRecords: probe.sealedRecords,
          });
        } else {
          throw firstApproveErr;
        }
      }
    } catch (err) {
      // D-RNT-194: sealedRecords를 함께 보냈으면 승인 결과와 무관하게 API-RNT-04로 전달
      if (probe.sealedRecords) {
        await deliverDeviceEvidenceReliable({
          tenantId,
          bikeNo,
          kind: 'SEALED_RECORDS',
          blob: probe.sealedRecords,
        });
      }

      if (isApiError(err)) {
        // D-RNT-194: 409 RNT_ATTEMPT_CLOSED + 열림 증거 포함 시 API-RNT-04로 전달
        if (err.code === 'RNT_ATTEMPT_CLOSED') {
          await flushDeferredNotExecutedProof();
          if (hasOpenEvidenceForRequest(probe.deviceResponse, rentRequestId)) {
            await deliverDeviceEvidenceReliable({
              tenantId,
              bikeNo,
              kind: 'DEVICE_RESPONSE',
              blob: probe.deviceResponse,
            });
            return {
              kind: 'pending',
              rentRequestId,
              message: '열림 기록을 서버에 전달했어요. 대여 결과를 확인해 주세요.',
            };
          }
          return {
            kind: 'pending',
            rentRequestId,
            message: getRentalErrorMessage(err),
          };
        }

        // E9 / 6.1 RNT_DEVICE_RESPONSE_INVALID:
        // 첫 승인(선점 전)이면 같은 허가 토큰으로 단말 응답을 다시 받아 재시도,
        // 이미 승인된 뒤 재승인이면 허가 토큰을 다시 받아(API-RNT-02) 재시도.
        if (err.code === 'RNT_DEVICE_RESPONSE_INVALID' && isBeforeDeadline(attemptDeadlineAt)) {
          if (!hasApprovedOnce && firstApprovalInvalidRetries < 2) {
            firstApprovalInvalidRetries += 1;
            continue;
          }
          if (hasApprovedOnce) {
            const nextStep = await tryAutoRecheckReissue();
            if (nextStep !== 'closed') {
              continue;
            }
          }
        }

        await flushDeferredNotExecutedProof();
        return { kind: 'error', code: err.code, message: getRentalErrorMessage(err) };
      }
      await flushDeferredNotExecutedProof();
      return { kind: 'error', message: getRentalErrorMessage(err) };
    }

    hasApprovedOnce = true;
    attemptDeadlineAt = approval.attemptDeadlineAt;

    if (approval.result === 'CONFIRMED') {
      lastNotExecutedProof = null;
      if (probe.sealedRecords) {
        await deliverDeviceEvidenceReliable({
          tenantId,
          bikeNo,
          kind: 'SEALED_RECORDS',
          blob: probe.sealedRecords,
        });
      }
      return {
        kind: 'confirmed',
        rentRequestId,
        rental: approval.rental,
      };
    }

    if (!approval.permit || !approval.sessionKey) {
      return {
        kind: 'pending',
        rentRequestId,
        message: '대여 허가 정보를 확인하고 있어요. 잠시 후 상태를 다시 확인해 주세요.',
      };
    }

    await saveRentalSessionKey({
      rentalId: rentRequestId,
      tenantId,
      bikeNo,
      sessionKey: approval.sessionKey,
    });

    // D-RNT-194 + F-RNT-01 A1: 200 PERMIT_ISSUED면 허가값을 단말에 먼저 전달(3초 제한)한 뒤 sealedRecords를 전달
    let delivery = null;
    try {
      delivery = await transport.deliverPermit(probe.candidate.candidateId, approval.permit, {
        timeoutMs: 3_000,
      });
    } catch {
      delivery = null;
    }

    if (probe.sealedRecords) {
      await deliverDeviceEvidenceReliable({
        tenantId,
        bikeNo,
        kind: 'SEALED_RECORDS',
        blob: probe.sealedRecords,
      });
    }

    if (delivery?.result === 'OK' && delivery.unlockResult) {
      lastNotExecutedProof = null;
      const evRes = await deliverDeviceEvidenceReliable({
        tenantId,
        bikeNo,
        kind: 'EVENT',
        blob: delivery.unlockResult,
      });
      const parsedEvent = parseSignedJsonPayload<ParsedDeviceEvent>(
        delivery.unlockResult.signedPayload,
      );
      if (parsedEvent?.content?.result === 'SENSOR_ERROR') {
        return {
          kind: 'pending',
          rentRequestId,
          message: '잠금 센서 오류가 감지됐어요. 자전거가 열렸는지 확인하고 필요 시 신고해 주세요.',
        };
      }
      if (evRes?.rentRequest?.status === 'CONFIRMED') {
        return {
          kind: 'confirmed',
          rentRequestId,
          rental: evRes.rentRequest.rental,
        };
      }
      return {
        kind: 'pending',
        rentRequestId,
        message: '잠금 해제를 확인하고 있어요. 잠시 후 이용 상태를 확인해 주세요.',
      };
    }

    // F-RNT-01 A1 + MoDuTa/backend#660:
    // NOT_EXECUTED 증명은 먼저 보내지 않고 보관한 채 자동 재확인(API-RNT-02)을 먼저 진행한다.
    // NO_RESPONSE / REJECTED / 3초 응답 미수신도 동일하게 자동 재확인을 진행한다.
    if (delivery?.result === 'NOT_EXECUTED' && delivery.notExecutedProof) {
      lastNotExecutedProof = delivery.notExecutedProof;
    }

    const nextStep = await tryAutoRecheckReissue();
    if (nextStep !== 'closed') {
      continue;
    }

    return {
      kind: 'pending',
      rentRequestId,
      message:
        delivery?.result === 'NOT_EXECUTED'
          ? '허가값 전달 시간이 지나 잠금이 열리지 않았어요. 대여 결과를 확인해 주세요.'
          : '잠금장치에서 응답을 확인하지 못했어요. 대여 결과를 확인해 주세요.',
    };
  }

  await flushDeferredNotExecutedProof();
  return {
    kind: 'pending',
    rentRequestId,
    message: '잠금 해제를 확인하고 있어요. 대여 결과 화면에서 상태를 확인해 주세요.',
  };
}

const pendingTempUnlockProofByRental = new Map<string, string>();

export type TempUnlockFlowOutcome =
  | { kind: 'unlocked'; message: string }
  | { kind: 'sensor-error'; message: string }
  | { kind: 'error'; code?: string; message: string };

/**
 * F-RNT-04 · 임시잠금 해제 (기본 세션 키 경로 + 예비 경로 API-RNT-07/08)
 */
export async function executeTempUnlockFlow(
  params: { tenantId: string; rentalId: string; bikeNo: string },
  transport: DeviceTransport = defaultDeviceTransport,
): Promise<TempUnlockFlowOutcome> {
  const storedKey = await loadRentalSessionKey(params.rentalId);
  let fallbackReason: TempUnlockFallbackReason = storedKey ? 'NO_SESSION' : 'KEY_LOST';

  // 1. 기본 경로: 앱이 보관한 세션 키로 API-SIM-15(TEMP_UNLOCK)
  if (storedKey) {
    // API-SIM-15: 직전 요청이 응답 없이 끝났으면 새 난수를 만들지 않고 같은 proof를 다시 보낸다.
    const existingProof = pendingTempUnlockProofByRental.get(params.rentalId);
    const proofValue =
      existingProof ??
      createSessionRequestProof({
        sessionKeyBase64: storedKey.sessionKey,
        requestType: 'TEMP_UNLOCK',
        rentalId: params.rentalId,
      })?.proof ??
      null;

    if (proofValue) {
      pendingTempUnlockProofByRental.set(params.rentalId, proofValue);
      let candidates: DeviceCandidate[];
      try {
        candidates = await transport.findCandidates(params.bikeNo);
      } catch (err) {
        return { kind: 'error', message: getRentalErrorMessage(err) };
      }

      let needFallback = false;
      for (const candidate of candidates) {
        let res;
        try {
          res = await transport.sendSessionRequest({
            candidateId: candidate.candidateId,
            requestType: 'TEMP_UNLOCK',
            rentalId: params.rentalId,
            proof: proofValue,
          });
        } catch (err) {
          // 응답 미수신 시 같은 proof를 유지해 재시도할 수 있게 한다.
          return { kind: 'error', message: getRentalErrorMessage(err) };
        }

        if (res.result === 'OK' && res.evidence) {
          pendingTempUnlockProofByRental.delete(params.rentalId);
          await deliverDeviceEvidenceReliable({
            tenantId: params.tenantId,
            bikeNo: params.bikeNo,
            kind: res.evidenceKind ?? 'EVENT',
            blob: res.evidence,
          });
          const parsed = parseSignedJsonPayload<ParsedDeviceEvent>(res.evidence.signedPayload);
          if (parsed?.content?.result === 'SENSOR_ERROR') {
            return {
              kind: 'sensor-error',
              message: '잠금 센서 오류가 감지됐어요. 잠금이 열리지 않았으면 해제 실패를 신고해 주세요.',
            };
          }
          return { kind: 'unlocked', message: '임시잠금이 해제됐어요.' };
        }

        if (res.result === 'NO_SESSION' || res.result === 'SESSION_EXPIRED') {
          pendingTempUnlockProofByRental.delete(params.rentalId);
          fallbackReason = 'NO_SESSION';
          needFallback = true;
          break;
        }
        if (res.result === 'REJECTED') {
          pendingTempUnlockProofByRental.delete(params.rentalId);
          fallbackReason = 'KEY_LOST';
          needFallback = true;
          break;
        }
      }

      if (!needFallback) {
        // NO_RESPONSE 등으로 응답을 못 받은 경우 같은 proof를 유지한다.
        return {
          kind: 'error',
          message: '근처 자전거 단말과 연결하지 못했어요. 자전거 가까이에서 다시 시도해 주세요.',
        };
      }
    } else {
      fallbackReason = 'KEY_LOST';
    }
  }

  // 2. 예비 경로: API-RNT-07 시도권 → API-SIM-13 → API-RNT-08 승인 → API-SIM-14 → API-RNT-04
  try {
    const ticket = await issueTempUnlockTicket(params.tenantId, params.rentalId, fallbackReason);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (!isBeforeDeadline(ticket.attemptDeadlineAt)) {
        return {
          kind: 'error',
          code: 'RNT_ATTEMPT_CLOSED',
          message: '임시잠금 해제 시도 시간이 지났어요. 다시 시도해 주세요.',
        };
      }

      const probe = await probeVerifiedCandidate({
        tenantId: params.tenantId,
        bikeNo: params.bikeNo,
        permitToken: ticket.permitToken,
        devicePublicKeys: ticket.devicePublicKeys,
        attemptDeadlineAt: ticket.attemptDeadlineAt,
        expectedRequestId: ticket.unlockRequestId,
        transport,
      });
      if (probe.kind !== 'verified') {
        return {
          kind: 'error',
          message: '자전거 단말 응답을 확인하지 못했어요. 자전거 가까이에서 다시 시도해 주세요.',
        };
      }

      let approval;
      try {
        approval = await approveTempUnlockRequest({
          tenantId: params.tenantId,
          unlockRequestId: ticket.unlockRequestId,
          deviceResponse: probe.deviceResponse,
          sealedRecords: probe.sealedRecords,
        });
      } catch (err) {
        if (probe.sealedRecords) {
          await deliverDeviceEvidenceReliable({
            tenantId: params.tenantId,
            bikeNo: params.bikeNo,
            kind: 'SEALED_RECORDS',
            blob: probe.sealedRecords,
          });
        }
        // 6.1 RNT_DEVICE_RESPONSE_INVALID: 마감 전이면 같은 허가 토큰으로 단말 응답을 다시 받아 재시도
        if (
          isApiError(err) &&
          err.code === 'RNT_DEVICE_RESPONSE_INVALID' &&
          attempt === 0 &&
          isBeforeDeadline(ticket.attemptDeadlineAt)
        ) {
          continue;
        }
        throw err;
      }

      await saveRentalSessionKey({
        rentalId: params.rentalId,
        tenantId: params.tenantId,
        bikeNo: params.bikeNo,
        sessionKey: approval.sessionKey,
      });

      // D-RNT-194: 200 승인 성공 시 허가값을 단말에 먼저 전달한 뒤 sealedRecords를 API-RNT-04로 전달
      let delivery;
      try {
        delivery = await transport.deliverPermit(probe.candidate.candidateId, approval.permit);
      } finally {
        if (probe.sealedRecords) {
          await deliverDeviceEvidenceReliable({
            tenantId: params.tenantId,
            bikeNo: params.bikeNo,
            kind: 'SEALED_RECORDS',
            blob: probe.sealedRecords,
          });
        }
      }

      if (delivery.result === 'OK' && delivery.unlockResult) {
        await deliverDeviceEvidenceReliable({
          tenantId: params.tenantId,
          bikeNo: params.bikeNo,
          kind: 'EVENT',
          blob: delivery.unlockResult,
        });
        const parsed = parseSignedJsonPayload<ParsedDeviceEvent>(delivery.unlockResult.signedPayload);
        if (parsed?.content?.result === 'SENSOR_ERROR') {
          return {
            kind: 'sensor-error',
            message: '잠금 센서 오류가 감지됐어요. 잠금이 열리지 않았으면 해제 실패를 신고해 주세요.',
          };
        }
        return { kind: 'unlocked', message: '임시잠금이 해제됐어요.' };
      }

      if (delivery.result === 'NOT_EXECUTED' && delivery.notExecutedProof) {
        await deliverDeviceEvidenceReliable({
          tenantId: params.tenantId,
          bikeNo: params.bikeNo,
          kind: 'NOT_EXECUTED_PROOF',
          blob: delivery.notExecutedProof,
        });
        return {
          kind: 'error',
          message: '전달 시간이 지나 잠금이 열리지 않았어요. 다시 시도해 주세요.',
        };
      }

      return {
        kind: 'error',
        message: '잠금이 열리지 않았어요. 다시 시도하거나 잠금 해제 실패를 신고해 주세요.',
      };
    }

    return {
      kind: 'error',
      message: '자전거 응답을 확인하지 못했어요. 다시 시도해 주세요.',
    };
  } catch (err) {
    return {
      kind: 'error',
      code: isApiError(err) ? err.code : undefined,
      message: getRentalErrorMessage(err),
    };
  }
}

export type AuxiliaryReturnCheckOutcome =
  | { kind: 'returned'; rental: DeviceEvidenceRentalSnapshot | null }
  | { kind: 'lock-incomplete'; message: string }
  | { kind: 'return-denied'; reason: ReturnDenyReason; message: string }
  | { kind: 'no-evidence'; message: string };

/**
 * F-RNT-03 A2 / E5 · 보조 반납 확인
 * 세션 키로 단말의 마지막 LOCK_RESULT를 받아 API-RNT-04로 전달한다.
 * 반납이 확인되지 않았거나 단말 응답·서버 전달에 실패한 경우 아직 반납되지 않았음을 명확히 안내한다.
 */
export async function executeAuxiliaryReturnCheck(
  params: { tenantId: string; rentalId: string; bikeNo: string },
  transport: DeviceTransport = defaultDeviceTransport,
): Promise<AuxiliaryReturnCheckOutcome> {
  const NOT_CONFIRMED_MESSAGE =
    '아직 반납이 확인되지 않았어요. 뒷바퀴 잠금 레버를 끝까지 내렸는지 확인하거나 "반납 확인이 안 돼요"로 신고해 주세요.';

  const storedKey = await loadRentalSessionKey(params.rentalId);
  if (!storedKey) {
    return {
      kind: 'no-evidence',
      message: NOT_CONFIRMED_MESSAGE,
    };
  }

  const proofResult = createSessionRequestProof({
    sessionKeyBase64: storedKey.sessionKey,
    requestType: 'LOCK_RESULT',
    rentalId: params.rentalId,
  });
  if (!proofResult) {
    return { kind: 'no-evidence', message: NOT_CONFIRMED_MESSAGE };
  }

  try {
    const candidates = await transport.findCandidates(params.bikeNo);
    for (const candidate of candidates) {
      const res = await transport.sendSessionRequest({
        candidateId: candidate.candidateId,
        requestType: 'LOCK_RESULT',
        rentalId: params.rentalId,
        proof: proofResult.proof,
      });
      if (res.result === 'OK' && res.evidence) {
        const evRes = await deliverDeviceEvidenceReliable({
          tenantId: params.tenantId,
          bikeNo: params.bikeNo,
          kind: res.evidenceKind ?? 'EVENT',
          blob: res.evidence,
        });
        if (!evRes) {
          return {
            kind: 'no-evidence',
            message:
              '네트워크 연결이 원활하지 않아 잠금 기록을 보관했어요. 아직 반납이 확인되지 않았으니 잠시 후 다시 확인하거나 신고해 주세요.',
          };
        }
        if (evRes.isLockIncomplete) {
          return {
            kind: 'lock-incomplete',
            message: '잠금이 완료되지 않았어요. 뒷바퀴 잠금 레버를 끝까지 내려 주세요.',
          };
        }
        if (evRes.returnDenyReason) {
          return {
            kind: 'return-denied',
            reason: evRes.returnDenyReason,
            message:
              RETURN_DENY_REASON_MESSAGES[evRes.returnDenyReason] ??
              '이 위치에서는 반납할 수 없어요. 등록된 대여소 안에서 다시 확인해 주세요.',
          };
        }
        if (evRes.rental?.status === 'ENDED') {
          await clearRentalSessionKey(params.rentalId);
          return { kind: 'returned', rental: evRes.rental };
        }
        return {
          kind: 'no-evidence',
          message: NOT_CONFIRMED_MESSAGE,
        };
      }
    }
  } catch {
    // Fall through to not-confirmed guidance.
  }

  return { kind: 'no-evidence', message: NOT_CONFIRMED_MESSAGE };
}
