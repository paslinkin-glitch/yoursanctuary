'use strict';

/*
 * Yoursanctuary — cellular playback audit (v173).
 *
 *   node scripts/check_cellular_video.js
 *
 * The audit runs the real player.js over two fake media elements fed by one
 * shared 1.5 Mbit/s pipe. It emulates a phone that lies about its downlink
 * (`type: cellular`, `downlink: 50`) and swipes ten times, measuring every
 * `waiting`/`stalled` event on a frame that is really on screen.
 *
 * Four runs:
 *   1. quality     — a phone radio can never promote a frame to 1080.
 *   2. prewarm     — after a frame settles no byte is fetched for the spare.
 *   3. ten swipes  — 1.5 Mbit/s, ten cuts, no visible stall longer than 500 ms.
 *   4. control     — two media elements on the same pipe at once must stall.
 *                    This proves the byte model reacts to contention; if the
 *                    control is smooth the audit itself is meaningless.
 *
 * The pipe is deliberately byte-based: a download consumes its share of the
 * line and the playing element drains the media it has already fetched, so a
 * competing request really does starve the frame on screen.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const appRoot = path.join(root, 'app');
const read = (file) => {
  const appFile = path.join(appRoot, file);
  return fs.readFileSync(fs.existsSync(appFile) ? appFile : path.join(root, file), 'utf8');
};
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const LINK_BPS = 1.5 * 1000 * 1000;
const LINK_BYTES_PER_S = LINK_BPS / 8;
const WATCH_MS = 3000;
const STALL_LIMIT_MS = 500;
/* A media element does not resume on one extra frame: it waits until it has a
   usable reserve again. 0.25 s produced a stutter loop instead of one freeze. */
const RESUME_AHEAD_S = 1.0;
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

function loadCatalog() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(read('videos-data.js'), sandbox, { filename: 'videos-data.js' });
  return sandbox.window.VIDEOS_DATA;
}

const CATALOG = loadCatalog();

/* Twelve scenes from the light half of the catalogue: every 720p master here
   fits the emulated radio (<= 1.25 Mbit/s) and leaves room for the audio and
   protocol overhead this byte model does not simulate. */
const SORTED = CATALOG.slice().sort((a, b) => a.size720 - b.size720);
const BUDGET_MBPS = 1.25;
const FITTING = SORTED.filter((clip) => (clip.size720 * 8) / (clip.duration * 1e6) <= BUDGET_MBPS);
const CLIPS = FITTING.slice(-12);
const TOO_HEAVY = CATALOG.filter((clip) => (clip.size720 * 8) / (clip.duration * 1e6) > LINK_BPS / 1e6);

class Pipe {
  constructor(bytesPerSecond) {
    this.bytesPerSecond = bytesPerSecond;
    this.devices = new Set();
    this.timer = null;
    this.last = 0;
    this.maxConcurrent = 0;
    this.bytes = 0;
  }
  attach(device) {
    this.devices.add(device);
    if (!this.timer) {
      this.last = Date.now();
      this.timer = setInterval(() => this.step(), 40);
    }
  }
  detach(device) {
    this.devices.delete(device);
  }
  active() {
    return [...this.devices].filter((device) => device.downloading());
  }
  step() {
    const now = Date.now();
    const seconds = Math.min(0.25, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const active = this.active();
    this.maxConcurrent = Math.max(this.maxConcurrent, active.length);
    if (!active.length) return;
    const share = (this.bytesPerSecond * seconds) / active.length;
    for (const device of active) {
      device.receive(share);
      this.bytes += share;
    }
  }
  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.devices.clear();
  }
}

