import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Flag,
  Layers,
  Map as MapIcon,
  Play,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CUSTOM_TRACK_PRESETS,
  SEGMENT_CATALOG,
  TRACK_THEMES,
  type CustomTrackConfig,
  type TrackSegmentNode,
  type TrackSegmentType,
  type TrackThemeId,
} from '../types/game';
import {
  compileCustomTrackToBlueprint,
  createNewCustomTrack,
  exportCustomTrackCode,
  importCustomTrackCode,
} from '../utils/customTracks';

interface CustomTrackBuilderProps {
  tracks: CustomTrackConfig[];
  activeTrack: CustomTrackConfig;
  onSaveTrack: (track: CustomTrackConfig) => void;
  onDeleteTrack: (id: string) => void;
  onSelectActiveTrack: (id: string) => void;
  onTestTrack: (track: CustomTrackConfig) => void;
  onClose: () => void;
}

export function CustomTrackBuilder({
  tracks,
  activeTrack,
  onSaveTrack,
  onDeleteTrack,
  onSelectActiveTrack,
  onTestTrack,
  onClose,
}: CustomTrackBuilderProps) {
  const [draft, setDraft] = useState<CustomTrackConfig>(() => ({
    ...activeTrack,
    segments: activeTrack.segments.map((s) => ({ ...s })),
  }));
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(
    activeTrack.segments[0]?.id ?? null,
  );
  const [importText, setImportText] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft({
      ...activeTrack,
      segments: activeTrack.segments.map((s) => ({ ...s })),
    });
    setSelectedSegmentId(activeTrack.segments[0]?.id ?? null);
  }, [activeTrack]);

  const compiled = useMemo(() => compileCustomTrackToBlueprint(draft), [draft]);
  const themeSpec = TRACK_THEMES[draft.theme];

  // Normalize 2D top-down SVG points with uniform scale to avoid distortion
  const svgGeometry = useMemo(() => {
    const pts = compiled.points;
    if (pts.length < 2) {
      return {
        viewW: 440,
        viewH: 300,
        polyPoints: '',
        segmentHighlights: [] as Array<{ id: string; points: string }>,
        startPos: { x: 220, y: 150 },
        finishPos: { x: 220, y: 150 },
        pitPos: { x: 200, y: 150 },
        peakElevationM: 0,
      };
    }

    const viewW = 440;
    const viewH = 300;
    const pad = 34;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let peakY = 0;

    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
      if (p.y > peakY) peakY = p.y;
    }
    const pitBp = compiled.blueprint.pit_bay_node[1]?.position ?? { x: -18, y: 0, z: 0 };
    if (pitBp.x < minX) minX = pitBp.x;
    if (pitBp.x > maxX) maxX = pitBp.x;
    if (pitBp.z < minZ) minZ = pitBp.z;
    if (pitBp.z > maxZ) maxZ = pitBp.z;

    const spanX = Math.max(40, maxX - minX);
    const spanZ = Math.max(40, maxZ - minZ);
    const scale = Math.min((viewW - pad * 2) / spanX, (viewH - pad * 2) / spanZ);
    const offsetX = (viewW - spanX * scale) * 0.5;
    const offsetY = (viewH - spanZ * scale) * 0.5;

    const project = (p: { x: number; z: number }) => ({
      x: offsetX + (p.x - minX) * scale,
      y: viewH - (offsetY + (p.z - minZ) * scale),
    });

    const projectedPts = pts.map(project);
    const polyList =
      draft.layout === 'circuit' ? [...projectedPts, projectedPts[0]] : projectedPts;
    const polyPoints = polyList.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    const segmentHighlights = compiled.segmentRanges.map((range) => {
      const slice = projectedPts.slice(range.startPointIdx, range.endPointIdx + 1);
      return {
        id: range.segmentId,
        points: slice.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      };
    });

    return {
      viewW,
      viewH,
      polyPoints,
      segmentHighlights,
      startPos: project(compiled.blueprint.start_line_node.position),
      finishPos: project(compiled.blueprint.finish_line_node.position),
      pitPos: project(pitBp),
      peakElevationM: Math.round(peakY),
    };
  }, [compiled, draft.layout]);

  const showToast = (msg: string) => {
    setErrorMessage(null);
    setStatusMessage(msg);
  };

  const handleAddSegment = (type: TrackSegmentType) => {
    const spec = SEGMENT_CATALOG[type];
    const newSeg: TrackSegmentNode = {
      id: `seg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      lengthM: spec.defaultLengthM,
      turnDeg: spec.defaultTurnDeg,
      elevationDeltaM: spec.defaultElevationM,
      label: spec.label,
    };
    setDraft((prev) => ({
      ...prev,
      segments: [...prev.segments, newSeg],
    }));
    setSelectedSegmentId(newSeg.id);
    setStatusMessage(null);
  };

  const handleMoveSegment = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.segments.length) return;
    setDraft((prev) => {
      const next = [...prev.segments];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...prev, segments: next };
    });
  };

  const handleDeleteSegment = (idx: number) => {
    if (draft.segments.length <= 2) {
      setErrorMessage('A custom track must have at least 2 segments.');
      return;
    }
    setErrorMessage(null);
    setDraft((prev) => {
      const next = prev.segments.filter((_, i) => i !== idx);
      return { ...prev, segments: next };
    });
  };

  const handleUpdateSegment = (idx: number, patch: Partial<TrackSegmentNode>) => {
    setDraft((prev) => ({
      ...prev,
      segments: prev.segments.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const handleApplyPreset = (preset: CustomTrackConfig) => {
    const cloned = createNewCustomTrack(preset);
    cloned.name = preset.name;
    setDraft(cloned);
    setSelectedSegmentId(cloned.segments[0]?.id ?? null);
    showToast(`Loaded "${preset.name}" preset into studio.`);
  };

  const handleCreateBlankTrack = () => {
    const fresh = createNewCustomTrack(CUSTOM_TRACK_PRESETS[0]);
    setDraft(fresh);
    setSelectedSegmentId(fresh.segments[0]?.id ?? null);
    onSaveTrack(fresh);
    showToast(`Created "${fresh.name}".`);
  };

  const handleSaveCurrent = () => {
    if (draft.segments.length < 2) {
      setErrorMessage('Add at least 2 track segments before saving.');
      return;
    }
    onSaveTrack(draft);
    showToast(`Saved "${draft.name || 'Untitled Track'}" to Track Studio.`);
  };

  const handleCopyShareCode = async () => {
    const code = exportCustomTrackCode(draft);
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      showToast('Share code copied to clipboard.');
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setShareOpen(true);
      setStatusMessage('Copy the encoded track string from the share field below.');
    }
  };

  const handleImportCode = () => {
    const imported = importCustomTrackCode(importText);
    if (!imported) {
      setErrorMessage('Invalid track share code or JSON payload.');
      return;
    }
    setDraft(imported);
    onSaveTrack(imported);
    setSelectedSegmentId(imported.segments[0]?.id ?? null);
    setImportText('');
    showToast(`Imported & saved "${imported.name}".`);
  };

  const shareCode = useMemo(() => (shareOpen ? exportCustomTrackCode(draft) : ''), [draft, shareOpen]);

  return (
    <div className="fixed inset-0 top-14 z-20 overflow-y-auto p-6 bg-[#07090d]/90">
      <div className="max-w-7xl mx-auto bg-[#10141c] border border-white/14 rounded-2xl p-6 shadow-2xl">
        {/* Studio Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Modular 3D Track Studio</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-slate-300">
                {(compiled.blueprint.lengthMeters / 1000).toFixed(2)} km
              </span>
              <span aria-hidden="true">·</span>
              <span>{themeSpec.name}</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2 mt-0.5">
              <MapIcon className="w-5 h-5 text-amber-400" />
              <span>Custom Track Builder</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Select Saved Custom Track"
              value={tracks.some((t) => t.id === draft.id) ? draft.id : ''}
              onChange={(e) => {
                if (e.target.value) onSelectActiveTrack(e.target.value);
              }}
              className="bg-[#161c26] text-slate-100 text-xs font-medium px-3 py-2 rounded-lg border border-white/12 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              {!tracks.some((t) => t.id === draft.id) && (
                <option value="">Unsaved Draft ({draft.name})</option>
              )}
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.layout === 'point_to_point' ? 'Sprint' : `${t.laps}L`})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleCreateBlankTrack}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-200 bg-[#161c26] hover:bg-[#1f2735] border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>New Track</span>
            </button>

            {tracks.length > 1 && tracks.some((t) => t.id === draft.id) && (
              <button
                type="button"
                onClick={() => {
                  onDeleteTrack(draft.id);
                  showToast(`Deleted "${draft.name}".`);
                }}
                title="Delete selected custom track"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 hover:text-rose-200 bg-[#18141a] border border-rose-500/25 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShareOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#161c26] hover:bg-[#1f2735] border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-cyan-400" />
              <span>Share / Import</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#161c26] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Back to Garage
            </button>
          </div>
        </div>

        {/* Presets Bar & Notifications */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-3.5 border-b border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400 mr-1">Quick Presets:</span>
            {CUSTOM_TRACK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className="px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white bg-[#151b26] hover:bg-[#1d2534] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {preset.name}
              </button>
            ))}
          </div>

          {(statusMessage || errorMessage) && (
            <div
              className={`text-xs px-3 py-1.5 rounded-lg border ${
                errorMessage
                  ? 'bg-red-950/60 border-red-500/40 text-red-200'
                  : 'bg-emerald-950/50 border-emerald-500/35 text-emerald-200'
              }`}
            >
              {errorMessage || statusMessage}
            </div>
          )}
        </div>

        {/* Optional Share / Import Drawer */}
        {shareOpen && (
          <div className="my-4 p-4 rounded-xl bg-[#0c1017] border border-white/12 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-200">Export Track Code</span>
                <button
                  type="button"
                  onClick={() => void handleCopyShareCode()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded transition-colors cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                </button>
              </div>
              <input
                type="text"
                readOnly
                value={shareCode}
                onFocus={(e) => e.target.select()}
                aria-label="Exported Track Share Code"
                className="w-full bg-[#141a24] text-slate-300 font-mono-tabular text-[11px] px-3 py-2 rounded-lg border border-white/10"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-200">Import Track Code or JSON</span>
                <button
                  type="button"
                  onClick={handleImportCode}
                  disabled={!importText.trim()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 rounded transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Import Track</span>
                </button>
              </div>
              <input
                type="text"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste encoded track share string or JSON..."
                aria-label="Import Track Share Code"
                className="w-full bg-[#141a24] text-slate-100 text-xs px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              />
            </div>
          </div>
        )}

        {/* Main 2-Column Studio Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 my-5">
          {/* Left Column: Track Parameters, Themes & Live 2D Preview */}
          <div className="lg:col-span-5 space-y-5">
            {/* Live SVG Preview Card */}
            <div className="bg-[#0b0f16] border border-white/10 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-200">Top-Down Spline Preview</span>
                <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-slate-400">
                  <span>{draft.segments.length} segments</span>
                  <span aria-hidden="true">·</span>
                  <span>Peak +{svgGeometry.peakElevationM}m</span>
                </div>
              </div>

              <svg
                viewBox={`0 0 ${svgGeometry.viewW} ${svgGeometry.viewH}`}
                className="w-full h-60 rounded-lg bg-[#080b10] border border-white/6"
                role="img"
                aria-label="2D top-down preview of the custom race track"
              >
                {/* Road outer casing */}
                {svgGeometry.polyPoints && (
                  <polyline
                    fill="none"
                    stroke="#242c3a"
                    strokeWidth={Math.max(8, draft.roadHalfWidth * 0.9)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={svgGeometry.polyPoints}
                  />
                )}
                {/* Road inner surface */}
                {svgGeometry.polyPoints && (
                  <polyline
                    fill="none"
                    stroke="#475569"
                    strokeWidth={Math.max(4, draft.roadHalfWidth * 0.45)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={svgGeometry.polyPoints}
                  />
                )}

                {/* Highlight selected segment */}
                {svgGeometry.segmentHighlights.map((hl) =>
                  hl.id === selectedSegmentId && hl.points ? (
                    <polyline
                      key={hl.id}
                      fill="none"
                      stroke={themeSpec.accentHex}
                      strokeWidth="5.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={hl.points}
                    />
                  ) : null,
                )}

                {/* Pit Lane Bay Marker */}
                <g transform={`translate(${svgGeometry.pitPos.x.toFixed(1)}, ${svgGeometry.pitPos.y.toFixed(1)})`}>
                  <rect x="-8" y="-5" width="16" height="10" rx="2" fill="#06B6D4" />
                  <text
                    x="0"
                    y="15"
                    textAnchor="middle"
                    className="fill-cyan-300 text-[9px] font-mono-tabular font-bold"
                  >
                    PIT
                  </text>
                </g>

                {/* Start Gate */}
                <g transform={`translate(${svgGeometry.startPos.x.toFixed(1)}, ${svgGeometry.startPos.y.toFixed(1)})`}>
                  <circle r="6" fill="#10B981" stroke="#080b10" strokeWidth="2" />
                  <text
                    x="10"
                    y="3"
                    className="fill-emerald-300 text-[9px] font-mono-tabular font-bold"
                  >
                    START
                  </text>
                </g>

                {/* Point-to-Point Finish Gate */}
                {draft.layout === 'point_to_point' && (
                  <g transform={`translate(${svgGeometry.finishPos.x.toFixed(1)}, ${svgGeometry.finishPos.y.toFixed(1)})`}>
                    <circle r="6" fill="#F59E0B" stroke="#080b10" strokeWidth="2" />
                    <text
                      x="10"
                      y="3"
                      className="fill-amber-300 text-[9px] font-mono-tabular font-bold"
                    >
                      FINISH
                    </text>
                  </g>
                )}
              </svg>

              <div className="grid grid-cols-3 gap-2 pt-3 mt-3 border-t border-white/8 text-xs">
                <div>
                  <div className="text-[11px] text-slate-400">Track Length</div>
                  <div className="font-mono-tabular font-bold text-white">
                    {(compiled.blueprint.lengthMeters / 1000).toFixed(2)} km
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Format</div>
                  <div className="font-semibold text-amber-300">
                    {draft.layout === 'point_to_point'
                      ? 'Point-to-Point'
                      : `${draft.laps}-Lap Circuit`}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Road Width</div>
                  <div className="font-mono-tabular font-bold text-cyan-300">
                    {(draft.roadHalfWidth * 2).toFixed(1)}m
                  </div>
                </div>
              </div>
            </div>

            {/* Track Settings */}
            <div className="bg-[#141a24] border border-white/10 rounded-xl p-4 space-y-4">
              <div>
                <label htmlFor="custom-track-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Track Name
                </label>
                <input
                  id="custom-track-name"
                  type="text"
                  maxLength={36}
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full bg-[#0b0f16] text-white text-sm font-medium px-3 py-2 rounded-lg border border-white/12 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-300 mb-1.5">Layout Type</div>
                  <div className="flex p-1 bg-[#0b0f16] rounded-lg border border-white/10">
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, layout: 'circuit', laps: Math.max(1, prev.laps) }))}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                        draft.layout === 'circuit'
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Circuit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, layout: 'point_to_point', laps: 1 }))}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                        draft.layout === 'point_to_point'
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Sprint
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-300 mb-1.5">
                    Laps ({draft.layout === 'point_to_point' ? '1 Run' : `${draft.laps} Laps`})
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    disabled={draft.layout === 'point_to_point'}
                    value={draft.layout === 'point_to_point' ? 1 : draft.laps}
                    onChange={(e) => setDraft((prev) => ({ ...prev, laps: Number(e.target.value) }))}
                    className="w-full accent-amber-400 mt-2 disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <div className="flex justify-between text-xs text-slate-300 mb-1">
                    <span>Half-Width</span>
                    <span className="font-mono-tabular text-cyan-300">{draft.roadHalfWidth.toFixed(1)}m</span>
                  </div>
                  <input
                    type="range"
                    min={8.5}
                    max={16}
                    step={0.5}
                    value={draft.roadHalfWidth}
                    onChange={(e) => setDraft((prev) => ({ ...prev, roadHalfWidth: Number(e.target.value) }))}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-300 mb-1.5">Highway AI Traffic</div>
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, trafficEnabled: !prev.trafficEnabled }))}
                    className={`w-full py-1.5 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      draft.trafficEnabled
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#0b0f16] border-white/12 text-slate-400 hover:text-white'
                    }`}
                  >
                    {draft.trafficEnabled ? 'Live Traffic ON' : 'Clean Track (No Traffic)'}
                  </button>
                </div>
              </div>

              {/* Environment Theme Cards */}
              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">Environment & Surface Theme</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(Object.keys(TRACK_THEMES) as TrackThemeId[]).map((themeId) => {
                    const t = TRACK_THEMES[themeId];
                    const active = draft.theme === themeId;
                    return (
                      <button
                        key={themeId}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, theme: themeId }))}
                        className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#192334] border-amber-400 text-white'
                            : 'bg-[#0e131c] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{t.name}</span>
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: t.accentHex }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                          {t.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Segment Palette & Ordered Segment Node Editor */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {/* Segment Palette */}
            <div className="bg-[#141a24] border border-white/10 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Layers className="w-4 h-4 text-amber-400" />
                  <span>Add Modular Segment</span>
                </div>
                <span className="text-[11px] text-slate-400">
                  Click any segment to append to your layout
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(Object.keys(SEGMENT_CATALOG) as TrackSegmentType[]).map((segType) => {
                  const spec = SEGMENT_CATALOG[segType];
                  return (
                    <button
                      key={segType}
                      type="button"
                      onClick={() => handleAddSegment(segType)}
                      className="text-left p-2.5 rounded-lg bg-[#0e131c] hover:bg-[#192130] border border-white/10 hover:border-white/25 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-white">{spec.label}</span>
                        <Plus className="w-3.5 h-3.5 shrink-0" style={{ color: spec.accentHex }} />
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                        {spec.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Ordered Segment Sequence */}
            <div className="flex-1 bg-[#141a24] border border-white/10 rounded-xl p-4 flex flex-col min-h-[340px]">
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs font-semibold text-slate-200">
                  Track Segment Sequence ({draft.segments.length})
                </div>
                <div className="text-[11px] text-slate-400">
                  Select a node to highlight on preview &amp; tune length, turn angle, or elevation
                </div>
              </div>

              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {draft.segments.map((seg, idx) => {
                  const spec = SEGMENT_CATALOG[seg.type];
                  const isSelected = selectedSegmentId === seg.id;
                  const allowsTurn =
                    seg.type === 'curve_left' ||
                    seg.type === 'curve_right' ||
                    seg.type === 'hairpin_left' ||
                    seg.type === 'hairpin_right' ||
                    seg.type === 'hill_climb' ||
                    seg.type === 'descent';
                  const isSymmetricCurve =
                    seg.type === 'curve_left' ||
                    seg.type === 'curve_right' ||
                    seg.type === 'hairpin_left' ||
                    seg.type === 'hairpin_right';

                  return (
                    <div
                      key={seg.id}
                      onClick={() => setSelectedSegmentId(seg.id)}
                      className={`p-3 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#192232] border-amber-400/70'
                          : 'bg-[#0e131c] border-white/8 hover:border-white/20'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-tabular text-xs font-bold text-slate-400">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span
                            className="w-2 h-2 rounded-sm shrink-0"
                            style={{ backgroundColor: spec.accentHex }}
                          />
                          <input
                            type="text"
                            maxLength={28}
                            value={seg.label ?? spec.label}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => handleUpdateSegment(idx, { label: e.target.value })}
                            aria-label={`Segment ${idx + 1} label`}
                            className="bg-transparent text-xs font-bold text-white border-b border-transparent focus:border-amber-400 focus:outline-none px-0.5"
                          />
                          <span className="text-[11px] text-slate-400">· {spec.shortLabel}</span>
                        </div>

                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveSegment(idx, -1)}
                            aria-label="Move segment up"
                            className="p-1.5 rounded bg-[#151c28] text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.segments.length - 1}
                            onClick={() => handleMoveSegment(idx, 1)}
                            aria-label="Move segment down"
                            className="p-1.5 rounded bg-[#151c28] text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSegment(idx)}
                            aria-label="Delete segment"
                            className="p-1.5 rounded bg-[#1b141a] text-rose-300 hover:text-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div
                        className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div>
                          <div className="flex justify-between text-slate-400 mb-1">
                            <span>Length</span>
                            <span className="font-mono-tabular text-slate-200">{seg.lengthM}m</span>
                          </div>
                          <input
                            type="range"
                            min={60}
                            max={420}
                            step={10}
                            value={seg.lengthM}
                            onChange={(e) =>
                              handleUpdateSegment(idx, { lengthM: Number(e.target.value) })
                            }
                            className="w-full accent-amber-400"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-slate-400 mb-1">
                            <span>Turn Angle</span>
                            <span className="font-mono-tabular text-slate-200">
                              {allowsTurn ? `${seg.turnDeg}°` : 'Fixed'}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={isSymmetricCurve ? 10 : -90}
                            max={isSymmetricCurve ? 175 : 90}
                            step={5}
                            disabled={!allowsTurn}
                            value={allowsTurn ? (isSymmetricCurve ? Math.abs(seg.turnDeg) : seg.turnDeg) : 0}
                            onChange={(e) =>
                              handleUpdateSegment(idx, { turnDeg: Number(e.target.value) })
                            }
                            className="w-full accent-cyan-400 disabled:opacity-35"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-slate-400 mb-1">
                            <span>Elevation</span>
                            <span className="font-mono-tabular text-slate-200">
                              {seg.elevationDeltaM > 0 ? `+${seg.elevationDeltaM}m` : `${seg.elevationDeltaM}m`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-28}
                            max={28}
                            step={2}
                            value={seg.elevationDeltaM}
                            onChange={(e) =>
                              handleUpdateSegment(idx, { elevationDeltaM: Number(e.target.value) })
                            }
                            className="w-full accent-emerald-400"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Studio Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/10">
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <Flag className="w-3.5 h-3.5 text-amber-400" />
            <span>
              Custom tracks include a 3-bay Pit Service Station, personal-best Ghost recording &amp; career prize payouts.
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleSaveCurrent}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1a2230] hover:bg-[#243044] border border-white/15 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-cyan-400" />
              <span>Save Track</span>
            </button>
            <button
              type="button"
              onClick={() => onTestTrack(draft)}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Save &amp; Race Track</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
