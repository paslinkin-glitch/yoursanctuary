'use strict';

/*
 * Yoursanctuary — headless audit for the current shell.
 * node scripts/check_app.js [--online]
 *
 * Static: scene catalogues, the unified 60-scene registry, the service worker
 * shell, version markers, local paths, DOM ids, font files and the explicit
 * 20-scene score binding.
 * Online (optional): the production video URLs (1080p/720p), the legacy audio,
 * the fourteen story episodes and the retained masters via HEAD and a one-byte
 * Range.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'app');
const ONLINE = process.argv.indexOf('--online') !== -1;
const STORM_REPORT = process.argv.indexOf('--storm-report') !== -1;
const BACKWARD_REPORT = process.argv.indexOf('--backward-report') !== -1;
const IN_ACTIONS = process.env.GITHUB_ACTIONS === 'true';
const sourcePath = (file) => {
  const appFile = path.join(APP, file);
  return fs.existsSync(appFile) ? appFile : path.join(ROOT, file);
};
const read = (file) => fs.readFileSync(sourcePath(file), 'utf8');
const exists = (file) => fs.existsSync(path.join(APP, file)) || fs.existsSync(path.join(ROOT, file));
const SW_SOURCE = read('sw.js');
const VERSION = (SW_SOURCE.match(/const VERSION = '(\d+)'/) || [])[1] || '48';

/* A run that dies silently is worse than a red check: name the cause. In
   Actions the name also becomes an annotation, readable from the checks API. */
function reportCrash(kind, detail) {
  const text = String(detail && detail.stack ? detail.stack : detail).replace(/[\r\n]+/g, ' | ').slice(0, 350);
  console.error(kind + ': ' + text);
  if (IN_ACTIONS) console.log('::error title=' + kind + '::' + text.replace(/%/g, '%25'));
  process.exitCode = 1;
}
process.on('unhandledRejection', (reason) => reportCrash('unhandled rejection', reason));
process.on('uncaughtException', (error) => reportCrash('uncaught exception', error));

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

function syntax(file) {
  try {
    new vm.Script(read(file), { filename: file });
    return true;
  } catch (error) {
    failures.push('syntax ' + file + ' — ' + error.message);
    return false;
  }
}

function pad2(value) {
  const number = Number(value);
  return (number < 10 ? '0' : '') + number;
}

/* ------------------------------------------------------------------ runtime */

const sandbox = { window: {}, console, Promise, setTimeout };
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
['videos-data.js', 'videos-pexels.js', 'videos-unified.js'].forEach((file) => {
  check('syntax ' + file, syntax(file));
  vm.runInContext(read(file), sandbox, { filename: file });
});

const W = sandbox.window;
const V1 = W.VIDEOS_DATA;
const PX = W.VIDEOS_PEXELS || W.VIDEOS_PEXELS_DATA;
const UNIFIED = W.VIDEOS_UNIFIED;
const PROD02 = W.VIDEOS_PROD_02;
const STARS = W.VIDEOS_STARS;
const ARCHIVE = W.VIDEOS_FATE_ARCHIVE;
const V1_JSON = JSON.parse(read('videos.json'));
const PX_JSON = JSON.parse(read('videos-pexels.json'));
const CATEGORIES = ['rain', 'fog', 'water', 'road', 'space'];
const EMPTY = (value) => typeof value !== 'string' || value.trim() === '';

function sourceKey(clip) {
  const page = String((clip && clip.sourcePage) || '');
  const host = /pexels/i.test(page) ? 'pexels' : (/pixabay/i.test(page) ? 'pixabay' : 'local');
  const match = /(?:id-|video\/)(\d+)/.exec(page);
  const id = match ? match[1] : String((clip && (clip.sourceId || clip.id)) || '');
  return host + ':' + id;
}

function sourceList(catalogue) {
  if (catalogue === 'archive') return ARCHIVE || [];
  if (catalogue === 'pexels') return PX;
  return V1;
}

function auditCatalogue(name, list, idOrder) {
  check(name + ': 30 scenes', Array.isArray(list) && list.length === 30, String(list && list.length));
  if (!Array.isArray(list)) return;
  check(name + ': unique ids', new Set(list.map((clip) => clip.id)).size === list.length);
  for (let index = 0; index < list.length; index += 1) {
    const clip = list[index];
    const order = Number(clip.order);
    const label = name + ' #' + (index + 1);
    check(label + ': order follows the array', order === index + 1, String(clip.order));
    check(label + ': id and order agree', idOrder(clip, order), clip.id + ' / ' + order);
    check(label + ': has all three sources', Boolean(clip.url && clip.url720 && clip.url1080), clip.id);
    check(label + ': urls carry the id', typeof clip.url === 'string' &&
      clip.url.indexOf('/digital-sanctuary/') !== -1 && clip.url.endsWith('/' + clip.id + '.mp4') &&
      clip.url720 === clip.url.replace(/(\.mp4)$/, '-720$1') &&
      clip.url1080 === clip.url.replace(/(\.mp4)$/, '-1080$1'), clip.id);
    check(label + ': sizes are real', Number(clip.size) > 0 && Number(clip.size720) > 0, clip.id);
    check(label + ': sound category known', CATEGORIES.indexOf(clip.soundCategory) !== -1, String(clip.soundCategory));
    check(label + ': track id present', !EMPTY(clip.trackId), clip.id);
    check(label + ': captions are bilingual', !EMPTY(clip.caption_en) && !EMPTY(clip.caption_ru), clip.id);
    check(label + ': title_ru follows the order', clip.title_ru === 'Сон ' + pad2(order), String(clip.title_ru));
  }
}

auditCatalogue('V1', V1, (clip, order) => Number(/(\d+)$/.exec(clip.id)[1]) === order && clip.id === 'sc-' + pad2(order));
auditCatalogue('PEXELS', PX, (clip, order) => String(clip.id).indexOf('px-' + pad2(order) + '-') === 0);
check('V1: js and json catalogues are identical', JSON.stringify(V1) === JSON.stringify(V1_JSON));
check('PEXELS: js and json catalogues are identical', JSON.stringify(PX) === JSON.stringify(PX_JSON));
check('catalogues: every scene carries a distinct 720p and 1080p URL',
  [V1, PX, PROD02, STARS, ARCHIVE].every((list) => Array.isArray(list) && list.every((clip) =>
    typeof clip.url720 === 'string' && typeof clip.url1080 === 'string' &&
    clip.url720 !== clip.url1080 && /-720\.mp4$/.test(clip.url720) && /-1080\.mp4$/.test(clip.url1080))));
const ADAPTIVE_SOURCES = JSON.parse(read('scripts/adaptive-sources.json'));
check('adaptive: the cloud ladder covers 111 unique sources',
  ADAPTIVE_SOURCES.length === 111 &&
  new Set(ADAPTIVE_SOURCES.map((item) => item.url)).size === 111 &&
  ADAPTIVE_SOURCES.every((item) => item.url720.endsWith('-720.mp4') && item.url1080.endsWith('-1080.mp4')));

const v1Numbers = new Set(V1.map((clip) => Number(/(\d+)$/.exec(clip.id)[1])));
const pxNumbers = new Set(PX.map((clip) => Number(clip.order)));
check('V1: sc-10 is the tenth scene', V1[9].id === 'sc-10' && V1[9].order === 10, V1[9] && V1[9].id);
check('V1: sc-15 is the fifteenth scene', V1[14].id === 'sc-15' && V1[14].order === 15, V1[14] && V1[14].id);

/* ------------------------------------------------------------------ unified */

check('unified: 60 scenes', Array.isArray(UNIFIED) && UNIFIED.length === 60, String(UNIFIED && UNIFIED.length));
check('production: the 20-scene route exists', Array.isArray(PROD02) && PROD02.length === 20, String(PROD02 && PROD02.length));
const PROD_SOURCES = [
  'ys14-01-17360918', 'ys14-02-5473790', 'ys14-03-31808047', 'ys14-04-11514997',
  'px-15-36687354', 'px-02-38839630', 'px-4k-06', 'px-14-17701266',
  'sc-16', 'sc-22', 'px-01-28716851', 'px-04-28462206',
  'sc-03', 'px-05-5873218', 'sc-06', 'ys14-15-8303295',
  'ys14-16-40531225', 'ys14-17-16072994', 'ys14-18-20363746', 'px-21-20545943'
];
check('production: the approved twenty sources keep their order',
  Boolean(PROD02) && PROD02.length === PROD_SOURCES.length &&
  PROD02.every((clip, index) => clip.sourceId === PROD_SOURCES[index]),
  (PROD02 || []).map((clip) => clip.sourceId).join(','));
check('production: scene order is explicit', Boolean(PROD02) && PROD02.every((clip, index) => clip.order === index + 1));
check('production: the finale is Niagara', Boolean(PROD02) && PROD02[19].title === 'Niagara' && PROD02[19].is_finale === true);
check('production: fog sits on scene 5', Boolean(PROD02) && PROD02[4].sourceId === 'px-15-36687354');
check('production: scene 13 is a normal video scene', Boolean(PROD02) && !PROD02[12].effect);
check('production: all scenes carry the v2 720p source',
  Boolean(PROD02) && PROD02.every((clip) => clip.url1080 && clip.url720 && /\/new_relise_v2\/story%201\//.test(clip.url1080)));
check('production: every scene has RU and EN captions',
  Boolean(PROD02) && PROD02.every((clip) => clip.caption_en && clip.caption_ru));
const STARS_IDS = [
  19943927, 40732120, 5873894, 37497803, 32924806, 36256933,
  35740664, 7565442, 35570772, 34654492, 26792376, 32256219,
  37543052, 40761944, 36628438, 36129566, 6316945, 32349013,
  37291881, 27835798
];
check('stars: exactly twenty scenes', Array.isArray(STARS) && STARS.length === 20, String(STARS && STARS.length));
check('stars: the approved Pexels order', Boolean(STARS) && STARS.every(
  (clip, index) => clip.sourceId === 'pexels-' + STARS_IDS[index] && clip.order === index + 1
), (STARS || []).map((clip) => clip.sourceId).join(','));
check('stars: ids are unique and ordered', Boolean(STARS) &&
  new Set(STARS.map((clip) => clip.id)).size === 20 &&
  STARS.every((clip, index) => clip.id === 'stars-' + pad2(index + 1)));
check('stars: every source is the ordered story-2 ladder',
  Boolean(STARS) && STARS.every((clip, index) => {
    const base = 'https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/story%202/2-' + pad2(index + 1) + '.mp4';
    return clip.url === base &&
      clip.url720 === base.replace(/\.mp4$/, '-720.mp4') &&
      clip.url1080 === base.replace(/\.mp4$/, '-1080.mp4');
  }));
check('stars: every scene has real 1080p and 720p sizes',
  Boolean(STARS) && STARS.every((clip) => Number(clip.size) > 0 && Number(clip.size720) > 0));
check('stars: every scene has bilingual captions and a theme',
  Boolean(STARS) && STARS.every((clip) => clip.caption_en && clip.caption_ru && clip.theme));
check('stars: scene 20 enters the source at 4.4 seconds',
  Boolean(STARS) && STARS[19].startAt === 4.4 && STARS.filter((clip) => clip.startAt > 0).length === 1);
check('stars: scene 18 begins with the early stars fragment',
  Boolean(STARS) && STARS[17].earlyStars === true);
check('stars: the final scene keeps the cold palette',
  Boolean(STARS) && STARS[19].palette === 'cold' &&
  STARS.slice(0, 19).every((clip) => clip.palette === 'night'));
check('stars: the final scene holds its frame and is the finale',
  Boolean(STARS) && STARS[19].holdEnd === true && STARS[19].is_finale === true && !STARS[19].earlyStars);
const STARS_THEMES = ['shadows-and-dust', 'penumbra', 'ephemera', 'the-climb', 'adrift-among-infinite-stars'];
const STARS_VIDEO_EPISODES = [
  [1, 4, 0], [5, 8, 1], [9, 13, 2], [14, 17, 3], [18, 20, 4]
];
check('stars: the five music episodes follow 01-04 / 05-08 / 09-13 / 14-17 / 18-20',
  Boolean(STARS) && STARS_VIDEO_EPISODES.every(([from, to, theme]) =>
    STARS.slice(from - 1, to).every((clip) => clip.theme === STARS_THEMES[theme]) &&
    STARS[from - 1].episode === theme + 1 && STARS[to - 1].episode === theme + 1));
check('unified: total mirrors the array', W.VIDEOS_UNIFIED_TOTAL === (UNIFIED && UNIFIED.length));
check('unified: ids are unique', new Set(UNIFIED.map((clip) => clip.id)).size === UNIFIED.length);
check('unified: physical urls are unique', new Set(UNIFIED.map((clip) => clip.url720 || clip.url || '')).size === UNIFIED.length);

const stageFor = (order) => {
  if (order <= 6) return 'entry';
  if (order <= 17) return 'shadow';
  if (order <= 29) return 'abyss';
  if (order === 30) return 'threshold';
  if (order <= 38) return 'awakening';
  if (order <= 46) return 'integration';
  if (order <= 54) return 'path';
  return 'horizon';
};

const usedBySource = { v1: new Set(), pexels: new Set(), archive: new Set() };
UNIFIED.forEach((clip, index) => {
  const order = clip.order;
  const label = 'unified #' + (index + 1);
  const isArchive = /^ar-/.test(String(clip.sourceId));
  const isPexels = /^px-/.test(String(clip.sourceId));
  const catalogue = isArchive ? 'archive' : (isPexels ? 'pexels' : 'v1');
  const sourceClip = sourceList(catalogue).find((scene) => scene.id === clip.sourceId);
  check(label + ': order follows the array', order === index + 1, String(order));
  check(label + ': scene id follows the order', clip.id === 'u-' + pad2(order), clip.id);
  check(label + ': stage follows the order', clip.stage === stageFor(order), clip.stage + ' / ' + stageFor(order));
  check(label + ': archetype label is bilingual', Boolean(clip.stageLabel && clip.stageLabel.en && clip.stageLabel.ru), clip.id);
  check(label + ': source scene exists', Boolean(sourceClip), String(clip.sourceId));
  if (sourceClip) {
    check(label + ': source order is preserved', Number(clip.sourceOrder) === Number(sourceClip.order), clip.sourceOrder + ' / ' + sourceClip.order);
    const expectedRoot = 'https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/' + clip.archetype + '/' + (clip.file || clip.sourceId);
    check(label + ': media follows the archetype folder',
      ['persona', 'shadow', 'anima_animus', 'self'].indexOf(clip.archetype) !== -1 &&
      clip.url === expectedRoot + '.mp4' &&
      clip.url720 === expectedRoot + '-720.mp4' &&
      clip.url1080 === expectedRoot + '-1080.mp4', clip.id);
    if (isArchive) usedBySource.archive.add(Number(clip.sourceOrder));
    else if (isPexels) usedBySource.pexels.add(Number(clip.sourceOrder));
    else usedBySource.v1.add(Number(clip.sourceOrder));
  }
});

check('unified: the threshold is the 30th scene', UNIFIED[29].order === 30 && UNIFIED[29].stage === 'threshold');
check('unified: the threshold is fog or rain', ['fog', 'rain'].indexOf(UNIFIED[29].soundCategory) !== -1, UNIFIED[29].soundCategory);
check('unified: scene 3 is the V1 snow trail', UNIFIED[2].sourceId === 'sc-10' && Number(UNIFIED[2].sourceOrder) === 10,
  UNIFIED[2].sourceId + ' / ' + UNIFIED[2].sourceOrder);
check('unified: scene 6 is the PEXELS rain on branches',
  /^px-03-/.test(String(UNIFIED[5].sourceId)) && Number(UNIFIED[5].sourceOrder) === 3 && UNIFIED[5].soundCategory === 'rain',
  UNIFIED[5].sourceId + ' / ' + UNIFIED[5].soundCategory);
check('unified: scenes 3 and 6 keep distinct media', UNIFIED[2].url720 !== UNIFIED[5].url720);
check('unified: first six scenes are the entry', UNIFIED.slice(0, 6).every((clip) => clip.stage === 'entry'));
check('unified: last six scenes are the horizon', UNIFIED.slice(54).every((clip) => clip.stage === 'horizon'));

const V1_REPLACED = new Set([3, 6, 12, 16, 22]);
const PX_REPLACED = new Set([1, 2, 4, 5, 14, 15, 20, 21, 30]);
check('unified: the 25 surviving V1 scenes are used once',
  usedBySource.v1.size === 25 && [...v1Numbers].every((n) => usedBySource.v1.has(n) === !V1_REPLACED.has(n)),
  String(usedBySource.v1.size));
check('unified: the 21 surviving PEXELS scenes are used once',
  usedBySource.pexels.size === 21 && [...pxNumbers].every((n) => usedBySource.pexels.has(n) === !PX_REPLACED.has(n)),
  String(usedBySource.pexels.size));
check('unified: the 14 archive scenes fill the story-free slots',
  Boolean(ARCHIVE) && ARCHIVE.length === 14 && usedBySource.archive.size === 14 &&
  ARCHIVE.every((clip) => usedBySource.archive.has(Number(clip.order))), String(usedBySource.archive.size));
check('archive: fourteen distinct vertical seven-second clips',
  Boolean(ARCHIVE) && ARCHIVE.every((clip) => clip.url720 && Number(clip.size) > 0 &&
    clip.width === 1080 && clip.height === 1920 && Number(clip.duration) === 7) &&
  new Set(ARCHIVE.map((clip) => clip.url720)).size === 14);
check('archive: media never lives in a story folder',
  Boolean(ARCHIVE) && ARCHIVE.every((clip) => /\/new_relise_v2\/(?:random|archive)\//.test(clip.url720)));
check('archive: the three new scenes live in the archive prefix',
  ['ar-12', 'ar-13', 'ar-14'].every((id) => {
    const clip = (ARCHIVE || []).find((item) => item.id === id);
    return Boolean(clip) &&
      clip.url720.indexOf('/new_relise_v2/archive/') !== -1 &&
      clip.url1080.indexOf('/new_relise_v2/archive/') !== -1;
  }));

const storySources = new Set([...(PROD02 || []), ...(STARS || [])].map(sourceKey));
check('unified: no scene reuses a Journey or Stars source',
  UNIFIED.every((clip) => !storySources.has(sourceKey(clip))),
  UNIFIED.filter((clip) => storySources.has(sourceKey(clip))).map((clip) => clip.sourceId).join(','));
check('unified: all 60 source identities are distinct',
  new Set(UNIFIED.map(sourceKey)).size === 60, String(new Set(UNIFIED.map(sourceKey)).size));

const archetypeCounts = UNIFIED.reduce((counts, clip) => {
  counts[clip.archetype] = (counts[clip.archetype] || 0) + 1;
  return counts;
}, {});
check('unified: every scene carries a fate archetype',
  UNIFIED.every((clip) => ['persona', 'shadow', 'anima_animus', 'self'].indexOf(clip.archetype) !== -1),
  UNIFIED.filter((clip) => ['persona', 'shadow', 'anima_animus', 'self'].indexOf(clip.archetype) === -1)
    .map((clip) => clip.sourceId + ':' + clip.archetype).join(','));
check('unified: 9 persona, 17 shadow, 21 anima_animus, 13 self',
  archetypeCounts.persona === 9 && archetypeCounts.shadow === 17 &&
  archetypeCounts.anima_animus === 21 && archetypeCounts.self === 13,
  JSON.stringify(archetypeCounts));
const ARCHETYPE_KEYS = ['persona', 'shadow', 'anima_animus', 'self'];
check('catalogues: V1 and Pexels use the four canonical archetype names',
  [V1, PX].every((list) => list.every((clip) => ARCHETYPE_KEYS.indexOf(clip.archetype) !== -1)),
  [...V1, ...PX].filter((clip) => ARCHETYPE_KEYS.indexOf(clip.archetype) === -1)
    .map((clip) => clip.id + ':' + clip.archetype).join(','));
const unifiedArchetypeBySource = new Map(UNIFIED.map((clip) => [clip.sourceId, clip.archetype]));
check('catalogues: shared scenes match the unified archetype',
  [...V1, ...PX].filter((clip) => unifiedArchetypeBySource.has(clip.id))
    .every((clip) => clip.archetype === unifiedArchetypeBySource.get(clip.id)));

/* YS-002: the whole published order against an independent reference. The
 * catalogue comes from the sourceId prefix, never from clip.id, which is only
 * a position in the feed, and sourceNumber is the number inside its own
 * catalogue. A silent fillFrom() padding after a broken TABLE cannot match. */
const REFERENCE_ORDER = [
  ['v1', 5], ['archive', 1], ['v1', 10], ['pexels', 17], ['v1', 9], ['pexels', 3],
  ['archive', 2], ['v1', 2], ['v1', 7], ['archive', 3], ['pexels', 16], ['archive', 4],
  ['archive', 5], ['v1', 8], ['archive', 6], ['v1', 18], ['pexels', 19],
  ['pexels', 6], ['pexels', 18], ['pexels', 8], ['v1', 14], ['archive', 7],
  ['archive', 12], ['pexels', 9], ['v1', 28], ['v1', 15], ['v1', 17],
  ['pexels', 22], ['pexels', 24],
  ['archive', 8],
  ['v1', 21], ['pexels', 10], ['v1', 24], ['v1', 20],
  ['pexels', 11], ['v1', 19], ['pexels', 25], ['archive', 9],
  ['archive', 10], ['pexels', 7], ['pexels', 12], ['v1', 4],
  ['v1', 13], ['pexels', 26], ['v1', 23], ['pexels', 27],
  ['v1', 25], ['archive', 13], ['pexels', 13], ['v1', 26],
  ['pexels', 29], ['v1', 29], ['v1', 27], ['pexels', 28],
  ['v1', 30], ['v1', 1], ['archive', 11], ['v1', 11], ['pexels', 23], ['archive', 14]
];
const catalogueOf = (clip) => (/^ar-/.test(String(clip.sourceId)) ? 'archive' : (/^px-/.test(String(clip.sourceId)) ? 'pexels' : 'v1'));
const actualPairs = UNIFIED.map((clip) => catalogueOf(clip) + ':' + Number(clip.sourceNumber));
const referencePairs = REFERENCE_ORDER.map((pair) => pair[0] + ':' + pair[1]);
check('unified order: the reference holds 60 distinct pairs',
  referencePairs.length === 60 && new Set(referencePairs).size === 60, String(referencePairs.length));
check('unified order: 60 of 60 scenes match the reference',
  actualPairs.length === 60 && referencePairs.every((pair, index) => actualPairs[index] === pair),
  actualPairs.map((pair, index) => (pair === referencePairs[index] ? '' : (index + 1) + ':' + pair))
    .filter((entry) => entry).slice(0, 6).join(' '));
check('unified order: 60 unique source pairs',
  actualPairs.length === 60 && new Set(actualPairs).size === 60, String(new Set(actualPairs).size));
check('unified order: every scene resolves inside its own catalogue', UNIFIED.every((clip) => {
  const catalogue = catalogueOf(clip);
  const source = sourceList(catalogue).find((scene) => scene.id === clip.sourceId);
  if (!source) return false;
  const number = catalogue === 'v1' ? Number(/(\d+)$/.exec(source.id)[1]) : Number(source.order);
  return Number(clip.sourceNumber) === number && Number(clip.sourceOrder) === Number(source.order);
}));
check('unified order: both urls follow the archetype folder', UNIFIED.every((clip) => {
  const root = 'https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/' + clip.archetype + '/' + (clip.file || clip.sourceId);
  return ['persona', 'shadow', 'anima_animus', 'self'].indexOf(clip.archetype) !== -1 &&
    clip.url === root + '.mp4' && clip.url720 === root + '-720.mp4' && clip.url1080 === root + '-1080.mp4';
}));
check('unified: every scene names its media file', UNIFIED.every((clip) =>
  typeof clip.file === 'string' && clip.file.length > 0));

/* --------------------------------------------------------------------- files */

['app.js', 'audio.js', 'player.js', 'sw.js'].forEach((file) => {
  check('syntax ' + file, syntax(file));
});

const indexHtml = read('index.html');
const swSource = SW_SOURCE;
const appSource = read('app.js');
const styleSource = read('style.css');
const audioSource = read('audio.js');
const playerSource = read('player.js');
const masterBuild = read('.github/workflows/build-story-masters.yml');
const masterAudit = read('.github/workflows/master-audio-audit.yml');
const sceneSeconds = Number((audioSource.match(/var SCENE_SECONDS = (\d+);/) || [])[1]);
const STORY_EPISODES = [
  { key: 'journey_01', file: 'journey_01_vhod', route: 'journey', sceneFrom: 1, sceneTo: 2, seconds: 14 },
  { key: 'journey_02', file: 'journey_02_put', route: 'journey', sceneFrom: 3, sceneTo: 5, seconds: 21 },
  { key: 'journey_03', file: 'journey_03_prepyatstvie', route: 'journey', sceneFrom: 6, sceneTo: 8, seconds: 21 },
  { key: 'journey_04', file: 'journey_04_vstrecha', route: 'journey', sceneFrom: 9, sceneTo: 11, seconds: 21 },
  { key: 'journey_05', file: 'journey_05_poterya', route: 'journey', sceneFrom: 12, sceneTo: 14, seconds: 21 },
  { key: 'journey_06', file: 'journey_06_snova_put', route: 'journey', sceneFrom: 15, sceneTo: 17, seconds: 21 },
  { key: 'journey_07', file: 'journey_07_pogloshchenie', route: 'journey', sceneFrom: 18, sceneTo: 20, seconds: 21 },
  { key: 'stars_01', file: 'stars_01_probuzhdenie', route: 'stars', sceneFrom: 1, sceneTo: 2, seconds: 14 },
  { key: 'stars_02', file: 'stars_02_spusk', route: 'stars', sceneFrom: 3, sceneTo: 5, seconds: 21 },
  { key: 'stars_03', file: 'stars_03_bezdna', route: 'stars', sceneFrom: 6, sceneTo: 8, seconds: 21 },
  { key: 'stars_04', file: 'stars_04_ochishchenie', route: 'stars', sceneFrom: 9, sceneTo: 11, seconds: 21 },
  { key: 'stars_05', file: 'stars_05_voskhozhdenie', route: 'stars', sceneFrom: 12, sceneTo: 14, seconds: 21 },
  { key: 'stars_06', file: 'stars_06_svet', route: 'stars', sceneFrom: 15, sceneTo: 17, seconds: 21 },
  { key: 'stars_07', file: 'stars_07_vozrozhdenie', route: 'stars', sceneFrom: 18, sceneTo: 20, seconds: 21 }
];
const JOURNEY_AUDIO_EPISODES = STORY_EPISODES.filter((episode) => episode.route === 'journey');
const STARS_AUDIO_EPISODES = STORY_EPISODES.filter((episode) => episode.route === 'stars');
const AUDIO_V2_EPISODES = STORY_EPISODES.map((episode) => episode.file);
function storyEpisodeTableSource(route, name) {
  const block = audioSource.match(new RegExp('var ' + name + ' = \\[0\\]\\.concat\\(([\\s\\S]*?)\\n\\s*\\);'));
  if (!block) return false;
  const episodes = route === 'journey' ? JOURNEY_AUDIO_EPISODES : STARS_AUDIO_EPISODES;
  let previous = -1;
  for (const episode of episodes) {
    const needle = "repeat('" + episode.key + "', " + (episode.sceneTo - episode.sceneFrom + 1) + ")";
    const at = block[1].indexOf(needle);
    if (at < 0 || at < previous) return false;
    previous = at;
  }
  return true;
}
const rootLandingSource = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const landingDirSource = fs.existsSync(path.join(ROOT, 'landing', 'index.html'))
  ? fs.readFileSync(path.join(ROOT, 'landing', 'index.html'), 'utf8') : '';
const LIVE_APP_URL = 'https://digital-sanctuary.website.twcstorage.ru/';
const RUSTORE_URL = 'https://www.rustore.ru/catalog/app/ru.yoursanctuary.android';

check('production shell: raw test mode is off', /const RAW_TEST_MODE = false;/.test(playerSource));
check('production shell: test HUD markup and code are absent',
  !/id="testHud"/.test(indexHtml) && !/testHud|TEST_HUD_ARCHETYPES|updateTestHud/i.test(appSource));
check('production shell: test HUD styles are absent', !/#testHud/.test(styleSource));
check('seo: the app canonical is the live S3 address',
  indexHtml.indexOf('<link rel="canonical" href="' + LIVE_APP_URL + '">') !== -1 &&
  indexHtml.indexOf('app.yoursanctuary.ru') === -1);
check('seo: the parameterized app entry is noindex and install is not a parameter',
  /params\.get\('app'\) !== '1'/.test(indexHtml) &&
  /'noindex, follow'/.test(indexHtml) &&
  !/params\.get\('install'\)/.test(indexHtml));
check('seo: the main-domain landing keeps its self-canonical',
  rootLandingSource.indexOf('<link rel="canonical" href="https://yoursanctuary.ru/">') !== -1);
const visibleLandingCtas = (source) => {
  const actions = (source.match(/<div class="actions">([\s\S]*?)<\/div>/) || [])[1] || '';
  return Array.from(actions.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g), (match) => match[0]);
};
const landingCtaCheck = (source) => {
  const ctas = visibleLandingCtas(source);
  const watch = ctas.find((tag) => tag.indexOf('id="watch-now"') !== -1) || '';
  const menu = (source.match(/<nav class="menu-nav"[\s\S]*?<\/nav>/) || [''])[0];
  const menuLinks = Array.from(menu.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g), (match) => match[0]);
  const storeLinks = menuLinks.filter((tag) => tag.indexOf('href="' + RUSTORE_URL + '"') !== -1);
  const store = storeLinks[0] || '';
  return ctas.length === 1 &&
    source.split(RUSTORE_URL).length - 1 === 1 &&
    storeLinks.length === 1 &&
    ctas.every((tag) => /^<a\b/.test(tag)) &&
    (source.includes('data-entry-mode="preview"')
      ? watch.indexOf(' href="#entry-preview"') !== -1
      : source.includes('data-entry-mode="live"') &&
        watch.indexOf(' href="' + LIVE_APP_URL + '?app=1&amp;route=journey"') !== -1) &&
    watch.indexOf('data-app-href="' + LIVE_APP_URL + '?app=1&amp;route=journey"') !== -1 &&
    /data-entry-mode="(?:preview|live)"/.test(source) &&
    source.includes('id="entry-preview"') &&
    (source === rootLandingSource
      ? watch.includes('<span>Успокоиться</span>') && watch.includes('aria-label="Успокоиться — Путь"') &&
        source.includes("watch.setAttribute('aria-label', item.emotion + ' — ' + item.label)") &&
        source.includes("emotion: 'Вдохновиться'") && source.includes("emotion: 'Переключиться'")
      : /Войти в пространство/.test(watch)) &&
    store.indexOf('href="' + RUSTORE_URL + '"') !== -1 &&
    /target="_blank"/.test(store) &&
    /rel="noopener"/.test(store) &&
    /Установить приложение/.test(store) &&
    source.indexOf('install-pwa') === -1 &&
    source.indexOf('data-href=') === -1 &&
    source.indexOf('Скачать из') === -1 &&
    source.indexOf('id="open-browser"') === -1 &&
    source.indexOf('Открыть в браузере') === -1 &&
    source.indexOf('Смотреть в браузере') === -1 &&
    source.indexOf('app.yoursanctuary.ru') === -1 &&
    source.indexOf('<link rel="canonical" href="https://yoursanctuary.ru/">') !== -1 &&
    source.indexOf('href="https://yoursanctuary.ru/privacy.html"') !== -1 &&
    source.indexOf('https://paslinkin-glitch.github.io/yoursanctuary-feedback/') !== -1;
};
check('links: the main-domain landing offers one watch CTA and an install link in the menu', landingCtaCheck(rootLandingSource));
check('links: the landing source offers one watch CTA and an install link in the menu', landingCtaCheck(landingDirSource));
const landingFullscreenCheck = (source) =>
  source.indexOf("getElementById('watch-now')") !== -1 &&
  source.indexOf("createElement('iframe')") !== -1 &&
  source.indexOf("frame.id = 'sanctuary-app'") !== -1 &&
  source.indexOf("frame.requestFullscreen()") !== -1 &&
  source.indexOf("document.fullscreenElement || document.webkitFullscreenElement") !== -1 &&
  source.indexOf("window.location.href = appUrl(Boolean(suppressHint))") !== -1 &&
  source.indexOf("var launchKey = 'sanctuary.launch.seen'") !== -1 &&
  source.indexOf("url.searchParams.set('hint', '0')") !== -1 &&
  source.indexOf("frame.src = appUrl(seenBefore)") !== -1 &&
  source.indexOf("getElementById('install-rustore')") === -1 &&
  source.indexOf("querySelector('#install-rustore')") === -1;
check('links: the watch CTA can enter fullscreen from the landing on touch screens',
  landingFullscreenCheck(rootLandingSource) && landingFullscreenCheck(landingDirSource));
check('links: the RuStore CTA has no script interception in either landing copy',
  !/install-rustore[\s\S]{0,200}(?:addEventListener|onclick)/.test(rootLandingSource) &&
  !/install-rustore[\s\S]{0,200}(?:addEventListener|onclick)/.test(landingDirSource));

const cleanupGuard = (source) =>
  source.indexOf(String.raw`if (!/^(www\.)?yoursanctuary\.ru$/i.test(host)) return;`) !== -1 &&
  source.indexOf(String.raw`if (key.indexOf('sanctuary-shell-') === 0) caches.delete(key);`) !== -1;
check('landing: the retired shell cleanup never runs on the PWA origins',
  cleanupGuard(rootLandingSource) && cleanupGuard(landingDirSource));

check('stars: the third text action sits under the two existing actions',
  /id="journeyBtn"/.test(indexHtml) && /id="fateBtn"/.test(indexHtml) && /id="starsBtn"/.test(indexHtml) &&
  indexHtml.indexOf('id="journeyBtn"') < indexHtml.indexOf('id="fateBtn"') &&
  indexHtml.indexOf('id="fateBtn"') < indexHtml.indexOf('id="starsBtn"'));
check('stars: the action and the return label are bilingual',
  /starsAction: 'To the stars'/.test(appSource) && /starsAction: 'К звёздам'/.test(appSource) &&
  /el\.starsLabel\.textContent = pack\.starsAction/.test(appSource));
check('stars: the route is built from the explicit twenty scene catalogue',
  /function buildSession\(route\)/.test(appSource) && /window\.VIDEOS_STARS/.test(appSource) &&
  /starClips\.length !== STARS_TOTAL/.test(appSource));
check('stars: the 18 to 19 dissolve is 900 ms',
  /var STARS_JOIN_INDEX = 18;/.test(appSource) && /var STARS_FADE_MS = 900;/.test(appSource) &&
  /state\.route === 'stars' && index === STARS_JOIN_INDEX/.test(appSource));
check('stars: zero UI is the route class and a tap reveals the shared controls',
  /is-zero-ui/.test(appSource) && /is-stars-route/.test(appSource) &&
  /function setControls\(visible\)/.test(appSource));
check('stars: the final frame holds and opens the Return screen',
  /holdEnd/.test(playerSource) && /notifyEnd/.test(playerSource) &&
  /function handlePlayerEnd/.test(appSource) && /function openStarsFinale/.test(appSource));
check('stars: scene 20 start offset is applied by the player',
  /startTimeFor/.test(playerSource) && /incoming\.currentTime = startAt/.test(playerSource));
check('loop crossfade: a dedicated hidden ghost layer owns the repeat',
  /id="loopGhostVideo"/.test(indexHtml) &&
  /class="loop-ghost-video"/.test(indexHtml) &&
  /getElementById\('loopGhostVideo'\)/.test(playerSource) &&
  /var LOOP_XFADE_S = 0\.5;/.test(playerSource) &&
  /function armLoopCrossfade/.test(playerSource) &&
  /function beginLoopCrossfade/.test(playerSource) &&
  /function finishLoopHandback/.test(playerSource) &&
  /node\.id === 'loopGhostVideo'/.test(playerSource));
check('loop crossfade: the ghost is a full-bleed absolute layer under the stage tint',
  /\.loop-ghost-video \{[^}]*position: absolute;[^}]*inset: 0;[^}]*width: 100%;[^}]*height: 100%;[^}]*object-fit: cover;/s.test(styleSource) &&
  /\.loop-ghost-video \{[^}]*opacity: 0;[^}]*pointer-events: none;/s.test(styleSource) &&
  /\.loop-ghost-video\.is-loop-visible \{[^}]*opacity: 1;/s.test(styleSource) &&
  /\.player-video\.is-loop-fading \{[^}]*opacity: 0;/s.test(styleSource));
check('loop crossfade: calm viewing only, and any pointer cancels it',
  /function onLoopPointerStart/.test(playerSource) &&
  /function cancelLoopCrossfade/.test(playerSource) &&
  /if \(reducedMotion\(\)\) return false;/.test(playerSource) &&
  /if \(stallTimer \|\| stallRescue \|\| stallPending \|\| stormActive \|\| rapidTempo\) return false;/.test(playerSource) &&
  /if \(loopPointerDown \|\| Date\.now\(\) - loopPointerAt < LOOP_XFADE_POINTER_MS\) return false;/.test(playerSource));
check('loop seam: the repeat is a CSS veil over the video, never a second pipeline',
  /id="videoLoopVeil"/.test(indexHtml) &&
  /\.video-loop-veil\s*\{/.test(styleSource) &&
  /\.video-loop-veil\.is-loop-dim\s*\{/.test(styleSource) &&
  /\.video-loop-veil\.is-loop-hold\s*\{/.test(styleSource) &&
  /getElementById\('videoLoopVeil'\)/.test(playerSource) &&
  !/filter|backdrop-filter|mix-blend-mode/.test((styleSource.match(/\.video-loop-veil[\s\S]*?@media/) || [''])[0]));
check('loop seam: the veil never reads as a switched-off screen',
  /background:var\(--void\);/.test(styleSource) &&
  /\.video-loop-veil\.is-loop-dim\s*\{\s*opacity:\.85;/.test(styleSource) &&
  /\.video-loop-veil\.is-loop-hold\s*\{\s*opacity:\.85;/.test(styleSource) &&
  /transition:opacity var\(--loop-light-ms,300ms\) ease-in-out;/.test(styleSource));
check('loop seam: the fade covers the time that is actually left before the end',
  /var LOOP_DIM_S = 0\.45;/.test(playerSource) &&
  /var LOOP_LIGHT_MS = 300;/.test(playerSource) &&
  /var LOOP_SEAM_HOLD_MS = 450;/.test(playerSource) &&
  /function dimLoopSeam\(video\)/.test(playerSource) &&
  /Math\.max\(LOOP_DIM_MIN_MS, Math\.round\(left \* 1000\)\)/.test(playerSource) &&
  /dimLoopSeam\(video\);/.test(playerSource));
check('loop seam: the veil lifts the moment the repeat reports playing',
  /function watchLoopSeam\(video\)/.test(playerSource) &&
  /addEventListener\('playing', onLit\)/.test(playerSource) &&
  /addEventListener\('seeked', onLit\)/.test(playerSource) &&
  /function onLit\(\)/.test(playerSource) &&
  /liftLoopSeam\(\)/.test(playerSource));
check('loop seam: any scene handover or pause clears the veil',
  /function clearLoopSeam\(quick\)/.test(playerSource) &&
  /clearLoopSeam\(true\);/.test(playerSource) &&
  /clearLoopSeam\(false\);/.test(playerSource) &&
  /if \(video === current && !atEnd\(video\) && !loopXfadeActive && !loopXfadeHandback\)/.test(playerSource) &&
  /clearLoopSeam\(false\);[\s\S]{0,40}\}/.test(playerSource));
check('stars: the route uses the seven episode tracks in order',
  storyEpisodeTableSource('stars', 'STARS_MUSIC'));
check('journey: the route uses the seven episode tracks in order',
  storyEpisodeTableSource('journey', 'JOURNEY_MUSIC'));
check('audio: smoothstep envelopes have sixteen segments',
  /function easeGain/.test(audioSource) && /var ENVELOPE_STEPS = 16;/.test(audioSource) &&
  /i <= ENVELOPE_STEPS/.test(audioSource) && /i \/ ENVELOPE_STEPS/.test(audioSource) &&
  /easeGain\(t\)/.test(audioSource) && /function smoothGain/.test(audioSource));
check('stars: route switching resets the audio engine before a new session',
  /setRoute: setRoute/.test(audioSource) && /function setRoute\(route, options\)/.test(audioSource) &&
  /hardStop\(\)/.test(audioSource) && /SanctuaryAudio\.setRoute\(name\)/.test(appSource));
check('audio: the release plays only the owner masters, with no third-party credit',
  !/SCOTT BUCKLEY/.test(appSource) && !/SCOTT BUCKLEY/.test(read('README.md')) &&
  !/shadows-and-dust|penumbra|ephemera|the-climb|adrift-among-infinite-stars/.test(audioSource) &&
  /audio-v2\/music\//.test(read('README.md')) && /build_audio_v2\.py/.test(read('README.md')));

check('rain: the retired interactive module is gone', !exists('rain.js'));
check('rain: no active reference survives in the shell',
  !indexHtml.includes('rain.js') && !indexHtml.includes('rainCanvas') &&
  !appSource.includes('SanctuaryRain') && !appSource.includes('RAIN_INDEX') &&
  !playerSource.includes('nextReady') && !styleSource.includes('.rain-canvas') &&
  !swSource.includes('rain.js'));
check('shell: the release index is the working app, not the maintenance notice',
  /id="journeyBtn"/.test(indexHtml) && /id="playerCurrent"/.test(indexHtml) &&
  !/technical works/i.test(indexHtml) && !/Технические работы/i.test(indexHtml) &&
  !/class="notice"/.test(indexHtml));

check('service worker: version marker is numeric', /^\d+$/.test(VERSION), VERSION);
check('service worker: cache name follows the version', /const CACHE = 'sanctuary-shell-v' \+ VERSION/.test(swSource));
check('service worker: removes older shell caches', /CACHE_PREFIX/.test(swSource) && /caches\.delete/.test(swSource));
check('service worker: installs a fresh shell', /cache: 'reload'/.test(swSource));
check('service worker: never caches partial responses', /status === 200/.test(swSource));
check('app: registers the versioned worker without HTTP cache', appSource.includes("register('./sw.js?v=" + VERSION + "', { updateViaCache: 'none' })"));
check('audio: the music lives in its own audio-v2/music release prefix',
  /MUSIC_ROOT = 'https:\/\/s3\.twcstorage\.ru\/digital-sanctuary\/audio-v2\/music\/'/.test(audioSource));
check('audio: the ambience lives in its own audio-v2/amb release prefix',
  /AMB_ROOT = 'https:\/\/s3\.twcstorage\.ru\/digital-sanctuary\/audio-v2\/amb\/'/.test(audioSource));
const AUDIO_MUSIC = ['journey', 'tension', 'abyss', 'hope', 'stars_dark', 'stars_rise', 'stars_light'];
const AUDIO_AMB = ['wind', 'rain', 'river', 'ocean', 'fire', 'night', 'space'];
check('audio: seven music masters are declared and each names its own file',
  AUDIO_MUSIC.every((key) => new RegExp("\\n\\s+" + key + ": \\{ file: '" + key + "'").test(audioSource)),
  AUDIO_MUSIC.filter((key) => !new RegExp("\\n\\s+" + key + ": \\{ file: '" + key + "'").test(audioSource)).join(','));
check('audio: seven ambience recordings are declared and each names its own file',
  AUDIO_AMB.every((key) => new RegExp("\\n\\s+" + key + ": \\{ file: '" + key + "'").test(audioSource)),
  AUDIO_AMB.filter((key) => !new RegExp("\\n\\s+" + key + ": \\{ file: '" + key + "'").test(audioSource)).join(','));
const ambOffset = Number((audioSource.match(/var AMB_OFFSET_DB = (\d+);/) || [])[1]);
check('audio: the ambience bus is computed 18 dB under the music',
  ambOffset === 18 &&
  /var AMB_BUS = Math\.pow\(10, -AMB_OFFSET_DB \/ 20\);/.test(audioSource) &&
  /var ENABLE_AMBIENCE = false;/.test(audioSource) &&
  /ambBus\.gain\.value = ENABLE_AMBIENCE \? AMB_BUS : 0;/.test(audioSource),
  String(ambOffset));
check('audio: ambience is parked while its code stays ready for a later release',
  /var ENABLE_AMBIENCE = false;/.test(audioSource) &&
  /function ambBusLevel\(\) \{\s*return ENABLE_AMBIENCE && !rawFateSilence\(\) \? AMB_BUS : 0;/.test(audioSource) &&
  /if \(layer !== 'music' && !ENABLE_AMBIENCE\) return null;/.test(audioSource) &&
  /function setAmbience\(spec\) \{[\s\S]{0,80}if \(!ENABLE_AMBIENCE\) return false;/.test(audioSource) &&
  /function scheduleAmbience\([\s\S]{0,80}if \(!ENABLE_AMBIENCE\) return;/.test(audioSource) &&
  /ambienceGain: function \(\) \{ return ENABLE_AMBIENCE && !rawFateSilence\(\) \? MUSIC_GAIN \* AMB_BUS : 0; \}/.test(audioSource) &&
  /if \(ENABLE_AMBIENCE\) \{\s*if \(rawFateSilence\(\)\) muteRawAmbience\(\);\s*else scheduleAmbience\(number, AMB_DELAY_MS, 0\);/.test(audioSource) &&
  /ambienceEnabled: ENABLE_AMBIENCE/.test(audioSource));
check('audio: the ambience offset clears the music by 16-20 dB on the phone',
  isFinite(ambOffset) && ambOffset >= 16 && ambOffset <= 20, String(ambOffset));
const musicGain = Number((audioSource.match(/var MUSIC_GAIN = ([\d.]+);/) || [])[1]);
check('audio: the master runs at the designed 0.55 gain',
  isFinite(musicGain) && Math.abs(musicGain - 0.55) < 1e-9,
  String(musicGain));
check('audio: the ambience hands over in 0.75 s while the Fate takes keep one second',
  /var AMB_CROSSFADE = 0\.75;/.test(audioSource) &&
  /var AMB_IN = AMB_CROSSFADE;/.test(audioSource) && /var AMB_OUT = AMB_CROSSFADE;/.test(audioSource) &&
  /var CROSSFADE = 1\.0;/.test(audioSource) &&
  /var MUSIC_IN = CROSSFADE;/.test(audioSource) && /var MUSIC_OUT = CROSSFADE;/.test(audioSource) &&
  /var crossfade = Math\.max\(0, Number\(fade\) \|\| 0\) \|\| MUSIC_IN;/.test(audioSource) &&
  /voiceTarget\(record\), crossfade\)/.test(audioSource) &&
  /fadeVoice\(previous, crossfade\)/.test(audioSource));
check('audio: the ambience can layer the two beds the designer asked for',
  /var MAX_AMB_VOICES = 2;/.test(audioSource) &&
  /split\('\+'\)/.test(audioSource) && /function ambList/.test(audioSource) &&
  /function ambTrim/.test(audioSource));
check('audio: a phone gets one ambience voice at a time',
  /var MOBILE_AMB_VOICES = 1;/.test(audioSource) &&
  /isHandheld\(\) \? MOBILE_AMB_VOICES : MAX_AMB_VOICES/.test(audioSource) &&
  /function startMobileAmbience/.test(audioSource));
check('audio: legacy archetype labels map to the four folder names',
  /var LEGACY_ARCHETYPES = \{/.test(audioSource) &&
  /trickster: 'anima_animus'/.test(audioSource) &&
  /calm: 'self'/.test(audioSource) && /path: 'persona'/.test(audioSource));
check('audio: a limiter and a -1 dB ceiling protect the master from clipping',
  /var CEILING_DB = -1;/.test(audioSource) &&
  /var CEILING = Math\.pow\(10, CEILING_DB \/ 20\);/.test(audioSource) &&
  /createDynamicsCompressor/.test(audioSource) && /createWaveShaper/.test(audioSource) &&
  /limiter\.ratio\.value = 20;/.test(audioSource) &&
  /master\.connect\(limiter\)/.test(audioSource) &&
  /ceiling\.connect\(ctx\.destination\)/.test(audioSource));
check('audio: a continuous master is never restarted while it already sounds',
  /record === previous && record\.live && !record\.el\.paused/.test(audioSource) &&
  /if \(record\.starting\)/.test(audioSource) &&
  /if \(record\.starting\) \{[\s\S]{0,220}record\.pendingScene = scene;/.test(audioSource));
check('audio: the takes stream through media elements instead of decoded full-length buffers',
  /createMediaElementSource/.test(audioSource) && /el\.loop = !spec\.master && !spec\.stream;/.test(audioSource) &&
  audioSource.indexOf('decodeAudioData') === -1 && audioSource.indexOf('createBufferSource') === -1);
check('audio: a single M4A format replaces the old WebM branch',
  /var FORMAT = 'm4a';/.test(audioSource) && audioSource.indexOf('audio/webm') === -1);
check('audio: the scene tables address the three routes',
  /var SCENE_MUSIC = \{/.test(audioSource) && /var SCENE_AMB = \{/.test(audioSource) &&
  /journey: JOURNEY_MUSIC/.test(audioSource) && /stars: STARS_MUSIC/.test(audioSource) &&
  /var FATE_ARCHETYPE_MUSIC = \{/.test(audioSource) &&
  /fate: \[0\]\.concat\(FATE_AMB_CYCLE, FATE_AMB_CYCLE\)/.test(audioSource));
check('audio: the four fate archetypes own their palettes',
  /persona: \['journey', 'tension'\]/.test(audioSource) &&
  /shadow: \['stars_dark', 'abyss'\]/.test(audioSource) &&
  /anima_animus: \['abyss', 'tension'\]/.test(audioSource) &&
  /self: \['stars_rise', 'stars_light', 'hope'\]/.test(audioSource));
check('audio: a Fate take leaves over the 3.5 s archetype dissolve',
  /var ARCHETYPE_CROSSFADE = 3\.5;/.test(audioSource) &&
  /setMusic\(next, ARCHETYPE_CROSSFADE\)/.test(audioSource) &&
  /fadeVoice\(previous, crossfade\)/.test(audioSource));
check('audio: the Fate score is a random stream, independent of the archetype and the frame',
  /var FATE_RANDOM_TRACKS = \[/.test(audioSource) &&
  (audioSource.match(/stream: true/g) || []).length === 7 &&
  /function selectFateTrack/.test(audioSource) && /function advanceFateTrack/.test(audioSource) &&
  /var fateKey = fatePoolKey\(currentFateTrack\) \|\| selectFateTrack\(\);/.test(audioSource) &&
  audioSource.indexOf('fate: FATE_MUSIC') === -1);
check('audio: no local audio assets are referenced', audioSource.indexOf('assets/audio') === -1);

check('audio: the fourteen story episodes are declared with their files',
  STORY_EPISODES.every((episode) =>
    new RegExp("\\n\\s+" + episode.key + ": \\{ file: 'story/" + episode.file + "', level: 1 \\}").test(audioSource)),
  STORY_EPISODES.filter((episode) =>
    !new RegExp("\\n\\s+" + episode.key + ": \\{ file: 'story/" + episode.file + "', level: 1 \\}").test(audioSource))
    .map((episode) => episode.key).join(','));
check('audio: musicFor returns the per-scene episode key instead of a master',
  /if \(activeRoute === 'fate'\)/.test(audioSource) &&
  /return table\[number\] \|\| '';/.test(audioSource) &&
  !/return activeRoute \+ '_master';/.test(audioSource) &&
  /return storyKey\(fateKey\) \? '' : fateKey;/.test(audioSource));
check('audio: the two old masters remain as reserve and are no longer selected',
  /journey_master: \{ file: 'journey_master', level: 1, master: true \}/.test(audioSource) &&
  /stars_master: \{ file: 'stars_master', level: 1, master: true \}/.test(audioSource));
check('audio: story blocks end on 14, 35, 56, 77, 98 and 119 seconds',
  JOURNEY_AUDIO_EPISODES.slice(0, -1).map((episode) => episode.sceneTo * sceneSeconds).join(',') === '14,35,56,77,98,119');
check('audio: hybrid sync reads the presented frame and falls back to the 7 s formula',
  /function videoTime/.test(audioSource) && /player\.active\(\)/.test(audioSource) &&
  /var target = \(scene - 1\) \* SCENE_SECONDS \+ elapsedFor\(scene\) \+ syncOffset;/.test(audioSource) &&
  /return Math\.max\(0, now\(\) - sceneStartedAt\);/.test(audioSource) &&
  /videoRef\.base === null \? 0 : videoRef\.base/.test(audioSource));
check('audio: within 0.3 s nothing moves, 0.3-1.0 s is closed by 0.98-1.02 and the rate returns to 1',
  /var SYNC_DEADBAND = 0\.3;/.test(audioSource) &&
  /var SYNC_SEEK_AT = 1\.0;/.test(audioSource) &&
  /var SYNC_SLOW = 0\.98;/.test(audioSource) && /var SYNC_FAST = 1\.02;/.test(audioSource) &&
  /drift > 0 \? SYNC_FAST : SYNC_SLOW/.test(audioSource) &&
  /setRate\(record, 1\)/.test(audioSource));
check('audio: the one corrective seek waits 500 ms and a new swipe cancels it',
  /var SYNC_SETTLE_MS = 500;/.test(audioSource) && /function planSeek/.test(audioSource) &&
  /if \(token !== swipeSeq\) return;/.test(audioSource) &&
  /var SEEK_FADE = 0\.4;/.test(audioSource) &&
  /rampParam\(record\.gain\.gain, 0, SEEK_FADE\)/.test(audioSource) &&
  /SEEK_FADE \* 1000 \+ SEEK_LEAD_MS/.test(audioSource));
check('audio: every gain ramp starts from the real envelope, never AudioParam.value',
  /function envelopeValue/.test(audioSource) &&
  /var current = envelopeValue\(param, at\);/.test(audioSource) &&
  /param\.setValueAtTime\(current, at\);/.test(audioSource) &&
  /saveEnvelope\(param, \{ from: current, to: value, start: at, end: at \+ span \}\);/.test(audioSource) &&
  !/var current = Number\(param\.value\)/.test(audioSource));
check('audio: a route hard stop fades every voice before it pauses',
  /var HARD_STOP_FADE = 0\.12;/.test(audioSource) &&
  /if \(record\.gain\) rampParam\(record\.gain\.gain, 0, HARD_STOP_FADE\);/.test(audioSource) &&
  /scheduleVoicePause\(record, HARD_STOP_FADE\);/.test(audioSource) &&
  !/record\.gain\.gain\.value = 0;[\s\S]{0,80}record\.el\.pause\(\)/.test(audioSource));
check('audio: play() is handled as a promise and a blocked gesture is retried from the next tap',
  /function playFailure/.test(audioSource) && /name === 'NotAllowedError'/.test(audioSource) &&
  /gestureNeeded = true/.test(audioSource) && /Promise\.resolve\(attempt\)\.then/.test(audioSource));
check('audio: unmuting resumes the AudioContext, not only the mute flag',
  /if \(ctx\) resumeContext\(\);/.test(audioSource) && /ctx\.resume\(\)/.test(audioSource));
check('audio: the newest swipe owns an in-flight load and the stale request is dropped',
  /if \(record\.starting\) \{/.test(audioSource) &&
  /if \(record\.starting\) \{[\s\S]{0,220}record\.pendingScene = scene;/.test(audioSource) &&
  /token !== musicRequest/.test(audioSource));
check('audio: a held final pixel never drags the score back and a closed session resets the depth',
  /function videoFrozen/.test(audioSource) && /if \(videoFrozen\(\)\)/.test(audioSource) &&
  /depth = 1;/.test(audioSource));
check('audio: the ambience waits 800 ms and yields while the video buffers',
  /var AMB_DELAY_MS = 800;/.test(audioSource) &&
  /videoBuffering\(\) && attempts < AMB_RETRIES/.test(audioSource) &&
  /preload = layer === 'music' \? 'metadata' : 'none'/.test(audioSource));
check('audio: Journey 18-20 is the ocean bed and never the river',
  /\/\* 18-20 absorption    \*\/ 'ocean\+wind', 'ocean\+wind', 'ocean\+wind'/.test(audioSource));
check('workflow: the old master builder is now a manual read-only verifier',
  /^on:\s*\n\s*workflow_dispatch:/m.test(masterBuild) &&
  !/^\s*push:/m.test(masterBuild) &&
  !/aws\b|s3:\/\/|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|acrossfade|loudnorm/.test(masterBuild) &&
  STORY_EPISODES.every((episode) => masterBuild.includes(episode.file)),
  masterBuild.slice(0, 220));
check('audio: the published retained masters are audited for duration, CORS and a 206 range',
  /d>=140 && d<=150/.test(masterAudit) && /test "\$status" = 206/.test(masterAudit) &&
  /access-control-allow-origin/.test(masterAudit));
check('audio: story episodes keep twenty 7 s frames and the retained master ceiling',
  sceneSeconds === 7 && /var CEILING_DB = -1;/.test(audioSource), String(sceneSeconds));
check('app: the audio is called with the scene number',
  /SanctuaryAudio\.play\(state\.index \+ 1, clip\.archetype\)/.test(appSource) &&
  /SanctuaryAudio\.play\(task\.scene, task\.archetype\)/.test(appSource) &&
  !/SanctuaryAudio\.play\(clip\.stage/.test(appSource));
check('app: interactive mist is absent', !/SanctuaryMist|mistCanvas|mist\.js/.test(appSource + indexHtml));
check('app: all routes use the long closing fade',
  /SanctuaryAudio\.stop\(FINAL_CLOSING_FADE_MS\)/.test(appSource) &&
  /var FINAL_CLOSING_FADE_MS = 4\.2;/.test(appSource));
check('app: mute is hard-gated in the audio engine',
  /SanctuaryAudio\.setMuted\(state\.muted\)/.test(appSource) &&
  /if \(state\.muted\) return;/.test(appSource));
check('app: audio waits for the player instead of delaying the first frame',
  /window\.SanctuaryPlayer\.show\(clip, following, \{[^}]*fadeMs: fadeMs[^}]*retry: Boolean\(opts\.retry\)[^}]*\}\);/.test(appSource) &&
  !/state\.mistPending = mistNow;[\s\S]{0,220}startPendingAudio\(\);/.test(appSource));
check('player: reads network preferences without device memory or core cutoffs',
  /navigator\.connection/.test(playerSource) && !/deviceMemory|hardwareConcurrency/.test(playerSource));
check('player: prefers 1080 with a 720 fallback',
  /return clip\.url1080 \|\| clip\.url720 \|\| clip\.url/.test(playerSource) &&
  /return clip\.url720 \|\| clip\.url1080 \|\| clip\.url/.test(playerSource));
check('player: the ordinary handoff starts at 450 ms',
  /var FADE_MS = 450;/.test(playerSource) && /var FRAME_SETTLE_MS = 900;/.test(playerSource));
check('player: a handoff waits for seek settle and a presented frame',
  /function whenFramePresented/.test(playerSource) &&
  /video\.seeking/.test(playerSource) &&
  /requestVideoFrameCallback/.test(playerSource) &&
  /waitPaint/.test(playerSource));
check('player: the outgoing frame stays on screen under the incoming ramp',
  /outgoing\.classList\.add\('is-outgoing'\)/.test(playerSource) &&
  /outgoingUntil = duration > 0 \? Date\.now\(\) \+ duration : 0;/.test(playerSource) &&
  /\.player-video\.is-outgoing\s*\{[^}]*opacity:\s*1/.test(styleSource) &&
  /transition:\s*opacity var\(--fade-ms,\s*320ms\) linear/.test(styleSource));
check('player: an incoming slot stays transparent until its own frame paints',
  /\.player-video\s*\{[^}]*background:\s*transparent/s.test(styleSource) &&
  !/\.player-video\s*\{[^}]*background:\s*var\(--void\)/s.test(styleSource) &&
  /\.stage\s*\{[^}]*background:\s*var\(--void\)/s.test(styleSource));
check('player mobile: the crossfade is capped at 100 ms',
  /var MOBILE_FADE_MS = 100;/.test(playerSource) &&
  /if \(isMobileDevice\(\)\) duration = Math\.min\(duration, MOBILE_FADE_MS\);/.test(playerSource));
check('player mobile: swipes inside 300 ms hard-cut and keep the spare quiet',
  /var FAST_TEMPO_MS = 300;/.test(playerSource) &&
  /var FAST_TEMPO_QUIET_MS = 600;/.test(playerSource) &&
  /function noteRequestTempo/.test(playerSource) &&
  /request\.fadeMs = 0;/.test(playerSource) &&
  /if \(rapidTempo\) return false;/.test(playerSource) &&
  /if \(stormActive \|\| rapidTempo\) \{/.test(playerSource) &&
  /if \(duration > 0\) schedulePause\(outgoing, duration \+ 20\);[\s\S]{0,80}else releaseOutgoing\(outgoing\);/.test(playerSource));
check('player mobile: the released slot pauses without a new load or src',
  /if \(!backgroundLoadAllowed\(\)\) \{[\s\S]{0,260}video\.pause\(\);[\s\S]{0,140}video\.preload = 'none';[\s\S]{0,80}return;/.test(playerSource) &&
  !/if \(!backgroundLoadAllowed\(\)\) \{[\s\S]{0,260}releaseSlot\(video\)/.test(playerSource));
check('player mobile: hi-res, audio warm and speculative prewarm stay off the light tier',
  /function constrainedLink\(\) \{[\s\S]{0,220}if \(isMobileDevice\(\)\) return true;/.test(playerSource) &&
  /function backgroundLoadAllowed\(\) \{[\s\S]{0,80}return !constrainedLink\(\);/.test(playerSource) &&
  /function hiResAllowed\(clip\) \{[\s\S]{0,140}return false;/.test(playerSource) &&
  /function canWarmAudio\(\) \{[\s\S]{0,260}return false;/.test(playerSource));
check('player mobile: a deliberate forward drag may prime only the next light frame',
  /var MOBILE_DRAG_INTENT = true;/.test(playerSource) &&
  /function canDragIntent\(clip\) \{/.test(playerSource) &&
  /if \(!MOBILE_DRAG_INTENT \|\| !isMobileDevice\(\)\) return false;/.test(playerSource) &&
  /clip\.id !== nextClip\.id/.test(playerSource) &&
  /if \(stormActive \|\| deferredShow \|\| pending\) return false;/.test(playerSource) &&
  /if \(loopInFlight \|\| stallTimer \|\| stallRescue \|\| stallPending \|\| hiResPending \|\| hiResSwap\) return false;/.test(playerSource) &&
  /if \(isMobileDevice\(\)\) \{[\s\S]{0,80}if \(!canDragIntent\(clip\)\) return false;/.test(playerSource));
check('layout: the stage is one fixed screen with full-bleed video layers',
  /\.stage \{[^}]*position: fixed;[^}]*inset: 0;[^}]*overflow: hidden;/s.test(styleSource) &&
  /\.stage-videos \{[^}]*position: absolute;[^}]*inset: 0;[^}]*pointer-events: none;/s.test(styleSource) &&
  /\.video-slots \{[^}]*position: absolute;[^}]*inset: 0;/s.test(styleSource) &&
  /\.player-video \{[^}]*position: absolute;[^}]*inset: 0;[^}]*width: 100%;[^}]*height: 100%;[^}]*object-fit: cover;/s.test(styleSource) &&
  /#playerCurrent, #playerNext \{[^}]*position: absolute;[^}]*inset: 0;[^}]*width: 100%;[^}]*height: 100%;[^}]*object-fit: cover;/s.test(styleSource) &&
  /\.stage \.hud, \.stage \.stage-top, \.stage \.stage-bottom, \.stage \.stage-bottom-bar,/.test(styleSource));
check('layout: swipe dragging never moves or stacks the two video layers',
  !/dragFollow/.test(appSource) &&
  !/is-swipe-preview/.test(appSource + styleSource) &&
  !/\.stage\.is-dragging \.player-video/.test(styleSource) &&
  !/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(styleSource) &&
  /\.stage \.stage-audio, \.stage \.stage-hold-hint, \.stage \.stage-share \{ pointer-events: auto; touch-action: none; \}/.test(styleSource));
{
  const dragStart = appSource.indexOf("on(el.stage, 'touchstart'");
  const dragEnd = appSource.indexOf("on(el.stage, 'wheel'");
  const dragBlock = dragStart !== -1 && dragEnd > dragStart ? appSource.slice(dragStart, dragEnd) : '';
  check('gesture: stage touch handlers stay passive and never cancel the browser gesture',
    /on\(el\.stage, 'touchstart'[\s\S]*?\{ passive: true \}\);/.test(dragBlock) &&
    /on\(el\.stage, 'touchmove'[\s\S]*?\{ passive: true \}\);/.test(dragBlock) &&
    !/preventDefault\(/.test(dragBlock));
}
check('player mobile: only the next frame is warmed after a settled cut',
  /var MOBILE_PREWARM_QUIET_MS = 500;/.test(playerSource) &&
  /var MOBILE_PREWARM_EDGE_S = 2;/.test(playerSource) &&
  /function warmTargetFor\(forward\) \{[\s\S]{0,140}if \(isMobileDevice\(\)\) return forward \|\| null;/.test(playerSource) &&
  /function canPrewarm\(\) \{[\s\S]{0,800}if \(isMobileDevice\(\)\) \{[\s\S]{0,700}Date\.now\(\) - lastShowAt < MOBILE_PREWARM_QUIET_MS/.test(playerSource) &&
  /outgoingUntil > Date\.now\(\)/.test(playerSource) &&
  /current\.paused \|\| current\.ended \|\| current\.readyState < 2/.test(playerSource) &&
  /total - MOBILE_PREWARM_EDGE_S/.test(playerSource) &&
  /if \(!backgroundLoadAllowed\(\) && !isMobileDevice\(\)\)/.test(playerSource) &&
  /if \(isMobileDevice\(\)\) \{[\s\S]{0,180}prewarm\(clip\);\s*return;/.test(playerSource) &&
  /isMobileDevice\(\)\s*\?\s*Math\.max\(PREWARM_QUIET_MS, MOBILE_PREWARM_QUIET_MS\)\s*:\s*PREWARM_QUIET_MS/.test(playerSource));
check('player: reusing a slot inside the ramp seals the visible frame first',
  /function sealCurrent/.test(playerSource) &&
  /incoming !== current && incoming\.classList\.contains\('is-outgoing'\)/.test(playerSource) &&
  /\.player-video\.is-sealed\s*\{[^}]*opacity:\s*1[^}]*transition:\s*none/s.test(styleSource));
check('player: reduced motion cuts directly to the ready frame',
  /function reducedMotion/.test(playerSource) &&
  /var duration = reducedMotion\(\) \? 0 :/.test(playerSource));
check('app: route transition timings are shared by every route',
  /var ROUTE_TRANSITIONS = \{/.test(appSource) &&
  /function transitionProfile/.test(appSource) &&
  /defaultMs: TRANSITION_MS/.test(appSource));
check('audio: a backward swipe reuses the recording that is still cached',
  /if \(store\[key\]\) return store\[key\];/.test(audioSource) &&
  /var record = voiceFor\('music', key\);/.test(audioSource));
check('player: a failed 1080 load can switch to 720 for that clip',
  /function loadFallback/.test(playerSource) && playerSource.includes("fallbackUrl(currentClip, src)"));
check('player: start waits for real download progress before a fallback',
  /function whenPlayable/.test(playerSource) &&
  /function progressState/.test(playerSource) &&
  /PROGRESS_STALL_MS/.test(playerSource) &&
  /progress\.moving && tries < MAX_WAIT_EXTENDS/.test(playerSource));
check('player: a hovered 720p gets a bounded reload instead of an endless loop',
  /MAX_720_RELOADS = 2/.test(playerSource) &&
  /stallRetries < MAX_720_RELOADS/.test(playerSource) &&
  /function forceReload/.test(playerSource));
check('player: a visible stall retries the same clip in 720p through the spare slot',
  /var STALL_MS = 2000/.test(playerSource) && /function rescueStalled/.test(playerSource) &&
  /addEventListener\('waiting'/.test(playerSource) && /addEventListener\('stalled'/.test(playerSource));
check('player: ordinary scenes loop natively and explicit finales hold',
  /function nativeLoopFor\(clip\)/.test(playerSource) &&
  /target\.loop = nativeLoopFor\(currentClip\)/.test(playerSource) &&
  /if \(video\.loop\) return false;/.test(playerSource) &&
  /if \(video\.loop\) \{[\s\S]{0,120}notifyLoop\(\);[\s\S]{0,40}return;/.test(playerSource) &&
  /addEventListener\('ended'/.test(playerSource) &&
  /video\.duration - 0\.05/.test(playerSource) &&
  /if \(!holdAtEnd\(currentClip\)\)/.test(playerSource));
check('audio: story episodes are native loops; the retained masters stay reserve',
  STORY_EPISODES.every((episode) =>
    new RegExp("\\n\\s+" + episode.key + ": \\{ file: 'story/" + episode.file + "', level: 1 \\}").test(audioSource)) &&
  /el\.loop = !spec\.master && !spec\.stream;/.test(audioSource) &&
  /if \(record\.master\) \{\s*sceneStartedAt = now\(\);/.test(audioSource) &&
  /function scheduleVoicePause/.test(audioSource) &&
  /crossfade=d=/.test(read('scripts/build_audio_v2.py')));
check('player: a blocked play() is reported instead of silently freezing',
  /function onPlayBlocked/.test(playerSource) &&
  /NotAllowedError/.test(playerSource));
check('app: a video failure during pause is deferred until resume',
  /state\.pendingFrameError = clip/.test(appSource) && /state\.frameReady = false/.test(appSource) &&
  /var pendingError = state\.pendingFrameError/.test(appSource) &&
  /handleFrameError\(pendingError\)/.test(appSource));
check('player: readiness is reported separately from playback start', /onReady:\s*null/.test(playerSource) &&
  /function notifyReady/.test(playerSource));
check('app: readiness callback remains connected', /SanctuaryPlayer\.onReady = handleFrameReady/.test(appSource));
check('app: scene 13 has no drop interaction or extra overlay',
  !indexHtml.includes('rainGlass') && !appSource.includes('collectDropsAt') &&
  !appSource.includes('startRain') && !appSource.includes('rainTap'));
check('app: a failed scene offers an explicit retry or skip',
  /function showSceneError/.test(appSource) && /function retryScene/.test(appSource) &&
  /function skipScene/.test(appSource) &&
  /id="sceneRetryBtn"/.test(indexHtml) && /id="sceneSkipBtn"/.test(indexHtml));
const frameErrorBody = (appSource.match(/function handleFrameError\(clip\) \{([\s\S]*?)\n  \}/) || [])[1] || '';
check('app: exiting a session never marks it complete',
  /function abortSession/.test(appSource) &&
  /state\.completed = true/.test(appSource) &&
  /abortSession\('scene-skip'\)/.test(appSource) &&
  frameErrorBody.length > 0 && frameErrorBody.indexOf('endSession') === -1 &&
  frameErrorBody.indexOf('showSceneError') !== -1);
check('app: the system Back and Escape leave the session',
  /window\.history\.pushState/.test(appSource) && /on\(window, 'popstate'/.test(appSource) &&
  /abortSession\('back'\)/.test(appSource) && /abortSession\('escape'\)/.test(appSource));
check('app: the player menu has no visual close cross',
  !/id="exitBtn"/.test(indexHtml) && !/stage-exit|route-exit/.test(styleSource) && !/exitBtn/.test(appSource) &&
  /abortSession\('escape'\)/.test(appSource) && /abortSession\('back'\)/.test(appSource));
check('player: the full menu is always visible and zero-ui no longer hides it',
  !/\.stage:not\(\.is-controls-visible\) \.stage-progress/.test(styleSource) &&
  !/\.stage\.is-zero-ui \.stage-top,/.test(styleSource) &&
  !/\.stage\.is-zero-ui \.stage-counter \{ display: none/.test(styleSource) &&
  /\.stage \.stage-progress,\s*\.stage \.stage-bottom-bar \{ opacity:1; visibility:visible; \}/.test(styleSource));
check('index: two playback slots plus one hidden loop ghost and no background video',
  (indexHtml.match(/<video\b[^>]*class="player-video"/g) || []).length === 2 &&
  (indexHtml.match(/<video\b/g) || []).length === 3 &&
  /<video id="loopGhostVideo" class="loop-ghost-video" muted playsinline webkit-playsinline disablepictureinpicture preload="none" aria-hidden="true"/.test(indexHtml));
check('index: both slots are named', indexHtml.indexOf('id="playerCurrent"') !== -1 && indexHtml.indexOf('id="playerNext"') !== -1);
check('background: internal entrance has CSS ambient light and no video',
  /<div class="entry-bg" aria-hidden="true"><\/div>/.test(indexHtml) &&
  !/entryBgImage|main-bg\.webp|brandVideo|branding-loop|branding\/brand-video|brand-video\.js/.test(indexHtml) &&
   /#entry:not\(\[hidden\]\) \.entry-bg\s*\{[^}]*radial-gradient/.test(styleSource) && !/entry-portal-v23[45]\.webp/.test(styleSource));
const landingHtml = fs.readFileSync(path.join(ROOT, 'landing', 'index.html'), 'utf8');
const rootLandingHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const liveBackgrounds = Array.from(rootLandingHtml.matchAll(/image: 'assets\/(landing-[\w-]+)\.webp', video: 'assets\/\1\.mp4'/g), m => m[1]);
check('background: live uses local motion with matching stills, preview keeps static photographs',
  liveBackgrounds.length === 3 &&
  ['journey','stars','freedom'].every((route, i) =>
    liveBackgrounds[i].startsWith('landing-' + route + '-') &&
    ['.webp','.mp4'].every(ext => fs.statSync(path.join(ROOT, 'assets', liveBackgrounds[i] + ext)).size > 0) &&
    landingHtml.includes('assets/slide-' + route + '.webp')) &&
  rootLandingHtml.includes('<img class="scene-image" src="assets/' + liveBackgrounds[0] + '.webp"') &&
  rootLandingHtml.includes('<video class="scene-video" muted playsinline loop preload="none"') &&
  rootLandingHtml.includes('!reduceMotion.matches') && rootLandingHtml.includes('connection.saveData') &&
  rootLandingHtml.includes('photoVideo.src = next') &&
  /\.scene img,\.scene video\{width:100%;height:100%;display:block;object-fit:cover/.test(rootLandingHtml) &&
  /<img class="scene-image" src="assets\/slide-journey\.webp"/.test(landingHtml) &&
  !/<video\b|background\.webm|scene-video/.test(landingHtml) &&
  !/images\.unsplash\.com|fonts\.(?:googleapis|gstatic)\.com/.test(landingHtml + rootLandingHtml) &&
  /\.scene img\{width:100%;height:100%;display:block;object-fit:cover/.test(landingHtml));
check('background: the entrance photograph is a web-sized WebP',
  ['app/assets/main-bg.webp', 'landing/main-bg.webp', 'main-bg.webp'].every((file) => {
    const bytes = fs.statSync(path.join(ROOT, file)).size;
    return bytes >= 250 * 1024 && bytes <= 550 * 1024;
  }));
check('background: boot splash uses dark placeholder with restrained logo animation',
  /\.boot-splash \{\s*background:#101110;/.test(styleSource) &&
  !/main-bg\.webp/.test(styleSource) &&
  /ysBootMarkIn/.test(styleSource) && /ysBootMarkGlow/.test(styleSource) &&
  /filter:drop-shadow/.test(styleSource) &&
  /@media\(prefers-reduced-motion:reduce\) \{\s*\.boot-splash \.boot-mark \{ animation:none!important;/.test(styleSource));
check('player: the surplus-slot reaper keeps its brandVideo and loop ghost guards',
  /if \(node\.id === 'brandVideo' \|\| node\.id === 'loopGhostVideo'\) continue;/.test(playerSource));

const versionHits = new Set();
[['index.html', indexHtml], ['sw.js', swSource], ['style.css', styleSource], ['app.js', appSource]].forEach(([file, text]) => {
  Array.from(text.matchAll(/\?v=(\d+)/g)).forEach((match) => versionHits.add(match[1]));
});
check('version: every ?v= marker is v' + VERSION, versionHits.size === 1 && versionHits.has(VERSION), [...versionHits].join(','));

/* shell completeness */
const shellBlock = swSource.match(/const SHELL = \[([\s\S]*?)\];/);
const SHELL = shellBlock ? Array.from(shellBlock[1].matchAll(/'([^']+)'/g), (match) => match[1]) : [];
check('service worker: shell list found', SHELL.length >= 15, String(SHELL.length));
SHELL.forEach((entry) => {
  check('shell path is relative: ' + entry, entry.indexOf('/') !== 0);
  const file = entry.replace(/^\.\//, '').replace(/\?.*$/, '');
  check('shell file exists: ' + file, exists(file));
});
const shellFiles = new Set(SHELL.map((entry) => entry.replace(/^\.\//, '').replace(/\?.*$/, '')));
const manifest = JSON.parse(read('manifest.json'));
check('manifest: the unlinked identity stays fullscreen portrait starting at the app entry',
  manifest.display === 'fullscreen' &&
  Array.isArray(manifest.display_override) && manifest.display_override[0] === 'fullscreen' &&
  manifest.orientation === 'portrait' &&
  manifest.start_url === './?app=1' && manifest.scope === '/');
check('manifest: the project name is «Твое пространство»',
  manifest.name === 'Твое пространство' && manifest.short_name === 'Твое пространство' &&
  /<span class="stage-brand">Твое пространство<\/span>/.test(indexHtml) &&
  !/stage-brand-mark/.test(indexHtml + styleSource) &&
  /brand: 'Твое пространство'/.test(appSource));
check('manifest: both ordinary and maskable icons are present and exist',
  Array.isArray(manifest.icons) && manifest.icons.length >= 3 && manifest.icons.some(icon => icon.purpose === 'maskable') && manifest.icons.some(icon => icon.purpose === 'any') &&
  manifest.icons.every((icon) => icon.src.indexOf('./') === 0 && exists(icon.src.replace(/^\.\//, '').replace(/\?.*$/, ''))));
const diagnosticsSource = read('diagnostics.js');
check('version: shell, manifest and diagnostics are synchronized at v242',
  VERSION === '242' &&
  /sanctuary-shell-v242/.test(swSource) &&
  /PANEL_VERSION = '242'/.test(diagnosticsSource) &&
  /application shell \(v242\)/.test(appSource) &&
  manifest.icons.every((icon) => /\?v=242$/.test(icon.src)) &&
  !/\.\/manifest\.json\?v=/.test(indexHtml) &&
  !/\?v=(?:202|203|204|205|206|207|208|209|210|211|212|213|214|215|216|217|218|219|220|221)/.test(indexHtml + swSource + styleSource + appSource + JSON.stringify(manifest)));
['index.html', 'style.css', 'app.js', 'player.js', 'audio.js', 'videos-data.js', 'videos-pexels.js', 'videos-unified.js', 'manifest.json'].forEach((file) => {
  check('shell covers ' + file, shellFiles.has(file));
});
check('service worker: no background media is part of the shell',
  !/branding-loop|branding\/|brand-video\.js/.test(swSource) && !SHELL.some((entry) => /\.(?:mp4|webm)(?:\?|$)/i.test(entry)));
check('service worker: no unused entrance photograph is precached',
  !SHELL.some((entry) => /main-bg\.webp/.test(entry)));

/* v212 — the share control and the route-aware audio control. */
check('share: the stage overlay carries an icon-only share button and a copied-link notice',
  /id="stageShareBtn"/.test(indexHtml) && !/id="stageShareLabel"/.test(indexHtml) &&
  !/stage-share-label/.test(indexHtml) &&
  /id="stageShareNote"/.test(indexHtml) &&
  /class="stage-share"/.test(indexHtml) && /role="status"/.test(indexHtml));
check('share: the player uses the system share sheet and copies the canonical link as fallback',
  /navigator\.share/.test(appSource) && /navigator\.clipboard/.test(appSource) &&
  /SHARE_URL = 'https:\/\/yoursanctuary\.ru\/\?app=1'/.test(appSource) &&
  /title: SHARE_TITLE/.test(appSource) && /url: SHARE_URL/.test(appSource) &&
  /shareCopied/.test(appSource) && /SHARE_TITLE = 'Твое пространство'/.test(appSource));
check('share: share opens without a library, an import or a network request',
  !/\bimport\s/.test(appSource) && !/url\(['"]?https?:[^)]*share/i.test(styleSource));
check('share: the share button keeps its click but does not swallow the stage gesture',
  /if \(el\.stageShareBtn\) \{[\s\S]{0,320}on\(el\.stageShareBtn, 'click'/.test(appSource) &&
  !/on\(el\.stageShareBtn, 'touchstart'/.test(appSource) &&
  !/on\(el\.stageShareBtn, 'mousedown'/.test(appSource) &&
  /if \(consumeControlSwipeClick\(\)\) return;\s*shareStage\(\);/.test(appSource) &&
  /function shareStage\(\) \{\s*if \(!state\.inside \|\| state\.finaleOpen \|\| state\.storyActive\) return;/.test(appSource));
check('gesture: stage controls forward vertical drags to the stage handler',
  !/on\(el\.stageAudioBtn, 'touchstart'/.test(appSource) &&
  !/on\(el\.stageAudioBtn, 'mousedown'/.test(appSource) &&
  !/on\(el\.stageHoldHint, 'touchstart'/.test(appSource) &&
  !/on\(el\.stageHoldHint, 'mousedown'/.test(appSource) &&
  /function isStageControlTarget\(target\)/.test(appSource) &&
  /function consumeControlSwipeClick\(\)/.test(appSource) &&
  /state\.pointer = \{ x: touch\.clientX, y: touch\.clientY, at: nowMs\(\), moved: false, id: touch\.identifier, control: control \};/.test(appSource) &&
  /if \(!control\) beginHold\(\);/.test(appSource) &&
  /if \(start\.control\) state\.swallowControlClick = nowMs\(\);/.test(appSource) &&
  /if \(!start\.control && !start\.moved/.test(appSource) &&
  /\.stage \.stage-audio, \.stage \.stage-hold-hint, \.stage \.stage-share \{ pointer-events: auto; touch-action: none; \}/.test(styleSource));
check('gesture: v211 single-touch mechanics are restored',
  !/function findTouch\(list, id\)/.test(appSource) &&
  /if \(!event\.touches \|\| event\.touches\.length !== 1\) \{\s*state\.pointer = null;\s*endHold\(false\);\s*return;\s*\}/.test(appSource) &&
  /var touch = event\.touches\[0\];\s*if \(event\.touches\.length !== 1 \|\| touch\.identifier !== state\.pointer\.id\) \{\s*if \(state\.pointer\.intent\) dropSwipeIntent\(\);/.test(appSource) &&
  /on\(el\.stage, 'touchcancel', function \(\) \{\s*if \(state\.pointer && state\.pointer\.intent\) dropSwipeIntent\(\);/.test(appSource) &&
  /var end = event\.changedTouches && event\.changedTouches\[0\];\s*var start = state\.pointer;\s*var held = endHold\(true\);\s*if \(!end \|\| end\.identifier !== start\.id\) \{/.test(appSource));
check('gesture: the v211 42 px vertical threshold is the only swipe gate',
  !/SWIPE_FLICK/.test(appSource) &&
  !/function swipeReached\(dx, dy, dt\)/.test(appSource) &&
  /if \(!state\.paused && Math\.abs\(dy\) > Math\.abs\(dx\) && Math\.abs\(dy\) > SWIPE_MIN\) \{\s*if \(start\.control\) state\.swallowControlClick = nowMs\(\);/.test(appSource) &&
  /if \(state\.index !== before\) \{\s*state\.swipeLockUntil = nowMs\(\) \+ SWIPE_TRANSITION_LOCK_MS;/.test(appSource));
check('audio: the Fate stream exposes an explicit nextFateTrack API',
  /nextFateTrack: nextFateTrack/.test(audioSource) &&
  /function nextFateTrack\(\) \{\s*if \(!ctx \|\| activeRoute !== 'fate' \|\| stopped \|\| muted\) return false;/.test(audioSource) &&
  /if \(fateSwitchEnd && now\(\) < fateSwitchEnd\) \{\s*fateQueuedEnd = true;\s*return false;\s*\}\s*return advanceFateTrack\(currentFateTrack\);/.test(audioSource));
check('audio: the stage button switches behaviour by the route',
  /function stageAudioAction\(\) \{\s*if \(state\.route === 'fate'\) \{\s*nextFateMusic\(\);\s*return;\s*\}\s*toggleMute\(\);/.test(appSource) &&
  /function nextFateMusic\(\)[\s\S]{0,500}changed = Boolean\(engine\.nextFateTrack\(\)\)/.test(appSource) &&
  !/function nextFateMusic\(\)[\s\S]{0,420}state\.muted\s*=/.test(appSource));
check('icons: the HUD uses three 24 px line icons with the v217 stroke',
  /<button class="stage-audio" id="stageAudioBtn" type="button" aria-label="[^"]+" aria-pressed="false">/.test(indexHtml) &&
  /<button class="stage-hold-hint" id="stageHoldHint" type="button" aria-label="[^"]+" aria-pressed="false">/.test(indexHtml) &&
  /<button class="stage-share" id="stageShareBtn" type="button" aria-label="[^"]+">/.test(indexHtml) &&
  /class="stage-icon stage-sound-icon"/.test(indexHtml) &&
  /class="stage-icon stage-pause-icon"/.test(indexHtml) &&
  /class="stage-icon stage-share-icon"/.test(indexHtml) &&
  /class="stage-sound-wave"/.test(indexHtml) &&
  /class="stage-pause-bars"/.test(indexHtml) && /class="stage-pause-play"/.test(indexHtml) &&
  !/class="eq-bars"/.test(indexHtml) && !/class="stage-next-icon"/.test(indexHtml) &&
  (indexHtml.match(/<svg class="stage-icon/g) || []).length === 3 &&
  (indexHtml.match(/viewBox="0 0 24 24"/g) || []).length >= 3 &&
  (indexHtml.match(/fill="none"/g) || []).length >= 3 &&
  (indexHtml.match(/stroke="currentColor"/g) || []).length >= 3 &&
  (indexHtml.match(/stroke-width="1\.6"/g) || []).length >= 3 &&
  (indexHtml.match(/stroke-linecap="round"/g) || []).length >= 3 &&
  (indexHtml.match(/stroke-linejoin="round"/g) || []).length >= 3 &&
  /nextMusicLabel/.test(appSource) && /nextMusic: 'Сменить музыку'/.test(appSource));
const bottomBarHtml = (indexHtml.match(/<div class="stage-bottom-bar">[\s\S]*?<\/div>/) || [''])[0];
const stageTopHtml = (indexHtml.match(/<header class="stage-top">[\s\S]*?<\/header>/) || [''])[0];
check('HUD: the hidden counter and wordmark nodes remain for runtime, with three visible controls',
  /\.stage \.stage-brand,\s*\.stage \.stage-counter \{ display:none !important; \}/.test(styleSource) &&
  /id="stageCounterCurrent"/.test(indexHtml) && /id="stageCounterTotal"/.test(indexHtml) &&
  /el\.stageCounterCurrent = byId\('stageCounterCurrent'\)/.test(appSource) &&
  /<span class="stage-brand">Твое пространство<\/span>/.test(stageTopHtml) &&
  !/<button\b/.test(stageTopHtml) && !/stageShareBtn/.test(stageTopHtml) &&
  /id="stageCounter"[\s\S]*?<\/div>/.test(bottomBarHtml) &&
  !/id="stageShareBtn"/.test(bottomBarHtml) &&
  indexHtml.indexOf('id="stageProgress"') < indexHtml.indexOf('class="stage-controls"') &&
  indexHtml.indexOf('class="stage-bottom-bar"') < indexHtml.indexOf('class="stage-controls"') &&
  /<div class="stage-controls">[\s\S]*?id="stageAudioBtn"[\s\S]*?id="stageHoldHint"[\s\S]*?id="stageShareBtn"[\s\S]*?<\/div>/.test(indexHtml));
check('HUD: the three controls are centred, 44 px touch targets in one flex row',
  /\.stage-controls \{[\s\S]*?display:\s*flex;[\s\S]*?align-items:\s*center;[\s\S]*?justify-content:\s*center;[\s\S]*?gap:\s*clamp\(20px,8vw,40px\);/.test(styleSource) &&
  /\.stage-controls \.stage-audio,\s*\.stage-controls \.stage-hold-hint,\s*\.stage-controls \.stage-share \{[\s\S]*?width:\s*44px;[\s\S]*?height:\s*44px;[\s\S]*?background:\s*transparent;[\s\S]*?border:\s*0;[\s\S]*?box-shadow:\s*none;/.test(styleSource) &&
  /\.stage-controls \.stage-icon \{[\s\S]*?width:\s*24px;[\s\S]*?height:\s*24px;/.test(styleSource) &&
  /color:var\(--player-gold\)/.test(styleSource) &&
  /\.stage \.stage-bottom \{ padding-bottom:max\(12px,env\(safe-area-inset-bottom\)\); \}/.test(styleSource));
check('HUD: scoped neutral foreground token applies to text, icons and progress',
  /#stage, #finale, #fateFinale \{\s*--player-gold-rgb: 231, 231, 227;[\s\S]*?--silk: var\(--player-gold\);[\s\S]*?--champagne: var\(--player-gold\);/.test(styleSource) &&
  /\.stage \.stage-progress-tick \{[^}]*background:var\(--progress-off\)/.test(styleSource) &&
  /\.stage \.stage-progress-tick\.is-active \{[^}]*background:var\(--player-gold\)/.test(styleSource) &&
  !/color:rgba\(255,255,255,\.92\)/.test(styleSource));
check('story choice: equal portrait photos, separate typography, and no decorative cards',
  /#storyChoice \.choice-cards\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(indexHtml) &&
  /#storyChoice \.choice-card\{[^}]*border:0;[^}]*box-shadow:none/.test(indexHtml) &&
  /#storyChoice \.choice-card::before\{position:relative/.test(indexHtml) &&
  /#storyChoice \.choice-card::after\{display:none/.test(indexHtml));
check('story choice: separate scene photograph covers preserve the original first-frame poster',
  indexHtml.includes("background-image:url('./assets/choice-journey-v239.webp')") &&
  indexHtml.includes("background-image:url('./assets/choice-stars-v239.webp')") &&
  exists('assets/choice-journey-v239.webp') && exists('assets/choice-stars-v239.webp') &&
  appSource.includes("return './assets/story-stars.webp?v=242'") && exists('assets/story-stars.webp'));
check('HUD: the icon row is pointer-transparent except for its buttons',
  /\.stage \.stage-controls \{ pointer-events:none; \}/.test(styleSource) &&
  /\.stage-controls \.stage-audio,\s*\.stage-controls \.stage-hold-hint,\s*\.stage-controls \.stage-share \{[\s\S]*?pointer-events:\s*auto;[\s\S]*?touch-action:\s*none;/.test(styleSource) &&
  /\.stage-controls \.stage-audio\.is-muted \{ opacity:\.45; \}/.test(styleSource) &&
  /\.stage-controls \.stage-audio\.is-muted \.stage-sound-wave \{ opacity:0; \}/.test(styleSource) &&
  /\.stage-controls \.stage-hold-hint\.is-paused \.stage-pause-bars \{ display:none; \}/.test(styleSource) &&
  /\.stage-controls \.stage-hold-hint\.is-paused \.stage-pause-play \{ display:block; \}/.test(styleSource) &&
  /\.stage-controls \.stage-audio:active,[\s\S]*?opacity:\.6; transform:none;/.test(styleSource) &&
  /\.stage-controls \.stage-audio:focus-visible,[\s\S]*?outline:1px solid var\(--control-active-line\);/.test(styleSource));

/* local references in html */
const refs = Array.from(indexHtml.matchAll(/(?:src|href)="([^"]+)"/g), (match) => match[1])
  .filter((ref) => !/^(?:https?:|data:|#|mailto:)/.test(ref));
refs.forEach((ref) => {
  check('html path is relative: ' + ref, ref.indexOf('/') !== 0);
  const file = ref.replace(/^\.\//, '').replace(/\?.*$/, '').replace(/#.*$/, '');
  check('html file exists: ' + file, exists(file));
  if (/\.(?:js|css)$/.test(file) || file === 'manifest.json' || file.indexOf('assets/') === 0) {
    check('html reference is versioned: ' + ref, ref.indexOf('?v=' + VERSION) !== -1, ref);
  }
});

/* DOM ids used by the scripts must exist in the markup */
const htmlIds = new Set(Array.from(indexHtml.matchAll(/\sid="([^"]+)"/g), (match) => match[1]));
check('html: ids are unique', htmlIds.size === (indexHtml.match(/\sid="/g) || []).length);
[appSource, playerSource].forEach((source, index) => {
  Array.from(source.matchAll(/(?:byId|getElementById)\(['"]([^'"]+)['"]\)/g)).forEach((match) => {
    check((index ? 'player' : 'app') + ': id exists #' + match[1], htmlIds.has(match[1]));
  });
});

/* finale: the visible two-hour timer is gone, the closed-door lock stays */
const finaleHtml = (indexHtml.match(/<section class="finale"[\s\S]*?<\/section>/) || [''])[0];
check('finale: no #finaleTimer in the markup', finaleHtml.indexOf('finaleTimer') === -1);
check('finale: the removed door block and label are gone',
  finaleHtml.indexOf('finaleDoorBlock') === -1 && finaleHtml.indexOf('finaleDoorLabel') === -1);
check('finale: the quiet screen carries the summary, the route actions and the return',
  finaleHtml.includes('id="finalePhrase"') && finaleHtml.includes('id="finaleHope"') &&
  finaleHtml.includes('id="finaleStarsBtn"') && finaleHtml.includes('id="finaleStayBtn"') &&
  finaleHtml.includes('id="restartBtn"') && !/finaleCaption|cardButton|giftBtn|finaleFeedback/.test(finaleHtml));
check('finale: the closing sequence holds the frame, fades to black and reveals card and actions together',
  /var FINAL_HOLD_MS = 700;/.test(appSource) &&
  /var FINAL_CURTAIN_MS = 3500;/.test(appSource) &&
  /el\.finale\.classList\.add\('is-settled', 'is-actions'\)/.test(appSource) &&
  /var FINAL_CLOSING_FADE_MS = 4\.2;/.test(appSource) &&
  /function beginFinaleClosing/.test(appSource) &&
  /is-closing/.test(appSource) && /is-settled/.test(appSource) && /is-actions/.test(appSource));
check('finale: Journey has no bridge to Stars',
  !/function enterStarsFromFinale/.test(appSource) &&
  /el\.finaleHope\.hidden = true;/.test(appSource) && /el\.finaleStarsBtn\.hidden = true;/.test(appSource));
check('entry: only Fate is visible and alternate entrances are inert',
  /id="journeyBtn" inert tabindex="-1"/.test(indexHtml) && /id="starsBtn" inert tabindex="-1"/.test(indexHtml) &&
  /#entryActions #journeyBtn, #entryActions #starsBtn \{ display: none !important; \}/.test(styleSource));
check('onboarding: removed from markup, scripts and styles',
  !/onboarding/i.test(indexHtml) && !/onboarding/i.test(appSource) && !/onboarding/i.test(styleSource));
check('onboarding: no first-run flag, overlay or handlers survive',
  indexHtml.indexOf('sanctuary_onboarding_seen') === -1 &&
  !/id="onboarding"/.test(indexHtml) && !/<h1\b/.test(indexHtml) &&
  !/sanctuary_onboarding_seen/.test(appSource) &&
  !/gateOnboarding|finishOnboarding|openOnboarding|closeOnboarding/.test(appSource) &&
  appSource.indexOf('ONBOARDING') === -1);
check('entry: the app boots straight into the feed without a blocking overlay',
  /<main class="stage" id="stage" tabindex="-1" aria-label=/.test(indexHtml) &&
  !/<main class="stage"[^>]*\binert\b/.test(indexHtml) &&
  /if \(el\.entry\) \{\s*el\.entry\.hidden = true;\s*el\.entry\.inert = true;\s*\}\s*bootIntoApp\(\);/.test(appSource));
check('finale: Fate uses the same closing timeline',
  /fateClosing 4200ms/.test(styleSource) && /el\.fateFinale\.classList\.add\('is-settled', 'is-actions'\)/.test(appSource));
check('fate finale: no countdown or time lock remains',
  !/id="fateFinaleTimer"/.test(indexHtml) && !/var LOCK_MS =|storageSet\(LOCK_KEY/.test(appSource));
check('fate finale: one accessible keepsake, no counter and one download action',
  /#fateFinale \.fate-card-number,\s*#fateFinale\.is-actions \.fate-finale-phrase \{[^}]*clip-path: inset\(50%\)/.test(styleSource) &&
  !/ctx\.fillText\(pack\.fateCardSummary/.test(appSource) &&
  appSource.includes("fateSave: 'Эти две минуты были для тебя.\\nХочешь подарить их кому-то, кто сейчас устал?'") && /id="fateReturnBtn"[^>]*hidden/.test(indexHtml) &&
  /#fateFinale #fateReturnBtn \{ display: none !important; \}/.test(styleSource));
check('finale: the stars route closes on the stay loop',
  /finaleStayAction: 'Stay a little longer'/.test(appSource) &&
  /finaleStayAction: 'Побыть здесь ещё'/.test(appSource) &&
  /function stayWithStars/.test(appSource) && /function stopStarsStay/.test(appSource) &&
  /video\.loop = true/.test(appSource) &&
  /on\(el\.finaleStayBtn, 'click', stayWithStars\);/.test(appSource));
check('finale: the closing frame is frozen only after the final seek has settled',
  /var FINAL_FREEZE_WAIT_MS = 520;/.test(appSource) &&
  /function freezeFinalFrame/.test(appSource) &&
  /frame\.seeking/.test(appSource) &&
  /addEventListener\('seeked', capture\)/.test(appSource) &&
  /freezeFinalFrame\(\);/.test(appSource) &&
  !/setTimeout\([^)]*freezeForFinale/.test(appSource));
check('finale: the last three scenes are never warmed',
  /var FINAL_TAIL_SCENES = 3;/.test(appSource) &&
  /index >= clips\.length - FINAL_TAIL_SCENES/.test(appSource) &&
  /if \(quietTail\) following = null;/.test(appSource) &&
  /previous: quietTail \? null : \(clips\[index - 1\] \|\| null\)/.test(appSource) &&
  /state\.index >= state\.session\.clips\.length - FINAL_TAIL_SCENES/.test(appSource));
check('finale: story episodes keep unity; only Fate takes the closing depths',
  /if \(state\.route === 'journey' \|\| state\.route === 'stars'\) return 1;/.test(appSource) &&
  /\[0\.82, 0\.65, 0\.48\]\[index - \(total - 3\)\]/.test(appSource));
check('finale: both the curtain and the screen are promoted to their own layer',
  /\.finale-curtain\s*\{[^}]*transform:\s*translateZ\(0\);[^}]*will-change:\s*opacity;/s.test(styleSource) &&
  /\.finale:not\(\[hidden\]\)\s*\{[^}]*will-change:\s*opacity;/s.test(styleSource));
check('finale: the 4.2 s closing fade is Web Audio automation, not a frame loop',
  /FINAL_CLOSING_FADE_MS = 4\.2/.test(appSource) &&
  /function stop\(seconds\)/.test(audioSource) &&
  /rampParam\(master\.gain, 0, fade\);/.test(audioSource) &&
  /smoothGain\(param, current, value, at, span\);/.test(audioSource) &&
  !/requestAnimationFrame/.test(audioSource) &&
  !/function scheduleSwipeDrag/.test(appSource) &&
  !/requestAnimationFrame/.test(appSource));
check('app: no bindings remain for the removed finale timer',
  !/finaleTimer|finaleDoorBlock|finaleDoorLabel|doorLabel/.test(appSource));
check('door: #entryLockTime stays the closed-door countdown',
  indexHtml.indexOf('id="entryLockTime"') !== -1 &&
  /el\.lockTime = byId\('entryLockTime'\)/.test(appSource) &&
  /el\.lockTime\.textContent = formatClock\(remaining\)/.test(appSource));
check('fate: the fate door uses its own storage key',
  /var LOCK_KEY = 'sanctuary\.fate\.door\.until';/.test(appSource) &&
  /var LEGACY_LOCK_KEY = 'sanctuary\.door\.until';/.test(appSource) &&
  /storageRemove\(LEGACY_LOCK_KEY\)/.test(appSource));
check('fate: the adaptive order only touches unseen scenes',
  /function adaptFateNext/.test(appSource) &&
  /nextIndex <= state\.fate\.maxSeen/.test(appSource) &&
  /state\.fate\.maxSeen = Math\.max\(state\.fate\.maxSeen, nextIndex\)/.test(appSource));
check('fate: two circles and a fixed scene 30',
  /var FATE_CIRCLE = 30;/.test(appSource) &&
  /var FATE_BOUNDARY = 29;/.test(appSource) &&
  /var FATE_SECOND = 30;/.test(appSource));
check('fate: the fate finale is a separate screen from the journey finale',
  /id="finale"/.test(indexHtml) && /id="fateFinale"/.test(indexHtml) &&
  /function openFateFinale/.test(appSource) && /function openFinale/.test(appSource));
check('door: legacy stored countdowns are removed and no new countdown is written',
  !/var LOCK_MS =|storageSet\(LOCK_KEY/.test(appSource) &&
  /storageRemove\(LOCK_KEY\);\s*state.locked = false;\s*state.lockUntil = 0;/.test(appSource));


/* styles */
check('motion: original brand mark is included in the offline shell', /boot-mark.*sanctuary-mark\.svg/.test(indexHtml) && shellFiles.has('assets/sanctuary-mark.svg') && exists('assets/sanctuary-mark.svg'));
check('motion: caption and route buttons animate while reduced motion is respected', /#caption\.is-visible\s*\{ animation:caption-arrive/.test(styleSource) && /entry-action:active::after/.test(styleSource) && /prefers-reduced-motion:reduce/.test(styleSource) && /animation:none !important/.test(styleSource));
check('video: one shared static dream tint applies to both playback slots', /\.player-video\s*\{[^{}]*filter:\s*none;/.test(styleSource) && /\.video-slots::after\s*\{[^{}]*background:linear-gradient/.test(styleSource) && !/\.player-video\[data-grade/.test(styleSource));
check('css: balanced braces', (styleSource.match(/{/g) || []).length === (styleSource.match(/}/g) || []).length);
const cssUrls = Array.from(styleSource.matchAll(/url\((?:"|')?([^"')]+)(?:"|')?\)/g), (match) => match[1])
  .filter((ref) => !/^(?:https?:|data:|#|%23)/.test(ref));
cssUrls.forEach((ref) => {
  const file = ref.replace(/^\.\//, '').replace(/\?.*$/, '');
  check('css asset exists: ' + file, exists(file));
});
const fontCount = (styleSource.match(/@font-face/g) || []).length;
check('css: only two bundled Helvetica faces and card Georgia', fontCount === 3, String(fontCount));
check('story captions: local font cached', shellFiles.has('fonts/helvetica-story-light.woff2') && exists('fonts/helvetica-story-light.woff2'));
check('story captions: one line in Helvetica Light', styleSource.includes('.stage:not(.is-fate-route) #caption {') && styleSource.includes('font-family: "YS Story Helvetica"') && styleSource.includes('helvetica-story-light.woff2') && styleSource.includes('font-weight: 300;') && styleSource.includes('white-space: nowrap;'));

check('css: embedded Helvetica is the default for all interface text',
  /--sans:\s*"YS Story Helvetica"/.test(styleSource) && /--serif:\s*"YS Story Helvetica"/.test(styleSource) &&
  shellFiles.has('fonts/helvetica-story-regular.woff2') && shellFiles.has('fonts/helvetica-story-light.woff2') &&
  !/fonts\/cormorant-garamond|fonts\/manrope/.test(styleSource) && !SHELL.some((entry)=>/cormorant|manrope/.test(entry)));
check('html: no remote font host is requested',
  !/fonts\.(?:googleapis|gstatic)\.com/.test(indexHtml) &&
  !/<link[^>]+href="https:\/\/[^"]*googleapis\.com/.test(indexHtml));
const captionBlock = (styleSource.match(/\.caption,\s*#caption \{([\s\S]*?)\}/) || [])[1] || '';
check('css: caption inherits the Helvetica interface face',
  /font-family: var\(--serif\);/.test(captionBlock) &&
  /font-style: normal;/.test(captionBlock) &&
  /font-weight: 500;/.test(captionBlock), captionBlock.slice(0, 80));
check('css: dynamic viewport floor on the stage', /\.stage \{[\s\S]*?min-height: 100svh/.test(styleSource));
const stageRule = (styleSource.match(/\n\.stage \{([\s\S]*?)\n\}/) || [])[1] || '';
const stageVideosRule = (styleSource.match(/\n\.stage-videos \{([\s\S]*?)\n\}/) || [])[1] || '';
const videoSlotsRule = (styleSource.match(/\n\.video-slots \{([\s\S]*?)\n\}/) || [])[1] || '';
const playerVideoRule = (styleSource.match(/\n\.player-video \{([\s\S]*?)\n\}/) || [])[1] || '';
const hudRule = (styleSource.match(/\n\.hud \{([\s\S]*?)\n\}/) || [])[1] || '';
check('stage: the feed is a fixed full-viewport surface with no scroll',
  /position: fixed;/.test(stageRule) && /inset: 0;/.test(stageRule) &&
  /height: 100dvh;/.test(stageRule) && /overflow: hidden;/.test(stageRule));
check('video: the picture surface is absolute and covers the whole stage',
  /position: absolute;/.test(stageVideosRule) && /inset: 0;/.test(stageVideosRule) &&
  /position: absolute;/.test(videoSlotsRule) && /inset: 0;/.test(videoSlotsRule) &&
  /position: absolute;/.test(playerVideoRule) && /inset: 0;/.test(playerVideoRule) &&
  /width: 100%;/.test(playerVideoRule) && /height: 100%;/.test(playerVideoRule) &&
  /object-fit: cover;/.test(playerVideoRule));
check('video: no padding, margin or safe-area gutter shrinks the first frame',
  !/padding|margin|safe-area-inset/.test(stageRule + stageVideosRule + videoSlotsRule + playerVideoRule));
check('menu: the player HUD overlays the video instead of taking layout space',
  /position: absolute;/.test(hudRule) && /inset: 0;/.test(hudRule) &&
  /pointer-events: none;/.test(hudRule) && /z-index: 5;/.test(hudRule) &&
  /\.stage-audio \{[\s\S]*?pointer-events: auto;/.test(styleSource) &&
  /\.stage-hold-hint \{[\s\S]*?pointer-events: auto;/.test(styleSource));
check('video: the HUD is the only overlay above the full-bleed picture',
  /\.stage-videos \{[^}]*z-index: 1;/.test(styleSource) &&
  /\.video-slots \{[^}]*z-index: 1;/.test(styleSource) &&
  hudRule.indexOf('z-index: 5;') !== -1);

check('css: bottom inset is additive', /padding-bottom: calc\(env\(safe-area-inset-bottom, 0px\) \+/.test(styleSource));

/* ------------------------------------------------------------ entrance */
const entryBlock = (styleSource.match(/\n\.entry \{([\s\S]*?)\n\}/) || [])[1] || '';
const footBlock = (styleSource.match(/\n\.entry-foot \{([\s\S]*?)\n\}/) || [])[1] || '';
const headBlock = (styleSource.match(/\n\.entry-head \{([\s\S]*?)\n\}/) || [])[1] || '';
const titleBlock = (styleSource.match(/\n\.entry-title \{([\s\S]*?)\n\}/) || [])[1] || '';
const hairlineBlock = (styleSource.match(/\n\.entry-hairline \{([\s\S]*?)\n\}/) || [])[1] || '';
const subtitleBlock = (styleSource.match(/\n\.entry-subtitle \{([\s\S]*?)\n\}/) || [])[1] || '';
const portalBlock = (styleSource.match(/\n\.entry-portal \{([\s\S]*?)\n\}/) || [])[1] || '';
const compassBlock = (styleSource.match(/\n\.entry-action \{([\s\S]*?)\n\}/) || [])[1] || '';
const ringBlock = (styleSource.match(/\n\.compass-ring \{([\s\S]*?)\n\}/) || [])[1] || '';
const needleBlock = (styleSource.match(/\n\.compass-needle \{([\s\S]*?)\n\}/) || [])[1] || '';
const compassHtml = (indexHtml.match(/<button class="entry-compass[^"]*"[\s\S]*?<\/button>/) || [''])[0];
const footerBlock = (styleSource.match(/\n\.entry-footer \{([\s\S]*?)\n\}/) || [])[1] || '';
const bgBlock = (styleSource.match(/\n\.entry-bg \{([\s\S]*?)\n\}/) || [])[1] || '';
check('entry: the entrance dissolves over 760 ms', /transition: opacity 760ms/.test(entryBlock));
check('entry: the entrance fills the dynamic viewport and keeps safe areas',
  /height: 100dvh;/.test(entryBlock) && /min-height: 100svh;/.test(entryBlock) &&
  /env\(safe-area-inset-top, 0px\)/.test(entryBlock) && /env\(safe-area-inset-bottom, 0px\)/.test(entryBlock));
check('entry: the first paint is the anthracite void instead of the old photograph',
  /background: #161715;/.test(bgBlock) && !/background-image/.test(bgBlock) &&
  !/animation:/.test(bgBlock) && !/transform:/.test(bgBlock));
check('entry: the foot is centred and respects the safe area',
  /top: var\(--entry-safe-top\);/.test(footBlock) && /bottom: var\(--entry-safe-bottom\);/.test(footBlock) &&
  /text-align: center;/.test(footBlock));
check('entry: the title sits at 13% of the available height',
  /top: max\(13%,/.test(headBlock));
check('entry: legacy title style remains bound to embedded Helvetica',
  /font-family: var\(--serif\);/.test(titleBlock) && /font-weight: 500;/.test(titleBlock) &&
  /font-size: clamp\(24px, 6vw, 36px\);/.test(titleBlock) && /letter-spacing: 0\.08em;/.test(titleBlock));
check('entry: a 52 px hairline at 1 px and .35 opacity',
  /width: 52px;/.test(hairlineBlock) && /height: 1px;/.test(hairlineBlock) && /opacity: 0\.35;/.test(hairlineBlock));
check('entry: legacy subtitle style inherits embedded Helvetica',
  /font-family: var\(--sans\);/.test(subtitleBlock) && /font-weight: 400;/.test(subtitleBlock) &&
  /font-size: clamp\(11px, 3vw, 14px\);/.test(subtitleBlock));
check('entry: the portal anchors the three text actions to the lower safe area',
  /bottom: clamp\(44px, 10dvh, 105px\);/.test(portalBlock) && /left: 50%;/.test(portalBlock) &&
  /transform: translateX\(-50%\);/.test(portalBlock));
check('entry: both actions are plain text buttons without the compass mark',
  /id="journeyBtn"/.test(compassHtml) && /id="fateBtn"/.test(indexHtml) &&
  !/compass-ring|compass-needle/.test(indexHtml) &&
  !/aria-pressed/.test(compassHtml) && !/id="enterBtn"/.test(indexHtml) &&
  !/>ENTER</.test(compassHtml) && !/>ВОЙТИ</.test(compassHtml));
check('entry: the duplicate lower wordmark is gone',
  !/<span class="entry-mark"/.test(indexHtml) && !/\n\.entry-mark \{/.test(styleSource));
check('entry: the primary action is larger and lighter than the secondary one',
  /\.entry-action-primary \{[\s\S]*?font-size: clamp\(18px, 5\.2vw, 24px\);/.test(styleSource) &&
  /\.entry-action-secondary \{[\s\S]*?font-size: clamp\(15px, 4\.4vw, 20px\);/.test(styleSource) &&
  /\.entry-action-primary \{[\s\S]*?color: #F5F5F0;/.test(styleSource) &&
  /\.entry-action-secondary \{[\s\S]*?color: rgba\(245, 245, 240, 0\.90\);/.test(styleSource));
check('entry: both actions keep a 48 px touch target and no plate',
  /\.entry-action \{[\s\S]*?min-width: var\(--tap\);/.test(styleSource) &&
  /\.entry-action \{[\s\S]*?min-height: var\(--tap\);/.test(styleSource) &&
  /\.entry-action \{[\s\S]*?background: none;/.test(styleSource) &&
  /\.entry-action \{[\s\S]*?border: 0;/.test(styleSource));
check('entry: the compass mark is gone from the stylesheet',
  !/compass-ring|compass-needle|compassBreathe|compassSway/.test(styleSource));
check('entry: a press gives a soft scale and opacity response',
  /\.entry-action:active \{[\s\S]*?transform: scale\(0\.985\);/.test(styleSource) &&
  /transition: opacity 220ms var\(--ease\), transform 220ms var\(--ease\)/.test(compassBlock));
check('entry: the keyboard focus ring is visible on both actions',
  /\.entry-action:focus-visible \{[\s\S]*?outline: 1px solid rgba\(245, 245, 240, 0\.62\);/.test(styleSource));
check('entry: both actions carry bilingual accessible names',
  /aria-label="Отправиться в путешествие"/.test(compassHtml) &&
  /aria-label="Открыть пространство"/.test(indexHtml) &&
  /setAttribute\('aria-label', pack\.journeyAction \|\| pack\.enterLabel\)/.test(appSource));
check('entry: the journey action requests fullscreen and then enters',
  /on\(el\.entryCompass, 'click', enterFromCompass\)/.test(appSource) &&
  /requestFullscreen\(\);/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || '') &&
  /enter\(readRouteParam\(\) \|\| 'journey'\)/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || ''));
check('entry: the fate action is blocked before fullscreen while the door rests',
  /state\.locked/.test((appSource.match(/function enterFromFate\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || '') &&
  (appSource.match(/function enterFromFate\(event\) \{([\s\S]*?)\n  \}/) || [''])[1].indexOf('state.locked') <
    (appSource.match(/function enterFromFate\(event\) \{([\s\S]*?)\n  \}/) || [''])[1].indexOf('requestFullscreen'));
check('entry: the journey action stays available while the fate door rests',
  !/state\.locked/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || ''));
check('entry: no Fullscreen API still reaches enter()',
  !/supportsFullscreen/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || ''));
check('entry: the hidden simulated presence footer is excluded from accessibility and timers',
  /clip: rect\(0 0 0 0\);/.test(footerBlock) && /width: 1px;/.test(footerBlock) &&
  /<p class="entry-footer" id="entryFooter" hidden aria-hidden="true"><\/p>/.test(indexHtml) &&
  /function startPresence\(\) \{\s*if \(!el\.entryFooter \|\| el\.entryFooter\.hidden\) return;/.test(appSource));
check('entry: the bilingual subtitle is wired through I18N',
  /id="entrySubtitle"/.test(indexHtml) && /el\.entrySubtitle = byId\('entrySubtitle'\)/.test(appSource) &&
  /el\.entrySubtitle\.textContent = pack\.subtitle/.test(appSource) &&
  /subtitle: 'Change your world with a swipe'/.test(appSource) &&
  /subtitle: 'Смени мир свайпом'/.test(appSource));
check('entry: two scene slots plus the loop ghost remain and no brand video is loaded',
  !/function previewFirstFrame/.test(appSource) &&
  (indexHtml.match(/<video\b[^>]*class="player-video"/g) || []).length === 2 &&
  (indexHtml.match(/<video\b/g) || []).length === 3);
check('entry: ambient light is scoped to visible entrance, separate from playback layers',
  /#entry:not\(\[hidden\]\) \.entry-bg\s*\{[^}]*radial-gradient/.test(styleSource) &&
  !/entryBgImage|main-bg\.webp/.test(indexHtml) &&
  /<video id="playerCurrent"/.test(indexHtml) && /<video id="playerNext"/.test(indexHtml));
check('cta: the entrance button is liquid glass with a 12 px blur and a compressed press',
  /\.entry #fateBtn\{[\s\S]*?backdrop-filter:blur\(12px\)/.test(styleSource) &&
  /background:rgba\(255,255,255,\.10\)!important/.test(styleSource) &&
  /\.entry #fateBtn:active\{transform:scale\(\.96\)!important/.test(styleSource));
check('pwa: standalone hides the brand chrome and keeps one breathing hint',
  /body\.is-pwa \.entry-brand-mark/.test(styleSource) &&
  /body\.is-pwa #entryActions\{display:none!important\}/.test(styleSource) &&
  /id="swipeHint"/.test(indexHtml) && /is-hint-gone/.test(appSource) &&
  /isPwaMode/.test(appSource));
check('pwa: no manifest is linked and installable meta is gone',
  !/<link[^>]+rel=["']manifest["']/.test(indexHtml) &&
  indexHtml.indexOf('manifest.json') === -1 &&
  !/mobile-web-app-capable|apple-mobile-web-app-capable|apple-mobile-web-app-status-bar-style|apple-mobile-web-app-title|application-name/.test(indexHtml));
check('pwa: the app never captures or answers an install prompt',
  !/beforeinstallprompt|appinstalled/.test(appSource) &&
  !/beforeinstallprompt|appinstalled/.test(swSource) &&
  !/function (?:readInstallIntent|readAppMode|installInstruction|goToAppUrl|renderInstallSheet|showInstallSheet|closeInstallSheet|renderInstallBanner|promptInstall|finishInstall|dismissBanner|leaveInstallFlow|dismissSheet|continueInBrowser|bindInstall)\b/.test(appSource) &&
  !/state\.install/.test(appSource) &&
  !/get\('install'\)/.test(appSource + indexHtml));
check('pwa: no install sheet, banner or controls remain in the shell',
  !/id="installBanner"|id="pwaInstallBtn"|id="pwaInstallClose"|id="installSheetLayer"|id="installSheetTitle"|id="installSheetPrimary"|id="installSheetContinue"|id="installSheetClose"|install-sheet/.test(indexHtml) &&
  !/\.pwa-install|\.install-sheet|is-install-screen/.test(styleSource));
check('pwa: no install copy or browser-menu instruction survives',
  !/Browser menu|Меню браузера|Add to Home Screen|На экран «Домой»|Continue without installing|Продолжить без установки|Install the app|Установить приложение/.test(appSource + indexHtml + styleSource));
check('pwa: the service worker remains caching only',
  !/beforeinstallprompt|appinstalled|Notification|pushManager/.test(swSource) &&
  /addEventListener\('fetch'/.test(swSource) &&
  /caches\.open/.test(swSource));
const showStageHintBody = (appSource.match(/function showStageHint\(\) \{([\s\S]*?)\n  \}/) || [''])[0];
check('hint: the first frame shows the swipe hint and the menu stays on screen',
  /id="stageHint"/.test(indexHtml) && /id="stageHintSwipe"/.test(indexHtml) &&
  !/id="stageHintTap"/.test(indexHtml) && !/stageHintTap/.test(appSource) &&
  /function showStageHint\(\)/.test(appSource) &&
  /3600/.test(showStageHintBody) &&
  /hideStageHint\(\);/.test(appSource) &&
  /\.stage-hint\{/.test(styleSource));
check('hint: only the first video of the first visit can show the swipe hint',
  /var STAGE_HINT_KEY = 'sanctuary\.hint\.seen';/.test(appSource) &&
  /function stageHintSeen\(\)/.test(appSource) &&
  /function markStageHintSeen\(\)/.test(appSource) &&
  /if \(state\.index !== 0\) return;/.test(showStageHintBody) &&
  /if \(stageHintSeen\(\)\) return;/.test(showStageHintBody) &&
  /markStageHintSeen\(\);/.test(showStageHintBody) &&
  /function readHintSuppressed\(\)/.test(appSource) &&
  /if \(readHintSuppressed\(\)\) markStageHintSeen\(\);/.test(appSource));
check('fate: captions are never rendered on the random route',
  /if \(state\.route === 'fate'\) return '';/.test(appSource) &&
  /\.stage\.is-fate-route \.stage-caption-row/.test(styleSource));

/* ------------------------------------------------- quality selection (runtime) */

function qualityPlayer(options) {
  const opts = options || {};
  const navigator = {
    userAgent: opts.userAgent || (opts.mobile
      ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'
      : 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36'),
    platform: opts.mobile ? 'Linux armv8l' : 'Linux x86_64',
    maxTouchPoints: opts.mobile ? 5 : 0,
    hardwareConcurrency: opts.cores === undefined ? 8 : opts.cores,
    deviceMemory: opts.memory === undefined ? 8 : opts.memory
  };
  if (opts.connection) navigator.connection = opts.connection;
  if (opts.mediaCapabilities) navigator.mediaCapabilities = opts.mediaCapabilities;
  const document = {
    readyState: 'complete',
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    getElementById() {
      return null;
    }
  };
  const sandbox = {
    console, Date, Math, Promise, isFinite, navigator, document, setTimeout, clearTimeout
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('player.js'), sandbox, { filename: 'player.js' });
  return sandbox.window.SanctuaryPlayer;
}

function auditQualitySelection() {
  const CLIP = {
    id: 'quality',
    url: 'https://example.test/url.mp4',
    url720: 'https://example.test/720.mp4',
    url1080: 'https://example.test/1080.mp4'
  };
  const pick = (options, clip) => qualityPlayer(options).pickUrl(clip || CLIP);
  const phone = { mobile: true, connection: { effectiveType: '4g', downlink: 10, rtt: 50 } };
  const desktop = { connection: { effectiveType: '4g', downlink: 10, rtt: 50 } };

  check('quality: a modern 4G phone gets 720', pick(phone) === CLIP.url720, pick(phone));
  check('quality: a phone on a lying 50 Mbit/s 4G still gets 720', pick({
    mobile: true, connection: { effectiveType: '4g', downlink: 50, rtt: 20 }
  }) === CLIP.url720);
  check('quality: an explicit cellular radio is pinned to 720 at any downlink', pick({
    mobile: true, connection: { type: 'cellular', effectiveType: '4g', downlink: 100, rtt: 10 }
  }) === CLIP.url720);
  check('quality: a cellular desktop is pinned to 720 as well', pick({
    connection: { type: 'cellular', effectiveType: '4g', downlink: 100, rtt: 10 }
  }) === CLIP.url720);
  check('quality: even a Wi-Fi phone stays on 720', pick({ mobile: true, connection: { type: 'wifi' } }) === CLIP.url720);
  check('quality: a tablet with unknown network gets 720', pick({
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
  }) === CLIP.url720);
  check('quality: a modern desktop gets 1080', pick(desktop) === CLIP.url1080);
  check('quality: a 3G estimate starts in 720', pick({
    mobile: true, connection: { effectiveType: '3g', downlink: 0.8, rtt: 450 }
  }) === CLIP.url720);
  check('quality: an effective 2G connection starts in 720', pick({
    mobile: true, connection: { effectiveType: '2g', downlink: 0.1, rtt: 1600 }
  }) === CLIP.url720);
  check('quality: Data Saver gets 720', pick({
    mobile: true, connection: { effectiveType: '4g', downlink: 10, rtt: 50, saveData: true }
  }) === CLIP.url720);
  check('quality: a low downlink starts in 720', pick({
    mobile: true, connection: { effectiveType: '4g', downlink: 0.9, rtt: 120 }
  }) === CLIP.url720);
  check('quality: a 2 GB phone with unknown network starts in 720', pick({ mobile: true, memory: 2 }) === CLIP.url720);
  check('quality: a two-core phone with unknown network starts in 720', pick({ mobile: true, cores: 2 }) === CLIP.url720);
  check('quality: Android 8 with unknown network starts in 720', pick({
    mobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 8.1.0; Moto G) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'
  }) === CLIP.url720);
  check('quality: iOS 13 with unknown network starts in 720', pick({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 13_7 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
  }) === CLIP.url720);
  check('quality: missing 1080 falls back to 720', pick(phone, {
    id: 'no-1080', url: CLIP.url, url720: CLIP.url720
  }) === CLIP.url720);
  check('quality: missing 720 falls back to 1080', pick({
    mobile: true, connection: { effectiveType: '3g', downlink: 0.8, rtt: 450 }
  }, { id: 'no-720', url: CLIP.url, url1080: CLIP.url1080 }) === CLIP.url1080);
  check('quality: a bare url is the last resort', pick(phone, {
    id: 'bare', url: CLIP.url
  }) === CLIP.url);
  const HI = { ...CLIP, id: 'quality-hi', url2160: 'https://example.test/2160.mp4' };
  check('quality: a hi-res tier never replaces the cellular 720 start', pick(phone, HI) === CLIP.url720, pick(phone, HI));
  check('quality: Data Saver never reaches the hi-res tier', pick({
    mobile: true, connection: { effectiveType: '4g', downlink: 40, rtt: 30, saveData: true }
  }, HI) === CLIP.url720);
}

/* Verified decoder and adequate bandwidth may restore HD on a handset,
 * without changing the mobile buffer/prewarm policy. */
async function auditMobileFullHD() {
  const clip = sceneClip('mobile-fullhd');
  const good = { decodingInfo: async () => ({ supported: true, smooth: true, powerEfficient: true }) };
  const poor = { decodingInfo: async () => ({ supported: true, smooth: false, powerEfficient: true }) };
  const fast = { effectiveType: '4g', downlink: 10, rtt: 50 };
  const pick = async (connection, mediaCapabilities) => {
    const player = qualityPlayer({ mobile: true, connection, mediaCapabilities });
    await Promise.resolve();
    await Promise.resolve();
    return player.pickUrl(clip);
  };
  check('mobile HD: verified decoder and fast connection select 1080', await pick(fast, good) === clip.url1080);
  check('mobile HD: explicit sufficiently fast Wi-Fi selects 1080', await pick({ ...fast, type: 'wifi' }, good) === clip.url1080);
  check('mobile HD: unsupported smooth decoding leaves 720', await pick(fast, poor) === clip.url720);
  check('mobile HD: slow link leaves 720', await pick({ ...fast, downlink: 2 }, good) === clip.url720);
  check('mobile HD: high latency leaves 720', await pick({ ...fast, rtt: 400 }, good) === clip.url720);
  check('mobile HD: Data Saver stays at 720', await pick({ ...fast, saveData: true }, good) === clip.url720);
  check('mobile HD: explicit cellular keeps 720', await pick({ ...fast, type: 'cellular' }, good) === clip.url720);
  check('mobile HD: unknown network stays at 720', await pick({}, good) === clip.url720);
  check('mobile HD: missing decoder API stays at 720', await pick(fast, null) === clip.url720);

  const hd = createPlaybackHarness({ mobile: true, connection: fast, mediaCapabilities: good });
  const second = sceneClip('mobile-fullhd-next');
  await Promise.resolve();
  await Promise.resolve();
  hd.ok(clip.url1080, 25);
  hd.ok(second.url1080, 25);
  hd.player.show(clip, second);
  await hd.wait(160);
  check('mobile HD: confirmed 1080 is actually presented', hd.current() && hd.current().getAttribute('src') === clip.url1080 && hd.player.level() === '1080');
  hd.player.show(second);
  await hd.wait(260);
  check('mobile HD: swipe presents the next 1080 scene', hd.current() && hd.current().getAttribute('src') === second.url1080 && hd.player.level() === '1080');
  hd.cleanup();

  const h = createPlaybackHarness({ mobile: true, connection: fast, mediaCapabilities: good });
  await Promise.resolve();
  await Promise.resolve();
  h.fail(clip.url1080, 10);
  h.ok(clip.url720, 30);
  h.ok(second.url720, 30);
  h.player.show(clip, second);
  await h.wait(160);
  check('mobile HD: failed 1080 actually falls back to 720', h.current() && h.current().getAttribute('src') === clip.url720 && h.player.level() === '720');
  check('mobile HD: next scene after HD failure is 720 without a repeated HD stall', h.player.pickUrl(second) === second.url720);
  h.player.show(second);
  await h.wait(200);
  check('mobile HD: next scene can swipe in 720 after fallback', h.current() && h.current().getAttribute('src') === second.url720);
  h.cleanup();
}

/* -------------------------------------- app quality resolver (runtime) */

function auditAppQualitySelection() {
  const CLIP = {
    id: 'app-quality',
    url: 'https://example.test/url.mp4',
    url720: 'https://example.test/720.mp4',
    url1080: 'https://example.test/1080.mp4'
  };
  const PHONE = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
  const pick = (options, clip) => {
    const harness = createAppHarness({ manualEntryReady: true, ...options });
    const url = harness.app().getBestVideoUrl(clip || CLIP);
    harness.cleanup();
    return url;
  };
  check('app quality: explicit Wi-Fi picks 1080', pick({ connection: { type: 'wifi' } }) === CLIP.url1080);
  check('app quality: a Wi-Fi phone still stays on 720',
    pick({ userAgent: PHONE, connection: { type: 'wifi' } }) === CLIP.url720);
  check('app quality: explicit cellular picks 720',
    pick({ userAgent: PHONE, connection: { type: 'cellular' } }) === CLIP.url720);
  check('app quality: Data Saver wins over Wi-Fi', pick({
    connection: { type: 'wifi', saveData: true }
  }) === CLIP.url720);
  check('app quality: a fast 4G desktop picks 1080', pick({
    connection: { effectiveType: '4g', downlink: 10, rtt: 50 }
  }) === CLIP.url1080);
  check('app quality: a 4G phone without connection.type stays light', pick({
    userAgent: PHONE, connection: { effectiveType: '4g', downlink: 10, rtt: 50 }
  }) === CLIP.url720);
  check('app quality: a lying 50 Mbit/s phone radio cannot promote the frame', pick({
    userAgent: PHONE, connection: { effectiveType: '4g', downlink: 50, rtt: 15 }
  }) === CLIP.url720);
  check('app quality: a cellular desktop is pinned to 720 at any downlink', pick({
    connection: { type: 'cellular', effectiveType: '4g', downlink: 100, rtt: 10 }
  }) === CLIP.url720);
  check('app quality: iOS Safari without the API stays on 720', pick({
    userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5
  }) === CLIP.url720);
  check('app quality: a desktop without the API picks 1080', pick({}) === CLIP.url1080);
  check('app quality: a slow estimate picks 720', pick({
    connection: { effectiveType: '3g', downlink: 0.8, rtt: 450 }
  }) === CLIP.url720);
  check('app quality: a missing 1080 falls back to 720', pick({ connection: { type: 'wifi' } }, {
    id: 'app-no-1080', url: CLIP.url, url720: CLIP.url720
  }) === CLIP.url720);
  check('app quality: a missing 720 falls back to 1080', pick({
    connection: { type: 'cellular' }
  }, { id: 'app-no-720', url: CLIP.url, url1080: CLIP.url1080 }) === CLIP.url1080);
}

/* -------------------------------------------- hi-res tier (runtime) */

async function auditHiResTier() {
  /* A tall screen on a strong link may take the 2160p tier, but only in the
   * spare slot and only after the 1080p frame is already on screen. */
  const tall = { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3 };
  const wifi = { effectiveType: '4g', downlink: 40, rtt: 30, type: 'wifi' };
  const h = createPlaybackHarness({ ...tall, connection: wifi });
  const clip = { ...sceneClip('hires-01'), stage: 'entry', url2160: 'https://example.test/mp4-2160/hires-01.mp4' };
  const following = { ...sceneClip('hires-02'), stage: 'shadow' };
  h.ok(clip.url1080, 8);
  h.ok(clip.url2160, 120);
  h.ok(following.url1080, 10);
  const starts = [];
  h.player.onStart = (shown) => starts.push(shown);

  h.player.show(clip, following);
  await h.wait(60);
  const first = h.current();
  check('hi-res: the frame opens on 1080 before anything else',
    Boolean(first) && first.getAttribute('src') === clip.url1080 && h.player.level() === '1080');

  await h.wait(1600);
  const upgraded = h.current();
  check('hi-res: the current scene stays in 1080 while the next scene has priority',
    Boolean(upgraded) && upgraded === first && upgraded.getAttribute('src') === clip.url1080,
    upgraded ? String(upgraded.getAttribute('src')) : 'none');
  check('hi-res: the active quality stays 1080', h.player.level() === '1080', h.player.level());
  check('hi-res: the swap never announces the scene a second time', starts.length === 1 && starts[0] === clip, String(starts.length));
  check('hi-res: the current 1080p frame stays on screen',
    first.classList.contains('is-current') === true);
  // PlaybackVideo has no clock. Model normal playback so the prewarm test
  // doesn't accidentally simulate the silent freeze covered separately.
  first.currentTime = 1.6;
  first.fire('timeupdate');
  await h.wait(1400);
  check('hi-res: the following scene is preloaded without a quality swap',
    h.inactive().getAttribute('src') === following.url1080,
    String(h.inactive().getAttribute('src')));
  h.cleanup();

  /* A short screen keeps 1080p even on a fast link. */
  const small = createPlaybackHarness({ innerWidth: 375, innerHeight: 667, devicePixelRatio: 2, connection: wifi });
  small.ok(clip.url1080, 8);
  small.ok(clip.url2160, 60);
  small.player.show(clip);
  await small.wait(900);
  check('hi-res: a short screen never loads the 2160p file',
    small.player.level() === '1080' && small.current().getAttribute('src') === clip.url1080);
  small.cleanup();

  /* A slow link starts in 720p. */
  const slow = createPlaybackHarness({
    ...tall, connection: { effectiveType: '3g', downlink: 1.2, rtt: 400 }
  });
  slow.ok(clip.url720, 8);
  slow.ok(clip.url2160, 60);
  slow.player.show(clip);
  await slow.wait(900);
  check('hi-res: a slow link never loads the 2160p file',
    slow.player.level() === '720' && slow.current().getAttribute('src') === clip.url720);
  slow.cleanup();
}

/* ------------------------------------- playback resilience (runtime) */

class FakeClassList {
  constructor() {
    this.set = new Set();
  }
  add(...names) {
    names.forEach((name) => name && this.set.add(name));
  }
  remove(...names) {
    names.forEach((name) => this.set.delete(name));
  }
  contains(name) {
    return this.set.has(name);
  }
  toggle(name, force) {
    const on = force === undefined ? !this.set.has(name) : Boolean(force);
    if (on) this.set.add(name);
    else this.set.delete(name);
    return on;
  }
}

class PlaybackVideo {
  constructor(id, harness) {
    this.id = id;
    this.harness = harness;
    this.classList = new FakeClassList();
    this.style = {
      values: {},
      setProperty(name, value) { this.values[name] = String(value); },
      removeProperty(name) { delete this.values[name]; }
    };
    this.dataset = {};
    this.attrs = {};
    this.listeners = {};
    this.readyState = 0;
    this.paused = true;
    this.duration = 7;
    this.currentTime = 0;
    this.playbackRate = 1;
    this.error = null;
    this.loads = 0;
    this.playCalls = 0;
    this.pauseCalls = 0;
    this._src = '';
    this._seq = 0;
    this._timer = 0;
    this._progressTimer = 0;
    this._buffered = 0;
  }
  get buffered() {
    const self = this;
    return { length: this._buffered > 0 ? 1 : 0, start: () => 0, end: () => self._buffered };
  }
  getAttribute(name) {
    if (name === 'src') return this._src || null;
    return this.attrs[name] === undefined ? null : this.attrs[name];
  }
  setAttribute(name, value) {
    if (name === 'src') {
      const next = String(value);
      if (next !== this._src) {
        this._src = next;
        this.readyState = 0;
        this.error = null;
        this.paused = true;
        this.currentTime = 0;
        this.cancelLoad();
      }
      return;
    }
    this.attrs[name] = String(value);
  }
  removeAttribute(name) {
    if (name === 'src') this._src = '';
    else delete this.attrs[name];
  }
  cancelLoad() {
    if (this._timer) {
      clearTimeout(this._timer);
      this.harness.timers.delete(this._timer);
      this._timer = 0;
    }
    if (this._progressTimer) {
      clearTimeout(this._progressTimer);
      this.harness.timers.delete(this._progressTimer);
      this._progressTimer = 0;
    }
  }
  load() {
    if (this.classList.contains('is-current') || this.classList.contains('is-outgoing')) {
      this.visibleLoads = (this.visibleLoads || 0) + 1;
    }
    this.loads += 1;
    this.cancelLoad();
    const src = this._src;
    if (!src) {
      this.readyState = 0;
      return;
    }
    const seq = (this._seq += 1);
    const plan = this.harness.planFor(src);
    this.readyState = 1;
    this.error = null;
    this._buffered = 0;
    if (plan.progressEvery) {
      const step = () => {
        if (seq !== this._seq || src !== this._src) return;
        this._buffered += Number(plan.chunk) || 262144;
        this.fire('progress');
        this._progressTimer = this.harness.later(step, plan.progressEvery);
      };
      this._progressTimer = this.harness.later(step, plan.progressEvery);
    }
    this._timer = this.harness.later(() => {
      this._timer = 0;
      if (seq !== this._seq || src !== this._src) return;
      if (plan.error) {
        this.readyState = 0;
        this.error = { code: 4 };
        this.fire('error');
        return;
      }
      this.readyState = plan.readyState;
      this.fire('loadeddata');
      this.fire('canplay');
      if (!this.paused) this.fire('playing');
    }, plan.delay);
  }
  play() {
    this.playCalls += 1;
    this.paused = false;
    if (this.readyState >= 2) {
      this.harness.later(() => {
        if (!this.paused && this.readyState >= 2) this.fire('playing');
      }, 0);
    }
    return Promise.resolve();
  }
  pause() {
    this.pauseCalls += 1;
    this.paused = true;
  }
  addEventListener(type, handler) {
    if (!handler) return;
    (this.listeners[type] = this.listeners[type] || []).push(handler);
  }
  removeEventListener(type, handler) {
    if (!this.listeners[type]) return;
    this.listeners[type] = this.listeners[type].filter((item) => item !== handler);
  }
  fire(type) {
    (this.listeners[type] || []).slice().forEach((handler) => handler({ type, target: this }));
  }
}

function createPlaybackHarness(options) {
  const opts = options || {};
  const plans = new Map();
  const timers = new Set();
  const documentListeners = {};
  const windowListeners = {};

  function later(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, Math.max(0, Number(ms) || 0));
    timers.add(id);
    return id;
  }

  const harness = {
    timers,
    later,
    extraVideos: [],
    planFor(url) {
      return plans.get(url) || { error: false, delay: 8, readyState: 4 };
    },
    fail(url, delay) {
      plans.set(url, { error: true, delay: delay === undefined ? 5 : delay, readyState: 0 });
    },
    ok(url, delay, readyState, extra) {
      plans.set(url, Object.assign({
        error: false,
        delay: delay === undefined ? 8 : delay,
        readyState: readyState === undefined ? 4 : readyState
      }, extra || {}));
    },
    wait(ms) {
      return new Promise((resolve) => later(resolve, ms));
    },
    cleanup() {
      sandbox.SanctuaryPlayer.reset();
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    }
  };

  const videos = {
    playerCurrent: new PlaybackVideo('playerCurrent', harness),
    playerNext: new PlaybackVideo('playerNext', harness)
  };
  const ghost = new PlaybackVideo('loopGhostVideo', harness);
  ghost.classList.add('loop-ghost-video');
  const veil = {
    id: 'videoLoopVeil',
    classList: new FakeClassList(),
    style: {
      values: {},
      setProperty(name, value) { this.values[name] = String(value); },
      removeProperty(name) { delete this.values[name]; }
    }
  };

  const document = {
    readyState: 'complete',
    hidden: false,
    addEventListener(type, handler) {
      (documentListeners[type] = documentListeners[type] || []).push(handler);
    },
    removeEventListener() {},
    getElementById(id) {
      if (opts.veil && id === 'videoLoopVeil') return veil;
      if (id === 'loopGhostVideo') return ghost;
      return videos[id] || null;
    },
    querySelectorAll(selector) {
      if (!/^video$/i.test(String(selector))) return [];
      return Object.keys(videos).map((id) => videos[id]).concat([ghost], harness.extraVideos);
    }
  };

  const navigator = {
    userAgent: opts.userAgent || (opts.mobile
      ? 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'
      : 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36'),
    platform: opts.platform || (opts.mobile ? 'Linux armv8l' : 'Linux x86_64'),
    maxTouchPoints: opts.maxTouchPoints === undefined ? (opts.mobile ? 5 : 0) : opts.maxTouchPoints,
    hardwareConcurrency: 8,
    deviceMemory: 8,
    connection: opts.connection || { effectiveType: '4g', downlink: 10, rtt: 50 }
  };
  if (opts.mediaCapabilities) navigator.mediaCapabilities = opts.mediaCapabilities;

  const sandbox = {
    console, Date, Math, Promise, Number, String, Boolean, isFinite,
    document, navigator, setTimeout, clearTimeout,
    innerWidth: opts.innerWidth === undefined ? 0 : opts.innerWidth,
    innerHeight: opts.innerHeight === undefined ? 0 : opts.innerHeight,
    devicePixelRatio: opts.devicePixelRatio === undefined ? 1 : opts.devicePixelRatio,
    matchMedia(query) {
      return { matches: Boolean(opts.reducedMotion) && /prefers-reduced-motion/.test(String(query)) };
    },
    addEventListener(type, handler) {
      (windowListeners[type] = windowListeners[type] || []).push(handler);
    },
    removeEventListener() {}
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('player.js'), sandbox, { filename: 'player.js' });

  return Object.assign(harness, {
    player: sandbox.SanctuaryPlayer,
    videos,
    ghost,
    veil,
    fireDocument(type, event) {
      (documentListeners[type] || []).slice().forEach((handler) => handler(event || { type }));
    },
    fireWindow(type, event) {
      (windowListeners[type] || []).slice().forEach((handler) => handler(event || { type }));
    },
    current() {
      return Object.keys(videos).map((id) => videos[id])
        .filter((video) => video.classList.contains('is-current'))[0] || null;
    },
    watching() {
      return Object.keys(videos).map((id) => videos[id])
        .filter((video) => video.classList.contains('is-current') || video.classList.contains('is-outgoing'))[0] || null;
    },
    inactive() {
      const current = Object.keys(videos).map((id) => videos[id])
        .filter((video) => video.classList.contains('is-current'))[0] || null;
      return Object.keys(videos).map((id) => videos[id]).filter((video) => video !== current)[0] || null;
    }
  });
}

function sceneClip(id, root) {
  const base = root || 'https://example.test';
  return {
    id,
    url: base + '/' + id + '.mp4',
    url720: base + '/mp4-720/' + id + '.mp4',
    url1080: base + '/mp4-1080/' + id + '.mp4'
  };
}

async function auditPlaybackResilience() {
  /* 1. A failed 1080p first clip must fall back to its 720p version, and the
   * frame is not "started" until the incoming video is ready to show. */
  const fallback = createPlaybackHarness();
  const fallbackStarts = [];
  const fallbackReady = [];
  const fallbackErrors = [];
  fallback.player.onStart = (clip) => fallbackStarts.push(clip);
  fallback.player.onReady = (clip) => fallbackReady.push(clip);
  fallback.player.onError = (clip) => fallbackErrors.push(clip);
  const first = { ...sceneClip('scene-01'), stage: 'shadow' };
  const second = { ...sceneClip('scene-02'), palette: 'cold' };
  fallback.fail(first.url1080, 5);
  fallback.ok(first.url720, 25);
  fallback.player.warm(first);
  fallback.player.show(first, second);
  await fallback.wait(10);
  check('player fallback: a failed 1080 frame is not started before it can show',
    fallbackStarts.length === 0 && fallback.player.snapshot().current.current === false);
  await fallback.wait(90);
  check('player fallback: the first 1080p failure loads the 720p version',
    fallback.player.level() === '720' &&
    Boolean(fallback.current()) && fallback.current().getAttribute('src') === first.url720);
  check('player fallback: the frame starts only after the 720p video is ready',
    fallbackStarts.length === 1 && fallbackReady.length === 1 &&
    fallback.current().classList.contains('is-current'));
  check('player fallback: no error is raised when 720p works', fallbackErrors.length === 0);
  check('quality: a fallback does not pin the following clip to 720',
    fallback.player.pickUrl(second) === second.url1080);
  fallback.ok(second.url1080, 25);
  fallback.player.show(second);
  await fallback.wait(120);
  check('quality: the following scene actually becomes current in 1080 after fallback',
    fallback.player.level() === '1080' && fallback.current() !== null &&
    fallback.current().getAttribute('src') === second.url1080 && fallbackStarts.length === 2);
  fallback.cleanup();

  /* Abandoned loading attempts must release their listeners immediately. A
   * burst of twenty requests inside one window is coalesced to the latest one:
   * nothing in flight is left behind while the engine waits for the window. */
  const abandoned = createPlaybackHarness();
  const listenerCount = () => Object.values(abandoned.videos).reduce((total, video) =>
    total + Object.values(video.listeners).reduce((sum, list) => sum + list.length, 0), 0);
  const baselineListeners = listenerCount();
  const abandonedErrors = [];
  abandoned.player.onError = (clip) => abandonedErrors.push(clip);
  for (let index = 0; index < 20; index += 1) {
    const clip = sceneClip('abandoned-' + index);
    abandoned.ok(clip.url1080, 5000);
    abandoned.player.show(clip);
  }
  check('player cleanup: a request burst leaves no readiness listeners in flight',
    listenerCount() === baselineListeners && abandoned.player.stats().coalesced > 0,
    String(listenerCount() - baselineListeners));
  check('player cleanup: the burst keeps only the last intent, not twenty',
    abandoned.player.stats().deferred === true);
  abandoned.player.reset();
  await abandoned.wait(10);
  check('player cleanup: reset immediately releases temporary readiness listeners',
    listenerCount() === baselineListeners, String(listenerCount() - baselineListeners));
  check('player cleanup: reset also drops the held intent and its timer',
    abandoned.player.stats().deferred === false && abandoned.player.stats().timers === 0,
    JSON.stringify(abandoned.player.stats()));
  check('player cleanup: cancellation does not report a stale playback error', abandonedErrors.length === 0);
  abandoned.cleanup();

  const coalesced = createPlaybackHarness();
  const lastClip = sceneClip('coalesce-19');
  for (let index = 0; index < 20; index += 1) {
    const clip = index === 19 ? lastClip : sceneClip('coalesce-' + index);
    coalesced.ok(clip.url1080, 5000);
    coalesced.player.show(clip);
  }
  const duringBurst = Object.values(coalesced.videos).reduce((total, video) => total + video.loads, 0);
  check('player cleanup: only the first request of a burst opens a pipeline',
    duringBurst === 1 && coalesced.player.stats().deferred === true, String(duringBurst));
  const loadedTotal = () => Object.values(coalesced.videos).reduce((total, video) => total + video.loads, 0);
  const coalescedDeadline = Date.now() + 4000;
  while (loadedTotal() < 2 && Date.now() < coalescedDeadline) await coalesced.wait(15);
  const burstLoads = loadedTotal();
  const loadingSource = Object.values(coalesced.videos)
    .map((video) => video.getAttribute('src')).filter(Boolean)[0];
  check('player cleanup: the coalesced window starts the last intent and nothing else',
    burstLoads === 2 && loadingSource === lastClip.url1080,
    String(burstLoads) + ' / ' + String(loadingSource));
  coalesced.cleanup();

  /* 1a2. The core swipe contract: a prepared neighbour takes the screen
   * without a second pipeline rebuild, and nothing is left ticking. */
  const prepared = createPlaybackHarness();
  const preparedFirst = sceneClip('prepared-01');
  const preparedSecond = sceneClip('prepared-02');
  prepared.ok(preparedFirst.url1080, 8);
  prepared.ok(preparedSecond.url1080, 8);
  prepared.player.show(preparedFirst, preparedSecond);
  await prepared.wait(600);
  const preparedSpare = prepared.inactive();
  const preparedLoads = preparedSpare.loads;
  check('player swipe: the following clip is preloaded before the swipe',
    preparedSpare.getAttribute('src') === preparedSecond.url1080 && preparedSpare.readyState >= 2);
  prepared.player.show(preparedSecond);
  await prepared.wait(80);
  check('player swipe: a prepared neighbour becomes the frame without a reload',
    prepared.current() !== null &&
    prepared.current().getAttribute('src') === preparedSecond.url1080 &&
    preparedSpare.loads === preparedLoads,
    String(preparedSpare.loads) + ' / ' + String(preparedLoads));
  await prepared.wait(500);
  check('player swipe: a settled swipe leaves no timer or waiter behind',
    prepared.player.stats().timers === 0 && prepared.player.stats().waiters === 0,
    JSON.stringify(prepared.player.stats()));
  prepared.cleanup();

  /* 1b. A slow but healthy 1080p load is not counted as started early. */  const slow = createPlaybackHarness();
  const slowStarts = [];
  slow.player.onStart = (clip) => slowStarts.push(clip);
  slow.ok(first.url1080, 70);
  slow.player.warm(first);
  slow.player.show(first, second);
  await slow.wait(20);
  check('player readiness: a loading frame is not marked current',
    slowStarts.length === 0 && slow.current() === null);
  await slow.wait(90);
  check('player readiness: a ready frame becomes current and starts once',
    slowStarts.length === 1 && slow.current() !== null &&
    slow.current().getAttribute('src') === first.url1080);
  slow.cleanup();

  /* 1c. When neither version can load, onError fires and nothing hangs on black. */
  const dead = createPlaybackHarness();
  const deadStarts = [];
  const deadErrors = [];
  dead.player.onStart = (clip) => deadStarts.push(clip);
  dead.player.onError = (clip) => deadErrors.push(clip);
  dead.fail(first.url1080, 5);
  dead.fail(first.url720, 10);
  dead.player.warm(first);
  dead.player.show(first, second);
  await dead.wait(120);
  check('player failure: both versions failing calls onError exactly once',
    deadErrors.length === 1 && deadErrors[0] === first, String(deadErrors.length));
  check('player failure: a dead frame never becomes current or started',
    deadStarts.length === 0 && dead.current() === null && dead.player.snapshot().pending === false);
  dead.cleanup();

  /* 2. Repeating the current clip must not replace the preloaded next clip. */
  const loop = createPlaybackHarness();
  const loops = [];
  loop.player.onLoop = (clip) => loops.push(clip);
  loop.ok(first.url1080, 8);
  loop.ok(second.url1080, 8);
  loop.player.show(first, second);
  await loop.wait(40);
  await loop.wait(430);
  const preloaded = loop.inactive();
  check('player loop: the following clip is preloaded into the second slot',
    preloaded.getAttribute('src') === second.url1080 && preloaded.readyState >= 2);
  const nextLoads = preloaded.loads;
  const nextSource = preloaded.getAttribute('src');
  const playing = loop.current();
  check('player loop: an ordinary frame uses the native loop attribute', playing.loop === true);
  playing.currentTime = playing.duration - 0.01;
  playing.fire('timeupdate');
  await loop.wait(40);
  check('player loop: the repeat keeps the already loaded following clip',
    preloaded.getAttribute('src') === nextSource && preloaded.loads === nextLoads,
    String(preloaded.loads) + ' / ' + String(nextLoads));
  check('player loop: the current clip repeats in place without a seek',
    loop.current() === playing && playing.classList.contains('is-current') &&
    playing.currentTime === playing.duration - 0.01 && !playing.paused && loops.length === 1);
  playing.fire('timeupdate');
  check('player loop: the seam is reported once per pass', loops.length === 1);
  playing.currentTime = 0.01;
  playing.fire('timeupdate');
  playing.currentTime = playing.duration - 0.01;
  playing.fire('timeupdate');
  check('player loop: the next pass is reported again', loops.length === 2);
  loop.cleanup();

  /* 2a. A native loop never arms the self-loop veil. */
  const seam = createPlaybackHarness({ veil: true });
  seam.ok(first.url1080, 8);
  seam.player.show(first);
  await seam.wait(60);
  const seamVideo = seam.current();
  check('loop seam: a running clip is not dimmed before its last moment',
    Boolean(seamVideo) && !seam.veil.classList.contains('is-loop-dim'));
  seamVideo.currentTime = seamVideo.duration - 0.4;
  seamVideo.fire('timeupdate');
  check('loop seam: a native loop is never dimmed near its end',
    seamVideo.loop === true && !seam.veil.classList.contains('is-loop-dim'));
  seam.cleanup();

  /* 2a2. The same-slot fallback keeps the veil when the loop attribute is off. */
  const fallbackLoop = createPlaybackHarness({ veil: true });
  fallbackLoop.ok(first.url1080, 8);
  fallbackLoop.player.show(first);
  await fallbackLoop.wait(60);
  const fallbackVideo = fallbackLoop.current();
  fallbackVideo.loop = false;
  fallbackVideo.currentTime = fallbackVideo.duration - 0.4;
  fallbackVideo.fire('timeupdate');
  check('loop fallback: the last moments fade the frame towards the stage tone',
    fallbackLoop.veil.classList.contains('is-loop-dim') &&
    fallbackLoop.veil.style.values['--loop-dim-ms'] === '400ms',
    JSON.stringify(fallbackLoop.veil.style.values));
  fallbackVideo.currentTime = fallbackVideo.duration - 0.01;
  fallbackVideo.fire('timeupdate');
  check('loop fallback: the repeat starts in the same slot under the veil',
    fallbackLoop.veil.classList.contains('is-loop-hold') &&
    !fallbackVideo.paused && fallbackVideo.currentTime < 0.5);
  fallbackVideo.fire('playing');
  check('loop fallback: the veil lifts immediately when playback resumes',
    !fallbackLoop.veil.classList.contains('is-loop-hold') &&
    !fallbackLoop.veil.classList.contains('is-loop-dim'));
  fallbackLoop.cleanup();

  const seamCut = createPlaybackHarness({ veil: true });
  seamCut.ok(first.url1080, 8);
  seamCut.ok(second.url1080, 8);
  seamCut.player.show(first, second);
  await seamCut.wait(60);
  const seamCutVideo = seamCut.current();
  seamCutVideo.loop = false;
  seamCutVideo.currentTime = seamCutVideo.duration - 0.4;
  seamCutVideo.fire('timeupdate');
  const seamArmed = seamCut.veil.classList.contains('is-loop-dim');
  seamCut.player.show(second);
  check('loop seam: a scene handover clears the veil before the cut',
    seamArmed && !seamCut.veil.classList.contains('is-loop-dim') &&
    !seamCut.veil.classList.contains('is-loop-hold'));
  seamCut.cleanup();

  const seamHold = createPlaybackHarness({ veil: true });
  seamHold.ok(first.url1080, 8);
  seamHold.player.show({ ...first, holdEnd: true });
  await seamHold.wait(60);
  const seamHoldVideo = seamHold.current();
  seamHoldVideo.currentTime = seamHoldVideo.duration - 0.4;
  seamHoldVideo.fire('timeupdate');
  check('loop seam: the closing frame is held, never dimmed',
    seamHoldVideo.loop === false && !seamHold.veil.classList.contains('is-loop-dim'));
  seamHold.cleanup();

  const seamStill = createPlaybackHarness({ veil: true, reducedMotion: true });
  seamStill.ok(first.url1080, 8);
  seamStill.player.show(first);
  await seamStill.wait(60);
  const seamStillVideo = seamStill.current();
  seamStillVideo.currentTime = seamStillVideo.duration - 0.4;
  seamStillVideo.fire('timeupdate');
  check('loop seam: reduced motion keeps the plain cut', !seamStill.veil.classList.contains('is-loop-dim'));
  seamStill.cleanup();

  /* 2b. A calm pass dissolves into its own repeat on the hidden ghost layer.
   * The swipe spare stays untouched, the main slot is handed back at the same
   * moment, and the loop attribute returns before the next pass. */
  const xfade = createPlaybackHarness();
  xfade.ok(first.url1080, 8);
  xfade.ok(second.url1080, 8);
  xfade.player.show(first, second);
  await xfade.wait(560);
  const xfadeSpare = xfade.inactive();
  const xfadePreloadSrc = xfadeSpare.getAttribute('src');
  const xfadePreloadLoads = xfadeSpare.loads;
  const xfadeVideo = xfade.current();
  check('loop crossfade: the ghost is hidden and paused at rest',
    xfade.ghost !== xfadeVideo && xfade.ghost !== xfade.inactive() &&
    xfade.ghost.paused && !xfade.ghost.classList.contains('is-loop-visible') &&
    xfade.ghost.muted === true && xfade.ghost.getAttribute('src') === first.url1080);
  xfadeVideo.currentTime = xfadeVideo.duration - 0.65;
  xfadeVideo.fire('timeupdate');
  await xfade.wait(160);
  check('loop crossfade: the last half second dissolves into the ghost',
    xfadeVideo.loop === false &&
    xfadeVideo.classList.contains('is-loop-fading') &&
    xfade.ghost.classList.contains('is-loop-visible') &&
    !xfade.ghost.paused &&
    xfade.ghost.getAttribute('src') === first.url1080,
    JSON.stringify({ loop: xfadeVideo.loop, ghost: xfade.ghost.paused,
      ghostClass: [...xfade.ghost.classList.set], currentClass: [...xfadeVideo.classList.set] }));
  check('loop crossfade: the swipe spare stays exactly where it was',
    xfadeSpare.getAttribute('src') === xfadePreloadSrc &&
    xfadeSpare.loads === xfadePreloadLoads,
    String(xfadeSpare.loads) + ' / ' + String(xfadePreloadLoads));
  await xfade.wait(700);
  check('loop crossfade: the main slot takes the picture back at the same moment',
    xfade.current() === xfadeVideo && xfadeVideo.loop === true &&
    xfadeVideo.classList.contains('is-current') &&
    !xfadeVideo.classList.contains('is-loop-fading') &&
    !xfade.ghost.classList.contains('is-loop-visible') &&
    xfade.ghost.paused && xfadeVideo.getAttribute('src') === first.url1080,
    JSON.stringify({ loop: xfadeVideo.loop, paused: xfade.ghost.paused,
      ghostClass: [...xfade.ghost.classList.set], currentClass: [...xfadeVideo.classList.set] }));
  check('loop crossfade: the handback leaves the spare preloaded for the swipe',
    xfadeSpare.getAttribute('src') === xfadePreloadSrc &&
    xfadeSpare.loads === xfadePreloadLoads);
  xfade.cleanup();

  const xfadeCancel = createPlaybackHarness();
  xfadeCancel.ok(first.url1080, 8);
  xfadeCancel.ok(second.url1080, 8);
  xfadeCancel.player.show(first, second);
  await xfadeCancel.wait(560);
  const xfadeCancelVideo = xfadeCancel.current();
  xfadeCancelVideo.currentTime = xfadeCancelVideo.duration - 0.65;
  xfadeCancelVideo.fire('timeupdate');
  await xfadeCancel.wait(160);
  const xfadeWasVisible = xfadeCancel.ghost.classList.contains('is-loop-visible');
  xfadeCancel.fireDocument('mousedown', { type: 'mousedown' });
  check('loop crossfade: a touch cancels the dissolve at once',
    xfadeWasVisible &&
    !xfadeCancel.ghost.classList.contains('is-loop-visible') &&
    xfadeCancel.ghost.paused &&
    !xfadeCancelVideo.classList.contains('is-loop-fading') &&
    xfadeCancelVideo.loop === true &&
    xfadeCancelVideo.classList.contains('is-current'),
    JSON.stringify({ visible: xfadeWasVisible, loop: xfadeCancelVideo.loop,
      ghostClass: [...xfadeCancel.ghost.classList.set], currentClass: [...xfadeCancelVideo.classList.set] }));
  xfadeCancel.fireWindow('mouseup', { type: 'mouseup' });
  xfadeCancel.cleanup();

  const xfadeReap = createPlaybackHarness();
  xfadeReap.ok(first.url1080, 8);
  xfadeReap.player.show(first);
  await xfadeReap.wait(60);
  check('loop crossfade: the ghost is never reaped as a surplus decoder',
    xfadeReap.player.enforceSlots() === 0);
  xfadeReap.cleanup();

  const opening = createPlaybackHarness();
  const productionFirst = { ...first, id: 'p02-01' };
  opening.ok(first.url1080, 8);
  opening.ok(second.url1080, 8);
  opening.player.show(productionFirst, second);
  await opening.wait(40);
  const openingVideo = opening.current();
  openingVideo.currentTime = 6.9;
  openingVideo.fire('timeupdate');
  check('player: the opening production scene does not restart before a swipe',
    opening.current() === openingVideo && openingVideo.currentTime === 6.9);
  opening.cleanup();

  /* 2b. The previous frame stays visible until the incoming frame is ready. */
  const handoff = createPlaybackHarness();
  handoff.ok(first.url1080, 8);
  handoff.ok(second.url1080, 90);
  handoff.player.show(first);
  await handoff.wait(40);
  const previous = handoff.current();
  check('video grade: the first clip has its own grade', previous.dataset.grade === 'shadow');
  handoff.player.show(second);
  check('player handoff: the previous frame stays current while the next loads',
    handoff.current() === previous && previous.classList.contains('is-current'));
  await handoff.wait(20);
  check('player handoff: the previous frame is still on screen mid-load',
    handoff.current() === previous);
  await handoff.wait(100);
  check('player handoff: the new frame takes over only when ready',
    handoff.current() !== previous && handoff.current().getAttribute('src') === second.url1080);
  check('video grade: the outgoing slot keeps its grade during handoff',
    previous.dataset.grade === 'shadow' && handoff.current().dataset.grade === 'cold');
  handoff.cleanup();

  /* 2b2. The fade waits for the seek to settle and for a real presented
   * frame, not just for readyState >= 2. */
  const gate = createPlaybackHarness();
  gate.ok(first.url1080, 8);
  gate.ok(second.url1080, 40);
  gate.player.show(first);
  await gate.wait(40);
  const gatePrevious = gate.current();
  const gateIncoming = gate.inactive();
  gateIncoming.currentTime = 3.6;
  gateIncoming.seeking = true;
  let pendingFrame = null;
  gateIncoming.requestVideoFrameCallback = (callback) => {
    pendingFrame = callback;
    return 7;
  };
  gateIncoming.cancelVideoFrameCallback = () => {};
  gate.player.show(second);
  await gate.wait(70);
  check('player frame gate: a seeked frame is not shown while the seek is still open',
    gate.current() === gatePrevious &&
    gateIncoming.classList.contains('is-current') === false);
  gateIncoming.seeking = false;
  gateIncoming.fire('seeked');
  await gate.wait(20);
  check('player frame gate: a ready slot waits for its presented frame callback',
    gate.current() === gatePrevious && typeof pendingFrame === 'function');
  pendingFrame();
  await gate.wait(15);
  check('player frame gate: the handoff happens only after the frame is presented',
    gate.current() === gateIncoming &&
    gateIncoming.getAttribute('src') === second.url1080 &&
    gateIncoming.style.values['--fade-ms'] === '450ms');
  check('player crossfade: the outgoing frame is still visible under the incoming ramp',
    gatePrevious.classList.contains('is-outgoing') && !gatePrevious.paused);
  await gate.wait(520);
  check('player crossfade: the outgoing slot is released after the ramp',
    !gatePrevious.classList.contains('is-outgoing') && gatePrevious.paused);
  gate.cleanup();

  /* 2b3. A swipe inside the ramp may not take the slot that is still part of
   * the crossfade: it waits for the ramp and then loads into a slot that is
   * no longer on screen. */
  const ramp = createPlaybackHarness();
  const rampFirst = sceneClip('ramp-01');
  const rampSecond = sceneClip('ramp-02');
  const rampThird = sceneClip('ramp-03');
  ramp.ok(rampFirst.url1080, 8);
  ramp.ok(rampSecond.url1080, 8);
  ramp.ok(rampThird.url1080, 8);
  ramp.player.show(rampFirst);
  await ramp.wait(40);
  ramp.player.show(rampSecond);
  await ramp.wait(40);
  const rampOutgoing = ramp.inactive();
  check('player ramp: the second scene takes the screen with a crossfade',
    Boolean(ramp.current()) && ramp.current().getAttribute('src') === rampSecond.url1080 &&
    rampOutgoing.classList.contains('is-outgoing'));
  const rampLoads = rampOutgoing.loads;
  ramp.player.show(rampThird);
  check('player ramp: a swipe inside the ramp seals the visible frame first',
    Boolean(ramp.current()) && ramp.current().classList.contains('is-sealed') &&
    !rampOutgoing.classList.contains('is-outgoing') && rampOutgoing.loads === rampLoads + 1,
    JSON.stringify({ sealed: Boolean(ramp.current()) && ramp.current().classList.contains('is-sealed'),
      loads: rampOutgoing.loads - rampLoads }));
  await ramp.wait(760);
  check('player ramp: the scene after the seal lands normally',
    Boolean(ramp.current()) && ramp.current().getAttribute('src') === rampThird.url1080 &&
    !ramp.current().classList.contains('is-sealed'),
    ramp.current() ? String(ramp.current().getAttribute('src')) : 'none');
  ramp.cleanup();

  const leaving = createPlaybackHarness();
  leaving.ok(first.url1080, 40);
  let callbacksAfterExit = 0;
  leaving.player.onReady = () => { callbacksAfterExit += 1; };
  leaving.player.onError = () => { callbacksAfterExit += 1; };
  leaving.player.show(first);
  leaving.player.reset();
  await leaving.wait(70);
  check('player reset: exiting releases both video sources and invalidates the pending load',
    callbacksAfterExit === 0 && !leaving.player.snapshot().pending &&
    !leaving.player.active().getAttribute('src') && !leaving.inactive().getAttribute('src'));
  leaving.cleanup();

  /* 2b3. Reduced motion cuts directly once the incoming frame is ready. */
  const cut = createPlaybackHarness({ reducedMotion: true });
  cut.ok(first.url1080, 8);
  cut.ok(second.url1080, 20);
  cut.player.show(first);
  await cut.wait(40);
  const cutPrevious = cut.current();
  cut.player.show(second);
  await cut.wait(200);
  check('player reduced motion: the ready frame is cut in without an opacity ramp',
    cut.current() !== cutPrevious &&
    cut.current().getAttribute('src') === second.url1080 &&
    cut.current().style.values['--fade-ms'] === '0ms');
  cut.cleanup();

  /* 2c. Fast swipes: a stale load must not show an older scene after the
   * latest swipe. A neighbour that is still loading is overtaken by the newly
   * selected scene; the old neighbour never becomes current. */
  const swipe = createPlaybackHarness();
  const third = sceneClip('scene-03');
  swipe.ok(first.url1080, 10);
  swipe.ok(second.url1080, 250);
  swipe.ok(third.url1080, 300);
  swipe.player.show(first);
  await swipe.wait(60);
  swipe.player.show(second, third);
  await swipe.wait(10);
  swipe.player.show(first);
  await swipe.wait(5);
  const neighbour = swipe.inactive();
  check('player swipe: returning to current scene releases the superseded neighbour',
    !neighbour.getAttribute('src') && !swipe.player.snapshot().pending &&
    swipe.current().getAttribute('src') === first.url1080);
  swipe.player.show(second, third);
  await swipe.wait(5);
  swipe.player.show(third);
  /* The last swipe of a burst may wait for the admission window before its
   * load starts, so the observation follows the outcome instead of a fixed
   * number of ticks: the scene that wins must be the last one requested. */
  const seen = [];
  const winnerDeadline = Date.now() + 6000;
  while (Date.now() < winnerDeadline) {
    const source = swipe.current() ? swipe.current().getAttribute('src') : '';
    if (source && seen[seen.length - 1] !== source) seen.push(source);
    if (source === third.url1080) break;
    await swipe.wait(5);
  }
  check('player swipe: the last selected scene wins after fast swipes',
    Boolean(swipe.current()) && swipe.current().getAttribute('src') === third.url1080,
    (swipe.current() ? swipe.current().getAttribute('src') : 'none') + ' after ' + seen.join(' > '));
  check('player swipe: the superseded scene never takes the screen',
    seen.indexOf(second.url1080) === -1, seen.join(' > '));
  swipe.cleanup();
}


/* ---------------------------------------- swipe storms (runtime) */

async function auditFeedPreview() {
  check('feed preview: journey and stars use their existing first-frame posters',
    /function firstFramePoster\(route\)/.test(appSource) &&
    /story-journey\.webp/.test(appSource) &&
    /story-stars\.webp/.test(appSource) &&
    /poster: index === 0 \? firstFramePoster\(state\.route\) : ''/.test(appSource));

  const h = createPlaybackHarness();
  const first = sceneClip('preview-first');
  const second = sceneClip('preview-second');
  h.ok(first.url1080, 8);
  h.ok(second.url1080, 8);
  const poster = './assets/story-journey.webp';
  const videos = () => [h.videos.playerCurrent, h.videos.playerNext];
  h.player.show(first, second, { poster });
  await h.wait(120);
  check('feed preview: the first frame carries the route poster while it loads',
    videos().some((video) => video.getAttribute('poster') === poster),
    videos().map((video) => String(video.getAttribute('poster'))).join(','));
  h.player.show(second, null, { poster: '' });
  await h.wait(200);
  check('feed preview: later frames do not inherit the first-frame poster',
    videos().every((video) => video.getAttribute('poster') === null),
    videos().map((video) => String(video.getAttribute('poster'))).join(','));
  h.cleanup();
}

async function auditSwipeStorm() {
  /* Eleven frames requested about ninety milliseconds apart while every load
   * takes 420 ms is the reported failure: more than two decoders wanted at
   * once, stale loads piling up, warm timers firing in a batch. The engine may
   * start one pipeline per window, must keep exactly two slots, must keep a
   * frame on screen at every moment and must settle on the last scene. */
  const h = createPlaybackHarness();
  const waitFor = async (target, predicate, timeout) => {
    const deadline = Date.now() + (timeout || 5000);
    while (Date.now() < deadline) {
      if (predicate()) return true;
      await target.wait(15);
    }
    return Boolean(predicate());
  };
  const clips = [];
  for (let index = 0; index < 11; index += 1) clips.push(sceneClip('storm-' + index));
  clips.forEach((clip) => h.ok(clip.url1080, 420));
  const errors = [];
  const starts = [];
  h.player.onError = (clip) => errors.push(clip);
  h.player.onStart = (clip) => starts.push(clip.id);

  h.player.show(clips[0], clips[1]);
  const openingDeadline = Date.now() + 5000;
  while (!h.current() && Date.now() < openingDeadline) await h.wait(10);
  const firstFrame = h.current();
  check('swap storm: the opening frame is on screen before the burst', Boolean(firstFrame));

  const loadsBefore = Object.values(h.videos).reduce((total, video) => total + video.loads, 0);
  let missingFrames = 0;
  let slotViolations = 0;
  let visibleReloads = 0;
  let previousCurrent = firstFrame;
  let previousLoads = firstFrame ? firstFrame.loads : 0;
  const seenOrder = [];
  const sample = () => {
    const frame = h.current();
    if (!frame) missingFrames += 1;
    if (frame && frame === previousCurrent && frame.loads > previousLoads) visibleReloads += 1;
    previousCurrent = frame;
    previousLoads = frame ? frame.loads : 0;
    const live = Object.values(h.videos).filter((video) => video.getAttribute('src'));
    if (live.length > 2) slotViolations += 1;
    if (frame) {
      const source = frame.getAttribute('src');
      if (seenOrder[seenOrder.length - 1] !== source) seenOrder.push(source);
    }
  };

  /* The swipes are driven on an absolute timeline and sampled from a parallel
   * timer: a slow CI runner must not stretch the burst out of the storm window
   * or the audit would measure the runner instead of the engine. */
  const swipes = 10;
  const cadence = 90;
  const burstStartedAt = Date.now();
  const sampler = setInterval(sample, 12);
  try {
    for (let step = 1; step <= swipes; step += 1) {
      const delay = burstStartedAt + step * cadence - Date.now();
      if (delay > 0) await h.wait(delay);
      h.player.show(clips[step]);
    }
  } finally {
    clearInterval(sampler);
  }
  const burstMs = Date.now() - burstStartedAt;

  const burstStats = h.player.stats();
  const loadsDuring = Object.values(h.videos).reduce((total, video) => total + video.loads, 0) - loadsBefore;
  if (STORM_REPORT) {
    console.log('storm report: ' + JSON.stringify({
      swipes,
      burstMs,
      pipelines: loadsDuring,
      held: burstStats.held,
      coalesced: burstStats.coalesced,
      missingFrames,
      visibleReloads,
      slotViolations,
      announced: starts.length
    }));
  }
  check('swap storm: a ten-swipe burst does not start ten pipelines',
    loadsDuring < swipes && loadsDuring <= 6, String(loadsDuring) + ' in ' + String(burstMs) + ' ms');
  check('swap storm: held and superseded requests are recorded, not silently dropped',
    burstStats.held > 0 && burstStats.coalesced > 0,
    JSON.stringify({ held: burstStats.held, coalesced: burstStats.coalesced }));
  check('swap storm: a frame stays on screen at every sample of the burst',
    missingFrames === 0, String(missingFrames));
  check('swap storm: the visible slot is never reloaded while it is visible',
    visibleReloads === 0, String(visibleReloads));
  check('swap storm: no third decoder and no error appears mid-burst',
    slotViolations === 0 && errors.length === 0,
    String(slotViolations) + ' / ' + String(errors.length));

  const settleDeadline = Date.now() + 8000;
  let rest = h.player.stats();
  while (Date.now() < settleDeadline) {
    const frame = h.current();
    if (!rest.deferred && rest.timers === 0 && rest.waiters === 0 &&
      frame && frame.getAttribute('src') === h.player.pickUrl(clips[10])) break;
    await h.wait(25);
    rest = h.player.stats();
  }
  const settled = h.current();
  const settledSource = settled ? settled.getAttribute('src') : 'none';
  check('swap storm: the last requested scene wins after the burst',
    Boolean(settled) && settledSource === h.player.pickUrl(clips[10]), settledSource);
  const order = seenOrder.map((source) => clips.findIndex((clip) => h.player.pickUrl(clip) === source));
  const chronological = order.every((value, index) => index === 0 || value > order[index - 1]);
  check('swap storm: shown scenes only move forward, a superseded scene never returns',
    chronological, order.join(' > '));
  const startOrder = starts.map((id) => clips.findIndex((clip) => clip.id === id));
  check('swap storm: a scene that was swiped past never takes the screen',
    startOrder.every((value, index) => index === 0 || value > startOrder[index - 1]),
    startOrder.join(' > '));
  check('swap storm: the burst settles on exactly one announcement of the last scene',
    starts.filter((id) => id === clips[10].id).length === 1 && starts[starts.length - 1] === clips[10].id &&
    starts.length === new Set(starts).size,
    starts.join(' > '));
  check('swap storm: the burst leaves no timer, waiter or held intent behind',
    rest.timers === 0 && rest.waiters === 0 && rest.deferred === false && rest.storm === false,
    JSON.stringify(rest));
  check('swap storm: exactly two slots survive the burst',
    h.player.enforceSlots() === 0 &&
    h.player.snapshot().current !== null && h.player.snapshot().next !== null);
  const visibleReloadsDuringBurst = Object.values(h.videos)
    .reduce((total, video) => total + (video.visibleLoads || 0), 0);
  check('swap storm: no slot that is still on screen is reloaded during the burst',
    visibleReloadsDuringBurst === 0, String(visibleReloadsDuringBurst));
  h.cleanup();

  /* The 320 ms warm is untouched for an ordinary cut. The quiet gate is
   * measured from the moment the frame is really announced, not from a sleep. */
  const warm = createPlaybackHarness();
  const warmFirst = sceneClip('warm-01');
  const warmSecond = sceneClip('warm-02');
  warm.ok(warmFirst.url1080, 8);
  warm.ok(warmSecond.url1080, 8);
  let promotedAt = 0;
  warm.player.onStart = () => { promotedAt = Date.now(); };
  warm.player.show(warmFirst, warmSecond);
  const warmSpare = warm.inactive();
  const warmDeadline = Date.now() + 5000;
  let appearedAt = 0;
  while (Date.now() < warmDeadline) {
    if (warmSpare.getAttribute('src')) {
      if (!appearedAt) appearedAt = Date.now();
      if (warmSpare.readyState >= 2) break;
    }
    await warm.wait(10);
  }
  const warmDelay = promotedAt && appearedAt ? appearedAt - promotedAt : -1;
  check('swap storm: the 320 ms warm still prepares the next frame after a settled cut',
    warmSpare.getAttribute('src') === warmSecond.url1080 && warmSpare.readyState >= 2 &&
    warmDelay >= 300 && warmDelay <= 2000,
    String(warmSpare.getAttribute('src')) + ' after ' + String(warmDelay) + ' ms, readyState ' + String(warmSpare.readyState));
  warm.cleanup();

  /* Returning to the frame that is already on screen must also cancel a scene
   * that is only waiting in the window. Otherwise the held scene takes the
   * screen a moment after the viewer came back. */
  const back = createPlaybackHarness();
  const backFirst = sceneClip('back-01');
  const backSecond = sceneClip('back-02');
  const backThird = sceneClip('back-03');
  back.ok(backFirst.url1080, 8);
  back.ok(backSecond.url1080, 800);
  back.ok(backThird.url1080, 60);
  back.player.show(backFirst);
  await waitFor(back, () => Boolean(back.current()), 4000);
  const backVisible = back.current();
  back.player.show(backSecond);
  await waitFor(back, () => back.player.stats().pending === true, 3000);
  back.player.show(backThird);
  back.player.show(backFirst);
  check('swap storm: returning to the visible frame drops the held scene',
    back.player.stats().deferred === false &&
    back.current() === backVisible && Boolean(backVisible) && backVisible.classList.contains('is-current'),
    JSON.stringify(back.player.stats()));
  await waitFor(back, () => back.current() === backVisible && back.player.stats().deferred === false, 3000);
  check('swap storm: the dropped scene never takes the screen afterwards',
    back.current() === backVisible && backVisible.getAttribute('src') === backFirst.url1080,
    back.current() ? String(back.current().getAttribute('src')) : 'none');
  back.cleanup();

  /* A pause inside the window must postpone the held scene, not lose it and
   * not start a load while the stage is not on screen. */
  const parked = createPlaybackHarness();
  const parkedFirst = sceneClip('parked-01');
  const parkedSlow = sceneClip('parked-02');
  const parkedHeld = sceneClip('parked-03');
  parked.ok(parkedFirst.url1080, 8);
  parked.ok(parkedSlow.url1080, 900);
  parked.ok(parkedHeld.url1080, 40);
  parked.player.show(parkedFirst);
  await waitFor(parked, () => Boolean(parked.current()), 4000);
  const parkedVisible = parked.current();
  parked.player.show(parkedSlow);
  await waitFor(parked, () => parked.player.stats().pending === true, 3000);
  parked.player.show(parkedHeld);
  parked.player.pause();
  check('swap storm: a pause keeps the held intent without starting a load',
    parked.player.stats().deferred === true && parked.player.stats().timers === 0 &&
    parked.current() === parkedVisible,
    JSON.stringify(parked.player.stats()));
  await parked.wait(300);
  check('swap storm: nothing is prepared while the stage is paused',
    parked.current() === parkedVisible, parked.current() ? String(parked.current().getAttribute('src')) : 'none');
  parked.player.resume();
  await waitFor(parked, () => parked.current() && parked.current().getAttribute('src') === parkedHeld.url1080, 4000);
  check('swap storm: resuming the stage applies the held scene once',
    parked.current() !== parkedVisible &&
    parked.current().getAttribute('src') === parkedHeld.url1080 &&
    parked.player.stats().deferred === false,
    parked.current() ? String(parked.current().getAttribute('src')) : 'none');
  parked.cleanup();

  /* A third <video> is destroyed, not muted: the real slots are untouched. */
  const budget = createPlaybackHarness();
  const budgetClip = sceneClip('budget-01');
  budget.ok(budgetClip.url1080, 8);
  budget.player.show(budgetClip);
  await waitFor(budget, () => Boolean(budget.current()), 4000);
  const visible = budget.current();
  const leaked = new PlaybackVideo('leaked-video', budget);
  leaked.setAttribute('src', 'https://example.test/mp4-1080/leaked.mp4');
  const parent = { removed: [], removeChild(node) { this.removed.push(node); } };
  leaked.parentNode = parent;
  budget.extraVideos.push(leaked);
  const killed = budget.player.enforceSlots();
  check('slot budget: a third video element is killed instead of muted',
    killed === 1 && !leaked.getAttribute('src') && parent.removed[0] === leaked,
    String(killed));
  check('slot budget: killing the surplus leaves the visible frame playing',
    Boolean(visible) && visible.getAttribute('src') === budgetClip.url1080 &&
    visible.classList.contains('is-current') && budget.player.stats().kills === 1,
    visible ? String(visible.getAttribute('src')) : 'none');
  budget.cleanup();
}

/* ------------------------------------- mobile prewarm (runtime) */

async function auditMobilePrewarm() {
  const waitFor = async (h, predicate, timeout) => {
    const deadline = Date.now() + (timeout || 6000);
    while (Date.now() < deadline) {
      if (predicate()) return true;
      await h.wait(10);
    }
    return Boolean(predicate());
  };
  const sourceOf = (video) => (video ? video.getAttribute('src') : 'none');

  /* A settled phone frame may warm one light spare, and only the catalogue
     frame ahead. The quiet window is measured before the first load starts. */
  const settled = createPlaybackHarness({ mobile: true });
  const s0 = sceneClip('mobile-0');
  const s1 = sceneClip('mobile-1');
  settled.ok(s0.url720, 8);
  settled.ok(s1.url720, 8);
  settled.player.show(s0, s1);
  await waitFor(settled, () => settled.current() &&
    sourceOf(settled.current()) === s0.url720 && !settled.current().paused, 4000);
  const settledSpare = settled.inactive();
  await settled.wait(220);
  check('mobile prewarm: a settled frame keeps the spare quiet for the first 500 ms',
    sourceOf(settledSpare) !== s1.url720, sourceOf(settledSpare));
  const settledWarm = await waitFor(settled, () =>
    sourceOf(settledSpare) === s1.url720 && settledSpare.readyState >= 2, 3000);
  check('mobile prewarm: after the quiet window the spare holds the next frame in 720p',
    settledWarm && settledSpare.readyState >= 2 &&
    settled.player.pickUrl(s1) === s1.url720 &&
    Object.values(settled.videos).every((video) => sourceOf(video) !== s1.url1080),
    sourceOf(settledSpare) + ' ready=' + String(settledSpare.readyState));
  settled.cleanup();

  /* The visible slot must really be playing and comfortably inside the clip. */
  const guarded = createPlaybackHarness({ mobile: true });
  const g0 = sceneClip('mobile-guard-0');
  const g1 = sceneClip('mobile-guard-1');
  guarded.ok(g0.url720, 8);
  guarded.ok(g1.url720, 8);
  guarded.player.show(g0, g1);
  await waitFor(guarded, () => guarded.current() &&
    sourceOf(guarded.current()) === g0.url720 && !guarded.current().paused, 4000);
  const guardedCurrent = guarded.current();
  const guardedSpare = guarded.inactive();
  guardedCurrent.paused = true;
  await guarded.wait(800);
  const pausedSpare = sourceOf(guardedSpare);
  guardedCurrent.paused = false;
  guardedCurrent.currentTime = guardedCurrent.duration - 1;
  await guarded.wait(800);
  const edgeSpare = sourceOf(guardedSpare);
  check('mobile prewarm: a paused or ending frame never starts the spare download',
    pausedSpare !== g1.url720 && edgeSpare !== g1.url720,
    pausedSpare + ' / ' + edgeSpare);
  guardedCurrent.currentTime = 0;
  const guardedWarm = await waitFor(guarded, () =>
    sourceOf(guardedSpare) === g1.url720 && guardedSpare.readyState >= 2, 3000);
  check('mobile prewarm: the spare starts once the frame is playing inside its buffer window',
    guardedWarm, sourceOf(guardedSpare));
  guarded.cleanup();

  /* A swipe inside the quiet window clears the timer; the new frame is the
     only target afterwards and the abandoned neighbour is never fetched. */
  const rushed = createPlaybackHarness({ mobile: true });
  const r0 = sceneClip('mobile-rush-0');
  const r1 = sceneClip('mobile-rush-1');
  const r2 = sceneClip('mobile-rush-2');
  const r3 = sceneClip('mobile-rush-3');
  [r0, r1, r2, r3].forEach((clip) => rushed.ok(clip.url720, 8));
  rushed.player.show(r0, r1);
  await waitFor(rushed, () => rushed.current() &&
    sourceOf(rushed.current()) === r0.url720 && !rushed.current().paused, 4000);
  await rushed.wait(180);
  rushed.player.show(r2, r3);
  await waitFor(rushed, () => rushed.current() &&
    sourceOf(rushed.current()) === r2.url720 && !rushed.current().paused, 4000);
  const rushedSpare = rushed.inactive();
  const rushedWarm = await waitFor(rushed, () =>
    sourceOf(rushedSpare) === r3.url720 && rushedSpare.readyState >= 2, 3000);
  check('mobile prewarm: a fast swipe cancels the old timer and never fetches the skipped frame',
    rushedWarm && rushed.player.stats().warm === r3.id &&
    Object.values(rushed.videos).every((video) => sourceOf(video) !== r1.url720),
    sourceOf(rushedSpare) + ' warm=' + String(rushed.player.stats().warm));
  rushed.cleanup();

  /* After a step back the phone still warms the catalogue frame ahead, never
     the frame it just left. */
  const back = createPlaybackHarness({ mobile: true });
  const b0 = sceneClip('mobile-back-0');
  const b1 = sceneClip('mobile-back-1');
  const b2 = sceneClip('mobile-back-2');
  [b0, b1, b2].forEach((clip) => back.ok(clip.url720, 8));
  back.player.show(b0, b1);
  await waitFor(back, () => back.current() &&
    sourceOf(back.current()) === b0.url720 && !back.current().paused, 4000);
  back.player.show(b1, b2, { backward: true, previous: b0 });
  await waitFor(back, () => back.current() &&
    sourceOf(back.current()) === b1.url720 && !back.current().paused, 4000);
  const backSpare = back.inactive();
  const backWarm = await waitFor(back, () =>
    sourceOf(backSpare) === b2.url720 && backSpare.readyState >= 2, 3000);
  check('mobile prewarm: a step back still warms the next catalogue frame, not the previous one',
    backWarm && back.player.stats().warm === b2.id, sourceOf(backSpare));
  back.cleanup();

  /* Two swipes inside 300 ms keep a single decoder: the second handoff has no
     crossfade and the departing slot is paused at the handoff itself. */
  const burst = createPlaybackHarness({ mobile: true });
  const t0 = sceneClip('tempo-0');
  const t1 = sceneClip('tempo-1');
  const t2 = sceneClip('tempo-2');
  [t0, t1, t2].forEach((clip) => burst.ok(clip.url720, 8));
  burst.player.show(t0, t1);
  await waitFor(burst, () => burst.current() &&
    sourceOf(burst.current()) === t0.url720 && !burst.current().paused, 4000);
  const burstFirst = burst.current();
  burst.player.show(t1, t2);
  await waitFor(burst, () => burst.current() &&
    sourceOf(burst.current()) === t1.url720 && !burst.current().paused, 4000);
  check('mobile tempo: a swipe inside 300 ms hard-cuts with no crossfade',
    burst.current() !== burstFirst &&
    burst.current().style.values['--fade-ms'] === '0ms' &&
    burstFirst.paused === true && !burstFirst.classList.contains('is-outgoing'),
    String(burst.current().style.values['--fade-ms']) + ' / paused=' + String(burstFirst.paused));
  check('mobile tempo: the burst is marked as rapid and the spare stays out of it',
    burst.player.stats().rapid === true &&
    sourceOf(burst.inactive()) !== t2.url720,
    'rapid=' + String(burst.player.stats().rapid) + ' spare=' + sourceOf(burst.inactive()));
  burst.cleanup();

  /* A deliberate swipe after the quiet window keeps the short 100 ms ramp. */
  const settledAgain = createPlaybackHarness({ mobile: true });
  const q0 = sceneClip('tempo-quiet-0');
  const q1 = sceneClip('tempo-quiet-1');
  const q2 = sceneClip('tempo-quiet-2');
  [q0, q1, q2].forEach((clip) => settledAgain.ok(clip.url720, 8));
  settledAgain.player.show(q0, q1);
  await waitFor(settledAgain, () => settledAgain.current() &&
    sourceOf(settledAgain.current()) === q0.url720 && !settledAgain.current().paused, 4000);
  await settledAgain.wait(400);
  settledAgain.player.show(q1, q2);
  await waitFor(settledAgain, () => settledAgain.current() &&
    sourceOf(settledAgain.current()) === q1.url720 && !settledAgain.current().paused, 4000);
  const quietOutgoing = settledAgain.inactive();
  check('mobile tempo: a settled swipe keeps the 100 ms crossfade',
    settledAgain.current().style.values['--fade-ms'] === '100ms' &&
    (quietOutgoing.classList.contains('is-outgoing') || quietOutgoing.paused),
    String(settledAgain.current().style.values['--fade-ms']) + ' / ' + String(quietOutgoing.paused));
  await settledAgain.wait(180);
  check('mobile tempo: the 100 ms outgoing slot is released after the ramp',
    quietOutgoing.paused === true && !quietOutgoing.classList.contains('is-outgoing'));
  settledAgain.cleanup();

  /* A deliberate forward drag may start the same next frame before the 500 ms
     idle window, but never the previous frame and never the visible slot. */
  const intent = createPlaybackHarness({ mobile: true });
  const i0 = sceneClip('mobile-intent-0');
  const i1 = sceneClip('mobile-intent-1');
  const i2 = sceneClip('mobile-intent-2');
  [i0, i1, i2].forEach((clip) => intent.ok(clip.url720, 8));
  const intentStart = Date.now();
  intent.player.show(i0, i1);
  await waitFor(intent, () => intent.current() &&
    sourceOf(intent.current()) === i0.url720 && !intent.current().paused, 4000);
  const intentCurrent = intent.current();
  const intentCurrentLoads = intentCurrent.loads;
  const intentSpare = intent.inactive();
  const spareBefore = sourceOf(intentSpare);
  const spareLoads = intentSpare.loads;
  const accepted = intent.player.intend(i1);
  const acceptedAt = Date.now() - intentStart;
  check('mobile drag intent: a forward drag starts the next light frame before the 500 ms window',
    accepted === true && acceptedAt < 500 && sourceOf(intentSpare) === i1.url720 &&
    intentSpare.loads === spareLoads + 1 && spareBefore !== i1.url720,
    String(acceptedAt) + ' ms / ' + sourceOf(intentSpare));
  check('mobile drag intent: the visible slot stays untouched and playing',
    intent.current() === intentCurrent && intentCurrent.loads === intentCurrentLoads &&
    intentCurrent.classList.contains('is-current') && !intentCurrent.paused);
  const previousRefused = intent.player.intend(i0);
  check('mobile drag intent: the previous frame is never primed',
    previousRefused === false && sourceOf(intentSpare) === i1.url720 &&
    intent.player.stats().intent === true);
  const released = intent.player.abandonIntent();
  check('mobile drag intent: returning the finger clears the intent without touching the frame',
    released === true && intent.player.stats().intent === false &&
    intent.current() === intentCurrent && sourceOf(intentSpare) === i1.url720);
  intent.cleanup();
}

/* ------------------------------------- swipe backward latency (runtime) */

async function auditBackwardSwipe() {
  /* The reported lag: a forward frame is warm because the spare holds the next
   * scene, while a frame reached backwards has its pipeline rebuilt under the
   * swipe. The engine now points the spare at the frame *before* the visible
   * one after a backward step, and starts that pipeline during the drag.
   *
   * Every path below is timed on the same fake network: a forward cut, a
   * backward step with nothing prepared, a second backward step warmed by the
   * direction of travel, and a backward step primed by the drag before the
   * finger lifts. */
  const h = createPlaybackHarness();
  const waitUntil = async (predicate, timeout) => {
    const deadline = Date.now() + (timeout || 6000);
    while (Date.now() < deadline) {
      if (predicate()) return true;
      await h.wait(5);
    }
    return Boolean(predicate());
  };
  const clips = [];
  for (let index = 0; index < 5; index += 1) {
    clips.push({ ...sceneClip('back-' + index), stage: 'shadow' });
  }
  /* A rebuilt pipeline (media-cache read + demux + first frame) is the delay
   * the owner reports; 320 ms is deliberately inside the noticeable range. */
  clips.forEach((clip) => h.ok(clip.url1080, 320));
  const srcOf = (clip) => h.player.pickUrl(clip);
  const onScreen = (clip) => {
    const video = h.current();
    return Boolean(video) && video.getAttribute('src') === srcOf(clip) &&
      video.readyState >= 2 && video.classList.contains('is-current');
  };
  const warm = (clip) => {
    const video = h.inactive();
    return Boolean(video) && video.getAttribute('src') === srcOf(clip) && video.readyState >= 2;
  };
  const measure = async (act, done) => {
    const at = Date.now();
    act();
    const presented = await waitUntil(done, 6000);
    return { ms: Date.now() - at, presented: presented && Boolean(done()) };
  };
  const swiped = (backward, previous) => ({
    fadeMs: 320,
    backward: Boolean(backward),
    previous: previous || null
  });
  const errors = [];
  h.player.onError = (clip) => errors.push(clip);

  /* Walk forward once so the spare really holds the following scene. */
  h.player.show(clips[0], clips[1], swiped(false, null));
  const opened = await waitUntil(() => onScreen(clips[0]));
  await waitUntil(() => warm(clips[1]));
  const forward = await measure(
    () => h.player.show(clips[1], clips[2], swiped(false, clips[0])),
    () => onScreen(clips[1]));
  await waitUntil(() => warm(clips[2]));
  const forwardAgain = await measure(
    () => h.player.show(clips[2], clips[3], swiped(false, clips[1])),
    () => onScreen(clips[2]));
  await waitUntil(() => warm(clips[3]));

  /* First step back: nothing can be prepared for it, the spare still holds the
   * following scene. This is the frame the owner feels. */
  const coldBack = await measure(
    () => h.player.show(clips[1], clips[2], swiped(true, clips[0])),
    () => onScreen(clips[1]));
  const coldDirection = h.player.stats().direction;
  const coldWarmId = h.player.stats().warm;
  const backPrimed = await waitUntil(() => warm(clips[0]));

  /* The viewer keeps going back. The spare was primed with the frame before
   * the visible one by the direction of travel, so this is a cut. */
  const visibleBack = h.current();
  visibleBack._buffered = 4096;
  const visibleBackLoads = visibleBack.loads;
  const resetsBefore = h.player.stats().resets;
  const warmBack = await measure(
    () => h.player.show(clips[0], clips[1], swiped(true, null)),
    () => onScreen(clips[0]));
  const resetsAfter = h.player.stats().resets;
  const visibleBufferKept = visibleBack._buffered === 4096 && visibleBack.loads === visibleBackLoads;

  /* Return forward, then the reported case again: from the second scene to the
   * first with a downward drag. The drag primes the spare before the lift. */
  await measure(
    () => h.player.show(clips[1], clips[2], swiped(false, clips[0])),
    () => onScreen(clips[1]));
  await waitUntil(() => warm(clips[2]));
  const visibleIntent = h.current();
  const visibleIntentLoads = visibleIntent.loads;
  const primed = h.inactive();
  const primedLoads = primed.loads;
  const accepted = h.player.intend(clips[0]);
  const primedSrc = primed.getAttribute('src');
  const primedLoadsNow = primed.loads;
  const untouched = h.current() === visibleIntent && visibleIntent.loads === visibleIntentLoads &&
    visibleIntent.classList.contains('is-current');
  await h.wait(120);
  const intentBack = await measure(
    () => h.player.show(clips[0], clips[1], swiped(true, null)),
    () => onScreen(clips[0]));
  await waitUntil(() => warm(clips[1]));
  const afterIntentWarm = h.player.stats().warm;

  /* A drag that never becomes a swipe must hand the spare back to the frame
   * the viewer stayed on instead of parking the hinted scene in it. */
  await measure(
    () => h.player.show(clips[1], clips[2], swiped(false, clips[0])),
    () => onScreen(clips[1]));
  await waitUntil(() => warm(clips[2]));
  const droppedVisible = h.current();
  const dropped = h.player.intend(clips[0]);
  const parkedSrc = h.inactive().getAttribute('src');
  const released = h.player.abandonIntent();
  const droppedWarmId = h.player.stats().warm;
  const restored = await waitUntil(() => warm(clips[2]));
  const droppedKept = h.current() === droppedVisible && droppedVisible.classList.contains('is-current') &&
    droppedVisible.getAttribute('src') === srcOf(clips[1]);

  const idle = h.player.stats();
  const liveVideos = Object.values(h.videos).filter((video) => video.getAttribute('src'));
  const saved = coldBack.ms - intentBack.ms;
  const report = {
    forwardMs: forward.ms,
    forwardAgainMs: forwardAgain.ms,
    coldBackMs: coldBack.ms,
    warmBackMs: warmBack.ms,
    intentBackMs: intentBack.ms,
    gestureLeadMs: 120,
    savedByDragMs: saved,
    resets: resetsAfter - resetsBefore,
    direction: coldDirection,
    warm: coldWarmId,
    afterIntentWarm,
    droppedWarmId,
    opened,
    backPrimed,
    presented: forward.presented && forwardAgain.presented && coldBack.presented &&
      warmBack.presented && intentBack.presented
  };
  if (BACKWARD_REPORT) console.log('Swipe Backward Latency: ' + JSON.stringify(report));

  check('swipe back latency: the opening frame and the forward cuts are ready',
    opened && forward.presented && forwardAgain.presented &&
    forward.ms <= 150 && forwardAgain.ms <= 150,
    JSON.stringify({ forwardMs: forward.ms, forwardAgainMs: forwardAgain.ms, errors: errors.length }));
  check('swipe back latency: a first step back really has no prepared pipeline',
    coldBack.presented && coldBack.ms >= 250,
    String(coldBack.ms) + ' ms');
  check('swipe back latency: the direction of travel primes the frame before the visible one',
    coldDirection === 'back' && coldWarmId === clips[0].id && backPrimed,
    JSON.stringify({ direction: coldDirection, warm: coldWarmId, primed: backPrimed }));
  check('swipe back latency: a second step back is a cut, not a reload',
    warmBack.presented && warmBack.ms <= forward.ms + 80,
    String(warmBack.ms) + ' ms vs forward ' + String(forward.ms) + ' ms');
  check('swipe back latency: the visible slot is never rebuilt by a backward step',
    visibleBufferKept && idle.pending === false,
    JSON.stringify({ buffered: visibleBack._buffered, loads: visibleBack.loads - visibleBackLoads }));
  check('swipe back latency: a settled backward step resets the transition exactly once',
    resetsAfter - resetsBefore === 1, String(resetsAfter - resetsBefore));
  check('swipe back latency: a drag primes the backward frame before the finger lifts',
    accepted === true && primedSrc === srcOf(clips[0]) && primedLoadsNow === primedLoads + 1 && untouched,
    JSON.stringify({ accepted, primedSrc, loads: primedLoadsNow - primedLoads, untouched }));
  check('swipe back latency: the primed frame is presented inside the drag budget',
    intentBack.presented && saved >= 80 && intentBack.ms <= coldBack.ms - 80,
    JSON.stringify({ coldBackMs: coldBack.ms, intentBackMs: intentBack.ms, saved }));
  check('swipe back latency: an abandoned drag hands the spare back',
    dropped === true && parkedSrc === srcOf(clips[0]) && released === true &&
    droppedWarmId === clips[2].id && restored && droppedKept,
    JSON.stringify({ dropped, parkedSrc, droppedWarmId, restored, droppedKept }));
  check('swipe back latency: two slots survive every backward step',
    liveVideos.length === 2 && h.player.enforceSlots() === 0 &&
    h.player.snapshot().current !== null && h.player.snapshot().next !== null,
    String(liveVideos.length));
  check('swipe back latency: the backward path leaves no timer, waiter or pending frame',
    idle.timers === 0 && idle.waiters === 0 && idle.pending === false && idle.deferred === false,
    JSON.stringify(idle));
  h.cleanup();
}

/* ------------------------------------- stalled playback (runtime) */

async function auditFastNavigationAndSilentFreeze() {
  const assert = require('node:assert/strict');
  for (const route of ['journey', 'stars', 'fate']) {
    const h = createAppHarness({ search: '?app=1&route=' + route });
    try {
      const state = h.state();
      assert.equal(state.route, route);
      h.player.onReady(state.session.clips[0]);
      fireTap(h, 195, 420);
      assert.equal(h.element('stageHint').hidden, false, route + ': tap preserves hint');
      for (let i = 0; i < 3; i++) {
        fireSwipe(h, 590, 320);
        assert.equal(state.index, i + 1, route + ': separate swipe');
        assert.equal(h.element('stageHint').hidden, true);
        await h.wait(140);
      }
      const stage = h.element('stage');
      stage.fire('wheel', { deltaY: -100 });
      stage.fire('wheel', { deltaY: -8 });
      assert.equal(state.index, 2, route + ': ignore inertia');
      await h.wait(160);
      stage.fire('wheel', { deltaY: -100 });
      assert.equal(state.index, 1, route + ': accept new wheel gesture');
    } finally { h.cleanup(); }
  }

  const frozen = createPlaybackHarness();
  const paused = createPlaybackHarness();
  const moving = createPlaybackHarness();
  const clip = sceneClip('silent-freeze');
  const players = [frozen, paused, moving];
  try {
    for (const h of players) h.player.show(clip);
    await frozen.wait(150);
    for (const h of players) h.current().currentTime = 2.2;
    paused.player.pause();
    for (let i = 0; i < 9; i++) {
      moving.current().currentTime += 0.3;
      await frozen.wait(500);
    }
    assert.equal(frozen.player.level(), '720', 'recover without waiting or stalled');
    assert.equal(frozen.current().currentTime, 2.2, 'restore the same timestamp');
    assert.equal(paused.player.level(), '1080', 'respect manual pause');
    assert.equal(paused.current().paused, true);
    assert.equal(moving.player.level(), '1080', 'keep progressing stream');
  } finally {
    for (const h of players) { h.player.reset(); h.cleanup(); }
  }
}

async function auditStallRecovery() {
  /* 3. A 1080p frame that starts and then freezes must switch to the 720p
   * version of the same clip through the spare slot, keeping the last frame. */
  const stalled = createPlaybackHarness();
  const stallErrors = [];
  stalled.player.onError = (clip) => stallErrors.push(clip);
  const first = sceneClip('stall-01');
  const second = sceneClip('stall-02');
  stalled.ok(first.url1080, 8);
  stalled.ok(first.url720, 30);
  stalled.player.show(first);
  await stalled.wait(100);
  const frozen = stalled.current();
  check('player stall: the 1080p frame is playing',
    Boolean(frozen) && frozen.getAttribute('src') === first.url1080 &&
    stalled.player.level() === '1080' && frozen.classList.contains('is-current'));
  frozen.currentTime = 3.2;
  frozen.fire('waiting');
  await stalled.wait(500);
  check('player stall: the frozen frame stays visible during the two seconds',
    stalled.current() === frozen && frozen.classList.contains('is-current') &&
    stalled.player.level() === '1080');
  await stalled.wait(4500);
  const rescued = stalled.current();
  check('player stall: a frozen 1080p switches to 720p of the same clip',
    stalled.player.level() === '720' && Boolean(rescued) && rescued !== frozen &&
    rescued.getAttribute('src') === first.url720 && rescued.classList.contains('is-current'),
    (rescued ? rescued.getAttribute('src') : 'none') + ' / ' + stalled.player.level());
  check('player stall: the 720p version resumes from the same moment',
    Boolean(rescued) && rescued.currentTime >= 3.1 && rescued.currentTime <= 3.3,
    rescued ? String(rescued.currentTime) : 'none');
  check('player stall: the old frame fades out and no error is raised',
    !frozen.classList.contains('is-current') && stallErrors.length === 0);
  const loads = rescued.loads;
  rescued.fire('waiting');
  await stalled.wait(2300);
  const retried = stalled.current();
  check('player stall: a hung 720p retries the same source in the spare slot',
    retried !== rescued && Boolean(retried) &&
    retried.getAttribute('src') === first.url720 && stalled.player.level() === '720' &&
    rescued.loads === loads && stallErrors.length === 0,
    (retried ? retried.getAttribute('src') : 'none') + ' / ' + String(stallErrors.length));
  retried.fire('waiting');
  await stalled.wait(2300);
  const retriedAgain = stalled.current();
  check('player stall: the 720p retry is bounded to a second attempt',
    retriedAgain !== retried && retriedAgain.getAttribute('src') === first.url720 &&
    stalled.player.level() === '720' && stallErrors.length === 0,
    String(stallErrors.length));
  retriedAgain.fire('waiting');
  await stalled.wait(2300);
  check('player stall: after the two retries the app receives a real error',
    stallErrors.length === 1 && stallErrors[0] === first,
    String(stallErrors.length));
  stalled.cleanup();

  /* 3a. A pause cancels the deferred fallback. */
  const halted = createPlaybackHarness();
  halted.ok(first.url1080, 8);
  halted.player.show(first);
  await halted.wait(100);
  halted.current().fire('waiting');
  halted.player.pause();
  await halted.wait(2300);
  check('player stall: a pause cancels the pending fallback',
    halted.player.level() === '1080' &&
    halted.current().getAttribute('src') === first.url1080);
  halted.cleanup();

  /* 3b. A fallback already in flight must never override a fast swipe. */
  const guard = createPlaybackHarness();
  guard.ok(first.url1080, 8);
  guard.ok(first.url720, 300);
  guard.ok(second.url1080, 10);
  guard.player.show(first);
  await guard.wait(100);
  guard.current().fire('waiting');
  await guard.wait(5000);
  const swipeTarget = guard.player.pickUrl(second);
  guard.player.show(second);
  await guard.wait(500);
  check('player stall: an in-flight fallback never overrides the fast swipe',
    Boolean(guard.current()) && guard.current().getAttribute('src') === swipeTarget,
    guard.current() ? guard.current().getAttribute('src') : 'none');
  await guard.wait(900);
  check('player stall: the superseded 720p never takes the screen',
    Boolean(guard.current()) && guard.current().getAttribute('src') === swipeTarget);
  guard.cleanup();
}

/* ------------------------------- stalled fallback meets pause or swipe */

async function auditStallPause() {
  /* A 720p rescue that finishes while the viewer is paused must not play.
   * The ready file waits in the spare slot and takes over on resume. */
  const h = createPlaybackHarness();
  const errors = [];
  h.player.onError = (clip) => errors.push(clip);
  const first = sceneClip('pause-01');
  h.ok(first.url1080, 8);
  h.ok(first.url720, 300);
  h.player.show(first);
  await h.wait(100);
  const playing = h.current();
  playing.currentTime = 3.2;
  playing.fire('waiting');
  await h.wait(4650);
  h.player.pause();
  await h.wait(600);
  check('player stall pause: the last visible frame stays on screen while the 720p finishes',
    h.current() === playing && playing.classList.contains('is-current') &&
    h.player.level() === '1080');
  check('player stall pause: a ready 720p does not start playback during the pause',
    playing.paused === true && h.inactive().paused === true &&
    h.inactive().getAttribute('src') === first.url720 && errors.length === 0);
  h.player.resume();
  await h.wait(40);
  const resumed = h.current();
  check('player stall pause: resuming shows the loaded 720p',
    Boolean(resumed) && resumed !== playing && resumed.classList.contains('is-current') &&
    resumed.getAttribute('src') === first.url720 && h.player.level() === '720');
  check('player stall pause: resuming continues from the same position',
    Boolean(resumed) && resumed.currentTime >= 3.1 && resumed.currentTime <= 3.3 &&
    resumed.paused === false,
    resumed ? String(resumed.currentTime) : 'none');
  check('player stall pause: the old frame fades out without an error',
    !playing.classList.contains('is-current') && errors.length === 0);
  h.cleanup();

  /* A swipe during the 720p load wins; the old file becoming ready later
   * must not change the scene selected last. */
  const swipe = createPlaybackHarness();
  swipe.ok(first.url1080, 8);
  swipe.ok(first.url720, 300);
  const second = sceneClip('pause-02');
  swipe.ok(second.url1080, 10);
  swipe.player.show(first);
  await swipe.wait(100);
  swipe.current().fire('waiting');
  await swipe.wait(5000);
  const target = swipe.player.pickUrl(second);
  swipe.player.show(second);
  await swipe.wait(500);
  const chosen = swipe.current();
  check('player stall swipe: the fast swipe wins while the old 720p is loading',
    Boolean(chosen) && chosen.getAttribute('src') === target,
    chosen ? chosen.getAttribute('src') : 'none');
  await swipe.wait(1200);
  check('player stall swipe: late 720p readiness never replaces the swiped scene',
    swipe.current() === chosen && chosen.getAttribute('src') === target,
    swipe.current() ? swipe.current().getAttribute('src') : 'none');
  swipe.cleanup();
}

/* ---------------------------------------- threshold fog gate (runtime) */

class AppElement {
  constructor(tag, id) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.id = id || '';
    this.classList = new FakeClassList();
    this.style = { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' };
    this.listeners = {};
    this.attrs = {};
    this.dataset = {};
    this.children = [];
    this.hidden = false;
    this.textContent = '';
    this.width = 640;
    this.height = 704;
    this.offsetWidth = 0;
    this._html = '';
  }
  get innerHTML() {
    return this._html;
  }
  set innerHTML(value) {
    this._html = String(value || '');
    if (this._html === '') this.children = [];
  }
  addEventListener(type, handler) {
    if (!handler) return;
    (this.listeners[type] = this.listeners[type] || []).push(handler);
  }
  removeEventListener(type, handler) {
    if (!this.listeners[type]) return;
    this.listeners[type] = this.listeners[type].filter((item) => item !== handler);
  }
  fire(type, extra) {
    const event = Object.assign(
      { type, target: this, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} },
      extra || {}
    );
    (this.listeners[type] || []).slice().forEach((handler) => handler(event));
    return event;
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  getAttribute(name) {
    return this.attrs[name] === undefined ? null : this.attrs[name];
  }
  removeAttribute(name) {
    delete this.attrs[name];
  }
  set className(value) {
    this.classList = new FakeClassList();
    String(value || '').split(/\s+/).forEach((name) => name && this.classList.add(name));
  }
  get className() {
    return Array.from(this.classList.set).join(' ');
  }
  focus() {
    this.focused = true;
  }
  querySelectorAll() {
    return [];
  }
  closest() {
    return null;
  }
  getBoundingClientRect() {
    return { width: 390, height: 844, left: 0, top: 0, right: 390, bottom: 844 };
  }
  getContext() {
    return {
      fillRect() {}, clearRect() {}, beginPath() {}, closePath() {}, fill() {}, stroke() {},
      moveTo() {}, lineTo() {}, fillText() {}, setTransform() {}, translate() {}, scale() {},
      rotate() {}, rect() {}, clip() {}, quadraticCurveTo() {}, bezierCurveTo() {}, arcTo() {},
      ellipse() {}, arc() {}, drawImage() {}, save() {}, restore() {},
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      measureText: (text) => ({ width: String(text).length * 7 })
    };
  }
  toDataURL() {
    return 'data:image/png;base64,AAAA';
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  remove() {}
}

function createAppHarness(options) {
  const opts = options || {};
  const html = read('index.html');
  const timers = new Set();
  const elements = new Map();
  const windowListeners = {};
  const showCalls = [];
  const warmCalls = [];
  const audioCalls = [];
  const audioArchetypes = [];
  const audioWarmCalls = [];
  const routeCalls = [];
  const muteCalls = [];
  const nextFateCalls = [];
  const thresholdCalls = [];
  const stopCalls = [];
  const pauseCalls = [];
  const resumeCalls = [];
  const depthCalls = [];
  const mistState = { startCalls: 0, active: false, lastOptions: null, dissolveCalls: 0, dissolveMs: 0 };

  function later(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, Math.max(0, Number(ms) || 0));
    timers.add(id);
    return id;
  }
  function cancel(id) {
    timers.delete(id);
    clearTimeout(id);
    clearInterval(id);
  }

  Array.from(html.matchAll(/\sid="([^"]+)"/g), (match) => match[1]).forEach((id) => {
    elements.set(id, new AppElement('div', id));
  });

  function element(id) {
    if (!elements.has(id)) elements.set(id, new AppElement('div', id));
    return elements.get(id);
  }

  const documentElement = new AppElement('html', '');
  documentElement.lang = 'en';
  const body = new AppElement('body', '');
  const head = new AppElement('head', '');
  const documentListeners = {};
  const fullscreenState = { requests: 0, exits: 0 };

  function dispatchDocument(type) {
    (documentListeners[type] || []).slice().forEach((handler) => handler({ type }));
  }

  const document = {
    readyState: 'complete',
    hidden: false,
    documentElement,
    body,
    head,
    fullscreenElement: null,
    getElementById(id) {
      return elements.has(id) ? elements.get(id) : null;
    },
    createElement(tag) {
      return new AppElement(tag, '');
    },
    addEventListener(type, handler) {
      if (!handler) return;
      (documentListeners[type] = documentListeners[type] || []).push(handler);
    },
    removeEventListener(type, handler) {
      if (!documentListeners[type]) return;
      documentListeners[type] = documentListeners[type].filter((item) => item !== handler);
    },
    exitFullscreen() {
      fullscreenState.exits += 1;
      document.fullscreenElement = null;
      dispatchDocument('fullscreenchange');
      return Promise.resolve();
    }
  };

  if (opts.fullscreen) {
    documentElement.requestFullscreen = function () {
      fullscreenState.requests += 1;
      document.fullscreenElement = documentElement;
      dispatchDocument('fullscreenchange');
      return Promise.resolve();
    };
  }

  const storage = new Map(Object.entries(opts.storage || {}));
  const localStorage = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key)
  };

  const navigator = {
    userAgent: opts.userAgent || 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120',
    platform: opts.platform || 'Linux x86_64',
    maxTouchPoints: opts.maxTouchPoints === undefined ? 0 : Number(opts.maxTouchPoints),
    vibrate() {
      return true;
    }
  };
  if (opts.connection) navigator.connection = opts.connection;
  if (opts.dnt) navigator.doNotTrack = opts.dnt;
  if (opts.share) navigator.share = opts.share;
  if (opts.clipboard) navigator.clipboard = opts.clipboard;

  const harnessSearch = opts.search || '';
  const location = {
    search: harnessSearch,
    href: 'https://yoursanctuary.example/' + harnessSearch,
    origin: 'https://yoursanctuary.example',
    pathname: '/',
    hostname: opts.hostname || 'yoursanctuary.example',
    protocol: 'https:',
    reloads: 0,
    reload() {
      this.reloads += 1;
    }
  };

  const historyCalls = { pushes: 0, backs: 0, replaces: [] };
  function dispatchWindow(type) {
    (windowListeners[type] || []).slice().forEach((handler) => handler({ type }));
  }
  const history = {
    pushState() {
      historyCalls.pushes += 1;
    },
    replaceState(state, title, url) {
      historyCalls.replaces.push(url);
      if (typeof url === 'string' && url.charAt(0) === '?') location.search = url;
    },
    back() {
      historyCalls.backs += 1;
      if (opts.asyncHistory) later(() => dispatchWindow('popstate'), 20);
      else dispatchWindow('popstate');
    }
  };

  const activeVideo = {
    readyState: 3,
    loop: false,
    currentTime: 0,
    paused: true,
    playCalls: 0,
    pauseCalls: 0,
    buffered: { length: 0 },
    play() {
      this.playCalls += 1;
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.pauseCalls += 1;
      this.paused = true;
    }
  };

  const player = {
    ready: true,
    onLoop: null,
    onStart: null,
    onReady: null,
    onError: null,
    onEnd: null,
    init() {},
    warm(clip) {
      warmCalls.push(clip);
    },
    show(clip, following, playerOptions) {
      showCalls.push({ clip, following, options: playerOptions });
    },
    setRate() {},
    pause() {},
    reset() {},
    resume() {
      resumeCalls.push(Date.now());
    },
    freezeForFinale() {
      return true;
    },
    active() {
      return activeVideo;
    },
    duration() {
      return 7;
    },
    level() {
      return '1080';
    },
    snapshot() {
      return {};
    },
  };

  const audio = {
    unlock() {
      return true;
    },
    play(scene, archetype) {
      audioCalls.push(scene);
      audioArchetypes.push(archetype);
    },
    warm(scene) {
      audioWarmCalls.push(scene);
      return true;
    },
    setRoute(route) {
      routeCalls.push(route);
      return true;
    },
    route() {
      return routeCalls.length ? routeCalls[routeCalls.length - 1] : 'journey';
    },
    setPaused(value) {
      pauseCalls.push(Boolean(value));
    },
    setMuted(value) {
      muteCalls.push(Boolean(value));
    },
    nextFateTrack() {
      nextFateCalls.push(true);
      return true;
    },
    threshold() {
      thresholdCalls.push(true);
      return true;
    },
    setHold() {},
    setDepth(value) {
      depthCalls.push(Number(value));
    },
    stop(seconds) {
      stopCalls.push(seconds);
    },
    current() {
      return '';
    }
  };

  const mist = {
    init() {},
    start(config) {
      mistState.startCalls += 1;
      mistState.active = true;
      mistState.lastOptions = config || null;
      if (config && typeof config.onStart === 'function') config.onStart();
      if (opts.mistBroken) {
        mistState.active = false;
        return false;
      }
      return true;
    },
    stop() {
      mistState.active = false;
    },
    dissolve(ms) {
      mistState.dissolveCalls += 1;
      mistState.dissolveMs = Number(ms) || 0;
    },
    isActive() {
      return mistState.active;
    }
  };

  const sandbox = {
    console, Date, Math, JSON, Promise, Map, Set, Array, Object, String, Number, Boolean,
    RegExp, Error, URL, URLSearchParams, performance: { now: () => Date.now() },
    document, navigator, location, history, localStorage,
    setTimeout: later, clearTimeout: cancel, setInterval: later, clearInterval: cancel,
    requestAnimationFrame: (fn) => later(fn, 16), cancelAnimationFrame: cancel,
    scrollTo() {},
    matchMedia: (query) => ({
      matches: Boolean(opts.standalone) && /standalone|fullscreen/.test(String(query)),
      addEventListener() {}
    }),
    open() {},
    SanctuaryAudio: audio,
    SanctuaryPlayer: player,
    SanctuaryMist: mist,
    VIDEOS_UNIFIED: UNIFIED,
    VIDEOS_PROD_02: PROD02,
    VIDEOS_STARS: STARS
  };
  sandbox.top = opts.embedded ? { parent: true } : sandbox;
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.addEventListener = (type, handler) => {
    (windowListeners[type] = windowListeners[type] || []).push(handler);
  };
  sandbox.removeEventListener = (type, handler) => {
    if (!windowListeners[type]) return;
    windowListeners[type] = windowListeners[type].filter((item) => item !== handler);
  };

  const source = read('app.js').replace(
    /\}\)\(\);\s*$/,
    'window.__app = { state: state, showFrame: showFrame, ' +
    'handleFrameError: handleFrameError, handleFrameReady: handleFrameReady, ' +
    'setPaused: setPaused, resumeRuntime: resumeRuntime, endSession: endSession, ' +
    'toggleMute: toggleMute, nextFrame: nextFrame, previousFrame: previousFrame, ' +
    'captionForClip: captionForClip, updateCaption: updateCaption, ' +
    'getBestVideoUrl: getBestVideoUrl, ' +
    'enter: enter, startSession: startSession, unlockDoor: unlockDoor, ' +
    'selectStory: selectStory, closeStoryChoice: closeStoryChoice, ' +
    'applyLanguage: applyLanguage, ' +
    'abortSession: abortSession, retryScene: retryScene, ' +
    'skipScene: skipScene, showSceneError: showSceneError, exitSession: abortSession, ' +
    'suspendRuntime: suspendRuntime };\n})();'
  );
  vm.createContext(sandbox);
  if (opts.search && opts.search.includes('freedomLab=1')) vm.runInContext(read('freedom-experiment.js'), sandbox, { filename: 'freedom-experiment.js' });
  vm.runInContext(source, sandbox, { filename: 'app.js' });

  return {
    sandbox,
    element,
    document,
    storage,
    player,
    activeVideo,
    audio,
    mist,
    focused: () => Array.from(elements.values()).filter((item) => item.focused),
    showCalls,
    warmCalls,
    audioCalls,
    audioArchetypes,
    audioWarmCalls,
    routeCalls,
    muteCalls,
    nextFateCalls,
    thresholdCalls,
    stopCalls,
    pauseCalls,
    resumeCalls,
    depthCalls,
    mistState,
    history: historyCalls,
    reloads: () => location.reloads,
    back() {
      dispatchWindow('popstate');
    },
    fireWindow(type, extra) {
      const event = extra || {};
      event.type = type;
      if (!event.preventDefault) event.preventDefault = function () { event.defaultPrevented = true; };
      if (!event.stopPropagation) event.stopPropagation = function () {};
      (windowListeners[type] || []).slice().forEach((handler) => handler(event));
      return event;
    },
    key(key, target) {
      (documentListeners.keydown || []).slice().forEach((handler) => handler({
        key: key,
        target: target || { tagName: 'BODY' },
        preventDefault() {}
      }));
    },
    state: () => sandbox.__app.state,
    app: () => sandbox.__app,
    fullscreen: () => fullscreenState,
    lastShow: () => showCalls[showCalls.length - 1],
    wait(ms) {
      return new Promise((resolve) => later(resolve, ms));
    },
    mediaEvent(type, target) {
      (documentListeners[type] || []).forEach(fn => fn({ type, target }));
    },
    setHidden(value) {
      document.hidden = Boolean(value);
      dispatchDocument('visibilitychange');
    },
    async enter() {
      const state = sandbox.__app.state;
      if (state.inside && state.route !== 'journey') sandbox.__app.abortSession('test-journey');
      if (!state.inside) element('journeyBtn').fire('click');
      if (!opts.manualEntryReady && state.inside && state.session) player.onReady(state.session.clips[0]);
      await new Promise((resolve) => later(resolve, 30));
    },
    cleanup() {
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    }
  };
}

function canvasHarness(options) {
  const opts = options || {};
  let rafCalls = 0;
  let clock = 0;
  const frames = [];
  const draws = [];

  function makeContext() {
    return {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      lineWidth: 1,
      lineCap: 'butt',
      strokeStyle: '',
      fillStyle: '',
      setTransform() {},
      clearRect() {},
      fillRect() {},
      drawImage(...args) {
        if (opts.record) draws.push(args);
      },
      beginPath() {},
      ellipse() {},
      fill() {},
      stroke() {},
      moveTo() {},
      lineTo() {},
      save() {},
      restore() {},
      translate() {},
      scale() {},
      createRadialGradient() {
        return { addColorStop() {} };
      }
    };
  }

  function makeCanvas() {
    const context = makeContext();
    return {
      width: 0,
      height: 0,
      hidden: false,
      style: { setProperty() {}, removeProperty() {} },
      classList: {
        add() {},
        remove() {},
        contains() { return false; }
      },
      getContext(kind) {
        return opts.noContext || kind !== '2d' ? null : context;
      },
      getBoundingClientRect() {
        return { width: 390, height: 844, left: 0, top: 0, right: 390, bottom: 844 };
      },
      addEventListener() {},
      removeEventListener() {}
    };
  }

  const elements = {
    mistCanvas: makeCanvas(),
    stage: makeCanvas()
  };

  const document = {
    hidden: false,
    getElementById(id) {
      return elements[id] || null;
    },
    createElement() {
      return makeCanvas();
    },
    addEventListener() {},
    removeEventListener() {}
  };

  const sandbox = {
    console, document,
    performance: { now: () => clock },
    matchMedia: () => ({ matches: Boolean(opts.reduceMotion), addEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame(fn) {
      rafCalls += 1;
      frames.push(fn);
      return frames.length;
    },
    cancelAnimationFrame() {},
    setTimeout,
    clearTimeout,
    setInterval() { return 0; },
    clearInterval() {}
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  return {
    sandbox,
    rafCalls: () => rafCalls,
    clock: () => clock,
    draws: () => draws,
    step(ms) {
      clock += Math.max(0, Number(ms) || 16);
      const queue = frames.splice(0, frames.length);
      queue.forEach((fn) => fn(clock));
    },
    run(file) {
      vm.runInContext(read(file), sandbox, { filename: file });
      return sandbox;
    }
  };
}

function fireTap(h, x, y) {
  const stage = h.element('stage');
  stage.fire('touchstart', { touches: [{ clientX: x, clientY: y }] });
  stage.fire('touchend', { touches: [], changedTouches: [{ clientX: x, clientY: y }] });
}

function fireSwipe(h, fromY, toY) {
  const stage = h.element('stage');
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: fromY }] });
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: (fromY + toY) / 2 }] });
  stage.fire('touchend', { touches: [], changedTouches: [{ clientX: 195, clientY: toY }] });
}

async function auditThresholdFog() {
  const h = createAppHarness();
  await h.enter();
  h.app().showFrame(4);
  h.player.onReady(h.state().session.clips[4]);
  await h.wait(20);
  check('threshold: scene 5 stays navigable', !h.state().storyActive);
  h.app().nextFrame();
  check('threshold: swipe advances to scene 6', h.state().index === 5);
  h.app().previousFrame();
  check('threshold: reverse swipe returns to scene 5', h.state().index === 4);
  h.cleanup();
}

async function auditSlowSwipe() {
  const h = createAppHarness({
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'
  });
  await h.enter();
  const stage = h.element('stage');
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 7 }] });
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 480, identifier: 7 }] });
  await h.wait(1300);
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 480, identifier: 7 }] });
  await h.wait(20);
  check('gesture: a slow vertical drag advances when the finger finally lifts',
    h.state().index === 1, String(h.state().index));
  h.cleanup();
}

async function auditDragFollow() {
  const PHONE = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
  const h = createAppHarness({ userAgent: PHONE });
  await h.enter();
  const state = h.state();
  const clips = state.session.clips;
  const stage = h.element('stage');
  const currentVideo = h.element('playerCurrent');
  const nextVideo = h.element('playerNext');
  currentVideo.classList.add('is-current');
  currentVideo.setAttribute('src', clips[0].url720);
  currentVideo.readyState = 4;
  currentVideo.paused = false;
  nextVideo.setAttribute('src', clips[1].url720);
  nextVideo.readyState = 4;
  nextVideo.paused = true;
  const intents = [];
  let abandoned = 0;
  h.player.intend = (clip) => { intents.push(clip); return true; };
  h.player.abandonIntent = () => { abandoned += 1; return true; };
  const clean = () => (currentVideo.style.transform || '') === '' &&
    (nextVideo.style.transform || '') === '' &&
    !nextVideo.classList.contains('is-swipe-preview') &&
    !stage.classList.contains('is-dragging');

  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 21 }] });
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 620, identifier: 21 }] });
  await h.wait(25);
  check('layout: a vertical drag never translates or stacks the video slots', clean());
  check('gesture: a 20 px vertical drag still starts the next-frame intent',
    intents.length === 1 && intents[0] === clips[1] && state.pointer.intent === 1,
    String(intents.length));

  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 637, identifier: 21 }] });
  await h.wait(5);
  check('gesture: returning the finger cancels the intent and leaves the slots full-bleed',
    state.pointer.intent === 0 && abandoned === 1 && clean());
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 637, identifier: 21 }] });
  await h.wait(20);
  check('gesture: releasing below the swipe threshold keeps the current frame',
    state.index === 0 && clean(), String(state.index));

  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 22 }] });
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 480, identifier: 22 }] });
  await h.wait(25);
  check('layout: a full-height drag keeps both slots full-bleed before release',
    clean() && state.index === 0, String(state.index));
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 480, identifier: 22 }] });
  await h.wait(25);
  check('gesture: releasing above the threshold commits exactly the next scene',
    state.index === 1 && h.lastShow().clip === clips[1], String(state.index));
  check('layout: the commit leaves no transform or stacked preview behind', clean());
  check('gesture: a transition starts a short swipe lock',
    state.swipeLockUntil > 0, String(state.swipeLockUntil));

  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 23 }] });
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 480, identifier: 23 }] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 480, identifier: 23 }] });
  await h.wait(20);
  check('gesture: a swipe during the transition animation is ignored',
    state.index === 1 && clean(), String(state.index));

  await h.wait(340);
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 24 }] });
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 480, identifier: 24 }] });
  await h.wait(20);
  check('layout: the next deliberate drag still leaves the slots full-bleed', clean());
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 480, identifier: 24 }] });
  await h.wait(20);
  check('gesture: a new swipe after the lock advances by exactly one scene',
    state.index === 2 && clean(), String(state.index));
  h.cleanup();

  const cold = createAppHarness({ userAgent: PHONE });
  await cold.enter();
  const coldStage = cold.element('stage');
  const coldCurrent = cold.element('playerCurrent');
  const coldNext = cold.element('playerNext');
  coldCurrent.classList.add('is-current');
  coldCurrent.setAttribute('src', cold.state().session.clips[0].url720);
  coldCurrent.readyState = 4;
  coldCurrent.paused = false;
  coldNext.setAttribute('src', cold.state().session.clips[1].url720);
  coldNext.readyState = 1;
  cold.player.intend = () => true;
  coldStage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 25 }] });
  coldStage.fire('touchmove', { touches: [{ clientX: 195, clientY: 480, identifier: 25 }] });
  await cold.wait(25);
  check('layout: a drag towards a not-yet-ready frame never shows a split preview',
    (coldCurrent.style.transform || '') === '' &&
    (coldNext.style.transform || '') === '' &&
    !coldStage.classList.contains('is-dragging') &&
    !coldNext.classList.contains('is-swipe-preview'));
  coldStage.fire('touchcancel', { touches: [] });
  await cold.wait(5);
  check('gesture: touchcancel leaves the current slot full-bleed and the scene unchanged',
    cold.state().index === 0 &&
    !coldStage.classList.contains('is-dragging') &&
    (coldCurrent.style.transform || '') === '' &&
    !coldNext.classList.contains('is-swipe-preview'));
  cold.cleanup();
}
async function auditControlSwipe() {
  const PHONE = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
  const controls = [
    ['audio', 'stageAudioBtn'],
    ['share', 'stageShareBtn'],
    ['hold', 'stageHoldHint']
  ];
  for (const [name, id] of controls) {
    const h = createAppHarness({ userAgent: PHONE });
    await h.enter();
    const stage = h.element('stage');
    const control = h.element(id);
    control.closest = (selector) => /button/.test(selector) ? control : null;
    const before = h.state().index;
    stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 31 }], target: control });
    stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 480, identifier: 31 }], target: control });
    stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 480, identifier: 31 }], target: control });
    await h.wait(20);
    check('gesture: a vertical drag starting on the ' + name + ' control changes the frame',
      h.state().index === before + 1 && h.lastShow().clip === h.state().session.clips[before + 1] &&
      h.state().swallowControlClick > 0,
      String(h.state().index));
    h.cleanup();
  }

  let shared = 0;
  const tap = createAppHarness({ userAgent: PHONE, share: () => { shared += 1; return Promise.resolve(); } });
  await tap.enter();
  const stage = tap.element('stage');
  const share = tap.element('stageShareBtn');
  share.closest = (selector) => /button/.test(selector) ? share : null;
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 32 }], target: share });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 640, identifier: 32 }], target: share });
  await tap.wait(20);
  check('gesture: tapping a stage control does not toggle the stage menu',
    !stage.classList.contains('is-controls-visible') && tap.state().index === 0);
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 33 }], target: share });
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 480, identifier: 33 }], target: share });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 480, identifier: 33 }], target: share });
  await tap.wait(20);
  share.fire('click');
  await tap.wait(10);
  check('gesture: the click generated after a control swipe is swallowed', shared === 0, String(shared));
  share.fire('click');
  await tap.wait(10);
  check('gesture: a control still works after the swipe click guard', shared === 1, String(shared));
  tap.cleanup();
}

/* ------------------------------------------------------- entrance (runtime) */

const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function auditEntrance() {
  const h = createAppHarness({ fresh: true });
  const state = h.state();
  check('direct entry: an ordinary visit opens the first video without the entrance',
    state.inside === true && state.route === 'fate' && state.session &&
    state.session.clips.length === 60 && h.element('entry').hidden === true &&
    h.state().entryPending === false && h.document.getElementById('onboarding') === null);
  check('direct entry: the first frame is requested at once and the stage is not inert',
    h.showCalls.length === 1 && h.lastShow().clip === state.session.clips[0] &&
    h.element('stage').inert === false);
  check('direct entry: no onboarding flag, install UI or install state is present',
    !h.storage.has('sanctuary_onboarding_seen_v2') &&
    h.document.getElementById('installBanner') === null &&
    h.document.getElementById('installSheetLayer') === null &&
    !('installIntent' in state) && !('installPrompt' in state));
  h.player.onStart(state.session.clips[0]);
  check('direct entry: a start signal alone does not start music',
    h.audioCalls.length === 0 && state.frameReady === false);
  h.player.onReady(state.session.clips[0]);
  check('direct entry: the presented first frame starts the score once',
    h.audioCalls.length === 1 && h.audioCalls[0] === 1 && state.frameReady === true);
  check('hint: the first frame shows the light swipe and tap hint',
    h.element('stageHint').hidden === false);
  check('hint: the first-frame hint is recorded as seen',
    h.storage.get('sanctuary.hint.seen') === '1');
  check('menu: the controls start with no idle collapse timer', state.controlsTimer === 0);
  h.key('Tab');
  check('menu: keyboard focus keeps the menu visible without a collapse timer',
    h.element('stage').classList.contains('is-controls-visible') && state.controlsTimer === 0);
  h.element('stageHoldHint').fire('click');
  check('menu: pausing keeps the whole menu and schedules no dismissal',
    state.paused === true && h.element('stage').classList.contains('is-controls-visible') &&
    state.controlsTimer === 0);
  h.element('stageHoldHint').fire('click');
  check('menu: resuming leaves the idle timer off',
    state.paused === false && state.controlsTimer === 0);
  fireTap(h, 195, 420);
  check('gesture: a tap lands on the stage without closing the menu',
    state.inside === true && state.index === 0);
  fireSwipe(h, 700, 480);
  check('gesture: a swipe advances immediately to the next scene',
    state.index === 1 && h.lastShow().clip === state.session.clips[1]);
  h.player.onReady(state.session.clips[1]);
  check('hint: later videos never show the first-entry hint',
    h.element('stageHint').hidden === true && state.index === 1);
  await h.wait(3700);
  check('hint: the first-frame hint leaves by itself', h.element('stageHint').hidden === true);
  h.cleanup();

  const returningHint = createAppHarness({ storage: { 'sanctuary.hint.seen': '1' } });
  returningHint.player.onReady(returningHint.state().session.clips[0]);
  check('hint: a returning visitor never sees the first-entry hint',
    returningHint.element('stageHint').hidden === true);
  returningHint.cleanup();

  const skippedFirst = createAppHarness({ manualEntryReady: true });
  skippedFirst.app().showFrame(1);
  skippedFirst.player.onReady(skippedFirst.state().session.clips[1]);
  check('hint: a later video never inherits the first-frame hint',
    skippedFirst.state().index === 1 && skippedFirst.element('stageHint').hidden === true &&
    !skippedFirst.storage.has('sanctuary.hint.seen'));
  skippedFirst.cleanup();

  const launchSeen = createAppHarness({ search: '?app=1&hint=0' });
  launchSeen.player.onReady(launchSeen.state().session.clips[0]);
  check('hint: the landing handoff suppresses the first-entry hint on later visits',
    launchSeen.element('stageHint').hidden === true &&
    launchSeen.storage.get('sanctuary.hint.seen') === '1');
  launchSeen.cleanup();

  const appMode = createAppHarness({ fresh: true, search: '?app=1' });
  check('direct entry: ?app=1 opens the feed without onboarding, sheet or banner',
    appMode.state().inside === true && appMode.state().route === 'fate' &&
    appMode.element('entry').hidden === true &&
    appMode.element('stage').inert === false &&
    appMode.document.getElementById('installSheetLayer') === null &&
    appMode.document.getElementById('installBanner') === null &&
    appMode.showCalls.length === 1 &&
    appMode.document.getElementById('onboarding') === null);
  appMode.cleanup();

  const repeat = createAppHarness({ fresh: true, storage: { 'sanctuary.lang': 'ru' } });
  check('repeat entry: a returning visitor never sees onboarding',
    repeat.state().inside === true && repeat.element('entry').hidden === true &&
    repeat.document.getElementById('onboarding') === null &&
    !repeat.storage.has('sanctuary_onboarding_seen_v2'));
  repeat.cleanup();

  const delayedPlaying = createAppHarness({ fresh: true, manualEntryReady: true });
  delayedPlaying.player.onReady(delayedPlaying.state().session.clips[0]);
  check('direct entry: the first presented frame starts music without a playing event',
    delayedPlaying.audioCalls.length === 1 && delayedPlaying.audioCalls[0] === 1);
  delayedPlaying.cleanup();

  const failedFrame = createAppHarness({ fresh: true });
  failedFrame.player.onError(failedFrame.state().session.clips[0]);
  check('direct entry: a failed first frame opens the scene error, not a black screen',
    failedFrame.state().inside === true && failedFrame.state().errorOpen === true &&
    failedFrame.state().entryPending === false &&
    failedFrame.element('entry').hidden === true &&
    failedFrame.element('sceneError').hidden === false);
  failedFrame.cleanup();

  const rapid = createAppHarness({ manualEntryReady: true, asyncHistory: true, search: '?route=journey' });
  await rapid.enter();
  rapid.app().abortSession('exit');
  rapid.state().locked = true;
  rapid.state().lockUntil = Date.now() + 10000;
  rapid.element('journeyBtn').fire('click');
  await rapid.wait(30);
  const activeSession = rapid.state().session;
  check('entrance fallback: asynchronous Back cannot cancel a newly opened route',
    rapid.state().inside && Boolean(activeSession) && rapid.history.pushes === 2);
  rapid.app().unlockDoor();
  check('fate lock: expiry leaves an active journey and its media running',
    !rapid.state().locked && rapid.state().inside && rapid.state().session === activeSession);
  rapid.cleanup();

  const muted = createAppHarness({ storage: { 'sanctuary.muted': '1' } });
  check('direct entry: a saved mute survives the new entry', muted.state().muted === true);
  await muted.enter();
  muted.player.onStart(muted.state().session.clips[0]);
  check('direct entry: a muted visitor enters without the score',
    muted.state().inside === true && muted.audioCalls.length === 0);
  muted.cleanup();

  const until = Date.now() + 3600000;
  const locked = createAppHarness({
    storage: { 'sanctuary.fate.door.until': String(until) },
    fullscreen: true
  });
  check('door: old saved lock is cleared on boot',
    locked.state().locked === false && !locked.storage.has('sanctuary.fate.door.until') &&
    locked.element('fateLock').hidden === true);
  check('door: old saved lock cannot block the new session',
    locked.state().inside === true && locked.state().route === 'fate');
  locked.cleanup();

  // Web locale migration: the old key and stale deep links must no longer
  // select English in the public video feed. Only an explicit switch may do so.
  const publicHost = 'digital-sanctuary.website.twcstorage.ru';
  const oldEnglish = createAppHarness({ fresh: true, hostname: publicHost,
    search: '?app=1&route=journey&lang=en', storage: { 'sanctuary.lang': 'en' } });
  check('web language: old English setting and stale deep link reset to Russian',
    oldEnglish.state().lang === 'ru' && oldEnglish.document.documentElement.lang === 'ru');
  oldEnglish.app().applyLanguage('en', true);
  check('web language: explicit EN stores the new preference',
    oldEnglish.state().lang === 'en' && oldEnglish.storage.get('sanctuary.web.lang.v241') === 'en');
  oldEnglish.cleanup();
  const optedIn = createAppHarness({ fresh: true, hostname: publicHost,
    search: '?app=1&route=journey', storage: { 'sanctuary.web.lang.v241': 'en' } });
  check('web language: explicit EN remains selected after reopening', optedIn.state().lang === 'en');
  optedIn.app().applyLanguage('ru', true);
  check('web language: explicit RU stores Russian', optedIn.state().lang === 'ru' &&
    optedIn.storage.get('sanctuary.web.lang.v241') === 'ru');
  optedIn.cleanup();
  const russian = createAppHarness({ fresh: true, hostname: publicHost,
    search: '?app=1&route=stars&lang=en', storage: { 'sanctuary.web.lang.v241': 'ru' } });
  check('web language: stale EN link cannot override the new RU selection', russian.state().lang === 'ru');
  russian.cleanup();
  const seoEnglish = createAppHarness({ fresh: true, hostname: publicHost, search: '?lang=en' });
  check('web language: intentional English SEO entry remains available', seoEnglish.state().lang === 'en');
  seoEnglish.cleanup();
  const nativeLanguage = createAppHarness({ fresh: true, hostname: 'localhost',
    storage: { 'sanctuary.lang': 'en' } });
  check('native app language behavior is unchanged', nativeLanguage.state().lang === 'en');
  nativeLanguage.cleanup();

  const lang = createAppHarness({ fresh: true });
  lang.app().applyLanguage('ru', false);
  check('language: Russian entry copy replaces the English pack',
    lang.element('entryTitle').textContent === 'Твое пространство' &&
    lang.element('entrySubtitle').textContent === 'Смени мир свайпом');
  check('language: the journey aria-label follows the Russian pack',
    lang.element('journeyBtn').getAttribute('aria-label') === 'Отправиться в путешествие');
  check('language: the fate aria-label follows the Russian pack',
    lang.element('fateBtn').getAttribute('aria-label') === 'Открыть пространство');
  lang.app().applyLanguage('en', false);
  check('language: English returns for every entry control',
    lang.element('entrySubtitle').textContent === 'Change your world with a swipe' &&
    lang.element('journeyBtn').getAttribute('aria-label') === 'Begin the journey' &&
    lang.element('fateBtn').getAttribute('aria-label') === 'Open your sanctuary');
  lang.cleanup();

  const full = createAppHarness({ fullscreen: true });
  full.app().abortSession('test-entry');
  const compass = full.element('journeyBtn');
  compass.fire('click');
  await full.wait(10);
  check('journey action: one press requests fullscreen and enters the session',
    full.fullscreen().requests === 1 && full.state().inside === true &&
    full.document.fullscreenElement === full.document.documentElement);
  check('journey action: the visible label is a text action with an aria name',
    compass.getAttribute('aria-label') === 'Отправиться в путешествие' &&
    compass.getAttribute('aria-pressed') === null);
  full.cleanup();

  const noApi = createAppHarness({ fresh: true });
  check('direct entry: without the Fullscreen API the feed still opens',
    noApi.state().inside === true && noApi.showCalls.length === 1 &&
    noApi.state().route === 'fate');
  noApi.cleanup();

  const standalone = createAppHarness({ standalone: true, fullscreen: true });
  check('pwa: standalone opens the app immediately instead of the entrance',
    standalone.state().inside === true && standalone.element('entry').hidden === true &&
    standalone.document.getElementById('onboarding') === null);
  check('pwa: standalone flags the shell and localises the breathing hint',
    standalone.document.body.classList.contains('is-pwa') &&
    standalone.element('swipeHintText').textContent === 'Свайпни вверх');
  check('pwa: standalone enters without asking the Fullscreen API',
    standalone.fullscreen().requests === 0 && standalone.state().inside === true);
  standalone.cleanup();

  const deepLink = createAppHarness({ fresh: true, search: '?route=stars' });
  check('direct entry: a route in the URL decides the first scene without a blocking step',
    deepLink.state().inside === true && deepLink.state().route === 'stars' &&
    deepLink.element('entry').hidden === true &&
    deepLink.document.getElementById('onboarding') === null);
  deepLink.cleanup();

  const returning = createAppHarness({ storage: { 'sanctuary_onboarding_seen_v2': '1' } });
  check('direct entry: an old onboarding flag cannot bring the screen back',
    returning.state().inside === true && returning.state().route === 'fate' &&
    returning.element('entry').hidden === true &&
    returning.document.getElementById('onboarding') === null);
  returning.cleanup();

  const pwaSwipe = createAppHarness({ standalone: true });
  check('pwa: standalone opens the fate session without a swipe or onboarding',
    pwaSwipe.state().inside === true && pwaSwipe.state().route === 'fate' &&
    pwaSwipe.document.getElementById('onboarding') === null);
  pwaSwipe.cleanup();

  const pwaFresh = createAppHarness({ standalone: true, fresh: true });
  check('pwa: an installed first visit opens the feed directly',
    pwaFresh.state().inside === true && pwaFresh.state().route === 'fate' &&
    pwaFresh.element('entry').hidden === true &&
    pwaFresh.document.getElementById('onboarding') === null);
  pwaFresh.cleanup();
}
async function auditInstallBanner() {
  const installQuery = createAppHarness({ search: '?install=1' });
  check('install: ?install=1 opens the ordinary feed and nothing else',
    installQuery.state().inside === true && installQuery.state().route === 'fate' &&
    installQuery.element('stage').inert === false &&
    installQuery.document.getElementById('installSheetLayer') === null &&
    installQuery.document.getElementById('installBanner') === null &&
    installQuery.history.replaces.length === 0 &&
    installQuery.showCalls.length === 1);
  check('install: the old install state is gone from the booted app',
    !('installIntent' in installQuery.state()) &&
    !('installAppMode' in installQuery.state()) &&
    !('installPrompt' in installQuery.state()) &&
    !('installSheetOpen' in installQuery.state()));
  installQuery.cleanup();

  const appMode = createAppHarness({ search: '?app=1' });
  check('app: ?app=1 opens the ordinary feed without install UI',
    appMode.state().inside === true &&
    appMode.document.getElementById('installSheetLayer') === null &&
    appMode.document.getElementById('installBanner') === null &&
    appMode.history.replaces.length === 0);
  const appPrompt = {
    promptCalls: 0,
    userChoice: Promise.resolve({ outcome: 'dismissed' }),
    prompt() { this.promptCalls += 1; return Promise.resolve(); }
  };
  const appFired = appMode.fireWindow('beforeinstallprompt', appPrompt);
  check('install: a browser install prompt is ignored, not captured or prevented',
    appFired.defaultPrevented !== true && appPrompt.promptCalls === 0 &&
    appMode.state().inside === true && appMode.history.replaces.length === 0);
  appMode.fireWindow('appinstalled');
  check('install: appinstalled changes nothing in the running feed',
    appMode.state().inside === true &&
    appMode.document.getElementById('installBanner') === null &&
    appMode.document.getElementById('installSheetLayer') === null &&
    appMode.history.replaces.length === 0);
  appMode.cleanup();

  const ordinary = createAppHarness();
  check('install: an ordinary visit has no install sheet or banner',
    ordinary.state().inside === true &&
    ordinary.document.getElementById('installSheetLayer') === null &&
    ordinary.document.getElementById('installBanner') === null);
  const ordinaryPrompt = {
    promptCalls: 0,
    userChoice: Promise.resolve({ outcome: 'dismissed' }),
    prompt() { this.promptCalls += 1; return Promise.resolve(); }
  };
  const ordinaryFired = ordinary.fireWindow('beforeinstallprompt', ordinaryPrompt);
  check('install: an ordinary visit stays untouched by an install prompt',
    ordinaryFired.defaultPrevented !== true && ordinaryPrompt.promptCalls === 0 &&
    ordinary.state().inside === true && ordinary.history.replaces.length === 0);
  ordinary.cleanup();

  const gesture = createAppHarness({ fullscreen: true });
  check('fullscreen: direct entry leaves the browser chrome until a user gesture',
    gesture.state().inside === true && gesture.fullscreen().requests === 0);
  fireTap(gesture, 195, 420);
  check('fullscreen: the first tap on the video requests fullscreen once',
    gesture.fullscreen().requests === 1 &&
    gesture.document.fullscreenElement === gesture.document.documentElement &&
    gesture.state().inside === true);
  fireTap(gesture, 195, 480);
  check('fullscreen: later taps do not repeat the fullscreen request',
    gesture.fullscreen().requests === 1 && gesture.state().inside === true);
  gesture.cleanup();

  const noFullscreenApi = createAppHarness();
  fireTap(noFullscreenApi, 195, 420);
  check('fullscreen: without the Fullscreen API the first tap still works',
    noFullscreenApi.state().inside === true &&
    noFullscreenApi.element('stage').classList.contains('is-controls-visible'));
  noFullscreenApi.cleanup();

  const embedded = createAppHarness({ fullscreen: true, embedded: true });
  fireTap(embedded, 195, 420);
  check('fullscreen: an app inside the landing iframe leaves fullscreen to its parent',
    embedded.fullscreen().requests === 0 && embedded.state().inside === true);
  embedded.cleanup();

  const iosLike = createAppHarness({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5
  });
  fireTap(iosLike, 195, 420);
  check('fullscreen: an iPhone tap without the API is not blocked',
    iosLike.state().inside === true);
  iosLike.cleanup();
}

/* ------------------------------------------- first frame continuity (player) */

function auditFirstFrameContinuity() {
  return (async () => {
    const h = createPlaybackHarness();
    const first = sceneClip('first-01');
    const second = sceneClip('first-02');
    h.ok(first.url1080, 8);
    h.player.warm(first);
    h.player.show(first, null, { fadeMs: 1 });
    await h.wait(40);
    const shown = h.current();
    shown.currentTime = 3.4;
    const loads = shown.loads;
    const source = shown.getAttribute('src');
    h.player.show(first, second);
    await h.wait(40);
    check('entrance continuity: entering does not reload the first clip',
      h.current() === shown && shown.loads === loads && shown.getAttribute('src') === source,
      String(shown.loads) + ' / ' + String(loads));
    check('entrance continuity: the preview keeps its position',
      shown.currentTime === 3.4 && shown.classList.contains('is-current'),
      String(shown.currentTime));
    h.cleanup();
  })();
}

/* --------------------------------------- canvas 2D availability (runtime) */

function auditCanvasAvailability() {
}

/* ------------------------------------- deferred video error (runtime) */

async function auditPauseError() {
  /* 2. A final video failure while the stage is paused is kept and handled
   * before playback resumes; stale failures from older scenes are dropped. */
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  h.app().showFrame(10);
  await h.wait(20);
  h.app().setPaused(true);
  const resumesBefore = h.resumeCalls.length;
  h.player.onError(state.session.clips[9]);
  check('error pause: a stale failed frame is ignored',
    state.pendingFrameError === null && state.index === 10 && state.paused === true);
  h.player.onError(state.session.clips[10]);
  check('error pause: the current failure is kept while paused',
    state.pendingFrameError === state.session.clips[10] && state.index === 10 &&
    state.paused === true,
    String(state.pendingFrameError && state.pendingFrameError.id));
  h.app().setPaused(false);
  await h.wait(20);
  check('error pause: resuming surfaces the saved failure before the player',
    state.pendingFrameError === null && state.index === 10 && state.paused === false &&
    h.resumeCalls.length === resumesBefore && state.errorOpen === true,
    String(state.index) + ' / ' + String(h.resumeCalls.length - resumesBefore));
  check('error pause: the failed scene is not replaced by the next one',
    Boolean(h.lastShow()) && h.lastShow().clip === state.session.clips[10],
    h.lastShow() ? h.lastShow().clip.id : 'none');
  h.element('sceneSkipBtn').fire('click');
  await h.wait(20);
  check('error pause: an explicit skip moves to the next scene',
    state.index === 11 && state.errorOpen === false && state.paused === false,
    String(state.index));
  h.app().setPaused(true);
  h.app().setPaused(false);
  await h.wait(10);
  check('error pause: an ordinary resume still resumes the player after a skip',
    h.resumeCalls.length === resumesBefore + 1 &&
    state.index === 11 && state.pendingFrameError === null);
  h.cleanup();
}

/* ------------------------------------------------- audio engine (runtime) */

/* Two streaming layers: the fourteen story episodes, the retained masters, the
 * Fate takes and seven field recordings. The fake Web Audio graph, the fake
 * media elements, a fake presented frame and the virtual clock keep the audit
 * offline: no media is fetched, decoded or played. It checks the scene tables
 * of all three routes, the 18 dB ambience offset, the 0.75 s ambience handover,
 * intra-episode continuity without seeks or rate changes, the standard music
 * crossfade, the retained master sync, muting, pause, the tab return and the
 * bounded reload. */

function makeAudioHarness(options) {
  const opts = options || {};
  const audioParam = (value) => ({
    value,
    events: [],
    setValueAtTime(next) {
      if (!opts.intrinsic) this.value = next;
      this.events.push({ type: 'set', value: next, at: context ? context.currentTime : 0 });
    },
    linearRampToValueAtTime(next, at) {
      if (!opts.intrinsic) this.value = next;
      this.events.push({ type: 'linear', value: next, at: Number(at) || 0 });
    },
    exponentialRampToValueAtTime(next, at) {
      this.value = next;
      this.events.push({ type: 'exponential', value: next, at: Number(at) || 0 });
    },
    cancelScheduledValues(at) {
      this.events.push({ type: 'cancel', at: Number(at) || 0 });
    }
  });
  const gains = [];
  const filters = [];
  const audios = [];
  const compressors = [];
  const shapers = [];
  const listeners = {};
  let context = null;

  function createClock() {
    let now = 0;
    let sequence = 0;
    const pending = new Map();
    return {
      setTimeout(fn, ms) {
        sequence += 1;
        pending.set(sequence, { at: now + Math.max(0, Number(ms) || 0), order: sequence, fn });
        return sequence;
      },
      clearTimeout(id) {
        pending.delete(Number(id));
      },
      advance(ms) {
        const target = now + Math.max(0, Number(ms) || 0);
        while (true) {
          let pickId = 0;
          let pick = null;
          pending.forEach((timer, id) => {
            if (timer.at > target) return;
            if (!pick || timer.at < pick.at || (timer.at === pick.at && timer.order < pick.order)) {
              pick = timer;
              pickId = id;
            }
          });
          if (!pick) break;
          pending.delete(pickId);
          now = Math.max(now, pick.at);
          try { pick.fn(); } catch (_) {}
        }
        now = target;
      },
      now: () => now
    };
  }

  const clock = createClock();
  function scheduleTimer(fn, ms) { return clock.setTimeout(fn, ms); }
  function unscheduleTimer(id) { return clock.clearTimeout(id); }
  async function settle() {
    for (let tick = 0; tick < 24; tick += 1) await Promise.resolve();
  }

  function node() {
    return { connect() { return this; }, disconnect() {} };
  }

  /* The fake picture. audio.js reads the presented frame through the player,
     exactly as it does in the browser. */
  const video = {
    currentTime: 0,
    paused: false,
    readyState: 4,
    duration: 7
  };
  let videoAttached = true;
  const denied = { on: Boolean(opts.denyPlay), count: opts.denyPlay || 0 };

  function FakeAudio() {
    this._src = '';
    this._crossOrigin = '';
    this.crossOriginSet = false;
    this.srcBeforeCross = 0;
    this.preload = '';
    this.loop = false;
    this.volume = 1;
    this.playbackRate = 1;
    this.currentTime = 0;
    this.duration = 180;
    this.readyState = 0;
    this.paused = true;
    this.playCalls = 0;
    this.pauseCalls = 0;
    this.loadCalls = 0;
    this.handlers = {};
    audios.push(this);
  }
  Object.defineProperty(FakeAudio.prototype, 'crossOrigin', {
    get() { return this._crossOrigin; },
    set(value) { this._crossOrigin = value; this.crossOriginSet = true; }
  });
  Object.defineProperty(FakeAudio.prototype, 'src', {
    get() { return this._src; },
    set(value) {
      if (!this.crossOriginSet) this.srcBeforeCross += 1;
      this._src = String(value);
      const episodeMatch = this._src.match(/\/story\/(?:journey|stars)_0([1-7])_/);
      this.duration = /_master\.m4a$/.test(this._src) ? 140 : episodeMatch ? (episodeMatch[1] === '1' ? 14 : 21) : 180;
      this.readyState = 0;
      scheduleTimer(() => {
        if (this._src !== value) return;
        this.readyState = 4;
        this.fire('loadedmetadata');
        this.fire('canplay');
      }, opts.loadDelay === undefined ? 0 : opts.loadDelay);
    }
  });
  FakeAudio.prototype.addEventListener = function (type, handler) {
    if (!this.handlers[type]) this.handlers[type] = [];
    this.handlers[type].push(handler);
  };
  FakeAudio.prototype.removeEventListener = function () {};
  FakeAudio.prototype.fire = function (type) {
    (this.handlers[type] || []).slice().forEach((handler) => handler({ type }));
  };
  FakeAudio.prototype.play = function () {
    if (denied.on && denied.count > 0) {
      denied.count -= 1;
      const error = new Error('gesture required');
      error.name = 'NotAllowedError';
      return Promise.reject(error);
    }
    this.paused = false;
    this.playCalls += 1;
    return Promise.resolve();
  };
  FakeAudio.prototype.pause = function () {
    this.paused = true;
    this.pauseCalls += 1;
  };
  FakeAudio.prototype.load = function () { this.loadCalls += 1; };
  FakeAudio.prototype.finish = function () {
    this.paused = true;
    this.fire('ended');
  };

  function Ctx() {
    context = this;
    this.state = opts.startRunning === false ? 'suspended' : 'running';
    Object.defineProperty(this, 'currentTime', {
      get() { return 1 + clock.now() / 1000; }
    });
    this.sampleRate = 48000;
    this.destination = node();
    this.createGain = () => {
      const created = Object.assign(node(), { gain: audioParam(1) });
      gains.push(created);
      return created;
    };
    this.createBiquadFilter = () => {
      const created = Object.assign(node(), {
        type: 'lowpass',
        frequency: audioParam(9000),
        Q: audioParam(0.5),
        detune: audioParam(0)
      });
      filters.push(created);
      return created;
    };
    this.createMediaElementSource = () => node();
    this.createDynamicsCompressor = () => {
      const created = Object.assign(node(), {
        threshold: audioParam(-24),
        knee: audioParam(30),
        ratio: audioParam(12),
        attack: audioParam(0.003),
        release: audioParam(0.25),
        reduction: 0
      });
      compressors.push(created);
      return created;
    };
    this.createWaveShaper = () => {
      const created = Object.assign(node(), { curve: null, oversample: 'none' });
      shapers.push(created);
      return created;
    };
    this.resume = () => {
      const self = this;
      this.resumeCalls = (this.resumeCalls || 0) + 1;
      return new Promise((resolve) => {
        scheduleTimer(() => {
          self.state = 'running';
          resolve();
        }, opts.resumeDelay === undefined ? 8 : opts.resumeDelay);
      });
    };
    this.suspend = () => {
      this.state = 'suspended';
      return Promise.resolve();
    };
  }

  const doc = {
    hidden: false,
    createElement() { return { canPlayType() { return ''; } }; },
    getElementById() { return null; },
    addEventListener(type, handler) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(handler);
    },
    removeEventListener() {}
  };

  const sandbox = {
    console, Promise, Map, Number, String, Boolean, isFinite, JSON, Object, Array,
    Math: opts.random ? Object.assign(Object.create(Math), { random: opts.random }) : Math,
    Float32Array,
    document: doc,
    SanctuaryPlayer: { active: () => (videoAttached ? video : null) },
    setTimeout: scheduleTimer,
    clearTimeout: unscheduleTimer
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = function (type, handler) {
    if (!listeners[type]) listeners[type] = [];
    listeners[type].push(handler);
  };
  sandbox.removeEventListener = function () {};
  sandbox.AudioContext = Ctx;
  sandbox.Audio = FakeAudio;
  vm.createContext(sandbox);
  vm.runInContext(read('audio.js'), sandbox, { filename: 'audio.js' });

  const audioOf = (fragment) => audios.filter((item) => item.src.indexOf(fragment) !== -1);
  const voiceGain = (key, layer) =>
    gains.filter((item) => item.__voice === key && item.__layer === layer)[0] || null;

  return {
    audio: sandbox.window.SanctuaryAudio,
    gains,
    filters,
    audios,
    compressors,
    shapers,
    video,
    context: () => context,
    master: () => gains.filter((item) => item.__master)[0] || null,
    bus: (name) => gains.filter((item) => item.__bus === name)[0] || null,
    active: () => audios.filter((item) => !item.paused),
    findMusic: (key) => {
      const episode = STORY_EPISODES.find((item) => item.key === key);
      return audioOf(episode ? '/music/story/' + episode.file + '.m4a' : '/music/' + key + '.m4a');
    },
    findAmb: (key) => audioOf('/amb/' + key + '.m4a'),
    gainFor: voiceGain,
    eventsFor: (key, layer) => {
      const gain = voiceGain(key, layer);
      return gain ? gain.gain.events : [];
    },
    allowPlay() {
      denied.on = false;
      denied.count = 0;
    },
    detachVideo() {
      videoAttached = false;
    },
    setVideoTime(value) {
      video.currentTime = Number(value) || 0;
    },
    setVideoBuffering(value) {
      video.readyState = value ? 1 : 4;
    },
    async wait(ms) {
      await settle();
      clock.advance(ms);
      return settle();
    },
    setHidden(value) {
      doc.hidden = value;
      (listeners.visibilitychange || []).forEach((handler) => handler());
    }
  };
}

const JOURNEY_AMB_TABLE = [0,
  'wind', 'wind',
  'wind', 'wind', 'wind+river',
  'wind+rain', 'wind+rain', 'wind+rain',
  'river', 'river', 'river',
  'night+rain', 'night+rain', 'night+rain',
  'rain+wind', 'rain+wind', 'rain+wind',
  'ocean+wind', 'ocean+wind', 'ocean+wind'
];
const STARS_AMB_TABLE = [0,
  'night', 'night',
  'river', 'river', 'river',
  'fire+wind', 'fire+wind', 'fire+wind',
  'river', 'river', 'river',
  'wind+space', 'wind+space', 'wind+space',
  'wind', 'wind', 'ocean+wind',
  'space+wind', 'space+wind', 'space+wind'
];
const FATE_AMB_TABLE = [0].concat(
  ['night', 'night', 'rain', 'night', 'river', 'ocean', 'night', 'river', 'ocean', 'river',
    'night', 'night', 'wind', 'river', 'night', 'wind', 'wind', 'river', 'ocean', 'wind',
    'ocean', 'ocean', 'ocean', 'ocean', 'river', 'ocean', 'ocean', 'wind', 'night', 'ocean'],
  ['night', 'night', 'rain', 'night', 'river', 'ocean', 'night', 'river', 'ocean', 'river',
    'night', 'night', 'wind', 'river', 'night', 'wind', 'wind', 'river', 'ocean', 'wind',
    'ocean', 'ocean', 'ocean', 'ocean', 'river', 'ocean', 'ocean', 'wind', 'night', 'ocean']
);

function repeatKey(key, count) {
  return Array.from({ length: count }, () => key);
}

function episodeFrames(route) {
  const frames = [0];
  STORY_EPISODES.filter((episode) => episode.route === route).forEach((episode) => {
    for (let scene = episode.sceneFrom; scene <= episode.sceneTo; scene += 1) frames.push(episode.key);
  });
  return frames;
}

const ROUTE_TABLES = {
  journey: { music: episodeFrames('journey'), amb: JOURNEY_AMB_TABLE, frames: 20 },
  stars: { music: episodeFrames('stars'), amb: STARS_AMB_TABLE, frames: 20 }
};

async function until(harness, predicate, steps) {
  for (let i = 0; i < steps; i += 1) {
    if (predicate()) return true;
    await harness.wait(100);
  }
  return predicate();
}

async function auditRouteTables() {
  for (const route of ['journey', 'stars']) {
    const table = ROUTE_TABLES[route];
    const h = makeAudioHarness();
    h.audio.unlock();
    h.audio.setRoute(route);
    const musicMisses = [];
    const ambienceMisses = [];
    for (let scene = 1; scene <= table.frames; scene += 1) {
      h.audio.play(scene);
      await h.wait(900);
      if (h.audio.current() !== table.music[scene]) {
        musicMisses.push(scene + ':' + h.audio.current() + '!=' + table.music[scene]);
      }
      if (h.audio.ambience() !== '') {
        ambienceMisses.push(scene + ':' + h.audio.ambience());
      }
    }
    const musicThemes = new Set(table.music.slice(1));
    check('music map: the ' + route + ' route plays the approved score on every frame',
      musicMisses.length === 0, musicMisses.slice(0, 6).join(' '));
    check('ambience off: the ' + route + ' route starts no field recording on any frame',
      ambienceMisses.length === 0, ambienceMisses.slice(0, 6).join(' '));
    check('music map: the ' + route + ' route runs on ' + musicThemes.size + ' streams',
      h.audios.filter((item) => item.src.indexOf('/music/') !== -1).length === musicThemes.size,
      String(h.audios.filter((item) => item.src.indexOf('/music/') !== -1).length));
    check('ambience off: the ' + route + ' route fetches no audio-v2/amb file',
      h.audios.filter((item) => item.src.indexOf('/amb/') !== -1).length === 0,
      String(h.audios.filter((item) => item.src.indexOf('/amb/') !== -1).length));
    check('ambience off: the ' + route + ' route keeps the ambience bus at silence',
      h.bus('amb').gain.value === 0, String(h.bus('amb').gain.value));
    const episodes = {};
    let previous = '';
    table.music.slice(1).forEach((key) => {
      if (key !== previous) episodes[key] = (episodes[key] || 0) + 1;
      previous = key;
    });
    const fileFor = (key) => (STORY_EPISODES.find((episode) => episode.key === key) || {}).file || key;
    const musicCalls = {};
    h.audios.filter((item) => item.src.indexOf('/music/') !== -1).forEach((item) => {
      const file = item.src.split('/').pop().replace('.m4a', '');
      musicCalls[file] = item.playCalls;
    });
    check('music map: every ' + route + ' episode starts exactly once',
      Object.keys(episodes).every((key) => musicCalls[fileFor(key)] === episodes[key]),
      JSON.stringify(musicCalls) + ' vs ' + JSON.stringify(episodes));
    const episodesOnWire = h.audios.filter((item) => item.src.indexOf('/music/story/') !== -1);
    check('story episodes: the ' + route + ' route uses seven native loops in story/',
      episodesOnWire.length === 7 &&
      episodesOnWire.every((item) => /\/music\/story\/(journey|stars)_0[1-7]_[a-z_]+\.m4a$/.test(item.src) && item.loop === true),
      episodesOnWire.map((item) => item.src + ' loop=' + item.loop).join(' '));
    check('story episodes: the ' + route + ' route keeps every episode element at rate 1 and time 0',
      episodesOnWire.length === 7 &&
      episodesOnWire.every((item) => item.playbackRate === 1 && item.currentTime === 0),
      episodesOnWire.map((item) => item.currentTime + '/' + item.playbackRate).join(' '));
    check('story episodes: the ' + route + ' route never requests an old master or legacy loop',
      episodesOnWire.length === 7 &&
      !h.audios.some((item) => /\/music\/(?:journey_master|stars_master|journey|tension|abyss|hope|stars_dark|stars_rise|stars_light)\.m4a$/.test(item.src)),
      h.audios.map((item) => item.src).join(' '));
    check('story episodes: the ' + route + ' route leaves the sync clock null',
      h.audio.snapshot().master === false && h.audio.snapshot().seeking === false);
    h.audio.stop(0.1);
  }

  const ocean = JOURNEY_AMB_TABLE.slice(18);
  check('ambience map: Journey 18-20 sits on the ocean bed, never on the river',
    ocean.every((spec) => String(spec).split('+').indexOf('ocean') !== -1) &&
    ocean.every((spec) => String(spec).split('+').indexOf('river') === -1),
    ocean.join(','));
}

async function auditFateStream() {
  const POOL = [
    'alex-morgan-nature-ambient-548640',
    'atlasaudio-ambient-636769',
    'atlasaudio-nature-ambient-625716',
    'leberch-ambient-ambient-music-595680',
    'starostin-cinematic-cinematic-music-647717',
    'tunetank-cinematic-ambient-348342',
    'velariomusic-ambient-cinematic-598430'
  ];
  const poolBlock = audioSource.match(/var FATE_RANDOM_TRACKS = \[([\s\S]*?)\];/);
  const poolKeys = poolBlock ? Array.from(poolBlock[1].matchAll(/'([^']+)'/g), (match) => match[1]) : [];
  check('fate pool: the seven published keys are declared in the engine',
    JSON.stringify(poolKeys) === JSON.stringify(POOL), poolKeys.join(','));
  check('fate pool: every key is a streaming take of the music registry',
    POOL.every((key) => new RegExp("'" + key + "': \\{").test(audioSource)) &&
    (audioSource.match(/stream: true/g) || []).length === 7);

  const music = (h) => h.audios.filter((item) => item.src.indexOf('/music/') !== -1);
  const keyOf = (item) => item.src.split('/').pop().replace('.m4a', '');
  const h = makeAudioHarness();
  h.audio.unlock();
  h.audio.setRoute('fate');

  h.audio.play(1, 'persona');
  await h.wait(40);
  const first = h.audio.current();
  const firstEl = h.findMusic(first)[0];
  check('fate stream: the first visit opens on one of the seven takes',
    POOL.indexOf(first) !== -1, first);
  check('fate stream: the take plays once, without the native loop',
    Boolean(firstEl) && firstEl.loop === false && firstEl.paused === false &&
    firstEl.playCalls === 1, firstEl ? String(firstEl.playCalls) : 'none');
  check('fate stream: only the take on air is preloaded, plus one metadata candidate',
    music(h).length === 2 &&
    music(h).filter((item) => item.preload === 'auto').length === 1 &&
    music(h).filter((item) => item.preload === 'metadata').length === 1,
    music(h).map((item) => keyOf(item) + ':' + item.preload).join(' '));

  /* Sixty swipes through every archetype and every frame: the music keeps its
     take and no ambience bed may start while the flag is off. */
  const ambienceMisses = [];
  const musicBeforeSwipes = music(h);
  const musicLoadsBefore = musicBeforeSwipes.reduce((total, item) => total + item.loadCalls, 0);
  const musicPlaysBefore = musicBeforeSwipes.reduce((total, item) => total + item.playCalls, 0);
  const masterEventsBefore = h.master().gain.events.length;
  for (let scene = 2; scene <= UNIFIED.length; scene += 1) {
    h.audio.unlock();
    h.audio.play(scene, UNIFIED[scene - 1].archetype);
    await h.wait(900);
    if (h.audio.ambience() !== '') {
      ambienceMisses.push(scene + ':' + h.audio.ambience());
    }
  }
  check('fate stream: sixty swipes over four archetypes never restart or change the take',
    h.audio.current() === first && firstEl.playCalls === 1 && firstEl.paused === false &&
    music(h).length === 2,
    h.audio.current() + ' / ' + String(firstEl.playCalls));
  check('fate stream: sixty swipes create no audio element, no load and no new play',
    music(h).length === musicBeforeSwipes.length &&
    music(h).reduce((total, item) => total + item.loadCalls, 0) === musicLoadsBefore &&
    music(h).reduce((total, item) => total + item.playCalls, 0) === musicPlaysBefore,
    music(h).map((item) => keyOf(item) + ':' + item.loadCalls + '/' + item.playCalls).join(' '));
  check('fate stream: a swipe with the same archetype schedules no master gain change',
    h.master().gain.events.length === masterEventsBefore,
    String(h.master().gain.events.length - masterEventsBefore));
  check('fate ambience: no field recording starts while the flag is off',
    ambienceMisses.length === 0 && h.audios.filter((item) => item.src.indexOf('/amb/') !== -1).length === 0,
    ambienceMisses.slice(0, 6).join(' ') + ' / ' + String(h.audios.filter((item) => item.src.indexOf('/amb/') !== -1).length));

  /* A real ending: the next random take dissolves in over 3.5 s. */
  const fadeFrom = h.eventsFor(first, 'music').length;
  firstEl.finish();
  await h.wait(40);
  const second = h.audio.current();
  const secondEl = h.findMusic(second)[0];
  const fadeOut = h.eventsFor(first, 'music').slice(fadeFrom);
  const fadeSpan = fadeOut.length ? fadeOut[fadeOut.length - 1].at - fadeOut[0].at : 0;
  check('fate stream: a real ending dissolves the next random take in over 3.5 s',
    second !== first && POOL.indexOf(second) !== -1 && Boolean(secondEl) &&
    secondEl.paused === false && fadeOut.length >= 16 && Math.abs(fadeSpan - 3.5) < 0.05,
    second + ' / ' + String(fadeSpan));
  check('fate stream: the new take gets one candidate behind it, never the pool',
    music(h).length <= 3 &&
    music(h).filter((item) => item.preload === 'metadata').length >= 1,
    music(h).map((item) => keyOf(item) + ':' + item.preload).join(' '));

  /* An ending inside the running dissolve waits for it instead of stacking a
     second crossfade. */
  const pending = music(h).filter((item) => item !== firstEl && item !== secondEl)[0];
  await h.wait(1000);
  secondEl.finish();
  await h.wait(40);
  check('fate stream: an ending inside the dissolve waits instead of stacking a fade',
    h.audio.current() === second && (!pending || pending.playCalls === 0),
    h.audio.current() + ' / ' + (pending ? String(pending.playCalls) : 'none'));
  await h.wait(3000);
  const third = h.audio.current();
  check('fate stream: the queued ending starts one new take once the dissolve ends',
    third !== second && POOL.indexOf(third) !== -1 &&
    h.findMusic(third)[0].paused === false,
    third + ' after ' + second);
  check('fate stream: a queued take never pulls the whole pool into the engine',
    music(h).length <= 4 &&
    music(h).filter((item) => item.preload === 'metadata').length >= 1,
    music(h).map((item) => keyOf(item) + ':' + item.preload).join(' '));

  await h.wait(4000);
  check('fate stream: at rest only the take on air keeps preload="auto"',
    music(h).filter((item) => item.preload === 'auto').length === 1,
    music(h).map((item) => keyOf(item) + ':' + item.preload).join(' '));

  /* A take that spends its retry leaves the pool; the stream moves on. */
  const doomed = h.audio.current();
  const doomedEl = h.findMusic(doomed)[0];
  doomedEl.fire('error');
  await h.wait(20);
  check('fate fail: the first failure reloads the same take once',
    doomedEl.loadCalls === 1 && h.audio.current() === doomed,
    String(doomedEl.loadCalls));
  doomedEl.fire('error');
  await h.wait(120);
  check('fate fail: an exhausted take is replaced by another pool take',
    h.audio.current() !== doomed && POOL.indexOf(h.audio.current()) !== -1,
    doomed + ' -> ' + h.audio.current());

  for (let guard = 0; guard < 10; guard += 1) {
    const current = h.audio.current();
    if (!current) break;
    const element = h.findMusic(current)[0];
    if (!element) break;
    element.fire('error');
    element.fire('error');
    await h.wait(4200);
  }
  check('fate fail: when every take is gone the stream falls silent without an error',
    h.audio.current() === '' && music(h).filter((item) => !item.paused).length === 0,
    h.audio.current() + ' / ' + music(h).filter((item) => !item.paused).map(keyOf).join(','));
  h.audio.stop(0.1);

  /* The manual Fate control: the prepared take enters with the same dissolve;
     a second press inside the dissolve waits for its end instead of stacking. */
  // Exercise a distinct standby track. A random A-B-A choice can reuse
  // the fading voice, leaving no separate metadata-only element to inspect.
  const draws = [0.01, 0.25, 0.54, 0.91];
  const manual = makeAudioHarness({ random: () => draws.shift() ?? 0.7 });
  manual.audio.unlock();
  check('fate next: the control refuses a stream that never started',
    manual.audio.nextFateTrack() === false);
  manual.audio.setRoute('fate');
  manual.audio.play(1, 'persona');
  await manual.wait(40);
  const manualFirst = manual.audio.current();
  const manualFirstEl = manual.findMusic(manualFirst)[0];
  const manualFadeFrom = manual.eventsFor(manualFirst, 'music').length;
  const manualSwitched = manual.audio.nextFateTrack();
  await manual.wait(40);
  const manualSecond = manual.audio.current();
  const manualSecondEl = manual.findMusic(manualSecond)[0];
  const manualFade = manual.eventsFor(manualFirst, 'music').slice(manualFadeFrom);
  const manualSpan = manualFade.length ? manualFade[manualFade.length - 1].at - manualFade[0].at : 0;
  check('fate next: the control moves the stream to another prepared take',
    manualSwitched === true && manualSecond !== manualFirst &&
    POOL.indexOf(manualSecond) !== -1 && Boolean(manualSecondEl) &&
    manualFirstEl.playCalls === 1 && manualSecondEl.paused === false,
    manualFirst + ' -> ' + manualSecond + ' / ' + String(manualSwitched));
  check('fate next: the forced handover keeps the 3.5 s dissolve',
    manualFade.length >= 16 && Math.abs(manualSpan - 3.5) < 0.05,
    String(manualFade.length) + ' events / ' + String(manualSpan));
  const manualDuring = manual.audio.nextFateTrack();
  check('fate next: a press inside the dissolve is queued instead of stacking a second fade',
    manualDuring === false && manual.audio.current() === manualSecond);
  await manual.wait(3700);
  const manualThird = manual.audio.current();
  check('fate next: the queued press starts one new take once the dissolve ends',
    manualThird !== manualSecond && POOL.indexOf(manualThird) !== -1 &&
    manual.findMusic(manualThird)[0].paused === false,
    manualSecond + ' -> ' + manualThird);
  check('fate next: the forced switches never pull the whole pool into the engine',
    music(manual).length <= 4 &&
    music(manual).filter((item) => item.preload === 'metadata').length >= 1,
    music(manual).map((item) => keyOf(item) + ':' + item.preload).join(' '));
  manual.audio.stop(0.1);

  const manualGuard = makeAudioHarness();
  manualGuard.audio.unlock();
  manualGuard.audio.setRoute('journey');
  manualGuard.audio.play(1);
  await manualGuard.wait(40);
  const journeyWhileGuarded = manualGuard.audio.current();
  check('fate next: another route refuses the Fate-only control',
    manualGuard.audio.nextFateTrack() === false &&
    manualGuard.audio.current() === journeyWhileGuarded);
  manualGuard.audio.setRoute('fate');
  manualGuard.audio.play(1, 'persona');
  await manualGuard.wait(40);
  manualGuard.audio.setMuted(true);
  check('fate next: a muted stream refuses the control',
    manualGuard.audio.nextFateTrack() === false && manualGuard.audio.current() === '');
  manualGuard.audio.stop(0.1);
  check('fate next: a stopped stream refuses the control',
    manualGuard.audio.nextFateTrack() === false);

  /* Leaving the route fades the stream; a new visit opens on a fresh take. */
  const visit = makeAudioHarness();
  visit.audio.unlock();
  visit.audio.setRoute('fate');
  visit.audio.play(1, 'persona');
  await visit.wait(40);
  const visitKey = visit.audio.current();
  visit.audio.setRoute('journey');
  const visitOld = visit.findMusic(visitKey);
  check('fate exit: the route change starts a fade instead of pausing at once',
    visitOld.length === 1 && visitOld[0].paused === false,
    visitOld.map((item) => item.src.split('/').pop() + ':' + item.paused).join(' '));
  await visit.wait(320);
  check('fate exit: leaving the route fades the whole stream before pausing it',
    visit.audio.current() === '' &&
    visitOld.every((item) => item.paused),
    visit.audio.current());
  visit.audio.setRoute('fate');
  visit.audio.play(1, 'persona');
  await visit.wait(40);
  const reentry = visit.audio.current();
  check('fate re-entry: a new visit opens on a fresh take from the pool at its start',
    POOL.indexOf(reentry) !== -1 && visit.findMusic(reentry)[0].currentTime === 0,
    reentry + ' / ' + String(visit.findMusic(reentry) ? visit.findMusic(reentry)[0].currentTime : 'none'));
  visit.audio.stop(0.1);
}

async function auditAudioEngine() {
  const h = makeAudioHarness();
  h.audio.unlock();
  h.audio.play(1);
  await h.wait(40);
  check('audio engine: the first frame opens with the first journey episode',
    h.audio.current() === 'journey_01', h.audio.current());
  check('audio engine: the story bed is audible under the release ceiling',
    h.master().gain.value > 0.2 && h.master().gain.value <= 0.55,
    String(h.master().gain.value));
  check('audio engine: the first journey episode is fetched from audio-v2/music/story',
    h.findMusic('journey_01').length === 1 &&
    h.findMusic('journey_01')[0].src.indexOf('audio-v2/music/story/journey_01_vhod.m4a') !== -1,
    h.findMusic('journey_01').length ? h.findMusic('journey_01')[0].src : 'none');
  check('audio engine: the first journey episode is a native 14 s loop',
    h.findMusic('journey_01')[0].loop === true &&
    h.findMusic('journey_01')[0].duration === 14 &&
    h.findMusic('journey_01')[0].paused === false);
  check('audio engine: the first frame opens at the beginning of the episode',
    Math.abs(h.findMusic('journey_01')[0].currentTime) < 0.25,
    String(h.findMusic('journey_01')[0].currentTime));

  await h.wait(900);
  check('audio engine: ambience off fetches no audio-v2/amb recording',
    h.findAmb('wind').length === 0 && h.audio.ambience() === '' &&
    h.audios.every((item) => item.src.indexOf('/amb/') === -1),
    h.audios.map((item) => item.src).join(' '));
  check('audio engine: the ambience bus is held at silence',
    h.audio.snapshot().offsetDb === 18 &&
    h.bus('amb').gain.value === 0 &&
    h.audio.snapshot().ambienceLevel === 0 &&
    h.audio.ambienceGain() === 0 &&
    h.audio.snapshot().ambienceEnabled === false,
    h.bus('amb').gain.value + ' / ' + h.audio.snapshot().ambienceLevel);

  const shaper = h.shapers[0];
  let ceilingValue = 0;
  if (shaper && shaper.curve) {
    for (let i = 0; i < shaper.curve.length; i += 1) {
      ceilingValue = Math.max(ceilingValue, Math.abs(shaper.curve[i]));
    }
  }
  check('audio engine: the master limiter caps the ceiling at -1 dBFS',
    Boolean(shaper) && Math.abs(ceilingValue - Math.pow(10, -1 / 20)) < 0.002 &&
    h.compressors.length === 1 && h.compressors[0].ratio.value === 20 &&
    h.compressors[0].threshold.value === -3,
    ceilingValue + ' / ' + h.compressors.length);

  const journey = h.findMusic('journey_01')[0];
  h.audio.play(2);
  await h.wait(5);
  check('audio engine: a swipe inside the first episode keeps the same element',
    h.findMusic('journey_01').length === 1 && h.findMusic('journey_01')[0] === journey &&
    journey.playCalls === 1 && h.audio.current() === 'journey_01');
  journey.currentTime = 4.2;
  await h.wait(1400);
  check('audio sync: a story episode is never seeked or rate-shifted inside the block',
    Math.abs(journey.currentTime - 4.2) < 0.01 && journey.playbackRate === 1 &&
    h.audio.snapshot().master === false && h.audio.snapshot().seeking === false,
    journey.currentTime + ' / ' + journey.playbackRate + ' / ' + JSON.stringify(h.audio.sync()));
  journey.paused = true;
  h.audio.play(2);
  await h.wait(5);
  check('audio engine: a stalled episode element is resumed on the next frame',
    journey.playCalls === 2 && journey.paused === false,
    String(journey.playCalls));

  const j1FadeMark = h.eventsFor('journey_01', 'music').length;
  h.audio.play(3);
  await h.wait(40);
  const episodeTwo = h.findMusic('journey_02')[0];
  check('audio engine: scene 3 starts the second journey episode',
    h.audio.current() === 'journey_02' && Boolean(episodeTwo) &&
    episodeTwo.src.indexOf('audio-v2/music/story/journey_02_put.m4a') !== -1 &&
    episodeTwo.loop === true && episodeTwo.duration === 21 && episodeTwo.playCalls === 1,
    h.audio.current());
  const j1FadeOut = h.eventsFor('journey_01', 'music').slice(j1FadeMark);
  const j1FadeSpan = j1FadeOut.length ? j1FadeOut[j1FadeOut.length - 1].at - j1FadeOut[0].at : 0;
  const j2FadeIn = h.eventsFor('journey_02', 'music');
  const j2FadeSpan = j2FadeIn.length ? j2FadeIn[j2FadeIn.length - 1].at - j2FadeIn[0].at : 0;
  check('audio engine: the episode handover uses the 1 s equal-power music crossfade',
    j1FadeOut.length >= 16 && Math.abs(j1FadeSpan - 1.0) < 0.05 &&
    j2FadeIn.length >= 16 && Math.abs(j2FadeSpan - 1.0) < 0.05,
    String(j1FadeSpan) + ' / ' + String(j2FadeSpan));
  await h.wait(1200);
  check('audio engine: the leaving episode is paused after its fade',
    journey.paused === true && episodeTwo.paused === false,
    journey.paused + ' / ' + episodeTwo.paused);
  h.audio.play(4);
  h.audio.play(5);
  await h.wait(40);
  check('audio engine: scenes 4 and 5 keep the second episode without restarting it',
    h.audio.current() === 'journey_02' && h.findMusic('journey_02').length === 1 &&
    h.findMusic('journey_02')[0] === episodeTwo && episodeTwo.playCalls === 1 &&
    episodeTwo.currentTime === 0 && episodeTwo.playbackRate === 1);
  await h.wait(900);
  check('audio engine: a new frame never creates an ambience element',
    h.audios.every((item) => item.src.indexOf('/amb/') === -1) &&
    h.audio.ambience() === '' && h.bus('amb').gain.value === 0);

  h.audio.play(6);
  await h.wait(900);
  check('audio engine: scene 6 moves to the third journey episode',
    h.audio.current() === 'journey_03' &&
    h.findMusic('journey_03')[0].src.indexOf('audio-v2/music/story/journey_03_prepyatstvie.m4a') !== -1 &&
    h.findMusic('journey_03')[0].loop === true);
  check('audio engine: layered beds stay declared but never sound',
    h.audio.ambience() === '' &&
    h.findAmb('wind').length === 0 && h.findAmb('rain').length === 0 &&
    h.bus('amb').gain.value === 0 &&
    /function ambList/.test(audioSource) && /function ambTrim/.test(audioSource),
    h.audio.ambience() + ' ' + String(h.bus('amb').gain.value));

  const fresh = makeAudioHarness();
  fresh.audio.unlock();
  fresh.audio.play(5);
  await fresh.wait(40);
  check('audio sync: a late join starts the fifth scene at the episode beginning',
    fresh.audio.current() === 'journey_02' &&
    Math.abs(fresh.findMusic('journey_02')[0].currentTime) < 0.01 &&
    fresh.findMusic('journey_02')[0].playbackRate === 1 &&
    fresh.audio.snapshot().master === false,
    fresh.audio.current() + ' / ' + String(fresh.findMusic('journey_02')[0] && fresh.findMusic('journey_02')[0].currentTime));
  fresh.audio.stop(0.1);

  const clockOnly = makeAudioHarness();
  clockOnly.audio.unlock();
  clockOnly.detachVideo();
  clockOnly.audio.play(3);
  await clockOnly.wait(40);
  const clockSync = clockOnly.audio.sync();
  check('audio sync: without a presented frame an episode still creates no master clock',
    clockOnly.audio.current() === 'journey_02' && clockSync.master === false &&
    clockOnly.findMusic('journey_02')[0].playbackRate === 1,
    JSON.stringify(clockSync));
  clockOnly.audio.stop(0.1);

  h.audio.setHold(true);
  check('audio engine: holding ducks the whole bed to 45 %',
    Math.abs(h.master().gain.value - 0.55 * 0.45) < 0.001, String(h.master().gain.value));
  h.audio.setHold(false);
  check('audio engine: releasing the hold restores the bed',
    Math.abs(h.master().gain.value - 0.55) < 0.001, String(h.master().gain.value));
  h.audio.setDepth(0.48);
  check('audio engine: the closing depth multiplies the bed',
    Math.abs(h.master().gain.value - 0.55 * 0.48) < 0.001, String(h.master().gain.value));
  h.audio.setDepth(1);

  const depthCheck = makeAudioHarness();
  depthCheck.audio.unlock();
  depthCheck.audio.play(1);
  await depthCheck.wait(40);
  depthCheck.audio.setDepth(0.48);
  depthCheck.audio.stop(0.1);
  check('audio engine: closing a session returns the depth to full',
    depthCheck.audio.snapshot().depth === 1, String(depthCheck.audio.snapshot().depth));
  const beforeStop = h.audios.filter((item) => !item.paused).length;
  h.audio.stop(4.2);
  check('audio engine: the closing fade starts from the sounding bed',
    beforeStop > 0 && h.audio.snapshot().stopped === true && h.audio.current() === '');
  await h.wait(1500);
  check('audio engine: the closing fade keeps the voices alive past one second',
    h.audios.filter((item) => !item.paused).length >= 1,
    String(h.audios.filter((item) => !item.paused).length));
  await h.wait(3000);
  check('audio engine: every voice is paused once the 4.2 s fade is over',
    h.audios.filter((item) => !item.paused).length === 0,
    String(h.audios.filter((item) => !item.paused).length));
  check('audio engine: the master lands on silence', h.master().gain.value < 0.001,
    String(h.master().gain.value));

  /* The ambience timer never arms while the flag is off, whether the picture
     is still buffering or already safe. */
  const priority = makeAudioHarness();
  priority.audio.unlock();
  priority.setVideoBuffering(true);
  priority.audio.play(1);
  await priority.wait(900);
  check('audio priority: no ambience starts while the video is still buffering',
    priority.audio.ambience() === '' &&
    priority.audios.every((item) => item.src.indexOf('/amb/') === -1),
    priority.audio.ambience());
  priority.setVideoBuffering(false);
  await priority.wait(800);
  check('audio priority: no ambience enters once the picture is safe either',
    priority.audio.ambience() === '' &&
    priority.audios.every((item) => item.src.indexOf('/amb/') === -1) &&
    priority.bus('amb').gain.value === 0,
    priority.audio.ambience());
  const warmBefore = priority.audios.length;
  priority.audio.warm(2);
  check('audio priority: warming the current episode starts no second download',
    priority.audios.length === warmBefore, String(priority.audios.length - warmBefore));
  priority.audio.warm(6);
  const warmed = priority.findMusic('journey_03')[0];
  check('audio priority: warming the next episode prepares only its metadata',
    Boolean(warmed) && warmed.preload === 'metadata' && warmed.paused === true &&
    warmed.playCalls === 0 && priority.audio.current() === 'journey_01',
    warmed ? warmed.preload + '/' + warmed.paused + '/' + warmed.playCalls : 'none');
  priority.audio.stop(0.1);

  const mute = makeAudioHarness();
  mute.audio.unlock();
  mute.audio.play(13);
  await mute.wait(40);
  mute.audio.setMuted(true);
  check('audio mute: muting silences the theme at once',
    mute.audio.current() === '' && mute.audio.snapshot().playing === false);
  check('audio mute: a gesture while muted starts nothing',
    mute.audio.play(14) === false && mute.audio.current() === '');
  mute.audio.setMuted(false);
  check('audio mute: unmuting alone starts nothing', mute.audio.current() === '');
  check('audio mute: unmuting resumes the context',
    mute.context().resumeCalls >= 1, String(mute.context().resumeCalls));
  mute.audio.play(14);
  await mute.wait(40);
  check('audio mute: the next explicit gesture returns after unmute',
    mute.audio.current() === 'journey_05',
    mute.audio.current());
  mute.audio.stop(0.1);

  const paused = makeAudioHarness();
  paused.audio.unlock();
  paused.audio.play(13);
  await paused.wait(40);
  const abyssTake = paused.findMusic('journey_05')[0];
  paused.audio.setPaused(true);
  await paused.wait(520);
  check('audio pause: pausing silences the bed', abyssTake.paused === true);
  paused.audio.setPaused(false);
  await paused.wait(50);
  check('audio pause: resuming keeps the same recording and continues it',
    paused.findMusic('journey_05').length === 1 &&
    paused.findMusic('journey_05')[0] === abyssTake &&
    abyssTake.paused === false && paused.audio.current() === 'journey_05');
  paused.audio.stop(0.1);

  const tab = makeAudioHarness();
  tab.audio.unlock();
  tab.audio.play(14);
  await tab.wait(40);
  tab.setHidden(true);
  await tab.wait(520);
  check('audio tab: a hidden tab pauses the bed',
    tab.audios.every((item) => item.paused) && tab.audio.snapshot().playing === false);
  tab.setHidden(false);
  await tab.wait(50);
  check('audio tab: returning to the tab resumes the same theme',
    tab.audio.current() === 'journey_05' && tab.audio.snapshot().playing === true);
  tab.audio.stop(0.1);

  const route = makeAudioHarness();
  route.audio.unlock();
  route.audio.play(1);
  await route.wait(40);
  route.audio.setRoute('stars');
  const routeOld = route.audios.filter((item) => item.src.indexOf('/music/') !== -1);
  check('audio route: a new route starts a fade rather than cutting the old bed',
    routeOld.length > 0 && routeOld.every((item) => !item.paused) &&
    route.audio.current() === '' && route.audio.route() === 'stars',
    routeOld.map((item) => item.src.split('/').pop() + ':' + item.paused).join(' '));
  await route.wait(320);
  check('audio route: the previous bed is paused once its fade is over',
    routeOld.every((item) => item.paused));
  route.audio.play(1);
  await route.wait(40);
  check('audio route: the stars route opens on its first episode',
    route.audio.current() === 'stars_01' &&
    route.findMusic('stars_01').length === 1 &&
    route.findMusic('stars_01')[0].loop === true &&
    route.findMusic('stars_01')[0].duration === 14,
    route.audio.current());
  await route.wait(900);
  check('audio route: the stars route also starts no bed while the flag is off',
    route.audio.ambience() === '' &&
    route.audios.every((item) => item.src.indexOf('/amb/') === -1),
    route.audio.ambience());
  route.audio.stop(0.1);

  /* Fate is a stream of single takes: a swipe never touches the music, and the
     end of a take dissolves the next random one in over 3.5 s. */
  const fate = makeAudioHarness();
  fate.audio.unlock();
  fate.audio.setRoute('fate');
  fate.audio.play(1, 'persona');
  await fate.wait(40);
  const fateFirstKey = fate.audio.current();
  const fateFirst = fate.findMusic(fateFirstKey)[0];
  fate.audio.play(2, 'shadow');
  fate.audio.play(3, 'anima_animus');
  await fate.wait(40);
  check('audio fate: a swipe changes the frame, never the take',
    fate.audio.current() === fateFirstKey && fateFirst.playCalls === 1 &&
    fateFirst.paused === false,
    fate.audio.current() + ' / ' + String(fateFirst.playCalls));
  const fateFadeFrom = fate.eventsFor(fateFirstKey, 'music').length;
  fateFirst.finish();
  await fate.wait(40);
  const fateSecondKey = fate.audio.current();
  const fateSecond = fate.findMusic(fateSecondKey)[0];
  check('audio fate: the ending take hands the stream to another random take',
    fateSecondKey !== '' && fateSecondKey !== fateFirstKey && Boolean(fateSecond) &&
    fateSecond.paused === false && fateSecond.loop === false,
    fateSecondKey + ' after ' + fateFirstKey);
  const fateFadeOut = fate.eventsFor(fateFirstKey, 'music').slice(fateFadeFrom);
  const fateFadeSpan = fateFadeOut.length ? fateFadeOut[fateFadeOut.length - 1].at - fateFadeOut[0].at : 0;
  const fateIn = fate.eventsFor(fateSecondKey, 'music');
  const fateInSpan = fateIn.length ? fateIn[fateIn.length - 1].at - fateIn[0].at : 0;
  check('audio fate: both sides of the handover run for 3.5 s',
    fateFadeOut.length >= 16 && Math.abs(fateFadeSpan - 3.5) < 0.05 &&
    fateIn.length >= 16 && Math.abs(fateInSpan - 3.5) < 0.05,
    String(fateFadeSpan) + ' / ' + String(fateInSpan));
  check('audio fate: the dissolve ramps the outgoing take to silence',
    fate.gainFor(fateFirstKey, 'music').gain.value === 0 &&
    fate.gainFor(fateSecondKey, 'music').gain.value > 0.9,
    String(fate.gainFor(fateFirstKey, 'music').gain.value));
  fate.audio.stop(0.1);

  const broken = makeAudioHarness();
  broken.audio.unlock();
  broken.audio.play(1);
  await broken.wait(40);
  const victim = broken.findMusic('journey_01')[0];
  victim.fire('error');
  check('audio retry: a media error reloads the same episode once',
    victim.loadCalls === 1 && victim.src.indexOf('journey_01_vhod.m4a') !== -1,
    String(victim.loadCalls));
  victim.fire('error');
  check('audio retry: a second error stops the retry loop',
    victim.loadCalls === 1, String(victim.loadCalls));
  broken.audio.stop(0.1);

  /* P0: play() is a promise, a refused gesture is retried from the next tap. */
  const denied = makeAudioHarness({ denyPlay: 1 });
  denied.audio.unlock();
  denied.audio.play(1);
  await denied.wait(40);
  check('audio gesture: a refused play() leaves the bed silent and remembers the gesture',
    denied.audio.current() === '' && denied.audio.snapshot().gesture === true,
    JSON.stringify(denied.audio.snapshot()));
  denied.allowPlay();
  denied.audio.unlock();
  await denied.wait(40);
  check('audio gesture: the next tap starts the same episode',
    denied.audio.current() === 'journey_01' && denied.audio.snapshot().gesture === false,
    denied.audio.current());
  denied.audio.stop(0.1);

  /* P0: fast swipes inside one episode coalesce into one load. */
  const rush = makeAudioHarness({ loadDelay: 250 });
  rush.audio.unlock();
  rush.audio.play(1);
  rush.audio.play(2);
  rush.audio.play(1);
  await rush.wait(400);
  const rushed = rush.findMusic('journey_01');
  check('audio rush: three quick swipes inside one episode own one download, not three',
    rushed.length === 1 && rushed[0].playCalls === 1 && rushed[0].loadCalls === 0 &&
    rush.audio.current() === 'journey_01',
    rushed.length + ' / ' + (rushed[0] ? rushed[0].playCalls : 'none'));
  check('audio rush: the surviving load opens on the first scene of its episode',
    Math.abs(rushed[0].currentTime) < 0.3 && rushed[0].playbackRate === 1,
    String(rushed[0].currentTime));
  rush.audio.stop(0.1);

  const back = makeAudioHarness({ loadDelay: 250 });
  back.audio.unlock();
  back.audio.play(1);
  back.audio.play(2);
  back.audio.play(1);
  await back.wait(400);
  check('audio rush: a backward swipe before the load lands still opens on episode 1',
    Math.abs(back.findMusic('journey_01')[0].currentTime) < 0.3 &&
    back.audio.current() === 'journey_01',
    String(back.findMusic('journey_01')[0].currentTime));
  back.audio.stop(0.1);

  /* Chrome returns the intrinsic value from AudioParam.value even while the
     envelope is sounding (a gain created at 0 still reads 0 after ramps). A
     swipe must re-anchor the master at the level the automation is really at,
     or the next ramp drops the bed to nearly silence. */
  const intrinsic = makeAudioHarness({ intrinsic: true });
  intrinsic.audio.unlock();
  intrinsic.audio.play(1);
  await intrinsic.wait(800);
  const intrinsicMaster = intrinsic.master();
  const stepMark = intrinsicMaster.gain.events.length;
  intrinsic.audio.play(2);
  const swipeStep = intrinsicMaster.gain.events.slice(stepMark);
  check('audio gain: a swipe inside an episode leaves the already sounding master envelope untouched',
    swipeStep.length === 0, JSON.stringify(swipeStep.slice(0, 3)));
  const holdMark = intrinsicMaster.gain.events.length;
  intrinsic.audio.setHold(true);
  const holdStep = intrinsicMaster.gain.events.slice(holdMark);
  const anchor = holdStep.filter((event) => event.type === 'set')[0];
  const swing = holdStep.filter((event) => event.type === 'linear');
  check('audio gain: a duck starts from the real sounding level, not the intrinsic 0',
    Boolean(anchor) && anchor.value > 0.5 && swing.length >= 16 &&
    swing.every((event) => event.value > 0.2),
    JSON.stringify({
      anchor: anchor ? anchor.value : null,
      lowest: swing.length ? Math.min.apply(null, swing.map((event) => event.value)) : null
    }));
  intrinsic.audio.setHold(false);
  intrinsic.audio.stop(0.1);

  const fade = makeAudioHarness();
  fade.audio.unlock();
  fade.audio.play(1);
  await fade.wait(800);
  const fadeTake = fade.findMusic('journey_01')[0];
  fade.audio.setPaused(true);
  await fade.wait(200);
  check('audio fade: the voice is not paused while its 300 ms fade is still running',
    fadeTake.paused === false);
  await fade.wait(320);
  check('audio fade: the voice pauses only after the fade reached silence',
    fadeTake.paused === true);
  fade.audio.stop(0.1);
}

/* -------------------------------------------------------------------- online */

async function head(url) {
  let last = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(8000) });
      return {
        status: response.status,
        length: Number(response.headers.get('content-length') || 0),
        type: response.headers.get('content-type') || ''
      };
    } catch (error) {
      last = error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  throw last;
}

async function rangeOne(url) {
  let last = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { Range: 'bytes=0-0', Origin: 'https://yoursanctuary.ru' },
        redirect: 'follow',
        signal: AbortSignal.timeout(8000)
      });
      // Never read a media body, including if an origin ignores Range.
      if (response.body) await response.body.cancel().catch(() => {});
      return {
        status: response.status,
        range: response.headers.get('content-range') || '',
        cors: response.headers.get('access-control-allow-origin') || ''
      };
    } catch (error) {
      last = error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  throw last;
}

const AUDIO_V2_BASE = 'https://s3.twcstorage.ru/digital-sanctuary/audio-v2/';
const AUDIO_V2_MUSIC = ['journey', 'tension', 'abyss', 'hope', 'stars_dark', 'stars_rise', 'stars_light'];
const AUDIO_V2_AMB = ['wind', 'rain', 'river', 'ocean', 'fire', 'night', 'space'];
const AUDIO_V2_STORY = ['journey_master', 'stars_master'];

async function onlineAudit() {
  const hiResCount = Boolean(PROD02) ? PROD02.filter((clip) => clip.url2160).length : 0;
  check('online: the production route exposes forty base video URLs',
    Boolean(PROD02) && PROD02.length === 20 && hiResCount <= PROD02.length,
    String(PROD02 && PROD02.length * 2 + hiResCount));
  check('online: the audio release exposes fourteen legacy masters',
    AUDIO_V2_MUSIC.length === 7 && AUDIO_V2_AMB.length === 7,
    String(AUDIO_V2_MUSIC.length + AUDIO_V2_AMB.length));
  check('online: the retained continuous story masters remain available',
    AUDIO_V2_STORY.length === 2 && AUDIO_V2_STORY.join(',') === 'journey_master,stars_master');
  check('online: the story score exposes all fourteen episode tracks',
    AUDIO_V2_EPISODES.length === 14 && new Set(AUDIO_V2_EPISODES).size === 14,
    String(AUDIO_V2_EPISODES.length));
  const jobs = [];
  PROD02.forEach((clip) => {
    jobs.push({ url: clip.url720, size: clip.size720, range: true, label: '720 ' + clip.sourceId });
    jobs.push({ url: clip.url1080, size: clip.size, range: true, label: '1080 ' + clip.sourceId });
    if (clip.url2160) {
      jobs.push({ url: clip.url2160, size: clip.size2160, range: true, label: '2160 ' + clip.sourceId });
    }
  });
  check('online: every hi-res scene carries its own size',
    PROD02.filter((clip) => clip.url2160).every((clip) => Number(clip.size2160) > 0),
    PROD02.filter((clip) => clip.url2160).map((clip) => clip.id + ':' + clip.size2160).join(','));
  // Audit both other active routes as well; deduplicate by exact URL.
  function addVideoCatalogue(label, clips) {
    clips.forEach((clip) => {
      if (clip.url720) jobs.push({ url: clip.url720, size: clip.size720, range: true, label: label + ' 720 ' + clip.id });
      if (clip.url1080 || clip.url) jobs.push({ url: clip.url1080 || clip.url, size: clip.size, range: true, label: label + ' 1080 ' + clip.id });
    });
  }
  addVideoCatalogue('stars', STARS);
  addVideoCatalogue('fate', UNIFIED);
  AUDIO_V2_MUSIC.forEach((name) => jobs.push({
    url: AUDIO_V2_BASE + 'music/' + name + '.m4a',
    min: 180000, range: true, mime: /^audio\/mp4$/,
    label: 'music ' + name
  }));
  AUDIO_V2_AMB.forEach((name) => jobs.push({
    url: AUDIO_V2_BASE + 'amb/' + name + '.m4a',
    min: 24000, range: true, mime: /^audio\/mp4$/,
    label: 'ambience ' + name
  }));
  AUDIO_V2_STORY.forEach((name) => jobs.push({
    url: AUDIO_V2_BASE + 'music/' + name + '.m4a',
    min: 3000000, range: true, mime: /^audio\/mp4$/,
    label: 'retained story master ' + name
  }));
  AUDIO_V2_EPISODES.forEach((name) => jobs.push({
    url: AUDIO_V2_BASE + 'music/story/' + name + '.m4a',
    min: 300000, range: true, mime: /^audio\/mp4$/,
    label: 'story episode ' + name
  }));

  const uniqueJobs = [...new Map(jobs.map(job => [job.url, job])).values()];
  let cursor = 0;
  const results = [];
  async function worker() {
    while (cursor < uniqueJobs.length) {
      const job = uniqueJobs[cursor];
      cursor += 1;
      try {
        const result = await head(job.url);
        if (job.range) result.range = await rangeOne(job.url);
        results.push({ job, result });
      } catch (error) {
        const cause = error && error.cause ? String(error.cause.code || error.cause.message || error.cause) : '';
        results.push({ job, error: error.message + (cause ? ' / ' + cause : '') });
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));

  results.forEach(({ job, result, error }) => {
    if (error) {
      check('online: ' + job.label + ' responds', false, error);
      return;
    }
    check('online: ' + job.label + ' is 200', result.status === 200, String(result.status));
    if (job.mime) {
      check('online: ' + job.label + ' has the expected MIME',
        job.mime.test(result.type), result.type);
    } else {
      check('online: ' + job.label + ' is media', /^(?:video|audio)\//.test(result.type), result.type);
    }
    if (job.size) check('online: ' + job.label + ' size matches', result.length === job.size, result.length + ' / ' + job.size);
    else check('online: ' + job.label + ' is not empty', result.length > (job.min || 10000), String(result.length));
    if (job.range) {
      check('online: ' + job.label + ' supports a one-byte Range',
        Boolean(result.range) && result.range.status === 206 &&
        result.range.range.indexOf('bytes 0-0/') === 0,
        result.range ? result.range.status + ' ' + result.range.range : 'none');
      check('online: ' + job.label + ' allows the site origin',
        Boolean(result.range) && /^(?:\*|https:\/\/yoursanctuary\.ru)$/.test(result.range.cors || ''),
        result.range ? result.range.cors : 'none');
    }
  });
}

/* ---------------------------------------- scene audio hand-offs (runtime) */

async function auditSceneLifecycle() {
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  const clips = state.session.clips;
  const lastScene = () => h.audioCalls[h.audioCalls.length - 1];

  function start(index) {
    h.app().showFrame(index);
    h.player.onStart(clips[index]);
  }

  start(1);
  check('scene audio: scene 2 is the rain scene', lastScene() === 2, String(lastScene()));
  start(2);
  check('scene audio: 2 → 3 passes the snow scene number', lastScene() === 3, String(lastScene()));

  const beforeStale = h.audioCalls.length;
  h.app().showFrame(5);
  h.player.onStart(clips[4]);
  check('scene audio: a late start from the old scene is ignored',
    h.audioCalls.length === beforeStale, String(h.audioCalls.length - beforeStale));

  start(16);
  check('scene audio: 17 starts the entry part', lastScene() === 17, String(lastScene()));
  start(17);
  check('scene audio: 17 → 18 hands over to the descent', lastScene() === 18, String(lastScene()));

  start(24);
  check('scene audio: 25 stays in the descent', lastScene() === 25, String(lastScene()));
  start(25);
  check('scene audio: 25 → 26 reaches the stream scene', lastScene() === 26, String(lastScene()));
  start(26);
  check('scene audio: 26 → 27 keeps the stream scene', lastScene() === 27, String(lastScene()));
  start(27);
  check('scene audio: 27 → 28 reaches the surf scene', lastScene() === 28, String(lastScene()));

  start(28);
  check('scene audio: 29 is the last descent scene', lastScene() === 29, String(lastScene()));
  start(29);
  check('scene audio: 29 → 30 nominally enters the threshold', lastScene() === 30, String(lastScene()));
  check('scene audio: the threshold tail waits for the fog', h.thresholdCalls.length === 0);
  h.player.onReady(clips[29]);
  await h.wait(30);
  check('scene audio: the fog starts the threshold tail', h.thresholdCalls.length === 0);
  start(30);
  check('scene audio: 30 → 31 returns with the emergence part', lastScene() === 31, String(lastScene()));

  start(29);
  check('scene audio: 31 → 30 returns to the threshold', lastScene() === 30, String(lastScene()));
  start(28);
  check('scene audio: 30 → 29 returns to the descent', lastScene() === 29, String(lastScene()));

  start(45);
  check('scene audio: 46 is the last emergence scene', lastScene() === 46, String(lastScene()));
  start(46);
  check('scene audio: 46 → 47 hands over to the return', lastScene() === 47, String(lastScene()));

  start(58);
  check('scene audio: 59 is the last return scene before the close', lastScene() === 59, String(lastScene()));
  start(59);
  check('scene audio: 59 → 60 reaches the final scene', lastScene() === 60, String(lastScene()));
  check('scene audio: the final scene does not stop the score early', h.stopCalls.length === 0);
  h.app().endSession();
  check('scene audio: closing the session fades for 4.5 seconds',
    h.stopCalls[h.stopCalls.length - 1] === 4.5, String(h.stopCalls[h.stopCalls.length - 1]));

  const muted = createAppHarness();
  await muted.enter();
  const mutedState = muted.state();
  const mutedClips = mutedState.session.clips;
  muted.app().toggleMute();
  check('scene audio: the mute control reaches the engine',
    muted.muteCalls[muted.muteCalls.length - 1] === true);
  const callsBefore = muted.audioCalls.length;
  muted.app().showFrame(10);
  muted.player.onStart(mutedClips[10]);
  check('scene audio: a muted gesture starts no music',
    muted.audioCalls.length === callsBefore, String(muted.audioCalls.length - callsBefore));
  muted.app().toggleMute();
  check('scene audio: the explicit unmute starts only the current scene',
    muted.audioCalls[muted.audioCalls.length - 1] === 11,
    String(muted.audioCalls[muted.audioCalls.length - 1]));
  muted.app().showFrame(11);
  muted.player.onStart(mutedClips[11]);
  check('scene audio: the next gesture after unmute follows the new scene',
    muted.audioCalls[muted.audioCalls.length - 1] === 12,
    String(muted.audioCalls[muted.audioCalls.length - 1]));
  muted.cleanup();
  h.cleanup();
}

/* ------------------------------------------------ production route (runtime) */

const PROD_CAPTIONS = [
  ["Something new was beginning there", "Там начиналось что-то новое"],
  ["The world was much bigger", "Мир оказался гораздо больше"],
  ["The unknown was calling", "Неизвестность манила за собой"],
  ["I wondered what lay ahead", "Хотелось узнать, что дальше"],
  ["Time flowed along with us", "Время текло вместе с нами"],
  ["The path slowly lost definition", "Дорога постепенно теряла очертания"],
  ["The world suddenly felt distant", "Мир вдруг стал таким далёким"],
  ["The sky no longer guided", "Небо больше не указывало путь"],
  ["And suddenly warmth returned", "И вдруг вернулось тепло"],
  ["Happiness was closer than expected", "Счастье оказалось совсем рядом"],
  ["I wanted to stay forever", "Хотелось остаться здесь навсегда"],
  ["But warmth was fading again", "Но тепло снова исчезало"],
  ["The familiar world felt strange", "Знакомый мир становился чужим"],
  ["Silence no longer brought comfort", "Тишина больше не утешала"],
  ["Every step was growing harder", "Каждый шаг давался труднее"],
  ["The world offered no shelter", "Мир больше не оберегал"],
  ["The last warmth faded away", "Последнее тепло растворялось в сумерках"],
  ["Nothing familiar lay ahead", "Впереди не осталось ничего знакомого"],
  ["Everything holding us was crumbling", "Всё, что держало, рушилось"],
  ["The world swallowed the light", "Мир поглотил последний свет"]
];

async function auditProductionRoute() {
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  const clips = state.session.clips;
  check('production: the session carries all twenty scenes',
    clips.length === 20, String(clips.length) + ' / ' + String(state.mistIndex));
  const captionMiss = PROD_CAPTIONS.findIndex((pair, index) =>
    !clips[index] || clips[index].caption_en !== pair[0] || clips[index].caption_ru !== pair[1]);
  check('production: all twenty captions follow the approved script in EN and RU',
    PROD_CAPTIONS.length === 20 && clips.length === 20 && captionMiss === -1,
    captionMiss === -1 ? '20/20 EN + RU' : 'scene ' + (captionMiss + 1));

  const renderMisses = [];
  for (const lang of ['en', 'ru']) {
    h.app().applyLanguage(lang, false);
    for (let index = 0; index < PROD_CAPTIONS.length; index += 1) {
      const expected = PROD_CAPTIONS[index][lang === 'en' ? 0 : 1];
      const resolved = h.app().captionForClip(clips[index], index, lang);
      h.app().updateCaption(clips[index], index);
      if (resolved !== expected || h.element('captionText').textContent !== expected) {
        renderMisses.push(lang + ':' + (index + 1));
      }
    }
  }
  check('production: captionForClip and updateCaption render all twenty lines in both languages',
    renderMisses.length === 0, renderMisses.length ? renderMisses.join(',') : '40/40 rendered');

  const caseOk = clips.every((clip) =>
    /^[A-ZА-ЯЁ]/.test(clip.caption_en || '') && /^[A-ZА-ЯЁ]/.test(clip.caption_ru || ''));
  check('production: every approved line opens with a capital letter', caseOk);
  const periodOk = clips.every((clip) =>
    !/[.!?]$/.test(clip.caption_en || '') && !/[.!?]$/.test(clip.caption_ru || ''));
  check('production: the approved script carries no terminal full stops', periodOk);

  h.app().applyLanguage('en', false);
  h.app().applyLanguage('ru', false);
  const ruSwitch = h.element('captionText').textContent;
  h.app().applyLanguage('en', false);
  const enSwitch = h.element('captionText').textContent;
  check('production: switching RU → EN returns the same approved line',
    ruSwitch === PROD_CAPTIONS[0][1] && enSwitch === PROD_CAPTIONS[0][0],
    ruSwitch + ' / ' + enSwitch);

  h.app().showFrame(1);
  await h.wait(10);
  fireSwipe(h, 600, 470);
  await h.wait(10);
  check('production: an upward swipe advances with the next approved caption',
    state.index === 2 && h.element('captionText').textContent === PROD_CAPTIONS[2][0],
    String(state.index) + ' / ' + h.element('captionText').textContent);
  await h.wait(340);
  fireSwipe(h, 470, 600);
  await h.wait(10);
  check('production: a downward swipe returns with the previous approved caption',
    state.index === 1 && h.element('captionText').textContent === PROD_CAPTIONS[1][0],
    String(state.index) + ' / ' + h.element('captionText').textContent);

  check('production: the final scene is Niagara', clips[19].title === 'Niagara' &&
    clips[19].is_finale === true, clips[19].title);

  h.app().showFrame(4);
  await h.wait(20);
  check('production: the fog waits for scene 5 readiness',
    !state.storyActive && h.mistState.startCalls === 0);
  h.player.onReady(clips[4]);
  await h.wait(20);
  check('production: the fog opens on scene 5',
    !state.storyActive &&
    !h.element('stage').classList.contains('is-story-active'));

  h.app().showFrame(12);
  await h.wait(20);
  check('production: scene 13 has its normal caption',
    h.element('captionText').textContent === PROD_CAPTIONS[12][0]);
  h.app().nextFrame();
  await h.wait(20);
  check('production: scene 13 can be swiped immediately', state.index === 13);
  h.app().previousFrame();
  await h.wait(20);
  check('production: scene 13 is accessible on a backward swipe', state.index === 12);

  h.app().showFrame(19);
  h.player.onStart(clips[19]);
  h.app().endSession();
  await h.wait(10);
  check('production: Niagara closes the route on the finale screen',
    state.finaleOpen === true && h.element('finale').hidden === false);
  check('production: the finale carries no two-hour timer',
    indexHtml.indexOf('finaleTimer') === -1 && h.element('finale').hidden === false);
  check('production: the finale opens with the video HUD hidden and no Telegram link',
    h.element('stage').classList.contains('is-zero-ui') && !indexHtml.includes('finaleFeedbackLink'));
  check('production: closing the route fades the episode score for 4.2 seconds',
    h.stopCalls[h.stopCalls.length - 1] === 4.2, String(h.stopCalls[h.stopCalls.length - 1]));

  h.element('restartBtn').fire('click');
  check('production: return closes the finale and opens the entry screen',
    state.finaleOpen === false && h.element('finale').hidden && !h.element('entry').hidden &&
    h.element('entryLock').hidden && !h.element('entryHead').hidden);
  h.element('entry').fire('touchstart', { touches: [{ clientX: 150, clientY: 700 }] });
  h.element('entry').fire('touchend', { changedTouches: [{ clientX: 150, clientY: 550 }] });
  check('production: a touch swipe after return opens default Freedom without a lock',
    state.inside && state.route === 'fate' && state.index === 0 && h.element('entryLock').hidden);

  const reentry = createAppHarness();
  await reentry.enter();
  reentry.app().showFrame(3);
  reentry.player.onStart(reentry.state().session.clips[3]);
  reentry.app().showFrame(4);
  reentry.player.onStart(reentry.state().session.clips[4]);
  check('production: the score receives the next scene numbers in order',
    reentry.audioCalls[reentry.audioCalls.length - 2] === 4 &&
    reentry.audioCalls[reentry.audioCalls.length - 1] === 5,
    reentry.audioCalls.slice(-2).join(','));
  reentry.app().showFrame(5);
  reentry.player.onStart(reentry.state().session.clips[5]);
  check('production: scene 6 starts the next episode',
    reentry.audioCalls[reentry.audioCalls.length - 1] === 6,
    String(reentry.audioCalls[reentry.audioCalls.length - 1]));
  reentry.cleanup();
  h.cleanup();
}

/* ------------------------------------------ mist and route at app level */

async function auditMistAudioDecoupling() {
  const h = createAppHarness();
  await h.enter();
  h.app().showFrame(4);
  h.player.onReady(h.state().session.clips[4]);
  await h.wait(20);
  h.app().nextFrame();
  check('threshold: no gesture lock', h.state().index === 5 && !h.state().storyActive);
  h.cleanup();
}
async function auditEpisodeRouteAtAppLevel() {
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  const clips = state.session.clips;
  function start(index) {
    h.app().showFrame(index);
    h.player.onStart(clips[index]);
  }
  start(3);
  start(4);
  h.player.onReady(clips[4]);
  await h.wait(20);
  h.app().nextFrame();
  await h.wait(2650);
  h.player.onStart(clips[5]);
  start(6);
  check('route app: 4 → 5 → 6 → 7 reaches the four approved scenes',
    h.audioCalls.slice(-4).join(',') === '4,5,6,7',
    h.audioCalls.slice(-4).join(','));
  check('route app: the fog transition leaves no depth call behind',
    h.depthCalls.length === 0, h.depthCalls.join(','));

  h.app().showFrame(15);
  h.player.onStart(clips[15]);
  h.app().showFrame(16);
  h.player.onStart(clips[16]);
  h.app().showFrame(17);
  h.player.onStart(clips[17]);
  h.app().showFrame(18);
  h.player.onStart(clips[18]);
  h.app().showFrame(19);
  h.player.onStart(clips[19]);
  check('route app: 16 → 17 → 18 → 19 → 20 reaches every scene',
    h.audioCalls.slice(-5).join(',') === '16,17,18,19,20',
    h.audioCalls.slice(-5).join(','));
  const sceneTwenty = h.audioCalls.length;
  h.player.onStart(clips[19]);
  h.player.onStart(clips[19]);
  check('route app: repeated starts on scene 20 request nothing new',
    h.audioCalls.length === sceneTwenty, String(h.audioCalls.length - sceneTwenty));
  check('route app: the story episodes stay at unity through scenes 18-20',
    h.depthCalls.join(',') === '', h.depthCalls.join(','));

  h.app().endSession();
  await h.wait(20);
  const afterExit = {
    audio: h.audioCalls.length,
    depth: h.depthCalls.length,
    stop: h.stopCalls.length
  };
  check('route app: the finale fades the score for 4.2 s',
    h.stopCalls[h.stopCalls.length - 1] === 4.2,
    String(h.stopCalls[h.stopCalls.length - 1]));
  h.player.onStart(clips[19]);
  h.app().resumeRuntime();
  await h.wait(30);
  check('route app: after the finale the score never starts again',
    h.audioCalls.length === afterExit.audio &&
    h.stopCalls.length === afterExit.stop &&
    h.depthCalls.length === afterExit.depth);
  h.cleanup();

  const controls = createAppHarness();
  await controls.enter();
  const controlClips = controls.state().session.clips;
  controls.app().showFrame(16);
  controls.player.onStart(controlClips[16]);
  controls.app().setPaused(true);
  check('route app: pause is the user command that stops the score',
    controls.pauseCalls[controls.pauseCalls.length - 1] === true);
  controls.app().setPaused(false);
  check('route app: resume is the user command that restarts the score',
    controls.resumeCalls.length === 1);
  controls.app().toggleMute();
  check('route app: mute reaches the audio engine',
    controls.muteCalls[controls.muteCalls.length - 1] === true);
  const mutedCalls = controls.audioCalls.length;
  controls.app().showFrame(17);
  controls.player.onStart(controlClips[17]);
  check('route app: a muted start requests no music',
    controls.audioCalls.length === mutedCalls);
  controls.app().toggleMute();
  check('route app: unmute starts only the current scene',
    controls.audioCalls[controls.audioCalls.length - 1] === 18,
    String(controls.audioCalls[controls.audioCalls.length - 1]));
  const depthBeforeHide = controls.depthCalls.length;
  controls.setHidden(true);
  controls.setHidden(false);
  await controls.wait(20);
  check('route app: hiding and restoring the tab does not change depth',
    controls.depthCalls.length === depthBeforeHide, controls.depthCalls.join(','));
  controls.cleanup();
}

/* ------------------------------------- production walk, exits and gestures */

async function auditProductionWalk() {
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  const clips = state.session.clips;
  const errors = [];
  h.player.onError = (clip) => errors.push(clip);
  let forwardMiss = -1;
  for (let index = 0; index < 20; index += 1) {
    h.app().showFrame(index);
    h.player.onStart(clips[index]);
    if (index !== 4) h.player.onReady(clips[index]);
    await h.wait(4);
    if (state.index !== index) forwardMiss = index;
  }
  check('walk: all twenty production positions open forward', forwardMiss === -1, String(forwardMiss));
  check('walk: every confirmed start asks the score for its own scene',
    h.audioCalls.slice(-20).join(',') === Array.from({ length: 20 }, (_, i) => i + 1).join(','),
    h.audioCalls.slice(-20).join(','));
  
  state.storyActive = false;
  h.element('stage').classList.remove('is-story-active');
  let backMiss = -1;
  for (let index = 19; index >= 0; index -= 1) {
    h.app().showFrame(index);
    await h.wait(2);
    if (state.index !== index) backMiss = index;
  }
  check('walk: all twenty production positions return backward', backMiss === -1, String(backMiss));
  check('walk: the stubbed route never raises a frame error', errors.length === 0, String(errors.length));
  h.cleanup();
}

async function auditRouteSegments() {
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  const clips = state.session.clips;

  h.app().showFrame(1);
  state.frameStartedAt = Date.now() - 5000;
  await h.wait(4);
  h.app().nextFrame();
  check('route: 02 → 03 advances', state.index === 2, String(state.index));
  check('route: an ordinary 02 → 03 transition uses 750 ms',
    h.lastShow().options && h.lastShow().options.fadeMs === 750,
    String(h.lastShow().options && h.lastShow().options.fadeMs));
  h.app().previousFrame();
  check('route: 03 → 02 returns', state.index === 1, String(state.index));
  check('route: an ordinary 03 → 02 return uses 750 ms',
    h.lastShow().options && h.lastShow().options.fadeMs === 750,
    String(h.lastShow().options && h.lastShow().options.fadeMs));
  h.app().nextFrame();
  h.app().nextFrame();
  check('route: 03 → 04 advances', state.index === 3, String(state.index));
  h.app().previousFrame();
  check('route: 04 → 03 returns during a fast direction change', state.index === 2, String(state.index));
  h.app().nextFrame();

  h.app().showFrame(3);
  state.frameStartedAt = Date.now() - 5000;
  await h.wait(4);
  h.app().nextFrame();
  check('route: 04 → 05 reaches the interactive fog', state.index === 4, String(state.index));
  check('route: 04 → 05 uses the ordinary 750 ms transition',
    h.lastShow().options && h.lastShow().options.fadeMs === 750,
    String(h.lastShow().options && h.lastShow().options.fadeMs));
  h.player.onReady(clips[4]);
  await h.wait(20);
  check('route: the fog opens only on the ready frame', h.mistState.startCalls === 0);
  h.app().nextFrame();
  await h.wait(2660);
  check('route: clearing the fog advances to 06', state.index === 5, String(state.index));
  h.app().previousFrame();
  await h.wait(10);
  h.player.onStart(clips[4]);
  check('route: 06 → 05 returns without reopening the fog',
    state.index === 4 && h.mistState.startCalls === 0, String(h.mistState.startCalls));

  h.app().showFrame(11);
  h.app().nextFrame();
  check('route: 12 → 13 reaches the rain film', state.index === 12, String(state.index));
  h.app().nextFrame();
  check('route: 13 → 14 advances', state.index === 13, String(state.index));
  h.app().previousFrame();
  check('route: 14 → 13 returns', state.index === 12, String(state.index));
  h.app().previousFrame();
  check('route: 13 → 12 returns', state.index === 11, String(state.index));

  h.app().showFrame(12);
  await h.wait(4);
  const beforeTapShows = h.showCalls.length;
  fireTap(h, 195, 500);
  await h.wait(4);
  check('route: a tap on scene 13 only reveals controls and never mounts drops',
    state.index === 12 && h.showCalls.length === beforeTapShows &&
    h.element('stage').classList.contains('is-controls-visible'));

  h.app().showFrame(15);
  state.frameStartedAt = Date.now() - 5000;
  h.app().nextFrame();
  check('route: 16 → 17 advances', state.index === 16, String(state.index));
  check('route: an ordinary 16 → 17 transition uses 750 ms',
    h.lastShow().options && h.lastShow().options.fadeMs === 750,
    String(h.lastShow().options && h.lastShow().options.fadeMs));
  h.app().previousFrame();
  check('route: 17 → 16 returns', state.index === 15, String(state.index));
  check('route: an ordinary 17 → 16 return uses 750 ms',
    h.lastShow().options && h.lastShow().options.fadeMs === 750,
    String(h.lastShow().options && h.lastShow().options.fadeMs));
  h.app().nextFrame();

  h.app().showFrame(18);
  state.frameStartedAt = Date.now() - 5000;
  h.app().nextFrame();
  check('route: 19 → 20 advances into the final scene', state.index === 19, String(state.index));
  check('route: 19 → 20 keeps its longer 900 ms final blend',
    h.lastShow().options && h.lastShow().options.fadeMs === 900,
    String(h.lastShow().options && h.lastShow().options.fadeMs));
  h.player.onStart(clips[19]);
  h.app().nextFrame();
  await h.wait(10);
  check('route: 20 → finale holds the last frame on the Return screen',
    state.finaleOpen === true && h.element('finale').hidden === false);
  h.element('restartBtn').fire('click');
  check('route: Return restores the entrance and focuses the compass',
    state.finaleOpen === false && !h.element('entry').hidden &&
    h.focused().indexOf(h.element('fateBtn')) !== -1);
  check('route: Return keeps the journey entrance open without the fate door lock',
    state.locked === false && h.element('entryLock').hidden === true &&
    !h.storage.has('sanctuary.fate.door.until'));
  h.cleanup();

  const last = createAppHarness();
  await last.enter();
  const lastState = last.state();
  last.app().showFrame(19);
  last.player.onStart(lastState.session.clips[19]);
  last.player.onError(lastState.session.clips[19]);
  await last.wait(20);
  check('route: a failed Niagara keeps the session open instead of a successful finale',
    lastState.errorOpen === true && lastState.finaleOpen === false &&
    lastState.completed === false && last.element('sceneError').hidden === false);
  last.element('sceneSkipBtn').fire('click');
  await last.wait(20);
  check('route: skipping the failed finale closes without the door lock',
    lastState.inside === false && lastState.finaleOpen === false &&
    lastState.locked === false && lastState.completed === false &&
    !last.storage.has('sanctuary.door.until') && !last.element('entry').hidden);
  last.cleanup();
}

async function auditFateRoute() {
  const h = createAppHarness({ fullscreen: true });
  const state = h.state();
  h.element('fateBtn').fire('click');
  await h.wait(30);
  const clips = state.session && state.session.clips ? state.session.clips : [];
  check('fate: the fate action starts its own sixty-scene session',
    state.route === 'fate' && state.session.route === 'fate' &&
    clips.length === 60,
    [state.route, clips.length, state.mistIndex].join(' / '));

  const sourceKeys = clips.map((clip) => sourceKey(clip));
  check('fate: sixty original source ids are unique',
    sourceKeys.length === 60 && new Set(sourceKeys).size === 60,
    String(new Set(sourceKeys).size));
  const firstCircle = clips.slice(0, 30).map((clip) => sourceKey(clip));
  const secondCircle = clips.slice(30).map((clip) => sourceKey(clip));
  check('fate: the second circle never repeats a first-circle source',
    secondCircle.every((key) => firstCircle.indexOf(key) === -1));
  const boundary = clips[29];
  check('fate: scene 30 is a forest or fog source',
    Boolean(boundary) && (boundary.soundCategory === 'fog' || boundary.soundCategory === 'rain'));

  const first = clips[0];
  h.player.onReady(first);
  h.app().showFrame(1);
  h.player.onStart(clips[1]);
  check('fate audio: the incoming cue waits for a presented frame', h.audioCalls.join(',') === '1');
  h.player.onReady(clips[1]);
  check('fate audio: the presented frame starts its cue once', h.audioCalls.join(',') === '1,2');
  check('fate audio: every cue carries the archetype of its clip',
    h.audioArchetypes.length === 2 &&
    h.audioArchetypes[0] === clips[0].archetype &&
    h.audioArchetypes[1] === clips[1].archetype,
    h.audioArchetypes.join(','));
  await h.wait(820);
  check('fate: the home dissolves after the first ready frame', h.element('entry').hidden === true);
  check('fate: the random route renders no caption and no scene line',
    h.element('captionText').textContent === '' &&
    !h.element('caption').classList.contains('is-visible') &&
    h.element('stageSceneMeta').textContent === '');

  h.app().showFrame(28);
  h.app().nextFrame();
  await h.wait(20);
  check('fate: scene 30 waits for its fog frame',
    state.index === 29 && !state.storyActive && state.storyActive === false);
  h.player.onReady(clips[29]);
  await h.wait(30);
  check('fate: the fog opens once scene 30 is ready',
    !state.storyActive);
  h.app().nextFrame();
  await h.wait(3300);
  check('fate: scene 31 opens story choice', state.index === 29 && state.storyActive && h.element('storyChoice').hidden === false);
  check('fate: both story choices are localized', (state.lang === 'ru' ? h.element('chooseJourneyTitle').textContent === 'Путь' && h.element('chooseStarsTitle').textContent === 'К звёздам' : h.element('chooseJourneyTitle').textContent === 'Journey' && h.element('chooseStarsTitle').textContent === 'To the stars'));
  check('fate: the story cards describe their duration and direction',
    h.element('chooseJourneyMeta').textContent.indexOf('2') === 0 &&
    h.element('chooseStarsMeta').textContent.indexOf('2') === 0);
  check('fate: the stay-in-the-flow option is localized',
    h.element('continueFlow').textContent === (state.lang === 'ru' ? 'Остаться в потоке' : 'Stay in the flow'));
  check('fate: no overlapping whisper', state.fate.whisperShown === false && h.element('fateWhisper').hidden === true);
  check('fate: idle timer stops during choice', !state.fate.idleTimer);
  h.app().nextFrame();
  check('fate: swipe cannot bypass choice', state.index === 29 && state.storyActive);
  const audioBeforeContinue = h.audioCalls.length;
  const routesBeforeContinue = h.routeCalls.length;
  const stopsBeforeContinue = h.stopCalls.length;
  h.element('continueFlow').fire('click');
  await h.wait(30);
  check('fate: staying in the flow closes the choice and shows scene 31',
    state.storyActive === false && h.element('storyChoice').hidden === true && state.index === 30);
  check('fate: staying in the flow keeps the random route and never stops the score',
    state.route === 'fate' && h.routeCalls.length === routesBeforeContinue && h.stopCalls.length === stopsBeforeContinue);
  h.player.onReady(state.session.clips[30]);
  check('fate: scene 31 continues the random score without a restart',
    h.audioCalls.length === audioBeforeContinue + 1 && Number(h.audioCalls[h.audioCalls.length - 1]) === 31);

  const order = state.session.clips.map((clip) => clip.id);
  h.app().showFrame(40);
  h.app().previousFrame();
  h.app().nextFrame();
  check('fate: a shown order stays stable across back and forward',
    state.index === 40 && state.session.clips.map((clip) => clip.id).join('|') === order.join('|'));

  h.app().showFrame(59);
  h.app().endSession();
  check('fate: the finale restores the personal phrase and the four-by-five card',
    state.finaleOpen === true && h.element('fateFinale').hidden === false &&
    h.element('fateFinalePhrase').textContent.length > 0 &&
    h.element('fateCardNumber').textContent.indexOf('F-') !== -1);
  check('fate: completing the route writes no countdown',
    state.locked === false && !h.storage.has('sanctuary.fate.door.until') &&
    !h.storage.has('sanctuary.door.until'));

  // No visible Return. System Back remains the normal way to leave.
  h.back();
  await h.wait(20);
  check('fate: system Back shows home with Freedom available',
    !h.element('entry').hidden && h.state().locked === false &&
    h.element('fateLock').hidden === true && h.element('journeyBtn').hidden === false);
  check('fate: returning focuses the action that opened the session',
    h.focused().indexOf(h.element('fateBtn')) !== -1);
  h.element('fateBtn').fire('click');
  await h.wait(20);
  check('fate: another fate session can open immediately',
    h.state().inside === true && h.state().route === 'fate');
  h.app().abortSession('exit');
  h.element('journeyBtn').fire('click');
  await h.wait(30);
  check('fate: the journey action still opens after a completed fate session',
    h.state().inside === true && h.state().route === 'journey' &&
    h.state().session.clips.length === 20);
  h.cleanup();

  const failed = createAppHarness({ manualEntryReady: true });
  await failed.wait(20);
  const failedClip = failed.state().session.clips[0];
  failed.player.onError(failedClip);
  await failed.wait(20);
  check('fate: a failed first frame opens the scene error instead of a second home',
    failed.state().inside === true && failed.state().errorOpen === true &&
    failed.element('entry').hidden === true &&
    failed.element('sceneError').hidden === false &&
    !failed.element('sceneRetryBtn').disabled && failed.audioCalls.length === 0);
  failed.cleanup();

  const fogExit = createAppHarness();
  await fogExit.wait(20);
  fogExit.app().showFrame(29);
  await fogExit.wait(20);
  fogExit.player.onReady(fogExit.state().session.clips[29]);
  await fogExit.wait(30);
  check('fate: the session remains closable while the fog is clearing',
    !fogExit.state().storyActive && fogExit.mistState.startCalls === 0);
  fogExit.key('Escape');
  await fogExit.wait(20);
  check('fate: Escape during the fog stops the fog, the timers and the session',
    fogExit.state().inside === false && fogExit.state().storyActive === false &&
    fogExit.mistState.active === false && !fogExit.element('entry').hidden);
  fogExit.cleanup();

  const back = createAppHarness();
  await back.wait(20);
  back.back();
  await back.wait(20);
  check('fate: the system Back leaves the fate session and shows the home',
    back.state().inside === false && !back.element('entry').hidden);
  back.cleanup();

  check('fate: the historical Trickster pulse is restored',
  /is-prick/.test(appSource) && /\.stage\.is-prick \.video-slots \{[\s\S]*?opacity: 0\.82;/.test(styleSource));
check('fate: the saved card is a four-by-five canvas with a session number',
    /id="fateCard" width="1080" height="1350"/.test(indexHtml) &&
    /\.fate-card \{[\s\S]*?aspect-ratio: 4 \/ 5;/.test(styleSource) &&
    /fateCardNumber/.test(indexHtml) && /fateCardNumber/.test(appSource));
}

async function auditExitPaths() {
  const h = createAppHarness({ search: '?route=journey' });
  await h.enter();
  const state = h.state();
  check('exit: entry pushes one history entry', h.history.pushes === 1, String(h.history.pushes));
  h.key('Escape');
  await h.wait(20);
  check('exit: the safe close action closes the session and shows the entrance',
    state.inside === false && state.finaleOpen === false && !h.element('entry').hidden);
  check('exit: exiting never locks the door or marks completion',
    state.locked === false && state.completed === false &&
    !h.storage.has('sanctuary.door.until'));
  check('exit: focus returns to the entrance compass',
    h.focused().indexOf(h.element('fateBtn')) !== -1);
  check('exit: the pushed history entry is consumed once',
    h.history.backs === 1, String(h.history.backs));
  check('exit: the score fades over 1.2 s instead of stopping dead',
    h.stopCalls[h.stopCalls.length - 1] === 1.2,
    String(h.stopCalls[h.stopCalls.length - 1]));
  h.cleanup();

  const back = createAppHarness();
  await back.enter();
  back.app().showFrame(4);
  await back.wait(10);
  back.player.onReady(back.state().session.clips[4]);
  await back.wait(20);
  check('back: the fog is active before the system Back', back.state().storyActive === false);
  back.back();
  await back.wait(20);
  check('back: the system Back closes the session even during the fog',
    back.state().inside === false && back.state().storyActive === false &&
    back.mistState.active === false && !back.element('entry').hidden);

  const mistExit = createAppHarness({ search: '?route=journey' });
  await mistExit.enter();
  mistExit.app().showFrame(4);
  await mistExit.wait(10);
  mistExit.player.onReady(mistExit.state().session.clips[4]);
  await mistExit.wait(20);
  mistExit.key('Escape');
  await mistExit.wait(20);
  check('exit: the safe close action also closes the session during the fog',
    mistExit.state().inside === false && mistExit.state().storyActive === false &&
    mistExit.mistState.active === false && !mistExit.element('entry').hidden);
  mistExit.cleanup();
  check('back: focus returns to the entrance after the system Back',
    back.focused().indexOf(back.element('fateBtn')) !== -1);
  back.cleanup();

  const hidden = createAppHarness();
  await hidden.enter();
  hidden.setHidden(true);
  hidden.setHidden(false);
  await hidden.wait(20);
  check('background: hiding the tab does not close the session',
    hidden.state().inside === true && hidden.state().index === 0);
  hidden.cleanup();

  const gesture = createAppHarness();
  await gesture.enter();
  const stage = gesture.element('stage');
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 1 }] });
  stage.fire('touchcancel', { touches: [] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 480, identifier: 1 }] });
  await gesture.wait(10);
  check('gesture: a cancelled touch never turns the page',
    gesture.state().index === 0, String(gesture.state().index));
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 2 }] });
  await gesture.wait(16);
  stage.fire('touchstart', { touches: [
    { clientX: 195, clientY: 640, identifier: 2 },
    { clientX: 195, clientY: 620, identifier: 3 }
  ] });
  stage.fire('touchmove', { touches: [
    { clientX: 195, clientY: 620, identifier: 2 },
    { clientX: 195, clientY: 610, identifier: 3 }
  ] });
  stage.fire('touchcancel', { touches: [{ clientX: 195, clientY: 620, identifier: 2 }] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 610, identifier: 3 }] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 480, identifier: 2 }] });
  await gesture.wait(10);
  check('gesture: a second finger cancels the active swipe, as in v211',
    gesture.state().index === 0, String(gesture.state().index));
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 4 }] });
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 610, identifier: 4 }] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 470, identifier: 4 }] });
  await gesture.wait(10);
  check('gesture: a clean swipe still works after a multi-touch gesture',
    gesture.state().index === 1, String(gesture.state().index));
  await gesture.wait(340);
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 600, identifier: 5 }] });
  await gesture.wait(16);
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 580, identifier: 5 }] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 568, identifier: 5 }] });
  await gesture.wait(10);
  check('gesture: a short fast flick stays below the v211 42 px threshold',
    gesture.state().index === 1, String(gesture.state().index));
  gesture.cleanup();
}

async function auditEntranceRetry() {
  const h = createAppHarness({ manualEntryReady: true });
  await h.enter();
  h.player.onError(h.state().session.clips[0]);
  await h.wait(20);
  check('entrance retry: a failed first frame keeps an explicit retry affordance',
    h.state().inside === false && h.state().entryError === true &&
    !h.element('entryNote').hidden &&
    h.element('entryNote').textContent.length > 0 &&
    !h.element('journeyBtn').disabled);
  check('entrance retry: focus moves to the compass on failure',
    h.focused().indexOf(h.element('fateBtn')) !== -1);
  h.element('journeyBtn').fire('click');
  await h.wait(20);
  check('entrance retry: the compass starts another attempt', h.state().inside === true);
  h.cleanup();

  const still = createAppHarness({ manualEntryReady: true });
  await still.enter();
  still.player.onError(still.state().session.clips[0]);
  await still.wait(10);
  check('entrance retry: the home remains available after the failure',
    still.state().inside === false && still.element('journeyBtn').hidden === false);
  still.cleanup();
}

/* -------------------------------------------- slow network and play refusal */

async function auditNetworkResilience() {
  const first = sceneClip('slow-01');
  const slow = createPlaybackHarness();
  const starts = [];
  slow.ok(first.url1080, 2800, 4, { progressEvery: 120, chunk: 180000 });
  slow.ok(first.url720, 30);
  slow.player.onStart = (clip) => starts.push(clip);
  slow.player.show(first);
  await slow.wait(2100);
  check('slow network: a progressing 1080 is not thrown away for 720',
    slow.player.level() === '1080' && starts.length === 0 &&
    slow.current() === null,
    slow.player.level() + ' / ' + String(starts.length));
  await slow.wait(900);
  check('slow network: the progressing 1080 starts when it is ready',
    starts.length === 1 && slow.current() !== null &&
    slow.current().getAttribute('src') === first.url1080,
    slow.current() ? slow.current().getAttribute('src') : 'none');
  slow.cleanup();

  const wifi = createPlaybackHarness();
  wifi.ok(first.url1080, 3000, 4);
  wifi.ok(first.url720, 30);
  wifi.player.show(first);
  await wifi.wait(3300);
  check('Wi-Fi: delayed HD first frame remains 1080 without a buffer progress event',
    wifi.current() !== null && wifi.current().getAttribute('src') === first.url1080 && wifi.player.level() === '1080');
  wifi.cleanup();

  const dry = createPlaybackHarness();
  dry.ok(first.url1080, 9000, 4);
  dry.ok(first.url720, 30);
  dry.player.show(first);
  await dry.wait(6800);
  check('slow network: a silent 1080 falls back to the 720 source',
    dry.current() !== null && dry.current().getAttribute('src') === first.url720 &&
    dry.player.level() === '720',
    dry.current() ? dry.current().getAttribute('src') : 'none');
  dry.cleanup();

  const slowFallback = createPlaybackHarness();
  slowFallback.fail(first.url1080, 5);
  slowFallback.ok(first.url720, 2800);
  slowFallback.player.show(first);
  await slowFallback.wait(3100);
  check('slow network: 720p can deliver its first frame after a slow initial response',
    slowFallback.current() !== null && slowFallback.current().getAttribute('src') === first.url720);
  slowFallback.cleanup();

  const blocked = createPlaybackHarness();
  const denial = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
  blocked.videos.playerCurrent.play = () => Promise.reject(denial);
  blocked.videos.playerNext.play = () => Promise.reject(denial);
  const blockedErrors = [];
  blocked.player.onError = (clip) => blockedErrors.push(clip);
  blocked.player.show(first);
  await blocked.wait(80);
  check('play refusal: a blocked play() surfaces as a scene error',
    blockedErrors.length === 1 && blockedErrors[0] === first,
    String(blockedErrors.length));
  blocked.cleanup();

  const reuse = createPlaybackHarness();
  const a = sceneClip('reuse-a');
  const b = sceneClip('reuse-b');
  const c = sceneClip('reuse-c');
  reuse.ok(a.url1080, 8);
  reuse.ok(b.url1080, 8);
  reuse.ok(c.url1080, 900);
  reuse.player.show(a);
  await reuse.wait(40);
  reuse.player.show(b);
  await reuse.wait(60);
  reuse.player.show(c);
  await reuse.wait(450);
  const spare = reuse.player.active() === reuse.videos.playerCurrent
    ? reuse.videos.playerNext : reuse.videos.playerCurrent;
  check('stale pause: a reused slot is not paused by an older handoff timer',
    spare.paused === false, String(spare.paused));
  await reuse.wait(600);
  check('stale pause: the last selected scene still wins',
    reuse.current() !== null && reuse.current().getAttribute('src') === c.url1080,
    reuse.current() ? reuse.current().getAttribute('src') : 'none');
  reuse.cleanup();
}

/* ------------------------------------------------- shell and frame hygiene */

async function auditShellHygiene() {
  const videoCss = (styleSource.match(/\.player-video \{([\s\S]*?)\}/) || [])[1] || '';
  check('video: static atmospheric tint avoids per-frame video filters',
    videoCss.length > 0 && /filter: none/.test(videoCss) && /\.video-slots::after\s*\{[^}]*background:linear-gradient/.test(styleSource) &&
    !/backdrop-filter:/.test(videoCss) && !/mix-blend-mode:/.test(videoCss));

  const p = createPlaybackHarness();
  const a = sceneClip('reuse-colour-a');
  const b = sceneClip('reuse-colour-b');
  p.ok(a.url1080, 8);
  p.ok(b.url1080, 8);
  p.player.show(a);
  await p.wait(120);
  p.current().currentTime = 3.4;
  p.player.show(b);
  await p.wait(120);
  p.player.show(a);
  await p.wait(100);
  check('video: a reused slot restarts the frame at zero for a different scene',
    p.current() !== null && p.current().getAttribute('src') === a.url1080 &&
    p.current().currentTime === 0,
    p.current() ? String(p.current().currentTime) : 'none');
  p.cleanup();

  const deep = createAppHarness({ search: '?app=1' });
  check('app: ?app=1 opens the feed directly without the entrance, onboarding or install UI',
    deep.state().inside === true && deep.element('entry').hidden === true &&
    deep.document.getElementById('onboarding') === null &&
    deep.document.getElementById('installBanner') === null &&
    deep.document.getElementById('installSheetLayer') === null &&
    deep.showCalls.length === 1);
  deep.cleanup();

  const update = createAppHarness();
  await update.enter();
  update.state().swUpdatePending = true;
  update.app().resumeRuntime();
  await update.wait(20);
  check('update: a waiting shell never reloads an open session',
    update.reloads() === 0 && update.state().inside === true,
    String(update.reloads()));
  update.app().abortSession('update');
  await update.wait(20);
  check('update: the waiting shell reloads only after the session closes',
    update.reloads() === 1, String(update.reloads()));
  update.cleanup();
}

/* ------------------------------------------- share and route-aware audio */

async function auditShareAndRouteAudio() {
  const fate = createAppHarness();
  check('route audio: a direct entry opens the Fate route',
    fate.state().inside === true && fate.state().route === 'fate');
  const fateButton = fate.element('stageAudioBtn');
  check('route audio: Fate labels the existing control as the track switch',
    fateButton.classList.contains('is-next-track') &&
    !fateButton.classList.contains('is-muted') &&
    fateButton.getAttribute('data-action') === 'next-track' &&
    fateButton.getAttribute('aria-label') === 'Сменить музыку');
  const fateMutesBefore = fate.muteCalls.length;
  fateButton.fire('click');
  check('route audio: in Fate the button asks for the next track and never mutes',
    fate.nextFateCalls.length === 1 && fate.muteCalls.length === fateMutesBefore &&
    fate.state().muted === false && !fateButton.classList.contains('is-muted'));
  fate.cleanup();

  const mutedFate = createAppHarness({ storage: { 'sanctuary.muted': '1' } });
  check('route audio: a saved mute still survives the Fate entry',
    mutedFate.state().muted === true);
  const mutedButton = mutedFate.element('stageAudioBtn');
  const mutedMutesBefore = mutedFate.muteCalls.length;
  mutedButton.fire('click');
  check('route audio: the Fate control never toggles the saved mute',
    mutedFate.nextFateCalls.length === 1 && mutedFate.muteCalls.length === mutedMutesBefore &&
    mutedFate.state().muted === true && !mutedButton.classList.contains('is-muted') &&
    mutedButton.getAttribute('aria-label') === 'Сменить музыку');
  mutedFate.cleanup();

  const journey = createAppHarness({ search: '?route=journey' });
  check('route audio: a story entry opens the Journey route',
    journey.state().inside === true && journey.state().route === 'journey');
  const journeyButton = journey.element('stageAudioBtn');
  check('route audio: Journey labels the control as the mute toggle',
    !journeyButton.classList.contains('is-next-track') &&
    journeyButton.getAttribute('data-action') === 'mute' &&
    journeyButton.getAttribute('aria-label') === 'Выключить музыку');
  journeyButton.fire('click');
  check('route audio: Journey mutes through the audio engine',
    journey.state().muted === true &&
    journey.muteCalls[journey.muteCalls.length - 1] === true &&
    journey.nextFateCalls.length === 0 && journeyButton.classList.contains('is-muted') &&
    journeyButton.getAttribute('aria-label') === 'Включить музыку');
  journeyButton.fire('click');
  check('route audio: the same Journey control unmutes',
    journey.state().muted === false &&
    journey.muteCalls[journey.muteCalls.length - 1] === false &&
    !journeyButton.classList.contains('is-muted') &&
    journeyButton.getAttribute('aria-label') === 'Выключить музыку');
  journey.cleanup();

  const stars = createAppHarness({ search: '?route=stars' });
  stars.element('stageAudioBtn').fire('click');
  check('route audio: Stars keeps the mute toggle',
    stars.state().route === 'stars' && stars.state().muted === true &&
    stars.muteCalls[stars.muteCalls.length - 1] === true &&
    stars.nextFateCalls.length === 0 &&
    !stars.element('stageAudioBtn').classList.contains('is-next-track'));
  stars.cleanup();

  const sharePayloads = [];
  const shared = createAppHarness({
    search: '?route=journey',
    share(payload) { sharePayloads.push(payload); return Promise.resolve(); }
  });
  const sceneBeforeShare = shared.state().index;
  shared.element('stageShareBtn').fire('click');
  await shared.wait(30);
  check('share: the system sheet receives the title, text and canonical link',
    sharePayloads.length === 1 && sharePayloads[0].title === 'Твое пространство' &&
    sharePayloads[0].text === 'Тишина, в которую можно войти свайпом.' &&
    sharePayloads[0].url === 'https://yoursanctuary.ru/?app=1',
    JSON.stringify(sharePayloads));
  check('share: a completed system share leaves no copied-link notice',
    shared.element('stageShareNote').hidden === true);
  check('share: sharing never changes the scene or the route',
    shared.state().index === sceneBeforeShare && shared.state().route === 'journey');
  shared.cleanup();

  const copied = [];
  const cancelled = createAppHarness({
    search: '?route=journey',
    share() { return Promise.reject(new Error('cancel')); },
    clipboard: { writeText(text) { copied.push(text); return Promise.resolve(); } }
  });
  cancelled.element('stageShareBtn').fire('click');
  await cancelled.wait(30);
  check('share: a cancelled or failed system share copies the canonical link',
    copied.length === 1 && copied[0] === 'https://yoursanctuary.ru/?app=1',
    JSON.stringify(copied));
  check('share: the fallback shows the copied-link notice',
    cancelled.element('stageShareNote').hidden === false &&
    cancelled.element('stageShareNote').textContent === 'Ссылка скопирована');
  cancelled.cleanup();

  const copiedNoShare = [];
  const noShare = createAppHarness({
    search: '?route=journey',
    clipboard: { writeText(text) { copiedNoShare.push(text); return Promise.resolve(); } }
  });
  noShare.element('stageShareBtn').fire('click');
  await noShare.wait(30);
  check('share: without navigator.share the link goes to the clipboard with the same notice',
    copiedNoShare.length === 1 && copiedNoShare[0] === 'https://yoursanctuary.ru/?app=1' &&
    noShare.element('stageShareNote').hidden === false &&
    noShare.element('stageShareNote').textContent === 'Ссылка скопирована');
  noShare.cleanup();
}

/* ---------------------------------------------------------------- keyboard */

async function auditKeyboard() {
  const h = createAppHarness();
  h.key('Enter');
  await h.wait(20);
  check('keyboard: Enter opens the session from the entrance',
    h.state().inside === true && h.state().index === 0);
  h.player.onReady(h.state().session.clips[0]);
  await h.wait(20);
  h.key('ArrowDown');
  await h.wait(10);
  check('keyboard: ArrowDown advances one scene', h.state().index === 1, String(h.state().index));
  h.key('ArrowUp');
  await h.wait(10);
  check('keyboard: ArrowUp returns one scene', h.state().index === 0, String(h.state().index));
  const mutesBeforeFateKey = h.muteCalls.length;
  h.key('m');
  check('keyboard: M follows the Fate rule and asks for the next track',
    h.nextFateCalls.length === 1 && h.muteCalls.length === mutesBeforeFateKey);
  const storyKeys = createAppHarness({ search: '?route=journey' });
  storyKeys.player.onReady(storyKeys.state().session.clips[0]);
  storyKeys.key('m');
  check('keyboard: M in a story route still mutes the score',
    storyKeys.muteCalls[storyKeys.muteCalls.length - 1] === true &&
    storyKeys.nextFateCalls.length === 0);
  storyKeys.cleanup();
  h.key(' ');
  check('keyboard: Space pauses the session',
    h.pauseCalls[h.pauseCalls.length - 1] === true);
  h.key('Escape');
  await h.wait(20);
  check('keyboard: Escape leaves the session and focuses the entrance',
    h.state().inside === false && h.focused().indexOf(h.element('fateBtn')) !== -1);
  h.cleanup();
}

/* --------------------------------------------- service worker (runtime) */

function createServiceWorkerHarness(options) {
  const opts = options || {};
  const listeners = {};
  const stores = new Map();
  const fetchLog = [];
  const timeouts = [];
  const ORIGIN = 'https://yoursanctuary.example/';
  let skipped = 0;
  let claimed = 0;

  function normalize(key) {
    try {
      return new URL(String(key), ORIGIN).href;
    } catch (_) {
      return String(key);
    }
  }

  function makeResponse(status, type) {
    return {
      status,
      type: type || 'basic',
      body: 'cached-shell',
      headers: { get: () => 'text/html' },
      clone() { return this; }
    };
  }

  function openStore(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  }

  function cacheApi(name) {
    const store = openStore(name);
    return {
      put(key, value) {
        store.set(normalize(typeof key === 'string' ? key : key.url), value);
        return Promise.resolve();
      },
      match(request, matchOptions) {
        const target = new URL(normalize(typeof request === 'string' ? request : request.url));
        const ignoreSearch = matchOptions && matchOptions.ignoreSearch;
        for (const [key, value] of store) {
          const url = new URL(key);
          if (url.origin !== target.origin) continue;
          if (ignoreSearch ? url.pathname === target.pathname : url.href === target.href) {
            return Promise.resolve(value);
          }
        }
        return Promise.resolve(undefined);
      }
    };
  }

  const caches = {
    open(name) { return Promise.resolve(cacheApi(name)); },
    keys() { return Promise.resolve(Array.from(stores.keys())); },
    delete(name) { return Promise.resolve(stores.delete(name)); }
  };

  const routes = opts.routes || {};
  function fakeFetch(input) {
    const url = typeof input === 'string' ? input : (input && input.url ? input.url : String(input));
    fetchLog.push(url);
    if (opts.fail && opts.fail(url)) return Promise.resolve(makeResponse(404));
    const route = routes[url];
    if (route === undefined) return Promise.resolve(makeResponse(200));
    if (route === 'throw') return Promise.reject(new Error('offline'));
    if (route && route.pending) return new Promise(() => {});
    return Promise.resolve(route);
  }

  const sandbox = {
    self: null,
    caches,
    fetch: fakeFetch,
    URL,
    Promise,
    console,
    Error,
    Response: function Response(body, init) {
      const response = makeResponse(init && init.status ? init.status : 200, 'basic');
      response.body = body;
      return response;
    },
    setTimeout(fn, ms) {
      if (opts.instantTimeout && Number(ms) >= 1000) {
        timeouts.push(Number(ms));
        Promise.resolve().then(fn);
        return 0;
      }
      return setTimeout(fn, ms);
    },
    clearTimeout(id) {
      if (id) clearTimeout(id);
    }
  };
  sandbox.self = {
    location: { origin: 'https://yoursanctuary.example' },
    addEventListener(type, handler) { listeners[type] = handler; },
    skipWaiting() { skipped += 1; },
    clients: { claim() { claimed += 1; } }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('sw.js'), sandbox, { filename: 'sw.js' });

  return {
    listeners,
    fetchLog,
    timeouts,
    skipped: () => skipped,
    claimed: () => claimed,
    install() {
      let promise = null;
      listeners.install({ waitUntil(value) { promise = value; } });
      return promise;
    },
    activate() {
      let promise = null;
      listeners.activate({ waitUntil(value) { promise = value; } });
      return promise;
    },
    seed(cacheName, entries) {
      const store = openStore(cacheName);
      entries.forEach(([key, value]) => store.set(normalize(key), value));
    },
    cached(cacheName) {
      return stores.has(cacheName) ? stores.get(cacheName).size : 0;
    },
    request(options) {
      const request = {
        url: options.url,
        method: options.method || 'GET',
        mode: options.mode || 'cors',
        destination: options.destination || '',
        headers: { get: () => options.range || null }
      };
      const event = {
        request,
        responded: null,
        waited: [],
        respondWith(value) { this.responded = value; },
        waitUntil(value) { this.waited.push(value); }
      };
      listeners.fetch(event);
      return event;
    },
    response(status) {
      return makeResponse(status);
    }
  };
}

async function auditServiceWorker() {
  const full = createServiceWorkerHarness();
  await full.install();
  check('sw: a complete shell caches every file and skips waiting',
    full.skipped() === 1 && full.cached('sanctuary-shell-v' + VERSION) === SHELL.length,
    full.skipped() + ' / ' + full.cached('sanctuary-shell-v' + VERSION) + ' / ' + SHELL.length);

  const fonts = ['helvetica-story-regular', 'helvetica-story-light'];
  for (const font of fonts) {
    const before = full.fetchLog.length;
    const event = full.request({url: 'https://yoursanctuary.example/fonts/' + font + '.woff2', destination: 'font'});
    const response = await event.responded;
    check('sw: preinstalled font needs no network: ' + font,
      response && response.status === 200 && full.fetchLog.length === before);
  }

  const upgrade = createServiceWorkerHarness();
  upgrade.seed('sanctuary-shell-v76', [['./index.html?v=76', upgrade.response(200)]]);
  upgrade.seed('sanctuary-shell-v78', [['./index.html?v=78', upgrade.response(200)]]);
  await upgrade.activate();
  check('sw: activation removes the old shell cache and claims the client',
    upgrade.cached('sanctuary-shell-v76') === 0 &&
    upgrade.cached('sanctuary-shell-v78') === 0 && upgrade.claimed() === 1,
    String(upgrade.cached('sanctuary-shell-v76')) + ' / ' + String(upgrade.claimed()));

  const broken = createServiceWorkerHarness({
    fail: (url) => url.indexOf('app.js') !== -1
  });
  let rejected = false;
  try {
    await broken.install();
  } catch (_) {
    rejected = true;
  }
  check('sw: a failed mandatory shell rejects the install and never activates',
    rejected === true && broken.skipped() === 0,
    String(rejected) + ' / ' + broken.skipped());

  const bypass = createServiceWorkerHarness();
  const rangeEvent = bypass.request({
    url: `https://yoursanctuary.example/app.js?v=${VERSION}`,
    range: 'bytes=0-1',
    destination: 'script'
  });
  check('sw: Range requests bypass the shell cache', rangeEvent.responded === null);
  const videoEvent = bypass.request({
    url: 'https://yoursanctuary.example/media/01.mp4',
    destination: 'video'
  });
  check('sw: video requests bypass the shell cache', videoEvent.responded === null);
  const remote = bypass.request({ url: 'https://s3.twcstorage.ru/digital-sanctuary/01.mp4' });
  check('sw: cross-origin media bypasses the shell cache', remote.responded === null);

  const fiveHundred = createServiceWorkerHarness({
    routes: {
      'https://yoursanctuary.example/?app=1': {
        status: 503,
        type: 'basic',
        body: 'maintenance',
        headers: { get: () => 'text/html' },
        clone() { return this; }
      }
    }
  });
  fiveHundred.seed(`sanctuary-shell-v${VERSION}`, [[`./index.html?v=${VERSION}`, fiveHundred.response(200)]]);
  const fiveEvent = fiveHundred.request({
    url: 'https://yoursanctuary.example/?app=1',
    mode: 'navigate',
    destination: 'document'
  });
  const fiveResponse = await fiveEvent.responded;
  check('sw: a 5xx navigation is served from the suitable local shell',
    fiveResponse && fiveResponse.status === 200 && fiveResponse.body === 'cached-shell',
    fiveResponse ? String(fiveResponse.status) : 'none');

  const offline = createServiceWorkerHarness({
    routes: { 'https://yoursanctuary.example/?app=3': 'throw' }
  });
  const offlineEvent = offline.request({
    url: 'https://yoursanctuary.example/?app=3',
    mode: 'navigate',
    destination: 'document'
  });
  const offlineResponse = await offlineEvent.responded;
  check('sw: an offline navigation without a shell gets the honest 503 notice',
    offlineResponse && offlineResponse.status === 503,
    JSON.stringify(offlineResponse && { status: offlineResponse.status, body: String(offlineResponse.body).slice(0, 40) }));

  const timed = createServiceWorkerHarness({
    instantTimeout: true,
    routes: { 'https://yoursanctuary.example/?app=4': { pending: true } }
  });
  timed.seed(`sanctuary-shell-v${VERSION}`, [[`./index.html?v=${VERSION}`, timed.response(200)]]);
  const timedEvent = timed.request({
    url: 'https://yoursanctuary.example/?app=4',
    mode: 'navigate',
    destination: 'document'
  });
  const timedResponse = await timedEvent.responded;
  check('sw: a bounded network wait falls back to the local shell',
    timedResponse && timedResponse.body === 'cached-shell' &&
    timed.timeouts.indexOf(4200) !== -1,
    timed.timeouts.join(','));
}

async function auditStarsRoute() {
  const h = createAppHarness();
  await h.enter();
  let state = h.state();
  check('stars: the journey route still opens before the new route',
    state.route === 'journey' && state.session && state.session.clips.length === 20,
    state.route + ' / ' + (state.session ? state.session.clips.length : 'none'));

  h.app().abortSession('test-stars');
  await h.wait(20);
  h.element('starsBtn').fire('click');
  state = h.state();
  const clips = state.session ? state.session.clips : [];
  check('stars: the third action starts exactly twenty scenes',
    state.route === 'stars' && clips.length === 20,
    state.route + ' / ' + clips.length);
  check('stars: the ordered catalogue is not shuffled',
    clips.length === 20 && clips.every((clip, index) => clip.id === 'stars-' + pad2(index + 1)));
  check('stars: the audio engine is switched before the first scene',
    h.routeCalls[h.routeCalls.length - 1] === 'stars',
    h.routeCalls.join(','));
  h.player.onReady(clips[0]);
  h.player.onStart(clips[0]);
  await h.wait(820);
  check('stars: the entry dissolves and the zero-UI stage owns the screen',
    h.element('entry').hidden === true && h.element('stage').classList.contains('is-zero-ui'));

  for (let index = 1; index < clips.length; index += 1) {
    h.app().showFrame(index);
    h.player.onStart(clips[index]);
  }
  check('stars: forward swipes request scenes 01-20 in order',
    h.audioCalls.slice(-20).join(',') === Array.from({ length: 20 }, (_, i) => i + 1).join(','),
    h.audioCalls.slice(-20).join(','));

  h.app().showFrame(17);
  h.app().nextFrame();
  check('stars: 18 to 19 uses the 900 ms dissolve',
    state.index === 18 && h.lastShow().clip.id === 'stars-19' && h.lastShow().options.fadeMs === 900,
    state.index + ' / ' + (h.lastShow().clip ? h.lastShow().clip.id : 'none') + ' / ' +
      (h.lastShow().options ? h.lastShow().options.fadeMs : 'none'));
  h.app().previousFrame();
  check('stars: 19 back to 18 returns the same 900 ms dissolve',
    state.index === 17 && h.lastShow().clip.id === 'stars-18' && h.lastShow().options.fadeMs === 900,
    state.index + ' / ' + (h.lastShow().clip ? h.lastShow().clip.id : 'none'));

  const pairs = [[3, 4], [7, 8], [12, 13], [16, 17]];
  let reverseOk = true;
  pairs.forEach(([from, to]) => {
    h.app().showFrame(to);
    h.app().previousFrame();
    if (state.index !== from || h.lastShow().clip.id !== 'stars-' + pad2(from + 1)) reverseOk = false;
  });
  check('stars: reverse swipes cross 04↔05, 08↔09, 13↔14 and 17↔18', reverseOk);

  h.app().showFrame(19);
  check('stars: scene 20 carries the 4.4 second entry point',
    clips[19].startAt === 4.4 && h.lastShow().clip.startAt === 4.4);
  h.player.onReady(clips[19]);
  h.player.onEnd(clips[19]);
  await h.wait(30);
  check('stars: the twentieth frame holds and opens the Return screen',
    state.finaleOpen === true && state.stars.ended === true &&
    h.element('finale').hidden === false && h.element('entry').hidden === true);
  check('stars: the Return action is visible in the held frame',
    h.element('restartBtn').textContent === 'Вернуться');
  h.app().applyLanguage('ru', true);
  check('stars: the Return action follows the Russian pack',
    h.element('restartBtn').textContent === 'Вернуться');
  h.app().applyLanguage('en', true);

  h.element('restartBtn').fire('click');
  await h.wait(20);
  check('stars: Return clears the route and restores the entrance',
    state.inside === false && state.finaleOpen === false && state.route === 'journey' &&
    h.element('entry').hidden === false && !h.element('stage').classList.contains('is-stars-route'));

  h.element('journeyBtn').fire('click');
  check('stars: the journey route still opens after the stars route',
    state.route === 'journey' && state.session && state.session.clips.length === 20);
  h.app().abortSession('after-stars-journey');
  h.element('fateBtn').fire('click');
  check('stars: the fate route still opens after the stars route',
    state.route === 'fate' && state.session && state.session.clips.length === 60);
  h.cleanup();
}

/* ---------------------------------------------------------------------- run */

async function auditFinaleChoreography() {
  const h = createAppHarness();
  await h.enter();
  await h.wait(900);
  const state = h.state();
  const clips = state.session.clips;

  h.app().showFrame(19);
  h.player.onStart(clips[19]);
  check('finale flow: the closing scene keeps the spare cold',
    h.lastShow().following === null,
    String(h.lastShow().following && h.lastShow().following.id));
  h.app().endSession();
  await h.wait(30);
  check('finale flow: the last frame opens the quiet screen without the bridge',
    state.finaleOpen === true && h.element('finale').hidden === false &&
    h.element('finalePhrase').textContent.length > 0 &&
    h.element('finaleHope').hidden === true &&
    h.element('finaleStarsBtn').hidden === true && h.element('finaleStayBtn').hidden === true);
  check('finale flow: the copy is withheld until the screen has gone black',
    h.element('finale').classList.contains('is-closing') &&
    !h.element('finale').classList.contains('is-settled') &&
    !h.element('finale').classList.contains('is-actions'));
  check('finale flow: the music receives the long closing fade',
    h.stopCalls[h.stopCalls.length - 1] === 4.2, String(h.stopCalls[h.stopCalls.length - 1]));

  await h.wait(4300);
  check('finale flow: card and actions arrive together after the curtain',
    h.element('finale').classList.contains('is-settled') &&
    h.element('finale').classList.contains('is-actions'));

  h.element('restartBtn').fire('click');
  await h.wait(20);
  check('finale flow: Journey returns to the entrance independently', !state.finaleOpen && !state.inside);
  h.element('starsBtn').fire('click');
  h.player.onReady(state.session.clips[0]);
  h.player.onStart(state.session.clips[0]);
  await h.wait(900);
  check('finale flow: independent Stars route remains available internally', state.route === 'stars' && state.inside);

  h.app().showFrame(19);
  h.player.onReady(state.session.clips[19]);
  h.player.onStart(state.session.clips[19]);
  h.player.onEnd(state.session.clips[19]);
  await h.wait(30);
  check('finale flow: the stars finale hides the legacy stay action and stars bridge',
    state.finaleOpen === true && h.element('finalePhrase').textContent.length > 0 &&
    h.element('finaleStayBtn').hidden === true && h.element('finaleStarsBtn').hidden === true &&
    h.element('finaleHope').hidden === true);

  h.element('finaleStayBtn').fire('click');
  await h.wait(20);
  check('finale flow: the retired stay handler remains internally safe',
    state.stars.staying === true && h.element('finale').classList.contains('is-staying') &&
    h.activeVideo.loop === true && h.activeVideo.playCalls > 0 &&
    h.audioCalls[h.audioCalls.length - 1] === 20);

  h.element('restartBtn').fire('click');
  await h.wait(20);
  check('finale flow: returning releases the loop and the score',
    state.stars.staying === false && h.activeVideo.loop === false && h.activeVideo.paused === true &&
    state.finaleOpen === false && h.element('entry').hidden === false);
  h.cleanup();
}

/* ---------------------------------------------- stabilization: swipes/seams */

async function auditStabilization() {
  const h = createAppHarness({ fullscreen: true, search: '?route=journey' });
  await h.enter();
  const state = h.state();
  const clips = state.session.clips;
  for (let step = 0; step < 20; step += 1) {
    h.app().nextFrame();
    const clip = clips[state.index];
    if (!clip) continue;
    h.player.onReady(clip);
    h.player.onStart(clip);
  }
  await h.wait(30);
  check('stabilization: twenty quick swipes reach the last journey frame exactly once',
    state.index === 19 && state.session.clips.length === 20 && state.finaleOpen === true,
    String(state.index) + ' / ' + String(state.finaleOpen));
  check('stabilization: twenty quick swipes keep one audio cue per shown frame',
    h.audioCalls.length === 20 && h.audioCalls[19] === 20,
    h.audioCalls.join(','));
  check('stabilization: a fast journey walk never opens an error or a second session',
    state.errorOpen === false && h.showCalls.length === 20 && state.finaleOpen === true);
  h.cleanup();

  const seam = createAppHarness({ fullscreen: true });
  seam.element('fateBtn').fire('click');
  await seam.wait(30);
  const seamState = seam.state();
  seam.app().showFrame(29);
  seam.player.onReady(seamState.session.clips[29]);
  await seam.wait(30);
  seam.app().nextFrame();
  await seam.wait(30);
  check('stabilization: the fate boundary opens the merged story choice',
    seamState.storyActive === true && seam.element('storyChoice').hidden === false);
  seam.app().selectStory('journey');
  const journeyClip = seamState.session.clips[0];
  seam.player.onReady(journeyClip);
  seam.player.onStart(journeyClip);
  await seam.wait(30);
  check('stabilization: the fate-to-journey seam resets the frame and the audio route',
    seamState.route === 'journey' && seamState.index === 0 &&
    seam.routeCalls[seam.routeCalls.length - 1] === 'journey' &&
    seam.audioCalls[seam.audioCalls.length - 1] === 1 &&
    seamState.storyActive === false,
    [seamState.route, seamState.index, seam.routeCalls.slice(-1), seam.audioCalls.slice(-1)].join(' / '));
  seam.cleanup();

  const starsSeam = createAppHarness({ fullscreen: true });
  starsSeam.element('fateBtn').fire('click');
  await starsSeam.wait(30);
  const starsState = starsSeam.state();
  starsSeam.app().showFrame(29);
  starsSeam.player.onReady(starsState.session.clips[29]);
  await starsSeam.wait(30);
  starsSeam.app().nextFrame();
  await starsSeam.wait(30);
  starsSeam.app().selectStory('stars');
  const starsClip = starsState.session.clips[0];
  starsSeam.player.onReady(starsClip);
  starsSeam.player.onStart(starsClip);
  await starsSeam.wait(30);
  check('stabilization: the fate-to-stars seam keeps the stars catalogue and its first cue',
    starsState.route === 'stars' && starsState.index === 0 &&
    starsState.session.clips.length === 20 &&
    starsSeam.routeCalls[starsSeam.routeCalls.length - 1] === 'stars' &&
    starsSeam.audioCalls[starsSeam.audioCalls.length - 1] === 1);
  starsSeam.cleanup();
}

function auditMetrika() {
  for (const route of ['fate', 'journey', 'stars']) {
    const h = createAppHarness({ hostname: 'digital-sanctuary.website.twcstorage.ru', search: '?route='+route });
    try {
      const events = () => (h.sandbox.ym.a || []).map(args => Array.from(args)).filter(a => a[1] === 'reachGoal');
      h.app().enter(route);
      check('metrika: start carries route '+route, events().some(a => a[2] === 'ys_start' && a[3].route === route));
      check('metrika: no first-view goal before playback '+route, !events().some(a => a[2] === 'ys_route_'+route));
      h.player.onReady(h.state().session.clips[0]);
      h.activeVideo.paused = false;
      for(let i=0;i<12;i++){h.activeVideo.currentTime += 0.25;h.mediaEvent('timeupdate',h.activeVideo);}
      check('metrika: real first view once '+route, events().filter(a => a[2] === 'ys_route_'+route).length === 1);
      check('metrika: scene carries route '+route, events().some(a=>a[2]==='ys_view'&&a[3].route===route));
    } finally { h.cleanup(); }
  }
  for (const host of ['digital-sanctuary.website.twcstorage.ru', 'yoursanctuary.ru']) {
    const technical = createAppHarness({hostname:host,search:'?route=journey&verify=technical'});
    check('analytics: verification traffic disabled on '+host, !technical.document.head.children.some(n=>/mc\.yandex|umami/.test(n.src)));
    technical.cleanup();
  }
  const privateMode = createAppHarness({hostname:'digital-sanctuary.website.twcstorage.ru',dnt:'1'});
  check('metrika: DNT blocks all requests', !privateMode.document.head.children.some(n=>/mc\.yandex/.test(n.src)));
  privateMode.cleanup();
}

function auditUmami() {
  const events = [];
  const count = name => events.filter(item => item.name === name).length;
  const h = createAppHarness({ hostname: 'yoursanctuary.ru', search: '?utm_source=yandex&utm_campaign=first' });
  try {
    const script = h.document.head.children.find(node => node.src === 'https://cloud.umami.is/script.js');
    check('umami: one low priority script with DNT', script && script.async && script.fetchPriority === 'low' &&
      script.getAttribute('data-do-not-track') === 'true' && h.document.head.children.filter(n => n.src === script.src).length === 1);
    if (!script) return;
    h.app().enter('fate');
    const clips = h.state().session.clips;
    const play = (steps, video = h.activeVideo) => {
      for (let i = 0; i < steps; i++) {
        video.currentTime += 0.25;
        h.mediaEvent('timeupdate', video);
      }
    };
    h.activeVideo.paused = false;
    play(7);
    h.sandbox.umami = { track(name, props) { events.push({ name, props }); } };
    script.onload();
    check('umami: initial queue includes boot, entry and session start exactly once', count('boot') === 1 &&
      count('enter') === 1 && count('session_start') === 1 && count('frame') === 1 && events.length === 4);
    check('umami: frame request alone does not count', !count('first_scene_view'));
    h.player.onReady(clips[0]);
    play(6, { currentTime: 0, paused: false, readyState: 4 });
    play(2);
    h.setHidden(true);
    play(12);
    h.setHidden(false);
    h.activeVideo.paused = true;
    play(8);
    h.activeVideo.paused = false;
    h.mediaEvent('seeking', h.activeVideo);
    h.activeVideo.currentTime += 5;
    play(1);
    check('umami: background, seeks, pause and spare slot do not count', !count('first_scene_view'));
    play(5);
    check('umami: first visible scene counted after playback', count('first_scene_view') === 1);
    const show = (index, steps) => {
      h.app().showFrame(index);
      h.activeVideo.currentTime = 0;
      h.player.onReady(clips[index]);
      play(steps);
    };
    show(1, 2);
    show(2, 6);
    show(0, 6);
    show(2, 6);
    check('umami: swiping past and replaying scenes does not convert', !count('three_scenes_viewed'));
    show(1, 6);
    show(3, 6);
    check('umami: third distinct scene converts once per entry', count('first_scene_view') === 1 &&
      count('three_scenes_viewed') === 1 && events.find(e => e.name === 'three_scenes_viewed').props.route === 'fate');
    h.app().abortSession('exit');
    play(8);
    h.app().enter('journey');
    h.player.onReady(h.state().session.clips[0]);
    play(7);
    check('umami: fresh entry starts a new count', count('first_scene_view') === 2 && count('three_scenes_viewed') === 1);
  } finally { h.cleanup(); }
  for (const opts of [{}, { hostname: 'yoursanctuary.ru', dnt: '1' }]) {
    const quiet = createAppHarness(opts);
    check('umami: preview and DNT do not load tracker', !quiet.document.head.children.some(n => /umami/.test(n.src)));
    quiet.cleanup();
  }
  const offline = createAppHarness({ hostname: 'yoursanctuary.ru' });
  try {
    const tag = offline.document.head.children.find(n => /umami/.test(n.src));
    tag.onerror();
    offline.app().enter('fate');
    check('umami: blocked script does not prevent entry', offline.state().inside);
  } finally { offline.cleanup(); }
}

async function auditFreedomExperiment() {
  for (const choice of ['water','mountain','default']) {
    const h=createAppHarness({search:'?freedomLab=1'});
    try {
      h.app().enter('fate');
      const s=h.state(), initial=s.session.clips.slice(), prefix=initial.slice(0,20).map(sourceKey).join(',');
      check('lab: thirty distinct sources', initial.length===30 && new Set(initial.map(sourceKey)).size===30);
      h.player.onReady(initial[0]); await h.wait(850);
      h.app().showFrame(18);
      h.player.onReady(initial[18]); h.app().nextFrame();
      check('lab: scene 20 anchor, next not guessed', s.index===19 && h.lastShow().clip.id==='u-37' && h.lastShow().following===null);
      check('lab: no premature hotspot', h.element('freedomChoice').hidden===true);
      h.player.onReady(initial[19]);
      check('lab: hotspots on ready scene 20', h.element('freedomChoice').hidden===false && !s.storyActive);
      if(choice==='default') h.app().nextFrame();
      else h.element(choice==='water'?'freedomWater':'freedomMountain').fire('click');
      check('lab: choice leads to scene 21', s.index===20 && h.element('freedomChoice').hidden===true && s.session.clips.length===30);
      check('lab: prefix unchanged', s.session.clips.slice(0,20).map(sourceKey).join(',')===prefix);
      check('lab: chosen branch', choice==='default' || s.session.clips[20].soundCategory===(choice==='water'?'water':'space'));
      const decided=s.session.clips.map(sourceKey).join(',');
      h.player.onReady(s.session.clips[20]); h.app().previousFrame(); h.player.onReady(s.session.clips[19]);
      check('lab: no repeated choice when returning', h.element('freedomChoice').hidden===true);
      h.app().nextFrame();
      check('lab: repeat navigation stable', s.index===20 && s.session.clips.map(sourceKey).join(',')===decided);
      h.app().showFrame(29); h.player.onReady(s.session.clips[29]); h.app().nextFrame();
      check('lab: after scene 30 session closes', s.finaleOpen===true);
    } finally {h.cleanup();}
  }
}

(async () => {
  if (process.argv.includes('--freedom-only')) {
    await auditFreedomExperiment();
    console.log(failures.length?'FAILED '+failures.join(' / '):'OK '+passed+' checks');
    if(failures.length)process.exitCode=1;
    return;
  }
  await auditFreedomExperiment();
  auditMetrika();
  auditUmami();
  if (ONLINE) await onlineAudit();
  auditQualitySelection();
  await auditMobileFullHD();
  auditAppQualitySelection();
  await auditHiResTier();
  auditCanvasAvailability();
  await auditPlaybackResilience();
  await auditFeedPreview();
  await auditSwipeStorm();
  await auditMobilePrewarm();
  await auditBackwardSwipe();
  await auditFastNavigationAndSilentFreeze();
  await auditStallRecovery();
  await auditStallPause();
  await auditThresholdFog();
  await auditSlowSwipe();
  await auditDragFollow();
  await auditControlSwipe();
  await auditRouteTables();
  await auditFateStream();
  await auditAudioEngine();
  await auditProductionRoute();
  await auditMistAudioDecoupling();
  await auditEpisodeRouteAtAppLevel();
  await auditEntrance();
  await auditInstallBanner();
  await auditFirstFrameContinuity();
  await auditPauseError();
  await auditProductionWalk();
  await auditFateRoute();
  await auditStabilization();
  await auditStarsRoute();
  await auditFinaleChoreography();
  await auditRouteSegments();
  await auditExitPaths();
  await auditEntranceRetry();
  await auditNetworkResilience();
  await auditShellHygiene();
  await auditServiceWorker();
  await auditShareAndRouteAudio();
  await auditKeyboard();
  const total = passed + failures.length;
  if (failures.length) {
    const summary = 'FAILED ' + failures.length + ' of ' + total;
    console.log(summary);
    if (IN_ACTIONS) console.log('::notice title=audit summary::' + summary);
    failures.slice(0, 200).forEach((failure) => {
      console.log('  - ' + failure);
      /* Inside Actions the name also becomes an annotation: the run page shows
         it next to the failing step and the checks API exposes it. */
      if (IN_ACTIONS) {
        const line = String(failure).replace(/[\r\n]+/g, ' ').replace(/%/g, '%25').slice(0, 350);
        console.log('::error title=audit check::' + line);
      }
    });
    if (failures.length > 200) console.log('  … and ' + (failures.length - 200) + ' more');
    process.exitCode = 1;
  } else {
    const summary = 'OK ' + passed + ' checks' + (ONLINE ? ' (including the online media pass)' : '');
    console.log(summary);
    if (IN_ACTIONS) console.log('::notice title=audit summary::' + summary);
  }
})();
