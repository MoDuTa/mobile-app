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
