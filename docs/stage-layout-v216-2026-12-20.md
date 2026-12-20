# Раскладка сцены и панели кнопок как в v211 — shell v216, 2026-12-20

- Исходная точка: `main`, HEAD `7597d63` (shell **v215**), S3 до выкладки отдавал v215.
- Основа раскладки: `app/index.html` и `app/style.css` коммита **`7d6cd56`** (v211) — DOM шапки и нижней панели, бренд, кнопка «Поделиться», счётчик, звуковая кнопка с эквалайзером и Fate-иконкой, кнопка паузы.
- HUD-коммит v212: **`335e125`** (`v212: refine cinematic HUD with original brand and three controls`). Он заменил блок HUD: бренд стал вертикальным знаком с надписью `YOURSANCTUARY`, кнопка «Поделиться» уехала в нижнюю панель, сама панель стала полноширинной сеткой из трёх равных колонок с крупными иконками, счётчик был удалён, звуковая кнопка получила новую иконку. Следующие коммиты `80db645`, `df97283` только подчищали остатки счётчика и проверок.
- Важное уточнение по расследованию: `#playerCurrent` и `#playerNext` и в v211, и в v214 уже были абсолютными слоями `position:absolute; inset:0; width:100%; height:100%; object-fit:cover` — в потоке они не лежали. «Разрез на две половины» на скриншоте давал **drag-follow**: текущий кадр уезжал вверх через `translate3d`, а следующий въезжал снизу (это было добавлено ещё в v211 и оставалось после v212–v215). HUD v212 лежал поверх этого разреза. В v216 drag-follow-трансформации и слой-превью убраны полностью: сцена во время жеста остаётся одним кадром, а переход делает плеер своим crossfade.
- Дополнительно к откату HUD введена блокировка нового свайпа на время анимации: `SWIPE_TRANSITION_LOCK_MS = 320`, lock ставится в `commitSwipe()` при реальной смене кадра. Свайп, начатый во время перехода, игнорируется; после окончания lock следующий осознанный свайп снова меняет ровно один кадр.

## 1. Что возвращено к v211

`app/index.html`:

- шапка: `<span class="stage-brand">Твое пространство</span>`, кнопка `#stageShareBtn` с подписью «Поделиться» вернулась в `.stage-top`;
- нижняя панель: кнопка звука с `.eq-bars` и `.stage-next-icon`, счётчик `#stageCounterCurrent` / `#stageCounterTotal`, кнопка паузы; кнопки «Поделиться» в панели больше нет;
- base64-знак `stage-brand-mark` и иконка `stage-sound-icon` удалены.

`app/style.css`:

- удалён весь добавленный в v212 HUD-блок (центрированная шапка, трёхколоночная сетка нижней панели, 48-пиксельные иконки, скрытие подписи share, стили `stage-brand-mark`/`stage-sound-*`);
- удалены правила drag-follow (`is-dragging`, `is-swipe-preview`);
- добавлен защитный блок v216: `.stage { width:100% }`, `#playerCurrent, #playerNext { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }`, `overflow:hidden` у контейнеров видео; у HUD и полос/строк `pointer-events:none`, у `#stageAudioBtn`, `#stageHoldHint`, `#stageShareBtn` — `pointer-events:auto; touch-action:none`;
- оставлены фото-фон `assets/main-bg.webp`, boot splash и его фон (v214).

`app/app.js`:

- вернулись обновления счётчика в `updateStageHud()` и привязки `stageCounterCurrent` / `stageCounterTotal`;
- удалён весь drag-follow-код (`dragFollow`, `paintSwipeDrag`, `beginSwipeCommit`, `scheduleSwipe*`, `swipePreviewFor`, `swipeResistance`, `returnSwipeDrag` и др.);
- сохранён intent-хинт (`noteSwipeIntent` → `player.intend`) — подготовка следующего кадра без визуального превью;
- добавлены `swipeTransitionLocked()` и `swipeLockUntil`; проверка стоит в `touchstart`, `mousedown` и `wheel`;
- свайп по-прежнему 42 px, один палец, без флика (v211-механика из v215).

Сохранено без изменений: фон-фото, boot splash, музыка по эпизодам, Journey/Stars mute-unmute, Fate `nextFateTrack`, share, Метрика, «Обратная связь». `brand-video.js` / `#brandVideo` не возвращались. `player.js`, `audio.js`, `buffer.js`, `videos-unified.js` не менялись.

## 2. Новые проверки

- `scripts/check_app.js`:
  - статические: `.stage` fixed/overflow hidden, `.stage-videos`/`.video-slots` absolute, `.player-video` и `#playerCurrent/#playerNext` absolute inset 0 cover; HUD/панель pointer-events; отсутствие drag-follow-классов и v212-сетки; бренд/шапка/счётчик/звук как в v211;
  - runtime: вертикальный драг не двигает и не раскладывает видео-слои; commit не оставляет transform/превью; свайп во время lock игнорируется; после lock следующий свайп даёт ровно +1 кадр; touchcancel оставляет слоты full-bleed; второй палец и флик по-прежнему отменяют/не проходят.
