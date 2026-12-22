import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { bikeTenant, isDemoBike, stations } from './data';
import { open, useCitizen, useClock, type DemoReport } from './session';
import { type } from './typography';
import { Button, Card, Chip, color, Copy, Empty, Field, InfoRow, MenuRow, Page, TextLine, type IconName } from './ui';

// Report spec (API-RPT-01): BREAKDOWN(BRAKE/PEDAL/LOCK/OTHER), LOSS(분실·도난), INQUIRY(기타 문의)
const categories = [
  { id: 'fault', title: '자전거 고장', detail: '브레이크, 페달, 잠금장치 등', icon: 'bike' },
  { id: 'loss', title: '자전거 분실·도난', detail: '빌린 자전거의 위치를 찾을 수 없거나 도난이 의심돼요.', icon: 'lock' },
  { id: 'inquiry', title: '기타 문의', detail: '이용·요금·서비스 관련 일반 문의', icon: 'help' },
] as const satisfies readonly { id: string; title: string; detail: string; icon: IconName }[];

const faultSubTypes = [
  { id: 'BRAKE', label: '브레이크' },
  { id: 'PEDAL', label: '페달' },
  { id: 'LOCK', label: '잠금장치' },
  { id: 'OTHER', label: '기타' },
] as const;

const reportStatusMeta: Record<'RECEIVED' | 'IN_PROGRESS' | 'CLOSED', { label: string; tone: 'amber' | 'green' | 'plain' }> = {
  RECEIVED: { label: '접수 완료', tone: 'amber' },
  IN_PROGRESS: { label: '처리 중', tone: 'green' },
  CLOSED: { label: '처리 종료', tone: 'plain' },
};

