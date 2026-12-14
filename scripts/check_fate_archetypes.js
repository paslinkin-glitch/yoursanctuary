'use strict';

/*
 * Yoursanctuary — Fate archetype release check.
 * node scripts/check_fate_archetypes.js [--online]
 *
 * Static: all 60 published scenes, the four archetype lists, the S3 folder
 * URLs and the raw test HUD. Local: the archetype folders under
 * C:\!Deepseek Harness\yoursanctuary-video (override with YS_VIDEO_DIR).
 * Online: every base, -720 and -1080 URL must answer HEAD 200.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const ONLINE = process.argv.indexOf('--online') !== -1;
const VIDEO_DIR = process.env.YS_VIDEO_DIR || 'C:\\!Deepseek Harness\\yoursanctuary-video';
const S3_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/';
const ARCHETYPE_NAMES = ['persona', 'shadow', 'anima_animus', 'self'];

const EXPECTED = {
  persona: [
    'px-16-32039323', 'px-19-16193169', 'ar-10', 'sc-25', 'px-13-31862745',
    'sc-26', 'px-28-26974682', 'ar-11', 'ar-14'
  ],
  shadow: [
    'ar-01', 'sc-10', 'sc-09', 'ar-02', 'sc-07', 'ar-03', 'ar-04', 'ar-05',
    'ar-06', 'ar-07', 'ar-12', 'px-09-28992162', 'sc-28', 'px-07-36805605',
    'px-26-40346192', 'px-29-27977624', 'sc-29'
  ],
  anima_animus: [
    'sc-05', 'px-03-30682768', 'sc-08', 'sc-18', 'px-06-27692774',
    'px-18-16546157', 'px-08-8859850', 'sc-14', 'sc-15', 'sc-17',
    'px-22-40384693', 'px-24-32282066', 'sc-20', 'px-11-40323728', 'sc-13',
    'px-25-32043628', 'ar-09', 'sc-04', 'ar-13', 'sc-30', 'sc-27'
  ],
  self: [
    'px-17-35319003', 'sc-02', 'ar-08', 'sc-21', 'px-10-38952301', 'sc-24',
    'sc-19', 'px-12-28903256', 'sc-23', 'px-27-30830800', 'sc-01', 'sc-11',
    'px-23-32995163'
  ]
};

/* v186 plus v194: the eleven slots whose master was replaced, and the file that
   now serves the same archetype folder. The scene identity and the archetype
   never move. */
const REPLACEMENTS = {
  'sc-21': 'new-01',
  'px-19-16193169': 'new-03',
  'sc-26': 'new-04',
  'sc-13': 'new-05',
  'px-09-28992162': 'new-06',
  'px-08-8859850': 'new-07',
  'sc-05': 'new-08',
  'px-13-31862745': 'new-10',
  'px-28-26974682': 'new-11',
  'sc-25': 'new-12',
  'px-07-36805605': '097_put'
};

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

const expectedOf = {};
for (const archetype of ARCHETYPE_NAMES) {
  for (const stem of EXPECTED[archetype]) {
    if (expectedOf[stem]) failures.push('duplicate expected stem ' + stem);
    expectedOf[stem] = archetype;
  }
}
check('expected lists hold 60 unique files', Object.keys(expectedOf).length === 60,
  String(Object.keys(expectedOf).length));

const sandbox = { window: {}, console, Promise, setTimeout };
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
['videos-data.js', 'videos-pexels.js', 'videos-unified.js'].forEach((file) => {
  vm.runInContext(read(file), sandbox, { filename: file });
});
const W = sandbox.window;
const UNIFIED = W.VIDEOS_UNIFIED;
const EXPORTED_FILES = W.VIDEOS_FATE_FILES || {};

check('v194: replacement map is exported', JSON.stringify(EXPORTED_FILES) === JSON.stringify(REPLACEMENTS),
  JSON.stringify(EXPORTED_FILES));

check('registry holds all 60 scenes', Array.isArray(UNIFIED) && UNIFIED.length === 60,
  String(UNIFIED && UNIFIED.length));

const seen = {};
const counts = { persona: 0, shadow: 0, anima_animus: 0, self: 0 };
const urlChecks = [];
for (const clip of Array.isArray(UNIFIED) ? UNIFIED : []) {
  const stem = String(clip.sourceId || '');
  const archetype = String(clip.archetype || '');
  const file = REPLACEMENTS[stem] || stem;
  const label = 'scene ' + clip.order + ' (' + stem + ')';
  if (seen[stem]) failures.push('duplicate scene ' + stem);
  seen[stem] = true;

  check(label + ': archetype is one of the four', ARCHETYPE_NAMES.indexOf(archetype) !== -1, archetype);
  check(label + ': archetype matches the list', expectedOf[stem] === archetype,
    archetype + ' / expected ' + expectedOf[stem]);
  if (counts[archetype] !== undefined) counts[archetype] += 1;

  const expectedRoot = S3_ROOT + archetype + '/' + file;
  check(label + ': base url', clip.url === expectedRoot + '.mp4', clip.url);
  check(label + ': 720 url', clip.url720 === expectedRoot + '-720.mp4', clip.url720);
  check(label + ': 1080 url', clip.url1080 === expectedRoot + '-1080.mp4', clip.url1080);
  check(label + ': file name', clip.file === file, clip.file + ' / expected ' + file);
  check(label + ': no legacy random folder', String(clip.url720 || '').indexOf('/random/') === -1, clip.url720);
  urlChecks.push(clip.url, clip.url720, clip.url1080);
}

