'use strict';

/*
 * Yoursanctuary v35 — audit regression checks.
 * node scripts/check_v35.js
 *
 * Covers the P1/P2/P3 items closed in v35: mobile 720p selection, onError
 * retry/fallback, stable start notification, audio warm-up cache, 30-track
 * rotation, session state reset, gift database propagation, service-worker
 * shell install and cache-busting.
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

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const STORAGE = 'https://s3.twcstorage.ru/digital-sanctuary/audio/';

/* --------------------------------------------------------------- playback */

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

class FakeVideo {
  constructor(id) {
    this.id = id;
    this.classList = new ClassList();
    this.style = { setProperty() {} };
    this.attrs = {};
    this.dataset = {};
    this.listeners = {};
    this.readyState = 0;
    this.paused = true;
    this.duration = 7;
    this.currentTime = 0;
    this.playbackRate = 1;
    this.error = null;
    this.loads = 0;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  load() {
    this.loads += 1;
  }
  addEventListener(type, handler) {
    (this.listeners[type] = this.listeners[type] || []).push(handler);
  }
  removeEventListener(type, handler) {
    if (!this.listeners[type]) return;
    this.listeners[type] = this.listeners[type].filter((item) => item !== handler);
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  getAttribute(name) {
    return this.attrs[name] === undefined ? null : this.attrs[name];
  }
  fire(type) {
    (this.listeners[type] || []).slice().forEach((handler) => handler({ type }));
  }
}

function createPlayerHarness(options) {
  const opts = options || {};
  const videos = {
    playerCurrent: new FakeVideo('playerCurrent'),
    playerNext: new FakeVideo('playerNext')
  };
  const document = {
    readyState: 'complete',
    documentElement: { clientWidth: 1200 },
    addEventListener() {},
    removeEventListener() {},
    getElementById(id) {
      return videos[id] || null;
    }
  };
  const navigator = {
    userAgent: opts.mobile
      ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36'
      : 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120',
    platform: opts.mobile ? 'Linux armv8l' : 'Linux x86_64',
    maxTouchPoints: opts.mobile ? 5 : 0,
    connection: {
      saveData: Boolean(opts.saveData),
      effectiveType: opts.effectiveType || '4g'
    }
  };
  const sandbox = {
    console,
    Math,
    Promise,
    Date,
    setTimeout,
    clearTimeout,
    document,
    navigator,
    devicePixelRatio: 3,
    innerWidth: 1200
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('player.js'), sandbox);
  return {
    player: sandbox.SanctuaryPlayer,
    videos,
    navigator,
    active: () => (videos.playerCurrent.classList.contains('is-current') ? videos.playerCurrent : videos.playerNext)
  };
}

const CLIP = {
  id: 'scene-01',
  url: 'https://s3.twcstorage.ru/digital-sanctuary/mp4-720-new/scene-01.mp4',
  url720: 'https://s3.twcstorage.ru/digital-sanctuary/mp4-720-new/scene-01.mp4',
  url1080: 'https://s3.twcstorage.ru/digital-sanctuary/mp4-1080-new/scene-01.mp4'
};

function runPlaybackChecks() {
  const mobile = createPlayerHarness({ mobile: true });
  check('player P1: a phone receives the 720p stream', mobile.player.pickUrl(CLIP) === CLIP.url720,
    mobile.player.pickUrl(CLIP));
  check('player P1: a phone snapshot reports the mobile flag', mobile.player.snapshot().mobile === true);

  const desktop = createPlayerHarness({});
  check('player P1: a desktop receives the 1080p stream', desktop.player.pickUrl(CLIP) === CLIP.url1080,
    desktop.player.pickUrl(CLIP));

  const light = createPlayerHarness({ effectiveType: '3g' });
  check('player P1: a slow desktop connection falls back to 720p', light.player.pickUrl(CLIP) === CLIP.url720);

  const saver = createPlayerHarness({ saveData: true });
  check('player P1: Data Saver falls back to 720p', saver.player.pickUrl(CLIP) === CLIP.url720);

  check('player P1: 720p fallback still works without url720',
    createPlayerHarness({ mobile: true }).player.pickUrl({ id: 'x', url1080: 'h', url: 'l' }) === 'h');
}

async function runStartNotificationChecks() {
  const harness = createPlayerHarness({});
  const starts = [];
  harness.player.onStart = (clip) => starts.push(clip);

  harness.player.show(CLIP);
  const video = harness.videos.playerNext;
  check('player P3: show() starts loading the incoming clip', video.getAttribute('src') === CLIP.url1080);

  // A network change must not invalidate the already chosen source.
  harness.navigator.connection.effectiveType = '3g';
  video.readyState = 2;
  video.fire('loadeddata');
  await wait(20);

  check('player P3: start notification survives a connection change', starts.length === 1 && starts[0] === CLIP,
    String(starts.length) + ' / ' + video.getAttribute('src'));
  check('player P3: the clip is promoted after loading', harness.player.snapshot().clip === 'scene-01');
}

async function runRetryChecks() {
  const failing = createPlayerHarness({});
  const errors = [];
  failing.player.onError = (clip) => errors.push(clip);
  failing.player.show(CLIP);
  const video = failing.videos.playerNext;
  video.readyState = 0;
  video.error = { code: 4 };

  video.fire('error');
  await wait(40);
  check('player P2: a failed load is retried once', video.loads >= 2, String(video.loads));
  check('player P2: a retry is not reported as an error immediately', errors.length === 0);
  await wait(1300);
  check('player P2: a second failure calls onError with the clip', errors.length === 1 && errors[0] === CLIP,
    String(errors.length));

  const recovering = createPlayerHarness({});
  const recoveredErrors = [];
  recovering.player.onError = (clip) => recoveredErrors.push(clip);
  recovering.player.show(CLIP);
  const retried = recovering.videos.playerNext;
  retried.error = { code: 4 };
  retried.fire('error');
  await wait(40);
  retried.readyState = 2;
  retried.fire('loadeddata');
  await wait(30);
  check('player P2: the retry can still recover', recoveredErrors.length === 0 &&
    recovering.player.snapshot().clip === 'scene-01', String(recoveredErrors.length));
}

/* ------------------------------------------------------------------ audio */

class FakeParam {
  constructor(value) {
    this.value = value || 0;
  }
  cancelScheduledValues() {}
  setValueAtTime(value) {
    this.value = value;
  }
  exponentialRampToValueAtTime(value) {
    this.value = value;
  }
  linearRampToValueAtTime(value) {
    this.value = value;
  }
}

class FakeNode {
  connect() {
    return this;
  }
  disconnect() {}
}

class FakeSource extends FakeNode {
  start() {
    this.started = true;
  }
  stop() {}
}

class FakeGain extends FakeNode {
  constructor() {
    super();
    this.gain = new FakeParam(1);
  }
}

class FakeFilter extends FakeNode {
  constructor() {
    super();
    this.type = '';
    this.frequency = new FakeParam(0);
    this.Q = new FakeParam(1);
    this.gain = new FakeParam(0);
  }
}

function createFakeAudioContext(harness) {
  return class FakeAudioContext {
    constructor(options) {
      this.options = options || null;
      this.state = 'running';
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.destination = new FakeNode();
      harness.contexts.push(this);
    }
    createGain() {
      return new FakeGain();
    }
    createBiquadFilter() {
      return new FakeFilter();
    }
    createBufferSource() {
      return new FakeSource();
    }
    createBuffer(channels, length, rate) {
      return { duration: length / (rate || 44100) };
    }
    decodeAudioData(bytes, success) {
      harness.decodes += 1;
      const buffer = { duration: 8 };
      if (typeof success === 'function') success(buffer);
      return Promise.resolve(buffer);
    }
    suspend() {
      this.state = 'suspended';
      return Promise.resolve();
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
  };
}

function createAudioHarness() {
  const harness = {
    fetches: [],
    decodes: 0,
    contexts: [],
    timers: new Set(),
    documentListeners: {}
  };

  const document = {
    hidden: false,
    addEventListener(type, handler) {
      (harness.documentListeners[type] = harness.documentListeners[type] || []).push(handler);
    },
    removeEventListener() {}
  };

  const fetchStub = (url) => {
    harness.fetches.push(String(url));
    return Promise.resolve({
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8))
    });
  };

  function later(fn, ms) {
    const id = setTimeout(function () {
      harness.timers.delete(id);
      fn();
    }, ms || 0);
    harness.timers.add(id);
    return id;
  }
  function cancel(id) {
    harness.timers.delete(id);
    clearTimeout(id);
    clearInterval(id);
  }

  const sandbox = {
    console,
    Math,
    Promise,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Error,
    Date,
    JSON,
    document,
    navigator: { userAgent: 'check' },
    fetch: fetchStub,
    setTimeout: later,
    clearTimeout: cancel,
    setInterval: later,
    clearInterval: cancel
  };
  sandbox.window = sandbox;
  sandbox.AudioContext = createFakeAudioContext(harness);

  const source = read('audio.js').replace(
    'window.SanctuaryAudio = api;',
    'window.SanctuaryAudio = api;\n' +
    '  window.__audio = { tracks: LIVE_AUDIO_TRACKS, pools: CATEGORY_POOLS, limit: CACHE_LIMIT,\n' +
    '    fadeIn: FADE_IN_SECONDS, fadeOut: FADE_OUT_SECONDS, cache: bufferCache };\n'
  );

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);

