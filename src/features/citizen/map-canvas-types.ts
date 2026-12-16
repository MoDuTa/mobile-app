import type { MapCoordinate } from './map-camera';
import type { LiveStation, MileageRefresh } from './station-feed';

export type MapZoomState = {
  zoom: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
};

export type MapCanvasRef = {
  zoomBy: (delta: number) => void;
  moveTo: (coordinate: MapCoordinate, zoom?: number) => void;
};

export type MapCanvasProps = {
  stations: readonly LiveStation[];
  refresh: MileageRefresh;
  selectedId?: string;
  location?: MapCoordinate;
  locationStale?: boolean;
  reducedMotion: boolean;
  onSelectStation: (stationId: string) => void;
  onClearSelection: () => void;
  onZoomStateChange: (state: MapZoomState) => void;
  onNotice?: (message?: string) => void;
};
