'use strict';

/*
 * Yoursanctuary v19 — headless audit.
 * node scripts/check_v15.js [--online]
 *
 * Static: catalogs, audio registry, scene↔sound mapping, stages, buttons,
 * marks, service-worker shell, fonts.
 * Runtime: both databases through a minimal DOM harness — entrance, database
 * switch, swipes, the 15th-frame mist exit, finale, secret unlock, language,
 * gift link, install flows and fullscreen request.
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

const CATEGORIES = ['rain', 'fog', 'water', 'road', 'space'];

const audioSrc = read('audio.js');
const liveBlock = audioSrc.match(/var LIVE_AUDIO_TRACKS = \[([\s\S]*?)\];/);
const LIVE_AUDIO_TRACKS = liveBlock
  ? Array.from(liveBlock[1].matchAll(/'([a-z]+-\d+)'/g), (m) => m[1])
  : [];
const TRACKS = LIVE_AUDIO_TRACKS;
const aliasBlock = audioSrc.match(/var TRACK_ALIASES = \{([\s\S]*?)\};/);
const ALIASES = {};
if (aliasBlock) {
  for (const m of aliasBlock[1].matchAll(/'([a-z]+-\d+)':\s*'([a-z]+-\d+)'/g)) ALIASES[m[1]] = m[2];
}
const waterPoolBlock = audioSrc.match(/CATEGORY_POOLS\.water = \[([^\]]*)\];/);
const WATER_POOL = waterPoolBlock
  ? Array.from(waterPoolBlock[1].matchAll(/'([a-z]+-\d+)'/g), (m) => m[1])
  : [];
const CLEAN_WATER = ['water-01', 'water-02', 'water-03', 'water-04'];

function constant(name) {
  const m = audioSrc.match(new RegExp(name + '\\s*=\\s*(-?[0-9.]+)'));
  return m ? Number(m[1]) : NaN;
}

check('audio: registry holds 30 live tracks', TRACKS.length === 30, 'got ' + TRACKS.length);
check(
  'audio: the four rebuilt water files are back in the registry',
  ['water-01', 'water-02', 'water-03', 'water-04'].every((id) => LIVE_AUDIO_TRACKS.indexOf(id) !== -1),
  LIVE_AUDIO_TRACKS.filter((id) => id.indexOf('water-') === 0).join(',')
);
check(
  'audio: every category family present',
  ['city-01', 'fire-01', 'fog-05', 'people-03', 'rain-04', 'road-04', 'space-03'].every(
    (id) => TRACKS.indexOf(id) !== -1
  ),
  TRACKS.join(',')
);
check('audio: MUSIC_GAIN = 0.28', constant('MUSIC_GAIN') === 0.28, String(constant('MUSIC_GAIN')));
check('audio: highpass = 210 Hz', constant('HIGHPASS_HZ') === 210, String(constant('HIGHPASS_HZ')));
check('audio: highpass Q = 0.71', constant('HIGHPASS_Q') === 0.71, String(constant('HIGHPASS_Q')));
check('audio: box-cut = 260 Hz', constant('BOX_CUT_HZ') === 260, String(constant('BOX_CUT_HZ')));
check('audio: box-cut Q = 1.4', constant('BOX_CUT_Q') === 1.4, String(constant('BOX_CUT_Q')));
check('audio: box-cut gain = -6 dB', constant('BOX_CUT_GAIN') === -6, String(constant('BOX_CUT_GAIN')));
check('audio: SAME_CATEGORY_LIMIT = 3', constant('SAME_CATEGORY_LIMIT') === 3);
check('audio: ANTI_REPEAT = 16', constant('ANTI_REPEAT') === 16);
check('audio: fade out 650 ms', constant('FADE_OUT_SECONDS') === 0.65);
check('audio: fade in 750 ms', constant('FADE_IN_SECONDS') === 0.75);
check('audio: hold level 45%', constant('HOLD_LEVEL') === 0.45);
check(
  'audio: cascade bus → hp1 → hp2 → boxCut → destination',
  /bus\.connect\(hp1\)/.test(audioSrc) &&
    /hp1\.connect\(hp2\)/.test(audioSrc) &&
    /hp2\.connect\(boxCut\)/.test(audioSrc) &&
    /boxCut\.connect\(ctx\.destination\)/.test(audioSrc)
);
check(
  'audio: two cascaded highpass filters at 210 Hz / Q 0.71',
  (audioSrc.match(/frequency\.value = HIGHPASS_HZ/g) || []).length === 2 &&
    (audioSrc.match(/Q\.value = HIGHPASS_Q/g) || []).length === 2 &&
    /hp1\.type = 'highpass'/.test(audioSrc) &&
    /hp2\.type = 'highpass'/.test(audioSrc)
);
check(
  'audio: peaking box-cut at 260 Hz',
  /boxCut\.type = 'peaking'/.test(audioSrc) &&
    /boxCut\.frequency\.value = BOX_CUT_HZ/.test(audioSrc) &&
    /boxCut\.Q\.value = BOX_CUT_Q/.test(audioSrc) &&
    /boxCut\.gain\.value = BOX_CUT_GAIN/.test(audioSrc)
);
check(
  'audio: CATEGORY_POOLS.water is the four rebuilt water tracks',
  JSON.stringify(WATER_POOL) === JSON.stringify(CLEAN_WATER),
  JSON.stringify(WATER_POOL)
);
check(
  'audio: legacy water-05..08 aliases fold onto the rebuilt water tracks',
  ['water-05', 'water-06', 'water-07', 'water-08'].every((id) => CLEAN_WATER.indexOf(ALIASES[id]) !== -1) &&
    ['water-01', 'water-02', 'water-03', 'water-04'].every((id) => !ALIASES[id]),
  ['water-05', 'water-06', 'water-07', 'water-08'].map((id) => id + '=' + ALIASES[id]).join(',')
);
check(
  'audio: every track URL carries the v19 cache-busting suffix',
  /var CACHE_QUERY = '\?v=19';/.test(audioSrc) && /\.mp3' \+ CACHE_QUERY/.test(audioSrc)
);
check('audio: no <audio> element', !/<audio/i.test(audioSrc));
check('audio: no createMediaElementSource', !/createMediaElementSource/.test(audioSrc));
check('audio: no oscillator', !/createOscillator/.test(audioSrc));
check('audio: no compressor', !/DynamicsCompressor/.test(audioSrc));
check('audio: no background preload of the next track', !/preload|warmNext|prefetch/i.test(audioSrc));
check('audio: all envelopes are exponential', /exponentialRampToValueAtTime/.test(audioSrc) && !/linearRampToValueAtTime/.test(audioSrc));
check(
  'audio: a suspended context is resumed before any start',
  (audioSrc.match(/ctx\.state === 'suspended'/g) || []).length >= 2 &&
    (audioSrc.match(/ctx\.resume\(\)\.then/g) || []).length >= 2
);
check('audio: iOS interrupted state is handled everywhere', (audioSrc.match(/'interrupted'/g) || []).length >= 5, String((audioSrc.match(/'interrupted'/g) || []).length));
check(
  'audio: play() unlocks the context as insurance',
  /if \(!ctx \|\| !unlocked\) \{[\s\S]{0,40}if \(!unlock\(\)\) return;/.test(audioSrc)
);
check('audio: rampBus ignores changes below 0.0005', /Math\.abs\(bus\.gain\.value - target\) < 0\.0005/.test(audioSrc));
check('audio: startVoice re-syncs the bus gain', /bus\.gain\.setValueAtTime\(Math\.max\(0\.0001, targetGain\(\)\), now\)/.test(audioSrc));
check(
  'audio: stop resets hold and depth and ramps the bus back in 400 ms',
  /hold = false;[\s\S]{0,24}depth = 1;/.test(audioSrc) &&
    /exponentialRampToValueAtTime\(MUSIC_GAIN, now \+ 0\.4\)/.test(audioSrc)
);
check(
  'audio: live voice registry retires and disconnects every previous voice',
  /var liveVoices = \[\];/.test(audioSrc) &&
    /function retireVoice\(entry\)/.test(audioSrc) &&
    /var previousVoices = liveVoices\.slice\(\)/.test(audioSrc) &&
    /liveVoices\.splice\(index, 1\)/.test(audioSrc) &&
    /entry\.source\.disconnect\(\)/.test(audioSrc) &&
    /entry\.gain\.disconnect\(\)/.test(audioSrc)
);
check(
  'audio: stop retires the whole registry',
  /function stop\(\)[\s\S]*?var previousVoices = liveVoices\.slice\(\)[\s\S]*?retireVoice\(previousVoices\[v\]\)/.test(audioSrc)
);
check(
  'audio: the new voice is registered and the old one is held while loading',
  /loadVoice\(id, wantedCategory, request\)/.test(audioSrc) &&
    /liveVoices\.push\(entry\)/.test(audioSrc) &&
    (audioSrc.match(/function play\(category, trackId\)[\s\S]*?\n  \}/) || [''])[0].indexOf('fadeOut') === -1
);
check(
  'audio: gestures resume a blocked context without once',
  /document\.addEventListener\('touchstart', resumeContext, \{ passive: true \}\)/.test(audioSrc) &&
    /document\.addEventListener\('pointerdown', resumeContext, \{ passive: true \}\)/.test(audioSrc) &&
    /document\.addEventListener\('keydown', resumeContext\)/.test(audioSrc) &&
    !/resumeContext, \{ once: true \}/.test(audioSrc)
);
check('audio: TRACK_ALIASES has 14 ids', Object.keys(ALIASES).length === 14, String(Object.keys(ALIASES).length));

const SCENE_WORDS = {
  rain: ['rain', 'raindrop', 'drizzle'],
  fog: ['fog', 'mist', 'moss', 'dusk', 'spruce', 'pine', 'forest', 'canopy', 'twilight', 'green'],
  water: ['water', 'ocean', 'sea', 'wave', 'river', 'waterfall', 'lake', 'beach', 'shore', 'coast', 'niagara', 'stream', 'storm'],
  road: ['trail', 'path', 'road', 'walk', 'traveller', 'traveler'],
  space: ['dawn', 'sunrise', 'sunset', 'horizon', 'valley', 'cloud', 'sky', 'sun']
};

function sceneText(clip) {
  return [clip.title, clip.description, clip.caption_en, clip.title_ru, clip.caption_ru].join(' ').toLowerCase();
}

function auditCatalog(label, clips) {
  check(label + ': 30 scenes', clips.length === 30, String(clips.length));
  check(label + ': unique ids', new Set(clips.map((c) => c.id)).size === clips.length);
  clips.forEach((clip, index) => {
    const category = clip.soundCategory;
    const trackId = clip.trackId || '';
    check(label + ' #' + (index + 1) + ' category known', CATEGORIES.indexOf(category) !== -1, String(category));
    const track = ALIASES[trackId] || trackId;
    const cleanWater = category === 'water' && CLEAN_WATER.indexOf(track) !== -1;
    check(label + ' #' + (index + 1) + ' trackId in registry', TRACKS.indexOf(track) !== -1, trackId);
    check(
      label + ' #' + (index + 1) + ' trackId matches category',
      cleanWater || track.indexOf(category + '-') === 0,
      track + ' vs ' + category
    );
    const text = sceneText(clip);
    const fits = (SCENE_WORDS[category] || []).some((word) => text.indexOf(word) !== -1);
    check(label + ' #' + (index + 1) + ' sound matches the scene', fits, clip.title + ' → ' + category);
  });
  const mistFrame = clips[14];
  check(label + ': frame 15 is a fog/rain scene', ['fog', 'rain'].indexOf(mistFrame.soundCategory) !== -1, mistFrame.soundCategory);
}

auditCatalog('V1', V1);
auditCatalog('PEXELS', PX);
check('PEXELS: js and json catalogs are identical', JSON.stringify(PX) === JSON.stringify(PX_JSON));
check(
  'PEXELS: strict order 01 → 30',
  PX.every((clip, index) => clip.order === index + 1)
);
check(
  'V1: strict order 1 → 30',
  V1.every((clip, index) => clip.order === index + 1)
);
check('V1: sc-10 keeps the 15th frame', V1[14].id === 'sc-10', V1[14].id);
const V1_JSON = JSON.parse(read('videos.json'));
check('V1: videos.json mirrors videos-data.js', JSON.stringify(V1_JSON) === JSON.stringify(V1));

const EXPECTED_CAPTIONS = {
  'sc-02': 'Низкий туман стелется под тёмными соснами',
  'sc-04': 'Мох укрывает лесную землю тишиной',
  'sc-22': 'Серые облака плывут беззвучно',
  'sc-27': 'Горная долина уходит в облака',
  'sc-28': 'Горизонт открывается на первом свете',
  'px-03-30682768': 'Дождь тихо шепчет в сосновых ветвях'
};
const ALL_CLIPS = V1.concat(PX);
Object.keys(EXPECTED_CAPTIONS).forEach((id) => {
  const clip = ALL_CLIPS.find((item) => item.id === id);
  check('caption: ' + id + ' refined', Boolean(clip) && clip.caption_ru === EXPECTED_CAPTIONS[id], clip ? clip.caption_ru : 'missing');
});
const catalogReport = read('video_catalog.md');
check('V1: catalog report was moved off the legacy tp-* tracks', !/tp-(shadow|water|calm|path)/.test(catalogReport));
check(
  'V1: catalog report lists every live trackId',
  V1.every((clip) => catalogReport.indexOf('`' + clip.trackId + '`') !== -1)
);

function stageFor(order) {
  if ((order >= 1 && order <= 5) || (order >= 16 && order <= 20)) return 'shadow';
  if ((order >= 6 && order <= 9) || (order >= 21 && order <= 24)) return 'trickster_abyss';
  if ((order >= 10 && order <= 12) || (order >= 25 && order <= 27)) return 'calm';
  return 'path';
}

const archetypes = { shadow: 'Shadow', trickster_abyss: 'Trickster', calm: 'Calm', path: 'Path' };
PX.forEach((clip, index) => {
  const expected = stageFor(index + 1);
  check('PEXELS: stage of #' + (index + 1), clip.stage === expected, clip.stage + ' vs ' + expected);
  check('PEXELS: archetype of #' + (index + 1), clip.archetype === archetypes[expected], clip.archetype);
});

/* ---------------------------------------------------------------------- html */

