import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { seoulCenter, type MapCoordinate } from './map-camera';
import { MapCanvasFallback } from './map-canvas-fallback';
import type { MapCanvasProps, MapCanvasRef } from './map-canvas-types';
import {
  clusterStationsForZoom,
  computeRegionStationCounts,
  computeVisibleNationalBrands,
  getNaverMapClientId,
  initialMapZoom,
  maxMapZoom,
  minMapZoom,
  nationalZoomThreshold,
  southKoreaExtent,
  type MapBounds,
} from './naver-map-config';
import { brandForTenant, type RegionalBrand } from './regional-brands';
import { mileageSummary } from './station-feed';

type NaverLatLng = { lat: () => number; lng: () => number };
type NaverBounds = { getSW: () => NaverLatLng; getNE: () => NaverLatLng };
type NaverMarker = { setMap: (map: NaverMapInstance | null) => void };
type NaverListener = unknown;
type NaverMapInstance = {
  getZoom: () => number;
  getCenter: () => NaverLatLng;
  getBounds: () => NaverBounds;
  morph: (coord: NaverLatLng, zoom?: number, transition?: { duration?: number }) => void;
  destroy?: () => void;
};
type NaverMapsNamespace = {
  LatLng: new (lat: number, lng: number) => NaverLatLng;
  LatLngBounds: new (sw: NaverLatLng, ne: NaverLatLng) => NaverBounds;
  Point: new (x: number, y: number) => unknown;
  Map: new (el: HTMLElement, options: Record<string, unknown>) => NaverMapInstance;
  Marker: new (options: Record<string, unknown>) => NaverMarker;
  BicycleLayer: new () => { setMap: (map: NaverMapInstance | null) => void };
  Event: {
    addListener: (target: unknown, eventName: string, handler: () => void) => NaverListener;
    removeListener: (listener: NaverListener) => void;
  };
};

declare global {
  interface Window {
    naver?: { maps?: NaverMapsNamespace };
    navermap_authFailure?: () => void;
  }
}

let scriptPromise: Promise<NaverMapsNamespace> | null = null;
let authFailedFlag = false;

