import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { cityServiceFor } from './city-passes';
import { stationCount, stations, tenantFor, type Station } from './data';
import { open, useCitizen, type Screen } from './session';
import { Button, Card, Chip, color, Copy, Empty, Field, Icon, InfoRow, MenuRow, Page, TextLine, type IconName } from './ui';

import { type } from './typography';

export function MapHome() {
  const { state, ready, change } = useCitizen();
  const [selectedId, setSelectedId] = useState<string>();
  const selected = stations.find((station) => station.id === selectedId);
  const tenant = selected ? tenantFor(selected.tenant) : undefined;
  const action: { label: string; icon: IconName; screen: Screen } = state.ride
    ? { label: '이용 중인 자전거 보기', icon: 'clock', screen: 'ride' }
    : state.unlock && state.member
      ? { label: '잠금 해제 상태 보기', icon: 'lock', screen: 'unlock' }
      : { label: '자전거 QR 대여', icon: 'scan', screen: 'scan' };

  return (
    <View style={styles.page}>
      <Image source={require('@/assets/citizen/map-terrain.png')} contentFit="cover"
        style={StyleSheet.absoluteFill} accessible={false} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Copy accessible={false} style={[styles.mapLabel, { left: '13%', top: '34%' }]}>
          문화거리
        </Copy>
        <Copy accessible={false} style={[styles.mapLabel, { left: '55%', top: '58%' }]}>
          중앙공원
        </Copy>
      </View>

      <SafeAreaView pointerEvents="box-none" style={styles.searchOverlay} edges={['top', 'left', 'right']}>
        <View style={styles.searchControls}>
          <Pressable accessibilityRole="button" onPress={() => open('search')} style={styles.search}>
            <Icon name="search" size={21} tint={color.muted} />
            <Copy style={styles.searchText}>대여소 이름으로 검색</Copy>
          </Pressable>
        </View>
      </SafeAreaView>

      {stations.map((station) => (
        <Pressable key={station.id} accessibilityRole="button"
          accessibilityLabel={station.name + ', ' + stationCount(station)}
          accessibilityState={{ selected: station.id === selectedId }}
          onPress={() => {
            setSelectedId(station.id);
            change((value) => ({ ...value, mapStationId: station.id }));
          }}
          style={[
            styles.marker,
            { left: (station.x + '%') as `${number}%`, top: (station.y + '%') as `${number}%` },
            station.id === selectedId && styles.markerActive,
          ]}>
          <Copy maxFontSizeMultiplier={1.25} style={[styles.markerText, station.id === selectedId && styles.markerTextActive]}>
            {station.bikes ?? '?'}
          </Copy>
        </Pressable>
      ))}

      <SafeAreaView pointerEvents="box-none" style={styles.bottomOverlay} edges={['left', 'right']}>
        <View pointerEvents="box-none" style={styles.bottomControls}>
          {selected && tenant ? (
            <View style={styles.summary}>
              <View style={styles.summaryRow}>
                <Pressable accessibilityRole="button" accessibilityLabel={selected.name + ' 상세'}
                  onPress={() => open('station', selected.id)} style={styles.stationHeading}>
                  <View style={styles.stationCopy}>
                    <TextLine kind="heading">{selected.name}</TextLine>
                    <TextLine kind="muted">{tenant.name}</TextLine>
                  </View>
                  <Icon name="arrow" size={16} tint={color.muted} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="대여소 요약 닫기"
                  onPress={() => setSelectedId(undefined)} style={styles.closeSummary}>
                  <Copy style={styles.closeLabel}>닫기</Copy>
                </Pressable>
              </View>
              {tenant.rental ? (
                <View style={styles.tags}>
                  <Chip tone={selected.stale || selected.bikes === null ? 'amber' : 'green'}>{stationCount(selected)}</Chip>
                  {selected.stale ? <Chip tone="amber">갱신 지연</Chip> : null}
                </View>
              ) : <TextLine kind="muted">조회 전용 · 이 대여소에서는 대여할 수 없어요.</TextLine>}
            </View>
          ) : null}
          <View style={styles.rentAction}>
            <Button disabled={!ready} icon={action.icon} title={action.label} onPress={() => open(action.screen)} />
          </View>
          <View pointerEvents="none" style={styles.mapSource}><Copy style={styles.sourceText}>예시 지도</Copy></View>
        </View>
      </SafeAreaView>
    </View>
  );
}

