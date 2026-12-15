import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { cityServiceFor } from './city-passes';
import { cardLabel, paymentName, paymentStatusLabels, paymentTenant } from './pay-model';
import { arrearsTotal, demoStartingMileage, open, selectedCard, useCitizen } from './session';
import { type } from './typography';
import { Button, Card, Chip, color, Copy, Empty, Field, Icon, InfoRow, MenuRow, Page, TextLine, won } from './ui';

export function ProfileHome() {
  const { state } = useCitizen();
  const card = state.member ? selectedCard(state) : undefined;
  const due = arrearsTotal(state);
  return (
    <Page title="내 정보" tab>
      <View style={profileStyles.accountPanel}>
        <View style={profileStyles.accountRow}>
          <View aria-hidden style={profileStyles.accountIcon}>
            <Icon name="user" size={23} />
          </View>
          <View style={profileStyles.identity}>
            {state.member ? (
              <>
                <TextLine kind="heading">모두타 시민님</TextLine>
                <TextLine kind="muted">모두타 · 통합 체험 계정</TextLine>
              </>
            ) : (
              <TextLine>로그인하면 이용권을 구매하고 자전거를 빌릴 수 있어요.</TextLine>
            )}
          </View>
        </View>
        {!state.member ? <Button title="체험 계정 로그인" onPress={() => open('login')} /> : null}
      </View>
      {state.ride ? <MenuRow variant="card" title="이용 중인 자전거" icon="bike" onPress={() => open('ride')} /> : null}
      <View style={profileStyles.section}>
        <Copy accessibilityRole="header" style={profileStyles.sectionTitle}>이용 및 결제</Copy>
        <MenuRow variant="list" title="모두타 페이" icon="wallet" detail={card ? cardLabel(card) : '결제 카드 관리'} onPress={() => open('pay')} />
        <MenuRow variant="list" title="이용·결제 내역" icon="clock" onPress={() => open('records')} />
        <MenuRow variant="list" title="미납 요금" icon="wallet" value={state.member && due > 0 ? won(due) : undefined} onPress={() => open('arrears')} />
        <MenuRow variant="list" title="마일리지" icon="bolt" value={state.member ? state.balance.toLocaleString('ko-KR') + 'P' : undefined} onPress={() => open('mileage')} />
      </View>
      <View style={profileStyles.section}>
        <Copy accessibilityRole="header" style={profileStyles.sectionTitle}>지원 및 설정</Copy>
        <MenuRow variant="list" title="신고하기" icon="help" onPress={() => open('report')} />
        <MenuRow variant="list" title="계정 설정" icon="user" onPress={() => open('account')} />
      </View>
    </Page>
  );
}

const profileStyles = StyleSheet.create({
  accountPanel: { padding: 16, gap: 14, backgroundColor: color.soft, borderRadius: 14, marginBottom: 6 },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  accountIcon: { width: 44, height: 44, flexShrink: 0, borderRadius: 12, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center' },
  identity: { flex: 1, minWidth: 0, gap: 3 },
  section: { paddingTop: 4 },
  sectionTitle: { ...type.label, color: color.muted, paddingBottom: 3 },
});

export function DemoLogin({ onComplete }: { onComplete?: () => void }) {
  const { change } = useCitizen();
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');

  function submit() {
    if (!id.trim() || !password) {
      setError('아이디와 비밀번호를 모두 입력해 주세요.');
      return;
    }
    if (id.trim() !== 'admin' || password !== 'admin') {
      setError('아이디 또는 비밀번호가 맞지 않아요.');
      return;
    }
    if (!consent) {
      setError('체험 이용 안내에 동의해 주세요.');
      return;
    }
    change((value) => ({ ...value, member: true, consent, rememberMe }));
    onComplete?.();
  }

  return (
    <Page title="로그인">
      <Card>
        <Chip>체험 계정</Chip>
        <InfoRow label="아이디" value="admin" />
        <InfoRow label="비밀번호" value="admin" />
        <TextLine kind="muted">이 계정에서 대여, 결제, 신고를 체험할 수 있어요.</TextLine>
      </Card>
      <Field label="아이디" placeholder="아이디 입력" value={id} autoCapitalize="none" autoCorrect={false}
        autoComplete="off" onChangeText={(value) => { setId(value); setError(''); }} />
      <Field label="비밀번호" placeholder="비밀번호 입력" value={password} secureTextEntry
        autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="go"
        onChangeText={(value) => { setPassword(value); setError(''); }} onSubmitEditing={submit} />
      <View style={loginStyles.remember}>
        <View style={loginStyles.rememberText}>
          <TextLine kind="body">자동 로그인</TextLine>
          <TextLine kind="muted">이 기기에서 앱을 다시 열어도 로그인 상태를 유지해요.</TextLine>
        </View>
        <Switch accessibilityLabel="자동 로그인" value={rememberMe} onValueChange={setRememberMe}
          trackColor={{ false: color.line, true: color.accent }} />
      </View>
      <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: consent }}
        activeOpacity={0.77} onPress={() => { setConsent(!consent); setError(''); }} style={loginStyles.consent}>
        <View style={[loginStyles.checkbox, consent && loginStyles.checked]}>
          {consent ? <Icon name="check" size={15} tint={color.white} /> : null}
        </View>
        <View style={loginStyles.rememberText}><TextLine>체험 이용 안내에 동의합니다</TextLine></View>
      </TouchableOpacity>
      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
      <Button title="로그인" onPress={submit} />
    </Page>
  );
}

