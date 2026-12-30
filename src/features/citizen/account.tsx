import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { isBillingApiConfigured, listMyPayments } from '@/features/billing/api';
import { getBillingPaymentErrorMessage } from '@/features/billing/errors';
import {
  encodeRemotePaymentRouteId,
  formatDecimalWon,
  formatPaymentDateTime,
  getPaymentDateRange,
  PAYMENT_PERIOD_OPTIONS,
  PAYMENT_REFUND_STATUS_LABELS,
  PAYMENT_SOURCE_TYPE_LABELS,
  PAYMENT_STATUS_LABELS,
  type PaymentPeriodPreset,
} from '@/features/billing/mappers';
import type { MyPaymentHistoryItem } from '@/features/billing/types';
import { getTenantDisplayName } from '@/features/report/tenants';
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
  periodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  periodChip: {
    minHeight: 34,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodChipActive: { borderColor: color.accent, backgroundColor: color.soft },
  periodLabel: { ...type.caption, color: color.muted },
  periodLabelActive: { color: color.accent, fontWeight: '600' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  refundRow: { paddingTop: 6, borderTopWidth: 1, borderTopColor: color.line, gap: 4 },
});

function RemotePaymentHistorySection({ isRestricted }: { isRestricted: boolean }) {
  const [preset, setPreset] = useState<PaymentPeriodPreset>('3m');
  const [payments, setPayments] = useState<MyPaymentHistoryItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isRestricted);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);
  const requestSeqRef = useRef(0);
  const activeRangeRef = useRef<{ from: string; to: string }>(getPaymentDateRange('3m'));

  useEffect(() => {
    if (isRestricted) return;
    let active = true;
    const seq = ++requestSeqRef.current;
    const range = getPaymentDateRange(preset);
    activeRangeRef.current = range;

    listMyPayments({ from: range.from, to: range.to, size: 20 })
      .then((res) => {
        if (!active || requestSeqRef.current !== seq) return;
        setPayments(res.data);
        setNextCursor(res.page.nextCursor);
        setError('');
      })
      .catch((err) => {
        if (!active || requestSeqRef.current !== seq) return;
        setPayments([]);
        setNextCursor(null);
        setError(getBillingPaymentErrorMessage(err, '결제 내역을 불러오지 못했어요.'));
      })
      .finally(() => {
        if (!active || requestSeqRef.current !== seq) return;
        setLoadingMore(false);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isRestricted, preset, reloadSeq]);

  if (isRestricted) {
    return (
      <Empty
        title="결제 내역을 조회할 수 없어요"
        description="탈퇴 처리 중에는 결제 내역 조회가 제한돼요."
      />
    );
  }

  const handleSelectPreset = (nextPreset: PaymentPeriodPreset) => {
    if (nextPreset === preset) return;
    setLoadingMore(false);
    setLoading(true);
    setError('');
    setPreset(nextPreset);
  };

  const handleReload = () => {
    setLoadingMore(false);
    setLoading(true);
    setError('');
    setReloadSeq((seq) => seq + 1);
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    const seq = requestSeqRef.current;
    const range = activeRangeRef.current;
    setLoadingMore(true);
    try {
      const res = await listMyPayments({ from: range.from, to: range.to, cursor: nextCursor, size: 20 });
      if (requestSeqRef.current !== seq) return;
      setPayments((prev) => {
        const seen = new Set(prev.map((item) => item.paymentId));
        return [...prev, ...res.data.filter((item) => !seen.has(item.paymentId))];
      });
      setNextCursor(res.page.nextCursor);
    } catch (err) {
      if (requestSeqRef.current !== seq) return;
      setError(getBillingPaymentErrorMessage(err));
    } finally {
      if (requestSeqRef.current === seq) {
        setLoadingMore(false);
      }
    }
  };

  return (
    <>
      <View style={profileStyles.periodRow}>
        {PAYMENT_PERIOD_OPTIONS.map((opt) => {
          const active = preset === opt.id;
          return (
            <TouchableOpacity
              key={opt.id}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => handleSelectPreset(opt.id)}
              style={[profileStyles.periodChip, active && profileStyles.periodChipActive]}
            >
              <Copy style={[profileStyles.periodLabel, active && profileStyles.periodLabelActive]}>
                {opt.label}
              </Copy>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          activeOpacity={0.78}
          accessibilityRole="button"
          onPress={handleReload}
          style={profileStyles.periodChip}
        >
          <Copy style={profileStyles.periodLabel}>새로고침</Copy>
        </TouchableOpacity>
      </View>

      {loading ? (
        <Card>
          <View style={profileStyles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">결제 내역을 불러오고 있어요.</TextLine>
          </View>
        </Card>
      ) : error ? (
        <>
          <Empty title="결제 내역을 불러오지 못했어요" description={error} />
          <Button title="다시 불러오기" secondary onPress={handleReload} />
        </>
      ) : payments.length > 0 ? (
        <>
          {payments.map((item) => {
            const isMigrated = item.sourceType === 'MIGRATED';
            const title = item.productName ?? PAYMENT_SOURCE_TYPE_LABELS[item.sourceType];
            const displayTime = formatPaymentDateTime(
              item.closedAt ?? item.createdAt,
              item.closedAtPrecision,
            );
            const metaParts = [
              getTenantDisplayName(item.tenantId),
              displayTime,
              formatDecimalWon(item.amount),
              PAYMENT_STATUS_LABELS[item.status],
            ].filter(Boolean);

            // API-PAY-03: MIGRATED는 API-PAY-06 호출 시 404이므로 목록 카드로만 표시하고,
            // cardAmount/mileageAmount가 null이면 0원으로 표시하지 않는다.
            if (isMigrated) {
              return (
                <Card key={item.paymentId}>
                  <View style={profileStyles.badgeRow}>
                    <Chip>기존 서비스 결제</Chip>
                    <Chip tone="plain">{PAYMENT_STATUS_LABELS[item.status]}</Chip>
                  </View>
                  <TextLine kind="heading">{title}</TextLine>
                  <InfoRow label="관할 지자체" value={getTenantDisplayName(item.tenantId)} />
                  <InfoRow label="결제 일시" value={displayTime} />
                  <InfoRow label="결제 금액" value={formatDecimalWon(item.amount)} />
                  {item.legacyMethod ? (
                    <InfoRow label="결제 수단" value={item.legacyMethod} />
                  ) : null}
                  {item.refunds.map((ref, idx) => (
                    <View key={`${item.paymentId}-ref-${idx}`} style={profileStyles.refundRow}>
                      <InfoRow
                        label={`환불 (${PAYMENT_REFUND_STATUS_LABELS[ref.status]})`}
                        value={formatDecimalWon(ref.amount)}
                      />
                      <TextLine kind="muted">
                        환불 일시:{' '}
                        {formatPaymentDateTime(
                          ref.completedAt ?? ref.acceptedAt,
                          ref.completedAtPrecision,
                        )}
                      </TextLine>
                    </View>
                  ))}
                </Card>
              );
            }

            return (
              <Card key={item.paymentId}>
                <MenuRow
                  title={title}
                  detail={metaParts.join(' · ')}
                  icon="ticket"
                  onPress={() => open('payment', encodeRemotePaymentRouteId(item.paymentId))}
                />
                {item.cardAmount !== null || item.mileageAmount !== null ? (
                  <TextLine kind="muted">
                    {[
                      item.cardAmount !== null ? `카드 ${formatDecimalWon(item.cardAmount)}` : null,
                      item.mileageAmount !== null
                        ? `마일리지 ${item.mileageAmount.toLocaleString('ko-KR')}P`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </TextLine>
                ) : null}
                {item.refunds.map((ref, idx) => (
                  <View key={ref.refundId ?? `${item.paymentId}-ref-${idx}`} style={profileStyles.refundRow}>
                    <InfoRow
                      label={`환불 (${PAYMENT_REFUND_STATUS_LABELS[ref.status]})`}
                      value={formatDecimalWon(ref.amount)}
                    />
                    {ref.cardCancelAmount !== null || ref.mileageRestoreAmount !== null ? (
                      <TextLine kind="muted">
                        {[
                          ref.cardCancelAmount !== null
                            ? `카드 취소 ${formatDecimalWon(ref.cardCancelAmount)}`
                            : null,
                          ref.mileageRestoreAmount !== null
                            ? `마일리지 복구 ${ref.mileageRestoreAmount.toLocaleString('ko-KR')}P`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </TextLine>
                    ) : null}
                  </View>
                ))}
              </Card>
            );
          })}
          {nextCursor ? (
            <Button title="더 보기" secondary busy={loadingMore} onPress={handleLoadMore} />
          ) : null}
        </>
      ) : (
        <Empty
          title="조회 기간에 결제 내역이 없어요"
          description="다른 기간을 선택하거나 이용권을 구매하면 여기에 표시돼요."
        />
      )}
    </>
  );
}

export function Records() {
  const { state } = useCitizen();
  const [billing, setBilling] = useState(false);
  const isRemotePaymentMode = isBillingApiConfigured() && state.authMode === 'api' && state.member;
  return (
    <Page title="이용·결제 내역">
      <Button secondary title={billing ? '이용 내역 보기' : '결제 내역 보기'} onPress={() => setBilling(!billing)} />
      {billing ? (
        isRemotePaymentMode ? (
          <RemotePaymentHistorySection
            isRestricted={state.sessionType === 'PROCESSING_RESTRICTED'}
          />
        ) : state.payments.length ? (
          state.payments.map((payment) => {
            const service = cityServiceFor(paymentTenant(payment));
            const detail = [service?.city, service?.name, won(payment.amount), paymentStatusLabels[payment.status]].filter(Boolean).join(' · ');
            return <MenuRow key={payment.id} title={paymentName(payment)} detail={detail} icon="ticket" onPress={() => open(payment.status === 'pending' ? 'checkout' : 'payment', payment.id)} />;
          })
        ) : (
          <Empty title="결제 내역이 없어요" description="체험 주문이 생성되면 여기에 표시돼요." />
        )
      ) : state.trips.length ? (
        state.trips.map((trip) => <MenuRow key={trip.id} title={trip.station} detail={new Date(trip.ended).toLocaleDateString('ko-KR') + ' · 자전거 ' + trip.bike} icon="bike" onPress={() => open('result', trip.id)} />)
      ) : (
        <Empty title="이용 내역이 없어요" description="체험 대여를 반납하면 여기에 표시돼요." />
      )}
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
          {!kakaoLinked && !isApiMode ? (
            <Button
              title="카카오 계정 연결하기"
              secondary
              disabled={kakaoTakenByOther}
              onPress={() => change((value) => linkSocialToCurrentMember(value, 'kakao'))}
            />
          ) : null}
          <InfoRow label="네이버" value={naverLinked ? '연결됨' : naverTakenByOther ? '다른 계정에 연결됨' : '미연결'} />
          {!naverLinked && !isApiMode ? (
            <Button
              title="네이버 계정 연결하기"
              secondary
              disabled={naverTakenByOther}
              onPress={() => change((value) => linkSocialToCurrentMember(value, 'naver'))}
            />
          ) : null}
          {isApiMode ? (
            <TextLine kind="muted">소셜 계정 연결·해제(API-ACC-22·23·95)는 다음 단계에서 연동돼요.</TextLine>
          ) : null}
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
          <TextLine kind="muted">실서버 회원 탈퇴(API-ACC-76·24·25·26·15)는 3단계에서 연동돼요.</TextLine>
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
});