const html = read('index.html');
const appSrc = read('app.js');
const css = read('style.css');
const swSrc = read('sw.js');
const manifest = JSON.parse(read('manifest.json'));

const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), (m) => m[1]);
const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
check('html: no duplicate element ids', duplicateIds.length === 0, duplicateIds.join(','));
check('html: hidden #cardNumber duplicate removed', !/id="cardNumber"/.test(html) && !/el\.cardNumber/.test(appSrc) && !/byId\('cardNumber'\)/.test(appSrc));
check('html: whisper block removed', !/id="whisper"/.test(html) && !/whisper/i.test(appSrc));
check('css: whisper styles removed', !/\.whisper/.test(css));
check('css: dead .finale-card-meta removed', !/finale-card-meta/.test(css));
check('css: dead .is-stupor / .is-prick removed', !/is-stupor|is-prick/.test(css) && !/is-stupor|is-prick/.test(appSrc));

check('html: viewport-fit=cover', /name="viewport"[^>]*viewport-fit=cover/.test(html));
check('html: apple-mobile-web-app-capable', /name="apple-mobile-web-app-capable" content="yes"/.test(html));
check('html: black-translucent status bar', /name="apple-mobile-web-app-status-bar-style" content="black-translucent"/.test(html));
check('html: every asset carries ?v=19', (html.match(/\?v=19/g) || []).length >= 8, String((html.match(/\?v=19/g) || []).length));
check(
  'html: no stale ?v=13, ?v=15, ?v=16, ?v=17 or ?v=18',
  [html, appSrc, swSrc].every((source) => !/\?v=(13|15|16|17|18)/.test(source))
);
check(
  'html: the static footer names V1 and the 30-scene count',
  /THE GREAT MOTHER ARCHETYPE • V1 • 01 \/ 030/.test(html)
);

