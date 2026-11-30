'use strict';

/*
 * Yoursanctuary v27 — pre-release audit.
 * node scripts/check_v27.js [--online]
 *
 * Static: catalogs, 15-track audio registry, fullscreen button, HUD copy,
 * service-worker shell, fonts, cloud builder and workflow.
 * Runtime: entrance, fullscreen toggle (desktop + iOS hint), PEXELS double tap,
 * pause/mute, the 15th-frame mist exit, finale and RU copy.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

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

function loadGlobal(file, key) {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(read(file), sandbox);
  return sandbox.window[key];
}

/* ------------------------------------------------------------------ catalogs */

const V1 = loadGlobal('videos-data.js', 'VIDEOS_DATA');
const PX = loadGlobal('videos-pexels.js', 'VIDEOS_PEXELS_DATA');
const PX_JSON = JSON.parse(read('videos-pexels.json'));
const V1_JSON = JSON.parse(read('videos.json'));
const CATEGORIES = ['rain', 'fog', 'water', 'road', 'space'];

check('V1: 30 scenes', V1.length === 30, String(V1.length));
check('PEXELS: 30 scenes', PX.length === 30, String(PX.length));
check('PEXELS: js and json catalogs are identical', JSON.stringify(PX) === JSON.stringify(PX_JSON));
check('V1: videos.json mirrors videos-data.js', JSON.stringify(V1_JSON) === JSON.stringify(V1));
check('V1: strict order 1 → 30', V1.every((clip, index) => clip.order === index + 1));
check('PEXELS: strict order 01 → 30', PX.every((clip, index) => clip.order === index + 1));
check('V1: unique ids', new Set(V1.map((clip) => clip.id)).size === V1.length);
check('PEXELS: unique ids', new Set(PX.map((clip) => clip.id)).size === PX.length);
check('mist: frame 15 is a fog/rain scene in V1', ['fog', 'rain'].indexOf(V1[14].soundCategory) !== -1, V1[14].soundCategory);
check('mist: frame 15 is a fog/rain scene in PEXELS', ['fog', 'rain'].indexOf(PX[14].soundCategory) !== -1, PX[14].soundCategory);

for (const [label, clips] of [['V1', V1], ['PEXELS', PX]]) {
  clips.forEach((clip, index) => {
    check(`${label} #${index + 1}: known sound category`, CATEGORIES.indexOf(clip.soundCategory) !== -1, String(clip.soundCategory));
    check(`${label} #${index + 1}: has both captions`, Boolean(clip.caption_en && clip.caption_ru), clip.id);
    check(`${label} #${index + 1}: has a playable url`, Boolean(clip.url || clip.url720 || clip.url1080), clip.id);
  });
}

/* -------------------------------------------------------------------- audio */

const audioSrc = read('audio.js');
const liveBlock = audioSrc.match(/var LIVE_AUDIO_TRACKS = \[([\s\S]*?)\];/);
const TRACKS = liveBlock ? Array.from(liveBlock[1].matchAll(/'(tp-\d{2})'/g), (m) => m[1]) : [];
const EXPECTED_TRACKS = Array.from({ length: 15 }, (_, index) => `tp-${String(index + 1).padStart(2, '0')}`);

function constant(name) {
  const m = audioSrc.match(new RegExp('var ' + name + '\\s*=\\s*(-?[0-9.]+)'));
  return m ? Number(m[1]) : NaN;
}

function pool(name) {
  const m = audioSrc.match(new RegExp(name + '\\s*=\\s*\\[([^\\]]*)\\]'));
  return m ? Array.from(m[1].matchAll(/'(tp-\d{2})'/g), (row) => row[1]) : [];
}

check('audio: registry is exactly tp-01 … tp-15', JSON.stringify(TRACKS) === JSON.stringify(EXPECTED_TRACKS), TRACKS.join(','));
check('audio: STORAGE points at audio-tp15/', /'https:\/\/s3\.' \+ BUCKET \+ '\/digital-sanctuary\/audio-tp15\/'/.test(audioSrc));
check('audio: cache query is v27', /var CACHE_QUERY = '\?v=27';/.test(audioSrc));
check('audio: MUSIC_GAIN = 0.26', constant('MUSIC_GAIN') === 0.26, String(constant('MUSIC_GAIN')));
check('audio: HIGHPASS_HZ = 180', constant('HIGHPASS_HZ') === 180, String(constant('HIGHPASS_HZ')));
check('audio: HIGHPASS_Q = 0.75', constant('HIGHPASS_Q') === 0.75, String(constant('HIGHPASS_Q')));
check('audio: SAME_CATEGORY_LIMIT = 3', constant('SAME_CATEGORY_LIMIT') === 3);
check('audio: ANTI_REPEAT = 12', constant('ANTI_REPEAT') === 12, String(constant('ANTI_REPEAT')));
check('audio: fade out 750 ms', constant('FADE_OUT_SECONDS') === 0.75);
check('audio: fade in 850 ms', constant('FADE_IN_SECONDS') === 0.85);

