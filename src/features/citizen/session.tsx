import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type Context as ReactContext, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { getMyAccount } from '@/features/account/api';
import { performCitizenApiLogout, type CitizenApiLogoutOutcome } from '@/features/account/session-adapter';
import type { MyAccountResponse } from '@/features/account/types';
import {
  clearCachedActiveSlot,
  fetchCurrentRentalState,
  flushPendingDeviceEvidences,
} from '@/features/rental/api';
import { clearEvidenceQueue, getNextEvidenceRetryDelayMs } from '@/features/rental/evidence-queue';
import { clearRentalSessionKey } from '@/features/rental/session-key-store';
import type { CurrentRentalState } from '@/features/rental/types';
import { isApiConfigured } from '@/lib/api/config';
import { isApiError } from '@/lib/api/errors';
import { getAuthGeneration, getMemoryAuthSession, loadAuthSession, subscribeAuthSession, type SessionType } from '@/lib/api/token-store';
import { productFor, type Product } from './city-passes';
import { bikeTenant, isDemoBike } from './data';
import { demoOveragePolicy, overageFee, payEnabled, paymentTenant, payTermsVersion, type ConfirmedCard, type Debt, type PayCard, type Payment } from './pay-model';

export type Screen = 'search' | 'station' | 'policy' | 'login' | 'signup' | 'first-login' | 'find-id' | 'reset-password' | 'change-password' | 'terms' | 'catalog' | 'product' | 'checkout' | 'payment' |
  'passes-owned' | 'scan' | 'rental' | 'unlock' | 'ride' | 'return-guide' | 'result' | 'report' | 'records' | 'mileage' | 'arrears' | 'account' | 'migration-status' | 'pay' | 'card-register';

export function open(screen: Screen, id?: string, bike?: string) {
  router.push({ pathname: '/citizen/[screen]', params: { screen, ...(id ? { id } : {}), ...(bike ? { bike } : {}) } });
}

export function resumeRental(bike: string) {
  router.dismissTo({ pathname: '/citizen/[screen]', params: { screen: 'rental', id: bike } });
}

type Pass = { id: string; productId: Product['id']; created: number; firstUse?: number; refunded?: boolean };
type Unlock = {
  bike: string; until: number; outcome: 'success' | 'failure' | 'timeout'; mode: 'rental' | 'resume'; passId: string;
  billing?: ConfirmedCard;
};
type Ride = { id: string; bike: string; started: number; minutes: number; temp: boolean; billing?: ConfirmedCard; policy?: typeof demoOveragePolicy };
type Trip = Ride & { ended: number; station: string; points: number; fee: number; chargeId?: string };
export type DemoReport = {
  id: string;
  label: string;
  relatedKey?: string;
  bike?: string;
  stationId?: string;
  content?: string;
  createdAt?: number;
  status?: 'RECEIVED' | 'IN_PROGRESS' | 'CLOSED';
  reply?: string;
  repliedAt?: number;
};
export const demoStartingMileage = 300_000;

export type AuthProvider = 'phone' | 'kakao' | 'naver' | 'demo';

export type MemberProfile = {
  id: string;
  loginId?: string;
  name: string;
  phone: string;
  provider: AuthProvider;
  linkedProviders: ('kakao' | 'naver')[];
  appNotificationEnabled: boolean;
  createdAt: number;
};

export type RegisteredAccount = {
  id: string;
  loginId: string;
  phone: string;
  password: string;
  name: string;
  appNotificationEnabled: boolean;
  createdAt: number;
};

export const demoProfile: MemberProfile = {
  id: 'demo-admin',
  loginId: 'admin',
  name: '모두타 시민',
  phone: '010-0000-0000',
  provider: 'demo',
  linkedProviders: [],
  appNotificationEnabled: true,
  createdAt: 0,
};

export type MemberWorkspace = {
  startingMileage: number;
  balance: number;
  cards: PayCard[];
  defaultCardId?: string;
  debts: Debt[];
  passes: Pass[];
  payments: Payment[];
  unlock: Unlock | null;
  ride: Ride | null;
  trips: Trip[];
  reports: DemoReport[];
};

export function emptyWorkspace(): MemberWorkspace {
  return {
    startingMileage: demoStartingMileage,
    balance: demoStartingMileage,
    cards: [],
    defaultCardId: undefined,
    debts: [],
    passes: [],
    payments: [],
    unlock: null,
    ride: null,
    trips: [],
    reports: [],
  };
}

export type Demo = MemberWorkspace & {
  mapStationId: string;
  mapFocusRequest?: { stationId: string; seq: number };
  authMode: 'api' | 'demo';
  sessionType?: SessionType;
  myAccount?: MyAccountResponse;
  /** Tracks which member's workspace is already loaded in the current session so failed profile refreshes don't resurrect old saved state. */
  loadedMemberId?: string;
  profileUnavailable?: boolean;
  logoutNotice?: string;
  member: boolean; consent: boolean; rememberMe: boolean;
  profile?: MemberProfile;
  registeredAccounts: RegisteredAccount[];
  socialAccounts: Partial<Record<'kakao' | 'naver', MemberProfile>>;
  memberData: Record<string, MemberWorkspace>;
};
const initial: Demo = {
  ...emptyWorkspace(),
  mapStationId: 'seoul-gwanghwamun', authMode: 'demo', member: false, consent: false, rememberMe: false,
  profile: undefined, registeredAccounts: [], socialAccounts: {}, memberData: {},
};
const key = 'moduta-citizen-demo-v1';
export type Session = {
  state: Demo;
  ready: boolean;
  remoteRental: CurrentRentalState | null;
  change: (action: (value: Demo) => Demo) => void;
  refreshMyAccount: () => Promise<boolean>;
  refreshRemoteRental: () => Promise<CurrentRentalState | null>;
  signOutApi: () => Promise<CitizenApiLogoutOutcome>;
};
const citizenContextHost = globalThis as typeof globalThis & { __modutaCitizenContext?: ReactContext<Session | null> };
const Context = (citizenContextHost.__modutaCitizenContext ??= createContext<Session | null>(null));

