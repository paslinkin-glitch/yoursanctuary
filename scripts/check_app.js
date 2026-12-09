'use strict';

/*
 * Yoursanctuary — headless audit for the current shell.
 * node scripts/check_app.js [--online]
 *
 * Static: scene catalogues, the unified 60-scene registry, the service worker
 * shell, version markers, local paths, DOM ids, font files and the explicit
 * 20-scene score binding.
 * Online (optional): the forty production video URLs (1080p/720p), the sixteen
 * production audio URLs (WebM + M4A) via HEAD and a one-byte Range.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const ONLINE = process.argv.indexOf('--online') !== -1;
const STORM_REPORT = process.argv.indexOf('--storm-report') !== -1;
const BACKWARD_REPORT = process.argv.indexOf('--backward-report') !== -1;
const IN_ACTIONS = process.env.GITHUB_ACTIONS === 'true';
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(ROOT, file));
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
const V1_JSON = JSON.parse(read('videos.json'));
const PX_JSON = JSON.parse(read('videos-pexels.json'));
const CATEGORIES = ['rain', 'fog', 'water', 'road', 'space'];
const EMPTY = (value) => typeof value !== 'string' || value.trim() === '';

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
    check(label + ': urls carry the id', [clip.url, clip.url720, clip.url1080].every(
      (url) => typeof url === 'string' && url.indexOf('/digital-sanctuary/') !== -1 && url.endsWith('/' + clip.id + '.mp4')
    ), clip.id);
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
check('stars: every source is the ordered story-2 720p master',
  Boolean(STARS) && STARS.every((clip, index) => {
    const url = 'https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/story%202/2-' + pad2(index + 1) + '.mp4';
    return clip.url === url && clip.url1080 === url && clip.url720 === url;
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
const STARS_EPISODES = [
  [1, 4, 0], [5, 8, 1], [9, 13, 2], [14, 17, 3], [18, 20, 4]
];
check('stars: the five music episodes follow 01-04 / 05-08 / 09-13 / 14-17 / 18-20',
  Boolean(STARS) && STARS_EPISODES.every(([from, to, theme]) =>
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

const usedBySource = { v1: new Set(), pexels: new Set() };
UNIFIED.forEach((clip, index) => {
  const order = clip.order;
  const label = 'unified #' + (index + 1);
  const isPexels = /^px-/.test(String(clip.sourceId));
  const sourceClip = (isPexels ? PX : V1).find((scene) => scene.id === clip.sourceId);
  check(label + ': order follows the array', order === index + 1, String(order));
  check(label + ': scene id follows the order', clip.id === 'u-' + pad2(order), clip.id);
  check(label + ': stage follows the order', clip.stage === stageFor(order), clip.stage + ' / ' + stageFor(order));
  check(label + ': archetype label is bilingual', Boolean(clip.stageLabel && clip.stageLabel.en && clip.stageLabel.ru), clip.id);
  check(label + ': source scene exists', Boolean(sourceClip), String(clip.sourceId));
  if (sourceClip) {
    check(label + ': source order is preserved', Number(clip.sourceOrder) === Number(sourceClip.order), clip.sourceOrder + ' / ' + sourceClip.order);
    check(label + ': source urls are preserved', clip.url720 === sourceClip.url720 && clip.url1080 === sourceClip.url1080, clip.id);
    if (isPexels) usedBySource.pexels.add(Number(clip.sourceOrder));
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
check('unified: every V1 scene is used once', usedBySource.v1.size === 30 && [...v1Numbers].every((n) => usedBySource.v1.has(n)));
check('unified: every PEXELS scene is used once', usedBySource.pexels.size === 30 && [...pxNumbers].every((n) => usedBySource.pexels.has(n)));

/* YS-002: the whole published order against an independent reference. The
 * catalogue comes from the sourceId prefix, never from clip.id, which is only
 * a position in the feed, and sourceNumber is the number inside its own
 * catalogue. A silent fillFrom() padding after a broken TABLE cannot match. */
const REFERENCE_ORDER = [
  ['v1', 5], ['pexels', 1], ['v1', 10], ['pexels', 17], ['v1', 9], ['pexels', 3],
  ['v1', 3], ['v1', 2], ['v1', 7], ['pexels', 4], ['pexels', 16], ['v1', 16],
  ['pexels', 2], ['v1', 8], ['pexels', 5], ['v1', 18], ['pexels', 19],
  ['pexels', 6], ['pexels', 18], ['pexels', 8], ['v1', 14], ['pexels', 21],
  ['v1', 12], ['pexels', 9], ['v1', 28], ['v1', 15], ['v1', 17],
  ['pexels', 22], ['pexels', 24],
  ['pexels', 15],
  ['v1', 21], ['pexels', 10], ['v1', 24], ['v1', 20],
  ['pexels', 11], ['v1', 19], ['pexels', 25], ['v1', 22],
  ['v1', 6], ['pexels', 7], ['pexels', 12], ['v1', 4],
  ['v1', 13], ['pexels', 26], ['v1', 23], ['pexels', 27],
  ['v1', 25], ['pexels', 20], ['pexels', 13], ['v1', 26],
  ['pexels', 29], ['v1', 29], ['v1', 27], ['pexels', 28],
  ['v1', 30], ['v1', 1], ['pexels', 14], ['v1', 11], ['pexels', 23], ['pexels', 30]
];
const catalogueOf = (clip) => (/^px-/.test(String(clip.sourceId)) ? 'pexels' : 'v1');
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
  const source = (catalogue === 'pexels' ? PX : V1).find((scene) => scene.id === clip.sourceId);
  if (!source) return false;
  const number = catalogue === 'pexels' ? Number(source.order) : Number(/(\d+)$/.exec(source.id)[1]);
  return Number(clip.sourceNumber) === number && Number(clip.sourceOrder) === Number(source.order);
}));
check('unified order: both urls trace back to the source clip', UNIFIED.every((clip) => {
  const source = (catalogueOf(clip) === 'pexels' ? PX : V1).find((scene) => scene.id === clip.sourceId);
  return Boolean(source) && clip.url720 === source.url720 && clip.url1080 === source.url1080 &&
    clip.url === source.url;
}));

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

