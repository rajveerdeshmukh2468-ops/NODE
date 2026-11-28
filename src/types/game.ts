export type AppScreen =
  | 'garage'
  | 'shop'
  | 'track_builder'
  | 'race'
  | 'leaderboard'
  | 'mechanics_log';

export type TrackId =
  | 'apex_gp'
  | 'canyon_loop'
  | 'straight_strip'
  | 'alpine_highway'
  | 'city_boulevard'
  | 'custom_track';
export type CarModelId =
  | 'gtr_spec'
  | 'apex_proto'
  | 'drift_v8'
  | 'police_supercar'
  | 'magnite_gt'
  | 'aventador'
  | 'f1_car';

export type TrackThemeId =
  | 'alpine_highway'
  | 'city_boulevard'
  | 'circuit_asphalt'
  | 'night_sprint'
  | 'sunset_canyon';

export type TrackSegmentType =
  | 'straight'
  | 'curve_left'
  | 'curve_right'
  | 'hairpin_left'
  | 'hairpin_right'
  | 'hill_climb'
  | 'descent'
  | 'chicane'
  | 'checkpoint_pit';

export interface TrackSegmentNode {
  id: string;
  type: TrackSegmentType;
  lengthM: number;
  turnDeg: number;
  elevationDeltaM: number;
  label?: string;
}

export interface CustomTrackConfig {
  id: string;
  name: string;
  theme: TrackThemeId;
  layout: 'circuit' | 'point_to_point';
  laps: number;
  roadHalfWidth: number;
  trafficEnabled: boolean;
  segments: TrackSegmentNode[];
  updatedAtMs: number;
}

export interface TrackThemeSpec {
  id: TrackThemeId;
  name: string;
  description: string;
  skyColor: number;
  fogColor: number;
  groundColor: number;
  accentHex: string;
  roadStyle: 'highway' | 'city' | 'asphalt' | 'straight';
  propStyle: 'alpine' | 'city' | 'trees' | 'rocks' | 'pylons';
}

export const TRACK_THEMES: Record<TrackThemeId, TrackThemeSpec> = {
  alpine_highway: {
    id: 'alpine_highway',
    name: 'Alpine Highway',
    description: 'Snow-capped mountain peaks, evergreen valleys & red-white guardrails',
    skyColor: 0x3b6ea5,
    fogColor: 0x7ea6c8,
    groundColor: 0x263f2a,
    accentHex: '#38BDF8',
    roadStyle: 'highway',
    propStyle: 'alpine',
  },
  city_boulevard: {
    id: 'city_boulevard',
    name: 'City Boulevard',
    description: 'Skyscraper-lined 4-lane urban avenue with street trees & signal gantries',
    skyColor: 0x3b6088,
    fogColor: 0x6282a4,
    groundColor: 0x222933,
    accentHex: '#38BDF8',
    roadStyle: 'city',
    propStyle: 'city',
  },
  circuit_asphalt: {
    id: 'circuit_asphalt',
    name: 'Circuit Asphalt',
    description: 'High-grip FIA tarmac, steel armco barriers & twilight circuit sky',
    skyColor: 0x162238,
    fogColor: 0x1a263b,
    groundColor: 0x1e2c22,
    accentHex: '#F59E0B',
    roadStyle: 'asphalt',
    propStyle: 'trees',
  },
  night_sprint: {
    id: 'night_sprint',
    name: 'Night Sprint',
    description: 'Floodlit midnight asphalt, light pylons & crisp visibility',
    skyColor: 0x0b1220,
    fogColor: 0x111a2e,
    groundColor: 0x171d27,
    accentHex: '#06B6D4',
    roadStyle: 'straight',
    propStyle: 'pylons',
  },
  sunset_canyon: {
    id: 'sunset_canyon',
    name: 'Sunset Canyon',
    description: 'Warm desert dusk, red sandstone outcrops & canyon floor',
    skyColor: 0x2b1d1c,
    fogColor: 0x362420,
    groundColor: 0x4d3426,
    accentHex: '#EF4444',
    roadStyle: 'asphalt',
    propStyle: 'rocks',
  },
};

export interface SegmentCatalogSpec {
  type: TrackSegmentType;
  label: string;
  shortLabel: string;
  defaultLengthM: number;
  defaultTurnDeg: number;
  defaultElevationM: number;
  accentHex: string;
  description: string;
}

