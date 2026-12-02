/* Yoursanctuary — sound module (15 cloud-built dream-pop loops). */
(function () {
  'use strict';

  var STORAGE = 'https://s3.twcstorage.ru';
  var AUDIO_PATH = '/digital-sanctuary/audio-dreampop/';
  var CACHE_QUERY = '?v=1';

  var MUSIC_GAIN = 0.24;
  var HIGHPASS_HZ = 180;
  var HIGHPASS_Q = 0.75;
  var BOX_CUT_HZ = 260;
  var BOX_CUT_Q = 1.4;
  var BOX_CUT_GAIN = -6;
  var CYCLE_I_CUT_HZ = 6200;
  var CYCLE_II_CUT_HZ = 4400;
  var DEPTH_SHELF_HZ = 220;
  var DEPTH_SHELF_DB = 2.5;
  var TIMBRE_RAMP_SECONDS = 0.9;
  var DEEP_FROM_FRAME = 30;
  var FADE_OUT_SECONDS = 0.45;
  var FADE_IN_SECONDS = 0.16;
  var LOOP_OVERLAP_SECONDS = 1.1;
  var LOOP_FADE_IN_SECONDS = 1.0;
  var LOOP_FADE_OUT_SECONDS = 1.0;
  var LOOP_MIN_DELAY_SECONDS = 1.5;
  var ANTI_REPEAT = 6;
  var CACHE_LIMIT = 8;
  var HOLD_LEVEL = 0.45;
  var HOLD_RAMP = 0.30;
  var HOLD_CUT_HZ = 950;
  var HOLD_FILTER_RAMP = 0.45;
  var BREATH_HZ = 0.12;
  var BREATH_DEPTH = 0.018;
  var DEPTH_RAMP = 0.6;
  var ACTIVATION_RETRY_MS = 100;
  var ACTIVATION_MAX_RETRIES = 40;
  var RESUME_SETTLE_TICKS = 4;

  var SHADOW = ['dp-01', 'dp-02', 'dp-03', 'dp-04'];
  var TRICKSTER = ['dp-05', 'dp-06', 'dp-07', 'dp-08'];
  var CALM = ['dp-09', 'dp-10', 'dp-11'];
  var PATH = ['dp-12', 'dp-13', 'dp-14', 'dp-15'];
  var ALL_TRACKS = SHADOW.concat(TRICKSTER, CALM, PATH);

  var CATEGORY_POOLS = {
    entry: SHADOW,
    shadow: SHADOW,
    abyss: TRICKSTER,
    threshold: TRICKSTER,
    awakening: CALM,
    integration: CALM,
    horizon: PATH,
    fog: SHADOW,
    rain: SHADOW,
    trickster_abyss: TRICKSTER,
    water: TRICKSTER,
    calm: CALM,
    path: PATH,
    road: PATH,
    space: PATH,
    city: SHADOW,
    fire: CALM,
    people: CALM
  };

  var TRACK_PHASE = {};
  (function () {
    var groups = [
      [SHADOW, 'shadow'],
      [TRICKSTER, 'trickster_abyss'],
      [CALM, 'calm'],
      [PATH, 'path']
    ];
    for (var g = 0; g < groups.length; g += 1) {
      for (var i = 0; i < groups[g][0].length; i += 1) {
        TRACK_PHASE[groups[g][0][i]] = groups[g][1];
      }
    }
  })();

  var ctx = null;
  var bus = null;
  var highpass = null;
  var cycleFilter = null;
  var depthShelf = null;
  var boxCut = null;
  var voice = null;
  var liveVoices = [];
  var activeCategory = '';
  var hold = false;
  var depth = 1;
  var deepTimbre = false;
  var token = 0;
  var cursor = 0;
  var recent = [];
  var bufferCache = new Map();
  var unlocked = false;
  var uiPaused = false;
  var breathOsc = null;
  var breathGain = null;
  var pauseTimer = 0;
  var visibilityTimer = 0;
  var deferredPlay = null;
  var pendingPlay = null;
  var busDucked = false;
  var primed = false;
  var resumePending = false;
  var activationTimer = 0;
  var activationAttempts = 0;
  var resumeTick = 0;

  var api = {
    unlock: unlock,
    play: play,
    warm: warm,
    pause: pause,
    resume: resume,
    setPaused: setPaused,
    setHold: setHold,
    setDepth: setDepth,
    stop: stop,
    isUnlocked: function () { return unlocked; },
    isDeep: function () { return deepTimbre; },
    gain: function () { return MUSIC_GAIN; },
    highpass: function () { return HIGHPASS_HZ; },
    current: function () { return voice ? voice.id : ''; },
    category: function () { return activeCategory; },
    onChange: null
  };
  window.SanctuaryAudio = api;

  function fireChange() {
    if (typeof api.onChange !== 'function') return;
    try { api.onChange(voice ? voice.id : ''); } catch (_) {}
  }

  function ensureContext() {
    if (ctx) return ctx;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      ctx = new Ctx({ latencyHint: 'interactive' });
    } catch (_) {
      try {
        ctx = new Ctx();
      } catch (_) {
        return null;
      }
    }

    bus = ctx.createGain();
    bus.gain.value = MUSIC_GAIN;

    highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = HIGHPASS_HZ;
    highpass.Q.value = HIGHPASS_Q;

    cycleFilter = ctx.createBiquadFilter();
    cycleFilter.type = 'lowpass';
    cycleFilter.frequency.value = CYCLE_I_CUT_HZ;
    cycleFilter.Q.value = 0.5;

    boxCut = ctx.createBiquadFilter();
    boxCut.type = 'peaking';
    boxCut.frequency.value = BOX_CUT_HZ;
    boxCut.Q.value = BOX_CUT_Q;
    boxCut.gain.value = BOX_CUT_GAIN;

    depthShelf = ctx.createBiquadFilter();
    depthShelf.type = 'lowshelf';
    depthShelf.frequency.value = DEPTH_SHELF_HZ;
    depthShelf.gain.value = 0;

    bus.connect(highpass);
    highpass.connect(boxCut);
    boxCut.connect(cycleFilter);
    cycleFilter.connect(depthShelf);
    depthShelf.connect(ctx.destination);
    return ctx;
  }

  function safeResume() {
    if (!ctx) return Promise.resolve(false);
    try {
      var attempt = ctx.resume();
      if (attempt && typeof attempt.then === 'function') {
        return attempt.then(function () {
          return true;
        }, function () {
          return false;
        });
      }
      return Promise.resolve(ctx.state === 'running');
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function restorePlayback() {
    if (!ctx || uiPaused || document.hidden) return;
    if (busDucked || !voice) smoothBusIn(0.32);
    else rampBus(0.25);
    if (deepTimbre) startBreath();
    else stopBreath();
    armLoopTimer(voice);
  }

  function clearActivationTimer() {
    if (!activationTimer) return;
    window.clearTimeout(activationTimer);
    activationTimer = 0;
  }

  function flushPlay() {
    var task = pendingPlay;
    if (!task) return;
    if (!ctx || ctx.state !== 'running') return;
    pendingPlay = null;
    if (document.hidden) {
      deferredPlay = { category: task.category, trackId: task.trackId, index: task.index };
      return;
    }
    play(task.category, task.trackId, task.index);
  }

  function primeSilence() {
    if (!ctx) return;
    try {
      var silence = ctx.createBuffer(1, 1, ctx.sampleRate);
      var source = ctx.createBufferSource();
      source.buffer = silence;
      source.connect(ctx.destination);
      source.start(ctx.currentTime);
    } catch (_) {}
  }

  function activate() {
    if (!ctx || !unlocked || uiPaused || document.hidden) return false;
    if (ctx.state !== 'running') return false;
    activationAttempts = 0;
    clearActivationTimer();
    if (!voice) primeSilence();
    restorePlayback();
    flushPlay();
    return true;
  }

  function retryActivation() {
    if (activationTimer) return;
    if (!pendingPlay) return;
    if (activationAttempts >= ACTIVATION_MAX_RETRIES) return;
    activationTimer = window.setTimeout(function () {
      activationTimer = 0;
      if (!ctx || !unlocked || uiPaused || document.hidden) return;
      activationAttempts += 1;
      if (activate()) return;
      resumeLoop();
      retryActivation();
    }, ACTIVATION_RETRY_MS);
  }

  function resumeLoop() {
    if (!ctx || !unlocked || uiPaused || document.hidden) return;
    if (ctx.state === 'running') {
      activate();
      return;
    }
    if (resumePending) {
      resumeTick += 1;
      if (resumeTick < RESUME_SETTLE_TICKS) return;
    }
    resumePending = true;
    resumeTick = 0;
    safeResume().then(function () {
      resumePending = false;
      resumeTick = 0;
      if (activate()) return;
      retryActivation();
    });
  }

  function unlock(force) {
    var context = ensureContext();
    if (!context) return false;
    if (!primed) {
      primed = true;
      try {
        var silence = context.createBuffer(1, 1, context.sampleRate);
        var source = context.createBufferSource();
        source.buffer = silence;
        source.connect(context.destination);
        source.start(0);
      } catch (_) {}
    }
    unlocked = true;
    activationAttempts = 0;
    if (context.state === 'running') {
      activate();
      return true;
    }
    if (force) {
      resumePending = false;
      resumeTick = 0;
    }
    resumeLoop();
    return true;
  }

  function onUserGesture() {
    if (document.hidden || uiPaused) return;
    unlock(true);
  }

  function startBreath() {
    if (breathOsc || !ctx || !bus || uiPaused) return;
    var now = ctx.currentTime;
    try {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = BREATH_HZ;
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(bus.gain);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(BREATH_DEPTH, now + 1.6);
      osc.start(now);
      breathOsc = osc;
      breathGain = gain;
    } catch (_) {}
  }

  function stopBreath() {
    if (!breathOsc) return;
    var osc = breathOsc;
    var gain = breathGain;
    breathOsc = null;
    breathGain = null;
    if (!ctx) return;
    var now = ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.3);
      osc.stop(now + 0.36);
    } catch (_) {
      try { osc.stop(); } catch (_) {}
    }
    window.setTimeout(function () {
      try { osc.disconnect(); } catch (_) {}
      try { gain.disconnect(); } catch (_) {}
    }, 460);
  }

  function duckBus(seconds) {
    if (!bus || !ctx) return;
    busDucked = true;
    var now = ctx.currentTime;
    try {
      var param = bus.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(Math.max(0, param.value), now);
      param.linearRampToValueAtTime(0, now + (seconds || 0.24));
    } catch (_) {}
  }

  function smoothBusIn(seconds) {
    if (!bus || !ctx) return;
    busDucked = false;
    var now = ctx.currentTime;
    var target = Math.max(0.0001, targetGain());
    try {
      var param = bus.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(0, now);
      param.linearRampToValueAtTime(target, now + (seconds || 0.32));
    } catch (_) {}
  }

  function pause() {
    uiPaused = true;
    deferredPlay = null;
    pendingPlay = null;
    clearActivationTimer();
    if (!ctx) return;
    stopBreath();
    clearLoopTimers();
    duckBus(0.24);
    window.clearTimeout(pauseTimer);
    pauseTimer = window.setTimeout(function () {
      pauseTimer = 0;
      if (!ctx || !uiPaused) return;
      try {
        var attempt = ctx.suspend();
        if (attempt && typeof attempt.catch === 'function') attempt.catch(function () {});
      } catch (_) {}
    }, 300);
  }

  function resume() {
    uiPaused = false;
    window.clearTimeout(pauseTimer);
    pauseTimer = 0;
    if (!ctx || !unlocked) {
      unlock();
      return;
    }
    activationAttempts = 0;
    if (ctx.state === 'running') {
      activate();
      return;
    }
    resumeLoop();
  }

  function setPaused(value) {
    if (value) pause();
    else resume();
  }

  function targetGain() {
    return MUSIC_GAIN * (hold ? HOLD_LEVEL : 1) * depth;
  }

  function rampBus(seconds) {
    if (!bus || !ctx) return;
    var now = ctx.currentTime;
    var target = Math.max(0.0001, targetGain());
    if (Math.abs(bus.gain.value - target) < 0.0005) return;
    try {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
      bus.gain.exponentialRampToValueAtTime(target, now + (seconds || DEPTH_RAMP));
    } catch (_) {}
  }

  function setHold(value) {
    hold = Boolean(value);
    rampBus(HOLD_RAMP);
    if (!ctx || !cycleFilter) return;
    var now = ctx.currentTime;
    var cut = hold ? HOLD_CUT_HZ : (deepTimbre ? CYCLE_II_CUT_HZ : CYCLE_I_CUT_HZ);
    try {
      cycleFilter.frequency.cancelScheduledValues(now);
      cycleFilter.frequency.setValueAtTime(Math.max(40, cycleFilter.frequency.value), now);
      cycleFilter.frequency.exponentialRampToValueAtTime(cut, now + HOLD_FILTER_RAMP);
    } catch (_) {}
  }

  function setDepth(value) {
    var wanted = Number(value);
    if (!isFinite(wanted) || wanted <= 0) wanted = 1;
    depth = Math.min(1, Math.max(0.2, wanted));
    rampBus(DEPTH_RAMP);
  }

  function applyTimbre(deep) {
    deepTimbre = Boolean(deep);
    if (!ctx || !cycleFilter || !depthShelf) return;
    var now = ctx.currentTime;
    var cut = hold ? HOLD_CUT_HZ : (deepTimbre ? CYCLE_II_CUT_HZ : CYCLE_I_CUT_HZ);
    var shelf = deepTimbre ? DEPTH_SHELF_DB : 0;
    try {
      cycleFilter.frequency.cancelScheduledValues(now);
      cycleFilter.frequency.setValueAtTime(Math.max(40, cycleFilter.frequency.value), now);
      cycleFilter.frequency.exponentialRampToValueAtTime(cut, now + TIMBRE_RAMP_SECONDS);
      depthShelf.gain.cancelScheduledValues(now);
      depthShelf.gain.setValueAtTime(depthShelf.gain.value, now);
      depthShelf.gain.linearRampToValueAtTime(shelf, now + TIMBRE_RAMP_SECONDS);
    } catch (_) {}
    if (deepTimbre) startBreath();
    else stopBreath();
  }

  function resolveId(trackId) {
    var id = String(trackId || '');
    return ALL_TRACKS.indexOf(id) !== -1 ? id : '';
  }

  function poolFor(category) {
    var key = String(category || '');
    if (CATEGORY_POOLS[key]) return CATEGORY_POOLS[key];
    return ALL_TRACKS;
  }

  function candidatesFor(pool, exclude) {
    var candidates = [];
    var i;
    for (i = 0; i < pool.length; i += 1) {
      if (pool[i] === exclude) continue;
      if (recent.indexOf(pool[i]) !== -1) continue;
      candidates.push(pool[i]);
    }
    if (!candidates.length) {
      for (i = 0; i < pool.length; i += 1) {
        if (pool[i] !== exclude) candidates.push(pool[i]);
      }
    }
    return candidates;
  }

  function chooseFromPool(pool, exclude) {
    var candidates = candidatesFor(pool, exclude);
    if (!candidates.length) return pool.length ? pool[0] : '';
    var chosen = candidates[cursor % candidates.length];
    cursor = (cursor + 1) % Math.max(1, pool.length);
    return chosen;
  }

  function previewTrack(category, trackId) {
    var wanted = resolveId(trackId);
    var currentId = voice ? voice.id : '';
    var pool = poolFor(category);
    if (wanted && wanted !== currentId && pool.indexOf(wanted) !== -1 && recent.indexOf(wanted) === -1) {
      return wanted;
    }
    var candidates = candidatesFor(pool, currentId);
    if (!candidates.length) return pool.length ? pool[0] : '';
    return candidates[cursor % candidates.length];
  }

  function chooseTrack(category, trackId) {
    var wanted = resolveId(trackId);
    var currentId = voice ? voice.id : '';
    var pool = poolFor(category);
    if (wanted && wanted !== currentId && pool.indexOf(wanted) !== -1 && recent.indexOf(wanted) === -1) {
      return wanted;
    }
    return chooseFromPool(pool, currentId);
  }

  function remember(name) {
    recent.push(name);
    while (recent.length > ANTI_REPEAT) recent.shift();
  }

  function cachePut(name, buffer) {
    if (bufferCache.has(name)) bufferCache.delete(name);
    bufferCache.set(name, buffer);
    while (bufferCache.size > CACHE_LIMIT) {
      var oldest = bufferCache.keys().next().value;
      bufferCache.delete(oldest);
    }
  }

  function loadBuffer(name) {
    if (bufferCache.has(name)) return Promise.resolve(bufferCache.get(name));
    var url = STORAGE + AUDIO_PATH + name + '.m4a' + CACHE_QUERY;
    return fetch(url, { mode: 'cors', credentials: 'omit' }).then(function (response) {
      if (!response.ok) throw new Error('audio ' + response.status);
      return response.arrayBuffer();
    }).then(function (bytes) {
      return new Promise(function (resolve, reject) {
        var call = ctx.decodeAudioData(bytes, resolve, reject);
        if (call && typeof call.then === 'function') call.then(resolve, reject);
      });
    }).then(function (buffer) {
      cachePut(name, buffer);
      return buffer;
    });
  }

  function clearLoopTimer(entry) {
    if (!entry || entry.loopTimer === null || entry.loopTimer === undefined) return;
    try { window.clearTimeout(entry.loopTimer); } catch (_) {}
    entry.loopTimer = null;
  }

  function clearLoopTimers() {
    clearLoopTimer(voice);
    for (var i = 0; i < liveVoices.length; i += 1) clearLoopTimer(liveVoices[i]);
  }

  function armLoopTimer(entry) {
    clearLoopTimer(entry);
    if (!ctx || !entry || entry.retired || entry.stopping || entry.released) return;
    if (voice !== entry || uiPaused) return;
    var remaining = entry.nextAt - ctx.currentTime;
    if (!isFinite(remaining)) remaining = 0;
    var delay = Math.max(40, remaining * 1000);
    entry.loopTimer = window.setTimeout(function () {
      entry.loopTimer = null;
      loopTick(entry);
    }, delay);
  }

  function loopTick(entry) {
    if (!ctx || !entry || entry.retired || entry.stopping || entry.released) return;
    if (voice !== entry || uiPaused) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      /* The next gesture restores the bus and arms the timer again. */
      entry.loopTimer = null;
      return;
    }
    var remaining = entry.nextAt - ctx.currentTime;
    if (remaining > 0.06) {
      armLoopTimer(entry);
      return;
    }
    crossfadeNext(entry);
  }

  function dropSegment(entry, seg) {
    seg.stopped = true;
    var index = entry && entry.segments ? entry.segments.indexOf(seg) : -1;
    if (index !== -1) entry.segments.splice(index, 1);
    try { seg.source.disconnect(); } catch (_) {}
    try { seg.gain.disconnect(); } catch (_) {}
  }

  function startSegment(entry, buffer, startAt, first) {
    if (!ctx || !entry) return null;
    var source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = false;
    var gain = ctx.createGain();
    gain.gain.value = 0.0001;
    source.connect(gain);
    gain.connect(bus);
    var at = typeof startAt === 'number' && isFinite(startAt) ? startAt : ctx.currentTime;
    if (at < ctx.currentTime) at = ctx.currentTime;
    try {
      source.start(at);
    } catch (_) {
      try { source.disconnect(); } catch (_) {}
      try { gain.disconnect(); } catch (_) {}
      return null;
    }
    if (first) {
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(1, at + FADE_IN_SECONDS);
    } else {
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(1, at + LOOP_FADE_IN_SECONDS);
    }
    var seg = { source: source, gain: gain, startAt: at, fading: false, stopped: false };
    entry.segments.push(seg);
    entry.source = source;
    entry.gain = gain;
    source.onended = function () { dropSegment(entry, seg); };
    return seg;
  }

  function fadeSegment(seg, at, seconds) {
    if (!seg || seg.stopped) return;
    try {
      var param = seg.gain.gain;
      param.cancelScheduledValues(at);
      param.setValueAtTime(Math.max(0.0001, param.value), at);
      param.linearRampToValueAtTime(0.0001, at + seconds);
      seg.source.stop(at + seconds + 0.02);
      seg.fading = true;
    } catch (_) {}
  }

  function crossfadeNext(entry) {
    if (!ctx || !entry || !entry.buffer) return;
    var next = startSegment(entry, entry.buffer, ctx.currentTime, false);
    if (!next) return;
    var i;
    for (i = 0; i < entry.segments.length; i += 1) {
      var old = entry.segments[i];
      if (old === next || old.stopped || old.fading) continue;
      fadeSegment(old, next.startAt, LOOP_FADE_OUT_SECONDS);
    }
    entry.nextAt = next.startAt + Math.max(LOOP_MIN_DELAY_SECONDS, entry.duration - LOOP_OVERLAP_SECONDS);
    armLoopTimer(entry);
  }

  function fadeOut(entry) {
    if (!ctx || !entry) return false;
    var now = ctx.currentTime;
    var any = false;
    var i;
    for (i = 0; i < entry.segments.length; i += 1) {
      var seg = entry.segments[i];
      if (seg.stopped) continue;
      try {
        var param = seg.gain.gain;
        param.cancelScheduledValues(now);
        param.setValueAtTime(Math.max(0.0001, param.value), now);
        param.exponentialRampToValueAtTime(0.0001, now + FADE_OUT_SECONDS);
        seg.source.stop(now + FADE_OUT_SECONDS + 0.02);
        seg.fading = true;
        any = true;
      } catch (_) {}
    }
    entry.stopping = true;
    return any;
  }

  function releaseVoice(entry) {
    if (!entry || entry.released) return;
    entry.released = true;
    clearLoopTimer(entry);
    var segments = entry.segments ? entry.segments.slice() : [];
    var i;
    for (i = 0; i < segments.length; i += 1) {
      var seg = segments[i];
      seg.stopped = true;
      try { seg.source.stop(); } catch (_) {}
      try { seg.source.disconnect(); } catch (_) {}
      try { seg.gain.disconnect(); } catch (_) {}
    }
    entry.segments = [];
  }

  function retireVoice(entry) {
    if (!entry || entry.retired) return;
    entry.retired = true;
    entry.stopping = true;
    clearLoopTimer(entry);
    var index = liveVoices.indexOf(entry);
    if (index !== -1) liveVoices.splice(index, 1);
    if (voice === entry) {
      voice = null;
      fireChange();
    }
    fadeOut(entry);
    try {
      window.setTimeout(function () { releaseVoice(entry); }, (FADE_OUT_SECONDS + 0.25) * 1000);
    } catch (_) {}
  }

  function startVoice(id, category, buffer, request, frameIndex) {
    if (!ctx || request !== token) return;
    if (document.hidden) {
      deferredPlay = { category: category, trackId: id, index: Number(frameIndex) || 0 };
      return;
    }
    if (uiPaused) return;
    if (ctx.state !== 'running') {
      pendingPlay = { category: category, trackId: id, index: Number(frameIndex) || 0 };
      unlock();
      retryActivation();
      return;
    }
    pendingPlay = null;
    var now = ctx.currentTime;
    var previousVoices = liveVoices.slice();
    var v;
    for (v = 0; v < previousVoices.length; v += 1) retireVoice(previousVoices[v]);
    if (voice && liveVoices.indexOf(voice) === -1) retireVoice(voice);
    if (bus) {
      var currentGain = Math.max(0.0001, bus.gain.value);
      var wantedGain = Math.max(0.0001, targetGain());
      try {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(currentGain, now);
        if (Math.abs(currentGain - wantedGain) > 0.0005) {
          bus.gain.exponentialRampToValueAtTime(wantedGain, now + DEPTH_RAMP);
        }
      } catch (_) {}
    }
    var duration = buffer && isFinite(buffer.duration) && buffer.duration > 0 ? buffer.duration : 8;
    var entry = {
      id: id,
      category: category,
      buffer: buffer,
      source: null,
      gain: null,
      segments: [],
      loopTimer: null,
      nextAt: 0,
      duration: duration,
      retired: false,
      released: false,
      stopping: false
    };
    var first = startSegment(entry, buffer, now, true);
    if (!first) return;
    remember(id);
    liveVoices.push(entry);
    voice = entry;
    activeCategory = category;
    entry.nextAt = first.startAt + Math.max(LOOP_MIN_DELAY_SECONDS, duration - LOOP_OVERLAP_SECONDS);
    armLoopTimer(entry);
    fireChange();
  }

  function loadVoice(id, category, request, frameIndex) {
    loadBuffer(id).then(function (buffer) {
      if (request !== token) return;
      if (document.hidden) {
        deferredPlay = { category: category, trackId: id, index: Number(frameIndex) || 0 };
        return;
      }
      startVoice(id, category, buffer, request, frameIndex);
    }).catch(function () {
      if (request !== token) return;
      var fallback = chooseFromPool(poolFor(category), id);
      if (!fallback || fallback === id) {
        armLoopTimer(voice);
        return;
      }
      loadBuffer(fallback).then(function (buffer) {
        if (request !== token) return;
        if (document.hidden) {
          deferredPlay = { category: category, trackId: fallback, index: Number(frameIndex) || 0 };
          return;
        }
        startVoice(fallback, category, buffer, request, frameIndex);
      }).catch(function () {
        if (request === token) armLoopTimer(voice);
      });
    });
  }

  function warm(category, trackId, frameIndex) {
    if (!ctx || !unlocked || document.hidden) return false;
    var wantedCategory = String(category || '');
    if (!wantedCategory) wantedCategory = TRACK_PHASE[resolveId(trackId)] || '';
    var id = previewTrack(wantedCategory, trackId);
    if (!id) return false;
    if (bufferCache.has(id)) return true;
    loadBuffer(id).catch(function () {});
    return true;
  }

  function play(category, trackId, frameIndex) {
    if (document.hidden) {
      token += 1;
      if (!uiPaused) deferredPlay = { category: category, trackId: trackId, index: Number(frameIndex) || 0 };
      return;
    }
    deferredPlay = null;
    uiPaused = false;
    if (!ctx || !unlocked) {
      if (!unlock()) return;
    }
    if (!ctx) return;

    var index = Number(frameIndex);
    var deep = isFinite(index) && index >= DEEP_FROM_FRAME;
    var wantedCategory = String(category || '');
    if (!wantedCategory) wantedCategory = TRACK_PHASE[resolveId(trackId)] || '';

    if (ctx.state !== 'running') {
      pendingPlay = { category: wantedCategory, trackId: trackId, index: index };
      unlock();
      retryActivation();
      return;
    }
    pendingPlay = null;

    applyTimbre(deep);
    var id = chooseTrack(wantedCategory, trackId);
    if (!id) return;
    if (voice && voice.id === id) {
      restorePlayback();
      return;
    }
    clearLoopTimers();

    var request = ++token;
    loadVoice(id, wantedCategory, request, index);
  }

  function stop() {
    token += 1;
    uiPaused = false;
    deferredPlay = null;
    pendingPlay = null;
    busDucked = false;
    clearActivationTimer();
    activationAttempts = 0;
    window.clearTimeout(pauseTimer);
    window.clearTimeout(visibilityTimer);
    pauseTimer = 0;
    visibilityTimer = 0;
    stopBreath();
    deepTimbre = false;
    clearLoopTimers();
    var previousVoices = liveVoices.slice();
    var v;
    for (v = 0; v < previousVoices.length; v += 1) {
      clearLoopTimer(previousVoices[v]);
      retireVoice(previousVoices[v]);
    }
    liveVoices = [];
    if (voice) {
      clearLoopTimer(voice);
      retireVoice(voice);
    }
    voice = null;
    activeCategory = '';
    hold = false;
    depth = 1;
    fireChange();
    if (bus && ctx) {
      var now = ctx.currentTime;
      try {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(Math.max(0, bus.gain.value), now);
        bus.gain.linearRampToValueAtTime(MUSIC_GAIN, now + 0.32);
      } catch (_) {}
    }
  }

  function hardMuteOnUnload() {
    if (!ctx) return;
    var now = ctx.currentTime;
    try {
      if (bus) {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(0, now);
        bus.gain.value = 0;
      }
    } catch (_) {}
    var entries = liveVoices.slice();
    if (voice && entries.indexOf(voice) === -1) entries.push(voice);
    for (var i = 0; i < entries.length; i += 1) {
      var segments = entries[i] && entries[i].segments ? entries[i].segments : [];
      for (var j = 0; j < segments.length; j += 1) {
        var seg = segments[j];
        if (!seg || seg.stopped) continue;
        seg.stopped = true;
        try { seg.source.stop(0); } catch (_) {}
        try { seg.source.disconnect(); } catch (_) {}
      }
    }
    voice = null;
    liveVoices = [];
    clearActivationTimer();
    clearLoopTimers();
    breathOsc = null;
    breathGain = null;
    try {
      var closing = ctx.close();
      if (closing && typeof closing.catch === 'function') closing.catch(function () {});
    } catch (_) {}
    ctx = null;
    bus = null;
  }

  ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'click'].forEach(function (type) {
    document.addEventListener(type, onUserGesture, { passive: true });
  });
  document.addEventListener('keydown', onUserGesture);

  function suspendForVisibility() {
    if (uiPaused || !ctx) return;
    clearActivationTimer();
    stopBreath();
    clearLoopTimer(voice);
    duckBus(0.24);
    window.clearTimeout(visibilityTimer);
    visibilityTimer = window.setTimeout(function () {
      visibilityTimer = 0;
      if (!ctx || uiPaused || !document.hidden) return;
      try {
        var attempt = ctx.suspend();
        if (attempt && typeof attempt.catch === 'function') attempt.catch(function () {});
      } catch (_) {}
    }, 300);
  }

  function resumeFromVisibility() {
    window.clearTimeout(visibilityTimer);
    visibilityTimer = 0;
    if (uiPaused || !ctx || !unlocked) return;
    if (deferredPlay) {
      var pending = deferredPlay;
      deferredPlay = null;
      play(pending.category, pending.trackId, pending.index);
      return;
    }
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      activationAttempts = 0;
      resumeLoop();
      return;
    }
    activate();
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) suspendForVisibility();
    else resumeFromVisibility();
  });

  if (window.addEventListener) {
    window.addEventListener('pagehide', hardMuteOnUnload);
    window.addEventListener('beforeunload', hardMuteOnUnload);
  }
})();
