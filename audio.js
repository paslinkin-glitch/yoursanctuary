/* Yoursanctuary — sound module (audio-v2). */
(function () {
  'use strict';

  var MUSIC_GAIN = 0.26;
  var ATTACK = 0.20;
  var RELEASE = 0.38;
  var HOLD_LEVEL = 0.45;
  var HOLD_RAMP = 0.30;
  var CACHE_LIMIT = 10;
  var MAX_TRACKS_PER_FRAME = 3;
  var STORAGE = 'https://s3.twcstorage.ru/digital-sanctuary/audio-v2/';

  var BANKS = {
    water: ['sea-01', 'sea-02', 'sea-03', 'sea-04'],
    fog: ['forest-01', 'forest-02', 'forest-03', 'forest-04'],
    rain: ['rain-01', 'rain-02', 'rain-03'],
    road: ['piano-01', 'piano-02', 'piano-03', 'piano-04'],
    space: ['forest-02', 'forest-03', 'piano-01', 'piano-02'],
    city: ['piano-02', 'piano-03', 'piano-04'],
    fire: ['piano-01', 'piano-03', 'piano-04'],
    people: ['piano-01', 'piano-02', 'forest-01']
  };

  var ctx = null;
  var bus = null;
  var filter = null;
  var limiter = null;
  var voice = null;
  var bufferCache = new Map();
  var recent = [];
  var unlocked = false;
  var active = false;
  var sameCategoryFrames = 0;
  var currentCategory = '';
  var hold = false;
  var depth = 1;
  var token = 0;
  var loading = false;

  var api = {
    unlock: unlock,
    play: play,
    setHold: setHold,
    setDepth: setDepth,
    stop: stop,
    isUnlocked: function () { return unlocked; },
    gain: function () { return MUSIC_GAIN; }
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
    filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 140;
    filter.Q.value = 0.75;
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.006;
    limiter.release.value = 0.25;
    bus.connect(filter);
    filter.connect(limiter);
    limiter.connect(ctx.destination);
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
    if (recent.length > 4) recent.shift();
  }

  function chooseTrack(category) {
    var bank = BANKS[category] || BANKS.fog;
    for (var i = 0; i < bank.length; i += 1) {
      var candidate = bank[(i + (recent.length % bank.length)) % bank.length];
      if (recent.indexOf(candidate) === -1) return candidate;
    }
    return bank[0];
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
    gain.gain.linearRampToValueAtTime(1, now + ATTACK);

    var previous = voice;
    voice = { source: source, gain: gain };

    if (previous) {
      try {
        var previousNow = ctx.currentTime;
        previous.gain.gain.cancelScheduledValues(previousNow);
        previous.gain.gain.setValueAtTime(Math.max(0.0001, previous.gain.gain.value), previousNow);
        previous.gain.gain.linearRampToValueAtTime(0.0001, previousNow + RELEASE);
        previous.source.stop(previousNow + RELEASE + 0.05);
      } catch (_) {}
    }
    active = true;
    rampBus(0.25);
  }

  function play(category) {
    if (!unlocked || !ctx) return;
    var wanted = String(category || 'fog');
    if (!BANKS[wanted]) wanted = 'fog';

    if (active && wanted === currentCategory && voice) {
      sameCategoryFrames += 1;
      if (sameCategoryFrames <= MAX_TRACKS_PER_FRAME) return;
    }

    currentCategory = wanted;
    sameCategoryFrames = 1;
    var name = chooseTrack(wanted);
    remember(name);
    var url = urlFor(name);
    var request = ++token;
    loading = true;

    loadBuffer(url).then(function (buffer) {
      loading = false;
      if (request !== token) return;
      startVoice(buffer, request);
    }).catch(function () {
      loading = false;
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
        voice.gain.gain.linearRampToValueAtTime(0.0001, now + RELEASE);
        voice.source.stop(now + RELEASE + 0.05);
      } catch (_) {}
      voice = null;
    }
    active = false;
    currentCategory = '';
    sameCategoryFrames = 0;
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
