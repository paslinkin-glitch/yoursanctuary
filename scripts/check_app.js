'use strict';

/*
 * Yoursanctuary — headless audit for the current shell.
 * node scripts/check_app.js [--online]
 *
 * Static: scene catalogues, the unified 60-scene registry, the service worker
 * shell, version markers, local paths, DOM ids, font files and the explicit
 * 60-scene score/ambience binding.
 * Online (optional): every 720p/1080p clip via HEAD, the five new score parts
 * via HEAD plus a one-byte Range, and the three allowed ambience masters.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const ONLINE = process.argv.indexOf('--online') !== -1;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(ROOT, file));
const SW_SOURCE = read('sw.js');
const VERSION = (SW_SOURCE.match(/const VERSION = '(\d+)'/) || [])[1] || '48';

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
check('production: scene order is explicit', Boolean(PROD02) && PROD02.every((clip, index) => clip.order === index + 1));
check('production: the finale is Niagara', Boolean(PROD02) && PROD02[19].title === 'Niagara' && PROD02[19].is_finale === true);
check('production: fog sits on scene 5', Boolean(PROD02) && PROD02[4].sourceId === 'px-15-36687354');
check('production: drops sit on scene 13', Boolean(PROD02) && PROD02[12].effect === 'rain-glass');
check('production: all scenes carry 1080 and 720 sources',
  Boolean(PROD02) && PROD02.every((clip) => clip.url1080 && clip.url720 && /\/releases\/ys-prod-02\/video\//.test(clip.url1080)));
check('production: every scene has RU and EN captions',
  Boolean(PROD02) && PROD02.every((clip) => clip.caption_en && clip.caption_ru));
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

['app.js', 'audio.js', 'mist.js', 'player.js', 'rain.js', 'sw.js'].forEach((file) => {
  check('syntax ' + file, syntax(file));
});

const indexHtml = read('index.html');
const swSource = SW_SOURCE;
const appSource = read('app.js');
const styleSource = read('style.css');
const audioSource = read('audio.js');
const playerSource = read('player.js');
const mistSource = read('mist.js');
const rainSource = read('rain.js');

check('service worker: version marker is numeric', /^\d+$/.test(VERSION), VERSION);
check('service worker: cache name follows the version', /const CACHE = 'sanctuary-shell-v' \+ VERSION/.test(swSource));
check('service worker: removes older shell caches', /CACHE_PREFIX/.test(swSource) && /caches\.delete/.test(swSource));
check('service worker: installs a fresh shell', /cache: 'reload'/.test(swSource));
check('service worker: never caches partial responses', /status === 200/.test(swSource));
check('app: registers the versioned worker', new RegExp("register\\('./sw\\.js\\?v=" + VERSION + "'\\)").test(appSource));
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
  ['the-distant-sun', 'undertow', 'in-this-moment', 'the-long-dark', 'i-walk-with-ghosts',
    'a-kind-of-hope', 'life-in-motion', 'never-dying']
    .every((name) => audioSource.indexOf("'" + name + "'") !== -1));
check('audio: the story map covers twenty scenes',
  /var STORY_PART = \[[\s\S]*?0,[\s\S]*?8, 8,[\s\S]*?12, 12,[\s\S]*?9, 9,[\s\S]*?11, 11, 11,[\s\S]*?10, 10, 10, 10,[\s\S]*?13, 13, 13,[\s\S]*?7, 7, 7,[\s\S]*?6\s*\n\s*\];/.test(audioSource));
const storyBlock = audioSource.match(/var STORY_PART = \[([\s\S]*?)\];/);
const STORY_PART = storyBlock
  ? storyBlock[1].split(',').map((value) => Number(value.trim())).filter((value) => !isNaN(value))
  : [];
const STORY_THEMES = {
  8: 'in-this-moment',
  12: 'life-in-motion',
  9: 'the-long-dark',
  11: 'a-kind-of-hope',
  10: 'i-walk-with-ghosts',
  13: 'never-dying',
  7: 'undertow',
  6: 'the-distant-sun'
};
const STORY_EPISODES = [
  [1, 2, 8, 'In This Moment'],
  [3, 4, 12, 'Life in Motion'],
  [5, 6, 9, 'The Long Dark'],
  [7, 9, 11, 'A Kind of Hope'],
  [10, 13, 10, 'I Walk With Ghosts'],
  [14, 16, 13, 'Never Dying'],
  [17, 19, 7, 'Undertow'],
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
check('audio: episodes crossfade over 0.7 seconds',
  /var fade = PROD_ROUTE \? 0\.7 : OUT_FADE/.test(audioSource) &&
  /linearRampToValueAtTime\(partTarget\(part\), when \+ \(PROD_ROUTE \? 0\.7 : IN_FADE\)\)/.test(audioSource));
check('audio: the production route loops inside its episode',
  /source\.loop = PROD_ROUTE \|\| Boolean\(PARTS\[part\]\.loop\)/.test(audioSource) &&
  /source\.loopStart = 1/.test(audioSource));
check('audio: the production route stops when the session closes',
  /SanctuaryAudio\.stop\(PROD_ROUTE \? 0\.7 : 4\.5\)/.test(appSource) &&
  /SanctuaryAudio\.stop\(0\.7\)/.test(appSource));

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
check('app: the threshold silence follows the fog start',
  /SanctuaryAudio\.threshold\(\)/.test(appSource) &&
  /SanctuaryPlayer\.onReady = handleFrameReady/.test(appSource));
const startMistBody = (appSource.match(/function startMist\(\) \{([\s\S]*?)\r?\n  \}\r?\n/) || [])[1] || '';
check('app: the fog no longer changes the score depth',
  startMistBody.length > 0 &&
  startMistBody.indexOf('applyDepth') === -1 &&
  startMistBody.indexOf('setDepth') === -1,
  String(startMistBody.length));
check('app: the fog keeps its visual dissolve and advance timing',
  /SanctuaryMist\.dissolve\(850\)/.test(startMistBody) &&
  /scheduleMistAdvance\(850 \+ 1800\)/.test(startMistBody) &&
  /state\.mistDone = true/.test(startMistBody));
check('app: the fog still primes audio on every gesture',
  /onGesturePrime: function \(\) \{\s*\r?\n\s*if \(window\.SanctuaryAudio\) window\.SanctuaryAudio\.unlock\(\);/.test(startMistBody));
check('app: the final scene fades out over the closing session',
  /SanctuaryAudio\.stop\(PROD_ROUTE \? 0\.7 : 4\.5\)/.test(appSource));
check('app: mute is hard-gated in the audio engine',
  /SanctuaryAudio\.setMuted\(state\.muted\)/.test(appSource) &&
  /if \(state\.muted\) return;/.test(appSource));
check('app: audio waits for the player instead of delaying the first frame',
  /window\.SanctuaryPlayer\.show\(clip, following, \{ fadeMs: fadeMs \}\);/.test(appSource) &&
  !/state\.mistPending = mistNow;[\s\S]{0,220}startPendingAudio\(\);/.test(appSource));
check('player: reads connection and device hints defensively',
  /navigator\.connection/.test(playerSource) && /deviceMemory/.test(playerSource) && /hardwareConcurrency/.test(playerSource));
check('player: prefers 1080 with a 720 fallback',
  /return clip\.url1080 \|\| clip\.url720 \|\| clip\.url/.test(playerSource) &&
  /return clip\.url720 \|\| clip\.url1080 \|\| clip\.url/.test(playerSource));
check('player: a stalled or failed 1080 load can switch to 720',
  /function switchToFallback/.test(playerSource) && /rememberLightStream/.test(playerSource));
check('player: a visible stall retries the same clip in 720p through the spare slot',
  /var STALL_MS = 2000/.test(playerSource) && /function rescueStalled/.test(playerSource) &&
  /addEventListener\('waiting'/.test(playerSource) && /addEventListener\('stalled'/.test(playerSource));
check('app: a video failure during pause is deferred until resume',
  /state\.pendingFrameError = clip/.test(appSource) && /state\.frameReady = false/.test(appSource) &&
  /if \(!state\.frameReady\) return;/.test(appSource));
check('player: readiness is reported separately from playback start', /onReady:\s*null/.test(playerSource) &&
  /function notifyReady/.test(playerSource));
check('app: the threshold fog waits for player readiness',
  /SanctuaryPlayer\.onReady = handleFrameReady/.test(appSource) &&
  /function maybeStartMist/.test(appSource) &&
  /state\.mistPending = mistNow;/.test(appSource));
check('app: the production drops sit on scene 13',
  /var DROP_INDEX = 12;/.test(appSource) && /var RAIN_INDEX = -1;/.test(appSource));
check('app: the drops merge through the whole gesture segment',
  /function dropSegmentHit/.test(appSource) &&
  /function collectDropsAt\(x, y, fromX, fromY\)/.test(appSource) &&
  /segment|dropSegmentHit\(startX, startY, x, y/.test(appSource));
check('app: the drops bind Pointer Events once with a touch fallback',
  /function pointerGestures\(\)/.test(appSource) &&
  /function touchGestures\(\)/.test(appSource) &&
  /function bindDropGestures\(\)/.test(appSource) &&
  /if \(pointerGestures\(\)\) \{/.test(appSource));
check('app: collected drops leave neither a ring nor a dark outline',
  appSource.indexOf('rgba(235, 244, 250, 0.16)') === -1 &&
  appSource.indexOf('rgba(8, 12, 18, 0.46)') === -1 &&
  appSource.indexOf("ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)'") === -1);
check('app: the wet trail and merge flow are bounded',
  /var DROP_TRAIL_MAX = 28;/.test(appSource) &&
  /var DROP_TRAIL_MS = 900;/.test(appSource) &&
  /var DROP_MERGE_MS = 240;/.test(appSource) &&
  !/guardUntil/.test(appSource));
const drawDropsBody = (appSource.match(/function drawDrops\(\) \{([\s\S]*?)\n  \}/) || [])[1] || '';
const startDropsBody = (appSource.match(/function startDrops\(\) \{([\s\S]*?)\n  \}/) || [])[1] || '';
check('app: the drops leave the video visible underneath',
  drawDropsBody.indexOf('clearRect') !== -1 && drawDropsBody.indexOf('fillRect') === -1 &&
  startDropsBody.indexOf('SanctuaryPlayer.show') === -1 &&
  startDropsBody.indexOf('nextFrame') === -1);
check('app: every transition clears the rain effect',
  /stopRain\(\);\s*\n\s*if \(window\.SanctuaryMist && index !== state\.mistIndex/.test(appSource));
check('app: rain is started only on its own scene',
  /if \(index === RAIN_INDEX\) startRain\(\);/.test(appSource) &&
  /state\.index !== RAIN_INDEX/.test(appSource));
check('app: a tap asks the player for the preloaded neighbour only',
  /SanctuaryPlayer\.nextReady\(following\)/.test(appSource) &&
  /SanctuaryRain\.tap\(x, y, rainSource\(\)\)/.test(appSource));
check('player: the spare frame is offered only when ready for the expected scene',
  /function nextReady\(clip\)/.test(playerSource) &&
  /nextClip !== clip/.test(playerSource) &&
  /nextSrc !== src/.test(playerSource) &&
  /next\.readyState < 2/.test(playerSource));
check('mist: CLEAR_TARGET stays 65', /var CLEAR_TARGET = 65;/.test(mistSource));
const mistLayers = Array.from(mistSource.matchAll(
  /\{ count: (\d+), period: (\d+), drift: ([\d.]+), rise: ([\d.]+), alpha: ([\d.]+) \}/g
));
check('mist: three layers keep the 66-puff budget',
  mistLayers.length === 3 &&
  mistLayers.reduce((sum, layer) => sum + Number(layer[1]), 0) === 66,
  String(mistLayers.length));
check('mist: the near layer flows faster than the far layer',
  mistLayers.length === 3 &&
  Number(mistLayers[0][3]) < Number(mistLayers[1][3]) &&
  Number(mistLayers[1][3]) < Number(mistLayers[2][3]) &&
  Number(mistLayers[0][2]) > Number(mistLayers[1][2]) &&
  Number(mistLayers[1][2]) > Number(mistLayers[2][2]));
check('mist: paint uses the lateral current instead of the old sway',
  /lateral \* layer\.drift/.test(mistSource) &&
  !/wave \* \(layer\.drift \/ width\)/.test(mistSource));
check('mist: the brush disperses soft edges',
  /function buildEdgeBrush/.test(mistSource) &&
  /function addRipple/.test(mistSource) &&
  /function paintRipples/.test(mistSource));
check('mist: no Canvas 2D means no activation',
  /if \(!canvas \|\| !ctx \|\| !fogCtx \|\| !maskCtx\) return false;/.test(mistSource));
check('rain: no Canvas 2D means no activation', /if \(!canvas \|\| !ctx\) return false;/.test(rainSource));
check('index: rain canvas exists', indexHtml.indexOf('id="rainCanvas"') !== -1 &&
  indexHtml.indexOf('class="rain-canvas"') !== -1);
check('index: rain.js is loaded before the app', indexHtml.indexOf('rain.js') !== -1 &&
  indexHtml.indexOf('rain.js') < indexHtml.indexOf('app.js'));
const rainStyle = (styleSource.match(/\.rain-canvas \{([\s\S]*?)\}/) || [])[1] || '';
check('css: rain canvas is an inert overlay',
  /position: absolute;/.test(rainStyle) && /pointer-events: none;/.test(rainStyle) && /z-index: 3;/.test(rainStyle),
  rainStyle.slice(0, 60));
const glassStyle = (styleSource.match(/\.rain-glass \{([\s\S]*?)\}/) || [])[1] || '';
const glassActive = (styleSource.match(/\.rain-glass\.is-active \{([\s\S]*?)\}/) || [])[1] || '';
const glassComplete = (styleSource.match(/\.rain-glass\.is-complete \{([\s\S]*?)\}/) || [])[1] || '';
check('css: wet glass sits above the video and below the HUD',
  /position: absolute;/.test(glassStyle) && /inset: 0;/.test(glassStyle) &&
  /z-index: 4;/.test(glassStyle) && /pointer-events: none;/.test(glassStyle) &&
  /touch-action: none;/.test(glassStyle),
  glassStyle.slice(0, 80));
check('css: wet glass captures gestures only while active',
  /pointer-events: auto;/.test(glassActive) && /opacity: 1;/.test(glassActive));
check('css: wet glass fades out after the last drop',
  /opacity: 0;/.test(glassComplete) && /900ms/.test(glassComplete));
check('index: the wet glass canvas is inert until scene 13',
  /<canvas id="rainGlass" class="rain-glass" aria-hidden="true" hidden><\/canvas>/.test(indexHtml));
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
['index.html', 'style.css', 'app.js', 'player.js', 'mist.js', 'rain.js', 'audio.js', 'videos-data.js', 'videos-pexels.js', 'videos-unified.js', 'manifest.json', 'assets/entry-bay.jpg', 'assets/entry-bay-4k.webp'].forEach((file) => {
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
check('finale: the rest of the finale is preserved',
  ['finaleTitle', 'cardButton', 'finaleEcho', 'giftBtn', 'restartBtn'].every(function (id) {
    return finaleHtml.indexOf('id="' + id + '"') !== -1;
  }));
check('app: no bindings remain for the removed finale timer',
  !/finaleTimer|finaleDoorBlock|finaleDoorLabel|doorLabel/.test(appSource));
check('door: #entryLockTime stays the closed-door countdown',
  indexHtml.indexOf('id="entryLockTime"') !== -1 &&
  /el\.lockTime = byId\('entryLockTime'\)/.test(appSource) &&
  /el\.lockTime\.textContent = formatClock\(remaining\)/.test(appSource));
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
const compassBlock = (styleSource.match(/\n\.entry-compass \{([\s\S]*?)\n\}/) || [])[1] || '';
const ringBlock = (styleSource.match(/\n\.compass-ring \{([\s\S]*?)\n\}/) || [])[1] || '';
const outerBlock = (styleSource.match(/\n\.compass-ring-outer \{([\s\S]*?)\n\}/) || [])[1] || '';
const innerBlock = (styleSource.match(/\n\.compass-ring-inner \{([\s\S]*?)\n\}/) || [])[1] || '';
const tickBlock = (styleSource.match(/\n\.compass-tick \{([\s\S]*?)\n\}/) || [])[1] || '';
const needleBlock = (styleSource.match(/\n\.compass-needle \{([\s\S]*?)\n\}/) || [])[1] || '';
const needleEdgeBlock = (styleSource.match(/\n\.compass-needle::before,\r?\n\.compass-needle::after \{([\s\S]*?)\n\}/) || [])[1] || '';
const compassHtml = (indexHtml.match(/<button class="entry-compass"[\s\S]*?<\/button>/) || [''])[0];
const footerBlock = (styleSource.match(/\n\.entry-footer \{([\s\S]*?)\n\}/) || [])[1] || '';
const bgBlock = (styleSource.match(/\n\.entry-bg \{([\s\S]*?)\n\}/) || [])[1] || '';
check('entry: the entrance fades over 250 ms', /transition: opacity 250ms/.test(entryBlock));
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
check('entry: the portal centres the compass at 80%',
  /top: min\(80%, calc\(100% - 100px\)\);/.test(portalBlock) && /left: 50%;/.test(portalBlock) &&
  /transform: translate\(-50%, -50%\);/.test(portalBlock));
check('entry: the compass is the only entry button and shows no label',
  /id="installBtn"/.test(compassHtml) && !/aria-pressed/.test(compassHtml) &&
  !/id="enterBtn"/.test(indexHtml) && !/entry-enter/.test(indexHtml) &&
  !/entry-enter/.test(styleSource) && !/>ENTER</.test(compassHtml) && !/>ВОЙТИ</.test(compassHtml));
check('entry: the duplicate lower wordmark is gone',
  !/<span class="entry-mark"/.test(indexHtml) && !/\n\.entry-mark \{/.test(styleSource));
check('entry: the compass is clamp(48px, 14vw, 64px) with a 48 px target',
  /width: clamp\(48px, 14vw, 64px\);/.test(compassBlock) &&
  /height: clamp\(48px, 14vw, 64px\);/.test(compassBlock) &&
  /min-width: var\(--tap\);/.test(compassBlock) && /min-height: var\(--tap\);/.test(compassBlock));
check('entry: two 0.6 px concentric rings 3 px apart in #F1EDE3',
  (indexHtml.match(/compass-ring compass-ring-/g) || []).length === 2 &&
  /border: 0\.6px solid currentColor;/.test(ringBlock) &&
  /inset: 0;/.test(outerBlock) && /inset: calc\(3px \+ 0\.6px\);/.test(innerBlock) &&
  /color: #F1EDE3;/.test(compassBlock));
check('entry: the compass has no backing, shadow or glow',
  /background: none;/.test(compassBlock) && /box-shadow: none;/.test(compassBlock) &&
  !/filter:/.test(compassBlock));
check('entry: the compass uses 0.7 opacity',
  /opacity: 0\.7;/.test(ringBlock) && /opacity: 0\.7;/.test(needleBlock));
check('entry: four thin protruding cardinal marks',
  (indexHtml.match(/compass-tick compass-tick-/g) || []).length === 4 &&
  /width: 0\.6px;/.test(tickBlock) && /height: 5px;/.test(tickBlock) &&
  /top: -2\.5px;/.test(styleSource) && /right: -2\.5px;/.test(styleSource));
check('entry: the needle is a curved arrowhead, not a straight bar',
  /width: 6\.25%;/.test(needleBlock) && /height: 32%;/.test(needleBlock) &&
  !/background: currentColor/.test(needleBlock) &&
  /border-top: 0\.6px solid currentColor;/.test(needleEdgeBlock) &&
  /border-right: 0\.6px solid currentColor;/.test(needleEdgeBlock) &&
  /border-top-right-radius: 100% 100%;/.test(needleEdgeBlock) &&
  /rotate\(11\.05deg\)/.test(needleEdgeBlock) && /scaleX\(-1\)/.test(styleSource));
check('entry: the outer ring turns clockwise in 40 s',
  /animation: compassTurn 40s linear infinite/.test(outerBlock));
check('entry: the inner ring turns counter-clockwise in 60 s',
  /animation: compassTurnBack 60s linear infinite/.test(innerBlock));
check('entry: the needle sways from -3 to +3 degrees every 6 s',
  /animation: compassSway 6s ease-in-out infinite/.test(needleBlock) &&
  /rotate\(-3deg\)/.test(styleSource) && /rotate\(3deg\)/.test(styleSource));
check('entry: the rings breathe from 0.5 to 0.8 every 8 s',
  /compassBreathe 8s ease-in-out infinite/.test(outerBlock) &&
  /opacity: 0\.5;/.test(styleSource) && /opacity: 0\.8;/.test(styleSource));
check('entry: a press scales the compass to 0.95 over 200 ms',
  /\.entry-compass:active \{[\s\S]*?transform: scale\(0\.95\);/.test(styleSource) &&
  /transition: transform 200ms/.test(compassBlock));
check('entry: reduced motion stops the continuous compass animation',
  /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.compass-ring,[\s\S]*?\.compass-needle,[\s\S]*?animation: none !important/.test(styleSource));
check('entry: the compass has an accessible entry name',
  /aria-label="Enter the sanctuary"/.test(compassHtml) &&
  /setAttribute\('aria-label', t\('enterLabel'\)\)/.test(appSource));
check('entry: the compass requests fullscreen and then enters',
  /on\(el\.entryCompass, 'click', enterFromCompass\)/.test(appSource) &&
  /requestFullscreen\(\);/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || '') &&
  /enter\(\);/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || ''));
check('entry: a locked session blocks the compass before fullscreen',
  /state\.locked \|\| state\.inside/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || '') &&
  (appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [''])[1].indexOf('state.locked') <
    (appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [''])[1].indexOf('requestFullscreen'));
check('entry: no Fullscreen API still reaches enter()',
  !/supportsFullscreen/.test((appSource.match(/function enterFromCompass\(event\) \{([\s\S]*?)\n  \}/) || [])[1] || ''));
check('entry: the presence footer is visually hidden but stays in the DOM',
  /clip: rect\(0 0 0 0\);/.test(footerBlock) && /width: 1px;/.test(footerBlock) &&
  /<p class="entry-footer" id="entryFooter">/.test(indexHtml));
check('entry: the bilingual subtitle is wired through I18N',
  /id="entrySubtitle"/.test(indexHtml) && /el\.entrySubtitle = byId\('entrySubtitle'\)/.test(appSource) &&
  /el\.entrySubtitle\.textContent = pack\.subtitle/.test(appSource) &&
  /subtitle: 'A journey back to yourself'/.test(appSource) &&
  /subtitle: 'Путешествие к себе'/.test(appSource));
check('entry: the entrance previews the first clip without a third video',
  /function previewFirstFrame/.test(appSource) && /player\.show\(clips\[0\], null/.test(appSource) &&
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

  check('quality: a modern 4G phone gets 1080', pick(phone) === CLIP.url1080, pick(phone));
  check('quality: a modern Wi-Fi phone gets 1080', pick({ mobile: true }) === CLIP.url1080);
  check('quality: a tablet gets 1080', pick({
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
  }) === CLIP.url1080);
  check('quality: a modern desktop gets 1080', pick(desktop) === CLIP.url1080);
  check('quality: a 3G phone gets 720', pick({
    mobile: true, connection: { effectiveType: '3g', downlink: 0.8, rtt: 450 }
  }) === CLIP.url720);
  check('quality: Data Saver gets 720', pick({
    mobile: true, connection: { effectiveType: '4g', downlink: 10, rtt: 50, saveData: true }
  }) === CLIP.url720);
  check('quality: slow 4G downlink gets 720', pick({
    mobile: true, connection: { effectiveType: '4g', downlink: 0.9, rtt: 120 }
  }) === CLIP.url720);
  check('quality: a 2 GB phone gets 720', pick({ mobile: true, memory: 2 }) === CLIP.url720);
  check('quality: a two-core phone gets 720', pick({ mobile: true, cores: 2 }) === CLIP.url720);
  check('quality: Android 8 gets 720', pick({
    mobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 8.1.0; Moto G) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'
  }) === CLIP.url720);
  check('quality: iOS 13 gets 720', pick({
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
    this.style = { setProperty() {}, removeProperty() {} };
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
    if (!this._timer) return;
    clearTimeout(this._timer);
    this.harness.timers.delete(this._timer);
    this._timer = 0;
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

function createPlaybackHarness() {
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
    planFor(url) {
      return plans.get(url) || { error: false, delay: 8, readyState: 4 };
    },
    fail(url, delay) {
      plans.set(url, { error: true, delay: delay === undefined ? 5 : delay, readyState: 0 });
    },
    ok(url, delay, readyState) {
      plans.set(url, {
        error: false,
        delay: delay === undefined ? 8 : delay,
        readyState: readyState === undefined ? 4 : readyState
      });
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
    }
  };

  const navigator = {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
    hardwareConcurrency: 8,
    deviceMemory: 8,
    connection: { effectiveType: '4g', downlink: 10, rtt: 50 }
  };

  const sandbox = {
    console, Date, Math, Promise, Number, String, Boolean, isFinite,
    document, navigator, setTimeout, clearTimeout,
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
  const first = sceneClip('scene-01');
  const second = sceneClip('scene-02');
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
  fallback.cleanup();

  /* 1b. A slow but healthy 1080p load is not counted as started early. */
  const slow = createPlaybackHarness();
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
  playing.currentTime = 6.9;
  playing.fire('timeupdate');
  await loop.wait(40);
  check('player loop: the repeat keeps the already loaded following clip',
    preloaded.getAttribute('src') === nextSource && preloaded.loads === nextLoads,
    String(preloaded.loads) + ' / ' + String(nextLoads));
  check('player loop: the current clip restarts in place without a blank frame',
    loop.current() === playing && playing.classList.contains('is-current') &&
    playing.currentTime < 0.2 && loops.length === 1);
  loop.cleanup();

  /* 2b. The previous frame stays visible until the incoming frame is ready. */
  const handoff = createPlaybackHarness();
  handoff.ok(first.url1080, 8);
  handoff.ok(second.url1080, 90);
  handoff.player.show(first);
  await handoff.wait(40);
  const previous = handoff.current();
  handoff.player.show(second);
  check('player handoff: the previous frame stays current while the next loads',
    handoff.current() === previous && previous.classList.contains('is-current'));
  await handoff.wait(20);
  check('player handoff: the previous frame is still on screen mid-load',
    handoff.current() === previous);
  await handoff.wait(100);
  check('player handoff: the new frame takes over only when ready',
    handoff.current() !== previous && handoff.current().getAttribute('src') === second.url1080);
  handoff.cleanup();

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
  check('player swipe: the neighbour is loading before the fast swipes',
    neighbour.getAttribute('src') === second.url1080 && neighbour.readyState < 2,
    (neighbour.getAttribute('src') || 'none') + ' / ' + String(neighbour.readyState) + ' / ' +
    String(swipe.current() && swipe.current().id));
  swipe.player.show(second, third);
  await swipe.wait(5);
  swipe.player.show(third);
  const seen = [];
  for (let tick = 0; tick < 90; tick += 1) {
    const current = swipe.current();
    const source = current ? current.getAttribute('src') : '';
    if (source && seen[seen.length - 1] !== source) seen.push(source);
    await swipe.wait(5);
  }
  check('player swipe: the last selected scene wins after fast swipes',
    Boolean(swipe.current()) && swipe.current().getAttribute('src') === third.url1080,
    swipe.current() ? swipe.current().getAttribute('src') : 'none');
  check('player swipe: the superseded scene never takes the screen',
    seen.indexOf(second.url1080) === -1, seen.join(' > '));
  swipe.cleanup();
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
  await stalled.wait(1800);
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
  check('player stall: 720p never starts a second fallback',
    stalled.current() === rescued && stalled.player.level() === '720' &&
    rescued.loads === loads && stallErrors.length === 0);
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
  await guard.wait(2100);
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
  await h.wait(2100);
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
  await swipe.wait(2100);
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
    this.context = null;
    this.drawCalls = [];
    this.captureCalls = [];
    this.releaseCalls = [];
    this.capturedPointers = new Set();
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
    if (this.context) return this.context;
    const element = this;
    this.context = {
      globalAlpha: 1,
      fillRect() {}, clearRect() {}, beginPath() {}, closePath() {}, fill() {}, stroke() {},
      moveTo() {}, lineTo() {}, fillText() {}, setTransform() {}, translate() {}, scale() {},
      rotate() {}, rect() {}, clip() {}, quadraticCurveTo() {}, bezierCurveTo() {}, arcTo() {},
      ellipse() {}, arc() {}, save() {}, restore() {},
      drawImage() { element.drawCalls.push(Array.from(arguments)); },
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      measureText: (text) => ({ width: String(text).length * 7 })
    };
    return this.context;
  }
  setPointerCapture(pointerId) {
    this.captureCalls.push(pointerId);
    this.capturedPointers.add(pointerId);
  }
  releasePointerCapture(pointerId) {
    this.releaseCalls.push(pointerId);
    this.capturedPointers.delete(pointerId);
  }
  hasPointerCapture(pointerId) {
    return this.capturedPointers.has(pointerId);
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
  const created = [];
  const windowListeners = {};
  const showCalls = [];
  const warmCalls = [];
  const audioCalls = [];
  const audioWarmCalls = [];
  const muteCalls = [];
  const thresholdCalls = [];
  const stopCalls = [];
  const pauseCalls = [];
  const resumeCalls = [];
  const depthCalls = [];
  const playerPauseCalls = [];
  const playerLoadCalls = [];
  const playerRateCalls = [];
  const audioHoldCalls = [];
  const mistState = { startCalls: 0, active: false, lastOptions: null, dissolveCalls: 0, dissolveMs: 0 };
  const rainState = {
    startCalls: 0, stopCalls: 0, tapCalls: 0, revealCalls: 0, active: false,
    lastOptions: null, lastTap: null, nextReadyCalls: []
  };
  const spareVideo = { id: 'playerNext', readyState: 2 };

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

  if (opts.noDropsCanvas) {
    const dropsCanvas = elements.get('rainGlass');
    if (dropsCanvas) dropsCanvas.getContext = function () { return null; };
  }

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
      const createdElement = new AppElement(tag, '');
      created.push(createdElement);
      return createdElement;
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
    protocol: 'https:'
  };

  const player = {
    ready: true,
    onLoop: null,
    onStart: null,
    onReady: null,
    onError: null,
    init() {},
    warm(clip) {
      warmCalls.push(clip);
    },
    show(clip, following, playerOptions) {
      showCalls.push({ clip, following, options: playerOptions });
    },
    setRate(value) {
      playerRateCalls.push(Number(value));
    },
    pause() {
      playerPauseCalls.push(true);
    },
    load() {
      playerLoadCalls.push(true);
    },
    resume() {
      resumeCalls.push(Date.now());
    },
    freezeForFinale() {
      return true;
    },
    active() {
      return { readyState: 3 };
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
    nextReady(clip) {
      rainState.nextReadyCalls.push(clip);
      if (!opts.spareReady || !clip) return null;
      return spareVideo;
    }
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
    setHold(value) {
      audioHoldCalls.push(Boolean(value));
    },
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

  const rain = {
    init() {},
    start(config) {
      rainState.startCalls += 1;
      rainState.lastOptions = config || null;
      rainState.active = true;
      if (opts.rainBroken) {
        rainState.active = false;
        return false;
      }
      if (config && typeof config.onStart === 'function') config.onStart();
      return true;
    },
    stop() {
      rainState.stopCalls += 1;
      rainState.active = false;
    },
    isActive() {
      return rainState.active;
    },
    reveal() {
      rainState.revealCalls += 1;
      return !opts.rainBroken;
    },
    tap(x, y, source) {
      rainState.tapCalls += 1;
      rainState.lastTap = { x: x, y: y, source: source || null };
      return true;
    }
  };

  const sandbox = {
    console, Date, Math, JSON, Promise, Map, Set, Array, Object, String, Number, Boolean,
    RegExp, Error, URL, URLSearchParams, performance: { now: () => Date.now() },
    document, navigator, location, history: { replaceState() {} }, localStorage,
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
    SanctuaryRain: rain,
    VIDEOS_UNIFIED: UNIFIED,
    VIDEOS_PROD_02: PROD02
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.devicePixelRatio = Number(opts.devicePixelRatio) || 1;
  if (!opts.noPointerEvents) sandbox.PointerEvent = function PointerEvent() {};
  sandbox.addEventListener = (type, handler) => {
    (windowListeners[type] = windowListeners[type] || []).push(handler);
  };
  sandbox.removeEventListener = (type, handler) => {
    if (!windowListeners[type]) return;
    windowListeners[type] = windowListeners[type].filter((item) => item !== handler);
  };

  const source = read('app.js').replace(
    /\}\)\(\);\s*$/,
    'window.__app = { state: state, showFrame: showFrame, maybeStartMist: maybeStartMist, ' +
    'handleFrameError: handleFrameError, handleFrameReady: handleFrameReady, ' +
    'setPaused: setPaused, resumeRuntime: resumeRuntime, endSession: endSession, ' +
    'toggleMute: toggleMute, nextFrame: nextFrame, previousFrame: previousFrame, ' +
    'captionForClip: captionForClip, updateCaption: updateCaption, ' +
    'enter: enter, startSession: startSession, prepareEntrance: prepareEntrance, ' +
    'applyLanguage: applyLanguage, ' +
    'previewFirstFrame: previewFirstFrame, startRain: startRain, stopRain: stopRain, ' +
    'rainTap: rainTap, rainSource: rainSource, revealRain: revealRain, syncRain: syncRain, ' +
    'startDrops: startDrops, stopDrops: stopDrops, drawDrops: drawDrops, ' +
    'collectDropsAt: collectDropsAt, dropsBlocking: dropsBlocking, ' +
    'finishDropGesture: finishDropGesture, resizeDrops: resizeDrops, ' +
    'scheduleDropsViewport: scheduleDropsViewport, ' +
    'suspendRuntime: suspendRuntime };\n})();'
  );
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'app.js' });

  return {
    sandbox,
    element,
    document,
    created,
    storage,
    player,
    audio,
    mist,
    rain,
    spareVideo,
    showCalls,
    warmCalls,
    audioCalls,
    audioWarmCalls,
    muteCalls,
    thresholdCalls,
    stopCalls,
    pauseCalls,
    resumeCalls,
    depthCalls,
    playerPauseCalls,
    playerLoadCalls,
    playerRateCalls,
    audioHoldCalls,
    mistState,
    rainState,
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
    dispatchWindow(type, extra) {
      (windowListeners[type] || []).slice().forEach((handler) => {
        handler(Object.assign({ type }, extra || {}));
      });
    },
    async enter() {
      element('installBtn').fire('click');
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
    rainCanvas: makeCanvas(),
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

async function auditThresholdFog() {
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  check('threshold: the session keeps the 20-scene order and the fifth scene',
    Boolean(state.session) && state.session.clips.length === 20 && state.mistIndex === 4,
    state.session ? String(state.session.clips.length) + ' / ' + String(state.mistIndex) : 'none');
  h.app().showFrame(4);
  await h.wait(20);
  check('threshold: scene 5 does not open the fog before its video is ready',
    h.mistState.startCalls === 0 && state.mistPending === true && state.storyActive === false);
  h.player.onStart(state.session.clips[4]);
  await h.wait(10);
  check('threshold: the audio start alone does not open the fog', h.mistState.startCalls === 0);
  h.player.onReady(state.session.clips[4]);
  await h.wait(20);
  check('threshold: the fog opens once the scene 5 video is ready',
    h.mistState.startCalls === 1 && state.mistPending === false && state.storyActive === true &&
    h.element('stage').classList.contains('is-story-active'));
  h.player.onReady(state.session.clips[4]);
  await h.wait(10);
  check('threshold: repeated readiness does not restart the fog',
    h.mistState.startCalls === 1 && state.storyActive === true);
  h.cleanup();

  /* Returning to the tab while scene 5 is still loading must not open the fog:
   * readiness is stored only for the scene that is on screen. */
  const resumed = createAppHarness();
  await resumed.enter();
  const resumedState = resumed.state();
  resumed.app().showFrame(4);
  await resumed.wait(20);
  check('threshold: a fresh scene starts without readiness',
    resumedState.frameReady === false && resumedState.mistPending === true);
  resumed.player.onReady(resumedState.session.clips[3]);
  resumed.app().resumeRuntime();
  await resumed.wait(20);
  check('threshold: a tab return does not open the fog before scene 5 is ready',
    resumed.mistState.startCalls === 0 && resumedState.frameReady === false &&
    resumedState.storyActive === false && resumedState.mistPending === true);
  resumed.player.onReady(resumedState.session.clips[4]);
  await resumed.wait(20);
  check('threshold: the fog opens once the ready scene returns from the background',
    resumed.mistState.startCalls === 1 && resumedState.storyActive === true);
  resumed.cleanup();

  /* A ready frame that is not the threshold must not open the fog. */
  const other = createAppHarness();
  await other.enter();
  other.app().showFrame(10);
  await other.wait(20);
  other.player.onReady(other.state().session.clips[10]);
  await other.wait(20);
  check('threshold: another scene never opens the fog',
    other.mistState.startCalls === 0 && other.state().storyActive === false);
  other.cleanup();

  /* If both 1080p and 720p fail, the player reports an error and the session
   * must move on instead of freezing behind a fog that never opened. */
  const failed = createAppHarness();
  await failed.enter();
  const failedState = failed.state();
  failed.app().showFrame(4);
  await failed.wait(20);
  failed.player.onError(failedState.session.clips[4]);
  await failed.wait(20);
  check('threshold: an unavailable scene 5 lets the session continue',
    failedState.index === 5 && failedState.mistPending === false &&
    failedState.storyActive === false && failed.mistState.startCalls === 0,
    String(failedState.index));
  check('threshold: the next frame is requested after the scene 5 failure',
    failed.lastShow().clip === failedState.session.clips[5]);
  failed.cleanup();

  /* A fog implementation that refuses to start must release the stage. */
  const broken = createAppHarness({ mistBroken: true });
  await broken.enter();
  broken.app().showFrame(4);
  await broken.wait(20);
  broken.player.onReady(broken.state().session.clips[4]);
  await broken.wait(20);
  check('threshold: a failed fog start leaves the session usable',
    broken.state().storyActive === false && broken.state().mistPending === false &&
    !broken.element('stage').classList.contains('is-story-active'));
  broken.cleanup();
}

/* ------------------------------------------------- rain scene (runtime) */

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

async function auditRainScene() {
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  h.app().showFrame(1);
  await h.wait(20);
  check('rain: the second frame is the overlay scene',
    state.index === 1 && h.rainState.startCalls === 1 &&
    h.rainState.active === true && state.rainActive === true,
    String(state.index) + ' / ' + String(h.rainState.startCalls));

  const showsBefore = h.showCalls.length;
  const warmsBefore = h.warmCalls.length;
  fireTap(h, 195, 500);
  await h.wait(10);
  check('rain: a short tap merges drops without paging',
    state.index === 1 && h.rainState.tapCalls === 1 && h.showCalls.length === showsBefore,
    String(state.index) + ' / ' + String(h.rainState.tapCalls));
  check('rain: a tap starts no extra video load',
    h.showCalls.length === showsBefore && h.warmCalls.length === warmsBefore,
    String(h.showCalls.length - showsBefore) + ' / ' + String(h.warmCalls.length - warmsBefore));
  check('rain: a tap without a ready trail fires the drops at once',
    Boolean(h.rainState.lastTap) && h.rainState.lastTap.source === null);
  check('rain: a tap asks only for the following scene',
    h.rainState.nextReadyCalls.length === 1 &&
    h.rainState.nextReadyCalls[0] === state.session.clips[2],
    h.rainState.nextReadyCalls.length === 1 && h.rainState.nextReadyCalls[0]
      ? h.rainState.nextReadyCalls[0].id
      : 'none');

  const originalShow = h.player.show.bind(h.player);
  let rainActiveAtShow = null;
  h.player.show = function (clip, following, playerOptions) {
    rainActiveAtShow = h.rainState.active;
    return originalShow(clip, following, playerOptions);
  };
  fireSwipe(h, 640, 500);
  await h.wait(20);
  check('rain: a swipe leads from scene 2 to the trail scene 3', state.index === 2, String(state.index));
  check('rain: the effect is cleared before the transition',
    h.rainState.stopCalls === 1 && h.rainState.active === false && rainActiveAtShow === false,
    String(h.rainState.stopCalls) + ' / ' + String(rainActiveAtShow));
  check('rain: the trail scene never starts the overlay',
    h.rainState.startCalls === 1 && state.rainActive === false);

  h.app().showFrame(1);
  await h.wait(20);
  check('rain: returning to scene 2 restarts the overlay',
    state.index === 1 && h.rainState.startCalls === 2 &&
    h.rainState.active === true && state.rainActive === true);
  h.app().showFrame(2);
  await h.wait(20);
  check('rain: leaving scene 2 clears the effect again',
    state.index === 2 && h.rainState.stopCalls === 2 && h.rainState.active === false);
  h.cleanup();

  const back = createAppHarness();
  await back.enter();
  back.app().showFrame(2);
  await back.wait(20);
  fireSwipe(back, 520, 660);
  await back.wait(20);
  check('rain: a downward swipe returns from the trail to scene 2',
    back.state().index === 1 && back.rainState.startCalls === 1 && back.rainState.active === true,
    String(back.state().index));
  back.cleanup();

  const ready = createAppHarness({ spareReady: true });
  await ready.enter();
  ready.app().showFrame(1);
  await ready.wait(20);
  fireTap(ready, 180, 460);
  await ready.wait(10);
  check('rain: a ready trail frame is handed to the clearing',
    Boolean(ready.rainState.lastTap) && ready.rainState.lastTap.source === ready.spareVideo,
    ready.rainState.lastTap && ready.rainState.lastTap.source ? ready.rainState.lastTap.source.id : 'none');
  check('rain: the handed frame belongs to the following scene',
    ready.rainState.nextReadyCalls.length === 1 &&
    ready.rainState.nextReadyCalls[0] === ready.state().session.clips[2]);
  ready.cleanup();

  const broken = createAppHarness({ rainBroken: true });
  await broken.enter();
  broken.app().showFrame(1);
  await broken.wait(20);
  check('rain: a refused start leaves the session usable',
    broken.state().rainActive === false && broken.state().index === 1 &&
    broken.rainState.active === false);
  broken.cleanup();
}

/* ------------------------------------------------------- entrance (runtime) */

const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function auditEntrance() {
  const h = createAppHarness();
  const state = h.state();
  check('entrance: the first forest frame is previewed before entry',
    h.showCalls.length === 1 && Boolean(h.showCalls[0]) &&
    h.showCalls[0].clip === state.session.clips[0] && state.inside === false,
    String(h.showCalls.length));
  check('entrance: nothing is heard before the visitor enters',
    h.audioCalls.length === 0 && h.state().inside === false);
  check('entrance: the entrance is open and the compass is available',
    h.element('entryHead').hidden === false && h.element('installBtn').hidden === false);

  h.player.onReady(state.session.clips[0]);
  check('entrance: a ready first frame marks the entrance',
    state.firstFrameReady === true && state.previewing === true);

  await h.enter();
  check('entrance: a click enters the session on scene 1',
    state.inside === true && state.index === 0 && state.session.clips.length === 20);
  check('entrance: the entrance leaves over 250 ms',
    h.element('entry').classList.contains('is-leaving'));
  check('entrance: entering continues the previewed frame',
    Boolean(h.lastShow()) && h.lastShow().clip === state.session.clips[0]);
  await h.wait(320);
  check('entrance: the entrance is gone after the fade', h.element('entry').hidden === true);
  h.player.onStart(state.session.clips[0]);
  check('entrance: the score starts with the first visible frame',
    h.audioCalls.length === 1 && h.audioCalls[0] === 1, String(h.audioCalls[0]));
  h.cleanup();

  const touch = createAppHarness();
  const touchEntry = touch.element('entry');
  touchEntry.fire('touchstart', { touches: [{ clientX: 195, clientY: 700 }] });
  touchEntry.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 600 }] });
  await touch.wait(20);
  check('entrance: a touch swipe up enters', touch.state().inside === true);
  touch.cleanup();

  const mouse = createAppHarness();
  const mouseEntry = mouse.element('entry');
  mouseEntry.fire('mousedown', { clientX: 195, clientY: 720 });
  mouseEntry.fire('mouseup', { clientY: 620 });
  await mouse.wait(20);
  check('entrance: a mouse swipe up enters', mouse.state().inside === true);
  mouse.cleanup();

  const muted = createAppHarness({ storage: { 'sanctuary.muted': '1' } });
  check('entrance: a saved mute survives the new entrance', muted.state().muted === true);
  await muted.enter();
  muted.player.onStart(muted.state().session.clips[0]);
  check('entrance: a muted visitor enters without the score',
    muted.state().inside === true && muted.audioCalls.length === 0);
  muted.cleanup();

  const until = Date.now() + 3600000;
  const locked = createAppHarness({ storage: { 'sanctuary.door.until': String(until) }, fullscreen: true });
  check('door: a closed door keeps the entrance locked',
    locked.state().locked === true && locked.element('entryLock').hidden === false &&
    locked.showCalls.length === 0);
  check('door: #entryLockTime counts down while the door is closed',
    /^\d{2}:\d{2}:\d{2}$/.test(locked.element('entryLockTime').textContent),
    locked.element('entryLockTime').textContent);
  locked.element('installBtn').fire('click');
  await locked.wait(20);
  check('door: the compass does nothing while the door is closed',
    locked.state().inside === false && locked.state().locked === true &&
    locked.fullscreen().requests === 0);
  const door = locked.element('entry');
  door.fire('touchstart', { touches: [{ clientX: 100, clientY: 400 }] });
  door.fire('touchend', { changedTouches: [{ clientX: 220, clientY: 400 }] });
  await locked.wait(20);
  check('door: a horizontal swipe opens the door and previews the first frame',
    locked.state().locked === false && locked.element('entryLock').hidden === true &&
    locked.showCalls.length >= 1);
  locked.cleanup();

  const lang = createAppHarness();
  lang.app().applyLanguage('ru', false);
  check('language: Russian entry copy replaces the English pack',
    lang.element('entryTitle').textContent === 'YOURSANCTUARY' &&
    lang.element('entrySubtitle').textContent === 'Путешествие к себе');
  check('language: the compass aria-label follows the Russian pack',
    lang.element('installBtn').getAttribute('aria-label') === 'Войти в пространство');
  lang.app().applyLanguage('en', false);
  check('language: English returns for every entry control',
    lang.element('entrySubtitle').textContent === 'A journey back to yourself' &&
    lang.element('installBtn').getAttribute('aria-label') === 'Enter the sanctuary');
  lang.cleanup();

  const full = createAppHarness({ fullscreen: true });
  const compass = full.element('installBtn');
  compass.fire('click');
  await full.wait(10);
  check('compass: one press requests fullscreen and enters the session',
    full.fullscreen().requests === 1 && full.state().inside === true &&
    full.document.fullscreenElement === full.document.documentElement);
  check('compass: the visible label is gone but the aria name remains',
    compass.getAttribute('aria-label') === 'Enter the sanctuary' &&
    compass.getAttribute('aria-pressed') === null);
  full.cleanup();

  const noApi = createAppHarness();
  noApi.element('installBtn').fire('click');
  await noApi.wait(10);
  check('compass: without the Fullscreen API the ordinary entry still runs',
    noApi.state().inside === true && noApi.showCalls.length >= 2);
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