  function cleanup() {
    try { sandbox.SanctuaryAudio.stop(); } catch (_) {}
    harness.timers.forEach((id) => {
      clearTimeout(id);
      clearInterval(id);
    });
    harness.timers.clear();
  }

  return {
    audio: sandbox.SanctuaryAudio,
    internals: sandbox.__audio,
    fetches: harness.fetches,
    decodes: () => harness.decodes,
    contexts: harness.contexts,
    cleanup
  };
}

async function runAudioChecks() {
  const raw = createAudioHarness();
  check('audio P2: warm() is inert before the context is unlocked',
    raw.audio.warm('calm', 'city-01', 1) === false);
  raw.cleanup();

  const harness = createAudioHarness();
  check('audio P2: unlock succeeds', harness.audio.unlock() === true);
  const context = harness.contexts[0];
  check('audio P2: AudioContext uses an interactive latency hint',
    Boolean(context && context.options && context.options.latencyHint === 'interactive'),
    JSON.stringify(context && context.options));

  check('audio P2: decoded buffer cache is capped at 4', harness.internals.limit === 4,
    String(harness.internals.limit));
  check('audio P2: fade-in is shortened to 0.35 s', Math.abs(harness.internals.fadeIn - 0.35) < 1e-9,
    String(harness.internals.fadeIn));
  check('audio P2: fade-out stays at 0.65 s', Math.abs(harness.internals.fadeOut - 0.65) < 1e-9,
    String(harness.internals.fadeOut));

  const warmUrl = STORAGE + 'space-01.mp3?v=35';
  check('audio P2: warm() accepts the next frame while unlocked',
    harness.audio.warm('path', 'space-01', 3) === true);
  await wait(40);
  check('audio P2: warm() fetches and decodes the next buffer',
    harness.fetches.indexOf(warmUrl) !== -1 && harness.decodes() >= 1,
    harness.fetches.join(','));

  const decodesBefore = harness.decodes();
  const fetchesBefore = harness.fetches.length;
  harness.audio.play('path', 'space-01', 3);
  await wait(40);
  check('audio P2: play() reuses the warmed buffer',
    harness.audio.current() === 'space-01' && harness.decodes() === decodesBefore &&
    harness.fetches.length === fetchesBefore,
    harness.audio.current() + ' / ' + String(harness.decodes()) + ' / ' + String(harness.fetches.length));
  harness.cleanup();

  const rotation = createAudioHarness();
  rotation.audio.unlock();
  const tracks = rotation.internals.tracks;
  const pools = rotation.internals.pools;
  const categoryFor = (id) => String(id).split('-')[0];
  const resolved = tracks.map((id) => rotation.audio.warm(categoryFor(id), id, 1));
  await wait(80);

  const fetched = new Set(rotation.fetches);
  const missing = tracks.filter((id) => !fetched.has(STORAGE + id + '.mp3?v=35'));
  check('audio P2: all 30 S3 tracks are reachable through warm()',
    tracks.length === 30 && resolved.every(Boolean) && missing.length === 0,
    'tracks=' + tracks.length + ' missing=' + missing.join(','));
  check('audio P2: the buffer cache never exceeds its limit', rotation.internals.cache.size <= 4,
    String(rotation.internals.cache.size));

  const calm = pools.calm || [];
  const pathPool = pools.path || [];
  const adjacent = ['city-01', 'city-02', 'city-03', 'city-04', 'fire-01', 'fire-02', 'fire-03',
    'people-01', 'people-02', 'people-03'];
  check('audio P2: the 10 remaining tracks join the calm and path pools',
    adjacent.every((id) => calm.indexOf(id) !== -1 && pathPool.indexOf(id) !== -1),
    adjacent.filter((id) => calm.indexOf(id) === -1 || pathPool.indexOf(id) === -1).join(','));
  rotation.cleanup();
}

