import type { TariffProfile, TodBandName, VoltageLevelKv } from './types';

export interface MonthlyBillBreakdown {
  gridImportKwh: number;
  solarExportKwh: number;
  peakDemandKva: number;
  billedDemandKva: number;
  excessDemandKva: number;
  loadFactorPct: number;
  applicableEnergySlabInr: number;
  energyChargeBeforeTodInr: number;
  todAdjustmentInr: number;
  energyChargeMonthlyInr: number;
  fppasChargeMonthlyInr: number;
  demandChargeMonthlyInr: number;
  excessDemandPenaltyMonthlyInr: number;
  pfAdjustmentMonthlyInr: number;
  solarExportCreditMonthlyInr: number;
  projectedMonthlyBillInr: number;
}

export const CEA_V21_WEIGHTED_AVG_KG_PER_KWH = 0.71;
export const CEA_V21_COMBINED_MARGIN_KG_PER_KWH = 0.736;
export const CEA_V21_VERSION = 'CEA CO₂ Baseline Database Version 21.0 (Data up to FY 2024–25)';
export const CEA_V21_SOURCE = 'Central Electricity Authority (CEA), Ministry of Power, Govt. of India';

export const MPERC_ORDER_SOURCE =
  'Madhya Pradesh Electricity Regulatory Commission (MPERC) Retail Supply Tariff Order FY 2026–27';
export const MPERC_ORDER_VERSION = 'MPERC Order dated 26 March 2026 · Schedule HV-3.1 (Industrial)';
export const MPERC_VALIDITY_PERIOD = '01 April 2026 – 31 March 2027 (FY 2026–27)';

export const MP_HV31_SLABS: Record<
  VoltageLevelKv,
  {
    categoryCode: string;
    demandChargePerKvaInr: number;
    energyRateUpTo50LfInr: number;
    energyRateAbove50LfInr: number;
  }
> = {
  11: {
    categoryCode: 'HV-3.1 Industrial (11 kV)',
    demandChargePerKvaInr: 409,
    energyRateUpTo50LfInr: 7.79,
    energyRateAbove50LfInr: 6.79,
  },
  33: {
    categoryCode: 'HV-3.1 Industrial (33 kV)',
    demandChargePerKvaInr: 641,
    energyRateUpTo50LfInr: 7.75,
    energyRateAbove50LfInr: 6.7,
  },
  132: {
    categoryCode: 'HV-3.1 Industrial (132 kV)',
    demandChargePerKvaInr: 729,
    energyRateUpTo50LfInr: 7.34,
    energyRateAbove50LfInr: 6.35,
  },
  220: {
    categoryCode: 'HV-3.1 Industrial (220/400 kV)',
    demandChargePerKvaInr: 729,
    energyRateUpTo50LfInr: 6.89,
    energyRateAbove50LfInr: 5.89,
  },
};

export function buildMpTodArrays(): {
  multipliers: number[];
  bands: TodBandName[];
} {
  const multipliers: number[] = [];
  const bands: TodBandName[] = [];

  for (let h = 0; h < 24; h++) {
    if (h >= 9 && h < 17) {
      // MPERC Solar Hours ToD Rebate (-20% on normal energy charge ONLY, not fixed demand)
      multipliers.push(0.8);
      bands.push('Solar Rebate');
    } else if (h >= 17 && h < 22) {
      // MPERC Evening Peak Surcharge (+20% on normal energy charge ONLY)
      multipliers.push(1.2);
      bands.push('Evening Peak');
    } else if (h >= 22 || h < 6) {
      // MPERC Off-Peak Night Rebate (-15% on normal energy charge ONLY)
      multipliers.push(0.85);
      bands.push('Off-Peak Night');
    } else {
      // Morning Normal (06:00 - 09:00)
      multipliers.push(1.0);
      bands.push('Morning Normal');
    }
  }
  return { multipliers, bands };
}

const mpTod = buildMpTodArrays();

