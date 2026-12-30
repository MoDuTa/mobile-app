import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { createIdempotencyKey, createUuid } from '@/lib/api/config';
import { getUserErrorMessage, isApiError } from '@/lib/api/errors';
import { clearAuthSession, isIsoExpired } from '@/lib/api/token-store';
import { normalizePhone, signOutMember, useCitizen } from '@/features/citizen/session';
import { type } from '@/features/citizen/typography';
import { Button, Card, Chip, color, Copy, Field, Icon, Page, TextLine } from '@/features/citizen/ui';
import {
  changePhoneNumber,
  checkPhoneVerification,
  completeSecuritySocialCallback,
  reauthenticateSecurity,
  recoverAccount,
  registerDetachedPhone,
  reissueRecoveryCode,
  startSecurityPhoneVerification,
  startSecuritySocialAuth,
} from './api';
import { consumeRephoneHandoff } from './handoff';
import { MoSmsVerificationBlock } from './mo-sms-verification';
import { openSocialOAuthSession } from './social-oauth';
import type { PhoneChallengeResponse, SecurityReauthPurpose, SocialProviderCode } from './types';
import { checkCitizenPasswordRules, isDomesticPhoneValid } from './validation';

// =========================================================================
// Shared: 기존 수단 재인증 카드 (API-ACC-86 · 87 · 88)
// =========================================================================
function SecurityReauthCard({
  purpose,
  flowId,
  reauthProof,
  onVerified,
  onError,
}: {
  purpose: SecurityReauthPurpose;
  flowId: string;
  reauthProof: { proof: string; expiresAt: string } | null;
  onVerified: (next: { proof: string; expiresAt: string }) => void;
  onError: (msg: string) => void;
}) {
  const { state, change } = useCitizen();
  const [method, setMethod] = useState<'PASSWORD' | 'SOCIAL'>('PASSWORD');
  const [currentPassword, setCurrentPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [recentLoginRequired, setRecentLoginRequired] = useState(false);

  const kakaoLinked = Boolean(state.myAccount?.loginMethods.isKakaoLinked);
  const naverLinked = Boolean(state.myAccount?.loginMethods.isNaverLinked);
  const hasSocial = kakaoLinked || naverLinked;
  const isProofValid = Boolean(reauthProof && !isIsoExpired(reauthProof.expiresAt));

  async function handleRelogin() {
    await clearAuthSession();
    change((value) => signOutMember(value, '보안을 위해 다시 로그인한 뒤 진행해 주세요.'));
    router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } });
  }

  async function verifyWithPassword() {
    onError('');
    setRecentLoginRequired(false);
    if (!currentPassword) {
      onError('현재 비밀번호를 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await reauthenticateSecurity({ purpose, currentPassword });
      setCurrentPassword('');
      onVerified({ proof: res.reauthProof, expiresAt: res.expiresAt });
    } catch (err) {
      if (isApiError(err) && err.code === 'ACC_RECENT_LOGIN_REQUIRED') {
        setRecentLoginRequired(true);
      }
      onError(getUserErrorMessage(err, '본인 재인증에 실패했어요.'));
    } finally {
      setBusy(false);
    }
  }

  async function verifyWithSocial(provider: SocialProviderCode) {
    onError('');
    setRecentLoginRequired(false);
    setBusy(true);
    try {
      const start = await startSecuritySocialAuth({ provider, purpose, flowId });
      const oauth = await openSocialOAuthSession(start.authorizationUrl, undefined, { requireState: true });
      if (oauth.status === 'cancelled') {
        return;
      }
      if (oauth.status === 'error' || !oauth.state) {
        onError(oauth.status === 'error' ? oauth.message : '소셜 인증 상태값을 받지 못했어요.');
        return;
      }
      const cb = await completeSecuritySocialCallback({
        authorizationId: start.authorizationId,
        state: oauth.state,
        code: oauth.code,
      });
      const res = await reauthenticateSecurity({ purpose, socialProof: cb.socialProof });
      onVerified({ proof: res.reauthProof, expiresAt: res.expiresAt });
    } catch (err) {
      if (isApiError(err) && err.code === 'ACC_RECENT_LOGIN_REQUIRED') {
        setRecentLoginRequired(true);
      }
      onError(getUserErrorMessage(err, '소셜 본인 재인증에 실패했어요.'));
    } finally {
      setBusy(false);
    }
  }

  if (isProofValid) {
    return (
      <Card>
        <View style={styles.verifiedRow}>
          <Icon name="check" size={18} tint={color.accent} />
          <Copy style={styles.verifiedText}>기존 수단 본인 재인증이 완료됐어요.</Copy>
        </View>
      </Card>
    );
  }

  return (
    <Card>
      <TextLine kind="heading">1. 본인 재인증 (최근 10분 이내 로그인 필요)</TextLine>
      {hasSocial ? (
        <View style={styles.methodRow}>
          <TouchableOpacity
            activeOpacity={0.75}
            accessibilityRole="button"
            onPress={() => { setMethod('PASSWORD'); onError(''); }}
            style={[styles.methodChip, method === 'PASSWORD' && styles.methodChipActive]}
          >
            <Copy style={[styles.methodText, method === 'PASSWORD' && styles.methodTextActive]}>비밀번호</Copy>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.75}
            accessibilityRole="button"
            onPress={() => { setMethod('SOCIAL'); onError(''); }}
            style={[styles.methodChip, method === 'SOCIAL' && styles.methodChipActive]}
          >
            <Copy style={[styles.methodText, method === 'SOCIAL' && styles.methodTextActive]}>연결된 소셜</Copy>
          </TouchableOpacity>
        </View>
      ) : null}

      {method === 'PASSWORD' ? (
        <View style={styles.section}>
          <TextInput
            accessibilityLabel="현재 비밀번호"
            placeholder="현재 비밀번호 입력"
            placeholderTextColor="#62756C"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            value={currentPassword}
            onChangeText={(v) => { setCurrentPassword(v); onError(''); }}
            style={styles.input}
          />
          <Button
            title={busy ? '확인 중...' : '비밀번호로 본인 확인'}
            secondary
            disabled={busy || !currentPassword}
            onPress={() => { void verifyWithPassword(); }}
          />
        </View>
      ) : (
        <View style={styles.section}>
          {kakaoLinked ? (
            <Button
              title={busy ? '인증 중...' : '카카오로 본인 확인'}
              secondary
              disabled={busy}
              onPress={() => { void verifyWithSocial('KAKAO'); }}
            />
          ) : null}
          {naverLinked ? (
            <Button
              title={busy ? '인증 중...' : '네이버로 본인 확인'}
              secondary
              disabled={busy}
              onPress={() => { void verifyWithSocial('NAVER'); }}
            />
          ) : null}
        </View>
      )}
      {recentLoginRequired ? (
        <Button
          title="다시 로그인하기"
          secondary
          onPress={() => { void handleRelogin(); }}
        />
      ) : null}
    </Card>
  );
}

