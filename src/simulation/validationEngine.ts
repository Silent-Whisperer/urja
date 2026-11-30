import { calculateBessAutonomy } from './factoryModel';
import type {
  EmergencySimulationResult,
  EngineeringCheck,
  OptimisationParams,
  OptimisationResult,
  TariffProfile,
} from './types';

export function runEngineeringValidations(input: {
  optimisation: OptimisationResult;
  emergencyResult: EmergencySimulationResult;
  tariff: TariffProfile;
  params: OptimisationParams;
}): EngineeringCheck[] {
  const { optimisation, emergencyResult, tariff, params } = input;
  const checks: EngineeringCheck[] = [];

  // 1. Hourly AC Energy Conservation Check
  const maxResidual = optimisation.optimisedHourly.reduce(
    (max, pt) => Math.max(max, Math.abs(pt.balanceResidualKw)),
    0,
  );
  const maxBaseResidual = optimisation.baselineHourly.reduce(
    (max, pt) => Math.max(max, Math.abs(pt.balanceResidualKw)),
    0,
  );
  const worstResidual = Number(Math.max(maxResidual, maxBaseResidual).toFixed(2));
  checks.push({
    id: 'energy-balance-24h',
    category: 'Energy Balance',
    title: '24-Hour AC Bus Energy Conservation',
    status: worstResidual <= 0.15 ? 'PASS' : 'FAILED',
    measuredValue: `Max residual ${worstResidual} kW`,
    expectedRule: '|Supply − Demand| ≤ 0.15 kW at all 24 hours',
    details:
      'Verifies Grid + Solar + BESS Discharge + DG === Factory Load + BESS Charge + Export + System Losses.',
  });

  // 2. BESS SoC & Inverter Limits + Cyclic Fairness Check
  const minSocObserved = Math.min(...optimisation.optimisedHourly.map((p) => p.bessSocPct));
  const maxSocObserved = Math.max(...optimisation.optimisedHourly.map((p) => p.bessSocPct));
  const maxBessKwObserved = Math.max(
    ...optimisation.optimisedHourly.map((p) => Math.abs(p.bessPowerKw)),
  );
  const endSoc = optimisation.optimisedSummary.endOfDaySocPct;
  const bessBoundsOk =
    minSocObserved >= params.bessMinSocPct - 0.5 &&
    maxSocObserved <= params.bessMaxSocPct + 0.5 &&
    maxBessKwObserved <= params.bessMaxPowerKw + 0.5;
  const cyclicOk = endSoc >= 44.5;

  checks.push({
    id: 'bess-envelope',
    category: 'Battery & Inverter',
    title: 'BESS SoC Envelope, PCS Cap & Cyclic Fairness',
    status: !bessBoundsOk ? 'FAILED' : !cyclicOk ? 'WARNING' : 'PASS',
    measuredValue: `SoC ${minSocObserved}%–${maxSocObserved}% (End ${endSoc}%), Max ${maxBessKwObserved} kW`,
    expectedRule: `[${params.bessMinSocPct}%–${params.bessMaxSocPct}%], ≤${params.bessMaxPowerKw} kW, End ≥ 45%`,
    details:
      'Confirms LFP battery stays inside safe depth-of-discharge limits, PCS rating, and does not artificially drain initial energy.',
  });

  // 3. Reference 500 kWh / 75% SOC / 10% Reserve / 466 kW Protected Load Engineering Audit
  const refCheck = calculateBessAutonomy({
    bessCapacityKwh: 500,
    bessSocPct: 75,
    bessReservePct: 10,
    protectedLoadKw: 466,
    bessMaxPowerKw: 250,
    bessRoundTripEffPct: 92,
  });
  const refTimeValid =
    refCheck.idealAutonomyMinutes >= 38 &&
    refCheck.idealAutonomyMinutes <= 45 &&
    refCheck.actualAutonomyMinutes >= 37 &&
    refCheck.actualAutonomyMinutes <= 43 &&
    !refCheck.bessFeasibleAlone;

  checks.push({
    id: 'bess-reference-466kw',
    category: 'Resilience Autonomy',
    title: '500 kWh @ 75% SoC / 10% Reserve vs 466 kW Load Audit',
    status: refTimeValid ? 'PASS' : 'FAILED',
    measuredValue: `${refCheck.idealAutonomyMinutes} min ideal · ${refCheck.actualAutonomyMinutes} min AC · PCS gap ${refCheck.inverterShortfallKw} kW`,
    expectedRule: '~40–42 min (NOT 4 hrs) + flag 250 kW PCS inverter shortfall',
    details:
      'Audits full-plant 466 kW protection against 325 kWh usable DC energy and 250 kW PCS inverter ceiling.',
  });

  // 4. Active Scenario Feasibility Check (Flags WARNING/FAILED when islanded BESS exceeds PCS or unserved critical load > 0)
  const islandedOverPcs = !emergencyResult.gridAvailable && !emergencyResult.bessFeasibleAlone;
  checks.push({
    id: 'resilience-active-feasibility',
    category: 'Resilience Autonomy',
    title: `Active Scenario (${emergencyResult.scenarioId}) Feasibility`,
    status:
      emergencyResult.unservedCriticalLoadKw > 0
        ? 'FAILED'
        : islandedOverPcs
          ? 'WARNING'
          : 'PASS',
    measuredValue:
      emergencyResult.unservedCriticalLoadKw > 0
        ? `${emergencyResult.unservedCriticalLoadKw} kW unserved critical load`
        : `${emergencyResult.bessActualAutonomyMinutes} min BESS AC · ${emergencyResult.dgAutonomyHours}h DG`,
    expectedRule: '0 kW unserved critical load & BESS/DG supply coverage',
    details: !islandedOverPcs
      ? `All ${emergencyResult.protectedLoadKw} kW protected load served cleanly with 0 kW unserved critical deficit.`
      : `Islanded protected load (${emergencyResult.protectedLoadKw} kW) exceeds PCS alone (${emergencyResult.bessMaxDischargeKw} kW); relies on DG/PV synchronization.`,
  });

  // 5. Production Output Equivalence (Baseline vs Optimised)
  const baseKwh = optimisation.baselineSummary.totalLoadKwh;
  const optKwh = optimisation.optimisedSummary.totalLoadKwh;
  const prodDiff = Math.abs(baseKwh - optKwh);
  checks.push({
    id: 'production-equivalence',
    category: 'Production Equivalence',
    title: 'Baseline vs Optimised Production Energy Parity',
    status: prodDiff <= 5 ? 'PASS' : 'WARNING',
    measuredValue: `Baseline ${baseKwh.toLocaleString('en-IN')} kWh === Optimised ${optKwh.toLocaleString('en-IN')} kWh`,
    expectedRule: 'Identical factory work output (Δ ≤ 5 kWh)',
    details:
      'Ensures financial & carbon savings come strictly from ToD shifting, solar alignment, and peak shaving — never from cutting output.',
  });

  // 6. Tariff & CEA Carbon Verification Check
  const mpVerified = tariff.verificationStatus === 'Verified Official Order';
  const ceaOk = Math.abs(tariff.gridEmissionFactorKgPerKwh - 0.71) < 0.002;
  checks.push({
    id: 'tariff-carbon-audit',
    category: 'Tariff & Carbon',
    title: 'Tariff Verification & CEA v21.0 Carbon Factor',
    status: !ceaOk ? 'FAILED' : !mpVerified ? 'WARNING' : 'PASS',
    measuredValue: `${tariff.state} (${tariff.verificationStatus}) · CEA ${tariff.gridEmissionFactorKgPerKwh.toFixed(3)} kg CO₂/kWh`,
    expectedRule: 'Verified MPERC Order & CEA v21.0 (0.710 kg CO₂/kWh)',
    details: mpVerified
      ? `${tariff.tariffVersion}. ToD strictly applied to energy charge only.`
      : 'Non-MP profile is flagged as Unverified Planning Blueprint until state ERC order is entered.',
  });

  return checks;
}
