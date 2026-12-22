'use strict';

/* Static contract for the landing, its two mirrors, and the people-moments flow. */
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
const rustoreUrl = 'https://www.rustore.ru/catalog/app/ru.yoursanctuary.android';
const feedbackUrl = 'https://paslinkin-glitch.github.io/yoursanctuary-feedback/';
const failures = [];
let count = 0;

function check(name, value) {
  count += 1;
  if (!value) failures.push(name);
}
function isWebp(file) {
  if (!fs.existsSync(file)) return false;
  const bytes = fs.readFileSync(file);
  return bytes.length > 1024 && bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP';
}

for (const [name, html] of Object.entries(copies)) {
  check(name + ': brand, title, description and canonical are intact',
    html.includes('<title>Твое пространство') &&
    html.includes('name="description"') &&
    html.includes('rel="canonical" href="https://yoursanctuary.ru/"') &&
    html.includes('<span>Твое пространство</span>'));
  check(name + ': the scene uses a local slide photograph and no external image or font',
    /<img class="scene-image" src="assets\/slide-freedom\.webp"/.test(html) &&
    html.includes('assets/slide-journey.webp') &&
    html.includes('assets/slide-stars.webp') &&
    html.includes('src="main-bg.webp"') &&
    !/images\.unsplash\.com/.test(html) &&
    !/fonts\.(?:googleapis|gstatic)\.com/.test(html) &&
    !/<img[^>]+src="https?:/.test(html) &&
    /@font-face\{[^}]*url\("assets\/manrope-400\.woff2"\)/.test(html));
  check(name + ': the landing keeps the warm graphite, stone and cream palette',
    html.includes('--graphite:#100f0e') &&
    html.includes('--stone:#332f29') &&
    html.includes('--cream:#f5f2eb') &&
    !/#c9a96e|#d6c7b2|201,169,110|214,199,178|#e3a7a0/i.test(html));
  check(name + ': the hero carries its own controls and full-screen safe areas',
    (() => {
      const hero = (html.match(/<section class="hero"[\s\S]*?<\/section>/) || [''])[0];
      return hero.includes('id="prev-slide"') && hero.includes('id="next-slide"') &&
        hero.includes('id="counter"') && hero.includes('id="share-site"') &&
        hero.includes('aria-label="Обратная связь"') && hero.includes('id="chooser-open"') &&
        html.includes('min-height:100svh') && html.includes('min-height:100dvh') &&
        html.includes('env(safe-area-inset-top)') && html.includes('env(safe-area-inset-bottom)');
    })());
  check(name + ': the scene photograph keeps its cover styling',
    /\.scene img\{width:100%;height:100%;display:block;object-fit:cover/.test(html));
  check(name + ': both primary CTAs are visible and use the agreed targets',
    (() => {
      const actions = html.match(/<div class="actions">([\s\S]*?)<\/div>/);
      if (!actions) return false;
      return /id="watch-now"[^>]*href="https:\/\/digital-sanctuary\.website\.twcstorage\.ru\/\?app=1"/.test(actions[1]) &&
        actions[1].includes('Войти в пространство') &&
        /id="install-rustore"[^>]*href="https:\/\/www\.rustore\.ru\/catalog\/app\/ru\.yoursanctuary\.android"/.test(actions[1]) &&
        /target="_blank"/.test(actions[1]) && /rel="noopener"/.test(actions[1]) &&
        actions[1].includes('Установить приложение');
    })());
  check(name + ': there is one shared footer and no duplicated install link',
    (() => {
      const footers = html.match(/<footer\b/g) || [];
      const footer = (html.match(/<footer\b[\s\S]*?<\/footer>/) || [''])[0];
      return footers.length === 1 &&
        footer.includes('Политика конфиденциальности') &&
        !footer.includes(feedbackUrl) &&
        !footer.includes('rustore.ru') &&
        html.split(feedbackUrl).length - 1 === 1 &&
        !html.includes('class="bottom"');
    })());
  check(name + ': route links and the slide switcher use the working app routes',
    html.includes('href="' + appUrl + '?app=1&amp;route=journey"') &&
    html.includes('href="' + appUrl + '?app=1&amp;route=stars"') &&
    html.includes('data-slide="0"') && html.includes('data-slide="1"') && html.includes('data-slide="2"') &&
    html.includes("route: '&route=journey'") && html.includes("route: '&route=stars'") &&
    html.includes('ArrowLeft') && html.includes('ArrowRight'));
  check(name + ': privacy, feedback and project information are real destinations',
    html.includes('href="https://yoursanctuary.ru/privacy.html"') &&
    html.includes('href="' + feedbackUrl + '"') &&
    html.includes('Твое пространство — это короткие визуальные истории') &&
    !/будет подключена|не подключена|Демонстрационная|заглушк/i.test(html));
  check(name + ': accessibility and touch targets are kept',
    html.includes('aria-live="polite"') && html.includes('aria-current="page"') &&
    html.includes('aria-label="Войти в пространство"') &&
    html.includes('min-height:44px') && html.includes('width:44px;height:44px') &&
    html.includes('overflow-x:hidden') && html.includes('prefers-reduced-motion:reduce'));
  check(name + ': the hero slides respond to swipe and keyboard input',
    html.includes("hero.addEventListener('touchstart'") &&
    html.includes("hero.addEventListener('touchend'") &&
    html.includes("event.key === 'ArrowLeft'") && html.includes("event.key === 'ArrowRight'"));
  check(name + ': the upload buttons open the working moments form',
    /id="moment-open"[^>]*>[\s\S]{0,500}Прислать своё видео/.test(html) &&
    /data-moment-open[^>]*>Поделиться своим моментом/.test(html) &&
    html.includes('id="moment-upload-layer"') &&
    html.includes('id="moment-viewer-layer"') &&
    !html.includes('id="moment-manage-layer"') &&
    html.includes('<script src="./moments.js" defer></script>'));
  check(name + ': the form has video, caption, rights and submit controls',
    html.includes('id="moment-file"') && html.includes('accept="video/mp4,video/webm"') &&
    html.includes('id="moment-caption"') && html.includes('maxlength="120"') &&
    html.includes('id="moment-rights"') && html.includes('type="checkbox"') &&
    html.includes('id="moment-submit"'));
  check(name + ': upload success is public and shows no personal link or code',
    html.includes('Видео отправлено на проверку. Если пройдёт проверку — появится в разделе „Моменты людей“.') &&
    html.includes('id="moment-done"') &&
    !html.includes('id="moment-manage-link"') &&
    !html.includes('id="moment-code"') &&
    !html.includes('id="moment-copy"') &&
    !html.includes('id="moment-delete"'));
  check(name + ': the public moments feed has markup and an empty state',
    html.includes('id="moments"') && html.includes('id="moments-title"') &&
    html.includes('>Моменты людей</h2>') && html.includes('id="moments-feed"') &&
    html.includes('id="moments-empty"') && html.includes('id="moments-status"') &&
    html.includes('Пока здесь тихо. Одобренные моменты появятся здесь после проверки.'));
  check(name + ': no static video or app-shell dependency is added to the landing',
    !/<video\b/i.test(html) && !/background\.webm|scene-video/.test(html) &&
    !/app\.yoursanctuary\.ru/.test(html));
  check(name + ': the landing uses no inline event handlers',
    !/\son(?:click|submit|change)=/i.test(html));
  check(name + ': public moment links are captured and personal manage links are stripped',
    html.includes('window.__YS_MOMENTS_LINK') &&
    html.indexOf('window.__YS_MOMENTS_LINK') < html.indexOf('Yandex Metrika') &&
    html.includes("params.has('manage')") &&
    !html.includes('link.manage'));
}

for (const [name, assetRoot] of [['root', root], ['landing', path.join(root, 'landing')]]) {
  check(name + ': the three local slide photographs are present as WebP',
    ['slide-freedom.webp', 'slide-journey.webp', 'slide-stars.webp'].every((file) =>
      isWebp(path.join(assetRoot, 'assets', file))));
  check(name + ': the local Manrope font and logo are present',
    fs.existsSync(path.join(assetRoot, 'assets', 'manrope-400.woff2')) &&
    fs.statSync(path.join(assetRoot, 'assets', 'manrope-400.woff2')).size > 8000 &&
    fs.existsSync(path.join(assetRoot, 'assets', 'sanctuary-mark.svg')));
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
    source.includes("/api/moments/") &&
    source.includes("form.append('rights_confirmed', 'true')") &&
    source.includes("form.append('device_id'") &&
    source.includes("form.append('duration'") &&
    source.includes("form.append('width'"));
  check(name + ': the public feed reads approved moments without a token',
    source.includes('async function loadFeed') &&
    source.includes("fetch(API_BASE + '/api/moments'") &&
    source.includes('Array.isArray(data.moments)') &&
    source.includes('moment-card-feed') &&
    source.includes('Поделиться') &&
    source.includes('navigator.share') && source.includes('navigator.clipboard'));
  check(name + ': public moment viewer remains available',
    source.includes('async function loadViewer') &&
    source.includes('moment-viewer-layer'));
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
  check(name + ': personal management UI and API calls are not exposed',
    !source.includes('loadManage') && !source.includes('deleteMoment') &&
    !source.includes('moment-manage-link') && !source.includes('moment-delete') &&
    !source.includes('manage_token') && !source.includes('/api/moments/manage/'));
}

if (failures.length) {
  console.error('FAILED ' + failures.length + ' of ' + count + ' checks');
  for (const failure of failures) console.error('- ' + failure);
  process.exit(1);
}
console.log('OK ' + count + ' checks');
