import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  MAX_UPGRADE_LEVEL,
  STARTING_CREDITS,
  TRACKS,
  UPGRADE_CATALOG,
  createAllDefaultUpgrades,
  createDefaultCarUpgrades,
  type CarModelId,
  type CarUpgradeLevels,
  type PlayerProfile,
  type PrizeBreakdown,
  type RaceMode,
  type TrackId,
  type UpgradeCategory,
} from '../types/game';

const LOCAL_PROFILE_KEY_PREFIX = 'apex_circuit_gt_profile_v1_';

function normalizeCarUpgrades(raw: unknown): Record<CarModelId, CarUpgradeLevels> {
  const defaults = createAllDefaultUpgrades();
  if (!raw || typeof raw !== 'object') return defaults;
  const src = raw as Record<string, unknown>;
  (
    ['gtr_spec', 'apex_proto', 'drift_v8', 'police_supercar', 'magnite_gt', 'aventador', 'f1_car'] as CarModelId[]
  ).forEach((carId) => {
    const item = src[carId];
    if (item && typeof item === 'object') {
      const m = item as Record<string, unknown>;
      defaults[carId] = {
        engine: clampLevel(m.engine),
        gearbox: clampLevel(m.gearbox),
        brakes: clampLevel(m.brakes),
        nitro: clampLevel(m.nitro),
      };
    } else {
      defaults[carId] = createDefaultCarUpgrades();
    }
  });
  return defaults;
}

function clampLevel(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.round(n)));
}

export function createDefaultProfile(uid = 'local_driver'): PlayerProfile {
  return {
    uid,
    credits: STARTING_CREDITS,
    totalEarned: 0,
    carUpgrades: createAllDefaultUpgrades(),
    updatedAtMs: Date.now(),
  };
}

