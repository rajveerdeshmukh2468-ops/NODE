import fs from 'node:fs';
import path from 'node:path';
import {
  STARTING_CREDITS,
  createAllDefaultUpgrades,
  type CarModelId,
  type LeaderboardEntry,
  type PlayerProfile,
  type TrackId,
  type UpgradeCategory,
} from '../src/types/game.ts';
import {
  sanitizeId,
  validateUpgradeCost,
  type ValidatedLeaderboardInput,
} from './validation.ts';

interface PersistentStoreData {
  leaderboards: LeaderboardEntry[];
  profiles: Record<string, PlayerProfile>;
}

const DEFAULT_STORE_PATH = path.resolve(
  process.cwd(),
  process.env.DATA_STORE_PATH || '.apex-data/db.json',
);

export class LocalJsonStore {
  private filePath: string;
  private data: PersistentStoreData = {
    leaderboards: [],
    profiles: {},
  };

  constructor(filePath = DEFAULT_STORE_PATH) {
    this.filePath = filePath;
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistentStoreData>;
        this.data = {
          leaderboards: Array.isArray(parsed.leaderboards) ? parsed.leaderboards : [],
          profiles:
            parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
        };
      }
    } catch {
      this.data = { leaderboards: [], profiles: {} };
    }
  }

  private persist(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Keep running in-memory if filesystem write is unavailable
    }
  }

  public queryLeaderboards(params: {
    trackId?: TrackId;
    carModel?: CarModelId | 'all';
    sortBy?: 'totalTimeMs' | 'bestLapMs' | 'bestScore';
    limitCount?: number;
  }): LeaderboardEntry[] {
    const sortBy = params.sortBy ?? 'totalTimeMs';
    const limitCount = Math.max(1, Math.min(50, params.limitCount ?? 10));

    return this.data.leaderboards
      .filter((item) => {
        if (params.trackId && item.trackId !== params.trackId) return false;
        if (params.carModel && params.carModel !== 'all' && item.carModel !== params.carModel) {
          return false;
        }
        return true;
      })
      .sort((a, b) =>
        sortBy === 'bestScore' ? b.bestScore - a.bestScore : a[sortBy] - b[sortBy],
      )
      .slice(0, limitCount);
  }

  public upsertLeaderboard(input: ValidatedLeaderboardInput): LeaderboardEntry {
    const id = `${input.trackId}_${input.carModel}_${input.uid}`;
    const idx = this.data.leaderboards.findIndex((item) => item.id === id);
    const now = Date.now();

    if (idx >= 0) {
      const prev = this.data.leaderboards[idx];
      const updated: LeaderboardEntry = {
        ...prev,
        displayName: input.displayName,
        bestLapMs: Math.min(prev.bestLapMs, input.bestLapMs),
        totalTimeMs: Math.min(prev.totalTimeMs, input.totalTimeMs),
        bestScore: Math.max(prev.bestScore, input.bestScore),
        racesCompleted: prev.racesCompleted + 1,
        primaryPump: input.primaryPump,
        pumpSwaps: input.pumpSwaps,
        bodyColor: input.bodyColor,
        updatedAtMs: now,
      };
      this.data.leaderboards[idx] = updated;
      this.persist();
      return updated;
    }

    const created: LeaderboardEntry = {
      id,
      uid: input.uid,
      displayName: input.displayName,
      trackId: input.trackId,
      carModel: input.carModel,
      bestLapMs: input.bestLapMs,
      totalTimeMs: input.totalTimeMs,
      bestScore: input.bestScore,
      racesCompleted: 1,
      primaryPump: input.primaryPump,
      pumpSwaps: input.pumpSwaps,
      bodyColor: input.bodyColor,
      isPublic: true,
      updatedAtMs: now,
    };
    this.data.leaderboards.push(created);
    this.persist();
    return created;
  }

  public getOrCreateProfile(rawUid?: string): PlayerProfile {
    const uid = sanitizeId(rawUid, 'local_driver');
    const existing = this.data.profiles[uid];
    if (existing) {
      const defaults = createAllDefaultUpgrades();
      const mergedUpgrades = { ...defaults };
      for (const carId of Object.keys(defaults) as CarModelId[]) {
        if (existing.carUpgrades && existing.carUpgrades[carId]) {
          mergedUpgrades[carId] = {
            ...defaults[carId],
            ...existing.carUpgrades[carId],
          };
        }
      }
      if (
        !existing.carUpgrades ||
        !existing.carUpgrades.police_supercar ||
        !existing.carUpgrades.magnite_gt ||
        !existing.carUpgrades.aventador ||
        !existing.carUpgrades.f1_car
      ) {
        const normalized: PlayerProfile = {
          ...existing,
          carUpgrades: mergedUpgrades,
        };
        this.data.profiles[uid] = normalized;
        this.persist();
        return normalized;
      }
      return existing;
    }

    const fresh: PlayerProfile = {
      uid,
      credits: STARTING_CREDITS,
      totalEarned: 0,
      carUpgrades: createAllDefaultUpgrades(),
      updatedAtMs: Date.now(),
    };
    this.data.profiles[uid] = fresh;
    this.persist();
    return fresh;
  }

  public awardCash(rawUid: string, cashAmount: number): PlayerProfile {
    const safeCash = Math.max(0, Math.min(25000, Math.round(cashAmount)));
    const profile = this.getOrCreateProfile(rawUid);
    const updated: PlayerProfile = {
      ...profile,
      credits: Math.min(10_000_000, profile.credits + safeCash),
      totalEarned: Math.min(10_000_000, profile.totalEarned + safeCash),
      updatedAtMs: Date.now(),
    };
    this.data.profiles[profile.uid] = updated;
    this.persist();
    return updated;
  }

  public purchaseUpgrade(params: {
    uid: string;
    carModel: CarModelId;
    category: UpgradeCategory;
  }): { ok: true; profile: PlayerProfile; cost: number; newLevel: number } | { ok: false; error: string; status: number } {
    const profile = this.getOrCreateProfile(params.uid);
    const carUpgrades = profile.carUpgrades[params.carModel];
    const currentLevel = carUpgrades[params.category] ?? 0;

    const tierCheck = validateUpgradeCost(params.category, currentLevel);
    if (!tierCheck.ok) {
      return { ok: false, error: tierCheck.error, status: 400 };
    }

    if (profile.credits < tierCheck.cost) {
      return {
        ok: false,
        error: `Insufficient credits: need ${tierCheck.cost} CR, wallet has ${profile.credits} CR.`,
        status: 400,
      };
    }

    const updated: PlayerProfile = {
      ...profile,
      credits: profile.credits - tierCheck.cost,
      carUpgrades: {
        ...profile.carUpgrades,
        [params.carModel]: {
          ...carUpgrades,
          [params.category]: tierCheck.nextLevel,
        },
      },
      updatedAtMs: Date.now(),
    };
    this.data.profiles[profile.uid] = updated;
    this.persist();

    return {
      ok: true,
      profile: updated,
      cost: tierCheck.cost,
      newLevel: tierCheck.nextLevel,
    };
  }
}

export const gameStore = new LocalJsonStore();