- `scripts/check_mobile_shell.js` (Chromium, 320×640 и 390×844, 4× CPU throttle, touch-эмуляция):
  - оба видео-слоя имеют `position:absolute`, `inset:0`, размер вьюпорта, `object-fit:cover`, `transform:none`; на этапе входа, частичного драга, после свайпа и после серии;
  - частичный драг и `touchcancel` не делят экран и не меняют кадр (`NO_SPLIT_DRAG_PASS`);
  - точка на пустой части нижней панели попадает в `#stage` (не в панель/кнопку), `pointer-events` панели `none`, кнопок `auto` (`PANEL_HIT_PASS`);
  - реальный свайп вверх/вниз: `01 → 02 → 01`; драг с каждой кнопки меняет кадр и возвращается; тапы по кнопкам работают;
  - серия быстрых свайпов во время анимации даёт ровно один переход, без наложения; после паузы следующий осознанный свайп даёт ещё ровно один (`RAPID_SWIPE_PASS`);
  - подпись share, `Fate` next-track, счётчик, фото-фон, отсутствие скролла, консоль без ошибок.

Результаты:

- `node scripts/check_app.js` — **OK 2013 checks**.
- `node scripts/check_app.js --online` — **OK 3168 checks** (первый прогон дал единичное ложное срабатывание аудио-теста `fate next`, не связанного с раскладкой; повторный прогон — OK).
- `node scripts/check_buffer.js` — **OK 30 checks**.
- `node scripts/check_mobile_shell.js` — **MOBILE_SHELL_OK**, 320×640 и 390×844.
- `node --check` для `app/*.js` и `scripts/check_*.js` — OK.

## 3. Версия и выкладка

- Версия синхронно поднята **v215 → v216**:
  - `app/sw.js`: `VERSION = '216'`, `sanctuary-shell-v216`, все `?v=216`;
  - `app/index.html`: все `?v=216`;
  - `app/manifest.json`: иконки `?v=216`;
  - `app/diagnostics.js`: `PANEL_VERSION = '216'`;
  - `app/app.js`: заголовок `(v216)`, регистрация `./sw.js?v=216`;
  - `scripts/check_app.js`: проверка синхронности версии обновлена на 216.
- S3: `python scripts/deploy_app.py --app-dir _tmp/deploy-v216/app --apply --backup-dir docs/deploy-before-v216-2026-12-20`.
  - план: 32 файла, 26 same, 6 changed (app.js, diagnostics.js, index.html, manifest.json, style.css, sw.js), 0 new;
  - staging-копия текстовых файлов приведена к LF (из-за `core.autocrlf=true`), чтобы не перевыкладывать неизменившиеся `player.js`, `audio.js`, `buffer.js`, `videos-unified.js` и шрифты;
  - бэкап 6 изменённых объектов v215: `docs/deploy-before-v216-2026-12-20/`;
  - `DEPLOY OK files 32 backed_up 6`, публичная проверка текстов прошла.
- Живой Chromium на `https://digital-sanctuary.website.twcstorage.ru/?route=journey` (новый профиль, 390×844, touch-эмуляция):
  - все 8 локальных скриптов `?v=216`; старых версий нет; фоновое фото `main-bg.webp?v=216` загружено (1672×941); ровно два `<video>`, `brand-video` отсутствует;
  - оба слоя full-bleed, transform none, страница не скроллится; share в шапке, счётчик на месте, панель `pointer-events:none`; `LIVE_LAYOUT_PASS`;
  - частичный драг и cancel не делят экран и не меняют кадр (`LIVE_NO_SPLIT_PASS`);
  - свайп вверх/вниз `01 ↔ 02`; share/audio/hold по тапу; консоль без ошибок;
  - service worker `sw.js?v=216` активен, страница под его контролем, кеш `sanctuary-shell-v216`.
- Локальная визуальная проверка Chromium (390×844): в шапке бренд слева и «Поделиться» справа, внизу звук слева, `01 / 20` по центру, пауза справа; во время частичного драга экран не делится (сравнение скриншотов до/во время/после).

GitHub Pages: коммит отправлен в `origin/main`; лендинг на `https://yoursanctuary.ru/` не менялся и отвечает 200.

## 4. Ограничения

- `player.js`, `audio.js`, `buffer.js`, `videos-unified.js` не изменялись.
- `RAW_TEST_MODE = false`, `ENABLE_AMBIENCE = false`.
- Старые S3-папки не удалялись; `www.yoursanctuary.ru` и `app.yoursanctuary.ru` не затрагивались — выложен только корень бакета `digital-sanctuary`.
- APK/AAB **не пересобирались**, `versionCode`/`versionName` не менялись, в RuStore ничего не загружалось.
