/* Yoursanctuary — video player module. */
const RAW_TEST_MODE = false;
window.RAW_TEST_MODE = RAW_TEST_MODE;
(function () {
  'use strict';

  /* Two slots only. The visible slot is never reloaded during a swipe: every
     request is prepared in the spare slot and takes the screen in one cut. */

  var FADE_MS = 450;
  var MOBILE_FADE_MS = 100;
  var FAST_TEMPO_MS = 300;
  var FAST_TEMPO_QUIET_MS = 600;
  var MOBILE_PREWARM_QUIET_MS = 500;
  var MOBILE_PREWARM_EDGE_S = 2;
  /* A deliberate forward drag may prime the one catalogue frame ahead before
     the idle 500 ms window. Set to false to restore the old handheld policy. */
  var MOBILE_DRAG_INTENT = true;
  var FRAME_SETTLE_MS = 900;
  var FRAME_POLL_MS = 40;
  var READY_TIMEOUT_MS = 550;
  var START_WAIT_MS = 1400;
  var HD_START_WAIT_MS = 3500;
  var WIFI_HD_START_WAIT_MS = 4500;
  var FALLBACK_WAIT_MS = 4200;
  var START_EXTEND_MS = 1400;
  var MAX_WAIT_EXTENDS = 2;
  var PROGRESS_STALL_MS = 650;
  var MAX_720_RELOADS = 2;
  var WARM_DELAY_MS = 120;
  var PREWARM_QUIET_MS = 320;
  var PREWARM_RETRY_MS = 240;
  var PREWARM_AHEAD_S = 2;
  var MIN_AHEAD_S = 0.6;
  var HI_RES_WAIT_MS = 15000;
  var HI_RES_SWAP_MS = 260;
  var HI_RES_POLL_MS = 80;
  var HI_RES_EDGE = 2.5;
  var HI_RES_MIN_TALL_PX = 2160;
  var FAST_FRAME_MS = 1600;
  var LOOP_START = 0.04;
  var LOOP_RESTART_AT = 0.02;
  var LOOP_FADE_MS = 550;
  var LOOP_DIM_S = 0.45;
  var LOOP_DIM_MIN_MS = 160;
  var LOOP_LIGHT_MS = 300;
  var LOOP_SEAM_HOLD_MS = 450;
  /* The loop crossfade keeps the next pass on its own hidden layer, so the
     visible slot and the swipe spare are never rewritten. The ghost is armed
     well before the seam and starts at 0 exactly FADE_S before the end. */
  var LOOP_XFADE_S = 0.5;
  var LOOP_XFADE_MIN_S = 0.25;
  var LOOP_XFADE_ARM_S = 1.8;
  var LOOP_XFADE_QUIET_MS = 450;
  var LOOP_XFADE_POINTER_MS = 120;
  var LOOP_XFADE_PREALIGN_MS = 220;
  var LOOP_XFADE_POLL_MS = 40;
  var LOOP_XFADE_MAX_HANDBACK_MS = 1500;
  var RETRY_MS = 120;
  var WIFI_HD_STALL_MS = 4500;
  var STALL_MS = 2000;
  var STALL_QUIET_MS = 700;

  /* Event storm: a swipe may start a new pipeline at most once per window, and
     a sustained burst is coalesced to the last requested frame. The engine is
     never asked to rebuild the spare decoder faster than it can settle. */
  var SWIPE_LOCK_MS = 180;
  var STORM_LOCK_MS = 280;
  var STORM_WINDOW_MS = 900;
  var STORM_BURST = 4;
  var STORM_QUIET_MS = 520;
  var SETTLE_FRAME_MS = 16;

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
  var pendingAt = 0;
  var promotingSeq = 0;
  var cancelPlayable = null;
  var cancelPresentation = null;
  var readyWaiters = [];
  var activeFade = FADE_MS;
  var rawFate = false;
  var showSeq = 0;
  var startedSeq = 0;
  var readySeq = 0;
  var endedSeq = 0;
  var playbackRate = 1;
  var initiated = false;
  var warmTimer = 0;
  var handedOff = [];
  var loopInFlight = false;
  var loopVeil = null;
  var loopVeilRead = false;
  var loopDimArmed = false;
  var loopSeamToken = 0;
  var loopSeamTimer = 0;
  var loopSeamOff = null;
  var loopReported = false;
  var loopGhost = null;
  var loopGhostRead = false;
  var loopXfadeStartTimer = 0;
  var loopXfadeTimer = 0;
  var loopXfadePrealignTimer = 0;
  var loopXfadeHandbackTimer = 0;
  var loopXfadeActive = false;
  var loopXfadeHandback = false;
  var loopXfadeToken = 0;
  var loopXfadeHandbackAt = 0;
  var loopXfadeResyncAt = 0;
  var loopPointerDown = false;
  var loopPointerAt = 0;
  var loopPointerIds = {};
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
  var mobileHDDecode = false;
  var mobileHDBlockedUntil = 0;
  var MOBILE_HD_COOLDOWN_MS = 60000;
  var frameAskedAt = 0;
  var lastShowAt = 0;
  var lastRequestAt = 0;
  var rapidTempo = false;
  var rapidTempoTimer = 0;
  var loads = 0;
  var cuts = 0;
  var lastStartAt = 0;
  var lastTransitionMs = 0;
  var outgoingUntil = 0;
  var deferTimer = 0;
  var deferredShow = null;
  var stormActive = false;
  var stormQuietTimer = 0;
  var showTimes = [];
  var warmWanted = false;
  var warmClip = null;
  var intentClip = null;
  var previousClip = null;
  var travel = 'forward';
  var resets = 0;
  var frameGuard = 0;
  var frameGuardKind = '';
  var heldShows = 0;
  var coalescedShows = 0;
  var slotKills = 0;
  var suspended = { hidden: false, blur: false, pagehide: false };

  function isSuspended() {
    return suspended.hidden || suspended.blur || suspended.pagehide;
  }

  function pauseVideos() {
    stopProgressWatch();
    clearStallWatch();
    cancelLoopCrossfade(false);
    clearLoopSeam(false);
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
    if (deferredShow && !deferTimer) deferTimer = window.setTimeout(flushDeferred, SETTLE_FRAME_MS);
    applyStallHandover();
    watchProgress();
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
    intend: intend,
    abandonIntent: abandonIntent,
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
    snapshot: snapshot,
    stats: stats,
    enforceSlots: reapSurplusSlots
  };
  window.SanctuaryPlayer = api;
  probeMobileHD();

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

  /* HD selection is independent of the handheld's existing decoder-slot,
     crossfade, swipe and prewarm limits. Only the source URL may change. */
  function probeMobileHD() {
    if (!isMobileDevice()) return;
    try {
      var decoder = navigator.mediaCapabilities;
      if (!decoder || typeof decoder.decodingInfo !== 'function') return;
      Promise.resolve(decoder.decodingInfo({
        type: 'file',
        video: { contentType: 'video/mp4; codecs="avc1.64002a"', width: 1080,
          height: 1920, bitrate: 8000000, framerate: 30 }
      })).then(function (result) {
        mobileHDDecode = Boolean(result && result.supported && result.smooth && result.powerEfficient);
      }, function () { mobileHDDecode = false; });
    } catch (_) { mobileHDDecode = false; }
  }

  function mobileHDAllowed(info) {
    if (!mobileHDDecode || Date.now() < mobileHDBlockedUntil) return false;
    if (info.saveData || info.type === 'cellular') return false;
    if (/^(slow-2g|2g|3g)$/.test(info.effectiveType)) return false;
    if (!isFinite(info.downlink) || info.downlink < 8) return false;
    if (isFinite(info.rtt) && info.rtt > 150) return false;
    return info.type === 'wifi' || info.type === 'ethernet' || info.effectiveType === '4g';
  }

  function constrainedLink() {
    /* Keep the handset decoder-slot and background-work limits unchanged;
       mobileHDAllowed selects only the source resolution. */
    if (isMobileDevice()) return true;
    var info = connectionInfo();
    if (info.saveData) return true;
    if (info.type === 'cellular') return true;
    if (info.type === 'wifi' || info.type === 'ethernet') return false;
    return /^(slow-2g|2g|3g)$/.test(info.effectiveType);
  }

  /* Background work is a Wi-Fi luxury. On a phone radio every byte taken by a
     spare slot is a byte missing from the frame on screen. */
  function backgroundLoadAllowed() {
    return !constrainedLink();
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
    if (isMobileDevice() && mobileHDAllowed(info)) {
      return clip.url1080 || clip.url720 || clip.url || '';
    }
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
    if (clip.url720 && clip.url720 !== src) {
      if (isMobileDevice() && src === clip.url1080) mobileHDBlockedUntil = Date.now() + MOBILE_HD_COOLDOWN_MS;
      return clip.url720;
    }
    return '';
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
      releaseSlot(next);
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
    if (stormActive) return false;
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
    prepare(spare);
    loadSource(spare, clip.url2160);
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

  // A decoder can stop advancing without firing waiting/stalled. Sample
  // independently so normal playback never reserves the prewarm slot.
  var progressTimer = 0;
  function stopProgressWatch() {
    window.clearTimeout(progressTimer);
    progressTimer = 0;
  }

  function watchProgress() {
    stopProgressWatch();
    if (!current || !currentClip || pending || manualPaused || frozen || document.hidden || isSuspended()) return;
    var video = current;
    var seq = showSeq;
    var src = currentSrc;
    var position = video.currentTime;
    var since = Date.now();
    function sample() {
      progressTimer = 0;
      if (seq !== showSeq || pending || manualPaused || frozen || document.hidden || isSuspended()) return;
      if (video !== current || src !== currentSrc) return watchProgress();
      if (video.paused || video.ended || !video.classList.contains('is-current')) return;
      var now = Date.now();
      if (video.currentTime !== position || stallTimer || stallRescue || stallPending ||
          loopInFlight || loopXfadeActive || loopXfadeHandback || hiResSwap || hiResPending) {
        position = video.currentTime;
        since = now;
      } else if (now - since >= 3000) {
        since = now;
        clearLoopSeam(false);
        rescueStalled(video, seq, src, position);
        return;
      }
      progressTimer = window.setTimeout(sample, 750);
    }
    progressTimer = window.setTimeout(sample, 750);
  }

  function clearStallWatch() {
    window.clearTimeout(stallTimer);
    stallTimer = 0;
    stallSeq = 0;
    stallSrc = '';
    stallAt = 0;
  }

  /* A stall is watched, never sabotaged: the prepared spare slot is left alone
     so the next swipe keeps its warm start. */
  function armStallWatch(video) {
    if (!video || video !== current || pending || loopInFlight) return;
    if (loopXfadeActive || loopXfadeHandback) return;
    if (!video.classList.contains('is-current')) return;
    if (document.hidden || isSuspended() || manualPaused || frozen) return;
    if (video.paused || !currentClip || !currentSrc) return;
    if (stallTimer && stallSeq === showSeq && stallSrc === currentSrc) return;
    clearStallWatch();
    stallSeq = showSeq;
    stallSrc = currentSrc;
    stallAt = Number(video.currentTime) || 0;
    var seq = stallSeq;
    var src = stallSrc;
    var at = stallAt;
    var grace = preferHDStartup() && currentClip && currentClip.url1080 === src ? WIFI_HD_STALL_MS : STALL_MS;
    stallTimer = window.setTimeout(function () {
      stallTimer = 0;
      clearLoopSeam(false);
      rescueStalled(video, seq, src, at);
    }, grace);
  }

  function rescueStalled(video, seq, src, at) {
    if (stallRescue) return;
    if (seq !== showSeq || video !== current || currentSrc !== src) return;
    if (document.hidden || isSuspended() || manualPaused || frozen) return;
    if (pending || video.paused || !video.classList.contains('is-current')) return;
    if (video.readyState >= 3 && video.currentTime > at + 0.05) return;
    /* A swipe owns the pipeline for a moment: wait instead of fighting it. */
    if (Date.now() - lastShowAt < STALL_QUIET_MS) {
      armStallWatch(video);
      return;
    }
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
    if (!fallback) stallRetries += 1;
    stopProgressWatch();
    stallRescue = true;
    clearStallWatch();
    window.clearTimeout(warmTimer);
    cancelHiRes();
    nextSrc = target;
    prepare(spare);
    loadSource(spare, target);
    play(spare);
    whenReady(spare, READY_TIMEOUT_MS * 2).then(function (ready) {
      if (seq !== showSeq || video !== current || currentSrc !== src || pending) return;
      stallRescue = false;
      // If playback recovered during the download, keep the original.
      if (!video.paused && Math.abs(video.currentTime - at) > 0.05) {
        releaseSlot(spare);
        nextSrc = '';
        watchProgress();
        schedulePrewarm(nextClip);
        return;
      }
      if (!ready) {
        releaseSlot(spare);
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

  function setPoster(video, poster) {
    if (!video) return;
    if (poster) {
      video.setAttribute('poster', poster);
    } else if (video.getAttribute('poster')) {
      video.removeAttribute('poster');
    }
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

  /* One teardown, one load. A slot that already carries the requested source
     keeps its decoded pipeline, which is what makes a prepared swipe a cut. */
  function loadSource(video, src, force) {
    if (!video || !src) return false;
    if (!force && video.getAttribute('src') === src) return false;
    loads += 1;
    try { video.pause(); } catch (_) {}
    resetProgress(video);
    if (video.getAttribute('src') !== src) {
      video.setAttribute('src', src);
    }
    try { video.load(); } catch (_) {}
    return true;
  }

  function releaseSlot(video) {
    if (!video) return;
    try { video.pause(); } catch (_) {}
    video.classList.remove('is-current', 'is-outgoing');
    resetProgress(video);
    if (!video.getAttribute('src')) return;
    try {
      video.removeAttribute('src');
      video.load();
    } catch (_) {}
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

  /* A frame may take the screen as soon as it can be decoded. Waiting for a
     full buffer is what makes a phone swipe feel frozen. */
  function startupReady(video) {
    if (!video || video.readyState < 2) return false;
    if (video.readyState >= 4) return true;
    var ahead = bufferedAhead(video);
    if (ahead >= MIN_AHEAD_S) return true;
    var total = Number(video.duration);
    if (isFinite(total) && total > 0 && (Number(video.currentTime) || 0) + ahead >= total - 0.05) return true;
    return video.readyState >= 3 && !constrainedLink();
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
      var paintTimer = 0;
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
        window.clearTimeout(paintTimer);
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

      /* A ready decoder is not yet a painted frame. Wait for the compositor
         before the slots trade places, so the outgoing picture is never
         replaced by the bare stage. */
      function waitPaint(callback, paints) {
        var left = Math.max(1, Number(paints) || 1);
        function next() {
          if (settled) return;
          if (typeof window.requestAnimationFrame === 'function') {
            window.requestAnimationFrame(function () {
              if (settled) return;
              left -= 1;
              if (left <= 0) callback(); else next();
            });
            return;
          }
          paintTimer = window.setTimeout(function () {
            paintTimer = 0;
            if (settled) return;
            left -= 1;
            if (left <= 0) callback(); else next();
          }, SETTLE_FRAME_MS);
        }
        next();
      }

      function presented() {
        frameRequest = 0;
        if (!current()) { finish(false); return; }
        finish(true);
      }

      function requestFrame() {
        if (frameRequest) return;
        try {
          frameRequest = video.requestVideoFrameCallback(presented);
        } catch (_) {
          frameRequest = 0;
          waitPaint(function () { finish(true); }, 2);
        }
      }

      function check() {
        pollTimer = 0;
        if (settled) return;
        if (!current()) { finish(false); return; }
        if (!atFrame(video, targetTime)) {
          pollTimer = window.setTimeout(check, FRAME_POLL_MS);
          return;
        }
        if (!hasFrameCallback) {
          waitPaint(function () { finish(true); });
          return;
        }
        requestFrame();
      }

      video.addEventListener('seeked', check);
      video.addEventListener('loadeddata', check);
      video.addEventListener('canplay', check);
      video.addEventListener('error', onError);
      hardTimer = window.setTimeout(function () {
        /* Last resort: the playhead really reached the frame but the callback
           never came. Give the compositor two paints before the handoff. */
        if (!current() || !atFrame(video, targetTime)) { finish(false); return; }
        waitPaint(function () { finish(true); }, 2);
      }, Number(targetTime) > 0 ? FRAME_SETTLE_MS * 3 : FRAME_SETTLE_MS * 2);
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

  /* One frame replaces another, but never before the new one is on the
     compositor: the outgoing slot stays visible under the incoming one for
     the whole ramp. A slow decode therefore shows the old picture, not the
     stage plate, and a burst seals the visible frame before it reuses the
     slot behind it. */
  function handOver(target, outgoing, fade) {
    if (!target) return;
    cancelLoopCrossfade(false);
    clearLoopSeam(true);
    target.dataset.grade = sceneGrade(currentClip);
    target.loop = nativeLoopFor(currentClip);
    loopReported = false;
    var duration = reducedMotion() ? 0 : Math.max(0, Number(fade) || 0);
    if (rawFate) duration = 0;
    if (isMobileDevice()) duration = Math.min(duration, MOBILE_FADE_MS);
    activeFade = duration;
    cuts += 1;
    lastTransitionMs = lastStartAt ? Math.max(0, Date.now() - lastStartAt) : 0;
    if (target.style) target.style.setProperty('--fade-ms', duration + 'ms');
    if (outgoing && outgoing !== target) {
      outgoingUntil = duration > 0 ? Date.now() + duration : 0;
      if (outgoing.style) outgoing.style.setProperty('--fade-ms', duration + 'ms');
      outgoing.classList.remove('is-current');
      outgoing.classList.add('is-outgoing');
      if (duration > 0) schedulePause(outgoing, duration + 20);
      else releaseOutgoing(outgoing);
    } else {
      outgoingUntil = 0;
    }
    target.classList.remove('is-outgoing');
    target.classList.remove('is-sealed');
    target.classList.add('is-current');
    primeLoopGhostSource();
  }

  /* A swipe inside the ramp is allowed to reuse the outgoing slot, but only
     after the visible frame is sealed to full opacity: the blend is replaced
     by the new frame, never by the bare stage behind it. */
  function sealCurrent() {
    if (!current) return;
    current.classList.add('is-sealed');
    outgoingUntil = 0;
  }

  function schedulePause(video, delay) {
    if (!video) return;
    var timer = window.setTimeout(function () {
      var index = handedOff.indexOf(timer);
      if (index !== -1) handedOff.splice(index, 1);
      releaseOutgoing(video);
    }, Math.max(0, delay));
    handedOff.push(timer);
  }

  function releaseOutgoing(video) {
    if (!video) return;
    if (video.classList.contains('is-current')) return;
    if (video === pending) return;
    if (video.style) video.style.setProperty('--fade-ms', '0ms');
    video.classList.remove('is-outgoing');
    video.classList.remove('is-sealed');
    // Pausing alone may leave the old transfer running. Detach only after
    // the outgoing image is fully hidden, never while it covers a cold load.
    if (reserveLinkForPlayback()) {
      if (video === next) nextSrc = '';
      releaseSlot(video);
      return;
    }
    if (!backgroundLoadAllowed()) {
      /* The cancelled frame leaves the screen by pause, not by a teardown:
         no new load, no removed src, no second decoder. */
      if (video === next) nextSrc = '';
      try { video.pause(); } catch (_) {}
      try { video.preload = 'none'; } catch (_) {}
      return;
    }
    if (video === next && nextSrc && video.getAttribute('src') === nextSrc) return;
    try { video.pause(); } catch (_) {}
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
    primeLoopGhostSource();
    if (typeof api.onStart === 'function') {
      try { api.onStart(currentClip); } catch (_) {}
    }
  }

  function notifyReady() {
    if (pending || !current || current.readyState < 2) return;
    if (!currentClip || current.getAttribute('src') !== currentSrc) return;
    if (!current.classList.contains('is-current')) return;
    if (!progressTimer) watchProgress();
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

  function nativeLoopFor(clip) {
    if (!clip) return false;
    return !rawFate && !holdAtEnd(clip) && startTimeFor(clip) === 0;
  }

  /* The one cut a second slot cannot hide: a clip repeating into itself. The
     veil sinks the frame into the stage anthracite over the time that is
     really left, holds through the decoder jump and lifts as soon as the
     repeat reports playing. Every scene handover clears it, so it never
     touches a two-slot transition. */
  function loopSeamVeil() {
    if (!loopVeilRead) {
      loopVeilRead = true;
      loopVeil = document.getElementById('videoLoopVeil');
    }
    return loopVeil;
  }

  function loopSeamAllowed(video) {
    if (!video || video !== current || pending) return false;
    if (video.loop) return false;
    if (frozen || manualPaused || isSuspended() || document.hidden) return false;
    if (!currentClip || holdAtEnd(currentClip)) return false;
    if (reducedMotion()) return false;
    return Boolean(loopSeamVeil());
  }

  function dimLoopSeam(video) {
    if (rawFate) return false;
    if (loopDimArmed || !loopSeamAllowed(video)) return false;
    var total = Number(video.duration);
    if (!isFinite(total) || total <= 0) return false;
    var left = total - (Number(video.currentTime) || 0);
    if (left <= 0.02 || left > LOOP_DIM_S) return false;
    var veil = loopSeamVeil();
    loopDimArmed = true;
    if (veil.style) {
      veil.style.setProperty('--loop-dim-ms', Math.max(LOOP_DIM_MIN_MS, Math.round(left * 1000)) + 'ms');
      veil.style.setProperty('--loop-light-ms', LOOP_LIGHT_MS + 'ms');
    }
    veil.classList.add('is-loop-dim');
    return true;
  }

  function holdLoopSeam(video) {
    var veil = loopSeamVeil();
    if (!veil || reducedMotion()) return;
    loopDimArmed = false;
    if (veil.style) veil.style.setProperty('--loop-light-ms', LOOP_LIGHT_MS + 'ms');
    veil.classList.remove('is-loop-dim');
    veil.classList.add('is-loop-hold');
    watchLoopSeam(video);
  }

  function watchLoopSeam(video) {
    stopLoopSeamWatch();
    var token = loopSeamToken;
    var settled = false;

    function detach() {
      if (loopSeamOff) { loopSeamOff(); loopSeamOff = null; }
    }

    function finish() {
      if (settled || token !== loopSeamToken) return;
      settled = true;
      window.clearTimeout(loopSeamTimer);
      loopSeamTimer = 0;
      detach();
      liftLoopSeam();
    }

    function onLit() {
      if (settled || token !== loopSeamToken) return;
      finish();
    }

    video.addEventListener('playing', onLit);
    video.addEventListener('seeked', onLit);
    loopSeamOff = function () {
      video.removeEventListener('playing', onLit);
      video.removeEventListener('seeked', onLit);
    };
    loopSeamTimer = window.setTimeout(finish, LOOP_SEAM_HOLD_MS);
  }

  function stopLoopSeamWatch() {
    window.clearTimeout(loopSeamTimer);
    loopSeamTimer = 0;
    loopSeamToken += 1;
    if (loopSeamOff) { loopSeamOff(); loopSeamOff = null; }
  }

  function liftLoopSeam() {
    var veil = loopSeamVeil();
    if (!veil) return;
    veil.classList.remove('is-loop-hold');
    veil.classList.remove('is-loop-dim');
  }

  function clearLoopSeam(quick) {
    stopLoopSeamWatch();
    loopDimArmed = false;
    var veil = loopSeamVeil();
    if (!veil) return;
    var lit = veil.classList.contains('is-loop-hold') || veil.classList.contains('is-loop-dim');
    if (quick && lit && veil.style) veil.style.setProperty('--loop-light-ms', '180ms');
    veil.classList.remove('is-loop-dim');
    veil.classList.remove('is-loop-hold');
  }

  /* ---- Loop crossfade ------------------------------------------------- */

  function loopGhostVideo() {
    if (!loopGhostRead) {
      loopGhostRead = true;
      try {
        loopGhost = document.getElementById('loopGhostVideo');
      } catch (_) {
        loopGhost = null;
      }
      if (loopGhost) {
        try {
          loopGhost.muted = true;
          loopGhost.defaultMuted = true;
          loopGhost.playsInline = true;
          loopGhost.loop = false;
          loopGhost.preload = 'none';
          loopGhost.addEventListener('error', onLoopGhostError);
        } catch (_) {}
      }
    }
    return loopGhost;
  }

  function onLoopGhostError() {
    if (loopXfadeActive || loopXfadeHandback || loopXfadeStartTimer) {
      cancelLoopCrossfade(true);
    }
  }

  function clearLoopXfadeTimers() {
    window.clearTimeout(loopXfadeStartTimer);
    window.clearTimeout(loopXfadeTimer);
    window.clearTimeout(loopXfadePrealignTimer);
    window.clearTimeout(loopXfadeHandbackTimer);
    loopXfadeStartTimer = 0;
    loopXfadeTimer = 0;
    loopXfadePrealignTimer = 0;
    loopXfadeHandbackTimer = 0;
  }

  /* Only a calm, uninterrupted pass of an ordinary frame may dissolve into its
     own repeat. Every swipe, hold, pause, transition or short buffer falls back
     to the slot's own loop exactly as before. */
  function loopCrossfadeGate() {
    if (rawFate) return false;
    if (!current || !currentClip || !currentSrc) return false;
    if (!nativeLoopFor(currentClip)) return false;
    if (reducedMotion()) return false;
    if (document.hidden || manualPaused || frozen || isSuspended()) return false;
    if (pending || promotingSeq || loopInFlight || hiResPending || hiResSwap || deferredShow) return false;
    if (stallTimer || stallRescue || stallPending || stormActive || rapidTempo) return false;
    if (outgoingUntil > Date.now()) return false;
    if (loopPointerDown || Date.now() - loopPointerAt < LOOP_XFADE_POINTER_MS) return false;
    if (intentClip) return false;
    if (Math.abs(playbackRate - 1) > 0.001) return false;
    if (loopXfadeActive || loopXfadeHandback) return false;
    if (!current.loop) return false;
    if (!current.classList.contains('is-current') || current.classList.contains('is-outgoing')) return false;
    if (current.paused || current.ended || current.seeking) return false;
    if (current.readyState < 3) return false;
    if (current.getAttribute('src') !== currentSrc) return false;
    if (Date.now() - lastShowAt < LOOP_XFADE_QUIET_MS) return false;
    return true;
  }

  function ghostAtStart(ghost) {
    if (!ghost) return false;
    if (ghost.getAttribute('src') !== currentSrc) return false;
    if (ghost.seeking || ghost.readyState < 2) return false;
    return (Number(ghost.currentTime) || 0) <= 0.12;
  }

  function armLoopCrossfade() {
    if (loopXfadeStartTimer || loopXfadeTimer || loopXfadeActive || loopXfadeHandback) return false;
    if (!loopCrossfadeGate()) return false;
    var ghost = loopGhostVideo();
    if (!ghost) return false;
    var total = Number(current.duration);
    if (!isFinite(total) || total < LOOP_XFADE_S * 2) return false;
    var at = Number(current.currentTime) || 0;
    var left = total - at;
    if (!isFinite(left) || left > LOOP_XFADE_ARM_S || left < LOOP_XFADE_MIN_S) return false;
    prepare(ghost);
    ghost.loop = false;
    ghost.playbackRate = 1;
    ghost.muted = true;
    if (ghost.style) ghost.style.setProperty('--loop-fade-ms', '0ms');
    ghost.classList.remove('is-loop-visible');
    try { ghost.pause(); } catch (_) {}
    if (ghost.getAttribute('src') !== currentSrc) {
      try { ghost.setAttribute('src', currentSrc); } catch (_) { return false; }
    }
    if (ghost.readyState < 2) {
      try { ghost.load(); } catch (_) {}
    }
    if ((Number(ghost.currentTime) || 0) > 0.02 || ghost.seeking) {
      try { ghost.currentTime = 0; } catch (_) {}
    }
    var delay = Math.round(((left - LOOP_XFADE_S) * 1000) / (Math.abs(playbackRate) || 1));
    loopXfadeStartTimer = window.setTimeout(function () {
      loopXfadeStartTimer = 0;
      beginLoopCrossfade();
    }, Math.max(0, delay));
    return true;
  }

  function abortLoopCrossfadeArm() {
    window.clearTimeout(loopXfadeStartTimer);
    loopXfadeStartTimer = 0;
    var ghost = loopGhostVideo();
    if (!ghost) return;
    if (ghost.style) ghost.style.setProperty('--loop-fade-ms', '0ms');
    ghost.classList.remove('is-loop-visible');
    try { ghost.pause(); } catch (_) {}
  }

  function beginLoopCrossfade() {
    if (!loopCrossfadeGate()) { abortLoopCrossfadeArm(); return; }
    var ghost = loopGhostVideo();
    if (!ghost || !current) { abortLoopCrossfadeArm(); return; }
    var total = Number(current.duration);
    var at = Number(current.currentTime) || 0;
    if (!isFinite(total)) { abortLoopCrossfadeArm(); return; }
    var left = total - at;
    if (left > LOOP_XFADE_S + 0.2) {
      loopXfadeStartTimer = window.setTimeout(function () {
        loopXfadeStartTimer = 0;
        beginLoopCrossfade();
      }, Math.max(0, Math.round((left - LOOP_XFADE_S) * 1000)));
      return;
    }
    if (!ghostAtStart(ghost)) {
      if (left > LOOP_XFADE_MIN_S + 0.08) {
        loopXfadeStartTimer = window.setTimeout(function () {
          loopXfadeStartTimer = 0;
          beginLoopCrossfade();
        }, LOOP_XFADE_POLL_MS);
        return;
      }
      abortLoopCrossfadeArm();
      return;
    }
    if (left <= LOOP_XFADE_MIN_S) { abortLoopCrossfadeArm(); return; }
    var fadeMs = Math.max(Math.round(LOOP_XFADE_MIN_S * 1000),
      Math.min(Math.round(LOOP_XFADE_S * 1000), Math.round((left - 0.02) * 1000)));
    loopXfadeToken += 1;
    var token = loopXfadeToken;
    loopXfadeActive = true;
    loopReported = false;
    current.loop = false;
    if (current.style) current.style.setProperty('--fade-ms', fadeMs + 'ms');
    if (ghost.style) ghost.style.setProperty('--loop-fade-ms', fadeMs + 'ms');
    try { ghost.currentTime = 0; } catch (_) {}
    ghost.loop = false;
    ghost.playbackRate = 1;
    ghost.muted = true;
    var started = null;
    try { started = ghost.play(); } catch (_) {}
    if (started && typeof started.catch === 'function') {
      started.catch(function () {
        if (loopXfadeActive && loopXfadeToken === token) cancelLoopCrossfade(true);
      });
    }
    ghost.classList.add('is-loop-visible');
    current.classList.add('is-loop-fading');
    loopXfadePrealignTimer = window.setTimeout(function () {
      loopXfadePrealignTimer = 0;
      prealignLoopHandback(token);
    }, Math.max(0, fadeMs - LOOP_XFADE_PREALIGN_MS));
    loopXfadeTimer = window.setTimeout(function () {
      loopXfadeTimer = 0;
      completeLoopCrossfade(token);
    }, fadeMs + 30);
  }

  /* While the ghost is taking over, the incoming pass is prepared behind it:
     the main slot is moved to the same moment instead of letting it run to its
     own end. The two layers then hold the same frame at the handback. */
  function prealignLoopHandback(token) {
    if (!loopXfadeActive || token !== loopXfadeToken) return;
    var ghost = loopGhostVideo();
    if (!ghost || !current) return;
    if (current.getAttribute('src') !== currentSrc) return;
    if (ghost.paused || ghost.readyState < 2) return;
    try { current.currentTime = Number(ghost.currentTime) || 0; } catch (_) {}
    try { current.playbackRate = playbackRate; } catch (_) {}
    var started = null;
    try { started = current.play(); } catch (_) {}
    if (started && typeof started.catch === 'function') started.catch(function () {});
  }

  function completeLoopCrossfade(token) {
    if (!loopXfadeActive || token !== loopXfadeToken) return;
    var ghost = loopGhostVideo();
    if (!ghost || !current || ghost.readyState < 2 || ghost.paused ||
      current.getAttribute('src') !== currentSrc) {
      cancelLoopCrossfade(true);
      return;
    }
    loopXfadeActive = false;
    loopXfadeHandback = true;
    loopXfadeHandbackAt = Date.now();
    loopXfadeResyncAt = 0;
    stepLoopHandback(token);
  }

  function stepLoopHandback(token) {
    if (!loopXfadeHandback || token !== loopXfadeToken) return;
    var ghost = loopGhostVideo();
    if (!ghost || !current || current.getAttribute('src') !== currentSrc ||
      ghost.readyState < 2 || ghost.paused) {
      cancelLoopCrossfade(true);
      return;
    }
    var waited = Date.now() - loopXfadeHandbackAt;
    if (current.readyState < 2 || current.seeking) {
      if (waited > LOOP_XFADE_MAX_HANDBACK_MS) { cancelLoopCrossfade(true); return; }
      loopXfadeHandbackTimer = window.setTimeout(function () {
        loopXfadeHandbackTimer = 0;
        stepLoopHandback(token);
      }, LOOP_XFADE_POLL_MS);
      return;
    }
    if (current.paused) {
      var started = null;
      try { started = current.play(); } catch (_) {}
      if (started && typeof started.catch === 'function') started.catch(function () {});
    }
    var diff = Math.abs((Number(current.currentTime) || 0) - (Number(ghost.currentTime) || 0));
    if (diff > 0.15) {
      if (!loopXfadeResyncAt || Date.now() - loopXfadeResyncAt > 180) {
        loopXfadeResyncAt = Date.now();
        try { current.currentTime = Number(ghost.currentTime) || 0; } catch (_) {}
      }
      if (waited > LOOP_XFADE_MAX_HANDBACK_MS) {
        finishLoopHandback(token);
        return;
      }
      loopXfadeHandbackTimer = window.setTimeout(function () {
        loopXfadeHandbackTimer = 0;
        stepLoopHandback(token);
      }, LOOP_XFADE_POLL_MS);
      return;
    }
    finishLoopHandback(token);
  }

  function finishLoopHandback(token) {
    if (token !== loopXfadeToken) return;
    clearLoopXfadeTimers();
    var ghost = loopGhostVideo();
    if (ghost) {
      if (ghost.style) ghost.style.setProperty('--loop-fade-ms', '0ms');
      ghost.classList.remove('is-loop-visible');
      try { ghost.pause(); } catch (_) {}
    }
    if (current) {
      if (current.style) current.style.setProperty('--fade-ms', '0ms');
      current.classList.remove('is-loop-fading');
      current.loop = nativeLoopFor(currentClip);
      try { current.playbackRate = playbackRate; } catch (_) {}
      if (current.paused && !manualPaused && !frozen && !document.hidden && !isSuspended()) {
        var started = null;
        try { started = current.play(); } catch (_) {}
        if (started && typeof started.catch === 'function') started.catch(function () {});
      }
    }
    loopXfadeActive = false;
    loopXfadeHandback = false;
    loopXfadeHandbackAt = 0;
    loopXfadeResyncAt = 0;
    loopReported = true;
    notifyLoop();
  }

  function hideLoopGhost(instant) {
    var ghost = loopGhostVideo();
    if (!ghost) return;
    if (instant && ghost.style) ghost.style.setProperty('--loop-fade-ms', '0ms');
    ghost.classList.remove('is-loop-visible');
    try { ghost.pause(); } catch (_) {}
  }

  function cancelLoopCrossfade(fallback) {
    var visual = loopXfadeActive || loopXfadeHandback;
    loopXfadeToken += 1;
    clearLoopXfadeTimers();
    loopXfadeActive = false;
    loopXfadeHandback = false;
    loopXfadeHandbackAt = 0;
    loopXfadeResyncAt = 0;
    hideLoopGhost(true);
    if (!visual || !current) return;
    if (current.style) current.style.setProperty('--fade-ms', '0ms');
    current.classList.remove('is-loop-fading');
    if (currentClip) current.loop = nativeLoopFor(currentClip);
    if (fallback && currentClip && nativeLoopFor(currentClip) &&
      (current.ended || atEnd(current))) {
      try { current.currentTime = startTimeFor(currentClip) || LOOP_START; } catch (_) {}
    }
    if (!manualPaused && !frozen && !document.hidden && !isSuspended() && current.paused) {
      var started = null;
      try { started = current.play(); } catch (_) {}
      if (started && typeof started.catch === 'function') started.catch(function () {});
    }
  }

  function resetLoopGhostForScene() {
    cancelLoopCrossfade(false);
    var ghost = loopGhostVideo();
    if (!ghost) return;
    if (ghost.style) ghost.style.setProperty('--loop-fade-ms', '0ms');
    ghost.classList.remove('is-loop-visible');
    try { ghost.pause(); } catch (_) {}
    try {
      if (ghost.getAttribute('src')) {
        ghost.removeAttribute('src');
        ghost.load();
      }
    } catch (_) {}
  }

  /* The ghost follows the visible source without taking a decoder while the
     clip is far from its seam; the arm step swaps preload to auto and loads. */
  function primeLoopGhostSource() {
    if (!current || !currentSrc) return;
    if (loopXfadeActive || loopXfadeHandback) return;
    var ghost = loopGhostVideo();
    if (!ghost) return;
    if (ghost.getAttribute('src') === currentSrc) return;
    try { ghost.pause(); } catch (_) {}
    ghost.loop = false;
    ghost.muted = true;
    try { ghost.preload = 'none'; } catch (_) {}
    try { ghost.setAttribute('src', currentSrc); } catch (_) {}
  }

  function releaseLoopGhostSource() {
    var ghost = loopGhostVideo();
    if (!ghost) return;
    try {
      if (ghost.getAttribute('src')) {
        ghost.removeAttribute('src');
        ghost.load();
      }
    } catch (_) {}
  }

  function onLoopPointerStart(event) {
    loopPointerDown = true;
    if (event && event.pointerId !== undefined) loopPointerIds[String(event.pointerId)] = true;
    cancelLoopCrossfade(false);
  }

  function onLoopPointerEnd(event) {
    if (event && event.pointerId !== undefined) delete loopPointerIds[String(event.pointerId)];
    if (event && event.touches && event.touches.length) return;
    if (event && event.pointerId === undefined) {
      loopPointerDown = false;
    } else {
      loopPointerDown = Object.keys(loopPointerIds).length > 0;
    }
    if (!loopPointerDown) loopPointerAt = Date.now();
  }

  function onLoopPointerBlur() {
    loopPointerIds = {};
    loopPointerDown = false;
    loopPointerAt = Date.now();
    cancelLoopCrossfade(false);
  }

  function bindLoopPointerWatchers() {
    if (window.PointerEvent) {
      document.addEventListener('pointerdown', onLoopPointerStart, true);
      window.addEventListener('pointerup', onLoopPointerEnd, true);
      window.addEventListener('pointercancel', onLoopPointerEnd, true);
    } else {
      document.addEventListener('touchstart', onLoopPointerStart, { capture: true, passive: true });
      document.addEventListener('mousedown', onLoopPointerStart, true);
      window.addEventListener('touchend', onLoopPointerEnd, { capture: true, passive: true });
      window.addEventListener('touchcancel', onLoopPointerEnd, { capture: true, passive: true });
      window.addEventListener('mouseup', onLoopPointerEnd, true);
    }
    window.addEventListener('blur', onLoopPointerBlur);
  }

  function restartSameSlot(video) {
    if (!video) return;
    if (rawFate) {
      /* Raw test mode: the Fate frame plays once and holds its last picture.
         There is no self-loop, so there is no seam to hide either. */
      try { video.pause(); } catch (_) {}
      notifyEnd();
      return;
    }
    var startAt = startTimeFor(currentClip);
    if (!video.ended && (Number(video.currentTime) || 0) > 0 && (Number(video.currentTime) || 0) < 1) {
      /* The repeat is already on screen: a second end report is the same
         seam, not a new one. */
      play(video);
      return;
    }
    holdLoopSeam(video);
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
      if (!sameSource) loadSource(second, src);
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

  /* The spare slot is only rewritten once the new frame is comfortable, so the
     pipeline rebuild never lands on top of the first frames of the cut. */
  // Let the active stream keep the full link on a metered or slow radio.
  // A reported 4G downlink can greatly exceed sustained throughput.
  function reserveLinkForPlayback() {
    var info = connectionInfo();
    return info.type === 'cellular' || info.saveData ||
      /^(slow-2g|2g|3g)$/.test(info.effectiveType) ||
      (info.downlink > 0 && info.downlink < 2);
  }

  function schedulePrewarm(forward) {
    window.clearTimeout(warmTimer);
    warmTimer = 0;
    var clip = warmTargetFor(forward);
    warmClip = clip;
    if (!clip || reserveLinkForPlayback()) {
      warmWanted = false;
      return;
    }
    if (!backgroundLoadAllowed() && !isMobileDevice()) {
      /* The next frame is fetched by show(), in the swipe, and nowhere else. */
      warmWanted = false;
      return;
    }
    if (stormActive || rapidTempo) {
      /* One warm after the burst, not five warms inside it. */
      warmWanted = true;
      return;
    }
    warmWanted = false;
    var tries = 0;
    function attempt() {
      warmTimer = 0;
      if (!clip || clip !== warmClip || reserveLinkForPlayback()) return;
      if (document.hidden || manualPaused || frozen || isSuspended()) return;
      if (!canPrewarm()) {
        tries += 1;
        if (tries > 40) return;
        warmTimer = window.setTimeout(attempt, PREWARM_RETRY_MS);
        return;
      }
      if (isMobileDevice()) {
        /* The handset gets one light spare, never a hi-res upgrade. */
        prewarm(clip);
        return;
      }
      noteLinkSpeed();
      if (startHiResUpgrade(currentClip)) return;
      prewarm(clip);
    }
    warmTimer = window.setTimeout(attempt, isMobileDevice()
      ? Math.max(PREWARM_QUIET_MS, MOBILE_PREWARM_QUIET_MS)
      : PREWARM_QUIET_MS);
  }

  /* The spare follows the viewer, not the catalogue. After a step forward it
     holds the following frame; after a step back it holds the frame before
     the one on screen, so the next step back is a cut instead of a reload.
     The two neighbours are never needed at once, and only one spare exists. */
  function warmTargetFor(forward) {
    /* A handset only ever warms the frame ahead in the catalogue: the previous
       frame is never parked in the spare. */
    if (isMobileDevice()) return forward || null;
    if (travel !== 'back') return forward || null;
    if (previousClip && previousClip.id !== (forward && forward.id)) return previousClip;
    return forward || null;
  }

  function canPrewarm() {
    if (!current || !next || next === current || pending) return false;
    /* The spare is still part of the picture during a ramp: it cannot take a
       new download until its edge has left the screen. */
    if (next.classList.contains('is-outgoing') || next.classList.contains('is-current')) return false;
    if (loopInFlight || stallTimer || stallRescue || stallPending || hiResPending || hiResSwap) return false;
    if (document.hidden || manualPaused || frozen || isSuspended()) return false;
    if (isMobileDevice()) {
      /* A phone warms one light frame only while the visible one is settled:
         playing, comfortably inside its clip, outside the ramp and out of the
         500 ms after a swipe. A fast swipe cancels the timer before this runs. */
      if (rapidTempo) return false;
      if (Date.now() - lastShowAt < MOBILE_PREWARM_QUIET_MS) return false;
      if (outgoingUntil > Date.now()) return false;
      if (!current.classList.contains('is-current')) return false;
      if (current.paused || current.ended || current.readyState < 2) return false;
      var total = Number(current.duration);
      if (!isFinite(total) || total <= 0) return false;
      if ((Number(current.currentTime) || 0) >= total - MOBILE_PREWARM_EDGE_S) return false;
      return true;
    }
    if (!backgroundLoadAllowed()) return false;
    if (current.readyState < 3) return false;
    if (current.readyState < 4 && bufferedAhead(current) < PREWARM_AHEAD_S) return false;
    return true;
  }

  function prewarm(clip) {
    if (document.hidden || manualPaused || frozen || isSuspended() || clip !== warmClip) return;
    if (hiResPending || hiResSwap || stallTimer || stallRescue || stallPending) return;
    if (!current || !next || next === current || pending) return;
    if (!clip) return;
    if (next.classList.contains('is-outgoing')) return;
    var src = sourceFor(clip);
    if (!src || src === currentSrc || src === nextSrc) return;
    nextSrc = src;
    next.classList.remove('is-current');
    prepare(next);
    loadSource(next, src);
  }

  /* A deliberate forward drag is a gesture, not speculative background work.
     It may start the same single next-frame fetch before the 500 ms quiet
     window, but only into a free spare and only while the visible frame is
     already playing. The idle prewarm, its rapid gate and the storm gate stay
     exactly as they were; a handheld still never primes the previous frame. */
  function canDragIntent(clip) {
    if (!MOBILE_DRAG_INTENT || !isMobileDevice()) return false;
    if (!clip || !currentClip || !nextClip || clip.id !== nextClip.id) return false;
    if (!current || !next || current === next) return false;
    if (document.hidden || manualPaused || frozen || isSuspended()) return false;
    if (stormActive || deferredShow || pending) return false;
    if (loopInFlight || stallTimer || stallRescue || stallPending || hiResPending || hiResSwap) return false;
    if (outgoingUntil > Date.now()) return false;
    if (next.classList.contains('is-current') || next.classList.contains('is-outgoing')) return false;
    if (!current.classList.contains('is-current')) return false;
    if (current.paused || current.ended || current.readyState < 2) return false;
    return true;
  }

  /* A gesture hint, not a request: the drag has committed in direction but not
     in distance, so the spare starts the target pipeline before the finger
     lifts. The visible slot is never touched, and a real show() supersedes the
     hint. Without it the first step back can only start after the swipe. */
  function intend(clip) {
    if (reserveLinkForPlayback()) return false;
    if (!clip || !initiated || !current || !next) return false;
    cancelLoopCrossfade(false);
    if (document.hidden || manualPaused || frozen || isSuspended()) return false;
    if (stormActive || deferredShow || pending) return false;
    if (isMobileDevice()) {
      if (!canDragIntent(clip)) return false;
    } else if (!backgroundLoadAllowed() || !canPrewarm()) {
      return false;
    }
    if (next === current || next.classList.contains('is-current') || next.classList.contains('is-outgoing')) return false;
    var src = sourceFor(clip);
    if (!src || src === currentSrc) return false;
    intentClip = clip;
    warmClip = clip;
    if (next.getAttribute('src') === src) return true;
    nextSrc = src;
    prepare(next);
    loadSource(next, src);
    return true;
  }

  /* The drag ended without crossing the swipe threshold: give the spare back
     to the direction the viewer actually stayed in. */
  function abandonIntent() {
    if (!intentClip) return false;
    intentClip = null;
    if (!pending) schedulePrewarm(nextClip);
    return true;
  }

  function failPending(seq, src) {
    if (seq !== showSeq || pendingSrc !== src) return;
    var clip = currentClip;
    var failed = pending;
    pending = null;
    pendingSrc = '';
    pendingAt = 0;
    if (failed && failed !== current) releaseSlot(failed);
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
        present(video, seq, src, fade);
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
    loadSource(video, src, true);
    if (!constrainedLink() || video !== pending) play(video);
  }

  function loadFallback(video, seq, url, fade) {
    if (seq !== showSeq || pending !== video) return;
    pendingSrc = url;
    nextSrc = url;
    loadSource(video, url);
    if (!constrainedLink()) play(video);
    attemptLoad(video, seq, url, fade, 'fallback', 0);
  }

  function present(incoming, seq, src, fade) {
    if (seq !== showSeq || pending !== incoming || pendingSrc !== src) return;
    if (promotingSeq === seq) return;
    if (!incoming || incoming.readyState < 2) return;
    promotingSeq = seq;
    var startAt = startTimeFor(currentClip);
    if (incoming.seeking) {
      /* A seek is already open: it will settle on its own. */
    } else if (Math.abs((Number(incoming.currentTime) || 0) - startAt) > 0.12) {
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
      pendingAt = 0;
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
      if (pendingSrc && src === pendingSrc && startupReady(video)) present(video, showSeq, pendingSrc, activeFade);
      return;
    }
    if (pending) return;
    if (video !== current || !currentSrc || src !== currentSrc) return;
    if (video.classList.contains('is-current')) {
      primeLoopGhostSource();
      play(video);
      notifyStart();
      notifyReady();
      schedulePrewarm(nextClip);
      return;
    }
    handOver(video, visibleOther(video), activeFade);
    play(video);
    notifyStart();
    notifyReady();
    schedulePrewarm(nextClip);
  }

  function onMediaReady(event) {
    mediaReady(event && event.target ? event.target : this);
  }

  function onMediaPlaying(event) {
    var video = event && event.target ? event.target : this;
    if (pending) {
      mediaReady(video);
      return;
    }
    if (video === current) {
      clearStallWatch();
      if (!video.classList.contains('is-current')) handOver(video, visibleOther(video), activeFade);
      primeLoopGhostSource();
      notifyStart();
      notifyReady();
      schedulePrewarm(nextClip);
      return;
    }
    mediaReady(video);
  }

  function onMediaStall(event) {
    var video = event && event.target ? event.target : this;
    if (video === current) armStallWatch(video);
  }

  function onMediaPause(event) {
    var video = event && event.target ? event.target : this;
    if (video === current) clearStallWatch();
    if (video === current && !atEnd(video) && !loopXfadeActive && !loopXfadeHandback) {
      clearLoopSeam(false);
    }
  }

  function onMediaError(event) {
    var video = event && event.target ? event.target : this;
    if (video === pending) {
      /* attemptLoad owns the fallback chain; its own error listener resolves. */
      return;
    }
    if (video === current && !stallRescue) {
      if (loopXfadeActive || loopXfadeHandback) cancelLoopCrossfade(true);
      if (stallTimer) {
        window.clearTimeout(stallTimer);
        stallTimer = 0;
        rescueStalled(video, showSeq, currentSrc, Number(video.currentTime) || 0);
        return;
      }
      armStallWatch(video);
    }
  }

  function finishClip(video) {
    if (video !== current || !currentClip || endedSeq === showSeq) return;
    if (loopXfadeActive || loopXfadeHandback) return;
    if (pending) {
      if (video.loop) return;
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
      if (video.loop) {
        if (!loopReported) {
          loopReported = true;
          notifyLoop();
        }
        return;
      }
      restartSameSlot(video);
      return;
    }
    try {
      video.pause();
      if (video.duration > 0) video.currentTime = Math.max(0, video.duration - 0.05);
    } catch (_) {}
    notifyEnd();
  }

  function onMediaEnded(event) {
    finishClip(event && event.target ? event.target : this);
  }

  function onMediaTime(event) {
    var video = event && event.target ? event.target : this;
    if (video === current && video.loop && (Number(video.currentTime) || 0) < 1) loopReported = false;
    if (video === current && stallTimer && video.currentTime > stallAt + 0.2) {
      clearStallWatch();
      schedulePrewarm(nextClip);
    }
    if (video !== current || !currentClip || pending || frozen) return;
    if (loopXfadeActive || loopXfadeHandback) return;
    var total = video.duration;
    if (isFinite(total) && total > 0 && (Number(video.currentTime) || 0) >= total - LOOP_DIM_S) {
      dimLoopSeam(video);
    }
    armLoopCrossfade();
    if (isFinite(total) && total > 0 && video.currentTime >= total - 0.05) finishClip(video);
  }

  function bind(video) {
    if (!video || video.dataset.sanctuaryBound === '1') return;
    video.dataset.sanctuaryBound = '1';
    prepare(video);
    video.addEventListener('loadeddata', onMediaReady);
    video.addEventListener('canplay', onMediaReady);
    video.addEventListener('playing', onMediaPlaying);
    video.addEventListener('waiting', onMediaStall);
    video.addEventListener('stalled', onMediaStall);
    video.addEventListener('pause', onMediaPause);
    video.addEventListener('error', onMediaError);
    video.addEventListener('ended', onMediaEnded);
    video.addEventListener('timeupdate', onMediaTime);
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
    loopGhostVideo();
    bindLoopPointerWatchers();
    reapSurplusSlots();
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
    current.preload = 'auto';
    loadSource(current, src);
    return true;
  }

  function needsRefresh(video, clip) {
    if (!video.classList.contains('is-current')) return true;
    if (video.seeking) return true;
    if (atEnd(video)) return true;
    return Boolean(lastPromotedClipId && lastPromotedClipId !== clip.id);
  }

  /* ---- Event-storm control -------------------------------------------- */

  /* Every accepted or held request bumps `showSeq`; that counter is the
     generation id every async callback is checked against. Nothing else may
     start a decoder while an earlier generation is still settling. */
  function admissionLock() {
    return stormActive ? STORM_LOCK_MS : SWIPE_LOCK_MS;
  }

  function noteShowRequest(now) {
    showTimes.push(now);
    while (showTimes.length && now - showTimes[0] > STORM_WINDOW_MS) showTimes.shift();
    if (!stormActive && showTimes.length >= STORM_BURST) {
      stormActive = true;
      reapSurplusSlots();
    }
    if (stormActive) {
      window.clearTimeout(stormQuietTimer);
      stormQuietTimer = window.setTimeout(exitStorm, STORM_QUIET_MS);
    }
  }

  function exitStorm() {
    stormQuietTimer = 0;
    if (!stormActive) return;
    stormActive = false;
    showTimes = [];
    reapSurplusSlots();
    /* The 320 ms warm is kept for a settled cut; it is only postponed while
       frames are still arriving in a burst. */
    requestFrameGuard(function () {
      if (stormActive) return;
      if (!warmWanted) return;
      warmWanted = false;
      schedulePrewarm(nextClip);
    });
  }

  function requestFrameGuard(callback) {
    cancelFrameGuard();
    if (typeof window.requestAnimationFrame === 'function') {
      frameGuardKind = 'frame';
      frameGuard = window.requestAnimationFrame(function () {
        frameGuard = 0;
        frameGuardKind = '';
        callback();
      });
      return;
    }
    frameGuardKind = 'timer';
    frameGuard = window.setTimeout(function () {
      frameGuard = 0;
      frameGuardKind = '';
      callback();
    }, SETTLE_FRAME_MS);
  }

  function cancelFrameGuard() {
    if (!frameGuard) return;
    if (frameGuardKind === 'frame' && typeof window.cancelAnimationFrame === 'function') {
      try { window.cancelAnimationFrame(frameGuard); } catch (_) {}
    } else {
      window.clearTimeout(frameGuard);
    }
    frameGuard = 0;
    frameGuardKind = '';
  }

  /* Two and only two slots may own a decoder. Anything else is a leak from an
     older build or an extension, and is destroyed rather than muted. */
  function reapSurplusSlots() {
    var nodes = null;
    try {
      if (document && typeof document.querySelectorAll === 'function') nodes = document.querySelectorAll('video');
    } catch (_) {
      nodes = null;
    }
    if (!nodes || !nodes.length) return 0;
    var removed = 0;
    for (var index = 0; index < nodes.length; index += 1) {
      var node = nodes[index];
      if (!node || node === current || node === next) continue;
      if (node.id === 'brandVideo' || node.id === 'loopGhostVideo') continue;
      if (node.classList && (node.classList.contains('is-current') || node.classList.contains('is-outgoing'))) continue;
      hardKill(node);
      removed += 1;
    }
    return removed;
  }

  function hardKill(video) {
    if (!video) return;
    try { video.pause(); } catch (_) {}
    try { video.removeAttribute('src'); } catch (_) {}
    try { video.load(); } catch (_) {}
    try {
      if (video.parentNode && typeof video.parentNode.removeChild === 'function') video.parentNode.removeChild(video);
      else if (typeof video.remove === 'function') video.remove();
    } catch (_) {}
    slotKills += 1;
  }

  function shouldHoldShow(now) {
    if (deferredShow) return true;
    if (!lastStartAt) return false;
    if (now - lastStartAt >= admissionLock()) return false;
    /* Only real pressure holds a request: an idle engine never makes a swipe
       feel late, a decoder that is still settling always does. */
    return Boolean(pending || promotingSeq || loopInFlight || hiResPending || hiResSwap);
  }

  /* The request is kept, not dropped: the caption already moved, so the last
     intent must win once the window opens. Aborting the superseded attempt
     here is what keeps a stale frame from flashing on screen. */
  function holdDeferred(clip, following, opts, now) {
    heldShows += 1;
    if (deferredShow) coalescedShows += 1;
    deferredShow = { clip: clip, following: following, opts: opts };
    showSeq += 1;
    resetTransition();
    /* The superseded spare stops decoding at once; its request is replaced
       when the window opens. The visible slot is never touched. */
    if (pending && pending !== current) {
      try { pending.pause(); } catch (_) {}
    }
    pending = null;
    pendingSrc = '';
    pendingAt = 0;
    if (deferTimer) return;
    var wait = Math.max(0, admissionLock() - (now - lastStartAt));
    deferTimer = window.setTimeout(flushDeferred, wait);
  }

  function flushDeferred() {
    deferTimer = 0;
    var record = deferredShow;
    deferredShow = null;
    if (!record || !initiated || !current || !next) return;
    if (document.hidden || manualPaused || frozen || isSuspended()) {
      /* The intent is not lost, only postponed: resume re-arms the window. */
      deferredShow = record;
      return;
    }
    applyShow(record.clip, record.following, record.opts);
  }

  function discardDeferred() {
    deferredShow = null;
    window.clearTimeout(deferTimer);
    deferTimer = 0;
  }

  function clearStorm() {
    window.clearTimeout(stormQuietTimer);
    stormQuietTimer = 0;
    stormActive = false;
    showTimes = [];
    warmWanted = false;
  }

  function resetTransition() {
    stopProgressWatch();
    resets += 1;
    if (cancelPlayable) cancelPlayable();
    if (cancelPresentation) cancelPresentation();
    cancelReadyWaiters();
    clearPauseTimers();
    cancelFrameGuard();
    window.clearTimeout(warmTimer);
    window.clearTimeout(hiResTimer);
    window.clearTimeout(hiResSwap);
    warmTimer = 0;
    hiResTimer = 0;
    hiResSwap = 0;
    hiResPending = false;
    hiResSeq = 0;
    clearStallWatch();
    stallRescue = false;
    stallPending = null;
    loopInFlight = false;
    promotingSeq = 0;
    if (outgoingUntil && Date.now() < outgoingUntil) return;
    outgoingUntil = 0;
    if (next && next.classList.contains('is-outgoing')) releaseOutgoing(next);
    else if (current && current.classList.contains('is-outgoing')) releaseOutgoing(current);
  }

  function noteRequestTempo(now) {
    var previous = lastRequestAt;
    lastRequestAt = now;
    if (!isMobileDevice() || !previous || now - previous >= FAST_TEMPO_MS) return false;
    rapidTempo = true;
    window.clearTimeout(rapidTempoTimer);
    rapidTempoTimer = window.setTimeout(exitRapidTempo, FAST_TEMPO_QUIET_MS);
    return true;
  }

  function exitRapidTempo() {
    rapidTempoTimer = 0;
    rapidTempo = false;
    if (!warmWanted || stormActive) return;
    warmWanted = false;
    schedulePrewarm(nextClip);
  }

  function clearRapidTempo() {
    window.clearTimeout(rapidTempoTimer);
    rapidTempoTimer = 0;
    rapidTempo = false;
  }

  /* Admission gate. A frame that is already on screen never waits; a first
     request never waits; anything that would start a second decoder while the
     previous one is still settling is held and coalesced to the latest intent. */
  function show(clip, following, opts) {
    if (!clip) return false;
    init();
    if (!current || !next) return false;
    resetLoopGhostForScene();
    clearLoopSeam(true);
    var src = sourceFor(clip);
    if (!src) return false;
    var fade = opts && Number(opts.fadeMs);
    if (!isFinite(fade) || fade < 0) fade = FADE_MS;
    var request = {
      fadeMs: fade,
      retry: Boolean(opts && opts.retry),
      raw: Boolean(opts && opts.raw),
      backward: Boolean(opts && opts.backward),
      previous: opts && opts.previous ? opts.previous : null,
      poster: opts && opts.poster ? String(opts.poster) : ''
    };
    var now = Date.now();
    noteShowRequest(now);
    var newFrame = !currentClip || currentClip.id !== clip.id;
    var quick = !request.retry && newFrame && noteRequestTempo(now);
    if (quick) {
      request.fadeMs = 0;
      window.clearTimeout(warmTimer);
      warmTimer = 0;
      warmWanted = false;
      warmClip = null;
    }

    if (request.retry) return applyShow(clip, following, request);
    if (currentSrc === src && current.getAttribute('src') === src && !needsRefresh(current, clip)) {
      return applyShow(clip, following, request);
    }
    if (!lastStartAt) return applyShow(clip, following, request);
    if (shouldHoldShow(now)) {
      holdDeferred(clip, following, request, now);
      return true;
    }
    return applyShow(clip, following, request);
  }

  function applyShow(clip, following, opts) {
    var src = sourceFor(clip);
    if (!src) return false;
    rawFate = Boolean(opts && opts.raw);
    resetLoopGhostForScene();
    clearLoopSeam(true);
    var fade = opts && Number(opts.fadeMs);
    if (!isFinite(fade) || fade < 0) fade = FADE_MS;
    lastStartAt = Date.now();
    /* Whatever is applied now is the latest intent: a held scene must never
       come back over it. */
    discardDeferred();

    if (currentSrc === src && current.getAttribute('src') === src && !needsRefresh(current, clip)) {
      /* Same frame requested again: no pipeline work at all. */
      showSeq += 1;
      resetTransition();
      if (next && next.classList.contains('is-outgoing') && outgoingUntil > Date.now()) {
        schedulePause(next, outgoingUntil - Date.now());
      }
      currentClip = clip;
      if (opts && opts.previous && opts.previous.id !== clip.id) previousClip = opts.previous;
      nextClip = following && following !== clip ? following : null;
      pending = null;
      pendingSrc = '';
      intentClip = null;
      displayedClip = clip;
      lastShowAt = Date.now();
      if (next && next !== current && Date.now() >= outgoingUntil &&
        next.getAttribute('src') && next.getAttribute('src') !== src) {
        if (!backgroundLoadAllowed()) {
          nextSrc = '';
          try { next.pause(); } catch (_) {}
          try { next.preload = 'none'; } catch (_) {}
        } else {
          releaseSlot(next);
          nextSrc = '';
        }
      }
      setPoster(current, opts && opts.poster);
      prepare(current);
      primeLoopGhostSource();
      play(current);
      notifyStart();
      notifyReady();
      schedulePrewarm(nextClip);
      return true;
    }

    var seq = ++showSeq;
    var sameFrame = Boolean(currentClip && currentClip.id === clip.id);
    var backward = Boolean(opts && opts.backward);
    resetTransition();
    stallRetries = 0;
    frozen = false;
    manualPaused = false;
    activeFade = fade;
    frameAskedAt = Date.now();
    lastShowAt = frameAskedAt;
    currentClip = clip;
    previousClip = opts && opts.previous && clip && opts.previous.id !== clip.id ? opts.previous : null;
    nextClip = following && following !== clip ? following : null;
    if (!sameFrame) travel = backward ? 'back' : 'forward';
    intentClip = null;

    if (opts && opts.retry) {
      var retrySlot = next && next !== current ? next : current;
      if (retrySlot !== current && retrySlot.classList.contains('is-outgoing')) sealCurrent();
      pending = retrySlot;
      pendingSrc = src;
      pendingAt = Date.now();
      nextSrc = src;
      retrySlot.classList.remove('is-current', 'is-outgoing', 'is-sealed');
      setPoster(retrySlot, opts && opts.poster);
      loadSource(retrySlot, src, true);
      if (!constrainedLink()) play(retrySlot);
      attemptLoad(retrySlot, seq, src, fade, 'primary', 0);
      return true;
    }

    if (currentSrc === src && current.getAttribute('src') === src) {
      pending = current;
      pendingSrc = src;
      pendingAt = Date.now();
      setPoster(current, opts && opts.poster);
      attemptLoad(current, seq, src, fade, 'primary', 0);
      return true;
    }

    var incoming = next === current ? current : next;
    if (incoming !== current && incoming.classList.contains('is-outgoing')) sealCurrent();
    pending = incoming;
    pendingSrc = src;
    pendingAt = Date.now();
    nextSrc = src;
    incoming.classList.remove('is-current', 'is-outgoing', 'is-sealed');
    if (!(opts && opts.poster) && current !== incoming) setPoster(current, '');
    setPoster(incoming, opts && opts.poster);
    prepare(incoming);
    loadSource(incoming, src);
    if (!constrainedLink()) play(incoming);
    attemptLoad(incoming, seq, src, fade, 'primary', 0);
    return true;
  }

  function setRate(value) {
    var wanted = Number(value);
    if (!isFinite(wanted) || wanted <= 0) return;
    if (wanted !== playbackRate) cancelLoopCrossfade(false);
    playbackRate = wanted;
    if (current) current.playbackRate = playbackRate;
    if (next) next.playbackRate = playbackRate;
    var ghost = loopGhostVideo();
    if (ghost) ghost.playbackRate = playbackRate;
  }

  function pause() {
    manualPaused = true;
    /* Keep the last intent, but start nothing while the stage is paused. */
    window.clearTimeout(deferTimer);
    deferTimer = 0;
    clearStallWatch();
    pauseVideos();
  }

  function reset() {
    ++showSeq;
    resetLoopGhostForScene();
    releaseLoopGhostSource();
    clearLoopSeam(false);
    resetTransition();
    discardDeferred();
    clearStorm();
    clearRapidTempo();
    lastRequestAt = 0;
    currentClip = null;
    nextClip = null;
    previousClip = null;
    displayedClip = null;
    currentSrc = '';
    nextSrc = '';
    lastPromotedClipId = '';
    pending = null;
    pendingSrc = '';
    pendingAt = 0;
    lastStartAt = 0;
    outgoingUntil = 0;
    warmClip = null;
    intentClip = null;
    travel = 'forward';
    window.clearTimeout(warmTimer);
    warmTimer = 0;
    [current, next].forEach(releaseSlot);
  }

  function resume() {
    manualPaused = false;
    resumeVideos();
  }

  function freezeForFinale() {
    manualPaused = true;
    cancelLoopCrossfade(false);
    clearLoopSeam(false);
    discardDeferred();
    clearStorm();
    resetTransition();
    pending = null;
    pendingSrc = '';
    pendingAt = 0;
    outgoingUntil = 0;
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
      next.classList.remove('is-outgoing', 'is-current');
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

  function stats() {
    return {
      loads: loads,
      cuts: cuts,
      pending: Boolean(pending),
      pendingMs: pendingAt ? Date.now() - pendingAt : 0,
      timers: (warmTimer ? 1 : 0) + (stallTimer ? 1 : 0) + (hiResTimer ? 1 : 0) + (hiResSwap ? 1 : 0) +
        handedOff.length + (deferTimer ? 1 : 0) + (stormQuietTimer ? 1 : 0) + (frameGuard ? 1 : 0),
      waiters: readyWaiters.length,
      held: heldShows,
      coalesced: coalescedShows,
      storm: stormActive,
      deferred: Boolean(deferredShow),
      kills: slotKills,
      transitionMs: lastTransitionMs,
      resets: resets,
      direction: travel,
      warm: warmClip ? warmClip.id : null,
      intent: Boolean(intentClip),
      rapid: rapidTempo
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
