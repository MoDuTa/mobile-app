import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { bikeTenant, isDemoBike, tenantFor } from './data';
import { mileageSummary, useStationFeed } from './station-feed';
import { type } from './typography';
import { openCardRegistration, PaymentCardPicker } from './pay';
import { cardLabel, demoOveragePolicy, overageFee } from './pay-model';
import { formatRideTime, rideTiming } from './ride-time';
import { arrearsTotal, finishRide, open, passProduct, requestRental, selectedCard, tripFeeStatus, tripPayment, usableForBike, useCitizen, useClock } from './session';
import { Button, Card, Chip, color, Copy, Empty, Field, HomeButton, Icon, InfoRow, MenuRow, Page, TextLine, won } from './ui';

export function Scan() {
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraFailed, setCameraFailed] = useState(false);
  const [number, setNumber] = useState('');
  const [error, setError] = useState('');
  const requested = useRef(false);
  const submitted = useRef(false);
  const cameraActive = focused && !!permission?.granted && !cameraFailed;

  useEffect(() => {
    if (Platform.OS === 'web' || !focused || permission?.status !== 'undetermined' || requested.current) return;
    requested.current = true;
    void requestPermission().catch(() => setCameraFailed(true));
  }, [focused, permission?.status, requestPermission]);

  function lookup(value: string) {
    const bike = value.trim().replace(/^moduta:/i, '').padStart(6, '0');
    if (!isDemoBike(bike)) {
      setError('체험 자전거를 찾을 수 없어요. 예시 번호 012345를 입력해 보세요.');
      return;
    }
    if (submitted.current) return;
    submitted.current = true;
    router.replace({ pathname: '/citizen/[screen]', params: { screen: 'rental', id: bike } });
  }

  function enableCamera() {
    if (permission?.granted) {
      setCameraFailed(false);
      return;
    }
    void requestPermission().then(() => setCameraFailed(false)).catch(() => setCameraFailed(true));
  }

  return (
    <Page title="자전거 QR 대여" subtitle="자전거에 붙은 QR을 사각형 안에 맞춰 주세요.">
      <View style={styles.scanner}>
        {cameraActive ? (
          <CameraView style={StyleSheet.absoluteFill} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => lookup(data)} onMountError={() => setCameraFailed(true)} />
        ) : null}
        <View pointerEvents="none" style={styles.scannerFrame}>{!cameraActive ? <Icon name="scan" size={48} tint="white" /> : null}</View>
      </View>
      {!cameraActive && (permission?.canAskAgain !== false || cameraFailed) ? (
        <Button title={cameraFailed ? '카메라 다시 열기' : '카메라 켜기'} icon="scan" secondary onPress={enableCamera} />
      ) : null}
      {cameraFailed || permission?.status === 'denied' ? <TextLine kind="muted">카메라를 사용할 수 없으면 자전거 번호를 입력해 주세요.</TextLine> : null}
      <Field label="자전거 번호" placeholder="체험 번호 012345" keyboardType="number-pad" value={number}
        onChangeText={(value) => { setNumber(value); setError(''); }} onSubmitEditing={() => lookup(number)} />
      {error ? <TextLine kind="danger">{error}</TextLine> : null}
      <Button title="자전거 확인" disabled={!number.trim()} onPress={() => lookup(number)} />
    </Page>
  );
}