const TWILIGHT = ['tp-01', 'tp-02', 'tp-03', 'tp-04'];
const ABYSS = ['tp-05', 'tp-06', 'tp-07', 'tp-08'];
const STILLNESS = ['tp-09', 'tp-10', 'tp-11', 'tp-12'];
const HORIZON = ['tp-13', 'tp-14', 'tp-15'];
check('audio: shadow/fog/rain pool is tp-01…04',
  JSON.stringify(pool('TWILIGHT')) === JSON.stringify(TWILIGHT), pool('TWILIGHT').join(','));
check('audio: trickster_abyss/water pool is tp-05…08',
  JSON.stringify(pool('ABYSS')) === JSON.stringify(ABYSS), pool('ABYSS').join(','));
check('audio: calm pool is tp-09…12',
  JSON.stringify(pool('STILLNESS')) === JSON.stringify(STILLNESS), pool('STILLNESS').join(','));
check('audio: path/road/space pool is tp-13…15',
  JSON.stringify(pool('HORIZON')) === JSON.stringify(HORIZON), pool('HORIZON').join(','));
for (const category of ['shadow', 'fog', 'rain', 'trickster_abyss', 'water', 'calm', 'path', 'road', 'space']) {
  check('audio: CATEGORY_POOLS.' + category + ' is wired', new RegExp(category + ':\\s*(TWILIGHT|ABYSS|STILLNESS|HORIZON)').test(audioSrc));
}

check('audio: setPaused is exported', /setPaused: setPaused/.test(audioSrc) && /function setPaused\(value\)/.test(audioSrc));
check('audio: pause() sets the UI pause flag', /function pause\(\)[\s\S]*?uiPaused = true/.test(audioSrc));
check('audio: resume() clears the UI pause flag', /function resume\(\)[\s\S]*?uiPaused = false/.test(audioSrc));
check('audio: suspended and interrupted contexts recover', (audioSrc.match(/'interrupted'/g) || []).length >= 5);
check('audio: every envelope is exponential', /exponentialRampToValueAtTime/.test(audioSrc) && !/linearRampToValueAtTime/.test(audioSrc));
check('audio: no <audio> element', !/<audio/i.test(audioSrc));
check('audio: no createMediaElementSource', !/createMediaElementSource/.test(audioSrc));
check('audio: no oscillator', !/createOscillator/.test(audioSrc));
check('audio: no compressor', !/DynamicsCompressor/.test(audioSrc));
check('audio: no background prefetch', !/prefetch|warmNext/i.test(audioSrc));
check('audio: no legacy track ids in the registry', !/'(fog|rain|water|road|space|city|fire|people)-\d+'/.test(liveBlock ? liveBlock[1] : ''));

/* --------------------------------------------------------------------- html */

const html = read('index.html');
const appSrc = read('app.js');
const css = read('style.css');
const swSrc = read('sw.js');
const manifest = JSON.parse(read('manifest.json'));
const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), (m) => m[1]);
const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);