// =========================================================================
// 1. 전화번호 변경 화면 (F-ACC-32 · API-ACC-86 · 87 · 88 · 80 · 81 · 82)
// =========================================================================
export function PhoneChangeScreen() {
  const { change, refreshMyAccount } = useCitizen();
  const [flowId] = useState(() => createUuid());
  const [reauth, setReauth] = useState<{ proof: string; expiresAt: string } | null>(null);
  const [newPhone, setNewPhone] = useState('');
  const [verified, setVerified] = useState(false);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [challengeKey, setChallengeKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ result: 'CHANGED' | 'UNCHANGED'; isMigrationLinked: boolean } | null>(null);
  const [error, setError] = useState('');
  const idempotencyKeyRef = useRef<{ sig: string; key: string } | null>(null);

  const reauthValid = Boolean(reauth && !isIsoExpired(reauth.expiresAt));

  function getIdempotencyKey(sig: string): string {
    if (idempotencyKeyRef.current?.sig === sig) {
      return idempotencyKeyRef.current.key;
    }
    const key = createIdempotencyKey();
    idempotencyKeyRef.current = { sig, key };
    return key;
  }

  async function submit() {
    setError('');
    if (!reauth || isIsoExpired(reauth.expiresAt)) {
      setReauth(null);
      setError('본인 재인증이 만료됐어요. 다시 인증해 주세요.');
      return;
    }
    if (!verified || !verificationId) {
      setError('새 휴대폰 번호의 문자 확인을 먼저 완료해 주세요.');
      return;
    }
    const sig = `${newPhone}:${verificationId}:${reauth.proof}`;
    const key = getIdempotencyKey(sig);
    setSubmitting(true);
    try {
      const res = await changePhoneNumber(
        { newPhone, verificationId, reauthProof: reauth.proof },
        key,
      );
      if (res.result === 'CHANGED') {
        // Per F-ACC-32: server ends the current session after phone change; clear local tokens
        // and show completion + migration notice on login screen without calling GET /me/account.
        const notice = res.isMigrationLinked
          ? '휴대폰 번호가 변경됐고 기존 지역 서비스 이관 내역도 함께 연결됐어요. 보안을 위해 다시 로그인해 주세요.'
          : '휴대폰 번호가 변경됐어요. 보안을 위해 다시 로그인해 주세요.';
        await clearAuthSession();
        change((value) => signOutMember(value, notice));
        router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } });
        return;
      }
      await refreshMyAccount();
      setDone(res);
    } catch (err) {
      if (isApiError(err)) {
        if (err.code === 'ACC_PHONE_UNAVAILABLE') {
          // Keep reauthProof so user can enter another phone number without re-authenticating.
          setVerified(false);
          setVerificationId(null);
          setChallengeKey((prev) => prev + 1);
          idempotencyKeyRef.current = null;
        } else if (err.code === 'ACC_CODE_NOT_VERIFIED' || err.code === 'ACC_KEY_CONFLICT') {
          setReauth(null);
          setVerified(false);
          setVerificationId(null);
          setChallengeKey((prev) => prev + 1);
          idempotencyKeyRef.current = null;
        }
      }
      setError(getUserErrorMessage(err, '전화번호를 변경하지 못했어요.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <Page
        title={done.result === 'UNCHANGED' ? '이미 등록된 번호예요' : '전화번호가 변경됐어요'}
        subtitle={
          done.result === 'UNCHANGED'
            ? '현재 계정에 이미 같은 전화번호가 등록되어 있어 변경되지 않았어요.'
            : done.isMigrationLinked
              ? '새 번호에 등록되어 있던 기존 지역 서비스 이관 내역도 함께 연결됐어요.'
              : '변경된 전화번호가 내 계정에 반영됐어요.'
        }
      >
        <Button title="계정 설정으로 돌아가기" onPress={() => router.back()} />
      </Page>
    );
  }

  return (
    <Page
      title="휴대폰 번호 변경"
      subtitle="기존 수단으로 본인을 다시 확인한 뒤 새 휴대폰 번호를 인증해 주세요."
      footer={
        <Button
          title={submitting ? '변경 중...' : '휴대폰 번호 변경'}
          disabled={submitting || !reauthValid || !verified}
          onPress={() => { void submit(); }}
        />
      }
    >
      <SecurityReauthCard
        purpose="CHANGE"
        flowId={flowId}
        reauthProof={reauth}
        onVerified={(next) => { setReauth(next); setError(''); }}
        onError={setError}
      />

      {reauthValid && reauth ? (
        <Card>
          <TextLine kind="heading">2. 새 휴대폰 번호 문자 확인</TextLine>
          <MoSmsVerificationBlock
            key={`phone-change-${challengeKey}`}
            label="새 휴대폰 번호"
            phone={newPhone}
            onChangePhone={(next) => { setNewPhone(next); setVerified(false); setVerificationId(null); }}
            verified={verified}
            onStartChallenge={(formatted) =>
              startSecurityPhoneVerification({
                phone: formatted,
                purpose: 'CHANGE',
                flowId,
                bindingProof: reauth.proof,
              })
            }
            onCheckChallenge={async (challenge: PhoneChallengeResponse) => {
              const res = await checkPhoneVerification({
                verificationId: challenge.verificationId,
                flowId,
              });
              if (res.result === 'VERIFIED') {
                setVerificationId(challenge.verificationId);
                setVerified(true);
              }
              return { status: res.result };
            }}
            onError={setError}
          />
        </Card>
      ) : null}

      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
    </Page>
  );
}

