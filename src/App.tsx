import { useCallback, useEffect, useRef, useState } from 'react';
import { CustomTrackBuilder } from './components/CustomTrackBuilder';
import { GarageDock } from './components/GarageDock';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { MechanicsLogPanel } from './components/MechanicsLogPanel';
import { PostRaceModal } from './components/PostRaceModal';
import { RacingHud } from './components/RacingHud';
import { TopBar } from './components/TopBar';
import { UpgradeShopPanel } from './components/UpgradeShopPanel';
import { soundEngine } from './engine/audio';
import {
  RaceWorld,
  type NewGhostBestPayload,
  type PitSessionPayload,
  type RaceFinishPayload,
} from './engine/RaceWorld';
import {
  auth,
  onAuthStateChanged,
  signInWithGoogle,
  signOutUser,
  testConnection,
  type User,
} from './firebase';
import {
  DEFAULT_CAR_CONFIG,
  FUEL_PUMPS,
  OPTIMAL_SHIFT_RPM,
  REDLINE_RPM,
  TRACKS,
  type AppScreen,
  type CarConfig,
  type CarModelId,
  type CustomTrackConfig,
  type FuelPumpType,
  type GhostReplay,
  type PlayerProfile,
  type PrizeBreakdown,
  type RaceMode,
  type ScoreBreakdown,
  type TelemetryData,
  type TireCompound,
  type TrackId,
  type UpgradeCategory,
} from './types/game';
import {
  compileCustomTrackToBlueprint,
  deleteCustomTrack,
  getActiveCustomTrackId,
  loadCustomTracks,
  setActiveCustomTrackId,
  upsertCustomTrack,
} from './utils/customTracks';
import {
  awardRacePrize,
  createDefaultProfile,
  fetchPlayerProfile,
  purchaseCarUpgrade,
} from './utils/economy';
import { fetchPersonalBestGhost, savePersonalBestGhost } from './utils/ghost';
import {
  calculateScoreBreakdown,
  sanitizeDriverName,
  saveRaceResult,
} from './utils/leaderboard';
import { saveMechanicLog } from './utils/mechanicsLog';

const INITIAL_TELEMETRY: TelemetryData = {
  phase: 'idle',
  countdownValue: 3,
  speedKmh: 0,
  rpm: 1250,
  gear: 1,
  transmission: 'auto',
  shiftLightState: 'none',
  revLimiterActive: false,
  redlineRpm: REDLINE_RPM,
  optimalShiftRpm: OPTIMAL_SHIFT_RPM,
  fuelPct: 100,
  tireGripPct: 100,
  activeTireCompound: 'medium',
  requestedPitTireCompound: 'medium',
  tireTempC: 76,
  corneringIntensityPct: 0,
  surfaceContact: 'asphalt',
  tireWarning: false,
  tireChangesCount: 0,
  pitTireProgressPct: 100,
  pitTireCompleted: true,
  nitroPct: 100,
  activePump: 'octane102',
  isNearPit: false,
  isInPitBay: false,
  pitBayNumber: null,
  pitProgressPct: 100,
  lap: 1,
  totalLaps: 1,
  position: 1,
  totalCars: 4,
  raceTimeMs: 0,
  currentLapMs: 0,
  bestLapMs: null,
  driftScore: 0,
  cleanBonusScore: 1000,
  pitSwapsCount: 0,
  liveScore: 0,
  isDrifting: false,
  isBoosting: false,
  cameraPreset: 'chase',
  minimapBlips: [],
  pitPositionNorm: { x: 0, z: 0 },
  trackOutlineNorm: [],
  fuelWarning: false,
  statusBanner: null,
  ghostEnabled: true,
  ghostActive: false,
  ghostBestLapMs: null,
  ghostDeltaMs: null,
  sprintProgressPct: 0,
  distanceRemainingM: 854,
  isHighwayMode: false,
  nearMissCount: 0,
  nearMissChain: 0,
  nearMissMultiplier: 1,
  nearMissBonusScore: 0,
  trafficCollisions: 0,
  engineTempC: 84,
  ignitionOn: true,
  headlightsMode: 'low',
  hazardsOn: false,
  wipersOn: false,
  hornActive: false,
  isPaused: false,
  acOn: true,
  throttleActive: false,
  brakeActive: false,
  steerAngleRad: 0,
};

