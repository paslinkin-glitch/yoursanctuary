# Поделиться, маршрутный звук и Fate-трек — 2026-12-20

- Стартовое состояние: `main`, HEAD `9bd0532`, в рабочем дереве shell **v210**, в `android-build/android/app/build.gradle` уже было `versionCode 1007` / `versionName "1.1"`. В RuStore ничего не загружалось.
- Пока шла работа, `origin/main` ушёл вперёд на `b5a126f` (Yandex Metrika, v210) и `77bb011` (ссылка «Обратная связь» в футере лендинга). Локальный коммит перебазирован поверх `origin/main`; изменения Metrika, свайп-целей и футера сохранены. Итоговый shell остался **v211**.
- Итог: shell **v211**, `versionCode 1007`, подпись тем же release-ключом (`ru.yoursanctuary.android`). S3: только корневые shell-файлы рабочего приложения; старые папки, `www.` и `app.` не затрагивались.

## 1. Кнопка «Поделиться»

- Новая кнопка `#stageShareBtn` в верхней панели плеера (`app/index.html`) с иконкой, подписью и `aria-label`; стили — в `app/style.css` (`.stage-share`, `.stage-share-note`).
- Тач и мышь по кнопке не всплывают в обработчики свайпов: у кнопки остановлены `touchstart`, `mousedown`, `click`; сама кнопка вне потока свайпа и не перекрывает центр сцены.
- `shareStage()` в `app/app.js`:
  - если доступен `navigator.share` — передаёт `title: 'Твое пространство'`, текст и канонический URL `https://yoursanctuary.ru/?app=1`;
  - если `navigator.share` недоступен, вернул ошибку или отмену — копирует тот же URL в буфер (`navigator.clipboard.writeText` с текстовым fallback через `execCommand('copy')`) и показывает короткое уведомление «Ссылка скопирована» (`#stageShareNote`, 2.2 с);
  - сторонних библиотек и внешних запросов нет.
- Действие не меняет маршрут, кадр и воспроизведение; в режиме истории (`is-story-active`) кнопка скрыта.

## 2. Кнопка звука по маршрутам

- Маршрут определяется текущим `state.route` в UI.
- **Journey / Stars** — прежнее поведение: `toggleMute()`, кнопка получает `is-muted`, `aria-pressed` и подписи «Выключить/Включить музыку».
- **Fate** — та же кнопка вызывает `SanctuaryAudio.nextFateTrack()`, не вызывает `setMuted` и не меняет `localStorage 'sanctuary.muted'`. Иконка эквалайзера заменяется на «следующий трек» (`.stage-next-icon`), подпись/`aria-label` — «Сменить музыку» / `next-track`. Клавиша `M` также следует правилу маршрута.
- В `app/audio.js` добавлен API `nextFateTrack()`: проверяет `activeRoute === 'fate'`, `stopped`, `muted`; внутри кроссфейда ставит переключение в очередь (`fateQueuedEnd`), вне его вызывает `advanceFateTrack(currentFateTrack)`, сохраняя подготовленного кандидата и 3.5-секундный dissolved-переход. `nextFateCandidate` не ломается.
- Сохранённая громкость/мьют не сбрасываются: кнопка Fate никогда не делает mute/unmute; при реально заглушённом движке API переключение не выполняет.

## 3. Музыка Journey / Stars

- Привязка к эпизодам уже была исправлена в v209; в этом раунде `audio.js` для сюжетных треков не менялся (кроме добавления `nextFateTrack`).
- 14 эпизодов (7 Journey + 7 Stars) в `audio-v2/music/story/`: `journey_01_vhod` … `journey_07_pogloshchenie`, `stars_01_probuzhdenie` … `stars_07_vozrozhdenie`; длительности 14/21 с.
- Карта: 1-2 / 3-5 / 6-8 / 9-11 / 12-14 / 15-17 / 18-20 для каждого маршрута.
- Сюжетные треки — нативные циклы; `playbackRate = 1`, `currentTime` не смещается, старые 140-секундные мастера и legacy-петли в Journey/Stars не запрашиваются. Проверки `scripts/check_app.js` (включая `--online`) подтверждают четырнадцать файлов, карту и отсутствие старых мастеров.
- `RAW_TEST_MODE=false`, `ENABLE_AMBIENCE=false` сохранены.

