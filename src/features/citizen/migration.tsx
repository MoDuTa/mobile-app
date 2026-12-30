import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import {
  completeFirstLogin,
  startFirstLoginChallenge,
  submitFirstLoginConsent,
  verifyFirstLoginIdentity,
} from '@/features/account/api';
import { consumeFirstLoginHandoff } from '@/features/account/handoff';
import { MoSmsVerificationBlock } from '@/features/account/mo-sms-verification';
import { PolicyConsentList } from '@/features/account/policy-consent-list';
import type { ConsentSubmission, PhoneChallengeResponse } from '@/features/account/types';
import {
  checkCitizenPasswordRules,
  formatBirthDateInput,
  isBirthDateValid,
  isCitizenLoginIdValid,
  isCitizenNameValid,
} from '@/features/account/validation';
import { isApiConfigured } from '@/lib/api/config';
import { getUserErrorMessage, isApiError } from '@/lib/api/errors';
import {
  completeFirstLoginMigration,
  normalizePhone,
  open,
  useCitizen,
  type MigrationNotice,
  type MigrationProgressItem,
  type MigrationSource,
} from './session';
import { font, type } from './typography';
import { Button, Card, Chip, color, Copy, Empty, Field, Icon, InfoRow, Page, TextLine } from './ui';

// Demo pre-registered migrated citizen (F-ACC-30)
const demoMigratedCitizen = {
  phone: '010-1111-2222',
  name: '박이관',
  recoveryCode: 'MDT-9K4P-7X2M-3Q8R',
};

const firstLoginTerms = [
  {
    id: 'service' as const,
    title: '서비스 이용약관 동의',
    summary: '모두타 통합 공공자전거 대여·반납, 이용권 구매, 마일리지 적립 및 미납 정산에 관한 기본 이용 규칙입니다.',
  },
  {
    id: 'privacy' as const,
    title: '개인정보 수집 및 이용 동의',
    summary: '기존 지자체에서 이관된 회원 식별, 본인 확인 및 이용 이력 승계를 위해 이름과 휴대폰 번호를 처리합니다.',
  },
  {
    id: 'location' as const,
    title: '위치기반서비스 이용약관 동의',
    summary: '주변 대여소 탐색 및 반납 확인 실패 신고 위치 안내 등 위치 기반 기능을 제공하기 위해 사용됩니다.',
  },
];

function generateSixDigitCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function formatTimer(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function isLoginIdValid(raw: string) {
  return /^[a-z0-9_]{4,20}$/.test(raw.trim().toLowerCase());
}

// =========================================================================
// 1. 이관 회원 첫 로그인 (F-ACC-30 · API-ACC-16 ~ API-ACC-19)
// =========================================================================
export function FirstLoginMigration() {
  const { state, change } = useCitizen();
  const apiEnabled = isApiConfigured();
  const [initialHandoff] = useState(() => consumeFirstLoginHandoff());
  const [step, setStep] = useState<1 | 2 | 3 | 4>(() => {
    if (!initialHandoff) return 1;
    return initialHandoff.nextStep === 'COMPLETION' ? 3 : 2;
  });

  // Step 1: 휴대폰 문자 확인 + 이름·생년월일 대조 (API-ACC-16·17)
  const [phone, setPhone] = useState(() => initialHandoff?.phone ?? '');
  const [name, setName] = useState(() => initialHandoff?.name ?? '');
  const [birthDate, setBirthDate] = useState('');
  const [challenge, setChallenge] = useState<PhoneChallengeResponse | null>(null);
  const [challengeKey, setChallengeKey] = useState(0);
  const [firstLoginProof, setFirstLoginProof] = useState<string | null>(() => initialHandoff?.firstLoginProof ?? null);
  const [flowId, setFlowId] = useState<string | null>(() => initialHandoff?.flowId ?? null);
  const [consentRetry, setConsentRetry] = useState(() => initialHandoff?.nextStep === 'CONSENT_RETRY');
  const [consentApproved, setConsentApproved] = useState(() => initialHandoff?.nextStep === 'COMPLETION');
  const [consentReloadKey, setConsentReloadKey] = useState(0);
  const [policyConsent, setPolicyConsent] = useState<ConsentSubmission | null>(null);
  const [alreadyActive, setAlreadyActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Demo-only SMS state
  const [sentCode, setSentCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [expiresLeft, setExpiresLeft] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);

  // Step 2: 필수 약관 동의 (FIRST_LOGIN · 마케팅 동의 제외)
  const [consents, setConsents] = useState({ service: false, privacy: false, location: false });
  const [expandedTerm, setExpandedTerm] = useState<'service' | 'privacy' | 'location' | null>(null);

  // Step 3: 아이디·비밀번호 설정
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);

  // Step 4: 전환 완료 + 복구 코드 (1회 노출)
  const [recoveryCode, setRecoveryCode] = useState<string | null>('');
  const [completedLoginId, setCompletedLoginId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (apiEnabled || !sentCode || step !== 1) return;
    if (expiresLeft <= 0 && cooldownLeft <= 0) return;
    const timer = setInterval(() => {
      setExpiresLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setCooldownLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [apiEnabled, sentCode, step, expiresLeft, cooldownLeft]);

  const nameValid = isCitizenNameValid(name);
  const birthDateValid = !apiEnabled || isBirthDateValid(birthDate);
  const allConsentsOk = apiEnabled
    ? (consentRetry || Boolean(policyConsent))
    : (consents.service && consents.privacy && consents.location);
  const loginIdValid = apiEnabled ? isCitizenLoginIdValid(loginId) : isLoginIdValid(loginId);
  const pwRules = checkCitizenPasswordRules(password, { loginId, phone });
  const hasMinLen = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const passwordValid = apiEnabled ? pwRules.isValid : (hasMinLen && hasLetter && hasNumber);
  const passwordsMatch = password.length > 0 && password === passwordConfirm;

  function resetToStep1(message?: string) {
    setChallenge(null);
    setChallengeKey((prev) => prev + 1);
    setFirstLoginProof(null);
    setFlowId(null);
    setConsentRetry(false);
    setConsentApproved(false);
    setPolicyConsent(null);
    setStep(1);
    if (message) setError(message);
  }

  function sendSmsChallenge() {
    setError('');
    const digits = phone.replace(/\D/g, '');
    if (!/^01[016789]\d{7,8}$/.test(digits)) {
      setError('이관에 사용한 휴대폰 번호 10~11자리를 입력해 주세요.');
      return;
    }
    setPhone(normalizePhone(phone));
    setSentCode(generateSixDigitCode());
    setCodeInput('');
    setExpiresLeft(300);
    setCooldownLeft(60);
  }

  async function verifyFirstLogin() {
    setError('');
    if (apiEnabled) {
      if (!challenge) {
        setError('먼저 문자 확인을 시작하고 문자를 발송해 주세요.');
        return;
      }
      if (!nameValid) {
        setError('기존 기관에 등록된 이름(2~30자)을 입력해 주세요.');
        return;
      }
      if (!birthDateValid) {
        setError('생년월일을 YYYY-MM-DD 형식으로 올바르게 입력해 주세요.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await verifyFirstLoginIdentity({
          phone,
          verificationId: challenge.verificationId,
          name: name.trim(),
          birthDate: birthDate.trim(),
        });
        if (res.result === 'PENDING') {
          setError('아직 문자가 도착하지 않았어요. 문자를 보낸 뒤 잠시 후 다시 확인해 주세요.');
          return;
        }
        if (res.result === 'CODE_UNUSABLE') {
          setChallenge(null);
          setChallengeKey((prev) => prev + 1);
          setError('인증 요청이 만료되었거나 사용할 수 없어요. 문자 확인을 다시 시작해 주세요.');
          return;
        }
        if (res.nextStep === 'LOGIN') {
          setAlreadyActive(true);
          return;
        }
        if (!res.firstLoginProof || !res.flowId) {
          setError('인증 결과를 확인하지 못했어요. 다시 시도해 주세요.');
          return;
        }
        setFirstLoginProof(res.firstLoginProof);
        setFlowId(res.flowId);
        if (res.nextStep === 'COMPLETION') {
          setConsentApproved(true);
          setStep(3);
        } else if (res.nextStep === 'CONSENT_RETRY') {
          setConsentApproved(false);
          setConsentRetry(true);
          setStep(2);
        } else {
          setConsentApproved(false);
          setConsentRetry(false);
          setStep(2);
        }
      } catch (err) {
        if (
          isApiError(err) &&
          (err.code === 'ACC_FIRST_LOGIN_IDENTITY_MISMATCH' ||
            err.code === 'ACC_FIRST_LOGIN_UNAVAILABLE' ||
            err.code === 'ACC_SERVICE_NOT_OPENED')
        ) {
          // Per API-ACC-17: these errors consume the SMS challenge.
          setChallenge(null);
          setChallengeKey((prev) => prev + 1);
        }
        setError(getUserErrorMessage(err, '본인 확인에 실패했어요.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!sentCode) {
      setError('먼저 문자 확인을 시작해 주세요.');
      return;
    }
    if (expiresLeft <= 0) {
      setError('인증 시간이 만료됐어요. 인증 문자를 다시 발송해 주세요.');
      return;
    }
    if (codeInput.trim() !== sentCode) {
      setError('인증번호가 일치하지 않아요. 최신 6자리 번호를 확인해 주세요.');
      return;
    }
    const cleanName = name.replace(/\s+/g, '');
    if (cleanName.length < 2) {
      setError('기존 기관에 등록된 이름을 2자 이상 입력해 주세요.');
      return;
    }

    const formattedPhone = normalizePhone(phone);
    // 이미 정상 계정으로 전환 완료된 경우 (nextStep = LOGIN)
    const alreadyActiveDemo = state.registeredAccounts.find(
      (acc) => normalizePhone(acc.phone) === formattedPhone && acc.name.replace(/\s+/g, '') === cleanName,
    );
    if (alreadyActiveDemo) {
      setError('이미 정상 전환된 계정이에요. 일반 로그인 화면에서 아이디·비밀번호로 로그인해 주세요.');
      return;
    }

    // 체험용 이관 대상 대조 (API-ACC-17: 이름 불일치 / 대상 없음 분기)
    if (formattedPhone !== demoMigratedCitizen.phone) {
      setError('이관 대상 정보를 찾을 수 없거나 아직 서비스 개시 전이에요. 체험 번호(010-1111-2222 / 박이관)로 확인해 보세요.');
      return;
    }
    if (cleanName !== demoMigratedCitizen.name) {
      setError('입력한 이름이 기존 기관 자료의 이름과 맞지 않아요.');
      return;
    }

    setStep(2);
  }

  async function submitConsents() {
    setError('');
    if (!allConsentsOk) {
      setError('필수 약관에 모두 동의해 주세요.');
      return;
    }
    if (apiEnabled) {
      if (!firstLoginProof) {
        resetToStep1('인증이 만료됐어요. 전화번호 인증부터 다시 진행해 주세요.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await submitFirstLoginConsent(
          consentRetry
            ? { firstLoginProof }
            : { firstLoginProof, consent: policyConsent ?? undefined },
        );
        if (res.result === 'PENDING') {
          setConsentRetry(true);
          setError('동의 승인 결과를 확인하고 있어요. 잠시 후 다시 확인해 주세요.');
          return;
        }
        setConsentRetry(false);
        setConsentApproved(true);
        setStep(3);
      } catch (err) {
        if (isApiError(err)) {
          if (err.code === 'ACC_FIRST_LOGIN_PROOF_INVALID' || err.code === 'ACC_FIRST_LOGIN_UNAVAILABLE') {
            resetToStep1(getUserErrorMessage(err));
            return;
          }
          if (err.code === 'ACC_CONSENT_INPUT_CONFLICT') {
            setConsentRetry(true);
            setError('이미 제출된 동의 신청이 있어요. 아래 버튼으로 기존 동의 결과를 확인해 주세요.');
            return;
          }
          if (err.code === 'ACC_CONSENT_REJECTED') {
            setConsentRetry(false);
            setPolicyConsent(null);
            setConsentReloadKey((prev) => prev + 1);
            setError(getUserErrorMessage(err));
            return;
          }
        }
        setError(getUserErrorMessage(err, '동의 제출에 실패했어요.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }
    setStep(3);
  }

  async function completeMigration() {
    setError('');
    const normalizedId = loginId.trim().toLowerCase();
    if (!loginIdValid) {
      setError(
        apiEnabled
          ? '아이디는 영문 소문자로 시작하는 영문 소문자·숫자 5~20자(밑줄 불가)로 입력해 주세요.'
          : '아이디는 영문 소문자·숫자·밑줄(_)로 4~20자 입력해 주세요.',
      );
      return;
    }
    if (!apiEnabled && (normalizedId === 'admin' || state.registeredAccounts.some((acc) => acc.loginId.toLowerCase() === normalizedId))) {
      setError('이미 사용 중인 아이디예요. 다른 아이디를 입력해 주세요.');
      return;
    }
    if (!passwordValid) {
      setError(
        apiEnabled
          ? '비밀번호는 영문 대·소문자, 숫자, 특수문자를 포함한 8~64자(공백·한글 불가, 아이디·전화번호와 다름)여야 해요.'
          : '비밀번호는 영문과 숫자를 포함해 8자 이상이어야 해요.',
      );
      return;
    }
    if (!passwordsMatch) {
      setError('비밀번호 확인이 일치하지 않아요.');
      return;
    }

    if (apiEnabled) {
      if (!firstLoginProof) {
        resetToStep1('인증이 만료됐어요. 전화번호 인증부터 다시 진행해 주세요.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await completeFirstLogin({
          firstLoginProof,
          loginId: normalizedId,
          newPassword: password,
        });
        if (res.result === 'ALREADY_ACTIVE') {
          setAlreadyActive(true);
          return;
        }
        setCompletedLoginId(normalizedId);
        setRecoveryCode(res.recoveryCode);
        setStep(4);
      } catch (err) {
        if (isApiError(err)) {
          if (err.code === 'ACC_FIRST_LOGIN_PROOF_INVALID' || err.code === 'ACC_FIRST_LOGIN_UNAVAILABLE') {
            resetToStep1(getUserErrorMessage(err));
            return;
          }
          if (err.code === 'ACC_CONSENT_NOT_APPROVED') {
            setStep(2);
            setError(getUserErrorMessage(err));
            return;
          }
        }
        setError(getUserErrorMessage(err, '계정 전환을 완료하지 못했어요.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const now = Date.now();
    // API-ACC-19: 정상 전환 완료 후 토큰은 발급하지 않고 복구 코드(1회)만 반환
    change((value) => completeFirstLoginMigration(value, {
      id: `migrated-${now}`,
      loginId: normalizedId,
      phone: normalizePhone(phone),
      password,
      name: name.replace(/\s+/g, ''),
      appNotificationEnabled: true,
      createdAt: now,
    }));
    setCompletedLoginId(normalizedId);
    setRecoveryCode(demoMigratedCitizen.recoveryCode);
    setStep(4);
  }

  if (alreadyActive) {
    return (
      <Page
        title="이미 전환된 계정이에요"
        subtitle="일반 로그인 화면에서 설정한 아이디와 비밀번호로 로그인해 주세요. 복구 코드를 확인하지 못했다면 로그인 후 계정 설정에서 재발급할 수 있어요."
      >
        <Button
          title="로그인하러 가기"
          onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } })}
        />
      </Page>
    );
  }

  if (step === 4) {
    return (
      <Page
        title="계정 전환 완료"
        subtitle="이제 설정한 아이디·비밀번호로 로그인할 수 있어요."
        footer={
          <Button
            title="로그인하러 가기"
            onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } })}
          />
        }
      >
        <View style={styles.doneBanner}>
          <View style={styles.doneIcon}>
            <Icon name="check" size={24} tint={color.white} />
          </View>
          <TextLine kind="heading">{name.replace(/\s+/g, '')}님, 이관 계정 전환이 완료됐어요!</TextLine>
          <TextLine kind="muted">
            로그인을 마치면 기존 지자체의 이용권·마일리지·대여 이력이 자동으로 반영되며, 내 정보의 &apos;기존 서비스 이관 현황&apos;에서 진행 상태를 확인할 수 있어요.
          </TextLine>
        </View>

        {recoveryCode ? (
          <View style={styles.recoveryCard}>
            <Chip tone="amber">1회성 복구 코드 · 지금만 표시됨</Chip>
            <Copy selectable style={styles.recoveryCode}>{recoveryCode}</Copy>
            <TextLine kind="muted">
              휴대폰 번호 변경이나 계정 복구 시 필요한 코드예요. 이 화면을 벗어나면 다시 볼 수 없으니 안전한 곳에 보관해 주세요.
            </TextLine>
          </View>
        ) : apiEnabled ? (
          <Card>
            <Chip tone="plain">복구 코드 안내</Chip>
            <TextLine kind="muted">
              복구 코드는 최초 전환 응답에서만 표시돼요. 코드를 확인하지 못했다면 로그인한 뒤 계정 설정에서 복구 코드를 재발급해 주세요.
            </TextLine>
          </Card>
        ) : null}

        <Card>
          <InfoRow label="로그인 아이디" value={completedLoginId} />
          <InfoRow label="휴대폰 번호" value={normalizePhone(phone)} />
        </Card>
      </Page>
    );
  }

  return (
    <Page
      title="이관 회원 첫 로그인"
      subtitle={
        step === 1
          ? apiEnabled
            ? '기존 지자체 서비스에서 이관된 휴대폰 번호, 이름, 생년월일을 확인해 주세요.'
            : '기존 지자체 서비스에서 이관된 휴대폰 번호와 이름을 확인해 주세요.'
          : step === 2
            ? '모두타 서비스 이용을 위해 필수 약관에 동의해 주세요.'
            : '앞으로 모두타에서 사용할 아이디와 비밀번호를 설정해 주세요.'
      }
      footer={
        step === 1 ? (
          <Button
            title={submitting ? '확인 중...' : '본인 확인 및 다음'}
            disabled={
              submitting ||
              (apiEnabled
                ? (!challenge || !nameValid || !birthDateValid)
                : (!sentCode || codeInput.length !== 6 || name.trim().length < 2))
            }
            onPress={() => { void verifyFirstLogin(); }}
          />
        ) : step === 2 ? (
          apiEnabled ? (
            <Button
              title={submitting ? '처리 중...' : consentRetry ? '동의 결과 다시 확인' : '동의하고 다음'}
              disabled={submitting || !allConsentsOk}
              onPress={() => { void submitConsents(); }}
            />
          ) : (
            <View style={styles.footerRow}>
              <View style={styles.footerHalf}>
                <Button title="이전" secondary disabled={submitting} onPress={() => { setError(''); setStep(1); }} />
              </View>
              <View style={styles.footerHalf}>
                <Button
                  title={submitting ? '처리 중...' : consentRetry ? '동의 결과 다시 확인' : '동의하고 다음'}
                  disabled={submitting || !allConsentsOk}
                  onPress={() => { void submitConsents(); }}
                />
              </View>
            </View>
          )
        ) : apiEnabled && consentApproved ? (
          <Button
            title={submitting ? '전환 중...' : '계정 전환 완료'}
            disabled={submitting || !loginIdValid || !passwordValid || !passwordsMatch}
            onPress={() => { void completeMigration(); }}
          />
        ) : (
          <View style={styles.footerRow}>
            <View style={styles.footerHalf}>
              <Button title="이전" secondary disabled={submitting} onPress={() => { setError(''); setStep(2); }} />
            </View>
            <View style={styles.footerHalf}>
              <Button
                title={submitting ? '전환 중...' : '계정 전환 완료'}
                disabled={submitting || !loginIdValid || !passwordValid || !passwordsMatch}
                onPress={() => { void completeMigration(); }}
              />
            </View>
          </View>
        )
      }
    >
      <View style={styles.stepper}>
        {[
          { n: 1, label: '본인 확인' },
          { n: 2, label: '필수 약관' },
          { n: 3, label: '아이디·비밀번호' },
        ].map((item) => (
          <View key={item.n} style={styles.stepItem}>
            <View style={[styles.stepBar, step >= item.n && styles.stepBarActive]} />
            <Copy style={[styles.stepLabel, step >= item.n && styles.stepLabelActive]}>
              {item.n}. {item.label}
            </Copy>
          </View>
        ))}
      </View>

      {step === 1 ? (
        <View style={styles.section}>
          {apiEnabled ? (
            <MoSmsVerificationBlock
              key={`first-login-${challengeKey}`}
              label="이관된 휴대폰 번호"
              phone={phone}
              onChangePhone={(v) => { setPhone(v); setChallenge(null); setError(''); }}
              verified={false}
              onStartChallenge={startFirstLoginChallenge}
              onChallengeChange={setChallenge}
              onError={setError}
              autoCheckOnResume={false}
            />
          ) : (
            <>
              <View style={styles.demoBox}>
                <View style={styles.demoHeader}>
                  <Chip tone="plain">이관 회원 체험 안내</Chip>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    onPress={() => {
                      setPhone(demoMigratedCitizen.phone);
                      setName(demoMigratedCitizen.name);
                      setError('');
                    }}
                    style={styles.demoFillBtn}
                  >
                    <Copy style={styles.demoFillText}>예시 자동 입력</Copy>
                  </TouchableOpacity>
                </View>
                <Copy style={styles.demoText}>
                  휴대폰 {demoMigratedCitizen.phone} · 이름 {demoMigratedCitizen.name}으로 기존 지자체 이관 회원 첫 로그인을 체험할 수 있어요.
                </Copy>
              </View>

              <Field
                label="이관된 휴대폰 번호"
                placeholder="010-1111-2222"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={(v) => { setPhone(v); setSentCode(null); setCodeInput(''); setError(''); }}
              />
              <Button
                title={
                  sentCode
                    ? cooldownLeft > 0
                      ? `인증 문자 재발송 (${cooldownLeft}초 대기)`
                      : '인증 문자 재발송'
                    : '문자 확인 시작'
                }
                secondary={Boolean(sentCode)}
                disabled={!phone.trim() || cooldownLeft > 0}
                onPress={sendSmsChallenge}
              />

              {sentCode ? (
                <View style={styles.codeBox}>
                  <View style={styles.demoHeader}>
                    <Chip>체험 SMS 인증번호</Chip>
                    <Copy style={[styles.timerText, expiresLeft <= 30 && styles.timerWarn]}>
                      남은 시간 {formatTimer(expiresLeft)}
                    </Copy>
                  </View>
                  <Copy style={styles.demoText}>
                    인증번호 <Copy style={styles.codeValue}>{sentCode}</Copy>가 발급됐어요.
                  </Copy>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    onPress={() => { setCodeInput(sentCode); setError(''); }}
                    style={styles.demoFillBtn}
                  >
                    <Copy style={styles.demoFillText}>인증번호 자동 입력</Copy>
                  </TouchableOpacity>
                  <Field
                    label="문자 인증번호 6자리"
                    placeholder="숫자 6자리 입력"
                    keyboardType="number-pad"
                    maxLength={6}
                    value={codeInput}
                    onChangeText={(v) => { setCodeInput(v.replace(/\D/g, '')); setError(''); }}
                  />
                </View>
              ) : null}
            </>
          )}

          <Field
            label="이름"
            placeholder="기존 기관에 등록된 이름 입력"
            value={name}
            onChangeText={(v) => { setName(v); setError(''); }}
          />
          {apiEnabled ? (
            <Field
              label="생년월일"
              placeholder="YYYY-MM-DD (예: 1990-03-15)"
              keyboardType="number-pad"
              maxLength={10}
              value={birthDate}
              onChangeText={(v) => { setBirthDate(formatBirthDateInput(v)); setError(''); }}
            />
          ) : null}
        </View>
      ) : null}

      {step === 2 ? (
        apiEnabled && flowId ? (
          consentRetry ? (
            <Card>
              <Chip tone="amber">기존 동의 확인 중</Chip>
              <TextLine kind="heading">이전에 제출한 동의 결과를 확인해요</TextLine>
              <TextLine kind="muted">
                새 약관 목록을 다시 선택하지 않고 기존 신청의 승인 여부를 바로 확인합니다. 아래 &apos;동의 결과 다시 확인&apos; 버튼을 눌러 주세요.
              </TextLine>
            </Card>
          ) : (
            <PolicyConsentList
              key={`${flowId}:${consentReloadKey}`}
              flowType="FIRST_LOGIN"
              flowId={flowId}
              onSubmissionChange={setPolicyConsent}
            />
          )
        ) : (
          <View style={styles.termsCard}>
            <TouchableOpacity
              accessibilityRole="checkbox"
              accessibilityState={{ checked: allConsentsOk }}
              activeOpacity={0.77}
              onPress={() => {
                const next = !allConsentsOk;
                setConsents({ service: next, privacy: next, location: next });
                setError('');
              }}
              style={styles.allRow}
            >
              <View style={[styles.checkbox, allConsentsOk && styles.checkboxChecked]}>
                {allConsentsOk ? <Icon name="check" size={14} tint={color.white} /> : null}
              </View>
              <View style={styles.rowCopy}>
                <Copy style={styles.allLabel}>필수 약관 전체 동의</Copy>
                <Copy style={styles.demoText}>이관 회원 첫 로그인 필수 약관에 모두 동의합니다.</Copy>
              </View>
            </TouchableOpacity>
            <View style={styles.divider} />
            {firstLoginTerms.map((item) => {
              const checked = consents[item.id];
              const isOpen = expandedTerm === item.id;
              return (
                <View key={item.id} style={styles.termItem}>
                  <View style={styles.termRow}>
                    <TouchableOpacity
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      activeOpacity={0.77}
                      onPress={() => { setConsents((prev) => ({ ...prev, [item.id]: !prev[item.id] })); setError(''); }}
                      style={styles.termTouch}
                    >
                      <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                        {checked ? <Icon name="check" size={14} tint={color.white} /> : null}
                      </View>
                      <Copy style={styles.termLabel}>
                        <Copy style={styles.reqTag}>[필수] </Copy>{item.title}
                      </Copy>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      activeOpacity={0.7}
                      onPress={() => setExpandedTerm(isOpen ? null : item.id)}
                      style={styles.detailToggle}
                    >
                      <Copy style={styles.detailToggleText}>{isOpen ? '접기' : '보기'}</Copy>
                    </TouchableOpacity>
                  </View>
                  {isOpen ? <View style={styles.summaryBox}><Copy style={styles.demoText}>{item.summary}</Copy></View> : null}
                </View>
              );
            })}
          </View>
        )
      ) : null}

      {step === 3 ? (
        <View style={styles.section}>
          <Field
            label="사용할 아이디"
            placeholder={apiEnabled ? '영문 소문자 시작 · 영소문자/숫자 5~20자' : '영문 소문자·숫자 4~20자'}
            autoCapitalize="none"
            autoCorrect={false}
            value={loginId}
            onChangeText={(v) => { setLoginId(v); setError(''); }}
          />
          <View style={styles.fieldGroup}>
            <Copy style={styles.fieldLabel}>새 비밀번호</Copy>
            <View style={styles.pwWrap}>
              <TextInput
                accessibilityLabel="새 비밀번호"
                placeholder={apiEnabled ? '영문 대·소문자·숫자·특수문자 포함 8~64자' : '영문·숫자 포함 8자 이상'}
                placeholderTextColor="#62756C"
                secureTextEntry={!showPw}
                autoCapitalize="none"
                autoCorrect={false}
                value={password}
                onChangeText={(v) => { setPassword(v); setError(''); }}
                style={styles.pwInput}
              />
              <TouchableOpacity activeOpacity={0.7} onPress={() => setShowPw((p) => !p)} style={styles.visBtn}>
                <Copy style={styles.visText}>{showPw ? '숨김' : '보기'}</Copy>
              </TouchableOpacity>
            </View>
          </View>
          {apiEnabled ? (
            <View style={styles.rulesRow}>
              <RuleChip label="8~64자" ok={pwRules.hasLength} />
              <RuleChip label="대문자" ok={pwRules.hasUpper} />
              <RuleChip label="소문자" ok={pwRules.hasLower} />
              <RuleChip label="숫자" ok={pwRules.hasNumber} />
              <RuleChip label="특수문자" ok={pwRules.hasSpecial} />
              <RuleChip label="공백·한글 제외" ok={pwRules.noWhitespaceOrKorean} />
            </View>
          ) : (
            <View style={styles.rulesRow}>
              <RuleChip label="8자 이상" ok={hasMinLen} />
              <RuleChip label="영문 포함" ok={hasLetter} />
              <RuleChip label="숫자 포함" ok={hasNumber} />
            </View>
          )}
          <Field
            label="새 비밀번호 확인"
            placeholder="비밀번호 한 번 더 입력"
            secureTextEntry={!showPw}
            autoCapitalize="none"
            autoCorrect={false}
            value={passwordConfirm}
            onChangeText={(v) => { setPasswordConfirm(v); setError(''); }}
          />
          {passwordConfirm.length > 0 ? (
            <Copy style={passwordsMatch ? styles.matchOk : styles.matchFail}>
              {passwordsMatch ? '비밀번호가 일치해요.' : '비밀번호가 아직 일치하지 않아요.'}
            </Copy>
          ) : null}
        </View>
      ) : null}

      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
    </Page>
  );
}

function RuleChip({ label, ok }: { label: string; ok: boolean }) {
  return (
    <View style={[styles.ruleChip, ok && styles.ruleChipOk]}>
      <Copy style={[styles.ruleText, ok && styles.ruleTextOk]}>{ok ? '✓ ' : '· '}{label}</Copy>
    </View>
  );
}

// =========================================================================
// 2. 본인 이관 진행 현황 조회 (API-ACC-21 + API-ITG-07)
// =========================================================================
type DemoScenario = 'in-progress' | 'completed' | 'notice-only' | 'unavailable' | 'empty';

const scenarioLabels: { id: DemoScenario; label: string }[] = [
  { id: 'in-progress', label: '진행 중·만료·보류' },
  { id: 'completed', label: '대조 완료' },
  { id: 'notice-only', label: '지역 종료 안내' },
  { id: 'unavailable', label: '조회 실패(재시도)' },
  { id: 'empty', label: '내역 없음' },
];

const demoSources: MigrationSource[] = [
  { tenantId: '001', orgName: '서울시설공단', serviceName: '따릉이' },
  { tenantId: '002', orgName: '대전교통공사', serviceName: '타슈' },
];

const demoItemsByTenant: Record<'in-progress' | 'completed', Record<string, MigrationProgressItem[]>> = {
  'in-progress': {
    '001': [
      { organizationName: '서울시설공단 · 따릉이', category: 'ACCOUNT', status: 'STORED' },
      {
        organizationName: '서울시설공단 · 따릉이',
        category: 'PASS',
        status: 'STORED',
        passResult: 'ISSUED',
        nextAction: '내 이용권에서 발급 상태를 확인해 주세요.',
      },
      {
        organizationName: '서울시설공단 · 따릉이',
        category: 'PASS',
        status: 'STORED',
        passResult: 'EXPIRED',
        originalExpiresAt: '2026-12-20 23:59',
        reason: '기존 이용권이 원래 만료일에 만료되어 발급되지 않았습니다.',
      },
      {
        organizationName: '서울시설공단 · 따릉이',
        category: 'RENTAL',
        status: 'HELD',
        reason: '기존 기관에서 과거 대여 자료를 확인하고 있습니다.',
        nextAction: '기존 기관의 안내를 확인해 주세요.',
        contact: '서울시설공단 따릉이 전환 안내 창구 (1599-0120)',
      },
      {
        organizationName: '서울시설공단 · 따릉이',
        category: 'RENTAL',
        status: 'EXCLUDED',
      },
      {
        organizationName: '서울시설공단 · 따릉이',
        category: 'WALLET',
        status: 'IN_PROGRESS',
      },
    ],
    '002': [
      { organizationName: '대전교통공사 · 타슈', category: 'OVERALL', status: 'COMPLETED' },
    ],
  },
  completed: {
    '001': [
      { organizationName: '서울시설공단 · 따릉이', category: 'OVERALL', status: 'COMPLETED' },
      {
        organizationName: '서울시설공단 · 따릉이',
        category: 'PASS',
        status: 'STORED',
        passResult: 'EXPIRED',
        originalExpiresAt: '2026-12-20 23:59',
        reason: '기존 이용권이 원래 만료일에 만료되어 발급되지 않았습니다.',
      },
      {
        organizationName: '서울시설공단 · 따릉이',
        category: 'WALLET',
        status: 'IN_PROGRESS',
        reason: '마일리지 정정 확인 중',
      },
    ],
    '002': [
      { organizationName: '대전교통공사 · 타슈', category: 'OVERALL', status: 'COMPLETED' },
    ],
  },
};

const demoNotices: MigrationNotice[] = [
  {
    orgName: '한빛시 시설관리공단 · 한빛바이크',
    reason: '지자체 운영 종료 확정으로 지역 이관 조회가 종료되었습니다.',
    endedAt: '2026-12-15 22:00',
    contact: '한빛시 공공자전거 고객센터 (042-000-1234)',
    expiresAt: '2027-03-15',
  },
];

const categoryLabels: Record<MigrationProgressItem['category'], string> = {
  ACCOUNT: '계정 연결',
  PASS: '이용권 승계',
  RENTAL: '과거 대여 이력',
  WALLET: '마일리지 승계',
  OVERALL: '이관 대상 자료 확인 완료',
};

const statusMeta: Record<MigrationProgressItem['status'], { label: string; tone: 'green' | 'amber' | 'red' | 'plain' }> = {
  PENDING: { label: '대기', tone: 'plain' },
  IN_PROGRESS: { label: '처리 중', tone: 'amber' },
  HELD: { label: '확인 필요', tone: 'red' },
  STORED: { label: '저장 완료', tone: 'green' },
  COMPLETED: { label: '대조 완료', tone: 'green' },
  EXCLUDED: { label: '이관 대상 제외', tone: 'plain' },
  ENDED: { label: '처리 종료', tone: 'plain' },
};

export function MigrationStatus() {
  const [scenario, setScenario] = useState<DemoScenario>('in-progress');
  const [selectedTenant, setSelectedTenant] = useState<string>(demoSources[0].tenantId);

  const isAvailable = scenario !== 'unavailable';
  const sources = scenario === 'in-progress' || scenario === 'completed' ? demoSources : [];
  const notices = scenario === 'notice-only' ? demoNotices : [];
  const items = scenario === 'in-progress' || scenario === 'completed'
    ? (demoItemsByTenant[scenario][selectedTenant] ?? [])
    : [];

  return (
    <Page
      title="기존 서비스 이관 현황"
      subtitle="기존 지자체 서비스의 계정·이용권·대여 이력·마일리지 승계 상태를 확인할 수 있어요."
    >
      {/* 체험 시나리오 전환 바 */}
      <View style={styles.demoBox}>
        <Chip tone="plain">체험 시나리오 전환 (API-ACC-21 · API-ITG-07)</Chip>
        <View style={styles.scenarioRow}>
          {scenarioLabels.map((item) => {
            const active = scenario === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setScenario(item.id)}
                style={[styles.scenarioChip, active && styles.scenarioChipActive]}
              >
                <Copy style={[styles.scenarioText, active && styles.scenarioTextActive]}>{item.label}</Copy>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Case 1: isMigrationInfoAvailable = false (이관 영역만 실패 안내, 이관 실패로 오인 금지) */}
      {!isAvailable ? (
        <Card>
          <Chip tone="amber">조회 일시 불가</Chip>
          <TextLine kind="heading">이관 정보를 불러오지 못했습니다.</TextLine>
          <TextLine kind="muted">일시적인 조회 오류이며 이관이 실패한 것이 아니에요. 잠시 후 다시 조회해 주세요.</TextLine>
          <Button title="다시 조회" secondary onPress={() => setScenario('in-progress')} />
        </Card>
      ) : null}

      {/* Case 2: 지역 선택 (sources가 2곳 이상일 때) */}
      {isAvailable && sources.length > 1 ? (
        <View style={styles.regionRow}>
          {sources.map((src) => {
            const active = selectedTenant === src.tenantId;
            return (
              <TouchableOpacity
                key={src.tenantId}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedTenant(src.tenantId)}
                style={[styles.regionChip, active && styles.regionChipActive]}
              >
                <Copy style={[styles.regionText, active && styles.regionTextActive]}>
                  {src.orgName} · {src.serviceName}
                </Copy>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {/* Case 3: 선택 지역 이관 진행 항목 리스트 */}
      {isAvailable && items.length > 0 ? (
        <View style={styles.section}>
          {items.map((item, idx) => {
            const meta = statusMeta[item.status];
            const isExpiredPass = item.category === 'PASS' && item.passResult === 'EXPIRED';
            const isIssuedPass = item.category === 'PASS' && (item.passResult === 'ISSUED' || item.passResult === 'WAITING');
            return (
              <View key={`${item.category}-${item.status}-${idx}`} style={styles.statusCard}>
                <View style={styles.statusHead}>
                  <Copy style={styles.orgName}>{item.organizationName}</Copy>
                  <Chip tone={isExpiredPass ? 'amber' : meta.tone}>
                    {isExpiredPass ? '만료 미발급' : item.passResult === 'WAITING' ? '승계 대기' : meta.label}
                  </Chip>
                </View>
                <TextLine kind="heading">{categoryLabels[item.category]}</TextLine>

                {item.category === 'RENTAL' && item.status === 'EXCLUDED' ? (
                  <TextLine kind="muted">이관 대상에서 제외된 대여 이력이에요. 별도 정정이나 재신청은 필요하지 않아요.</TextLine>
                ) : null}

                {isExpiredPass && item.originalExpiresAt ? (
                  <InfoRow label="원래 만료 시각" value={item.originalExpiresAt} />
                ) : null}

                {item.reason ? <TextLine kind="muted">{item.reason}</TextLine> : null}
                {item.nextAction ? <Copy style={styles.nextAction}>{item.nextAction}</Copy> : null}
                {item.contact ? <InfoRow label="기존 기관 문의처" value={item.contact} /> : null}

                {isIssuedPass ? (
                  <Button title="내 이용권에서 확인" secondary onPress={() => open('passes-owned')} />
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Case 4: 종료 안내만 있는 경우 (migrationNotices) */}
      {isAvailable && notices.length > 0 ? (
        <View style={styles.section}>
          {notices.map((notice) => (
            <View key={notice.orgName} style={styles.statusCard}>
              <Chip tone="plain">이관 조회 종료 안내</Chip>
              <TextLine kind="heading">{notice.orgName}</TextLine>
              <TextLine kind="muted">{notice.reason}</TextLine>
              <InfoRow label="종료 시각" value={notice.endedAt} />
              <InfoRow label="문의처" value={notice.contact} />
              <InfoRow label="안내 기한" value={notice.expiresAt} />
            </View>
          ))}
        </View>
      ) : null}

      {/* Case 5: sources와 notices 모두 비어 있는 경우 */}
      {isAvailable && sources.length === 0 && notices.length === 0 ? (
        <Empty
          title="현재 조회할 이관 지역이 없어요"
          description="기존 지자체 서비스에서 이관된 계정만 이관 진행 현황을 확인할 수 있어요."
        />
      ) : null}

      {/* 하단 공통 안내: 이관 완료 후 철회 시 탈퇴 안내 */}
      <Card>
        <TextLine kind="muted">이관을 마친 뒤 철회를 원하시면 계정 설정의 회원 탈퇴를 이용해 주세요.</TextLine>
        <Button title="계정 설정으로 이동" secondary onPress={() => open('account')} />
      </Card>
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  stepper: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  stepItem: { flex: 1, gap: 6 },
  stepBar: { height: 4, borderRadius: 2, backgroundColor: color.line },
  stepBarActive: { backgroundColor: color.accent },
  stepLabel: { ...type.caption, fontSize: 12, color: color.muted },
  stepLabelActive: { ...type.label, fontSize: 12, color: color.accent },
  demoBox: { padding: 14, gap: 8, backgroundColor: color.soft, borderRadius: 14 },
  demoHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  demoFillBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: color.white,
    borderWidth: 1,
    borderColor: color.line,
  },
  demoFillText: { ...type.label, color: color.accent, fontSize: 12, lineHeight: 18 },
  demoText: { ...type.caption, color: color.muted },
  codeBox: {
    padding: 14,
    gap: 10,
    backgroundColor: color.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.line,
  },
  codeValue: { ...type.label, color: color.ink, fontVariant: ['tabular-nums'] },
  timerText: { ...type.label, color: color.accent, fontVariant: ['tabular-nums'] },
  timerWarn: { color: color.danger },
  termsCard: {
    backgroundColor: color.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
    padding: 14,
    gap: 8,
  },
  allRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  allLabel: { ...type.action, color: color.ink },
  divider: { height: 1, backgroundColor: color.line, marginVertical: 4 },
  termItem: { gap: 6 },
  termRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  termTouch: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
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
  },
  checkboxChecked: { backgroundColor: color.accent, borderColor: color.accent },
  termLabel: { ...type.body, fontSize: 15, lineHeight: 22, color: color.ink, flex: 1, minWidth: 0 },
  reqTag: { ...type.label, fontSize: 14, color: color.accent },
  detailToggle: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  detailToggleText: { ...type.caption, color: color.muted, textDecorationLine: 'underline' },
  summaryBox: { backgroundColor: color.bg, borderRadius: 10, padding: 10, marginLeft: 32 },
  fieldGroup: { gap: 6 },
  fieldLabel: { ...type.label, color: color.ink },
  pwWrap: {
    minHeight: 51,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 13,
    backgroundColor: color.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 6,
  },
  pwInput: { flex: 1, minWidth: 0, paddingVertical: 11, ...type.body, color: color.ink },
  visBtn: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  visText: { ...type.label, color: color.muted, fontSize: 13 },
  rulesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ruleChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: color.white, borderWidth: 1, borderColor: color.line },
  ruleChipOk: { backgroundColor: color.soft, borderColor: color.accent },
  ruleText: { ...type.caption, fontSize: 12, color: color.muted },
  ruleTextOk: { ...type.label, fontSize: 12, color: color.accent },
  matchOk: { ...type.caption, color: color.accent },
  matchFail: { ...type.caption, color: color.danger },
  footerRow: { flexDirection: 'row', gap: 10 },
  footerHalf: { flex: 1 },
  doneBanner: { padding: 20, gap: 10, backgroundColor: color.soft, borderRadius: 16, alignItems: 'flex-start' },
  doneIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  recoveryCard: {
    padding: 16,
    gap: 10,
    backgroundColor: color.amberBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F0D89A',
  },
  recoveryCode: { fontFamily: font.bold, fontSize: 22, lineHeight: 30, letterSpacing: 1, color: color.ink },
  scenarioRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scenarioChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: color.white,
    borderWidth: 1,
    borderColor: color.line,
  },
  scenarioChipActive: { backgroundColor: color.accent, borderColor: color.accent },
  scenarioText: { ...type.caption, fontSize: 12, color: color.muted },
  scenarioTextActive: { ...type.label, fontSize: 12, color: color.white },
  regionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  regionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: color.white,
    borderWidth: 1,
    borderColor: color.line,
  },
  regionChipActive: { backgroundColor: color.soft, borderColor: color.accent },
  regionText: { ...type.label, fontSize: 13, color: color.muted },
  regionTextActive: { ...type.label, fontSize: 13, color: color.accent },
  statusCard: {
    padding: 16,
    gap: 8,
    backgroundColor: color.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
  },
  statusHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  orgName: { ...type.caption, fontFamily: font.semibold, color: color.muted, flexShrink: 1 },
  nextAction: { ...type.label, fontSize: 13, color: color.accent },
});
