import { router } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { cityServiceFor } from './city-passes';
import { bikeTenant, stationCount, tenantFor } from './data';
import type { MapCoordinate } from './map-camera';
import { MapCanvas, type MapCanvasRef, type MapZoomState } from './map-canvas';
import { readMapLocation, type LocationIssue } from './map-location';
import { StationPeek, useReducedMotion } from './map-motion';
import { initialMapZoom, nationalZoomThreshold } from './naver-map-config';
import { BrandChip, BrandEmblem, brandForTenant } from './regional-brands';
import { mileageSummary, useMileageCountdown, useStationFeed, type LiveStation, type MileageSummary } from './station-feed';
import { arrearsTotal, open, useCitizen, useClock, type Screen } from './session';
import { Button, Card, color, Copy, Empty, Field, Icon, InfoRow, MenuRow, Page, TextLine, type IconName } from './ui';
import { type } from './typography';

export function MapHome() {
  const { state, ready, remoteRental, change } = useCitizen();
  const hasRemoteActiveRental = state.authMode === 'api' && remoteRental?.kind === 'active-rental';
  const hasRemoteRentRequest = state.authMode === 'api' && remoteRental?.kind === 'rent-request';
  const now = useClock(Boolean(state.ride) || hasRemoteActiveRental);
  const { stations: mapStations, refresh } = useStationFeed();
  const reducedMotion = useReducedMotion();
  const mapRef = useRef<MapCanvasRef>(null);
  const [zoomState, setZoomState] = useState<MapZoomState>({
    zoom: initialMapZoom,
    canZoomIn: true,
    canZoomOut: true,
  });
  const [searchHeight, setSearchHeight] = useState(0);
  const [selection, setSelection] = useState<{ id: string; open: boolean }>();
  const selectedId = selection?.open ? selection.id : undefined;
  const [location, setLocation] = useState<MapCoordinate>();
  const [locating, setLocating] = useState(false);
  const [locationIssue, setLocationIssue] = useState<LocationIssue>();
  const locationRequest = useRef(false);
  const initialLocationRequested = useRef(false);
  const handledFocusSeq = useRef(0);
  const userSelectionSeq = useRef(0);
  useEffect(() => () => { locationRequest.current = false; }, []);

  useEffect(() => {
    const req = state.mapFocusRequest;
    if (!req || req.seq === handledFocusSeq.current) return;
    const target = mapStations.find((station) => station.id === req.stationId);
    if (!target) return;
    const timer = setTimeout(() => {
      handledFocusSeq.current = req.seq;
      userSelectionSeq.current += 1;
      mapRef.current?.moveTo(target, 15.2);
      setSelection({ id: target.id, open: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [mapStations, state.mapFocusRequest]);

  const isNationalView = zoomState.zoom < nationalZoomThreshold;
  const selected = mapStations.find((station) => station.id === selection?.id);
  const stationOpen = !isNationalView && !!(selectedId && selected);
  const closeStation = useCallback(() => setSelection((value) => (value?.open ? { ...value, open: false } : value)), []);
  const handleSelectStation = useCallback((stationId: string) => {
    userSelectionSeq.current += 1;
    setSelection({ id: stationId, open: true });
    change((value) => ({ ...value, mapStationId: stationId }));
  }, [change]);
  const handleZoomStateChange = useCallback((next: MapZoomState) => {
    setZoomState((prev) => {
      const sameViewMode = (prev.zoom < nationalZoomThreshold) === (next.zoom < nationalZoomThreshold);
      return sameViewMode
        && Math.abs(prev.zoom - next.zoom) < 0.05
        && prev.canZoomIn === next.canZoomIn
        && prev.canZoomOut === next.canZoomOut
        ? prev
        : next;
    });
  }, []);

  const selectedMileage = selected ? mileageSummary(selected, refresh) : undefined;
  const remoteActive = hasRemoteActiveRental ? remoteRental.rental : undefined;
  const remoteStartedMs = remoteActive ? Date.parse(remoteActive.startedAt) : NaN;
  const remoteDueMs = remoteActive ? Date.parse(remoteActive.dueAt) : NaN;
  const rideElapsed = remoteActive && !Number.isNaN(remoteStartedMs)
    ? Math.max(0, now - remoteStartedMs)
    : state.ride
      ? Math.max(0, now - state.ride.started)
      : 0;
  const rideMinutes = Math.floor(rideElapsed / 60_000);
  const rideSeconds = Math.floor(rideElapsed / 1_000) % 60;
  const rideTime = rideMinutes + ':' + rideSeconds.toString().padStart(2, '0');
  const rideOverdue = remoteActive
    ? remoteActive.status === 'OVERDUE' || (!Number.isNaN(remoteDueMs) && now > remoteDueMs)
    : !!state.ride && rideElapsed > state.ride.minutes * 60_000;
  const action: { label: string; icon: IconName; screen: Screen } = remoteActive || state.ride
    ? { label: rideOverdue ? '대여 시간 초과 · ' + rideTime : '대여 중 · ' + rideTime, icon: 'clock', screen: 'ride' }
    : (hasRemoteRentRequest || state.unlock) && state.member
      ? { label: '잠금 해제 상태 보기', icon: 'lock', screen: 'unlock' }
      : { label: '자전거 QR 대여', icon: 'scan', screen: arrearsTotal(state) > 0 ? 'arrears' : 'scan' };

  const recenterOnLocation = useCallback(async (silent = false) => {
    if (locationRequest.current) return;
    locationRequest.current = true;
    const selectionSeqAtStart = userSelectionSeq.current;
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
    if (silent && userSelectionSeq.current !== selectionSeqAtStart) {
      return;
    }
    closeStation();
    mapRef.current?.moveTo(result.coordinate, 14);
  }, [closeStation]);

  useEffect(() => {
    if (!ready || initialLocationRequested.current || Platform.OS === 'web') return;
    initialLocationRequested.current = true;
    const timer = setTimeout(() => { void recenterOnLocation(true); }, 0);
    return () => clearTimeout(timer);
  }, [ready, recenterOnLocation]);

  return (
    <GestureHandlerRootView style={styles.page}>
      <MapCanvas
        ref={mapRef}
        stations={mapStations}
        refresh={refresh}
        selectedId={selectedId}
        location={location}
        locationStale={!!locationIssue}
        reducedMotion={reducedMotion}
        onSelectStation={handleSelectStation}
        onClearSelection={closeStation}
        onZoomStateChange={handleZoomStateChange}
      />

      <SafeAreaView pointerEvents="box-none" style={styles.searchOverlay} edges={['top', 'left', 'right']}
        onLayout={({ nativeEvent: { layout } }) => setSearchHeight(layout.height)}>
        <View pointerEvents="box-none" style={styles.searchControls}>
          <Pressable accessibilityRole="button" onPress={() => open('search')} style={styles.search}>
            <Icon name="search" size={21} tint={color.muted} />
            <Copy style={styles.searchText}>대여소·지역·서비스(따릉이, 타슈) 검색</Copy>
          </Pressable>
          <MileageRefreshBadge />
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
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="지도 확대" accessibilityState={{ disabled: !zoomState.canZoomIn }}
              disabled={!zoomState.canZoomIn} activeOpacity={0.75} style={styles.mapToolbarButton} onPress={() => mapRef.current?.zoomBy(1)}>
              <Copy maxFontSizeMultiplier={1.2} style={[styles.zoomGlyph, !zoomState.canZoomIn && styles.zoomDisabled]}>+</Copy>
            </TouchableOpacity>
            <View style={styles.toolbarDivider} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="지도 축소" accessibilityState={{ disabled: !zoomState.canZoomOut }}
              disabled={!zoomState.canZoomOut} activeOpacity={0.75} style={styles.mapToolbarButton} onPress={() => mapRef.current?.zoomBy(-1)}>
              <Copy maxFontSizeMultiplier={1.2} style={[styles.zoomGlyph, !zoomState.canZoomOut && styles.zoomDisabled]}>−</Copy>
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
                  </View>
                  <TextLine kind="heading">{selected.name}</TextLine>
                  <TextLine kind="muted">{selected.address}</TextLine>
                </View>
                <StationAvailability station={selected} />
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
        </View>
      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

const MileageRefreshBadge = memo(function MileageRefreshBadge() {
  const refresh = useMileageCountdown();
  const countdown = refresh.status === 'ready'
    ? Math.floor(refresh.remainingSeconds / 60).toString().padStart(2, '0') + ':' + (refresh.remainingSeconds % 60).toString().padStart(2, '0')
    : undefined;
  const refreshLabel = countdown ? '마일리지 갱신'
    : refresh.status === 'refreshing' ? '마일리지 갱신 중' : '마일리지 갱신 시각 확인 중';
  return (
    <View pointerEvents="none" style={styles.refreshTimer}>
      <Icon name="clock" size={14} />
      <Copy style={styles.refreshLabel}>{refreshLabel}</Copy>
      {countdown ? <Copy style={styles.refreshTime}>{countdown}</Copy> : null}
    </View>
  );
});

function StationAvailability({ station }: { station: LiveStation }) {
  const hasStock = !station.stale && (station.bikes ?? 0) > 0;
  const brand = brandForTenant(station.tenant);
  const tint = hasStock ? brand.primary : color.muted;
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
  const visibleItems = items.slice(0, 40);
  const hiddenCount = items.length - visibleItems.length;
  return (
    <Page title="대여소 검색">
      <Field label="대여소 이름, 주소 또는 서비스" placeholder="예: 강남역, 따릉이, 대전, 타슈" value={query} onChangeText={setQuery} returnKeyType="search" />
      {hiddenCount > 0 ? (
        <TextLine kind="muted">
          {trimmed
            ? `검색 결과 ${items.length}곳 중 상위 ${visibleItems.length}곳을 표시해요. 지역이나 역 이름을 더해 좁혀 보세요.`
            : `전체 ${items.length}곳 중 주요 대여소 ${visibleItems.length}곳을 표시해요. 지역이나 대여소 이름으로 검색해 보세요.`}
        </TextLine>
      ) : null}
      {visibleItems.length ? visibleItems.map((item) => {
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
            leading={<BrandEmblem brand={brand} size={32} />}
            onPress={() => {
              change((value) => ({
                ...value,
                mapStationId: item.id,
                mapFocusRequest: { stationId: item.id, seq: Date.now() },
              }));
              router.dismissTo('/');
            }}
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
      <StationInfo station={station} />
      <Card>
        <TextLine kind="heading">마일리지 적립</TextLine>
        <MileagePayoutCard summary={summary} showEmpty />
        <TextLine kind="muted">실제 적립은 최소 5분 이용 및 정상 대여·반납 완료 시점의 지급 조건으로 확정돼요.</TextLine>
      </Card>
      <MenuRow title="이용·반납 안내" icon="help" onPress={() => open('policy', station.tenant)} />
      {cityServiceFor(station.tenant) ? <Button title="이용권 보기" icon="ticket" onPress={() => open('catalog', station.tenant)} /> : null}
    </Page>
  );
}

function StationInfo({ station }: { station: LiveStation }) {
  return (
    <Card>
      <BrandChip tenant={station.tenant} size="md" />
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
          <TextLine kind="heading">서울특별시 · 따릉이</TextLine>
          <InfoRow label="초과 요금" value="기본 이용 시간 초과 시 5분당 200원" />
          <TextLine>서울시 내 따릉이 등록 대여소라면 어디서든 반납할 수 있어요.</TextLine>
          <TextLine kind="muted">대여소 밖에서 잠그면 임시잠금 상태가 되고 이용 시간이 계속 흘러요.</TextLine>
        </Card>
      ) : service ? (
        <Card>
          <TextLine kind="heading">{service.city + ' · ' + service.name}</TextLine>
          {service.mode !== 'pass' ? <InfoRow label="요금 안내" value={service.fare} /> : null}
          {service.mode === 'pass' && service.surcharge ? <InfoRow label="초과 요금" value={service.surcharge} /> : null}
          <TextLine>{service.purchase}</TextLine>
          <TextLine kind="muted">모두타 지도에서 실시간 대여소 위치와 마일리지 지급 정보를 조회할 수 있어요.</TextLine>
        </Card>
      ) : (
        <Empty title="이용·반납 안내" description="이 지역의 지도와 대여소 정보를 확인할 수 있어요." />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#EEF1EB' },
  searchOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 3 },
  searchControls: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, gap: 6, alignItems: 'stretch' },
  search: { width: '100%', minHeight: 54, paddingHorizontal: 15, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, boxShadow: '0 2px 8px rgba(18,46,40,.10)' },
  searchText: { ...type.body, flex: 1, minWidth: 0, color: color.muted },
  refreshTimer: { alignSelf: 'flex-end', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, backgroundColor: '#FFFFFFF5', borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  refreshLabel: { ...type.caption, fontSize: 11, lineHeight: 16, color: color.muted, flexShrink: 1 },
  refreshTime: { ...type.label, fontSize: 11, lineHeight: 16, color: color.accent, fontVariant: ['tabular-nums'] },
  bottomOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 2, justifyContent: 'flex-end' },
  bottomControls: { width: '100%', maxWidth: 620, maxHeight: '100%', alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 10 },
  summary: { flex: 1, minHeight: 0, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, borderRadius: 16, elevation: 3,
    boxShadow: '0 3px 11px rgba(18,46,40,.14)' },
  summaryScroll: { flex: 1, borderRadius: 16 },
  summaryContent: { paddingTop: 12, paddingHorizontal: 14, paddingBottom: 12, gap: 8 },
  stationCopy: { minHeight: 44, paddingRight: 48, gap: 2 },
  stationTagRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 2 },
  stock: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  stockLabel: { ...type.label, color: color.ink, flexShrink: 1 },
  stockNote: { ...type.caption, fontSize: 12, lineHeight: 16, color: color.muted },
  closeSummary: { position: 'absolute', top: 10, right: 12, zIndex: 1, width: 40, height: 40, justifyContent: 'center',
    alignItems: 'center', borderRadius: 20, backgroundColor: color.bg },
  closeIcon: { width: 18, height: 18, justifyContent: 'center', alignItems: 'center' },
  closeBar: { position: 'absolute', width: 16, height: 2, borderRadius: 1, backgroundColor: color.muted },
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
  rentAction: { marginBottom: 6, alignSelf: 'center', minWidth: 198, maxWidth: '100%', borderRadius: 15, boxShadow: '0 4px 16px rgba(18,46,40,.23)' },
});