interface FinishedRaceState {
  payload: RaceFinishPayload;
  breakdown: ScoreBreakdown;
  prize: PrizeBreakdown | null;
  carModel: CarConfig['carModel'];
  bodyColor: string;
  savedToCloud: boolean;
  saving: boolean;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<RaceWorld | null>(null);

  const [screen, setScreen] = useState<AppScreen>('garage');
  const [carConfig, setCarConfig] = useState<CarConfig>(DEFAULT_CAR_CONFIG);
  const [trackId, setTrackId] = useState<TrackId>('straight_strip');
  const [raceMode, setRaceMode] = useState<RaceMode>('grand_prix');
  const [driverName, setDriverName] = useState<string>('Driver 01');
  const [ghostEnabled, setGhostEnabled] = useState<boolean>(true);
  const [activeGhost, setActiveGhost] = useState<GhostReplay | null>(null);
  const [muted, setMuted] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState<TelemetryData>(INITIAL_TELEMETRY);

  const [customTracks, setCustomTracks] = useState<CustomTrackConfig[]>(() => loadCustomTracks());
  const [activeCustomTrackId, setActiveCustomTrackIdState] = useState<string>(() =>
    getActiveCustomTrackId(),
  );
  const activeCustomTrack =
    customTracks.find((t) => t.id === activeCustomTrackId) ?? customTracks[0];

  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [playerProfile, setPlayerProfile] = useState<PlayerProfile>(() =>
    createDefaultProfile(auth.currentUser?.uid || 'local_driver'),
  );
  const [purchasingKey, setPurchasingKey] = useState<string | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [leaderboardRefreshToken, setLeaderboardRefreshToken] = useState(0);
  const [mechanicLogRefreshToken, setMechanicLogRefreshToken] = useState(0);
  const [finishedRace, setFinishedRace] = useState<FinishedRaceState | null>(null);

