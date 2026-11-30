export type AssetId =
  | 'grid_substation'
  | 'rooftop_solar'
  | 'bess'
  | 'induction_furnace'
  | 'cnc_line'
  | 'compressors'
  | 'cooling_pumps'
  | 'ev_charging'
  | 'dg_backup'
  | 'legacy_boiler';

export type AssetCategory =
  | 'supply'
  | 'storage'
  | 'critical_load'
  | 'flexible_load'
  | 'backup'
  | 'legacy_polluter';

export type PriorityTier =
  | 'Tier 1 · Critical'
  | 'Tier 2 · Essential'
  | 'Tier 3 · Deferrable'
  | 'Supply / Storage'
  | 'Legacy Fossil · Replace';

export type AssetOperatingStatus =
  | 'Operating'
  | 'Solar Powered'
  | 'Charging'
  | 'Discharging'
  | 'Standby'
  | 'Shed (Load Managed)'
  | 'Fault / Offline'
  | 'Backup Active'
  | 'High-Emission Fossil';

export type DataProvenanceTag = 'Measured' | 'External' | 'Simulated' | 'Derived';

export interface EnvironmentalEmissionItem {
  pollutant: string;
  emissionRate: string;
  impact: string;
}

export interface EnvironmentalImpactInfo {
  isNonEcoFriendly: boolean;
  severityLabel: string;
  fuelSource: string;
  harmfulEmissions: EnvironmentalEmissionItem[];
  dailyCo2Kg: number;
  replacementTechnology: string;
  replacementBenefit: string;
}

export interface FactoryAsset {
  id: AssetId;
  name: string;
  shortName: string;
  category: AssetCategory;
  priority: PriorityTier;
  ratedKw: number;
  idleKw: number;
  baseScheduleMask: boolean[]; // 24-hour baseline schedule
  flexible: boolean;
  minRunHours?: number;
  shiftableHoursRequired?: number;
  deadlineHour?: number; // Production batch completion deadline (0-23)
  dependsOnAssetIds?: AssetId[];
  meterId: string;
  constraintsSummary: string;
  description: string;
  electricalSpec: string;
  locationZone: string;
  environmentalImpact?: EnvironmentalImpactInfo;
}

export interface AssetControlOverride {
  ratedKw?: number;
  mode: 'auto' | 'force_on' | 'force_off';
  customScheduleMask?: boolean[];
}

export type TodBandName = 'Off-Peak Night' | 'Morning Normal' | 'Solar Rebate' | 'Evening Peak';

export type VoltageLevelKv = 11 | 33 | 132 | 220;

export interface TariffProfile {
  id: string;
  state: string;
  discom: string;
  clusterName: string;
  categoryCode: string;
  voltageLevelKv: VoltageLevelKv;
  fiscalYear: string;
  validityPeriod: string;
  officialSource: string;
  tariffVersion: string;
  verificationStatus: 'Verified Official Order' | 'Unverified Planning Blueprint';
  isOperationalPilot: boolean;
  energyRateUpTo50LfInr: number; // <= 50% Load Factor slab (INR/kWh)
  energyRateAbove50LfInr: number; // > 50% Load Factor slab (INR/kWh)
  baseEnergyRateInr: number; // Blended or active slab INR/kWh reference
  fppasInrPerKwh: number; // Fuel & Power Purchase Adjustment Surcharge
  demandChargePerKvaInr: number; // INR/kVA/month
  contractDemandKva: number;
  billingDemandMinPct: number; // e.g. 0.75 or 0.90 of contract demand
  excessDemandMultiplier: number; // e.g. 1.3x penalty above contract demand
  powerFactor: number; // Plant operating PF (e.g. 0.96)
  pfIncentiveThreshold: number; // Above 0.95 -> rebate
  pfPenaltyThreshold: number; // Below 0.90 -> penalty
  solarExportCreditInr: number; // Net-billing solar export credit INR/kWh
  dgFuelPriceInrPerLitre: number;
  dgDieselRateInrPerKwh: number;
  gridEmissionFactorKgPerKwh: number; // CEA CO2 Baseline v21.0 (0.710)
  ceaCombinedMarginKgPerKwh: number; // CEA v21.0 Combined Margin (0.736)
  ceaBaselineVersion: string;
  ceaBaselineSource: string;
  dgEmissionFactorKgPerKwh: number;
  todMultiplierByHour: number[];
  todBandByHour: TodBandName[];
}

