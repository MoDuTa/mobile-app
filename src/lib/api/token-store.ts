import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type SessionType =
  | 'NORMAL'
  | 'FIRST_CHANGE_RESTRICTED'
  | 'READY_CHECK_PENDING'
  | 'PROCESSING_RESTRICTED';

export type RoleCode =
  | 'CITIZEN'
  | 'ROOT'
  | 'CENTRAL_MASTER'
  | 'CENTRAL_GENERAL'
  | 'TENANT_MASTER'
  | 'TENANT_GENERAL'
  | 'DRIVER'
  | 'BILLING_OPERATOR'
  | 'ACCOUNT_OPERATOR';

export type StoredAuthSession = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  sessionAbsoluteExpiresAt: string;
  sessionType: SessionType;
  roleCode: RoleCode;
  tenantId: string | null;
  isChangeRequired: boolean;
  isReadyPending: boolean;
  isAutoLogin: boolean;
  /** Initial login timestamp (ms). Token refresh does NOT extend this (10-min recent-login rule). */
  loggedInAt: number;
};

const STORAGE_KEY = 'moduta_citizen_auth_session_v1';

type SessionListener = (session: StoredAuthSession | null) => void;

let memorySession: StoredAuthSession | null = null;
let hydrated = false;
const listeners = new Set<SessionListener>();

function notify(session: StoredAuthSession | null) {
  for (const listener of listeners) {
    listener(session);
  }
}

export function subscribeAuthSession(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function readPersistedRaw(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return await AsyncStorage.getItem(STORAGE_KEY);
    }
    return await SecureStore.getItemAsync(STORAGE_KEY);
  } catch {
    return null;
  }
}

async function writePersistedRaw(raw: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(STORAGE_KEY, raw);
      return;
    }
    await SecureStore.setItemAsync(STORAGE_KEY, raw);
  } catch {
    // Keep in-memory session active even if secure storage write fails.
  }
}

async function deletePersistedRaw(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(STORAGE_KEY);
      return;
    }
    await SecureStore.deleteItemAsync(STORAGE_KEY);
  } catch {
    // Ignore storage cleanup error.
  }
}

function isValidStoredSession(value: unknown): value is StoredAuthSession {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<StoredAuthSession>;
  return (
    typeof candidate.accessToken === 'string' &&
    typeof candidate.refreshToken === 'string' &&
    typeof candidate.accessExpiresAt === 'string' &&
    typeof candidate.sessionAbsoluteExpiresAt === 'string' &&
    typeof candidate.sessionType === 'string' &&
    typeof candidate.roleCode === 'string' &&
    typeof candidate.loggedInAt === 'number'
  );
}

export function isIsoExpired(isoString: string, skewMs = 0): boolean {
  const parsed = Date.parse(isoString);
  if (Number.isNaN(parsed)) return true;
  return Date.now() + skewMs >= parsed;
}

export function getMemoryAuthSession(): StoredAuthSession | null {
  return memorySession;
}

export async function loadAuthSession(): Promise<StoredAuthSession | null> {
  if (hydrated) return memorySession;
  hydrated = true;

  const raw = await readPersistedRaw();
  if (!raw) {
    memorySession = null;
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidStoredSession(parsed) || isIsoExpired(parsed.sessionAbsoluteExpiresAt)) {
      await deletePersistedRaw();
      memorySession = null;
      return null;
    }
    memorySession = parsed;
    return parsed;
  } catch {
    await deletePersistedRaw();
    memorySession = null;
    return null;
  }
}

export async function saveAuthSession(session: StoredAuthSession): Promise<void> {
  hydrated = true;
  memorySession = session;
  if (session.isAutoLogin) {
    await writePersistedRaw(JSON.stringify(session));
  } else {
    await deletePersistedRaw();
  }
  notify(session);
}

export async function clearAuthSession(): Promise<void> {
  hydrated = true;
  memorySession = null;
  await deletePersistedRaw();
  notify(null);
}

export async function updateAuthSessionType(sessionType: SessionType): Promise<void> {
  const current = memorySession ?? (await loadAuthSession());
  if (!current || current.sessionType === sessionType) return;
  const updated: StoredAuthSession = { ...current, sessionType };
  await saveAuthSession(updated);
}
