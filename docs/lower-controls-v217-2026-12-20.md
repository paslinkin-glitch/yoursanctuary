# Нижний ряд из трёх иконок и Share внизу — shell v217, 2026-12-20

- Исходная точка: `main`, HEAD `1d8cf35` (shell **v216**), S3 до выкладки отдавал v216.
- Цель v217: перенести Share из шапки в нижнюю панель, собрать звук → пауза → Share в один центрированный ряд под счётчиком и заменить старые иконки на три линейные, не повторив v212.
- Не менялись: `app/player.js`, `app/audio.js`, `app/buffer.js`, `app/videos-unified.js`, свайпы, тайминги переходов, `SWIPE_TRANSITION_LOCK_MS`, предзагрузка, счётчик/прогресс, логотип и типографика, `RAW_TEST_MODE = false`, `ENABLE_AMBIENCE = false`.
- `brand-video.js` / `#brandVideo` не возвращались.

## 0. Pre-flight и допущения

### ID и селекторы

`app/app.js` находит кнопки только через `byId()` и не привязывает их к шапке:

- `stageAudioBtn` — «звук» (в Journey/Stars mute/unmute, в Fate `nextFateTrack`);
- `stageHoldHint` — пауза/продолжение;
- `stageShareBtn` — Share.

ID сохранены без изменений. Обработчики остались на `click`; селекторов вида `.header #stageShareBtn` нет. CSS-хуки состояний живут на самой кнопке: `is-muted`, `is-next-track`, `is-paused`.

### Fate-иконка, `.eq-bars`, иконки

Старые `.eq-bars` и `.stage-next-icon` были только декоративными: JS не запрашивает эти узлы и не меняет их `classList`. Состояние маршрута хранится в классе кнопки `#stageAudioBtn.is-next-track`, а не в иконке. Поэтому оба старых узла заменены одной линейной иконкой динамика.

Поведение Fate сохранено: кнопка по-прежнему не mute, а переключает музыку, `aria-label` равен «Сменить музыку», `data-action="next-track"`, класс `is-next-track` остался. Визуально на Fate теперь тоже динамик — это прямое следствие правила «декоративны — заменить». Это допущение зафиксировано здесь.

### Модель паузы

Кнопка паузы — **tap-переключатель**: `click` вызывает `toggleStagePause()`, состояние читается из `state.paused`. Long-press/hold на сцене — отдельный механизм `beginHold()`/`endHold()`, он только замедляет воспроизведение до `0.45x` и не связан с кнопкой. Обработчики не менялись. При `state.paused` показывается треугольник воспроизведения, при обычном состоянии — две вертикальные линии.

### «Индикатор прогресса»

Отдельного progress bar нет. Нижний блок — это `.stage-progress` (семь точек) и `.stage-counter` (`01 / 20`). Их разметка не менялась. `.stage-bottom-bar` теперь содержит только счётчик; новый ряд `.stage-controls` расположен сразу под ним, ниже и прогресса, и счётчика.

### Читаемость и скрим

Белые иконки имеют цвет `rgba(255,255,255,0.92)`. Существующий градиент `.stage-bottom::before` уже даёт нижний скрим; дополнительная тень, свечение, круг или рамка не добавлялись. На светлом кадре (небо/вода первого кадра Journey) иконки читаются, снимок — в разделе скриншотов.

### viewport-fit

`viewport-fit=cover` уже был в `app/index.html:5`; добавление не потребовалось.

### Скрытые старые хуки

В шапке визуально остался только бренд «Твое пространство». Скрытый `.stage-meta` / `#stageArchetype` оставлен в DOM, потому что `updateStageHud()` продолжает его обновлять; он имеет `display:none !important`. `.stage-reticle` также оставлен скрытым хуком. Разметка счётчика, прогресса и логотипа не менялась.

### Противоречие в чек-листе про драг с кнопок

В ТЗ есть пункт «драг с каждой из трёх кнопок не меняет кадр». Он противоречит ограничению «не изменять свайпы» и поведению v213/v216, где старт на кнопке сознательно продолжает свайп (именно это вернуло жесты после v212). По правилу минимального варианта сохранено поведение v216:

- во время жеста кадр не трансформируется и не делится на две половины (`NO_SPLIT_DRAG_PASS`, 3/3);
- после свайпа меняется ровно один кадр (`CONTROL_SWIPE_PASS`, 9/9);
- свайп со стартом на пустом промежутке между кнопками меняет кадр (`CONTROL_GAP_SWIPE_PASS`, 3/3).

Если нужен буквальный запрет свайпа со старта на кнопке, это отдельная правка жестового обработчика, а не перенос панели. Она не выполнялась.

### Главный домен

`https://yoursanctuary.ru/` по архитектуре репозитория — лёгкий лендинг, а не app shell. Поэтому проверки «ровно два `<video>`, скрипты `?v=217`, Share внизу, кеш SW» выполнены на рабочем приложении `https://digital-sanctuary.website.twcstorage.ru/?route=journey`; на главном домене проверены `200`, отсутствие app shell и CTA на рабочее приложение.

## 1. Что изменено

### `app/index.html:210-258`

- Удалена кнопка `#stageShareBtn` из `<header class="stage-top">` и её текстовая подпись `#stageShareLabel` / `.stage-share-label`.
- В шапке визуально остался только `.stage-brand`.
- `.stage-bottom-bar` сохранил разметку счётчика и скрытый `#stageReticle`.
- Добавлен `.stage-controls` с порядком: `#stageAudioBtn` → `#stageHoldHint` → `#stageShareBtn`.
- Иконки: `stage-sound-icon` (контурный динамик + две волны), `stage-pause-icon` (две линии и треугольник в одном SVG), `stage-share-icon` (контурный бумажный самолётик). Все — `viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`, `stroke-width="1.6"`, round caps/joins.
- На кнопках: `aria-label` у всех трёх, `aria-pressed="false"` у звука и паузы. Видимого текста у Share нет.
- Все версии в HTML подняты на `?v=217`.

### `app/style.css:2391-2477`

- Новый блок v217:
  - `.stage-controls`: `display:flex; align-items:center; justify-content:center; gap:clamp(20px,8vw,40px)`; `pointer-events:none`.
  - кнопки: `44×44 px`, прозрачный фон, `border:0`, `border-radius:0`, `box-shadow:none`, `pointer-events:auto`, `touch-action:none`;
  - иконки: `24×24`;
  - цвет `rgba(255,255,255,.92)`;
  - звук: `.is-muted` — `opacity:.45` и скрытые волны;
  - пауза: `.is-paused` — скрытые линии и показанный треугольник;
  - `:active` — `opacity:.6`, без scale;
  - `:focus-visible` — допустимый фокус-ринг;
  - нижний отступ `.stage .stage-bottom { padding-bottom:max(12px,env(safe-area-inset-bottom)); }`;
  - `.stage.is-story-active .stage-controls` скрывается.
- `.stage-bottom-bar` в v217 — flex-строка только со счётчиком по центру, без сетки и без кнопок.
- Удалён старый v211-блок стилей `.stage-share` в виде pill-кнопки с фоном, рамкой и подписью; `.stage-share-note` оставлен для статуса «Ссылка скопирована».

### `app/app.js`

- Версия заголовка и регистрация: `app/app.js:1`, `app/app.js:3454` — `sw.js?v=217`.
- Удалены мёртвые ссылки на `#stageShareLabel` (`applyShareCopy`, `cacheElements`).
- В `applyPausedState()` больше не перезаписывается `textContent` кнопки паузы: иначе SVG-иконка уничтожалась бы при каждом переключении. Обновляются `aria-label`, `aria-pressed` и класс `is-paused` (`app/app.js:812-819`).
- В `pulse()` добавлена проверка `navigator.userActivation.hasBeenActive` (`app/app.js:486-490`): автоматический вход по `?route=...` больше не вызывает `navigator.vibrate` до жеста пользователя и не даёт браузерный `console.error`; после первого касания/свайпа вибрация работает как раньше.
- Логика воспроизведения, свайпов, переходов и аудио не менялась.

### Тесты

- `scripts/check_app.js`:
  - синхронность версии переведена на 217;
  - удалены проверки старой шапки Share, `.eq-bars` и `.stage-next-icon`;
  - добавлены проверки: иконки 24 px, `stroke-width=1.6`, `fill=none`, round caps/joins; Share только с `aria-label`; три кнопки в одной flex-строке; порядок звук → пауза → Share; 44 px; прозрачный фон; отсутствие рамки/тени; `pointer-events`; safe-area; состояния muted/paused/active/focus-visible; счётчик над рядом; шапка без кнопок.