check('html: no duplicate ids', duplicateIds.length === 0, duplicateIds.join(','));
check('html: viewport-fit=cover', /name="viewport"[^>]*viewport-fit=cover/.test(html));
check('html: manifest is relative', /rel="manifest" href="\.\/manifest\.json\?v=27"/.test(html));
check('html: every shell asset carries ?v=27', (html.match(/\?v=27/g) || []).length >= 9, String((html.match(/\?v=27/g) || []).length));
check('html: no stale version query', !/\?v=(?!27)\d+/.test(html));
check('html: fullscreen button keeps #installBtn', /<button class="entry-fullscreen" id="installBtn"[^>]*>FULL SCREEN<\/button>/.test(html));
check('html: fullscreen button sits above the presence counter', html.indexOf('id="installBtn"') < html.indexOf('id="entryFooter"'));
check('html: no install PWA copy', !/INSTALL APP|Install app|Установить приложение|Open in the browser|Add to Home Screen/i.test(html));
check('html: install sheet and browser link removed', !/installSheet|iosBrowserLink|installed/.test(html));
check('html: iOS sheet is a single hint line', /id="iosSheet"[\s\S]*?class="ios-sheet-step"[^>]*>[^<]+<\/p>[\s\S]*?<\/div>/.test(html) && !/ios-sheet-title|ios-sheet-link/.test(html));
check('html: initial HUD copy is the twilight drone', /AUDIO • VELVET TWILIGHT DRONE/.test(html));
check('html: all six scripts are v27', (html.match(/<script src="\.\/[^"]+\?v=27"><\/script>/g) || []).length === 6);

check('manifest: display fullscreen', manifest.display === 'fullscreen', manifest.display);
check('manifest: display_override [fullscreen, standalone]', JSON.stringify(manifest.display_override) === JSON.stringify(['fullscreen', 'standalone']));
check('manifest: relative start_url and scope', manifest.start_url === './?app=1' && manifest.scope === './');

/* ---------------------------------------------------------------------- css */

check('css: fullscreen button styled', /\.entry-fullscreen\s*\{[\s\S]*?letter-spacing/.test(css));
check('css: active fullscreen state styled', /\.entry-fullscreen\[aria-pressed="true"\]/.test(css));
check('css: install and installed styles removed', !/\.entry-install|\.installed/.test(css));
check('css: iOS sheet is compact', /\.ios-sheet\s*\{[\s\S]*?max-width: 23rem/.test(css));
check('css: equalizer bars animate', /@keyframes[^{]*eq/i.test(css) && /\.eq-bars > span|\.eq-bars span/.test(css));
check('css: compass reticle animates', /\.reticle-ring/.test(css) && /animation:/.test(css));
check('css: hold button has paused state', /\.stage-hold-hint\.is-paused/.test(css));
check('css: finale keeps the live frame visible', /\.finale\s*\{[\s\S]*?backdrop-filter: blur/.test(css));
check('css: finale paper card hosts the firs', /\.finale-paper-card/.test(css) && /finale-card-title/.test(css));
check('css: safe-area pads the lightbox', /\.lightbox[\s\S]*?safe-area-inset-right/.test(css));
check('css: fonts kept to latin + cyrillic', !/U\+1EA0/.test(css) && !/U\+1F00/.test(css) && !/U\+0370/.test(css));
check('css: no stale version query', !/\?v=(?!27)\d+/.test(css));

const fontRefs = Array.from(css.matchAll(/url\((\.\/fonts\/[^)]+)\)/g), (m) => m[1]);
const fontFiles = fs.readdirSync(path.join(ROOT, 'fonts'));
check('fonts: 28 subsets referenced', fontRefs.length === 28, String(fontRefs.length));
check('fonts: 28 woff2 files on disk', fontFiles.length === 28, String(fontFiles.length));
check('fonts: every referenced file exists', fontRefs.every((ref) => fs.existsSync(path.join(ROOT, ref.slice(2)))));

/* ---------------------------------------------------------------------- app */

check('app: EN fullscreen copy', /fullscreen: 'FULL SCREEN'/.test(appSrc) && /fullscreenExit: 'EXIT FULL SCREEN'/.test(appSrc));
check('app: RU fullscreen copy', /fullscreen: 'ПОЛНЫЙ ЭКРАН'/.test(appSrc) && /fullscreenExit: 'ВЫЙТИ ИЗ ПОЛНОГО ЭКРАНА'/.test(appSrc));
check('app: exact iOS hint EN', /In Safari tap “Aa” in the address bar → “Hide Toolbar”/.test(appSrc));
check('app: exact iOS hint RU', /В Safari нажмите «Aa» в адресной строке → «Скрыть панель инструментов»/.test(appSrc));
check('app: toggle uses the Fullscreen API and webkit fallback', /function supportsFullscreen\(\)/.test(appSrc) && /webkitRequestFullscreen/.test(appSrc) && /exitFullscreen/.test(appSrc));
check('app: iOS branch scrolls the address bar away', /function showIosFullscreenHint\(\)[\s\S]*?scrollTo\(0, 1\)/.test(appSrc));
check('app: fullscreenchange keeps the label in sync', /fullscreenchange/.test(appSrc) && /webkitfullscreenchange/.test(appSrc) && /function renderFullscreenLabel/.test(appSrc));
check('app: enter() still requests fullscreen', /function enter\(\)[\s\S]*?requestFullscreen\(\)/.test(appSrc));
check('app: fullscreen button is bound at boot', /bindFullscreen\(\)/.test(appSrc) && /on\(el\.fullscreenBtn, 'click', toggleFullscreen\)/.test(appSrc));
check('app: no install prompt logic', !/beforeinstallprompt|appinstalled|installPrompt|installKind|promptInstall|updateInstallVisibility/.test(appSrc));
check('app: pause delegates to SanctuaryAudio.setPaused', /window\.SanctuaryAudio\.setPaused\(true\)/.test(appSrc) && /window\.SanctuaryAudio\.setPaused\(false\)/.test(appSrc));

const STAGE_COPY = {
  shadow: ['AUDIO • VELVET TWILIGHT DRONE', 'ЗВУК • БАРХАТНЫЙ СУМЕРЕЧНЫЙ ЭМБИЕНТ'],
  fog: ['AUDIO • VELVET TWILIGHT DRONE', 'ЗВУК • БАРХАТНЫЙ СУМЕРЕЧНЫЙ ЭМБИЕНТ'],
  rain: ['AUDIO • VELVET TWILIGHT DRONE', 'ЗВУК • БАРХАТНЫЙ СУМЕРЕЧНЫЙ ЭМБИЕНТ'],
  trickster_abyss: ['AUDIO • DEEP CURRENT SYNTHESIS', 'ЗВУК • ГЛУБОКОЕ ДЫХАНИЕ ПРОСТРАНСТВА'],
  water: ['AUDIO • DEEP CURRENT SYNTHESIS', 'ЗВУК • ГЛУБОКОЕ ДЫХАНИЕ ПРОСТРАНСТВА'],
  calm: ['AUDIO • STILLNESS IN SUSPENSION', 'ЗВУК • НЕВЕСОМОЕ СПОКОЙСТВИЕ'],
  path: ['AUDIO • DISTANT HORIZON PAD', 'ЗВУК • СВЕТ ДАЛЬНЕГО ГОРИЗОНТА'],
  road: ['AUDIO • DISTANT HORIZON PAD', 'ЗВУК • СВЕТ ДАЛЬНЕГО ГОРИЗОНТА'],
  space: ['AUDIO • DISTANT HORIZON PAD', 'ЗВУК • СВЕТ ДАЛЬНЕГО ГОРИЗОНТА']
};
for (const [key, [en, ru]] of Object.entries(STAGE_COPY)) {
  const block = (appSrc.match(new RegExp('    ' + key + ':\\s*\\{[\\s\\S]*?\\n    \\}')) || [''])[0];
  check('app: HUD copy for ' + key, block.indexOf(en) !== -1 && block.indexOf(ru) !== -1, block);
}
check('app: mute copy has no nature vocabulary', /stageAudioOff: 'AUDIO • SILENCED'/.test(appSrc) && /stageAudioOff: 'ЗВУК • ОТКЛЮЧЁН'/.test(appSrc));
check('app: stage audio prefers the scene category', /STAGE_AUDIO_COPY\[category\] \|\| STAGE_AUDIO_COPY\[stage\]/.test(appSrc));

/* ----------------------------------------------------------------------- sw */

check('sw: cache is sanctuary-shell-v27', /const CACHE = 'sanctuary-shell-v27'/.test(swSrc));
const shell = Array.from(swSrc.matchAll(/'\.\/([^']*)'/g), (m) => m[1].split('?')[0]).filter(Boolean);
check('sw: every shell file exists', shell.every((file) => fs.existsSync(path.join(ROOT, file))),
  shell.filter((file) => !fs.existsSync(path.join(ROOT, file))).join(','));
check('sw: shell entries are v27', shell.length > 0 && !/'\.\/[^']*\?v=(?!27)/.test(swSrc));
check('sw: S3 audio bypasses the cache', /STORAGE_HOST = 's3\.twcstorage\.ru'/.test(swSrc) && /STORAGE_RE/.test(swSrc));
check('app: service worker registers v27', /navigator\.serviceWorker\.register\('\.\/sw\.js\?v=27'\)/.test(appSrc));

/* --------------------------------------------------------------- cloud build */

const builder = read('scripts/build_tp15_audio.py');
const workflow = read('.github/workflows/build-tp15-audio.yml');
check('builder: searches the Internet Archive', /archive\.org\/advancedsearch\.php/.test(builder));
check('builder: searches Wikimedia Commons ns=6', /commons\.wikimedia\.org\/w\/api\.php/.test(builder) && /"srnamespace": "6"/.test(builder));
for (const term of ['ambient synth pad', 'ethereal drone', 'dreamy ambient', 'atmospheric pad', 'space ambient']) {
  check('builder: query ' + term, builder.indexOf(term) !== -1);
}
for (const term of ['piano', 'jazz', 'saxophone', 'drums', 'percussion', 'rain', 'ocean', 'water', 'forest', 'birds', 'nature', 'vocal', 'voice', 'horror', 'noise']) {
  check('builder: rejects ' + term, builder.indexOf(term) !== -1);
}
check('builder: exact FFmpeg chain', builder.indexOf('highpass=f=180,lowpass=f=5800,') !== -1 &&
  builder.indexOf('afade=t=in:st=0:d=2.0,afade=t=out:st=22.0:d=2.0,') !== -1 &&
  builder.indexOf('loudnorm=I=-20:TP=-3:LRA=5') !== -1);
check('builder: 24.0 s loop', /LOOP_SECONDS = 24\.0/.test(builder) && /MIN_SOURCE_SECONDS = LOOP_SECONDS \+ 4\.0/.test(builder));
check('builder: immutable one-year cache', /public, max-age=31536000, immutable/.test(builder));
check('builder: 128 kbps 44.1 kHz stereo', /BITRATE = "128k"/.test(builder) && /SAMPLE_RATE = 44100/.test(builder) && /CHANNELS = 2/.test(builder));
check('builder: audio-tp15 key prefix', /KEY_PREFIX = "audio-tp15\/"/.test(builder));
check('builder: no synthetic noise generators', !/aevalsrc|anoisesrc|sine=frequency|testsrc/.test(builder));
check('builder: writes a report artifact', /audio-tp15-report\.json/.test(builder));
check('workflow: manual dispatch', /workflow_dispatch:/.test(workflow));
check('workflow: ubuntu-latest', /runs-on: ubuntu-latest/.test(workflow));
check('workflow: installs FFmpeg and boto3', /apt-get install -y -qq ffmpeg/.test(workflow) && /pip install[^\n]*boto3/.test(workflow));
check('workflow: passes the S3 secrets', ['S3_ACCESS_KEY', 'S3_SECRET_KEY', 'S3_BUCKET', 'S3_ENDPOINT'].every((key) => workflow.indexOf('secrets.' + key) !== -1));
check('workflow: executes the builder', /python scripts\/build_tp15_audio\.py --execute/.test(workflow));

/* ------------------------------------------------------------------- runtime */

class ClassList {
  constructor() {
    this.set = new Set();
  }
  add(...names) {
    names.forEach((name) => name && this.set.add(name));
  }
  remove(...names) {
    names.forEach((name) => this.set.delete(name));
  }
  toggle(name, force) {
    const on = force === undefined ? !this.set.has(name) : Boolean(force);
    if (on) this.set.add(name);
    else this.set.delete(name);
    return on;
  }
  contains(name) {
    return this.set.has(name);
  }
}

function makeContext2d() {
  const gradient = { addColorStop() {} };
  return {
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    fillRect() {},
    clearRect() {},
    beginPath() {},
    closePath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    fillText() {},
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    rect() {},
    clip() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arcTo() {},
    ellipse() {},
    drawImage() {},
    save() {},
    restore() {},
    measureText: (text) => ({ width: String(text).length * 7 })
  };
}

class FakeElement {
  constructor(tag, id) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.id = id || '';
    this.classList = new ClassList();
    this.style = {
      setProperty() {},
      removeProperty() {},
      getPropertyValue: () => ''
    };
    this.listeners = {};
    this.attrs = {};
    this.dataset = {};
    this.children = [];
    this.hidden = false;
    this.textContent = '';
    this.width = 640;
    this.height = 704;
    this.offsetWidth = 0;
    this._query = null;
  }
  addEventListener(type, handler, options) {
    if (!handler) return;
    (this.listeners[type] = this.listeners[type] || []).push({ handler, options });
  }
  removeEventListener(type, handler) {
    if (!this.listeners[type]) return;
    this.listeners[type] = this.listeners[type].filter((item) => item.handler !== handler);
  }
  fire(type, extra) {
    const event = Object.assign(
      { type, target: this, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} },
      extra || {}
    );
    (this.listeners[type] || []).slice().forEach((item) => item.handler(event));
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
    this.classList = new ClassList();
    String(value || '').split(/\s+/).forEach((name) => name && this.classList.add(name));
  }
  get className() {
    return Array.from(this.classList.set).join(' ');
  }
  querySelectorAll(selector) {
    if (this._query) return this._query(selector);
    return [];
  }
  closest(selector) {
    if (selector === '[data-lang]') return this.attrs['data-lang'] ? this : null;
    return null;
  }
  getBoundingClientRect() {
    return { width: 390, height: 844, left: 0, top: 0, right: 390, bottom: 844 };
  }
  getContext() {
    if (!this._ctx) this._ctx = makeContext2d();
    return this._ctx;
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

function createHarness(options) {
  const opts = options || {};
  const timers = new Set();
  const elements = new Map();
  const windowListeners = {};
  const documentListeners = {};

  function later(fn, ms) {
    const id = setTimeout(function () {
      timers.delete(id);
      fn();
    }, ms || 0);
    timers.add(id);
    return id;
  }
  function cancel(id) {
    timers.delete(id);
    clearTimeout(id);
    clearInterval(id);
  }
  function every(fn, ms) {
    const id = setInterval(fn, ms || 1);
    timers.add(id);
    return id;
  }

  const registeredIds = Array.from(html.matchAll(/\sid="([^"]+)"/g), (m) => m[1]);
  registeredIds.forEach((id) => elements.set(id, new FakeElement('div', id)));
  elements.set('lang', new FakeElement('div', 'lang'));

  function element(id) {
    if (!elements.has(id)) elements.set(id, new FakeElement('div', id));
    return elements.get(id);
  }

  const langButtons = [];
  ['en', 'ru'].forEach((lang) => {
    const button = new FakeElement('button', '');
    button.setAttribute('data-lang', lang);
    langButtons.push(button);
  });
  element('lang')._query = (selector) => (selector === '[data-lang]' ? langButtons : []);

  const body = new FakeElement('body', '');
  const documentElement = new FakeElement('html', '');
  documentElement.lang = 'en';

  const counters = { fullscreen: 0, exit: 0, scroll: 0, vibrate: 0, open: 0 };
  const document = {
    readyState: 'complete',
    body,
    documentElement,
    hidden: false,
    fullscreenElement: null,
    getElementById(id) {
      return elements.has(id) ? elements.get(id) : null;
    },
    createElement(tag) {
      return new FakeElement(tag, '');
    },
    addEventListener(type, handler) {
      (documentListeners[type] = documentListeners[type] || []).push(handler);
    },
    removeEventListener(type, handler) {
      if (!documentListeners[type]) return;
      documentListeners[type] = documentListeners[type].filter((item) => item !== handler);
    },
    exitFullscreen() {
      counters.exit += 1;
      document.fullscreenElement = null;
      fireDocument('fullscreenchange');
      return Promise.resolve();
    }
  };

  function fireDocument(type, extra) {
    const event = Object.assign(
      { type, target: document, preventDefault() {}, stopPropagation() {} },
      extra || {}
    );
    (documentListeners[type] || []).slice().forEach((handler) => handler(event));
  }

  if (!opts.noFullscreen) {
    documentElement.requestFullscreen = function () {
      counters.fullscreen += 1;
      document.fullscreenElement = documentElement;
      fireDocument('fullscreenchange');
      return Promise.resolve();
    };
  }

  const storage = new Map();
  if (opts.storage) {
    Object.keys(opts.storage).forEach((key) => storage.set(key, String(opts.storage[key])));
  }
  const localStorage = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key)
  };

  const navigator = {
    userAgent: opts.ios ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' : 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120',
    platform: opts.ios ? 'iPhone' : 'Linux x86_64',
    maxTouchPoints: opts.ios ? 5 : 0,
    vibrate() {
      counters.vibrate += 1;
      return true;
    }
  };

  const location = {
    search: opts.search || '',
    href: 'https://yoursanctuary.example/',
    origin: 'https://yoursanctuary.example',
    pathname: '/'
  };

  const audioCalls = [];
  const pauseCalls = { pause: 0, resume: 0 };
  const audio = {
    unlocked: false,
    unlock() {
      this.unlocked = true;
      return true;
    },
    play(category, trackId) {
      audioCalls.push([category, trackId]);
    },
    pause() {
      pauseCalls.pause += 1;
      this.paused = true;
    },
    resume() {
      pauseCalls.resume += 1;
      this.paused = false;
    },
    setPaused(value) {
      if (value) this.pause();
      else this.resume();
    },
    setHold() {},
    setDepth() {},
    stop() {
      this.stopped = (this.stopped || 0) + 1;
    },
    isUnlocked() {
      return this.unlocked;
    },
    gain: () => 0.26,
    current: () => '',
    category: () => ''
  };

  const showCalls = [];
  const warmCalls = [];
  const player = {
    ready: true,
    onLoop: null,
    init() {},
    warm(clip) {
      warmCalls.push(clip);
    },
    show(clip, following, playerOptions) {
      showCalls.push({ clip, following, options: playerOptions });
    },
    setRate() {},
    pause() {
      pauseCalls.pause += 1;
    },
    resume() {
      pauseCalls.resume += 1;
    },
    active() {
      return null;
    },
    duration: () => 7,
    level: () => '720',
    snapshot: () => ({})
  };

  let mistOptions = null;
  let mistActive = false;
  const mist = {
    init() {},
    start(mistOpt) {
      if (mistActive) return false;
      mistOptions = mistOpt || {};
      mistActive = true;
      if (mistOptions.onStart) mistOptions.onStart();
      return true;
    },
    stop() {
      if (!mistActive) return;
      mistActive = false;
      if (mistOptions && mistOptions.onStop) mistOptions.onStop();
    },
    dissolve(ms) {
      later(() => mist.stop(), Number(ms) || 850);
    },
    isActive: () => mistActive,
    progress: () => 0
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Promise,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    URL,
    URLSearchParams,
    performance: { now: () => Date.now() },
    document,
    navigator,
    location,
    history: { replaceState() {} },
    localStorage,
    setTimeout: later,
    clearTimeout: cancel,
    setInterval: every,
    clearInterval: cancel,
    requestAnimationFrame: (fn) => later(fn, 16),
    cancelAnimationFrame: cancel,
    scrollTo(x, y) {
      counters.scroll += 1;
      counters.scrollY = y;
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    open: () => {
      counters.open += 1;
    },
    SanctuaryAudio: audio,
    SanctuaryPlayer: player,
    SanctuaryMist: mist,
    VIDEOS_DATA: V1,
    VIDEOS_PEXELS_DATA: PX,
    documentElement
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
  sandbox.fireWindow = (type, extra) => {
    const event = Object.assign(
      { type, target: sandbox, preventDefault() {}, stopPropagation() {} },
      extra || {}
    );
    (windowListeners[type] || []).slice().forEach((handler) => handler(event));
  };

  vm.createContext(sandbox);
  vm.runInContext(appSrc, sandbox);

  function cleanup() {
    timers.forEach((id) => {
      clearTimeout(id);
      clearInterval(id);
    });
    timers.clear();
  }

  return {
    sandbox,
    document,
    element,
    body,
    documentElement,
    audio,
    audioCalls,
    showCalls,
    warmCalls,
    counters,
    pauseCalls,
    mist: {
      options: () => mistOptions,
      active: () => mistActive
    },
    localStorage: storage,
    langButtons,
    fireWindow: sandbox.fireWindow,
    fireDocument,
    cleanup,
    lastShow: () => showCalls[showCalls.length - 1],
    lastAudio: () => audioCalls[audioCalls.length - 1]
  };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startSession(harness) {
  harness.element('enterBtn').fire('click');
  await wait(520);
}

function swipeStage(harness) {
  const stage = harness.element('stage');
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 620 }] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 500 }] });
}

