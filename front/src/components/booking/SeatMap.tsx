"use client";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Eye, RotateCcw, RotateCw, ScanLine } from "lucide-react";

interface SeatMapProps {
  capacity: number;
  occupied: number[];
  selected: number | null;
  onSelect: (seat: number) => void;
  seatColumns?: number | null;
  aisleAfter?: number | null;
  /** Shown on the bus's destination sign, e.g. "Monastir". */
  destination?: string;
  /** Shown on the rear plate. */
  registration?: string;
}

/* ---------- geometry (px, in the bus's own plane; the scene is scaled to fit) ---------- */
const WALL = 6;          // side wall thickness
const INNER_PAD = 8;     // gap between wall and seats
const SEAT_W = 42;
const SEAT_D = 48;
const SEAT_GAP = 6;
const AISLE = 30;
const ROW_GAP = 10;
const FRONT_ZONE = 96;   // driver, dashboard, front door
const REAR_ZONE = 26;
const DOOR_GAP = 46;     // standing area at the middle door
const WALL_H = 72;       // side walls, from below the floor (skirt) to the window top
const SKIRT = 14;

type Face = "top" | "front" | "back" | "left" | "right";

/**
 * A cuboid drawn with CSS 3D transforms. Its footprint is w × d on the bus floor, it rises h px
 * from elevation z. Faces: front = towards the front of the bus, back = towards the rear.
 * Orientation of each face's own content: back is upright; front is upside down; left has its
 * bottom on the left edge; right has its bottom on the right edge.
 */
function Box({ w, d, h, x = 0, y = 0, z = 0, className = "", faces = {} }: {
  w: number; d: number; h: number; x?: number; y?: number; z?: number; className?: string;
  faces?: Partial<Record<Face, ReactNode>>;
}) {
  return (
    <div className={`b3-box ${className}`} style={{ width: w, height: d, left: x, top: y, transform: `translateZ(${z}px)` }}>
      <div className="b3-face b3-top" style={{ width: w, height: d, transform: `translateZ(${h}px)` }}>{faces.top}</div>
      <div className="b3-face b3-front" style={{ width: w, height: h, top: (d - h) / 2, transform: `translateZ(${h / 2}px) rotateX(90deg) translateZ(${d / 2}px)` }}>{faces.front}</div>
      <div className="b3-face b3-back" style={{ width: w, height: h, top: (d - h) / 2, transform: `translateZ(${h / 2}px) rotateX(-90deg) translateZ(${d / 2}px)` }}>{faces.back}</div>
      <div className="b3-face b3-left" style={{ width: h, height: d, left: (w - h) / 2, transform: `translateZ(${h / 2}px) rotateY(-90deg) translateZ(${w / 2}px)` }}>{faces.left}</div>
      <div className="b3-face b3-right" style={{ width: h, height: d, left: (w - h) / 2, transform: `translateZ(${h / 2}px) rotateY(90deg) translateZ(${w / 2}px)` }}>{faces.right}</div>
    </div>
  );
}

/** A TRANSTU passenger seat: pedestal, cushion, backrest with a light headrest cover. */
function SeatModel({ number }: { number: number }) {
  return (
    <>
      <Box className="b3-seat-leg" x={14} y={14} w={14} d={12} h={13} />
      <Box className="b3-seat-cushion" x={2} y={0} w={38} d={38} z={13} h={8} faces={{ top: <span className="b3-seat-num">{number}</span> }} />
      <Box className="b3-seat-back" x={2} y={38} w={38} d={8} z={13} h={42} faces={{ back: <span className="b3-seat-num b3-seat-num-back">{number}</span> }} />
    </>
  );
}

type View = { tilt: number; spin: number };
const VIEW_TOP: View = { tilt: 0, spin: 0 };
const MAX_STAGE_HEIGHT = 600;
/** Three-quarter view on wide screens; straight down the aisle on phones, where seats must stay big. */
const view3d = (width: number): View => (width < 560 ? { tilt: 50, spin: 0 } : { tilt: 56, spin: 28 });

