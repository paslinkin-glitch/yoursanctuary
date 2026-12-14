/* Yoursanctuary — buffering veil (v173). */
(function () {
  'use strict';

  /* A stall is never announced with a spinner or a percentage. The visible
     frame sinks fifteen percent into the stage anthracite over one second;
     after two seconds a single silk line appears near the bottom. Both fade
     out the moment the frame really moves again. This module only reads media
     events and toggles its own two overlays: the player keeps owning the
     pipeline. */

  var NOTE_DELAY_MS = 2000;
  var ADVANCE_S = 0.15;
  var NOTE_RU = 'Настраиваем кадры...';
  var NOTE_EN = 'Tuning the frames...';

  var veil = null;
  var note = null;
  var stage = null;
  var stalledVideo = null;
  var stalledAt = 0;
  var noteTimer = 0;
  var active = false;
  var activeSince = 0;
  var started = false;

  function byId(id) {
    return document.getElementById(id);
  }

  function sessionOpen() {
    var body = document.body;
    if (!body || !body.classList) return false;
    if (!body.classList.contains('is-inside')) return false;
    if (body.classList.contains('is-finale-open')) return false;
    if (document.hidden) return false;
    if (stage && stage.classList) {
      if (stage.classList.contains('is-paused')) return false;
      if (stage.classList.contains('is-error')) return false;
    }
    return true;
  }

  function noteText() {
    var lang = document.documentElement && document.documentElement.lang;
    return lang === 'en' ? NOTE_EN : NOTE_RU;
  }

  function arm(video) {
    if (!video || active) return;
    if (!sessionOpen()) return;
    if (!video.classList || !video.classList.contains('is-current')) return;
    if (video.paused) return;
    active = true;
    activeSince = Date.now();
    stalledVideo = video;
    stalledAt = Number(video.currentTime) || 0;
    if (veil) veil.classList.add('is-buffering');
    noteTimer = window.setTimeout(revealNote, NOTE_DELAY_MS);
  }

  function revealNote() {
    noteTimer = 0;
    if (!active) return;
    if (!sessionOpen()) {
      settle();
      return;
    }
    if (!note) return;
    note.textContent = noteText();
    note.setAttribute('aria-hidden', 'false');
    note.classList.add('is-visible');
  }

  function settle() {
    if (noteTimer) {
      window.clearTimeout(noteTimer);
      noteTimer = 0;
    }
    if (!active) return;
    active = false;
    stalledVideo = null;
    stalledAt = 0;
    if (veil) veil.classList.remove('is-buffering');
    if (note) {
      note.classList.remove('is-visible');
      note.setAttribute('aria-hidden', 'true');
    }
  }

  function onStall(event) {
    arm(event && event.target ? event.target : this);
  }

  function onPlay(event) {
    var video = event && event.target ? event.target : this;
    if (active && video === stalledVideo) settle();
  }

  function onPause(event) {
    var video = event && event.target ? event.target : this;
    if (active && video === stalledVideo) settle();
  }

  function onError(event) {
    var video = event && event.target ? event.target : this;
    if (active && video === stalledVideo) settle();
  }

  function onTimeUpdate(event) {
    if (!active) return;
    var video = event && event.target ? event.target : this;
    if (video !== stalledVideo) {
      /* A scene handover replaced the slot: the new picture is live. */
      if (video.classList && video.classList.contains('is-current') && !video.paused) settle();
      return;
    }
    if (!video.classList || !video.classList.contains('is-current') || video.paused) return;
    if ((Number(video.currentTime) || 0) > stalledAt + ADVANCE_S) settle();
  }

  function watch(video) {
    if (!video || !video.addEventListener) return;
    video.addEventListener('waiting', onStall);
    video.addEventListener('stalled', onStall);
    video.addEventListener('playing', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('error', onError);
    video.addEventListener('ended', onPause);
    video.addEventListener('timeupdate', onTimeUpdate);
  }

  var api = {
    active: function () { return active; },
    noteVisible: function () { return Boolean(note && note.classList.contains('is-visible')); },
    state: function () {
      return {
        active: active,
        note: Boolean(note && note.classList.contains('is-visible')),
        since: active ? Math.max(0, Date.now() - activeSince) : 0,
        video: stalledVideo && stalledVideo.id ? stalledVideo.id : null
      };
    },
    settle: settle
  };

  function start() {
    if (started) return;
    started = true;
    veil = byId('videoBufferVeil');
    note = byId('videoBufferNote');
    stage = byId('stage');
    watch(byId('playerCurrent'));
    watch(byId('playerNext'));
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) settle();
    });
  }

  window.SanctuaryBuffer = api;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
