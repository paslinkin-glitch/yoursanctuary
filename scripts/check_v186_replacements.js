'use strict';

/*
 * Yoursanctuary — v186 Fate replacement check.
 * node scripts/check_v186_replacements.js [--online]
 *
 * Confirms that the Random (Fate) route still holds exactly 60 scenes in the
 * same order, that the ten replaced slots keep their original archetype, that
 * every new file lives in that archetype folder, and — with --online — that
 * all 180 media URLs and the 30 superseded masters still answer 200.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const ONLINE = process.argv.indexOf('--online') !== -1;
const S3_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/';

const REFERENCE_ORDER = [
  'sc-05', 'ar-01', 'sc-10', 'px-17-35319003', 'sc-09', 'px-03-30682768',
  'ar-02', 'sc-02', 'sc-07', 'ar-03', 'px-16-32039323', 'ar-04',
  'ar-05', 'sc-08', 'ar-06', 'sc-18', 'px-19-16193169', 'px-06-27692774',
  'px-18-16546157', 'px-08-8859850', 'sc-14', 'ar-07', 'ar-12',
  'px-09-28992162', 'sc-28', 'sc-15', 'sc-17', 'px-22-40384693',
  'px-24-32282066', 'ar-08', 'sc-21', 'px-10-38952301', 'sc-24',
  'sc-20', 'px-11-40323728', 'sc-19', 'px-25-32043628', 'ar-09',
  'ar-10', 'px-07-36805605', 'px-12-28903256', 'sc-04', 'sc-13',
  'px-26-40346192', 'sc-23', 'px-27-30830800', 'sc-25', 'ar-13',
  'px-13-31862745', 'sc-26', 'px-29-27977624', 'sc-29', 'sc-27',
  'px-28-26974682', 'sc-30', 'sc-01', 'ar-11', 'sc-11', 'px-23-32995163',
  'ar-14'
];

/* The ten slots from the replacement map that exist in Fate, in their original
   archetype. px-21 left Fate in v160 and px-08 appears once, so those two rows
   are intentionally not listed. */
const SWAPS = [
  { order: 31, stem: 'sc-21', archetype: 'self', file: 'new-01' },
  { order: 17, stem: 'px-19-16193169', archetype: 'persona', file: 'new-03' },
  { order: 50, stem: 'sc-26', archetype: 'persona', file: 'new-04' },
  { order: 43, stem: 'sc-13', archetype: 'anima_animus', file: 'new-05' },
  { order: 24, stem: 'px-09-28992162', archetype: 'shadow', file: 'new-06' },
  { order: 20, stem: 'px-08-8859850', archetype: 'anima_animus', file: 'new-07' },
  { order: 1, stem: 'sc-05', archetype: 'anima_animus', file: 'new-08' },
  { order: 49, stem: 'px-13-31862745', archetype: 'persona', file: 'new-10' },
  { order: 54, stem: 'px-28-26974682', archetype: 'persona', file: 'new-11' },
  { order: 47, stem: 'sc-25', archetype: 'persona', file: 'new-12' }
];

const EXPECTED_COUNTS = { persona: 9, shadow: 17, anima_animus: 21, self: 13 };

let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    return true;
  }
  failures.push(name + (detail ? ' — ' + detail : ''));
  return false;
}

const read = (file) => {
  const appFile = path.join(ROOT, 'app', file);
  return fs.readFileSync(fs.existsSync(appFile) ? appFile : path.join(ROOT, file), 'utf8');
};

const sandbox = { window: {}, console, Promise, setTimeout };
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
['videos-data.js', 'videos-pexels.js', 'videos-unified.js'].forEach((file) => {
  vm.runInContext(read(file), sandbox, { filename: file });
});
const UNIFIED = sandbox.window.VIDEOS_UNIFIED;
const list = Array.isArray(UNIFIED) ? UNIFIED : [];

check('fate: exactly 60 scenes', list.length === 60, String(list.length));
check('fate: the published order is unchanged',
  list.length === REFERENCE_ORDER.length && list.every((clip, index) => clip.sourceId === REFERENCE_ORDER[index]),
  list.map((clip) => clip.sourceId).join(','));
check('fate: all 60 scene identities are distinct',
  new Set(list.map((clip) => clip.sourceId)).size === 60,
  String(new Set(list.map((clip) => clip.sourceId)).size));

const counts = { persona: 0, shadow: 0, anima_animus: 0, self: 0 };
list.forEach((clip) => {
  if (counts[clip.archetype] !== undefined) counts[clip.archetype] += 1;
});
check('archetypes: 9 persona, 17 shadow, 21 anima_animus, 13 self',
  Object.keys(EXPECTED_COUNTS).every((key) => counts[key] === EXPECTED_COUNTS[key]),
  JSON.stringify(counts));