- `scripts/check_mobile_shell.js`:
  - добавлен третий viewport **844×390**;
  - проверяются порядок и координаты трёх кнопок, 44×44, иконки 24 px и stroke 1.6, отсутствие фона/рамки/тени, состояние паузы (треугольник), `aria-label`/`aria-pressed`;
  - добавлены `CONTROL_GAP_HIT_PASS` и `CONTROL_GAP_SWIPE_PASS` (свайп по промежутку между кнопками);
  - `FATE_AUDIO_PASS` теперь проверяет динамик и волны вместо эквалайзера/Fate-иконки;
  - блок лендинга после цикла возвращается на 390×844, чтобы проверка CTA лендинга не зависела от последнего ландшафтного viewport приложения.

### Версия

Синхронно поднято **v216 → v217**:

- `app/sw.js`: `VERSION = '217'`, `sanctuary-shell-v217`, все shell-URL `?v=217`;
- `app/index.html`: все `?v=217`;
- `app/manifest.json`: иконки `?v=217`;
- `app/diagnostics.js`: `PANEL_VERSION = '217'`;
- `app/app.js`: заголовок `(v217)`, регистрация `./sw.js?v=217`.

## 2. Проверки

### Автотесты

- `node scripts/check_app.js` — **OK 2014 checks**.
- `node scripts/check_app.js --online` — **OK 3169 checks** (включая онлайн-медиа; флейка не было).
- `node scripts/check_buffer.js` — **OK 30 checks**.
- `node --check` для `app/*.js` и `scripts/check_*.js` — **OK**.
- `node scripts/check_mobile_shell.js` (Chromium, 4× CPU throttle, touch-эмуляция, внешние медиа-запросы удерживаются) — **MOBILE_SHELL_OK** на **320×640, 390×844, 844×390**:
  - `MOBILE_SHELL_PASS` — 3/3;
  - `NO_SPLIT_DRAG_PASS` — 3/3;
  - `SWIPE_UP_DOWN_PASS` — 3/3;
  - `CONTROL_SWIPE_PASS` — 9/9 (3 кнопки × 3 viewport);
  - `PANEL_HIT_PASS` — 3/3;
  - `PANEL_SWIPE_PASS` — 3/3;
  - `CONTROL_GAP_HIT_PASS` — 3/3;
  - `CONTROL_GAP_SWIPE_PASS` — 3/3;
  - `CONTROL_TAP_PASS` — 9/9;
  - `RAPID_SWIPE_PASS` — 3/3;
  - `JOURNEY_AUDIO_PASS`, `STARS_AUDIO_PASS`, `FATE_AUDIO_PASS` — по 3/3;
  - `SHARE_FALLBACK_PASS`, `SHARE_SUCCESS_PASS`, `SHARE_ABSENT_PASS` — по 3/3;
  - `LANDING_FULLSCREEN_PASS`, `LANDING_RETURN_PASS`, `LANDING_SHELL_PASS` — OK.
  - Консоль браузера в тесте — без ошибок.

### Живой Chromium

Проверен `https://digital-sanctuary.website.twcstorage.ru/?route=journey` (новый профиль, 390×844, touch-эмуляция, отдельный прогон с DNT=1, чтобы приложение само не подключало внешнюю Метрику) и `https://yoursanctuary.ru/`:

- 8 локальных скриптов, все `?v=217`: `videos-data.js`, `videos-pexels.js`, `videos-unified.js`, `player.js`, `buffer.js`, `audio.js`, `app.js`, `diagnostics.js`;
- `style.css?v=217`;
- фон-фото `assets/main-bg.webp?v=217` загружено, `naturalWidth 1672 × 941`;
- ровно два `<video>`, `#brandVideo` отсутствует;
- Share внизу (`bottomShare=true`, `topShare=false`), в шапке видим только `.stage-brand`;
- счётчик `01 / 20` на месте, `.stage-bottom-bar` и `.stage-controls` — `pointer-events:none`, кнопки — `auto`;
- три кнопки 44×44, иконки 24×24, stroke 1.6, fill none; Share без текста;
- активен `sw.js?v=217`, страница под контролем SW, кеш `sanctuary-shell-v217`;
- консоль в основном прогоне — **0 ошибок**; `LIVE_V217_OK`.