function extractWorkspace(state: Demo): MemberWorkspace {
  return {
    startingMileage: state.startingMileage,
    balance: state.balance,
    cards: state.cards,
    defaultCardId: state.defaultCardId,
    debts: state.debts,
    passes: state.passes,
    payments: state.payments,
    unlock: state.unlock,
    ride: state.ride,
    trips: state.trips,
    reports: state.reports,
  };
}

function applyWorkspace(state: Demo, workspace: MemberWorkspace): Demo {
  return {
    ...state,
    startingMileage: workspace.startingMileage,
    balance: workspace.balance,
    cards: workspace.cards,
    defaultCardId: workspace.defaultCardId,
    debts: workspace.debts,
    passes: workspace.passes,
    payments: workspace.payments,
    unlock: workspace.unlock,
    ride: workspace.ride,
    trips: workspace.trips,
    reports: workspace.reports,
  };
}

function normalizeWorkspace(raw: Partial<MemberWorkspace> | undefined, legacyArrears?: number): MemberWorkspace {
  const base = emptyWorkspace();
  if (!raw && !legacyArrears) return base;
  const debts = raw?.debts ?? (legacyArrears ? [{ id: 'legacy-arrears', tenant: bikeTenant, amount: legacyArrears }] : []);
  const previousStartingMileage = raw?.startingMileage ?? 300;
  const balance = (raw?.balance ?? previousStartingMileage) + (demoStartingMileage - previousStartingMileage);
  const passes = Array.isArray(raw?.passes) ? raw.passes : [];
  return {
    startingMileage: demoStartingMileage,
    balance,
    cards: Array.isArray(raw?.cards) ? raw.cards : [],
    defaultCardId: raw?.defaultCardId,
    debts,
    passes,
    payments: (Array.isArray(raw?.payments) ? raw.payments : []).map((payment) => normalizePayment(payment, debts, passes)),
    unlock: raw?.unlock ?? null,
    ride: raw?.ride ?? null,
    trips: Array.isArray(raw?.trips) ? raw.trips : [],
    reports: Array.isArray(raw?.reports) ? raw.reports : [],
  };
}

function hasWorkspaceActivity(raw: Partial<MemberWorkspace> | undefined, legacyArrears?: number): boolean {
  if (!raw && !legacyArrears) return false;
  return Boolean(
    legacyArrears
    || raw?.cards?.length
    || raw?.debts?.length
    || raw?.passes?.length
    || raw?.payments?.length
    || raw?.unlock
    || raw?.ride
    || raw?.trips?.length
    || raw?.reports?.length
    || (typeof raw?.balance === 'number' && raw.balance !== (raw.startingMileage ?? demoStartingMileage))
  );
}

function mergeById<T extends { id: string }>(primary: readonly T[], secondary: readonly T[]): T[] {
  const seen = new Set(primary.map((item) => item.id));
  return [...primary, ...secondary.filter((item) => !seen.has(item.id))];
}

function mergeWorkspaceActivity(active: MemberWorkspace, saved: MemberWorkspace): MemberWorkspace {
  return {
    startingMileage: active.startingMileage,
    balance: active.balance !== active.startingMileage ? active.balance : saved.balance,
    cards: mergeById(active.cards, saved.cards),
    defaultCardId: active.defaultCardId ?? saved.defaultCardId,
    debts: mergeById(active.debts, saved.debts),
    passes: mergeById(active.passes, saved.passes),
    payments: mergeById(active.payments, saved.payments),
    unlock: active.unlock ?? saved.unlock,
    ride: active.ride ?? saved.ride,
    trips: mergeById(active.trips, saved.trips),
    reports: mergeById(active.reports, saved.reports),
  };
}

function snapshotActiveMemberData(state: Demo): Record<string, MemberWorkspace> {
  if (!state.member) return state.memberData;
  const memberId = state.profile?.id ?? state.loadedMemberId ?? demoProfile.id;
  return { ...state.memberData, [memberId]: extractWorkspace(state) };
}

export function profileFromMyAccount(account: MyAccountResponse): MemberProfile {
  const linkedProviders: ('kakao' | 'naver')[] = [];
  if (account.loginMethods.isKakaoLinked) linkedProviders.push('kakao');
  if (account.loginMethods.isNaverLinked) linkedProviders.push('naver');
  const parsedJoinedAt = Date.parse(account.joinedAt);
  return {
    id: account.userId,
    loginId: account.loginId,
    name: account.name,
    phone: normalizePhone(account.phone),
    provider: 'phone',
    linkedProviders,
    appNotificationEnabled: true,
    createdAt: Number.isNaN(parsedJoinedAt) ? Date.now() : parsedJoinedAt,
  };
}

