import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  type QueryConstraint,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CAR_MODELS,
  type CarModelId,
  type FuelPumpType,
  type LeaderboardEntry,
  type LeaderboardMetric,
  type RaceMode,
  type ScoreBreakdown,
  type TrackId,
} from '../types/game';

const LOCAL_LEADERBOARD_KEY = 'apex_circuit_gt_local_leaderboard_v2';

export function formatRaceTimeMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0) {
    return '--:--.---';
  }
  const clamped = Math.max(0, Math.round(ms));
  const minutes = Math.floor(clamped / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function sanitizeDriverName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9 _.-]/g, '').trim().slice(0, 24);
  return cleaned || 'Driver 01';
}

export function calculateScoreBreakdown(params: {
  mode: RaceMode;
  position: number;
  totalCars: number;
  bestLapMs: number;
  totalTimeMs: number;
  driftScore: number;
  nearMissBonusScore?: number;
  cleanDrivingBonus: number;
  pumpSwaps: number;
  primaryPump: FuelPumpType;
}): ScoreBreakdown {
  const {
    mode,
    position,
    totalCars,
    bestLapMs,
    totalTimeMs,
    driftScore,
    nearMissBonusScore,
    cleanDrivingBonus,
    pumpSwaps,
    primaryPump,
  } = params;

  const positionPoints =
    mode === 'grand_prix'
      ? Math.max(250, (totalCars - position + 1) * 650)
      : 700;

  // Target baseline lap ~32,000ms (32s), total ~100,000ms
  const lapPaceBonus = Math.max(
    150,
    Math.round(Math.max(0, 52000 - bestLapMs) * 0.08 + Math.max(0, 160000 - totalTimeMs) * 0.015),
  );

  const driftPoints = Math.min(2500, Math.round(driftScore));
  const nearMissBonus = Math.min(4000, Math.round(Math.max(0, nearMissBonusScore ?? 0)));
  const cleanBonus = Math.min(1800, Math.round(cleanDrivingBonus));
  const pumpBonus =
    (pumpSwaps > 0 ? Math.min(3, pumpSwaps) * 320 : 0) +
    (primaryPump === 'e85_nitro' ? 220 : primaryPump === 'octane102' ? 160 : 120);

  const totalScore =
    positionPoints + lapPaceBonus + driftPoints + nearMissBonus + cleanBonus + pumpBonus;

  return {
    positionPoints,
    lapPaceBonus,
    driftPoints,
    nearMissBonus,
    cleanDrivingBonus: cleanBonus,
    pitStrategyBonus: pumpBonus,
    totalScore,
  };
}

export function loadLocalLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as LeaderboardEntry[];
  } catch {
    return [];
  }
}

