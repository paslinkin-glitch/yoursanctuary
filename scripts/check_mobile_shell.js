'use strict';

// Real Chromium, emulated mobile viewport; no external media is fetched.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const appRoot = path.resolve(__dirname, '..', 'app');
const landingRoot = path.resolve(__dirname, '..', 'landing');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ys-mobile-'));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.woff2': 'font/woff2', '.webm': 'video/webm',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml' };

function serve(root) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const testVideo = url.pathname === '/__loop.webm';
    const file = testVideo
      ? path.join(landingRoot, 'background.webm')
      : path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!testVideo && !file.startsWith(root + path.sep)) {
      res.writeHead(404).end(); return;
    }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end(); return;
    }
    const type = mime[path.extname(file)] || 'application/octet-stream';
    const size = fs.statSync(file).size;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] !== '' || range[2] !== '')) {
      let start = range[1] === '' ? Math.max(0, size - Number(range[2])) : Number(range[1]);
      let end = range[1] === '' || range[2] === '' ? size - 1 : Number(range[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end(); return;
      }
      end = Math.min(end, size - 1);
      res.writeHead(206, {
        'Content-Type': type,
        'Content-Length': end - start + 1,
        'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
        'Accept-Ranges': 'bytes'
      });
      fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': size,
      'Accept-Ranges': 'bytes'
    });
    fs.createReadStream(file).pipe(res);
  });
}

const appServer = serve(appRoot);
const landingServer = serve(landingRoot);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const LIVE_APP_URL = 'https://digital-sanctuary.website.twcstorage.ru/';
const RUSTORE_URL = 'https://www.rustore.ru/catalog/app/ru.yoursanctuary.android';
let chrome, socket, seq = 0;
let serveVideo = false;
const pending = new Map();
const errors = [];

