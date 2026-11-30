import { useState, type ChangeEvent } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Upload } from 'lucide-react';
import {
  SAMPLE_FAULTY_METER_CSV,
  SAMPLE_VALID_METER_CSV,
  parseAndValidateMeterCsv,
} from '../simulation/csvMeterParser';
import type {
  CsvValidationReport,
  DataProvenanceTag,
  EngineeringCheck,
  TariffProfile,
} from '../simulation/types';

interface Props {
  checks: EngineeringCheck[];
  tariff: TariffProfile;
  csvReport: CsvValidationReport | null;
  onImportCsvReport: (report: CsvValidationReport | null) => void;
  onAnalyzeCsvWithAi?: (report: CsvValidationReport) => void;
}

const PROVENANCE_COLORS: Record<DataProvenanceTag, string> = {
  Measured: 'border-emerald-200 bg-emerald-50 text-[#15803D]',
  External: 'border-blue-200 bg-blue-50 text-[#2563EB]',
  Simulated: 'border-amber-200 bg-amber-50 text-[#B45309]',
  Derived: 'border-slate-200 bg-slate-100 text-slate-700',
};

export function ProvenanceValidationPanel({
  checks,
  tariff,
  csvReport,
  onImportCsvReport,
  onAnalyzeCsvWithAi,
}: Props) {
  const [rawCsvPreview, setRawCsvPreview] = useState<string>('');

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawCsvPreview(text);
    onImportCsvReport(parseAndValidateMeterCsv(text, file.name));
  };

  const runSample = (csvText: string, name: string) => {
    setRawCsvPreview(csvText);
    onImportCsvReport(parseAndValidateMeterCsv(csvText, name));
  };

  const provenanceRows: Array<{
    kpi: string;
    tag: DataProvenanceTag;
    source: string;
    units: string;
    assumptions: string;
  }> = [
    {
      kpi: 'MPERC HV-3.1 Energy & Demand Slabs',
      tag: tariff.verificationStatus === 'Verified Official Order' ? 'External' : 'Derived',
      source: `${tariff.officialSource} (${tariff.validityPeriod})`,
      units: '₹/kWh, ₹/kVA/mo',
      assumptions: 'ToD applies strictly to energy charges; 75% contract demand billing floor.',
    },
    {
      kpi: 'Grid Carbon Intensity',
      tag: 'External',
      source: `${tariff.ceaBaselineSource} — ${tariff.ceaBaselineVersion}`,
      units: 'kg CO₂/kWh (0.710)',
      assumptions: 'Applied exclusively to net grid import + DG fuel generation; zero PV/BESS double-counting.',
    },
    {
      kpi: 'Factory Equipment Demand & Solar Profile',
      tag: csvReport?.valid ? 'Measured' : 'Simulated',
      source: csvReport?.valid
        ? `Imported CSV (${csvReport.fileName})`
        : 'Malwa Plateau Clear-Sky PV & Pithampur Foundry Shift Model',
      units: 'kW, kWh, kVA',
      assumptions: '1.2% transformer/busbar loss, 92% BESS RTE, Furnace->Cooling & CNC->Compressor interlocks.',
    },
    {
      kpi: 'Projected Monthly Savings & Autonomy',
      tag: 'Derived',
      source: '24-hour DP Optimiser & Physics Resilience Solver',
      units: '₹/mo, min, hrs',
      assumptions: '26 operating days/mo, identical baseline/optimised kWh work output, cyclic BESS SoC.',
    },
  ];

  const passCount = checks.filter((c) => c.status === 'PASS').length;
  const warnCount = checks.filter((c) => c.status === 'WARNING').length;
  const failCount = checks.filter((c) => c.status === 'FAILED').length;

  return (
    <div className="space-y-6" data-testid="provenance-validation-panel">
      {/* 1. Engineering Validation Checks */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Live Engineering Validation &amp; Physics Audit
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Continuous verification of AC bus energy conservation, PCS limits, 466 kW autonomy physics, and production parity.
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs font-semibold">
            <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[#15803D]">
              {passCount} PASS
            </span>
            {warnCount > 0 && (
              <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[#B45309]">
                {warnCount} WARNING
              </span>
            )}
            {failCount > 0 && (
              <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[#DC2626]">
                {failCount} FAILED
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {checks.map((chk) => {
            const badgeCls =
              chk.status === 'PASS'
                ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                : chk.status === 'WARNING'
                  ? 'border-amber-200 bg-amber-50 text-[#B45309]'
                  : 'border-red-200 bg-red-50 text-[#DC2626]';
            const Icon =
              chk.status === 'PASS'
                ? CheckCircle2
                : chk.status === 'WARNING'
                  ? AlertTriangle
                  : XCircle;

            return (
              <div
                key={chk.id}
                data-testid={`validation-check-${chk.id}`}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">{chk.category}</div>
                    <div className="font-display text-xs font-semibold text-slate-900">{chk.title}</div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${badgeCls}`}
                  >
                    <Icon className="h-3 w-3" />
                    {chk.status}
                  </span>
                </div>
                <div className="mt-2 font-mono text-[11px] font-medium text-slate-800">
                  {chk.measuredValue}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">Rule: {chk.expectedRule}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{chk.details}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Data Provenance Matrix & CSV Smart Meter Import */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Data Provenance, Sources &amp; Methodology
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Explicit distinction between measured meter imports, external regulatory datasets, simulated plant curves, and derived KPIs.
          </p>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2">Dataset / KPI</th>
                  <th className="px-2 py-2">Tag</th>
                  <th className="px-2 py-2">Source &amp; Version</th>
                  <th className="py-2 pl-2">Key Assumptions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {provenanceRows.map((row) => (
                  <tr key={row.kpi}>
                    <td className="py-2.5 pr-2 font-medium text-slate-900">{row.kpi}</td>
                    <td className="px-2 py-2.5">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${PROVENANCE_COLORS[row.tag]}`}
                      >
                        {row.tag}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-slate-700">{row.source}</td>
                    <td className="py-2.5 pl-2 text-slate-600">{row.assumptions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* CSV Meter Import & Validation */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Smart Meter CSV Import &amp; Validation
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Columns: <span className="font-mono">timestamp, meter_id, kwh_import, kw_demand, pf</span>. Checks missing fields, duplicates, cadence gaps, and invalid values.
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0B1526] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Meter CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              data-testid="csv-sample-valid-btn"
              onClick={() => runSample(SAMPLE_VALID_METER_CSV, 'pithampur-ht-valid.csv')}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Load Valid Sample
            </button>
            <button
              type="button"
              data-testid="csv-sample-faulty-btn"
              onClick={() => runSample(SAMPLE_FAULTY_METER_CSV, 'pithampur-ht-faulty.csv')}
              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              Test Faulty CSV
            </button>
          </div>

          {csvReport && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs" data-testid="csv-validation-result">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900">{csvReport.fileName}</span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    csvReport.valid
                      ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                      : 'border-red-200 bg-red-50 text-[#DC2626]'
                  }`}
                >
                  {csvReport.valid ? 'VALIDATED (MEASURED)' : `${csvReport.issues.length} ERRORS FOUND`}
                </span>
              </div>
              <div className="mt-2 font-mono text-[11px] text-slate-700 tabular-nums">
                Accepted {csvReport.acceptedRows}/{csvReport.totalRows} rows · {csvReport.totalImportedKwh} kWh · Peak {csvReport.peakImportedKw} kW
              </div>

              {csvReport.issues.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-[11px] text-[#991B1B]">
                  {csvReport.issues.map((iss, idx) => (
                    <li key={idx}>
                      <span className="font-mono font-semibold">[{iss.code}]</span> {iss.message}
                    </li>
                  ))}
                </ul>
              )}

              {onAnalyzeCsvWithAi && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2.5">
                  <button
                    type="button"
                    onClick={() => onAnalyzeCsvWithAi(csvReport)}
                    className="rounded-lg bg-[#0B1526] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-slate-800"
                  >
                    {csvReport.valid
                      ? 'Audit Measured Load & Savings with AI'
                      : 'Diagnose Meter Anomalies with AI'}
                  </button>
                  {csvReport.valid && (
                    <span className="text-[11px] font-medium text-[#15803D]">
                      Active in 24h Optimiser &amp; Substation Telemetry
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {!csvReport && rawCsvPreview === '' && (
            <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50/50 p-3 text-[11px] text-slate-500">
              No meter CSV uploaded yet. All telemetry currently runs in <span className="font-semibold text-slate-700">Simulated</span> mode until valid meter telemetry is imported.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
