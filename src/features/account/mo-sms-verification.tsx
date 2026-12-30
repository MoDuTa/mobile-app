import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import { getUserErrorMessage, isApiError } from '@/lib/api/errors';
import { normalizePhone } from '@/features/citizen/session';
import { type } from '@/features/citizen/typography';
import { Button, Chip, color, Copy, Field, Icon, TextLine } from '@/features/citizen/ui';
import type { PhoneChallengeResponse, PhoneVerificationStatus } from './types';
import { isDomesticPhoneValid } from './validation';

const DEFAULT_EXPIRY_SECONDS = 300;
const DEFAULT_COOLDOWN_SECONDS = 60;

/**
 * Computes remaining seconds from server ISO timestamp, falling back to a
 * receipt-relative duration if the device clock is skewed ahead of the server.
 */
function initialRemainingSeconds(iso: string | undefined | null, fallbackSeconds: number): number {
  if (!iso) return fallbackSeconds;
  const target = Date.parse(iso);
  if (Number.isNaN(target)) return fallbackSeconds;
  const diff = Math.ceil((target - Date.now()) / 1000);
  if (diff <= 0) return fallbackSeconds;
  return diff;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function openSmsComposer(receiver: string, message: string): Promise<boolean> {
  const cleanReceiver = receiver.replace(/[^\d+]/g, '');
  const encodedBody = encodeURIComponent(message);
  const separator = Platform.OS === 'ios' ? '&' : '?';
  const url = `sms:${cleanReceiver}${separator}body=${encodedBody}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

export type MoSmsCheckResult = {
  status: PhoneVerificationStatus;
};

type Props = {
  phone: string;
  onChangePhone: (next: string) => void;
  verified: boolean;
  /** Called to start (or resend) the MO challenge. */
  onStartChallenge: (normalizedPhone: string) => Promise<PhoneChallengeResponse>;
  /**
   * Optional check handler. When omitted (e.g. F-ACC-30 where verification
   * submits name+birthDate together on the parent button), the parent owns
   * checking via `onChallengeChange`.
   */
  onCheckChallenge?: (challenge: PhoneChallengeResponse, normalizedPhone: string) => Promise<MoSmsCheckResult>;
  onChallengeChange?: (challenge: PhoneChallengeResponse | null) => void;
  onError: (message: string) => void;
  autoCheckOnResume?: boolean;
  /** Show remaining validity countdown even after SMS verification (e.g. Find ID / Reset PW 5-min window). */
  showVerifiedTimer?: boolean;
  onResetVerification?: () => void;
  label?: string;
};

export function MoSmsVerificationBlock({
  phone,
  onChangePhone,
  verified,
  onStartChallenge,
  onCheckChallenge,
  onChallengeChange,
  onError,
  autoCheckOnResume = true,
  showVerifiedTimer = false,
  onResetVerification,
  label = '휴대폰 번호',
}: Props) {
  const [challenge, setChallenge] = useState<PhoneChallengeResponse | null>(null);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number | null>(null);
  const [expiresLeft, setExpiresLeft] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const checkingRef = useRef(false);
  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    const needsExpiry = Boolean(expiresAtMs) && (!verified || showVerifiedTimer);
    const needsCooldown = Boolean(cooldownUntilMs) && !verified;
    if (!needsExpiry && !needsCooldown) return;

    const timer = setInterval(() => {
      const now = Date.now();
      if (expiresAtMs) {
        setExpiresLeft(Math.max(0, Math.ceil((expiresAtMs - now) / 1000)));
      }
      if (cooldownUntilMs) {
        setCooldownLeft(Math.max(0, Math.ceil((cooldownUntilMs - now) / 1000)));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresAtMs, cooldownUntilMs, verified, showVerifiedTimer]);

  const runCheck = useCallback(async (activeChallenge: PhoneChallengeResponse) => {
    if (!onCheckChallenge || checkingRef.current || verified) return;
    checkingRef.current = true;
    setChecking(true);
    setStatusNote('');
    onError('');
    try {
      const { status } = await onCheckChallenge(activeChallenge, normalizePhone(phone));
      if (status === 'PENDING') {
        setStatusNote('아직 문자가 도착하지 않았어요. 문자를 보낸 뒤 잠시 후 다시 확인해 주세요.');
      } else if (status === 'CODE_UNUSABLE') {
        setChallenge(null);
        setExpiresAtMs(null);
        setExpiresLeft(0);
        onChallengeChange?.(null);
        onError('인증 요청이 만료되었거나 사용할 수 없어요. 문자 확인을 다시 시작해 주세요.');
      }
    } catch (err) {
      if (isApiError(err) && err.code === 'ACC_CODE_NOT_VERIFIED') {
        setChallenge(null);
        setExpiresAtMs(null);
        setExpiresLeft(0);
        onChallengeChange?.(null);
      }
      onError(getUserErrorMessage(err, '문자 확인에 실패했어요. 잠시 후 다시 시도해 주세요.'));
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }, [onCheckChallenge, onChallengeChange, onError, phone, verified]);

  useEffect(() => {
    if (!autoCheckOnResume || !challenge || verified || !onCheckChallenge) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      const wasBackground = appStateRef.current === 'background' || appStateRef.current === 'inactive';
      appStateRef.current = nextState;
      if (wasBackground && nextState === 'active') {
        void runCheck(challenge);
      }
    });
    return () => sub.remove();
  }, [autoCheckOnResume, challenge, verified, onCheckChallenge, runCheck]);

  async function handleStart() {
    onError('');
    setStatusNote('');
    if (!isDomesticPhoneValid(phone)) {
      onError('010으로 시작하는 국내 휴대전화 번호 11자리를 입력해 주세요.');
      return;
    }
    const formatted = normalizePhone(phone);
    onChangePhone(formatted);
    setStarting(true);
    try {
      const next = await onStartChallenge(formatted);
      const now = Date.now();
      const expSec = initialRemainingSeconds(next.expiresAt, DEFAULT_EXPIRY_SECONDS);
      const cdSec = initialRemainingSeconds(next.resendAvailableAt, DEFAULT_COOLDOWN_SECONDS);
      setChallenge(next);
      onChallengeChange?.(next);
      setExpiresAtMs(now + expSec * 1000);
      setCooldownUntilMs(now + cdSec * 1000);
      setExpiresLeft(expSec);
      setCooldownLeft(cdSec);
    } catch (err) {
      if (isApiError(err) && err.status === 429 && err.retryAfterSeconds) {
        const now = Date.now();
        setCooldownUntilMs(now + err.retryAfterSeconds * 1000);
        setCooldownLeft(err.retryAfterSeconds);
      }
      onError(getUserErrorMessage(err, '문자 확인을 시작하지 못했어요.'));
    } finally {
      setStarting(false);
    }
  }

  async function handleOpenSms() {
    if (!challenge) return;
    const opened = await openSmsComposer(challenge.receiver, challenge.message);
    if (!opened) {
      setStatusNote('문자 앱을 자동으로 열지 못했어요. 아래 수신 번호와 본문을 그대로 문자 앱에 입력해 보내 주세요.');
    }
  }

  return (
    <View style={styles.section}>
      <Field
        label={label}
        placeholder="010-1234-5678"
        keyboardType="phone-pad"
        editable={!verified}
        value={phone}
        onChangeText={(value) => {
          onChangePhone(value);
          if (challenge) {
            setChallenge(null);
            onChallengeChange?.(null);
          }
          setStatusNote('');
          setExpiresAtMs(null);
          setCooldownUntilMs(null);
          setExpiresLeft(0);
          setCooldownLeft(0);
          onError('');
        }}
      />

      {!verified ? (
        <Button
          title={
            starting
              ? '요청 중...'
              : challenge
                ? cooldownLeft > 0
                  ? `문자 확인 다시 시작 (${cooldownLeft}초 대기)`
                  : '문자 확인 다시 시작'
                : cooldownLeft > 0
                  ? `문자 확인 시작 (${cooldownLeft}초 대기)`
                  : '문자 확인 시작'
          }
          secondary={Boolean(challenge)}
          disabled={starting || !phone.trim() || cooldownLeft > 0}
          onPress={() => { void handleStart(); }}
        />
      ) : (
        <View style={styles.verifiedWrap}>
          <View style={styles.verifiedBanner}>
            <Icon name="check" size={18} tint={color.accent} />
            <Copy style={styles.verifiedText}>휴대폰 본인 확인이 완료됐어요.</Copy>
            {showVerifiedTimer && expiresAtMs ? (
              <Copy style={[styles.timerText, expiresLeft <= 30 && styles.timerWarn]}>
                {expiresLeft > 0 ? formatTimer(expiresLeft) : '만료됨'}
              </Copy>
            ) : null}
          </View>
          {showVerifiedTimer && expiresAtMs && expiresLeft <= 0 ? (
            <View style={styles.expiredRow}>
              <TextLine kind="danger">인증 유효 시간(5분)이 지났어요. 다시 인증한 뒤 제출해 주세요.</TextLine>
              {onResetVerification ? (
                <Button
                  title="문자 인증 다시 하기"
                  secondary
                  onPress={() => {
                    setChallenge(null);
                    setExpiresAtMs(null);
                    setExpiresLeft(0);
                    onResetVerification();
                  }}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      )}

      {challenge && !verified ? (
        <View style={styles.guideCard}>
          <View style={styles.headerRow}>
            <Chip>문자 발송 안내</Chip>
            <Copy style={[styles.timerText, expiresLeft <= 30 && styles.timerWarn]}>
              남은 시간 {formatTimer(expiresLeft)}
            </Copy>
          </View>
          <Copy style={styles.bodyText}>
            아래 수신 번호로 본문을 수정하지 말고 그대로 문자를 보낸 뒤 앱으로 돌아와 주세요.
          </Copy>
          <View style={styles.detailBox}>
            <Copy style={styles.detailLabel}>수신 번호</Copy>
            <Copy selectable style={styles.detailValue}>{challenge.receiver}</Copy>
            <Copy style={styles.detailLabel}>보낼 문자 본문 (수정 금지)</Copy>
            <Copy selectable style={styles.detailValue}>{challenge.message}</Copy>
          </View>
          <Button
            title="문자 앱 열어 보내기"
            secondary
            onPress={() => { void handleOpenSms(); }}
          />
          {onCheckChallenge ? (
            <Button
              title={checking ? '확인 중...' : '문자 보냈어요 · 확인하기'}
              disabled={checking}
              onPress={() => { void runCheck(challenge); }}
            />
          ) : null}
          {statusNote ? <TextLine kind="muted">{statusNote}</TextLine> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  verifiedWrap: { gap: 8 },
  verifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: color.soft,
  },
  verifiedText: { ...type.label, color: color.accent, flex: 1 },
  expiredRow: { gap: 8 },
  guideCard: {
    padding: 14,
    gap: 10,
    backgroundColor: color.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.line,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timerText: { ...type.label, color: color.accent, fontVariant: ['tabular-nums'] },
  timerWarn: { color: color.danger },
  bodyText: { ...type.caption, color: color.muted },
  detailBox: {
    padding: 12,
    gap: 4,
    borderRadius: 10,
    backgroundColor: color.soft,
  },
  detailLabel: { ...type.caption, color: color.muted, fontSize: 12 },
  detailValue: { ...type.action, color: color.ink, marginBottom: 4 },
});
