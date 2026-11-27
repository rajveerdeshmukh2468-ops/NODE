import { Coins, Volume2, VolumeX } from 'lucide-react';
import type { User } from '../firebase';
import type { AppScreen, RaceMode, TrackId } from '../types/game';
import { TRACKS } from '../types/game';

interface TopBarProps {
  screen: AppScreen;
  onNavigate: (screen: AppScreen) => void;
  onStartRace: () => void;
  raceMode: RaceMode;
  onChangeRaceMode: (mode: RaceMode) => void;
  trackId: TrackId;
  customTrackName?: string;
  onChangeTrack: (trackId: TrackId) => void;
  driverName: string;
  onChangeDriverName: (name: string) => void;
  ghostEnabled: boolean;
  hasGhostReplay: boolean;
  onToggleGhost: () => void;
  credits: number;
  muted: boolean;
  onToggleMute: () => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopBar({
  screen,
  onNavigate,
  onStartRace,
  raceMode,
  onChangeRaceMode,
  trackId,
  customTrackName,
  onChangeTrack,
  driverName,
  onChangeDriverName,
  ghostEnabled,
  hasGhostReplay,
  onToggleGhost,
  credits,
  muted,
  onToggleMute,
  user,
  onSignIn,
  onSignOut,
}: TopBarProps) {
  return (
    <header className="relative z-20 flex items-center justify-between gap-6 px-6 py-3 bg-[#0e1218]/95 border-b border-white/10">
      {/* Zone 1: Single-element Brand Wordmark */}
      <button
        type="button"
        onClick={() => onNavigate('garage')}
        className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-amber-400 transition-colors cursor-pointer"
      >
        Apex Circuit GT
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav className="flex items-center gap-5 text-sm font-medium">
        <button
          type="button"
          onClick={() => onNavigate('garage')}
          className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors cursor-pointer ${
            screen === 'garage'
              ? 'text-amber-400 border-amber-400'
              : 'text-slate-300 border-transparent hover:text-white'
          }`}
        >
          Garage
        </button>
        <button
          type="button"
          onClick={() => onNavigate('shop')}
          className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors cursor-pointer ${
            screen === 'shop'
              ? 'text-amber-400 border-amber-400'
              : 'text-slate-300 border-transparent hover:text-white'
          }`}
        >
          Upgrade Shop
        </button>
        <button
          type="button"
          onClick={() => onNavigate('track_builder')}
          className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors cursor-pointer ${
            screen === 'track_builder'
              ? 'text-amber-400 border-amber-400'
              : 'text-slate-300 border-transparent hover:text-white'
          }`}
        >
          Track Builder
        </button>
        <button
          type="button"
          onClick={() => onNavigate('race')}
          className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors cursor-pointer ${
            screen === 'race'
              ? 'text-amber-400 border-amber-400'
              : 'text-slate-300 border-transparent hover:text-white'
          }`}
        >
          Race Track
        </button>
        <button
          type="button"
          onClick={() => onNavigate('leaderboard')}
          className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors cursor-pointer ${
            screen === 'leaderboard'
              ? 'text-amber-400 border-amber-400'
              : 'text-slate-300 border-transparent hover:text-white'
          }`}
        >
          Leaderboard
        </button>
        <button
          type="button"
          onClick={() => onNavigate('mechanics_log')}
          className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors cursor-pointer ${
            screen === 'mechanics_log'
              ? 'text-amber-400 border-amber-400'
              : 'text-slate-300 border-transparent hover:text-white'
          }`}
        >
          Mechanic&apos;s Log
        </button>

        {screen !== 'race' && (
          <div className="hidden md:flex items-center gap-3 pl-4 border-l border-white/10">
            <select
              aria-label="Select Circuit"
              value={trackId}
              onChange={(e) => onChangeTrack(e.target.value as TrackId)}
              className="bg-[#161c26] text-slate-200 text-xs font-medium px-2.5 py-1.5 rounded border border-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 max-w-44 truncate"
            >
              {(Object.keys(TRACKS) as TrackId[]).map((id) => (
                <option key={id} value={id}>
                  {id === 'city_boulevard'
                    ? `City Rival · ${TRACKS[id].name}`
                    : id === 'alpine_highway'
                      ? `Mountain Traffic · ${TRACKS[id].name}`
                      : id === 'custom_track'
                        ? `Custom · ${customTrackName || TRACKS[id].name}`
                        : TRACKS[id].isPointToPoint
                          ? `Straight Sprint · ${TRACKS[id].name}`
                          : TRACKS[id].name}
                </option>
              ))}
            </select>

            <select
              aria-label="Select Race Mode"
              value={raceMode}
              onChange={(e) => onChangeRaceMode(e.target.value as RaceMode)}
              className="bg-[#161c26] text-slate-200 text-xs font-medium px-2.5 py-1.5 rounded border border-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <option value="grand_prix">Grand Prix</option>
              <option value="time_trial">Time Trial</option>
            </select>

            <button
              type="button"
              onClick={onToggleGhost}
              title={
                hasGhostReplay
                  ? 'Toggle racing against your personal best Ghost Car'
                  : 'Ghost Mode enabled — complete a lap to record your PB Ghost'
              }
              className={`px-2.5 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                ghostEnabled
                  ? 'bg-sky-500/15 text-sky-300 border-sky-400/50'
                  : 'bg-[#161c26] text-slate-400 border-white/10 hover:text-slate-200'
              }`}
            >
              Ghost: {ghostEnabled ? (hasGhostReplay ? 'ON (PB)' : 'ON (Auto)') : 'OFF'}
            </button>

            <input
              type="text"
              aria-label="Driver Name"
              maxLength={24}
              value={driverName}
              onChange={(e) => onChangeDriverName(e.target.value)}
              placeholder="Driver Name"
              className="w-28 bg-[#161c26] text-slate-100 text-xs px-2.5 py-1.5 rounded border border-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            />
          </div>
        )}
      </nav>

      {/* Zone 3: Credits Wallet + Auth status + Audio + Primary Action */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('shop')}
          title="Open Pit Garage Upgrade Shop"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono-tabular font-bold text-amber-400 bg-[#161c26] hover:bg-[#1e2634] border border-amber-400/30 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Coins className="w-3.5 h-3.5" />
          <span>{credits.toLocaleString()} CR</span>
        </button>

        {user ? (
          <button
            type="button"
            onClick={onSignOut}
            title={`Signed in as ${user.displayName || user.email || 'Driver'} — Click to sign out`}
            className="hidden sm:inline-flex items-center px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-[#161c26] border border-white/10 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user.displayName?.split(' ')[0] || 'Account'} · Sign Out
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="hidden sm:inline-flex items-center px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white bg-[#161c26] border border-white/15 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign In to Sync
          </button>
        )}

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
          className="p-2 rounded bg-[#161c26] text-slate-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        {screen === 'race' ? (
          <button
            type="button"
            onClick={() => onNavigate('garage')}
            className="px-4 py-2 text-xs font-semibold text-slate-100 bg-[#1e2633] hover:bg-[#283244] border border-white/15 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Exit to Garage
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartRace}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Race
          </button>
        )}
      </div>
    </header>
  );
}