export function signInApiMember(
  state: Demo,
  params: {
    sessionType: SessionType;
    rememberMe: boolean;
    account: MyAccountResponse | null;
    profileUnavailable?: boolean;
  },
): Demo {
  const savedMemberData = snapshotActiveMemberData(state);
  const profile = params.account ? profileFromMyAccount(params.account) : undefined;
  const nextWorkspace = profile ? (savedMemberData[profile.id] ?? emptyWorkspace()) : emptyWorkspace();
  const nextState: Demo = {
    ...applyWorkspace(state, nextWorkspace),
    authMode: 'api',
    sessionType: params.sessionType,
    myAccount: params.account ?? undefined,
    loadedMemberId: profile?.id,
    profileUnavailable: Boolean(params.profileUnavailable),
    logoutNotice: undefined,
    member: true,
    consent: true,
    rememberMe: params.rememberMe,
    profile,
    memberData: profile ? { ...savedMemberData, [profile.id]: nextWorkspace } : savedMemberData,
  };
  return settle(nextState, Date.now());
}

export function signInMember(
  state: Demo,
  profile: MemberProfile,
  rememberMe: boolean,
  registerSocial?: 'kakao' | 'naver',
): Demo {
  const savedMemberData = snapshotActiveMemberData(state);
  const nextWorkspace = savedMemberData[profile.id] ?? emptyWorkspace();
  const nextState: Demo = {
    ...applyWorkspace(state, nextWorkspace),
    authMode: 'demo',
    sessionType: undefined,
    myAccount: undefined,
    loadedMemberId: profile.id,
    profileUnavailable: false,
    logoutNotice: undefined,
    member: true,
    consent: true,
    rememberMe,
    profile,
    socialAccounts: registerSocial
      ? { ...state.socialAccounts, [registerSocial]: profile }
      : state.socialAccounts,
    memberData: { ...savedMemberData, [profile.id]: nextWorkspace },
  };
  return settle(nextState, Date.now());
}

export function normalizePhone(raw: string) {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return digits;
}

export function signUpMember(
  state: Demo,
  account: RegisteredAccount,
  profile: MemberProfile,
  rememberMe = true,
): Demo {
  const savedMemberData = snapshotActiveMemberData(state);
  const freshWorkspace = emptyWorkspace();
  return {
    ...applyWorkspace(state, freshWorkspace),
    member: true,
    consent: true,
    rememberMe,
    profile,
    registeredAccounts: [
      ...state.registeredAccounts.filter((item) => item.loginId.toLowerCase() !== account.loginId.toLowerCase()),
      account,
    ],
    memberData: { ...savedMemberData, [profile.id]: freshWorkspace },
  };
}

export function linkSocialToCurrentMember(state: Demo, provider: 'kakao' | 'naver'): Demo {
  if (!state.member) return state;
  const current = state.profile ?? demoProfile;
  const existingOwner = state.socialAccounts[provider];
  if (existingOwner && existingOwner.id !== current.id) return state;
  const linked = current.linkedProviders.includes(provider)
    ? current.linkedProviders
    : [...current.linkedProviders, provider];
  const updated: MemberProfile = { ...current, linkedProviders: linked };
  return {
    ...state,
    profile: updated,
    socialAccounts: { ...state.socialAccounts, [provider]: updated },
  };
}

export function changeCurrentPassword(state: Demo, nextPassword: string): Demo {
  if (!state.member || !state.profile) return state;
  return {
    ...state,
    registeredAccounts: state.registeredAccounts.map((acc) =>
      acc.id === state.profile?.id ? { ...acc, password: nextPassword } : acc
    ),
  };
}

export type MigrationSource = {
  tenantId: string;
  orgName: string;
  serviceName: string;
};

export type MigrationNotice = {
  orgName: string;
  reason: string;
  endedAt: string;
  contact: string;
  expiresAt: string;
};

export type MigrationProgressItem = {
  organizationName: string;
  category: 'ACCOUNT' | 'PASS' | 'RENTAL' | 'WALLET' | 'OVERALL';
  status: 'PENDING' | 'IN_PROGRESS' | 'HELD' | 'STORED' | 'COMPLETED' | 'EXCLUDED' | 'ENDED';
  passResult?: 'ISSUED' | 'WAITING' | 'EXPIRED' | null;
  originalExpiresAt?: string | null;
  reason?: string | null;
  nextAction?: string | null;
  contact?: string | null;
};

export function completeFirstLoginMigration(state: Demo, account: RegisteredAccount): Demo {
  return {
    ...state,
    registeredAccounts: [
      ...state.registeredAccounts.filter((item) => item.loginId.toLowerCase() !== account.loginId.toLowerCase()),
      account,
    ],
  };
}

export function resetAccountPassword(state: Demo, phone: string, name: string, nextPassword: string): Demo {
  const targetPhone = normalizePhone(phone);
  const targetName = name.trim();
  return {
    ...state,
    registeredAccounts: state.registeredAccounts.map((acc) =>
      normalizePhone(acc.phone) === targetPhone && acc.name === targetName
        ? { ...acc, password: nextPassword }
        : acc
    ),
  };
}

