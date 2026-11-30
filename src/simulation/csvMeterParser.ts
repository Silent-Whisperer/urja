import type { CsvValidationIssue, CsvValidationReport, MeasuredMeterRecord } from './types';

export const SAMPLE_VALID_METER_CSV = `timestamp,meter_id,kwh_import,kw_demand,pf
2026-10-12T08:00:00+05:30,MTR-HT-01,298.4,310.8,0.96
2026-10-12T09:00:00+05:30,MTR-HT-01,241.0,251.0,0.96
2026-10-12T10:00:00+05:30,MTR-HT-01,196.2,204.4,0.97
2026-10-12T11:00:00+05:30,MTR-HT-01,178.5,185.9,0.97
2026-10-12T12:00:00+05:30,MTR-HT-01,164.0,170.8,0.96
2026-10-12T13:00:00+05:30,MTR-HT-01,171.2,178.3,0.96
2026-10-12T14:00:00+05:30,MTR-HT-01,208.6,217.3,0.96
2026-10-12T15:00:00+05:30,MTR-HT-01,252.0,262.5,0.95`;

export const SAMPLE_FAULTY_METER_CSV = `timestamp,meter_id,kwh_import,kw_demand,pf
2026-10-12T08:00:00+05:30,MTR-HT-01,298.4,310.8,0.96
2026-10-12T08:00:00+05:30,MTR-HT-01,299.1,311.0,0.96
2026-10-12T09:00:00+05:30,MTR-HT-01,241.0,251.0,0.96
2026-10-12T10:00:00+05:30,MTR-HT-01,,204.4,0.97
2026-10-12T11:30:00+05:30,MTR-HT-01,-42.5,185.9,1.18`;

/**
 * Parses and strictly validates industrial smart-meter CSV telemetry.
 * Detects missing values, duplicate timestamps, inconsistent intervals, and invalid electrical readings.
 */