/* --------------------------------------------------- rain gap (runtime) */

async function auditRainGap() {
  const armed = createAppHarness({ spareReady: true });
  await armed.enter();
  armed.app().showFrame(1);
  await armed.wait(20);
  check('rain auto: readiness is the trigger, not the frame itself',
    armed.rainState.revealCalls === 0);
  armed.player.onReady(armed.state().session.clips[1]);
  await armed.wait(20);
  check('rain auto: the first visible frame arms the left drop',
    armed.rainState.revealCalls === 1, String(armed.rainState.revealCalls));
  check('rain auto: the reveal asks only for the following scene',
    typeof armed.rainState.lastOptions.source === 'function' &&
    armed.rainState.lastOptions.source() === armed.spareVideo &&
    armed.rainState.nextReadyCalls[armed.rainState.nextReadyCalls.length - 1] ===
      armed.state().session.clips[2]);

  const dry = createAppHarness();
  await dry.enter();
  dry.app().showFrame(1);
  dry.player.onReady(dry.state().session.clips[1]);
  await dry.wait(20);
  check('rain auto: an unready following scene gives no frame',
    dry.rainState.lastOptions.source() === null);
  dry.cleanup();

  armed.app().showFrame(2);
  await armed.wait(20);
  check('rain auto: leaving scene 2 clears the effect and its timer',
    armed.rainState.active === false && armed.state().rainActive === false);
  armed.cleanup();

  const cut = createAppHarness();
  await cut.enter();
  const clips = cut.state().session.clips;
  cut.app().showFrame(1);
  await cut.wait(20);
  fireSwipe(cut, 640, 500);
  await cut.wait(20);
  check('rain: the swipe from scene 2 lands on the trail scene 3',
    cut.state().index === 2 && cut.state().rainActive === false);
  check('rain: the 2 to 3 transition is a direct cut without extra dimming',
    Boolean(cut.lastShow()) && cut.lastShow().clip === clips[2] &&
    cut.lastShow().options.fadeMs === 1,
    String(cut.lastShow() && cut.lastShow().options.fadeMs));
  cut.cleanup();

  /* Framing: the gap must crop the same full-screen cover frame the player
   * shows, under the real screen coordinates. */
  const framing = canvasHarness({ record: true });
  framing.run('rain.js');
  const framingApi = framing.sandbox.SanctuaryRain;
  framingApi.init({});
  framingApi.start({});
  const video = { readyState: 2, videoWidth: 360, videoHeight: 640 };
  framingApi.tap(60, 420, video);
  const left = framing.draws().filter((entry) => entry.length === 9)[0];
  framingApi.tap(300, 420, video);
  const right = framing.draws().filter((entry) => entry.length === 9)[1];
  const scale = Math.max(390 / 360, 844 / 640);
  const offsetX = (390 - 360 * scale) / 2;
  const radius = Math.max(52, 390 / 6);
  const expectLeft = (60 - radius - offsetX) / scale;
  const expectRight = (300 - radius - offsetX) / scale;
  check('rain crop: a left touch opens the left part of the next frame',
    Boolean(left) && Math.abs(left[1] - expectLeft) < 0.6,
    left ? String(left[1]) + ' / ' + String(expectLeft) : 'none');
  check('rain crop: two horizontal touches open different regions',
    Boolean(left) && Boolean(right) && right[1] > left[1] + 120 &&
    Math.abs(right[1] - expectRight) < 0.6,
    left && right ? String(left[1]) + ' / ' + String(right[1]) : 'none');
  check('rain crop: both regions keep the same size and row',
    Boolean(left) && Boolean(right) &&
    Math.abs(left[3] - right[3]) < 0.01 && Math.abs(left[2] - right[2]) < 0.01);
  check('rain crop: the manual gap spans a third of the screen width',
    Math.abs(radius * 2 - 390 / 3) < 0.6, String(radius * 2));
  framing.step(4000);
  check('rain gap: the manual gap stays for the whole scene',
    framingApi.snapshot().manual === true && framingApi.snapshot().gap === true);
  framingApi.stop();

  const calm = canvasHarness({ reduceMotion: true });
  calm.run('rain.js');
  const calmApi = calm.sandbox.SanctuaryRain;
  calmApi.init({});
  let source = null;
  calmApi.start({ source: () => source });
  calmApi.reveal();
  await waitMs(760);
  const waiting = calmApi.snapshot();
  check('rain auto: a still trace waits without an empty mask',
    waiting.gap === false && waiting.still === true && waiting.auto === false);
  source = video;
  await waitMs(500);
  check('rain auto: the first gap opens once the frame is ready',
    calmApi.snapshot().auto === true && calmApi.snapshot().revealed === true &&
    calmApi.snapshot().narrow === true);
  const onceGap = calmApi.snapshot();
  calmApi.reveal();
  await waitMs(120);
  check('rain auto: one automatic reveal per visit',
    onceGap.auto === true && calmApi.snapshot().auto === true &&
    calmApi.snapshot().revealed === true);
  await waitMs(1050);
  calmApi.reveal();
  await waitMs(760);
  check('rain auto: the automatic reveal never repeats after it fades',
    calmApi.snapshot().auto === false && calmApi.snapshot().revealed === true);
  calmApi.stop();

  const cancelled = canvasHarness({ reduceMotion: true });
  cancelled.run('rain.js');
  const cancelledApi = cancelled.sandbox.SanctuaryRain;
  cancelledApi.init({});
  cancelledApi.start({ source: () => video });
  cancelledApi.reveal();
  cancelledApi.tap(120, 400, video);
  await waitMs(800);
  check('rain auto: a manual touch cancels the automatic reveal',
    cancelledApi.snapshot().manual === true && cancelledApi.snapshot().auto === false &&
    cancelledApi.snapshot().revealed === true);
  cancelledApi.stop();

  const sliding = canvasHarness();
  sliding.run('rain.js');
  const slidingApi = sliding.sandbox.SanctuaryRain;
  slidingApi.init({});
  let lateSource = null;
  slidingApi.start({ source: () => lateSource });
  slidingApi.reveal();
  await waitMs(760);
  const dropped = slidingApi.snapshot();
  check('rain auto: one noticeable drop starts on the left',
    dropped.flowing === 1 && dropped.auto === false && Boolean(dropped.autoAt) &&
    dropped.autoAt.x < 390 * 0.35,
    JSON.stringify(dropped.autoAt));
  for (let frame = 0; frame < 60; frame += 1) sliding.step(16);
  check('rain auto: the drop keeps sliding over scene 2 while the frame is absent',
    slidingApi.snapshot().auto === false && slidingApi.snapshot().revealed === false);
  lateSource = video;
  await waitMs(420);
  check('rain auto: the first gap appears when the following frame arrives',
    slidingApi.snapshot().auto === true && slidingApi.snapshot().revealed === true);
  slidingApi.stop();

  const leaving = canvasHarness();
  leaving.run('rain.js');
  const leavingApi = leaving.sandbox.SanctuaryRain;
  leavingApi.init({});
  leavingApi.start({ source: () => video });
  leavingApi.reveal();
  await waitMs(120);
  leavingApi.stop();
  await waitMs(760);
  check('rain auto: leaving before the delay leaves no drop and no gap',
    leavingApi.isActive() === false && leavingApi.snapshot().drops === 0 &&
    leavingApi.snapshot().gap === false);
  leavingApi.stop();

  const revisit = canvasHarness({ reduceMotion: true });
  revisit.run('rain.js');
  const revisitApi = revisit.sandbox.SanctuaryRain;
  revisitApi.init({});
  revisitApi.start({ source: () => video });
  revisitApi.reveal();
  revisitApi.stop();
  revisitApi.start({ source: () => null });
  await waitMs(800);
  check('rain auto: a new visit inherits no timer from the old one',
    revisitApi.snapshot().auto === false && revisitApi.snapshot().revealed === false &&
    revisitApi.snapshot().flowing === 0);
  revisitApi.stop();
}