function loadNaverMapsScript(clientId: string): Promise<NaverMapsNamespace> {
  if (typeof window === 'undefined') return Promise.reject(new Error('SSR'));
  if (authFailedFlag) return Promise.reject(new Error('auth-failed'));
  if (window.naver?.maps?.Map) return Promise.resolve(window.naver.maps);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<NaverMapsNamespace>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-naver-maps="true"]');
    const script = existing ?? document.createElement('script');
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timeout);
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
    };

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      script.remove();
      reject(error);
    };

    const handleLoad = () => {
      if (settled) return;
      if (window.naver?.maps?.Map && !authFailedFlag) {
        settled = true;
        cleanup();
        resolve(window.naver.maps);
      } else {
        fail(new Error('naver-maps-missing'));
      }
    };

    const handleError = () => {
      fail(new Error('script-error'));
    };

    const timeout = window.setTimeout(() => {
      fail(new Error('script-timeout'));
    }, 6500);

    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);

    if (!existing) {
      script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(clientId)}`;
      script.async = true;
      script.defer = true;
      script.dataset.naverMaps = 'true';
      document.head.appendChild(script);
    } else if (window.naver?.maps?.Map && !authFailedFlag) {
      handleLoad();
    }
  });

  scriptPromise.catch(() => {
    scriptPromise = null;
  });

  return scriptPromise;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function resolveWebAssetUri(source: unknown): string {
  if (typeof source === 'string') return source;
  if (source && typeof source === 'object') {
    const record = source as { uri?: unknown; default?: unknown };
    if (typeof record.uri === 'string') return record.uri;
    if (typeof record.default === 'string') return record.default;
  }
  return '';
}

function buildNationalMarkerHtml(brand: RegionalBrand, count: number, compact: boolean): string {
  const logoUri = escapeHtml(resolveWebAssetUri(brand.logo));
  const emblemSize = compact ? 22 : 30;
  const radius = Math.round(emblemSize * 0.26);
  const pad = compact ? '3px 7px 3px 4px' : '5px 10px 5px 6px';
  const titleSize = compact ? 11.5 : 13.5;
  const gap = compact ? 5 : 7;

  return `<div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;user-select:none;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
    <div style="display:flex;align-items:center;gap:${gap}px;background:#FFFFFF;border:1.8px solid ${brand.primary};border-radius:${compact ? 13 : 16}px;padding:${pad};box-shadow:0 4px 12px rgba(18,46,40,.18);white-space:nowrap;">
      <div style="width:${emblemSize}px;height:${emblemSize}px;border-radius:${radius}px;overflow:hidden;border:1px solid rgba(18,46,40,.12);background:#FFFFFF;flex-shrink:0;">
        <img src="${logoUri}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" />
      </div>
      <div style="display:flex;flex-direction:column;line-height:1.15;">
        <span style="font-size:${titleSize}px;font-weight:700;color:${brand.ink};letter-spacing:-0.3px;">${escapeHtml(brand.brandName)}</span>
        <span style="display:flex;align-items:center;gap:4px;font-size:10.5px;color:#52675E;margin-top:1px;">
          <span>${escapeHtml(brand.cityShort)}</span>
          <span style="width:3px;height:3px;border-radius:50%;background:${brand.primary};opacity:0.65;display:inline-block;"></span>
          <span style="color:${brand.primary};font-weight:700;font-variant-numeric:tabular-nums;">${count}곳</span>
        </span>
      </div>
    </div>
    <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:7px solid ${brand.primary};margin-top:-1px;"></div>
    <div style="width:8px;height:8px;border-radius:50%;background:${brand.primary};border:1.5px solid #FFFFFF;margin-top:1px;box-shadow:0 1px 3px rgba(0,0,0,.22);"></div>
  </div>`;
}

function buildClusterMarkerHtml(
  brand: RegionalBrand,
  count: number,
  mixedTenants: boolean,
  maxPoints: number,
  maxAction: 'rent' | 'return',
): string {
  const logoUri = escapeHtml(resolveWebAssetUri(brand.logo));
  const isReturn = maxAction === 'return';
  const badgeHtml = maxPoints > 0
    ? `<div style="border-radius:11px;border:1px solid ${isReturn ? '#B8D5E6' : '#F0D89A'};background:${isReturn ? '#E9F4FB' : '#FFF1D9'};color:${isReturn ? '#245B79' : '#8A500C'};padding:1.5px 6px;font-size:10.5px;font-weight:700;line-height:14px;white-space:nowrap;box-shadow:0 1px 4px rgba(18,46,40,.12);font-variant-numeric:tabular-nums;">최대 +${maxPoints}P</div>`
    : '<div style="height:18px;"></div>';

  return `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;user-select:none;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
    ${badgeHtml}
    <div style="min-width:58px;height:32px;border-radius:16px;padding:0 8px 0 4px;display:flex;align-items:center;justify-content:center;gap:5px;background:${brand.softBg};border:1.8px solid ${brand.primary};box-shadow:0 2px 7px rgba(18,46,40,.16);white-space:nowrap;">
      <div style="width:20px;height:20px;border-radius:5px;overflow:hidden;border:1px solid rgba(18,46,40,.12);background:#FFFFFF;flex-shrink:0;">
        <img src="${logoUri}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" />
      </div>
      <span style="font-size:12.5px;font-weight:700;color:${brand.ink};font-variant-numeric:tabular-nums;">${count}곳</span>
    </div>
    <div style="border-radius:7px;border:1px solid ${brand.primary}55;background:${brand.softBg};color:${brand.ink};padding:1px 5px;font-size:9.5px;font-weight:700;line-height:12px;white-space:nowrap;box-shadow:0 1px 3px rgba(18,46,40,.12);">
      ${escapeHtml(brand.brandName)}${mixedTenants ? '+' : ''}
    </div>
  </div>`;
}

function buildStationMarkerHtml(
  brand: RegionalBrand,
  bikes: number | null,
  hasStock: boolean,
  selected: boolean,
  badgeLabel?: string,
  isReturnBadge?: boolean,
): string {
  const logoUri = escapeHtml(resolveWebAssetUri(brand.logo));
  const accent = brand.primary;
  const pillBg = selected ? accent : '#FFFFFF';
  const pillBorder = selected ? '2px solid #FFFFFF' : hasStock ? `1.6px solid ${accent}` : '1.2px solid #CBD8D0';
  const textColor = selected ? '#FFFFFF' : hasStock ? accent : '#52675E';
  const emblemOpacity = !hasStock && !selected ? '0.48' : '1';
  const tagBg = selected ? accent : '#FFFFFF';
  const tagBorder = selected ? '#FFFFFF' : `${accent}66`;
  const tagColor = selected ? '#FFFFFF' : brand.ink;
  const badgeHtml = badgeLabel
    ? `<div style="border-radius:11px;border:1px solid ${isReturnBadge ? '#B8D5E6' : '#F0D89A'};background:${isReturnBadge ? '#E9F4FB' : '#FFF1D9'};color:${isReturnBadge ? '#245B79' : '#8A500C'};padding:2px 7px;font-size:10.5px;font-weight:700;line-height:14px;white-space:nowrap;box-shadow:0 1px 4px rgba(18,46,40,.12);font-variant-numeric:tabular-nums;">${escapeHtml(badgeLabel)}</div>`
    : '<div style="height:18px;"></div>';

  return `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;user-select:none;transform:${selected ? 'scale(1.06)' : 'scale(1)'};transition:transform 160ms ease;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
    ${badgeHtml}
    <div style="min-width:54px;height:32px;border-radius:16px;padding:0 9px 0 4px;display:flex;align-items:center;justify-content:center;gap:5px;background:${pillBg};border:${pillBorder};box-shadow:0 2px 8px rgba(18,46,40,${selected ? '.24' : '.16'});white-space:nowrap;">
      <div style="width:22px;height:22px;border-radius:6px;overflow:hidden;border:1px solid rgba(18,46,40,.12);background:#FFFFFF;flex-shrink:0;opacity:${emblemOpacity};">
        <img src="${logoUri}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" />
      </div>
      <span style="font-size:14.5px;font-weight:700;color:${textColor};font-variant-numeric:tabular-nums;">${bikes ?? '–'}</span>
    </div>
    <div style="border-radius:7px;border:1px solid ${tagBorder};background:${tagBg};color:${tagColor};padding:1px 5px;font-size:9.5px;font-weight:700;line-height:12px;white-space:nowrap;box-shadow:0 1px 3px rgba(18,46,40,.12);">
      ${escapeHtml(brand.brandName)}
    </div>
  </div>`;
}

function buildLocationMarkerHtml(stale: boolean): string {
  return `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
    <div style="width:30px;height:30px;border-radius:50%;background:rgba(44,110,186,0.22);display:flex;align-items:center;justify-content:center;">
      <div style="width:14px;height:14px;border-radius:50%;border:2px solid #FFFFFF;background:#266CB2;"></div>
    </div>
    <div style="font-size:11px;font-weight:600;color:#184D7C;background:#FFFFFF;padding:1px 5px;border-radius:5px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.12);">
      ${stale ? '최근 확인 위치' : '내 위치'}
    </div>
  </div>`;
}

export const MapCanvas = forwardRef<MapCanvasRef, MapCanvasProps>(function WebNaverMapCanvas(props, ref) {
  const {
    stations,
    refresh,
    selectedId,
    location,
    locationStale,
    reducedMotion,
    onSelectStation,
    onClearSelection,
    onZoomStateChange,
    onNotice,
  } = props;

  const clientId = getNaverMapClientId();
  const [useFallback, setUseFallback] = useState(() => !clientId || authFailedFlag);
  const [mapReady, setMapReady] = useState(false);
  const [zoom, setZoom] = useState(initialMapZoom);
  const [bounds, setBounds] = useState<MapBounds>();

  const containerRef = useRef<ComponentRef<typeof View>>(null);
  const fallbackRef = useRef<MapCanvasRef>(null);
  const pendingMoveRef = useRef<{ coordinate: MapCoordinate; targetZoom?: number } | null>(null);
  const mapRef = useRef<NaverMapInstance | null>(null);
  const nsRef = useRef<NaverMapsNamespace | null>(null);
  const markersRef = useRef<NaverMarker[]>([]);
  const locationMarkerRef = useRef<NaverMarker | null>(null);
  const onClearRef = useRef(onClearSelection);
  const onSelectRef = useRef(onSelectStation);
  const onNoticeRef = useRef(onNotice);

  useEffect(() => {
    onClearRef.current = onClearSelection;
    onSelectRef.current = onSelectStation;
    onNoticeRef.current = onNotice;
  }, [onClearSelection, onNotice, onSelectStation]);

  useEffect(() => {
    if (useFallback) return;
    onZoomStateChange({
      zoom,
      canZoomIn: zoom < maxMapZoom - 0.05,
      canZoomOut: zoom > minMapZoom + 0.05,
    });
  }, [onZoomStateChange, useFallback, zoom]);

  const moveCamera = useCallback((coordinate: MapCoordinate, targetZoom?: number) => {
    const map = mapRef.current;
    const ns = nsRef.current;
    if (!map || !ns) {
      pendingMoveRef.current = { coordinate, targetZoom };
      return;
    }
    pendingMoveRef.current = null;
    const clampedZoom = Math.max(minMapZoom, Math.min(maxMapZoom, Math.round(targetZoom ?? map.getZoom())));
    map.morph(new ns.LatLng(coordinate.latitude, coordinate.longitude), clampedZoom, {
      duration: reducedMotion ? 0 : 280,
    });
  }, [reducedMotion]);

  useImperativeHandle(ref, () => ({
    zoomBy: (delta: number) => {
      if (useFallback) {
        fallbackRef.current?.zoomBy(delta);
        return;
      }
      const map = mapRef.current;
      const ns = nsRef.current;
      if (!map || !ns) return;
      const currentZoom = map.getZoom();
      const nextZoom = Math.max(minMapZoom, Math.min(maxMapZoom, currentZoom + (delta > 0 ? 1 : -1)));
      map.morph(map.getCenter(), nextZoom, { duration: reducedMotion ? 0 : 240 });
    },
    moveTo: (coordinate: MapCoordinate, targetZoom?: number) => {
      if (useFallback) {
        pendingMoveRef.current = null;
        fallbackRef.current?.moveTo(coordinate, targetZoom);
        return;
      }
      moveCamera(coordinate, targetZoom ?? 14);
    },
  }), [moveCamera, reducedMotion, useFallback]);

  useEffect(() => {
    if (!useFallback || !pendingMoveRef.current) return;
    const pending = pendingMoveRef.current;
    pendingMoveRef.current = null;
    fallbackRef.current?.moveTo(pending.coordinate, pending.targetZoom);
  }, [useFallback]);

  useEffect(() => {
    if (useFallback || !clientId || typeof window === 'undefined') return;
    let disposed = false;
    const listeners: NaverListener[] = [];

    const prevAuthHandler = window.navermap_authFailure;
    window.navermap_authFailure = () => {
      authFailedFlag = true;
      onNoticeRef.current?.('네이버 지도 웹 도메인(Web 서비스 URL) 등록 전이어서 기본 지도로 표시해요.');
      window.setTimeout(() => {
        if (!disposed) setUseFallback(true);
      }, 0);
    };

    void loadNaverMapsScript(clientId)
      .then((ns) => {
        if (disposed || authFailedFlag) return;
        const el = containerRef.current as unknown as HTMLElement | null;
        if (!el) return;

        nsRef.current = ns;
        const maxBounds = new ns.LatLngBounds(
          new ns.LatLng(southKoreaExtent.south, southKoreaExtent.west),
          new ns.LatLng(southKoreaExtent.north, southKoreaExtent.east),
        );

        const pendingMove = pendingMoveRef.current;
        pendingMoveRef.current = null;
        const startCenter = pendingMove?.coordinate ?? seoulCenter;
        const startZoom = pendingMove?.targetZoom !== undefined
          ? Math.max(minMapZoom, Math.min(maxMapZoom, Math.round(pendingMove.targetZoom)))
          : Math.round(initialMapZoom);

        const map = new ns.Map(el, {
          center: new ns.LatLng(startCenter.latitude, startCenter.longitude),
          zoom: startZoom,
          minZoom: minMapZoom,
          maxZoom: maxMapZoom,
          maxBounds,
          zoomControl: false,
          mapTypeControl: false,
          scaleControl: false,
          mapDataControl: false,
          logoControl: true,
        });

        const bicycleLayer = new ns.BicycleLayer();
        bicycleLayer.setMap(map);

        mapRef.current = map;
        window.requestAnimationFrame(() => {
          if (!disposed) window.dispatchEvent(new Event('resize'));
        });

        const syncViewport = () => {
          if (disposed) return;
          const b = map.getBounds();
          const sw = b.getSW();
          const ne = b.getNE();
          setZoom(map.getZoom());
          setBounds({ south: sw.lat(), west: sw.lng(), north: ne.lat(), east: ne.lng() });
        };

        listeners.push(
          ns.Event.addListener(map, 'idle', syncViewport),
          ns.Event.addListener(map, 'zoom_changed', () => {
            if (!disposed) setZoom(map.getZoom());
          }),
          ns.Event.addListener(map, 'click', () => onClearRef.current()),
        );

        syncViewport();
        setMapReady(true);
      })
      .catch(() => {
        if (!disposed) setUseFallback(true);
      });

    return () => {
      disposed = true;
      window.navermap_authFailure = prevAuthHandler;
      const ns = nsRef.current;
      if (ns && !authFailedFlag) {
        for (const listener of listeners) {
          try { ns.Event.removeListener(listener); } catch { /* ignore SDK teardown errors */ }
        }
      }
      for (const marker of markersRef.current) {
        try { marker.setMap(null); } catch { /* ignore */ }
      }
      markersRef.current = [];
      try { locationMarkerRef.current?.setMap(null); } catch { /* ignore */ }
      locationMarkerRef.current = null;
      if (!authFailedFlag) {
        try { mapRef.current?.destroy?.(); } catch { /* ignore */ }
      }
      mapRef.current = null;
      setMapReady(false);
    };
  }, [clientId, useFallback]);

  const regionStationCounts = useMemo(() => computeRegionStationCounts(stations), [stations]);
  const isNationalView = zoom < nationalZoomThreshold;
  const compactNational = zoom < 7.5;

  const nationalMarkers = useMemo(
    () => (isNationalView ? computeVisibleNationalBrands(zoom, regionStationCounts, bounds) : []),
    [bounds, isNationalView, regionStationCounts, zoom],
  );

  const stationGroups = useMemo(
    () => (isNationalView ? [] : clusterStationsForZoom(stations, zoom, refresh, bounds)),
    [bounds, isNationalView, refresh, stations, zoom],
  );

  useEffect(() => {
    const map = mapRef.current;
    const ns = nsRef.current;
    if (!mapReady || !map || !ns || useFallback || authFailedFlag) return;

    for (const marker of markersRef.current) {
      try { marker.setMap(null); } catch { /* ignore */ }
    }
    markersRef.current = [];

    const nextMarkers: NaverMarker[] = [];

    if (isNationalView) {
      for (const { brand, count } of nationalMarkers) {
        const marker = new ns.Marker({
          position: new ns.LatLng(brand.coordinate.latitude, brand.coordinate.longitude),
          map,
          zIndex: brand.priority,
          icon: {
            content: buildNationalMarkerHtml(brand, count, compactNational),
            anchor: new ns.Point(compactNational ? 54 : 66, compactNational ? 46 : 56),
          },
        });
        ns.Event.addListener(marker, 'click', () => {
          onClearRef.current();
          moveCamera(brand.coordinate, Math.round(brand.focusZoom));
        });
        nextMarkers.push(marker);
      }
    } else {
      for (const group of stationGroups) {
        if (group.stations.length > 1) {
          const clusterBrand = brandForTenant(group.dominantTenant);
          const marker = new ns.Marker({
            position: new ns.LatLng(group.coordinate.latitude, group.coordinate.longitude),
            map,
            zIndex: 15,
            icon: {
              content: buildClusterMarkerHtml(
                clusterBrand,
                group.stations.length,
                group.mixedTenants,
                group.maxPoints,
                group.maxAction,
              ),
              anchor: new ns.Point(44, 36),
            },
          });
          ns.Event.addListener(marker, 'click', () => {
            onClearRef.current();
            moveCamera(group.coordinate, Math.min(maxMapZoom, zoom + 2));
          });
          nextMarkers.push(marker);
          continue;
        }

        const [station] = group.stations;
        const summary = mileageSummary(station, refresh);
        const badgeOffer = summary.offers[0];
        const markerSelected = station.id === selectedId;
        const hasStock = !station.stale && (station.bikes ?? 0) > 0;
        const brand = brandForTenant(station.tenant);
        const marker = new ns.Marker({
          position: new ns.LatLng(station.latitude, station.longitude),
          map,
          zIndex: markerSelected ? 100 : 25,
          icon: {
            content: buildStationMarkerHtml(
              brand,
              station.bikes,
              hasStock,
              markerSelected,
              badgeOffer?.label,
              badgeOffer?.action === 'return',
            ),
            anchor: new ns.Point(44, 36),
          },
        });
        ns.Event.addListener(marker, 'click', () => onSelectRef.current(station.id));
        nextMarkers.push(marker);
      }
    }

    markersRef.current = nextMarkers;
  }, [compactNational, isNationalView, mapReady, moveCamera, nationalMarkers, refresh, selectedId, stationGroups, useFallback, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const ns = nsRef.current;
    if (!mapReady || !map || !ns || useFallback || authFailedFlag) return;

    try { locationMarkerRef.current?.setMap(null); } catch { /* ignore */ }
    locationMarkerRef.current = null;

    if (!location) return;
    locationMarkerRef.current = new ns.Marker({
      position: new ns.LatLng(location.latitude, location.longitude),
      map,
      zIndex: 5,
      clickable: false,
      icon: {
        content: buildLocationMarkerHtml(Boolean(locationStale)),
        anchor: new ns.Point(36, 15),
      },
    });
  }, [location, locationStale, mapReady, useFallback]);

  if (useFallback) {
    return <MapCanvasFallback ref={fallbackRef} {...props} />;
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <View ref={containerRef} style={styles.mapFill} />
    </View>
  );
});

const styles = StyleSheet.create({
  mapFill: { width: '100%', height: '100%' },
});
