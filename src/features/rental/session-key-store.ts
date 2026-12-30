import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type StoredRentalSessionKey = {
  rentalId: string;
  tenantId: string;
  bikeNo: string;
  sessionKey: string;
  savedAt: number;
};

const STORAGE_KEY = 'moduta_rental_session_key_v1';

let memoryRecord: StoredRentalSessionKey | null = null;

async function writeRaw(raw: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(STORAGE_KEY, raw);
    return;
  }
  await SecureStore.setItemAsync(STORAGE_KEY, raw, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

async function readRaw(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(STORAGE_KEY);
  }
  return SecureStore.getItemAsync(STORAGE_KEY);
}

async function deleteRaw(): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(STORAGE_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(STORAGE_KEY);
}

export async function saveRentalSessionKey(record: Omit<StoredRentalSessionKey, 'savedAt'>): Promise<void> {
  const full: StoredRentalSessionKey = { ...record, savedAt: Date.now() };
  memoryRecord = full;
  try {
    await writeRaw(JSON.stringify(full));
  } catch {
    // Keep memory copy even if persistent write fails.
  }
}

export async function loadRentalSessionKey(rentalId: string): Promise<StoredRentalSessionKey | null> {
  if (memoryRecord && memoryRecord.rentalId === rentalId) {
    return memoryRecord;
  }
  try {
    const raw = await readRaw();
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const item = parsed as Partial<StoredRentalSessionKey>;
    if (
      typeof item.rentalId === 'string' &&
      typeof item.tenantId === 'string' &&
      typeof item.bikeNo === 'string' &&
      typeof item.sessionKey === 'string' &&
      item.sessionKey.trim().length > 0
    ) {
      const valid: StoredRentalSessionKey = {
        rentalId: item.rentalId,
        tenantId: item.tenantId,
        bikeNo: item.bikeNo,
        sessionKey: item.sessionKey,
        savedAt: typeof item.savedAt === 'number' ? item.savedAt : Date.now(),
      };
      memoryRecord = valid;
      return valid.rentalId === rentalId ? valid : null;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearRentalSessionKey(rentalId?: string): Promise<void> {
  if (rentalId && memoryRecord && memoryRecord.rentalId !== rentalId) {
    return;
  }
  memoryRecord = null;
  try {
    await deleteRaw();
  } catch {
    // Ignore storage cleanup errors.
  }
}
