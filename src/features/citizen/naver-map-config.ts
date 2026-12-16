import Constants from 'expo-constants';
import { type TenantId } from './data';
import { project, tileSize, type MapCoordinate } from './map-camera';
import { nationalBrands, type RegionalBrand } from './regional-brands';
import { mileageSummary, type LiveStation, type MileageRefresh } from './station-feed';

export const minMapZoom = 7;
export const maxMapZoom = 18;
export const initialMapZoom = 11.2;
export const nationalZoomThreshold = 9.2;

export const southKoreaExtent = {
  south: 33.6,
  west: 125.6,
  north: 39.0,
  east: 130.0,
} as const;

export type MapBounds = {
  south: number;
  west: number;
  north: number;
  east: number;
};

export type StationClusterGroup = {
  id: string;
  coordinate: MapCoordinate;
  stations: LiveStation[];
  dominantTenant: TenantId;
  mixedTenants: boolean;
  maxPoints: number;
  maxAction: 'rent' | 'return';
};

export function getNaverMapClientId(): string {
  const fromConfig = Constants.expoConfig?.extra?.naverMapClientId;
  if (typeof fromConfig === 'string' && fromConfig.trim()) return fromConfig.trim();
  const fromPublicEnv = process.env.EXPO_PUBLIC_NAVER_MAP_CLIENT_ID;
  if (typeof fromPublicEnv === 'string' && fromPublicEnv.trim()) return fromPublicEnv.trim();
  return '';
}

function worldPixels(coordinate: MapCoordinate, zoom: number) {
  const p = project(coordinate);
  const scale = tileSize * 2 ** zoom;
  return { x: p.x * scale, y: p.y * scale };
}

export function isWithinBounds(coord: MapCoordinate, bounds?: MapBounds, paddingDeg = 0.08): boolean {
  if (!bounds) return true;
  return (
    coord.latitude >= bounds.south - paddingDeg &&
    coord.latitude <= bounds.north + paddingDeg &&
    coord.longitude >= bounds.west - paddingDeg &&
    coord.longitude <= bounds.east + paddingDeg
  );
}

export function computeRegionStationCounts(stations: readonly LiveStation[]): Map<TenantId, number> {
  const counts = new Map<TenantId, number>();
  for (const station of stations) {
    counts.set(station.tenant, (counts.get(station.tenant) ?? 0) + 1);
  }
  return counts;
}

export function computeVisibleNationalBrands(
  zoom: number,
  counts: Map<TenantId, number>,
  bounds?: MapBounds,
): { brand: RegionalBrand; count: number }[] {
  const compact = zoom < 7.5;
  const minDx = compact ? 54 : 78;
  const minDy = compact ? 28 : 40;
  const placed: { x: number; y: number }[] = [];
  const result: { brand: RegionalBrand; count: number }[] = [];
  const sorted = [...nationalBrands].sort((a, b) => b.priority - a.priority);

  for (const brand of sorted) {
    if (!isWithinBounds(brand.coordinate, bounds, 0.35)) continue;
    const pt = worldPixels(brand.coordinate, zoom);
    const collides = placed.some((item) => Math.abs(item.x - pt.x) < minDx && Math.abs(item.y - pt.y) < minDy);
    if (collides) continue;
    placed.push(pt);
    result.push({ brand, count: counts.get(brand.id) ?? 0 });
  }
  return result;
}

export function clusterStationsForZoom(
  stations: readonly LiveStation[],
  zoom: number,
  refresh: MileageRefresh,
  bounds?: MapBounds,
): StationClusterGroup[] {
  const canCluster = zoom < maxMapZoom - 1.5;
  const thresholdPx = zoom < 14.5 ? 92 : 76;
  // Scale culling padding proportionally to the current viewport so zoomed-in views don't mount off-screen markers.
  const latPad = bounds ? Math.min(0.04, Math.max(0.004, (bounds.north - bounds.south) * 0.14)) : 0.04;
  const lngPad = bounds ? Math.min(0.04, Math.max(0.004, (bounds.east - bounds.west) * 0.14)) : 0.04;
  const buckets: { x: number; y: number; stations: LiveStation[] }[] = [];

  for (const station of stations) {
    if (
      bounds &&
      (station.latitude < bounds.south - latPad ||
        station.latitude > bounds.north + latPad ||
        station.longitude < bounds.west - lngPad ||
        station.longitude > bounds.east + lngPad)
    ) {
      continue;
    }
    const pt = worldPixels(station, zoom);
    const bucket = canCluster
      ? buckets.find((item) => Math.hypot(item.x - pt.x, item.y - pt.y) < thresholdPx)
      : undefined;
    if (bucket) {
      bucket.stations.push(station);
    } else {
      buckets.push({ x: pt.x, y: pt.y, stations: [station] });
    }
  }

  return buckets.map((bucket) => {
    const { stations: list } = bucket;
    const sum = list.reduce(
      (acc, item) => ({ latitude: acc.latitude + item.latitude, longitude: acc.longitude + item.longitude }),
      { latitude: 0, longitude: 0 },
    );
    const coordinate = list.length === 1
      ? { latitude: list[0].latitude, longitude: list[0].longitude }
      : { latitude: sum.latitude / list.length, longitude: sum.longitude / list.length };

    let maxPoints = 0;
    let maxAction: 'rent' | 'return' = 'rent';
    const tenantCounts = new Map<TenantId, number>();

    for (const item of list) {
      tenantCounts.set(item.tenant, (tenantCounts.get(item.tenant) ?? 0) + 1);
      const summary = mileageSummary(item, refresh);
      if (summary.rentPoints > maxPoints) {
        maxPoints = summary.rentPoints;
        maxAction = 'rent';
      }
      if (summary.returnPoints > maxPoints) {
        maxPoints = summary.returnPoints;
        maxAction = 'return';
      }
    }

    let dominantTenant: TenantId = list[0].tenant;
    let dominantCount = 0;
    for (const [tenantId, count] of tenantCounts.entries()) {
      if (count > dominantCount) {
        dominantCount = count;
        dominantTenant = tenantId;
      }
    }

    return {
      id: list.length === 1 ? list[0].id : 'cluster-' + list[0].id + '-' + list.length,
      coordinate,
      stations: list,
      dominantTenant,
      mixedTenants: tenantCounts.size > 1,
      maxPoints,
      maxAction,
    };
  });
}
