import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  doc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CAR_MODELS,
  FUEL_PUMPS,
  TRACKS,
  type CarModelId,
  type FuelPumpType,
  type MechanicLogEntry,
  type PitStopEvent,
  type PitStopReason,
  type TrackId,
} from '../types/game';
import { sanitizeDriverName } from './leaderboard';

const LOCAL_MECHANIC_LOG_KEY = 'apex_circuit_gt_mechanic_logs_v1';

const VALID_REASONS = new Set<PitStopReason>([
  'clean',
  'overspeed',
  'early_exit',
  'wall_contact',
]);

function normalizePump(raw: unknown): FuelPumpType {
  return typeof raw === 'string' && raw in FUEL_PUMPS
    ? (raw as FuelPumpType)
    : 'octane102';
}

function normalizeTrack(raw: unknown): TrackId {
  return typeof raw === 'string' && raw in TRACKS
    ? (raw as TrackId)
    : 'apex_gp';
}

function normalizeCarModel(raw: unknown): CarModelId {
  return typeof raw === 'string' && raw in CAR_MODELS
    ? (raw as CarModelId)
    : 'gtr_spec';
}

function sanitizePitEvent(ev: PitStopEvent): PitStopEvent {
  const bayNum: 1 | 2 | 3 = ev.bay === 1 || ev.bay === 2 || ev.bay === 3 ? ev.bay : 2;
  const reason: PitStopReason = VALID_REASONS.has(ev.reason) ? ev.reason : 'clean';
  return {
    bay: bayNum,
    fromPump: normalizePump(ev.fromPump),
    toPump: normalizePump(ev.toPump),
    entryKmh: Math.max(0, Math.min(400, Math.round(ev.entryKmh * 10) / 10)),
    exitKmh: Math.max(0, Math.min(400, Math.round(ev.exitKmh * 10) / 10)),
    success: Boolean(ev.success),
    durationMs: Math.max(0, Math.min(120000, Math.round(ev.durationMs))),
    reason,
  };
}

export function loadLocalMechanicLogs(): MechanicLogEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_MECHANIC_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as MechanicLogEntry[];
  } catch {
    return [];
  }
}

