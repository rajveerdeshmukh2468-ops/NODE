import type { FuelPumpType, TrackId } from '../types/game.ts';

export interface Vec3Point {
  x: number;
  y: number;
  z: number;
}

export interface NamedTrackNode {
  id:
    | 'start_line_node'
    | 'finish_line_node'
    | 'pit_entry_node'
    | 'pit_bay_node'
    | 'pit_exit_node';
  label: string;
  position: Vec3Point;
  headingRad?: number;
  widthM?: number;
  speedLimitKmh?: number;
  bayNumber?: 1 | 2 | 3;
  pumpType?: FuelPumpType;
}

export interface TrackWaypointNode {
  index: number;
  id: string;
  label: string;
  position: Vec3Point;
}

export interface TrackNodeBlueprint {
  trackId: TrackId;
  name: string;
  isPointToPoint: boolean;
  isHighwayTraffic?: boolean;
  roadHalfWidth: number;
  curbWidth: number;
  startZ: number;
  finishZ: number;
  pitCenterZ: number;
  pitElevationY?: number;
  pitLaneX: number;
  pitWallX: number;
  lengthMeters: number;
  start_line_node: NamedTrackNode;
  finish_line_node: NamedTrackNode;
  pit_entry_node: NamedTrackNode;
  pit_bay_node: NamedTrackNode[];
  pit_exit_node: NamedTrackNode;
  waypoints: TrackWaypointNode[];
}

function buildPitBays(pitLaneX: number, pitCenterZ: number, pitY = 0): NamedTrackNode[] {
  const configs: Array<{
    bayNumber: 1 | 2 | 3;
    pumpType: FuelPumpType;
    label: string;
    zOffset: number;
  }> = [
    { bayNumber: 1, pumpType: 'octane95', label: 'Bay 01 · 95 Octane', zOffset: -18 },
    { bayNumber: 2, pumpType: 'octane102', label: 'Bay 02 · 102 Race', zOffset: 0 },
    { bayNumber: 3, pumpType: 'e85_nitro', label: 'Bay 03 · E85 Nitro', zOffset: 18 },
  ];

  return configs.map((c) => ({
    id: 'pit_bay_node',
    label: c.label,
    bayNumber: c.bayNumber,
    pumpType: c.pumpType,
    position: {
      x: pitLaneX + 0.8,
      y: pitY,
      z: pitCenterZ + c.zOffset,
    },
  }));
}

