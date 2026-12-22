import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { AuthLogin, ChangePassword, FindLoginId, providerLabels, ResetPassword, SignUp } from './auth';
import { cityServiceFor } from './city-passes';
import { cardLabel, paymentName, paymentStatusLabels, paymentTenant } from './pay-model';
import { arrearsTotal, deleteCurrentMember, demoProfile, demoStartingMileage, linkSocialToCurrentMember, open, selectedCard, signOutMember, useCitizen } from './session';
import { type } from './typography';
import { Button, Card, Chip, color, Copy, Empty, Icon, InfoRow, MenuRow, Page, TextLine, won } from './ui';

export { AuthLogin, AuthLogin as DemoLogin, ChangePassword, FindLoginId, ResetPassword, SignUp };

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
                <TextLine kind="muted">{profile.loginId ? `@${profile.loginId} · ${profile.phone}` : profile.phone}</TextLine>
              </>
            ) : (
              <>
                <TextLine kind="heading">로그인이 필요해요</TextLine>
                <TextLine kind="muted">카카오·네이버 간편 로그인 또는 휴대폰 가입으로 시작해 보세요.</TextLine>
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
        <MenuRow variant="list" title="기존 서비스 이관 현황" icon="clock" onPress={() => open('migration-status')} />
        <MenuRow variant="list" title="신고하기 · 내 신고 내역" icon="help" onPress={() => open('report')} />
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
  const notificationEnabled = profile.appNotificationEnabled;
  const kakaoLinked = profile.linkedProviders.includes('kakao') || profile.provider === 'kakao';
  const naverLinked = profile.linkedProviders.includes('naver') || profile.provider === 'naver';
  const kakaoTakenByOther = Boolean(state.socialAccounts.kakao && state.socialAccounts.kakao.id !== profile.id);
  const naverTakenByOther = Boolean(state.socialAccounts.naver && state.socialAccounts.naver.id !== profile.id);
  const hasPassword = profile.provider === 'phone' || Boolean(profile.loginId && profile.provider !== 'demo');

  function toggleNotification(next: boolean) {
    change((value) => {
      const current = value.profile ?? demoProfile;
      const updated = { ...current, appNotificationEnabled: next };
      return {
        ...value,
        profile: updated,
        registeredAccounts: value.registeredAccounts.map((acc) =>
          acc.id === current.id ? { ...acc, appNotificationEnabled: next } : acc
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
        {profile.loginId ? <InfoRow label="아이디" value={profile.loginId} /> : null}
        <InfoRow label="휴대폰 번호" value={profile.phone} />
        <InfoRow label="로그인 방식" value={providerLabels[profile.provider]} />
        {hasPassword ? (
          <Button title="비밀번호 변경" secondary onPress={() => open('change-password')} />
        ) : null}
        <Button
          title="로그아웃"
          secondary
          onPress={() => {
            change((value) => signOutMember(value));
            router.dismissTo('/');
          }}
        />
      </Card>
      <Card>
        <TextLine kind="heading">간편 로그인 연결</TextLine>
        <InfoRow label="카카오" value={kakaoLinked ? '연결됨' : kakaoTakenByOther ? '다른 계정에 연결됨' : '미연결'} />
        {!kakaoLinked ? (
          <Button
            title="카카오 계정 연결하기"
            secondary
            disabled={kakaoTakenByOther}
            onPress={() => change((value) => linkSocialToCurrentMember(value, 'kakao'))}
          />
        ) : null}
        <InfoRow label="네이버" value={naverLinked ? '연결됨' : naverTakenByOther ? '다른 계정에 연결됨' : '미연결'} />
        {!naverLinked ? (
          <Button
            title="네이버 계정 연결하기"
            secondary
            disabled={naverTakenByOther}
            onPress={() => change((value) => linkSocialToCurrentMember(value, 'naver'))}
          />
        ) : null}
      </Card>
      <Card>
        <View style={accountStyles.toggleRow}>
          <View style={accountStyles.toggleCopy}>
            <TextLine kind="heading">앱 알림 수신 설정</TextLine>
            <TextLine kind="muted">대여·반납·결제·신고 답변 등 서비스 푸시 알림을 받아볼 수 있어요.</TextLine>
          </View>
          <Switch
            accessibilityLabel="앱 알림 수신 설정"
            value={notificationEnabled}
            onValueChange={toggleNotification}
            trackColor={{ false: color.line, true: color.accent }}
          />
        </View>
      </Card>
      <Card>
        <TextLine kind="heading">회원 탈퇴 및 정보 삭제</TextLine>
        <TextLine kind="muted">{blocked ? '진행 중인 이용, 결제 또는 미납이 있으면 계정 정보를 삭제할 수 없어요.' : '현재 로그인한 계정의 이용 기록, 이용권, 포인트를 이 기기에서 삭제합니다.'}</TextLine>
        <Button title={confirm ? '삭제 확인' : '현재 계정 및 정보 삭제'} disabled={blocked} danger={confirm} secondary={!confirm} onPress={() => {
          if (!confirm) { setConfirm(true); return; }
          change((value) => deleteCurrentMember(value));
          router.dismissTo('/');
        }} />
      </Card>
    </Page>
  );
}

const accountStyles = StyleSheet.create({
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleCopy: { flex: 1, minWidth: 0, gap: 3 },
});