  const latestConfigRef = useRef(carConfig);
  const latestDriverRef = useRef(driverName);
  const latestUserRef = useRef(user);
  const latestCustomTrackRef = useRef(activeCustomTrack);
  latestConfigRef.current = carConfig;
  latestDriverRef.current = driverName;
  latestUserRef.current = user;
  latestCustomTrackRef.current = activeCustomTrack;

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (nextUser?.displayName) {
        setDriverName((prev) =>
          prev === 'Driver 01' ? sanitizeDriverName(nextUser.displayName!) : prev,
        );
      }
    });
    return () => unsub();
  }, []);

  // Load & sync player economy profile (credits + car upgrades)
  useEffect(() => {
    let cancelled = false;
    void fetchPlayerProfile({
      uid: user?.uid ?? null,
      emailVerified: Boolean(user?.emailVerified),
    }).then((profile) => {
      if (cancelled) return;
      setPlayerProfile(profile);
      worldRef.current?.setCarUpgrades(profile.carUpgrades);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, user?.emailVerified]);

  // Load Personal Best Ghost Replay whenever trackId, active custom track, carModel, or auth user changes
  useEffect(() => {
    let cancelled = false;
    setActiveGhost(null);
    worldRef.current?.setGhostReplay(null);
    void fetchPersonalBestGhost({
      trackId,
      customTrackKey: trackId === 'custom_track' ? activeCustomTrack.id : undefined,
      carModel: carConfig.carModel,
      uid: user?.uid ?? null,
      emailVerified: Boolean(user?.emailVerified),
    }).then((replay) => {
      if (cancelled) return;
      setActiveGhost(replay);
      worldRef.current?.setGhostReplay(replay);
    });
    return () => {
      cancelled = true;
    };
  }, [trackId, activeCustomTrack.id, carConfig.carModel, user?.uid, user?.emailVerified]);

  const handleNewGhostBest = useCallback(async (payload: NewGhostBestPayload) => {
    const activeUser = latestUserRef.current;
    const customTrack = latestCustomTrackRef.current;
    const result = await savePersonalBestGhost({
      uid: activeUser?.uid ?? null,
      emailVerified: Boolean(activeUser?.emailVerified),
      trackId: payload.trackId,
      customTrackKey: payload.trackId === 'custom_track' ? customTrack.id : undefined,
      carModel: payload.carModel,
      bestLapMs: payload.bestLapMs,
      aeroKit: payload.aeroKit,
      bodyColor: payload.bodyColor,
      frames: payload.frames,
    });
    setActiveGhost(result.replay);
  }, []);

  const handlePitSessionRecorded = useCallback(async (payload: PitSessionPayload) => {
    if (payload.pitEvents.length === 0) return;
    const activeUser = latestUserRef.current;
    await saveMechanicLog({
      uid: activeUser?.uid ?? null,
      emailVerified: Boolean(activeUser?.emailVerified),
      displayName: latestDriverRef.current,
      trackId: payload.trackId,
      carModel: payload.carModel,
      primaryPump: payload.primaryPump,
      pitEvents: payload.pitEvents,
    });
    setMechanicLogRefreshToken((t) => t + 1);
  }, []);

  const persistCompletedRace = useCallback(
    async (
      payload: RaceFinishPayload,
      breakdown: ScoreBreakdown,
      cfg: CarConfig,
      name: string,
      activeUser: User | null,
    ) => {
      const customTrack = latestCustomTrackRef.current;
      const customKey = payload.trackId === 'custom_track' ? customTrack.id : undefined;

      const res = await saveRaceResult({
        uid: activeUser?.uid ?? null,
        emailVerified: Boolean(activeUser?.emailVerified),
        displayName: name,
        trackId: payload.trackId,
        customTrackKey: customKey,
        carModel: cfg.carModel,
        mode: payload.mode,
        position: payload.position,
        totalCars: payload.totalCars,
        bestLapMs: payload.bestLapMs,
        totalTimeMs: payload.totalTimeMs,
        primaryPump: payload.primaryPump,
        pumpSwaps: payload.pumpSwaps,
        bodyColor: cfg.bodyColor,
        totalScore: breakdown.totalScore,
      });

      if (payload.pitEvents.length > 0) {
        await saveMechanicLog({
          uid: activeUser?.uid ?? null,
          emailVerified: Boolean(activeUser?.emailVerified),
          displayName: name,
          trackId: payload.trackId,
          carModel: cfg.carModel,
          primaryPump: payload.primaryPump,
          pitEvents: payload.pitEvents,
        });
        setMechanicLogRefreshToken((t) => t + 1);
      }

      if (payload.recordedBestFrames.length >= 10) {
        const ghostSave = await savePersonalBestGhost({
          uid: activeUser?.uid ?? null,
          emailVerified: Boolean(activeUser?.emailVerified),
          trackId: payload.trackId,
          customTrackKey: customKey,
          carModel: cfg.carModel,
          bestLapMs: payload.bestLapMs,
          aeroKit: cfg.aeroKit,
          bodyColor: cfg.bodyColor,
          frames: payload.recordedBestFrames,
        });
        setActiveGhost(ghostSave.replay);
      }

      const prizeRes = await awardRacePrize({
        uid: activeUser?.uid ?? null,
        emailVerified: Boolean(activeUser?.emailVerified),
        trackId: payload.trackId,
        mode: payload.mode,
        position: payload.position,
        totalCars: payload.totalCars,
        bestLapMs: payload.bestLapMs,
        totalTimeMs: payload.totalTimeMs,
        cleanBonusScore: payload.cleanBonusScore,
        nearMissBonusScore: payload.nearMissBonusScore,
        totalScore: breakdown.totalScore,
        isPointToPoint:
          payload.trackId === 'custom_track'
            ? customTrack.layout === 'point_to_point'
            : Boolean(TRACKS[payload.trackId].isPointToPoint),
      });
      setPlayerProfile(prizeRes.profile);
      worldRef.current?.setCarUpgrades(prizeRes.profile.carUpgrades);

      setFinishedRace((prev) =>
        prev
          ? {
              ...prev,
              prize: prizeRes.prize,
              savedToCloud: res.savedToCloud,
              saving: false,
            }
          : null,
      );
      setLeaderboardRefreshToken((t) => t + 1);
    },
    [],
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const world = new RaceWorld(
      container,
      latestConfigRef.current,
      trackId,
      (nextTelemetry) => {
        setTelemetry(nextTelemetry);
      },
      (payload) => {
        const cfg = latestConfigRef.current;
        const breakdown = calculateScoreBreakdown({
          mode: payload.mode,
          position: payload.position,
          totalCars: payload.totalCars,
          bestLapMs: payload.bestLapMs,
          totalTimeMs: payload.totalTimeMs,
          driftScore: payload.driftScore,
          nearMissBonusScore: payload.nearMissBonusScore,
          cleanDrivingBonus: payload.cleanBonusScore,
          pumpSwaps: payload.pumpSwaps,
          primaryPump: payload.primaryPump,
        });

        setFinishedRace({
          payload,
          breakdown,
          prize: null,
          carModel: cfg.carModel,
          bodyColor: cfg.bodyColor,
          savedToCloud: false,
          saving: true,
        });

        void persistCompletedRace(
          payload,
          breakdown,
          cfg,
          latestDriverRef.current,
          latestUserRef.current,
        );
      },
      (ghostPayload) => {
        void handleNewGhostBest(ghostPayload);
      },
      (pitPayload) => {
        void handlePitSessionRecorded(pitPayload);
      },
      activeCustomTrack,
    );

    world.setGhostEnabled(ghostEnabled);
    world.setCarUpgrades(playerProfile.carUpgrades);
    worldRef.current = world;
    return () => {
      world.dispose();
      worldRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCarConfigChange = (next: CarConfig) => {
    setCarConfig(next);
    worldRef.current?.setCarConfig(next);
  };

  const handleTrackChange = (nextTrack: TrackId) => {
    setTrackId(nextTrack);
    if (nextTrack === 'custom_track') {
      worldRef.current?.setCustomTrack(activeCustomTrack, true);
    } else {
      worldRef.current?.setTrack(nextTrack);
    }
  };

  const handleSaveCustomTrack = (saved: CustomTrackConfig) => {
    const nextList = upsertCustomTrack(customTracks, saved);
    setCustomTracks(nextList);
    setActiveCustomTrackIdState(saved.id);
    worldRef.current?.setCustomTrack(saved, trackId === 'custom_track');
  };

  const handleDeleteCustomTrack = (id: string) => {
    const nextList = deleteCustomTrack(customTracks, id);
    setCustomTracks(nextList);
    const nextActive = nextList[0];
    setActiveCustomTrackId(nextActive.id);
    setActiveCustomTrackIdState(nextActive.id);
    worldRef.current?.setCustomTrack(nextActive, trackId === 'custom_track');
  };

  const handleSelectActiveCustomTrack = (id: string) => {
    const found = customTracks.find((t) => t.id === id);
    if (!found) return;
    setActiveCustomTrackId(found.id);
    setActiveCustomTrackIdState(found.id);
    worldRef.current?.setCustomTrack(found, trackId === 'custom_track');
  };

  const handleTestCustomTrack = (saved: CustomTrackConfig) => {
    const nextList = upsertCustomTrack(customTracks, saved);
    setCustomTracks(nextList);
    setActiveCustomTrackIdState(saved.id);
    setTrackId('custom_track');
    worldRef.current?.setCustomTrack(saved, true);
    soundEngine.init();
    setFinishedRace(null);
    setScreen('race');
    worldRef.current?.startRace(raceMode);
  };

  const handleToggleGhost = () => {
    const next = !ghostEnabled;
    setGhostEnabled(next);
    worldRef.current?.setGhostEnabled(next);
  };

  const handleStartRace = (overrideTrackId?: TrackId) => {
    soundEngine.init();
    setFinishedRace(null);
    worldRef.current?.setShopShowcase(false);
    if (overrideTrackId && overrideTrackId !== trackId) {
      setTrackId(overrideTrackId);
      worldRef.current?.setTrack(overrideTrackId);
    }
    setScreen('race');
    worldRef.current?.startRace(raceMode);
  };

  const handleNavigate = (nextScreen: AppScreen) => {
    setFinishedRace(null);
    setScreen(nextScreen);
    if (nextScreen === 'race') {
      soundEngine.init();
      worldRef.current?.setShopShowcase(false);
      worldRef.current?.startRace(raceMode);
    } else {
      worldRef.current?.setViewMode('garage');
      worldRef.current?.setShopShowcase(nextScreen === 'shop');
    }
  };

  const handleToggleMute = () => {
    soundEngine.init();
    const nextMuted = !muted;
    setMuted(nextMuted);
    soundEngine.setMuted(nextMuted);
  };

  const handleSignIn = async () => {
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser && finishedRace && !finishedRace.savedToCloud) {
        setFinishedRace((prev) => (prev ? { ...prev, saving: true } : null));
        await persistCompletedRace(
          finishedRace.payload,
          finishedRace.breakdown,
          { ...carConfig, carModel: finishedRace.carModel, bodyColor: finishedRace.bodyColor },
          signedInUser.displayName || driverName,
          signedInUser,
        );
      }
    } catch (err) {
      console.error('Sign in failed:', err);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const handleSelectPump = (pump: FuelPumpType) => {
    worldRef.current?.selectPitPump(pump);
  };

  const handleSelectTire = (compound: TireCompound) => {
    worldRef.current?.selectPitTire(compound);
  };

  const handleSelectShopCar = (modelId: CarModelId) => {
    setShopError(null);
    if (carConfig.carModel !== modelId) {
      if (modelId === 'police_supercar') {
        handleCarConfigChange({
          ...carConfig,
          carModel: 'police_supercar',
          bodyColor: '#1E232B',
          paintFinish: 'matte',
        });
      } else if (modelId === 'magnite_gt') {
        handleCarConfigChange({
          ...carConfig,
          carModel: 'magnite_gt',
          bodyColor: '#B91C1C',
          paintFinish: 'metallic',
          rimStyle: 'five_spoke',
          rimFinish: 'silver',
        });
      } else if (modelId === 'aventador') {
        handleCarConfigChange({
          ...carConfig,
          carModel: 'aventador',
          bodyColor: '#E68A00',
          paintFinish: 'metallic',
          rimStyle: 'mesh_forged',
          rimFinish: 'anthracite',
        });
      } else if (modelId === 'f1_car') {
        handleCarConfigChange({
          ...carConfig,
          carModel: 'f1_car',
          bodyColor: '#D92626',
          paintFinish: 'gloss',
          rimStyle: 'turbofan',
          rimFinish: 'anthracite',
        });
      } else {
        handleCarConfigChange({ ...carConfig, carModel: modelId });
      }
    }
  };

  const handlePurchaseUpgrade = async (carModel: CarModelId, category: UpgradeCategory) => {
    const opKey = `${carModel}:${category}`;
    setPurchasingKey(opKey);
    setShopError(null);
    const result = await purchaseCarUpgrade({
      uid: user?.uid ?? null,
      emailVerified: Boolean(user?.emailVerified),
      currentProfile: playerProfile,
      carModel,
      category,
    });
    setPurchasingKey(null);
    if (!result.ok) {
      setShopError(result.error);
      return;
    }
    setPlayerProfile(result.profile);
    worldRef.current?.setCarUpgrades(result.profile.carUpgrades);
    worldRef.current?.triggerUpgradeInstallEffect(category);
    soundEngine.playPitSwapChime();
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b0d10]">
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="3D Car Racing Viewport"
      />

      <TopBar
        screen={screen}
        onNavigate={handleNavigate}
        onStartRace={() => handleStartRace()}
        raceMode={raceMode}
        onChangeRaceMode={setRaceMode}
        trackId={trackId}
        customTrackName={activeCustomTrack.name}
        onChangeTrack={handleTrackChange}
        driverName={driverName}
        onChangeDriverName={setDriverName}
        ghostEnabled={ghostEnabled}
        hasGhostReplay={Boolean(activeGhost)}
        onToggleGhost={handleToggleGhost}
        credits={playerProfile.credits}
        muted={muted}
        onToggleMute={handleToggleMute}
        user={user}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      {screen === 'garage' && (
        <>
          <div className="fixed top-16 left-6 z-10 flex flex-col gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#0e1218]/92 border border-white/12 rounded-lg w-fit">
              {(Object.keys(TRACKS) as TrackId[]).map((id) => {
                const active = trackId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleTrackChange(id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {id === 'straight_strip'
                      ? 'Straight Sprint'
                      : id === 'alpine_highway'
                        ? 'Alpine Highway'
                        : id === 'city_boulevard'
                          ? 'Metro Boulevard'
                          : id === 'custom_track'
                            ? activeCustomTrack.name
                            : TRACKS[id].name}
                  </button>
                );
              })}
            </div>
            <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
              <span className="pointer-events-none">
                {trackId === 'custom_track' ? activeCustomTrack.name : TRACKS[trackId].name}
              </span>
              <span aria-hidden="true">·</span>
              <span className="pointer-events-none">
                {trackId === 'custom_track'
                  ? `${(compileCustomTrackToBlueprint(activeCustomTrack).blueprint.lengthMeters / 1000).toFixed(2)} km · ${
                      activeCustomTrack.layout === 'point_to_point'
                        ? 'Custom Sprint'
                        : `${activeCustomTrack.laps} Laps`
                    }`
                  : TRACKS[trackId].lengthLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="pointer-events-none">
                Fuel:{' '}
                <strong style={{ color: FUEL_PUMPS[carConfig.startingPump].accentHex }}>
                  {FUEL_PUMPS[carConfig.startingPump].name}
                </strong>
              </span>
              {ghostEnabled && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-sky-300 pointer-events-none">
                    {activeGhost ? 'PB Ghost Ready' : 'Ghost Auto-Record'}
                  </span>
                </>
              )}
              {trackId === 'custom_track' && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => handleNavigate('track_builder')}
                    className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                  >
                    Edit in Studio
                  </button>
                </>
              )}
            </div>
          </div>
          <GarageDock
            config={carConfig}
            upgrades={playerProfile.carUpgrades[carConfig.carModel]}
            onChange={handleCarConfigChange}
            onOpenShop={() => handleNavigate('shop')}
          />
        </>
      )}

      {screen === 'shop' && (
        <UpgradeShopPanel
          profile={playerProfile}
          selectedCarModel={carConfig.carModel}
          onSelectCarModel={handleSelectShopCar}
          onPurchaseUpgrade={handlePurchaseUpgrade}
          onFocusCategory={(cat) => worldRef.current?.setShopFocusCategory(cat)}
          purchasingKey={purchasingKey}
          errorMessage={shopError}
          onStartRace={() => handleStartRace()}
          onClose={() => handleNavigate('garage')}
        />
      )}

      {screen === 'track_builder' && (
        <CustomTrackBuilder
          tracks={customTracks}
          activeTrack={activeCustomTrack}
          onSaveTrack={handleSaveCustomTrack}
          onDeleteTrack={handleDeleteCustomTrack}
          onSelectActiveTrack={handleSelectActiveCustomTrack}
          onTestTrack={handleTestCustomTrack}
          onClose={() => handleNavigate('garage')}
        />
      )}

      {screen === 'race' && (
        <RacingHud
          telemetry={telemetry}
          isPointToPoint={
            trackId === 'custom_track'
              ? activeCustomTrack.layout === 'point_to_point'
              : Boolean(TRACKS[trackId].isPointToPoint)
          }
          isHighwayMode={
            trackId === 'custom_track'
              ? activeCustomTrack.trafficEnabled
              : Boolean(TRACKS[trackId].isHighwayTraffic)
          }
          onSelectPump={handleSelectPump}
          onSelectTire={handleSelectTire}
          onTogglePause={() => worldRef.current?.togglePause()}
          onExitToGarage={() => handleNavigate('garage')}
          onToggleTransmission={() => {
            const nextMode = telemetry.transmission === 'auto' ? 'manual' : 'auto';
            worldRef.current?.setTransmissionMode(nextMode);
            setCarConfig((prev) => ({ ...prev, transmission: nextMode }));
          }}
          onShiftUp={() => worldRef.current?.shiftUp()}
          onShiftDown={() => worldRef.current?.shiftDown()}
          onToggleHeadlights={() => worldRef.current?.toggleHeadlights()}
          onToggleHazards={() => worldRef.current?.toggleHazards()}
          onToggleWipers={() => worldRef.current?.toggleWipers()}
          onToggleIgnition={() => worldRef.current?.toggleIgnition()}
          onToggleAc={() => worldRef.current?.toggleAc()}
          onSetHorn={(active) => worldRef.current?.setHorn(active)}
          onSetBoost={(active) => worldRef.current?.setVirtualBoost(active)}
          onSetThrottle={(active) => worldRef.current?.setVirtualThrottle(active)}
          onSetBrake={(active) => worldRef.current?.setVirtualBrake(active)}
          onSetSteer={(steer) => worldRef.current?.setVirtualSteer(steer)}
          onToggleGhost={handleToggleGhost}
          onCycleCamera={() => worldRef.current?.cycleCameraPreset()}
          onResetCar={() => worldRef.current?.resetCarToTrack()}
        />
      )}

      {screen === 'leaderboard' && (
        <LeaderboardPanel
          initialTrackId={trackId}
          customTrackKey={activeCustomTrack.id}
          customTrackName={activeCustomTrack.name}
          initialCarModel={carConfig.carModel}
          currentUid={user?.uid ?? null}
          refreshToken={leaderboardRefreshToken}
          onStartRace={(selectedTrack) => handleStartRace(selectedTrack)}
          onClose={() => handleNavigate('garage')}
        />
      )}

      {screen === 'mechanics_log' && (
        <MechanicsLogPanel
          initialTrackId={trackId}
          customTrackName={activeCustomTrack.name}
          currentUid={user?.uid ?? null}
          emailVerified={Boolean(user?.emailVerified)}
          refreshToken={mechanicLogRefreshToken}
          onStartRace={(selectedTrack) => handleStartRace(selectedTrack)}
          onClose={() => handleNavigate('garage')}
        />
      )}

      {finishedRace && (
        <PostRaceModal
          trackId={finishedRace.payload.trackId}
          customTrackName={activeCustomTrack.name}
          isCustomPointToPoint={activeCustomTrack.layout === 'point_to_point'}
          isCustomHighway={activeCustomTrack.trafficEnabled}
          carModel={finishedRace.carModel}
          mode={finishedRace.payload.mode}
          position={finishedRace.payload.position}
          totalCars={finishedRace.payload.totalCars}
          bestLapMs={finishedRace.payload.bestLapMs}
          totalTimeMs={finishedRace.payload.totalTimeMs}
          primaryPump={finishedRace.payload.primaryPump}
          pumpSwaps={finishedRace.payload.pumpSwaps}
          tireChangesCount={finishedRace.payload.tireChangesCount}
          finalTireCompound={finishedRace.payload.finalTireCompound}
          finalTireGripPct={finishedRace.payload.finalTireGripPct}
          pitEventsCount={finishedRace.payload.pitEvents.length}
          nearMissCount={finishedRace.payload.nearMissCount}
          trafficCollisions={finishedRace.payload.trafficCollisions}
          breakdown={finishedRace.breakdown}
          prize={finishedRace.prize}
          savedToCloud={finishedRace.savedToCloud}
          isSignedIn={Boolean(user)}
          saving={finishedRace.saving}
          onSignInAndSave={() => void handleSignIn()}
          onRaceAgain={() => handleStartRace()}
          onOpenShop={() => {
            setFinishedRace(null);
            setScreen('shop');
            worldRef.current?.setViewMode('garage');
            worldRef.current?.setShopShowcase(true);
          }}
          onOpenLeaderboard={() => {
            setFinishedRace(null);
            setScreen('leaderboard');
            worldRef.current?.setViewMode('garage');
          }}
          onOpenMechanicsLog={() => {
            setFinishedRace(null);
            setScreen('mechanics_log');
            worldRef.current?.setViewMode('garage');
          }}
          onBackToGarage={() => handleNavigate('garage')}
        />
      )}
    </div>
  );
}