export const SEGMENT_CATALOG: Record<TrackSegmentType, SegmentCatalogSpec> = {
  straight: {
    type: 'straight',
    label: 'Straightaway',
    shortLabel: 'Straight',
    defaultLengthM: 160,
    defaultTurnDeg: 0,
    defaultElevationM: 0,
    accentHex: '#38BDF8',
    description: 'High-speed flat straight section',
  },
  curve_left: {
    type: 'curve_left',
    label: 'Sweeping Left',
    shortLabel: 'Left Sweep',
    defaultLengthM: 130,
    defaultTurnDeg: 65,
    defaultElevationM: 0,
    accentHex: '#F59E0B',
    description: 'Fast flowing left-hand corner',
  },
  curve_right: {
    type: 'curve_right',
    label: 'Sweeping Right',
    shortLabel: 'Right Sweep',
    defaultLengthM: 130,
    defaultTurnDeg: 65,
    defaultElevationM: 0,
    accentHex: '#F59E0B',
    description: 'Fast flowing right-hand corner',
  },
  hairpin_left: {
    type: 'hairpin_left',
    label: 'Left Hairpin',
    shortLabel: 'L Hairpin',
    defaultLengthM: 115,
    defaultTurnDeg: 155,
    defaultElevationM: 0,
    accentHex: '#EF4444',
    description: 'Heavy-braking tight left U-turn',
  },
  hairpin_right: {
    type: 'hairpin_right',
    label: 'Right Hairpin',
    shortLabel: 'R Hairpin',
    defaultLengthM: 115,
    defaultTurnDeg: 155,
    defaultElevationM: 0,
    accentHex: '#EF4444',
    description: 'Heavy-braking tight right U-turn',
  },
  hill_climb: {
    type: 'hill_climb',
    label: 'Hill Climb',
    shortLabel: 'Climb',
    defaultLengthM: 180,
    defaultTurnDeg: 15,
    defaultElevationM: 14,
    accentHex: '#10B981',
    description: 'Uphill grade with gentle crest',
  },
  descent: {
    type: 'descent',
    label: 'Mountain Descent',
    shortLabel: 'Descent',
    defaultLengthM: 180,
    defaultTurnDeg: -15,
    defaultElevationM: -14,
    accentHex: '#06B6D4',
    description: 'Fast downhill valley drop',
  },
  chicane: {
    type: 'chicane',
    label: 'S-Chicane',
    shortLabel: 'Chicane',
    defaultLengthM: 140,
    defaultTurnDeg: 0,
    defaultElevationM: 0,
    accentHex: '#A855F7',
    description: 'Technical left-right-left transition',
  },
  checkpoint_pit: {
    type: 'checkpoint_pit',
    label: 'Checkpoint Gate',
    shortLabel: 'Checkpoint',
    defaultLengthM: 110,
    defaultTurnDeg: 0,
    defaultElevationM: 0,
    accentHex: '#E2E8F0',
    description: 'Flat sector timing & service gate',
  },
};

