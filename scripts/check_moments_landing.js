'use strict';

/* Static contract for the landing "moments" form and its two mirrors. */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const copies = {
  landing: fs.readFileSync(path.join(root, 'landing', 'index.html'), 'utf8'),
  root: fs.readFileSync(path.join(root, 'index.html'), 'utf8')
};
const scriptFiles = {
  landing: fs.readFileSync(path.join(root, 'landing', 'moments.js'), 'utf8'),
  root: fs.readFileSync(path.join(root, 'moments.js'), 'utf8')
};
const appUrl = 'https://digital-sanctuary.website.twcstorage.ru/';
const failures = [];
let count = 0;

function check(name, value) {
  count += 1;
  if (!value) failures.push(name);
}
function countMatches(text, pattern) {
  return (text.match(pattern) || []).length;
}

for (const [name, html] of Object.entries(copies)) {
  const isRoot = name === 'root';
  check(name + ': title, description, background and scene are intact',
    html.includes('<title>YOURSANCTUARY') &&
    html.includes('name="description"') &&
    /<img class="scene-image" src="main-bg\.webp"/.test(html) &&
    /\.scene\{position:absolute;inset:0 0 auto;height:73%/.test(html));
  check(name + ': original watch and RuStore CTAs are intact',
    html.includes('<a class="install install--primary" id="watch-now" href="' + appUrl + '?app=1"') &&
    html.includes('<a class="install install--store" id="install-rustore" href="https://www.rustore.ru/catalog/app/ru.yoursanctuary.android"') &&
    countMatches(html, /class="[^"]*\binstall\b[^"]*"/g) === 2);
  check(name + ': privacy footer and feedback are intact',
    html.includes('<footer><a href="https://yoursanctuary.ru/privacy.html">Политика конфиденциальности</a>') &&
    (!isRoot || html.includes('https://paslinkin-glitch.github.io/yoursanctuary-feedback/')));
  check(name + ': journey and stars links use the working app routes',
    html.includes('href="' + appUrl + '?app=1&amp;route=journey"') &&
    html.includes('href="' + appUrl + '?app=1&amp;route=stars"'));
  check(name + ': the share button opens the landing form',
    html.includes('<button class="moment-open" id="moment-open" type="button">Поделиться своим моментом</button>') &&
    html.includes('id="moment-upload-layer"') &&
    html.includes('id="moment-manage-layer"') &&
    html.includes('id="moment-viewer-layer"') &&
    html.includes('<script src="./moments.js" defer></script>'));
  check(name + ': the form has video, caption, rights and submit controls',
    html.includes('id="moment-file"') && html.includes('accept="video/mp4,video/webm"') &&
    html.includes('id="moment-caption"') && html.includes('maxlength="120"') &&
    html.includes('id="moment-rights"') && html.includes('type="checkbox"') &&
    html.includes('id="moment-submit"') && html.includes('id="moment-manage-link"') &&
    html.includes('id="moment-code"'));
  check(name + ': no separate page, player or video tag is added to the landing',
    !/<video\b/i.test(html) && !/background\.webm|scene-video/.test(html) &&
    !/app\.yoursanctuary\.ru/.test(html));
  check(name + ': the modal copy stays inside the page and uses no inline handlers',
    !/\son(?:click|submit|change)=/i.test(html));
  check(name + ': personal links are captured before analytics and the manage hash is cleared',
    html.includes('window.__YS_MOMENTS_LINK') &&
    html.indexOf('window.__YS_MOMENTS_LINK') < html.indexOf('Yandex Metrika') &&
    html.includes("hashMatch[1] === 'manage'"));
}

check('landing and root scripts are identical', scriptFiles.landing === scriptFiles.root);
for (const [name, source] of Object.entries(scriptFiles)) {
  let syntaxOk = true;
  try {
    new Function(source);
  } catch (_) {
    syntaxOk = false;
  }
  check(name + ': moments.js parses', syntaxOk);
  check(name + ': API routes and moderation fields are present',
    source.includes("var API_BASE = 'https://telegram-review.yoursanctuary-growth.workers.dev';") &&
    source.includes("/api/moments/upload") &&
    source.includes("/api/moments/manage/") &&
    source.includes("method: 'DELETE'") &&
    source.includes("form.append('rights_confirmed', 'true')") &&
    source.includes("form.append('device_id'") &&
    source.includes("form.append('duration'") &&
    source.includes("form.append('width'"));
  check(name + ': client enforces the 20 MB, 120-character and 5-30 second rules',
    source.includes('var MAX_BYTES = 20 * 1024 * 1024;') &&
    source.includes('var MAX_CAPTION = 120;') &&
    source.includes('var MIN_SECONDS = 5;') &&
    source.includes('var MAX_SECONDS = 30;') &&
    source.includes('Видео больше 20 МБ') &&
    source.includes('Нужно подтвердить права на видео и музыку.'));
  check(name + ': client compresses to a 720p vertical target',
    source.includes('var MAX_WIDTH = 720;') &&
    source.includes('var MAX_HEIGHT = 1280;') &&
    source.includes('VIDEO_BITS_PER_SECOND = 2500000') &&
    source.includes('canvas.captureStream(30)') &&
    source.includes('createMediaStreamDestination'));
  check(name + ': the personal management and removal UI is connected',
    source.includes('loadManage') && source.includes('deleteMoment') &&
    source.includes('moment-manage-link') && source.includes('moment-delete'));
}

if (failures.length) {
  console.error('FAILED ' + failures.length + ' of ' + count + ' checks');
  for (const failure of failures) console.error('- ' + failure);
  process.exit(1);
}
console.log('OK ' + count + ' checks');