check('manifest: display fullscreen', manifest.display === 'fullscreen', manifest.display);
check(
  'manifest: display_override [fullscreen, standalone]',
  JSON.stringify(manifest.display_override) === JSON.stringify(['fullscreen', 'standalone']),
  JSON.stringify(manifest.display_override)
);
check('manifest: relative start_url and scope', manifest.start_url === './?app=1' && manifest.scope === './');

check('css: 100dvh surfaces', (css.match(/100dvh/g) || []).length >= 6);
check('css: safe-area pads the installed screen', /\.installed[\s\S]*?safe-area-inset-top/.test(css));
check('css: safe-area pads the lightbox', /\.lightbox[\s\S]*?safe-area-inset-right/.test(css));
check('css: fonts kept to latin + cyrillic', !/U\+1EA0/.test(css) && !/U\+1F00/.test(css) && !/U\+0370/.test(css));
const fontRefs = Array.from(css.matchAll(/url\((\.\/fonts\/[^)]+)\)/g), (m) => m[1]);
const fontFiles = fs.readdirSync(path.join(ROOT, 'fonts'));
check('css: 28 font subsets referenced', fontRefs.length === 28, String(fontRefs.length));
check('fonts: 28 woff2 files on disk', fontFiles.length === 28, String(fontFiles.length));
check(
  'fonts: every referenced file exists',
  fontRefs.every((ref) => fs.existsSync(path.join(ROOT, ref.slice(2))))
);
check(
  'fonts: no unreferenced file',
  fontFiles.every((file) => fontRefs.some((ref) => ref.endsWith(file)))
);

const declaredButtons = Array.from(
  html.matchAll(/<(button|a)\b[^>]*\sid="([^"]+)"/g),
  (m) => ({ tag: m[1], id: m[2] })
);
declaredButtons.forEach((item) => {
  check('button: #' + item.id + ' is wired in app.js', appSrc.indexOf("'" + item.id + "'") !== -1);
});
check('fullscreen: requested inside enter()', /function enter\(\)[\s\S]*?requestFullscreen\(\)/.test(appSrc));
check('fullscreen: webkit prefix handled', /webkitRequestFullscreen/.test(appSrc));
check('fullscreen: silent catch', /catch \(_\) \{\}/.test(appSrc) && /\.catch\(noop\)/.test(appSrc));
check('fullscreen: skipped in standalone', /if \(isStandalone\(\)\) return;/.test(appSrc));

