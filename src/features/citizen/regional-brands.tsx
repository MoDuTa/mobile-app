import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { type TenantId } from './data';
import { type MapCoordinate } from './map-camera';
import { type } from './typography';
import { color, Copy, Icon } from './ui';

type EmblemMotif =
  | 'ddareungi'
  | 'tashu'
  | 'rings'
  | 'nubija'
  | 'crown'
  | 'blossom'
  | 'wave'
  | 'leaf'
  | 'bolt'
  | 'arch'
  | 'moduta';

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
  motif: EmblemMotif;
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
    motif: 'ddareungi',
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
    motif: 'tashu',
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
    motif: 'nubija',
    nationalMarker: true,
  },
  {
    id: 'gyeongju',
    brandName: '타실라',
    cityShort: '경주',
    coordinate: { latitude: 35.839, longitude: 129.225 },
    focusZoom: 12.4,
    priority: 86,
    primary: '#B85A17',
    secondary: '#E5A93C',
    softBg: '#FDF1E4',
    ink: '#74360B',
    motif: 'crown',
    nationalMarker: true,
  },
  {
    id: 'jeonju',
    brandName: '꽃싱이',
    cityShort: '전주',
    coordinate: { latitude: 35.834, longitude: 127.147 },
    focusZoom: 12.4,
    priority: 82,
    primary: '#D44274',
    secondary: '#F59AB9',
    softBg: '#FCEBF1',
    ink: '#871E45',
    motif: 'blossom',
    nationalMarker: true,
  },
  {
    id: 'yeosu',
    brandName: '여수랑',
    cityShort: '여수',
    coordinate: { latitude: 34.749, longitude: 127.72 },
    focusZoom: 12.3,
    priority: 79,
    primary: '#0277BD',
    secondary: '#26C6DA',
    softBg: '#E5F4FC',
    ink: '#034B77',
    motif: 'wave',
    nationalMarker: true,
  },
  {
    id: 'wonju',
    brandName: 'e바퀴로',
    cityShort: '원주',
    coordinate: { latitude: 37.343, longitude: 127.948 },
    focusZoom: 12.2,
    priority: 76,
    primary: '#00838F',
    secondary: '#43A047',
    softBg: '#E4F5F7',
    ink: '#045058',
    motif: 'bolt',
    nationalMarker: true,
  },
  {
    id: 'boryeong',
    brandName: '달려보령',
    cityShort: '보령',
    coordinate: { latitude: 36.324, longitude: 126.555 },
    focusZoom: 12.1,
    priority: 72,
    primary: '#1565C0',
    secondary: '#4FC3F7',
    softBg: '#E8F1FC',
    ink: '#0C3D7A',
    motif: 'wave',
    nationalMarker: true,
  },
  {
    id: 'gijang',
    brandName: '타반나',
    cityShort: '기장',
    coordinate: { latitude: 35.236, longitude: 129.22 },
    focusZoom: 12.2,
    priority: 68,
    primary: '#00796B',
    secondary: '#4DB6AC',
    softBg: '#E4F4F2',
    ink: '#044C43',
    motif: 'wave',
    nationalMarker: true,
  },
  {
    id: 'sejong',
    brandName: '어울링',
    cityShort: '세종',
    coordinate: { latitude: 36.489, longitude: 127.276 },
    focusZoom: 12.4,
    priority: 66,
    primary: '#00897B',
    secondary: '#1E5AA8',
    softBg: '#E5F5F3',
    ink: '#05544B',
    motif: 'rings',
    nationalMarker: true,
  },
  {
    id: 'suncheon',
    brandName: '온누리',
    cityShort: '순천',
    coordinate: { latitude: 34.945, longitude: 127.512 },
    focusZoom: 12.4,
    priority: 62,
    primary: '#2E7D32',
    secondary: '#C9971A',
    softBg: '#EAF5EB',
    ink: '#1A4E1D',
    motif: 'leaf',
    nationalMarker: true,
  },
  {
    id: 'gimhae',
    brandName: '타고가야',
    cityShort: '김해',
    coordinate: { latitude: 35.241, longitude: 128.871 },
    focusZoom: 12.5,
    priority: 58,
    primary: '#6A3E9B',
    secondary: '#D9A026',
    softBg: '#F2ECF9',
    ink: '#45236B',
    motif: 'arch',
    nationalMarker: true,
  },
  {
    id: 'naepo',
    brandName: '내포씽',
    cityShort: '내포',
    coordinate: { latitude: 36.656, longitude: 126.668 },
    focusZoom: 13.0,
    priority: 55,
    primary: '#E05A00',
    secondary: '#FFA726',
    softBg: '#FEF0E4',
    ink: '#8C3700',
    motif: 'arch',
    nationalMarker: true,
  },
  {
    id: 'gongju',
    brandName: '백제씽씽',
    cityShort: '공주',
    coordinate: { latitude: 36.467, longitude: 127.125 },
    focusZoom: 13.0,
    priority: 52,
    primary: '#9C5A1E',
    secondary: '#D99B26',
    softBg: '#F8EFE6',
    ink: '#63370E',
    motif: 'arch',
    nationalMarker: true,
  },
  {
    id: 'buyeo',
    brandName: '백제씽씽',
    cityShort: '부여',
    coordinate: { latitude: 36.279, longitude: 126.912 },
    focusZoom: 12.8,
    priority: 50,
    primary: '#8D4E2A',
    secondary: '#D97B8A',
    softBg: '#F7EEEA',
    ink: '#5A3017',
    motif: 'arch',
    nationalMarker: true,
  },
  {
    id: 'geochang',
    brandName: '그린씽',
    cityShort: '거창',
    coordinate: { latitude: 35.671, longitude: 127.936 },
    focusZoom: 12.2,
    priority: 48,
    primary: '#388E3C',
    secondary: '#81C784',
    softBg: '#EBF6EC',
    ink: '#1F5922',
    motif: 'leaf',
    nationalMarker: true,
  },
  {
    id: 'haman',
    brandName: '아라씽씽',
    cityShort: '함안',
    coordinate: { latitude: 35.269, longitude: 128.405 },
    focusZoom: 13.0,
    priority: 45,
    primary: '#AD1457',
    secondary: '#F06292',
    softBg: '#FCEAF2',
    ink: '#6E0A36',
    motif: 'blossom',
    nationalMarker: true,
  },
  {
    id: 'demo',
    brandName: '모두타 체험',
    cityShort: '한빛시',
    coordinate: { latitude: 37.551, longitude: 126.988 },
    focusZoom: 11.8,
    priority: 10,
    primary: color.accent,
    secondary: '#5DB89E',
    softBg: color.soft,
    ink: color.ink,
    motif: 'moduta',
    nationalMarker: false,
  },
];

