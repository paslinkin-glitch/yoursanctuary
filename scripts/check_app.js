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
const PUBLISHED = W.VIDEOS_UNIFIED_PUBLISHED;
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

const MONTAGE_REFERENCE = [
  ['S', 5], ['P', 1], ['S', 10], ['S', 29], ['S', 7], ['K', 1], ['K', 9], ['P', 2], ['P', 20], ['S', 9],
  ['S', 3], ['P', 3], ['K', 3], ['S', 4], ['P', 5], ['S', 8], ['P', 18], ['S', 14], ['P', 8], ['P', 21],
  ['P', 4], ['P', 29], ['K', 2], ['P', 16], ['P', 13], ['K', 6], ['S', 15], ['P', 22], ['P', 24], ['P', 15],
  ['S', 21], ['S', 1], ['P', 7], ['S', 16], ['P', 11], ['S', 20], ['P', 10], ['P', 25], ['S', 19], ['S', 22],
  ['P', 17], ['P', 12], ['S', 6], ['S', 27], ['K', 8], ['P', 28], ['S', 25], ['S', 26], ['S', 13], ['P', 14],
  ['P', 19], ['P', 26], ['K', 10], ['P', 6], ['K', 5], ['P', 23], ['S', 23], ['S', 11], ['S', 28], ['P', 27]
];

const K_EXPECTED = {
  1: 'px-4k-01.mp4', 2: 'px-4k-02.mp4', 3: 'px-4k-03.mp4', 5: 'px-4k-05.mp4',
  6: 'px-4k-06.mp4', 8: 'px-4k-08.mp4', 9: 'px-4k-09.mp4', 10: 'px-4k-10.mp4'
};
const K_POSITIONS = [6, 7, 13, 23, 26, 45, 53, 55];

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

const recordFor = (kind, number) => {
  if (kind === 'P') return PX.find((scene) => Number(scene.order) === number) || null;
  if (kind === 'S') return V1.find((scene) => Number(scene.order) === number) || null;
  return null;
};

check('unified: 60 scenes', Array.isArray(UNIFIED) && UNIFIED.length === 60, String(UNIFIED && UNIFIED.length));
check('unified: total mirrors the array', W.VIDEOS_UNIFIED_TOTAL === (UNIFIED && UNIFIED.length));
check('unified: ids are unique', new Set(UNIFIED.map((clip) => clip.id)).size === UNIFIED.length);
check('unified: the YS-006 montage is incomplete until the K clips arrive',
  W.VIDEOS_UNIFIED_COMPLETE === false && W.VIDEOS_UNIFIED_ACTIVE === false);
check('unified: the eight missing K sources are explicit',
  JSON.stringify(W.VIDEOS_UNIFIED_MISSING.map((item) => item.position)) === JSON.stringify(K_POSITIONS),
  (W.VIDEOS_UNIFIED_MISSING || []).map((item) => item.position).join(','));
check('unified: the published v63 order stays complete and playable',
  Array.isArray(PUBLISHED) && PUBLISHED.length === 60 && PUBLISHED.every((clip) => Boolean(clip.url) && !clip.missing));
check('unified: no silent fillFrom() padding exists', !/fillFrom/.test(read('videos-unified.js')));

const actualMontage = UNIFIED.map((clip) => [clip.sourceKind, Number(clip.sourceNumber)]);
check('unified order: the reference holds 60 distinct rows',
  MONTAGE_REFERENCE.length === 60 && new Set(MONTAGE_REFERENCE.map((row) => row.join(':'))).size === 60);
check('unified order: 60 of 60 scenes match the YS-006 reference',
  actualMontage.length === 60 && MONTAGE_REFERENCE.every((row, index) => row[0] === actualMontage[index][0] &&
    Number(row[1]) === Number(actualMontage[index][1])),
  actualMontage.map((row, index) => (MONTAGE_REFERENCE[index] &&
    row[0] === MONTAGE_REFERENCE[index][0] && Number(row[1]) === Number(MONTAGE_REFERENCE[index][1])
    ? '' : (index + 1) + ':' + row.join(''))).filter((entry) => entry).slice(0, 8).join(' '));

