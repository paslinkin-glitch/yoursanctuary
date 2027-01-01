'use strict';

/*
 * Yoursanctuary — buffering veil audit (v173).
 * node scripts/check_buffer.js
 *
 * Static: the overlay contract in index.html/style.css/sw.js and the debug
 * panel's quality/network lines. Runtime: buffer.js on a fake two-slot media
 * element pair with a controlled clock — waiting/stalled dim, the two-second
 * silk line, playing lifts both, handover and pause settle.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'app');
const read = (file) => {
  const appFile = path.join(APP, file);
  return fs.readFileSync(fs.existsSync(appFile) ? appFile : path.join(ROOT, file), 'utf8');
};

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

const html = read('index.html');
const css = read('style.css');
const bufferSource = read('buffer.js');
const diagnosticsSource = read('diagnostics.js');
const swSource = read('sw.js');
const VERSION = (swSource.match(/const VERSION = '(\d+)'/) || [])[1] || '0';

/* ---------------------------------------------------------- static contract */

check('markup: the veil and the silk line exist',
  html.indexOf('id="videoBufferVeil"') !== -1 && html.indexOf('id="videoBufferNote"') !== -1);
check('markup: the line is a polite status, hidden until the second is up',
  /id="videoBufferNote"[^>]*role="status"[^>]*aria-live="polite"[^>]*aria-hidden="true"/.test(html));
check('markup: the module loads after the player and before the app shell',
  html.indexOf('./buffer.js') !== -1 &&
  html.indexOf('./buffer.js') > html.indexOf('./player.js') &&
  html.indexOf('./buffer.js') < html.indexOf('./app.js'));
check('shell: buffer.js is part of the versioned shell',
  swSource.indexOf("'./buffer.js?v=" + VERSION + "'") !== -1 &&
  new RegExp("const VERSION = '" + VERSION + "';").test(swSource));

check('css: the veil is --void at fifteen percent, easing over one second',
  /\.video-buffer-veil\s*\{[^}]*background:var\(--void\)[^}]*opacity:0[^}]*transition:opacity 1000ms var\(--ease\)/.test(css) &&
  /\.video-buffer-veil\.is-buffering\s*\{\s*opacity:\.15;\s*\}/.test(css));
check('css: the line is Manrope 300 in --silk at sixty percent',
  /\.video-buffer-note\s*\{[^}]*color:var\(--silk\)[^}]*font:300[^}]*var\(--sans\)/.test(css) &&
  /\.video-buffer-note\.is-visible\s*\{\s*opacity:\.6;/.test(css));
