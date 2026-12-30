import AsyncStorage from '@react-native-async-storage/async-storage';
import { createUuid } from '@/lib/api/config';
import type {
  DeviceEvidenceItem,
  DeviceEvidenceKind,
  SignedPayloadBlob,
  SubmitDeviceEvidencesResponse,
} from './types';

/**
 * S2 단말 증거 전달(API-RNT-04) 오프라인·DEFERRED 재전송 큐
 * - `ACCEPTED` / `DISCARDED` 응답을 받은 증거는 즉시 삭제
 * - `DEFERRED` 응답은 1분(안) 뒤 재전송 대상으로 유지
 * - 네트워크·5xx 실패 시 큐에 유지해 다음 연결 시 재전송
 */

export type QueuedDeviceEvidence = {
  clientRef: string;
  tenantId: string;
  bikeNo: string;
  kind: DeviceEvidenceKind;
  signedPayload: string;
  signature: string;
  nextRetryAt: number;
};

const QUEUE_STORAGE_KEY = 'moduta_rental_evidence_queue_v1';
const DEFERRED_RETRY_DELAY_MS = 60_000;
const MAX_BATCH_SIZE = 50;

export async function loadEvidenceQueue(): Promise<QueuedDeviceEvidence[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedDeviceEvidence =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as QueuedDeviceEvidence).clientRef === 'string' &&
            typeof (item as QueuedDeviceEvidence).tenantId === 'string' &&
            typeof (item as QueuedDeviceEvidence).bikeNo === 'string' &&
            typeof (item as QueuedDeviceEvidence).kind === 'string' &&
            typeof (item as QueuedDeviceEvidence).signedPayload === 'string' &&
            typeof (item as QueuedDeviceEvidence).signature === 'string',
        ),
    );
  } catch {
    return [];
  }
}

async function saveEvidenceQueue(items: QueuedDeviceEvidence[]): Promise<void> {
  try {
    if (items.length === 0) {
      await AsyncStorage.removeItem(QUEUE_STORAGE_KEY);
      return;
    }
    await AsyncStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore best-effort storage write errors.
  }
}

export async function enqueueDeviceEvidence(params: {
  tenantId: string;
  bikeNo: string;
  kind: DeviceEvidenceKind;
  blob: SignedPayloadBlob;
  retryDelayMs?: number;
}): Promise<QueuedDeviceEvidence> {
  const existing = await loadEvidenceQueue();
  const duplicate = existing.find(
    (item) =>
      item.tenantId === params.tenantId &&
      item.bikeNo === params.bikeNo &&
      item.kind === params.kind &&
      item.signedPayload === params.blob.signedPayload &&
      item.signature === params.blob.signature,
  );
  if (duplicate) {
    return duplicate;
  }

  const entry: QueuedDeviceEvidence = {
    clientRef: `ev-${createUuid().slice(0, 32)}`,
    tenantId: params.tenantId,
    bikeNo: params.bikeNo,
    kind: params.kind,
    signedPayload: params.blob.signedPayload,
    signature: params.blob.signature,
    nextRetryAt: Date.now() + (params.retryDelayMs ?? 0),
  };
  await saveEvidenceQueue([...existing, entry]);
  return entry;
}

export async function clearEvidenceQueue(): Promise<void> {
  try {
    await AsyncStorage.removeItem(QUEUE_STORAGE_KEY);
  } catch {
    // Ignore cleanup errors.
  }
}

export async function flushEvidenceQueue(
  sender: (params: {
    tenantId: string;
    bikeNo: string;
    evidences: DeviceEvidenceItem[];
  }) => Promise<SubmitDeviceEvidencesResponse>,
  options?: { force?: boolean },
): Promise<void> {
  const queue = await loadEvidenceQueue();
  if (queue.length === 0) return;

  const now = Date.now();
  const remaining = new Map<string, QueuedDeviceEvidence>(
    queue.map((item) => [item.clientRef, item]),
  );

  // Group due items by tenantId + bikeNo
  const dueByBike = new Map<string, QueuedDeviceEvidence[]>();
  for (const item of queue) {
    if (!options?.force && item.nextRetryAt > now) continue;
    const key = `${item.tenantId}|${item.bikeNo}`;
    const list = dueByBike.get(key) ?? [];
    list.push(item);
    dueByBike.set(key, list);
  }

  for (const group of dueByBike.values()) {
    for (let i = 0; i < group.length; i += MAX_BATCH_SIZE) {
      const batch = group.slice(i, i + MAX_BATCH_SIZE);
      const { tenantId, bikeNo } = batch[0];
      try {
        const res = await sender({
          tenantId,
          bikeNo,
          evidences: batch.map((item) => ({
            clientRef: item.clientRef,
            kind: item.kind,
            signedPayload: item.signedPayload,
            signature: item.signature,
          })),
        });
        for (const outcome of res.results) {
          if (outcome.result === 'ACCEPTED' || outcome.result === 'DISCARDED') {
            remaining.delete(outcome.clientRef);
          } else if (outcome.result === 'DEFERRED') {
            const current = remaining.get(outcome.clientRef);
            if (current) {
              remaining.set(outcome.clientRef, {
                ...current,
                nextRetryAt: Date.now() + DEFERRED_RETRY_DELAY_MS,
              });
            }
          }
        }
      } catch {
        // Keep items in queue for the next retry when network/server recovers.
      }
    }
  }

  await saveEvidenceQueue(Array.from(remaining.values()));
}
