import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import type {
  CsvValidationReport,
  EmergencySimulationResult,
  EngineeringCheck,
  HourlyDispatchPoint,
  LiveAssetTelemetry,
  OptimisationResult,
  TariffProfile,
} from '../simulation/types';

export interface AdvisorUiAction {
  type: 'set_resilience_scenario' | 'apply_asset_control_override';
  payload: Record<string, unknown>;
}

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  toolsCalled?: string[];
  uiActionsCount?: number;
}

interface Props {
  tariff: TariffProfile;
  currentHour: number;
  scheduleMode: 'baseline' | 'optimised';
  currentHourlyPoint: HourlyDispatchPoint;
  optimisation: OptimisationResult;
  emergencySnapshot: EmergencySimulationResult;
  assets: LiveAssetTelemetry[];
  checks: EngineeringCheck[];
  csvReport: CsvValidationReport | null;
  onApplyUiActions?: (actions: AdvisorUiAction[]) => void;
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
}

const SUGGESTED_QUESTIONS = [
  'Simulate a grid failure at 18:00 IST and shed deferrable loads on the twin.',
  'How can I reduce my monthly electricity bill under MPERC HV-3.1 tariffs?',
  'Which machines should shift to solar hours (09:00–17:00) and why?',
  'Should I charge or discharge my battery right now?',
  'How long can my 500 kWh battery sustain a 2-hour outage or 466 kW critical load?',
  'Which tariff numbers are verified official MPERC orders vs planning blueprints?',
];

