/* Yoursanctuary — one approved drop on the wet glass of scene 2. */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var DPR_LIMIT = 2;
  var AUTO_DELAY_MS = 700;
  var RETRY_MS = 140;
  var DROP_SCALE = 0.032;
  var DROP_MIN = 10;
  var DROP_MAX = 30;
  var SLIDE_SECONDS = 9.5;
  var TRAIL_STEP = 5;
  var SEED = 20261206;

  var canvas = null;
  var ctx = null;
  var stage = null;
  var width = 0;
  var height = 0;
  var dpr = 1;
  var active = false;
  var raf = 0;
  var lastTime = 0;
  var startedAt = 0;
  var pausedAt = 0;
  var reduceMotion = false;
  var motionQuery = null;
  var visibilityBound = false;
  var resizeTimer = 0;
  var handlers = {};
  var opt = {};
  var auto = { timer: 0, drop: null, revealed: false, still: false, armAt: 0 };
  var gap = null;
  var trail = [];
  var pendingTap = null;
  var pendingTimer = 0;
  var press = null;
  var seed = SEED;

  var api = {
    init: init,
    start: start,
    stop: stop,
    tap: tap,
    reveal: reveal,
    isActive: isActive,
    snapshot: snapshot
  };
  window.SanctuaryRain = api;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function nowMs() {
    try {
      return performance.now();
    } catch (_) {
      return Date.now();
    }
  }

  function contextFor(element) {
    if (!element || typeof element.getContext !== 'function') return null;
    try {
      return element.getContext('2d');
    } catch (_) {
      return null;
    }
  }

  function init(options) {
    opt = options || {};
    canvas = document.getElementById('rainCanvas');
    stage = document.getElementById('stage');
    if (!canvas) return api;
    ctx = contextFor(canvas);
    if (!ctx) return api;
    bindEnvironment();
    return api;
  }

  function isActive() {
    return active;
  }

  function bindEnvironment() {
    try {
      motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      reduceMotion = Boolean(motionQuery.matches);
      if (motionQuery.addEventListener) motionQuery.addEventListener('change', updateMotionPreference);
      else if (motionQuery.addListener) motionQuery.addListener(updateMotionPreference);
    } catch (_) {
      reduceMotion = false;
    }
    if (visibilityBound) return;
    visibilityBound = true;
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  function updateMotionPreference() {
    reduceMotion = Boolean(motionQuery && motionQuery.matches);
    if (!active) return;
    if (reduceMotion) {
      window.cancelAnimationFrame(raf);
      raf = 0;
      if (auto.timer) {
        window.clearTimeout(auto.timer);
        auto.timer = 0;
        beginAuto();
      }
      paint(nowMs());
      return;
    }
    lastTime = 0;
    startedAt = nowMs();
    render(startedAt);
  }

  function onVisibilityChange() {
    if (!active) return;
    if (document.hidden) {
      pausedAt = nowMs();
      window.cancelAnimationFrame(raf);
      raf = 0;
      return;
    }
    if (pausedAt) {
      startedAt += nowMs() - pausedAt;
      pausedAt = 0;
    }
    if (reduceMotion) {
      paint(nowMs());
      return;
    }
    lastTime = 0;
    render(nowMs());
  }

  function baseRadius() {
    return clamp(Math.min(width, height) * DROP_SCALE, DROP_MIN, DROP_MAX);
  }

  function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function ready(video) {
    return Boolean(video && Number(video.readyState) >= 2 &&
      Number(video.videoWidth) > 0 && Number(video.videoHeight) > 0);
  }

  function bodyVideo() {
    if (typeof opt.body !== 'function') return null;
    try {
      var video = opt.body();
      return ready(video) ? video : null;
    } catch (_) {
      return null;
    }
  }

  function trailVideo() {
    if (typeof opt.source !== 'function') return null;
    try {
      var video = opt.source();
      return ready(video) ? video : null;
    } catch (_) {
      return null;
    }
  }

  function start(options) {
    if (options) {
      for (var key in options) {
        if (Object.prototype.hasOwnProperty.call(options, key)) opt[key] = options[key];
      }
    }
    if (!canvas) init(opt);
    if (!canvas || !ctx) return false;
    if (active) return true;
    active = true;
    width = 0;
    height = 0;
    dpr = 1;
    lastTime = 0;
    pausedAt = 0;
    gap = null;
    trail = [];
    pendingTap = null;
    press = null;
    seed = SEED;
    resetAuto();
    window.clearTimeout(pendingTimer);
    pendingTimer = 0;
    canvas.hidden = false;
    canvas.classList.add('is-visible');
    resize();
    startedAt = nowMs();
    if (stage) stage.classList.add('has-rain');
    bind();
    if (reduceMotion) paint(startedAt);
    else render(startedAt);
    if (typeof opt.onStart === 'function') {
      try { opt.onStart(); } catch (_) {}
    }
    return true;
  }

  function bind() {
    handlers.resize = onResize;
    window.addEventListener('resize', handlers.resize);
  }

  function unbind() {
    window.removeEventListener('resize', handlers.resize);
    window.clearTimeout(resizeTimer);
    resizeTimer = 0;
  }

  function onResize() {
    if (!active) return;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      resizeTimer = 0;
      if (!active) return;
      resize();
      paint(nowMs());
    }, 120);
  }

  function resize() {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var nextWidth = Math.max(1, Math.round(rect.width));
    var nextHeight = Math.max(1, Math.round(rect.height));
    var nextDpr = Math.min(DPR_LIMIT, window.devicePixelRatio || 1);
    if (nextWidth === width && nextHeight === height && nextDpr === dpr) return;
    var sx = width > 0 ? nextWidth / width : 1;
    var sy = height > 0 ? nextHeight / height : 1;
    width = nextWidth;
    height = nextHeight;
    dpr = nextDpr;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (auto.drop) {
      auto.drop.x *= sx;
      auto.drop.y *= sy;
      auto.drop.r = baseRadius() * auto.drop.scale;
    }
    if (press) {
      press.x *= sx;
      press.y *= sy;
    }
    for (var i = 0; i < trail.length; i += 1) {
      trail[i].x *= sx;
      trail[i].y *= sy;
    }
    if (gap) {
      gap.x = clamp(gap.x * sx, width / 6, width - width / 6);
      gap.y = clamp(gap.y * sy, 0, height);
      gap.width = Math.max(24, width / 3);
      gap.height = Math.min(height * 0.72, width * 2.2);
    }
    if (pendingTap) {
      pendingTap.x = clamp(pendingTap.x * sx, 0, width);
      pendingTap.y = clamp(pendingTap.y * sy, 0, height);
    }
  }

  function canAnimate() {
    return active && !document.hidden && !reduceMotion && typeof window.requestAnimationFrame === 'function';
  }

  function render(time) {
    if (!active) return;
    var now = typeof time === 'number' ? time : nowMs();
    if (!lastTime) lastTime = now;
    var dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    update(dt, now);
    paint(now);
    if (!canAnimate()) {
      raf = 0;
      return;
    }
    raf = window.requestAnimationFrame(render);
  }

  function resetAuto() {
    window.clearTimeout(auto.timer);
    auto.timer = 0;
    auto.drop = null;
    auto.revealed = false;
    auto.still = false;
    auto.armAt = 0;
  }

  function reveal() {
    if (!active || auto.revealed || auto.timer || auto.drop || auto.still) return false;
    if (width <= 0 || height <= 0) return false;
    auto.armAt = nowMs();
    auto.timer = window.setTimeout(function () {
      auto.timer = 0;
      if (!active || auto.revealed) return;
      beginAuto();
    }, AUTO_DELAY_MS);
    return true;
  }

  function beginAuto() {
    if (!active || auto.revealed || auto.drop || auto.still || width <= 0 || height <= 0) return false;
    auto.revealed = true;
    if (reduceMotion) {
      auto.still = true;
      auto.drop = {
        x: width * 0.24,
        y: height * 0.42,
        r: baseRadius() * 1.05,
        scale: 1.05,
        stretch: 1,
        phase: 0,
        baseX: width * 0.24,
        wobble: 0
      };
      paint(nowMs());
      return true;
    }
    var radius = baseRadius();
    auto.drop = {
      x: width * 0.24,
      y: height * 0.13,
      r: radius,
      scale: 1,
      stretch: 1,
      phase: random() * TAU,
      baseX: width * 0.24,
      wobble: Math.min(10, width * 0.014)
    };
    trail = [{ x: auto.drop.x, y: Math.max(0, auto.drop.y - radius * 2.2) }];
    lastTime = 0;
    if (!canAnimate()) paint(nowMs());
    return true;
  }

  function update(dt, now) {
    var i;
    if (auto.drop && !auto.still) {
      var drop = auto.drop;
      drop.y += (height / SLIDE_SECONDS) * dt;
      drop.x = drop.baseX + Math.sin((drop.y + drop.phase) / 92) * drop.wobble;
      drop.stretch = 1 + Math.min(0.16, (drop.y / height) * 0.16);
      var tailY = drop.y - drop.r * 1.9 * drop.stretch;
      var last = trail.length ? trail[trail.length - 1] : null;
      if (!last || Math.abs(last.y - tailY) >= TRAIL_STEP) {
        trail.push({ x: drop.x, y: Math.max(-40, tailY) });
        if (trail.length > 260) trail.shift();
      }
      if (drop.y - drop.r > height + 48) {
        auto.drop = null;
      }
    }
    if (press && now - press.at > 900) press = null;
    if (gap && now - gap.openedAt < 260) {
      gap.grow = clamp((now - gap.openedAt) / 260, 0, 1);
    } else if (gap) {
      gap.grow = 1;
    }
    if (pendingTap && !pendingTimer) ensurePending();
    for (i = trail.length - 1; i >= 0; i -= 1) {
      if (trail[i].y > height + 80) trail.splice(i, 1);
    }
  }

  function paint(now) {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    drawGap(now);
    drawTrail(now);
    drawDrop();
    drawPress();
  }

  function cropGap(video, dx, dy, dw, dh) {
    var vw = Number(video.videoWidth) || 0;
    var vh = Number(video.videoHeight) || 0;
    if (!vw || !vh || !width || !height) return null;
    var scale = Math.max(width / vw, height / vh);
    var offsetX = (width - vw * scale) / 2;
    var offsetY = (height - vh * scale) / 2;
    return {
      sx: (dx - offsetX) / scale,
      sy: (dy - offsetY) / scale,
      sw: dw / scale,
      sh: dh / scale
    };
  }

  function drawCover(video, dx, dy, dw, dh, zoom, shiftX, shiftY) {
    var source = cropGap(video, dx, dy, dw, dh);
    if (!source) return false;
    var z = zoom || 1;
    if (z !== 1) {
      var cx = source.sx + source.sw / 2;
      var cy = source.sy + source.sh / 2;
      source.sw /= z;
      source.sh /= z;
      source.sx = cx - source.sw / 2 + (shiftX || 0);
      source.sy = cy - source.sh / 2 + (shiftY || 0);
    }
    ctx.drawImage(video, source.sx, source.sy, source.sw, source.sh, dx, dy, dw, dh);
    return true;
  }

  function gapPath(target, grow) {
    var halfW = target.width / 2;
    var halfH = target.height / 2;
    var top = target.y - halfH;
    var bottom = target.y + halfH;
    var steps = 20;
    var left = [];
    var right = [];
    var i;
    for (i = 0; i <= steps; i += 1) {
      var ratio = i / steps;
      var y = top + (bottom - top) * ratio;
      var pinch = Math.sin(ratio * Math.PI) * 0.12;
      var sway = Math.sin(ratio * 5.2 + target.openedAt * 0.0002) * halfW * 0.08;
      var w = halfW * (1 - pinch) * (0.6 + 0.4 * (grow === undefined ? 1 : grow));
      left.push({ x: target.x - w + sway, y: y });
      right.push({ x: target.x + w + sway * 0.6, y: y });
    }
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (i = 1; i < left.length; i += 1) ctx.lineTo(left[i].x, left[i].y);
    for (i = right.length - 1; i >= 0; i -= 1) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath();
  }

  function drawGap(now) {
    if (!gap) return;
    var video = trailVideo();
    if (!video) return;
    var grow = gap.grow === undefined ? 1 : gap.grow;
    ctx.save();
    gapPath(gap, grow);
    ctx.clip();
    var left = gap.x - gap.width / 2;
    var top = gap.y - gap.height / 2;
    drawCover(video, left, top, gap.width, gap.height, 1);
    ctx.restore();
    ctx.save();
    gapPath(gap, grow);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(232,242,246,0.22)';
    ctx.stroke();
    ctx.restore();
  }

  function trailHalf(index) {
    var wave = 0.5 + 0.5 * Math.sin(index * 0.63 + 1.7);
    return Math.max(0.65, baseRadius() * (0.075 + wave * 0.075));
  }

  function trailPath() {
    if (trail.length < 2) return false;
    var i;
    var half;
    ctx.beginPath();
    half = trailHalf(0);
    ctx.moveTo(trail[0].x - half, trail[0].y);
    for (i = 1; i < trail.length; i += 1) {
      half = trailHalf(i);
      ctx.lineTo(trail[i].x - half, trail[i].y);
    }
    for (i = trail.length - 1; i >= 0; i -= 1) {
      half = trailHalf(i);
      ctx.lineTo(trail[i].x + half, trail[i].y);
    }
    ctx.closePath();
    return true;
  }

  function drawTrail(now) {
    if (trail.length < 2) return;
    var first = trail[0];
    var last = trail[trail.length - 1];
    var minY = Math.min(first.y, last.y);
    var maxY = Math.max(first.y, last.y);
    var video = trailVideo();
    if (video) {
      ctx.save();
      if (!trailPath()) {
        ctx.restore();
        return;
      }
      ctx.clip();
      drawCover(video, 0, minY, width, Math.max(1, maxY - minY), 1);
      ctx.restore();
    }
    ctx.save();
    if (!trailPath()) {
      ctx.restore();
      return;
    }
    ctx.lineWidth = Math.max(0.7, baseRadius() * 0.05);
    ctx.strokeStyle = video ? 'rgba(238,247,250,0.18)' : 'rgba(18,26,30,0.22)';
    ctx.stroke();
    ctx.restore();
  }

  function dropPath(drop) {
    var r = drop.r;
    var s = drop.stretch || 1;
    var x = drop.x;
    var y = drop.y;
    ctx.beginPath();
    ctx.moveTo(x + r * 0.1, y - r * 2.25 * s);
    ctx.bezierCurveTo(x + r * 0.14, y - r * 1.7 * s, x + r * 0.4, y - r * 1.2 * s,
      x + r * 0.92, y - r * 0.3 * s);
    ctx.bezierCurveTo(x + r * 1.12, y + r * 0.3 * s, x + r * 1.08, y + r * 1.0 * s,
      x + r * 0.48, y + r * 1.42 * s);
    ctx.bezierCurveTo(x + r * 0.1, y + r * 1.66 * s, x - r * 0.36, y + r * 1.58 * s,
      x - r * 0.7, y + r * 1.2 * s);
    ctx.bezierCurveTo(x - r * 1.08, y + r * 0.7 * s, x - r * 1.0, y - r * 0.2 * s,
      x - r * 0.78, y - r * 0.62 * s);
    ctx.bezierCurveTo(x - r * 0.42, y - r * 1.26 * s, x - r * 0.02, y - r * 1.78 * s,
      x + r * 0.1, y - r * 2.25 * s);
    ctx.closePath();
  }

  function dropHighlights(drop) {
    var r = drop.r;
    var s = drop.stretch || 1;
    var x = drop.x;
    var y = drop.y;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.55, r * 0.045);
    ctx.strokeStyle = 'rgba(246,251,253,0.24)';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.74, y - r * 0.7 * s);
    ctx.bezierCurveTo(x - r * 0.98, y - r * 0.25 * s, x - r * 0.99, y + r * 0.12 * s,
      x - r * 0.84, y + r * 0.4 * s);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(246,251,253,0.18)';
    ctx.beginPath();
    ctx.moveTo(x + r * 0.68, y + r * 0.74 * s);
    ctx.bezierCurveTo(x + r * 0.82, y + r * 1.0 * s, x + r * 0.58, y + r * 1.2 * s,
      x + r * 0.32, y + r * 1.3 * s);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(248,252,254,0.3)';
    ctx.beginPath();
    ctx.moveTo(x + r * 0.02, y - r * 1.92 * s);
    ctx.lineTo(x + r * 0.05, y - r * 1.58 * s);
    ctx.stroke();
    ctx.restore();
  }

  function drawDrop() {
    var drop = auto.drop;
    if (!drop) return;
    var video = bodyVideo();
    ctx.save();
    dropPath(drop);
    ctx.clip();
    if (video) {
      drawCover(video, drop.x - drop.r * 1.2, drop.y - drop.r * 2.3, drop.r * 2.4, drop.r * 3.9,
        1.09, drop.r * 0.02, -drop.r * 0.02);
      if (ctx.createLinearGradient) {
        var shade = ctx.createLinearGradient(0, drop.y + drop.r * 0.1, 0, drop.y + drop.r * 1.6);
        shade.addColorStop(0, 'rgba(5,9,11,0)');
        shade.addColorStop(0.62, 'rgba(5,9,11,0.18)');
        shade.addColorStop(1, 'rgba(5,9,11,0.38)');
        ctx.fillStyle = shade;
        ctx.fillRect(drop.x - drop.r * 1.3, drop.y - drop.r * 0.2, drop.r * 2.6, drop.r * 2);
      }
    } else {
      ctx.fillStyle = 'rgba(10,16,20,0.2)';
      ctx.fillRect(drop.x - drop.r * 1.2, drop.y - drop.r * 2.3, drop.r * 2.4, drop.r * 3.9);
    }
    ctx.restore();
    dropHighlights(drop);
  }

  function pressPath(point) {
    var radius = clamp(Math.min(width, height) * 0.072, 14, 34);
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - radius * 1.12);
    ctx.bezierCurveTo(point.x + radius * 0.62, point.y - radius * 0.92,
      point.x + radius * 0.98, point.y + radius * 0.22, point.x + radius * 0.36, point.y + radius * 0.96);
    ctx.bezierCurveTo(point.x + radius * 0.06, point.y + radius * 1.18,
      point.x - radius * 0.46, point.y + radius * 0.94, point.x - radius * 0.86, point.y + radius * 0.28);
    ctx.bezierCurveTo(point.x - radius * 1.08, point.y - radius * 0.26,
      point.x - radius * 0.44, point.y - radius * 0.96, point.x, point.y - radius * 1.12);
    ctx.closePath();
    return radius;
  }

  function drawPress() {
    if (!press) return;
    var video = bodyVideo();
    var radius = pressPath(press);
    ctx.save();
    pressPath(press);
    ctx.clip();
    if (video) {
      drawCover(video, press.x - radius, press.y - radius, radius * 2, radius * 2, 1.14, 0, 0);
    } else {
      ctx.fillStyle = 'rgba(12,19,23,0.22)';
      ctx.fillRect(press.x - radius, press.y - radius, radius * 2, radius * 2);
    }
    ctx.restore();
    ctx.save();
    pressPath(press);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(244,250,252,0.3)';
    ctx.stroke();
    ctx.restore();
  }

  function tap(x, y, video) {
    if (!active || !ctx) return false;
    var px = Number(x);
    var py = Number(y);
    var rect = canvas && typeof canvas.getBoundingClientRect === 'function'
      ? canvas.getBoundingClientRect()
      : { left: 0, top: 0 };
    var point = {
      x: clamp(isFinite(px) ? px - (Number(rect.left) || 0) : width / 2, 0, width),
      y: clamp(isFinite(py) ? py - (Number(rect.top) || 0) : height / 2, 0, height)
    };
    press = { x: point.x, y: point.y, at: nowMs() };
    if (ready(video)) {
      openGap(point);
      pendingTap = null;
      window.clearTimeout(pendingTimer);
      pendingTimer = 0;
    } else {
      pendingTap = point;
      ensurePending();
    }
    if (typeof opt.onGesturePrime === 'function') {
      try { opt.onGesturePrime(); } catch (_) {}
    }
    if (!canAnimate()) paint(nowMs());
    else lastTime = 0;
    return true;
  }

  function openGap(point) {
    var gapWidth = Math.max(24, width / 3);
    var gapHeight = Math.min(height * 0.72, width * 2.2);
    gap = {
      x: clamp(point.x, gapWidth / 2 + 4, width - gapWidth / 2 - 4),
      y: clamp(point.y, 0, height),
      width: gapWidth,
      height: gapHeight,
      openedAt: nowMs(),
      grow: reduceMotion ? 1 : 0
    };
    pendingTap = null;
    press = null;
    return true;
  }

  function ensurePending() {
    if (!active || pendingTimer || !pendingTap) return;
    pendingTimer = window.setTimeout(function () {
      pendingTimer = 0;
      if (!active || !pendingTap) return;
      var video = trailVideo();
      if (video) {
        openGap(pendingTap);
        if (!canAnimate()) paint(nowMs());
        return;
      }
      ensurePending();
    }, RETRY_MS);
  }

  function stop() {
    if (!active) return;
    active = false;
    window.cancelAnimationFrame(raf);
    raf = 0;
    lastTime = 0;
    pausedAt = 0;
    window.clearTimeout(resizeTimer);
    resizeTimer = 0;
    window.clearTimeout(pendingTimer);
    pendingTimer = 0;
    unbind();
    resetAuto();
    gap = null;
    trail = [];
    pendingTap = null;
    press = null;
    if (ctx) ctx.clearRect(0, 0, width, height);
    if (canvas) {
      canvas.classList.remove('is-visible');
      canvas.hidden = true;
    }
    if (stage) stage.classList.remove('has-rain');
  }

  function snapshot() {
    return {
      active: active,
      drops: auto.drop ? 1 : 0,
      flowing: auto.drop && !auto.still ? 1 : 0,
      still: auto.still,
      drop: auto.drop ? { x: Math.round(auto.drop.x), y: Math.round(auto.drop.y) } : null,
      trail: trail.length,
      gap: Boolean(gap),
      gapWidth: gap ? Math.round(gap.width) : 0,
      pending: Boolean(pendingTap),
      pendingAt: pendingTap ? { x: Math.round(pendingTap.x), y: Math.round(pendingTap.y) } : null,
      press: Boolean(press),
      revealed: auto.revealed,
      reduced: reduceMotion
    };
  }
})();
