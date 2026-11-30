import { FACTORY_ASSETS, getEffectiveRatedKw } from './factoryModel';
import type {
  AnalyticsBucket,
  AnalyticsTimeframe,
  AssetControlOverride,
  AssetId,
  EquipmentBreakdownRow,
  OptimisationResult,
  TariffProfile,
} from './types';

// Deterministic industrial day-of-week shift multipliers (coherent across load, grid, BESS, losses)
const WEEKLY_FACTORS = [
  { label: 'Mon', scale: 1.02 },
  { label: 'Tue', scale: 1.04 },
  { label: 'Wed', scale: 1.0 },
  { label: 'Thu', scale: 1.03 },
  { label: 'Fri', scale: 1.01 },
  { label: 'Sat', scale: 0.88 },
  { label: 'Sun (Maint)', scale: 0.45 },
];

export function buildAnalyticsSeries(
  timeframe: AnalyticsTimeframe,
  opt: OptimisationResult,
  useOptimised: boolean,
): AnalyticsBucket[] {
  if (timeframe === 'daily') {
    const activeHourly = useOptimised ? opt.optimisedHourly : opt.baselineHourly;
    return activeHourly.map((pt, idx) => {
      const basePt = opt.baselineHourly[idx];
      const optPt = opt.optimisedHourly[idx];
      return {
        label: pt.label,
        demandKwh: pt.totalLoadKw,
        solarKwh: pt.solarAvailableKw,
        gridImportKwh: pt.gridImportKw,
        gridExportKwh: pt.solarExportKw,
        bessChargeKwh: pt.bessChargeAcKw,
        bessDischargeKwh: pt.bessDischargeAcKw,
        systemLossesKwh: pt.systemLossesKw,
        peakKva: pt.demandKva,
        baselineCostInr: Math.round(basePt.hourlyEnergyCostInr),
        optimisedCostInr: Math.round(optPt.hourlyEnergyCostInr),
        co2SavedKg: Number((basePt.hourlyCo2Kg - optPt.hourlyCo2Kg).toFixed(1)),
      };
    });
  }

  const activeSum = useOptimised ? opt.optimisedSummary : opt.baselineSummary;
  const baseSum = opt.baselineSummary;
  const optSum = opt.optimisedSummary;

  if (timeframe === 'weekly') {
    return WEEKLY_FACTORS.map((day) => {
      const s = day.scale;
      // Scale supply & demand coherently by the same industrial shift factor s so AC conservation holds identically
      const demandKwh = Math.round(activeSum.totalLoadKwh * s);
      const solarKwh = Math.round(activeSum.totalSolarGeneratedKwh * s);
      const gridImportKwh = Math.round(activeSum.gridImportKwh * s);
      const gridExportKwh = Math.round(activeSum.solarExportedKwh * s);
      const bessChargeKwh = Math.round(activeSum.bessChargeKwh * s);
      const bessDischargeKwh = Math.round(activeSum.bessDischargeKwh * s);
      const systemLossesKwh = Math.round(activeSum.systemLossesKwh * s);
      return {
        label: day.label,
        demandKwh,
        solarKwh,
        gridImportKwh,
        gridExportKwh,
        bessChargeKwh,
        bessDischargeKwh,
        systemLossesKwh,
        peakKva: Math.round(activeSum.peakDemandKva * Math.min(1.04, Math.max(0.55, s))),
        baselineCostInr: Math.round(baseSum.energyCostDailyInr * s),
        optimisedCostInr: Math.round(optSum.energyCostDailyInr * s),
        co2SavedKg: Math.round((baseSum.dailyCo2Kg - optSum.dailyCo2Kg) * s),
      };
    });
  }

  // Monthly (26 active operating days exact: 7*1.03 + 7*0.97 + 6*1.02 + 6*0.98 = 26.00)
  const weekDefs = [
    { label: 'Week 1 (7d)', days: 7, scale: 1.03 },
    { label: 'Week 2 (7d)', days: 7, scale: 0.97 },
    { label: 'Week 3 (6d)', days: 6, scale: 1.02 },
    { label: 'Week 4 (6d)', days: 6, scale: 0.98 },
  ];

  return weekDefs.map((w) => {
    const factor = w.days * w.scale;
    return {
      label: w.label,
      demandKwh: Math.round(activeSum.totalLoadKwh * factor),
      solarKwh: Math.round(activeSum.totalSolarGeneratedKwh * factor),
      gridImportKwh: Math.round(activeSum.gridImportKwh * factor),
      gridExportKwh: Math.round(activeSum.solarExportedKwh * factor),
      bessChargeKwh: Math.round(activeSum.bessChargeKwh * factor),
      bessDischargeKwh: Math.round(activeSum.bessDischargeKwh * factor),
      systemLossesKwh: Math.round(activeSum.systemLossesKwh * factor),
      peakKva: Math.round(activeSum.peakDemandKva * w.scale),
      baselineCostInr: Math.round(baseSum.energyCostDailyInr * factor),
      optimisedCostInr: Math.round(optSum.energyCostDailyInr * factor),
      co2SavedKg: Math.round((baseSum.dailyCo2Kg - optSum.dailyCo2Kg) * factor),
    };
  });
}

export function buildEquipmentBreakdown(
  opt: OptimisationResult,
  tariff: TariffProfile,
  useOptimised: boolean,
  overrides?: Partial<Record<AssetId, AssetControlOverride>>,
): EquipmentBreakdownRow[] {
  const hourly = useOptimised ? opt.optimisedHourly : opt.baselineHourly;
  const activeSlab = useOptimised
    ? opt.optimisedSummary.applicableEnergySlabInr
    : opt.baselineSummary.applicableEnergySlabInr;
  const loadIds: AssetId[] = [
    'induction_furnace',
    'cnc_line',
    'compressors',
    'cooling_pumps',
    'ev_charging',
  ];

  const rows: EquipmentBreakdownRow[] = loadIds.map((id) => {
    const meta = FACTORY_ASSETS.find((a) => a.id === id)!;
    let dailyKwh = 0;
    let dailyCostInr = 0;
    let co2Kg = 0;

    for (const pt of hourly) {
      const kw = pt.assetPowerKw[id];
      dailyKwh += kw;
      const gridToBessKw = Math.max(0, pt.bessChargeAcKw - pt.solarToBessKw);
      const gridForLoadKw = Math.max(0, pt.gridImportKw - gridToBessKw);
      const gridFraction = pt.totalLoadKw > 0 ? Math.min(1, gridForLoadKw / pt.totalLoadKw) : 0;
      const rateWithFppas = activeSlab * tariff.todMultiplierByHour[pt.hour] + tariff.fppasInrPerKwh;
      dailyCostInr += kw * gridFraction * rateWithFppas;
      co2Kg += kw * gridFraction * tariff.gridEmissionFactorKgPerKwh;
    }

    return {
      assetId: id,
      name: meta.name,
      category: meta.category,
      meterId: meta.meterId,
      ratedKw: getEffectiveRatedKw(id, overrides),
      dailyKwh: Math.round(dailyKwh),
      sharePct: 0,
      dailyCostInr: Math.round(dailyCostInr),
      co2Kg: Math.round(co2Kg),
      priority: meta.priority,
    };
  });

  const totalKwh = rows.reduce((sum, r) => sum + r.dailyKwh, 0);
  for (const r of rows) {
    r.sharePct = totalKwh > 0 ? Number(((r.dailyKwh / totalKwh) * 100).toFixed(1)) : 0;
  }

  return rows.sort((a, b) => b.dailyKwh - a.dailyKwh);
}
