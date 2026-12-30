import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { getUserErrorMessage, isApiError } from '@/lib/api/errors';
import { clearAuthSession, isIsoExpired, updateAuthSessionType } from '@/lib/api/token-store';
import { signOutMember, useCitizen } from '@/features/citizen/session';
import { type } from '@/features/citizen/typography';
import { Button, Card, Chip, color, Copy, Icon, InfoRow, Page, TextLine } from '@/features/citizen/ui';
import {
  completeWithdrawalReauthCallback,
  issueWithdrawalReceipt,
  lookupWithdrawalResult,
  startWithdrawalReauthAuth,
  submitWithdrawal,
} from './api';
import { openSocialOAuthSession } from './social-oauth';
import {
  WITHDRAWAL_REJECT_MESSAGES,
  type SocialProviderCode,
  type WithdrawalRejectCategory,
  type WithdrawalResultResponse,
} from './types';
import {
  clearWithdrawalReceipt,
  loadWithdrawalReceipt,
  markWithdrawalReceiptSubmitted,
  saveWithdrawalReceipt,
  type StoredWithdrawalReceipt,
} from './withdrawal-receipt-store';

function rejectMessage(category: WithdrawalRejectCategory | null): string {
  if (!category) return '현재 계정 상태에서는 탈퇴할 수 없어요.';
  return WITHDRAWAL_REJECT_MESSAGES[category] ?? '현재 계정 상태에서는 탈퇴할 수 없어요.';
}

