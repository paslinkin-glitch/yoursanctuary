/* Yoursanctuary — wet glass with one gathered drop on scene 2. */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var DPR_LIMIT = 2;
  var AUTO_DELAY_MS = 700;
  var RETRY_MS = 140;
  var DROP_SCALE = 0.032;
  var DROP_MIN = 10;
  var DROP_MAX = 30;
  var SLIDE_SECONDS = 24;
  var PATH_RADII = 6.2;
  var TRAIL_STEP = 4;
  var TRAIL_SECONDS = 2.4;
  var TRAIL_SPAN = 9.2;
  var NECK_TOP = 2.55;
  var NECK_TAIL = 2.35;
  var BEAD_MIN = 0.15;
  var BEAD_MAX = 0.44;
  var BEAD_PATH_COUNT = 4;
  var BEAD_SIDE_COUNT = 3;
  var BEAD_CRAWL_MIN = 0.6;
  var BEAD_CRAWL_MAX = 2.2;
  var MERGE_STEP = 12;
  var NEAR_MERGES = 4;
  var MERGE_MS = 190;
  var GROW_STEP = 0.03;
  var GAP_RETRIES = 60;
  var SEED = 20261207;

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
  var auto = {
    timer: 0,
    drop: null,
    revealed: false,
    still: false,
    armAt: 0,
    collected: false
  };
  var beads = [];
  var gap = null;
  var gapTimer = 0;
  var trail = [];
  var trailX = 0;
  var trailY = 0;
  var press = null;
  var drag = null;
  var seed = SEED;

  var api = {
    init: init,
    start: start,
    stop: stop,
    tap: tap,
    reveal: reveal,
    beginDrag: beginDrag,
    moveDrag: moveDrag,
    endDrag: endDrag,
    isActive: isActive,
    isCollected: isCollected,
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

  function isCollected() {
    return Boolean(auto.collected);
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

  function localPoint(x, y) {
    var rect = canvas && typeof canvas.getBoundingClientRect === 'function'
      ? canvas.getBoundingClientRect()
      : { left: 0, top: 0 };
    var px = Number(x);
    var py = Number(y);
    return {
      x: clamp(isFinite(px) ? px - (Number(rect.left) || 0) : width / 2, 0, width),
      y: clamp(isFinite(py) ? py - (Number(rect.top) || 0) : height / 2, 0, height)
    };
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
    closeGap();
    trail = [];
    trailX = 0;
    trailY = 0;
    press = null;
    drag = null;
    seed = SEED;
    resetAuto();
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
    var i;
    if (auto.drop) {
      auto.drop.x *= sx;
      auto.drop.y *= sy;
      auto.drop.baseX *= sx;
      auto.drop.pathEnd *= sy;
      auto.drop.r = baseRadius() * auto.drop.scale;
    }
    for (i = 0; i < beads.length; i += 1) {
      var bead = beads[i];
      bead.x *= sx;
      bead.y *= sy;
      bead.baseX *= sx;
      bead.baseY *= sy;
      bead.fromX *= sx;
      bead.fromY *= sy;
      bead.travel *= sy;
      bead.r = baseRadius() * bead.size;
      bead.travelMax = bead.r * (5 + bead.size * 4);
    }
    if (press) {
      press.x *= sx;
      press.y *= sy;
    }
    if (drag) {
      drag.startX *= sx;
      drag.startY *= sy;
      drag.lastX *= sx;
      drag.lastY *= sy;
      drag.dropX *= sx;
      drag.startDropY *= sy;
      drag.offsetY *= sy;
    }
    for (i = 0; i < trail.length; i += 1) {
      trail[i].x *= sx;
      trail[i].y *= sy;
    }
    trailX *= sx;
    trailY *= sy;
    if (gap) {
      gap.x = clamp(gap.x * sx, width / 6, width - width / 6);
      gap.y = clamp(gap.y * sy, 0, height);
      gap.width = Math.max(24, width / 3);
      gap.height = Math.min(height * 0.72, width * 2.2);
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
    auto.collected = false;
    beads = [];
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
    var now = nowMs();
    var radius = baseRadius();
    var x = width * 0.24;
    var y = reduceMotion ? height * 0.42 : height * 0.13;
    auto.still = reduceMotion;
    auto.drop = {
      x: x,
      y: y,
      r: radius,
      scale: 1,
      stretch: 1,
      phase: random() * TAU,
      baseX: x,
      wobble: Math.min(10, width * 0.014),
      pathEnd: y + radius * PATH_RADII,
      merged: 0,
      required: 0,
      near: null
    };
    beads = buildBeads(auto.drop);
    trail = reduceMotion ? [] : [{ x: x, y: y, born: now }];
    trailX = x;
    trailY = y;
    lastTime = 0;
    paint(now);
    return true;
  }

  function makeBead(x, y, size, drift, path) {
    var r = baseRadius() * size;
    return {
      x: x,
      y: y,
      baseX: x,
      baseY: y,
      size: size,
      r: r,
      drift: drift,
      still: drift <= 0,
      travel: 0,
      travelMax: r * (5 + size * 4),
      path: Boolean(path),
      phase: random() * TAU,
      tilt: (random() * 2 - 1) * 0.7,
      squash: 0.8 + random() * 0.28,
      lean: (random() * 2 - 1) * 0.18,
      glint: 0.4 + random() * 0.9,
      merged: false,
      mergeAt: 0,
      fromX: x,
      fromY: y
    };
  }

  function buildBeads(drop) {
    var list = [];
    var r = drop.r;
    var i;
    for (i = 0; i < BEAD_PATH_COUNT; i += 1) {
      var dist = r * (1.75 + i * 1.5 + random() * 0.3);
      var lateral = (random() * 2 - 1) * r * (0.35 + i * 0.12);
      var size = BEAD_MIN + random() * (BEAD_MAX - BEAD_MIN);
      var drift = i % 2 === 0 ? 0 : BEAD_CRAWL_MIN + random() * (BEAD_CRAWL_MAX - BEAD_CRAWL_MIN);
      list.push(makeBead(
        clamp(drop.x + lateral, 4, width - 4),
        clamp(drop.y + dist, 4, height - 4),
        size,
        drift,
        true
      ));
    }
    for (i = 0; i < BEAD_SIDE_COUNT; i += 1) {
      var angle = (i / BEAD_SIDE_COUNT) * TAU + 0.6 + random() * 0.7;
      var span = r * (2.5 + random() * 2.4);
      var sideDrift = i === 1 ? BEAD_CRAWL_MIN + random() * (BEAD_CRAWL_MAX - BEAD_CRAWL_MIN) : 0;
      list.push(makeBead(
        clamp(drop.x + Math.cos(angle) * span * 1.3, 4, width - 4),
        clamp(drop.y + Math.sin(angle) * span * 0.82, 4, height - 4),
        BEAD_MIN + random() * (BEAD_MAX - BEAD_MIN),
        sideDrift,
        false
      ));
    }
    return list;
  }

  function nearestBeads(drop) {
    var order = [];
    var i;
    for (i = 0; i < beads.length; i += 1) {
      if (beads[i].path && !beads[i].merged) order.push(beads[i]);
    }
    for (i = 0; i < beads.length; i += 1) {
      if (!beads[i].path && !beads[i].merged) order.push(beads[i]);
    }
    order.sort(function (a, b) {
      var da = (a.x - drop.x) * (a.x - drop.x) + (a.y - drop.y) * (a.y - drop.y);
      var db = (b.x - drop.x) * (b.x - drop.x) + (b.y - drop.y) * (b.y - drop.y);
      return da - db;
    });
    return order.slice(0, NEAR_MERGES);
  }

  function appendTrail(drop, now) {
    var dx = drop.x - trailX;
    var dy = drop.y - trailY;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < TRAIL_STEP) return;
    var steps = Math.min(40, Math.max(1, Math.floor(dist / TRAIL_STEP)));
    for (var i = 1; i <= steps; i += 1) {
      var q = i / steps;
      trail.push({
        x: trailX + dx * q,
        y: trailY + dy * q,
        born: now - (steps - i) * 12
      });
    }
    trailX = drop.x;
    trailY = drop.y;
    while (trail.length > 80) trail.shift();
  }

  function pruneTrail(now) {
    var drop = auto.drop;
    var i;
    for (i = trail.length - 1; i >= 0; i -= 1) {
      var point = trail[i];
      if (now - (point.born || 0) > TRAIL_SECONDS * 1000) {
        trail.splice(i, 1);
        continue;
      }
      if (!drop) continue;
      var dx = point.x - drop.x;
      var dy = point.y - drop.y;
      if (dx * dx + dy * dy > drop.r * drop.r * TRAIL_SPAN * TRAIL_SPAN) trail.splice(i, 1);
    }
  }

  function updateBeads(dt) {
    var i;
    for (i = 0; i < beads.length; i += 1) {
      var bead = beads[i];
      if (bead.merged || bead.still) continue;
      var step = bead.drift * dt;
      if (step <= 0) continue;
      bead.travel = Math.min(bead.travelMax, bead.travel + step);
      bead.y = bead.baseY + bead.travel;
      bead.x = bead.baseX + Math.sin((bead.y + bead.phase * 40) / 54) * bead.r * 0.35;
    }
  }

  function update(dt, now) {
    if (auto.drop && !auto.still && !drag && !auto.collected) {
      var drop = auto.drop;
      if (drop.y < drop.pathEnd) {
        drop.y = Math.min(drop.pathEnd, drop.y + (height / SLIDE_SECONDS) * dt);
      }
      drop.x = drop.baseX + Math.sin((drop.y + drop.phase) / 92) * drop.wobble;
      var target = 1 + Math.min(0.13, (drop.y / height) * 0.13);
      drop.stretch += (target - drop.stretch) * Math.min(1, dt * 6);
      appendTrail(drop, now);
    }
    updateBeads(dt);
    if (press && now - press.at > 900) press = null;
    if (gap && now - gap.openedAt < 260) {
      gap.grow = clamp((now - gap.openedAt) / 260, 0, 1);
    } else if (gap) {
      gap.grow = 1;
    }
    pruneTrail(now);
  }

  function paint(now) {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    drawGap(now);
    drawTrail(now);
    drawBeads(now);
    drawDrop(now);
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

  function closeGap() {
    if (gapTimer) {
      window.clearTimeout(gapTimer);
      gapTimer = 0;
    }
    if (gap) {
      gap.timer = 0;
      gap = null;
    }
  }

  function requestGapFrame() {
    if (!active || !gap || gap.video) return;
    var video = trailVideo();
    if (video) {
      gap.video = video;
      if (!canAnimate()) paint(nowMs());
      else lastTime = 0;
      return;
    }
    if (gap.tries >= GAP_RETRIES || gap.timer) return;
    gap.tries += 1;
    var target = gap;
    var timer = window.setTimeout(function () {
      if (gapTimer === timer) gapTimer = 0;
      if (gap !== target || !gap) return;
      gap.timer = 0;
      requestGapFrame();
    }, RETRY_MS);
    gapTimer = timer;
    gap.timer = timer;
  }

  function drawGap(now) {
    if (!gap) return;
    if (!gap.video || !ready(gap.video)) {
      gap.video = null;
      requestGapFrame();
      return;
    }
    var grow = gap.grow === undefined ? 1 : gap.grow;
    ctx.save();
    gapPath(gap, grow);
    ctx.clip();
    var left = gap.x - gap.width / 2;
    var top = gap.y - gap.height / 2;
    drawCover(gap.video, left, top, gap.width, gap.height, 1);
    ctx.restore();
    ctx.save();
    gapPath(gap, grow);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(232,242,246,0.22)';
    ctx.stroke();
    ctx.restore();
  }

  function trailHalf(index, now) {
    var point = trail[index];
    if (!point) return 0;
    var wave = 0.5 + 0.5 * Math.sin(index * 0.63 + 1.7);
    var age = Math.max(0, (typeof now === 'number' ? now : nowMs()) - (point.born || 0)) / 1000;
    var thin = clamp(1 - age / TRAIL_SECONDS, 0, 1);
    return baseRadius() * (0.34 + wave * 0.2) * thin;
  }

  function trailPath(now) {
    if (trail.length < 2) return false;
    var i;
    var half;
    ctx.beginPath();
    half = trailHalf(0, now);
    ctx.moveTo(trail[0].x - half, trail[0].y);
    for (i = 1; i < trail.length; i += 1) {
      half = trailHalf(i, now);
      ctx.lineTo(trail[i].x - half, trail[i].y);
    }
    for (i = trail.length - 1; i >= 0; i -= 1) {
      half = trailHalf(i, now);
      ctx.lineTo(trail[i].x + half, trail[i].y);
    }
    ctx.closePath();
    return true;
  }

  function trailBounds() {
    var minX = width;
    var maxX = 0;
    var minY = height;
    var maxY = 0;
    var i;
    for (i = 0; i < trail.length; i += 1) {
      if (trail[i].x < minX) minX = trail[i].x;
      if (trail[i].x > maxX) maxX = trail[i].x;
      if (trail[i].y < minY) minY = trail[i].y;
      if (trail[i].y > maxY) maxY = trail[i].y;
    }
    return { minX: minX, maxX: maxX, minY: minY, maxY: maxY };
  }

  function drawTrail(now) {
    if (trail.length < 2) return;
    var video = bodyVideo();
    var bounds = trailBounds();
    var first = trail[0];
    var last = trail[trail.length - 1];
    var boxWidth = Math.max(2, bounds.maxX - bounds.minX);
    var boxHeight = Math.max(2, bounds.maxY - bounds.minY);
    if (video) {
      ctx.save();
      if (!trailPath(now)) {
        ctx.restore();
        return;
      }
      ctx.clip();
      drawCover(video, bounds.minX - 8, bounds.minY - 8, boxWidth + 16, boxHeight + 16, 1.05, 0, 0);
      ctx.fillStyle = 'rgba(236,244,247,0.2)';
      ctx.fillRect(bounds.minX - 8, bounds.minY - 8, boxWidth + 16, boxHeight + 16);
      ctx.restore();
    }
    ctx.save();
    if (!trailPath(now)) {
      ctx.restore();
      return;
    }
    var sheen = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
    sheen.addColorStop(0, 'rgba(240,248,250,0)');
    sheen.addColorStop(0.55, 'rgba(240,248,250,0.12)');
    sheen.addColorStop(1, 'rgba(246,251,253,0.28)');
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = sheen;
    ctx.stroke();
    ctx.restore();
  }

  function beadPoint(bead, angle) {
    var rad = bead.r * (1 + 0.12 * Math.cos(angle * 2 + bead.tilt) + 0.07 * Math.sin(angle * 3 + bead.phase));
    var px = bead.x + Math.cos(angle) * rad * (1 + 0.14 * Math.max(0, Math.sin(angle))) +
      bead.lean * bead.r * Math.sin(angle);
    var py = bead.y + Math.sin(angle) * rad * bead.squash * (Math.sin(angle) > 0 ? 1.06 : 0.94);
    return { x: px, y: py };
  }

  function beadPath(bead) {
    var steps = 14;
    var points = [];
    var i;
    for (i = 0; i < steps; i += 1) points.push(beadPoint(bead, (i / steps) * TAU));
    ctx.beginPath();
    ctx.moveTo((points[0].x + points[steps - 1].x) / 2, (points[0].y + points[steps - 1].y) / 2);
    for (i = 0; i < steps; i += 1) {
      var current = points[i];
      var next = points[(i + 1) % steps];
      ctx.quadraticCurveTo(current.x, current.y, (current.x + next.x) / 2, (current.y + next.y) / 2);
    }
    ctx.closePath();
  }

  function beadEdge(bead) {
    var start = Math.PI * 0.12;
    var end = Math.PI * 0.88;
    var steps = 10;
    var grad = ctx.createLinearGradient(bead.x, bead.y - bead.r * 0.3, bead.x, bead.y + bead.r * 1.1);
    grad.addColorStop(0, 'rgba(8,12,14,0)');
    grad.addColorStop(0.62, 'rgba(8,12,14,0.08)');
    grad.addColorStop(1, 'rgba(8,12,14,0.28)');
    ctx.save();
    ctx.lineWidth = Math.max(0.7, bead.r * 0.16);
    ctx.lineCap = 'round';
    ctx.strokeStyle = grad;
    ctx.beginPath();
    for (var i = 0; i <= steps; i += 1) {
      var point = beadPoint(bead, start + (end - start) * (i / steps));
      if (i === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function beadGlint(bead) {
    var r = bead.r;
    var length = r * (0.5 + bead.glint * 0.4);
    var gx = bead.x - r * 0.36;
    var gy = bead.y - r * 0.46;
    var grad = ctx.createLinearGradient(gx, gy, gx + r * 0.08, gy + length);
    grad.addColorStop(0, 'rgba(250,253,255,0)');
    grad.addColorStop(0.42, 'rgba(250,253,255,0.36)');
    grad.addColorStop(1, 'rgba(250,253,255,0)');
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.55, r * 0.1);
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.quadraticCurveTo(gx - r * 0.16, gy + length * 0.55, gx + r * 0.1, gy + length);
    ctx.stroke();
    ctx.restore();
  }

  function beadView(bead, now) {
    if (!bead.merged) return bead;
    if (!auto.drop) return null;
    var progress = clamp((now - bead.mergeAt) / MERGE_MS, 0, 1);
    if (progress >= 1) return null;
    var ease = 1 - (1 - progress) * (1 - progress);
    return {
      x: bead.fromX + (auto.drop.x - bead.fromX) * ease,
      y: bead.fromY + (auto.drop.y - bead.fromY) * ease,
      r: Math.max(0.4, bead.r * (1 - 0.72 * ease)),
      stretch: 1,
      phase: bead.phase,
      tilt: bead.tilt,
      squash: bead.squash,
      lean: bead.lean,
      glint: bead.glint
    };
  }

  function drawBeads(now) {
    if (!beads.length) return;
    var video = bodyVideo();
    for (var i = 0; i < beads.length; i += 1) {
      var bead = beadView(beads[i], now);
      if (!bead) continue;
      ctx.save();
      beadPath(bead);
      ctx.clip();
      if (video) {
        drawRefractedBody(video, bead, 6);
      } else {
        ctx.fillStyle = 'rgba(206,221,227,0.16)';
        ctx.fillRect(bead.x - bead.r * 1.4, bead.y - bead.r * 1.5, bead.r * 2.8, bead.r * 3);
      }
      ctx.restore();
      beadEdge(bead);
      ctx.save();
      beadPath(bead);
      ctx.clip();
      beadGlint(bead);
      ctx.restore();
    }
  }

  function dropPath(drop) {
    var r = drop.r;
    var s = drop.stretch || 1;
    var x = drop.x;
    var y = drop.y;
    var top = y - r * NECK_TOP * s;
    var bottom = y + r * 1.65 * s;
    var span = bottom - top;
    var steps = 24;
    var left = [];
    var right = [];
    var i;
    for (i = 0; i <= steps; i += 1) {
      var q = i / steps;
      var half;
      if (q < 0.46) {
        half = r * (0.13 + 0.11 * (q / 0.46));
      } else {
        var k = (q - 0.46) / 0.54;
        half = r * (0.24 + 0.8 * Math.sin(Math.min(1, k / 0.82) * Math.PI * 0.5));
        if (k > 0.82) {
          var cut = (k - 0.82) / 0.18;
          half *= Math.sqrt(Math.max(0, 1 - cut * cut * 0.95));
        }
      }
      var lean = Math.sin(q * Math.PI) * r * 0.1 + q * q * r * 0.08;
      var py = top + span * q;
      left.push({ x: x + lean - half, y: py });
      right.push({ x: x + lean + half * 0.94, y: py });
    }
    var edge = left.concat(right.reverse());
    var n = edge.length;
    ctx.beginPath();
    ctx.moveTo((edge[0].x + edge[n - 1].x) / 2, (edge[0].y + edge[n - 1].y) / 2);
    for (i = 0; i < n; i += 1) {
      var current = edge[i];
      var next = edge[(i + 1) % n];
      ctx.quadraticCurveTo(current.x, current.y,
        (current.x + next.x) / 2, (current.y + next.y) / 2);
    }
    ctx.closePath();
  }

  function drawRefractedBody(video, drop, strips) {
    var r = drop.r;
    var s = drop.stretch || 1;
    var left = drop.x - r * 1.3;
    var top = drop.y - r * (NECK_TOP + 0.12) * s;
    var w = r * 2.6;
    var h = r * (NECK_TOP + 1.85) * s;
    var count = strips || 16;
    for (var i = 0; i < count; i += 1) {
      var q0 = i / count;
      var q1 = (i + 1) / count;
      var p = (q0 + q1) / 2;
      var zoom = 1.02 + 0.2 * Math.pow(p, 1.7);
      var shiftX = (p - 0.5) * r * 0.18;
      drawCover(video, left, top + h * q0, w, h * (q1 - q0) + 0.9, zoom, shiftX, 0);
    }
  }

  function dropRim(drop) {
    var r = drop.r;
    var s = drop.stretch || 1;
    var x = drop.x;
    var y = drop.y;
    var rim = ctx.createLinearGradient(x - r * 0.9, y - r * 1.5 * s, x + r, y + r * 1.7 * s);
    rim.addColorStop(0, 'rgba(6,10,12,0)');
    rim.addColorStop(0.42, 'rgba(6,10,12,0.08)');
    rim.addColorStop(0.78, 'rgba(6,10,12,0.26)');
    rim.addColorStop(1, 'rgba(6,10,12,0.42)');
    ctx.save();
    ctx.lineWidth = Math.max(1.1, r * 0.085);
    ctx.lineCap = 'round';
    ctx.strokeStyle = rim;
    dropPath(drop);
    ctx.stroke();
    ctx.restore();
  }

  function dropHighlights(drop) {
    var r = drop.r;
    var s = drop.stretch || 1;
    var x = drop.x;
    var y = drop.y;
    var glint = ctx.createLinearGradient(x - r * 0.95, y + r * 0.05 * s, x - r * 0.2, y + r * 1.25 * s);
    glint.addColorStop(0, 'rgba(250,253,255,0)');
    glint.addColorStop(0.45, 'rgba(250,253,255,0.34)');
    glint.addColorStop(1, 'rgba(250,253,255,0)');
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.9, r * 0.1);
    ctx.strokeStyle = glint;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.8, y + r * 0.02 * s);
    ctx.quadraticCurveTo(x - r * 1.0, y + r * 0.62 * s, x - r * 0.56, y + r * 1.1 * s);
    ctx.stroke();
    ctx.restore();
  }

  function drawDrop(now) {
    var drop = auto.drop;
    if (!drop) return;
    var video = bodyVideo();
    var r = drop.r;
    var s = drop.stretch || 1;
    ctx.save();
    dropPath(drop);
    ctx.clip();
    if (video) {
      drawRefractedBody(video, drop);
    } else {
      ctx.fillStyle = 'rgba(12,18,22,0.18)';
      ctx.fillRect(drop.x - r * 1.35, drop.y - r * NECK_TOP * s, r * 2.7, r * (NECK_TOP + 1.85) * s);
    }
    ctx.restore();
    dropRim(drop);
    ctx.save();
    dropPath(drop);
    ctx.clip();
    dropHighlights(drop);
    ctx.restore();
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

  function hitDrop(point, drop) {
    var r = drop.r;
    var s = drop.stretch || 1;
    var top = drop.y - r * NECK_TOP * s - 10;
    var bottom = drop.y + r * 1.8 * s + 8;
    if (point.y < top || point.y > bottom) return false;
    return Math.abs(point.x - drop.x) <= r * 1.2 + 10;
  }

  function beginDrag(x, y) {
    if (!active || !ctx || !auto.drop || auto.collected) return false;
    var point = localPoint(x, y);
    var drop = auto.drop;
    if (!hitDrop(point, drop)) return false;
    drag = {
      startX: point.x,
      startY: point.y,
      lastX: point.x,
      lastY: point.y,
      dropX: drop.x,
      startDropY: drop.y,
      offsetY: point.y - drop.y,
      moved: false,
      travel: 0,
      baseMerged: drop.merged,
      at: nowMs()
    };
    if (!drop.near || !drop.near.length) {
      drop.near = nearestBeads(drop);
      drop.required = Math.min(NEAR_MERGES, drop.near.length);
    }
    drop.baseX = drop.x;
    press = { x: point.x, y: point.y, at: nowMs() };
    if (!canAnimate()) paint(nowMs());
    return true;
  }

  function mergeBead(bead, now) {
    if (!bead || bead.merged) return false;
    bead.merged = true;
    bead.mergeAt = now;
    bead.fromX = bead.x;
    bead.fromY = bead.y;
    return true;
  }

  function gatherBeads(drop, now) {
    if (auto.collected || !drag || !drop.near) return;
    var required = drop.required || 0;
    var base = drag.baseMerged;
    while (drop.merged < required && drag.travel >= MERGE_STEP * (drop.merged - base + 1)) {
      var bead = drop.near[drop.merged];
      if (bead) mergeBead(bead, now);
      drop.merged += 1;
      drop.scale = clamp(drop.scale + GROW_STEP, 1, 1.2);
      drop.r = baseRadius() * drop.scale;
    }
    if (drop.merged >= required) collectDrop(drop);
  }

  function collectDrop(drop) {
    if (!drop || auto.collected) return false;
    auto.collected = true;
    auto.revealed = true;
    openGap({ x: drop.x, y: drop.y });
    if (typeof opt.onCollected === 'function') {
      try {
        opt.onCollected({ x: Math.round(drop.x), y: Math.round(drop.y) });
      } catch (_) {}
    }
    if (!canAnimate()) paint(nowMs());
    return true;
  }

  function moveDrag(x, y) {
    if (!drag || !auto.drop) return false;
    var point = localPoint(x, y);
    var drop = auto.drop;
    var sx = point.x - drag.lastX;
    var sy = point.y - drag.lastY;
    drag.travel += Math.sqrt(sx * sx + sy * sy);
    drag.lastX = point.x;
    drag.lastY = point.y;
    if (auto.collected) {
      drag.moved = true;
      press = { x: point.x, y: point.y, at: nowMs() };
      if (!canAnimate()) paint(nowMs());
      return true;
    }
    var r = drop.r;
    var s = drop.stretch || 1;
    drop.y = clamp(point.y - drag.offsetY, r * (NECK_TOP + 0.1) * s, height + r * 2.2);
    drop.x = clamp(drag.dropX + (point.x - drag.startX) * 0.55, width * 0.08, width * 0.92);
    var pull = Math.max(0, drop.y - drag.startDropY);
    drop.stretch = clamp(1 + pull / (r * 10) + 0.04, 1.02, 1.44);
    drag.moved = drag.moved ||
      Math.abs(point.y - drag.startY) > 3 || Math.abs(point.x - drag.startX) > 3;
    appendTrail(drop, nowMs());
    press = { x: point.x, y: point.y, at: nowMs() };
    gatherBeads(drop, nowMs());
    if (!canAnimate()) paint(nowMs());
    return true;
  }

  function endDrag() {
    if (!drag) return false;
    var drop = auto.drop;
    drag = null;
    if (drop) {
      var wobble = Math.sin((drop.y + drop.phase) / 92) * drop.wobble;
      drop.baseX = drop.x - wobble;
      if (reduceMotion) drop.stretch = 1;
    }
    if (!canAnimate()) paint(nowMs());
    return true;
  }

  function tap(x, y) {
    if (!active || !ctx) return false;
    var point = localPoint(x, y);
    press = { x: point.x, y: point.y, at: nowMs() };
    if (auto.collected) openGap(point);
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
    var cached = gap && gap.video ? gap.video : null;
    closeGap();
    gap = {
      x: clamp(point.x, gapWidth / 2 + 4, width - gapWidth / 2 - 4),
      y: clamp(point.y, 0, height),
      width: gapWidth,
      height: gapHeight,
      openedAt: nowMs(),
      grow: reduceMotion ? 1 : 0,
      video: cached,
      tries: 0,
      timer: 0
    };
    if (!cached) requestGapFrame();
    press = null;
    return true;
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
    closeGap();
    unbind();
    resetAuto();
    trail = [];
    trailX = 0;
    trailY = 0;
    press = null;
    drag = null;
    if (ctx) ctx.clearRect(0, 0, width, height);
    if (canvas) {
      canvas.classList.remove('is-visible');
      canvas.hidden = true;
    }
    if (stage) stage.classList.remove('has-rain');
  }

  function snapshot() {
    var now = nowMs();
    var still = 0;
    var drifting = 0;
    var path = 0;
    var sizes = [];
    var i;
    for (i = 0; i < beads.length; i += 1) {
      if (beads[i].merged) continue;
      if (beads[i].still) still += 1;
      else drifting += 1;
      if (beads[i].path) path += 1;
      sizes.push(Math.round(beads[i].size * 100));
    }
    return {
      active: active,
      drops: auto.drop ? 1 : 0,
      flowing: auto.drop && !auto.still && !drag ? 1 : 0,
      still: auto.still,
      drop: auto.drop ? { x: Math.round(auto.drop.x), y: Math.round(auto.drop.y) } : null,
      stretch: auto.drop ? Math.round((auto.drop.stretch || 1) * 100) / 100 : 0,
      scale: auto.drop ? Math.round(auto.drop.scale * 100) / 100 : 0,
      beads: still + drifting,
      beadStill: still,
      beadDrifting: drifting,
      beadPath: path,
      beadSizes: sizes,
      merged: auto.drop ? auto.drop.merged : 0,
      required: auto.drop ? auto.drop.required : 0,
      trail: trail.length,
      trailWidth: trail.length ? Math.round(trailHalf(trail.length - 1, now) * 100) / 100 : 0,
      trailOldWidth: trail.length ? Math.round(trailHalf(0, now) * 100) / 100 : 0,
      trailSpan: trail.length > 1
        ? Math.round(Math.sqrt(
          Math.pow(trail[trail.length - 1].x - trail[0].x, 2) +
          Math.pow(trail[trail.length - 1].y - trail[0].y, 2)
        ))
        : 0,
      dragging: Boolean(drag),
      collected: Boolean(auto.collected),
      gap: Boolean(gap),
      gapReady: Boolean(gap && gap.video && ready(gap.video)),
      gapWidth: gap ? Math.round(gap.width) : 0,
      gapAt: gap ? { x: Math.round(gap.x), y: Math.round(gap.y) } : null,
      press: Boolean(press),
      revealed: auto.revealed,
      reduced: reduceMotion
    };
  }
})();
