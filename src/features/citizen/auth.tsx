import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, TextInput, TouchableOpacity, View } from 'react-native';
import {
  checkPhoneSignupAvailability,
  checkPhoneVerification,
  lookupCitizenLoginId,
  startFindLoginIdChallenge,
  startPasswordResetChallenge,
  startPhoneSignupChallenge,
  submitPasswordReset,
  submitPhoneSignup,
  verifyPhoneSignupChallenge,
} from '@/features/account/api';
import { setFirstLoginHandoff } from '@/features/account/handoff';
import { MoSmsVerificationBlock } from '@/features/account/mo-sms-verification';
import { PolicyConsentList } from '@/features/account/policy-consent-list';
import {
  performCitizenApiLogin,
  performCitizenApiPasswordChange,
} from '@/features/account/session-adapter';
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
import { clearAuthSession } from '@/lib/api/token-store';
import {
  changeCurrentPassword,
  demoProfile,
  normalizePhone,
  open,
  resetAccountPassword,
  signInApiMember,
  signInMember,
  signOutMember,
  signUpMember,
  useCitizen,
  type AuthProvider,
  type MemberProfile,
} from './session';
import { font, type } from './typography';
import { Button, Chip, color, Copy, Field, Icon, InfoRow, Page, TextLine } from './ui';

type SocialProvider = 'kakao' | 'naver';

const socialMeta: Record<SocialProvider, {
  label: string;
  actionLabel: string;
  bg: string;
  fg: string;
  badgeBg: string;
  badgeFg: string;
}> = {
  kakao: {
    label: '카카오',
    actionLabel: '카카오로 계속하기',
    bg: '#FEE500',
    fg: '#191919',
    badgeBg: '#FFF4B8',
    badgeFg: '#5C4700',
  },
  naver: {
    label: '네이버',
    actionLabel: '네이버로 계속하기',
    bg: '#03C75A',
    fg: '#FFFFFF',
    badgeBg: '#E1F7EB',
    badgeFg: '#027A37',
  },
};

export const providerLabels: Record<AuthProvider, string> = {
  phone: '일반 회원',
  kakao: '카카오 로그인',
  naver: '네이버 로그인',
  demo: '체험 계정',
};

type TermItem = {
  id: 'service' | 'privacy' | 'location';
  title: string;
  summary: string;
};

// Account spec (F-ACC-01/02): 마케팅·혜택 알림 동의는 받지 않음
const requiredTermsList: readonly TermItem[] = [
  {
    id: 'service',
    title: '서비스 이용약관 동의',
    summary: '모두타 통합 공공자전거 대여·반납, 이용권 구매, 마일리지 적립 및 미납 정산에 관한 기본 이용 규칙입니다.',
  },
  {
    id: 'privacy',
    title: '개인정보 수집 및 이용 동의',
    summary: '회원 식별, 본인 확인, 이용권 발급, 대여·반납 이력 관리 및 고객 문의를 위해 이름과 휴대폰 번호를 수집합니다.',
  },
  {
    id: 'location',
    title: '위치기반서비스 이용약관 동의',
    summary: '주변 대여소 탐색, 반납 확인 실패 신고 위치 안내 등 위치 기반 기능을 제공하기 위해 사용됩니다.',
  },
];

type ConsentMap = Record<TermItem['id'], boolean>;

const emptyConsents: ConsentMap = {
  service: false,
  privacy: false,
  location: false,
};

function KakaoSymbol() {
  return (
    <View aria-hidden style={socialStyles.symbolSlot}>
      <View style={socialStyles.kakaoBubble} />
      <View style={socialStyles.kakaoTail} />
    </View>
  );
}

function NaverSymbol() {
  return (
    <View aria-hidden style={socialStyles.symbolSlot}>
      <Copy style={socialStyles.naverGlyph}>N</Copy>
    </View>
  );
}

