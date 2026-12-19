import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, TextInput, TouchableOpacity, View } from 'react-native';
import { demoProfile, open, useCitizen, type AuthProvider, type MemberProfile } from './session';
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
  defaultName: string;
  defaultEmail: string;
}> = {
  kakao: {
    label: '카카오',
    actionLabel: '카카오로 계속하기',
    bg: '#FEE500',
    fg: '#191919',
    badgeBg: '#FFF4B8',
    badgeFg: '#5C4700',
    defaultName: '카카오 시민',
    defaultEmail: 'kakao.user@moduta.kr',
  },
  naver: {
    label: '네이버',
    actionLabel: '네이버로 계속하기',
    bg: '#03C75A',
    fg: '#FFFFFF',
    badgeBg: '#E1F7EB',
    badgeFg: '#027A37',
    defaultName: '네이버 시민',
    defaultEmail: 'naver.user@moduta.kr',
  },
};

export const providerLabels: Record<AuthProvider, string> = {
  email: '이메일 회원',
  kakao: '카카오 로그인',
  naver: '네이버 로그인',
  demo: '체험 계정',
};

type TermItem = {
  id: 'service' | 'privacy' | 'location' | 'marketing';
  required: boolean;
  title: string;
  summary: string;
};

const termsList: readonly TermItem[] = [
  {
    id: 'service',
    required: true,
    title: '서비스 이용약관 동의',
    summary: '모두타 통합 공공자전거 대여·반납, 이용권 구매, 마일리지 적립 및 미납 정산에 관한 기본 이용 규칙입니다.',
  },
  {
    id: 'privacy',
    required: true,
    title: '개인정보 수집 및 이용 동의',
    summary: '회원 식별, 이용권 발급, 대여·반납 이력 관리 및 고객 문의를 위해 이름과 이메일 정보를 수집합니다.',
  },
  {
    id: 'location',
    required: true,
    title: '위치기반서비스 이용약관 동의',
    summary: '주변 대여소 탐색, 반납 확인 실패 신고 위치 안내 등 위치 기반 기능을 제공하기 위해 사용됩니다.',
  },
  {
    id: 'marketing',
    required: false,
    title: '혜택 및 마일리지 알림 수신 동의',
    summary: '지자체별 마일리지 적립 혜택, 신규 서비스 오픈 및 이벤트 소식을 받아볼 수 있습니다.',
  },
];

type ConsentMap = Record<TermItem['id'], boolean>;