/* --------------------------------------- canvas 2D availability (runtime) */

function auditCanvasAvailability() {
  const missingMist = canvasHarness({ noContext: true });
  missingMist.run('mist.js');
  const missingMistApi = missingMist.sandbox.SanctuaryMist;
  missingMistApi.init({});
  const mistStarted = missingMistApi.start({});
  check('mist: no Canvas 2D means start returns false before activation',
    mistStarted === false && missingMistApi.isActive() === false && missingMist.rafCalls() === 0);

  const missingRain = canvasHarness({ noContext: true });
  missingRain.run('rain.js');
  const missingRainApi = missingRain.sandbox.SanctuaryRain;
  missingRainApi.init({});
  const rainStarted = missingRainApi.start({});
  check('rain: no Canvas 2D means start returns false before activation',
    rainStarted === false && missingRainApi.isActive() === false &&
    missingRainApi.tap(10, 10, null) === false);

  const liveRain = canvasHarness();
  liveRain.run('rain.js');
  const rainApi = liveRain.sandbox.SanctuaryRain;
  rainApi.init({});
  check('rain: a live Canvas 2D starts the overlay', rainApi.start({}) === true && rainApi.isActive() === true);
  const beforeTap = rainApi.snapshot();
  const tapped = rainApi.tap(195, 500, null);
  const afterTap = rainApi.snapshot();
  check('rain: a tap merges edge drops into a flowing drop',
    tapped === true && beforeTap.flowing === 0 && afterTap.flowing >= 1 && afterTap.drops <= beforeTap.drops + 1,
    JSON.stringify(afterTap));
  check('rain: without a ready frame there is no clearing',
    beforeTap.gap === false && afterTap.gap === false);
  rainApi.stop();
  check('rain: stop clears the overlay', rainApi.isActive() === false && rainApi.snapshot().drops === 0);

  const gapedRain = canvasHarness();
  gapedRain.run('rain.js');
  const gapedApi = gapedRain.sandbox.SanctuaryRain;
  gapedApi.init({});
  gapedApi.start({});
  gapedApi.tap(195, 420, { readyState: 2, videoWidth: 360, videoHeight: 640 });
  check('rain: a ready trail frame opens the clearing', gapedApi.snapshot().gap === true,
    JSON.stringify(gapedApi.snapshot()));
  gapedApi.stop();

  const calmRain = canvasHarness({ reduceMotion: true });
  calmRain.run('rain.js');
  const calmApi = calmRain.sandbox.SanctuaryRain;
  calmApi.init({});
  calmApi.start({});
  calmApi.tap(195, 500, null);
  check('rain: reduced motion keeps the effect still',
    calmApi.snapshot().reduced === true && calmRain.rafCalls() === 0,
    String(calmRain.rafCalls()));
  calmApi.stop();

  const liveMist = canvasHarness();
  liveMist.run('mist.js');
  const mistApi = liveMist.sandbox.SanctuaryMist;
  mistApi.init({});
  check('mist: a live Canvas 2D starts the threshold', mistApi.start({}) === true && mistApi.isActive() === true);
  mistApi.stop();
  check('mist: stop ends the threshold', mistApi.isActive() === false);

  const calmMist = canvasHarness({ reduceMotion: true });
  calmMist.run('mist.js');
  const calmMistApi = calmMist.sandbox.SanctuaryMist;
  calmMistApi.init({});
  calmMistApi.start({});
  check('mist: reduced motion paints once without an animation loop',
    calmMistApi.isActive() === true && calmMist.rafCalls() <= 1,
    String(calmMist.rafCalls()));
  calmMistApi.stop();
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
  check('error pause: resuming handles the saved failure before the player',
    state.pendingFrameError === null && state.index === 11 && state.paused === false &&
    h.resumeCalls.length === resumesBefore,
    String(state.index) + ' / ' + String(h.resumeCalls.length - resumesBefore));
  check('error pause: the next scene is requested after the saved failure',
    Boolean(h.lastShow()) && h.lastShow().clip === state.session.clips[11],
    h.lastShow() ? h.lastShow().clip.id : 'none');
  h.app().setPaused(true);
  h.app().setPaused(false);
  await h.wait(10);
  check('error pause: an ordinary resume still resumes the player',
    h.resumeCalls.length === resumesBefore + 1 &&
    state.index === 11 && state.pendingFrameError === null);
  h.cleanup();
}

