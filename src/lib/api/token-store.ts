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
/** Monotonically increasing login/logout generation to prevent stale in-flight races. */
let authGeneration = 0;
const listeners = new Set<SessionListener>();

function notify(session: StoredAuthSession | null) {
  for (const listener of listeners) {
    listener(session);
  }
}

export function getAuthGeneration(): number {
  return authGeneration;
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

/** Saves a brand-new login session and advances the auth generation. */
export async function saveAuthSession(session: StoredAuthSession): Promise<void> {
  hydrated = true;
  authGeneration += 1;
  memorySession = session;
  if (session.isAutoLogin) {
    await writePersistedRaw(JSON.stringify(session));
  } else {
    await deletePersistedRaw();
  }
  notify(session);
}

/**
 * Replaces tokens within the SAME login generation (e.g. token refresh).
 * Returns false and ignores the write if logout or a new login occurred in the meantime.
 */
export async function replaceAuthSessionIfGeneration(
  expectedGeneration: number,
  session: StoredAuthSession,
): Promise<boolean> {
  if (authGeneration !== expectedGeneration || !memorySession) {
    return false;
  }
  hydrated = true;
  memorySession = session;
  if (session.isAutoLogin) {
    await writePersistedRaw(JSON.stringify(session));
  } else {
    await deletePersistedRaw();
  }
  notify(session);
  return true;
}

/** Clears the current session and advances the auth generation. */
export async function clearAuthSession(): Promise<void> {
  hydrated = true;
  authGeneration += 1;
  memorySession = null;
  await deletePersistedRaw();
  notify(null);
}

/**
 * Clears the session ONLY if the auth generation has not changed since the request started,
 * preventing a late refresh/401 failure from wiping a newly logged-in session.
 */
export async function clearAuthSessionIfGeneration(expectedGeneration: number): Promise<boolean> {
  if (authGeneration !== expectedGeneration) {
    return false;
  }
  await clearAuthSession();
  return true;
}

export async function updateAuthSessionType(sessionType: SessionType): Promise<void> {
  const gen = authGeneration;
  const current = memorySession ?? (await loadAuthSession());
  if (!current || current.sessionType === sessionType) return;
  const updated: StoredAuthSession = { ...current, sessionType };
  await replaceAuthSessionIfGeneration(gen, updated);
}
