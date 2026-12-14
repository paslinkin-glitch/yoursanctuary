'use strict';

// Real Chromium, emulated mobile viewport; no external media is fetched.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..', 'app');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ys-mobile-'));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end(); return;
  }
  res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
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
async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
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
  });
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['https://*'] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  for (const [width, height] of [[320, 640], [390, 844]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: origin });
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try {
        ready = await evaluate('document.readyState === "complete" && !!window.SanctuaryPlayer && location.origin === ' + JSON.stringify(origin));
      } catch (_) {}
      if (ready) break;
      await delay(150);
    }
    assert(ready, 'App shell did not initialize');
    const result = await evaluate(`(async () => {
      await document.fonts.ready;
      const buttons = ['installBtn','fateBtn','starsBtn'].map(id => {
        const element = document.getElementById(id);
        const rect = element.getBoundingClientRect();
        return { id, width:rect.width, height:rect.height, left:rect.left, right:rect.right,
          label:element.getAttribute('aria-label'), inert:element.inert, display:getComputedStyle(element).display };
      });
      const navigation = performance.getEntriesByType('navigation')[0];
      return { width:innerWidth, scrollWidth:document.documentElement.scrollWidth,
        buttons, readyMs:Math.round(navigation.domContentLoadedEventEnd), player:window.SanctuaryPlayer.ready };
    })()`);
    assert(result.player, 'Player not initialized');
    assert(result.scrollWidth <= width + 1, 'Horizontal overflow: ' + JSON.stringify(result));
    const fate = result.buttons.find(button => button.id === 'fateBtn');
    assert(fate.width > 0 && fate.height > 0 && fate.left >= -1 && fate.right <= width + 1 && fate.label && !fate.inert, 'Fate control outside viewport');
    assert(result.buttons.filter(button => button.id !== 'fateBtn').every(button => button.inert && button.display === 'none' && button.width === 0), 'Alternate route exposed');
    let brand = null;
    for (let i = 0; i < 40; i++) {
      brand = await evaluate(`(() => {
        const video = document.getElementById('brandVideo');
        if (!video) return { missing:true, videos:document.querySelectorAll('video').length };
        return { autoplay:video.autoplay, preload:video.preload, muted:video.muted, loop:video.loop,
          playsInline:video.playsInline, poster:video.getAttribute('poster'),
          isPoster:video.classList.contains('is-poster'), networkState:video.networkState };
      })()`);
      if (brand.missing) break;
      if (brand.isPoster) break;
      await delay(100);
    }
    assert(!brand.autoplay && brand.preload === 'none' && brand.muted && brand.loop && brand.playsInline, 'Brand video must stay lazy and muted: ' + JSON.stringify(brand));
    assert(brand.poster && brand.isPoster, 'Brand video did not fall back to the static poster: ' + JSON.stringify(brand));
    console.log('MOBILE_SHELL_PASS', width, height, JSON.stringify(result));
  }
  const lang = await evaluate(`(() => {
    document.querySelector('[data-lang="ru"]').click();
    return document.querySelector('[data-lang="ru"]').getAttribute('aria-pressed');
  })()`);
  assert.equal(lang, 'true', 'Russian language switch failed');
  assert.deepEqual(errors, [], 'Uncaught browser exceptions');
  console.log('MOBILE_SHELL_OK (emulated viewport, 4x CPU throttle, external media blocked)');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (socket) socket.close();
  if (chrome) chrome.kill();
  server.close();
  await delay(300);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
});
