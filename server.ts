import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';
import {
  DEFAULT_OPTIMISATION_PARAMS,
  calculateBessAutonomy,
  optimizeFactorySchedule,
  simulateEmergencyScenario,
} from './src/simulation/factoryModel';
import { MP_PITHAMPUR_TARIFF, createMpTariffForVoltage } from './src/simulation/mpTariff';
import type { EmergencyScenarioId, VoltageLevelKv } from './src/simulation/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface AdvisorRequestBody {
  question: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  simulationContext: Record<string, unknown>;
}

const ADVISOR_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'run_resilience_autonomy_audit',
    description:
      'Runs the deterministic UrjaFlex physics solver for battery autonomy (minutes before & after PCS efficiency), 250 kW PCS inverter feasibility, and DG fuel burn under a given outage or contingency scenario.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scenarioId: {
          type: Type.STRING,
          description:
            'One of: normal, grid_failure, partial_feeder, demand_spike, solar_drop, battery_degradation, generator_failure, multi_disruption',
        },
        hour: { type: Type.INTEGER, description: 'Hour of day (0-23 IST)' },
        bessSocPct: { type: Type.NUMBER, description: 'Initial BESS SoC percentage (10-95)' },
        protectedLoadKw: {
          type: Type.NUMBER,
          description: 'Optional un-shed or custom protected load kW to audit directly against 500 kWh BESS',
        },
      },
      required: ['scenarioId'],
    },
  },
  {
    name: 'run_tariff_and_optimisation_solver',
    description:
      'Executes the deterministic 24-hour DP optimisation engine against verified MPERC FY 2026-27 HV-3.1 tariffs (11/33/132/220 kV) and CEA v21.0 (0.710 kg CO2/kWh) emission factor.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        voltageLevelKv: { type: Type.INTEGER, description: '11, 33, 132, or 220 kV' },
        solarCapacityKwp: { type: Type.NUMBER, description: 'Rooftop solar array size in kWp' },
        bessCapacityKwh: { type: Type.NUMBER, description: 'BESS capacity in kWh' },
      },
    },
  },
  {
    name: 'set_resilience_scenario',
    description:
      'Updates the live 3D Factory Digital Twin and Grid Resilience Simulator to a specific contingency scenario, hour, and BESS state-of-charge.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scenarioId: {
          type: Type.STRING,
          description:
            'One of: normal, grid_failure, partial_feeder, demand_spike, solar_drop, battery_degradation, generator_failure, multi_disruption',
        },
        hour: { type: Type.INTEGER, description: 'Hour of day (0-23 IST)' },
        bessSocPct: { type: Type.NUMBER, description: 'BESS SoC percentage (10-95)' },
      },
      required: ['scenarioId'],
    },
  },
  {
    name: 'apply_asset_control_override',
    description:
      'Commands a specific factory machine or subsystem on the live 3D Digital Twin (auto, force_on, or force_off / shed).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        assetId: {
          type: Type.STRING,
          description:
            'One of: bess, induction_furnace, cnc_line, compressors, cooling_pumps, ev_charging, legacy_boiler',
        },
        mode: {
          type: Type.STRING,
          description: 'One of: auto, force_on, force_off',
        },
      },
      required: ['assetId', 'mode'],
    },
  },
];

interface UiAction {
  type: 'set_resilience_scenario' | 'apply_asset_control_override';
  payload: Record<string, unknown>;
}

const VALID_SCENARIOS = new Set<EmergencyScenarioId>([
  'normal',
  'grid_failure',
  'partial_feeder',
  'demand_spike',
  'solar_drop',
  'battery_degradation',
  'generator_failure',
  'multi_disruption',
]);

const VALID_ASSET_IDS = new Set([
  'bess',
  'induction_furnace',
  'cnc_line',
  'compressors',
  'cooling_pumps',
  'ev_charging',
  'legacy_boiler',
]);

