import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useState, type Context as ReactContext, type ReactNode } from 'react';
import { productFor, type Product } from './city-passes';
import { bikeTenant, isDemoBike } from './data';
import { demoOveragePolicy, overageFee, payEnabled, paymentTenant, payTermsVersion, type ConfirmedCard, type Debt, type PayCard, type Payment } from './pay-model';

export type Screen = 'search' | 'station' | 'policy' | 'login' | 'signup' | 'terms' | 'catalog' | 'product' | 'checkout' | 'payment' |
  'passes-owned' | 'scan' | 'rental' | 'unlock' | 'ride' | 'return-guide' | 'result' | 'report' | 'records' | 'mileage' | 'arrears' | 'account' | 'pay' | 'card-register';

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
};
export const demoStartingMileage = 300_000;

export type AuthProvider = 'email' | 'kakao' | 'naver' | 'demo';

export type MemberProfile = {
  id: string;
  name: string;
  email: string;
  provider: AuthProvider;
  marketingConsent: boolean;
  createdAt: number;
};

export type RegisteredAccount = {
  id: string;
  email: string;
  password: string;
  name: string;
  marketingConsent: boolean;
  createdAt: number;
};

export const demoProfile: MemberProfile = {
  id: 'demo-admin',
  name: '모두타 시민',
  email: 'admin@moduta.kr',
  provider: 'demo',
  marketingConsent: false,
  createdAt: 0,
};

export type Demo = {
  startingMileage: number;
  mapStationId: string;
  mapFocusRequest?: { stationId: string; seq: number };
  member: boolean; consent: boolean; rememberMe: boolean; balance: number;
  profile?: MemberProfile;
  registeredAccounts: RegisteredAccount[];
  socialAccounts: Partial<Record<'kakao' | 'naver', MemberProfile>>;
  cards: PayCard[]; defaultCardId?: string; debts: Debt[];
  passes: Pass[]; payments: Payment[]; unlock: Unlock | null; ride: Ride | null;
  trips: Trip[]; reports: DemoReport[];
};
const initial: Demo = {
  startingMileage: demoStartingMileage, balance: demoStartingMileage,
  mapStationId: 'seoul-gwanghwamun', member: false, consent: false, rememberMe: false,
  profile: undefined, registeredAccounts: [], socialAccounts: {},
  cards: [], debts: [],
  passes: [], payments: [], unlock: null, ride: null, trips: [], reports: [],
};
const key = 'moduta-citizen-demo-v1';
export type Session = { state: Demo; ready: boolean; change: (action: (value: Demo) => Demo) => void };
const citizenContextHost = globalThis as typeof globalThis & { __modutaCitizenContext?: ReactContext<Session | null> };
const Context = (citizenContextHost.__modutaCitizenContext ??= createContext<Session | null>(null));

export function CitizenProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Demo>(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const saved = await AsyncStorage.getItem(key);
        if (active && saved) {
          const { arrears, ...restored }: Partial<Demo> & { arrears?: number } = JSON.parse(saved);
          const debts = restored.debts ?? (arrears ? [{ id: 'legacy-arrears', tenant: bikeTenant, amount: arrears }] : []);
          const member = restored.member === true && restored.rememberMe === true;
          const previousStartingMileage = restored.startingMileage ?? 300;
          const balance = (restored.balance ?? previousStartingMileage) + (demoStartingMileage - previousStartingMileage);
          setState({
            ...initial, ...restored, mapFocusRequest: undefined, startingMileage: demoStartingMileage, balance, debts,
            registeredAccounts: Array.isArray(restored.registeredAccounts) ? restored.registeredAccounts : [],
            socialAccounts: restored.socialAccounts ?? {},
            payments: (restored.payments ?? []).map((payment) => normalizePayment(payment, debts, restored.passes)),
            member, consent: member && restored.consent === true, rememberMe: member,
            profile: member ? (restored.profile ?? demoProfile) : undefined,
          });
        }
      } catch {
        // Unavailable or invalid local demo data starts a fresh session.
      } finally {
        if (active) setReady(true);
      }
    }
    void restore();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const member = state.member && state.rememberMe;
    const { mapFocusRequest: _ignored, ...persistable } = state;
    const saved = {
      ...persistable,
      member,
      consent: member && state.consent,
      rememberMe: member,
      profile: member ? state.profile : undefined,
    };
    void AsyncStorage.setItem(key, JSON.stringify(saved)).catch(() => undefined);
  }, [ready, state]);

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

  return <Context.Provider value={{ state, ready, change: setState }}>{children}</Context.Provider>;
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
