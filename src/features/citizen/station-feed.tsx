import { createContext, useContext, useEffect, useMemo, useState, type Context as ReactContext, type ReactNode } from 'react';
import { stations, type Station } from './data';

export type MileageRule = { action: 'rent' | 'return'; points: number; enabled: boolean };
export type MileageTargetType = 'NONE' | 'RENT' | 'RETURN' | 'BOTH';
export type LiveStation = Station & { mileage?: readonly MileageRule[] };

export type StationSnapshot = {
  serverTime: number;
  mileageRefreshAt: number;
  stations: readonly LiveStation[];
};

type Subscribe = (receive: (snapshot: StationSnapshot) => void) => () => void;

export type MileageRefresh =
  | { status: 'checking' | 'refreshing' }
  | { status: 'ready'; remainingSeconds: number };

const refreshInterval = 10 * 60_000;
const snapshotMaxAge = 90_000;

const balancedNeutralStations = new Set([
  'seoul-gongdeok',
  'seoul-bulgwang',
  'seoul-gyodae',
  'daejeon-seodaejeon',
  'suncheon-lake',
]);

function stationHash(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) % 997;
  return hash;
}

// Demo station rules aligned with Mileage API-MIL-07 (10P ~ 300P safety range; NONE / RENT / RETURN / BOTH).
function rulesForStation(station: Station, period: number): readonly MileageRule[] | undefined {
  if (station.stale || station.bikes === null) return undefined;

  const alt = (period + stationHash(station.id)) % 2 === 1;
  const bikes = station.bikes;

  if (station.id === 'seoul-gangnam' || station.id === 'daejeon-station') {
    return [{ action: 'return', points: alt ? 250 : 300, enabled: true }];
  }
  if (station.id === 'seoul-yeouinaru' || station.id === 'seoul-hongdae' || station.id === 'daejeon-expo') {
    return [{ action: 'rent', points: alt ? 250 : 300, enabled: true }];
  }
  if (station.id === 'seoul-gwanghwamun') {
    return [
      { action: 'rent', points: alt ? 100 : 150, enabled: true },
      { action: 'return', points: alt ? 150 : 100, enabled: true },
    ];
  }

  // Surplus stations -> reward renting bikes out
  if (bikes >= 17) {
    return [{ action: 'rent', points: alt ? 250 : 300, enabled: true }];
  }
  if (bikes >= 11) {
    return [{ action: 'rent', points: alt ? 150 : 200, enabled: true }];
  }

  // Deficit stations -> reward returning bikes in
  if (bikes <= 2) {
    return [{ action: 'return', points: alt ? 250 : 300, enabled: true }];
  }
  if (bikes <= 4) {
    return [{ action: 'return', points: alt ? 150 : 200, enabled: true }];
  }

  // Balanced stock (5~10 bikes): mix of neutral stations and mild single-direction incentives
  if (balancedNeutralStations.has(station.id) || (stationHash(station.id) % 5) < 2) {
    return [];
  }

  return bikes >= 8
    ? [{ action: 'rent', points: 100, enabled: true }]
    : [{ action: 'return', points: 100, enabled: true }];
}