export const nationalBrands = regionalBrands.filter((brand) => brand.nationalMarker);

export function brandForTenant(id: TenantId): RegionalBrand {
  return regionalBrands.find((brand) => brand.id === id) ?? regionalBrands[regionalBrands.length - 1];
}

export function BrandEmblem({ brand, size = 28 }: { brand: RegionalBrand; size?: number }) {
  const iconSize = Math.round(size * 0.56);
  const radius = Math.round(size * 0.34);

  if (brand.motif === 'moduta') {
    return (
      <View style={[styles.emblem, { width: size, height: size, borderRadius: radius, backgroundColor: brand.primary }]}>
        <Image
          source={require('@/assets/citizen/moduta-github.png')}
          style={{ width: size - 4, height: size - 4, borderRadius: Math.max(4, radius - 2) }}
          contentFit="contain"
        />
      </View>
    );
  }

  return (
    <View style={[styles.emblem, { width: size, height: size, borderRadius: radius, backgroundColor: brand.primary }]}>
      {brand.motif === 'ddareungi' ? (
        <View style={[styles.ddareungiArc, { borderColor: brand.secondary }]} />
      ) : null}
      {brand.motif === 'tashu' ? (
        <View style={[styles.tashuStripe, { backgroundColor: brand.secondary }]} />
      ) : null}
      {brand.motif === 'rings' || brand.motif === 'nubija' ? (
        <View style={[styles.dualRing, { borderColor: brand.secondary }]} />
      ) : null}
      {brand.motif === 'wave' ? (
        <View style={[styles.waveBar, { backgroundColor: brand.secondary }]} />
      ) : null}
      {brand.motif === 'crown' ? (
        <View style={[styles.crownDot, { backgroundColor: brand.secondary }]} />
      ) : null}
      {brand.motif === 'blossom' ? (
        <View style={[styles.petalRing, { borderColor: brand.secondary }]} />
      ) : null}
      {brand.motif === 'leaf' ? (
        <View style={[styles.leafCorner, { backgroundColor: brand.secondary }]} />
      ) : null}
      {brand.motif === 'arch' ? (
        <View style={[styles.archRing, { borderColor: brand.secondary }]} />
      ) : null}
      <Icon name={brand.motif === 'bolt' ? 'bolt' : 'bike'} size={iconSize} tint={color.white} />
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
        <BrandEmblem brand={brand} size={compact ? 24 : 30} />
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
  ddareungiArc: {
    position: 'absolute',
    width: '130%',
    height: '130%',
    borderRadius: 99,
    borderWidth: 2,
    top: '45%',
    opacity: 0.45,
  },
  tashuStripe: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: '68%',
    height: '58%',
    transform: [{ rotate: '-28deg' }],
    opacity: 0.85,
  },
  dualRing: {
    position: 'absolute',
    width: '86%',
    height: '86%',
    borderRadius: 99,
    borderWidth: 2,
    opacity: 0.72,
  },
  waveBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '28%',
    opacity: 0.65,
  },
  crownDot: {
    position: 'absolute',
    top: 2,
    width: 6,
    height: 3,
    borderRadius: 2,
    opacity: 0.9,
  },
  petalRing: {
    position: 'absolute',
    inset: 2,
    borderRadius: 99,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    opacity: 0.75,
  },
  leafCorner: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 12,
    height: 12,
    borderRadius: 6,
    opacity: 0.75,
  },
  archRing: {
    position: 'absolute',
    bottom: -6,
    width: '90%',
    height: '75%',
    borderRadius: 99,
    borderWidth: 2,
    opacity: 0.55,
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
    borderRadius: 14,
    paddingVertical: 4,
    paddingLeft: 5,
    paddingRight: 8,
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
    fontSize: 12,
    lineHeight: 15,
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