export function Rental({ id }: { id?: string }) {
  const { state, change } = useCitizen();
  const [passId, selectPass] = useState<string>();
  const [cardId, selectCard] = useState<string>();
  const card = selectedCard(state, cardId);
  const due = arrearsTotal(state);
  const [showSimulation, setShowSimulation] = useState(false);
  const [outcome, setOutcome] = useState<'success' | 'failure' | 'timeout'>('success');
  const available = state.passes.filter((pass) => usableForBike(pass));
  const pass = available.find((item) => item.id === passId) ?? available[0];

  if (!isDemoBike(id)) return <Page title="자전거를 찾을 수 없어요"><Button title="QR 대여" onPress={() => open('scan')} /></Page>;
  if (state.ride) return <RideScreen />;

  return (
    <Page title="대여 확인" subtitle={tenantFor(bikeTenant).name + ' · ' + tenantFor(bikeTenant).serviceName}>
      <Card>
        <Icon name="bike" size={32} />
        <InfoRow label="자전거 번호" value={id} />
        <TextLine kind="muted">잠금이 해제되면 이용 시간이 시작돼요.</TextLine>
        {pass ? <InfoRow label="기본 이용 시간" value={(passProduct(pass)?.minutes ?? 60) + '분'} /> : null}
      </Card>
      {due ? <Empty title="미납 요금이 있어요" description="모든 미납 요금을 납부한 뒤 새로 대여할 수 있어요." /> :
        !pass ? <Empty title="사용할 이용권이 필요해요" description="따릉이 이용권 구매 후 자전거를 대여할 수 있어요." /> :
        <Card>
          <TextLine kind="heading">사용할 이용권</TextLine>
          {available.map((item) => <Button key={item.id} title={(item.id === pass.id ? '✓ ' : '') + (passProduct(item)?.name ?? '이용권')} secondary onPress={() => selectPass(item.id)} />)}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showSimulation }}
            style={styles.simulationToggle} onPress={() => setShowSimulation((visible) => !visible)}>
            <TextLine kind="muted">{outcome === 'success' ? '체험 설정' : outcome === 'failure' ? '체험 설정 · 실패 선택됨' : '체험 설정 · 시간 초과 선택됨'}</TextLine>
          </Pressable>
          {showSimulation ? <View style={styles.segment}>
            {(['success', 'failure', 'timeout'] as const).map((mode, index) => <Pressable accessibilityRole="button" accessibilityState={{ selected: mode === outcome }} key={mode} onPress={() => setOutcome(mode)}
              style={[styles.segmentItem, mode === outcome && styles.segmentActive]}><Copy style={styles.segmentText}>{['성공', '실패', '시간 초과'][index]}</Copy></Pressable>)}
          </View> : null}
        </Card>}
      {!due && pass ? <PaymentCardPicker title="초과 요금 결제 카드" card={card} onSelect={selectCard}
        onAdd={() => openCardRegistration('rental', id)}
        description={'기본 시간을 넘기면 ' + demoOveragePolicy.intervalMinutes + '분마다 ' + won(demoOveragePolicy.rate) + '씩 결제돼요.'} /> : null}
      <Button title={due ? '미납 요금 보기' : !pass ? '이용권 보기' : '잠금 해제 요청'} icon="lock" disabled={!due && !!pass && !card}
        onPress={() => {
          if (due) { open('arrears', undefined, id); return; }
          if (!pass) { open('catalog', bikeTenant, id); return; }
          if (!card) return;
          const now = Date.now();
          change((value) => requestRental(value, id, pass.id, card.id, outcome, now));
          open('unlock');
        }} />
    </Page>
  );
}

export function UnlockScreen() {
  const { state, change } = useCitizen();
  const now = useClock();
  const request = state.unlock;
  if (!request && state.ride) return <RideScreen />;
  if (!request) return <Page title="잠금 해제 요청이 없어요"><Button title="QR 대여" onPress={() => open('scan')} /></Page>;
  const failed = now >= request.until && request.outcome !== 'success';
  return (
    <Page title={failed ? '잠금 해제를 확인하지 못했어요' : '잠금 해제 확인 중'} subtitle={'자전거 ' + request.bike}>
      <Card>
        <Chip tone={failed ? 'red' : 'amber'}>{failed ? '해제 실패' : '응답 대기'}</Chip>
        <TextLine>{failed ? '자전거가 잠겨 있는지 확인해 주세요.' : '잠금장치에서 응답이 오면 이용 상태를 확인할 수 있어요.'}</TextLine>
      </Card>
      {failed ? <>
        <Button title="다시 시도" onPress={() => {
          change((value) => ({ ...value, unlock: null }));
          router.replace({ pathname: '/citizen/[screen]', params: { screen: request.mode === 'resume' ? 'ride' : 'rental', id: request.bike } });
        }} />
        <Button title="해제 실패 신고" secondary onPress={() => open('report', 'unlock')} />
      </> : null}
    </Page>
  );
}

