/* Yoursanctuary — sound module (live ambient tracks, hum-free cascade). */
(function () {
  'use strict';

  var BUCKET = 'twcstorage.ru';
  var STORAGE = 'https://s3.' + BUCKET + '/digital-sanctuary/audio-tp15/';
  var CACHE_QUERY = '?v=27';

  var MUSIC_GAIN = 0.26;
  var HIGHPASS_HZ = 180;
  var HIGHPASS_Q = 0.75;
  var BOX_CUT_HZ = 260;
  var BOX_CUT_Q = 1.4;
  var BOX_CUT_GAIN = -6;
  var FADE_OUT_SECONDS = 0.75;
  var FADE_IN_SECONDS = 0.85;
  var SAME_CATEGORY_LIMIT = 3;
  var ANTI_REPEAT = 12;
  var CACHE_LIMIT = 8;
  var HOLD_LEVEL = 0.45;
  var HOLD_RAMP = 0.30;
  var DEPTH_RAMP = 0.6;

  var LIVE_AUDIO_TRACKS = [
    'tp-01', 'tp-02', 'tp-03', 'tp-04',
    'tp-05', 'tp-06', 'tp-07', 'tp-08',
    'tp-09', 'tp-10', 'tp-11', 'tp-12',
    'tp-13', 'tp-14', 'tp-15'
  ];

  var TWILIGHT = ['tp-01', 'tp-02', 'tp-03', 'tp-04'];
  var ABYSS = ['tp-05', 'tp-06', 'tp-07', 'tp-08'];
  var STILLNESS = ['tp-09', 'tp-10', 'tp-11', 'tp-12'];
  var HORIZON = ['tp-13', 'tp-14', 'tp-15'];

  var CATEGORY_POOLS = {
    shadow: TWILIGHT,
    fog: TWILIGHT,
    rain: TWILIGHT,
    trickster_abyss: ABYSS,
    water: ABYSS,
    calm: STILLNESS,
    path: HORIZON,
    road: HORIZON,
    space: HORIZON
  };

  var TRACK_CATEGORY = {};
  (function () {
    var groups = [
      [TWILIGHT, 'fog'],
      [ABYSS, 'water'],
      [STILLNESS, 'calm'],
      [HORIZON, 'space']
    ];
    for (var g = 0; g < groups.length; g += 1) {
      for (var j = 0; j < groups[g][0].length; j += 1) {
        TRACK_CATEGORY[groups[g][0][j]] = groups[g][1];
      }
    }
  })();

  var ctx = null;
  var bus = null;
  var hp1 = null;
  var hp2 = null;
  var boxCut = null;
  var voice = null;
  var liveVoices = [];
  var active = false;
  var activeCategory = '';
  var sameCategoryFrames = 0;
  var hold = false;
  var depth = 1;
  var token = 0;
  var cursor = 0;
  var recent = [];
  var bufferCache = new Map();
  var unlocked = false;
  var uiPaused = false;

  var api = {
    unlock: unlock,
    play: play,
    pause: pause,
    resume: resume,
    setPaused: setPaused,
    setHold: setHold,
    setDepth: setDepth,
    stop: stop,
    isUnlocked: function () { return unlocked; },
    gain: function () { return MUSIC_GAIN; },
    current: function () { return voice ? voice.id : ''; },
    category: function () { return activeCategory; }
  };
  window.SanctuaryAudio = api;

  function ensureContext() {
    if (ctx) return ctx;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      ctx = new Ctx();
    } catch (_) {
      return null;
    }
    bus = ctx.createGain();
    bus.gain.value = MUSIC_GAIN;

    hp1 = ctx.createBiquadFilter();
    hp1.type = 'highpass';
    hp1.frequency.value = HIGHPASS_HZ;
    hp1.Q.value = HIGHPASS_Q;

    hp2 = ctx.createBiquadFilter();
    hp2.type = 'highpass';
    hp2.frequency.value = HIGHPASS_HZ;
    hp2.Q.value = HIGHPASS_Q;

    boxCut = ctx.createBiquadFilter();
    boxCut.type = 'peaking';
    boxCut.frequency.value = BOX_CUT_HZ;
    boxCut.Q.value = BOX_CUT_Q;
    boxCut.gain.value = BOX_CUT_GAIN;

    bus.connect(hp1);
    hp1.connect(hp2);
    hp2.connect(boxCut);
    boxCut.connect(ctx.destination);
    return ctx;
  }

  function unlock() {
    var context = ensureContext();
    if (!context) return false;
    if (context.state === 'suspended' || context.state === 'interrupted') resumeContext();
    if (!unlocked) {
      try {
        var silence = context.createBuffer(1, 1, context.sampleRate);
        var source = context.createBufferSource();
        source.buffer = silence;
        source.connect(context.destination);
        source.start(0);
      } catch (_) {}
      unlocked = true;
    }
    return true;
  }

  function resumeContext() {
    if (!ctx || uiPaused) return;
    if (ctx.state !== 'suspended' && ctx.state !== 'interrupted') return;
    try {
      var attempt = ctx.resume();
      if (attempt && typeof attempt.catch === 'function') attempt.catch(function () {});
    } catch (_) {}
  }

  function pause() {
    if (!ctx) return;
    uiPaused = true;
    try { ctx.suspend(); } catch (_) {}
  }

  function resume() {
    uiPaused = false;
    if (!ctx) {
      unlock();
      return;
    }
    resumeContext();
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
  }

  function setDepth(value) {
    var wanted = Number(value);
    if (!isFinite(wanted) || wanted <= 0) wanted = 1;
    depth = Math.min(1, Math.max(0.2, wanted));
    rampBus(DEPTH_RAMP);
  }

  function resolveId(trackId) {
    var id = String(trackId || '');
    if (!id) return '';
    return LIVE_AUDIO_TRACKS.indexOf(id) !== -1 ? id : '';
  }

  function poolFor(category) {
    if (category && CATEGORY_POOLS[category]) return CATEGORY_POOLS[category];
    return LIVE_AUDIO_TRACKS;
  }

  function chooseFromPool(pool, exclude) {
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
    if (!candidates.length) return pool.length ? pool[0] : '';
    var chosen = candidates[cursor % candidates.length];
    cursor = (cursor + 1) % pool.length;
    return chosen;
  }

  function chooseTrack(category, trackId) {
    var wanted = resolveId(trackId);
    var currentId = voice ? voice.id : '';
    var pool = poolFor(category);
    if (wanted && wanted !== currentId && pool.indexOf(wanted) !== -1) return wanted;
    if (wanted && wanted === currentId && pool.length === 1) return wanted;
    return chooseFromPool(pool, currentId);
  }

  function remember(name) {
    recent.push(name);
    while (recent.length > ANTI_REPEAT) recent.shift();
  }

  function urlFor(name) {
    return STORAGE + name + '.mp3' + CACHE_QUERY;
  }

  function cachePut(url, buffer) {
    if (bufferCache.has(url)) bufferCache.delete(url);
    bufferCache.set(url, buffer);
    while (bufferCache.size > CACHE_LIMIT) {
      var oldest = bufferCache.keys().next().value;
      bufferCache.delete(oldest);
    }
  }

  function loadBuffer(url) {
    if (bufferCache.has(url)) return Promise.resolve(bufferCache.get(url));
    return fetch(url, { mode: 'cors', credentials: 'omit' }).then(function (response) {
      if (!response.ok) throw new Error('audio ' + response.status);
      return response.arrayBuffer();
    }).then(function (bytes) {
      return new Promise(function (resolve, reject) {
        var call = ctx.decodeAudioData(bytes, resolve, reject);
        if (call && typeof call.then === 'function') call.then(resolve, reject);
      });
    }).then(function (buffer) {
      cachePut(url, buffer);
      return buffer;
    });
  }

  function fadeOut(current) {
    if (!ctx || !current) return false;
    try {
      var now = ctx.currentTime;
      current.gain.gain.cancelScheduledValues(now);
      current.gain.gain.setValueAtTime(Math.max(0.0001, current.gain.gain.value), now);
      current.gain.gain.exponentialRampToValueAtTime(0.0001, now + FADE_OUT_SECONDS);
      current.source.stop(now + FADE_OUT_SECONDS + 0.02);
      current.stopping = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  function releaseVoice(entry) {
    if (!entry || entry.released) return;
    entry.released = true;
    if (!entry.stopping) {
      try { entry.source.stop(); } catch (_) {}
    }
    try { entry.source.disconnect(); } catch (_) {}
    try { entry.gain.disconnect(); } catch (_) {}
  }

  function retireVoice(entry) {
    if (!entry || entry.retired) return;
    entry.retired = true;
    var index = liveVoices.indexOf(entry);
    if (index !== -1) liveVoices.splice(index, 1);
    if (voice === entry) voice = null;
    fadeOut(entry);
    try {
      entry.source.onended = function () { releaseVoice(entry); };
    } catch (_) {}
    try {
      window.setTimeout(function () { releaseVoice(entry); }, (FADE_OUT_SECONDS + 0.25) * 1000);
    } catch (_) {}
  }

  function startVoice(id, category, buffer, request) {
    if (!ctx || request !== token) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      ctx.resume().then(function () {
        if (request === token) startVoice(id, category, buffer, request);
      }).catch(function () {});
      return;
    }
    var source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    var gain = ctx.createGain();
    gain.gain.value = 0.0001;
    source.connect(gain);
    gain.connect(bus);
    var now = ctx.currentTime;
    try {
      source.start(now);
    } catch (_) {
      try { source.disconnect(); } catch (_) {}
      try { gain.disconnect(); } catch (_) {}
      return;
    }
    var previousVoices = liveVoices.slice();
    var v;
    for (v = 0; v < previousVoices.length; v += 1) retireVoice(previousVoices[v]);
    if (voice && liveVoices.indexOf(voice) === -1) retireVoice(voice);
    if (bus) {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(0.0001, targetGain()), now);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(1, now + FADE_IN_SECONDS);
    var entry = { id: id, category: category, source: source, gain: gain, retired: false, released: false };
    liveVoices.push(entry);
    voice = entry;
    active = true;
    activeCategory = category;
  }

  function loadVoice(id, category, request) {
    loadBuffer(urlFor(id)).then(function (buffer) {
      if (request !== token) return;
      if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
        ctx.resume().then(function () {
          if (request === token) startVoice(id, category, buffer, request);
        }).catch(function () {});
        return;
      }
      startVoice(id, category, buffer, request);
    }).catch(function () {
      if (request !== token) return;
      var fallback = chooseFromPool(poolFor(category), id);
      if (!fallback || fallback === id) return;
      remember(fallback);
      loadBuffer(urlFor(fallback)).then(function (buffer) {
        if (request !== token) return;
        if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
          ctx.resume().then(function () {
            if (request === token) startVoice(fallback, category, buffer, request);
          }).catch(function () {});
          return;
        }
        startVoice(fallback, category, buffer, request);
      }).catch(function () {});
    });
  }

  function play(category, trackId) {
    uiPaused = false;
    if (!ctx || !unlocked) {
      if (!unlock()) return;
    }

    var wantedCategory = String(category || '');
    if (!wantedCategory) wantedCategory = TRACK_CATEGORY[resolveId(trackId)] || '';

    if (active && voice && wantedCategory && wantedCategory === activeCategory) {
      if (sameCategoryFrames < SAME_CATEGORY_LIMIT) {
        sameCategoryFrames += 1;
        return;
      }
    }

    var id = chooseTrack(wantedCategory, trackId);
    if (!id) return;
    if (voice && voice.id === id) {
      sameCategoryFrames = Math.min(sameCategoryFrames + 1, SAME_CATEGORY_LIMIT);
      return;
    }

    remember(id);
    sameCategoryFrames = 1;
    var request = ++token;
    loadVoice(id, wantedCategory, request);
  }

  function stop() {
    token += 1;
    uiPaused = false;
    var previousVoices = liveVoices.slice();
    var v;
    for (v = 0; v < previousVoices.length; v += 1) retireVoice(previousVoices[v]);
    liveVoices = [];
    if (voice) retireVoice(voice);
    voice = null;
    active = false;
    activeCategory = '';
    sameCategoryFrames = 0;
    hold = false;
    depth = 1;
    if (bus && ctx) {
      var now = ctx.currentTime;
      try {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
        bus.gain.exponentialRampToValueAtTime(MUSIC_GAIN, now + 0.4);
      } catch (_) {}
    }
  }

  document.addEventListener('touchstart', resumeContext, { passive: true });
  document.addEventListener('pointerdown', resumeContext, { passive: true });
  document.addEventListener('keydown', resumeContext);

  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) {
      if (uiPaused) return;
      try { ctx.suspend(); } catch (_) {}
    } else if (!uiPaused && unlocked && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
      resumeContext();
    }
  });
})();
