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

const MONTAGE = W.VIDEOS_UNIFIED_MONTAGE;
const MONTAGE_REFERENCE = [
  ['S', 5], ['S', 7], ['K', 9], ['P', 20], ['S', 29], ['P', 1], ['P', 2], ['S', 9], ['K', 1], ['S', 10],
  ['S', 3], ['P', 3], ['K', 3], ['S', 4], ['P', 5], ['S', 8], ['P', 18], ['S', 14], ['P', 8], ['P', 21],
  ['P', 4], ['P', 29], ['K', 2], ['P', 16], ['P', 13], ['K', 6], ['S', 15], ['P', 22], ['P', 24], ['P', 15],
  ['S', 21], ['S', 1], ['P', 7], ['S', 16], ['P', 11], ['S', 20], ['P', 10], ['P', 25], ['S', 19], ['S', 22],
  ['P', 17], ['P', 12], ['S', 6], ['S', 27], ['K', 8], ['P', 28], ['S', 25], ['S', 26], ['S', 13], ['P', 14],
  ['P', 19], ['P', 26], ['K', 10], ['P', 6], ['K', 5], ['P', 23], ['S', 23], ['S', 11], ['S', 28], ['P', 27]
];
const K_BASE_1080 = 'https://s3.twcstorage.ru/digital-sanctuary/mp4-1080-px/';
const K_BASE_720 = 'https://s3.twcstorage.ru/digital-sanctuary/mp4-720-px/';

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

check('montage: 60 scenes', Array.isArray(MONTAGE) && MONTAGE.length === 60, String(MONTAGE && MONTAGE.length));
check('montage: complete and active',
  W.VIDEOS_UNIFIED_MONTAGE_COMPLETE === true && W.VIDEOS_UNIFIED_ACTIVE === true &&
  Array.isArray(W.VIDEOS_UNIFIED_MISSING) && W.VIDEOS_UNIFIED_MISSING.length === 0);
check('montage: the active feed is the montage', UNIFIED === MONTAGE);
check('montage: position ids are unique', new Set(MONTAGE.map((clip) => clip.id)).size === 60);
check('montage: 60 unique sources', new Set(MONTAGE.map((clip) => clip.sourceId)).size === 60,
  String(new Set(MONTAGE.map((clip) => clip.sourceId)).size));
check('montage: 60 unique 720p files', new Set(MONTAGE.map((clip) => clip.url720)).size === 60);
check('montage: 60 unique 1080p files', new Set(MONTAGE.map((clip) => clip.url1080)).size === 60);

const montageUsed = { v1: new Set(), pexels: new Set() };
MONTAGE.forEach((clip, index) => {
  const order = index + 1;
  const [kind, number] = MONTAGE_REFERENCE[index] || [];
  const label = 'montage #' + order;
  check(label + ': the reference source', clip.sourceKind === kind && Number(clip.sourceNumber) === number,
    String(clip.sourceKind) + String(clip.sourceNumber));
  check(label + ': order follows the array', Number(clip.order) === order, String(clip.order));
  check(label + ': scene id follows the order', clip.id === 'u-' + pad2(order), clip.id);
  check(label + ': stage follows the order', clip.stage === stageFor(order), clip.stage + ' / ' + stageFor(order));
  check(label + ': archetype label is bilingual', Boolean(clip.stageLabel && clip.stageLabel.en && clip.stageLabel.ru), clip.id);
  check(label + ': both versions exist and differ',
    typeof clip.url720 === 'string' && typeof clip.url1080 === 'string' &&
    clip.url720.indexOf('/digital-sanctuary/') !== -1 && clip.url1080.indexOf('/digital-sanctuary/') !== -1 &&
    clip.url720 !== clip.url1080,
    String(clip.url720) + ' / ' + String(clip.url1080));
  check(label + ': the sizes are real', Number(clip.size) > 0 && Number(clip.size720) > 0,
    String(clip.size) + ' / ' + String(clip.size720));
  if (kind === 'K') {
    const file = 'px-4k-' + pad2(number) + '.mp4';
    check(label + ': the 720p derivative is a px-4k render', clip.url720 === K_BASE_720 + file, clip.url720);
    check(label + ': the 1080p derivative is a px-4k render', clip.url1080 === K_BASE_1080 + file, clip.url1080);
  } else {
    const source = (kind === 'S' ? V1 : PX).find((scene) => Number(scene.order) === number);
    check(label + ': the catalogue source exists', Boolean(source), String(clip.sourceId));
    if (source) {
      check(label + ': both source urls are preserved',
        clip.url720 === source.url720 && clip.url1080 === source.url1080, clip.id);
      if (kind === 'S') montageUsed.v1.add(number);
      else montageUsed.pexels.add(number);
    }
  }
});

check('montage: the first ten are the forest route',
  MONTAGE.slice(0, 10).map((clip) => clip.sourceKind + clip.sourceNumber).join(',') ===
  'S5,S7,K9,P20,S29,P1,P2,S9,K1,S10',
  MONTAGE.slice(0, 10).map((clip) => clip.sourceKind + clip.sourceNumber).join(','));
check('montage: positions 11 to 60 keep the published tail',
  MONTAGE.slice(10).map((clip) => clip.sourceKind + clip.sourceNumber).join(',') ===
  'S3,P3,K3,S4,P5,S8,P18,S14,P8,P21,P4,P29,K2,P16,P13,K6,S15,P22,P24,P15,S21,S1,P7,S16,P11,S20,P10,P25,S19,S22,' +
  'P17,P12,S6,S27,K8,P28,S25,S26,S13,P14,P19,P26,K10,P6,K5,P23,S23,S11,S28,P27',
  MONTAGE.slice(10, 21).map((clip) => clip.sourceKind + clip.sourceNumber).join(','));
check('montage: every montage source appears once',
  new Set(MONTAGE.map((clip) => clip.sourceKind + ':' + Number(clip.sourceNumber))).size === 60);
check('montage: eight px-4k sources join the two catalogues',
  MONTAGE.filter((clip) => clip.sourceKind === 'K').length === 8);
check('montage: scene 30 is the threshold',
  MONTAGE[29].order === 30 && MONTAGE[29].stage === 'threshold', MONTAGE[29].stage);
check('montage: the threshold is fog or rain',
  ['fog', 'rain'].indexOf(MONTAGE[29].soundCategory) !== -1, MONTAGE[29].soundCategory);
check('montage: scene 60 closes the feed',
  MONTAGE[59].order === 60 && MONTAGE[59].sourceKind === 'P' && Number(MONTAGE[59].sourceNumber) === 27,
  MONTAGE[59].sourceKind + String(MONTAGE[59].sourceNumber));
check('montage: the first six scenes are the entry',
  MONTAGE.slice(0, 6).every((clip) => clip.stage === 'entry'));
