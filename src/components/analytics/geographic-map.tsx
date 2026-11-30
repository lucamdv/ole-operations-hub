import { LocateFixed, Minus, Plus } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { geographicStates, type GeographicTerritory } from "@/lib/analytics/geography-catalog";
import { geographicFillLevel, geographicIntensity } from "@/lib/analytics/geography";
import {
  fitMapBounds,
  INITIAL_MAP_CAMERA,
  mapView,
  MAX_MAP_ZOOM,
  meshBounds,
  MIN_MAP_ZOOM,
  moveMapCamera,
  type GeographicShape,
  type MapCamera,
  type MapPoint,
} from "@/lib/analytics/geography-viewport";
import { cn } from "@/lib/utils";

const MOVE_THRESHOLD = 5;
const ZOOM_STEP = 1.35;
const INITIAL_VIEWPORT = { width: 760, height: 478 };
const distance = (a: MapPoint, b: MapPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: MapPoint, b: MapPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

type Callout = { code: string; x: number; y: number; keyboard: boolean };

interface GeographicMapProps {
  levelKey: string;
  shapes: GeographicShape[];
  backgroundShapes: GeographicShape[];
  scopeShape?: GeographicShape;
  cityCode: string | null;
  territories: Record<string, GeographicTerritory>;
  values: Record<string, number | null>;
  emptyTerritories: ReadonlySet<string>;
  maximum: number;
  display: "choropleth" | "intensity";
  location: string;
  valueLabel: (value: number | null, code: string) => string;
  onDrill: (code: string) => void;
}

function territoryName(territory: GeographicTerritory) {
  const uf = geographicStates[territory.code.slice(0, 2)]?.abbreviation;
  return territory.code.length > 2 && uf ? `${territory.name}, ${uf}` : territory.name;
}

export function GeographicMap({
  levelKey,
  shapes,
  backgroundShapes,
  scopeShape,
  cityCode,
  territories,
  values,
  emptyTerritories,
  maximum,
  display,
  location,
  valueLabel,
  onDrill,
}: GeographicMapProps) {
  const reducedMotion = useReducedMotion();
  const patternId = useId();
  const intensityId = useId();
  const helpId = useId();
  const [camera, setCamera] = useState(INITIAL_MAP_CAMERA);
  const [viewport, setViewport] = useState(INITIAL_VIEWPORT);
  const [highlight, setHighlight] = useState<Callout | null>(null);
  const [keyboardCode, setKeyboardCode] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const gestureCamera = useRef(INITIAL_MAP_CAMERA);
  const pointers = useRef(new Map<number, MapPoint>());
  const moved = useRef(false);
  const graphic = useRef<SVGSVGElement>(null);
  const baseBounds = useMemo(() => scopeShape?.[2] ?? meshBounds(shapes), [scopeShape, shapes]);
  const base = fitMapBounds(baseBounds, viewport.width / viewport.height, cityCode ? 1.88 : 1.13);
  const [left, top, width, height] = mapView(base, camera);
  const view = [left, top, width, height].join(" ");
  const focusable = useMemo(
    () => shapes.filter(([code]) => code in territories && code !== cityCode),
    [cityCode, shapes, territories],
  );
  const activeCode = focusable.some(([code]) => code === keyboardCode)
    ? keyboardCode
    : focusable[0]?.[0];
  const hovered = highlight && territories[highlight.code];

  useEffect(() => {
    const svg = graphic.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setViewport({ width, height });
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  function updateCamera(next: MapCamera) {
    gestureCamera.current = next;
    setCamera(next);
  }

  function zoomBy(factor: number) {
    setHighlight(null);
    updateCamera(moveMapCamera(base, gestureCamera.current, factor));
  }

  function normalized(point: MapPoint, svg: SVGSVGElement): MapPoint {
    const rect = svg.getBoundingClientRect();
    return { x: (point.x - rect.left) / rect.width, y: (point.y - rect.top) / rect.height };
  }

  function onMapPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (pointers.current.size >= 2) return;
    if (pointers.current.size === 0) moved.current = false;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      moved.current = true;
      setDragging(true);
      setHighlight(null);
      for (const pointerId of pointers.current.keys()) {
        event.currentTarget.setPointerCapture(pointerId);
      }
    }
  }

  function onMapPointerMove(event: PointerEvent<SVGSVGElement>) {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const next = { x: event.clientX, y: event.clientY };
    const svg = event.currentTarget;
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      pointers.current.set(event.pointerId, next);
      const span = distance(before, other);
      if (span > 0) {
        updateCamera(
          moveMapCamera(
            base,
            gestureCamera.current,
            distance(next, other) / span,
            normalized(midpoint(before, other), svg),
            normalized(midpoint(next, other), svg),
          ),
        );
      }
      return;
    }
    if (!moved.current && distance(before, next) < MOVE_THRESHOLD) return;
    if (!moved.current) {
      moved.current = true;
      setDragging(true);
      setHighlight(null);
      svg.setPointerCapture(event.pointerId);
    }
    pointers.current.set(event.pointerId, next);
    updateCamera(
      moveMapCamera(base, gestureCamera.current, 1, normalized(before, svg), normalized(next, svg)),
    );
  }

  function endMapPointer(event: PointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId);
    if (!pointers.current.size) setDragging(false);
  }

  function resetCamera() {
    setHighlight(null);
    updateCamera(INITIAL_MAP_CAMERA);
  }

  function onMapKey(event: KeyboardEvent<SVGSVGElement>) {
    if (event.target !== event.currentTarget) return;
    if (["+", "=", "-", "0"].includes(event.key)) {
      event.preventDefault();
      if (event.key === "0") resetCamera();
      else zoomBy(event.key === "-" ? 1 / ZOOM_STEP : ZOOM_STEP);
      return;
    }
    const delta = {
      ArrowLeft: { x: -0.19, y: 0 },
      ArrowRight: { x: 0.19, y: 0 },
      ArrowUp: { x: 0, y: -0.19 },
      ArrowDown: { x: 0, y: 0.19 },
    }[event.key];
    if (!delta) return;
    event.preventDefault();
    setHighlight(null);
    updateCamera(
      moveMapCamera(
        base,
        gestureCamera.current,
        1,
        { x: 0.5 + delta.x, y: 0.5 + delta.y },
        { x: 0.5, y: 0.5 },
      ),
    );
  }

  function handleShapeKey(event: KeyboardEvent<SVGPathElement>, code: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onDrill(code);
      return;
    }
    if (!["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", "Home", "End"].includes(event.key))
      return;
    event.preventDefault();
    const index = focusable.findIndex(([area]) => area === code);
    const offset = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1;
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

  function showTooltip(
    code: string,
    event: PointerEvent<SVGPathElement> | FocusEvent<SVGPathElement>,
  ) {
    const svg = graphic.current;
    if (!svg || pointers.current.size) return;
    const keyboard = !("pointerType" in event);
    if (!keyboard && event.pointerType === "touch") return;
    const box = keyboard ? event.currentTarget.getBoundingClientRect() : null;
    const cursor = box
      ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      : { x: (event as PointerEvent).clientX, y: (event as PointerEvent).clientY };
    const point = normalized(cursor, svg);
    setHighlight({ code, x: point.x, y: point.y, keyboard });
  }

  const ordered = cityCode
    ? [
        ...shapes.filter(([code]) => code !== cityCode),
        ...shapes.filter(([code]) => code === cityCode),
      ]
    : shapes;
  const labelSize = (11 / viewport.width) * width;
  const labelSlots: { x: number; y: number; radius: number }[] = [];
  const labels = (cityCode ? [...ordered].reverse() : ordered).flatMap(
    ([code, , bounds, [x, y]]) => {
      const territory = territories[code];
      const label = geographicStates[code]?.abbreviation ?? territory?.name;
      if (!label || (!cityCode && code.length > 2 && bounds[2] - bounds[0] < labelSize * 6))
        return [];
      const radius = Math.max(1.3, label.length * 0.26) * labelSize;
      if (
        x - radius < left ||
        x + radius > left + width ||
        y < top + labelSize ||
        y > top + height - labelSize ||
        (code !== cityCode && bounds[2] - bounds[0] < radius) ||
        labelSlots.some(
          (slot) =>
            Math.abs(slot.x - x) < slot.radius + radius && Math.abs(slot.y - y) < labelSize * 1.65,
        )
      )
        return [];
      labelSlots.push({ x, y, radius });
      return [{ code, label, x, y }];
    },
  );

  return (
    <div className="geo-map-viewport">
      <span id={helpId} className="sr-only">
        Use as setas para mover o mapa, mais e menos para ajustar o zoom, e zero para reenquadrar.
        Pressione Tab para explorar os territórios, setas para alternar e Enter para abrir.
      </span>
      <motion.svg
        ref={graphic}
        role="group"
        tabIndex={0}
        aria-label={`Mapa de ${location}`}
        aria-describedby={helpId}
        viewBox={view}
        animate={{ viewBox: view, opacity: 1 }}
        initial={reducedMotion ? false : { opacity: 0.7 }}
        transition={{ duration: reducedMotion || dragging ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
        className={cn("geo-map-svg", dragging && "geo-map-dragging")}
        data-territory={levelKey}
        onPointerDown={onMapPointerDown}
        onPointerMove={onMapPointerMove}
        onPointerUp={endMapPointer}
        onPointerCancel={endMapPointer}
        onLostPointerCapture={(event) => {
          if (event.target === event.currentTarget) endMapPointer(event);
        }}
        onPointerLeave={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) endMapPointer(event);
          if (!highlight?.keyboard) setHighlight(null);
        }}
        onKeyDown={onMapKey}
      >
        <defs>
          <radialGradient id={intensityId}>
            <stop offset="0%" stopColor="var(--geo-fill-5)" stopOpacity="0.96" />
            <stop offset="45%" stopColor="var(--geo-fill-4)" stopOpacity="0.66" />
            <stop offset="100%" stopColor="var(--geo-fill-3)" stopOpacity="0" />
          </radialGradient>
          <pattern
            id={patternId}
            patternUnits="userSpaceOnUse"
            width={labelSize * 0.65}
            height={labelSize * 0.65}
          >
            <path
              d={`M0,${labelSize * 0.65} L${labelSize * 0.65},0`}
              className="geo-map-unavailable-line"
              strokeWidth="0.65"
              vectorEffect="non-scaling-stroke"
            />
          </pattern>
        </defs>
        <g className="geo-map-background" aria-hidden="true" pointerEvents="none">
          {backgroundShapes.map(([code, path]) => (
            <path key={code} d={path} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
          ))}
        </g>
        {ordered.map(([code, path]) => {
          const territory = territories[code];
          const currentCity = code === cityCode;
          const value = values[code] ?? null;
          const confirmedEmpty = emptyTerritories.has(code);
          const contextOnly = Boolean(cityCode && !currentCity && value === null);
          const fill = geographicFillLevel(value, maximum);
          const canSelect = Boolean(territory && !currentCity);
          return (
            <g key={code}>
              <path
                d={path}
                data-geo-code={code}
                fill={
                  contextOnly || confirmedEmpty || (display === "intensity" && fill > 0)
                    ? "var(--geo-context-fill)"
                    : `var(--geo-fill-${fill})`
                }
                fillRule="evenodd"
                className={cn(
                  "geo-map-shape",
                  canSelect && "geo-map-selectable",
                  contextOnly && "geo-map-shape-context",
                  currentCity && "geo-map-city-selected",
                )}
                role={canSelect ? "button" : undefined}
                tabIndex={canSelect ? (activeCode === code ? 0 : -1) : undefined}
                aria-label={
                  territory
                    ? `${territoryName(territory)}, ${contextOnly ? "Abrir município" : valueLabel(value, code)}`
                    : undefined
                }
                onPointerEnter={territory ? (event) => showTooltip(code, event) : undefined}
                onPointerLeave={
                  territory
                    ? () => {
                        if (!highlight?.keyboard) setHighlight(null);
                      }
                    : undefined
                }
                onFocus={canSelect ? (event) => showTooltip(code, event) : undefined}
                onBlur={canSelect ? () => setHighlight(null) : undefined}
                onKeyDown={canSelect ? (event) => handleShapeKey(event, code) : undefined}
                onClick={
                  canSelect
                    ? () => {
                        if (!moved.current) onDrill(code);
                      }
                    : undefined
                }
                vectorEffect="non-scaling-stroke"
              />
              {fill === 0 && !contextOnly && !confirmedEmpty && (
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
        {display === "intensity" && (
          <g aria-hidden="true" pointerEvents="none" data-geo-intensity>
            {ordered.flatMap(([code, , , [x, y]]) => {
              const intensity = geographicIntensity(values[code] ?? null, maximum);
              return intensity > 0 ? [(
                <circle key={code} data-geo-intensity-code={code} cx={x} cy={y}
                  r={labelSize * 3.2 * intensity} fill={`url(#${intensityId})`} />
              )] : [];
            })}
          </g>
        )}
        <g aria-hidden="true" pointerEvents="none" className="geo-map-labels">
          {labels.map(({ code, label, x, y }) => (
            <text
              key={code}
              x={x}
              y={y}
              fontSize={code === cityCode ? labelSize * 1.18 : labelSize}
              className={code === cityCode ? "geo-map-label-selected" : undefined}
              strokeWidth={labelSize * 0.26}
            >
              {label}
            </text>
          ))}
        </g>
      </motion.svg>

      <div className="geo-map-tools" aria-label="Controles de zoom">
        <button
          type="button"
          title="Aproximar"
          aria-label="Aproximar"
          disabled={camera.zoom >= MAX_MAP_ZOOM}
          onClick={() => zoomBy(ZOOM_STEP)}
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          title="Afastar"
          aria-label="Afastar"
          disabled={camera.zoom <= MIN_MAP_ZOOM}
          onClick={() => zoomBy(1 / ZOOM_STEP)}
        >
          <Minus aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          title="Enquadrar território"
          aria-label="Enquadrar território"
          onClick={resetCamera}
        >
          <LocateFixed aria-hidden="true" className="size-4" />
        </button>
      </div>

      {hovered && highlight && !dragging && (
        <div
          className="geo-map-tooltip"
          aria-hidden="true"
          style={{
            left: `clamp(0.65rem, ${highlight.x * 100}%, 100% - var(--geo-tooltip-width) - 3.7rem)`,
            top: `clamp(0.65rem, ${highlight.y * 100}% + 0.65rem, 100% - 4.3rem)`,
          }}
        >
          <p className="font-medium leading-4">{territoryName(hovered)}</p>
          <p className="mt-0.5 tabular-nums text-muted-foreground">
            {cityCode && hovered.code !== cityCode
              ? "Abrir município"
              : valueLabel(values[hovered.code] ?? null, hovered.code)}
          </p>
        </div>
      )}
    </div>
  );
}
