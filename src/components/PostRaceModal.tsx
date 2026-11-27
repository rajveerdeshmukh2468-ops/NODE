import { CheckCircle2, Cloud, Coins, Flag, Trophy, Wrench } from 'lucide-react';
import {
  CAR_MODELS,
  FUEL_PUMPS,
  TIRE_COMPOUNDS,
  TRACKS,
  type CarModelId,
  type FuelPumpType,
  type PrizeBreakdown,
  type RaceMode,
  type ScoreBreakdown,
  type TireCompound,
  type TrackId,
} from '../types/game';
import { formatRaceTimeMs } from '../utils/leaderboard';

interface PostRaceModalProps {
  trackId: TrackId;
  customTrackName?: string;
  isCustomPointToPoint?: boolean;
  isCustomHighway?: boolean;
  carModel: CarModelId;
  mode: RaceMode;
  position: number;
  totalCars: number;
  bestLapMs: number;
  totalTimeMs: number;
  primaryPump: FuelPumpType;
  pumpSwaps: number;
  tireChangesCount: number;
  finalTireCompound: TireCompound;
  finalTireGripPct: number;
  pitEventsCount: number;
  nearMissCount?: number;
  trafficCollisions?: number;
  breakdown: ScoreBreakdown;
  prize: PrizeBreakdown | null;
  savedToCloud: boolean;
  isSignedIn: boolean;
  saving: boolean;
  onSignInAndSave: () => void;
  onRaceAgain: () => void;
  onOpenShop: () => void;
  onOpenLeaderboard: () => void;
  onOpenMechanicsLog: () => void;
  onBackToGarage: () => void;
}