Контрольный прогон без DNT в этом окружении: единственная ошибка — внешний `mdd.yandex.net` с `net::ERR_CERT_AUTHORITY_INVALID` (сетевое окружение, не код приложения). Собственный `console.error` от `navigator.vibrate` на авто-входе устранён guard-ом в `pulse()`.

Главный домен `https://yoursanctuary.ru/`: **200**, 0 `<video>`, app shell не отдаётся, CTA «Смотреть сейчас» ведёт на `https://digital-sanctuary.website.twcstorage.ru/?app=1`, RuStore-ссылка на месте. Это соответствует архитектуре «лендинг на главном домене, PWA на S3».

### Скриншоты Chromium

В `docs/screenshots-v217/`:

- `before-v216-390x844.png`, `after-v217-390x844.png`;
- `before-v216-320x640.png`, `after-v217-320x640.png`;
- `after-v217-sound-off-390x844.png`;
- `after-v217-paused-390x844.png` (треугольник), `after-v217-playing-390x844.png` (две линии);
- `after-v217-light-frame-390x844.png` (светлый кадр, читаемость);
- `before-v216-landscape-844x390.png`, `after-v217-landscape-844x390.png`;
- `live-v217-390x844.png` (уже с рабочего сайта).

## 3. S3, бэкап и выкладка

- План S3 перед выкладкой: **32 файла, 26 same, 6 changed, 0 new**; changed: `app.js`, `diagnostics.js`, `index.html`, `manifest.json`, `style.css`, `sw.js`.
- Бэкап v216: `docs/deploy-before-v217-2026-12-20/` — `manifest.json` + 6 объектов (`objects/`), по образцу `docs/deploy-before-v216-2026-12-20`. Бэкап сохранён при первом применении; при повторной выкладке после guard он не перезаписывался.
- Выкладка: `python scripts/deploy_app.py --app-dir _tmp/deploy-v217/app --apply --backup-dir docs/deploy-before-v217-2026-12-20` → `DEPLOY OK files 32 backed_up 6`, публичная проверка текстов прошла.
- Повторная выкладка после добавления vibration-guard: **31 same, 1 changed** (`app.js`, 138 823 байта); временный бэкап перевыкладки удалён, официальный бэкап v216 не тронут.
- Новые S3-папки не создавались; старые папки не удалялись. `www.yoursanctuary.ru` и `app.yoursanctuary.ru` не затрагивались — выложен только корень бакета `digital-sanctuary`.
- `RAW_TEST_MODE = false`, `ENABLE_AMBIENCE = false`.

## 4. GitHub Pages

Коммит v217 отправлен в `origin/main`. `https://yoursanctuary.ru/` отвечает **200**; лендинг не менялся, его CTA по-прежнему ведёт на рабочее приложение.

## 5. Ограничения

- APK/AAB **не пересобирались**, `versionCode`/`versionName` не менялись, в RuStore ничего не загружалось.
- `player.js`, `audio.js`, `buffer.js`, `videos-unified.js` не изменялись.
- Свайпы, переходы, `SWIPE_TRANSITION_LOCK_MS`, предзагрузка, счётчик, логотип и типографика не менялись.
- Старые S3-папки и домены `www.`/`app.` не затрагивались.

## 6. Откат к v216

1. В Git: `git revert <коммит v217>` (или вернуть `app/` и `scripts/` содержимым `1d8cf35`), затем `git push origin main`.
2. Для S3 собрать v216 из истории:
   ```powershell
   git archive 1d8cf35 app | tar -x -C _rollback-v216
   python scripts/deploy_app.py --app-dir _rollback-v216/app --apply --backup-dir docs/deploy-before-rollback-2026-12-20
   ```
   При необходимости те же 6 объектов v216 лежат в `docs/deploy-before-v217-2026-12-20/objects/`.
3. После выкладки v216 клиенты получают `sw.js?v=216` и кеш `sanctuary-shell-v216`; старый кеш v217 удаляется штатной активацией service worker.
4. `docs/` и `.env`/`timeweb.env` в S3 не загружаются.
