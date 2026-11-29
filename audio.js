/* Yoursanctuary — sound module (audio-v2, twin-peaks ambient). */
(function () {
  'use strict';

  var MUSIC_GAIN = 0.26;
  var CROSSFADE_IN = 0.22;
  var CROSSFADE_OUT = 0.40;
  var ANTI_REPEAT = 10;
  var SAME_CATEGORY_LIMIT = 2;
  var HOLD_LEVEL = 0.45;
  var HOLD_RAMP = 0.30;
  var CACHE_LIMIT = 10;
  var STORAGE = 'https://s3.twcstorage.ru/digital-sanctuary/audio-v2/';

  var BANKS = {
    shadow: ['tp-shadow-01', 'tp-shadow-02', 'tp-shadow-03', 'tp-shadow-04'],
    water: ['tp-water-01', 'tp-water-02', 'tp-water-03', 'tp-water-04'],
    calm: ['tp-calm-01', 'tp-calm-02', 'tp-calm-03', 'tp-calm-04'],
    path: ['tp-path-01', 'tp-path-02', 'tp-path-03', 'tp-path-04']
  };

  var ALIASES = {
    fog: 'shadow',
    rain: 'shadow',
    space: 'calm',
    road: 'path',
    city: 'calm',
    fire: 'calm',
    people: 'calm'
  };

  var ctx = null;
  var bus = null;
  var filter = null;
  var voice = null;
  var bufferCache = new Map();
  var warming = Object.create(null);
  var warmed = null;
  var recent = [];
  var bankCursor = { shadow: 0, water: 0, calm: 0, path: 0 };
  var unlocked = false;
  var active = false;
  var sameCategoryFrames = 0;
  var currentCategory = '';
  var hold = false;
  var depth = 1;
  var token = 0;

  var api = {
    unlock: unlock,
    play: play,
    warmNext: warmNext,
    setHold: setHold,
    setDepth: setDepth,
    stop: stop,
    isUnlocked: function () { return unlocked; },
    gain: function () { return MUSIC_GAIN; }
  };
  window.SanctuaryAudio = api;

  function resolveCategory(value) {
    var key = String(value || 'shadow').toLowerCase();
    if (BANKS[key]) return key;
    if (ALIASES[key]) return ALIASES[key];
    return 'shadow';
  }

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
    filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 140;
    filter.Q.value = 0.75;
    bus.connect(filter);
    filter.connect(ctx.destination);
    return ctx;
  }

  function unlock() {
    var context = ensureContext();
    if (!context) return false;
    try {
      if (context.state === 'suspended') context.resume();
    } catch (_) {}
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

  function targetGain() {
    return MUSIC_GAIN * (hold ? HOLD_LEVEL : 1) * depth;
  }

  function rampBus(seconds) {
    if (!bus || !ctx) return;
    var now = ctx.currentTime;
    var target = Math.max(0.0001, targetGain());
    try {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
      bus.gain.linearRampToValueAtTime(target, now + (seconds || 0.6));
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
    rampBus(0.6);
  }

  function remember(name) {
    recent.push(name);
    while (recent.length > ANTI_REPEAT) recent.shift();
  }

  function trackFromId(category, trackId) {
    if (!trackId) return '';
    var id = String(trackId);
    var bank = BANKS[category];
    if (bank.indexOf(id) !== -1) return id;
    var match = id.match(/(\d{1,2})$/);
    if (!match) return '';
    var candidate = category + '-' + (match[1].length < 2 ? '0' + match[1] : match[1]);
    if (bank.indexOf(candidate) !== -1) return candidate;
    candidate = 'tp-' + category + '-' + (match[1].length < 2 ? '0' + match[1] : match[1]);
    return bank.indexOf(candidate) !== -1 ? candidate : '';
  }

  function chooseTrack(category, trackId) {
    var bank = BANKS[category];
    var preferred = trackFromId(category, trackId);
    if (preferred && recent.indexOf(preferred) === -1) return preferred;
    if (warmed && warmed.category === category && bank.indexOf(warmed.name) !== -1
        && recent.indexOf(warmed.name) === -1) {
      return warmed.name;
    }
    var available = [];
    for (var i = 0; i < bank.length; i += 1) {
      if (recent.indexOf(bank[i]) === -1) available.push(bank[i]);
    }
    if (available.length) {
      var cursor = bankCursor[category] % available.length;
      bankCursor[category] = (bankCursor[category] + 1) % 97;
      return available[cursor];
    }
    var oldest = bank[0];
    var oldestIndex = recent.lastIndexOf(oldest);
    for (var j = 1; j < bank.length; j += 1) {
      var index = recent.lastIndexOf(bank[j]);
      if (index < oldestIndex) {
        oldest = bank[j];
        oldestIndex = index;
      }
    }
    return oldest;
  }

  function urlFor(name) {
    return STORAGE + name + '.mp3';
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

  function warmNext(clip) {
    if (!clip || !unlocked || !ctx) return false;
    var category = resolveCategory(clip.soundCategory);
    var name = trackFromId(category, clip.trackId) || chooseTrack(category, clip.trackId);
    var url = urlFor(name);
    warmed = { category: category, name: name, url: url };
    if (bufferCache.has(url) || warming[url]) return true;
    warming[url] = true;
    loadBuffer(url).then(function () {
      delete warming[url];
    }).catch(function () {
      delete warming[url];
    });
    return true;
  }

  function startVoice(buffer, request) {
    if (!ctx || request !== token) return;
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
      return;
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + CROSSFADE_IN);

    var previous = voice;
    voice = { source: source, gain: gain };

    if (previous) {
      try {
        var previousNow = ctx.currentTime;
        previous.gain.gain.cancelScheduledValues(previousNow);
        previous.gain.gain.setValueAtTime(Math.max(0.0001, previous.gain.gain.value), previousNow);
        previous.gain.gain.linearRampToValueAtTime(0.0001, previousNow + CROSSFADE_OUT);
        previous.source.stop(previousNow + CROSSFADE_OUT + 0.05);
      } catch (_) {}
    }
    active = true;
    rampBus(0.25);
  }

  function play(category, trackId) {
    if (!unlocked || !ctx) return;
    var wanted = resolveCategory(category);

    if (active && wanted === currentCategory && voice) {
      sameCategoryFrames += 1;
      if (sameCategoryFrames <= SAME_CATEGORY_LIMIT) return;
    }

    currentCategory = wanted;
    sameCategoryFrames = 1;
    var name = '';
    if (warmed && warmed.category === wanted
        && BANKS[wanted].indexOf(warmed.name) !== -1
        && recent.indexOf(warmed.name) === -1) {
      name = warmed.name;
      warmed = null;
    } else {
      name = chooseTrack(wanted, trackId);
    }
    remember(name);
    var url = urlFor(name);
    var request = ++token;

    loadBuffer(url).then(function (buffer) {
      if (request !== token) return;
      startVoice(buffer, request);
    }).catch(function () {
      if (request !== token) return;
      var bank = BANKS[wanted];
      var fallback = bank[bank.indexOf(name) >= 0 ? (bank.indexOf(name) + 1) % bank.length : 0];
      if (!fallback || fallback === name) return;
      var fallbackRequest = ++token;
      loadBuffer(urlFor(fallback)).then(function (buffer) {
        if (fallbackRequest !== token) return;
        startVoice(buffer, fallbackRequest);
      }).catch(function () {});
    });
  }

  function stop() {
    token += 1;
    if (!ctx) return;
    if (voice) {
      try {
        var now = ctx.currentTime;
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), now);
        voice.gain.gain.linearRampToValueAtTime(0.0001, now + CROSSFADE_OUT);
        voice.source.stop(now + CROSSFADE_OUT + 0.05);
      } catch (_) {}
      voice = null;
    }
    active = false;
    currentCategory = '';
    sameCategoryFrames = 0;
    warmed = null;
  }

  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) {
      try { ctx.suspend(); } catch (_) {}
    } else if (unlocked) {
      try { ctx.resume(); } catch (_) {}
    }
  });
})();