export interface OptimisationParams {
  solarCapacityKwp: number;
  bessCapacityKwh: number;
  bessMaxPowerKw: number;
  bessMinSocPct: number;
  bessMaxSocPct: number;
  bessRoundTripEffPct: number;
  peakDemandCapKva: number;
  furnaceBatchHours: number;
  furnaceDeadlineHour: number;
  cncShiftHours: number;
  evEnergyTargetKwh: number;
  evDeadlineHour: number;
  allowNightGridCharge: boolean;
  /** Optional 24-hour measured kW demand profile from uploaded smart-meter CSV (null = unmeasured hour). */
  measuredHourlyLoadKw?: Array<number | null>;
  /** Optional measured average power factor from uploaded smart-meter CSV. */
  measuredPowerFactor?: number;
  /** Optional 24-hour normalized (0..1) solar irradiance curve (e.g. from Open-Meteo live weather). */
  customSolarCurve?: number[];
}

export interface HourlyDispatchPoint {
  hour: number;
  label: string;
  todBand: TodBandName;
  tariffInrPerKwh: number;
  fppasInrPerKwh: number;
  effectiveRateInrPerKwh: number;
  solarAvailableKw: number;
  solarUsedDirectKw: number;
  solarToBessKw: number;
  solarUsedOnSiteKw: number;
  solarExportKw: number;
  totalLoadKw: number;
  criticalLoadKw: number;
  flexibleLoadKw: number;
  bessPowerKw: number; // Net AC at PCS: > 0 discharging to bus, < 0 charging from bus
  bessChargeAcKw: number;
  bessDischargeAcKw: number;
  bessSocPct: number;
  bessSocKwh: number;
  gridImportKw: number;
  dgOutputKw: number;
  bessConversionLossKw: number;
  distributionLossKw: number;
  systemLossesKw: number;
  balanceResidualKw: number; // Must be ~0: Supply - Demand
  demandKva: number;
  hourlyEnergyCostInr: number;
  hourlyCo2Kg: number;
  activeAssets: Record<AssetId, boolean>;
  assetPowerKw: Record<AssetId, number>;
}

export interface ScheduleSummary {
  totalLoadKwh: number;
  totalSolarGeneratedKwh: number;
  solarSelfConsumedKwh: number;
  solarExportedKwh: number;
  bessChargeKwh: number;
  bessDischargeKwh: number;
  systemLossesKwh: number;
  gridImportKwh: number;
  dgBackupKwh: number;
  peakDemandKva: number;
  billedDemandKva: number;
  loadFactorPct: number;
  applicableEnergySlabInr: number;
  energyCostDailyInr: number;
  energyChargeMonthlyInr: number;
  fppasChargeMonthlyInr: number;
  demandChargeMonthlyInr: number;
  excessDemandPenaltyMonthlyInr: number;
  pfAdjustmentMonthlyInr: number;
  solarExportCreditMonthlyInr: number;
  projectedMonthlyBillInr: number;
  dailyCo2Kg: number;
  monthlyCo2Tonnes: number;
  solarSelfConsumptionPct: number;
  renewableSharePct: number;
  endOfDaySocPct: number;
}

export interface MachineScheduleDelta {
  assetId: AssetId;
  assetName: string;
  baselineHours: number[];
  optimisedHours: number[];
  baselineKwh: number;
  optimisedKwh: number;
  reason: string;
}

export interface OptimisationExplanation {
  whatChangedSummary: string;
  rescheduledMachines: MachineScheduleDelta[];
  selectionRationale: string[];
  costAvoidedBreakdown: {
    todArbitrageAndSolarInr: number;
    demandChargeSavedInr: number;
    loadFactorSlabEffectInr: number;
    totalMonthlySavedInr: number;
  };
  constraintsRespected: string[];
  tradeOffsIntroduced: string[];
}

export interface OptimisationResult {
  baselineHourly: HourlyDispatchPoint[];
  optimisedHourly: HourlyDispatchPoint[];
  baselineSummary: ScheduleSummary;
  optimisedSummary: ScheduleSummary;
  dailySavingsInr: number;
  monthlySavingsInr: number;
  annualSavingsInr: number;
  billReductionPct: number;
  peakReductionKva: number;
  renewableLiftPct: number;
  co2AvoidedDailyKg: number;
  co2AvoidedMonthlyTonnes: number;
  recommendations: string[];
  assumptions: string[];
  explanation: OptimisationExplanation;
}

export type EmergencyScenarioId =
  | 'normal'
  | 'grid_failure'
  | 'partial_feeder'
  | 'demand_spike'
  | 'solar_drop'
  | 'battery_degradation'
  | 'generator_failure'
  | 'multi_disruption';

