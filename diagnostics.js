(function () {
  'use strict';
  var enabled = new URLSearchParams(location.search).get('debug') === '1';
  if (!enabled) return;
  var panel = document.createElement('pre');
  panel.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top, 0px) + 8px);right:8px;z-index:2147483647;background:rgba(0,0,0,.78);color:#fff;font:11px/1.4 monospace;padding:8px;margin:0;border-radius:6px;pointer-events:none;white-space:pre';
  document.body.appendChild(panel);
  var frames = 0, last = performance.now(), prevVideo = null, prevTotal = 0, prevDropped = 0;
  function tick(now) {
    frames++;
    if (now - last >= 1000) {
      var elapsed = (now - last) / 1000;
      var video = document.querySelector('video.is-current');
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
      panel.textContent = 'YOURSANCTUARY v121\nSW: ' + (sw ? sw.scriptURL.split('?').pop() : 'none') + '\nUI FPS: ' + fps + '\nVideo FPS: ' + videoFps + '\nDropped: ' + dropped + '\nJS memory: ' + heap + '\nBuffer: ' + ahead.toFixed(1) + ' s\nVideo: ' + (video ? video.videoWidth + 'x' + video.videoHeight + ' | ' + (video.paused ? 'paused' : video.readyState < 3 ? 'buffering' : 'playing') : 'none');
      last = now; frames = 0;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
