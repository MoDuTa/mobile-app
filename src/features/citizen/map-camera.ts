import { useCallback, useMemo, useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { cancelAnimation, Easing, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

export type MapCoordinate = { latitude: number; longitude: number };
type Point = { x: number; y: number };
type Camera = Point & { zoom: number };
type Viewport = { width: number; height: number };
type Snapshot = Camera & { level: number };
export type LiveCamera = SharedValue<Camera>;
export type MapTile = { key: string; left: number; top: number };
export type TileLayer = { level: number; tiles: MapTile[] };

export const seoulCenter = { latitude: 37.5508, longitude: 126.977 };
const minZoom = 9;
const maxZoom = 18;
export const tileSize = 256;
const initialViewport = { width: 0, height: 0 };

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

export function project({ latitude, longitude }: MapCoordinate): Point {
  const sin = Math.sin(clamp(latitude, -85.0511, 85.0511) * Math.PI / 180);
  return { x: (longitude + 180) / 360, y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI) };
}

const defaultCamera = { ...project(seoulCenter), zoom: 10 };
const northwest = project({ latitude: 37.85, longitude: 126.48 });
const southeast = project({ latitude: 37.22, longitude: 127.51 });

function worldSize(zoom: number) {
  'worklet';
  return tileSize * 2 ** zoom;
}

function bound(camera: Camera): Camera {
  'worklet';
  return {
    zoom: clamp(camera.zoom, minZoom, maxZoom),
    x: clamp(camera.x, northwest.x, southeast.x),
    y: clamp(camera.y, northwest.y, southeast.y),
  };
}

function tileLevel(zoom: number, pixelRatio: number) {
  'worklet';
  return Math.round(zoom + (pixelRatio >= 2 ? 0.5 : 0));
}

function tileGrid(camera: Camera, viewport: Viewport, level: number) {
  'worklet';
  const count = 2 ** level;
  const size = worldSize(camera.zoom);
  const halfWidth = viewport.width / (2 * size);
  const halfHeight = viewport.height / (2 * size);
  return {
    firstX: Math.max(0, Math.floor((camera.x - halfWidth) * count)),
    firstY: Math.max(0, Math.floor((camera.y - halfHeight) * count)),
    lastX: Math.min(count - 1, Math.ceil((camera.x + halfWidth) * count) - 1),
    lastY: Math.min(count - 1, Math.ceil((camera.y + halfHeight) * count) - 1),
  };
}

export function visibleTiles(camera: Camera, viewport: Viewport, level: number): MapTile[] {
  if (!viewport.width || !viewport.height) return [];
  const { firstX, firstY, lastX, lastY } = tileGrid(camera, viewport, level);
  const count = 2 ** level;
  const centerX = defaultCamera.x * count;
  const centerY = defaultCamera.y * count;
  const tiles: MapTile[] = [];
  for (let y = firstY; y <= lastY; y++) {
    for (let x = firstX; x <= lastX; x++) {
      tiles.push({ key: level + '/' + x + '/' + y, left: (x - centerX) * tileSize, top: (y - centerY) * tileSize });
    }
  }
  return tiles;
}

function screenOffset(point: Point, camera: Camera) {
  'worklet';
  const size = worldSize(camera.zoom);
  return { x: (point.x - camera.x) * size, y: (point.y - camera.y) * size };
}

export function useMapOffset(camera: LiveCamera, point: Point, level?: number) {
  const { x, y } = point;
  return useAnimatedStyle(() => {
    const frame = camera.get();
    const offset = screenOffset({ x, y }, frame);
    return { transform: [
      { translateX: offset.x }, { translateY: offset.y },
      { scale: level === undefined ? 1 : 2 ** (frame.zoom - level) },
    ] };
  });
}

export function useTileOffset(camera: LiveCamera, level: number) {
  return useMapOffset(camera, defaultCamera, level);
}

export function useMapCamera(reducedMotion: boolean) {
  const { scale: pixelRatio } = useWindowDimensions();
  const [viewport, setViewport] = useState(initialViewport);
  const [frame, setFrame] = useState<{ snapshot: Snapshot; previous?: Snapshot }>(() => ({
    snapshot: { ...defaultCamera, level: tileLevel(defaultCamera.zoom, pixelRatio) },
  }));
  const viewportOnUI = useSharedValue(initialViewport);
  const live = useSharedValue<Camera>(defaultCamera);
  const lastSnapshot = useSharedValue(frame.snapshot);
  const panActive = useSharedValue(false);
  const panStart = useSharedValue<{ camera: Camera; x: number; y: number } | null>(null);
  const pinchStart = useSharedValue<{ camera: Camera; x: number; y: number; scale: number } | null>(null);
  const target = useSharedValue<Camera | null>(null);

  const commit = useCallback((next: Snapshot) => {
    setFrame((current) => ({
      snapshot: next,
      previous: next.level === current.snapshot.level ? current.previous : current.snapshot,
    }));
  }, []);

  const onLayerReady = useCallback((level: number) => {
    setFrame((current) => current.snapshot.level === level && current.previous ? { snapshot: current.snapshot } : current);
  }, []);

  // Only reconcile content after meaningful movement. Animated transforms use the live camera each frame.
  useAnimatedReaction(
    () => ({ camera: live.get(), moving: panActive.get() || !!pinchStart.get() || !!target.get() }),
    ({ camera, moving }) => {
      const old = lastSnapshot.get();
      const ideal = tileLevel(camera.zoom, pixelRatio);
      const level = moving && Math.abs(ideal - old.level) < 2 ? old.level : ideal;
      const offset = screenOffset(old, camera);
      const moved = camera.x !== old.x || camera.y !== old.y || camera.zoom !== old.zoom;
      if (!moved && level === old.level) return;
      const viewport = viewportOnUI.get();
      const lastGrid = tileGrid(old, viewport, level);
      const grid = tileGrid(camera, viewport, level);
      const newTiles = lastGrid.firstX !== grid.firstX || lastGrid.lastX !== grid.lastX
        || lastGrid.firstY !== grid.firstY || lastGrid.lastY !== grid.lastY;
      const refresh = Math.abs(offset.x) > 64 || Math.abs(offset.y) > 64 || Math.abs(camera.zoom - old.zoom) > 0.3;
      if (!moving || level !== old.level || newTiles || refresh) {
        const snapshot = { ...camera, level };
        lastSnapshot.set(snapshot);
        scheduleOnRN(commit, snapshot);
      }
    },
  );

  const pan = usePanGesture({
    minDistance: 4,
    averageTouches: true,
    onActivate: (event) => {
      'worklet';
      panActive.set(true);
      cancelAnimation(live);
      target.set(null);
      if (event.numberOfPointers === 1 && !pinchStart.get()) {
        panStart.set({ camera: live.get(), x: event.translationX, y: event.translationY });
      }
    },
    onUpdate: (event) => {
      'worklet';
      if (event.numberOfPointers !== 1 || pinchStart.get()) {
        panStart.set(null);
        return;
      }
      const start = panStart.get();
      if (!start) {
        panStart.set({ camera: live.get(), x: event.translationX, y: event.translationY });
        return;
      }
      const size = worldSize(start.camera.zoom);
      live.set(bound({
        zoom: start.camera.zoom,
        x: start.camera.x - (event.translationX - start.x) / size,
        y: start.camera.y - (event.translationY - start.y) / size,
      }));
    },
    onFinalize: () => {
      'worklet';
      panActive.set(false);
      panStart.set(null);
    },
  });

  const pinch = usePinchGesture({
    onActivate: (event) => {
      'worklet';
      const { width, height } = viewportOnUI.get();
      cancelAnimation(live);
      target.set(null);
      panStart.set(null);
      pinchStart.set({ camera: live.get(), x: event.focalX - width / 2, y: event.focalY - height / 2, scale: event.scale || 1 });
    },
    onUpdate: (event) => {
      'worklet';
      const start = pinchStart.get();
      if (!start || event.scale <= 0) return;
      const { width, height } = viewportOnUI.get();
      const zoom = clamp(start.camera.zoom + Math.log2(event.scale / start.scale), minZoom, maxZoom);
      const originalSize = worldSize(start.camera.zoom);
      const size = worldSize(zoom);
      live.set(bound({
        zoom,
        x: start.camera.x + start.x / originalSize - (event.focalX - width / 2) / size,
        y: start.camera.y + start.y / originalSize - (event.focalY - height / 2) / size,
      }));
    },
    onFinalize: () => {
      'worklet';
      pinchStart.set(null);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch);

  const moveTo = (zoomStep: number, center?: Point) => {
    scheduleOnUI((step: number, point: Point | undefined, reduce: boolean) => {
      'worklet';
      const from = target.get() ?? live.get();
      const next = bound({ ...(point ?? from), zoom: from.zoom + step });
      cancelAnimation(live);
      if (reduce) {
        target.set(null);
        live.set(next);
        return;
      }
      target.set(next);
      live.set(withTiming(next, { duration: 220, easing: Easing.out(Easing.cubic) }, (finished) => {
        if (finished) target.set(null);
      }));
    }, zoomStep, center, reducedMotion);
  };

  const tiles = useMemo(() => visibleTiles(frame.snapshot, viewport, frame.snapshot.level), [frame.snapshot, viewport]);
  const previousTiles = useMemo(() => frame.previous ? {
    level: frame.previous.level,
    tiles: visibleTiles(frame.previous, viewport, frame.previous.level),
  } : undefined, [frame.previous, viewport]);

  return {
    live,
    gesture,
    onLayout: ({ nativeEvent: { layout: { width, height } } }: LayoutChangeEvent) => {
      viewportOnUI.set({ width, height });
      setViewport((old) => old.width === width && old.height === height ? old : { width, height });
    },
    changeZoom: (step: number) => moveTo(step * 0.75),
    center: () => moveTo(0, project(seoulCenter)),
    focus: (coordinate: MapCoordinate) => moveTo(2.5, project(coordinate)),
    canZoomIn: frame.snapshot.zoom < maxZoom,
    canZoomOut: frame.snapshot.zoom > minZoom,
    level: frame.snapshot.level,
    tiles,
    previousTiles,
    onLayerReady,
    place: (coordinate: MapCoordinate) => {
      const point = project(coordinate);
      const { x, y } = screenOffset(point, frame.snapshot);
      const left = viewport.width / 2 + x;
      const top = viewport.height / 2 + y;
      // Keep near-edge pins mounted while the camera moves between snapshots.
      const visible = viewport.width > 0 && left > -64 && top > -64 && left < viewport.width + 64 && top < viewport.height + 64;
      return { left, top, visible };
    },
  };
}
