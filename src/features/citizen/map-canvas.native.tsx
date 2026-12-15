import Constants, { ExecutionEnvironment } from 'expo-constants';
import type {
  Camera,
  NaverMapViewRef,
  Region,
} from '@mj-studio/react-native-naver-map';
import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, TurboModuleRegistry, View } from 'react-native';
import { koreaCenter, seoulCenter, type MapCoordinate } from './map-camera';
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
import { BrandEmblem, brandForTenant, RegionalLogoMarker } from './regional-brands';
import { mileageSummary } from './station-feed';
import { type } from './typography';
import { color, Copy } from './ui';

type NaverMapModule = typeof import('@mj-studio/react-native-naver-map');

let cachedNaverMapModule: NaverMapModule | null | undefined;

function getNativeNaverMapModule(): NaverMapModule | null {
  if (cachedNaverMapModule !== undefined) return cachedNaverMapModule;
  const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  if (isExpoGo) {
    cachedNaverMapModule = null;
    return null;
  }
  // Check non-enforcing lookup first so Expo Go / unbuilt binaries never throw on module evaluation.
  const hasNativeModule = TurboModuleRegistry.get('RNCNaverMapUtil') != null;
  if (!hasNativeModule) {
    cachedNaverMapModule = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedNaverMapModule = require('@mj-studio/react-native-naver-map') as NaverMapModule;
  } catch {
    cachedNaverMapModule = null;
  }
  return cachedNaverMapModule;
}

// Naver Mobile SDK uses a 512dp base tile scale (1 zoom level lower than 256px Web Mercator / VWorld).
const nativeZoomOffset = 1;
const toNativeZoom = (normalizedZoom: number) => normalizedZoom - nativeZoomOffset;
const fromNativeZoom = (nativeZoom: number) => nativeZoom + nativeZoomOffset;

function regionToBounds(region?: Region): MapBounds | undefined {
  if (!region) return undefined;
  return {
    south: region.latitude,
    west: region.longitude,
    north: region.latitude + region.latitudeDelta,
    east: region.longitude + region.longitudeDelta,
  };
}

