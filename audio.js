/* Yoursanctuary — scene-bound score and sparse ambience. */
(function () {
  'use strict';

  var SCORE_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-score-v1/';
  var PREVIEW_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-preview-ys009-v1/';
  var PREVIEW_CONTINUATION_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-preview-ys009-v2/';
  var NEW_AUDIO_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-ys012-v1/';
  var AMBIENCE_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-session-v2/';
  var WEBM_TYPE = 'audio/webm; codecs="opus"';
  var MUSIC_GAIN = 0.68;
  var HOLD_LEVEL = 0.45;
  var IN_FADE = 1.25;
  var OUT_FADE = 0.9;
  var STOP_FADE = 4.5;
  var PAUSE_FADE = 0.3;
  var RESUME_FADE = 0.9;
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
    6: { file: '01-the-distant-sun', level: 1, loop: false },
    7: { file: '02-undertow', level: 1, loop: false },
    8: { file: '03-in-this-moment', level: 1, loop: false },
    9: { file: '04-the-long-dark', level: 1, loop: false },
    10: { file: '05-i-walk-with-ghosts', level: 1, loop: false },
    11: { file: '07-a-kind-of-hope', level: 1, loop: false },
    12: { file: '04-life-in-motion', level: 1, loop: false },
    13: { file: '07-never-dying', level: 1, loop: false },
    14: { file: '09-first-snow', level: 1, loop: false }
  };

  /* Explicit scene binding. The ten-scene forest route carries its own cues;
     11-17 keep the entry bed, 18-29 descent, 30 threshold, 31-46 emergence,
     47-60 return. Index 0 is unused. */
  var STORY_PREVIEW = Boolean(window.location && /(?:^|[?&])story=14(?:&|$)/.test(window.location.search));
  // Each storyboard episode has a continuous theme. Index 0 is unused.
  var STORY_PART = [
    0,
    8, 8,             // 1–2: opening
    12, 12,           // 3–4: the forest path
    9, 9,             // 5–6: resistance
    11, 11, 11,       // 7–9: warmth and encounter
    10, 10, 10, 10,   // 10–13: loss and separation
    13, 13, 13,       // 14–16: toward the mountains
    7, 7, 7,          // 17–19: the sea and storm
    6                 // 20: Niagara
  ];
  var STORY_SCORE_FADE = 0.7;
  // Match the louder storyboard masters to the other episode cues.
  var STORY_SCORE_LEVEL = { 7: 0.91, 9: 0.88, 13: 0.83 };
  var SCENE_PART = [
    0,
    7, 8, 11, 12, 0, 6, 13, 10, 14, 9,
    1, 1, 1, 1, 1, 1, 1,
    2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
    3,
    4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4,
    5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5
  ];

  /* The only non-music additions. Everything else is score only. */
  var SCENE_AMBIENCE = {
    27: 'calm',
    28: 'deep',
    29: 'deep'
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
  var activePart = 0;
  var activeScene = 0;
  var pendingScene = 0;
  var positionAtPause = 0;
  var buffers = {};
  var loads = {};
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

  function partFor(scene) {
    var number = Math.round(Number(scene) || 0);
    var parts = STORY_PREVIEW ? STORY_PART : SCENE_PART;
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
      param.cancelScheduledValues(now);
      param.setValueAtTime(Number(param.value) || 0, now);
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
    var level = STORY_PREVIEW ? (STORY_SCORE_LEVEL[part] || 1) : 1;
    return PARTS[part].level * level * (snow ? SNOW_LEVEL : 1);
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
      if (number === lastPart || number === retainPart || number === 3) continue;
      delete buffers[number];
      delete loads[number];
    }
  }

  function fetchPart(root, part, format) {
    var controller = typeof window.AbortController === 'function' ? new window.AbortController() : null;
    var options = { mode: 'cors', credentials: 'omit' };
    if (controller) options.signal = controller.signal;
    var timer;
    var deadline = new Promise(function (_, reject) {
      timer = window.setTimeout(function () {
        if (controller) controller.abort();
        reject(new Error('score timeout'));
      }, 5500);
    });
    var request = Promise.resolve().then(function () {
      return window.fetch(root + fileFor(part) + '.' + format, options);
    }).then(function (response) {
      if (!response || !response.ok) throw new Error('score http');
      return response.arrayBuffer();
    }).then(decode).then(function (buffer) {
      if (!buffer || !buffer.duration) throw new Error('score decode');
      return buffer;
    });
    return Promise.race([request, deadline]).finally(function () {
      window.clearTimeout(timer);
    });
  }

  function loadPart(part) {
    if (!ctx || !PARTS[part]) return Promise.reject(new Error('no context'));
    if (buffers[part]) return Promise.resolve(buffers[part]);
    if (loads[part]) return loads[part];
    var root = part >= 12 ? NEW_AUDIO_ROOT : (part >= 9 ? PREVIEW_CONTINUATION_ROOT :
      (part >= 6 ? PREVIEW_ROOT : SCORE_ROOT));
    var format = preferredFormat;
    loads[part] = fetchPart(root, part, format).catch(function () {
      var alternate = format === 'webm' ? 'm4a' : 'webm';
      return fetchPart(root, part, alternate).then(function (buffer) {
        preferredFormat = alternate;
        return buffer;
      });
    }).then(function (buffer) {
      buffers[part] = buffer;
      evict(part);
      return buffer;
    }).catch(function (error) {
      delete loads[part];
      throw error;
    });
    return loads[part];
  }

  function ensureSource(part, offset) {
    if (!ctx || !buffers[part] || muted || stopped) return null;
    var buffer = buffers[part];
    var source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = STORY_PREVIEW || Boolean(PARTS[part].loop);
    if (STORY_PREVIEW && buffer.duration >= 5) {
      source.loopStart = 1;
      source.loopEnd = buffer.duration - 1.2;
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
      return null;
    }
    var fadeIn = STORY_PREVIEW ? STORY_SCORE_FADE : part >= 6 ? 0.24 : IN_FADE;
    try {
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(partTarget(part), when + fadeIn);
    } catch (_) {
      gain.gain.value = partTarget(part);
    }
    var record = {
      part: part,
      scene: activeScene,
      source: source,
      gain: gain,
      startedAt: when,
      offset: startAt
    };
    source.onended = function () {
      if (active === record) {
        active.source = null;
        active.gain = null;
      }
    };
    active = record;
    return record;
  }

  function stopActive(seconds) {
    var record = active;
    if (!record) return;
    active = null;
    fadeOut(record, seconds);
  }

  function fadeOut(record, seconds) {
    if (record.stopTimer) window.clearTimeout(record.stopTimer);
    var fade = Math.max(0.02, Number(seconds) || OUT_FADE);
    var now = ctx ? ctx.currentTime : 0;
    if (record.fadeEndsAt !== undefined) fade = Math.min(fade, Math.max(0.02, record.fadeEndsAt - now));
    record.fadeEndsAt = now + fade;
    if (record.gain) {
      try {
        record.gain.gain.cancelScheduledValues(now);
        record.gain.gain.setValueAtTime(Number(record.gain.gain.value) || 0, now);
        record.gain.gain.linearRampToValueAtTime(0, now + fade);
      } catch (_) {}
    }
    if (record.source) {
      record.stopTimer = window.setTimeout(function () {
        try { record.source.stop(); } catch (_) {}
      }, fade * 1000 + 80);
    }
  }

  function position() {
    if (!active || !active.source || !buffers[active.part] || !ctx) return positionAtPause;
    var duration = Number(buffers[active.part].duration) || 0;
    if (!(duration > 0)) return positionAtPause;
    var elapsed = Math.max(0, ctx.currentTime - active.startedAt);
    var loopEnd = active.source.loopEnd;
    if (STORY_PREVIEW && loopEnd > active.source.loopStart) {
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
    rampParam(active.gain.gain, partTarget(active.part), 1.1);
  }

  function switchTo(part, scene, offset) {
    if (!PARTS[part]) return false;
    var my = ++token;
    if (activePart && activePart !== part) lastPart = activePart;
    pendingScene = 0;
    activePart = part;
    activeScene = scene;
    positionAtPause = offset || 0;
    var fade = STORY_PREVIEW ? STORY_SCORE_FADE : part >= 6 ? 0.25 : OUT_FADE;
    if (!STORY_PREVIEW || buffers[part]) stopActive(fade);
    if (buffers[part]) {
      ensureSource(part, offset || 0);
      fireChange();
      return true;
    }
    loadPart(part).then(function () {
      if (my !== token || activePart !== part || muted || stopped || uiPaused || hidden()) return;
      if (STORY_PREVIEW) stopActive(fade);
      if (!ensureSource(part, offset || 0)) return;
      fireChange();
    }).catch(function () {
      if (STORY_PREVIEW && my === token && activePart === part) stopActive(fade);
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
    if (number < 1 || number >= (STORY_PREVIEW ? STORY_PART : SCENE_PART).length) return false;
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
    var previousScene = activeScene;
    activeScene = number;
    if (number > 30) retainPart = 0;
    var wantSnow = !STORY_PREVIEW && number === 3;
    if (wantSnow !== snow) {
      snow = wantSnow;
      rampTone();
      rampActiveLevel();
    }
    if (number === 30) {
      if (!thresholdDone) {
        pendingScene = 0;
        return true;
      }
      enterThresholdSilence();
      updateAmbience(30);
      return true;
    }
    if (thresholdMode) {
      thresholdMode = false;
      rampTone();
    }
    if (!STORY_PREVIEW && number === 5) {
      pendingScene = 0;
      if (activePart) {
        ++token;
        lastPart = activePart;
        activePart = 0;
        positionAtPause = 0;
        stopActive(previousScene === 4 ? 1.6 : OUT_FADE);
        fireChange();
      }
      updateAmbience(number);
      return true;
    }
    var part = partFor(number);
    if (!part) return false;
    var offset = 0;
    if (part === activePart) {
      if (!buffers[part]) {
        switchTo(part, number, offset);
        updateAmbience(number);
        return true;
      }
      if (!active || (!active.source && (STORY_PREVIEW || part < 6))) ensureSource(part, positionAtPause || 0);
      else rampActiveLevel();
      updateAmbience(number);
      fireChange();
      return true;
    }
    switchTo(part, number, offset);
    updateAmbience(number);
    return true;
  }

  function warm(scene) {
    if (muted || !unlocked) return;
    var part = partFor(scene);
    if (!part || buffers[part] || loads[part]) return;
    if (!ensureContext() || ctx.state !== 'running') return;
    warmPart = part;
    loadPart(part).catch(noop);
  }

  function threshold() {
    if (STORY_PREVIEW || !ctx) return false;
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
    positionAtPause = active && active.part !== activePart ? 0 : position();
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
    pendingScene = 0;
    positionAtPause = 0;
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

  function stop(seconds) {
    stopped = true;
    pendingScene = 0;
    positionAtPause = 0;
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

  function onVisibility() {
    if (!ctx) return;
    if (hidden()) {
      if (uiPaused || stopped || muted || !activeScene) return;
      hiddenPause = true;
      positionAtPause = active && active.part !== activePart ? 0 : position();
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
})();