const loginStyles = StyleSheet.create({
  remember: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  rememberText: { flex: 1, minWidth: 0 },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  checkbox: { width: 23, height: 23, flexShrink: 0, borderWidth: 1, borderColor: color.muted, borderRadius: 5, justifyContent: 'center', alignItems: 'center' },
  checked: { backgroundColor: color.accent, borderColor: color.accent },
});

export function Records() {
  const { state } = useCitizen();
  const [billing, setBilling] = useState(false);
  return (
    <Page title="이용·결제 내역">
      <Button secondary title={billing ? '이용 내역 보기' : '결제 내역 보기'} onPress={() => setBilling(!billing)} />
      {billing ? state.payments.length ? state.payments.map((payment) => {
        const service = cityServiceFor(paymentTenant(payment));
        const detail = [service?.city, service?.name, won(payment.amount), paymentStatusLabels[payment.status]].filter(Boolean).join(' · ');
        return <MenuRow key={payment.id} title={paymentName(payment)} detail={detail} icon="ticket" onPress={() => open(payment.status === 'pending' ? 'checkout' : 'payment', payment.id)} />;
      })
        : <Empty title="결제 내역이 없어요" description="체험 주문이 생성되면 여기에 표시돼요." />
        : state.trips.length ? state.trips.map((trip) => <MenuRow key={trip.id} title={trip.station} detail={new Date(trip.ended).toLocaleDateString('ko-KR') + ' · 자전거 ' + trip.bike} icon="bike" onPress={() => open('result', trip.id)} />)
          : <Empty title="이용 내역이 없어요" description="체험 대여를 반납하면 여기에 표시돼요." />}
    </Page>
  );
}

export function Mileage() {
  const { state } = useCitizen();
  return (
    <Page title="마일리지">
      <Card><Chip>사용 가능</Chip><TextLine kind="amount">{state.balance.toLocaleString('ko-KR')}P</TextLine><TextLine kind="muted">이용권과 미납 요금 결제에 사용할 수 있어요.</TextLine></Card>
      {state.trips.filter((trip) => trip.points).map((trip) => <Card key={trip.id}><InfoRow label={trip.station + ' 반납 적립'} value={'+' + trip.points + 'P'} /></Card>)}
      <Card><InfoRow label="체험 시작 포인트" value={'+' + demoStartingMileage.toLocaleString('ko-KR') + 'P'} /></Card>
    </Page>
  );
}

export function Account() {
  const { state, change } = useCitizen();
  const [confirm, setConfirm] = useState(false);
  const blocked = !!state.ride || arrearsTotal(state) > 0 || state.payments.some((item) => item.status === 'pending' || item.status === 'approving' || (item.status === 'paid' && item.fulfillAt && !item.fulfilled));
  return (
    <Page title="계정 설정">
      <Card>
        <TextLine kind="heading">체험 계정</TextLine>
        <Button title="로그아웃" secondary onPress={() => { change((value) => ({ ...value, member: false, consent: false, rememberMe: false })); router.dismissTo('/profile'); }} />
      </Card>
      <Card>
        <TextLine kind="heading">체험 정보 삭제</TextLine>
        <TextLine kind="muted">{blocked ? '진행 중인 이용, 결제 또는 미납이 있으면 체험 정보를 삭제할 수 없어요.' : '이 기기에 저장된 체험 기록, 이용권, 포인트를 삭제합니다.'}</TextLine>
        <Button title={confirm ? '체험 정보 삭제 확인' : '체험 정보 삭제'} disabled={blocked} secondary onPress={() => {
          if (!confirm) { setConfirm(true); return; }
          change((value) => ({ ...value, member: false, consent: false, rememberMe: false, cards: [], defaultCardId: undefined, debts: [], passes: [], payments: [], unlock: null, trips: [], reports: [], balance: demoStartingMileage }));
          router.dismissTo('/profile');
        }} />
      </Card>
    </Page>
  );
}
