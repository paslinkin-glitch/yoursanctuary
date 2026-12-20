# Откат механики свайпов к v211 — shell v215, 2026-12-20

- Исходная точка: `main`, HEAD `c7f7180` (shell **v214**), S3 до выкладки отдавал v214.
- Основа механики свайпов: коммит **`7d6cd56`** (`feat(audio): add share action and Fate music switch (v211)`); у него в `app/sw.js` `VERSION = '211'`, `sanctuary-shell-v211` и `?v=211` в `app/index.html`. Коммит `2f71dd6` — только документация того же v211.
- Остальное из v212–v214 сохранено: HUD с брендом и тремя контролами, фон-фотография `assets/main-bg.webp`, boot splash, музыка по эпизодам, share, Fate-переключатель трека, Метрика и «Обратная связь». `brand-video.js` / `#brandVideo` не возвращались.
- `player.js`, `audio.js`, `buffer.js`, `videos-unified.js`, `style.css` не изменялись. `RAW_TEST_MODE = false`, `ENABLE_AMBIENCE = false`.

## 1. Что взято из v211

Из `app/app.js` коммита `7d6cd56` перенесена именно логика касаний/свайпов:

- один палец на жест: при `event.touches.length !== 1` в `touchstart` указатель сбрасывается, hold завершается; в `touchmove` используется `event.touches[0]` и проверка `event.touches.length !== 1 || touch.identifier !== state.pointer.id`;
- `touchend` берёт `event.changedTouches[0]`, сверяет `identifier` и при несовпадении отменяет intent, сбрасывает указатель и возвращает drag;
- `touchcancel` безусловно сбрасывает указатель, hold и drag;
- порог свайпа ровно прежний: `!state.paused && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE_MIN` (`SWIPE_MIN = 42`);
- убраны привнесённые в v214 `SWIPE_FLICK_MIN` / `SWIPE_FLICK_MAX_MS` / `SWIPE_FLICK_SPEED`, функции `findTouch()` и `swipeReached()`; короткий быстрый флик меньше 42 px снова не меняет кадр;
- `touchend` и `mouseup`/`mousedown` работают по той же v211-логике; drag-follow, `commitSwipe()`, `beginSwipeCommit()`, `scheduleSwipeCleanup()` и `noteSwipeIntent()` остались без изменений.

## 2. Как совмещено с текущим HUD v212–v214

Из v213 сохранено минимально необходимое, чтобы текущие кнопки работали по тапу и не блокировали свайп:

- удалены `stopPropagation()`-обработчики `touchstart`/`mousedown` у `#stageAudioBtn`, `#stageShareBtn`, `#stageHoldHint` — остались только `click`;
- `isStageControlTarget()` помечает старт драга на кнопке (`pointer.control`), такой драг идёт в сцену, но не запускает `beginHold()`;
- после свайпа с кнопки ставится `swallowControlClick`, синтетический `click` гасится через `consumeControlSwipeClick()`; обычный тап по кнопке продолжает работать;
- тап по кнопке не переключает меню сцены и не запрашивает fullscreen;
- в `style.css` осталось `touch-action: none` для `.stage-audio`, `.stage-hold-hint`, `.stage-share` (v213), чтобы вертикальный жест с кнопки доходил до сцены. Остальные связанные CSS-правила (`touch-action`, `overscroll-behavior`, `user-select`, блокировка скролла) в v211 и v214 уже совпадали и не менялись.

Поведение кнопок сохранено: «Поделиться» (share / clipboard fallback), звук в Journey и Stars (mute/unmute), звук в Fate (`nextFateTrack`, mute не меняется), удержание/пауза.

## 3. Проверки

- `node scripts/check_app.js` — **OK 2008 checks**.
  - обновлены статические проверки: v211-механика одного пальца и порог 42 px, отсутствие `findTouch`/`SWIPE_FLICK`/`swipeReached`;
  - runtime-проверки: второй палец отменяет активный свайп, чистый свайп после мультитача работает, короткий флик 32 px остаётся на кадре;
  - сохранены runtime-проверки drag-follow, управления с кнопок, swallow-click, порога и touchcancel.
