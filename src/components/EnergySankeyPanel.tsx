import { useState } from 'react';
import type { AssetId, HourlyDispatchPoint, ScheduleSummary } from '../simulation/types';
import type { TwinSimulationSnapshot } from './FactoryDigitalTwin3D';

interface Props {
  snapshot: TwinSimulationSnapshot;
  currentPoint: HourlyDispatchPoint;
  hourlySeries: HourlyDispatchPoint[];
  summary: ScheduleSummary;
  selectedAssetId: AssetId;
  onSelectAsset: (id: AssetId) => void;
}

interface FlowNode {
  id: AssetId | 'losses' | 'export';
  selectId?: AssetId;
  label: string;
  kw: number;
  kwh: number;
  color: string;
  y: number;
  h: number;
}

export function EnergySankeyPanel({
  snapshot,
  currentPoint,
  hourlySeries,
  summary,
  selectedAssetId,
  onSelectAsset,
}: Props) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [unitMode, setUnitMode] = useState<'kw' | 'kwh'>('kw');

  const totalLoadKw =
    snapshot.furnaceKw +
    snapshot.cncKw +
    snapshot.compressorsKw +
    snapshot.coolingKw +
    snapshot.evKw;
  const distLossKw = Number((totalLoadKw * 0.012).toFixed(1));
  const bessDisKw = Math.max(0, snapshot.bessPowerKw);
  const bessChgKw = Math.max(0, -snapshot.bessPowerKw);

  const totalSupplyKw = Number(
    (snapshot.gridImportKw + snapshot.solarKw + bessDisKw + snapshot.dgOutputKw).toFixed(1),
  );
  const totalDemandKw = Number(
    (totalLoadKw + bessChgKw + snapshot.solarExportKw + distLossKw).toFixed(1),
  );
  const residualKw = Number((totalSupplyKw - totalDemandKw).toFixed(2));

  const sumAssetKwh = (id: AssetId): number =>
    Math.round(hourlySeries.reduce((sum, pt) => sum + pt.assetPowerKw[id], 0));

  const furnaceDailyKwh = sumAssetKwh('induction_furnace');
  const cncDailyKwh = sumAssetKwh('cnc_line');
  const compressorsDailyKwh = sumAssetKwh('compressors');
  const coolingDailyKwh = sumAssetKwh('cooling_pumps');
  const evDailyKwh = sumAssetKwh('ev_charging');

  const totalSupplyKwh =
    summary.gridImportKwh +
    summary.totalSolarGeneratedKwh +
    summary.bessDischargeKwh +
    summary.dgBackupKwh;
  const totalDemandKwh =
    furnaceDailyKwh +
    cncDailyKwh +
    compressorsDailyKwh +
    coolingDailyKwh +
    evDailyKwh +
    summary.bessChargeKwh +
    summary.solarExportedKwh +
    summary.systemLossesKwh;
  const residualKwh = Math.abs(totalSupplyKwh - totalDemandKwh);

  // Build supply & sink nodes cleanly spaced vertically inside SVG viewBox 0 0 820 310
  const rawSources: Array<Omit<FlowNode, 'y' | 'h'>> = [
    {
      id: 'grid_substation',
      selectId: 'grid_substation',
      label: '11 kV Grid Import',
      kw: snapshot.gridImportKw,
      kwh: summary.gridImportKwh,
      color: '#D97706',
    },
    {
      id: 'rooftop_solar',
      selectId: 'rooftop_solar',
      label: 'Rooftop Solar PV',
      kw: snapshot.solarKw,
      kwh: summary.totalSolarGeneratedKwh,
      color: '#16A34A',
    },
    {
      id: 'bess',
      selectId: 'bess',
      label: 'BESS Discharge',
      kw: bessDisKw,
      kwh: summary.bessDischargeKwh,
      color: '#2563EB',
    },
    {
      id: 'dg_backup',
      selectId: 'dg_backup',
      label: 'DG Backup',
      kw: snapshot.dgOutputKw,
      kwh: summary.dgBackupKwh,
      color: '#DC2626',
    },
  ];

  const rawSinks: Array<Omit<FlowNode, 'y' | 'h'>> = [
    {
      id: 'induction_furnace',
      selectId: 'induction_furnace',
      label: 'Induction Furnace',
      kw: snapshot.furnaceKw,
      kwh: furnaceDailyKwh,
      color: '#0B1526',
    },
    {
      id: 'cnc_line',
      selectId: 'cnc_line',
      label: 'CNC Machining Line',
      kw: snapshot.cncKw,
      kwh: cncDailyKwh,
      color: '#1E293B',
    },
    {
      id: 'compressors',
      selectId: 'compressors',
      label: 'Air Compressors',
      kw: snapshot.compressorsKw,
      kwh: compressorsDailyKwh,
      color: '#334155',
    },
    {
      id: 'cooling_pumps',
      selectId: 'cooling_pumps',
      label: 'Cooling Pumps',
      kw: snapshot.coolingKw,
      kwh: coolingDailyKwh,
      color: '#475569',
    },
    {
      id: 'ev_charging',
      selectId: 'ev_charging',
      label: 'EV Charging Bay',
      kw: snapshot.evKw,
      kwh: evDailyKwh,
      color: '#0D9488',
    },
    {
      id: 'bess',
      selectId: 'bess',
      label: 'BESS Charge',
      kw: bessChgKw,
      kwh: summary.bessChargeKwh,
      color: '#16A34A',
    },
    {
      id: 'export',
      selectId: 'grid_substation',
      label: 'Solar Export',
      kw: snapshot.solarExportKw,
      kwh: summary.solarExportedKwh,
      color: '#15803D',
    },
    {
      id: 'losses',
      label: 'System Losses (1.2%)',
      kw: distLossKw,
      kwh: summary.systemLossesKwh,
      color: '#94A3B8',
    },
  ];

  const layoutStack = (items: Array<Omit<FlowNode, 'y' | 'h'>>, topY: number, maxH: number): FlowNode[] => {
    const gap = 8;
    const totalAvailH = maxH - gap * (items.length - 1);
    const totalMag = Math.max(
      1,
      items.reduce((s, it) => s + (unitMode === 'kw' ? it.kw : it.kwh), 0),
    );
    const minH = 18;
    const rawHeights = items.map((it) => {
      const v = unitMode === 'kw' ? it.kw : it.kwh;
      return Math.max(minH, (v / totalMag) * totalAvailH);
    });
    const sumH = rawHeights.reduce((s, h) => s + h, 0);
    const scale = totalAvailH / sumH;
    let curY = topY;
    return items.map((it, idx) => {
      const h = rawHeights[idx] * scale;
      const node: FlowNode = { ...it, y: curY, h };
      curY += h + gap;
      return node;
    });
  };

  const sourceNodes = layoutStack(rawSources, 18, 274);
  const sinkNodes = layoutStack(rawSinks, 18, 274);

  const busX = 392;
  const busW = 36;
  const busY = 26;
  const busH = 258;

  const totalSourceVal = Math.max(
    1,
    sourceNodes.reduce((s, n) => s + (unitMode === 'kw' ? n.kw : n.kwh), 0),
  );
  const totalSinkVal = Math.max(
    1,
    sinkNodes.reduce((s, n) => s + (unitMode === 'kw' ? n.kw : n.kwh), 0),
  );

  let busLeftCursor = busY;
  let busRightCursor = busY;

  const metricLabel = (n: FlowNode) =>
    unitMode === 'kw'
      ? `${n.kw.toFixed(n.kw % 1 === 0 ? 0 : 1)} kW`
      : `${n.kwh.toLocaleString('en-IN')} kWh`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4" data-testid="energy-sankey-panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Live AC Bus Energy Flow (Sankey Balance)
            </h3>
            <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#15803D]">
              {unitMode === 'kw'
                ? `Δ ${Math.abs(residualKw).toFixed(1)} kW Reconciled`
                : `Δ ${residualKwh} kWh Reconciled`}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Click any supply or load node to focus the 3D twin · {currentPoint.label} IST ({currentPoint.todBand})
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setUnitMode('kw')}
            className={`rounded px-2.5 py-1 font-medium ${
              unitMode === 'kw' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Instant (kW)
          </button>
          <button
            type="button"
            onClick={() => setUnitMode('kwh')}
            className={`rounded px-2.5 py-1 font-medium ${
              unitMode === 'kwh' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            24h Total (kWh)
          </button>
        </div>
      </div>

      <svg
        viewBox="0 0 820 310"
        className="h-auto w-full select-none"
        role="img"
        aria-label="Live factory AC energy flow Sankey diagram"
      >
        {/* Left Sources -> Center Bus Ribbons */}
        {sourceNodes.map((src) => {
          const val = unitMode === 'kw' ? src.kw : src.kwh;
          const shareH = Math.max(2, (val / totalSourceVal) * busH);
          const y1 = src.y + src.h / 2;
          const y2 = busLeftCursor + shareH / 2;
          busLeftCursor += shareH;
          const active = val > 0.2;
          const isHl = hoveredId === `src-${src.id}` || src.selectId === selectedAssetId;

          return (
            <g
              key={`src-${src.id}`}
              onMouseEnter={() => setHoveredId(`src-${src.id}`)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => src.selectId && onSelectAsset(src.selectId)}
              className={src.selectId ? 'cursor-pointer' : ''}
            >
              <path
                d={`M 184 ${y1} C 280 ${y1}, 300 ${y2}, ${busX} ${y2}`}
                fill="none"
                stroke={src.color}
                strokeWidth={active ? Math.max(6, Math.min(28, shareH * 0.92)) : 2.5}
                strokeOpacity={active ? (isHl ? 0.85 : 0.48) : 0.18}
              />
              <rect
                x={12}
                y={src.y}
                width={172}
                height={src.h}
                rx={5}
                fill={src.selectId === selectedAssetId ? '#0B1526' : '#F8FAFC'}
                stroke={isHl ? src.color : '#CBD5E1'}
                strokeWidth={isHl ? 1.6 : 1}
              />
              <rect x={12} y={src.y} width={5} height={src.h} rx={2} fill={src.color} />
              <text
                x={24}
                y={src.y + src.h / 2 + 3.5}
                className={`font-sans text-[11px] font-medium ${
                  src.selectId === selectedAssetId ? 'fill-white' : 'fill-slate-800'
                }`}
              >
                {src.label}
              </text>
              <text
                x={176}
                y={src.y + src.h / 2 + 3.5}
                textAnchor="end"
                className={`font-mono text-[10px] font-semibold ${
                  src.selectId === selectedAssetId ? 'fill-[#4ADE80]' : 'fill-slate-600'
                }`}
              >
                {metricLabel(src)}
              </text>
            </g>
          );
        })}

        {/* Central 415V PCC Bus */}
        <rect x={busX} y={busY} width={busW} height={busH} rx={6} fill="#0B1526" />
        <text
          x={busX + busW / 2}
          y={busY + busH / 2 - 4}
          textAnchor="middle"
          className="fill-white font-sans text-[10px] font-semibold"
        >
          PCC
        </text>
        <text
          x={busX + busW / 2}
          y={busY + busH / 2 + 10}
          textAnchor="middle"
          className="fill-[#4ADE80] font-mono text-[9px] font-semibold"
        >
          {unitMode === 'kw'
            ? `${Math.round(totalSupplyKw)}kW`
            : `${Math.round(summary.totalLoadKwh / 100) / 10}M`}
        </text>

        {/* Center Bus -> Right Sinks Ribbons */}
        {sinkNodes.map((snk) => {
          const val = unitMode === 'kw' ? snk.kw : snk.kwh;
          const shareH = Math.max(2, (val / totalSinkVal) * busH);
          const y1 = busRightCursor + shareH / 2;
          const y2 = snk.y + snk.h / 2;
          busRightCursor += shareH;
          const active = val > 0.2;
          const isHl = hoveredId === `snk-${snk.id}-${snk.label}` || snk.selectId === selectedAssetId;

          return (
            <g
              key={`snk-${snk.id}-${snk.label}`}
              onMouseEnter={() => setHoveredId(`snk-${snk.id}-${snk.label}`)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => snk.selectId && onSelectAsset(snk.selectId)}
              className={snk.selectId ? 'cursor-pointer' : ''}
            >
              <path
                d={`M ${busX + busW} ${y1} C 520 ${y1}, 540 ${y2}, 624 ${y2}`}
                fill="none"
                stroke={snk.color}
                strokeWidth={active ? Math.max(5.5, Math.min(26, shareH * 0.92)) : 2.5}
                strokeOpacity={active ? (isHl ? 0.85 : 0.44) : 0.18}
              />
              <rect
                x={624}
                y={snk.y}
                width={184}
                height={snk.h}
                rx={5}
                fill={snk.selectId === selectedAssetId ? '#0B1526' : '#F8FAFC'}
                stroke={isHl ? snk.color : '#CBD5E1'}
                strokeWidth={isHl ? 1.6 : 1}
              />
              <rect x={803} y={snk.y} width={5} height={snk.h} rx={2} fill={snk.color} />
              <text
                x={632}
                y={snk.y + snk.h / 2 + 3.5}
                className={`font-sans text-[11px] font-medium ${
                  snk.selectId === selectedAssetId ? 'fill-white' : 'fill-slate-800'
                }`}
              >
                {snk.label}
              </text>
              <text
                x={795}
                y={snk.y + snk.h / 2 + 3.5}
                textAnchor="end"
                className={`font-mono text-[10px] font-semibold ${
                  snk.selectId === selectedAssetId ? 'fill-[#4ADE80]' : 'fill-slate-600'
                }`}
              >
                {metricLabel(snk)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
