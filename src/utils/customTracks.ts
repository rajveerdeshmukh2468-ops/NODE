import * as THREE from 'three';
import {
  CUSTOM_TRACK_PRESETS,
  TRACK_THEMES,
  type CustomTrackConfig,
  type TrackSegmentNode,
} from '../types/game';
import type { TrackNodeBlueprint, TrackWaypointNode, Vec3Point } from '../shared/trackNodes';

const STORAGE_CUSTOM_TRACKS_KEY = 'apex_gt_custom_tracks_v1';
const STORAGE_ACTIVE_CUSTOM_ID_KEY = 'apex_gt_active_custom_track_id_v1';

export function loadCustomTracks(): CustomTrackConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_TRACKS_KEY);
    if (!raw) {
      return [...CUSTOM_TRACK_PRESETS];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [...CUSTOM_TRACK_PRESETS];
    }
    return parsed.filter(isValidCustomTrackConfig);
  } catch {
    return [...CUSTOM_TRACK_PRESETS];
  }
}

export function saveCustomTracks(tracks: CustomTrackConfig[]): void {
  try {
    localStorage.setItem(STORAGE_CUSTOM_TRACKS_KEY, JSON.stringify(tracks));
  } catch {
    // Ignore storage quota errors
  }
}

export function getActiveCustomTrackId(): string {
  try {
    return localStorage.getItem(STORAGE_ACTIVE_CUSTOM_ID_KEY) || CUSTOM_TRACK_PRESETS[0].id;
  } catch {
    return CUSTOM_TRACK_PRESETS[0].id;
  }
}

export function setActiveCustomTrackId(id: string): void {
  try {
    localStorage.setItem(STORAGE_ACTIVE_CUSTOM_ID_KEY, id);
  } catch {
    // Ignore
  }
}

export function upsertCustomTrack(
  existing: CustomTrackConfig[],
  track: CustomTrackConfig,
): CustomTrackConfig[] {
  const stamped: CustomTrackConfig = {
    ...track,
    name: track.name.trim() || 'Untitled Track',
    laps: track.layout === 'point_to_point' ? 1 : Math.max(1, Math.min(8, Math.round(track.laps))),
    roadHalfWidth: Math.max(8.5, Math.min(16, Number(track.roadHalfWidth) || 10.2)),
    updatedAtMs: Date.now(),
  };
  const idx = existing.findIndex((t) => t.id === stamped.id);
  const next = idx >= 0 ? existing.map((t, i) => (i === idx ? stamped : t)) : [stamped, ...existing];
  saveCustomTracks(next);
  setActiveCustomTrackId(stamped.id);
  return next;
}

export function deleteCustomTrack(existing: CustomTrackConfig[], id: string): CustomTrackConfig[] {
  const filtered = existing.filter((t) => t.id !== id);
  const next = filtered.length > 0 ? filtered : [...CUSTOM_TRACK_PRESETS];
  saveCustomTracks(next);
  return next;
}

export function isValidCustomTrackConfig(v: unknown): v is CustomTrackConfig {
  if (!v || typeof v !== 'object') return false;
  const obj = v as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.name !== 'string') return false;
  if (typeof obj.theme !== 'string' || !(obj.theme in TRACK_THEMES)) return false;
  if (obj.layout !== 'circuit' && obj.layout !== 'point_to_point') return false;
  if (!Array.isArray(obj.segments) || obj.segments.length < 2) return false;
  return true;
}

export function exportCustomTrackCode(track: CustomTrackConfig): string {
  const payload = JSON.stringify(track);
  return btoa(unescape(encodeURIComponent(payload)));
}

export function importCustomTrackCode(code: string): CustomTrackConfig | null {
  try {
    const trimmed = code.trim();
    const jsonText = trimmed.startsWith('{')
      ? trimmed
      : decodeURIComponent(escape(atob(trimmed)));
    const parsed = JSON.parse(jsonText) as unknown;
    if (!isValidCustomTrackConfig(parsed)) return null;
    return {
      ...parsed,
      id: `imported_${Date.now().toString(36)}`,
      name: `${parsed.name} (Imported)`,
      updatedAtMs: Date.now(),
    };
  } catch {
    return null;
  }
}

