import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { bikeTenant, isDemoBike, stations, tenantFor } from './data';
import { type } from './typography';
import { finishRide, open, passProduct, usableForBike, useCitizen, useClock } from './session';
import { Button, Card, Chip, color, Copy, Empty, Field, HomeButton, Icon, InfoRow, Page, TextLine, won } from './ui';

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
  const [outcome, setOutcome] = useState<'success' | 'failure' | 'timeout'>('success');
  const available = state.passes.filter((pass) => usableForBike(pass));
  const pass = available.find((item) => item.id === passId) ?? available[0];

  if (!isDemoBike(id)) return <Page title="자전거를 찾을 수 없어요"><Button title="QR 대여" onPress={() => open('scan')} /></Page>;
  if (state.ride) return <RideScreen />;

  return (
    <Page title="대여 확인" subtitle={tenantFor(bikeTenant).name + ' · 체험 자전거'}>
      <Card>
        <Icon name="bike" size={32} />
        <InfoRow label="자전거 번호" value={id} />
        <TextLine kind="muted">잠금이 해제되면 이용 시간이 시작돼요.</TextLine>
      </Card>
      {state.arrears ? <Empty title="미납 요금이 있어요" description="모든 미납 요금을 납부한 뒤 새로 대여할 수 있어요." /> :
        !pass ? <Empty title="사용할 이용권이 필요해요" description="한빛시 이용권 구매 후 자전거를 대여할 수 있어요." /> :
        <Card>
          <TextLine kind="heading">사용할 이용권</TextLine>
          {available.map((item) => <Button key={item.id} title={(item.id === pass.id ? '✓ ' : '') + (passProduct(item)?.name ?? '이용권')} secondary onPress={() => selectPass(item.id)} />)}
          <TextLine kind="muted">체험용 잠금 해제 응답</TextLine>
          <View style={styles.segment}>
            {(['success', 'failure', 'timeout'] as const).map((mode, index) => <Pressable accessibilityRole="button" accessibilityState={{ selected: mode === outcome }} key={mode} onPress={() => setOutcome(mode)}
              style={[styles.segmentItem, mode === outcome && styles.segmentActive]}><Copy style={styles.segmentText}>{['성공', '실패', '시간 초과'][index]}</Copy></Pressable>)}
          </View>
        </Card>}
      <Button title={state.arrears ? '미납 요금 보기' : !pass ? '이용권 보기' : '잠금 해제 요청'} icon="lock"
        onPress={() => {
          if (state.arrears) { open('arrears', undefined, id); return; }
          if (!pass) { open('catalog', bikeTenant, id); return; }
          const now = Date.now();
          change((value) => value.ride || (value.unlock && now < value.unlock.until) ? value : {
            ...value, unlock: { bike: id, until: now + (outcome === 'timeout' ? 30_000 : 1600), outcome, mode: 'rental', passId: pass.id },
          });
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

const formatTime = (seconds: number) => Math.floor(seconds / 60).toString().padStart(2, '0') + ':' + (seconds % 60).toString().padStart(2, '0');

export function RideScreen() {
  const { state, change } = useCitizen();
  const now = useClock();
  const ride = state.ride;
  if (!ride) return <Page title="진행 중인 이용이 없어요"><HomeButton /></Page>;
  const elapsed = Math.max(0, Math.floor((now - ride.started) / 1000));
  const remaining = ride.minutes * 60 - elapsed;
  return (
    <Page title="이용 중" subtitle={'자전거 ' + ride.bike + ' · 한빛시'}>
      <View style={styles.rideHero}>
        <View style={styles.heroIcon}><Icon name="clock" tint="white" size={28} /></View>
        <Copy style={styles.heroLabel}>{ride.temp ? '임시잠금 중 · 이용 시간 계속' : remaining < 0 ? '연체 시간' : '남은 이용 시간'}</Copy>
        <Copy style={styles.heroTime}>{formatTime(Math.abs(remaining))}</Copy>
        <Copy style={styles.heroLabel}>이용 경과 {Math.floor(elapsed / 60)}분</Copy>
      </View>
      <Card>
        <InfoRow label="이용 시작" value={new Date(ride.started).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} />
        <InfoRow label="예상 초과 요금" value={won(Math.max(0, Math.ceil(-remaining / 300)) * 200)} />
        <TextLine kind="muted">같은 지역의 운영 중인 대여소에서 레버를 잠그면 반납할 수 있어요.</TextLine>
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
  const [simulator, showSimulator] = useState(false);
  if (!state.ride) return <Result />;
  return (
    <Page title="반납 방법">
      <Card>
        <TextLine kind="heading">1. 한빛시 대여소에 도착하세요</TextLine>
        <TextLine>자전거를 운영 중인 대여소에 세워 주세요.</TextLine>
        <TextLine kind="heading">2. 자전거의 레버를 잠그세요</TextLine>
        <TextLine>잠금장치가 대여소를 인식하면 반납 결과가 반영됩니다.</TextLine>
      </Card>
      <Button title="이용 상태 보기" onPress={() => router.back()} />
      <Button title="반납 확인이 안 돼요" secondary onPress={() => open('report', 'return')} />
      <Button title={simulator ? '테스트 도구 닫기' : '잠금장치 체험 열기'} secondary onPress={() => showSimulator(!simulator)} />
      {simulator ? <Card>
        <Chip>테스트 전용</Chip>
        <TextLine kind="muted">가상 단말의 잠금 이벤트를 재현합니다.</TextLine>
        <Button title="한빛 중앙공원에서 잠금" disabled={state.ride.temp} onPress={() => {
          const now = Date.now();
          change((value) => finishRide(value, stations.find((item) => item.id === 'central')?.name ?? '한빛시 대여소', now));
          router.replace({ pathname: '/citizen/[screen]', params: { screen: 'result' } });
        }} />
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
  return (
    <Page title="반납이 완료됐어요" subtitle={trip.station}>
      <Card>
        <View style={styles.resultIcon}><Icon name="check" size={28} /></View>
        <InfoRow label="반납 시각" value={new Date(trip.ended).toLocaleTimeString('ko-KR')} />
        <InfoRow label="이용 시간" value={Math.floor((trip.ended - trip.started) / 60_000) + '분'} />
        <InfoRow label="초과 요금" value={won(trip.fee)} />
        <InfoRow label="적립 마일리지" value={'+' + trip.points + 'P'} />
      </Card>
      <HomeButton />
      <Button secondary title={trip.fee ? '미납 요금 보기' : '이용 내역 보기'} onPress={() => open(trip.fee ? 'arrears' : 'records')} />
    </Page>
  );
}

const styles = StyleSheet.create({
  scanner: { height: 256, borderRadius: 22, overflow: 'hidden', backgroundColor: '#122E28', justifyContent: 'center', alignItems: 'center' },
  scannerFrame: { width: 155, height: 155, borderWidth: 2, borderColor: '#BDE2C9', borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  segment: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  segmentItem: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: color.line, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: color.soft, borderColor: color.accent },
  segmentText: { ...type.label, color: color.ink, flexShrink: 1 },
  rideHero: { backgroundColor: color.accent, borderRadius: 24, padding: 24, alignItems: 'center', gap: 9 },
  heroIcon: { backgroundColor: '#FFFFFF25', borderRadius: 16, width: 49, height: 49, alignItems: 'center', justifyContent: 'center' },
  heroTime: { ...type.amount, color: 'white', fontSize: 51, lineHeight: 62, textAlign: 'center' },
  heroLabel: { ...type.label, color: '#E2F2E9', textAlign: 'center' },
  resultIcon: { width: 55, height: 55, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: color.soft },
});
