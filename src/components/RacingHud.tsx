import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Flame,
  Fuel,
  Ghost,
  Lightbulb,
  Pause,
  Play,
  Power,
  RotateCcw,
  Snowflake,
  Video,
  Volume2,
} from 'lucide-react';
import {
  FUEL_PUMPS,
  IDLE_RPM,
  TIRE_COMPOUNDS,
  type FuelPumpType,
  type TelemetryData,
  type TireCompound,
  type TrackSurfaceType,
} from '../types/game';
import { formatRaceTimeMs } from '../utils/leaderboard';

interface RacingHudProps {
  telemetry: TelemetryData;
  isPointToPoint?: boolean;
  isHighwayMode?: boolean;
  onSelectPump: (pump: FuelPumpType) => void;
  onSelectTire: (compound: TireCompound) => void;
  onTogglePause: () => void;
  onExitToGarage: () => void;
  onToggleTransmission: () => void;
  onShiftUp: () => void;
  onShiftDown: () => void;
  onToggleHeadlights: () => void;
  onToggleHazards: () => void;
  onToggleWipers: () => void;
  onToggleIgnition: () => void;
  onToggleAc: () => void;
  onSetHorn: (active: boolean) => void;
  onSetBoost: (active: boolean) => void;
  onSetThrottle: (active: boolean) => void;
  onSetBrake: (active: boolean) => void;
  onSetSteer: (steer: number | null) => void;
  onToggleGhost: () => void;
  onCycleCamera: () => void;
  onResetCar: () => void;
}

function formatGhostDelta(deltaMs: number): string {
  const sign = deltaMs <= 0 ? '-' : '+';
  const secs = (Math.abs(deltaMs) / 1000).toFixed(2);
  return `${sign}${secs}s`;
}

function formatSurfaceLabel(surface: TrackSurfaceType): string {
  if (surface === 'curb') return 'Rumble Curb';
  if (surface === 'offtrack') return 'Off-Track';
  if (surface === 'pit_apron') return 'Pit Apron';
  return 'Asphalt';
}

const SPEEDO_MAX_KMH = 320;
const SPEEDO_RADIUS = 50;
const SPEEDO_CX = 66;
const SPEEDO_CY = 66;
const SPEEDO_START_DEG = -225;
const SPEEDO_SWEEP_DEG = 270;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const FROSTED_CIRCLE_BASE =
  'relative flex items-center justify-center rounded-full backdrop-blur-md border transition-all duration-150 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