// =========================================================================
// 2. 번호가 떼인 계정의 새 번호 등록 (F-ACC-32 A1 · API-ACC-80 · 81 · 91)
// =========================================================================
export function PhoneRegistrationScreen() {
  const [handoff] = useState(() => consumeRephoneHandoff());
  const [flowId] = useState(() => createUuid());
  const [newPhone, setNewPhone] = useState('');
  const [verified, setVerified] = useState(false);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [challengeKey, setChallengeKey] = useState(0);
  const [proofExpired, setProofExpired] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ isMigrationLinked: boolean } | null>(null);
  const [error, setError] = useState('');

  const invalidProof =
    proofExpired ||
    !handoff ||
    !handoff.rephoneProof ||
    Boolean(handoff.rephoneProofExpiresAt && isIsoExpired(handoff.rephoneProofExpiresAt));

  async function submit() {
    setError('');
    if (invalidProof || !handoff) {
      setProofExpired(true);
      return;
    }
    if (!verified || !verificationId) {
      setError('새 휴대폰 번호의 문자 확인을 먼저 완료해 주세요.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await registerDetachedPhone({
        rephoneProof: handoff.rephoneProof,
        newPhone,
        verificationId,
      });
      setDone({ isMigrationLinked: res.isMigrationLinked });
    } catch (err) {
      if (isApiError(err)) {
        if (err.code === 'ACC_REPHONE_PROOF_INVALID') {
          setProofExpired(true);
          return;
        }
        if (err.code === 'ACC_CODE_NOT_VERIFIED' || err.code === 'ACC_PHONE_UNAVAILABLE') {
          setVerified(false);
          setVerificationId(null);
          setChallengeKey((prev) => prev + 1);
        }
      }
      setError(getUserErrorMessage(err, '새 번호를 등록하지 못했어요.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <Page
        title="새 전화번호가 등록됐어요"
        subtitle={
          done.isMigrationLinked
            ? '기존 지역 서비스 이관 내역도 함께 연결됐어요. 이제 다시 로그인해 주세요.'
            : '새 전화번호가 등록됐어요. 이제 다시 로그인해 주세요.'
        }
      >
        <Button
          title="로그인하러 가기"
          onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } })}
        />
      </Page>
    );
  }

  if (invalidProof) {
    return (
      <Page
        title="번호 등록 인증이 만료됐어요"
        subtitle="보안을 위해 로그인부터 다시 진행해 주세요."
      >
        <Button
          title="로그인하러 가기"
          onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } })}
        />
      </Page>
    );
  }

  return (
    <Page
      title="새 휴대폰 번호 등록"
      subtitle="계정에 연결된 전화번호가 없어요. 새 휴대폰 번호를 인증해 등록한 뒤 다시 로그인해 주세요."
      footer={
        <Button
          title={submitting ? '등록 중...' : '새 번호 등록'}
          disabled={submitting || !verified}
          onPress={() => { void submit(); }}
        />
      }
    >
      <MoSmsVerificationBlock
        key={`rephone-${challengeKey}`}
        label="등록할 새 휴대폰 번호"
        phone={newPhone}
        onChangePhone={(next) => { setNewPhone(next); setVerified(false); setVerificationId(null); }}
        verified={verified}
        onStartChallenge={(formatted) =>
          startSecurityPhoneVerification({
            phone: formatted,
            purpose: 'CHANGE',
            flowId,
            bindingProof: handoff.rephoneProof,
          })
        }
        onCheckChallenge={async (challenge: PhoneChallengeResponse) => {
          const res = await checkPhoneVerification({
            verificationId: challenge.verificationId,
            flowId,
          });
          if (res.result === 'VERIFIED') {
            setVerificationId(challenge.verificationId);
            setVerified(true);
          }
          return { status: res.result };
        }}
        onError={setError}
      />
      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
    </Page>
  );
}