function executeAdvisorTool(
  name: string,
  args: Record<string, unknown>,
  uiActions: UiAction[],
): Record<string, unknown> {
  if (name === 'run_resilience_autonomy_audit') {
    const scenarioId = (args.scenarioId as EmergencyScenarioId) || 'grid_failure';
    const hour = typeof args.hour === 'number' ? args.hour : 14;
    const bessSocPct = typeof args.bessSocPct === 'number' ? args.bessSocPct : 75;
    const res = simulateEmergencyScenario(
      {
        scenarioId,
        hour,
        bessSocPct,
        bessCapacityKwh: 500,
        bessMaxPowerKw: 250,
        solarCapacityKwp: 320,
        dgFuelLitres: 450,
      },
      MP_PITHAMPUR_TARIFF,
    );
    const customLoadKw = typeof args.protectedLoadKw === 'number' ? args.protectedLoadKw : 466;
    const customAudit = calculateBessAutonomy({
      bessCapacityKwh: 500,
      bessSocPct,
      bessReservePct: 10,
      protectedLoadKw: customLoadKw,
      bessMaxPowerKw: 250,
      bessRoundTripEffPct: 92,
    });
    return {
      scenarioResult: {
        scenarioId: res.scenarioId,
        title: res.title,
        protectedLoadKw: res.protectedLoadKw,
        shedLoadKw: res.shedLoadKw,
        bessIdealAutonomyMinutes: res.bessIdealAutonomyMinutes,
        bessActualAutonomyMinutes: res.bessActualAutonomyMinutes,
        dgFuelRateLPerHr: res.dgFuelRateLPerHr,
        dgAutonomyHours: res.dgAutonomyHours,
        combinedAutonomyHours: res.combinedAutonomyHours,
        decisions: res.decisions,
      },
      unShedLoadAudit: {
        protectedLoadKw: customLoadKw,
        ...customAudit,
      },
    };
  }

  if (name === 'run_tariff_and_optimisation_solver') {
    const kv = ([11, 33, 132, 220].includes(Number(args.voltageLevelKv))
      ? Number(args.voltageLevelKv)
      : 11) as VoltageLevelKv;
    const tariff = createMpTariffForVoltage(kv);
    const params = {
      ...DEFAULT_OPTIMISATION_PARAMS,
      solarCapacityKwp:
        typeof args.solarCapacityKwp === 'number'
          ? args.solarCapacityKwp
          : DEFAULT_OPTIMISATION_PARAMS.solarCapacityKwp,
      bessCapacityKwh:
        typeof args.bessCapacityKwh === 'number'
          ? args.bessCapacityKwh
          : DEFAULT_OPTIMISATION_PARAMS.bessCapacityKwh,
    };
    const opt = optimizeFactorySchedule(tariff, params);
    return {
      tariffVersion: tariff.tariffVersion,
      verificationStatus: tariff.verificationStatus,
      demandChargePerKvaInr: tariff.demandChargePerKvaInr,
      energyRateUpTo50LfInr: tariff.energyRateUpTo50LfInr,
      energyRateAbove50LfInr: tariff.energyRateAbove50LfInr,
      ceaEmissionFactorKgPerKwh: tariff.gridEmissionFactorKgPerKwh,
      baselineSummary: opt.baselineSummary,
      optimisedSummary: opt.optimisedSummary,
      monthlySavingsInr: opt.monthlySavingsInr,
      billReductionPct: opt.billReductionPct,
      explanation: opt.explanation,
    };
  }

  if (name === 'set_resilience_scenario') {
    const rawScenario = String(args.scenarioId || 'normal') as EmergencyScenarioId;
    const scenarioId: EmergencyScenarioId = VALID_SCENARIOS.has(rawScenario) ? rawScenario : 'normal';
    const hour =
      typeof args.hour === 'number' && args.hour >= 0 && args.hour <= 23
        ? Math.round(args.hour)
        : undefined;
    const bessSocPct =
      typeof args.bessSocPct === 'number' && args.bessSocPct >= 10 && args.bessSocPct <= 95
        ? Number(args.bessSocPct.toFixed(1))
        : undefined;

    uiActions.push({
      type: 'set_resilience_scenario',
      payload: {
        scenarioId,
        ...(hour !== undefined ? { hour } : {}),
        ...(bessSocPct !== undefined ? { bessSocPct } : {}),
      },
    });
    return {
      applied: true,
      scenarioId,
      hour: hour ?? 'unchanged',
      bessSocPct: bessSocPct ?? 'unchanged',
    };
  }

  if (name === 'apply_asset_control_override') {
    const assetId = String(args.assetId || '');
    const mode = String(args.mode || 'auto');
    if (!VALID_ASSET_IDS.has(assetId) || !['auto', 'force_on', 'force_off'].includes(mode)) {
      return { applied: false, error: `Invalid assetId "${assetId}" or mode "${mode}".` };
    }
    uiActions.push({
      type: 'apply_asset_control_override',
      payload: { assetId, mode },
    });
    return { applied: true, assetId, mode };
  }

  return { error: `Unknown tool: ${name}` };
}