check('v194: all eleven replaced slots are present', Object.keys(REPLACEMENTS).length === 11 &&
  Object.keys(REPLACEMENTS).every((stem) => Boolean(seen[stem])),
  Object.keys(REPLACEMENTS).filter((stem) => !seen[stem]).join(','));

check('folder counts 9 / 17 / 21 / 13',
  counts.persona === 9 && counts.shadow === 17 && counts.anima_animus === 21 && counts.self === 13,
  JSON.stringify(counts));
check('every expected file appears once', Object.keys(seen).length === 60 &&
  Object.keys(expectedOf).every((stem) => seen[stem]));
check('180 distinct media urls', new Set(urlChecks).size === 180, String(new Set(urlChecks).size));

const appSource = read('app.js');
const indexSource = read('index.html');
const styleSource = read('style.css');
const playerSource = read('player.js');

check('HUD node exists', /id="testHud"/.test(indexSource));
check('HUD prints scene and archetype', appSource.indexOf("'SCENE ' + scene + '/' + FATE_TOTAL + ' | '") !== -1);
check('HUD prints the file name', appSource.indexOf("+ '\\nFILE: ' + testHudFile(clip)") !== -1);
check('HUD labels the four archetypes', /TEST_HUD_ARCHETYPES\s*=\s*\{/.test(appSource) &&
  appSource.indexOf("anima_animus: 'ANIMA/ANIMUS'") !== -1);
check('HUD keeps two lines and the top-right corner', /#testHud\s*\{[^}]*white-space:\s*pre-line/s.test(styleSource) &&
  /#testHud\s*\{[^}]*text-align:\s*right/s.test(styleSource));
check('raw mode is the default for the scene test', /const RAW_TEST_MODE = true;/.test(playerSource));

/* Local folders: 46 stories and archive scenes exist on the PC; the fourteen
   archive masters are remote-only, so only files that were present may move. */
const localReport = { present: 0, files: 0, remoteOnly: [], missing: [] };
if (fs.existsSync(VIDEO_DIR)) {
  for (const clip of UNIFIED) {
    const stem = clip.sourceId;
    const archetype = clip.archetype;
    const folder = path.join(VIDEO_DIR, archetype);
    const target1080 = path.join(folder, '1080', stem + '.mp4');
    const target720 = path.join(folder, '720', stem + '.mp4');
    const legacy1080 = path.join(VIDEO_DIR, '1080', 'random', stem + '.mp4');
    const legacy720 = path.join(VIDEO_DIR, '720', 'ready_720p', stem + '.mp4');
    const has1080 = fs.existsSync(target1080);
    const has720 = fs.existsSync(target720);
    if (has1080 && has720) {
      localReport.present += 1;
      localReport.files += 2;
      check('local file is not empty: ' + stem, fs.statSync(target1080).size > 100000 && fs.statSync(target720).size > 100000);
    } else if (fs.existsSync(legacy1080) || fs.existsSync(legacy720)) {
      localReport.missing.push(stem + ' (' + (has1080 ? '' : '1080 ') + (has720 ? '' : '720') + ')');
    } else {
      localReport.remoteOnly.push(stem);
    }
  }
  check('local sources were copied into the four folders', localReport.missing.length === 0,
    localReport.missing.join(', '));
  check('local folders cover 46 scenes', localReport.present === 46, String(localReport.present));
} else {
  console.log('local: ' + VIDEO_DIR + ' not found, skipped');
}

let onlineReport = null;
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

  const targets = [];
  for (const clip of UNIFIED) {
    targets.push({ url: clip.url, kind: 'base' });
    targets.push({ url: clip.url720, kind: '720' });
    targets.push({ url: clip.url1080, kind: '1080' });
  }
  const results = new Array(targets.length);
  let cursor = 0;
  async function worker() {
    while (cursor < targets.length) {
      const index = cursor;
      cursor += 1;
      const target = targets[index];
      try {
        results[index] = Object.assign({ url: target.url, kind: target.kind }, await head(target.url));
      } catch (error) {
        results[index] = { url: target.url, kind: target.kind, status: 0, error: String(error && error.message) };
      }
    }
  }
  await Promise.all(Array.from({ length: 10 }, worker));

  const bad = results.filter((item) => item.status !== 200 ||
    !/^video\/mp4\b/i.test(item.type) || !(item.length > 0));
  check('every S3 media url answers 200 video/mp4', bad.length === 0,
    bad.slice(0, 8).map((item) => item.url + ' -> ' + (item.status || item.error)).join(' | '));
  onlineReport = {
    requested: results.length,
    ok: results.length - bad.length,
    failed: bad
  };
}

const report = {
  version: 194,
  scenes: UNIFIED.length,
  archetypes: counts,
  replacements: Object.keys(REPLACEMENTS).length,
  urls: 180,
  local: localReport,
  online: onlineReport
};
fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'reports', 'fate-archetypes-v194.json'), JSON.stringify(report, null, 2));

console.log('FATE ARCHETYPES v194');
console.log('scenes: ' + UNIFIED.length + '  archetypes: ' + JSON.stringify(counts));
console.log('urls: ' + (onlineReport ? onlineReport.ok + '/' + onlineReport.requested + ' HEAD 200' : '180 defined, online check skipped'));
if (fs.existsSync(VIDEO_DIR)) {
  console.log('local: ' + localReport.present + ' scenes / ' + localReport.files + ' files; remote-only: ' +
    (localReport.remoteOnly.length ? localReport.remoteOnly.join(',') : 'none'));
}
console.log('checks: ' + passed + ' passed, ' + failures.length + ' failed');
if (failures.length) {
  failures.forEach((failure) => console.log('  FAIL ' + failure));
  process.exitCode = 1;
} else {
  console.log('OK');
}
})();