const entryTouchEnd = (appSrc.match(/on\(el\.entry, 'touchend',[\s\S]*?\}, \{ passive: true \}\);/) || [''])[0];
const portalTouchEnd = (appSrc.match(/on\(el\.entryPortal, 'touchend',[\s\S]*?\}, \{ passive: true \}\);/) || [''])[0];
check(
  'app: entry root keeps only the locked right swipe',
  entryTouchEnd.indexOf('unlockDoor()') !== -1 && entryTouchEnd.indexOf('enter()') === -1,
  entryTouchEnd
);
check(
  'app: entrance up-swipe is bound to #entryPortal',
  /on\(el\.entryPortal, 'touchstart'/.test(appSrc) &&
    portalTouchEnd.indexOf('ENTRY_SWIPE') !== -1 &&
    portalTouchEnd.indexOf('dt < 900') !== -1 &&
    portalTouchEnd.indexOf('enter()') !== -1,
  portalTouchEnd
);

check('app: TAP_WINDOW_MS = 420', /var TAP_WINDOW_MS = 420;/.test(appSrc));
check(
  'app: #enterBtn uses one pointerup handler',
  /bindPointerTap\(el\.enterBtn/.test(appSrc) &&
    /on\(node, 'pointerup'/.test(appSrc) &&
    !/on\(el\.enterBtn, 'click'/.test(appSrc)
);
check(
  'app: synthetic duplicate pointerups are folded',
  /if \(at - lastAt < 90 && Math\.abs\(x - lastX\) < 14 && Math\.abs\(y - lastY\) < 14\) return;/.test(appSrc)
);
check(
  'app: a double tap on #enterBtn switches the database',
  /bindPointerTap\(el\.enterBtn[\s\S]*?state\.tapTimer && at - state\.lastTapAt <= TAP_WINDOW_MS[\s\S]*?switchDatabase\(\)/.test(appSrc)
);
check(
  'app: a double tap on #entryFooter switches the database',
  /bindPointerTap\(el\.entryFooter[\s\S]*?at - state\.footerTapAt <= TAP_WINDOW_MS[\s\S]*?switchDatabase\(\)/.test(appSrc)
);
check(
  'app: the footer names the active database',
  /state\.db === 'pexels' \? 'PEXELS' : 'V1'/.test(appSrc) &&
    /pack\.archetype \+ ' • ' \+ database \+ ' • 01 \/ '/.test(appSrc)
);
check('app: depth is sent only when it changes', /if \(nextDepth === state\.depth\) return;/.test(appSrc));
check(
  'css: the portal and footer opt out of double-tap zoom',
  ['.entry-portal', '.portal-btn', '.entry-footer'].every((selector) => {
    const block = css.match(new RegExp(selector.replace('.', '\\.') + ' \\{[\\s\\S]*?\\}')) || [''];
    return block[0].indexOf('touch-action: manipulation;') !== -1 &&
      block[0].indexOf('user-select: none;') !== -1 &&
      block[0].indexOf('-webkit-user-select: none;') !== -1;
  })
);

check('player: visibilitychange auto-pause', /visibilitychange/.test(read('player.js')));
check('player: hidden tab pauses video', /if \(document\.hidden\)[\s\S]*?pause\(\)/.test(read('player.js')));
check('player: returning resumes video', /hiddenPaused[\s\S]*?resume\(\)/.test(read('player.js')));
check('player: dead coldTimer removed', !/coldTimer/.test(read('player.js')));

const mistSrc = read('mist.js');
check('mist: sprite built once (128 px)', /SPRITE_SIZE = 128/.test(mistSrc) && /drawImage\(sprite/.test(mistSrc));
check('mist: no per-frame radial gradients', (mistSrc.match(/createRadialGradient/g) || []).length === 2);
check('mist: base fill rgba(255,255,255,0.18)', /rgba\(255,255,255,0\.18\)/.test(mistSrc));
check('mist: layer alphas 0.18 / 0.15 / 0.10', /alpha: 0\.18/.test(mistSrc) && /alpha: 0\.15/.test(mistSrc) && /alpha: 0\.10/.test(mistSrc));
check('mist: unused clear() removed', !/clear: clear/.test(mistSrc) && !/function clear\(/.test(mistSrc));

check('sw: cache bumped to v19', /var CACHE = 'sanctuary-shell-v19'/.test(swSrc));
const shell = Array.from(swSrc.matchAll(/'\.\/([^']*)'/g), (m) => m[1].split('?')[0]).filter(Boolean);
check(
  'sw: every shell file exists',
  shell.every((file) => fs.existsSync(path.join(ROOT, file))),
  shell.filter((file) => !fs.existsSync(path.join(ROOT, file))).join(',')
);
check('sw: shell entries are v19', shell.length > 0 && !/'\.\/[^']*\?v=(?!19)/.test(swSrc));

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
    this.height = 800;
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

  const counters = { fullscreen: 0, open: 0, vibrate: 0 };
  documentElement.requestFullscreen = function () {
    counters.fullscreen += 1;
    return Promise.resolve();
  };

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
    }
  };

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
  if (opts.share) navigator.share = () => Promise.resolve();

  const location = {
    search: opts.search || '',
    href: 'https://yoursanctuary.example/',
    origin: 'https://yoursanctuary.example',
    pathname: '/'
  };

  const audioCalls = [];
  const audio = {
    unlocked: false,
    unlock() {
      this.unlocked = true;
      return true;
    },
    play(category, trackId) {
      audioCalls.push([category, trackId]);
    },
    setHold() {},
    setDepth() {},
    stop() {},
    isUnlocked() {
      return this.unlocked;
    },
    gain: () => 0.3,
    current: () => '',
    category: () => ''
  };

  const showCalls = [];
  const rates = [];
  const player = {
    ready: true,
    onLoop: null,
    init() {},
    warm() {},
    show(clip, following, playerOptions) {
      showCalls.push({ clip, following, options: playerOptions });
    },
    setRate(value) {
      rates.push(value);
    },
    pause() {},
    resume() {},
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
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    open: () => {
      counters.open += 1;
    },
    SanctuaryAudio: audio,
    SanctuaryPlayer: player,
    SanctuaryMist: mist,
    VIDEOS_DATA: V1,
    VIDEOS_PEXELS_DATA: PX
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

  function fireDocument(type, extra) {
    const event = Object.assign(
      { type, target: document, preventDefault() {}, stopPropagation() {} },
      extra || {}
    );
    (documentListeners[type] || []).slice().forEach((handler) => handler(event));
  }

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
    element,
    body,
    documentElement,
    audioCalls,
    showCalls,
    rates,
    counters,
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

function swipeUp(harness) {
  const stage = harness.element('stage');
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 620 }] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 470 }] });
}

function swipeEntry(harness) {
  const portal = harness.element('entryPortal');
  portal.fire('touchstart', { touches: [{ clientX: 195, clientY: 700 }] });
  portal.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 560 }] });
}

async function runEntryGateFlow() {
  const idle = createHarness({});
  const entry = idle.element('entry');
  entry.fire('touchstart', { touches: [{ clientX: 195, clientY: 700 }] });
  entry.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 560 }] });
  await wait(40);
  check('entry: an up-swipe outside the portal does not open the session', idle.showCalls.length === 0, String(idle.showCalls.length));
  swipeEntry(idle);
  await wait(40);
  check('entry: an up-swipe on the portal opens the session', idle.showCalls.length === 1, String(idle.showCalls.length));
  idle.cleanup();

  const locked = createHarness({ storage: { 'sanctuary.door.until': Date.now() + 3600000 } });
  check('entry: the closed door is restored from storage', locked.element('entryLock').hidden === false);
  check('entry: the portal is hidden behind the closed door', locked.element('entryPortal').hidden === true);
  const lockedEntry = locked.element('entry');
  lockedEntry.fire('touchstart', { touches: [{ clientX: 100, clientY: 600 }] });
  lockedEntry.fire('touchend', { changedTouches: [{ clientX: 220, clientY: 600 }] });
  await wait(40);
  check('entry: a right swipe on the locked entrance opens the door', locked.element('entryLock').hidden === true, String(locked.element('entryLock').hidden));
  check('entry: the right swipe does not start the session', locked.showCalls.length === 0, String(locked.showCalls.length));
  locked.cleanup();

  const duplicate = createHarness({});
  const duplicateButton = duplicate.element('enterBtn');
  duplicateButton.fire('pointerup', { clientX: 195, clientY: 700 });
  duplicateButton.fire('pointerup', { clientX: 195, clientY: 700 });
  await wait(200);
  check('entry: a synthetic duplicate does not switch the database', (duplicate.sandbox.localStorage.getItem('sanctuary.db') || 'v1') === 'v1' && duplicate.showCalls.length === 0);
  await wait(320);
  check('entry: the synthetic duplicate is folded into one tap', duplicate.showCalls.length === 1, String(duplicate.showCalls.length));
  duplicate.cleanup();
}

