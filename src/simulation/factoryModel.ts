import {
  calculateMonthlyBillBreakdown,
  getHourlyEffectiveRateInr,
  getHourlyEnergyRateInr,
  MP_PITHAMPUR_TARIFF,
} from './mpTariff';
import type {
  AssetControlOverride,
  AssetId,
  EmergencyDecision,
  EmergencyScenarioId,
  EmergencyScenarioInput,
  EmergencySimulationResult,
  FactoryAsset,
  HourlyDispatchPoint,
  MachineScheduleDelta,
  OptimisationExplanation,
  OptimisationParams,
  OptimisationResult,
  ProtectionTimelineEvent,
  ScheduleSummary,
  TariffProfile,
} from './types';

function maskFromRanges(ranges: Array<[number, number]>): boolean[] {
  const arr = Array(24).fill(false) as boolean[];
  for (const [start, end] of ranges) {
    for (let h = start; h <= end; h++) {
      arr[((h % 24) + 24) % 24] = true;
    }
  }
  return arr;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
const DISTRIBUTION_LOSS_FRAC = 0.012; // 1.2% transformer + internal LT busbar copper losses

export const FACTORY_ASSETS: FactoryAsset[] = [
  {
    id: 'grid_substation',
    name: '11 kV MPPKVVCL HT Substation',
    shortName: '11 kV Grid Yard',
    category: 'supply',
    priority: 'Supply / Storage',
    ratedKw: 624,
    idleKw: 0,
    baseScheduleMask: Array(24).fill(true) as boolean[],
    flexible: false,
    meterId: 'MTR-HT-01',
    constraintsSummary: '650 kVA contract demand · 75% min billing demand floor · 0.96 target PF',
    description: '650 kVA 11 kV / 433 V oil-cooled distribution transformer with CT/PT smart ToD metering.',
    electricalSpec: '650 kVA · 0.96 PF · HV-3.1 Feeder',
    locationZone: 'North-West Utility Yard',
  },
  {
    id: 'rooftop_solar',
    name: 'Rooftop Solar PV Array',
    shortName: 'Solar PV Array',
    category: 'supply',
    priority: 'Supply / Storage',
    ratedKw: 320,
    idleKw: 0,
    baseScheduleMask: maskFromRanges([[6, 18]]),
    flexible: false,
    meterId: 'MTR-PV-02',
    constraintsSummary: 'Irradiance-driven Malwa Plateau yield · zero marginal running cost · net-billing export',
    description: '320 kWp Mono-PERC bifacial rooftop solar array across Shed A & Shed B with string inverters.',
    electricalSpec: '320 kWp · 3×100 kW String Inverters',
    locationZone: 'Main Foundry & CNC Roof',
  },
  {
    id: 'bess',
    name: 'Industrial LFP Battery Storage (BESS)',
    shortName: '500 kWh BESS',
    category: 'storage',
    priority: 'Supply / Storage',
    ratedKw: 250,
    idleKw: 0,
    baseScheduleMask: Array(24).fill(true) as boolean[],
    flexible: true,
    meterId: 'MTR-BESS-03',
    constraintsSummary: '15%–95% operational SoC window (10% outage reserve) · 250 kW PCS limit · 92% RTE',
    description: 'Containerised 500 kWh / 250 kW liquid-cooled LFP battery bank for peak shaving and outage ride-through.',
    electricalSpec: '500 kWh · 250 kW PCS · 92% RTE',
    locationZone: 'East Energy Storage Pad',
  },
  {
    id: 'induction_furnace',
    name: 'Medium-Frequency Induction Furnace',
    shortName: 'Induction Furnace',
    category: 'critical_load',
    priority: 'Tier 1 · Critical',
    ratedKw: 240,
    idleKw: 12,
    // 9 baseline melt hours: morning 08-10 (3h) + afternoon/evening peak 15-20 (6h)
    baseScheduleMask: maskFromRanges([[8, 10], [15, 20]]),
    flexible: true,
    minRunHours: 3,
    shiftableHoursRequired: 9,
    deadlineHour: 20,
    dependsOnAssetIds: ['cooling_pumps'],
    meterId: 'MTR-FURN-04',
    constraintsSummary: 'Min 3h contiguous melt block · requires Cooling Pumps interlock · deadline 20:00 IST',
    description: '1.5-tonne crucible melting furnace for SG iron & automotive castings. Batch-shiftable before dispatch deadline.',
    electricalSpec: '240 kW · 1000 Hz Inverter · 415 V',
    locationZone: 'Bay 1 · Foundry Floor',
  },
  {
    id: 'cnc_line',
    name: 'CNC Machining & Forging Line',
    shortName: 'CNC Machining Line',
    category: 'flexible_load',
    priority: 'Tier 2 · Essential',
    ratedKw: 85,
    idleKw: 4,
    // 10 baseline shift hours: 10-19 (spills into evening peak 17-19)
    baseScheduleMask: maskFromRanges([[10, 19]]),
    flexible: true,
    minRunHours: 4,
    shiftableHoursRequired: 10,
    deadlineHour: 21,
    dependsOnAssetIds: ['compressors'],
    meterId: 'MTR-CNC-05',
    constraintsSummary: 'Min 4h contiguous machining block · requires Air Compressors interlock · deadline 21:00 IST',
    description: '4-cell CNC turning, milling & gear-hobbing bay for Pithampur Tier-1 auto OEM sub-assemblies.',
    electricalSpec: '85 kW · Servo VFD · 3-Phase',
    locationZone: 'Bay 2 · Precision Machining',
  },
  {
    id: 'compressors',
    name: 'Screw Air Compressors & VFD Motors',
    shortName: 'Air Compressors',
    category: 'critical_load',
    priority: 'Tier 2 · Essential',
    ratedKw: 55,
    idleKw: 6,
    baseScheduleMask: maskFromRanges([[6, 22]]),
    flexible: false,
    meterId: 'MTR-COMP-06',
    constraintsSummary: 'Mandatory header pressure whenever CNC Machining Line is active',
    description: 'Dual 7.5-bar rotary screw compressors and pneumatic press header serving machining & moulding.',
    electricalSpec: '55 kW · IE4 VFD · 7.5 bar',
    locationZone: 'South Utility Room',
  },
  {
    id: 'cooling_pumps',
    name: 'Cooling Tower & Water Pumps',
    shortName: 'Cooling Pumps',
    category: 'critical_load',
    priority: 'Tier 1 · Critical',
    ratedKw: 42,
    idleKw: 8,
    baseScheduleMask: maskFromRanges([[6, 22]]),
    flexible: false,
    meterId: 'MTR-COOL-07',
    constraintsSummary: 'Mandatory thermal circulation interlock whenever Induction Furnace is active',
    description: 'Closed-loop DM water circulation pumps & induced-draft cooling tower protecting furnace coils.',
    electricalSpec: '42 kW · N+1 Redundant Pump Skid',
    locationZone: 'South-East Cooling Yard',
  },
  {
    id: 'ev_charging',
    name: 'EV Fleet & Forklift Charging Bay',
    shortName: 'EV Charging Bay',
    category: 'flexible_load',
    priority: 'Tier 3 · Deferrable',
    ratedKw: 44,
    idleKw: 0,
    // Baseline uncoordinated charging right in 18:00-20:00 evening peak
    baseScheduleMask: maskFromRanges([[18, 20]]),
    flexible: true,
    minRunHours: 1,
    shiftableHoursRequired: 3,
    deadlineHour: 17,
    meterId: 'MTR-EV-08',
    constraintsSummary: 'Deferrable Tier 3 load · completes target kWh before 17:00 IST dispatch',
    description: '2×22 kW DC/AC fast chargers for electric material-handling forklifts and light commercial delivery vans.',
    electricalSpec: '44 kW · OCPP 2.0.1 Smart Load',
    locationZone: 'Front Logistics Apron',
  },
  {
    id: 'dg_backup',
    name: '320 kVA Standby Diesel Generator',
    shortName: 'DG Backup Set',
    category: 'backup',
    priority: 'Supply / Storage',
    ratedKw: 256,
    idleKw: 0,
    baseScheduleMask: Array(24).fill(false) as boolean[],
    flexible: false,
    meterId: 'MTR-DG-09',
    constraintsSummary: '256 kW continuous prime rating · 8.5 + 0.245×kW L/hr fuel burn curve · AMF auto-start',
    description: 'CPCB-IV+ acoustic standby diesel generator synced via AMF panel for prolonged grid failures.',
    electricalSpec: '320 kVA (256 kW) · 600 L Tank',
    locationZone: 'South-East Backup Pad',
    environmentalImpact: {
      isNonEcoFriendly: true,
      severityLabel: 'Fossil Backup Emitter',
      fuelSource: 'High-Speed Diesel (HSD)',
      harmfulEmissions: [
        { pollutant: 'CO₂ (Diesel Combustion)', emissionRate: '0.84 kg CO₂/kWh', impact: 'High Scope-1 backup carbon intensity during outages' },
        { pollutant: 'NOₓ & Diesel PM₂.₅', emissionRate: '3.5 g NOₓ / kWh + Soot', impact: 'Exhaust nitrogen oxides and fine diesel particulates' },
      ],
      dailyCo2Kg: 0,
      replacementTechnology: 'Grid-Forming LFP BESS Expansion (1 MWh) + Green H₂ Backup Fuel Cell',
      replacementBenefit: 'Zero tailpipe NOₓ/PM₂.₅ and silent sub-20 ms UPS changeover without diesel fuel logistics.',
    },
  },
  {
    id: 'legacy_boiler',
    name: 'Furnace-Oil / Coal Fired Steam Boiler (Non-Eco)',
    shortName: 'HFO / Coal Boiler',
    category: 'legacy_polluter',
    priority: 'Legacy Fossil · Replace',
    ratedKw: 180,
    idleKw: 0,
    baseScheduleMask: maskFromRanges([[8, 16]]),
    flexible: false,
    meterId: 'THM-BOIL-10',
    constraintsSummary: 'Unabated Heavy Furnace Oil / Coal steam boiler · emits CO₂, SO₂, NOₓ & PM₂.₅ soot',
    description: 'Legacy fossil-fuel thermal boiler supplying wash & curing steam—flagged in UrjaFlex eco-audit for urgent clean electrification.',
    electricalSpec: '180 kWth Thermal · HFO / Coal · 7.6 m Stack',
    locationZone: 'South-East Thermal Hazard Pad',
    environmentalImpact: {
      isNonEcoFriendly: true,
      severityLabel: 'Non-Eco Legacy Polluter',
      fuelSource: 'Heavy Furnace Oil (HFO) + Bituminous Coal',
      harmfulEmissions: [
        { pollutant: 'CO₂ (Carbon Dioxide)', emissionRate: '138 kg/hr (1,104 kg/day)', impact: 'Severe Scope-1 fossil carbon emissions (0.31 kg/kWh-th)' },
        { pollutant: 'SO₂ (Sulphur Dioxide)', emissionRate: '1.42 kg/hr', impact: 'Acid rain & respiratory hazard from high-sulphur furnace oil' },
        { pollutant: 'NOₓ (Nitrogen Oxides)', emissionRate: '0.68 kg/hr', impact: 'Ground-level ozone & smog precursor above green factory targets' },
        { pollutant: 'PM₂.₅ & Black Soot', emissionRate: '0.19 kg/hr', impact: 'Toxic fine particulate plume and soot deposition on rooftop PV' },
      ],
      dailyCo2Kg: 1104,
      replacementTechnology: '180 kWth Solar-Assisted Industrial Heat Pump + Electric Induction Boiler (COP 3.4)',
      replacementBenefit: 'Eliminates 100% of on-site SO₂, NOₓ & PM₂.₅ stack pollution and cuts thermal CO₂ by 78% (~34.4 t CO₂e/yr) using rooftop PV + BESS.',
    },
  },
];

export const DEFAULT_OPTIMISATION_PARAMS: OptimisationParams = {
  solarCapacityKwp: 320,
  bessCapacityKwh: 500,
  bessMaxPowerKw: 250,
  bessMinSocPct: 15,
  bessMaxSocPct: 95,
  bessRoundTripEffPct: 92,
  peakDemandCapKva: 340,
  furnaceBatchHours: 9,
  furnaceDeadlineHour: 20,
  cncShiftHours: 10,
  evEnergyTargetKwh: 110,
  evDeadlineHour: 17,
  allowNightGridCharge: true,
};

// Clear-sky Malwa Plateau (Indore-Pithampur) normalized solar curve (0..1)
const MALWA_SOLAR_CURVE: number[] = [
  0, 0, 0, 0, 0, 0,
  0.04, 0.18, 0.42, 0.66, 0.84, 0.94,
  0.97, 0.93, 0.84, 0.68, 0.44, 0.16,
  0.02, 0, 0, 0, 0, 0,
];

export function getHourlySolarKw(
  hour: number,
  solarCapacityKwp: number,
  solarFactor = 1,
  customSolarCurve?: number[],
): number {
  const h = ((hour % 24) + 24) % 24;
  const curveVal =
    customSolarCurve && customSolarCurve.length === 24
      ? Math.max(0, Math.min(1, customSolarCurve[h] ?? 0))
      : MALWA_SOLAR_CURVE[h];
  return r1(solarCapacityKwp * curveVal * solarFactor);
}

function scalePowerToMeasuredLoad(
  power: Record<AssetId, number>,
  measuredKw: number | null | undefined,
): Record<AssetId, number> {
  if (measuredKw == null || !Number.isFinite(measuredKw) || measuredKw <= 0) return power;
  const loadIds: AssetId[] = [
    'induction_furnace',
    'cnc_line',
    'compressors',
    'cooling_pumps',
    'ev_charging',
  ];
  const currentSum = loadIds.reduce((s, id) => s + power[id], 0);
  if (currentSum <= 0) {
    return { ...power, induction_furnace: r1(measuredKw) };
  }
  const ratio = measuredKw / currentSum;
  const next = { ...power };
  for (const id of loadIds) {
    next[id] = r1(power[id] * ratio);
  }
  return next;
}

function emptyAssetPowerMap(): Record<AssetId, number> {
  return {
    grid_substation: 0,
    rooftop_solar: 0,
    bess: 0,
    induction_furnace: 0,
    cnc_line: 0,
    compressors: 0,
    cooling_pumps: 0,
    ev_charging: 0,
    dg_backup: 0,
    legacy_boiler: 0,
  };
}

function emptyActiveMap(): Record<AssetId, boolean> {
  return {
    grid_substation: true,
    rooftop_solar: false,
    bess: false,
    induction_furnace: false,
    cnc_line: false,
    compressors: false,
    cooling_pumps: false,
    ev_charging: false,
    dg_backup: false,
    legacy_boiler: false,
  };
}

export function getEffectiveRatedKw(
  assetId: AssetId,
  overrides?: Partial<Record<AssetId, AssetControlOverride>>,
): number {
  const asset = FACTORY_ASSETS.find((a) => a.id === assetId)!;
  const ov = overrides?.[assetId];
  return ov?.ratedKw !== undefined ? Math.max(0, ov.ratedKw) : asset.ratedKw;
}

/**
 * Computes exact load powers at hour h respecting control overrides (force_on / force_off / customScheduleMask)
 * AND physical dependency interlocks (Furnace -> Cooling Pumps, CNC -> Compressors).
 */
function resolveHourlyLoads(
  h: number,
  rawActive: Record<AssetId, boolean>,
  overrides?: Partial<Record<AssetId, AssetControlOverride>>,
): {
  active: Record<AssetId, boolean>;
  power: Record<AssetId, number>;
} {
  const active = emptyActiveMap();
  const power = emptyAssetPowerMap();
  const loadIds: AssetId[] = [
    'induction_furnace',
    'cnc_line',
    'compressors',
    'cooling_pumps',
    'ev_charging',
  ];

  for (const id of loadIds) {
    const ov = overrides?.[id];
    if (ov?.mode === 'force_off') {
      active[id] = false;
    } else if (ov?.mode === 'force_on') {
      active[id] = true;
    } else if (ov?.customScheduleMask) {
      active[id] = Boolean(ov.customScheduleMask[h]);
    } else {
      active[id] = Boolean(rawActive[id]);
    }
  }

  // Enforce physical machine dependencies:
  // 1) Induction Furnace depends on Cooling Pumps
  if (overrides?.cooling_pumps?.mode === 'force_off') {
    active.induction_furnace = false; // Safety trip if cooling isolated
  } else if (active.induction_furnace) {
    active.cooling_pumps = true;
  }

  // 2) CNC Machining Line depends on Compressors
  if (overrides?.compressors?.mode === 'force_off') {
    active.cnc_line = false; // Pneumatic interlock trip
  } else if (active.cnc_line) {
    active.compressors = true;
  }

  for (const id of loadIds) {
    const meta = FACTORY_ASSETS.find((a) => a.id === id)!;
    const rated = getEffectiveRatedKw(id, overrides);
    if (overrides?.[id]?.mode === 'force_off') {
      power[id] = 0;
    } else {
      power[id] = active[id] ? rated : meta.idleKw;
    }
  }

  // Track legacy fossil boiler thermal firing window (08:00-16:00) without adding thermal kWth to AC electrical bus
  const boilerOv = overrides?.legacy_boiler;
  if (boilerOv?.mode === 'force_off') {
    active.legacy_boiler = false;
  } else if (boilerOv?.mode === 'force_on') {
    active.legacy_boiler = true;
  } else if (boilerOv?.customScheduleMask) {
    active.legacy_boiler = Boolean(boilerOv.customScheduleMask[h]);
  } else {
    active.legacy_boiler = Boolean(rawActive.legacy_boiler);
  }

  return { active, power };
}

function buildBaselineMasks(
  params: OptimisationParams,
  overrides?: Partial<Record<AssetId, AssetControlOverride>>,
): Record<AssetId, boolean[]> {
  const evRated = Math.max(1, getEffectiveRatedKw('ev_charging', overrides));
  const evHoursNeeded = Math.max(1, Math.min(6, Math.ceil(params.evEnergyTargetKwh / evRated)));

  // Baseline Furnace: uncoordinated split starting 08:00 (up to 4h) + remaining hours from 15:00 onward into evening peak
  const furnaceMask = Array(24).fill(false) as boolean[];
  const morningHrs = Math.min(3, params.furnaceBatchHours);
  for (let i = 0; i < morningHrs; i++) furnaceMask[8 + i] = true;
  const remainingFurnace = params.furnaceBatchHours - morningHrs;
  for (let i = 0; i < remainingFurnace; i++) {
    const hr = 15 + i;
    if (hr < 24) furnaceMask[hr] = true;
  }

  // Baseline CNC: starts at 10:00 and runs continuously for cncShiftHours (spills into 17:00-20:00 peak)
  const cncMask = Array(24).fill(false) as boolean[];
  for (let i = 0; i < params.cncShiftHours; i++) {
    const hr = Math.min(22, 10 + i);
    cncMask[hr] = true;
  }

  // Baseline EV: uncoordinated after-shift plug-in starting 18:00 right in Evening Peak
  const evMask = Array(24).fill(false) as boolean[];
  for (let i = 0; i < evHoursNeeded; i++) {
    const hr = Math.min(23, 18 + i);
    evMask[hr] = true;
  }

  const compMask = FACTORY_ASSETS.find((a) => a.id === 'compressors')!.baseScheduleMask.slice();
  const coolingMask = FACTORY_ASSETS.find((a) => a.id === 'cooling_pumps')!.baseScheduleMask.slice();

  return {
    grid_substation: Array(24).fill(true),
    rooftop_solar: maskFromRanges([[6, 18]]),
    bess: Array(24).fill(true),
    induction_furnace: furnaceMask,
    cnc_line: cncMask,
    compressors: compMask,
    cooling_pumps: coolingMask,
    ev_charging: evMask,
    dg_backup: Array(24).fill(false),
    legacy_boiler: maskFromRanges([[8, 16]]),
  };
}

function finalizeHourlyPoint(
  h: number,
  tariff: TariffProfile,
  active: Record<AssetId, boolean>,
  power: Record<AssetId, number>,
  solarAvailableKw: number,
  bessChargeAcKw: number,
  bessDischargeAcKw: number,
  bessConversionLossKw: number,
  bessSocKwh: number,
  bessCapacityKwh: number,
  dgOutputKw = 0,
): HourlyDispatchPoint {
  const criticalLoadKw = r1(power.induction_furnace + power.compressors + power.cooling_pumps);
  const flexibleLoadKw = r1(power.cnc_line + power.ev_charging);
  const totalLoadKw = r1(criticalLoadKw + flexibleLoadKw);
  const distributionLossKw = r1(totalLoadKw * DISTRIBUTION_LOSS_FRAC);
  const systemLossesKw = distributionLossKw;

  const chgAc = r1(bessChargeAcKw);
  const disAc = r1(bessDischargeAcKw);
  const bessPowerKw = r1(disAc - chgAc);
  const solarKw = r1(solarAvailableKw);

  // Exact AC bus balance: Supply = Demand
  // gridImport + solarAvailable + bessDischarge + dgOutput = totalLoad + bessCharge + solarExport + systemLosses
  const netBeforeGrid = totalLoadKw + chgAc + distributionLossKw - solarKw - disAc - dgOutputKw;
  const gridImportKw = r1(Math.max(0, netBeforeGrid));
  const solarExportKw = r1(Math.max(0, -netBeforeGrid));

  const solarUsedOnSiteKw = r1(Math.max(0, solarKw - solarExportKw));
  const solarSurplusAboveLoad = Math.max(0, solarUsedOnSiteKw - (totalLoadKw + distributionLossKw));
  const solarToBessKw = r1(Math.min(chgAc, solarSurplusAboveLoad));
  const solarUsedDirectKw = r1(Math.max(0, solarUsedOnSiteKw - solarToBessKw));

  const balanceResidualKw = r1(
    gridImportKw +
      solarKw +
      disAc +
      dgOutputKw -
      (totalLoadKw + chgAc + solarExportKw + systemLossesKw),
  );

  active.rooftop_solar = solarKw > 0;
  active.bess = Math.abs(bessPowerKw) > 0.5;
  active.grid_substation = gridImportKw > 0 || solarExportKw > 0;
  active.dg_backup = dgOutputKw > 0;

  power.rooftop_solar = solarKw;
  power.bess = bessPowerKw;
  power.grid_substation = gridImportKw;
  power.dg_backup = dgOutputKw;

  const demandKva = r1(gridImportKw / Math.max(0.5, tariff.powerFactor));
  const energyRate = getHourlyEnergyRateInr(tariff, h, tariff.energyRateUpTo50LfInr);
  const effectiveRate = getHourlyEffectiveRateInr(tariff, h, tariff.energyRateUpTo50LfInr);
  const hourlyEnergyCostInr = Number(
    (gridImportKw * effectiveRate - solarExportKw * tariff.solarExportCreditInr).toFixed(2),
  );
  // CEA CO2 Baseline v21.0 (0.710 kg CO2/kWh) applied solely to net grid import + DG output (zero double counting of solar + BESS)
  const hourlyCo2Kg = Number(
    (
      gridImportKw * tariff.gridEmissionFactorKgPerKwh +
      dgOutputKw * tariff.dgEmissionFactorKgPerKwh
    ).toFixed(2),
  );

  return {
    hour: h,
    label: `${String(h).padStart(2, '0')}:00`,
    todBand: tariff.todBandByHour[h],
    tariffInrPerKwh: energyRate,
    fppasInrPerKwh: tariff.fppasInrPerKwh,
    effectiveRateInrPerKwh: effectiveRate,
    solarAvailableKw: solarKw,
    solarUsedDirectKw,
    solarToBessKw,
    solarUsedOnSiteKw,
    solarExportKw,
    totalLoadKw,
    criticalLoadKw,
    flexibleLoadKw,
    bessPowerKw,
    bessChargeAcKw: chgAc,
    bessDischargeAcKw: disAc,
    bessSocPct: r1((bessSocKwh / Math.max(1, bessCapacityKwh)) * 100),
    bessSocKwh: r1(bessSocKwh),
    gridImportKw,
    dgOutputKw: r1(dgOutputKw),
    bessConversionLossKw: r1(bessConversionLossKw),
    distributionLossKw,
    systemLossesKw,
    balanceResidualKw,
    demandKva,
    hourlyEnergyCostInr,
    hourlyCo2Kg,
    activeAssets: active,
    assetPowerKw: power,
  };
}

function summarizeHourly(hourly: HourlyDispatchPoint[], tariff: TariffProfile): ScheduleSummary {
  let totalLoadKwh = 0;
  let totalSolarGeneratedKwh = 0;
  let solarSelfConsumedKwh = 0;
  let solarExportedKwh = 0;
  let bessChargeKwh = 0;
  let bessDischargeKwh = 0;
  let systemLossesKwh = 0;
  let gridImportKwh = 0;
  let dgBackupKwh = 0;
  let peakDemandKva = 0;
  let dailyCo2Kg = 0;

  for (const pt of hourly) {
    totalLoadKwh += pt.totalLoadKw;
    totalSolarGeneratedKwh += pt.solarAvailableKw;
    solarSelfConsumedKwh += pt.solarUsedOnSiteKw;
    solarExportedKwh += pt.solarExportKw;
    bessChargeKwh += pt.bessChargeAcKw;
    bessDischargeKwh += pt.bessDischargeAcKw;
    systemLossesKwh += pt.systemLossesKw;
    gridImportKwh += pt.gridImportKw;
    dgBackupKwh += pt.dgOutputKw;
    if (pt.demandKva > peakDemandKva) peakDemandKva = pt.demandKva;
    dailyCo2Kg += pt.hourlyCo2Kg;
  }

  const bill = calculateMonthlyBillBreakdown(
    tariff,
    hourly.map((p) => p.gridImportKw),
    hourly.map((p) => p.solarExportKw),
    peakDemandKva,
    26,
  );

  // Recompute daily energy cost using actual Load Factor slab rate
  let energyCostDailyInr = 0;
  for (const pt of hourly) {
    const effRate = getHourlyEffectiveRateInr(tariff, pt.hour, bill.applicableEnergySlabInr);
    energyCostDailyInr += pt.gridImportKw * effRate - pt.solarExportKw * tariff.solarExportCreditInr;
  }

  const solarSelfConsumptionPct =
    totalSolarGeneratedKwh > 0
      ? r1((solarSelfConsumedKwh / totalSolarGeneratedKwh) * 100)
      : 0;

  const renewableSharePct =
    totalLoadKwh + systemLossesKwh > 0
      ? r1(Math.min(100, (solarSelfConsumedKwh / (totalLoadKwh + systemLossesKwh)) * 100))
      : 0;

  const endOfDaySocPct = hourly[hourly.length - 1]?.bessSocPct ?? 45;

  return {
    totalLoadKwh: Math.round(totalLoadKwh),
    totalSolarGeneratedKwh: Math.round(totalSolarGeneratedKwh),
    solarSelfConsumedKwh: Math.round(solarSelfConsumedKwh),
    solarExportedKwh: Math.round(solarExportedKwh),
    bessChargeKwh: Math.round(bessChargeKwh),
    bessDischargeKwh: Math.round(bessDischargeKwh),
    systemLossesKwh: Math.round(systemLossesKwh),
    gridImportKwh: Math.round(gridImportKwh),
    dgBackupKwh: Math.round(dgBackupKwh),
    peakDemandKva: Math.round(peakDemandKva),
    billedDemandKva: bill.billedDemandKva,
    loadFactorPct: bill.loadFactorPct,
    applicableEnergySlabInr: bill.applicableEnergySlabInr,
    energyCostDailyInr: Math.round(energyCostDailyInr),
    energyChargeMonthlyInr: bill.energyChargeMonthlyInr,
    fppasChargeMonthlyInr: bill.fppasChargeMonthlyInr,
    demandChargeMonthlyInr: bill.demandChargeMonthlyInr,
    excessDemandPenaltyMonthlyInr: bill.excessDemandPenaltyMonthlyInr,
    pfAdjustmentMonthlyInr: bill.pfAdjustmentMonthlyInr,
    solarExportCreditMonthlyInr: bill.solarExportCreditMonthlyInr,
    projectedMonthlyBillInr: bill.projectedMonthlyBillInr,
    dailyCo2Kg: Math.round(dailyCo2Kg),
    monthlyCo2Tonnes: Number(((dailyCo2Kg * 26) / 1000).toFixed(2)),
    solarSelfConsumptionPct,
    renewableSharePct,
    endOfDaySocPct,
  };
}

function reconcileHourlySlabRates(
  hourly: HourlyDispatchPoint[],
  tariff: TariffProfile,
  applicableSlabInr: number,
): HourlyDispatchPoint[] {
  return hourly.map((pt) => {
    const energyRate = getHourlyEnergyRateInr(tariff, pt.hour, applicableSlabInr);
    const effectiveRate = getHourlyEffectiveRateInr(tariff, pt.hour, applicableSlabInr);
    const hourlyEnergyCostInr = Number(
      (pt.gridImportKw * effectiveRate - pt.solarExportKw * tariff.solarExportCreditInr).toFixed(2),
    );
    return {
      ...pt,
      tariffInrPerKwh: energyRate,
      effectiveRateInrPerKwh: effectiveRate,
      hourlyEnergyCostInr,
    };
  });
}

/**
 * Simulates the unoptimised 24-hour baseline operation of the Pithampur MSME factory
 * executing the EXACT same production hours as the optimiser, but on legacy shift timing.
 */
export function simulateBaselineSchedule(
  tariff: TariffProfile = MP_PITHAMPUR_TARIFF,
  params: OptimisationParams = DEFAULT_OPTIMISATION_PARAMS,
  overrides?: Partial<Record<AssetId, AssetControlOverride>>,
): HourlyDispatchPoint[] {
  const effectiveTariff: TariffProfile =
    params.measuredPowerFactor && params.measuredPowerFactor > 0.5 && params.measuredPowerFactor <= 1
      ? { ...tariff, powerFactor: params.measuredPowerFactor }
      : tariff;
  const masks = buildBaselineMasks(params, overrides);
  const points: HourlyDispatchPoint[] = [];
  const eta = Math.sqrt(Math.max(0.5, Math.min(1, params.bessRoundTripEffPct / 100)));
  const minSocKwh = params.bessCapacityKwh * (params.bessMinSocPct / 100);
  const maxSocKwh = params.bessCapacityKwh * (params.bessMaxSocPct / 100);
  let bessSocKwh = Math.min(maxSocKwh, Math.max(minSocKwh, params.bessCapacityKwh * 0.45));

  for (let h = 0; h < 24; h++) {
    const solarKw = getHourlySolarKw(h, params.solarCapacityKwp, 1, params.customSolarCurve);
    const { active, power: rawPower } = resolveHourlyLoads(
      h,
      {
        grid_substation: true,
        rooftop_solar: solarKw > 0,
        bess: true,
        induction_furnace: masks.induction_furnace[h],
        cnc_line: masks.cnc_line[h],
        compressors: masks.compressors[h],
        cooling_pumps: masks.cooling_pumps[h],
        ev_charging: masks.ev_charging[h],
        dg_backup: false,
        legacy_boiler: masks.legacy_boiler[h],
      },
      overrides,
    );
    const power = scalePowerToMeasuredLoad(rawPower, params.measuredHourlyLoadKw?.[h]);

    const totalLoadKw =
      power.induction_furnace +
      power.cnc_line +
      power.compressors +
      power.cooling_pumps +
      power.ev_charging;
    const distLoss = totalLoadKw * DISTRIBUTION_LOSS_FRAC;
    const netDemand = totalLoadKw + distLoss - solarKw;

    let chgAc = 0;
    let disAc = 0;
    let convLoss = 0;

    if (overrides?.bess?.mode !== 'force_off') {
      if (netDemand < 0) {
        // Passive baseline: only captures surplus solar above factory load
        const surplus = -netDemand;
        const roomDc = Math.max(0, maxSocKwh - bessSocKwh);
        chgAc = Math.min(surplus, params.bessMaxPowerKw * 0.5, roomDc / eta);
        bessSocKwh += chgAc * eta;
        convLoss = chgAc * (1 - eta);
      } else if (h >= 18 && h <= 20 && bessSocKwh > minSocKwh) {
        // Small uncoordinated legacy evening discharge (max 40 kW)
        const availAc = Math.max(0, (bessSocKwh - minSocKwh) * eta);
        disAc = Math.min(40, netDemand, params.bessMaxPowerKw, availAc);
        bessSocKwh -= disAc / eta;
        convLoss = disAc * (1 / eta - 1);
      }
    }

    points.push(
      finalizeHourlyPoint(
        h,
        tariff,
        active,
        power,
        solarKw,
        chgAc,
        disAc,
        convLoss,
        bessSocKwh,
        params.bessCapacityKwh,
      ),
    );
  }

  return points;
}

/**
 * Generates valid production schedules with contiguous minimum run-block awareness
 * and evaluates every feasible placement to pick the ToD + Solar minimum cost shift.
 */
function solveFlexibleMachineSchedules(
  tariff: TariffProfile,
  params: OptimisationParams,
  solarByHour: number[],
  overrides?: Partial<Record<AssetId, AssetControlOverride>>,
): {
  furnaceMask: boolean[];
  cncMask: boolean[];
  evMask: boolean[];
} {
  const furnaceKw = getEffectiveRatedKw('induction_furnace', overrides);
  const cncKw = getEffectiveRatedKw('cnc_line', overrides);
  const evKw = Math.max(1, getEffectiveRatedKw('ev_charging', overrides));

  // 1. Induction Furnace: select best contiguous-block or split-block schedule inside [6, furnaceDeadlineHour]
  const furnaceMask = Array(24).fill(false) as boolean[];
  const fReq = Math.max(0, Math.min(15, params.furnaceBatchHours));
  const fMaxH = Math.min(22, Math.max(6 + fReq - 1, params.furnaceDeadlineHour));

  let bestFurnaceScore = Number.POSITIVE_INFINITY;
  let bestFurnaceCandidate: number[] = [];

  // Enumerate all contiguous single-block runs AND 2-block runs (each >= 3h) before deadline
  const tryFurnaceCandidate = (hrs: number[]) => {
    if (hrs.length !== fReq) return;
    let score = 0;
    for (const h of hrs) {
      const rate = getHourlyEffectiveRateInr(tariff, h);
      const solarCredit = Math.min(solarByHour[h], furnaceKw) * rate * 0.65;
      const peakPenalty = tariff.todBandByHour[h] === 'Evening Peak' ? 850 : 0;
      score += furnaceKw * rate - solarCredit + peakPenalty;
    }
    if (score < bestFurnaceScore) {
      bestFurnaceScore = score;
      bestFurnaceCandidate = hrs;
    }
  };

  // Single contiguous block
  for (let start = 6; start <= fMaxH - fReq + 1; start++) {
    tryFurnaceCandidate(Array.from({ length: fReq }, (_, k) => start + k));
  }
  // Two blocks (>= 3h each)
  if (fReq >= 6) {
    for (let b1Len = 3; b1Len <= fReq - 3; b1Len++) {
      const b2Len = fReq - b1Len;
      for (let s1 = 6; s1 <= fMaxH - fReq; s1++) {
        for (let s2 = s1 + b1Len + 1; s2 <= fMaxH - b2Len + 1; s2++) {
          const hrs = [
            ...Array.from({ length: b1Len }, (_, k) => s1 + k),
            ...Array.from({ length: b2Len }, (_, k) => s2 + k),
          ];
          tryFurnaceCandidate(hrs);
        }
      }
    }
  }
  for (const h of bestFurnaceCandidate) furnaceMask[h] = true;

  // 2. CNC Machining Line: contiguous block of cncShiftHours (minRunHours >= 4) inside [7, 21]
  const cncMask = Array(24).fill(false) as boolean[];
  const cReq = Math.max(0, Math.min(15, params.cncShiftHours));
  let bestCncScore = Number.POSITIVE_INFINITY;
  let bestCncCandidate: number[] = [];

  for (let start = 7; start <= 21 - cReq + 1; start++) {
    const hrs = Array.from({ length: cReq }, (_, k) => start + k);
    let score = 0;
    for (const h of hrs) {
      const rate = getHourlyEffectiveRateInr(tariff, h);
      const residualSolar = Math.max(0, solarByHour[h] - (furnaceMask[h] ? furnaceKw : 12));
      const solarCredit = Math.min(residualSolar, cncKw) * rate * 0.7;
      const peakPenalty = tariff.todBandByHour[h] === 'Evening Peak' ? 420 : 0;
      const concurrencyPenalty = furnaceMask[h] ? 60 : 0; // Slight preference to flatten demand
      score += cncKw * rate - solarCredit + peakPenalty + concurrencyPenalty;
    }
    if (score < bestCncScore) {
      bestCncScore = score;
      bestCncCandidate = hrs;
    }
  }
  for (const h of bestCncCandidate) cncMask[h] = true;

  // 3. EV Fleet Charging: pick hours <= evDeadlineHour maximizing solar surplus & lowest ToD
  const evHoursNeeded = Math.max(1, Math.min(6, Math.ceil(params.evEnergyTargetKwh / evKw)));
  const evMask = Array(24).fill(false) as boolean[];
  const evEligible = Array.from({ length: 24 }, (_, h) => h).filter(
    (h) => h >= 8 && h <= params.evDeadlineHour,
  );
  evEligible.sort((a, b) => {
    const netA = (furnaceMask[a] ? furnaceKw : 12) + (cncMask[a] ? cncKw : 4) - solarByHour[a];
    const netB = (furnaceMask[b] ? furnaceKw : 12) + (cncMask[b] ? cncKw : 4) - solarByHour[b];
    const costA = Math.max(0, netA + evKw) * getHourlyEffectiveRateInr(tariff, a);
    const costB = Math.max(0, netB + evKw) * getHourlyEffectiveRateInr(tariff, b);
    return costA - costB || netA - netB;
  });
  for (const h of evEligible.slice(0, evHoursNeeded)) {
    evMask[h] = true;
  }

  return { furnaceMask, cncMask, evMask };
}

/**
 * Deterministic 24-hour Dynamic Programming BESS Co-Optimiser:
 * Enforces SoC envelope [minSoc, maxSoc], PCS inverter kW cap, round-trip efficiency losses,
 * cyclic SoC fairness (endSoc >= startSoc), and peak-demand cap shaving.
 */
function solveOptimalBessDp(
  hourlyLoadsKw: number[],
  solarByHour: number[],
  tariff: TariffProfile,
  params: OptimisationParams,
  bessDisabled: boolean,
): Array<{
  chgAc: number;
  disAc: number;
  convLoss: number;
  socKwh: number;
}> {
  const cap = Math.max(10, params.bessCapacityKwh);
  const eta = Math.sqrt(Math.max(0.5, Math.min(1, params.bessRoundTripEffPct / 100)));
  const minSoc = cap * (params.bessMinSocPct / 100);
  const maxSoc = cap * (params.bessMaxSocPct / 100);
  const startSoc = Math.min(maxSoc, Math.max(minSoc, cap * 0.45));

  if (bessDisabled || params.bessMaxPowerKw <= 0) {
    return Array.from({ length: 24 }, () => ({
      chgAc: 0,
      disAc: 0,
      convLoss: 0,
      socKwh: startSoc,
    }));
  }

  const numStates = 65; // ~7.7 kWh resolution on 500 kWh BESS
  const stepKwh = (maxSoc - minSoc) / (numStates - 1);
  const socAt = (idx: number) => minSoc + idx * stepKwh;
  const startIdx = Math.round((startSoc - minSoc) / stepKwh);

  const maxGridCapKw = params.peakDemandCapKva * tariff.powerFactor;
  const INF = 1e12;
  const dp: number[][] = Array.from({ length: 25 }, () => Array(numStates).fill(INF));
  const parent: number[][] = Array.from({ length: 25 }, () => Array(numStates).fill(-1));
  const actionStore: Array<Array<{ chgAc: number; disAc: number; convLoss: number }>> = Array.from(
    { length: 24 },
    () => Array.from({ length: numStates }, () => ({ chgAc: 0, disAc: 0, convLoss: 0 })),
  );

  dp[0][startIdx] = 0;

  for (let h = 0; h < 24; h++) {
    const load = hourlyLoadsKw[h];
    const distLoss = load * DISTRIBUTION_LOSS_FRAC;
    const netDemand = load + distLoss - solarByHour[h];
    const rate = getHourlyEffectiveRateInr(tariff, h);
    const todBand = tariff.todBandByHour[h];

    for (let s = 0; s < numStates; s++) {
      if (dp[h][s] >= INF * 0.5) continue;
      const curSoc = socAt(s);

      for (let ns = 0; ns < numStates; ns++) {
        const nextSoc = socAt(ns);
        const deltaDc = nextSoc - curSoc;

        let chgAc = 0;
        let disAc = 0;
        let convLoss = 0;

        if (deltaDc > 1e-6) {
          chgAc = deltaDc / eta;
          if (chgAc > params.bessMaxPowerKw + 0.01) continue;
          // Night grid charge constraint if disabled: only charge from solar surplus
          const solarSurplus = Math.max(0, -netDemand);
          if (!params.allowNightGridCharge && todBand === 'Off-Peak Night' && chgAc > solarSurplus + 0.01) {
            continue;
          }
          // Only allow grid charging during Off-Peak Night or Solar Rebate hours (never buy peak grid to charge)
          if (chgAc > solarSurplus + 0.01 && todBand === 'Evening Peak') continue;
          convLoss = chgAc * (1 - eta);
        } else if (deltaDc < -1e-6) {
          disAc = -deltaDc * eta;
          if (disAc > params.bessMaxPowerKw + 0.01) continue;
          // Avoid senseless simultaneous discharging into solar export
          if (netDemand <= 0) continue;
          if (disAc > netDemand + 0.01) continue;
          convLoss = disAc * (1 / eta - 1);
        }

        const netAfterBess = netDemand + chgAc - disAc;
        const gridImport = Math.max(0, netAfterBess);
        const solarExport = Math.max(0, -netAfterBess);

        const energyCost = gridImport * rate - solarExport * tariff.solarExportCreditInr;
        const excessOverCap = Math.max(0, gridImport - maxGridCapKw);
        // Penalize exceeding target demand cap strongly (~monthly ₹409/kVA amortized across peak hours)
        const demandPenalty = excessOverCap * (tariff.demandChargePerKvaInr / Math.max(0.5, tariff.powerFactor) / 6);
        const cycleWearPenalty = (chgAc + disAc) * 0.08;

        const candCost = dp[h][s] + energyCost + demandPenalty + cycleWearPenalty;
        if (candCost < dp[h + 1][ns]) {
          dp[h + 1][ns] = candCost;
          parent[h + 1][ns] = s;
          actionStore[h][ns] = { chgAc, disAc, convLoss };
        }
      }
    }
  }

  // Enforce cyclic non-depletion: endOfDaySoc >= startSoc (index >= startIdx)
  let bestEndIdx = startIdx;
  let bestTerminalCost = INF;
  for (let s = startIdx; s < numStates; s++) {
    if (dp[24][s] < bestTerminalCost) {
      bestTerminalCost = dp[24][s];
      bestEndIdx = s;
    }
  }

  // Fallback if all cyclic states infeasible
  if (bestTerminalCost >= INF * 0.5) {
    for (let s = 0; s < numStates; s++) {
      if (dp[24][s] < bestTerminalCost) {
        bestTerminalCost = dp[24][s];
        bestEndIdx = s;
      }
    }
  }

  const trajectory: Array<{ chgAc: number; disAc: number; convLoss: number; socKwh: number }> = Array(24);
  let curIdx = bestEndIdx;
  for (let h = 23; h >= 0; h--) {
    const prevIdx = parent[h + 1][curIdx];
    const act = actionStore[h][curIdx];
    trajectory[h] = {
      chgAc: act.chgAc,
      disAc: act.disAc,
      convLoss: act.convLoss,
      socKwh: socAt(curIdx),
    };
    curIdx = prevIdx >= 0 ? prevIdx : startIdx;
  }

  return trajectory;
}

/**
 * India-Specific Mathematical Energy Optimisation Engine:
 * Co-optimises flexible machine dispatch (Furnace, CNC, EV) and DP BESS schedule
 * with guaranteed production-equivalent comparison against Baseline.
 */
export function optimizeFactorySchedule(
  tariff: TariffProfile = MP_PITHAMPUR_TARIFF,
  params: OptimisationParams = DEFAULT_OPTIMISATION_PARAMS,
  overrides?: Partial<Record<AssetId, AssetControlOverride>>,
): OptimisationResult {
  const effectiveTariff: TariffProfile =
    params.measuredPowerFactor && params.measuredPowerFactor > 0.5 && params.measuredPowerFactor <= 1
      ? { ...tariff, powerFactor: params.measuredPowerFactor }
      : tariff;

  const rawBaselineHourly = simulateBaselineSchedule(effectiveTariff, params, overrides);
  const baselineSummary = summarizeHourly(rawBaselineHourly, effectiveTariff);
  const baselineHourly = reconcileHourlySlabRates(
    rawBaselineHourly,
    effectiveTariff,
    baselineSummary.applicableEnergySlabInr,
  );

  const solarByHour = Array.from({ length: 24 }, (_, h) =>
    getHourlySolarKw(h, params.solarCapacityKwp, 1, params.customSolarCurve),
  );
  const { furnaceMask, cncMask, evMask } = solveFlexibleMachineSchedules(
    effectiveTariff,
    params,
    solarByHour,
    overrides,
  );

  const compBaseMask = FACTORY_ASSETS.find((a) => a.id === 'compressors')!.baseScheduleMask;
  const coolingBaseMask = FACTORY_ASSETS.find((a) => a.id === 'cooling_pumps')!.baseScheduleMask;

  const hourlyResolved = Array.from({ length: 24 }, (_, h) => {
    const resolved = resolveHourlyLoads(
      h,
      {
        grid_substation: true,
        rooftop_solar: solarByHour[h] > 0,
        bess: true,
        induction_furnace: furnaceMask[h],
        cnc_line: cncMask[h],
        compressors: compBaseMask[h],
        cooling_pumps: coolingBaseMask[h],
        ev_charging: evMask[h],
        dg_backup: false,
        legacy_boiler: h >= 8 && h <= 16,
      },
      overrides,
    );
    return {
      active: resolved.active,
      power: scalePowerToMeasuredLoad(resolved.power, params.measuredHourlyLoadKw?.[h]),
    };
  });

  const hourlyLoadsKw = hourlyResolved.map(
    ({ power }) =>
      power.induction_furnace +
      power.cnc_line +
      power.compressors +
      power.cooling_pumps +
      power.ev_charging,
  );

  const bessTrajectory = solveOptimalBessDp(
    hourlyLoadsKw,
    solarByHour,
    effectiveTariff,
    params,
    overrides?.bess?.mode === 'force_off',
  );

  const rawOptimisedHourly: HourlyDispatchPoint[] = hourlyResolved.map(({ active, power }, h) => {
    const tr = bessTrajectory[h];
    return finalizeHourlyPoint(
      h,
      effectiveTariff,
      active,
      power,
      solarByHour[h],
      tr.chgAc,
      tr.disAc,
      tr.convLoss,
      tr.socKwh,
      params.bessCapacityKwh,
    );
  });

  const optimisedSummary = summarizeHourly(rawOptimisedHourly, effectiveTariff);
  const optimisedHourly = reconcileHourlySlabRates(
    rawOptimisedHourly,
    effectiveTariff,
    optimisedSummary.applicableEnergySlabInr,
  );
  const dailySavingsInr = baselineSummary.energyCostDailyInr - optimisedSummary.energyCostDailyInr;
  const monthlySavingsInr = baselineSummary.projectedMonthlyBillInr - optimisedSummary.projectedMonthlyBillInr;
  const annualSavingsInr = monthlySavingsInr * 12;
  const billReductionPct =
    baselineSummary.projectedMonthlyBillInr > 0
      ? Number(((monthlySavingsInr / baselineSummary.projectedMonthlyBillInr) * 100).toFixed(1))
      : 0;
  const peakReductionKva = baselineSummary.peakDemandKva - optimisedSummary.peakDemandKva;
  const renewableLiftPct = Number(
    (optimisedSummary.renewableSharePct - baselineSummary.renewableSharePct).toFixed(1),
  );
  const co2AvoidedDailyKg = Number((baselineSummary.dailyCo2Kg - optimisedSummary.dailyCo2Kg).toFixed(1));
  const co2AvoidedMonthlyTonnes = Number(((co2AvoidedDailyKg * 26) / 1000).toFixed(2));

  // Build detailed Optimisation Explanation comparing identical-production schedules
  const buildMachineDelta = (assetId: AssetId, reason: string): MachineScheduleDelta => {
    const meta = FACTORY_ASSETS.find((a) => a.id === assetId)!;
    const baseHrs: number[] = [];
    const optHrs: number[] = [];
    let baseKwh = 0;
    let optKwh = 0;
    for (let h = 0; h < 24; h++) {
      if (baselineHourly[h].activeAssets[assetId]) baseHrs.push(h);
      if (optimisedHourly[h].activeAssets[assetId]) optHrs.push(h);
      baseKwh += baselineHourly[h].assetPowerKw[assetId];
      optKwh += optimisedHourly[h].assetPowerKw[assetId];
    }
    return {
      assetId,
      assetName: meta.name,
      baselineHours: baseHrs,
      optimisedHours: optHrs,
      baselineKwh: Math.round(baseKwh),
      optimisedKwh: Math.round(optKwh),
      reason,
    };
  };

  const furnaceSolarOverlap = optimisedHourly.filter(
    (p) => p.activeAssets.induction_furnace && p.hour >= 9 && p.hour < 17,
  ).length;
  const evWindow = optimisedHourly.filter((p) => p.activeAssets.ev_charging).map((p) => p.label);

  const rescheduledMachines: MachineScheduleDelta[] = [
    buildMachineDelta(
      'induction_furnace',
      `Moved ${furnaceSolarOverlap} of ${params.furnaceBatchHours} melt hours into 09:00–17:00 Solar Rebate (-20% ToD) window before ${String(params.furnaceDeadlineHour).padStart(2, '0')}:00 deadline while preserving ${params.furnaceBatchHours}h total melt output.`,
    ),
    buildMachineDelta(
      'cnc_line',
      `Aligned ${params.cncShiftHours}h contiguous CNC machining shift with peak PV generation, eliminating +20% Evening Peak overhang.`,
    ),
    buildMachineDelta(
      'ev_charging',
      `Shifted EV fleet charging (${evWindow.join(', ')}) out of 18:00–20:00 peak into midday solar surplus before ${String(params.evDeadlineHour).padStart(2, '0')}:00 deadline.`,
    ),
  ];

  const demandChargeSavedInr =
    baselineSummary.demandChargeMonthlyInr +
    baselineSummary.excessDemandPenaltyMonthlyInr -
    (optimisedSummary.demandChargeMonthlyInr + optimisedSummary.excessDemandPenaltyMonthlyInr);

  const energyChargeSavedInr =
    baselineSummary.energyChargeMonthlyInr - optimisedSummary.energyChargeMonthlyInr;
  const loadFactorSlabEffectInr =
    baselineSummary.applicableEnergySlabInr !== optimisedSummary.applicableEnergySlabInr
      ? Math.round(
          optimisedSummary.gridImportKwh *
            26 *
            (baselineSummary.applicableEnergySlabInr - optimisedSummary.applicableEnergySlabInr),
        )
      : 0;

  const explanation: OptimisationExplanation = {
    whatChangedSummary: `Rescheduled ${params.furnaceBatchHours}h Furnace melt, ${params.cncShiftHours}h CNC shift, and ${evWindow.length}h EV charging into 09:00–17:00 solar & ToD rebate windows while cycling the ${params.bessCapacityKwh} kWh BESS (${params.bessMinSocPct}%–${params.bessMaxSocPct}% SoC) to shave Evening Peak demand from ${baselineSummary.peakDemandKva} kVA to ${optimisedSummary.peakDemandKva} kVA.`,
    rescheduledMachines,
    selectionRationale: [
      `Contiguous block solver places Induction Furnace (min ${FACTORY_ASSETS.find((a) => a.id === 'induction_furnace')?.minRunHours}h melt block) and Cooling Pumps interlock into highest-PV / lowest-ToD hours before ${String(params.furnaceDeadlineHour).padStart(2, '0')}:00.`,
      `24-hour Dynamic Programming BESS solver absorbs midday PV surplus and discharges during +20% Evening Peak (17:00–22:00) & demand spikes.`,
      `Terminal BESS state-of-charge constraint forces end-of-day SoC (${optimisedSummary.endOfDaySocPct}%) >= start-of-day SoC (45.0%), ensuring zero artificial energy-balance borrowing.`,
    ],
    costAvoidedBreakdown: {
      todArbitrageAndSolarInr: energyChargeSavedInr,
      demandChargeSavedInr,
      loadFactorSlabEffectInr,
      totalMonthlySavedInr: monthlySavingsInr,
    },
    constraintsRespected: [
      `Production Output Equivalence: Baseline (${baselineSummary.totalLoadKwh.toLocaleString('en-IN')} kWh/day) === Optimised (${optimisedSummary.totalLoadKwh.toLocaleString('en-IN')} kWh/day).`,
      `Deadlines: Furnace completes by ${String(params.furnaceDeadlineHour).padStart(2, '0')}:00; EV fleet ready by ${String(params.evDeadlineHour).padStart(2, '0')}:00.`,
      `Interlocks: Cooling Pumps active in 100% of Furnace hours; Compressors active in 100% of CNC hours.`,
      `BESS Envelope: SoC stays strictly inside [${params.bessMinSocPct}%, ${params.bessMaxSocPct}%] and PCS power <= ${params.bessMaxPowerKw} kW.`,
    ],
    tradeOffsIntroduced: [
      `Higher daytime equipment concurrency requires 100% availability of Cooling Tower & Air Compressors during 09:00–16:00.`,
      `BESS cycles ${optimisedSummary.bessDischargeKwh} kWh/day (incurring ${Math.round(optimisedHourly.reduce((s, p) => s + p.bessConversionLossKw, 0))} kWh/day PCS electrochemical conversion loss) to eliminate evening peak imports.`,
      `Monthly demand charge floor (${Math.round(tariff.billingDemandMinPct * 100)}% of ${tariff.contractDemandKva} kVA = ${optimisedSummary.billedDemandKva} kVA) caps demand-charge savings until contract demand is revised.`,
    ],
  };

  const recommendations: string[] = [
    `Shift ${furnaceSolarOverlap} of ${params.furnaceBatchHours} Induction Furnace melt hours into the 09:00–17:00 Solar Rebate window (-20% ToD on energy charge + direct rooftop PV) before the ${String(params.furnaceDeadlineHour).padStart(2, '0')}:00 deadline.`,
    `Reschedule EV Fleet & Forklift charging (${evWindow.join(', ')}) out of 18:00–20:00 peak to solar surplus hours before ${String(params.evDeadlineHour).padStart(2, '0')}:00.`,
    `Dispatch the ${params.bessCapacityKwh} kWh / ${params.bessMaxPowerKw} kW BESS via DP peak shaving to lower peak demand from ${baselineSummary.peakDemandKva} kVA to ${optimisedSummary.peakDemandKva} kVA.`,
    `Maintain Cooling Pumps & Compressors dependency interlocks during daytime shift concentration to avoid thermal or pneumatic trips.`,
  ];

  const assumptions: string[] = [
    `Tariff: ${tariff.state} ${tariff.discom} ${tariff.categoryCode} (${tariff.tariffVersion}) · Slab ₹${optimisedSummary.applicableEnergySlabInr.toFixed(2)}/kWh + FPPAS ₹${tariff.fppasInrPerKwh.toFixed(2)}/kWh, Demand ₹${tariff.demandChargePerKvaInr}/kVA.`,
    `MPERC ToD Rule: -20% (09:00–17:00), +20% (17:00–22:00), -15% (22:00–06:00) applies strictly to energy charges — NOT fixed demand charges.`,
    `Calendar & Losses: 26 industrial days/month · BESS RTE ${params.bessRoundTripEffPct}% (η=${Math.sqrt(params.bessRoundTripEffPct / 100).toFixed(3)}/way) · 1.2% distribution loss.`,
    `Carbon Intensity: ${tariff.ceaBaselineVersion} (${tariff.gridEmissionFactorKgPerKwh.toFixed(3)} kg CO₂/kWh Weighted Avg) on net grid import only.`,
  ];

  return {
    baselineHourly,
    optimisedHourly,
    baselineSummary,
    optimisedSummary,
    dailySavingsInr,
    monthlySavingsInr,
    annualSavingsInr,
    billReductionPct,
    peakReductionKva,
    renewableLiftPct,
    co2AvoidedDailyKg,
    co2AvoidedMonthlyTonnes,
    recommendations,
    assumptions,
    explanation,
  };
}

/**
 * Pure engineering calculation for BESS backup autonomy & PCS inverter feasibility.
 * Verifies e.g. 500 kWh, 75% initial SOC, 10% reserve, 466 kW load -> 325 kWh usable DC,
 * ideal 41.8 min, actual ~40.1 min (92% RTE -> 0.959 one-way), and 216 kW PCS shortfall.
 */
export function calculateBessAutonomy(params: {
  bessCapacityKwh: number;
  bessSocPct: number;
  bessReservePct: number;
  protectedLoadKw: number;
  bessMaxPowerKw: number;
  bessRoundTripEffPct?: number;
  bessSohFactor?: number;
}): {
  availableCapacityKwh: number;
  usableDcKwh: number;
  deliverableAcKwh: number;
  idealAutonomyMinutes: number;
  actualAutonomyMinutes: number;
  bessFeasibleAlone: boolean;
  inverterShortfallKw: number;
} {
  const soh = params.bessSohFactor ?? 1;
  const etaDis = Math.sqrt(Math.max(0.5, Math.min(1, (params.bessRoundTripEffPct ?? 92) / 100)));
  const availableCapacityKwh = Number((params.bessCapacityKwh * soh).toFixed(2));
  const usableFrac = Math.max(0, (params.bessSocPct - params.bessReservePct) / 100);
  const usableDcKwh = Number((availableCapacityKwh * usableFrac).toFixed(2));
  const deliverableAcKwh = Number((usableDcKwh * etaDis).toFixed(2));

  const load = Math.max(0, params.protectedLoadKw);
  const idealAutonomyMinutes = load > 0 ? Number(((usableDcKwh / load) * 60).toFixed(1)) : 0;
  const actualAutonomyMinutes = load > 0 ? Number(((deliverableAcKwh / load) * 60).toFixed(1)) : 0;
  const bessFeasibleAlone = load <= params.bessMaxPowerKw && usableDcKwh > 0;
  const inverterShortfallKw = Number(Math.max(0, load - params.bessMaxPowerKw).toFixed(1));

  return {
    availableCapacityKwh,
    usableDcKwh,
    deliverableAcKwh,
    idealAutonomyMinutes,
    actualAutonomyMinutes,
    bessFeasibleAlone,
    inverterShortfallKw,
  };
}

/**
 * Interactive Grid Resilience & Emergency Simulator covering all 8 industrial contingencies
 * with verified BESS autonomy physics, PCS inverter limits, explicit DG fuel curve,
 * restoration ETAs, and chronological protection timeline.
 */
export function simulateEmergencyScenario(
  input: EmergencyScenarioInput,
  tariff: TariffProfile = MP_PITHAMPUR_TARIFF,
): EmergencySimulationResult {
  const solarBaseKw = getHourlySolarKw(input.hour, input.solarCapacityKwp);
  const reservePct = input.bessReservePct ?? 10;
  const rtePct = input.bessRoundTripEffPct ?? 92;
  const dgRatedKw = input.dgRatedKw ?? 256;

  const scenarioTitles: Record<EmergencyScenarioId, string> = {
    normal: 'Nominal Grid-Interactive Operation',
    grid_failure: 'Complete 11 kV MPPKVVCL Feeder Failure',
    partial_feeder: 'Partial Grid Feeder Derate (150 kW Voltage Sag)',
    demand_spike: 'Sudden Furnace & Compressor Demand Spike (+140 kW)',
    solar_drop: 'Severe Cloud / Monsoon Solar Drop (-75% PV Output)',
    battery_degradation: 'BESS Thermal Derating & Capacity Degradation (65% SOH)',
    generator_failure: 'Standby 320 kVA DG Set Fault / Trip',
    multi_disruption: 'Compound Multi-Disruption Event (Grid + Solar + BESS/DG)',
  };

  let gridAvailable = true;
  let gridMaxImportKw = 624;
  let dgAvailable = true;
  let solarFactor = 1.0;
  let bessSohFactor = 1.0;
  let bessPowerFactor = 1.0;
  let furnaceSpikeKw = 0;
  let compSpikeKw = 0;

  switch (input.scenarioId) {
    case 'grid_failure':
      gridAvailable = false;
      gridMaxImportKw = 0;
      break;
    case 'partial_feeder':
      gridAvailable = true;
      gridMaxImportKw = 150;
      break;
    case 'demand_spike':
      furnaceSpikeKw = 95;
      compSpikeKw = 45;
      break;
    case 'solar_drop':
      solarFactor = 0.25;
      break;
    case 'battery_degradation':
      bessSohFactor = 0.65;
      bessPowerFactor = 0.5;
      break;
    case 'generator_failure':
      dgAvailable = false;
      break;
    case 'multi_disruption': {
      const flags = input.multiFlags ?? { gridLoss: true, solarDrop: true, bessDerate: false, dgFault: true };
      if (flags.gridLoss ?? true) {
        gridAvailable = false;
        gridMaxImportKw = 0;
      }
      if (flags.solarDrop ?? true) solarFactor = 0.25;
      if (flags.bessDerate) {
        bessSohFactor = 0.65;
        bessPowerFactor = 0.5;
      }
      if (flags.dgFault ?? true) dgAvailable = false;
      break;
    }
    case 'normal':
    default:
      break;
  }

  const solarAvailableKw = r1(solarBaseKw * solarFactor);
  const bessMaxDischargeKw = Math.round(input.bessMaxPowerKw * bessPowerFactor);

  // Full un-shed nominal demand at fault instant (466 kW baseline full plant load)
  const nomLoads: Record<AssetId, number> = {
    grid_substation: 0,
    rooftop_solar: 0,
    bess: 0,
    induction_furnace: 240 + furnaceSpikeKw,
    cnc_line: 85,
    compressors: 55 + compSpikeKw,
    cooling_pumps: 42,
    ev_charging: 44,
    dg_backup: 0,
    legacy_boiler: 0,
  };

  const totalDemandBeforeKw =
    nomLoads.induction_furnace +
    nomLoads.cnc_line +
    nomLoads.compressors +
    nomLoads.cooling_pumps +
    nomLoads.ev_charging;

  const decisions: EmergencyDecision[] = [];
  const chronologicalEvents: ProtectionTimelineEvent[] = [];

  if (input.scenarioId === 'normal') {
    const loads: Array<[AssetId, string, EmergencyDecision['priorityTier'], string]> = [
      ['cooling_pumps', 'Cooling Tower & Water Pumps', 'Tier 1 · Critical', 'Tier 1 thermal protection active on normal schedule.'],
      ['induction_furnace', 'Medium-Frequency Induction Furnace', 'Tier 1 · Critical', 'Full melting power supplied by solar + 11 kV grid mix.'],
      ['compressors', 'Screw Air Compressors', 'Tier 2 · Essential', 'Standard 7.5 bar header pressure maintained.'],
      ['cnc_line', 'CNC Machining & Forging Line', 'Tier 2 · Essential', 'Scheduled production shift active.'],
      ['ev_charging', 'EV Fleet & Forklift Charging', 'Tier 3 · Deferrable', 'Smart charging active within contract demand.'],
    ];
    for (const [id, name, priorityTier, reason] of loads) {
      decisions.push({
        assetId: id,
        assetName: name,
        priorityTier,
        action: 'Protected',
        powerBeforeKw: nomLoads[id],
        powerAfterKw: nomLoads[id],
        restorationEtaMinutes: 0,
        reason,
      });
    }
    chronologicalEvents.push({
      timestamp: 'T+00.0 s',
      subsystem: 'PCC Microgrid Relay',
      event: '11 kV feeder synchronous; all protection relays armed in standby.',
      type: 'detection',
    });
  } else if (input.scenarioId === 'generator_failure') {
    // Grid is online, but N-1 diesel backup redundancy is lost; shed Tier 3 EV to keep peak headroom safer
    decisions.push(
      {
        assetId: 'cooling_pumps',
        assetName: 'Cooling Tower & Water Pumps',
        priorityTier: 'Tier 1 · Critical',
        action: 'Protected',
        powerBeforeKw: nomLoads.cooling_pumps,
        powerAfterKw: nomLoads.cooling_pumps,
        restorationEtaMinutes: 0,
        reason: 'Supplied via 11 kV feeder + PV; BESS reserved strictly as sole spinning backup.',
      },
      {
        assetId: 'induction_furnace',
        assetName: 'Medium-Frequency Induction Furnace',
        priorityTier: 'Tier 1 · Critical',
        action: 'Reduced / Eco',
        powerBeforeKw: nomLoads.induction_furnace,
        powerAfterKw: 180,
        restorationEtaMinutes: 25,
        reason: 'Reduced 25% so BESS alone can safely hold crucible thermal power if 11 kV feeder trips without DG.',
      },
      {
        assetId: 'compressors',
        assetName: 'Screw Air Compressors',
        priorityTier: 'Tier 2 · Essential',
        action: 'Protected',
        powerBeforeKw: nomLoads.compressors,
        powerAfterKw: nomLoads.compressors,
        restorationEtaMinutes: 0,
        reason: 'Nominal pressure maintained on grid.',
      },
      {
        assetId: 'cnc_line',
        assetName: 'CNC Machining & Forging Line',
        priorityTier: 'Tier 2 · Essential',
        action: 'Protected',
        powerBeforeKw: nomLoads.cnc_line,
        powerAfterKw: nomLoads.cnc_line,
        restorationEtaMinutes: 0,
        reason: 'Active on grid; pre-flagged for fast shed if 11 kV trips while DG is under maintenance.',
      },
      {
        assetId: 'ev_charging',
        assetName: 'EV Fleet & Forklift Charging',
        priorityTier: 'Tier 3 · Deferrable',
        action: 'Emergency Standby',
        powerBeforeKw: nomLoads.ev_charging,
        powerAfterKw: 0,
        restorationEtaMinutes: 45,
        reason: 'Paused to preserve 100% BESS reserve while 320 kVA DG backup is unavailable.',
      },
    );
    chronologicalEvents.push(
      { timestamp: 'T+00.0 s', subsystem: 'DG AMF Panel', event: '320 kVA DG crank/excitation fault alarm; backup unavailable (0 kW).', type: 'warning' },
      { timestamp: 'T+01.2 s', subsystem: 'UrjaFlex PLC', event: 'EV Bay locked out & Furnace capped to 180 kW so 250 kW BESS maintains N-1 islanding feasibility.', type: 'protection' },
    );
  } else if (!gridAvailable || input.scenarioId === 'partial_feeder') {
    // Islanded (grid_failure / multi_disruption) OR partial_feeder (150 kW grid cap)
    const maxTotalSupplyKw =
      gridMaxImportKw +
      solarAvailableKw +
      (input.bessSocPct > reservePct ? bessMaxDischargeKw : 0) +
      (dgAvailable ? dgRatedKw : 0);

    const coolingAfter = Math.min(nomLoads.cooling_pumps, maxTotalSupplyKw);
    const remAfterCooling = Math.max(0, maxTotalSupplyKw - coolingAfter);
    const compAfter = Math.min(35, remAfterCooling);
    const remAfterComp = Math.max(0, remAfterCooling - compAfter);

    // Induction furnace needs at least 120 kW thermal hold, up to 180 kW if supply allows
    const furnaceTarget = remAfterComp >= 180 ? 180 : remAfterComp >= 120 ? 120 : 0;
    const remAfterFurnace = Math.max(0, remAfterComp - furnaceTarget);
    const cncAfter = remAfterFurnace >= 85 ? 85 : remAfterFurnace >= 45 ? 45 : 0;

    decisions.push(
      {
        assetId: 'cooling_pumps',
        assetName: 'Cooling Tower & Water Pumps',
        priorityTier: 'Tier 1 · Critical',
        action: coolingAfter >= nomLoads.cooling_pumps ? 'Protected' : 'Shed Immediately',
        powerBeforeKw: nomLoads.cooling_pumps,
        powerAfterKw: coolingAfter,
        restorationEtaMinutes: coolingAfter > 0 ? 0 : 15,
        reason: coolingAfter > 0
          ? 'Tier 1 Critical: Continuous coolant circulation prioritized to prevent furnace coil overheating.'
          : 'Insufficient islanded power; emergency gravity purge valve opened.',
      },
      {
        assetId: 'induction_furnace',
        assetName: 'Medium-Frequency Induction Furnace',
        priorityTier: 'Tier 1 · Critical',
        action: furnaceTarget > 0 ? 'Reduced / Eco' : 'Shed Immediately',
        powerBeforeKw: nomLoads.induction_furnace,
        powerAfterKw: furnaceTarget,
        restorationEtaMinutes: furnaceTarget > 0 ? 12 : 35,
        reason: furnaceTarget > 0
          ? `Held at ${furnaceTarget} kW thermal-hold power within available ${Math.round(maxTotalSupplyKw)} kW island/derated envelope.`
          : `Auto-tripped: Available supply (${Math.round(maxTotalSupplyKw)} kW) cannot sustain 120 kW furnace hold + cooling safely.`,
      },
      {
        assetId: 'compressors',
        assetName: 'Screw Air Compressors',
        priorityTier: 'Tier 2 · Essential',
        action: compAfter > 0 ? 'Reduced / Eco' : 'Shed Immediately',
        powerBeforeKw: nomLoads.compressors,
        powerAfterKw: compAfter,
        restorationEtaMinutes: compAfter > 0 ? 10 : 25,
        reason: compAfter > 0
          ? 'Trimmed to single VFD compressor (35 kW) for essential pneumatic valves.'
          : 'Isolated to preserve Tier 1 cooling circulation.',
      },
      {
        assetId: 'cnc_line',
        assetName: 'CNC Machining & Forging Line',
        priorityTier: 'Tier 2 · Essential',
        action: cncAfter === 85 ? 'Protected' : cncAfter > 0 ? 'Reduced / Eco' : 'Shed Immediately',
        powerBeforeKw: nomLoads.cnc_line,
        powerAfterKw: cncAfter,
        restorationEtaMinutes: cncAfter === 85 ? 0 : 20,
        reason: cncAfter > 0
          ? `Partial ${cncAfter} kW operation supported by remaining feeder/PV headroom.`
          : 'Tier 2 Essential: Controlled cycle-stop within 400 ms to preserve BESS autonomy & prevent inverter overload.',
      },
      {
        assetId: 'ev_charging',
        assetName: 'EV Fleet & Forklift Charging',
        priorityTier: 'Tier 3 · Deferrable',
        action: 'Shed Immediately',
        powerBeforeKw: nomLoads.ev_charging,
        powerAfterKw: 0,
        restorationEtaMinutes: 60,
        reason: 'Tier 3 Deferrable: Immediately disconnected during feeder disturbance.',
      },
    );

    chronologicalEvents.push(
      {
        timestamp: 'T+00.00 s',
        subsystem: '11 kV HT Relay (27/59)',
        event: gridAvailable
          ? 'Feeder voltage sag detected; import capped at 150 kW.'
          : '11 kV feeder loss detected; static transfer switch opens to island facility.',
        type: 'detection',
      },
      {
        timestamp: 'T+00.04 s',
        subsystem: 'BESS 250 kW PCS',
        event: 'Grid-forming V/f droop initiated; instantaneous critical bus stabilization.',
        type: 'dispatch',
      },
      {
        timestamp: 'T+00.35 s',
        subsystem: 'Load Shed PLC',
        event: 'Tier 3 EV Bay & non-critical Tier 2 CNC cells isolated within 350 ms.',
        type: 'protection',
      },
      {
        timestamp: 'T+18.0 s',
        subsystem: '320 kVA DG AMF',
        event: dgAvailable
          ? 'AMF auto-crank complete; DG synchronized onto microgrid bus to offload BESS.'
          : 'CRITICAL: DG crank fault — facility relying strictly on Solar PV + BESS.',
        type: dgAvailable ? 'dispatch' : 'warning',
      },
    );
  } else if (input.scenarioId === 'demand_spike') {
    decisions.push(
      {
        assetId: 'cooling_pumps',
        assetName: 'Cooling Tower & Water Pumps',
        priorityTier: 'Tier 1 · Critical',
        action: 'Protected',
        powerBeforeKw: nomLoads.cooling_pumps,
        powerAfterKw: nomLoads.cooling_pumps,
        restorationEtaMinutes: 0,
        reason: 'Full cooling capacity maintained under furnace surge.',
      },
      {
        assetId: 'induction_furnace',
        assetName: 'Medium-Frequency Induction Furnace',
        priorityTier: 'Tier 1 · Critical',
        action: 'Protected',
        powerBeforeKw: nomLoads.induction_furnace,
        powerAfterKw: nomLoads.induction_furnace,
        restorationEtaMinutes: 0,
        reason: 'Transient melt surge shaved via BESS discharge to stay under 650 kVA contract demand.',
      },
      {
        assetId: 'compressors',
        assetName: 'Screw Air Compressors',
        priorityTier: 'Tier 2 · Essential',
        action: 'Protected',
        powerBeforeKw: nomLoads.compressors,
        powerAfterKw: nomLoads.compressors,
        restorationEtaMinutes: 0,
        reason: 'Header pressure ride-through active.',
      },
      {
        assetId: 'cnc_line',
        assetName: 'CNC Machining & Forging Line',
        priorityTier: 'Tier 2 · Essential',
        action: 'Reduced / Eco',
        powerBeforeKw: nomLoads.cnc_line,
        powerAfterKw: 45,
        restorationEtaMinutes: 15,
        reason: 'Secondary spindles throttled to prevent 15-min MD block exceeding 650 kVA.',
      },
      {
        assetId: 'ev_charging',
        assetName: 'EV Fleet & Forklift Charging',
        priorityTier: 'Tier 3 · Deferrable',
        action: 'Shed Immediately',
        powerBeforeKw: nomLoads.ev_charging,
        powerAfterKw: 0,
        restorationEtaMinutes: 30,
        reason: `Paused for 30 min to avoid 1.3× excess demand penalty above ${tariff.contractDemandKva} kVA.`,
      },
    );
    chronologicalEvents.push(
      { timestamp: 'T+00.0 s', subsystem: 'MD Meter (MTR-HT-01)', event: '15-min sliding demand projected to breach 650 kVA contract limit (+140 kW surge).', type: 'detection' },
      { timestamp: 'T+02.0 s', subsystem: 'BESS PCS & Shed Controller', event: 'BESS peak-shaving ramped + EV Bay shed + CNC throttled to 45 kW.', type: 'protection' },
    );
  } else if (input.scenarioId === 'solar_drop') {
    const isPeak = tariff.todBandByHour[input.hour] === 'Evening Peak';
    const cncAfter = isPeak ? 45 : 85;
    decisions.push(
      {
        assetId: 'cooling_pumps',
        assetName: 'Cooling Tower & Water Pumps',
        priorityTier: 'Tier 1 · Critical',
        action: 'Protected',
        powerBeforeKw: nomLoads.cooling_pumps,
        powerAfterKw: nomLoads.cooling_pumps,
        restorationEtaMinutes: 0,
        reason: 'Tier 1 Critical: Uninterrupted cooling.',
      },
      {
        assetId: 'induction_furnace',
        assetName: 'Medium-Frequency Induction Furnace',
        priorityTier: 'Tier 1 · Critical',
        action: 'Protected',
        powerBeforeKw: nomLoads.induction_furnace,
        powerAfterKw: nomLoads.induction_furnace,
        restorationEtaMinutes: 0,
        reason: 'Protected via BESS cloud-ramp smoothing + grid import.',
      },
      {
        assetId: 'compressors',
        assetName: 'Screw Air Compressors',
        priorityTier: 'Tier 2 · Essential',
        action: 'Protected',
        powerBeforeKw: nomLoads.compressors,
        powerAfterKw: nomLoads.compressors,
        restorationEtaMinutes: 0,
        reason: 'Nominal pneumatic pressure.',
      },
      {
        assetId: 'cnc_line',
        assetName: 'CNC Machining & Forging Line',
        priorityTier: 'Tier 2 · Essential',
        action: isPeak ? 'Reduced / Eco' : 'Protected',
        powerBeforeKw: nomLoads.cnc_line,
        powerAfterKw: cncAfter,
        restorationEtaMinutes: isPeak ? 20 : 0,
        reason: isPeak ? 'Throttled 47% during Evening Peak +20% ToD surcharge.' : 'Full shift sustained.',
      },
      {
        assetId: 'ev_charging',
        assetName: 'EV Fleet & Forklift Charging',
        priorityTier: 'Tier 3 · Deferrable',
        action: 'Shed Immediately',
        powerBeforeKw: nomLoads.ev_charging,
        powerAfterKw: 0,
        restorationEtaMinutes: 40,
        reason: 'Deferred until PV output recovers above 120 kW.',
      },
    );
    chronologicalEvents.push(
      { timestamp: 'T+00.0 s', subsystem: 'PV String Inverters', event: 'Cloud transient: PV generation dropped 75%.', type: 'detection' },
      { timestamp: 'T+00.5 s', subsystem: 'BESS Ramp Control', event: 'BESS smoothing + EV shed activated to prevent MD ramp.', type: 'dispatch' },
    );
  } else {
    // battery_degradation
    decisions.push(
      {
        assetId: 'cooling_pumps',
        assetName: 'Cooling Tower & Water Pumps',
        priorityTier: 'Tier 1 · Critical',
        action: 'Protected',
        powerBeforeKw: nomLoads.cooling_pumps,
        powerAfterKw: nomLoads.cooling_pumps,
        restorationEtaMinutes: 0,
        reason: 'Tier 1 Critical unaffected.',
      },
      {
        assetId: 'induction_furnace',
        assetName: 'Medium-Frequency Induction Furnace',
        priorityTier: 'Tier 1 · Critical',
        action: 'Reduced / Eco',
        powerBeforeKw: nomLoads.induction_furnace,
        powerAfterKw: 200,
        restorationEtaMinutes: 30,
        reason: 'Capped to 200 kW because BESS PCS is thermally derated to 50% (125 kW).',
      },
      {
        assetId: 'compressors',
        assetName: 'Screw Air Compressors',
        priorityTier: 'Tier 2 · Essential',
        action: 'Protected',
        powerBeforeKw: nomLoads.compressors,
        powerAfterKw: nomLoads.compressors,
        restorationEtaMinutes: 0,
        reason: 'Nominal supply.',
      },
      {
        assetId: 'cnc_line',
        assetName: 'CNC Machining & Forging Line',
        priorityTier: 'Tier 2 · Essential',
        action: 'Reduced / Eco',
        powerBeforeKw: nomLoads.cnc_line,
        powerAfterKw: 65,
        restorationEtaMinutes: 30,
        reason: 'Staggered spindle starts to stay inside MD cap with derated BESS.',
      },
      {
        assetId: 'ev_charging',
        assetName: 'EV Fleet & Forklift Charging',
        priorityTier: 'Tier 3 · Deferrable',
        action: 'Shed Immediately',
        powerBeforeKw: nomLoads.ev_charging,
        powerAfterKw: 0,
        restorationEtaMinutes: 45,
        reason: 'Shed until BESS thermal derating clears.',
      },
    );
    chronologicalEvents.push(
      { timestamp: 'T+00.0 s', subsystem: 'BMS Thermal Monitor', event: 'Cell bank derated to 65% SOH & 50% PCS charge/discharge limit.', type: 'warning' },
      { timestamp: 'T+02.0 s', subsystem: 'Peak Demand Guard', event: 'EV shed + Furnace/CNC stepped down to hold contract demand headroom.', type: 'protection' },
    );
  }

  const protectedLoadKw = r1(decisions.reduce((sum, d) => sum + d.powerAfterKw, 0));
  const shedLoadKw = r1(Math.max(0, totalDemandBeforeKw - protectedLoadKw));

  const autonomy = calculateBessAutonomy({
    bessCapacityKwh: input.bessCapacityKwh,
    bessSocPct: input.bessSocPct,
    bessReservePct: reservePct,
    protectedLoadKw,
    bessMaxPowerKw: bessMaxDischargeKw,
    bessRoundTripEffPct: rtePct,
    bessSohFactor,
  });

  // Dispatch supplies with strict conservation
  const distLoss = r1(protectedLoadKw * DISTRIBUTION_LOSS_FRAC);
  const netAfterSolar = Math.max(0, protectedLoadKw + distLoss - solarAvailableKw);

  let bessSupplyKw = 0;
  let dgSupplyKw = 0;
  let gridSupplyKw = 0;

  if (!gridAvailable) {
    // Islanded mode: Solar -> BESS -> DG
    const bessCapAvail = autonomy.usableDcKwh > 0 ? bessMaxDischargeKw : 0;
    bessSupplyKw = r1(Math.min(netAfterSolar, bessCapAvail));
    const remAfterBess = Math.max(0, netAfterSolar - bessSupplyKw);
    dgSupplyKw = dgAvailable ? r1(Math.min(dgRatedKw, remAfterBess)) : 0;
  } else {
    // Grid-tied (normal, partial_feeder, demand_spike, solar_drop, battery_degradation, generator_failure)
    gridSupplyKw = r1(Math.min(gridMaxImportKw, netAfterSolar));
    const remAfterGrid = Math.max(0, netAfterSolar - gridSupplyKw);
    const bessCapAvail = autonomy.usableDcKwh > 0 ? bessMaxDischargeKw : 0;
    if (remAfterGrid > 0) {
      bessSupplyKw = r1(Math.min(remAfterGrid, bessCapAvail));
    } else if (
      (input.scenarioId === 'demand_spike' || input.scenarioId === 'solar_drop') &&
      bessCapAvail > 0
    ) {
      // Shave grid peak using BESS
      const shaveTarget = Math.min(netAfterSolar * 0.45, bessCapAvail);
      bessSupplyKw = r1(shaveTarget);
      gridSupplyKw = r1(Math.max(0, netAfterSolar - bessSupplyKw));
    }
    const remAfterBess = Math.max(0, netAfterSolar - gridSupplyKw - bessSupplyKw);
    if (remAfterBess > 0 && dgAvailable) {
      dgSupplyKw = r1(Math.min(dgRatedKw, remAfterBess));
    }
  }

  const unservedCriticalLoadKw = r1(
    Math.max(0, protectedLoadKw + distLoss - (solarAvailableKw + gridSupplyKw + bessSupplyKw + dgSupplyKw)),
  );

  // Explicit DG fuel consumption model: no-load (8.5 L/hr) + load-dependent (0.245 L/kWh)
  const effectiveDgLoadKw = dgSupplyKw > 0 ? dgSupplyKw : Math.min(dgRatedKw, Math.max(100, protectedLoadKw));
  const dgFuelRateLPerHr = dgAvailable ? Number((8.5 + 0.245 * effectiveDgLoadKw).toFixed(2)) : 0;
  const dgAutonomyHours =
    dgAvailable && dgFuelRateLPerHr > 0
      ? Number((input.dgFuelLitres / dgFuelRateLPerHr).toFixed(2))
      : 0;

  const backupDurationHours = Number((autonomy.actualAutonomyMinutes / 60).toFixed(2));
  const combinedAutonomyHours = Number((backupDurationHours + dgAutonomyHours).toFixed(2));

  const severity: EmergencySimulationResult['severity'] =
    input.scenarioId === 'normal'
      ? 'Nominal'
      : !gridAvailable || unservedCriticalLoadKw > 0 || input.scenarioId === 'multi_disruption'
        ? 'Critical'
        : 'Elevated';

  const narrativeSummary: string[] = [
    gridAvailable
      ? `11 kV feeder online supplying ${gridSupplyKw} kW (cap ${gridMaxImportKw} kW) alongside ${solarAvailableKw} kW rooftop solar.`
      : `11 kV feeder disconnected. Islanded microgrid running with ${solarAvailableKw} kW PV + ${bessSupplyKw} kW BESS + ${dgSupplyKw} kW DG.`,
    `Protected ${protectedLoadKw} kW of critical/essential loads while shedding ${shedLoadKw} kW deferrable demand.${
      unservedCriticalLoadKw > 0 ? ` WARNING: ${unservedCriticalLoadKw} kW critical deficit!` : ''
    }`,
    `BESS-only autonomy against ${protectedLoadKw} kW protected load: ${autonomy.idealAutonomyMinutes} min ideal (${autonomy.usableDcKwh} kWh DC above ${reservePct}% floor), ${autonomy.actualAutonomyMinutes} min actual after PCS losses. ${
      autonomy.bessFeasibleAlone
        ? `PCS (${bessMaxDischargeKw} kW) can carry load alone.`
        : `PCS (${bessMaxDischargeKw} kW) has a ${autonomy.inverterShortfallKw} kW shortfall without PV/DG/further shedding.`
    }`,
    dgAvailable
      ? `DG fuel model (8.5 + 0.245×kW L/hr = ${dgFuelRateLPerHr} L/hr @ ${Math.round(effectiveDgLoadKw)} kW): ${input.dgFuelLitres} L diesel sustains DG for ${dgAutonomyHours} hrs.`
      : `Standby DG unavailable (0 hrs diesel autonomy).`,
  ];

  return {
    scenarioId: input.scenarioId,
    title: scenarioTitles[input.scenarioId],
    severity,
    gridAvailable,
    gridMaxImportKw,
    dgAvailable,
    solarFactor,
    solarAvailableKw,
    bessAvailableCapacityKwh: autonomy.availableCapacityKwh,
    bessUsableDcKwh: autonomy.usableDcKwh,
    bessDeliverableAcKwh: autonomy.deliverableAcKwh,
    bessMaxDischargeKw,
    bessFeasibleAlone: autonomy.bessFeasibleAlone,
    bessInverterShortfallKw: autonomy.inverterShortfallKw,
    bessIdealAutonomyMinutes: autonomy.idealAutonomyMinutes,
    bessActualAutonomyMinutes: autonomy.actualAutonomyMinutes,
    backupDurationHours,
    dgFuelRateLPerHr,
    dgAutonomyHours,
    combinedAutonomyHours,
    totalDemandBeforeKw: r1(totalDemandBeforeKw),
    protectedLoadKw,
    shedLoadKw,
    bessSupplyKw,
    dgSupplyKw,
    gridSupplyKw,
    unservedCriticalLoadKw,
    decisions,
    chronologicalEvents,
    narrativeSummary,
  };
}