// =========================================================================
// 3. 계정 복구 화면 (F-ACC-33 · API-ACC-80 · 81 · 87 · 88 · 83)
// =========================================================================
export function AccountRecoveryScreen() {
  const [flowId] = useState(() => createUuid());
  const [previousPhone, setPreviousPhone] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [verified, setVerified] = useState(false);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [challengeKey, setChallengeKey] = useState(0);

  const [proofMethod, setProofMethod] = useState<'RECOVERY_CODE' | 'SOCIAL'>('RECOVERY_CODE');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [socialProof, setSocialProof] = useState<{ provider: SocialProviderCode; proof: string; expiresAt: string } | null>(null);
  const [socialBusy, setSocialBusy] = useState<SocialProviderCode | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ recoveryCode: string | null; isMigrationLinked: boolean } | null>(null);
  const [error, setError] = useState('');
  const idempotencyKeyRef = useRef<{ sig: string; key: string } | null>(null);

  const prevPhoneValid = isDomesticPhoneValid(previousPhone);
  const proofReady =
    proofMethod === 'RECOVERY_CODE'
      ? recoveryCodeInput.trim().length > 0
      : Boolean(socialProof && !isIsoExpired(socialProof.expiresAt));
  const pwRules = checkCitizenPasswordRules(newPassword, { phone: newPhone });
  const hasPasswordInput = Boolean(currentPassword || newPassword);
  const newPasswordValid = !newPassword || (pwRules.isValid && newPassword === confirmNewPassword);

  function getIdempotencyKey(sig: string): string {
    if (idempotencyKeyRef.current?.sig === sig) {
      return idempotencyKeyRef.current.key;
    }
    const key = createIdempotencyKey();
    idempotencyKeyRef.current = { sig, key };
    return key;
  }

  async function runSocialReauth(provider: SocialProviderCode) {
    setError('');
    setSocialBusy(provider);
    try {
      const start = await startSecuritySocialAuth({ provider, purpose: 'RECOVERY', flowId });
      const oauth = await openSocialOAuthSession(start.authorizationUrl, undefined, { requireState: true });
      if (oauth.status === 'cancelled') return;
      if (oauth.status === 'error' || !oauth.state) {
        setError(oauth.status === 'error' ? oauth.message : '소셜 인증 상태값을 받지 못했어요.');
        return;
      }
      const cb = await completeSecuritySocialCallback({
        authorizationId: start.authorizationId,
        state: oauth.state,
        code: oauth.code,
      });
      setSocialProof({ provider, proof: cb.socialProof, expiresAt: cb.expiresAt });
    } catch (err) {
      setError(getUserErrorMessage(err, '소셜 본인 확인에 실패했어요.'));
    } finally {
      setSocialBusy(null);
    }
  }

  async function submit() {
    setError('');
    if (!prevPhoneValid) {
      setError('기존에 등록했던 010 휴대폰 번호 11자리를 입력해 주세요.');
      return;
    }
    if (!verified || !verificationId) {
      setError('새 휴대폰 번호의 문자 확인을 먼저 완료해 주세요.');
      return;
    }
    if (!proofReady) {
      setError('복구 코드 입력 또는 기존 연결 소셜 인증이 필요해요.');
      return;
    }
    if (!hasPasswordInput) {
      setError('기존 비밀번호 또는 새 비밀번호 중 하나를 입력해 주세요.');
      return;
    }
    if (newPassword && !newPasswordValid) {
      setError('새 비밀번호 규칙과 확인 입력을 다시 확인해 주세요.');
      return;
    }

    const sig = `${previousPhone}:${newPhone}:${verificationId}:${proofMethod}:${recoveryCodeInput.trim()}:${socialProof?.proof ?? ''}:${currentPassword}:${newPassword}`;
    const key = getIdempotencyKey(sig);
    setSubmitting(true);
    try {
      const res = await recoverAccount(
        {
          previousPhone,
          newPhone,
          verificationId,
          ...(proofMethod === 'RECOVERY_CODE'
            ? { recoveryCode: recoveryCodeInput.trim() }
            : { socialProof: socialProof!.proof }),
          ...(currentPassword ? { currentPassword } : {}),
          ...(newPassword ? { newPassword } : {}),
        },
        key,
      );
      setDone({ recoveryCode: res.recoveryCode, isMigrationLinked: res.isMigrationLinked });
    } catch (err) {
      if (isApiError(err)) {
        if (err.code === 'ACC_PHONE_UNAVAILABLE' || err.code === 'ACC_KEY_CONFLICT') {
          setVerified(false);
          setVerificationId(null);
          setChallengeKey((prev) => prev + 1);
          idempotencyKeyRef.current = null;
        } else if (err.code === 'ACC_CODE_NOT_VERIFIED') {
          // Keep verified SMS within its 5-min window so mistyping recoveryCode/password
          // does not waste daily SMS quota; clear socialProof if social method was used.
          if (proofMethod === 'SOCIAL') {
            setSocialProof(null);
          }
          idempotencyKeyRef.current = null;
          setError('기존 번호, 복구 코드(또는 소셜 인증), 비밀번호를 다시 확인해 주세요. 문자 인증이 만료됐다면 다시 인증해 주세요.');
          return;
        }
      }
      setError(getUserErrorMessage(err, '계정을 복구하지 못했어요.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <Page
        title="계정 복구가 완료됐어요"
        subtitle={
          done.isMigrationLinked
            ? '새 번호로 계정이 복구됐고 기존 지역 서비스 이관 내역도 함께 연결됐어요.'
            : '새 번호로 계정이 복구됐어요. 기존 세션은 모두 종료됐으니 다시 로그인해 주세요.'
        }
        footer={
          <Button
            title="로그인하러 가기"
            onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } })}
          />
        }
      >
        {done.recoveryCode ? (
          <Card>
            <Chip tone="amber">새 1회성 복구 코드 · 지금만 표시됨</Chip>
            <Copy selectable style={styles.recoveryCode}>{done.recoveryCode}</Copy>
            <TextLine kind="muted">
              이 화면을 벗어나면 다시 볼 수 없어요. 안전한 곳에 보관해 주세요.
            </TextLine>
          </Card>
        ) : (
          <Card>
            <Chip tone="amber">복구 코드 재발급 안내</Chip>
            <TextLine kind="muted">
              이전 복구 코드는 이미 교체됐지만 새 코드를 표시하지 못했어요. 로그인한 뒤 계정 설정에서 복구 코드를 재발급해 주세요.
            </TextLine>
          </Card>
        )}
      </Page>
    );
  }

  return (
    <Page
      title="계정 복구"
      subtitle="휴대폰 번호가 바뀌어 로그인할 수 없을 때 기존 수단과 새 번호 인증으로 계정을 복구할 수 있어요."
      footer={
        <Button
          title={submitting ? '복구 중...' : '계정 복구 완료'}
          disabled={submitting || !prevPhoneValid || !verified || !proofReady || !hasPasswordInput || !newPasswordValid}
          onPress={() => { void submit(); }}
        />
      }
    >
      <Card>
        <TextLine kind="heading">1. 기존 번호 및 새 번호 인증</TextLine>
        <Field
          label="기존 등록 휴대폰 번호"
          placeholder="010-0000-0000"
          keyboardType="phone-pad"
          value={previousPhone}
          onChangeText={(v) => { setPreviousPhone(normalizePhone(v)); setError(''); }}
        />
        <MoSmsVerificationBlock
          key={`recovery-${challengeKey}`}
          label="새 휴대폰 번호"
          phone={newPhone}
          onChangePhone={(next) => { setNewPhone(next); setVerified(false); setVerificationId(null); }}
          verified={verified}
          showVerifiedTimer
          onResetVerification={() => {
            setVerified(false);
            setVerificationId(null);
            setChallengeKey((prev) => prev + 1);
            idempotencyKeyRef.current = null;
            setError('');
          }}
          onStartChallenge={(formatted) =>
            startSecurityPhoneVerification({
              phone: formatted,
              purpose: 'RECOVERY',
              flowId,
              bindingProof: flowId,
            })
          }
          onCheckChallenge={async (challenge: PhoneChallengeResponse) => {
            const res = await checkPhoneVerification({
              verificationId: challenge.verificationId,
              flowId,
            });
            if (res.result === 'VERIFIED') {
              setVerificationId(challenge.verificationId);
              setVerified(true);
            }
            return { status: res.result };
          }}
          onError={setError}
        />
      </Card>

      <Card>
        <TextLine kind="heading">2. 기존 인증 수단 확인</TextLine>
        <View style={styles.methodRow}>
          <TouchableOpacity
            activeOpacity={0.75}
            accessibilityRole="button"
            onPress={() => { setProofMethod('RECOVERY_CODE'); setError(''); }}
            style={[styles.methodChip, proofMethod === 'RECOVERY_CODE' && styles.methodChipActive]}
          >
            <Copy style={[styles.methodText, proofMethod === 'RECOVERY_CODE' && styles.methodTextActive]}>복구 코드</Copy>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.75}
            accessibilityRole="button"
            onPress={() => { setProofMethod('SOCIAL'); setError(''); }}
            style={[styles.methodChip, proofMethod === 'SOCIAL' && styles.methodChipActive]}
          >
            <Copy style={[styles.methodText, proofMethod === 'SOCIAL' && styles.methodTextActive]}>연결된 소셜</Copy>
          </TouchableOpacity>
        </View>

        {proofMethod === 'RECOVERY_CODE' ? (
          <Field
            label="일회용 복구 코드"
            placeholder="가입·재발급 시 받은 복구 코드 입력"
            autoCapitalize="none"
            autoCorrect={false}
            value={recoveryCodeInput}
            onChangeText={(v) => { setRecoveryCodeInput(v); setError(''); }}
          />
        ) : socialProof && !isIsoExpired(socialProof.expiresAt) ? (
          <View style={styles.section}>
            <View style={styles.verifiedRow}>
              <Icon name="check" size={18} tint={color.accent} />
              <Copy style={styles.verifiedText}>
                {socialProof.provider === 'KAKAO' ? '카카오' : '네이버'} 재인증 완료
              </Copy>
            </View>
            <Button
              title="다른 소셜로 다시 인증"
              secondary
              onPress={() => { setSocialProof(null); setError(''); }}
            />
          </View>
        ) : (
          <View style={styles.section}>
            <Button
              title={socialBusy === 'KAKAO' ? '카카오 인증 중...' : '카카오로 본인 확인'}
              secondary
              disabled={socialBusy !== null}
              onPress={() => { void runSocialReauth('KAKAO'); }}
            />
            <Button
              title={socialBusy === 'NAVER' ? '네이버 인증 중...' : '네이버로 본인 확인'}
              secondary
              disabled={socialBusy !== null}
              onPress={() => { void runSocialReauth('NAVER'); }}
            />
          </View>
        )}
      </Card>

      <Card>
        <TextLine kind="heading">3. 비밀번호 확인 또는 새 비밀번호 설정</TextLine>
        <TextLine kind="muted">기존 비밀번호를 기억하면 기존 비밀번호를, 잊으셨다면 새 비밀번호를 반드시 입력해 주세요.</TextLine>
        <TextInput
          accessibilityLabel="기존 비밀번호 (선택)"
          placeholder="기존 비밀번호 (보유 시)"
          placeholderTextColor="#62756C"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          value={currentPassword}
          onChangeText={(v) => { setCurrentPassword(v); setError(''); }}
          style={styles.input}
        />
        <TextInput
          accessibilityLabel="새 비밀번호 (분실 시)"
          placeholder="새 비밀번호 (영문 대·소문자·숫자·특수문자 8~64자)"
          placeholderTextColor="#62756C"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          value={newPassword}
          onChangeText={(v) => { setNewPassword(v); setError(''); }}
          style={styles.input}
        />
        {newPassword ? (
          <TextInput
            accessibilityLabel="새 비밀번호 확인"
            placeholder="새 비밀번호 한 번 더 입력"
            placeholderTextColor="#62756C"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            value={confirmNewPassword}
            onChangeText={(v) => { setConfirmNewPassword(v); setError(''); }}
            style={styles.input}
          />
        ) : null}
      </Card>

      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
    </Page>
  );
}