async function runV1Flow() {
  const harness = createHarness({});
  const stage = harness.element('stage');

  swipeEntry(harness);
  await wait(60);
  check('v1: upward swipe on the entrance opens the session', harness.showCalls.length === 1, String(harness.showCalls.length));
  check(
    'v1: first frame plays its own track',
    JSON.stringify(harness.lastAudio()) === JSON.stringify([harness.lastShow().clip.soundCategory, harness.lastShow().clip.trackId]),
    JSON.stringify(harness.lastAudio())
  );

  const afterEnter = harness.showCalls.length;
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 600 }] });
  await wait(320);
  check('v1: hold slows the video to 0.45x', harness.rates.indexOf(0.45) !== -1, JSON.stringify(harness.rates));
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 600 }] });
  check('v1: hold keeps the frame in place', harness.showCalls.length === afterEnter);
  check('v1: hold restores 1x', harness.rates[harness.rates.length - 1] === 1, JSON.stringify(harness.rates));

  swipeUp(harness);
  swipeUp(harness);
  const secondFrame = harness.showCalls[1].clip;
  check('v1: two upward swipes move to the third frame', harness.showCalls.length === afterEnter + 2);
  stage.fire('touchstart', { touches: [{ clientX: 195, clientY: 400 }] });
  stage.fire('touchend', { changedTouches: [{ clientX: 195, clientY: 560 }] });
  check('v1: downward swipe returns to the previous frame', harness.lastShow().clip.id === secondFrame.id);

  stage.fire('wheel', { deltaY: 120 });
  check('v1: wheel moves forward', harness.showCalls.length === afterEnter + 4, String(harness.showCalls.length));

  for (let i = 0; i < 12; i += 1) swipeUp(harness);
  check('v1: mist opens on the 15th frame', harness.mist.active() === true);
  const mistClip = harness.lastShow().clip;
  check('v1: the mist frame is always fog or rain', ['fog', 'rain'].indexOf(mistClip.soundCategory) !== -1, mistClip.soundCategory + ' ' + mistClip.id);
  check(
    'v1: mist frame audio matches its scene',
    JSON.stringify(harness.lastAudio()) === JSON.stringify([mistClip.soundCategory, mistClip.trackId]),
    JSON.stringify(harness.lastAudio())
  );

  const mistOptions = harness.mist.options();
  if (mistOptions && mistOptions.onCleared) mistOptions.onCleared();
  await wait(2750);
  const handoff = harness.lastShow();
  check('v1: mist exit advances exactly one frame', handoff.clip.id !== mistClip.id);
  check(
    'v1: handoff frame audio matches its scene',
    JSON.stringify(harness.lastAudio()) === JSON.stringify([handoff.clip.soundCategory, handoff.clip.trackId]),
    JSON.stringify(harness.lastAudio())
  );

  for (let i = 0; i < 14; i += 1) swipeUp(harness);
  swipeUp(harness);
  await wait(60);
  const finale = harness.element('finale');
  check('v1: the 30th frame closes the door', finale.hidden === false);

  const cardButton = harness.element('cardButton');
  const lightbox = harness.element('lightbox');
  cardButton.fire('click');
  check('v1: the card opens the lightbox', lightbox.hidden === false);
  harness.element('lightboxClose').fire('click');
  check('v1: the close button hides the lightbox', lightbox.hidden === true);
  cardButton.fire('click');
  harness.fireDocument('keydown', { key: 'Escape' });
  check('v1: Escape closes the lightbox', lightbox.hidden === true);
  cardButton.fire('click');
  lightbox.fire('click', { target: lightbox });
  check('v1: tapping the backdrop closes the lightbox', lightbox.hidden === true);

  harness.element('giftBtn').fire('click');
  check('v1: the gift button keeps the finale usable without Web Share', finale.hidden === false);
  check(
    'v1: every shown frame received its own track',
    harness.showCalls.length === harness.audioCalls.length &&
      harness.showCalls.every(
        (call, index) =>
          JSON.stringify(harness.audioCalls[index]) === JSON.stringify([call.clip.soundCategory, call.clip.trackId])
      ),
    harness.showCalls.length + ' shows / ' + harness.audioCalls.length + ' tracks'
  );

  await wait(30);
  harness.cleanup();
}

async function flush() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
}