## 4. Версия, S3, сборка

- Версия shell поднята синхронно: v210 → **v211** в `app/sw.js`, `app/index.html` (`?v=`), `app/manifest.json`, `app/diagnostics.js` (`PANEL_VERSION`), `app/app.js` и проверке версии в `scripts/check_app.js`.
- S3: `python scripts/deploy_app.py --apply --backup-dir docs/deploy-before-2026-12-20`, затем после ребейза — `--backup-dir docs/deploy-before-2026-12-20-merge`.
  - Первый проход: 32 файла в корне приложения, 9 изменённых; второй: 32 файла, 6 изменённых (включая восстановленный после ребейза `app/privacy.html` с изменением из `origin/main`). Бэкапы — `docs/deploy-before-2026-12-20` и `docs/deploy-before-2026-12-20-merge`.
  - Удалений нет, другие префиксы/папки не затронуты; `www.yoursanctuary.ru` и `app.yoursanctuary.ru` не менялись.
  - Публичная проверка: `https://digital-sanctuary.website.twcstorage.ru/` отдаёт `?v=211`, `sw.js` — `VERSION = '211'`, `audio.js` содержит `nextFateTrack`, `index.html` — кнопку «Поделиться».
- AAB и APK собраны с `versionName="1.1"`, `versionCode=1007`, `applicationId ru.yoursanctuary.android`, тем же release-ключом:
  - `release/1.1-1007/YOURSANCTUARY-1.1-release.aab`
  - `release/1.1-1007/YOURSANCTUARY-1.1-release.apk`
  - SHA-256 сертификата подписи: `7f66cb6e5f6a59112c4d37270fee5f545878cdbc90afeb1da432df689922e608` (совпадает с прежней подписью).
  - SHA-256 AAB: `95dac39afde1747363d2f2b0d8a37ad4b9a19707d55ebfff47ac1a032123bdcf`.
  - SHA-256 APK: `1746c691dbf61d0cf881c1b18a1dba9ba272a1fc67b99275f0ca44ca28896bab`.
  - Внутри APK/AAB лежит shell v211 с кнопкой «Поделиться» и `nextFateTrack`.
- В RuStore сборка не загружалась.

## 5. Проверки

- `node scripts/check_app.js` — **OK 1995 checks**.
- `node scripts/check_app.js --online` — **OK 3150 checks** (включая онлайн-аудит 14 эпизодов и S3).
- `node scripts/check_mobile_shell.js` — **MOBILE_SHELL_OK** в Chromium 390×844 и 320×640 (4× CPU throttle, медиа-запросы удерживаются):
  - Journey: кнопка звука делает mute/unmute через движок, сохраняет состояние и подписи;
  - Stars: та же кнопка по-прежнему mute;
  - Fate: кнопка вызывает `nextFateTrack`, `setMuted` не вызывается, `sanctuary.muted` не меняется, видна иконка следующего трека;
  - «Поделиться»: системный share с `title/text/url`, отмена/ошибка — копирование ссылки и уведомление «Ссылка скопирована», отсутствие `navigator.share` — тот же fallback, успешный share не копирует;
  - кнопка не перекрывает бренд, горизонтального переполнения нет, свайп по центру по-прежнему меняет кадр; консоль без ошибок.
- `node scripts/check_buffer.js` — 30 checks OK; Python unit tests — 43 OK; `python -m py_compile` изменённых скриптов — OK.

## 6. Свайпы / видео

- В этом раунде `app/player.js`, `app/buffer.js`, `app/videos-unified.js` не редактировались.
- Механика свайпов/ленты/видео сохранена: существующие проверки drag-follow, mobile prewarm, back-swipe, stall recovery и Chromium-свайпы прошли. Новые элементы — только кнопка share и маршрутная подпись/иконка существующей кнопки звука; обработчики жестов сцены не менялись.
