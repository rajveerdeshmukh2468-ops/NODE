import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, RefreshCw, Trophy } from 'lucide-react';
import {
  CAR_MODELS,
  FUEL_PUMPS,
  TRACKS,
  type CarModelId,
  type LeaderboardEntry,
  type LeaderboardMetric,
  type TrackId,
} from '../types/game';
import { fetchTop10Leaderboard, formatRaceTimeMs } from '../utils/leaderboard';

interface LeaderboardPanelProps {
  initialTrackId: TrackId;
  customTrackKey?: string;
  customTrackName?: string;
  initialCarModel?: CarModelId | 'all';
  currentUid: string | null;
  refreshToken: number;
  onStartRace: (trackId: TrackId) => void;
  onClose: () => void;
}

export function LeaderboardPanel({
  initialTrackId,
  customTrackKey,
  customTrackName,
  initialCarModel = 'all',
  currentUid,
  refreshToken,
  onStartRace,
  onClose,
}: LeaderboardPanelProps) {
  const [trackId, setTrackId] = useState<TrackId>(initialTrackId);
  const [carModel, setCarModel] = useState<CarModelId | 'all'>(initialCarModel);
  const [metric, setMetric] = useState<LeaderboardMetric>('totalTimeMs');

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'firestore' | 'local_fallback'>('firestore');
  const [indexUrl, setIndexUrl] = useState<string | null>(null);
  const [indexMessage, setIndexMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const trackLabel =
    trackId === 'custom_track' && customTrackName ? customTrackName : TRACKS[trackId].name;

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const result = await fetchTop10Leaderboard({
        trackId,
        customTrackKey: trackId === 'custom_track' ? customTrackKey : undefined,
        carModel,
        metric,
      });
      setEntries(result.entries);
      setSource(result.source);
      setIndexUrl(result.indexRequiredUrl);
      setIndexMessage(result.indexBuildingMessage);
      setErrorMsg(result.errorMessage);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [trackId, customTrackKey, carModel, metric]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard, refreshToken]);

  return (
    <div className="fixed inset-x-0 top-14 bottom-0 z-20 flex items-center justify-center p-6 bg-[#090c10]/88">
      <div className="w-full max-w-5xl max-h-full flex flex-col bg-[#10141c] border border-white/12 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{trackLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                {trackId === 'custom_track'
                  ? 'Local Custom Track Standings'
                  : source === 'firestore'
                    ? 'Cloud Firestore Top 10'
                    : 'Local Session Fallback'}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2 mt-0.5">
              <Trophy className="w-5 h-5 text-amber-400" />
              <span>Circuit Top 10 Leaderboard</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Track Selector */}
            <select
              aria-label="Track Filter"
              value={trackId}
              onChange={(e) => setTrackId(e.target.value as TrackId)}
              className="bg-[#161c26] text-slate-100 text-xs font-medium px-3 py-2 rounded-lg border border-white/12 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              {(Object.keys(TRACKS) as TrackId[]).map((id) => (
                <option key={id} value={id}>
                  {id === 'custom_track' && customTrackName
                    ? `Custom · ${customTrackName}`
                    : TRACKS[id].name}
                </option>
              ))}
            </select>

            {/* Car Model Filter Dropdown */}
            <select
              aria-label="Car Model Filter"
              value={carModel}
              onChange={(e) => setCarModel(e.target.value as CarModelId | 'all')}
              className="bg-[#161c26] text-slate-100 text-xs font-medium px-3 py-2 rounded-lg border border-white/12 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <option value="all">All Cars</option>
              {(Object.keys(CAR_MODELS) as CarModelId[]).map((slug) => (
                <option key={slug} value={slug}>
                  {CAR_MODELS[slug].label}
                </option>
              ))}
            </select>

            {/* Time Metric Toggle (Total Time vs Best Lap) */}
            <div className="flex items-center gap-1 p-1 bg-[#0b0e14] rounded-lg border border-white/10">
              <button
                type="button"
                onClick={() => setMetric('totalTimeMs')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  metric === 'totalTimeMs'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Total Time
              </button>
              <button
                type="button"
                onClick={() => setMetric('bestLapMs')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  metric === 'bestLapMs'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Best Lap
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              aria-label="Refresh Leaderboard"
              className="p-2 rounded-lg bg-[#161c26] text-slate-300 hover:text-white border border-white/12 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Missing Composite Index / Error Notice */}
        {indexMessage && (
          <div className="mx-6 mt-4 p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/35 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{indexMessage}</span>
            </div>
            {indexUrl && (
              <a
                href={indexUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Firebase Index Builder</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {/* Leaderboard Table */}
        <div className="flex-1 overflow-y-auto custom-scroll px-6 py-4">
          {loading ? (
            <div className="py-16 text-center text-sm text-slate-400">
              Loading leaderboard standings...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-16 text-center">
              <div className="font-display text-lg font-semibold text-white mb-1">
                No Recorded Times Yet
              </div>
              <p className="text-sm text-slate-400 max-w-md mx-auto mb-4">
                Complete a {TRACKS[trackId].isPointToPoint ? 'sprint run' : `${TRACKS[trackId].defaultLaps}-lap run`} on {trackLabel}
                {carModel !== 'all' ? ` driving the ${CAR_MODELS[carModel].label}` : ''} to set the benchmark time.
              </p>
              <button
                type="button"
                onClick={() => onStartRace(trackId)}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
              >
                Race This Circuit
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[11px] font-semibold text-slate-400">
                  <th className="py-2.5 pr-3">Rank</th>
                  <th className="py-2.5 px-3">Driver</th>
                  <th className="py-2.5 px-3">Car Model</th>
                  <th className="py-2.5 px-3">Fuel Pump</th>
                  <th className="py-2.5 px-3 text-right">
                    {metric === 'totalTimeMs' ? 'Total Time' : 'Best Lap'}
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    {metric === 'totalTimeMs' ? 'Best Lap' : 'Total Time'}
                  </th>
                  <th className="py-2.5 pl-3 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 text-sm">
                {entries.map((entry, index) => {
                  const rank = index + 1;
                  const isOwn = currentUid ? entry.uid === currentUid : entry.isLocalOnly;
                  const modelLabel = CAR_MODELS[entry.carModel]?.label ?? entry.carModel;
                  const pumpSpec = FUEL_PUMPS[entry.primaryPump] ?? FUEL_PUMPS.octane95;
                  const primaryTime =
                    metric === 'totalTimeMs' ? entry.totalTimeMs : entry.bestLapMs;
                  const secondaryTime =
                    metric === 'totalTimeMs' ? entry.bestLapMs : entry.totalTimeMs;

                  return (
                    <tr
                      key={entry.id}
                      className={`transition-colors ${
                        isOwn ? 'bg-amber-400/8' : 'hover:bg-white/4'
                      }`}
                    >
                      <td className="py-3 pr-3 font-mono-tabular font-bold">
                        <span
                          className={
                            rank === 1
                              ? 'text-amber-400'
                              : rank === 2
                                ? 'text-slate-200'
                                : rank === 3
                                  ? 'text-orange-400'
                                  : 'text-slate-400'
                          }
                        >
                          #{rank}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: entry.bodyColor }}
                          />
                          <span className="font-semibold text-white">
                            {entry.displayName}
                          </span>
                          {entry.isLocalOnly && (
                            <span className="text-[11px] text-slate-400">Local</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-300 text-xs">
                        {modelLabel}
                      </td>
                      <td className="py-3 px-3 text-xs font-medium" style={{ color: pumpSpec.accentHex }}>
                        {pumpSpec.shortLabel}
                        {entry.pumpSwaps > 0 ? ` · ${entry.pumpSwaps} swap` : ''}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular font-bold text-white">
                        {formatRaceTimeMs(primaryTime)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-slate-400">
                        {formatRaceTimeMs(secondaryTime)}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono-tabular font-semibold text-cyan-400">
                        {entry.bestScore.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-white/10 bg-[#0d1017]">
          <div className="text-xs text-slate-400">
            Records track each player&apos;s personal best per track and car model.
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
              onClick={() => onStartRace(trackId)}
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
