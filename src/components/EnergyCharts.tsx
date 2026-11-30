import { useState } from 'react';
import type { AnalyticsBucket, HourlyDispatchPoint } from '../simulation/types';

export function EnergyMixChart({ data }: { data: AnalyticsBucket[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 760;
  const height = 260;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxVal = Math.max(
    100,
    ...data.map((d) => Math.max(d.demandKwh, d.solarKwh, d.gridImportKwh)),
  );
  const yMax = Math.ceil(maxVal / 50) * 50;
  const barStep = innerW / Math.max(1, data.length);
  const barW = Math.max(6, Math.min(26, barStep * 0.56));

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const solarLinePoints = data
    .map((d, i) => {
      const cx = padL + (i + 0.5) * barStep;
      const cy = padT + innerH - (d.solarKwh / yMax) * innerH;
      return `${cx},${cy}`;
    })
    .join(' ');

  const activePoint = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#1E293B]" />
            Factory Demand (kWh)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#D97706]" />
            Grid Import (kWh)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#16A34A]" />
            Solar Generation (kWh)
          </span>
        </div>
        <div className="h-4 font-mono text-[11px] text-slate-700 tabular-nums">
          {activePoint
            ? `${activePoint.label} · Demand ${activePoint.demandKwh} kWh · Solar ${activePoint.solarKwh} kWh · Grid ${activePoint.gridImportKwh} kWh`
            : 'Hover bars for interval telemetry'}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label="Factory energy mix chart"
      >
        {/* Horizontal gridlines */}
        {yTicks.map((val) => {
          const y = padT + innerH - (val / yMax) * innerH;
          return (
            <g key={val}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[10px]"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {data.map((d, i) => {
          const xCenter = padL + (i + 0.5) * barStep;
          const demandH = (d.demandKwh / yMax) * innerH;
          const gridH = (d.gridImportKwh / yMax) * innerH;
          const isHovered = hoverIdx === i;
          const showLabel = data.length <= 12 || i % 3 === 0;

          return (
            <g
              key={d.label}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              {isHovered && (
                <rect
                  x={xCenter - barStep * 0.45}
                  y={padT}
                  width={barStep * 0.9}
                  height={innerH}
                  fill="#F1F5F9"
                />
              )}
              <rect
                x={xCenter - barW / 2}
                y={padT + innerH - demandH}
                width={barW * 0.54}
                height={demandH}
                rx={2}
                fill="#1E293B"
                opacity={isHovered ? 1 : 0.88}
              />
              <rect
                x={xCenter - barW / 2 + barW * 0.56}
                y={padT + innerH - gridH}
                width={barW * 0.44}
                height={gridH}
                rx={2}
                fill="#D97706"
                opacity={isHovered ? 1 : 0.88}
              />
              {showLabel && (
                <text
                  x={xCenter}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-slate-500 font-mono text-[10px]"
                >
                  {d.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Solar overlay polyline */}
        <polyline
          fill="none"
          stroke="#16A34A"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={solarLinePoints}
        />
        {data.map((d, i) => {
          const cx = padL + (i + 0.5) * barStep;
          const cy = padT + innerH - (d.solarKwh / yMax) * innerH;
          return <circle key={d.label} cx={cx} cy={cy} r={hoverIdx === i ? 4.5 : 2.5} fill="#16A34A" />;
        })}
      </svg>
    </div>
  );
}

export function BaselineVsOptimisedChart({
  baseline,
  optimised,
}: {
  baseline: HourlyDispatchPoint[];
  optimised: HourlyDispatchPoint[];
}) {
  const [hoverHour, setHoverHour] = useState<number | null>(null);
  const width = 760;
  const height = 250;
  const padL = 48;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxLoad = Math.max(
    100,
    ...baseline.map((b) => b.totalLoadKw),
    ...optimised.map((o) => o.totalLoadKw),
  );
  const yMax = Math.ceil(maxLoad / 50) * 50;
  const stepX = innerW / 24;

  const toPath = (pts: HourlyDispatchPoint[]) =>
    pts
      .map((p, i) => {
        const x = padL + (i + 0.5) * stepX;
        const y = padT + innerH - (p.totalLoadKw / yMax) * innerH;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

  const solarPeakStartX = padL + 9 * stepX;
  const solarPeakW = 8 * stepX; // 09:00-17:00
  const eveningStartX = padL + 17 * stepX;
  const eveningW = 5 * stepX; // 17:00-22:00

  const bPt = hoverHour !== null ? baseline[hoverHour] : null;
  const oPt = hoverHour !== null ? optimised[hoverHour] : null;

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-500" />
            Baseline Load (kW)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#0B1526]" />
            Optimised Load (kW)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#16A34A]/20" />
            Solar Rebate (-20% ToD)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#DC2626]/15" />
            Evening Peak (+20% ToD)
          </span>
        </div>
        <div className="h-4 font-mono text-[11px] text-slate-700 tabular-nums">
          {bPt && oPt
            ? `${bPt.label} · Base ₹${bPt.hourlyEnergyCostInr} (${bPt.totalLoadKw} kW) → Opt ₹${oPt.hourlyEnergyCostInr} (${oPt.totalLoadKw} kW)`
            : 'Hover 24h timeline to compare ToD shift'}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label="Baseline versus optimised 24-hour demand profile"
      >
        {/* ToD Shaded Zones */}
        <rect x={solarPeakStartX} y={padT} width={solarPeakW} height={innerH} fill="#16A34A" opacity="0.08" />
        <rect x={eveningStartX} y={padT} width={eveningW} height={innerH} fill="#DC2626" opacity="0.08" />

        <text x={solarPeakStartX + solarPeakW / 2} y={padT + 12} textAnchor="middle" className="fill-[#15803D] font-sans text-[10px] font-medium">
          Solar Rebate Window (09:00–17:00)
        </text>
        <text x={eveningStartX + eveningW / 2} y={padT + 12} textAnchor="middle" className="fill-[#B91C1C] font-sans text-[10px] font-medium">
          Peak +20%
        </text>

        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = Math.round(yMax * t);
          const y = padT + innerH - t * innerH;
          return (
            <g key={val}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeWidth="1" />
              <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-slate-500 font-mono text-[10px]">
                {val}
              </text>
            </g>
          );
        })}

        {/* Baseline Dashed Line */}
        <path
          d={toPath(baseline)}
          fill="none"
          stroke="#64748B"
          strokeWidth="2"
          strokeDasharray="5 4"
        />

        {/* Optimised Solid Line */}
        <path
          d={toPath(optimised)}
          fill="none"
          stroke="#0B1526"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* Interactive columns */}
        {optimised.map((pt, i) => {
          const cx = padL + (i + 0.5) * stepX;
          return (
            <g
              key={pt.hour}
              onMouseEnter={() => setHoverHour(i)}
              onMouseLeave={() => setHoverHour(null)}
              className="cursor-pointer"
            >
              <rect x={padL + i * stepX} y={padT} width={stepX} height={innerH} fill="transparent" />
              {hoverHour === i && (
                <line x1={cx} y1={padT} x2={cx} y2={padT + innerH} stroke="#94A3B8" strokeWidth="1" />
              )}
              {i % 3 === 0 && (
                <text x={cx} y={height - 10} textAnchor="middle" className="fill-slate-500 font-mono text-[10px]">
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
