import { useState } from 'react';
import { ChevronDown, ChevronUp, Wrench } from 'lucide-react';
import {
  CAR_MODELS,
  FUEL_PUMPS,
  PAINT_SWATCHES,
  TIRE_COMPOUNDS,
  createDefaultCarUpgrades,
  type AeroKit,
  type CarConfig,
  type CarModelId,
  type CarUpgradeLevels,
  type FuelPumpType,
  type LiveryStyle,
  type PaintFinish,
  type RimFinish,
  type RimStyle,
  type TireCompound,
  type TransmissionMode,
  type TuningSpec,
} from '../types/game';

interface GarageDockProps {
  config: CarConfig;
  upgrades?: CarUpgradeLevels;
  onChange: (next: CarConfig) => void;
  onOpenShop?: () => void;
}

type DockTab = 'chassis' | 'aero' | 'wheels' | 'fuel';

export function GarageDock({ config, upgrades, onChange, onOpenShop }: GarageDockProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>('chassis');

  const modelSpec = CAR_MODELS[config.carModel];
  const pumpSpec = FUEL_PUMPS[config.startingPump];
  const tireSpec = TIRE_COMPOUNDS[config.tireCompound];
  const activeUpgrades = upgrades ?? createDefaultCarUpgrades();
  const totalUpgradeStages =
    activeUpgrades.engine + activeUpgrades.gearbox + activeUpgrades.brakes + activeUpgrades.nitro;

  const speedStat = Math.min(
    100,
    Math.round(
      70 *
        modelSpec.speedBonus *
        (1 + activeUpgrades.engine * 0.035) *
        pumpSpec.speedMultiplier *
        (config.aeroKit === 'street' ? 1.03 : config.aeroKit === 'gt_wing' ? 1.0 : 0.97),
    ),
  );
  const accelStat = Math.min(
    100,
    Math.round(
      68 *
        modelSpec.accelBonus *
        (1 + activeUpgrades.engine * 0.03 + activeUpgrades.gearbox * 0.035) *
        pumpSpec.accelMultiplier *
        (config.tuning === 'drift' ? 1.06 : config.tuning === 'track' ? 1.04 : 1.0),
    ),
  );
  const gripStat = Math.min(
    100,
    Math.round(
      70 *
        modelSpec.gripBonus *
        (1 + activeUpgrades.brakes * 0.035) *
        (config.aeroKit === 'time_attack' ? 1.14 : config.aeroKit === 'gt_wing' ? 1.05 : 0.94) *
        tireSpec.gripMultiplier,
    ),
  );
  const economyStat = Math.min(
    100,
    Math.round(100 / pumpSpec.burnRateMultiplier * 0.72),
  );

  const update = (patch: Partial<CarConfig>) => onChange({ ...config, ...patch });

  return (
    <div
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none"
      style={{ width: 'min(940px, 94vw)' }}
    >
      {/* Collapse / Expand toggle */}
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-300 hover:text-white bg-[#11151d]/95 border border-white/10 rounded-t-lg transition-colors cursor-pointer"
      >
        {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span>{collapsed ? 'Show Customization Dock' : 'Hide Controls'}</span>
      </button>

      {!collapsed && (
        <div className="pointer-events-auto w-full bg-[#10141c]/95 border border-white/12 rounded-xl p-4 shadow-2xl">
          {/* Header strip: Model Summary + Live Stats + Category Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-white/10">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>{modelSpec.classLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-amber-300">
                  Stage {totalUpgradeStages}/20
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-slate-300">
                  ENG {activeUpgrades.engine} · GBX {activeUpgrades.gearbox} · BRK {activeUpgrades.brakes} · NOS {activeUpgrades.nitro}
                </span>
              </div>
              <div className="flex items-center gap-3 mt-0.5">
                <h2 className="font-display text-lg font-bold text-white leading-tight">
                  {modelSpec.label}
                </h2>
                {onOpenShop && (
                  <button
                    type="button"
                    onClick={onOpenShop}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wrench className="w-3 h-3" />
                    <span>Upgrade Car</span>
                  </button>
                )}
              </div>
            </div>

            {/* Live Performance Readout */}
            <div className="flex items-center gap-5 text-xs">
              <div className="w-20">
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Speed</span>
                  <span className="font-mono-tabular text-slate-200">{speedStat}</span>
                </div>
                <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div className="h-full bg-amber-400" style={{ width: `${speedStat}%` }} />
                </div>
              </div>
              <div className="w-20">
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Accel</span>
                  <span className="font-mono-tabular text-slate-200">{accelStat}</span>
                </div>
                <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div className="h-full bg-cyan-400" style={{ width: `${accelStat}%` }} />
                </div>
              </div>
              <div className="w-20">
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Grip</span>
                  <span className="font-mono-tabular text-slate-200">{gripStat}</span>
                </div>
                <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-400" style={{ width: `${gripStat}%` }} />
                </div>
              </div>
              <div className="w-20">
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Range</span>
                  <span className="font-mono-tabular text-slate-200">{economyStat}</span>
                </div>
                <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div className="h-full bg-slate-200" style={{ width: `${economyStat}%` }} />
                </div>
              </div>
            </div>

            {/* Category Tabs */}
            <div className="flex items-center gap-1 p-1 bg-[#0b0e14] rounded-lg border border-white/10">
              {(
                [
                  ['chassis', 'Chassis & Paint'],
                  ['aero', 'Aero & Livery'],
                  ['wheels', 'Wheels & Tune'],
                  ['fuel', 'Petrol Pump'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === id
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Tab Body */}
          <div className="pt-3">
            {activeTab === 'chassis' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                {/* Car Model Selector */}
                <div>
                  <div className="text-xs font-medium text-slate-400 mb-2">Car Model</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(CAR_MODELS) as CarModelId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() =>
                          id === 'police_supercar'
                            ? update({
                                carModel: 'police_supercar',
                                bodyColor: '#1E232B',
                                paintFinish: 'matte',
                              })
                            : id === 'magnite_gt'
                              ? update({
                                  carModel: 'magnite_gt',
                                  bodyColor: '#B91C1C',
                                  paintFinish: 'metallic',
                                  rimStyle: 'five_spoke',
                                  rimFinish: 'silver',
                                })
                              : id === 'aventador'
                                ? update({
                                    carModel: 'aventador',
                                    bodyColor: '#E68A00',
                                    paintFinish: 'metallic',
                                    rimStyle: 'mesh_forged',
                                    rimFinish: 'anthracite',
                                  })
                                : id === 'f1_car'
                                  ? update({
                                      carModel: 'f1_car',
                                      bodyColor: '#D92626',
                                      paintFinish: 'gloss',
                                      rimStyle: 'turbofan',
                                      rimFinish: 'anthracite',
                                    })
                                  : update({ carModel: id })
                        }
                        className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                          config.carModel === id
                            ? 'bg-white/15 border-amber-400 text-white'
                            : 'bg-[#151b26] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {CAR_MODELS[id].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Body Paint Swatches */}
                <div>
                  <div className="text-xs font-medium text-slate-400 mb-2">Body Paint</div>
                  <div className="flex items-center gap-2">
                    {PAINT_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.name}
                        aria-label={sw.name}
                        onClick={() => update({ bodyColor: sw.hex })}
                        className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                          config.bodyColor === sw.hex
                            ? 'border-amber-400 scale-110'
                            : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* Paint Finish */}
                <div>
                  <div className="text-xs font-medium text-slate-400 mb-2">Clearcoat Finish</div>
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        ['gloss', 'Gloss'],
                        ['metallic', 'Metallic'],
                        ['matte', 'Satin Matte'],
                      ] as Array<[PaintFinish, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => update({ paintFinish: id })}
                        className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                          config.paintFinish === id
                            ? 'bg-white/15 border-amber-400 text-white'
                            : 'bg-[#151b26] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'aero' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div>
                  <div className="text-xs font-medium text-slate-400 mb-2">Aero & Wing Kit</div>
                  <div className="flex items-center gap-2">
                    {(
                      [
                        ['street', 'Street Lip'],
                        ['gt_wing', 'Track GT Wing'],
                        ['time_attack', 'Time-Attack Dual'],
                      ] as Array<[AeroKit, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => update({ aeroKit: id })}
                        className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                          config.aeroKit === id
                            ? 'bg-white/15 border-amber-400 text-white'
                            : 'bg-[#151b26] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-400 mb-2">Racing Livery</div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        ['clean', 'Solid'],
                        ['twin_stripe', 'Twin Stripes'],
                        ['side_number', 'Number #07'],
                        ['carbon_hood', 'Carbon Hood'],
                      ] as Array<[LiveryStyle, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => update({ livery: id })}
                        className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                          config.livery === id
                            ? 'bg-white/15 border-amber-400 text-white'
                            : 'bg-[#151b26] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'wheels' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <div className="space-y-2.5">
                  <div>
                    <div className="text-xs font-medium text-slate-400 mb-1.5">Wheel Rim Style</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['five_spoke', '5-Spoke'],
                          ['mesh_forged', 'Forged Mesh'],
                          ['turbofan', 'Turbofan'],
                        ] as Array<[RimStyle, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => update({ rimStyle: id })}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                            config.rimStyle === id
                              ? 'bg-white/15 border-amber-400 text-white'
                              : 'bg-[#151b26] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-400 mb-1.5">Rim Finish</div>
                    <div className="flex gap-1.5">
                      {(
                        [
                          ['silver', 'Alloy Silver'],
                          ['anthracite', 'Anthracite'],
                          ['gold', 'Race Gold'],
                        ] as Array<[RimFinish, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => update({ rimFinish: id })}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                            config.rimFinish === id
                              ? 'bg-white/15 border-amber-400 text-white'
                              : 'bg-[#151b26] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <div className="text-xs font-medium text-slate-400 mb-1.5">Suspension Setup</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['balanced', 'Balanced'],
                          ['drift', 'Drift Angle'],
                          ['track', 'Track Stiff'],
                        ] as Array<[TuningSpec, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => update({ tuning: id })}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                            config.tuning === id
                              ? 'bg-white/15 border-amber-400 text-white'
                              : 'bg-[#151b26] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-400 mb-1.5">
                      Transmission (Toggle with T in Race)
                    </div>
                    <div className="flex gap-1.5">
                      {(
                        [
                          ['auto', 'Automatic (6-Spd)'],
                          ['manual', 'Manual Sequential (E/Q)'],
                        ] as Array<[TransmissionMode, string]>
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => update({ transmission: id })}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                            config.transmission === id
                              ? 'bg-white/15 border-cyan-400 text-white'
                              : 'bg-[#151b26] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-400 mb-1.5">
                    Starting Tire Compound
                  </div>
                  <div className="flex gap-1.5 mb-2">
                    {(['hard', 'medium', 'soft'] as TireCompound[]).map((id) => {
                      const tSpec = TIRE_COMPOUNDS[id];
                      const selected = config.tireCompound === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => update({ tireCompound: id })}
                          className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap cursor-pointer ${
                            selected
                              ? 'bg-[#17202e] text-white'
                              : 'bg-[#151b26] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                          style={selected ? { borderColor: tSpec.accentHex } : undefined}
                        >
                          {tSpec.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[11px] text-slate-400 leading-relaxed">
                    <span className="font-semibold" style={{ color: tireSpec.accentHex }}>
                      {tireSpec.name}:
                    </span>{' '}
                    {tireSpec.tagline}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'fuel' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(Object.keys(FUEL_PUMPS) as FuelPumpType[]).map((pumpId) => {
                  const p = FUEL_PUMPS[pumpId];
                  const selected = config.startingPump === pumpId;
                  return (
                    <button
                      key={pumpId}
                      type="button"
                      onClick={() => update({ startingPump: pumpId })}
                      className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#17202e] border-amber-400'
                          : 'bg-[#131822] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-display text-sm font-bold text-white">
                          Bay 0{p.bayNumber} · {p.name}
                        </span>
                        <span
                          className="text-[11px] font-mono-tabular font-semibold"
                          style={{ color: p.accentHex }}
                        >
                          {p.shortLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{p.tagline}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
