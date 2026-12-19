import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCandidate } from '../src/filters.mjs';
import { reportRow } from '../src/report.mjs';
import { SOURCE_BY_ID } from '../src/registry.mjs';
import { parseWikimediaSearch } from '../src/providers/wikimedia.mjs';

test('report rows keep attribution and origin provenance for the Python consumer', () => {
  const source = SOURCE_BY_ID.get('wikimedia');
  const payload = {
    query: {
      pages: [{
        pageid: 7,
        title: 'File:Attributed forest.webm',
        videoinfo: [{
          size: 12000000,
          width: 1080,
          height: 1920,
          duration: 11,
          mime: 'video/webm',
          timestamp: '2021-05-06T00:00:00Z',
          url: 'https://upload.wikimedia.org/wikipedia/commons/a/a1/Attributed_forest.webm',
          descriptionurl: 'https://commons.wikimedia.org/wiki/File:Attributed_forest.webm',
          extmetadata: {
            LicenseShortName: { value: 'CC BY-SA 4.0' },
            License: { value: 'cc-by-sa-4.0' },
            LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0/' },
            Artist: { value: '<a href="https://example.test/author">Fixture Author</a>' },
            DateTimeOriginal: { value: '2020-04-03' },
            Categories: { value: 'Videos of forests' },
            ImageDescription: { value: 'Morning mist between tall trees.' },
            NonFree: { value: '' },
          },
        }],
      }],
    },
  };
  const found = parseWikimediaSearch(payload, { source, query: 'forest' });
  assert.equal(found.length, 1);
  const decision = evaluateCandidate(found[0]);
  assert.equal(decision.accepted, true);
  assert.deepEqual(decision.license.obligations, ['attribution', 'share-alike']);

  const row = reportRow(found[0], decision, source);
  assert.equal(row.provider, 'wikimedia');
  assert.equal(row.author, 'Fixture Author');
  assert.equal(row.license, 'CC BY-SA 4.0');
  assert.equal(row.licenseUrl, 'https://creativecommons.org/licenses/by-sa/4.0/');
  assert.equal(row.sourcePage, 'https://commons.wikimedia.org/wiki/File:Attributed_forest.webm');
  assert.equal(row.originVerified, true);
  assert.equal(row.capturedAt, '2020-04-03');
  assert.equal(row.description, 'Morning mist between tall trees.');
  assert.ok(row.tags.includes('Videos of forests'));
  assert.equal(row.qualityTier, 'preferred');
});
