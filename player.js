/* Yoursanctuary — video player module. */
(function () {
  'use strict';

  var cleanPreview = window.location && /(?:^|[?&])clean=1(?:&|$)/.test(window.location.search);


  var FADE_MS = 320;
  var READY_TIMEOUT_MS = cleanPreview ? 1800 : 550;
  var WARM_DELAY_MS = 360;
  var LOOP_EDGE = 0.65;
  var LOOP_START = 0.04;
  var LOOP_RESTART_AT = 0.02;
  var LOOP_FADE_MS = 550;
  var RETRY_MS = 120;
  var STALL_MS = 2000;
  var LIGHT_STREAM_MS = 10 * 60 * 1000;

  var current = null;
  var next = null;
  var currentSrc = '';
  var nextSrc = '';
  var currentClip = null;
  var nextClip = null;
  var pending = null;
  var pendingSrc = '';
  var activeFade = FADE_MS;
  var pendingTransition = null;
  var currentTransition = null;
  var showSeq = 0;
  var startedSeq = 0;
  var readySeq = 0;
  var playbackRate = 1;
  var initiated = false;
  var warmTimer = 0;
  var handedOff = [];
  var loopInFlight = false;
  var frozen = false;
  var manualPaused = false;
  var lightUntil = 0;
  var stallTimer = 0;
  var stallSeq = 0;
  var stallSrc = '';
  var stallAt = 0;
  var stallRescue = false;
  var stallPending = null;
  var suspended = { hidden: false, blur: false, pagehide: false };

  function isSuspended() {
    return suspended.hidden || suspended.blur || suspended.pagehide;
  }

  function pauseVideos() {
    clearStallWatch();
    if (current) { try { current.pause(); } catch (_) {} }
    if (next) { try { next.pause(); } catch (_) {} }
  }

  function autoPause(reason) {
    if (!current) return;
    suspended[reason] = true;
    pauseVideos();
  }

  function autoResume(reason) {
    suspended[reason] = false;
    if (isSuspended() || manualPaused || frozen || document.hidden) return;
    applyStallHandover();
    if (current && current.paused) play(current);
  }

  var api = {
    ready: false,
    onLoop: null,
    onStart: null,
    onReady: null,
    onError: null,
    init: init,
    warm: warm,
    show: show,
    setRate: setRate,
    pause: pause,
    resume: resume,
    freezeForFinale: freezeForFinale,
    active: active,
    duration: duration,
    level: level,
    pickUrl: pickUrl,
    nextReady: nextReady,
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

  function connectionInfo() {
    var conn = null;
    try {
      conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
    } catch (_) {
      conn = null;
    }
    return {
      saveData: Boolean(conn && conn.saveData === true),
      effectiveType: conn && conn.effectiveType ? String(conn.effectiveType).toLowerCase() : '',
      downlink: conn ? Number(conn.downlink) : NaN,
      rtt: conn ? Number(conn.rtt) : NaN
    };
  }

  function isLegacyMobile() {
    try {
      if (!isMobileDevice()) return false;
      var memory = Number(navigator.deviceMemory);
      if (isFinite(memory) && memory > 0 && memory <= 2) return true;
      var cores = Number(navigator.hardwareConcurrency);
      if (isFinite(cores) && cores > 0 && cores <= 2) return true;
      var ua = String(navigator.userAgent || '');
      var android = /Android\s+(\d+)/i.exec(ua);
      if (android && Number(android[1]) < 9) return true;
      var ios = /(?:iPhone|iPad|iPod).*?OS\s+(\d+)[._]/i.exec(ua);
      if (ios && Number(ios[1]) < 14) return true;
    } catch (_) {
      return false;
    }
    return false;
  }

  function wantsLightStream() {
    if (Date.now() < lightUntil) return true;
    var info = connectionInfo();
    if (info.saveData) return true;
    if (/^(slow-2g|2g|3g)$/.test(info.effectiveType)) return true;
    if (isFinite(info.downlink) && info.downlink > 0 && info.downlink < 1.5) return true;
    if (isFinite(info.rtt) && info.rtt > 400) return true;
    return isLegacyMobile();
  }

  function pickUrl(clip) {
    if (!clip) return '';
    if (wantsLightStream()) return clip.url720 || clip.url1080 || clip.url || '';
    if (clip.url4k) {
      var info = connectionInfo();
      var display = window.screen;
      var pixels = display ? Math.min(display.width, display.height) * (window.devicePixelRatio || 1) : 0;
      if (pixels >= 1200 && info.downlink >= 8 && (!info.rtt || info.rtt <= 160)) return clip.url4k;
    }
    return clip.url1080 || clip.url720 || clip.url || '';
  }

  function fallbackUrl(clip, src) {
    if (!clip) return '';
    if (clip.url4k && src === clip.url4k && clip.url1080 && clip.url1080 !== src) return clip.url1080;
    return clip.url720 && clip.url720 !== src ? clip.url720 : '';
  }

  function clearStallWatch() {
    window.clearTimeout(stallTimer);
    stallTimer = 0;
    stallSeq = 0;
    stallSrc = '';
    stallAt = 0;
  }

  function armStallWatch(video) {
    if (!video || video !== current || pending || loopInFlight) return;
    if (!video.classList.contains('is-current')) return;
    if (document.hidden || isSuspended() || manualPaused || frozen) return;
    if (video.paused || !currentClip || !currentSrc) return;
    if (!fallbackUrl(currentClip, currentSrc)) return;
    if (stallTimer && stallSeq === showSeq && stallSrc === currentSrc) return;
    clearStallWatch();
    stallSeq = showSeq;
    stallSrc = currentSrc;
    stallAt = Number(video.currentTime) || 0;
    var seq = stallSeq;
    var src = stallSrc;
    var at = stallAt;
    stallTimer = window.setTimeout(function () {
      stallTimer = 0;
      rescueStalled(video, seq, src, at);
    }, STALL_MS);
  }

  function rescueStalled(video, seq, src, at) {
    if (stallRescue) return;
    if (seq !== showSeq || video !== current || currentSrc !== src) return;
    if (document.hidden || isSuspended() || manualPaused || frozen) return;
    if (pending || video.paused || !video.classList.contains('is-current')) return;
    if (video.readyState >= 3 && video.currentTime > at + 0.05) return;
    var clip = currentClip;
    var fallback = fallbackUrl(clip, src);
    var spare = next && next !== video ? next : null;
    if (!fallback || !spare) return;
    stallRescue = true;
    clearStallWatch();
    rememberLightStream();
    window.clearTimeout(warmTimer);
    nextSrc = fallback;
    spare.classList.remove('is-outgoing');
    spare.classList.remove('is-current');
    prepare(spare);
    spare.loop = clip.effect === 'rain-glass';
    spare.setAttribute('src', fallback);
    try { spare.load(); } catch (_) {}
    play(spare);
    whenReady(spare, READY_TIMEOUT_MS * 2).then(function (ready) {
      stallRescue = false;
      if (seq !== showSeq || video !== current || currentSrc !== src || pending) return;
      if (!ready) {
        nextSrc = '';
        if (typeof api.onError === 'function') {
          try { api.onError(clip); } catch (_) {}
        }
        return;
      }
      if (manualPaused || document.hidden || isSuspended()) {
        stallPending = { video: video, spare: spare, seq: seq, src: src, fallback: fallback, at: at };
        return;
      }
      nextSrc = '';
      currentSrc = fallback;
      current = spare;
      next = video;
      try { spare.currentTime = Math.max(0.04, Number(video.currentTime) || at); } catch (_) {}
      play(spare);
      handOver(spare, video, activeFade, currentTransition);
      notifyStart();
      notifyReady();
      if (nextClip) schedulePrewarm(nextClip);
    });
  }

  function applyStallHandover() {
    var pendingStall = stallPending;
    if (!pendingStall) return false;
    stallPending = null;
    if (pendingStall.seq !== showSeq) return false;
    if (pendingStall.video !== current || currentSrc !== pendingStall.src) return false;
    var spare = pendingStall.spare;
    if (!spare || spare === current || spare.readyState < 2) return false;
    nextSrc = '';
    currentSrc = pendingStall.fallback;
    current = spare;
    next = pendingStall.video;
    try {
      spare.currentTime = Math.max(0.04, Number(pendingStall.video.currentTime) || pendingStall.at);
    } catch (_) {}
    play(spare);
    handOver(spare, pendingStall.video, activeFade, currentTransition);
    notifyStart();
    notifyReady();
    if (nextClip) schedulePrewarm(nextClip);
    return true;
  }

  function rememberLightStream() {
    lightUntil = Date.now() + LIGHT_STREAM_MS;
  }

  function sourceFor(clip) {
    return pickUrl(clip);
  }

  function level() {
    if (currentSrc && currentClip && currentSrc === currentClip.url4k) return '2160';
    return /\/mp4-720(?:-[a-z0-9]+)?\//.test(currentSrc) ? '720' : '1080';
  }

  function prepare(video) {
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('disablepictureinpicture', '');
    video.preload = 'auto';
  }

  function play(video) {
    if (!video || (cleanPreview && video.ended && !video.loop)) return;
    if (document.hidden || isSuspended()) return;
    prepare(video);
    video.playbackRate = playbackRate;
    var started = video.play();
    if (started && typeof started.catch === 'function') started.catch(function () {});
  }

  function whenReady(video, timeout) {
    if (!video) return Promise.resolve(false);
    if (video.readyState >= 2) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var settled = false;
      var timer = 0;
      function finish(value) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('error', onError);
        resolve(value);
      }
      function onReady() {
        if (video.readyState >= 2) finish(true);
      }
      function onError() {
        finish(false);
      }
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('error', onError);
      timer = window.setTimeout(function () {
        finish(video.readyState >= 2);
      }, Math.max(0, Number(timeout) || READY_TIMEOUT_MS));
    });
  }

  function loadInto(video, clip, opts) {
    var src = sourceFor(clip);
    if (!video || !src) return Promise.resolve(false);
    prepare(video);
    video.loop = clip.effect === 'rain-glass';
    var autoplay = !opts || opts.autoplay !== false;
    if (video.getAttribute('src') !== src) {
      video.classList.remove('is-current');
      video.setAttribute('src', src);
      try {
        video.load();
      } catch (_) {}
    }
    if (cleanPreview && video.ended) video.currentTime = 0;
    if (autoplay) play(video);
    return whenReady(video, READY_TIMEOUT_MS);
  }

  function visibleOther(target) {
    var other = target === current ? next : current;
    if (!other || other === target) return null;
    if (!other.classList.contains('is-current') && !other.classList.contains('is-outgoing')) return null;
    return other;
  }

  function transitionOptions(opts) {
    if (!opts) return null;
    var filter = opts.filter ? String(opts.filter) : '';
    var objectPosition = opts.objectPosition ? String(opts.objectPosition) : '';
    if (!filter && !objectPosition) return null;
    return { filter: filter, objectPosition: objectPosition };
  }

  function applyTransitionStyle(video, transition) {
    if (!video || !video.style) return;
    if (transition && transition.filter) {
      video.style.setProperty('filter', transition.filter);
    } else {
      video.style.removeProperty('filter');
    }
    if (transition && transition.objectPosition) {
      video.style.setProperty('object-position', transition.objectPosition);
    } else {
      video.style.removeProperty('object-position');
    }
  }

  function clearTransitionStyle(video) {
    applyTransitionStyle(video, null);
  }

  function handOver(target, outgoing, fade, transition) {
    if (!target || target.readyState < 2) return;
    var duration = Number(fade);
    if (!isFinite(duration) || duration <= 0) duration = FADE_MS;
    activeFade = duration;
    if (target.style) target.style.setProperty('--fade-ms', duration + 'ms');
    if (outgoing && outgoing !== target && outgoing.style) {
      outgoing.style.setProperty('--fade-ms', duration + 'ms');
    }
    applyTransitionStyle(target, transition);
    if (outgoing && outgoing !== target) {
      outgoing.classList.remove('is-current');
      if (outgoing.readyState >= 2) outgoing.classList.add('is-outgoing');
      schedulePause(outgoing, duration + 70);
    }
    target.classList.remove('is-outgoing');
    target.classList.add('is-current');
  }

  function schedulePause(video, delay) {
    if (!video) return;
    var timer = window.setTimeout(function () {
      var index = handedOff.indexOf(timer);
      if (index !== -1) handedOff.splice(index, 1);
      if (video.classList.contains('is-current')) return;
      video.classList.remove('is-outgoing');
      clearTransitionStyle(video);
      try { video.pause(); } catch (_) {}
    }, Math.max(0, delay));
    handedOff.push(timer);
  }

  function clearPauseTimers() {
    for (var i = 0; i < handedOff.length; i += 1) window.clearTimeout(handedOff[i]);
    handedOff = [];
  }

  function notifyStart() {
    if (!current || current.paused) return;
    if (current.readyState < 2) return;
    if (!currentClip || current.getAttribute('src') !== currentSrc) return;
    if (!current.classList.contains('is-current')) return;
    if (startedSeq === showSeq) return;
    startedSeq = showSeq;
    if (typeof api.onStart === 'function') {
      try { api.onStart(currentClip); } catch (_) {}
    }
  }

  function notifyReady() {
    if (!current || current.readyState < 2) return;
    if (!currentClip || current.getAttribute('src') !== currentSrc) return;
    if (!current.classList.contains('is-current')) return;
    if (readySeq === showSeq) return;
    readySeq = showSeq;
    if (typeof api.onReady === 'function') {
      try { api.onReady(currentClip); } catch (_) {}
    }
  }

  function notifyLoop() {
    if (typeof api.onLoop !== 'function') return;
    try { api.onLoop(currentClip); } catch (_) {}
  }

  function restartSameSlot(video) {
    if (!video) return;
    try { video.currentTime = LOOP_START; } catch (_) {}
    play(video);
    notifyLoop();
  }

  function loopIntoSecondSlot(video) {
    var clip = currentClip;
    var src = currentSrc;
    var second = next;
    if (!clip || !src || !second || second === video) {
      loopInFlight = false;
      restartSameSlot(video);
      return;
    }
    var secondSrc = second.getAttribute('src') || '';
    if (secondSrc && secondSrc !== src && nextSrc === secondSrc) {
      loopInFlight = false;
      restartSameSlot(video);
      return;
    }
    window.clearTimeout(warmTimer);
    second.classList.remove('is-outgoing');
    second.classList.remove('is-current');
    nextSrc = src;
    var sameSource = second.getAttribute('src') === src;
    var slotReady = sameSource && second.readyState >= 2;
    if (!slotReady) {
      prepare(second);
      if (!sameSource) {
        second.setAttribute('src', src);
        try { second.load(); } catch (_) {}
      }
    }
    whenReady(second, READY_TIMEOUT_MS).then(function (ready) {
      if (frozen || video !== current || currentSrc !== src || pending) {
        loopInFlight = false;
        return;
      }
      if (!ready) {
        loopInFlight = false;
        nextSrc = '';
        restartSameSlot(video);
        if (nextClip) schedulePrewarm(nextClip);
        return;
      }
      try { second.currentTime = LOOP_RESTART_AT; } catch (_) {}
      play(second);
      var outgoing = video;
      current = second;
      next = outgoing;
      currentSrc = src;
      nextSrc = '';
      handOver(current, outgoing, LOOP_FADE_MS, currentTransition);
      loopInFlight = false;
      if (nextClip) schedulePrewarm(nextClip);
      notifyLoop();
    });
  }

  function schedulePrewarm(clip) {
    window.clearTimeout(warmTimer);
    if (!clip) return;
    warmTimer = window.setTimeout(function () {
      prewarm(clip);
    }, WARM_DELAY_MS);
  }

  function prewarm(clip) {
    if (document.hidden) return;
    if (!current || !next || next === current || pending) return;
    if (!clip) return;
    if (!(current.readyState >= 3 || (!current.paused && current.readyState >= 2))) return;
    if (next.classList.contains('is-outgoing')) {
      window.clearTimeout(warmTimer);
      warmTimer = window.setTimeout(function () { prewarm(clip); }, RETRY_MS);
      return;
    }
    var src = sourceFor(clip);
    if (!src || src === currentSrc || src === nextSrc) return;
    nextSrc = src;
    next.classList.remove('is-current');
    loadInto(next, clip, { autoplay: false });
  }

  function failPending(seq, src) {
    if (seq !== showSeq || pendingSrc !== src) return;
    var clip = currentClip;
    pending = null;
    pendingSrc = '';
    pendingTransition = null;
    nextSrc = '';
    if (typeof api.onError === 'function') {
      try { api.onError(clip); } catch (_) {}
    }
  }

  function switchToFallback(video, seq, src, fade) {
    var fallback = fallbackUrl(currentClip, src);
    if (!fallback) return false;
    if (fallback === currentClip.url720) rememberLightStream();
    pendingSrc = fallback;
    nextSrc = fallback;
    try {
      video.setAttribute('src', fallback);
      video.load();
    } catch (_) {}
    play(video);
    whenReady(video, READY_TIMEOUT_MS * 2).then(function (ready) {
      if (seq !== showSeq || pending !== video || pendingSrc !== fallback) return;
      if (ready) {
        promote(video, seq, fallback, fade);
        return;
      }
      if (!switchToFallback(video, seq, fallback, fade)) failPending(seq, fallback);
    });
    return true;
  }

  function retryLoad(video, seq, src, fade, secondTry) {
    if (seq !== showSeq || pending !== video || pendingSrc !== src) return;
    if (!video) {
      failPending(seq, src);
      return;
    }
    if (video.readyState >= 2) {
      promote(video, seq, src, fade);
      return;
    }
    if (video.error || secondTry) {
      if (switchToFallback(video, seq, src, fade)) return;
      failPending(seq, src);
      return;
    }
    whenReady(video, READY_TIMEOUT_MS * 2).then(function (ready) {
      if (seq !== showSeq || pending !== video || pendingSrc !== src) return;
      if (ready) {
        promote(video, seq, src, fade);
        return;
      }
      retryLoad(video, seq, src, fade, true);
    });
  }

  function promote(incoming, seq, src, fade) {
    if (seq !== showSeq || pending !== incoming || pendingSrc !== src) return;
    var outgoing = current === incoming ? next : current;
    var visible = visibleOther(incoming);
    pending = null;
    pendingSrc = '';
    current = incoming;
    next = outgoing;
    currentSrc = src;
    nextSrc = '';
    handOver(current, visible, fade, pendingTransition);
    currentTransition = pendingTransition;
    pendingTransition = null;
    play(current);
    notifyStart();
    notifyReady();
    if (nextClip) schedulePrewarm(nextClip);
  }

  function mediaReady(video) {
    if (!video || video.readyState < 2) return;
    var src = video.getAttribute('src') || '';
    if (pending === video) {
      if (pendingSrc && src === pendingSrc) promote(video, showSeq, pendingSrc, activeFade);
      return;
    }
    if (pending) return;
    if (video !== current || !currentSrc || src !== currentSrc) return;
    if (video.classList.contains('is-current')) return;
    handOver(video, visibleOther(video), activeFade, currentTransition);
    play(video);
    notifyStart();
    notifyReady();
    if (nextClip) schedulePrewarm(nextClip);
  }

  function bind(video) {
    if (!video || video.dataset.sanctuaryBound === '1') return;
    video.dataset.sanctuaryBound = '1';
    prepare(video);

    video.addEventListener('loadeddata', function () { mediaReady(video); });
    video.addEventListener('canplay', function () { mediaReady(video); });
    video.addEventListener('playing', function () {
      if (video === current) {
        clearStallWatch();
        if (!video.classList.contains('is-current')) handOver(video, visibleOther(video), activeFade, currentTransition);
        notifyStart();
        notifyReady();
        if (nextClip) schedulePrewarm(nextClip);
        return;
      }
      mediaReady(video);
    });

    video.addEventListener('waiting', function () { armStallWatch(video); });
    video.addEventListener('stalled', function () { armStallWatch(video); });
    video.addEventListener('pause', function () {
      if (video === current) clearStallWatch();
    });

    video.addEventListener('timeupdate', function () {
      if (video === current && stallTimer && video.currentTime > stallAt + 0.2) clearStallWatch();
      if (cleanPreview || video.loop || video !== current || !currentClip || frozen || loopInFlight) return;
      var total = video.duration;
      if (!isFinite(total) || total <= 0) return;
      if (video.currentTime < total - LOOP_EDGE) return;
      loopInFlight = true;
      if (pending) {
        restartSameSlot(video);
        loopInFlight = false;
        return;
      }
      loopIntoSecondSlot(video);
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
    if (document.hidden) return false;
    init();
    if (!current || !next) return false;
    var src = sourceFor(clip);
    if (!src) return false;
    currentClip = clip;
    if (currentSrc === src || nextSrc === src) {
      prepare(current);
      if (current && current.readyState < 1) {
        try { current.load(); } catch (_) {}
      }
      return true;
    }
    if (pending) return false;
    currentSrc = src;
    nextSrc = '';
    prepare(current);
    if (current) current.preload = 'auto';
    loadInto(current, clip, { autoplay: false });
    return true;
  }

  function show(clip, following, opts) {
    if (!clip) return false;
    init();
    if (!current || !next) return false;
    clearStallWatch();
    stallRescue = false;
    stallPending = null;
    frozen = false;
    manualPaused = false;
    if (next && next !== current) clearTransitionStyle(next);
    var fade = opts && Number(opts.fadeMs);
    if (!isFinite(fade) || fade <= 0) fade = FADE_MS;
    activeFade = fade;
    var src = sourceFor(clip);
    if (!src) return false;
    pendingTransition = transitionOptions(opts);

    var seq = ++showSeq;
    currentClip = clip;
    nextClip = following && following !== clip ? following : null;

    if (currentSrc === src && current.getAttribute('src') === src) {
      current.loop = clip.effect === 'rain-glass';
      if (current.readyState >= 2) {
        pending = null;
        pendingSrc = '';
        var sameTransition = pendingTransition || currentTransition;
        if (!current.classList.contains('is-current')) {
          handOver(current, visibleOther(current), fade, sameTransition);
        } else if (pendingTransition) {
          applyTransitionStyle(current, pendingTransition);
        }
        currentTransition = sameTransition;
        pendingTransition = null;
        if (cleanPreview && current.ended) current.currentTime = 0;
        play(current);
        notifyStart();
        notifyReady();
        if (nextClip) schedulePrewarm(nextClip);
      } else {
        pending = current;
        pendingSrc = src;
        whenReady(current, READY_TIMEOUT_MS).then(function (ready) {
          if (seq !== showSeq || pending !== current || pendingSrc !== src) return;
          if (ready) {
            promote(current, seq, src, fade);
            return;
          }
          retryLoad(current, seq, src, fade);
        });
      }
      return true;
    }

    if (nextSrc === src && next.getAttribute('src') === src) {
      next.loop = clip.effect === 'rain-glass';
      pending = next;
      pendingSrc = src;
      if (next.readyState >= 2) {
        promote(next, seq, src, fade);
      } else {
        whenReady(next, READY_TIMEOUT_MS).then(function (ready) {
          if (seq !== showSeq || pending !== next || pendingSrc !== src) return;
          if (ready) {
            promote(next, seq, src, fade);
            return;
          }
          retryLoad(next, seq, src, fade);
        });
      }
      return true;
    }

    var incoming = next;
    pending = incoming;
    pendingSrc = src;
    nextSrc = src;
    if (incoming.classList.contains('is-outgoing')) {
      incoming.classList.remove('is-outgoing');
    }
    incoming.classList.remove('is-current');
    loadInto(incoming, clip, { autoplay: true }).then(function (ready) {
      if (seq !== showSeq || pending !== incoming || pendingSrc !== src) return;
      if (ready) {
        promote(incoming, seq, src, fade);
        return;
      }
      retryLoad(incoming, seq, src, fade);
    });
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
    manualPaused = true;
    clearStallWatch();
    pauseVideos();
  }

  function resume() {
    manualPaused = false;
    if (isSuspended() || frozen || document.hidden) return;
    applyStallHandover();
    if (current && current.paused) play(current);
  }

  function freezeForFinale() {
    manualPaused = true;
    clearStallWatch();
    stallRescue = false;
    stallPending = null;
    window.clearTimeout(warmTimer);
    clearPauseTimers();
    pending = null;
    pendingSrc = '';
    pendingTransition = null;
    loopInFlight = false;
    frozen = true;
    if (!current) return false;
    if (next && next !== current && current.readyState < 2 && next.readyState >= 2) {
      var previous = current;
      current = next;
      next = previous;
      currentSrc = current.getAttribute('src') || currentSrc;
      nextSrc = '';
    }
    if (next && next !== current) {
      next.classList.remove('is-outgoing');
      next.classList.remove('is-current');
      try { next.pause(); } catch (_) {}
    }
    current.classList.remove('is-outgoing');
    current.classList.add('is-current');
    try { current.pause(); } catch (_) {}
    return true;
  }

  function active() {
    return current;
  }

  function nextReady(clip) {
    if (!initiated || !next || !clip) return null;
    if (!nextClip || nextClip !== clip) return null;
    var src = sourceFor(clip);
    if (!src || nextSrc !== src) return null;
    if (next.getAttribute('src') !== src) return null;
    if (next.readyState < 2) return null;
    return next;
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

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) autoPause('hidden');
    else autoResume('hidden');
  });

  if (window.addEventListener) {
    window.addEventListener('blur', function () {
      if (!document.hidden) autoPause('blur');
    });

    window.addEventListener('focus', function () {
      if (!document.hidden) autoResume('blur');
    });

    window.addEventListener('pagehide', function () {
      autoPause('pagehide');
    });

    window.addEventListener('pageshow', function (event) {
      if (event && event.persisted) autoResume('pagehide');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
