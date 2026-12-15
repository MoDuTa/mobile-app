import { Image, type ImageSource } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { type TenantId } from './data';
import { type MapCoordinate } from './map-camera';
import { type } from './typography';
import { color, Copy } from './ui';

export type RegionalBrand = {
  id: TenantId;
  brandName: string;
  cityShort: string;
  coordinate: MapCoordinate;
  focusZoom: number;
  priority: number;
  primary: string;
  secondary: string;
  softBg: string;
  ink: string;
  logo: ImageSource;
  nationalMarker?: boolean;
};

export const regionalBrands: readonly RegionalBrand[] = [
  {
    id: 'seoul',
    brandName: '따릉이',
    cityShort: '서울',
    coordinate: { latitude: 37.551, longitude: 126.988 },
    focusZoom: 11.6,
    priority: 100,
    primary: '#00A862',
    secondary: '#6CD698',
    softBg: '#E6F7EF',
    ink: '#045C36',
    logo: require('@/assets/citizen/brands/seoul.png'),
    nationalMarker: true,
  },
  {
    id: 'daejeon',
    brandName: '타슈',
    cityShort: '대전',
    coordinate: { latitude: 36.3515, longitude: 127.3845 },
    focusZoom: 12.2,
    priority: 96,
    primary: '#0082C8',
    secondary: '#2BB673',
    softBg: '#E6F4FC',
    ink: '#074F7B',
    logo: require('@/assets/citizen/brands/daejeon.png'),
    nationalMarker: true,
  },
  {
    id: 'demo',
    brandName: '속초랑',
    cityShort: '속초',
    coordinate: { latitude: 38.202, longitude: 128.591 },
    focusZoom: 12.6,
    priority: 92,
    primary: '#0083A8',
    secondary: '#2EC4B6',
    softBg: '#E4F6F9',
    ink: '#064B61',
    logo: require('@/assets/citizen/brands/sokchorang.png'),
    nationalMarker: true,
  },
  {
    id: 'changwon',
    brandName: '누비자',
    cityShort: '창원',
    coordinate: { latitude: 35.231, longitude: 128.684 },
    focusZoom: 12.4,
    priority: 90,
    primary: '#2A9D48',
    secondary: '#0095DA',
    softBg: '#E8F6EC',
    ink: '#175E2A',
    logo: require('@/assets/citizen/brands/changwon.png'),
    nationalMarker: true,
  },
  {
    id: 'gyeongju',
    brandName: '타실라',
    cityShort: '경주',
    coordinate: { latitude: 35.839, longitude: 129.225 },
    focusZoom: 12.4,
    priority: 86,
    primary: '#214A1E',
    secondary: '#E5A93C',
    softBg: '#ECF5EC',
    ink: '#183716',
    logo: require('@/assets/citizen/brands/gyeongju.png'),
    nationalMarker: true,
  },
  {
    id: 'yeosu',
    brandName: '여수랑',
    cityShort: '여수',
    coordinate: { latitude: 34.749, longitude: 127.72 },
    focusZoom: 12.3,
    priority: 82,
    primary: '#0277BD',
    secondary: '#26C6DA',
    softBg: '#E5F4FC',
    ink: '#034B77',
    logo: require('@/assets/citizen/brands/yeosu.png'),
    nationalMarker: true,
  },
  {
    id: 'gijang',
    brandName: '타반나',
    cityShort: '기장',
    coordinate: { latitude: 35.236, longitude: 129.22 },
    focusZoom: 12.2,
    priority: 76,
    primary: '#1A34A8',
    secondary: '#FBE122',
    softBg: '#EBF0FC',
    ink: '#122473',
    logo: require('@/assets/citizen/brands/gijang.png'),
    nationalMarker: true,
  },
  {
    id: 'sejong',
    brandName: '어울링',
    cityShort: '세종',
    coordinate: { latitude: 36.489, longitude: 127.276 },
    focusZoom: 12.4,
    priority: 72,
    primary: '#3B78E7',
    secondary: '#FF4B4B',
    softBg: '#EAF1FD',
    ink: '#1D448C',
    logo: require('@/assets/citizen/brands/sejong.png'),
    nationalMarker: true,
  },
  {
    id: 'suncheon',
    brandName: '온누리',
    cityShort: '순천',
    coordinate: { latitude: 34.945, longitude: 127.512 },
    focusZoom: 12.4,
    priority: 68,
    primary: '#7FA114',
    secondary: '#F57C00',
    softBg: '#F1F7E4',
    ink: '#435808',
    logo: require('@/assets/citizen/brands/suncheon.png'),
    nationalMarker: true,
  },
  {
    id: 'gongju',
    brandName: '백제씽씽',
    cityShort: '공주',
    coordinate: { latitude: 36.467, longitude: 127.125 },
    focusZoom: 13.0,
    priority: 60,
    primary: '#E86F16',
    secondary: '#F5B041',
    softBg: '#FDF0E4',
    ink: '#8C3F08',
    logo: require('@/assets/citizen/brands/gongju.png'),
    nationalMarker: true,
  },
  {
    id: 'geochang',
    brandName: '그린씽',
    cityShort: '거창',
    coordinate: { latitude: 35.671, longitude: 127.936 },
    focusZoom: 12.2,
    priority: 56,
    primary: '#4E9A2A',
    secondary: '#A5D6A7',
    softBg: '#EDF7E8',
    ink: '#2A5915',
    logo: require('@/assets/citizen/brands/geochang.png'),
    nationalMarker: true,
  },
];

