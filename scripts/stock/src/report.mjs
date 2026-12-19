import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { widthXHeight } from './filters.mjs';

export const REPORT_COLUMNS = [
  'provider',
  'title',
  'url',
  'width_x_height',
  'duration_seconds',
  'license',
  'license_url',
  'source_page',
  'author',
  'accepted',
  'reason',
  'quality_tier',
  'variant',
  'size_bytes',
];

export function reportRow(candidate, decision, source, extra = {}) {
  const duration = Number(candidate.durationSeconds) || 0;
  return {
    provider: source.id,
    providerName: source.name,
    id: String(candidate.id || ''),
    title: String(candidate.title || ''),
    url: String(candidate.directUrl || ''),
    width: Number(candidate.width) || 0,
    height: Number(candidate.height) || 0,
    widthXHeight: widthXHeight(candidate.width, candidate.height),
    durationSeconds: duration,
    duration: duration ? `${duration.toFixed(2)}s` : 'unknown',
    license: decision.license?.label || decision.license?.name || '',
    licenseUrl: decision.license?.url || '',
    licenseCommercial: Boolean(decision.license?.commercial),
    licenseAdaptation: Boolean(decision.license?.adaptation),
    licenseObligations: decision.license?.obligations || [],
    licenseNotes: decision.license?.notes || '',
    sourcePage: String(candidate.pageUrl || ''),
    author: String(candidate.author || ''),
    description: String(candidate.description || ''),
    tags: Array.isArray(candidate.tags) ? candidate.tags.join(', ') : String(candidate.tags || ''),
    aiGenerated: Boolean(candidate.aiGenerated),
    originVerified: Boolean(candidate.originVerified),
    capturedAt: String(candidate.capturedAt || ''),
    accepted: Boolean(decision.accepted),
    reason: decision.accepted ? '' : String(decision.reason || ''),
    qualityTier: decision.qualityTier || 'unknown',
    score: Number(decision.score) || 0,
    aiSignal: decision.aiSignal || '',
    previewSignal: decision.previewSignal || '',
    variant: String(candidate.variant || ''),
    sizeBytes: Number(candidate.sizeBytes) || 0,
    ...extra,
  };
}

function csvCell(value) {
  if (Array.isArray(value)) value = value.join('; ');
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function reportCsv(rows) {
  const lines = [REPORT_COLUMNS.join(',')];
  for (const row of rows) {
    lines.push(REPORT_COLUMNS.map((column) => {
      if (column === 'width_x_height') return csvCell(row.widthXHeight);
      if (column === 'duration_seconds') return csvCell(row.durationSeconds);
      if (column === 'license_url') return csvCell(row.licenseUrl);
      if (column === 'source_page') return csvCell(row.sourcePage);
      if (column === 'accepted') return csvCell(row.accepted ? 'yes' : 'no');
      return csvCell(row[column]);
    }).join(','));
  }
  return lines.join('\n') + '\n';
}

export function flattenReportRows(report) {
  return [...(report.accepted || []), ...(report.rejected || [])];
}

export async function writeReport(filePath, report) {
  const resolved = path.resolve(filePath);
  await mkdir(path.dirname(resolved), { recursive: true });
  await writeFile(resolved, JSON.stringify(report, null, 2) + '\n', 'utf8');
  const csvPath = resolved.replace(/\.json$/i, '') + '.csv';
  await writeFile(csvPath, reportCsv(flattenReportRows(report)), 'utf8');
  return { json: resolved, csv: csvPath };
}
