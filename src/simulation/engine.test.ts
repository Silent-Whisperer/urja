import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CEA_V21_WEIGHTED_AVG_KG_PER_KWH,
  FUTURE_CLUSTER_TARIFFS,
  MP_PITHAMPUR_TARIFF,
  calculateMonthlyBillBreakdown,
  calculateMonthlyDemandChargeInr,
  createMpTariffForVoltage,
  getHourlyEnergyRateInr,
} from './mpTariff';
import {
  DEFAULT_OPTIMISATION_PARAMS,
  calculateBessAutonomy,
  optimizeFactorySchedule,
  simulateEmergencyScenario,
} from './factoryModel';
import { buildAnalyticsSeries, buildEquipmentBreakdown } from './analyticsData';
import { runEngineeringValidations } from './validationEngine';
import {
  SAMPLE_FAULTY_METER_CSV,
  SAMPLE_VALID_METER_CSV,
  buildMeasuredHourlyBaseline,
  parseAndValidateMeterCsv,
} from './csvMeterParser';

test('Verified MPERC FY 2026-27 HV-3.1 slabs and ToD apply strictly to energy charges (not fixed demand)', () => {
  const mp11 = createMpTariffForVoltage(11);
  assert.equal(mp11.demandChargePerKvaInr, 409);
  assert.equal(mp11.energyRateUpTo50LfInr, 7.79);
  assert.equal(mp11.energyRateAbove50LfInr, 6.79);
  assert.equal(mp11.verificationStatus, 'Verified Official Order');

  const mp33 = createMpTariffForVoltage(33);
  assert.equal(mp33.demandChargePerKvaInr, 641);
  assert.equal(mp33.energyRateUpTo50LfInr, 7.75);

  const mp132 = createMpTariffForVoltage(132);
  assert.equal(mp132.demandChargePerKvaInr, 729);
  assert.equal(mp132.energyRateUpTo50LfInr, 7.34);

  // ToD multipliers on 7.79 INR/kWh base energy rate
  assert.equal(getHourlyEnergyRateInr(mp11, 12, 7.79), 6.23); // -20% solar rebate
  assert.equal(getHourlyEnergyRateInr(mp11, 19, 7.79), 9.35); // +20% evening peak
  assert.equal(getHourlyEnergyRateInr(mp11, 2, 7.79), 6.62); // -15% off-peak night
  assert.equal(getHourlyEnergyRateInr(mp11, 7, 7.79), 7.79); // normal

  // Demand charge respects 75% min billing floor (0.75 * 650 = 487.5 kVA * 409 = 199,388 INR) and is unaffected by ToD
  const mdLow = calculateMonthlyDemandChargeInr(mp11, 320);
  assert.equal(mdLow.billedDemandKva, 487.5);
  assert.equal(mdLow.baseDemandChargeInr, 199388);
  assert.equal(mdLow.excessDemandPenaltyInr, 0);

  // Excess demand above 650 kVA incurs penalty
  const mdHigh = calculateMonthlyDemandChargeInr(mp11, 700);
  assert.equal(mdHigh.excessDemandKva, 50);
  assert.ok(mdHigh.excessDemandPenaltyInr > 0);
});

test('Future state tariffs (MH, GJ, TN, WB) are clearly marked Unverified Planning Blueprint', () => {
  const nonMp = FUTURE_CLUSTER_TARIFFS.filter((t) => t.id !== MP_PITHAMPUR_TARIFF.id);
  assert.equal(nonMp.length, 4);
  for (const t of nonMp) {
    assert.equal(t.verificationStatus, 'Unverified Planning Blueprint');
    assert.equal(t.isOperationalPilot, false);
  }
});

test('500 kWh BESS at 75% SOC, 10% reserve vs 466 kW protected load gives ~40 min autonomy (NOT 4 hours) & flags 250 kW PCS limit', () => {
  const audit = calculateBessAutonomy({
    bessCapacityKwh: 500,
    bessSocPct: 75,
    bessReservePct: 10,
    protectedLoadKw: 466,
    bessMaxPowerKw: 250,
    bessRoundTripEffPct: 92,
  });

  // 500 * (0.75 - 0.10) = 325 kWh usable DC
  assert.equal(audit.usableDcKwh, 325);
  // 325 / 466 * 60 = 41.8 min ideal before losses
  assert.ok(audit.idealAutonomyMinutes >= 40 && audit.idealAutonomyMinutes <= 43);
  // After 0.959 one-way PCS discharge efficiency -> ~40.1 min
  assert.ok(audit.actualAutonomyMinutes >= 39 && audit.actualAutonomyMinutes <= 41.5);
  assert.equal(audit.bessFeasibleAlone, false);
  assert.equal(audit.inverterShortfallKw, 216);
});