async function runAudioEngine() {
  const created = { filters: [], gains: [], sources: [], urls: [], timers: [] };
  function param(value) {
    return {
      value,
      schedule: [],
      setValueAtTime(next, time) {
        this.value = next;
        this.schedule.push(['set', next, time]);
      },
      linearRampToValueAtTime(next, time) {
        this.value = next;
        this.schedule.push(['ramp', next, time]);
      },
      exponentialRampToValueAtTime(next, time) {
        this.value = next;
        this.schedule.push(['exp', next, time]);
      },
      cancelScheduledValues() {
        this.schedule.push(['cancel']);
      }
    };
  }
  function context() {
    return {
      state: 'running',
      currentTime: 0,
      sampleRate: 44100,
      destination: {},
      createGain() {
        const node = {
          gain: param(1),
          disconnected: 0,
          connect() { return this; },
          disconnect() { this.disconnected += 1; }
        };
        created.gains.push(node);
        return node;
      },
      createBiquadFilter() {
        const node = {
          type: '',
          frequency: param(350),
          Q: param(1),
          gain: param(0),
          connect() { return this; },
          disconnect() {}
        };
        created.filters.push(node);
        return node;
      },
      createBufferSource() {
        const node = {
          buffer: null,
          loop: false,
          started: 0,
          stopped: 0,
          stopAt: 0,
          disconnected: 0,
          onended: null,
          connect() { return this; },
          start() { this.started += 1; },
          stop(at) { this.stopped += 1; this.stopAt = at; },
          disconnect() { this.disconnected += 1; }
        };
        created.sources.push(node);
        return node;
      },
      createBuffer() { return {}; },
      decodeAudioData(bytes, resolve) { resolve({ duration: 4 }); },
      resume() { return Promise.resolve(); },
      suspend() {}
    };
  }
  const sandbox = {
    document: { addEventListener() {}, hidden: false },
    fetch(url) {
      created.urls.push(url);
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
    },
    Promise,
    Map,
    Set,
    Math,
    Number,
    String,
    Boolean,
    isFinite
  };
  sandbox.window = sandbox;
  sandbox.window.setTimeout = function (fn, ms) {
    created.timers.push({ fn, ms });
    return created.timers.length;
  };
  sandbox.window.AudioContext = function () { return context(); };
  vm.createContext(sandbox);
  vm.runInContext(audioSrc, sandbox);
  const api = sandbox.window.SanctuaryAudio;

  api.play('fog', 'fog-01');
  await flush();
  created.sources.shift();
  const hp1 = created.filters[0];
  const hp2 = created.filters[1];
  const boxCut = created.filters[2];
  const bus = created.gains[0];
  check(
    'audio engine: play() unlocks the context without a separate unlock',
    api.isUnlocked() === true && created.filters.length === 3
  );
  check(
    'audio engine: two highpass filters are built',
    hp1 && hp2 && hp1.type === 'highpass' && hp2.type === 'highpass'
  );
  check(
    'audio engine: both highpass filters cut at 210 Hz / Q 0.71',
    hp1.frequency.value === 210 &&
      hp2.frequency.value === 210 &&
      hp1.Q.value === 0.71 &&
      hp2.Q.value === 0.71
  );
  check(
    'audio engine: the peaking box-cut sits at 260 Hz / Q 1.4 / -6 dB',
    boxCut && boxCut.type === 'peaking' && boxCut.frequency.value === 260 && boxCut.Q.value === 1.4 && boxCut.gain.value === -6
  );
  check('audio engine: bus gain is 0.28', bus.gain.value === 0.28);

  check('audio engine: the mapped S3 file is the one fetched', created.urls[0] === 'https://s3.twcstorage.ru/digital-sanctuary/audio/fog-01.mp3?v=19', String(created.urls[0]));
  check('audio engine: exactly one request per frame, no prefetch', created.urls.length === 1, String(created.urls.length));
  check('audio engine: the source loops', created.sources.length === 1 && created.sources[0].loop === true);
  check(
    'audio engine: voice attack is exponential to full in 750 ms',
    created.gains[1].gain.schedule.some((call) => call[0] === 'exp' && call[1] === 1 && Math.abs(call[2] - 0.75) < 1e-9)
  );
  check('audio engine: current track is fog-01', api.current() === 'fog-01');

  api.play('fog', 'fog-02');
  await flush();
  api.play('fog', 'fog-03');
  await flush();
  check('audio engine: same category holds one voice for three frames', created.sources.length === 1, String(created.sources.length));
  check('audio engine: three frames of one category cost one request', created.urls.length === 1, String(created.urls.length));

  api.play('fog', 'fog-04');
  check('audio engine: the old voice keeps playing while the buffer loads', created.sources[0].stopped === 0);
  await flush();
  check('audio engine: the fourth same-category frame crossfades', created.sources.length === 2 && api.current() === 'fog-04');
  check(
    'audio engine: the old voice fades out exponentially over 650 ms and stops',
    created.sources[0].stopped === 1 && Math.abs(created.sources[0].stopAt - 0.67) < 1e-9,
    String(created.sources[0].stopAt)
  );
  check(
    'audio engine: the release reaches the 0.0001 floor',
    created.gains[1].gain.schedule.some((call) => call[0] === 'exp' && call[1] === 0.0001 && Math.abs(call[2] - 0.65) < 1e-9)
  );

  api.play('water', 'water-02');
  await flush();
  check(
    'audio engine: a water frame plays the rebuilt water track',
    created.sources.length === 3 && api.current() === 'water-02',
    api.current()
  );
  check(
    'audio engine: the rebuilt water file is fetched with the v19 query',
    created.urls[created.urls.length - 1] === 'https://s3.twcstorage.ru/digital-sanctuary/audio/water-02.mp3?v=19',
    created.urls[created.urls.length - 1]
  );

  api.play('fog', 'fog-07');
  await flush();
  check('audio engine: a legacy alias resolves to a real file', api.current() === 'fog-02', api.current());
  check(
    'audio engine: the alias fetches the aliased URL',
    created.urls[created.urls.length - 1] === 'https://s3.twcstorage.ru/digital-sanctuary/audio/fog-02.mp3?v=19',
    created.urls[created.urls.length - 1]
  );

  api.setHold(true);
  check('audio engine: hold ducks the bus to 45%', Math.abs(bus.gain.value - 0.126) < 1e-9, String(bus.gain.value));
  api.setHold(false);
  api.setDepth(0.45);
  check('audio engine: mist depth 45%', Math.abs(bus.gain.value - 0.126) < 1e-9, String(bus.gain.value));
  api.setDepth(1);
  check('audio engine: depth restored to full', Math.abs(bus.gain.value - 0.28) < 1e-9, String(bus.gain.value));

  const scheduled = bus.gain.schedule.length;
  api.setDepth(1);
  check('audio engine: repeated depth updates do not reschedule the bus', bus.gain.schedule.length === scheduled, String(bus.gain.schedule.length - scheduled));

  api.setHold(true);
  check('audio engine: hold ducks the bus before the finale', Math.abs(bus.gain.value - 0.126) < 1e-9, String(bus.gain.value));
  const live = created.sources[created.sources.length - 1];
  const liveGain = created.gains[created.gains.length - 1];
  api.stop();
  check('audio engine: stop fades and stops the live voice', live.stopped === 1);
  check('audio engine: stopped state reports no track', api.current() === '');
  check(
    'audio engine: stop ramps the bus back to MUSIC_GAIN over 400 ms',
    Math.abs(bus.gain.value - 0.28) < 1e-9 &&
      bus.gain.schedule.some((call) => call[0] === 'exp' && Math.abs(call[1] - 0.28) < 1e-9 && Math.abs(call[2] - 0.4) < 1e-9),
    String(bus.gain.value)
  );
  check(
    'audio engine: every retired voice gets a fallback disconnect timer',
    created.timers.some((timer) => timer.ms >= 800),
    JSON.stringify(created.timers.map((timer) => timer.ms))
  );
  if (typeof live.onended === 'function') live.onended();
  check('audio engine: releasing a voice disconnects source and gain', live.disconnected === 1 && liveGain.disconnected === 1);
}