export function loadLocalProfile(uid?: string | null): PlayerProfile {
  const key = `${LOCAL_PROFILE_KEY_PREFIX}${uid || 'local_driver'}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return createDefaultProfile(uid || 'local_driver');
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      uid: uid || parsed.uid || 'local_driver',
      credits:
        typeof parsed.credits === 'number' && Number.isFinite(parsed.credits)
          ? Math.max(0, Math.round(parsed.credits))
          : STARTING_CREDITS,
      totalEarned:
        typeof parsed.totalEarned === 'number' && Number.isFinite(parsed.totalEarned)
          ? Math.max(0, Math.round(parsed.totalEarned))
          : 0,
      carUpgrades: normalizeCarUpgrades(parsed.carUpgrades),
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
    };
  } catch {
    return createDefaultProfile(uid || 'local_driver');
  }
}

export function saveLocalProfile(profile: PlayerProfile): void {
  const key = `${LOCAL_PROFILE_KEY_PREFIX}${profile.uid || 'local_driver'}`;
  try {
    localStorage.setItem(key, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function calculateRacePrize(params: {
  trackId: TrackId;
  mode: RaceMode;
  position: number;
  totalCars: number;
  bestLapMs: number;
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

  const isPointToPoint = params.isPointToPoint ?? Boolean(TRACKS[params.trackId].isPointToPoint);
  const targetPaceBaselineMs = isPointToPoint ? 38000 : 52000;
  const paceBonusPrize = Math.max(
    50,
    Math.min(
      500,
      Math.round(Math.max(0, targetPaceBaselineMs - params.bestLapMs) * 0.015) + 60,
    ),
  );

  const nearMissPrize = Math.max(
    0,
    Math.min(600, Math.round(Math.max(0, Math.min(20000, params.nearMissBonusScore ?? 0)) * 0.25)),
  );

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

export async function fetchPlayerProfile(params: {
  uid: string | null;
  emailVerified: boolean;
}): Promise<PlayerProfile> {
  const localProfile = loadLocalProfile(params.uid);

  if (params.uid && params.emailVerified) {
    const docRef = doc(db, 'player_profiles', params.uid);
    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const d = snap.data();
        const cloudProfile: PlayerProfile = {
          uid: params.uid,
          credits: Math.max(0, Math.round(Number(d.credits ?? STARTING_CREDITS))),
          totalEarned: Math.max(0, Math.round(Number(d.totalEarned ?? 0))),
          carUpgrades: normalizeCarUpgrades(d.carUpgrades),
          updatedAtMs:
            d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : Date.now(),
        };
        saveLocalProfile(cloudProfile);
        return cloudProfile;
      }

      // First-time cloud sync: seed from local profile (bounded by security rules <= 50,000)
      const seedCredits = Math.min(50000, localProfile.credits);
      const seedEarned = Math.min(50000, localProfile.totalEarned);
      await setDoc(docRef, {
        uid: params.uid,
        credits: seedCredits,
        totalEarned: seedEarned,
        carUpgrades: localProfile.carUpgrades,
        updatedAt: serverTimestamp(),
      });
      const seeded: PlayerProfile = {
        ...localProfile,
        uid: params.uid,
        credits: seedCredits,
        totalEarned: seedEarned,
      };
      saveLocalProfile(seeded);
      return seeded;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        handleFirestoreError(error, OperationType.GET, `player_profiles/${params.uid}`);
      }
    }
  }

  // Fallback / offline sync with Node.js API store
  try {
    const res = await fetch(
      `/api/profile?uid=${encodeURIComponent(params.uid || 'local_driver')}`,
    );
    if (res.ok) {
      const json = (await res.json()) as { profile?: PlayerProfile };
      if (json.profile) {
        // Keep whichever has progress if offline local had higher totalEarned
        const chosen =
          localProfile.totalEarned > json.profile.totalEarned
            ? localProfile
            : json.profile;
        saveLocalProfile(chosen);
        return chosen;
      }
    }
  } catch {
    // Ignore offline server error
  }

  return localProfile;
}

export async function awardRacePrize(params: {
  uid: string | null;
  emailVerified: boolean;
  trackId: TrackId;
  mode: RaceMode;
  position: number;
  totalCars: number;
  bestLapMs: number;
  totalTimeMs: number;
  cleanBonusScore: number;
  nearMissBonusScore?: number;
  totalScore: number;
  isPointToPoint?: boolean;
}): Promise<{ profile: PlayerProfile; prize: PrizeBreakdown }> {
  const prize = calculateRacePrize(params);
  const currentLocal = loadLocalProfile(params.uid);

  const nextLocal: PlayerProfile = {
    ...currentLocal,
    uid: params.uid || 'local_driver',
    credits: currentLocal.credits + prize.totalCashEarned,
    totalEarned: currentLocal.totalEarned + prize.totalCashEarned,
    updatedAtMs: Date.now(),
  };

  // Mirror validated payout to Node.js backend store
  try {
    const apiRes = await fetch('/api/profile/payout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: params.uid || 'local_driver',
        trackId: params.trackId,
        mode: params.mode,
        position: params.position,
        totalCars: params.totalCars,
        bestLapMs: params.bestLapMs,
        totalTimeMs: params.totalTimeMs,
        cleanBonusScore: params.cleanBonusScore,
        nearMissBonusScore: params.nearMissBonusScore ?? 0,
        totalScore: params.totalScore,
        isPointToPoint: params.isPointToPoint,
      }),
    });
    if (apiRes.ok) {
      const json = (await apiRes.json()) as { profile?: PlayerProfile };
      if (json.profile && (!params.uid || !params.emailVerified)) {
        saveLocalProfile(json.profile);
        return { profile: json.profile, prize };
      }
    }
  } catch {
    // Continue with local & Firestore sync
  }

  if (params.uid && params.emailVerified) {
    const docRef = doc(db, 'player_profiles', params.uid);
    try {
      const updated = await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        if (snap.exists()) {
          const d = snap.data();
          const prevCredits = Math.max(0, Math.round(Number(d.credits ?? STARTING_CREDITS)));
          const prevEarned = Math.max(0, Math.round(Number(d.totalEarned ?? 0)));
          const nextCredits = Math.min(10_000_000, prevCredits + prize.totalCashEarned);
          const nextEarned = Math.min(10_000_000, prevEarned + prize.totalCashEarned);
          const carUpgrades = normalizeCarUpgrades(d.carUpgrades);

          tx.update(docRef, {
            credits: nextCredits,
            totalEarned: nextEarned,
            carUpgrades,
            updatedAt: serverTimestamp(),
          });

          return {
            uid: params.uid!,
            credits: nextCredits,
            totalEarned: nextEarned,
            carUpgrades,
            updatedAtMs: Date.now(),
          };
        }

        const freshCredits = Math.min(50000, STARTING_CREDITS + prize.totalCashEarned);
        const freshEarned = Math.min(50000, prize.totalCashEarned);
        const carUpgrades = currentLocal.carUpgrades;
        tx.set(docRef, {
          uid: params.uid!,
          credits: freshCredits,
          totalEarned: freshEarned,
          carUpgrades,
          updatedAt: serverTimestamp(),
        });
        return {
          uid: params.uid!,
          credits: freshCredits,
          totalEarned: freshEarned,
          carUpgrades,
          updatedAtMs: Date.now(),
        };
      });

      saveLocalProfile(updated);
      return { profile: updated, prize };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        handleFirestoreError(error, OperationType.WRITE, `player_profiles/${params.uid}`);
      }
    }
  }

  saveLocalProfile(nextLocal);
  return { profile: nextLocal, prize };
}

export async function purchaseCarUpgrade(params: {
  uid: string | null;
  emailVerified: boolean;
  currentProfile: PlayerProfile;
  carModel: CarModelId;
  category: UpgradeCategory;
}): Promise<{ ok: true; profile: PlayerProfile; cost: number; newLevel: number } | { ok: false; error: string }> {
  const { currentProfile, carModel, category } = params;
  const currentLvl = currentProfile.carUpgrades[carModel][category] ?? 0;
  if (currentLvl >= MAX_UPGRADE_LEVEL) {
    return { ok: false, error: 'Already at max Level 5.' };
  }
  const cost = UPGRADE_CATALOG[category].costs[currentLvl];
  if (currentProfile.credits < cost) {
    return { ok: false, error: `Need ${cost.toLocaleString()} CR.` };
  }

  // Validate against Node.js backend endpoint when available
  try {
    const apiRes = await fetch('/api/profile/upgrade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: params.uid || 'local_driver',
        carModel,
        category,
      }),
    });
    if (apiRes.ok) {
      const json = (await apiRes.json()) as {
        profile: PlayerProfile;
        cost: number;
        newLevel: number;
      };
      if (!params.uid || !params.emailVerified) {
        saveLocalProfile(json.profile);
        return {
          ok: true,
          profile: json.profile,
          cost: json.cost,
          newLevel: json.newLevel,
        };
      }
    }
  } catch {
    // Fallback to direct Firestore / local persistence
  }

  const nextLevel = currentLvl + 1;

  if (params.uid && params.emailVerified) {
    const docRef = doc(db, 'player_profiles', params.uid);
    try {
      const updated = await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        const base = snap.exists()
          ? {
              credits: Math.max(0, Math.round(Number(snap.data().credits ?? currentProfile.credits))),
              totalEarned: Math.max(0, Math.round(Number(snap.data().totalEarned ?? currentProfile.totalEarned))),
              carUpgrades: normalizeCarUpgrades(snap.data().carUpgrades),
            }
          : {
              credits: currentProfile.credits,
              totalEarned: currentProfile.totalEarned,
              carUpgrades: normalizeCarUpgrades(currentProfile.carUpgrades),
            };

        const cur = base.carUpgrades[carModel][category] ?? 0;
        if (cur >= MAX_UPGRADE_LEVEL) {
          throw new Error('Upgrade already maxed.');
        }
        const tierCost = UPGRADE_CATALOG[category].costs[cur];
        if (base.credits < tierCost) {
          throw new Error('Insufficient credits.');
        }

        const nextCredits = base.credits - tierCost;
        const nextUpgrades: Record<CarModelId, CarUpgradeLevels> = {
          ...base.carUpgrades,
          [carModel]: {
            ...base.carUpgrades[carModel],
            [category]: cur + 1,
          },
        };

        if (snap.exists()) {
          tx.update(docRef, {
            credits: nextCredits,
            totalEarned: base.totalEarned,
            carUpgrades: nextUpgrades,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(docRef, {
            uid: params.uid!,
            credits: Math.min(50000, nextCredits),
            totalEarned: Math.min(50000, base.totalEarned),
            carUpgrades: nextUpgrades,
            updatedAt: serverTimestamp(),
          });
        }

        return {
          uid: params.uid!,
          credits: nextCredits,
          totalEarned: base.totalEarned,
          carUpgrades: nextUpgrades,
          updatedAtMs: Date.now(),
        };
      });

      saveLocalProfile(updated);
      return { ok: true, profile: updated, cost, newLevel: nextLevel };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient permissions')) {
        handleFirestoreError(error, OperationType.WRITE, `player_profiles/${params.uid}`);
      }
      if (msg === 'Insufficient credits.' || msg === 'Upgrade already maxed.') {
        return { ok: false, error: msg };
      }
    }
  }

  const nextLocal: PlayerProfile = {
    ...currentProfile,
    credits: currentProfile.credits - cost,
    carUpgrades: {
      ...currentProfile.carUpgrades,
      [carModel]: {
        ...currentProfile.carUpgrades[carModel],
        [category]: nextLevel,
      },
    },
    updatedAtMs: Date.now(),
  };
  saveLocalProfile(nextLocal);
  return { ok: true, profile: nextLocal, cost, newLevel: nextLevel };
}