export const CUSTOM_TRACK_PRESETS: CustomTrackConfig[] = [
  {
    id: 'preset_switchbacks',
    name: 'Technical Switchbacks',
    theme: 'circuit_asphalt',
    layout: 'circuit',
    laps: 3,
    roadHalfWidth: 9.8,
    trafficEnabled: false,
    updatedAtMs: 1700000000001,
    segments: [
      { id: 'sw_1', type: 'straight', lengthM: 140, turnDeg: 0, elevationDeltaM: 0, label: 'Main Run' },
      { id: 'sw_2', type: 'curve_right', lengthM: 120, turnDeg: 85, elevationDeltaM: 0, label: 'Turn 1' },
      { id: 'sw_3', type: 'chicane', lengthM: 145, turnDeg: 0, elevationDeltaM: 0, label: 'Esses' },
      { id: 'sw_4', type: 'hairpin_right', lengthM: 125, turnDeg: 145, elevationDeltaM: 0, label: 'East Hairpin' },
      { id: 'sw_5', type: 'straight', lengthM: 150, turnDeg: 0, elevationDeltaM: 0, label: 'Back Straight' },
      { id: 'sw_6', type: 'curve_right', lengthM: 130, turnDeg: 95, elevationDeltaM: 0, label: 'Final Sweep' },
    ],
  },
  {
    id: 'preset_highspeed_straight',
    name: 'High-Speed Straight',
    theme: 'night_sprint',
    layout: 'point_to_point',
    laps: 1,
    roadHalfWidth: 12.5,
    trafficEnabled: false,
    updatedAtMs: 1700000000002,
    segments: [
      { id: 'hs_1', type: 'straight', lengthM: 220, turnDeg: 0, elevationDeltaM: 0, label: 'Launch Runway' },
      { id: 'hs_2', type: 'checkpoint_pit', lengthM: 140, turnDeg: 0, elevationDeltaM: 0, label: 'Speed Trap Gate' },
      { id: 'hs_3', type: 'curve_left', lengthM: 150, turnDeg: 22, elevationDeltaM: 0, label: 'Kink Left' },
      { id: 'hs_4', type: 'curve_right', lengthM: 150, turnDeg: 22, elevationDeltaM: 0, label: 'Kink Right' },
      { id: 'hs_5', type: 'straight', lengthM: 260, turnDeg: 0, elevationDeltaM: 0, label: 'Top-End Sprint' },
    ],
  },
  {
    id: 'preset_mountain_climb',
    name: 'Mountain Climb',
    theme: 'alpine_highway',
    layout: 'point_to_point',
    laps: 1,
    roadHalfWidth: 13.5,
    trafficEnabled: true,
    updatedAtMs: 1700000000003,
    segments: [
      { id: 'mc_1', type: 'hill_climb', lengthM: 200, turnDeg: 30, elevationDeltaM: 14, label: 'Timberline Ascent' },
      { id: 'mc_2', type: 'curve_right', lengthM: 150, turnDeg: 75, elevationDeltaM: 6, label: 'Granite Bend' },
      { id: 'mc_3', type: 'descent', lengthM: 180, turnDeg: -20, elevationDeltaM: -12, label: 'Pine Dip' },
      { id: 'mc_4', type: 'hill_climb', lengthM: 220, turnDeg: -45, elevationDeltaM: 18, label: 'Summit Grade' },
      { id: 'mc_5', type: 'chicane', lengthM: 150, turnDeg: 0, elevationDeltaM: 4, label: 'Ridge Pass' },
      { id: 'mc_6', type: 'straight', lengthM: 180, turnDeg: 0, elevationDeltaM: 0, label: 'Summit Finish' },
    ],
  },
];

export interface TrackDefinition {
  id: TrackId;
  name: string;
  subtitle: string;
  lengthLabel: string;
  isPointToPoint?: boolean;
  isHighwayTraffic?: boolean;
  isCityRivalMode?: boolean;
  defaultLaps: number;
  skyColor: number;
  fogColor: number;
  groundColor: number;
  accentHex: string;
}