async function runSuspendedAudioEngine() {
  const created = { sources: [], resumes: [] };
  function param(value) {
    return {
      value,
      setValueAtTime(next) { this.value = next; },
      linearRampToValueAtTime(next) { this.value = next; },
      exponentialRampToValueAtTime(next) { this.value = next; },
      cancelScheduledValues() {}
    };
  }
  let current = null;
  function context() {
    return {
      state: 'running',
      currentTime: 0,
      sampleRate: 44100,
      destination: {},
      createGain() {
        return { gain: param(1), connect() { return this; }, disconnect() {} };
      },
      createBiquadFilter() {
        return { type: '', frequency: param(350), Q: param(1), gain: param(0), connect() { return this; }, disconnect() {} };
      },
      createBufferSource() {
        const node = {
          buffer: null,
          loop: false,
          connect() { return this; },
          start() { created.sources.push(node); },
          stop() {},
          disconnect() {}
        };
        return node;
      },
      createBuffer() { return {}; },
      decodeAudioData(bytes, resolve) { resolve({ duration: 4 }); },
      resume() {
        return new Promise((resolve) => {
          created.resumes.push({ resolve, context: this });
        });
      },
      suspend() {}
    };
  }
  const listeners = {};
  const sandbox = {
    document: {
      hidden: false,
      addEventListener(type, handler) { listeners[type] = handler; }
    },
    fetch() {
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
    },
    Promise,
    Map,
    Set,
    Math,
    Number,
    String,
    Boolean,
    isFinite
  };
  sandbox.window = sandbox;
  sandbox.window.setTimeout = function () { return 0; };
  sandbox.window.AudioContext = function () {
    current = context();
    return current;
  };
  vm.createContext(sandbox);
  vm.runInContext(audioSrc, sandbox);
  const api = sandbox.window.SanctuaryAudio;

  api.unlock();
  created.sources.length = 0;
  current.state = 'suspended';
  api.play('fog', 'fog-01');
  await flush();
  check('audio engine: no voice starts while the context is suspended', created.sources.length === 0, String(created.sources.length));
  check('audio engine: starting a voice resumes the suspended context', created.resumes.length === 1, String(created.resumes.length));
  if (created.resumes.length) {
    current.state = 'running';
    created.resumes.shift().resolve();
  }
  await flush();
  check('audio engine: the voice starts after the resume resolves', created.sources.length === 1, String(created.sources.length));

  current.state = 'interrupted';
  api.play('water', 'water-02');
  await flush();
  check("audio engine: iOS 'interrupted' blocks the start", created.sources.length === 1, String(created.sources.length));
  check("audio engine: iOS 'interrupted' asks for a resume", created.resumes.length === 1, String(created.resumes.length));
  if (created.resumes.length) {
    current.state = 'running';
    created.resumes.shift().resolve();
  }
  await flush();
  check(
    "audio engine: the voice starts after the interrupted resume on the rebuilt water track",
    created.sources.length === 2 && api.current() === 'water-02',
    String(created.sources.length) + ' ' + api.current()
  );

  current.state = 'suspended';
  listeners.touchstart();
  check('audio engine: touchstart restores a suspended context', created.resumes.length === 1, String(created.resumes.length));
  listeners.pointerdown();
  check('audio engine: pointerdown restores a suspended context', created.resumes.length === 2, String(created.resumes.length));
  listeners.keydown();
  check('audio engine: keydown restores a suspended context', created.resumes.length === 3, String(created.resumes.length));
}

async function runPexelsFlow() {
  const harness = createHarness({});
  const entryFooter = harness.element('entryFooter');
  const enterBtn = harness.element('enterBtn');
  const stage = harness.element('stage');

  check('flow: v1 footer counts 30 scenes', /01 \/ 030/.test(entryFooter.textContent), entryFooter.textContent);

  harness.fireWindow('beforeinstallprompt', { preventDefault() {} });
  const installOffer = harness.element('installOffer');
  check('flow: install offer appears with the native prompt', installOffer.hidden === false);

  let prompted = 0;
  harness.sandbox.__prompt = () => {
    prompted += 1;
  };
  harness.fireWindow('beforeinstallprompt', {
    preventDefault() {},
    prompt: harness.sandbox.__prompt,
    userChoice: Promise.resolve({ outcome: 'dismissed' })
  });
  harness.element('installBtn').fire('click');
  check('flow: install button calls prompt()', prompted === 1, String(prompted));

  enterBtn.fire('pointerup', { clientX: 195, clientY: 700 });
  await wait(140);
  enterBtn.fire('pointerup', { clientX: 195, clientY: 700 });
  check('flow: double tap switches to PEXELS', /pexels/.test(harness.sandbox.localStorage.getItem('sanctuary.db') || ''), String(harness.sandbox.localStorage.getItem('sanctuary.db')));
  check('flow: the golden ring confirms the switch', enterBtn.classList.contains('is-switched'));
  check('flow: footer shows PEXELS', /PEXELS • 01 \/ 030/.test(entryFooter.textContent), entryFooter.textContent);

  entryFooter.fire('pointerup', { clientX: 195, clientY: 820 });
  await wait(140);
  entryFooter.fire('pointerup', { clientX: 195, clientY: 820 });
  check('flow: double tap on the footer switches back to V1', (harness.sandbox.localStorage.getItem('sanctuary.db') || '') === 'v1', String(harness.sandbox.localStorage.getItem('sanctuary.db')));
  check('flow: footer shows V1', /V1 • 01 \/ 030/.test(entryFooter.textContent), entryFooter.textContent);

  enterBtn.fire('pointerup', { clientX: 195, clientY: 700 });
  await wait(140);
  enterBtn.fire('pointerup', { clientX: 195, clientY: 700 });
  check('flow: double tap returns to PEXELS', /pexels/.test(harness.sandbox.localStorage.getItem('sanctuary.db') || ''), String(harness.sandbox.localStorage.getItem('sanctuary.db')));
  check('flow: counter stays 01 / 030 on PEXELS', /PEXELS • 01 \/ 030/.test(entryFooter.textContent), entryFooter.textContent);

  await wait(120);
  enterBtn.fire('pointerup', { clientX: 195, clientY: 700 });
  await wait(200);
  check('flow: a single tap waits for the double-tap window', harness.showCalls.length === 0, String(harness.showCalls.length));
  await wait(320);
  check('flow: single tap enters the session', harness.showCalls.length === 1, String(harness.showCalls.length));
  check('flow: fullscreen requested inside the entrance gesture', harness.counters.fullscreen === 1, String(harness.counters.fullscreen));
  const first = harness.lastShow().clip;
  check('flow: first frame is PEXELS #1', first.id === PX[0].id, first.id);
  check(
    'flow: first frame plays its own track',
    JSON.stringify(harness.lastAudio()) === JSON.stringify([PX[0].soundCategory, PX[0].trackId]),
    JSON.stringify(harness.lastAudio())
  );

  for (let i = 0; i < 14; i += 1) swipeUp(harness);
  check('flow: 15th frame reached', harness.showCalls.length === 15, String(harness.showCalls.length));
  check('flow: 15th frame is PEXELS #15', harness.lastShow().clip.id === PX[14].id, harness.lastShow().clip.id);
  check('flow: mist starts on the 15th frame', harness.mist.active() === true);
  const mistOpts = harness.mist.options();
  check('flow: mist exposes onCleared', Boolean(mistOpts && typeof mistOpts.onCleared === 'function'));
  check('flow: mist frame is fog/rain', ['fog', 'rain'].indexOf(PX[14].soundCategory) !== -1, PX[14].soundCategory);

  const blocked = harness.showCalls.length;
  swipeUp(harness);
  check('flow: swipes are captured while the mist is active', harness.showCalls.length === blocked, String(harness.showCalls.length));

  if (mistOpts && mistOpts.onCleared) mistOpts.onCleared();
  await wait(2750);
  check('flow: mist exit lands on the 16th frame', harness.lastShow().clip.id === PX[15].id, harness.lastShow().clip.id);
  check(
    'flow: 16th frame audio matches its scene',
    JSON.stringify(harness.lastAudio()) === JSON.stringify([PX[15].soundCategory, PX[15].trackId]),
    JSON.stringify(harness.lastAudio())
  );

  for (let i = 15; i < 29; i += 1) swipeUp(harness);
  check('flow: 30th frame reached', harness.lastShow().clip.id === PX[29].id, harness.lastShow().clip.id);
  swipeUp(harness);
  await wait(80);
  const finale = harness.element('finale');
  check('flow: the door closes on the finale', finale.hidden === false);
  check('flow: the two hour lock is stored', Number(harness.sandbox.localStorage.getItem('sanctuary.door.until')) > Date.now());
  check('flow: restart is hidden while the door is closed', harness.element('restartBtn').hidden === true);
  check('flow: card is rendered on the finale', harness.element('sessionCard').toDataURL() === 'data:image/png;base64,AAAA');

  const digits = harness.element('timerDigits');
  digits.fire('touchend', { changedTouches: [{ clientX: 1, clientY: 1 }] });
  digits.fire('touchend', { changedTouches: [{ clientX: 1, clientY: 1 }] });
  await wait(30);
  check('flow: secret double tap opens the door', harness.element('restartBtn').hidden === false);
  check('flow: lock cleared in storage', harness.sandbox.localStorage.getItem('sanctuary.door.until') === null);

  harness.element('restartBtn').fire('click');
  await wait(30);
  check('flow: restart reopens the session', finale.hidden === true && harness.lastShow().clip.id === PX[0].id);
  check(
    'flow: every shown PEXELS frame received its own track',
    harness.showCalls.length === harness.audioCalls.length &&
      harness.showCalls.every(
        (call, index) =>
          JSON.stringify(harness.audioCalls[index]) === JSON.stringify([call.clip.soundCategory, call.clip.trackId])
      ),
    harness.showCalls.length + ' shows / ' + harness.audioCalls.length + ' tracks'
  );

  const ruButton = harness.langButtons[1];
  harness.element('lang').fire('click', { target: ruButton });
  check('flow: RU translates the document', harness.documentElement.lang === 'ru');
  check('flow: RU translates the entrance', /КОСНИТЕСЬ/.test(harness.element('entryPrompt').textContent), harness.element('entryPrompt').textContent);
  check('flow: RU translates the lock screen', /Пространство отдыхает/.test(harness.element('entryLockKicker').textContent), harness.element('entryLockKicker').textContent);
  check('flow: RU translates the installed screen', /установлено/.test(harness.element('installedTitle').textContent), harness.element('installedTitle').textContent);
  check('flow: RU translates the finale button', /Войти снова/.test(harness.element('restartBtn').textContent), harness.element('restartBtn').textContent);
  check('flow: language persisted', harness.sandbox.localStorage.getItem('sanctuary.lang') === 'ru');

  harness.cleanup();
}