async function runFullscreenFlow() {
  const harness = createHarness({});
  const button = harness.element('installBtn');
  check('runtime: fullscreen button is visible on the entrance', button.hidden === false);
  check('runtime: fullscreen button starts in EN', button.textContent === 'FULL SCREEN', button.textContent);
  button.fire('click');
  check('runtime: click requests native fullscreen', harness.counters.fullscreen === 1, String(harness.counters.fullscreen));
  check('runtime: active fullscreen flips the label', button.textContent === 'EXIT FULL SCREEN', button.textContent);
  check('runtime: active fullscreen sets aria-pressed', button.getAttribute('aria-pressed') === 'true');
  button.fire('click');
  check('runtime: second click exits fullscreen', harness.counters.exit === 1, String(harness.counters.exit));
  check('runtime: label returns to FULL SCREEN', button.textContent === 'FULL SCREEN', button.textContent);

  harness.element('lang').fire('click', { target: harness.langButtons[1] });
  check('runtime: RU fullscreen label', button.textContent === 'ПОЛНЫЙ ЭКРАН', button.textContent);
  button.fire('click');
  check('runtime: RU exit label', button.textContent === 'ВЫЙТИ ИЗ ПОЛНОГО ЭКРАНА', button.textContent);

  harness.cleanup();
}