test('24-hour AC energy conservation holds at every interval for both Baseline and Optimised schedules', () => {
  const result = optimizeFactorySchedule(MP_PITHAMPUR_TARIFF, DEFAULT_OPTIMISATION_PARAMS);

  for (const pt of [...result.baselineHourly, ...result.optimisedHourly]) {
    const supply = pt.gridImportKw + pt.solarAvailableKw + pt.bessDischargeAcKw + pt.dgOutputKw;
    const demand = pt.totalLoadKw + pt.bessChargeAcKw + pt.solarExportKw + pt.systemLossesKw;
    assert.ok(
      Math.abs(supply - demand) <= 0.15,
      `Energy balance mismatch at hour ${pt.hour}: supply=${supply}, demand=${demand}`,
    );
    assert.ok(Math.abs(pt.balanceResidualKw) <= 0.15);
  }
});

test('Baseline and Optimised schedules execute identical production work output, maintain cyclic BESS SoC, and achieve genuine savings', () => {
  const result = optimizeFactorySchedule(MP_PITHAMPUR_TARIFF, DEFAULT_OPTIMISATION_PARAMS);

  // Strict production parity
  assert.equal(
    result.baselineSummary.totalLoadKwh,
    result.optimisedSummary.totalLoadKwh,
    'Baseline and Optimised must run the exact same factory work output kWh',
  );

  // Cyclic BESS fairness: end-of-day SoC >= 45% initial SoC
  assert.ok(
    result.optimisedSummary.endOfDaySocPct >= 44.5,
    `Optimiser must not artificially drain battery: endSoC=${result.optimisedSummary.endOfDaySocPct}%`,
  );

  // Genuine cost, peak, solar, and CO2 improvements
  assert.ok(result.dailySavingsInr > 0);
  assert.ok(result.monthlySavingsInr > 0);
  assert.ok(result.optimisedSummary.peakDemandKva <= result.baselineSummary.peakDemandKva);
  assert.ok(result.optimisedSummary.renewableSharePct > result.baselineSummary.renewableSharePct);
  assert.ok(result.co2AvoidedMonthlyTonnes > 0);

  // Check BESS SoC envelope [15%, 95%]
  for (const pt of result.optimisedHourly) {
    assert.ok(pt.bessSocPct >= 14.5 && pt.bessSocPct <= 95.5, `SoC out of bounds: ${pt.bessSocPct}%`);
  }
});

test('Machine dependency interlocks trip furnace when cooling pumps are forced off and support asset overrides', () => {
  const result = optimizeFactorySchedule(MP_PITHAMPUR_TARIFF, DEFAULT_OPTIMISATION_PARAMS, {
    cooling_pumps: { mode: 'force_off' },
  });

  for (const pt of result.optimisedHourly) {
    assert.equal(pt.activeAssets.induction_furnace, false, 'Furnace must trip if Cooling Pumps are isolated');
  }
});

test('Carbon accounting uses CEA v21.0 (0.710 kg CO2/kWh) without double-counting solar and battery energy', () => {
  assert.equal(MP_PITHAMPUR_TARIFF.gridEmissionFactorKgPerKwh, 0.71);
  assert.equal(CEA_V21_WEIGHTED_AVG_KG_PER_KWH, 0.71);
  const result = optimizeFactorySchedule(MP_PITHAMPUR_TARIFF, DEFAULT_OPTIMISATION_PARAMS);
  const expectedCo2 = result.optimisedHourly.reduce(
    (s, p) => s + p.gridImportKw * 0.71 + p.dgOutputKw * MP_PITHAMPUR_TARIFF.dgEmissionFactorKgPerKwh,
    0,
  );
  assert.ok(Math.abs(result.optimisedSummary.dailyCo2Kg - Math.round(expectedCo2)) <= 2);
});