export function createNewCustomTrack(preset?: CustomTrackConfig): CustomTrackConfig {
  const base = preset ?? CUSTOM_TRACK_PRESETS[0];
  return {
    ...base,
    id: `custom_${Date.now().toString(36)}`,
    name: preset ? `${preset.name} Copy` : 'New Custom Circuit',
    segments: base.segments.map((seg, i) => ({
      ...seg,
      id: `seg_${Date.now().toString(36)}_${i}`,
    })),
    updatedAtMs: Date.now(),
  };
}

function segmentTurnRad(seg: TrackSegmentNode): number {
  const deg = Number(seg.turnDeg) || 0;
  if (seg.type === 'curve_left' || seg.type === 'hairpin_left') {
    return (Math.abs(deg) * Math.PI) / 180;
  }
  if (seg.type === 'curve_right' || seg.type === 'hairpin_right') {
    return -(Math.abs(deg) * Math.PI) / 180;
  }
  if (seg.type === 'hill_climb' || seg.type === 'descent') {
    return (deg * Math.PI) / 180;
  }
  return 0;
}

export interface CompiledCustomTrackData {
  blueprint: TrackNodeBlueprint;
  segmentRanges: Array<{
    segmentId: string;
    label: string;
    startPointIdx: number;
    endPointIdx: number;
  }>;
  points: Vec3Point[];
}

