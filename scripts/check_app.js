'use strict';

/*
 * Yoursanctuary — headless audit for the current shell.
 * node scripts/check_app.js [--online]
 *
 * Static: scene catalogues, the unified 60-scene registry, the service worker
 * shell, version markers, local paths, DOM ids and font files.
 * Online (optional): every 720p/1080p clip and the four session audio layers
 * answer with HTTP 200 and a non-empty body.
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
check('unified: scene 10 is the PEXELS rain on branches',
  /^px-03-/.test(String(UNIFIED[9].sourceId)) && Number(UNIFIED[9].sourceOrder) === 3 && UNIFIED[9].soundCategory === 'rain',
  UNIFIED[9].sourceId + ' / ' + UNIFIED[9].soundCategory);
check('unified: the swapped scenes keep distinct media', UNIFIED[2].url720 !== UNIFIED[9].url720);
check('unified: first six scenes are the entry', UNIFIED.slice(0, 6).every((clip) => clip.stage === 'entry'));
check('unified: last six scenes are the horizon', UNIFIED.slice(54).every((clip) => clip.stage === 'horizon'));
check('unified: every V1 scene is used once', usedBySource.v1.size === 30 && [...v1Numbers].every((n) => usedBySource.v1.has(n)));
check('unified: every PEXELS scene is used once', usedBySource.pexels.size === 30 && [...pxNumbers].every((n) => usedBySource.pexels.has(n)));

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
check('audio: four CC0 session layers are declared',
  ['forest-wind', 'deep-water', 'calm-river', 'shore-seagulls']
    .every((name) => audioSource.indexOf("'" + name + "'") !== -1));
check('audio: layers are published from the S3 session folder',
  /AUDIO_ROOT = 'https:\/\/s3\.twcstorage\.ru\/digital-sanctuary\/audio-session-v2\/'/.test(audioSource));
check('audio: no local audio assets are referenced', audioSource.indexOf('assets/audio') === -1);
check('audio: the browser format is detected before a stream is built',
  /function chooseFormat/.test(audioSource) && /canPlayType\(WEBM_TYPE\)/.test(audioSource));
check('audio: crossOrigin is set before src',
  audioSource.indexOf("el.crossOrigin = 'anonymous'") !== -1 &&
  audioSource.indexOf("el.src = AUDIO_ROOT") > audioSource.indexOf("el.crossOrigin = 'anonymous'"));
check('audio: a WebM error falls back to M4A',
  /addEventListener\('error'/.test(audioSource) && /function onMediaError/.test(audioSource) &&
  audioSource.indexOf("stream.name + '.m4a'") !== -1);
check('audio: the layer follows the session stage', /STAGE_TRACK/.test(audioSource) && /threshold: 'threshold'/.test(audioSource));
check('app: the layer is chosen by stage', /SanctuaryAudio\.play\(clip\.stage/.test(appSource) &&
  !/SanctuaryAudio\.play\(clip\.soundCategory/.test(appSource));

const LAYER_BY_STAGE = {
  entry: 'forest', shadow: 'forest', abyss: 'abyss', threshold: 'threshold',
  awakening: 'calm', integration: 'calm', path: 'shore', horizon: 'shore'
};
const expectedLayers = UNIFIED.map((clip, index) => {
  if (index <= 16) return 'forest';
  if (index <= 28) return 'abyss';
  if (index === 29) return 'threshold';
  if (index <= 45) return 'calm';
  return 'shore';
});
check('audio: the 60 scenes map to the four session layers',
  UNIFIED.every((clip, index) => LAYER_BY_STAGE[clip.stage] === expectedLayers[index]) &&
  UNIFIED[29].stage === 'threshold', UNIFIED[29].stage);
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
  /SanctuaryRain\.tap\(x, y, spare \|\| null\)/.test(appSource));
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
      ellipse() {}, drawImage() {}, save() {}, restore() {},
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
  const resumeCalls = [];
  const mistState = { startCalls: 0, active: false, lastOptions: null };
  const rainState = {
    startCalls: 0, stopCalls: 0, tapCalls: 0, active: false,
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

  const storage = new Map();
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
    play(stage, index) {
      audioCalls.push([stage, index]);
    },
    warm() {
      return true;
    },
    setPaused() {},
    setHold() {},
    setDepth() {},
    stop() {},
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
    'setPaused: setPaused, resumeRuntime: resumeRuntime };\n})();'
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
      drawImage() {},
      beginPath() {},
      ellipse() {},
      fill() {},
      stroke() {},
      moveTo() {},
      lineTo() {},
      save() {},
      restore() {},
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
    performance: { now: () => Date.now() },
    matchMedia: () => ({ matches: Boolean(opts.reduceMotion), addEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame() {
      rafCalls += 1;
      return 1;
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

/* ------------------------------------------------- audio layers (runtime) */