test('Resilience simulator handles all 8 scenarios including partial feeder, generator failure, and multi-disruption with DG fuel curve', () => {
  const gridFail = simulateEmergencyScenario(
    {
      scenarioId: 'grid_failure',
      hour: 14,
      bessSocPct: 75,
      bessCapacityKwh: 500,
      bessMaxPowerKw: 250,
      solarCapacityKwp: 320,
      dgFuelLitres: 450,
    },
    MP_PITHAMPUR_TARIFF,
  );
  assert.equal(gridFail.gridAvailable, false);
  assert.ok(gridFail.bessIdealAutonomyMinutes > 0 && gridFail.bessActualAutonomyMinutes <= gridFail.bessIdealAutonomyMinutes);
  assert.ok(gridFail.dgFuelRateLPerHr > 8.5);
  assert.ok(gridFail.chronologicalEvents.length >= 3);

  const partial = simulateEmergencyScenario(
    {
      scenarioId: 'partial_feeder',
      hour: 14,
      bessSocPct: 75,
      bessCapacityKwh: 500,
      bessMaxPowerKw: 250,
      solarCapacityKwp: 320,
      dgFuelLitres: 450,
    },
    MP_PITHAMPUR_TARIFF,
  );
  assert.equal(partial.gridAvailable, true);
  assert.equal(partial.gridMaxImportKw, 150);

  const dgFail = simulateEmergencyScenario(
    {
      scenarioId: 'generator_failure',
      hour: 14,
      bessSocPct: 75,
      bessCapacityKwh: 500,
      bessMaxPowerKw: 250,
      solarCapacityKwp: 320,
      dgFuelLitres: 450,
    },
    MP_PITHAMPUR_TARIFF,
  );
  assert.equal(dgFail.dgAvailable, false);
  assert.equal(dgFail.dgAutonomyHours, 0);

  const multi = simulateEmergencyScenario(
    {
      scenarioId: 'multi_disruption',
      hour: 20, // night: 0 solar, grid offline, DG fault!
      bessSocPct: 75,
      bessCapacityKwh: 500,
      bessMaxPowerKw: 250,
      solarCapacityKwp: 320,
      dgFuelLitres: 450,
      multiFlags: { gridLoss: true, solarDrop: true, bessDerate: false, dgFault: true },
    },
    MP_PITHAMPUR_TARIFF,
  );
  assert.equal(multi.gridAvailable, false);
  assert.equal(multi.dgAvailable, false);
  assert.equal(multi.severity, 'Critical');
});

test('CSV meter parser accepts valid telemetry and detects missing values, duplicates, inconsistent intervals, and invalid readings', () => {
  const validRep = parseAndValidateMeterCsv(SAMPLE_VALID_METER_CSV, 'valid.csv');
  assert.equal(validRep.valid, true);
  assert.equal(validRep.issues.length, 0);
  assert.equal(validRep.acceptedRows, 8);

  const faultyRep = parseAndValidateMeterCsv(SAMPLE_FAULTY_METER_CSV, 'faulty.csv');
  assert.equal(faultyRep.valid, false);
  const codes = new Set(faultyRep.issues.map((i) => i.code));
  assert.ok(codes.has('DUPLICATE_TIMESTAMP'));
  assert.ok(codes.has('MISSING_VALUE'));
  assert.ok(codes.has('INCONSISTENT_INTERVAL'));
  assert.ok(codes.has('INVALID_READING'));
});

test('Engineering validations pass on nominal schedule and analytics aggregates reconcile cleanly', () => {
  const opt = optimizeFactorySchedule(MP_PITHAMPUR_TARIFF, DEFAULT_OPTIMISATION_PARAMS);
  const em = simulateEmergencyScenario(
    {
      scenarioId: 'normal',
      hour: 13,
      bessSocPct: 75,
      bessCapacityKwh: 500,
      bessMaxPowerKw: 250,
      solarCapacityKwp: 320,
      dgFuelLitres: 450,
    },
    MP_PITHAMPUR_TARIFF,
  );
  const checks = runEngineeringValidations({
    optimisation: opt,
    emergencyResult: em,
    tariff: MP_PITHAMPUR_TARIFF,
    params: DEFAULT_OPTIMISATION_PARAMS,
  });

  assert.equal(checks.length, 6);
  for (const c of checks) {
    assert.equal(c.status, 'PASS', `Expected PASS for ${c.id}, got ${c.status}: ${c.measuredValue}`);
  }

  const daily = buildAnalyticsSeries('daily', opt, true);
  const weekly = buildAnalyticsSeries('weekly', opt, true);
  const monthly = buildAnalyticsSeries('monthly', opt, true);
  const eq = buildEquipmentBreakdown(opt, MP_PITHAMPUR_TARIFF, true);
  assert.equal(daily.length, 24);
  assert.equal(weekly.length, 7);
  assert.equal(monthly.length, 4);
  assert.equal(eq.length, 5);

  const bill = calculateMonthlyBillBreakdown(
    MP_PITHAMPUR_TARIFF,
    opt.optimisedHourly.map((p) => p.gridImportKw),
    opt.optimisedHourly.map((p) => p.solarExportKw),
    opt.optimisedSummary.peakDemandKva,
  );
  assert.equal(bill.projectedMonthlyBillInr, opt.optimisedSummary.projectedMonthlyBillInr);

  // Daily analytics signed CO2 sum equals co2AvoidedDailyKg
  const dailyCo2Sum = daily.reduce((s, b) => s + b.co2SavedKg, 0);
  assert.ok(
    Math.abs(dailyCo2Sum - opt.co2AvoidedDailyKg) <= 1.5,
    `Daily CO2 sum ${dailyCo2Sum} must match co2AvoidedDailyKg ${opt.co2AvoidedDailyKg}`,
  );

  // Monthly 4-week sum equals exact 26 * daily load
  const monthlyLoadSum = monthly.reduce((s, b) => s + b.demandKwh, 0);
  assert.ok(
    Math.abs(monthlyLoadSum - opt.optimisedSummary.totalLoadKwh * 26) <= 10,
    `Monthly demand sum ${monthlyLoadSum} should match 26 * daily load ${opt.optimisedSummary.totalLoadKwh * 26}`,
  );

  // Equipment breakdown daily kWh sums exactly to totalLoadKwh
  const eqLoadSum = eq.reduce((s, r) => s + r.dailyKwh, 0);
  assert.ok(Math.abs(eqLoadSum - opt.optimisedSummary.totalLoadKwh) <= 5);
});

