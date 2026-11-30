import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  DEFAULT_OPTIMISATION_PARAMS,
  FACTORY_ASSETS,
  getEffectiveRatedKw,
  optimizeFactorySchedule,
  simulateEmergencyScenario,
} from './simulation/factoryModel';
import { MP_PITHAMPUR_TARIFF } from './simulation/mpTariff';
import {
  SAMPLE_FAULTY_METER_CSV,
  buildMeasuredHourlyBaseline,
  parseAndValidateMeterCsv,
} from './simulation/csvMeterParser';
import { runEngineeringValidations } from './simulation/validationEngine';
import type {
  AnalyticsTimeframe,
  AssetControlOverride,
  AssetId,
  AssetOperatingStatus,
  CsvValidationReport,
  EmergencyScenarioId,
  LiveAssetTelemetry,
  OptimisationParams,
  TariffProfile,
} from './simulation/types';
import { FactoryDigitalTwin3D, type TwinSimulationSnapshot } from './components/FactoryDigitalTwin3D';
import { EnergySankeyPanel } from './components/EnergySankeyPanel';
import { AnalyticsView } from './components/AnalyticsView';
import { OptimiserView } from './components/OptimiserView';
import { ResilienceView } from './components/ResilienceView';
import { FutureGridView } from './components/FutureGridView';
import { AiAdvisorPanel, type AdvisorUiAction } from './components/AiAdvisorPanel';

