import { forwardRef, useEffect, useImperativeHandle, useMemo, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { stationCount, type TenantId } from './data';
import { nationalZoomThreshold, project, useMapCamera, useMapOffset, type LiveCamera, type MapCoordinate } from './map-camera';
import type { MapCanvasProps, MapCanvasRef } from './map-canvas-types';
import { MapPinMotion } from './map-motion';
import { MapTiles } from './map-tiles';
import { BrandEmblem, brandForTenant, nationalBrands, RegionalLogoMarker, type RegionalBrand } from './regional-brands';
import { mileageSummary, type LiveStation } from './station-feed';
import { type } from './typography';
import { color, Copy } from './ui';

export const MapCanvasFallback = forwardRef<MapCanvasRef, MapCanvasProps>(function MapCanvasFallback(
  { stations: mapStations, refresh, selectedId, location, locationStale, reducedMotion, onSelectStation, onClearSelection, onZoomStateChange },
  ref,
) {
  const camera = useMapCamera(reducedMotion);
  const isNationalView = camera.zoom < nationalZoomThreshold;
  const compactNational = camera.zoom < 7.5;

  useEffect(() => {
    onZoomStateChange({
      zoom: camera.zoom,
      canZoomIn: camera.canZoomIn,
      canZoomOut: camera.canZoomOut,
    });
  }, [camera.canZoomIn, camera.canZoomOut, camera.zoom, onZoomStateChange]);

  useImperativeHandle(ref, () => ({
    zoomBy: (delta: number) => camera.changeZoom(delta),
    moveTo: (coordinate: MapCoordinate, zoom?: number) => {
      if (zoom !== undefined) camera.showRegion(coordinate, zoom);
      else camera.center(coordinate);
    },
  }), [camera]);

  const regionStationCounts = useMemo(() => {
    const counts = new Map<TenantId, number>();
    for (const station of mapStations) {
      counts.set(station.tenant, (counts.get(station.tenant) ?? 0) + 1);
    }
    return counts;
  }, [mapStations]);

  const visibleNationalBrands: { brand: RegionalBrand; count: number }[] = [];
  if (isNationalView) {
    const placed: { left: number; top: number }[] = [];
    const minDx = compactNational ? 52 : 76;
    const minDy = compactNational ? 26 : 38;
    const sorted = [...nationalBrands].sort((a, b) => b.priority - a.priority);
    for (const brand of sorted) {
      const { left, top, visible } = camera.place(brand.coordinate);
      if (!visible) continue;
      const collides = placed.some((item) => Math.abs(item.left - left) < minDx && Math.abs(item.top - top) < minDy);
      if (collides) continue;
      placed.push({ left, top });
      visibleNationalBrands.push({ brand, count: regionStationCounts.get(brand.id) ?? 0 });
    }
  }

  const groups: { left: number; top: number; stations: LiveStation[] }[] = [];
  if (!isNationalView) {
    for (const station of mapStations) {
      const { left, top, visible } = camera.place(station);
      if (!visible) continue;
      const group = camera.canZoomIn ? groups.find((item) => Math.hypot(item.left - left, item.top - top) < 72) : undefined;
      if (group) group.stations.push(station);
      else groups.push({ left, top, stations: [station] });
    }
  }

  return (
    <GestureDetector gesture={camera.gesture} touchAction="none">
      <View onLayout={camera.onLayout} style={[StyleSheet.absoluteFill, styles.mapSurface]}>
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          tabIndex={-1}
          style={StyleSheet.absoluteFill}
          onPress={onClearSelection}
        />
        <MapTiles camera={camera.live} level={camera.level} tiles={camera.tiles} previous={camera.previousTiles} onReady={camera.onLayerReady} />
        {location ? <MapLocation camera={camera.live} coordinate={location} stale={Boolean(locationStale)} /> : null}

        {isNationalView ? visibleNationalBrands.map(({ brand, count }) => (
          <BrandAnchor key={brand.id} camera={camera.live} coordinate={brand.coordinate} priority={brand.priority}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={brand.cityShort + ' ' + brand.brandName + ', 대여소 ' + count + '곳으로 이동'}
              activeOpacity={0.84}
              style={styles.brandMarkerTouch}
              onPress={() => {
                onClearSelection();
                camera.showRegion(brand.coordinate, brand.focusZoom);
              }}
            >
              <RegionalLogoMarker brand={brand} stationCount={count} compact={compactNational} />
            </TouchableOpacity>
          </BrandAnchor>
        )) : groups.map(({ stations }) => {
          const [station] = stations;
          if (stations.length > 1) {
            let maxClusterPoints = 0;
            let maxAction: 'rent' | 'return' = 'rent';
            const clusterTenants = new Map<TenantId, number>();
            for (const item of stations) {
              clusterTenants.set(item.tenant, (clusterTenants.get(item.tenant) ?? 0) + 1);
              const summary = mileageSummary(item, refresh);
              if (summary.rentPoints > maxClusterPoints) {
                maxClusterPoints = summary.rentPoints;
                maxAction = 'rent';
              }
              if (summary.returnPoints > maxClusterPoints) {
                maxClusterPoints = summary.returnPoints;
                maxAction = 'return';
              }
            }
            let dominantTenant: TenantId = station.tenant;
            let dominantCount = 0;
            for (const [tenantId, count] of clusterTenants.entries()) {
              if (count > dominantCount) {
                dominantCount = count;
                dominantTenant = tenantId;
              }
            }
            const clusterBrand = brandForTenant(dominantTenant);
            const mixedTenants = clusterTenants.size > 1;
            return (
              <MapAnchor key={station.id} camera={camera.live} coordinate={station}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={clusterBrand.brandName + ' 대여소 ' + stations.length + '곳 확대'}
                  activeOpacity={0.82}
                  style={styles.markerButton}
                  onPress={() => {
                    const coordinates = stations.reduce((sum, item) => ({
                      latitude: sum.latitude + item.latitude,
                      longitude: sum.longitude + item.longitude,
                    }), { latitude: 0, longitude: 0 });
                    onClearSelection();
                    camera.focus({ latitude: coordinates.latitude / stations.length, longitude: coordinates.longitude / stations.length });
                  }}
                >
                  {maxClusterPoints > 0 ? (
                    <View pointerEvents="none" style={styles.rewardAnchor}>
                      <View style={[styles.rewardBadge, styles.clusterRewardBadge, maxAction === 'return' && styles.returnRewardBadge]}>
                        <Copy numberOfLines={1} maxFontSizeMultiplier={1.1} style={[styles.rewardBadgeText, maxAction === 'return' && styles.returnRewardText]}>
                          최대 +{maxClusterPoints}P
                        </Copy>
                      </View>
                    </View>
                  ) : null}
                  <View style={[styles.stationPill, styles.clusterPill, { backgroundColor: clusterBrand.softBg, borderColor: clusterBrand.primary }]}>
                    <BrandEmblem brand={clusterBrand} size={20} />
                    <Copy numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.clusterLabel, { color: clusterBrand.ink }]}>
                      {stations.length}곳
                    </Copy>
                  </View>
                  <View pointerEvents="none" style={styles.brandTagAnchor}>
                    <View style={[styles.brandTagPill, { backgroundColor: clusterBrand.softBg, borderColor: clusterBrand.primary + '55' }]}>
                      <Copy numberOfLines={1} maxFontSizeMultiplier={1.05} style={[styles.brandTagText, { color: clusterBrand.ink }]}>
                        {clusterBrand.brandName}{mixedTenants ? '+' : ''}
                      </Copy>
                    </View>
                  </View>
                </TouchableOpacity>
              </MapAnchor>
            );
          }

          const summary = mileageSummary(station, refresh);
          const active = summary.offers;
          const markerSelected = station.id === selectedId;
          const hasStock = !station.stale && (station.bikes ?? 0) > 0;
          const brand = brandForTenant(station.tenant);
          const pinAccent = brand.primary;
          const badgeOffer = active[0];
          const isReturnBadge = badgeOffer?.action === 'return';

          return (
            <MapAnchor key={station.id} camera={camera.live} coordinate={station} selected={markerSelected}>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.82}
                accessibilityLabel={[brand.brandName, station.name, stationCount(station), ...active.map((offer) => offer.label)].join(', ')}
                accessibilityState={{ selected: markerSelected }}
                onPress={() => onSelectStation(station.id)}
                style={styles.markerButton}
              >
                {badgeOffer ? (
                  <View pointerEvents="none" style={styles.rewardAnchor}>
                    <View style={[styles.rewardBadge, isReturnBadge && styles.returnRewardBadge]}>
                      <Copy numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.rewardBadgeText, isReturnBadge && styles.returnRewardText]}>
                        {badgeOffer.label}
                      </Copy>
                    </View>
                  </View>
                ) : null}
                <MapPinMotion selected={markerSelected} reducedMotion={reducedMotion}>
                  <View style={[
                    styles.stationPill,
                    hasStock && { borderColor: pinAccent, borderWidth: 1.6 },
                    markerSelected && { backgroundColor: pinAccent, borderColor: color.white, borderWidth: 2, elevation: 5 },
                  ]}>
                    <View style={!hasStock && !markerSelected ? styles.emblemMuted : undefined}>
                      <BrandEmblem brand={brand} size={22} />
                    </View>
                    <Copy numberOfLines={1} maxFontSizeMultiplier={1.2} style={[
                      styles.markerText,
                      hasStock && { color: pinAccent },
                      markerSelected && styles.markerTextSelected,
                    ]}>
                      {station.bikes ?? '–'}
                    </Copy>
                  </View>
                </MapPinMotion>
                <View pointerEvents="none" style={styles.brandTagAnchor}>
                  <View style={[
                    styles.brandTagPill,
                    { backgroundColor: markerSelected ? pinAccent : color.white, borderColor: markerSelected ? color.white : pinAccent + '66' },
                  ]}>
                    <Copy numberOfLines={1} maxFontSizeMultiplier={1.05} style={[
                      styles.brandTagText,
                      { color: markerSelected ? color.white : brand.ink },
                    ]}>
                      {brand.brandName}
                    </Copy>
                  </View>
                </View>
              </TouchableOpacity>
            </MapAnchor>
          );
        })}
      </View>
    </GestureDetector>
  );
});

