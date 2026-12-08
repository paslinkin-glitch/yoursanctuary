/* Yoursanctuary вЂ” video player module. */
(function () {
  'use strict';

  var FADE_MS = 450;
  var FRAME_SETTLE_MS = 900;
  var FRAME_POLL_MS = 40;
  var FRAME_CALLBACK_MS = 220;
  var READY_TIMEOUT_MS = 550;
  var START_WAIT_MS = 1400;
  var HD_START_WAIT_MS = 3500;
  var WIFI_HD_START_WAIT_MS = 4500;
  var WIFI_HD_STALL_MS = 4500;
  var FALLBACK_WAIT_MS = 4500;
  var START_EXTEND_MS = 1400;
  var MAX_WAIT_EXTENDS = 1;
  var PROGRESS_STALL_MS = 650;
  var MAX_720_RELOADS = 1;
  var WARM_DELAY_MS = 120;
  var HI_RES_WAIT_MS = 15000;
  var HI_RES_SWAP_MS = 260;
  var HI_RES_POLL_MS = 80;
  var HI_RES_EDGE = 2.5;
  var HI_RES_MIN_TALL_PX = 2160;
  var FAST_FRAME_MS = 1600;
  var LOOP_EDGE = 0.65;
  var LOOP_START = 0.04;
  var LOOP_RESTART_AT = 0.02;
  var LOOP_FADE_MS = 550;
  var RETRY_MS = 120;
  var STALL_MS = 2000;

  var current = null;
  var next = null;
  var currentSrc = '';
  var nextSrc = '';
  var currentClip = null;
  var displayedClip = null;
  var nextClip = null;
  var lastPromotedClipId = '';
  var pending = null;
  var pendingSrc = '';
  var promotingSeq = 0;
  var cancelPlayable = null;
  var readyWaiters = [];
  var activeFade = FADE_MS;
  var showSeq = 0;
  var startedSeq = 0;
  var readySeq = 0;
  var endedSeq = 0;
  var playbackRate = 1;
  var initiated = false;
  var warmTimer = 0;
  var cancelPresentation = null;
  var handedOff = [];
  var loopInFlight = false;
  var frozen = false;
  var manualPaused = false;
  var stallTimer = 0;
  var stallSeq = 0;
  var stallSrc = '';
  var stallAt = 0;
  var stallRescue = false;
  var stallPending = null;
  var stallRetries = 0;
  var hiResPending = false;
  var hiResTimer = 0;
  var hiResSwap = 0;
  var hiResSeq = 0;
  var fastLink = false;
  var frameAskedAt = 0;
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
    resumeVideos();
  }

  function resumeVideos() {
    if (isSuspended() || manualPaused || frozen || document.hidden) return;
    applyStallHandover();
    if (pending && pending.paused && (promotingSeq === showSeq || startupReady(pending))) play(pending);
    if (current && current !== pending && current.classList.contains('is-current') && current.paused) play(current);
  }

  var api = {
    ready: false,
    onLoop: null,
    onStart: null,
    onReady: null,
    onError: null,
    onEnd: null,
    init: init,
    warm: warm,
    show: show,
    setRate: setRate,
    pause: pause,
    reset: reset,
    resume: resume,
    freezeForFinale: freezeForFinale,
    active: active,
    duration: duration,
    level: level,
    pickUrl: pickUrl,
    canWarmAudio: canWarmAudio,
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
      type: conn && conn.type ? String(conn.type).toLowerCase() : '',
      effectiveType: conn && conn.effectiveType ? String(conn.effectiveType).toLowerCase() : '',
      downlink: conn ? Number(conn.downlink) : NaN,
      rtt: conn ? Number(conn.rtt) : NaN
    };
  }

  function constrainedLink() {
    var info = connectionInfo();
    if (info.saveData || /^(slow-2g|2g|3g)$/.test(info.effectiveType)) return true;
    if (info.type === 'cellular') return true;
    if (info.type === 'wifi' || info.type === 'ethernet') return false;
    return isMobileDevice() || (isFinite(info.downlink) && info.downlink < 4);
  }

  function preferHDStartup() {
    var info = connectionInfo();
    return !constrainedLink() && !info.saveData && (info.type === 'wifi' || info.type === 'ethernet' ||
      (!/^(slow-2g|2g|3g)$/.test(info.effectiveType) &&
      (!isFinite(info.downlink) || info.downlink >= 2)));
  }

  function pickUrl(clip) {
    if (!clip) return '';
    var info = connectionInfo();
    if (constrainedLink()) {
      return clip.url720 || clip.url1080 || clip.url || '';
    }
    if (clip.url4k && (info.type === 'wifi' || info.type === 'ethernet')) {
      var display = window.screen;
      var pixels = display ? Math.min(display.width, display.height) * (window.devicePixelRatio || 1) : 0;
      if (pixels >= 1200 && info.downlink >= 8 && (!info.rtt || info.rtt <= 160)) return clip.url4k;
    }
    return clip.url1080 || clip.url720 || clip.url || '';
  }

  function fallbackUrl(clip, src) {
    if (!clip) return '';
    if (clip.url2160 && src === clip.url2160 && clip.url1080 && clip.url1080 !== src) return clip.url1080;
    if (clip.url4k && src === clip.url4k && clip.url1080 && clip.url1080 !== src) return clip.url1080;
    return clip.url720 && clip.url720 !== src ? clip.url720 : '';
  }

  function renderedTallPx() {
    var dpr = Number(window.devicePixelRatio) || 1;
    var tall = Math.max(Number(window.innerWidth) || 0, Number(window.innerHeight) || 0);
    return tall * dpr;
  }

  function hiResAllowed(clip) {
    if (!clip || !clip.url2160 || constrainedLink()) return false;
    if (renderedTallPx() < HI_RES_MIN_TALL_PX) return false;
    var info = connectionInfo();
    if (info.saveData) return false;
    if (/^(slow-2g|2g|3g)$/.test(info.effectiveType)) return false;
    if (info.type === 'wifi' || info.type === 'ethernet') return true;
    if (isFinite(info.downlink) && info.downlink >= 9 && (!info.rtt || info.rtt <= 120)) return true;
    return false;
  }

  function noteLinkSpeed() {
    if (fastLink) return;
    if (!current || current.readyState < 2) return;
    if (!constrainedLink() && bufferedEnd(current) - (Number(current.currentTime) || 0) >= 5) fastLink = true;
  }

  function cancelHiRes() {
    if ((hiResPending || hiResSwap) && next && next !== current && next !== pending) {
      try { next.pause(); next.removeAttribute('src'); next.load(); } catch (_) {}
      nextSrc = '';
    }
    window.clearTimeout(hiResTimer);
    window.clearTimeout(hiResSwap);
    hiResTimer = 0;
    hiResSwap = 0;
    hiResPending = false;
    hiResSeq = 0;
  }

  function startHiResUpgrade(clip) {
    if (hiResPending || hiResSwap || nextClip || !hiResAllowed(clip)) return false;
    if (!current || !next || next === current || pending) return false;
    if (document.hidden || isSuspended() || manualPaused || frozen) return false;
    if (currentSrc !== clip.url1080) return false;
    var total = Number(current.duration);
    if (!isFinite(total) || total <= 0) return false;
    if ((Number(current.currentTime) || 0) > total - HI_RES_EDGE) return false;
    var spare = next;
    hiResPending = true;
    hiResSeq = showSeq;
    nextSrc = clip.url2160;
    spare.classList.remove('is-current', 'is-outgoing');
    prepare(spare);
    resetProgress(spare);
    try {
      if (spare.getAttribute('src') !== clip.url2160) {
        spare.setAttribute('src', clip.url2160);
        spare.load();
      }
    } catch (_) {}
    play(spare);
    hiResTimer = window.setTimeout(function () {
      hiResTimer = 0;
      if (hiResPending) finishHiResUpgrade(clip, false);
    }, HI_RES_WAIT_MS);
    whenReady(spare, HI_RES_WAIT_MS).then(function (ready) {
      if (!hiResPending || hiResSeq !== showSeq) return;
      finishHiResUpgrade(clip, Boolean(ready) && spare.readyState >= 2);
    });
    return true;
  }

  function finishHiResUpgrade(clip, ok) {
    window.clearTimeout(hiResTimer);
    hiResTimer = 0;
    var spare = next;
    if (!ok || !hiResPending || hiResSeq !== showSeq || !spare || spare === current || spare.readyState < 2) {
      hiResPending = false;
      nextSrc = '';
      if (spare && spare !== current) {
        try { spare.pause(); } catch (_) {}
      }
      schedulePrewarm(nextClip);
      return;
    }
    hiResPending = false;
    var outgoing = current;
    var seeks = 0;
    var waits = 0;
    function swap() {
      hiResSwap = 0;
      if (hiResSeq !== showSeq || pending || loopInFlight || current !== outgoing || next !== spare) return;
      if (spare.getAttribute('src') !== clip.url2160) return;
      if (seeks === 0) {
        seeks = 1;
        try {
          spare.currentTime = Math.max(0.04, Number(outgoing.currentTime) || 0.04);
          spare.playbackRate = playbackRate;
        } catch (_) {}
        hiResSwap = window.setTimeout(swap, HI_RES_SWAP_MS);
        return;
      }
      if (spare.readyState < 2 || spare.seeking) {
        if (waits < 14) {
          waits += 1;
          hiResSwap = window.setTimeout(swap, HI_RES_POLL_MS);
        }
        return;
      }
      nextSrc = '';
      current = spare;
      next = outgoing;
      currentSrc = clip.url2160;
      handOver(current, outgoing, activeFade);
      play(current);
      notifyStart();
      notifyReady();
      schedulePrewarm(nextClip);
    }
    hiResSwap = window.setTimeout(swap, HI_RES_SWAP_MS);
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
    if (stallTimer && stallSeq === showSeq && stallSrc === currentSrc) return;
    if (constrainedLink() && next && next !== current && !stallRescue && !stallPending && !next.classList.contains('is-outgoing')) {
      window.clearTimeout(warmTimer);
      cancelHiRes();
      nextSrc = '';
      try { next.pause(); next.removeAttribute('src'); next.load(); } catch (_) {}
    }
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
    }, preferHDStartup() && currentClip.url1080 === src ? WIFI_HD_STALL_MS : STALL_MS);
  }

  function rescueStalled(video, seq, src, at) {
    if (stallRescue) return;
    if (seq !== showSeq || video !== current || currentSrc !== src) return;
    if (document.hidden || isSuspended() || manualPaused || frozen) return;
    if (pending || video.paused || !video.classList.contains('is-current')) return;
    if (video.readyState >= 3 && video.currentTime > at + 0.05) return;
    var clip = currentClip;
    var fallback = fallbackUrl(clip, src);
    var target = fallback || (stallRetries < MAX_720_RELOADS ? src : '');
    var spare = next && next !== video ? next : null;
    if (!target) {
      if (typeof api.onError === 'function') {
        try { api.onError(clip); } catch (_) {}
      }
      return;
    }
    if (!spare) return;
    stallRescue = true;
    if (!fallback) stallRetries += 1;
    clearStallWatch();
    window.clearTimeout(warmTimer);
    cancelHiRes();
    nextSrc = target;
    spare.classList.remove('is-outgoing');
    spare.classList.remove('is-current');
    prepare(spare);
    resetProgress(spare);
    try {
      spare.removeAttribute('src');
      spare.load();
    } catch (_) {}
    spare.setAttribute('src', target);
    try { spare.load(); } catch (_) {}
    play(spare);
    whenReady(spare, READY_TIMEOUT_MS * 2).then(function (ready) {
      if (seq !== showSeq || video !== current || currentSrc !== src || pending) return;
      stallRescue = false;
      if (!ready) {
        try { spare.pause(); spare.removeAttribute('src'); spare.load(); } catch (_) {}
        nextSrc = '';
        if (typeof api.onError === 'function') {
          try { api.onError(clip); } catch (_) {}
        }
        return;
      }
      if (manualPaused || document.hidden || isSuspended()) {
        stallPending = { video: video, spare: spare, seq: seq, src: src, fallback: target, at: at };
        return;
      }
      nextSrc = '';
      currentSrc = target;
      current = spare;
      next = video;
      try { spare.currentTime = Math.max(0.04, Number(video.currentTime) || at); } catch (_) {}
      play(spare);
      handOver(spare, video, activeFade);
      notifyStart();
      notifyReady();
      schedulePrewarm(nextClip);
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
    handOver(spare, pendingStall.video, activeFade);
    notifyStart();
    notifyReady();
    schedulePrewarm(nextClip);
    return true;
  }

  function sourceFor(clip) {
    return pickUrl(clip);
  }

  function level() {
    if (current && current.readyState >= 2 && current.videoWidth > 0 && current.videoHeight > 0) {
      var pixels = Math.min(current.videoWidth, current.videoHeight);
      return String(pixels);
    }
    if (currentSrc && currentClip && currentSrc === currentClip.url4k) return '2160';
    if (currentSrc && currentClip && currentSrc === currentClip.url2160) return '2160';
    if (currentSrc && currentClip && currentSrc === currentClip.url720) return '720';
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
    if (!video) return;
    if (video === current && endedSeq === showSeq && !pending) return;
    if (document.hidden || isSuspended() || manualPaused || frozen) return;
    prepare(video);
    video.playbackRate = playbackRate;
    var seq = showSeq;
    var src = video.getAttribute('src');
    var started = null;
    try {
      started = video.play();
    } catch (error) {
      onPlayBlocked(video, error, seq, src);
      return;
    }
    if (started && typeof started.catch === 'function') {
      started.catch(function (error) {
        onPlayBlocked(video, error, seq, src);
      });
    }
  }

  function onPlayBlocked(video, error, seq, src) {
    if (seq !== showSeq || src !== video.getAttribute('src')) return;
    var name = error && error.name ? String(error.name) : '';
    if (name !== 'NotAllowedError' && name !== 'SecurityError') return;
    if (video !== current && video !== pending) return;
    if (pending === video) {
      failPending(showSeq, pendingSrc);
      return;
    }
    if (typeof api.onError === 'function' && currentClip) {
      try { api.onError(currentClip); } catch (_) {}
    }
  }

  function cancelReadyWaiters() {
    readyWaiters.slice().forEach(function (cancel) { cancel(); });
  }

  function whenReady(video, timeout) {
    if (!video) return Promise.resolve(false);
    if (video.readyState >= 2) return Promise.resolve(true);
    var expectedSeq = showSeq;
    var expectedSrc = video.getAttribute('src');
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
        var index = readyWaiters.indexOf(cancel);
        if (index !== -1) readyWaiters.splice(index, 1);
        resolve(value && expectedSeq === showSeq && expectedSrc === video.getAttribute('src'));
      }
      function onReady() {
        if (expectedSeq !== showSeq || expectedSrc !== video.getAttribute('src')) finish(false);
        else if (video.readyState >= 2) finish(true);
      }
      function onError() {
        finish(false);
      }
      function cancel() { finish(false); }
      readyWaiters.push(cancel);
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
    if (!video || !src) return;
    prepare(video);
    var autoplay = !opts || opts.autoplay !== false;
    if (video.getAttribute('src') !== src) {
      try { video.pause(); } catch (_) {}
      video.classList.remove('is-current');
      resetProgress(video);
      video.setAttribute('src', src);
      try {
        video.load();
      } catch (_) {}
    }
    if (autoplay && !constrainedLink()) play(video);
  }

  function bufferedAhead(video) {
    try {
      var at = Number(video.currentTime) || 0;
      for (var i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= at + 0.05 && video.buffered.end(i) >= at) return Math.max(0, video.buffered.end(i) - at);
      }
    } catch (_) {}
    return 0;
  }

  function canWarmAudio() {
    if (!current || pending || stallTimer || stallRescue || stallPending || hiResPending || hiResSwap || manualPaused || frozen || isSuspended() || document.hidden) return false;
    if (!constrainedLink()) return true;
    // On cellular, reserve bandwidth for playback and the next video.
    return false;
  }

  function startupReady(video) {
    if (!video || video.readyState < 2) return false;
    if (!constrainedLink()) return true;
    var remaining = Math.max(0, (Number(video.duration) || Infinity) - (Number(video.currentTime) || 0));
    return video.readyState >= 4 || (video.readyState >= 3 && bufferedAhead(video) + 0.05 >= Math.min(2, remaining));
  }

  function bufferedEnd(video) {
    try {
      if (video && video.buffered && video.buffered.length > 0) {
        return Number(video.buffered.end(video.buffered.length - 1)) || 0;
      }
    } catch (_) {}
    return 0;
  }

  function resetProgress(video) {
    if (!video) return;
    video.__bufferedEnd = 0;
    video.__progressAt = 0;
  }

  function progressState(video) {
    var now = Date.now();
    var end = bufferedEnd(video);
    var lastEnd = Number(video.__bufferedEnd) || 0;
    if (end > lastEnd + 0.001) {
      video.__bufferedEnd = end;
      video.__progressAt = now;
    }
    var lastAt = Number(video.__progressAt) || 0;
    return {
      buffered: end,
      since: lastAt ? now - lastAt : Infinity,
      moving: Boolean(lastAt) && now - lastAt < PROGRESS_STALL_MS
    };
  }

  function whenPlayable(video, timeout) {
    if (cancelPlayable) cancelPlayable();
    if (!video) return Promise.resolve(false);
    if (startupReady(video)) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var settled = false;
      var timer = 0;
      var poll = 0;
      function cancel() { finish(false); }
      cancelPlayable = cancel;
      function finish(value) {
        if (settled) return;
        settled = true;
        if (cancelPlayable === cancel) cancelPlayable = null;
        window.clearTimeout(timer);
        window.clearTimeout(poll);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('progress', onProgress);
        video.removeEventListener('error', onError);
        resolve(value);
      }
      function onReady() {
        if (startupReady(video)) finish(true);
      }
      function onProgress() {
        progressState(video);
      }
      function onError() {
        finish(false);
      }
      function check() {
        poll = 0;
        if (settled) return;
        if (startupReady(video)) {
          finish(true);
          return;
        }
        if (video.error) {
          finish(false);
          return;
        }
        poll = window.setTimeout(check, 140);
      }
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('progress', onProgress);
      video.addEventListener('error', onError);
      timer = window.setTimeout(function () {
        finish(startupReady(video));
      }, Math.max(0, numberOr(timeout, START_WAIT_MS)));
      check();
    });
  }

  function numberOr(value, fallback) {
    var number = Number(value);
    return isFinite(number) && number > 0 ? number : fallback;
  }

  function reducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function atFrame(video, targetTime) {
    if (!video || video.readyState < 2 || video.seeking) return false;
    var target = Number(targetTime);
    if (!isFinite(target) || target < 0) return true;
    return (Number(video.currentTime) || 0) >= target - 0.05;
  }

  function atEnd(video) {
    if (!video) return false;
    var total = Number(video.duration);
    return Boolean(video.ended) ||
      (isFinite(total) && total > 0 && (Number(video.currentTime) || 0) >= total - 0.15);
  }

  function whenFramePresented(video, seq, src, targetTime) {
    if (cancelPresentation) cancelPresentation();
    if (!video) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var settled = false;
      var hardTimer = 0;
      var frameTimer = 0;
      var pollTimer = 0;
      var frameRequest = 0;
      var hasFrameCallback = typeof video.requestVideoFrameCallback === 'function';
      function cancel() { finish(false); }
      cancelPresentation = cancel;

      function current() {
        return seq === showSeq && pending === video && pendingSrc === src;
      }

      function cancelFrame() {
        if (!frameRequest || !hasFrameCallback || typeof video.cancelVideoFrameCallback !== 'function') return;
        try { video.cancelVideoFrameCallback(frameRequest); } catch (_) {}
        frameRequest = 0;
      }

      function finish(value) {
        if (settled) return;
        settled = true;
        if (cancelPresentation === cancel) cancelPresentation = null;
        window.clearTimeout(hardTimer);
        window.clearTimeout(frameTimer);
        window.clearTimeout(pollTimer);
        cancelFrame();
        video.removeEventListener('seeked', check);
        video.removeEventListener('loadeddata', check);
        video.removeEventListener('canplay', check);
        video.removeEventListener('error', onError);
        resolve(Boolean(value));
      }

      function onError() {
        finish(false);
      }

      function present() {
        frameTimer = 0;
        if (settled) return;
        if (!current()) {
          finish(false);
          return;
        }
        if (!atFrame(video, targetTime)) {
          pollTimer = window.setTimeout(check, FRAME_POLL_MS);
          return;
        }
        finish(true);
      }

      function callbackFrame() {
        frameRequest = 0;
        present();
      }

      function check() {
        pollTimer = 0;
        if (settled) return;
        if (!current()) {
          finish(false);
          return;
        }
        if (!atFrame(video, targetTime)) {
          pollTimer = window.setTimeout(check, FRAME_POLL_MS);
          return;
        }
        if (frameRequest) return;
        if (!hasFrameCallback) {
          finish(true);
          return;
        }
        try {
          frameRequest = video.requestVideoFrameCallback(callbackFrame);
          frameTimer = window.setTimeout(present, FRAME_CALLBACK_MS);
        } catch (_) {
          finish(true);
        }
      }

      video.addEventListener('seeked', check);
      video.addEventListener('loadeddata', check);
      video.addEventListener('canplay', check);
      video.addEventListener('error', onError);
      hardTimer = window.setTimeout(function () {
        finish(current() && atFrame(video, targetTime));
      }, constrainedLink() ? 4000 : (Number(targetTime) > 0 ? FRAME_SETTLE_MS * 2 : FRAME_SETTLE_MS));
      check();
    });
  }

  function visibleOther(target) {
    var other = target === current ? next : current;
    if (!other || other === target) return null;
    if (!other.classList.contains('is-current') && !other.classList.contains('is-outgoing')) return null;
    return other;
  }

  function sceneGrade(clip) {
    if (!clip) return 'neutral';
    if (clip.palette === 'night' || clip.palette === 'cold') return clip.palette;
    if (clip.stage === 'threshold' || clip.soundCategory === 'fog') return 'mist';
    if (clip.stage === 'entry' || clip.stage === 'shadow' || clip.stage === 'trickster_abyss') return 'shadow';
    if (clip.stage === 'awakening') return 'warm';
    if (clip.stage === 'horizon' || clip.stage === 'calm') return 'open';
    return 'neutral';
  }

  function handOver(target, outgoing, fade) {
    if (!target || target.readyState < 2 || target.seeking) return;
    target.dataset.grade = sceneGrade(currentClip);
    target.loop = false;
    // Hard cut only after the incoming frame is ready.
    var duration = 0;
    activeFade = duration;
    if (target.style) target.style.setProperty('--fade-ms', duration + 'ms');
    if (outgoing && outgoing !== target && outgoing.style) {
      outgoing.style.setProperty('--fade-ms', duration + 'ms');
    }
    if (outgoing && outgoing !== target) {
      outgoing.classList.remove('is-current');
      outgoing.classList.remove('is-outgoing');
      try { outgoing.pause(); } catch (_) {}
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
      if (pending === video) return;
      if (next === video && nextSrc && video.getAttribute('src') === nextSrc) return;
      video.classList.remove('is-outgoing');
      try { video.pause(); } catch (_) {}
    }, Math.max(0, delay));
    handedOff.push(timer);
  }

  function clearPauseTimers() {
    for (var i = 0; i < handedOff.length; i += 1) window.clearTimeout(handedOff[i]);
    handedOff = [];
  }

  function notifyStart() {
    if (pending || !current || current.paused) return;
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
    if (pending || !current || current.readyState < 2) return;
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

  function notifyEnd() {
    if (!currentClip || endedSeq === showSeq) return;
    if (!current || current.readyState < 2) return;
    if (current.getAttribute('src') !== currentSrc) return;
    if (!current.classList.contains('is-current')) return;
    endedSeq = showSeq;
    if (typeof api.onEnd === 'function') {
      try { api.onEnd(currentClip); } catch (_) {}
    }
  }

  function startTimeFor(clip) {
    var value = Number(clip && clip.startAt);
    return isFinite(value) && value > 0 ? value : 0;
  }

  function holdAtEnd(clip) {
    return Boolean(clip && clip.holdEnd);
  }

  function restartSameSlot(video) {
    if (!video) return;
    var startAt = startTimeFor(currentClip);
    try { video.currentTime = startAt || LOOP_START; } catch (_) {}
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
    if (nextClip && sourceFor(nextClip) !== src) {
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
        schedulePrewarm(nextClip);
        return;
      }
      try { second.currentTime = startTimeFor(clip) || LOOP_RESTART_AT; } catch (_) {}
      play(second);
      var outgoing = video;
      current = second;
      next = outgoing;
      currentSrc = src;
      nextSrc = '';
      handOver(current, outgoing, LOOP_FADE_MS);
      loopInFlight = false;
      schedulePrewarm(nextClip);
      notifyLoop();
    });
  }

  function schedulePrewarm(clip) {
    window.clearTimeout(warmTimer);
    warmTimer = window.setTimeout(function () {
      noteLinkSpeed();
      if (startHiResUpgrade(currentClip)) return;
      if (clip) prewarm(clip);
    }, WARM_DELAY_MS);
  }

  function prewarm(clip) {
    if (document.hidden || manualPaused || frozen || isSuspended() || clip !== nextClip) return;
    if (hiResPending || hiResSwap || stallTimer || stallRescue || stallPending) return;
    if (!current || !next || next === current || pending) return;
    if (!clip) return;
    if (constrainedLink()) {
      var remaining = Math.max(0, (Number(current.duration) || Infinity) - (Number(current.currentTime) || 0));
      var ahead = bufferedAhead(current);
      if (!current.ended && (current.readyState < 3 || ahead + 0.05 < Math.min(2.5, remaining))) {
        window.clearTimeout(warmTimer);
        warmTimer = window.setTimeout(function () { prewarm(clip); }, 200);
        return;
      }
    }
    if (!(current.readyState >= 3 || (!current.paused && current.readyState >= 2))) {
      warmTimer = window.setTimeout(function () { prewarm(clip); }, 200);
      return;
    }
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
    var failed = pending;
    pending = null;
    if (failed && failed !== current) { try { failed.pause(); failed.removeAttribute('src'); failed.load(); } catch (_) {} }
    pendingSrc = '';
    nextSrc = '';
    if (typeof api.onError === 'function') {
      try { api.onError(clip); } catch (_) {}
    }
  }

  function attemptLoad(video, seq, src, fade, phase, tries) {
    if (seq !== showSeq || pending !== video || pendingSrc !== src) return;
    var lowQuality = currentClip && src === currentClip.url720;
    var wait = lowQuality ? FALLBACK_WAIT_MS : (tries === 0 ? (preferHDStartup() ? (/^p02-0[123]$/.test(currentClip.id) ? WIFI_HD_START_WAIT_MS : HD_START_WAIT_MS) : START_WAIT_MS) : START_EXTEND_MS);
    whenPlayable(video, wait).then(function (ready) {
      if (seq !== showSeq || pending !== video || pendingSrc !== src) return;
      if (ready) {
        promote(video, seq, src, fade);
        return;
      }
      var progress = progressState(video);
      if (!video.error && progress.moving && tries < MAX_WAIT_EXTENDS) {
        attemptLoad(video, seq, src, fade, phase, tries + 1);
        return;
      }
      var fallback = phase === 'primary' ? fallbackUrl(currentClip, src) : '';
      if (fallback) {
        loadFallback(video, seq, fallback, fade);
        return;
      }
      if (stallRetries < MAX_720_RELOADS) {
        stallRetries += 1;
        forceReload(video, src);
        attemptLoad(video, seq, src, fade, 'retry', 0);
        return;
      }
      failPending(seq, src);
    });
  }

  function forceReload(video, src) {
    if (!video) return;
    resetProgress(video);
    try { video.pause(); } catch (_) {}
    try {
      video.removeAttribute('src');
      video.load();
    } catch (_) {}
    try {
      video.setAttribute('src', src);
      video.load();
    } catch (_) {}
    if (!constrainedLink() || video !== pending) play(video);
  }

  function loadFallback(video, seq, url, fade) {
    if (seq !== showSeq || pending !== video) return;
    pendingSrc = url;
    nextSrc = url;
    resetProgress(video);
    try {
      video.pause();
    } catch (_) {}
    try {
      video.setAttribute('src', url);
      video.load();
    } catch (_) {}
    if (!constrainedLink()) play(video);
    attemptLoad(video, seq, url, fade, 'fallback', 0);
  }

  function promote(incoming, seq, src, fade) {
    if (seq !== showSeq || pending !== incoming || pendingSrc !== src) return;
    if (promotingSeq === seq) return;
    promotingSeq = seq;
    var startAt = startTimeFor(currentClip);
    if (currentClip && (lastPromotedClipId !== currentClip.id || atEnd(incoming)) && incoming.currentTime > 0.05) {
      try { incoming.currentTime = 0; } catch (_) {}
    }
    if (startAt) {
      try { incoming.currentTime = startAt; } catch (_) {}
    }
    play(incoming);
    whenFramePresented(incoming, seq, src, startAt).then(function (presented) {
      if (promotingSeq === seq) promotingSeq = 0;
      if (!presented) {
        if (seq === showSeq && pending === incoming && pendingSrc === src) failPending(seq, src);
        return;
      }
      if (seq !== showSeq || pending !== incoming || pendingSrc !== src) return;
      var outgoing = current === incoming ? next : current;
      var visible = visibleOther(incoming);
      pending = null;
      pendingSrc = '';
      current = incoming;
      next = outgoing;
      currentSrc = src;
      nextSrc = '';
      displayedClip = currentClip;
      if (currentClip) lastPromotedClipId = currentClip.id;
      handOver(current, visible, fade);
      play(current);
      if (!constrainedLink() && !fastLink && frameAskedAt && Date.now() - frameAskedAt <= FAST_FRAME_MS) fastLink = true;
      notifyStart();
      notifyReady();
      schedulePrewarm(nextClip);
    });
  }

  function mediaReady(video) {
    if (!video || video.readyState < 2) return;
    var src = video.getAttribute('src') || '';
    if (pending === video) {
      if (pendingSrc && src === pendingSrc && startupReady(video)) promote(video, showSeq, pendingSrc, activeFade);
      return;
    }
    if (pending) return;
    if (video !== current || !currentSrc || src !== currentSrc) return;
    if (video.classList.contains('is-current')) return;
    handOver(video, visibleOther(video), activeFade);
    play(video);
    notifyStart();
    notifyReady();
    schedulePrewarm(nextClip);
  }

  function bind(video) {
    if (!video || video.dataset.sanctuaryBound === '1') return;
    video.dataset.sanctuaryBound = '1';
    prepare(video);

    video.addEventListener('loadeddata', function () { mediaReady(video); });
    video.addEventListener('canplay', function () { mediaReady(video); });
    video.addEventListener('playing', function () {
      if (pending) {
        mediaReady(video);
        return;
      }
      if (video === current) {
        clearStallWatch();
        if (!video.classList.contains('is-current')) handOver(video, visibleOther(video), activeFade);
        notifyStart();
        notifyReady();
        schedulePrewarm(nextClip);
        return;
      }
      mediaReady(video);
    });

    video.addEventListener('waiting', function () { armStallWatch(video); });
    video.addEventListener('stalled', function () { armStallWatch(video); });
    video.addEventListener('pause', function () {
      if (video === current) clearStallWatch();
    });

    function finishClip() {
      if (video !== current || !currentClip || endedSeq === showSeq) return;
      if (pending) {
        if (pending !== video && displayedClip && !holdAtEnd(displayedClip) && !frozen && !manualPaused && !isSuspended() && !document.hidden) {
          try { video.currentTime = startTimeFor(displayedClip) || LOOP_START; } catch (_) {}
          play(video);
        }
        return;
      }
      if (frozen || manualPaused || isSuspended() || document.hidden) return;
      cancelHiRes();
      clearStallWatch();
      if (!holdAtEnd(currentClip)) {
        restartSameSlot(video);
        return;
      }
      try {
        video.pause();
        if (video.duration > 0) video.currentTime = Math.max(0, video.duration - 0.05);
      } catch (_) {}
      notifyEnd();
    }
    video.addEventListener('ended', function () { finishClip(); });
    video.addEventListener('timeupdate', function () {
      if (video === current && stallTimer && video.currentTime > stallAt + 0.2) {
        clearStallWatch();
        schedulePrewarm(nextClip);
      }
      if (video !== current || !currentClip || pending || frozen) return;
      var total = video.duration;
      if (isFinite(total) && total > 0 && video.currentTime >= total - 0.05) finishClip();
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
    stallRetries = 0;
    cancelHiRes();
    promotingSeq = 0;
    frozen = false;
    manualPaused = false;
    var fade = opts && Number(opts.fadeMs);
    if (!isFinite(fade) || fade <= 0) fade = FADE_MS;
    activeFade = fade;
    var src = sourceFor(clip);
    if (!src) return false;

    var seq = ++showSeq;
    cancelReadyWaiters();
    clearPauseTimers();
    if (cancelPresentation) cancelPresentation();
    frameAskedAt = Date.now();
    if (cancelPlayable) cancelPlayable();
    window.clearTimeout(warmTimer);
    currentClip = clip;
    nextClip = following && following !== clip ? following : null;

    if (opts && opts.retry) {
      var spare = next && next !== current ? next : current;
      pending = spare;
      pendingSrc = src;
      nextSrc = src;
      spare.classList.remove('is-current', 'is-outgoing');
      resetProgress(spare);
      try {
        spare.removeAttribute('src');
        spare.load();
      } catch (_) {}
      try {
        spare.setAttribute('src', src);
        spare.load();
      } catch (_) {}
      if (!constrainedLink()) play(spare);
      attemptLoad(spare, seq, src, fade, 'primary', 0);
      return true;
    }

    if (currentSrc === src && current.getAttribute('src') === src) {
      var startAt = startTimeFor(clip);
      var mustPresent = !current.classList.contains('is-current') ||
        current.seeking || atEnd(current) || !atFrame(current, startAt) ||
        (current.readyState >= 2 && lastPromotedClipId && lastPromotedClipId !== clip.id);
      pending = mustPresent ? current : null;
      pendingSrc = mustPresent ? src : '';
      if (mustPresent) {
        attemptLoad(current, seq, src, fade, 'primary', 0);
      } else {
        displayedClip = clip;
        if (next && next !== current && nextSrc && (!nextClip || nextSrc !== sourceFor(nextClip))) {
          try { next.pause(); next.removeAttribute('src'); next.load(); } catch (_) {}
          nextSrc = '';
        }
        play(current);
        notifyStart();
        notifyReady();
        schedulePrewarm(nextClip);
      }
      return true;
    }

    if (nextSrc === src && next.getAttribute('src') === src) {
      pending = next;
      pendingSrc = src;
      if (startupReady(next)) {
        promote(next, seq, src, fade);
      } else {
        attemptLoad(next, seq, src, fade, 'primary', 0);
      }
      return true;
    }

    var incoming = next;
    clearPauseTimers();
    try { incoming.pause(); } catch (_) {}
    pending = incoming;
    pendingSrc = src;
    nextSrc = src;
    if (incoming.classList.contains('is-outgoing')) {
      incoming.classList.remove('is-outgoing');
    }
    incoming.classList.remove('is-current');
    resetProgress(incoming);
    loadInto(incoming, clip, { autoplay: true });
    attemptLoad(incoming, seq, src, fade, 'primary', 0);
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

  function reset() {
    ++showSeq;
    cancelHiRes();
    freezeForFinale();
    currentClip = nextClip = displayedClip = null;
    currentSrc = nextSrc = lastPromotedClipId = '';
    [current, next].forEach(function (video) {
      if (!video) return;
      video.classList.remove('is-current', 'is-outgoing');
      delete video.dataset.grade;
      if (!video.getAttribute('src')) return;
      video.removeAttribute('src');
      try { video.load(); } catch (_) {}
    });
  }

  function resume() {
    manualPaused = false;
    resumeVideos();
  }

  function freezeForFinale() {
    manualPaused = true;
    clearStallWatch();
    cancelHiRes();
    stallRescue = false;
    stallPending = null;
    window.clearTimeout(warmTimer);
    clearPauseTimers();
    pending = null;
    pendingSrc = '';
    if (cancelPlayable) cancelPlayable();
    if (cancelPresentation) cancelPresentation();
    promotingSeq = 0;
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
      hiRes: hiResPending,
      videoWidth: current ? current.videoWidth || 0 : 0,
      videoHeight: current ? current.videoHeight || 0 : 0,
      reduced: reducedMotion(),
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