export function signOutMember(state: Demo, logoutNotice?: string): Demo {
  const savedMemberData = snapshotActiveMemberData(state);
  return {
    ...applyWorkspace(state, emptyWorkspace()),
    authMode: 'demo',
    sessionType: undefined,
    myAccount: undefined,
    loadedMemberId: undefined,
    profileUnavailable: false,
    logoutNotice,
    member: false,
    consent: false,
    rememberMe: false,
    profile: undefined,
    memberData: savedMemberData,
  };
}

export function deleteCurrentMember(state: Demo): Demo {
  const currentProfile = state.profile ?? demoProfile;
  const { [currentProfile.id]: _removed, ...remainingMemberData } = state.memberData;
  const remainingSocialAccounts: Partial<Record<'kakao' | 'naver', MemberProfile>> = {};
  for (const provider of ['kakao', 'naver'] as const) {
    const linked = state.socialAccounts[provider];
    if (linked && linked.id !== currentProfile.id) {
      remainingSocialAccounts[provider] = linked;
    }
  }
  return {
    ...applyWorkspace(state, emptyWorkspace()),
    member: false,
    consent: false,
    rememberMe: false,
    profile: undefined,
    registeredAccounts: state.registeredAccounts.filter((acc) => acc.id !== currentProfile.id),
    socialAccounts: remainingSocialAccounts,
    memberData: remainingMemberData,
  };
}

type StorageStatus = 'loading' | 'restored' | 'failed';
const restoreRetryDelays = [1500, 3000, 5000];

