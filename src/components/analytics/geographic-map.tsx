import { LocateFixed, Minus, Plus } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { geographicStates, type GeographicTerritory } from "@/lib/analytics/geography-catalog";
import { geographicFillLevel } from "@/lib/analytics/geography";
import { cn } from "@/lib/utils";

type Bounds = [west: number, north: number, east: number, south: number];
export type GeographicShape = [code: string, path: string, bounds: Bounds, label: [number, number]];
type View = [left: number, top: number, width: number, height: number];
type Point = { x: number; y: number };

const ASPECT = 760 / 478;
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const EMPTY_VIEW: View = [-2200, -750, 4700, 4000];

function fitBounds(bounds: Bounds): View {
  const [west, north, east, south] = bounds;
  const centerX = (west + east) / 2;
  const centerY = (north + south) / 2;
  const width = Math.max(east - west, (south - north) * ASPECT, 1) * 1.12;
  const height = width / ASPECT;
  return [centerX - width / 2, centerY - height / 2, width, height];
}

function boundingView(shapes: GeographicShape[]): View {
  if (!shapes.length) return EMPTY_VIEW;
  return fitBounds(
    shapes.reduce<Bounds>(
      ([west, north, east, south], [, , shape]) => [
        Math.min(west, shape[0]),
        Math.min(north, shape[1]),
        Math.max(east, shape[2]),
        Math.max(south, shape[3]),
      ],
      [Infinity, Infinity, -Infinity, -Infinity],
    ),
  );
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

interface GeographicMapProps {
  levelKey: string;
  shapes: GeographicShape[];
  scopeShape?: GeographicShape;
  cityCode: string | null;
  territories: Record<string, GeographicTerritory>;
  values: Record<string, number | null>;
  maximum: number;
  location: string;
  viewDescription: string;
  valueLabel: (value: number | null) => string;
  onDrill: (code: string) => void;
}

export function GeographicMap({
  levelKey,
  shapes,
  scopeShape,
  cityCode,
  territories,
  values,
  maximum,
  location,
  viewDescription,
  valueLabel,
  onDrill,
}: GeographicMapProps) {
  const reducedMotion = useReducedMotion();
  const patternId = useId();
  const [camera, setCamera] = useState({ levelKey, zoom: 1, x: 0, y: 0 });
  const [highlight, setHighlight] = useState<string | null>(null);
  const [keyboardCode, setKeyboardCode] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const moved = useRef(false);
  const graphic = useRef<SVGSVGElement>(null);
  const current = camera.levelKey === levelKey ? camera : { levelKey, zoom: 1, x: 0, y: 0 };
  const base = scopeShape ? fitBounds(scopeShape[2]) : boundingView(shapes);
  const width = base[2] / current.zoom;
  const height = base[3] / current.zoom;
  const view = [
    base[0] + (base[2] - width) / 2 + current.x,
    base[1] + (base[3] - height) / 2 + current.y,
    width,
    height,
  ].join(" ");
  const focusable = cityCode ? [] : shapes.filter(([code]) => code in territories);
  const activeCode = focusable.some(([code]) => code === keyboardCode)
    ? keyboardCode
    : focusable[0]?.[0];
  const hovered = highlight ? territories[highlight] : undefined;

  function zoomBy(factor: number) {
    setCamera((previous) => {
      const adjusted = previous.levelKey === levelKey ? previous : current;
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, adjusted.zoom * factor));
      return zoom === MIN_ZOOM ? { levelKey, zoom, x: 0, y: 0 } : { ...adjusted, zoom };
    });
  }

  function onMapPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (pointers.current.size === 0) moved.current = false;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size > 1) {
      moved.current = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function onMapPointerMove(event: PointerEvent<SVGSVGElement>) {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      pointers.current.set(event.pointerId, next);
      const beforeDistance = distance(before, other);
      if (beforeDistance > 0) zoomBy(distance(next, other) / beforeDistance);
      return;
    }
    if (current.zoom === 1 || (!moved.current && distance(before, next) < 5)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!moved.current) {
      moved.current = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    pointers.current.set(event.pointerId, next);
    const unitsPerPixel = Math.max(width / rect.width, height / rect.height);
    setCamera({
      ...current,
      x: Math.max(-base[2], Math.min(base[2], current.x + (before.x - next.x) * unitsPerPixel)),
      y: Math.max(-base[3], Math.min(base[3], current.y + (before.y - next.y) * unitsPerPixel)),
    });
  }

  function endMapPointer(event: PointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId);
    if (!pointers.current.size) setDragging(false);
  }

  function handleShapeKey(event: KeyboardEvent<SVGPathElement>, code: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setHighlight(null);
      onDrill(code);
      return;
    }
    const index = focusable.findIndex(([area]) => area === code);
    const offset = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1;
    if (!["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", "Home", "End"].includes(event.key))
      return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? focusable.length - 1
          : (index + offset + focusable.length) % focusable.length;
    const nextCode = focusable[next]?.[0];
    if (!nextCode) return;
    setKeyboardCode(nextCode);
    graphic.current?.querySelector<SVGPathElement>(`[data-geo-code="${nextCode}"]`)?.focus();
  }

  return (
    <div className="geo-map-viewport">
      <motion.svg
        ref={graphic}
        role="group"
        aria-label={`Mapa de ${location}. ${viewDescription}`}
        viewBox={view}
        animate={{ viewBox: view }}
        initial={false}
        transition={{ duration: reducedMotion || dragging ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "geo-map-svg",
          current.zoom > 1 && "geo-map-zoomed",
          dragging && "geo-map-dragging",
        )}
        style={{ touchAction: current.zoom > 1 ? "none" : "pan-y" }}
        onPointerDown={onMapPointerDown}
        onPointerMove={onMapPointerMove}
        onPointerUp={endMapPointer}
        onPointerCancel={endMapPointer}
        onPointerLeave={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) endMapPointer(event);
          setHighlight(null);
        }}
      >
        <defs>
          <pattern
            id={patternId}
            patternUnits="userSpaceOnUse"
            width={width / 76}
            height={width / 76}
          >
            <path
              d={`M0,${width / 76} L${width / 76},0`}
              className="geo-map-unavailable-line"
              strokeWidth="0.65"
              vectorEffect="non-scaling-stroke"
            />
          </pattern>
        </defs>
        {shapes.map(([code, path]) => {
          const territory = territories[code];
          const value = values[code] ?? null;
          const fill = geographicFillLevel(value, maximum);
          const canSelect = Boolean(territory && !cityCode);
          const currentCity = code === cityCode;
          return (
            <g key={code}>
              <path
                d={path}
                data-geo-code={code}
                fill={`var(--geo-fill-${currentCity && !fill ? "selected" : fill})`}
                fillRule="evenodd"
                className={cn(
                  "geo-map-shape",
                  canSelect && "geo-map-selectable",
                  currentCity && "geo-map-city-selected",
                )}
                role={canSelect ? "button" : undefined}
                tabIndex={canSelect ? (activeCode === code ? 0 : -1) : undefined}
                aria-label={canSelect ? `${territory?.name}, ${valueLabel(value)}` : undefined}
                onPointerEnter={territory ? () => setHighlight(code) : undefined}
                onFocus={canSelect ? () => setHighlight(code) : undefined}
                onBlur={canSelect ? () => setHighlight(null) : undefined}
                onKeyDown={canSelect ? (event) => handleShapeKey(event, code) : undefined}
                onClick={
                  canSelect
                    ? () => {
                        if (moved.current) return;
                        setHighlight(null);
                        onDrill(code);
                      }
                    : undefined
                }
                vectorEffect="non-scaling-stroke"
              />
              {fill === 0 && (
                <path
                  d={path}
                  fill={`url(#${patternId})`}
                  fillRule="evenodd"
                  pointerEvents="none"
                  aria-hidden="true"
                />
              )}
            </g>
          );
        })}
        {!cityCode && shapes.length === 27 && (
          <g aria-hidden="true" pointerEvents="none" className="geo-map-labels">
            {shapes.map(([code, , bounds, [x, y]]) => {
              const state = geographicStates[code];
              if (!state || bounds[2] - bounds[0] < width / 21) return null;
              return (
                <text key={code} x={x} y={y} fontSize={width / 51}>
                  {state.abbreviation}
                </text>
              );
            })}
          </g>
        )}
      </motion.svg>

      <div className="geo-map-tools" aria-label="Controles de zoom">
        <button
          type="button"
          title="Aproximar"
          aria-label="Aproximar"
          disabled={current.zoom >= MAX_ZOOM}
          onClick={() => zoomBy(1.36)}
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          title="Afastar"
          aria-label="Afastar"
          disabled={current.zoom <= MIN_ZOOM}
          onClick={() => zoomBy(1 / 1.36)}
        >
          <Minus aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          title="Enquadrar território"
          aria-label="Enquadrar território"
          onClick={() => setCamera({ levelKey, zoom: 1, x: 0, y: 0 })}
        >
          <LocateFixed aria-hidden="true" className="size-4" />
        </button>
      </div>

      {hovered && !dragging && (
        <div className="geo-map-tooltip" aria-hidden="true">
          <p className="font-medium leading-4">{hovered.name}</p>
          <p className="mt-0.5 tabular-nums text-muted-foreground">
            {valueLabel(values[hovered.code] ?? null)}
          </p>
        </div>
      )}
    </div>
  );
}