async function auditNextFrameReadiness() {
  const h = createPlaybackHarness();
  const first = sceneClip('next-a');
  const second = sceneClip('next-b');
  const third = sceneClip('next-c');
  h.ok(first.url1080, 8);
  h.ok(second.url1080, 260);
  h.player.show(first, second);
  await h.wait(500);
  check('player next ready: a loading neighbour is not offered', h.player.nextReady(second) === null,
    h.player.nextReady(second) ? 'element' : 'null');
  await h.wait(400);
  const spare = h.player.nextReady(second);
  check('player next ready: the ready neighbour comes from the spare slot',
    spare !== null && spare === h.inactive(), spare ? spare.id : 'none');
  check('player next ready: only the expected scene is offered',
    h.player.nextReady(third) === null && h.player.nextReady(first) === null);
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
    'in-this-moment': 96,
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
    for (let tick = 0; tick < 8; tick += 1) await Promise.resolve();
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
          this.playing = true;
        },
        stop() {
          this.stopCalls += 1;
          this.playing = false;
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
  const h = makeAudioHarness();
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

  const mute = makeAudioHarness();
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

  const paused = makeAudioHarness();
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

  const tab = makeAudioHarness();
  tab.audio.unlock();
  tab.audio.play(5);
  await tab.wait(40);
  tab.setHidden(true);
  check('audio tab: a hidden tab pauses the score', tab.audio.snapshot().playing === false);
  tab.setHidden(false);
  await tab.wait(40);
  check('audio tab: returning to the tab resumes the score',
    tab.audio.current() === 'part1' && tab.audio.snapshot().playing === true);

  const late = makeAudioHarness({ decodeDelay: { 'part1-entry': 60, 'part2-descent': 5 } });
  late.audio.unlock();
  late.audio.play(1);
  await late.wait(5);
  late.audio.play(18);
  await late.wait(90);
  check('audio late start: the superseded part never takes the sound',
    late.audio.current() === 'part2' && late.findPart('part1-entry').length === 0,
    late.audio.current() + ' / ' + String(late.findPart('part1-entry').length));

  const fallback = makeAudioHarness({ failWebm: true });
  fallback.audio.unlock();
  fallback.audio.play(1);
  await fallback.wait(60);
  const m4a = fallback.findPart('part1-entry');
  check('audio fallback: a failed WebM switches to M4A',
    fallback.audio.format() === 'm4a' && m4a.length === 1 &&
    fallback.fetchLog.some((url) => url.indexOf('part1-entry.m4a') !== -1),
    fallback.audio.format());
  check('audio fallback: the M4A part still plays', fallback.audio.current() === 'part1');

  const noWebm = makeAudioHarness({ webm: false });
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
      const response = await fetch(url, { method: 'HEAD', redirect: 'follow' });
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
        redirect: 'follow'
      });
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

