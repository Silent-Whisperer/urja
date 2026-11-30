import { calculateBessAutonomy } from '../simulation/factoryModel';
import type { EmergencyScenarioId, EmergencySimulationResult } from '../simulation/types';

interface MultiFlags {
  gridLoss: boolean;
  solarDrop: boolean;
  bessDerate: boolean;
  dgFault: boolean;
}

interface Props {
  scenarioId: EmergencyScenarioId;
  onSelectScenario: (id: EmergencyScenarioId) => void;
  bessSocPct: number;
  onChangeBessSoc: (soc: number) => void;
  dgFuelLitres: number;
  onChangeDgFuel: (litres: number) => void;
  multiFlags: MultiFlags;
  onChangeMultiFlags: (next: MultiFlags) => void;
  result: EmergencySimulationResult;
  hour: number;
  bessRoundTripEffPct?: number;
}

const SCENARIO_BUTTONS: Array<{
  id: EmergencyScenarioId;
  label: string;
  sub: string;
}> = [
  { id: 'normal', label: 'Nominal Operation', sub: 'Grid-tied standard' },
  { id: 'grid_failure', label: 'Complete Grid Failure', sub: '11 kV feeder outage' },
  { id: 'partial_feeder', label: 'Partial Feeder Derate', sub: '150 kW voltage sag cap' },
  { id: 'demand_spike', label: 'Sudden Demand Spike', sub: '+140 kW furnace surge' },
  { id: 'solar_drop', label: 'Solar Generation Drop', sub: '-75% monsoon cloud' },
  { id: 'battery_degradation', label: 'Battery Degradation', sub: '65% SOH · 50% PCS' },
  { id: 'generator_failure', label: 'DG Backup Failure', sub: '320 kVA DG offline' },
  { id: 'multi_disruption', label: 'Multi-Disruption', sub: 'Compound contingency' },
];

