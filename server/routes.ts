import express from 'express';
import { TRACK_NODE_BLUEPRINTS, getTrackNodeBlueprint } from '../src/shared/trackNodes.ts';
import { TRACKS, UPGRADE_CATALOG, type CarModelId, type RaceMode, type TrackId } from '../src/types/game.ts';
import { gameStore } from './store.ts';
import {
  calculateRacePrize,
  isValidCarModelId,
  isValidTrackId,
  isValidUpgradeCategory,
  sanitizeId,
  validateLeaderboardPayload,
} from './validation.ts';

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'apex-circuit-gt-api',
      nodeVersion: process.version,
      timestamp: Date.now(),
    });
  });

  // Single-source-of-truth track metadata & named track/pit node definitions
  router.get('/tracks', (_req, res) => {
    const items = (Object.keys(TRACKS) as TrackId[]).map((id) => ({
      ...TRACKS[id],
      nodes: TRACK_NODE_BLUEPRINTS[id],
    }));
    res.json({ tracks: items });
  });

  router.get('/tracks/:trackId/nodes', (req, res) => {
    const { trackId } = req.params;
    if (!isValidTrackId(trackId)) {
      res.status(404).json({ error: `Unknown trackId "${trackId}".` });
      return;
    }
    res.json({
      track: TRACKS[trackId],
      nodes: getTrackNodeBlueprint(trackId),
    });
  });

  // Leaderboards query & validated submission
  router.get('/leaderboards', (req, res) => {
    const rawTrack = req.query.trackId;
    const rawCar = req.query.carModel;
    const rawSort = req.query.sortBy;
    const rawLimit = req.query.limit;

    const trackId =
      typeof rawTrack === 'string' && rawTrack.length > 0
        ? isValidTrackId(rawTrack)
          ? rawTrack
          : null
        : undefined;
    if (trackId === null) {
      res.status(400).json({ error: 'Invalid trackId filter.' });
      return;
    }

    let carModel: CarModelId | 'all' = 'all';
    if (typeof rawCar === 'string' && rawCar !== 'all' && rawCar.length > 0) {
      if (!isValidCarModelId(rawCar)) {
        res.status(400).json({ error: 'Invalid carModel filter.' });
        return;
      }
      carModel = rawCar;
    }

    const sortBy =
      rawSort === 'bestLapMs' || rawSort === 'bestScore' || rawSort === 'totalTimeMs'
        ? rawSort
        : 'totalTimeMs';
    const limitCount = rawLimit ? Number(rawLimit) : 10;

    const entries = gameStore.queryLeaderboards({
      trackId,
      carModel,
      sortBy,
      limitCount: Number.isFinite(limitCount) ? limitCount : 10,
    });
    res.json({ entries, source: 'node_api' });
  });

  router.post('/leaderboards', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const validation = validateLeaderboardPayload(body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    if (validation.data.trackId === 'custom_track') {
      res.status(400).json({ error: 'Custom tracks are stored on local leaderboards.' });
      return;
    }
    const saved = gameStore.upsertLeaderboard(validation.data);
    res.status(201).json({ entry: saved });
  });

  // Player economy & Upgrade Shop catalog + mutations
  router.get('/shop/catalog', (_req, res) => {
    res.json({ catalog: UPGRADE_CATALOG });
  });

  router.get('/profile', (req, res) => {
    const uid = sanitizeId(req.query.uid, 'local_driver');
    const profile = gameStore.getOrCreateProfile(uid);
    res.json({ profile });
  });

  router.post('/profile/payout', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isValidTrackId(body.trackId)) {
      res.status(400).json({ error: 'Invalid trackId for payout.' });
      return;
    }
    const mode: RaceMode = body.mode === 'time_trial' ? 'time_trial' : 'grand_prix';
    const bestLapMs = Number(body.bestLapMs);
    const totalTimeMs = Number(body.totalTimeMs);
    if (!Number.isFinite(bestLapMs) || bestLapMs < 5000 || !Number.isFinite(totalTimeMs) || totalTimeMs < 5000) {
      res.status(400).json({ error: 'Rejected impossible race times on payout.' });
      return;
    }

    const uid = sanitizeId(body.uid, 'local_driver');
    const position = Number(body.position ?? 1);
    const totalCars = Number(body.totalCars ?? 4);
    const cleanBonusScore = Number(body.cleanBonusScore ?? 0);
    const nearMissBonusScore = Number(body.nearMissBonusScore ?? 0);
    const totalScore = Number(body.totalScore ?? 0);
    const isPointToPoint =
      body.trackId === 'custom_track' && typeof body.isPointToPoint === 'boolean'
        ? body.isPointToPoint
        : Boolean(TRACKS[body.trackId].isPointToPoint);

    const prize = calculateRacePrize({
      mode,
      position: Number.isFinite(position) ? position : 1,
      totalCars: Number.isFinite(totalCars) ? totalCars : 4,
      bestLapMs,
      totalTimeMs,
      cleanBonusScore: Number.isFinite(cleanBonusScore) ? cleanBonusScore : 0,
      nearMissBonusScore: Number.isFinite(nearMissBonusScore)
        ? Math.max(0, Math.min(20000, nearMissBonusScore))
        : 0,
      totalScore: Number.isFinite(totalScore) ? totalScore : 0,
      isPointToPoint,
    });

    const profile = gameStore.awardCash(uid, prize.totalCashEarned);
    res.json({ profile, prize });
  });

  router.post('/profile/upgrade', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isValidCarModelId(body.carModel)) {
      res.status(400).json({ error: 'Invalid carModel.' });
      return;
    }
    if (!isValidUpgradeCategory(body.category)) {
      res.status(400).json({ error: 'Invalid upgrade category.' });
      return;
    }
    const uid = sanitizeId(body.uid, 'local_driver');
    const result = gameStore.purchaseUpgrade({
      uid,
      carModel: body.carModel,
      category: body.category,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      profile: result.profile,
      cost: result.cost,
      newLevel: result.newLevel,
    });
  });

  return router;
}