- `node scripts/check_app.js --online` — **OK 3163 checks** (включая онлайн-медиа).
- `node scripts/check_mobile_shell.js` — **MOBILE_SHELL_OK**, Chromium, 320×640 и 390×844, 4× CPU throttle, touch-эмуляция, медиа-запросы удерживаются:
  - свайп вверх/вниз по центру: `01 → 02 → 01`;
  - свайп с каждой из кнопок audio/hold/share меняет кадр и возвращается обратным свайпом;
  - свайп с пустой части нижней панели меняет кадр;
  - короткий флик 38 px не меняет кадр (`FLICK_IGNORED_PASS`);
  - три быстрых свайпа подряд: `p02-01 → p02-02 → p02-03 → p02-04` (`RAPID_SWIPE_PASS`);
  - тапы по кнопкам: mute/unmute, пауза/продолжение, share; кадр не меняется;
  - фон-фото загружается, страница не скроллится, консоль без ошибок.
- `node --check app/*.js scripts/check_app.js scripts/check_mobile_shell.js` — OK.
- `node scripts/check_buffer.js` — OK 30 checks.

## 4. Версия и выкладка

- Версия синхронно поднята **v214 → v215**:
  - `app/sw.js`: `VERSION = '215'`, `sanctuary-shell-v215`, все `?v=215`;
  - `app/index.html`: все `?v=215`;
  - `app/manifest.json`: иконки `?v=215`;
  - `app/diagnostics.js`: `PANEL_VERSION = '215'`;
  - `app/app.js`: заголовок `(v215)`, регистрация `./sw.js?v=215`;
  - `scripts/check_app.js`: проверка синхронности версии обновлена на 215.
- S3: `python scripts/deploy_app.py --app-dir _tmp/deploy-v215/app --apply --backup-dir docs/deploy-before-v215-2026-12-20`.
  - план: 32 файла, 27 same, 5 changed (app.js, diagnostics.js, index.html, manifest.json, sw.js), 0 new;
  - локальные копии одних и тех же файлов из-за `core.autocrlf=true` лежали с CRLF; для выкладки использована staging-копия с приведением текстовых файлов к LF, поэтому неизменившиеся `player.js`, `audio.js`, `buffer.js`, `videos-unified.js`, `style.css`, шрифты и медиа не перевыкладывались как «изменённые»;
  - бэкап 5 изменённых объектов v214: `docs/deploy-before-v215-2026-12-20/`;
  - публичная проверка текстовых файлов прошла (script: `public verification OK`).
- Проверка живого S3 (`https://digital-sanctuary.website.twcstorage.ru/`):
  - `sw.js` — `sanctuary-shell-v215`, `index.html` — 14 вхождений `?v=215` и ни одного `?v=214`, `manifest.json` — `?v=215`, `diagnostics.js` — `PANEL_VERSION = '215'`;
  - `assets/main-bg.webp` — 200, `image/webp`, 324 026 Б.
- Живой Chromium (новый профиль, 390×844, touch-эмуляция) на S3:
  - все 8 локальных скриптов с `?v=215`, старых версий нет; ровно два `<video>`, `#brandVideo`/`brand-video.js` отсутствуют; фон-фото загружено (1672×941), `.entry-bg` указывает на `main-bg.webp`, страница не скроллится;
  - свайп вверх: `СЦЕНА 01 → СЦЕНА 02`, свайп вниз: `02 → 01`;
  - тап «Поделиться» открывает share и не меняет кадр; тап звука переключает mute и возвращает; тап паузы ставит/снимает паузу; кадр не меняется;
  - service worker активен (`sw.js?v=215`), страница под его контролем, кеш один — `sanctuary-shell-v215`; консоль без ошибок.
- `check_app.js --online` и staging-проверки прошли до выкладки; живая проверка S3 — после.

## 5. Ограничения

- `player.js`, `audio.js`, `buffer.js`, `videos-unified.js` не изменялись; видеолента и плеер не ломались.
- `RAW_TEST_MODE = false`, `ENABLE_AMBIENCE = false`.
- Старые S3-папки не удалялись; `www.yoursanctuary.ru` и `app.yoursanctuary.ru` не затрагивались — выложен только корень бакета `digital-sanctuary`.
- APK/AAB **не пересобирались**, `versionCode`/`versionName` не менялись, в RuStore ничего не загружалось.