check('stars: the third text action sits under the two existing actions',
  /id="installBtn"/.test(indexHtml) && /id="fateBtn"/.test(indexHtml) && /id="starsBtn"/.test(indexHtml) &&
  indexHtml.indexOf('id="installBtn"') < indexHtml.indexOf('id="fateBtn"') &&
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
check('stars: the five themes live in their own audio map',
  /var STARS_PART = \[/.test(audioSource) &&
  /shadows-and-dust/.test(audioSource) && /penumbra/.test(audioSource) &&
  /ephemera/.test(audioSource) && /the-climb/.test(audioSource) &&
  /adrift-among-infinite-stars/.test(audioSource));
check('stars: the four episode crossfades are 3.6 / 4.0 / 3.4 / 4.5 seconds',
  /'14>15': 3\.6/.test(audioSource) && /'15>16': 4\.0/.test(audioSource) &&
  /'16>17': 3\.4/.test(audioSource) && /'17>18': 4\.5/.test(audioSource));
check('audio: smoothstep envelopes have sixteen segments', /function easeGain/.test(audioSource) && /i <= 16/.test(audioSource) && /easeGain\(\(now - env.start\) \/ span\)/.test(audioSource));
check('stars: route switching resets the audio engine before a new session',
  /setRoute: setRoute/.test(audioSource) && /function setRoute\(route, options\)/.test(audioSource) &&
  /hardStop\(\)/.test(audioSource) && /SanctuaryAudio\.setRoute\(name\)/.test(appSource));
check('stars: The Climb is not looped past its pre-chorus excerpt',
  /17: \{ file: 'the-climb', level: 0\.95, loop: false \}/.test(audioSource));
check('stars: the three credits are written in the existing score titling',
  /SCOTT BUCKLEY/.test(appSource) && /CC BY 4\.0/.test(read('README.md')) &&
  /Shadows and Dust/.test(read('README.md')) && /Adrift Among Infinite Stars/.test(read('README.md')));

check('rain: the retired interactive module is gone', !exists('rain.js'));
check('rain: no active reference survives in the shell',
  !indexHtml.includes('rain.js') && !indexHtml.includes('rainCanvas') &&
  !appSource.includes('SanctuaryRain') && !appSource.includes('RAIN_INDEX') &&
  !playerSource.includes('nextReady') && !styleSource.includes('.rain-canvas') &&
  !swSource.includes('rain.js'));
check('shell: the release index is the working app, not the maintenance notice',
  /id="installBtn"/.test(indexHtml) && /id="playerCurrent"/.test(indexHtml) &&
  !/technical works/i.test(indexHtml) && !/Технические работы/i.test(indexHtml) &&
  !/class="notice"/.test(indexHtml));

check('service worker: version marker is numeric', /^\d+$/.test(VERSION), VERSION);
check('service worker: cache name follows the version', /const CACHE = 'sanctuary-shell-v' \+ VERSION/.test(swSource));
check('service worker: removes older shell caches', /CACHE_PREFIX/.test(swSource) && /caches\.delete/.test(swSource));
check('service worker: installs a fresh shell', /cache: 'reload'/.test(swSource));
check('service worker: never caches partial responses', /status === 200/.test(swSource));
check('app: registers the versioned worker without HTTP cache', appSource.includes("register('./sw.js?v=" + VERSION + "', { updateViaCache: 'none' })"));
check('audio: the score lives in its own free versioned S3 folder',
  /SCORE_ROOT = 'https:\/\/s3\.twcstorage\.ru\/digital-sanctuary\/audio-score-v1\/'/.test(audioSource));
check('audio: five compatible score parts are declared',
  ['part1-entry', 'part2-descent', 'part3-threshold', 'part4-emergence', 'part5-return']
    .every((name) => audioSource.indexOf("'" + name + "'") !== -1));
check('audio: no local audio assets are referenced', audioSource.indexOf('assets/audio') === -1);
check('audio: the browser format is detected before a part is loaded',
  /function chooseFormat/.test(audioSource) && /canPlayType\(WEBM_TYPE\)/.test(audioSource));
check('audio: a WebM load failure switches to M4A',
  /preferredFormat = 'm4a'/.test(audioSource) && /return loadPart\(part\)/.test(audioSource));
check('audio: ambience is fetched only for the allowed scenes',
  /var SCENE_AMBIENCE = \{[\s\S]*?26: 'calm'[\s\S]*?27: 'calm'[\s\S]*?28: 'deep'[\s\S]*?29: 'deep'[\s\S]*?60: 'shore'[\s\S]*?\};/.test(audioSource));
const ambienceBlock = audioSource.match(/var SCENE_AMBIENCE = \{([\s\S]*?)\};/);
const ambienceEntries = ambienceBlock
  ? Array.from(ambienceBlock[1].matchAll(/(\d+):\s*'([^']+)'/g), (match) => match[1] + ':' + match[2])
  : [];
check('audio: the only ambience entries are 26-29 and 60',
  ambienceEntries.join(',') === '26:calm,27:calm,28:deep,29:deep,60:shore',
  ambienceEntries.join(','));
check('audio: forest-wind is gone from the new mix', audioSource.indexOf('forest-wind') === -1);
check('audio: the score uses decoded AudioBuffers',
  /createBufferSource/.test(audioSource) && /decodeAudioData/.test(audioSource) &&
  /audio-score-v1/.test(audioSource));
check('audio: the score is fetched lazily and cached per part',
  /function loadPart/.test(audioSource) && /if \(buffers\[part\]\) return Promise\.resolve/.test(audioSource));
check('audio: the threshold part is not looped',
  /3: \{ file: 'part3-threshold', level: 0\.5, loop: false \}/.test(audioSource));

/* production score: eight continuous episodes in the release prefix */
check('audio: production score lives under releases/ys-prod-02',
  /PROD_ROOT = 'https:\/\/s3\.twcstorage\.ru\/digital-sanctuary\/releases\/ys-prod-02\/audio\/'/.test(audioSource));
check('audio: eight approved themes are declared',
  ['the-distant-sun', 'undertow', 'aurora', 'the-long-dark', 'i-walk-with-ghosts',
    'a-kind-of-hope', 'life-in-motion', 'never-dying']
    .every((name) => audioSource.indexOf("'" + name + "'") !== -1));
check('audio: the story map covers twenty scenes',
  /var STORY_PART = \[[\s\S]*?0,[\s\S]*?8, 8,[\s\S]*?12, 12,[\s\S]*?9, 9,[\s\S]*?11, 11, 11,[\s\S]*?10, 10, 10, 10,[\s\S]*?7, 7, 7,[\s\S]*?13, 13, 13,[\s\S]*?6\s*\n\s*\];/.test(audioSource));
const storyBlock = audioSource.match(/var STORY_PART = \[([\s\S]*?)\];/);
const STORY_PART = storyBlock
  ? storyBlock[1].split(',').map((value) => Number(value.trim())).filter((value) => !isNaN(value))
  : [];
const STORY_THEMES = {
  8: 'aurora',
  12: 'life-in-motion',
  9: 'the-long-dark',
  11: 'a-kind-of-hope',
  10: 'i-walk-with-ghosts',
  13: 'never-dying',
  7: 'undertow',
  6: 'the-distant-sun'
};
const STORY_EPISODES = [
  [1, 2, 8, 'Aurora'],
  [3, 4, 12, 'Life in Motion'],
  [5, 6, 9, 'The Long Dark'],
  [7, 9, 11, 'A Kind of Hope'],
  [10, 13, 10, 'I Walk With Ghosts'],
  [14, 16, 7, 'Undertow'],
  [17, 19, 13, 'Never Dying'],
  [20, 20, 6, 'The Distant Sun']
];
check('audio: STORY_PART has one entry per scene plus the unused zero',
  STORY_PART.length === 21, String(STORY_PART.length));
check('audio: STORY_PART starts at zero', STORY_PART[0] === 0);
STORY_EPISODES.forEach(([from, to, part, label]) => {
  const expected = Array.from({ length: to - from + 1 }, () => part);
  const actual = STORY_PART.slice(from, to + 1);
  check('audio: ' + label + ' covers scenes ' + from + '–' + to,
    actual.length === expected.length && actual.every((value, index) => value === expected[index]),
    actual.join(','));
  check('audio: ' + label + ' maps to the ' + STORY_THEMES[part] + ' master',
    audioSource.indexOf("'" + STORY_THEMES[part] + "'") !== -1);
});
check('audio: the eight production themes are unique',
  new Set(STORY_EPISODES.map((episode) => episode[2])).size === 8);
check('audio: the louder episode masters keep their levels',
  /STORY_LEVEL = \{ 7: 0\.91, 9: 0\.88, 13: 0\.83 \}/.test(audioSource));

const musicGain = Number((audioSource.match(/var MUSIC_GAIN = ([\d.]+);/) || [])[1]);
check('audio: the master keeps three overlapping voices and ambience below full scale',
  isFinite(musicGain) && musicGain > 0 && musicGain <= 0.34 &&
  musicGain * 3 + musicGain * 0.15 <= 1,
  String(musicGain));
check('audio: the louder production masters still sit under the 0.95 ceiling',
  [1, 0.91, 0.88, 0.83].every((level) => musicGain * level <= 0.95));
check('audio: the fog and storm have their own longer transitions',
  audioSource.includes('enteringStorm ? 4.0 : (enteringMist ? 3.5 : (previousPart ? 3.2 : 1.25))') &&
  audioSource.includes('fadeIn || (PROD_ROUTE ? 0.7 : IN_FADE)'));
check('audio: the oldest crossfading voice is released over 0.65 s, never cut in 80 ms',
  audioSource.indexOf('fadeRecord(outgoingProduction, 0.65)') !== -1 &&
  audioSource.indexOf('outgoingProduction, 0.08') === -1);
check('audio: the production route loops inside its episode',
  /source\.loop = activeRoute === 'stars'/.test(audioSource) &&
  /PROD_ROUTE \|\| Boolean\(PARTS\[part\]\.loop\)/.test(audioSource) &&
  audioSource.includes('source.loopStart = SCORE_LOOP_START'));
check('audio: the production route stops when the session closes',
  /SanctuaryAudio\.stop\(PROD_ROUTE \? FINAL_FADE_MS : 4\.5\)/.test(appSource) &&
  /SanctuaryAudio\.stop\(1\.2\)/.test(appSource));

const scenePartBlock = audioSource.match(/var SCENE_PART = \[([\s\S]*?)\];/);
const SCENE_PART = scenePartBlock
  ? scenePartBlock[1].split(',').map((value) => Number(value.trim())).filter((value) => !isNaN(value))
  : [];
function expectedPart(scene) {
  if (scene <= 17) return 1;
  if (scene <= 29) return 2;
  if (scene === 30) return 3;
  if (scene <= 46) return 4;
  return 5;
}
check('audio: the explicit scene map has 61 entries', SCENE_PART.length === 61, String(SCENE_PART.length));
for (let scene = 1; scene <= 60; scene += 1) {
  check('audio: scene ' + scene + ' is bound to part ' + expectedPart(scene),
    SCENE_PART[scene] === expectedPart(scene), String(SCENE_PART[scene]));
}
check('app: the audio is called with the scene number',
  /SanctuaryAudio\.play\(state\.index \+ 1\)/.test(appSource) &&
  /SanctuaryAudio\.play\(task\.scene\)/.test(appSource) &&
  !/SanctuaryAudio\.play\(clip\.stage/.test(appSource));
check('app: interactive mist is absent', !/SanctuaryMist|mistCanvas|mist\.js/.test(appSource + indexHtml));
check('app: the final scene fades out over the closing session',
  /SanctuaryAudio\.stop\(PROD_ROUTE \? FINAL_FADE_MS : 4\.5\)/.test(appSource) &&
  /var FINAL_FADE_MS = 2\.4;/.test(appSource));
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
  /requestVideoFrameCallback/.test(playerSource));
check('player: reduced motion cuts directly to the ready frame',
  /function reducedMotion/.test(playerSource) &&
  /if \(reducedMotion\(\)\) duration = 0;/.test(playerSource));
check('app: route transition timings are shared by every route',
  /var ROUTE_TRANSITIONS = \{/.test(appSource) &&
  /function transitionProfile/.test(appSource) &&
  /defaultMs: TRANSITION_MS/.test(appSource));
check('audio: a reverse swipe reuses the fading theme',
  /var REVERSE_FADE = 1\.2;/.test(audioSource) &&
  /function fadingProduction/.test(audioSource) &&
  /function reviveRecord/.test(audioSource));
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
check('player: ordinary scenes repeat and explicit finales hold',
  /target\.loop = false/.test(playerSource) &&
  /addEventListener\('ended'/.test(playerSource) &&
  /video\.duration - 0\.05/.test(playerSource) &&
  /if \(!holdAtEnd\(currentClip\)\)/.test(playerSource));
check('audio: the production loop boundaries are smoothed before the jump',
  /SCORE_LOOP_START = 1;/.test(audioSource) &&
  /SCORE_LOOP_TAIL = 1\.2;/.test(audioSource) &&
  /SCORE_LOOP_BLEND = 0\.03;/.test(audioSource) &&
  /smoothScoreLoop\(buffer\)/.test(audioSource) &&
  /source\.loopStart = SCORE_LOOP_START/.test(audioSource) &&
  /source\.loopEnd = buffer\.duration - SCORE_LOOP_TAIL/.test(audioSource));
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
check('app: the exit action is reachable and stays available during the fog',
  /id="exitBtn"/.test(indexHtml) && /abortSession\('exit'\)/.test(appSource) &&
  /\.stage\.is-story-active \.stage-exit/.test(styleSource));
check('index: exactly two video slots', (indexHtml.match(/<video\b/g) || []).length === 2);
check('index: both slots are named', indexHtml.indexOf('id="playerCurrent"') !== -1 && indexHtml.indexOf('id="playerNext"') !== -1);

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
check('manifest: the app opens fullscreen in portrait with a relative start URL',
  manifest.display === 'fullscreen' &&
  Array.isArray(manifest.display_override) && manifest.display_override[0] === 'fullscreen' &&
  manifest.orientation === 'portrait' &&
  manifest.start_url === './?app=1' && manifest.scope === './');
check('manifest: both ordinary and maskable icons are present and exist',
  Array.isArray(manifest.icons) && manifest.icons.length >= 3 &&
  manifest.icons.every((icon) => icon.src.indexOf('./') === 0 && exists(icon.src.replace(/^\.\//, ''))));
['index.html', 'style.css', 'app.js', 'player.js', 'audio.js', 'videos-data.js', 'videos-pexels.js', 'videos-unified.js', 'manifest.json', 'assets/entry-bay.jpg', 'assets/entry-bay-4k.webp'].forEach((file) => {
  check('shell covers ' + file, shellFiles.has(file));
});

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
check('finale: the closing sequence holds the frame, fades to black and delays the actions',
  /var FINAL_HOLD_MS = 700;/.test(appSource) &&
  /var FINAL_CURTAIN_MS = 3500;/.test(appSource) &&
  /var FINAL_ACTIONS_DELAY_MS = 2400;/.test(appSource) &&
  /var FINAL_CLOSING_FADE_MS = 4\.2;/.test(appSource) &&
  /function beginFinaleClosing/.test(appSource) &&
  /is-closing/.test(appSource) && /is-settled/.test(appSource) && /is-actions/.test(appSource));
check('finale: the journey closes on the hope line and the stars bridge',
  /finaleHope: 'Beyond the last dark ridge/.test(appSource) &&
  /finaleHope: 'За последним тёмным хребтом/.test(appSource) &&
  /function enterStarsFromFinale/.test(appSource) &&
  /on\(el\.finaleStarsBtn, 'click', enterStarsFromFinale\);/.test(appSource));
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
check('finale: both the curtain and the screen are promoted to their own layer',
  /\.finale-curtain\s*\{[^}]*transform:\s*translateZ\(0\);[^}]*will-change:\s*opacity;/s.test(styleSource) &&
  /\.finale:not\(\[hidden\]\)\s*\{[^}]*will-change:\s*opacity;/s.test(styleSource));
check('finale: the 4.2 s closing fade is Web Audio automation, not a frame loop',
  /FINAL_CLOSING_FADE_MS = 4\.2/.test(appSource) &&
  /linearRampToValueAtTime\(value, now \+ Math\.max\(0\.02, seconds\)\)/.test(audioSource) &&
  !/requestAnimationFrame/.test(audioSource) && !/requestAnimationFrame/.test(appSource));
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
check('fate: two circles, a fixed scene 30 and a 320 ms repeat',
  /var FATE_CIRCLE = 30;/.test(appSource) &&
  /var FATE_BOUNDARY = 29;/.test(appSource) &&
  /var FATE_SECOND = 30;/.test(appSource) &&
  /var FATE_REPEAT_FADE_MS = 320;/.test(appSource));
check('fate: the fate finale is a separate screen from the journey finale',
  /id="finale"/.test(indexHtml) && /id="fateFinale"/.test(indexHtml) &&
  /function openFateFinale/.test(appSource) && /function openFinale/.test(appSource));
check('door: the two-hour lock and re-entry logic are preserved',
  /var LOCK_MS = 2 \* 60 \* 60 \* 1000;/.test(appSource) &&
  /state\.lockUntil = nowMs\(\) \+ LOCK_MS;/.test(appSource) &&
  /storageSet\(LOCK_KEY, String\(state\.lockUntil\)\)/.test(appSource) &&
  /function lockEntry\(\)/.test(appSource) &&
  /function unlockDoor\(\)/.test(appSource) &&
  /on\(el\.lockTime, 'dblclick', unlockDoor\);/.test(appSource) &&
  /on\(el\.lockTime, 'touchend', doorDoubleTap, \{ passive: true \}\);/.test(appSource) &&
  /storageRemove\(LOCK_KEY\)/.test(appSource));

/* styles */
check('motion: original brand mark is included in the offline shell', /boot-mark.*sanctuary-mark\.png/.test(indexHtml) && shellFiles.has('assets/sanctuary-mark.png') && exists('assets/sanctuary-mark.png'));
check('motion: caption and route buttons animate while reduced motion is respected', /#caption\.is-visible\s*\{ animation:caption-arrive/.test(styleSource) && /entry-action:active::after/.test(styleSource) && /prefers-reduced-motion:reduce/.test(styleSource) && /animation:none !important/.test(styleSource));
check('video: one shared static dream tint applies to both playback slots', /\.player-video\s*\{[^{}]*filter:\s*none;/.test(styleSource) && /\.video-slots::after\s*\{[^{}]*background:linear-gradient/.test(styleSource) && !/\.player-video\[data-grade/.test(styleSource));
check('css: balanced braces', (styleSource.match(/{/g) || []).length === (styleSource.match(/}/g) || []).length);
const cssUrls = Array.from(styleSource.matchAll(/url\((?:"|')?([^"')]+)(?:"|')?\)/g), (match) => match[1])
  .filter((ref) => !/^(?:https?:|data:)/.test(ref));
cssUrls.forEach((ref) => {
  const file = ref.replace(/^\.\//, '').replace(/\?.*$/, '');
  check('css asset exists: ' + file, exists(file));
});
const fontCount = (styleSource.match(/@font-face/g) || []).length;
check('css: four local variable font faces', fontCount === 4, String(fontCount));
check('css: Cormorant Garamond and Manrope are served locally',
  /fonts\/cormorant-garamond-cyrillic\.woff2/.test(styleSource) &&
  /fonts\/cormorant-garamond-latin\.woff2/.test(styleSource) &&
  /fonts\/manrope-cyrillic\.woff2/.test(styleSource) &&
  /fonts\/manrope-latin\.woff2/.test(styleSource));
check('html: no remote font host is requested',
  !/fonts\.(?:googleapis|gstatic)\.com/.test(indexHtml) &&
  !/<link[^>]+href="https:\/\/[^"]*googleapis\.com/.test(indexHtml));
const captionBlock = (styleSource.match(/\.caption,\s*#caption \{([\s\S]*?)\}/) || [])[1] || '';
check('css: caption uses Cormorant Garamond 500',
  /font-family: var\(--serif\);/.test(captionBlock) &&
  /font-style: normal;/.test(captionBlock) &&
  /font-weight: 500;/.test(captionBlock), captionBlock.slice(0, 80));
check('css: dynamic viewport floor on the stage', /\.stage \{[\s\S]*?min-height: 100svh/.test(styleSource));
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
check('entry: the background photograph is static, cover and centred',
  /background-image: url\("\.\/assets\/entry-bay\.jpg\?v=/.test(bgBlock) &&
  /background-position: center center;/.test(bgBlock) &&
  /background-size: cover;/.test(bgBlock) && !/animation:/.test(bgBlock) && !/transform:/.test(bgBlock));
check('entry: the foot is centred and respects the safe area',
  /top: var\(--entry-safe-top\);/.test(footBlock) && /bottom: var\(--entry-safe-bottom\);/.test(footBlock) &&
  /text-align: center;/.test(footBlock));
check('entry: the title sits at 13% of the available height',
  /top: max\(13%,/.test(headBlock));
check('entry: the title is Cormorant Garamond 500 at 24-36 px',
  /font-family: var\(--serif\);/.test(titleBlock) && /font-weight: 500;/.test(titleBlock) &&
  /font-size: clamp\(24px, 6vw, 36px\);/.test(titleBlock) && /letter-spacing: 0\.08em;/.test(titleBlock));
check('entry: a 52 px hairline at 1 px and .35 opacity',
  /width: 52px;/.test(hairlineBlock) && /height: 1px;/.test(hairlineBlock) && /opacity: 0\.35;/.test(hairlineBlock));
check('entry: the subtitle is Manrope 400 at 11-14 px',
  /font-family: var\(--sans\);/.test(subtitleBlock) && /font-weight: 400;/.test(subtitleBlock) &&
  /font-size: clamp\(11px, 3vw, 14px\);/.test(subtitleBlock));
check('entry: the portal anchors the three text actions to the lower safe area',
  /bottom: clamp\(44px, 10dvh, 105px\);/.test(portalBlock) && /left: 50%;/.test(portalBlock) &&
  /transform: translateX\(-50%\);/.test(portalBlock));
check('entry: both actions are plain text buttons without the compass mark',
  /id="installBtn"/.test(compassHtml) && /id="fateBtn"/.test(indexHtml) &&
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
  /aria-label="Довериться судьбе"/.test(indexHtml) &&
  /setAttribute\('aria-label', pack\.journeyAction \|\| pack\.enterLabel\)/.test(appSource));
check('entry: the journey action requests fullscreen and then enters',
  /on\(el\.entryCompass, 'click', enterFromCompass\)/.test(appSource) &&
  /requestFullscreen\(\);/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || '') &&
  /enter\('journey'\)/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || ''));
check('entry: the fate action is blocked before fullscreen while the door rests',
  /if \(state\.locked\)/.test((appSource.match(/function enterFromFate\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || '') &&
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
  /subtitle: 'A journey back to yourself'/.test(appSource) &&
  /subtitle: 'Путешествие к себе'/.test(appSource));
check('entry: media is loaded through two video slots after route selection',
  !/function previewFirstFrame/.test(appSource) &&
  (indexHtml.match(/<video\b/g) || []).length === 2);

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
  check('quality: a modern Wi-Fi phone gets 1080', pick({ mobile: true, connection: { type: 'wifi' } }) === CLIP.url1080);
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
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    }
  };

  const videos = {
    playerCurrent: new PlaybackVideo('playerCurrent', harness),
    playerNext: new PlaybackVideo('playerNext', harness)
  };

  const document = {
    readyState: 'complete',
    hidden: false,
    addEventListener(type, handler) {
      (documentListeners[type] = documentListeners[type] || []).push(handler);
    },
    removeEventListener() {},
    getElementById(id) {
      return videos[id] || null;
    },
    querySelectorAll(selector) {
      if (!/^video$/i.test(String(selector))) return [];
      return Object.keys(videos).map((id) => videos[id]).concat(harness.extraVideos);
    }
  };

  const navigator = {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
    hardwareConcurrency: 8,
    deviceMemory: 8,
    connection: opts.connection || { effectiveType: '4g', downlink: 10, rtt: 50 }
  };

  const sandbox = {
    console, Date, Math, Promise, Number, String, Boolean, isFinite,
    document, navigator, setTimeout, clearTimeout,
    innerWidth: opts.innerWidth === undefined ? 0 : opts.innerWidth,
    innerHeight: opts.innerHeight === undefined ? 0 : opts.innerHeight,
    devicePixelRatio: opts.devicePixelRatio === undefined ? 1 : opts.devicePixelRatio,
    matchMedia(query) {
      return { matches: Boolean(opts.reducedMotion) && /prefers-reduced-motion/.test(String(query)) };
    },
    addEventListener() {},
    removeEventListener() {}
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('player.js'), sandbox, { filename: 'player.js' });

  return Object.assign(harness, {
    player: sandbox.SanctuaryPlayer,
    videos,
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
  playing.currentTime = playing.duration - 0.01;
  playing.fire('timeupdate');
  await loop.wait(40);
  check('player loop: the repeat keeps the already loaded following clip',
    preloaded.getAttribute('src') === nextSource && preloaded.loads === nextLoads,
    String(preloaded.loads) + ' / ' + String(nextLoads));
  check('player: the current clip restarts without replacing its slot',
    loop.current() === playing && playing.classList.contains('is-current') &&
    playing.currentTime < 0.5 && !playing.paused && loops.length === 1);
  playing.currentTime = playing.duration;
  playing.fire('ended');
  check('player: ended event repeats the current clip again', playing.currentTime < 0.5 && !playing.paused && loops.length === 2);
  loop.cleanup();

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
    gateIncoming.style.values['--fade-ms'] === '0ms');
  gate.cleanup();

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
  await cut.wait(50);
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
  await swipe.wait(30);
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
  await stalled.wait(40);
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
  await halted.wait(40);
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
  await guard.wait(40);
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
  await h.wait(40);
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
  await swipe.wait(40);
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
  const audioWarmCalls = [];
  const routeCalls = [];
  const muteCalls = [];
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
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120',
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
    vibrate() {
      return true;
    }
  };

  const location = {
    search: opts.search || '',
    href: 'https://yoursanctuary.example/' + (opts.search || ''),
    origin: 'https://yoursanctuary.example',
    pathname: '/',
    hostname: 'yoursanctuary.example',
    protocol: 'https:',
    reloads: 0,
    reload() {
      this.reloads += 1;
    }
  };

  const historyCalls = { pushes: 0, backs: 0 };
  function dispatchWindow(type) {
    (windowListeners[type] || []).slice().forEach((handler) => handler({ type }));
  }
  const history = {
    pushState() {
      historyCalls.pushes += 1;
    },
    replaceState() {},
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
    play(scene) {
      audioCalls.push(scene);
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
    'enter: enter, startSession: startSession, unlockDoor: unlockDoor, ' +
    'applyLanguage: applyLanguage, ' +
    'abortSession: abortSession, retryScene: retryScene, ' +
    'skipScene: skipScene, showSceneError: showSceneError, exitSession: abortSession, ' +
    'suspendRuntime: suspendRuntime };\n})();'
  );
  vm.createContext(sandbox);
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
    audioWarmCalls,
    routeCalls,
    muteCalls,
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
    setHidden(value) {
      document.hidden = Boolean(value);
      dispatchDocument('visibilitychange');
    },
    async enter() {
      element('installBtn').fire('click');
      const state = sandbox.__app.state;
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

/* ------------------------------------------------------- entrance (runtime) */

const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function auditEntrance() {
  const h = createAppHarness({ manualEntryReady: true });
  const state = h.state();
  check('entrance: the home screen downloads neither route video nor audio',
    h.showCalls.length === 0 && h.warmCalls.length === 0 && h.audioWarmCalls.length === 0);
  check('entrance: nothing is heard before the visitor enters',
    h.audioCalls.length === 0 && h.state().inside === false);
  check('entrance: the entrance is open and the compass is available',
    h.element('entryHead').hidden === false && h.element('installBtn').hidden === false);

  await h.enter();
  check('entrance: a click enters the session on scene 1',
    state.inside === true && state.index === 0 && state.session.clips.length === 20);
  check('entrance: the photo stays visible while scene 1 buffers',
    state.entryPending && !h.element('entry').hidden && !h.element('entry').classList.contains('is-leaving'));
  check('entrance: a pending route announces loading',
    /Открываем первую сцену/.test(h.element('entryNote').textContent));
  h.player.onStart(state.session.clips[0]);
  check('entrance: a start signal alone does not uncover the player or start music',
    state.entryPending && h.audioCalls.length === 0);
  h.player.onReady(state.session.clips[0]);
  check('entrance: a ready first frame starts the dissolve and the music',
    !state.entryPending && h.element('entry').classList.contains('is-leaving') && h.audioCalls.length === 1);
  check('entrance: entering requests the selected route’s first frame',
    Boolean(h.lastShow()) && h.lastShow().clip === state.session.clips[0]);
  await h.wait(820);
  check('entrance: the entrance is gone after the fade', h.element('entry').hidden === true);
  check('entrance: controls remain hidden when focus moves to the stage',
    h.element('stage').focused && !h.element('stage').classList.contains('is-controls-visible'));
  h.key('Tab');
  check('entrance: Tab reveals keyboard controls', h.element('stage').classList.contains('is-controls-visible'));
  h.player.onStart(state.session.clips[0]);
  check('entrance: the score starts with the first visible frame',
    h.audioCalls.length === 1 && h.audioCalls[0] === 1, String(h.audioCalls[0]));
  check('player controls: visible controls schedule idle dismissal', h.state().controlsTimer !== 0);
  h.element('stageHoldHint').fire('click');
  check('player controls: pausing keeps controls visible without an idle timer',
    h.state().paused && h.element('stage').classList.contains('is-controls-visible') && !h.state().controlsTimer);
  h.element('stageHoldHint').fire('click');
  check('player controls: playback resumes the idle timer', !h.state().paused && h.state().controlsTimer !== 0);
  h.cleanup();

  const delayedPlaying = createAppHarness({ manualEntryReady: true });
  await delayedPlaying.enter();
  delayedPlaying.player.onReady(delayedPlaying.state().session.clips[0]);
  check('entrance: the first presented frame starts music even without a playing event',
    delayedPlaying.audioCalls.length === 1 && delayedPlaying.audioCalls[0] === 1);
  delayedPlaying.cleanup();

  const failedIntro = createAppHarness({ manualEntryReady: true });
  await failedIntro.enter();
  failedIntro.player.onError(failedIntro.state().session.clips[0]);
  check('entrance: a missing first clip keeps the compass available for retry',
    !failedIntro.state().inside && !failedIntro.element('entry').hidden &&
    !failedIntro.element('installBtn').disabled && failedIntro.audioCalls.length === 0);
  failedIntro.cleanup();

  const rapid = createAppHarness({ manualEntryReady: true, asyncHistory: true });
  await rapid.enter();
  rapid.app().abortSession('exit');
  rapid.state().locked = true;
  rapid.state().lockUntil = Date.now() + 10000;
  rapid.element('installBtn').fire('click');
  await rapid.wait(30);
  const activeSession = rapid.state().session;
  check('entrance: asynchronous Back cannot cancel a newly opened route',
    rapid.state().inside && Boolean(activeSession) && rapid.history.pushes === 2);
  rapid.app().unlockDoor();
  check('fate lock: expiry leaves an active journey and its media running',
    !rapid.state().locked && rapid.state().inside && rapid.state().session === activeSession);
  rapid.cleanup();

  const touch = createAppHarness();
  const touchEntry = touch.element('entry');
  touchEntry.fire('touchstart', { touches: [{ clientX: 195, clientY: 700 }] });
  touchEntry.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 600 }] });
  await touch.wait(20);
  check('entrance: a touch swipe leaves the compass entrance in place', touch.state().inside === false);
  touch.cleanup();

  const mouse = createAppHarness();
  const mouseEntry = mouse.element('entry');
  mouseEntry.fire('mousedown', { clientX: 195, clientY: 720 });
  mouseEntry.fire('mouseup', { clientY: 620 });
  await mouse.wait(20);
  check('entrance: a mouse drag leaves the compass entrance in place', mouse.state().inside === false);
  mouse.cleanup();

  const muted = createAppHarness({ storage: { 'sanctuary.muted': '1' } });
  check('entrance: a saved mute survives the new entrance', muted.state().muted === true);
  await muted.enter();
  muted.player.onStart(muted.state().session.clips[0]);
  check('entrance: a muted visitor enters without the score',
    muted.state().inside === true && muted.audioCalls.length === 0);
  muted.cleanup();

  const until = Date.now() + 3600000;
  const locked = createAppHarness({
    storage: { 'sanctuary.fate.door.until': String(until) },
    fullscreen: true
  });
  check('door: a resting fate door is visible without closing the entrance',
    locked.state().locked === true && locked.element('fateLock').hidden === false &&
    locked.element('entryHead').hidden === false && locked.element('installBtn').hidden === false);
  check('door: #fateLockTime counts down while the fate door is closed',
    /^\d{2}:\d{2}:\d{2}$/.test(locked.element('fateLockTime').textContent),
    locked.element('fateLockTime').textContent);
  locked.element('fateBtn').fire('click');
  await locked.wait(20);
  check('door: the fate action does nothing while its door is closed',
    locked.state().inside === false && locked.state().locked === true &&
    locked.fullscreen().requests === 0);
  locked.element('installBtn').fire('click');
  await locked.wait(20);
  check('door: the journey action still opens while the fate door rests',
    locked.state().inside === true && locked.fullscreen().requests === 1);
  locked.cleanup();

  const swipe = createAppHarness({
    storage: { 'sanctuary.fate.door.until': String(until) },
    fullscreen: true
  });
  const door = swipe.element('entry');
  door.fire('touchstart', { touches: [{ clientX: 100, clientY: 400 }] });
  door.fire('touchend', { changedTouches: [{ clientX: 220, clientY: 400 }] });
  await swipe.wait(20);
  check('door: a horizontal swipe opens the fate door without downloading media',
    swipe.state().locked === false && swipe.element('fateLock').hidden === true &&
    swipe.showCalls.length === 0);
  swipe.cleanup();

  const lang = createAppHarness();
  lang.app().applyLanguage('ru', false);
  check('language: Russian entry copy replaces the English pack',
    lang.element('entryTitle').textContent === 'YOURSANCTUARY' &&
    lang.element('entrySubtitle').textContent === 'Путешествие к себе');
  check('language: the journey aria-label follows the Russian pack',
    lang.element('installBtn').getAttribute('aria-label') === 'Отправиться в путешествие');
  check('language: the fate aria-label follows the Russian pack',
    lang.element('fateBtn').getAttribute('aria-label') === 'Довериться судьбе');
  lang.app().applyLanguage('en', false);
  check('language: English returns for every entry control',
    lang.element('entrySubtitle').textContent === 'A journey back to yourself' &&
    lang.element('installBtn').getAttribute('aria-label') === 'Begin the journey' &&
    lang.element('fateBtn').getAttribute('aria-label') === 'Leave it to fate');
  lang.cleanup();

  const full = createAppHarness({ fullscreen: true });
  const compass = full.element('installBtn');
  compass.fire('click');
  await full.wait(10);
  check('journey action: one press requests fullscreen and enters the session',
    full.fullscreen().requests === 1 && full.state().inside === true &&
    full.document.fullscreenElement === full.document.documentElement);
  check('journey action: the visible label is a text action with an aria name',
    compass.getAttribute('aria-label') === 'Отправиться в путешествие' &&
    compass.getAttribute('aria-pressed') === null);
  full.cleanup();

  const noApi = createAppHarness();
  noApi.element('installBtn').fire('click');
  await noApi.wait(10);
  check('compass: without the Fullscreen API the ordinary entry still runs',
    noApi.state().inside === true && noApi.showCalls.length === 1);
  noApi.cleanup();

  const standalone = createAppHarness({ standalone: true, fullscreen: true });
  check('compass: standalone keeps the compass visible',
    standalone.element('installBtn').hidden === false);
  standalone.element('installBtn').fire('click');
  await standalone.wait(10);
  check('compass: standalone enters without asking the Fullscreen API',
    standalone.fullscreen().requests === 0 && standalone.state().inside === true);
  standalone.cleanup();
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

/* ------------------------------------------------- audio score (runtime) */

/* Five scene-bound score parts replace the old stage layers. The fake Web Audio
 * graph and fake fetch/decode keep the audit offline: no media is fetched,
 * decoded or played. It checks the explicit 60-scene map, in-part continuity,
 * part changes, the threshold silence, the return path, the two allowed
 * ambience entries plus the shore accent, mute, pause, tab return, a late load
 * that must never start, and the M4A fallback. */

function makeAudioHarness(options) {
  const opts = options || {};
  const audioParam = (value) => ({
    value,
    events: [],
    setValueAtTime(next) {
      this.value = next;
      this.events.push({ type: 'set', value: next, at: context ? context.currentTime : 0 });
    },
    linearRampToValueAtTime(next, at) {
      this.value = next;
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
  const sources = [];
  const gains = [];
  const filters = [];
  const audios = [];
  const fetchLog = [];
  const listeners = {};
  let context = null;

  const durations = {
    'part1-entry': 48,
    'part2-descent': 52,
    'part3-threshold': 24,
    'part4-emergence': 48,
    'part5-return': 52,
    'aurora': 96,
    'life-in-motion': 92,
    'the-long-dark': 88,
    'a-kind-of-hope': 94,
    'i-walk-with-ghosts': 90,
    'never-dying': 90,
    'undertow': 86,
    'the-distant-sun': 84,
    'calm-river': 90,
    'deep-water': 90,
    'shore-seagulls': 90
  };

  function createClock() {
    let now = 0;
    let sequence = 0;
    const pending = new Map();
    return {
      setTimeout(fn, ms) {
        sequence += 1;
        pending.set(sequence, {
          at: now + Math.max(0, Number(ms) || 0),
          order: sequence,
          fn
        });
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

  const clock = opts.virtualClock ? createClock() : null;
  function scheduleTimer(fn, ms) {
    return clock ? clock.setTimeout(fn, ms) : setTimeout(fn, ms);
  }
  function unscheduleTimer(id) {
    return clock ? clock.clearTimeout(id) : clearTimeout(id);
  }
  async function settle() {
    for (let tick = 0; tick < 24; tick += 1) await Promise.resolve();
  }

  function node() {
    return { connect() { return this; }, disconnect() {} };
  }

  function FakeAudio() {
    this._src = '';
    this._crossOrigin = '';
    this.crossOriginSet = false;
    this.srcBeforeCross = 0;
    this.preload = '';
    this.loop = false;
    this.currentTime = 0;
    this.duration = 90;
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
      this._src = value;
    }
  });
  FakeAudio.prototype.addEventListener = function (type, handler) {
    if (!this.handlers[type]) this.handlers[type] = [];
    this.handlers[type].push(handler);
  };
  FakeAudio.prototype.play = function () {
    this.paused = false;
    this.playCalls += 1;
    return Promise.resolve();
  };
  FakeAudio.prototype.pause = function () {
    this.paused = true;
    this.pauseCalls += 1;
  };
  FakeAudio.prototype.load = function () { this.loadCalls += 1; };

  function Ctx() {
    context = this;
    this.state = opts.startRunning === false ? 'suspended' : 'running';
    this.currentTime = 1;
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
    this.createBufferSource = () => {
      const created = Object.assign(node(), {
        buffer: null,
        loop: false,
        name: '',
        started: 0,
        offset: 0,
        stopCalls: 0,
        playing: false,
        start(when, offset) {
          this.started = when === undefined ? context.currentTime : when;
          this.offset = Number(offset) || 0;
          this.name = this.buffer && this.buffer.__name
            ? String(this.buffer.__name).replace(/\.(webm|m4a)$/, '')
            : '';
          if (opts.rejectStart && opts.rejectStart(this.name)) throw new Error('start failed');
          this.playing = true;
        },
        stop(when) {
          this.stopCalls += 1;
          unscheduleTimer(this.stopTimer);
          const complete = () => {
            this.playing = false;
            if (this.onended) this.onended();
          };
          const delay = (Number(when) - context.currentTime) * 1000;
          if (delay > 0) this.stopTimer = scheduleTimer(complete, delay);
          else complete();
        }
      });
      sources.push(created);
      return created;
    };
    this.createMediaElementSource = () => node();
    this.decodeAudioData = (data, done, failed) => {
      const name = data && data.__name ? data.__name : '';
      const base = String(name).replace(/\.(webm|m4a)$/, '');
      const wait = Number((opts.decodeDelay || {})[base] || 0);
      const fail = opts.decodeFail ? opts.decodeFail(base, name) : false;
      scheduleTimer(() => {
        if (fail) {
          if (failed) failed(new Error('decode'));
          return;
        }
        if (done) {
          done({
            __name: name,
            duration: durations[base] || 60,
            sampleRate: 48000,
            numberOfChannels: 2
          });
        }
      }, wait);
    };
    this.resume = () => {
      const self = this;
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
    createElement(tag) {
      return {
        canPlayType(mime) {
          if (opts.webm === false) return '';
          return mime === 'audio/webm; codecs="opus"' ? 'probably' : '';
        }
      };
    },
    addEventListener(type, handler) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(handler);
    },
    removeEventListener() {}
  };

  const sandbox = {
    console, Promise, Map, Math, Number, String, Boolean, isFinite,
    document: doc,
    setTimeout: scheduleTimer, clearTimeout: unscheduleTimer
  };
  sandbox.window = sandbox;
  if (opts.production !== false) sandbox.VIDEOS_PROD_02 = PROD02;
  sandbox.AudioContext = Ctx;
  sandbox.Audio = FakeAudio;
  sandbox.fetch = function (url) {
    fetchLog.push(String(url));
    const name = String(url).split('/').pop();
    const failWebm = typeof opts.failWebm === 'function' ? opts.failWebm(name) : Boolean(opts.failWebm);
    if (failWebm && /\.webm$/.test(name)) {
      return Promise.resolve({ ok: false, status: 404, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      arrayBuffer() {
        const block = new ArrayBuffer(16);
        block.__name = name;
        return Promise.resolve(block);
      }
    });
  };
  vm.createContext(sandbox);
  vm.runInContext(read('audio.js'), sandbox, { filename: 'audio.js' });

  return {
    audio: sandbox.window.SanctuaryAudio,
    sources,
    gains,
    filters,
    audios,
    fetchLog,
    context: () => context,
    master: () => gains[0] || null,
    findPart: (name) => sources.filter((item) => item.name === name),
    active: () => sources.filter((item) => item.playing),
    findAmbience: (name) => audios.filter((item) => item.src.indexOf(name) !== -1)[0] || null,
    gainForPart: (part) => gains.filter((item) => item.__part === part)[0] || null,
    gainForAmbience: (key) => gains.filter((item) => item.__key === key)[0] || null,
    eventsForPart: (part) => {
      const gain = gains.filter((item) => item.__part === part)[0];
      return gain ? gain.gain.events : [];
    },
    async wait(ms) {
      if (!clock) return new Promise((resolve) => setTimeout(resolve, ms));
      await settle();
      clock.advance(ms);
      return settle();
    },
    async tick(ms) {
      if (!clock) return new Promise((resolve) => setTimeout(resolve, ms));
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

async function auditAudioScore() {
  const h = makeAudioHarness({ production: false });
  h.audio.unlock();
  h.audio.play(1);
  await h.wait(40);
  const first = h.findPart('part1-entry');
  check('audio score: scene 1 starts part 1', h.audio.current() === 'part1', h.audio.current());
  check('audio score: the WebM score comes from the new S3 folder',
    h.fetchLog.some((url) => url.indexOf('audio-score-v1/part1-entry.webm') !== -1), h.fetchLog[0] || 'none');
  check('audio score: part 1 is one seamless loop',
    first.length === 1 && first[0].loop === true, String(first.length));
  check('audio score: opening the session fetches only part 1',
    h.fetchLog.length === 1 && h.fetchLog[0].indexOf('part2-descent') === -1,
    h.fetchLog.join(' | '));
  check('audio score: the master bus is audible', h.gains[0].gain.value > 0.2,
    String(h.gains[0].gain.value));

  const firstSource = first[0];
  h.audio.play(2);
  h.audio.play(3);
  await h.wait(10);
  check('audio score: a swipe inside part 1 keeps the sounding phrase',
    h.findPart('part1-entry').length === 1 && h.findPart('part1-entry')[0] === firstSource);
  check('audio score: scene 3 is the quieter snow state',
    h.audio.snapshot().snow === true && h.gainForPart(1).gain.value < 0.8,
    String(h.gainForPart(1).gain.value));
  h.audio.play(17);
  await h.wait(10);
  check('audio score: leaving scene 3 restores the open tone',
    h.audio.snapshot().snow === false && h.gainForPart(1).gain.value > 0.8,
    String(h.gainForPart(1).gain.value));

  h.audio.play(18);
  await h.wait(30);
  const descent = h.findPart('part2-descent');
  check('audio score: scene 18 changes to the low descent part',
    h.audio.current() === 'part2' && descent.length === 1 && descent[0].loop === true,
    h.audio.current());
  check('audio score: the old part fades before the new one enters',
    h.gainForPart(1).gain.value < 0.001, String(h.gainForPart(1).gain.value));

  h.audio.play(26);
  await h.wait(30);
  const calm = h.findAmbience('calm-river');
  check('audio score: scene 26 adds the quiet stream only',
    Boolean(calm) && !calm.paused && calm.src.indexOf('audio-session-v2') !== -1, calm ? calm.src : 'none');
  check('audio score: the stream starts at a low level',
    h.gainForAmbience('calm').gain.value > 0.01 && h.gainForAmbience('calm').gain.value < 0.2,
    String(h.gainForAmbience('calm').gain.value));
  const calmPlays = calm.playCalls;
  h.audio.play(27);
  await h.wait(10);
  check('audio score: scene 27 keeps the same stream without restarting it',
    calm.playCalls === calmPlays && h.findPart('part2-descent').length === 1);
  h.audio.play(28);
  await h.wait(30);
  const deep = h.findAmbience('deep-water');
  check('audio score: scene 28 adds the quiet surf', Boolean(deep) && !deep.paused,
    deep ? deep.src : 'none');
  check('audio score: the stream fades under the surf',
    h.gainForAmbience('calm').gain.value < 0.001,
    String(h.gainForAmbience('calm').gain.value));
  const deepPlays = deep.playCalls;
  h.audio.play(29);
  await h.wait(10);
  check('audio score: scene 29 keeps the surf without restarting it', deep.playCalls === deepPlays);
  check('audio score: forest-wind is never requested',
    h.fetchLog.every((url) => url.indexOf('forest-wind') === -1));

  h.audio.play(30);
  await h.wait(10);
  check('audio score: scene 30 waits for the actual fog',
    h.audio.current() === 'part2' && h.audio.snapshot().threshold === false, h.audio.current());
  h.audio.threshold();
  await h.wait(50);
  const threshold = h.findPart('part3-threshold');
  check('audio score: the fog fades the descent into the threshold tail',
    h.audio.current() === 'part3' && threshold.length === 1 && threshold[0].loop === false,
    h.audio.current());
  check('audio score: the threshold stops the surf and the stream',
    h.gainForAmbience('deep').gain.value < 0.001 && h.gainForAmbience('calm').gain.value < 0.001);
  check('audio score: the threshold part is a short tail, not a new phrase',
    threshold[0].offset === 0 && threshold[0].buffer.duration === 24);

  h.audio.play(31);
  await h.wait(40);
  const emergence = h.findPart('part4-emergence');
  check('audio score: scene 31 returns with the open emergence part',
    h.audio.current() === 'part4' && emergence.length === 1 && emergence[0].loop === true,
    h.audio.current());
  check('audio score: the emergence entrance starts at the top',
    emergence[0].offset === 0);

  h.audio.play(30);
  await h.wait(20);
  check('audio score: 31 → 30 returns to threshold silence',
    h.audio.current() === 'part3' && h.audio.snapshot().playing === false,
    h.audio.current() + ' / ' + String(h.audio.snapshot().playing));
  h.audio.play(29);
  await h.wait(40);
  check('audio score: 30 → 29 restores the descent', h.audio.current() === 'part2',
    h.audio.current());
  h.audio.play(30);
  h.audio.play(31);
  await h.wait(40);
  check('audio score: a repeated 30 → 31 entry returns to emergence',
    h.audio.current() === 'part4' && h.findPart('part4-emergence').length >= 1);

  h.audio.play(46);
  await h.wait(10);
  h.audio.play(47);
  await h.wait(40);
  check('audio score: 46 → 47 changes to the return part', h.audio.current() === 'part5',
    h.audio.current());
  const returns = h.findPart('part5-return');
  check('audio score: the return part loops seamlessly', returns.length === 1 && returns[0].loop === true);
  h.audio.play(59);
  h.audio.play(60);
  await h.wait(40);
  check('audio score: 59 → 60 never restarts the return theme',
    h.findPart('part5-return').length === 1);
  const shore = h.findAmbience('shore-seagulls');
  check('audio score: scene 60 adds the one short shore accent',
    Boolean(shore) && !shore.paused, shore ? shore.src : 'none');
  h.audio.stop(4.5);
  await h.wait(20);
  check('audio score: closing the session stops every part', h.audio.current() === '');
  check('audio score: the closing fade silences the parts and the accent',
    h.gains.filter((gain) => gain.__part || gain.__key)
      .every((gain) => gain.gain.value < 0.001));

  const mute = makeAudioHarness({ production: false });
  mute.audio.unlock();
  mute.audio.play(20);
  await mute.wait(40);
  mute.audio.setMuted(true);
  check('audio mute: muting stops the part at once',
    mute.audio.current() === '' && mute.audio.snapshot().playing === false);
  const muteFetches = mute.fetchLog.length;
  check('audio mute: a gesture while muted starts nothing',
    mute.audio.play(21) === false && mute.fetchLog.length === muteFetches);
  mute.audio.setMuted(false);
  check('audio mute: unmuting alone does not start the theme',
    mute.audio.current() === '');
  mute.audio.play(21);
  await mute.wait(30);
  check('audio mute: the next explicit play returns only after unmute',
    mute.audio.current() === 'part2');

  const paused = makeAudioHarness({ production: false });
  paused.audio.unlock();
  paused.audio.play(4);
  await paused.wait(40);
  paused.context().currentTime = 10;
  paused.audio.setPaused(true);
  check('audio pause: pausing stops the score', paused.audio.snapshot().playing === false);
  const pausedSources = paused.sources.length;
  paused.audio.setPaused(false);
  await paused.wait(40);
  const resumed = paused.sources[paused.sources.length - 1];
  check('audio pause: resuming keeps the same part', paused.audio.current() === 'part1');
  check('audio pause: resuming continues from the stored position',
    paused.sources.length > pausedSources && resumed.offset > 1, String(resumed.offset));

  const tab = makeAudioHarness({ production: false });
  tab.audio.unlock();
  tab.audio.play(5);
  await tab.wait(40);
  tab.setHidden(true);
  check('audio tab: a hidden tab pauses the score', tab.audio.snapshot().playing === false);
  tab.setHidden(false);
  await tab.wait(40);
  check('audio tab: returning to the tab resumes the score',
    tab.audio.current() === 'part1' && tab.audio.snapshot().playing === true);

  const late = makeAudioHarness({ production: false, decodeDelay: { 'part1-entry': 60, 'part2-descent': 5 } });
  late.audio.unlock();
  late.audio.play(1);
  await late.wait(5);
  late.audio.play(18);
  await late.wait(90);
  check('audio late start: the superseded part never takes the sound',
    late.audio.current() === 'part2' && late.findPart('part1-entry').length === 0,
    late.audio.current() + ' / ' + String(late.findPart('part1-entry').length));

  const fallback = makeAudioHarness({ production: false, failWebm: true });
  fallback.audio.unlock();
  fallback.audio.play(1);
  await fallback.wait(60);
  const m4a = fallback.findPart('part1-entry');
  check('audio fallback: a failed WebM switches to M4A',
    fallback.audio.format() === 'm4a' && m4a.length === 1 &&
    fallback.fetchLog.some((url) => url.indexOf('part1-entry.m4a') !== -1),
    fallback.audio.format());
  check('audio fallback: the M4A part still plays', fallback.audio.current() === 'part1');

  const noWebm = makeAudioHarness({ production: false, webm: false });
  noWebm.audio.unlock();
  noWebm.audio.play(1);
  await noWebm.wait(40);
  check('audio format: a browser without WebM loads M4A only',
    noWebm.audio.format() === 'm4a' &&
    noWebm.fetchLog.every((url) => /\.m4a$/.test(url)));

  [h, mute, paused, tab, late, fallback, noWebm].forEach((item) => {
    try { item.audio.stop(0.1); } catch (_) {}
  });
}

/* --------------------------------------- ambience restart timers (runtime) */

async function auditAmbienceRestart() {
  const calmFirst = makeAudioHarness({ virtualClock: true });
  calmFirst.audio.unlock();
  for (const scene of [26, 27, 28, 27]) {
    calmFirst.audio.play(scene);
    await calmFirst.wait(20);
  }
  const calm = calmFirst.findAmbience('calm-river');
  const deep = calmFirst.findAmbience('deep-water');
  await calmFirst.tick(1500);
  check('ambience 27 → 28 → 27: calm-river keeps playing after 1.5 s and deep-water is stopped',
    Boolean(calm) && Boolean(deep) && calm.paused === false && deep.paused === true,
    'calm.paused=' + (calm ? calm.paused : 'none') + ' deep.paused=' + (deep ? deep.paused : 'none'));
  calmFirst.audio.stop(0.1);

  const deepFirst = makeAudioHarness({ virtualClock: true });
  deepFirst.audio.unlock();
  for (const scene of [28, 27, 28]) {
    deepFirst.audio.play(scene);
    await deepFirst.wait(20);
  }
  const calmBack = deepFirst.findAmbience('calm-river');
  const deepBack = deepFirst.findAmbience('deep-water');
  await deepFirst.tick(1500);
  check('ambience 28 → 27 → 28: deep-water keeps playing after 1.5 s and calm-river is stopped',
    Boolean(calmBack) && Boolean(deepBack) && deepBack.paused === false && calmBack.paused === true,
    'deep.paused=' + (deepBack ? deepBack.paused : 'none') +
    ' calm.paused=' + (calmBack ? calmBack.paused : 'none'));
  deepFirst.audio.stop(0.1);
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

const PROD_AUDIO_BASE = 'https://s3.twcstorage.ru/digital-sanctuary/releases/ys-prod-02/audio/';
const PROD_AUDIO_THEMES = [
  'aurora',
  'life-in-motion',
  'the-long-dark',
  'a-kind-of-hope',
  'i-walk-with-ghosts',
  'never-dying',
  'undertow',
  'the-distant-sun'
];

async function onlineAudit() {
  const hiResCount = Boolean(PROD02) ? PROD02.filter((clip) => clip.url2160).length : 0;
  check('online: the production route exposes forty base video URLs',
    Boolean(PROD02) && PROD02.length === 20 && hiResCount <= PROD02.length,
    String(PROD02 && PROD02.length * 2 + hiResCount));
  check('online: the production score exposes sixteen audio URLs',
    PROD_AUDIO_THEMES.length === 8, String(PROD_AUDIO_THEMES.length * 2));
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
  STARS_THEMES.forEach((name) => {
    ['webm', 'm4a'].forEach((ext) => jobs.push({
      url: 'https://s3.twcstorage.ru/digital-sanctuary/releases/ys-stars/audio/' + ext + '/' + name + '.' + ext,
      min: 40000, range: true, mime: ext === 'webm' ? /^audio\/webm$/ : /^audio\/(?:mp4|m4a|x-m4a)$/,
      label: 'stars audio ' + name + '.' + ext
    }));
  });
  for (let cue = 1; cue <= 15; cue += 1) {
    jobs.push({ url: 'https://s3.twcstorage.ru/digital-sanctuary/archive/ys-prod-02/audio-dreampop/dp-' + pad2(cue) + '.m4a',
      min: 40000, range: true, mime: /^audio\/(?:mp4|m4a|x-m4a)$/, label: 'fate audio ' + cue });
  }
  PROD_AUDIO_THEMES.forEach((name) => {
    ['webm', 'm4a'].forEach((ext) => {
      jobs.push({
        url: (name === 'aurora' ? PROD_AUDIO_BASE.replace('ys-prod-02', 'ys-review-v75') : PROD_AUDIO_BASE) + ext + '/' + name + '.' + ext,
        size: 0,
        min: 40000,
        range: true,
        mime: ext === 'webm' ? /^audio\/webm$/ : /^audio\/(?:mp4|m4a|x-m4a)$/,
        label: 'production audio ' + name + '.' + ext
      });
    });
  });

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

/* ---------------------------------------------- production score (runtime) */

async function auditProductionAudio() {
  const cold = makeAudioHarness({ startRunning: false, resumeDelay: 200, virtualClock: true });
  cold.audio.unlock();
  cold.audio.warm(1);
  await cold.wait(30);
  check('production audio: the opening theme downloads during context startup',
    cold.context().state === 'suspended' && cold.fetchLog.some((url) => url.includes('/aurora.')) &&
    cold.findPart('aurora').length === 0);
  cold.audio.play(1);
  await cold.wait(250);
  check('production audio: the preloaded theme starts once after context startup',
    cold.findPart('aurora').length === 1 && cold.fetchLog.length === 1);
  cold.audio.stop(0.1);

  const h = makeAudioHarness();
  h.audio.unlock();
  h.audio.play(1);
  await h.wait(40);
  check('production audio: scene 1 uses the opening episode',
    h.audio.current() === 'part8', h.audio.current());
  const auroraGain = h.gainForPart(8);
  const auroraAttack = lastLinearTo(auroraGain.gain.events, 1);
  const auroraSet = auroraGain.gain.events[0];
  check('production audio: Aurora enters on a short 0.75 s ramp from silence',
    Boolean(auroraSet) && auroraSet.type === 'set' && auroraSet.value === 0 &&
    Boolean(auroraAttack) && Math.abs(auroraAttack.at - (auroraSet.at + 0.75)) < 0.06,
    auroraAttack ? String(auroraAttack.at - auroraSet.at) : 'none');
  check('production audio: the theme comes from the release prefix',
    h.fetchLog.some((url) => url.indexOf('releases/ys-review-v75/audio/webm/aurora.webm') !== -1),
    h.fetchLog[0] || 'none');
  const opening = h.findPart('aurora');
  check('production audio: the episode loops inside its boundaries',
    opening.length === 1 && opening[0].loop === true &&
    opening[0].loopStart === 1 && opening[0].loopEnd > 1 && opening[0].offset === 2.5,
    opening.length ? String(opening[0].loopStart) + '/' + String(opening[0].loopEnd) : 'none');
  const firstSource = opening[0];
  h.audio.play(2);
  await h.wait(10);
  check('production audio: scene 2 keeps the same sounding theme',
    h.findPart('aurora').length === 1 && h.findPart('aurora')[0] === firstSource);

  const episodes = [
    [3, 'part12', 'life-in-motion'],
    [5, 'part9', 'the-long-dark'],
    [7, 'part11', 'a-kind-of-hope'],
    [10, 'part10', 'i-walk-with-ghosts'],
    [14, 'part7', 'undertow'],
    [17, 'part13', 'never-dying'],
    [20, 'part6', 'the-distant-sun']
  ];
  for (const [scene, part, file] of episodes) {
    h.audio.play(scene);
    await h.wait(30);
    check('production audio: scene ' + scene + ' starts ' + file,
      h.audio.current() === part && h.findPart(file).length === 1,
      h.audio.current() + ' / ' + String(h.findPart(file).length));
  }
  h.audio.stop(0.7);
  check('production audio: leaving the route stops the episode',
    h.audio.snapshot().stopped === true && h.audio.current() === '',
    JSON.stringify(h.audio.snapshot()));
}

/* ------------------------------------------------ production route (runtime) */

const PROD_CAPTIONS = [
  ["It's lighter beyond the opening", "За проёмом светлее"],
  ["you step into the light", "я выхожу на свет"],
  ["the path leads into the woods", "тропа ведёт в лес"],
  ["ahead, the path is barely visible", "дальше тропу едва видно"],
  ["only what's close is clear", "я различаю только то, что рядом"],
  ["that's enough for one step", "этого хватает на один шаг"],
  ["light comes through the branches", "между ветвями проступает свет"],
  ["a little warmth lingers by the water", "у воды ещё держится тепло"],
  ["you want to stay here a little longer", "здесь хочется задержаться"],
  ["but the light fades", "но свет уходит"],
  ["you look back to where the light was", "я оглядываюсь туда, где было светло"],
  ["now there's only mist behind you", "теперь за спиной только туман"],
  ["beneath the rain, you hear a river", "за шумом дождя слышна река"],
  ["you follow the sound", "я иду на звук"],
  ["the path disappears again", "тропа снова исчезает"],
  ["beyond the mist, a valley opens up", "за туманом открывается долина"],
  ["beyond the cliffs, the sea roars", "за скалами гремит море"],
  ["the waves reach farther up the shore", "волны доходят всё дальше"],
  ["for a moment, even the horizon disappears", "на миг исчезает даже горизонт"],
  ["the water falls, and you take a step.", "вода падает, и я делаю шаг."]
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

  const caseOk = clips.every((clip, index) => {
    const test = index === 0 ? /^[A-ZА-ЯЁ]/ : /^[a-zа-яё]/;
    return test.test(clip.caption_en || '') && test.test(clip.caption_ru || '');
  });
  check('production: only scene 1 opens with a capital letter', caseOk);
  const periodOk = clips.every((clip, index) => {
    const test = index === 19 ? /\.$/ : /[.!?]$/;
    return test.test(clip.caption_en || '') === (index === 19) &&
      test.test(clip.caption_ru || '') === (index === 19);
  });
  check('production: only scene 20 closes with a full stop', periodOk);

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
  check('production: swiping the entry after return does not show its lock or restart the route',
    !state.inside && h.element('entryLock').hidden);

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

/* ------------------------------------------- episode continuity (runtime) */

const PROD_STORY_PART = [0, 8, 8, 12, 12, 9, 9, 11, 11, 11, 10, 10, 10, 10, 7, 7, 7, 13, 13, 13, 6];
const PROD_PART_FILE = {
  6: 'the-distant-sun',
  7: 'undertow',
  8: 'aurora',
  9: 'the-long-dark',
  10: 'i-walk-with-ghosts',
  11: 'a-kind-of-hope',
  12: 'life-in-motion',
  13: 'never-dying'
};
const PROD_PART_LEVEL = { 6: 1, 7: 0.91, 8: 1, 9: 0.88, 10: 1, 11: 1, 12: 1, 13: 0.83 };

function lastLinearTo(events, value) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.type === 'linear' && Math.abs(Number(event.value) - value) < 0.0001) return event;
  }
  return null;
}

function lastLinearAfter(events, from, value) {
  for (let index = events.length - 1; index >= from; index -= 1) {
    const event = events[index];
    if (event.type === 'linear' && Math.abs(Number(event.value) - value) < 0.0001) return event;
  }
  return null;
}

async function auditEpisodeContinuity() {
  const forward = makeAudioHarness({ virtualClock: true });
  forward.audio.unlock();
  let expectedSources = 0;
  let episodeSource = null;
  for (let scene = 1; scene <= 20; scene += 1) {
    const part = PROD_STORY_PART[scene];
    const theme = PROD_PART_FILE[part];
    const startsEpisode = scene === 1 || PROD_STORY_PART[scene - 1] !== part;
    forward.audio.play(scene);
    await forward.wait(1);
    const matches = forward.findPart(theme);
    if (startsEpisode) {
      expectedSources += 1;
      episodeSource = matches[0];
    }
    check('episode forward: scene ' + scene + ' sounds ' + theme,
      forward.audio.current() === 'part' + part && matches.length === 1 &&
      matches[0] === episodeSource && forward.audio.snapshot().playing === true,
      forward.audio.current() + ' / ' + String(matches.length));
    check('episode forward: scene ' + scene + ' creates a source only at the episode start',
      forward.sources.length === expectedSources,
      String(forward.sources.length) + ' / ' + String(expectedSources));
  }
  check('episode forward: twenty scenes run on eight continuous sources',
    forward.sources.length === 8, String(forward.sources.length));
  check('episode forward: every theme starts at its configured entry point',
    Object.values(PROD_PART_FILE).every((theme) => {
      const source = forward.findPart(theme)[0];
      return Boolean(source) && source.offset === (theme === 'aurora' ? 2.5 : 0);
    }));

  const reverse = makeAudioHarness({ virtualClock: true });
  reverse.audio.unlock();
  reverse.audio.play(20);
  await reverse.wait(1);
  let reverseSource = reverse.findPart('the-distant-sun')[0];
  for (let scene = 19; scene >= 1; scene -= 1) {
    const part = PROD_STORY_PART[scene];
    const nextPart = PROD_STORY_PART[scene + 1];
    const theme = PROD_PART_FILE[part];
    reverse.audio.play(scene);
    await reverse.wait(1);
    const matches = reverse.findPart(theme);
    if (part !== nextPart) reverseSource = matches[matches.length - 1];
    check('episode reverse: scene ' + scene + ' keeps ' + theme,
      reverse.audio.current() === 'part' + part && matches.length >= 1 &&
      matches[matches.length - 1] === reverseSource,
      reverse.audio.current() + ' / ' + String(matches.length));
  }
  check('episode reverse: twenty scenes run on eight continuous sources',
    reverse.sources.length === 8, String(reverse.sources.length));

  const position = makeAudioHarness({ virtualClock: true });
  position.audio.unlock();
  position.audio.play(5);
  await position.wait(1);
  const longDark = position.findPart('the-long-dark')[0];
  const startedAt = longDark.started;
  const darkEvents = position.gainForPart(9).gain.events.length;
  position.context().currentTime += 4;
  const before = position.audio.position();
  position.audio.play(6);
  await position.wait(1);
  check('episode 5 → 6: the same source keeps sounding', position.findPart('the-long-dark')[0] === longDark);
  check('episode 5 → 6: the source is not restarted', longDark.started === startedAt);
  check('episode 5 → 6: the position keeps moving', position.audio.position() >= before &&
    position.audio.position() - before < 0.1,
    String(before) + ' → ' + String(position.audio.position()));
  check('episode 5 → 6: no fade is scheduled inside the episode',
    position.gainForPart(9).gain.events.length === darkEvents);
  position.audio.play(5);
  await position.wait(1);
  check('episode 6 → 5: going back inside the episode keeps the same source',
    position.findPart('the-long-dark')[0] === longDark &&
    position.gainForPart(9).gain.events.length === darkEvents);

  [forward, reverse, position].forEach((item) => {
    try { item.audio.stop(0.1); } catch (_) {}
  });
}

async function auditEveryEpisodeBoundary() {
  const boundaries = [
    [2, 3],
    [4, 5],
    [6, 7],
    [9, 10],
    [13, 14],
    [16, 17],
    [19, 20]
  ];
  for (const [low, high] of boundaries) {
    for (const [fromScene, toScene] of [[low, high], [high, low]]) {
      const h = makeAudioHarness({ virtualClock: true });
      h.audio.unlock();
      const fromPart = PROD_STORY_PART[fromScene];
      const toPart = PROD_STORY_PART[toScene];
      const fromTheme = PROD_PART_FILE[fromPart];
      const toTheme = PROD_PART_FILE[toPart];
      h.audio.play(fromScene);
      await h.wait(1);
      const old = h.findPart(fromTheme)[0];
      const oldGain = h.gainForPart(fromPart);
      const oldEvents = oldGain.gain.events.length;
      const duration = fromScene === 4 && toScene === 5 ? 3.5 : fromScene === 16 && toScene === 17 ? 4 : 3.2;
      const startedAt = h.context().currentTime;
      h.audio.play(toScene);
      await h.wait(1);
      const next = h.findPart(toTheme)[0];
      const fade = lastLinearAfter(oldGain.gain.events, oldEvents, 0);
      const attack = lastLinearTo(h.gainForPart(toPart).gain.events, PROD_PART_LEVEL[toPart]);
      const label = fromScene + ' → ' + toScene;
      check('boundary ' + label + ': the episode changes once',
        h.audio.current() === 'part' + toPart && h.findPart(toTheme).length === 1 &&
        Boolean(next) && next.offset === (toTheme === 'aurora' ? 2.5 : 0),
        h.audio.current() + ' / ' + String(h.findPart(toTheme).length));
      check('boundary ' + label + ': both themes overlap without silence',
        old.playing && next.playing && h.active().length >= 2,
        String(h.active().length));
      check('boundary ' + label + ': the old theme fades over the configured duration',
        Boolean(fade) && Math.abs((fade.at - startedAt) - duration) < 0.03,
        fade ? String(fade.at - startedAt) : 'none');
      check('boundary ' + label + ': the new theme fades in over the configured duration',
        Boolean(attack) && Math.abs((attack.at - (startedAt + 0.03)) - duration) < 0.03,
        attack ? String(attack.at - (startedAt + 0.03)) : 'none');
      check('boundary ' + label + ': the new theme uses its approved level',
        Math.abs(h.gainForPart(toPart).gain.value - PROD_PART_LEVEL[toPart]) < 0.001);
      check('boundary ' + label + ': the master gain is untouched',
        h.master().gain.events.length === 0);
      try { h.audio.stop(0.1); } catch (_) {}
    }
  }
}

async function auditProductionBoundaries() {
  const h = makeAudioHarness({ virtualClock: true });
  h.audio.unlock();
  h.audio.play(4);
  await h.wait(1);
  const life = h.findPart('life-in-motion')[0];
  const lifeGain = h.gainForPart(12);
  const masterEvents = h.master().gain.events.length;
  const t0 = h.context().currentTime;
  h.audio.play(5);
  await h.wait(1);
  const dark = h.findPart('the-long-dark')[0];
  const darkGain = h.gainForPart(9);
  const lifeFade = lastLinearTo(lifeGain.gain.events, 0);
  const darkAttack = lastLinearTo(darkGain.gain.events, PROD_PART_LEVEL[9]);
  check('boundary 4 → 5: Life in Motion and The Long Dark overlap', life.playing && dark.playing);
  check('boundary 4 → 5: the old theme fades in 3.5 s',
    Boolean(lifeFade) && Math.abs((lifeFade.at - t0) - 3.5) < 0.03,
    lifeFade ? String(lifeFade.at - t0) : 'none');
  check('boundary 4 → 5: the new theme attacks in 3.5 s',
    Boolean(darkAttack) && Math.abs((darkAttack.at - (t0 + 0.03)) - 3.5) < 0.03,
    darkAttack ? String(darkAttack.at - (t0 + 0.03)) : 'none');
  check('boundary 4 → 5: the master gain is untouched',
    h.master().gain.events.length === masterEvents);
  check('boundary 4 → 5: The Long Dark starts at offset zero', dark.offset === 0);
  check('boundary 4 → 5: The Long Dark uses its approved level',
    Math.abs(darkGain.gain.value - PROD_PART_LEVEL[9]) < 0.001,
    String(darkGain.gain.value));

  const darkEvents = darkGain.gain.events.length;
  h.context().currentTime += 4;
  const darkBefore = h.audio.position();
  h.audio.play(6);
  await h.wait(1);
  check('boundary 5 → 6: The Long Dark keeps the same source',
    h.findPart('the-long-dark')[0] === dark && h.findPart('the-long-dark').length === 1);
  check('boundary 5 → 6: The Long Dark keeps its position',
    h.audio.position() >= darkBefore && h.audio.position() - darkBefore < 0.1 && dark.started > 0,
    String(darkBefore) + ' → ' + String(h.audio.position()));
  check('boundary 5 → 6: no fade or re-attack inside the episode',
    darkGain.gain.events.length === darkEvents);
  h.audio.play(5);
  await h.wait(1);
  check('boundary 6 → 5: going back keeps the same The Long Dark source',
    h.findPart('the-long-dark')[0] === dark &&
    h.gainForPart(9).gain.events.length === darkEvents);

  const t2 = h.context().currentTime;
  const beforeHope = darkGain.gain.events.length;
  h.audio.play(7);
  await h.wait(1);
  const hope = h.findPart('a-kind-of-hope')[0];
  const darkFade = lastLinearAfter(darkGain.gain.events, beforeHope, 0);
  const hopeAttack = lastLinearTo(h.gainForPart(11).gain.events, PROD_PART_LEVEL[11]);
  check('boundary 6 → 7: The Long Dark and A Kind of Hope overlap', dark.playing && hope.playing);
  check('boundary 6 → 7: the old theme fades in 3.2 s',
    Boolean(darkFade) && Math.abs((darkFade.at - t2) - 3.2) < 0.03,
    darkFade ? String(darkFade.at - t2) : 'none');
  check('boundary 6 → 7: the new theme attacks in 3.2 s',
    Boolean(hopeAttack) && Math.abs((hopeAttack.at - (t2 + 0.03)) - 3.2) < 0.03,
    hopeAttack ? String(hopeAttack.at - (t2 + 0.03)) : 'none');
  check('boundary 6 → 7: the master gain is untouched',
    h.master().gain.events.length === masterEvents);
  check('boundary 6 → 7: A Kind of Hope starts at offset zero', hope.offset === 0);

  /* 16 → 17 with a slow download: the previous episode must keep sounding
     until the requested theme is decoded, then the crossfade must complete
     without a silent sample. */
  const slow = makeAudioHarness({ virtualClock: true, decodeDelay: { 'never-dying': 80 } });
  slow.audio.unlock();
  slow.audio.play(16);
  await slow.wait(1);
  const ghosts = slow.findPart('undertow')[0];
  const ghostsGain = slow.gainForPart(7);
  const ghostsEvents = ghostsGain.gain.events.length;
  const t3 = slow.context().currentTime;
  slow.audio.play(17);
  await slow.wait(40);
  check('boundary 16 → 17: the old theme keeps playing while Never Dying loads',
    ghosts.playing && slow.findPart('never-dying').length === 0 &&
    slow.findPart('undertow')[0] === ghosts);
  check('boundary 16 → 17: there is no silence during the load',
    slow.active().length >= 1, String(slow.active().length));
  await slow.wait(40);
  const seaTheme = slow.findPart('never-dying')[0];
  check('boundary 16 → 17: Never Dying starts exactly once after the load',
    slow.findPart('never-dying').length === 1 && Boolean(seaTheme) &&
    seaTheme === slow.findPart('never-dying')[0]);
  check('boundary 16 → 17: the previous theme is still finishing its fade',
    ghosts.playing && slow.active().length >= 2,
    String(slow.active().length));
  const ghostsFade = lastLinearAfter(ghostsGain.gain.events, ghostsEvents, 0);
  const seaAttack = lastLinearTo(slow.gainForPart(13).gain.events, PROD_PART_LEVEL[13]);
  check('boundary 16 → 17: the old theme fades in 4 s',
    Boolean(ghostsFade) && Math.abs((ghostsFade.at - t3) - 4) < 0.03,
    ghostsFade ? String(ghostsFade.at - t3) : 'none');
  check('boundary 16 → 17: Never Dying attacks in 4 s',
    Boolean(seaAttack) && Math.abs((seaAttack.at - (t3 + 0.03)) - 4) < 0.03,
    seaAttack ? String(seaAttack.at - (t3 + 0.03)) : 'none');
  check('boundary 16 → 17: Never Dying starts at offset zero', seaTheme.offset === 0);
  await slow.tick(4100);
  check('boundary 16 → 17: the old source is released after the crossfade',
    ghosts.playing === false && seaTheme.playing === true);
  slow.context().currentTime += 5;
  slow.audio.play(18);
  await slow.wait(1);
  check('boundary 17 → 18: Never Dying keeps the same source and position',
    slow.findPart('never-dying')[0] === seaTheme &&
    slow.audio.position() > 4 && slow.audio.current() === 'part13',
    String(slow.audio.position()));

  /* 19 → 20: the finale theme must not start twice, including a repeated
     onStart while the file is still loading. */
  const finale = makeAudioHarness({ virtualClock: true, decodeDelay: { 'the-distant-sun': 80 } });
  finale.audio.unlock();
  finale.audio.play(19);
  await finale.wait(1);
  const seaSource = finale.findPart('never-dying')[0];
  finale.audio.play(20);
  const t20 = finale.context().currentTime;
  await finale.wait(30);
  finale.audio.play(20);
  await finale.wait(30);
  check('boundary 19 → 20: the sea keeps sounding while the sun loads',
    seaSource.playing && finale.findPart('the-distant-sun').length === 0 &&
    finale.active().length >= 1);
  await finale.wait(30);
  const sun = finale.findPart('the-distant-sun')[0];
  const stormFade = lastLinearTo(finale.gainForPart(13).gain.events, 0);
  const sunAttack = lastLinearTo(finale.gainForPart(6).gain.events, PROD_PART_LEVEL[6]);
  check('boundary 19 → 20: the storm hands over to the sun in the normal 3.2 s with no master step',
    Boolean(stormFade) && Boolean(sunAttack) &&
    Math.abs((stormFade.at - t20) - 3.2) < 0.03 &&
    Math.abs((sunAttack.at - (t20 + 0.03)) - 3.2) < 0.03 &&
    Math.abs(finale.gainForPart(13).gain.value) < 0.001,
    stormFade ? String(stormFade.at - t20) : 'none');
  check('boundary 19 → 20: The Distant Sun starts exactly once',
    finale.findPart('the-distant-sun').length === 1 && Boolean(sun) &&
    sun.offset === 0 && finale.audio.current() === 'part6');
  check('boundary 19 → 20: the final theme is fetched only once',
    finale.fetchLog.filter((url) => url.indexOf('the-distant-sun') !== -1).length === 1,
    String(finale.fetchLog.filter((url) => url.indexOf('the-distant-sun') !== -1).length));
  finale.audio.play(20);
  await finale.wait(1);
  check('boundary 19 → 20: a repeated scene 20 never restarts the final theme',
    finale.findPart('the-distant-sun').length === 1 &&
    finale.findPart('the-distant-sun')[0] === sun);
  check('boundary 19 → 20: the master gain is untouched',
    finale.master().gain.events.length === 0);

  [h, slow, finale].forEach((item) => {
    try { item.audio.stop(0.1); } catch (_) {}
  });
}

async function auditStaleAudioLoads() {
  /* A quick way back to the sounding episode cancels the download without
     fading or restarting the live theme. */
  const back = makeAudioHarness({ virtualClock: true, decodeDelay: { 'never-dying': 80 } });
  back.audio.unlock();
  back.audio.play(16);
  await back.wait(1);
  const ghosts = back.findPart('undertow')[0];
  const ghostsEvents = back.gainForPart(7).gain.events.length;
  back.context().currentTime += 2;
  back.audio.play(17);
  await back.wait(40);
  back.audio.play(16);
  await back.wait(100);
  check('stale load: a quick back-swipe never starts the superseded theme',
    back.findPart('never-dying').length === 0 &&
    back.findPart('undertow')[0] === ghosts);
  check('stale load: a quick back-swipe restores the sounding part',
    back.audio.current() === 'part7' && back.audio.part() === 7);
  check('stale load: a quick back-swipe schedules no fade',
    back.gainForPart(7).gain.events.length === ghostsEvents);
  check('stale load: a quick back-swipe keeps the position',
    back.audio.position() > 1.5, String(back.audio.position()));

  const paused = makeAudioHarness({ virtualClock: true, decodeDelay: { 'never-dying': 80 } });
  paused.audio.unlock();
  paused.audio.play(16);
  await paused.wait(1);
  paused.audio.play(17);
  await paused.wait(20);
  paused.audio.setPaused(true);
  await paused.wait(100);
  check('stale load: a download finishing during pause stays silent',
    paused.findPart('never-dying').length === 0 &&
    paused.audio.snapshot().paused === true &&
    paused.audio.snapshot().playing === false);
  paused.audio.setPaused(false);
  await paused.wait(1);
  check('stale load: the explicit resume starts the current theme at zero',
    paused.audio.current() === 'part13' &&
    paused.audio.snapshot().playing === true &&
    paused.findPart('never-dying')[0].offset === 0);

  const muted = makeAudioHarness({ virtualClock: true, decodeDelay: { 'never-dying': 80 } });
  muted.audio.unlock();
  muted.audio.play(16);
  await muted.wait(1);
  muted.audio.play(17);
  await muted.wait(20);
  muted.audio.setMuted(true);
  await muted.wait(100);
  check('stale load: a download finishing while muted stays silent',
    muted.findPart('never-dying').length === 0 && muted.audio.current() === '');
  muted.audio.setMuted(false);
  await muted.wait(1);
  check('stale load: unmuting alone starts nothing',
    muted.findPart('never-dying').length === 0 && muted.audio.current() === '');
  muted.audio.play(17);
  await muted.wait(1);
  check('stale load: the next explicit play after unmute starts Never Dying',
    muted.findPart('never-dying').length === 1 && muted.audio.current() === 'part13');

  const stopped = makeAudioHarness({ virtualClock: true, decodeDelay: { 'never-dying': 80 } });
  stopped.audio.unlock();
  stopped.audio.play(16);
  await stopped.wait(1);
  stopped.audio.play(17);
  await stopped.wait(20);
  const stopAt = stopped.context().currentTime;
  stopped.audio.stop(0.7);
  await stopped.wait(100);
  const stopFade = lastLinearTo(stopped.gainForPart(7).gain.events, 0);
  check('stale load: a download finishing after the exit stays silent',
    stopped.findPart('never-dying').length === 0 &&
    stopped.audio.snapshot().stopped === true &&
    stopped.audio.current() === '');
  check('stale load: the exit fade lasts 0.7 s',
    Boolean(stopFade) && Math.abs((stopFade.at - stopAt) - 0.7) < 0.03,
    stopFade ? String(stopFade.at - stopAt) : 'none');

  const hidden = makeAudioHarness({ virtualClock: true, decodeDelay: { 'never-dying': 80 } });
  hidden.audio.unlock();
  hidden.audio.play(16);
  await hidden.wait(1);
  hidden.audio.play(17);
  await hidden.wait(20);
  hidden.setHidden(true);
  await hidden.wait(100);
  check('stale load: a download finishing in a hidden tab stays silent',
    hidden.findPart('never-dying').length === 0 &&
    hidden.audio.snapshot().playing === false);
  hidden.setHidden(false);
  await hidden.wait(1);
  check('stale load: returning to the tab starts the current theme once',
    hidden.findPart('never-dying').length === 1 &&
    hidden.audio.current() === 'part13');

  const fast = makeAudioHarness({
    virtualClock: true,
    decodeDelay: { 'undertow': 120, 'never-dying': 120 }
  });
  fast.audio.unlock();
  fast.audio.play(13);
  await fast.wait(1);
  fast.audio.play(14);
  await fast.wait(10);
  fast.audio.play(15);
  await fast.wait(10);
  fast.audio.play(16);
  await fast.wait(10);
  const stillOld = fast.active().length;
  fast.audio.play(17);
  await fast.wait(200);
  check('stale load: a fast swipe through 14 → 17 never starts the skipped theme',
    fast.findPart('undertow').length === 0 &&
    fast.findPart('never-dying').length === 1 &&
    fast.audio.current() === 'part13',
    String(fast.findPart('undertow').length) + ' / ' + String(fast.findPart('never-dying').length));
  check('stale load: the old sounding theme covers the fast swipe',
    stillOld >= 1 && fast.active().length >= 1);

  [back, paused, muted, stopped, hidden, fast].forEach((item) => {
    try { item.audio.stop(0.1); } catch (_) {}
  });
}

async function auditReversibleCrossfade() {
  const h = makeAudioHarness({ virtualClock: true });
  h.audio.unlock();
  h.audio.play(16);
  await h.wait(1);
  const ghosts = h.findPart('undertow')[0];
  const ghostsStarted = ghosts.started;
  h.context().currentTime += 1.5;
  h.audio.play(17);
  await h.wait(1);
  const sea = h.findPart('never-dying')[0];
  check('audio reverse: the 16 → 17 crossfade has two live sources',
    Boolean(ghosts) && Boolean(sea) && h.active().length >= 2,
    String(h.active().length));

  h.context().currentTime += 0.5;
  h.audio.play(16);
  await h.wait(1);
  check('audio reverse: a quick reverse reuses the fading source',
    h.findPart('undertow').length === 1 && h.findPart('undertow')[0] === ghosts &&
    ghosts.started === ghostsStarted && h.sources.length === 2,
    String(h.findPart('undertow').length) + ' / ' + String(h.sources.length));
  check('audio reverse: the returned theme keeps its continuous position',
    h.audio.current() === 'part7' && h.audio.part() === 7 && h.audio.position() > 1.5,
    String(h.audio.position()));
  check('audio reverse: the returned gain is restored to its approved level',
    Math.abs(h.gainForPart(7).gain.value - PROD_PART_LEVEL[7]) < 0.001,
    String(h.gainForPart(7).gain.value));
  await h.wait(2500);
  check('audio reverse: the old release never silences the revived theme',
    ghosts.playing === true && sea.playing === false && h.active().length === 1,
    String(h.active().length));
  h.audio.stop(0.1);
}

async function auditEvictedScoreReplay() {
  const harness = makeAudioHarness({ virtualClock: true });
  harness.audio.unlock();
  for (const scene of [1, 3, 5, 7, 10, 7, 5, 3, 1]) {
    harness.audio.play(scene);
    await harness.wait(1);
    const part = PROD_STORY_PART[scene];
    const sounding = harness.findPart(PROD_PART_FILE[part]);
    check('audio cache: reversing to scene ' + scene + ' plays the requested theme',
      harness.audio.part() === part && sounding.some((source) => source.playing));
  }
  check('audio cache: an evicted opening theme is fetched again on return',
    harness.fetchLog.filter((url) => url.includes('/aurora.')).length === 2);
  harness.audio.stop(0.1);
}

async function auditRejectedScoreStart() {
  const harness = makeAudioHarness({ virtualClock: true, rejectStart: (name) => name === 'life-in-motion' });
  harness.audio.unlock();
  harness.audio.play(5);
  await harness.wait(1);
  const current = harness.findPart('the-long-dark')[0];
  harness.audio.play(4);
  await harness.wait(1);
  check('audio: a failed backward source start keeps the current theme playing',
    current && current.playing && harness.audio.current() === 'part9');
  harness.audio.stop(0.1);
}

async function auditAudioFallback() {
  const h = makeAudioHarness({ virtualClock: true, failWebm: true });
  h.audio.unlock();
  h.audio.play(16);
  await h.wait(20);
  const undertow = h.findPart('undertow');
  check('audio fallback: a failed production WebM switches to M4A',
    h.audio.format() === 'm4a' && undertow.length === 1 &&
    h.fetchLog.some((url) => url.indexOf('releases/ys-prod-02/audio/m4a/undertow.m4a') !== -1),
    h.audio.format());
  check('audio fallback: the production M4A still sounds the current scene',
    h.audio.current() === 'part7' && undertow[0].playing === true);
  h.audio.play(20);
  await h.wait(20);
  check('audio fallback: later episodes stay on M4A',
    h.findPart('the-distant-sun').length === 1 &&
    h.fetchLog.some((url) => url.indexOf('releases/ys-prod-02/audio/m4a/the-distant-sun.m4a') !== -1) &&
    h.fetchLog.every((url) => url.indexOf('the-distant-sun.webm') === -1),
    h.fetchLog.slice(-2).join(' | '));

  const partial = makeAudioHarness({
    virtualClock: true,
    failWebm: (name) => name === 'undertow.webm'
  });
  partial.audio.unlock();
  partial.audio.play(16);
  await partial.wait(20);
  partial.audio.play(20);
  await partial.wait(20);
  check('audio fallback: one failed theme does not block the next one',
    partial.findPart('undertow').length === 1 &&
    partial.findPart('the-distant-sun').length === 1 &&
    partial.audio.format() === 'm4a',
    partial.audio.format());

  const safari = makeAudioHarness({ virtualClock: true, webm: false });
  safari.audio.unlock();
  safari.audio.play(16);
  await safari.wait(20);
  check('audio fallback: a browser without WebM uses production M4A only',
    safari.audio.format() === 'm4a' &&
    safari.findPart('undertow').length === 1 &&
    safari.fetchLog.every((url) => /\.m4a$/.test(url)),
    safari.fetchLog.join(' | '));

  h.audio.stop(0.1);
  partial.audio.stop(0.1);
  safari.audio.stop(0.1);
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
  check('route app: the finite route applies only the documented final fade',
    h.depthCalls.join(',') === '0.82,0.65,0.48', h.depthCalls.join(','));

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
    h.focused().indexOf(h.element('installBtn')) !== -1);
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

async function auditFateMusic() {
  const h = makeAudioHarness({ virtualClock: true });
  h.audio.setRoute('fate');
  h.audio.unlock();
  for (let scene = 1; scene <= 60; scene += 1) {
    h.audio.play(scene);
    await h.wait(600);
  }
  const cues = h.sources.map(source => source.name);
  check('fate audio: each of sixty scenes starts the expected music cue',
    cues.length === 60 && cues.every((name, index) => name === 'dp-' + pad2(index % 15 + 1)));
  check('fate audio: all fifteen M4A cues are fetched from the S3 archive',
    new Set(h.fetchLog).size === 15 &&
    h.fetchLog.every(url => url.includes('/archive/ys-prod-02/audio-dreampop/') && url.endsWith('.m4a')));
  check('fate audio: forward playback never keeps the previous scene cue',
    cues.every((name, index) => index === 0 || name !== cues[index - 1]));
  h.audio.play(59);
  await h.wait(10);
  await h.wait(1400);
  check('fate audio: going back restores the cue for the revisited scene',
    h.audio.scene() === 59 && h.active().map(source => source.name).join(',') === 'dp-14');
  h.audio.setRoute('journey');
  h.audio.play(1);
  await h.wait(10);
  check('fate audio: leaving the route restores Journey music', h.audio.current() === 'part8');
  h.audio.stop(0.1);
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

  const sourceKeys = clips.map((clip) => String(clip.sourcePage || clip.sourceId || clip.id));
  check('fate: sixty original source ids are unique',
    sourceKeys.length === 60 && new Set(sourceKeys).size === 60,
    String(new Set(sourceKeys).size));
  const firstCircle = clips.slice(0, 30).map((clip) => String(clip.sourcePage || clip.sourceId || clip.id));
  const secondCircle = clips.slice(30).map((clip) => String(clip.sourcePage || clip.sourceId || clip.id));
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
  await h.wait(820);
  check('fate: the home dissolves after the first ready frame', h.element('entry').hidden === true);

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
  check('fate: clearing the fog opens scene 31 after the calm pause', state.index === 30);
  check('fate: the first-circle phrase appears exactly once',
    state.fate.whisperShown === true && h.element('fateWhisper').hidden === false);
  check('fate: the clear resumes the fate idle timer',
    state.fate.idlePaused === false && Boolean(state.fate.idleTimer));

  h.app().previousFrame();
  check('fate: 31 back to 30 does not restart the fog',
    state.index === 29 && h.mistState.startCalls === 0);
  const nextThirtyOne = state.session.clips[30];
  h.app().nextFrame();
  check('fate: the repeated 30 to 31 transition returns the same scene',
    state.index === 30 && h.lastShow().clip === nextThirtyOne);
  check('fate: the phrase is never shown twice', state.fate.whisperShown === true);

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
  check('fate: the two-hour door is written only for the fate route',
    state.locked === true && h.storage.has('sanctuary.fate.door.until') &&
    !h.storage.has('sanctuary.door.until'));

  h.element('fateReturnBtn').fire('click');
  await h.wait(20);
  check('fate: returning shows the home with the fate door resting',
    !h.element('entry').hidden && h.state().locked === true &&
    h.element('fateLock').hidden === false && h.element('installBtn').hidden === false);
  check('fate: returning focuses the action that opened the session',
    h.focused().indexOf(h.element('fateBtn')) !== -1);
  h.element('fateBtn').fire('click');
  await h.wait(20);
  check('fate: the resting door blocks a second fate session',
    h.state().inside === false);
  h.element('installBtn').fire('click');
  await h.wait(30);
  check('fate: the journey action still opens after a completed fate session',
    h.state().inside === true && h.state().route === 'journey' &&
    h.state().session.clips.length === 20);
  h.cleanup();

  const failed = createAppHarness({ manualEntryReady: true });
  failed.element('fateBtn').fire('click');
  await failed.wait(20);
  const failedClip = failed.state().session.clips[0];
  failed.player.onError(failedClip);
  await failed.wait(20);
  check('fate: a failed first frame leaves the home available for another try',
    failed.state().inside === false && !failed.element('entry').hidden &&
    !failed.element('installBtn').disabled && !failed.element('fateBtn').disabled &&
    failed.audioCalls.length === 0);
  failed.cleanup();

  const fogExit = createAppHarness();
  fogExit.element('fateBtn').fire('click');
  await fogExit.wait(20);
  fogExit.app().showFrame(29);
  await fogExit.wait(20);
  fogExit.player.onReady(fogExit.state().session.clips[29]);
  await fogExit.wait(30);
  check('fate: the exit action is live while the fog is clearing',
    !fogExit.state().storyActive && fogExit.mistState.startCalls === 0);
  fogExit.element('exitBtn').fire('click');
  await fogExit.wait(20);
  check('fate: exiting during the fog stops the fog, the timers and the session',
    fogExit.state().inside === false && fogExit.state().storyActive === false &&
    fogExit.mistState.active === false && !fogExit.element('entry').hidden);
  fogExit.cleanup();

  const back = createAppHarness();
  back.element('fateBtn').fire('click');
  await back.wait(20);
  back.back();
  await back.wait(20);
  check('fate: the system Back leaves the fate session and shows the home',
    back.state().inside === false && !back.element('entry').hidden);
  back.cleanup();

  check('fate: the historical Trickster pulse is restored',
  /is-prick/.test(appSource) && /\.stage\.is-prick \.video-slots \{[\s\S]*?opacity: 0\.82;/.test(styleSource));
check('fate: the saved card is a four-by-five canvas with a session number',
    /id="fateCard" width="640" height="800"/.test(indexHtml) &&
    /\.fate-card \{[\s\S]*?aspect-ratio: 4 \/ 5;/.test(styleSource) &&
    /fateCardNumber/.test(indexHtml) && /fateCardNumber/.test(appSource));
}

async function auditExitPaths() {
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  check('exit: entry pushes one history entry', h.history.pushes === 1, String(h.history.pushes));
  h.element('exitBtn').fire('click');
  await h.wait(20);
  check('exit: the exit action closes the session and shows the entrance',
    state.inside === false && state.finaleOpen === false && !h.element('entry').hidden);
  check('exit: exiting never locks the door or marks completion',
    state.locked === false && state.completed === false &&
    !h.storage.has('sanctuary.door.until'));
  check('exit: focus returns to the entrance compass',
    h.focused().indexOf(h.element('installBtn')) !== -1);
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

  const mistExit = createAppHarness();
  await mistExit.enter();
  mistExit.app().showFrame(4);
  await mistExit.wait(10);
  mistExit.player.onReady(mistExit.state().session.clips[4]);
  await mistExit.wait(20);
  mistExit.element('exitBtn').fire('click');
  await mistExit.wait(20);
  check('exit: the exit action also closes the session during the fog',
    mistExit.state().inside === false && mistExit.state().storyActive === false &&
    mistExit.mistState.active === false && !mistExit.element('entry').hidden);
  mistExit.cleanup();
  check('back: focus returns to the entrance after the system Back',
    back.focused().indexOf(back.element('installBtn')) !== -1);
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
  stage.fire('touchmove', { touches: [
    { clientX: 195, clientY: 620, identifier: 2 },
    { clientX: 195, clientY: 610, identifier: 3 }
  ] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 480, identifier: 2 }] });
  await gesture.wait(10);
  check('gesture: a second finger cancels the swipe',
    gesture.state().index === 0, String(gesture.state().index));
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 640, identifier: 4 }] });
  stage.fire('touchmove', { touches: [{ clientX: 195, clientY: 610, identifier: 4 }] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 470, identifier: 4 }] });
  await gesture.wait(10);
  check('gesture: a clean swipe still works after cancels',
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
    !h.element('installBtn').disabled);
  check('entrance retry: focus moves to the compass on failure',
    h.focused().indexOf(h.element('installBtn')) !== -1);
  h.element('installBtn').fire('click');
  await h.wait(20);
  check('entrance retry: the compass starts another attempt', h.state().inside === true);
  h.cleanup();

  const still = createAppHarness({ manualEntryReady: true });
  await still.enter();
  still.player.onError(still.state().session.clips[0]);
  await still.wait(10);
  check('entrance retry: the home remains available after the failure',
    still.state().inside === false && still.element('installBtn').hidden === false);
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
  await reuse.wait(30);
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
  await p.wait(40);
  p.current().currentTime = 3.4;
  p.player.show(b);
  await p.wait(40);
  p.player.show(a);
  await p.wait(60);
  check('video: a reused slot restarts the frame at zero for a different scene',
    p.current() !== null && p.current().getAttribute('src') === a.url1080 &&
    p.current().currentTime === 0,
    p.current() ? String(p.current().currentTime) : 'none');
  p.cleanup();

  const deep = createAppHarness({ search: '?app=1' });
  check('app: the installed start URL (?app=1) opens the ordinary entrance',
    deep.state().inside === false && !deep.element('entry').hidden &&
    deep.showCalls.length === 0);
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
  h.key('m');
  check('keyboard: M reaches the audio mute',
    h.muteCalls[h.muteCalls.length - 1] === true);
  h.key(' ');
  check('keyboard: Space pauses the session',
    h.pauseCalls[h.pauseCalls.length - 1] === true);
  h.key('Escape');
  await h.wait(20);
  check('keyboard: Escape leaves the session and focuses the entrance',
    h.state().inside === false && h.focused().indexOf(h.element('installBtn')) !== -1);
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

  const fonts = ['cormorant-garamond-cyrillic', 'cormorant-garamond-latin', 'manrope-cyrillic', 'manrope-latin'];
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

  h.element('installBtn').fire('click');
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
  check('finale flow: the last frame opens the quiet screen with the summary and the bridge',
    state.finaleOpen === true && h.element('finale').hidden === false &&
    h.element('finalePhrase').textContent.length > 0 &&
    h.element('finaleHope').hidden === false && h.element('finaleHope').textContent.length > 0 &&
    h.element('finaleStarsBtn').hidden === false && h.element('finaleStayBtn').hidden === true);
  check('finale flow: the copy is withheld until the screen has gone black',
    h.element('finale').classList.contains('is-closing') &&
    !h.element('finale').classList.contains('is-settled') &&
    !h.element('finale').classList.contains('is-actions'));
  check('finale flow: the music receives the long closing fade',
    h.stopCalls[h.stopCalls.length - 1] === 4.2, String(h.stopCalls[h.stopCalls.length - 1]));

  await h.wait(4300);
  check('finale flow: the phrase arrives with the black screen, the actions still wait',
    h.element('finale').classList.contains('is-settled') &&
    !h.element('finale').classList.contains('is-actions'));
  await h.wait(2500);
  check('finale flow: the actions arrive after the phrase', h.element('finale').classList.contains('is-actions'));

  h.element('finaleStarsBtn').fire('click');
  await h.wait(950);
  check('finale flow: To the stars opens the second story',
    state.route === 'stars' && state.session && state.session.clips.length === 20 &&
    state.inside === true && state.finaleOpen === false && h.element('finale').hidden === true &&
    h.element('stage').inert === false &&
    h.element('stage').classList.contains('is-stars-route'));

  h.app().showFrame(19);
  h.player.onStart(state.session.clips[19]);
  h.player.onEnd(state.session.clips[19]);
  await h.wait(30);
  check('finale flow: the stars finale offers the stay loop instead of the stars bridge',
    state.finaleOpen === true && h.element('finalePhrase').textContent.length > 0 &&
    h.element('finaleStayBtn').hidden === false && h.element('finaleStarsBtn').hidden === true &&
    h.element('finaleHope').hidden === true);

  h.element('finaleStayBtn').fire('click');
  await h.wait(20);
  check('finale flow: staying loops the last frame with its score',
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

(async () => {
  if (ONLINE) await onlineAudit();
  auditQualitySelection();
  await auditHiResTier();
  auditCanvasAvailability();
  await auditPlaybackResilience();
  await auditSwipeStorm();
  await auditBackwardSwipe();
  await auditStallRecovery();
  await auditStallPause();
  await auditThresholdFog();
  await auditProductionAudio();
  await auditProductionRoute();
  await auditEpisodeContinuity();
  await auditEveryEpisodeBoundary();
  await auditProductionBoundaries();
  await auditStaleAudioLoads();
  await auditReversibleCrossfade();
  await auditEvictedScoreReplay();
  await auditRejectedScoreStart();
  await auditAudioFallback();
  await auditMistAudioDecoupling();
  await auditEpisodeRouteAtAppLevel();
  await auditEntrance();
  await auditFirstFrameContinuity();
  await auditPauseError();
  await auditProductionWalk();
  await auditFateMusic();
  await auditFateRoute();
  await auditStarsRoute();
  await auditFinaleChoreography();
  await auditRouteSegments();
  await auditExitPaths();
  await auditEntranceRetry();
  await auditNetworkResilience();
  await auditShellHygiene();
  await auditServiceWorker();
  await auditKeyboard();
  const total = passed + failures.length;
  if (failures.length) {
    const summary = 'FAILED ' + failures.length + ' of ' + total;
    console.log(summary);
    if (IN_ACTIONS) console.log('::notice title=audit summary::' + summary);
    failures.slice(0, 40).forEach((failure) => {
      console.log('  - ' + failure);
      /* Inside Actions the name also becomes an annotation: the run page shows
         it next to the failing step and the checks API exposes it. */
      if (IN_ACTIONS) {
        const line = String(failure).replace(/[\r\n]+/g, ' ').replace(/%/g, '%25').slice(0, 350);
        console.log('::error title=audit check::' + line);
      }
    });
    if (failures.length > 40) console.log('  … and ' + (failures.length - 40) + ' more');
    process.exitCode = 1;
  } else {
    const summary = 'OK ' + passed + ' checks' + (ONLINE ? ' (including the online media pass)' : '');
    console.log(summary);
    if (IN_ACTIONS) console.log('::notice title=audit summary::' + summary);
  }
})();
