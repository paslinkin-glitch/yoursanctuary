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
  var VEIL_FILL = 'rgba(18, 22, 21, 0.028)';
  var SPRITE_SIZE = 128;
  var LAYERS = [
    { count: 22, period: 19, drift: 12, alpha: 0.18 },
    { count: 24, period: 25, drift: 28, alpha: 0.15 },
    { count: 20, period: 33, drift: 12, alpha: 0.10 }
  ];

  var canvas = null;
  var ctx = null;
  var stage = null;
  var fog = null;
  var fogCtx = null;
  var mask = null;
  var maskCtx = null;
  var sprite = null;
  var width = 0;
  var height = 0;
  var dpr = 1;
  var puffs = [];
  var grid = null;
  var gridCols = 0;
  var gridRows = 0;
  var clearedCells = 0;
  var progress = 0;
  var active = false;
  var cleared = false;
  var raf = 0;
  var startedAt = 0;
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

  function init(options) {
    opt = options || {};
    canvas = document.getElementById('mistCanvas');
    stage = document.getElementById('stage');
    if (!canvas) return api;
    ctx = canvas.getContext('2d');
    fog = document.createElement('canvas');
    fogCtx = fog.getContext('2d');
    mask = document.createElement('canvas');
    maskCtx = mask.getContext('2d');
    buildSprite();
    return api;
  }

  function buildSprite() {
    sprite = document.createElement('canvas');
    sprite.width = SPRITE_SIZE;
    sprite.height = SPRITE_SIZE;
    var paint = sprite.getContext('2d');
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

  function isActive() {
    return active;
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    [canvas, fog, mask].forEach(function (layer) {
      layer.width = Math.round(width * dpr);
      layer.height = Math.round(height * dpr);
    });
    [ctx, fogCtx, maskCtx].forEach(function (context) {
      if (context) context.setTransform(dpr, 0, 0, dpr, 0, 0);
    });
    seedPuffs();
    buildGrid();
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

  function buildGrid() {
    var cell = Math.max(8, Math.min(width, height) / 42);
    gridCols = Math.max(8, Math.ceil(width / cell));
    gridRows = Math.max(8, Math.ceil(height / cell));
    grid = new Uint8Array(gridCols * gridRows);
    clearedCells = 0;
    progress = 0;
  }

  function render(time) {
    if (!active) return;
    var seconds = (time - startedAt) / 1000;
    fogCtx.clearRect(0, 0, width, height);
    fogCtx.fillStyle = 'rgba(255,255,255,0.18)';
    fogCtx.fillRect(0, 0, width, height);

    for (var i = 0; i < puffs.length; i += 1) {
      var puff = puffs[i];
      var layer = LAYERS[puff.layer];
      var wave = Math.sin(seconds * (Math.PI * 2 / layer.period) + puff.phase);
      var cx = (puff.x + wave * (layer.drift / width)) * width;
      var cy = (puff.y + Math.cos(seconds * (Math.PI * 2 / layer.period) * 0.62 + puff.phase) *
        (layer.drift / height)) * height;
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

    raf = window.requestAnimationFrame(render);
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
    if (!maskCtx) return;
    var gradient = maskCtx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, 'rgba(255,255,255,0.92)');
    gradient.addColorStop(0.55, 'rgba(255,255,255,0.58)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    maskCtx.fillStyle = gradient;
    maskCtx.beginPath();
    maskCtx.arc(x, y, radius, 0, Math.PI * 2);
    maskCtx.fill();
    mark(x, y, radius * 0.86);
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
      if (!active || !pointerDown || cleared) return;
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
      if (!active || cleared || pointerDown || !maskCtx) return;
      if (progress / 100 >= VEIL_LIMIT) return;
      maskCtx.globalCompositeOperation = 'source-over';
      maskCtx.fillStyle = VEIL_FILL;
      maskCtx.fillRect(0, 0, width, height);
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

  function position(event) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    };
  }

  function onPointerDown(event) {
    if (!active || cleared) return;
    event.preventDefault();
    event.stopPropagation();
    prime();
    pointerDown = true;
    var point = position(event);
    lastX = point.x;
    lastY = point.y;
    hasPoint = true;
    growRadius = brushRadius();
    wipe(lastX, lastY, growRadius);
    startGrowing();
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(event.pointerId); } catch (_) {}
    }
  }

  function onPointerMove(event) {
    if (!active || !pointerDown) return;
    event.preventDefault();
    event.stopPropagation();
    var point = position(event);
    if (!hasPoint) {
      lastX = point.x;
      lastY = point.y;
      hasPoint = true;
    }
    wipeLine(lastX, lastY, point.x, point.y, growRadius);
    lastX = point.x;
    lastY = point.y;
  }

  function onPointerUp(event) {
    if (!active) return;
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
    if (!canvas) return false;
    if (active) return true;
    active = true;
    cleared = false;
    progress = 0;
    pointerDown = false;
    hasPoint = false;
    window.clearTimeout(dissolveTimer);
    canvas.hidden = false;
    canvas.classList.remove('is-dissolving');
    canvas.classList.add('is-visible');
    resize();
    maskCtx.clearRect(0, 0, width, height);
    startVeil();
    if (stage) stage.classList.add('is-story-active');
    startedAt = performance.now();
    render(startedAt);
    bind();
    window.addEventListener('resize', onResize);
    if (typeof opt.onStart === 'function') {
      try { opt.onStart(); } catch (_) {}
    }
    return true;
  }

  function onResize() {
    if (!active) return;
    resize();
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
    stopGrowing();
    stopVeil();
    window.clearTimeout(dissolveTimer);
    window.cancelAnimationFrame(raf);
    raf = 0;
    unbind();
    window.removeEventListener('resize', onResize);
    if (canvas) {
      canvas.classList.remove('is-visible', 'is-dissolving');
      canvas.hidden = true;
      canvas.style.removeProperty('--mist-out-ms');
    }
    if (stage) stage.classList.remove('is-story-active');
    if (ctx) ctx.clearRect(0, 0, width, height);
    if (maskCtx) maskCtx.clearRect(0, 0, width, height);
    if (typeof opt.onStop === 'function') {
      try { opt.onStop(); } catch (_) {}
    }
  }
})();