export function CitizenProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Demo>(initial);
  const [ready, setReady] = useState(false);
  const [remoteRental, setRemoteRental] = useState<CurrentRentalState | null>(null);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>('loading');
  const hasUserMutated = useRef(false);

  const change = useCallback((action: (value: Demo) => Demo) => {
    hasUserMutated.current = true;
    setState(action);
  }, []);

  const refreshMyAccount = useCallback(async (): Promise<boolean> => {
    if (!isApiConfigured()) return false;
    const requestGen = getAuthGeneration();
    try {
      const account = await getMyAccount();
      if (getAuthGeneration() !== requestGen) return false;
      const latestSession = getMemoryAuthSession();
      setState((prev) => {
        if (!prev.member || prev.authMode !== 'api' || getAuthGeneration() !== requestGen) {
          return prev;
        }
        const nextProfile = profileFromMyAccount(account);
        const needsWorkspaceHydration = prev.loadedMemberId !== nextProfile.id;
        const savedWorkspace = prev.memberData[nextProfile.id];
        let withWorkspace = prev;
        if (needsWorkspaceHydration) {
          if (!hasWorkspaceActivity(prev)) {
            const target = savedWorkspace ?? emptyWorkspace();
            withWorkspace = settle(
              {
                ...applyWorkspace(prev, target),
                memberData: { ...prev.memberData, [nextProfile.id]: target },
              },
              Date.now(),
            );
          } else if (savedWorkspace) {
            const merged = mergeWorkspaceActivity(extractWorkspace(prev), savedWorkspace);
            withWorkspace = settle(
              {
                ...applyWorkspace(prev, merged),
                memberData: { ...prev.memberData, [nextProfile.id]: merged },
              },
              Date.now(),
            );
          }
        }
        return {
          ...withWorkspace,
          sessionType: latestSession?.sessionType ?? withWorkspace.sessionType,
          profile: nextProfile,
          myAccount: account,
          loadedMemberId: nextProfile.id,
          profileUnavailable: false,
        };
      });
      return true;
    } catch (error) {
      if (getAuthGeneration() !== requestGen) return false;
      if (
        isApiError(error) &&
        (error.status === 503 || error.status === 403 || error.status === 504 || error.isNetworkError || error.isTimeout)
      ) {
        // Per API-ACC-21: never display stale member profile when account info cannot be fetched.
        const latestSession = getMemoryAuthSession();
        setState((prev) => {
          if (!prev.member || prev.authMode !== 'api' || getAuthGeneration() !== requestGen) {
            return prev;
          }
          return {
            ...prev,
            sessionType: latestSession?.sessionType ?? prev.sessionType,
            loadedMemberId: prev.loadedMemberId ?? prev.profile?.id,
            profile: undefined,
            myAccount: undefined,
            profileUnavailable: true,
          };
        });
      }
      return false;
    }
  }, []);

  const refreshRemoteRental = useCallback(async (): Promise<CurrentRentalState | null> => {
    if (!isApiConfigured()) {
      return null;
    }
    const requestGen = getAuthGeneration();
    const next = await fetchCurrentRentalState();
    if (getAuthGeneration() !== requestGen) return null;
    setRemoteRental(next);
    return next;
  }, []);

  const signOutApi = useCallback(async (): Promise<CitizenApiLogoutOutcome> => {
    const outcome = await performCitizenApiLogout();
    hasUserMutated.current = true;
    setRemoteRental(null);
    void clearCachedActiveSlot();
    void clearRentalSessionKey();
    void clearEvidenceQueue();
    setState((prev) => signOutMember(prev, outcome.notice));
    return outcome;
  }, []);

  useEffect(() => {
    return subscribeAuthSession((session) => {
      if (session === null) {
        setRemoteRental(null);
        void clearCachedActiveSlot();
        void clearRentalSessionKey();
        void clearEvidenceQueue();
        setState((prev) =>
          prev.authMode === 'api' && prev.member
            ? signOutMember(prev, '로그인이 만료됐거나 다른 기기에서 로그인했어요. 다시 로그인해 주세요.')
            : prev,
        );
        return;
      }
      setState((prev) => (prev.authMode === 'api' ? { ...prev, sessionType: session.sessionType } : prev));
    });
  }, []);

  const isApiAuthenticated = ready && isApiConfigured() && state.authMode === 'api' && state.member;
  useEffect(() => {
    if (!isApiAuthenticated) return;
    let active = true;
    let evidenceTimer: ReturnType<typeof setTimeout> | undefined;

    const scheduleEvidenceFlush = async () => {
      if (evidenceTimer) {
        clearTimeout(evidenceTimer);
        evidenceTimer = undefined;
      }
      await flushPendingDeviceEvidences();
      if (!active) return;
      const delayMs = await getNextEvidenceRetryDelayMs();
      if (!active || delayMs === null) return;
      evidenceTimer = setTimeout(() => {
        void scheduleEvidenceFlush();
      }, delayMs);
    };

    const syncRemoteRental = () => {
      const requestGen = getAuthGeneration();
      void scheduleEvidenceFlush();
      void fetchCurrentRentalState().then((next) => {
        if (!active || getAuthGeneration() !== requestGen) return;
        setRemoteRental(next);
      });
    };

    syncRemoteRental();
    const appStateSub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        syncRemoteRental();
      }
    });
    const networkSub = Network.addNetworkStateListener((netState) => {
      if (netState.isConnected && netState.isInternetReachable !== false) {
        void scheduleEvidenceFlush();
      }
    });

    return () => {
      active = false;
      if (evidenceTimer) clearTimeout(evidenceTimer);
      appStateSub.remove();
      networkSub.remove();
    };
  }, [isApiAuthenticated]);

  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    async function restore(attempt: number) {
      let saved: string | null;
      try {
        saved = await AsyncStorage.getItem(key);
      } catch {
        // Preserve existing persisted data by blocking writes and retrying reads.
        if (!active) return;
        setStorageStatus('failed');
        setReady(true);
        if (attempt < restoreRetryDelays.length) {
          retryTimer = setTimeout(() => { void restore(attempt + 1); }, restoreRetryDelays[attempt]);
        }
        return;
      }

      if (!active || hasUserMutated.current) return;
      if (saved === null) {
        let shouldHydrateProfile = false;
        if (isApiConfigured()) {
          const storedSession = await loadAuthSession();
          if (storedSession && active && !hasUserMutated.current) {
            const isRestricted = storedSession.sessionType === 'PROCESSING_RESTRICTED';
            setState(
              signInApiMember(initial, {
                sessionType: storedSession.sessionType,
                rememberMe: storedSession.isAutoLogin,
                account: null,
                profileUnavailable: isRestricted,
              }),
            );
            shouldHydrateProfile = !isRestricted;
          }
        }
        if (active) {
          setStorageStatus('restored');
          setReady(true);
          if (shouldHydrateProfile) {
            void refreshMyAccount();
          }
        }
        return;
      }

      try {
        const { arrears, ...restored }: Partial<Demo> & { arrears?: number } = JSON.parse(saved);
        const restoredMemberData: Record<string, MemberWorkspace> = {};
        if (restored.memberData && typeof restored.memberData === 'object') {
          for (const [memberId, workspace] of Object.entries(restored.memberData)) {
            restoredMemberData[memberId] = normalizeWorkspace(workspace);
          }
        }
        const member = restored.member === true && restored.rememberMe === true;
        const rawProfile = restored.profile as (Partial<MemberProfile> & { provider?: string }) | undefined;
        const activeProfile: MemberProfile | undefined = member
          ? {
              ...demoProfile,
              ...rawProfile,
              provider: rawProfile?.provider === 'kakao' || rawProfile?.provider === 'naver' || rawProfile?.provider === 'demo' || rawProfile?.provider === 'phone'
                ? rawProfile.provider
                : 'phone',
              phone: rawProfile?.phone ?? demoProfile.phone,
              linkedProviders: Array.isArray(rawProfile?.linkedProviders) ? rawProfile.linkedProviders : [],
              appNotificationEnabled: rawProfile?.appNotificationEnabled ?? true,
            }
          : undefined;
        const legacyOwnerId = (restored.profile ?? demoProfile).id;
        if (!restoredMemberData[legacyOwnerId] && hasWorkspaceActivity(restored, arrears)) {
          restoredMemberData[legacyOwnerId] = normalizeWorkspace(restored, arrears);
        }
        const activeWorkspace = activeProfile
          ? (restoredMemberData[activeProfile.id] ?? normalizeWorkspace(restored, arrears))
          : emptyWorkspace();
        if (activeProfile) {
          restoredMemberData[activeProfile.id] = activeWorkspace;
        }
        const restoredState: Demo = {
          ...initial,
          ...applyWorkspace(initial, activeWorkspace),
          mapStationId: restored.mapStationId ?? initial.mapStationId,
          mapFocusRequest: undefined,
          registeredAccounts: Array.isArray(restored.registeredAccounts) ? restored.registeredAccounts : [],
          socialAccounts: restored.socialAccounts ?? {},
          memberData: restoredMemberData,
          member,
          consent: member && restored.consent === true,
          rememberMe: member,
          profile: activeProfile,
        };
        if (!active || hasUserMutated.current) return;
        let nextRestored = activeProfile ? settle(restoredState, Date.now()) : restoredState;
        let shouldHydrateProfile = false;
        if (isApiConfigured()) {
          const storedSession = await loadAuthSession();
          if (storedSession && active && !hasUserMutated.current) {
            const isRestricted = storedSession.sessionType === 'PROCESSING_RESTRICTED';
            nextRestored = signInApiMember(nextRestored, {
              sessionType: storedSession.sessionType,
              rememberMe: storedSession.isAutoLogin,
              account: null,
              profileUnavailable: isRestricted,
            });
            shouldHydrateProfile = !isRestricted;
          }
        }
        if (!active || hasUserMutated.current) return;
        setState(nextRestored);
        setStorageStatus('restored');
        if (shouldHydrateProfile) {
          void refreshMyAccount();
        }
      } catch {
        // Keep unreadable raw storage untouched instead of overwriting it with empty defaults.
        setStorageStatus('failed');
      } finally {
        if (active) setReady(true);
      }
    }

    void restore(0);
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [refreshMyAccount]);

  useEffect(() => {
    if (!ready || storageStatus !== 'restored') return;
    const member = state.member && state.rememberMe && state.authMode === 'demo';
    const memberData = snapshotActiveMemberData(state);
    const {
      mapFocusRequest: _ignored,
      myAccount: _ignoredAccount,
      loadedMemberId: _ignoredLoadedMemberId,
      profileUnavailable: _ignoredUnavailable,
      logoutNotice: _ignoredNotice,
      sessionType: _ignoredSessionType,
      ...persistable
    } = state;
    const saved = {
      ...persistable,
      ...(member ? {} : emptyWorkspace()),
      authMode: 'demo' as const,
      member,
      consent: member && state.consent,
      rememberMe: member,
      profile: member ? state.profile : undefined,
      memberData,
    };
    void AsyncStorage.setItem(key, JSON.stringify(saved)).catch(() => undefined);
  }, [ready, storageStatus, state]);

  useEffect(() => {
    if (!ready) return;

    const deadlines = state.payments.flatMap((payment) => {
      if (payment.status === 'pending') return [payment.created + pendingDuration];
      if (payment.status === 'approving' && payment.resolveAt) return [payment.resolveAt];
      if (payment.status === 'paid' && payment.fulfillAt && !payment.fulfilled) return [payment.fulfillAt];
      return [];
    });
    if (state.unlock && state.unlock.outcome === 'success') deadlines.push(state.unlock.until);
    if (!deadlines.length) return;

    const timer = setTimeout(() => setState((value) => settle(value, Date.now())), Math.max(0, Math.min(...deadlines) - Date.now()));
    return () => clearTimeout(timer);
  }, [ready, state]);

  return (
    <Context.Provider
      value={{ state, ready, remoteRental, change, refreshMyAccount, refreshRemoteRental, signOutApi }}
    >
      {children}
    </Context.Provider>
  );
}

