import type { MapCoordinate } from './map-camera';

export const tenants = [
  { id: 'demo', name: '한빛시', rental: true, label: '체험 지역' },
  { id: 'seoul', name: '서울특별시', rental: false, label: '조회 전용' },
] as const;

export type TenantId = (typeof tenants)[number]['id'];
export type Station = MapCoordinate & { id: string; tenant: TenantId; name: string; address: string; bikes: number | null; stale?: boolean };

export const stations: Station[] = [
  { id: 'forest', tenant: 'demo', name: '숲길 입구', address: '한빛시 성수로 103', bikes: 3, latitude: 37.645, longitude: 126.958 },
  { id: 'central', tenant: 'demo', name: '한빛 중앙공원', address: '한빛시 공원로 24', bikes: 12, latitude: 37.5732, longitude: 126.9868 },
  { id: 'gallery', tenant: 'demo', name: '문화광장', address: '한빛시 문화로 19', bikes: 5, latitude: 37.5525, longitude: 126.9027 },
  { id: 'river', tenant: 'demo', name: '물빛나루', address: '한빛시 강변로 89', bikes: null, latitude: 37.5485, longitude: 127.1397 },
  { id: 'library', tenant: 'demo', name: '한빛 도서관', address: '한빛시 책길 8', bikes: 7, latitude: 37.503, longitude: 126.9196, stale: true },
  { id: 'square', tenant: 'demo', name: '어울림광장', address: '한빛시 시민로 40', bikes: 0, latitude: 37.4823, longitude: 127.0706 },
  { id: 'seoul-forest', tenant: 'seoul', name: '서울숲 입구', address: '서울 성동구 서울숲길', bikes: 4, latitude: 37.544, longitude: 127.0385 },
  { id: 'seoul-station', tenant: 'seoul', name: '뚝섬역', address: '서울 성동구 아차산로', bikes: 8, latitude: 37.5476, longitude: 127.0473 },
];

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
