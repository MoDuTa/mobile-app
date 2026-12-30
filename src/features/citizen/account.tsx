import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, TextInput, View } from 'react-native';
import {
  completeSocialLinkCallback,
  getMyAccount,
  startSocialLinkAuth,
  unlinkSocialAccount,
} from '@/features/account/api';
import { openSocialOAuthSession } from '@/features/account/social-oauth';
import type { SocialProviderCode } from '@/features/account/types';
import { getUserErrorMessage, isApiError } from '@/lib/api/errors';
import { AuthLogin, ChangePassword, FindLoginId, providerLabels, ResetPassword, SignUp } from './auth';
import { cityServiceFor } from './city-passes';
import { cardLabel, paymentName, paymentStatusLabels, paymentTenant } from './pay-model';
import { arrearsTotal, deleteCurrentMember, demoProfile, demoStartingMileage, linkSocialToCurrentMember, open, selectedCard, signOutMember, useCitizen } from './session';
import { type } from './typography';
import { Button, Card, Chip, color, Copy, Empty, Icon, InfoRow, MenuRow, Page, TextLine, won } from './ui';

export { AuthLogin, AuthLogin as DemoLogin, ChangePassword, FindLoginId, ResetPassword, SignUp };

export function ProfileHome() {
  const { state, refreshMyAccount } = useCitizen();
  const [reloading, setReloading] = useState(false);
  const card = state.member ? selectedCard(state) : undefined;
  const due = arrearsTotal(state);
  const isApiMode = state.authMode === 'api';
  const profile = state.member
    ? (isApiMode ? state.profile : (state.profile ?? demoProfile))
    : undefined;
  const isRestricted = state.sessionType === 'PROCESSING_RESTRICTED';

  async function retryProfile() {
    setReloading(true);
    try {
      await refreshMyAccount();
    } finally {
      setReloading(false);
    }
  }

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
            ) : state.member && state.profileUnavailable ? (
              <>
                <TextLine kind="heading">회원 정보를 불러오지 못했어요</TextLine>
                <TextLine kind="muted">잠시 후 다시 조회해 주세요.</TextLine>
              </>
            ) : state.member ? (
              <>
                <TextLine kind="heading">내 정보를 불러오고 있어요</TextLine>
                <TextLine kind="muted">잠시만 기다려 주세요.</TextLine>
              </>
            ) : (
              <>
                <TextLine kind="heading">로그인이 필요해요</TextLine>
                <TextLine kind="muted">카카오·네이버 간편 로그인 또는 휴대폰 가입으로 시작해 보세요.</TextLine>
              </>
            )}
          </View>
        </View>
        {state.member && state.profileUnavailable ? (
          <Button
            title={reloading ? '조회 중...' : '내 정보 다시 조회'}
            secondary
            disabled={reloading}
            onPress={() => { void retryProfile(); }}
          />
        ) : !state.member ? (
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
      {isRestricted ? (
        <Card>
          <Chip tone="amber">탈퇴 처리 중 제한 세션</Chip>
          <TextLine kind="muted">진행 중인 반납, 미납 요금 납부, 로그아웃만 이용할 수 있어요.</TextLine>
          <Button title="탈퇴 결과 조회" secondary onPress={() => open('withdrawal-result')} />
        </Card>
      ) : null}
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
  const { state, change, refreshMyAccount, signOutApi } = useCitizen();
  const [confirm, setConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [socialBusy, setSocialBusy] = useState<SocialProviderCode | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<SocialProviderCode | null>(null);
  const [unlinkPassword, setUnlinkPassword] = useState('');
  const [socialNotice, setSocialNotice] = useState('');
  const [socialError, setSocialError] = useState('');
  const isApiMode = state.authMode === 'api';
  const profile = isApiMode ? state.profile : (state.profile ?? demoProfile);
  const blocked = !!state.ride || arrearsTotal(state) > 0 || state.payments.some((item) => item.status === 'pending' || item.status === 'approving' || (item.status === 'paid' && item.fulfillAt && !item.fulfilled));
  const notificationEnabled = profile?.appNotificationEnabled ?? true;
  const kakaoLinked = isApiMode
    ? Boolean(state.myAccount?.loginMethods.isKakaoLinked)
    : Boolean(profile && (profile.linkedProviders.includes('kakao') || profile.provider === 'kakao'));
  const naverLinked = isApiMode
    ? Boolean(state.myAccount?.loginMethods.isNaverLinked)
    : Boolean(profile && (profile.linkedProviders.includes('naver') || profile.provider === 'naver'));
  const kakaoTakenByOther = !isApiMode && Boolean(profile && state.socialAccounts.kakao && state.socialAccounts.kakao.id !== profile.id);
  const naverTakenByOther = !isApiMode && Boolean(profile && state.socialAccounts.naver && state.socialAccounts.naver.id !== profile.id);
  const hasPassword = isApiMode
    ? Boolean(state.myAccount?.loginMethods.hasPassword ?? true)
    : Boolean(profile && (profile.provider === 'phone' || (profile.loginId && profile.provider !== 'demo')));
  const joinedDateLabel = state.myAccount?.joinedAt
    ? new Date(state.myAccount.joinedAt).toLocaleDateString('ko-KR')
    : undefined;

  useEffect(() => {
    if (!isApiMode || !state.member) return;
    void refreshMyAccount();
  }, [isApiMode, state.member, refreshMyAccount]);

  async function handleLogout() {
    if (isApiMode) {
      setLoggingOut(true);
      try {
        await signOutApi();
        router.dismissTo({ pathname: '/citizen/[screen]', params: { screen: 'login' } });
      } finally {
        setLoggingOut(false);
      }
      return;
    }
    change((value) => signOutMember(value));
    router.dismissTo('/');
  }

  async function handleRetryProfile() {
    setReloading(true);
    try {
      await refreshMyAccount();
    } finally {
      setReloading(false);
    }
  }

  async function handleLinkSocial(provider: SocialProviderCode) {
    setSocialError('');
    setSocialNotice('');
    setSocialBusy(provider);
    try {
      const start = await startSocialLinkAuth(provider);
      const oauth = await openSocialOAuthSession(start.authorizeUrl, start.authorizationId);
      if (oauth.status === 'cancelled') {
        return;
      }
      if (oauth.status === 'error') {
        setSocialError(oauth.message);
        return;
      }
      const res = await completeSocialLinkCallback({
        authorizationId: start.authorizationId,
        code: oauth.code,
      });
      await refreshMyAccount();
      const label = provider === 'KAKAO' ? '카카오' : '네이버';
      setSocialNotice(
        res.result === 'ALREADY_LINKED'
          ? `${label} 계정이 이미 연결되어 있어요.`
          : `${label} 계정이 연결됐어요.`,
      );
    } catch (err) {
      // Per API-ACC-23: when response is lost, refresh API-ACC-21 to verify link state.
      if (isApiError(err) && (err.isNetworkError || err.isTimeout || err.status === 504)) {
        try {
          const latest = await getMyAccount();
          await refreshMyAccount();
          const nowLinked =
            provider === 'KAKAO'
              ? latest.loginMethods.isKakaoLinked
              : latest.loginMethods.isNaverLinked;
          if (nowLinked) {
            const label = provider === 'KAKAO' ? '카카오' : '네이버';
            setSocialNotice(`${label} 계정이 연결됐어요.`);
            return;
          }
        } catch {
          // Fall through to original error message.
        }
      }
      setSocialError(getUserErrorMessage(err, '소셜 계정을 연결하지 못했어요.'));
    } finally {
      setSocialBusy(null);
    }
  }

  async function handleUnlinkSocial() {
    if (!unlinkTarget) return;
    if (!unlinkPassword) {
      setSocialError('현재 비밀번호를 입력해 주세요.');
      return;
    }
    setSocialError('');
    setSocialNotice('');
    setSocialBusy(unlinkTarget);
    try {
      const res = await unlinkSocialAccount({
        provider: unlinkTarget,
        currentPassword: unlinkPassword,
      });
      await refreshMyAccount();
      const label = unlinkTarget === 'KAKAO' ? '카카오' : '네이버';
      setSocialNotice(
        res.result === 'ALREADY_UNLINKED'
          ? `${label} 계정은 이미 연결이 해제되어 있어요.`
          : `${label} 계정 연결이 해제됐어요.`,
      );
      setUnlinkTarget(null);
      setUnlinkPassword('');
    } catch (err) {
      // Per API-ACC-95: when response is lost, refresh API-ACC-21 to verify current link state.
      if (isApiError(err) && (err.isNetworkError || err.isTimeout || err.status === 504)) {
        try {
          const latest = await getMyAccount();
          await refreshMyAccount();
          const stillLinked =
            unlinkTarget === 'KAKAO'
              ? latest.loginMethods.isKakaoLinked
              : latest.loginMethods.isNaverLinked;
          if (!stillLinked) {
            const label = unlinkTarget === 'KAKAO' ? '카카오' : '네이버';
            setSocialNotice(`${label} 계정 연결이 해제됐어요.`);
            setUnlinkTarget(null);
            setUnlinkPassword('');
            return;
          }
        } catch {
          // Fall through to original error message.
        }
      }
      setSocialError(getUserErrorMessage(err, '소셜 연결을 해제하지 못했어요.'));
    } finally {
      setSocialBusy(null);
    }
  }

  function toggleNotification(next: boolean) {
    change((value) => {
      if (value.authMode === 'api' && !value.profile) return value;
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
      {isApiMode && state.profileUnavailable ? (
        <Card>
          <Chip tone="amber">조회 일시 불가</Chip>
          <TextLine kind="heading">내 계정 정보를 불러오지 못했어요</TextLine>
          <TextLine kind="muted">일시적인 오류로 계정 정보를 표시할 수 없어요. 잠시 후 다시 시도해 주세요.</TextLine>
          <Button
            title={reloading ? '조회 중...' : '다시 조회'}
            secondary
            disabled={reloading}
            onPress={() => { void handleRetryProfile(); }}
          />
          <Button
            title={loggingOut ? '로그아웃 중...' : '로그아웃'}
            secondary
            disabled={loggingOut}
            onPress={() => { void handleLogout(); }}
          />
        </Card>
      ) : (
        <Card>
          <TextLine kind="heading">내 계정</TextLine>
          {profile ? (
            <>
              <InfoRow label="이름" value={profile.name} />
              {profile.loginId ? <InfoRow label="아이디" value={profile.loginId} /> : null}
              <InfoRow label="휴대폰 번호" value={profile.phone} />
              {joinedDateLabel ? <InfoRow label="가입일" value={joinedDateLabel} /> : null}
              <InfoRow label="로그인 방식" value={providerLabels[profile.provider]} />
            </>
          ) : null}
          {hasPassword ? (
            <Button title="비밀번호 변경" secondary onPress={() => open('change-password')} />
          ) : null}
          {isApiMode ? (
            <>
              <Button title="휴대폰 번호 변경" secondary onPress={() => open('phone-change')} />
              <Button title="복구 코드 재발급" secondary onPress={() => open('recovery-code-reissue')} />
            </>
          ) : null}
          <Button
            title={loggingOut ? '로그아웃 중...' : '로그아웃'}
            secondary
            disabled={loggingOut}
            onPress={() => { void handleLogout(); }}
          />
        </Card>
      )}
      {!(isApiMode && state.profileUnavailable) ? (
        <Card>
          <TextLine kind="heading">간편 로그인 연결</TextLine>
          <InfoRow label="카카오" value={kakaoLinked ? '연결됨' : kakaoTakenByOther ? '다른 계정에 연결됨' : '미연결'} />
          {!kakaoLinked ? (
            <Button
              title={socialBusy === 'KAKAO' ? '카카오 연결 중...' : '카카오 계정 연결하기'}
              secondary
              disabled={kakaoTakenByOther || socialBusy !== null}
              onPress={() => {
                if (isApiMode) {
                  void handleLinkSocial('KAKAO');
                  return;
                }
                change((value) => linkSocialToCurrentMember(value, 'kakao'));
              }}
            />
          ) : isApiMode ? (
            <Button
              title="카카오 연결 해제"
              secondary
              disabled={socialBusy !== null}
              onPress={() => {
                setSocialError('');
                setSocialNotice('');
                setUnlinkTarget('KAKAO');
                setUnlinkPassword('');
              }}
            />
          ) : null}
          <InfoRow label="네이버" value={naverLinked ? '연결됨' : naverTakenByOther ? '다른 계정에 연결됨' : '미연결'} />
          {!naverLinked ? (
            <Button
              title={socialBusy === 'NAVER' ? '네이버 연결 중...' : '네이버 계정 연결하기'}
              secondary
              disabled={naverTakenByOther || socialBusy !== null}
              onPress={() => {
                if (isApiMode) {
                  void handleLinkSocial('NAVER');
                  return;
                }
                change((value) => linkSocialToCurrentMember(value, 'naver'));
              }}
            />
          ) : isApiMode ? (
            <Button
              title="네이버 연결 해제"
              secondary
              disabled={socialBusy !== null}
              onPress={() => {
                setSocialError('');
                setSocialNotice('');
                setUnlinkTarget('NAVER');
                setUnlinkPassword('');
              }}
            />
          ) : null}

          {isApiMode && unlinkTarget ? (
            <View style={accountStyles.unlinkBox}>
              <TextLine kind="muted">
                {unlinkTarget === 'KAKAO' ? '카카오' : '네이버'} 연결을 해제하려면 현재 모두타 비밀번호를 입력해 주세요. (최근 10분 이내 로그인 필요)
              </TextLine>
              <TextInput
                accessibilityLabel="현재 비밀번호"
                placeholder="현재 비밀번호 입력"
                placeholderTextColor="#62756C"
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                value={unlinkPassword}
                onChangeText={(v) => { setUnlinkPassword(v); setSocialError(''); }}
                style={accountStyles.unlinkInput}
              />
              <View style={accountStyles.unlinkActions}>
                <View style={accountStyles.unlinkHalf}>
                  <Button
                    title="취소"
                    secondary
                    disabled={socialBusy !== null}
                    onPress={() => { setUnlinkTarget(null); setUnlinkPassword(''); setSocialError(''); }}
                  />
                </View>
                <View style={accountStyles.unlinkHalf}>
                  <Button
                    title={socialBusy === unlinkTarget ? '해제 중...' : '연결 해제 확인'}
                    danger
                    disabled={socialBusy !== null || !unlinkPassword}
                    onPress={() => { void handleUnlinkSocial(); }}
                  />
                </View>
              </View>
            </View>
          ) : null}

          {socialNotice ? <TextLine kind="muted">{socialNotice}</TextLine> : null}
          {socialError ? <TextLine kind="danger">{socialError}</TextLine> : null}
        </Card>
      ) : null}
      {!(isApiMode && state.profileUnavailable) ? (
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
      ) : null}
      <Card>
        <TextLine kind="heading">회원 탈퇴 및 정보 삭제</TextLine>
        {isApiMode ? (
          <>
            <TextLine kind="muted">
              진행 중인 대여·결제·미납·환불이 없을 때 본인 확인 후 탈퇴를 신청할 수 있어요.
            </TextLine>
            <Button title="회원 탈퇴 신청" secondary onPress={() => open('withdrawal')} />
            <Button title="탈퇴 진행 결과 조회" secondary onPress={() => open('withdrawal-result')} />
          </>
        ) : (
          <>
            <TextLine kind="muted">{blocked ? '진행 중인 이용, 결제 또는 미납이 있으면 계정 정보를 삭제할 수 없어요.' : '현재 로그인한 계정의 이용 기록, 이용권, 포인트를 이 기기에서 삭제합니다.'}</TextLine>
            <Button title={confirm ? '삭제 확인' : '현재 계정 및 정보 삭제'} disabled={blocked} danger={confirm} secondary={!confirm} onPress={() => {
              if (!confirm) { setConfirm(true); return; }
              change((value) => deleteCurrentMember(value));
              router.dismissTo('/');
            }} />
          </>
        )}
      </Card>
    </Page>
  );
}

const accountStyles = StyleSheet.create({
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleCopy: { flex: 1, minWidth: 0, gap: 3 },
  unlinkBox: { gap: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: color.line },
  unlinkInput: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 12,
    backgroundColor: color.white,
    paddingHorizontal: 14,
    ...type.body,
    color: color.ink,
  },
  unlinkActions: { flexDirection: 'row', gap: 8 },
  unlinkHalf: { flex: 1 },
});
