/* Yoursanctuary — video player module. */
(function () {
  'use strict';

  var FADE_MS = 320;
  var WARM_DELAY_MS = 360;
  var LOOP_EDGE = 0.15;
  var LOOP_START = 0.04;
  var RETRY_MS = 120;

  var current = null;
  var next = null;
  var currentSrc = '';
  var nextSrc = '';
  var currentClip = null;
  var nextClip = null;
  var pending = null;
  var pendingSrc = '';
  var pendingFade = FADE_MS;
  var activeFade = FADE_MS;
  var showPending = false;
  var playbackRate = 1;
  var initiated = false;
  var warmTimer = 0;
  var handoffTimer = 0;
  var coldTimer = 0;

  var api = {
    ready: false,
    onLoop: null,
    init: init,
    warm: warm,
    show: show,
    setRate: setRate,
    pause: pause,
    resume: resume,
    duration: duration,
    level: level,
    snapshot: snapshot
  };
  window.SanctuaryPlayer = api;

  function isMobileDevice() {
    try {
      var ua = navigator.userAgent || '';
      if (/iphone|ipod|ipad|android|windows phone/i.test(ua)) return true;
      if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;
    } catch (_) {
      return false;
    }
    return false;
  }

  function sourceFor(clip) {
    if (!clip) return '';
    if (isMobileDevice()) {
      return clip.url720 || clip.url1080 || clip.url || '';
    }
    return clip.url1080 || clip.url720 || clip.url || '';
  }

  function level() {
    return /\/mp4-720(?:-[a-z0-9]+)?\//.test(currentSrc) ? '720' : '1080';
  }

  function prepare(video, src) {
    if (!video || !src) return;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('disablepictureinpicture', '');
    video.preload = 'auto';
    if (video.getAttribute('src') === src) return;
    video.setAttribute('src', src);
    try {
      video.load();
    } catch (_) {}
  }

  function play(video) {
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.playbackRate = playbackRate;
    var started = video.play();
    if (started && typeof started.catch === 'function') started.catch(function () {});
  }

  function handOver(target, outgoing, fade) {
    if (!target) return;
    var duration = Number(fade);
    if (!isFinite(duration) || duration <= 0) duration = FADE_MS;
    activeFade = duration;
    if (target.style) target.style.setProperty('--fade-ms', duration + 'ms');
    if (outgoing && outgoing !== target && outgoing.style) {
      outgoing.style.setProperty('--fade-ms', duration + 'ms');
    }
    if (outgoing && outgoing !== target) {
      outgoing.classList.remove('is-current');
      if (outgoing.readyState >= 2) outgoing.classList.add('is-outgoing');
      window.clearTimeout(handoffTimer);
      handoffTimer = window.setTimeout(function () {
        if (outgoing === target) return;
        outgoing.classList.remove('is-outgoing');
        try { outgoing.pause(); } catch (_) {}
      }, duration + 70);
    }
    target.classList.remove('is-outgoing');
    target.classList.add('is-current');
  }

  function scheduleWarm() {
    window.clearTimeout(warmTimer);
    warmTimer = window.setTimeout(warmFollowing, WARM_DELAY_MS);
  }

  function warmFollowing() {
    if (pending || !nextClip || !next || next === current) return;
    if (next.classList.contains('is-outgoing')) {
      window.clearTimeout(warmTimer);
      warmTimer = window.setTimeout(warmFollowing, RETRY_MS);
      return;
    }
    var src = sourceFor(nextClip);
    if (!src || src === currentSrc || src === nextSrc) return;
    nextSrc = src;
    next.classList.remove('is-current');
    prepare(next, src);
  }

  function promote() {
    if (!pending || pending.readyState < 2) return;
    var target = pending;
    var outgoing = current;
    var fade = pendingFade;
    pending = null;
    pendingSrc = '';
    pendingFade = FADE_MS;
    current = target;
    next = outgoing;
    currentSrc = nextSrc;
    nextSrc = '';
    handOver(current, outgoing, fade);
    play(current);
  }

  function bind(video) {
    if (!video || video.dataset.sanctuaryBound === '1') return;
    video.dataset.sanctuaryBound = '1';
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('disablepictureinpicture', '');

    function onReady() {
      if (video === pending) {
        promote();
        return;
      }
      if (video === current && showPending) {
        showPending = false;
        handOver(current, next, activeFade);
        play(current);
      }
    }

    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);

    video.addEventListener('playing', function () {
      if (video === pending) {
        promote();
        return;
      }
      if (video !== current) return;
      if (!video.classList.contains('is-current')) {
        showPending = false;
        handOver(video, next, activeFade);
      }
      scheduleWarm();
    });

    video.addEventListener('timeupdate', function () {
      if (video !== current || !currentClip) return;
      var total = video.duration;
      if (!isFinite(total) || total <= 0) return;
      if (video.currentTime < total - LOOP_EDGE) return;
      try { video.currentTime = LOOP_START; } catch (_) {}
      play(video);
      if (typeof api.onLoop === 'function') {
        try { api.onLoop(currentClip); } catch (_) {}
      }
    });
  }

  function init() {
    if (initiated) return api;
    var first = document.getElementById('playerCurrent');
    var second = document.getElementById('playerNext');
    if (!first || !second) return api;
    current = first;
    next = second;
    bind(current);
    bind(next);
    initiated = true;
    api.ready = true;
    return api;
  }

  function warm(clip) {
    if (!clip) return false;
    init();
    if (!current || !next) return false;
    var src = sourceFor(clip);
    if (!src) return false;
    currentClip = clip;
    if (currentSrc === src || nextSrc === src) return true;
    if (pending) return false;
    if (current.getAttribute('src') && current.readyState >= 2) return false;
    currentSrc = src;
    nextSrc = '';
    prepare(current, src);
    return true;
  }

  function show(clip, following, opts) {
    if (!clip) return false;
    init();
    if (!current || !next) return false;
    var fade = opts && Number(opts.fadeMs);
    if (!isFinite(fade) || fade <= 0) fade = FADE_MS;
    var src = sourceFor(clip);
    if (!src) return false;

    currentClip = clip;
    nextClip = following && following !== clip ? following : null;

    if (currentSrc === src && current.getAttribute('src') === src) {
      if (current.readyState >= 2) {
        showPending = false;
        handOver(current, next, fade);
        play(current);
      } else {
        showPending = true;
        activeFade = fade;
      }
      return true;
    }

    if (nextSrc === src && next.getAttribute('src') === src && next.readyState >= 2) {
      var outgoing = current;
      current = next;
      next = outgoing;
      currentSrc = src;
      nextSrc = '';
      pending = null;
      pendingSrc = '';
      pendingFade = FADE_MS;
      handOver(current, outgoing, fade);
      play(current);
      return true;
    }

    if (!next || next === current) return false;
    pending = next;
    pendingSrc = src;
    pendingFade = fade;
    nextSrc = src;
    next.classList.remove('is-current');
    if (next.classList.contains('is-outgoing')) {
      window.clearTimeout(coldTimer);
      coldTimer = window.setTimeout(function () {
        if (pending !== next) return;
        next.classList.remove('is-outgoing');
        prepare(next, src);
        promote();
        if (pending && pending.readyState >= 2) promote();
      }, Math.max(FADE_MS + 40, activeFade + 70));
      return true;
    }
    prepare(next, src);
    if (next.readyState >= 2) promote();
    return true;
  }

  function setRate(value) {
    var wanted = Number(value);
    if (!isFinite(wanted) || wanted <= 0) return;
    playbackRate = wanted;
    if (current) current.playbackRate = playbackRate;
    if (next) next.playbackRate = playbackRate;
  }

  function pause() {
    if (current) { try { current.pause(); } catch (_) {} }
    if (next) { try { next.pause(); } catch (_) {} }
  }

  function resume() {
    if (current) play(current);
  }

  function duration() {
    if (!current) return 0;
    var total = current.duration;
    return isFinite(total) && total > 0 ? total : 0;
  }

  function snapshot() {
    function read(video) {
      if (!video) return null;
      return {
        id: video.id,
        current: video.classList.contains('is-current'),
        outgoing: video.classList.contains('is-outgoing'),
        readyState: video.readyState,
        time: Math.round(video.currentTime * 100) / 100
      };
    }
    return {
      mobile: isMobileDevice(),
      level: level(),
      clip: currentClip ? currentClip.id : null,
      following: nextClip ? nextClip.id : null,
      pending: Boolean(pending),
      current: read(current),
      next: read(next)
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
