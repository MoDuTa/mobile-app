import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { bikeTenant, isDemoBike, stations } from './data';
import { open, useCitizen, useClock, type DemoReport } from './session';
import { Button, Card, Chip, Field, InfoRow, MenuRow, Page, TextLine, type IconName } from './ui';

const categories = [
  { id: 'fault', title: '자전거 고장', detail: '브레이크, 페달, 잠금장치 등', icon: 'bike' },
  { id: 'loss', title: '자전거 분실', detail: '빌린 자전거의 위치를 찾을 수 없어요.', icon: 'search' },
  { id: 'theft', title: '자전거 도난', detail: '도난이 의심되거나 확인됐어요.', icon: 'lock' },
  { id: 'inventory', title: '대여소 재고 불일치', detail: '지도에 표시된 수량이 현장과 달라요.', icon: 'pin' },
] as const satisfies readonly { id: string; title: string; detail: string; icon: IconName }[];

export function Report({ id }: { id?: string }) {
  const { state, change } = useCitizen();
  const category = categories.find((item) => item.id === id);
  const [content, setContent] = useState('');
  const [bike, setBike] = useState('');
  const [stationId, setStationId] = useState<string>();
  const [showStations, setShowStations] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<DemoReport>();
  const submitting = useRef(false);

  const isReturn = id === 'return';
  const isUnlock = id === 'unlock';
  const contextual = isReturn || isUnlock;
  const request = state.unlock;
  const now = useClock(!!request && request.outcome !== 'success');
  const failedUnlock = request && request.outcome !== 'success' && now >= request.until ? request : undefined;
  const returnRide = isReturn ? state.ride : undefined;
  const unlock = isUnlock ? failedUnlock : undefined;
  const relatedKey = returnRide ? 'return:' + returnRide.id : unlock ? 'unlock:' + unlock.bike + ':' + unlock.until : undefined;
  const relatedBike = returnRide?.bike ?? unlock?.bike;
  const receipt = submitted ?? (relatedKey ? state.reports.find((report) => report.relatedKey === relatedKey) : undefined);

  if (receipt) {
    return (
      <Page title="체험 신고가 접수됐어요">
        <Card>
          <Chip>체험 접수</Chip>
          <InfoRow label="접수 번호" value={receipt.id} />
          <InfoRow label="신고 유형" value={receipt.label} />
          {receipt.bike ? <InfoRow label="자전거 번호" value={receipt.bike} /> : null}
          {receipt.stationId ? <InfoRow label="대여소" value={stations.find((station) => station.id === receipt.stationId)?.name ?? receipt.stationId} /> : null}
          {isReturn ? <TextLine kind="muted">잠금 및 반납이 확인될 때까지 이용 상태가 계속돼요.</TextLine> : null}
        </Card>
        <Button title={isReturn ? '이용 상태 보기' : isUnlock ? '잠금 해제 상태 보기' : '내 정보로 돌아가기'} onPress={() => {
          if (contextual) {
            router.dismissTo({ pathname: '/citizen/[screen]', params: { screen: isReturn ? 'ride' : 'unlock' } });
          } else {
            router.dismissTo('/profile');
          }
        }} />
      </Page>
    );
  }

  if (contextual && !relatedKey) {
    return (
      <Page title={isReturn ? '신고할 이용 내역이 없어요' : '신고할 잠금 해제 실패가 없어요'}>
        <Button title="다른 유형 신고하기" onPress={() => open('report')} />
      </Page>
    );
  }

  if (!contextual && !category) {
    return (
      <Page title="신고하기" subtitle="어떤 문제가 있었나요?">
        {state.ride ? <MenuRow title="반납 확인이 안 돼요" detail="현재 이용 중인 자전거의 반납 문제" icon="clock" onPress={() => open('report', 'return')} /> : null}
        {failedUnlock ? <MenuRow title="잠금 해제에 실패했어요" detail="마지막 잠금 해제 요청의 문제" icon="lock" onPress={() => open('report', 'unlock')} /> : null}
        {categories.map((item) => <MenuRow key={item.id} title={item.title} detail={item.detail} icon={item.icon} onPress={() => open('report', item.id)} />)}
      </Page>
    );
  }

  const label = isReturn ? '반납 확인 실패' : isUnlock ? '잠금 해제 실패' : category?.title ?? '';
  const needsStation = isReturn || category?.id === 'inventory';
  const selectedStation = stations.find((station) => station.id === stationId);
  const availableStations = isReturn ? stations.filter((station) => station.tenant === bikeTenant) : stations;

  function submit() {
    const description = content.trim();
    const bikeNumber = bike.trim();
    if (needsStation && !selectedStation) {
      setError('대여소를 선택해 주세요.');
      setShowStations(true);
      return;
    }
    if (!contextual && !needsStation && bikeNumber && !isDemoBike(bikeNumber)) {
      setError('체험 자전거 번호 012345, 012346, 012347 중 하나를 입력해 주세요.');
      return;
    }
    if (!contextual && !description) {
      setError('신고 내용을 입력해 주세요.');
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    const report: DemoReport = {
      id: 'R-' + Date.now().toString(36).toUpperCase(),
      label,
      relatedKey,
      bike: relatedBike ?? (bikeNumber || undefined),
      stationId: selectedStation?.id,
      content: description || undefined,
    };
    change((value) => relatedKey && value.reports.some((item) => item.relatedKey === relatedKey)
      ? value
      : { ...value, reports: [...value.reports, report] });
    setSubmitted(report);
  }

  return (
    <Page title={label} subtitle={isReturn ? '자전거를 세운 대여소를 선택해 주세요.' : undefined}>
      {relatedBike ? <Card>
        <InfoRow label="자전거 번호" value={relatedBike} />
        {isReturn ? <TextLine kind="muted">체험에서는 선택한 대여소를 신고 위치로 사용해요.</TextLine> : null}
      </Card> : null}
      {needsStation ? <>
        <MenuRow title={selectedStation?.name ?? '대여소 선택 (필수)'} icon="pin"
          detail={selectedStation ? (showStations ? '대여소 선택 닫기' : '대여소 변경') : undefined} onPress={() => setShowStations(!showStations)} />
        {showStations ? availableStations.map((station) => (
          <MenuRow key={station.id} title={station.name} detail={station.address} icon="pin" onPress={() => {
            setStationId(station.id);
            setShowStations(false);
            setError('');
          }} />
        )) : null}
      </> : !contextual ? (
        <Field label="자전거 번호 (선택)" placeholder="예: 012345" keyboardType="number-pad" maxLength={6}
          value={bike} onChangeText={(value) => { setBike(value); setError(''); }} />
      ) : null}
      <Field label={contextual ? '신고 내용 (선택)' : '신고 내용 (필수)'} placeholder="어떤 문제가 있었는지 알려 주세요."
        multiline maxLength={500} value={content} onChangeText={(value) => { setContent(value); setError(''); }} />
      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
      <TextLine kind="muted">체험 신고는 이 기기에 저장돼요.</TextLine>
      <Button title="체험 신고 접수" onPress={submit} />
      {!contextual ? <Button title="신고 유형 다시 선택" secondary
        onPress={() => router.dismissTo({ pathname: '/citizen/[screen]', params: { screen: 'report' } })} /> : null}
    </Page>
  );
}