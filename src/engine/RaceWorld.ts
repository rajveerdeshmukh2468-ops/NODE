import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CAR_MODELS,
  FUEL_PUMPS,
  GEAR_SPECS,
  IDLE_RPM,
  OPTIMAL_SHIFT_RPM,
  REDLINE_RPM,
  TIRE_COMPOUNDS,
  TRACK_THEMES,
  TRACKS,
  createAllDefaultUpgrades,
  type CameraPreset,
  type CarConfig,
  type CarModelId,
  type CarUpgradeLevels,
  type CustomTrackConfig,
  type FuelPumpType,
  type GhostFrame,
  type GhostReplay,
  type HeadlightMode,
  type MinimapBlip,
  type PitStopEvent,
  type PitStopReason,
  type RaceMode,
  type RacePhase,
  type TelemetryData,
  type TireCompound,
  type TrackId,
  type TrackSurfaceType,
  type TransmissionMode,
  type UpgradeCategory,
} from '../types/game';
import { soundEngine } from './audio';
import { buildCustomCar, type BuiltCar } from './carBuilder';
import { buildRacingTrack, type BuiltTrack } from './trackBuilder';
import {
  buildTrafficVehicle,
  type BuiltTrafficVehicle,
  type TrafficVehicleType,
} from './trafficBuilder';

// Pre-allocated math helpers for zero-GC render loop
const _vec3A = new THREE.Vector3();
const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
const _dummy = new THREE.Object3D();

export interface RaceFinishPayload {
  trackId: TrackId;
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
  driftScore: number;
  nearMissCount: number;
  nearMissBonusScore: number;
  trafficCollisions: number;
  cleanBonusScore: number;
  recordedBestFrames: GhostFrame[];
  pitEvents: PitStopEvent[];
}

export interface PitSessionPayload {
  trackId: TrackId;
  carModel: CarConfig['carModel'];
  primaryPump: FuelPumpType;
  pitEvents: PitStopEvent[];
}

export interface NewGhostBestPayload {
  trackId: TrackId;
  carModel: CarConfig['carModel'];
  bestLapMs: number;
  aeroKit: CarConfig['aeroKit'];
  bodyColor: string;
  frames: GhostFrame[];
}

interface ActivePitVisit {
  bayNumber: 1 | 2 | 3;
  fromPump: FuelPumpType;
  toPump: FuelPumpType;
  entrySpeedKmh: number;
  startMs: number;
  swappedViaPit: boolean;
  refuelCompleted: boolean;
  overspeedViolation: boolean;
  wallContact: boolean;
}

interface AiRacer {
  id: string;
  name: string;
  color: string;
  car: BuiltCar;
  t: number;
  lap: number;
  speed: number;
  baseSpeed: number;
  lateralOffset: number;
  finished: boolean;
}

interface SmokeParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

interface HighwayTrafficEntity {
  id: string;
  vehicle: BuiltTrafficVehicle;
  laneOffset: number;
  oncoming: boolean;
  zPos: number;
  tProgress: number;
  speedMs: number;
  nearMissed: boolean;
  hitCooldown: number;
}

interface RivalSupercarEntity {
  id: string;
  name: string;
  color: string;
  vehicle: BuiltTrafficVehicle;
  zPos: number;
  laneOffset: number;
  targetLaneOffset: number;
  speedMs: number;
  baseSpeedMs: number;
  overtakenByPlayer: boolean;
  hitCooldown: number;
  finished: boolean;
}