// =========================================================================
// 1. 회원 탈퇴 신청 화면 (F-ACC-09 · API-ACC-76 · 24 · 25 · 26)
// =========================================================================
export function WithdrawalScreen() {
  const { state, change } = useCitizen();
  const [receipt, setReceipt] = useState<StoredWithdrawalReceipt | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(true);
  const [receiptReloadSeq, setReceiptReloadSeq] = useState(0);

  const [method, setMethod] = useState<'PASSWORD' | 'SOCIAL_REAUTH'>('PASSWORD');
  const [password, setPassword] = useState('');
  const [socialReauth, setSocialReauth] = useState<{
    provider: SocialProviderCode;
    reauthProof: string;
    expiresAt: string;
  } | null>(null);
  const [reauthBusy, setReauthBusy] = useState<SocialProviderCode | null>(null);

  const [withdrawalAgreed, setWithdrawalAgreed] = useState(false);
  const [forfeitAgreed, setForfeitAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [restoredReason, setRestoredReason] = useState<string | null>(null);
  const [error, setError] = useState('');

  const isRestricted = state.sessionType === 'PROCESSING_RESTRICTED';
  const currentUserId = state.myAccount?.userId ?? state.profile?.id;
  const kakaoLinked = Boolean(state.myAccount?.loginMethods.isKakaoLinked);
  const naverLinked = Boolean(state.myAccount?.loginMethods.isNaverLinked);
  const hasAnySocial = kakaoLinked || naverLinked;

  useEffect(() => {
    if (isRestricted) {
      return;
    }
    let active = true;
    async function prepareReceipt() {
      try {
        const existing = await loadWithdrawalReceipt();
        const sameOwner = Boolean(existing && (!currentUserId || existing.userId === currentUserId));
        if (existing && sameOwner && !isIsoExpired(existing.expiresAt)) {
          if (existing.submitted) {
            // Per F-ACC-09 basic flow 1: check API-ACC-15 before reusing a previously submitted receipt.
            const prevResult = await lookupWithdrawalResult(existing.receipt);
            if (!active) return;
            if (prevResult.status === 'PENDING') {
              await updateAuthSessionType('PROCESSING_RESTRICTED');
              router.replace({ pathname: '/citizen/[screen]', params: { screen: 'withdrawal-result' } });
              return;
            }
            if (prevResult.status === 'CONFIRMED') {
              await clearWithdrawalReceipt();
              await clearAuthSession();
              change((value) =>
                signOutMember(value, '회원 탈퇴가 완료됐어요. 이용해 주셔서 감사합니다.'),
              );
              router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } });
              return;
            }
            if (prevResult.status === 'NOT_RECEIVED' && prevResult.canResubmit) {
              setReceipt(existing);
              setError('');
              return;
            }
            // RESTORED / EXPIRED / non-resubmittable -> discard old receipt and issue a fresh one.
            await clearWithdrawalReceipt();
          } else {
            if (active) {
              setReceipt(existing);
              setError('');
            }
            return;
          }
        }
        const issued = await issueWithdrawalReceipt();
        const saved = await saveWithdrawalReceipt(issued.receipt, issued.expiresAt, currentUserId);
        if (active) {
          setReceipt(saved);
          setError('');
        }
      } catch (err) {
        if (active) {
          setReceipt(null);
          setError(
            getUserErrorMessage(
              err,
              '탈퇴 확인 증표를 준비하거나 기기에 저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
            ),
          );
        }
      } finally {
        if (active) setLoadingReceipt(false);
      }
    }
    void prepareReceipt();
    return () => {
      active = false;
    };
  }, [change, currentUserId, isRestricted, receiptReloadSeq]);

  function reloadReceipt() {
    setLoadingReceipt(true);
    setRestoredReason(null);
    setError('');
    setReceiptReloadSeq((prev) => prev + 1);
  }

  async function runSocialReauth(provider: SocialProviderCode) {
    setError('');
    setReauthBusy(provider);
    try {
      const start = await startWithdrawalReauthAuth(provider);
      const oauth = await openSocialOAuthSession(start.authorizeUrl, start.authorizationId);
      if (oauth.status === 'cancelled') {
        return;
      }
      if (oauth.status === 'error') {
        setError(oauth.message);
        return;
      }
      const res = await completeWithdrawalReauthCallback({
        authorizationId: start.authorizationId,
        code: oauth.code,
      });
      setSocialReauth({
        provider,
        reauthProof: res.reauthProof,
        expiresAt: res.expiresAt,
      });
    } catch (err) {
      setError(getUserErrorMessage(err, '소셜 본인 확인에 실패했어요.'));
    } finally {
      setReauthBusy(null);
    }
  }

  const verificationReady =
    method === 'PASSWORD'
      ? password.length > 0
      : Boolean(socialReauth && !isIsoExpired(socialReauth.expiresAt));

  const canSubmit =
    Boolean(receipt) &&
    !loadingReceipt &&
    !submitting &&
    verificationReady &&
    withdrawalAgreed &&
    forfeitAgreed;

  async function handleSubmit() {
    setError('');
    setRestoredReason(null);
    if (!receipt) {
      setError('탈퇴 확인 증표가 준비되지 않았어요. 다시 시도해 주세요.');
      return;
    }
    if (!withdrawalAgreed || !forfeitAgreed) {
      setError('탈퇴 동의와 잔여 자산 소멸 동의가 모두 필요해요.');
      return;
    }
    if (method === 'PASSWORD' && !password) {
      setError('현재 비밀번호를 입력해 주세요.');
      return;
    }
    if (method === 'SOCIAL_REAUTH' && (!socialReauth || isIsoExpired(socialReauth.expiresAt))) {
      setSocialReauth(null);
      setError('소셜 본인 확인이 만료됐어요. 다시 인증해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      await markWithdrawalReceiptSubmitted();
      const res = await submitWithdrawal({
        receipt: receipt.receipt,
        verification:
          method === 'PASSWORD'
            ? { type: 'PASSWORD', password }
            : { type: 'SOCIAL_REAUTH', reauthProof: socialReauth!.reauthProof },
        isWithdrawalAgreed: true,
        isForfeitAgreed: true,
      });

      if (res.status === 'CONFIRMED') {
        await clearWithdrawalReceipt();
        await clearAuthSession();
        change((value) => signOutMember(value, '회원 탈퇴가 완료됐어요. 이용해 주셔서 감사합니다.'));
        router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } });
        return;
      }

      if (res.status === 'PENDING') {
        await updateAuthSessionType('PROCESSING_RESTRICTED');
        router.replace({ pathname: '/citizen/[screen]', params: { screen: 'withdrawal-result' } });
        return;
      }

      // RESTORED: withdrawal rejected & account restored
      await clearWithdrawalReceipt();
      setReceipt(null);
      setSocialReauth(null);
      setRestoredReason(rejectMessage(res.rejectCategory));
    } catch (err) {
      if (isApiError(err)) {
        // Per F-ACC-09 E2: when response is lost (network/timeout/504), never resubmit —
        // check API-ACC-15 with the stored receipt first.
        if (err.isNetworkError || err.isTimeout || err.status === 504) {
          router.replace({ pathname: '/citizen/[screen]', params: { screen: 'withdrawal-result' } });
          return;
        }
        if (err.code === 'ACC_WITHDRAWAL_RECEIPT_EXPIRED' || err.code === 'ACC_INVALID_REQUEST') {
          await clearWithdrawalReceipt();
          setReceipt(null);
          setError(getUserErrorMessage(err));
          return;
        }
        if (err.code === 'ACC_REAUTH_PROOF_INVALID') {
          setSocialReauth(null);
          setError(getUserErrorMessage(err));
          return;
        }
      }
      setError(getUserErrorMessage(err, '탈퇴 신청을 처리하지 못했어요.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (isRestricted) {
    return (
      <Page
        title="탈퇴 처리 중"
        subtitle="이미 탈퇴 요청이 접수되어 처리하고 있어요. 아래 버튼에서 진행 결과를 확인해 주세요."
      >
        <Button
          title="탈퇴 결과 조회"
          onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'withdrawal-result' } })}
        />
      </Page>
    );
  }

  if (restoredReason) {
    return (
      <Page
        title="탈퇴 신청이 거절됐어요"
        subtitle="계정은 정상 상태로 유지돼요. 아래 사유를 해결한 뒤 다시 신청해 주세요."
      >
        <Card>
          <Chip tone="amber">탈퇴 불가 사유</Chip>
          <TextLine kind="heading">{restoredReason}</TextLine>
        </Card>
        <Button title="계정 설정으로 돌아가기" onPress={() => router.back()} />
        <Button title="새 증표로 다시 준비" secondary onPress={reloadReceipt} />
      </Page>
    );
  }

  return (
    <Page
      title="회원 탈퇴"
      subtitle="탈퇴 전 잔여 자산 소멸 안내를 확인하고 본인 확인을 진행해 주세요."
      footer={
        <Button
          title={submitting ? '탈퇴 신청 중...' : '회원 탈퇴 신청'}
          danger
          disabled={!canSubmit}
          onPress={() => { void handleSubmit(); }}
        />
      }
    >
      {/* Billing/Mileage 잔여 자산 실서버 조회(F-ACC-09 E3)는 billing·mileage 연동 전까지 안내 문구로 유지 */}
      <Card>
        <Chip tone="amber">탈퇴 전 확인 사항</Chip>
        <TextLine kind="heading">잔여 이용권과 마일리지는 모두 소멸돼요</TextLine>
        <TextLine kind="muted">
          진행 중인 대여, 요금 정산 대기, 미납 요금, 진행 중인 환불이 있으면 탈퇴가 거절돼요. 탈퇴가 확정되면 잔여 이용권, 현재 마일리지, 늦게 반영되는 적립·환불 복구분, 미완료 마일리지 이관분은 모두 소멸되며 복구되지 않아요.
        </TextLine>
      </Card>

      {loadingReceipt ? (
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">탈퇴 결과 확인 증표를 준비하고 있어요...</TextLine>
          </View>
        </Card>
      ) : !receipt ? (
        <Card>
          <TextLine kind="danger">{error || '탈퇴 확인 증표를 준비하지 못했어요.'}</TextLine>
          <Button title="증표 다시 발급" secondary onPress={reloadReceipt} />
        </Card>
      ) : (
        <>
          <Card>
            <TextLine kind="heading">본인 확인 수단</TextLine>
            {hasAnySocial ? (
              <View style={styles.methodRow}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  onPress={() => { setMethod('PASSWORD'); setError(''); }}
                  style={[styles.methodChip, method === 'PASSWORD' && styles.methodChipActive]}
                >
                  <Copy style={[styles.methodText, method === 'PASSWORD' && styles.methodTextActive]}>비밀번호 확인</Copy>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  onPress={() => { setMethod('SOCIAL_REAUTH'); setError(''); }}
                  style={[styles.methodChip, method === 'SOCIAL_REAUTH' && styles.methodChipActive]}
                >
                  <Copy style={[styles.methodText, method === 'SOCIAL_REAUTH' && styles.methodTextActive]}>연결된 소셜 인증</Copy>
                </TouchableOpacity>
              </View>
            ) : null}

            {method === 'PASSWORD' ? (
              <View style={styles.fieldGroup}>
                <Copy style={styles.fieldLabel}>현재 비밀번호</Copy>
                <TextInput
                  accessibilityLabel="현재 비밀번호"
                  placeholder="현재 비밀번호 입력"
                  placeholderTextColor="#62756C"
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={password}
                  onChangeText={(v) => { setPassword(v); setError(''); }}
                  style={styles.input}
                />
              </View>
            ) : (
              <View style={styles.socialReauthWrap}>
                {socialReauth && !isIsoExpired(socialReauth.expiresAt) ? (
                  <View style={styles.verifiedRow}>
                    <Icon name="check" size={18} tint={color.accent} />
                    <Copy style={styles.verifiedText}>
                      {socialReauth.provider === 'KAKAO' ? '카카오' : '네이버'} 본인 확인 완료
                    </Copy>
                  </View>
                ) : (
                  <>
                    {kakaoLinked ? (
                      <Button
                        title={reauthBusy === 'KAKAO' ? '카카오 인증 중...' : '카카오로 본인 확인'}
                        secondary
                        disabled={reauthBusy !== null}
                        onPress={() => { void runSocialReauth('KAKAO'); }}
                      />
                    ) : null}
                    {naverLinked ? (
                      <Button
                        title={reauthBusy === 'NAVER' ? '네이버 인증 중...' : '네이버로 본인 확인'}
                        secondary
                        disabled={reauthBusy !== null}
                        onPress={() => { void runSocialReauth('NAVER'); }}
                      />
                    ) : null}
                  </>
                )}
              </View>
            )}
          </Card>

          <Card>
            <TextLine kind="heading">필수 동의</TextLine>
            <TouchableOpacity
              accessibilityRole="checkbox"
              accessibilityState={{ checked: withdrawalAgreed }}
              activeOpacity={0.77}
              onPress={() => { setWithdrawalAgreed((prev) => !prev); setError(''); }}
              style={styles.checkRow}
            >
              <View style={[styles.checkbox, withdrawalAgreed && styles.checkboxChecked]}>
                {withdrawalAgreed ? <Icon name="check" size={14} tint={color.white} /> : null}
              </View>
              <Copy style={styles.checkLabel}>[필수] 회원 탈퇴에 동의합니다.</Copy>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="checkbox"
              accessibilityState={{ checked: forfeitAgreed }}
              activeOpacity={0.77}
              onPress={() => { setForfeitAgreed((prev) => !prev); setError(''); }}
              style={styles.checkRow}
            >
              <View style={[styles.checkbox, forfeitAgreed && styles.checkboxChecked]}>
                {forfeitAgreed ? <Icon name="check" size={14} tint={color.white} /> : null}
              </View>
              <Copy style={styles.checkLabel}>
                [필수] 잔여 이용권·마일리지(0P 포함)·늦게 반영되는 적립/환불 복구분 및 미완료 마일리지 이관분 소멸에 동의합니다.
              </Copy>
            </TouchableOpacity>
          </Card>
        </>
      )}

      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
    </Page>
  );
}

