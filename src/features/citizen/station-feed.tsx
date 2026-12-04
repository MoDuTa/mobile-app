import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { stations, type Station } from './data';

type MileageRule = { action: 'rent' | 'return'; points: number; enabled: boolean };
export type LiveStation = Station & { mileage?: readonly MileageRule[] };

export type StationSnapshot = {
  serverTime: number;
  mileageRefreshAt: number;
  stations: readonly LiveStation[];
};

type Subscribe = (receive: (snapshot: StationSnapshot) => void) => () => void;

type MileageRefresh =
  | { status: 'checking' | 'refreshing' }
  | { status: 'ready'; remainingSeconds: number };

const refreshInterval = 15 * 60_000;
const snapshotMaxAge = 90_000;

const demoMileage: readonly Partial<Record<string, readonly MileageRule[]>>[] = [
  { central: [{ action: 'rent', points: 300, enabled: true }], forest: [{ action: 'return', points: 500, enabled: true }] },
  { gallery: [{ action: 'rent', points: 200, enabled: true }], forest: [{ action: 'return', points: 300, enabled: true }] },
];

function subscribeToDemoStations(receive: Parameters<Subscribe>[0]) {
  const epoch = Date.now();
  const startedAt = performance.now();
  let timer: ReturnType<typeof setTimeout>;

  function publish() {
    const serverTime = epoch + performance.now() - startedAt;
    const period = Math.floor(serverTime / refreshInterval);
    const mileageRefreshAt = (period + 1) * refreshInterval;
    const rules = demoMileage[period % demoMileage.length];
    receive({ serverTime, mileageRefreshAt, stations: stations.map((station) => ({ ...station, mileage: rules[station.id] })) });
    timer = setTimeout(publish, Math.min(30_000, Math.ceil(mileageRefreshAt - serverTime)));
  }

  publish();
  return () => clearTimeout(timer);
}

export function mileageRefresh(snapshot?: StationSnapshot, elapsed = 0): MileageRefresh {
  if (!snapshot || !Number.isFinite(snapshot.serverTime) || !Number.isFinite(snapshot.mileageRefreshAt)) return { status: 'checking' };
  const remaining = snapshot.mileageRefreshAt - (snapshot.serverTime + elapsed);
  if (remaining <= 0) return { status: 'refreshing' };
  if (elapsed >= snapshotMaxAge) return { status: 'checking' };
  return { status: 'ready', remainingSeconds: Math.ceil(remaining / 1000) };
}

const Context = createContext<{ stations: readonly LiveStation[]; refresh: MileageRefresh }>({ stations, refresh: { status: 'checking' } });

export function StationFeedProvider({ children, subscribe = subscribeToDemoStations }: { children: ReactNode; subscribe?: Subscribe }) {
  const [frame, setFrame] = useState<{ snapshot: StationSnapshot; receivedAt: number }>();
  const [clock, setClock] = useState(0);

  useEffect(() => subscribe((snapshot) => {
    if (!Number.isFinite(snapshot.serverTime)) return;
    const receivedAt = performance.now();
    setFrame((current) => current && current.snapshot.serverTime > snapshot.serverTime ? current : { snapshot, receivedAt });
  }), [subscribe]);

  useEffect(() => {
    const timer = setInterval(() => setClock(performance.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const elapsed = frame ? Math.max(0, clock - frame.receivedAt) : 0;
  const refresh = mileageRefresh(frame?.snapshot, elapsed);
  return <Context.Provider value={{ stations: frame?.snapshot.stations ?? stations, refresh }}>{children}</Context.Provider>;
}

export function useStationFeed() {
  return useContext(Context);
}

export function mileageOffers(station: LiveStation, refresh: MileageRefresh) {
  if (refresh.status !== 'ready') return [];
  return (station.mileage ?? []).filter((rule) => rule.enabled && Number.isFinite(rule.points) && rule.points > 0).map((rule) => ({
    action: rule.action,
    label: (rule.action === 'rent' ? '대여' : '반납') + ' +' + rule.points.toLocaleString('ko-KR') + 'P',
  }));
}

export type MileageOffer = ReturnType<typeof mileageOffers>[number];