export function RideScreen() {
  const { state, change } = useCitizen();
  const now = useClock();
  const ride = state.ride;
  if (!ride) return <Page title="진행 중인 이용이 없어요"><HomeButton /></Page>;
  const { elapsedMs, overdue } = rideTiming(ride, now);
  const warningText = overdue && styles.heroWarningText;
  return (
    <Page title="이용 중" subtitle={'자전거 ' + ride.bike + ' · 따릉이'}>
      <View style={[styles.rideHero, overdue && styles.rideHeroOverdue]}>
        <View aria-hidden style={[styles.heroIcon, overdue && styles.heroIconOverdue]}>
          {overdue ? <Copy style={styles.heroWarningMark}>!</Copy> : <Icon name="clock" tint="white" size={28} />}
        </View>
        <Copy accessibilityLiveRegion="polite" style={[styles.heroLabel, warningText]}>
          {overdue ? '누적 이용 시간 · 대여 시간 초과' : '누적 이용 시간'}
        </Copy>
        <Copy style={[styles.heroTime, warningText]}>{formatRideTime(Math.floor(elapsedMs / 1_000))}</Copy>
        {overdue ? <Copy style={[styles.heroLabel, warningText]}>연체 경과 {Math.floor((elapsedMs - ride.minutes * 60_000) / 60_000)}분</Copy> : null}
        {ride.temp ? <Copy style={[styles.heroNote, warningText]}>임시잠금 중에도 이용 시간이 계속돼요.</Copy> : null}
        {overdue ? <Copy style={[styles.heroNote, warningText]}>
          {ride.temp ? '임시잠금을 해제하고 반납해 주세요.' : '가까운 등록 대여소에 반납해 주세요.'}
        </Copy> : null}
      </View>
      <Card>
        <InfoRow label="이용 시작" value={new Date(ride.started).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} />
        <InfoRow label="예상 초과 요금" value={won(overageFee(ride.minutes, elapsedMs, ride.policy))} />
        {ride.billing ? <InfoRow label="초과 요금 결제 카드" value={cardLabel(ride.billing.card)} /> : null}
        <TextLine kind="muted">같은 서비스의 등록 대여소라면 언제든 반납할 수 있어요.</TextLine>
      </Card>
      <Button title={ride.temp ? '임시잠금 해제' : '반납 방법'} icon={ride.temp ? 'lock' : 'pin'} onPress={() => {
        if (!ride.temp) { open('return-guide'); return; }
        const timestamp = Date.now();
        change((value) => !value.ride?.temp || value.unlock ? value : { ...value, unlock: { bike: ride.bike, until: timestamp + 1500, outcome: 'success', mode: 'resume', passId: '' } });
        open('unlock');
      }} />
      <Button title="반납 확인이 안 돼요" secondary onPress={() => open('report', 'return')} />
    </Page>
  );
}

export function ReturnGuide() {
  const { state, change } = useCitizen();
  const { stations, refresh } = useStationFeed();
  const [simulator, showSimulator] = useState(false);
  const [choosingStation, setChoosingStation] = useState(false);
  const [stationId, setStationId] = useState('seoul-gwanghwamun');
  const returnStations = stations.filter((station) => station.tenant === bikeTenant).slice(0, 20);
  const selectedStation = returnStations.find((station) => station.id === stationId) ?? returnStations[0];
  const ride = state.ride;
  if (!ride) return <Result />;

  function lockAtStation(now: number, overage = false, failure = false) {
    if (!ride || !selectedStation) return;
    const returnMileage = mileageSummary(selectedStation, refresh);
    change((value) => finishRide(value, ride.id, selectedStation.name, now, { overage, failure }, {
      returnPoints: returnMileage.returnPoints,
      returnStationId: selectedStation.id,
    }));
    router.replace({ pathname: '/citizen/[screen]', params: { screen: 'result', id: ride.id } });
  }

  return (
    <Page title="반납 방법">
      <Card>
        <TextLine kind="heading">1. 따릉이 대여소에 세워 주세요</TextLine>
        <TextLine>서울시 내 따릉이 등록 대여소 어디서든 시간 제한 없이 반납할 수 있어요.</TextLine>
        <TextLine kind="heading">2. 자전거의 레버를 잠그세요</TextLine>
        <TextLine>주차 구역에서 자전거 뒷바퀴의 잠금 레버를 내려 주세요.</TextLine>
        <TextLine kind="heading">3. 반납 완료를 확인하세요</TextLine>
        <TextLine>앱에서 반납 완료 화면을 확인하면 이용이 끝나요.</TextLine>
      </Card>
      <Button title="이용 상태 보기" onPress={() => router.back()} />
      <Button title="반납 확인이 안 돼요" secondary onPress={() => open('report', 'return')} />
      <Button title={simulator ? '테스트 도구 닫기' : '잠금장치 체험 열기'} secondary onPress={() => showSimulator(!simulator)} />
      {simulator ? <Card>
        <Chip>테스트 전용</Chip>
        <TextLine kind="muted">가상 단말의 잠금 이벤트를 재현합니다.</TextLine>
        <MenuRow title="반납 대여소 선택" detail={selectedStation?.name} icon="pin" onPress={() => setChoosingStation(!choosingStation)} />
        {choosingStation ? returnStations.map((station) => (
          <MenuRow key={station.id} title={station.name} detail={station.id === stationId ? '선택됨' : undefined} icon="pin" onPress={() => {
            setStationId(station.id);
            setChoosingStation(false);
          }} />
        )) : null}
        <Button title="선택한 대여소에서 잠금" disabled={ride.temp || !selectedStation} onPress={() => lockAtStation(Date.now())} />
        <Button title="초과 요금 결제 체험" disabled={ride.temp || !selectedStation || !ride.billing} secondary onPress={() => lockAtStation(Date.now(), true)} />
        <Button title="초과 요금 결제 실패 체험" disabled={ride.temp || !selectedStation || !ride.billing} secondary onPress={() => lockAtStation(Date.now(), true, true)} />
        <Button title="대여소 밖에서 잠금" secondary onPress={() => {
          change((value) => ({ ...value, ride: value.ride && { ...value.ride, temp: true } }));
          router.back();
        }} />
      </Card> : null}
    </Page>
  );
}

