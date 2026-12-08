/* Yoursanctuary — scene-bound score and sparse ambience. */
(function () {
  'use strict';

  var SCORE_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-score-v1/';
  var PROD_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/releases/ys-prod-02/audio/';
  var PROD_INTRO_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/releases/ys-review-v75/audio/';
  var FATE_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/archive/ys-prod-02/audio-dreampop/';
  var STARS_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/releases/ys-stars/audio/';
  var AMBIENCE_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-session-v2/';
  var PROD_ROUTE = Boolean(window.VIDEOS_PROD_02 && window.VIDEOS_PROD_02.length);
  var SCORE_LOOP_START = 1;
  var SCORE_LOOP_TAIL = 1.2;
  var SCORE_LOOP_BLEND = 0.03;
  var WEBM_TYPE = 'audio/webm; codecs="opus"';
  /* Two sources overlap during a crossfade, the incoming source starts at zero
     and one ambience layer adds to the bus. Keeping the master at 0.30 leaves
     every realistic three-voice overlap below full scale: 0.30 × 3 + 0.30 ×
     0.15 = 0.945. */
  var MUSIC_GAIN = 0.30;
  var HOLD_LEVEL = 0.45;
  var IN_FADE = 1.25;
  var OUT_FADE = 0.9;
  var STOP_FADE = 4.5;
  var PAUSE_FADE = 0.3;
  var RESUME_FADE = 0.9;
  var REVERSE_FADE = 1.2;
  var THRESHOLD_FADE = 2.0;
  var MASTER_RAMP = 0.6;
  var HOLD_RAMP = 0.3;
  var SNOW_LEVEL = 0.55;
  var SNOW_TONE = 2600;
  var OPEN_TONE = 9000;

  var PARTS = {
    1: { file: 'part1-entry', level: 1, loop: true },
    2: { file: 'part2-descent', level: 1, loop: true },
    3: { file: 'part3-threshold', level: 0.5, loop: false },
    4: { file: 'part4-emergence', level: 1, loop: true },
    5: { file: 'part5-return', level: 0.95, loop: true },
    6: { file: 'the-distant-sun', level: 1, loop: true },
    7: { file: 'undertow', level: 1, loop: true },
    8: { file: 'aurora', level: 1, loop: true, entry: 2.5 },
    9: { file: 'the-long-dark', level: 1, loop: true },
    10: { file: 'i-walk-with-ghosts', level: 1, loop: true },
    11: { file: 'a-kind-of-hope', level: 1, loop: true },
    12: { file: 'life-in-motion', level: 1, loop: true },
    13: { file: 'never-dying', level: 1, loop: true },
    14: { file: 'shadows-and-dust', level: 0.95, loop: true },
    15: { file: 'penumbra', level: 0.95, loop: true },
    16: { file: 'ephemera', level: 0.95, loop: true },
    17: { file: 'the-climb', level: 0.95, loop: false },
    18: { file: 'adrift-among-infinite-stars', level: 0.92, loop: true }
  };

  // The archive has fifteen cues for the sixty positions in a Fate session.
  var FATE_PART = [0];
  for (var cue = 1; cue <= 15; cue += 1) {
    PARTS[18 + cue] = {
      file: 'dp-' + (cue < 10 ? '0' : '') + cue,
      archive: true,
      level: 1,
      loop: true,
      entry: 1
    };
  }
  for (var scene = 0; scene < 60; scene += 1) {
    FATE_PART.push(19 + scene % 15);
  }

  /* One continuous theme per production episode; index 0 is unused. */
  var STORY_PART = [
    0,
    8, 8,
    12, 12,
    9, 9,
    11, 11, 11,
    10, 10, 10, 10,
    7, 7, 7,
    13, 13, 13,
    6
  ];
  var STORY_LEVEL = { 7: 0.91, 9: 0.88, 13: 0.83 };

  /* Explicit scene binding: 1-17 entry, 18-29 descent, 30 threshold,
     31-46 emergence, 47-60 return. Index 0 is unused. */
  var SCENE_PART = [
    0,
    1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
    3,
    4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4,
    5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5
  ];

  /* To the Stars: five continuous themes, one per episode. Index 0 is unused. */
  var STARS_PART = [
    0,
    14, 14, 14, 14,
    15, 15, 15, 15,
    16, 16, 16, 16, 16,
    17, 17, 17, 17,
    18, 18, 18, 18, 18, 18, 18
  ];
  var STARS_BOUNDARIES = {
    '14>15': 3.6,
    '15>16': 4.0,
    '16>17': 3.4,
    '17>18': 4.5
  };

  /* The only non-music additions. Everything else is score only. */
  var SCENE_AMBIENCE = {
    26: 'calm',
    27: 'calm',
    28: 'deep',
    29: 'deep',
    60: 'shore'
  };

  var AMBIENCE_FILE = {
    calm: 'calm-river',
    deep: 'deep-water',
    shore: 'shore-seagulls'
  };

  var AMBIENCE_LEVEL = {
    calm: 0.09,
    deep: 0.11,
    shore: 0.15
  };

  var ctx = null;
  var master = null;
  var highpass = null;
  var toneFilter = null;
  var active = null;
  var outgoingProduction = null;
  var fadingRecords = [];
  var activeRoute = 'journey';
  var activePart = 0;
  var activeScene = 0;
  var pendingScene = 0;
  var positionAtPause = 0;
  var pausedPart = 0;
  var buffers = {};
  var loads = {};
  var requests = {};
  function cancelDownloadsExcept(part) {
    Object.keys(requests).forEach(function (key) {
      if (Number(key) !== part) requests[key].abort();
    });
  }
  var triedM4A = {};
  var warmPart = 0;
  var lastPart = 0;
  var retainPart = 0;
  var ambience = {};
  var ambienceKey = '';
  var ambienceTimers = {};
  var shoreDone = false;
  var unlocked = false;
  var muted = false;
  var uiPaused = false;
  var hiddenPause = false;
  var stopped = true;
  var thresholdDone = false;
  var thresholdMode = false;
  var snow = false;
  var hold = false;
  var depth = 1;
  var token = 0;
  var preferredFormat = chooseFormat();

  var api = {
    unlock: unlock,
    play: play,
    warm: warm,
    setRoute: setRoute,
    route: function () { return activeRoute; },
    pause: function () { setPaused(true); },
    resume: function () { setPaused(false); },
    setPaused: setPaused,
    setMuted: setMuted,
    setHold: setHold,
    setDepth: setDepth,
    threshold: threshold,
    stop: stop,
    isUnlocked: function () { return unlocked; },
    isDeep: function () { return thresholdMode; },
    gain: function () { return MUSIC_GAIN; },
    highpass: function () { return 32; },
    current: function () { return activePart ? 'part' + activePart : ''; },
    category: function () { return activePart ? 'part' + activePart : ''; },
    stage: function () { return activePart ? 'part' + activePart : ''; },
    part: function () { return activePart; },
    scene: function () { return activeScene; },
    format: function () { return preferredFormat; },
    position: position,
    snapshot: snapshot,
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

  function noop() {}

  function chooseFormat() {
    try {
      var probe = document.createElement('audio');
      if (probe && typeof probe.canPlayType === 'function' &&
          probe.canPlayType(WEBM_TYPE)) return 'webm';
    } catch (_) {}
    return 'm4a';
  }

  function fileFor(part) {
    return PARTS[part] ? PARTS[part].file : '';
  }

  function routeParts() {
    if (activeRoute === 'fate') return FATE_PART;
    if (activeRoute === 'stars') return STARS_PART;
    return PROD_ROUTE ? STORY_PART : SCENE_PART;
  }

  function partFor(scene) {
    var number = Math.round(Number(scene) || 0);
    var parts = routeParts();
    if (number < 1 || number >= parts.length) return 0;
    return parts[number] || 0;
  }

  function fireChange() {
    if (typeof api.onChange !== 'function') return;
    try { api.onChange(activePart ? 'part' + activePart : ''); } catch (_) {}
  }

  function rampParam(param, value, seconds) {
    if (!param || !ctx) return;
    var now = ctx.currentTime;
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(now);
      } else {
        param.cancelScheduledValues(now);
        param.setValueAtTime(Number(param.value) || 0, now);
      }
      param.linearRampToValueAtTime(value, now + Math.max(0.02, seconds));
    } catch (_) {
      param.value = value;
    }
  }

  function masterTarget() {
    return MUSIC_GAIN * depth * (hold ? HOLD_LEVEL : 1);
  }

  function partTarget(part) {
    if (!PARTS[part]) return 0;
    var level = activeRoute === 'journey' && PROD_ROUTE && STORY_LEVEL[part]
      ? STORY_LEVEL[part]
      : PARTS[part].level;
    return level * (snow && !PROD_ROUTE ? SNOW_LEVEL : 1);
  }

  function rampMaster(seconds) {
    if (!master) return;
    rampParam(master.gain, masterTarget(), seconds || MASTER_RAMP);
  }

  function ensureContext() {
    if (ctx) return ctx;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      ctx = new Ctx({ latencyHint: 'playback' });
    } catch (_) {
      try {
        ctx = new Ctx();
      } catch (_) {
        return null;
      }
    }
    master = ctx.createGain();
    master.gain.value = MUSIC_GAIN;
    highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 32;
    highpass.Q.value = 0.5;
    toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = OPEN_TONE;
    toneFilter.Q.value = 0.45;
    master.connect(highpass);
    highpass.connect(toneFilter);
    toneFilter.connect(ctx.destination);
    return ctx;
  }

  function decode(arrayBuffer) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      function done(buffer) {
        if (settled) return;
        settled = true;
        resolve(buffer);
      }
      function failed(error) {
        if (settled) return;
        settled = true;
        reject(error || new Error('decode'));
      }
      try {
        var attempt = ctx.decodeAudioData(arrayBuffer, done, failed);
        if (attempt && typeof attempt.then === 'function') attempt.then(done, failed);
      } catch (error) {
        failed(error);
      }
    });
  }

  function evict(keep) {
    for (var key in buffers) {
      if (!has(buffers, key)) continue;
      var number = Number(key);
      if (number === keep || number === activePart || number === warmPart) continue;
      if (active && active.part === number) continue;
      if (number === lastPart || number === retainPart || number === 3) continue;
      delete buffers[number];
    }
  }

  function loadPart(part) {
    if (!ctx || !PARTS[part]) return Promise.reject(new Error('no context'));
    if (buffers[part]) return Promise.resolve(buffers[part]);
    if (loads[part]) return loads[part];
    var archived = PARTS[part].archive;
    var useWebm = !archived && preferredFormat === 'webm';
    var starsPart = activeRoute === 'stars' && part >= 14;
    var url = archived ? FATE_ROOT + fileFor(part) + '.m4a' : (starsPart
      ? STARS_ROOT + (useWebm ? 'webm/' : 'm4a/') + fileFor(part) + '.' + (useWebm ? 'webm' : 'm4a')
      : (PROD_ROUTE && part >= 6
        ? (part === 8 ? PROD_INTRO_ROOT : PROD_ROOT) + (useWebm ? 'webm/' : 'm4a/') + fileFor(part) + '.' + (useWebm ? 'webm' : 'm4a')
        : SCORE_ROOT + fileFor(part) + '.' + (useWebm ? 'webm' : 'm4a')));
    if (ctx.createMediaElementSource && typeof window.HTMLAudioElement === 'function') {
      buffers[part] = { streamUrl: url, duration: Infinity };
      evict(part);
      return Promise.resolve(buffers[part]);
    }
    var request;
    var controller = typeof window.AbortController === 'function' ? new window.AbortController() : null;
    var timeout = 0;
    if (controller) requests[part] = controller;
    try {
      var options = { mode: 'cors', credentials: 'omit' };
      if (controller) options.signal = controller.signal;
      request = window.fetch(url, options);
    } catch (error) {
      delete requests[part];
      return Promise.reject(error);
    }
    var download = request.then(function (response) {
      if (!response || !response.ok) throw new Error('score http');
      return response.arrayBuffer();
    });
    var deadline = new Promise(function (_, reject) {
      timeout = window.setTimeout(function () {
        if (controller) controller.abort();
        reject(new Error('score timeout'));
      }, 20000);
    });
    loads[part] = Promise.race([download, deadline]).then(function (bytes) {
      window.clearTimeout(timeout);
      if (controller && controller.signal.aborted) throw new Error('score cancelled');
      return decode(bytes);
    }).then(function (buffer) {
      if (controller && controller.signal.aborted) throw new Error('score cancelled');
      delete requests[part];
      if (!buffer || !buffer.duration) throw new Error('score decode');
      if (PROD_ROUTE) smoothScoreLoop(buffer);
      buffers[part] = buffer;
      delete loads[part];
      evict(part);
      return buffer;
    }).catch(function (error) {
      window.clearTimeout(timeout);
      delete loads[part];
      delete requests[part];
      if (controller && controller.signal.aborted) throw error;
      /* A failure of one WebM must not poison a concurrent M4A retry:
         each part keeps its own fallback state. */
      if (useWebm && !triedM4A[part]) {
        triedM4A[part] = true;
        preferredFormat = 'm4a';
        return loadPart(part);
      }
      throw error;
    });
    return loads[part];
  }

  function smoothScoreLoop(buffer) {
    if (buffer.duration < 5 || !buffer.sampleRate || typeof buffer.getChannelData !== 'function') return;
    var start = Math.round(SCORE_LOOP_START * buffer.sampleRate);
    var end = buffer.length - Math.round(SCORE_LOOP_TAIL * buffer.sampleRate);
    var blend = Math.round(SCORE_LOOP_BLEND * buffer.sampleRate);
    if (blend < 2 || start < blend || end <= start + blend || end > buffer.length) return;
    for (var channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      var samples = buffer.getChannelData(channel);
      for (var step = 0; step < blend; step += 1) {
        var ratio = step / (blend - 1);
        var tail = end - blend + step;
        samples[tail] = samples[tail] * (1 - ratio) + samples[start - blend + step] * ratio;
      }
    }
  }

  function easeGain(t) { return t * t * (3 - 2 * t); }

  /* Piecewise smoothstep preserves complementary gains and avoids hard edges. */
  function smoothGain(param, from, to, start, seconds) {
    for (var i = 1; i <= 16; i += 1) {
      var t = i / 16;
      param.linearRampToValueAtTime(from + (to - from) * easeGain(t), start + seconds * t);
    }
  }

  function ensureSource(part, offset, fadeIn) {
    if (!ctx || !buffers[part] || muted || stopped) return null;
    var buffer = buffers[part];
    if (buffer.streamUrl) return ensureStreamSource(part, offset, fadeIn, buffer.streamUrl);
    var source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = activeRoute === 'stars'
      ? PARTS[part].loop !== false
      : (PROD_ROUTE || Boolean(PARTS[part].loop));
    if (source.loop && (PROD_ROUTE || activeRoute === 'stars') && buffer.duration >= 5) {
      source.loopStart = SCORE_LOOP_START;
      source.loopEnd = buffer.duration - SCORE_LOOP_TAIL;
    }
    var gain = ctx.createGain();
    gain.gain.value = 0;
    gain.__part = part;
    source.connect(gain);
    gain.connect(master);
    var startAt = Math.max(0, Number(offset) || 0);
    if (buffer.duration > 0) startAt = startAt % buffer.duration;
    var when = ctx.currentTime + 0.03;
    try {
      source.start(when, startAt);
    } catch (_) {
      try { source.disconnect(); gain.disconnect(); } catch (_) {}
      return null;
    }
    var target = partTarget(part);
    var attack = fadeIn || (PROD_ROUTE ? 0.7 : IN_FADE);
    try {
      gain.gain.setValueAtTime(0, when);
      smoothGain(gain.gain, 0, target, when, attack);
    } catch (_) {
      gain.gain.value = target;
    }
    var record = {
      part: part,
      source: source,
      gain: gain,
      startedAt: when,
      offset: startAt,
      live: true,
      released: false,
      releaseTimer: 0,
      env: { from: 0, to: target, start: when, end: when + attack }
    };
    source.onended = function () {
      if (outgoingProduction === record) outgoingProduction = null;
      removeFading(record);
      window.clearTimeout(record.releaseTimer);
      record.releaseTimer = 0;
      record.live = false;
      record.released = true;
      try { source.disconnect(); gain.disconnect(); } catch (_) {}
      if (active === record) {
        active.source = null;
        active.gain = null;
      }
    };
    active = record;
    pausedPart = 0;
    return record;
  }

  function ensureStreamSource(part, offset, fadeIn, url) {
    var el = document.createElement('audio');
    el.crossOrigin = 'anonymous';
    el.preload = 'none';
    el.loop = activeRoute === 'stars' ? PARTS[part].loop !== false : (PROD_ROUTE || Boolean(PARTS[part].loop));
    // Native looping avoids a second network stream. Preserve the authored
    // trimmed loop region where supported by the media timeline.
    var trimmedLoop = el.loop && (PROD_ROUTE || activeRoute === 'stars');
    var loopTimer = 0;
    function checkLoop() {
      if (!trimmedLoop || el.paused || !isFinite(el.duration) || el.duration < 5) return;
      if (el.currentTime >= el.duration - SCORE_LOOP_TAIL) {
        try { el.currentTime = SCORE_LOOP_START; } catch (_) {}
      }
    }
    el.addEventListener('timeupdate', checkLoop);
    el.addEventListener('playing', function () {
      if (trimmedLoop && !loopTimer) loopTimer = window.setInterval(checkLoop, 150);
    });
    el.addEventListener('pause', function () {
      window.clearInterval(loopTimer);
      loopTimer = 0;
    });
    var node, gain;
    try {
      node = ctx.createMediaElementSource(el);
      gain = ctx.createGain();
      gain.gain.value = 0;
      node.connect(gain);
      gain.connect(master);
    } catch (_) { return null; }
    var startupTimer = 0;
    var source = {
      element: el,
      stop: function () { window.clearTimeout(startupTimer); window.clearInterval(loopTimer); loopTimer = 0; el.pause(); el.removeAttribute('src'); el.load(); node.disconnect(); gain.disconnect(); },
      disconnect: function () { node.disconnect(); }
    };
    var previous = active;
    if (previous && previous.source && previous.source.element && !previous.streamReady) {
      var abandoned = previous;
      previous = abandoned.previousStream || null;
      abandoned.live = false;
      releaseRecord(abandoned);
    }
    fadingRecords.slice().forEach(function (old) {
      if (old !== previous) releaseRecord(old);
    });
    var now = ctx.currentTime;
    var target = partTarget(part);
    var attack = fadeIn || IN_FADE;
    var record = { part: part, source: source, gain: gain, startedAt: now, offset: offset || 0,
      live: true, released: false, releaseTimer: 0,
      env: { from: 0, to: 0, start: now, end: now } };
    record.previousStream = previous;
    el.addEventListener('loadedmetadata', function () {
      if (record.released) return;
      try { el.currentTime = Math.min(record.offset, Math.max(0, el.duration - 0.1)); } catch (_) {}
    }, { once: true });
    el.addEventListener('playing', function () {
      if (!record.live || record.released || active !== record) return;
      window.clearTimeout(startupTimer);
      var at = ctx.currentTime;
      record.env = { from: 0, to: target, start: at, end: at + attack };
      smoothGain(gain.gain, 0, target, at, attack);
      record.streamReady = true;
      record.previousStream = null;
      if (previous && previous.source && !previous.released) {
        outgoingProduction = previous;
        fadeRecord(previous, attack);
      }
      previous = null;
    }, { once: true });
    function failed() {
      window.clearTimeout(startupTimer);
      if (record.released) return;
      record.live = false;
      releaseRecord(record);
      if (active === record) {
        active = previous && previous.live && !previous.released ? previous : null;
        activePart = active ? active.part : 0;
        fireChange();
      }
    }
    function retryStream() {
      if (record.released || !record.live || active !== record) return;
      if (/\.webm$/.test(el.src) && !record.retried) {
        record.retried = true;
        el.src = url.replace('/webm/', '/m4a/').replace(/\.webm$/, '.m4a');
        try { var retry = el.play(); if (retry && retry.catch) retry.catch(failed); } catch (_) { failed(); }
      } else failed();
    }
    el.addEventListener('error', retryStream);
    el.addEventListener('ended', failed);
    active = record;
    pausedPart = 0;
    startupTimer = window.setTimeout(failed, 20000);
    el.src = url;
    try { var attempt = el.play(); if (attempt && attempt.catch) attempt.catch(function (error) { if (error && error.name === 'AbortError') return; retryStream(); }); } catch (_) { retryStream(); }
    return record;
  }

  function stopActive(seconds) {
    var record = active;
    var outgoing = outgoingProduction;
    active = null;
    outgoingProduction = null;
    var previousStream = record && record.previousStream;
    fadeRecord(record, seconds);
    if (previousStream && previousStream !== outgoing) fadeRecord(previousStream, seconds);
    if (outgoing && outgoing !== record) {
      fadeRecord(outgoing, Math.min(seconds || PAUSE_FADE, PAUSE_FADE));
    }
  }

  function envelopeLevel(record) {
    if (!record || !record.env || !ctx) return 0;
    var env = record.env;
    var now = ctx.currentTime;
    if (now <= env.start) return env.from;
    if (now >= env.end) return env.to;
    var span = env.end - env.start;
    if (!(span > 0)) return env.to;
    return env.from + (env.to - env.from) * easeGain((now - env.start) / span);
  }

  function clearRelease(record) {
    if (!record) return;
    window.clearTimeout(record.releaseTimer);
    record.releaseTimer = 0;
  }

  function addFading(record) {
    if (!record || fadingRecords.indexOf(record) !== -1) return;
    fadingRecords.push(record);
  }

  function removeFading(record) {
    var index = fadingRecords.indexOf(record);
    if (index !== -1) fadingRecords.splice(index, 1);
  }

  function releaseRecord(record) {
    if (!record || record.released || record.live) return;
    record.released = true;
    clearRelease(record);
    removeFading(record);
    if (outgoingProduction === record) outgoingProduction = null;
    try {
      if (record.source) record.source.stop();
    } catch (_) {
      try { if (record.source) record.source.stop(ctx ? ctx.currentTime : 0); } catch (_) {}
    }
    try { if (record.gain) record.gain.disconnect(); } catch (_) {}
    record.previousStream = null;
    record.source = null;
    record.gain = null;
  }

  function scheduleRelease(record, seconds) {
    clearRelease(record);
    var fade = Math.max(0.02, Number(seconds) || OUT_FADE);
    record.releaseTimer = window.setTimeout(function () {
      record.releaseTimer = 0;
      if (active === record || record.live) return;
      releaseRecord(record);
    }, fade * 1000 + 80);
  }

  function holdGain(record, level) {
    try {
      if (typeof record.gain.gain.cancelAndHoldAtTime === 'function') {
        record.gain.gain.cancelAndHoldAtTime(ctx.currentTime);
      } else {
        record.gain.gain.cancelScheduledValues(ctx.currentTime);
        record.gain.gain.setValueAtTime(level, ctx.currentTime);
      }
    } catch (_) {
      try { record.gain.gain.value = level; } catch (_) {}
    }
  }

  function fadeRecord(record, seconds) {
    if (!record || !record.source || record.released) return;
    if (record.source.element && !record.streamReady) {
      record.live = false;
      releaseRecord(record);
      return;
    }
    var fade = Math.max(0.02, Number(seconds) || OUT_FADE);
    var now = ctx ? ctx.currentTime : 0;
    var level = envelopeLevel(record);
    record.live = false;
    addFading(record);
    record.env = { from: level, to: 0, start: now, end: now + fade };
    if (record.gain) {
      holdGain(record, level);
      try {
        smoothGain(record.gain.gain, level, 0, now, fade);
      } catch (_) {}
    }
    scheduleRelease(record, fade);
  }

  function reviveRecord(record, target, seconds) {
    if (!record || !record.source || record.released) return false;
    var now = ctx ? ctx.currentTime : 0;
    var level = envelopeLevel(record);
    var fade = Math.max(0.05, Number(seconds) || REVERSE_FADE);
    clearRelease(record);
    removeFading(record);
    record.live = true;
    record.env = { from: level, to: target, start: now, end: now + fade };
    if (record.gain) {
      holdGain(record, level);
      try {
        smoothGain(record.gain.gain, level, target, now, fade);
      } catch (_) {}
    }
    return true;
  }

  function fadingProduction(part) {
    if (!active || !outgoingProduction || outgoingProduction === active) return null;
    if (outgoingProduction.part !== part || !outgoingProduction.source) return null;
    if (outgoingProduction.released || outgoingProduction.live) return null;
    return outgoingProduction;
  }

  function position() {
    if (active && active.source && active.source.element) return Number(active.source.element.currentTime) || 0;
    if (!active || !active.source || !active.source.buffer || !ctx) return positionAtPause;
    var duration = Number(active.source.buffer.duration) || 0;
    if (!(duration > 0)) return positionAtPause;
    var elapsed = Math.max(0, ctx.currentTime - active.startedAt);
    var loopEnd = active.source.loopEnd;
    if ((PROD_ROUTE || activeRoute === 'stars') && loopEnd > active.source.loopStart) {
      var time = elapsed + active.offset;
      var loopStart = active.source.loopStart;
      return time < loopEnd ? time : loopStart + (time - loopEnd) % (loopEnd - loopStart);
    }
    var value = (elapsed + active.offset) % duration;
    if (value < 0) value += duration;
    return value;
  }

  function rampTone() {
    if (!toneFilter) return;
    rampParam(toneFilter.frequency, snow ? SNOW_TONE : OPEN_TONE, 1.35);
  }

  function rampActiveLevel() {
    if (!active || !active.gain) return;
    var target = partTarget(active.part);
    if (Math.abs((Number(active.gain.gain.value) || 0) - target) < 0.001) return;
    rampParam(active.gain.gain, target, 1.1);
  }

  function resumeOffset(part) {
    return pausedPart && pausedPart === part ? positionAtPause : 0;
  }

  function switchTo(part, scene, offset) {
    if (!PARTS[part]) return false;

    /* The requested theme already owns the live source. This is the normal
       same-episode swipe, and also the way back while the next theme is still
       loading: keep the position, cancel the pending transition, never fade. */
    if (active && active.source && active.part === part) {
      ++token;
      pendingScene = 0;
      activePart = part;
      activeScene = scene;
      fireChange();
      return true;
    }

    /* Same episode, the theme is still in flight: only the scene number moves. */
    if (part === activePart && !buffers[part] && loads[part]) {
      pendingScene = 0;
      activeScene = scene;
      fireChange();
      return true;
    }

    /* A quick reverse can catch the previous theme while it is still being
       faded out. Reuse that live source, cancel its release and redirect the
       ramp instead of restarting the composition from zero. */
    var fading = fadingProduction(part);
    if (fading) {
      ++token;
      var previousActive = active;
      pendingScene = 0;
      if (activePart && activePart !== part) lastPart = activePart;
      if (previousActive && previousActive.source) {
        fadeRecord(previousActive, REVERSE_FADE);
        outgoingProduction = previousActive;
      } else {
        outgoingProduction = null;
      }
      reviveRecord(fading, partTarget(part), REVERSE_FADE);
      active = fading;
      activePart = part;
      activeScene = scene;
      fireChange();
      return true;
    }

    cancelDownloadsExcept(part);
    var my = ++token;
    var enteringMist = PROD_ROUTE && activeRoute === 'journey' && part === 9 && active && active.part === 12;
    var enteringStorm = PROD_ROUTE && activeRoute === 'journey' && part === 13 && active && active.part === 7;
    if (activePart && activePart !== part) lastPart = activePart;
    var previousPart = active && active.source ? active.part : 0;
    pendingScene = 0;
    activePart = part;
    activeScene = scene;
    var fade;
    if (activeRoute === 'fate') {
      fade = previousPart ? 3.2 : 1.4;
    } else if (activeRoute === 'stars') {
      var key = previousPart + '>' + part;
      fade = STARS_BOUNDARIES[key] || (previousPart ? 3.2 : 1.4);
    } else {
      fade = enteringStorm ? 4.0 : (enteringMist ? 3.5 : (previousPart ? 3.2 : 1.25));
      if (PROD_ROUTE && part === 8 && !active) fade = 0.75;
    }
    function commitTransition() {
      var previous = active;
      if (!ensureSource(part, offset || PARTS[part].entry || 0, fade)) {
        activePart = previous && previous.source ? previous.part : 0;
        fireChange();
        return false;
      }
      if (previous && previous.source && !(active && active.source && active.source.element)) {
        if (PROD_ROUTE || activeRoute === 'stars') {
          if (outgoingProduction) fadeRecord(outgoingProduction, 0.65);
          outgoingProduction = previous;
        }
        fadeRecord(previous, fade);
      }
      return true;
    }
    if (buffers[part]) {
      commitTransition();
      fireChange();
      return true;
    }

    /* Keep the previous theme sounding until the requested one is decoded.
       The token, the part and the playback state are all re-checked so a
       superseded download can never start on its own. */
    loadPart(part).then(function () {
      if (my !== token || activePart !== part || muted || stopped || uiPaused || hidden()) return;
      if (commitTransition()) fireChange();
    }).catch(function () {
      if (my !== token || activePart !== part) return;
      activePart = active && active.source ? active.part : 0;
      fireChange();
    });
    fireChange();
    return true;
  }

  function enterThresholdSilence() {
    thresholdMode = true;
    snow = false;
    rampTone();
    ++token;
    pendingScene = 0;
    activePart = 3;
    activeScene = 30;
    stopActive(1.6);
    stopAmbience(1.6);
    fireChange();
  }

  function play(scene) {
    var number = Math.round(Number(scene) || 0);
    var parts = routeParts();
    if (number < 1 || number >= parts.length) return false;
    if (muted) {
      pendingScene = number;
      return false;
    }
    if (!ensureContext()) return false;
    if (!unlocked) unlock();
    stopped = false;
    if (uiPaused || hidden()) {
      pendingScene = number;
      return true;
    }
    if (ctx.state !== 'running') {
      pendingScene = number;
      resumeContext();
      return true;
    }
    activeScene = number;
    if (PROD_ROUTE || activeRoute === 'stars') {
      var prodPart = partFor(number);
      if (!prodPart) return false;
      if (prodPart === activePart) {
        if (buffers[prodPart] && active && active.source && active.part === prodPart) {
          pendingScene = 0;
          fireChange();
          return true;
        }
        if (!buffers[prodPart] && loads[prodPart]) {
          pendingScene = 0;
          fireChange();
          return true;
        }
        switchTo(prodPart, number, resumeOffset(prodPart));
        return true;
      }
      switchTo(prodPart, number, 0);
      return true;
    }
    if (number > 30) retainPart = 0;
    var wantSnow = number === 3;
    if (wantSnow !== snow) {
      snow = wantSnow;
      rampTone();
      rampActiveLevel();
    }
    if (number === 30) {
      if (!thresholdDone) return threshold();
      enterThresholdSilence();
      updateAmbience(30);
      return true;
    }
    if (thresholdMode) {
      thresholdMode = false;
      rampTone();
    }
    var part = partFor(number);
    if (!part) return false;
    if (part === activePart) {
      if (!buffers[part]) {
        switchTo(part, number, 0);
        updateAmbience(number);
        return true;
      }
      if (!active || !active.source) ensureSource(part, positionAtPause || 0);
      else rampActiveLevel();
      updateAmbience(number);
      fireChange();
      return true;
    }
    switchTo(part, number, 0);
    updateAmbience(number);
    return true;
  }

  function warm(scene) {
    if (muted || !unlocked || Object.keys(loads).length) return;
    var part = partFor(scene);
    if (!part || buffers[part] || loads[part]) return;
    if (!ensureContext() || (ctx.state !== 'running' && scene !== 1)) return;
    warmPart = part;
    loadPart(part).catch(noop);
  }

  function threshold() {
    if (!ctx) return false;
    thresholdDone = true;
    thresholdMode = true;
    if (muted || stopped || uiPaused || hidden()) {
      pendingScene = 30;
      return true;
    }
    var my = ++token;
    pendingScene = 0;
    retainPart = activePart;
    activePart = 3;
    activeScene = 30;
    snow = false;
    rampTone();
    stopActive(THRESHOLD_FADE);
    stopAmbience(THRESHOLD_FADE);
    loadPart(3).then(function () {
      if (my !== token || muted || stopped || uiPaused || hidden()) return;
      ensureSource(3, 0);
      fireChange();
    }).catch(noop);
    fireChange();
    return true;
  }

  function ensureAmbience(key) {
    if (!ctx || !AMBIENCE_FILE[key]) return null;
    if (ambience[key]) return ambience[key];
    var el;
    try {
      el = new window.Audio();
    } catch (_) {
      el = document.createElement('audio');
    }
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    el.loop = key !== 'shore';
    el.src = AMBIENCE_ROOT + AMBIENCE_FILE[key] + '.' + preferredFormat;
    var gain = ctx.createGain();
    gain.gain.value = 0;
    gain.__key = key;
    var src = null;
    try {
      src = ctx.createMediaElementSource(el);
      src.connect(gain);
    } catch (_) {
      src = null;
    }
    gain.connect(master);
    var node = { key: key, el: el, gain: gain, src: src, retried: false, pauseTimer: 0 };
    el.addEventListener('error', function () {
      if (node.retried || preferredFormat !== 'webm') return;
      node.retried = true;
      try {
        el.src = AMBIENCE_ROOT + AMBIENCE_FILE[key] + '.m4a';
        if (typeof el.load === 'function') el.load();
      } catch (_) {}
    });
    ambience[key] = node;
    return node;
  }

  function clearAmbienceTimer(key) {
    if (!ambienceTimers[key]) return;
    window.clearTimeout(ambienceTimers[key]);
    ambienceTimers[key] = 0;
  }

  function clearAmbiencePause(node) {
    if (!node || !node.pauseTimer) return;
    window.clearTimeout(node.pauseTimer);
    node.pauseTimer = 0;
  }

  function scheduleAmbiencePause(node, seconds) {
    if (!node) return;
    clearAmbiencePause(node);
    node.pauseTimer = window.setTimeout(function () {
      node.pauseTimer = 0;
      try { node.el.pause(); } catch (_) {}
    }, Math.max(0, Number(seconds) || 0) * 1000 + 80);
  }

  function startAmbience(key) {
    if (muted || stopped || uiPaused || hidden() || !ctx) return;
    if (key === 'shore' && shoreDone) return;
    var node = ensureAmbience(key);
    if (!node) return;
    var el = node.el;
    clearAmbiencePause(node);
    try {
      if (el.paused) {
        if (key === 'shore') el.currentTime = 0;
        var attempt = el.play();
        if (attempt && typeof attempt.catch === 'function') attempt.catch(noop);
      } else if (key === 'shore') {
        el.currentTime = 0;
      }
    } catch (_) {}
    rampParam(node.gain.gain, AMBIENCE_LEVEL[key], 1.5);
    ambienceKey = key;
    clearAmbienceTimer(key);
    if (key === 'shore') {
      shoreDone = true;
      ambienceTimers[key] = window.setTimeout(function () {
        ambienceTimers[key] = 0;
        rampParam(node.gain.gain, 0, 2.4);
        ambienceTimers[key] = window.setTimeout(function () {
          ambienceTimers[key] = 0;
          try { el.pause(); } catch (_) {}
        }, 2500);
      }, 4300);
    }
  }

  function stopAmbience(seconds) {
    var fade = Math.max(0.02, Number(seconds) || 1.2);
    ambienceKey = '';
    for (var key in ambience) {
      if (!has(ambience, key)) continue;
      var node = ambience[key];
      clearAmbienceTimer(key);
      clearAmbiencePause(node);
      rampParam(node.gain.gain, 0, fade);
      scheduleAmbiencePause(node, fade);
    }
  }

  function updateAmbience(scene) {
    var wanted = SCENE_AMBIENCE[scene] || '';
    if (wanted === ambienceKey) return;
    if (!wanted) {
      stopAmbience(1.4);
      return;
    }
    if (wanted === 'shore' && shoreDone) {
      stopAmbience(1.0);
      return;
    }
    stopAmbience(1.2);
    startAmbience(wanted);
  }

  function pauseAudio() {
    if (uiPaused) return;
    uiPaused = true;
    if (activeScene) pendingScene = activeScene;
    pausedPart = active && active.source ? active.part : 0;
    positionAtPause = position();
    ++token;
    stopActive(PAUSE_FADE);
    stopAmbience(PAUSE_FADE);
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
    if (muted || stopped) return;
    if (pendingScene) {
      var scene = pendingScene;
      pendingScene = 0;
      play(scene);
      return;
    }
    if (activeScene) {
      play(activeScene);
    }
  }

  function setPaused(value) {
    if (value) pauseAudio();
    else resumeAudio();
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (!muted) return;
    cancelDownloadsExcept(0);
    pendingScene = 0;
    positionAtPause = 0;
    pausedPart = 0;
    ++token;
    stopActive(0.35);
    stopAmbience(0.35);
    activePart = 0;
    activeScene = 0;
    fireChange();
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

  function hardStop() {
    cancelDownloadsExcept(0);
    ++token;
    pendingScene = 0;
    var records = fadingRecords.slice();
    if (active && records.indexOf(active) === -1) records.push(active);
    if (active && active.previousStream && records.indexOf(active.previousStream) === -1) records.push(active.previousStream);
    if (outgoingProduction && records.indexOf(outgoingProduction) === -1) records.push(outgoingProduction);
    active = null;
    outgoingProduction = null;
    fadingRecords = [];
    for (var i = 0; i < records.length; i += 1) {
      var record = records[i];
      if (!record) continue;
      clearRelease(record);
      record.live = false;
      record.released = true;
      try { if (record.source) record.source.stop(); } catch (_) {}
      try {
        if (record.source) record.source.disconnect();
        if (record.gain) record.gain.disconnect();
      } catch (_) {}
    }
    stopAmbience(0.05);
    activePart = 0;
    activeScene = 0;
    pausedPart = 0;
    positionAtPause = 0;
    stopped = true;
  }

  function setRoute(route, options) {
    var next = route === 'stars' || route === 'fate' ? route : 'journey';
    var keepFade = Boolean(options && options.keepFade);
    if (next === activeRoute && !fadingRecords.length && !active && !outgoingProduction) return true;
    if (!keepFade && (active || outgoingProduction || fadingRecords.length)) hardStop();
    activeRoute = next;
    pendingScene = 0;
    activePart = 0;
    activeScene = 0;
    fireChange();
    return true;
  }

  function stop(seconds) {
    cancelDownloadsExcept(0);
    stopped = true;
    pendingScene = 0;
    positionAtPause = 0;
    pausedPart = 0;
    thresholdDone = false;
    thresholdMode = false;
    snow = false;
    ++token;
    stopActive(typeof seconds === 'number' ? seconds : STOP_FADE);
    stopAmbience(typeof seconds === 'number' ? seconds : STOP_FADE);
    activePart = 0;
    activeScene = 0;
    shoreDone = false;
    lastPart = 0;
    retainPart = 0;
    fireChange();
  }

  function resumeContext() {
    if (!ctx) return;
    var attempt = null;
    try {
      attempt = ctx.resume();
    } catch (_) {
      attempt = null;
    }
    if (attempt && typeof attempt.then === 'function') {
      attempt.then(function () { activate(); }, function () { activate(); });
    } else {
      activate();
    }
  }

  function activate() {
    if (!ctx || !unlocked || muted || stopped || uiPaused || hidden()) return false;
    if (ctx.state !== 'running') return false;
    if (pendingScene) {
      var scene = pendingScene;
      pendingScene = 0;
      play(scene);
      return true;
    }
    if (activeScene && (!active || !active.source)) {
      play(activeScene);
    }
    return true;
  }

  function unlock() {
    var context = ensureContext();
    if (!context) return false;
    unlocked = true;
    if (context.state === 'running') {
      activate();
      return true;
    }
    resumeContext();
    return true;
  }

  function onVisibility(event) {
    if (!ctx) return;
    if (hidden() || (event && event.type === 'pagehide')) {
      if (hiddenPause || uiPaused || stopped || muted || !activeScene) return;
      hiddenPause = true;
      pausedPart = active && active.source ? active.part : 0;
      positionAtPause = position();
      ++token;
      stopActive(PAUSE_FADE);
      stopAmbience(PAUSE_FADE);
      return;
    }
    if (!hiddenPause) return;
    hiddenPause = false;
    if (uiPaused || stopped || muted || !activeScene) return;
    if (ctx.state !== 'running') {
      resumeContext();
      return;
    }
    play(activeScene);
  }

  function snapshot() {
    var parts = [];
    for (var key in buffers) {
      if (has(buffers, key)) parts.push(Number(key));
    }
    return {
      route: activeRoute,
      part: activePart,
      scene: activeScene,
      pending: pendingScene,
      playing: Boolean(active && active.source),
      offset: Math.round(position() * 1000) / 1000,
      format: preferredFormat,
      buffers: parts.sort(function (a, b) { return a - b; }),
      threshold: thresholdMode,
      snow: snow,
      muted: muted,
      paused: uiPaused,
      stopped: stopped
    };
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (window.addEventListener) {
    window.addEventListener('pagehide', onVisibility);
    window.addEventListener('pageshow', onVisibility);
  }
})();
