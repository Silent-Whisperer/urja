import { Download } from 'lucide-react';
import { buildAnalyticsSeries, buildEquipmentBreakdown } from '../simulation/analyticsData';
import type {
  AnalyticsTimeframe,
  AssetControlOverride,
  AssetId,
  CsvValidationReport,
  EngineeringCheck,
  OptimisationResult,
  TariffProfile,
} from '../simulation/types';
import { EnergyMixChart } from './EnergyCharts';
import { ProvenanceValidationPanel } from './ProvenanceValidationPanel';

interface Props {
  timeframe: AnalyticsTimeframe;
  onChangeTimeframe: (tf: AnalyticsTimeframe) => void;
  optimisation: OptimisationResult;
  tariff: TariffProfile;
  useOptimised: boolean;
  onToggleMode: (opt: boolean) => void;
  checks: EngineeringCheck[];
  csvReport: CsvValidationReport | null;
  onImportCsvReport: (report: CsvValidationReport | null) => void;
  onAnalyzeCsvWithAi?: (report: CsvValidationReport) => void;
  overrides?: Partial<Record<AssetId, AssetControlOverride>>;
}

export function AnalyticsView({
  timeframe,
  onChangeTimeframe,
  optimisation,
  tariff,
  useOptimised,
  onToggleMode,
  checks,
  csvReport,
  onImportCsvReport,
  onAnalyzeCsvWithAi,
  overrides,
}: Props) {
  const series = buildAnalyticsSeries(timeframe, optimisation, useOptimised);
  const equipmentRows = buildEquipmentBreakdown(optimisation, tariff, useOptimised, overrides);
  const summary = useOptimised ? optimisation.optimisedSummary : optimisation.baselineSummary;

  const totalPeriodDemand = series.reduce((a, b) => a + b.demandKwh, 0);
  const totalPeriodSolar = series.reduce((a, b) => a + b.solarKwh, 0);
  const totalPeriodGrid = series.reduce((a, b) => a + b.gridImportKwh, 0);
  const totalPeriodExport = series.reduce((a, b) => a + b.gridExportKwh, 0);
  const totalPeriodCo2Saved = series.reduce((a, b) => a + b.co2SavedKg, 0);

  const handleExportReport = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      disclaimer:
        'Simulated engineering model for UrjaFlex India Indore-Pithampur pilot unless Measured CSV meter telemetry is attached.',
      provenance: csvReport?.valid ? 'Measured CSV + Simulated Twin' : 'Simulated Engineering Telemetry',
      cluster: tariff.clusterName,
      discom: tariff.discom,
      tariffCategory: `${tariff.categoryCode} (${tariff.fiscalYear})`,
      tariffVerification: tariff.verificationStatus,
      tariffSource: tariff.officialSource,
      ceaCarbonSource: `${tariff.ceaBaselineSource} — ${tariff.ceaBaselineVersion}`,
      ceaGridFactorKgPerKwh: tariff.gridEmissionFactorKgPerKwh,
      timeframe,
      activeDispatchMode: useOptimised ? 'Optimised' : 'Baseline',
      kpis: summary,
      savings: {
        monthlyBillSavedInr: optimisation.monthlySavingsInr,
        annualBillSavedInr: optimisation.annualSavingsInr,
        billReductionPct: optimisation.billReductionPct,
        peakDemandReducedKva: optimisation.peakReductionKva,
        co2AvoidedMonthlyTonnes: optimisation.co2AvoidedMonthlyTonnes,
      },
      engineeringValidationChecks: checks,
      equipmentBreakdown: equipmentRows,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `urjaflex-engineering-report-${timeframe}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Energy, Carbon, Provenance &amp; Validation Intelligence
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {csvReport?.valid ? 'Measured CSV + Simulated Model' : 'Simulated Telemetry'} · {tariff.clusterName} ·{' '}
            {tariff.ceaBaselineVersion} ({tariff.gridEmissionFactorKgPerKwh.toFixed(3)} kg CO₂/kWh)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Baseline vs Optimised Toggle */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => onToggleMode(false)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                !useOptimised ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Baseline Dispatch
            </button>
            <button
              type="button"
              onClick={() => onToggleMode(true)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                useOptimised ? 'bg-[#15803D] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Optimised Dispatch
            </button>
          </div>

          {/* Daily / Weekly / Monthly Switcher */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            {(['daily', 'weekly', 'monthly'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onChangeTimeframe(tf)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  timeframe === tf ? 'bg-[#0B1526] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export Engineering Report
          </button>
        </div>
      </div>

      {/* Period Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Factory Demand</span>
            <span className="font-mono text-[10px] text-slate-400">Simulated</span>
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totalPeriodDemand.toLocaleString('en-IN')} <span className="text-xs font-normal text-slate-500">kWh</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Peak {summary.peakDemandKva} kVA · LF {summary.loadFactorPct}%
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Rooftop Solar Yield</span>
            <span className="font-mono text-[10px] text-slate-400">Simulated</span>
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
            {totalPeriodSolar.toLocaleString('en-IN')} <span className="text-xs font-normal text-slate-500">kWh</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {summary.solarSelfConsumptionPct}% self-consumed
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Grid Import / Export</span>
            <span className="font-mono text-[10px] text-slate-400">Derived</span>
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totalPeriodGrid.toLocaleString('en-IN')} <span className="text-xs font-normal text-slate-500">kWh</span>
          </div>
          <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            Exported {totalPeriodExport.toLocaleString('en-IN')} kWh
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Renewable Share</span>
            <span className="font-mono text-[10px] text-slate-400">Derived</span>
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
            {summary.renewableSharePct}%
          </div>
          <div className="mt-1 text-xs text-slate-500">
            +{optimisation.renewableLiftPct}% vs baseline
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>CO₂ Emissions Avoided</span>
            <span className="font-mono text-[10px] text-[#2563EB]">CEA v21.0</span>
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {Math.round(totalPeriodCo2Saved).toLocaleString('en-IN')}{' '}
            <span className="text-xs font-normal text-slate-500">kg</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {optimisation.co2AvoidedMonthlyTonnes} t/mo ({tariff.gridEmissionFactorKgPerKwh.toFixed(3)} kg/kWh)
          </div>
        </div>
      </div>

      {/* Main Energy Mix Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900">
            {timeframe === 'daily'
              ? '24-Hour Load, Solar PV & Grid Import Profile'
              : timeframe === 'weekly'
                ? '7-Day Industrial Shift Energy & Solar Profile'
                : '26-Operating-Day Monthly Energy Balance Trajectory'}
          </h3>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Projected Monthly Bill: ₹{summary.projectedMonthlyBillInr.toLocaleString('en-IN')} · Losses{' '}
            {summary.systemLossesKwh} kWh/day
          </span>
        </div>
        <EnergyMixChart data={series} />
      </div>

      {/* Equipment-Level Breakdown + Itemized HT Bill & Carbon Impact Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Equipment Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Equipment-Level Energy &amp; Carbon Attribution (Daily)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Attributed grid energy cost &amp; CEA v21.0 CO₂ based on hourly grid-vs-renewable mix (no PV+BESS double counting).
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-3">Equipment &amp; Meter ID</th>
                  <th className="px-2 py-2 text-right">Rated</th>
                  <th className="px-2 py-2 text-right">Daily kWh</th>
                  <th className="px-2 py-2 text-right">Share</th>
                  <th className="px-2 py-2 text-right">Est. Cost</th>
                  <th className="py-2 pl-2 text-right">CO₂</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {equipmentRows.map((row) => (
                  <tr key={row.assetId} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900">{row.name}</div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono">{row.meterId}</span> · {row.priority}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                      {row.ratedKw} kW
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                      {row.dailyKwh.toLocaleString('en-IN')}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {row.sharePct}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs text-slate-900 tabular-nums">
                      ₹{row.dailyCostInr.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono text-xs text-slate-600 tabular-nums">
                      {row.co2Kg} kg
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Itemized Monthly HT Bill & Carbon Methodology */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Itemized HT Billing &amp; Decarbonisation Reconciliation
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {useOptimised ? 'Optimised' : 'Baseline'} monthly bill · LF {summary.loadFactorPct}% (Slab ₹{summary.applicableEnergySlabInr.toFixed(2)}/kWh)
          </p>

          <dl className="mt-4 divide-y divide-slate-100 text-xs">
            <div className="flex items-center justify-between py-2">
              <dt className="text-slate-600">ToD-Weighted Energy Charges (26 days)</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                ₹{summary.energyChargeMonthlyInr.toLocaleString('en-IN')}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-slate-600">FPPAS Surcharge (₹{tariff.fppasInrPerKwh.toFixed(2)}/kWh)</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                ₹{summary.fppasChargeMonthlyInr.toLocaleString('en-IN')}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-slate-600">Fixed Demand Charge ({summary.billedDemandKva} kVA billed)</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                ₹{summary.demandChargeMonthlyInr.toLocaleString('en-IN')}
              </dd>
            </div>
            {summary.excessDemandPenaltyMonthlyInr > 0 && (
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#DC2626]">Excess Contract Demand Penalty</dt>
                <dd className="font-mono font-semibold text-[#DC2626] tabular-nums">
                  ₹{summary.excessDemandPenaltyMonthlyInr.toLocaleString('en-IN')}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between py-2">
              <dt className="text-slate-600">PF Adjustment (PF {tariff.powerFactor.toFixed(2)})</dt>
              <dd className="font-mono font-semibold text-[#15803D] tabular-nums">
                {summary.pfAdjustmentMonthlyInr <= 0
                  ? `-₹${Math.abs(summary.pfAdjustmentMonthlyInr).toLocaleString('en-IN')}`
                  : `+₹${summary.pfAdjustmentMonthlyInr.toLocaleString('en-IN')}`}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-slate-600">Solar Net-Billing Export Credit</dt>
              <dd className="font-mono font-semibold text-[#15803D] tabular-nums">
                -₹{summary.solarExportCreditMonthlyInr.toLocaleString('en-IN')}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5 text-sm font-semibold">
              <dt className="text-slate-900">Net Projected Monthly Bill</dt>
              <dd className="font-mono text-slate-900 tabular-nums">
                ₹{summary.projectedMonthlyBillInr.toLocaleString('en-IN')}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-slate-600">Verified Monthly Savings (Same Output)</dt>
              <dd className="font-mono font-semibold text-[#15803D] tabular-nums">
                ₹{optimisation.monthlySavingsInr.toLocaleString('en-IN')} ({optimisation.billReductionPct}%)
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-slate-600">Annual Carbon Avoided (CEA v21.0)</dt>
              <dd className="font-mono font-semibold text-[#15803D] tabular-nums">
                {(optimisation.co2AvoidedMonthlyTonnes * 12).toFixed(1)} tonnes CO₂e/yr
              </dd>
            </div>
          </dl>

          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
            Methodology: {tariff.ceaBaselineSource}, {tariff.ceaBaselineVersion} — Weighted Avg Grid Emission Factor{' '}
            <span className="font-mono font-semibold">{tariff.gridEmissionFactorKgPerKwh.toFixed(3)} kg CO₂/kWh</span>{' '}
            (Combined Margin {tariff.ceaCombinedMarginKgPerKwh.toFixed(3)}). Applied only to net grid import + DG output.
          </div>
        </div>
      </div>

      {/* Provenance, CSV Meter Import & Live Engineering Validations */}
      <ProvenanceValidationPanel
        checks={checks}
        tariff={tariff}
        csvReport={csvReport}
        onImportCsvReport={onImportCsvReport}
        onAnalyzeCsvWithAi={onAnalyzeCsvWithAi}
      />
    </div>
  );
}
