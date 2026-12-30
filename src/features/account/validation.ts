/**
 * Account API 1.2 입력 형식 기준 (MoDuTa/backend@4c748ca, D-ACC-61·92)
 */

/** 시민 아이디: 영문 소문자로 시작, 영문 소문자·숫자 5~20자 (밑줄 불가) */
export function isCitizenLoginIdValid(raw: string): boolean {
  return /^[a-z][a-z0-9]{4,19}$/.test(raw.trim().toLowerCase());
}

/** 국내 휴대전화: 공백·하이픈 제거, +82 10 -> 010 정규화 후 010 숫자 11자리 */
export function normalizeDomesticPhoneDigits(raw: string): string {
  const compact = raw.replace(/[\s-]/g, '');
  if (compact.startsWith('+8210')) {
    return `010${compact.slice(5)}`;
  }
  if (compact.startsWith('8210') && compact.length === 12) {
    return `010${compact.slice(4)}`;
  }
  return compact.replace(/\D/g, '');
}

export function isDomesticPhoneValid(raw: string): boolean {
  return /^010\d{8}$/.test(normalizeDomesticPhoneDigits(raw));
}

/** Auto-format digits into YYYY-MM-DD for birthDate inputs. */
export function formatBirthDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

/** Current date in KST (UTC+9) formatted as YYYY-MM-DD (D-ACC-92). */
export function todayKstDateString(nowMs = Date.now()): string {
  const kst = new Date(nowMs + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Validates YYYY-MM-DD real calendar date and <= today in KST (D-ACC-92).
 */
export function isBirthDateValid(raw: string, nowMs = Date.now()): boolean {
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return false;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return false;
  }
  return trimmed <= todayKstDateString(nowMs);
}

export function isCitizenNameValid(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length >= 2 && trimmed.length <= 30;
}

export type PasswordRuleCheck = {
  hasLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  noWhitespaceOrKorean: boolean;
  differsFromIdentity: boolean;
  isValid: boolean;
};

/**
 * 비밀번호: 8~64자, 영문 대·소문자·숫자·특수문자 포함,
 * 영문 자판 출력 가능 문자(`!`~`~`, ASCII 0x21~0x7E)만 허용(공백·한글·₩ 불가),
 * 로그인 ID·전화번호와 다름 (`AccountInputs.password` 기준).
 */
export function checkCitizenPasswordRules(
  password: string,
  identity?: { loginId?: string; phone?: string },
): PasswordRuleCheck {
  const hasLength = password.length >= 8 && password.length <= 64;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[!-/:-@[-`{-~]/.test(password);
  const noWhitespaceOrKorean = password.length === 0 || /^[\x21-\x7E]+$/.test(password);

  const normalizedPw = password.toLowerCase();
  const normalizedId = identity?.loginId?.trim().toLowerCase();
  const normalizedPhone = identity?.phone ? normalizeDomesticPhoneDigits(identity.phone) : undefined;
  const differsFromIdentity =
    (!normalizedId || normalizedPw !== normalizedId) &&
    (!normalizedPhone || (password !== normalizedPhone && password !== identity?.phone));

  const isValid =
    hasLength &&
    hasUpper &&
    hasLower &&
    hasNumber &&
    hasSpecial &&
    noWhitespaceOrKorean &&
    differsFromIdentity;

  return {
    hasLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
    noWhitespaceOrKorean,
    differsFromIdentity,
    isValid,
  };
}