async function runIosFlow() {
  const harness = createHarness({ ios: true, noFullscreen: true });
  harness.element('installBtn').fire('click');
  check('runtime: iOS opens the compact hint', harness.element('iosSheet').hidden === false);
  check('runtime: iOS hint is one exact line',
    harness.element('iosSheetStep').textContent === 'In Safari tap “Aa” in the address bar → “Hide Toolbar”',
    harness.element('iosSheetStep').textContent);
  check('runtime: iOS scrolls the address bar away', harness.counters.scroll === 1 && harness.counters.scrollY === 1,
    String(harness.counters.scroll) + '/' + String(harness.counters.scrollY));
  harness.element('lang').fire('click', { target: harness.langButtons[1] });
  check('runtime: iOS hint translates to RU',
    harness.element('iosSheetStep').textContent === 'В Safari нажмите «Aa» в адресной строке → «Скрыть панель инструментов»',
    harness.element('iosSheetStep').textContent);
  harness.cleanup();
}

async function runEntryAndStageFlow() {
  const harness = createHarness({});
  await startSession(harness);
  check('runtime: enter starts the session', harness.showCalls.length === 1);
  check('runtime: enter asks for fullscreen', harness.counters.fullscreen === 1, String(harness.counters.fullscreen));
  check('runtime: first frame plays ambient audio', Boolean(harness.lastAudio()) && /^(fog|rain|water|road|space)$/.test(harness.lastAudio()[0]), String(harness.lastAudio()));
  check('runtime: presence counter is a live span', harness.element('entryFooter').children.some((child) => child.classList.contains('entry-footer-count')), String(harness.element('entryFooter').children.length));
  check('runtime: HUD copy is set for the first scene', /^AUDIO • /.test(harness.element('stageAudioLabel').textContent),
    harness.element('stageAudioLabel').textContent);

  const hint = harness.element('stageHoldHint');
  hint.fire('click');
  await wait(5);
  check('runtime: pause button pauses the player', harness.pauseCalls.pause >= 1, String(harness.pauseCalls.pause));
  check('runtime: pause button pauses audio', harness.audio.paused === true);
  check('runtime: pause copy switches', hint.textContent === 'PAUSED • RESUME', hint.textContent);
  hint.fire('click');
  await wait(5);
  check('runtime: second click resumes', harness.audio.paused === false);
  check('runtime: hold copy returns', hint.textContent === 'HOLD TO PAUSE', hint.textContent);

  const audioBtn = harness.element('stageAudioBtn');
  audioBtn.fire('click');
  check('runtime: mute copy', harness.element('stageAudioLabel').textContent === 'AUDIO • SILENCED',
    harness.element('stageAudioLabel').textContent);
  audioBtn.fire('click');
  check('runtime: unmute restores a drone line', /^AUDIO • (VELVET TWILIGHT DRONE|DEEP CURRENT SYNTHESIS|STILLNESS IN SUSPENSION|DISTANT HORIZON PAD)$/.test(harness.element('stageAudioLabel').textContent),
    harness.element('stageAudioLabel').textContent);

  harness.cleanup();
}