const emptyConsents: ConsentMap = {
  service: false,
  privacy: false,
  location: false,
  marketing: false,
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
  const allChecked = termsList.every((item) => value[item.id]);

  function toggleAll() {
    const next = !allChecked;
    onChange({ service: next, privacy: next, location: next, marketing: next });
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
          <Copy style={termsStyles.allLabel}>약관 전체 동의</Copy>
          <Copy style={termsStyles.allCaption}>선택 항목을 포함해 모든 약관에 동의합니다.</Copy>
        </View>
      </TouchableOpacity>

      <View style={termsStyles.divider} />

      {termsList.map((item) => {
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
                  <Copy style={item.required ? termsStyles.reqTag : termsStyles.optTag}>
                    {item.required ? '[필수] ' : '[선택] '}
                  </Copy>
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

function isEmailValid(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function generateSixDigitCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function formatTimer(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function AuthLogin({ onComplete, onSignUp }: { onComplete?: () => void; onSignUp?: () => void }) {
  const { state, change } = useCitizen();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);
  const [pendingSocial, setPendingSocial] = useState<{
    provider: SocialProvider;
    name: string;
    email: string;
    consents: ConsentMap;
  } | null>(null);
  const socialTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (socialTimer.current) clearTimeout(socialTimer.current);
  }, []);

  function completeLogin(profile: MemberProfile, keepSignedIn: boolean, registerSocial?: SocialProvider) {
    change((value) => ({
      ...value,
      member: true,
      consent: true,
      rememberMe: keepSignedIn,
      profile,
      socialAccounts: registerSocial
        ? { ...value.socialAccounts, [registerSocial]: profile }
        : value.socialAccounts,
    }));
    onComplete?.();
  }

  function submitCredentials() {
    const trimmed = identifier.trim();
    const normalized = trimmed.toLowerCase();
    if (!trimmed || !password) {
      setError('이메일(또는 아이디)과 비밀번호를 모두 입력해 주세요.');
      return;
    }

    if ((normalized === 'admin' || normalized === 'admin@moduta.kr') && password === 'admin') {
      completeLogin(demoProfile, rememberMe);
      return;
    }

    const matched = state.registeredAccounts.find((account) => account.email.toLowerCase() === normalized);
    if (!matched || matched.password !== password) {
      setError('이메일 또는 비밀번호가 맞지 않아요. 회원가입하거나 체험 계정(admin / admin)을 사용해 보세요.');
      return;
    }

    completeLogin(
      {
        id: matched.id,
        name: matched.name,
        email: matched.email,
        provider: 'email',
        marketingConsent: matched.marketingConsent,
        createdAt: matched.createdAt,
      },
      rememberMe,
    );
  }

  function startSocialLogin(provider: SocialProvider) {
    setError('');
    setSocialBusy(provider);
    if (socialTimer.current) clearTimeout(socialTimer.current);
    socialTimer.current = setTimeout(() => {
      setSocialBusy(null);
      const existing = state.socialAccounts[provider];
      if (existing) {
        completeLogin(existing, rememberMe);
        return;
      }
      const meta = socialMeta[provider];
      setPendingSocial({
        provider,
        name: meta.defaultName,
        email: meta.defaultEmail,
        consents: { ...emptyConsents },
      });
    }, 450);
  }

  function finishSocialSignUp() {
    if (!pendingSocial) return;
    if (!pendingSocial.name.trim() || pendingSocial.name.trim().length < 2) {
      setError('이름은 2자 이상 입력해 주세요.');
      return;
    }
    const requiredOk = pendingSocial.consents.service && pendingSocial.consents.privacy && pendingSocial.consents.location;
    if (!requiredOk) {
      setError('필수 약관에 모두 동의해 주세요.');
      return;
    }
    const profile: MemberProfile = {
      id: `${pendingSocial.provider}-${Date.now()}`,
      name: pendingSocial.name.trim(),
      email: pendingSocial.email,
      provider: pendingSocial.provider,
      marketingConsent: pendingSocial.consents.marketing,
      createdAt: Date.now(),
    };
    completeLogin(profile, rememberMe, pendingSocial.provider);
  }

  if (pendingSocial) {
    const meta = socialMeta[pendingSocial.provider];
    const requiredOk = pendingSocial.consents.service && pendingSocial.consents.privacy && pendingSocial.consents.location;
    return (
      <Page
        title={`${meta.label} 계정으로 시작하기`}
        subtitle="최초 1회 약관 동의 후 바로 이용할 수 있어요."
      >
        <View style={authStyles.socialProfileCard}>
          <View style={[authStyles.providerBadge, { backgroundColor: meta.badgeBg }]}>
            <Copy style={[authStyles.providerBadgeText, { color: meta.badgeFg }]}>{meta.label} 연동</Copy>
          </View>
          <InfoRow label="연결 이메일" value={pendingSocial.email} />
          <Field
            label="사용할 이름"
            placeholder="이름 또는 닉네임"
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
            disabled={!requiredOk}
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
      title="로그인"
      subtitle="하나의 계정으로 전국 공공자전거를 이용해 보세요."
    >
      <View style={authStyles.formSection}>
        <Field
          label="이메일"
          placeholder="example@moduta.kr 또는 admin"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          value={identifier}
          onChangeText={(value) => { setIdentifier(value); setError(''); }}
        />
        <PasswordField
          label="비밀번호"
          placeholder="비밀번호 입력"
          value={password}
          returnKeyType="go"
          onChangeText={(value) => { setPassword(value); setError(''); }}
          onSubmitEditing={submitCredentials}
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
          <TouchableOpacity
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={() => {
              if (onSignUp) onSignUp();
              else open('signup');
            }}
            style={authStyles.textLinkButton}
          >
            <Copy style={authStyles.textLink}>이메일 회원가입</Copy>
          </TouchableOpacity>
        </View>

        {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}

        <Button title="로그인" disabled={socialBusy !== null} onPress={submitCredentials} />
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
          <Copy style={authStyles.signupSub}>이메일 인증만으로 1분 만에 가입할 수 있어요.</Copy>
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

      <View style={authStyles.demoBox}>
        <View style={authStyles.demoHeader}>
          <Chip tone="plain">체험 계정 안내</Chip>
          <TouchableOpacity
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={() => {
              setIdentifier('admin');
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
    </Page>
  );
}

const signUpSteps = [
  { step: 1, label: '이메일 인증' },
  { step: 2, label: '정보 입력' },
  { step: 3, label: '약관 동의' },
] as const;

export function SignUp({ onComplete }: { onComplete?: () => void }) {
  const { state, change } = useCitizen();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Email availability + 6-digit verification
  const [email, setEmail] = useState('');
  const [emailChecked, setEmailChecked] = useState(false);
  const [sentCode, setSentCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [verified, setVerified] = useState(false);

  // Step 2: Profile + Password
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');

  // Step 3: Consents
  const [consents, setConsents] = useState<ConsentMap>({ ...emptyConsents });
  const [error, setError] = useState('');
  const [createdProfile, setCreatedProfile] = useState<MemberProfile | null>(null);

  useEffect(() => {
    if (!sentCode || verified || secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [sentCode, verified, secondsLeft]);

  const normalizedEmail = email.trim().toLowerCase();
  const hasMinLength = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const passwordValid = hasMinLength && hasLetter && hasNumber;
  const passwordsMatch = password.length > 0 && password === passwordConfirm;
  const requiredConsentsOk = consents.service && consents.privacy && consents.location;

  function checkAndSendCode() {
    setError('');
    if (!isEmailValid(email)) {
      setError('올바른 이메일 주소를 입력해 주세요.');
      return;
    }
    const duplicated = normalizedEmail === 'admin@moduta.kr'
      || state.registeredAccounts.some((acc) => acc.email.toLowerCase() === normalizedEmail);
    if (duplicated) {
      setError('이미 가입된 이메일이에요. 로그인하거나 다른 이메일을 입력해 주세요.');
      return;
    }
    const nextCode = generateSixDigitCode();
    setEmailChecked(true);
    setSentCode(nextCode);
    setCodeInput('');
    setVerified(false);
    setSecondsLeft(300);
  }

  function verifyCode() {
    setError('');
    if (!sentCode) {
      setError('먼저 인증번호를 발송해 주세요.');
      return;
    }
    if (secondsLeft <= 0) {
      setError('인증 시간이 만료됐어요. 인증번호를 다시 발송해 주세요.');
      return;
    }
    if (codeInput.trim() !== sentCode) {
      setError('인증번호가 일치하지 않아요. 최신 인증번호 6자리를 확인해 주세요.');
      return;
    }
    setVerified(true);
  }

  function goToStep2() {
    if (!verified) {
      setError('이메일 인증을 먼저 완료해 주세요.');
      return;
    }
    setError('');
    setStep(2);
  }

  function goToStep3() {
    setError('');
    if (name.trim().length < 2) {
      setError('이름은 2자 이상 입력해 주세요.');
      return;
    }
    if (!passwordValid) {
      setError('비밀번호는 영문과 숫자를 포함해 8자 이상이어야 해요.');
      return;
    }
    if (!passwordsMatch) {
      setError('비밀번호 확인이 일치하지 않아요.');
      return;
    }
    setStep(3);
  }

  function submitSignUp() {
    setError('');
    if (!requiredConsentsOk) {
      setError('필수 약관에 모두 동의해 주세요.');
      return;
    }
    const now = Date.now();
    const id = `member-${now}`;
    const trimmedName = name.trim();
    const profile: MemberProfile = {
      id,
      name: trimmedName,
      email: normalizedEmail,
      provider: 'email',
      marketingConsent: consents.marketing,
      createdAt: now,
    };
    change((value) => ({
      ...value,
      member: true,
      consent: true,
      rememberMe: true,
      profile,
      registeredAccounts: [
        ...value.registeredAccounts.filter((item) => item.email.toLowerCase() !== normalizedEmail),
        {
          id,
          email: normalizedEmail,
          password,
          name: trimmedName,
          marketingConsent: consents.marketing,
          createdAt: now,
        },
      ],
    }));
    setCreatedProfile(profile);
    setStep(4);
  }

  if (step === 4 && createdProfile) {
    return (
      <Page
        title="회원가입 완료"
        subtitle="모두타에 오신 것을 환영해요."
        footer={<Button title="모두타 시작하기" onPress={() => onComplete?.()} />}
      >
        <View style={signUpStyles.welcomeCard}>
          <View style={signUpStyles.welcomeBadge}>
            <Icon name="check" size={24} tint={color.white} />
          </View>
          <TextLine kind="heading">{createdProfile.name}님, 가입이 완료됐어요!</TextLine>
          <TextLine kind="muted">이제 전국 공공자전거 대여소 탐색부터 이용권 구매, QR 대여까지 한 번에 이용할 수 있어요.</TextLine>
        </View>
        <View style={signUpStyles.summaryCard}>
          <InfoRow label="이름" value={createdProfile.name} />
          <InfoRow label="이메일" value={createdProfile.email} />
          <InfoRow label="가입 방식" value="이메일 회원" />
          <InfoRow label="혜택 알림" value={createdProfile.marketingConsent ? '수신 동의' : '미동의'} />
        </View>
      </Page>
    );
  }

  return (
    <Page
      title="회원가입"
      subtitle={
        step === 1
          ? '로그인에 사용할 이메일을 인증해 주세요.'
          : step === 2
            ? '이름과 비밀번호를 설정해 주세요.'
            : '서비스 이용을 위해 약관에 동의해 주세요.'
      }
      footer={
        step === 1 ? (
          <Button title="다음" disabled={!verified} onPress={goToStep2} />
        ) : step === 2 ? (
          <View style={signUpStyles.footerRow}>
            <View style={signUpStyles.footerHalf}>
              <Button title="이전" secondary onPress={() => { setError(''); setStep(1); }} />
            </View>
            <View style={signUpStyles.footerHalf}>
              <Button title="다음" disabled={!name.trim() || !passwordValid || !passwordsMatch} onPress={goToStep3} />
            </View>
          </View>
        ) : (
          <View style={signUpStyles.footerRow}>
            <View style={signUpStyles.footerHalf}>
              <Button title="이전" secondary onPress={() => { setError(''); setStep(2); }} />
            </View>
            <View style={signUpStyles.footerHalf}>
              <Button title="가입 완료" disabled={!requiredConsentsOk} onPress={submitSignUp} />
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
        <View style={authStyles.formSection}>
          <Field
            label="이메일"
            placeholder="name@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            editable={!verified}
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setEmailChecked(false);
              setSentCode(null);
              setVerified(false);
              setSecondsLeft(0);
              setError('');
            }}
          />

          {!verified ? (
            <Button
              title={sentCode ? '인증번호 재발송' : '중복 확인 및 인증번호 발송'}
              secondary={Boolean(sentCode)}
              disabled={!email.trim()}
              onPress={checkAndSendCode}
            />
          ) : (
            <View style={signUpStyles.verifiedBanner}>
              <Icon name="check" size={18} tint={color.accent} />
              <Copy style={signUpStyles.verifiedText}>이메일 인증이 완료됐어요.</Copy>
            </View>
          )}

          {emailChecked && sentCode && !verified ? (
            <View style={signUpStyles.codeSection}>
              <View style={signUpStyles.demoCodeCard}>
                <View style={signUpStyles.demoCodeHeader}>
                  <Chip>체험 인증번호</Chip>
                  <Copy style={[signUpStyles.timerText, secondsLeft <= 30 && signUpStyles.timerWarn]}>
                    남은 시간 {formatTimer(secondsLeft)}
                  </Copy>
                </View>
                <Copy style={signUpStyles.demoCodeBody}>
                  메일 발송을 대신해 6자리 코드 <Copy style={signUpStyles.demoCodeValue}>{sentCode}</Copy>가 발급됐어요. 재발송하면 이전 번호는 무효가 돼요.
                </Copy>
                <TouchableOpacity
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  onPress={() => { setCodeInput(sentCode); setError(''); }}
                  style={authStyles.demoFillButton}
                >
                  <Copy style={authStyles.demoFillText}>인증번호 자동 입력</Copy>
                </TouchableOpacity>
              </View>

              <Field
                label="인증번호 6자리"
                placeholder="숫자 6자리 입력"
                keyboardType="number-pad"
                maxLength={6}
                value={codeInput}
                onChangeText={(value) => { setCodeInput(value.replace(/\D/g, '')); setError(''); }}
                onSubmitEditing={verifyCode}
              />
              <Button title="인증번호 확인" disabled={codeInput.length !== 6} onPress={verifyCode} />
            </View>
          ) : null}
        </View>
      ) : null}

      {step === 2 ? (
        <View style={authStyles.formSection}>
          <Field
            label="이름 (또는 닉네임)"
            placeholder="2자 이상 입력"
            autoCorrect={false}
            value={name}
            onChangeText={(value) => { setName(value); setError(''); }}
          />
          <PasswordField
            label="비밀번호"
            placeholder="영문·숫자 포함 8자 이상"
            value={password}
            returnKeyType="next"
            onChangeText={(value) => { setPassword(value); setError(''); }}
          />
          <View style={signUpStyles.rulesRow}>
            <RuleBadge label="8자 이상" ok={hasMinLength} />
            <RuleBadge label="영문 포함" ok={hasLetter} />
            <RuleBadge label="숫자 포함" ok={hasNumber} />
          </View>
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
        <TermsConsentList
          value={consents}
          onChange={(next) => { setConsents(next); setError(''); }}
        />
      ) : null}

      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">{error}</TextLine></View> : null}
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
    gap: 12,
    paddingVertical: 2,
  },
  rememberRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rememberLabel: { ...type.label, color: color.ink },
  textLinkButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  textLink: { ...type.label, color: color.accent },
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
  optTag: { ...type.label, fontSize: 14, color: color.muted },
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