UNIFIED.forEach((clip, index) => {
  const order = index + 1;
  const expected = MONTAGE_REFERENCE[index];
  const label = 'unified #' + order + ' (' + expected[0] + pad2(expected[1]) + ')';
  const kind = expected[0];
  const number = Number(expected[1]);
  check(label + ': order follows the array', Number(clip.order) === order, String(clip.order));
  check(label + ': scene id follows the order', clip.id === 'u-' + pad2(order), clip.id);
  check(label + ': stage follows the order', clip.stage === stageFor(order), clip.stage + ' / ' + stageFor(order));
  check(label + ': archetype label is bilingual', Boolean(clip.stageLabel && clip.stageLabel.en && clip.stageLabel.ru), clip.id);
  if (kind === 'K') {
    check(label + ': gap marked as missing', clip.missing === true);
    check(label + ': exact archive name', clip.sourceFile === K_EXPECTED[number] && clip.sourceId === 'px-4k-' + pad2(number),
      clip.sourceFile + ' / ' + clip.sourceId);
    check(label + ': no guessed media url', !clip.url && !clip.url720 && !clip.url1080);
    return;
  }
  const sourceClip = recordFor(kind, number);
  check(label + ': source scene exists', Boolean(sourceClip), String(clip.sourceId));
  if (!sourceClip) return;
  const expectedFile = kind === 'S' ? 'sc-' + pad2(number) + '.mp4' : sourceClip.id + '.mp4';
  check(label + ': stable source file', clip.sourceFile === expectedFile, clip.sourceFile + ' / ' + expectedFile);
  check(label + ': source order is preserved', Number(clip.sourceOrder) === Number(sourceClip.order), clip.sourceOrder + ' / ' + sourceClip.order);
  check(label + ': source urls are preserved',
    clip.url720 === sourceClip.url720 && clip.url1080 === sourceClip.url1080 && clip.url === sourceClip.url,
    clip.id);
  check(label + ': not marked missing', clip.missing === false);
});

const expectedFiles = MONTAGE_REFERENCE.map((row) => {
  if (row[0] === 'K') return K_EXPECTED[row[1]];
  if (row[0] === 'S') return 'sc-' + pad2(row[1]) + '.mp4';
  const source = recordFor('P', Number(row[1]));
  return source ? source.id + '.mp4' : '';
});
check('unified order: all 60 stable archive filenames match exactly',
  JSON.stringify(UNIFIED.map((clip) => clip.sourceFile)) === JSON.stringify(expectedFiles),
  UNIFIED.map((clip, index) => (clip.sourceFile === expectedFiles[index] ? '' : (index + 1) + ':' + clip.sourceFile))
    .filter((entry) => entry).slice(0, 8).join(' '));
check('unified: the 52 resolved sources are unique',
  new Set(UNIFIED.filter((clip) => !clip.missing).map((clip) => clip.sourceFile)).size === 52);

check('unified: preview positions 2, 3, 4 are the glass forest, the snow trail and the winter dusk',
  /^px-01-/.test(UNIFIED[1].sourceFile) && UNIFIED[2].sourceFile === 'sc-10.mp4' && UNIFIED[3].sourceFile === 'sc-29.mp4',
  [UNIFIED[1], UNIFIED[2], UNIFIED[3]].map((clip) => clip.sourceFile).join(' '));
check('unified: position 12 is the ordinary rain-on-branches clip',
  /^px-03-/.test(UNIFIED[11].sourceFile) && UNIFIED[11].soundCategory === 'rain', UNIFIED[11].sourceFile);
check('unified: positions 28-29 are the sea and 30 is the interactive fog',
  /^px-22-/.test(UNIFIED[27].sourceFile) && /^px-24-/.test(UNIFIED[28].sourceFile) &&
  /^px-15-/.test(UNIFIED[29].sourceFile) && UNIFIED[29].stage === 'threshold');
check('unified: position 31 is the lake', UNIFIED[30].sourceFile === 'sc-21.mp4');
check('unified: position 41 is the blue slope and 46 the mountain walker',
  /^px-17-/.test(UNIFIED[40].sourceFile) && /^px-28-/.test(UNIFIED[45].sourceFile));
check('unified: the final frame is the after-sunset sea without gulls',
  /^px-27-/.test(UNIFIED[59].sourceFile) && !/gull|seagull/i.test(String(UNIFIED[59].title)),
  UNIFIED[59].sourceFile + ' / ' + UNIFIED[59].title);
check('unified: S08 and K06 stay on positions 16 and 26',
  UNIFIED[15].sourceFile === 'sc-08.mp4' && UNIFIED[25].sourceFile === 'px-4k-06.mp4');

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
check('audio: the six Scott Buckley recordings are declared by name',
  ['The Distant Sun', 'Intervention', 'Undertow', 'In This Moment', 'The Climb']
    .every((title) => audioSource.indexOf("'" + title + "'") !== -1));