class FakeVideo {
  constructor(id, pipe, plans, sim) {
    this.id = id;
    this.pipe = pipe;
    this.plans = plans;
    this.sim = sim;
    this.classList = makeClassList();
    this.style = {
      values: {},
      setProperty(name, value) { this.values[name] = String(value); },
      removeProperty(name) { delete this.values[name]; }
    };
    this.dataset = {};
    this.attrs = {};
    this.listeners = {};
    this.src = '';
    this.readyState = 0;
    this.paused = true;
    this.ended = false;
    this.seeking = false;
    this.currentTime = 0;
    this.duration = 0;
    this.playbackRate = 1;
    this.videoWidth = 0;
    this.videoHeight = 0;
    this.error = null;
    this.downloaded = 0;
    this.size = 0;
    this.lastTimeupdate = 0;
    this.waitStartedAt = 0;
    this.progressAt = 0;
    this.loads = 0;
  }
  get buffered() {
    const end = this.bufferedEnd();
    return {
      length: end > 0 ? 1 : 0,
      start: () => 0,
      end: () => end
    };
  }
  bufferedEnd() {
    if (!this.size || !this.duration) return 0;
    return Math.min(this.duration, (this.downloaded / this.size) * this.duration);
  }
  downloading() {
    return Boolean(this.src) && this.size > 0 && this.downloaded < this.size;
  }
  getAttribute(name) {
    if (name === 'src') return this.src || null;
    return this.attrs[name] === undefined ? null : this.attrs[name];
  }
  setAttribute(name, value) {
    if (name === 'src') {
      const next = String(value);
      if (next !== this.src) {
        this.halt();
        this.src = next;
        this.reset();
      }
      return;
    }
    this.attrs[name] = String(value);
  }
  removeAttribute(name) {
    if (name === 'src') {
      this.halt();
      this.src = '';
      this.reset();
      return;
    }
    delete this.attrs[name];
  }
  reset() {
    this.readyState = this.src ? 1 : 0;
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.duration = 0;
    this.videoWidth = 0;
    this.videoHeight = 0;
    this.downloaded = 0;
    this.size = 0;
    this.error = null;
    this.waitStartedAt = 0;
  }
  halt() {
    this.pipe.detach(this);
  }
  load() {
    this.loads += 1;
    this.halt();
    if (!this.src) {
      this.readyState = 0;
      return;
    }
    const plan = this.plans.get(this.src) || { size: 943 * 1024, duration: 7 };
    this.size = plan.size;
    this.duration = plan.duration;
    this.downloaded = 0;
    this.readyState = 1;
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.videoWidth = 720;
    this.videoHeight = 1280;
    this.pipe.attach(this);
  }
  receive(bytes) {
    if (!this.src || !this.size) return;
    this.downloaded = Math.min(this.size, this.downloaded + bytes);
    const media = this.bufferedEnd();
    const at = Date.now();
    if (this.readyState < 2 && media >= 0.15) {
      this.readyState = 2;
      this.fire('loadeddata');
      this.fire('canplay');
    } else if (this.readyState === 2 && media >= 1.2) {
      this.readyState = 3;
      this.fire('canplay');
    }
    if (this.downloaded >= this.size) {
      this.readyState = 4;
      this.halt();
      this.fire('canplaythrough');
    }
    if (at - this.progressAt >= 180) {
      this.progressAt = at;
      this.fire('progress');
    }
  }
  play() {
    this.paused = false;
    if (this.readyState >= 2) {
      this.sim.later(() => {
        if (!this.paused && this.readyState >= 2 && !this.ended) this.fire('playing');
      }, 0);
    }
    return Promise.resolve();
  }
  pause() {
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

function makeClassList() {
  const set = new Set();
  return {
    set,
    add(...names) { names.forEach((name) => name && set.add(name)); },
    remove(...names) { names.forEach((name) => set.delete(name)); },
    contains(name) { return set.has(name); },
    toggle(name, force) {
      const on = force === undefined ? !set.has(name) : Boolean(force);
      if (on) set.add(name);
      else set.delete(name);
      return on;
    }
  };
}

function createHarness(connection, options) {
  const opts = options || {};
  const desktop = Boolean(opts.desktop);
  const pipe = new Pipe(LINK_BYTES_PER_S);
  const plans = new Map();
  for (const clip of CATALOG) {
    plans.set(clip.url720, { size: clip.size720, duration: clip.duration || 7 });
  }
  const timers = new Set();
  const documentListeners = {};
  const harness = { phase: 'idle', waits: [], stalled: [], started: [] };
  const videos = {
    playerCurrent: new FakeVideo('playerCurrent', pipe, plans, harness),
    playerNext: new FakeVideo('playerNext', pipe, plans, harness)
  };
  harness.videos = videos;
  harness.pipe = pipe;

  harness.later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, Math.max(0, Number(ms) || 0));
    timers.add(id);
    return id;
  };
  harness.clearLater = (id) => {
    timers.delete(id);
    clearTimeout(id);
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
    },
    querySelectorAll(selector) {
      if (!/^video$/i.test(String(selector))) return [];
      return Object.values(videos);
    }
  };
  const navigator = {
    userAgent: desktop ? DESKTOP_UA : PHONE_UA,
    platform: desktop ? 'Linux x86_64' : 'Linux armv8l',
    maxTouchPoints: desktop ? 0 : 5,
    hardwareConcurrency: 8,
    deviceMemory: 8,
    mediaCapabilities: opts.hdDecoder ? {
      decodingInfo: async () => ({ supported: true, smooth: true, powerEfficient: true })
    } : undefined,
    connection
  };
  const sandbox = {
    console, Date, Math, Promise, Number, String, Boolean, isFinite,
    document, navigator,
    setTimeout: harness.later,
    clearTimeout: harness.clearLater,
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 3,
    requestAnimationFrame: (fn) => harness.later(fn, 16),
    cancelAnimationFrame: harness.clearLater,
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    removeEventListener() {}
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('player.js'), sandbox, { filename: 'player.js' });

  harness.player = sandbox.SanctuaryPlayer;
  harness.player.onStart = (clip) => harness.started.push(clip.id);
  harness.player.onError = (clip) => harness.errors.push(clip.id);
  harness.errors = [];

  harness.current = () => Object.values(videos).find((video) => video.classList.contains('is-current')) || null;
  harness.spare = () => Object.values(videos).find((video) => video !== harness.current()) || null;
  harness.wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  harness.settleWaits = () => {
    const now = Date.now();
    for (const video of Object.values(videos)) {
      if (video.waitStartedAt) closeWait(harness, video, now);
    }
  };
  harness.cleanup = () => {
    timers.forEach((id) => clearTimeout(id));
    timers.clear();
    pipe.stop();
  };

  const playback = setInterval(() => {
    const now = Date.now();
    for (const video of Object.values(videos)) {
      if (video.waitStartedAt && (video.paused || video.readyState < 2 || video.ended)) {
        closeWait(harness, video, now);
      }
      if (video.paused || video.ended || video.readyState < 2) continue;
      const dt = 0.04;
      const ahead = video.bufferedEnd() - video.currentTime;
      if (video.waitStartedAt) {
        /* A real element stays in waiting until it has a usable reserve, not
           until one more frame happens to arrive. */
        if (ahead < RESUME_AHEAD_S) continue;
        closeWait(harness, video, now);
        video.fire('playing');
      } else if (ahead < dt + 0.02) {
        video.waitStartedAt = now;
        video.fire('waiting');
        continue;
      }
      video.currentTime = Math.min(video.duration, video.currentTime + dt);
      if (video.currentTime >= video.duration) {
        video.ended = true;
        video.paused = true;
        video.fire('ended');
      } else if (now - video.lastTimeupdate >= 240) {
        video.lastTimeupdate = now;
        video.fire('timeupdate');
      }
    }
  }, 40);
  harness.cleanup = () => {
    clearInterval(playback);
    timers.forEach((id) => clearTimeout(id));
    timers.clear();
    pipe.stop();
  };

  return harness;
}

