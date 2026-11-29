/* Yoursanctuary — sound module (audio-v2, real twin-peaks ambient). */
(function () {
  'use strict';

  var MUSIC_GAIN = 0.24;
  var FADE_SECONDS = 0.25;
  var SAME_CATEGORY_LIMIT = 3;
  var ANTI_REPEAT = 6;
  var CACHE_LIMIT = 8;
  var HOLD_LEVEL = 0.45;
  var HOLD_RAMP = 0.30;
  var FADE_GAP_MS = 270;
  var STORAGE = 'https://s3.twcstorage.ru/digital-sanctuary/audio-v2/';

  var TRACKS = [
    'tp-01', 'tp-02', 'tp-03', 'tp-04',
    'tp-05', 'tp-06', 'tp-07', 'tp-08'
  ];

  var ctx = null;
  var bus = null;
  var filter = null;
  var voice = null;
  var bufferCache = new Map();
  var recent = [];
  var cursor = 0;
  var unlocked = false;
  var active = false;
  var sameCategoryFrames = 0;
  var hold = false;
  var depth = 1;
  var token = 0;
  var startTimer = 0;
  var fading = false;
  var fadeUntil = 0;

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
    filter.frequency.value = 150;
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

  function chooseTrack() {
    var available = [];
    for (var i = 0; i < TRACKS.length; i += 1) {
      if (recent.indexOf(TRACKS[i]) === -1) available.push(TRACKS[i]);
    }
    if (available.length) {
      var name = available[cursor % available.length];
      cursor = (cursor + 1) % TRACKS.length;
      return name;
    }
    var oldest = TRACKS[0];
    var oldestIndex = recent.lastIndexOf(oldest);
    for (var j = 1; j < TRACKS.length; j += 1) {
      var index = recent.lastIndexOf(TRACKS[j]);
      if (index < oldestIndex) {
        oldest = TRACKS[j];
        oldestIndex = index;
      }
    }
    return oldest;
  }

  function remember(name) {
    recent.push(name);
    while (recent.length > ANTI_REPEAT) recent.shift();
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

  function fadeOut(current) {
    if (!ctx || !current) return;
    try {
      var now = ctx.currentTime;
      current.gain.gain.cancelScheduledValues(now);
      current.gain.gain.setValueAtTime(Math.max(0.0001, current.gain.gain.value), now);
      current.gain.gain.linearRampToValueAtTime(0.0001, now + FADE_SECONDS);
      current.source.stop(now + FADE_SECONDS + 0.02);
      fading = true;
      fadeUntil = performance.now() + FADE_GAP_MS;
    } catch (_) {}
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
    gain.gain.linearRampToValueAtTime(1, now + FADE_SECONDS);
    voice = { source: source, gain: gain };
    active = true;
    fading = false;
    sameCategoryFrames = 1;
  }

  function startWhenReady(bufferPromise, request) {
    bufferPromise.then(function (buffer) {
      if (request !== token) return;
      startVoice(buffer, request);
    }).catch(function () {
      if (request !== token) return;
      var fallback = chooseTrack();
      remember(fallback);
      var fallbackRequest = ++token;
      loadBuffer(urlFor(fallback)).then(function (buffer) {
        if (fallbackRequest !== token) return;
        startVoice(buffer, fallbackRequest);
      }).catch(function () {});
    });
  }

  function play() {
    if (!unlocked || !ctx) return;

    if (active && voice) {
      sameCategoryFrames += 1;
      if (sameCategoryFrames <= SAME_CATEGORY_LIMIT) return;
    }

    sameCategoryFrames = 1;
    var name = chooseTrack();
    remember(name);
    var request = ++token;
    var bufferPromise = loadBuffer(urlFor(name));
    var previous = voice;
    voice = null;
    active = false;
    window.clearTimeout(startTimer);

    if (previous) {
      fadeOut(previous);
    }
    var delay = 0;
    if (fading) {
      delay = Math.max(0, fadeUntil - performance.now()) + 20;
    } else if (previous) {
      delay = FADE_GAP_MS;
    }
    if (delay > 0) {
      startTimer = window.setTimeout(function () {
        fading = false;
        startWhenReady(bufferPromise, request);
      }, delay);
    } else {
      fading = false;
      startWhenReady(bufferPromise, request);
    }
  }

  function stop() {
    token += 1;
    window.clearTimeout(startTimer);
    if (voice) {
      fadeOut(voice);
      voice = null;
    }
    fading = false;
    active = false;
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
