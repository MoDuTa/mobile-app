import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { stations, type Station } from './data';

export type MileageRule = { action: 'rent' | 'return'; points: number; enabled: boolean };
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

const refreshInterval = 15 * 60_000;
const snapshotMaxAge = 90_000;

const balancedNeutralStations = new Set([
  'seoul-gongdeok',
  'seoul-bulgwang',
  'seoul-gyodae',
  'daejeon-seodaejeon',
  'suncheon-lake',
  'wonju-hangji',
]);

function stationHash(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) % 997;
  return hash;
}

// A station rewards either renting (surplus) or returning (deficit) at a time, never both simultaneously.
function rulesForStation(station: Station, period: number): readonly MileageRule[] | undefined {
  if (station.stale || station.bikes === null) return undefined;

  const alt = (period + stationHash(station.id)) % 2 === 1;
  const bikes = station.bikes;

  if (station.id === 'forest') {
    return [{ action: 'return', points: alt ? 350 : 500, enabled: true }];
  }
  if (station.id === 'square') {
    return [{ action: 'return', points: alt ? 300 : 400, enabled: true }];
  }
  if (station.id === 'central') {
    return [{ action: 'rent', points: alt ? 250 : 300, enabled: true }];
  }
  if (station.id === 'seoul-gangnam' || station.id === 'daejeon-station') {
    return [{ action: 'return', points: alt ? 350 : 400, enabled: true }];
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

  // Balanced stock (5~10 bikes): either no bonus or a single mild directional incentive
  if (balancedNeutralStations.has(station.id)) {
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

  function publish() {
    const serverTime = epoch + performance.now() - startedAt;
    const period = Math.floor(serverTime / refreshInterval);
    const mileageRefreshAt = (period + 1) * refreshInterval;
    receive({
      serverTime,
      mileageRefreshAt,
      stations: stations.map((station) => ({ ...station, mileage: rulesForStation(station, period) })),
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
  const valid = (station.mileage ?? []).filter((rule) => rule.enabled && Number.isFinite(rule.points) && rule.points > 0);
  if (!valid.length) return [];
  // Guarantee a station never surfaces simultaneous rent and return bonuses.
  const primary = valid.reduce((best, rule) => rule.points > best.points ? rule : best, valid[0]);
  return [{
    action: primary.action,
    points: primary.points,
    label: (primary.action === 'rent' ? '대여' : '반납') + ' +' + primary.points.toLocaleString('ko-KR') + 'P',
  }];
}

export type MileageOffer = ReturnType<typeof mileageOffers>[number];

export type MileageSummary = {
  rentPoints: number;
  returnPoints: number;
  statusLabel: string;
  offers: readonly MileageOffer[];
};

export function mileageSummary(station: LiveStation, refresh: MileageRefresh): MileageSummary {
  const offers = mileageOffers(station, refresh);
  const active = offers[0];
  const rentPoints = active?.action === 'rent' ? active.points : 0;
  const returnPoints = active?.action === 'return' ? active.points : 0;

  let statusLabel = '적정 재고';
  if (station.stale || station.bikes === null) {
    statusLabel = '재고 확인 중';
  } else if (rentPoints >= 250) {
    statusLabel = '매우 포화 · 대여 추천';
  } else if (rentPoints > 0) {
    statusLabel = '재고 여유 · 대여 적립';
  } else if (returnPoints >= 250) {
    statusLabel = '매우 부족 · 반납 추천';
  } else if (returnPoints > 0) {
    statusLabel = '재고 부족 · 반납 적립';
  }

  return { rentPoints, returnPoints, statusLabel, offers };
}
