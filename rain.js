/* Yoursanctuary — rain on the glass. */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var DPR_LIMIT = 2;
  var DROP_COUNT = 8;
  var GAP_MS = 950;
  var TRAIL_MS = 720;
  var AUTO_DELAY_MS = 700;
  var AUTO_FALL = 34;
  var FLOW_GRAVITY = 210;
  var FLOW_MAX = 390;
  var SEED = 20261202;

  var canvas = null;
  var ctx = null;
  var stage = null;
  var sprite = null;
  var width = 0;
  var height = 0;
  var dpr = 1;
  var drops = [];
  var trails = [];
  var gap = null;
  var manualGap = null;
  var auto = { timer: 0, retry: 0, drop: null, pending: null, revealed: false, still: false };
  var gapTimer = 0;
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
    buildSprite();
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
      paint(nowMs());
      if (gap) scheduleGapClear();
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
      if (gap) scheduleGapClear();
      return;
    }
    lastTime = 0;
    render(nowMs());
  }

  function buildSprite() {
    sprite = document.createElement('canvas');
    sprite.width = 128;
    sprite.height = 128;
    var paint = contextFor(sprite);
    if (!paint) return;
    var half = 64;
    var gradient = paint.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, 'rgba(255,255,255,0.46)');
    gradient.addColorStop(0.32, 'rgba(238,246,248,0.32)');
    gradient.addColorStop(0.66, 'rgba(222,234,238,0.12)');
    gradient.addColorStop(1, 'rgba(210,226,232,0)');
    paint.fillStyle = gradient;
    paint.fillRect(0, 0, 128, 128);
  }

  function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function baseRadius() {
    return clamp(Math.min(width, height) * 0.028, 8, 26);
  }

  function edgeDrop() {
    var left = random() < 0.5;
    var radius = baseRadius() * (0.72 + random() * 0.7);
    var x = left ? width * (0.045 + random() * 0.12) : width * (0.835 + random() * 0.12);
    var y = height * (0.1 + random() * 0.78);
    return {
      x: x,
      y: y,
      r: radius,
      alpha: 0.4 + random() * 0.24,
      phase: random() * TAU,
      flow: false,
      vy: 0,
      tailY: y
    };
  }

  function seedDrops() {
    drops = [];
    seed = SEED;
    for (var i = 0; i < DROP_COUNT; i += 1) drops.push(edgeDrop());
  }

  function resize() {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var nextWidth = Math.max(1, Math.round(rect.width));
    var nextHeight = Math.max(1, Math.round(rect.height));
    var nextDpr = Math.min(DPR_LIMIT, window.devicePixelRatio || 1);
    if (nextWidth === width && nextHeight === height && nextDpr === dpr) return;
    var previousWidth = width;
    var previousHeight = height;
    var sx = 1;
    var sy = 1;
    width = nextWidth;
    height = nextHeight;
    dpr = nextDpr;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (previousWidth > 0 && previousHeight > 0) {
      sx = width / previousWidth;
      sy = height / previousHeight;
      for (var i = 0; i < drops.length; i += 1) {
        drops[i].x *= sx;
        drops[i].y *= sy;
        drops[i].tailY *= sy;
      }
      for (var t = 0; t < trails.length; t += 1) {
        trails[t].x *= sx;
        trails[t].y0 *= sy;
        trails[t].y1 *= sy;
      }
    }
    if (!drops.length) seedDrops();
    manualGap = rescaleGap(manualGap, sx, sy);
    gap = rescaleGap(gap, sx, sy);
  }

  function spawnIdle() {
    if (drops.length >= DROP_COUNT + 2) return;
    drops.push(edgeDrop());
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
    lastTime = 0;
    pausedAt = 0;
    trails = [];
    gap = null;
    manualGap = null;
    resetAuto();
    window.clearTimeout(gapTimer);
    gapTimer = 0;
    canvas.hidden = false;
    canvas.classList.add('is-visible');
    resize();
    if (!drops.length) seedDrops();
    startedAt = nowMs();
    if (stage) stage.classList.add('has-rain');
    bind();
    render(startedAt);
    if (typeof opt.onStart === 'function') {
      try { opt.onStart(); } catch (_) {}
    }
    return true;
  }

  function onResize() {
    if (!active) return;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      resizeTimer = 0;
      if (!active) return;
      resize();
      if (!canAnimate()) paint(nowMs());
    }, 120);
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

  function update(dt, now) {
    var i;
    for (i = trails.length - 1; i >= 0; i -= 1) {
      if (now >= trails[i].until) trails.splice(i, 1);
    }
    if (gap && now - gap.started >= gap.duration) gap = null;

    for (i = 0; i < drops.length; i += 1) {
      if (drops[i].flow) continue;
      drops[i].y += dt * 0.5;
      if (drops[i].y > height * 0.94) drops[i].y = height * 0.94;
    }

    var flowing = drops.filter(function (drop) { return drop.flow; });
    for (i = 0; i < flowing.length; i += 1) {
      var drop = flowing[i];
      if (drops.indexOf(drop) === -1) continue;
      drop.vy = Math.min(FLOW_MAX, drop.vy + FLOW_GRAVITY * dt);
      drop.y += drop.vy * dt;
      drop.x += Math.sin((drop.y + drop.phase) / 46) * 6 * dt;
      drop.r = Math.max(baseRadius() * 0.5, drop.r * (1 - 0.045 * dt));

      for (var j = drops.length - 1; j >= 0; j -= 1) {
        var other = drops[j];
        if (other === drop || other.flow) continue;
        var dx = other.x - drop.x;
        var dy = other.y - drop.y;
        if (dx * dx + dy * dy > Math.pow(drop.r * 0.9 + other.r * 0.8, 2)) continue;
        var combined = Math.sqrt(drop.r * drop.r + other.r * other.r);
        var weight = drop.r * drop.r + other.r * other.r;
        drop.x = (drop.x * drop.r * drop.r + other.x * other.r * other.r) / weight;
        drop.y = (drop.y * drop.r * drop.r + other.y * other.r * other.r) / weight;
        drop.r = Math.min(baseRadius() * 2.3, combined);
        drop.vy = Math.max(drop.vy, other.vy);
        drops.splice(j, 1);
        spawnIdle();
      }

      if (drop.y - drop.r > height + 30) {
        trails.push({
          x: drop.x,
          y0: drop.tailY,
          y1: drop.y,
          width: Math.max(1, drop.r * 0.85),
          alpha: 0.22,
          until: now + TRAIL_MS
        });
        var at = drops.indexOf(drop);
        if (at !== -1) drops.splice(at, 1);
        spawnIdle();
      }
    }

    advanceAuto();
  }

  function paint(now) {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    drawGap(now);
    drawTrails(now);
    if (auto.still && auto.pending) drawStillTrail(auto.pending);
    for (var i = 0; i < drops.length; i += 1) drawDrop(drops[i], now);
  }

  function drawGap(now) {
    if (manualGap) drawSurface(manualGap, 0.96);
    if (!gap) return;
    var progress = (now - gap.started) / gap.duration;
    if (progress < 0 || progress >= 1) {
      gap = null;
      return;
    }
    var fade = reduceMotion ? 1 : Math.min(1, progress * 5, (1 - progress) * 3.2);
    drawSurface(gap, Math.max(0, fade) * 0.94);
  }

  function drawSurface(target, alpha) {
    if (!target || !target.surface) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(target.surface, target.x - target.radius, target.y - target.radius,
      target.radius * 2, target.radius * 2);
    ctx.globalAlpha = 1;
  }

  function drawStillTrail(point) {
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = 'rgba(226,238,242,0.9)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - 58);
    ctx.lineTo(point.x, point.y + 58);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawTrails(now) {
    for (var i = 0; i < trails.length; i += 1) {
      var trail = trails[i];
      var left = Math.max(0, trail.until - now) / TRAIL_MS;
      ctx.globalAlpha = trail.alpha * left;
      ctx.strokeStyle = 'rgba(226,238,242,0.9)';
      ctx.lineWidth = trail.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(trail.x, trail.y0);
      ctx.lineTo(trail.x, trail.y1);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawDrop(drop, now) {
    var breathe = reduceMotion ? 1 : 1 + Math.sin(now * 0.0012 + drop.phase) * 0.018;
    var radius = drop.r * breathe;
    ctx.globalAlpha = drop.alpha;
    if (sprite) ctx.drawImage(sprite, drop.x - radius * 1.6, drop.y - radius * 1.6, radius * 3.2, radius * 3.2);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.ellipse(drop.x, drop.y, radius * 0.84, radius, 0, 0, TAU);
    ctx.fillStyle = 'rgba(202,218,224,0.12)';
    ctx.fill();
    ctx.lineWidth = Math.max(0.7, radius * 0.075);
    ctx.strokeStyle = 'rgba(242,248,250,' + (drop.alpha * 0.62).toFixed(3) + ')';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(drop.x - radius * 0.27, drop.y - radius * 0.32, radius * 0.19, radius * 0.29, -0.5, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.fill();
    if (drop.flow) {
      ctx.globalAlpha = 0.16;
      ctx.strokeStyle = 'rgba(226,238,242,0.9)';
      ctx.lineWidth = Math.max(1, radius * 0.8);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.tailY);
      ctx.lineTo(drop.x, drop.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function mergeAt(point) {
    var candidates = [];
    for (var i = 0; i < drops.length; i += 1) {
      if (drops[i].flow) continue;
      var dx = drops[i].x - point.x;
      var dy = drops[i].y - point.y;
      candidates.push({ index: i, distance: dx * dx + dy * dy });
    }
    candidates.sort(function (a, b) { return a.distance - b.distance; });
    if (!candidates.length) {
      var fresh = {
        x: point.x,
        y: point.y,
        r: baseRadius() * 1.5,
        alpha: 0.62,
        phase: random() * TAU,
        flow: true,
        vy: 52,
        tailY: point.y
      };
      drops.push(fresh);
      return fresh;
    }
    var nearest = candidates[0];
    var picks = [nearest];
    for (var c = 1; c < candidates.length && picks.length < 2; c += 1) {
      var sideDrop = drops[candidates[c].index];
      if (Math.abs(sideDrop.x - drops[nearest.index].x) > width * 0.2) continue;
      picks.push(candidates[c]);
    }

    var weight = 0;
    var mx = 0;
    var my = 0;
    var radius = 0;
    for (var p = 0; p < picks.length; p += 1) {
      var drop = drops[picks[p].index];
      var w = drop.r * drop.r;
      weight += w;
      mx += drop.x * w;
      my += drop.y * w;
      radius += drop.r * drop.r;
    }
    var merged = {
      x: (mx / weight) * 0.7 + point.x * 0.3,
      y: (my / weight) * 0.7 + point.y * 0.3,
      r: Math.min(baseRadius() * 2.2, Math.max(baseRadius() * 1.25, Math.sqrt(radius) * 1.12)),
      alpha: 0.72,
      phase: random() * TAU,
      flow: true,
      vy: 48 + random() * 26,
      tailY: my / weight
    };
    for (var q = picks.length - 1; q >= 0; q -= 1) drops.splice(picks[q].index, 1);
    drops.push(merged);
    spawnIdle();
    return merged;
  }

  function coverFor(video) {
    var videoWidth = Number(video.videoWidth) || 0;
    var videoHeight = Number(video.videoHeight) || 0;
    if (!videoWidth || !videoHeight || !width || !height) return null;
    var scale = Math.max(width / videoWidth, height / videoHeight);
    return {
      scale: scale,
      offsetX: (width - videoWidth * scale) / 2,
      offsetY: (height - videoHeight * scale) / 2
    };
  }

  function maskSurface(paintCtx, size, spreadX, spreadY) {
    var half = size / 2;
    paintCtx.globalCompositeOperation = 'destination-in';
    paintCtx.save();
    paintCtx.translate(half, half);
    paintCtx.scale(spreadX, spreadY);
    var mask = paintCtx.createRadialGradient(0, 0, half * 0.56, 0, 0, half);
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(0.74, 'rgba(0,0,0,0.96)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    paintCtx.fillStyle = mask;
    paintCtx.fillRect(-size, -size, size * 2, size * 2);
    paintCtx.restore();
    paintCtx.globalCompositeOperation = 'source-over';
  }

  function cropGap(target) {
    if (!target) return false;
    var video = target.video;
    if (!video || Number(video.readyState) < 2) return false;
    var cover = coverFor(video);
    if (!cover) return false;
    var region = target.radius * 2;
    var size = Math.max(2, Math.ceil(region * dpr));
    var surface = document.createElement('canvas');
    surface.width = size;
    surface.height = size;
    var paintCtx = contextFor(surface);
    if (!paintCtx) return false;
    try {
      paintCtx.drawImage(
        video,
        (target.x - target.radius - cover.offsetX) / cover.scale,
        (target.y - target.radius - cover.offsetY) / cover.scale,
        region / cover.scale,
        region / cover.scale,
        0, 0, size, size
      );
      if (target.narrow) maskSurface(paintCtx, size, 0.58, 1.22);
      else maskSurface(paintCtx, size, 1, 1);
    } catch (_) {
      return false;
    }
    target.surface = surface;
    return true;
  }

  function openGap(point, video, options) {
    var opts = options || {};
    if (!video || Number(video.readyState) < 2) return false;
    var radius = opts.radius ? Math.max(12, opts.radius) : Math.max(52, width / 6);
    var target = {
      video: video,
      x: point.x,
      y: point.y,
      radius: radius,
      narrow: Boolean(opts.narrow),
      persistent: Boolean(opts.persistent),
      started: nowMs(),
      duration: opts.persistent ? 0 : GAP_MS,
      surface: null
    };
    if (!cropGap(target)) return false;
    if (target.persistent) {
      manualGap = target;
      gap = null;
    } else {
      gap = target;
    }
    return true;
  }

  function rescaleGap(target, rx, ry) {
    if (!target) return null;
    target.x *= rx;
    target.y *= ry;
    target.radius = target.narrow ? Math.max(34, width / 11) : Math.max(52, width / 6);
    if (!cropGap(target)) return null;
    return target;
  }

  function sourceVideo() {
    if (typeof opt.source !== 'function') return null;
    try {
      var video = opt.source();
      return video && Number(video.readyState) >= 2 ? video : null;
    } catch (_) {
      return null;
    }
  }

  function resetAuto() {
    window.clearTimeout(auto.timer);
    window.clearTimeout(auto.retry);
    auto.timer = 0;
    auto.retry = 0;
    auto.drop = null;
    auto.pending = null;
    auto.revealed = false;
    auto.still = false;
  }

  function cancelAuto() {
    window.clearTimeout(auto.timer);
    window.clearTimeout(auto.retry);
    auto.timer = 0;
    auto.retry = 0;
    auto.drop = null;
    auto.pending = null;
    auto.revealed = true;
  }

  function reveal() {
    if (!active || auto.revealed || auto.timer || auto.drop) return false;
    auto.timer = window.setTimeout(function () {
      auto.timer = 0;
      if (!active || auto.revealed) return;
      beginAuto();
    }, AUTO_DELAY_MS);
    return true;
  }

  function beginAuto() {
    if (!active || auto.revealed || width <= 0 || height <= 0) return false;
    if (reduceMotion) {
      auto.still = true;
      auto.pending = { x: width * 0.24, y: height * 0.46 };
      if (!openAuto(auto.pending)) ensureAutoRetry();
      paint(nowMs());
      return true;
    }
    var startY = height * 0.18;
    auto.drop = {
      x: width * 0.24,
      y: startY,
      r: Math.max(baseRadius(), Math.min(baseRadius() * 1.55, 30)),
      alpha: 0.82,
      phase: random() * TAU,
      flow: true,
      vy: 46,
      tailY: startY
    };
    drops.push(auto.drop);
    lastTime = 0;
    if (!canAnimate()) paint(nowMs());
    return true;
  }

  function openAuto(point) {
    if (!point || auto.revealed) return false;
    var video = sourceVideo();
    if (!video) return false;
    var opened = openGap(point, video, { narrow: true, radius: Math.max(34, width / 11) });
    if (!opened) return false;
    auto.revealed = true;
    auto.pending = null;
    auto.drop = null;
    window.clearTimeout(auto.retry);
    auto.retry = 0;
    if (!canAnimate()) scheduleGapClear();
    return true;
  }

  function ensureAutoRetry() {
    if (!active || auto.retry || auto.revealed || !auto.pending) return;
    auto.retry = window.setTimeout(function () {
      auto.retry = 0;
      if (!active || auto.revealed || !auto.pending) return;
      if (openAuto(auto.pending)) {
        paint(nowMs());
        return;
      }
      ensureAutoRetry();
    }, 320);
  }

  function advanceAuto() {
    if (auto.revealed) return;
    if (auto.drop && drops.indexOf(auto.drop) === -1) auto.drop = null;
    if (auto.drop && auto.drop.y >= auto.drop.tailY + AUTO_FALL) {
      auto.pending = { x: auto.drop.x, y: auto.drop.y };
    }
    if (auto.pending) ensureAutoRetry();
  }

  function tap(x, y, video) {
    if (!active || !ctx) return false;
    var px = Number(x);
    var py = Number(y);
    var point = {
      x: clamp(isFinite(px) ? px : width / 2, 0, width),
      y: clamp(isFinite(py) ? py : height / 2, 0, height)
    };
    cancelAuto();
    mergeAt(point);
    openGap(point, video, { persistent: true });
    if (typeof opt.onGesturePrime === 'function') {
      try { opt.onGesturePrime(); } catch (_) {}
    }
    if (!canAnimate()) {
      paint(nowMs());
      return true;
    }
    lastTime = 0;
    return true;
  }

  function scheduleGapClear() {
    window.clearTimeout(gapTimer);
    gapTimer = window.setTimeout(function () {
      gapTimer = 0;
      if (!active) return;
      gap = null;
      paint(nowMs());
    }, GAP_MS);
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

  function stop() {
    if (!active) return;
    active = false;
    window.cancelAnimationFrame(raf);
    raf = 0;
    lastTime = 0;
    pausedAt = 0;
    window.clearTimeout(gapTimer);
    gapTimer = 0;
    window.clearTimeout(resizeTimer);
    resizeTimer = 0;
    unbind();
    resetAuto();
    drops = [];
    trails = [];
    gap = null;
    manualGap = null;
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
      drops: drops.length,
      flowing: drops.filter(function (drop) { return drop.flow; }).length,
      gap: Boolean(gap || manualGap),
      manual: Boolean(manualGap),
      auto: Boolean(gap),
      revealed: auto.revealed,
      still: auto.still,
      autoAt: auto.drop ? { x: Math.round(auto.drop.x), y: Math.round(auto.drop.y) } : null,
      narrow: Boolean(gap && gap.narrow),
      reduced: reduceMotion
    };
  }
})();
