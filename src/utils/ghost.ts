import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AeroKit,
  CarModelId,
  GhostFrame,
  GhostReplay,
  TrackId,
} from '../types/game';

const LOCAL_GHOST_PREFIX = 'apex_circuit_gt_ghost_v1_';

function getGhostKey(
  trackId: TrackId,
  carModel: CarModelId,
  uid: string | null,
  customTrackKey?: string,
): string {
  const tKey =
    trackId === 'custom_track'
      ? `custom_${customTrackKey || 'default'}`
      : trackId;
  return `${tKey}_${carModel}_${uid || 'local_driver'}`;
}

export function loadLocalGhostReplay(
  trackId: TrackId,
  carModel: CarModelId,
  uid: string | null,
  customTrackKey?: string,
): GhostReplay | null {
  try {
    const key = LOCAL_GHOST_PREFIX + getGhostKey(trackId, carModel, uid, customTrackKey);
    const raw = localStorage.getItem(key);
    if (!raw) {
      if (uid) {
        const guestRaw = localStorage.getItem(
          LOCAL_GHOST_PREFIX + getGhostKey(trackId, carModel, null, customTrackKey),
        );
        if (guestRaw) return JSON.parse(guestRaw) as GhostReplay;
      }
      return null;
    }
    return JSON.parse(raw) as GhostReplay;
  } catch {
    return null;
  }
}

export function saveLocalGhostReplay(replay: GhostReplay, customTrackKey?: string): void {
  try {
    const key = LOCAL_GHOST_PREFIX + replay.id;
    const existing = loadLocalGhostReplay(
      replay.trackId,
      replay.carModel,
      replay.uid,
      customTrackKey,
    );
    if (existing && existing.bestLapMs <= replay.bestLapMs) {
      return;
    }
    localStorage.setItem(key, JSON.stringify(replay));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchPersonalBestGhost(params: {
  trackId: TrackId;
  customTrackKey?: string;
  carModel: CarModelId;
  uid: string | null;
  emailVerified: boolean;
}): Promise<GhostReplay | null> {
  const { trackId, customTrackKey, carModel, uid, emailVerified } = params;
  const local = loadLocalGhostReplay(trackId, carModel, uid, customTrackKey);

  if (trackId === 'custom_track' || !uid || !emailVerified) {
    return local;
  }

  const ghostId = `${trackId}_${carModel}_${uid}`;
  const docRef = doc(db, 'ghosts', ghostId);

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      return local;
    }
    const d = snap.data();
    const rawFrames = Array.isArray(d.frames) ? d.frames : [];
    const frames: GhostFrame[] = rawFrames
      .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
      .map((f) => ({
        t: Number(f.t ?? 0),
        x: Number(f.x ?? 0),
        z: Number(f.z ?? 0),
        ry: Number(f.ry ?? 0),
        st: Number(f.st ?? 0),
      }));

    if (frames.length < 10) {
      return local;
    }

    const cloudReplay: GhostReplay = {
      id: ghostId,
      uid,
      trackId,
      carModel,
      bestLapMs: Number(d.bestLapMs ?? 0),
      aeroKit: (d.aeroKit as AeroKit) || 'gt_wing',
      bodyColor: String(d.bodyColor ?? '#38BDF8'),
      frames,
      updatedAtMs:
        d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : Date.now(),
    };

    if (local && local.bestLapMs < cloudReplay.bestLapMs) {
      return local;
    }
    saveLocalGhostReplay(cloudReplay);
    return cloudReplay;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(error, OperationType.GET, `ghosts/${ghostId}`);
    }
    return local;
  }
}

export async function savePersonalBestGhost(params: {
  uid: string | null;
  emailVerified: boolean;
  trackId: TrackId;
  customTrackKey?: string;
  carModel: CarModelId;
  bestLapMs: number;
  aeroKit: AeroKit;
  bodyColor: string;
  frames: GhostFrame[];
}): Promise<{ savedToCloud: boolean; replay: GhostReplay }> {
  const { uid, emailVerified, trackId, customTrackKey, carModel, aeroKit, bodyColor } = params;
  const clampedLapMs = Math.max(5000, Math.min(3600000, Math.round(params.bestLapMs)));
  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(bodyColor) ? bodyColor : '#D92626';

  // Downsample gently if exceeding 1800 frames to stay strictly within schema bounds
  let sanitizedFrames = params.frames
    .slice(0, 1800)
    .map((f) => ({
      t: Math.max(0, Math.min(3600000, Math.round(f.t))),
      x: Math.round(f.x * 100) / 100,
      z: Math.round(f.z * 100) / 100,
      ry: Math.round(f.ry * 1000) / 1000,
      st: Math.round(f.st * 1000) / 1000,
    }));

  if (sanitizedFrames.length < 10) {
    return {
      savedToCloud: false,
      replay: {
        id: getGhostKey(trackId, carModel, uid, customTrackKey),
        uid: uid || 'local_driver',
        trackId,
        carModel,
        bestLapMs: clampedLapMs,
        aeroKit,
        bodyColor: safeColor,
        frames: sanitizedFrames,
        updatedAtMs: Date.now(),
      },
    };
  }

  const ghostId = getGhostKey(trackId, carModel, uid, customTrackKey);
  const localReplay: GhostReplay = {
    id: ghostId,
    uid: uid || 'local_driver',
    trackId,
    carModel,
    bestLapMs: clampedLapMs,
    aeroKit,
    bodyColor: safeColor,
    frames: sanitizedFrames,
    updatedAtMs: Date.now(),
  };

  saveLocalGhostReplay(localReplay, customTrackKey);

  if (trackId === 'custom_track' || !uid || !emailVerified) {
    return { savedToCloud: false, replay: localReplay };
  }

  const docRef = doc(db, 'ghosts', ghostId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (snap.exists()) {
        const prevBest = Number(snap.data().bestLapMs ?? Infinity);
        if (clampedLapMs > prevBest) {
          return;
        }
        tx.update(docRef, {
          bestLapMs: clampedLapMs,
          aeroKit,
          bodyColor: safeColor,
          frames: sanitizedFrames,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(docRef, {
          uid,
          trackId,
          carModel,
          bestLapMs: clampedLapMs,
          aeroKit,
          bodyColor: safeColor,
          frames: sanitizedFrames,
          updatedAt: serverTimestamp(),
        });
      }
    });

    return { savedToCloud: true, replay: localReplay };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(error, OperationType.WRITE, `ghosts/${ghostId}`);
    }
    return { savedToCloud: false, replay: localReplay };
  }
}
