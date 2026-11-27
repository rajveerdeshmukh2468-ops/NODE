import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Fuel,
  Gauge,
  RefreshCw,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  CAR_MODELS,
  FUEL_PUMPS,
  TRACKS,
  type CarModelId,
  type MechanicLogEntry,
  type PitStopReason,
  type TrackId,
} from '../types/game';
import { fetchMechanicLogs } from '../utils/mechanicsLog';

interface MechanicsLogPanelProps {
  initialTrackId: TrackId;
  customTrackName?: string;
  currentUid: string | null;
  emailVerified: boolean;
  refreshToken: number;
  onStartRace: (trackId: TrackId) => void;
  onClose: () => void;
}

const REASON_LABELS: Record<PitStopReason, string> = {
  clean: 'Clean Swap',
  overspeed: 'Overspeed (>125 km/h)',
  early_exit: 'Early Pit Exit',
  wall_contact: 'Pit Wall Contact',
};

function formatDateTimeShort(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return 'Recent';
  }
}

export function MechanicsLogPanel({
  initialTrackId,
  customTrackName,
  currentUid,
  emailVerified,
  refreshToken,
  onStartRace,
  onClose,
}: MechanicsLogPanelProps) {
  const getTrackLabel = (id: TrackId) =>
    id === 'custom_track' && customTrackName ? `Custom · ${customTrackName}` : TRACKS[id].name;
  const [trackFilter, setTrackFilter] = useState<TrackId | 'all'>('all');
  const [carFilter, setCarFilter] = useState<CarModelId | 'all'>('all');
  const [entries, setEntries] = useState<MechanicLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'firestore' | 'local_fallback'>('firestore');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showEntrySeries, setShowEntrySeries] = useState(true);
  const [showExitSeries, setShowExitSeries] = useState(true);
  const [showSuccessSeries, setShowSuccessSeries] = useState(true);
  const [activePointIdx, setActivePointIdx] = useState<number | null>(null);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchMechanicLogs({
        uid: currentUid,
        emailVerified,
        trackFilter,
        carModelFilter: carFilter,
      });
      setEntries(res.entries);
      setSource(res.source);
      setErrorMsg(res.errorMessage);
      if (res.entries.length > 0) {
        setExpandedRunId((prev) =>
          prev && res.entries.some((e) => e.id === prev) ? prev : res.entries[0].id,
        );
      } else {
        setExpandedRunId(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load pit stop history.');
    } finally {
      setLoading(false);
    }
  }, [currentUid, emailVerified, trackFilter, carFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshToken]);

  // Chronological oldest -> newest for left-to-right line chart
  const chartRuns = useMemo(() => [...entries].reverse(), [entries]);

  const summary = useMemo(() => {
    if (entries.length === 0) {
      return {
        avgEntryKmh: 0,
        avgExitKmh: 0,
        successRatePct: 0,
        totalPitStops: 0,
        successfulSwaps: 0,
      };
    }
    let totalPitStops = 0;
    let successfulSwaps = 0;
    let weightedEntry = 0;
    let weightedExit = 0;
    for (const run of entries) {
      totalPitStops += run.pitAttempts;
      successfulSwaps += run.successfulSwaps;
      weightedEntry += run.avgEntrySpeedKmh * run.pitAttempts;
      weightedExit += run.avgExitSpeedKmh * run.pitAttempts;
    }
    return {
      avgEntryKmh: totalPitStops > 0 ? Math.round((weightedEntry / totalPitStops) * 10) / 10 : 0,
      avgExitKmh: totalPitStops > 0 ? Math.round((weightedExit / totalPitStops) * 10) / 10 : 0,
      successRatePct:
        totalPitStops > 0 ? Math.round((successfulSwaps / totalPitStops) * 1000) / 10 : 0,
      totalPitStops,
      successfulSwaps,
    };
  }, [entries]);

  // SVG Chart Geometry
  const svgW = 880;
  const svgH = 290;
  const padL = 56;
  const padR = 54;
  const padT = 22;
  const padB = 38;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const maxSpeedObserved = useMemo(() => {
    let peak = 140;
    for (const r of chartRuns) {
      peak = Math.max(peak, r.avgEntrySpeedKmh, r.avgExitSpeedKmh);
    }
    return Math.ceil(peak / 40) * 40;
  }, [chartRuns]);

  const getX = (idx: number): number => {
    if (chartRuns.length <= 1) return padL + plotW * 0.5;
    return padL + (idx / (chartRuns.length - 1)) * plotW;
  };

  const getSpeedY = (kmh: number): number => {
    const ratio = Math.min(1, Math.max(0, kmh / maxSpeedObserved));
    return padT + plotH * (1 - ratio);
  };

  const getPctY = (pct: number): number => {
    const ratio = Math.min(1, Math.max(0, pct / 100));
    return padT + plotH * (1 - ratio);
  };

  const buildPolyline = (points: Array<{ x: number; y: number }>): string =>
    points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const entryPoints = chartRuns.map((r, i) => ({
    x: getX(i),
    y: getSpeedY(r.avgEntrySpeedKmh),
  }));
  const exitPoints = chartRuns.map((r, i) => ({
    x: getX(i),
    y: getSpeedY(r.avgExitSpeedKmh),
  }));
  const successPoints = chartRuns.map((r, i) => ({
    x: getX(i),
    y: getPctY(r.swapSuccessRatePct),
  }));

  const inspectedIdx =
    activePointIdx !== null && activePointIdx < chartRuns.length
      ? activePointIdx
      : chartRuns.length > 0
        ? chartRuns.length - 1
        : null;
  const inspectedRun = inspectedIdx !== null ? chartRuns[inspectedIdx] : null;
  const pitLimitY = getSpeedY(125);

  const raceTargetTrack = trackFilter === 'all' ? initialTrackId : trackFilter;

  return (
    <div className="fixed inset-x-0 top-14 bottom-0 z-20 flex items-center justify-center p-6 bg-[#090c10]/90">
      <div className="w-full max-w-6xl max-h-full flex flex-col bg-[#10141c] border border-white/12 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Pit Lane &amp; Fuel Rig Telemetry</span>
              <span aria-hidden="true">·</span>
              <span>
                {source === 'firestore' ? 'Cloud Firestore History' : 'Local Session History'}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2 mt-0.5">
              <Wrench className="w-5 h-5 text-amber-400" />
              <span>Mechanic&apos;s Log</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter Log by Track"
              value={trackFilter}
              onChange={(e) => setTrackFilter(e.target.value as TrackId | 'all')}
              className="bg-[#161c26] text-slate-100 text-xs font-medium px-3 py-2 rounded-lg border border-white/12 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <option value="all">All Tracks</option>
              {(Object.keys(TRACKS) as TrackId[]).map((id) => (
                <option key={id} value={id}>
                  {getTrackLabel(id)}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Log by Car Model"
              value={carFilter}
              onChange={(e) => setCarFilter(e.target.value as CarModelId | 'all')}
              className="bg-[#161c26] text-slate-100 text-xs font-medium px-3 py-2 rounded-lg border border-white/12 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <option value="all">All Cars</option>
              {(Object.keys(CAR_MODELS) as CarModelId[]).map((slug) => (
                <option key={slug} value={slug}>
                  {CAR_MODELS[slug].label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadLogs()}
              aria-label="Refresh Mechanic's Log"
              className="p-2 rounded-lg bg-[#161c26] text-slate-300 hover:text-white border border-white/12 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip (Flat hairline grid, single-level elevation) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/10 border-b border-white/10 bg-[#0d1118]">
          <div className="px-6 py-3.5">
            <div className="text-[11px] text-slate-400">Avg Pit Entry Speed</div>
            <div className="font-mono-tabular text-2xl font-bold text-amber-400 mt-0.5">
              {summary.avgEntryKmh} <span className="text-xs font-normal text-slate-400">km/h</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Safe Entry Limit: 125 km/h</div>
          </div>

          <div className="px-6 py-3.5">
            <div className="text-[11px] text-slate-400">Avg Pit Exit Speed</div>
            <div className="font-mono-tabular text-2xl font-bold text-cyan-400 mt-0.5">
              {summary.avgExitKmh} <span className="text-xs font-normal text-slate-400">km/h</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {summary.avgExitKmh >= summary.avgEntryKmh
                ? `+${Math.round((summary.avgExitKmh - summary.avgEntryKmh) * 10) / 10} km/h launch delta`
                : `${Math.round((summary.avgExitKmh - summary.avgEntryKmh) * 10) / 10} km/h vs entry`}
            </div>
          </div>

          <div className="px-6 py-3.5">
            <div className="text-[11px] text-slate-400">Fuel Swap Success Rate</div>
            <div className="font-mono-tabular text-2xl font-bold text-emerald-400 mt-0.5">
              {summary.successRatePct}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
              {summary.successfulSwaps} / {summary.totalPitStops} clean swaps
            </div>
          </div>

          <div className="px-6 py-3.5">
            <div className="text-[11px] text-slate-400">Logged Pit Sessions</div>
            <div className="font-mono-tabular text-2xl font-bold text-white mt-0.5">
              {entries.length}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
              {summary.totalPitStops} total bay visits
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {/* Main Scrollable Content: Line Chart + Session History Table */}
        <div className="flex-1 overflow-y-auto custom-scroll px-6 py-5 space-y-6">
          {loading ? (
            <div className="space-y-4 py-8">
              <div className="h-64 rounded-xl bg-white/5 animate-pulse" />
              <div className="h-32 rounded-xl bg-white/5 animate-pulse" />
            </div>
          ) : entries.length === 0 ? (
            <div className="py-16 text-center">
              <Gauge className="w-10 h-10 text-amber-400 mx-auto mb-3 opacity-80" />
              <div className="font-display text-lg font-semibold text-white mb-1">
                No Pit Stop Telemetry Logged Yet
              </div>
              <p className="text-sm text-slate-400 max-w-lg mx-auto mb-5">
                Drive into the 3-bay Pit Lane Petrol Station during any race or sprint to capture pit-lane entry and exit speeds alongside fuel pump swap success rates.
              </p>
              <button
                type="button"
                onClick={() => onStartRace(raceTargetTrack)}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
              >
                Start Race &amp; Visit Pit Lane
              </button>
            </div>
          ) : (
            <>
              {/* Dual-Axis Line Chart Section */}
              <section aria-label="Pit Stop Performance Trend Chart">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-white">
                      Pit Speed &amp; Fuel Swap Performance Over Time
                    </h2>
                    {inspectedRun && (
                      <div className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-2 font-mono-tabular">
                        <span className="text-slate-200 font-semibold">
                          Run #{(inspectedIdx ?? 0) + 1}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getTrackLabel(inspectedRun.trackId)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-300">
                          Entry {inspectedRun.avgEntrySpeedKmh} km/h
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-cyan-300">
                          Exit {inspectedRun.avgExitSpeedKmh} km/h
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-300">
                          Swap {inspectedRun.swapSuccessRatePct}% ({inspectedRun.successfulSwaps}/{inspectedRun.pitAttempts})
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Interactive Series Toggles */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowEntrySeries((v) => !v)}
                      className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showEntrySeries
                          ? 'bg-amber-500/15 text-amber-300 border-amber-400/50'
                          : 'bg-[#151a23] text-slate-500 border-white/10'
                      }`}
                    >
                      <span className="w-3 h-0.5 bg-amber-400" />
                      <span>Entry km/h</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowExitSeries((v) => !v)}
                      className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showExitSeries
                          ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/50'
                          : 'bg-[#151a23] text-slate-500 border-white/10'
                      }`}
                    >
                      <span className="w-3 h-0.5 bg-cyan-400" />
                      <span>Exit km/h</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSuccessSeries((v) => !v)}
                      className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showSuccessSeries
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/50'
                          : 'bg-[#151a23] text-slate-500 border-white/10'
                      }`}
                    >
                      <span className="w-3 border-t-2 border-dashed border-emerald-400" />
                      <span>Swap Success %</span>
                    </button>
                  </div>
                </div>

                <div className="bg-[#0b0f16] border border-white/10 rounded-xl p-3">
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    className="w-full h-64 select-none overflow-visible"
                    role="img"
                    aria-label="Line chart of average pit-lane entry speed, exit speed, and fuel swap success rate over time"
                  >
                    {/* Horizontal gridlines (0%, 25%, 50%, 75%, 100% of both axes) */}
                    {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                      const y = padT + plotH * (1 - frac);
                      const speedTick = Math.round(maxSpeedObserved * frac);
                      const pctTick = Math.round(100 * frac);
                      return (
                        <g key={frac}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke="rgba(148,163,184,0.14)"
                            strokeWidth="1"
                          />
                          <text
                            x={padL - 8}
                            y={y + 4}
                            textAnchor="end"
                            className="fill-slate-400 text-[10px] font-mono-tabular"
                          >
                            {speedTick}
                          </text>
                          <text
                            x={svgW - padR + 8}
                            y={y + 4}
                            textAnchor="start"
                            className="fill-emerald-400/80 text-[10px] font-mono-tabular"
                          >
                            {pctTick}%
                          </text>
                        </g>
                      );
                    })}

                    {/* Axis titles */}
                    <text
                      x={padL - 8}
                      y={12}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-medium"
                    >
                      km/h
                    </text>
                    <text
                      x={svgW - padR + 8}
                      y={12}
                      textAnchor="start"
                      className="fill-emerald-400 text-[10px] font-medium"
                    >
                      Swap %
                    </text>

                    {/* Pit Entry Speed Limit Threshold (125 km/h) */}
                    {pitLimitY >= padT && pitLimitY <= padT + plotH && (
                      <g>
                        <line
                          x1={padL}
                          y1={pitLimitY}
                          x2={svgW - padR}
                          y2={pitLimitY}
                          stroke="rgba(245,158,11,0.45)"
                          strokeWidth="1"
                          strokeDasharray="4 4"
                        />
                        <text
                          x={padL + 6}
                          y={pitLimitY - 5}
                          className="fill-amber-400/85 text-[10px] font-mono-tabular"
                        >
                          Pit Speed Limit (125 km/h)
                        </text>
                      </g>
                    )}

                    {/* Active Vertical Crosshair */}
                    {inspectedIdx !== null && (
                      <line
                        x1={getX(inspectedIdx)}
                        y1={padT}
                        x2={getX(inspectedIdx)}
                        y2={padT + plotH}
                        stroke="rgba(248,250,252,0.2)"
                        strokeWidth="1"
                      />
                    )}

                    {/* Series 1: Fuel Swap Success Rate % (Emerald dashed) */}
                    {showSuccessSeries && chartRuns.length > 1 && (
                      <polyline
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="2.4"
                        strokeDasharray="6 4"
                        strokeLinejoin="round"
                        points={buildPolyline(successPoints)}
                      />
                    )}

                    {/* Series 2: Avg Pit Exit Speed (Cyan solid) */}
                    {showExitSeries && chartRuns.length > 1 && (
                      <polyline
                        fill="none"
                        stroke="#06B6D4"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                        points={buildPolyline(exitPoints)}
                      />
                    )}

                    {/* Series 3: Avg Pit Entry Speed (Amber solid) */}
                    {showEntrySeries && chartRuns.length > 1 && (
                      <polyline
                        fill="none"
                        stroke="#F59E0B"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                        points={buildPolyline(entryPoints)}
                      />
                    )}

                    {/* Data Markers & X-Axis Labels */}
                    {chartRuns.map((run, idx) => {
                      const cx = getX(idx);
                      const isActive = inspectedIdx === idx;
                      const showLabel =
                        chartRuns.length <= 12 ||
                        idx === 0 ||
                        idx === chartRuns.length - 1 ||
                        idx % Math.ceil(chartRuns.length / 8) === 0;

                      return (
                        <g key={run.id}>
                          {showLabel && (
                            <text
                              x={cx}
                              y={svgH - 12}
                              textAnchor="middle"
                              className="fill-slate-400 text-[10px] font-mono-tabular"
                            >
                              #{idx + 1}
                            </text>
                          )}

                          {showSuccessSeries && (
                            <circle
                              cx={successPoints[idx].x}
                              cy={successPoints[idx].y}
                              r={isActive ? 5.5 : 4}
                              fill="#0b0f16"
                              stroke="#10B981"
                              strokeWidth="2.2"
                            />
                          )}

                          {showExitSeries && (
                            <rect
                              x={exitPoints[idx].x - (isActive ? 4.5 : 3.5)}
                              y={exitPoints[idx].y - (isActive ? 4.5 : 3.5)}
                              width={isActive ? 9 : 7}
                              height={isActive ? 9 : 7}
                              transform={`rotate(45 ${exitPoints[idx].x} ${exitPoints[idx].y})`}
                              fill="#06B6D4"
                              stroke="#0b0f16"
                              strokeWidth="1.5"
                            />
                          )}

                          {showEntrySeries && (
                            <circle
                              cx={entryPoints[idx].x}
                              cy={entryPoints[idx].y}
                              r={isActive ? 5.5 : 4}
                              fill="#F59E0B"
                              stroke="#0b0f16"
                              strokeWidth="1.5"
                            />
                          )}

                          {/* Wide invisible column hover target */}
                          <rect
                            x={cx - Math.max(12, plotW / Math.max(2, chartRuns.length * 2))}
                            y={padT}
                            width={Math.max(24, plotW / Math.max(1, chartRuns.length))}
                            height={plotH}
                            fill="transparent"
                            className="cursor-pointer"
                            onMouseEnter={() => setActivePointIdx(idx)}
                            onClick={() => {
                              setActivePointIdx(idx);
                              setExpandedRunId(run.id);
                            }}
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </section>

              {/* Session History Table */}
              <section aria-label="Pit Stop Session History">
                <div className="flex items-center justify-between mb-2.5">
                  <h2 className="font-display text-base font-bold text-white">
                    Recorded Pit Sessions
                  </h2>
                  <span className="text-xs text-slate-400">
                    Click a session row to inspect individual bay stops
                  </span>
                </div>

                <div className="border border-white/10 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#0d1118] border-b border-white/10 text-[11px] font-semibold text-slate-400">
                        <th className="py-2.5 px-4">Session</th>
                        <th className="py-2.5 px-3">Circuit &amp; Car</th>
                        <th className="py-2.5 px-3">Primary Fuel</th>
                        <th className="py-2.5 px-3 text-right">Avg Entry</th>
                        <th className="py-2.5 px-3 text-right">Avg Exit</th>
                        <th className="py-2.5 px-3 text-right">Swap Rate</th>
                        <th className="py-2.5 px-4 text-right">Avg Stop</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6 text-xs">
                      {entries.map((entry, idx) => {
                        const runNumber = entries.length - idx;
                        const pumpSpec = FUEL_PUMPS[entry.primaryPump] ?? FUEL_PUMPS.octane102;
                        const isExpanded = expandedRunId === entry.id;
                        return (
                          <FragmentRow
                            key={entry.id}
                            entry={entry}
                            trackName={getTrackLabel(entry.trackId)}
                            runNumber={runNumber}
                            pumpName={pumpSpec.shortLabel}
                            pumpColor={pumpSpec.accentHex}
                            isExpanded={isExpanded}
                            onToggle={() =>
                              setExpandedRunId((prev) => (prev === entry.id ? null : entry.id))
                            }
                          />
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-white/10 bg-[#0d1017]">
          <div className="text-xs text-slate-400">
            Enter pit lane under 125 km/h and complete refuel or pump swap (1 / 2 / 3) for 100% swap success.
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#161c26] border border-white/10 rounded-lg transition-colors cursor-pointer"
            >
              Back to Garage
            </button>
            <button
              type="button"
              onClick={() => onStartRace(raceTargetTrack)}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
            >
              Race Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface FragmentRowProps {
  entry: MechanicLogEntry;
  trackName: string;
  runNumber: number;
  pumpName: string;
  pumpColor: string;
  isExpanded: boolean;
  onToggle: () => void;
}

function FragmentRow({
  entry,
  trackName,
  runNumber,
  pumpName,
  pumpColor,
  isExpanded,
  onToggle,
}: FragmentRowProps) {
  return (
    <>
      <tr
        onClick={onToggle}
        className={`cursor-pointer transition-colors ${
          isExpanded ? 'bg-amber-400/8' : 'hover:bg-white/4'
        }`}
      >
        <td className="py-3 px-4 font-mono-tabular">
          <div className="font-semibold text-white">Run #{runNumber}</div>
          <div className="text-[11px] text-slate-400">{formatDateTimeShort(entry.createdAtMs)}</div>
        </td>
        <td className="py-3 px-3">
          <div className="text-slate-100 font-medium">{trackName}</div>
          <div className="text-[11px] text-slate-400">{CAR_MODELS[entry.carModel].label}</div>
        </td>
        <td className="py-3 px-3 font-medium" style={{ color: pumpColor }}>
          {pumpName}
          <span className="text-slate-400 font-normal">
            {' '}
            · {entry.pitAttempts} stop{entry.pitAttempts === 1 ? '' : 's'}
          </span>
        </td>
        <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-amber-300">
          {entry.avgEntrySpeedKmh} km/h
        </td>
        <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-cyan-300">
          {entry.avgExitSpeedKmh} km/h
        </td>
        <td className="py-3 px-3 text-right font-mono-tabular">
          <span
            className={`font-bold ${
              entry.swapSuccessRatePct >= 80
                ? 'text-emerald-400'
                : entry.swapSuccessRatePct >= 50
                  ? 'text-amber-300'
                  : 'text-rose-400'
            }`}
          >
            {entry.swapSuccessRatePct}%
          </span>
          <span className="text-slate-400 ml-1.5">
            ({entry.successfulSwaps}/{entry.pitAttempts})
          </span>
        </td>
        <td className="py-3 px-4 text-right font-mono-tabular text-slate-300">
          {(entry.avgPitDurationMs / 1000).toFixed(2)}s
        </td>
      </tr>
      {isExpanded && entry.pitEvents.length > 0 && (
        <tr className="bg-[#0b0e14]">
          <td colSpan={7} className="px-4 py-3 border-t border-white/6">
            <div className="divide-y divide-white/6">
              {entry.pitEvents.map((ev, evIdx) => (
                <div
                  key={evIdx}
                  className="py-2 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3 text-[11px]"
                >
                  <div className="flex items-center gap-2.5 text-slate-200">
                    {ev.success ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    )}
                    <span className="font-mono-tabular font-semibold text-white">
                      Bay 0{ev.bay}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <Fuel className="w-3 h-3 text-amber-400" />
                      {FUEL_PUMPS[ev.fromPump].shortLabel} → {FUEL_PUMPS[ev.toPump].shortLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={ev.success ? 'text-emerald-300' : 'text-rose-300'}>
                      {REASON_LABELS[ev.reason]}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 font-mono-tabular text-slate-300">
                    <span>Entry: {ev.entryKmh} km/h</span>
                    <span>Exit: {ev.exitKmh} km/h</span>
                    <span>Duration: {(ev.durationMs / 1000).toFixed(2)}s</span>
                  </div>
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