/* ---------------------------------------------------------------- app shell */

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
    this.classList = new ClassList();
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

function createAppHarness(options) {
  const opts = options || {};
  const html = read('index.html');
  const timers = new Set();
  const elements = new Map();
  const windowListeners = {};
  const sharePayloads = [];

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

  Array.from(html.matchAll(/\sid="([^"]+)"/g), (match) => match[1]).forEach((id) => {
    elements.set(id, new FakeElement('div', id));
  });

  function element(id) {
    if (!elements.has(id)) elements.set(id, new FakeElement('div', id));
    return elements.get(id);
  }

  const documentElement = new FakeElement('html', '');
  documentElement.lang = 'en';
  const body = new FakeElement('body', '');

  const document = {
    readyState: 'complete',
    hidden: false,
    documentElement,
    body,
    fullscreenElement: null,
    getElementById(id) {
      return elements.has(id) ? elements.get(id) : null;
    },
    createElement(tag) {
      return new FakeElement(tag, '');
    },
    addEventListener() {},
    removeEventListener() {},
    exitFullscreen() {
      return Promise.resolve();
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
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120',
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
    vibrate() {
      return true;
    },
    share(payload) {
      sharePayloads.push(payload);
      return Promise.resolve();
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

  const showCalls = [];
  const warmCalls = [];
  const pauseCalls = { pause: 0, resume: 0 };
  const activeVideo = { readyState: 3 };

  const player = {
    ready: true,
    onLoop: null,
    onStart: null,
    onError: null,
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
      return '720';
    },
    pickUrl() {
      return '';
    },
    snapshot() {
      return {};
    }
  };

  const audioCalls = [];
  let audioWarmCalls = [];
  const audio = {
    unlocked: false,
    unlock() {
      this.unlocked = true;
      return true;
    },
    play(category, trackId, index) {
      audioCalls.push([category, trackId, index]);
    },
    warm(category, trackId, index) {
      audioWarmCalls.push([category, trackId, index]);
      return true;
    },
    pause() {},
    resume() {},
    setPaused() {},
    setHold() {},
    setDepth() {},
    stop() {},
    isUnlocked() {
      return this.unlocked;
    },
    gain: () => 0.26,
    highpass: () => 175,
    current: () => '',
    category: () => ''
  };

  let mistActive = false;
  const mist = {
    init() {},
    start() {
      mistActive = true;
      return true;
    },
    stop() {
      mistActive = false;
    },
    dissolve() {},
    isActive() {
      return mistActive;
    },
    progress() {
      return 0;
    }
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
    setInterval: later,
    clearInterval: cancel,
    requestAnimationFrame: (fn) => later(fn, 16),
    cancelAnimationFrame: cancel,
    scrollTo() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    open() {},
    SanctuaryAudio: audio,
    SanctuaryPlayer: player,
    SanctuaryMist: mist,
    VIDEOS_DATA: opts.videos || loadCatalog('videos-data.js', 'VIDEOS_DATA'),
    VIDEOS_PEXELS_DATA: opts.pexels === false ? [] : loadCatalog('videos-pexels.js', 'VIDEOS_PEXELS_DATA')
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
    'window.__app = { state: state, endSession: endSession, restartSession: restartSession };\n})();'
  );

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);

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
    document,
    localStorage: storage,
    audio,
    player,
    mist,
    showCalls,
    warmCalls,
    audioCalls,
    audioWarmCalls,
    sharePayloads,
    pauseCalls,
    state: () => sandbox.__app.state,
    internals: sandbox.__app,
    lastShow: () => showCalls[showCalls.length - 1],
    cleanup
  };
}