const SCORE_FILES = [
  'part1-entry', 'part2-descent', 'part3-threshold', 'part4-emergence', 'part5-return'
];
const SCORE_BASE = 'https://s3.twcstorage.ru/digital-sanctuary/audio-score-v1/';
const PROD_AUDIO_BASE = 'https://s3.twcstorage.ru/digital-sanctuary/releases/ys-prod-02/audio/';
const PROD_AUDIO_THEMES = [
  'in-this-moment',
  'life-in-motion',
  'the-long-dark',
  'a-kind-of-hope',
  'i-walk-with-ghosts',
  'never-dying',
  'undertow',
  'the-distant-sun'
];
const AMBIENCE_FILES = ['calm-river', 'deep-water', 'shore-seagulls'];
const AMBIENCE_BASE = 'https://s3.twcstorage.ru/digital-sanctuary/audio-session-v2/';

async function onlineAudit() {
  check('online: the production score exposes sixteen audio URLs',
    PROD_AUDIO_THEMES.length === 8, String(PROD_AUDIO_THEMES.length * 2));
  const jobs = [];
  UNIFIED.forEach((clip) => {
    jobs.push({ url: clip.url720, size: clip.size720, label: '720 ' + clip.sourceId });
    jobs.push({ url: clip.url1080, size: clip.size, label: '1080 ' + clip.sourceId });
  });
  SCORE_FILES.forEach((name) => {
    ['webm', 'm4a'].forEach((ext) => {
      jobs.push({
        url: SCORE_BASE + name + '.' + ext,
        size: 0,
        min: 40000,
        range: true,
        label: 'score ' + name + '.' + ext
      });
    });
  });
  PROD_AUDIO_THEMES.forEach((name) => {
    ['webm', 'm4a'].forEach((ext) => {
      jobs.push({
        url: PROD_AUDIO_BASE + ext + '/' + name + '.' + ext,
        size: 0,
        min: 40000,
        range: true,
        mime: ext === 'webm' ? /^audio\/webm$/ : /^audio\/(?:mp4|m4a|x-m4a)$/,
        label: 'production audio ' + name + '.' + ext
      });
    });
  });
  AMBIENCE_FILES.forEach((name) => {
    jobs.push({
      url: AMBIENCE_BASE + name + '.webm',
      size: 0,
      min: 10000,
      label: 'ambience ' + name + '.webm'
    });
  });

  let cursor = 0;
  const results = [];
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor];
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
  await Promise.all(Array.from({ length: 4 }, worker));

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
  check('scene audio: the fog starts the threshold tail', h.thresholdCalls.length === 1);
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
  const h = makeAudioHarness();
  h.audio.unlock();
  h.audio.play(1);
  await h.wait(40);
  check('production audio: scene 1 uses the opening episode',
    h.audio.current() === 'part8', h.audio.current());
  check('production audio: the theme comes from the release prefix',
    h.fetchLog.some((url) => url.indexOf('releases/ys-prod-02/audio/webm/in-this-moment.webm') !== -1),
    h.fetchLog[0] || 'none');
  const opening = h.findPart('in-this-moment');
  check('production audio: the episode loops inside its boundaries',
    opening.length === 1 && opening[0].loop === true &&
    opening[0].loopStart === 1 && opening[0].loopEnd > 1,
    opening.length ? String(opening[0].loopStart) + '/' + String(opening[0].loopEnd) : 'none');
  const firstSource = opening[0];
  h.audio.play(2);
  await h.wait(10);
  check('production audio: scene 2 keeps the same sounding theme',
    h.findPart('in-this-moment').length === 1 && h.findPart('in-this-moment')[0] === firstSource);

  const episodes = [
    [3, 'part12', 'life-in-motion'],
    [5, 'part9', 'the-long-dark'],
    [7, 'part11', 'a-kind-of-hope'],
    [10, 'part10', 'i-walk-with-ghosts'],
    [14, 'part13', 'never-dying'],
    [17, 'part7', 'undertow'],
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
    clips.length === 20 && state.mistIndex === 4, String(clips.length) + ' / ' + String(state.mistIndex));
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
    state.mistPending === true && h.mistState.startCalls === 0);
  h.player.onReady(clips[4]);
  await h.wait(20);
  check('production: the fog opens on scene 5',
    h.mistState.startCalls === 1 && state.storyActive === true &&
    h.element('stage').classList.contains('is-story-active'));

  h.app().showFrame(12);
  await h.wait(20);
  check('production: scene 13 starts six drops',
    Boolean(state.drops) && state.drops.targets.length === 6 && state.drops.remaining === 6,
    state.drops ? String(state.drops.targets.length) : 'none');
  check('production: the drops show the gathering prompt',
    h.element('captionText').textContent === 'Brush the glass to gather the drops',
    h.element('captionText').textContent);
  h.app().nextFrame();
  check('production: uncollected drops hold the route on scene 13', state.index === 12,
    String(state.index));
  const dropsCanvas = h.element('rainGlass');
  state.drops.targets.slice().forEach((drop) => {
    dropsCanvas.fire('pointerdown', { clientX: drop.x, clientY: drop.y, pointerId: 1 });
  });
  dropsCanvas.fire('pointerup', { pointerId: 1 });
  check('production: six drops clear the glass', state.drops && state.drops.remaining === 0,
    state.drops ? String(state.drops.remaining) : 'none');
  check('production: the caption returns to scene 13 once the glass is clear',
    h.element('captionText').textContent === PROD_CAPTIONS[12][0],
    h.element('captionText').textContent);
  h.element('stage').fire('touchend', {
    touches: [], changedTouches: [{ clientX: 195, clientY: 500 }]
  });
  check('production: the tail of the last drop gesture cannot page',
    state.index === 12, String(state.index));
  await h.wait(80);
  fireSwipe(h, 600, 470);
  await h.wait(20);
  check('production: the route continues after the drops', state.index === 13,
    String(state.index));
  check('production: the caption returns after the drops',
    h.element('captionText').textContent === PROD_CAPTIONS[13][0],
    h.element('captionText').textContent);

  h.app().showFrame(19);
  h.player.onStart(clips[19]);
  h.app().endSession();
  await h.wait(10);
  check('production: Niagara closes the route on the finale screen',
    state.finaleOpen === true && h.element('finale').hidden === false);
  check('production: the finale carries no two-hour timer',
    indexHtml.indexOf('finaleTimer') === -1 && h.element('finale').hidden === false);
  check('production: closing the route fades the episode score for 0.7 seconds',
    h.stopCalls[h.stopCalls.length - 1] === 0.7, String(h.stopCalls[h.stopCalls.length - 1]));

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

