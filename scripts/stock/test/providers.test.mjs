import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCandidate } from '../src/filters.mjs';
import { searchStock } from '../src/search.mjs';
import { SOURCE_BY_ID } from '../src/registry.mjs';
import {
  parseWikimediaSearch,
  search as searchWikimedia,
} from '../src/providers/wikimedia.mjs';
import {
  parseNasaMetadata,
  pickNasaOriginal,
  search as searchNasa,
} from '../src/providers/nasa.mjs';
import {
  pickArchiveFile,
  search as searchArchive,
} from '../src/providers/archive.mjs';
import {
  parseEsaPage,
  search as searchEsa,
} from '../src/providers/esa.mjs';
import { search as searchPexels } from '../src/providers/pexels.mjs';
import { search as searchPixabay } from '../src/providers/pixabay.mjs';
import {
  createFakeHttp,
  fixture,
  fixtureText,
} from './helpers.mjs';

test('Wikimedia: videoinfo parsing keeps licence metadata and strips UTM query', async () => {
  const source = SOURCE_BY_ID.get('wikimedia');
  const payload = await fixture('wikimedia-search.json');
  const found = parseWikimediaSearch(payload, { source, query: 'forest' });
  assert.equal(found.length, 4);

  const good = found[0];
  assert.equal(good.width, 1080);
  assert.equal(good.height, 1920);
  assert.equal(good.durationSeconds, 12.5);
  assert.equal(good.license.name, 'CC BY 4.0');
  assert.equal(good.author, 'Jane Doe');
  assert.equal(good.directUrl, 'https://upload.wikimedia.org/wikipedia/commons/1/1c/Vertical_forest_mist.webm');
  assert.equal(evaluateCandidate(good).accepted, true);

  const ai = evaluateCandidate(found[1]);
  assert.equal(ai.accepted, false);
  assert.match(ai.reason, /^ai_generated/);

  const nc = evaluateCandidate(found[2]);
  assert.equal(nc.accepted, false);
  assert.equal(nc.reason, 'license:license_noncommercial');

  const review = evaluateCandidate(found[3]);
  assert.equal(review.accepted, false);
  assert.equal(review.reason, 'license:license_review_required');

  const http = createFakeHttp({ json: () => payload });
  const limited = await searchWikimedia({ source, query: 'forest', limit: 2, http });
  assert.equal(limited.length, 2);
  assert.match(http.calls[0].url, /prop=videoinfo/);
  assert.match(http.calls[0].url, /filetype%3Avideo/);
});

test('NASA: asset manifest chooses ~orig, metadata supplies dimensions and duration', async () => {
  const source = SOURCE_BY_ID.get('nasa');
  const search = await fixture('nasa-search.json');
  const asset = await fixture('nasa-asset.json');
  const metadata = await fixture('nasa-metadata.json');
  const facts = parseNasaMetadata(metadata);
  assert.equal(facts.width, 1080);
  assert.equal(facts.height, 1920);
  assert.equal(facts.durationSeconds, 12.5);

  assert.match(
    pickNasaOriginal([
      'http://images-assets.nasa.gov/video/VERT_001/VERT_001~preview.mp4',
      'http://images-assets.nasa.gov/video/VERT_001/VERT_001~orig.mov',
      'http://images-assets.nasa.gov/video/VERT_001/VERT_001~orig.mp4',
    ]),
    /~orig\.mp4$/,
  );

  const http = createFakeHttp({
    json(url) {
      if (url.includes('/search?')) return search;
      if (url.includes('/asset/')) return asset;
      if (url.includes('metadata.json')) return metadata;
      throw new Error('unexpected URL ' + url);
    },
    head: () => ({ status: 200, length: 20971520, type: 'video/mp4' }),
  });
  const found = await searchNasa({ source, query: 'vertical aurora', limit: 1, http });
  assert.equal(found.length, 1);
  assert.equal(found[0].width, 1080);
  assert.equal(found[0].height, 1920);
  assert.equal(found[0].durationSeconds, 12.5);
  assert.match(found[0].directUrl, /~orig\.mp4$/);
  assert.doesNotMatch(found[0].directUrl, /preview/);
  assert.equal(evaluateCandidate(found[0]).accepted, true);
});

test('Internet Archive: explicit licence is required and the best portrait MP4 is selected', async () => {
  const source = SOURCE_BY_ID.get('internetarchive');
  const search = await fixture('archive-search.json');
  const metadata = await fixture('archive-metadata.json');
  const http = createFakeHttp({
    json(url) {
      if (url.includes('advancedsearch.php')) return search;
      if (url.includes('/metadata/vertical-forest')) return metadata;
      throw new Error('metadata must not be fetched for unlicensed items: ' + url);
    },
  });
  const found = await searchArchive({ source, query: 'vertical forest', limit: 2, http });
  assert.equal(found.length, 2);
  const good = found.find((item) => item.id === 'vertical-forest');
  const bad = found.find((item) => item.id === 'no-license-clip');
  assert.ok(good);
  assert.ok(bad);
  assert.equal(good.width, 1080);
  assert.equal(good.height, 1920);
  assert.equal(good.durationSeconds, 30);
  assert.match(good.directUrl, /vertical-forest_1080\.mp4$/);
  assert.doesNotMatch(good.directUrl, /preview/);
  assert.equal(evaluateCandidate(good).accepted, true);
  assert.equal(evaluateCandidate(bad).reason, 'license:license_unknown');
  assert.equal(http.calls.filter((call) => call.url.includes('/metadata/')).length, 1);

  const best = pickArchiveFile(metadata.files, { maxSourceBytes: 300 * 1024 * 1024 });
  assert.equal(best.name, 'vertical-forest_1080.mp4');
});