export function SeatMap({ capacity, occupied, selected, onSelect, seatColumns = null, aisleAfter = null, destination, registration }: SeatMapProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean; id: number } | null>(null);
  const suppressClick = useRef(false);
  const touched = useRef(false);
  const [width, setWidth] = useState(640);
  const [view, setView] = useState<View>(() => view3d(640));
  const [dragging, setDragging] = useState(false);

  // Layout: the operator's configuration, or a standard 2 + 2 city bus when it is unknown.
  const configured = seatColumns !== null && seatColumns >= 1;
  const cols = configured ? seatColumns : Math.min(4, Math.max(1, capacity));
  const aisle = configured ? aisleAfter : cols >= 3 ? Math.floor(cols / 2) : null;
  const hasAisle = aisle !== null && aisle > 0 && aisle < cols;
  const rows = Math.ceil(Math.max(capacity, 1) / cols);
  const doorRow = rows >= 5 ? Math.ceil(rows / 2) : null;
  const colX = (c: number) => WALL + INNER_PAD + c * (SEAT_W + SEAT_GAP) + (hasAisle && c >= (aisle ?? 0) ? AISLE : 0);
  const rowY = (r: number) => WALL + FRONT_ZONE + r * (SEAT_D + ROW_GAP) + (doorRow !== null && r >= doorRow ? DOOR_GAP : 0);
  const W = colX(cols - 1) + SEAT_W + INNER_PAD + WALL;
  const L = rowY(rows - 1) + SEAT_D + REAR_ZONE + WALL;
  const aisleX = hasAisle ? colX(aisle ?? 0) - AISLE : 0;
  const rightBlockX = hasAisle ? colX(aisle ?? 0) : WALL + INNER_PAD;

  // Fit the bus in the available width for the current rotation.
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const extentX = Math.abs(W * Math.cos(rad(view.spin))) + Math.abs(L * Math.sin(rad(view.spin)));
  const extentY = Math.abs(W * Math.sin(rad(view.spin))) + Math.abs(L * Math.cos(rad(view.spin)));
  const projectedHeight = extentY * Math.cos(rad(view.tilt)) + (WALL_H + 60) * Math.sin(rad(view.tilt));
  const scale = Math.max(0.3, Math.min(2.1, (width - 40) / (extentX + 30), (MAX_STAGE_HEIGHT - 90) / projectedHeight));
  const stageHeight = Math.round(scale * projectedHeight + 90);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.contentRect.width;
      setWidth(next);
      if (!touched.current) setView(view3d(next));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, view, moved: false, id: event.pointerId };
    suppressClick.current = false;
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (!state.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      state.moved = true;
      touched.current = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const tilt = event.pointerType === "touch" ? state.view.tilt : Math.min(75, Math.max(0, state.view.tilt - dy * 0.35));
    setView({ tilt, spin: state.view.spin + dx * 0.45 });
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    if (state.moved) suppressClick.current = true; // the release after a drag is not a seat click
    drag.current = null;
    setDragging(false);
  }
  function setPreset(next: View) {
    touched.current = true;
    setView(next);
  }

  if (capacity < 1) {
    return <div className="empty-state">La capacité du véhicule n&apos;est pas renseignée. La sélection de siège sera disponible après affectation d&apos;un véhicule.</div>;
  }

  const seats = Array.from({ length: capacity }, (_, index) => index + 1);
  const wheelYs = [WALL + 58, L - 74];
  const doors = [
    { y: WALL + 18, len: 64 },
    ...(doorRow !== null ? [{ y: rowY(doorRow) - DOOR_GAP - 2, len: DOOR_GAP + 4 }] : []),
  ];
  const sign = destination ? `TRANSTU ▸ ${destination}` : "TRANSTU";
  const busStyle: CSSProperties = {
    width: W,
    height: L,
    marginLeft: -W / 2,
    marginTop: -L / 2,
    transform: `scale(${scale}) rotateX(${view.tilt}deg) rotateZ(${view.spin}deg)`,
  };
  const facingCamera = `rotateZ(${-view.spin}deg) rotateX(${-view.tilt}deg)`;

  return (
    <div className="seat-map seat-map-3d">
      <div className="b3-toolbar">
        <span className="b3-hint"><ScanLine size={14} aria-hidden="true" /> Glissez pour faire tourner le bus</span>
        <div className="b3-controls" role="group" aria-label="Vue du bus">
          <button type="button" className={`b3-ctrl${view.tilt > 0 ? " is-on" : ""}`} onClick={() => setPreset(view3d(width))}><Eye size={14} aria-hidden="true" /> 3D</button>
          <button type="button" className={`b3-ctrl${view.tilt === 0 && view.spin % 360 === 0 ? " is-on" : ""}`} onClick={() => setPreset(VIEW_TOP)}>Vue de dessus</button>
          <button type="button" className="b3-ctrl b3-ctrl-icon" aria-label="Tourner vers la gauche" onClick={() => setPreset({ tilt: view.tilt || view3d(width).tilt, spin: view.spin - 45 })}><RotateCcw size={14} /></button>
          <button type="button" className="b3-ctrl b3-ctrl-icon" aria-label="Tourner vers la droite" onClick={() => setPreset({ tilt: view.tilt || view3d(width).tilt, spin: view.spin + 45 })}><RotateCw size={14} /></button>
        </div>
      </div>

      <div
        ref={stageRef}
        className={`b3-stage${dragging ? " is-dragging" : ""}`}
        style={{ height: stageHeight }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(event) => {
          if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; }
        }}
      >
        <div className="b3-bus" style={busStyle}>
          <div className="b3-shadow" style={{ width: W + 40, height: L + 30, left: -20, top: -15 }} />

          {/* floor, aisle, door areas */}
          <div className="b3-floor" style={{ width: W, height: L }}>
            {hasAisle ? <div className="b3-aisle" style={{ left: aisleX, width: AISLE, top: WALL + 40, bottom: WALL }} /> : null}
            {doors.map((door) => (
              <div key={door.y} className="b3-door-floor" style={{ left: rightBlockX, right: WALL, top: door.y, height: door.len }}><span>Porte</span></div>
            ))}
          </div>

          {/* driver area */}
          <Box className="b3-dash" x={WALL} y={WALL} w={W - 2 * WALL} d={18} h={30} />
          <Box className="b3-driver-cushion" x={colX(0)} y={WALL + 40} w={SEAT_W - 4} d={30} z={13} h={9} />
          <Box className="b3-driver-back" x={colX(0)} y={WALL + 70} w={SEAT_W - 4} d={8} z={13} h={44} />
          <div className="b3-wheel" style={{ left: colX(0) + 5, top: WALL + 22, transform: "translateZ(42px) rotateX(-55deg)" }} />

          {/* body */}
          <Box
            className="b3-wall b3-wall-l"
            x={0} y={0} w={WALL} d={L} z={-SKIRT} h={WALL_H}
            faces={{ left: wheelYs.map((y) => <i key={y} className="b3-tyre b3-tyre-l" style={{ top: y - 20 }} />) }}
          />
          <Box
            className="b3-wall b3-wall-r"
            x={W - WALL} y={0} w={WALL} d={L} z={-SKIRT} h={WALL_H}
            faces={{
              right: (
                <>
                  {wheelYs.map((y) => <i key={y} className="b3-tyre b3-tyre-r" style={{ top: y - 20 }} />)}
                  {doors.map((door) => <i key={door.y} className="b3-door" style={{ top: door.y, height: door.len }} />)}
                  <span className="b3-livery-logo">نقل تونس · TRANSTU</span>
                </>
              ),
            }}
          />
          <Box
            className="b3-wall b3-wall-front"
            x={0} y={0} w={W} d={WALL} z={-SKIRT} h={WALL_H + 30}
            faces={{
              back: (
                <div className="b3-windshield-in">
                  <div className="b3-sign">{sign}</div>
                </div>
              ),
              front: (
                <div className="b3-front-out">
                  <div className="b3-sign">{sign}</div>
                  <div className="b3-front-glass" />
                  <div className="b3-front-lights"><i /><span>TRANSTU</span><i /></div>
                </div>
              ),
            }}
          />
          <Box
            className="b3-wall b3-wall-rear"
            x={0} y={L - WALL} w={W} d={WALL} z={-SKIRT} h={40}
            faces={{
              back: (
                <div className="b3-rear-out">
                  <i className="b3-taillight" />
                  <span className="b3-plate">{registration ?? "TRANSTU"}</span>
                  <i className="b3-taillight" />
                </div>
              ),
            }}
          />

          {/* passenger seats */}
          <div className="b3-seats" role="group" aria-label="Sièges du bus, l'avant est vers le chauffeur">
            {seats.map((seat) => {
              const column = (seat - 1) % cols;
              const row = Math.floor((seat - 1) / cols);
              const state = occupied.includes(seat) ? "occupied" : selected === seat ? "selected" : "available";
              return (
                <button
                  key={seat}
                  type="button"
                  className="b3-seat"
                  data-state={state}
                  style={{ left: colX(column), top: rowY(row), width: SEAT_W, height: SEAT_D }}
                  disabled={state === "occupied"}
                  aria-pressed={state === "selected"}
                  aria-label={`Siège ${seat} — ${state === "occupied" ? "occupé" : state === "selected" ? "sélectionné" : "disponible"}`}
                  onClick={() => onSelect(seat)}
                >
                  <SeatModel number={seat} />
                  {state === "selected" ? (
                    <span className="b3-pin" style={{ transform: `translateZ(96px) ${facingCamera}` }} aria-hidden="true">N° {seat}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {!configured ? (
        <p className="hint" style={{ margin: "12px 0 0" }}>Disposition standard 2 + 2 : l&apos;exploitant n&apos;a pas renseigné le plan exact de ce véhicule, seuls les numéros de siège font foi.</p>
      ) : null}
      <div className="b3-legend">
        <span><i className="legend-dot b3-dot" /> Disponible</span>
        <span><i className="legend-dot b3-dot occupied" /> Occupé</span>
        <span><i className="legend-dot b3-dot selected" /> Votre choix</span>
      </div>
    </div>
  );
}
