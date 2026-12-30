import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const RECEIPT_STORAGE_KEY = 'moduta_citizen_withdrawal_receipt_v1';

export type StoredWithdrawalReceipt = {
  receipt: string;
  expiresAt: string;
  issuedAt: number;
  userId?: string;
  /** Marked true right before calling API-ACC-26 so future visits check API-ACC-15 first. */
  submitted?: boolean;
};

async function readRaw(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return await AsyncStorage.getItem(RECEIPT_STORAGE_KEY);
    }
    return await SecureStore.getItemAsync(RECEIPT_STORAGE_KEY);
  } catch {
    return null;
  }
}

async function writeRaw(value: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(RECEIPT_STORAGE_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(RECEIPT_STORAGE_KEY, value);
}

async function deleteRaw(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(RECEIPT_STORAGE_KEY);
      return;
    }
    await SecureStore.deleteItemAsync(RECEIPT_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup errors.
  }
}

/**
 * Loads the pre-issued withdrawal receipt (API-ACC-76) stored on device.
 * Per API-ACC-76/15: never place this receipt in URLs or logs.
 */
export async function loadWithdrawalReceipt(): Promise<StoredWithdrawalReceipt | null> {
  const raw = await readRaw();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredWithdrawalReceipt>;
    if (
      typeof parsed.receipt === 'string' &&
      parsed.receipt.length > 0 &&
      typeof parsed.expiresAt === 'string'
    ) {
      return {
        receipt: parsed.receipt,
        expiresAt: parsed.expiresAt,
        issuedAt: typeof parsed.issuedAt === 'number' ? parsed.issuedAt : Date.now(),
        userId: typeof parsed.userId === 'string' ? parsed.userId : undefined,
        submitted: Boolean(parsed.submitted),
      };
    }
  } catch {
    // Corrupted record
  }
  await deleteRaw();
  return null;
}

/**
 * Saves the pre-issued withdrawal receipt on device.
 * Throws if storage fails so submission is blocked per API-ACC-76.
 */
export async function saveWithdrawalReceipt(
  receipt: string,
  expiresAt: string,
  userId?: string,
): Promise<StoredWithdrawalReceipt> {
  const entry: StoredWithdrawalReceipt = {
    receipt,
    expiresAt,
    issuedAt: Date.now(),
    submitted: false,
    ...(userId ? { userId } : {}),
  };
  await writeRaw(JSON.stringify(entry));
  return entry;
}

export async function markWithdrawalReceiptSubmitted(): Promise<void> {
  const current = await loadWithdrawalReceipt();
  if (!current) {
    throw new Error('탈퇴 확인 증표를 기기에서 찾지 못했어요. 다시 시도해 주세요.');
  }
  if (current.submitted) return;
  await writeRaw(JSON.stringify({ ...current, submitted: true }));
}

export async function clearWithdrawalReceipt(): Promise<void> {
  await deleteRaw();
}