export function useClock(active = true) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

export function useCitizen() {
  const value = useContext(Context);
  if (!value) throw new Error('CitizenProvider is required');
  return value;
}

export function passProduct(pass: Pass) {
  return productFor(pass.productId);
}

export function usable(pass: Pass, now = Date.now()) {
  const product = passProduct(pass);
  const start = product?.tenant === bikeTenant ? pass.firstUse : pass.created;
  return !!product && !pass.refunded && (!start || !product.days || now < start + product.days * 86_400_000);
}

export function ownedPassStatus(pass: Pass, now: number) {
  if (pass.refunded) return 'refunded';
  if (!usable(pass, now)) return 'expired';
  return pass.firstUse ? 'in-use' : 'available';
}

export function usableForBike(pass: Pass, now = Date.now()) {
  return passProduct(pass)?.tenant === bikeTenant && usable(pass, now);
}

export function refundable(pass: Pass, state: Demo, now = Date.now()) {
  return !pass.refunded && !pass.firstUse && now - pass.created <= 7 * 86_400_000 && state.unlock?.passId !== pass.id;
}

const pendingDuration = 180_000;

function normalizePayment(payment: Payment, debts: readonly Debt[], passes?: readonly Pass[]): Payment {
  const tenant = paymentTenant(payment);
  return {
    ...payment, tenant,
    status: passes?.some((pass) => pass.id === payment.id && pass.refunded) ? 'refunded' : payment.status,
    debtIds: payment.kind === 'arrears' ? payment.debtIds ?? debts.filter((debt) => debt.tenant === tenant).map((debt) => debt.id) : undefined,
  };
}

export function arrearsTotal(state: Demo, tenant?: string) {
  return state.debts.reduce((total, debt) => !tenant || debt.tenant === tenant ? total + debt.amount : total, 0);
}

export function availableMileage(state: Demo) {
  const reserved = state.payments.reduce((total, payment) => payment.status === 'approving' ? total + payment.points : total, 0);
  return Math.max(0, state.balance - reserved);
}

export function selectedCard(state: Demo, id?: string) {
  return state.cards.find((card) => card.id === id)
    ?? state.cards.find((card) => card.id === state.defaultCardId) ?? state.cards[0];
}