export function parseAndValidateMeterCsv(
  csvText: string,
  fileName = 'meter-upload.csv',
): CsvValidationReport {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const issues: CsvValidationIssue[] = [];
  const records: MeasuredMeterRecord[] = [];

  if (lines.length < 2) {
    issues.push({
      rowNumber: 1,
      severity: 'error',
      code: 'HEADER_ERROR',
      message: 'CSV file must contain a header row and at least one meter reading row.',
    });
    return {
      fileName,
      valid: false,
      totalRows: 0,
      acceptedRows: 0,
      issues,
      records,
      totalImportedKwh: 0,
      peakImportedKw: 0,
    };
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const required = ['timestamp', 'meter_id', 'kwh_import', 'kw_demand', 'pf'];
  const missingCols = required.filter((col) => !headers.includes(col));

  if (missingCols.length > 0) {
    issues.push({
      rowNumber: 1,
      severity: 'error',
      code: 'HEADER_ERROR',
      message: `Missing required columns: ${missingCols.join(', ')}. Expected: ${required.join(', ')}.`,
    });
    return {
      fileName,
      valid: false,
      totalRows: lines.length - 1,
      acceptedRows: 0,
      issues,
      records,
      totalImportedKwh: 0,
      peakImportedKw: 0,
    };
  }

  const idxTs = headers.indexOf('timestamp');
  const idxMeter = headers.indexOf('meter_id');
  const idxKwh = headers.indexOf('kwh_import');
  const idxKw = headers.indexOf('kw_demand');
  const idxPf = headers.indexOf('pf');

  const seenTimestamps = new Set<string>();
  let prevEpochMs: number | null = null;
  let expectedIntervalMs: number | null = null;

  for (let i = 1; i < lines.length; i++) {
    const rowNum = i + 1;
    const cols = lines[i].split(',').map((c) => c.trim());

    const tsRaw = cols[idxTs] ?? '';
    const meterId = cols[idxMeter] ?? '';
    const kwhRaw = cols[idxKwh] ?? '';
    const kwRaw = cols[idxKw] ?? '';
    const pfRaw = cols[idxPf] ?? '';

    if (!tsRaw || !meterId || !kwhRaw || !kwRaw || !pfRaw) {
      issues.push({
        rowNumber: rowNum,
        severity: 'error',
        code: 'MISSING_VALUE',
        message: `Row ${rowNum} contains missing value(s). All 5 columns are mandatory.`,
      });
      continue;
    }

    const parsedDate = Date.parse(tsRaw);
    if (Number.isNaN(parsedDate)) {
      issues.push({
        rowNumber: rowNum,
        severity: 'error',
        code: 'INVALID_READING',
        message: `Row ${rowNum} has invalid ISO timestamp "${tsRaw}".`,
      });
      continue;
    }

    const dupKey = `${meterId}::${parsedDate}`;
    if (seenTimestamps.has(dupKey)) {
      issues.push({
        rowNumber: rowNum,
        severity: 'error',
        code: 'DUPLICATE_TIMESTAMP',
        message: `Row ${rowNum} duplicates timestamp ${tsRaw} for meter ${meterId}.`,
      });
      continue;
    }
    seenTimestamps.add(dupKey);

    if (prevEpochMs !== null) {
      const diffMs = parsedDate - prevEpochMs;
      if (diffMs <= 0) {
        issues.push({
          rowNumber: rowNum,
          severity: 'error',
          code: 'INCONSISTENT_INTERVAL',
          message: `Row ${rowNum} timestamp (${tsRaw}) is not strictly increasing.`,
        });
      } else if (expectedIntervalMs === null) {
        expectedIntervalMs = diffMs;
      } else if (Math.abs(diffMs - expectedIntervalMs) > 60_000) {
        const expMin = Math.round(expectedIntervalMs / 60_000);
        const gotMin = Math.round(diffMs / 60_000);
        issues.push({
          rowNumber: rowNum,
          severity: 'error',
          code: 'INCONSISTENT_INTERVAL',
          message: `Row ${rowNum} interval mismatch: expected ${expMin} min cadence, found ${gotMin} min.`,
        });
      }
    }
    prevEpochMs = parsedDate;

    const kwhImport = Number(kwhRaw);
    const kwDemand = Number(kwRaw);
    const pf = Number(pfRaw);

    if (
      !Number.isFinite(kwhImport) ||
      !Number.isFinite(kwDemand) ||
      !Number.isFinite(pf) ||
      kwhImport < 0 ||
      kwDemand < 0 ||
      pf <= 0 ||
      pf > 1
    ) {
      issues.push({
        rowNumber: rowNum,
        severity: 'error',
        code: 'INVALID_READING',
        message: `Row ${rowNum} invalid reading (kWh=${kwhRaw}, kW=${kwRaw}, PF=${pfRaw}; requires non-negative power & 0 < PF ≤ 1.0).`,
      });
      continue;
    }

    const dtObj = new Date(parsedDate);
    records.push({
      timestamp: tsRaw,
      hour: dtObj.getHours(),
      meterId,
      kwhImport,
      kwDemand,
      pf,
    });
  }

  const hasErrors = issues.some((iss) => iss.severity === 'error');
  const totalImportedKwh = Number(records.reduce((s, r) => s + r.kwhImport, 0).toFixed(1));
  const peakImportedKw = Number(
    records.reduce((m, r) => Math.max(m, r.kwDemand), 0).toFixed(1),
  );

  return {
    fileName,
    valid: !hasErrors && records.length > 0,
    totalRows: lines.length - 1,
    acceptedRows: records.length,
    issues,
    records,
    totalImportedKwh,
    peakImportedKw,
  };
}

/**
 * Aggregates validated smart-meter CSV records into a 24-hour measured demand profile (kW)
 * and plant-wide average power factor for direct ingestion by the optimisation engine.
 */
export function buildMeasuredHourlyBaseline(report: CsvValidationReport | null): {
  hourlyLoadKw: Array<number | null>;
  avgPf: number;
  coveredHours: number;
} | null {
  if (!report || !report.valid || report.records.length === 0) return null;

  const sums = Array.from({ length: 24 }, () => ({ kw: 0, pf: 0, count: 0 }));
  let totalPf = 0;

  for (const rec of report.records) {
    const h = ((rec.hour % 24) + 24) % 24;
    sums[h].kw += rec.kwDemand;
    sums[h].pf += rec.pf;
    sums[h].count += 1;
    totalPf += rec.pf;
  }

  const hourlyLoadKw = sums.map((s) =>
    s.count > 0 ? Number((s.kw / s.count).toFixed(1)) : null,
  );
  const coveredHours = sums.filter((s) => s.count > 0).length;
  const avgPf = Number((totalPf / report.records.length).toFixed(3));

  return { hourlyLoadKw, avgPf, coveredHours };
}