function MapAnchor({ camera, coordinate, selected, children }: {
  camera: LiveCamera; coordinate: MapCoordinate; selected?: boolean; children: ReactNode;
}) {
  const offset = useMapOffset(camera, project(coordinate));
  return <Animated.View pointerEvents="box-none" style={[styles.marker, selected && styles.markerActive, offset]}>{children}</Animated.View>;
}

function BrandAnchor({ camera, coordinate, priority, children }: {
  camera: LiveCamera; coordinate: MapCoordinate; priority: number; children: ReactNode;
}) {
  const offset = useMapOffset(camera, project(coordinate));
  return (
    <Animated.View pointerEvents="box-none" style={[styles.brandMarkerAnchor, { zIndex: Math.round(priority) }, offset]}>
      {children}
    </Animated.View>
  );
}

function MapLocation({ camera, coordinate, stale }: { camera: LiveCamera; coordinate: MapCoordinate; stale: boolean }) {
  const offset = useMapOffset(camera, project(coordinate));
  return (
    <Animated.View pointerEvents="none" style={[styles.locationMarker, offset]} accessibilityLiveRegion="polite">
      <View style={styles.locationHalo}><View style={styles.locationDot} /></View>
      <Copy style={styles.locationCaption}>{stale ? '최근 확인 위치' : '내 위치'}</Copy>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  mapSurface: { overflow: 'hidden', ...Platform.select({ web: { touchAction: 'none' } as ViewStyle }) },
  marker: { position: 'absolute', left: '50%', top: '50%', width: 72, height: 38, marginLeft: -36, marginTop: -19 },
  brandMarkerAnchor: { position: 'absolute', left: '50%', top: '50%', width: 160, height: 64, marginLeft: -80, marginTop: -56, alignItems: 'center', justifyContent: 'flex-end' },
  brandMarkerTouch: { alignItems: 'center', justifyContent: 'flex-end' },
  markerButton: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  markerActive: { zIndex: 5 },
  stationPill: { minWidth: 54, height: 32, borderRadius: 16, paddingLeft: 4, paddingRight: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: color.white, borderWidth: 1.2, borderColor: '#CBD8D0', elevation: 3, boxShadow: '0 2px 7px rgba(18,46,40,.16)' },
  clusterPill: { minWidth: 58, borderWidth: 1.8, paddingRight: 8 },
  emblemMuted: { opacity: 0.48 },
  brandTagAnchor: { position: 'absolute', left: -36, right: -36, top: 35, alignItems: 'center' },
  brandTagPill: { borderRadius: 7, borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1, elevation: 1, boxShadow: '0 1px 3px rgba(18,46,40,.12)' },
  brandTagText: { ...type.label, fontSize: 9.5, lineHeight: 12, textAlign: 'center', letterSpacing: -0.2 },
  clusterLabel: { ...type.label, fontSize: 12.5, lineHeight: 16, fontVariant: ['tabular-nums'] },
  markerText: { ...type.action, fontSize: 14.5, lineHeight: 18, color: color.muted, fontVariant: ['tabular-nums'] },
  markerTextSelected: { color: color.white },
  rewardAnchor: { position: 'absolute', left: -48, right: -48, bottom: 38, alignItems: 'center' },
  rewardBadge: { borderRadius: 11, borderWidth: 1, borderColor: '#F0D89A', backgroundColor: color.amberBg, paddingHorizontal: 7, paddingVertical: 2, elevation: 2, boxShadow: '0 1px 4px rgba(18,46,40,.12)' },
  clusterRewardBadge: { paddingHorizontal: 6, paddingVertical: 1.5 },
  rewardBadgeText: { ...type.label, fontSize: 10.5, lineHeight: 14, color: color.amber, textAlign: 'center', fontVariant: ['tabular-nums'] },
  returnRewardBadge: { backgroundColor: '#E9F4FB', borderColor: '#B8D5E6' },
  returnRewardText: { color: '#245B79' },
  locationMarker: { position: 'absolute', left: '50%', top: '50%', width: 100, marginLeft: -50, marginTop: -15, alignItems: 'center', gap: 3 },
  locationHalo: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#2C6EBA35', justifyContent: 'center', alignItems: 'center' },
  locationDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: color.white, backgroundColor: '#266CB2' },
  locationCaption: { ...type.caption, color: '#184D7C', backgroundColor: color.white, paddingHorizontal: 5, borderRadius: 5, textAlign: 'center' },
});