export const TRACKS: Record<TrackId, TrackDefinition> = {
  straight_strip: {
    id: 'straight_strip',
    name: 'Hyperline Straightway',
    subtitle: 'Featured Straight Sprint · 860m runway with 3-bay mid-run petrol station',
    lengthLabel: '0.86 km · Straight Sprint',
    isPointToPoint: true,
    defaultLaps: 1,
    skyColor: 0x111827,
    fogColor: 0x172033,
    groundColor: 0x1c212b,
    accentHex: '#06B6D4',
  },
  alpine_highway: {
    id: 'alpine_highway',
    name: 'Alpine Highway Rush',
    subtitle: '4-lane undulating mountain highway with live AI traffic, near-miss multipliers & snow peaks',
    lengthLabel: '1.60 km · Mountain Traffic',
    isPointToPoint: true,
    isHighwayTraffic: true,
    defaultLaps: 1,
    skyColor: 0x3b6ea5,
    fogColor: 0x7ea6c8,
    groundColor: 0x263f2a,
    accentHex: '#38BDF8',
  },
  city_boulevard: {
    id: 'city_boulevard',
    name: 'Metro Boulevard Rival Run',
    subtitle: 'High-speed 4-lane city highway with skyscrapers, live traffic & exotic supercar rivals',
    lengthLabel: '1.52 km · City Rival Rush',
    isPointToPoint: true,
    isHighwayTraffic: true,
    isCityRivalMode: true,
    defaultLaps: 1,
    skyColor: 0x3b6088,
    fogColor: 0x6282a4,
    groundColor: 0x222933,
    accentHex: '#38BDF8',
  },
  apex_gp: {
    id: 'apex_gp',
    name: 'Apex International GP',
    subtitle: 'High-speed European circuit with technical chicanes & 3-bay pit station',
    lengthLabel: '1.12 km · 3 Laps',
    defaultLaps: 3,
    skyColor: 0x162238,
    fogColor: 0x1a263b,
    groundColor: 0x1e2c22,
    accentHex: '#F59E0B',
  },
  canyon_loop: {
    id: 'canyon_loop',
    name: 'Redrock Canyon Circuit',
    subtitle: 'Sweeping desert bends, elevation hairpins & canyon pit fuel depot',
    lengthLabel: '1.28 km · 3 Laps',
    defaultLaps: 3,
    skyColor: 0x2b1d1c,
    fogColor: 0x362420,
    groundColor: 0x4d3426,
    accentHex: '#EF4444',
  },
  custom_track: {
    id: 'custom_track',
    name: 'Custom Track',
    subtitle: 'Player-designed circuit or mountain sprint built in Track Studio',
    lengthLabel: 'Custom Layout',
    isPointToPoint: false,
    defaultLaps: 3,
    skyColor: 0x162238,
    fogColor: 0x1a263b,
    groundColor: 0x1e2c22,
    accentHex: '#A855F7',
  },
};

export interface CarModelSpec {
  id: CarModelId;
  label: string;
  classLabel: string;
  description: string;
  speedBonus: number;
  accelBonus: number;
  gripBonus: number;
  driftFactor: number;
}

export const CAR_MODELS: Record<CarModelId, CarModelSpec> = {
  gtr_spec: {
    id: 'gtr_spec',
    label: 'GT-R Spec Coupe',
    classLabel: 'GT3 Endurance',
    description: 'Balanced widebody grand tourer with crisp turn-in and stable high-speed aero.',
    speedBonus: 1.0,
    accelBonus: 1.0,
    gripBonus: 1.0,
    driftFactor: 1.0,
  },
  apex_proto: {
    id: 'apex_proto',
    label: 'Apex Le Mans Proto',
    classLabel: 'LMP Track',
    description: 'Low-slung carbon prototype with dorsal fin, extreme cornering grip, and top-end speed.',
    speedBonus: 1.06,
    accelBonus: 1.04,
    gripBonus: 1.12,
    driftFactor: 0.85,
  },
  drift_v8: {
    id: 'drift_v8',
    label: 'V8 Drift Interceptor',
    classLabel: 'Street Muscle',
    description: 'Supercharged V8 coupe built for explosive exit torque and controllable power slides.',
    speedBonus: 0.98,
    accelBonus: 1.12,
    gripBonus: 0.92,
    driftFactor: 1.25,
  },
  police_supercar: {
    id: 'police_supercar',
    label: 'Matte Black Police Supercar',
    classLabel: 'Pursuit Unit',
    description: 'Matte black widebody interceptor with louvered V10 deck, dual center exhausts, "POLICE" rear plate & red/blue lightbar.',
    speedBonus: 1.07,
    accelBonus: 1.09,
    gripBonus: 1.08,
    driftFactor: 1.02,
  },
  magnite_gt: {
    id: 'magnite_gt',
    label: 'Crimson Magnite GT',
    classLabel: 'Urban Crossover GT',
    description: 'Tall-riding 5-door crimson crossover SUV with floating roof, octagonal C-bracket grille & long-travel suspension.',
    speedBonus: 0.99,
    accelBonus: 1.03,
    gripBonus: 1.06,
    driftFactor: 0.95,
  },
  aventador: {
    id: 'aventador',
    label: 'Lamborghini Aventador',
    classLabel: 'V12 Hyper-Wedge',
    description: '6.5L V12 AWD flagship supercar with razor wedge nose, Y-pattern LED DRLs, side intakes & center exhaust.',
    speedBonus: 1.1,
    accelBonus: 1.11,
    gripBonus: 1.09,
    driftFactor: 0.96,
  },
  f1_car: {
    id: 'f1_car',
    label: 'Apex F1-26',
    classLabel: 'Formula 1 Open-Wheel',
    description: 'Carbon-monocoque Formula 1 single-seater with Halo cockpit, multi-element wings, ground-effect sidepods & extreme downforce.',
    speedBonus: 1.09,
    accelBonus: 1.15,
    gripBonus: 1.22,
    driftFactor: 0.78,
  },
};