function loadCatalog(file, key) {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(read(file), sandbox);
  return sandbox.window[key];
}

async function enterSession(harness) {
  harness.element('enterBtn').fire('click');
  await wait(360);
}

async function runAppChecks() {
  const audioTiming = createAppHarness({});
  await enterSession(audioTiming);
  check('app P2: entering starts the first frame',
    audioTiming.showCalls.length >= 1 && audioTiming.state().index === 0);
  check('app P2: audio waits for its own short timer', audioTiming.audioCalls.length === 0,
    String(audioTiming.audioCalls.length));

  await wait(200);
  check('app P2: audio starts about 180 ms after the frame',
    audioTiming.audioCalls.length === 1 && audioTiming.audioCalls[0][2] === 0,
    JSON.stringify(audioTiming.audioCalls));
  audioTiming.player.onStart(audioTiming.lastShow().clip);
  check('app P2: player.onStart does not play audio twice', audioTiming.audioCalls.length === 1,
    String(audioTiming.audioCalls.length));

  await wait(900);
  const nextClip = audioTiming.state().session.clips[1];
  const warmed = audioTiming.audioWarmCalls[audioTiming.audioWarmCalls.length - 1];
  check('app P2: the decoder warms the following frame',
    Boolean(warmed) && warmed[0] === nextClip.soundCategory && warmed[1] === nextClip.trackId && warmed[2] === 1,
    JSON.stringify(warmed));
  audioTiming.cleanup();

  const restart = createAppHarness({});
  await enterSession(restart);
  const showsBeforeRestart = restart.showCalls.length;
  const appState = restart.state();
  appState.swipeTimes = [1, 2, 3];
  appState.pointer = { x: 10, y: 10 };
  appState.held = true;
  appState.lastWheel = 999;
  restart.element('restartBtn').fire('click');
  check('app P3: restart clears swipe times', restart.state().swipeTimes.length === 0);
  check('app P3: restart clears the pointer', restart.state().pointer === null);
  check('app P3: restart clears the held flag', restart.state().held === false);
  check('app P3: restart clears the wheel lock', restart.state().lastWheel === 0);
  check('app P3: restart returns to the first frame',
    restart.state().index === 0 && restart.showCalls.length === showsBeforeRestart + 1);
  restart.cleanup();

  const errors = createAppHarness({});
  await enterSession(errors);
  const showsBeforeError = errors.showCalls.length;
  errors.player.onError(errors.lastShow().clip);
  check('app P2: a player error skips to the next frame',
    errors.showCalls.length === showsBeforeError + 1 && errors.state().index === 1,
    String(errors.showCalls.length) + ' / ' + String(errors.state().index));
  errors.state().index = errors.state().session.clips.length - 1;
  errors.player.onError(errors.lastShow().clip);
  check('app P2: an error on the last frame closes the session',
    errors.element('finale').hidden === false && errors.state().locked === true);
  errors.cleanup();

  const gift = createAppHarness({ search: '?db=pexels' });
  check('app P3: the PEXELS database is active from the URL', gift.state().db === 'pexels');
  gift.element('giftBtn').fire('click');
  check('app P3: the gift link keeps the PEXELS database',
    gift.sharePayloads.length === 1 && /(\?|&)db=pexels(&|$)/.test(gift.sharePayloads[0].url),
    gift.sharePayloads.length ? gift.sharePayloads[0].url : 'no share');
  gift.cleanup();

  const plain = createAppHarness({});
  plain.element('giftBtn').fire('click');
  check('app P3: the default gift link has no db override',
    plain.sharePayloads.length === 1 && !/[?&]db=/.test(plain.sharePayloads[0].url),
    plain.sharePayloads.length ? plain.sharePayloads[0].url : 'no share');
  plain.cleanup();

  const giftFinale = createAppHarness({ search: '?gift=1' });
  await enterSession(giftFinale);
  giftFinale.internals.endSession();
  check('app P3: an unlocked finale skips the lock ticker',
    giftFinale.element('finale').hidden === false && giftFinale.state().lockTimer === 0,
    String(giftFinale.state().lockTimer));
  giftFinale.cleanup();

  const lockedFinale = createAppHarness({});
  await enterSession(lockedFinale);
  lockedFinale.internals.endSession();
  check('app P3: a locked finale still runs the countdown',
    lockedFinale.state().locked === true && lockedFinale.state().lockTimer !== 0,
    String(lockedFinale.state().lockTimer));
  lockedFinale.cleanup();

  const reentry = createAppHarness({});
  await enterSession(reentry);
  const firstClips = reentry.state().session.clips;
  reentry.internals.endSession();
  reentry.element('finaleTimer').fire('dblclick');
  check('app P3: unlocking the door drops the finished session', reentry.state().session === null);
  await enterSession(reentry);
  check('app P3: re-entry builds a freshly shuffled session',
    Boolean(reentry.state().session) && reentry.state().session.clips !== firstClips &&
    reentry.state().session.clips.length === 30,
    reentry.state().session ? String(reentry.state().session.clips.length) : 'none');
  reentry.cleanup();
}

