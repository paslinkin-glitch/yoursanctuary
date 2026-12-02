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
check('app: the final scene fades out over the closing session',
  /SanctuaryAudio\.stop\(4\.5\)/.test(appSource));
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
check('app: the rain overlay receives both existing video elements',
  /source: rainSource/.test(appSource) && /body: rainBody/.test(appSource) &&
  /function rainBody/.test(appSource) && /player\.active\(\)/.test(appSource));
check('app: the rain scene is the second frame', /var RAIN_INDEX = 1;/.test(appSource));
check('app: every transition clears the rain effect',
  /stopRain\(\);\s*\n\s*if \(window\.SanctuaryMist && index !== state\.mistIndex/.test(appSource));
check('app: rain is started only on its own scene',
  /if \(index === RAIN_INDEX\) startRain\(\);/.test(appSource) &&
  /state\.index !== RAIN_INDEX/.test(appSource));
check('app: a tap never asks for the following frame before the collection',
  /SanctuaryRain\.tap\(x, y\);/.test(appSource) &&
  !/SanctuaryRain\.tap\(x, y, rainSource\(\)\)/.test(appSource) &&
  /source: rainSource/.test(appSource) &&
  /SanctuaryPlayer\.nextReady\(following\)/.test(appSource));
check('app: the rain holds both directions until the drop is collected',
  /function rainBlocksFrames/.test(appSource) &&
  /state\.rainLocked && !state\.rainCollected/.test(appSource) &&
  (appSource.match(/if \(rainBlocksFrames\(\)\) return;/g) || []).length === 2);
check('app: collecting the drop unlocks both directions',
  /onCollected: function/.test(appSource) &&
  /state\.rainCollected = true;/.test(appSource) &&
  /state\.rainLocked = false;/.test(appSource));
check('app: a touch begun on the drop drives the water instead of the ribbon',
  /rainDrag: rainDrag/.test(appSource) &&
  /function rainDragStart/.test(appSource) && /function rainDragMove/.test(appSource) &&
  /function rainDragEnd/.test(appSource) &&
  /if \(start\.rainDrag\) \{/.test(appSource));
check('app: an unavailable effect or a failed frame releases the rain lock',
  /function releaseRainLock/.test(appSource) &&
  /state\.rainLocked = typeof window\.SanctuaryRain\.beginDrag === 'function';/.test(appSource) &&
  /if \(started === false\) return false;/.test(appSource) &&
  /if \(state\.index === RAIN_INDEX\) releaseRainLock\(\);/.test(appSource));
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
check('rain: the drop scene starts about 700 ms after readiness', /var AUTO_DELAY_MS = 700;/.test(rainSource));
check('rain: the drop is a thin asymmetric neck over a heavy round bulb',
  /function dropPath/.test(rainSource) && /q < 0\.46/.test(rainSource) &&
  /0\.13 \+ 0\.11/.test(rainSource) && /0\.24 \+ 0\.8 \* Math\.sin/.test(rainSource) &&
  /quadraticCurveTo/.test(rainSource) && /Math\.sin\(q \* Math\.PI\) \* r \* 0\.1/.test(rainSource));
check('rain: the drop stretches down while it moves',
  /drop\.stretch = clamp\(1 \+ pull \/ \(r \* 10\)/.test(rainSource) &&
  /drop\.stretch \+= \(target - drop\.stretch\)/.test(rainSource));
check('rain: several transparent beads of different sizes surround the drop',
  /function buildBeads/.test(rainSource) && /var BEAD_MIN = 0\.15;/.test(rainSource) &&
  /var BEAD_MAX = 0\.44;/.test(rainSource) && /var BEAD_PATH_COUNT = 4;/.test(rainSource) &&
  /var BEAD_SIDE_COUNT = 3;/.test(rainSource) && /bead\.size/.test(rainSource) &&
  /BEAD_MIN \+ random\(\) \* \(BEAD_MAX - BEAD_MIN\)/.test(rainSource));
check('rain: the nearest beads lie on the short path under the drop',
  /var PATH_RADII = 6\.2;/.test(rainSource) && /var dist = r \* \(1\.75 \+ i \* 1\.5/.test(rainSource) &&
  /drop\.y \+ dist/.test(rainSource) && /beads\[i\]\.path/.test(rainSource) &&
  /pathEnd: y \+ radius \* PATH_RADII/.test(rainSource));
check('rain: some beads hold still and some crawl slowly down',
  /var BEAD_CRAWL_MIN = 0\.6;/.test(rainSource) && /var BEAD_CRAWL_MAX = 2\.2;/.test(rainSource) &&
  /var drift = i % 2 === 0 \? 0 :/.test(rainSource) && /still: drift <= 0/.test(rainSource) &&
  /bead\.y = bead\.baseY \+ bead\.travel;/.test(rainSource));
check('rain: the beads refract the current scene in their own lens',
  /function drawBeads/.test(rainSource) && /var video = bodyVideo\(\);/.test(rainSource) &&
  /drawRefractedBody\(video, bead, 6\)/.test(rainSource));
check('rain: the beads are asymmetric with a weak bottom edge and a short glint',
  /function beadPoint/.test(rainSource) && /function beadEdge/.test(rainSource) &&
  /rgba\(8,12,14,0\.28\)/.test(rainSource) && /function beadGlint/.test(rainSource) &&
  /bead\.glint \* 0\.4/.test(rainSource));
check('rain: the wet trace uses only the current frame and stays short',
  /var TRAIL_SECONDS = 2\.4;/.test(rainSource) && /var TRAIL_SPAN = 9\.2;/.test(rainSource) &&
  /function pruneTrail/.test(rainSource) &&
  /drop\.r \* drop\.r \* TRAIL_SPAN \* TRAIL_SPAN/.test(rainSource) &&
  /var video = bodyVideo\(\);/.test((rainSource.match(/function drawTrail[\s\S]*?\n  \}/) || [''])[0]) &&
  !/trailVideo\(\)/.test((rainSource.match(/function drawTrail[\s\S]*?\n  \}/) || [''])[0]));
check('rain: the wet trace thins and disappears with age',
  /var thin = clamp\(1 - age \/ TRAIL_SECONDS, 0, 1\);/.test(rainSource) &&
  /function trailHalf\(index, now\)/.test(rainSource) &&
  /now - \(point\.born \|\| 0\) > TRAIL_SECONDS \* 1000/.test(rainSource));
check('rain: the body is refracted in strips, stronger under the bulb',
  /function drawRefractedBody/.test(rainSource) &&
  /Math\.pow\(p, 1\.7\)/.test(rainSource) &&
  /drawCover\(video, left, top \+ h \* q0/.test(rainSource));
check('rain: the current body and the following frame stay separate providers',
  /function bodyVideo/.test(rainSource) && /function trailVideo/.test(rainSource) &&
  /opt\.body/.test(rainSource) && /opt\.source/.test(rainSource));
check('rain: the next frame is requested only by the clearing',
  (rainSource.match(/= trailVideo\(\)/g) || []).length === 1 &&
  /function requestGapFrame[\s\S]*?= trailVideo\(\)/.test(rainSource) &&
  /function drawGap[\s\S]*?gap\.video/.test(rainSource));
check('rain: the clearing waits for the following frame and retries',
  /var GAP_RETRIES = 60;/.test(rainSource) && /function requestGapFrame/.test(rainSource) &&
  /gap\.tries \+= 1;/.test(rainSource) && /gap\.timer/.test(rainSource));
check('rain: cropGap keeps the object-fit cover geometry',
  /function cropGap\(video, dx, dy, dw, dh\)/.test(rainSource) &&
  /Math\.max\(width \/ vw, height \/ vh\)/.test(rainSource) &&
  /offsetX = \(width - vw \* scale\) \/ 2/.test(rainSource));
check('rain: the persistent clearing is about a third of the screen',
  /width \/ 3/.test(rainSource) && /function openGap/.test(rainSource));
check('rain: one continuous drag gathers the nearest beads and collects',
  /function beginDrag\(x, y\)/.test(rainSource) && /function moveDrag\(x, y\)/.test(rainSource) &&
  /function endDrag\(\)/.test(rainSource) && /function collectDrop/.test(rainSource) &&
  /opt\.onCollected/.test(rainSource) && /var MERGE_STEP = 12;/.test(rainSource) &&
  /var NEAR_MERGES = 4;/.test(rainSource) && /function gatherBeads/.test(rainSource) &&
  /function mergeBead/.test(rainSource) && /drag\.travel >= MERGE_STEP/.test(rainSource));
check('rain: every gathered bead grows the drop a little',
  /drop\.scale = clamp\(drop\.scale \+ GROW_STEP/.test(rainSource) &&
  /drop\.r = baseRadius\(\) \* drop\.scale;/.test(rainSource));
check('rain: the collection opens the clearing at the drop',
  /auto\.collected = true;/.test(rainSource) &&
  /openGap\(\{ x: drop\.x, y: drop\.y \}\)/.test(rainSource) &&
  /function isCollected/.test(rainSource));
check('rain: a tap after the collection moves the clearing to the touch',
  /if \(auto\.collected\) openGap\(point\);/.test(rainSource) &&
  /function requestGapFrame/.test(rainSource));
check('rain: the dark rim and the light glint are local gradients',
  /function dropRim/.test(rainSource) && /rgba\(6,10,12,0\.42\)/.test(rainSource) &&
  /function dropHighlights/.test(rainSource) && /rgba\(250,253,255,0\.34\)/.test(rainSource) &&
  /createLinearGradient/.test(rainSource));
check('rain: the old white ovals and halos are gone',
  !/buildSprite/.test(rainSource) && !/sprite/.test(rainSource) &&
  !/createRadialGradient/.test(rainSource) && !/ellipse\(/.test(rainSource) &&
  !/getImageData/.test(rainSource));
check('rain: no solid outline, dash, glow or blinking highlight',
  !/setLineDash/.test(rainSource) && !/lineDashOffset/.test(rainSource) &&
  !/shadowBlur/.test(rainSource) && !/globalAlpha\s*=/.test(rainSource) &&
  /function dropHighlights/.test(rainSource));
check('rain: drawing stays local Canvas 2D and makes no requests',
  !/fetch\(/.test(rainSource) && !/XMLHttpRequest/.test(rainSource) && !/filter:/.test(rainSource));
check('rain: stop clears the gap wait, the beads, the drag and the trace',
  /function closeGap/.test(rainSource) && /window\.clearTimeout\(gapTimer\)/.test(rainSource) &&
  /closeGap\(\);/.test(rainSource) && /beads = \[\];/.test(rainSource) &&
  /trail = \[\];/.test(rainSource) && /drag = null;/.test(rainSource));
check('rain: reduced motion keeps the drop still', /reduceMotion/.test(rainSource) &&
  /auto\.still = reduceMotion/.test(rainSource));
check('index: rain canvas exists', indexHtml.indexOf('id="rainCanvas"') !== -1 &&
  indexHtml.indexOf('class="rain-canvas"') !== -1);
check('index: rain.js is loaded before the app', indexHtml.indexOf('rain.js') !== -1 &&
  indexHtml.indexOf('rain.js') < indexHtml.indexOf('app.js'));
const rainStyle = (styleSource.match(/\.rain-canvas \{([\s\S]*?)\}/) || [])[1] || '';
check('css: rain canvas is an inert overlay',
  /position: absolute;/.test(rainStyle) && /pointer-events: none;/.test(rainStyle) && /z-index: 3;/.test(rainStyle),
  rainStyle.slice(0, 60));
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

/* styles */
check('css: balanced braces', (styleSource.match(/{/g) || []).length === (styleSource.match(/}/g) || []).length);
const cssUrls = Array.from(styleSource.matchAll(/url\((?:"|')?([^"')]+)(?:"|')?\)/g), (match) => match[1])
  .filter((ref) => !/^(?:https?:|data:)/.test(ref));
cssUrls.forEach((ref) => {
  const file = ref.replace(/^\.\//, '').replace(/\?.*$/, '');
  check('css asset exists: ' + file, exists(file));
});
const fontCount = (styleSource.match(/@font-face/g) || []).length;
check('css: 28 font subsets', fontCount === 28, String(fontCount));
const remoteFontLink = (indexHtml.match(/<link[^>]+href="(https:\/\/[^"]*googleapis\.com\/css2\?[^"]*Cormorant[^"]*)"/) || [])[1] || '';
check('html: loads Cormorant Garamond 400/500 italic', /Cormorant\+Garamond:ital,wght@0,400;1,400;1,500/.test(remoteFontLink), remoteFontLink);
check('html: preconnects to the font hosts',
  /rel="preconnect" href="https:\/\/(?:fonts\.)?googleapis\.com"/.test(indexHtml) &&
  /rel="preconnect" href="https:\/\/(?:fonts\.)?gstatic\.com" crossorigin/.test(indexHtml));
const captionBlock = (styleSource.match(/\.caption,\s*#caption \{([\s\S]*?)\}/) || [])[1] || '';
check('css: caption uses Cormorant Garamond 400 italic',
  /font-family: 'Cormorant Garamond', Georgia, serif;/.test(captionBlock) &&
  /font-style: italic;/.test(captionBlock) &&
  /font-weight: 400;/.test(captionBlock), captionBlock.slice(0, 80));
check('css: dynamic viewport floor on the stage', /\.stage \{[\s\S]*?min-height: 100svh/.test(styleSource));
check('css: bottom inset is additive', /padding-bottom: calc\(env\(safe-area-inset-bottom, 0px\) \+/.test(styleSource));

/* ------------------------------------------------------------ entrance */
const entryBlock = (styleSource.match(/\n\.entry \{([\s\S]*?)\n\}/) || [])[1] || '';
const enterBlock = (styleSource.match(/\n\.entry-enter \{([\s\S]*?)\n\}/) || [])[1] || '';
check('entry: the entrance fades over 250 ms', /transition: opacity 250ms/.test(entryBlock));
check('entry: the entrance keeps a 24 px inset around all four safe areas',
  /calc\(env\(safe-area-inset-top, 0px\) \+ 24px\)/.test(entryBlock) &&
  /calc\(env\(safe-area-inset-bottom, 0px\) \+ 24px\)/.test(entryBlock) &&
  /max\(24px, env\(safe-area-inset-left, 0px\)\)/.test(entryBlock) &&
  /max\(24px, env\(safe-area-inset-right, 0px\)\)/.test(entryBlock));
check('entry: the first frame owns the screen instead of a photograph',
  /background: transparent;/.test(entryBlock) && /body\.is-first-frame \.entry-bg/.test(styleSource));
check('entry: the enter control is at least 48 px tall', /min-height: 48px;/.test(enterBlock));
check('entry: the enter control is a real button in the entrance',
  /<button class="entry-enter" id="enterBtn"/.test(indexHtml));
check('entry: the keyboard enters with Enter and Space',
  /on\(el\.enterBtn, 'keydown'/.test(appSource) && /'Enter'/.test(appSource) && /'Spacebar'/.test(appSource));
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
  const muteCalls = [];
  const thresholdCalls = [];
  const stopCalls = [];
  const pauseCalls = [];
  const resumeCalls = [];
  const mistState = { startCalls: 0, active: false, lastOptions: null };
  const rainState = {
    startCalls: 0, stopCalls: 0, tapCalls: 0, revealCalls: 0, active: false,
    lastOptions: null, lastTap: null, nextReadyCalls: [],
    dragCalls: 0, moveCalls: 0, endCalls: 0, dragActive: false, collected: false,
    lastDrag: null
  };
  const spareVideo = { id: 'playerNext', readyState: 2, videoWidth: 1080, videoHeight: 1920 };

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
    addEventListener() {},
    removeEventListener() {},
    exitFullscreen() {
      return Promise.resolve();
    }
  };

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
    setRate() {},
    pause() {},
    resume() {
      resumeCalls.push(Date.now());
    },
    freezeForFinale() {
      return true;
    },
    active() {
      return { id: 'playerCurrent', readyState: 3, videoWidth: 1080, videoHeight: 1920 };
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
    setHold() {},
    setDepth() {},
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
    dissolve() {},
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
      rainState.collected = false;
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
      rainState.dragActive = false;
    },
    isActive() {
      return rainState.active;
    },
    isCollected() {
      return rainState.collected;
    },
    reveal() {
      rainState.revealCalls += 1;
      return !opts.rainBroken;
    },
    tap(x, y, source) {
      rainState.tapCalls += 1;
      rainState.lastTap = { x: x, y: y, source: source || null };
      return true;
    },
    beginDrag(x, y) {
      rainState.dragCalls += 1;
      rainState.lastDrag = { x: x, y: y };
      rainState.dragActive = opts.rainDrag === true;
      return rainState.dragActive;
    },
    moveDrag(x, y) {
      rainState.moveCalls += 1;
      rainState.lastDrag = { x: x, y: y };
      if (!rainState.dragActive) return false;
      if (!rainState.collected && opts.rainCollects !== false) {
        rainState.collected = true;
        const config = rainState.lastOptions;
        if (config && typeof config.onCollected === 'function') config.onCollected();
      }
      return true;
    },
    endDrag() {
      rainState.endCalls += 1;
      rainState.dragActive = false;
      return true;
    }
  };
  if (opts.rainNoDrag) delete rain.beginDrag;

  const sandbox = {
    console, Date, Math, JSON, Promise, Map, Set, Array, Object, String, Number, Boolean,
    RegExp, Error, URL, URLSearchParams, performance: { now: () => Date.now() },
    document, navigator, location, history: { replaceState() {} }, localStorage,
    setTimeout: later, clearTimeout: cancel, setInterval: later, clearInterval: cancel,
    requestAnimationFrame: (fn) => later(fn, 16), cancelAnimationFrame: cancel,
    scrollTo() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    open() {},
    SanctuaryAudio: audio,
    SanctuaryPlayer: player,
    SanctuaryMist: mist,
    SanctuaryRain: rain,
    VIDEOS_UNIFIED: UNIFIED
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
    'window.__app = { state: state, showFrame: showFrame, maybeStartMist: maybeStartMist, ' +
    'handleFrameError: handleFrameError, handleFrameReady: handleFrameReady, ' +
    'setPaused: setPaused, resumeRuntime: resumeRuntime, endSession: endSession, ' +
    'toggleMute: toggleMute, nextFrame: nextFrame, previousFrame: previousFrame, ' +
    'enter: enter, startSession: startSession, prepareEntrance: prepareEntrance, ' +
    'previewFirstFrame: previewFirstFrame, startRain: startRain, stopRain: stopRain, ' +
    'rainTap: rainTap, rainSource: rainSource, rainBody: rainBody, revealRain: revealRain, syncRain: syncRain, ' +
    'rainDragStart: rainDragStart, rainDragMove: rainDragMove, rainDragEnd: rainDragEnd, ' +
    'releaseRainLock: releaseRainLock, rainBlocksFrames: rainBlocksFrames, ' +
    'suspendRuntime: suspendRuntime };\n})();'
  );
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'app.js' });
  if (opts.realRain) {
    vm.runInContext(read('rain.js'), sandbox, { filename: 'rain.js' });
    if (sandbox.SanctuaryRain && typeof sandbox.SanctuaryRain.init === 'function') {
      sandbox.SanctuaryRain.init({});
    }
  }

  return {
    sandbox,
    element,
    document,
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
    mistState,
    rainState,
    state: () => sandbox.__app.state,
    app: () => sandbox.__app,
    lastShow: () => showCalls[showCalls.length - 1],
    wait(ms) {
      return new Promise((resolve) => later(resolve, ms));
    },
    async enter() {
      element('enterBtn').fire('click');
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
      arc() {},
      bezierCurveTo() {},
      quadraticCurveTo() {},
      closePath() {},
      clip() {},
      setLineDash() {},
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
      },
      createLinearGradient() {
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
    resetDraws() {
      draws.length = 0;
    },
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
  check('threshold: the session keeps the 60-scene order and the 30th scene',
    Boolean(state.session) && state.session.clips.length === 60 && state.mistIndex === 29,
    state.session ? String(state.session.clips.length) + ' / ' + String(state.mistIndex) : 'none');
  h.app().showFrame(29);
  await h.wait(20);
  check('threshold: scene 30 does not open the fog before its video is ready',
    h.mistState.startCalls === 0 && state.mistPending === true && state.storyActive === false);
  h.player.onStart(state.session.clips[29]);
  await h.wait(10);
  check('threshold: the audio start alone does not open the fog', h.mistState.startCalls === 0);
  h.player.onReady(state.session.clips[29]);
  await h.wait(20);
  check('threshold: the fog opens once the scene 30 video is ready',
    h.mistState.startCalls === 1 && state.mistPending === false && state.storyActive === true &&
    h.element('stage').classList.contains('is-story-active'));
  h.player.onReady(state.session.clips[29]);
  await h.wait(10);
  check('threshold: repeated readiness does not restart the fog',
    h.mistState.startCalls === 1 && state.storyActive === true);
  h.cleanup();

  /* Returning to the tab while scene 30 is still loading must not open the fog:
   * readiness is stored only for the scene that is on screen. */
  const resumed = createAppHarness();
  await resumed.enter();
  const resumedState = resumed.state();
  resumed.app().showFrame(29);
  await resumed.wait(20);
  check('threshold: a fresh scene starts without readiness',
    resumedState.frameReady === false && resumedState.mistPending === true);
  resumed.player.onReady(resumedState.session.clips[28]);
  resumed.app().resumeRuntime();
  await resumed.wait(20);
  check('threshold: a tab return does not open the fog before scene 30 is ready',
    resumed.mistState.startCalls === 0 && resumedState.frameReady === false &&
    resumedState.storyActive === false && resumedState.mistPending === true);
  resumed.player.onReady(resumedState.session.clips[29]);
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
  failed.app().showFrame(29);
  await failed.wait(20);
  failed.player.onError(failedState.session.clips[29]);
  await failed.wait(20);
  check('threshold: an unavailable scene 30 lets the session continue',
    failedState.index === 30 && failedState.mistPending === false &&
    failedState.storyActive === false && failed.mistState.startCalls === 0,
    String(failedState.index));
  check('threshold: the next frame is requested after the scene 30 failure',
    failed.lastShow().clip === failedState.session.clips[30]);
  failed.cleanup();

  /* A fog implementation that refuses to start must release the stage. */
  const broken = createAppHarness({ mistBroken: true });
  await broken.enter();
  broken.app().showFrame(29);
  await broken.wait(20);
  broken.player.onReady(broken.state().session.clips[29]);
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
  check('rain: the second frame is the overlay scene and holds the ribbon',
    state.index === 1 && h.rainState.startCalls === 1 &&
    h.rainState.active === true && state.rainActive === true &&
    state.rainLocked === true && state.rainCollected === false,
    String(state.index) + ' / ' + String(h.rainState.startCalls));

  const showsBefore = h.showCalls.length;
  const warmsBefore = h.warmCalls.length;
  fireTap(h, 195, 500);
  await h.wait(10);
  check('rain: a simple tap answers the glass without paging or collecting',
    state.index === 1 && h.rainState.tapCalls === 1 &&
    h.showCalls.length === showsBefore && state.rainLocked === true &&
    state.rainCollected === false,
    String(state.index) + ' / ' + String(h.rainState.tapCalls));
  check('rain: a tap starts no extra video load',
    h.showCalls.length === showsBefore && h.warmCalls.length === warmsBefore,
    String(h.showCalls.length - showsBefore) + ' / ' + String(h.warmCalls.length - warmsBefore));
  check('rain: a tap before the collection fires the local response at once',
    Boolean(h.rainState.lastTap) && h.rainState.lastTap.source === null);
  check('rain: the overlay receives the visible scene-2 video as the drop body',
    typeof h.rainState.lastOptions.body === 'function' &&
    h.rainState.lastOptions.body().id === 'playerCurrent');
  check('rain: a tap before the collection asks for no following frame',
    h.rainState.nextReadyCalls.length === 0,
    String(h.rainState.nextReadyCalls.length));

  fireSwipe(h, 640, 500);
  await h.wait(20);
  check('rain: an upward swipe before the collection does not page',
    state.index === 1, String(state.index));
  fireSwipe(h, 520, 660);
  await h.wait(20);
  check('rain: a downward swipe before the collection does not page',
    state.index === 1, String(state.index));
  h.app().nextFrame();
  h.app().previousFrame();
  check('rain: nextFrame and previousFrame both refuse before the collection',
    state.index === 1, String(state.index));
  check('rain: a swipe begun away from the drop does not collect it',
    h.rainState.dragCalls > 0 && state.rainCollected === false,
    String(h.rainState.dragCalls));
  h.cleanup();

  /* The gesture that carries the drop into the trace must not turn the page. */
  const drag = createAppHarness({ rainDrag: true });
  await drag.enter();
  const dragState = drag.state();
  drag.app().showFrame(1);
  await drag.wait(20);
  const originalShow = drag.player.show.bind(drag.player);
  let rainActiveAtShow = null;
  drag.player.show = function (clip, following, playerOptions) {
    rainActiveAtShow = drag.rainState.active;
    return originalShow(clip, following, playerOptions);
  };
  const dragShows = drag.showCalls.length;
  fireSwipe(drag, 640, 500);
  await drag.wait(20);
  check('rain: a drag begun on the drop collects it without paging',
    dragState.index === 1 && dragState.rainCollected === true &&
    dragState.rainLocked === false && drag.showCalls.length === dragShows &&
    drag.rainState.endCalls === 1,
    String(dragState.index) + ' / ' + String(drag.rainState.endCalls));
  check('rain: the collection gesture leaves the overlay running',
    drag.state().rainActive === true && drag.rainState.active === true);
  fireSwipe(drag, 640, 500);
  await drag.wait(20);
  check('rain: the next separate swipe up leads to scene 3', dragState.index === 2, String(dragState.index));
  check('rain: the effect is cleared before the transition',
    drag.rainState.stopCalls === 1 && drag.rainState.active === false && rainActiveAtShow === false,
    String(drag.rainState.stopCalls) + ' / ' + String(rainActiveAtShow));
  check('rain: the trail scene never starts the overlay',
    drag.rainState.startCalls === 1 && dragState.rainActive === false);
  drag.cleanup();

  const back = createAppHarness({ rainDrag: true });
  await back.enter();
  back.app().showFrame(1);
  await back.wait(20);
  fireSwipe(back, 640, 500);
  await back.wait(20);
  fireSwipe(back, 520, 660);
  await back.wait(20);
  check('rain: after the collection a separate downward swipe returns to scene 1',
    back.state().index === 0 && back.state().rainCollected === false,
    String(back.state().index));
  back.cleanup();

  const ready = createAppHarness({ spareReady: true });
  await ready.enter();
  ready.app().showFrame(1);
  await ready.wait(20);
  fireTap(ready, 180, 460);
  await ready.wait(10);
  check('rain: even with a ready neighbour a tap asks for no following frame',
    Boolean(ready.rainState.lastTap) && ready.rainState.lastTap.source === null &&
    ready.rainState.nextReadyCalls.length === 0,
    String(ready.rainState.nextReadyCalls.length));
  check('rain: the tap keeps the scene-2 frame as the drop body',
    typeof ready.rainState.lastOptions.body === 'function' &&
    ready.rainState.lastOptions.body().id === 'playerCurrent');
  ready.cleanup();

  const broken = createAppHarness({ rainBroken: true });
  await broken.enter();
  broken.app().showFrame(1);
  await broken.wait(20);
  check('rain: a refused start leaves the session usable',
    broken.state().rainActive === false && broken.state().index === 1 &&
    broken.rainState.active === false && broken.state().rainLocked === false);
  fireSwipe(broken, 640, 500);
  await broken.wait(20);
  check('rain: without the effect an upward swipe pages at once',
    broken.state().index === 2, String(broken.state().index));
  broken.cleanup();

  const brokenBack = createAppHarness({ rainBroken: true });
  await brokenBack.enter();
  brokenBack.app().showFrame(1);
  await brokenBack.wait(20);
  fireSwipe(brokenBack, 520, 660);
  await brokenBack.wait(20);
  check('rain: without the effect a downward swipe leaves scene 2',
    brokenBack.state().index === 0, String(brokenBack.state().index));
  brokenBack.cleanup();

  const legacy = createAppHarness({ rainNoDrag: true });
  await legacy.enter();
  legacy.app().showFrame(1);
  await legacy.wait(20);
  check('rain: an effect without the drag handoff never locks the ribbon',
    legacy.state().rainActive === true && legacy.state().rainLocked === false);
  fireSwipe(legacy, 640, 500);
  await legacy.wait(20);
  check('rain: an effect without the drag handoff pages on the next swipe',
    legacy.state().index === 2, String(legacy.state().index));
  legacy.cleanup();

  /* Waiting for the scene video is not a failure; a final failure is. */
  const failed = createAppHarness();
  await failed.enter();
  const failedState = failed.state();
  failed.app().showFrame(1);
  await failed.wait(20);
  await failed.wait(360);
  check('rain: ordinary waiting keeps the collection gate',
    failedState.rainLocked === true && failedState.rainCollected === false);
  failed.player.onError(failedState.session.clips[1]);
  await failed.wait(20);
  check('rain: a finally failed scene-2 frame releases the gate',
    failedState.rainLocked === false && failedState.rainActive === false &&
    failedState.index === 2,
    String(failedState.index));
  failed.cleanup();

  const exit = createAppHarness({ rainDrag: true });
  await exit.enter();
  exit.app().showFrame(1);
  await exit.wait(20);
  exit.app().endSession();
  check('rain: leaving the session stays available while the drop waits',
    exit.state().finaleOpen === true && exit.state().inside === false);
  exit.cleanup();

  const trailFailed = createAppHarness();
  await trailFailed.enter();
  trailFailed.app().showFrame(1);
  await trailFailed.wait(20);
  trailFailed.player.onError(trailFailed.state().session.clips[2]);
  check('rain: a failed following trail frame releases the gate without paging',
    trailFailed.state().rainLocked === false && trailFailed.state().index === 1,
    String(trailFailed.state().index));
  fireSwipe(trailFailed, 640, 500);
  await trailFailed.wait(20);
  check('rain: after a failed trail frame the next swipe pages',
    trailFailed.state().index === 2, String(trailFailed.state().index));
  trailFailed.cleanup();

  const real = createAppHarness({ spareReady: true, realRain: true });
  await real.enter();
  real.app().showFrame(1);
  await real.wait(20);
  const realApi = real.sandbox.SanctuaryRain;
  check('rain integration: the real overlay starts and gates the ribbon',
    real.state().rainLocked === true && realApi.isActive() === true);
  real.player.onReady(real.state().session.clips[1]);
  await real.wait(820);
  const realGlass = realApi.snapshot();
  const realDrop = realGlass.drop;
  check('rain integration: the real glass shows the drop and several beads',
    Boolean(realDrop) && realGlass.beads >= 5 && realGlass.beadPath >= 4,
    JSON.stringify({ drop: realDrop, beads: realGlass.beads, path: realGlass.beadPath }));
  check('rain integration: the beads differ in size and some crawl',
    new Set(realGlass.beadSizes).size >= 3 &&
    realGlass.beadStill > 0 && realGlass.beadDrifting > 0,
    JSON.stringify(realGlass.beadSizes));
  check('rain integration: no following frame is requested before the collection',
    real.rainState.nextReadyCalls.length === 0,
    String(real.rainState.nextReadyCalls.length));
  if (realDrop) {
    const stage = real.element('stage');
    stage.fire('touchstart', { touches: [{ clientX: realDrop.x, clientY: realDrop.y }] });
    stage.fire('touchmove', { touches: [{ clientX: realDrop.x, clientY: realDrop.y + 220 }] });
    stage.fire('touchend', {
      touches: [],
      changedTouches: [{ clientX: realDrop.x, clientY: realDrop.y + 220 }]
    });
  }
  await real.wait(30);
  const gathered = realApi.snapshot();
  check('rain integration: one continuous drag gathers the nearest beads and grows the drop',
    gathered.merged === 4 && gathered.scale > 1 && gathered.collected === true &&
    real.state().index === 1,
    JSON.stringify({ merged: gathered.merged, scale: gathered.scale }));
  check('rain integration: the real drag collects the drop without paging',
    real.state().index === 1 && real.state().rainCollected === true &&
    real.state().rainLocked === false && gathered.gap === true && gathered.gapReady === true);
  check('rain integration: the following frame is requested only after the collection',
    real.rainState.nextReadyCalls.length === 1 &&
    real.rainState.nextReadyCalls[0] === real.state().session.clips[2],
    String(real.rainState.nextReadyCalls.length));
  fireSwipe(real, 640, 500);
  await real.wait(30);
  check('rain integration: the next separate swipe pages after the real collection',
    real.state().index === 2, String(real.state().index));
  check('rain integration: leaving the scene clears the beads, the trace and the clearing',
    realApi.snapshot().beads === 0 && realApi.snapshot().trail === 0 &&
    realApi.snapshot().gap === false && realApi.isActive() === false);
  real.cleanup();

  const waiting = createAppHarness({ realRain: true });
  await waiting.enter();
  waiting.app().showFrame(1);
  await waiting.wait(20);
  const waitingApi = waiting.sandbox.SanctuaryRain;
  waiting.player.onReady(waiting.state().session.clips[1]);
  await waiting.wait(820);
  const waitingDrop = waitingApi.snapshot().drop;
  if (waitingDrop) {
    const stage = waiting.element('stage');
    stage.fire('touchstart', { touches: [{ clientX: waitingDrop.x, clientY: waitingDrop.y }] });
    stage.fire('touchmove', { touches: [{ clientX: waitingDrop.x, clientY: waitingDrop.y + 220 }] });
    stage.fire('touchend', {
      touches: [],
      changedTouches: [{ clientX: waitingDrop.x, clientY: waitingDrop.y + 220 }]
    });
  }
  await waiting.wait(30);
  const waitingShot = waitingApi.snapshot();
  check('rain clearing: an unready following frame waits without re-locking the ribbon',
    waiting.state().rainCollected === true && waiting.state().rainLocked === false &&
    waitingShot.gap === true && waitingShot.gapReady === false &&
    waiting.rainState.nextReadyCalls.length > 0,
    JSON.stringify({ gap: waitingShot.gap, ready: waitingShot.gapReady }));
  fireSwipe(waiting, 640, 500);
  await waiting.wait(30);
  check('rain clearing: the next separate swipe still pages while the frame waits',
    waiting.state().index === 2, String(waiting.state().index));
  waiting.cleanup();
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
  check('entrance: the entrance is open and the button is available',
    h.element('entryHead').hidden === false && h.element('enterBtn') !== null);

  h.player.onReady(state.session.clips[0]);
  check('entrance: a ready first frame marks the entrance',
    state.firstFrameReady === true && h.document.body.classList.contains('is-first-frame'));

  await h.enter();
  check('entrance: a click enters the session on scene 1',
    state.inside === true && state.index === 0 && state.session.clips.length === 60);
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

  const keys = createAppHarness();
  keys.element('enterBtn').fire('keydown', { key: 'Enter' });
  await keys.wait(20);
  check('entrance: the keyboard enters with Enter', keys.state().inside === true);
  keys.cleanup();

  const space = createAppHarness();
  space.element('enterBtn').fire('keydown', { key: ' ' });
  await space.wait(20);
  check('entrance: the keyboard enters with Space', space.state().inside === true);
  space.cleanup();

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
  const locked = createAppHarness({ storage: { 'sanctuary.door.until': String(until) } });
  check('door: a closed door keeps the entrance locked',
    locked.state().locked === true && locked.element('entryLock').hidden === false &&
    locked.showCalls.length === 0);
  locked.element('enterBtn').fire('click');
  await locked.wait(20);
  check('door: the enter button does nothing while the door is closed',
    locked.state().inside === false && locked.state().locked === true);
  const door = locked.element('entry');
  door.fire('touchstart', { touches: [{ clientX: 100, clientY: 400 }] });
  door.fire('touchend', { changedTouches: [{ clientX: 220, clientY: 400 }] });
  await locked.wait(20);
  check('door: a horizontal swipe opens the door and previews the first frame',
    locked.state().locked === false && locked.element('entryLock').hidden === true &&
    locked.showCalls.length >= 1);
  locked.cleanup();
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
  check('rain auto: the first visible frame arms the drop',
    armed.rainState.revealCalls === 1, String(armed.rainState.revealCalls));
  check('rain auto: the overlay gets a lazy provider for the following scene only',
    typeof armed.rainState.lastOptions.source === 'function' &&
    armed.rainState.lastOptions.source() === armed.spareVideo &&
    armed.rainState.nextReadyCalls[armed.rainState.nextReadyCalls.length - 1] ===
      armed.state().session.clips[2]);
  check('rain auto: the reveal also receives the visible scene-2 element',
    typeof armed.rainState.lastOptions.body === 'function' &&
    armed.rainState.lastOptions.body().id === 'playerCurrent');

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

  /* A fast 2 → 3 → 2 gesture must stop, restart and stay on the rain scene. */
  const quick = createAppHarness();
  await quick.enter();
  quick.app().showFrame(1);
  quick.app().showFrame(2);
  quick.app().showFrame(1);
  await quick.wait(20);
  check('rain quick 2 → 3 → 2: the overlay restarts exactly once',
    quick.state().index === 1 && quick.rainState.startCalls === 2 &&
    quick.rainState.stopCalls === 1 && quick.rainState.active === true &&
    quick.state().rainActive === true,
    String(quick.rainState.startCalls) + ' / ' + String(quick.rainState.stopCalls));
  quick.app().showFrame(2);
  await quick.wait(20);
  check('rain quick 2 → 3 → 2: the last transition still clears the overlay',
    quick.state().index === 2 && quick.rainState.stopCalls === 2 &&
    quick.rainState.active === false);
  quick.cleanup();

  /* The glass draws the current frame; only the clearing draws the following one. */
  const framing = canvasHarness({ record: true });
  framing.run('rain.js');
  const framingApi = framing.sandbox.SanctuaryRain;
  framingApi.init({});
  const bodyVideo = { id: 'current', readyState: 2, videoWidth: 360, videoHeight: 640 };
  const nextVideo = { id: 'following', readyState: 2, videoWidth: 1080, videoHeight: 1920 };
  let lateSource = null;
  framingApi.start({ body: () => bodyVideo, source: () => lateSource });
  framingApi.reveal();
  await waitMs(780);
  const dropped = framingApi.snapshot();
  check('rain auto: one drop appears in the left quarter after about 700 ms',
    dropped.drops === 1 && dropped.gap === false && dropped.revealed === true &&
    dropped.drop && dropped.drop.x < 390 * 0.35,
    JSON.stringify(dropped.drop));
  check('rain glass: several beads of different sizes wait around the drop',
    dropped.beads >= 5 && dropped.beadPath >= 4 &&
    new Set(dropped.beadSizes).size >= 3 &&
    dropped.beadStill > 0 && dropped.beadDrifting > 0,
    JSON.stringify({ beads: dropped.beads, sizes: dropped.beadSizes }));
  for (let frame = 0; frame < 24; frame += 1) framing.step(40);
  const moved = framingApi.snapshot();
  check('rain auto: the drop crawls its short path down the glass',
    moved.drop && moved.drop.y > dropped.drop.y + 20 && moved.trail > 1,
    JSON.stringify(moved.drop));
  check('rain trace: the wet trace thins behind the drop and stays short',
    moved.trailWidth > moved.trailOldWidth && moved.trailSpan <= 130,
    String(moved.trailWidth) + ' / ' + String(moved.trailOldWidth) + ' / ' + String(moved.trailSpan));
  for (let frame = 0; frame < 100; frame += 1) framing.step(50);
  const aged = framingApi.snapshot();
  check('rain trace: the short wet trace leaves the glass',
    aged.trail === 0, String(aged.trail));

  const tapped = framingApi.tap(110, 420, null);
  const firstTouch = framingApi.snapshot();
  check('rain tap: a tap before the collection answers the glass at once',
    tapped === true && firstTouch.press === true && firstTouch.gap === false &&
    firstTouch.collected === false,
    JSON.stringify(firstTouch));
  check('rain drag: a touch away from the drop does not lead the water',
    framingApi.beginDrag(10, 760) === false);

  const grip = framingApi.snapshot().drop;
  check('rain drag: a touch begun on the drop takes the water',
    framingApi.beginDrag(grip.x, grip.y + 2) === true &&
    framingApi.snapshot().dragging === true &&
    framingApi.snapshot().collected === false &&
    framingApi.snapshot().required === 4);
  framingApi.moveDrag(grip.x, grip.y + 2 + 24);
  check('rain drag: a short pull gathers only the first beads',
    framingApi.snapshot().collected === false &&
    framingApi.snapshot().gap === false &&
    framingApi.snapshot().merged === 2,
    String(framingApi.snapshot().merged));
  framingApi.moveDrag(grip.x, grip.y + 200);
  const joined = framingApi.snapshot();
  check('rain drag: one continuous pull gathers the nearest beads and opens the clearing',
    joined.collected === true && joined.gap === true && joined.merged === 4 &&
    joined.scale > 1 && joined.stretch > 1.1,
    JSON.stringify({ collected: joined.collected, gap: joined.gap, merged: joined.merged,
      scale: joined.scale, stretch: joined.stretch }));
  framingApi.endDrag();
  check('rain drag: releasing the water leaves the clearing open',
    framingApi.snapshot().dragging === false && framingApi.snapshot().gap === true);

  lateSource = nextVideo;
  framingApi.tap(290, 430, nextVideo);
  const opened = framingApi.snapshot();
  check('rain tap: after the collection a tap reopens the clearing at the touch',
    opened.gap === true && opened.gapReady === true && opened.gapWidth === 130 &&
    opened.gapAt && Math.abs(opened.gapAt.x - 290) < 1,
    JSON.stringify({ gap: opened.gap, at: opened.gapAt }));

  framing.resetDraws();
  framing.step(30);
  const draws = framing.draws().filter((entry) => entry.length === 9);
  const bodyDraws = draws.filter((entry) => entry[0] === bodyVideo);
  const nextDraws = draws.filter((entry) => entry[0] === nextVideo);
  const dropDraws = bodyDraws.filter((entry) => entry[7] > 20 && entry[7] < 45);
  check('rain sources: the drop body refracts the visible scene-2 frame',
    dropDraws.length >= 16, String(dropDraws.length));
  const lastStrips = dropDraws.slice(-16);
  const neckRatio = lastStrips.length ? lastStrips[0][4] / lastStrips[0][8] : 0;
  const bulbRatio = lastStrips.length
    ? lastStrips[lastStrips.length - 1][4] / lastStrips[lastStrips.length - 1][8]
    : 0;
  check('rain sources: the lower bulb magnifies the forest more than the thin neck',
    lastStrips.length === 16 && bulbRatio < neckRatio * 0.94,
    String(bulbRatio) + ' / ' + String(neckRatio));
  const beadDraws = bodyDraws.filter((entry) => entry[7] > 2 && entry[7] < 20 && entry[8] < 5);
  check('rain sources: the beads refract the current frame in small lenses',
    beadDraws.length >= 6, String(beadDraws.length));
  const trailDraws = bodyDraws.filter((entry) => entry[8] > 20);
  check('rain sources: the wet trace refracts the current frame only',
    trailDraws.length === 1 && trailDraws[0][7] < 80 && trailDraws[0][8] <= 200,
    JSON.stringify(trailDraws[0] ? { dw: trailDraws[0][7], dh: trailDraws[0][8] } : null));
  check('rain sources: only the clearing draws the following scene-3 frame',
    nextDraws.length === 1 && Math.abs(nextDraws[0][7] - 130) < 0.6,
    String(nextDraws.length));
  const gapDraw = nextDraws.find((entry) => Math.abs(entry[7] - 130) < 0.6);
  check('rain framing: the clearing is a third of the screen wide',
    Boolean(gapDraw) && Math.abs(gapDraw[7] - 390 / 3) < 0.6,
    gapDraw ? String(gapDraw[7]) : 'none');
  const scale = Math.max(390 / 1080, 844 / 1920);
  const offsetX = (390 - 1080 * scale) / 2;
  const expectSx = (290 - 65 - offsetX) / scale;
  check('rain framing: cropGap keeps the cover geometry under the touch point',
    Boolean(gapDraw) && Math.abs(gapDraw[1] - expectSx) < 0.7,
    gapDraw ? String(gapDraw[1]) + ' / ' + String(expectSx) : 'none');
  check('rain framing: the clearing stays until the scene leaves',
    framingApi.snapshot().gap === true);
  framingApi.stop();
  check('rain stop: the clearing, the trace, the beads and the drag are gone',
    framingApi.snapshot().gap === false && framingApi.snapshot().trail === 0 &&
    framingApi.snapshot().beads === 0 && framingApi.snapshot().dragging === false);

  /* A waiting clearing must not outlive a scene the viewer has already left. */
  const leaving = canvasHarness();
  leaving.run('rain.js');
  const leavingApi = leaving.sandbox.SanctuaryRain;
  leavingApi.init({});
  leavingApi.start({ body: () => bodyVideo, source: () => null });
  leavingApi.reveal();
  await waitMs(780);
  const leavingDrop = leavingApi.snapshot().drop;
  leavingApi.beginDrag(leavingDrop.x, leavingDrop.y + 2);
  leavingApi.moveDrag(leavingDrop.x, leavingDrop.y + 200);
  leavingApi.endDrag();
  leavingApi.tap(120, 400, null);
  const beforeLeave = leavingApi.snapshot();
  check('rain clearing: a collected tap waits for the following frame',
    beforeLeave.collected === true && beforeLeave.gap === true &&
    beforeLeave.gapReady === false,
    JSON.stringify({ gap: beforeLeave.gap, ready: beforeLeave.gapReady }));
  leavingApi.stop();
  await waitMs(300);
  check('rain tap: stop removes the waiting clearing and its retry',
    leavingApi.snapshot().gap === false && leavingApi.snapshot().beads === 0 &&
    leavingApi.snapshot().trail === 0);
  leavingApi.stop();

  const calm = canvasHarness({ reduceMotion: true });
  calm.run('rain.js');
  const calmApi = calm.sandbox.SanctuaryRain;
  calmApi.init({});
  calmApi.start({ body: () => bodyVideo, source: () => nextVideo });
  calmApi.reveal();
  await waitMs(760);
  const calmDrop = calmApi.snapshot().drop;
  calmApi.beginDrag(calmDrop.x, calmDrop.y + 2);
  calmApi.moveDrag(calmDrop.x, calmDrop.y + 200);
  check('rain reduced motion: a dragged drop still opens a still clearing without an animation loop',
    calmApi.snapshot().gap === true && calmApi.snapshot().collected === true &&
    calmApi.snapshot().reduced === true && calm.rafCalls() === 0,
    String(calm.rafCalls()));
  calmApi.stop();

  const cycle = canvasHarness();
  cycle.run('rain.js');
  const cycleApi = cycle.sandbox.SanctuaryRain;
  cycleApi.init({});
  cycleApi.start({ body: () => bodyVideo, source: () => null });
  cycleApi.reveal();
  await waitMs(780);
  for (let frame = 0; frame < 210; frame += 1) cycle.step(50);
  const settled = cycleApi.snapshot();
  check('rain auto: the uncollected drop waits on the glass for the gesture',
    settled.drops === 1 && settled.collected === false && settled.trail === 0,
    JSON.stringify({ drops: settled.drops, trail: settled.trail }));
  cycleApi.stop();

  const revisit = canvasHarness({ reduceMotion: true });
  revisit.run('rain.js');
  const revisitApi = revisit.sandbox.SanctuaryRain;
  revisitApi.init({});
  revisitApi.start({ body: () => bodyVideo, source: () => null });
  revisitApi.reveal();
  revisitApi.stop();
  revisitApi.start({ body: () => bodyVideo, source: () => null });
  await waitMs(760);
  check('rain auto: a new visit inherits no timer from the old one',
    revisitApi.snapshot().gap === false && revisitApi.snapshot().beads === 0 &&
    revisitApi.snapshot().drops === 0);
  revisitApi.stop();
}

/* --------------------------------------- canvas 2D availability (runtime) */

async function auditCanvasAvailability() {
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
    missingRainApi.tap(10, 10, null) === false &&
    missingRainApi.beginDrag(10, 10) === false);

  const liveRain = canvasHarness();
  liveRain.run('rain.js');
  const rainApi = liveRain.sandbox.SanctuaryRain;
  rainApi.init({});
  check('rain: a live Canvas 2D starts the overlay', rainApi.start({}) === true && rainApi.isActive() === true);
  const beforeTap = rainApi.snapshot();
  const tapped = rainApi.tap(195, 500, null);
  const afterTap = rainApi.snapshot();
  check('rain: a tap before the collection shows the local press and no clearing',
    tapped === true && beforeTap.beads === 0 && afterTap.press === true &&
    afterTap.gap === false && afterTap.collected === false && afterTap.beads === 0,
    JSON.stringify(afterTap));
  check('rain: without a drop there is nothing to lead',
    rainApi.beginDrag(195, 500) === false && rainApi.snapshot().dragging === false);
  rainApi.stop();
  check('rain: stop clears the overlay', rainApi.isActive() === false && rainApi.snapshot().drops === 0);

  const gapedRain = canvasHarness();
  gapedRain.run('rain.js');
  const gapedApi = gapedRain.sandbox.SanctuaryRain;
  gapedApi.init({});
  gapedApi.start({});
  gapedApi.reveal();
  await waitMs(780);
  const gapedDrop = gapedApi.snapshot().drop;
  gapedApi.beginDrag(gapedDrop.x, gapedDrop.y + 2);
  gapedApi.moveDrag(gapedDrop.x, gapedDrop.y + 200);
  check('rain: a drag on the drop opens the clearing',
    gapedApi.snapshot().gap === true && gapedApi.snapshot().collected === true,
    JSON.stringify(gapedApi.snapshot()));
  gapedApi.stop();

  const calmRain = canvasHarness({ reduceMotion: true });
  calmRain.run('rain.js');
  const calmApi = calmRain.sandbox.SanctuaryRain;
  calmApi.init({});
  calmApi.start({});
  calmApi.reveal();
  await waitMs(760);
  const calmDrop = calmApi.snapshot().drop;
  calmApi.beginDrag(calmDrop.x, calmDrop.y + 2);
  calmApi.moveDrag(calmDrop.x, calmDrop.y + 200);
  check('rain: reduced motion keeps the effect still',
    calmApi.snapshot().reduced === true && calmApi.snapshot().collected === true &&
    calmRain.rafCalls() === 0,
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
    setValueAtTime(next) { this.value = next; },
    linearRampToValueAtTime(next) { this.value = next; },
    exponentialRampToValueAtTime(next) { this.value = next; },
    cancelScheduledValues() {}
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
    if (opts.failWebm && /\.webm$/.test(name)) {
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
    findPart: (name) => sources.filter((item) => item.name === name),
    active: () => sources.filter((item) => item.playing),
    findAmbience: (name) => audios.filter((item) => item.src.indexOf(name) !== -1)[0] || null,
    gainForPart: (part) => gains.filter((item) => item.__part === part)[0] || null,
    gainForAmbience: (key) => gains.filter((item) => item.__key === key)[0] || null,
    wait(ms) {
      if (!clock) return new Promise((resolve) => setTimeout(resolve, ms));
      clock.advance(ms);
      return settle();
    },
    tick(ms) {
      if (!clock) return new Promise((resolve) => setTimeout(resolve, ms));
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
const AMBIENCE_FILES = ['calm-river', 'deep-water', 'shore-seagulls'];
const AMBIENCE_BASE = 'https://s3.twcstorage.ru/digital-sanctuary/audio-session-v2/';

async function onlineAudit() {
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
    check('online: ' + job.label + ' is media', /^(?:video|audio)\//.test(result.type), result.type);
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

/* ---------------------------------------------------------------------- run */

(async () => {
  if (ONLINE) await onlineAudit();
  auditQualitySelection();
  await auditCanvasAvailability();
  await auditPlaybackResilience();
  await auditStallRecovery();
  await auditStallPause();
  await auditNextFrameReadiness();
  await auditThresholdFog();
  await auditRainScene();
  await auditEntrance();
  await auditFirstFrameContinuity();
  await auditRainGap();
  await auditPauseError();
  await auditSceneLifecycle();
  await auditAudioScore();
  await auditAmbienceRestart();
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