const PROD_STORY_PART = [0, 8, 8, 12, 12, 9, 9, 11, 11, 11, 10, 10, 10, 10, 13, 13, 13, 7, 7, 7, 6];
const PROD_PART_FILE = {
  6: 'the-distant-sun',
  7: 'undertow',
  8: 'in-this-moment',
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
  check('episode forward: every theme starts at offset zero',
    Object.values(PROD_PART_FILE).every((theme) => {
      const source = forward.findPart(theme)[0];
      return Boolean(source) && source.offset === 0;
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
      const startedAt = h.context().currentTime;
      h.audio.play(toScene);
      await h.wait(1);
      const next = h.findPart(toTheme)[0];
      const fade = lastLinearAfter(oldGain.gain.events, oldEvents, 0);
      const attack = lastLinearTo(h.gainForPart(toPart).gain.events, PROD_PART_LEVEL[toPart]);
      const label = fromScene + ' → ' + toScene;
      check('boundary ' + label + ': the episode changes once',
        h.audio.current() === 'part' + toPart && h.findPart(toTheme).length === 1 &&
        Boolean(next) && next.offset === 0,
        h.audio.current() + ' / ' + String(h.findPart(toTheme).length));
      check('boundary ' + label + ': both themes overlap without silence',
        old.playing && next.playing && h.active().length >= 2,
        String(h.active().length));
      check('boundary ' + label + ': the old theme fades in 0.7 s',
        Boolean(fade) && Math.abs((fade.at - startedAt) - 0.7) < 0.03,
        fade ? String(fade.at - startedAt) : 'none');
      check('boundary ' + label + ': the new theme attacks in 0.7 s',
        Boolean(attack) && Math.abs((attack.at - (startedAt + 0.03)) - 0.7) < 0.03,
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
  check('boundary 4 → 5: the old theme fades in 0.7 s',
    Boolean(lifeFade) && Math.abs((lifeFade.at - t0) - 0.7) < 0.03,
    lifeFade ? String(lifeFade.at - t0) : 'none');
  check('boundary 4 → 5: the new theme attacks in 0.7 s',
    Boolean(darkAttack) && Math.abs((darkAttack.at - (t0 + 0.03)) - 0.7) < 0.03,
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
  check('boundary 6 → 7: the old theme fades in 0.7 s',
    Boolean(darkFade) && Math.abs((darkFade.at - t2) - 0.7) < 0.03,
    darkFade ? String(darkFade.at - t2) : 'none');
  check('boundary 6 → 7: the new theme attacks in 0.7 s',
    Boolean(hopeAttack) && Math.abs((hopeAttack.at - (t2 + 0.03)) - 0.7) < 0.03,
    hopeAttack ? String(hopeAttack.at - (t2 + 0.03)) : 'none');
  check('boundary 6 → 7: the master gain is untouched',
    h.master().gain.events.length === masterEvents);
  check('boundary 6 → 7: A Kind of Hope starts at offset zero', hope.offset === 0);

  /* 16 → 17 with a slow download: the previous episode must keep sounding
     until the requested theme is decoded, then the crossfade must complete
     without a silent sample. */
  const slow = makeAudioHarness({ virtualClock: true, decodeDelay: { undertow: 80 } });
  slow.audio.unlock();
  slow.audio.play(16);
  await slow.wait(1);
  const ghosts = slow.findPart('never-dying')[0];
  const ghostsGain = slow.gainForPart(13);
  const ghostsEvents = ghostsGain.gain.events.length;
  const t3 = slow.context().currentTime;
  slow.audio.play(17);
  await slow.wait(40);
  check('boundary 16 → 17: the old theme keeps playing while Undertow loads',
    ghosts.playing && slow.findPart('undertow').length === 0 &&
    slow.findPart('never-dying')[0] === ghosts);
  check('boundary 16 → 17: there is no silence during the load',
    slow.active().length >= 1, String(slow.active().length));
  await slow.wait(40);
  const undertow = slow.findPart('undertow')[0];
  check('boundary 16 → 17: Undertow starts exactly once after the load',
    slow.findPart('undertow').length === 1 && Boolean(undertow) &&
    undertow === slow.findPart('undertow')[0]);
  check('boundary 16 → 17: the previous theme is still finishing its fade',
    ghosts.playing && slow.active().length >= 2,
    String(slow.active().length));
  const ghostsFade = lastLinearAfter(ghostsGain.gain.events, ghostsEvents, 0);
  const undertowAttack = lastLinearTo(slow.gainForPart(7).gain.events, PROD_PART_LEVEL[7]);
  check('boundary 16 → 17: the old theme fades in 0.7 s',
    Boolean(ghostsFade) && Math.abs((ghostsFade.at - t3) - 0.7) < 0.03,
    ghostsFade ? String(ghostsFade.at - t3) : 'none');
  check('boundary 16 → 17: Undertow attacks in 0.7 s',
    Boolean(undertowAttack) && Math.abs((undertowAttack.at - (t3 + 0.03)) - 0.7) < 0.03,
    undertowAttack ? String(undertowAttack.at - (t3 + 0.03)) : 'none');
  check('boundary 16 → 17: Undertow starts at offset zero', undertow.offset === 0);
  await slow.tick(800);
  check('boundary 16 → 17: the old source is released after the crossfade',
    ghosts.playing === false && undertow.playing === true);
  slow.context().currentTime += 5;
  slow.audio.play(18);
  await slow.wait(1);
  check('boundary 17 → 18: Undertow keeps the same source and position',
    slow.findPart('undertow')[0] === undertow &&
    slow.audio.position() > 4 && slow.audio.current() === 'part7',
    String(slow.audio.position()));

  /* 19 → 20: the finale theme must not start twice, including a repeated
     onStart while the file is still loading. */
  const finale = makeAudioHarness({ virtualClock: true, decodeDelay: { 'the-distant-sun': 80 } });
  finale.audio.unlock();
  finale.audio.play(19);
  await finale.wait(1);
  const undertowSource = finale.findPart('undertow')[0];
  finale.audio.play(20);
  await finale.wait(30);
  finale.audio.play(20);
  await finale.wait(30);
  check('boundary 19 → 20: the sea keeps sounding while the sun loads',
    undertowSource.playing && finale.findPart('the-distant-sun').length === 0 &&
    finale.active().length >= 1);
  await finale.wait(30);
  const sun = finale.findPart('the-distant-sun')[0];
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
  const back = makeAudioHarness({ virtualClock: true, decodeDelay: { undertow: 80 } });
  back.audio.unlock();
  back.audio.play(16);
  await back.wait(1);
  const ghosts = back.findPart('never-dying')[0];
  const ghostsEvents = back.gainForPart(13).gain.events.length;
  back.context().currentTime += 2;
  back.audio.play(17);
  await back.wait(40);
  back.audio.play(16);
  await back.wait(100);
  check('stale load: a quick back-swipe never starts the superseded theme',
    back.findPart('undertow').length === 0 &&
    back.findPart('never-dying')[0] === ghosts);
  check('stale load: a quick back-swipe restores the sounding part',
    back.audio.current() === 'part13' && back.audio.part() === 13);
  check('stale load: a quick back-swipe schedules no fade',
    back.gainForPart(13).gain.events.length === ghostsEvents);
  check('stale load: a quick back-swipe keeps the position',
    back.audio.position() > 1.5, String(back.audio.position()));

  const paused = makeAudioHarness({ virtualClock: true, decodeDelay: { undertow: 80 } });
  paused.audio.unlock();
  paused.audio.play(16);
  await paused.wait(1);
  paused.audio.play(17);
  await paused.wait(20);
  paused.audio.setPaused(true);
  await paused.wait(100);
  check('stale load: a download finishing during pause stays silent',
    paused.findPart('undertow').length === 0 &&
    paused.audio.snapshot().paused === true &&
    paused.audio.snapshot().playing === false);
  paused.audio.setPaused(false);
  await paused.wait(1);
  check('stale load: the explicit resume starts the current theme at zero',
    paused.audio.current() === 'part7' &&
    paused.audio.snapshot().playing === true &&
    paused.findPart('undertow')[0].offset === 0);

  const muted = makeAudioHarness({ virtualClock: true, decodeDelay: { undertow: 80 } });
  muted.audio.unlock();
  muted.audio.play(16);
  await muted.wait(1);
  muted.audio.play(17);
  await muted.wait(20);
  muted.audio.setMuted(true);
  await muted.wait(100);
  check('stale load: a download finishing while muted stays silent',
    muted.findPart('undertow').length === 0 && muted.audio.current() === '');
  muted.audio.setMuted(false);
  await muted.wait(1);
  check('stale load: unmuting alone starts nothing',
    muted.findPart('undertow').length === 0 && muted.audio.current() === '');
  muted.audio.play(17);
  await muted.wait(1);
  check('stale load: the next explicit play after unmute starts Undertow',
    muted.findPart('undertow').length === 1 && muted.audio.current() === 'part7');

  const stopped = makeAudioHarness({ virtualClock: true, decodeDelay: { undertow: 80 } });
  stopped.audio.unlock();
  stopped.audio.play(16);
  await stopped.wait(1);
  stopped.audio.play(17);
  await stopped.wait(20);
  const stopAt = stopped.context().currentTime;
  stopped.audio.stop(0.7);
  await stopped.wait(100);
  const stopFade = lastLinearTo(stopped.gainForPart(13).gain.events, 0);
  check('stale load: a download finishing after the exit stays silent',
    stopped.findPart('undertow').length === 0 &&
    stopped.audio.snapshot().stopped === true &&
    stopped.audio.current() === '');
  check('stale load: the exit fade lasts 0.7 s',
    Boolean(stopFade) && Math.abs((stopFade.at - stopAt) - 0.7) < 0.03,
    stopFade ? String(stopFade.at - stopAt) : 'none');

  const hidden = makeAudioHarness({ virtualClock: true, decodeDelay: { undertow: 80 } });
  hidden.audio.unlock();
  hidden.audio.play(16);
  await hidden.wait(1);
  hidden.audio.play(17);
  await hidden.wait(20);
  hidden.setHidden(true);
  await hidden.wait(100);
  check('stale load: a download finishing in a hidden tab stays silent',
    hidden.findPart('undertow').length === 0 &&
    hidden.audio.snapshot().playing === false);
  hidden.setHidden(false);
  await hidden.wait(1);
  check('stale load: returning to the tab starts the current theme once',
    hidden.findPart('undertow').length === 1 &&
    hidden.audio.current() === 'part7');

  const fast = makeAudioHarness({
    virtualClock: true,
    decodeDelay: { 'never-dying': 120, undertow: 120 }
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
    fast.findPart('never-dying').length === 0 &&
    fast.findPart('undertow').length === 1 &&
    fast.audio.current() === 'part7',
    String(fast.findPart('never-dying').length) + ' / ' + String(fast.findPart('undertow').length));
  check('stale load: the old sounding theme covers the fast swipe',
    stillOld >= 1 && fast.active().length >= 1);

  [back, paused, muted, stopped, hidden, fast].forEach((item) => {
    try { item.audio.stop(0.1); } catch (_) {}
  });
}

async function auditAudioFallback() {
  const h = makeAudioHarness({ virtualClock: true, failWebm: true });
  h.audio.unlock();
  h.audio.play(17);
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
  partial.audio.play(17);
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
  safari.audio.play(17);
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
  const state = h.state();
  const clips = state.session.clips;
  h.app().showFrame(4);
  await h.wait(20);
  h.player.onReady(clips[4]);
  await h.wait(20);
  check('mist audio: the fog opens on scene 5 before the score is touched',
    h.mistState.startCalls === 1 && state.storyActive === true);

  const before = {
    depth: h.depthCalls.length,
    audio: h.audioCalls.length,
    stop: h.stopCalls.length,
    pause: h.pauseCalls.length
  };
  const options = h.mistState.lastOptions;
  options.onGesturePrime();
  [0, 16, 32.5, 48, 65].forEach((value) => options.onProgress(value));
  options.onCleared();
  await h.wait(20);
  check('mist audio: entering, clearing and finishing the gesture never change depth',
    h.depthCalls.length === before.depth &&
    h.depthCalls.every((value) => value === 1),
    h.depthCalls.join(','));
  check('mist audio: the gesture never stops or restarts the score',
    h.audioCalls.length === before.audio && h.stopCalls.length === before.stop &&
    h.pauseCalls.length === before.pause);
  check('mist audio: the visual timing is unchanged',
    state.mistDone === true && h.mistState.dissolveCalls === 1 &&
    h.mistState.dissolveMs === 850 && state.storyActive === true);
  check('mist audio: the automatic advance keeps the 850 + 1800 schedule',
    state.mistWait === true && state.mistRemaining === 2650,
    String(state.mistRemaining));

  await h.wait(2650);
  check('mist audio: the cleared fog advances to scene 6', state.index === 5,
    String(state.index));
  check('mist audio: the automatic advance leaves the story state',
    state.storyActive === false && !h.element('stage').classList.contains('is-story-active'));
  check('production: the caption returns after the fog',
    h.element('captionText').textContent === PROD_CAPTIONS[5][0],
    h.element('captionText').textContent);
  h.player.onStart(clips[5]);
  check('mist audio: scene 6 starts The Long Dark entrance',
    h.audioCalls[h.audioCalls.length - 1] === 6,
    String(h.audioCalls[h.audioCalls.length - 1]));

  h.app().showFrame(5);
  h.player.onStart(clips[5]);
  check('mist audio: scene 6 keeps the same episode request',
    h.audioCalls[h.audioCalls.length - 1] === 6);
  h.app().previousFrame();
  await h.wait(10);
  h.player.onStart(clips[4]);
  check('mist audio: 6 → 5 keeps the same episode request',
    h.audioCalls[h.audioCalls.length - 1] === 5);
  check('mist audio: going back never reopens the fog', h.mistState.startCalls === 1);
  check('mist audio: the whole 4 → 5 → 6 → 5 path never changes depth',
    h.depthCalls.length === 0, h.depthCalls.join(','));
  const beforeStop = {
    audio: h.audioCalls.length,
    stop: h.stopCalls.length,
    pause: h.pauseCalls.length,
    depth: h.depthCalls.length
  };
  h.mistState.lastOptions.onStop();
  check('mist audio: the end of the gesture releases the stage without touching sound',
    state.storyActive === false &&
    h.audioCalls.length === beforeStop.audio &&
    h.stopCalls.length === beforeStop.stop &&
    h.pauseCalls.length === beforeStop.pause &&
    h.depthCalls.length === beforeStop.depth);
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
  h.mistState.lastOptions.onCleared();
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
  check('route app: the finale fades the score for 0.7 s',
    h.stopCalls[h.stopCalls.length - 1] === 0.7,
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

/* ------------------------------------------------ wet glass drops (runtime) */

async function auditProductionDrops() {
  /* 1. Six large collectible drops, small background drops, merge and growth. */
  const h = createAppHarness();
  await h.enter();
  const state = h.state();
  h.app().showFrame(12);
  await h.wait(20);
  const drops = state.drops;
  const canvas = h.element('rainGlass');
  check('drops: scene 13 starts six large drops',
    Boolean(drops) && drops.targets.length === 6 && drops.remaining === 6,
    drops ? String(drops.targets.length) : 'none');
  check('drops: the glass carries 132 small specks in different sizes',
    Boolean(drops) && drops.small.length === 132 &&
    new Set(drops.small.map((drop) => Math.round(drop.r * 10))).size >= 8,
    drops ? String(drops.small.length) : 'none');
  check('drops: nine trickles run down the glass',
    Boolean(drops) && drops.trickles.length === 9,
    drops ? String(drops.trickles.length) : 'none');
  check('drops: the small drops stay outside the counter',
    drops.targets.length === 6 && drops.remaining === 6);
  check('drops: the glass keeps animating its trickles without a touch',
    drops.frame !== 0);
  const spriteDraws = h.created
    .filter((created) => created !== canvas && created.drawCalls.length >= 132)
    .map((created) => created.drawCalls.length);
  const paneCanvas = h.created.find(
    (created) => created !== canvas && created.drawCalls.length >= 132);
  check('drops: all 132 specks really pass through the sprite layer',
    spriteDraws.some((count) => count >= 132),
    spriteDraws.join(',') || 'none');
  check('drops: the glass pane is painted onto the canvas',
    canvas.drawCalls.length > 0,
    String(canvas.drawCalls.length));
  const firstTrickleY = drops.trickles[0].y;
  await h.wait(140);
  check('drops: the nine trickles keep moving down the glass',
    drops.trickles[0].y !== firstTrickleY &&
    drops.small.length === 132,
    firstTrickleY.toFixed(3) + ' → ' + drops.trickles[0].y.toFixed(3));

  const first = drops.targets[0];
  const second = drops.targets[1];
  const firstRadius = first.r;
  const midX = (first.x + second.x) / 2;
  const midY = (first.y + second.y) / 2;
  const quiet = {
    audio: h.audioCalls.length,
    audioPause: h.pauseCalls.length,
    hold: h.audioHoldCalls.length,
    playerPause: h.playerPauseCalls.length,
    playerRate: h.playerRateCalls.length,
    load: h.playerLoadCalls.length,
    show: h.showCalls.length,
    warm: h.warmCalls.length
  };
  canvas.fire('pointerdown', { clientX: first.x, clientY: first.y, pointerId: 11 });
  check('drops: touching a large drop picks it up',
    drops.dragging === true && drops.held === first && drops.remaining === 5,
    String(drops.remaining));
  check('drops: the 132 small drops stay on the glass during collection',
    drops.small.length === 132 && Boolean(paneCanvas) &&
    canvas.drawCalls.some((args) => args[0] === paneCanvas));
  canvas.fire('pointermove', { clientX: midX, clientY: midY, pointerId: 11 });
  check('drops: the moving drop leaves a wet trail',
    drops.trail.length >= 2 && drops.frame !== 0,
    String(drops.trail.length) + ' / ' + String(drops.frame));
  h.element('stage').fire('touchstart', { touches: [{ clientX: 210, clientY: 520 }] });
  h.element('stage').fire('touchend', {
    touches: [], changedTouches: [{ clientX: 210, clientY: 520 }]
  });
  check('drops: a stage touch during the gesture is swallowed',
    state.index === 12 && h.playerRateCalls.length === quiet.playerRate &&
    h.audioHoldCalls.length === quiet.hold);
  canvas.fire('pointermove', { clientX: second.x, clientY: second.y, pointerId: 11 });
  check('drops: the edge contact merges the second drop',
    second.collected === true && drops.remaining === 4,
    String(drops.remaining));
  check('drops: the merging water is animated between the two shapes',
    drops.merges.length >= 1);
  check('drops: the drop under the finger grows after the merge',
    first.r > firstRadius * 1.2,
    firstRadius.toFixed(1) + ' → ' + first.r.toFixed(1));
  check('drops: the merge does not advance the scene', state.index === 12);
  check('drops: the gesture never pauses, loads or restarts the video',
    h.playerPauseCalls.length === quiet.playerPause &&
    h.playerRateCalls.length === quiet.playerRate &&
    h.playerLoadCalls.length === quiet.load &&
    h.showCalls.length === quiet.show &&
    h.warmCalls.length === quiet.warm);
  check('drops: the gesture never pauses or restarts the music',
    h.audioCalls.length === quiet.audio &&
    h.audioHoldCalls.length === quiet.hold &&
    h.pauseCalls.length === quiet.audioPause);

  const trailAtRelease = drops.trail.length;
  canvas.fire('pointerup', { pointerId: 11 });
  check('drops: releasing the finger ends the gesture and keeps the trail fading',
    drops.dragging === false && drops.held === null && trailAtRelease >= 2,
    String(trailAtRelease));
  await h.wait(1000);
  check('drops: the trail disappears when its lifetime ends',
    drops.trail.length === 0 && drops.frame !== 0,
    String(drops.trail.length) + ' / ' + String(drops.frame));
  check('drops: the merge flow disappears after its short life',
    drops.merges.length === 0);
  check('drops: the drops still hold navigation after a partial gather',
    state.index === 12 && h.app().dropsBlocking() === true);
  h.cleanup();

  /* 1b. A visible drop is touched through its CSS position on the canvas at
   * device pixel ratios 2 and 3, with the canvas moved away from the origin. */
  for (const ratio of [2, 3]) {
    const scaled = createAppHarness({ devicePixelRatio: ratio });
    await scaled.enter();
    const scaledCanvas = scaled.element('rainGlass');
    scaledCanvas.getBoundingClientRect = () => ({
      width: 390, height: 844, left: 17, top: 53, right: 407, bottom: 897
    });
    scaled.app().showFrame(12);
    await scaled.wait(20);
    const scaledDrops = scaled.state().drops;
    const scaledTarget = scaledDrops.targets[2];
    const scaledNext = scaledDrops.targets[3];
    const scaledRect = scaledCanvas.getBoundingClientRect();
    const toClient = (drop) => ({
      clientX: scaledRect.left + drop.x * scaledRect.width / scaledDrops.width,
      clientY: scaledRect.top + drop.y * scaledRect.height / scaledDrops.height
    });
    const targetPoint = toClient(scaledTarget);
    scaledCanvas.fire('pointerdown', Object.assign({ pointerId: 201 + ratio }, targetPoint));
    check('drops: DPR ' + ratio + ' touch reaches the visible drop',
      scaledDrops.dragging === true && scaledDrops.held === scaledTarget &&
      scaledDrops.remaining === 5,
      String(scaledDrops.remaining) + ' / ' + scaledCanvas.width + 'x' + scaledCanvas.height);
    check('drops: DPR ' + ratio + ' keeps the pointer captured for the gesture',
      scaledCanvas.hasPointerCapture(201 + ratio) &&
      scaledCanvas.captureCalls.indexOf(201 + ratio) !== -1);
    const nextPoint = toClient(scaledNext);
    scaledCanvas.fire('pointermove', Object.assign({ pointerId: 201 + ratio }, nextPoint));
    check('drops: DPR ' + ratio + ' movement along the visible glass merges the neighbour',
      scaledNext.collected === true && scaledDrops.remaining === 4 &&
      scaledCanvas.hasPointerCapture(201 + ratio),
      String(scaledDrops.remaining));
    const outsidePoint = {
      clientX: scaledRect.right + 90,
      clientY: scaledRect.top + scaledTarget.y
    };
    scaledCanvas.fire('pointermove', Object.assign({ pointerId: 201 + ratio }, outsidePoint));
    check('drops: DPR ' + ratio + ' capture carries the drop past the canvas edge',
      scaledDrops.held === scaledTarget && scaledDrops.trail.length >= 2 &&
      scaledDrops.held.x === scaledDrops.width,
      String(scaledDrops.held ? scaledDrops.held.x : 'none') + ' / ' + scaledDrops.width);
    scaledCanvas.fire('pointerup', { pointerId: 201 + ratio });
    check('drops: DPR ' + ratio + ' release frees the pointer capture',
      scaledCanvas.releaseCalls.indexOf(201 + ratio) !== -1 &&
      scaledDrops.dragging === false);
    scaled.cleanup();
  }

  /* 1c. Fullscreen changes the canvas rectangle; the visible coordinates and
   * the six drops must follow it without losing the active gesture. */
  const fullscreen = createAppHarness({ fullscreen: true });
  await fullscreen.enter();
  fullscreen.app().showFrame(12);
  await fullscreen.wait(20);
  const fullscreenCanvas = fullscreen.element('rainGlass');
  const fullscreenDrops = fullscreen.state().drops;
  fullscreenCanvas.getBoundingClientRect = () => ({
    width: 844, height: 390, left: 0, top: 0, right: 844, bottom: 390
  });
  fullscreen.dispatchWindow('resize');
  await fullscreen.wait(180);
  const fullscreenTarget = fullscreenDrops.targets[4];
  fullscreenCanvas.fire('pointerdown', {
    clientX: fullscreenTarget.x, clientY: fullscreenTarget.y, pointerId: 211
  });
  check('drops: fullscreen keeps the six drops in their relative places',
    fullscreenDrops.width === 844 && fullscreenDrops.height === 390 &&
    Math.abs(fullscreenDrops.targets[4].x / fullscreenDrops.width - 0.26) < 0.03 &&
    Math.abs(fullscreenDrops.targets[4].y / fullscreenDrops.height - 0.68) < 0.03,
    fullscreenDrops.width + 'x' + fullscreenDrops.height);
  check('drops: fullscreen touch still reaches the visible drop',
    fullscreenDrops.held === fullscreenTarget && fullscreenDrops.remaining === 5,
    String(fullscreenDrops.remaining));
  fullscreenCanvas.fire('pointerup', { pointerId: 211 });
  fullscreen.cleanup();

  /* 2. A fast horizontal pass checks the whole segment, not only the samples. */
  const horizontal = createAppHarness();
  await horizontal.enter();
  horizontal.app().showFrame(12);
  await horizontal.wait(20);
  const horizontalDrops = horizontal.state().drops;
  const horizontalCanvas = horizontal.element('rainGlass');
  const horizontalStart = horizontalDrops.targets[0];
  const horizontalStartRadius = horizontalStart.r;
  horizontalCanvas.fire('pointerdown', {
    clientX: horizontalStart.x, clientY: horizontalStart.y, pointerId: 21
  });
  horizontalCanvas.fire('pointermove', {
    clientX: 380, clientY: horizontalStart.y, pointerId: 21
  });
  check('drops: one fast horizontal move merges the drops it passes',
    horizontalDrops.targets[1].collected === true &&
    horizontalDrops.remaining <= 4 && horizontalDrops.merged >= 1,
    String(horizontalDrops.remaining) + ' / ' + String(horizontalDrops.merged));
  check('drops: the horizontal pass grows the leading drop',
    horizontalDrops.held !== null &&
    horizontalDrops.held.r > horizontalStartRadius,
    (horizontalDrops.held ? horizontalDrops.held.r.toFixed(1) : 'none') + ' / ' +
      horizontalStartRadius.toFixed(1));
  horizontalCanvas.fire('pointerup', { pointerId: 21 });
  horizontal.cleanup();

  /* 3. The same segment check holds for a fast diagonal pass. */
  const diagonal = createAppHarness();
  await diagonal.enter();
  diagonal.app().showFrame(12);
  await diagonal.wait(20);
  const diagonalDrops = diagonal.state().drops;
  const diagonalCanvas = diagonal.element('rainGlass');
  const diagonalStart = diagonalDrops.targets[0];
  const diagonalEnd = diagonalDrops.targets[4];
  diagonalCanvas.fire('pointerdown', {
    clientX: diagonalStart.x, clientY: diagonalStart.y, pointerId: 31
  });
  diagonalCanvas.fire('pointermove', {
    clientX: diagonalEnd.x, clientY: diagonalEnd.y, pointerId: 31
  });
  check('drops: one fast diagonal move merges the drop on its path',
    diagonalDrops.targets[2].collected === true && diagonalDrops.remaining <= 4,
    String(diagonalDrops.remaining));
  check('drops: the diagonal pass is checked along the whole segment',
    diagonalDrops.merged >= 1 && diagonalDrops.trail.length >= 1,
    String(diagonalDrops.merged) + ' / ' + String(diagonalDrops.trail.length));
  diagonalCanvas.fire('pointerup', { pointerId: 31 });
  diagonal.cleanup();

  /* 4. Both directions stay blocked while the six drops remain. */
  const blocked = createAppHarness();
  await blocked.enter();
  blocked.app().showFrame(12);
  await blocked.wait(20);
  blocked.app().nextFrame();
  blocked.app().previousFrame();
  fireSwipe(blocked, 640, 500);
  fireSwipe(blocked, 470, 600);
  check('drops: both swipes are blocked while the six drops remain',
    blocked.state().index === 12, String(blocked.state().index));
  blocked.cleanup();

  /* 5. The last drop does not page; a separate swipe after release does. */
  const last = createAppHarness();
  await last.enter();
  last.app().showFrame(12);
  await last.wait(20);
  const lastDrops = last.state().drops;
  const lastCanvas = last.element('rainGlass');
  lastDrops.targets.slice().forEach((drop) => {
    lastCanvas.fire('pointerdown', { clientX: drop.x, clientY: drop.y, pointerId: 41 });
  });
  lastCanvas.fire('pointerup', { pointerId: 41 });
  check('drops: the sixth drop clears the counter once',
    last.state().drops.remaining === 0 && last.state().drops.picked === 6,
    last.state().drops ? String(last.state().drops.remaining) : 'none');
  last.element('stage').fire('touchend', {
    touches: [], changedTouches: [{ clientX: 195, clientY: 500 }]
  });
  check('drops: the tail of the last drop gesture does not page',
    last.state().index === 12, String(last.state().index));
  await last.wait(80);
  fireSwipe(last, 600, 470);
  await last.wait(20);
  check('drops: a separate swipe right after release pages forward',
    last.state().index === 13, String(last.state().index));
  check('drops: leaving scene 13 clears the effect and the overlay',
    !last.state().drops && last.element('rainGlass').hidden === true);
  last.cleanup();

  /* 5b. The released glass can also go back to the previous scene. */
  const back = createAppHarness();
  await back.enter();
  back.app().showFrame(12);
  await back.wait(20);
  const backDrops = back.state().drops;
  const backCanvas = back.element('rainGlass');
  backDrops.targets.slice().forEach((drop) => {
    backCanvas.fire('pointerdown', { clientX: drop.x, clientY: drop.y, pointerId: 42 });
  });
  backCanvas.fire('pointerup', { pointerId: 42 });
  await back.wait(80);
  back.app().previousFrame();
  await back.wait(20);
  check('drops: after release the previous scene is reachable as well',
    back.state().index === 11, String(back.state().index));
  back.cleanup();

  /* 6. A cancelled gesture releases the finger but keeps the glass blocked. */
  const cancelled = createAppHarness();
  await cancelled.enter();
  cancelled.app().showFrame(12);
  await cancelled.wait(20);
  const cancelledDrops = cancelled.state().drops;
  const cancelledCanvas = cancelled.element('rainGlass');
  const cancelledStart = cancelledDrops.targets[0];
  cancelledCanvas.fire('pointerdown', {
    clientX: cancelledStart.x, clientY: cancelledStart.y, pointerId: 51
  });
  cancelledCanvas.fire('pointermove', {
    clientX: cancelledStart.x + 90, clientY: cancelledStart.y + 20, pointerId: 51
  });
  cancelledCanvas.fire('pointercancel', { pointerId: 51 });
  check('drops: a cancelled gesture drops the carried water',
    cancelledDrops.dragging === false && cancelledDrops.held === null);
  cancelled.app().nextFrame();
  check('drops: a cancelled gesture keeps navigation blocked while drops remain',
    cancelled.state().index === 12);
  await cancelled.wait(1000);
  check('drops: a cancelled gesture leaves no trail behind',
    cancelledDrops.trail.length === 0);
  cancelled.cleanup();

  /* 6b. Losing pointer capture ends the drag without counting twice. */
  const lost = createAppHarness();
  await lost.enter();
  lost.app().showFrame(12);
  await lost.wait(20);
  const lostDrops = lost.state().drops;
  const lostCanvas = lost.element('rainGlass');
  const lostStart = lostDrops.targets[0];
  lostCanvas.fire('pointerdown', {
    clientX: lostStart.x, clientY: lostStart.y, pointerId: 131
  });
  lostCanvas.fire('pointermove', {
    clientX: lostStart.x + 70, clientY: lostStart.y + 10, pointerId: 131
  });
  lostCanvas.fire('lostpointercapture', { pointerId: 131 });
  check('drops: losing pointer capture ends the drag without a second count',
    lostDrops.dragging === false && lostDrops.held === null && lostDrops.remaining === 5,
    String(lostDrops.remaining));
  check('drops: lost capture keeps the route blocked while drops remain',
    lost.app().dropsBlocking() === true && lost.state().index === 12);
  await lost.wait(1000);
  check('drops: lost capture lets the trail fade out',
    lostDrops.trail.length === 0 && lostDrops.frame !== 0);
  lost.cleanup();

  /* 6b2. The window-level pointerup catches a release outside the canvas. */
  const socket = createAppHarness();
  await socket.enter();
  socket.app().showFrame(12);
  await socket.wait(20);
  const socketDrops = socket.state().drops;
  const socketCanvas = socket.element('rainGlass');
  const socketStart = socketDrops.targets[0];
  socketCanvas.fire('pointerdown', {
    clientX: socketStart.x, clientY: socketStart.y, pointerId: 151
  });
  socketCanvas.fire('pointermove', {
    clientX: socketStart.x + 60, clientY: socketStart.y + 20, pointerId: 151
  });
  socket.dispatchWindow('pointerup', { pointerId: 151 });
  check('drops: a pointer released outside the canvas still ends the drag',
    socketDrops.dragging === false && socketDrops.held === null &&
    socketDrops.remaining === 5);
  socket.cleanup();

  /* 6c. Leaving the scene during a drag cancels the animation at once. */
  const leaving = createAppHarness();
  await leaving.enter();
  leaving.app().showFrame(12);
  await leaving.wait(20);
  const leavingDrops = leaving.state().drops;
  const leavingCanvas = leaving.element('rainGlass');
  const leavingStart = leavingDrops.targets[0];
  leavingCanvas.fire('pointerdown', {
    clientX: leavingStart.x, clientY: leavingStart.y, pointerId: 141
  });
  leavingCanvas.fire('pointermove', {
    clientX: leavingStart.x + 80, clientY: leavingStart.y + 20, pointerId: 141
  });
  leaving.app().showFrame(13);
  await leaving.wait(20);
  check('drops: leaving the scene cancels the frame and clears the state',
    !leaving.state().drops && leavingDrops.active === false &&
    leavingDrops.frame === 0 && leaving.element('rainGlass').hidden === true);
  leaving.cleanup();

  /* 7. Rotation resizes and repositions the glass, and ends the gesture. */
  const rotated = createAppHarness();
  await rotated.enter();
  rotated.app().showFrame(12);
  await rotated.wait(20);
  const rotatedDrops = rotated.state().drops;
  const rotatedCanvas = rotated.element('rainGlass');
  const rotatedStart = rotatedDrops.targets[0];
  rotatedCanvas.fire('pointerdown', {
    clientX: rotatedStart.x, clientY: rotatedStart.y, pointerId: 61
  });
  rotatedCanvas.fire('pointermove', {
    clientX: rotatedStart.x + 60, clientY: rotatedStart.y + 30, pointerId: 61
  });
  rotatedCanvas.getBoundingClientRect = () => ({
    width: 844, height: 390, left: 0, top: 0, right: 844, bottom: 390
  });
  rotated.dispatchWindow('orientationchange');
  await rotated.wait(250);
  check('drops: rotation resizes the canvas to the new viewport',
    rotatedDrops.width === 844 && rotatedDrops.height === 390,
    String(rotatedDrops.width) + 'x' + String(rotatedDrops.height));
  check('drops: rotation keeps the six drops in their relative places',
    Math.abs(rotatedDrops.targets[2].x / rotatedDrops.width - 0.38) < 0.02 &&
    Math.abs(rotatedDrops.targets[2].y / rotatedDrops.height - 0.44) < 0.02,
    rotatedDrops.targets[2].x + ',' + rotatedDrops.targets[2].y + ' / ' +
      rotatedDrops.width + 'x' + rotatedDrops.height);
  check('drops: rotation ends the gesture without collecting it twice',
    rotatedDrops.dragging === false && rotatedDrops.held === null &&
    rotatedDrops.remaining === 5 && rotatedDrops.trail.length === 0);
  rotated.app().nextFrame();
  check('drops: rotation does not release the route by itself',
    rotated.state().index === 12);
  rotated.cleanup();

  /* 8. Hiding the tab cancels the gesture but keeps the scene state. */
  const hidden = createAppHarness();
  await hidden.enter();
  hidden.app().showFrame(12);
  await hidden.wait(20);
  const hiddenDrops = hidden.state().drops;
  const hiddenCanvas = hidden.element('rainGlass');
  const hiddenStart = hiddenDrops.targets[0];
  hiddenCanvas.fire('pointerdown', {
    clientX: hiddenStart.x, clientY: hiddenStart.y, pointerId: 71
  });
  hiddenCanvas.fire('pointermove', {
    clientX: hiddenStart.x + 50, clientY: hiddenStart.y + 10, pointerId: 71
  });
  hidden.setHidden(true);
  check('drops: hiding the tab cancels the drag and clears the trail',
    hiddenDrops.dragging === false && hiddenDrops.trail.length === 0);
  hidden.setHidden(false);
  await hidden.wait(30);
  check('drops: returning to the tab keeps the uncollected drops and the block',
    hidden.state().drops === hiddenDrops && hidden.state().index === 12 &&
    hidden.app().dropsBlocking() === true);
  hidden.cleanup();

  /* 8b. A transient window blur ends the drag without wiping the wet trail. */
  const blurred = createAppHarness();
  await blurred.enter();
  blurred.app().showFrame(12);
  await blurred.wait(20);
  const blurredDrops = blurred.state().drops;
  const blurredCanvas = blurred.element('rainGlass');
  const blurredStart = blurredDrops.targets[0];
  blurredCanvas.fire('pointerdown', {
    clientX: blurredStart.x, clientY: blurredStart.y, pointerId: 72
  });
  blurredCanvas.fire('pointermove', {
    clientX: blurredStart.x + 70, clientY: blurredStart.y + 10, pointerId: 72
  });
  blurred.dispatchWindow('blur');
  check('drops: a window blur ends the carried drop',
    blurredDrops.dragging === false && blurredDrops.held === null &&
    blurredDrops.remaining === 5);
  check('drops: a window blur keeps the wet trail fading',
    blurredDrops.trail.length >= 2);
  blurred.dispatchWindow('focus');
  await blurred.wait(30);
  check('drops: returning from a blur keeps the glass state',
    blurred.state().drops === blurredDrops && blurred.state().index === 12);
  blurred.cleanup();

  /* 9. A pointer device binds one family, the touch fallback only one. */
  const pointerMode = createAppHarness();
  await pointerMode.enter();
  pointerMode.app().showFrame(12);
  await pointerMode.wait(20);
  const pointerDrops = pointerMode.state().drops;
  const pointerCanvas = pointerMode.element('rainGlass');
  const pointerTarget = pointerDrops.targets[0];
  pointerCanvas.fire('touchstart', {
    touches: [{ clientX: pointerTarget.x, clientY: pointerTarget.y }],
    changedTouches: [{ clientX: pointerTarget.x, clientY: pointerTarget.y }]
  });
  check('drops: with Pointer Events the touch fallback is not bound',
    pointerDrops.remaining === 6, String(pointerDrops.remaining));
  pointerCanvas.fire('pointerdown', {
    clientX: pointerTarget.x, clientY: pointerTarget.y, pointerId: 81
  });
  check('drops: one pointer gesture counts one drop',
    pointerDrops.remaining === 5, String(pointerDrops.remaining));
  pointerCanvas.fire('pointerup', { pointerId: 81 });
  pointerMode.cleanup();

  const touchMode = createAppHarness({ noPointerEvents: true });
  await touchMode.enter();
  touchMode.app().showFrame(12);
  await touchMode.wait(20);
  const touchDrops = touchMode.state().drops;
  const touchCanvas = touchMode.element('rainGlass');
  const touchTarget = touchDrops.targets[0];
  touchCanvas.fire('pointerdown', {
    clientX: touchTarget.x, clientY: touchTarget.y, pointerId: 91
  });
  check('drops: without Pointer Events the pointer handler is not bound',
    touchDrops.remaining === 6, String(touchDrops.remaining));
  touchCanvas.fire('touchstart', {
    touches: [{ clientX: touchTarget.x, clientY: touchTarget.y, identifier: 3 }],
    changedTouches: [{ clientX: touchTarget.x, clientY: touchTarget.y, identifier: 3 }]
  });
  check('drops: the touch fallback counts the gesture once',
    touchDrops.remaining === 5, String(touchDrops.remaining));
  touchCanvas.fire('touchend', {
    touches: [], changedTouches: [{ clientX: touchTarget.x, clientY: touchTarget.y, identifier: 3 }]
  });
  touchMode.cleanup();

  /* 10. No Canvas 2D means no blocking effect and a usable route. */
  const noCanvas = createAppHarness({ noDropsCanvas: true });
  await noCanvas.enter();
  noCanvas.app().showFrame(12);
  await noCanvas.wait(20);
  check('drops: a refused canvas starts no blocking effect',
    !noCanvas.state().drops && noCanvas.element('rainGlass').hidden === true &&
    noCanvas.app().dropsBlocking() === false,
    String(noCanvas.state().drops) + ' / ' + String(noCanvas.element('rainGlass').hidden));
  noCanvas.app().nextFrame();
  await noCanvas.wait(10);
  check('drops: a refused canvas releases both directions',
    noCanvas.state().index === 13, String(noCanvas.state().index));
  noCanvas.cleanup();

  /* 11. The trail stays bounded even in a long fast gesture. */
  const bounded = createAppHarness();
  await bounded.enter();
  bounded.app().showFrame(12);
  await bounded.wait(20);
  const boundedDrops = bounded.state().drops;
  const boundedCanvas = bounded.element('rainGlass');
  const boundedStart = boundedDrops.targets[0];
  boundedCanvas.fire('pointerdown', {
    clientX: boundedStart.x, clientY: boundedStart.y, pointerId: 101
  });
  for (let step = 0; step < 40; step += 1) {
    boundedCanvas.fire('pointermove', {
      clientX: 20 + step * 8, clientY: 120 + (step % 7) * 24, pointerId: 101
    });
  }
  check('drops: the trail keeps a bounded number of points',
    boundedDrops.trail.length > 0 && boundedDrops.trail.length <= 28,
    String(boundedDrops.trail.length));
  boundedCanvas.fire('pointerup', { pointerId: 101 });
  bounded.cleanup();
}

/* ---------------------------------------------------------------------- run */

(async () => {
  if (ONLINE) await onlineAudit();
  auditQualitySelection();
  auditCanvasAvailability();
  await auditPlaybackResilience();
  await auditStallRecovery();
  await auditStallPause();
  await auditNextFrameReadiness();
  await auditThresholdFog();
  await auditProductionAudio();
  await auditProductionRoute();
  await auditProductionDrops();
  await auditEpisodeContinuity();
  await auditEveryEpisodeBoundary();
  await auditProductionBoundaries();
  await auditStaleAudioLoads();
  await auditAudioFallback();
  await auditMistAudioDecoupling();
  await auditEpisodeRouteAtAppLevel();
  await auditEntrance();
  await auditFirstFrameContinuity();
  await auditPauseError();
  const total = passed + failures.length;
  if (failures.length) {
    console.log('FAILED ' + failures.length + ' of ' + total);
    failures.slice(0, 40).forEach((failure) => console.log('  - ' + failure));
    if (failures.length > 40) console.log('  … and ' + (failures.length - 40) + ' more');
    process.exitCode = 1;
  } else {
    console.log('OK ' + passed + ' checks' + (ONLINE ? ' (including the online media pass)' : ''));
  }
})();