export function ResilienceView({
  scenarioId,
  onSelectScenario,
  bessSocPct,
  onChangeBessSoc,
  dgFuelLitres,
  onChangeDgFuel,
  multiFlags,
  onChangeMultiFlags,
  result,
  hour,
  bessRoundTripEffPct = 92,
}: Props) {
  const severityClasses =
    result.severity === 'Critical'
      ? 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#991B1B]'
      : result.severity === 'Elevated'
        ? 'border-[#D97706]/30 bg-[#D97706]/5 text-[#92400E]'
        : 'border-[#15803D]/30 bg-[#15803D]/5 text-[#166534]';

  // Live audit of full un-shed factory load vs active BESS capacity, SOH, & PCS limit
  const fullPlantAudit = calculateBessAutonomy({
    bessCapacityKwh: result.bessAvailableCapacityKwh,
    bessSocPct,
    bessReservePct: 10,
    protectedLoadKw: result.totalDemandBeforeKw,
    bessMaxPowerKw: result.bessMaxDischargeKw,
    bessRoundTripEffPct,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Grid Resilience &amp; Emergency Contingency Simulator
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Simulated contingency logic at {String(hour).padStart(2, '0')}:00 IST · Priority shedding, PCS inverter checks &amp; DG fuel physics
          </p>
        </div>

        <div className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold ${severityClasses}`}>
          State: {result.severity} · {result.title}
        </div>
      </div>

      {/* Simulated Control Logic Notice */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        <span className="font-semibold text-slate-800">Simulation Boundary:</span> Relay trip times, load-shedding actions, and restoration ETAs below represent modelled microgrid protection logic — not live physical breaker actuation.
      </div>

      {/* Interactive 8-Scenario Contingency Trigger Grid */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
        {SCENARIO_BUTTONS.map((sc) => {
          const active = scenarioId === sc.id;
          return (
            <button
              key={sc.id}
              type="button"
              data-testid={`resilience-btn-${sc.id}`}
              onClick={() => onSelectScenario(sc.id)}
              className={`rounded-xl border p-3 text-left transition-colors ${
                active
                  ? 'border-[#0B1526] bg-[#0B1526] text-white'
                  : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-semibold leading-snug">{sc.label}</div>
              <div className={`mt-1 text-[11px] leading-tight ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                {sc.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Reserve Parameters & Backup Duration Readout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Reserve &amp; Contingency Inputs
          </h3>

          <div className="space-y-4 text-xs">
            <div>
              <div className="flex justify-between font-medium text-slate-700">
                <label htmlFor="res-soc">Initial BESS State of Charge</label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">{bessSocPct}%</span>
              </div>
              <input
                id="res-soc"
                type="range"
                min={15}
                max={95}
                step={5}
                value={bessSocPct}
                onChange={(e) => onChangeBessSoc(Number(e.target.value))}
                className="urja-slider mt-1.5 w-full"
              />
            </div>

            <div>
              <div className="flex justify-between font-medium text-slate-700">
                <label htmlFor="res-fuel">DG Backup Diesel Reserve</label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">{dgFuelLitres} L</span>
              </div>
              <input
                id="res-fuel"
                type="range"
                min={100}
                max={800}
                step={50}
                value={dgFuelLitres}
                onChange={(e) => onChangeDgFuel(Number(e.target.value))}
                className="urja-slider mt-1.5 w-full"
              />
            </div>

            {scenarioId === 'multi_disruption' && (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="font-semibold text-slate-800">Compound Fault Combination</div>
                {(
                  [
                    ['gridLoss', 'Complete 11 kV Grid Outage'],
                    ['solarDrop', 'Monsoon Solar Drop (-75%)'],
                    ['bessDerate', 'BESS Thermal Derate (65% SOH / 50% PCS)'],
                    ['dgFault', '320 kVA Standby DG Unavailable'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-2 text-slate-700">
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={multiFlags[key]}
                      onChange={(e) => onChangeMultiFlags({ ...multiFlags, [key]: e.target.checked })}
                      className="h-4 w-4 rounded border-slate-300 accent-[#0B1526]"
                    />
                  </label>
                ))}
              </div>
            )}

            {/* Engineering BESS & DG Physics Reference Box */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3" data-testid="bess-autonomy-audit">
              <div className="font-semibold text-slate-900">
                Full-Plant ({result.totalDemandBeforeKw} kW) vs Protected ({result.protectedLoadKw} kW) Audit
              </div>
              <div className="mt-1.5 space-y-1 font-mono text-[11px] text-slate-700 tabular-nums">
                <div>Usable DC Energy (above 10% reserve): {result.bessUsableDcKwh} kWh</div>
                <div>
                  If Un-Shed ({result.totalDemandBeforeKw} kW): {fullPlantAudit.idealAutonomyMinutes} min ideal /{' '}
                  {fullPlantAudit.actualAutonomyMinutes} min AC
                </div>
                {!fullPlantAudit.bessFeasibleAlone && (
                  <div className="font-semibold text-[#DC2626]">
                    PCS Inverter Cap ({result.bessMaxDischargeKw} kW): Shortfall {fullPlantAudit.inverterShortfallKw} kW without shedding/DG
                  </div>
                )}
              </div>
            </div>

            {/* Engineering Explanation */}
            <div className="border-t border-slate-100 pt-3">
              <div className="font-semibold text-slate-900">Automated Control Logic</div>
              <ul className="mt-2 space-y-2 leading-relaxed text-slate-600">
                {result.narrativeSummary.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Metrics + Load Shedding Table + Chronological Timeline */}
        <div className="space-y-6 lg:col-span-8">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">Protected Load</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
                {result.protectedLoadKw} <span className="text-xs font-normal text-slate-500">kW</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">of {result.totalDemandBeforeKw} kW demand</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">Automated Shed</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#D97706] tabular-nums">
                {result.shedLoadKw} <span className="text-xs font-normal text-slate-500">kW</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {result.unservedCriticalLoadKw > 0
                  ? `${result.unservedCriticalLoadKw} kW unserved deficit`
                  : 'Tier 2/3 gracefully isolated'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">BESS-Only Autonomy</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#2563EB] tabular-nums">
                {result.bessActualAutonomyMinutes} <span className="text-xs font-normal text-slate-500">min</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {result.bessIdealAutonomyMinutes} min ideal ({result.backupDurationHours} hrs AC)
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">DG &amp; Combined Autonomy</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {result.combinedAutonomyHours} <span className="text-xs font-normal text-slate-500">hrs</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {result.dgAvailable
                  ? `DG ${result.dgAutonomyHours}h @ ${result.dgFuelRateLPerHr} L/hr`
                  : 'DG Unavailable (0h)'}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Tiered Load Prioritisation &amp; Restoration ETAs
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Factory Asset</th>
                    <th className="px-2 py-2">Decision</th>
                    <th className="px-2 py-2 text-right">Before</th>
                    <th className="px-2 py-2 text-right">After</th>
                    <th className="px-2 py-2 text-right">Restore ETA</th>
                    <th className="py-2 pl-3">Engineering Rationale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.decisions.map((d) => {
                    const actionColor =
                      d.action === 'Protected'
                        ? 'text-[#15803D]'
                        : d.action === 'Reduced / Eco'
                          ? 'text-[#D97706]'
                          : 'text-[#DC2626]';
                    return (
                      <tr key={d.assetId} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">{d.assetName}</div>
                          <div className="text-[11px] text-slate-500">{d.priorityTier}</div>
                        </td>
                        <td className={`px-2 py-2.5 font-semibold whitespace-nowrap ${actionColor}`}>
                          {d.action}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {d.powerBeforeKw} kW
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {d.powerAfterKw} kW
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {d.restorationEtaMinutes === 0 ? 'Online' : `~${d.restorationEtaMinutes} min`}
                        </td>
                        <td className="py-2.5 pl-3 leading-relaxed text-slate-600">{d.reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Chronological Protection & Dispatch Timeline */}
          <div className="rounded-xl border border-slate-200 bg-white p-5" data-testid="protection-timeline">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Chronological Microgrid Protection Sequence
            </h3>
            <div className="mt-3 space-y-2.5">
              {result.chronologicalEvents.map((ev, idx) => {
                const badgeCls =
                  ev.type === 'warning'
                    ? 'border-red-200 bg-red-50 text-[#DC2626]'
                    : ev.type === 'protection'
                      ? 'border-amber-200 bg-amber-50 text-[#B45309]'
                      : ev.type === 'dispatch'
                        ? 'border-blue-200 bg-blue-50 text-[#2563EB]'
                        : 'border-slate-200 bg-slate-100 text-slate-700';
                return (
                  <div key={idx} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <span className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${badgeCls}`}>
                      {ev.timestamp}
                    </span>
                    <span className="font-semibold text-slate-900">{ev.subsystem}</span>
                    <span className="text-slate-600">{ev.event}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
