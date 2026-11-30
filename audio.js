/* Yoursanctuary — sound module (original Timeweb S3 tracks, deeper second circle). */
(function () {
  'use strict';

  var STORAGE = 'https://s3.twcstorage.ru/digital-sanctuary/audio/';
  var CACHE_QUERY = '?v=35';

  var MUSIC_GAIN = 0.26;
  var HIGHPASS_HZ = 175;
  var HIGHPASS_Q = 0.75;
  var BOX_CUT_HZ = 260;
  var BOX_CUT_Q = 1.4;
  var BOX_CUT_GAIN = -6;
  var CYCLE_I_CUT_HZ = 6200;
  var CYCLE_II_CUT_HZ = 4400;
  var DEPTH_SHELF_HZ = 220;
  var DEPTH_SHELF_DB = 2.5;
  var TIMBRE_RAMP_SECONDS = 0.9;
  var DEEP_FROM_FRAME = 15;
  var FADE_OUT_SECONDS = 0.65;
  var FADE_IN_SECONDS = 0.35;
  var LOOP_OVERLAP_SECONDS = 1.1;
  var LOOP_FADE_IN_SECONDS = 1.0;
  var LOOP_FADE_OUT_SECONDS = 1.0;
  var LOOP_MIN_DELAY_SECONDS = 1.5;
  var ANTI_REPEAT = 12;
  var CACHE_LIMIT = 4;
  var HOLD_LEVEL = 0.45;
  var HOLD_RAMP = 0.30;
  var DEPTH_RAMP = 0.6;

  var CITY = ['city-01', 'city-02', 'city-03', 'city-04'];
  var FIRE = ['fire-01', 'fire-02', 'fire-03'];
  var FOG = ['fog-01', 'fog-02', 'fog-03', 'fog-04', 'fog-05'];
  var PEOPLE = ['people-01', 'people-02', 'people-03'];
  var RAIN = ['rain-01', 'rain-02', 'rain-03', 'rain-04'];
  var ROAD = ['road-01', 'road-02', 'road-03', 'road-04'];
  var SPACE = ['space-01', 'space-02', 'space-03'];
  var WATER = ['water-01', 'water-02', 'water-03', 'water-04'];
  var LIVE_AUDIO_TRACKS = CITY.concat(FIRE, FOG, PEOPLE, RAIN, ROAD, SPACE, WATER);

  var TRACK_ALIASES = {
    'fog-06': 'fog-01',
    'fog-07': 'fog-02',
    'fog-08': 'fog-03',
    'fog-09': 'fog-04',
    'rain-05': 'rain-01',
    'rain-06': 'rain-02',
    'road-05': 'road-01',
    'road-06': 'road-02',
    'space-04': 'space-01',
    'space-05': 'space-02',
    'water-05': 'water-01',
    'water-06': 'water-02',
    'water-07': 'water-03',
    'water-08': 'water-04'
  };

  var CATEGORY_POOLS = {
    city: CITY,
    fire: FIRE,
    fog: FOG,
    people: PEOPLE,
    rain: RAIN,
    road: ROAD,
    space: SPACE,
    water: WATER,
    shadow: FOG,
    trickster_abyss: WATER,
    calm: FOG.concat(WATER, SPACE, CITY, FIRE, PEOPLE),
    path: ROAD.concat(SPACE, CITY, FIRE, PEOPLE)
  };

  var TRACK_CATEGORY = {};
  (function () {
    var groups = [
      [CITY, 'city'],
      [FIRE, 'fire'],
      [FOG, 'fog'],
      [PEOPLE, 'people'],
      [RAIN, 'rain'],
      [ROAD, 'road'],
      [SPACE, 'space'],
      [WATER, 'water']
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

    hp1 = ctx.createBiquadFilter();
    hp1.type = 'highpass';
    hp1.frequency.value = HIGHPASS_HZ;
    hp1.Q.value = HIGHPASS_Q;

    hp2 = ctx.createBiquadFilter();
    hp2.type = 'highpass';
    hp2.frequency.value = HIGHPASS_HZ;
    hp2.Q.value = HIGHPASS_Q;

    cycleFilter = ctx.createBiquadFilter();
    cycleFilter.type = 'lowpass';
    cycleFilter.frequency.value = CYCLE_I_CUT_HZ;
    cycleFilter.Q.value = 0.5;

    depthShelf = ctx.createBiquadFilter();
    depthShelf.type = 'lowshelf';
    depthShelf.frequency.value = DEPTH_SHELF_HZ;
    depthShelf.gain.value = 0;

    boxCut = ctx.createBiquadFilter();
    boxCut.type = 'peaking';
    boxCut.frequency.value = BOX_CUT_HZ;
    boxCut.Q.value = BOX_CUT_Q;
    boxCut.gain.value = BOX_CUT_GAIN;

    bus.connect(hp1);
    hp1.connect(hp2);
    hp2.connect(cycleFilter);
    cycleFilter.connect(depthShelf);
    depthShelf.connect(boxCut);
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
    clearLoopTimers();
    try { ctx.suspend(); } catch (_) {}
  }

  function resume() {
    uiPaused = false;
    if (!ctx) {
      unlock();
      return;
    }
    resumeContext();
    armLoopTimer(voice);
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

  function applyTimbre(deep) {
    deepTimbre = Boolean(deep);
    if (!ctx || !cycleFilter || !depthShelf) return;
    var now = ctx.currentTime;
    var cut = deepTimbre ? CYCLE_II_CUT_HZ : CYCLE_I_CUT_HZ;
    var shelf = deepTimbre ? DEPTH_SHELF_DB : 0;
    try {
      cycleFilter.frequency.cancelScheduledValues(now);
      cycleFilter.frequency.setValueAtTime(Math.max(40, cycleFilter.frequency.value), now);
      cycleFilter.frequency.exponentialRampToValueAtTime(cut, now + TIMBRE_RAMP_SECONDS);
      depthShelf.gain.cancelScheduledValues(now);
      depthShelf.gain.setValueAtTime(depthShelf.gain.value, now);
      depthShelf.gain.linearRampToValueAtTime(shelf, now + TIMBRE_RAMP_SECONDS);
    } catch (_) {}
  }

  function resolveId(trackId) {
    var id = String(trackId || '');
    if (!id) return '';
    if (TRACK_ALIASES[id]) id = TRACK_ALIASES[id];
    return LIVE_AUDIO_TRACKS.indexOf(id) !== -1 ? id : '';
  }

  function poolFor(category) {
    var key = String(category || '');
    if (CATEGORY_POOLS[key]) return CATEGORY_POOLS[key];
    return LIVE_AUDIO_TRACKS;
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
      entry.loopTimer = window.setTimeout(function () {
        entry.loopTimer = null;
        loopTick(entry);
      }, 150);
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

  function startVoice(id, category, buffer, request) {
    if (!ctx || request !== token) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      ctx.resume().then(function () {
        if (request === token) startVoice(id, category, buffer, request);
      }).catch(function () {});
      return;
    }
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
    liveVoices.push(entry);
    voice = entry;
    activeCategory = category;
    entry.nextAt = first.startAt + Math.max(LOOP_MIN_DELAY_SECONDS, duration - LOOP_OVERLAP_SECONDS);
    armLoopTimer(entry);
    fireChange();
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
      if (!fallback || fallback === id) {
        armLoopTimer(voice);
        return;
      }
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
      }).catch(function () {
        if (request === token) armLoopTimer(voice);
      });
    });
  }

  function warm(category, trackId, frameIndex) {
    if (!ctx || !unlocked) return false;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') return false;
    var wantedCategory = String(category || '');
    if (!wantedCategory) wantedCategory = TRACK_CATEGORY[resolveId(trackId)] || '';
    var id = previewTrack(wantedCategory, trackId);
    if (!id) return false;
    var url = urlFor(id);
    if (bufferCache.has(url)) return true;
    loadBuffer(url).catch(function () {});
    return true;
  }

  function play(category, trackId, frameIndex) {
    uiPaused = false;
    if (!ctx || !unlocked) {
      if (!unlock()) return;
    }

    var index = Number(frameIndex);
    var deep = isFinite(index) && index >= DEEP_FROM_FRAME;
    applyTimbre(deep);

    var wantedCategory = String(category || '');
    if (!wantedCategory) wantedCategory = TRACK_CATEGORY[resolveId(trackId)] || '';

    var id = chooseTrack(wantedCategory, trackId);
    if (!id) return;
    if (voice && voice.id === id) return;
    clearLoopTimers();

    remember(id);
    var request = ++token;
    loadVoice(id, wantedCategory, request);
  }

  function stop() {
    token += 1;
    uiPaused = false;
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
      clearLoopTimer(voice);
      try { ctx.suspend(); } catch (_) {}
    } else if (!uiPaused && unlocked && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
      resumeContext();
      armLoopTimer(voice);
    }
  });
})();