function shortestAngleLerp(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class RaceWorld {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  private frameId = 0;
  private disposed = false;

  private track: BuiltTrack;
  private customTrackConfig?: CustomTrackConfig;
  private playerCar: BuiltCar;
  private ghostCar: BuiltCar;
  private aiRacers: AiRacer[] = [];
  private highwayTraffic: HighwayTrafficEntity[] = [];
  private rivalSupercars: RivalSupercarEntity[] = [];

  // Lighting
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  // Smoke particle pool (InstancedMesh)
  private smokePool: SmokeParticle[] = [];
  private smokeInstanced: THREE.InstancedMesh;

  // Config & mode state
  private carConfig: CarConfig;
  private carUpgrades: Record<CarModelId, CarUpgradeLevels> = createAllDefaultUpgrades();
  private trackId: TrackId;
  private raceMode: RaceMode = 'grand_prix';
  private viewMode: 'garage' | 'race' = 'garage';
  private cameraPreset: CameraPreset = 'chase';

  // Garage orbit & upgrade shop showcase state
  private garageOrbitYaw = 0.68;
  private garageOrbitPitch = 0.24;
  private garageTargetYaw = 0.68;
  private garageTargetPitch = 0.24;
  private shopShowcaseActive = false;
  private shopFocusCategory: UpgradeCategory | null = null;
  private shopCamOffsetAmount = 0;
  private shopRevFlashTimer = 0;
  private isDragging = false;
  private dragLastX = 0;
  private dragLastY = 0;

  // Input state
  private keys = new Set<string>();

  // Player physics & race state
  private phase: RacePhase = 'idle';
  private countdownTimer = 3.2;
  private playerPos = new THREE.Vector3(0, 0, -34);
  private playerHeading = 0;
  private playerPitch = 0;
  private playerSpeed = 0;
  private driftAngle = 0;
  private steerAngle = 0;
  private wheelSpin = 0;

  private fuelPct = 100;
  private tireGripPct = 100;
  private activeTireCompound: TireCompound = 'medium';
  private requestedPitTireCompound: TireCompound = 'medium';
  private tireTempC = 76;
  private corneringIntensityPct = 0;
  private surfaceContact: TrackSurfaceType = 'asphalt';
  private tireChangesCount = 0;
  private pitTireProgressPct = 100;
  private pitTireCompleted = true;
  private tireWearWarnedLevel: 0 | 1 | 2 = 0;

  private currentGear = 1;
  private engineRpm = IDLE_RPM;
  private revLimiterActive = false;
  private autoShiftCooldown = 0;
  private transmissionMode: TransmissionMode = 'auto';

  // Interactive PC Vehicle Systems
  private isPaused = false;
  private ignitionOn = true;
  private acOn = true;
  private headlightsMode: HeadlightMode = 'low';
  private hazardsOn = false;
  private wipersOn = false;
  private hornActive = false;
  private engineTempC = 86;
  private hazardBlinkTimer = 0;

  // HUD Interactive / Virtual Controls (merged seamlessly with keyboard)
  private virtualThrottle = false;
  private virtualBrake = false;
  private virtualBoost = false;
  private virtualSteer: number | null = null;
  private lastThrottleActive = false;
  private lastBrakeActive = false;

  // Highway Traffic Near-Miss telemetry
  private nearMissCount = 0;
  private nearMissChain = 0;
  private nearMissMultiplier = 1.0;
  private nearMissBonusScore = 0;
  private nearMissChainTimer = 0;
  private trafficCollisions = 0;

  private nitroPct = 100;
  private activePump: FuelPumpType = 'octane102';
  private pumpUsageMs: Record<FuelPumpType, number> = {
    octane95: 0,
    octane102: 0,
    e85_nitro: 0,
  };
  private pitSwapsCount = 0;
  private pitRefuelTimer = 0;
  private activePitBay: 1 | 2 | 3 | null = null;
  private pitCooldown = 0;

  private lap = 1;
  private totalLaps = 3;
  private maxSectorReached = 0;
  private playerTrackT = 0;
  private raceTimeMs = 0;
  private currentLapMs = 0;
  private bestLapMs: number | null = null;

  private driftScore = 0;
  private cleanBonusScore = 1000;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;

  private lastCountdownInt = 4;
  private telemetryAccum = 0;

  // Ghost Mode state
  private ghostEnabled = true;
  private ghostReplay: GhostReplay | null = null;
  private currentLapFrames: GhostFrame[] = [];
  private bestSessionFrames: GhostFrame[] = [];
  private ghostSampleAccum = 0;
  private ghostLastX = 0;
  private ghostLastZ = 0;
  private ghostWheelSpin = 0;
  private ghostDeltaMs: number | null = null;
  private ghostPos = new THREE.Vector3(0, 0, -34);

  // Mechanic's Log pit telemetry
  private wasInPitApron = false;
  private pendingPitEntrySpeedKmh: number | null = null;
  private activePitVisit: ActivePitVisit | null = null;
  private pitEvents: PitStopEvent[] = [];
  private pitLogFlushed = false;

  private onTelemetry: (data: TelemetryData) => void;
  private onRaceFinish: (payload: RaceFinishPayload) => void;
  private onNewGhostBest: (payload: NewGhostBestPayload) => void;
  private onPitSessionRecorded?: (payload: PitSessionPayload) => void;

  constructor(
    container: HTMLElement,
    initialConfig: CarConfig,
    initialTrackId: TrackId,
    onTelemetry: (data: TelemetryData) => void,
    onRaceFinish: (payload: RaceFinishPayload) => void,
    onNewGhostBest: (payload: NewGhostBestPayload) => void,
    onPitSessionRecorded?: (payload: PitSessionPayload) => void,
    initialCustomTrack?: CustomTrackConfig,
  ) {
    this.container = container;
    this.carConfig = { ...initialConfig };
    this.trackId = initialTrackId;
    this.customTrackConfig = initialCustomTrack;
    this.activePump = initialConfig.startingPump;
    this.activeTireCompound = initialConfig.tireCompound;
    this.requestedPitTireCompound = initialConfig.tireCompound;
    this.transmissionMode = initialConfig.transmission;
    this.onTelemetry = onTelemetry;
    this.onRaceFinish = onRaceFinish;
    this.onNewGhostBest = onNewGhostBest;
    this.onPitSessionRecorded = onPitSessionRecorded;

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);
    this.renderer = renderer;
    this.maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    const scene = new THREE.Scene();
    const initialTheme =
      this.trackId === 'custom_track' && this.customTrackConfig
        ? TRACK_THEMES[this.customTrackConfig.theme]
        : TRACKS[this.trackId];
    scene.background = new THREE.Color(initialTheme.skyColor);
    scene.fog = new THREE.FogExp2(initialTheme.fogColor, 0.0022);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(58, width / height, 0.2, 1200);
    camera.position.set(5, 2.5, -26);
    this.camera = camera;

    this.hemiLight = new THREE.HemisphereLight(0x9ec5ff, 0x26221e, 0.85);
    scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.keyLight.position.set(45, 72, 28);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 220;
    const d = 55;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    scene.add(this.keyLight);
    scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.7);
    this.rimLight.position.set(-40, 24, -50);
    scene.add(this.rimLight);

    // Track, Player Car, and Translucent Ghost Car
    this.track = buildRacingTrack(
      this.trackId,
      this.maxAnisotropy,
      this.isSoftwareGl,
      this.customTrackConfig,
    );
    scene.add(this.track.group);

    this.playerCar = buildCustomCar(this.carConfig, this.maxAnisotropy, this.isSoftwareGl, false);
    this.playerCar.setHeadlights(this.headlightsMode);
    scene.add(this.playerCar.root);

    this.ghostCar = buildCustomCar(this.carConfig, this.maxAnisotropy, this.isSoftwareGl, true);
    this.ghostCar.root.visible = false;
    scene.add(this.ghostCar.root);

    this.initAiRacers();
    this.initHighwayTraffic();
    this.initRivalSupercars();

    // Tire smoke particle pool
    const smokeGeo = new THREE.IcosahedronGeometry(0.32, 1);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      transparent: true,
      opacity: 0.42,
      roughness: 0.95,
      depthWrite: false,
    });
    const maxParticles = 48;
    this.smokeInstanced = new THREE.InstancedMesh(smokeGeo, smokeMat, maxParticles);
    this.smokeInstanced.frustumCulled = false;
    for (let i = 0; i < maxParticles; i++) {
      this.smokePool.push({
        active: false,
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.6,
        scale: 0.1,
      });
      _dummy.position.set(0, -10, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.smokeInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.smokeInstanced.instanceMatrix.needsUpdate = true;
    scene.add(this.smokeInstanced);

    if (!this.isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    this.positionForGarage();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('blur', this.handleWindowBlur);

    this.clock.start();
    this.scheduleNextTick();
  }

  private initAiRacers(): void {
    const specs: Array<{ id: string; name: string; color: string; carModel: CarConfig['carModel']; aero: CarConfig['aeroKit']; baseSpeed: number }> = [
      { id: 'ai_1', name: 'M. Sato', color: '#1D63ED', carModel: 'apex_proto', aero: 'time_attack', baseSpeed: 40.5 },
      { id: 'ai_2', name: 'L. Vance', color: '#E68A00', carModel: 'gtr_spec', aero: 'gt_wing', baseSpeed: 38.2 },
      { id: 'ai_3', name: 'K. Mercer', color: '#0F7652', carModel: 'drift_v8', aero: 'gt_wing', baseSpeed: 36.4 },
    ];

    this.aiRacers = specs.map((sp, idx) => {
      const cfg: CarConfig = {
        carModel: sp.carModel,
        bodyColor: sp.color,
        paintFinish: 'metallic',
        livery: idx === 0 ? 'twin_stripe' : 'side_number',
        aeroKit: sp.aero,
        rimStyle: idx === 0 ? 'turbofan' : 'five_spoke',
        rimFinish: idx === 1 ? 'gold' : 'silver',
        tuning: 'track',
        tireCompound: 'medium',
        startingPump: idx === 0 ? 'octane102' : 'octane95',
        transmission: 'auto',
        carNumber: `1${idx + 2}`,
      };
      const car = buildCustomCar(cfg, this.maxAnisotropy, this.isSoftwareGl, false);
      this.scene.add(car.root);
      return {
        id: sp.id,
        name: sp.name,
        color: sp.color,
        car,
        t: 0,
        lap: 1,
        speed: 0,
        baseSpeed: sp.baseSpeed,
        lateralOffset: idx === 0 ? -3.4 : idx === 1 ? 3.4 : -3.4,
        finished: false,
      };
    });
  }

  private initHighwayTraffic(): void {
    const pattern: TrafficVehicleType[] = [
      'sedan', 'suv', 'van', 'truck', 'sedan', 'suv',
      'sedan', 'van', 'truck', 'suv', 'sedan', 'van',
      'sedan', 'suv', 'truck', 'sedan', 'van', 'suv',
    ];
    const lanes = [-10.5, -3.5, 3.5, 10.5];
    this.highwayTraffic = pattern.map((type, idx) => {
      const vehicle = buildTrafficVehicle(type, idx, this.isSoftwareGl);
      vehicle.root.visible = false;
      this.scene.add(vehicle.root);
      const laneOffset = lanes[idx % lanes.length];
      const oncoming = laneOffset < 0;
      const baseSpeed =
        type === 'truck'
          ? 18.5
          : type === 'van'
            ? 22.0
            : type === 'suv'
              ? 26.5
              : 25.0;
      return {
        id: `tr_${idx}`,
        vehicle,
        laneOffset,
        oncoming,
        zPos: 90 + idx * 54,
        tProgress: 0.08 + (idx / pattern.length) * 0.8,
        speedMs: baseSpeed + (idx % 3) * 1.8,
        nearMissed: false,
        hitCooldown: 0,
      };
    });
  }

  private initRivalSupercars(): void {
    const specs: Array<{
      id: string;
      name: string;
      color: string;
      type: TrafficVehicleType;
      lane: number;
      zStart: number;
      baseSpeed: number;
    }> = [
      { id: 'rival_1', name: 'M. Sato', color: '#0EA5E9', type: 'rival_cyan', lane: 3.5, zStart: -18, baseSpeed: 47.5 },
      { id: 'rival_2', name: 'L. Vance', color: '#F5C400', type: 'rival_yellow', lane: 10.5, zStart: -22, baseSpeed: 45.2 },
      { id: 'rival_3', name: 'K. Mercer', color: '#FACC15', type: 'rival_yellow', lane: -3.5, zStart: -26, baseSpeed: 42.8 },
    ];
    this.rivalSupercars = specs.map((sp, idx) => {
      const vehicle = buildTrafficVehicle(sp.type, idx, this.isSoftwareGl);
      vehicle.root.visible = false;
      this.scene.add(vehicle.root);
      return {
        id: sp.id,
        name: sp.name,
        color: sp.color,
        vehicle,
        zPos: sp.zStart,
        laneOffset: sp.lane,
        targetLaneOffset: sp.lane,
        speedMs: 0,
        baseSpeedMs: sp.baseSpeed,
        overtakenByPlayer: false,
        hitCooldown: 0,
        finished: false,
      };
    });
  }

  public setCarConfig(nextConfig: CarConfig): void {
    const modelChanged = nextConfig.carModel !== this.carConfig.carModel;
    this.carConfig = { ...nextConfig };
    this.transmissionMode = nextConfig.transmission;
    this.playerCar.updateConfig(this.carConfig, this.maxAnisotropy);
    this.playerCar.setUpgradeLevels(this.carUpgrades[this.carConfig.carModel]);
    if (modelChanged) {
      this.ghostReplay = null;
      this.ghostCar.root.visible = false;
      this.ghostDeltaMs = null;
    }
    this.ghostCar.updateConfig(this.carConfig, this.maxAnisotropy);
    if (this.viewMode === 'garage') {
      this.activePump = nextConfig.startingPump;
      this.activeTireCompound = nextConfig.tireCompound;
      this.requestedPitTireCompound = nextConfig.tireCompound;
    }
  }

  public setCarUpgrades(upgrades: Record<CarModelId, CarUpgradeLevels>): void {
    this.carUpgrades = {
      gtr_spec: { ...upgrades.gtr_spec },
      apex_proto: { ...upgrades.apex_proto },
      drift_v8: { ...upgrades.drift_v8 },
      police_supercar: { ...upgrades.police_supercar },
      magnite_gt: { ...upgrades.magnite_gt },
      aventador: { ...upgrades.aventador },
      f1_car: { ...upgrades.f1_car },
    };
    this.playerCar.setUpgradeLevels(this.carUpgrades[this.carConfig.carModel]);
  }

  public setShopShowcase(active: boolean): void {
    this.shopShowcaseActive = active;
    if (!active) {
      this.shopFocusCategory = null;
      this.shopRevFlashTimer = 0;
      this.playerCar.setNitroFlames(false, false, 0);
    }
  }

  public setShopFocusCategory(category: UpgradeCategory | null): void {
    this.shopFocusCategory = category;
    if (!this.shopShowcaseActive || !category || this.isDragging) return;
    const baseYaw = this.playerHeading;
    if (category === 'engine') {
      this.garageTargetYaw = baseYaw + 0.55;
      this.garageTargetPitch = 0.22;
    } else if (category === 'gearbox') {
      this.garageTargetYaw = baseYaw + 2.25;
      this.garageTargetPitch = 0.2;
    } else if (category === 'brakes') {
      this.garageTargetYaw = baseYaw + 1.48;
      this.garageTargetPitch = 0.14;
    } else if (category === 'nitro') {
      this.garageTargetYaw = baseYaw + 2.85;
      this.garageTargetPitch = 0.24;
    }
  }

  public triggerUpgradeInstallEffect(category: UpgradeCategory): void {
    this.setShopFocusCategory(category);
    this.shopRevFlashTimer = category === 'nitro' ? 1.15 : 0.72;
  }

  public setGhostEnabled(enabled: boolean): void {
    this.ghostEnabled = enabled;
    if (!enabled) {
      this.ghostCar.root.visible = false;
      this.ghostDeltaMs = null;
    } else if (
      this.viewMode === 'race' &&
      this.phase === 'countdown' &&
      this.ghostReplay &&
      this.ghostReplay.frames.length >= 10
    ) {
      const f0 = this.ghostReplay.frames[0];
      this.ghostPos.set(f0.x, 0, f0.z);
      this.ghostCar.root.position.set(f0.x, 0, f0.z);
      this.ghostCar.root.rotation.set(0, f0.ry, 0);
      this.ghostCar.root.visible = true;
    }
  }

  public setGhostReplay(replay: GhostReplay | null): void {
    this.ghostReplay = replay;
    if (replay) {
      this.ghostCar.updateConfig(
        {
          ...this.carConfig,
          carModel: replay.carModel,
          aeroKit: replay.aeroKit,
        },
        this.maxAnisotropy,
      );
      if (
        this.ghostEnabled &&
        this.viewMode === 'race' &&
        this.phase === 'countdown' &&
        replay.frames.length >= 10
      ) {
        const f0 = replay.frames[0];
        this.ghostPos.set(f0.x, 0, f0.z);
        this.ghostLastX = f0.x;
        this.ghostLastZ = f0.z;
        this.ghostCar.root.position.set(f0.x, 0, f0.z);
        this.ghostCar.root.rotation.set(0, f0.ry, 0);
        this.ghostCar.root.visible = true;
      }
    } else {
      this.ghostCar.root.visible = false;
      this.ghostDeltaMs = null;
    }
  }

  public setCustomTrack(cfg: CustomTrackConfig, activate = false): void {
    this.customTrackConfig = cfg;
    if (activate || this.trackId === 'custom_track') {
      this.trackId = 'custom_track';
      this.rebuildActiveTrack();
    }
  }

  public setTrack(nextTrackId: TrackId): void {
    if (nextTrackId === this.trackId) return;
    this.trackId = nextTrackId;
    this.rebuildActiveTrack();
  }

  private rebuildActiveTrack(): void {
    this.ghostReplay = null;
    this.ghostCar.root.visible = false;
    this.ghostDeltaMs = null;

    this.scene.remove(this.track.group);
    this.track.dispose();

    this.track = buildRacingTrack(
      this.trackId,
      this.maxAnisotropy,
      this.isSoftwareGl,
      this.customTrackConfig,
    );
    this.scene.add(this.track.group);

    const theme =
      this.trackId === 'custom_track' && this.customTrackConfig
        ? TRACK_THEMES[this.customTrackConfig.theme]
        : TRACKS[this.trackId];
    this.scene.background = new THREE.Color(theme.skyColor);
    this.scene.fog = new THREE.FogExp2(theme.fogColor, 0.0022);

    if (this.viewMode === 'garage') {
      this.positionForGarage();
    } else {
      this.startRace(this.raceMode);
    }
  }

  public setViewMode(mode: 'garage' | 'race'): void {
    this.viewMode = mode;
    if (mode === 'garage') {
      this.isPaused = false;
      this.clearVirtualInputs();
      if (!this.pitLogFlushed && (this.pitEvents.length > 0 || this.activePitVisit)) {
        this.finalizeActivePitVisit(Math.round(Math.abs(this.playerSpeed) * 3.6));
        if (this.pitEvents.length > 0 && this.onPitSessionRecorded) {
          this.pitLogFlushed = true;
          this.onPitSessionRecorded({
            trackId: this.trackId,
            carModel: this.carConfig.carModel,
            primaryPump: this.computePrimaryPump(),
            pitEvents: this.pitEvents.map((ev) => ({ ...ev })),
          });
        }
      }
      this.phase = 'idle';
      this.ghostCar.root.visible = false;
      soundEngine.updateEngine(1000, false, false, 0, false);
      this.positionForGarage();
    }
  }

  private clearVirtualInputs(): void {
    this.virtualThrottle = false;
    this.virtualBrake = false;
    this.virtualBoost = false;
    this.virtualSteer = null;
    this.lastThrottleActive = false;
    this.lastBrakeActive = false;
    this.setHorn(false);
  }

  public togglePause(): void {
    if (this.viewMode !== 'race' || this.phase === 'idle' || this.phase === 'finished') return;
    this.setPaused(!this.isPaused);
  }

  public setPaused(paused: boolean): void {
    if (this.isPaused === paused) return;
    this.isPaused = paused;
    soundEngine.playRelayClick();
    if (paused) {
      this.keys.clear();
      this.clearVirtualInputs();
      soundEngine.updateEngine(0, false, false, 0, false, false);
      this.statusBanner = 'Race Paused';
      this.statusBannerTimer = 999;
    } else {
      this.statusBanner = 'Resumed';
      this.statusBannerTimer = 1.0;
    }
  }

  public toggleAc(): void {
    this.acOn = !this.acOn;
    soundEngine.playRelayClick();
    this.showBanner(this.acOn ? 'Cabin A/C: ON (21°C)' : 'Cabin A/C: OFF', 1.2);
  }

  public setVirtualThrottle(active: boolean): void {
    soundEngine.init();
    this.virtualThrottle = active;
  }

  public setVirtualBrake(active: boolean): void {
    soundEngine.init();
    this.virtualBrake = active;
  }

  public setVirtualBoost(active: boolean): void {
    soundEngine.init();
    this.virtualBoost = active;
  }

  public setVirtualSteer(steer: number | null): void {
    this.virtualSteer =
      steer === null ? null : THREE.MathUtils.clamp(steer, -1, 1);
  }

  public cycleCameraPreset(): void {
    const order: CameraPreset[] = ['chase', 'hood', 'cockpit', 'cinematic', 'far'];
    const next = order[(order.indexOf(this.cameraPreset) + 1) % order.length];
    this.cameraPreset = next;
    this.playerCar.setCockpitView(this.viewMode === 'race' && next === 'cockpit');
    const labelMap: Record<CameraPreset, string> = {
      chase: 'CHASE CAM',
      hood: 'HOOD CAM',
      cockpit: 'COCKPIT CAM',
      cinematic: 'CINEMATIC REAR',
      far: 'WIDE CHASE',
    };
    this.showBanner(`Camera: ${labelMap[next]}`, 1.4);
  }

  public toggleHeadlights(): void {
    const order: HeadlightMode[] = ['off', 'low', 'high'];
    this.headlightsMode = order[(order.indexOf(this.headlightsMode) + 1) % order.length];
    this.playerCar.setHeadlights(this.headlightsMode);
    soundEngine.playRelayClick();
    this.showBanner(
      this.headlightsMode === 'off'
        ? 'Headlights: OFF'
        : this.headlightsMode === 'low'
          ? 'Headlights: LOW BEAM'
          : 'Headlights: HIGH BEAM',
      1.3,
    );
  }

  public toggleHazards(): void {
    this.hazardsOn = !this.hazardsOn;
    soundEngine.playRelayClick();
    if (this.carConfig.carModel === 'police_supercar') {
      this.showBanner(
        this.hazardsOn ? 'Pursuit Lightbar & Hazards: STROBE ON' : 'Pursuit Lightbar: STANDBY',
        1.2,
      );
    } else {
      this.showBanner(this.hazardsOn ? 'Hazard Lights: ON' : 'Hazard Lights: OFF', 1.2);
    }
  }

  public toggleWipers(): void {
    this.wipersOn = !this.wipersOn;
    soundEngine.playRelayClick();
    this.showBanner(this.wipersOn ? 'Windshield Wipers: ON' : 'Windshield Wipers: OFF', 1.2);
  }

  public toggleIgnition(): void {
    this.ignitionOn = !this.ignitionOn;
    soundEngine.init();
    soundEngine.playIgnition(this.ignitionOn);
    this.showBanner(this.ignitionOn ? 'Engine Ignition: ON' : 'Engine Ignition: OFF (Coasting)', 1.5);
  }

  public setHorn(active: boolean): void {
    if (this.hornActive === active) return;
    this.hornActive = active;
    soundEngine.init();
    soundEngine.setHorn(active);
  }

  public setTransmissionMode(mode: TransmissionMode): void {
    if (this.transmissionMode === mode) return;
    this.transmissionMode = mode;
    this.carConfig = { ...this.carConfig, transmission: mode };
    if (mode === 'auto' && this.currentGear === 0 && this.playerSpeed >= -0.4) {
      this.currentGear = 1;
    }
    this.showBanner(
      mode === 'manual' ? 'Manual Sequential (E/Q or ]/[)' : 'Automatic Transmission',
      2.0,
    );
  }

  public shiftUp(): void {
    if (this.viewMode !== 'race' || (this.phase !== 'racing' && this.phase !== 'countdown')) return;
    if (this.transmissionMode === 'auto') {
      this.transmissionMode = 'manual';
      this.carConfig = { ...this.carConfig, transmission: 'manual' };
    }
    if (this.currentGear >= 6) return;
    if (this.currentGear === 0 && this.playerSpeed < -1.5) {
      this.showBanner('Slow down to engage Gear 1', 1.2);
      return;
    }
    this.currentGear = Math.min(6, this.currentGear + 1);
    this.engineRpm = this.computeRpmForSpeedAndGear(this.playerSpeed, this.currentGear, false);
    soundEngine.playGearShift(true, false);
  }

  public shiftDown(): void {
    if (this.viewMode !== 'race' || (this.phase !== 'racing' && this.phase !== 'countdown')) return;
    if (this.transmissionMode === 'auto') {
      this.transmissionMode = 'manual';
      this.carConfig = { ...this.carConfig, transmission: 'manual' };
    }
    if (this.currentGear <= 0) return;
    if (this.currentGear === 1) {
      if (this.playerSpeed > 3.2) {
        this.showBanner('Slow below 12 km/h for Reverse', 1.2);
        return;
      }
      this.currentGear = 0;
      soundEngine.playGearShift(false, false);
      return;
    }
    const targetGear = this.currentGear - 1;
    const predictedRpm = this.computeRpmForSpeedAndGear(this.playerSpeed, targetGear, false);
    if (predictedRpm > 9150) {
      this.showBanner('Over-Rev Protection · Brake Before Downshift', 1.3);
      soundEngine.playTone(220, 0.08, 'square', 0.05);
      return;
    }
    this.currentGear = targetGear;
    this.engineRpm = predictedRpm;
    soundEngine.playGearShift(false, predictedRpm > 5500);
  }

  public selectPitTire(compound: TireCompound): void {
    if (this.phase !== 'pitting' && this.phase !== 'racing') return;
    const prevRequested = this.requestedPitTireCompound;
    this.requestedPitTireCompound = compound;
    if (this.phase === 'pitting') {
      if (compound !== prevRequested || this.pitTireCompleted) {
        this.pitTireProgressPct = 0;
        this.pitTireCompleted = false;
      }
      if (this.activePitVisit) {
        this.activePitVisit.swappedViaPit = true;
      }
      this.showBanner(`Pit Crew Fitting ${TIRE_COMPOUNDS[compound].name}...`, 1.8);
    } else {
      this.showBanner(
        `Pit Tires Queued: ${TIRE_COMPOUNDS[compound].name} · Stop in Bay`,
        2.0,
      );
    }
  }

  public selectPitPump(pumpType: FuelPumpType): void {
    if (this.phase !== 'pitting' && this.phase !== 'racing') return;
    const prevPump = this.activePump;
    const currentSpeedKmh = Math.round(Math.abs(this.playerSpeed) * 3.6);
    this.executePumpChange(pumpType);
    if (this.activePitVisit) {
      this.activePitVisit.toPump = pumpType;
      this.activePitVisit.bayNumber = FUEL_PUMPS[pumpType].bayNumber;
      if (pumpType !== prevPump) {
        this.activePitVisit.swappedViaPit = true;
      }
      if (this.phase === 'pitting') {
        this.activePitVisit.refuelCompleted = true;
      }
    } else if (this.isInPitLaneApron() || Math.abs(this.playerPos.z - this.track.pitCenterZ) < 75) {
      const entryKmh = this.pendingPitEntrySpeedKmh ?? currentSpeedKmh;
      this.activePitVisit = {
        bayNumber: FUEL_PUMPS[pumpType].bayNumber,
        fromPump: prevPump,
        toPump: pumpType,
        entrySpeedKmh: entryKmh,
        startMs: this.raceTimeMs,
        swappedViaPit: pumpType !== prevPump,
        refuelCompleted: true,
        overspeedViolation: entryKmh > 125,
        wallContact: false,
      };
    }
  }

  private executePumpChange(pumpType: FuelPumpType): void {
    const changed = this.activePump !== pumpType;
    this.activePump = pumpType;
    this.playerCar.setActivePumpGlow(pumpType);
    if (changed) {
      this.pitSwapsCount += 1;
      soundEngine.playPitSwapChime();
      this.showBanner(`Swapped to ${FUEL_PUMPS[pumpType].name}`, 2.4);
    }
  }

  private computePrimaryPump(): FuelPumpType {
    let primaryPump: FuelPumpType = this.activePump;
    let bestUsage = -1;
    (Object.keys(this.pumpUsageMs) as FuelPumpType[]).forEach((k) => {
      if (this.pumpUsageMs[k] > bestUsage) {
        bestUsage = this.pumpUsageMs[k];
        primaryPump = k;
      }
    });
    return primaryPump;
  }

  private finalizeActivePitVisit(exitSpeedKmh: number): void {
    if (!this.activePitVisit) return;
    const visit = this.activePitVisit;
    let reason: PitStopReason = 'clean';
    if (visit.overspeedViolation) {
      reason = 'overspeed';
    } else if (visit.wallContact) {
      reason = 'wall_contact';
    } else if (!visit.refuelCompleted && !visit.swappedViaPit) {
      reason = 'early_exit';
    }
    const success = reason === 'clean';
    const durationMs = Math.max(250, Math.round(this.raceTimeMs - visit.startMs));

    if (this.pitEvents.length < 20) {
      this.pitEvents.push({
        bay: visit.bayNumber,
        fromPump: visit.fromPump,
        toPump: visit.toPump,
        entryKmh: visit.entrySpeedKmh,
        exitKmh: Math.max(0, Math.round(exitSpeedKmh)),
        success,
        durationMs,
        reason,
      });
    }
    this.activePitVisit = null;
    this.pendingPitEntrySpeedKmh = null;
  }

  private positionForGarage(): void {
    const pitX = this.track.pitLaneCenter.x;
    const pitY = this.track.pitElevationY;
    const pitZ = this.track.pitCenterZ;
    this.playerPos.set(pitX + 5.3, pitY, pitZ - 4);
    this.playerHeading = 0.28;
    this.playerPitch = 0;
    this.playerSpeed = 0;
    this.steerAngle = 0.25;
    this.setHorn(false);
    this.playerCar.setCockpitView(false);
    this.playerCar.setNitroFlames(false, false, 0);
    this.playerCar.root.position.copy(this.playerPos);
    this.playerCar.root.rotation.set(0, this.playerHeading, 0, 'YXZ');
    this.playerCar.chassisGroup.position.y = 0;
    this.playerCar.chassisGroup.rotation.set(0, 0, 0);
    this.playerCar.frontLeftSteer.rotation.y = this.steerAngle;
    this.playerCar.frontRightSteer.rotation.y = this.steerAngle;
    this.ghostCar.root.visible = false;

    this.aiRacers.forEach((ai) => {
      ai.car.root.visible = false;
    });
    this.highwayTraffic.forEach((tr) => {
      tr.vehicle.root.visible = false;
    });
    this.rivalSupercars.forEach((rv) => {
      rv.vehicle.root.visible = false;
    });

    this.track.startLights.forEach((mat) => {
      mat.emissiveIntensity = 0;
    });
  }

  public startRace(mode: RaceMode): void {
    this.viewMode = 'race';
    this.raceMode = mode;
    this.isPaused = false;
    this.clearVirtualInputs();
    this.phase = 'countdown';
    this.countdownTimer = 3.2;
    this.lastCountdownInt = 4;

    this.totalLaps =
      this.trackId === 'custom_track' && this.customTrackConfig
        ? this.customTrackConfig.layout === 'point_to_point'
          ? 1
          : this.customTrackConfig.laps
        : TRACKS[this.trackId].defaultLaps;
    this.lap = 1;
    this.maxSectorReached = 0;
    this.raceTimeMs = 0;
    this.currentLapMs = 0;
    this.bestLapMs = null;

    this.currentLapFrames = [];
    this.bestSessionFrames = [];
    this.ghostSampleAccum = 0;
    this.ghostDeltaMs = null;
    this.ghostCar.root.visible = false;

    this.fuelPct = 100;
    this.tireGripPct = 100;
    this.activeTireCompound = this.carConfig.tireCompound;
    this.requestedPitTireCompound = this.carConfig.tireCompound;
    this.playerCar.setActiveTireCompound(this.activeTireCompound);
    this.tireTempC = 76;
    this.corneringIntensityPct = 0;
    this.surfaceContact = 'asphalt';
    this.tireChangesCount = 0;
    this.pitTireProgressPct = 100;
    this.pitTireCompleted = true;
    this.tireWearWarnedLevel = 0;

    this.currentGear = 1;
    this.engineRpm = IDLE_RPM;
    this.revLimiterActive = false;
    this.autoShiftCooldown = 0;
    this.transmissionMode = this.carConfig.transmission;

    this.ignitionOn = true;
    this.engineTempC = 86;
    this.setHorn(false);
    this.playerCar.setHeadlights(this.headlightsMode);
    this.playerCar.setCockpitView(this.cameraPreset === 'cockpit');

    this.nearMissCount = 0;
    this.nearMissChain = 0;
    this.nearMissMultiplier = 1.0;
    this.nearMissBonusScore = 0;
    this.nearMissChainTimer = 0;
    this.trafficCollisions = 0;

    this.nitroPct = 100;
    this.activePump = this.carConfig.startingPump;
    this.playerCar.setActivePumpGlow(this.activePump);
    this.pumpUsageMs = { octane95: 0, octane102: 0, e85_nitro: 0 };
    this.pitSwapsCount = 0;
    this.pitRefuelTimer = 0;
    this.activePitBay = null;
    this.pitCooldown = 0;
    this.wasInPitApron = false;
    this.pendingPitEntrySpeedKmh = null;
    this.activePitVisit = null;
    this.pitEvents = [];
    this.pitLogFlushed = false;

    this.driftScore = 0;
    this.cleanBonusScore = 1000;
    this.statusBanner = null;
    this.statusBannerTimer = 0;

    const startX = this.track.isHighwayTraffic ? 3.5 : mode === 'time_trial' ? 0 : 3.4;
    const startClosest = this.track.getClosestTrackSample(startX, -34);
    this.playerPos.set(startX, startClosest.sample.point.y, -34);
    this.playerHeading = 0;
    this.playerPitch = -Math.asin(THREE.MathUtils.clamp(startClosest.sample.tangent.y, -0.5, 0.5));
    this.playerSpeed = 0;
    this.driftAngle = 0;
    this.steerAngle = 0;
    this.playerTrackT = startClosest.sample.t;

    this.playerCar.root.position.copy(this.playerPos);
    this.playerCar.root.rotation.set(this.playerPitch, 0, 0, 'YXZ');
    this.playerCar.chassisGroup.rotation.set(0, 0, 0);

    // Position Ghost Car at frame 0 if replay is available
    if (this.ghostEnabled && this.ghostReplay && this.ghostReplay.frames.length >= 10) {
      const f0 = this.ghostReplay.frames[0];
      const gClosest = this.track.getClosestTrackSample(f0.x, f0.z);
      this.ghostPos.set(f0.x, gClosest.sample.point.y, f0.z);
      this.ghostLastX = f0.x;
      this.ghostLastZ = f0.z;
      this.ghostCar.root.position.copy(this.ghostPos);
      this.ghostCar.root.rotation.set(0, f0.ry, 0);
      this.ghostCar.root.visible = true;
    }

    if (this.track.isHighwayTraffic) {
      this.aiRacers.forEach((ai) => {
        ai.car.root.visible = false;
      });
      this.resetHighwayTrafficForStart();
      this.resetRivalSupercarsForStart();
    } else {
      this.highwayTraffic.forEach((tr) => {
        tr.vehicle.root.visible = false;
      });
      this.rivalSupercars.forEach((rv) => {
        rv.vehicle.root.visible = false;
      });
      const gridSpots = [
        { z: -28, lat: 3.4 },
        { z: -30, lat: -3.4 },
        { z: -32, lat: 3.4 },
      ];
      this.aiRacers.forEach((ai, i) => {
        if (mode === 'time_trial') {
          ai.car.root.visible = false;
          return;
        }
        ai.car.root.visible = true;
        ai.finished = false;
        const spot = gridSpots[i];
        const worldX = -spot.lat;
        const closest = this.track.getClosestTrackSample(worldX, spot.z);
        ai.t = closest.sample.t;
        ai.lap = 1;
        ai.speed = 0;
        ai.lateralOffset = spot.lat;
        ai.car.root.position.set(worldX, closest.sample.point.y, spot.z);
        ai.car.root.rotation.set(0, 0, 0, 'YXZ');
      });
    }

    this.camera.position.set(this.playerPos.x, this.playerPos.y + 4.2, this.playerPos.z - 9.5);
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.0, this.playerPos.z + 8);
    this.emitTelemetry();
  }

  public resetCarToTrack(): void {
    if (this.phase !== 'racing' && this.phase !== 'pitting') return;
    const closest = this.track.getClosestTrackSample(this.playerPos.x, this.playerPos.z);
    this.playerPos.copy(closest.sample.point);
    if (this.track.isHighwayTraffic) {
      this.playerPos.addScaledVector(closest.sample.right, 3.5);
    }
    this.playerHeading = Math.atan2(closest.sample.tangent.x, closest.sample.tangent.z);
    this.playerPitch = -Math.asin(THREE.MathUtils.clamp(closest.sample.tangent.y, -0.5, 0.5));
    this.playerSpeed = 0;
    this.driftAngle = 0;
    this.currentGear = 1;
    this.engineRpm = IDLE_RPM;
    this.revLimiterActive = false;
    this.phase = 'racing';
    this.showBanner('Car Reset to Road', 1.5);
  }

  private showBanner(msg: string, duration = 2.0): void {
    this.statusBanner = msg;
    this.statusBannerTimer = duration;
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleResize = () => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (
      document.activeElement instanceof HTMLInputElement ||
      document.activeElement instanceof HTMLTextAreaElement ||
      document.activeElement instanceof HTMLSelectElement
    ) {
      return;
    }

    const code = e.code;
    const wasHeld = this.keys.has(code);
    this.keys.add(code);
    soundEngine.init();

    if (this.viewMode === 'race') {
      if ((code === 'Escape' || code === 'KeyP') && !wasHeld) {
        this.togglePause();
        return;
      }
      if (this.isPaused) return;
      if (code === 'KeyC' && !wasHeld) {
        this.cycleCameraPreset();
      } else if (code === 'KeyR' && !wasHeld) {
        this.resetCarToTrack();
      } else if (code === 'KeyL' && !wasHeld) {
        this.toggleHeadlights();
      } else if (code === 'KeyH' && !wasHeld) {
        this.toggleHazards();
      } else if (code === 'KeyV' && !wasHeld) {
        this.toggleWipers();
      } else if (code === 'KeyI' && !wasHeld) {
        this.toggleIgnition();
      } else if (code === 'KeyK') {
        this.setHorn(true);
      } else if (code === 'KeyT' && !wasHeld) {
        this.setTransmissionMode(this.transmissionMode === 'auto' ? 'manual' : 'auto');
      } else if ((code === 'KeyE' || code === 'BracketRight' || code === 'Period') && !wasHeld) {
        this.shiftUp();
      } else if ((code === 'KeyQ' || code === 'BracketLeft' || code === 'Comma') && !wasHeld) {
        this.shiftDown();
      } else if (this.phase === 'pitting' || this.isInPitLaneApron() || this.isNearPitZone()) {
        if (code === 'Digit1') this.selectPitPump('octane95');
        else if (code === 'Digit2') this.selectPitPump('octane102');
        else if (code === 'Digit3') this.selectPitPump('e85_nitro');
        else if (code === 'Digit4') this.selectPitTire('hard');
        else if (code === 'Digit5') this.selectPitTire('medium');
        else if (code === 'Digit6') this.selectPitTire('soft');
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyK') {
      this.setHorn(false);
    }
  };

  private handleWindowBlur = () => {
    this.keys.clear();
    this.clearVirtualInputs();
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.viewMode !== 'garage') return;
    soundEngine.init();
    this.isDragging = true;
    this.dragLastX = e.clientX;
    this.dragLastY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.isDragging || this.viewMode !== 'garage') return;
    const dx = e.clientX - this.dragLastX;
    const dy = e.clientY - this.dragLastY;
    this.dragLastX = e.clientX;
    this.dragLastY = e.clientY;
    this.garageTargetYaw -= dx * 0.008;
    this.garageTargetPitch = THREE.MathUtils.clamp(
      this.garageTargetPitch + dy * 0.005,
      0.08,
      0.62,
    );
  };

  private handlePointerUp = () => {
    this.isDragging = false;
  };

  private isInPitLaneApron(): boolean {
    const pitX = this.track.pitLaneCenter.x;
    const pitZ = this.track.pitCenterZ;
    return (
      this.playerPos.x < pitX + 9.2 &&
      this.playerPos.x > pitX - 9.2 &&
      Math.abs(this.playerPos.z - pitZ) < 62
    );
  }

  private isNearPitZone(): boolean {
    const pitX = this.track.pitLaneCenter.x;
    return (
      Math.abs(this.playerPos.z - this.track.pitCenterZ) < 75 &&
      this.playerPos.x < pitX + 31 &&
      this.playerPos.x > pitX - 12
    );
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.06);

    if (this.statusBannerTimer > 0 && !this.isPaused) {
      this.statusBannerTimer -= dt;
      if (this.statusBannerTimer <= 0) {
        this.statusBanner = null;
      }
    }

    if (this.viewMode === 'garage') {
      this.updateGarage(dt);
    } else if (!this.isPaused) {
      this.updateRace(dt);
    } else {
      soundEngine.updateEngine(0, false, false, 0, false, false);
    }

    this.keyLight.position.set(
      this.playerPos.x + 42,
      this.playerPos.y + 72,
      this.playerPos.z + 26,
    );
    this.keyLight.target.position.copy(this.playerPos);

    this.renderer.render(this.scene, this.camera);

    this.telemetryAccum += dt;
    if (this.telemetryAccum >= 0.065) {
      this.telemetryAccum = 0;
      this.emitTelemetry();
    }

    this.scheduleNextTick();
  };

  private updateGarage(dt: number): void {
    if (!this.isDragging) {
      const orbitRate = this.shopShowcaseActive
        ? this.shopFocusCategory
          ? 0.05
          : 0.14
        : 0.22;
      this.garageTargetYaw += dt * orbitRate;
    }
    this.garageOrbitYaw = THREE.MathUtils.damp(
      this.garageOrbitYaw,
      this.garageTargetYaw,
      7,
      dt,
    );
    this.garageOrbitPitch = THREE.MathUtils.damp(
      this.garageOrbitPitch,
      this.garageTargetPitch,
      7,
      dt,
    );

    const isWideViewport = (this.container.clientWidth || window.innerWidth) >= 1024;
    const targetOffset = this.shopShowcaseActive && isWideViewport ? 1.55 : 0;
    this.shopCamOffsetAmount = THREE.MathUtils.damp(
      this.shopCamOffsetAmount,
      targetOffset,
      7,
      dt,
    );

    const radius = this.shopShowcaseActive ? 5.85 : 6.2;
    const camX = this.playerPos.x + Math.sin(this.garageOrbitYaw) * Math.cos(this.garageOrbitPitch) * radius;
    const camY = this.playerPos.y + 0.8 + Math.sin(this.garageOrbitPitch) * radius;
    const camZ = this.playerPos.z + Math.cos(this.garageOrbitYaw) * Math.cos(this.garageOrbitPitch) * radius;

    const rightX = Math.cos(this.garageOrbitYaw);
    const rightZ = -Math.sin(this.garageOrbitYaw);

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(
      this.playerPos.x + rightX * this.shopCamOffsetAmount,
      0.72,
      this.playerPos.z + rightZ * this.shopCamOffsetAmount,
    );
    if (this.camera.fov !== 52) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 52, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.shopRevFlashTimer > 0) {
      this.shopRevFlashTimer = Math.max(0, this.shopRevFlashTimer - dt);
      this.playerCar.setNitroFlames(
        this.shopRevFlashTimer > 0,
        true,
        performance.now() * 0.001,
      );
      if (this.shopRevFlashTimer === 0) {
        this.playerCar.setNitroFlames(false, false, 0);
      }
    }
  }

  private recordGhostFrame(dt: number): void {
    this.ghostSampleAccum += dt;
    if (this.currentLapFrames.length === 0 || this.ghostSampleAccum >= 0.1) {
      this.ghostSampleAccum = 0;
      if (this.currentLapFrames.length < 1800) {
        this.currentLapFrames.push({
          t: Math.round(this.currentLapMs),
          x: Math.round(this.playerPos.x * 100) / 100,
          z: Math.round(this.playerPos.z * 100) / 100,
          ry: Math.round((this.playerHeading + this.driftAngle * 0.45) * 1000) / 1000,
          st: Math.round(this.steerAngle * 1000) / 1000,
        });
      }
    }
  }

  private updateGhostPlayback(dt: number): void {
    if (!this.ghostEnabled || !this.ghostReplay || this.ghostReplay.frames.length < 10) {
      this.ghostCar.root.visible = false;
      this.ghostDeltaMs = null;
      return;
    }

    const frames = this.ghostReplay.frames;
    const totalGhostTime = Math.max(1, frames[frames.length - 1].t);
    const playbackTime = this.track.isPointToPoint
      ? Math.min(this.currentLapMs, totalGhostTime)
      : this.currentLapMs % totalGhostTime;

    // Binary search for frame bracket
    let lo = 0;
    let hi = frames.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= playbackTime) lo = mid;
      else hi = mid;
    }

    const f0 = frames[lo];
    const f1 = frames[hi];
    const span = Math.max(1, f1.t - f0.t);
    const alpha = THREE.MathUtils.clamp((playbackTime - f0.t) / span, 0, 1);

    const gx = THREE.MathUtils.lerp(f0.x, f1.x, alpha);
    const gz = THREE.MathUtils.lerp(f0.z, f1.z, alpha);
    const gry = shortestAngleLerp(f0.ry, f1.ry, alpha);
    const gst = THREE.MathUtils.lerp(f0.st, f1.st, alpha);

    // Compute rough time delta along spline & track height
    const ghostClosest = this.track.getClosestTrackSample(gx, gz);
    this.ghostPos.set(gx, ghostClosest.sample.point.y, gz);
    this.ghostCar.root.visible = true;
    this.ghostCar.root.position.copy(this.ghostPos);
    this.ghostCar.root.rotation.set(0, gry, 0);
    this.ghostCar.frontLeftSteer.rotation.y = gst;
    this.ghostCar.frontRightSteer.rotation.y = gst;

    const distMoved = Math.hypot(gx - this.ghostLastX, gz - this.ghostLastZ);
    this.ghostLastX = gx;
    this.ghostLastZ = gz;
    this.ghostWheelSpin += distMoved / 0.37;
    for (const w of this.ghostCar.wheels) {
      w.rotation.x = this.ghostWheelSpin;
    }

    const tDiff = this.playerTrackT - ghostClosest.sample.t;
    let wrappedDiff = tDiff;
    if (!this.track.isPointToPoint) {
      if (wrappedDiff > 0.5) wrappedDiff -= 1;
      if (wrappedDiff < -0.5) wrappedDiff += 1;
    }
    // Positive wrappedDiff means player is ahead of ghost (negative time delta!)
    const timedSpanRatio = this.track.isPointToPoint ? 0.913 : 1;
    this.ghostDeltaMs = Math.round((-wrappedDiff / timedSpanRatio) * this.ghostReplay.bestLapMs);
    void dt;
  }

  private updateRace(dt: number): void {
    this.hazardBlinkTimer += dt;
    const nowSec = performance.now() * 0.001;
    const blinkOn = Math.floor(this.hazardBlinkTimer * 2.6) % 2 === 0;
    this.playerCar.setHazards(this.hazardsOn, blinkOn);
    this.playerCar.setWipers(this.wipersOn, nowSec);
    if (this.carConfig.carModel === 'police_supercar') {
      const barActive = this.headlightsMode !== 'off' || this.hazardsOn;
      const strobe = this.hazardsOn || this.headlightsMode === 'high';
      this.playerCar.setLightbar(barActive, strobe, nowSec);
    }

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const ceilSec = Math.max(0, Math.ceil(this.countdownTimer));
      if (ceilSec !== this.lastCountdownInt && ceilSec >= 0 && ceilSec <= 3) {
        this.lastCountdownInt = ceilSec;
        soundEngine.playCountdownBeep(ceilSec === 0);
      }

      const litCount = this.countdownTimer > 2.2 ? 2 : this.countdownTimer > 1.2 ? 4 : this.countdownTimer > 0.2 ? 5 : 0;
      this.track.startLights.forEach((mat, idx) => {
        mat.emissiveIntensity = idx < litCount ? 3.0 : 0;
      });

      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        soundEngine.playCountdownBeep(true);
        this.showBanner(
          this.track.isHighwayTraffic
            ? 'HIGHWAY RUSH — WEAVE TRAFFIC FOR NEAR-MISS BONUSES'
            : 'LIGHTS OUT — RACE START',
          1.9,
        );
      }
      this.updateRaceCamera(dt, false);
      return;
    }

    if (this.phase === 'finished') {
      this.setHorn(false);
      this.playerCar.setNitroFlames(false, false, 0);
      this.playerSpeed = THREE.MathUtils.damp(this.playerSpeed, 0, 2.5, dt);
      this.playerPos.x += Math.sin(this.playerHeading) * this.playerSpeed * dt;
      this.playerPos.z += Math.cos(this.playerHeading) * this.playerSpeed * dt;
      const finClosest = this.track.getClosestTrackSample(this.playerPos.x, this.playerPos.z);
      this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, finClosest.sample.point.y, 12, dt);
      this.playerCar.root.position.copy(this.playerPos);
      this.updateAiRacers(dt);
      this.updateHighwayTraffic(dt, false);
      this.updateRivalSupercars(dt, false);
      this.updateSmoke(dt);
      this.updateRaceCamera(dt, false);
      soundEngine.updateEngine(1000, false, false, 0, false);
      return;
    }

    const dtMs = dt * 1000;
    this.raceTimeMs += dtMs;
    this.currentLapMs += dtMs;
    this.pumpUsageMs[this.activePump] += dtMs;

    if (this.pitCooldown > 0) this.pitCooldown -= dt;

    const boostKey =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualBoost) &&
      this.ignitionOn;
    const boostThrottleFallback =
      this.virtualBoost &&
      this.ignitionOn &&
      FUEL_PUMPS[this.activePump].nitroEnabled &&
      this.nitroPct > 1;
    const throttle =
      (this.keys.has('KeyW') ||
        this.keys.has('ArrowUp') ||
        this.virtualThrottle ||
        boostThrottleFallback) &&
      this.ignitionOn;
    const brake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.virtualBrake;
    const steerLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const steerRight = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const handbrake = this.keys.has('Space');
    this.lastThrottleActive = throttle;
    this.lastBrakeActive = brake;

    const pumpSpec = FUEL_PUMPS[this.activePump];
    const modelSpec = CAR_MODELS[this.carConfig.carModel];
    const compoundSpec = TIRE_COMPOUNDS[this.activeTireCompound];
    const upg = this.carUpgrades[this.carConfig.carModel];
    const engineSpeedMult = 1 + upg.engine * 0.035;
    const engineAccelMult = 1 + upg.engine * 0.04;
    const gearboxShiftMult = Math.max(0.4, 1 - upg.gearbox * 0.12);
    const gearboxAccelMult = 1 + upg.gearbox * 0.03;
    const brakeUpgradeMult = 1 + upg.brakes * 0.06;
    const handlingUpgradeMult = 1 + upg.brakes * 0.035;
    const tireWearSaveMult = Math.max(0.75, 1 - upg.brakes * 0.035);
    const nitroDrainSaveMult = Math.max(0.45, 1 - upg.nitro * 0.11);
    const nitroBoostBonus = 1 + upg.nitro * 0.04;
    const nitroRegenMult = 1 + upg.nitro * 0.15;

    const currentlyInApron = this.isInPitLaneApron();
    const currentSpeedKmh = Math.round(Math.abs(this.playerSpeed) * 3.6);
    if (!this.wasInPitApron && currentlyInApron) {
      this.pendingPitEntrySpeedKmh = currentSpeedKmh;
    }

    let detectedBay: 1 | 2 | 3 | null = null;
    for (const bay of this.track.pitBays) {
      const dist = Math.hypot(
        this.playerPos.x - bay.worldPos.x,
        this.playerPos.z - bay.worldPos.z,
      );
      if (dist < 5.2) {
        detectedBay = bay.bayNumber;
        if (this.phase === 'racing' && this.pitCooldown <= 0) {
          const entryKmh = this.pendingPitEntrySpeedKmh ?? currentSpeedKmh;
          if (this.playerSpeed < 34) {
            const prevPump = this.activePump;
            this.phase = 'pitting';
            this.activePitBay = bay.bayNumber;
            this.pitRefuelTimer = 0;
            this.pitTireProgressPct = 0;
            this.pitTireCompleted = false;
            this.currentGear = 1;
            this.executePumpChange(bay.pumpType);
            this.activePitVisit = {
              bayNumber: bay.bayNumber,
              fromPump: prevPump,
              toPump: bay.pumpType,
              entrySpeedKmh: entryKmh,
              startMs: this.raceTimeMs,
              swappedViaPit: bay.pumpType !== prevPump || this.requestedPitTireCompound !== this.activeTireCompound,
              refuelCompleted: false,
              overspeedViolation: entryKmh > 125,
              wallContact: false,
            };
          } else {
            // Overspeed blast past bay without stopping
            this.pitCooldown = 2.0;
            this.activePitVisit = {
              bayNumber: bay.bayNumber,
              fromPump: this.activePump,
              toPump: bay.pumpType,
              entrySpeedKmh: entryKmh,
              startMs: this.raceTimeMs,
              swappedViaPit: false,
              refuelCompleted: false,
              overspeedViolation: true,
              wallContact: false,
            };
            this.showBanner(`Pit Overspeed (${currentSpeedKmh} km/h) · Bay Missed`, 2.0);
          }
        }
        break;
      }
    }

    if (this.wasInPitApron && !currentlyInApron && this.phase !== 'pitting') {
      this.finalizeActivePitVisit(currentSpeedKmh);
    }
    this.wasInPitApron = currentlyInApron;

    for (const bay of this.track.pitBays) {
      bay.padMat.opacity = detectedBay === bay.bayNumber ? 0.65 : 0.3;
    }

    if (this.phase === 'pitting') {
      this.pitRefuelTimer += dt;
      this.playerSpeed = THREE.MathUtils.damp(this.playerSpeed, 0, 6.5, dt);
      this.fuelPct = Math.min(100, this.fuelPct + pumpSpec.refuelRatePerSec * dt);
      this.nitroPct = Math.min(100, this.nitroPct + 55 * dt);

      if (!this.pitTireCompleted) {
        this.pitTireProgressPct = Math.min(100, this.pitTireProgressPct + 62 * dt);
        this.tireGripPct = Math.min(99, Math.max(this.tireGripPct, this.pitTireProgressPct));
        if (this.pitTireProgressPct >= 100) {
          this.pitTireCompleted = true;
          this.tireGripPct = 100;
          this.tireTempC = 82;
          this.tireWearWarnedLevel = 0;
          this.activeTireCompound = this.requestedPitTireCompound;
          this.playerCar.setActiveTireCompound(this.activeTireCompound);
          this.tireChangesCount += 1;
          soundEngine.playPitSwapChime();
          if (this.activePitVisit) {
            this.activePitVisit.refuelCompleted = true;
            this.activePitVisit.swappedViaPit = true;
          }
        }
      }

      if (this.activePitVisit && (this.fuelPct >= 92 || this.pitRefuelTimer >= 1.2)) {
        this.activePitVisit.refuelCompleted = true;
      }

      const bothDone = this.fuelPct >= 99.5 && this.pitTireCompleted;
      const manualEarlyGo = this.pitRefuelTimer > 1.2 && throttle && (this.pitTireCompleted || this.pitRefuelTimer > 1.7);

      if (bothDone || manualEarlyGo) {
        this.phase = 'racing';
        this.activePitBay = null;
        this.pitCooldown = 3.2;
        if (this.activePitVisit) {
          const ok = !this.activePitVisit.overspeedViolation && (this.activePitVisit.refuelCompleted || this.activePitVisit.swappedViaPit);
          this.showBanner(
            ok
              ? `Pit Complete · Fresh ${TIRE_COMPOUNDS[this.activeTireCompound].shortLabel} & ${pumpSpec.shortLabel}`
              : `Pit Entry Too Hot (${this.activePitVisit.entrySpeedKmh} km/h)`,
            2.2,
          );
        } else {
          this.showBanner(`Pit Complete · ${pumpSpec.shortLabel} Active`, 2.0);
        }
      }
      this.playerPos.x += Math.sin(this.playerHeading) * this.playerSpeed * dt;
      this.playerPos.z += Math.cos(this.playerHeading) * this.playerSpeed * dt;
      this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, this.track.pitElevationY, 12, dt);
      this.playerCar.root.position.copy(this.playerPos);
      this.playerCar.setNitroFlames(false, false, 0);
      this.recordGhostFrame(dt);
      this.updateGhostPlayback(dt);
      this.updateAiRacers(dt);
      this.updateHighwayTraffic(dt, false);
      this.updateRivalSupercars(dt, false);
      this.updateSmoke(dt);
      this.updateRaceCamera(dt, false);
      soundEngine.updateEngine(1650, false, false, 0, this.ignitionOn, false);
      return;
    }

    // Determine surface contact BEFORE applying grip & traction forces
    const preClosest = this.track.getClosestTrackSample(this.playerPos.x, this.playerPos.z);
    const absLatPre = Math.abs(preClosest.signedLateral);
    if (currentlyInApron) {
      this.surfaceContact = 'pit_apron';
    } else if (absLatPre <= this.track.roadHalfWidth - 0.35) {
      this.surfaceContact = 'asphalt';
    } else if (absLatPre <= this.track.roadHalfWidth + 1.55) {
      this.surfaceContact = 'curb';
    } else {
      this.surfaceContact = 'offtrack';
    }

    const isCrossoverSuv = this.carConfig.carModel === 'magnite_gt';

    const surfaceGripMult =
      this.surfaceContact === 'offtrack'
        ? isCrossoverSuv
          ? 0.72
          : 0.56
        : this.surfaceContact === 'curb'
          ? isCrossoverSuv
            ? 0.95
            : 0.87
          : this.surfaceContact === 'pit_apron'
            ? 0.98
            : 1.0;

    const surfaceWearMult =
      this.surfaceContact === 'offtrack'
        ? isCrossoverSuv
          ? 2.7
          : 4.4
        : this.surfaceContact === 'curb'
          ? isCrossoverSuv
            ? 1.5
            : 2.35
          : this.surfaceContact === 'pit_apron'
            ? 0.4
            : 1.0;

    // Non-linear tire tread grip + tire cliff curve
    const gripNorm = THREE.MathUtils.clamp((this.tireGripPct - 10) / 90, 0, 1);
    const cliffPenalty =
      this.tireGripPct < compoundSpec.cliffThresholdPct
        ? Math.pow(
            (compoundSpec.cliffThresholdPct - this.tireGripPct) /
              compoundSpec.cliffThresholdPct,
            1.35,
          ) * 0.34
        : 0;
    const thermalGripMult =
      this.tireTempC > 105
        ? Math.max(0.86, 1 - (this.tireTempC - 105) * 0.008)
        : this.tireTempC < 72
          ? 0.94
          : 1.0;
    const effectiveTreadGrip = Math.max(
      0.32,
      (0.46 + 0.54 * Math.pow(gripNorm, 0.72)) * (1 - cliffPenalty) * thermalGripMult,
    );
    const effectiveCornerGrip =
      effectiveTreadGrip * compoundSpec.gripMultiplier * surfaceGripMult * handlingUpgradeMult;
    const effectiveTractionGrip =
      effectiveTreadGrip *
      compoundSpec.accelTractionMultiplier *
      handlingUpgradeMult *
      (this.surfaceContact === 'offtrack' ? 0.68 : 1.0);
    const effectiveBrakeGrip =
      effectiveTreadGrip *
      compoundSpec.brakeMultiplier *
      brakeUpgradeMult *
      (this.surfaceContact === 'offtrack' ? 0.65 : 0.96);

    const aeroTopSpeedMult =
      this.carConfig.aeroKit === 'street'
        ? 1.03
        : this.carConfig.aeroKit === 'gt_wing'
          ? 1.0
          : 0.97;
    const aeroGripMult =
      this.carConfig.aeroKit === 'street'
        ? 0.94
        : this.carConfig.aeroKit === 'gt_wing'
          ? 1.05
          : 1.14;
    const tuningAccelMult = this.carConfig.tuning === 'drift' ? 1.06 : this.carConfig.tuning === 'track' ? 1.04 : 1.0;

    const isBoosting =
      boostKey &&
      pumpSpec.nitroEnabled &&
      this.nitroPct > 1 &&
      this.fuelPct > 0.5 &&
      throttle &&
      this.currentGear >= 1;

    const fuelPowerMult = this.fuelPct <= 0.2 ? 0.42 : 1.0;
    const speedBonusScale =
      modelSpec.speedBonus *
      engineSpeedMult *
      aeroTopSpeedMult *
      pumpSpec.speedMultiplier *
      (isBoosting ? 1.18 * nitroBoostBonus : 1.0) *
      fuelPowerMult;

    // Automatic transmission shifting & kickdown
    if (this.autoShiftCooldown > 0) this.autoShiftCooldown -= dt;
    if (this.transmissionMode === 'auto') {
      if (this.currentGear === 0) {
        if (throttle && this.playerSpeed > -1.0) {
          this.currentGear = 1;
          this.autoShiftCooldown = 0.22 * gearboxShiftMult;
        }
      } else {
        if (brake && this.playerSpeed <= 0.6) {
          this.currentGear = 0;
          this.autoShiftCooldown = 0.22 * gearboxShiftMult;
        } else if (this.autoShiftCooldown <= 0) {
          const checkRpm = this.computeRpmForSpeedAndGear(this.playerSpeed, this.currentGear, throttle);
          if (checkRpm >= 7750 && this.currentGear < 6 && throttle) {
            this.currentGear += 1;
            this.autoShiftCooldown = 0.26 * gearboxShiftMult;
            soundEngine.playGearShift(true, false);
          } else if (this.currentGear > 1 && (checkRpm < 3350 || (throttle && checkRpm < 4500))) {
            const lowerRpm = this.computeRpmForSpeedAndGear(this.playerSpeed, this.currentGear - 1, throttle);
            if (lowerRpm < 6950) {
              this.currentGear -= 1;
              this.autoShiftCooldown = 0.28 * gearboxShiftMult;
              soundEngine.playGearShift(false, true);
            }
          }
        }
      }
    }

    const gearSpec = GEAR_SPECS[this.currentGear] ?? GEAR_SPECS[1];
    const gearTopSpeedMs =
      this.currentGear === 0
        ? gearSpec.redlineSpeedMs
        : gearSpec.redlineSpeedMs * Math.max(0.85, speedBonusScale);

    // Compute engine RPM tied directly to vehicle speed & active gear
    this.engineRpm = this.computeRpmForSpeedAndGear(this.playerSpeed, this.currentGear, throttle);
    this.revLimiterActive =
      this.currentGear > 0
        ? this.playerSpeed >= gearTopSpeedMs - 0.35 || this.engineRpm >= REDLINE_RPM
        : Math.abs(this.playerSpeed) >= gearTopSpeedMs - 0.35;

    // Torque curve: strong mid-high band (4200-7800), softer lugging at low RPM with anti-stall floor
    const rpmFactor = THREE.MathUtils.clamp((this.engineRpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0, 1);
    const lowEndAntiStall = this.currentGear <= 1 && Math.abs(this.playerSpeed) < 12 ? 0.88 : 0.66;
    const torqueCurve =
      rpmFactor < 0.35
        ? THREE.MathUtils.lerp(lowEndAntiStall, 0.96, rpmFactor / 0.35)
        : rpmFactor < 0.88
          ? 0.96 + Math.sin(((rpmFactor - 0.35) / 0.53) * Math.PI) * 0.12
          : THREE.MathUtils.lerp(0.98, 0.86, (rpmFactor - 0.88) / 0.12);

    const maxCarSpeed =
      52 *
      modelSpec.speedBonus *
      engineSpeedMult *
      aeroTopSpeedMult *
      pumpSpec.speedMultiplier *
      (isBoosting ? 1.22 * nitroBoostBonus : 1.0) *
      fuelPowerMult;

    const baseAccelForce =
      22.5 *
      modelSpec.accelBonus *
      engineAccelMult *
      gearboxAccelMult *
      tuningAccelMult *
      pumpSpec.accelMultiplier *
      gearSpec.torqueMult *
      torqueCurve *
      THREE.MathUtils.clamp(0.68 + 0.32 * effectiveTractionGrip, 0.6, 1.15) *
      (isBoosting ? 1.52 * nitroBoostBonus : 1.0) *
      fuelPowerMult;

    if (this.currentGear === 0) {
      // Reverse gear
      if (brake || throttle) {
        const revPush = brake ? 16 : throttle && this.transmissionMode === 'manual' ? 0 : 0;
        if (brake) {
          this.playerSpeed -= 18 * gearSpec.torqueMult * dt;
        } else if (throttle && this.playerSpeed < 0) {
          // Braking out of reverse
          this.playerSpeed += 32 * effectiveBrakeGrip * dt;
        }
        void revPush;
      } else {
        this.playerSpeed = THREE.MathUtils.damp(this.playerSpeed, 0, 1.5, dt);
      }
      this.playerSpeed = THREE.MathUtils.clamp(this.playerSpeed, -gearTopSpeedMs, 2);
    } else {
      if (throttle) {
        if (this.playerSpeed < -0.3) {
          this.playerSpeed += 34 * dt;
        } else if (!this.revLimiterActive) {
          this.playerSpeed += baseAccelForce * dt;
        } else {
          // Rev-limiter fuel cut bounce at gear redline
          this.playerSpeed = THREE.MathUtils.damp(this.playerSpeed, gearTopSpeedMs - 0.25, 9, dt);
        }
      } else if (brake) {
        if (this.playerSpeed > 1.0) {
          this.playerSpeed -= 38 * effectiveBrakeGrip * dt;
        } else if (this.transmissionMode === 'auto') {
          this.playerSpeed -= 16 * dt;
        } else {
          this.playerSpeed = THREE.MathUtils.damp(this.playerSpeed, 0, 4.5, dt);
        }
      } else {
        // Realistic engine braking proportional to gear & RPM when coasting
        const engineBrake = 0.85 + rpmFactor * gearSpec.torqueMult * 1.15;
        this.playerSpeed = THREE.MathUtils.damp(this.playerSpeed, 0, engineBrake, dt);
      }

      if (handbrake && this.playerSpeed > 6) {
        this.playerSpeed = THREE.MathUtils.damp(this.playerSpeed, 0, 1.5 * effectiveBrakeGrip, dt);
      }

      const activeMaxCap = Math.min(maxCarSpeed, gearTopSpeedMs);
      if (this.playerSpeed > activeMaxCap) {
        // Gentle overspeed deceleration if downshifted or nitro ended
        this.playerSpeed = THREE.MathUtils.damp(this.playerSpeed, activeMaxCap, 3.2, dt);
      }
      this.playerSpeed = THREE.MathUtils.clamp(this.playerSpeed, -14, activeMaxCap + 1.5);
    }

    // Recalculate final RPM & engine thermal temp after speed integration
    if (!this.ignitionOn) {
      this.engineRpm = Math.round(THREE.MathUtils.damp(this.engineRpm, 0, 5, dt));
      this.revLimiterActive = false;
      this.engineTempC = THREE.MathUtils.damp(this.engineTempC, 65, 0.15, dt);
    } else {
      this.engineRpm = this.computeRpmForSpeedAndGear(this.playerSpeed, this.currentGear, throttle);
      const targetEngineTemp =
        86 +
        (this.engineRpm / REDLINE_RPM) * 14 +
        (isBoosting ? 12 : 0) -
        (this.acOn ? 2.5 : 0) -
        Math.min(6, Math.abs(this.playerSpeed) * 0.08);
      this.engineTempC = THREE.MathUtils.damp(this.engineTempC, targetEngineTemp, 0.35, dt);
    }

    const kbSteer = (steerLeft ? 1 : 0) - (steerRight ? 1 : 0);
    const targetSteer = steerLeft || steerRight ? kbSteer : (this.virtualSteer ?? 0);
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer * 0.46, 12, dt);

    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.playerSpeed) / 14, 0, 1);
    const highSpeedSteerScale = 1.0 - THREE.MathUtils.clamp(Math.abs(this.playerSpeed) / 68, 0, 0.42);
    const turnRate =
      2.3 *
      modelSpec.gripBonus *
      aeroGripMult *
      effectiveCornerGrip *
      highSpeedSteerScale *
      (handbrake ? 1.38 : 1.0);

    const dirSign = this.playerSpeed >= -0.2 ? 1 : -1;
    this.playerHeading += this.steerAngle * turnRate * speedFactor * dirSign * dt;

    // Worn tires & off-track surfaces induce higher rear slip under cornering load
    const wornSlipMult = 1 + THREE.MathUtils.clamp((55 - this.tireGripPct) / 55, 0, 0.75);
    const offtrackSlipMult = this.surfaceContact === 'offtrack' ? 1.32 : 1.0;
    const isHardCorner = Math.abs(this.steerAngle) > 0.26 && Math.abs(this.playerSpeed) > 25;
    const desiredDrift =
      handbrake || isHardCorner || (this.tireGripPct < 36 && Math.abs(this.steerAngle) > 0.2 && Math.abs(this.playerSpeed) > 20)
        ? this.steerAngle *
          0.46 *
          modelSpec.driftFactor *
          (this.carConfig.tuning === 'drift' ? 1.3 : 1.0) *
          wornSlipMult *
          offtrackSlipMult
        : 0;
    this.driftAngle = THREE.MathUtils.damp(this.driftAngle, desiredDrift, 6.5, dt);

    const travelHeading = this.playerHeading - this.driftAngle * 0.55;
    this.playerPos.x += Math.sin(travelHeading) * this.playerSpeed * dt;
    this.playerPos.z += Math.cos(travelHeading) * this.playerSpeed * dt;

    const throttleBurn = throttle ? 1.0 : this.ignitionOn ? 0.16 : 0;
    const burnPerSec = 1.45 * pumpSpec.burnRateMultiplier * throttleBurn * (isBoosting ? 1.8 : 1.0);
    this.fuelPct = Math.max(0, this.fuelPct - burnPerSec * dt);

    if (isBoosting) {
      this.nitroPct = Math.max(0, this.nitroPct - 28 * nitroDrainSaveMult * dt);
    } else if (pumpSpec.nitroEnabled) {
      this.nitroPct = Math.min(100, this.nitroPct + 5.5 * nitroRegenMult * dt);
    }

    // Cornering intensity & surface contact tire degradation simulation
    const steerDemand = Math.abs(this.steerAngle) / 0.46;
    const speedNorm = THREE.MathUtils.clamp(Math.abs(this.playerSpeed) / 46, 0, 1.35);
    const slipLoad = THREE.MathUtils.clamp(Math.abs(this.driftAngle) / 0.44, 0, 1.5);
    const lockupLoad =
      (brake || handbrake) && Math.abs(this.playerSpeed) > 16
        ? handbrake
          ? 0.85
          : 0.4
        : 0;
    const corneringLoad = THREE.MathUtils.clamp(
      steerDemand * speedNorm * 0.95 + slipLoad * 0.72 + lockupLoad * 0.45,
      0,
      1.5,
    );
    this.corneringIntensityPct = Math.round(
      THREE.MathUtils.clamp(corneringLoad * 74, 0, 100),
    );

    const targetTempC =
      72 +
      speedNorm * 9 +
      corneringLoad * 28 +
      (this.surfaceContact === 'curb' ? 8 : this.surfaceContact === 'offtrack' ? 14 : 0);
    this.tireTempC = THREE.MathUtils.damp(
      this.tireTempC,
      THREE.MathUtils.clamp(targetTempC, 65, 124),
      corneringLoad > 0.35 ? 0.55 : 0.22,
      dt,
    );

    const thermalWearMult = this.tireTempC > 102 ? 1 + (this.tireTempC - 102) * 0.032 : 1.0;
    const cornerWearFactor =
      0.13 + corneringLoad * 1.45 + (slipLoad > 0.28 ? slipLoad * 1.05 : 0);
    const tireWearPerSec =
      1.15 *
      compoundSpec.wearRateMultiplier *
      cornerWearFactor *
      surfaceWearMult *
      thermalWearMult *
      tireWearSaveMult *
      THREE.MathUtils.clamp(Math.abs(this.playerSpeed) / 38, 0, 1.4);

    this.tireGripPct = Math.max(10, this.tireGripPct - tireWearPerSec * dt);

    if (this.tireGripPct < 24 && this.tireWearWarnedLevel < 2) {
      this.tireWearWarnedLevel = 2;
      this.showBanner('CRITICAL TIRE CLIFF (<24%) · Box for Tire Change!', 2.6);
    } else if (this.tireGripPct < 42 && this.tireWearWarnedLevel === 0) {
      this.tireWearWarnedLevel = 1;
      this.showBanner('Tires Worn (<42%) · Pit Stop Recommended', 2.2);
    }

    // Clamp straightway start on point-to-point tracks
    if (this.track.isPointToPoint && closestDistanceGuardZ(this.trackId, this.playerPos.z)) {
      this.playerPos.z = -48;
      this.playerSpeed = Math.max(0, this.playerSpeed);
    }

    const closest = this.track.getClosestTrackSample(this.playerPos.x, this.playerPos.z);
    this.playerTrackT = closest.sample.t;
    const inPitApron = this.isInPitLaneApron();

    const targetElevationY = inPitApron ? this.track.pitElevationY : closest.sample.point.y;
    this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, targetElevationY, 18, dt);
    const targetSlopePitch = inPitApron
      ? 0
      : -Math.asin(THREE.MathUtils.clamp(closest.sample.tangent.y, -0.5, 0.5));
    this.playerPitch = THREE.MathUtils.damp(this.playerPitch, targetSlopePitch, 10, dt);

    const maxAllowedLat = inPitApron ? 32.0 : this.track.roadHalfWidth + 2.2;
    if (!inPitApron && Math.abs(closest.signedLateral) > this.track.roadHalfWidth + 0.4) {
      this.playerSpeed = THREE.MathUtils.damp(
        this.playerSpeed,
        this.playerSpeed * (isCrossoverSuv ? 0.94 : 0.88),
        5,
        dt,
      );
    }

    if (Math.abs(closest.signedLateral) > maxAllowedLat && !inPitApron) {
      const sign = Math.sign(closest.signedLateral);
      const pushBack = Math.abs(closest.signedLateral) - maxAllowedLat;
      this.playerPos.addScaledVector(closest.sample.right, -sign * pushBack);
      this.playerSpeed *= 0.68;
      this.cleanBonusScore = Math.max(0, this.cleanBonusScore - 65);
      soundEngine.playTone(130, 0.1, 'sawtooth', 0.08);
    }

    const pitWallX = this.track.pitWallX;
    if (Math.abs(this.playerPos.z - this.track.pitCenterZ) < 31.5 && Math.abs(this.playerPos.x - pitWallX) < 1.35) {
      const side = this.playerPos.x > pitWallX ? 1 : -1;
      this.playerPos.x = pitWallX + side * 1.4;
      this.playerSpeed *= 0.78;
      if (this.activePitVisit) {
        this.activePitVisit.wallContact = true;
      }
    }

    const isDrifting = Math.abs(this.driftAngle) > 0.15 && Math.abs(this.playerSpeed) > 16;
    const offtrackDust = this.surfaceContact === 'offtrack' && Math.abs(this.playerSpeed) > 14 && Math.random() < 0.45;
    const wheelspinSmoke = throttle && this.tireGripPct < 30 && Math.abs(this.playerSpeed) > 8 && Math.random() < 0.35;
    if (isDrifting) {
      this.driftScore += Math.abs(this.driftAngle) * Math.abs(this.playerSpeed) * 1.45 * dt;
      this.spawnSmoke(this.playerPos.x, this.playerPos.z, this.playerHeading);
    } else if (offtrackDust || wheelspinSmoke) {
      this.spawnSmoke(this.playerPos.x, this.playerPos.z, this.playerHeading);
    }

    this.playerCar.root.position.copy(this.playerPos);
    this.playerCar.root.rotation.set(
      this.playerPitch,
      this.playerHeading + this.driftAngle * 0.45,
      0,
      'YXZ',
    );

    const speedNormSusp = Math.min(1, Math.abs(this.playerSpeed) / 30);
    const rumbleWave =
      this.surfaceContact === 'curb' || this.surfaceContact === 'offtrack'
        ? Math.sin(performance.now() * (isCrossoverSuv ? 0.032 : 0.045)) *
          speedNormSusp *
          (this.surfaceContact === 'offtrack'
            ? isCrossoverSuv
              ? 0.016
              : 0.025
            : isCrossoverSuv
              ? 0.009
              : 0.014)
        : 0;
    const rollAmplitude = isCrossoverSuv ? 0.085 : 0.065;
    const targetRoll = -this.steerAngle * speedNormSusp * rollAmplitude + rumbleWave;
    const targetPitch = brake
      ? isCrossoverSuv
        ? 0.056
        : 0.045
      : throttle
        ? isCrossoverSuv
          ? -0.044
          : -0.032
        : 0;
    const slopeCrestDelta = THREE.MathUtils.clamp((targetSlopePitch - this.playerPitch) * 0.45, -0.045, 0.045);
    const bumpStrokeY =
      this.surfaceContact === 'curb' || this.surfaceContact === 'offtrack'
        ? Math.sin(performance.now() * 0.04) * speedNormSusp * (isCrossoverSuv ? 0.032 : 0.012)
        : 0;
    const targetSuspY = isCrossoverSuv
      ? THREE.MathUtils.clamp(slopeCrestDelta + bumpStrokeY + (throttle ? 0.014 : brake ? -0.016 : 0), -0.055, 0.055)
      : THREE.MathUtils.clamp(slopeCrestDelta * 0.4 + bumpStrokeY, -0.018, 0.018);

    this.playerCar.chassisGroup.position.y = THREE.MathUtils.damp(
      this.playerCar.chassisGroup.position.y,
      targetSuspY,
      isCrossoverSuv ? 8.5 : 14,
      dt,
    );
    this.playerCar.chassisGroup.rotation.z = THREE.MathUtils.damp(
      this.playerCar.chassisGroup.rotation.z,
      targetRoll,
      isCrossoverSuv ? 8 : 10,
      dt,
    );
    this.playerCar.chassisGroup.rotation.x = THREE.MathUtils.damp(
      this.playerCar.chassisGroup.rotation.x,
      targetPitch,
      isCrossoverSuv ? 8 : 10,
      dt,
    );

    this.playerCar.frontLeftSteer.rotation.y = this.steerAngle;
    this.playerCar.frontRightSteer.rotation.y = this.steerAngle;
    this.playerCar.cockpitSteeringWheel.rotation.z = -this.steerAngle * 1.45;
    this.wheelSpin += (this.playerSpeed / 0.37) * dt;
    for (const w of this.playerCar.wheels) {
      w.rotation.x = this.wheelSpin;
    }

    this.playerCar.brakeLightsMat.emissiveIntensity = brake || handbrake ? 3.5 : 0.9;
    this.playerCar.setNitroFlames(
      isBoosting,
      throttle && this.playerSpeed > 34,
      performance.now() * 0.001,
    );

    this.recordGhostFrame(dt);
    this.updateGhostPlayback(dt);

    if (this.track.isHighwayTraffic) {
      this.updateHighwayTraffic(dt, true);
      this.updateRivalSupercars(dt, true);
    } else {
      this.updateAiRacers(dt);
      this.resolveAiCollisions();
    }

    this.updateLapProgress(closest.sample.t);

    this.updateSmoke(dt);
    this.updateRaceCamera(dt, isBoosting);

    const speedKmh = Math.abs(this.playerSpeed) * 3.6;
    soundEngine.updateEngine(
      this.engineRpm,
      throttle,
      isDrifting,
      speedKmh,
      this.ignitionOn,
      this.revLimiterActive,
    );
  }

  private computeRpmForSpeedAndGear(speedMs: number, gear: number, throttle: boolean): number {
    const spec = GEAR_SPECS[gear] ?? GEAR_SPECS[1];
    const absSpeed = gear === 0 ? Math.max(0, -speedMs) : Math.max(0, speedMs);
    const speedRatio = absSpeed / Math.max(1, spec.redlineSpeedMs);
    const clutchFloor = gear <= 1 && absSpeed < 6 ? IDLE_RPM + (throttle ? 950 : 0) : IDLE_RPM + 200;
    const rawRpm = IDLE_RPM + speedRatio * (REDLINE_RPM - IDLE_RPM);
    return Math.round(THREE.MathUtils.clamp(Math.max(clutchFloor, rawRpm), IDLE_RPM, REDLINE_RPM + 80));
  }

  private updateLapProgress(t: number): void {
    if (this.track.isPointToPoint) {
      if (this.trackId === 'custom_track') {
        const finT = Math.max(0.75, this.track.finishT);
        if (this.maxSectorReached === 0 && t >= finT * 0.42) {
          this.maxSectorReached = 1;
          this.showBanner('Mid-Course Sector Cleared', 1.6);
        } else if (this.maxSectorReached === 1 && t >= finT * 0.78) {
          this.maxSectorReached = 2;
          this.showBanner('Final Sprint to Checkered Flag', 1.6);
        }
        if (this.maxSectorReached >= 1 && t >= finT) {
          const lapTime = Math.round(this.currentLapMs);
          this.bestLapMs = lapTime;
          this.saveLapGhostIfBest(lapTime);
          this.finishRace();
        }
        return;
      }

      const midZ = this.track.pitCenterZ - 110;
      const lateZ = this.track.finishZ - 260;
      if (this.maxSectorReached === 0 && this.playerPos.z >= midZ) {
        this.maxSectorReached = 1;
        this.showBanner('Pit & Service Plaza Ahead · 3-Bay Fuel Depot', 1.8);
      } else if (this.maxSectorReached === 1 && this.playerPos.z >= lateZ) {
        this.maxSectorReached = 2;
        this.showBanner(
          this.track.isCityRivalMode
            ? 'Final 260m Sprint to Downtown Finish'
            : 'Final 260m Sprint to Summit Finish',
          1.6,
        );
      }

      if (this.playerPos.z >= this.track.finishZ) {
        const lapTime = Math.round(this.currentLapMs);
        this.bestLapMs = lapTime;
        this.saveLapGhostIfBest(lapTime);
        this.finishRace();
      }
      return;
    }

    if (this.maxSectorReached === 0 && t > 0.18 && t < 0.35) {
      this.maxSectorReached = 1;
    } else if (this.maxSectorReached === 1 && t > 0.44 && t < 0.62) {
      this.maxSectorReached = 2;
    } else if (this.maxSectorReached === 2 && t > 0.7 && t < 0.88) {
      this.maxSectorReached = 3;
    } else if (this.maxSectorReached === 3 && t < 0.12) {
      const lapTime = Math.round(this.currentLapMs);
      if (this.bestLapMs === null || lapTime < this.bestLapMs) {
        this.bestLapMs = lapTime;
        this.saveLapGhostIfBest(lapTime);
      }
      this.currentLapMs = 0;
      this.currentLapFrames = [];
      this.maxSectorReached = 0;

      if (this.lap >= this.totalLaps) {
        this.finishRace();
      } else {
        this.lap += 1;
        soundEngine.playLapChime();
        this.showBanner(`Lap ${this.lap} / ${this.totalLaps}`, 1.8);
      }
    }
  }

  private saveLapGhostIfBest(lapTimeMs: number): void {
    if (this.currentLapFrames.length < 10) return;
    const framesCopy = this.currentLapFrames.map((f) => ({ ...f }));
    this.bestSessionFrames = framesCopy;

    const prevBestGhost = this.ghostReplay?.bestLapMs ?? Infinity;
    if (lapTimeMs < prevBestGhost) {
      const nextReplay: GhostReplay = {
        id: `${this.trackId}_${this.carConfig.carModel}_session`,
        uid: 'session',
        trackId: this.trackId,
        carModel: this.carConfig.carModel,
        bestLapMs: lapTimeMs,
        aeroKit: this.carConfig.aeroKit,
        bodyColor: this.carConfig.bodyColor,
        frames: framesCopy,
        updatedAtMs: Date.now(),
      };
      this.ghostReplay = nextReplay;
      this.onNewGhostBest({
        trackId: this.trackId,
        carModel: this.carConfig.carModel,
        bestLapMs: lapTimeMs,
        aeroKit: this.carConfig.aeroKit,
        bodyColor: this.carConfig.bodyColor,
        frames: framesCopy,
      });
    }
  }

  private finishRace(): void {
    this.phase = 'finished';
    this.setHorn(false);
    soundEngine.playPitSwapChime();

    this.finalizeActivePitVisit(Math.round(Math.abs(this.playerSpeed) * 3.6));
    this.pitLogFlushed = true;

    const primaryPump = this.computePrimaryPump();
    const position = this.computePlayerPosition();
    const hasRivalCars = this.track.isCityRivalMode && this.raceMode === 'grand_prix';
    const totalCars =
      this.raceMode === 'time_trial'
        ? 1
        : hasRivalCars
          ? 4
          : this.track.isHighwayTraffic
            ? 1
            : 4;
    const finalTotalMs = Math.round(this.raceTimeMs);
    const finalBestLap = Math.round(this.bestLapMs ?? finalTotalMs / this.totalLaps);

    this.onRaceFinish({
      trackId: this.trackId,
      mode: this.raceMode,
      position,
      totalCars,
      bestLapMs: finalBestLap,
      totalTimeMs: finalTotalMs,
      primaryPump,
      pumpSwaps: this.pitSwapsCount,
      tireChangesCount: this.tireChangesCount,
      finalTireCompound: this.activeTireCompound,
      finalTireGripPct: Math.round(this.tireGripPct),
      driftScore: Math.round(this.driftScore),
      nearMissCount: this.nearMissCount,
      nearMissBonusScore: Math.round(this.nearMissBonusScore),
      trafficCollisions: this.trafficCollisions,
      cleanBonusScore: Math.round(this.cleanBonusScore),
      recordedBestFrames: this.bestSessionFrames,
      pitEvents: this.pitEvents.map((ev) => ({ ...ev })),
    });
  }

  private updateAiRacers(dt: number): void {
    if (this.raceMode === 'time_trial' || this.track.isHighwayTraffic) return;
    const totalLen = this.track.curve.getLength();

    for (const ai of this.aiRacers) {
      if (this.track.isPointToPoint) {
        if (ai.finished) {
          ai.speed = THREE.MathUtils.damp(ai.speed, 0, 2.2, dt);
        } else {
          ai.speed = THREE.MathUtils.damp(ai.speed, ai.baseSpeed * 1.15, 1.3, dt);
        }
        ai.t = Math.min(0.99, ai.t + (ai.speed * dt) / totalLen);
        if (ai.t >= 0.94) ai.finished = true;
      } else {
        ai.speed = THREE.MathUtils.damp(ai.speed, ai.baseSpeed, 1.4, dt);
        const prevT = ai.t;
        ai.t = (ai.t + (ai.speed * dt) / totalLen) % 1;
        if (ai.t < prevT) {
          ai.lap += 1;
        }
      }

      const pt = this.track.curve.getPointAt(ai.t);
      const tan = this.track.curve.getTangentAt(ai.t).normalize();
      const right = _vec3A.set(-tan.z, 0, tan.x).normalize();
      const pitch = -Math.asin(THREE.MathUtils.clamp(tan.y, -0.5, 0.5));

      ai.car.root.position.copy(pt).addScaledVector(right, ai.lateralOffset);
      ai.car.root.rotation.set(pitch, Math.atan2(tan.x, tan.z), 0, 'YXZ');

      const spinDelta = (ai.speed / 0.37) * dt;
      for (const w of ai.car.wheels) {
        w.rotation.x += spinDelta;
      }
    }
  }

  private resolveAiCollisions(): void {
    if (this.raceMode === 'time_trial' || this.track.isHighwayTraffic) return;
    for (const ai of this.aiRacers) {
      const dx = this.playerPos.x - ai.car.root.position.x;
      const dz = this.playerPos.z - ai.car.root.position.z;
      const dist = Math.hypot(dx, dz);
      const minDist = 2.6;
      if (dist > 0.001 && dist < minDist) {
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;
        this.playerPos.x += nx * overlap * 0.8;
        this.playerPos.z += nz * overlap * 0.8;
        this.playerSpeed *= 0.86;
        this.cleanBonusScore = Math.max(0, this.cleanBonusScore - 40);
      }
    }
  }

  private sampleHighwayAtZ(zVal: number): {
    point: THREE.Vector3;
    tangent: THREE.Vector3;
    right: THREE.Vector3;
  } {
    const samples = this.track.samples;
    let best = samples[0];
    let bestDz = Infinity;
    for (let i = 0; i < samples.length; i += 2) {
      const dz = Math.abs(samples[i].point.z - zVal);
      if (dz < bestDz) {
        bestDz = dz;
        best = samples[i];
      }
    }
    return best;
  }

  private resetHighwayTrafficForStart(): void {
    const halfW = this.track.roadHalfWidth;
    const lanes = [
      -halfW * 0.72,
      -halfW * 0.25,
      halfW * 0.25,
      halfW * 0.72,
    ];
    const totalCurveLen = Math.max(400, this.track.curve.getLength());
    this.highwayTraffic.forEach((tr, idx) => {
      tr.vehicle.root.visible = true;
      tr.laneOffset = lanes[idx % lanes.length];
      tr.oncoming = tr.laneOffset < 0;
      tr.zPos = 95 + idx * 72;
      tr.tProgress = THREE.MathUtils.clamp(0.12 + (idx / this.highwayTraffic.length) * 0.74, 0.08, 0.9);
      tr.nearMissed = false;
      tr.hitCooldown = 0;

      let s: { point: THREE.Vector3; tangent: THREE.Vector3; right: THREE.Vector3 };
      if (this.trackId === 'custom_track') {
        const pt = this.track.curve.getPointAt(tr.tProgress);
        const tan = this.track.curve.getTangentAt(tr.tProgress).normalize();
        const r = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
        s = { point: pt, tangent: tan, right: r };
      } else {
        s = this.sampleHighwayAtZ(tr.zPos);
      }
      tr.vehicle.root.position.copy(s.point).addScaledVector(s.right, tr.laneOffset);
      const baseYaw = Math.atan2(s.tangent.x, s.tangent.z);
      const pitch = -Math.asin(THREE.MathUtils.clamp(s.tangent.y, -0.5, 0.5));
      tr.vehicle.root.rotation.set(
        tr.oncoming ? -pitch : pitch,
        tr.oncoming ? baseYaw + Math.PI : baseYaw,
        0,
        'YXZ',
      );
    });
    void totalCurveLen;
  }

  private resetRivalSupercarsForStart(): void {
    if (!this.track.isCityRivalMode || this.raceMode === 'time_trial') {
      this.rivalSupercars.forEach((rv) => {
        rv.vehicle.root.visible = false;
      });
      return;
    }
    const gridZ = [-18, -22, -26];
    const gridLanes = [3.5, 10.5, -3.5];
    this.rivalSupercars.forEach((rv, idx) => {
      rv.vehicle.root.visible = true;
      rv.zPos = gridZ[idx % gridZ.length];
      rv.laneOffset = gridLanes[idx % gridLanes.length];
      rv.targetLaneOffset = rv.laneOffset;
      rv.speedMs = 0;
      rv.overtakenByPlayer = false;
      rv.hitCooldown = 0;
      rv.finished = false;

      const s = this.sampleHighwayAtZ(rv.zPos);
      rv.vehicle.root.position.copy(s.point).addScaledVector(s.right, rv.laneOffset);
      const baseYaw = Math.atan2(s.tangent.x, s.tangent.z);
      const pitch = -Math.asin(THREE.MathUtils.clamp(s.tangent.y, -0.5, 0.5));
      rv.vehicle.root.rotation.set(pitch, baseYaw, 0, 'YXZ');
    });
  }

  private updateRivalSupercars(dt: number, checkInteraction: boolean): void {
    if (!this.track.isCityRivalMode || this.raceMode === 'time_trial') return;

    const candidateLanes = [-3.5, 3.5, 10.5];
    for (let i = 0; i < this.rivalSupercars.length; i++) {
      const rv = this.rivalSupercars[i];
      rv.vehicle.root.visible = true;
      if (rv.hitCooldown > 0) rv.hitCooldown -= dt;

      if (rv.finished) {
        rv.speedMs = THREE.MathUtils.damp(rv.speedMs, 0, 2.5, dt);
      } else {
        // Rubber-band slightly to keep races thrilling while weaving around traffic
        const distLead = rv.zPos - this.playerPos.z;
        const paceAdjust = distLead > 85 ? -4.5 : distLead < -60 ? 5.5 : 0;
        const desiredSpeed = rv.baseSpeedMs + paceAdjust;
        rv.speedMs = THREE.MathUtils.damp(rv.speedMs, desiredSpeed, 1.4, dt);
      }

      rv.zPos += rv.speedMs * dt;
      if (rv.zPos >= this.track.finishZ + 25) {
        rv.finished = true;
      }

      // Check ahead for civilian traffic & pick clear lane
      const blockedAhead = this.highwayTraffic.some(
        (tr) =>
          Math.abs(tr.laneOffset - rv.targetLaneOffset) < 2.5 &&
          tr.zPos > rv.zPos &&
          tr.zPos - rv.zPos < 34,
      );
      if (blockedAhead) {
        const clearLane = candidateLanes.find(
          (lane) =>
            !this.highwayTraffic.some(
              (tr) =>
                Math.abs(tr.laneOffset - lane) < 2.5 &&
                tr.zPos > rv.zPos - 8 &&
                tr.zPos - rv.zPos < 38,
            ),
        );
        if (clearLane !== undefined) {
          rv.targetLaneOffset = clearLane;
        }
      }
      rv.laneOffset = THREE.MathUtils.damp(rv.laneOffset, rv.targetLaneOffset, 4.5, dt);

      const s = this.sampleHighwayAtZ(rv.zPos);
      const baseYaw = Math.atan2(s.tangent.x, s.tangent.z);
      const pitch = -Math.asin(THREE.MathUtils.clamp(s.tangent.y, -0.5, 0.5));
      rv.vehicle.root.position.copy(s.point).addScaledVector(s.right, rv.laneOffset);
      rv.vehicle.root.rotation.set(pitch, baseYaw, 0, 'YXZ');

      const spinDelta = (rv.speedMs / 0.36) * dt;
      for (const w of rv.vehicle.wheels) {
        w.rotation.x += spinDelta;
      }

      if (!checkInteraction) continue;

      // Award clean overtake bonus when passing a rival supercar
      if (!rv.overtakenByPlayer && this.playerPos.z > rv.zPos + 5 && this.playerSpeed > 26) {
        rv.overtakenByPlayer = true;
        this.nearMissBonusScore += 320;
        soundEngine.playNearMissWhoosh(1.5);
        this.showBanner(`RIVAL OVERTAKEN (${rv.name}) · +320`, 1.4);
      } else if (rv.overtakenByPlayer && this.playerPos.z < rv.zPos - 10) {
        rv.overtakenByPlayer = false;
      }

      const dx = this.playerPos.x - rv.vehicle.root.position.x;
      const dz = this.playerPos.z - rv.vehicle.root.position.z;
      const absLat = Math.abs(dx * s.right.x + dz * s.right.z);
      const absLong = Math.abs(dx * s.tangent.x + dz * s.tangent.z);
      const collideW = rv.vehicle.halfWidth + 0.96;
      const collideL = rv.vehicle.halfLength + 2.15;

      if (absLat < collideW && absLong < collideL && rv.hitCooldown <= 0) {
        rv.hitCooldown = 0.8;
        const signLat = dx * s.right.x + dz * s.right.z >= 0 ? 1 : -1;
        this.playerPos.addScaledVector(s.right, signLat * (collideW - absLat + 0.25));
        this.playerSpeed *= 0.84;
        this.cleanBonusScore = Math.max(0, this.cleanBonusScore - 45);
        soundEngine.playTone(130, 0.09, 'sawtooth', 0.07);
      }
    }
  }

  private updateHighwayTraffic(dt: number, checkInteraction: boolean): void {
    if (!this.track.isHighwayTraffic) return;

    if (this.nearMissChainTimer > 0) {
      this.nearMissChainTimer -= dt;
      if (this.nearMissChainTimer <= 0 && this.nearMissChain > 0) {
        this.nearMissChain = 0;
        this.nearMissMultiplier = 1.0;
      }
    }

    const useSplineT = this.trackId === 'custom_track';
    const curveLen = useSplineT ? Math.max(300, this.track.curve.getLength()) : 1500;

    for (const tr of this.highwayTraffic) {
      tr.vehicle.root.visible = true;
      if (tr.hitCooldown > 0) tr.hitCooldown -= dt;

      let s: { point: THREE.Vector3; tangent: THREE.Vector3; right: THREE.Vector3 };
      if (useSplineT) {
        tr.tProgress += ((tr.oncoming ? -tr.speedMs : tr.speedMs) * dt) / curveLen;
        if (this.track.isPointToPoint) {
          const dtP = tr.tProgress - this.playerTrackT;
          if (dtP < -0.08 || dtP > 0.36) {
            tr.tProgress = THREE.MathUtils.clamp(
              this.playerTrackT + 0.14 + Math.random() * 0.2,
              0.04,
              0.92,
            );
            tr.nearMissed = false;
            tr.hitCooldown = 0.6;
          }
        } else {
          tr.tProgress = ((tr.tProgress % 1) + 1) % 1;
        }
        const pt = this.track.curve.getPointAt(tr.tProgress);
        const tan = this.track.curve.getTangentAt(tr.tProgress).normalize();
        const r = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
        s = { point: pt, tangent: tan, right: r };
      } else {
        tr.zPos += (tr.oncoming ? -tr.speedMs : tr.speedMs) * dt;
        const dzFromPlayer = tr.zPos - this.playerPos.z;
        if (dzFromPlayer < -75 || dzFromPlayer > 420) {
          tr.zPos = THREE.MathUtils.clamp(
            this.playerPos.z + 185 + Math.random() * 210,
            70,
            this.track.finishZ - 35,
          );
          tr.nearMissed = false;
          tr.hitCooldown = 0.6;
        }
        s = this.sampleHighwayAtZ(tr.zPos);
      }

      const baseYaw = Math.atan2(s.tangent.x, s.tangent.z);
      const pitch = -Math.asin(THREE.MathUtils.clamp(s.tangent.y, -0.5, 0.5));

      tr.vehicle.root.position.copy(s.point).addScaledVector(s.right, tr.laneOffset);
      tr.vehicle.root.rotation.set(
        tr.oncoming ? -pitch : pitch,
        tr.oncoming ? baseYaw + Math.PI : baseYaw,
        0,
        'YXZ',
      );

      const spinDelta = (tr.speedMs / 0.38) * dt;
      for (const w of tr.vehicle.wheels) {
        w.rotation.x += spinDelta;
      }

      if (!checkInteraction) continue;

      const dx = this.playerPos.x - tr.vehicle.root.position.x;
      const dz = this.playerPos.z - tr.vehicle.root.position.z;
      const absLat = Math.abs(dx * s.right.x + dz * s.right.z);
      const absLong = Math.abs(dx * s.tangent.x + dz * s.tangent.z);

      const collideW = tr.vehicle.halfWidth + 0.96;
      const collideL = tr.vehicle.halfLength + 2.15;

      if (absLat < collideW && absLong < collideL && tr.hitCooldown <= 0) {
        tr.hitCooldown = 1.4;
        tr.nearMissed = true;
        const signLat = dx * s.right.x + dz * s.right.z >= 0 ? 1 : -1;
        this.playerPos.addScaledVector(s.right, signLat * (collideW - absLat + 0.35));
        this.playerSpeed *= 0.45;
        this.trafficCollisions += 1;
        this.nearMissChain = 0;
        this.nearMissMultiplier = 1.0;
        this.nearMissChainTimer = 0;
        this.cleanBonusScore = Math.max(0, this.cleanBonusScore - 150);
        soundEngine.playTone(92, 0.18, 'sawtooth', 0.12);
        this.showBanner('TRAFFIC COLLISION · Multiplier Reset', 1.8);
      } else if (
        !tr.nearMissed &&
        tr.hitCooldown <= 0 &&
        Math.abs(this.playerSpeed) > 22 &&
        absLong < tr.vehicle.halfLength + 2.5 &&
        absLat >= collideW &&
        absLat < collideW + 1.85
      ) {
        tr.nearMissed = true;
        this.nearMissCount += 1;
        this.nearMissChain += 1;
        this.nearMissChainTimer = 6.5;
        this.nearMissMultiplier = Math.min(5.0, 1 + Math.floor(this.nearMissChain / 2) * 0.5);
        const oncomingMult = tr.oncoming ? 1.5 : 1.0;
        const bonusPts = Math.round(160 * this.nearMissMultiplier * oncomingMult);
        this.nearMissBonusScore += bonusPts;
        soundEngine.playNearMissWhoosh(this.nearMissMultiplier);
        this.showBanner(
          `${tr.oncoming ? 'ONCOMING ' : ''}NEAR MISS x${this.nearMissMultiplier.toFixed(1)} · +${bonusPts}`,
          1.4,
        );
      }
    }
  }

  private spawnSmoke(x: number, z: number, heading: number): void {
    for (const p of this.smokePool) {
      if (!p.active) {
        p.active = true;
        p.life = 0;
        p.maxLife = 0.45 + Math.random() * 0.25;
        p.scale = 0.45;
        const backX = -Math.sin(heading) * 1.4 + (Math.random() - 0.5) * 0.9;
        const backZ = -Math.cos(heading) * 1.4 + (Math.random() - 0.5) * 0.9;
        p.pos.set(x + backX, 0.25, z + backZ);
        p.vel.set((Math.random() - 0.5) * 1.6, 1.2 + Math.random() * 0.8, (Math.random() - 0.5) * 1.6);
        break;
      }
    }
  }

  private updateSmoke(dt: number): void {
    let anyUpdated = false;
    for (let i = 0; i < this.smokePool.length; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      anyUpdated = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -10, 0);
        _dummy.scale.setScalar(0.001);
      } else {
        p.pos.addScaledVector(p.vel, dt);
        const norm = p.life / p.maxLife;
        const s = p.scale + norm * 1.45;
        _dummy.position.copy(p.pos);
        _dummy.scale.setScalar(s * (1 - norm * 0.4));
      }
      _dummy.updateMatrix();
      this.smokeInstanced.setMatrixAt(i, _dummy.matrix);
    }
    if (anyUpdated) {
      this.smokeInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  private updateRaceCamera(dt: number, isBoosting: boolean): void {
    const fwdX = Math.sin(this.playerHeading);
    const fwdZ = Math.cos(this.playerHeading);
    const rightX = Math.cos(this.playerHeading);
    const rightZ = -Math.sin(this.playerHeading);
    const slopeLeadY = -Math.sin(this.playerPitch) * 14;

    const suvEyeLift = this.carConfig.carModel === 'magnite_gt' ? 0.24 : 0;

    if (this.cameraPreset === 'hood') {
      _camDesiredPos.set(
        this.playerPos.x + fwdX * 0.48,
        this.playerPos.y + 1.24 + suvEyeLift,
        this.playerPos.z + fwdZ * 0.48,
      );
      _camDesiredLook.set(
        this.playerPos.x + fwdX * 22,
        this.playerPos.y + 1.05 + suvEyeLift + slopeLeadY,
        this.playerPos.z + fwdZ * 22,
      );
      this.camera.position.lerp(_camDesiredPos, 1 - Math.exp(-22 * dt));
      this.camera.lookAt(_camDesiredLook);
    } else if (this.cameraPreset === 'cockpit') {
      _camDesiredPos.set(
        this.playerPos.x + fwdX * 0.04,
        this.playerPos.y + 1.02 + suvEyeLift,
        this.playerPos.z + fwdZ * 0.04,
      );
      _camDesiredLook.set(
        this.playerPos.x + fwdX * 24,
        this.playerPos.y + 0.92 + suvEyeLift + slopeLeadY,
        this.playerPos.z + fwdZ * 24,
      );
      this.camera.position.lerp(_camDesiredPos, 1 - Math.exp(-26 * dt));
      this.camera.lookAt(_camDesiredLook);
    } else if (this.cameraPreset === 'cinematic') {
      _camDesiredPos.set(
        this.playerPos.x - fwdX * 5.6 + rightX * 2.2,
        this.playerPos.y + 1.85,
        this.playerPos.z - fwdZ * 5.6 + rightZ * 2.2,
      );
      _camDesiredLook.set(
        this.playerPos.x + fwdX * 7.5,
        this.playerPos.y + 0.9 + slopeLeadY * 0.5,
        this.playerPos.z + fwdZ * 7.5,
      );
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesiredPos.x, 8, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesiredPos.y, 8, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesiredPos.z, 8, dt);
      this.camera.lookAt(_camDesiredLook);
    } else {
      const dist = this.cameraPreset === 'far' ? 10.6 : 7.4;
      const height = this.cameraPreset === 'far' ? 4.3 : 2.95;
      _camDesiredPos.set(
        this.playerPos.x - fwdX * dist,
        this.playerPos.y + height,
        this.playerPos.z - fwdZ * dist,
      );
      _camDesiredLook.set(
        this.playerPos.x + fwdX * 9.5,
        this.playerPos.y + 1.1 + slopeLeadY * 0.5,
        this.playerPos.z + fwdZ * 9.5,
      );

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesiredPos.x, 9, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesiredPos.y, 9, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesiredPos.z, 9, dt);
      this.camera.lookAt(_camDesiredLook);
    }

    const speedNorm = THREE.MathUtils.clamp(Math.abs(this.playerSpeed) / 56, 0, 1);
    const targetFov = 56 + speedNorm * 14 + (isBoosting ? 9 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private computePlayerPosition(): number {
    if (this.raceMode === 'time_trial') return 1;
    if (this.track.isCityRivalMode) {
      let rank = 1;
      for (const rv of this.rivalSupercars) {
        if (rv.zPos > this.playerPos.z) {
          rank += 1;
        }
      }
      return rank;
    }
    if (this.track.isHighwayTraffic) return 1;
    const playerProgress = this.track.isPointToPoint
      ? this.playerTrackT
      : (this.lap - 1) + ((this.playerTrackT + 0.05) % 1);
    let rank = 1;
    for (const ai of this.aiRacers) {
      const aiProgress = this.track.isPointToPoint
        ? ai.t
        : (ai.lap - 1) + ((ai.t + 0.05) % 1);
      if (aiProgress > playerProgress) {
        rank += 1;
      }
    }
    return rank;
  }

  private emitTelemetry(): void {
    const speedKmh = Math.round(Math.abs(this.playerSpeed) * 3.6);
    const rpm =
      this.phase === 'countdown'
        ? 3800 + Math.round(Math.sin(performance.now() * 0.02) * 350)
        : this.engineRpm;
    const shiftLightState: TelemetryData['shiftLightState'] =
      this.currentGear === 0 || !this.ignitionOn
        ? 'none'
        : rpm >= REDLINE_RPM - 150 || this.revLimiterActive
          ? 'redline'
          : rpm >= OPTIMAL_SHIFT_RPM && this.currentGear < 6
            ? 'optimal'
            : 'none';

    const blips: MinimapBlip[] = [
      {
        id: 'player',
        ...this.track.normalizePoint(this.playerPos.x, this.playerPos.z),
        isPlayer: true,
        color: this.carConfig.bodyColor,
      },
    ];
    if (this.ghostCar.root.visible) {
      blips.push({
        id: 'ghost',
        ...this.track.normalizePoint(this.ghostPos.x, this.ghostPos.z),
        isPlayer: false,
        isGhost: true,
        color: '#38BDF8',
      });
    }
    if (this.raceMode === 'grand_prix' && this.track.isCityRivalMode) {
      for (const rv of this.rivalSupercars) {
        blips.push({
          id: rv.id,
          ...this.track.normalizePoint(rv.vehicle.root.position.x, rv.vehicle.root.position.z),
          isPlayer: false,
          color: rv.color,
        });
      }
    } else if (this.raceMode === 'grand_prix' && !this.track.isHighwayTraffic) {
      for (const ai of this.aiRacers) {
        blips.push({
          id: ai.id,
          ...this.track.normalizePoint(ai.car.root.position.x, ai.car.root.position.z),
          isPlayer: false,
          color: ai.color,
        });
      }
    }

    const inPitApron = this.isInPitLaneApron();
    const isNearPit = this.isNearPitZone();

    const pos = this.computePlayerPosition();
    const hasRivals = this.track.isCityRivalMode && this.raceMode === 'grand_prix';
    const totalCars =
      this.raceMode === 'time_trial'
        ? 1
        : hasRivals
          ? 4
          : this.track.isHighwayTraffic
            ? 1
            : 4;
    const posPts = totalCars > 1 ? (5 - pos) * 650 : 700;
    const liveScore = Math.round(
      posPts +
        this.driftScore +
        this.nearMissBonusScore +
        this.cleanBonusScore +
        this.pitSwapsCount * 320,
    );

    const sprintSpan = Math.max(100, this.track.finishZ - -34);
    const sprintProgressPct = this.track.isPointToPoint
      ? this.trackId === 'custom_track'
        ? Math.round(THREE.MathUtils.clamp((this.playerTrackT / Math.max(0.5, this.track.finishT)) * 100, 0, 100))
        : Math.round(THREE.MathUtils.clamp(((this.playerPos.z - -34) / sprintSpan) * 100, 0, 100))
      : Math.round(this.playerTrackT * 100);
    const distanceRemainingM = this.track.isPointToPoint
      ? this.trackId === 'custom_track'
        ? Math.max(0, Math.round((this.track.finishT - this.playerTrackT) * this.track.lengthMeters))
        : Math.max(0, Math.round(this.track.finishZ - this.playerPos.z))
      : 0;

    this.onTelemetry({
      phase: this.phase,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      speedKmh,
      rpm,
      gear: this.currentGear,
      transmission: this.transmissionMode,
      shiftLightState,
      revLimiterActive: this.revLimiterActive,
      redlineRpm: REDLINE_RPM,
      optimalShiftRpm: OPTIMAL_SHIFT_RPM,
      fuelPct: Math.round(this.fuelPct),
      tireGripPct: Math.round(this.tireGripPct),
      activeTireCompound: this.activeTireCompound,
      requestedPitTireCompound: this.requestedPitTireCompound,
      tireTempC: Math.round(this.tireTempC),
      corneringIntensityPct: this.corneringIntensityPct,
      surfaceContact: this.surfaceContact,
      tireWarning: this.tireGripPct <= 38,
      tireChangesCount: this.tireChangesCount,
      pitTireProgressPct: Math.round(this.pitTireProgressPct),
      pitTireCompleted: this.pitTireCompleted,
      nitroPct: Math.round(this.nitroPct),
      activePump: this.activePump,
      isNearPit,
      isInPitBay: this.phase === 'pitting' || inPitApron,
      pitBayNumber: this.activePitBay,
      pitProgressPct: Math.round(this.fuelPct),
      lap: this.lap,
      totalLaps: this.totalLaps,
      position: pos,
      totalCars,
      raceTimeMs: Math.round(this.raceTimeMs),
      currentLapMs: Math.round(this.currentLapMs),
      bestLapMs: this.bestLapMs,
      driftScore: Math.round(this.driftScore),
      cleanBonusScore: Math.round(this.cleanBonusScore),
      pitSwapsCount: this.pitSwapsCount,
      liveScore,
      isDrifting: Math.abs(this.driftAngle) > 0.15 && speedKmh > 35,
      isBoosting:
        this.ignitionOn &&
        (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualBoost) &&
        FUEL_PUMPS[this.activePump].nitroEnabled &&
        this.nitroPct > 1,
      cameraPreset: this.cameraPreset,
      minimapBlips: blips,
      pitPositionNorm: this.track.pitPositionNorm,
      trackOutlineNorm: this.track.trackOutlineNorm,
      fuelWarning: this.fuelPct < 24,
      statusBanner: this.statusBanner,
      ghostEnabled: this.ghostEnabled,
      ghostActive: Boolean(this.ghostEnabled && this.ghostReplay),
      ghostBestLapMs: this.ghostReplay?.bestLapMs ?? null,
      ghostDeltaMs: this.ghostDeltaMs,
      sprintProgressPct,
      distanceRemainingM,
      isHighwayMode: this.track.isHighwayTraffic,
      nearMissCount: this.nearMissCount,
      nearMissChain: this.nearMissChain,
      nearMissMultiplier: this.nearMissMultiplier,
      nearMissBonusScore: Math.round(this.nearMissBonusScore),
      trafficCollisions: this.trafficCollisions,
      engineTempC: Math.round(this.engineTempC),
      ignitionOn: this.ignitionOn,
      headlightsMode: this.headlightsMode,
      hazardsOn: this.hazardsOn,
      wipersOn: this.wipersOn,
      hornActive: this.hornActive,
      isPaused: this.isPaused,
      acOn: this.acOn,
      throttleActive: this.lastThrottleActive,
      brakeActive: this.lastBrakeActive,
      steerAngleRad: this.steerAngle,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.setHorn(false);
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.track.dispose();
    this.playerCar.dispose();
    this.ghostCar.dispose();
    this.aiRacers.forEach((ai) => ai.car.dispose());
    this.highwayTraffic.forEach((tr) => tr.vehicle.dispose());
    this.rivalSupercars.forEach((rv) => rv.vehicle.dispose());
    this.smokeInstanced.geometry.dispose();
    (this.smokeInstanced.material as THREE.Material).dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

function closestDistanceGuardZ(trackId: TrackId, z: number): boolean {
  return trackId !== 'custom_track' && z < -48;
}