export type PaintFinish = 'gloss' | 'metallic' | 'matte';
export type LiveryStyle = 'clean' | 'twin_stripe' | 'side_number' | 'carbon_hood';
export type AeroKit = 'street' | 'gt_wing' | 'time_attack';
export type RimStyle = 'five_spoke' | 'mesh_forged' | 'turbofan';
export type RimFinish = 'silver' | 'anthracite' | 'gold';
export type TuningSpec = 'balanced' | 'drift' | 'track';
export type TireCompound = 'hard' | 'medium' | 'soft';
export type TrackSurfaceType = 'asphalt' | 'curb' | 'offtrack' | 'pit_apron';

export interface TireCompoundSpec {
  id: TireCompound;
  hotkey: 4 | 5 | 6;
  name: string;
  shortLabel: string;
  tagline: string;
  accentHex: string;
  sidewallColor: number;
  gripMultiplier: number;
  accelTractionMultiplier: number;
  brakeMultiplier: number;
  wearRateMultiplier: number;
  cliffThresholdPct: number;
}

export const TIRE_COMPOUNDS: Record<TireCompound, TireCompoundSpec> = {
  hard: {
    id: 'hard',
    hotkey: 4,
    name: 'Hard Endurance',
    shortLabel: 'HARD',
    tagline: 'Lowest wear · Curb & gravel resistant · Full-distance endurance',
    accentHex: '#E2E8F0',
    sidewallColor: 0xf1f5f9,
    gripMultiplier: 0.94,
    accelTractionMultiplier: 0.96,
    brakeMultiplier: 0.95,
    wearRateMultiplier: 0.56,
    cliffThresholdPct: 22,
  },
  medium: {
    id: 'medium',
    hotkey: 5,
    name: 'Medium Race',
    shortLabel: 'MED',
    tagline: 'Balanced cornering grip & predictable stint wear',
    accentHex: '#F59E0B',
    sidewallColor: 0xf59e0b,
    gripMultiplier: 1.03,
    accelTractionMultiplier: 1.02,
    brakeMultiplier: 1.03,
    wearRateMultiplier: 1.0,
    cliffThresholdPct: 30,
  },
  soft: {
    id: 'soft',
    hotkey: 6,
    name: 'Soft Slick',
    shortLabel: 'SOFT',
    tagline: '+14% Peak cornering grip · Fast warm-up · High tread wear',
    accentHex: '#EF4444',
    sidewallColor: 0xef4444,
    gripMultiplier: 1.14,
    accelTractionMultiplier: 1.08,
    brakeMultiplier: 1.12,
    wearRateMultiplier: 1.65,
    cliffThresholdPct: 38,
  },
};

export type FuelPumpType = 'octane95' | 'octane102' | 'e85_nitro';

export interface FuelPumpSpec {
  id: FuelPumpType;
  bayNumber: 1 | 2 | 3;
  name: string;
  shortLabel: string;
  tagline: string;
  accentHex: string;
  speedMultiplier: number;
  accelMultiplier: number;
  burnRateMultiplier: number;
  nitroEnabled: boolean;
  refuelRatePerSec: number;
  pumpColor: number;
}