export const MapCanvas = memo(forwardRef<MapCanvasRef, MapCanvasProps>(function NativeNaverMapCanvas(props, ref) {
  const {
    stations,
    refresh,
    selectedId,
    location,
    reducedMotion,
    onSelectStation,
    onClearSelection,
    onZoomStateChange,
    onNotice,
  } = props;

  const clientId = getNaverMapClientId();
  const naverSdk = getNativeNaverMapModule();
  const [useFallback, setUseFallback] = useState(() => !naverSdk || !clientId);
  const mapRef = useRef<NaverMapViewRef>(null);
  const cameraRef = useRef<{ latitude: number; longitude: number; zoom: number }>({
    latitude: seoulCenter.latitude,
    longitude: seoulCenter.longitude,
    zoom: initialMapZoom,
  });
  const [zoom, setZoom] = useState(initialMapZoom);
  const [bounds, setBounds] = useState<MapBounds>();

  useEffect(() => {
    if (useFallback || !naverSdk) return;
    const sub = naverSdk.addNaverMapAuthFailureListener(({ code, message }) => {
      onNotice?.(`네이버 지도 인증 실패(${code}): ${message}`);
      setUseFallback(true);
    });
    return () => sub.remove();
  }, [naverSdk, onNotice, useFallback]);

  useEffect(() => {
    if (useFallback) return;
    onZoomStateChange({
      zoom,
      canZoomIn: zoom < maxMapZoom - 0.05,
      canZoomOut: zoom > minMapZoom + 0.05,
    });
  }, [onZoomStateChange, useFallback, zoom]);

  const animateTo = useCallback((coordinate: MapCoordinate, targetZoom?: number) => {
    const clampedZoom = Math.max(minMapZoom, Math.min(maxMapZoom, targetZoom ?? cameraRef.current.zoom));
    // Near full zoom-out, gently pull camera inside South Korea center so zooming out from Seoul frames the whole country.
    const t = clampedZoom <= minMapZoom + 0.5 ? Math.max(0, Math.min(1, (minMapZoom + 0.5 - clampedZoom) / 0.5)) : 0;
    const latitude = coordinate.latitude + (koreaCenter.latitude - coordinate.latitude) * t * 0.65;
    const longitude = coordinate.longitude + (koreaCenter.longitude - coordinate.longitude) * t * 0.65;
    cameraRef.current = { latitude, longitude, zoom: clampedZoom };
    mapRef.current?.animateCameraTo({
      latitude,
      longitude,
      zoom: toNativeZoom(clampedZoom),
      duration: reducedMotion ? 0 : 280,
      easing: 'EaseOut',
    });
  }, [reducedMotion]);

  useImperativeHandle(ref, () => ({
    zoomBy: (delta: number) => {
      const current = cameraRef.current;
      animateTo({ latitude: current.latitude, longitude: current.longitude }, current.zoom + delta * 0.95);
    },
    moveTo: (coordinate: MapCoordinate, targetZoom?: number) => {
      animateTo(coordinate, targetZoom ?? 13.5);
    },
  }), [animateTo]);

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

  if (useFallback || !naverSdk) {
    return <MapCanvasFallback ref={ref} {...props} />;
  }

  const { NaverMapView, NaverMapMarkerOverlay } = naverSdk;

  const handleCameraChanged = (event: Camera & { region: Region }) => {
    const nextZoom = event.zoom !== undefined ? fromNativeZoom(event.zoom) : cameraRef.current.zoom;
    cameraRef.current = { latitude: event.latitude, longitude: event.longitude, zoom: nextZoom };
  };

  const handleCameraIdle = (event: Camera & { region: Region }) => {
    const nextZoom = event.zoom !== undefined ? fromNativeZoom(event.zoom) : cameraRef.current.zoom;
    cameraRef.current = { latitude: event.latitude, longitude: event.longitude, zoom: nextZoom };
    setZoom(nextZoom);
    setBounds(regionToBounds(event.region));
  };

  return (
    <NaverMapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      mapType="Basic"
      locale="ko"
      initialCamera={{
        latitude: seoulCenter.latitude,
        longitude: seoulCenter.longitude,
        zoom: toNativeZoom(initialMapZoom),
      }}
      minZoom={toNativeZoom(minMapZoom)}
      maxZoom={toNativeZoom(maxMapZoom)}
      extent={{
        latitude: southKoreaExtent.south,
        longitude: southKoreaExtent.west,
        latitudeDelta: southKoreaExtent.north - southKoreaExtent.south,
        longitudeDelta: southKoreaExtent.east - southKoreaExtent.west,
      }}
      layerGroups={{
        BUILDING: false,
        BICYCLE: true,
        TRAFFIC: false,
        TRANSIT: false,
        MOUNTAIN: false,
        CADASTRAL: false,
      }}
      symbolScale={0.85}
      isShowCompass={false}
      isShowScaleBar={false}
      isShowZoomControls={false}
      isShowLocationButton={false}
      isShowIndoorLevelPicker={false}
      isTiltGesturesEnabled={false}
      isRotateGesturesEnabled={false}
      locationOverlay={location ? { isVisible: true, position: location } : { isVisible: false }}
      onCameraChanged={handleCameraChanged}
      onCameraIdle={handleCameraIdle}
      onTapMap={onClearSelection}
    >
      {isNationalView
        ? nationalMarkers.map(({ brand, count }) => {
            const width = compactNational ? 132 : 152;
            const height = compactNational ? 64 : 72;
            return (
              <NaverMapMarkerOverlay
                key={`brand-${brand.id}`}
                latitude={brand.coordinate.latitude}
                longitude={brand.coordinate.longitude}
                anchor={{ x: 0.5, y: 1 }}
                width={width}
                height={height}
                zIndex={brand.priority}
                isHideCollidedMarkers
                onTap={() => {
                  onClearSelection();
                  animateTo(brand.coordinate, brand.focusZoom);
                }}
              >
                <View
                  key={`${brand.id}-${count}-${compactNational}`}
                  collapsable={false}
                  style={[styles.markerCenterBottom, { width, height }]}
                >
                  <RegionalLogoMarker brand={brand} stationCount={count} compact={compactNational} />
                </View>
              </NaverMapMarkerOverlay>
            );
          })
        : stationGroups.map((group) => {
            if (group.stations.length > 1) {
              const clusterBrand = brandForTenant(group.dominantTenant);
              const width = 112;
              const height = 88;
              return (
                <NaverMapMarkerOverlay
                  key={group.id}
                  latitude={group.coordinate.latitude}
                  longitude={group.coordinate.longitude}
                  anchor={{ x: 0.5, y: 0.5 }}
                  width={width}
                  height={height}
                  zIndex={10}
                  onTap={() => {
                    onClearSelection();
                    animateTo(group.coordinate, Math.min(maxMapZoom, zoom + 2.2));
                  }}
                >
                  <View
                    key={`${group.id}-${group.maxPoints}-${group.maxAction}`}
                    collapsable={false}
                    style={[styles.pinBox, { width, height }]}
                  >
                    {group.maxPoints > 0 ? (
                      <View style={[styles.rewardBadge, styles.clusterRewardBadge, group.maxAction === 'return' && styles.returnRewardBadge]}>
                        <Copy numberOfLines={1} style={[styles.rewardBadgeText, group.maxAction === 'return' && styles.returnRewardText]}>
                          최대 +{group.maxPoints}P
                        </Copy>
                      </View>
                    ) : <View style={styles.badgeSpacer} />}
                    <View style={[styles.stationPill, styles.clusterPill, { backgroundColor: clusterBrand.softBg, borderColor: clusterBrand.primary }]}>
                      <BrandEmblem brand={clusterBrand} size={20} />
                      <Copy numberOfLines={1} style={[styles.clusterLabel, { color: clusterBrand.ink }]}>
                        {group.stations.length}곳
                      </Copy>
                    </View>
                    <View style={[styles.brandTagPill, { backgroundColor: clusterBrand.softBg, borderColor: clusterBrand.primary + '55' }]}>
                      <Copy numberOfLines={1} style={[styles.brandTagText, { color: clusterBrand.ink }]}>
                        {clusterBrand.brandName}{group.mixedTenants ? '+' : ''}
                      </Copy>
                    </View>
                  </View>
                </NaverMapMarkerOverlay>
              );
            }

            const [station] = group.stations;
            const summary = mileageSummary(station, refresh);
            const badgeOffer = summary.offers[0];
            const isReturnBadge = badgeOffer?.action === 'return';
            const markerSelected = station.id === selectedId;
            const hasStock = !station.stale && (station.bikes ?? 0) > 0;
            const brand = brandForTenant(station.tenant);
            const pinAccent = brand.primary;

            // Use GPU-cached native image + native caption/subCaption for unselected pins (60fps with 100+ stations).
            if (!markerSelected) {
              const countLabel = station.bikes === null ? '확인 중' : `${station.bikes}대`;
              const captionText = badgeOffer ? `${countLabel} · ${badgeOffer.label}` : countLabel;
              return (
                <NaverMapMarkerOverlay
                  key={station.id}
                  latitude={station.latitude}
                  longitude={station.longitude}
                  image={brand.logo}
                  width={34}
                  height={34}
                  alpha={hasStock ? 1 : 0.45}
                  anchor={{ x: 0.5, y: 0.5 }}
                  zIndex={20}
                  isHideCollidedCaptions
                  isHideCollidedSymbols
                  caption={{
                    text: captionText,
                    color: badgeOffer ? (isReturnBadge ? '#245B79' : color.amber) : hasStock ? brand.ink : color.muted,
                    haloColor: color.white,
                    textSize: 11.5,
                    align: 'Bottom',
                    offset: 2,
                  }}
                  subCaption={{
                    text: brand.brandName,
                    color: brand.primary,
                    haloColor: color.white,
                    textSize: 10,
                  }}
                  onTap={() => onSelectStation(station.id)}
                />
              );
            }

            const width = 112;
            const height = 88;
            return (
              <NaverMapMarkerOverlay
                key={station.id}
                latitude={station.latitude}
                longitude={station.longitude}
                anchor={{ x: 0.5, y: 0.5 }}
                width={width}
                height={height}
                zIndex={100}
                onTap={() => onSelectStation(station.id)}
              >
                <View
                  key={`${station.id}-selected-${station.bikes}-${badgeOffer?.label ?? ''}`}
                  collapsable={false}
                  style={[styles.pinBox, { width, height }]}
                >
                  {badgeOffer ? (
                    <View style={[styles.rewardBadge, isReturnBadge && styles.returnRewardBadge]}>
                      <Copy numberOfLines={1} style={[styles.rewardBadgeText, isReturnBadge && styles.returnRewardText]}>
                        {badgeOffer.label}
                      </Copy>
                    </View>
                  ) : <View style={styles.badgeSpacer} />}
                  <View style={[
                    styles.stationPill,
                    { backgroundColor: pinAccent, borderColor: color.white, borderWidth: 2 },
                  ]}>
                    <BrandEmblem brand={brand} size={22} />
                    <Copy numberOfLines={1} style={[styles.markerText, styles.markerTextSelected]}>
                      {station.bikes ?? '–'}
                    </Copy>
                  </View>
                  <View style={[styles.brandTagPill, { backgroundColor: pinAccent, borderColor: color.white }]}>
                    <Copy numberOfLines={1} style={[styles.brandTagText, { color: color.white }]}>
                      {brand.brandName}
                    </Copy>
                  </View>
                </View>
              </NaverMapMarkerOverlay>
            );
          })}
    </NaverMapView>
  );
}));