type WorkspaceTab = 'twin' | 'analytics' | 'optimiser' | 'resilience' | 'future' | 'advisor';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('twin');
  const [tabHistory, setTabHistory] = useState<WorkspaceTab[]>([]);

  const navigateToTab = (nextTab: WorkspaceTab) => {
    setActiveTab((prev) => {
      if (prev === nextTab) return prev;
      setTabHistory((hist) => [...hist.slice(-14), prev]);
      return nextTab;
    });
  };

  const goBack = () => {
    setTabHistory((hist) => {
      if (hist.length === 0) {
        setActiveTab('twin');
        return hist;
      }
      const prevTab = hist[hist.length - 1];
      setActiveTab(prevTab);
      return hist.slice(0, -1);
    });
  };
  const [activeTariff, setActiveTariff] = useState<TariffProfile>(MP_PITHAMPUR_TARIFF);
  const [optParams, setOptParams] = useState<OptimisationParams>(DEFAULT_OPTIMISATION_PARAMS);
  const [useOptimised, setUseOptimised] = useState<boolean>(true);
  const [hour, setHour] = useState<number>(13); // 13:00 IST prime solar window on initial load
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [selectedAssetId, setSelectedAssetId] = useState<AssetId>('induction_furnace');
  const [assetOverrides, setAssetOverrides] = useState<Partial<Record<AssetId, AssetControlOverride>>>({});
  const [csvReport, setCsvReport] = useState<CsvValidationReport | null>(null);
  const [twinExpanded, setTwinExpanded] = useState<boolean>(false);
  const [boilerRetrofitPreview, setBoilerRetrofitPreview] = useState<boolean>(false);
  const [useLiveSolar, setUseLiveSolar] = useState<boolean>(false);
  const [liveSolarCurve, setLiveSolarCurve] = useState<number[] | undefined>(undefined);
  const [liveSolarLabel, setLiveSolarLabel] = useState<string>('Clear-Sky Model');
  const [advisorInitialPrompt, setAdvisorInitialPrompt] = useState<string | null>(null);

  useEffect(() => {
    if (!useLiveSolar) {
      setLiveSolarCurve(undefined);
      setLiveSolarLabel('Clear-Sky Model');
      return;
    }
    let cancelled = false;
    fetch('/api/live-solar')
      .then((r) => r.json())
      .then((data: { source?: string; curve?: number[] | null; cloudCoverAvgPct?: number }) => {
        if (cancelled) return;
        if (Array.isArray(data.curve) && data.curve.length === 24) {
          setLiveSolarCurve(data.curve);
          setLiveSolarLabel(
            `Open-Meteo Live (${data.cloudCoverAvgPct ?? 0}% cloud)`,
          );
        } else {
          setLiveSolarCurve(undefined);
          setLiveSolarLabel('Clear-Sky Fallback');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLiveSolarCurve(undefined);
          setLiveSolarLabel('Clear-Sky Fallback');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [useLiveSolar]);

  // Analytics timeframe
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>('daily');

  // Emergency / Resilience simulation state
  const [scenarioId, setScenarioId] = useState<EmergencyScenarioId>('normal');
  const [resilienceSocPct, setResilienceSocPct] = useState<number>(75);
  const [dgFuelLitres, setDgFuelLitres] = useState<number>(450);
  const [multiFlags, setMultiFlags] = useState({
    gridLoss: true,
    solarDrop: true,
    bessDerate: false,
    dgFault: true,
  });

  // Auto-advance simulation clock when playing
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setHour((h) => (h + 1) % 24);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const measuredBaseline = useMemo(() => buildMeasuredHourlyBaseline(csvReport), [csvReport]);

  const effectiveOptParams = useMemo<OptimisationParams>(
    () => ({
      ...optParams,
      ...(measuredBaseline
        ? {
            measuredHourlyLoadKw: measuredBaseline.hourlyLoadKw,
            measuredPowerFactor: measuredBaseline.avgPf,
          }
        : {}),
      ...(liveSolarCurve ? { customSolarCurve: liveSolarCurve } : {}),
    }),
    [optParams, measuredBaseline, liveSolarCurve],
  );

  // Run Mathematical Optimisation Engine deterministically whenever tariff, constraints, or asset overrides change
  const optimisation = useMemo(
    () => optimizeFactorySchedule(activeTariff, effectiveOptParams, assetOverrides),
    [activeTariff, effectiveOptParams, assetOverrides],
  );

  const activeHourlySeries = useOptimised ? optimisation.optimisedHourly : optimisation.baselineHourly;
  const activeSummary = useOptimised ? optimisation.optimisedSummary : optimisation.baselineSummary;
  const currentPoint = activeHourlySeries[hour];

  // Run Resilience Scenario Engine
  const emergencyResult = useMemo(
    () =>
      simulateEmergencyScenario(
        {
          scenarioId,
          hour,
          bessSocPct: scenarioId === 'normal' ? currentPoint.bessSocPct : resilienceSocPct,
          bessReservePct: 10,
          bessCapacityKwh: optParams.bessCapacityKwh,
          bessMaxPowerKw: optParams.bessMaxPowerKw,
          bessRoundTripEffPct: optParams.bessRoundTripEffPct,
          solarCapacityKwp: optParams.solarCapacityKwp,
          dgFuelLitres,
          multiFlags,
        },
        activeTariff,
      ),
    [
      scenarioId,
      hour,
      currentPoint.bessSocPct,
      resilienceSocPct,
      optParams.bessCapacityKwh,
      optParams.bessMaxPowerKw,
      optParams.bessRoundTripEffPct,
      optParams.solarCapacityKwp,
      dgFuelLitres,
      multiFlags,
      activeTariff,
    ],
  );

  // Run Live Engineering Validations
  const engineeringChecks = useMemo(
    () =>
      runEngineeringValidations({
        optimisation,
        emergencyResult,
        tariff: activeTariff,
        params: optParams,
      }),
    [optimisation, emergencyResult, activeTariff, optParams],
  );

  const failedChecksCount = engineeringChecks.filter((c) => c.status === 'FAILED').length;
  const warnChecksCount = engineeringChecks.filter((c) => c.status === 'WARNING').length;

  // Merge live hourly dispatch, stateful overrides, and active emergency scenario into 3D Twin & Asset Telemetry
  const { twinSnapshot, liveAssets } = useMemo(() => {
    const isEmergency = scenarioId !== 'normal';

    const getAssetKw = (id: AssetId): number => {
      if (isEmergency) {
        const decision = emergencyResult.decisions.find((d) => d.assetId === id);
        if (decision) return decision.powerAfterKw;
      }
      return currentPoint.assetPowerKw[id];
    };

    const furnaceKw = getAssetKw('induction_furnace');
    const cncKw = getAssetKw('cnc_line');
    const compressorsKw = getAssetKw('compressors');
    const coolingKw = getAssetKw('cooling_pumps');
    const evKw = getAssetKw('ev_charging');

    const totalLoadKw = furnaceKw + cncKw + compressorsKw + coolingKw + evKw;
    const solarKw = Math.round(currentPoint.solarAvailableKw * emergencyResult.solarFactor);

    let bessPowerKw = currentPoint.bessPowerKw;
    let bessSocPct = currentPoint.bessSocPct;
    let gridImportKw = currentPoint.gridImportKw;
    let solarExportKw = currentPoint.solarExportKw;
    let dgOutputKw = 0;
    const gridAvailable = emergencyResult.gridAvailable;

    if (isEmergency) {
      bessPowerKw = emergencyResult.bessSupplyKw;
      bessSocPct = resilienceSocPct;
      dgOutputKw = emergencyResult.dgSupplyKw;
      gridImportKw = emergencyResult.gridSupplyKw;
      solarExportKw = 0;
    }

    const snap: TwinSimulationSnapshot = {
      hour,
      solarKw,
      gridImportKw: Math.round(gridImportKw),
      solarExportKw: Math.round(solarExportKw),
      bessPowerKw: Math.round(bessPowerKw),
      bessSocPct: Math.round(bessSocPct),
      dgOutputKw: Math.round(dgOutputKw),
      furnaceKw: Math.round(furnaceKw),
      cncKw: Math.round(cncKw),
      compressorsKw: Math.round(compressorsKw),
      coolingKw: Math.round(coolingKw),
      evKw: Math.round(evKw),
      boilerActive: currentPoint.activeAssets.legacy_boiler,
      boilerRetrofitPreview,
      scenarioId,
      gridAvailable,
      solarFactor: emergencyResult.solarFactor,
    };

    const telemetryList: LiveAssetTelemetry[] = FACTORY_ASSETS.map((asset) => {
      const ov = assetOverrides[asset.id];
      const controlMode = ov?.mode ?? 'auto';
      const ratedKw = getEffectiveRatedKw(asset.id, assetOverrides);
      const dailyKwh =
        asset.id === 'legacy_boiler'
          ? activeHourlySeries.reduce((sum, pt) => sum + (pt.activeAssets.legacy_boiler ? ratedKw : 0), 0)
          : activeHourlySeries.reduce((sum, pt) => sum + pt.assetPowerKw[asset.id], 0);
      let currentKw = 0;
      let status: AssetOperatingStatus = 'Standby';

      switch (asset.id) {
        case 'grid_substation':
          currentKw = snap.gridImportKw;
          status = !gridAvailable ? 'Fault / Offline' : currentKw > 0 ? 'Operating' : 'Standby';
          break;
        case 'rooftop_solar':
          currentKw = snap.solarKw;
          status = currentKw > 5 ? 'Solar Powered' : 'Standby';
          break;
        case 'bess':
          currentKw = Math.abs(snap.bessPowerKw);
          status =
            controlMode === 'force_off'
              ? 'Shed (Load Managed)'
              : snap.bessPowerKw < -2
                ? 'Charging'
                : snap.bessPowerKw > 2
                  ? 'Discharging'
                  : 'Standby';
          break;
        case 'dg_backup':
          currentKw = snap.dgOutputKw;
          status = !emergencyResult.dgAvailable
            ? 'Fault / Offline'
            : currentKw > 2
              ? 'Backup Active'
              : 'Standby';
          break;
        case 'legacy_boiler': {
          const isFiring = snap.boilerActive && controlMode !== 'force_off';
          currentKw = isFiring ? ratedKw : 0;
          status =
            controlMode === 'force_off'
              ? 'Shed (Load Managed)'
              : !isFiring
                ? 'Standby'
                : boilerRetrofitPreview
                  ? 'Solar Powered'
                  : 'High-Emission Fossil';
          break;
        }
        default: {
          currentKw = getAssetKw(asset.id);
          const emDecision = isEmergency
            ? emergencyResult.decisions.find((d) => d.assetId === asset.id)
            : undefined;
          if (controlMode === 'force_off' || emDecision?.action === 'Shed Immediately') {
            status = 'Shed (Load Managed)';
          } else if (emDecision?.action === 'Fault Isolated') {
            status = 'Fault / Offline';
          } else if (currentKw > asset.idleKw + 4) {
            status = snap.solarKw >= totalLoadKw * 0.5 ? 'Solar Powered' : 'Operating';
          } else {
            status = 'Standby';
          }
        }
      }

      const bessChargeKw = Math.max(0, -snap.bessPowerKw);
      const solarSurplusAboveLoad = Math.max(0, snap.solarKw - totalLoadKw);
      const gridToBessKw = Math.max(0, bessChargeKw - solarSurplusAboveLoad);
      const gridForLoadKw = Math.max(0, snap.gridImportKw - gridToBessKw);
      const gridRatio = totalLoadKw > 0 ? Math.min(1, gridForLoadKw / totalLoadKw) : 0;
      const hourlyCostInr =
        asset.category === 'supply' || asset.category === 'storage' || asset.category === 'backup'
          ? asset.id === 'grid_substation'
            ? Number((snap.gridImportKw * currentPoint.effectiveRateInrPerKwh).toFixed(0))
            : asset.id === 'dg_backup'
              ? Number((snap.dgOutputKw * activeTariff.dgDieselRateInrPerKwh).toFixed(0))
              : 0
          : asset.id === 'legacy_boiler'
            ? currentKw > 0
              ? boilerRetrofitPreview
                ? Number(((currentKw / 3.4) * Math.max(0.15, gridRatio) * currentPoint.effectiveRateInrPerKwh).toFixed(0))
                : 980
              : 0
            : Number((currentKw * gridRatio * currentPoint.effectiveRateInrPerKwh).toFixed(0));

      const dependsOnNames = (asset.dependsOnAssetIds ?? []).map(
        (depId) => FACTORY_ASSETS.find((a) => a.id === depId)?.shortName ?? depId,
      );

      const provenance =
        csvReport?.valid && asset.id === 'grid_substation'
          ? 'Measured'
          : asset.id === 'grid_substation'
            ? 'Derived'
            : 'Simulated';

      return {
        id: asset.id,
        name: asset.name,
        shortName: asset.shortName,
        category: asset.category,
        priority: asset.priority,
        meterId: asset.meterId,
        provenance,
        ratedKw,
        currentKw: Math.round(currentKw),
        status,
        hourlyCostInr,
        dailyKwh: Math.round(dailyKwh),
        locationZone: asset.locationZone,
        electricalSpec: asset.electricalSpec,
        constraintsSummary: asset.constraintsSummary,
        dependsOnNames,
        description: asset.description,
        isManuallyShed: controlMode === 'force_off',
        controlMode,
        environmentalImpact: asset.environmentalImpact,
      };
    });

    return { twinSnapshot: snap, liveAssets: telemetryList };
  }, [
    scenarioId,
    assetOverrides,
    emergencyResult,
    currentPoint,
    resilienceSocPct,
    hour,
    activeHourlySeries,
    activeTariff.dgDieselRateInrPerKwh,
    csvReport,
    boilerRetrofitPreview,
  ]);

  const selectedAsset = liveAssets.find((a) => a.id === selectedAssetId) ?? liveAssets[0];
  const selectedAssetSeries = activeHourlySeries.map((pt) =>
    selectedAsset.id === 'legacy_boiler'
      ? pt.activeAssets.legacy_boiler && assetOverrides.legacy_boiler?.mode !== 'force_off'
        ? selectedAsset.ratedKw
        : 0
      : pt.assetPowerKw[selectedAsset.id],
  );
  const selectedAssetMeta = FACTORY_ASSETS.find((a) => a.id === selectedAsset.id)!;

  const totalPlantLoadKw =
    twinSnapshot.furnaceKw +
    twinSnapshot.cncKw +
    twinSnapshot.compressorsKw +
    twinSnapshot.coolingKw +
    twinSnapshot.evKw;

  const setAssetMode = (id: AssetId, mode: AssetControlOverride['mode']) => {
    setAssetOverrides((prev) => ({
      ...prev,
      [id]: { ...prev[id], mode },
    }));
  };

  const setAssetRatedKw = (id: AssetId, ratedKw: number) => {
    setAssetOverrides((prev) => ({
      ...prev,
      [id]: { mode: prev[id]?.mode ?? 'auto', ...prev[id], ratedKw },
    }));
  };

  const resetAssetOverride = (id: AssetId) => {
    setAssetOverrides((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const applyAdvisorUiActions = (actions: AdvisorUiAction[]) => {
    for (const action of actions) {
      if (action.type === 'set_resilience_scenario') {
        const sc = action.payload.scenarioId as EmergencyScenarioId | undefined;
        if (sc) setScenarioId(sc);
        if (typeof action.payload.hour === 'number') setHour(action.payload.hour);
        if (typeof action.payload.bessSocPct === 'number') {
          setResilienceSocPct(action.payload.bessSocPct);
        }
      } else if (action.type === 'apply_asset_control_override') {
        const id = action.payload.assetId as AssetId | undefined;
        const mode = action.payload.mode as AssetControlOverride['mode'] | undefined;
        if (id && mode) {
          setAssetMode(id, mode);
        }
      }
    }
  };

  const handleAnalyzeCsvWithAi = (report: CsvValidationReport) => {
    const prompt = report.valid
      ? `Audit the newly uploaded smart-meter CSV (${report.fileName}: ${report.acceptedRows} rows, ${report.totalImportedKwh} kWh total, peak ${report.peakImportedKw} kW). How does this measured load impact our MPERC HV-3.1 monthly bill, power factor, and BESS dispatch?`
      : `Diagnose the smart-meter CSV validation failures in ${report.fileName} (${report.issues.map((i) => `[${i.code}] ${i.message}`).join('; ')}). What meter/CT/PT or SCADA issues could cause these and how do we remediate them?`;
    setAdvisorInitialPrompt(prompt);
    setActiveTab('advisor');
  };

  const applyDemoPreset = (preset: 'peak_tod' | 'feeder_outage' | 'faulty_csv') => {
    setIsPlaying(false);
    if (preset === 'peak_tod') {
      setScenarioId('normal');
      setAssetOverrides({});
      setUseOptimised(true);
      setHour(18);
      setActiveTab('twin');
    } else if (preset === 'feeder_outage') {
      setScenarioId('grid_failure');
      setResilienceSocPct(75);
      setHour(18);
      setActiveTab('resilience');
    } else if (preset === 'faulty_csv') {
      setCsvReport(parseAndValidateMeterCsv(SAMPLE_FAULTY_METER_CSV, 'pithampur-ht-faulty.csv'));
      setActiveTab('analytics');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900">
      {/* Top Bar Contract: Zone 1 (Wordmark) — Zone 2 (5 Single-Line Nav Links) — Zone 3 (1 Primary CTA) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1560px] items-center justify-between gap-8 px-4 py-3 sm:px-6">
          {/* Zone 1: Back Arrow + Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            {(tabHistory.length > 0 || activeTab !== 'twin') && (
              <button
                type="button"
                onClick={goBack}
                aria-label="Go back to previous view"
                title="Go back"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateToTab('twin')}
              className="font-display text-lg font-bold tracking-tight text-[#0B1526] whitespace-nowrap shrink-0"
            >
              UrjaFlex India
            </button>
          </div>

          {/* Zone 2: 5 clean single-line navigation links */}
          <nav
            aria-label="Primary sections"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 lg:flex"
          >
            {(
              [
                ['twin', 'Digital Twin'],
                ['analytics', 'Energy & Carbon'],
                ['optimiser', 'MP Optimiser'],
                ['resilience', 'Grid Resilience'],
                ['future', 'Future Grid'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => navigateToTab(tabId)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                  activeTab === tabId
                    ? 'border-[#15803D] font-semibold text-[#0B1526]'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => navigateToTab('advisor')}
              className={`whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                activeTab === 'advisor'
                  ? 'bg-[#15803D] text-white'
                  : 'bg-[#0B1526] text-white hover:bg-slate-800'
              }`}
            >
              AI Energy Advisor
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Navigation Bar */}
        <nav
          aria-label="Mobile sections"
          className="flex items-center gap-2 overflow-x-auto border-t border-slate-100 px-4 py-2 lg:hidden"
        >
          {(
            [
              ['twin', 'Digital Twin'],
              ['analytics', 'Energy & Carbon'],
              ['optimiser', 'MP Optimiser'],
              ['resilience', 'Grid Resilience'],
              ['future', 'Future Grid'],
              ['advisor', 'AI Advisor'],
            ] as const
          ).map(([tabId, label]) => (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium ${
                activeTab === tabId
                  ? 'bg-[#0B1526] text-white'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-[1560px] px-4 py-5 sm:px-6">
        {/* Contextual Industrial Pilot Sub-header */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-600">
            <span className="font-semibold text-slate-900">{activeTariff.clusterName}</span>
            <span aria-hidden="true">·</span>
            <span>{activeTariff.discom} {activeTariff.categoryCode}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                activeTariff.verificationStatus === 'Verified Official Order'
                  ? 'font-medium text-[#15803D]'
                  : 'font-medium text-[#B45309]'
              }
            >
              {activeTariff.verificationStatus}
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`font-mono font-semibold hover:underline ${
                failedChecksCount > 0
                  ? 'text-[#DC2626]'
                  : warnChecksCount > 0
                    ? 'text-[#B45309]'
                    : 'text-[#15803D]'
              }`}
            >
              {failedChecksCount > 0
                ? `${failedChecksCount} Audit FAILED`
                : warnChecksCount > 0
                  ? `${warnChecksCount} Audit WARNING`
                  : 'All 6 Engineering Audits PASS'}
            </button>
            {measuredBaseline && (
              <>
                <span aria-hidden="true">·</span>
                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#15803D]">
                  Measured CSV ({measuredBaseline.coveredHours}h · PF {measuredBaseline.avgPf})
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setUseLiveSolar((v) => !v)}
              className={`rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                useLiveSolar
                  ? 'border-blue-300 bg-blue-50 text-[#2563EB]'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
              title="Toggle live Open-Meteo solar irradiance for Indore-Pithampur (22.61°N, 75.68°E)"
            >
              {useLiveSolar ? `☀ ${liveSolarLabel}` : '☀ Clear-Sky Solar'}
            </button>

            <div className="hidden items-center gap-1 border-l border-slate-200 pl-2 sm:flex">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Demo:
              </span>
              <button
                type="button"
                onClick={() => applyDemoPreset('peak_tod')}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                18:00 Peak ToD
              </button>
              <button
                type="button"
                onClick={() => applyDemoPreset('feeder_outage')}
                className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-[#DC2626] hover:bg-red-100"
              >
                Feeder Outage
              </button>
              <button
                type="button"
                onClick={() => applyDemoPreset('faulty_csv')}
                className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-[#B45309] hover:bg-amber-100"
              >
                Faulty Meter Audit
              </button>
            </div>
            {scenarioId !== 'normal' && (
              <button
                type="button"
                onClick={() => setActiveTab('resilience')}
                className="font-semibold text-[#DC2626] underline-offset-2 hover:underline"
              >
                Contingency Active: {emergencyResult.title}
              </button>
            )}
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setUseOptimised(false)}
                className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium ${
                  !useOptimised ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Baseline
              </button>
              <button
                type="button"
                onClick={() => setUseOptimised(true)}
                className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium ${
                  useOptimised ? 'bg-[#15803D] text-white' : 'text-slate-600'
                }`}
              >
                Optimised
              </button>
            </div>
          </div>
        </div>

        {/* VIEW 1: INTERACTIVE 3D FACTORY DIGITAL TWIN */}
        {activeTab === 'twin' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Centerpiece 3D Factory Viewport + Live Sankey Energy Flow */}
              <div className={`space-y-4 ${twinExpanded ? 'lg:col-span-12' : 'lg:col-span-8'}`}>
                <FactoryDigitalTwin3D
                  snapshot={twinSnapshot}
                  assets={liveAssets}
                  selectedAssetId={selectedAssetId}
                  onSelectAsset={setSelectedAssetId}
                  hour={hour}
                  onChangeHour={setHour}
                  isPlaying={isPlaying}
                  onTogglePlay={() => setIsPlaying((p) => !p)}
                  isExpanded={twinExpanded}
                  onToggleExpand={() => setTwinExpanded((v) => !v)}
                />

                {/* Clickable Asset Quick-Select Matrix */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">
                      Factory Assets (Click in 3D or select below to inspect)
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {currentPoint.label} IST · {currentPoint.todBand} (₹{currentPoint.effectiveRateInrPerKwh.toFixed(2)}/kWh)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {liveAssets.map((a) => {
                      const isSelected = a.id === selectedAssetId;
                      const isPolluter = a.id === 'legacy_boiler' && !boilerRetrofitPreview;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setSelectedAssetId(a.id)}
                          className={`rounded-lg border px-2 py-2 text-left transition-colors ${
                            isSelected
                              ? 'border-[#0B1526] bg-[#0B1526] text-white'
                              : isPolluter
                                ? 'border-red-200 bg-red-50/70 text-slate-900 hover:border-red-300 hover:bg-red-50'
                                : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-[11px] font-semibold">{a.shortName}</span>
                            {a.id === 'legacy_boiler' && (
                              <span
                                className={`shrink-0 rounded px-1 py-[1px] text-[9px] font-semibold leading-none ${
                                  boilerRetrofitPreview
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : isSelected
                                      ? 'bg-red-500 text-white'
                                      : 'bg-red-100 text-red-700'
                                }`}
                              >
                                {boilerRetrofitPreview ? 'Clean HP' : 'Non-Eco'}
                              </span>
                            )}
                          </div>
                          <div
                            className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                              isSelected
                                ? 'text-[#4ADE80]'
                                : isPolluter
                                  ? 'text-red-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {a.id === 'legacy_boiler' ? `${a.currentKw} kWth` : `${a.currentKw} kW`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Sankey Energy Flow Diagram */}
                <EnergySankeyPanel
                  snapshot={twinSnapshot}
                  currentPoint={currentPoint}
                  hourlySeries={activeHourlySeries}
                  summary={activeSummary}
                  selectedAssetId={selectedAssetId}
                  onSelectAsset={setSelectedAssetId}
                />
              </div>

              {/* Right Column (or Bottom Bar when Expanded): Stateful Asset Inspector & Live Coordination Controls */}
              <aside
                className={
                  twinExpanded
                    ? 'grid grid-cols-1 gap-4 lg:col-span-12 lg:grid-cols-3'
                    : 'flex flex-col gap-4 lg:col-span-4'
                }
              >
                <div
                  className={`rounded-xl border border-slate-200 bg-white p-5 ${
                    twinExpanded ? 'lg:col-span-2' : ''
                  }`}
                  data-testid="asset-inspector"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500">
                        <span
                          className={
                            selectedAsset.category === 'legacy_polluter' && !boilerRetrofitPreview
                              ? 'font-semibold text-[#DC2626]'
                              : undefined
                          }
                        >
                          {selectedAsset.priority}
                        </span>
                        <span>·</span>
                        <span className="font-mono">{selectedAsset.meterId}</span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                          {selectedAsset.provenance}
                        </span>
                      </div>
                      <h2 className="mt-1 font-display text-lg font-semibold text-slate-900">
                        {selectedAsset.name}
                      </h2>
                    </div>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    {selectedAsset.description}
                  </p>

                  <dl className="mt-3 divide-y divide-slate-100 border-t border-slate-100 text-xs">
                    <div className="flex justify-between py-2">
                      <dt className="text-slate-500">Operating Status</dt>
                      <dd
                        className={`font-semibold ${
                          selectedAsset.status === 'Solar Powered' || selectedAsset.status === 'Charging'
                            ? 'text-[#15803D]'
                            : selectedAsset.status === 'Discharging'
                              ? 'text-[#2563EB]'
                              : selectedAsset.status === 'Fault / Offline' ||
                                  selectedAsset.status === 'Backup Active' ||
                                  selectedAsset.status === 'High-Emission Fossil'
                                ? 'text-[#DC2626]'
                                : 'text-slate-900'
                        }`}
                      >
                        {selectedAsset.status}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-slate-500">Instantaneous Power</dt>
                      <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                        {selectedAsset.id === 'legacy_boiler'
                          ? `${selectedAsset.currentKw} kWth / ${selectedAsset.ratedKw} kWth rated`
                          : `${selectedAsset.currentKw} kW / ${selectedAsset.ratedKw} kW rated`}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-slate-500">
                        {selectedAsset.id === 'legacy_boiler' && !boilerRetrofitPreview
                          ? 'Est. HFO / Coal Fuel Cost'
                          : 'Est. Hourly Energy Cost'}
                      </dt>
                      <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                        ₹{selectedAsset.hourlyCostInr.toLocaleString('en-IN')} / hr
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-slate-500">Daily Energy Volume</dt>
                      <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                        {selectedAsset.dailyKwh.toLocaleString('en-IN')}{' '}
                        {selectedAsset.id === 'legacy_boiler' ? 'kWth·h' : 'kWh'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-slate-500">Electrical Spec</dt>
                      <dd className="font-mono text-slate-700">{selectedAsset.electricalSpec}</dd>
                    </div>
                    {selectedAsset.dependsOnNames.length > 0 && (
                      <div className="flex justify-between py-2">
                        <dt className="text-slate-500">Dependency Interlock</dt>
                        <dd className="font-semibold text-slate-800">
                          Requires {selectedAsset.dependsOnNames.join(', ')}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {/* Harmful Environmental Emissions & Replacement Technology Panel */}
                  {selectedAsset.environmentalImpact && (
                    <div
                      data-testid="environmental-impact-panel"
                      className={`mt-3 rounded-lg border p-3 text-xs ${
                        selectedAsset.id === 'legacy_boiler' && boilerRetrofitPreview
                          ? 'border-emerald-200 bg-emerald-50/70'
                          : 'border-red-200 bg-red-50/75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-semibold ${
                            selectedAsset.id === 'legacy_boiler' && boilerRetrofitPreview
                              ? 'text-emerald-900'
                              : 'text-red-900'
                          }`}
                        >
                          {selectedAsset.id === 'legacy_boiler' && boilerRetrofitPreview
                            ? 'Clean Retrofit Preview Active'
                            : selectedAsset.environmentalImpact.severityLabel}
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-slate-700">
                          {selectedAsset.environmentalImpact.fuelSource}
                        </span>
                      </div>

                      <div className="mt-2 space-y-1.5">
                        <div className="text-[11px] font-semibold text-red-900">
                          Harmful Environmental Emissions
                        </div>
                        {selectedAsset.environmentalImpact.harmfulEmissions.map((em) => (
                          <div
                            key={em.pollutant}
                            className="rounded border border-red-200/80 bg-white/90 px-2.5 py-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-slate-900">{em.pollutant}</span>
                              <span className="font-mono font-semibold text-[#DC2626] tabular-nums">
                                {em.emissionRate}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10.5px] leading-snug text-slate-600">
                              {em.impact}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="mt-2.5 rounded border border-emerald-200 bg-white/95 p-2.5">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#15803D]">
                          Recommended Replacement Technology
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-slate-900">
                          {selectedAsset.environmentalImpact.replacementTechnology}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-600">
                          {selectedAsset.environmentalImpact.replacementBenefit}
                        </p>
                        {selectedAsset.id === 'legacy_boiler' && (
                          <button
                            type="button"
                            data-testid="boiler-retrofit-toggle"
                            onClick={() => setBoilerRetrofitPreview((v) => !v)}
                            className={`mt-2 w-full rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                              boilerRetrofitPreview
                                ? 'border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
                                : 'bg-[#15803D] text-white hover:bg-[#166534]'
                            }`}
                          >
                            {boilerRetrofitPreview
                              ? 'Revert to Legacy HFO / Coal Boiler in 3D'
                              : 'Preview Clean Heat-Pump Replacement in 3D'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-600">
                    <span className="font-semibold text-slate-700">Constraints:</span>{' '}
                    {selectedAsset.constraintsSummary}
                  </div>

                  {/* Asset-Specific 24h Power Sparkline */}
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>24-Hour Asset Profile ({useOptimised ? 'Optimised' : 'Baseline'})</span>
                      <span className="font-mono">{currentPoint.label} IST</span>
                    </div>
                    <svg viewBox="0 0 240 48" className="mt-1.5 h-12 w-full rounded bg-slate-50 p-1">
                      {selectedAssetSeries.map((val, idx) => {
                        const maxAsset = Math.max(10, selectedAsset.ratedKw, ...selectedAssetSeries);
                        const bh = Math.max(2, (Math.abs(val) / maxAsset) * 36);
                        const isCur = idx === hour;
                        return (
                          <rect
                            key={idx}
                            x={idx * 9.8 + 2}
                            y={42 - bh}
                            width={7.5}
                            height={bh}
                            rx={1}
                            fill={
                              isCur
                                ? selectedAsset.id === 'legacy_boiler' && !boilerRetrofitPreview
                                  ? '#DC2626'
                                  : '#15803D'
                                : val < 0
                                  ? '#2563EB'
                                  : selectedAsset.id === 'legacy_boiler' && !boilerRetrofitPreview && val > 0
                                    ? '#EF4444'
                                    : '#64748B'
                            }
                            opacity={isCur ? 1 : 0.65}
                          />
                        );
                      })}
                    </svg>
                  </div>

                  {/* Stateful Equipment Control & Rated Power Adjustment */}
                  {selectedAsset.category !== 'supply' && selectedAsset.category !== 'backup' && (
                    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-xs">
                      <div>
                        <div className="flex justify-between font-medium text-slate-700">
                          <label htmlFor="asset-rated-slider">Configured Rated Capacity</label>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {selectedAsset.ratedKw} kW
                          </span>
                        </div>
                        <input
                          id="asset-rated-slider"
                          type="range"
                          min={Math.max(20, Math.round(selectedAssetMeta.ratedKw * 0.5))}
                          max={Math.round(selectedAssetMeta.ratedKw * 1.5)}
                          step={5}
                          value={selectedAsset.ratedKw}
                          onChange={(e) => setAssetRatedKw(selectedAsset.id, Number(e.target.value))}
                          className="urja-slider mt-1 w-full"
                        />
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="font-medium text-slate-700">Dispatch Override</span>
                          {assetOverrides[selectedAsset.id] && (
                            <button
                              type="button"
                              onClick={() => resetAssetOverride(selectedAsset.id)}
                              className="text-[11px] font-medium text-[#15803D] hover:underline"
                            >
                              Reset Asset
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              ['auto', 'Auto Solver'],
                              ['force_on', 'Force On'],
                              ['force_off', 'Isolate / Off'],
                            ] as const
                          ).map(([mode, label]) => (
                            <button
                              key={mode}
                              type="button"
                              data-testid={`asset-mode-${mode}`}
                              onClick={() => setAssetMode(selectedAsset.id, mode)}
                              className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                                selectedAsset.controlMode === mode
                                  ? mode === 'force_off'
                                    ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                    : 'border-[#0B1526] bg-[#0B1526] text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick Contingency Switcher inside Twin View */}
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      Quick Grid Scenario Test
                    </h3>
                    <button
                      type="button"
                      onClick={() => navigateToTab('resilience')}
                      className="text-xs font-medium text-[#15803D] hover:underline"
                    >
                      All 8 Scenarios
                    </button>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {(
                      [
                        ['normal', 'Normal Grid'],
                        ['grid_failure', 'Grid Outage'],
                        ['partial_feeder', 'Feeder Sag 150kW'],
                        ['multi_disruption', 'Multi-Disruption'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setScenarioId(id)}
                        className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                          scenarioId === id
                            ? 'border-[#0B1526] bg-[#0B1526] text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Green-Earth & MPERC Tariff Watch (balances right column alongside Sankey) */}
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      Green-Earth &amp; Tariff Watch
                    </h3>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#15803D]">
                      {activeSummary.renewableSharePct}% Clean
                    </span>
                  </div>

                  <div className="mt-3 space-y-3 text-xs">
                    <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Live Grid Emissions</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {currentPoint.hourlyCo2Kg} kg CO₂/h
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between">
                        <span className="text-slate-600">Monthly CO₂ Avoided</span>
                        <span className="font-mono font-semibold text-[#15803D] tabular-nums">
                          -{optimisation.co2AvoidedMonthlyTonnes} tCO₂/mo
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
                        <div
                          className="h-full rounded-full bg-[#15803D] transition-all"
                          style={{ width: `${Math.min(100, Math.max(4, activeSummary.renewableSharePct))}%` }}
                        />
                      </div>
                      <div className="mt-1.5 text-[10px] text-slate-500">
                        CEA v21.0 (0.710 kg/kWh) · ≈{' '}
                        {Math.max(1, Math.round((optimisation.co2AvoidedMonthlyTonnes * 12 * 1000) / 21))} trees/yr offset
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Active ToD Rate ({currentPoint.todBand})</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          ₹{currentPoint.effectiveRateInrPerKwh.toFixed(2)}/kWh
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between">
                        <span className="text-slate-600">Contract Demand Load</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {activeSummary.peakDemandKva} / {activeTariff.contractDemandKva} kVA
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full transition-all ${
                            activeSummary.peakDemandKva > activeTariff.contractDemandKva
                              ? 'bg-[#DC2626]'
                              : 'bg-[#2563EB]'
                          }`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round((activeSummary.peakDemandKva / Math.max(1, activeTariff.contractDemandKva)) * 100),
                            )}%`,
                          }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigateToTab('analytics')}
                      className="w-full rounded-lg border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      View Full Carbon &amp; Meter Audit →
                    </button>
                  </div>
                </div>
              </aside>
            </div>

            {/* 4-Column Live Command KPI Strip below Twin */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-medium text-slate-500">Live Plant Demand</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {totalPlantLoadKw} <span className="text-xs font-normal text-slate-500">kW</span>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {Math.round(totalPlantLoadKw / activeTariff.powerFactor)} kVA apparent · PF {activeTariff.powerFactor}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-medium text-slate-500">Rooftop Solar Output</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
                  {twinSnapshot.solarKw} <span className="text-xs font-normal text-slate-500">kW</span>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {totalPlantLoadKw > 0
                    ? `${Math.min(100, Math.round((twinSnapshot.solarKw / totalPlantLoadKw) * 100))}% of live demand`
                    : '0% load'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-medium text-slate-500">BESS State of Charge</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[#2563EB] tabular-nums">
                  {twinSnapshot.bessSocPct}%
                </div>
                <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                  {twinSnapshot.bessPowerKw < -2
                    ? `Charging ${Math.abs(twinSnapshot.bessPowerKw)} kW`
                    : twinSnapshot.bessPowerKw > 2
                      ? `Discharging ${twinSnapshot.bessPowerKw} kW`
                      : 'Float Standby (0 kW)'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-medium text-slate-500">Projected Monthly Savings</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
                  ₹{optimisation.monthlySavingsInr.toLocaleString('en-IN')}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {optimisation.billReductionPct}% reduction vs identical-output baseline
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: INDUSTRIAL ENERGY INTELLIGENCE & SUSTAINABILITY */}
        {activeTab === 'analytics' && (
          <AnalyticsView
            timeframe={timeframe}
            onChangeTimeframe={setTimeframe}
            optimisation={optimisation}
            tariff={activeTariff}
            useOptimised={useOptimised}
            onToggleMode={setUseOptimised}
            checks={engineeringChecks}
            csvReport={csvReport}
            onImportCsvReport={setCsvReport}
            onAnalyzeCsvWithAi={handleAnalyzeCsvWithAi}
            overrides={assetOverrides}
          />
        )}

        {/* VIEW 3: INDIA-SPECIFIC ENERGY OPTIMISATION ENGINE */}
        {activeTab === 'optimiser' && (
          <OptimiserView
            params={optParams}
            onChangeParams={setOptParams}
            optimisation={optimisation}
            tariff={activeTariff}
            onChangeTariff={setActiveTariff}
            useOptimised={useOptimised}
            onToggleMode={setUseOptimised}
          />
        )}

        {/* VIEW 4: GRID RESILIENCE & EMERGENCY SIMULATION */}
        {activeTab === 'resilience' && (
          <ResilienceView
            scenarioId={scenarioId}
            onSelectScenario={setScenarioId}
            bessSocPct={resilienceSocPct}
            onChangeBessSoc={setResilienceSocPct}
            dgFuelLitres={dgFuelLitres}
            onChangeDgFuel={setDgFuelLitres}
            multiFlags={multiFlags}
            onChangeMultiFlags={setMultiFlags}
            result={emergencyResult}
            hour={hour}
            bessRoundTripEffPct={optParams.bessRoundTripEffPct}
          />
        )}

        {/* VIEW 5: FUTURE-READY INDIAN ENERGY INFRASTRUCTURE */}
        {activeTab === 'future' && (
          <FutureGridView
            activeTariff={activeTariff}
            onSelectTariff={setActiveTariff}
            optimisation={optimisation}
            optParams={optParams}
          />
        )}

        {/* VIEW 6: GROUNDED AI ENERGY ADVISOR */}
        {activeTab === 'advisor' && (
          <AiAdvisorPanel
            tariff={activeTariff}
            currentHour={hour}
            scheduleMode={useOptimised ? 'optimised' : 'baseline'}
            currentHourlyPoint={currentPoint}
            optimisation={optimisation}
            emergencySnapshot={emergencyResult}
            assets={liveAssets}
            checks={engineeringChecks}
            csvReport={csvReport}
            onApplyUiActions={applyAdvisorUiActions}
            initialPrompt={advisorInitialPrompt}
            onClearInitialPrompt={() => setAdvisorInitialPrompt(null)}
          />
        )}
      </main>
    </div>
  );
}