export const FUEL_PUMPS: Record<FuelPumpType, FuelPumpSpec> = {
  octane95: {
    id: 'octane95',
    bayNumber: 1,
    name: '95 Octane Endurance',
    shortLabel: '95 OCT',
    tagline: 'Lowest fuel burn · Consistent lap pace · Rapid 1.8s pit fill',
    accentHex: '#10B981',
    speedMultiplier: 1.0,
    accelMultiplier: 1.0,
    burnRateMultiplier: 0.72,
    nitroEnabled: false,
    refuelRatePerSec: 55,
    pumpColor: 0x10b981,
  },
  octane102: {
    id: 'octane102',
    bayNumber: 2,
    name: '102 Race Unleaded',
    shortLabel: '102 RACE',
    tagline: '+14% Top Speed · +16% Acceleration · High-temp fuel burn',
    accentHex: '#F59E0B',
    speedMultiplier: 1.14,
    accelMultiplier: 1.16,
    burnRateMultiplier: 1.18,
    nitroEnabled: true,
    refuelRatePerSec: 44,
    pumpColor: 0xf59e0b,
  },
  e85_nitro: {
    id: 'e85_nitro',
    bayNumber: 3,
    name: 'E85 Bio-Nitro Hybrid',
    shortLabel: 'E85 NITRO',
    tagline: '+26% Launch Torque · Full Nitro Boost · Aggressive fuel burn',
    accentHex: '#06B6D4',
    speedMultiplier: 1.19,
    accelMultiplier: 1.26,
    burnRateMultiplier: 1.48,
    nitroEnabled: true,
    refuelRatePerSec: 38,
    pumpColor: 0x06b6d4,
  },
};

export interface PaintSwatch {
  id: string;
  name: string;
  hex: string;
}

export const PAINT_SWATCHES: PaintSwatch[] = [
  { id: 'rosso', name: 'Rosso Corsa', hex: '#D92626' },
  { id: 'crimson', name: 'Crimson Metallic', hex: '#B91C1C' },
  { id: 'cobalt', name: 'Cobalt GT', hex: '#1D63ED' },
  { id: 'amber', name: 'Solar Amber', hex: '#E68A00' },
  { id: 'emerald', name: 'Racing Green', hex: '#0F7652' },
  { id: 'alpine', name: 'Alpine White', hex: '#E8ECF2' },
  { id: 'obsidian', name: 'Obsidian Matte', hex: '#1E232B' },
];

export type TransmissionMode = 'auto' | 'manual';

export interface GearRatioSpec {
  gear: number;
  label: string;
  redlineSpeedMs: number;
  torqueMult: number;
}

export const REDLINE_RPM = 8400;
export const OPTIMAL_SHIFT_RPM = 7450;
export const IDLE_RPM = 1250;

export const GEAR_SPECS: Record<number, GearRatioSpec> = {
  0: { gear: 0, label: 'R', redlineSpeedMs: 15.0, torqueMult: 1.15 },
  1: { gear: 1, label: '1', redlineSpeedMs: 17.5, torqueMult: 1.62 },
  2: { gear: 2, label: '2', redlineSpeedMs: 28.0, torqueMult: 1.32 },
  3: { gear: 3, label: '3', redlineSpeedMs: 39.5, torqueMult: 1.12 },
  4: { gear: 4, label: '4', redlineSpeedMs: 52.0, torqueMult: 0.96 },
  5: { gear: 5, label: '5', redlineSpeedMs: 65.5, torqueMult: 0.84 },
  6: { gear: 6, label: '6', redlineSpeedMs: 80.0, torqueMult: 0.74 },
};

export interface CarConfig {
  carModel: CarModelId;
  bodyColor: string;
  paintFinish: PaintFinish;
  livery: LiveryStyle;
  aeroKit: AeroKit;
  rimStyle: RimStyle;
  rimFinish: RimFinish;
  tuning: TuningSpec;
  tireCompound: TireCompound;
  startingPump: FuelPumpType;
  transmission: TransmissionMode;
  carNumber: string;
}

export const DEFAULT_CAR_CONFIG: CarConfig = {
  carModel: 'gtr_spec',
  bodyColor: '#D92626',
  paintFinish: 'metallic',
  livery: 'twin_stripe',
  aeroKit: 'gt_wing',
  rimStyle: 'five_spoke',
  rimFinish: 'anthracite',
  tuning: 'track',
  tireCompound: 'medium',
  startingPump: 'octane102',
  transmission: 'auto',
  carNumber: '07',
};

export type RaceMode = 'grand_prix' | 'time_trial';
export type CameraPreset = 'chase' | 'hood' | 'cockpit' | 'cinematic' | 'far';
export type HeadlightMode = 'off' | 'low' | 'high';
export type RacePhase = 'idle' | 'countdown' | 'racing' | 'pitting' | 'finished';

export interface MinimapBlip {
  id: string;
  x: number;
  z: number;
  isPlayer: boolean;
  isGhost?: boolean;
  color: string;
}