async function runPexelsFlow() {
  const harness = createHarness({});
  const enter = harness.element('enterBtn');
  enter.fire('click');
  await wait(90);
  enter.fire('click');
  await wait(20);
  check('runtime: double tap switches to PEXELS', harness.warmCalls.length > 0 && /^px-/.test(harness.warmCalls[harness.warmCalls.length - 1].id),
    harness.warmCalls.length ? harness.warmCalls[harness.warmCalls.length - 1].id : 'none');
  check('runtime: PEXELS footer flash', /PEXELS • 30/.test(harness.element('entryFooter').textContent), harness.element('entryFooter').textContent);
  await startSession(harness);
  check('runtime: PEXELS session shows a Pexels clip', harness.lastShow() && /^px-/.test(harness.lastShow().clip.id),
    harness.lastShow() ? harness.lastShow().clip.id : 'none');
  harness.cleanup();
}

async function runMistAndFinaleFlow() {
  const harness = createHarness({});
  await startSession(harness);
  for (let i = 0; i < 14; i += 1) swipeStage(harness);
  await wait(20);
  check('runtime: the 15th frame opens the mist', harness.mist.active() === true);
  check('runtime: the mist frame is fog/rain', ['fog', 'rain'].indexOf(harness.lastShow().clip.soundCategory) !== -1,
    harness.lastShow().clip.soundCategory);
  harness.mist.options().onCleared();
  await wait(2800);
  check('runtime: clearing the mist lands on the 16th frame', harness.showCalls.length === 16, String(harness.showCalls.length));
  check('runtime: the 16th frame is not the mist frame', harness.lastShow().clip.id !== harness.showCalls[14].clip.id);
  check('runtime: the mist is no longer active', harness.mist.active() === false);

  for (let i = 0; i < 15; i += 1) swipeStage(harness);
  await wait(20);
  const finale = harness.element('finale');
  check('runtime: the last frame opens the finale', finale.hidden === false);
  check('runtime: finale copy is complete', /THE JOURNEY IS COMPLETE/.test(harness.element('finaleTitle').textContent),
    harness.element('finaleTitle').textContent);
  check('runtime: finale freezes the last frame', harness.pauseCalls.pause >= 2, String(harness.pauseCalls.pause));
  check('runtime: finale stops the audio bed', (harness.audio.stopped || 0) >= 1, String(harness.audio.stopped));
  check('runtime: finale card is rendered with firs', Boolean(harness.element('cardCanvas').toDataURL()) && /drawCardFir/.test(appSrc));
  harness.cleanup();
}