export function Result({ id }: { id?: string }) {
  const { state } = useCitizen();
  const trip = id ? state.trips.find((item) => item.id === id) : state.trips[0];
  if (!trip) return <Page title="이용 결과를 찾을 수 없어요"><HomeButton /></Page>;
  const feeStatus = tripFeeStatus(state, trip);
  const payment = tripPayment(state, trip);
  const feeTitle = {
    none: '추가 결제 없음', processing: '초과 요금 결제 확인 중', paid: '초과 요금 결제 완료', due: '미납 요금 발생',
    unknown: '이전 이용의 초과 요금',
  }[feeStatus];
  return (
    <Page title="반납이 완료됐어요" subtitle={trip.station}>
      <Card>
        <Chip tone={feeStatus === 'due' || feeStatus === 'processing' ? 'amber' : 'plain'}>{feeTitle}</Chip>
        {trip.fee ? <>
          <TextLine kind="amount">{won(trip.fee)}</TextLine>
          <InfoRow label="자전거 서비스" value="서울특별시 · 따릉이" />
        </> : null}
        {payment?.card ? <InfoRow label="결제 카드" value={cardLabel(payment.card)} /> : null}
        {feeStatus === 'processing' ? <TextLine kind="muted">결제 결과가 확인되면 이용 내역에 반영돼요.</TextLine> : null}
        {feeStatus === 'due' ? <Button title="미납 요금 결제" onPress={() => open('arrears')} /> : null}
      </Card>
      <Card>
        <TextLine kind="heading">이용 내역</TextLine>
        <InfoRow label="반납 시각" value={new Date(trip.ended).toLocaleTimeString('ko-KR')} />
        <InfoRow label="이용 시간" value={Math.floor((trip.ended - trip.started) / 60_000) + '분'} />
        {trip.points > 0 ? (
          <>
            <InfoRow label="적립 마일리지" value={'+' + trip.points.toLocaleString('ko-KR') + 'P'} />
            {trip.earns?.map((earn) => (
              <InfoRow
                key={`${earn.earnSide}-${earn.occurredAt}`}
                label={earn.earnSide === 'RENT' ? `대여 적립 (${earn.stationName})` : `반납 적립 (${earn.stationName})`}
                value={'+' + earn.amount.toLocaleString('ko-KR') + 'P'}
              />
            ))}
          </>
        ) : null}
      </Card>
      <HomeButton />
      <Button secondary title="이용 내역 보기" onPress={() => open('records')} />
    </Page>
  );
}

const styles = StyleSheet.create({
  scanner: { height: 256, borderRadius: 22, overflow: 'hidden', backgroundColor: '#122E28', justifyContent: 'center', alignItems: 'center' },
  scannerFrame: { width: 155, height: 155, borderWidth: 2, borderColor: '#BDE2C9', borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  simulationToggle: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  segment: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  segmentItem: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: color.line, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: color.soft, borderColor: color.accent },
  segmentText: { ...type.label, color: color.ink, flexShrink: 1 },
  rideHero: { backgroundColor: color.accent, borderRadius: 24, borderWidth: 1, borderColor: 'transparent', padding: 24, alignItems: 'center', gap: 9 },
  rideHeroOverdue: { backgroundColor: color.dangerBg, borderColor: '#E9B8BE' },
  heroIcon: { backgroundColor: '#FFFFFF25', borderRadius: 16, width: 49, height: 49, alignItems: 'center', justifyContent: 'center' },
  heroIconOverdue: { backgroundColor: '#F5D2D7' },
  heroWarningMark: { ...type.heading, color: color.danger, fontSize: 27, lineHeight: 32 },
  heroTime: { ...type.amount, color: 'white', fontSize: 51, lineHeight: 62, textAlign: 'center' },
  heroLabel: { ...type.label, color: '#E2F2E9', textAlign: 'center' },
  heroNote: { ...type.caption, color: '#E2F2E9', textAlign: 'center' },
  heroWarningText: { color: color.danger },
});
