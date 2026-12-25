(function () {
  'use strict';
  var enabled = new URLSearchParams(location.search).get('debug') === '1';
  if (!enabled) return;
  var PANEL_VERSION = '238';
  var panel = document.createElement('pre');
  panel.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top, 0px) + 8px);right:8px;z-index:2147483647;background:rgba(0,0,0,.78);color:#fff;font:11px/1.45 monospace;padding:8px;margin:0;border-radius:6px;pointer-events:none;white-space:pre';
  document.body.appendChild(panel);
  var frames = 0, last = performance.now(), prevVideo = null, prevTotal = 0, prevDropped = 0;

  /* Which quality is really on the wire, and what the radio is doing: this is
     the pair that explains a 4G stall. Both come from the browser itself, so
     the panel stays honest when the catalog changes. */
  function networkLine() {
    var conn = null;
    try {
      conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
    } catch (_) {
      conn = null;
    }
    var parts = [];
    if (conn) {
      if (conn.effectiveType) parts.push(String(conn.effectiveType));
      if (conn.type && conn.type !== conn.effectiveType) parts.push(String(conn.type));
      if (typeof conn.downlink === 'number' && isFinite(conn.downlink)) parts.push(conn.downlink + ' Mb/s');
      if (typeof conn.rtt === 'number' && isFinite(conn.rtt)) parts.push(conn.rtt + ' ms');
      if (conn.saveData) parts.push('save-data');
    } else {
      parts.push('no conn API');
    }
    parts.push(navigator.onLine === false ? 'offline' : 'online');
    return parts.join(' \u00b7 ');
  }

  function qualityOf(url) {
    var match = String(url || '').match(/(?:^|[\/_-])(2160|1440|1080|720|540|480)p?(?:[\/_.-]|$)/i);
    return match ? match[1] + 'p' : 'n/a';
  }

  function sourceLine(video, spare) {
    if (!video) return 'none';
    var width = video.videoWidth || 0;
    var height = video.videoHeight || 0;
    var current = width && height
      ? Math.min(width, height) + 'p (' + width + 'x' + height + ')'
      : qualityOf(video.currentSrc || video.getAttribute('src'));
    var following = spare ? qualityOf(spare.currentSrc || spare.getAttribute('src')) : 'idle';
    if (spare && !spare.readyState) following += ' \u00b7 loading';
    return current + ' \u00b7 next ' + following;
  }

  function tick(now) {
    frames++;
    if (now - last >= 1000) {
      var elapsed = (now - last) / 1000;
      var video = document.querySelector('video.is-current');
      var spare = null;
      var slots = document.querySelectorAll('video.player-video');
      for (var s = 0; s < slots.length; s++) {
        if (slots[s] !== video && slots[s].getAttribute('src')) { spare = slots[s]; break; }
      }
      var fps = Math.round(frames / elapsed);
      var heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB (JS)' : 'n/a';
      var videoFps = 'n/a', dropped = 'n/a', ahead = 0;
      if (video) {
        if (video.getVideoPlaybackQuality) {
          var q = video.getVideoPlaybackQuality();
          if (video === prevVideo && q.totalVideoFrames >= prevTotal && q.droppedVideoFrames >= prevDropped) {
            var delta = q.totalVideoFrames - prevTotal, lost = q.droppedVideoFrames - prevDropped;
            videoFps = Math.round(Math.max(0, delta - lost) / elapsed);
            dropped = lost + '/' + delta;
          }
          prevTotal = q.totalVideoFrames; prevDropped = q.droppedVideoFrames;
        }
        for (var i = 0; i < video.buffered.length; i++) {
          if (video.buffered.start(i) <= video.currentTime && video.buffered.end(i) >= video.currentTime) ahead = video.buffered.end(i) - video.currentTime;
        }
      }
      prevVideo = video;
      var sw = navigator.serviceWorker && navigator.serviceWorker.controller;
      var buffer = window.SanctuaryBuffer && typeof window.SanctuaryBuffer.state === 'function'
        ? window.SanctuaryBuffer.state() : null;
      var bufferLine = 'Buffer: ' + ahead.toFixed(1) + ' s';
      if (buffer && buffer.active) {
        bufferLine += ' \u00b7 stall ' + (buffer.since / 1000).toFixed(1) + ' s' + (buffer.note ? ' \u00b7 note' : '');
      } else if (buffer) {
        bufferLine += ' \u00b7 steady';
      }
      panel.textContent = 'Твое пространство v' + PANEL_VERSION + '\n' +
        'SW: ' + (sw ? sw.scriptURL.split('?').pop() : 'none') + '\n' +
        'NET: ' + networkLine() + '\n' +
        'SRC: ' + sourceLine(video, spare) + '\n' +
        bufferLine + '\n' +
        'UI FPS: ' + fps + ' \u00b7 video ' + videoFps + ' \u00b7 drop ' + dropped + '\n' +
        'JS memory: ' + heap + '\n' +
        'Video: ' + (video ? video.videoWidth + 'x' + video.videoHeight + ' \u00b7 ' + (video.paused ? 'paused' : video.readyState < 3 ? 'buffering' : 'playing') + ' \u00b7 rs ' + video.readyState : 'none');
      last = now; frames = 0;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
