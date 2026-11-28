import { useState } from 'react';
import { ArrowRight, Coins, Cog, Disc, Gauge, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import {
  CAR_MODELS,
  MAX_UPGRADE_LEVEL,
  UPGRADE_CATALOG,
  type CarModelId,
  type PlayerProfile,
  type UpgradeCategory,
} from '../types/game';

interface UpgradeShopPanelProps {
  profile: PlayerProfile;
  selectedCarModel: CarModelId;
  onSelectCarModel: (carModel: CarModelId) => void;
  onPurchaseUpgrade: (carModel: CarModelId, category: UpgradeCategory) => Promise<void>;
  onFocusCategory?: (category: UpgradeCategory | null) => void;
  purchasingKey: string | null;
  errorMessage: string | null;
  onStartRace: () => void;
  onClose: () => void;
}

const CATEGORY_ICONS: Record<UpgradeCategory, typeof Gauge> = {
  engine: Gauge,
  gearbox: Cog,
  brakes: Disc,
  nitro: Zap,
};

const VISUAL_HARDWARE_NOTES: Record<UpgradeCategory, (level: number) => string> = {
  engine: (lvl) =>
    lvl === 0
      ? 'Lv 1+: Front intercooler · Lv 2+: Burnt-Ti exhaust · Lv 3+: Hood vents'
      : lvl < 2
        ? 'Installed: Front intercooler · Next: Burnt-titanium exhaust tips'
        : lvl < 3
          ? 'Installed: Intercooler & Ti exhaust · Next: Carbon hood louvers'
          : lvl < 5
            ? 'Installed: Quad Ti tips & hood vents · Next: Twin-turbo intake rings'
            : 'Installed: Intercooler, Quad Burnt-Ti Exhaust, Hood Vents & Turbo Rings',
  gearbox: (lvl) =>
    lvl === 0
      ? 'Lv 1+: Carbon side-skirt blades · Lv 2+: Multi-fin rear diffuser'
      : lvl < 2
        ? 'Installed: Carbon side skirts · Next: 3-fin rear diffuser strakes'
        : lvl < 4
          ? 'Installed: Side skirts & 3-fin diffuser · Next: 5-fin aero strakes'
          : 'Installed: Carbon Side Skirts, Cyan Aero Fins & 5-Fin Rear Diffuser',
  brakes: (lvl) =>
    lvl === 0
      ? 'Lv 1+: Coilover drop · Lv 2+: Gold calipers · Lv 4+: Cyan ceramic discs'
      : lvl < 2
        ? 'Installed: Track stance drop · Next: Endurance gold calipers'
        : lvl < 4
          ? 'Installed: Gold calipers & larger rotors · Next: Cyan ceramic rotors'
          : 'Installed: Cyan Ceramic Calipers, Oversized Rotors & Lowered Stance',
  nitro: (lvl) =>
    lvl === 0
      ? 'Lv 1+: Anodized NOS bottle · Lv 3+: Twin bottles & longer flame jet'
      : lvl < 3
        ? 'Installed: Anodized NOS canister · Next: Twin-bottle rack & bigger jet'
        : 'Installed: Twin Anodized NOS Bottles & Extended Dual Exhaust Flames',
};

function getBuildTierLabel(totalStages: number): string {
  if (totalStages === 0) return 'Stock Spec';
  if (totalStages <= 4) return 'Street Tuned';
  if (totalStages <= 9) return 'Clubsport Spec';
  if (totalStages <= 14) return 'Track Spec';
  if (totalStages <= 19) return 'Pro GT Spec';
  return 'Apex Maxed';
}

function getBaseHp(carModel: CarModelId): number {
  if (carModel === 'f1_car') return 950;
  if (carModel === 'aventador') return 770;
  if (carModel === 'police_supercar') return 635;
  if (carModel === 'apex_proto') return 620;
  if (carModel === 'drift_v8') return 590;
  if (carModel === 'magnite_gt') return 555;
  return 560;
}

export function UpgradeShopPanel({
  profile,
  selectedCarModel,
  onSelectCarModel,
  onPurchaseUpgrade,
  onFocusCategory,
  purchasingKey,
  errorMessage,
  onStartRace,
  onClose,
}: UpgradeShopPanelProps) {
  const [hoveredCategory, setHoveredCategory] = useState<UpgradeCategory | null>(null);

  const carSpec = CAR_MODELS[selectedCarModel];
  const upgrades = profile.carUpgrades[selectedCarModel];
  const totalStages =
    upgrades.engine + upgrades.gearbox + upgrades.brakes + upgrades.nitro;
  const maxTotalStages = MAX_UPGRADE_LEVEL * 4;
  const buildTier = getBuildTierLabel(totalStages);

  // Pick next balanced affordable upgrade for 1-click Auto-Upgrade
  const categories = Object.keys(UPGRADE_CATALOG) as UpgradeCategory[];
  const affordableCandidates = categories
    .filter((cat) => {
      const lvl = upgrades[cat] ?? 0;
      return lvl < MAX_UPGRADE_LEVEL && profile.credits >= UPGRADE_CATALOG[cat].costs[lvl];
    })
    .sort((a, b) => {
      const lvlDiff = (upgrades[a] ?? 0) - (upgrades[b] ?? 0);
      if (lvlDiff !== 0) return lvlDiff;
      return UPGRADE_CATALOG[a].costs[upgrades[a] ?? 0] - UPGRADE_CATALOG[b].costs[upgrades[b] ?? 0];
    });
  const recommendedCategory = affordableCandidates[0] ?? null;
  const recommendedCost =
    recommendedCategory !== null
      ? UPGRADE_CATALOG[recommendedCategory].costs[upgrades[recommendedCategory] ?? 0]
      : null;

  const previewCategory =
    hoveredCategory && (upgrades[hoveredCategory] ?? 0) < MAX_UPGRADE_LEVEL
      ? hoveredCategory
      : null;

  const nextUpgrades = previewCategory
    ? {
        ...upgrades,
        [previewCategory]: Math.min(MAX_UPGRADE_LEVEL, (upgrades[previewCategory] ?? 0) + 1),
      }
    : upgrades;

  const baseHp = getBaseHp(selectedCarModel);
  const currentHp = baseHp + upgrades.engine * 18;
  const previewHp = baseHp + nextUpgrades.engine * 18;

  const estTopSpeedKmh = Math.round(
    52 * carSpec.speedBonus * (1 + upgrades.engine * 0.035) * 3.6,
  );
  const previewTopSpeedKmh = Math.round(
    52 * carSpec.speedBonus * (1 + nextUpgrades.engine * 0.035) * 3.6,
  );

  const shiftLatencyMs = Math.round(260 * Math.max(0.4, 1 - upgrades.gearbox * 0.12));
  const previewShiftLatencyMs = Math.round(
    260 * Math.max(0.4, 1 - nextUpgrades.gearbox * 0.12),
  );

  const gripRating = Math.round(
    carSpec.gripBonus * (1 + upgrades.brakes * 0.035) * 100,
  );
  const previewGripRating = Math.round(
    carSpec.gripBonus * (1 + nextUpgrades.brakes * 0.035) * 100,
  );

  const boostDurationSec = Number(
    (3.6 / Math.max(0.45, 1 - upgrades.nitro * 0.11)).toFixed(1),
  );
  const previewBoostDurationSec = Number(
    (3.6 / Math.max(0.45, 1 - nextUpgrades.nitro * 0.11)).toFixed(1),
  );

  const handleHoverCategory = (cat: UpgradeCategory | null) => {
    setHoveredCategory(cat);
    onFocusCategory?.(cat);
  };

  return (
    <div className="fixed inset-0 top-14 z-20 pointer-events-none flex flex-col lg:flex-row lg:items-stretch lg:justify-between p-4 lg:p-6 gap-4 overflow-y-auto lg:overflow-hidden">
      {/* Left Open 3D Showroom Overlay (pointer-events-none so user can orbit car freely) */}
      <div className="hidden lg:flex flex-col justify-between flex-1 pointer-events-none select-none py-2 pl-1">
        <div className="max-w-sm bg-[#0b0f16]/75 backdrop-blur-sm border border-white/10 rounded-xl px-4 py-3">
          <div className="text-[11px] text-slate-400">
            {carSpec.classLabel} · {buildTier} · Stage {totalStages}/{maxTotalStages}
          </div>
          <div className="font-display text-xl font-bold text-white mt-0.5">
            {carSpec.label}
          </div>
          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
            Drag anywhere on the showroom floor to inspect 3D performance hardware installed on your car.
          </p>
        </div>

        <div className="max-w-md bg-[#0b0f16]/70 backdrop-blur-sm border border-white/10 rounded-xl px-4 py-2.5 text-xs text-slate-300">
          {hoveredCategory ? (
            <span>
              <strong className="text-amber-400">{UPGRADE_CATALOG[hoveredCategory].name}:</strong>{' '}
              {VISUAL_HARDWARE_NOTES[hoveredCategory](upgrades[hoveredCategory] ?? 0)}
            </span>
          ) : (
            <span>
              Hover any upgrade module to inspect 3D hardware &amp; before/after dyno gains.
            </span>
          )}
        </div>
      </div>

      {/* Right Docked Tuning & Upgrade Bay */}
      <div className="pointer-events-auto w-full lg:w-[600px] xl:w-[650px] lg:max-h-full lg:overflow-y-auto bg-[#10141c]/95 backdrop-blur-md border border-white/14 rounded-2xl p-5 shadow-2xl flex flex-col justify-between gap-4">
        <div>
          {/* Header & Wallet */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div>
              <div className="text-xs text-slate-400">
                Performance Tuning Bay · {buildTier}
              </div>
              <h2 className="font-display text-xl font-bold text-white mt-0.5">
                Upgrade {carSpec.label}
              </h2>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="px-3.5 py-1.5 rounded-xl bg-[#151b26] border border-amber-400/35 flex items-center gap-2.5">
                <Coins className="w-4 h-4 text-amber-400" />
                <div>
                  <div className="text-[10px] text-slate-400 leading-none">Available Cash</div>
                  <div className="font-mono-tabular text-base font-bold text-amber-400 leading-tight">
                    {profile.credits.toLocaleString()} CR
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#161c26] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Back to Garage
              </button>
            </div>
          </div>

          {/* Chassis Selector Strip */}
          <div className="py-3 border-b border-white/10 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(CAR_MODELS) as CarModelId[]).map((carId) => {
                const active = selectedCarModel === carId;
                const u = profile.carUpgrades[carId];
                const totalLv = u.engine + u.gearbox + u.brakes + u.nitro;
                return (
                  <button
                    key={carId}
                    type="button"
                    onClick={() => onSelectCarModel(carId)}
                    className={`px-3 py-1.5 rounded-lg border text-left transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#192334] border-amber-400 text-white'
                        : 'bg-[#141a24] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-bold leading-tight">{CAR_MODELS[carId].label}</div>
                    <div className="text-[10px] text-slate-400 font-mono-tabular">
                      Stage {totalLv}/{maxTotalStages}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live Dyno Spec Readout with Before -> After Delta */}
            <div className="grid grid-cols-5 gap-2 text-right bg-[#0b0e14] border border-white/10 rounded-xl px-3.5 py-2.5">
              <div>
                <div className="text-[10px] text-slate-400">Output</div>
                <div className="font-mono-tabular text-xs font-bold text-amber-400">
                  {currentHp} HP
                </div>
                {previewHp > currentHp && (
                  <div className="font-mono-tabular text-[10px] text-emerald-400">
                    → {previewHp} HP
                  </div>
                )}
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Base Vmax</div>
                <div className="font-mono-tabular text-xs font-bold text-white">
                  {estTopSpeedKmh} km/h
                </div>
                {previewTopSpeedKmh > estTopSpeedKmh && (
                  <div className="font-mono-tabular text-[10px] text-emerald-400">
                    → {previewTopSpeedKmh} km/h
                  </div>
                )}
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Shift Delay</div>
                <div className="font-mono-tabular text-xs font-bold text-cyan-400">
                  {shiftLatencyMs} ms
                </div>
                {previewShiftLatencyMs < shiftLatencyMs && (
                  <div className="font-mono-tabular text-[10px] text-emerald-400">
                    → {previewShiftLatencyMs} ms
                  </div>
                )}
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Apex Grip</div>
                <div className="font-mono-tabular text-xs font-bold text-emerald-400">
                  {gripRating}%
                </div>
                {previewGripRating > gripRating && (
                  <div className="font-mono-tabular text-[10px] text-emerald-400">
                    → {previewGripRating}%
                  </div>
                )}
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Nitro Tank</div>
                <div className="font-mono-tabular text-xs font-bold text-sky-400">
                  {boostDurationSec.toFixed(1)}s
                </div>
                {previewBoostDurationSec > boostDurationSec && (
                  <div className="font-mono-tabular text-[10px] text-emerald-400">
                    → {previewBoostDurationSec.toFixed(1)}s
                  </div>
                )}
              </div>
            </div>

            {/* Quick Balanced Auto-Upgrade Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#141a24] border border-white/10 rounded-xl px-3.5 py-2.5">
              <div className="text-xs text-slate-300">
                {totalStages >= maxTotalStages ? (
                  <span className="text-emerald-400 font-semibold">
                    All 20 stages installed on {carSpec.label}.
                  </span>
                ) : recommendedCategory ? (
                  <span>
                    Recommended next:{' '}
                    <strong className="text-white">
                      {UPGRADE_CATALOG[recommendedCategory].name} Lv{' '}
                      {(upgrades[recommendedCategory] ?? 0) + 1}
                    </strong>
                  </span>
                ) : (
                  <span className="text-slate-400">
                    Race on any circuit or Alpine Highway to earn more CR.
                  </span>
                )}
              </div>

              {recommendedCategory && recommendedCost !== null && (
                <button
                  type="button"
                  disabled={purchasingKey !== null}
                  onMouseEnter={() => handleHoverCategory(recommendedCategory)}
                  onMouseLeave={() => handleHoverCategory(null)}
                  onClick={() => void onPurchaseUpgrade(selectedCarModel, recommendedCategory)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    Auto-Upgrade · {recommendedCost.toLocaleString()} CR
                  </span>
                </button>
              )}
            </div>
          </div>

          {errorMessage && (
            <div className="mt-3 px-4 py-2 rounded-lg bg-red-950/60 border border-red-500/40 text-xs text-red-200">
              {errorMessage}
            </div>
          )}

          {/* 4 Performance Upgrade Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-4">
            {categories.map((category) => {
              const spec = UPGRADE_CATALOG[category];
              const level = upgrades[category] ?? 0;
              const isMax = level >= MAX_UPGRADE_LEVEL;
              const nextCost = isMax ? null : spec.costs[level];
              const canAfford = nextCost !== null && profile.credits >= nextCost;
              const isBuying = purchasingKey === `${selectedCarModel}:${category}`;
              const Icon = CATEGORY_ICONS[category];

              return (
                <div
                  key={category}
                  onMouseEnter={() => handleHoverCategory(category)}
                  onMouseLeave={() => handleHoverCategory(null)}
                  className={`p-3.5 rounded-xl bg-[#141a24] border flex flex-col justify-between gap-3 transition-colors ${
                    hoveredCategory === category ? 'border-amber-400/50' : 'border-white/10'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center border border-white/10 bg-[#0d1118] shrink-0"
                          style={{ color: spec.accentHex }}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="font-display text-sm font-bold text-white leading-tight">
                            {spec.name}
                          </h3>
                          <div className="text-[11px] text-slate-400">{spec.perLevelStatGain}</div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono-tabular text-xs font-bold text-white">
                          Lv {level}/{MAX_UPGRADE_LEVEL}
                        </div>
                        <div
                          className="text-[10px] font-mono-tabular"
                          style={{ color: spec.accentHex }}
                        >
                          {level === 0 ? 'Stock' : spec.effectsSummary(level)}
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
                      {VISUAL_HARDWARE_NOTES[category](level)}
                    </p>

                    {/* 5-Stage Progress Bar */}
                    <div className="grid grid-cols-5 gap-1.5 mt-2.5">
                      {[1, 2, 3, 4, 5].map((step) => (
                        <div
                          key={step}
                          className="h-1.5 rounded-sm transition-colors"
                          style={{
                            backgroundColor:
                              step <= level ? spec.accentHex : 'rgba(255,255,255,0.08)',
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/8">
                    <div className="text-[11px]">
                      {isMax ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Max Stage</span>
                        </span>
                      ) : (
                        <div>
                          <span className="text-slate-400">Lv {level + 1}: </span>
                          <span className="font-mono-tabular font-bold text-amber-400">
                            {nextCost!.toLocaleString()} CR
                          </span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isMax || !canAfford || isBuying}
                      onClick={() => void onPurchaseUpgrade(selectedCarModel, category)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        isMax
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 cursor-default'
                          : canAfford && !isBuying
                            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                            : 'bg-[#1b2230] text-slate-500 border border-white/10 cursor-not-allowed'
                      }`}
                    >
                      {isMax
                        ? 'Maxed'
                        : isBuying
                          ? 'Installing...'
                          : canAfford
                            ? `Upgrade · ${nextCost!.toLocaleString()} CR`
                            : 'Need More CR'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="text-xs text-slate-400">
            Career Earned:{' '}
            <span className="font-mono-tabular text-slate-200 font-semibold">
              {profile.totalEarned.toLocaleString()} CR
            </span>
          </div>
          <button
            type="button"
            onClick={onStartRace}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Test Upgraded {carSpec.label}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