function closeWait(harness, video, now) {
  const started = video.waitStartedAt;
  if (!started) return;
  video.waitStartedAt = 0;
  const visible = video.classList.contains('is-current') || video.classList.contains('is-outgoing');
  harness.waits.push({
    id: video.id,
    phase: harness.phase,
    duration: now - started,
    visible
  });
}

async function waitFor(predicate, timeoutMs, label) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (predicate()) return true;
    await delay(40);
  }
  throw new Error('timed out: ' + label);
}

function visibleWaits(harness) {
  return harness.waits.filter((wait) => wait.visible);
}

function maxWait(harness) {
  return visibleWaits(harness).reduce((max, wait) => Math.max(max, wait.duration), 0);
}

function countStalls(harness, limit) {
  return visibleWaits(harness).filter((wait) => wait.duration > limit).length;
}

function printReport(name, harness, expected) {
  harness.settleWaits();
  const waits = visibleWaits(harness);
  console.log(
    '  ' + name + ': swipes=' + expected.swipes +
    ' visibleWaiting=' + waits.length +
    ' maxWaiting=' + Math.round(maxWait(harness)) + 'ms' +
    ' over500=' + countStalls(harness, STALL_LIMIT_MS) +
    ' stalled=' + harness.stalled.length +
    ' loads=' + harness.player.stats().loads +
    ' maxConcurrent=' + harness.pipe.maxConcurrent
  );
}