export function createMpTariffForVoltage(voltageLevelKv: VoltageLevelKv = 11): TariffProfile {
  const slab = MP_HV31_SLABS[voltageLevelKv];
  return {
    id: `mp-pithampur-hv31-${voltageLevelKv}kv`,
    state: 'Madhya Pradesh',
    discom: 'MPPKVVCL (Indore West)',
    clusterName: 'Indore–Pithampur Industrial Cluster (Sector III)',
    categoryCode: slab.categoryCode,
    voltageLevelKv,
    fiscalYear: 'FY 2026–27',
    validityPeriod: MPERC_VALIDITY_PERIOD,
    officialSource: MPERC_ORDER_SOURCE,
    tariffVersion: MPERC_ORDER_VERSION,
    verificationStatus: 'Verified Official Order',
    isOperationalPilot: true,
    energyRateUpTo50LfInr: slab.energyRateUpTo50LfInr,
    energyRateAbove50LfInr: slab.energyRateAbove50LfInr,
    baseEnergyRateInr: slab.energyRateUpTo50LfInr,
    fppasInrPerKwh: 0.18,
    demandChargePerKvaInr: slab.demandChargePerKvaInr,
    contractDemandKva: 650,
    billingDemandMinPct: 0.75,
    excessDemandMultiplier: 1.3,
    powerFactor: 0.96,
    pfIncentiveThreshold: 0.95,
    pfPenaltyThreshold: 0.9,
    solarExportCreditInr: 3.1,
    dgFuelPriceInrPerLitre: 94.5,
    dgDieselRateInrPerKwh: 26.5,
    gridEmissionFactorKgPerKwh: CEA_V21_WEIGHTED_AVG_KG_PER_KWH,
    ceaCombinedMarginKgPerKwh: CEA_V21_COMBINED_MARGIN_KG_PER_KWH,
    ceaBaselineVersion: CEA_V21_VERSION,
    ceaBaselineSource: CEA_V21_SOURCE,
    dgEmissionFactorKgPerKwh: 0.84,
    todMultiplierByHour: [...mpTod.multipliers],
    todBandByHour: [...mpTod.bands],
  };
}

export const MP_PITHAMPUR_TARIFF: TariffProfile = createMpTariffForVoltage(11);