export function AiAdvisorPanel({
  tariff,
  currentHour,
  scheduleMode,
  currentHourlyPoint,
  optimisation,
  emergencySnapshot,
  assets,
  checks,
  csvReport,
  onApplyUiActions,
  initialPrompt,
  onClearInitialPrompt,
}: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const askQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    const nextHistory = [...messages, { role: 'user' as const, text: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setErrorMsg(null);
    setLoading(true);

    try {
      const response = await fetch('/api/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          simulationContext: {
            clusterName: tariff.clusterName,
            state: tariff.state,
            discom: tariff.discom,
            categoryCode: tariff.categoryCode,
            fiscalYear: tariff.fiscalYear,
            tariffVerificationStatus: tariff.verificationStatus,
            tariffVersion: tariff.tariffVersion,
            validityPeriod: tariff.validityPeriod,
            ceaBaselineVersion: tariff.ceaBaselineVersion,
            ceaEmissionFactorKgPerKwh: tariff.gridEmissionFactorKgPerKwh,
            telemetryProvenance: csvReport?.valid ? 'Measured CSV + Simulated Twin' : 'Simulated Engineering Telemetry',
            currentHour,
            scheduleMode,
            activeScenario: emergencySnapshot.scenarioId,
            currentHourlyPoint: {
              label: currentHourlyPoint.label,
              todBand: currentHourlyPoint.todBand,
              tariffInrPerKwh: currentHourlyPoint.tariffInrPerKwh,
              effectiveRateInrPerKwh: currentHourlyPoint.effectiveRateInrPerKwh,
              solarAvailableKw: currentHourlyPoint.solarAvailableKw,
              solarUsedOnSiteKw: currentHourlyPoint.solarUsedOnSiteKw,
              solarExportKw: currentHourlyPoint.solarExportKw,
              totalLoadKw: currentHourlyPoint.totalLoadKw,
              bessPowerKw: currentHourlyPoint.bessPowerKw,
              bessSocPct: currentHourlyPoint.bessSocPct,
              gridImportKw: currentHourlyPoint.gridImportKw,
              systemLossesKw: currentHourlyPoint.systemLossesKw,
              balanceResidualKw: currentHourlyPoint.balanceResidualKw,
              demandKva: currentHourlyPoint.demandKva,
              hourlyEnergyCostInr: currentHourlyPoint.hourlyEnergyCostInr,
              hourlyCo2Kg: currentHourlyPoint.hourlyCo2Kg,
            },
            baselineSummary: optimisation.baselineSummary,
            optimisedSummary: optimisation.optimisedSummary,
            savings: {
              dailySavingsInr: optimisation.dailySavingsInr,
              monthlySavingsInr: optimisation.monthlySavingsInr,
              annualSavingsInr: optimisation.annualSavingsInr,
              billReductionPct: optimisation.billReductionPct,
              peakReductionKva: optimisation.peakReductionKva,
              renewableLiftPct: optimisation.renewableLiftPct,
              co2AvoidedMonthlyTonnes: optimisation.co2AvoidedMonthlyTonnes,
            },
            explanation: optimisation.explanation,
            recommendations: optimisation.recommendations,
            emergencySnapshot: {
              scenarioId: emergencySnapshot.scenarioId,
              title: emergencySnapshot.title,
              severity: emergencySnapshot.severity,
              protectedLoadKw: emergencySnapshot.protectedLoadKw,
              shedLoadKw: emergencySnapshot.shedLoadKw,
              bessUsableDcKwh: emergencySnapshot.bessUsableDcKwh,
              bessIdealAutonomyMinutes: emergencySnapshot.bessIdealAutonomyMinutes,
              bessActualAutonomyMinutes: emergencySnapshot.bessActualAutonomyMinutes,
              bessFeasibleAlone: emergencySnapshot.bessFeasibleAlone,
              bessInverterShortfallKw: emergencySnapshot.bessInverterShortfallKw,
              backupDurationHours: emergencySnapshot.backupDurationHours,
              dgFuelRateLPerHr: emergencySnapshot.dgFuelRateLPerHr,
              dgAutonomyHours: emergencySnapshot.dgAutonomyHours,
              combinedAutonomyHours: emergencySnapshot.combinedAutonomyHours,
              decisions: emergencySnapshot.decisions,
            },
            engineeringChecks: checks,
            csvMeterReport: csvReport
              ? {
                  fileName: csvReport.fileName,
                  valid: csvReport.valid,
                  totalRows: csvReport.totalRows,
                  acceptedRows: csvReport.acceptedRows,
                  totalImportedKwh: csvReport.totalImportedKwh,
                  peakImportedKw: csvReport.peakImportedKw,
                  issues: csvReport.issues,
                }
              : null,
            assets: assets.map((a) => ({
              id: a.id,
              meterId: a.meterId,
              name: a.name,
              priority: a.priority,
              currentKw: a.currentKw,
              ratedKw: a.ratedKw,
              status: a.status,
              provenance: a.provenance,
            })),
          },
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.error || 'Unable to get a response from the AI Energy Advisor.');
        return;
      }

      const uiActions: AdvisorUiAction[] = Array.isArray(data.uiActions) ? data.uiActions : [];
      if (uiActions.length > 0 && onApplyUiActions) {
        onApplyUiActions(uiActions);
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: data.answer,
          toolsCalled: data.toolsCalled,
          uiActionsCount: uiActions.length,
        },
      ]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error connecting to AI Advisor.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !loading) {
      const promptToRun = initialPrompt;
      onClearInitialPrompt?.();
      void askQuestion(promptToRun);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Grounded Simulation Telemetry Context Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Grounded Telemetry &amp; Audit Context
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Every answer calls deterministic UrjaFlex solvers and cites verified MPERC FY 2026–27 &amp; CEA v21.0 figures.
        </p>

        <dl className="mt-4 divide-y divide-slate-100 text-xs">
          <div className="flex justify-between py-2">
            <dt className="text-slate-600">Simulated Clock</dt>
            <dd className="font-mono font-semibold text-slate-900 tabular-nums">
              {currentHourlyPoint.label} IST ({currentHourlyPoint.todBand})
            </dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-slate-600">Effective Energy Rate</dt>
            <dd className="font-mono font-semibold text-slate-900 tabular-nums">
              ₹{currentHourlyPoint.effectiveRateInrPerKwh.toFixed(2)} / kWh
            </dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-slate-600">Tariff Verification</dt>
            <dd className="font-semibold text-[#15803D]">{tariff.verificationStatus}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-slate-600">CEA Carbon Factor</dt>
            <dd className="font-mono font-semibold text-slate-900 tabular-nums">
              {tariff.gridEmissionFactorKgPerKwh.toFixed(3)} kg CO₂/kWh (v21.0)
            </dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-slate-600">BESS State of Charge</dt>
            <dd className="font-mono font-semibold text-[#2563EB] tabular-nums">
              {currentHourlyPoint.bessSocPct}% ({currentHourlyPoint.bessPowerKw} kW)
            </dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-slate-600">Optimised Bill Reduction</dt>
            <dd className="font-mono font-semibold text-[#15803D] tabular-nums">
              {optimisation.billReductionPct}% (₹{optimisation.monthlySavingsInr.toLocaleString('en-IN')}/mo)
            </dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-slate-600">Outage Ride-Through</dt>
            <dd className="font-mono font-semibold text-slate-900 tabular-nums">
              {emergencySnapshot.bessActualAutonomyMinutes}m BESS / {emergencySnapshot.combinedAutonomyHours}h Total
            </dd>
          </div>
        </dl>
      </div>

      {/* Conversational Advisor Interface */}
      <div className="flex h-[560px] flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="font-display text-base font-semibold text-slate-900">
            UrjaFlex AI Energy Advisor
          </h3>
          <p className="text-xs text-slate-500">
            Ask about MPERC FY 2026–27 tariff rules, solar machine shifting, 466 kW BESS autonomy limits, or CEA v21.0 carbon accounting.
          </p>
        </div>

        {/* Message Feed */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="space-y-3">
              <p className="text-xs font-medium text-slate-600">
                Select a plant engineering query or enter your own question below:
              </p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => askQuestion(q)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-100"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#0B1526] text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-800'
                }`}
              >
                {m.toolsCalled && m.toolsCalled.length > 0 && (
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] font-semibold text-[#15803D]">
                    <span>Verified via solver: {m.toolsCalled.join(', ')}</span>
                    {m.uiActionsCount && m.uiActionsCount > 0 ? (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[#15803D]">
                        Applied {m.uiActionsCount} action{m.uiActionsCount > 1 ? 's' : ''} to 3D Twin
                      </span>
                    ) : null}
                  </div>
                )}
                {m.text}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                Running deterministic UrjaFlex solvers &amp; MPERC tariff verification...
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 px-4 py-3 text-xs text-[#991B1B]"
            >
              {errorMsg}
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(input);
          }}
          className="flex items-center gap-2 border-t border-slate-200 p-3.5"
        >
          <label htmlFor="advisor-input" className="sr-only">
            Ask AI Energy Advisor
          </label>
          <input
            id="advisor-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about bill savings, solar machine scheduling, BESS charge/discharge, or outage impact..."
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1526] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0B1526] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            Ask Advisor
          </button>
        </form>
      </div>
    </div>
  );
}