export interface GhostFrame {
  t: number; // elapsed lap time in ms
  x: number;
  z: number;
  ry: number; // heading yaw in radians
  st: number; // front wheel steer angle
}

export interface GhostReplay {
  id: string; // `${trackId}_${carModel}_${uid}`
  uid: string;
  trackId: TrackId;
  carModel: CarModelId;
  bestLapMs: number;
  aeroKit: AeroKit;
  bodyColor: string;
  frames: GhostFrame[];
  updatedAtMs: number;
}

export interface TelemetryData {
  phase: RacePhase;
  countdownValue: number;
  speedKmh: number;
  rpm: number;
  gear: number;
  transmission: TransmissionMode;
  shiftLightState: 'none' | 'optimal' | 'redline';
  revLimiterActive: boolean;
  redlineRpm: number;
  optimalShiftRpm: number;
  fuelPct: number;
  tireGripPct: number;
  activeTireCompound: TireCompound;
  requestedPitTireCompound: TireCompound;
  tireTempC: number;
  corneringIntensityPct: number;
  surfaceContact: TrackSurfaceType;
  tireWarning: boolean;
  tireChangesCount: number;
  pitTireProgressPct: number;
  pitTireCompleted: boolean;
  nitroPct: number;
  activePump: FuelPumpType;
  isNearPit: boolean;
  isInPitBay: boolean;
  pitBayNumber: 1 | 2 | 3 | null;
  pitProgressPct: number;
  lap: number;
  totalLaps: number;
  position: number;
  totalCars: number;
  raceTimeMs: number;
  currentLapMs: number;
  bestLapMs: number | null;
  driftScore: number;
  cleanBonusScore: number;
  pitSwapsCount: number;
  liveScore: number;
  isDrifting: boolean;
  isBoosting: boolean;
  cameraPreset: CameraPreset;
  minimapBlips: MinimapBlip[];
  pitPositionNorm: { x: number; z: number };
  trackOutlineNorm: Array<{ x: number; z: number }>;
  fuelWarning: boolean;
  statusBanner: string | null;
  ghostEnabled: boolean;
  ghostActive: boolean;
  ghostBestLapMs: number | null;
  ghostDeltaMs: number | null;
  sprintProgressPct: number;
  distanceRemainingM: number;
  isHighwayMode: boolean;
  nearMissCount: number;
  nearMissChain: number;
  nearMissMultiplier: number;
  nearMissBonusScore: number;
  trafficCollisions: number;
  engineTempC: number;
  ignitionOn: boolean;
  headlightsMode: HeadlightMode;
  hazardsOn: boolean;
  wipersOn: boolean;
  hornActive: boolean;
  isPaused: boolean;
  acOn: boolean;
  throttleActive: boolean;
  brakeActive: boolean;
  steerAngleRad: number;
}

export interface ScoreBreakdown {
  positionPoints: number;
  lapPaceBonus: number;
  driftPoints: number;
  nearMissBonus: number;
  cleanDrivingBonus: number;
  pitStrategyBonus: number;
  totalScore: number;
}

export type LeaderboardMetric = 'totalTimeMs' | 'bestLapMs';

export interface LeaderboardEntry {
  id: string; // `${trackId}_${carModel}_${uid}`
  uid: string;
  displayName: string;
  trackId: TrackId;
  carModel: CarModelId;
  bestLapMs: number;
  totalTimeMs: number;
  bestScore: number;
  racesCompleted: number;
  primaryPump: FuelPumpType;
  pumpSwaps: number;
  bodyColor: string;
  isPublic: boolean;
  updatedAtMs: number;
  isLocalOnly?: boolean;
}

export type PitStopReason = 'clean' | 'overspeed' | 'early_exit' | 'wall_contact';

export interface PitStopEvent {
  bay: 1 | 2 | 3;
  fromPump: FuelPumpType;
  toPump: FuelPumpType;
  entryKmh: number;
  exitKmh: number;
  success: boolean;
  durationMs: number;
  reason: PitStopReason;
}