export function PostRaceModal({
  trackId,
  customTrackName,
  isCustomPointToPoint,
  isCustomHighway,
  carModel,
  mode,
  position,
  totalCars,
  bestLapMs,
  totalTimeMs,
  primaryPump,
  pumpSwaps,
  tireChangesCount,
  finalTireCompound,
  finalTireGripPct,
  pitEventsCount,
  nearMissCount = 0,
  trafficCollisions = 0,
  breakdown,
  prize,
  savedToCloud,
  isSignedIn,
  saving,
  onSignInAndSave,
  onRaceAgain,
  onOpenShop,
  onOpenLeaderboard,
  onOpenMechanicsLog,
  onBackToGarage,
}: PostRaceModalProps) {
  const pump = FUEL_PUMPS[primaryPump];
  const tireSpec = TIRE_COMPOUNDS[finalTireCompound];
  const trackDisplayName =
    trackId === 'custom_track' && customTrackName ? customTrackName : TRACKS[trackId].name;
  const isP2P =
    trackId === 'custom_track' && typeof isCustomPointToPoint === 'boolean'
      ? isCustomPointToPoint
      : Boolean(TRACKS[trackId].isPointToPoint);
  const isHighway =
    trackId === 'custom_track' && typeof isCustomHighway === 'boolean'
      ? isCustomHighway
      : Boolean(TRACKS[trackId].isHighwayTraffic);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#07090d]/88">
      <div className="w-full max-w-xl bg-[#10141c] border border-white/14 rounded-2xl p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <span>{trackDisplayName}</span>
              <span aria-hidden="true">·</span>
              <span>{CAR_MODELS[carModel].label}</span>
              <span aria-hidden="true">·</span>
              <span>
                {mode === 'grand_prix'
                  ? TRACKS[trackId].isCityRivalMode
                    ? 'City Rival Race'
                    : isHighway
                      ? 'Mountain Highway Run'
                      : isP2P
                        ? 'Grand Prix Sprint'
                        : `${TRACKS[trackId].defaultLaps}-Lap Grand Prix`
                  : TRACKS[trackId].isCityRivalMode
                    ? 'City Boulevard Time Trial'
                    : isHighway
                      ? 'Highway Time Trial'
                      : isP2P
                        ? 'Sprint Time Trial'
                        : 'Time Trial'}
              </span>
            </div>
            <h2 className="font-display text-3xl font-bold text-white mt-1 flex items-center gap-2.5">
              <Flag className="w-6 h-6 text-amber-400" />
              <span>
                {mode === 'grand_prix'
                  ? `Finished P${position} of ${totalCars}`
                  : 'Time Trial Complete'}
              </span>
            </h2>
          </div>

          <div className="text-right">
            <div className="text-xs text-slate-400">Mechanics Score</div>
            <div className="font-mono-tabular text-3xl font-bold text-cyan-400">
              {breakdown.totalScore.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Core Times & Pit Summary */}
        <div className="grid grid-cols-4 gap-2.5 my-4">
          <div className="p-3 rounded-xl bg-[#151b26] border border-white/8">
            <div className="text-[11px] text-slate-400">Total Time</div>
            <div className="font-mono-tabular text-base font-bold text-white mt-0.5">
              {formatRaceTimeMs(totalTimeMs)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#151b26] border border-white/8">
            <div className="text-[11px] text-slate-400">Fastest Lap</div>
            <div className="font-mono-tabular text-base font-bold text-emerald-400 mt-0.5">
              {formatRaceTimeMs(bestLapMs)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#151b26] border border-white/8">
            <div className="text-[11px] text-slate-400">Petrol Pump</div>
            <div
              className="font-display text-sm font-bold mt-0.5"
              style={{ color: pump.accentHex }}
            >
              {pump.shortLabel}
            </div>
            <div className="text-[11px] text-slate-400">
              {pumpSwaps} swap{pumpSwaps === 1 ? '' : 's'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#151b26] border border-white/8">
            <div className="text-[11px] text-slate-400">Tires & Grip</div>
            <div
              className="font-display text-sm font-bold mt-0.5"
              style={{ color: tireSpec.accentHex }}
            >
              {tireSpec.shortLabel} · {finalTireGripPct}%
            </div>
            <div className="text-[11px] text-slate-400">
              {tireChangesCount} tire stop{tireChangesCount === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        {/* Score + Prize Cash Payout Breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <div className="space-y-1.5 text-xs bg-[#0c1017] border border-white/8 rounded-xl p-4">
            <div className="text-slate-300 font-semibold mb-2">Score Breakdown</div>
            <div className="flex justify-between">
              <span className="text-slate-400">Finish Position</span>
              <span className="font-mono-tabular text-slate-100">
                +{breakdown.positionPoints.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Lap Pace & Speed</span>
              <span className="font-mono-tabular text-slate-100">
                +{breakdown.lapPaceBonus.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Drift Style</span>
              <span className="font-mono-tabular text-amber-300">
                +{breakdown.driftPoints.toLocaleString()}
              </span>
            </div>
            {(breakdown.nearMissBonus > 0 || isHighway) && (
              <div className="flex justify-between">
                <span className="text-slate-400">
                  Near-Miss Traffic ({nearMissCount} passes
                  {trafficCollisions > 0 ? ` · ${trafficCollisions} hits` : ''})
                </span>
                <span className="font-mono-tabular text-sky-300">
                  +{breakdown.nearMissBonus.toLocaleString()}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-400">Clean Driving</span>
              <span className="font-mono-tabular text-emerald-300">
                +{breakdown.cleanDrivingBonus.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Pit Strategy</span>
              <span className="font-mono-tabular text-cyan-300">
                +{breakdown.pitStrategyBonus.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 text-xs bg-[#0c1017] border border-amber-400/25 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-slate-200 font-semibold inline-flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                <span>Prize Money Earned</span>
              </span>
              <span className="font-mono-tabular text-sm font-bold text-amber-400">
                +{prize ? prize.totalCashEarned.toLocaleString() : 0} CR
              </span>
            </div>
            {prize && (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-400">Placement Payout</span>
                  <span className="font-mono-tabular text-slate-100">
                    +{prize.placementPrize.toLocaleString()} CR
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Clean Driving Cash</span>
                  <span className="font-mono-tabular text-emerald-300">
                    +{prize.cleanBonusPrize.toLocaleString()} CR
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Fast Lap Pace Cash</span>
                  <span className="font-mono-tabular text-cyan-300">
                    +{prize.paceBonusPrize.toLocaleString()} CR
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Mechanics Score Cash</span>
                  <span className="font-mono-tabular text-amber-300">
                    +{prize.mechanicsBonusPrize.toLocaleString()} CR
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Cloud Sync Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#141a24] border border-white/10 mb-5 text-xs">
          {saving ? (
            <span className="text-slate-300">Saving personal best to Firestore...</span>
          ) : savedToCloud ? (
            <div className="flex items-center gap-2 text-emerald-300 font-medium">
              <CheckCircle2 className="w-4 h-4" />
              <span>Personal best synced to cloud Top 10 leaderboard.</span>
            </div>
          ) : !isSignedIn ? (
            <>
              <div className="flex items-center gap-2 text-slate-300">
                <Cloud className="w-4 h-4 text-amber-400" />
                <span>Saved locally. Sign in with Google to post to the global Top 10.</span>
              </div>
              <button
                type="button"
                onClick={onSignInAndSave}
                className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 transition-colors cursor-pointer"
              >
                Sign In & Sync
              </button>
            </>
          ) : (
            <span className="text-slate-300">Saved to local standings.</span>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onBackToGarage}
            className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#161c26] border border-white/10 rounded-lg transition-colors cursor-pointer"
          >
            Garage
          </button>
          <button
            type="button"
            onClick={onOpenShop}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-[#181f2c] hover:bg-[#222b3d] border border-amber-400/35 rounded-lg transition-colors cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Upgrade Shop</span>
          </button>
          {pitEventsCount > 0 && (
            <button
              type="button"
              onClick={onOpenMechanicsLog}
              className="px-3.5 py-2 text-xs font-semibold text-cyan-300 bg-[#161e2b] hover:bg-[#1e293b] border border-cyan-400/35 rounded-lg transition-colors cursor-pointer"
            >
              Mechanic&apos;s Log ({pitEventsCount})
            </button>
          )}
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1b2432] hover:bg-[#232e40] border border-white/15 rounded-lg transition-colors cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>Top 10</span>
          </button>
          <button
            type="button"
            onClick={onRaceAgain}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
          >
            Race Again
          </button>
        </div>
      </div>
    </div>
  );
}
