import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Context as ReactContext, type ReactNode } from 'react';
import { DEFAULT_REPORT_TENANT_CODE, REPORT_TENANT_OPTIONS } from '@/features/report/tenants';
import { getStationMap, isStationApiConfigured } from '@/features/station/api';
import { getStationErrorMessage, isTenantRemovedError } from '@/features/station/errors';
import { getDefaultBoundsForTenant, toLiveStationFromPublicSummary } from '@/features/station/mappers';
import type { PublicStationSummary, StationMapBounds, StationMapCluster, StationTenantGuide } from '@/features/station/types';
import { stations, type Station } from './data';

export type MileageRule = { action: 'rent' | 'return'; points: number; enabled: boolean };
export type LiveStation = Station & {
  mileage?: readonly MileageRule[];
  remoteStation?: PublicStationSummary;
};

export type RemoteStationMapState = {
  loading: boolean;
  error: string;
  mode: 'POINTS' | 'CLUSTERS';
  clusters: readonly StationMapCluster[];
  tenantGuide: StationTenantGuide;
  hasReturnStation: boolean;
};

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

  if (station.id === 'seoul-gangnam' || station.id === 'daejeon-station') {
    return [{ action: 'return', points: alt ? 350 : 400, enabled: true }];
  }
  if (station.id === 'seoul-yeouinaru' || station.id === 'seoul-hongdae' || station.id === 'daejeon-expo') {
    return [{ action: 'rent', points: alt ? 250 : 300, enabled: true }];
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
type StationFeedValue = {
  stations: readonly LiveStation[];
  refresh: MileageRefresh;
  isRemoteMode: boolean;
  selectedTenantId: string;
  removedTenantIds: readonly string[];
  selectTenant: (tenantId: string) => void;
  markTenantRemoved: (tenantId: string) => void;
  updateRemoteBounds: (bounds: StationMapBounds) => void;
  refreshRemoteMap: () => void;
  remoteMapState: RemoteStationMapState;
};
const checkingRefresh: MileageRefresh = { status: 'checking' };
const readyRefresh: MileageRefresh = { status: 'ready', remainingSeconds: 0 };
const refreshingState: MileageRefresh = { status: 'refreshing' };
const defaultRemoteMapState: RemoteStationMapState = {
  loading: false,
  error: '',
  mode: 'POINTS',
  clusters: [],
  tenantGuide: 'NORMAL',
  hasReturnStation: true,
};

const stationFeedContextHost = globalThis as typeof globalThis & {
  __modutaStationFeedContext?: ReactContext<StationFeedValue>;
  __modutaStationFrameContext?: ReactContext<FeedFrame | undefined>;
};
const Context = (stationFeedContextHost.__modutaStationFeedContext ??= createContext<StationFeedValue>({
  stations,
  refresh: checkingRefresh,
  isRemoteMode: false,
  selectedTenantId: DEFAULT_REPORT_TENANT_CODE,
  removedTenantIds: [],
  selectTenant: () => undefined,
  markTenantRemoved: () => undefined,
  updateRemoteBounds: () => undefined,
  refreshRemoteMap: () => undefined,
  remoteMapState: defaultRemoteMapState,
}));
const FrameContext = (stationFeedContextHost.__modutaStationFrameContext ??= createContext<FeedFrame | undefined>(undefined));

export function StationFeedProvider({ children, subscribe = subscribeToDemoStations }: { children: ReactNode; subscribe?: Subscribe }) {
  const isRemoteMode = isStationApiConfigured();
  const [frame, setFrame] = useState<FeedFrame>();
  const [status, setStatus] = useState<MileageRefresh['status']>('checking');
  const [selectedTenantId, setSelectedTenantId] = useState<string>(DEFAULT_REPORT_TENANT_CODE);
  const [removedTenantIds, setRemovedTenantIds] = useState<string[]>([]);
  const [remoteBounds, setRemoteBounds] = useState<StationMapBounds>(() =>
    getDefaultBoundsForTenant(DEFAULT_REPORT_TENANT_CODE),
  );
  const [remoteStations, setRemoteStations] = useState<readonly LiveStation[]>([]);
  const [remoteMapState, setRemoteMapState] = useState<RemoteStationMapState>({
    ...defaultRemoteMapState,
    loading: isRemoteMode,
  });
  const [remoteReloadSeq, setRemoteReloadSeq] = useState(0);
  const mapRequestSeqRef = useRef(0);

  useEffect(() => {
    if (isRemoteMode) return;
    return subscribe((snapshot) => {
      if (!Number.isFinite(snapshot.serverTime)) return;
      const receivedAt = performance.now();
      setFrame((current) => {
        if (current && current.snapshot.serverTime > snapshot.serverTime) return current;
        setStatus(mileageRefresh(snapshot, 0).status);
        return { snapshot, receivedAt };
      });
    });
  }, [isRemoteMode, subscribe]);

  // Transition shared refresh status only at expiration boundaries (mileageRefreshAt or snapshotMaxAge), avoiding 1-second re-renders.
  useEffect(() => {
    if (isRemoteMode || !frame) return;
    const { snapshot, receivedAt } = frame;
    if (mileageRefresh(snapshot, 0).status !== 'ready') return;
    const remaining = snapshot.mileageRefreshAt - snapshot.serverTime;
    const nextBoundaryMs = Math.max(0, Math.min(remaining, snapshotMaxAge) + 50);
    const timer = setTimeout(() => {
      const elapsed = Math.max(0, performance.now() - receivedAt);
      setStatus(mileageRefresh(snapshot, elapsed).status);
    }, nextBoundaryMs);
    return () => clearTimeout(timer);
  }, [isRemoteMode, frame]);

  const markTenantRemoved = useCallback(
    (tenantId: string) => {
      mapRequestSeqRef.current += 1;
      setRemovedTenantIds((prev) => {
        const nextRemoved = prev.includes(tenantId) ? prev : [...prev, tenantId];
        if (tenantId === selectedTenantId) {
          setRemoteStations([]);
          const fallbackTenant = REPORT_TENANT_OPTIONS.find(
            (opt) => !nextRemoved.includes(opt.code),
          )?.code;
          if (fallbackTenant) {
            setSelectedTenantId(fallbackTenant);
            setRemoteBounds(getDefaultBoundsForTenant(fallbackTenant));
            setRemoteMapState({ ...defaultRemoteMapState, loading: true });
          } else {
            setRemoteMapState({
              loading: false,
              error: '운영이 종료되어 철거된 지자체예요. 이전 이용 내역은 내역 화면에서 확인할 수 있어요.',
              mode: 'POINTS',
              clusters: [],
              tenantGuide: 'ENDED_RETURN_ONLY',
              hasReturnStation: false,
            });
          }
        }
        return nextRemoved;
      });
    },
    [selectedTenantId],
  );

  useEffect(() => {
    if (!isRemoteMode) return;
    if (removedTenantIds.includes(selectedTenantId)) return;
    let active = true;
    const seq = ++mapRequestSeqRef.current;

    getStationMap(selectedTenantId, remoteBounds)
      .then((res) => {
        if (!active || mapRequestSeqRef.current !== seq) return;
        if (res.mode === 'CLUSTERS') {
          setRemoteStations([]);
          setRemoteMapState({
            loading: false,
            error: '',
            mode: 'CLUSTERS',
            clusters: res.data,
            tenantGuide: res.page.tenantGuide,
            hasReturnStation: res.page.hasReturnStation,
          });
        } else {
          setRemoteStations(res.data.map(toLiveStationFromPublicSummary));
          setRemoteMapState({
            loading: false,
            error: '',
            mode: 'POINTS',
            clusters: [],
            tenantGuide: res.page.tenantGuide,
            hasReturnStation: res.page.hasReturnStation,
          });
        }
      })
      .catch((err) => {
        if (!active || mapRequestSeqRef.current !== seq) return;
        if (isTenantRemovedError(err)) {
          markTenantRemoved(selectedTenantId);
          return;
        }
        setRemoteStations([]);
        setRemoteMapState((prev) => ({
          ...prev,
          loading: false,
          error: getStationErrorMessage(err),
          clusters: [],
        }));
      });

    return () => {
      active = false;
    };
  }, [isRemoteMode, selectedTenantId, remoteBounds, removedTenantIds, remoteReloadSeq, markTenantRemoved]);

  const selectTenant = useCallback(
    (tenantId: string) => {
      if (tenantId === selectedTenantId || removedTenantIds.includes(tenantId)) return;
      mapRequestSeqRef.current += 1;
      setRemoteStations([]);
      setRemoteBounds(getDefaultBoundsForTenant(tenantId));
      setRemoteMapState({
        ...defaultRemoteMapState,
        loading: true,
      });
      setSelectedTenantId(tenantId);
    },
    [selectedTenantId, removedTenantIds],
  );

  const updateRemoteBounds = useCallback(
    (nextBounds: StationMapBounds) => {
      if (!isRemoteMode || removedTenantIds.includes(selectedTenantId)) return;
      setRemoteBounds((prev) => {
        if (
          Math.abs(prev.south - nextBounds.south) < 0.0005 &&
          Math.abs(prev.north - nextBounds.north) < 0.0005 &&
          Math.abs(prev.west - nextBounds.west) < 0.0005 &&
          Math.abs(prev.east - nextBounds.east) < 0.0005
        ) {
          return prev;
        }
        return nextBounds;
      });
    },
    [isRemoteMode, removedTenantIds, selectedTenantId],
  );

  const refreshRemoteMap = useCallback(() => {
    if (!isRemoteMode || removedTenantIds.includes(selectedTenantId)) return;
    setRemoteMapState((prev) => ({ ...prev, loading: true, error: '' }));
    setRemoteReloadSeq((seq) => seq + 1);
  }, [isRemoteMode, removedTenantIds, selectedTenantId]);

  const currentStations = isRemoteMode ? remoteStations : (frame?.snapshot.stations ?? stations);
  const stableRefresh = status === 'ready' ? readyRefresh : status === 'refreshing' ? refreshingState : checkingRefresh;

  // Keep feed value referentially stable so the map and markers never re-render on 1-second timer ticks.
  const value = useMemo<StationFeedValue>(
    () => ({
      stations: currentStations,
      refresh: stableRefresh,
      isRemoteMode,
      selectedTenantId,
      removedTenantIds,
      selectTenant,
      markTenantRemoved,
      updateRemoteBounds,
      refreshRemoteMap,
      remoteMapState,
    }),
    [
      currentStations,
      stableRefresh,
      isRemoteMode,
      selectedTenantId,
      removedTenantIds,
      selectTenant,
      markTenantRemoved,
      updateRemoteBounds,
      refreshRemoteMap,
      remoteMapState,
    ],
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
  offers: readonly MileageOffer[];
};

export function mileageSummary(station: LiveStation, refresh: MileageRefresh): MileageSummary {
  const offers = mileageOffers(station, refresh);
  const active = offers[0];
  const rentPoints = active?.action === 'rent' ? active.points : 0;
  const returnPoints = active?.action === 'return' ? active.points : 0;

  return { rentPoints, returnPoints, offers };
}