const styles = StyleSheet.create({
  markerCenterBottom: { alignItems: 'center', justifyContent: 'flex-end', paddingTop: 6, paddingBottom: 2, paddingHorizontal: 4 },
  pinBox: { alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 4, paddingHorizontal: 4 },
  badgeSpacer: { height: 20 },
  stationPill: { minWidth: 54, height: 32, borderRadius: 16, paddingLeft: 4, paddingRight: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: color.white, borderWidth: 1.2, borderColor: '#CBD8D0' },
  clusterPill: { minWidth: 58, borderWidth: 1.8, paddingRight: 8 },
  emblemMuted: { opacity: 0.48 },
  brandTagPill: { borderRadius: 7, borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1 },
  brandTagText: { ...type.label, fontSize: 9.5, lineHeight: 12, textAlign: 'center', letterSpacing: -0.2 },
  clusterLabel: { ...type.label, fontSize: 12.5, lineHeight: 16, fontVariant: ['tabular-nums'] },
  markerText: { ...type.action, fontSize: 14.5, lineHeight: 18, color: color.muted, fontVariant: ['tabular-nums'] },
  markerTextSelected: { color: color.white },
  rewardBadge: { borderRadius: 11, borderWidth: 1, borderColor: '#F0D89A', backgroundColor: color.amberBg, paddingHorizontal: 7, paddingVertical: 2 },
  clusterRewardBadge: { paddingHorizontal: 6, paddingVertical: 1.5 },
  rewardBadgeText: { ...type.label, fontSize: 10.5, lineHeight: 14, color: color.amber, textAlign: 'center', fontVariant: ['tabular-nums'] },
  returnRewardBadge: { backgroundColor: '#E9F4FB', borderColor: '#B8D5E6' },
  returnRewardText: { color: '#245B79' },
});