const failures = [];
function check(name, condition, detail) {
  console.log((condition ? '  ok   ' : '  FAIL ') + name + (detail === undefined ? '' : ' — ' + detail));
  if (!condition) failures.push(name);
}

/* ------------------------------------------------------------------ quality */

async function auditQuality() {
  console.log('\nquality: a phone radio never trusts its own downlink');
  const phone = createHarness({ type: 'cellular', effectiveType: '4g', downlink: 50, rtt: 35 });
  const clips = CLIPS;
  check('cellular phone picks 720 with a reported 50 Mbit/s',
    clips.every((clip) => phone.player.pickUrl(clip) === clip.url720),
    phone.player.pickUrl(clips[0]));
  phone.cleanup();

  const unknownPhone = createHarness({ effectiveType: '4g', downlink: 50, rtt: 35 });
  check('4G phone without connection.type still picks 720',
    unknownPhone.player.pickUrl(clips[0]) === clips[0].url720);
  unknownPhone.cleanup();

  const tethered = createHarness({ type: 'cellular', effectiveType: '4g', downlink: 50, rtt: 35 }, { desktop: true });
  check('a cellular desktop is held at 720 as well',
    tethered.player.pickUrl({ ...clips[0], url2160: clips[0].url720.replace('-720', '-2160') }) === clips[0].url720);
  tethered.cleanup();

  const wifi = createHarness({ type: 'wifi', effectiveType: '4g', downlink: 50, rtt: 20 }, { hdDecoder: true });
  check('Wi-Fi starts conservatively before the decoder probe', wifi.player.pickUrl(clips[0]) === clips[0].url720);
  await new Promise(resolve => setImmediate(resolve));
  check('explicit Wi-Fi may still open 1080', wifi.player.pickUrl(clips[0]) === clips[0].url1080);
  wifi.cleanup();
}

/* ------------------------------------------------------------------ prewarm */

async function auditNoPrewarm() {
  console.log('\nprewarm: a cellular spare stays empty after the frame settles');
  const harness = createHarness({ type: 'cellular', effectiveType: '4g', downlink: 50, rtt: 35 });
  harness.phase = 'prewarm';
  harness.player.init();
  harness.player.show(CLIPS[0], CLIPS[1]);
  await waitFor(() => harness.current() && harness.current().getAttribute('src') === CLIPS[0].url720 &&
    !harness.current().paused, 7000, 'first cellular frame');
  /* canPrewarm opens once the frame is fully buffered; give it a second to
     fire before asserting that no spare request was made. */
  await waitFor(() => harness.current() && harness.current().readyState === 4, 9000, 'fully buffered frame');
  await harness.wait(1200);
  const loads = harness.player.stats().loads;
  const spareSrc = harness.spare() ? harness.spare().getAttribute('src') : null;
  printReport('prewarm', harness, { swipes: 0 });
  check('no prewarm load on a cellular link', loads === 1 && !spareSrc,
    'loads=' + loads + ' spare=' + String(spareSrc));
  check('the drag intent is refused on a cellular link', harness.player.intend(CLIPS[1]) === false);
  check('only one frame is on the wire at rest', harness.pipe.active().length <= 1,
    String(harness.pipe.active().length));
  harness.cleanup();
}

/* -------------------------------------------------------------- ten swipes */

