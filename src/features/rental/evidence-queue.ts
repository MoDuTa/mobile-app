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
 * - 모든 스토리지 읽기/쓰기를 직렬화해 재전송 중 신규 적재된 증거가 덮어쓰이지 않도록 보호한다.
 * - `clearEvidenceQueue()` 시 세대 번호를 올려 로그아웃 중 진행 중이던 flush가 큐를 되살리지 못하게 한다.
 * - `ACCEPTED` / `DISCARDED` 응답을 받은 증거는 즉시 삭제, `DEFERRED`는 1분(안) 뒤 재전송 대상으로 유지한다.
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

let queueOpChain: Promise<unknown> = Promise.resolve();
let queueGeneration = 0;

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = queueOpChain.then(fn, fn);
  queueOpChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function readQueueRaw(): Promise<QueuedDeviceEvidence[]> {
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

async function writeQueueRaw(items: QueuedDeviceEvidence[]): Promise<void> {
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

export async function loadEvidenceQueue(): Promise<QueuedDeviceEvidence[]> {
  return runSerialized(readQueueRaw);
}

export async function getNextEvidenceRetryDelayMs(): Promise<number | null> {
  const queue = await loadEvidenceQueue();
  if (queue.length === 0) return null;
  const earliest = queue.reduce((min, item) => Math.min(min, item.nextRetryAt), queue[0].nextRetryAt);
  return Math.max(1_000, earliest - Date.now());
}

export async function enqueueDeviceEvidence(params: {
  tenantId: string;
  bikeNo: string;
  kind: DeviceEvidenceKind;
  blob: SignedPayloadBlob;
  retryDelayMs?: number;
}): Promise<QueuedDeviceEvidence> {
  return runSerialized(async () => {
    const existing = await readQueueRaw();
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
    await writeQueueRaw([...existing, entry]);
    return entry;
  });
}

export async function clearEvidenceQueue(): Promise<void> {
  queueGeneration += 1;
  await runSerialized(async () => {
    try {
      await AsyncStorage.removeItem(QUEUE_STORAGE_KEY);
    } catch {
      // Ignore cleanup errors.
    }
  });
}

export async function flushEvidenceQueue(
  sender: (params: {
    tenantId: string;
    bikeNo: string;
    evidences: DeviceEvidenceItem[];
  }) => Promise<SubmitDeviceEvidencesResponse>,
  options?: { force?: boolean },
): Promise<void> {
  const startGen = queueGeneration;
  const snapshot = await runSerialized(readQueueRaw);
  if (snapshot.length === 0) return;

  const now = Date.now();
  const dueByBike = new Map<string, QueuedDeviceEvidence[]>();
  for (const item of snapshot) {
    if (!options?.force && item.nextRetryAt > now) continue;
    const key = `${item.tenantId}|${item.bikeNo}`;
    const list = dueByBike.get(key) ?? [];
    list.push(item);
    dueByBike.set(key, list);
  }

  if (dueByBike.size === 0) return;

  const removeRefs = new Set<string>();
  const deferredNextRetry = new Map<string, number>();

  for (const group of dueByBike.values()) {
    for (let i = 0; i < group.length; i += MAX_BATCH_SIZE) {
      if (queueGeneration !== startGen) return;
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
            removeRefs.add(outcome.clientRef);
          } else if (outcome.result === 'DEFERRED') {
            deferredNextRetry.set(outcome.clientRef, Date.now() + DEFERRED_RETRY_DELAY_MS);
          }
        }
      } catch {
        // Keep items in queue for next retry when network/server recovers.
      }
    }
  }

  if (removeRefs.size === 0 && deferredNextRetry.size === 0) return;

  await runSerialized(async () => {
    // 로그아웃 등으로 큐가 비워졌으면 이전 flush 결과를 되돌려 쓰지 않는다.
    if (queueGeneration !== startGen) return;
    const latest = await readQueueRaw();
    const merged: QueuedDeviceEvidence[] = [];
    for (const item of latest) {
      if (removeRefs.has(item.clientRef)) continue;
      const retryAt = deferredNextRetry.get(item.clientRef);
      merged.push(retryAt !== undefined ? { ...item, nextRetryAt: retryAt } : item);
    }
    await writeQueueRaw(merged);
  });
}