export function saveLocalLeaderboardRecord(record: LeaderboardEntry): void {
  try {
    const existing = loadLocalLeaderboard();
    const idx = existing.findIndex((item) => item.id === record.id);
    if (idx >= 0) {
      const prev = existing[idx];
      existing[idx] = {
        ...record,
        bestLapMs: Math.min(prev.bestLapMs, record.bestLapMs),
        totalTimeMs: Math.min(prev.totalTimeMs, record.totalTimeMs),
        bestScore: Math.max(prev.bestScore, record.bestScore),
        racesCompleted: prev.racesCompleted + 1,
      };
    } else {
      existing.push(record);
    }
    localStorage.setItem(LOCAL_LEADERBOARD_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage quota errors
  }
}

export interface SaveRaceResultInput {
  uid: string | null;
  emailVerified: boolean;
  displayName: string;
  trackId: TrackId;
  customTrackKey?: string;
  carModel: CarModelId;
  mode: RaceMode;
  position: number;
  totalCars: number;
  bestLapMs: number;
  totalTimeMs: number;
  primaryPump: FuelPumpType;
  pumpSwaps: number;
  bodyColor: string;
  totalScore: number;
}

export interface SaveRaceResultOutput {
  savedToCloud: boolean;
  entryId: string;
  improvedBestLap: boolean;
  improvedTotalTime: boolean;
  localRecord: LeaderboardEntry;
  cloudError?: string;
}

export async function saveRaceResult(
  input: SaveRaceResultInput,
): Promise<SaveRaceResultOutput> {
  const safeName = sanitizeDriverName(input.displayName);
  const clampedBestLap = Math.max(5000, Math.min(3600000, Math.round(input.bestLapMs)));
  const clampedTotalTime = Math.max(5000, Math.min(10800000, Math.round(input.totalTimeMs)));
  const clampedScore = Math.max(0, Math.min(100000, Math.round(input.totalScore)));
  const safeSwaps = Math.max(0, Math.min(50, Math.round(input.pumpSwaps)));
  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(input.bodyColor)
    ? input.bodyColor
    : '#D92626';

  const localUid = input.uid || 'local_driver';
  const trackKey =
    input.trackId === 'custom_track'
      ? `custom_${input.customTrackKey || 'default'}`
      : input.trackId;
  const entryId = `${trackKey}_${input.carModel}_${localUid}`;

  const localRecord: LeaderboardEntry = {
    id: entryId,
    uid: localUid,
    displayName: safeName,
    trackId: input.trackId,
    carModel: input.carModel,
    bestLapMs: clampedBestLap,
    totalTimeMs: clampedTotalTime,
    bestScore: clampedScore,
    racesCompleted: 1,
    primaryPump: input.primaryPump,
    pumpSwaps: safeSwaps,
    bodyColor: safeColor,
    isPublic: true,
    updatedAtMs: Date.now(),
    isLocalOnly: input.trackId === 'custom_track' || !input.uid || !input.emailVerified,
  };

  saveLocalLeaderboardRecord(localRecord);

  // Keep player-designed custom tracks local so official leaderboards & Firestore rules stay strict
  if (input.trackId === 'custom_track') {
    return {
      savedToCloud: false,
      entryId,
      improvedBestLap: true,
      improvedTotalTime: true,
      localRecord,
    };
  }

  // Non-blocking sync to Node.js backend API store
  void fetch('/api/leaderboards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uid: localUid,
      displayName: safeName,
      trackId: input.trackId,
      carModel: input.carModel,
      bestLapMs: clampedBestLap,
      totalTimeMs: clampedTotalTime,
      bestScore: clampedScore,
      primaryPump: input.primaryPump,
      pumpSwaps: safeSwaps,
      bodyColor: safeColor,
    }),
  }).catch(() => {
    // Ignore offline backend error
  });

  if (!input.uid || !input.emailVerified) {
    return {
      savedToCloud: false,
      entryId,
      improvedBestLap: true,
      improvedTotalTime: true,
      localRecord,
    };
  }

  const docRef = doc(db, 'leaderboards', entryId);
  let improvedBestLap = true;
  let improvedTotalTime = true;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (snap.exists()) {
        const data = snap.data();
        const prevBestLap =
          typeof data.bestLapMs === 'number' ? data.bestLapMs : clampedBestLap;
        const prevTotalTime =
          typeof data.totalTimeMs === 'number' ? data.totalTimeMs : clampedTotalTime;
        const prevBestScore =
          typeof data.bestScore === 'number' ? data.bestScore : 0;
        const prevRaces =
          typeof data.racesCompleted === 'number' ? data.racesCompleted : 0;

        const nextBestLap = Math.min(prevBestLap, clampedBestLap);
        const nextTotalTime = Math.min(prevTotalTime, clampedTotalTime);
        const nextBestScore = Math.max(prevBestScore, clampedScore);

        improvedBestLap = clampedBestLap < prevBestLap;
        improvedTotalTime = clampedTotalTime < prevTotalTime;

        tx.update(docRef, {
          displayName: safeName,
          bestLapMs: nextBestLap,
          totalTimeMs: nextTotalTime,
          bestScore: nextBestScore,
          racesCompleted: prevRaces + 1,
          primaryPump: input.primaryPump,
          pumpSwaps: safeSwaps,
          bodyColor: safeColor,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(docRef, {
          uid: input.uid,
          displayName: safeName,
          trackId: input.trackId,
          carModel: input.carModel,
          bestLapMs: clampedBestLap,
          totalTimeMs: clampedTotalTime,
          bestScore: clampedScore,
          racesCompleted: 1,
          primaryPump: input.primaryPump,
          pumpSwaps: safeSwaps,
          bodyColor: safeColor,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      }
    });

    // Also record chronological run in race_runs
    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await setDoc(doc(db, 'race_runs', runId), {
      ownerId: input.uid,
      displayName: safeName,
      trackId: input.trackId,
      carModel: input.carModel,
      mode: input.mode,
      position: Math.max(1, Math.min(4, Math.round(input.position))),
      totalCars: Math.max(1, Math.min(4, Math.round(input.totalCars))),
      bestLapMs: clampedBestLap,
      totalTimeMs: clampedTotalTime,
      primaryPump: input.primaryPump,
      pumpSwaps: safeSwaps,
      totalScore: clampedScore,
      isPublic: true,
      createdAt: serverTimestamp(),
    });

    return {
      savedToCloud: true,
      entryId,
      improvedBestLap,
      improvedTotalTime,
      localRecord: { ...localRecord, isLocalOnly: false },
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(error, OperationType.WRITE, `leaderboards/${entryId}`);
    }
    return {
      savedToCloud: false,
      entryId,
      improvedBestLap,
      improvedTotalTime,
      localRecord,
      cloudError: msg,
    };
  }
}