export const nationalBrands = regionalBrands.filter((brand) => brand.nationalMarker);

export function brandForTenant(id: TenantId): RegionalBrand {
  return regionalBrands.find((brand) => brand.id === id) ?? regionalBrands[0];
}

export function BrandEmblem({ brand, size = 28 }: { brand: RegionalBrand; size?: number }) {
  const radius = Math.round(size * 0.26);

  return (
    <View
      style={[
        styles.emblem,
        styles.logoFrame,
        { width: size, height: size, borderRadius: radius },
      ]}
    >
      <Image
        source={brand.logo}
        style={{ width: size, height: size }}
        contentFit="cover"
      />
    </View>
  );
}

export function RegionalLogoMarker({ brand, stationCount, compact = false }: {
  brand: RegionalBrand;
  stationCount: number;
  compact?: boolean;
}) {
  return (
    <View style={styles.markerWrap}>
      <View style={[
        styles.logoPill,
        compact && styles.logoPillCompact,
        { borderColor: brand.primary },
      ]}>
        <BrandEmblem brand={brand} size={compact ? 22 : 30} />
        <View style={styles.logoCopy}>
          <Copy numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.brandTitle, compact && styles.brandTitleCompact, { color: brand.ink }]}>
            {brand.brandName}
          </Copy>
          <View style={styles.subRow}>
            <Copy numberOfLines={1} maxFontSizeMultiplier={1.1} style={styles.cityLabel}>
              {brand.cityShort}
            </Copy>
            <View style={[styles.countDot, { backgroundColor: brand.primary }]} />
            <Copy numberOfLines={1} maxFontSizeMultiplier={1.1} style={[styles.countLabel, { color: brand.primary }]}>
              {stationCount}곳
            </Copy>
          </View>
        </View>
      </View>
      <View style={[styles.pointer, { borderTopColor: brand.primary }]} />
      <View style={[styles.anchorDot, { backgroundColor: brand.primary }]} />
    </View>
  );
}

export function BrandChip({ tenant, size = 'sm' }: { tenant: TenantId; size?: 'sm' | 'md' }) {
  const brand = brandForTenant(tenant);
  const md = size === 'md';
  return (
    <View style={[styles.brandChip, md && styles.brandChipMd, { backgroundColor: brand.softBg, borderColor: brand.primary + '44' }]}>
      <BrandEmblem brand={brand} size={md ? 22 : 18} />
      <Copy numberOfLines={1} style={[styles.brandChipText, md && styles.brandChipTextMd, { color: brand.ink }]}>
        {brand.brandName}
      </Copy>
    </View>
  );
}

const styles = StyleSheet.create({
  emblem: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoFrame: {
    backgroundColor: color.white,
    borderWidth: 1,
    borderColor: 'rgba(18, 46, 40, 0.12)',
  },
  markerWrap: {
    alignItems: 'center',
  },
  logoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: color.white,
    borderWidth: 1.8,
    borderRadius: 16,
    paddingVertical: 5,
    paddingLeft: 6,
    paddingRight: 10,
    elevation: 4,
    boxShadow: '0 4px 12px rgba(18,46,40,.18)',
  },
  logoPillCompact: {
    gap: 5,
    borderRadius: 13,
    paddingVertical: 3,
    paddingLeft: 4,
    paddingRight: 7,
  },
  logoCopy: {
    gap: 0,
  },
  brandTitle: {
    ...type.action,
    fontSize: 13.5,
    lineHeight: 17,
    letterSpacing: -0.3,
  },
  brandTitleCompact: {
    fontSize: 11.5,
    lineHeight: 14,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cityLabel: {
    ...type.caption,
    fontSize: 10.5,
    lineHeight: 14,
    color: color.muted,
  },
  countDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    opacity: 0.65,
  },
  countLabel: {
    ...type.label,
    fontSize: 10.5,
    lineHeight: 14,
    fontVariant: ['tabular-nums'],
  },
  pointer: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -1,
  },
  anchorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: color.white,
    marginTop: 1,
    elevation: 2,
  },
  brandChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 99,
    paddingVertical: 2,
    paddingLeft: 3,
    paddingRight: 8,
  },
  brandChipMd: {
    gap: 6,
    paddingVertical: 3,
    paddingLeft: 4,
    paddingRight: 10,
  },
  brandChipText: {
    ...type.label,
    fontSize: 11.5,
    lineHeight: 16,
  },
  brandChipTextMd: {
    fontSize: 13,
    lineHeight: 18,
  },
});
