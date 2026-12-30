import { tenants, type TenantId } from '@/features/citizen/data';

/**
 * 지자체 슬러그 ↔ 백엔드 3자리 지자체 번호(X-Tenant-ID, 001~999) 매핑.
 * TODO(tenant API 연동): tenant 서비스 목록 API 연동 시 동적 지자체 목록으로 교체한다.
 */
export type ReportTenantOption = {
  code: string;
  slug: TenantId;
  name: string;
  serviceName: string;
};

const SLUG_TO_CODE: Record<TenantId, string> = {
  seoul: '001',
  daejeon: '002',
  gijang: '003',
  sejong: '004',
  gongju: '005',
  yeosu: '006',
  suncheon: '007',
  gyeongju: '008',
  changwon: '009',
  geochang: '010',
};

/** 기본 다중 지자체 조회 대상(서울 001, 대전 002 — API-TNT-01 연동 전 활성 배포 지역 기준) */
export const DEFAULT_QUERY_TENANT_CODES: readonly string[] = ['001', '002'];

/**
 * 지자체 번호는 등록 순서대로 부여되므로 API-TNT-01(GET /tenant/tenants?purpose=SELECT) 연동 전까지는
 * 확정된 활성 지자체(001 서울, 002 대전)만 선택 목록에 노출한다.
 */
export const REPORT_TENANT_OPTIONS: readonly ReportTenantOption[] = tenants
  .map((item) => ({
    code: SLUG_TO_CODE[item.id],
    slug: item.id,
    name: item.name,
    serviceName: item.serviceName,
  }))
  .filter((item) => DEFAULT_QUERY_TENANT_CODES.includes(item.code));

export const DEFAULT_REPORT_TENANT_CODE = '001';

const SUBMITTED_TENANTS_STORAGE_KEY = 'moduta_report_submitted_tenants_v1';

export function mergeQueryTenantCodes(extraCodes: readonly string[]): string[] {
  const merged = new Set<string>(DEFAULT_QUERY_TENANT_CODES);
  for (const code of extraCodes) {
    if (isValidTenantCode(code)) {
      merged.add(code);
    }
  }
  return Array.from(merged);
}

export { SUBMITTED_TENANTS_STORAGE_KEY };

export const TENANT_CODE_REGEX = /^(?!000)\d{3}$/;
export const BIKE_NO_REGEX = /^(?!000)\d{3}-\d{6}$/;

export function isValidTenantCode(value: string | undefined): value is string {
  return Boolean(value && TENANT_CODE_REGEX.test(value));
}

export function isValidBikeNo(value: string | undefined): value is string {
  return Boolean(value && BIKE_NO_REGEX.test(value));
}

export function tenantCodeForSlug(slug: TenantId | undefined): string {
  if (!slug) return DEFAULT_REPORT_TENANT_CODE;
  return SLUG_TO_CODE[slug] ?? DEFAULT_REPORT_TENANT_CODE;
}

export function tenantOptionForCode(code: string | undefined): ReportTenantOption | undefined {
  if (!code) return undefined;
  return REPORT_TENANT_OPTIONS.find((item) => item.code === code);
}

export function getTenantDisplayName(code: string): string {
  const option = tenantOptionForCode(code);
  if (!option) return `지자체 ${code}`;
  return `${option.name} (${option.serviceName})`;
}

/**
 * 자전거 번호 입력 정규화:
 * - 이미 `001-012345` 형식이면 그대로 반환
 * - 6자리 숫자(`012345`)만 입력했으면 선택된 지자체 번호와 결합해 `001-012345`로 변환
 */
export function normalizeBikeNoInput(raw: string, fallbackTenantCode: string): string {
  const trimmed = raw.trim();
  if (BIKE_NO_REGEX.test(trimmed)) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 9 && TENANT_CODE_REGEX.test(digits.slice(0, 3))) {
    return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  }
  if (digits.length === 6 && isValidTenantCode(fallbackTenantCode)) {
    return `${fallbackTenantCode}-${digits}`;
  }
  return trimmed;
}

/** `{지자체번호}-...` 형식 ID에서 앞 3자리 지자체 번호 추출 */
export function extractTenantCodeFromScopedId(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const match = /^(\d{3})-/.exec(value.trim());
  if (!match) return undefined;
  return isValidTenantCode(match[1]) ? match[1] : undefined;
}