check('montage: the last six scenes are the horizon',
  MONTAGE.slice(54).every((clip) => clip.stage === 'horizon'));
/* --------------------------------------------------------------------- files */

['app.js', 'audio.js', 'mist.js', 'player.js', 'sw.js'].forEach((file) => {
  check('syntax ' + file, syntax(file));
});

const indexHtml = read('index.html');
const swSource = SW_SOURCE;
const appSource = read('app.js');
const styleSource = read('style.css');
const audioSource = read('audio.js');
const playerSource = read('player.js');
const mistSource = read('mist.js');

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
check('audio: the three new Scott Buckley cues are declared',
  ['04-life-in-motion', '07-never-dying', '09-first-snow']
    .every((name) => audioSource.indexOf("'" + name + "'") !== -1));
check('audio: the new cues live in their own versioned S3 folder',
  /NEW_AUDIO_ROOT = 'https:\/\/s3\.twcstorage\.ru\/digital-sanctuary\/audio-ys012-v1\/'/.test(audioSource));
check('audio: no local audio assets are referenced', audioSource.indexOf('assets/audio') === -1);
check('audio: the browser format is detected before a part is loaded',
  /function chooseFormat/.test(audioSource) && /canPlayType\(WEBM_TYPE\)/.test(audioSource));
check('audio: a WebM load failure switches to M4A',
  /var alternate = format === 'webm' \? 'm4a' : 'webm'/.test(audioSource) &&
  /preferredFormat = alternate/.test(audioSource));
check('audio: ambience is fetched only for the allowed scenes',
  /var SCENE_AMBIENCE = \{[\s\S]*?27: 'calm'[\s\S]*?28: 'deep'[\s\S]*?29: 'deep'[\s\S]*?\};/.test(audioSource));
const ambienceBlock = audioSource.match(/var SCENE_AMBIENCE = \{([\s\S]*?)\};/);
const ambienceEntries = ambienceBlock
  ? Array.from(ambienceBlock[1].matchAll(/(\d+):\s*'([^']+)'/g), (match) => match[1] + ':' + match[2])
  : [];
check('audio: the only ambience entries are 27-29',
  ambienceEntries.join(',') === '27:calm,28:deep,29:deep',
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
  var route = { 1: 7, 2: 8, 3: 11, 4: 12, 5: 0, 6: 6, 7: 13, 8: 10, 9: 14, 10: 9 };
  if (Object.prototype.hasOwnProperty.call(route, scene)) return route[scene];
  if (scene <= 17) return 1;
  if (scene <= 29) return 2;
  if (scene === 30) return 3;
  if (scene <= 46) return 4;
  return 5;
}
check('audio: the explicit scene map has 61 entries', SCENE_PART.length === 61, String(SCENE_PART.length));
check('audio: the first ten cues follow the forest map',
  SCENE_PART.slice(1, 11).join(',') === '7,8,11,12,0,6,13,10,14,9',
  SCENE_PART.slice(1, 11).join(','));
check('audio: scene 5 is the silent hand-off',
  SCENE_PART[5] === 0, String(SCENE_PART[5]));
check('audio: the 4 to 5 hand-off fades over 1.6 s',
  /previousScene === 4 \? 1\.6 : OUT_FADE/.test(audioSource));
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
  /window\.SanctuaryPlayer\.show\(clip, following, playerOptions\);/.test(appSource) &&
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
check('app: the old interactive droplet gate stays removed',
  !/RAIN_INDEX|RAIN_CUT_MS|rainActive|SanctuaryRain|rainTap|\bstartRain\b|\bstopRain\b/.test(appSource));
check('app: no rain-only cut in the ordinary navigation',
  !/nextOptions\.fadeMs = 1;/.test(appSource) && !/RAIN_CUT_MS/.test(appSource));
check('player: the spare frame is offered only when ready for the expected scene',
  /function nextReady\(clip\)/.test(playerSource) &&
  /nextClip !== clip/.test(playerSource) &&
  /nextSrc !== src/.test(playerSource) &&
  /next\.readyState < 2/.test(playerSource));
