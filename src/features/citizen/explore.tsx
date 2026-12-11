import { Link } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { cityServiceFor } from './city-passes';
import { bikeTenant, stationCount, tenantFor, type TenantId } from './data';
import { nationalZoomThreshold, project, useMapCamera, useMapOffset, type LiveCamera, type MapCoordinate } from './map-camera';
import { readMapLocation, type LocationIssue } from './map-location';
import { MapTiles } from './map-tiles';
import { MapPinMotion, StationPeek, useReducedMotion } from './map-motion';
import { BrandChip, BrandEmblem, brandForTenant, nationalBrands, RegionalLogoMarker, type RegionalBrand } from './regional-brands';
import { mileageSummary, useStationFeed, type LiveStation, type MileageSummary } from './station-feed';
import { arrearsTotal, open, useCitizen, useClock, type Screen } from './session';
import { Button, Card, color, Copy, Empty, Field, Icon, InfoRow, MenuRow, Page, TextLine, type IconName } from './ui';

import { type } from './typography';

export function MapHome() {
  const { state, ready, change } = useCitizen();
  const now = useClock(Boolean(state.ride));
  const { stations: mapStations, refresh } = useStationFeed();
  const reducedMotion = useReducedMotion();
  const camera = useMapCamera(reducedMotion);
  const [searchHeight, setSearchHeight] = useState(0);
  const [selection, setSelection] = useState<{ id: string; open: boolean }>();
  const selectedId = selection?.open ? selection.id : undefined;
  const [location, setLocation] = useState<MapCoordinate>();
  const [locating, setLocating] = useState(false);
  const [locationIssue, setLocationIssue] = useState<LocationIssue>();
  const locationRequest = useRef(false);
  const initialLocationRequested = useRef(false);
  useEffect(() => () => { locationRequest.current = false; }, []);

  const isNationalView = camera.zoom < nationalZoomThreshold;
  const compactNational = camera.zoom < 7.5;

  const regionStationCounts = useMemo(() => {
    const counts = new Map<TenantId, number>();
    for (const station of mapStations) {
      // Group Seoul-area demo stations with Seoul 따릉이 in the national overview badge count.
      const key: TenantId = station.tenant === 'demo' ? 'seoul' : station.tenant;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [mapStations]);

  const visibleNationalBrands: { brand: RegionalBrand; count: number }[] = [];
  if (isNationalView) {
    const placed: { left: number; top: number }[] = [];
    const minDx = compactNational ? 80 : 96;
    const minDy = compactNational ? 42 : 50;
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

  const selected = mapStations.find((station) => station.id === selection?.id);
  const stationOpen = !isNationalView && !!(selectedId && selected);
  const closeStation = useCallback(() => setSelection((value) => value?.open ? { ...value, open: false } : value), []);
  const selectedMileage = selected ? mileageSummary(selected, refresh) : undefined;
  const countdown = refresh.status === 'ready'
    ? Math.floor(refresh.remainingSeconds / 60).toString().padStart(2, '0') + ':' + (refresh.remainingSeconds % 60).toString().padStart(2, '0')
    : undefined;
  const refreshLabel = countdown ? '마일리지 갱신'
    : refresh.status === 'refreshing' ? '마일리지 갱신 중' : '마일리지 갱신 시각 확인 중';
  const rideElapsed = state.ride ? Math.max(0, now - state.ride.started) : 0;
  const rideMinutes = Math.floor(rideElapsed / 60_000);
  const rideSeconds = Math.floor(rideElapsed / 1_000) % 60;
  const rideTime = rideMinutes + ':' + rideSeconds.toString().padStart(2, '0');
  const rideOverdue = !!state.ride && rideElapsed > state.ride.minutes * 60_000;
  const action: { label: string; icon: IconName; screen: Screen } = state.ride
    ? { label: rideOverdue ? '대여 시간 초과 · ' + rideTime : '대여 중 · ' + rideTime, icon: 'clock', screen: 'ride' }
    : state.unlock && state.member
      ? { label: '잠금 해제 상태 보기', icon: 'lock', screen: 'unlock' }
      : { label: '자전거 QR 대여', icon: 'scan', screen: arrearsTotal(state) > 0 ? 'arrears' : 'scan' };

  const recenterOnLocation = useCallback(async (silent = false) => {
    if (locationRequest.current) return;
    locationRequest.current = true;
    if (!silent) setLocating(true);
    setLocationIssue(undefined);
    const result = await readMapLocation();
    if (!locationRequest.current) return;
    locationRequest.current = false;
    setLocating(false);
    if ('issue' in result) {
      if (!silent) setLocationIssue(result.issue);
      return;
    }
    setLocation(result.coordinate);
    closeStation();
    camera.center(result.coordinate);
  }, [camera, closeStation]);

  useEffect(() => {
    if (!ready || initialLocationRequested.current || Platform.OS === 'web') return;
    initialLocationRequested.current = true;
    const timer = setTimeout(() => { void recenterOnLocation(true); }, 0);
    return () => clearTimeout(timer);
  }, [ready, recenterOnLocation]);

  return (
    <GestureHandlerRootView style={styles.page}>
      <GestureDetector gesture={camera.gesture} touchAction="none">
        <View onLayout={camera.onLayout} style={[StyleSheet.absoluteFill, styles.mapSurface]}>
          <Pressable accessible={false} importantForAccessibility="no" tabIndex={-1}
            style={StyleSheet.absoluteFill} onPress={closeStation} />
          <MapTiles camera={camera.live} level={camera.level} tiles={camera.tiles} previous={camera.previousTiles} onReady={camera.onLayerReady} />
          {location ? <MapLocation camera={camera.live} coordinate={location} stale={!!locationIssue} /> : null}

          {isNationalView ? visibleNationalBrands.map(({ brand, count }) => (
            <BrandAnchor key={brand.id} camera={camera.live} coordinate={brand.coordinate} priority={brand.priority}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={brand.cityShort + ' ' + brand.brandName + ', 대여소 ' + count + '곳으로 이동'}
                activeOpacity={0.84}
                style={styles.brandMarkerTouch}
                onPress={() => {
                  closeStation();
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
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={clusterBrand.brandName + ' 대여소 ' + stations.length + '곳 확대'}
                    activeOpacity={0.82} style={styles.markerButton} onPress={() => {
                      const coordinates = stations.reduce((sum, item) => ({
                        latitude: sum.latitude + item.latitude,
                        longitude: sum.longitude + item.longitude,
                      }), { latitude: 0, longitude: 0 });
                      closeStation();
                      camera.focus({ latitude: coordinates.latitude / stations.length, longitude: coordinates.longitude / stations.length });
                    }}>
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
            const pinAccent = station.tenant === bikeTenant ? color.accent : brand.primary;
            const badgeOffer = active[0];
            const isReturnBadge = badgeOffer?.action === 'return';
            return (
              <MapAnchor key={station.id} camera={camera.live} coordinate={station} selected={markerSelected}>
                <TouchableOpacity accessibilityRole="button" activeOpacity={0.82}
                  accessibilityLabel={[brand.brandName, station.name, stationCount(station), ...active.map((offer) => offer.label)].join(', ')}
                  accessibilityState={{ selected: markerSelected }}
                  onPress={() => {
                    setSelection({ id: station.id, open: true });
                    change((value) => ({ ...value, mapStationId: station.id }));
                  }}
                  style={styles.markerButton}>
                  {badgeOffer ? <View pointerEvents="none" style={styles.rewardAnchor}>
                    <View style={[styles.rewardBadge, isReturnBadge && styles.returnRewardBadge]}>
                      <Copy numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.rewardBadgeText, isReturnBadge && styles.returnRewardText]}>
                        {badgeOffer.label}
                      </Copy>
                    </View>
                  </View> : null}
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

      <SafeAreaView pointerEvents="box-none" style={styles.searchOverlay} edges={['top', 'left', 'right']}
        onLayout={({ nativeEvent: { layout } }) => setSearchHeight(layout.height)}>
        <View pointerEvents="box-none" style={styles.searchControls}>
          <Pressable accessibilityRole="button" onPress={() => open('search')} style={styles.search}>
            <Icon name="search" size={21} tint={color.muted} />
            <Copy style={styles.searchText}>대여소·지역·서비스(따릉이, 타슈) 검색</Copy>
          </Pressable>
          <View pointerEvents="none" style={styles.refreshTimer}>
            <Icon name="clock" size={14} />
            <Copy style={styles.refreshLabel}>{refreshLabel}</Copy>
            {countdown ? <Copy style={styles.refreshTime}>{countdown}</Copy> : null}
          </View>
        </View>
      </SafeAreaView>

      <SafeAreaView pointerEvents="box-none" style={[styles.bottomOverlay, { top: searchHeight + 6 }]} edges={['left', 'right']}>
        <View pointerEvents="box-none" style={styles.bottomControls}>
          {locationIssue ? <View accessibilityLiveRegion="polite" style={styles.locationNotice}>
            <Copy style={styles.locationNoticeText}>{locationIssue.message}</Copy>
            {locationIssue.canOpenSettings ? <TouchableOpacity accessibilityRole="button" style={styles.locationSettings}
              onPress={() => { void Linking.openSettings().catch(() => setLocationIssue({ message: '기기 설정에서 위치 권한을 확인해 주세요.' })); }}>
              <Copy style={styles.locationSettingsText}>권한 설정</Copy>
            </TouchableOpacity> : null}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="위치 안내 닫기" style={styles.locationDismiss}
              onPress={() => setLocationIssue(undefined)}>
              <Copy style={styles.locationSettingsText}>닫기</Copy>
            </TouchableOpacity>
          </View> : null}
          <View style={styles.mapToolbar}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="지도 확대" accessibilityState={{ disabled: !camera.canZoomIn }}
              disabled={!camera.canZoomIn} activeOpacity={0.75} style={styles.mapToolbarButton} onPress={() => camera.changeZoom(1)}>
              <Copy maxFontSizeMultiplier={1.2} style={[styles.zoomGlyph, !camera.canZoomIn && styles.zoomDisabled]}>+</Copy>
            </TouchableOpacity>
            <View style={styles.toolbarDivider} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="지도 축소" accessibilityState={{ disabled: !camera.canZoomOut }}
              disabled={!camera.canZoomOut} activeOpacity={0.75} style={styles.mapToolbarButton} onPress={() => camera.changeZoom(-1)}>
              <Copy maxFontSizeMultiplier={1.2} style={[styles.zoomGlyph, !camera.canZoomOut && styles.zoomDisabled]}>−</Copy>
            </TouchableOpacity>
            <View style={styles.toolbarDivider} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="내 위치로 이동" activeOpacity={0.78}
              accessibilityHint="현재 위치를 확인하고 지도를 이동합니다." aria-busy={locating}
              onPress={() => { void recenterOnLocation(false); }} disabled={locating} style={styles.mapToolbarButton}>
              {locating ? <ActivityIndicator color={color.accent} /> : <Icon name="target" size={22} />}
            </TouchableOpacity>
          </View>
          <StationPeek open={stationOpen} reducedMotion={reducedMotion}>
            {selected && selectedMileage ? <View style={styles.summary}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="대여소 요약 닫기" activeOpacity={0.75}
                onPress={closeStation} style={styles.closeSummary}>
                <View pointerEvents="none" style={styles.closeIcon}>
                  <View style={[styles.closeBar, { transform: [{ rotate: '45deg' }] }]} />
                  <View style={[styles.closeBar, { transform: [{ rotate: '-45deg' }] }]} />
                </View>
              </TouchableOpacity>
              <ScrollView key={selected.id} style={styles.summaryScroll} contentContainerStyle={styles.summaryContent}>
                <View style={styles.stationCopy}>
                  <View style={styles.stationTagRow}>
                    <BrandChip tenant={selected.tenant} />
                    {!tenantFor(selected.tenant).rental ? <Copy style={styles.stationRegion}>조회 전용</Copy> : <Copy style={styles.stationDemoTag}>QR 대여 가능</Copy>}
                  </View>
                  <TextLine kind="heading">{selected.name}</TextLine>
                  <TextLine kind="muted">{selected.address}</TextLine>
                </View>
                <View style={styles.stockStatusRow}>
                  <StationAvailability station={selected} />
                  <View style={styles.saturationTag}>
                    <Copy style={styles.saturationTagText}>{selectedMileage.statusLabel}</Copy>
                  </View>
                </View>
                <MileagePayoutCard summary={selectedMileage} compact />
                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.75}
                  style={styles.detailLinkRow}
                  onPress={() => open('station', selected.id)}
                >
                  <Copy style={styles.detailLinkText}>대여소 상세 · 이용권 보기</Copy>
                  <Icon name="arrow" size={14} tint={color.accent} />
                </TouchableOpacity>
              </ScrollView>
            </View> : null}
          </StationPeek>
          <View style={styles.rentAction}>
            <Button disabled={!ready} danger={rideOverdue} icon={action.icon} title={action.label} onPress={() => open(action.screen)} />
          </View>
          <View pointerEvents="box-none" style={styles.mapAttribution}>
            <View style={styles.mapSource}>
              <Copy style={styles.sourceText}>
                {isNationalView ? '전국 ' + nationalBrands.length + '개 공공자전거 · 체험 데이터' : '전국 시연 대여소 ' + mapStations.length + '곳'}
              </Copy>
            </View>
            <Link href="https://www.vworld.kr" style={[styles.mapSource, styles.sourceText]}>© 국토교통부 VWorld</Link>
          </View>
        </View>
      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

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

function StationAvailability({ station }: { station: LiveStation }) {
  const hasStock = !station.stale && (station.bikes ?? 0) > 0;
  const brand = brandForTenant(station.tenant);
  const tint = hasStock ? (station.tenant === bikeTenant ? color.accent : brand.primary) : color.muted;
  return (
    <View style={styles.stock}>
      <Icon name="bike" size={17} tint={tint} />
      <Copy style={[styles.stockLabel, hasStock && { color: tint }]}>{stationCount(station)}</Copy>
      {station.capacity && station.bikes !== null ? <Copy style={styles.stockNote}>/ 거치 {station.capacity}대</Copy> : null}
      {station.stale ? <Copy style={styles.stockNote}>마지막 수량</Copy> : null}
    </View>
  );
}

function MileagePayoutCard({ summary, compact = false, showEmpty = false }: {
  summary: MileageSummary; compact?: boolean; showEmpty?: boolean;
}) {
  const offer = summary.offers[0];
  if (!offer) {
    if (!showEmpty) return null;
    return (
      <View style={[styles.payoutRow, compact && styles.payoutRowCompact, styles.payoutBoxEmpty]}>
        <Icon name="bolt" size={15} tint={color.muted} />
        <Copy style={styles.payoutEmptyText}>현재 적립 마일리지 없음</Copy>
      </View>
    );
  }
  const isReturn = offer.action === 'return';
  return (
    <View style={[styles.payoutRow, compact && styles.payoutRowCompact, isReturn ? styles.payoutBoxReturn : styles.payoutBoxRent]}>
      <View style={styles.payoutLeft}>
        <Icon name="bolt" size={16} tint={isReturn ? '#245B79' : color.amber} />
        <Copy style={[styles.payoutTitle, isReturn ? styles.returnRewardText : styles.payoutRentText]}>
          {isReturn ? '반납 마일리지' : '대여 마일리지'}
        </Copy>
      </View>
      <Copy style={[styles.payoutValue, compact && styles.payoutValueCompact, isReturn ? styles.returnRewardText : styles.payoutRentText]}>
        +{offer.points.toLocaleString('ko-KR')}P
      </Copy>
    </View>
  );
}

export function Search() {
  const { change } = useCitizen();
  const { stations, refresh } = useStationFeed();
  const [query, setQuery] = useState('');
  const trimmed = query.trim().toLowerCase();
  const items = stations.filter((item) => {
    if (!trimmed) return true;
    const tenant = tenantFor(item.tenant);
    const brand = brandForTenant(item.tenant);
    const searchable = [item.name, item.address, tenant.name, tenant.serviceName, brand.brandName, brand.cityShort].join(' ').toLowerCase();
    return searchable.includes(trimmed);
  });
  return (
    <Page title="대여소 검색">
      <Field label="대여소 이름, 주소 또는 서비스" placeholder="예: 강남역, 따릉이, 대전, 타슈" value={query} onChangeText={setQuery} returnKeyType="search" />
      {items.length ? items.map((item) => {
        const brand = brandForTenant(item.tenant);
        const summary = mileageSummary(item, refresh);
        const mileageText = summary.offers.map((offer) => offer.label).join(' · ');
        const detail = [
          brand.brandName,
          item.address,
          stationCount(item),
          mileageText,
        ].filter(Boolean).join(' · ');
        return (
          <MenuRow
            key={item.id}
            title={item.name}
            detail={detail}
            icon="pin"
            onPress={() => { change((value) => ({ ...value, mapStationId: item.id })); open('station', item.id); }}
          />
        );
      })
        : <Empty title="검색 결과가 없어요" description="대여소 이름, 도시명 또는 공공자전거 서비스 이름을 확인해 주세요." />}
    </Page>
  );
}

export function StationDetail({ id }: { id?: string }) {
  const { stations, refresh } = useStationFeed();
  const station = stations.find((item) => item.id === id);
  if (!station) return <Page title="대여소를 찾을 수 없어요"><Button title="검색" onPress={() => open('search')} /></Page>;
  const summary = mileageSummary(station, refresh);
  return (
    <Page title={station.name} subtitle={station.address}>
      <StationInfo station={station} statusLabel={summary.statusLabel} />
      <Card>
        <TextLine kind="heading">마일리지 적립</TextLine>
        <MileagePayoutCard summary={summary} showEmpty />
        <TextLine kind="muted">실제 적립은 최소 5분 이용 및 정상 대여·반납 완료 시점의 지급 조건으로 확정돼요.</TextLine>
      </Card>
      <MenuRow title="이용·반납 안내" icon="help" onPress={() => open('policy', station.tenant)} />
      {cityServiceFor(station.tenant) ? <Button title="이용권 보기" icon="ticket" onPress={() => open('catalog', station.tenant)} /> : null}
      {!tenantFor(station.tenant).rental ? <TextLine kind="muted">이 대여소의 실제 대여는 운영사 앱에서 이용해 주세요.</TextLine> : null}
    </Page>
  );
}

function StationInfo({ station, statusLabel }: { station: LiveStation; statusLabel: string }) {
  return (
    <Card>
      <View style={styles.stationTagRow}>
        <BrandChip tenant={station.tenant} size="md" />
        <View style={styles.saturationTag}>
          <Copy style={styles.saturationTagText}>{statusLabel}</Copy>
        </View>
      </View>
      <StationAvailability station={station} />
    </Card>
  );
}

export function Policy({ id }: { id?: string }) {
  const service = cityServiceFor(id);
  const isDemo = !id || id === bikeTenant;
  return (
    <Page title="이용·반납 안내">
      {isDemo ? (
        <Card>
          <TextLine kind="heading">한빛시 체험 정책</TextLine>
          <InfoRow label="초과 요금" value="5분 단위 200원 (예시)" />
          <TextLine>같은 서비스의 등록 대여소라면 언제든 반납할 수 있어요.</TextLine>
          <TextLine kind="muted">다른 곳에서 잠그면 임시잠금 상태가 되고 이용 시간이 계속 흘러요.</TextLine>
        </Card>
      ) : service ? (
        <Card>
          <TextLine kind="heading">{service.city + ' · ' + service.name}</TextLine>
          <InfoRow label="운영 구분" value="조회 전용 지역" />
          {service.mode !== 'pass' ? <InfoRow label="요금 안내" value={service.fare} /> : null}
          {service.mode === 'pass' && service.surcharge ? <InfoRow label="초과 요금" value={service.surcharge} /> : null}
          <TextLine>{service.purchase}</TextLine>
          <TextLine kind="muted">모두타 지도에서 실시간 대여소 위치와 마일리지 지급 정보를 조회할 수 있어요.</TextLine>
        </Card>
      ) : (
        <Empty title="조회 전용 지역" description="이 지역에서는 지도와 대여소 정보를 조회할 수 있어요." />
      )}
    </Page>
  );
}


const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#EEF1EB' },
  mapSurface: { overflow: 'hidden', ...Platform.select({ web: { touchAction: 'none' } as ViewStyle }) },
  searchOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 3 },
  searchControls: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, gap: 6, alignItems: 'stretch' },
  search: { width: '100%', minHeight: 54, paddingHorizontal: 15, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, boxShadow: '0 2px 8px rgba(18,46,40,.10)' },
  searchText: { ...type.body, flex: 1, minWidth: 0, color: color.muted },
  refreshTimer: { alignSelf: 'flex-end', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, backgroundColor: '#FFFFFFF5', borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  refreshLabel: { ...type.caption, fontSize: 11, lineHeight: 16, color: color.muted, flexShrink: 1 },
  refreshTime: { ...type.label, fontSize: 11, lineHeight: 16, color: color.accent, fontVariant: ['tabular-nums'] },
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
  bottomOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 2, justifyContent: 'flex-end' },
  bottomControls: { width: '100%', maxWidth: 620, maxHeight: '100%', alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 10 },
  summary: { flex: 1, minHeight: 0, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, borderRadius: 16, elevation: 3,
    boxShadow: '0 3px 11px rgba(18,46,40,.14)' },
  summaryScroll: { flex: 1, borderRadius: 16 },
  summaryContent: { paddingTop: 12, paddingHorizontal: 14, paddingBottom: 12, gap: 8 },
  stationCopy: { minHeight: 44, paddingRight: 48, gap: 2 },
  stationTagRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 2 },
  stockStatusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  stock: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  stockLabel: { ...type.label, color: color.ink, flexShrink: 1 },
  stockNote: { ...type.caption, fontSize: 12, lineHeight: 16, color: color.muted },
  saturationTag: { borderRadius: 8, backgroundColor: color.bg, borderWidth: 1, borderColor: color.line, paddingHorizontal: 7, paddingVertical: 2 },
  saturationTagText: { ...type.label, fontSize: 11, lineHeight: 15, color: color.muted },
  stationRegion: { ...type.caption, fontSize: 11.5, lineHeight: 16, color: color.muted },
  stationDemoTag: { ...type.label, fontSize: 11.5, lineHeight: 16, color: color.accent },
  closeSummary: { position: 'absolute', top: 10, right: 12, zIndex: 1, width: 40, height: 40, justifyContent: 'center',
    alignItems: 'center', borderRadius: 20, backgroundColor: color.bg },
  closeIcon: { width: 18, height: 18, justifyContent: 'center', alignItems: 'center' },
  closeBar: { position: 'absolute', width: 16, height: 2, borderRadius: 1, backgroundColor: color.muted },
  rewardAnchor: { position: 'absolute', left: -48, right: -48, bottom: 38, alignItems: 'center' },
  rewardBadge: { borderRadius: 11, borderWidth: 1, borderColor: '#F0D89A', backgroundColor: color.amberBg, paddingHorizontal: 7, paddingVertical: 2, elevation: 2, boxShadow: '0 1px 4px rgba(18,46,40,.12)' },
  clusterRewardBadge: { paddingHorizontal: 6, paddingVertical: 1.5 },
  rewardBadgeText: { ...type.label, fontSize: 10.5, lineHeight: 14, color: color.amber, textAlign: 'center', fontVariant: ['tabular-nums'] },
  returnRewardBadge: { backgroundColor: '#E9F4FB', borderColor: '#B8D5E6' },
  returnRewardText: { color: '#245B79' },
  payoutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderRadius: 11, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 9 },
  payoutRowCompact: { paddingHorizontal: 10, paddingVertical: 7 },
  payoutLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  payoutTitle: { ...type.label, fontSize: 13, lineHeight: 18 },
  payoutBoxRent: { backgroundColor: color.amberBg, borderColor: '#F0D89A' },
  payoutBoxReturn: { backgroundColor: '#E9F4FB', borderColor: '#B8D5E6' },
  payoutBoxEmpty: { backgroundColor: color.bg, borderColor: color.line },
  payoutRentText: { color: color.amber },
  payoutValue: { ...type.action, fontSize: 16, lineHeight: 21, fontVariant: ['tabular-nums'] },
  payoutValueCompact: { fontSize: 15, lineHeight: 20 },
  payoutEmptyText: { ...type.caption, fontSize: 13, lineHeight: 18, color: color.muted },
  detailLinkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, paddingTop: 2 },
  detailLinkText: { ...type.label, fontSize: 12.5, lineHeight: 17, color: color.accent },
  mapToolbar: { marginBottom: 8, alignSelf: 'flex-end', alignItems: 'center', borderWidth: 1, borderColor: color.line,
    borderRadius: 16, backgroundColor: color.white, boxShadow: '0 3px 10px rgba(18,46,40,.14)' },
  mapToolbarButton: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  zoomGlyph: { ...type.heading, fontSize: 24, lineHeight: 28, color: color.accent },
  zoomDisabled: { color: '#9DAFA6' },
  toolbarDivider: { width: 22, height: 1, backgroundColor: color.line },
  locationNotice: { alignSelf: 'flex-end', maxWidth: '100%', marginBottom: 8, paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 12, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  locationNoticeText: { ...type.caption, color: color.ink, flexShrink: 1 },
  locationSettings: { minHeight: 44, paddingHorizontal: 6, justifyContent: 'center' },
  locationDismiss: { minHeight: 32, paddingHorizontal: 6, justifyContent: 'center' },
  locationSettingsText: { ...type.label, color: color.accent },
  locationMarker: { position: 'absolute', left: '50%', top: '50%', width: 100, marginLeft: -50, marginTop: -15, alignItems: 'center', gap: 3 },
  locationHalo: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#2C6EBA35', justifyContent: 'center', alignItems: 'center' },
  locationDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: color.white, backgroundColor: '#266CB2' },
  locationCaption: { ...type.caption, color: '#184D7C', backgroundColor: color.white, paddingHorizontal: 5, borderRadius: 5, textAlign: 'center' },
  rentAction: { marginBottom: 9, alignSelf: 'center', minWidth: 198, maxWidth: '100%', borderRadius: 15, boxShadow: '0 4px 16px rgba(18,46,40,.23)' },
  mapAttribution: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  mapSource: { alignSelf: 'flex-start', backgroundColor: '#FFFFFFE6', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  sourceText: { ...type.caption, fontSize: 11, lineHeight: 15, color: color.muted },
});