// =========================================================================
// 2. 비로그인 탈퇴 결과 조회 화면 (F-ACC-10 · API-ACC-15)
// =========================================================================
export function WithdrawalResultScreen() {
  const { state, change } = useCitizen();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<WithdrawalResultResponse | null>(null);
  const [hasReceipt, setHasReceipt] = useState(true);
  const [error, setError] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);
  const confirmedRef = useRef(false);

  useEffect(() => {
    if (confirmedRef.current) return;
    let active = true;
    async function checkResult() {
      const saved = await loadWithdrawalReceipt();
      if (!saved) {
        if (active) {
          setHasReceipt(false);
          setResult(null);
          setLoading(false);
        }
        return;
      }

      try {
        const res = await lookupWithdrawalResult(saved.receipt);
        if (!active) return;
        setHasReceipt(true);
        setResult(res);
        setError('');

        const activeUserId = state.myAccount?.userId ?? state.profile?.id;
        const belongsToCurrentSession = !saved.userId || !activeUserId || saved.userId === activeUserId;

        if (res.status === 'CONFIRMED') {
          confirmedRef.current = true;
          await clearWithdrawalReceipt();
          if (belongsToCurrentSession) {
            await clearAuthSession();
            change((value) =>
              value.member
                ? signOutMember(value, '회원 탈퇴가 완료됐어요. 이용해 주셔서 감사합니다.')
                : value,
            );
          }
        } else if (res.status === 'PENDING') {
          if (belongsToCurrentSession) {
            await updateAuthSessionType('PROCESSING_RESTRICTED');
          }
        } else if (res.status === 'RESTORED') {
          await clearWithdrawalReceipt();
          if (belongsToCurrentSession) {
            await updateAuthSessionType('NORMAL');
          }
        } else if (res.status === 'EXPIRED') {
          await clearWithdrawalReceipt();
        }
      } catch (err) {
        if (!active) return;
        setError(
          getUserErrorMessage(
            err,
            '결과를 확인할 수 없어요. 다시 신청하지 말고 잠시 후 결과 조회만 다시 시도해 주세요.',
          ),
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void checkResult();
    return () => {
      active = false;
    };
  }, [change, reloadSeq, state.myAccount?.userId, state.profile?.id]);

  function retry() {
    setLoading(true);
    setError('');
    setReloadSeq((prev) => prev + 1);
  }

  return (
    <Page title="탈퇴 결과 조회" subtitle="이 기기에 보관된 탈퇴 결과 확인 증표로 진행 상태를 확인해요.">
      {loading ? (
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">탈퇴 결과를 조회하고 있어요...</TextLine>
          </View>
        </Card>
      ) : !hasReceipt ? (
        <Card>
          <Chip tone="plain">보관된 증표 없음</Chip>
          <TextLine kind="heading">조회할 탈퇴 내역이 없어요</TextLine>
          <TextLine kind="muted">이 기기에서 발급한 최근 탈퇴 확인 증표가 없거나 확인 기간이 끝났어요.</TextLine>
          <Button title="돌아가기" secondary onPress={() => router.dismissTo('/')} />
        </Card>
      ) : error ? (
        <Card>
          <Chip tone="amber">조회 일시 불가</Chip>
          <TextLine kind="danger">{error}</TextLine>
          <Button title="결과 다시 조회" secondary onPress={retry} />
        </Card>
      ) : result ? (
        <Card>
          {result.status === 'CONFIRMED' ? (
            <>
              <Chip>탈퇴 완료</Chip>
              <TextLine kind="heading">회원 탈퇴가 완료됐어요</TextLine>
              <TextLine kind="muted">개인정보와 잔여 이용권·마일리지가 모두 정리됐어요. 이용해 주셔서 감사합니다.</TextLine>
              <Button
                title="로그인 화면으로"
                onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } })}
              />
            </>
          ) : result.status === 'PENDING' ? (
            <>
              <Chip tone="amber">처리 중</Chip>
              <TextLine kind="heading">탈퇴를 처리하고 있어요</TextLine>
              <TextLine kind="muted">대여·결제 잠금 확인이 진행 중이에요. 잠시 후 다시 조회해 주세요.</TextLine>
              <Button title="결과 다시 조회" secondary onPress={retry} />
            </>
          ) : result.status === 'RESTORED' ? (
            <>
              <Chip tone="amber">거절 · 정상 복구</Chip>
              <TextLine kind="heading">탈퇴가 거절되어 계정이 복구됐어요</TextLine>
              <InfoRow label="거절 사유" value={rejectMessage(result.rejectCategory)} />
              <Button
                title={state.member ? '계정 설정으로' : '로그인하러 가기'}
                onPress={() =>
                  router.replace({
                    pathname: '/citizen/[screen]',
                    params: { screen: state.member ? 'account' : 'login' },
                  })
                }
              />
            </>
          ) : result.status === 'NOT_RECEIVED' ? (
            <>
              <Chip tone="plain">미접수</Chip>
              <TextLine kind="heading">탈퇴 신청이 접수되지 않았어요</TextLine>
              <TextLine kind="muted">
                {result.canResubmit
                  ? '아직 탈퇴가 접수되지 않았어요. 보관된 증표로 다시 신청할 수 있어요.'
                  : '보관된 증표로는 다시 신청할 수 없어요.'}
              </TextLine>
              {result.canResubmit && state.member ? (
                <Button
                  title="같은 증표로 다시 신청하기"
                  onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'withdrawal' } })}
                />
              ) : (
                <Button title="돌아가기" secondary onPress={() => router.dismissTo('/')} />
              )}
            </>
          ) : (
            <>
              <Chip tone="plain">확인 기간 만료</Chip>
              <TextLine kind="heading">확인 기간이 지났어요</TextLine>
              <TextLine kind="muted">탈퇴하려면 새로 신청하고, 이전 신청은 고객센터에 문의해 주세요.</TextLine>
              <Button title="돌아가기" secondary onPress={() => router.dismissTo('/')} />
            </>
          )}
        </Card>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodChip: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.white,
  },
  methodChipActive: { borderColor: color.accent, backgroundColor: color.soft },
  methodText: { ...type.label, color: color.muted },
  methodTextActive: { color: color.accent },
  fieldGroup: { gap: 6 },
  fieldLabel: { ...type.label, color: color.ink },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 12,
    backgroundColor: color.white,
    paddingHorizontal: 14,
    ...type.body,
    color: color.ink,
  },
  socialReauthWrap: { gap: 10 },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: color.soft,
  },
  verifiedText: { ...type.label, color: color.accent },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44 },
  checkbox: {
    width: 22,
    height: 22,
    flexShrink: 0,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: color.muted,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.white,
    marginTop: 2,
  },
  checkboxChecked: { backgroundColor: color.accent, borderColor: color.accent },
  checkLabel: { ...type.body, color: color.ink, flex: 1, minWidth: 0 },
});