export const FUTURE_CLUSTER_TARIFFS: TariffProfile[] = [
  MP_PITHAMPUR_TARIFF,
  {
    id: 'mh-chakan-ht1',
    state: 'Maharashtra',
    discom: 'MSEDCL',
    clusterName: 'Pune–Chakan Auto & Forging Cluster',
    categoryCode: 'HT-I Industrial Continuous (22/33 kV Blueprint)',
    voltageLevelKv: 33,
    fiscalYear: 'Planning Blueprint (Unverified)',
    validityPeriod: 'Pending official MERC FY 2026–27 order verification',
    officialSource: 'Unverified Planning Blueprint (Placeholder Multi-State Model)',
    tariffVersion: 'Blueprint v0.1 — Not Verified Against Official MERC Order',
    verificationStatus: 'Unverified Planning Blueprint',
    isOperationalPilot: false,
    energyRateUpTo50LfInr: 8.15,
    energyRateAbove50LfInr: 7.45,
    baseEnergyRateInr: 8.15,
    fppasInrPerKwh: 0.25,
    demandChargePerKvaInr: 510,
    contractDemandKva: 650,
    billingDemandMinPct: 0.75,
    excessDemandMultiplier: 1.35,
    powerFactor: 0.97,
    pfIncentiveThreshold: 0.95,
    pfPenaltyThreshold: 0.9,
    solarExportCreditInr: 3.45,
    dgFuelPriceInrPerLitre: 96.0,
    dgDieselRateInrPerKwh: 27.0,
    gridEmissionFactorKgPerKwh: CEA_V21_WEIGHTED_AVG_KG_PER_KWH,
    ceaCombinedMarginKgPerKwh: CEA_V21_COMBINED_MARGIN_KG_PER_KWH,
    ceaBaselineVersion: CEA_V21_VERSION,
    ceaBaselineSource: CEA_V21_SOURCE,
    dgEmissionFactorKgPerKwh: 0.84,
    todMultiplierByHour: Array.from({ length: 24 }, (_, h) =>
      h >= 9 && h < 17 ? 0.85 : h >= 18 && h < 22 ? 1.25 : h >= 22 || h < 6 ? 0.82 : 1.0,
    ),
    todBandByHour: Array.from({ length: 24 }, (_, h) =>
      h >= 9 && h < 17
        ? 'Solar Rebate'
        : h >= 18 && h < 22
          ? 'Evening Peak'
          : h >= 22 || h < 6
            ? 'Off-Peak Night'
            : 'Morning Normal',
    ),
  },
  {
    id: 'gj-sanand-htp1',
    state: 'Gujarat',
    discom: 'UGVCL',
    clusterName: 'Sanand–Becharaji EV & Auto Ancillary Zone',
    categoryCode: 'HTP-I Industrial (11/33 kV Blueprint)',
    voltageLevelKv: 11,
    fiscalYear: 'Planning Blueprint (Unverified)',
    validityPeriod: 'Pending official GERC FY 2026–27 order verification',
    officialSource: 'Unverified Planning Blueprint (Placeholder Multi-State Model)',
    tariffVersion: 'Blueprint v0.1 — Not Verified Against Official GERC Order',
    verificationStatus: 'Unverified Planning Blueprint',
    isOperationalPilot: false,
    energyRateUpTo50LfInr: 6.35,
    energyRateAbove50LfInr: 5.95,
    baseEnergyRateInr: 6.35,
    fppasInrPerKwh: 0.22,
    demandChargePerKvaInr: 360,
    contractDemandKva: 650,
    billingDemandMinPct: 0.85,
    excessDemandMultiplier: 1.3,
    powerFactor: 0.97,
    pfIncentiveThreshold: 0.95,
    pfPenaltyThreshold: 0.9,
    solarExportCreditInr: 2.95,
    dgFuelPriceInrPerLitre: 93.0,
    dgDieselRateInrPerKwh: 26.0,
    gridEmissionFactorKgPerKwh: CEA_V21_WEIGHTED_AVG_KG_PER_KWH,
    ceaCombinedMarginKgPerKwh: CEA_V21_COMBINED_MARGIN_KG_PER_KWH,
    ceaBaselineVersion: CEA_V21_VERSION,
    ceaBaselineSource: CEA_V21_SOURCE,
    dgEmissionFactorKgPerKwh: 0.84,
    todMultiplierByHour: Array.from({ length: 24 }, (_, h) =>
      h >= 10 && h < 16 ? 0.82 : h >= 18 && h < 22 ? 1.18 : h >= 22 || h < 6 ? 0.85 : 1.0,
    ),
    todBandByHour: Array.from({ length: 24 }, (_, h) =>
      h >= 10 && h < 16
        ? 'Solar Rebate'
        : h >= 18 && h < 22
          ? 'Evening Peak'
          : h >= 22 || h < 6
            ? 'Off-Peak Night'
            : 'Morning Normal',
    ),
  },
  {
    id: 'tn-hosur-ht1a',
    state: 'Tamil Nadu',
    discom: 'TANGEDCO',
    clusterName: 'Hosur–Sriperumbudur Precision Manufacturing Corridor',
    categoryCode: 'HT Tariff I-A (11/33 kV Blueprint)',
    voltageLevelKv: 11,
    fiscalYear: 'Planning Blueprint (Unverified)',
    validityPeriod: 'Pending official TNERC FY 2026–27 order verification',
    officialSource: 'Unverified Planning Blueprint (Placeholder Multi-State Model)',
    tariffVersion: 'Blueprint v0.1 — Not Verified Against Official TNERC Order',
    verificationStatus: 'Unverified Planning Blueprint',
    isOperationalPilot: false,
    energyRateUpTo50LfInr: 7.5,
    energyRateAbove50LfInr: 6.95,
    baseEnergyRateInr: 7.5,
    fppasInrPerKwh: 0.15,
    demandChargePerKvaInr: 562,
    contractDemandKva: 650,
    billingDemandMinPct: 0.9,
    excessDemandMultiplier: 1.35,
    powerFactor: 0.96,
    pfIncentiveThreshold: 0.95,
    pfPenaltyThreshold: 0.9,
    solarExportCreditInr: 3.25,
    dgFuelPriceInrPerLitre: 95.0,
    dgDieselRateInrPerKwh: 26.8,
    gridEmissionFactorKgPerKwh: CEA_V21_WEIGHTED_AVG_KG_PER_KWH,
    ceaCombinedMarginKgPerKwh: CEA_V21_COMBINED_MARGIN_KG_PER_KWH,
    ceaBaselineVersion: CEA_V21_VERSION,
    ceaBaselineSource: CEA_V21_SOURCE,
    dgEmissionFactorKgPerKwh: 0.84,
    todMultiplierByHour: Array.from({ length: 24 }, (_, h) =>
      h >= 9 && h < 17 ? 0.88 : h >= 18 && h < 22 ? 1.25 : h >= 22 || h < 5 ? 0.9 : 1.0,
    ),
    todBandByHour: Array.from({ length: 24 }, (_, h) =>
      h >= 9 && h < 17
        ? 'Solar Rebate'
        : h >= 18 && h < 22
          ? 'Evening Peak'
          : h >= 22 || h < 5
            ? 'Off-Peak Night'
            : 'Morning Normal',
    ),
  },
  {
    id: 'wb-haldia-ht',
    state: 'West Bengal',
    discom: 'WBSEDCL',
    clusterName: 'Howrah–Haldia Foundry & Heavy Engineering Cluster',
    categoryCode: 'HT Industrial Rate I (11/33 kV Blueprint)',
    voltageLevelKv: 11,
    fiscalYear: 'Planning Blueprint (Unverified)',
    validityPeriod: 'Pending official WBERC FY 2026–27 order verification',
    officialSource: 'Unverified Planning Blueprint (Placeholder Multi-State Model)',
    tariffVersion: 'Blueprint v0.1 — Not Verified Against Official WBERC Order',
    verificationStatus: 'Unverified Planning Blueprint',
    isOperationalPilot: false,
    energyRateUpTo50LfInr: 7.42,
    energyRateAbove50LfInr: 6.84,
    baseEnergyRateInr: 7.42,
    fppasInrPerKwh: 0.2,
    demandChargePerKvaInr: 435,
    contractDemandKva: 650,
    billingDemandMinPct: 0.75,
    excessDemandMultiplier: 1.3,
    powerFactor: 0.95,
    pfIncentiveThreshold: 0.95,
    pfPenaltyThreshold: 0.9,
    solarExportCreditInr: 3.0,
    dgFuelPriceInrPerLitre: 94.0,
    dgDieselRateInrPerKwh: 26.2,
    gridEmissionFactorKgPerKwh: CEA_V21_WEIGHTED_AVG_KG_PER_KWH,
    ceaCombinedMarginKgPerKwh: CEA_V21_COMBINED_MARGIN_KG_PER_KWH,
    ceaBaselineVersion: CEA_V21_VERSION,
    ceaBaselineSource: CEA_V21_SOURCE,
    dgEmissionFactorKgPerKwh: 0.84,
    todMultiplierByHour: Array.from({ length: 24 }, (_, h) =>
      h >= 10 && h < 16 ? 0.88 : h >= 17 && h < 23 ? 1.2 : h >= 23 || h < 6 ? 0.82 : 1.0,
    ),
    todBandByHour: Array.from({ length: 24 }, (_, h) =>
      h >= 10 && h < 16
        ? 'Solar Rebate'
        : h >= 17 && h < 23
          ? 'Evening Peak'
          : h >= 23 || h < 6
            ? 'Off-Peak Night'
            : 'Morning Normal',
    ),
  },
];