function SocialButton({ provider, busy, disabled, onPress }: {
  provider: SocialProvider;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const meta = socialMeta[provider];
  return (
    <TouchableOpacity
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={[
        socialStyles.button,
        { backgroundColor: meta.bg },
        (disabled || busy) && socialStyles.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={meta.fg} />
      ) : provider === 'kakao' ? (
        <KakaoSymbol />
      ) : (
        <NaverSymbol />
      )}
      <Copy numberOfLines={1} maxFontSizeMultiplier={1.2} style={[socialStyles.label, { color: meta.fg }]}>
        {meta.actionLabel}
      </Copy>
    </TouchableOpacity>
  );
}

function PasswordField({ label, value, placeholder, onChangeText, onSubmitEditing, returnKeyType = 'done' }: {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  onSubmitEditing?: () => void;
  returnKeyType?: 'next' | 'go' | 'done';
}) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={authStyles.fieldGroup}>
      <Copy style={authStyles.fieldLabel}>{label}</Copy>
      <View style={authStyles.passwordWrap}>
        <TextInput
          accessibilityLabel={label}
          placeholder={placeholder}
          placeholderTextColor="#62756C"
          selectionColor={color.accent}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          returnKeyType={returnKeyType}
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmitEditing}
          style={authStyles.passwordInput}
        />
        <TouchableOpacity
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={visible ? `${label} 숨기기` : `${label} 보기`}
          onPress={() => setVisible((prev) => !prev)}
          style={authStyles.visibilityButton}
        >
          <Copy style={authStyles.visibilityText}>{visible ? '숨김' : '보기'}</Copy>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function TermsConsentList({ value, onChange }: { value: ConsentMap; onChange: (next: ConsentMap) => void }) {
  const [expanded, setExpanded] = useState<TermItem['id'] | null>(null);
  const allChecked = requiredTermsList.every((item) => value[item.id]);

  function toggleAll() {
    const next = !allChecked;
    onChange({ service: next, privacy: next, location: next });
  }

  function toggleOne(id: TermItem['id']) {
    onChange({ ...value, [id]: !value[id] });
  }

  return (
    <View style={termsStyles.box}>
      <TouchableOpacity
        accessibilityRole="checkbox"
        accessibilityState={{ checked: allChecked }}
        activeOpacity={0.77}
        onPress={toggleAll}
        style={termsStyles.allRow}
      >
        <View style={[termsStyles.checkbox, allChecked && termsStyles.checkboxChecked]}>
          {allChecked ? <Icon name="check" size={14} tint={color.white} /> : null}
        </View>
        <View style={termsStyles.rowCopy}>
          <Copy style={termsStyles.allLabel}>필수 약관 전체 동의</Copy>
          <Copy style={termsStyles.allCaption}>서비스 이용에 필요한 필수 약관에 모두 동의합니다.</Copy>
        </View>
      </TouchableOpacity>

      <View style={termsStyles.divider} />

      {requiredTermsList.map((item) => {
        const checked = value[item.id];
        const openDetail = expanded === item.id;
        return (
          <View key={item.id} style={termsStyles.itemWrap}>
            <View style={termsStyles.itemRow}>
              <TouchableOpacity
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                activeOpacity={0.77}
                onPress={() => toggleOne(item.id)}
                style={termsStyles.itemTouch}
              >
                <View style={[termsStyles.checkbox, checked && termsStyles.checkboxChecked]}>
                  {checked ? <Icon name="check" size={14} tint={color.white} /> : null}
                </View>
                <Copy style={termsStyles.itemLabel}>
                  <Copy style={termsStyles.reqTag}>[필수] </Copy>
                  {item.title}
                </Copy>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`${item.title} 내용 ${openDetail ? '접기' : '보기'}`}
                activeOpacity={0.7}
                onPress={() => setExpanded(openDetail ? null : item.id)}
                style={termsStyles.detailToggle}
              >
                <Copy style={termsStyles.detailToggleText}>{openDetail ? '접기' : '보기'}</Copy>
              </TouchableOpacity>
            </View>
            {openDetail ? (
              <View style={termsStyles.summaryBox}>
                <Copy style={termsStyles.summaryText}>{item.summary}</Copy>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function isPhoneValid(raw: string) {
  const digits = raw.replace(/\D/g, '');
  return /^01[016789]\d{7,8}$/.test(digits);
}

function isLoginIdValid(raw: string) {
  return /^[a-z0-9_]{4,20}$/.test(raw.trim().toLowerCase());
}

function generateSixDigitCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function formatTimer(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function PhoneVerificationBlock({
  phone,
  onChangePhone,
  verified,
  onVerified,
  checkDuplicate,
  onError,
}: {
  phone: string;
  onChangePhone: (next: string) => void;
  verified: boolean;
  onVerified: () => void;
  checkDuplicate?: (normalized: string) => string | null;
  onError: (message: string) => void;
}) {
  const [sentCode, setSentCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [expiresLeft, setExpiresLeft] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);

  useEffect(() => {
    if (!sentCode || verified) return;
    if (expiresLeft <= 0 && cooldownLeft <= 0) return;
    const timer = setInterval(() => {
      setExpiresLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setCooldownLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [sentCode, verified, expiresLeft, cooldownLeft]);

  function sendChallenge() {
    onError('');
    if (!isPhoneValid(phone)) {
      onError('휴대폰 번호 10~11자리를 올바르게 입력해 주세요. (예: 010-1234-5678)');
      return;
    }
    const formatted = normalizePhone(phone);
    if (checkDuplicate) {
      const dupError = checkDuplicate(formatted);
      if (dupError) {
        onError(dupError);
        return;
      }
    }
    onChangePhone(formatted);
    setSentCode(generateSixDigitCode());
    setCodeInput('');
    setExpiresLeft(300);
    setCooldownLeft(60);
  }

  function verifyChallenge() {
    onError('');
    if (!sentCode) {
      onError('먼저 인증 문자를 발송해 주세요.');
      return;
    }
    if (expiresLeft <= 0) {
      onError('인증 시간이 만료됐어요. 인증 문자를 다시 발송해 주세요.');
      return;
    }
    if (codeInput.trim() !== sentCode) {
      onError('인증번호가 일치하지 않아요. 최신 6자리 번호를 확인해 주세요.');
      return;
    }
    onVerified();
  }

  return (
    <View style={authStyles.formSection}>
      <Field
        label="휴대폰 번호"
        placeholder="010-1234-5678"
        keyboardType="phone-pad"
        editable={!verified}
        value={phone}
        onChangeText={(value) => {
          onChangePhone(value);
          setSentCode(null);
          setCodeInput('');
          setExpiresLeft(0);
          setCooldownLeft(0);
          onError('');
        }}
      />

      {!verified ? (
        <Button
          title={
            sentCode
              ? cooldownLeft > 0
                ? `인증 문자 재발송 (${cooldownLeft}초 대기)`
                : '인증 문자 재발송'
              : '인증 문자 받기'
          }
          secondary={Boolean(sentCode)}
          disabled={!phone.trim() || cooldownLeft > 0}
          onPress={sendChallenge}
        />
      ) : (
        <View style={signUpStyles.verifiedBanner}>
          <Icon name="check" size={18} tint={color.accent} />
          <Copy style={signUpStyles.verifiedText}>휴대폰 본인 확인이 완료됐어요.</Copy>
        </View>
      )}

      {sentCode && !verified ? (
        <View style={signUpStyles.codeSection}>
          <View style={signUpStyles.demoCodeCard}>
            <View style={signUpStyles.demoCodeHeader}>
              <Chip>체험 SMS 인증번호</Chip>
              <Copy style={[signUpStyles.timerText, expiresLeft <= 30 && signUpStyles.timerWarn]}>
                남은 시간 {formatTimer(expiresLeft)}
              </Copy>
            </View>
            <Copy style={signUpStyles.demoCodeBody}>
              문자 발송을 대신해 6자리 코드 <Copy style={signUpStyles.demoCodeValue}>{sentCode}</Copy>가 발급됐어요. 재발송은 60초 뒤에 가능하며 이전 번호는 무효가 돼요.
            </Copy>
            <TouchableOpacity
              activeOpacity={0.7}
              accessibilityRole="button"
              onPress={() => { setCodeInput(sentCode); onError(''); }}
              style={authStyles.demoFillButton}
            >
              <Copy style={authStyles.demoFillText}>인증번호 자동 입력</Copy>
            </TouchableOpacity>
          </View>

          <Field
            label="문자 인증번호 6자리"
            placeholder="숫자 6자리 입력"
            keyboardType="number-pad"
            maxLength={6}
            value={codeInput}
            onChangeText={(value) => { setCodeInput(value.replace(/\D/g, '')); onError(''); }}
            onSubmitEditing={verifyChallenge}
          />
          <Button title="인증번호 확인" disabled={codeInput.length !== 6} onPress={verifyChallenge} />
        </View>
      ) : null}
    </View>
  );
}

export function AuthLogin({ onComplete, onSignUp, standalone = false }: { onComplete?: () => void; onSignUp?: () => void; standalone?: boolean }) {
  const { state, change } = useCitizen();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [phoneRequiredNotice, setPhoneRequiredNotice] = useState<string | null>(null);
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);
  const apiEnabled = isApiConfigured();
  const [pendingSocial, setPendingSocial] = useState<{
    provider: SocialProvider;
    phone: string;
    phoneVerified: boolean;
    name: string;
    consents: ConsentMap;
  } | null>(null);
  const socialTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (socialTimer.current) clearTimeout(socialTimer.current);
  }, []);

  function completeLogin(profile: MemberProfile, keepSignedIn: boolean, registerSocial?: SocialProvider) {
    change((value) => signInMember(value, profile, keepSignedIn, registerSocial));
    onComplete?.();
  }

  async function submitCredentials() {
    const trimmed = loginId.trim();
    const normalized = trimmed.toLowerCase();
    if (!trimmed || !password) {
      setError('아이디와 비밀번호를 모두 입력해 주세요.');
      return;
    }

    setError('');
    setPhoneRequiredNotice(null);

    if (apiEnabled) {
      setSubmitting(true);
      try {
        const outcome = await performCitizenApiLogin(normalized, password, rememberMe);
        if (outcome.result === 'PHONE_REQUIRED') {
          setPhoneRequiredNotice(
            '전화번호 재등록이 필요한 계정이에요. 새 전화번호 등록 절차(API-ACC-91)를 마친 뒤 다시 로그인해 주세요.',
          );
          return;
        }
        change((value) =>
          signInApiMember(value, {
            sessionType: outcome.session.sessionType,
            rememberMe,
            account: outcome.account,
            profileUnavailable: outcome.profileUnavailable,
          }),
        );
        onComplete?.();
      } catch (err) {
        setError(getUserErrorMessage(err, '로그인에 실패했어요. 다시 시도해 주세요.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (normalized === 'admin' && password === 'admin') {
      completeLogin(demoProfile, rememberMe);
      return;
    }

    const matched = state.registeredAccounts.find((account) => account.loginId.toLowerCase() === normalized);
    if (!matched || matched.password !== password) {
      setError('아이디 또는 비밀번호가 맞지 않아요. 회원가입하거나 체험 계정(admin / admin)을 사용해 보세요.');
      return;
    }

    const linkedProviders: ('kakao' | 'naver')[] = [];
    if (state.socialAccounts.kakao?.id === matched.id) linkedProviders.push('kakao');
    if (state.socialAccounts.naver?.id === matched.id) linkedProviders.push('naver');

    completeLogin(
      {
        id: matched.id,
        loginId: matched.loginId,
        name: matched.name,
        phone: matched.phone,
        provider: 'phone',
        linkedProviders,
        appNotificationEnabled: matched.appNotificationEnabled,
        createdAt: matched.createdAt,
      },
      rememberMe,
    );
  }

  function startSocialLogin(provider: SocialProvider) {
    setError('');
    if (apiEnabled) {
      setError('카카오·네이버 소셜 로그인(API-ACC-05·06)은 다음 단계에서 연동돼요. 아이디·비밀번호로 로그인해 주세요.');
      return;
    }
    setSocialBusy(provider);
    if (socialTimer.current) clearTimeout(socialTimer.current);
    socialTimer.current = setTimeout(() => {
      setSocialBusy(null);
      const existing = state.socialAccounts[provider];
      if (existing) {
        completeLogin(existing, rememberMe);
        return;
      }
      setPendingSocial({
        provider,
        phone: '',
        phoneVerified: false,
        name: '',
        consents: { ...emptyConsents },
      });
    }, 450);
  }

  function finishSocialSignUp() {
    if (!pendingSocial) return;
    if (!pendingSocial.phoneVerified) {
      setError('휴대폰 문자 인증을 먼저 완료해 주세요.');
      return;
    }
    const trimmedName = pendingSocial.name.trim();
    if (trimmedName.length < 2) {
      setError('이름은 2자 이상 입력해 주세요.');
      return;
    }
    const requiredOk = pendingSocial.consents.service && pendingSocial.consents.privacy && pendingSocial.consents.location;
    if (!requiredOk) {
      setError('필수 약관에 모두 동의해 주세요.');
      return;
    }

    const normalizedPhone = normalizePhone(pendingSocial.phone);
    // Account spec (API-ACC-07): 같은 번호·같은 이름의 기존 일반 계정이 있으면 연결
    const existingMember = state.registeredAccounts.find(
      (acc) => normalizePhone(acc.phone) === normalizedPhone && acc.name === trimmedName,
    );

    const profile: MemberProfile = existingMember
      ? {
          id: existingMember.id,
          loginId: existingMember.loginId,
          name: existingMember.name,
          phone: existingMember.phone,
          provider: pendingSocial.provider,
          linkedProviders: [pendingSocial.provider],
          appNotificationEnabled: existingMember.appNotificationEnabled,
          createdAt: existingMember.createdAt,
        }
      : {
          id: `${pendingSocial.provider}-${Date.now()}`,
          name: trimmedName,
          phone: normalizedPhone,
          provider: pendingSocial.provider,
          linkedProviders: [pendingSocial.provider],
          appNotificationEnabled: true,
          createdAt: Date.now(),
        };

    completeLogin(profile, rememberMe, pendingSocial.provider);
  }

  if (pendingSocial) {
    const meta = socialMeta[pendingSocial.provider];
    const requiredOk = pendingSocial.consents.service && pendingSocial.consents.privacy && pendingSocial.consents.location;
    const canSubmit = pendingSocial.phoneVerified && pendingSocial.name.trim().length >= 2 && requiredOk;
    return (
      <Page
        standalone={standalone}
        title={`${meta.label} 계정으로 가입`}
        subtitle="처음 사용하는 소셜 계정이에요. 휴대폰 확인과 이름 입력, 필수 약관 동의 후 시작할 수 있어요."
      >
        <View style={authStyles.socialProfileCard}>
          <View style={[authStyles.providerBadge, { backgroundColor: meta.badgeBg }]}>
            <Copy style={[authStyles.providerBadgeText, { color: meta.badgeFg }]}>{meta.label} 인증 완료</Copy>
          </View>
          <TextLine kind="muted">같은 휴대폰 번호와 이름의 기존 계정이 있으면 자동으로 연결돼요.</TextLine>
          <PhoneVerificationBlock
            phone={pendingSocial.phone}
            onChangePhone={(phone) => setPendingSocial((prev) => prev ? { ...prev, phone, phoneVerified: false } : prev)}
            verified={pendingSocial.phoneVerified}
            onVerified={() => setPendingSocial((prev) => prev ? { ...prev, phoneVerified: true } : prev)}
            onError={setError}
          />
          <Field
            label="이름"
            placeholder="실명 또는 이름 2자 이상"
            value={pendingSocial.name}
            onChangeText={(name) => {
              setPendingSocial((prev) => prev ? { ...prev, name } : prev);
              setError('');
            }}
          />
        </View>

        <TermsConsentList
          value={pendingSocial.consents}
          onChange={(consents) => {
            setPendingSocial((prev) => prev ? { ...prev, consents } : prev);
            setError('');
          }}
        />

        {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}

        <View style={authStyles.stackGap}>
          <Button
            title="동의하고 시작하기"
            disabled={!canSubmit}
            onPress={finishSocialSignUp}
          />
          <Button
            title="다른 방법으로 로그인"
            secondary
            onPress={() => { setPendingSocial(null); setError(''); }}
          />
        </View>
      </Page>
    );
  }

  return (
    <Page
      standalone={standalone}
      title="로그인"
      subtitle="하나의 계정으로 전국 공공자전거를 이용해 보세요."
    >
      <View style={authStyles.formSection}>
        {state.logoutNotice ? (
          <View style={authStyles.demoBox}>
            <Chip tone="amber">로그아웃 안내</Chip>
            <Copy style={authStyles.demoText}>{state.logoutNotice}</Copy>
          </View>
        ) : null}

        <Field
          label="아이디"
          placeholder={apiEnabled ? '아이디 입력 (영문 소문자·숫자 5~20자)' : '아이디 입력 (체험: admin)'}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          value={loginId}
          onChangeText={(value) => { setLoginId(value); setError(''); setPhoneRequiredNotice(null); }}
        />
        <PasswordField
          label="비밀번호"
          placeholder="비밀번호 입력"
          value={password}
          returnKeyType="go"
          onChangeText={(value) => { setPassword(value); setError(''); setPhoneRequiredNotice(null); }}
          onSubmitEditing={() => { void submitCredentials(); }}
        />

        <View style={authStyles.optionRow}>
          <View style={authStyles.rememberRow}>
            <Switch
              accessibilityLabel="자동 로그인"
              value={rememberMe}
              onValueChange={setRememberMe}
              trackColor={{ false: color.line, true: color.accent }}
            />
            <Copy style={authStyles.rememberLabel}>자동 로그인</Copy>
          </View>
          <View style={authStyles.helpLinks}>
            <TouchableOpacity activeOpacity={0.7} accessibilityRole="button" onPress={() => open('find-id')} style={authStyles.textLinkButton}>
              <Copy style={authStyles.textLinkMuted}>아이디 찾기</Copy>
            </TouchableOpacity>
            <Copy style={authStyles.linkDot}>·</Copy>
            <TouchableOpacity activeOpacity={0.7} accessibilityRole="button" onPress={() => open('reset-password')} style={authStyles.textLinkButton}>
              <Copy style={authStyles.textLinkMuted}>비밀번호 재설정</Copy>
            </TouchableOpacity>
          </View>
        </View>

        {phoneRequiredNotice ? (
          <View style={authStyles.demoBox} accessibilityLiveRegion="polite">
            <Chip tone="amber">전화번호 재등록 필요</Chip>
            <Copy style={authStyles.demoText}>{phoneRequiredNotice}</Copy>
          </View>
        ) : null}

        {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}

        <Button
          title={submitting ? '로그인 중...' : '로그인'}
          disabled={submitting || socialBusy !== null}
          onPress={() => { void submitCredentials(); }}
        />
      </View>

      <View style={authStyles.dividerRow}>
        <View style={authStyles.dividerLine} />
        <Copy style={authStyles.dividerText}>또는 간편 로그인</Copy>
        <View style={authStyles.dividerLine} />
      </View>

      <View style={authStyles.socialGroup}>
        <SocialButton
          provider="kakao"
          busy={socialBusy === 'kakao'}
          disabled={socialBusy !== null && socialBusy !== 'kakao'}
          onPress={() => startSocialLogin('kakao')}
        />
        <SocialButton
          provider="naver"
          busy={socialBusy === 'naver'}
          disabled={socialBusy !== null && socialBusy !== 'naver'}
          onPress={() => startSocialLogin('naver')}
        />
      </View>

      <View style={authStyles.signupBanner}>
        <View style={authStyles.signupCopy}>
          <Copy style={authStyles.signupTitle}>아직 모두타 계정이 없으신가요?</Copy>
          <Copy style={authStyles.signupSub}>휴대폰 문자 확인으로 간편하게 가입할 수 있어요.</Copy>
        </View>
        <Button
          title="회원가입"
          secondary
          disabled={socialBusy !== null}
          onPress={() => {
            if (onSignUp) onSignUp();
            else open('signup');
          }}
        />
      </View>

      <View style={authStyles.signupBanner}>
        <View style={authStyles.signupCopy}>
          <Copy style={authStyles.signupTitle}>기존 지역 서비스에서 오셨나요?</Copy>
          <Copy style={authStyles.signupSub}>따릉이·타슈 등에서 이관된 회원은 첫 로그인으로 계정을 전환해 주세요.</Copy>
        </View>
        <Button
          title="이관 회원 첫 로그인"
          secondary
          disabled={socialBusy !== null}
          onPress={() => open('first-login')}
        />
      </View>

      {!apiEnabled ? (
        <View style={authStyles.demoBox}>
          <View style={authStyles.demoHeader}>
            <Chip tone="plain">체험 계정 안내</Chip>
            <TouchableOpacity
              activeOpacity={0.7}
              accessibilityRole="button"
              onPress={() => {
                setLoginId('admin');
                setPassword('admin');
                setError('');
              }}
              style={authStyles.demoFillButton}
            >
              <Copy style={authStyles.demoFillText}>자동 입력</Copy>
            </TouchableOpacity>
          </View>
          <Copy style={authStyles.demoText}>아이디 admin · 비밀번호 admin으로 대여·결제·신고를 바로 체험할 수 있어요.</Copy>
        </View>
      ) : null}
    </Page>
  );
}

const signUpSteps = [
  { step: 1, label: '휴대폰 인증' },
  { step: 2, label: '아이디·정보' },
  { step: 3, label: '약관 동의' },
] as const;

export function SignUp({ onComplete }: { onComplete?: () => void }) {
  const { state, change } = useCitizen();
  const apiEnabled = isApiConfigured();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Phone availability + SMS verification (F-ACC-01 · API-ACC-01~03)
  const [phone, setPhone] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [signupProof, setSignupProof] = useState<string | null>(null);
  const [flowId, setFlowId] = useState<string | null>(null);

  // Step 2: loginId + Name + BirthDate + Password
  const [loginId, setLoginId] = useState('');
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');

  // Step 3: Required consents (API-POL-04 in API mode, static 3 terms in demo mode)
  const [consents, setConsents] = useState<ConsentMap>({ ...emptyConsents });
  const [policyConsent, setPolicyConsent] = useState<ConsentSubmission | null>(null);
  const [consentReloadKey, setConsentReloadKey] = useState(0);
  const [signupPending, setSignupPending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdProfile, setCreatedProfile] = useState<MemberProfile | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);

  const normalizedLoginId = loginId.trim().toLowerCase();
  const loginIdValid = apiEnabled ? isCitizenLoginIdValid(loginId) : isLoginIdValid(loginId);
  const nameValid = isCitizenNameValid(name);
  const birthDateValid = !apiEnabled || isBirthDateValid(birthDate);
  const pwRules = checkCitizenPasswordRules(password, { loginId, phone });
  const hasMinLength = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const passwordValid = apiEnabled ? pwRules.isValid : (hasMinLength && hasLetter && hasNumber);
  const passwordsMatch = password.length > 0 && password === passwordConfirm;
  const requiredConsentsOk = apiEnabled
    ? Boolean(policyConsent)
    : (consents.service && consents.privacy && consents.location);

  function resetToPhoneStep(message?: string) {
    setPhoneVerified(false);
    setSignupProof(null);
    setFlowId(null);
    setPolicyConsent(null);
    setSignupPending(false);
    setStep(1);
    if (message) setError(message);
  }

  function goToStep2() {
    if (!phoneVerified || (apiEnabled && (!signupProof || !flowId))) {
      setError('휴대폰 문자 인증을 먼저 완료해 주세요.');
      return;
    }
    setError('');
    setStep(2);
  }

  function goToStep3() {
    setError('');
    if (!loginIdValid) {
      setError(
        apiEnabled
          ? '아이디는 영문 소문자로 시작하는 영문 소문자·숫자 5~20자(밑줄 불가)로 입력해 주세요.'
          : '아이디는 영문 소문자·숫자·밑줄(_)로 4~20자 입력해 주세요.',
      );
      return;
    }
    if (!apiEnabled) {
      const duplicatedId = normalizedLoginId === 'admin'
        || state.registeredAccounts.some((acc) => acc.loginId.toLowerCase() === normalizedLoginId);
      if (duplicatedId) {
        setError('이미 사용 중인 아이디예요. 다른 아이디를 입력해 주세요.');
        return;
      }
    }
    if (!nameValid) {
      setError('이름은 2~30자로 입력해 주세요.');
      return;
    }
    if (apiEnabled && !birthDateValid) {
      setError('생년월일을 YYYY-MM-DD 형식으로 올바르게 입력해 주세요.');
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
    setStep(3);
  }

  async function submitSignUp() {
    setError('');
    if (!requiredConsentsOk) {
      setError('필수 약관에 모두 동의해 주세요.');
      return;
    }

    if (apiEnabled) {
      if (!signupProof || !policyConsent) {
        resetToPhoneStep('가입 인증 정보가 만료됐어요. 휴대폰 인증부터 다시 진행해 주세요.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await submitPhoneSignup({
          signupProof,
          phone,
          loginId: normalizedLoginId,
          password,
          name: name.trim(),
          birthDate: birthDate.trim(),
          consent: policyConsent,
        });

        if (res.result === 'PENDING') {
          setSignupPending(true);
          return;
        }

        if (res.result === 'FIRST_LOGIN_REQUIRED') {
          if (res.firstLoginProof && res.flowId && res.nextStep) {
            setFirstLoginHandoff({
              firstLoginProof: res.firstLoginProof,
              firstLoginProofExpiresAt: res.firstLoginProofExpiresAt ?? null,
              flowId: res.flowId,
              nextStep: res.nextStep,
              phone: normalizePhone(phone),
              name: name.trim(),
            });
            router.replace({ pathname: '/citizen/[screen]', params: { screen: 'first-login' } });
            return;
          }
          resetToPhoneStep('기존 지자체 이관 대상 계정이에요. 이관 회원 첫 로그인에서 진행해 주세요.');
          return;
        }

        setSignupPending(false);
        setRecoveryCode(res.recoveryCode);
        setCreatedProfile({
          id: res.userId ?? `member-${Date.now()}`,
          loginId: normalizedLoginId,
          name: name.trim(),
          phone: normalizePhone(phone),
          provider: 'phone',
          linkedProviders: [],
          appNotificationEnabled: true,
          createdAt: Date.now(),
        });
        setStep(4);
      } catch (err) {
        if (isApiError(err)) {
          if (err.isTimeout || err.isNetworkError || err.status === 504) {
            // Per F-ACC-01: when response is lost, keep inputs locked and re-submit with the same proof/consent.
            setSignupPending(true);
            setError('가입 응답을 확인하지 못했어요. 입력값을 유지한 채 아래 버튼으로 가입 결과를 다시 확인해 주세요.');
            return;
          }
          if (err.code === 'ACC_LOGIN_ID_TAKEN') {
            setSignupPending(false);
            setStep(2);
            setError(getUserErrorMessage(err));
            return;
          }
          if (err.code === 'ACC_SIGNUP_PROOF_INVALID' || err.code === 'ACC_PHONE_UNAVAILABLE') {
            resetToPhoneStep(getUserErrorMessage(err));
            return;
          }
          if (err.code === 'ACC_CONSENT_REJECTED') {
            setConsentReloadKey((prev) => prev + 1);
            resetToPhoneStep(getUserErrorMessage(err));
            return;
          }
        }
        setError(getUserErrorMessage(err, '회원가입을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const now = Date.now();
    const id = `member-${now}`;
    const trimmedName = name.trim();
    const formattedPhone = normalizePhone(phone);
    const profile: MemberProfile = {
      id,
      loginId: normalizedLoginId,
      name: trimmedName,
      phone: formattedPhone,
      provider: 'phone',
      linkedProviders: [],
      appNotificationEnabled: true,
      createdAt: now,
    };
    change((value) => signUpMember(
      value,
      {
        id,
        loginId: normalizedLoginId,
        phone: formattedPhone,
        password,
        name: trimmedName,
        appNotificationEnabled: true,
        createdAt: now,
      },
      profile,
      true,
    ));
    setCreatedProfile(profile);
    setStep(4);
  }

  if (step === 4 && createdProfile) {
    return (
      <Page
        title="회원가입 완료"
        subtitle={
          apiEnabled
            ? '가입이 완료됐어요. 설정한 아이디와 비밀번호로 로그인해 주세요.'
            : '모두타에 오신 것을 환영해요.'
        }
        footer={
          <Button
            title={apiEnabled ? '로그인하러 가기' : '모두타 시작하기'}
            onPress={() => {
              if (apiEnabled) {
                router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } });
                return;
              }
              onComplete?.();
            }}
          />
        }
      >
        <View style={signUpStyles.welcomeCard}>
          <View style={signUpStyles.welcomeBadge}>
            <Icon name="check" size={24} tint={color.white} />
          </View>
          <TextLine kind="heading">{createdProfile.name}님, 가입이 완료됐어요!</TextLine>
          <TextLine kind="muted">이제 전국 공공자전거 대여소 탐색부터 이용권 구매, QR 대여까지 한 번에 이용할 수 있어요.</TextLine>
        </View>
        {recoveryCode ? (
          <View style={authStyles.demoBox}>
            <Chip tone="amber">1회성 복구 코드 · 지금만 표시됨</Chip>
            <Copy selectable style={authStyles.recoveryCodeText}>{recoveryCode}</Copy>
            <Copy style={authStyles.demoText}>
              휴대폰 번호 변경이나 계정 복구 시 필요한 코드예요. 이 화면을 벗어나면 다시 볼 수 없으니 안전한 곳에 보관해 주세요.
            </Copy>
          </View>
        ) : apiEnabled ? (
          <View style={authStyles.demoBox}>
            <Chip tone="plain">복구 코드 안내</Chip>
            <Copy style={authStyles.demoText}>
              복구 코드는 최초 가입 응답에서만 표시돼요. 코드를 확인하지 못했다면 로그인한 뒤 계정 설정에서 복구 코드를 재발급해 주세요.
            </Copy>
          </View>
        ) : null}
        <View style={signUpStyles.summaryCard}>
          <InfoRow label="이름" value={createdProfile.name} />
          <InfoRow label="아이디" value={createdProfile.loginId ?? '-'} />
          <InfoRow label="휴대폰 번호" value={createdProfile.phone} />
          <InfoRow label="가입 방식" value="일반 회원" />
        </View>
      </Page>
    );
  }

  return (
    <Page
      title="회원가입"
      subtitle={
        step === 1
          ? '본인 확인을 위해 휴대폰 번호를 인증해 주세요.'
          : step === 2
            ? '로그인에 사용할 아이디와 비밀번호, 이름·생년월일을 입력해 주세요.'
            : '서비스 이용을 위해 필수 약관에 동의해 주세요.'
      }
      footer={
        step === 1 ? (
          <Button title="다음" disabled={!phoneVerified} onPress={goToStep2} />
        ) : step === 2 ? (
          <View style={signUpStyles.footerRow}>
            <View style={signUpStyles.footerHalf}>
              <Button title="이전" secondary onPress={() => { setError(''); setStep(1); }} />
            </View>
            <View style={signUpStyles.footerHalf}>
              <Button
                title="다음"
                disabled={!loginIdValid || !nameValid || !birthDateValid || !passwordValid || !passwordsMatch}
                onPress={goToStep3}
              />
            </View>
          </View>
        ) : (
          <View style={signUpStyles.footerRow}>
            <View style={signUpStyles.footerHalf}>
              <Button
                title={signupPending ? '처음부터 다시' : '이전'}
                secondary
                disabled={submitting}
                onPress={() => {
                  setError('');
                  if (signupPending) {
                    resetToPhoneStep();
                    return;
                  }
                  setStep(2);
                }}
              />
            </View>
            <View style={signUpStyles.footerHalf}>
              <Button
                title={submitting ? '처리 중...' : signupPending ? '가입 결과 다시 확인' : '가입 완료'}
                disabled={submitting || !requiredConsentsOk}
                onPress={() => { void submitSignUp(); }}
              />
            </View>
          </View>
        )
      }
    >
      <View style={signUpStyles.stepper} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 3, now: step }}>
        {signUpSteps.map((item) => {
          const active = step === item.step;
          const done = step > item.step;
          return (
            <View key={item.step} style={signUpStyles.stepItem}>
              <View style={[signUpStyles.stepBar, (active || done) && signUpStyles.stepBarActive]} />
              <Copy style={[signUpStyles.stepLabel, (active || done) && signUpStyles.stepLabelActive]}>
                {item.step}. {item.label}
              </Copy>
            </View>
          );
        })}
      </View>

      {step === 1 ? (
        apiEnabled ? (
          <MoSmsVerificationBlock
            phone={phone}
            onChangePhone={(next) => {
              setPhone(next);
              setPhoneVerified(false);
              setSignupProof(null);
              setFlowId(null);
            }}
            verified={phoneVerified}
            onStartChallenge={async (formatted) => {
              await checkPhoneSignupAvailability(formatted);
              return startPhoneSignupChallenge(formatted);
            }}
            onCheckChallenge={async (challenge, formatted) => {
              const res = await verifyPhoneSignupChallenge({
                phone: formatted,
                verificationId: challenge.verificationId,
              });
              if (res.result === 'VERIFIED' && res.signupProof && res.flowId) {
                setSignupProof(res.signupProof);
                setFlowId(res.flowId);
                setPhoneVerified(true);
              }
              return { status: res.result };
            }}
            onError={setError}
          />
        ) : (
          <PhoneVerificationBlock
            phone={phone}
            onChangePhone={(next) => { setPhone(next); setPhoneVerified(false); }}
            verified={phoneVerified}
            onVerified={() => setPhoneVerified(true)}
            checkDuplicate={(formatted) => {
              const exists = state.registeredAccounts.some((acc) => normalizePhone(acc.phone) === formatted);
              return exists ? '이미 가입된 휴대폰 번호예요. 로그인하거나 아이디 찾기를 이용해 주세요.' : null;
            }}
            onError={setError}
          />
        )
      ) : null}

      {step === 2 ? (
        <View style={authStyles.formSection}>
          <Field
            label="아이디"
            placeholder={apiEnabled ? '영문 소문자 시작 · 영소문자/숫자 5~20자' : '영문 소문자·숫자 4~20자'}
            autoCapitalize="none"
            autoCorrect={false}
            value={loginId}
            onChangeText={(value) => { setLoginId(value); setError(''); }}
          />
          <Field
            label="이름"
            placeholder="2~30자 입력"
            autoCorrect={false}
            value={name}
            onChangeText={(value) => { setName(value); setError(''); }}
          />
          {apiEnabled ? (
            <Field
              label="생년월일"
              placeholder="YYYY-MM-DD (예: 1995-04-12)"
              keyboardType="number-pad"
              maxLength={10}
              value={birthDate}
              onChangeText={(value) => { setBirthDate(formatBirthDateInput(value)); setError(''); }}
            />
          ) : null}
          <PasswordField
            label="비밀번호"
            placeholder={apiEnabled ? '영문 대·소문자·숫자·특수문자 포함 8~64자' : '영문·숫자 포함 8자 이상'}
            value={password}
            returnKeyType="next"
            onChangeText={(value) => { setPassword(value); setError(''); }}
          />
          {apiEnabled ? (
            <View style={signUpStyles.rulesRow}>
              <RuleBadge label="8~64자" ok={pwRules.hasLength} />
              <RuleBadge label="대문자" ok={pwRules.hasUpper} />
              <RuleBadge label="소문자" ok={pwRules.hasLower} />
              <RuleBadge label="숫자" ok={pwRules.hasNumber} />
              <RuleBadge label="특수문자" ok={pwRules.hasSpecial} />
              <RuleBadge label="공백·한글 제외" ok={pwRules.noWhitespaceOrKorean} />
            </View>
          ) : (
            <View style={signUpStyles.rulesRow}>
              <RuleBadge label="8자 이상" ok={hasMinLength} />
              <RuleBadge label="영문 포함" ok={hasLetter} />
              <RuleBadge label="숫자 포함" ok={hasNumber} />
            </View>
          )}
          <PasswordField
            label="비밀번호 확인"
            placeholder="비밀번호를 한 번 더 입력"
            value={passwordConfirm}
            returnKeyType="done"
            onChangeText={(value) => { setPasswordConfirm(value); setError(''); }}
            onSubmitEditing={goToStep3}
          />
          {passwordConfirm.length > 0 ? (
            <Copy style={passwordsMatch ? signUpStyles.matchOk : signUpStyles.matchFail}>
              {passwordsMatch ? '비밀번호가 일치해요.' : '비밀번호가 아직 일치하지 않아요.'}
            </Copy>
          ) : null}
        </View>
      ) : null}

      {step === 3 ? (
        apiEnabled && flowId ? (
          <View style={authStyles.formSection}>
            {signupPending ? (
              <View style={authStyles.demoBox}>
                <Chip tone="amber">가입 동의 확인 중</Chip>
                <Copy style={authStyles.demoText}>
                  약관 동의 기록을 확인하고 있어요. 기존 제출과 동일한 내용으로 아래 &apos;가입 결과 다시 확인&apos; 버튼을 눌러 주세요.
                </Copy>
              </View>
            ) : (
              <PolicyConsentList
                key={`${flowId}:${consentReloadKey}`}
                flowType="PHONE"
                flowId={flowId}
                onSubmissionChange={setPolicyConsent}
              />
            )}
          </View>
        ) : (
          <TermsConsentList
            value={consents}
            onChange={(next) => { setConsents(next); setError(''); }}
          />
        )
      ) : null}

      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
    </Page>
  );
}

// F-ACC-36: 시민 아이디 찾기 (API-ACC-89 · API-ACC-81 · API-ACC-90)
export function FindLoginId() {
  const { state } = useCitizen();
  const apiEnabled = isApiConfigured();
  const [phone, setPhone] = useState('');
  const [verified, setVerified] = useState(false);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [challengeKey, setChallengeKey] = useState(0);
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [foundId, setFoundId] = useState<string | null>(null);
  const [firstLoginNeeded, setFirstLoginNeeded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const nameValid = isCitizenNameValid(name);
  const birthDateValid = !apiEnabled || isBirthDateValid(birthDate);

  async function lookup() {
    setError('');
    if (!verified || (apiEnabled && !verificationId)) {
      setError('휴대폰 문자 인증을 먼저 완료해 주세요.');
      return;
    }
    if (!nameValid) {
      setError('가입한 이름(2~30자)을 입력해 주세요.');
      return;
    }
    if (apiEnabled && !birthDateValid) {
      setError('생년월일을 YYYY-MM-DD 형식으로 올바르게 입력해 주세요.');
      return;
    }

    if (apiEnabled && verificationId) {
      setSubmitting(true);
      try {
        const res = await lookupCitizenLoginId({
          phone,
          verificationId,
          name: name.trim(),
          birthDate: birthDate.trim(),
        });
        if (res.result === 'FIRST_LOGIN_REQUIRED') {
          setFirstLoginNeeded(true);
          return;
        }
        if (res.loginId) {
          setFoundId(res.loginId);
          return;
        }
        setError('일치하는 계정이 없습니다.');
      } catch (err) {
        if (isApiError(err) && err.code === 'ACC_CODE_NOT_VERIFIED') {
          setVerified(false);
          setVerificationId(null);
          setChallengeKey((prev) => prev + 1);
          setError('일치하는 계정이 없습니다.');
          return;
        }
        setError(getUserErrorMessage(err, '아이디를 확인하지 못했어요.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const formatted = normalizePhone(phone);
    if (formatted === demoProfile.phone && name.trim() === demoProfile.name) {
      setFoundId('admin');
      return;
    }
    const matched = state.registeredAccounts.find(
      (acc) => normalizePhone(acc.phone) === formatted && acc.name === name.trim(),
    );
    if (!matched) {
      setError('입력한 정보와 일치하는 아이디를 찾지 못했어요.');
      return;
    }
    setFoundId(matched.loginId);
  }

  if (firstLoginNeeded) {
    return (
      <Page
        title="이관 회원 첫 로그인이 필요해요"
        subtitle="기존 지역 서비스에서 이관된 계정이에요. 첫 로그인을 완료하면 아이디를 설정할 수 있어요."
      >
        <Button
          title="이관 회원 첫 로그인으로 이동"
          onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'first-login' } })}
        />
      </Page>
    );
  }

  if (foundId) {
    return (
      <Page title="아이디 찾기 결과" subtitle="입력한 본인 정보와 일치하는 아이디예요.">
        <View style={signUpStyles.summaryCard}>
          <Chip>아이디 확인</Chip>
          <InfoRow label="아이디" value={foundId} />
        </View>
        <Button title="로그인하러 가기" onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } })} />
        <Button title="비밀번호 재설정" secondary onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'reset-password' } })} />
      </Page>
    );
  }

  return (
    <Page
      title="아이디 찾기"
      subtitle={
        apiEnabled
          ? '가입 시 등록한 휴대폰 번호, 이름, 생년월일로 아이디를 확인할 수 있어요.'
          : '가입 시 등록한 휴대폰 번호와 이름으로 아이디를 확인할 수 있어요.'
      }
    >
      {apiEnabled ? (
        <MoSmsVerificationBlock
          key={`find-id-${challengeKey}`}
          phone={phone}
          onChangePhone={(next) => { setPhone(next); setVerified(false); setVerificationId(null); }}
          verified={verified}
          showVerifiedTimer
          onResetVerification={() => {
            setVerified(false);
            setVerificationId(null);
            setChallengeKey((prev) => prev + 1);
            setError('');
          }}
          onStartChallenge={startFindLoginIdChallenge}
          onCheckChallenge={async (challenge: PhoneChallengeResponse) => {
            const res = await checkPhoneVerification({ verificationId: challenge.verificationId });
            if (res.result === 'VERIFIED') {
              setVerificationId(challenge.verificationId);
              setVerified(true);
            }
            return { status: res.result };
          }}
          onError={setError}
        />
      ) : (
        <PhoneVerificationBlock
          phone={phone}
          onChangePhone={(next) => { setPhone(next); setVerified(false); }}
          verified={verified}
          onVerified={() => setVerified(true)}
          onError={setError}
        />
      )}
      <Field label="이름" placeholder="가입한 이름 입력" value={name} onChangeText={(v) => { setName(v); setError(''); }} />
      {apiEnabled ? (
        <Field
          label="생년월일"
          placeholder="YYYY-MM-DD (예: 1995-04-12)"
          keyboardType="number-pad"
          maxLength={10}
          value={birthDate}
          onChangeText={(v) => { setBirthDate(formatBirthDateInput(v)); setError(''); }}
        />
      ) : null}
      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
      <Button
        title={submitting ? '확인 중...' : '아이디 확인'}
        disabled={submitting || !verified || !nameValid || !birthDateValid}
        onPress={() => { void lookup(); }}
      />
    </Page>
  );
}

// F-ACC-06: 시민 비밀번호 재설정 (API-ACC-13 · API-ACC-81 · API-ACC-14)
export function ResetPassword() {
  const { state, change } = useCitizen();
  const apiEnabled = isApiConfigured();
  const [phone, setPhone] = useState('');
  const [verified, setVerified] = useState(false);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [resetChallengeKey, setResetChallengeKey] = useState(0);
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const nameValid = isCitizenNameValid(name);
  const birthDateValid = !apiEnabled || isBirthDateValid(birthDate);
  const pwRules = checkCitizenPasswordRules(newPassword, { phone });
  const validPw = apiEnabled
    ? pwRules.isValid
    : (newPassword.length >= 8 && /[A-Za-z]/.test(newPassword) && /\d/.test(newPassword));
  const matchPw = newPassword.length > 0 && newPassword === confirmPassword;

  async function submit() {
    setError('');
    if (!verified || (apiEnabled && !verificationId)) {
      setError('휴대폰 문자 인증을 먼저 완료해 주세요.');
      return;
    }
    if (!nameValid) {
      setError('가입한 이름(2~30자)을 입력해 주세요.');
      return;
    }
    if (apiEnabled && !birthDateValid) {
      setError('생년월일을 YYYY-MM-DD 형식으로 올바르게 입력해 주세요.');
      return;
    }
    if (!validPw) {
      setError(
        apiEnabled
          ? '새 비밀번호는 영문 대·소문자, 숫자, 특수문자를 포함한 8~64자(공백·한글 불가)여야 해요.'
          : '새 비밀번호는 영문·숫자 포함 8자 이상이어야 해요.',
      );
      return;
    }
    if (!matchPw) {
      setError('비밀번호 확인이 일치하지 않아요.');
      return;
    }

    if (apiEnabled && verificationId) {
      setSubmitting(true);
      try {
        await submitPasswordReset({
          phone,
          verificationId,
          name: name.trim(),
          birthDate: birthDate.trim(),
          newPassword,
        });
        setDone(true);
      } catch (err) {
        if (isApiError(err)) {
          // Per API-ACC-14: ACC_PASSWORD_SAME does NOT consume verificationId.
          if (err.code === 'ACC_CODE_NOT_VERIFIED' || err.code === 'ACC_RESET_FAILED') {
            setVerified(false);
            setVerificationId(null);
            setResetChallengeKey((prev) => prev + 1);
          }
        }
        setError(getUserErrorMessage(err, '비밀번호를 재설정하지 못했어요.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const formatted = normalizePhone(phone);
    const exists = state.registeredAccounts.some(
      (acc) => normalizePhone(acc.phone) === formatted && acc.name === name.trim(),
    );
    if (exists) {
      change((value) => resetAccountPassword(value, formatted, name.trim(), newPassword));
    }
    setDone(true);
  }

  if (done) {
    return (
      <Page
        title="비밀번호 재설정 완료"
        subtitle={
          apiEnabled
            ? '새 비밀번호가 적용됐어요. 기존 로그인 세션은 모두 종료됐으니 다시 로그인해 주세요.'
            : '입력한 정보가 일치하면 새 비밀번호가 적용돼요.'
        }
      >
        <Button title="로그인하러 가기" onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'login' } })} />
      </Page>
    );
  }

  return (
    <Page
      title="비밀번호 재설정"
      subtitle={
        apiEnabled
          ? '휴대폰 문자 확인과 이름·생년월일 확인 후 새 비밀번호를 설정할 수 있어요.'
          : '휴대폰 문자 확인과 이름 확인 후 새 비밀번호를 설정할 수 있어요.'
      }
    >
      {apiEnabled ? (
        <MoSmsVerificationBlock
          key={`reset-pw-${resetChallengeKey}`}
          phone={phone}
          onChangePhone={(next) => { setPhone(next); setVerified(false); setVerificationId(null); }}
          verified={verified}
          showVerifiedTimer
          onResetVerification={() => {
            setVerified(false);
            setVerificationId(null);
            setResetChallengeKey((prev) => prev + 1);
            setError('');
          }}
          onStartChallenge={startPasswordResetChallenge}
          onCheckChallenge={async (challenge: PhoneChallengeResponse) => {
            const res = await checkPhoneVerification({ verificationId: challenge.verificationId });
            if (res.result === 'VERIFIED') {
              setVerificationId(challenge.verificationId);
              setVerified(true);
            }
            return { status: res.result };
          }}
          onError={setError}
        />
      ) : (
        <PhoneVerificationBlock
          phone={phone}
          onChangePhone={(next) => { setPhone(next); setVerified(false); }}
          verified={verified}
          onVerified={() => setVerified(true)}
          onError={setError}
        />
      )}
      <Field label="이름" placeholder="가입한 이름 입력" value={name} onChangeText={(v) => { setName(v); setError(''); }} />
      {apiEnabled ? (
        <Field
          label="생년월일"
          placeholder="YYYY-MM-DD (예: 1995-04-12)"
          keyboardType="number-pad"
          maxLength={10}
          value={birthDate}
          onChangeText={(v) => { setBirthDate(formatBirthDateInput(v)); setError(''); }}
        />
      ) : null}
      <PasswordField
        label="새 비밀번호"
        placeholder={apiEnabled ? '영문 대·소문자·숫자·특수문자 포함 8~64자' : '영문·숫자 포함 8자 이상'}
        value={newPassword}
        onChangeText={(v) => { setNewPassword(v); setError(''); }}
      />
      {apiEnabled ? (
        <View style={signUpStyles.rulesRow}>
          <RuleBadge label="8~64자" ok={pwRules.hasLength} />
          <RuleBadge label="대문자" ok={pwRules.hasUpper} />
          <RuleBadge label="소문자" ok={pwRules.hasLower} />
          <RuleBadge label="숫자" ok={pwRules.hasNumber} />
          <RuleBadge label="특수문자" ok={pwRules.hasSpecial} />
          <RuleBadge label="공백·한글 제외" ok={pwRules.noWhitespaceOrKorean} />
        </View>
      ) : null}
      <PasswordField label="새 비밀번호 확인" placeholder="새 비밀번호 한 번 더 입력" value={confirmPassword} onChangeText={(v) => { setConfirmPassword(v); setError(''); }} />
      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
      <Button
        title={submitting ? '재설정 중...' : '비밀번호 재설정'}
        disabled={submitting || !verified || !nameValid || !birthDateValid || !validPw || !matchPw}
        onPress={() => { void submit(); }}
      />
    </Page>
  );
}

// F-ACC-07: 로그인 상태에서 비밀번호 변경 (API-ACC-20)
export function ChangePassword() {
  const { state, change } = useCitizen();
  const [currentPw, setCurrentPw] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const pwRules = checkCitizenPasswordRules(nextPw, {
    loginId: state.profile?.loginId,
    phone: state.profile?.phone,
  });
  const validPw = state.authMode === 'api'
    ? pwRules.isValid
    : nextPw.length >= 8 && /[A-Za-z]/.test(nextPw) && /\d/.test(nextPw);
  const matchPw = nextPw.length > 0 && nextPw === confirmPw;

  async function submit() {
    setError('');
    if (!currentPw) {
      setError('현재 비밀번호를 입력해 주세요.');
      return;
    }
    if (!validPw) {
      setError(
        state.authMode === 'api'
          ? '새 비밀번호는 영문 대·소문자, 숫자, 특수문자를 포함한 8~64자(공백·한글 불가, 아이디·전화번호와 다름)여야 해요.'
          : '새 비밀번호는 영문·숫자 포함 8자 이상이어야 해요.',
      );
      return;
    }
    if (!matchPw) {
      setError('새 비밀번호 확인이 일치하지 않아요.');
      return;
    }

    if (state.authMode === 'api') {
      setSubmitting(true);
      try {
        const outcome = await performCitizenApiPasswordChange(currentPw, nextPw);
        if (outcome.result === 'CHANGED_LOGIN_REQUIRED') {
          change((value) =>
            signOutMember(value, '비밀번호가 변경됐어요. 새 비밀번호로 다시 로그인해 주세요.'),
          );
          return;
        }
        setDone(true);
      } catch (err) {
        if (isApiError(err)) {
          if (err.code === 'ACC_CREDENTIAL_CHANGED') {
            await clearAuthSession();
            change((value) => signOutMember(value, getUserErrorMessage(err)));
            return;
          }
          if (err.isTimeout || err.isNetworkError || err.status === 504) {
            setError('비밀번호가 이미 변경됐을 수 있어요. 새 비밀번호로 로그인되는지 확인해 주세요.');
            return;
          }
        }
        setError(getUserErrorMessage(err, '비밀번호를 변경하지 못했어요.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const acc = state.registeredAccounts.find((item) => item.id === state.profile?.id);
    if (!acc) {
      setError('일반 회원 계정에서만 비밀번호를 변경할 수 있어요.');
      return;
    }
    if (acc.password !== currentPw) {
      setError('현재 비밀번호가 일치하지 않아요.');
      return;
    }
    change((value) => changeCurrentPassword(value, nextPw));
    setDone(true);
  }

  if (done) {
    return (
      <Page
        title="비밀번호가 변경됐어요"
        subtitle="다음 로그인부터 새 비밀번호로 로그인해 주세요."
      >
        <Button
          title="계정 설정으로 돌아가기"
          onPress={() => router.back()}
        />
      </Page>
    );
  }

  return (
    <Page title="비밀번호 변경" subtitle="현재 비밀번호를 확인한 뒤 새 비밀번호로 변경할 수 있어요.">
      <PasswordField label="현재 비밀번호" placeholder="현재 비밀번호 입력" value={currentPw} onChangeText={(v) => { setCurrentPw(v); setError(''); }} />
      <PasswordField
        label="새 비밀번호"
        placeholder={state.authMode === 'api' ? '영문 대·소문자·숫자·특수문자 포함 8~64자' : '영문·숫자 포함 8자 이상'}
        value={nextPw}
        onChangeText={(v) => { setNextPw(v); setError(''); }}
      />
      {state.authMode === 'api' ? (
        <View style={signUpStyles.rulesRow}>
          <RuleBadge label="8~64자" ok={pwRules.hasLength} />
          <RuleBadge label="대문자" ok={pwRules.hasUpper} />
          <RuleBadge label="소문자" ok={pwRules.hasLower} />
          <RuleBadge label="숫자" ok={pwRules.hasNumber} />
          <RuleBadge label="특수문자" ok={pwRules.hasSpecial} />
          <RuleBadge label="공백·한글 제외" ok={pwRules.noWhitespaceOrKorean} />
        </View>
      ) : null}
      <PasswordField label="새 비밀번호 확인" placeholder="새 비밀번호 한 번 더 입력" value={confirmPw} onChangeText={(v) => { setConfirmPw(v); setError(''); }} />
      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
      <Button
        title={submitting ? '변경 중...' : '비밀번호 변경'}
        disabled={submitting || !currentPw || !validPw || !matchPw}
        onPress={() => { void submit(); }}
      />
    </Page>
  );
}

function RuleBadge({ label, ok }: { label: string; ok: boolean }) {
  return (
    <View style={[signUpStyles.ruleChip, ok && signUpStyles.ruleChipOk]}>
      <Copy style={[signUpStyles.ruleText, ok && signUpStyles.ruleTextOk]}>
        {ok ? '✓ ' : '· '}{label}
      </Copy>
    </View>
  );
}

const socialStyles = StyleSheet.create({
  button: {
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  disabled: { opacity: 0.48 },
  label: { ...type.action, textAlign: 'center', flexShrink: 1 },
  symbolSlot: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  kakaoBubble: { width: 17, height: 14, borderRadius: 8, backgroundColor: '#191919' },
  kakaoTail: {
    position: 'absolute',
    bottom: 1,
    left: 3,
    width: 6,
    height: 6,
    backgroundColor: '#191919',
    transform: [{ rotate: '45deg' }],
  },
  naverGlyph: { fontFamily: font.bold, fontSize: 17, lineHeight: 20, color: '#FFFFFF' },
});

const authStyles = StyleSheet.create({
  formSection: { gap: 12 },
  fieldGroup: { gap: 6 },
  fieldLabel: { ...type.label, color: color.ink },
  passwordWrap: {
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
  passwordInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 11,
    ...type.body,
    color: color.ink,
  },
  visibilityButton: {
    minWidth: 48,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visibilityText: { ...type.label, color: color.muted, fontSize: 13 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 2,
  },
  rememberRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rememberLabel: { ...type.label, color: color.ink },
  helpLinks: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  textLinkButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  textLinkMuted: { ...type.caption, fontFamily: font.semibold, color: color.muted },
  linkDot: { ...type.caption, color: color.muted },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: color.line },
  dividerText: { ...type.caption, color: color.muted },
  socialGroup: { gap: 10 },
  socialProfileCard: {
    padding: 16,
    gap: 12,
    backgroundColor: color.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
  },
  providerBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  providerBadgeText: { ...type.label, fontSize: 12, lineHeight: 18 },
  stackGap: { gap: 10 },
  signupBanner: {
    padding: 16,
    gap: 12,
    backgroundColor: color.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
  },
  signupCopy: { gap: 3 },
  signupTitle: { ...type.action, color: color.ink },
  signupSub: { ...type.caption, color: color.muted },
  demoBox: {
    padding: 14,
    gap: 8,
    backgroundColor: color.soft,
    borderRadius: 14,
  },
  demoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  demoFillButton: {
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
  recoveryCodeText: { ...type.heading, color: color.ink, fontVariant: ['tabular-nums'], letterSpacing: 1 },
});

const termsStyles = StyleSheet.create({
  box: {
    backgroundColor: color.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
    padding: 14,
    gap: 8,
  },
  allRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
  },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  allLabel: { ...type.action, color: color.ink },
  allCaption: { ...type.caption, color: color.muted },
  divider: { height: 1, backgroundColor: color.line, marginVertical: 4 },
  itemWrap: { gap: 6 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTouch: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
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
  itemLabel: { ...type.body, fontSize: 15, lineHeight: 22, color: color.ink, flex: 1, minWidth: 0 },
  reqTag: { ...type.label, fontSize: 14, color: color.accent },
  detailToggle: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  detailToggleText: { ...type.caption, color: color.muted, textDecorationLine: 'underline' },
  summaryBox: {
    backgroundColor: color.bg,
    borderRadius: 10,
    padding: 10,
    marginLeft: 32,
  },
  summaryText: { ...type.caption, color: color.muted },
});

const signUpStyles = StyleSheet.create({
  stepper: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  stepItem: { flex: 1, gap: 6 },
  stepBar: { height: 4, borderRadius: 2, backgroundColor: color.line },
  stepBarActive: { backgroundColor: color.accent },
  stepLabel: { ...type.caption, fontSize: 12, color: color.muted },
  stepLabelActive: { ...type.label, fontSize: 12, color: color.accent },
  verifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: color.soft,
  },
  verifiedText: { ...type.label, color: color.accent },
  codeSection: { gap: 12, paddingTop: 4 },
  demoCodeCard: {
    padding: 14,
    gap: 8,
    backgroundColor: color.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.line,
  },
  demoCodeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  timerText: { ...type.label, color: color.accent, fontVariant: ['tabular-nums'] },
  timerWarn: { color: color.danger },
  demoCodeBody: { ...type.caption, color: color.muted },
  demoCodeValue: { ...type.label, color: color.ink, fontVariant: ['tabular-nums'] },
  rulesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ruleChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: color.white,
    borderWidth: 1,
    borderColor: color.line,
  },
  ruleChipOk: { backgroundColor: color.soft, borderColor: color.accent },
  ruleText: { ...type.caption, fontSize: 12, color: color.muted },
  ruleTextOk: { ...type.label, fontSize: 12, color: color.accent },
  matchOk: { ...type.caption, color: color.accent },
  matchFail: { ...type.caption, color: color.danger },
  footerRow: { flexDirection: 'row', gap: 10 },
  footerHalf: { flex: 1 },
  welcomeCard: {
    padding: 20,
    gap: 10,
    backgroundColor: color.soft,
    borderRadius: 16,
    alignItems: 'flex-start',
  },
  welcomeBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCard: {
    padding: 16,
    gap: 6,
    backgroundColor: color.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
  },
});