async function swipeRun(options) {
  const opts = options || {};
  const harness = createHarness({ type: 'cellular', effectiveType: '4g', downlink: 50, rtt: 35 });
  harness.phase = 'initial';
  harness.player.init();
  harness.player.show(CLIPS[0], CLIPS[1]);
  await waitFor(() => harness.current() && harness.current().getAttribute('src') === CLIPS[0].url720 &&
    !harness.current().paused, 8000, 'first frame');
  const watch = opts.watch || WATCH_MS;
  for (let step = 1; step <= 10; step += 1) {
    harness.phase = 'watch-' + step;
    await harness.wait(watch);
    harness.phase = 'swipe-' + step;
    const next = CLIPS[step];
    const following = CLIPS[step + 1];
    harness.player.show(next, following, { backward: false, previous: CLIPS[step - 1] });
    await waitFor(() => harness.current() &&
      harness.current().getAttribute('src') === next.url720 &&
      harness.current().classList.contains('is-current') &&
      !harness.current().paused, 8000, 'swipe ' + step);
    await harness.wait(700);
  }
  return harness;
}

async function auditTenSwipes() {
  console.log('\nten swipes: 1.5 Mbit/s, one download at a time');
  const harness = await swipeRun({});
  printReport('cellular', harness, { swipes: 10 });
  const waits = visibleWaits(harness);
  check('ten cellular swipes stay under 500 ms of visible waiting each',
    waits.every((wait) => wait.duration <= STALL_LIMIT_MS),
    waits.filter((wait) => wait.duration > STALL_LIMIT_MS).map((wait) => Math.round(wait.duration) + 'ms').join(','));
  check('no visible frame reports stalled', harness.stalled.length === 0, String(harness.stalled.length));
  check('every frame of the run is 720p',
    Object.values(harness.videos).every((video) => !video.getAttribute('src') ||
      String(video.getAttribute('src')).indexOf('-720.mp4') !== -1));
  check('ten swipes load ten frames plus the first', harness.player.stats().loads === 11,
    String(harness.player.stats().loads));
  check('the spare never downloads while the frame is watched',
    Object.values(harness.videos).filter((video) => video.getAttribute('src')).length === 1,
    String(Object.values(harness.videos).filter((video) => video.getAttribute('src')).length));
  harness.cleanup();
}

async function auditModelSensitivity() {
  console.log('\ncontrol: the pipe really stalls when two frames download at once');
  const harness = createHarness({ type: 'cellular', effectiveType: '4g', downlink: 50, rtt: 35 });
  const playing = CATALOG.find((clip) => {
    const mbps = (clip.size720 * 8) / ((clip.duration || 7) * 1e6);
    return mbps > 1.3 && mbps <= 1.45;
  });
  const competing = CATALOG.find((clip) => clip.id === 'sc-03');
  if (!playing || !competing) {
    check('the control has a fitting pair of scenes', false);
    harness.cleanup();
    return;
  }
  /* No player here: two media elements share the line, exactly the traffic
     pattern the old build created with a paused-but-downloading spare. */
  const first = harness.videos.playerCurrent;
  const second = harness.videos.playerNext;
  first.classList.add('is-current');
  first.setAttribute('src', playing.url720);
  first.load();
  await waitFor(() => first.bufferedEnd() >= 0.65, 5000, 'control buffer');
  first.play();
  await harness.wait(120);
  second.setAttribute('src', competing.url720);
  second.load();
  harness.phase = 'contention';
  await harness.wait(3600);
  printReport('control', harness, { swipes: 0 });
  check('two simultaneous 720p downloads starve the frame', maxWait(harness) > STALL_LIMIT_MS,
    'maxWaiting=' + Math.round(maxWait(harness)) + 'ms');
  check('the control frame is a 720p scene that fits the line alone',
    (playing.size720 * 8) / ((playing.duration || 7) * 1e6) <= 1.5);
  harness.cleanup();
}

(async () => {
  console.log('cellular audit: link ' + (LINK_BPS / 1e6).toFixed(1) + ' Mbit/s, ' +
    CLIPS.length + ' scenes, 720p masters up to ' + BUDGET_MBPS.toFixed(2) + ' Mbit/s');
  console.log('catalogue: ' + TOO_HEAVY.length + ' of ' + CATALOG.length +
    ' 720p masters are heavier than the emulated link and cannot play in real time on it');
  await auditQuality();
  await auditNoPrewarm();
  await auditTenSwipes();
  await auditModelSensitivity();
  console.log('\n' + (failures.length ? failures.length + ' check(s) failed' : 'all cellular checks passed'));
  process.exitCode = failures.length ? 1 : 0;
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