export interface FetchLeaderboardParams {
  trackId: TrackId;
  customTrackKey?: string;
  carModel: CarModelId | 'all';
  metric: LeaderboardMetric;
}

export interface FetchLeaderboardResult {
  entries: LeaderboardEntry[];
  source: 'firestore' | 'local_fallback';
  indexRequiredUrl: string | null;
  indexBuildingMessage: string | null;
  errorMessage: string | null;
}

function getLocalFilteredTop10(params: FetchLeaderboardParams): LeaderboardEntry[] {
  const local = loadLocalLeaderboard();
  const customPrefix =
    params.trackId === 'custom_track' && params.customTrackKey
      ? `custom_${params.customTrackKey}_`
      : null;
  return local
    .filter((entry) => {
      if (entry.trackId !== params.trackId) return false;
      if (customPrefix && !entry.id.startsWith(customPrefix)) return false;
      if (params.carModel !== 'all' && entry.carModel !== params.carModel) return false;
      return true;
    })
    .sort((a, b) => a[params.metric] - b[params.metric])
    .slice(0, 10);
}

export async function fetchTop10Leaderboard(
  params: FetchLeaderboardParams,
): Promise<FetchLeaderboardResult> {
  if (params.trackId === 'custom_track') {
    return {
      entries: getLocalFilteredTop10(params),
      source: 'local_fallback',
      indexRequiredUrl: null,
      indexBuildingMessage: null,
      errorMessage: null,
    };
  }

  const constraints: QueryConstraint[] = [
    where('isPublic', '==', true),
    where('trackId', '==', params.trackId),
  ];

  if (params.carModel !== 'all') {
    constraints.push(where('carModel', '==', params.carModel));
  }

  constraints.push(orderBy(params.metric, 'asc'));
  constraints.push(limit(10));

  const q = query(collection(db, 'leaderboards'), ...constraints);

  try {
    const snap = await getDocs(q);
    const cloudEntries: LeaderboardEntry[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const updatedTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : Date.now();
      const carSlug =
        typeof d.carModel === 'string' && d.carModel in CAR_MODELS
          ? (d.carModel as CarModelId)
          : 'gtr_spec';
      return {
        id: docSnap.id,
        uid: String(d.uid ?? ''),
        displayName: String(d.displayName ?? 'Driver'),
        trackId: (d.trackId as TrackId) || params.trackId,
        carModel: carSlug,
        bestLapMs: Number(d.bestLapMs ?? 0),
        totalTimeMs: Number(d.totalTimeMs ?? 0),
        bestScore: Number(d.bestScore ?? 0),
        racesCompleted: Number(d.racesCompleted ?? 1),
        primaryPump: (d.primaryPump as FuelPumpType) || 'octane95',
        pumpSwaps: Number(d.pumpSwaps ?? 0),
        bodyColor: String(d.bodyColor ?? '#D92626'),
        isPublic: Boolean(d.isPublic ?? true),
        updatedAtMs: updatedTs,
        isLocalOnly: false,
      };
    });

    // Merge local-only records that haven't been synced to cloud yet for immediate feedback
    const localOnly = getLocalFilteredTop10(params).filter(
      (localItem) =>
        localItem.isLocalOnly &&
        !cloudEntries.some((cloudItem) => cloudItem.id === localItem.id),
    );

    const merged = [...cloudEntries, ...localOnly]
      .sort((a, b) => a[params.metric] - b[params.metric])
      .slice(0, 10);

    return {
      entries: merged,
      source: 'firestore',
      indexRequiredUrl: null,
      indexBuildingMessage: null,
      errorMessage: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const lower = message.toLowerCase();

    if (lower.includes('permission') || lower.includes('insufficient')) {
      handleFirestoreError(error, OperationType.LIST, 'leaderboards');
    }

    if (
      lower.includes('index') ||
      lower.includes('failed-precondition') ||
      lower.includes('failed_precondition')
    ) {
      const urlMatch = message.match(/https:\/\/console\.firebase\.google\.com[^\s"']+/);
      const isBuilding = lower.includes('building') || lower.includes('currently building');
      return {
        entries: getLocalFilteredTop10(params),
        source: 'local_fallback',
        indexRequiredUrl: urlMatch ? urlMatch[0] : null,
        indexBuildingMessage: isBuilding
          ? 'Firestore composite index is currently building. Showing local session times until the cloud index finishes.'
          : 'This track + car filter combination requires a Firestore composite index. Create the index in Firebase Console or switch filters; local records are shown below.',
        errorMessage: null,
      };
    }

    return {
      entries: getLocalFilteredTop10(params),
      source: 'local_fallback',
      indexRequiredUrl: null,
      indexBuildingMessage: null,
      errorMessage: message,
    };
  }
}
