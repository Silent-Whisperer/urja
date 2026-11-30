import { RotateCcw } from 'lucide-react';
import { DEFAULT_OPTIMISATION_PARAMS } from '../simulation/factoryModel';
import { createMpTariffForVoltage } from '../simulation/mpTariff';
import type {
  OptimisationParams,
  OptimisationResult,
  TariffProfile,
  VoltageLevelKv,
} from '../simulation/types';
import { BaselineVsOptimisedChart } from './EnergyCharts';

interface Props {
  params: OptimisationParams;
  onChangeParams: (next: OptimisationParams) => void;
  optimisation: OptimisationResult;
  tariff: TariffProfile;
  onChangeTariff: (next: TariffProfile) => void;
  useOptimised: boolean;
  onToggleMode: (opt: boolean) => void;
}

export function OptimiserView({
  params,
  onChangeParams,
  optimisation,
  tariff,
  onChangeTariff,
  useOptimised,
  onToggleMode,
}: Props) {
  const { baselineSummary: base, optimisedSummary: opt, explanation } = optimisation;

  const updateField = <K extends keyof OptimisationParams>(key: K, value: OptimisationParams[K]) => {
    onChangeParams({ ...params, [key]: value });
  };

  const updateTariffField = <K extends keyof TariffProfile>(key: K, value: TariffProfile[K]) => {
    onChangeTariff({ ...tariff, [key]: value });
  };

  const handleVoltageChange = (kv: VoltageLevelKv) => {
    if (tariff.state === 'Madhya Pradesh') {
      onChangeTariff(createMpTariffForVoltage(kv));
    } else {
      updateTariffField('voltageLevelKv', kv);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              India-Specific Energy Optimisation Engine
            </h2>
            <span
              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                tariff.verificationStatus === 'Verified Official Order'
                  ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                  : 'border-amber-200 bg-amber-50 text-[#B45309]'
              }`}
            >
              {tariff.verificationStatus}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-slate-600">
            {tariff.state} · {tariff.discom} · {tariff.categoryCode} · Valid {tariff.validityPeriod}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Source: {tariff.officialSource} ({tariff.tariffVersion})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              onChangeParams(DEFAULT_OPTIMISATION_PARAMS);
              if (tariff.state === 'Madhya Pradesh') {
                onChangeTariff(createMpTariffForVoltage(11));
              }
            }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={() => onToggleMode(!useOptimised)}
            className={`whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
              useOptimised
                ? 'bg-[#15803D] text-white hover:bg-[#166534]'
                : 'bg-[#0B1526] text-white hover:bg-slate-800'
            }`}
          >
            {useOptimised ? 'Optimised Schedule Active on Twin' : 'Apply Optimised Schedule to Twin'}
          </button>
        </div>
      </div>

      {/* Baseline vs Optimised Comparison Banner */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Projected Monthly Electricity Bill</div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-semibold text-[#15803D]">
              ₹{opt.projectedMonthlyBillInr.toLocaleString('en-IN')}
            </span>
            <span className="text-xs text-slate-400 line-through">
              ₹{base.projectedMonthlyBillInr.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="mt-1 text-xs font-medium text-[#15803D]">
            Saves ₹{optimisation.monthlySavingsInr.toLocaleString('en-IN')}/mo ({optimisation.billReductionPct}%)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Peak HT Demand (Billing MD)</div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-semibold text-slate-900">{opt.peakDemandKva} kVA</span>
            <span className="text-xs text-slate-400 line-through">{base.peakDemandKva} kVA</span>
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Shaved {optimisation.peakReductionKva} kVA · Billed {opt.billedDemandKva} kVA (75% floor)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Production Output Parity</div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-semibold text-slate-900">
              {opt.totalLoadKwh.toLocaleString('en-IN')} kWh
            </span>
            <span className="text-xs text-slate-500">/day</span>
          </div>
          <div className="mt-1 text-xs font-medium text-[#15803D]">
            Identical to Baseline ({base.totalLoadKwh.toLocaleString('en-IN')} kWh) · End SoC {opt.endOfDaySocPct}%
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Renewable Share &amp; Carbon</div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-semibold text-[#15803D]">{opt.renewableSharePct}%</span>
            <span className="text-xs text-slate-400 line-through">{base.renewableSharePct}%</span>
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Avoids {optimisation.co2AvoidedMonthlyTonnes} t CO₂/mo (CEA v21.0)
          </div>
        </div>
      </div>

      {/* Parameter Sliders + Configurable Tariff Engine + Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Constraints & Configurable Tariff Parameters */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Plant Constraints &amp; Asset Sizing
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Adjust solar PV, battery capacity, or shift durations to rerun the 24h DP solver.
            </p>

            <div className="mt-4 space-y-3.5 text-xs">
              <div>
                <div className="flex justify-between font-medium text-slate-700">
                  <label htmlFor="opt-solar">Rooftop Solar PV Capacity</label>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{params.solarCapacityKwp} kWp</span>
                </div>
                <input
                  id="opt-solar"
                  type="range"
                  min={100}
                  max={600}
                  step={20}
                  value={params.solarCapacityKwp}
                  onChange={(e) => updateField('solarCapacityKwp', Number(e.target.value))}
                  className="urja-slider mt-1 w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-medium text-slate-700">
                  <label htmlFor="opt-bess">BESS Nameplate Storage</label>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{params.bessCapacityKwh} kWh</span>
                </div>
                <input
                  id="opt-bess"
                  type="range"
                  min={150}
                  max={1000}
                  step={50}
                  value={params.bessCapacityKwh}
                  onChange={(e) => updateField('bessCapacityKwh', Number(e.target.value))}
                  className="urja-slider mt-1 w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-medium text-slate-700">
                  <label htmlFor="opt-cap">Peak Demand Target Cap</label>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{params.peakDemandCapKva} kVA</span>
                </div>
                <input
                  id="opt-cap"
                  type="range"
                  min={220}
                  max={550}
                  step={10}
                  value={params.peakDemandCapKva}
                  onChange={(e) => updateField('peakDemandCapKva', Number(e.target.value))}
                  className="urja-slider mt-1 w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-medium text-slate-700">
                  <label htmlFor="opt-furnace">Furnace Melt Requirement</label>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {params.furnaceBatchHours} hrs (by {String(params.furnaceDeadlineHour).padStart(2, '0')}:00)
                  </span>
                </div>
                <input
                  id="opt-furnace"
                  type="range"
                  min={5}
                  max={13}
                  step={1}
                  value={params.furnaceBatchHours}
                  onChange={(e) => updateField('furnaceBatchHours', Number(e.target.value))}
                  className="urja-slider mt-1 w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-medium text-slate-700">
                  <label htmlFor="opt-cnc">CNC Machining Shift Duration</label>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{params.cncShiftHours} hrs/day</span>
                </div>
                <input
                  id="opt-cnc"
                  type="range"
                  min={6}
                  max={14}
                  step={1}
                  value={params.cncShiftHours}
                  onChange={(e) => updateField('cncShiftHours', Number(e.target.value))}
                  className="urja-slider mt-1 w-full"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <label htmlFor="opt-night" className="font-medium text-slate-700">
                  Allow Off-Peak Night BESS Pre-Charge (-15% ToD)
                </label>
                <input
                  id="opt-night"
                  type="checkbox"
                  checked={params.allowNightGridCharge}
                  onChange={(e) => updateField('allowNightGridCharge', e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#0B1526]"
                />
              </div>
            </div>
          </div>

          {/* Configurable India Tariff Engine Panel */}
          <div className="rounded-xl border border-slate-200 bg-white p-5" data-testid="tariff-config-panel">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Configurable Tariff Parameters ({tariff.state})
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              ToD applies strictly to energy charges only; fixed demand uses 75% contract floor.
            </p>

            <div className="mt-3 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700">HT Supply Voltage Slab</label>
                <div className="mt-1 grid grid-cols-4 gap-1.5">
                  {([11, 33, 132, 220] as const).map((kv) => (
                    <button
                      key={kv}
                      type="button"
                      onClick={() => handleVoltageChange(kv)}
                      className={`rounded-md border py-1 font-mono text-[11px] font-semibold transition-colors ${
                        tariff.voltageLevelKv === kv
                          ? 'border-[#0B1526] bg-[#0B1526] text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white'
                      }`}
                    >
                      {kv} kV
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="tar-lf-low" className="block text-[11px] font-medium text-slate-600">
                    Energy ≤50% LF (₹/kWh)
                  </label>
                  <input
                    id="tar-lf-low"
                    type="number"
                    step={0.05}
                    min={1}
                    max={20}
                    value={tariff.energyRateUpTo50LfInr}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      onChangeTariff({ ...tariff, energyRateUpTo50LfInr: v, baseEnergyRateInr: v });
                    }}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="tar-lf-high" className="block text-[11px] font-medium text-slate-600">
                    Energy &gt;50% LF (₹/kWh)
                  </label>
                  <input
                    id="tar-lf-high"
                    type="number"
                    step={0.05}
                    min={1}
                    max={20}
                    value={tariff.energyRateAbove50LfInr}
                    onChange={(e) => updateTariffField('energyRateAbove50LfInr', Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="tar-demand" className="block text-[11px] font-medium text-slate-600">
                    Fixed Demand (₹/kVA)
                  </label>
                  <input
                    id="tar-demand"
                    type="number"
                    step={5}
                    min={50}
                    max={1500}
                    value={tariff.demandChargePerKvaInr}
                    onChange={(e) => updateTariffField('demandChargePerKvaInr', Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="tar-fppas" className="block text-[11px] font-medium text-slate-600">
                    FPPAS (₹/kWh)
                  </label>
                  <input
                    id="tar-fppas"
                    type="number"
                    step={0.02}
                    min={0}
                    max={5}
                    value={tariff.fppasInrPerKwh}
                    onChange={(e) => updateTariffField('fppasInrPerKwh', Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="tar-cd" className="block text-[11px] font-medium text-slate-600">
                    Contract Demand (kVA)
                  </label>
                  <input
                    id="tar-cd"
                    type="number"
                    step={25}
                    min={200}
                    max={2000}
                    value={tariff.contractDemandKva}
                    onChange={(e) => updateTariffField('contractDemandKva', Number(e.target.value) || 100)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="tar-pf" className="block text-[11px] font-medium text-slate-600">
                    Operating Power Factor
                  </label>
                  <input
                    id="tar-pf"
                    type="number"
                    step={0.01}
                    min={0.75}
                    max={1.0}
                    value={tariff.powerFactor}
                    onChange={(e) =>
                      updateTariffField('powerFactor', Math.min(1, Math.max(0.7, Number(e.target.value) || 0.96)))
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Chart + 6-Part Explainable Optimisation Panel */}
        <div className="space-y-6 lg:col-span-8">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-semibold text-slate-900">
              24-Hour Load Shifting &amp; Time-of-Day Arbitrage
            </h3>
            <div className="mt-3">
              <BaselineVsOptimisedChart
                baseline={optimisation.baselineHourly}
                optimised={optimisation.optimisedHourly}
              />
            </div>
          </div>

          {/* 6-Part Explainable Mathematical Optimisation Panel */}
          <div className="rounded-xl border border-slate-200 bg-white p-5" data-testid="optimisation-explanation-panel">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Optimisation Explanation &amp; Mathematical Audit
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-700">{explanation.whatChangedSummary}</p>

            {/* Per-Machine Schedule Deltas */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-2">Rescheduled Machine</th>
                    <th className="px-2 py-2">Baseline Hours</th>
                    <th className="px-2 py-2">Optimised Hours</th>
                    <th className="px-2 py-2 text-right">Work (kWh)</th>
                    <th className="py-2 pl-2">Engineering Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {explanation.rescheduledMachines.map((m) => (
                    <tr key={m.assetId}>
                      <td className="py-2 pr-2 font-medium text-slate-900">{m.assetName}</td>
                      <td className="px-2 py-2 font-mono text-[11px] text-slate-500">
                        {m.baselineHours.map((h) => `${String(h).padStart(2, '0')}h`).join(', ')}
                      </td>
                      <td className="px-2 py-2 font-mono text-[11px] font-semibold text-[#15803D]">
                        {m.optimisedHours.map((h) => `${String(h).padStart(2, '0')}h`).join(', ')}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-[11px] text-slate-800 tabular-nums">
                        {m.baselineKwh} → {m.optimisedKwh}
                      </td>
                      <td className="py-2 pl-2 text-slate-600">{m.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5 text-xs">
                <div className="font-semibold text-slate-900">Why Selected &amp; Cost Avoided Breakdown</div>
                <ul className="mt-2 space-y-1.5 text-slate-600">
                  {explanation.selectionRationale.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
                <div className="mt-3 border-t border-slate-200 pt-2 font-mono text-[11px] text-slate-800 tabular-nums">
                  <div>
                    ToD + Solar Energy Saved: ₹{explanation.costAvoidedBreakdown.todArbitrageAndSolarInr.toLocaleString('en-IN')}/mo
                  </div>
                  <div>
                    Demand Charge Saved: ₹{explanation.costAvoidedBreakdown.demandChargeSavedInr.toLocaleString('en-IN')}/mo
                  </div>
                  <div>
                    FPPAS, PF &amp; Export Delta: ₹
                    {(
                      explanation.costAvoidedBreakdown.totalMonthlySavedInr -
                      explanation.costAvoidedBreakdown.todArbitrageAndSolarInr -
                      explanation.costAvoidedBreakdown.demandChargeSavedInr
                    ).toLocaleString('en-IN')}
                    /mo
                  </div>
                  <div className="mt-0.5 font-semibold text-[#15803D]">
                    Total Monthly Saved: ₹{explanation.costAvoidedBreakdown.totalMonthlySavedInr.toLocaleString('en-IN')}/mo
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5 text-xs">
                <div className="font-semibold text-slate-900">Constraints Respected &amp; Trade-Offs</div>
                <ul className="mt-2 space-y-1 text-slate-600">
                  {explanation.constraintsRespected.map((c, i) => (
                    <li key={i}>✓ {c}</li>
                  ))}
                </ul>
                <div className="mt-2.5 border-t border-slate-200 pt-2 font-semibold text-slate-800">
                  Operational Trade-Offs
                </div>
                <ul className="mt-1 space-y-1 text-slate-600">
                  {explanation.tradeOffsIntroduced.map((t, i) => (
                    <li key={i}>! {t}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h4 className="font-display text-sm font-semibold text-slate-900">
                Recommended Dispatch Actions
              </h4>
              <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-700">
                {optimisation.recommendations.map((rec, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="font-mono font-semibold text-[#15803D]">{String(idx + 1).padStart(2, '0')}.</span>
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h4 className="font-display text-sm font-semibold text-slate-900">
                Tariff Rules &amp; Calculation Basis
              </h4>
              <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
                {optimisation.assumptions.map((asm, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="font-mono font-semibold text-slate-400">·</span>
                    <span>{asm}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* 24-Hour Optimised Dispatch Schedule Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Optimised 24-Hour Dispatch Schedule &amp; AC Conservation Audit
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Hour</th>
                <th className="px-2 py-2">ToD Band</th>
                <th className="px-2 py-2 text-right">Rate (₹)</th>
                <th className="px-2 py-2 text-right">Load (kW)</th>
                <th className="px-2 py-2 text-right">Solar (kW)</th>
                <th className="px-2 py-2 text-right">BESS (kW)</th>
                <th className="px-2 py-2 text-right">SoC</th>
                <th className="px-2 py-2 text-right">Grid (kW)</th>
                <th className="px-2 py-2 text-right">Loss (kW)</th>
                <th className="py-2 pl-3">Active Flexible Loads</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {optimisation.optimisedHourly.map((pt) => {
                const activeLabels: string[] = [];
                if (pt.activeAssets.induction_furnace) activeLabels.push('Furnace');
                if (pt.activeAssets.cnc_line) activeLabels.push('CNC');
                if (pt.activeAssets.ev_charging) activeLabels.push('EV');
                return (
                  <tr key={pt.hour} className="hover:bg-slate-50">
                    <td className="py-1.5 pr-3 font-medium text-slate-900">{pt.label}</td>
                    <td className="px-2 py-1.5 font-sans text-slate-700">{pt.todBand}</td>
                    <td className="px-2 py-1.5 text-right text-slate-700">₹{pt.effectiveRateInrPerKwh.toFixed(2)}</td>
                    <td className="px-2 py-1.5 text-right font-medium text-slate-900">{pt.totalLoadKw}</td>
                    <td className="px-2 py-1.5 text-right text-[#15803D]">{pt.solarAvailableKw}</td>
                    <td
                      className={`px-2 py-1.5 text-right font-medium ${
                        pt.bessPowerKw < 0
                          ? 'text-[#15803D]'
                          : pt.bessPowerKw > 0
                            ? 'text-[#2563EB]'
                            : 'text-slate-400'
                      }`}
                    >
                      {pt.bessPowerKw < 0 ? `CHG ${Math.abs(pt.bessPowerKw)}` : pt.bessPowerKw > 0 ? `DIS ${pt.bessPowerKw}` : '0'}
                    </td>
                    <td className="px-2 py-1.5 text-right text-slate-700">{pt.bessSocPct}%</td>
                    <td className="px-2 py-1.5 text-right text-slate-900">{pt.gridImportKw}</td>
                    <td className="px-2 py-1.5 text-right text-slate-500">{pt.systemLossesKw}</td>
                    <td className="py-1.5 pl-3 font-sans text-slate-600">
                      {activeLabels.length > 0 ? activeLabels.join(', ') : 'Baseload Only'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