export function Search() {
  const { change } = useCitizen();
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
  const station = stations.find((item) => item.id === id);
  if (!station) return <Page title="대여소를 찾을 수 없어요"><Button title="검색" onPress={() => open('search')} /></Page>;
  return (
    <Page title={station.name} subtitle={station.address}>
      <StationInfo station={station} />
      <MenuRow title="이용·반납 안내" icon="help" onPress={() => open('policy', station.tenant)} />
      {cityServiceFor(station.tenant) ? <Button title="이용권 보기" icon="ticket" onPress={() => open('catalog', station.tenant)} /> : null}
      {!tenantFor(station.tenant).rental ? <TextLine kind="muted">이 대여소의 실제 대여는 운영사 앱에서 이용해 주세요.</TextLine> : null}
    </Page>
  );
}

function StationInfo({ station }: { station: Station }) {
  return (
    <Card>
      <TextLine kind="heading">{stationCount(station)}</TextLine>
      <InfoRow label="재고 정보" value={station.bikes === null ? '확인 불가' : station.stale ? '마지막 수량 · 갱신 지연' : '예시 데이터'} />
      <InfoRow label="운영 시간" value={station.tenant === 'demo' ? '매일 06:00–24:00' : '미제공'} />
      {station.reward ? <InfoRow label="마일리지" value={station.reward + ' 시 적립 대상'} /> : null}
    </Card>
  );
}

export function Policy({ id }: { id?: string }) {
  return (
    <Page title="이용·반납 안내">
      {id === 'seoul' ? <Empty title="조회 전용 지역" description="이 지역에서는 지도와 대여소 정보를 조회할 수 있어요." /> :
        <Card>
          <TextLine kind="heading">한빛시 체험 정책</TextLine>
          <InfoRow label="운영 시간" value="매일 06:00–24:00" />
          <InfoRow label="초과 요금" value="5분 단위 200원 (예시)" />
          <TextLine>같은 지역의 운영 중인 대여소에서 레버를 잠그면 반납할 수 있어요.</TextLine>
          <TextLine kind="muted">다른 곳에서 잠그면 임시잠금 상태가 되고 이용 시간이 계속 흘러요.</TextLine>
        </Card>}
    </Page>
  );
}


const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#E8EDE4' },
  searchOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 3 },
  searchControls: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, gap: 8, alignItems: 'flex-start' },
  search: { width: '100%', minHeight: 54, paddingHorizontal: 15, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 10, boxShadow: '0 3px 14px rgba(18,46,40,.12)' },
  searchText: { ...type.body, flex: 1, minWidth: 0, color: color.muted },
  mapLabel: { position: 'absolute', ...type.label, color: '#405C50', fontSize: 12, lineHeight: 17 },
  marker: { position: 'absolute', width: 46, height: 46, marginLeft: -23, marginTop: -23, backgroundColor: color.white, borderColor: '#8FB9A7', borderWidth: 1, borderRadius: 23, alignItems: 'center', justifyContent: 'center', elevation: 3, boxShadow: '0 2px 6px rgba(18,46,40,.17)' },
  markerActive: { backgroundColor: color.accent, borderWidth: 3, borderColor: color.white, zIndex: 1 },
  markerText: { ...type.action, color: color.accent },
  markerTextActive: { color: color.white },
  bottomOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 2 },
  bottomControls: { width: '100%', maxWidth: 620, alignSelf: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
  summary: { backgroundColor: color.white, borderWidth: 1, borderColor: color.line, borderRadius: 19, padding: 12, gap: 6, boxShadow: '0 4px 18px rgba(18,46,40,.16)' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stationHeading: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 9 },
  stationCopy: { flex: 1, minWidth: 0 },
  closeSummary: { flexShrink: 0, minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4 },
  closeLabel: { ...type.caption, color: color.muted },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  rentAction: { alignSelf: 'center', minWidth: 198, maxWidth: '100%', borderRadius: 15, boxShadow: '0 4px 16px rgba(18,46,40,.23)' },
  mapSource: { alignSelf: 'flex-start', backgroundColor: '#FFFFFFE6', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  sourceText: { ...type.caption, fontSize: 11, lineHeight: 15, color: color.muted },
});
