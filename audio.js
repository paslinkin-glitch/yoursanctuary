/* Yoursanctuary — streaming score and scene ambience (v131). */
(function () {
  'use strict';

  var MUSIC_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-v2/music/';
  var AMB_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-v2/amb/';
  var FORMAT = 'm4a';

  /* The master gain is the whole bed. The music bus sits at unity under it and
     the ambience bus is held 10 dB lower, inside the 8–12 dB window the mix was
     designed around: 0.30 × 10^(-10/20) ≈ 0.0949. A block with two beds trims
     each one by 1/sqrt(count) so the combined bed keeps that same 10 dB offset. */
  var MUSIC_GAIN = 0.30;
  var AMB_OFFSET_DB = 10;
  var AMB_BUS = Math.pow(10, -AMB_OFFSET_DB / 20);

  var HOLD_LEVEL = 0.45;
  var MASTER_RAMP = 0.6;
  var HOLD_RAMP = 0.3;
  var PAUSE_FADE = 0.3;
  var RESUME_FADE = 0.9;
  /* One second is the designed scene-block handover: a new theme enters while
     the old one leaves, and the two ramps span the same second. */
  var CROSSFADE = 1.0;
  var MUSIC_IN = CROSSFADE;
  var MUSIC_OUT = CROSSFADE;
  var AMB_IN = CROSSFADE;
  var AMB_OUT = CROSSFADE;
  var STOP_FADE = 4.2;
  var OPEN_TONE = 12000;
  var AMB_TONE = 7000;
  var MUSIC_RUMBLE = 45;
  var AMB_RUMBLE = 90;

  /* Two beds may sound together ("wind+rain"). Uncorrelated recordings add as
     power, so every bed is trimmed by 1/sqrt(count); the combined ambience
     stays exactly AMB_OFFSET_DB under the music instead of climbing 3 dB. */
  var MAX_AMB_VOICES = 2;

  /* Master safety: a fast compressor catches transients, then a soft ceiling
     curve caps the signal at -1 dBFS before it reaches the destination. */
  var CEILING_DB = -1;
  var CEILING = Math.pow(10, CEILING_DB / 20);
  var LIMIT_KNEE = 0.70;
  var LIMIT_STEPS = 8192;

  /* Seven continuous themes. Every master is a seamless AAC loop rendered from
     the owner's own takes; a theme is never restarted while it is playing. */
  var MUSIC = {
    journey_master: { file: 'journey_master', level: 1 },
    stars_master: { file: 'stars_master', level: 1 },
    journey: { file: 'journey', level: 1 },
    tension: { file: 'tension', level: 1 },
    abyss: { file: 'abyss', level: 0.94 },
    hope: { file: 'hope', level: 1 },
    stars_dark: { file: 'stars_dark', level: 1 },
    stars_rise: { file: 'stars_rise', level: 1 },
    stars_light: { file: 'stars_light', level: 1 }
  };

  /* Seven field recordings for the second, quieter layer. The owner's water
     take is split in two: a river bed for inland water and an ocean bed for the
     coast, storms and waves, so the picture and the sound agree. */
  var AMB = {
    wind: { file: 'wind', level: 1 },
    rain: { file: 'rain', level: 0.95 },
    river: { file: 'river', level: 1 },
    ocean: { file: 'ocean', level: 0.95 },
    fire: { file: 'fire', level: 0.85 },
    night: { file: 'night', level: 0.95 },
    space: { file: 'space', level: 1 }
  };

  function repeat(key, count) {
    var out = [];
    while (count > 0) {
      out.push(key);
      count -= 1;
    }
    return out;
  }

  /* Journey, 20 frames, seven designer blocks. Two neighbouring blocks may
     share a theme; the engine then keeps the running element, so a block
     boundary only crossfades when the theme really changes. */
  var JOURNEY_MUSIC = [0].concat(
    repeat('journey', 2),    /* 1-2   entrance */
    repeat('journey', 3),    /* 3-5   the path */
    repeat('tension', 3),    /* 6-8   the obstacle */
    repeat('tension', 3),    /* 9-11  the meeting */
    repeat('abyss', 3),      /* 12-14 the loss */
    repeat('abyss', 3),      /* 15-17 the path again */
    repeat('hope', 3)        /* 18-20 the absorption */
  );

  /* To the stars, 20 frames, the same seven-block dramaturgy. The abyss block
     takes the abyss master, the darker of the two the designer allows. */
  var STARS_MUSIC = [0].concat(
    repeat('stars_dark', 2),  /* 1-2   awakening */
    repeat('stars_dark', 3),  /* 3-5   the descent */
    repeat('abyss', 3),       /* 6-8   the abyss */
    repeat('stars_rise', 3),  /* 9-11  purification */
    repeat('stars_rise', 3),  /* 12-14 the ascent */
    repeat('stars_light', 3), /* 15-17 the light */
    repeat('hope', 3)         /* 18-20 rebirth */
  );

  /* Fate, 60 frames: two circles of the same dramaturgy, the second one already
     carrying the warmth of the first. */
  var FATE_MUSIC = [0].concat(
    repeat('journey', 6),
    repeat('tension', 11),
    repeat('abyss', 13),
    repeat('hope', 16),
    repeat('journey', 8),
    repeat('hope', 6)
  );

  /* A bare key is one bed; "a+b" layers the two beds the block asks for. */
  var JOURNEY_AMB = [0,
    /* 1-2   entrance      */ 'fire', 'wind',
    /* 3-5   the path      */ 'wind', 'wind', 'wind',
    /* 6-8   the obstacle  */ 'wind+rain', 'wind+rain', 'wind+rain',
    /* 9-11  the meeting   */ 'river', 'river', 'river',
    /* 12-14 the loss      */ 'night+rain', 'night+rain', 'night+rain',
    /* 15-17 the path again*/ 'rain+wind', 'rain+wind', 'rain+wind',
    /* 18-20 absorption    */ 'ocean+wind', 'ocean+wind', 'ocean+wind'
  ];

  var STARS_AMB = [0,
    /* 1-2   awakening     */ 'night+space', 'night+space',
    /* 3-5   the descent   */ 'river', 'river', 'river',
    /* 6-8   the abyss     */ 'fire+wind', 'fire+wind', 'fire+wind',
    /* 9-11  purification  */ 'river', 'river', 'river',
    /* 12-14 the ascent    */ 'wind+space', 'wind+space', 'wind+space',
    /* 15-17 the light     */ 'space', 'space', 'space',
    /* 18-20 rebirth       */ 'space+wind', 'space+wind', 'space+wind'
  ];

  /* One Pexels circle, thirty frames, matched to the picture: fog and moss to the
     night wood, rain to rain, rivers and lakes to the river bed, the coast and the
     great falls to the ocean bed, trails to the wind. */
  var FATE_AMB_CYCLE = [
    'night', 'night', 'rain', 'night', 'river', 'ocean', 'night', 'river', 'ocean', 'river',
    'night', 'night', 'wind', 'river', 'night', 'wind', 'wind', 'river', 'ocean', 'wind',
    'ocean', 'ocean', 'ocean', 'ocean', 'river', 'ocean', 'ocean', 'wind', 'night', 'ocean'
  ];

  var SCENE_MUSIC = {
    journey: JOURNEY_MUSIC,
    stars: STARS_MUSIC,
    fate: FATE_MUSIC
  };

  var SCENE_AMB = {
    journey: JOURNEY_AMB,
    stars: STARS_AMB,
    fate: [0].concat(FATE_AMB_CYCLE, FATE_AMB_CYCLE)
  };

  var ctx = null;
  var master = null;
  var musicBus = null;
  var ambBus = null;
  var musicVoices = {};
  var ambVoices = {};
  var musicKey = '';
  var ambKeys = [];
  var activeRoute = 'journey';
  var activeScene = 0;
  var pendingScene = 0;
  var unlocked = false;
  var muted = false;
  var uiPaused = false;
  var hiddenPause = false;
  var stopped = true;
  var hold = false;
  var depth = 1;
  var masterTimer = 0;
  var musicRequest = 0;
  var ambienceTimer = 0;
  var lastMusicScene = 0;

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
    stop: stop,
    isUnlocked: function () { return unlocked; },
    current: function () { return musicKey; },
    ambience: function () { return ambKeys.join('+'); },
    scene: function () { return activeScene; },
    format: function () { return FORMAT; },
    position: position,
    gain: function () { return MUSIC_GAIN; },
    ambienceGain: function () { return MUSIC_GAIN * AMB_BUS; },
    limiter: function () { return CEILING_DB; },
    gainOffset: function () { return AMB_OFFSET_DB; },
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

  function musicFor(scene) {
    var table = SCENE_MUSIC[activeRoute] || JOURNEY_MUSIC;
    var number = Math.round(Number(scene) || 0);
    if (number < 1 || number >= table.length) return '';
    return activeRoute === 'fate' ? table[number] || '' : activeRoute + '_master';
  }

  function ambFor(scene) {
    var table = SCENE_AMB[activeRoute] || JOURNEY_AMB;
    var number = Math.round(Number(scene) || 0);
    if (number < 1 || number >= table.length) return '';
    return table[number] || '';
  }

  /* "wind+rain" becomes ["wind", "rain"]; duplicate or unknown keys are
     dropped, and no block can ever open more than MAX_AMB_VOICES beds. */
  function ambList(spec) {
    var parts = Array.isArray(spec) ? spec : String(spec || '').split('+');
    var keys = [];
    for (var i = 0; i < parts.length; i += 1) {
      var key = String(parts[i] || '').trim();
      if (key && AMB[key] && keys.indexOf(key) === -1) keys.push(key);
    }
    return keys.slice(0, MAX_AMB_VOICES);
  }

  function sameAmb(list) {
    if (list.length !== ambKeys.length) return false;
    for (var i = 0; i < list.length; i += 1) {
      if (ambKeys.indexOf(list[i]) === -1) return false;
    }
    return true;
  }

  /* Power-normalise the active beds: one bed at unity, two at -3 dB each. */
  function ambTrim(count) {
    return Math.pow(Math.max(1, count), -0.5);
  }

  /* The soft ceiling is exactly unity below LIMIT_KNEE and bends smoothly to
     CEILING above it; the curve's largest absolute value is CEILING itself. */
  function limitCurve(steps) {
    var curve = new Float32Array(steps);
    var span = CEILING - LIMIT_KNEE;
    var norm = Math.tanh((1 - LIMIT_KNEE) / span);
    for (var i = 0; i < steps; i += 1) {
      var x = (i * 2) / (steps - 1) - 1;
      var ax = Math.abs(x);
      var y = ax;
      if (ax > LIMIT_KNEE) y = LIMIT_KNEE + span * Math.tanh((ax - LIMIT_KNEE) / span) / norm;
      curve[i] = x < 0 ? -y : y;
    }
    return curve;
  }

  function fireChange() {
    if (typeof api.onChange !== 'function') return;
    try { api.onChange(musicKey, ambKeys.join('+')); } catch (_) {}
  }

  function easeGain(t) { return t * t * (3 - 2 * t); }

  /* Piecewise smoothstep keeps every envelope click-free and lets two
     complementary voices cross without a hard edge. */
  function smoothGain(param, from, to, start, seconds) {
    for (var i = 1; i <= 16; i += 1) {
      var t = i / 16;
      param.linearRampToValueAtTime(from + (to - from) * easeGain(t), start + seconds * t);
    }
  }

  function rampParam(param, value, seconds) {
    if (!param || !ctx) return;
    var now = ctx.currentTime;
    var current = Number(param.value) || 0;
    var span = Math.max(0.02, Number(seconds) || 0.02);
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(now);
      } else {
        param.cancelScheduledValues(now);
        param.setValueAtTime(current, now);
      }
      smoothGain(param, current, value, now, span);
    } catch (_) {
      try { param.value = value; } catch (__) {}
    }
  }

  function masterTarget() {
    return MUSIC_GAIN * clamp(depth, 0.2, 1) * (hold ? HOLD_LEVEL : 1);
  }

  function rampMaster(seconds) {
    if (!master || stopped) return;
    rampParam(master.gain, (muted || uiPaused || hiddenPause || hidden()) ? 0 : masterTarget(), seconds || MASTER_RAMP);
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
      } catch (__) {
        return null;
      }
    }
    master = ctx.createGain();
    master.gain.value = 0;
    master.__master = true;
    musicBus = ctx.createGain();
    musicBus.gain.value = 1;
    musicBus.__bus = 'music';
    ambBus = ctx.createGain();
    ambBus.gain.value = AMB_BUS;
    ambBus.__bus = 'amb';
    var musicRumble = ctx.createBiquadFilter();
    musicRumble.type = 'highpass';
    musicRumble.frequency.value = MUSIC_RUMBLE;
    musicRumble.Q.value = 0.5;
    var musicAir = ctx.createBiquadFilter();
    musicAir.type = 'lowpass';
    musicAir.frequency.value = OPEN_TONE;
    musicAir.Q.value = 0.45;
    var ambRumble = ctx.createBiquadFilter();
    ambRumble.type = 'highpass';
    ambRumble.frequency.value = AMB_RUMBLE;
    ambRumble.Q.value = 0.5;
    var ambAir = ctx.createBiquadFilter();
    ambAir.type = 'lowpass';
    ambAir.frequency.value = AMB_TONE;
    ambAir.Q.value = 0.45;
    musicBus.connect(musicRumble);
    musicRumble.connect(musicAir);
    musicAir.connect(master);
    ambBus.connect(ambRumble);
    ambRumble.connect(ambAir);
    ambAir.connect(master);
    var limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    var ceiling = ctx.createWaveShaper();
    ceiling.curve = limitCurve(LIMIT_STEPS);
    ceiling.oversample = '4x';
    master.connect(limiter);
    limiter.connect(ceiling);
    ceiling.connect(ctx.destination);
    return ctx;
  }

  function createElement() {
    try {
      if (typeof window.Audio === 'function') return new window.Audio();
    } catch (_) {}
    try {
      return document.createElement('audio');
    } catch (_) {
      return null;
    }
  }

  function busGainFor(layer) {
    return layer === 'music' ? 1 : AMB_BUS * ambTrim(ambKeys.length);
  }

  function voiceTarget(record) {
    if (!record) return 0;
    var spec = (record.layer === 'music' ? MUSIC : AMB)[record.key];
    return spec ? spec.level : 0;
  }

  function bridge(record) {
    /* Without a media-element source the element still has to be heard: the
       element volume then carries the level instead of the gain node. */
    if (!record || !record.direct) return;
    try {
      record.el.volume = clamp(voiceTarget(record) * busGainFor(record.layer) * masterTarget(), 0, 1);
    } catch (_) {}
  }

  function voiceFor(layer, key) {
    if (!ctx || !key) return null;
    var store = layer === 'music' ? musicVoices : ambVoices;
    if (store[key]) return store[key];
    var spec = (layer === 'music' ? MUSIC : AMB)[key];
    if (!spec) return null;
    var el = createElement();
    if (!el) return null;
    var root = layer === 'music' ? MUSIC_ROOT : AMB_ROOT;
    var record = {
      layer: layer,
      key: key,
      el: el,
      node: null,
      gain: null,
      direct: false,
      live: false,
      failed: false,
      retries: 0,
      timer: 0,
      url: root + spec.file + '.' + FORMAT
    };
    el.crossOrigin = 'anonymous';
    el.preload = 'metadata';
    el.loop = true;
    el.volume = 1;
    try {
      record.node = ctx.createMediaElementSource(el);
      record.gain = ctx.createGain();
      record.gain.gain.value = 0;
      record.gain.__voice = key;
      record.gain.__layer = layer;
      record.node.connect(record.gain);
      record.gain.connect(layer === 'music' ? musicBus : ambBus);
    } catch (_) {
      record.failed = true;
      try { el.muted = true; } catch (__) {}
    }
    el.addEventListener('error', function () { retryVoice(record); });
    store[key] = record;
    try { el.src = record.url; } catch (_) { record.failed = true; }
    return record;
  }

  function retryVoice(record) {
    if (!record || record.failed) return;
    if (record.retries >= 2) {
      record.failed = true;
      record.live = false;
      return;
    }
    record.retries += 1;
    try {
      var offset = record.el.currentTime || 0;
      record.el.addEventListener('loadedmetadata', function restore() {
        record.el.removeEventListener('loadedmetadata', restore);
        if (record.live && offset < record.el.duration) record.el.currentTime = offset;
      });
      record.el.src = record.url;
      if (typeof record.el.load === 'function') record.el.load();
      if (record.live) {
        var attempt = record.el.play();
        if (attempt && typeof attempt.catch === 'function') attempt.catch(noop);
      }
    } catch (_) {
      record.failed = true;
    }
  }

  function scheduleVoicePause(record, seconds) {
    if (!record) return;
    window.clearTimeout(record.timer);
    record.timer = window.setTimeout(function () {
      record.timer = 0;
      if (record.live) return;
      try { record.el.pause(); } catch (_) {}
    }, Math.max(0, Number(seconds) || 0) * 1000 + 90);
  }

  function startVoice(record, fade) {
    if (!record || record.failed) return false;
    window.clearTimeout(record.timer);
    record.timer = 0;
    record.live = true;
    try {
      record.el.preload = 'auto';
      var attempt = record.el.play();
      if (attempt && typeof attempt.catch === 'function') attempt.catch(noop);
    } catch (_) {
      return false;
    }
    var target = voiceTarget(record);
    if (record.gain) rampParam(record.gain.gain, target, fade || MUSIC_IN);
    bridge(record);
    return true;
  }

  function fadeVoice(record, seconds) {
    if (!record) return;
    var fade = Math.max(0.02, Number(seconds) || MUSIC_OUT);
    record.live = false;
    if (record.gain) rampParam(record.gain.gain, 0, fade);
    else if (record.direct) {
      try { record.el.volume = 0; } catch (_) {}
    }
    scheduleVoicePause(record, fade);
  }

  function setMusic(key) {
    if (!ctx || !MUSIC[key]) return false;
    var token = ++musicRequest;
    var previous = musicVoices[musicKey];
    var record = voiceFor('music', key);
    if (!record || record.failed) return false;
    var scene = activeScene;
    var story = /_master$/.test(key);
    var valid = function () {
      return token === musicRequest && !stopped && !muted && !uiPaused && !hidden() && !hiddenPause;
    };
    function sync() {
      if (!story || !valid()) return;
      var target = (scene - 1) * 7;
      var delta = target - record.el.currentTime;
      var jump = Math.abs(scene - lastMusicScene) > 1;
      if (record !== previous || (jump && Math.abs(delta) > 14)) {
        if (isFinite(record.el.duration) && record.el.duration > target) {
          try { record.el.currentTime = target; } catch (_) {}
        }
      }
      record.el.playbackRate = Math.abs(delta) < 2 ? 1 : delta > 0 ? 1.02 : 0.98;
      lastMusicScene = scene;
    }
    if (record === previous && record.live && !record.el.paused) {
      sync();
      return true;
    }
    window.clearTimeout(record.timer);
    record.el.preload = 'auto';
    var timer;
    var settled = false;
    function cleanup() {
      window.clearTimeout(timer);
      record.el.removeEventListener('canplay', ready);
      record.el.removeEventListener('error', fail);
    }
    function fail() {
      if (settled) return;
      settled = true;
      cleanup();
      if (valid() && record !== previous && musicKey !== key) fadeVoice(record, 0.05);
    }
    function ready() {
      if (settled) return;
      settled = true;
      cleanup();
      if (!valid()) return;
      sync();
      var attempt;
      try { attempt = record.el.play(); } catch (_) { return; }
      Promise.resolve(attempt).then(function () {
        if (!valid()) {
          if (musicKey !== key && musicFor(activeScene) !== key) fadeVoice(record, 0.05);
          return;
        }
        record.live = true;
        musicKey = key;
        rampParam(record.gain.gain, voiceTarget(record), MUSIC_IN);
        if (previous && previous !== record) fadeVoice(previous, MUSIC_OUT);
        fireChange();
      }, noop);
    }
    record.el.addEventListener('canplay', ready);
    record.el.addEventListener('error', fail);
    timer = window.setTimeout(fail, 15000);
    if (record.el.readyState >= 3) ready();
    return true;
  }

  function setAmbience(spec) {
    if (!ctx) return false;
    var next = ambList(spec);
    if (!next.length) return false;
    if (sameAmb(next)) {
      ambKeys = next;
      for (var n = 0; n < next.length; n += 1) {
        var held = ambVoices[next[n]];
        if (held && !held.failed && (!held.live || held.el.paused)) startVoice(held, RESUME_FADE);
      }
      return true;
    }
    var previous = ambKeys.slice();
    ambKeys = next;
    rampParam(ambBus.gain, AMB_BUS * ambTrim(next.length), AMB_IN);
    for (var i = 0; i < next.length; i += 1) {
      if (previous.indexOf(next[i]) !== -1) continue;
      var record = voiceFor('amb', next[i]);
      if (record) startVoice(record, AMB_IN);
    }
    /* A bed that also belongs to the new block keeps running; only the beds
       that really leave are faded, so "wind" becomes "wind+rain" seamlessly. */
    for (var p = 0; p < previous.length; p += 1) {
      if (next.indexOf(previous[p]) === -1) fadeVoice(ambVoices[previous[p]], AMB_OUT);
    }
    fireChange();
    return true;
  }

  function stopMusic(seconds) {
    var record = musicVoices[musicKey];
    if (record) fadeVoice(record, seconds || MUSIC_OUT);
    musicKey = '';
  }

  function stopAmbience(seconds) {
    var fade = seconds || AMB_OUT;
    for (var i = 0; i < ambKeys.length; i += 1) {
      var record = ambVoices[ambKeys[i]];
      if (record) fadeVoice(record, fade);
    }
    ambKeys = [];
    if (ambBus && ctx) rampParam(ambBus.gain, AMB_BUS, fade);
  }

  function eachVoice(fn) {
    var stores = [musicVoices, ambVoices];
    for (var s = 0; s < stores.length; s += 1) {
      for (var key in stores[s]) {
        if (has(stores[s], key)) fn(stores[s][key]);
      }
    }
  }

  function pauseLiveVoices(seconds) {
    eachVoice(function (record) {
      if (!record.live) {
        scheduleVoicePause(record, seconds);
        return;
      }
      record.live = false;
      if (record.gain) rampParam(record.gain.gain, 0, Math.max(0.02, seconds));
      scheduleVoicePause(record, seconds);
    });
  }

  function resumeLiveVoices() {
    eachVoice(function (record) {
      if (record.live || record.failed) return;
      if (record.key !== musicKey && ambKeys.indexOf(record.key) === -1) return;
      if (record.gain && (Number(record.gain.gain.value) || 0) > 0.001) return;
      startVoice(record, RESUME_FADE);
    });
  }

  function hardStop() {
    musicRequest += 1;
    lastMusicScene = 0;
    window.clearTimeout(ambienceTimer);
    window.clearTimeout(masterTimer);
    stopped = true;
    pendingScene = 0;
    activeScene = 0;
    musicKey = '';
    ambKeys = [];
    if (master && ctx) rampParam(master.gain, 0, 0.08);
    if (ambBus && ctx) {
      try {
        ambBus.gain.cancelScheduledValues(ctx.currentTime);
        ambBus.gain.value = AMB_BUS;
      } catch (_) {}
    }
    eachVoice(function (record) {
      record.live = false;
      window.clearTimeout(record.timer);
      record.timer = 0;
      if (record.gain) {
        try { record.gain.gain.cancelScheduledValues(ctx ? ctx.currentTime : 0); } catch (_) {}
        try { record.gain.gain.value = 0; } catch (_) {}
      }
      try { record.el.pause(); } catch (_) {}
    });
  }

  function play(scene) {
    var number = Math.round(Number(scene) || 0);
    if (number < 1) return false;
    var key = musicFor(number);
    if (!key) return false;
    if (muted) {
      pendingScene = number;
      return false;
    }
    if (!ensureContext()) return false;
    if (!unlocked) unlock();
    stopped = false;
    window.clearTimeout(masterTimer);
    if (uiPaused || hidden()) {
      pendingScene = number;
      return true;
    }
    if (ctx.state !== 'running') {
      pendingScene = number;
      resumeContext();
      return true;
    }
    pendingScene = 0;
    activeScene = number;
    rampMaster(MASTER_RAMP);
    setMusic(key);
    window.clearTimeout(ambienceTimer);
    ambienceTimer = window.setTimeout(function () {
      if (stopped || muted || uiPaused || hidden() || activeScene !== number) return;
      var amb = ambFor(number);
      if (amb) setAmbience(amb);
      else stopAmbience(AMB_OUT);
    }, 800);
    return true;
  }

  function warm(scene) {
    if (muted || !unlocked || !ctx) return false;
    if (uiPaused || hidden() || stopped) return false;
    var number = Math.round(Number(scene) || 0);
    var key = musicFor(number);
    if (key && key !== musicKey) voiceFor('music', key);
    /* Do not preload ambience while video is buffering. */
    return true;
  }

  function position() {
    var record = musicVoices[musicKey];
    if (!record) return 0;
    var value = Number(record.el.currentTime) || 0;
    return isFinite(value) ? value : 0;
  }

  function pauseAudio() {
    if (uiPaused) return;
    uiPaused = true;
    if (activeScene && !stopped) pendingScene = activeScene;
    rampParam(master && master.gain, 0, PAUSE_FADE);
    pauseLiveVoices(PAUSE_FADE);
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
    rampMaster(RESUME_FADE);
    resumeLiveVoices();
  }

  function setPaused(value) {
    if (value) pauseAudio();
    else resumeAudio();
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (!muted) { if (ctx) resumeContext(); else unlock(); return; }
    musicRequest += 1;
    if (activeScene) pendingScene = activeScene;
    rampParam(master && master.gain, 0, 0.35);
    pauseLiveVoices(0.35);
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
    var fade = Math.max(0.1, Number(seconds) || STOP_FADE);
    stopped = true;
    musicRequest += 1;
    window.clearTimeout(ambienceTimer);
    lastMusicScene = 0;
    pendingScene = 0;
    activeScene = 0;
    if (master && ctx) rampParam(master.gain, 0, fade);
    eachVoice(function (record) {
      if (record.gain && ctx) {
        var p = record.gain.gain;
        if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(ctx.currentTime);
        else { var v = p.value; p.cancelScheduledValues(ctx.currentTime); p.setValueAtTime(v, ctx.currentTime); }
      }
      record.live = false;
      scheduleVoicePause(record, fade);
    });
    musicKey = '';
    ambKeys = [];
    window.clearTimeout(masterTimer);
    masterTimer = window.setTimeout(function () {
      masterTimer = 0;
      if (!stopped || !master) return;
      try { master.gain.value = 0; } catch (_) {}
      eachVoice(function (record) {
        record.el.pause();
        try { record.el.currentTime = 0; record.el.playbackRate = 1; } catch (_) {}
        if (record.gain) record.gain.gain.value = 0;
      });
    }, fade * 1000 + 120);
    fireChange();
  }

  function setRoute(route, options) {
    var next = route === 'stars' || route === 'fate' ? route : 'journey';
    var keepFade = Boolean(options && options.keepFade);
    if (next !== activeRoute) {
      musicRequest += 1;
      lastMusicScene = 0;
      window.clearTimeout(ambienceTimer);
      if (!keepFade) hardStop();
    }
    activeRoute = next;
    pendingScene = 0;
    activeScene = 0;
    fireChange();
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
    if (activeScene) play(activeScene);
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
      if (hiddenPause || uiPaused || stopped || muted) return;
      hiddenPause = true;
      rampParam(master && master.gain, 0, PAUSE_FADE);
      pauseLiveVoices(PAUSE_FADE);
      return;
    }
    if (!hiddenPause) return;
    hiddenPause = false;
    if (uiPaused || stopped || muted) return;
    if (ctx.state !== 'running') {
      resumeContext();
      return;
    }
    rampMaster(RESUME_FADE);
    resumeLiveVoices();
  }

  function snapshot() {
    var voices = [];
    eachVoice(function (record) {
      voices.push(record.key + (record.live ? ':live' : ':idle'));
    });
    return {
      route: activeRoute,
      scene: activeScene,
      pending: pendingScene,
      music: musicKey,
      ambience: ambKeys.join('+'),
      playing: Boolean(musicKey) && Boolean(musicVoices[musicKey] && musicVoices[musicKey].live),
      offset: Math.round(position() * 1000) / 1000,
      format: FORMAT,
      level: Math.round(MUSIC_GAIN * 1000) / 1000,
      ambienceLevel: (Math.round(MUSIC_GAIN * AMB_BUS * 10000) / 10000),
      offsetDb: AMB_OFFSET_DB,
      ceilingDb: CEILING_DB,
      depth: depth,
      hold: hold,
      muted: muted,
      paused: uiPaused,
      stopped: stopped,
      voices: voices.sort()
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