export function Report({ id }: { id?: string }) {
  const { state, change } = useCitizen();
  const category = categories.find((item) => item.id === id);
  const existingReport = id ? state.reports.find((item) => item.id === id) : undefined;
  const isFault = category?.id === 'fault';
  const isLoss = category?.id === 'loss';
  const isInquiry = category?.id === 'inquiry';
  const [content, setContent] = useState('');
  const [bike, setBike] = useState(() => (isFault ? (state.ride?.bike ?? '') : ''));
  const [faultPart, setFaultPart] = useState<(typeof faultSubTypes)[number]['id']>();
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
  const lossRide = isLoss ? state.ride : undefined;
  const unlock = isUnlock ? failedUnlock : undefined;
  const relatedKey = returnRide ? 'return:' + returnRide.id : unlock ? 'unlock:' + unlock.bike + ':' + unlock.until : undefined;
  const relatedBike = returnRide?.bike ?? unlock?.bike ?? lossRide?.bike;
  const receipt = submitted ?? (relatedKey ? state.reports.find((report) => report.relatedKey === relatedKey) : undefined);

  if (existingReport && !submitted) {
    const status = reportStatusMeta[existingReport.status ?? 'RECEIVED'];
    const stationName = existingReport.stationId
      ? stations.find((station) => station.id === existingReport.stationId)?.name ?? existingReport.stationId
      : undefined;
    return (
      <Page title="신고 상세">
        <Card>
          <Chip tone={status.tone}>{status.label}</Chip>
          <InfoRow label="접수 번호" value={existingReport.id} />
          <InfoRow label="신고 유형" value={existingReport.label} />
          {existingReport.bike ? <InfoRow label="자전거 번호" value={existingReport.bike} /> : null}
          {stationName ? <InfoRow label="대여소" value={stationName} /> : null}
          {existingReport.createdAt ? (
            <InfoRow label="접수 시각" value={new Date(existingReport.createdAt).toLocaleString('ko-KR')} />
          ) : null}
        </Card>
        <Card>
          <TextLine kind="heading">신고 내용</TextLine>
          <TextLine>{existingReport.content || '입력된 상세 내용이 없어요.'}</TextLine>
        </Card>
        <Card>
          <TextLine kind="heading">담당자 답변</TextLine>
          {existingReport.reply ? (
            <>
              <TextLine>{existingReport.reply}</TextLine>
              {existingReport.repliedAt ? (
                <TextLine kind="muted">{new Date(existingReport.repliedAt).toLocaleString('ko-KR')} 답변</TextLine>
              ) : null}
            </>
          ) : (
            <TextLine kind="muted">담당자가 확인 중이에요. 답변이 등록되면 이곳에서 확인할 수 있어요.</TextLine>
          )}
        </Card>
      </Page>
    );
  }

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
    const myReports = [...state.reports].reverse();
    return (
      <Page title="신고하기">
        {state.ride ? <MenuRow title="반납 확인이 안 돼요" detail="현재 이용 중인 자전거의 반납 문제" icon="clock" onPress={() => open('report', 'return')} /> : null}
        {failedUnlock ? <MenuRow title="잠금 해제에 실패했어요" detail="마지막 잠금 해제 요청의 문제" icon="lock" onPress={() => open('report', 'unlock')} /> : null}
        {categories.map((item) => <MenuRow key={item.id} title={item.title} detail={item.detail} icon={item.icon} onPress={() => open('report', item.id)} />)}
        <View style={reportStyles.historySection}>
          <Copy accessibilityRole="header" style={reportStyles.sectionTitle}>
            내 신고 내역{myReports.length ? ` (${myReports.length})` : ''}
          </Copy>
          {myReports.length ? (
            myReports.map((item) => {
              const status = reportStatusMeta[item.status ?? 'RECEIVED'];
              const metaParts = [
                item.id,
                item.bike ? `자전거 ${item.bike}` : undefined,
                item.reply ? '답변 완료' : '답변 대기',
              ].filter(Boolean).join(' · ');
              return (
                <MenuRow
                  key={item.id}
                  title={item.label}
                  detail={metaParts}
                  value={status.label}
                  icon="help"
                  onPress={() => open('report', item.id)}
                />
              );
            })
          ) : (
            <Empty
              title="접수한 신고 내역이 없어요"
              description="위 유형에서 신고를 접수하면 처리 상태와 담당자 답변을 여기에서 확인할 수 있어요."
            />
          )}
        </View>
      </Page>
    );
  }

  const faultPartLabel = faultSubTypes.find((p) => p.id === faultPart)?.label;
  const label = isReturn ? '반납 확인 실패' : isUnlock ? '잠금 해제 실패' : category?.title ?? '';
  const selectedStation = stations.find((station) => station.id === stationId);
  const availableStations = stations.filter((station) => station.tenant === bikeTenant).slice(0, 20);
  const needsBikeInput = isFault || (isLoss && !lossRide);

  function submit() {
    const description = content.trim();
    const bikeNumber = bike.trim();
    if (isReturn && !selectedStation) {
      setError('대여소를 선택해 주세요.');
      setShowStations(true);
      return;
    }
    if (needsBikeInput && !bikeNumber) {
      setError('자전거 번호 6자리를 입력해 주세요.');
      return;
    }
    if (needsBikeInput && !isDemoBike(bikeNumber)) {
      setError('체험 자전거 번호 012345, 012346, 012347 중 하나를 입력해 주세요.');
      return;
    }
    if (isFault && !faultPart) {
      setError('고장 부위를 선택해 주세요.');
      return;
    }
    if (!contextual && !description) {
      setError(isInquiry ? '문의 내용을 입력해 주세요.' : '신고 내용을 입력해 주세요.');
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    const report: DemoReport = {
      id: 'R-' + Date.now().toString(36).toUpperCase(),
      label: isFault && faultPartLabel ? `${label} (${faultPartLabel})` : label,
      relatedKey,
      bike: isInquiry ? undefined : (relatedBike ?? (bikeNumber || undefined)),
      stationId: selectedStation?.id,
      content: description || undefined,
      createdAt: Date.now(),
      status: 'RECEIVED',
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
        {lossRide ? <TextLine kind="muted">현재 이용 중인 자전거로 자동 연결됐어요.</TextLine> : null}
      </Card> : null}
      {isReturn ? <>
        <MenuRow title={selectedStation?.name ?? '대여소 선택 (필수)'} icon="pin"
          detail={selectedStation ? (showStations ? '대여소 선택 닫기' : '대여소 변경') : undefined} onPress={() => setShowStations(!showStations)} />
        {showStations ? availableStations.map((station) => (
          <MenuRow key={station.id} title={station.name} detail={station.address} icon="pin" onPress={() => {
            setStationId(station.id);
            setShowStations(false);
            setError('');
          }} />
        )) : null}
      </> : needsBikeInput ? (
        <Field label="자전거 번호 (필수)" placeholder="예: 012345" keyboardType="number-pad" maxLength={6}
          value={bike} onChangeText={(value) => { setBike(value); setError(''); }} />
      ) : null}
      {isFault ? (
        <Card>
          <TextLine kind="heading">고장 부위 선택 (필수)</TextLine>
          <View style={reportStyles.partRow}>
            {faultSubTypes.map((part) => {
              const active = faultPart === part.id;
              return (
                <TouchableOpacity
                  key={part.id}
                  activeOpacity={0.78}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => { setFaultPart(part.id); setError(''); }}
                  style={[reportStyles.partChip, active && reportStyles.partChipActive]}
                >
                  <Copy style={[reportStyles.partLabel, active && reportStyles.partLabelActive]}>
                    {active ? `✓ ${part.label}` : part.label}
                  </Copy>
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>
      ) : null}
      <Field label={contextual ? '신고 내용 (선택)' : isInquiry ? '문의 내용 (필수)' : '신고 내용 (필수)'} placeholder={isInquiry ? '이용·요금·서비스 관련 문의 내용을 입력해 주세요.' : '어떤 문제가 있었는지 알려 주세요.'}
        multiline maxLength={500} value={content} onChangeText={(value) => { setContent(value); setError(''); }} />
      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
      <TextLine kind="muted">체험 신고는 이 기기에 저장돼요.</TextLine>
      <Button title="체험 신고 접수" onPress={submit} />
    </Page>
  );
}

const reportStyles = StyleSheet.create({
  historySection: { paddingTop: 8, gap: 6 },
  sectionTitle: { ...type.label, color: color.muted, paddingBottom: 2 },
  partRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  partChip: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partChipActive: {
    borderColor: color.accent,
    backgroundColor: color.soft,
  },
  partLabel: { ...type.label, color: color.ink },
  partLabelActive: { color: color.accent },
});