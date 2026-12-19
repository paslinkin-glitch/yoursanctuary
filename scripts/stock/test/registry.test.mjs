import test from 'node:test';
import assert from 'node:assert/strict';
import { SOURCES, skipReason } from '../src/registry.mjs';

test('the requested sources are present and each has an audit record', () => {
  const ids = SOURCES.map((source) => source.id);
  for (const id of ['wikimedia', 'nasa', 'dareful', 'internetarchive', 'esa', 'pexels', 'pixabay']) {
    assert.ok(ids.includes(id), `missing ${id}`);
  }
  for (const source of SOURCES) {
    for (const field of [
      'search', 'directDownload', 'licensePolicy', 'maxResolution', 'vertical',
      'aiSignals', 'checkedAt',
    ]) {
      assert.ok(source.audit?.[field], `${source.id} audit.${field}`);
    }
  }
});

test('Dareful is manual because Cloudflare blocks discovery without Playwright', () => {
  const dareful = SOURCES.find((source) => source.id === 'dareful');
  assert.equal(dareful.mode, 'manual');
  assert.equal(dareful.enabled, false);
  assert.equal(dareful.provider, null);
  assert.match(dareful.blocker, /Cloudflare returned HTTP 403/);
  assert.match(dareful.blocker, /Playwright/);
  assert.equal(skipReason(dareful, {}), 'source_blocked');
});

test('Pexels and Pixabay are conditional on keys that are already present', () => {
  const pexels = SOURCES.find((source) => source.id === 'pexels');
  const pixabay = SOURCES.find((source) => source.id === 'pixabay');
  assert.equal(skipReason(pexels, {}), 'missing_env:PEXELS_API_KEY');
  assert.equal(skipReason(pixabay, {}), 'missing_env:PIXABAY_API_KEY');
  assert.equal(skipReason(pexels, { PEXELS_API_KEY: 'x' }), '');
  assert.equal(skipReason(pixabay, { PIXABAY_API_KEY: 'x' }), '');
});

test('keyless providers are auto but still have no hidden credentials', () => {
  for (const id of ['wikimedia', 'nasa', 'internetarchive', 'esa']) {
    const source = SOURCES.find((item) => item.id === id);
    assert.equal(source.mode, 'auto');
    assert.deepEqual(source.requiresEnv, []);
    assert.equal(skipReason(source, {}), '');
  }
});