async function runLockAndGiftFlow() {
  const locked = createHarness({ storage: { 'sanctuary.door.until': Date.now() + 3600000 } });
  check('runtime: the two-hour lock hides the entrance', locked.element('entryLock').hidden === false && locked.element('entryHead').hidden === true);
  check('runtime: the locked screen still offers fullscreen', locked.element('installBtn').hidden === false);
  check('runtime: the lock shows a countdown', /^\d{2}:\d{2}:\d{2}$/.test(locked.element('entryLockTime').textContent),
    locked.element('entryLockTime').textContent);
  locked.cleanup();

  const gift = createHarness({ search: '?gift=1' });
  check('runtime: the gift link removes the lock', gift.element('entryLock').hidden === true);
  check('runtime: the gift note is visible', gift.element('entryNote').hidden === false && /3 minutes of silence/.test(gift.element('entryNote').textContent),
    gift.element('entryNote').textContent);
  gift.cleanup();
}

async function runRuFlow() {
  const harness = createHarness({ storage: { 'sanctuary.lang': 'ru' } });
  check('runtime: RU entrance copy', /КОСНИТЕСЬ/.test(harness.element('entryPrompt').textContent));
  check('runtime: RU fullscreen label', harness.element('installBtn').textContent === 'ПОЛНЫЙ ЭКРАН',
    harness.element('installBtn').textContent);
  await startSession(harness);
  const label = harness.element('stageAudioLabel').textContent;
  check('runtime: RU HUD copy', /^ЗВУК • (БАРХАТНЫЙ СУМЕРЕЧНЫЙ ЭМБИЕНТ|ГЛУБОКОЕ ДЫХАНИЕ ПРОСТРАНСТВА|НЕВЕСОМОЕ СПОКОЙСТВИЕ|СВЕТ ДАЛЬНЕГО ГОРИЗОНТА)$/.test(label), label);
  harness.element('stageAudioBtn').fire('click');
  check('runtime: RU mute copy', harness.element('stageAudioLabel').textContent === 'ЗВУК • ОТКЛЮЧЁН',
    harness.element('stageAudioLabel').textContent);
  harness.cleanup();
}