check('archetypes: every scene carries one of the four', list.every((clip) =>
  ['persona', 'shadow', 'anima_animus', 'self'].indexOf(clip.archetype) !== -1));

const urlChecks = [];
SWAPS.forEach((swap) => {
  const clip = list[swap.order - 1];
  const label = 'scene ' + swap.order + ' (' + swap.stem + ')';
  check(label + ': identity is unchanged', Boolean(clip) && clip.sourceId === swap.stem,
    clip && clip.sourceId);
  check(label + ': archetype is unchanged', Boolean(clip) && clip.archetype === swap.archetype,
    clip && clip.archetype);
  check(label + ': ships the new master', Boolean(clip) && clip.file === swap.file,
    clip && clip.file);
  const root = S3_ROOT + swap.archetype + '/' + swap.file;
  check(label + ': base url', Boolean(clip) && clip.url === root + '.mp4', clip && clip.url);
  check(label + ': 720 url', Boolean(clip) && clip.url720 === root + '-720.mp4', clip && clip.url720);
  check(label + ': 1080 url', Boolean(clip) && clip.url1080 === root + '-1080.mp4', clip && clip.url1080);
  urlChecks.push(clip && clip.url, clip && clip.url720, clip && clip.url1080);
});

const allUrls = [];
list.forEach((clip) => {
  allUrls.push(clip.url, clip.url720, clip.url1080);
});
check('media: 180 distinct urls', new Set(allUrls).size === 180, String(new Set(allUrls).size));

const oldUrls = SWAPS.map((swap) => S3_ROOT + swap.archetype + '/' + swap.stem + '.mp4');

let online = null;
(async function main() {
  if (ONLINE) {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    async function head(url) {
      let last = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const response = await fetch(url, { method: 'HEAD', redirect: 'follow' });
          return {
            status: response.status,
            type: response.headers.get('content-type') || '',
            length: Number(response.headers.get('content-length') || 0)
          };
        } catch (error) {
          last = error;
          await sleep(400 * (attempt + 1));
        }
      }
      throw last;
    }

    async function audit(urls) {
      const results = new Array(urls.length);
      let cursor = 0;
      async function worker() {
        while (cursor < urls.length) {
          const index = cursor;
          cursor += 1;
          try {
            results[index] = Object.assign({ url: urls[index] }, await head(urls[index]));
          } catch (error) {
            results[index] = { url: urls[index], status: 0, error: String(error && error.message) };
          }
        }
      }
      await Promise.all(Array.from({ length: 10 }, worker));
      return results;
    }

    const media = await audit(allUrls);
    const bad = media.filter((item) => item.status !== 200 ||
      !/^video\/mp4\b/i.test(item.type) || !(item.length > 0));
    check('online: all 180 media urls answer 200 video/mp4', bad.length === 0,
      bad.slice(0, 8).map((item) => item.url + ' -> ' + (item.status || item.error)).join(' | '));

    const expectedSize = [];
    SWAPS.forEach((swap) => {
      const clip = list[swap.order - 1];
      expectedSize.push({ url: clip.url, size: Number(clip.size) });
      expectedSize.push({ url: clip.url1080, size: Number(clip.size) });
      expectedSize.push({ url: clip.url720, size: Number(clip.size720) });
    });
    const sizeBad = media.filter((item) => {
      const expected = expectedSize.find((entry) => entry.url === item.url);
      return Boolean(expected) && item.length !== expected.size;
    });
    check('online: the ten new masters match their published sizes', sizeBad.length === 0,
      sizeBad.map((item) => item.url + ' -> ' + item.length).join(' | '));

    const legacy = await audit(oldUrls);
    const legacyBad = legacy.filter((item) => item.status !== 200);
    check('online: the ten superseded masters still answer 200', legacyBad.length === 0,
      legacyBad.map((item) => item.url + ' -> ' + (item.status || item.error)).join(' | '));

    online = {
      media: { requested: media.length, ok: media.length - bad.length, failed: bad },
      superseded: { requested: legacy.length, ok: legacy.length - legacyBad.length, failed: legacyBad }
    };
  }

  const report = {
    version: 186,
    scenes: list.length,
    archetypes: counts,
    replacements: SWAPS.length,
    online
  };
  fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'reports', 'fate-v186-check.json'), JSON.stringify(report, null, 2));

  console.log('FATE v186 REPLACEMENTS');
  console.log('scenes: ' + list.length + '  archetypes: ' + JSON.stringify(counts) +
    '  replacements: ' + SWAPS.length);
  console.log('urls: ' + (online
    ? online.media.ok + '/' + online.media.requested + ' HEAD 200, superseded ' +
      online.superseded.ok + '/' + online.superseded.requested + ' HEAD 200'
    : '180 defined, online check skipped'));
  console.log('checks: ' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) {
    failures.forEach((failure) => console.log('  FAIL ' + failure));
    process.exitCode = 1;
  } else {
    console.log('OK');
  }
})();
