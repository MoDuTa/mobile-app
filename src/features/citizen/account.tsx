import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { AuthLogin, providerLabels, SignUp } from './auth';
import { cityServiceFor } from './city-passes';
import { cardLabel, paymentName, paymentStatusLabels, paymentTenant } from './pay-model';
import { arrearsTotal, demoProfile, demoStartingMileage, open, selectedCard, useCitizen } from './session';
import { type } from './typography';
import { Button, Card, Chip, color, Copy, Empty, Icon, InfoRow, MenuRow, Page, TextLine, won } from './ui';

export { AuthLogin, AuthLogin as DemoLogin, SignUp };

export function ProfileHome() {
  const { state } = useCitizen();
  const card = state.member ? selectedCard(state) : undefined;
  const due = arrearsTotal(state);
  const profile = state.member ? (state.profile ?? demoProfile) : undefined;
  return (
    <Page title="내 정보" tab>
      <View style={profileStyles.accountPanel}>
        <View style={profileStyles.accountRow}>
          <View aria-hidden style={profileStyles.accountIcon}>
            <Icon name="user" size={23} />
          </View>
          <View style={profileStyles.identity}>
            {profile ? (
              <>
                <View style={profileStyles.nameRow}>
                  <TextLine kind="heading">{profile.name}님</TextLine>
                  <Chip>{providerLabels[profile.provider]}</Chip>
                </View>
                <TextLine kind="muted">{profile.email}</TextLine>
              </>
            ) : (
              <>
                <TextLine kind="heading">로그인이 필요해요</TextLine>
                <TextLine kind="muted">카카오·네이버 간편 로그인 또는 이메일로 시작해 보세요.</TextLine>
              </>
            )}
          </View>
        </View>
        {!profile ? (
          <View style={profileStyles.authActions}>
            <View style={profileStyles.authActionHalf}>
              <Button title="로그인" onPress={() => open('login')} />
            </View>
            <View style={profileStyles.authActionHalf}>
              <Button title="회원가입" secondary onPress={() => open('signup')} />
            </View>
          </View>
        ) : null}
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
  identity: { flex: 1, minWidth: 0, gap: 4 },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  authActions: { flexDirection: 'row', gap: 10 },
  authActionHalf: { flex: 1 },
  section: { paddingTop: 4 },
  sectionTitle: { ...type.label, color: color.muted, paddingBottom: 3 },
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
  const profile = state.profile ?? demoProfile;
  const blocked = !!state.ride || arrearsTotal(state) > 0 || state.payments.some((item) => item.status === 'pending' || item.status === 'approving' || (item.status === 'paid' && item.fulfillAt && !item.fulfilled));
  const marketingEnabled = profile.marketingConsent;

  function toggleMarketing(next: boolean) {
    change((value) => {
      const current = value.profile ?? demoProfile;
      const updated = { ...current, marketingConsent: next };
      return {
        ...value,
        profile: updated,
        registeredAccounts: value.registeredAccounts.map((acc) =>
          acc.id === current.id ? { ...acc, marketingConsent: next } : acc
        ),
        socialAccounts: current.provider === 'kakao' || current.provider === 'naver'
          ? { ...value.socialAccounts, [current.provider]: updated }
          : value.socialAccounts,
      };
    });
  }

  return (
    <Page title="계정 설정">
      <Card>
        <TextLine kind="heading">내 계정</TextLine>
        <InfoRow label="이름" value={profile.name} />
        <InfoRow label="이메일" value={profile.email} />
        <InfoRow label="로그인 방식" value={providerLabels[profile.provider]} />
        <Button
          title="로그아웃"
          secondary
          onPress={() => {
            change((value) => ({ ...value, member: false, consent: false, rememberMe: false, profile: undefined }));
            router.dismissTo('/profile');
          }}
        />
      </Card>
      <Card>
        <TextLine kind="heading">간편 로그인 연결</TextLine>
        <InfoRow label="카카오" value={state.socialAccounts.kakao ? '연결됨' : '미연결'} />
        <InfoRow label="네이버" value={state.socialAccounts.naver ? '연결됨' : '미연결'} />
      </Card>
      <Card>
        <View style={accountStyles.toggleRow}>
          <View style={accountStyles.toggleCopy}>
            <TextLine kind="heading">혜택·마일리지 알림</TextLine>
            <TextLine kind="muted">적립 혜택과 신규 지역 오픈 소식을 받아볼 수 있어요.</TextLine>
          </View>
          <Switch
            accessibilityLabel="혜택·마일리지 알림"
            value={marketingEnabled}
            onValueChange={toggleMarketing}
            trackColor={{ false: color.line, true: color.accent }}
          />
        </View>
      </Card>
      <Card>
        <TextLine kind="heading">회원 탈퇴 및 정보 삭제</TextLine>
        <TextLine kind="muted">{blocked ? '진행 중인 이용, 결제 또는 미납이 있으면 계정 정보를 삭제할 수 없어요.' : '이 기기에 저장된 가입 계정, 이용 기록, 이용권, 포인트를 모두 삭제합니다.'}</TextLine>
        <Button title={confirm ? '삭제 확인' : '계정 및 체험 정보 삭제'} disabled={blocked} danger={confirm} secondary={!confirm} onPress={() => {
          if (!confirm) { setConfirm(true); return; }
          change((value) => ({
            ...value,
            member: false,
            consent: false,
            rememberMe: false,
            profile: undefined,
            registeredAccounts: value.registeredAccounts.filter((acc) => acc.id !== profile.id),
            socialAccounts: profile.provider === 'kakao' || profile.provider === 'naver'
              ? { ...value.socialAccounts, [profile.provider]: undefined }
              : value.socialAccounts,
            cards: [],
            defaultCardId: undefined,
            debts: [],
            passes: [],
            payments: [],
            unlock: null,
            ride: null,
            trips: [],
            reports: [],
            balance: demoStartingMileage,
          }));
          router.dismissTo('/profile');
        }} />
      </Card>
    </Page>
  );
}

const accountStyles = StyleSheet.create({
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleCopy: { flex: 1, minWidth: 0, gap: 3 },
});