function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pending.delete(id); reject(new Error('CDP timeout: ' + method));
    }, 10000);
    pending.set(id, result => {
      clearTimeout(timeout);
      if (result.error) reject(new Error(result.error.message));
      else resolve(result.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  assert(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function touch(type, points) {
  return send('Input.dispatchTouchEvent', { type, touchPoints: points });
}
async function tap(x, y) {
  const point = { x, y, id: 1, radiusX: 1, radiusY: 1, force: 1 };
  await touch('touchStart', [point]);
  await delay(25);
  await touch('touchEnd', []);
  await delay(160);
}
async function drag(x, fromY, toY) {
  const point = y => ({ x: Math.round(x), y, id: 1, radiusX: 1, radiusY: 1, force: 1 });
  await touch('touchStart', [point(fromY)]);
  await delay(25);
  await touch('touchMove', [point((fromY + toY) / 2)]);
  await delay(25);
  await touch('touchMove', [point(toY)]);
  await delay(25);
  await touch('touchEnd', []);
  await delay(380);
}
async function swipe(width, fromY, toY) {
  return drag(width / 2, fromY, toY);
}
async function flick(x, fromY, toY) {
  const point = y => ({ x: Math.round(x), y, id: 1, radiusX: 1, radiusY: 1, force: 1 });
  await touch('touchStart', [point(fromY)]);
  await delay(20);
  await touch('touchMove', [point(toY)]);
  await touch('touchEnd', []);
  await delay(380);
}
async function partialDrag(width, fromY, toY) {
  const point = y => ({ x: Math.round(width / 2), y: Math.round(y), id: 1, radiusX: 1, radiusY: 1, force: 1 });
  await touch('touchStart', [point(fromY)]);
  await delay(25);
  await touch('touchMove', [point(toY)]);
  await delay(140);
  const during = await evaluate(appSnapshot());
  await touch('touchCancel', []);
  await delay(380);
  return during;
}
async function quickSwipe(width, fromY, toY) {
  const point = y => ({ x: Math.round(width / 2), y, id: 1, radiusX: 1, radiusY: 1, force: 1 });
  await touch('touchStart', [point(fromY)]);
  await touch('touchMove', [point((fromY + toY) / 2)]);
  await touch('touchMove', [point(toY)]);
  await touch('touchEnd', []);
  await delay(90);
}

async function waitFor(expression, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    try { last = await evaluate(expression); } catch (error) { last = null; }
    if (last) return last;
    await delay(50);
  }
  throw new Error(label + ': ' + JSON.stringify(last));
}

function appSnapshot() {
  return `(async () => {
    await document.fonts.ready;
    const style = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const computed = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return { display: computed.display, visibility: computed.visibility, opacity: computed.opacity,
        width: rect.width, height: rect.height, position: computed.position,
        pointerEvents: computed.pointerEvents, zIndex: computed.zIndex, objectFit: computed.objectFit };
    };
    const rectOf = (element) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom,
        width: rect.width, height: rect.height };
    };
    const stage = document.getElementById('stage');
    const video = document.getElementById('playerCurrent');
    const navigation = performance.getEntriesByType('navigation')[0];
    const videos = Array.from(document.querySelectorAll('video')).map((node) => {
      const rect = node.getBoundingClientRect();
      const computed = getComputedStyle(node);
      return {
        id: node.id, className: node.className,
        top: rect.top, left: rect.left, width: rect.width, height: rect.height,
        position: computed.position, objectFit: computed.objectFit,
        opacity: computed.opacity, transform: computed.transform,
        pointerEvents: computed.pointerEvents, zIndex: computed.zIndex,
        ariaHidden: node.getAttribute('aria-hidden'), hidden: node.hidden,
        paused: node.paused
      };
    });
    const bar = document.querySelector('.stage-bottom-bar');
    const controls = document.querySelector('.stage-controls');
    const top = document.querySelector('.stage-top');
    const shareButton = document.getElementById('stageShareBtn');
    const buttonInfo = (id) => {
      const element = document.getElementById(id);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      const computed = getComputedStyle(element);
      const icon = element.querySelector('svg.stage-icon');
      const iconComputed = icon ? getComputedStyle(icon) : null;
      const bars = element.querySelector('.stage-pause-bars');
      const play = element.querySelector('.stage-pause-play');
      return {
        id, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
        width: rect.width, height: rect.height,
        display: computed.display, visibility: computed.visibility, opacity: computed.opacity,
        pointerEvents: computed.pointerEvents, touchAction: computed.touchAction,
        backgroundColor: computed.backgroundColor, borderTopWidth: computed.borderTopWidth,
        borderRadius: computed.borderRadius, boxShadow: computed.boxShadow, color: computed.color,
        ariaLabel: element.getAttribute('aria-label'), ariaPressed: element.getAttribute('aria-pressed'),
        text: element.textContent.replace(/\s+/g, ' ').trim(),
        icon: icon ? {
          width: iconComputed.width, height: iconComputed.height, stroke: iconComputed.stroke,
          strokeWidth: icon.getAttribute('stroke-width'), linecap: icon.getAttribute('stroke-linecap'),
          linejoin: icon.getAttribute('stroke-linejoin'), fill: icon.getAttribute('fill')
        } : null,
        pauseBars: bars ? getComputedStyle(bars).display : null,
        pausePlay: play ? getComputedStyle(play).display : null,
        waveOpacity: Array.from(element.querySelectorAll('.stage-sound-wave')).map((wave) => getComputedStyle(wave).opacity)
      };
    };
    const controlRow = controls ? {
      display: getComputedStyle(controls).display,
      alignItems: getComputedStyle(controls).alignItems,
      justifyContent: getComputedStyle(controls).justifyContent,
      gap: parseFloat(getComputedStyle(controls).gap) || 0,
      pointerEvents: getComputedStyle(controls).pointerEvents,
      rect: rectOf(controls),
      items: ['stageAudioBtn', 'stageHoldHint', 'stageShareBtn'].map(buttonInfo)
    } : null;
    const topVisible = top ? Array.from(top.children).filter((node) => {
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && box.width > 0 && box.height > 0;
    }).map((node) => node.className) : [];
    const snapshot = window.SanctuaryPlayer && typeof window.SanctuaryPlayer.snapshot === 'function'
      ? window.SanctuaryPlayer.snapshot() : null;
    const sceneMeta = document.getElementById('stageSceneMeta');
    const entryBg = document.querySelector('#entry .entry-bg');
    const entryBgStyle = entryBg ? getComputedStyle(entryBg) : null;
    return {
      width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      bodyScrollHeight: document.body.scrollHeight,
      readyMs: Math.round(navigation.domContentLoadedEventEnd),
      player: !!(window.SanctuaryPlayer && window.SanctuaryPlayer.ready),
      entryHidden: document.getElementById('entry').hidden,
      bodyInside: document.body.classList.contains('is-inside'),
      stageInert: stage.inert,
      onboarding: !!document.getElementById('onboarding'),
      exitButton: !!document.getElementById('exitBtn'),
      installUi: !!(document.getElementById('installBanner') || document.getElementById('installSheetLayer')),
      manifestLink: !!document.querySelector('link[rel="manifest"]'),
      pwaMeta: !!document.querySelector('meta[name="mobile-web-app-capable"],meta[name="apple-mobile-web-app-capable"]'),
      videoCount: document.querySelectorAll('video').length,
      loopGhost: videos.find((layer) => layer.id === 'loopGhostVideo') || null,
      entryBg: entryBg ? {
        backgroundColor: entryBgStyle.backgroundColor, backgroundImage: entryBgStyle.backgroundImage,
        imageCount: entryBg.querySelectorAll('img,video').length,
        width: entryBg.getBoundingClientRect().width, height: entryBg.getBoundingClientRect().height
      } : null,
      controlsVisible: stage.classList.contains('is-controls-visible'),
      stageClass: stage.className,
      bodyClass: document.body.className,
      clip: snapshot ? snapshot.clip : null,
      sceneMeta: sceneMeta ? sceneMeta.textContent : '',
      stageRect: rectOf(stage),
      videoRect: rectOf(video),
      stagePosition: getComputedStyle(stage).position,
      stageOverflow: getComputedStyle(stage).overflow,
      stageTouchAction: getComputedStyle(stage).touchAction,
      videoPosition: getComputedStyle(video).position,
      videoObjectFit: getComputedStyle(video).objectFit,
      videos,
      barPointerEvents: bar ? getComputedStyle(bar).pointerEvents : null,
      controlsPointerEvents: controls ? getComputedStyle(controls).pointerEvents : null,
      controlRow,
      topVisible,
      topShare: Boolean(top && top.querySelector('#stageShareBtn')),
      bottomShare: Boolean(controls && shareButton && controls.contains(shareButton)),
      counter: Boolean(document.getElementById('stageCounterCurrent') && document.getElementById('stageCounterTotal')),
      progressRect: rectOf(document.querySelector('.stage-progress')),
      counterRect: rectOf(document.querySelector('.stage-counter')),
      bottomBarRect: rectOf(bar),
      hud: style('#hud'),
      audio: style('#stageAudioBtn'),
      menu: {
        top: style('.stage-top'),
        progress: style('.stage-progress'),
        bottom: style('.stage-bottom-bar'),
        controls: style('.stage-controls'),
        audio: style('#stageAudioBtn'),
        hold: style('#stageHoldHint'),
        share: style('#stageShareBtn')
      }
    };
  })()`;
}

async function openApp(url) {
  await send('Page.navigate', { url });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      ready = await evaluate('document.readyState === "complete" && !!window.SanctuaryPlayer && location.href === ' + JSON.stringify(url));
    } catch (_) {}
    if (ready) break;
    await delay(150);
  }
  assert(ready, 'App shell did not initialize: ' + url);
  // Media bytes are held by Fetch; keep the shell's own error overlay out of
  // this UI pass so the menu can be judged against a calm stage.
  await evaluate('(() => { if (window.SanctuaryPlayer) window.SanctuaryPlayer.onError = function () {}; })()');
  await evaluate(`(async () => {
    const img = document.getElementById('entryBgImage');
    if (!img || img.complete) return;
    await new Promise((resolve) => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
      setTimeout(resolve, 4000);
    });
  })()`);
  // Let the first-frame entrance animation finish before judging the menu.
  await delay(1000);
}

function checkDirectEntry(result, width, label) {
  assert(result.player, 'Player not initialized');
  assert(result.scrollWidth <= width + 1, 'Horizontal overflow: ' + JSON.stringify(result));
  assert(result.entryHidden === true, label + ': the entrance is still visible');
  assert(result.bodyInside === true, label + ': the feed is not active');
  assert(result.stageInert === false, label + ': the stage is still inert');
  assert(result.onboarding === false, label + ': onboarding markup is present');
  assert(result.exitButton === false, label + ': the close cross is still rendered');
  assert(result.installUi === false, label + ': an install offer is still in the DOM');
  assert(result.manifestLink === false, label + ': the manifest is still linked');
  assert(result.pwaMeta === false, label + ': installable PWA meta is still present');
  assert(result.videoCount === 3, label + ': expected two slots plus the loop ghost: ' + JSON.stringify(result.videos));
  assert(result.entryBg && result.entryBg.backgroundColor === 'rgb(16, 17, 16)' &&
    result.entryBg.backgroundImage === 'none' && result.entryBg.imageCount === 0,
    label + ': the internal entrance must have a solid dark placeholder: ' + JSON.stringify(result.entryBg));
  assert(result.scrollHeight <= result.height + 1 && result.bodyScrollHeight <= result.height + 1,
    label + ': the feed scrolls the page: ' + JSON.stringify({ scrollHeight: result.scrollHeight, height: result.height }));
  assert(result.stageRect && Math.abs(result.stageRect.top) <= 0.5 && Math.abs(result.stageRect.left) <= 0.5 &&
    result.stageRect.width >= width - 0.5 && result.stageRect.height >= result.height - 0.5,
    label + ': the stage is not full viewport: ' + JSON.stringify(result.stageRect));
  assert(result.videoRect && Math.abs(result.videoRect.top - result.stageRect.top) <= 0.5 &&
    Math.abs(result.videoRect.left - result.stageRect.left) <= 0.5 &&
    Math.abs(result.videoRect.width - result.stageRect.width) <= 0.5 &&
    Math.abs(result.videoRect.height - result.stageRect.height) <= 0.5,
    label + ': the first video does not fill the viewport: ' + JSON.stringify(result.videoRect));
  assert(result.stagePosition === 'fixed' && result.stageOverflow === 'hidden' && result.stageTouchAction === 'none',
    label + ': the stage is not a fixed clipped surface');
  assert(result.videoPosition === 'absolute' && result.videoObjectFit === 'cover',
    label + ': the first video is not absolute cover: ' + JSON.stringify({ position: result.videoPosition, fit: result.videoObjectFit }));
  assert(Array.isArray(result.videos) && result.videos.length === 3,
    label + ': expected two slots and the loop ghost: ' + JSON.stringify(result.videos));
  for (const layer of result.videos) {
    assert(layer.position === 'absolute' && layer.objectFit === 'cover',
      label + ': video ' + layer.id + ' is not an absolute cover layer: ' + JSON.stringify(layer));
    assert(Math.abs(layer.top) <= 0.5 && Math.abs(layer.left) <= 0.5 &&
      Math.abs(layer.width - width) <= 0.5 && Math.abs(layer.height - result.height) <= 0.5,
      label + ': video ' + layer.id + ' does not fill the viewport: ' + JSON.stringify(layer));
    assert(layer.transform === 'none',
      label + ': video ' + layer.id + ' carries a swipe offset: ' + layer.transform);
  }
  const ghostLayer = result.loopGhost;
  assert(ghostLayer && ghostLayer.position === 'absolute' && ghostLayer.objectFit === 'cover' &&
    Math.abs(ghostLayer.top) <= 0.5 && Math.abs(ghostLayer.left) <= 0.5 &&
    Math.abs(ghostLayer.width - width) <= 0.5 && Math.abs(ghostLayer.height - result.height) <= 0.5,
    label + ': the loop ghost is not a full-viewport absolute layer: ' + JSON.stringify(ghostLayer));
  assert(ghostLayer.opacity === '0' && ghostLayer.paused === true &&
    ghostLayer.pointerEvents === 'none' && ghostLayer.ariaHidden === 'true',
    label + ': the loop ghost is not hidden at rest: ' + JSON.stringify(ghostLayer));
  assert(!/is-dragging|is-swipe-preview/.test(result.stageClass + ' ' + result.videos.map((layer) => layer.className).join(' ')),
    label + ': a swipe preview state is still applied at rest: ' + result.stageClass);
  assert(result.barPointerEvents === 'none',
    label + ': the bottom bar strip intercepts touches: ' + result.barPointerEvents);
  assert(result.controlsPointerEvents === 'none',
    label + ': the icon row intercepts touches outside its buttons: ' + result.controlsPointerEvents);
  assert(result.topShare === false && result.bottomShare === true,
    label + ': share is not in the bottom control row: ' + JSON.stringify({ top: result.topShare, bottom: result.bottomShare }));
  assert(Array.isArray(result.topVisible) && result.topVisible.length === 0,
    label + ': the header still shows the wordmark: ' + JSON.stringify(result.topVisible));
  assert(result.counter === true && result.counterRect && result.counterRect.width === 0 && result.counterRect.height === 0, label + ': the numerical counter must stay hidden');
  const row = result.controlRow;
  assert(row && row.display === 'flex' && row.alignItems === 'center' && row.justifyContent === 'center',
    label + ': the three controls are not one centred flex row: ' + JSON.stringify(row));
  assert(row.pointerEvents === 'none',
    label + ': the control row is not pointer-transparent: ' + row.pointerEvents);
  assert(row.gap >= 19.9 && row.gap <= 40.1,
    label + ': the control gap is outside clamp(20px, 8vw, 40px): ' + row.gap);
  assert(Array.isArray(row.items) && row.items.length === 3,
    label + ': the control row does not hold exactly three buttons: ' + JSON.stringify(row.items));
  const [sound, pause, share] = row.items;
  for (const [name, item] of [['sound', sound], ['pause', pause], ['share', share]]) {
    assert(item, label + ': missing ' + name + ' control');
    assert(item.display !== 'none' && item.visibility === 'visible' && Number(item.opacity) > 0.8,
      label + ': ' + name + ' control is hidden: ' + JSON.stringify(item));
    assert(item.width >= 44 && item.height >= 44,
      label + ': ' + name + ' control is smaller than 44x44: ' + JSON.stringify(item));
    assert(Math.abs(item.top - sound.top) <= 0.75,
      label + ': ' + name + ' control is off the horizontal axis');
    assert(item.pointerEvents === 'auto' && item.touchAction === 'none',
      label + ': ' + name + ' control does not own its touch: ' + JSON.stringify(item));
    assert(item.backgroundColor === 'rgba(0, 0, 0, 0)' && item.borderTopWidth === '0px' &&
      item.boxShadow === 'none' && item.borderRadius === '0px',
      label + ': ' + name + ' control carries a fill, frame or shadow: ' + JSON.stringify(item));
    assert(Boolean(item.ariaLabel), label + ': ' + name + ' control has no aria-label');
    assert(item.color === 'rgb(231, 231, 227)' && item.icon.stroke === 'rgb(231, 231, 227)',
      label + ': ' + name + ' icon does not use the shared neutral foreground: ' + JSON.stringify(item));
    assert(item.icon && item.icon.width === '24px' && item.icon.height === '24px' &&
      item.icon.strokeWidth === '1.6' && item.icon.linecap === 'round' &&
      item.icon.linejoin === 'round' && item.icon.fill === 'none',
      label + ': ' + name + ' icon is not a 24 px line icon: ' + JSON.stringify(item.icon));
  }
  assert(sound.right < pause.left && pause.right < share.left,
    label + ': the control order is not sound -> pause -> share: ' + JSON.stringify(row.items.map((item) => item.id)));
  assert(share.text === '', label + ': the share control still carries a visible text label');
  assert(sound.ariaPressed === 'false' && pause.ariaPressed === 'false' && share.ariaPressed === null,
    label + ': the control pressed states are not set');
  assert(sound.icon && sound.waveOpacity.length === 2 && sound.waveOpacity.every((value) => Number(value) === 1),
    label + ': the sound icon lost its sound waves');
  assert(pause.pauseBars === 'block' && pause.pausePlay === 'none',
    label + ': the pause control does not show two bars at rest');
  assert(result.progressRect && result.counterRect && result.bottomBarRect &&
    result.progressRect.bottom <= row.rect.top + 0.5 &&
    result.bottomBarRect.bottom <= row.rect.top + 0.5,
    label + ': the control row is not directly under the progress: ' +
      JSON.stringify({ progress: result.progressRect, counter: result.counterRect, row: row.rect }));
  assert(result.hud.position === 'absolute' && result.hud.pointerEvents === 'none' &&
    result.hud.visibility === 'visible' && Number(result.hud.opacity) > 0.99,
    label + ': the menu is not an overlay outside the layout: ' + JSON.stringify(result.hud));
  assert(result.audio.pointerEvents === 'auto',
    label + ': menu buttons do not receive taps: ' + JSON.stringify(result.audio));
  for (const [name, item] of Object.entries(result.menu)) {
    assert(item, label + ': missing menu item ' + name);
    assert(item.display !== 'none', label + ': menu item hidden: ' + name + ' ' + JSON.stringify(item));
    assert(item.visibility === 'visible', label + ': menu item invisible: ' + name + ' ' + JSON.stringify(item));
    assert(Number(item.opacity) > 0.8, label + ': menu item transparent: ' + name + ' ' + JSON.stringify(item));
    // The legacy counter container has no visible children. The controls
    // are a separate row and must still have a real hit area.
    if (name === 'bottom') {
      assert(item.width > 0 && item.height === 0 && item.pointerEvents === 'none',
        label + ': hidden counter reserved space or captured input');
      continue;
    }
    assert(item.width > 0 && item.height > 0, label + ': menu item has no box: ' + name + ' ' + JSON.stringify(item));
  }
}

async function checkLoopCrossfade(origin, width, height) {
  serveVideo = true;
  await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }]
  });
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  try {
    await evaluate("localStorage.removeItem('sanctuary.hint.seen')");
    await openApp(origin + '/?route=journey');
    const started = await waitFor(`(() => {
      const player = window.SanctuaryPlayer;
      const video = player && typeof player.active === 'function' ? player.active() : null;
      if (!video || video.readyState < 3 || video.paused || video.currentTime <= 0.2 || video.duration <= 1) return null;
      return { clip: player.snapshot().clip, duration: video.duration, loop: video.loop,
        videoCount: document.querySelectorAll('video').length };
    })()`, 15000, 'real video playback did not start');
    const hint = await waitFor(`(() => {
      const node = document.getElementById('stageHint');
      if (node.hidden) return null;
      const box = node.getBoundingClientRect();
      const caption = document.getElementById('caption').getBoundingClientRect();
      return { width: box.width, height: box.height, bottom: box.bottom, top: box.top,
        left: box.left, right: box.right, captionTop: caption.top,
        pointer: getComputedStyle(node).pointerEvents };
    })()`, 2000, 'missing first swipe hint');
    assert(hint.width > 0 && hint.height > 0 && hint.left >= 0 && hint.right <= width &&
      hint.top > 0 && hint.bottom < hint.captionTop && hint.pointer === 'none',
      'first swipe hint overlaps captions or captures gestures: ' + JSON.stringify(hint));
    console.log('SWIPE_HINT_PASS', width, JSON.stringify(hint));
    assert.equal(started.videoCount, 3, 'the loop pass did not have the ghost layer');
    assert.equal(started.loop, true, 'an ordinary frame lost its native loop');
    assert.equal(await evaluate(`document.getElementById('loopGhostVideo').getAttribute('src') ===
      window.SanctuaryPlayer.active().getAttribute('src')`), true,
      'the loop ghost does not carry the current clip at rest');

    await evaluate(`(() => {
      const ghost = document.getElementById('loopGhostVideo');
      window.__ysLoopSnaps = [];
      window.__ysLoopSeen = false;
      window.__ysLoopRunning = false;
      const snap = () => {
        const player = window.SanctuaryPlayer;
        const current = player && typeof player.active === 'function' ? player.active() : null;
        const videos = Array.from(document.querySelectorAll('video')).map((video) => {
          const rect = video.getBoundingClientRect();
          const computed = getComputedStyle(video);
          return { id: video.id, className: video.className, opacity: computed.opacity,
            position: computed.position, objectFit: computed.objectFit, transform: computed.transform,
            top: rect.top, left: rect.left, width: rect.width, height: rect.height, paused: video.paused };
        });
        window.__ysLoopSnaps.push({
          width: innerWidth, height: innerHeight, videos,
          current: current ? { className: current.className, opacity: getComputedStyle(current).opacity,
            time: current.currentTime, loop: current.loop } : null,
          ghost: { className: ghost.className, opacity: getComputedStyle(ghost).opacity,
            paused: ghost.paused, muted: ghost.muted, time: ghost.currentTime,
            src: ghost.getAttribute('src'), ariaHidden: ghost.getAttribute('aria-hidden') }
        });
      };
      if (window.__ysLoopObserver) window.__ysLoopObserver.disconnect();
      if (window.__ysLoopTimer) clearInterval(window.__ysLoopTimer);
      const observer = new MutationObserver(() => {
        if (!ghost.classList.contains('is-loop-visible')) {
          if (window.__ysLoopTimer) { clearInterval(window.__ysLoopTimer); window.__ysLoopTimer = 0; }
          window.__ysLoopRunning = false;
          return;
        }
        if (window.__ysLoopRunning) return;
        window.__ysLoopSeen = true;
        window.__ysLoopRunning = true;
        snap();
        let ticks = 0;
        window.__ysLoopTimer = setInterval(() => {
          snap();
          ticks += 1;
          if (ticks > 35) {
            clearInterval(window.__ysLoopTimer);
            window.__ysLoopTimer = 0;
            window.__ysLoopRunning = false;
          }
        }, 40);
      });
      observer.observe(ghost, { attributes: true, attributeFilter: ['class'] });
      window.__ysLoopObserver = observer;
    })()`);

    const seekNearEnd = async () => evaluate(`(() => {
      const player = window.SanctuaryPlayer;
      const video = player.active();
      window.__ysLoopSeen = false;
      video.currentTime = Math.max(0, video.duration - 1.7);
      return { clip: player.snapshot().clip, time: video.currentTime, duration: video.duration };
    })()`);
    const waitFadeStart = () => waitFor('window.__ysLoopSeen === true', 6000,
      'loop crossfade did not start');
    const waitFadeEnd = () => waitFor(`(() => {
      const ghost = document.getElementById('loopGhostVideo');
      const video = window.SanctuaryPlayer.active();
      return !ghost.classList.contains('is-loop-visible') && ghost.paused &&
        video && video.classList.contains('is-current') && !video.classList.contains('is-loop-fading') &&
        video.loop === true;
    })()`, 6000, 'loop crossfade did not finish');

    const firstSeek = await seekNearEnd();
    await waitFadeStart();
    await waitFadeEnd();
    const snapshots = await evaluate('window.__ysLoopSnaps');
    assert(Array.isArray(snapshots) && snapshots.length >= 3,
      'no loop crossfade frames were captured: ' + JSON.stringify(snapshots));
    const blended = snapshots.filter((sample) =>
      Number(sample.current.opacity) > 0.05 && Number(sample.current.opacity) < 0.95 &&
      Number(sample.ghost.opacity) > 0.05 && Number(sample.ghost.opacity) < 0.95);
    assert(blended.length > 0, 'the loop seam never showed two blended full-screen layers: ' +
      JSON.stringify(snapshots.map((sample) => ({
        current: sample.current.opacity, ghost: sample.ghost.opacity
      }))));
    for (const sample of snapshots) {
      assert.equal(sample.videos.length, 3, 'loop crossfade changed the video layer count');
      for (const layer of sample.videos) {
        assert(layer.position === 'absolute' && layer.objectFit === 'cover' && layer.transform === 'none',
          'loop crossfade put a video layer into the document flow or moved it: ' + JSON.stringify(layer));
        assert(Math.abs(layer.top) <= 0.5 && Math.abs(layer.left) <= 0.5 &&
          Math.abs(layer.width - sample.width) <= 0.5 && Math.abs(layer.height - sample.height) <= 0.5,
          'loop crossfade split or offset a video layer: ' +
            JSON.stringify({ layer, width: sample.width, height: sample.height }));
      }
      const lit = sample.videos.filter((layer) => Number(layer.opacity) > 0.05);
      assert(lit.length <= 2, 'loop crossfade exposed more than two full-screen layers at once: ' +
        JSON.stringify(lit));
      assert(sample.ghost.ariaHidden === 'true' && sample.ghost.muted === true,
        'the loop ghost is not muted and aria-hidden: ' + JSON.stringify(sample.ghost));
    }
    console.log('LOOP_CROSSFADE_PASS', width, JSON.stringify({
      clip: firstSeek.clip, duration: firstSeek.duration,
      frames: snapshots.length, blended: blended.length
    }));

    const secondSeek = await seekNearEnd();
    await waitFadeStart();
    await waitFadeEnd();
    const afterTwo = await evaluate(`(() => {
      const player = window.SanctuaryPlayer;
      const video = player.active();
      const ghost = document.getElementById('loopGhostVideo');
      return { clip: player.snapshot().clip, paused: video.paused, loop: video.loop,
        ghostVisible: ghost.classList.contains('is-loop-visible'), ghostPaused: ghost.paused,
        ghostOpacity: getComputedStyle(ghost).opacity, time: video.currentTime };
    })()`);
    assert.equal(afterTwo.clip, firstSeek.clip, 'the second loop changed the scene');
    assert.equal(afterTwo.paused, false, 'the second loop left the stage paused');
    assert.equal(afterTwo.loop, true, 'the second loop did not restore the native loop');
    assert.equal(afterTwo.ghostVisible, false, 'the second loop left the ghost visible');
    assert.equal(afterTwo.ghostPaused, true, 'the second loop left the ghost playing');
    assert.equal(afterTwo.ghostOpacity, '0', 'the second loop left the ghost on screen');
    assert.equal(secondSeek.clip, firstSeek.clip, 'the loop target changed between passes');
    console.log('LOOP_SECOND_PASS', width, JSON.stringify(afterTwo));

    await seekNearEnd();
    await waitFadeStart();
    const swipeStart = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    await swipe(width, Math.round(height * 0.62), Math.round(height * 0.36));
    const swiped = await waitFor(`(() => {
      const player = window.SanctuaryPlayer;
      const video = player.active();
      const ghost = document.getElementById('loopGhostVideo');
      if (!video || video.paused || video.readyState < 2) return null;
      const clip = player.snapshot().clip;
      if (clip === ${JSON.stringify(firstSeek.clip)}) return null;
      return { clip, ghostVisible: ghost.classList.contains('is-loop-visible'),
        ghostPaused: ghost.paused, className: video.className, loop: video.loop };
    })()`, 7000, 'a swipe during the loop crossfade did not advance');
    assert.equal(swiped.ghostVisible, false, 'the swipe left the loop ghost visible');
    assert.equal(swiped.ghostPaused, true, 'the swipe left the loop ghost playing');
    await delay(350);
    const rest = await evaluate(appSnapshot());
    checkDirectEntry(rest, width, 'after loop swipe ' + width);
    assert.notEqual(rest.clip, swipeStart, 'the loop crossfade swallowed the swipe');
    console.log('LOOP_SWIPE_PASS', width, JSON.stringify({ from: swipeStart, to: swiped.clip }));
  } finally {
    try {
      await evaluate(`(() => {
        if (window.__ysLoopObserver) window.__ysLoopObserver.disconnect();
        if (window.__ysLoopTimer) clearInterval(window.__ysLoopTimer);
        window.__ysLoopTimer = 0;
        window.__ysLoopObserver = null;
      })()`);
    } catch (_) {}
    serveVideo = false;
    await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
}