async function runOnlineHeadCheck() {
  const results = await Promise.all(EXPECTED_TRACKS.map(async (id) => {
    try {
      const response = await fetch('https://s3.twcstorage.ru/digital-sanctuary/audio-tp15/' + id + '.mp3', { method: 'HEAD' });
      return { id, ok: response.ok, status: response.status, bytes: response.headers.get('content-length') };
    } catch (error) {
      return { id, ok: false, status: error.message, bytes: '' };
    }
  }));
  const bad = results.filter((item) => !item.ok);
  check('online: all 15 tp15 MP3s answer HEAD 200', bad.length === 0,
    bad.map((item) => item.id + '=' + item.status).join(','));
  return results;
}

(async function main() {
  await runFullscreenFlow();
  await runIosFlow();
  await runEntryAndStageFlow();
  await runPexelsFlow();
  await runMistAndFinaleFlow();
  await runLockAndGiftFlow();
  await runRuFlow();

  let online = [];
  if (process.argv.indexOf('--online') !== -1) {
    online = await runOnlineHeadCheck();
    const ok = online.filter((item) => item.ok).length;
    console.log('\nHEAD audio-tp15: ' + ok + '/' + online.length + ' tracks reachable');
    online.forEach((item) => {
      console.log('  ' + (item.ok ? 'OK ' : 'BAD') + ' ' + item.id + '.mp3  ' +
        String(item.status) + '  ' + String(item.bytes || '') + ' B');
    });
  }

  console.log('');
  console.log('checks passed: ' + passed);
  console.log('checks failed: ' + failures.length);
  if (failures.length) {
    console.log('');
    failures.forEach((failure) => console.log('FAIL ' + failure));
    process.exitCode = 1;
  } else {
    console.log('all v27 checks passed');
  }
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error('HARNESS CRASH', error && error.stack ? error.stack : error);
  process.exit(1);
});