export interface EmergencyScenarioInput {
  scenarioId: EmergencyScenarioId;
  hour: number;
  bessSocPct: number;
  bessReservePct?: number;
  bessCapacityKwh: number;
  bessMaxPowerKw: number;
  bessRoundTripEffPct?: number;
  solarCapacityKwp: number;
  dgFuelLitres: number;
  dgRatedKw?: number;
  failedAssetId?: AssetId;
  multiFlags?: {
    gridLoss?: boolean;
    solarDrop?: boolean;
    bessDerate?: boolean;
    dgFault?: boolean;
  };
}

export interface EmergencyDecision {
  assetId: AssetId;
  assetName: string;
  priorityTier: PriorityTier;
  action: 'Protected' | 'Reduced / Eco' | 'Shed Immediately' | 'Emergency Standby' | 'Fault Isolated';
  powerBeforeKw: number;
  powerAfterKw: number;
  restorationEtaMinutes: number;
  reason: string;
}

export interface ProtectionTimelineEvent {
  timestamp: string;
  subsystem: string;
  event: string;
  type: 'detection' | 'protection' | 'dispatch' | 'warning';
}

export interface EmergencySimulationResult {
  scenarioId: EmergencyScenarioId;
  title: string;
  severity: 'Nominal' | 'Elevated' | 'Critical';
  gridAvailable: boolean;
  gridMaxImportKw: number;
  dgAvailable: boolean;
  solarFactor: number;
  solarAvailableKw: number;
  bessAvailableCapacityKwh: number;
  bessUsableDcKwh: number;
  bessDeliverableAcKwh: number;
  bessMaxDischargeKw: number;
  bessFeasibleAlone: boolean;
  bessInverterShortfallKw: number;
  bessIdealAutonomyMinutes: number;
  bessActualAutonomyMinutes: number;
  backupDurationHours: number;
  dgFuelRateLPerHr: number;
  dgAutonomyHours: number;
  combinedAutonomyHours: number;
  totalDemandBeforeKw: number;
  protectedLoadKw: number;
  shedLoadKw: number;
  bessSupplyKw: number;
  dgSupplyKw: number;
  gridSupplyKw: number;
  unservedCriticalLoadKw: number;
  decisions: EmergencyDecision[];
  chronologicalEvents: ProtectionTimelineEvent[];
  narrativeSummary: string[];
}

export type AnalyticsTimeframe = 'daily' | 'weekly' | 'monthly';

export interface AnalyticsBucket {
  label: string;
  demandKwh: number;
  solarKwh: number;
  gridImportKwh: number;
  gridExportKwh: number;
  bessChargeKwh: number;
  bessDischargeKwh: number;
  systemLossesKwh: number;
  peakKva: number;
  baselineCostInr: number;
  optimisedCostInr: number;
  co2SavedKg: number;
}

export interface EquipmentBreakdownRow {
  assetId: AssetId;
  name: string;
  category: AssetCategory;
  meterId: string;
  ratedKw: number;
  dailyKwh: number;
  sharePct: number;
  dailyCostInr: number;
  co2Kg: number;
  priority: PriorityTier;
}

export interface LiveAssetTelemetry {
  id: AssetId;
  name: string;
  shortName: string;
  category: AssetCategory;
  priority: PriorityTier;
  meterId: string;
  provenance: DataProvenanceTag;
  ratedKw: number;
  currentKw: number;
  status: AssetOperatingStatus;
  hourlyCostInr: number;
  dailyKwh: number;
  locationZone: string;
  electricalSpec: string;
  constraintsSummary: string;
  dependsOnNames: string[];
  description: string;
  isManuallyShed: boolean;
  controlMode: 'auto' | 'force_on' | 'force_off';
  environmentalImpact?: EnvironmentalImpactInfo;
}

export interface EngineeringCheck {
  id: string;
  category:
    | 'Energy Balance'
    | 'Battery & Inverter'
    | 'Resilience Autonomy'
    | 'Production Equivalence'
    | 'Tariff & Carbon';
  title: string;
  status: 'PASS' | 'WARNING' | 'FAILED';
  measuredValue: string;
  expectedRule: string;
  details: string;
}

export interface MeasuredMeterRecord {
  timestamp: string;
  hour: number;
  meterId: string;
  kwhImport: number;
  kwDemand: number;
  pf: number;
}

export interface CsvValidationIssue {
  rowNumber: number;
  severity: 'error' | 'warning';
  code: 'MISSING_VALUE' | 'DUPLICATE_TIMESTAMP' | 'INCONSISTENT_INTERVAL' | 'INVALID_READING' | 'HEADER_ERROR';
  message: string;
}

export interface CsvValidationReport {
  fileName: string;
  valid: boolean;
  totalRows: number;
  acceptedRows: number;
  issues: CsvValidationIssue[];
  records: MeasuredMeterRecord[];
  totalImportedKwh: number;
  peakImportedKw: number;
}