export function compileCustomTrackToBlueprint(config: CustomTrackConfig): CompiledCustomTrackData {
  const isP2P = config.layout === 'point_to_point';
  const roadHalfWidth = Math.max(8.5, Math.min(16, config.roadHalfWidth || 10.2));
  const pitLaneX = -(roadHalfWidth + 10.2);
  const pitWallX = -(roadHalfWidth + 1.3);

  const pts: Vec3Point[] = [];
  const segmentRanges: CompiledCustomTrackData['segmentRanges'] = [];

  // Fixed pit straight anchor on +Z axis so Pit Lane & Start Gantry always align cleanly
  let x = 0;
  let y = 0;
  let z = isP2P ? -45 : -135;
  let yaw = 0; // 0 = +Z

  pts.push({ x, y, z });
  if (!isP2P) {
    // Straight section through Pit Complex (-135 -> +115)
    pts.push({ x: 0, y: 0, z: -65 });
    pts.push({ x: 0, y: 0, z: 0 });
    pts.push({ x: 0, y: 0, z: 75 });
    pts.push({ x: 0, y: 0, z: 120 });
    z = 120;
  } else {
    // Launch straight through start line (-45 -> +70)
    pts.push({ x: 0, y: 0, z: 10 });
    pts.push({ x: 0, y: 0, z: 70 });
    z = 70;
  }

  for (let i = 0; i < config.segments.length; i++) {
    const seg = config.segments[i];
    const lengthM = Math.max(60, Math.min(420, Number(seg.lengthM) || 130));
    const elevDelta = Math.max(-28, Math.min(28, Number(seg.elevationDeltaM) || 0));
    const totalTurn = segmentTurnRad(seg);

    // Subdivide each segment into smooth 3D samples (~45m apart)
    const steps = seg.type === 'chicane' ? 4 : Math.max(2, Math.round(lengthM / 50));
    const stepLen = lengthM / steps;
    const startPointIdx = pts.length - 1;

    if (seg.type === 'chicane') {
      const chicaneWave = [0.42, -0.84, 0.84, -0.42];
      for (let s = 0; s < steps; s++) {
        yaw += chicaneWave[s % chicaneWave.length];
        x += Math.sin(yaw) * stepLen;
        z += Math.cos(yaw) * stepLen;
        y = Math.max(0, y + elevDelta / steps);
        pts.push({ x, y, z });
      }
    } else {
      const dYaw = totalTurn / steps;
      for (let s = 0; s < steps; s++) {
        yaw += dYaw * 0.5;
        x += Math.sin(yaw) * stepLen;
        z += Math.cos(yaw) * stepLen;
        yaw += dYaw * 0.5;
        y = Math.max(0, y + elevDelta / steps);
        pts.push({ x, y, z });
      }
    }

    segmentRanges.push({
      segmentId: seg.id,
      label: seg.label || seg.type,
      startPointIdx,
      endPointIdx: pts.length - 1,
    });
  }

  if (isP2P) {
    // Add final straight finish runoff
    const finishCenter = {
      x: x + Math.sin(yaw) * 65,
      y: Math.max(0, y),
      z: z + Math.cos(yaw) * 65,
    };
    const runoffEnd = {
      x: finishCenter.x + Math.sin(yaw) * 75,
      y: finishCenter.y,
      z: finishCenter.z + Math.cos(yaw) * 75,
    };
    pts.push(finishCenter);
    pts.push(runoffEnd);

    // Mid-run pit center along launch/mid section
    const midIdx = Math.min(pts.length - 2, Math.max(1, Math.floor(pts.length * 0.45)));
    const midPt = pts[midIdx];

    // Compute approximate length
    let totalLen = 0;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i - 1].x;
      const dy = pts[i].y - pts[i - 1].y;
      const dz = pts[i].z - pts[i - 1].z;
      totalLen += Math.hypot(dx, dy, dz);
    }

    const waypoints: TrackWaypointNode[] = pts.map((p, idx) => ({
      index: idx,
      id: `wp_${String(idx).padStart(2, '0')}`,
      label: idx === 0 ? 'Launch Approach' : idx === pts.length - 1 ? 'Runoff Zone' : `Sector Node ${idx}`,
      position: p,
    }));

    const pitCenterZ = Math.round(midPt.z);

    return {
      points: pts,
      segmentRanges,
      blueprint: {
        trackId: 'custom_track',
        name: config.name,
        isPointToPoint: true,
        isHighwayTraffic: config.trafficEnabled,
        roadHalfWidth,
        curbWidth: 1.45,
        startZ: -20,
        finishZ: Math.round(finishCenter.z),
        pitCenterZ: 30,
        pitElevationY: 0,
        pitLaneX,
        pitWallX,
        lengthMeters: Math.round(totalLen),
        start_line_node: {
          id: 'start_line_node',
          label: `${config.name} Start Gate`,
          position: { x: 0, y: 0, z: -20 },
          headingRad: 0,
          widthM: roadHalfWidth * 2,
        },
        finish_line_node: {
          id: 'finish_line_node',
          label: `${config.name} Finish Gate`,
          position: { ...finishCenter },
          headingRad: yaw,
          widthM: roadHalfWidth * 2,
        },
        pit_entry_node: {
          id: 'pit_entry_node',
          label: 'Pit Service Entry',
          position: { x: pitWallX - 3, y: 0, z: -20 },
          speedLimitKmh: 125,
        },
        pit_bay_node: [
          {
            id: 'pit_bay_node',
            label: 'Bay 01 · 95 Octane',
            bayNumber: 1,
            pumpType: 'octane95',
            position: { x: pitLaneX + 0.8, y: 0, z: 12 },
          },
          {
            id: 'pit_bay_node',
            label: 'Bay 02 · 102 Race',
            bayNumber: 2,
            pumpType: 'octane102',
            position: { x: pitLaneX + 0.8, y: 0, z: 30 },
          },
          {
            id: 'pit_bay_node',
            label: 'Bay 03 · E85 Nitro',
            bayNumber: 3,
            pumpType: 'e85_nitro',
            position: { x: pitLaneX + 0.8, y: 0, z: 48 },
          },
        ],
        pit_exit_node: {
          id: 'pit_exit_node',
          label: 'Pit Service Exit',
          position: { x: pitWallX - 3, y: 0, z: 80 },
        },
        waypoints,
      },
    };
  }

  // Circuit layout: smoothly close loop back to (0, 0, -135) heading +Z, keeping clear of pit (-X near z=0)
  const endPos = new THREE.Vector3(x, y, z);
  const entryTangent = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
  const returnAnchor = new THREE.Vector3(0, 0, -195);
  const p1 = endPos.clone().addScaledVector(entryTangent, 85);
  // Keep closure control point well away from pit lane (-X)
  if (p1.x < 15 && Math.abs(p1.z) < 110) {
    p1.x = 65;
  }
  const p2 = new THREE.Vector3(Math.max(45, p1.x * 0.5), 0, -235);
  const closureCurve = new THREE.CubicBezierCurve3(endPos, p1, p2, returnAnchor);
  const closureSamples = closureCurve.getPoints(5);
  for (let s = 1; s < closureSamples.length; s++) {
    pts.push({
      x: closureSamples[s].x,
      y: Math.max(0, closureSamples[s].y),
      z: closureSamples[s].z,
    });
  }
  pts.push({ x: 4, y: 0, z: -170 });

  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    const dz = pts[i].z - pts[i - 1].z;
    totalLen += Math.hypot(dx, dy, dz);
  }
  totalLen += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z);

  const waypoints: TrackWaypointNode[] = pts.map((p, idx) => ({
    index: idx,
    id: `wp_${String(idx).padStart(2, '0')}`,
    label:
      idx <= 3
        ? `Main Pit Straight ${idx + 1}`
        : idx >= pts.length - 3
          ? 'Pit Straight Return'
          : `Corner Node ${idx}`,
    position: p,
  }));

  return {
    points: pts,
    segmentRanges,
    blueprint: {
      trackId: 'custom_track',
      name: config.name,
      isPointToPoint: false,
      isHighwayTraffic: config.trafficEnabled,
      roadHalfWidth,
      curbWidth: 1.45,
      startZ: -24,
      finishZ: -24,
      pitCenterZ: 0,
      pitElevationY: 0,
      pitLaneX,
      pitWallX,
      lengthMeters: Math.round(totalLen),
      start_line_node: {
        id: 'start_line_node',
        label: `${config.name} Start / Finish`,
        position: { x: 0, y: 0, z: -24 },
        headingRad: 0,
        widthM: roadHalfWidth * 2,
      },
      finish_line_node: {
        id: 'finish_line_node',
        label: `${config.name} Checkered Line`,
        position: { x: 0, y: 0, z: -24 },
        headingRad: 0,
        widthM: roadHalfWidth * 2,
      },
      pit_entry_node: {
        id: 'pit_entry_node',
        label: 'Pit Lane Entry',
        position: { x: pitWallX - 3, y: 0, z: -50 },
        speedLimitKmh: 125,
      },
      pit_bay_node: [
        {
          id: 'pit_bay_node',
          label: 'Bay 01 · 95 Octane',
          bayNumber: 1,
          pumpType: 'octane95',
          position: { x: pitLaneX + 0.8, y: 0, z: -18 },
        },
        {
          id: 'pit_bay_node',
          label: 'Bay 02 · 102 Race',
          bayNumber: 2,
          pumpType: 'octane102',
          position: { x: pitLaneX + 0.8, y: 0, z: 0 },
        },
        {
          id: 'pit_bay_node',
          label: 'Bay 03 · E85 Nitro',
          bayNumber: 3,
          pumpType: 'e85_nitro',
          position: { x: pitLaneX + 0.8, y: 0, z: 18 },
        },
      ],
      pit_exit_node: {
        id: 'pit_exit_node',
        label: 'Pit Lane Exit',
        position: { x: pitWallX - 3, y: 0, z: 50 },
      },
      waypoints,
    },
  };
}
