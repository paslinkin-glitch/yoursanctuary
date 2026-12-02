/* Yoursanctuary — scene cues over Scott Buckley recordings, plus sparse ambience. */
(function () {
  'use strict';

  var AMBIENCE_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-session-v2/';
  var WEBM_TYPE = 'audio/webm; codecs="opus"';
  var MUSIC_GAIN = 0.62;
  var HOLD_LEVEL = 0.45;
  var DEFAULT_IN = 0.75;
  var DEFAULT_OUT = 0.65;
  var STOP_FADE = 4.5;
  var PAUSE_FADE = 0.3;
  var RESUME_FADE = 0.9;
  var THRESHOLD_FADE = 0.6;
  var MASTER_RAMP = 0.6;
  var HOLD_RAMP = 0.3;
  var OPEN_TONE = 9000;

  /* A recording is a licensed master. A cue is one scene's entry into it.
     The two are deliberately separate: changing scene always starts that
     scene's cue at its own entry, never continues the previous scene's phrase. */
  var RECORDINGS = {
    A: {
      id: 'A',
      title: 'The Distant Sun',
      mix: 'main mix',
      page: 'https://www.scottbuckley.com.au/library/the-distant-sun/',
      author: 'Scott Buckley',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      changes: 'Scene excerpt with entry and exit fades; no other edits.'
    },
    B: {
      id: 'B',
      title: 'Intervention',
      mix: 'Full Mix',
      page: 'https://www.scottbuckley.com.au/library/intervention/',
      author: 'Scott Buckley',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      changes: 'Scene excerpt with entry and exit fades; no other edits.'
    },
    C: {
      id: 'C',
      title: 'Intervention',
      mix: 'No Piano Melody',
      page: 'https://www.scottbuckley.com.au/library/intervention/',
      author: 'Scott Buckley',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      changes: 'Scene excerpt with entry and exit fades; no other edits.'
    },
    D: {
      id: 'D',
      title: 'Undertow',
      mix: 'main mix',
      page: 'https://www.scottbuckley.com.au/library/undertow/',
      author: 'Scott Buckley',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      changes: 'Scene excerpt with entry and exit fades; no other edits.'
    },
    E: {
      id: 'E',
      title: 'In This Moment',
      mix: 'Full Mix',
      page: 'https://www.scottbuckley.com.au/library/in-this-moment/',
      author: 'Scott Buckley',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      changes: 'Scene excerpt with entry and exit fades; no other edits.'
    },
    F: {
      id: 'F',
      title: 'The Climb',
      mix: 'Full Mix',
      page: 'https://www.scottbuckley.com.au/library/the-climb/',
      author: 'Scott Buckley',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      changes: 'Scene excerpt with entry and exit fades; no other edits.'
    }
  };

  /* 1–60 in the YS-006 montage order. Ø is encoded as an empty string. */
  var CUE_SHEET = [
    '',
    'A', 'B', 'E', 'C', 'C', 'C', 'A', 'C', 'C', 'A',
    'A', 'B', 'B', 'D', 'D', 'D', 'C', 'D', 'D', 'D',
    'C', 'C', 'C', 'A', 'A', 'B', 'C', 'D', 'D', '',
    'E', 'E', 'A', 'A', 'A', 'E', 'E', 'A', 'E', 'A',
    'A', 'A', 'F', 'F', 'F', 'F', 'A', 'A', 'D', 'E',
    'C', 'D', 'D', 'D', 'C', 'A', 'E', 'E', 'D', 'E'
  ];

  /* The transitions the owner described, expressed without invented timecodes.
     Entry stays null until the recordings are listened to scene by scene. */
  var CUE_SPECIAL = {
    2: { variant: 'piano-phrase', in: 0.9 },
    3: { variant: 'sparse-piano', gap: 0.4, in: 0.8 },
    29: { variant: 'strained', out: 0.8 },
    30: { variant: 'silence', silence: 0.6, out: 0.6 },
    31: { variant: 'lake', in: 0.9 },
    45: { variant: 'restrained', in: 0.55, out: 0.55 },
    46: { variant: 'open', in: 0.9, out: 0.55 },
    59: { variant: 'tension', out: 0.7 },
    60: { variant: 'closing', in: 0.9 }
  };

  /* Only the four water frames keep an ambience bed. Scene 60 has no gulls. */
  var SCENE_AMBIENCE = {
    26: 'calm',
    27: 'calm',
    28: 'deep',
    29: 'deep'
  };

  var AMBIENCE_FILE = {
    calm: 'calm-river',
    deep: 'deep-water'
  };

  var AMBIENCE_LEVEL = {
    calm: 0.09,
    deep: 0.11
  };

  var cueCache = {};

  /* Fill each pair only after the licensed WebM/Opus and M4A/AAC masters are
     delivered. An empty pair keeps the cue silent; it never falls back to the
     retired synthetic score. Tests inject the same shape through
     window.SANCTUARY_MUSIC_SOURCES. */
  var sources = {};
  for (var sourceKey in RECORDINGS) {
    if (has(RECORDINGS, sourceKey)) sources[sourceKey] = { webm: '', m4a: '' };
  }
  var ctx = null;
  var master = null;
  var highpass = null;
  var toneFilter = null;
  var active = null;
  var activeCue = null;
  var activeScene = 0;
  var pendingScene = 0;
  var positionAtPause = 0;
  var buffers = {};
  var loads = {};
  var controllers = {};
  var triedM4A = {};
  var warmLetter = '';
  var lastLetter = '';
  var retainLetter = '';
  var ambience = {};
  var ambienceKey = '';
  var ambienceTimers = {};
  var startTimer = 0;
  var unlocked = false;
  var muted = false;
  var uiPaused = false;
  var hiddenPause = false;
  var stopped = true;
  var thresholdMode = false;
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
    current: function () { return activeCue && activeCue.recording ? activeCue.recording : ''; },
    category: function () { return api.current(); },
    stage: function () { return api.current(); },
    cue: function () { return activeCue; },
    cueFor: cueFor,
    credits: function () { return CREDITS; },
    recordings: function () { return RECORDINGS; },
    format: function () { return preferredFormat; },
    position: position,
    snapshot: snapshot,
    onChange: null
  };
  window.SanctuaryAudio = api;

  var CREDITS = Object.keys(RECORDINGS).map(function (key) {
    var item = RECORDINGS[key];
    return {
      id: item.id,
      title: item.title,
      mix: item.mix,
      author: item.author,
      original: item.page,
      license: item.license,
      licenseUrl: item.licenseUrl,
      changes: item.changes
    };
  });

  (function readSources() {
    var supplied = null;
    try {
      supplied = window.SANCTUARY_MUSIC_SOURCES || null;
    } catch (_) {
      supplied = null;
    }
    if (!supplied || typeof supplied !== 'object') return;
    for (var key in supplied) {
      if (!Object.prototype.hasOwnProperty.call(supplied, key)) continue;
      if (!RECORDINGS[key] || !supplied[key] || typeof supplied[key] !== 'object') continue;
      sources[key] = {
        webm: typeof supplied[key].webm === 'string' ? supplied[key].webm : '',
        m4a: typeof supplied[key].m4a === 'string' ? supplied[key].m4a : ''
      };
    }
  })();

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function pad2(value) {
    var number = Math.max(0, Number(value) || 0);
    return (number < 10 ? '0' : '') + number;
  }

  function hidden() {
    return typeof document !== 'undefined' && document.hidden === true;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function noop() {}

  function cueFor(scene) {
    var number = Math.round(Number(scene) || 0);
    if (number < 1 || number >= CUE_SHEET.length) return null;
    if (cueCache[number]) return cueCache[number];
    var letter = CUE_SHEET[number] || '';
    var special = CUE_SPECIAL[number] || {};
    var cue = {
      id: letter ? letter + '-' + pad2(number) : 'silence-' + pad2(number),
      scene: number,
      recording: letter,
      entry: null,
      entryPending: Boolean(letter),
      variant: special.variant || 'scene',
      fadeIn: special.in || DEFAULT_IN,
      fadeOut: special.out || DEFAULT_OUT,
      gap: special.gap || 0,
      silence: special.silence || 0
    };
    cueCache[number] = cue;
    return cue;
  }

  function chooseFormat() {
    try {
      var probe = document.createElement('audio');
      if (probe && typeof probe.canPlayType === 'function' &&
          probe.canPlayType(WEBM_TYPE)) return 'webm';
    } catch (_) {}
    return 'm4a';
  }

  function sourceFor(letter) {
    var item = sources[letter];
    if (!item) return '';
    if (preferredFormat === 'webm') return item.webm || item.m4a || '';
    return item.m4a || item.webm || '';
  }

  function fireChange() {
    if (typeof api.onChange !== 'function') return;
    try { api.onChange(activeCue ? activeCue.id : ''); } catch (_) {}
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

  function cancelTimer() {
    window.clearTimeout(startTimer);
    startTimer = 0;
  }

  function abortLoads(keep) {
    for (var key in controllers) {
      if (!has(controllers, key) || key === keep) continue;
      try { controllers[key].abort(); } catch (_) {}
      delete controllers[key];
      delete loads[key];
    }
  }

  function evict(keep) {
    for (var key in buffers) {
      if (!has(buffers, key)) continue;
      if (key === keep || key === warmLetter || key === lastLetter || key === retainLetter) continue;
      delete buffers[key];
    }
  }

  function loadRecording(letter) {
    if (!ctx) return Promise.reject(new Error('no context'));
    if (buffers[letter]) return Promise.resolve(buffers[letter]);
    if (loads[letter]) return loads[letter];
    var url = sourceFor(letter);
    if (!url) return Promise.reject(new Error('no source'));
    var controller = null;
    try {
      if (typeof AbortController !== 'undefined') controller = new AbortController();
    } catch (_) {
      controller = null;
    }
    if (controller) controllers[letter] = controller;
    var request;
    try {
      request = window.fetch(url, {
        mode: 'cors',
        credentials: 'omit',
        signal: controller ? controller.signal : undefined
      });
    } catch (error) {
      delete controllers[letter];
      return Promise.reject(error);
    }
    loads[letter] = request.then(function (response) {
      if (!response || !response.ok) throw new Error('cue http');
      return response.arrayBuffer();
    }).then(decode).then(function (buffer) {
      delete controllers[letter];
      if (!buffer || !buffer.duration) throw new Error('cue decode');
      buffers[letter] = buffer;
      evict(letter);
      return buffer;
    }).catch(function (error) {
      delete loads[letter];
      delete controllers[letter];
      if (error && (error.name === 'AbortError' || error.code === 20)) throw error;
      if (preferredFormat === 'webm' && !triedM4A[letter]) {
        triedM4A[letter] = true;
        preferredFormat = 'm4a';
        return loadRecording(letter);
      }
      throw error;
    });
    return loads[letter];
  }

  function ensureSource(cue, offset) {
    if (!ctx || muted || stopped) return null;
    var buffer = buffers[cue.recording];
    if (!buffer) return null;
    var source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = false;
    var gain = ctx.createGain();
    gain.gain.value = 0;
    gain.__cue = cue.id;
    gain.__recording = cue.recording;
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
    try {
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(1, when + Math.max(0.05, cue.fadeIn || DEFAULT_IN));
    } catch (_) {
      gain.gain.value = 1;
    }
    var record = {
      cue: cue,
      recording: cue.recording,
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
    var fade = Math.max(0.02, Number(seconds) || DEFAULT_OUT);
    var now = ctx ? ctx.currentTime : 0;
    if (record.gain) {
      try {
        record.gain.gain.cancelScheduledValues(now);
        record.gain.gain.setValueAtTime(Number(record.gain.gain.value) || 0, now);
        record.gain.gain.linearRampToValueAtTime(0, now + fade);
      } catch (_) {}
    }
    if (record.source) {
      window.setTimeout(function () {
        try { record.source.stop(); } catch (_) {}
      }, fade * 1000 + 80);
    }
  }

  function startCue(cue, offset, my) {
    if (!cue || !cue.recording) return false;
    if (buffers[cue.recording]) {
      if (my === token) ensureSource(cue, offset);
      return true;
    }
    loadRecording(cue.recording).then(function () {
      if (my !== token || muted || stopped || uiPaused || hidden()) return;
      if (!activeCue || activeCue.id !== cue.id) return;
      ensureSource(cue, offset);
      fireChange();
    }).catch(noop);
    return true;
  }

  function enterCue(scene, resumeAt) {
    var cue = cueFor(scene);
    if (!cue) return false;
    var resuming = typeof resumeAt === 'number' && resumeAt > 0;
    if (!resuming && activeCue && activeCue.id === cue.id && activeScene === scene &&
        active && active.source) {
      return true;
    }
    var my = ++token;
    cancelTimer();
    if (activeCue && activeCue.recording) lastLetter = activeCue.recording;
    activeCue = cue;
    activeScene = scene;
    pendingScene = 0;
    abortLoads(cue.recording);
    if (!cue.recording) {
      thresholdMode = scene === 30;
      positionAtPause = 0;
      stopActive(cue.fadeOut || THRESHOLD_FADE);
      stopAmbience(cue.silence || cue.fadeOut || 1.4);
      fireChange();
      return true;
    }
    thresholdMode = false;
    stopActive(cue.fadeOut || DEFAULT_OUT);
    updateAmbience(scene, cue);
    var offset = resuming ? resumeAt : (cue.entry === null ? 0 : cue.entry);
    if (!resuming && cue.gap > 0) {
      if (!buffers[cue.recording]) loadRecording(cue.recording).catch(noop);
      startTimer = window.setTimeout(function () {
        startTimer = 0;
        if (my !== token || muted || stopped || uiPaused || hidden()) return;
        startCue(cue, offset, my);
      }, cue.gap * 1000);
      fireChange();
      return true;
    }
    startCue(cue, offset, my);
    fireChange();
    return true;
  }

  function play(scene) {
    var number = Math.round(Number(scene) || 0);
    if (number < 1 || number >= CUE_SHEET.length) return false;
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
    return enterCue(number);
  }

  function warm(scene) {
    var cue = cueFor(scene);
    if (!cue || !cue.recording) return false;
    if (muted || !unlocked || !ensureContext() || ctx.state !== 'running') return false;
    warmLetter = cue.recording;
    if (buffers[cue.recording] || loads[cue.recording] || !sourceFor(cue.recording)) return false;
    loadRecording(cue.recording).catch(noop);
    return true;
  }

  function position() {
    if (!active || !active.source || !ctx) return positionAtPause;
    var duration = Number(buffers[active.recording] ? buffers[active.recording].duration : 0) || 0;
    if (!(duration > 0)) return positionAtPause;
    var elapsed = Math.max(0, ctx.currentTime - active.startedAt);
    var value = (elapsed + active.offset) % duration;
    if (value < 0) value += duration;
    return value;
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
    el.loop = true;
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
    var node = ensureAmbience(key);
    if (!node) return;
    var el = node.el;
    clearAmbiencePause(node);
    try {
      if (el.paused) {
        var attempt = el.play();
        if (attempt && typeof attempt.catch === 'function') attempt.catch(noop);
      }
    } catch (_) {}
    rampParam(node.gain.gain, AMBIENCE_LEVEL[key], 1.5);
    ambienceKey = key;
    clearAmbienceTimer(key);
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

  function updateAmbience(scene, cue) {
    var wanted = SCENE_AMBIENCE[scene] || '';
    if (wanted === ambienceKey) return;
    if (!wanted) {
      stopAmbience(cue && cue.silence ? cue.silence : 1.4);
      return;
    }
    stopAmbience(1.2);
    startAmbience(wanted);
  }

  function pauseAudio() {
    if (uiPaused) return;
    uiPaused = true;
    if (activeScene) pendingScene = activeScene;
    positionAtPause = position();
    ++token;
    cancelTimer();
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
    var scene = pendingScene || activeScene;
    pendingScene = 0;
    if (!scene) return;
    if (activeCue && activeCue.scene === scene && positionAtPause > 0) {
      enterCue(scene, positionAtPause);
      return;
    }
    enterCue(scene);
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
    cancelTimer();
    stopActive(0.35);
    stopAmbience(0.35);
    activeCue = null;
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

  function threshold() {
    if (!ctx) return false;
    thresholdMode = true;
    ++token;
    cancelTimer();
    pendingScene = 0;
    activeCue = cueFor(30);
    activeScene = 30;
    positionAtPause = 0;
    stopActive(THRESHOLD_FADE);
    stopAmbience(THRESHOLD_FADE);
    fireChange();
    return true;
  }

  function stop(seconds) {
    stopped = true;
    pendingScene = 0;
    positionAtPause = 0;
    thresholdMode = false;
    ++token;
    cancelTimer();
    stopActive(typeof seconds === 'number' ? seconds : STOP_FADE);
    stopAmbience(typeof seconds === 'number' ? seconds : STOP_FADE);
    activeCue = null;
    activeScene = 0;
    lastLetter = '';
    retainLetter = '';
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
      enterCue(scene);
      return true;
    }
    if (activeScene && (!active || !active.source)) {
      enterCue(activeScene, positionAtPause);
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
      positionAtPause = position();
      ++token;
      cancelTimer();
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
    if (positionAtPause > 0) enterCue(activeScene, positionAtPause);
    else enterCue(activeScene);
  }

  function snapshot() {
    var parts = [];
    for (var key in buffers) {
      if (has(buffers, key)) parts.push(key);
    }
    return {
      recording: activeCue ? activeCue.recording : '',
      cue: activeCue ? activeCue.id : '',
      variant: activeCue ? activeCue.variant : '',
      scene: activeScene,
      pending: pendingScene,
      playing: Boolean(active && active.source),
      offset: Math.round(position() * 1000) / 1000,
      entryPending: Boolean(activeCue && activeCue.entryPending),
      format: preferredFormat,
      buffers: parts.sort(),
      threshold: thresholdMode,
      muted: muted,
      paused: uiPaused,
      stopped: stopped,
      depth: depth
    };
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', onVisibility);
  }
})();
