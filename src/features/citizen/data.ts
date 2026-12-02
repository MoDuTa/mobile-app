export const tenants = [
  { id: 'demo', name: '한빛시', rental: true, label: '체험 지역' },
  { id: 'seoul', name: '서울특별시', rental: false, label: '조회 전용' },
] as const;

export type TenantId = (typeof tenants)[number]['id'];
export type Station = { id: string; tenant: TenantId; name: string; address: string; bikes: number | null; x: number; y: number; reward?: '대여' | '반납'; stale?: boolean };

export const stations: Station[] = [
  { id: 'forest', tenant: 'demo', name: '숲길 입구', address: '한빛시 성수로 103', bikes: 3, x: 44, y: 24, reward: '반납' },
  { id: 'central', tenant: 'demo', name: '한빛 중앙공원', address: '한빛시 공원로 24', bikes: 12, x: 60, y: 42, reward: '대여' },
  { id: 'gallery', tenant: 'demo', name: '문화광장', address: '한빛시 문화로 19', bikes: 5, x: 22, y: 41 },
  { id: 'river', tenant: 'demo', name: '물빛나루', address: '한빛시 강변로 89', bikes: null, x: 83, y: 28 },
  { id: 'library', tenant: 'demo', name: '한빛 도서관', address: '한빛시 책길 8', bikes: 7, x: 36, y: 64, stale: true },
  { id: 'square', tenant: 'demo', name: '어울림광장', address: '한빛시 시민로 40', bikes: 0, x: 79, y: 66 },
  { id: 'seoul-forest', tenant: 'seoul', name: '서울숲 입구', address: '서울 성동구 서울숲길', bikes: 4, x: 14, y: 68 },
  { id: 'seoul-station', tenant: 'seoul', name: '뚝섬역', address: '서울 성동구 아차산로', bikes: 8, x: 65, y: 19 },
];

export const products = [
  { id: 'day', name: '1일 이용권', price: 1000, minutes: 60, days: 1 },
  { id: 'week', name: '7일 이용권', price: 3000, minutes: 60, days: 7 },
  { id: 'month', name: '30일 이용권', price: 5000, minutes: 60, days: 30 },
] as const;
export type Product = (typeof products)[number];

export function stationCount(station: Station) {
  if (station.bikes === null) return '수량 확인 불가';
  const label = tenantFor(station.tenant).rental ? '대여 가능' : '공개 재고';
  return label + ' ' + station.bikes + '대';
}

export function tenantFor(id: TenantId) {
  return tenants.find((tenant) => tenant.id === id) ?? tenants[0];
}

export const bikeTenant: TenantId = 'demo';

export function isDemoBike(id: string | undefined): id is string {
  return !!id && /^01234[567]$/.test(id);
}
