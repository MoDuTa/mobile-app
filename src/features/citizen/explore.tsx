import { router } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  extractTenantCodeFromScopedId,
  getTenantDisplayName,
  REPORT_TENANT_OPTIONS,
} from '@/features/report/tenants';
import { getPublicStationDetail, searchStations } from '@/features/station/api';
import {
  getStationErrorMessage,
  isPublicStationNotFoundError,
  isTenantRemovedError,
} from '@/features/station/errors';
import {
  decodeRemoteStationRouteId,
  encodeRemoteStationRouteId,
  formatStationInventoryLabel,
  formatStationStatusLabel,
  getBoundsForZoom,
  getStationRegionBanner,
} from '@/features/station/mappers';
import type { PublicStationDetail, PublicStationSummary, StationTenantGuide } from '@/features/station/types';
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
import { Button, Card, Chip, color, Copy, Empty, Field, Icon, InfoRow, MenuRow, Page, TextLine, type IconName } from './ui';
import { type } from './typography';

export function MapHome() {
  const { state, ready, change } = useCitizen();
  const now = useClock(Boolean(state.ride));
  const {
    stations: mapStations,
    refresh,
    isRemoteMode,
    selectedTenantId,
    removedTenantIds,
    selectTenant,
    updateRemoteBounds,
    refreshRemoteMap,
    remoteMapState,
  } = useStationFeed();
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

  useEffect(() => {
    if (!isRemoteMode) return;
    const timer = setTimeout(() => {
      updateRemoteBounds(getBoundsForZoom(selectedTenantId, zoomState.zoom, location));
    }, 250);
    return () => clearTimeout(timer);
  }, [isRemoteMode, selectedTenantId, zoomState.zoom, location, updateRemoteBounds]);

  const activeRentalTenantId = state.ride ? extractTenantCodeFromScopedId(state.ride.id) : undefined;
  const visibleTenantOptions = REPORT_TENANT_OPTIONS.filter(
    (opt) => !removedTenantIds.includes(opt.code),
  );
  const regionBanner = isRemoteMode && !remoteMapState.loading && !remoteMapState.error
    ? getStationRegionBanner({
        tenantGuide: remoteMapState.tenantGuide,
        hasReturnStation: remoteMapState.hasReturnStation,
        selectedTenantId,
        activeRentalTenantId,
      })
    : null;
  const clusterTotalCount = remoteMapState.clusters.reduce((sum, item) => sum + item.stationCount, 0);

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
          {isRemoteMode ? (
            <View style={styles.tenantRow}>
              {visibleTenantOptions.map((opt) => {
                const active = opt.code === selectedTenantId;
                return (
                  <TouchableOpacity
                    key={opt.code}
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      closeStation();
                      selectTenant(opt.code);
                    }}
                    style={[styles.tenantPill, active && styles.tenantPillActive]}
                  >
                    <Copy style={[styles.tenantPillLabel, active && styles.tenantPillLabelActive]}>
                      {opt.name}
                    </Copy>
                  </TouchableOpacity>
                );
              })}
              {remoteMapState.loading ? (
                <View style={styles.tenantStatusPill}>
                  <ActivityIndicator size="small" color={color.accent} />
                </View>
              ) : null}
            </View>
          ) : (
            <MileageRefreshBadge />
          )}
          {regionBanner ? (
            <View style={styles.regionBanner}>
              <Copy style={styles.regionBannerText}>{regionBanner.message}</Copy>
              {regionBanner.showReturnReportAction ? (
                <TouchableOpacity accessibilityRole="button" onPress={() => open('report', 'return')}>
                  <Copy style={styles.locationSettingsText}>반납 문제 신고</Copy>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
          {isRemoteMode && remoteMapState.error ? (
            <View style={styles.regionBanner}>
              <Copy style={styles.regionBannerText}>{remoteMapState.error}</Copy>
              {!removedTenantIds.includes(selectedTenantId) ? (
                <TouchableOpacity accessibilityRole="button" onPress={refreshRemoteMap}>
                  <Copy style={styles.locationSettingsText}>다시 불러오기</Copy>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : isRemoteMode && remoteMapState.mode === 'CLUSTERS' ? (
            <View style={styles.regionBanner}>
              <Copy style={styles.regionBannerText}>
                이 범위에 대여소 {clusterTotalCount.toLocaleString('ko-KR')}곳이 있어요. 확대하거나 검색해 주세요.
              </Copy>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => mapRef.current?.zoomBy(2)}
              >
                <Copy style={styles.locationSettingsText}>확대</Copy>
              </TouchableOpacity>
            </View>
          ) : null}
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
                  onPress={() =>
                    open(
                      'station',
                      selected.remoteStation
                        ? encodeRemoteStationRouteId(
                            selected.remoteStation.tenantId,
                            selected.remoteStation.stationId,
                          )
                        : selected.id,
                    )
                  }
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
  const remote = station.remoteStation;
  if (remote) {
    const countKnown = remote.inventory.status === 'INITIAL' || remote.inventory.status === 'CURRENT';
    const hasStock = countKnown && (remote.inventory.availableCount ?? 0) > 0;
    const brand = brandForTenant(station.tenant);
    const tint = hasStock ? brand.primary : color.muted;
    return (
      <View style={styles.stock}>
        <Icon name="bike" size={17} tint={tint} />
        <Copy style={[styles.stockLabel, hasStock && { color: tint }]}>
          {formatStationInventoryLabel(remote.inventory)}
        </Copy>
        {remote.status === 'PAUSED' || !remote.returnAllowed ? (
          <Chip tone="amber">{formatStationStatusLabel(remote.status, remote.returnAllowed)}</Chip>
        ) : null}
      </View>
    );
  }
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
  const { state, change } = useCitizen();
  const {
    stations,
    refresh,
    isRemoteMode,
    selectedTenantId,
    removedTenantIds,
    selectTenant,
    markTenantRemoved,
  } = useStationFeed();
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<PublicStationSummary[]>([]);
  const [remoteHasMore, setRemoteHasMore] = useState(false);
  const [remoteMeta, setRemoteMeta] = useState<{
    tenantGuide: StationTenantGuide;
    hasReturnStation: boolean;
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [searchError, setSearchError] = useState('');
  const searchSeqRef = useRef(0);

  const visibleTenants = REPORT_TENANT_OPTIONS.filter(
    (opt) => !removedTenantIds.includes(opt.code),
  );
  const activeRentalTenantId = state.ride ? extractTenantCodeFromScopedId(state.ride.id) : undefined;

  async function runRemoteSearch(targetTenantId: string, rawQuery: string) {
    if (removedTenantIds.includes(targetTenantId)) {
      setSearchError('운영이 종료되어 철거된 지자체예요. 다른 지역을 선택해 주세요.');
      return;
    }
    const trimmedQuery = rawQuery.trim();
    if (!trimmedQuery) {
      setSearchError('대여소 이름을 한 글자 이상 입력해 주세요.');
      return;
    }
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setSearchError('');
    try {
      const res = await searchStations(targetTenantId, trimmedQuery);
      if (searchSeqRef.current !== seq) return;
      setRemoteResults(res.data);
      setRemoteHasMore(res.page.hasMore);
      setRemoteMeta({
        tenantGuide: res.page.tenantGuide,
        hasReturnStation: res.page.hasReturnStation,
      });
      setSearchedOnce(true);
    } catch (err) {
      if (searchSeqRef.current !== seq) return;
      if (isTenantRemovedError(err)) {
        markTenantRemoved(targetTenantId);
      }
      setRemoteResults([]);
      setRemoteHasMore(false);
      setRemoteMeta(null);
      setSearchError(getStationErrorMessage(err));
    } finally {
      if (searchSeqRef.current === seq) {
        setSearching(false);
      }
    }
  }

  if (isRemoteMode) {
    const regionBanner = remoteMeta
      ? getStationRegionBanner({
          tenantGuide: remoteMeta.tenantGuide,
          hasReturnStation: remoteMeta.hasReturnStation,
          selectedTenantId,
          activeRentalTenantId,
        })
      : null;
    return (
      <Page title="대여소 검색">
        <View style={styles.tenantRow}>
          {visibleTenants.map((opt) => {
            const active = opt.code === selectedTenantId;
            return (
              <TouchableOpacity
                key={opt.code}
                activeOpacity={0.78}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  searchSeqRef.current += 1;
                  selectTenant(opt.code);
                  setRemoteResults([]);
                  setRemoteHasMore(false);
                  setRemoteMeta(null);
                  setSearchedOnce(false);
                  setSearchError('');
                }}
                style={[styles.tenantPill, active && styles.tenantPillActive]}
              >
                <Copy style={[styles.tenantPillLabel, active && styles.tenantPillLabelActive]}>
                  {opt.name}
                </Copy>
              </TouchableOpacity>
            );
          })}
        </View>
        <Field
          label="대여소 이름"
          placeholder="예: 강남역, 시청역"
          value={query}
          onChangeText={(value) => {
            setQuery(value);
            setSearchError('');
          }}
          returnKeyType="search"
          onSubmitEditing={() => {
            void runRemoteSearch(selectedTenantId, query);
          }}
        />
        <Button
          title="검색"
          icon="search"
          busy={searching}
          disabled={!query.trim()}
          onPress={() => {
            void runRemoteSearch(selectedTenantId, query);
          }}
        />
        {regionBanner ? (
          <Card>
            <Chip tone="amber">지역 안내</Chip>
            <TextLine>{regionBanner.message}</TextLine>
          </Card>
        ) : null}
        {searchError ? (
          <Empty title="대여소를 검색하지 못했어요" description={searchError} />
        ) : searching ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator color={color.accent} />
              <TextLine kind="muted">대여소를 검색하고 있어요.</TextLine>
            </View>
          </Card>
        ) : searchedOnce ? (
          remoteResults.length > 0 ? (
            <>
              {remoteHasMore ? (
                <TextLine kind="muted">
                  검색 결과가 500곳을 넘어요. 검색어를 더 구체적으로 입력해 좁혀 보세요.
                </TextLine>
              ) : null}
              {remoteResults.map((item) => {
                const statusText =
                  item.status === 'PAUSED' || !item.returnAllowed
                    ? formatStationStatusLabel(item.status, item.returnAllowed)
                    : undefined;
                const detail = [
                  item.tenantName ?? getTenantDisplayName(item.tenantId),
                  formatStationInventoryLabel(item.inventory),
                  statusText,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <MenuRow
                    key={item.stationId}
                    title={item.stationName}
                    detail={detail}
                    icon="pin"
                    onPress={() =>
                      open('station', encodeRemoteStationRouteId(item.tenantId, item.stationId))
                    }
                  />
                );
              })}
            </>
          ) : (
            <Empty
              title="검색 결과가 없어요"
              description="다른 대여소 이름으로 다시 검색해 주세요."
            />
          )
        ) : (
          <TextLine kind="muted">선택한 지역의 대여소 이름을 입력해 검색해 주세요.</TextLine>
        )}
      </Page>
    );
  }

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

function RemoteStationDetailView({
  tenantId,
  stationId,
}: {
  tenantId: string;
  stationId: string;
}) {
  const { state } = useCitizen();
  const { markTenantRemoved, refreshRemoteMap } = useStationFeed();
  const [detail, setDetail] = useState<PublicStationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isNotFound, setIsNotFound] = useState(false);
  const [isRemoved, setIsRemoved] = useState(false);
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    let active = true;
    getPublicStationDetail(tenantId, stationId)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setError('');
        setIsNotFound(false);
        setIsRemoved(false);
      })
      .catch((err) => {
        if (!active) return;
        const notFound = isPublicStationNotFoundError(err);
        const removed = isTenantRemovedError(err);
        if (removed) {
          markTenantRemoved(tenantId);
        } else if (notFound) {
          refreshRemoteMap();
        }
        setDetail(null);
        setIsNotFound(notFound);
        setIsRemoved(removed);
        setError(getStationErrorMessage(err));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tenantId, stationId, reloadSeq, markTenantRemoved, refreshRemoteMap]);

  if (loading) {
    return (
      <Page title="대여소 상세">
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">대여소 상세 정보를 불러오고 있어요.</TextLine>
          </View>
        </Card>
      </Page>
    );
  }

  if (error || !detail) {
    return (
      <Page title="대여소 상세">
        <Empty
          title={isNotFound ? '대여소를 찾을 수 없어요' : '대여소 정보를 불러오지 못했어요'}
          description={error || '공개된 대여소 정보가 없어요.'}
        />
        {isRemoved ? (
          <Button title="이용 내역 보기" onPress={() => open('records')} />
        ) : !isNotFound ? (
          <Button
            title="다시 불러오기"
            onPress={() => {
              setLoading(true);
              setError('');
              setReloadSeq((seq) => seq + 1);
            }}
          />
        ) : null}
        <Button title="대여소 검색" secondary onPress={() => open('search')} />
      </Page>
    );
  }

  const activeRentalTenantId = state.ride ? extractTenantCodeFromScopedId(state.ride.id) : undefined;
  const regionBanner = getStationRegionBanner({
    tenantGuide: detail.tenantGuide,
    hasReturnStation: detail.hasReturnStation,
    selectedTenantId: detail.tenantId,
    activeRentalTenantId,
  });

  return (
    <Page title={detail.stationName} subtitle={detail.address}>
      {regionBanner ? (
        <Card>
          <Chip tone="amber">지역 안내</Chip>
          <TextLine>{regionBanner.message}</TextLine>
          {regionBanner.showReturnReportAction ? (
            <Button title="반납 문제 신고" secondary onPress={() => open('report', 'return')} />
          ) : null}
        </Card>
      ) : null}
      <Card>
        <View style={styles.stationTagRow}>
          <Chip tone={detail.status === 'PAUSED' || !detail.returnAllowed ? 'amber' : 'plain'}>
            {formatStationStatusLabel(detail.status, detail.returnAllowed)}
          </Chip>
        </View>
        <InfoRow label="관할 지자체" value={detail.tenantName ?? getTenantDisplayName(detail.tenantId)} />
        <InfoRow label="대여 가능 수량" value={formatStationInventoryLabel(detail.inventory)} />
        <InfoRow label="거치대 수" value={`${detail.rackCount}대`} />
        <InfoRow label="운영시간" value={detail.operatingHours ?? '정보 없음'} />
        <InfoRow label="휴무 안내" value={detail.closedDays ?? '정보 없음'} />
      </Card>
      <Card>
        <TextLine kind="heading">포화도 · 마일리지</TextLine>
        {/* TODO(prediction·mileage API 연동): API-PRD-01 포화도 및 API-MIL-07 마일리지 연동 시 표시 */}
        <TextLine kind="muted">
          포화도와 마일리지 적립 정보는 해당 서비스 연동 후 함께 표시돼요.
        </TextLine>
      </Card>
      <Button title="대여소 검색" secondary onPress={() => open('search')} />
    </Page>
  );
}

export function StationDetail({ id }: { id?: string }) {
  const { stations, refresh } = useStationFeed();
  const remoteTarget = decodeRemoteStationRouteId(id);
  if (remoteTarget) {
    return (
      <RemoteStationDetailView
        tenantId={remoteTarget.tenantId}
        stationId={remoteTarget.stationId}
      />
    );
  }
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
  tenantRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  tenantPill: {
    minHeight: 32,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: '#FFFFFFF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tenantPillActive: { borderColor: color.accent, backgroundColor: color.soft },
  tenantPillLabel: { ...type.caption, color: color.muted },
  tenantPillLabelActive: { color: color.accent, fontWeight: '600' },
  tenantStatusPill: {
    minHeight: 32,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: '#FFFFFFF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  regionBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#FFFFFFF5',
    borderWidth: 1,
    borderColor: '#F0D89A',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  regionBannerText: { ...type.caption, color: color.ink, flex: 1 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