async function run() {
  await new Promise(resolve => appServer.listen(0, '127.0.0.1', resolve));
  await new Promise(resolve => landingServer.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + appServer.address().port;
  const landingOrigin = 'http://127.0.0.1:' + landingServer.address().port;
  chrome = spawn(process.env.CHROME_BIN || 'google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-background-networking',
    '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let chromeLog = '';
  chrome.stderr.on('data', chunk => { chromeLog = (chromeLog + chunk).slice(-12000); });
  let launchError;
  chrome.on('error', error => { launchError = error; });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 300 && !fs.existsSync(portFile); i++) {
    if (launchError) throw launchError;
    if (chrome.exitCode !== null) throw new Error('Chromium exited: ' + chrome.exitCode + '\n' + chromeLog);
    await delay(100);
  }
  assert(fs.existsSync(portFile), 'Chromium failed to start: ' + chromeLog);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const page = targets.find(target => target.type === 'page');
  assert(page, 'No Chromium page');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const done = pending.get(msg.id); pending.delete(msg.id); done(msg);
    }
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      const text = (msg.params.args || []).map(arg => arg.value || arg.description || '').join(' ');
      errors.push('console.error: ' + text);
    }
    if (msg.method === 'Fetch.requestPaused') {
      const request = msg.params.request || {};
      if (serveVideo && /\.mp4(?:$|[?#])/i.test(request.url || '')) {
        /* A real tracked WebM stands in for every catalogue MP4 during the
           loop pass; the same-origin URL keeps the session single-origin. */
        send('Fetch.continueRequest', {
          requestId: msg.params.requestId,
          url: origin + '/__loop.webm'
        }).catch(() => {});
      }
    }
  });
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  // Hold the video and audio requests pending instead of failing them: the
  // shell must show its menu while the first frame is still on the wire.
  await send('Fetch.enable', { patterns: [
    { urlPattern: '*.mp4*', requestStage: 'Request' },
    { urlPattern: '*.m4a*', requestStage: 'Request' },
    { urlPattern: '*.mp3*', requestStage: 'Request' }
  ] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const landingOnly = process.argv.includes('--landing-only');
  if (!landingOnly) {
  for (const [width, height] of [[320, 640], [390, 844], [844, 390]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    await openApp(origin + '/');
    const first = await evaluate(appSnapshot());
    checkDirectEntry(first, width, 'ordinary ' + width);

    const beforeTap = first.clip;
    await tap(Math.round(width / 2), Math.round(height / 2));
    const tapped = await evaluate(appSnapshot());
    assert(tapped.controlsVisible === true && tapped.clip === beforeTap,
      'tap did not reach the stage menu: ' + JSON.stringify({ controlsVisible: tapped.controlsVisible, clip: tapped.clip, expected: beforeTap }));

    const beforeSwipe = tapped.clip;
    await swipe(width, Math.round(height * 0.62), Math.round(height * 0.36));
    const swiped = await evaluate(appSnapshot());
    checkDirectEntry(swiped, width, 'after swipe ' + width);
    assert(swiped.clip !== beforeSwipe,
      'swipe did not advance the feed: ' + beforeSwipe + ' -> ' + swiped.clip);
    console.log('MOBILE_SHELL_PASS', width, height, JSON.stringify(swiped));

    await openApp(origin + '/?app=1');
    const appMode = await evaluate(appSnapshot());
    checkDirectEntry(appMode, width, '?app=1 ' + width);

    // A second ordinary load must not restore any first-run screen.
    await openApp(origin + '/');
    const repeat = await evaluate(appSnapshot());
    checkDirectEntry(repeat, width, 'repeat ' + width);

    await openApp(origin + '/?install=1');
    const installQuery = await evaluate(appSnapshot());
    checkDirectEntry(installQuery, width, '?install=1 ' + width);
    assert.equal(await evaluate('location.search'), '?install=1',
      '?install=1 was rewritten instead of opening the ordinary feed');

    /* v211 — the route-aware audio button and the share entry. */
    await evaluate('localStorage.setItem("sanctuary.muted", "0")');
    await openApp(origin + '/?route=journey');
    const journeyAudio = await evaluate(`(() => {
      const button = document.getElementById('stageAudioBtn');
      const calls = [];
      window.__ysAudioCalls = calls;
      const originalSetMuted = window.SanctuaryAudio.setMuted;
      const originalNext = window.SanctuaryAudio.nextFateTrack;
      window.SanctuaryAudio.setMuted = function (value) {
        calls.push('mute:' + value);
        return originalSetMuted.call(this, value);
      };
      window.SanctuaryAudio.nextFateTrack = function () {
        calls.push('next');
        return originalNext ? originalNext.call(this) : false;
      };
      const state = () => ({
        label: button.getAttribute('aria-label'),
        pressed: button.getAttribute('aria-pressed'),
        action: button.getAttribute('data-action'),
        next: button.classList.contains('is-next-track'),
        muted: button.classList.contains('is-muted'),
        stored: localStorage.getItem('sanctuary.muted'),
        route: window.SanctuaryAudio.route()
      });
      const before = state();
      button.click();
      const muted = state();
      button.click();
      const after = state();
      return { before, muted, after, calls: calls.slice() };
    })()`);
    assert.equal(journeyAudio.before.route, 'journey', 'Journey route was not selected');
    assert.equal(journeyAudio.before.action, 'mute', 'Journey audio button is not the mute control');
    assert.equal(journeyAudio.before.next, false, 'Journey shows the Fate next-track icon');
    assert.equal(journeyAudio.muted.muted, true, 'Journey mute did not set the button state');
    assert.equal(journeyAudio.muted.pressed, 'true', 'Journey mute did not set aria-pressed');
    assert.equal(journeyAudio.muted.stored, '1', 'Journey mute was not persisted');
    assert.equal(journeyAudio.after.muted, false, 'Journey unmute did not clear the button state');
    assert.equal(journeyAudio.after.stored, '0', 'Journey unmute was not persisted');
    assert.deepEqual(journeyAudio.calls, ['mute:true', 'mute:false'],
      'Journey audio button did not mute and unmute through the engine');
    console.log('JOURNEY_AUDIO_PASS', width, JSON.stringify(journeyAudio));

    await evaluate('localStorage.setItem("sanctuary.muted", "0")');
    await openApp(origin + '/?route=stars');
    const starsAudio = await evaluate(`(() => {
      const button = document.getElementById('stageAudioBtn');
      const calls = [];
      const originalSetMuted = window.SanctuaryAudio.setMuted;
      const originalNext = window.SanctuaryAudio.nextFateTrack;
      window.SanctuaryAudio.setMuted = function (value) {
        calls.push('mute:' + value);
        return originalSetMuted.call(this, value);
      };
      window.SanctuaryAudio.nextFateTrack = function () {
        calls.push('next');
        return originalNext ? originalNext.call(this) : false;
      };
      button.click();
      return {
        route: window.SanctuaryAudio.route(),
        action: button.getAttribute('data-action'),
        muted: button.classList.contains('is-muted'),
        pressed: button.getAttribute('aria-pressed'),
        stored: localStorage.getItem('sanctuary.muted'),
        next: button.classList.contains('is-next-track'),
        calls: calls.slice()
      };
    })()`);
    assert.equal(starsAudio.route, 'stars', 'Stars route was not selected');
    assert.equal(starsAudio.action, 'mute', 'Stars audio button is not the mute control');
    assert.equal(starsAudio.next, false, 'Stars shows the Fate next-track icon');
    assert.equal(starsAudio.muted, true, 'Stars mute did not set the button state');
    assert.equal(starsAudio.pressed, 'true', 'Stars mute did not set aria-pressed');
    assert.equal(starsAudio.stored, '1', 'Stars mute was not persisted');
    assert.deepEqual(starsAudio.calls, ['mute:true'],
      'Stars audio button did not mute through the engine');
    console.log('STARS_AUDIO_PASS', width, JSON.stringify(starsAudio));

    await evaluate('localStorage.setItem("sanctuary.muted", "0")');
    await openApp(origin + '/?route=fate');
    const fateAudio = await evaluate(`(() => {
      const button = document.getElementById('stageAudioBtn');
      const soundIcon = button.querySelector('.stage-sound-icon');
      const waves = Array.from(button.querySelectorAll('.stage-sound-wave'));
      const calls = [];
      const originalSetMuted = window.SanctuaryAudio.setMuted;
      const originalNext = window.SanctuaryAudio.nextFateTrack;
      window.SanctuaryAudio.setMuted = function (value) {
        calls.push('mute:' + value);
        return originalSetMuted.call(this, value);
      };
      window.SanctuaryAudio.nextFateTrack = function () {
        calls.push('next');
        return originalNext ? originalNext.call(this) : false;
      };
      const before = {
        route: window.SanctuaryAudio.route(),
        action: button.getAttribute('data-action'),
        label: button.getAttribute('aria-label'),
        next: button.classList.contains('is-next-track'),
        muted: button.classList.contains('is-muted'),
        hasSoundIcon: Boolean(soundIcon),
        soundIcon: soundIcon ? getComputedStyle(soundIcon).display : 'missing',
        waveCount: waves.length,
        waves: waves.map((wave) => getComputedStyle(wave).opacity),
        stored: localStorage.getItem('sanctuary.muted')
      };
      button.click();
      return {
        before,
        after: {
          action: button.getAttribute('data-action'),
          next: button.classList.contains('is-next-track'),
          muted: button.classList.contains('is-muted'),
          stored: localStorage.getItem('sanctuary.muted')
        },
        calls: calls.slice()
      };
    })()`);
    assert.equal(fateAudio.before.route, 'fate', 'Fate route was not selected');
    assert.equal(fateAudio.before.action, 'next-track', 'Fate audio button is not the track switch');
    assert.equal(fateAudio.before.label, 'Сменить музыку', 'Fate audio button has no next-track label');
    assert.equal(fateAudio.before.muted, false, 'Fate audio button is shown as a mute control');
    assert.equal(fateAudio.before.hasSoundIcon, true, 'Fate audio button lost the speaker icon');
    assert.equal(fateAudio.before.soundIcon, 'block', 'Fate audio button hides the speaker icon');
    assert.equal(fateAudio.before.waveCount, 2, 'Fate audio button lost its sound waves');
    assert.deepEqual(fateAudio.before.waves, ['1', '1'], 'Fate audio button dims its sound waves');
    assert.deepEqual(fateAudio.calls, ['next'], 'Fate button muted/unmuted instead of switching tracks');
    assert.equal(fateAudio.after.next, true, 'Fate button lost the next-track state');
    assert.equal(fateAudio.after.muted, false, 'Fate button turned mute on after the tap');
    assert.equal(fateAudio.after.stored, '0', 'Fate button changed the saved mute');
    console.log('FATE_AUDIO_PASS', width, JSON.stringify(fateAudio));

    /* v213 — real vertical swipes, including drags that start on a HUD control. */
    await evaluate('localStorage.setItem("sanctuary.muted", "0")');
    await openApp(origin + '/?route=journey');
    await evaluate(`(() => {
      window.__ysSwipeShare = 0;
      window.__ysSwipeMute = [];
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: () => { window.__ysSwipeShare += 1; return Promise.resolve(); }
      });
      const original = window.SanctuaryAudio.setMuted;
      window.SanctuaryAudio.setMuted = function (value) {
        window.__ysSwipeMute.push(value);
        return original.call(this, value);
      };
    })()`);
    const swipeStart = await evaluate(`(() => {
      const snapshot = window.SanctuaryPlayer.snapshot();
      return { clip: snapshot.clip, meta: document.getElementById('stageSceneMeta').textContent };
    })()`);
    const partialBase = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    const duringDrag = await partialDrag(width, Math.round(height * 0.62), Math.round(height * 0.50));
    assert.equal(duringDrag.clip, partialBase, width + ': a cancelled drag changed the frame');
    for (const layer of duringDrag.videos) {
      assert(layer.position === 'absolute' && layer.objectFit === 'cover' &&
        Math.abs(layer.top) <= 0.5 && Math.abs(layer.left) <= 0.5 &&
        Math.abs(layer.width - width) <= 0.5 && Math.abs(layer.height - height) <= 0.5 &&
        layer.transform === 'none',
        width + ': a partial drag split or offset video ' + layer.id + ': ' + JSON.stringify(layer));
    }
    assert(!/is-dragging|is-swipe-preview/.test(duringDrag.stageClass + ' ' + duringDrag.videos.map((layer) => layer.className).join(' ')),
      width + ': a partial drag applied a split-preview state');
    const afterPartial = await evaluate(appSnapshot());
    assert.equal(afterPartial.clip, partialBase, width + ': cancelling a partial drag changed the frame');
    console.log('NO_SPLIT_DRAG_PASS', width, partialBase);
    await swipe(width, Math.round(height * 0.62), Math.round(height * 0.36));
    const swipeUp = await evaluate(`(() => {
      const snapshot = window.SanctuaryPlayer.snapshot();
      return { clip: snapshot.clip, meta: document.getElementById('stageSceneMeta').textContent };
    })()`);
    assert.notEqual(swipeUp.clip, swipeStart.clip, width + ': vertical swipe did not change the frame');
    assert.match(swipeUp.meta, /02/, width + ': the second scene is not shown after the upward swipe');
    await swipe(width, Math.round(height * 0.36), Math.round(height * 0.62));
    const swipeDown = await evaluate(`(() => {
      const snapshot = window.SanctuaryPlayer.snapshot();
      return { clip: snapshot.clip, meta: document.getElementById('stageSceneMeta').textContent };
    })()`);
    assert.equal(swipeDown.clip, swipeStart.clip, width + ': reverse swipe did not return to the first scene');
    assert.match(swipeDown.meta, /01/, width + ': the first scene is not shown after the downward swipe');
    console.log('SWIPE_UP_DOWN_PASS', width, JSON.stringify({ start: swipeStart, up: swipeUp, down: swipeDown }));

    for (const [name, selector] of [['audio', '#stageAudioBtn'], ['hold', '#stageHoldHint'], ['share', '#stageShareBtn']]) {
      const before = await evaluate('window.SanctuaryPlayer.snapshot().clip');
      const box = await evaluate(`(() => {
        const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      })()`);
      await drag(box.x, Math.round(box.y), Math.round(box.y) - 150);
      const after = await evaluate('window.SanctuaryPlayer.snapshot().clip');
      assert.notEqual(after, before, width + ': a drag starting on the ' + name + ' control did not change the frame');
      await swipe(width, Math.round(height * 0.36), Math.round(height * 0.62));
      const restored = await evaluate('window.SanctuaryPlayer.snapshot().clip');
      assert.equal(restored, before, width + ': the reverse swipe did not restore the scene after dragging from the ' + name + ' control');
      console.log('CONTROL_SWIPE_PASS', width, name, before, '->', after, '->', restored);
    }
    const controlSwipeState = await evaluate(`({
      share: window.__ysSwipeShare || 0,
      mute: (window.__ysSwipeMute || []).slice(),
      paused: document.getElementById('stage').classList.contains('is-paused'),
      clip: window.SanctuaryPlayer.snapshot().clip
    })`);
    assert.equal(controlSwipeState.share, 0, width + ': dragging from the share control opened the share sheet');
    assert.deepEqual(controlSwipeState.mute, [], width + ': dragging from the audio control changed mute');
    assert.equal(controlSwipeState.paused, false, width + ': dragging from the pause control paused playback');
    assert.equal(controlSwipeState.clip, swipeStart.clip, width + ': control drags left the feed on the wrong scene');

    const panelPoint = await evaluate(`(() => {
      const bar = document.querySelector('.stage-controls');
      const rect = bar.getBoundingClientRect();
      const buttons = Array.from(bar.querySelectorAll('button')).map((button) => button.getBoundingClientRect());
      const y = rect.top + rect.height / 2;
      for (let x = rect.left + 6; x < rect.right - 6; x += 4) {
        const covered = buttons.some((box) => x >= box.left - 2 && x <= box.right + 2 && y >= box.top && y <= box.bottom);
        if (!covered) return { x: Math.round(x), y: Math.round(y) };
      }
      return null;
    })()`);
    assert(panelPoint, width + ': no empty point on the bottom panel');
    const panelHit = await evaluate(`(() => {
      const bar = document.querySelector('.stage-controls');
      const rect = bar.getBoundingClientRect();
      const buttons = Array.from(bar.querySelectorAll('button')).map((button) => button.getBoundingClientRect());
      const y = rect.top + rect.height / 2;
      for (let x = rect.left + 6; x < rect.right - 6; x += 4) {
        const covered = buttons.some((box) => x >= box.left - 2 && x <= box.right + 2 && y >= box.top && y <= box.bottom);
        if (covered) continue;
        const hit = document.elementFromPoint(x, y);
        return {
          x, y, hitId: hit && hit.id, hitClass: hit && String(hit.className || ''),
          inBar: Boolean(hit && hit.closest && hit.closest('.stage-controls')),
          barPointerEvents: getComputedStyle(bar).pointerEvents,
          sharePointerEvents: getComputedStyle(document.getElementById('stageShareBtn')).pointerEvents
        };
      }
      return null;
    })()`);
    assert(panelHit && !panelHit.inBar && panelHit.barPointerEvents === 'none' && panelHit.sharePointerEvents === 'auto',
      width + ': a point on the empty bottom bar is intercepted by the bar: ' + JSON.stringify(panelHit));
    console.log('PANEL_HIT_PASS', width, JSON.stringify(panelHit));
    const panelBefore = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    await drag(panelPoint.x, panelPoint.y, panelPoint.y - 150);
    const panelAfter = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    assert.notEqual(panelAfter, panelBefore, width + ': a drag starting on the empty bottom panel did not change the frame');
    await swipe(width, Math.round(height * 0.36), Math.round(height * 0.62));
    const panelRestored = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    assert.equal(panelRestored, panelBefore, width + ': the reverse swipe did not restore the scene after the bottom-panel drag');
    console.log('PANEL_SWIPE_PASS', width, panelPoint, panelBefore, '->', panelAfter, '->', panelRestored);

    const gapPoint = await evaluate(`(() => {
      const row = document.querySelector('.stage-controls');
      const rowRect = row.getBoundingClientRect();
      const buttons = Array.from(row.querySelectorAll('button')).map((button) => button.getBoundingClientRect());
      const y = rowRect.top + rowRect.height / 2;
      for (let i = 0; i < buttons.length - 1; i += 1) {
        const left = buttons[i];
        const right = buttons[i + 1];
        const gap = right.left - left.right;
        if (gap < 4) continue;
        const x = (left.right + right.left) / 2;
        const hit = document.elementFromPoint(x, y);
        return {
          x: Math.round(x), y: Math.round(y), hitId: hit && hit.id,
          hitClass: hit && String(hit.className || ''),
          inRow: Boolean(hit && hit.closest && hit.closest('.stage-controls')),
          pointerEvents: getComputedStyle(row).pointerEvents
        };
      }
      return null;
    })()`);
    assert(gapPoint && !gapPoint.inRow && gapPoint.pointerEvents === 'none',
      width + ': the gap between the three controls is intercepted: ' + JSON.stringify(gapPoint));
    console.log('CONTROL_GAP_HIT_PASS', width, JSON.stringify(gapPoint));
    const gapBefore = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    await drag(gapPoint.x, gapPoint.y, gapPoint.y - 150);
    const gapAfter = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    assert.notEqual(gapAfter, gapBefore,
      width + ': a drag starting between the controls did not change the frame');
    await swipe(width, Math.round(height * 0.36), Math.round(height * 0.62));
    const gapRestored = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    assert.equal(gapRestored, gapBefore,
      width + ': the reverse swipe did not restore the scene after the gap drag');
    console.log('CONTROL_GAP_SWIPE_PASS', width, gapPoint, gapBefore, '->', gapAfter, '->', gapRestored);

    const flickBefore = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    await flick(width / 2, Math.round(height * 0.6), Math.round(height * 0.6) - 38);
    const flickAfter = await evaluate('window.SanctuaryPlayer.snapshot().clip');
    assert.equal(flickAfter, flickBefore, width + ': a sub-42 px flick changed the frame, v211 threshold was lost');
    console.log('FLICK_IGNORED_PASS', width, flickBefore, '->', flickAfter);
    await delay(380);

    for (const [name, selector, action] of [
      ['audio', '#stageAudioBtn', 'audio'],
      ['hold', '#stageHoldHint', 'hold'],
      ['share', '#stageShareBtn', 'share']
    ]) {
      const box = await evaluate(`(() => {
        const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      })()`);
      await tap(Math.round(box.x), Math.round(box.y));
      const tapped = await evaluate(`({
        clip: window.SanctuaryPlayer.snapshot().clip,
        muted: document.getElementById('stageAudioBtn').classList.contains('is-muted'),
        paused: document.getElementById('stage').classList.contains('is-paused'),
        share: window.__ysSwipeShare || 0
      })`);
      assert.equal(tapped.clip, swipeStart.clip, width + ': tapping the ' + name + ' control changed the frame');
      if (action === 'audio') {
        assert.equal(tapped.muted, true, width + ': tapping the audio control did not mute');
        await tap(Math.round(box.x), Math.round(box.y));
        const restored = await evaluate(`({
          clip: window.SanctuaryPlayer.snapshot().clip,
          muted: document.getElementById('stageAudioBtn').classList.contains('is-muted')
        })`);
        assert.equal(restored.muted, false, width + ': tapping the audio control did not unmute');
        assert.equal(restored.clip, swipeStart.clip, width + ': unmuting changed the frame');
      } else if (action === 'hold') {
        assert.equal(tapped.paused, true, width + ': tapping the pause control did not pause');
        await tap(Math.round(box.x), Math.round(box.y));
        const restored = await evaluate(`({
          clip: window.SanctuaryPlayer.snapshot().clip,
          paused: document.getElementById('stage').classList.contains('is-paused')
        })`);
        assert.equal(restored.paused, false, width + ': tapping the pause control did not resume');
        assert.equal(restored.clip, swipeStart.clip, width + ': resuming changed the frame');
      } else {
        assert.ok(tapped.share > 0, width + ': tapping the share control did not open the share sheet');
      }
      console.log('CONTROL_TAP_PASS', width, name, JSON.stringify(tapped));
    }

    const readScene = () => evaluate(`(() => {
      const snapshot = window.SanctuaryPlayer.snapshot();
      const match = document.getElementById('stageSceneMeta').textContent.match(/(\\d+)/);
      return { clip: snapshot.clip, scene: match ? Number(match[1]) : null };
    })()`);
    const burstBefore = await readScene();
    // quickSwipe waits 90 ms, so every release is outside the 80 ms guard.
    for (let step = 0; step < 3; step += 1) {
      await quickSwipe(width, Math.round(height * 0.62), Math.round(height * 0.36));
      assert.equal((await readScene()).scene, burstBefore.scene + step + 1,
        width + ': each completed swipe must advance exactly one scene');
    }
    const burstAfter = await readScene();
    assert.notEqual(burstAfter.clip, burstBefore.clip, width + ': the first rapid swipe did not advance');
    const burstFrame = await evaluate(appSnapshot());
    for (const layer of burstFrame.videos) {
      assert(layer.position === 'absolute' && Math.abs(layer.width - width) <= 0.5 &&
        Math.abs(layer.height - height) <= 0.5 && layer.transform === 'none',
        width + ': the rapid swipe burst left a split or offset video ' + layer.id + ': ' + JSON.stringify(layer));
    }
    assert(!/is-dragging|is-swipe-preview/.test(burstFrame.stageClass + ' ' + burstFrame.videos.map((layer) => layer.className).join(' ')),
      width + ': the rapid swipe burst left a split-preview state');
    await delay(380);
    await quickSwipe(width, Math.round(height * 0.62), Math.round(height * 0.36));
    const burstNext = await readScene();
    assert.equal(burstNext.scene, burstAfter.scene + 1,
      width + ': a deliberate swipe after the lock did not advance exactly one scene');
    console.log('RAPID_SWIPE_PASS', width, JSON.stringify({ before: burstBefore, after: burstAfter, next: burstNext }));

    await evaluate('localStorage.setItem("sanctuary.muted", "0")');
    await openApp(origin + '/?route=journey');
    await evaluate(`(() => {
      window.__ysSharePayload = null;
      window.__ysCopied = [];
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: (payload) => {
          window.__ysSharePayload = payload;
          return Promise.reject(new Error('cancelled'));
        }
      });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (text) => {
            window.__ysCopied.push(text);
            return Promise.resolve();
          }
        }
      });
    })()`);
    const shareBox = await evaluate(`(() => {
      const button = document.getElementById('stageShareBtn');
      const rect = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      return {
        x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
        width: rect.width, height: rect.height, left: rect.left, right: rect.right, top: rect.top,
        display: style.display, visibility: style.visibility,
        opacity: style.opacity, pointerEvents: style.pointerEvents,
        label: button.textContent.replace(/\\s+/g, ' ').trim()
      };
    })()`);
    assert.ok(shareBox.width > 0 && shareBox.height > 0, 'The share button has no box: ' + JSON.stringify(shareBox));
    assert.notEqual(shareBox.display, 'none', 'The share button is not displayed: ' + JSON.stringify(shareBox));
    assert.equal(shareBox.visibility, 'visible', 'The share button is not visible: ' + JSON.stringify(shareBox));
    assert.ok(Number(shareBox.opacity) > 0.5, 'The share button is transparent: ' + JSON.stringify(shareBox));
    assert.equal(shareBox.pointerEvents, 'auto', 'The share button does not receive taps: ' + JSON.stringify(shareBox));
    assert.ok(shareBox.top > height / 2, 'The share button is not in the lower panel: ' + JSON.stringify(shareBox));
    assert.equal(shareBox.label, '', 'The share button still has a visible text label');
    const shareRouteBefore = await evaluate(`({ route: window.SanctuaryAudio.route(),
      clip: window.SanctuaryPlayer.snapshot().clip })`);
    await tap(Math.round(shareBox.x), Math.round(shareBox.y));
    await delay(250);
    const shareFallback = await evaluate(`(() => {
      const note = document.getElementById('stageShareNote');
      return {
        payload: window.__ysSharePayload,
        copied: window.__ysCopied,
        noteHidden: note.hidden,
        noteText: note.textContent,
        route: window.SanctuaryAudio.route(),
        clip: window.SanctuaryPlayer.snapshot().clip
      };
    })()`);
    assert(shareFallback.payload, 'The share tap did not open the system share sheet');
    assert.equal(shareFallback.payload.title, 'Твое пространство', 'Share title changed');
    assert.equal(shareFallback.payload.url, 'https://yoursanctuary.ru/?app=1', 'Share URL changed');
    assert.ok(typeof shareFallback.payload.text === 'string' && shareFallback.payload.text.length > 0,
      'Share text is empty');
    assert.deepEqual(shareFallback.copied, ['https://yoursanctuary.ru/?app=1'],
      'A cancelled share did not copy the canonical link');
    assert.equal(shareFallback.noteHidden, false, 'The copied-link notice is hidden');
    assert.equal(shareFallback.noteText, 'Ссылка скопирована', 'The copied-link notice has the wrong text');
    assert.equal(shareFallback.route, shareRouteBefore.route, 'Sharing changed the route');
    assert.equal(shareFallback.clip, shareRouteBefore.clip, 'Sharing changed the scene');
    console.log('SHARE_FALLBACK_PASS', width, JSON.stringify(shareFallback));

    await delay(2400);
    const shareSuccess = await evaluate(`(async () => {
      window.__ysSharePayload = null;
      window.__ysCopied = [];
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: (payload) => {
          window.__ysSharePayload = payload;
          return Promise.resolve();
        }
      });
      document.getElementById('stageShareBtn').click();
      await new Promise((resolve) => setTimeout(resolve, 80));
      return { payload: window.__ysSharePayload, copied: window.__ysCopied.slice(),
        noteHidden: document.getElementById('stageShareNote').hidden };
    })()`);
    assert(shareSuccess.payload && shareSuccess.payload.url === 'https://yoursanctuary.ru/?app=1',
      'A successful share did not receive the canonical URL');
    assert.deepEqual(shareSuccess.copied, [], 'A successful share also copied the link');
    assert.equal(shareSuccess.noteHidden, true, 'A successful share showed the copied-link notice');
    console.log('SHARE_SUCCESS_PASS', width, JSON.stringify(shareSuccess));

    const shareAbsent = await evaluate(`(async () => {
      window.__ysCopied = [];
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      document.getElementById('stageShareBtn').click();
      await new Promise((resolve) => setTimeout(resolve, 80));
      const note = document.getElementById('stageShareNote');
      return { copied: window.__ysCopied.slice(), noteHidden: note.hidden, noteText: note.textContent };
    })()`);
    assert.deepEqual(shareAbsent.copied, ['https://yoursanctuary.ru/?app=1'],
      'Without navigator.share the canonical link was not copied');
    assert.equal(shareAbsent.noteHidden, false, 'The absent-share fallback hid the notice');
    assert.equal(shareAbsent.noteText, 'Ссылка скопирована', 'The absent-share notice text changed');
    console.log('SHARE_ABSENT_PASS', width, JSON.stringify(shareAbsent));

    // Exercise the real story font and fit handler on the longest current caption.
    const storyCaptionFit = await evaluate(`(async () => {
      const caption = document.getElementById('caption'), span = document.getElementById('captionText');
      const text = span.textContent, size = span.style.fontSize, visible = caption.classList.contains('is-visible');
      const sample = 'Последнее тепло растворялось в сумерках';
      if (document.fonts) await document.fonts.load('300 20px "YS Story Helvetica"', sample);
      span.textContent = sample; caption.classList.add('is-visible');
      window.dispatchEvent(new Event('resize'));
      const result = { width: caption.clientWidth, textWidth: span.getBoundingClientRect().width,
        font: getComputedStyle(span).fontFamily, fontSize: getComputedStyle(span).fontSize,
        weight: getComputedStyle(span).fontWeight, wrap: getComputedStyle(span).whiteSpace,
        loaded: document.fonts && [...document.fonts].some(f => f.family.includes('YS Story Helvetica') && f.weight === '300' && f.status === 'loaded') };
      span.textContent = text; span.style.fontSize = size; caption.classList.toggle('is-visible', visible);
      return result;
    })()`);
    assert(storyCaptionFit.loaded && storyCaptionFit.font.includes('YS Story Helvetica') &&
      storyCaptionFit.wrap === 'nowrap' && storyCaptionFit.weight === '300' &&
      storyCaptionFit.textWidth <= storyCaptionFit.width + 0.5,
      'Story caption failed actual one-line fit: ' + JSON.stringify(storyCaptionFit));
    console.log('STORY_CAPTION_FIT_PASS', width, JSON.stringify(storyCaptionFit));

    if (width !== 844) await checkLoopCrossfade(origin, width, height);
  }

  const lang = await evaluate(`(() => {
    document.querySelector('[data-lang="ru"]').click();
    return document.querySelector('[data-lang="ru"]').getAttribute('aria-pressed');
  })()`);
  assert.equal(lang, 'true', 'Russian language switch failed');
  }

  // The landing can also be checked independently; the default still runs all app regressions.
  // Reset to the portrait entry viewport before checking landing layouts.
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.__frameFsRequests = [];
    Element.prototype.requestFullscreen = function () {
      window.__frameFsRequests.push(this.tagName + '#' + (this.id || ''));
      return Promise.resolve();
    };
    var originalFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.indexOf('/api/moments/upload') !== -1) {
        var fields = {};
        var body = init && init.body;
        if (body && typeof body.forEach === 'function') {
          body.forEach(function (value, key) {
            if (key === 'file') fields.file = { name: value.name, type: value.type, size: value.size };
            else fields[key] = String(value);
          });
        }
        window.__landingUpload = fields;
        return Promise.resolve(new Response(JSON.stringify({ ok: true }), {
          status: 200, headers: { 'Content-Type': 'application/json' }
        }));
      }
      if (url.slice(-12) === '/api/moments') {
        return Promise.resolve(new Response(JSON.stringify({
          ok: true,
          moments: [{
            id: 'testmoment01',
            caption: 'Тихий момент у воды',
            video_url: 'https://digital-sanctuary.website.twcstorage.ru/landing-test.mp4',
            share_url: 'https://yoursanctuary.ru/#moment=testmoment01'
          }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return originalFetch.call(window, input, init);
    };
  })();` });
  await send('Page.navigate', { url: landingOrigin + '/' });
  let landingReady = false;
  for (let i = 0; i < 80; i++) {
    try {
      landingReady = await evaluate('document.readyState === "complete" && !!document.querySelector(".actions")');
    } catch (_) {}
    if (landingReady) break;
    await delay(150);
  }
  assert(landingReady, 'Landing did not initialize');
  await evaluate(`(async () => {
    const img = document.querySelector('.scene-image');
    if (!img || img.complete) return;
    await new Promise((resolve) => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
      setTimeout(resolve, 4000);
    });
  })()`);
  const landing = await evaluate(`(() => {
    const actions = document.querySelector('.actions');
    const sceneImg = document.querySelector('.scene-image');
    const sceneStyle = sceneImg ? getComputedStyle(sceneImg) : null;
    const ctas = Array.from(actions.querySelectorAll('a,button')).map(element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { tag: element.tagName, id: element.id, text: element.textContent.replace(/\\s+/g, ' ').trim(),
        href: element.getAttribute('href'), appHref: element.getAttribute('data-app-href'), target: element.getAttribute('target'), rel: element.getAttribute('rel'),
        visible: style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.99 &&
          rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight + 1 &&
          rect.left >= -1 && rect.right <= innerWidth + 1 };
    });
    const menu = document.getElementById('site-menu');
    const menuItems = Array.from(document.querySelectorAll('#site-menu .menu-item')).map(element => ({
      tag: element.tagName, id: element.id, text: element.textContent.replace(/\\s+/g, ' ').trim(),
      href: element.getAttribute('href'), target: element.getAttribute('target'), rel: element.getAttribute('rel')
    }));
    const privacy = menuItems.find(link => /Политика/.test(link.text));
    const resources = performance.getEntriesByType('resource').map(entry => entry.name);
    return {
      ctas, entryMode: document.documentElement.getAttribute('data-entry-mode'), width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      heroVideoCount: document.querySelectorAll('#hero video').length,
      hasFeed: !!document.querySelector('#moments-feed'),
      hasMomentsSection: !!document.querySelector('#moments'),
      footerCount: document.querySelectorAll('footer').length,
      footerLinkCount: document.querySelectorAll('footer a').length,
      footerText: ((document.querySelector('.footer-meta') || {}).textContent || '').trim(),
      title: document.title, brand: (document.querySelector('.brand span') || {}).textContent || '',
      externalAssets: resources.filter(url => /^https?:/.test(url) &&
        url.indexOf(location.origin) !== 0 &&
        (url.indexOf('images.unsplash.com') !== -1 || url.indexOf('fonts.googleapis.com') !== -1 ||
          url.indexOf('fonts.gstatic.com') !== -1 || url.indexOf('.webp') !== -1 ||
          url.indexOf('.woff2') !== -1 || url.indexOf('.svg') !== -1)),
      sceneImage: sceneImg ? {
        src: sceneImg.currentSrc || sceneImg.src, naturalWidth: sceneImg.naturalWidth, naturalHeight: sceneImg.naturalHeight,
        objectFit: sceneStyle.objectFit, objectPosition: sceneStyle.objectPosition,
        width: sceneImg.getBoundingClientRect().width, height: sceneImg.getBoundingClientRect().height
      } : null,
      privacy: privacy ? { href: privacy.href, tag: privacy.tag, target: privacy.target } : null,
      canonical: (document.querySelector('link[rel="canonical"]') || {}).href || '',
      menuCount: menuItems.length,
      menuItems,
      menu: menu ? {
        hidden: menu.getAttribute('aria-hidden'),
        inert: menu.hasAttribute('inert'),
        expanded: (document.getElementById('menu-toggle') || {}).getAttribute
          ? document.getElementById('menu-toggle').getAttribute('aria-expanded') : null,
        closeLabel: document.getElementById('menu-close')
          ? document.getElementById('menu-close').getAttribute('aria-label') : null
      } : null
    };
  })()`);
  assert(landing.scrollWidth <= landing.width + 1, 'Landing horizontal overflow: ' + JSON.stringify(landing));
  assert.equal(landing.heroVideoCount, 0, 'Landing still loads a background video');
  assert.equal(landing.hasFeed, false, 'Landing still exposes the removed moments feed');
  assert.equal(landing.hasMomentsSection, false, 'Landing still exposes the removed moments section');
  assert.equal(landing.title.indexOf('Твое пространство'), 0, 'Landing title changed: ' + landing.title);
  assert.equal(landing.brand, 'Твое пространство', 'Landing brand changed: ' + landing.brand);
  assert.equal(landing.externalAssets.length, 0, 'Landing fetched external images or fonts: ' + JSON.stringify(landing.externalAssets));
  assert(landing.sceneImage && landing.sceneImage.naturalWidth > 0,
    'Landing background photograph did not load: ' + JSON.stringify(landing.sceneImage));
  assert.equal(landing.sceneImage.objectFit, 'cover',
    'Landing background photograph is not cover: ' + JSON.stringify(landing.sceneImage));
  assert.equal(landing.ctas.length, 1, 'Landing hero must expose exactly one CTA: ' + JSON.stringify(landing.ctas));
  const watch = landing.ctas[0];
  assert(watch && watch.tag === 'A' && watch.visible, 'Landing watch CTA is not a visible link');
  assert.equal(watch.text, 'Войти в пространство', 'Watch CTA label changed');
  assert(['preview','live'].includes(landing.entryMode), 'Unknown landing entry mode');
  assert.equal(watch.appHref, LIVE_APP_URL + '?app=1&route=journey', 'Stored app CTA target changed');
  assert.equal(watch.href, landing.entryMode === 'preview' ? '#entry-preview' : watch.appHref, 'Watch CTA uses wrong entry mode');
  assert.equal(landing.footerCount, 1, 'Landing must expose exactly one shared footer');
  assert.equal(landing.footerLinkCount, 0, 'Landing footer must stay minimal and link-free');
  assert(landing.footerText.indexOf('© Твое пространство') === 0, 'Landing footer copy changed: ' + landing.footerText);
  assert(landing.privacy && landing.privacy.tag === 'A' &&
    landing.privacy.href === 'https://yoursanctuary.ru/privacy.html',
    'Privacy is not linked from the menu: ' + JSON.stringify(landing.privacy));
  assert.equal(landing.canonical, 'https://yoursanctuary.ru/', 'Landing canonical changed');
  assert.equal(landing.menuCount, 5, 'Menu must have exactly five items: ' + JSON.stringify(landing.menuItems));
  const install = landing.menuItems.find(item => /Установить приложение/.test(item.text));
  const feedback = landing.menuItems.find(item => /Обратная связь/.test(item.text));
  assert(install && install.href === RUSTORE_URL && install.target === '_blank' && install.rel === 'noopener',
    'RuStore menu item is wrong: ' + JSON.stringify(install));
  assert(feedback && feedback.href === 'https://paslinkin-glitch.github.io/yoursanctuary-feedback/' &&
    feedback.target === '_blank', 'Feedback menu item is wrong: ' + JSON.stringify(feedback));
  assert(landing.menu && landing.menu.hidden === 'true' && landing.menu.inert === true &&
    landing.menu.expanded === 'false', 'Menu is not initially closed: ' + JSON.stringify(landing.menu));

  const landingSizes = [[320, 640], [360, 800], [390, 844], [430, 932], [768, 1024], [1440, 900]];
  for (const [width, height] of landingSizes) {
    await send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: width < 760 ? 2 : 1, mobile: width < 760
    });
    await evaluate('window.scrollTo(0, 0)');
    await delay(160);
    const layout = await evaluate(`(() => {
      const rectOf = (selector) => {
        const node = document.querySelector(selector);
        if (!node) return null;
        const box = node.getBoundingClientRect();
        return { top: box.top, left: box.left, right: box.right, bottom: box.bottom,
          width: box.width, height: box.height };
      };
      const rects = (selector) => Array.from(document.querySelectorAll(selector)).map((node) => {
        const box = node.getBoundingClientRect();
        return { top: box.top, left: box.left, right: box.right, bottom: box.bottom,
          width: box.width, height: box.height };
      });
      const menu = document.getElementById('site-menu');
      return {
        width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
        hero: rectOf('#hero'), header: rectOf('.site-header'), headerActions: rectOf('.header-actions'),
        brand: rectOf('.brand'), counter: rectOf('#counter'), headline: rectOf('#headline'),
        description: rectOf('#desc'), plotHeading: rectOf('.plot-heading'), actionNote: rectOf('.action-note'),
        actions: rectOf('.actions'), tabs: rects('.slide-tab'),
        buttons: rects('.brand, #moment-open, #menu-toggle, .slide-tab, #watch-now'),
        ctas: rects('.actions > a'),
        footerCount: document.querySelectorAll('footer').length,
        footerLinkCount: document.querySelectorAll('footer a').length,
        menuClosed: !!menu && menu.getAttribute('aria-hidden') === 'true' &&
          !menu.classList.contains('is-open') && !document.documentElement.classList.contains('menu-open'),
        imageLoaded: (() => {
          const image = document.querySelector('.scene-image');
          return !!image && image.complete && image.naturalWidth > 0;
        })()
      };
    })()`);
    assert(layout.width === width && layout.height === height,
      width + 'x' + height + ': viewport emulation failed: ' + JSON.stringify(layout));
    assert(layout.scrollWidth <= width + 1,
      width + 'x' + height + ': landing horizontal overflow: ' + JSON.stringify(layout));
    assert(layout.hero && Math.abs(layout.hero.height - height) <= 1,
      width + 'x' + height + ': hero is not full-screen: ' + JSON.stringify(layout.hero));
    assert(layout.header && layout.header.left >= -1 && layout.header.right <= width + 1,
      width + 'x' + height + ': landing header overflows: ' + JSON.stringify(layout.header));
    assert(layout.headerActions && layout.headerActions.left >= -1 && layout.headerActions.right <= width + 1,
      width + 'x' + height + ': header actions overflow: ' + JSON.stringify(layout.headerActions));
    assert(layout.brand && layout.brand.right <= layout.headerActions.left + 0.5,
      width + 'x' + height + ': brand overlaps the header actions: ' + JSON.stringify({ brand: layout.brand,
        actions: layout.headerActions }));
    assert(layout.buttons.length >= 7,
      width + 'x' + height + ': landing controls are missing: ' + JSON.stringify(layout.buttons));
    assert(layout.buttons.every(item => item.height >= 44 && item.width >= 44 &&
      item.left >= -1 && item.right <= width + 1),
      width + 'x' + height + ': a landing touch target is smaller than 44px: ' + JSON.stringify(layout.buttons));
    // Editorial layout intentionally gives the photo the upper part of the screen.
    // Test the actual reading order and safe area, not the old top-aligned counter position.
    assert(layout.headline && layout.headline.width > 0 && layout.headline.height > 0 &&
      layout.headline.top >= layout.header.bottom - 0.5 &&
      layout.headline.bottom <= layout.tabs[0].top + 0.5,
      width + 'x' + height + ': headline is obscured or overlaps the tabs: ' + JSON.stringify(layout.headline));
    for (const [name, rect] of Object.entries({ description: layout.description,
      plotHeading: layout.plotHeading, counter: layout.counter, actionNote: layout.actionNote })) {
      assert(rect && rect.width === 0 && rect.height === 0,
        width + 'x' + height + ': redundant hero copy remains visible: ' + name + ' ' + JSON.stringify(rect));
    }
    assert(layout.tabs.length === 3 && layout.tabs.every(item => item.top >= layout.hero.top &&
      item.bottom <= layout.hero.bottom + 0.5 && item.left >= -1 && item.right <= width + 1),
      width + 'x' + height + ': slide tabs are outside the hero: ' + JSON.stringify(layout.tabs));
    assert(layout.actions && layout.actions.top >= layout.tabs[0].top &&
      layout.actions.bottom <= layout.hero.bottom + 0.5,
      width + 'x' + height + ': hero CTA left the hero: ' + JSON.stringify(layout.actions));
    assert(layout.ctas.length === 1 && layout.ctas.every(item => item.top >= 0 &&
      item.bottom <= height + 1 && item.left >= -1 && item.right <= width + 1),
      width + 'x' + height + ': a hero CTA is outside the first screen');
    assert.equal(layout.footerCount, 1, width + 'x' + height + ': landing footer was duplicated');
    assert.equal(layout.footerLinkCount, 0, width + 'x' + height + ': landing footer gained links');
    assert(layout.menuClosed, width + 'x' + height + ': menu is not closed on load');
    assert(layout.imageLoaded, width + 'x' + height + ': hero photograph did not load');

    const expectedRoutes = ['&route=journey', '&route=stars', ''];
    for (let story = 0; story < 3; story += 1) {
      await evaluate('document.querySelectorAll(".slide-tab")[' + story + '].click()');
      await delay(160);
      const slideFit = await evaluate(`(() => {
        const cta = document.getElementById('watch-now'), rect = cta.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, href: cta.getAttribute('href'), appHref: cta.getAttribute('data-app-href'),
          selected: [...document.querySelectorAll('.slide-tab')].map(tab => tab.getAttribute('aria-pressed')),
          scrollWidth: document.documentElement.scrollWidth,
          headlineTop: document.getElementById('headline').getBoundingClientRect().top };
      })()`);
      assert.equal(slideFit.appHref, LIVE_APP_URL + '?app=1' + expectedRoutes[story]);
      assert.equal(slideFit.href, landing.entryMode === 'preview' ? '#entry-preview' : slideFit.appHref);
      assert.equal(slideFit.selected.filter(value => value === 'true').length, 1);
      assert.equal(slideFit.selected[story], 'true');
      assert(slideFit.scrollWidth <= width + 1 && slideFit.bottom <= height + 1 &&
        Math.abs(slideFit.top - layout.ctas[0].top) <= 1 &&
        slideFit.headlineTop >= layout.header.bottom - 0.5,
        width + 'x' + height + ': story switch moved CTA or clipped content: ' + JSON.stringify(slideFit));
      if (landing.entryMode === 'preview') {
        const placeholder = await evaluate(`(() => {
          document.getElementById('watch-now').click();
          return { opened: document.getElementById('entry-preview').open,
            title: document.getElementById('entry-preview-title').textContent,
            url: location.href, frame: !!document.getElementById('sanctuary-app'),
            seen: localStorage.getItem('sanctuary.launch.seen') };
        })()`);
        assert(placeholder.opened && placeholder.title.includes(['Путь','К звёздам','Свобода'][story]),
          'Wrong temporary plot dialog: ' + JSON.stringify(placeholder));
        assert.equal(placeholder.url, landingOrigin + '/', 'Placeholder navigated away');
        assert.equal(placeholder.frame, false, 'Placeholder created a player iframe');
        assert.equal(placeholder.seen, null, 'Placeholder falsely remembered an app launch');
        await evaluate('document.querySelector("#entry-preview [data-dialog-close]").click()');
        await delay(60);
        assert(await evaluate('!document.getElementById("entry-preview").open && document.activeElement.id === "watch-now"'),
          'Placeholder did not close or restore focus');
      }
    }
    await evaluate('document.querySelectorAll(".slide-tab")[0].click()');

    await evaluate('document.getElementById("menu-toggle").click()');
    await delay(420);
    const menuFit = await evaluate(`(() => {
      const layer = document.getElementById('site-menu');
      const panel = layer.querySelector('.menu-panel');
      const panelRect = panel.getBoundingClientRect();
      const items = Array.from(layer.querySelectorAll('.menu-item')).map((item) => {
        const rect = item.getBoundingClientRect();
        return { height: rect.height, width: rect.width, left: rect.left, right: rect.right };
      });
      return {
        open: layer.classList.contains('is-open'),
        expanded: document.getElementById('menu-toggle').getAttribute('aria-expanded'),
        scrollWidth: document.documentElement.scrollWidth,
        panel: { top: panelRect.top, left: panelRect.left, right: panelRect.right,
          bottom: panelRect.bottom, clientHeight: panel.clientHeight, scrollHeight: panel.scrollHeight },
        items
      };
    })()`);
    assert(menuFit.open && menuFit.expanded === 'true',
      width + 'x' + height + ': burger did not open the menu: ' + JSON.stringify(menuFit));
    assert(menuFit.scrollWidth <= width + 1,
      width + 'x' + height + ': open menu caused horizontal overflow: ' + JSON.stringify(menuFit));
    assert(menuFit.panel.left >= 0 && menuFit.panel.right <= width + 1 && menuFit.panel.top >= 0 &&
      menuFit.panel.bottom <= height + 1,
      width + 'x' + height + ': menu panel does not fit the viewport: ' + JSON.stringify(menuFit.panel));
    assert(menuFit.items.length === 5 && menuFit.items.every(item => item.height >= 44 && item.width >= 44 &&
      item.left >= menuFit.panel.left - 1 && item.right <= menuFit.panel.right + 1),
      width + 'x' + height + ': menu items do not fit or are smaller than 44px: ' + JSON.stringify(menuFit.items));
    await evaluate('document.getElementById("menu-close").click()');
    await delay(420);
    assert(await evaluate('document.getElementById("site-menu").getAttribute("aria-hidden") === "true"'),
      width + 'x' + height + ': menu did not close after the per-size pass');
    console.log('LANDING_LAYOUT_PASS', width + 'x' + height);
  }
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true
  });
  await evaluate('window.scrollTo(0, 0)');
  await delay(140);

  const landingTouchPoint = (x, y) => ({ x, y, id: 1, radiusX: 1, radiusY: 1, force: 1 });
  async function landingSwipe(fromX, toX) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [landingTouchPoint(fromX, 620)] });
    await delay(25);
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [landingTouchPoint((fromX + toX) / 2, 620)] });
    await delay(25);
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [landingTouchPoint(toX, 620)] });
    await delay(25);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await delay(260);
  }
  await landingSwipe(320, 110);
  const afterLandingSwipe = await evaluate(`(() => ({
    counter: document.getElementById('counter').textContent,
    headline: document.getElementById('headline').textContent,
    image: document.querySelector('.scene-image').getAttribute('src')
  }))()`);
  assert.equal(afterLandingSwipe.counter, '02 / 03', 'Landing swipe did not advance the slide');
  assert.equal(afterLandingSwipe.headline, 'Ближе к звёздам.', 'Landing swipe did not update the copy');
  assert(afterLandingSwipe.image.endsWith('slide-stars.webp'), 'Landing swipe did not update the photograph');
  const swipeBackStart = await evaluate(`(() => ({
    href: location.href,
    historyLength: history.length,
    atPoint: (() => {
      const node = document.elementFromPoint(70, 620);
      return node ? node.tagName + '.' + node.className : '';
    })()
  }))()`);
  await landingSwipe(70, 280);
  const afterLandingSwipeBack = await evaluate(`(() => ({
    href: location.href,
    counter: document.getElementById('counter')
      ? document.getElementById('counter').textContent : null
  }))()`);
  assert.equal(afterLandingSwipeBack.counter, '01 / 03',
    'Landing swipe back did not return to the first slide: ' + JSON.stringify({ after: afterLandingSwipeBack,
      before: swipeBackStart }));

  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, nativeVirtualKeyCode: 39
  });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, nativeVirtualKeyCode: 39
  });
  await delay(160);
  assert.equal(await evaluate('document.getElementById("counter").textContent'), '02 / 03',
    'Landing keyboard ArrowRight did not advance the slide');
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, nativeVirtualKeyCode: 37
  });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, nativeVirtualKeyCode: 37
  });
  await delay(160);
  assert.equal(await evaluate('document.getElementById("counter").textContent'), '01 / 03',
    'Landing keyboard ArrowLeft did not return to the first slide');

  await evaluate('document.getElementById("menu-toggle").click()');
  await delay(420);
  const menuState = await evaluate(`(() => {
    const layer = document.getElementById('site-menu');
    const panel = layer.querySelector('.menu-panel');
    const items = Array.from(layer.querySelectorAll('.menu-item')).map((item) => {
      const rect = item.getBoundingClientRect();
      return { text: item.textContent.replace(/\\s+/g, ' ').trim(), width: rect.width, height: rect.height };
    });
    const panelRect = panel.getBoundingClientRect();
    return {
      open: layer.classList.contains('is-open'),
      ariaHidden: layer.getAttribute('aria-hidden'),
      expanded: document.getElementById('menu-toggle').getAttribute('aria-expanded'),
      inert: layer.hasAttribute('inert'),
      locked: document.documentElement.classList.contains('menu-open'),
      documentOverflow: getComputedStyle(document.documentElement).overflow,
      bodyOverflow: getComputedStyle(document.body).overflow,
      active: document.activeElement ? document.activeElement.id : '',
      panel: { top: panelRect.top, left: panelRect.left, right: panelRect.right, bottom: panelRect.bottom },
      items
    };
  })()`);
  assert(menuState.open && menuState.ariaHidden === 'false' && menuState.expanded === 'true' &&
    menuState.inert === false && menuState.locked, 'Burger menu did not open accessibly: ' + JSON.stringify(menuState));
  assert(menuState.documentOverflow === 'hidden' && menuState.bodyOverflow === 'hidden',
    'Burger menu did not lock background scrolling: ' + JSON.stringify(menuState));
  assert.equal(menuState.active, 'menu-close', 'Focus did not move into the open menu');
  assert.equal(menuState.items.length, 5, 'Menu item count changed: ' + JSON.stringify(menuState.items));
  assert(menuState.items.every(item => item.height >= 44 && item.width >= 44),
    'A menu touch target is smaller than 44px: ' + JSON.stringify(menuState.items));
  assert(menuState.panel.left >= 0 && menuState.panel.right <= 391 && menuState.panel.top >= 0 &&
    menuState.panel.bottom <= 845, 'Menu panel is outside the viewport: ' + JSON.stringify(menuState.panel));

  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9, modifiers: 8
  });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9, modifiers: 8
  });
  await delay(60);
  const wrappedBack = await evaluate(`(() => ({
    id: document.activeElement ? document.activeElement.id : '',
    text: document.activeElement ? document.activeElement.textContent.replace(/\\s+/g, ' ').trim() : ''
  }))()`);
  assert(wrappedBack.text.indexOf('Политика конфиденциальности') !== -1,
    'Shift+Tab did not wrap to the last menu item: ' + JSON.stringify(wrappedBack));
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9
  });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9
  });
  await delay(60);
  assert.equal(await evaluate('document.activeElement.id'), 'menu-close',
    'Tab did not wrap to the first menu control');

  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27
  });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27
  });
  await delay(420);
  const closedByEscape = await evaluate(`(() => ({
    open: document.getElementById('site-menu').classList.contains('is-open'),
    hidden: document.getElementById('site-menu').getAttribute('aria-hidden'),
    expanded: document.getElementById('menu-toggle').getAttribute('aria-expanded'),
    locked: document.documentElement.classList.contains('menu-open'),
    active: document.activeElement ? document.activeElement.id : ''
  }))()`);
  assert(!closedByEscape.open && closedByEscape.hidden === 'true' && closedByEscape.expanded === 'false' &&
    !closedByEscape.locked, 'Escape did not close the menu: ' + JSON.stringify(closedByEscape));
  assert.equal(closedByEscape.active, 'menu-toggle', 'Focus did not return to the burger after Escape');

  await evaluate('document.getElementById("menu-toggle").click()');
  await delay(420);
  await tap(10, 420);
  await delay(460);
  const closedOutside = await evaluate(`(() => ({
    open: document.getElementById('site-menu').classList.contains('is-open'),
    hidden: document.getElementById('site-menu').getAttribute('aria-hidden'),
    active: document.activeElement ? document.activeElement.id : ''
  }))()`);
  assert(!closedOutside.open && closedOutside.hidden === 'true',
    'Outside click did not close the menu: ' + JSON.stringify(closedOutside));
  assert.equal(closedOutside.active, 'menu-toggle', 'Focus did not return after an outside close');

  await evaluate('document.getElementById("menu-toggle").click()');
  await delay(420);
  await evaluate('document.getElementById("menu-close").click()');
  await delay(420);
  assert(await evaluate('document.getElementById("site-menu").getAttribute("aria-hidden") === "true"'),
    'The close control did not close the menu');

  await evaluate('document.getElementById("menu-toggle").click()');
  await delay(420);
  await evaluate('document.getElementById("menu-about").click()');
  await delay(200);
  assert(await evaluate('document.getElementById("about").open'),
    'The About menu item did not open its dialog');
  await evaluate('document.querySelector("#about [data-dialog-close]").click()');
  await delay(160);

  await evaluate(`(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: function (text) { window.__landingCopied = text; return Promise.resolve(); } },
      configurable: true
    });
  })()`);
  await evaluate('document.getElementById("menu-toggle").click()');
  await delay(420);
  await evaluate('document.getElementById("menu-share").click()');
  await delay(260);
  const shareResult = await evaluate(`(() => ({
    menuOpen: document.getElementById('site-menu').classList.contains('is-open'),
    open: document.getElementById('info').open,
    copied: window.__landingCopied,
    text: document.getElementById('info-text').textContent
  }))()`);
  assert(!shareResult.menuOpen && shareResult.open && shareResult.copied === 'https://yoursanctuary.ru/' &&
    shareResult.text.indexOf('Ссылка скопирована') === 0,
    'Menu share did not fall back to the clipboard: ' + JSON.stringify(shareResult));
  await evaluate('document.getElementById("info").close()');
  await delay(160);

  await evaluate('document.getElementById("moment-open").click()');
  await delay(160);
  const momentForm = await evaluate(`(() => {
    const layer = document.getElementById('moment-upload-layer');
    const submit = document.getElementById('moment-submit');
    const file = document.getElementById('moment-file');
    const rights = document.getElementById('moment-rights');
    const caption = document.getElementById('moment-caption');
    return {
      open: !!layer && !layer.hidden,
      fileAccept: file ? file.getAttribute('accept') : '',
      captionMax: caption ? caption.getAttribute('maxlength') : '',
      hasRights: !!rights,
      submitHeight: submit ? submit.getBoundingClientRect().height : 0,
      bodyLocked: document.documentElement.classList.contains('moment-modal-open')
    };
  })()`);
  assert(momentForm.open && momentForm.bodyLocked,
    'Landing upload form did not open from the header action: ' + JSON.stringify(momentForm));
  assert.equal(momentForm.fileAccept, 'video/mp4,video/webm', 'Landing file input accepts the wrong formats');
  assert.equal(momentForm.captionMax, '120', 'Landing caption limit changed');
  assert(momentForm.hasRights && momentForm.submitHeight >= 44,
    'Landing rights control or submit button is missing: ' + JSON.stringify(momentForm));
  await evaluate('document.getElementById("moment-submit").click()');
  await delay(100);
  assert.equal(await evaluate('document.getElementById("moment-status").textContent'), 'Выберите видео.',
    'Landing upload form did not validate the missing file');
  await evaluate(`(() => {
    const caption = document.getElementById('moment-caption');
    caption.value = 'Тихий вечер';
    caption.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  assert.equal(await evaluate('document.getElementById("moment-counter").textContent'), '11 / 120',
    'Landing caption counter did not update');
  await evaluate(`(async () => {
    const response = await fetch('/background.webm');
    const blob = await response.blob();
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], 'landing-test.webm', { type: 'video/webm' }));
    const input = document.getElementById('moment-file');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await evaluate('document.getElementById("moment-submit").click()');
  await delay(100);
  assert.equal(await evaluate('document.getElementById("moment-status").textContent'),
    'Нужно подтвердить права на видео и музыку.',
    'Landing upload form did not require rights confirmation');
  await evaluate('document.getElementById("moment-rights").checked = true;');
  await evaluate('document.getElementById("moment-submit").click()');
  await waitFor("!document.getElementById('moment-result').hidden", 15000,
    'Landing upload form did not finish with the local test video');
  const uploadResult = await evaluate(`(() => ({
    formHidden: document.getElementById('moment-form').hidden,
    resultVisible: !document.getElementById('moment-result').hidden,
    success: (document.querySelector('.moment-success') || {}).textContent || '',
    fields: window.__landingUpload || null,
    manageAbsent: !document.getElementById('moment-manage-link') && !document.getElementById('moment-code')
  }))()`);
  assert(uploadResult.resultVisible && uploadResult.formHidden && uploadResult.manageAbsent,
    'Landing upload form did not show the public success state: ' + JSON.stringify(uploadResult));
  assert.equal(uploadResult.success,
    'Видео отправлено на проверку. Если пройдёт проверку — мы его опубликуем.',
    'Landing upload success copy changed: ' + JSON.stringify(uploadResult));
  assert(uploadResult.fields &&
    uploadResult.fields.caption === 'Тихий вечер' &&
    uploadResult.fields.rights_confirmed === 'true' &&
    uploadResult.fields.width === '720' && uploadResult.fields.height === '1280' &&
    Number(uploadResult.fields.duration) >= 5 && Number(uploadResult.fields.duration) <= 30 &&
    uploadResult.fields.device_id && uploadResult.fields.file &&
    uploadResult.fields.file.type === 'video/webm' && uploadResult.fields.file.size > 0,
    'Landing upload payload is incomplete: ' + JSON.stringify(uploadResult.fields));
  await evaluate('document.getElementById("moment-done").click()');
  await delay(160);
  assert(await evaluate('document.getElementById("moment-upload-layer").hidden'),
    'Landing upload form did not close after success');
  await evaluate('document.getElementById("moment-open").click()');
  await delay(160);
  assert(await evaluate('!document.getElementById("moment-upload-layer").hidden'),
    'The header upload button did not reopen the form');
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27
  });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27
  });
  await delay(160);
  assert(await evaluate('document.getElementById("moment-upload-layer").hidden'),
    'Landing upload form did not close with Escape');
  await evaluate('document.getElementById("moment-open").click()');
  await delay(160);
  assert(await evaluate('!document.getElementById("moment-upload-layer").hidden'),
    'The header upload button did not reopen the form');
  await evaluate('document.querySelector("#moment-upload-layer .moment-x").click()');
  await delay(160);
  assert(await evaluate('document.getElementById("moment-upload-layer").hidden'),
    'Landing upload form did not close from its close control');

  for (const [index, route, file] of [[0, 'journey', 'slide-journey.webp'], [1, 'stars', 'slide-stars.webp']]) {
    await evaluate('document.querySelectorAll(".slide-tab")[' + index + '].click()');
    await delay(150);
    const selected = await evaluate(`(() => ({
      watch: document.getElementById('watch-now').getAttribute('href'),
      appHref: document.getElementById('watch-now').getAttribute('data-app-href'),
      image: document.querySelector('.scene-image').getAttribute('src'),
      active: Array.from(document.querySelectorAll('.slide-tab'))
        .filter(item => item.getAttribute('aria-pressed') === 'true')
        .map(item => item.getAttribute('data-slide')),
      activeClass: Array.from(document.querySelectorAll('.slide-tab.active'))
        .map(item => item.getAttribute('data-slide'))
    }))()`);
    assert.equal(selected.appHref, LIVE_APP_URL + '?app=1&route=' + route,
      'Slide ' + route + ' did not preserve app address: ' + JSON.stringify(selected));
    assert.equal(selected.watch, landing.entryMode === 'preview' ? '#entry-preview' : selected.appHref);
    assert(selected.image.endsWith(file), 'Slide ' + route + ' did not switch to its local image: ' + selected.image);
    assert.deepEqual(selected.active, [String(index)], 'Slide ' + route + ' did not mark its tab');
    assert.deepEqual(selected.activeClass, [String(index)], 'Slide ' + route + ' did not highlight its tab');
  }
  await evaluate('document.querySelectorAll(".slide-tab")[0].click()');
  await delay(120);
  assert.equal(await evaluate('document.querySelectorAll(".slide-tab")[0].getAttribute("aria-pressed")'), 'true',
    'The first slide tab did not return to its active state');
  // Test the preserved real entry flow independently by restoring live mode only in this local test page.
  await evaluate('document.documentElement.setAttribute("data-entry-mode","live"); document.querySelectorAll(".slide-tab")[0].click()');
  assert.equal(await evaluate('document.getElementById("watch-now").getAttribute("href")'), LIVE_APP_URL + '?app=1&route=journey');
  assert.equal(await evaluate('document.getElementById("entry-note").textContent'), 'Без регистрации и установки');
  await evaluate('document.getElementById("watch-now").href = ' + JSON.stringify(origin + '/?app=1'));
  const watchBox = await evaluate(`(() => {
    const rect = document.getElementById('watch-now').getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await tap(Math.round(watchBox.x), Math.round(watchBox.y));
  await delay(800);
  const fullscreenFrame = await evaluate(`(() => {
    const frame = document.getElementById('sanctuary-app');
    return {
      href: location.href,
      frame: !!frame,
      src: frame ? frame.src : '',
      requests: window.__frameFsRequests || []
    };
  })()`);
  assert.equal(fullscreenFrame.href, landingOrigin + '/',
    'Watch CTA left the landing instead of entering its fullscreen frame: ' + fullscreenFrame.href);
  assert(fullscreenFrame.frame, 'Watch CTA did not create the app iframe');
  assert.equal(fullscreenFrame.src, origin + '/?app=1',
    'First visit iframe did not receive the app URL: ' + fullscreenFrame.src);
  assert(fullscreenFrame.requests.indexOf('IFRAME#sanctuary-app') !== -1,
    'Fullscreen was not requested for the app iframe: ' + JSON.stringify(fullscreenFrame.requests));
  assert.equal(await evaluate('window.localStorage.getItem("sanctuary.launch.seen")'), '1',
    'The landing did not remember the first launch');
  await evaluate('(() => { const frame = document.getElementById("sanctuary-app"); if (frame) frame.remove(); })()');
  console.log('LANDING_FULLSCREEN_PASS', JSON.stringify(fullscreenFrame));

  await delay(150);
  await evaluate('window.__frameFsRequests = []');
  const returningBox = await evaluate(`(() => {
    const rect = document.getElementById('watch-now').getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await tap(Math.round(returningBox.x), Math.round(returningBox.y));
  await delay(700);
  const returningFrame = await evaluate(`(() => {
    const frame = document.getElementById('sanctuary-app');
    return {
      href: location.href,
      frame: !!frame,
      src: frame ? frame.src : '',
      requests: window.__frameFsRequests || []
    };
  })()`);
  assert.equal(returningFrame.href, landingOrigin + '/',
    'Returning watch click left the landing: ' + returningFrame.href);
  assert(returningFrame.frame, 'Returning watch click did not create the app iframe');
  assert.equal(returningFrame.src, origin + '/?app=1&hint=0',
    'Returning visit did not suppress the first-frame hint: ' + returningFrame.src);
  assert(returningFrame.requests.indexOf('IFRAME#sanctuary-app') !== -1,
    'Returning click did not request fullscreen for the app iframe');
  await evaluate('(() => { const frame = document.getElementById("sanctuary-app"); if (frame) frame.remove(); })()');
  console.log('LANDING_RETURN_PASS', JSON.stringify(returningFrame));
  console.log('LANDING_SHELL_PASS', JSON.stringify(landing));

  assert.deepEqual(errors, [], 'Uncaught browser exceptions');
  console.log((landingOnly ? 'LANDING_ONLY_OK' : 'MOBILE_SHELL_OK') + ' (emulated viewport, 4x CPU throttle, external requests held)');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (socket) socket.close();
  if (chrome) chrome.kill();
  appServer.close();
  landingServer.close();
  await delay(300);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
});