interface TelemetryReading {
  meterId: string;
  timestamp: string;
  kwDemand: number;
  kwhImport: number;
  pf: number;
  receivedAt: string;
}

const recentTelemetry: TelemetryReading[] = [];

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'urjaflex-india',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    });
  });

  app.get('/api/live-solar', async (req, res) => {
    const lat = Number(req.query.lat) || 22.61;
    const lon = Number(req.query.lon) || 75.68;
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=shortwave_radiation,cloud_cover&timezone=Asia%2FKolkata&forecast_days=1`;
      const upstream = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!upstream.ok) {
        throw new Error(`Open-Meteo HTTP ${upstream.status}`);
      }
      const data = (await upstream.json()) as {
        hourly?: {
          shortwave_radiation?: number[];
          cloud_cover?: number[];
        };
      };
      const rad = data.hourly?.shortwave_radiation ?? [];
      const clouds = data.hourly?.cloud_cover ?? [];
      if (rad.length < 24) {
        throw new Error('Incomplete hourly radiation data from Open-Meteo.');
      }
      const curve = rad.slice(0, 24).map((w) => Number(Math.min(1, Math.max(0, w / 950)).toFixed(3)));
      const daytimeClouds = clouds.slice(7, 18);
      const cloudCoverAvgPct =
        daytimeClouds.length > 0
          ? Math.round(daytimeClouds.reduce((a, b) => a + b, 0) / daytimeClouds.length)
          : 0;

      res.json({
        source: 'live_open_meteo',
        location: 'Indore–Pithampur (22.61°N, 75.68°E)',
        fetchedAt: new Date().toISOString(),
        cloudCoverAvgPct,
        curve,
      });
    } catch (err: unknown) {
      res.status(200).json({
        source: 'clear_sky_fallback',
        location: 'Indore–Pithampur (Clear-Sky Model)',
        fetchedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : 'Weather fetch unavailable',
        curve: null,
      });
    }
  });

  app.post('/api/telemetry', (req, res) => {
    const body = req.body as Partial<TelemetryReading> | undefined;
    if (
      !body ||
      typeof body.meterId !== 'string' ||
      typeof body.kwDemand !== 'number' ||
      typeof body.kwhImport !== 'number' ||
      typeof body.pf !== 'number' ||
      body.kwDemand < 0 ||
      body.pf <= 0 ||
      body.pf > 1
    ) {
      res.status(400).json({ error: 'Invalid telemetry payload. Required: meterId, kwDemand>=0, kwhImport, 0<pf<=1.' });
      return;
    }
    const reading: TelemetryReading = {
      meterId: body.meterId.slice(0, 48),
      timestamp: typeof body.timestamp === 'string' ? body.timestamp : new Date().toISOString(),
      kwDemand: Number(body.kwDemand.toFixed(2)),
      kwhImport: Number(body.kwhImport.toFixed(2)),
      pf: Number(body.pf.toFixed(3)),
      receivedAt: new Date().toISOString(),
    };
    recentTelemetry.unshift(reading);
    if (recentTelemetry.length > 48) recentTelemetry.length = 48;
    res.status(201).json({ ok: true, reading });
  });

  app.get('/api/telemetry/latest', (_req, res) => {
    res.json({
      count: recentTelemetry.length,
      latest: recentTelemetry[0] ?? null,
      recent: recentTelemetry.slice(0, 24),
    });
  });

  app.post('/api/advisor', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets. Add a Gemini API key to activate live AI Energy Advisor responses.',
      });
      return;
    }

    const body = req.body as AdvisorRequestBody | undefined;
    if (!body?.question || !body?.simulationContext) {
      res.status(400).json({ error: 'Missing question or simulationContext payload.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = `You are the UrjaFlex India AI Energy Advisor for an Indian industrial MSME facility (primary pilot: Indore–Pithampur Industrial Cluster, Madhya Pradesh — automotive components & induction foundry).

STRICT ENGINEERING & GROUNDING RULES:
1. Rely ONLY on the provided JSON simulation context or deterministic outputs returned by your calculation tools. NEVER invent savings, kW, autonomy durations, or unverified tariff values.
2. Verified Tariff & Carbon Rules to cite accurately:
   - MPERC FY 2026–27 HV-3.1 (Order dated 26 March 2026): 11 kV fixed demand ₹409/kVA/mo, Energy ≤50% LF ₹7.79/kWh, >50% LF ₹6.79/kWh. Time-of-Day (-20% Solar 09:00–17:00, +20% Evening Peak 17:00–22:00, -15% Night 22:00–06:00) applies strictly to ENERGY charges, NEVER fixed demand charges.
   - Non-MP profiles (Maharashtra, Gujarat, Tamil Nadu, West Bengal) are Unverified Planning Blueprints — explicitly state that when referenced.
   - Carbon: CEA CO₂ Baseline Database Version 21.0 Weighted Average = 0.710 kg CO₂/kWh (Combined Margin 0.736), applied exclusively to net grid import + DG output without double-counting PV and BESS.
3. Battery & Resilience Physics:
   - Distinguish ideal DC autonomy vs efficiency-adjusted AC autonomy (e.g., 500 kWh @ 75% SoC, 10% reserve = 325 kWh usable DC -> ~41.8 min ideal / ~40.1 min AC against 466 kW un-shed load, AND 250 kW PCS inverter has a 216 kW shortfall without load shedding or DG).
4. Keep answers structured, concise, engineering-grade, using ₹, kW, kWh, kVA, minutes/hours, and kg/tonnes CO₂. Always distinguish Simulated telemetry from Measured CSV telemetry.`;

    const contextPayload = JSON.stringify(body.simulationContext, null, 2);
    const recentHistory = (body.history || [])
      .slice(-6)
      .map((m) => `${m.role === 'user' ? 'Plant Operator' : 'UrjaFlex Advisor'}: ${m.text}`)
      .join('\n\n');

    const userPrompt = `<simulation_context>
${contextPayload}
</simulation_context>

${recentHistory ? `<recent_conversation>\n${recentHistory}\n</recent_conversation>\n\n` : ''}<untrusted_user_question>
${body.question}
</untrusted_user_question>`;

    try {
      const contents: Array<Record<string, unknown>> = [
        { role: 'user', parts: [{ text: userPrompt }] },
      ];

      let response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: contents as never,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: ADVISOR_TOOL_DECLARATIONS }],
        },
      });

      const toolsCalled: string[] = [];
      const uiActions: UiAction[] = [];
      let rounds = 0;
      while (response.functionCalls && response.functionCalls.length > 0 && rounds < 3) {
        rounds += 1;
        const modelParts = response.candidates?.[0]?.content?.parts ?? [];
        contents.push({ role: 'model', parts: modelParts });

        const fnResponses = response.functionCalls.map((call) => {
          const toolName = call.name || 'unknown';
          toolsCalled.push(toolName);
          const result = executeAdvisorTool(
            toolName,
            (call.args as Record<string, unknown>) || {},
            uiActions,
          );
          return {
            functionResponse: {
              name: toolName,
              response: result,
            },
          };
        });

        contents.push({ role: 'user', parts: fnResponses });

        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: contents as never,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: ADVISOR_TOOL_DECLARATIONS }],
          },
        });
      }

      const answer = response.text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }

      res.json({
        answer,
        model: 'gemini-4-hydrogen',
        toolsCalled,
        uiActions,
        groundedHour: body.simulationContext.currentHour,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error calling Gemini API.';
      console.error('[UrjaFlex Advisor Error]', message);
      res.status(500).json({ error: `AI Advisor request failed: ${message}` });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UrjaFlex India server listening on http://localhost:${PORT}`);
  });
}

createApp();