// =========================================================================
// 4. 복구 코드 재발급 화면 (F-ACC-34 · API-ACC-86 · 87 · 88 · 84)
// =========================================================================
export function RecoveryCodeReissueScreen() {
  const [flowId] = useState(() => createUuid());
  const [reauth, setReauth] = useState<{ proof: string; expiresAt: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [issuedCode, setIssuedCode] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');
  const idempotencyKeyRef = useRef<{ proof: string; key: string } | null>(null);

  const reauthValid = Boolean(reauth && !isIsoExpired(reauth.expiresAt));

  async function submit() {
    setError('');
    if (!reauth || isIsoExpired(reauth.expiresAt)) {
      setReauth(null);
      setError('본인 재인증이 만료됐어요. 다시 인증해 주세요.');
      return;
    }
    const key =
      idempotencyKeyRef.current?.proof === reauth.proof
        ? idempotencyKeyRef.current.key
        : (() => {
            const next = createIdempotencyKey();
            idempotencyKeyRef.current = { proof: reauth.proof, key: next };
            return next;
          })();

    setSubmitting(true);
    try {
      const res = await reissueRecoveryCode({ reauthProof: reauth.proof }, key);
      setIssuedCode(res.recoveryCode);
    } catch (err) {
      if (isApiError(err) && (err.code === 'ACC_CODE_NOT_VERIFIED' || err.code === 'ACC_KEY_CONFLICT')) {
        setReauth(null);
        idempotencyKeyRef.current = null;
      }
      setError(getUserErrorMessage(err, '복구 코드를 재발급하지 못했어요.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (issuedCode !== undefined) {
    return (
      <Page
        title="복구 코드가 재발급됐어요"
        subtitle="이전 복구 코드는 즉시 폐기됐어요."
      >
        {issuedCode ? (
          <Card>
            <Chip tone="amber">새 1회성 복구 코드 · 지금만 표시됨</Chip>
            <Copy selectable style={styles.recoveryCode}>{issuedCode}</Copy>
            <TextLine kind="muted">
              이 화면을 벗어나면 다시 볼 수 없어요. 안전한 곳에 보관해 주세요.
            </TextLine>
          </Card>
        ) : (
          <Card>
            <TextLine kind="muted">이미 재발급이 완료됐어요. 새 코드가 필요하면 다시 본인 확인 후 요청해 주세요.</TextLine>
          </Card>
        )}
        <Button title="계정 설정으로 돌아가기" onPress={() => router.back()} />
      </Page>
    );
  }

  return (
    <Page
      title="복구 코드 재발급"
      subtitle="새 복구 코드를 발급하면 이전에 발급된 코드는 즉시 사용할 수 없게 돼요."
      footer={
        <Button
          title={submitting ? '재발급 중...' : '새 복구 코드 발급'}
          disabled={submitting || !reauthValid}
          onPress={() => { void submit(); }}
        />
      }
    >
      <SecurityReauthCard
        purpose="REISSUE"
        flowId={flowId}
        reauthProof={reauth}
        onVerified={(next) => { setReauth(next); setError(''); }}
        onError={setError}
      />
      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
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
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: color.soft,
  },
  verifiedText: { ...type.label, color: color.accent },
  recoveryCode: {
    ...type.heading,
    color: color.ink,
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
});
