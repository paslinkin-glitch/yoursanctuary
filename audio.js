/* Yoursanctuary — four CC0 ambience recordings for the whole session. */
(function () {
  'use strict';

  var AUDIO_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-session-v2/';
  var WEBM_TYPE = 'audio/webm; codecs="opus"';
  var MUSIC_GAIN = 0.62;
  var HOLD_LEVEL = 0.45;
  var CROSSFADE = 2.4;
  var THRESHOLD_FADE = 1.8;
  var THRESHOLD_GAIN = 0.035;
  var PAUSE_FADE = 0.3;
  var RESUME_FADE = 0.9;
  var STOP_FADE = 3.5;
  var LOOP_FADE = 1.2;
  var MASTER_RAMP = 0.6;
  var HOLD_RAMP = 0.3;
  var RETRY_MS = 100;
  var RETRY_MAX = 40;

  var TRACKS = {
    forest: { name: 'forest-wind', level: 0.9 },
    abyss: { name: 'deep-water', level: 1 },
    calm: { name: 'calm-river', level: 0.95 },
    shore: { name: 'shore-seagulls', level: 1 }
  };

  var STAGE_TRACK = {
    entry: 'forest',
    shadow: 'forest',
    abyss: 'abyss',
    threshold: 'threshold',
    awakening: 'calm',
    integration: 'calm',
    path: 'shore',
    horizon: 'shore'
  };

  var ctx = null;
  var master = null;
  var streams = {};
  var activeKey = '';
  var activeStage = '';
  var pending = null;
  var token = 0;
  var unlocked = false;
  var uiPaused = false;
  var stopped = false;
  var awaitingAudible = false;
  var hold = false;
  var depth = 1;
  var retryTimer = 0;
  var retries = 0;

  var api = {
    unlock: unlock,
    play: play,
    warm: warm,
    pause: function () { setPaused(true); },
    resume: function () { setPaused(false); },
    setPaused: setPaused,
    setHold: setHold,
    setDepth: setDepth,
    stop: stop,
    isUnlocked: function () { return unlocked; },
    isDeep: function () { return false; },
    gain: function () { return MUSIC_GAIN; },
    highpass: function () { return 0; },
    current: function () { return activeKey; },
    category: function () { return activeKey; },
    stage: function () { return activeStage; },
    onChange: null
  };
  window.SanctuaryAudio = api;

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function hidden() {
    return typeof document !== 'undefined' && document.hidden === true;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function fileKey(key) {
    return key === 'threshold' ? 'abyss' : key;
  }

  function chooseFormat() {
    try {
      var probe = document.createElement('audio');
      if (probe && typeof probe.canPlayType === 'function' &&
          probe.canPlayType(WEBM_TYPE)) return 'webm';
    } catch (_) {}
    return 'm4a';
  }

  var preferredFormat = chooseFormat();

  function levelFor(key) {
    return key === 'threshold' ? THRESHOLD_GAIN : TRACKS[key].level;
  }

  function fireChange() {
    if (typeof api.onChange !== 'function') return;
    try { api.onChange(activeKey); } catch (_) {}
  }

  function rampParam(param, value, seconds) {
    if (!param) return;
    var now = ctx ? ctx.currentTime : 0;
    try {
      param.cancelScheduledValues(now);
      param.setValueAtTime(Number(param.value) || 0, now);
      param.linearRampToValueAtTime(value, now + Math.max(0.02, seconds));
    } catch (_) {
      param.value = value;
    }
  }

  function rampStream(stream, value, seconds) {
    if (!stream) return;
    if (stream.src) rampParam(stream.gain.gain, value, seconds);
    else {
      try { stream.el.volume = clamp(value, 0, 1); } catch (_) {}
    }
  }

  function rampMaster(seconds) {
    if (!master) return;
    var target = MUSIC_GAIN * depth * (hold ? HOLD_LEVEL : 1);
    rampParam(master.gain, target, seconds || MASTER_RAMP);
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
    master = ctx.createGain();
    master.gain.value = MUSIC_GAIN;
    master.connect(ctx.destination);
    return ctx;
  }

  function ensureStream(key) {
    var wanted = fileKey(key);
    if (streams[wanted]) return streams[wanted];
    if (!ctx) return null;
    var def = TRACKS[wanted];
    if (!def) return null;
    var el;
    try {
      el = new window.Audio();
    } catch (_) {
      el = document.createElement('audio');
    }
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    el.loop = false;
    el.src = AUDIO_ROOT + def.name + '.' + preferredFormat;
    var gain = ctx.createGain();
    gain.gain.value = 0;
    var src = null;
    try {
      src = ctx.createMediaElementSource(el);
      src.connect(gain);
    } catch (_) {
      src = null;
    }
    gain.connect(master);
    var stream = {
      key: wanted,
      name: def.name,
      format: preferredFormat,
      fallback: false,
      el: el,
      gain: gain,
      src: src,
      started: false,
      looping: false,
      pauseTimer: 0
    };
    el.addEventListener('ended', function () { onEnded(stream); });
    el.addEventListener('timeupdate', function () { onTimeUpdate(stream); });
    el.addEventListener('error', function () { onMediaError(stream); });
    streams[wanted] = stream;
    return stream;
  }

  function onMediaError(stream) {
    if (!stream || stream.format !== 'webm' || stream.fallback) return;
    stream.fallback = true;
    stream.format = 'm4a';
    try {
      stream.el.crossOrigin = 'anonymous';
      stream.el.src = AUDIO_ROOT + stream.name + '.m4a';
      if (typeof stream.el.load === 'function') stream.el.load();
    } catch (_) {
      return;
    }
    if (stream.key === fileKey(activeKey) && !stopped && !uiPaused && !hidden()) {
      var my = token;
      playElement(stream, my);
      rampStream(stream, levelFor(activeKey), RESUME_FADE);
    }
  }

  function cancelPause(stream) {
    if (!stream || !stream.pauseTimer) return;
    window.clearTimeout(stream.pauseTimer);
    stream.pauseTimer = 0;
  }

  function schedulePause(stream, seconds) {
    cancelPause(stream);
    stream.pauseTimer = window.setTimeout(function () {
      stream.pauseTimer = 0;
      if (!stopped && !uiPaused && !hidden() && stream.key === fileKey(activeKey)) return;
      try { stream.el.pause(); } catch (_) {}
    }, Math.max(0, seconds) * 1000 + 70);
  }

  function playElement(stream, my) {
    if (!stream) return;
    if (!stream.started) {
      try { stream.el.currentTime = 0; } catch (_) {}
      stream.started = true;
    }
    var attempt = null;
    try {
      attempt = stream.el.play();
    } catch (_) {
      attempt = null;
    }
    if (attempt && typeof attempt.then === 'function') {
      attempt.then(function () {
        if (my !== token && stream.key !== fileKey(activeKey)) {
          try { stream.el.pause(); } catch (_) {}
        }
      }, function () {});
    }
  }

  function clearRetry() {
    if (!retryTimer) return;
    window.clearTimeout(retryTimer);
    retryTimer = 0;
  }

  function scheduleRetry() {
    if (retryTimer || !pending || retries >= RETRY_MAX) return;
    retryTimer = window.setTimeout(function () {
      retryTimer = 0;
      retries += 1;
      if (!ctx || !unlocked || uiPaused || hidden()) return;
      if (ctx.state === 'running') {
        activate();
        return;
      }
      resumeContext();
    }, RETRY_MS);
  }

  function activate() {
    if (!ctx || !unlocked || uiPaused || hidden()) return false;
    if (ctx.state !== 'running') return false;
    clearRetry();
    retries = 0;
    if (pending) {
      var task = pending;
      pending = null;
      startKey(task.key, task.stage);
      return true;
    }
    if (activeKey && !stopped) {
      var stream = streams[fileKey(activeKey)];
      if (stream) {
        var wasPaused = stream.el.paused;
        cancelPause(stream);
        if (wasPaused) playElement(stream, token);
        if (awaitingAudible || wasPaused) rampStream(stream, levelFor(activeKey), CROSSFADE);
        awaitingAudible = false;
      }
    }
    return true;
  }

  function resumeContext() {
    if (!ctx) return;
    var attempt = null;
    try {
      attempt = ctx.resume();
    } catch (_) {
      attempt = null;
    }
    var settle = function () {
      if (activate()) return;
      scheduleRetry();
    };
    if (attempt && typeof attempt.then === 'function') attempt.then(settle, settle);
    else settle();
  }

  function unlock(force) {
    var context = ensureContext();
    if (!context) return false;
    unlocked = true;
    if (context.state === 'running') {
      activate();
      return true;
    }
    if (force) retries = 0;
    resumeContext();
    return true;
  }

  function startKey(key, stage, silent) {
    if (!key || !TRACKS[fileKey(key)]) return;
    pending = null;
    clearRetry();
    retries = 0;
    var my = ++token;
    var stream = ensureStream(key);
    if (!stream) return;
    awaitingAudible = Boolean(silent);
    var sameFile = Boolean(activeKey) && fileKey(activeKey) === fileKey(key);
    activeKey = key;
    activeStage = String(stage || '');
    cancelPause(stream);
    if (!sameFile) {
      for (var name in streams) {
        if (!has(streams, name)) continue;
        var other = streams[name];
        if (other === stream || !other.started) continue;
        cancelPause(other);
        rampStream(other, 0, CROSSFADE);
        schedulePause(other, CROSSFADE);
      }
    }
    if (stream.el.paused) playElement(stream, my);
    rampStream(stream, silent ? 0 : levelFor(key), silent ? 0.02 : (sameFile ? THRESHOLD_FADE : CROSSFADE));
    fireChange();
  }

  function play(stage, index) {
    var key = STAGE_TRACK[String(stage || '')];
    if (!key) return false;
    stopped = false;
    if (!ensureContext()) return false;
    if (!unlocked) unlock();
    if (uiPaused || hidden()) {
      pending = { stage: String(stage || ''), key: key, index: index };
      return true;
    }
    if (ctx.state !== 'running') {
      startKey(key, stage, true);
      resumeContext();
      return true;
    }
    startKey(key, stage);
    return true;
  }

  function warm(stage) {
    var key = STAGE_TRACK[String(stage || '')];
    if (!key) return;
    if (!ensureContext()) return;
    ensureStream(key);
  }

  function pauseAudio() {
    if (uiPaused) return;
    uiPaused = true;
    pending = null;
    awaitingAudible = false;
    clearRetry();
    token += 1;
    for (var name in streams) {
      if (!has(streams, name)) continue;
      var stream = streams[name];
      if (!stream.started) continue;
      cancelPause(stream);
      rampStream(stream, 0, PAUSE_FADE);
      schedulePause(stream, PAUSE_FADE);
    }
  }

  function resumeAudio() {
    uiPaused = false;
    if (!ctx || !unlocked) {
      unlock();
      return;
    }
    if (ctx.state !== 'running') {
      resumeContext();
      return;
    }
    if (pending) {
      activate();
      return;
    }
    if (!activeKey || stopped) return;
    var stream = streams[fileKey(activeKey)];
    if (!stream) return;
    cancelPause(stream);
    if (stream.el.paused) playElement(stream, token);
    rampStream(stream, levelFor(activeKey), RESUME_FADE);
  }

  function setPaused(value) {
    if (value) pauseAudio();
    else resumeAudio();
  }

  function setHold(value) {
    hold = Boolean(value);
    rampMaster(HOLD_RAMP);
  }

  function setDepth(value) {
    var wanted = Number(value);
    if (!isFinite(wanted) || wanted <= 0) wanted = 1;
    depth = clamp(wanted, 0.2, 1);
    rampMaster(MASTER_RAMP);
  }

  function stop(seconds) {
    stopped = true;
    pending = null;
    awaitingAudible = false;
    clearRetry();
    token += 1;
    var fade = typeof seconds === 'number' ? seconds : STOP_FADE;
    for (var name in streams) {
      if (!has(streams, name)) continue;
      var stream = streams[name];
      if (!stream.started) continue;
      cancelPause(stream);
      rampStream(stream, 0, fade);
      schedulePause(stream, fade);
    }
    activeKey = '';
    activeStage = '';
    fireChange();
  }

  function onEnded(stream) {
    if (stream.key !== fileKey(activeKey) || stopped || uiPaused || hidden()) return;
    stream.looping = false;
    try { stream.el.currentTime = 0; } catch (_) {}
    var my = token;
    playElement(stream, my);
    rampStream(stream, levelFor(activeKey), LOOP_FADE);
  }

  function onTimeUpdate(stream) {
    if (stream.key !== fileKey(activeKey) || stopped || uiPaused || hidden() || stream.looping) return;
    var duration = Number(stream.el.duration) || 0;
    var current = Number(stream.el.currentTime) || 0;
    var left = duration - current;
    if (duration > 0 && left <= LOOP_FADE && left > 0.25) {
      stream.looping = true;
      rampStream(stream, 0, Math.max(0.2, left));
    }
  }

  function onVisibility() {
    if (!ctx || uiPaused || stopped || !activeKey) return;
    var stream = streams[fileKey(activeKey)];
    if (!stream) return;
    if (hidden()) {
      cancelPause(stream);
      rampStream(stream, 0, PAUSE_FADE);
      schedulePause(stream, PAUSE_FADE);
      return;
    }
    cancelPause(stream);
    if (stream.el.paused) playElement(stream, token);
    rampStream(stream, levelFor(activeKey), RESUME_FADE);
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', onVisibility);
  }
})();
