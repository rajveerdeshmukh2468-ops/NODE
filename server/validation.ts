import {
  CAR_MODELS,
  FUEL_PUMPS,
  MAX_UPGRADE_LEVEL,
  TRACKS,
  UPGRADE_CATALOG,
  type CarModelId,
  type FuelPumpType,
  type PrizeBreakdown,
  type RaceMode,
  type TrackId,
  type UpgradeCategory,
} from '../src/types/game.ts';

export const VALID_TRACK_IDS = Object.keys(TRACKS) as TrackId[];
export const VALID_CAR_IDS = Object.keys(CAR_MODELS) as CarModelId[];
export const VALID_PUMP_IDS = Object.keys(FUEL_PUMPS) as FuelPumpType[];
export const VALID_UPGRADE_CATEGORIES = Object.keys(UPGRADE_CATALOG) as UpgradeCategory[];

export function isValidTrackId(value: unknown): value is TrackId {
  return typeof value === 'string' && VALID_TRACK_IDS.includes(value as TrackId);
}

export function isValidCarModelId(value: unknown): value is CarModelId {
  return typeof value === 'string' && VALID_CAR_IDS.includes(value as CarModelId);
}

export function isValidFuelPump(value: unknown): value is FuelPumpType {
  return typeof value === 'string' && VALID_PUMP_IDS.includes(value as FuelPumpType);
}

export function isValidUpgradeCategory(value: unknown): value is UpgradeCategory {
  return typeof value === 'string' && VALID_UPGRADE_CATEGORIES.includes(value as UpgradeCategory);
}

export function sanitizeId(raw: unknown, fallback = 'local_driver'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || fallback;
}

export function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Driver 01';
  const cleaned = raw.replace(/[^a-zA-Z0-9 _.-]/g, '').trim().slice(0, 24);
  return cleaned || 'Driver 01';
}

export function calculateRacePrize(params: {
  mode: RaceMode;
  position: number;
  totalCars: number;
  bestLapMs: number;
  totalTimeMs: number;
  cleanBonusScore: number;
  nearMissBonusScore?: number;
  totalScore: number;
  isPointToPoint?: boolean;
}): PrizeBreakdown {
  const safePos = Math.max(1, Math.min(4, Math.round(params.position)));
  const safeCars = Math.max(1, Math.min(4, Math.round(params.totalCars)));

  let placementPrize = 450;
  if (params.mode === 'grand_prix') {
    if (safePos === 1) placementPrize = 1200;
    else if (safePos === 2) placementPrize = 800;
    else if (safePos === 3) placementPrize = 500;
    else placementPrize = 300;
    if (safeCars <= 1) placementPrize = 650;
  } else {
    placementPrize = 600;
  }

  const cleanBonusPrize = Math.max(
    0,
    Math.min(450, Math.round(Math.max(0, params.cleanBonusScore) * 0.4)),
  );

  // Target baseline: straightway sprint ~18s-35s, multi-lap GP ~85s-130s
  const targetPaceBaselineMs = params.isPointToPoint ? 38000 : 52000;
  const paceBonusPrize = Math.max(
    50,
    Math.min(
      500,
      Math.round(Math.max(0, targetPaceBaselineMs - params.bestLapMs) * 0.015) + 60,
    ),
  );

  const clampedNearMiss = Math.max(
    0,
    Math.min(20000, Number.isFinite(params.nearMissBonusScore) ? Number(params.nearMissBonusScore) : 0),
  );
  const nearMissPrize = Math.max(0, Math.min(600, Math.round(clampedNearMiss * 0.25)));

  const mechanicsBonusPrize = Math.max(
    0,
    Math.min(750, Math.round(Math.max(0, params.totalScore) * 0.08) + nearMissPrize),
  );

  const totalCashEarned = Math.min(
    4000,
    placementPrize + cleanBonusPrize + paceBonusPrize + mechanicsBonusPrize,
  );

  return {
    placementPrize,
    cleanBonusPrize,
    paceBonusPrize,
    mechanicsBonusPrize,
    totalCashEarned,
  };
}

export interface ValidatedLeaderboardInput {
  uid: string;
  displayName: string;
  trackId: TrackId;
  carModel: CarModelId;
  bestLapMs: number;
  totalTimeMs: number;
  bestScore: number;
  primaryPump: FuelPumpType;
  pumpSwaps: number;
  bodyColor: string;
}

export function validateLeaderboardPayload(
  body: Record<string, unknown>,
): { ok: true; data: ValidatedLeaderboardInput } | { ok: false; error: string } {
  if (!isValidTrackId(body.trackId)) {
    return { ok: false, error: 'Invalid trackId.' };
  }
  if (!isValidCarModelId(body.carModel)) {
    return { ok: false, error: 'Invalid carModel.' };
  }
  if (!isValidFuelPump(body.primaryPump)) {
    return { ok: false, error: 'Invalid primaryPump.' };
  }

  const bestLapMs = Number(body.bestLapMs);
  const totalTimeMs = Number(body.totalTimeMs);
  const bestScore = Number(body.bestScore ?? 0);
  const pumpSwaps = Number(body.pumpSwaps ?? 0);

  if (!Number.isFinite(bestLapMs) || bestLapMs < 5000 || bestLapMs > 3600000) {
    return {
      ok: false,
      error: 'Rejected impossible bestLapMs (must be between 5,000ms and 3,600,000ms).',
    };
  }
  if (!Number.isFinite(totalTimeMs) || totalTimeMs < 5000 || totalTimeMs > 10800000) {
    return {
      ok: false,
      error: 'Rejected impossible totalTimeMs (must be between 5,000ms and 10,800,000ms).',
    };
  }
  if (totalTimeMs + 250 < bestLapMs) {
    return {
      ok: false,
      error: 'Rejected inconsistent times: totalTimeMs cannot be less than bestLapMs.',
    };
  }
  if (!Number.isFinite(bestScore) || bestScore < 0 || bestScore > 100000) {
    return { ok: false, error: 'Invalid bestScore range (0..100000).' };
  }
  if (!Number.isFinite(pumpSwaps) || pumpSwaps < 0 || pumpSwaps > 50) {
    return { ok: false, error: 'Invalid pumpSwaps count (0..50).' };
  }

  const rawColor = typeof body.bodyColor === 'string' ? body.bodyColor : '#D92626';
  const bodyColor = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : '#D92626';

  return {
    ok: true,
    data: {
      uid: sanitizeId(body.uid),
      displayName: sanitizeDisplayName(body.displayName),
      trackId: body.trackId,
      carModel: body.carModel,
      bestLapMs: Math.round(bestLapMs),
      totalTimeMs: Math.round(totalTimeMs),
      bestScore: Math.round(bestScore),
      primaryPump: body.primaryPump,
      pumpSwaps: Math.round(pumpSwaps),
      bodyColor,
    },
  };
}

export function validateUpgradeCost(
  category: UpgradeCategory,
  currentLevel: number,
): { ok: true; nextLevel: number; cost: number } | { ok: false; error: string } {
  if (currentLevel < 0 || currentLevel >= MAX_UPGRADE_LEVEL) {
    return { ok: false, error: `Upgrade ${category} is already at max level (${MAX_UPGRADE_LEVEL}).` };
  }
  const spec = UPGRADE_CATALOG[category];
  const cost = spec.costs[currentLevel];
  if (typeof cost !== 'number' || cost <= 0) {
    return { ok: false, error: 'Invalid upgrade tier cost.' };
  }
  return { ok: true, nextLevel: currentLevel + 1, cost };
}
