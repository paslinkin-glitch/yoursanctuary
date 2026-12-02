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
check('unified: first six scenes are the entry', UNIFIED.slice(0, 6).every((clip) => clip.stage === 'entry'));
check('unified: last six scenes are the horizon', UNIFIED.slice(54).every((clip) => clip.stage === 'horizon'));
check('unified: every V1 scene is used once', usedBySource.v1.size === 30 && [...v1Numbers].every((n) => usedBySource.v1.has(n)));
check('unified: every PEXELS scene is used once', usedBySource.pexels.size === 30 && [...pxNumbers].every((n) => usedBySource.pexels.has(n)));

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
        results.push({ job, error: error.message });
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