function saveLocalMechanicLog(entry: MechanicLogEntry): void {
  try {
    const existing = loadLocalMechanicLogs();
    const updated = [entry, ...existing.filter((item) => item.id !== entry.id)].slice(0, 60);
    localStorage.setItem(LOCAL_MECHANIC_LOG_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}

export interface SaveMechanicLogInput {
  uid: string | null;
  emailVerified: boolean;
  displayName: string;
  trackId: TrackId;
  carModel: CarModelId;
  primaryPump: FuelPumpType;
  pitEvents: PitStopEvent[];
}

export async function saveMechanicLog(
  input: SaveMechanicLogInput,
): Promise<{ savedToCloud: boolean; entry: MechanicLogEntry | null }> {
  const sanitizedEvents = input.pitEvents.slice(0, 20).map(sanitizePitEvent);
  if (sanitizedEvents.length === 0) {
    return { savedToCloud: false, entry: null };
  }

  const safeName = sanitizeDriverName(input.displayName);
  const pitAttempts = Math.max(1, Math.min(50, sanitizedEvents.length));
  const successfulSwaps = sanitizedEvents.filter((ev) => ev.success).length;
  const swapSuccessRatePct = Math.round((successfulSwaps / pitAttempts) * 1000) / 10;

  const avgEntrySpeedKmh =
    Math.round(
      (sanitizedEvents.reduce((sum, ev) => sum + ev.entryKmh, 0) / pitAttempts) * 10,
    ) / 10;
  const avgExitSpeedKmh =
    Math.round(
      (sanitizedEvents.reduce((sum, ev) => sum + ev.exitKmh, 0) / pitAttempts) * 10,
    ) / 10;
  const avgPitDurationMs = Math.max(
    0,
    Math.min(
      120000,
      Math.round(
        sanitizedEvents.reduce((sum, ev) => sum + ev.durationMs, 0) / pitAttempts,
      ),
    ),
  );

  const logId = `pitlog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const localUid = input.uid || 'local_driver';

  const entry: MechanicLogEntry = {
    id: logId,
    uid: localUid,
    displayName: safeName,
    trackId: input.trackId,
    carModel: input.carModel,
    primaryPump: normalizePump(input.primaryPump),
    pitAttempts,
    successfulSwaps,
    swapSuccessRatePct,
    avgEntrySpeedKmh,
    avgExitSpeedKmh,
    avgPitDurationMs,
    pitEvents: sanitizedEvents,
    createdAtMs: Date.now(),
    isLocalOnly: input.trackId === 'custom_track' || !input.uid || !input.emailVerified,
  };

  saveLocalMechanicLog(entry);

  if (input.trackId === 'custom_track' || !input.uid || !input.emailVerified) {
    return { savedToCloud: false, entry };
  }

  try {
    await setDoc(doc(db, 'mechanic_logs', logId), {
      uid: input.uid,
      displayName: safeName,
      trackId: input.trackId,
      carModel: input.carModel,
      primaryPump: entry.primaryPump,
      pitAttempts,
      successfulSwaps,
      swapSuccessRatePct,
      avgEntrySpeedKmh,
      avgExitSpeedKmh,
      avgPitDurationMs,
      pitEvents: sanitizedEvents,
      createdAt: serverTimestamp(),
    });

    const syncedEntry: MechanicLogEntry = { ...entry, isLocalOnly: false };
    saveLocalMechanicLog(syncedEntry);
    return { savedToCloud: true, entry: syncedEntry };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(error, OperationType.CREATE, `mechanic_logs/${logId}`);
    }
    return { savedToCloud: false, entry };
  }
}

export interface FetchMechanicLogsParams {
  uid: string | null;
  emailVerified: boolean;
  trackFilter: TrackId | 'all';
  carModelFilter: CarModelId | 'all';
}

export interface FetchMechanicLogsResult {
  entries: MechanicLogEntry[];
  source: 'firestore' | 'local_fallback';
  errorMessage: string | null;
}

function filterAndSortLogs(
  logs: MechanicLogEntry[],
  trackFilter: TrackId | 'all',
  carModelFilter: CarModelId | 'all',
): MechanicLogEntry[] {
  return logs
    .filter((entry) => {
      if (trackFilter !== 'all' && entry.trackId !== trackFilter) return false;
      if (carModelFilter !== 'all' && entry.carModel !== carModelFilter) return false;
      return true;
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

function mapDocToMechanicLog(id: string, d: Record<string, unknown>): MechanicLogEntry {
  const createdMs = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
  const rawEvents = Array.isArray(d.pitEvents) ? d.pitEvents : [];
  const pitEvents: PitStopEvent[] = rawEvents
    .filter((ev): ev is Record<string, unknown> => Boolean(ev && typeof ev === 'object'))
    .map((ev) =>
      sanitizePitEvent({
        bay: (Number(ev.bay ?? 2) as 1 | 2 | 3),
        fromPump: normalizePump(ev.fromPump),
        toPump: normalizePump(ev.toPump),
        entryKmh: Number(ev.entryKmh ?? 0),
        exitKmh: Number(ev.exitKmh ?? 0),
        success: Boolean(ev.success),
        durationMs: Number(ev.durationMs ?? 0),
        reason: (String(ev.reason ?? 'clean') as PitStopReason),
      }),
    );

  return {
    id,
    uid: String(d.uid ?? ''),
    displayName: String(d.displayName ?? 'Driver'),
    trackId: normalizeTrack(d.trackId),
    carModel: normalizeCarModel(d.carModel),
    primaryPump: normalizePump(d.primaryPump),
    pitAttempts: Number(d.pitAttempts ?? pitEvents.length ?? 1),
    successfulSwaps: Number(d.successfulSwaps ?? 0),
    swapSuccessRatePct: Number(d.swapSuccessRatePct ?? 0),
    avgEntrySpeedKmh: Number(d.avgEntrySpeedKmh ?? 0),
    avgExitSpeedKmh: Number(d.avgExitSpeedKmh ?? 0),
    avgPitDurationMs: Number(d.avgPitDurationMs ?? 0),
    pitEvents,
    createdAtMs: createdMs,
    isLocalOnly: false,
  };
}

export async function fetchMechanicLogs(
  params: FetchMechanicLogsParams,
): Promise<FetchMechanicLogsResult> {
  const localAll = loadLocalMechanicLogs();

  if (!params.uid || !params.emailVerified) {
    return {
      entries: filterAndSortLogs(localAll, params.trackFilter, params.carModelFilter),
      source: 'local_fallback',
      errorMessage: null,
    };
  }

  try {
    let snap;
    try {
      const q = query(
        collection(db, 'mechanic_logs'),
        where('uid', '==', params.uid),
        orderBy('createdAt', 'desc'),
        limit(60),
      );
      snap = await getDocs(q);
    } catch (innerErr) {
      const innerMsg = innerErr instanceof Error ? innerErr.message.toLowerCase() : '';
      if (
        innerMsg.includes('index') ||
        innerMsg.includes('failed-precondition') ||
        innerMsg.includes('failed_precondition')
      ) {
        // Fallback to single-field index query and sort client-side
        const simpleQ = query(
          collection(db, 'mechanic_logs'),
          where('uid', '==', params.uid),
          limit(60),
        );
        snap = await getDocs(simpleQ);
      } else {
        throw innerErr;
      }
    }

    const cloudEntries = snap.docs.map((docSnap) =>
      mapDocToMechanicLog(docSnap.id, docSnap.data() as Record<string, unknown>),
    );

    const localUnsynced = localAll.filter(
      (item) =>
        item.isLocalOnly &&
        !cloudEntries.some((cloudItem) => cloudItem.id === item.id),
    );

    const merged = filterAndSortLogs(
      [...cloudEntries, ...localUnsynced],
      params.trackFilter,
      params.carModelFilter,
    );

    return {
      entries: merged,
      source: 'firestore',
      errorMessage: null,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(error, OperationType.LIST, 'mechanic_logs');
    }
    return {
      entries: filterAndSortLogs(localAll, params.trackFilter, params.carModelFilter),
      source: 'local_fallback',
      errorMessage: msg,
    };
  }
}