export interface MechanicLogEntry {
  id: string;
  uid: string;
  displayName: string;
  trackId: TrackId;
  carModel: CarModelId;
  primaryPump: FuelPumpType;
  pitAttempts: number;
  successfulSwaps: number;
  swapSuccessRatePct: number;
  avgEntrySpeedKmh: number;
  avgExitSpeedKmh: number;
  avgPitDurationMs: number;
  pitEvents: PitStopEvent[];
  createdAtMs: number;
  isLocalOnly?: boolean;
}

export type UpgradeCategory = 'engine' | 'gearbox' | 'brakes' | 'nitro';

export type CarUpgradeLevels = Record<UpgradeCategory, number>;

export const MAX_UPGRADE_LEVEL = 5;
export const STARTING_CREDITS = 1500;

export function createDefaultCarUpgrades(): CarUpgradeLevels {
  return {
    engine: 0,
    gearbox: 0,
    brakes: 0,
    nitro: 0,
  };
}

export function createAllDefaultUpgrades(): Record<CarModelId, CarUpgradeLevels> {
  return {
    gtr_spec: createDefaultCarUpgrades(),
    apex_proto: createDefaultCarUpgrades(),
    drift_v8: createDefaultCarUpgrades(),
    police_supercar: createDefaultCarUpgrades(),
    magnite_gt: createDefaultCarUpgrades(),
    aventador: createDefaultCarUpgrades(),
    f1_car: createDefaultCarUpgrades(),
  };
}

export interface UpgradeCatalogSpec {
  id: UpgradeCategory;
  name: string;
  subtitle: string;
  accentHex: string;
  costs: readonly [number, number, number, number, number];
  statUnitLabel: string;
  perLevelStatGain: string;
  effectsSummary: (level: number) => string;
}

export const UPGRADE_CATALOG: Record<UpgradeCategory, UpgradeCatalogSpec> = {
  engine: {
    id: 'engine',
    name: 'Engine & Top Speed',
    subtitle: 'Forged internals, high-flow intake & ECU remap for higher peak velocity and pull.',
    accentHex: '#F59E0B',
    costs: [500, 1000, 1800, 2900, 4400],
    statUnitLabel: 'Power & Vmax',
    perLevelStatGain: '+18 HP · +7 km/h',
    effectsSummary: (lvl) => `+${lvl * 18} HP · +${lvl * 3.5}% Top Speed`,
  },
  gearbox: {
    id: 'gearbox',
    name: 'Gearbox & Ratios',
    subtitle: 'Dog-ring sequential gearset cutting shift latency and sharpening torque transfer.',
    accentHex: '#06B6D4',
    costs: [450, 950, 1650, 2600, 3900],
    statUnitLabel: 'Shift Speed',
    perLevelStatGain: '-12% Shift Delay · +3% Torque',
    effectsSummary: (lvl) => `-${lvl * 12}% Shift Delay · +${lvl * 3}% Accel`,
  },
  brakes: {
    id: 'brakes',
    name: 'Brakes & Handling',
    subtitle: 'Carbon-ceramic rotors and coilover dampers for late braking, apex grip, and lower tire wear.',
    accentHex: '#10B981',
    costs: [450, 900, 1600, 2550, 3850],
    statUnitLabel: 'Stop & Grip',
    perLevelStatGain: '+6% Brake · +3.5% Corner Grip',
    effectsSummary: (lvl) => `+${lvl * 6}% Brake · +${(lvl * 3.5).toFixed(1)}% Grip`,
  },
  nitro: {
    id: 'nitro',
    name: 'Nitro & Boost',
    subtitle: 'Twin-stage pressurized bottles extending boost duration, thrust, and tank regeneration.',
    accentHex: '#38BDF8',
    costs: [500, 1000, 1750, 2800, 4200],
    statUnitLabel: 'Boost Output',
    perLevelStatGain: '+16% Boost Duration · +4% Thrust',
    effectsSummary: (lvl) => `+${lvl * 16}% Duration · +${lvl * 4}% Thrust`,
  },
};

export interface PlayerProfile {
  uid: string;
  credits: number;
  totalEarned: number;
  carUpgrades: Record<CarModelId, CarUpgradeLevels>;
  updatedAtMs: number;
}

export interface PrizeBreakdown {
  placementPrize: number;
  cleanBonusPrize: number;
  paceBonusPrize: number;
  mechanicsBonusPrize: number;
  totalCashEarned: number;
}
