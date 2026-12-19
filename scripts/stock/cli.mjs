#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { searchStock } from './src/search.mjs';
import { createFfprobe } from './src/probe.mjs';
import { writeReport } from './src/report.mjs';
import { SOURCES } from './src/registry.mjs';

const HELP = `Usage:
  node scripts/stock/cli.mjs search --query "fog forest" [options]

Options:
  --provider ID[,ID]       Limit providers (default: all, including keyless sources).
  --limit N                Results requested from each provider (default: 6).
  --min-short-side N       Minimum short side before download (default: 540).
  --preferred-short-side N Preferred short side, recorded as quality tier (default: 720).
  --min-duration S         Minimum duration in seconds (default: 3).
  --max-mb N               Maximum source size when the provider exposes it (default: 300).
  --allow-landscape        Disable the Reels portrait requirement.
  --max-seconds N          Total run budget (default: 90).
  --no-probe               Do not call ffprobe for missing dimensions/duration.
  --ffprobe PATH           Path to ffprobe.
  --report PATH.json       Write JSON and sibling CSV.
  --json                   Print the complete report to stdout.
  --help                   Show this help.

Providers:
${SOURCES.map((source) => `  ${source.id.padEnd(16)} ${source.name}`).join('\n')}
`;

function splitProviders(values) {
  const ids = [];
  for (const value of values || []) {
    for (const id of String(value).split(',')) {
      const clean = id.trim();
      if (clean) ids.push(clean);
    }
  }
  return [...new Set(ids)];
}

function printSummary(report) {
  console.log(`Query: ${report.query}`);
  console.log(`Elapsed: ${(report.elapsedMs / 1000).toFixed(1)}s | limit ${report.maxSeconds}s | accepted ${report.stats.accepted} | rejected ${report.stats.rejected}`);
  console.log('Providers:');
  for (const provider of report.providers) {
    const detail = provider.status === 'ok'
      ? `found=${provider.found} accepted=${provider.accepted} rejected=${provider.rejected}`
      : provider.reason || provider.error;
    console.log(`  ${provider.id.padEnd(16)} ${provider.status.padEnd(8)} ${detail}`);
  }
  console.log(`Accepted (${report.accepted.length}):`);
  for (const row of report.accepted) {
    console.log(`  [${row.qualityTier}] ${row.provider} ${row.widthXHeight} ${row.duration} ${row.license} ${row.sourcePage}`);
  }
  if (report.rejected.length) {
    console.log(`Rejected (${report.rejected.length}):`);
    for (const row of report.rejected.slice(0, 20)) {
      console.log(`  ${row.provider} ${row.widthXHeight} ${row.duration} ${row.reason}`);
    }
    if (report.rejected.length > 20) console.log(`  ... ${report.rejected.length - 20} more in the report`);
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      query: { type: 'string', short: 'q' },
      provider: { type: 'string', multiple: true },
      limit: { type: 'string', default: '6' },
      'min-short-side': { type: 'string', default: '540' },
      'preferred-short-side': { type: 'string', default: '720' },
      'min-duration': { type: 'string', default: '3' },
      'max-mb': { type: 'string', default: '300' },
      'allow-landscape': { type: 'boolean', default: false },
      'max-seconds': { type: 'string', default: '90' },
      'no-probe': { type: 'boolean', default: false },
      ffprobe: { type: 'string' },
      report: { type: 'string' },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help || positionals[0] === 'help') {
    process.stdout.write(HELP);
    return;
  }
  if (positionals[0] && positionals[0] !== 'search') {
    throw new Error(`unknown command: ${positionals[0]}`);
  }
  if (!values.query) throw new Error('--query is required');

  const sourceIds = splitProviders(values.provider);
  const probe = values['no-probe']
    ? null
    : createFfprobe(values.ffprobe ? { ffprobePath: values.ffprobe } : {});
  const report = await searchStock({
    query: values.query,
    sourceIds,
    limit: Number(values.limit),
    filters: {
      minShortSide: Number(values['min-short-side']),
      preferredShortSide: Number(values['preferred-short-side']),
      minDurationSeconds: Number(values['min-duration']),
      requirePortrait: !values['allow-landscape'],
      maxSourceBytes: Number(values['max-mb']) * 1024 * 1024,
    },
    maxSeconds: Number(values['max-seconds']),
    probe,
    warn: (message) => console.error(`warning: ${message}`),
  });

  if (values.report) {
    const reportPath = path.resolve(values.report);
    await mkdir(path.dirname(reportPath), { recursive: true });
    const written = await writeReport(reportPath, report);
    console.error(`report: ${written.json}`);
    console.error(`csv:    ${written.csv}`);
  }
  if (values.json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    printSummary(report);
  }
  if (report.stats.ok === 0 && report.stats.errors > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`stock search failed: ${error.message}`);
  process.exitCode = 1;
});