check('app: a finished or failed clip never pages the feed by itself',
  !/addEventListener\('ended'/.test(appSource) && !/\.onLoop\s*=/.test(appSource));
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
check('index: the rain canvas and rain.js are gone',
  indexHtml.indexOf('rainCanvas') === -1 && indexHtml.indexOf('rain.js') === -1);
check('css: no rain-only styles remain', styleSource.indexOf('.rain-canvas') === -1 && styleSource.indexOf('rain-canvas') === -1);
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
['index.html', 'style.css', 'app.js', 'player.js', 'mist.js', 'audio.js', 'videos-data.js', 'videos-pexels.js', 'videos-unified.js', 'manifest.json', 'assets/entry-bay.jpg', 'assets/entry-bay-4k.webp'].forEach((file) => {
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
check('css: four local woff2 subsets', fontCount === 4, String(fontCount));
check('html: no remote font hosts remain', !/googleapis\.com|gstatic\.com/.test(indexHtml));
check('css: local Cormorant Garamond and Manrope subsets',
  /cormorant-garamond-latin\.woff2/.test(styleSource) && /manrope-latin\.woff2/.test(styleSource));
const captionBlock = (styleSource.match(/\.caption,\s*#caption \{([\s\S]*?)\}/) || [])[1] || '';
check('css: caption uses the local serif at weight 500',
  /font-family: var\(--serif\);/.test(captionBlock) &&
  /font-style: normal;/.test(captionBlock) &&
  /font-weight: 500;/.test(captionBlock), captionBlock.slice(0, 80));
check('css: dynamic viewport floor on the stage', /\.stage \{[\s\S]*?min-height: 100svh/.test(styleSource));
check('css: bottom inset is additive', /padding-bottom: calc\(env\(safe-area-inset-bottom, 0px\) \+/.test(styleSource));

/* ------------------------------------------------------------ entrance */
const entryBlock = (styleSource.match(/\n\.entry \{([\s\S]*?)\n\}/) || [])[1] || '';
const enterBlock = (styleSource.match(/\n\.entry-enter \{([\s\S]*?)\n\}/) || [])[1] || '';
check('entry: the entrance fades over 250 ms', /transition: opacity 250ms/.test(entryBlock));
check('entry: the entrance keeps the gutter inset inside all four safe areas',
  /var\(--gutter\)/.test(entryBlock) && /--gutter: clamp\(16px, 4\.5vw, 28px\)/.test(styleSource));
check('entry: the first frame is previewed under the transparent entrance',
  /background: transparent;/.test(entryBlock) && /function previewFirstFrame/.test(appSource));
check('entry: the enter control is at least 48 px tall',
  /min-height: var\(--tap\)/.test(enterBlock) && /--tap: 48px;/.test(styleSource));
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
    this.style = {
      values: {},
      setProperty(name, value) {
        this.values[name] = String(value);
      },
      removeProperty(name) {
        delete this.values[name];
        return '';
      },
      getPropertyValue(name) {
        return this.values[name] || '';
      }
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

function createPlaybackHarness(search = '', display = null) {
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
    document, navigator, location: { search }, screen: display, setTimeout, clearTimeout,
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

  const rainPlayback = createPlaybackHarness('?story=14&clean=1');
  const rainClip = { ...first, effect: 'rain-glass' };
  rainPlayback.player.show(rainClip, second);
  await rainPlayback.wait(35);
  check('player clean preview: only the rain clip uses native looping while visible',
    rainPlayback.current().loop === true);
  rainPlayback.player.pause();
  rainPlayback.player.resume();
  check('player clean preview: rain can resume after an explicit pause',
    !rainPlayback.current().paused);
  rainPlayback.player.show(second);
  await rainPlayback.wait(35);
  check('player clean preview: switching away does not loop the following clip',
    rainPlayback.current().loop === false);
  rainPlayback.player.show(first);
  await rainPlayback.wait(35);
  check('player clean preview: reusing the rain source without its effect clears looping',
    rainPlayback.current().loop === false);
  rainPlayback.cleanup();

  const uhd = createPlaybackHarness('', { width: 2160, height: 3840 });
  const uhdClip = { ...first, url4k: 'https://media.invalid/4k/scene.mp4' };
  uhd.fail(uhdClip.url4k);
  uhd.fail(uhdClip.url1080);
  check('player 4K: a verified source is preferred on a capable display and connection',
    uhd.player.pickUrl(uhdClip) === uhdClip.url4k && uhd.player.pickUrl(first) === first.url1080);
  uhd.player.show(uhdClip);
  await uhd.wait(85);
  check('player 4K: failures in both high tiers reach the 720p fallback',
    uhd.current() && uhd.current().getAttribute('src') === uhdClip.url720);
  uhd.cleanup();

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


/* ------------------------------------- storyboard grade (runtime) */

async function auditStoryboardGrade() {
  const h = createPlaybackHarness();
  const first = sceneClip('story-grade-01');
  const second = sceneClip('story-grade-02');
  const third = sceneClip('story-grade-03');
  const fourth = sceneClip('story-grade-04');
  h.ok(first.url1080, 5);
  h.ok(second.url1080, 20);
  h.ok(third.url1080, 20);
  h.ok(fourth.url1080, 100);
  h.player.show(first);
  await h.wait(20);
  h.player.show(second, third, { fadeMs: 200, filter: 'saturate(0.88)' });
  await h.wait(40);
  check('player storyboard: the filter arrives with the ready scene',
    Boolean(h.current()) && h.current().getAttribute('src') === second.url1080 &&
    h.current().style.getPropertyValue('filter') === 'saturate(0.88)');
  h.player.show(third, null, { fadeMs: 320, objectPosition: '50% 50%' });
  await h.wait(450);
  check('player storyboard: the outgoing grade is cleared after the overlap',
    Boolean(h.current()) && h.current().getAttribute('src') === third.url1080 &&
    Object.keys(h.videos).every((id) => !h.videos[id].style.getPropertyValue('filter')));
  check('player storyboard: the neutral crop lands on the incoming slot',
    h.current().style.getPropertyValue('object-position') === '50% 50%');
  h.player.show(fourth, null, { fadeMs: 200, filter: 'saturate(0.88)' });
  await h.wait(20);
  check('player storyboard: the grade waits for the first frame',
    Object.keys(h.videos).every((id) => !h.videos[id].style.getPropertyValue('filter')));
  await h.wait(120);
  check('player storyboard: the waiting grade arrives with the ready frame',
    Boolean(h.current()) && h.current().getAttribute('src') === fourth.url1080 &&
    h.current().style.getPropertyValue('filter') === 'saturate(0.88)');

  const black = createPlaybackHarness();
  const shown = sceneClip('story-black-01');
  const loading = sceneClip('story-black-02');
  black.ok(shown.url1080, 5);
  black.ok(loading.url1080, 120);
  black.player.show(shown);
  await black.wait(20);
  black.player.show(loading);
  await black.wait(20);
  check('player storyboard: the previous frame stays visible while the next loads',
    Boolean(black.current()) && black.current().getAttribute('src') === shown.url1080 &&
    black.inactive().getAttribute('src') === loading.url1080 &&
    !black.inactive().classList.contains('is-current'));
  await black.wait(140);
  check('player storyboard: the next frame takes the screen only when ready',
    Boolean(black.current()) && black.current().getAttribute('src') === loading.url1080);
  black.cleanup();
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
  if (opts.requestFullscreen) documentElement.requestFullscreen = opts.requestFullscreen;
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

  const sandbox = {
    console, Date, Math, JSON, Promise, Map, Set, Array, Object, String, Number, Boolean,
    RegExp, Error, URL, URLSearchParams, performance: { now: () => Date.now() },
    document, navigator, location, history: { replaceState() {} }, localStorage,
    setTimeout: later, clearTimeout: cancel, setInterval: later, clearInterval: cancel,
    requestAnimationFrame: (fn) => later(fn, 16), cancelAnimationFrame: cancel,
    scrollTo() {},
    matchMedia: () => ({ matches: Boolean(opts.reduceMotion), addEventListener() {} }),
    open() {},
    SanctuaryAudio: audio,
    SanctuaryPlayer: player,
    SanctuaryMist: mist,
    VIDEOS_UNIFIED: UNIFIED,
    VIDEOS_STORYBOARD: W.VIDEOS_STORYBOARD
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
    'previewFirstFrame: previewFirstFrame, ' +
    'suspendRuntime: suspendRuntime, rainGlass: function () { return rainGlass; } };\n})();'
  );
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'app.js' });

  return {
    sandbox,
    element,
    document,
    storage,
    player,
    audio,
    mist,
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

  /* If both 1080p and 720p fail, the scene stays put instead of skipping the
   * threshold or ending the session behind the viewer's back. */
  const failed = createAppHarness();
  await failed.enter();
  const failedState = failed.state();
  failed.app().showFrame(29);
  await failed.wait(20);
  const failedShows = failed.showCalls.length;
  failed.player.onError(failedState.session.clips[29]);
  await failed.wait(20);
  check('threshold: an unavailable scene 30 stays on scene 30',
    failedState.index === 29 && failedState.mistPending === false &&
    failedState.storyActive === false && failed.mistState.startCalls === 0,
    String(failedState.index));
  check('threshold: a failed scene 30 does not page the feed',
    failed.showCalls.length === failedShows && failedState.finaleOpen === false,
    String(failed.showCalls.length - failedShows));
  failed.app().nextFrame();
  await failed.wait(10);
  check('threshold: a swipe still leaves a failed scene 30',
    failedState.index === 30 && failed.lastShow().clip === failedState.session.clips[30]);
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

/* ------------------------------------------------- navigation (runtime) */

function fireTap(h, x, y) {
  const stage = h.element('stage');
  stage.fire('touchstart', { touches: [{ clientX: x, clientY: y }] });
  stage.fire('touchend', { touches: [], changedTouches: [{ clientX: x, clientY: y }] });
}

function fireSwipe(h, fromY, toY, x = 195) {
  const stage = h.element('stage');
  stage.fire('touchstart', { touches: [{ clientX: x, clientY: fromY }] });
  stage.fire('touchmove', { touches: [{ clientX: x, clientY: (fromY + toY) / 2 }] });
  stage.fire('touchend', { touches: [], changedTouches: [{ clientX: x, clientY: toY }] });
}

async function auditNavigation() {
  const routes = [
    { search: '', label: 'normal' },
    { search: '?clean=1', label: 'clean' }
  ];
  for (const route of routes) {
    const h = createAppHarness({ search: route.search });
    await h.enter();
    const state = h.state();
    const clips = state.session.clips;
    check('nav ' + route.label + ': the session opens on scene 1',
      state.index === 0 && h.lastShow().clip === clips[0], String(state.index));

    fireSwipe(h, 640, 500);
    await h.wait(20);
    check('nav ' + route.label + ': 1 to 2', state.index === 1 && h.lastShow().clip === clips[1],
      String(state.index));
    check('nav ' + route.label + ': the 1 to 2 fade is not the old rain cut',
      h.lastShow().options.fadeMs === 920, String(h.lastShow().options.fadeMs));

    fireSwipe(h, 640, 500);
    await h.wait(20);
    check('nav ' + route.label + ': 2 to 3', state.index === 2 && h.lastShow().clip === clips[2],
      String(state.index));
    check('nav ' + route.label + ': the 2 to 3 fade is not the old rain cut',
      h.lastShow().options.fadeMs === 920, String(h.lastShow().options.fadeMs));
    check('nav ' + route.label + ': the route carries no rain canvas or rain state',
      h.document.getElementById('rainCanvas') === null && h.sandbox.SanctuaryRain === undefined &&
      state.rainActive === undefined);

    fireSwipe(h, 500, 640);
    await h.wait(20);
    check('nav ' + route.label + ': 3 to 2', state.index === 1 && h.lastShow().clip === clips[1],
      String(state.index));
    fireSwipe(h, 500, 640);
    await h.wait(20);
    check('nav ' + route.label + ': 2 to 1', state.index === 0 && h.lastShow().clip === clips[0],
      String(state.index));
    h.cleanup();
  }
}

/* ------------------------------------------------------- entrance (runtime) */

const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function auditStoryboard() {
  const clips = W.VIDEOS_STORYBOARD;
  const expected = ['ys14-01-17360918', 'ys14-02-5473790', 'ys14-03-31808047',
    'ys14-04-11514997', 'px-15-36687354', 'px-02-38839630', 'px-4k-06',
    'px-14-17701266', 'sc-16', 'sc-22', 'px-01-28716851', 'px-04-28462206',
    'sc-03', 'px-05-5873218', 'sc-06', 'ys14-15-8303295', 'ys14-16-40531225',
    'ys14-17-16072994', 'ys14-18-20363746', 'px-21-20545943'];
  check('storyboard: 20 clips follow the approved order',
    Array.isArray(clips) && clips.map((clip) => clip.sourceId).join() === expected.join(),
    Array.isArray(clips) ? clips.map((clip) => clip.sourceId).join() : 'none');
  if (!clips || clips.length !== expected.length) return;
  check('storyboard: rain on glass is a dedicated scene 13', clips[12].effect === 'rain-glass' &&
    clips.filter((clip) => clip.effect === 'rain-glass').length === 1);
  check('storyboard: both renditions exist', clips.every((clip) => clip.url720 && clip.url1080));
  check('storyboard: fog is scene 5 and Niagara ends the session',
    clips[4].stage === 'threshold' && clips.filter((clip) => clip.is_finale).length === 1 &&
    clips[19].is_finale && clips[19].sourceId === 'px-21-20545943');
  check('storyboard: the eight new shots use their own test-version keys',
    clips.filter((clip) => clip.sourceKind === 'N').every((clip) =>
      clip.url720.indexOf('/mp4-720-story14/') !== -1 &&
      clip.url1080.indexOf('/mp4-1080-story14/') !== -1));
  check('storyboard: px-4k-06 keeps the existing 720p and 1080p objects',
    clips[6].sourceId === 'px-4k-06' &&
    clips[6].url720 === 'https://s3.twcstorage.ru/digital-sanctuary/mp4-720-px/px-4k-06.mp4' &&
    clips[6].url1080 === 'https://s3.twcstorage.ru/digital-sanctuary/mp4-1080-px/px-4k-06.mp4');
  check('storyboard: the ordinary 60-scene feed is untouched',
    Array.isArray(W.VIDEOS_UNIFIED) && W.VIDEOS_UNIFIED.length === 60 &&
    W.VIDEOS_UNIFIED.every((clip) => clip.sourceKind !== 'N'));

  const lock = 'sanctuary.door.until';
  const h = createAppHarness({ search: '?story=14&clean=1', storage: { [lock]: String(Date.now() + 3600000) } });
  try {
    await h.enter();
    const state = h.state();
    check('storyboard: entry uses 20 clips and a separate lock',
      state.inside && state.session.clips.length === 20 && state.mistIndex === 4);
    check('storyboard: the sound preference is preserved',
      !state.muted && !h.storage.has('sanctuary.muted') && !h.storage.has('sanctuary.story.muted'));
    if (!state.session) return;

    const controls = h.element('stageControls');
    const playerStage = h.element('stage');
    const controlsShown = () => controls.classList.contains('is-visible');
    const tapPoint = { pointerId: 1, button: 0, clientX: 10, clientY: 100 };
    check('zero UI: control panel starts hidden and old HUD is absent',
      !controlsShown() && !h.document.getElementById('stageCounter') &&
      !h.document.getElementById('stageProgress'));
    playerStage.fire('pointerdown', tapPoint);
    playerStage.fire('pointermove', { ...tapPoint, clientY: 250 });
    playerStage.fire('pointerup', { ...tapPoint, clientY: 250 });
    check('zero UI: a drag does not show controls', !controlsShown());
    playerStage.fire('pointerdown', tapPoint);
    playerStage.fire('pointerup', tapPoint);
    check('zero UI: a tap opens controls on the same scene', controlsShown() && state.index === 0);
    h.element('stageHoldHint').fire('click');
    check('zero UI: pause keeps the controls available', state.paused && controlsShown());
    h.element('stageHoldHint').fire('click');
    h.element('stageExit').fire('click');
    check('zero UI: leaving early returns home without a preview lock',
      !state.inside && !state.finaleOpen && !controlsShown() &&
      !h.element('entry').hidden && !h.storage.has('sanctuary.story.door.until'));
    await h.enter();

    h.app().showFrame(8, { skipMist: true });
    h.app().showFrame(9, { skipMist: true });
    check('storyboard: 9 to 10 uses a 200 ms overlap and saturate(0.88)',
      h.lastShow().options.fadeMs === 200 && h.lastShow().options.filter === 'saturate(0.88)',
      JSON.stringify(h.lastShow().options));
    h.app().showFrame(10, { skipMist: true });
    h.app().showFrame(9, { skipMist: true });
    check('storyboard: scene 10 keeps its grade when entered from 11',
      h.lastShow().options.fadeMs === 320 && h.lastShow().options.filter === 'saturate(0.88)',
      JSON.stringify(h.lastShow().options));

    h.app().showFrame(15, { skipMist: true });
    h.app().showFrame(16, { skipMist: true });
    check('storyboard: 16 to 17 keeps neutral crop and brightness',
      h.lastShow().options.fadeMs === 320 &&
      !h.lastShow().options.filter &&
      h.lastShow().options.objectPosition === '50% 50%',
      JSON.stringify(h.lastShow().options));
    h.app().showFrame(17, { skipMist: true });
    check('storyboard: 17 to 18 keeps neutral crop and brightness',
      h.lastShow().options.fadeMs === 320 &&
      !h.lastShow().options.filter &&
      h.lastShow().options.objectPosition === '50% 50%',
      JSON.stringify(h.lastShow().options));

    h.app().showFrame(17, { skipMist: true });
    h.app().showFrame(18, { skipMist: true });
    check('storyboard: 18 to 19 keeps the normal join',
      h.lastShow().options.fadeMs === 320 && !h.lastShow().options.filter);
    h.app().showFrame(19, { skipMist: true });
    check('storyboard: 19 to 20 is a direct cut',
      h.lastShow().options.fadeMs === 1 && !h.lastShow().options.filter &&
      !h.lastShow().options.objectPosition,
      JSON.stringify(h.lastShow().options));

    h.app().showFrame(8, { skipMist: true });
    h.app().showFrame(9, { skipMist: true });
    h.app().showFrame(10, { skipMist: true });
    check('storyboard: a fast swipe leaves no filter on the next clip',
      h.lastShow().clip === state.session.clips[10] &&
      !h.lastShow().options.filter && !h.lastShow().options.objectPosition &&
      h.lastShow().options.fadeMs === 320,
      JSON.stringify(h.lastShow().options));

    const captions = [];
    for (let index = 0; index < clips.length; index += 1) {
      h.app().showFrame(index, { skipMist: true });
      h.player.onReady(clips[index]);
      if (index !== 12) captions.push(h.element('captionText').textContent);
    }
    check('storyboard: each ordinary scene has its own narrative caption',
      captions.every(Boolean) && new Set(captions).size === 19);
    check('finale: the countdown is absent from the final screen',
      !/id="finaleTimer"/.test(read('index.html')));
    const rainGlass = h.element('rainGlass');
    h.app().showFrame(12, { skipMist: true });
    check('storyboard: rain glass remains hidden while the video loads', rainGlass.hidden);
    fireSwipe(h, 720, 100);
    fireSwipe(h, 100, 720);
    h.app().nextFrame();
    h.app().previousFrame();
    check('storyboard: pending rain blocks navigation in both directions', state.index === 12);
    h.player.onReady(clips[12]);
    check('storyboard: the dedicated glass overlay appears when video is ready', !rainGlass.hidden);
    const count = () => h.element('captionText').textContent;
    const stage = h.element('stage');
    fireSwipe(h, 720, 100, 45);
    fireSwipe(h, 100, 720, 45);
    stage.fire('wheel', { deltaY: 100 });
    check('storyboard: rain blocks forward and backward swipes and wheel',
      state.index === 12 && /^(Собери капли движением по стеклу|Brush the glass to gather the drops)$/.test(count()));
    const point = (x, y) => ({ clientX: x * 390, clientY: y * 844 });
    const drops = [
      point(0.50, 0.16), point(0.66, 0.20), point(0.86, 0.256),
      point(0.54, 0.35), point(0.72, 0.402), point(0.90, 0.455)
    ];
    stage.fire('touchstart', { touches: [drops[0]] });
    const strayFinger = { ...drops[3], identifier: 22 };
    stage.fire('touchend', { changedTouches: [strayFinger] });
    check('storyboard: releasing a second finger does not reset the rain gesture',
      h.app().rainGlass().contact && h.app().rainGlass().remaining === 5);
    stage.fire('touchmove', { touches: [drops[1]] });
    check('storyboard: one continuous gesture collects both touched drops', count().endsWith('2/6'));
    const merged = h.app().rainGlass().merge;
    check('storyboard: successive droplets merge into one larger drop at the touch position',
      merged && merged.radius > 14 && Math.abs(merged.x - 0.66) < 0.001);
    const raised = point(0.69, 0.15);
    stage.fire('touchmove', { touches: [raised] });
    const trail = h.app().rainGlass().trails.at(-1);
    check('storyboard: the merged drop follows an upward gesture and leaves a trail',
      Math.abs(merged.y - 0.15) < 0.001 && trail && trail.toY < trail.y);

    stage.fire('touchcancel');
    check('storyboard: release retains the wet trail and detaches the merged drop',
      h.app().rainGlass().released === merged && !h.app().rainGlass().merge && h.app().rainGlass().trails.length > 0);
    h.player.onReady(clips[12]);
    check('storyboard: cancellation and duplicate readiness preserve collected drops', count().endsWith('2/6'));
    await h.wait(1150);
    check('storyboard: the counter hides after the gesture while the scene remains locked',
      !h.element('caption').classList.contains('is-visible') && state.index === 12);
    const firstLowerDrop = drops[3];
    fireTap(h, firstLowerDrop.clientX - 30, firstLowerDrop.clientY);
    check('storyboard: the touch target extends beyond the drop', count() === '3/6');
    fireTap(h, drops[2].clientX, drops[2].clientY);
    stage.fire('mousedown', { ...drops[4], button: 0 });
    stage.fire('mousemove', drops[5]);
    h.app().nextFrame();
    check('storyboard: collecting the final drop keeps navigation blocked until release', state.index === 12);
    stage.fire('mouseup', { clientX: drops[5].clientX, clientY: 818 });
    check('storyboard: the collecting gesture never turns the page', state.index === 12 && !count().includes('/6'));
    fireSwipe(h, 100, 720);
    check('storyboard: a separate backward swipe works after collecting', state.index === 11);
    h.app().showFrame(12, { skipMist: true });
    h.player.onReady(clips[12]);
    drops.forEach(({ clientX, clientY }) => fireTap(h, clientX, clientY));
    fireSwipe(h, 720, 100);
    check('storyboard: individual taps collect drops and a separate forward swipe works', state.index === 13);
    h.player.onReady(clips[12]);
    check('storyboard: leaving rain hides the overlay and ignores stale readiness', rainGlass.hidden);

    h.app().showFrame(12, { skipMist: true });
    h.player.onReady(clips[12]);
    h.player.onError(clips[12]);
    fireSwipe(h, 720, 100);
    check('storyboard: a failed rain video releases the gate', state.index === 13 && rainGlass.hidden);
    h.app().showFrame(12, { skipMist: true });
    h.player.onError(clips[12]);
    fireSwipe(h, 720, 100);
    check('storyboard: a rain video that fails before readiness releases navigation',
      state.index === 13 && rainGlass.hidden);
    const getContext = rainGlass.getContext;
    rainGlass.getContext = () => null;
    h.app().showFrame(12, { skipMist: true });
    h.player.onReady(clips[12]);
    fireSwipe(h, 720, 100);
    check('storyboard: missing canvas releases the gate', state.index === 13 && rainGlass.hidden);
    rainGlass.getContext = getContext;

    h.app().showFrame(4);
    h.app().nextFrame();
    h.app().previousFrame();
    fireSwipe(h, 720, 100);
    check('storyboard: pending fog blocks navigation before readiness', state.index === 4);
    h.player.onError(clips[4]);
    h.app().nextFrame();
    check('storyboard: a failed fog video releases navigation', state.index === 5);
    h.app().showFrame(4);
    h.player.onReady(state.session.clips[4]);
    h.app().nextFrame();
    check('storyboard: fog remains locked between readiness and effect start', state.index === 4);
    await h.wait(20);
    check('storyboard: fog begins when scene 5 is ready', h.mistState.startCalls === 1);

    h.app().showFrame(19, { skipMist: true });
    h.app().nextFrame();
    check('storyboard: its finale writes only the preview lock',
      state.finaleOpen && h.storage.has('sanctuary.story.door.until') &&
      Number(h.storage.get(lock)) > Date.now());
    h.element('cardButton').fire('click');
    check('zero UI: the final card opens as a separate dialog',
      !h.element('lightbox').hidden && h.element('finale').inert &&
      h.element('lightboxImage').src.startsWith('data:image/png'));
    h.element('lightboxClose').fire('click');
    h.element('finaleHome').fire('click');
    check('zero UI: home closes the finale and preserves the completed-session lock',
      h.element('finale').hidden && !h.element('entry').hidden && !h.element('entryLock').hidden &&
      h.storage.has('sanctuary.story.door.until'));
    const entrance = h.element('entry');
    entrance.fire('mousedown', { button: 0, clientX: 100, clientY: 100 });
    entrance.fire('mouseup', { button: 0, clientX: 40, clientY: 100 });
    check('storyboard: a left mouse drag keeps the door locked', state.locked);
    entrance.fire('mousedown', { button: 0, clientX: 100, clientY: 100 });
    entrance.fire('mouseup', { button: 0, clientX: 230, clientY: 110 });
    check('storyboard: a right mouse drag unlocks the door just like touch',
      !state.locked && h.element('entryLock').hidden && !h.storage.has('sanctuary.story.door.until') &&
      Number(h.storage.get(lock)) > Date.now());
  } finally {
    h.cleanup();
  }

  const reduced = createAppHarness({ search: '?story=14&clean=1', reduceMotion: true });
  try {
    await reduced.enter();
    const reducedState = reduced.state();
    reduced.app().showFrame(8, { skipMist: true });
    reduced.app().showFrame(9, { skipMist: true });
    check('storyboard: reduced motion uses a direct cut without a filter',
      reduced.lastShow().options.fadeMs === 1 && !reduced.lastShow().options.filter &&
      reducedState.session.clips.length === 20,
      JSON.stringify(reduced.lastShow().options));
  } finally {
    reduced.cleanup();
  }
}

async function auditStoryboardNavigation() {
  const lock = 'sanctuary.door.until';
  const h = createAppHarness({ search: '?story=14&clean=1', storage: { [lock]: String(Date.now() + 3600000) } });
  try {
    await h.enter();
    const state = h.state();
    const clips = state.session.clips;
    const shown = h.showCalls.length;
    await h.wait(900);
    check('storyboard: the route never pages itself',
      state.index === 0 && h.showCalls.length === shown && !state.finaleOpen,
      String(state.index) + ' / ' + String(h.showCalls.length));
    fireSwipe(h, 640, 500);
    await h.wait(20);
    check('storyboard: swiping forward moves 1 to 2',
      state.index === 1 && h.lastShow().clip === clips[1], String(state.index));
    h.app().showFrame(18, { skipMist: true });
    fireSwipe(h, 640, 500);
    await h.wait(20);
    check('storyboard: swiping forward moves 19 to 20',
      state.index === 19 && h.lastShow().clip === clips[19] && clips[19].is_finale,
      String(state.index));
    fireSwipe(h, 640, 500);
    await h.wait(20);
    check('storyboard: the session closes after scene 20',
      state.finaleOpen === true && h.storage.has('sanctuary.story.door.until'));
  } finally {
    h.cleanup();
  }

  const back = createAppHarness({ search: '?story=14&clean=1' });
  try {
    await back.enter();
    const backState = back.state();
    back.app().showFrame(19, { skipMist: true });
    back.app().previousFrame();
    check('storyboard: swiping back moves 20 to 19',
      backState.index === 18 && back.lastShow().clip === backState.session.clips[18],
      String(backState.index));
  } finally {
    back.cleanup();
  }
}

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
    state.firstFrameReady === true);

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

  const entryMarkup = indexHtml.match(/<section class="entry" id="entry"[\s\S]*?<\/section>/);
  check('entrance: one button on the entry screen',
    entryMarkup && (entryMarkup[0].match(/<button\b/g) || []).length === 1);
  let fullscreenRequests = 0;
  const fullscreen = createAppHarness({ requestFullscreen() {
    fullscreenRequests += 1;
    return Promise.reject(new Error('Fullscreen unavailable'));
  } });
  fullscreen.element('enterBtn').fire('click');
  check('entrance: the same click requests fullscreen synchronously', fullscreenRequests === 1);
  await fullscreen.wait(20);
  check('entrance: a rejected fullscreen request still opens the session', fullscreen.state().inside);
  fullscreen.cleanup();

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
  mouseEntry.fire('mousedown', { button: 0, clientX: 195, clientY: 720 });
  mouseEntry.fire('mouseup', { button: 0, clientX: 195, clientY: 620 });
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

/* --------------------------------------- canvas 2D availability (runtime) */

function auditCanvasAvailability() {
  const missingMist = canvasHarness({ noContext: true });
  missingMist.run('mist.js');
  const missingMistApi = missingMist.sandbox.SanctuaryMist;
  missingMistApi.init({});
  const mistStarted = missingMistApi.start({});
  check('mist: no Canvas 2D means start returns false before activation',
    mistStarted === false && missingMistApi.isActive() === false && missingMist.rafCalls() === 0);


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
  const pausedShows = h.showCalls.length;
  h.app().setPaused(false);
  await h.wait(20);
  check('error pause: resuming handles the saved failure without paging',
    state.pendingFrameError === null && state.index === 10 && state.paused === false &&
    h.resumeCalls.length === resumesBefore && h.showCalls.length === pausedShows,
    String(state.index) + ' / ' + String(h.resumeCalls.length - resumesBefore) + ' / ' +
      String(h.showCalls.length - pausedShows));
  check('error pause: the failed scene stays on screen',
    Boolean(h.lastShow()) && h.lastShow().clip === state.session.clips[10],
    h.lastShow() ? h.lastShow().clip.id : 'none');
  h.app().setPaused(true);
  h.app().setPaused(false);
  await h.wait(10);
  check('error pause: an ordinary resume still resumes the player',
    h.resumeCalls.length === resumesBefore + 1 &&
    state.index === 10 && state.pendingFrameError === null);
  h.cleanup();

  const last = createAppHarness();
  await last.enter();
  last.app().showFrame(59);
  await last.wait(20);
  const lastShows = last.showCalls.length;
  last.player.onError(last.state().session.clips[59]);
  await last.wait(20);
  check('error final: a failed last clip keeps the feed on scene 60',
    last.state().index === 59 && last.state().finaleOpen === false &&
    last.showCalls.length === lastShows, String(last.state().index));
  last.cleanup();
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

async function auditSceneFive() {
  const h = makeAudioHarness();
  h.audio.unlock();
  h.audio.play(4);
  await h.wait(80);
  const cue = h.findPart('04-life-in-motion')[0];
  check('scene 5: scene 4 is sounding before the hand-off', Boolean(cue) && cue.playing === true,
    h.audio.current() + ' / ' + String(cue && cue.playing) + ' / ' + String(h.audio.snapshot().part));
  h.audio.play(5);
  await h.wait(20);
  check('scene 5: entering from 4 clears the active cue', h.audio.current() === '');
  check('scene 5: the scene 4 cue starts a 1.6 s fade',
    Boolean(h.gainForPart(12)) && h.gainForPart(12).gain.value < 0.001);
  await h.wait(1800);
  check('scene 5: the faded cue stops instead of continuing', Boolean(cue) && cue.stopCalls === 1);
  h.audio.stop(0.1);

  const fromSix = makeAudioHarness();
  fromSix.audio.unlock();
  fromSix.audio.play(6);
  await fromSix.wait(80);
  fromSix.audio.play(5);
  await fromSix.wait(20);
  check('scene 5 from scene 6 never borrows the scene 4 cue',
    fromSix.findPart('04-life-in-motion').length === 0 && fromSix.audio.current() === '');
  fromSix.audio.stop(0.1);

  const stale = makeAudioHarness({ decodeDelay: { '04-life-in-motion': 80 } });
  stale.audio.unlock();
  stale.audio.play(4);
  await stale.wait(10);
  stale.audio.play(5);
  await stale.wait(150);
  check('scene 5: a stale scene 4 load never starts after the swipe',
    stale.findPart('04-life-in-motion').length === 0 && stale.audio.current() === '');
  stale.audio.stop(0.1);
}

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
    location: { search: opts.search || '' },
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

async function auditStoryboardAudio() {
  const h = makeAudioHarness({ search: '?story=14&clean=1' });
  h.audio.unlock();
  const episodes = [
    [1, 2, 8, '03-in-this-moment'],
    [3, 4, 12, '04-life-in-motion'],
    [5, 6, 9, '04-the-long-dark'],
    [7, 9, 11, '07-a-kind-of-hope'],
    [10, 13, 10, '05-i-walk-with-ghosts'],
    [14, 16, 13, '07-never-dying'],
    [17, 19, 7, '02-undertow'],
    [20, 20, 6, '01-the-distant-sun']
  ];
  for (const [first, last, part, file] of episodes) {
    h.audio.play(first);
    await h.wait(35);
    const source = h.findPart(file)[0];
    check('storyboard audio: episode ' + first + '–' + last + ' starts its assigned looping theme',
      h.audio.part() === part && source && source.loop &&
      source.loopStart > 0 && source.loopEnd < source.buffer.duration);
    for (let scene = first + 1; scene <= last; scene += 1) h.audio.play(scene);
    h.audio.play(first);
    check('storyboard audio: episode ' + first + '–' + last + ' keeps the same source when navigating',
      h.audio.part() === part && h.findPart(file).length === 1 &&
      h.findPart(file)[0] === source && h.audio.scene() === first);
  }
  check('storyboard audio: the fog gesture does not start a production threshold cue',
    h.audio.threshold() === false);
  check('storyboard audio: rejects positions outside the 20 scenes', h.audio.play(21) === false);
}

async function auditAudioScore() {
  const h = makeAudioHarness();
  h.audio.unlock();
  h.audio.play(1);
  await h.wait(40);
  const undertow = h.findPart('02-undertow');
  check('audio score: scene 1 starts Undertow', h.audio.current() === 'part7', h.audio.current());
  check('audio score: Undertow comes from the preview folder',
    h.fetchLog.some((url) => url.indexOf('audio-preview-ys009-v1/02-undertow.webm') !== -1),
    h.fetchLog[0] || 'none');
  check('audio score: Undertow is one non-looping excerpt',
    undertow.length === 1 && undertow[0].loop === false, String(undertow.length));
  check('audio score: opening the session fetches only the first cue',
    h.fetchLog.length === 1 && h.fetchLog[0].indexOf('part2-descent') === -1,
    h.fetchLog.join(' | '));
  check('audio score: the master bus is audible', h.gains[0].gain.value > 0.2,
    String(h.gains[0].gain.value));

  h.audio.play(2);
  await h.wait(40);
  check('audio score: scene 2 is In This Moment',
    h.audio.current() === 'part8' && h.findPart('03-in-this-moment').length === 1,
    h.audio.current());
  h.audio.play(3);
  await h.wait(40);
  check('audio score: scene 3 is A Kind of Hope',
    h.audio.current() === 'part11' && h.findPart('07-a-kind-of-hope').length === 1,
    h.audio.current());
  check('audio score: scene 3 is the quieter snow state',
    h.audio.snapshot().snow === true && h.gainForPart(11).gain.value < 0.8,
    String(h.gainForPart(11).gain.value));

  const route = [
    [6, 'part6', '01-the-distant-sun'],
    [7, 'part13', '07-never-dying'],
    [8, 'part10', '05-i-walk-with-ghosts'],
    [9, 'part14', '09-first-snow'],
    [10, 'part9', '04-the-long-dark']
  ];
  h.audio.play(4);
  await h.wait(40);
  check('audio score: scene 4 starts Life in Motion',
    h.audio.current() === 'part12' && h.findPart('04-life-in-motion').length === 1,
    h.audio.current());
  const sceneFourGain = h.gainForPart(12);
  h.audio.play(5);
  await h.wait(20);
  check('audio score: scene 5 hands the scene 4 cue into silence',
    h.audio.current() === '' && sceneFourGain.gain.value < 0.001 &&
    h.audio.snapshot().playing === false,
    h.audio.current() + ' / ' + String(sceneFourGain.gain.value));
  for (const [scene, part, file] of route) {
    h.audio.play(scene);
    await h.wait(40);
    check('audio score: scene ' + scene + ' plays ' + file,
      h.audio.current() === part && h.findPart(file).length >= 1,
      h.audio.current() + ' / ' + file);
  }

  h.audio.play(17);
  await h.wait(20);
  check('audio score: leaving the snow scene restores the open tone',
    h.audio.snapshot().snow === false &&
    h.gains.filter((gain) => gain.__part === 1).pop().gain.value > 0.8,
    String(h.gains.filter((gain) => gain.__part === 1).pop().gain.value));

  h.audio.play(18);
  await h.wait(30);
  const descent = h.findPart('part2-descent');
  check('audio score: scene 18 changes to the low descent part',
    h.audio.current() === 'part2' && descent.length === 1 && descent[0].loop === true,
    h.audio.current());
  check('audio score: the old part fades before the new one enters',
    h.gains.filter((gain) => gain.__part === 1).every((gain) => gain.gain.value < 0.001));
  h.audio.play(26);
  await h.wait(30);
  check('audio score: scene 26 opens no stream',
    h.findAmbience('calm-river') === null);
  h.audio.play(27);
  await h.wait(30);
  const calm = h.findAmbience('calm-river');
  check('audio score: scene 27 adds the quiet stream only',
    Boolean(calm) && !calm.paused && calm.src.indexOf('audio-session-v2') !== -1, calm ? calm.src : 'none');
  check('audio score: the stream starts at a low level',
    Boolean(h.gainForAmbience('calm')) &&
    h.gainForAmbience('calm').gain.value > 0.01 && h.gainForAmbience('calm').gain.value < 0.2,
    h.gainForAmbience('calm') ? String(h.gainForAmbience('calm').gain.value) : 'none');
  const calmPlays = calm.playCalls;
  h.audio.play(27);
  await h.wait(10);
  check('audio score: a repeated scene 27 keeps the same stream without restarting it',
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
  check('audio score: scene 60 adds no separate ambience',
    h.findAmbience('shore-seagulls') === null);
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
  check('audio pause: resuming keeps the same part', paused.audio.current() === 'part12');
  check('audio pause: resuming continues from the stored position',
    paused.sources.length > pausedSources && resumed.offset > 1, String(resumed.offset));

  const tab = makeAudioHarness();
  tab.audio.unlock();
  tab.audio.play(6);
  await tab.wait(40);
  tab.setHidden(true);
  check('audio tab: a hidden tab pauses the score', tab.audio.snapshot().playing === false);
  tab.setHidden(false);
  await tab.wait(40);
  check('audio tab: returning to the tab resumes the score',
    tab.audio.current() === 'part6' && tab.audio.snapshot().playing === true);

  const late = makeAudioHarness({ decodeDelay: { '02-undertow': 60, 'part2-descent': 5 } });
  late.audio.unlock();
  late.audio.play(1);
  await late.wait(5);
  late.audio.play(18);
  await late.wait(90);
  check('audio late start: the superseded part never takes the sound',
    late.audio.current() === 'part2' && late.findPart('02-undertow').length === 0,
    late.audio.current() + ' / ' + String(late.findPart('02-undertow').length));

  const fallback = makeAudioHarness({ failWebm: true });
  fallback.audio.unlock();
  fallback.audio.play(1);
  await fallback.wait(60);
  const m4a = fallback.findPart('02-undertow');
  check('audio fallback: a failed WebM switches to M4A',
    fallback.audio.format() === 'm4a' && m4a.length === 1 &&
    fallback.fetchLog.some((url) => url.indexOf('02-undertow.m4a') !== -1),
    fallback.audio.format());
  check('audio fallback: the M4A part still plays', fallback.audio.current() === 'part7');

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
const NEW_AUDIO_FILES = ['04-life-in-motion', '07-never-dying', '09-first-snow'];
const NEW_AUDIO_BASE = 'https://s3.twcstorage.ru/digital-sanctuary/audio-ys012-v1/';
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
  NEW_AUDIO_FILES.forEach((name) => {
    ['webm', 'm4a'].forEach((ext) => {
      jobs.push({
        url: NEW_AUDIO_BASE + name + '.' + ext,
        size: 0,
        min: 40000,
        range: true,
        label: 'ys012 ' + name + '.' + ext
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
  check('scene audio: scene 2 is the second forest cue', lastScene() === 2, String(lastScene()));
  start(2);
  check('scene audio: 2 → 3 passes the snow scene number', lastScene() === 3, String(lastScene()));
  start(3);
  check('scene audio: scene 4 is the fourth forest cue', lastScene() === 4, String(lastScene()));
  start(4);
  check('scene audio: 4 → 5 passes the silent hand-off scene', lastScene() === 5, String(lastScene()));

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
  h.app().nextFrame();
  await h.wait(20);
  check('scene audio: the swipe past scene 60 opens the finale',
    h.state().finaleOpen === true);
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
  auditCanvasAvailability();
  await auditPlaybackResilience();
  await auditStoryboardGrade();
  await auditStallRecovery();
  await auditStallPause();
  await auditNextFrameReadiness();
  await auditThresholdFog();
  await auditNavigation();
  await auditStoryboard();
  await auditStoryboardNavigation();
  await auditEntrance();
  await auditFirstFrameContinuity();
  await auditPauseError();
  await auditSceneLifecycle();
  await auditAudioScore();
  await auditStoryboardAudio();
  await auditSceneFive();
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
