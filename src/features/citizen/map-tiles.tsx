import { Image } from 'expo-image';
import { memo, useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { tileSize, useTileOffset, type LiveCamera, type MapTile, type TileLayer } from './map-camera';
import { color, Copy, Icon } from './ui';
import { type } from './typography';

const headers = Platform.OS === 'web' ? undefined : {
  'User-Agent': 'MoDuTaMobile/1.0 (+https://github.com/MoDuTa/mobile-app)',
};

type TileStatus = 'loaded' | 'failed';
type ReportStatus = (key: string, status: TileStatus) => void;

const TileImage = memo(function TileImage({ id, left, top, report }: {
  id: string; left: number; top: number; report: ReportStatus;
}) {
  return (
    <Image source={{ uri: 'https://xdworld.vworld.kr/2d/Base/service/' + id + '.png', headers }}
      style={[styles.tile, { left, top }]} contentFit="fill" allowDownscaling={false} cachePolicy="memory-disk" accessible={false}
      onError={() => report(id, 'failed')} onLoad={() => report(id, 'loaded')} />
  );
});

const MapTileLayer = memo(function MapTileLayer({ camera, level, tiles, attempt, report }: TileLayer & {
  camera: LiveCamera; attempt: number; report: ReportStatus;
}) {
  const offset = useTileOffset(camera, level);
  return (
    <Animated.View pointerEvents="none" style={[styles.origin, offset]}>
      {tiles.map(({ key, left, top }) => (
        <TileImage key={attempt + ':' + key} id={key} left={left} top={top} report={report} />
      ))}
    </Animated.View>
  );
});

export const MapTiles = memo(function MapTiles({ camera, level, tiles, previous, onReady }: {
  camera: LiveCamera; level: number; tiles: MapTile[]; previous?: TileLayer; onReady: (level: number) => void;
}) {
  const [results, setResults] = useState<ReadonlyMap<string, TileStatus>>(() => new Map());
  const [attempt, setAttempt] = useState(0);
  const allFailed = tiles.length > 0 && tiles.every(({ key }) => results.get(key) === 'failed');
  const allLoaded = tiles.length > 0 && tiles.every(({ key }) => results.get(key) === 'loaded');

  const report = useCallback<ReportStatus>((key, status) => {
    setResults((current) => {
      if (current.get(key) === status) return current;
      const next = new Map(current);
      next.set(key, status);
      const oldest = next.keys().next().value;
      if (next.size > 256 && oldest) next.delete(oldest);
      return next;
    });
  }, []);

  useEffect(() => {
    if (allLoaded && previous) onReady(level);
  }, [allLoaded, level, onReady, previous]);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.surface]}>
        {previous ? <MapTileLayer key={previous.level} {...previous} camera={camera} attempt={attempt} report={report} /> : null}
        <MapTileLayer key={level} level={level} tiles={tiles} camera={camera} attempt={attempt} report={report} />
      </View>
      {allFailed ? <View pointerEvents="box-none" style={styles.errorPosition}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="지도 배경 다시 불러오기"
          activeOpacity={0.8} style={styles.retry}
          onPress={() => { setResults(new Map()); setAttempt((value) => value + 1); }}>
          <Icon name="map" size={18} />
          <Copy style={styles.retryText}>지도 배경 다시 불러오기</Copy>
        </TouchableOpacity>
      </View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  surface: { opacity: 0.96 },
  origin: { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 },
  tile: { position: 'absolute', width: tileSize + 0.25, height: tileSize + 0.25 },
  errorPosition: { position: 'absolute', top: '21%', left: 16, right: 16, alignItems: 'center' },
  retry: { minHeight: 44, borderRadius: 12, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, paddingHorizontal: 12, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 6 },
  retryText: { ...type.caption, color: color.accent, flexShrink: 1 },
});