export function registerCard(state: Demo, card: PayCard): Demo {
  if (!state.member || !state.consent || state.cards.some((saved) => saved.id === card.id)) return state;
  return { ...state, cards: [...state.cards, card], defaultCardId: selectedCard(state)?.id ?? card.id };
}

export function setDefaultCard(state: Demo, id: string): Demo {
  return state.cards.some((card) => card.id === id) ? { ...state, defaultCardId: id } : state;
}

export function cardInUse(state: Demo, id: string, now = Date.now()) {
  return state.ride?.billing?.card.id === id
    || (state.unlock?.billing?.card.id === id && (state.unlock.outcome === 'success' || state.unlock.until > now))
    || state.payments.some((payment) => payment.status === 'approving' && payment.card?.id === id);
}

export function removeCard(state: Demo, id: string, nextId?: string): Demo {
  if (cardInUse(state, id)) return state;
  const cards = state.cards.filter((card) => card.id !== id);
  if (state.defaultCardId !== id) return { ...state, cards };
  if (cards.length && !cards.some((card) => card.id === nextId)) return state;
  return { ...state, cards, defaultCardId: cards.length ? nextId : undefined };
}

export function refundPass(state: Demo, passId: string, now = Date.now()): Demo {
  const pass = state.passes.find((item) => item.id === passId);
  const payment = state.payments.find((item) => item.id === passId);
  if (!pass || payment?.status !== 'paid' || !refundable(pass, state, now)) return state;
  return {
    ...state,
    balance: state.balance + payment.points,
    passes: state.passes.map((item) => item.id === passId ? { ...item, refunded: true } : item),
    payments: state.payments.map((item) => item.id === passId ? {
      ...item, status: 'refunded', refundedAt: now,
      providerRefundId: item.amount > item.points ? 'mock-refund-' + item.id : undefined,
    } : item),
  };
}

export type Order = { kind: 'pass'; product: Product } | { kind: 'arrears'; tenant: string };

function openPayment(payment: Payment) {
  return payment.status === 'pending' || payment.status === 'approving'
    || (payment.status === 'paid' && !payment.fulfilled && !!payment.fulfillAt);
}

export function outstandingOrder(state: Demo, order: Order) {
  return state.payments.find((item) => openPayment(item) && (order.kind === 'pass'
    ? item.kind === 'pass' && item.productId === order.product.id
    : item.kind === 'arrears' && paymentTenant(item) === order.tenant));
}

export function createOrder(state: Demo, id: string, order: Order, now: number): Demo {
  if (!state.member || !state.consent || !state.cards.length || outstandingOrder(state, order)) return state;
  const tenant = order.kind === 'pass' ? order.product.tenant : order.tenant;
  if (order.kind === 'pass' && (arrearsTotal(state) > 0 || !payEnabled(tenant))) return state;

  const debts = order.kind === 'arrears' ? state.debts.filter((debt) => debt.tenant === tenant) : [];
  const amount = order.kind === 'pass' ? order.product.price : arrearsTotal(state, tenant);
  if (amount <= 0) return state;
  const payment: Payment = {
    id, kind: order.kind, tenant, amount, points: 0, created: now, status: 'pending',
    productId: order.kind === 'pass' ? order.product.id : undefined,
    debtIds: order.kind === 'arrears' ? debts.map((debt) => debt.id) : undefined,
  };
  return { ...state, payments: [payment, ...state.payments] };
}

export function updatePayment(state: Demo, id: string, update: (payment: Payment) => Payment): Demo {
  return { ...state, payments: state.payments.map((payment) => payment.id === id ? update(payment) : payment) };
}

export function cancelOrder(state: Demo, id: string) {
  return updatePayment(state, id, (payment) => payment.status === 'pending' ? { ...payment, status: 'canceled' } : payment);
}

export function approveOrder(state: Demo, id: string, cardId: string, failure: boolean, now: number): Demo {
  const payment = state.payments.find((item) => item.id === id);
  const card = state.cards.find((item) => item.id === cardId);
  if (!state.member || !state.consent || payment?.status !== 'pending' || !card) return state;
  if (now >= payment.created + pendingDuration) {
    return updatePayment(state, id, (item) => ({ ...item, status: 'expired' }));
  }
  if (payment.kind === 'pass' && arrearsTotal(state) > 0) return cancelOrder(state, id);
  if (payment.kind === 'arrears') {
    const due = state.debts.filter((debt) => payment.debtIds?.includes(debt.id)).reduce((total, debt) => total + debt.amount, 0);
    if (due !== payment.amount) return cancelOrder(state, id);
  }
  if (payment.points > availableMileage(state)) return state;
  return updatePayment(state, id, (item) => ({
    ...item, card: item.points < item.amount ? card : undefined, status: 'approving',
    resolveAt: now + 1500, failure: failure && item.points < item.amount,
  }));
}

export function setOrderMileage(state: Demo, id: string, points: number) {
  return updatePayment(state, id, (payment) => payment.status === 'pending' ? {
    ...payment, points: Math.min(availableMileage(state), payment.amount, Math.max(0, Math.floor(points) || 0)),
  } : payment);
}