export function RacingHud({
  telemetry,
  isPointToPoint = false,
  isHighwayMode = false,
  onSelectPump,
  onSelectTire,
  onTogglePause,
  onExitToGarage,
  onToggleTransmission,
  onShiftUp,
  onShiftDown,
  onToggleHeadlights,
  onToggleHazards,
  onToggleWipers,
  onToggleIgnition,
  onToggleAc,
  onSetHorn,
  onSetBoost,
  onSetThrottle,
  onSetBrake,
  onSetSteer,
  onToggleGhost,
  onCycleCamera,
  onResetCar,
}: RacingHudProps) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const [wheelDragging, setWheelDragging] = useState(false);

  const activePumpSpec = FUEL_PUMPS[telemetry.activePump];
  const activeTireSpec = TIRE_COMPOUNDS[telemetry.activeTireCompound];
  const rpmSpan = Math.max(1000, telemetry.redlineRpm - IDLE_RPM);
  const rpmPct = telemetry.ignitionOn
    ? Math.min(100, Math.max(0, ((telemetry.rpm - IDLE_RPM) / rpmSpan) * 100))
    : 0;

  const gearLabel = !telemetry.ignitionOn
    ? 'N'
    : telemetry.gear === 0
      ? 'R'
      : telemetry.transmission === 'auto'
        ? `A${telemetry.gear}`
        : `${telemetry.gear}`;

  const driveDisplay = !telemetry.ignitionOn
    ? 'N'
    : telemetry.gear === 0
      ? 'R'
      : telemetry.transmission === 'auto'
        ? `D${telemetry.gear}`
        : `${telemetry.gear}`;

  const speedNorm = Math.min(1, Math.max(0, telemetry.speedKmh / SPEEDO_MAX_KMH));
  const needleDeg = SPEEDO_START_DEG + speedNorm * SPEEDO_SWEEP_DEG;
  const needleTip = polarToCartesian(SPEEDO_CX, SPEEDO_CY, SPEEDO_RADIUS - 8, needleDeg);
  const needleTail = polarToCartesian(SPEEDO_CX, SPEEDO_CY, 9, needleDeg + 180);
  const activeSpeedArc =
    speedNorm > 0.01
      ? describeArc(
          SPEEDO_CX,
          SPEEDO_CY,
          SPEEDO_RADIUS,
          SPEEDO_START_DEG,
          SPEEDO_START_DEG + speedNorm * SPEEDO_SWEEP_DEG,
        )
      : '';

  const mapX = (nx: number) => nx * 42 + 50;
  const mapY = (nz: number) => (isPointToPoint ? 50 - nz * 42 : nz * 42 + 50);

  const outlinePoints = telemetry.trackOutlineNorm
    .map((pt) => `${mapX(pt.x).toFixed(1)},${mapY(pt.z).toFixed(1)}`)
    .join(' ');

  const straightStartPt =
    isPointToPoint && telemetry.trackOutlineNorm.length > 0
      ? telemetry.trackOutlineNorm[0]
      : null;
  const straightEndPt =
    isPointToPoint && telemetry.trackOutlineNorm.length > 1
      ? telemetry.trackOutlineNorm[telemetry.trackOutlineNorm.length - 1]
      : null;
  const pitXSvg = mapX(telemetry.pitPositionNorm.x);
  const pitYSvg = mapY(telemetry.pitPositionNorm.z);
  const trackCenterXSvg = straightStartPt ? mapX(straightStartPt.x) : 50;
  const showHighwayStats = isHighwayMode || telemetry.isHighwayMode;

  const steerWheelDeg = -(telemetry.steerAngleRad / 0.46) * 115;
  const isSteeringActive = Math.abs(telemetry.steerAngleRad) > 0.035 || wheelDragging;
  const steerDirection =
    telemetry.steerAngleRad > 0.04
      ? 'LEFT'
      : telemetry.steerAngleRad < -0.04
        ? 'RIGHT'
        : 'CTR';

  const updateWheelSteerFromPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const dx = e.clientX - centerX;
    const maxRadius = Math.max(24, rect.width * 0.48);
    const normalized = Math.max(-1, Math.min(1, -dx / maxRadius));
    onSetSteer(normalized);
  };

  const handleWheelPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setWheelDragging(true);
    updateWheelSteerFromPointer(e);
  };

  const handleWheelPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!wheelDragging) return;
    updateWheelSteerFromPointer(e);
  };

  const handleWheelPointerEnd = () => {
    if (!wheelDragging) return;
    setWheelDragging(false);
    onSetSteer(null);
  };

  const signalRedOn =
    (telemetry.phase === 'countdown' && telemetry.countdownValue >= 2) ||
    !telemetry.ignitionOn ||
    telemetry.fuelWarning;
  const signalAmberOn =
    (telemetry.phase === 'countdown' && telemetry.countdownValue === 1) ||
    telemetry.phase === 'pitting' ||
    telemetry.tireWarning ||
    telemetry.hazardsOn;
  const signalGreenOn = telemetry.phase === 'racing' && telemetry.ignitionOn && !telemetry.isPaused;

  const cameraShortCode =
    telemetry.cameraPreset === 'chase'
      ? 'CHS'
      : telemetry.cameraPreset === 'hood'
        ? 'HOD'
        : telemetry.cameraPreset === 'cockpit'
          ? 'CKP'
          : telemetry.cameraPreset === 'cinematic'
            ? 'CIN'
            : 'FAR';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* 1. TOP-LEFT: Frosted Circular Pause Button + Compact Telemetry Strip */}
      <div className="absolute top-16 left-5 flex items-start gap-3">
        <button
          type="button"
          onClick={onTogglePause}
          title="Pause / Resume (Esc or P)"
          aria-label={telemetry.isPaused ? 'Resume Race (Esc or P)' : 'Pause Race (Esc or P)'}
          className={`pointer-events-auto w-12 h-12 shrink-0 ${FROSTED_CIRCLE_BASE} ${
            telemetry.isPaused
              ? 'bg-amber-400/30 border-amber-300 text-amber-200 shadow-[0_0_18px_rgba(245,158,11,0.35)]'
              : 'bg-slate-950/55 border-white/20 text-white hover:bg-slate-900/75 hover:border-white/35'
          }`}
        >
          {telemetry.isPaused ? (
            <Play className="w-5 h-5 translate-x-0.5" />
          ) : (
            <Pause className="w-5 h-5" />
          )}
          <span className="absolute -bottom-2 px-1.5 py-0.5 rounded bg-slate-950/90 border border-white/20 text-[8px] font-mono-tabular font-bold text-slate-200 leading-none whitespace-nowrap">
            ESC / P
          </span>
        </button>

        {/* Compact Frosted Telemetry Readout */}
        <div className="bg-slate-950/50 backdrop-blur-md border border-white/15 rounded-2xl px-3.5 py-2 flex items-center gap-4">
          <div>
            <div className="text-[10px] text-slate-400">Pos</div>
            <div className="font-display text-lg font-bold text-white font-mono-tabular leading-tight">
              {telemetry.position}
              <span className="text-xs text-slate-400 font-normal">/{telemetry.totalCars}</span>
            </div>
          </div>

          <div className="h-7 w-px bg-white/10" />

          <div>
            <div className="text-[10px] text-slate-400">
              {showHighwayStats ? 'Highway' : isPointToPoint ? 'Sprint' : 'Lap'}
            </div>
            <div className="font-display text-lg font-bold text-amber-400 font-mono-tabular leading-tight">
              {isPointToPoint ? (
                <>
                  {telemetry.sprintProgressPct}%
                  <span className="text-[11px] text-slate-400 font-normal ml-1">
                    {telemetry.distanceRemainingM}m
                  </span>
                </>
              ) : (
                <>
                  {telemetry.lap}
                  <span className="text-xs text-slate-400 font-normal">/{telemetry.totalLaps}</span>
                </>
              )}
            </div>
          </div>

          <div className="h-7 w-px bg-white/10" />

          <div>
            <div className="text-[10px] text-slate-400">Time · Best</div>
            <div className="font-mono-tabular text-xs text-slate-100 leading-tight">
              {formatRaceTimeMs(telemetry.raceTimeMs)}
              <span className="text-emerald-400 ml-1.5">
                {formatRaceTimeMs(telemetry.bestLapMs)}
              </span>
            </div>
            {telemetry.ghostEnabled && (
              <div
                className={`font-mono-tabular text-[10px] ${
                  telemetry.ghostDeltaMs === null
                    ? 'text-slate-400'
                    : telemetry.ghostDeltaMs <= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                }`}
              >
                Ghost:{' '}
                {telemetry.ghostActive
                  ? telemetry.ghostDeltaMs !== null
                    ? formatGhostDelta(telemetry.ghostDeltaMs)
                    : '0.00s'
                  : 'Recording'}
              </div>
            )}
          </div>

          <div className="h-7 w-px bg-white/10" />

          <div>
            <div className="text-[10px] text-slate-400">Score</div>
            <div className="font-mono-tabular text-lg font-bold text-cyan-300 leading-tight">
              {telemetry.liveScore.toLocaleString()}
            </div>
          </div>

          {showHighwayStats && (
            <>
              <div className="h-7 w-px bg-white/10" />
              <div>
                <div className="text-[10px] text-sky-300">Near-Miss</div>
                <div className="font-mono-tabular text-xs font-semibold text-emerald-300 leading-tight">
                  {telemetry.nearMissCount} · x{telemetry.nearMissMultiplier.toFixed(1)}
                  <span className="text-sky-300 ml-1">+{telemetry.nearMissBonusScore}</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* 1. TOP-RIGHT: Compact Minimap + Vertical Traffic Signal Badge & Circular Quick Actions */}
      <div className="absolute top-16 right-5 flex items-start gap-2.5">
        <div className="bg-slate-950/48 backdrop-blur-md border border-white/15 rounded-2xl p-2.5 w-36">
          <div className="flex items-center justify-between text-[10px] text-slate-300 mb-1">
            <span>
              {showHighwayStats ? 'Highway Map' : isPointToPoint ? 'Sprint Map' : 'Circuit Map'}
            </span>
            <span className="text-amber-400 font-medium">Pit</span>
          </div>
          <svg viewBox="0 0 100 100" className="w-full h-24">
            {outlinePoints &&
              (isPointToPoint ? (
                <>
                  <polyline
                    points={`${trackCenterXSvg.toFixed(1)},${(pitYSvg + 12).toFixed(1)} ${pitXSvg.toFixed(1)},${(pitYSvg + 7).toFixed(1)} ${pitXSvg.toFixed(1)},${(pitYSvg - 7).toFixed(1)} ${trackCenterXSvg.toFixed(1)},${(pitYSvg - 12).toFixed(1)}`}
                    fill="none"
                    stroke="rgba(245,158,11,0.45)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={outlinePoints}
                    fill="none"
                    stroke="rgba(148,163,184,0.65)"
                    strokeWidth="6"
                    strokeLinecap="butt"
                  />
                  <polyline
                    points={outlinePoints}
                    fill="none"
                    stroke="rgba(248,250,252,0.55)"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                  />
                  {straightStartPt && (
                    <line
                      x1={mapX(straightStartPt.x) - 7}
                      y1={mapY(straightStartPt.z)}
                      x2={mapX(straightStartPt.x) + 7}
                      y2={mapY(straightStartPt.z)}
                      stroke="#10B981"
                      strokeWidth="2.2"
                    />
                  )}
                  {straightEndPt && (
                    <line
                      x1={mapX(straightEndPt.x) - 7}
                      y1={mapY(straightEndPt.z)}
                      x2={mapX(straightEndPt.x) + 7}
                      y2={mapY(straightEndPt.z)}
                      stroke="#F59E0B"
                      strokeWidth="2.2"
                    />
                  )}
                </>
              ) : (
                <polygon
                  points={outlinePoints}
                  fill="none"
                  stroke="rgba(148,163,184,0.45)"
                  strokeWidth="4.5"
                  strokeLinejoin="round"
                />
              ))}
            <rect
              x={pitXSvg - 3}
              y={pitYSvg - 6}
              width="6"
              height="12"
              rx="1.5"
              fill="#F59E0B"
              opacity="0.9"
            />
            {telemetry.minimapBlips.map((blip) => (
              <circle
                key={blip.id}
                cx={mapX(blip.x)}
                cy={mapY(blip.z)}
                r={blip.isPlayer ? 4.4 : blip.isGhost ? 3.8 : 2.6}
                fill={blip.isGhost ? 'rgba(56,189,248,0.28)' : blip.isPlayer ? '#F8FAFC' : blip.color}
                stroke={blip.isGhost ? '#38BDF8' : blip.isPlayer ? '#F59E0B' : '#0F172A'}
                strokeWidth={blip.isPlayer || blip.isGhost ? 1.6 : 0.9}
              />
            ))}
          </svg>
        </div>

        {/* Vertical Traffic Signal Badge + Circular Action Stack */}
        <div className="pointer-events-auto flex flex-col items-center gap-2.5">
          <div
            title={
              signalRedOn
                ? 'Signal: Stop / Warning'
                : signalAmberOn
                  ? 'Signal: Caution / Pit'
                  : 'Signal: Clear / Go'
            }
            className="w-10 py-1.5 rounded-full bg-slate-950/65 backdrop-blur-md border border-white/20 flex flex-col items-center gap-1 shadow-lg"
          >
            <span
              className={`w-3 h-3 rounded-full transition-all ${
                signalRedOn
                  ? 'bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.9)]'
                  : 'bg-red-950/70 border border-red-900/50'
              }`}
            />
            <span
              className={`w-3 h-3 rounded-full transition-all ${
                signalAmberOn
                  ? 'bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.9)]'
                  : 'bg-amber-950/70 border border-amber-900/50'
              }`}
            />
            <span
              className={`w-3 h-3 rounded-full transition-all ${
                signalGreenOn
                  ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
                  : 'bg-emerald-950/70 border border-emerald-900/50'
              }`}
            />
          </div>

          {/* Nitro / Boost [SHIFT] */}
          <button
            type="button"
            onPointerDown={() => onSetBoost(true)}
            onPointerUp={() => onSetBoost(false)}
            onPointerLeave={() => onSetBoost(false)}
            onPointerCancel={() => onSetBoost(false)}
            title={`Hold for Twin-Exhaust Nitro Boost [SHIFT] · ${activePumpSpec.nitroEnabled ? `${telemetry.nitroPct}%` : 'Switch to 102/E85 in Pit'}`}
            aria-label="Nitro Boost [SHIFT]"
            className={`w-11 h-11 flex-col ${FROSTED_CIRCLE_BASE} ${
              telemetry.isBoosting
                ? 'bg-sky-500/35 border-sky-300 text-sky-200 shadow-[0_0_18px_rgba(56,189,248,0.55)]'
                : activePumpSpec.nitroEnabled
                  ? 'bg-slate-950/55 border-white/20 text-amber-300 hover:bg-slate-900/80 hover:border-sky-400/60'
                  : 'bg-slate-950/40 border-white/10 text-slate-500'
            }`}
          >
            <Flame className="w-4 h-4 -translate-y-0.5" />
            <span className="text-[7px] font-mono-tabular font-bold leading-none">
              {activePumpSpec.nitroEnabled ? `${telemetry.nitroPct}%` : 'OFF'}
            </span>
            <span className="absolute -bottom-1.5 px-1 rounded bg-slate-950/90 border border-white/20 text-[7.5px] font-mono-tabular font-bold text-slate-200 leading-tight">
              [SHIFT]
            </span>
          </button>

          {/* Camera View [C] */}
          <button
            type="button"
            onClick={onCycleCamera}
            title={`Cycle Camera View [C] · Active: ${telemetry.cameraPreset.toUpperCase()}`}
            aria-label={`Cycle Camera View [C], current ${telemetry.cameraPreset}`}
            className={`w-11 h-11 flex-col ${FROSTED_CIRCLE_BASE} bg-slate-950/55 border-white/20 text-cyan-300 hover:bg-slate-900/80 hover:border-cyan-400/60`}
          >
            <Video className="w-4 h-4 -translate-y-0.5" />
            <span className="text-[7px] font-mono-tabular font-bold text-slate-200 leading-none">
              {cameraShortCode}
            </span>
            <span className="absolute -bottom-1.5 px-1 rounded bg-slate-950/90 border border-white/20 text-[7.5px] font-mono-tabular font-bold text-slate-200 leading-tight">
              [C]
            </span>
          </button>

          {/* Ghost [PB] */}
          <button
            type="button"
            onClick={onToggleGhost}
            title={`Toggle Personal Best Ghost Car [PB] · ${telemetry.ghostEnabled ? 'ON' : 'OFF'}`}
            aria-label={`Ghost Car ${telemetry.ghostEnabled ? 'ON' : 'OFF'} [PB]`}
            className={`w-11 h-11 flex-col ${FROSTED_CIRCLE_BASE} ${
              telemetry.ghostEnabled
                ? 'bg-sky-500/25 border-sky-400/60 text-sky-200'
                : 'bg-slate-950/50 border-white/18 text-slate-400 hover:text-white'
            }`}
          >
            <Ghost className="w-4 h-4 -translate-y-0.5" />
            <span className="text-[7px] font-mono-tabular font-bold leading-none">
              {telemetry.ghostEnabled ? 'ON' : 'OFF'}
            </span>
            <span className="absolute -bottom-1.5 px-1 rounded bg-slate-950/90 border border-white/20 text-[7.5px] font-mono-tabular font-bold text-slate-200 leading-tight">
              [PB]
            </span>
          </button>
        </div>
      </div>

      {/* 2. LEFT EDGE: Vertical Stack of Translucent Circular Vehicle & Gameplay Controls */}
      <div className="pointer-events-auto absolute left-5 top-[52%] -translate-y-1/2 flex flex-col items-center gap-2.5">
        {/* Horn [K] */}
        <button
          type="button"
          onPointerDown={() => onSetHorn(true)}
          onPointerUp={() => onSetHorn(false)}
          onPointerLeave={() => onSetHorn(false)}
          onPointerCancel={() => onSetHorn(false)}
          title="Hold Dual-Tone Horn [K]"
          aria-label="Horn [K]"
          className={`w-11 h-11 ${FROSTED_CIRCLE_BASE} ${
            telemetry.hornActive
              ? 'bg-cyan-500/35 border-cyan-300 text-cyan-100 shadow-[0_0_16px_rgba(6,182,212,0.5)]'
              : 'bg-slate-950/50 border-white/20 text-slate-200 hover:bg-slate-900/75 hover:border-white/35'
          }`}
        >
          <Volume2 className="w-4 h-4" />
          <span className="absolute -bottom-1 -right-1 px-1 h-4 rounded-full bg-slate-950/90 border border-white/20 text-[7.5px] font-mono-tabular font-bold text-slate-200 flex items-center justify-center">
            [K]
          </span>
        </button>

        {/* Nitro [SHIFT] */}
        <button
          type="button"
          onPointerDown={() => onSetBoost(true)}
          onPointerUp={() => onSetBoost(false)}
          onPointerLeave={() => onSetBoost(false)}
          onPointerCancel={() => onSetBoost(false)}
          title="Hold Nitro Boost [SHIFT]"
          aria-label="Nitro Boost [SHIFT]"
          className={`w-11 h-11 ${FROSTED_CIRCLE_BASE} ${
            telemetry.isBoosting
              ? 'bg-sky-500/35 border-sky-300 text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
              : activePumpSpec.nitroEnabled
                ? 'bg-slate-950/50 border-white/20 text-amber-300 hover:bg-slate-900/75 hover:border-amber-400/60'
                : 'bg-slate-950/38 border-white/10 text-slate-500'
          }`}
        >
          <Flame className="w-4 h-4" />
          <span className="absolute -bottom-1 -right-2 px-1 h-4 rounded-full bg-slate-950/90 border border-white/20 text-[7px] font-mono-tabular font-bold text-slate-200 flex items-center justify-center">
            [SHIFT]
          </span>
        </button>

        {/* Lights [L] */}
        <button
          type="button"
          onClick={onToggleHeadlights}
          title={`Cycle Headlights: Off / Low / High [L] · Current: ${telemetry.headlightsMode.toUpperCase()}`}
          aria-label={`Headlights ${telemetry.headlightsMode} [L]`}
          className={`w-11 h-11 flex-col ${FROSTED_CIRCLE_BASE} ${
            telemetry.headlightsMode === 'high'
              ? 'bg-sky-500/30 border-sky-300 text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.45)]'
              : telemetry.headlightsMode === 'low'
                ? 'bg-amber-500/25 border-amber-400/70 text-amber-200'
                : 'bg-slate-950/50 border-white/20 text-slate-400 hover:text-white'
          }`}
        >
          <Lightbulb className="w-4 h-4 -translate-y-0.5" />
          <span className="text-[6.5px] font-mono-tabular font-bold uppercase leading-none">
            {telemetry.headlightsMode}
          </span>
          <span className="absolute -bottom-1 -right-1 px-1 h-4 rounded-full bg-slate-950/90 border border-white/20 text-[7.5px] font-mono-tabular font-bold text-slate-200 flex items-center justify-center">
            [L]
          </span>
        </button>

        {/* Hazards [H] */}
        <button
          type="button"
          onClick={onToggleHazards}
          title="Toggle Hazard Blinkers [H]"
          aria-label={`Hazard Lights ${telemetry.hazardsOn ? 'ON' : 'OFF'} [H]`}
          className={`w-11 h-11 ${FROSTED_CIRCLE_BASE} ${
            telemetry.hazardsOn
              ? 'bg-amber-500/35 border-amber-300 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
              : 'bg-slate-950/50 border-white/20 text-slate-400 hover:text-white'
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          <span className="absolute -bottom-1 -right-1 px-1 h-4 rounded-full bg-slate-950/90 border border-white/20 text-[7.5px] font-mono-tabular font-bold text-slate-200 flex items-center justify-center">
            [H]
          </span>
        </button>

        {/* Wipers [V] */}
        <button
          type="button"
          onClick={onToggleWipers}
          title="Toggle Windshield Wipers [V]"
          aria-label={`Wipers ${telemetry.wipersOn ? 'ON' : 'OFF'} [V]`}
          className={`w-11 h-11 ${FROSTED_CIRCLE_BASE} ${
            telemetry.wipersOn
              ? 'bg-cyan-500/30 border-cyan-300 text-cyan-100 shadow-[0_0_14px_rgba(6,182,212,0.4)]'
              : 'bg-slate-950/50 border-white/20 text-slate-400 hover:text-white'
          }`}
        >
          <CloudRain className="w-4 h-4" />
          <span className="absolute -bottom-1 -right-1 px-1 h-4 rounded-full bg-slate-950/90 border border-white/20 text-[7.5px] font-mono-tabular font-bold text-slate-200 flex items-center justify-center">
            [V]
          </span>
        </button>

        {/* Reset [R] */}
        <button
          type="button"
          onClick={onResetCar}
          title="Reset Car to Road [R]"
          aria-label="Reset Car to Road [R]"
          className={`w-11 h-11 ${FROSTED_CIRCLE_BASE} bg-slate-950/50 border-white/20 text-slate-300 hover:text-amber-300 hover:border-amber-400/50`}
        >
          <RotateCcw className="w-4 h-4" />
          <span className="absolute -bottom-1 -right-1 px-1 h-4 rounded-full bg-slate-950/90 border border-white/20 text-[7.5px] font-mono-tabular font-bold text-slate-200 flex items-center justify-center">
            [R]
          </span>
        </button>
      </div>

      {/* 2. BOTTOM-LEFT CORNER: Interactive Circular Steering Wheel + PC Keybind Bar */}
      <div className="pointer-events-auto absolute bottom-5 left-5 flex items-end gap-3">
        <div
          ref={wheelRef}
          role="slider"
          aria-label="Steering Wheel (A / D or Drag)"
          aria-valuemin={-100}
          aria-valuemax={100}
          aria-valuenow={Math.round(-(telemetry.steerAngleRad / 0.46) * 100)}
          tabIndex={0}
          onPointerDown={handleWheelPointerDown}
          onPointerMove={handleWheelPointerMove}
          onPointerUp={handleWheelPointerEnd}
          onPointerCancel={handleWheelPointerEnd}
          title="Steering Wheel — Use A / D (Arrow Keys) or Click & Drag"
          className={`relative w-18 h-18 rounded-full backdrop-blur-md border flex items-center justify-center cursor-grab active:cursor-grabbing select-none touch-none transition-colors ${
            isSteeringActive
              ? 'bg-slate-900/65 border-amber-400/80 shadow-[0_0_20px_rgba(245,158,11,0.3)]'
              : 'bg-slate-950/50 border-white/22 hover:border-white/40'
          }`}
        >
          <svg
            viewBox="0 0 64 64"
            className="w-13 h-13 transition-transform duration-75"
            style={{ transform: `rotate(${steerWheelDeg.toFixed(1)}deg)` }}
          >
            <circle
              cx="32"
              cy="32"
              r="22"
              fill="none"
              stroke={isSteeringActive ? '#FBBF24' : '#E2E8F0'}
              strokeWidth="4.5"
            />
            <line
              x1="32"
              y1="7.5"
              x2="32"
              y2="13"
              stroke="#EF4444"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M 11 30 L 24 31 L 27 36 L 13 35 Z"
              fill={isSteeringActive ? '#F59E0B' : '#94A3B8'}
            />
            <path
              d="M 53 30 L 40 31 L 37 36 L 51 35 Z"
              fill={isSteeringActive ? '#F59E0B' : '#94A3B8'}
            />
            <path
              d="M 29 38 L 35 38 L 34 52 L 30 52 Z"
              fill={isSteeringActive ? '#F59E0B' : '#94A3B8'}
            />
            <circle cx="32" cy="33" r="6.5" fill="#1E293B" stroke="#E2E8F0" strokeWidth="1.8" />
          </svg>
          <span className="absolute -bottom-1.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-white/20 text-[8px] font-mono-tabular font-bold text-slate-200 leading-none whitespace-nowrap">
            A / D · {steerDirection}
          </span>
        </div>

        <div className="hidden xl:flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-slate-950/45 backdrop-blur-md border border-white/14 text-[11px] text-slate-300">
          <span>WASD / Arrows: Drive</span>
          <span aria-hidden="true">·</span>
          <span>Space: Drift</span>
          <span aria-hidden="true">·</span>
          <span>E/Q: Shift</span>
          <span aria-hidden="true">·</span>
          <span>T: Auto/Man</span>
          <span aria-hidden="true">·</span>
          <span>1-6: Pit</span>
        </div>
      </div>

      {/* 3. RIGHT EDGE: Vertical Stack of Circular Vehicle Toggles (Gearbox, A/C, Ignition) */}
      <div className="pointer-events-auto absolute bottom-28 right-5 flex flex-col items-center gap-2.5">
        {/* Gear / Drive Indicator (D / R / N / 1-6) with E / Q Shift & T Auto/Manual */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={onShiftUp}
            title="Shift Up [E]"
            aria-label="Shift Up [E]"
            className={`px-2 h-6 ${FROSTED_CIRCLE_BASE} bg-slate-950/55 border-white/20 text-[9px] font-mono-tabular font-bold text-slate-200 hover:text-amber-300 hover:border-amber-400/60`}
          >
            + E
          </button>

          <button
            type="button"
            onClick={onToggleTransmission}
            title={`Drive / Gearbox: ${driveDisplay} (${gearLabel}) · Click or press [T] for Auto/Manual · [E]/[Q] Shift`}
            aria-label={`Gear ${driveDisplay}, Transmission ${telemetry.transmission}`}
            className={`w-13 h-13 ${FROSTED_CIRCLE_BASE} flex-col ${
              telemetry.ignitionOn
                ? 'bg-slate-950/60 border-amber-400/75 text-white shadow-[0_0_16px_rgba(245,158,11,0.25)]'
                : 'bg-slate-950/50 border-rose-400/60 text-rose-300'
            }`}
          >
            <span className="font-display text-lg font-bold leading-none font-mono-tabular text-amber-300">
              {driveDisplay}
            </span>
            <span className="text-[7.5px] font-mono-tabular text-cyan-300 font-bold mt-0.5 leading-none">
              {telemetry.transmission === 'auto' ? 'AUTO [T]' : 'MAN [T]'}
            </span>
          </button>

          <button
            type="button"
            onClick={onShiftDown}
            title="Shift Down [Q]"
            aria-label="Shift Down [Q]"
            className={`px-2 h-6 ${FROSTED_CIRCLE_BASE} bg-slate-950/55 border-white/20 text-[9px] font-mono-tabular font-bold text-slate-200 hover:text-amber-300 hover:border-amber-400/60`}
          >
            - Q
          </button>
        </div>

        {/* A/C Climate Toggle */}
        <button
          type="button"
          onClick={onToggleAc}
          title={`Toggle Cabin A/C · Status: ${telemetry.acOn ? 'ON (21°C)' : 'OFF'}`}
          aria-label={`Cabin Air Conditioning ${telemetry.acOn ? 'ON' : 'OFF'}`}
          className={`w-11 h-11 ${FROSTED_CIRCLE_BASE} flex-col ${
            telemetry.acOn
              ? 'bg-cyan-500/25 border-cyan-300 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.38)]'
              : 'bg-slate-950/50 border-white/20 text-slate-400 hover:text-white'
          }`}
        >
          <Snowflake className="w-3.5 h-3.5" />
          <span className="text-[7px] font-mono-tabular font-bold leading-none mt-0.5">
            A/C {telemetry.acOn ? 'ON' : 'OFF'}
          </span>
        </button>

        {/* Engine Ignition [I] Toggle */}
        <button
          type="button"
          onClick={onToggleIgnition}
          title={`Engine Ignition Start/Stop [I] · Status: ${telemetry.ignitionOn ? 'ON' : 'OFF'}`}
          aria-label={`Engine Ignition ${telemetry.ignitionOn ? 'ON' : 'OFF'} [I]`}
          className={`w-11 h-11 ${FROSTED_CIRCLE_BASE} flex-col ${
            telemetry.ignitionOn
              ? 'bg-emerald-500/25 border-emerald-400/75 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.38)]'
              : 'bg-rose-500/25 border-rose-400/75 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.35)]'
          }`}
        >
          <Power className="w-3.5 h-3.5 -translate-y-0.5" />
          <span className="text-[7px] font-mono-tabular font-bold leading-none">
            {telemetry.ignitionOn ? 'ON' : 'OFF'}
          </span>
          <span className="absolute -bottom-1 -right-1 px-1 h-4 rounded-full bg-slate-950/90 border border-white/20 text-[7.5px] font-mono-tabular font-bold text-slate-200 flex items-center justify-center">
            [I]
          </span>
        </button>
      </div>

      {/* 4. BOTTOM-RIGHT CORNER: Frosted Circular Speedometer + Interactive Brake & Gas Pedals */}
      <div className="pointer-events-auto absolute bottom-5 right-5 flex items-end gap-3">
        {/* Compact Frosted Speedometer + RPM/Fuel/Nitro/Grip Cluster */}
        <div className="bg-slate-950/50 backdrop-blur-md border border-white/18 rounded-2xl px-3.5 py-2.5 w-[248px]">
          <div className="flex items-center gap-2.5">
            <div className="relative w-[112px] h-[106px] shrink-0">
              <svg viewBox="0 0 132 124" className="w-full h-full">
                <path
                  d={describeArc(
                    SPEEDO_CX,
                    SPEEDO_CY,
                    SPEEDO_RADIUS,
                    SPEEDO_START_DEG,
                    SPEEDO_START_DEG + SPEEDO_SWEEP_DEG,
                  )}
                  fill="none"
                  stroke="rgba(148,163,184,0.2)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />
                <path
                  d={describeArc(
                    SPEEDO_CX,
                    SPEEDO_CY,
                    SPEEDO_RADIUS,
                    SPEEDO_START_DEG + 0.75 * SPEEDO_SWEEP_DEG,
                    SPEEDO_START_DEG + SPEEDO_SWEEP_DEG,
                  )}
                  fill="none"
                  stroke="rgba(239,68,68,0.38)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />
                {activeSpeedArc && (
                  <path
                    d={activeSpeedArc}
                    fill="none"
                    stroke={telemetry.isBoosting ? '#38BDF8' : '#F59E0B'}
                    strokeWidth="6.5"
                    strokeLinecap="round"
                  />
                )}
                {[0, 80, 160, 240, 320].map((val) => {
                  const frac = val / SPEEDO_MAX_KMH;
                  const deg = SPEEDO_START_DEG + frac * SPEEDO_SWEEP_DEG;
                  const p1 = polarToCartesian(SPEEDO_CX, SPEEDO_CY, SPEEDO_RADIUS - 10, deg);
                  const p2 = polarToCartesian(SPEEDO_CX, SPEEDO_CY, SPEEDO_RADIUS - 3, deg);
                  const labelPt = polarToCartesian(SPEEDO_CX, SPEEDO_CY, SPEEDO_RADIUS - 18, deg);
                  return (
                    <g key={val}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={val >= 240 ? '#F87171' : 'rgba(226,232,240,0.6)'}
                        strokeWidth="1.5"
                      />
                      <text
                        x={labelPt.x}
                        y={labelPt.y + 3}
                        textAnchor="middle"
                        className="fill-slate-400 text-[7.5px] font-mono-tabular"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}
                <line
                  x1={needleTail.x}
                  y1={needleTail.y}
                  x2={needleTip.x}
                  y2={needleTip.y}
                  stroke="#EF4444"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx={SPEEDO_CX} cy={SPEEDO_CY} r="4" fill="#E2E8F0" />
              </svg>
              <div className="absolute inset-x-0 bottom-0.5 text-center">
                <div className="font-display text-xl font-bold text-white leading-none font-mono-tabular">
                  {telemetry.speedKmh}
                </div>
                <div className="text-[8.5px] tracking-wider text-slate-400">KM/H</div>
              </div>
            </div>

            <div className="flex-1 space-y-1.5 text-[10px]">
              <div className="flex items-center justify-between font-mono-tabular">
                <span className="text-slate-400">RPM</span>
                <span
                  className={
                    !telemetry.ignitionOn
                      ? 'text-rose-400 font-bold'
                      : telemetry.revLimiterActive
                        ? 'text-red-400 font-bold'
                        : telemetry.shiftLightState === 'optimal'
                          ? 'text-cyan-300 font-bold'
                          : 'text-slate-200'
                  }
                >
                  {!telemetry.ignitionOn
                    ? 'OFF'
                    : telemetry.revLimiterActive
                      ? 'LIMIT'
                      : telemetry.shiftLightState === 'optimal'
                        ? 'SHIFT'
                        : telemetry.rpm}
                </span>
              </div>
              <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    telemetry.revLimiterActive
                      ? 'bg-red-500'
                      : telemetry.shiftLightState === 'optimal'
                        ? 'bg-cyan-400'
                        : rpmPct > 62
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                  }`}
                  style={{ width: `${rpmPct}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-slate-400 font-mono-tabular pt-0.5">
                <span>Fuel {telemetry.fuelPct}%</span>
                <span style={{ color: activePumpSpec.accentHex }}>{activePumpSpec.shortLabel}</span>
              </div>
              <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${telemetry.fuelPct}%`,
                    backgroundColor: telemetry.fuelWarning ? '#EF4444' : activePumpSpec.accentHex,
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-slate-400 font-mono-tabular">
                <span>Nitro {activePumpSpec.nitroEnabled ? `${telemetry.nitroPct}%` : 'OFF'}</span>
                <span>{telemetry.engineTempC}°C</span>
              </div>
              <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-cyan-400"
                  style={{ width: activePumpSpec.nitroEnabled ? `${telemetry.nitroPct}%` : '0%' }}
                />
              </div>

              <div className="flex items-center justify-between text-slate-400 font-mono-tabular">
                <span>{activeTireSpec.shortLabel} Grip</span>
                <span className={telemetry.tireWarning ? 'text-amber-300 font-bold' : 'text-slate-200'}>
                  {telemetry.tireGripPct}%
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[9.5px] text-slate-400 pt-1.5 mt-1.5 border-t border-white/10 font-mono-tabular">
            <span>{formatSurfaceLabel(telemetry.surfaceContact)}</span>
            <span>Tire {telemetry.tireTempC}°C</span>
            <span>Load {telemetry.corneringIntensityPct}%</span>
          </div>
        </div>

        {/* Interactive Brake [BRK · S] & Gas [GAS · W] Pedals */}
        <div className="flex items-end gap-2">
          <button
            type="button"
            onPointerDown={() => onSetBrake(true)}
            onPointerUp={() => onSetBrake(false)}
            onPointerLeave={() => onSetBrake(false)}
            onPointerCancel={() => onSetBrake(false)}
            title="Brake / Reverse — Hold S / Down Arrow or Click & Hold"
            aria-label="Brake Pedal [BRK · S]"
            className={`relative w-15 h-16 rounded-2xl backdrop-blur-md border flex flex-col items-center justify-center transition-all duration-100 cursor-pointer select-none touch-none ${
              telemetry.brakeActive
                ? 'bg-rose-500/35 border-rose-400 text-rose-100 shadow-[0_0_20px_rgba(244,63,94,0.45)] scale-95'
                : 'bg-slate-950/50 border-white/20 text-slate-300 hover:border-white/40'
            }`}
          >
            <svg viewBox="0 0 36 36" className="w-8 h-8">
              <rect
                x="5"
                y="7"
                width="26"
                height="20"
                rx="4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              />
              <line x1="10" y1="12" x2="26" y2="12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="10" y1="17" x2="26" y2="17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="10" y1="22" x2="26" y2="22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span className="text-[8px] font-mono-tabular font-bold leading-none mt-0.5 whitespace-nowrap">
              [BRK · S]
            </span>
          </button>

          <button
            type="button"
            onPointerDown={() => onSetThrottle(true)}
            onPointerUp={() => onSetThrottle(false)}
            onPointerLeave={() => onSetThrottle(false)}
            onPointerCancel={() => onSetThrottle(false)}
            title="Gas / Accelerate — Hold W / Up Arrow or Click & Hold"
            aria-label="Gas Pedal [GAS · W]"
            className={`relative w-15 h-20 rounded-2xl backdrop-blur-md border flex flex-col items-center justify-center transition-all duration-100 cursor-pointer select-none touch-none ${
              telemetry.throttleActive
                ? 'bg-emerald-500/35 border-emerald-400 text-emerald-100 shadow-[0_0_22px_rgba(16,185,129,0.5)] scale-95'
                : 'bg-slate-950/50 border-white/20 text-slate-300 hover:border-white/40'
            }`}
          >
            <svg viewBox="0 0 32 46" className="w-7 h-10">
              <rect
                x="7"
                y="4"
                width="18"
                height="36"
                rx="4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              />
              <line x1="11" y1="11" x2="21" y2="11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="11" y1="17" x2="21" y2="17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="11" y1="23" x2="21" y2="23" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="11" y1="29" x2="21" y2="29" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="11" y1="35" x2="21" y2="35" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span className="text-[8px] font-mono-tabular font-bold leading-none mt-1 whitespace-nowrap">
              [GAS · W]
            </span>
          </button>
        </div>
      </div>

      {/* CENTER COUNTDOWN BANNER */}
      {telemetry.phase === 'countdown' && !telemetry.isPaused && (
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
          <div className="font-display text-7xl font-bold text-amber-400 drop-shadow-lg font-mono-tabular">
            {telemetry.countdownValue > 0 ? telemetry.countdownValue : 'GO!'}
          </div>
          <div className="text-sm text-slate-200 mt-1">
            Starting Fuel: {activePumpSpec.name}
          </div>
        </div>
      )}

      {/* TRANSIENT STATUS BANNER */}
      {telemetry.statusBanner && telemetry.phase !== 'countdown' && !telemetry.isPaused && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 bg-slate-950/70 backdrop-blur-md border border-amber-400/50 rounded-full px-4 py-1.5 text-xs font-display font-semibold text-amber-200">
          {telemetry.statusBanner}
        </div>
      )}

      {/* PIT LANE PETROL PUMP & TIRE SERVICE OVERLAY */}
      {(telemetry.isInPitBay || telemetry.isNearPit) &&
        telemetry.phase !== 'countdown' &&
        !telemetry.isPaused && (
          <div className="pointer-events-auto absolute top-28 left-1/2 -translate-x-1/2 bg-slate-950/85 backdrop-blur-md border border-amber-400/60 rounded-2xl px-4 py-3 w-[min(560px,92vw)]">
            <div className="flex items-center justify-between gap-4 mb-2">
              <div className="flex items-center gap-2 text-sm font-display font-bold text-white">
                <Fuel className="w-4 h-4 text-amber-400" />
                <span>
                  {telemetry.phase === 'pitting'
                    ? `Pit Service · Bay 0${telemetry.pitBayNumber ?? activePumpSpec.bayNumber} Refuel & Tires`
                    : 'Pit Lane Service · Select Fuel (1/2/3) & Tire Compound (4/5/6)'}
                </span>
              </div>
              <span className="font-mono-tabular text-xs text-amber-300">
                Fuel {telemetry.fuelPct}% · Grip {telemetry.tireGripPct}%
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-2.5">
              {(Object.keys(FUEL_PUMPS) as FuelPumpType[]).map((pumpId) => {
                const p = FUEL_PUMPS[pumpId];
                const isSelected = telemetry.activePump === pumpId;
                return (
                  <button
                    key={pumpId}
                    type="button"
                    onClick={() => onSelectPump(pumpId)}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#192334] border-amber-400'
                        : 'bg-[#131822]/90 border-white/12 hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-white">
                      <span>[{p.bayNumber}] {p.shortLabel}</span>
                      <span
                        className="w-2.5 h-2.5 rounded-sm"
                        style={{ backgroundColor: p.accentHex }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {p.id === 'octane95'
                        ? 'Eco Endurance'
                        : p.id === 'octane102'
                          ? '+14% Spd · Nitro'
                          : '+26% Trq · Nitro'}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['hard', 'medium', 'soft'] as TireCompound[]).map((compId) => {
                const t = TIRE_COMPOUNDS[compId];
                const isQueued = telemetry.requestedPitTireCompound === compId;
                return (
                  <button
                    key={compId}
                    type="button"
                    onClick={() => onSelectTire(compId)}
                    className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      isQueued
                        ? 'bg-[#172230] border-cyan-400'
                        : 'bg-[#131822]/90 border-white/12 hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold text-white">
                      <span>[{t.hotkey}] {t.shortLabel} TIRES</span>
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: t.accentHex }}
                      />
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {compId === 'hard'
                        ? 'Longest Stint'
                        : compId === 'medium'
                          ? 'Balanced Grip'
                          : 'Max Corner Grip'}
                    </div>
                  </button>
                );
              })}
            </div>

            {telemetry.phase === 'pitting' && (
              <div className="mt-2.5 grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                    <span>Fuel Fill</span>
                    <span className="font-mono-tabular text-amber-300">{telemetry.pitProgressPct}%</span>
                  </div>
                  <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all"
                      style={{ width: `${telemetry.pitProgressPct}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                    <span>4-Wheel Tire Swap</span>
                    <span className="font-mono-tabular text-cyan-300">
                      {telemetry.pitTireCompleted ? 'READY' : `${telemetry.pitTireProgressPct}%`}
                    </span>
                  </div>
                  <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 transition-all"
                      style={{ width: `${telemetry.pitTireProgressPct}%` }}
                    />
                  </div>
                </div>
                <div className="col-span-2 text-[11px] text-slate-400">
                  Hold W / Up Arrow or Gas Pedal to exit pit lane once service completes
                </div>
              </div>
            )}
          </div>
        )}

      {/* LOW FUEL / TIRE / IGNITION WARNING ALERTS */}
      {telemetry.phase === 'racing' &&
        !telemetry.isInPitBay &&
        !telemetry.isPaused &&
        (telemetry.fuelWarning || telemetry.tireWarning || !telemetry.ignitionOn) && (
          <div className="absolute bottom-44 right-44 flex flex-col items-end gap-1.5">
            {!telemetry.ignitionOn && (
              <div className="bg-amber-950/90 backdrop-blur-md border border-amber-500/70 rounded-lg px-3 py-1.5 text-xs font-semibold text-amber-200">
                Engine Ignition OFF · Press [I] to Start
              </div>
            )}
            {telemetry.fuelWarning && (
              <div className="bg-red-950/90 backdrop-blur-md border border-red-500/70 rounded-lg px-3 py-1.5 text-xs font-semibold text-red-200">
                Low Fuel ({telemetry.fuelPct}%) · Enter Pit Lane
              </div>
            )}
            {telemetry.tireWarning && (
              <div className="bg-amber-950/90 backdrop-blur-md border border-amber-500/70 rounded-lg px-3 py-1.5 text-xs font-semibold text-amber-200">
                Tire Wear ({telemetry.tireGripPct}% {activeTireSpec.shortLabel}) · Box for Fresh Tires
              </div>
            )}
          </div>
        )}

      {/* PAUSE OVERLAY MODAL */}
      {telemetry.isPaused && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-6">
          <div className="w-full max-w-sm bg-[#0e1218]/92 backdrop-blur-xl border border-white/16 rounded-2xl p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">Race Paused</h2>
            <p className="text-xs text-slate-400 mt-1">
              Press Esc or P anytime to resume driving
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
              >
                Resume Race (Esc / P)
              </button>
              <button
                type="button"
                onClick={() => {
                  onTogglePause();
                  onResetCar();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-white/8 hover:bg-white/14 border border-white/14 text-slate-100 text-xs font-semibold transition-colors cursor-pointer"
              >
                Reset Car to Road (R)
              </button>
              <button
                type="button"
                onClick={onExitToGarage}
                className="w-full py-2.5 px-4 rounded-xl bg-transparent hover:bg-white/8 border border-white/10 text-slate-300 text-xs font-medium transition-colors cursor-pointer"
              >
                Exit to Garage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