check('css: the line fades in slowly and leaves quickly',
  /\.video-buffer-note\s*\{[^}]*transition:opacity 300ms ease-out/.test(css) &&
  /\.video-buffer-note\.is-visible\s*\{\s*opacity:\.6;\s*transition:opacity 900ms var\(--ease\);/.test(css));
check('css: the veil sits above the picture and below the HUD',
  /\.video-buffer-veil\s*\{[^}]*z-index:\s*4/.test(css) &&
  /\.video-buffer-note\s*\{[^}]*z-index:\s*4/.test(css) &&
  /\.hud\s*\{[^}]*z-index:\s*5/.test(css));
// Match the veil and note in every media query, including their pseudo-elements.
// A version comment cannot delimit CSS after a stylesheet reorganization.
const bufferRules = css.replace(/\/\*[\s\S]*?\*\//g, '')
  .match(/[^{}]*\.video-buffer-(?:veil|note)\b[^{}]*\{[^{}]*\}/g) || [];
check('css: no spinner, blur or blend mode is introduced',
  bufferRules.length >= 4 && bufferRules.every(rule =>
    !/(?:animation(?:-name)?|filter|mix-blend-mode)\s*:/i.test(rule)));
check('css: reduced motion keeps the plain, instant change',
  /@media\(prefers-reduced-motion:reduce\) \{\s*\.video-buffer-veil,\.video-buffer-note \{ transition:none; \}/.test(css));

check('copy: the line appears after two seconds with the agreed wording',
  /var NOTE_DELAY_MS = 2000;/.test(bufferSource) &&
  bufferSource.indexOf("'Настраиваем кадры...'") !== -1 &&
  bufferSource.indexOf("'Tuning the frames...'") !== -1);
check('events: waiting and stalled arm the veil; playing, pause and error clear it',
  /addEventListener\('waiting', onStall\)/.test(bufferSource) &&
  /addEventListener\('stalled', onStall\)/.test(bufferSource) &&
  /addEventListener\('playing', onPlay\)/.test(bufferSource) &&
  /addEventListener\('pause', onPause\)/.test(bufferSource) &&
  /addEventListener\('error', onError\)/.test(bufferSource));
check('diagnostics: quality on the wire and the radio state stay visible',
  /function networkLine\(\)/.test(diagnosticsSource) &&
  /function qualityOf\(url\)/.test(diagnosticsSource) &&
  /'NET: ' \+ networkLine\(\)/.test(diagnosticsSource) &&
  /'SRC: ' \+ sourceLine\(video, spare\)/.test(diagnosticsSource) &&
  new RegExp("PANEL_VERSION = '" + VERSION + "'").test(diagnosticsSource));
check('diagnostics: the veil state is reported while it is up',
  /window\.SanctuaryBuffer/.test(diagnosticsSource) && /buffer\.active/.test(diagnosticsSource));

/* -------------------------------------------------------------- fake media */

function createClassList() {
  const set = new Set();
  return {
    add(...names) { names.forEach((name) => name && set.add(name)); },
    remove(...names) { names.forEach((name) => set.delete(name)); },
    contains(name) { return set.has(name); },
    toggle(name, force) {
      const on = force === undefined ? !set.has(name) : Boolean(force);
      if (on) set.add(name); else set.delete(name);
      return on;
    }
  };
}

function createElement(id) {
  const listeners = {};
  return {
    id,
    classList: createClassList(),
    attrs: {},
    textContent: '',
    paused: false,
    currentTime: 0,
    readyState: 4,
    addEventListener(type, handler) { (listeners[type] = listeners[type] || []).push(handler); },
    removeEventListener() {},
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; },
    fire(type) {
      const event = { type, target: this };
      (listeners[type] || []).slice().forEach((handler) => handler.call(this, event));
    }
  };
}

function createHarness(options) {
  const opts = options || {};
  let now = 0;
  let nextTimer = 1;
  const timers = new Map();
  const documentListeners = {};

  function later(fn, ms) {
    const id = nextTimer++;
    timers.set(id, { fn, at: now + Math.max(0, Number(ms) || 0) });
    return id;
  }
  function clear(id) { timers.delete(id); }
  function tick(ms) {
    now += Math.max(0, Number(ms) || 0);
    for (;;) {
      let due = null;
      timers.forEach((timer, id) => {
        if (timer.at <= now && (!due || timer.at < due.timer.at)) due = { id, timer };
      });
      if (!due) break;
      timers.delete(due.id);
      due.timer.fn();
    }
  }

  const elements = {
    playerCurrent: createElement('playerCurrent'),
    playerNext: createElement('playerNext'),
    videoBufferVeil: createElement('videoBufferVeil'),
    videoBufferNote: createElement('videoBufferNote'),
    videoLoopVeil: createElement('videoLoopVeil'),
    stage: createElement('stage'),
    body: createElement('body'),
    html: createElement('html')
  };
  elements.body.classList.add('is-inside');
  elements.html.lang = opts.lang === 'en' ? 'en' : 'ru';

  const document = {
    readyState: 'complete',
    hidden: false,
    body: elements.body,
    documentElement: elements.html,
    getElementById(id) { return elements[id] || null; },
    addEventListener(type, handler) {
      (documentListeners[type] = documentListeners[type] || []).push(handler);
    }
  };

  const sandbox = {
    console, Date, Math, Number, String, Boolean, isFinite,
    document,
    setTimeout: later,
    clearTimeout: clear
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(bufferSource, sandbox, { filename: 'buffer.js' });

  return {
    sandbox,
    elements,
    buffer: sandbox.SanctuaryBuffer,
    tick,
    timers
  };
}

/* ------------------------------------------------------------------ runtime */

const h = createHarness();
const current = h.elements.playerCurrent;
const spare = h.elements.playerNext;
const veil = h.elements.videoBufferVeil;
const note = h.elements.videoBufferNote;

check('runtime: the module exposes its state',
  h.buffer && typeof h.buffer.active === 'function' && typeof h.buffer.state === 'function');

current.classList.add('is-current');
current.fire('waiting');
check('runtime: waiting dims the visible frame at once',
  veil.classList.contains('is-buffering') && !note.classList.contains('is-visible'));
check('runtime: no line inside the first two seconds', (h.tick(1999), !note.classList.contains('is-visible')));
h.tick(1);
check('runtime: the line arrives at two seconds in Manrope silk',
  note.classList.contains('is-visible') && note.textContent === 'Настраиваем кадры...' &&
  note.getAttribute('aria-hidden') === 'false');
check('runtime: the state reports the stall and the note',
  h.buffer.state().active === true && h.buffer.state().note === true);

current.fire('playing');
check('runtime: playing lifts the veil and the line together',
  !veil.classList.contains('is-buffering') && !note.classList.contains('is-visible') &&
  note.getAttribute('aria-hidden') === 'true');
h.tick(3000);
check('runtime: the cleared timer never brings the line back', !note.classList.contains('is-visible'));

/* A stall event is the same signal as waiting. */
current.fire('stalled');
check('runtime: stalled dims the same way', veil.classList.contains('is-buffering'));
current.fire('pause');
check('runtime: a pause settles before the line can appear',
  !veil.classList.contains('is-buffering') && (h.tick(2500), !note.classList.contains('is-visible')));

/* Only the picture that is really on screen is allowed to dim. */
spare.fire('waiting');
check('runtime: the spare slot never dims the stage', !veil.classList.contains('is-buffering'));

/* A closed session and a paused stage are silent. */
h.elements.body.classList.remove('is-inside');
current.fire('waiting');
check('runtime: the entry screen never shows the veil', !veil.classList.contains('is-buffering'));
h.elements.body.classList.add('is-inside');
h.elements.stage.classList.add('is-paused');
current.fire('waiting');
check('runtime: a paused stage never shows the veil', !veil.classList.contains('is-buffering'));
h.elements.stage.classList.remove('is-paused');

/* A repeated waiting must not restart the two-second clock. */
current.fire('waiting');
h.tick(1500);
current.fire('waiting');
h.tick(500);
check('runtime: a repeated waiting does not postpone the line',
  note.classList.contains('is-visible'));

/* Leaving the stalled slot behind settles at the handover. */
current.classList.remove('is-current');
spare.classList.add('is-current');
spare.currentTime = 1;
spare.fire('timeupdate');
check('runtime: a scene handover settles the old stall',
  !veil.classList.contains('is-buffering') && !note.classList.contains('is-visible'));

/* Real progress is enough, even if playing never fires again. */
current.classList.add('is-current');
spare.classList.remove('is-current');
current.currentTime = 2;
current.fire('waiting');
current.currentTime = 2.4;
current.fire('timeupdate');
check('runtime: advancing time settles the veil without a playing event',
  !veil.classList.contains('is-buffering'));

/* English follows the document language. */
const en = createHarness({ lang: 'en' });
en.elements.playerCurrent.classList.add('is-current');
en.elements.playerCurrent.fire('waiting');
en.tick(2000);
check('runtime: the line speaks the document language',
  en.elements.videoBufferNote.textContent === 'Tuning the frames...');

/* Reports the real result. */
const total = passed + failures.length;
if (failures.length) {
  console.log('FAILED ' + failures.length + ' of ' + total);
  failures.forEach((failure) => console.log('  - ' + failure));
  process.exitCode = 1;
} else {
  console.log('OK ' + passed + ' checks');
}