export function getHourlyEnergyRateInr(
  tariff: TariffProfile,
  hour: number,
  slabRateInr: number = tariff.energyRateUpTo50LfInr,
): number {
  const h = ((hour % 24) + 24) % 24;
  return Number((slabRateInr * tariff.todMultiplierByHour[h]).toFixed(2));
}

/**
 * Returns total hourly grid rate including FPPAS surcharge.
 * Note: ToD multiplier strictly applies ONLY to base energy charge, never to fixed demand or FPPAS.
 */
export function getHourlyEffectiveRateInr(
  tariff: TariffProfile,
  hour: number,
  slabRateInr: number = tariff.energyRateUpTo50LfInr,
): number {
  return Number((getHourlyEnergyRateInr(tariff, hour, slabRateInr) + tariff.fppasInrPerKwh).toFixed(2));
}

export function calculateMonthlyDemandChargeInr(
  tariff: TariffProfile,
  peakDemandKva: number,
): {
  billedDemandKva: number;
  excessDemandKva: number;
  baseDemandChargeInr: number;
  excessDemandPenaltyInr: number;
} {
  const minBillingDemand = tariff.contractDemandKva * tariff.billingDemandMinPct;
  const billedDemandKva = Number(Math.max(peakDemandKva, minBillingDemand).toFixed(1));
  const excessDemandKva = Number(Math.max(0, peakDemandKva - tariff.contractDemandKva).toFixed(1));
  const baseDemandChargeInr = Math.round(billedDemandKva * tariff.demandChargePerKvaInr);
  const excessDemandPenaltyInr = Math.round(
    excessDemandKva * tariff.demandChargePerKvaInr * Math.max(0, tariff.excessDemandMultiplier - 1),
  );
  return {
    billedDemandKva,
    excessDemandKva,
    baseDemandChargeInr,
    excessDemandPenaltyInr,
  };
}

