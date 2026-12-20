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
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon' };

function serve(root) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end(); return;
    }
    res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
}

const appServer = serve(appRoot);
const landingServer = serve(landingRoot);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const LIVE_APP_URL = 'https://digital-sanctuary.website.twcstorage.ru/';
const RUSTORE_URL = 'https://www.rustore.ru/catalog/app/ru.yoursanctuary.android';
let chrome, socket, seq = 0;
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
        opacity: computed.opacity, transform: computed.transform
      };
    });
    const bar = document.querySelector('.stage-bottom-bar');
    const top = document.querySelector('.stage-top');
    const snapshot = window.SanctuaryPlayer && typeof window.SanctuaryPlayer.snapshot === 'function'
      ? window.SanctuaryPlayer.snapshot() : null;
    const sceneMeta = document.getElementById('stageSceneMeta');
    const entryBg = document.getElementById('entryBgImage');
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
      entryBg: entryBg ? {
        src: entryBg.currentSrc || entryBg.src, naturalWidth: entryBg.naturalWidth, naturalHeight: entryBg.naturalHeight,
        objectFit: entryBgStyle.objectFit, objectPosition: entryBgStyle.objectPosition,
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
      topShare: Boolean(top && top.querySelector('#stageShareBtn')),
      bottomShare: Boolean(bar && bar.querySelector('#stageShareBtn')),
      counter: Boolean(document.getElementById('stageCounterCurrent') && document.getElementById('stageCounterTotal')),
      hud: style('#hud'),
      audio: style('#stageAudioBtn'),
      menu: {
        top: style('.stage-top'),
        progress: style('.stage-progress'),
        bottom: style('.stage-bottom-bar'),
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
  assert(result.videoCount === 2, label + ': an extra background video is still in the DOM');
  assert(result.entryBg && result.entryBg.naturalWidth > 0,
    label + ': the entrance photograph did not load: ' + JSON.stringify(result.entryBg));
  assert(result.entryBg.objectFit === 'cover',
    label + ': the entrance photograph is not cover: ' + JSON.stringify(result.entryBg));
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
  assert(Array.isArray(result.videos) && result.videos.length === 2,
    label + ': expected both video layers: ' + JSON.stringify(result.videos));
  for (const layer of result.videos) {
    assert(layer.position === 'absolute' && layer.objectFit === 'cover',
      label + ': video ' + layer.id + ' is not an absolute cover layer: ' + JSON.stringify(layer));
    assert(Math.abs(layer.top) <= 0.5 && Math.abs(layer.left) <= 0.5 &&
      Math.abs(layer.width - width) <= 0.5 && Math.abs(layer.height - result.height) <= 0.5,
      label + ': video ' + layer.id + ' does not fill the viewport: ' + JSON.stringify(layer));
    assert(layer.transform === 'none',
      label + ': video ' + layer.id + ' carries a swipe offset: ' + layer.transform);
  }
  assert(!/is-dragging|is-swipe-preview/.test(result.stageClass + ' ' + result.videos.map((layer) => layer.className).join(' ')),
    label + ': a swipe preview state is still applied at rest: ' + result.stageClass);
  assert(result.barPointerEvents === 'none',
    label + ': the bottom bar strip intercepts touches: ' + result.barPointerEvents);
  assert(result.topShare === true && result.bottomShare === false,
    label + ': share is not back in the top panel: ' + JSON.stringify({ top: result.topShare, bottom: result.bottomShare }));
  assert(result.counter === true, label + ': the v211 scene counter is missing');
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
    assert(item.width > 0 && item.height > 0, label + ': menu item has no box: ' + name + ' ' + JSON.stringify(item));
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

  for (const [width, height] of [[320, 640], [390, 844]]) {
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
      const equalizer = button.querySelector('.eq-bars');
      const nextIcon = button.querySelector('.stage-next-icon');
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
        hasEqualizer: Boolean(equalizer),
        equalizer: equalizer ? getComputedStyle(equalizer).display : 'missing',
        hasNextIcon: Boolean(nextIcon),
        nextIcon: nextIcon ? getComputedStyle(nextIcon).display : 'missing',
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
    assert.equal(fateAudio.before.hasEqualizer, true, 'Fate audio button lost the equalizer');
    assert.equal(fateAudio.before.equalizer, 'none', 'Fate audio button shows the equalizer');
    assert.equal(fateAudio.before.hasNextIcon, true, 'Fate audio button lost the next-track icon');
    assert.equal(fateAudio.before.nextIcon, 'block', 'Fate audio button hides its next-track icon');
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
      const bar = document.querySelector('.stage-bottom-bar');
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
      const bar = document.querySelector('.stage-bottom-bar');
      const rect = bar.getBoundingClientRect();
      const buttons = Array.from(bar.querySelectorAll('button')).map((button) => button.getBoundingClientRect());
      const y = rect.top + rect.height / 2;
      for (let x = rect.left + 6; x < rect.right - 6; x += 4) {
        const covered = buttons.some((box) => x >= box.left - 2 && x <= box.right + 2 && y >= box.top && y <= box.bottom);
        if (covered) continue;
        const hit = document.elementFromPoint(x, y);
        return {
          x, y, hitId: hit && hit.id, hitClass: hit && String(hit.className || ''),
          inBar: Boolean(hit && hit.closest && hit.closest('.stage-bottom-bar')),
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
    for (let step = 0; step < 3; step += 1) {
      await quickSwipe(width, Math.round(height * 0.62), Math.round(height * 0.36));
    }
    const burstAfter = await readScene();
    assert.equal(burstAfter.scene, burstBefore.scene + 1,
      width + ': a rapid swipe burst during the animation skipped or overlapped scenes');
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
      const brand = document.querySelector('.stage-brand').getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
        width: rect.width, height: rect.height, left: rect.left, right: rect.right, top: rect.top,
        brandRight: brand.right, display: style.display, visibility: style.visibility,
        opacity: style.opacity, pointerEvents: style.pointerEvents,
        label: button.textContent.replace(/\\s+/g, ' ').trim()
      };
    })()`);
    assert.ok(shareBox.width > 0 && shareBox.height > 0, 'The share button has no box: ' + JSON.stringify(shareBox));
    assert.notEqual(shareBox.display, 'none', 'The share button is not displayed: ' + JSON.stringify(shareBox));
    assert.equal(shareBox.visibility, 'visible', 'The share button is not visible: ' + JSON.stringify(shareBox));
    assert.ok(Number(shareBox.opacity) > 0.5, 'The share button is transparent: ' + JSON.stringify(shareBox));
    assert.equal(shareBox.pointerEvents, 'auto', 'The share button does not receive taps: ' + JSON.stringify(shareBox));
    assert.ok(shareBox.left >= shareBox.brandRight - 1,
      'The share button overlaps the brand: ' + JSON.stringify(shareBox));
    assert.equal(shareBox.label, 'Поделиться', 'The share button lost its label');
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
  }

  const lang = await evaluate(`(() => {
    document.querySelector('[data-lang="ru"]').click();
    return document.querySelector('[data-lang="ru"]').getAttribute('aria-pressed');
  })()`);
  assert.equal(lang, 'true', 'Russian language switch failed');

  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.__frameFsRequests = [];
    Element.prototype.requestFullscreen = function () {
      window.__frameFsRequests.push(this.tagName + '#' + (this.id || ''));
      return Promise.resolve();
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
        href: element.getAttribute('href'), target: element.getAttribute('target'), rel: element.getAttribute('rel'),
        visible: style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.99 &&
          rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight + 1 &&
          rect.left >= -1 && rect.right <= innerWidth + 1 };
    });
    const privacy = Array.from(document.querySelectorAll('footer a')).find(link => /Политика/.test(link.textContent));
    return {
      ctas, width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      videoCount: document.querySelectorAll('video').length,
      sceneImage: sceneImg ? {
        src: sceneImg.currentSrc || sceneImg.src, naturalWidth: sceneImg.naturalWidth, naturalHeight: sceneImg.naturalHeight,
        objectFit: sceneStyle.objectFit, objectPosition: sceneStyle.objectPosition,
        width: sceneImg.getBoundingClientRect().width, height: sceneImg.getBoundingClientRect().height
      } : null,
      privacy: privacy ? { href: privacy.getAttribute('href'), className: privacy.className,
        tag: privacy.tagName } : null,
      canonical: (document.querySelector('link[rel="canonical"]') || {}).href || ''
    };
  })()`);
  assert(landing.scrollWidth <= landing.width + 1, 'Landing horizontal overflow: ' + JSON.stringify(landing));
  assert.equal(landing.videoCount, 0, 'Landing still loads a background video');
  assert(landing.sceneImage && landing.sceneImage.naturalWidth > 0,
    'Landing background photograph did not load: ' + JSON.stringify(landing.sceneImage));
  assert.equal(landing.sceneImage.objectFit, 'cover',
    'Landing background photograph is not cover: ' + JSON.stringify(landing.sceneImage));
  assert.equal(landing.ctas.length, 2, 'Landing must expose exactly two CTAs: ' + JSON.stringify(landing.ctas));
  const watch = landing.ctas.find(cta => cta.id === 'watch-now');
  const store = landing.ctas.find(cta => cta.id === 'install-rustore');
  assert(watch && store, 'Landing CTAs were not found: ' + JSON.stringify(landing.ctas));
  assert(landing.ctas.every(cta => cta.tag === 'A' && cta.visible), 'Landing CTA is not a visible button-like link');
  assert.equal(watch.text, 'Смотреть сейчас', 'Watch CTA label changed');
  assert.equal(watch.href, LIVE_APP_URL + '?app=1', 'Watch CTA target changed');
  assert.equal(store.text, 'Установить приложение', 'Install CTA label changed');
  assert.equal(store.href, RUSTORE_URL, 'Install CTA does not lead to RuStore');
  assert.equal(store.target, '_blank', 'RuStore CTA must open a new tab');
  assert.equal(store.rel, 'noopener', 'RuStore CTA must use rel=noopener');
  assert(landing.privacy && landing.privacy.tag === 'A' &&
    landing.privacy.className.indexOf('install') === -1 &&
    landing.privacy.href === 'https://yoursanctuary.ru/privacy.html', 'Privacy is not a plain text link');
  assert.equal(landing.canonical, 'https://yoursanctuary.ru/', 'Landing canonical changed');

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
  console.log('MOBILE_SHELL_OK (emulated viewport, 4x CPU throttle, external requests held)');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (socket) socket.close();
  if (chrome) chrome.kill();
  appServer.close();
  landingServer.close();
  await delay(300);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
});