test('ESA: detail page separates Source File from Preview and reads per-item licence', async () => {
  const ccHtml = await fixtureText('esa-page-cc.html');
  const standardHtml = await fixtureText('esa-page-standard.html');
  const cc = parseEsaPage(ccHtml, 'https://www.esa.int/media/aurora-over-earth');
  const standard = parseEsaPage(standardHtml, 'https://www.esa.int/media/esa-council-briefing');
  assert.match(cc.license.name, /Creative Commons Attribution-ShareAlike 3.0 IGO/);
  assert.match(cc.license.url, /creativecommons\.org\/licenses\/by-sa\/3\.0\/igo/);
  assert.match(cc.sourceFile.url, /aurora-orig\.mp4/);
  assert.match(cc.previewFile.url, /aurora-preview\.mp4/);
  assert.equal(cc.credits, 'ESA / Science Team');
  assert.equal(standard.license.name, 'ESA Standard Licence');
  assert.match(standard.sourceFile.url, /council-orig\.mp4/);

  const previewOnly = parseEsaPage(`
    <a href="https://media.esa.int/only-preview.mp4" class="download-dropdown__item">
      <span class="download-dropdown__item-label">Preview file</span>
    </a>`, 'https://www.esa.int/media/test');
  assert.equal(previewOnly.sourceFile, null);
  assert.ok(previewOnly.previewFile);
});

test('ESA provider probes dimensions only for candidates that passed the licence gate', async () => {
  const source = SOURCE_BY_ID.get('esa');
  const search = await fixture('esa-search.json');
  const ccPage = await fixtureText('esa-page-cc.html');
  const standardPage = await fixtureText('esa-page-standard.html');
  const http = createFakeHttp({
    json(url) {
      if (url.includes('/api/search')) return search;
      throw new Error('unexpected JSON URL ' + url);
    },
    text(url) {
      if (url.includes('aurora-over-earth')) return ccPage;
      if (url.includes('esa-council-briefing')) return standardPage;
      throw new Error('unexpected page ' + url);
    },
  });
  const probeCalls = [];
  const report = await searchStock({
    query: 'aurora',
    sources: [source],
    http,
    probe: async (url) => {
      probeCalls.push(url);
      return { width: 1080, height: 1920, durationSeconds: 12 };
    },
    maxSeconds: 30,
  });
  assert.equal(report.stats.ok, 1);
  assert.equal(report.accepted.length, 1);
  assert.equal(report.rejected.length, 1);
  assert.equal(probeCalls.length, 1);
  assert.match(probeCalls[0], /aurora-orig\.mp4/);
  assert.equal(report.accepted[0].widthXHeight, '1080x1920');
  assert.match(report.accepted[0].license, /Creative Commons/);
  assert.match(report.rejected[0].reason, /^license:license_esa_standard/);
});

test('Pexels and Pixabay use keys already present in the environment', async () => {
  const pexelsSource = SOURCE_BY_ID.get('pexels');
  const pexelsPayload = await fixture('pexels-search.json');
  const pexelsHttp = createFakeHttp({ json: () => pexelsPayload });
  const pexels = await searchPexels({
    source: pexelsSource,
    query: 'forest',
    limit: 1,
    http: pexelsHttp,
    env: { PEXELS_API_KEY: 'test-key' },
  });
  assert.equal(pexels.length, 1);
  assert.equal(pexels[0].width, 1080);
  assert.equal(pexels[0].height, 1920);
  assert.equal(pexels[0].license.name, 'Pexels License');
  assert.equal(pexelsHttp.calls[0].options.headers.Authorization, 'test-key');
  assert.match(pexelsHttp.calls[0].url, /orientation=portrait/);
  assert.equal(evaluateCandidate(pexels[0]).accepted, true);

  const pixabaySource = SOURCE_BY_ID.get('pixabay');
  const pixabayPayload = await fixture('pixabay-search.json');
  const pixabayHttp = createFakeHttp({ json: () => pixabayPayload });
  const pixabay = await searchPixabay({
    source: pixabaySource,
    query: 'forest',
    limit: 1,
    http: pixabayHttp,
    env: { PIXABAY_API_KEY: 'test-key' },
  });
  assert.equal(pixabay.length, 1);
  assert.equal(pixabay[0].width, 1080);
  assert.equal(pixabay[0].height, 1920);
  assert.equal(pixabay[0].license.name, 'Pixabay Content License');
  assert.match(pixabayHttp.calls[0].url, /key=test-key/);
  assert.equal(evaluateCandidate(pixabay[0]).accepted, true);
});