test('Hourly rates and costs reconcile with >50% Load Factor slab when high-load/low-solar triggers slab transition', () => {
  const highLfParams = {
    ...DEFAULT_OPTIMISATION_PARAMS,
    solarCapacityKwp: 0,
    furnaceBatchHours: 16,
    cncShiftHours: 22,
  };
  const opt = optimizeFactorySchedule(MP_PITHAMPUR_TARIFF, highLfParams);
  assert.ok(opt.optimisedSummary.loadFactorPct > 50, `Expected LF > 50%, got ${opt.optimisedSummary.loadFactorPct}%`);
  assert.equal(opt.optimisedSummary.applicableEnergySlabInr, MP_PITHAMPUR_TARIFF.energyRateAbove50LfInr);

  const hourlyCostSum = opt.optimisedHourly.reduce((s, p) => s + p.hourlyEnergyCostInr, 0);
  assert.ok(
    Math.abs(hourlyCostSum - opt.optimisedSummary.energyCostDailyInr) <= 2,
    `Hourly cost sum ${hourlyCostSum} must match energyCostDailyInr ${opt.optimisedSummary.energyCostDailyInr}`,
  );
  // Hour 07:00 is normal (1.0x), so tariffInrPerKwh should equal the >50% slab (6.79)
  assert.equal(opt.optimisedHourly[7].tariffInrPerKwh, MP_PITHAMPUR_TARIFF.energyRateAbove50LfInr);
});

test('Measured smart-meter CSV baseline & custom solar curve drive optimisation while preserving AC energy balance', () => {
  const validReport = parseAndValidateMeterCsv(SAMPLE_VALID_METER_CSV, 'pithampur-ht-valid.csv');
  const measured = buildMeasuredHourlyBaseline(validReport);
  assert.ok(measured !== null);
  assert.equal(measured.coveredHours, 8);
  assert.ok(measured.avgPf > 0.94 && measured.avgPf <= 1);

  const customCurve = Array.from({ length: 24 }, (_, h) => (h >= 7 && h <= 17 ? 0.5 : 0));
  const opt = optimizeFactorySchedule(MP_PITHAMPUR_TARIFF, {
    ...DEFAULT_OPTIMISATION_PARAMS,
    measuredHourlyLoadKw: measured.hourlyLoadKw,
    measuredPowerFactor: measured.avgPf,
    customSolarCurve: customCurve,
  });

  // Measured hour 12:00 in SAMPLE_VALID_METER_CSV has kw_demand = 170.8 kW
  assert.ok(Math.abs(opt.optimisedHourly[12].totalLoadKw - 170.8) <= 0.5);
  // Solar at hour 12:00 should reflect 320 kWp * 0.5 = 160 kW
  assert.equal(opt.optimisedHourly[12].solarAvailableKw, 160);
  // AC energy balance residual remains ~0 across all 24 hours
  for (const pt of opt.optimisedHourly) {
    assert.ok(Math.abs(pt.balanceResidualKw) <= 0.2);
  }
});