check('audio: every credit carries author, original, CC BY 4.0 and changes',
  /author: 'Scott Buckley'/.test(audioSource) &&
  /license: 'CC BY 4\.0'/.test(audioSource) &&
  /licenseUrl: 'https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/'/.test(audioSource) &&
  /changes: 'Scene excerpt with entry and exit fades; no other edits\.'/.test(audioSource) &&
  /page: 'https:\/\/www\.scottbuckley\.com\.au\/library\//.test(audioSource));
check('audio: author pages are credits, never player urls',
  /var sources = \{\};/.test(audioSource) &&
  /window\.SANCTUARY_MUSIC_SOURCES/.test(audioSource) &&
  !/sourceFor[\s\S]{0,160}\.page/.test(audioSource));
check('audio: recordings and scene cues are separate objects',
  /var RECORDINGS = \{/.test(audioSource) && /var CUE_SHEET = \[/.test(audioSource) &&
  /function cueFor\(scene\)/.test(audioSource));
check('audio: no synthetic score or old part files remain',
  audioSource.indexOf('audio-score-v1') === -1 && audioSource.indexOf('part1-entry') === -1 &&
  audioSource.indexOf('SCORE_ROOT') === -1 && audioSource.indexOf('SCENE_PART') === -1);
check('audio: the browser format is detected before a recording is loaded',
  /function chooseFormat/.test(audioSource) && /canPlayType\(WEBM_TYPE\)/.test(audioSource));
check('audio: a WebM load failure switches to M4A',
  /preferredFormat = 'm4a'/.test(audioSource) && /return loadRecording\(letter\)/.test(audioSource));
check('audio: recordings are decoded AudioBuffers, loaded lazily',
  /createBufferSource/.test(audioSource) && /decodeAudioData/.test(audioSource) &&
  /function loadRecording/.test(audioSource) && /if \(buffers\[letter\]\) return Promise\.resolve/.test(audioSource));
check('audio: stale loads and delayed starts are cancelled',
  /AbortController/.test(audioSource) && /function abortLoads/.test(audioSource) &&
  /function cancelTimer/.test(audioSource) && /my !== token/.test(audioSource));

const cueSheetBlock = audioSource.match(/var CUE_SHEET = \[([\s\S]*?)\];/);
const cueLetters = cueSheetBlock
  ? Array.from(cueSheetBlock[1].matchAll(/'([A-F]?)'/g), (match) => match[1])
  : [];
const CUE_REFERENCE = 'ABECCCACCA' + 'ABBDDDCDDD' + 'CCCAABCDD' + '' + 'EEAAAEEAEA' +
  'AAFFFFAADE' + 'CDDDCAEEDE';
check('audio: the cue sheet keeps a header and 60 scene cues', cueLetters.length === 61,
  String(cueLetters.length));
check('audio: the 60 scene cues match the YS-006 music map',
  cueLetters.slice(1).join('') === CUE_REFERENCE,
  cueLetters.slice(1).join(''));
check('audio: every letter is a scene entry awaiting its listened timecode',
  /entry: null/.test(audioSource) && /entryPending: Boolean\(letter\)/.test(audioSource));
check('audio: 2 → 3 pauses about 0.4 s into the sparse piano',
  /3: \{ variant: 'sparse-piano', gap: 0\.4, in: 0\.8 \}/.test(audioSource));
check('audio: 45 and 46 are different F replies', /45: \{ variant: 'restrained'/.test(audioSource) &&
  /46: \{ variant: 'open'/.test(audioSource));
check('audio: 29 is the separate, strained D reply',
  /29: \{ variant: 'strained', out: 0\.8 \}/.test(audioSource));
check('audio: 30 is musical silence and 31 enters with the lake',
  /30: \{ variant: 'silence', silence: 0\.6, out: 0\.6 \}/.test(audioSource) &&
  /31: \{ variant: 'lake', in: 0\.9 \}/.test(audioSource));
check('audio: 59 hands the closing phrase to 60',
  /59: \{ variant: 'tension', out: 0\.7 \}/.test(audioSource) &&
  /60: \{ variant: 'closing', in: 0\.9 \}/.test(audioSource));
const ambienceBlock = audioSource.match(/var SCENE_AMBIENCE = \{([\s\S]*?)\};/);
const ambienceEntries = ambienceBlock
  ? Array.from(ambienceBlock[1].matchAll(/(\d+):\s*'([^']+)'/g), (match) => match[1] + ':' + match[2])
  : [];
check('audio: the only ambience entries are the stream and the surf',
  ambienceEntries.join(',') === '26:calm,27:calm,28:deep,29:deep',
  ambienceEntries.join(','));
check('audio: the final scene has no shore-seagulls',
  audioSource.indexOf('shore') === -1 && audioSource.indexOf('seagull') === -1);
check('audio: every scene change enters its own cue', /function enterCue/.test(audioSource) &&
  /activeCue\.id === cue\.id && activeScene === scene/.test(audioSource) &&
  /stopActive\(cue\.fadeOut/.test(audioSource));
check('audio: the threshold fades music and surf in about 0.6 s',
  /var THRESHOLD_FADE = 0\.6;/.test(audioSource) && /function threshold/.test(audioSource));
check('app: the audio is triggered only by the visible clip',
  /SanctuaryPlayer\.onStart = startPendingAudio/.test(appSource) &&
  /function startPendingAudio\(clip\)/.test(appSource) &&
  /task\.clip !== clip/.test(appSource) &&
  /SanctuaryAudio\.play\(task\.scene\)/.test(appSource) &&
  !/SanctuaryAudio\.play\(state\.index \+ 1\)/.test(appSource));
check('app: the pending cue is bound to the exact clip',
  /state\.audioPending = state\.muted \? null : \{[\s\S]{0,80}scene: index \+ 1,[\s\S]{0,40}clip: clip/.test(appSource));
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
  !/state\.mistPending = mistNow;[\s\S]{0,220}startPendingAudio\(\)/.test(appSource));
check('app: the incomplete montage is never activated',
  /VIDEOS_UNIFIED_ACTIVE === true/.test(appSource) &&
  /VIDEOS_UNIFIED_PUBLISHED/.test(appSource) &&
  /clips\.length !== TOTAL/.test(appSource));
check('app: the rain overlay receives both existing video elements',
  /source: rainSource/.test(appSource) && /body: rainBody/.test(appSource) &&
  /function rainBody/.test(appSource) && /player\.active\(\)/.test(appSource));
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
check('app: the rain scene is the second frame', /var RAIN_INDEX = 1;/.test(appSource));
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
check('rain: the single drop starts about 700 ms after readiness', /var AUTO_DELAY_MS = 700;/.test(rainSource));
check('rain: the drop body is asymmetric with a thin neck and heavy lower bulb',
  /function dropPath/.test(rainSource) && /bezierCurveTo/.test(rainSource) &&
  /y - r \* 2\.25/.test(rainSource) && /y \+ r \* 1\.58/.test(rainSource));
check('rain: the body refracts the visible scene-2 frame and the trail uses scene 3',
  /function bodyVideo/.test(rainSource) && /function trailVideo/.test(rainSource) &&
  /opt\.body/.test(rainSource) && /opt\.source/.test(rainSource));
check('rain: cropGap keeps the object-fit cover geometry',
  /function cropGap\(video, dx, dy, dw, dh\)/.test(rainSource) &&
  /Math\.max\(width \/ vw, height \/ vh\)/.test(rainSource) &&
  /offsetX = \(width - vw \* scale\) \/ 2/.test(rainSource));
check('rain: the persistent clearing is about a third of the screen',
  /width \/ 3/.test(rainSource) && /function openGap/.test(rainSource));
check('rain: an early tap keeps the last point and opens there when ready',
  /pendingTap = point/.test(rainSource) && /function ensurePending/.test(rainSource) &&
  /openGap\(pendingTap\)/.test(rainSource));
check('rain: the old white ovals and halos are gone',
  !/buildSprite/.test(rainSource) && !/sprite/.test(rainSource) &&
  !/createRadialGradient/.test(rainSource) && !/ellipse\(/.test(rainSource) &&
  !/getImageData/.test(rainSource));
check('rain: drawing stays local Canvas 2D and makes no requests',
  !/fetch\(/.test(rainSource) && !/XMLHttpRequest/.test(rainSource) && !/filter:/.test(rainSource));
check('rain: stop clears the pending touch and the trace',
  /window\.clearTimeout\(pendingTimer\)/.test(rainSource) &&
  /pendingTap = null/.test(rainSource) && /trail = \[\]/.test(rainSource) && /gap = null/.test(rainSource));
check('rain: reduced motion keeps the drop still', /reduceMotion/.test(rainSource) &&
  /auto\.still = true/.test(rainSource));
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
    lastOptions: null, lastTap: null, nextReadyCalls: []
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
    },
    body() {
      return { id: 'playerCurrent', readyState: 3, videoWidth: 1080, videoHeight: 1920 };
    }
  };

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
    VIDEOS_UNIFIED: UNIFIED,
    VIDEOS_UNIFIED_ACTIVE: false,
    VIDEOS_UNIFIED_PUBLISHED: PUBLISHED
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
    'rainTap: rainTap, rainSource: rainSource, rainBody: rainBody, revealRain: revealRain, ' +
    'syncRain: syncRain, startPendingAudio: startPendingAudio, suspendRuntime: suspendRuntime };\n})();'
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
  check('rain: a tap without a ready trail still fires the local response at once',
    Boolean(h.rainState.lastTap) && h.rainState.lastTap.source === null);
  check('rain: the overlay receives the visible scene-2 video as the drop body',
    typeof h.rainState.lastOptions.body === 'function' &&
    h.rainState.lastOptions.body().id === 'playerCurrent');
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
  check('rain auto: the reveal asks only for the following scene',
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

  /* Framing: one body frame for scene 2, one following frame for scene 3. */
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
  for (let frame = 0; frame < 24; frame += 1) framing.step(40);
  const moved = framingApi.snapshot();
  check('rain auto: the single drop keeps sliding down the glass',
    moved.drop && moved.drop.y > dropped.drop.y + 20 && moved.trail > 1,
    JSON.stringify(moved.drop));

  framingApi.tap(110, 420, null);
  const firstEarly = framingApi.snapshot();
  check('rain tap: the first early touch answers at once without a clearing',
    firstEarly.pending === true && firstEarly.press === true && firstEarly.gap === false,
    JSON.stringify(firstEarly.pendingAt));
  framingApi.tap(290, 430, null);
  const secondEarly = framingApi.snapshot();
  check('rain tap: two early touches keep the last point',
    secondEarly.pending === true && secondEarly.pendingAt &&
    Math.abs(secondEarly.pendingAt.x - 290) < 1 &&
    Math.abs(secondEarly.pendingAt.y - 430) < 1,
    JSON.stringify(secondEarly.pendingAt));

  lateSource = nextVideo;
  await waitMs(220);
  const opened = framingApi.snapshot();
  check('rain tap: the clearing opens at the last touch once the trail is ready',
    opened.gap === true && opened.pending === false && opened.gapWidth === 130,
    JSON.stringify({ gap: opened.gap, pending: opened.pending, width: opened.gapWidth }));

  framing.step(30);
  const draws = framing.draws().filter((entry) => entry.length === 9);
  const bodyDraws = draws.filter((entry) => entry[0] === bodyVideo);
  const trailDraws = draws.filter((entry) => entry[0] === nextVideo);
  check('rain sources: the drop body refracts the visible scene-2 frame',
    bodyDraws.length > 0 && bodyDraws.some((entry) => entry[7] > 10 && entry[8] > 10));
  check('rain sources: the trail and clearing draw the following scene-3 frame',
    trailDraws.length > 0);
  const gapDraw = trailDraws.find((entry) => Math.abs(entry[7] - 130) < 0.6);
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
  check('rain stop: the clearing, the trace and the pending touch are gone',
    framingApi.snapshot().gap === false && framingApi.snapshot().trail === 0 &&
    framingApi.snapshot().pending === false);

  const calm = canvasHarness({ reduceMotion: true });
  calm.run('rain.js');
  const calmApi = calm.sandbox.SanctuaryRain;
  calmApi.init({});
  calmApi.start({ body: () => bodyVideo, source: () => nextVideo });
  calmApi.tap(120, 420, nextVideo);
  check('rain reduced motion: a tap opens a still clearing without an animation loop',
    calmApi.snapshot().gap === true && calmApi.snapshot().reduced === true &&
    calm.rafCalls() === 0,
    String(calm.rafCalls()));
  calmApi.stop();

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
    revisitApi.snapshot().gap === false && revisitApi.snapshot().pending === false &&
    revisitApi.snapshot().drops === 0);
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
  check('rain: a tap without a ready trail stores the point and shows a local press',
    tapped === true && beforeTap.pending === false && afterTap.pending === true &&
    afterTap.press === true, JSON.stringify(afterTap.pendingAt));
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
  check('error pause: the pause reaches the audio engine',
    h.pauseCalls[h.pauseCalls.length - 1] === true);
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
  check('error pause: the resume reaches the audio engine',
    h.pauseCalls[h.pauseCalls.length - 1] === false);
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

  const durations = { A: 184, B: 212, C: 212, D: 196, E: 188, F: 176, 'calm-river': 90, 'deep-water': 90 };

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
    for (let tick = 0; tick < 16; tick += 1) await Promise.resolve();
  }

  function node() {
    return { connect() { return this; }, disconnect() {} };
  }

  function FakeAudio() {
    this._src = '';
    this._crossOrigin = '';
    this.crossOriginSet = false;
    this.preload = '';
    this.loop = false;
    this.currentTime = 0;
    this.duration = 90;
    this.paused = true;
    this.playCalls = 0;
    this.pauseCalls = 0;
    this.handlers = {};
    audios.push(this);
  }
  Object.defineProperty(FakeAudio.prototype, 'crossOrigin', {
    get() { return this._crossOrigin; },
    set(value) { this._crossOrigin = value; this.crossOriginSet = true; }
  });
  Object.defineProperty(FakeAudio.prototype, 'src', {
    get() { return this._src; },
    set(value) { this._src = value; }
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
  FakeAudio.prototype.load = function () {};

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
      const fail = opts.decodeFail ? opts.decodeFail(base, name) : false;
      scheduleTimer(() => {
        if (fail) {
          if (failed) failed(new Error('decode'));
          return;
        }
        if (done) {
          done({
            __name: name,
            duration: durations[base] || 180,
            sampleRate: 48000,
            numberOfChannels: 2
          });
        }
      }, 0);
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

  const musicSources = {};
  ['A', 'B', 'C', 'D', 'E', 'F'].forEach((letter) => {
    musicSources[letter] = {
      webm: 'https://stub.test/music/' + letter + '.webm',
      m4a: 'https://stub.test/music/' + letter + '.m4a'
    };
  });

  const sandbox = {
    console, Promise, Map, Set, Math, Number, String, Boolean, Object, Array, JSON,
    isFinite, document: doc, setTimeout: scheduleTimer, clearTimeout: unscheduleTimer,
    AbortController
  };
  sandbox.window = sandbox;
  sandbox.SANCTUARY_MUSIC_SOURCES = opts.noSources ? {} : musicSources;
  sandbox.AudioContext = Ctx;
  sandbox.Audio = FakeAudio;
  sandbox.fetch = function (url) {
    fetchLog.push(String(url));
    const name = String(url).split('/').pop();
    if (opts.failWebm && /\.webm$/.test(name)) {
      return Promise.resolve({ ok: false, status: 404, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
    }
    const base = name.replace(/\.(webm|m4a)$/, '');
    const wait = Number((opts.fetchDelay || {})[base] || 0);
    return new Promise((resolve) => {
      scheduleTimer(() => {
        resolve({
          ok: true,
          status: 200,
          arrayBuffer() {
            const block = new ArrayBuffer(16);
            block.__name = name;
            return Promise.resolve(block);
          }
        });
      }, wait);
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
    findPart: (letter) => sources.filter((item) => item.name === letter),
    active: () => sources.filter((item) => item.playing),
    findAmbience: (name) => audios.filter((item) => item.src.indexOf(name) !== -1)[0] || null,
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
  /* 1 → 2 → 3 → 2: the cello, the piano phrase, the 0.4 s pause, the phrase
     again. Every scene starts its own cue, never a continuation. */
  const h = makeAudioHarness();
  h.audio.unlock();
  h.audio.play(1);
  await h.wait(40);
  check('audio cue: scene 1 enters recording A', h.audio.current() === 'A' &&
    h.audio.snapshot().cue === 'A-01', h.audio.current() + ' / ' + h.audio.snapshot().cue);
  check('audio cue: the recording is fetched lazily from its own source',
    h.fetchLog.some((url) => /\/A\.webm$/.test(url)), h.fetchLog[0] || 'none');
  check('audio cue: the master bus is audible', h.gains[0].gain.value > 0.2,
    String(h.gains[0].gain.value));
  check('audio cue: the listening timecode is still pending',
    h.audio.snapshot().entryPending === true);

  h.audio.play(2);
  await h.wait(40);
  check('audio cue: scene 2 starts the distinguishable piano phrase B',
    h.audio.current() === 'B' && h.audio.snapshot().cue === 'B-02' &&
    h.findPart('B').length === 1, h.audio.current());
  check('audio cue: the cello is released before the piano enters',
    h.gains.filter((gain) => gain.__recording === 'A').every((gain) => gain.gain.value < 0.001));

  h.audio.play(3);
  await h.wait(80);
  check('audio cue: 2 → 3 holds a roughly 0.4 s pause before the sparse piano',
    h.audio.snapshot().cue === 'E-03' && h.findPart('E').length === 0 &&
    h.audio.snapshot().playing === false);
  await h.wait(420);
  check('audio cue: the sparse piano E enters after the pause',
    h.audio.current() === 'E' && h.findPart('E').length === 1 &&
    h.findPart('E')[0].offset === 0);

  h.audio.play(2);
  await h.wait(40);
  check('audio cue: 3 → 2 returns the same recognizable phrase B',
    h.audio.current() === 'B' && h.audio.snapshot().cue === 'B-02' &&
    h.findPart('B').length === 2 && h.findPart('B')[1].offset === 0,
    String(h.findPart('B').length));

  /* Stream ↔ sea and the separate strained D reply on 29. */
  h.audio.play(26);
  await h.wait(40);
  const calm = h.findAmbience('calm-river');
  check('audio ambience: scene 26 adds the quiet stream', Boolean(calm) && !calm.paused &&
    calm.src.indexOf('audio-session-v2') !== -1, calm ? calm.src : 'none');
  const calmPlays = calm.playCalls;
  h.audio.play(27);
  await h.wait(40);
  check('audio ambience: scene 27 keeps the same stream without restarting it',
    calm.playCalls === calmPlays);
  h.audio.play(28);
  await h.wait(40);
  const deep = h.findAmbience('deep-water');
  check('audio ambience: scene 28 moves to the deep sea', Boolean(deep) && !deep.paused,
    deep ? deep.src : 'none');
  const deepPlays = deep.playCalls;
  h.audio.play(29);
  await h.wait(40);
  check('audio ambience: scene 29 keeps the same surf without restarting it',
    deep.playCalls === deepPlays);
  check('audio cue: 29 is a separate, strained D reply',
    h.audio.snapshot().cue === 'D-29' && h.audio.snapshot().variant === 'strained' &&
    h.audio.snapshot().scene === 29);

  /* 29 → 30 → 31: silence and surf fade, then E enters with the lake. */
  const beforeThirty = h.sources.length;
  h.audio.play(30);
  await h.wait(80);
  check('audio cue: 30 is musical silence', h.audio.current() === '' &&
    h.audio.snapshot().cue === 'silence-30' && h.audio.snapshot().threshold === true);
  check('audio cue: 30 starts no new recording', h.sources.length === beforeThirty);
  await h.wait(700);
  check('audio ambience: the fog fades the stream and the surf',
    h.gainForAmbience('calm').gain.value < 0.001 && h.gainForAmbience('deep').gain.value < 0.001);
  h.audio.play(31);
  await h.wait(60);
  check('audio cue: 31 enters with E over the lake', h.audio.current() === 'E' &&
    h.audio.snapshot().cue === 'E-31' && h.audio.snapshot().threshold === false);

  /* 45 → 46: restrained F, then the open F theme. */
  h.audio.play(45);
  await h.wait(40);
  check('audio cue: 45 is the restrained F reply', h.audio.snapshot().cue === 'F-45' &&
    h.audio.snapshot().variant === 'restrained');
  h.audio.play(46);
  await h.wait(40);
  check('audio cue: 46 opens the F theme as a separate reply',
    h.audio.snapshot().cue === 'F-46' && h.audio.snapshot().variant === 'open' &&
    h.findPart('F').length === 2, String(h.findPart('F').length));

  /* 59 → 60: tension hands over to the closing E, with no gulls. */
  h.audio.play(59);
  await h.wait(40);
  check('audio cue: 59 keeps the D tension', h.audio.snapshot().cue === 'D-59' &&
    h.audio.snapshot().variant === 'tension');
  h.audio.play(60);
  await h.wait(40);
  check('audio cue: 60 closes with E', h.audio.snapshot().cue === 'E-60' &&
    h.audio.snapshot().variant === 'closing');
  check('audio cue: 60 never starts shore-seagulls',
    h.audios.every((item) => !/shore|seagull/i.test(item.src)) &&
    h.fetchLog.every((url) => !/shore|seagull/i.test(url)));

  /* Mute, pause, tab return, late loads and format fallback. */
  const mute = makeAudioHarness();
  mute.audio.unlock();
  mute.audio.play(20);
  await mute.wait(40);
  mute.audio.setMuted(true);
  check('audio mute: muting stops the recording at once',
    mute.audio.current() === '' && mute.audio.snapshot().playing === false);
  const muteFetches = mute.fetchLog.length;
  check('audio mute: a gesture while muted starts nothing',
    mute.audio.play(21) === false && mute.fetchLog.length === muteFetches);
  mute.audio.setMuted(false);
  check('audio mute: unmuting alone does not restart the cue', mute.audio.current() === '');
  mute.audio.play(21);
  await mute.wait(40);
  check('audio mute: the next explicit play follows the new scene', mute.audio.current() === 'C');

  const paused = makeAudioHarness();
  paused.audio.unlock();
  paused.audio.play(4);
  await paused.wait(40);
  paused.context().currentTime = 10;
  paused.audio.setPaused(true);
  check('audio pause: pausing stops the cue', paused.audio.snapshot().playing === false);
  const pausedSources = paused.sources.length;
  paused.audio.setPaused(false);
  await paused.wait(60);
  const resumed = paused.sources[paused.sources.length - 1];
  check('audio pause: resuming keeps the same scene cue', paused.audio.current() === 'C' &&
    paused.audio.snapshot().cue === 'C-04');
  check('audio pause: resuming continues from the stored position',
    paused.sources.length > pausedSources && resumed.offset > 1, String(resumed.offset));

  const tab = makeAudioHarness();
  tab.audio.unlock();
  tab.audio.play(5);
  await tab.wait(40);
  tab.setHidden(true);
  check('audio tab: a hidden tab pauses the cue', tab.audio.snapshot().playing === false);
  tab.setHidden(false);
  await tab.wait(60);
  check('audio tab: returning to the tab resumes the same cue',
    tab.audio.current() === 'C' && tab.audio.snapshot().playing === true);

  const late = makeAudioHarness({ virtualClock: true, fetchDelay: { A: 80, B: 5 } });
  late.audio.unlock();
  late.audio.play(1);
  await late.wait(5);
  late.audio.play(2);
  await late.wait(120);
  check('audio late start: the superseded recording never takes the sound',
    late.audio.current() === 'B' && late.findPart('A').length === 0,
    late.audio.current() + ' / ' + String(late.findPart('A').length));

  const fallback = makeAudioHarness({ failWebm: true });
  fallback.audio.unlock();
  fallback.audio.play(2);
  await fallback.wait(100);
  check('audio fallback: a failed WebM switches to M4A',
    fallback.audio.format() === 'm4a' &&
    fallback.fetchLog.some((url) => /B\.m4a$/.test(url)) &&
    fallback.audio.current() === 'B', fallback.audio.format());

  const noWebm = makeAudioHarness({ webm: false });
  noWebm.audio.unlock();
  noWebm.audio.play(2);
  await noWebm.wait(100);
  check('audio format: a browser without WebM loads M4A only',
    noWebm.audio.format() === 'm4a' && noWebm.fetchLog.every((url) => /\.m4a$/.test(url)));

  const silent = makeAudioHarness({ noSources: true });
  silent.audio.unlock();
  silent.audio.play(1);
  await silent.wait(40);
  check('audio delivery: without licensed sources the cue stays silent',
    silent.fetchLog.length === 0 && silent.audio.snapshot().playing === false &&
    silent.audio.snapshot().recording === 'A');
  check('audio delivery: the credits are ready even before the files',
    silent.audio.credits().length === 6 &&
    silent.audio.credits().every((item) => item.license === 'CC BY 4.0' &&
      item.author === 'Scott Buckley' && item.original.indexOf('scottbuckley.com.au') !== -1));

  [h, mute, paused, tab, late, fallback, noWebm, silent].forEach((item) => {
    try { item.audio.stop(0.1); } catch (_) {}
  });
}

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

const AMBIENCE_FILES = ['calm-river', 'deep-water'];
const AMBIENCE_BASE = 'https://s3.twcstorage.ru/digital-sanctuary/audio-session-v2/';

async function onlineAudit() {
  const jobs = [];
  /* Only the published order has playable URLs; the YS-006 montage still has
     eight declared K gaps and must not be probed as if it were complete. */
  PUBLISHED.forEach((clip) => {
    jobs.push({ url: clip.url720, size: clip.size720, label: '720 ' + clip.sourceId });
    jobs.push({ url: clip.url1080, size: clip.size, label: '1080 ' + clip.sourceId });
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

  const beforeRepeat = h.audioCalls.length;
  h.player.onStart(clips[2]);
  check('scene audio: a repeated onStart of the same clip does not restart the cue',
    h.audioCalls.length === beforeRepeat, String(h.audioCalls.length - beforeRepeat));

  h.app().previousFrame();
  h.player.onStart(clips[1]);
  check('scene audio: a backward swipe returns the target scene cue',
    state.index === 1 && lastScene() === 2, String(state.index) + ' / ' + String(lastScene()));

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
  auditCanvasAvailability();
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
