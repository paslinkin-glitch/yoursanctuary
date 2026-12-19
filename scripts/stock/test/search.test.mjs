import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { searchStock } from '../src/search.mjs';
import { evaluateCandidate } from '../src/filters.mjs';
import { reportCsv, flattenReportRows, writeReport } from '../src/report.mjs';
import { fakeSource } from './helpers.mjs';

function candidate(overrides = {}) {
  return {
    title: 'Mist forest',
    description: 'Real footage.',
    tags: [],
    author: 'Creator',
    directUrl: 'https://cdn.example.test/clip.mp4',
    pageUrl: 'https://example.test/clip',
    width: 1080,
    height: 1920,
    durationSeconds: 12,
    sizeBytes: 10 * 1024 * 1024,
    variant: 'source',
    license: {
      name: 'CC BY 4.0',
      url: 'https://creativecommons.org/licenses/by/4.0/',
    },
    ...overrides,
  };
}

test('one failing provider does not stop the other providers', async () => {
  const failing = fakeSource('broken', async () => {
    throw new Error('upstream exploded');
  });
  const first = fakeSource('working-a', async () => [candidate({ title: 'A forest' })]);
  const second = fakeSource('working-b', async () => [candidate({
    title: 'B forest',
    directUrl: 'https://cdn.example.test/clip-b.mp4',
  })]);
  const report = await searchStock({
    query: 'forest',
    sources: [failing, first, second],
    probe: null,
    maxSeconds: 30,
    env: {},
  });
  assert.equal(report.stats.errors, 1);
  assert.equal(report.stats.ok, 2);
  assert.equal(report.accepted.length, 2);
  assert.equal(report.providers.find((item) => item.id === 'broken').status, 'error');
  assert.match(report.providers.find((item) => item.id === 'broken').error, /exploded/);
  assert.deepEqual(report.accepted.map((row) => row.title).sort(), ['A forest', 'B forest']);
});

test('api_key providers are skipped without keys and are not called', async () => {
  let called = 0;
  const keyed = fakeSource('keyed', async () => {
    called += 1;
    return [candidate()];
  }, {
    mode: 'api_key',
    requiresEnv: ['STOCK_TEST_KEY'],
  });
  const report = await searchStock({
    query: 'forest',
    sources: [keyed],
    probe: null,
    maxSeconds: 10,
    env: {},
  });
  assert.equal(called, 0);
  assert.equal(report.providers[0].status, 'skipped');
  assert.equal(report.providers[0].reason, 'missing_env:STOCK_TEST_KEY');
  assert.equal(report.stats.ok, 0);
});

test('unknown source ids are reported as skipped instead of being silently ignored', async () => {
  const report = await searchStock({
    query: 'forest',
    sourceIds: ['no-such-source'],
    probe: null,
    maxSeconds: 5,
    env: {},
  });
  assert.equal(report.providers.length, 1);
  assert.equal(report.providers[0].status, 'skipped');
  assert.equal(report.providers[0].reason, 'unknown_source');
});

test('probe runs only after the licence/AI/preview checks and can supply facts', async () => {
  let probes = 0;
  const source = fakeSource('needs-facts', async () => [
    candidate({
      title: 'Unverified vertical',
      width: 0,
      height: 0,
      needsProbe: true,
    }),
    candidate({
      title: 'Unlicensed',
      width: 0,
      height: 0,
      needsProbe: true,
      license: { name: 'CC BY-NC 4.0' },
    }),
  ]);
  const report = await searchStock({
    query: 'forest',
    sources: [source],
    http: {},
    probe: async () => {
      probes += 1;
      return { width: 1080, height: 1920, durationSeconds: 12 };
    },
    maxSeconds: 10,
    env: {},
  });
  assert.equal(probes, 1);
  assert.equal(report.accepted.length, 1);
  assert.equal(report.accepted[0].widthXHeight, '1080x1920');
  assert.equal(report.rejected[0].reason, 'license:license_noncommercial');
});

test('report rows contain provider, URL, dimensions, duration, licence, page and reason', async () => {
  const source = fakeSource('report-source', async () => [
    candidate({ title: 'Good clip' }),
    candidate({
      title: 'Low clip',
      width: 360,
      height: 640,
      directUrl: 'https://cdn.example.test/low.mp4',
    }),
  ]);
  const report = await searchStock({
    query: 'rain',
    sources: [source],
    probe: null,
    maxSeconds: 10,
    env: {},
  });
  const good = report.accepted[0];
  assert.equal(good.provider, 'report-source');
  assert.equal(good.url, 'https://cdn.example.test/clip.mp4');
  assert.equal(good.widthXHeight, '1080x1920');
  assert.equal(good.duration, '12.00s');
  assert.equal(good.license, 'CC BY 4.0');
  assert.equal(good.sourcePage, 'https://example.test/clip');
  assert.equal(good.reason, '');
  assert.equal(report.rejected[0].reason, 'low_resolution:360x640:short_side_360');

  const rows = flattenReportRows(report);
  const csv = reportCsv(rows);
  assert.match(csv, /^provider,title,url,width_x_height,duration_seconds,license,/);
  assert.match(csv, /report-source,Good clip,https:\/\/cdn\.example\.test\/clip\.mp4,1080x1920,12/);
  assert.match(csv, /Low clip,https:\/\/cdn\.example\.test\/low\.mp4,360x640,.*,low_resolution:360x640/);
});

test('the JSON and CSV report can be written and read back', async () => {
  const source = fakeSource('disk-source', async () => [candidate({ title: 'Disk clip' })]);
  const report = await searchStock({
    query: 'disk',
    sources: [source],
    probe: null,
    maxSeconds: 10,
    env: {},
  });
  const dir = await mkdtemp(path.join(tmpdir(), 'ys-stock-report-'));
  try {
    const written = await writeReport(path.join(dir, 'search.json'), report);
    const json = JSON.parse(await readFile(written.json, 'utf8'));
    const csv = await readFile(written.csv, 'utf8');
    assert.equal(json.accepted.length, 1);
    assert.match(csv, /Disk clip/);
    assert.match(csv, /disk-source/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the run budget stops providers that have not started yet', async () => {
  const slow = fakeSource('slow-source', async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    return [];
  });
  const later = fakeSource('later-source', async () => [candidate()]);
  const report = await searchStock({
    query: 'budget',
    sources: [slow, later],
    probe: null,
    maxSeconds: 0.05,
    env: {},
  });
  assert.equal(report.providers[0].status, 'ok');
  assert.equal(report.providers[1].status, 'skipped');
  assert.equal(report.providers[1].reason, 'run_budget_exhausted');
});
