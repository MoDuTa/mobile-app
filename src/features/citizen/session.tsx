import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { productFor, type Product } from './city-passes';
import { bikeTenant } from './data';

export type Screen = 'search' | 'station' | 'policy' | 'login' | 'terms' | 'catalog' | 'product' | 'checkout' | 'payment' |
  'passes-owned' | 'scan' | 'rental' | 'unlock' | 'ride' | 'return-guide' | 'result' | 'report' | 'records' | 'mileage' | 'arrears' | 'account';

export function open(screen: Screen, id?: string, bike?: string) {
  router.push({ pathname: '/citizen/[screen]', params: { screen, ...(id ? { id } : {}), ...(bike ? { bike } : {}) } });
}

export function resumeRental(bike: string) {
  router.dismissTo({ pathname: '/citizen/[screen]', params: { screen: 'rental', id: bike } });
}

type Pass = { id: string; productId: Product['id']; created: number; firstUse?: number; refunded?: boolean };
type Payment = { id: string; kind: 'pass' | 'arrears'; productId?: Product['id']; amount: number; points: number; created: number; status: 'pending' | 'approving' | 'paid' | 'failed' | 'canceled' | 'expired'; resolveAt?: number; fulfillAt?: number; fulfilled?: boolean; failure?: boolean };
type Unlock = { bike: string; until: number; outcome: 'success' | 'failure' | 'timeout'; mode: 'rental' | 'resume'; passId: string };
type Ride = { id: string; bike: string; started: number; minutes: number; temp: boolean };
type Trip = Ride & { ended: number; station: string; points: number; fee: number };
export type DemoReport = {
  id: string;
  label: string;
  relatedKey?: string;
  bike?: string;
  stationId?: string;
  content?: string;
};
export const demoStartingMileage = 300_000;

type Demo = {
  startingMileage: number;
  mapStationId: string; member: boolean; consent: boolean; rememberMe: boolean; balance: number; arrears: number;
  passes: Pass[]; payments: Payment[]; unlock: Unlock | null; ride: Ride | null;
  trips: Trip[]; reports: DemoReport[];
};
const initial: Demo = {
  startingMileage: demoStartingMileage, balance: demoStartingMileage,
  mapStationId: 'central', member: false, consent: false, rememberMe: false, arrears: 0,
  passes: [], payments: [], unlock: null, ride: null, trips: [], reports: [],
};
const key = 'moduta-citizen-demo-v1';
type Session = { state: Demo; ready: boolean; change: (action: (value: Demo) => Demo) => void };
const Context = createContext<Session | null>(null);

export function CitizenProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Demo>(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const saved = await AsyncStorage.getItem(key);
        if (active && saved) {
          const restored: Partial<Demo> = JSON.parse(saved);
          const member = restored.member === true && restored.rememberMe === true;
          const previousStartingMileage = restored.startingMileage ?? 300;
          const balance = (restored.balance ?? previousStartingMileage) + (demoStartingMileage - previousStartingMileage);
          setState({
            ...initial, ...restored, startingMileage: demoStartingMileage, balance,
            member, consent: member && restored.consent === true, rememberMe: member,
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
    const saved = { ...state, member, consent: member && state.consent, rememberMe: member };
    void AsyncStorage.setItem(key, JSON.stringify(saved)).catch(() => undefined);
  }, [ready, state]);

  useEffect(() => {
    if (!ready) return;

    const deadlines = state.payments.flatMap((payment) => {
      if (payment.status === 'pending') return [payment.created + 180_000];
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

export function usableForBike(pass: Pass, now = Date.now()) {
  return passProduct(pass)?.tenant === bikeTenant && usable(pass, now);
}

export function refundable(pass: Pass, state: Demo, now = Date.now()) {
  return !pass.refunded && !pass.firstUse && now - pass.created <= 7 * 86_400_000 && state.unlock?.passId !== pass.id;
}

export function refundPass(state: Demo, passId: string): Demo {
  const pass = state.passes.find((item) => item.id === passId);
  const payment = state.payments.find((item) => item.id === passId);
  if (!pass || !payment || !refundable(pass, state)) return state;
  return {
    ...state,
    balance: state.balance + payment.points,
    passes: state.passes.map((item) => item.id === passId ? { ...item, refunded: true } : item),
  };
}

export function createOrder(state: Demo, id: string, product: Product | undefined, now: number): Demo {
  if (!state.member || !state.consent || (product && state.arrears > 0)) return state;
  const amount = product?.price ?? state.arrears;
  if (!amount || state.payments.some((item) => (item.status === 'pending' || item.status === 'approving') && item.productId === product?.id)) return state;
  const payment: Payment = { id, kind: product ? 'pass' : 'arrears', productId: product?.id, amount, points: 0, created: now, status: 'pending' };
  return { ...state, payments: [payment, ...state.payments] };
}

export function updatePayment(state: Demo, id: string, change: (payment: Payment) => Payment): Demo {
  return { ...state, payments: state.payments.map((payment) => payment.id === id ? change(payment) : payment) };
}

export function settle(state: Demo, now: number): Demo {
  let result = state;
  for (const payment of state.payments) {
    if (payment.status === 'pending' && now >= payment.created + 180_000) {
      result = updatePayment(result, payment.id, (item) => ({ ...item, status: 'expired' }));
    }
    if (payment.status === 'approving' && now >= (payment.resolveAt ?? Infinity)) {
      result = updatePayment(result, payment.id, (item) => ({ ...item, status: payment.failure ? 'failed' : 'paid', fulfillAt: now + 850 }));
      if (!payment.failure) result = { ...result, balance: Math.max(0, result.balance - payment.points) };
    }
    if (payment.status !== 'paid' || payment.fulfilled || now < (payment.fulfillAt ?? Infinity)) continue;
    result = updatePayment(result, payment.id, (item) => ({ ...item, fulfilled: true }));
    if (payment.kind === 'arrears') {
      result = { ...result, arrears: Math.max(0, result.arrears - payment.amount) };
    } else if (payment.productId) {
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
    ride: { id: 'ride-' + now, bike: request.bike, started: now, minutes: passProduct(pass)?.minutes ?? 60, temp: false },
  };
}

export function finishRide(state: Demo, station: string, now: number): Demo {
  if (!state.ride || state.ride.temp) return state;
  const elapsed = now - state.ride.started;
  const over = Math.max(0, Math.ceil((elapsed - state.ride.minutes * 60_000) / 300_000));
  const fee = over * 200;
  const points = elapsed >= 300_000 ? 200 : 0;
  return {
    ...state, ride: null, unlock: null,
    balance: state.balance + points, arrears: state.arrears + fee,
    trips: [{ ...state.ride, ended: now, station, points, fee }, ...state.trips],
  };
}
