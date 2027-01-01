'use strict';

/* Static contract for the landing, its two mirrors, its menu and the people-moments flow. */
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
const privacyUrl = 'https://yoursanctuary.ru/privacy.html';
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
  const live = name === 'root';
  const buttonText = live ? 'Успокоиться' : 'Войти в пространство';
  const buttonLabel = live ? 'Успокоиться — Путь' : buttonText;
  const cover = live ? '.scene img,.scene video' : '.scene img';
  const photo = live ? '.photo img,.photo video' : '.photo img';
  const photoStyle = (html.split(photo + '{')[1] || '').split('}')[0];
  check(name + ': cinematic movement is transform-only and reduced-motion aware',
    html.includes('@media (prefers-reduced-motion: no-preference)') &&
    html.includes('animation: ys-cinematic-drift 22s') &&
    html.includes('translate3d(-.6%,-1%,0) scale(1.062)') &&
    html.includes('animation-play-state: paused;'));
  check(name + ': story indicator and button feedback preserve original controls',
    html.includes('.slide-tabs:has(.slide-tab[data-slide="1"].active)::after') &&
    html.includes('.slide-tabs:has(.slide-tab[data-slide="2"].active)::after') &&
    html.includes('.primary:active svg { transform: translateX(5px); }') &&
    html.includes('pointer-events: none;') &&
    html.includes('aria-pressed="true"'));

  check(name + ': only the approved secondary hero copy is hidden',
    /\.hero-content \.plot-heading,\s*\.hero-content \.action-note\{display:none!important\}/.test(html) &&
    (live ? html.includes('class="hero-desc" id="desc"') && !html.includes('.hero-content .hero-desc,')
          : html.includes('.hero-content .hero-desc,')) &&
    html.includes('id="headline"') && html.includes('class="slide-tabs"') && html.includes('id="watch-now"'));

  check(name + ': brand, title, description and canonical are intact',
    html.includes('<title>Твое пространство') &&
    html.includes('name="description"') &&
    html.includes('rel="canonical" href="https://yoursanctuary.ru/"') &&
    html.includes('<span>Твое пространство</span>'));

  check(name + ': the scene uses a local slide photograph and no external image or font',
    ['journey', 'stars', 'freedom'].every(route =>
      html.includes(live ? 'assets/landing-' + route + '-' : 'assets/slide-' + route + '.webp')) &&
    html.includes('<img class="scene-image" src="assets/' + (live ? 'landing-journey-' : 'slide-journey.webp')) &&
    !/images\.unsplash\.com/.test(html) &&
    !/fonts\.(?:googleapis|gstatic)\.com/.test(html) &&
    !/<img[^>]+src="https?:/.test(html) &&
    /@font-face\{[^}]*url\("assets\/helvetica-regular\.woff2"\)/.test(html));

  check(name + ': the landing keeps the warm graphite, stone and cream palette',
    html.includes('--graphite:#100f0e') &&
    html.includes('--stone:#332f29') &&
    html.includes('--cream:#f5f2eb') &&
    !/#c9a96e|#d6c7b2|201,169,110|214,199,178|#e3a7a0/i.test(html));

  check(name + ': the header is brand, upload action and burger menu only',
    (() => {
      const header = (html.match(/<header class="site-header"[\s\S]*?<\/header>/) || [''])[0];
      return header.includes('class="brand"') &&
        header.includes('id="moment-open"') &&
        header.includes('Прислать видео') &&
        header.includes('id="menu-toggle"') &&
        header.includes('aria-controls="site-menu"') &&
        header.includes('aria-expanded="false"') &&
        !header.includes('<nav') &&
        !header.includes('nav-slide') &&
        !header.includes('rustore.ru');
    })());

  check(name + ': the clean hero keeps only the scene, one CTA and the plot switcher',
    (() => {
      const hero = (html.match(/<section class="hero"[\s\S]*?<\/section>/) || [''])[0];
      const actions = (html.match(/<div class="actions">([\s\S]*?)<\/div>/) || ['', ''])[1];
      return hero.includes('id="counter"') &&
        hero.includes('id="watch-now"') &&
        hero.includes('<span>' + buttonText + '</span>') &&
        hero.includes('class="slide-tabs"') &&
        (hero.match(/class="slide-tab[\s"]/g) || []).length === 3 &&
        ['Свобода', 'Путь', 'К звёздам'].every(label => hero.includes(label)) &&
        !hero.includes('rustore.ru') &&
        !hero.includes('Моменты людей') &&
        !hero.includes('id="moments"') &&
        !hero.includes('id="share-site"') &&
        !hero.includes('id="chooser-open"') &&
        !hero.includes('id="prev-slide"') &&
        !hero.includes('id="next-slide"') &&
        actions.includes('id="watch-now"') &&
        actions.includes('<span>' + buttonText + '</span>') &&
        !actions.includes('Установить приложение') &&
        !actions.includes('rustore.ru');
    })());

  check(name + ': the scene photograph keeps its cover styling',
    html.includes(cover + '{width:100%;height:100%;display:block;object-fit:cover') &&
    photoStyle.includes('object-fit:cover') && photoStyle.includes('mask-image:linear-gradient'));

  check(name + ': the primary CTA preserves the real app address and temporary safe placeholder',
    (() => {
      const actions = (html.match(/<div class="actions">([\s\S]*?)<\/div>/) || ['', ''])[1];
      const links = actions.match(/<a\b/g) || [];
      return links.length === 1 &&
        /data-entry-mode="(?:preview|live)"/.test(html) &&
        (/<html[^>]*data-entry-mode="live"/.test(html) ? /id="watch-now"[^>]*\shref="https:\/\/digital-sanctuary\.website\.twcstorage\.ru\/\?app=1&amp;route=journey"/.test(actions) : /id="watch-now"[^>]*\shref="#entry-preview"/.test(actions)) &&
        /id="watch-now"[^>]*data-app-href="https:\/\/digital-sanctuary\.website\.twcstorage\.ru\/\?app=1&amp;route=journey"/.test(actions) &&
        html.includes('id="entry-preview"') &&
        html.includes("watch.addEventListener('click'") &&
        html.includes("getAttribute('data-entry-mode') === 'preview'") &&
        actions.includes('aria-label="' + buttonLabel + '"') &&
        (!live || (html.includes('ctaText.textContent = item.emotion') &&
          html.includes("watch.setAttribute('aria-label', item.emotion + ' — ' + item.label)")));
    })());

  check(name + ': the footer is minimal and carries no duplicated links',
    (() => {
      const footers = html.match(/<footer\b/g) || [];
      const footer = (html.match(/<footer\b[\s\S]*?<\/footer>/) || [''])[0];
      return footers.length === 1 &&
        footer.includes('© Твое пространство') &&
        !/<a\b/i.test(footer) &&
        !footer.includes(rustoreUrl) &&
        !footer.includes(feedbackUrl) &&
        !footer.includes(privacyUrl) &&
        !html.includes('class="footer-links"');
    })());

  check(name + ': the mobile menu has every agreed destination exactly once',
    (() => {
      const menu = (html.match(/<div class="menu-layer" id="site-menu"[\s\S]*?<\/div>\s*<\/div>/) || [''])[0];
      const text = (html.match(/<nav class="menu-nav"[\s\S]*?<\/nav>/) || [''])[0];
      return menu.includes('role="dialog"') && menu.includes('aria-modal="true"') &&
        menu.includes('aria-labelledby="site-menu-title"') &&
        menu.includes('id="menu-close"') &&
        menu.includes('aria-label="Закрыть меню"') &&
        text.includes('id="menu-about"') && text.includes('О проекте') &&
        text.includes('href="' + rustoreUrl + '"') && text.includes('target="_blank"') &&
        text.includes('rel="noopener"') && text.includes('Установить приложение') &&
        text.includes('id="menu-share"') && text.includes('Поделиться') &&
        text.includes('href="' + feedbackUrl + '"') && text.includes('Обратная связь') &&
        text.includes('href="' + privacyUrl + '"') && text.includes('Политика конфиденциальности') &&
        html.split(feedbackUrl).length - 1 === 1 &&
        html.split(privacyUrl).length - 1 === 1 &&
        html.split(rustoreUrl).length - 1 === 1;
    })());

  check(name + ': menu accessibility, focus trap, scroll lock and closing paths are coded',
    html.includes('aria-controls="site-menu"') &&
    html.includes('aria-expanded="false"') &&
    html.includes('aria-hidden="true"') &&
    html.includes(' inert>') &&
    html.includes("menuToggle.setAttribute('aria-expanded', 'true')") &&
    html.includes("menuToggle.setAttribute('aria-expanded', 'false')") &&
    html.includes('function trapMenuFocus') &&
    html.includes("event.key === 'Tab'") &&
    html.includes("event.key === 'Escape'") &&
    html.includes("event.target === menuLayer") &&
    html.includes('event.shiftKey') &&
    html.includes('lastMenuFocus') &&
    html.includes('menuOpen') &&
    html.includes('html.menu-open,html.menu-open body{overflow:hidden}') &&
    html.includes('menu-panel') &&
    html.includes('overscroll-behavior:contain'));

  check(name + ': the public people-moments block and its mobile-upload duplicate are gone',
    !html.includes('id="moments"') &&
    !html.includes('id="moments-feed"') &&
    !html.includes('id="moments-empty"') &&
    !html.includes('Моменты людей') &&
    !html.includes('data-moment-open') &&
    !html.includes('section-upload') &&
    !html.includes('main-bg.webp') &&
    !html.includes('moments-section'));

  check(name + ': route targets and the three plot tabs stay synchronized',
    [...html.matchAll(/class="slide-tab(?: active)?"[^>]*data-slide="(\d)"[^>]*>([^<]+)<\/button>/g)].map(m => m[2]).join('|') === 'Путь|К звёздам|Свобода' &&
    /var slides = \[\s*\{ label: 'Путь'[\s\S]*?\{ label: 'К звёздам'[\s\S]*?\{ label: 'Свобода'/.test(html) &&
    html.includes("choice:['journey','stars','freedom'][current]") &&
    html.includes("route: '&route=journey'") &&
    html.includes("route: '&route=stars'") &&
    html.includes('data-slide="0"') && html.includes('data-slide="1"') && html.includes('data-slide="2"') &&
    html.includes('aria-pressed="true"') &&
    html.includes('ArrowLeft') && html.includes('ArrowRight') &&
    html.includes("tab.setAttribute('aria-pressed', String(active))") &&
    html.includes("var appHref = APP_BASE + item.route") &&
    html.includes("watch.setAttribute('data-app-href', appHref)") &&
    html.includes("watch.href = preview ? '#entry-preview' : appHref") &&
    html.includes("hero.addEventListener('touchstart'") &&
    html.includes("hero.addEventListener('touchend'") &&
    html.includes("event.key === 'ArrowLeft'") &&
    html.includes("event.key === 'ArrowRight'"));

  check(name + ': the upload action opens the existing moments form',
    /id="moment-open"[^>]*aria-label="Прислать видео"/.test(html) &&
    /id="moment-open"[\s\S]{0,400}Прислать видео/.test(html) &&
    html.includes('id="moment-upload-layer"') &&
    html.includes('id="moment-viewer-layer"') &&
    !html.includes('id="moment-manage-layer"') &&
    html.includes('<script src="./moments.js" defer></script>'));

  check(name + ': the form keeps video, caption, rights and submit controls',
    html.includes('id="moment-file"') && html.includes('accept="video/mp4,video/webm"') &&
    html.includes('id="moment-caption"') && html.includes('maxlength="120"') &&
    html.includes('id="moment-rights"') && html.includes('type="checkbox"') &&
    html.includes('id="moment-submit"'));

  check(name + ': upload success stays public and shows no personal link or code',
    html.includes('Видео отправлено на проверку. Если пройдёт проверку — мы его опубликуем.') &&
    html.includes('id="moment-done"') &&
    !html.includes('id="moment-manage-link"') &&
    !html.includes('id="moment-code"') &&
    !html.includes('id="moment-copy"') &&
    !html.includes('id="moment-delete"'));

  check(name + ': only the live page may load one muted, local background with motion controls',
    (live ? (html.match(/<video\b/g) || []).length === 1 &&
      html.includes('<video class="scene-video" muted playsinline loop preload="none" aria-hidden="true"') &&
      html.includes('!reduceMotion.matches') && html.includes('connection.saveData') &&
      html.includes('if (document.hidden) { photoVideo.pause(); return; }') &&
      html.includes('photoVideo.src = next') && !/<video[^>]*\ssrc=/.test(html)
      : !/<video\b/i.test(html) && !/background\.webm|scene-video/.test(html)) &&
    !/app\.yoursanctuary\.ru/.test(html));

  check(name + ': the landing uses no inline event handlers',
    !/\son(?:click|submit|change)=/i.test(html));

  check(name + ': accessibility, touch targets and reduced motion are kept',
    html.includes('aria-live="polite"') &&
    html.includes('aria-label="' + buttonLabel + '"') &&
    html.includes('min-height:44px') &&
    html.includes('width:44px;height:44px') &&
    html.includes('overflow-x:hidden') &&
    html.includes('prefers-reduced-motion:reduce') &&
    html.includes('aria-haspopup="dialog"') &&
    html.includes('safe-area-inset-top') &&
    html.includes('safe-area-inset-bottom'));

  check(name + ': public moment links are captured and personal manage links are stripped',
    html.includes('window.__YS_MOMENTS_LINK') &&
    html.indexOf('window.__YS_MOMENTS_LINK') < html.indexOf('Yandex Metrika') &&
    html.includes("params.has('manage')") &&
    !html.includes('link.manage'));
}

for (const [name, assetRoot] of [['root', root], ['landing', path.join(root, 'landing')]]) {
  check(name + ': the three local slide photographs are present as WebP',
    ['freedom','journey','stars'].map(route => (copies[name].match(
      new RegExp("image: 'assets/((?:slide|landing)-" + route + "[^']*\\.webp)'")) || [])[1])
      .every(file => file &&
      isWebp(path.join(assetRoot, 'assets', file))));
  check(name + ': the local Helvetica font and logo are present',
    fs.existsSync(path.join(assetRoot, 'assets', 'helvetica-regular.woff2')) &&
    fs.statSync(path.join(assetRoot, 'assets', 'helvetica-regular.woff2')).size > 8000 &&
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

for(const [name,html] of Object.entries(copies)){
  if(!html.includes("'ys_landing_enter'") || !html.includes("'ys_install'") || !html.includes("'ys_share'") || !html.includes('utm_source')){
    console.error(name+': missing landing analytics'); process.exitCode=1;
  }
}
for(const [name,source] of Object.entries(scriptFiles)){
  if(!source.includes("'ys_upload_success'")) {console.error(name+': missing successful upload analytics');process.exitCode=1;}
}
