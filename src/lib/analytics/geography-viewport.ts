export type MapBounds = [west: number, north: number, east: number, south: number];
export type MapView = [left: number, top: number, width: number, height: number];
export type GeographicShape = [
  code: string,
  path: string,
  bounds: MapBounds,
  label: [number, number],
];
export type MapPoint = { x: number; y: number };
export type MapCamera = MapPoint & { zoom: number };

export const MIN_MAP_ZOOM = 0.78;
export const MAX_MAP_ZOOM = 7;
export const INITIAL_MAP_CAMERA: MapCamera = { x: 0, y: 0, zoom: 1 };
export const MAP_CENTER: MapPoint = { x: 0.5, y: 0.5 };

export function meshBounds(shapes: readonly GeographicShape[]): MapBounds {
  if (shapes.length === 0) return [-2200, -750, 2500, 3250];
  return shapes.reduce<MapBounds>(
    ([west, north, east, south], [, , bounds]) => [
      Math.min(west, bounds[0]),
      Math.min(north, bounds[1]),
      Math.max(east, bounds[2]),
      Math.max(south, bounds[3]),
    ],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
}

export function municipalContextBounds([west, north, east, south]: MapBounds): MapBounds {
  // A fixed envelope makes the available mesh independent of zoom, value and filter changes.
  const margin = Math.max(east - west, south - north, 1) * 1.45;
  return [west - margin, north - margin, east + margin, south + margin];
}

export function shapesInBounds(shapes: readonly GeographicShape[], bounds: MapBounds) {
  return shapes.filter(
    ([, , [west, north, east, south]]) =>
      west <= bounds[2] && east >= bounds[0] && north <= bounds[3] && south >= bounds[1],
  );
}

export function fitMapBounds(
  [west, north, east, south]: MapBounds,
  aspect: number,
  padding: number,
): MapView {
  const width = Math.max(east - west, (south - north) * aspect, 1) * padding;
  const height = width / aspect;
  return [(west + east - width) / 2, (north + south - height) / 2, width, height];
}

export function mapView(base: MapView, { x, y, zoom }: MapCamera): MapView {
  const [left, top, baseWidth, baseHeight] = base;
  const width = baseWidth / zoom;
  const height = baseHeight / zoom;
  return [left + (baseWidth - width) / 2 + x, top + (baseHeight - height) / 2 + y, width, height];
}

export function moveMapCamera(
  base: MapView,
  current: MapCamera,
  factor: number,
  anchor = MAP_CENTER,
  nextAnchor = anchor,
): MapCamera {
  const zoom = Math.min(MAX_MAP_ZOOM, Math.max(MIN_MAP_ZOOM, current.zoom * factor));
  const [, , width, height] = base;
  const x = current.x + width * ((anchor.x - 0.5) / current.zoom - (nextAnchor.x - 0.5) / zoom);
  const y = current.y + height * ((anchor.y - 0.5) / current.zoom - (nextAnchor.y - 0.5) / zoom);
  return {
    zoom,
    x: Math.max(-width * 0.5, Math.min(width * 0.5, x)),
    y: Math.max(-height * 0.5, Math.min(height * 0.5, y)),
  };
}
