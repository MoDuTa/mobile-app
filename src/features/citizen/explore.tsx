import { Link } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { cityServiceFor } from './city-passes';
import { stationCount, tenantFor } from './data';
import { project, useMapCamera, useMapOffset, type LiveCamera, type MapCoordinate } from './map-camera';
import { readMapLocation, type LocationIssue } from './map-location';
import { MapTiles } from './map-tiles';
import { MapPinMotion, StationPeek, useReducedMotion } from './map-motion';
import { mileageOffers, useStationFeed, type LiveStation, type MileageOffer } from './station-feed';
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
  const groups: { left: number; top: number; stations: LiveStation[] }[] = [];
  for (const station of mapStations) {
    const { left, top, visible } = camera.place(station);
    if (!visible) continue;
    const group = camera.canZoomIn ? groups.find((item) => Math.hypot(item.left - left, item.top - top) < 45) : undefined;
    if (group) group.stations.push(station);
    else groups.push({ left, top, stations: [station] });
  }
  const selected = mapStations.find((station) => station.id === selection?.id);
  const stationOpen = !!(selectedId && selected);
  const closeStation = useCallback(() => setSelection((value) => value?.open ? { ...value, open: false } : value), []);
  const selectedOffers = selected ? mileageOffers(selected, refresh) : [];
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

  const recenterOnLocation = useCallback(async () => {
    if (locationRequest.current) return;
    locationRequest.current = true;
    setLocating(true);
    setLocationIssue(undefined);
    const result = await readMapLocation();
    if (!locationRequest.current) return;
    locationRequest.current = false;
    setLocating(false);
    if ('issue' in result) {
      setLocationIssue(result.issue);
      return;
    }
    setLocation(result.coordinate);
    closeStation();
    camera.center(result.coordinate);
  }, [camera, closeStation]);

  useEffect(() => {
    if (!ready || initialLocationRequested.current) return;
    initialLocationRequested.current = true;
    const timer = setTimeout(() => { void recenterOnLocation(); }, 0);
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
          {groups.map(({ stations }) => {
            const [station] = stations;
            if (stations.length > 1) {
              return (
              <MapAnchor key={station.id} camera={camera.live} coordinate={station}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={'대여소 ' + stations.length + '곳 확대'}
                  activeOpacity={0.82} style={styles.markerButton} onPress={() => {
                    const coordinates = stations.reduce((sum, item) => ({
                      latitude: sum.latitude + item.latitude,
                      longitude: sum.longitude + item.longitude,
                    }), { latitude: 0, longitude: 0 });
                    closeStation();
                    camera.focus({ latitude: coordinates.latitude / stations.length, longitude: coordinates.longitude / stations.length });
                  }}>
                  <View style={[styles.pin, styles.clusterPin]}>
                    <Copy maxFontSizeMultiplier={1.2} style={styles.clusterLabel}>{stations.length}곳</Copy>
                  </View>
                </TouchableOpacity>
              </MapAnchor>
              );
            }
            const active = mileageOffers(station, refresh);
            const markerSelected = station.id === selectedId;
            const rentalReady = tenantFor(station.tenant).rental && !station.stale && (station.bikes ?? 0) > 0;
            return (
              <MapAnchor key={station.id} camera={camera.live} coordinate={station} selected={markerSelected}>
                <TouchableOpacity accessibilityRole="button" activeOpacity={0.82}
                  accessibilityLabel={[station.name, stationCount(station), ...active.map((offer) => offer.label)].join(', ')}
                  accessibilityState={{ selected: markerSelected }}
                  onPress={() => {
                    setSelection({ id: station.id, open: true });
                    change((value) => ({ ...value, mapStationId: station.id }));
                  }}
                  style={styles.markerButton}>
                  {active.length ? <View pointerEvents="none" style={styles.rewardAnchor}>
                    <View style={[styles.rewardBadge, active[0].action === 'return' && styles.returnRewardBadge]}>
                      <Copy maxFontSizeMultiplier={1.2} style={[styles.rewardBadgeText, active[0].action === 'return' && styles.returnRewardText]}>
                        {active.length === 1 ? active[0].label : '대여·반납 적립'}
                      </Copy>
                    </View>
                  </View> : null}
                  <MapPinMotion selected={markerSelected} reducedMotion={reducedMotion}>
                    <View style={[styles.pin, rentalReady && styles.pinAvailable, markerSelected && styles.pinSelected]}>
                      <Copy maxFontSizeMultiplier={1.3} style={[styles.markerText, rentalReady && styles.markerAvailable, markerSelected && styles.markerTextSelected]}>
                        {station.bikes ?? '–'}
                      </Copy>
                    </View>
                  </MapPinMotion>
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
            <Copy style={styles.searchText}>대여소 이름으로 검색</Copy>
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
              onPress={recenterOnLocation} disabled={locating} style={styles.mapToolbarButton}>
              {locating ? <ActivityIndicator color={color.accent} /> : <Icon name="target" size={22} />}
            </TouchableOpacity>
          </View>
          <StationPeek open={stationOpen} reducedMotion={reducedMotion}>
            {selected ? <View style={styles.summary}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="대여소 요약 닫기" activeOpacity={0.75}
                onPress={closeStation} style={styles.closeSummary}>
                <View pointerEvents="none" style={styles.closeIcon}>
                  <View style={[styles.closeBar, { transform: [{ rotate: '45deg' }] }]} />
                  <View style={[styles.closeBar, { transform: [{ rotate: '-45deg' }] }]} />
                </View>
              </TouchableOpacity>
              <ScrollView key={selected.id} style={styles.summaryScroll} contentContainerStyle={styles.summaryContent}>
                <View style={styles.stationCopy}>
                  <TextLine kind="heading">{selected.name}</TextLine>
                  <TextLine kind="muted">{selected.address}</TextLine>
                </View>
                <StationAvailability station={selected} />
                <MileageRows offers={selectedOffers} />
                {!tenantFor(selected.tenant).rental ? <Copy style={styles.stationRegion}>조회 전용</Copy> : null}
              </ScrollView>
            </View> : null}
          </StationPeek>
          <View style={styles.rentAction}>
            <Button disabled={!ready} danger={rideOverdue} icon={action.icon} title={action.label} onPress={() => open(action.screen)} />
          </View>
          <View pointerEvents="box-none" style={styles.mapAttribution}>
            <View style={styles.mapSource}><Copy style={styles.sourceText}>체험 대여소</Copy></View>
            <Link href="https://www.openstreetmap.org/copyright" style={[styles.mapSource, styles.sourceText]}>© OpenStreetMap contributors</Link>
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
  const available = tenantFor(station.tenant).rental && !station.stale && (station.bikes ?? 0) > 0;
  return (
    <View style={styles.stock}>
      <Icon name="bike" size={17} tint={available ? color.accent : color.muted} />
      <Copy style={[styles.stockLabel, available && styles.stockAvailable]}>{stationCount(station)}</Copy>
      {station.stale ? <Copy style={styles.stockNote}>마지막 수량</Copy> : null}
    </View>
  );
}

function MileageRows({ offers }: { offers: readonly MileageOffer[] }) {
  if (!offers.length) return null;
  return (
    <View style={styles.rewardRows}>
      {offers.map((offer) => (
        <View key={offer.action} style={[styles.rewardRow, offer.action === 'return' && styles.rewardRowReturn]}>
          <Icon name="bolt" size={17} tint={offer.action === 'return' ? '#245B79' : color.amber} />
          <Copy style={[styles.rewardTitle, offer.action === 'return' && styles.returnRewardText]}>{offer.label}</Copy>
        </View>
      ))}
    </View>
  );
}

export function Search() {
  const { change } = useCitizen();
  const { stations } = useStationFeed();
  const [query, setQuery] = useState('');
  const items = stations.filter((item) => (item.name + ' ' + item.address + ' ' + tenantFor(item.tenant).name).includes(query.trim()));
  return (
    <Page title="대여소 검색">
      <Field label="대여소 이름 또는 주소" placeholder="예: 중앙공원" value={query} onChangeText={setQuery} returnKeyType="search" />
      {items.length ? items.map((item) => <MenuRow key={item.id} title={item.name} detail={item.address + ' · ' + (tenantFor(item.tenant).rental ? stationCount(item) : '조회 전용')} icon="pin" onPress={() => { change((value) => ({ ...value, mapStationId: item.id })); open('station', item.id); }} />)
        : <Empty title="검색 결과가 없어요" description="대여소 이름이나 주소를 확인해 주세요." />}
    </Page>
  );
}

export function StationDetail({ id }: { id?: string }) {
  const { stations, refresh } = useStationFeed();
  const station = stations.find((item) => item.id === id);
  if (!station) return <Page title="대여소를 찾을 수 없어요"><Button title="검색" onPress={() => open('search')} /></Page>;
  const offers = mileageOffers(station, refresh);
  return (
    <Page title={station.name} subtitle={station.address}>
      <StationInfo station={station} />
      {offers.length ? <Card>
        <TextLine kind="heading">마일리지 적립</TextLine>
        <MileageRows offers={offers} />
        <TextLine kind="muted">실제 적립은 대여·반납을 완료한 시점의 지급 조건으로 확정돼요.</TextLine>
      </Card> : null}
      <MenuRow title="이용·반납 안내" icon="help" onPress={() => open('policy', station.tenant)} />
      {cityServiceFor(station.tenant) ? <Button title="이용권 보기" icon="ticket" onPress={() => open('catalog', station.tenant)} /> : null}
      {!tenantFor(station.tenant).rental ? <TextLine kind="muted">이 대여소의 실제 대여는 운영사 앱에서 이용해 주세요.</TextLine> : null}
    </Page>
  );
}

function StationInfo({ station }: { station: LiveStation }) {
  return (
    <Card>
      <StationAvailability station={station} />
    </Card>
  );
}

export function Policy({ id }: { id?: string }) {
  return (
    <Page title="이용·반납 안내">
      {id === 'seoul' ? <Empty title="조회 전용 지역" description="이 지역에서는 지도와 대여소 정보를 조회할 수 있어요." /> :
        <Card>
          <TextLine kind="heading">한빛시 체험 정책</TextLine>
          <InfoRow label="초과 요금" value="5분 단위 200원 (예시)" />
          <TextLine>같은 서비스의 등록 대여소라면 언제든 반납할 수 있어요.</TextLine>
          <TextLine kind="muted">다른 곳에서 잠그면 임시잠금 상태가 되고 이용 시간이 계속 흘러요.</TextLine>
        </Card>}
    </Page>
  );
}


const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#E8EDE4' },
  mapSurface: { overflow: 'hidden', ...Platform.select({ web: { touchAction: 'none' } as ViewStyle }) },
  searchOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 3 },
  searchControls: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, gap: 5, alignItems: 'flex-start' },
  search: { width: '100%', minHeight: 54, paddingHorizontal: 15, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, boxShadow: '0 2px 8px rgba(18,46,40,.10)' },
  searchText: { ...type.body, flex: 1, minWidth: 0, color: color.muted },
  refreshTimer: { alignSelf: 'flex-end', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, backgroundColor: '#FFFFFFF5', borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 7, paddingVertical: 2 },
  refreshLabel: { ...type.caption, fontSize: 11, lineHeight: 16, color: color.muted, flexShrink: 1 },
  refreshTime: { ...type.label, fontSize: 11, lineHeight: 16, color: color.accent, fontVariant: ['tabular-nums'] },
  marker: { position: 'absolute', left: '50%', top: '50%', width: 48, height: 48, marginLeft: -24, marginTop: -24 },
  markerButton: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  markerActive: { zIndex: 1 },
  pin: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: color.white, borderWidth: 1, borderColor: '#D0DBD3', elevation: 2, boxShadow: '0 2px 7px rgba(18,46,40,.14)' },
  clusterPin: { borderWidth: 2, borderColor: '#9EBEAF', backgroundColor: color.soft },
  clusterLabel: { ...type.label, color: color.accent },
  pinAvailable: { borderColor: '#89B5A2' },
  pinSelected: { backgroundColor: color.accent, borderColor: color.white, borderWidth: 2, elevation: 4 },
  markerText: { ...type.action, color: color.muted, fontVariant: ['tabular-nums'] },
  markerAvailable: { color: color.accent },
  markerTextSelected: { color: color.white },
  bottomOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 2, justifyContent: 'flex-end' },
  bottomControls: { width: '100%', maxWidth: 620, maxHeight: '100%', alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 10 },
  summary: { flex: 1, minHeight: 0, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, borderRadius: 16, elevation: 3,
    boxShadow: '0 3px 11px rgba(18,46,40,.14)' },
  summaryScroll: { flex: 1, borderRadius: 22 },
  summaryContent: { paddingTop: 13, paddingHorizontal: 15, paddingBottom: 14, gap: 8 },
  stationCopy: { minHeight: 44, paddingRight: 52 },
  stock: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  stockLabel: { ...type.label, color: color.ink, flexShrink: 1 },
  stockAvailable: { color: color.accent },
  stockNote: { ...type.caption, color: color.muted },
  stationRegion: { ...type.caption, color: color.muted },
  closeSummary: { position: 'absolute', top: 13, right: 15, zIndex: 1, width: 44, height: 44, justifyContent: 'center',
    alignItems: 'center', borderRadius: 22, backgroundColor: color.bg },
  closeIcon: { width: 18, height: 18, justifyContent: 'center', alignItems: 'center' },
  closeBar: { position: 'absolute', width: 16, height: 2, borderRadius: 1, backgroundColor: color.muted },
  rewardAnchor: { position: 'absolute', left: -30, right: -30, bottom: 50, alignItems: 'center' },
  rewardBadge: { borderRadius: 12, borderWidth: 1, borderColor: '#F0D89A', backgroundColor: color.amberBg, paddingHorizontal: 7, paddingVertical: 2 },
  rewardBadgeText: { ...type.label, fontSize: 11, lineHeight: 15, color: color.amber, textAlign: 'center' },
  returnRewardBadge: { backgroundColor: '#E9F4FB', borderColor: '#B8D5E6' },
  returnRewardText: { color: '#245B79' },
  rewardRows: { gap: 5 },
  rewardRow: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 8, backgroundColor: color.amberBg },
  rewardRowReturn: { backgroundColor: '#E9F4FB' },
  rewardTitle: { ...type.label, color: color.amber, flexShrink: 1 },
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