export const TRACK_NODE_BLUEPRINTS: Record<TrackId, TrackNodeBlueprint> = {
  straight_strip: {
    trackId: 'straight_strip',
    name: 'Hyperline Straightway',
    isPointToPoint: true,
    roadHalfWidth: 11.0,
    curbWidth: 1.45,
    startZ: -24,
    finishZ: 820,
    pitCenterZ: 340,
    pitLaneX: -21.2,
    pitWallX: -12.3,
    lengthMeters: 860,
    start_line_node: {
      id: 'start_line_node',
      label: 'Hyperline Start Gantry',
      position: { x: 0, y: 0, z: -24 },
      headingRad: 0,
      widthM: 22.0,
    },
    finish_line_node: {
      id: 'finish_line_node',
      label: 'Hyperline Finish Line',
      position: { x: 0, y: 0, z: 820 },
      headingRad: 0,
      widthM: 22.0,
    },
    pit_entry_node: {
      id: 'pit_entry_node',
      label: 'Mid-Run Pit Entry',
      position: { x: -15.3, y: 0, z: 290 },
      speedLimitKmh: 125,
    },
    pit_bay_node: buildPitBays(-21.2, 340),
    pit_exit_node: {
      id: 'pit_exit_node',
      label: 'Mid-Run Pit Exit',
      position: { x: -15.3, y: 0, z: 390 },
    },
    waypoints: [
      { index: 0, id: 'wp_00', label: 'Launch Runway Approach', position: { x: 0, y: 0, z: -55 } },
      { index: 1, id: 'wp_01', label: 'Quarter Mile Marker', position: { x: 0, y: 0, z: 120 } },
      { index: 2, id: 'wp_02', label: 'Mid-Run Pit Complex', position: { x: 0, y: 0, z: 340 } },
      { index: 3, id: 'wp_03', label: 'High-Speed Trap Zone', position: { x: 0, y: 0, z: 560 } },
      { index: 4, id: 'wp_04', label: 'Final Sprint Gate', position: { x: 0, y: 0, z: 760 } },
      { index: 5, id: 'wp_05', label: 'Deceleration Runoff', position: { x: 0, y: 0, z: 880 } },
    ],
  },

  alpine_highway: {
    trackId: 'alpine_highway',
    name: 'Alpine Highway Rush',
    isPointToPoint: true,
    isHighwayTraffic: true,
    roadHalfWidth: 14.2,
    curbWidth: 1.45,
    startZ: -24,
    finishZ: 1520,
    pitCenterZ: 740,
    pitElevationY: 6,
    pitLaneX: -24.4,
    pitWallX: -15.5,
    lengthMeters: 1600,
    start_line_node: {
      id: 'start_line_node',
      label: 'Alpine Tollgate Start',
      position: { x: 0, y: 0, z: -24 },
      headingRad: 0,
      widthM: 28.4,
    },
    finish_line_node: {
      id: 'finish_line_node',
      label: 'Summit Pass Finish',
      position: { x: 0, y: 12, z: 1520 },
      headingRad: 0,
      widthM: 28.4,
    },
    pit_entry_node: {
      id: 'pit_entry_node',
      label: 'Mountain Rest & Fuel Entry',
      position: { x: -18.5, y: 6, z: 690 },
      speedLimitKmh: 125,
    },
    pit_bay_node: buildPitBays(-24.4, 740, 6),
    pit_exit_node: {
      id: 'pit_exit_node',
      label: 'Mountain Rest & Fuel Exit',
      position: { x: -18.5, y: 6, z: 790 },
    },
    waypoints: [
      { index: 0, id: 'wp_00', label: 'Valley Entrance', position: { x: 0, y: 0, z: -55 } },
      { index: 1, id: 'wp_01', label: 'Lower Climb', position: { x: 0, y: 0, z: 110 } },
      { index: 2, id: 'wp_02', label: 'First Ridge Crest', position: { x: 26, y: 18, z: 320 } },
      { index: 3, id: 'wp_03', label: 'Pine Valley Dip', position: { x: -18, y: 4, z: 520 } },
      { index: 4, id: 'wp_04', label: 'Mountain Service Entry', position: { x: 0, y: 6, z: 660 } },
      { index: 5, id: 'wp_05', label: 'Mountain Service Plaza', position: { x: 0, y: 6, z: 820 } },
      { index: 6, id: 'wp_06', label: 'Steep Granite Climb', position: { x: 32, y: 28, z: 1050 } },
      { index: 7, id: 'wp_07', label: 'Highland Overlook', position: { x: -24, y: 34, z: 1280 } },
      { index: 8, id: 'wp_08', label: 'Summit Approach', position: { x: 0, y: 12, z: 1470 } },
      { index: 9, id: 'wp_09', label: 'Summit Finish Plaza', position: { x: 0, y: 12, z: 1600 } },
    ],
  },

  apex_gp: {
    trackId: 'apex_gp',
    name: 'Apex International GP',
    isPointToPoint: false,
    roadHalfWidth: 9.2,
    curbWidth: 1.45,
    startZ: -24,
    finishZ: -24,
    pitCenterZ: 0,
    pitLaneX: -19.5,
    pitWallX: -10.5,
    lengthMeters: 1120,
    start_line_node: {
      id: 'start_line_node',
      label: 'Apex GP Start / Finish',
      position: { x: 0, y: 0, z: -24 },
      headingRad: 0,
      widthM: 18.4,
    },
    finish_line_node: {
      id: 'finish_line_node',
      label: 'Apex GP Checkered Line',
      position: { x: 0, y: 0, z: -24 },
      headingRad: 0,
      widthM: 18.4,
    },
    pit_entry_node: {
      id: 'pit_entry_node',
      label: 'Pit Lane Entry',
      position: { x: -13.5, y: 0, z: -50 },
      speedLimitKmh: 125,
    },
    pit_bay_node: buildPitBays(-19.5, 0),
    pit_exit_node: {
      id: 'pit_exit_node',
      label: 'Pit Lane Exit',
      position: { x: -13.5, y: 0, z: 50 },
    },
    waypoints: [
      { index: 0, id: 'wp_00', label: 'Main Straight South', position: { x: 0, y: 0, z: -95 } },
      { index: 1, id: 'wp_01', label: 'Main Straight North', position: { x: 0, y: 0, z: 95 } },
      { index: 2, id: 'wp_02', label: 'Turn 1 Sweeper', position: { x: 22, y: 0, z: 170 } },
      { index: 3, id: 'wp_03', label: 'North Hairpin Apex', position: { x: 98, y: 0, z: 192 } },
      { index: 4, id: 'wp_04', label: 'East Carousel', position: { x: 162, y: 0, z: 138 } },
      { index: 5, id: 'wp_05', label: 'Midfield Chicane Entry', position: { x: 145, y: 0, z: 58 } },
      { index: 6, id: 'wp_06', label: 'Inner Esses', position: { x: 96, y: 0, z: 10 } },
      { index: 7, id: 'wp_07', label: 'Back Straight Entry', position: { x: 142, y: 0, z: -56 } },
      { index: 8, id: 'wp_08', label: 'South Banking', position: { x: 168, y: 0, z: -142 } },
      { index: 9, id: 'wp_09', label: 'Final Hairpin', position: { x: 98, y: 0, z: -196 } },
      { index: 10, id: 'wp_10', label: 'Pit Straight Entry', position: { x: 18, y: 0, z: -165 } },
    ],
  },

  canyon_loop: {
    trackId: 'canyon_loop',
    name: 'Redrock Canyon Circuit',
    isPointToPoint: false,
    roadHalfWidth: 9.2,
    curbWidth: 1.45,
    startZ: -24,
    finishZ: -24,
    pitCenterZ: 0,
    pitLaneX: -19.5,
    pitWallX: -10.5,
    lengthMeters: 1280,
    start_line_node: {
      id: 'start_line_node',
      label: 'Redrock Canyon Start / Finish',
      position: { x: 0, y: 0, z: -24 },
      headingRad: 0,
      widthM: 18.4,
    },
    finish_line_node: {
      id: 'finish_line_node',
      label: 'Redrock Canyon Checkered Line',
      position: { x: 0, y: 0, z: -24 },
      headingRad: 0,
      widthM: 18.4,
    },
    pit_entry_node: {
      id: 'pit_entry_node',
      label: 'Canyon Depot Entry',
      position: { x: -13.5, y: 0, z: -50 },
      speedLimitKmh: 125,
    },
    pit_bay_node: buildPitBays(-19.5, 0),
    pit_exit_node: {
      id: 'pit_exit_node',
      label: 'Canyon Depot Exit',
      position: { x: -13.5, y: 0, z: 50 },
    },
    waypoints: [
      { index: 0, id: 'wp_00', label: 'Depot Straight Entry', position: { x: 0, y: 0, z: -90 } },
      { index: 1, id: 'wp_01', label: 'Depot Straight Exit', position: { x: 0, y: 0, z: 90 } },
      { index: 2, id: 'wp_02', label: 'Mesa Bend', position: { x: 24, y: 0, z: 175 } },
      { index: 3, id: 'wp_03', label: 'North Ridge', position: { x: 110, y: 0, z: 200 } },
      { index: 4, id: 'wp_04', label: 'Sandstone Sweep', position: { x: 185, y: 0, z: 150 } },
      { index: 5, id: 'wp_05', label: 'Canyon Cutback', position: { x: 175, y: 0, z: 65 } },
      { index: 6, id: 'wp_06', label: 'Switchback Apex', position: { x: 115, y: 0, z: 22 } },
      { index: 7, id: 'wp_07', label: 'Gorge Straight', position: { x: 165, y: 0, z: -45 } },
      { index: 8, id: 'wp_08', label: 'Outer Rim', position: { x: 210, y: 0, z: -130 } },
      { index: 9, id: 'wp_09', label: 'South Hairpin', position: { x: 135, y: 0, z: -210 } },
      { index: 10, id: 'wp_10', label: 'Desert Return', position: { x: 35, y: 0, z: -190 } },
      { index: 11, id: 'wp_11', label: 'Pit Approach', position: { x: 2, y: 0, z: -150 } },
    ],
  },

  city_boulevard: {
    trackId: 'city_boulevard',
    name: 'Metro Boulevard Rival Run',
    isPointToPoint: true,
    isHighwayTraffic: true,
    roadHalfWidth: 14.2,
    curbWidth: 1.45,
    startZ: -24,
    finishZ: 1440,
    pitCenterZ: 700,
    pitElevationY: 0,
    pitLaneX: -24.4,
    pitWallX: -15.5,
    lengthMeters: 1520,
    start_line_node: {
      id: 'start_line_node',
      label: 'Metro Plaza Start Gate',
      position: { x: 0, y: 0, z: -24 },
      headingRad: 0,
      widthM: 28.4,
    },
    finish_line_node: {
      id: 'finish_line_node',
      label: 'Downtown Tower Finish',
      position: { x: 0, y: 0, z: 1440 },
      headingRad: 0,
      widthM: 28.4,
    },
    pit_entry_node: {
      id: 'pit_entry_node',
      label: 'Metro Service Entry',
      position: { x: -18.5, y: 0, z: 650 },
      speedLimitKmh: 125,
    },
    pit_bay_node: buildPitBays(-24.4, 700, 0),
    pit_exit_node: {
      id: 'pit_exit_node',
      label: 'Metro Service Exit',
      position: { x: -18.5, y: 0, z: 750 },
    },
    waypoints: [
      { index: 0, id: 'wp_00', label: 'Civic Approach', position: { x: 0, y: 0, z: -55 } },
      { index: 1, id: 'wp_01', label: 'Financial Mile', position: { x: 0, y: 0, z: 140 } },
      { index: 2, id: 'wp_02', label: 'Harbor Curve', position: { x: 18, y: 0, z: 360 } },
      { index: 3, id: 'wp_03', label: 'Midtown Bend', position: { x: -14, y: 0, z: 540 } },
      { index: 4, id: 'wp_04', label: 'Metro Service Entry', position: { x: 0, y: 0, z: 640 } },
      { index: 5, id: 'wp_05', label: 'Metro Service Plaza', position: { x: 0, y: 0, z: 760 } },
      { index: 6, id: 'wp_06', label: 'Skyline Sweep', position: { x: 22, y: 0, z: 1020 } },
      { index: 7, id: 'wp_07', label: 'Central Expressway', position: { x: -10, y: 0, z: 1250 } },
      { index: 8, id: 'wp_08', label: 'Tower Finish Gate', position: { x: 0, y: 0, z: 1400 } },
      { index: 9, id: 'wp_09', label: 'Boulevard Runoff', position: { x: 0, y: 0, z: 1520 } },
    ],
  },

  custom_track: {
    trackId: 'custom_track',
    name: 'Custom Track',
    isPointToPoint: false,
    roadHalfWidth: 10.2,
    curbWidth: 1.45,
    startZ: -24,
    finishZ: -24,
    pitCenterZ: 0,
    pitLaneX: -20.4,
    pitWallX: -11.5,
    lengthMeters: 1050,
    start_line_node: {
      id: 'start_line_node',
      label: 'Custom Track Start / Finish',
      position: { x: 0, y: 0, z: -24 },
      headingRad: 0,
      widthM: 20.4,
    },
    finish_line_node: {
      id: 'finish_line_node',
      label: 'Custom Track Checkered Line',
      position: { x: 0, y: 0, z: -24 },
      headingRad: 0,
      widthM: 20.4,
    },
    pit_entry_node: {
      id: 'pit_entry_node',
      label: 'Pit Lane Entry',
      position: { x: -14.5, y: 0, z: -50 },
      speedLimitKmh: 125,
    },
    pit_bay_node: buildPitBays(-20.4, 0),
    pit_exit_node: {
      id: 'pit_exit_node',
      label: 'Pit Lane Exit',
      position: { x: -14.5, y: 0, z: 50 },
    },
    waypoints: [
      { index: 0, id: 'wp_00', label: 'Pit Straight South', position: { x: 0, y: 0, z: -95 } },
      { index: 1, id: 'wp_01', label: 'Pit Straight North', position: { x: 0, y: 0, z: 95 } },
      { index: 2, id: 'wp_02', label: 'Turn 1', position: { x: 75, y: 0, z: 180 } },
      { index: 3, id: 'wp_03', label: 'Back Straight', position: { x: 155, y: 0, z: 10 } },
      { index: 4, id: 'wp_04', label: 'Final Return', position: { x: 80, y: 0, z: -170 } },
    ],
  },
};

export function getTrackNodeBlueprint(
  trackId: TrackId,
  customOverride?: TrackNodeBlueprint,
): TrackNodeBlueprint {
  if (trackId === 'custom_track' && customOverride) {
    return customOverride;
  }
  return TRACK_NODE_BLUEPRINTS[trackId];
}

