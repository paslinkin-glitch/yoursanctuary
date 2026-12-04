/* Yoursanctuary — mist scene module. */
(function () {
  'use strict';

  var CLEAR_TARGET = 65;
  var GROW_EVERY_MS = 180;
  var GROW_STEP = 0.045;
  var GROW_LIMIT = 1.05;
  var CLEAR_LINGER_MS = 850;
  var VEIL_EVERY_MS = 120;
  var VEIL_LIMIT = 0.48;
  var VEIL_FILL = 'rgba(0, 0, 0, 0.028)';
  var SPRITE_SIZE = 128;
  var RIPPLE_MS = 520;
  var RIPPLE_REACH = 0.075;
  var RIPPLE_LIMIT = 5;
  var RIPPLE_GAP_MS = 70;
  var LAYERS = [
    { count: 22, period: 46, drift: 0.16, rise: 0.014, alpha: 0.18 },
    { count: 24, period: 32, drift: 0.26, rise: 0.018, alpha: 0.15 },
    { count: 20, period: 22, drift: 0.38, rise: 0.022, alpha: 0.10 }
  ];

  var canvas = null;
  var ctx = null;
  var stage = null;
  var fog = null;
  var fogCtx = null;
  var mask = null;
  var maskCtx = null;
  var sprite = null;
  var brush = null;
  var edgeBrush = null;
  var width = 0;
  var height = 0;
  var dpr = 1;
  var puffs = [];
  var ripples = [];
  var lastRippleAt = 0;
  var lastRippleX = 0;
  var lastRippleY = 0;
  var grid = null;
  var gridCols = 0;
  var gridRows = 0;
  var clearedCells = 0;
  var progress = 0;
  var active = false;
  var cleared = false;
  var raf = 0;
  var startedAt = 0;
  var pausedAt = 0;
  var reduceMotion = false;
  var paintPending = false;
  var motionQuery = null;
  var visibilityBound = false;
  var resizeTimer = 0;
  var observer = null;
  var viewport = null;
  var lastX = 0;
  var lastY = 0;
  var hasPoint = false;
  var pointerDown = false;
  var growTimer = 0;
  var growRadius = 0;
  var veilTimer = 0;
  var dissolveTimer = 0;
  var handlers = {};
  var opt = {};

  var api = {
    init: init,
    start: start,
    stop: stop,
    dissolve: dissolve,
    isActive: isActive,
    progress: function () { return progress; }
  };
  window.SanctuaryMist = api;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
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
    canvas = document.getElementById('mistCanvas');
    stage = document.getElementById('stage');
    if (!canvas) return api;
    ctx = contextFor(canvas);
    fog = document.createElement('canvas');
    fogCtx = contextFor(fog);
    mask = document.createElement('canvas');
    maskCtx = contextFor(mask);
    buildSprite();
    buildBrush();
    buildEdgeBrush();
    bindEnvironment();
    return api;
  }

  function bindEnvironment() {
    try {
      motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      reduceMotion = Boolean(motionQuery.matches);
      if (motionQuery.addEventListener) {
        motionQuery.addEventListener('change', updateMotionPreference);
      } else if (motionQuery.addListener) {
        motionQuery.addListener(updateMotionPreference);
      }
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
      paint(performance.now());
      return;
    }
    startedAt = performance.now();
    render(startedAt);
  }

  function onVisibilityChange() {
    if (!active) return;
    if (document.hidden) {
      pausedAt = performance.now();
      pointerDown = false;
      hasPoint = false;
      stopGrowing();
      stopVeil();
      window.cancelAnimationFrame(raf);
      raf = 0;
      return;
    }
    if (pausedAt) {
      startedAt += performance.now() - pausedAt;
      pausedAt = 0;
    }
    if (pointerDown) startGrowing();
    else startVeil();
    render(performance.now());
  }

  function buildSprite() {
    sprite = document.createElement('canvas');
    sprite.width = SPRITE_SIZE;
    sprite.height = SPRITE_SIZE;
    var paint = contextFor(sprite);
    if (!paint) return;
    var half = SPRITE_SIZE / 2;
    var gradient = paint.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.42, 'rgba(255,255,255,0.62)');
    gradient.addColorStop(0.72, 'rgba(255,255,255,0.26)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    paint.fillStyle = gradient;
    paint.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  }

  function buildBrush() {
    brush = document.createElement('canvas');
    brush.width = SPRITE_SIZE;
    brush.height = SPRITE_SIZE;
    var paint = contextFor(brush);
    if (!paint) return;
    var half = SPRITE_SIZE / 2;
    var gradient = paint.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, 'rgba(255,255,255,0.92)');
    gradient.addColorStop(0.55, 'rgba(255,255,255,0.58)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    paint.fillStyle = gradient;
    paint.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  }

  function buildEdgeBrush() {
    edgeBrush = document.createElement('canvas');
    edgeBrush.width = SPRITE_SIZE;
    edgeBrush.height = SPRITE_SIZE;
    var paint = contextFor(edgeBrush);
    if (!paint) return;
    var half = SPRITE_SIZE / 2;
    var gradient = paint.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, 'rgba(255,255,255,0.11)');
    gradient.addColorStop(0.46, 'rgba(255,255,255,0.075)');
    gradient.addColorStop(0.78, 'rgba(255,255,255,0.03)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    paint.fillStyle = gradient;
    paint.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  }

  function isActive() {
    return active;
  }

  function resize(preserve, force) {
    var rect = canvas.getBoundingClientRect();
    var nextWidth = Math.max(1, Math.round(rect.width));
    var nextHeight = Math.max(1, Math.round(rect.height));
    var nextDpr = Math.min(2, window.devicePixelRatio || 1);
    var changed = nextWidth !== width || nextHeight !== height || nextDpr !== dpr;
    if (!changed && !force) return;

    var keep = Boolean(preserve) && active && clearedCells > 0 && width > 0 && height > 0;
    var snapshot = null;
    if (keep) {
      snapshot = document.createElement('canvas');
      snapshot.width = mask.width;
      snapshot.height = mask.height;
      var snapCtx = snapshot.getContext('2d');
      if (snapCtx) snapCtx.drawImage(mask, 0, 0);
    }

    var previousWidth = width;
    var previousHeight = height;
    width = nextWidth;
    height = nextHeight;
    dpr = nextDpr;
    [canvas, fog, mask].forEach(function (layer) {
      layer.width = Math.round(width * dpr);
      layer.height = Math.round(height * dpr);
    });
    [ctx, fogCtx, maskCtx].forEach(function (context) {
      if (context) context.setTransform(dpr, 0, 0, dpr, 0, 0);
    });
    if (snapshot && maskCtx) {
      maskCtx.save();
      maskCtx.setTransform(1, 0, 0, 1, 0, 0);
      maskCtx.drawImage(snapshot, 0, 0, mask.width, mask.height);
      maskCtx.restore();
    }
    if (hasPoint && previousWidth > 0 && previousHeight > 0) {
      lastX = (lastX / previousWidth) * width;
      lastY = (lastY / previousHeight) * height;
    }
    if (!puffs.length) seedPuffs();
    buildGrid(keep);
    ripples = [];
    if (active && !canAnimate()) requestPaint();
  }

  function seedPuffs() {
    puffs = [];
    var seed = 20261129;
    for (var l = 0; l < LAYERS.length; l += 1) {
      var layer = LAYERS[l];
      for (var i = 0; i < layer.count; i += 1) {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        var rx = seed / 4294967296;
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        var ry = seed / 4294967296;
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        var rs = seed / 4294967296;
        puffs.push({
          layer: l,
          x: rx * 1.2 - 0.1,
          y: ry * 1.2 - 0.1,
          radius: 0.22 + rs * 0.26,
          phase: rx * Math.PI * 2,
          alpha: layer.alpha
        });
      }
    }
  }

  function buildGrid(preserve) {
    var oldGrid = preserve ? grid : null;
    var oldCols = gridCols;
    var oldRows = gridRows;
    var cell = Math.max(8, Math.min(width, height) / 42);
    var cols = Math.max(8, Math.ceil(width / cell));
    var rows = Math.max(8, Math.ceil(height / cell));
    var next = new Uint8Array(cols * rows);
    var count = 0;
    if (oldGrid && oldCols > 0 && oldRows > 0) {
      for (var row = 0; row < rows; row += 1) {
        var sourceRow = Math.min(oldRows - 1, Math.floor(((row + 0.5) / rows) * oldRows));
        for (var col = 0; col < cols; col += 1) {
          var sourceCol = Math.min(oldCols - 1, Math.floor(((col + 0.5) / cols) * oldCols));
          if (oldGrid[sourceRow * oldCols + sourceCol]) {
            next[row * cols + col] = 1;
            count += 1;
          }
        }
      }
    }
    grid = next;
    gridCols = cols;
    gridRows = rows;
    clearedCells = count;
    progress = Math.min(100, Math.round((count / (cols * rows)) * 100));
  }

  function canAnimate() {
    return active && !document.hidden && !reduceMotion;
  }

  function paint(time) {
    if (!active || !ctx || !fogCtx) return;
    var seconds = reduceMotion ? 0 : (time - startedAt) / 1000;
    paintRipples(time);
    fogCtx.clearRect(0, 0, width, height);
    fogCtx.fillStyle = 'rgba(255,255,255,0.18)';
    fogCtx.fillRect(0, 0, width, height);

    for (var i = 0; i < puffs.length; i += 1) {
      var puff = puffs[i];
      var layer = LAYERS[puff.layer];
      var lateral = Math.sin(seconds * (Math.PI * 2 / layer.period) + puff.phase + puff.x * 1.4);
      var cross = Math.cos(seconds * (Math.PI * 2 / layer.period) * 0.5 + puff.phase * 0.7);
      var cx = (puff.x + lateral * layer.drift) * width;
      var cy = (puff.y + cross * layer.rise) * height;
      var radius = puff.radius * Math.max(width, height);
      fogCtx.globalAlpha = puff.alpha;
      fogCtx.drawImage(sprite, cx - radius, cy - radius, radius * 2, radius * 2);
    }
    fogCtx.globalAlpha = 1;

    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(fog, 0, 0, width, height);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(mask, 0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
  }

  function paintRipples(time) {
    if (!maskCtx || !edgeBrush || !ripples.length) return;
    var now = typeof time === 'number' ? time : performance.now();
    var keep = [];
    for (var i = 0; i < ripples.length; i += 1) {
      var ripple = ripples[i];
      var age = now - ripple.start;
      if (age < 0 || age > RIPPLE_MS) continue;
      var progress = age / RIPPLE_MS;
      var radius = ripple.radius + Math.max(width, height) * RIPPLE_REACH * progress;
      maskCtx.save();
      maskCtx.globalCompositeOperation = 'destination-out';
      maskCtx.globalAlpha = 0.72 * (1 - progress);
      maskCtx.drawImage(edgeBrush, ripple.x - radius, ripple.y - radius, radius * 2, radius * 2);
      maskCtx.restore();
      keep.push(ripple);
    }
    ripples = keep;
  }

  function render(time) {
    if (!active) return;
    paint(time);
    if (!canAnimate()) {
      raf = 0;
      return;
    }
    raf = window.requestAnimationFrame(render);
  }

  function requestPaint() {
    if (!active || canAnimate() || paintPending) return;
    paintPending = true;
    window.requestAnimationFrame(function (time) {
      paintPending = false;
      if (!active) return;
      paint(time);
    });
  }

  function mark(x, y, radius) {
    if (!grid) return;
    var cellW = width / gridCols;
    var cellH = height / gridRows;
    var minX = Math.max(0, Math.floor((x - radius) / cellW));
    var maxX = Math.min(gridCols - 1, Math.floor((x + radius) / cellW));
    var minY = Math.max(0, Math.floor((y - radius) / cellH));
    var maxY = Math.min(gridRows - 1, Math.floor((y + radius) / cellH));
    var r2 = radius * radius;
    for (var row = minY; row <= maxY; row += 1) {
      for (var col = minX; col <= maxX; col += 1) {
        var index = row * gridCols + col;
        if (grid[index]) continue;
        var dx = (col + 0.5) * cellW - x;
        var dy = (row + 0.5) * cellH - y;
        if (dx * dx + dy * dy > r2) continue;
        grid[index] = 1;
        clearedCells += 1;
      }
    }
    var next = Math.min(100, Math.round((clearedCells / (gridCols * gridRows)) * 100));
    if (next !== progress) {
      progress = next;
      if (typeof opt.onProgress === 'function') {
        try { opt.onProgress(progress); } catch (_) {}
      }
    }
    if (!cleared && progress >= CLEAR_TARGET) {
      cleared = true;
      stopGrowing();
      if (typeof opt.onCleared === 'function') {
        try { opt.onCleared(progress); } catch (_) {}
      }
    }
  }

  function wipe(x, y, radius) {
    if (!maskCtx || !brush) return;
    maskCtx.globalCompositeOperation = 'source-over';
    maskCtx.drawImage(brush, x - radius, y - radius, radius * 2, radius * 2);
    if (edgeBrush) {
      var edge = radius * 1.34;
      maskCtx.drawImage(edgeBrush, x - edge, y - edge, edge * 2, edge * 2);
    }
    addRipple(x, y, radius);
    mark(x, y, radius * 0.86);
    requestPaint();
  }

  function addRipple(x, y, radius) {
    var now = performance.now();
    if (now - lastRippleAt < RIPPLE_GAP_MS &&
      Math.abs(x - lastRippleX) < radius * 0.7 &&
      Math.abs(y - lastRippleY) < radius * 0.7) return;
    lastRippleAt = now;
    lastRippleX = x;
    lastRippleY = y;
    ripples.push({ x: x, y: y, radius: radius * 0.92, start: now });
    if (ripples.length > RIPPLE_LIMIT) ripples.shift();
  }

  function wipeLine(x0, y0, x1, y1, radius) {
    var dx = x1 - x0;
    var dy = y1 - y0;
    var distance = Math.sqrt(dx * dx + dy * dy);
    var steps = Math.max(1, Math.ceil(distance / Math.max(4, radius * 0.32)));
    for (var i = 1; i <= steps; i += 1) {
      var t = i / steps;
      wipe(x0 + dx * t, y0 + dy * t, radius);
    }
  }

  function brushRadius() {
    return clamp(Math.max(width, height) * 0.11, 80, 95);
  }

  function startGrowing() {
    stopGrowing();
    growRadius = brushRadius();
    growTimer = window.setInterval(function () {
      if (!active || !pointerDown || cleared || document.hidden) return;
      var limit = Math.max(width, height) * GROW_LIMIT;
      growRadius = Math.min(limit, growRadius * (1 + GROW_STEP));
      wipe(lastX, lastY, growRadius);
    }, GROW_EVERY_MS);
  }

  function stopGrowing() {
    window.clearInterval(growTimer);
    growTimer = 0;
  }

  function startVeil() {
    stopVeil();
    veilTimer = window.setInterval(function () {
      if (!active || cleared || pointerDown || !maskCtx || document.hidden) return;
      if (progress / 100 >= VEIL_LIMIT) return;
      maskCtx.globalCompositeOperation = 'destination-out';
      maskCtx.fillStyle = VEIL_FILL;
      maskCtx.fillRect(0, 0, width, height);
      maskCtx.globalCompositeOperation = 'source-over';
      requestPaint();
    }, VEIL_EVERY_MS);
  }

  function stopVeil() {
    window.clearInterval(veilTimer);
    veilTimer = 0;
  }

  function prime() {
    if (typeof opt.onGesturePrime === 'function') {
      try { opt.onGesturePrime(); } catch (_) {}
    }
  }

  function position(event, rect) {
    var box = rect || canvas.getBoundingClientRect();
    return {
      x: event.clientX - box.left,
      y: event.clientY - box.top
    };
  }

  function onPointerDown(event) {
    if (!active || cleared) return;
    if (event.isPrimary === false) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    prime();
    pointerDown = true;
    var point = position(event);
    lastX = point.x;
    lastY = point.y;
    hasPoint = true;
    growRadius = brushRadius();
    wipe(lastX, lastY, growRadius * 0.82);
    startGrowing();
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(event.pointerId); } catch (_) {}
    }
  }

  function strokePoint(point) {
    if (!hasPoint) {
      lastX = point.x;
      lastY = point.y;
      hasPoint = true;
    }
    wipeLine(lastX, lastY, point.x, point.y, growRadius);
    lastX = point.x;
    lastY = point.y;
  }

  function onPointerMove(event) {
    if (!active || !pointerDown) return;
    if (event.isPrimary === false) return;
    event.preventDefault();
    event.stopPropagation();
    var points = event;
    if (typeof event.getCoalescedEvents === 'function') {
      try {
        var coalesced = event.getCoalescedEvents();
        if (coalesced && coalesced.length) points = coalesced;
      } catch (_) {}
    }
    if (points && points.length) {
      var rect = canvas.getBoundingClientRect();
      for (var i = 0; i < points.length; i += 1) {
        if (points[i]) strokePoint(position(points[i], rect));
      }
      return;
    }
    strokePoint(position(event));
  }

  function onPointerUp(event) {
    if (!active) return;
    if (event && event.isPrimary === false) return;
    if (!pointerDown) return;
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    pointerDown = false;
    stopGrowing();
  }

  function block(event) {
    if (!active) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function bind() {
    handlers.down = onPointerDown;
    handlers.move = onPointerMove;
    handlers.up = onPointerUp;
    handlers.block = block;
    canvas.addEventListener('pointerdown', handlers.down, { passive: false });
    canvas.addEventListener('pointermove', handlers.move, { passive: false });
    canvas.addEventListener('pointerup', handlers.up, { passive: false });
    canvas.addEventListener('pointercancel', handlers.up, { passive: false });
    window.addEventListener('pointerup', handlers.up, { passive: false });
    window.addEventListener('pointercancel', handlers.up, { passive: false });
    canvas.addEventListener('touchstart', prime, { passive: true });
    stage.addEventListener('touchmove', handlers.block, { passive: false, capture: true });
    stage.addEventListener('wheel', handlers.block, { passive: false, capture: true });
    stage.addEventListener('dblclick', handlers.block, { passive: false, capture: true });
  }

  function unbind() {
    if (!canvas || !stage) return;
    canvas.removeEventListener('pointerdown', handlers.down);
    canvas.removeEventListener('pointermove', handlers.move);
    canvas.removeEventListener('pointerup', handlers.up);
    canvas.removeEventListener('pointercancel', handlers.up);
    window.removeEventListener('pointerup', handlers.up);
    window.removeEventListener('pointercancel', handlers.up);
    canvas.removeEventListener('touchstart', prime);
    stage.removeEventListener('touchmove', handlers.block, { capture: true });
    stage.removeEventListener('wheel', handlers.block, { capture: true });
    stage.removeEventListener('dblclick', handlers.block, { capture: true });
  }

  function start(options) {
    if (options) {
      for (var key in options) {
        if (Object.prototype.hasOwnProperty.call(options, key)) opt[key] = options[key];
      }
    }
    if (!canvas) init(opt);
    if (!canvas || !ctx || !fogCtx || !maskCtx) return false;
    if (active) return true;
    active = true;
    cleared = false;
    progress = 0;
    pointerDown = false;
    hasPoint = false;
    pausedAt = 0;
    ripples = [];
    lastRippleAt = 0;
    window.clearTimeout(dissolveTimer);
    canvas.hidden = false;
    canvas.classList.remove('is-dissolving');
    canvas.classList.add('is-visible');
    resize(false, true);
    maskCtx.clearRect(0, 0, width, height);
    startVeil();
    if (stage) stage.classList.add('is-story-active');
    startedAt = performance.now();
    render(startedAt);
    bind();
    window.addEventListener('resize', onResize);
    if (window.ResizeObserver) {
      observer = new window.ResizeObserver(onResize);
      observer.observe(canvas);
    }
    viewport = window.visualViewport || null;
    if (viewport) viewport.addEventListener('resize', onResize);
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
      if (active) resize(true);
    }, 120);
  }

  function dissolve(ms) {
    if (!canvas) return;
    var duration = Number(ms);
    if (!isFinite(duration) || duration <= 0) duration = CLEAR_LINGER_MS;
    canvas.style.setProperty('--mist-out-ms', duration + 'ms');
    canvas.classList.add('is-dissolving');
    window.clearTimeout(dissolveTimer);
    dissolveTimer = window.setTimeout(function () {
      stop();
    }, duration + 60);
  }

  function stop() {
    if (!active) return;
    active = false;
    cleared = true;
    pointerDown = false;
    pausedAt = 0;
    paintPending = false;
    stopGrowing();
    stopVeil();
    window.clearTimeout(dissolveTimer);
    window.clearTimeout(resizeTimer);
    resizeTimer = 0;
    window.cancelAnimationFrame(raf);
    raf = 0;
    unbind();
    window.removeEventListener('resize', onResize);
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (viewport) {
      viewport.removeEventListener('resize', onResize);
      viewport = null;
    }
    if (canvas) {
      canvas.classList.remove('is-visible', 'is-dissolving');
      canvas.hidden = true;
      canvas.style.removeProperty('--mist-out-ms');
    }
    if (stage) stage.classList.remove('is-story-active');
    if (ctx) ctx.clearRect(0, 0, width, height);
    if (maskCtx) maskCtx.clearRect(0, 0, width, height);
    ripples = [];
    lastRippleAt = 0;
    progress = 0;
    clearedCells = 0;
    if (typeof opt.onStop === 'function') {
      try { opt.onStop(); } catch (_) {}
    }
  }
})();