async function runGiftFlow() {
  const harness = createHarness({ search: '?gift=1' });
  const note = harness.element('entryNote');
  check('gift: greeting shown on the entrance', note.hidden === false && /3 minutes of silence/.test(note.textContent), note.textContent);

  harness.element('enterBtn').fire('pointerup', { clientX: 195, clientY: 700 });
  await wait(500);
  for (let i = 0; i < 14; i += 1) swipeUp(harness);
  const mistOpts = harness.mist.options();
  if (mistOpts && mistOpts.onCleared) mistOpts.onCleared();
  await wait(2750);
  for (let i = 15; i < 29; i += 1) swipeUp(harness);
  swipeUp(harness);
  await wait(60);
  check('gift: no two hour lock for a gift', harness.sandbox.localStorage.getItem('sanctuary.door.until') === null);
  check('gift: restart is offered immediately', harness.element('restartBtn').hidden === false);
  check('gift: countdown hidden', harness.element('finaleTime').hidden === true);
  check('gift: finale note speaks about the gift', /gift is already yours/.test(harness.element('finaleNote').textContent), harness.element('finaleNote').textContent);
  harness.cleanup();
}

async function runInstallFlow() {
  const harness = createHarness({ ios: true });
  const sheet = harness.element('iosSheet');
  harness.element('installBtn').fire('click');
  check('ios: install opens the Safari sheet', sheet.hidden === false);
  harness.element('iosBrowserLink').fire('click', { preventDefault() {} });
  check('ios: browser link opens a new tab', harness.counters.open === 1 && sheet.hidden === true);

  harness.fireWindow('appinstalled');
  const installed = harness.element('installed');
  check('install: installed screen appears', installed.hidden === false);
  harness.element('installedBtn').fire('click');
  await wait(340);
  check('install: installed screen opens the sanctuary', installed.hidden === true && harness.showCalls.length === 1);
  harness.cleanup();
}

async function runOnlineHeadCheck() {
  const idsToCheck = TRACKS.slice();
  const results = await Promise.all(
    idsToCheck.map(async (id) => {
      try {
        const response = await fetch('https://s3.' + 'twcstorage.ru/digital-sanctuary/audio/' + id + '.mp3', { method: 'HEAD' });
        return { id, ok: response.ok, status: response.status };
      } catch (error) {
        return { id, ok: false, status: error.message };
      }
    })
  );
  const bad = results.filter((item) => !item.ok);
  check('online: all live MP3s answer HEAD 200', bad.length === 0, bad.map((item) => item.id + '=' + item.status).join(','));
  return results;
}

(async function main() {
  check('audio: fetch base points at the verified bucket', /s3\.' \+ BUCKET \+ '\/digital-sanctuary\/audio\//.test(audioSrc));

  await runAudioEngine();
  await runSuspendedAudioEngine();
  await runEntryGateFlow();
  await runPexelsFlow();
  await runV1Flow();
  await runGiftFlow();
  await runInstallFlow();

  if (process.argv.indexOf('--online') !== -1) {
    const results = await runOnlineHeadCheck();
    const okCount = results.filter((item) => item.ok).length;
    console.log('HEAD audio: ' + okCount + '/' + results.length + ' tracks reachable');
  }

  console.log('');
  console.log('checks passed: ' + passed);
  console.log('checks failed: ' + failures.length);
  if (failures.length) {
    console.log('');
    failures.forEach((failure) => console.log('FAIL ' + failure));
    process.exitCode = 1;
  } else {
    console.log('all v19 checks passed');
  }
})().catch((error) => {
  console.error('HARNESS CRASH', error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
