/* Yoursanctuary — entrance background loop. One owner for the brand <video>. */
(function () {
  'use strict';

  var video = document.getElementById('brandVideo');
  if (!video) return;

  var motion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var failed = false;

  function showVideo() {
    video.classList.add('is-playing');
    video.classList.remove('is-poster');
  }

  function showPoster() {
    video.classList.remove('is-playing');
    video.classList.add('is-poster');
  }

  function pause() {
    try { video.pause(); } catch (_) {}
  }

  function entryVisible() {
    var entry = document.getElementById('entry');
    return !document.hidden && !document.body.classList.contains('is-inside') && (!entry || !entry.hidden);
  }

  function attempt() {
    if (failed || !entryVisible() || (motion && motion.matches)) return;
    video.muted = true;
    video.defaultPlaybackRate = 0.75;
    video.playbackRate = 0.75;
    var started;
    try {
      started = video.play();
    } catch (_) {
      showPoster();
      return;
    }
    if (started && typeof started.catch === 'function') {
      started.catch(function () { showPoster(); });
    }
  }

  video.addEventListener('playing', showVideo);
  video.addEventListener('loadeddata', function () {
    if (!video.paused && video.readyState >= 2) showVideo();
  });
  video.addEventListener('error', function () {
    failed = true;
    showPoster();
  });

  if (video.error) {
    failed = true;
    showPoster();
  } else if (video.readyState >= 2 && !video.paused) {
    showVideo();
  } else {
    attempt();
  }

  /* A gesture is the only safe start after a blocked autoplay. Never reload
     the source: an interrupted progressive download is exactly what turns a
     slow first byte into a long poster. */
  document.addEventListener('pointerdown', function () {
    if (!failed && video.paused) attempt();
  }, { passive: true });
  document.addEventListener('touchstart', function () {
    if (!failed && video.paused) attempt();
  }, { passive: true });

  function sync() {
    if (motion && motion.matches) {
      pause();
      showPoster();
      return;
    }
    if (!entryVisible()) {
      pause();
      return;
    }
    if (!video.paused || failed) return;
    attempt();
  }

  document.addEventListener('visibilitychange', sync);
  if (motion && motion.addEventListener) motion.addEventListener('change', sync);
  window.addEventListener('pageshow', sync);
  window.addEventListener('pagehide', pause);
  if (document.body && window.MutationObserver) {
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
})();