/* ----------------------------------------------------------------- static */

function runStaticChecks() {
  const app = read('app.js');
  const audio = read('audio.js');
  const sw = read('sw.js');
  const index = read('index.html');
  const style = read('style.css');

  check('static: player uses isMobileDevice() for the light stream', /isMobileDevice\(\) \|\| wantsLightStream\(\)/.test(read('player.js')));
  check('static: player exposes an onError callback', /onError:\s*null/.test(read('player.js')));
  check('static: audio context asks for interactive latency', /\{ latencyHint: 'interactive' \}/.test(audio));
  check('static: audio keeps a plain-constructor fallback', /new Ctx\(\)/.test(audio));
  check('static: app declares lastWheel and finalePointer in state',
    /lastWheel: 0/.test(app) && /finalePointer: null/.test(app));
  check('static: app I18N drops the unused lang label', !/lang:\s*'(English|Русский)'/.test(app));
  check('static: service worker cache is v35', /sanctuary-shell-v35/.test(sw));
  check('static: service worker caches the shell per entry',
    !/cache\.addAll/.test(sw) && /Promise\.allSettled/.test(sw));
  check('static: shell urls are bumped to v35',
    sw.indexOf("'./index.html?v=35'") !== -1 && sw.indexOf("'./audio.js?v=35'") !== -1);
  check('static: index, style, app and audio no longer reference v34',
    [index, style, app, audio].every((source) => !/v=34/.test(source)));
  check('static: index loads the v35 modules',
    index.indexOf('./app.js?v=35') !== -1 && index.indexOf('./audio.js?v=35') !== -1);
  check('static: the unused finale artwork is removed',
    !fs.existsSync(path.join(ROOT, 'assets', 'finale-dawn.jpg')));
}

(async function main() {
  runPlaybackChecks();
  await runStartNotificationChecks();
  await runRetryChecks();
  await runAudioChecks();
  await runAppChecks();
  runStaticChecks();

  console.log('');
  console.log('checks passed: ' + passed);
  console.log('checks failed: ' + failures.length);
  if (failures.length) {
    console.log('');
    failures.forEach((failure) => console.log('FAIL ' + failure));
    process.exit(1);
  }
  console.log('all v35 audit checks passed');
  process.exit(0);
})().catch((error) => {
  console.error('HARNESS CRASH', error && error.stack ? error.stack : error);
  process.exit(1);
});