/**
 * Computes full MPERC HV-3.1 monthly electricity bill over 26 industrial production days (624 operational hrs / 720 billing hrs).
 * Enforces Load Factor slab selection (<=50% vs >50%), ToD strictly on energy charges, fixed demand floor, excess demand penalty, FPPAS, and PF adjustment.
 */
export function calculateMonthlyBillBreakdown(
  tariff: TariffProfile,
  hourlyGridImportKw: number[],
  hourlySolarExportKw: number[],
  peakDemandKva: number,
  industrialDaysPerMonth = 26,
): MonthlyBillBreakdown {
  const billingHoursInMonth = 720; // 30-day statutory HT billing month
  const dailyGridKwh = hourlyGridImportKw.reduce((s, v) => s + v, 0);
  const dailyExportKwh = hourlySolarExportKw.reduce((s, v) => s + v, 0);
  const monthlyGridKwh = dailyGridKwh * industrialDaysPerMonth;
  const monthlyExportKwh = dailyExportKwh * industrialDaysPerMonth;

  const {
    billedDemandKva,
    excessDemandKva,
    baseDemandChargeInr,
    excessDemandPenaltyInr,
  } = calculateMonthlyDemandChargeInr(tariff, peakDemandKva);

  const denominatorKvah = Math.max(1, billedDemandKva * tariff.powerFactor * billingHoursInMonth);
  const loadFactorPct = Number(Math.min(100, (monthlyGridKwh / denominatorKvah) * 100).toFixed(1));

  const applicableEnergySlabInr =
    loadFactorPct > 50 ? tariff.energyRateAbove50LfInr : tariff.energyRateUpTo50LfInr;

  let dailyEnergyBaseInr = 0;
  let dailyEnergyTodInr = 0;
  for (let h = 0; h < 24; h++) {
    const kwh = hourlyGridImportKw[h] ?? 0;
    dailyEnergyBaseInr += kwh * applicableEnergySlabInr;
    dailyEnergyTodInr += kwh * getHourlyEnergyRateInr(tariff, h, applicableEnergySlabInr);
  }

  const energyChargeBeforeTodInr = Math.round(dailyEnergyBaseInr * industrialDaysPerMonth);
  const energyChargeMonthlyInr = Math.round(dailyEnergyTodInr * industrialDaysPerMonth);
  const todAdjustmentInr = energyChargeMonthlyInr - energyChargeBeforeTodInr;
  const fppasChargeMonthlyInr = Math.round(monthlyGridKwh * tariff.fppasInrPerKwh);

  // PF incentive/penalty applied on monthly energy charge (MPERC: 0.5% rebate per 0.01 > 0.95; 1% penalty per 0.01 < 0.90)
  let pfAdjustmentMonthlyInr = 0;
  if (tariff.powerFactor > tariff.pfIncentiveThreshold) {
    const stepsAbove = (tariff.powerFactor - tariff.pfIncentiveThreshold) / 0.01;
    pfAdjustmentMonthlyInr = -Math.round(energyChargeMonthlyInr * (stepsAbove * 0.005));
  } else if (tariff.powerFactor < tariff.pfPenaltyThreshold) {
    const stepsBelow = (tariff.pfPenaltyThreshold - tariff.powerFactor) / 0.01;
    pfAdjustmentMonthlyInr = Math.round(energyChargeMonthlyInr * (stepsBelow * 0.01));
  }

  const solarExportCreditMonthlyInr = Math.round(monthlyExportKwh * tariff.solarExportCreditInr);

  const projectedMonthlyBillInr = Math.max(
    0,
    energyChargeMonthlyInr +
      fppasChargeMonthlyInr +
      baseDemandChargeInr +
      excessDemandPenaltyInr +
      pfAdjustmentMonthlyInr -
      solarExportCreditMonthlyInr,
  );

  return {
    gridImportKwh: Math.round(monthlyGridKwh),
    solarExportKwh: Math.round(monthlyExportKwh),
    peakDemandKva: Number(peakDemandKva.toFixed(1)),
    billedDemandKva,
    excessDemandKva,
    loadFactorPct,
    applicableEnergySlabInr,
    energyChargeBeforeTodInr,
    todAdjustmentInr,
    energyChargeMonthlyInr,
    fppasChargeMonthlyInr,
    demandChargeMonthlyInr: baseDemandChargeInr,
    excessDemandPenaltyMonthlyInr: excessDemandPenaltyInr,
    pfAdjustmentMonthlyInr,
    solarExportCreditMonthlyInr,
    projectedMonthlyBillInr,
  };
}