export function requestRental(state: Demo, bike: string, passId: string, cardId: string, outcome: Unlock['outcome'], now: number): Demo {
  const card = state.cards.find((item) => item.id === cardId);
  const pass = state.passes.find((item) => item.id === passId);
  if (!state.member || !state.consent || !isDemoBike(bike) || !card || !pass || !usableForBike(pass, now)
    || state.ride || arrearsTotal(state) || (state.unlock && now < state.unlock.until)) return state;
  return {
    ...state,
    unlock: {
      bike, passId, until: now + (outcome === 'timeout' ? 30_000 : 1600), outcome, mode: 'rental',
      billing: { card, termsVersion: payTermsVersion, confirmedAt: now },
    },
  };
}

export function settle(state: Demo, now: number): Demo {
  let result = state;
  for (const payment of state.payments) {
    if (payment.status === 'pending' && now >= payment.created + pendingDuration) {
      result = updatePayment(result, payment.id, (item) => ({ ...item, status: 'expired' }));
    }
    if (payment.status === 'approving' && now >= (payment.resolveAt ?? Infinity)) {
      const failed = payment.failure || payment.points > result.balance;
      if (failed) {
        result = updatePayment(result, payment.id, (item) => ({ ...item, status: 'failed' }));
        if (payment.kind === 'overage') {
          result = { ...result, debts: [...result.debts, {
            id: payment.id, tenant: paymentTenant(payment), amount: payment.amount, rideId: payment.rideId,
          }] };
        }
        continue;
      }
      result = updatePayment(result, payment.id, (item) => ({
        ...item, status: 'paid', approvedAt: now, fulfillAt: now + 850,
        providerTransactionId: item.amount > item.points ? 'mock-' + item.id : undefined,
      }));
      result = { ...result, balance: result.balance - payment.points };
      continue;
    }
    if (payment.status !== 'paid' || payment.fulfilled || now < (payment.fulfillAt ?? Infinity)) continue;
    result = updatePayment(result, payment.id, (item) => ({ ...item, fulfilled: true }));
    if (payment.kind === 'arrears') {
      const debts = result.debts.flatMap((debt) => {
        if (!payment.debtIds?.includes(debt.id)) return [debt];
        if (debt.id === 'legacy-arrears' && debt.amount > payment.amount) return [{ ...debt, amount: debt.amount - payment.amount }];
        return [];
      });
      result = { ...result, debts };
    } else if (payment.kind === 'pass' && payment.productId && !result.passes.some((pass) => pass.id === payment.id)) {
      result = { ...result, passes: [{ id: payment.id, productId: payment.productId, created: now }, ...result.passes] };
    }
  }

  const request = state.unlock;
  if (!request || request.outcome !== 'success' || now < request.until) return result;
  if (request.mode === 'resume') return { ...result, unlock: null, ride: result.ride && { ...result.ride, temp: false } };
  const pass = result.passes.find((item) => item.id === request.passId && usableForBike(item, now));
  if (!pass || result.ride) return { ...result, unlock: null };
  return {
    ...result,
    unlock: null,
    passes: result.passes.map((item) => item.id === pass.id && !item.firstUse ? { ...item, firstUse: now } : item),
    ride: {
      id: 'ride-' + now, bike: request.bike, started: now, minutes: passProduct(pass)?.minutes ?? 60, temp: false,
      billing: request.billing, policy: demoOveragePolicy,
    },
  };
}

export function finishRide(state: Demo, rideId: string, station: string, now: number, simulation?: { overage: boolean; failure: boolean }): Demo {
  const ride = state.ride;
  if (!ride || ride.id !== rideId || ride.temp) return state;
  const started = simulation?.overage ? Math.min(ride.started, now - (ride.minutes + 1) * 60_000) : ride.started;
  const elapsed = now - started;
  const fee = overageFee(ride.minutes, elapsed, ride.policy);
  const points = elapsed >= 300_000 ? 200 : 0;
  const chargeId = fee ? 'overage-' + ride.id : undefined;
  const trip: Trip = { ...ride, started, ended: now, station, points, fee, chargeId };
  const returned = {
    ...state, ride: null, unlock: null,
    balance: state.balance + points, trips: [trip, ...state.trips],
  };
  if (!chargeId) return returned;
  const card = state.cards.find((item) => item.id === ride.billing?.card.id);
  if (!card) return { ...returned, debts: [...state.debts, { id: chargeId, tenant: bikeTenant, amount: fee, rideId }] };
  const payment: Payment = {
    id: chargeId, kind: 'overage', tenant: bikeTenant, rideId, amount: fee, points: 0, card,
    created: now, status: 'approving', resolveAt: now + 3500, failure: simulation?.failure,
  };
  return { ...returned, payments: [payment, ...state.payments] };
}

export function tripFeeStatus(state: Demo, trip: Trip) {
  if (!trip.fee) return 'none';
  if (!trip.chargeId) return 'unknown';
  const payment = state.payments.find((item) => item.id === trip.chargeId);
  if (payment?.status === 'approving') return 'processing';
  return state.debts.some((debt) => debt.id === trip.chargeId) ? 'due' : 'paid';
}

export function tripPayment(state: Demo, trip: Trip) {
  const { chargeId } = trip;
  if (!chargeId) return;
  return state.payments.find((payment) => payment.kind === 'arrears' && payment.status === 'paid' && payment.fulfilled
    && payment.debtIds?.includes(chargeId))
    ?? state.payments.find((payment) => payment.id === chargeId);
}