/* Four long recordings replace the old eight-second loops. The fake Web Audio
 * graph and fake <audio> elements keep the audit offline: no media is fetched
 * or decoded. The harness checks the stage-to-layer map, the in-layer swipe,
 * the abyss duck on the threshold, the 29 → 30 → 31 and 31 → 30 → 31 paths,
 * mute, pause, tab return and stale-start cancellation. */

function makeAudioHarness(options) {
  const opts = options || {};
  const audioParam = (value) => ({
    value,
    setValueAtTime(next) { this.value = next; },
    linearRampToValueAtTime(next) { this.value = next; },
    exponentialRampToValueAtTime(next) { this.value = next; },
    cancelScheduledValues() {}
  });
  const audios = [];
  const gains = [];
  const listeners = {};
  let context = null;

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
    this.duration = 120;
    this.paused = true;
    this.volume = 1;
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
  FakeAudio.prototype.load = function () {
    this.loadCalls += 1;
  };
  function Ctx() {
    context = this;
    this.state = opts.startRunning ? 'running' : 'suspended';
    this.currentTime = 0;
    this.sampleRate = 44100;
    this.destination = node();
    this.createGain = () => {
      const created = Object.assign(node(), { gain: audioParam(1) });
      gains.push(created);
      return created;
    };
    this.createMediaElementSource = () => node();
    this.createBufferSource = () => Object.assign(node(), { start() {}, stop() {}, buffer: null });
    this.createBuffer = () => ({ duration: 0 });
    this.resume = () => {
      const self = this;
      return new Promise((resolve) => {
        setTimeout(() => {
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
    setTimeout, clearTimeout
  };
  sandbox.window = sandbox;
  sandbox.AudioContext = Ctx;
  sandbox.Audio = FakeAudio;
  vm.createContext(sandbox);
  vm.runInContext(read('audio.js'), sandbox, { filename: 'audio.js' });

  return {
    audio: sandbox.window.SanctuaryAudio,
    audios,
    gains,
    context: () => context,
    find: (file) => audios.filter((item) => item.src.indexOf(file) !== -1)[0] || null,
    gainOf: (item) => gains[audios.indexOf(item) + 1] || null,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    setHidden(value) {
      doc.hidden = value;
      (listeners.visibilitychange || []).forEach((handler) => handler());
    }
  };
}

async function auditAudioActivation() {
  const h = makeAudioHarness();
  const audio = h.audio;

  audio.unlock();
  audio.play('entry', 0);
  await h.wait(40);
  const forest = h.find('forest-wind');
  check('audio layer: the entry stage starts the forest', audio.current() === 'forest', audio.current());
  check('audio layer: the forest element is playing', Boolean(forest) && !forest.paused);
  check('audio format: WebM/Opus is chosen when supported', /\.webm$/.test(forest.src), forest.src);
  check('audio format: the stream comes from the S3 v2 folder', forest.src.indexOf('audio-session-v2') !== -1);
  check('audio format: crossOrigin precedes src', forest.crossOrigin === 'anonymous' && forest.srcBeforeCross === 0,
    String(forest.srcBeforeCross));
  check('audio format: only the selected format is loaded',
    h.audios.every((item) => /\.webm$/.test(item.src)) && h.audios.length === 1);
  check('audio layer: the master bus is audible', Boolean(h.gains[0]) && h.gains[0].gain.value > 0.2,
    String(h.gains[0] && h.gains[0].gain.value));

  const forestPlays = forest.playCalls;
  const forestTime = forest.currentTime;
  audio.play('shadow', 1);
  check('audio layer: a swipe inside a layer does not restart it',
    audio.current() === 'forest' && forest.playCalls === forestPlays && forest.currentTime === forestTime);

  audio.play('abyss', 17);
  await h.wait(20);
  const water = h.find('deep-water');
  check('audio layer: the abyss stage starts the water', audio.current() === 'abyss', audio.current());
  check('audio layer: the abyss element is playing', Boolean(water) && !water.paused);
  check('audio layer: the forest fades out at the layer edge',
    Math.abs(h.gainOf(forest).gain.value) < 0.001, String(h.gainOf(forest).gain.value));

  const waterPlays = water.playCalls;
  const waterTime = water.currentTime;
  audio.play('threshold', 29);
  await h.wait(20);
  check('audio layer: the threshold keeps the abyss water', audio.current() === 'threshold', audio.current());
  check('audio layer: the threshold does not restart the water',
    water.playCalls === waterPlays && water.currentTime === waterTime);
  check('audio layer: the threshold ducks the water nearly silent',
    Math.abs(h.gainOf(water).gain.value - 0.035) < 0.0005, String(h.gainOf(water).gain.value));

  audio.setDepth(0.45);
  audio.setDepth(1);
  audio.play('threshold', 29);
  check('audio layer: mist clearing keeps the threshold duck',
    audio.current() === 'threshold' && water.playCalls === waterPlays &&
    Math.abs(h.gainOf(water).gain.value - 0.035) < 0.0005);

  audio.play('awakening', 30);
  await h.wait(20);
  const calm = h.find('calm-river');
  check('audio layer: the awakening stage starts the calm water', audio.current() === 'calm', audio.current());
  check('audio layer: calm water plays at the 31st scene', Boolean(calm) && !calm.paused);
  check('audio layer: the abyss water is gone behind calm water',
    Math.abs(h.gainOf(water).gain.value) < 0.001, String(h.gainOf(water).gain.value));

  audio.play('threshold', 29);
  await h.wait(20);
  check('audio layer: 31 → 30 returns to the ducked abyss',
    audio.current() === 'threshold' && Math.abs(h.gainOf(water).gain.value - 0.035) < 0.0005);
  check('audio layer: 31 → 30 fades calm water out',
    Math.abs(h.gainOf(calm).gain.value) < 0.001, String(h.gainOf(calm).gain.value));

  audio.play('awakening', 30);
  await h.wait(20);
  check('audio layer: 30 → 31 brings calm water back',
    audio.current() === 'calm' && !calm.paused && Math.abs(h.gainOf(water).gain.value) < 0.001);

  audio.play('horizon', 59);
  await h.wait(20);
  const shore = h.find('shore-seagulls');
  check('audio layer: the horizon stage starts the shore', audio.current() === 'shore', audio.current());
  check('audio layer: the shore element is playing', Boolean(shore) && !shore.paused);

  audio.stop();
  await h.wait(30);
  check('audio layer: the end stops the session track', audio.current() === '');
  check('audio layer: the end fades every layer out',
    h.audios.every((item) => Math.abs(h.gainOf(item).gain.value) < 0.001));

  audio.play('awakening', 30);
  await h.wait(20);
  check('audio layer: playback can restart after the end', audio.current() === 'calm' && !calm.paused);

  const late = makeAudioHarness({ resumeDelay: 10 });
  late.audio.unlock();
  late.audio.play('entry', 0);
  late.audio.stop(0.2);
  await late.wait(350);
  check('audio late start: mute before activation starts nothing',
    late.audio.current() === '' &&
    late.audios.every((item) => item.paused && Math.abs(late.gainOf(item).gain.value) < 0.001));

  const fast = makeAudioHarness({ resumeDelay: 10 });
  fast.audio.unlock();
  fast.audio.play('entry', 0);
  fast.audio.play('horizon', 59);
  await fast.wait(70);
  const skipped = fast.find('forest-wind');
  check('audio fast swipe: only the latest layer is audible', fast.audio.current() === 'shore', fast.audio.current());
  check('audio fast swipe: the superseded layer stays silent',
    !skipped || Math.abs(fast.gainOf(skipped).gain.value) < 0.001);

  const tab = makeAudioHarness();
  tab.audio.unlock();
  tab.audio.play('awakening', 30);
  await tab.wait(40);
  const tabCalm = tab.find('calm-river');
  tab.setHidden(true);
  await tab.wait(420);
  check('audio tab: a hidden tab pauses the layer', tabCalm.paused);
  tab.setHidden(false);
  await tab.wait(30);
  check('audio tab: returning to the tab resumes the layer', !tabCalm.paused);
  tab.audio.setPaused(true);
  await tab.wait(420);
  check('audio pause: the pause control stops the layer', tabCalm.paused);
  tab.audio.setPaused(false);
  await tab.wait(30);
  check('audio pause: the pause control resumes the layer', !tabCalm.paused && tab.audio.current() === 'calm');

  const fallbackH = makeAudioHarness();
  fallbackH.audio.unlock();
  fallbackH.audio.play('entry', 0);
  await fallbackH.wait(40);
  const fallbackForest = fallbackH.find('forest-wind');
  const audiosBefore = fallbackH.audios.length;
  check('audio fallback: WebM plays first', /\.webm$/.test(fallbackForest.src));
  (fallbackForest.handlers.error || []).forEach((handler) => handler());
  check('audio fallback: a WebM error switches to M4A', /\.m4a$/.test(fallbackForest.src), fallbackForest.src);
  check('audio fallback: the same element is reused', fallbackH.audios.length === audiosBefore);
  check('audio fallback: the M4A fallback keeps crossOrigin', fallbackForest.crossOrigin === 'anonymous' &&
    fallbackForest.srcBeforeCross === 0);
  check('audio fallback: the fallback is reloaded and playing',
    fallbackForest.loadCalls > 0 && !fallbackForest.paused);
  const fallbackEvents = fallbackForest.handlers.error || [];
  fallbackEvents.forEach((handler) => handler());
  check('audio fallback: a second error does not loop', /\.m4a$/.test(fallbackForest.src));

  const m4aH = makeAudioHarness({ webm: false });
  m4aH.audio.unlock();
  m4aH.audio.play('entry', 0);
  await m4aH.wait(40);
  const m4aForest = m4aH.find('forest-wind');
  check('audio format: browsers without WebM load M4A only', Boolean(m4aForest) && /\.m4a$/.test(m4aForest.src),
    m4aForest && m4aForest.src);
  check('audio format: the M4A-only stream sets crossOrigin first',
    Boolean(m4aForest) && m4aForest.crossOrigin === 'anonymous' && m4aForest.srcBeforeCross === 0);

  try { tab.audio.stop(); } catch (_) {}
  try { fast.audio.stop(); } catch (_) {}
  try { late.audio.stop(); } catch (_) {}
  try { audio.stop(); } catch (_) {}
}

/* -------------------------------------------------------------------- online */

async function head(url) {
  const response = await fetch(url, { method: 'HEAD', redirect: 'follow' });
  return {
    status: response.status,
    length: Number(response.headers.get('content-length') || 0),
    type: response.headers.get('content-type') || ''
  };
}

async function onlineAudit() {
  const jobs = [];
  UNIFIED.forEach((clip) => {
    jobs.push({ url: clip.url720, size: clip.size720, label: '720 ' + clip.sourceId });
    jobs.push({ url: clip.url1080, size: clip.size, label: '1080 ' + clip.sourceId });
  });
  ['forest-wind', 'deep-water', 'calm-river', 'shore-seagulls'].forEach((name) => {
    ['webm', 'm4a'].forEach((ext) => {
      jobs.push({
        url: 'https://s3.twcstorage.ru/digital-sanctuary/audio-session-v2/' + name + '.' + ext,
        size: 0,
        label: 'audio ' + name + '.' + ext
      });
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
        results.push({ job, result });
      } catch (error) {
        const cause = error && error.cause ? String(error.cause.code || error.cause.message || error.cause) : '';
        results.push({ job, error: error.message + (cause ? ' / ' + cause : '') });
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));

  results.forEach(({ job, result, error }) => {
    if (error) {
      check('online: ' + job.label + ' responds', false, error);
      return;
    }
    check('online: ' + job.label + ' is 200', result.status === 200, String(result.status));
    check('online: ' + job.label + ' is media', /^(?:video|audio)\//.test(result.type), result.type);
    if (job.size) check('online: ' + job.label + ' size matches', result.length === job.size, result.length + ' / ' + job.size);
    else check('online: ' + job.label + ' is not empty', result.length > 10000, String(result.length));
  });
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
  await auditPauseError();
  await auditAudioActivation();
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