function subscribeToDemoStations(receive: Parameters<Subscribe>[0]) {
  const epoch = Date.now();
  const startedAt = performance.now();
  let timer: ReturnType<typeof setTimeout>;
  let lastPeriod = -1;
  let cachedStations: readonly LiveStation[] = stations;

  function publish() {
    const serverTime = epoch + performance.now() - startedAt;
    const period = Math.floor(serverTime / refreshInterval);
    const mileageRefreshAt = (period + 1) * refreshInterval;
    if (period !== lastPeriod) {
      lastPeriod = period;
      cachedStations = stations.map((station) => ({ ...station, mileage: rulesForStation(station, period) }));
    }
    receive({
      serverTime,
      mileageRefreshAt,
      stations: cachedStations,
    });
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

type FeedFrame = { snapshot: StationSnapshot; receivedAt: number };
type StationFeedValue = { stations: readonly LiveStation[]; refresh: MileageRefresh };
const checkingRefresh: MileageRefresh = { status: 'checking' };
const readyRefresh: MileageRefresh = { status: 'ready', remainingSeconds: 0 };
const refreshingState: MileageRefresh = { status: 'refreshing' };

const stationFeedContextHost = globalThis as typeof globalThis & {
  __modutaStationFeedContext?: ReactContext<StationFeedValue>;
  __modutaStationFrameContext?: ReactContext<FeedFrame | undefined>;
};
const Context = (stationFeedContextHost.__modutaStationFeedContext ??= createContext<StationFeedValue>({
  stations,
  refresh: checkingRefresh,
}));
const FrameContext = (stationFeedContextHost.__modutaStationFrameContext ??= createContext<FeedFrame | undefined>(undefined));

export function StationFeedProvider({ children, subscribe = subscribeToDemoStations }: { children: ReactNode; subscribe?: Subscribe }) {
  const [frame, setFrame] = useState<FeedFrame>();
  const [status, setStatus] = useState<MileageRefresh['status']>('checking');

  useEffect(() => subscribe((snapshot) => {
    if (!Number.isFinite(snapshot.serverTime)) return;
    const receivedAt = performance.now();
    setFrame((current) => {
      if (current && current.snapshot.serverTime > snapshot.serverTime) return current;
      setStatus(mileageRefresh(snapshot, 0).status);
      return { snapshot, receivedAt };
    });
  }), [subscribe]);

  // Transition shared refresh status only at expiration boundaries (mileageRefreshAt or snapshotMaxAge), avoiding 1-second re-renders.
  useEffect(() => {
    if (!frame) return;
    const { snapshot, receivedAt } = frame;
    if (mileageRefresh(snapshot, 0).status !== 'ready') return;
    const remaining = snapshot.mileageRefreshAt - snapshot.serverTime;
    const nextBoundaryMs = Math.max(0, Math.min(remaining, snapshotMaxAge) + 50);
    const timer = setTimeout(() => {
      const elapsed = Math.max(0, performance.now() - receivedAt);
      setStatus(mileageRefresh(snapshot, elapsed).status);
    }, nextBoundaryMs);
    return () => clearTimeout(timer);
  }, [frame]);

  const currentStations = frame?.snapshot.stations ?? stations;
  const stableRefresh = status === 'ready' ? readyRefresh : status === 'refreshing' ? refreshingState : checkingRefresh;

  // Keep feed value referentially stable so the map and markers never re-render on 1-second timer ticks.
  const value = useMemo<StationFeedValue>(
    () => ({ stations: currentStations, refresh: stableRefresh }),
    [currentStations, stableRefresh],
  );

  return (
    <FrameContext.Provider value={frame}>
      <Context.Provider value={value}>{children}</Context.Provider>
    </FrameContext.Provider>
  );
}

export function useStationFeed() {
  return useContext(Context);
}

export function useMileageCountdown(): MileageRefresh {
  const frame = useContext(FrameContext);
  const [clock, setClock] = useState(() => performance.now());

  useEffect(() => {
    const timer = setInterval(() => setClock(performance.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const elapsed = frame ? Math.max(0, clock - frame.receivedAt) : 0;
  return mileageRefresh(frame?.snapshot, elapsed);
}

export function mileageOffers(station: LiveStation, refresh: MileageRefresh) {
  if (refresh.status !== 'ready') return [];
  const valid = (station.mileage ?? []).filter((rule) => rule.enabled && Number.isFinite(rule.points) && rule.points > 0);
  if (!valid.length) return [];

  const byAction = new Map<'rent' | 'return', MileageRule>();
  for (const rule of valid) {
    const existing = byAction.get(rule.action);
    if (!existing || rule.points > existing.points) byAction.set(rule.action, rule);
  }

  // Sort highest points first so map markers using offers[0] highlight the primary incentive.
  return [...byAction.values()]
    .sort((a, b) => b.points - a.points || (a.action === 'rent' ? -1 : 1))
    .map((rule) => ({
      action: rule.action,
      points: rule.points,
      label: (rule.action === 'rent' ? '대여' : '반납') + ' +' + rule.points.toLocaleString('ko-KR') + 'P',
    }));
}

export type MileageOffer = ReturnType<typeof mileageOffers>[number];

export type MileageSummary = {
  targetType: MileageTargetType;
  rentPoints: number;
  returnPoints: number;
  offers: readonly MileageOffer[];
};

export function mileageSummary(station: LiveStation, refresh: MileageRefresh): MileageSummary {
  const offers = mileageOffers(station, refresh);
  const rentPoints = offers.find((offer) => offer.action === 'rent')?.points ?? 0;
  const returnPoints = offers.find((offer) => offer.action === 'return')?.points ?? 0;
  const targetType: MileageTargetType =
    rentPoints > 0 && returnPoints > 0 ? 'BOTH'
      : rentPoints > 0 ? 'RENT'
        : returnPoints > 0 ? 'RETURN'
          : 'NONE';

  return { targetType, rentPoints, returnPoints, offers };
}
