# Чёрный кадр при loop и переходе между видео — 2026-12-19

- Репозиторий: `main`, HEAD `9bd0532` + рабочие изменения (постеры первого кадра и S3-аудит уже были в рабочем дереве до этого фикса).
- S3-миграция заголовков к этому дефекту не относится: жалоба была и до неё.
- Устройство/Playwright/DevTools недоступны, поэтому причина подтверждена по коду и существующим runtime-проверкам `scripts/check_app.js` (fake `<video>`), а не по замеру на iPhone.

## 1. Причина

### 1.1. Loop

В плеере не было нативного `loop`:

- `handOver()` принудительно ставил `target.loop = false` — [app/player.js:910](../app/player.js#L910).
- `finishClip()` при `currentTime >= duration - 0.05` вызывал `restartSameSlot()` — [app/player.js:1510](../app/player.js#L1510).
- `restartSameSlot()` в том же слоте делал `video.currentTime = 0.04; play()` — [app/player.js:1136](../app/player.js#L1136). `src` и `load()` не пересоздавались, то есть гипотеза «loop через смену источника» не подтвердилась.

Дополнительно сам повтор был задуман как видимое затемнение: `#videoLoopVeil` уводил кадр в `opacity: .85` за последние `0.45 s`, держал затемнение через seek и поднимал его на `playing`/`seeked` или по таймауту `450 ms` — [app/player.js:1043-1149](../app/player.js#L1043-L1149), [app/style.css:2294-2309](../app/style.css#L2294-L2309). На тёмном `--void` это и выглядит как чёрный экран примерно на секунду.

Неиспользуемая `loopIntoSecondSlot()` осталась в коде ([app/player.js:1158](../app/player.js#L1158)), но она заняла бы второй слот, в котором лежит prewarm следующего кадра.

### 1.2. Переход между кадрами

Плеер уже держал старый слот под новым (`is-outgoing` с `opacity: 1`) и ждал `readyState >= 2` + presented frame ([app/player.js:772](../app/player.js#L772), [app/player.js:1399](../app/player.js#L1399), [app/player.js:906](../app/player.js#L906)). Но у `.player-video` был непрозрачный фон:

```css
.player-video {
  background: var(--void);
}
```

— [app/style.css:139-152](../app/style.css#L139-L152).

В момент `handOver()` входящий слот получает `is-current` (`opacity: 1`, `z-index: 2`) над старым. Пока его собственный первый кадр не отрисован, элемент рисует свой фон `#161715` и перекрывает старый слот. То есть старый кадр не удалялся из DOM и не очищался через `src=""`, но визуально был закрыт чёрной подложкой нового слота. Это и есть чёрная вспышка при swap, особенно заметная при быстром темпе, когда кроссфейд на телефоне равен 0.

Poster к этой причине не относится: он ставится только первому кадру journey/stars ([app/app.js:1224](../app/app.js#L1224), [app/app.js:1593](../app/app.js#L1593)), а снимается при показе следующего кадра ([app/player.js:1969](../app/player.js#L1969)). Для уже играющего ролика он не является подложкой. Для Fate постера нет.

## 2. Проверка гипотез

| Гипотеза | Результат |
| --- | --- |
| Loop перезапускается через смену `src` / `load()` | **Нет**: тот же слот, `currentTime`, `play()`. |
| Старый слот очищается `src=""` / `removeAttribute` до нового кадра | **Нет**: слот не очищается. Но старый кадр закрывает непрозрачный CSS-фон входящего слота — это и есть наблюдаемый эффект. |
| Новый слот не успевает (prewarm не догоняет) | Код ждёт `readyState >= 2` и presented frame. Не основная причина; фон делал бы flash даже при успешном ожидании. |
| Poster снимается слишком рано | Для уже играющего кадра не влияет. Остаётся только узкий случай свайпа до первого кадра первого ролика; не трогал. |
| Loop не через атрибут `loop`, а ручной | **Да**, подтверждено кодом; это основная причина loop. |

## 3. Что изменено

1. **Прозрачная подложка входящего слота** — [app/style.css:148](../app/style.css#L148): `background: var(--void)` заменено на `background: transparent`. Тёмный фон остаётся у `.stage`, поэтому до первого кадра виден старый кадр (а при первом входе — тот же `--void`, что и раньше).
2. **Нативный `loop` для обычных роликов** — [app/player.js:1025](../app/player.js#L1025), [app/player.js:910](../app/player.js#L910). `nativeLoopFor(clip)` включает атрибут, когда это не `rawFate`, не `holdEnd` и `startAt === 0`. Ролики, которым нужен hold/ручной старт, остаются на прежнем механизме.
3. **При нативном loop нет ручного seek и veil** — [app/player.js:1510-1534](../app/player.js#L1510-L1534), [app/player.js:1043](../app/player.js#L1043):
   - `finishClip()` при `video.loop` только один раз сообщает `onLoop` за проход и не перематывает слот;
   - при незавершённом `pending` у конца ролика нативный loop не перематывается вручную;
   - `loopSeamAllowed()` не включает затемнение для нативного loop.
   - Ручной fallback и прежний veil сохранены для `loop = false` (holdEnd, raw/test, отключённый loop).
4. **Prewarm не изменён**: по-прежнему один свободный слот, `schedulePrewarm()`, `prewarm()` и мобильные ограничения не тронуты. Loop теперь не занимает второй слот и не требует повторной загрузки.
5. **Тесты** обновлены в [scripts/check_app.js](../scripts/check_app.js): нативный loop, отсутствие seek/veil при нём, fallback с veil, прозрачный фон `.player-video`, сохранение prewarm-слота. Дополнительно зафиксирован запрет перекрывать старый кадр непрозрачным фоном.

## 4. Изменение UX

Явно: в момент повтора обычного ролика больше **нет затемнения кадра до 85% и паузы на seek**. Ролик повторяется нативно, без чёрного провала. Это изменение восприятия: раньше петля была намеренно «с провалом в антрацит», теперь — бесшовный повтор. Для holdEnd/raw/ручного fallback затемнение осталось.

Нативный loop стартует с начала файла, а не с `0.04`; для клипов без `startAt` это не должно быть заметно.

## 5. Что осталось

- **Poster Fate** — не добавлен: в каталогах нет поля `poster`/`preview`, а генерировать кадр локально запрещено. Нужна облачная генерация (GitHub Actions) и поле в каталоге — отдельная задача.
- **Per-video постеры** — по той же причине; первый кадр journey/stars остаётся на route-постере.
- **`loopIntoSecondSlot()`** — остаётся мёртвым кодом; не используется и не должен использоваться, пока второй слот нужен prewarm.
- **`concept.md` и `AGENTS.md`** всё ещё описывают ручной loop/veil и второй слот для петли; их стоит синхронизировать с новым поведением отдельно (это приватные/владельческие документы, в этот фикс не включал).
- **Реальная проверка на iPhone** не выполнена: нет устройства. Нужна запись экрана и модель/версия iOS.

## 6. Как проверить на iPhone

1. Открыть `https://digital-sanctuary.website.twcstorage.ru/` (или `https://app.yoursanctuary.ru/`, когда домен live) в Safari. Для чистого прогона — приватная вкладка или удалить данные сайта.
2. Войти в **journey** и дать первому ролику доиграть до конца. Смотреть на момент повтора: не должно быть тёмного провала и чёрного кадра; ролик должен начаться заново с первой секунды.
3. Сделать 10–20 свайпов вверх, в том числе быстро (в пределах 300 мс) и за 0.5–1 с до конца текущего ролика. Смотреть: старый кадр остаётся до появления нового, чёрной вспышки нет, задержка не выросла.
4. Повторить то же на **stars** и **fate**. У fate первый кадр по-прежнему может начинаться с `--void` (постера нет); это не регрессия этого фикса.
5. Проверить prewarm: после спокойного свайпа следующий кадр должен появляться быстро; надпись «Настраиваем кадры...» — только при реальном stall дольше 2 с.
6. Повторить в установленной PWA (standalone) и в Safari. Записать модель iPhone, версию iOS, тип сети (Wi‑Fi/4G), маршрут и, если чёрный кадр остался, — экранную запись и точный момент (loop или переход, ключ клипа).

Если чёрный кадр сохранится, следующих данных будет достаточно для продолжения: модель/версия iOS, Safari или standalone, маршрут и ключ клипа, loop это или свайп, время до/после появления кадра, и запись экрана.

## 7. Проверки

```text
node scripts/check_app.js
  OK 1938 checks                       (до фикса было 1934)

node scripts/check_app.js --online
  OK 3093 checks (including the online media pass)

node --test scripts/stock/test/*.test.mjs
  tests 49, pass 49, fail 0

python -m unittest discover -s scripts/tests -p "test_*.py"
  Ran 39 tests ... OK

python video_pipeline.py --self-test
  SELF-TEST OK: 334 checks, 52 queries, 9 automated sources
  (ffmpeg/ffprobe отсутствуют в PATH — это ожидаемо для локальной машины; кодирование только в облаке)

node --check app/*.js scripts/check_app.js scripts/check_buffer.js scripts/check_cellular_video.js
  OK

python -m py_compile video_pipeline.py scripts/...
  OK
```

Системный `python` в PATH оказался Windows Store stub, поэтому Python-проверки запускались встроенным runtime Python. S3, CDN, перекодирование и схемы БД не менялись; публичные API `SanctuaryPlayer` сохранены.

## 8. Follow-up: Android, 2026-12-19 — на момент проверки фикс не был задеплоен

> **Статус: раздел 9 ниже фиксирует выполненную выкладку 2026-12-19.** Раздел 8 описывает состояние до неё.

Сообщение «на Android всё как было» объяснялось тем, что прод продолжал отдавать **v209 без фикса**, а не тем, что нативный loop не работает в Chrome Android.

Проверка прода 2026-12-19 (cache-busting + `Cache-Control: no-cache`):

- `https://digital-sanctuary.website.twcstorage.ru/player.js` — `target.loop = false`, `nativeLoopFor` отсутствует, `Last-Modified: 14 Dec 2026`.
- `https://digital-sanctuary.website.twcstorage.ru/style.css` — `.player-video { background: var(--void) }`, `Last-Modified: 16 Dec 2026`.
- `https://digital-sanctuary.website.twcstorage.ru/sw.js` — `VERSION = '209'`, `Last-Modified: 18 Dec 2026`.
- `/` — ссылки на `player.js?v=209`, `style.css?v=209`.

При этом в рабочем дереве уже были нужные строки: [app/player.js:910](../app/player.js#L910), [app/player.js:1025](../app/player.js#L1025), [app/player.js:1043-1045](../app/player.js#L1043-L1045), [app/style.css:148](../app/style.css#L148).

### 8.1. Деплой

- Автоматического деплоя `app/` в репозитории нет: workflows выполняют только проверки (`web-check.yml`, `media-ci.yml` и др.). `git push` и GitHub Pages не публикуют приложение — GitHub Pages исключает `app/` ([README.md:23-29](../README.md#L23-L29), [AGENTS.md:397-401](../AGENTS.md#L397-L401)).
- Выкладка ручная: содержимое `app/` → корень Timeweb (сейчас рабочий адрес `https://digital-sanctuary.website.twcstorage.ru/`; целевой поддомен `app.yoursanctuary.ru` пока не резолвится).
- Нужно выложить **весь** `app/`: `index.html`, `sw.js`, `player.js`, `style.css`, `app.js`, `manifest.json`, `diagnostics.js`, `audio.js`, `buffer.js`, `brand-video.js`, `videos-*.js`, шрифты и иконки. Частичная выкладка может оставить старую версию SW или несовместимый shell.
- S3/CDN/перекодирование в этом раунде не менялись; деплой на S3-хостинг из задачи исключён, его должен выполнить владелец.

### 8.2. Service worker и PWA-кэш

- [app/sw.js](../app/sw.js) кэширует shell, включая `player.js` и `style.css`, но HTML, скрипты и стили обслуживаются **network-first** с `cache: 'no-store'`; поэтому сам SW не удерживал старый `player.js` после обычного онлайн-запроса. Главная причина — старые файлы на хостинге.
- Безопасный bump выполнен: версия **209 → 210** в [index.html:86](../app/index.html#L86), [sw.js:4](../app/sw.js#L4), [app.js:3191](../app/app.js#L3191), [manifest.json:27](../app/manifest.json#L27), [diagnostics.js:5](../app/diagnostics.js#L5) и проверке версии в [scripts/check_app.js:930-937](../scripts/check_app.js#L930-L937). При следующем онлайн-визите после деплоя новый SW установит `sanctuary-shell-v210`, докачает shell с `cache: 'reload'`, активируется через `skipWaiting`, удалит старые `sanctuary-shell-*` и через `controllerchange` перезагрузит страницу, когда сессия не открыта. Офлайн-контракт сохранён: shell остаётся обязательным и версионированным.
- Для уже установленной PWA: после деплоя закрыть/переоткрыть приложение или выйти из видео на вход — тогда сработает перезагрузка по `controllerchange`. Если вкладка/PWA зависла, очистить данные сайта (см. 8.4).

### 8.3. Мобильные переопределения

- Отдельного Android-плеера нет: `player.js` один. `isMobileDevice()` меняет выбор 720p, prewarm и лимит кроссфейда, но не `loop`.
- В CSS нет отдельного мобильного `background` для `.player-video`; есть только общий блок [app/style.css:139-152](../app/style.css#L139-L152) и `prefers-reduced-motion` (там меняется только `transition-duration`).
- Нативный `loop` для H.264 MP4 поддерживается Chrome Android; на проде он до деплоя вообще не выставлялся, поэтому подтверждённого отказа нативного loop на Android нет.

### 8.4. Что сделать пользователю/владельцу

1. Закоммитить/сохранить текущие изменения и выложить всё содержимое `app/` на хостинг (после выкладки та же проверка должна показать `nativeLoopFor`, `target.loop = nativeLoopFor(currentClip)`, `background: transparent`, `VERSION = '210'`).
2. Android Chrome: открыть сайт заново (pull-to-refresh или закрыть вкладку и открыть снова). Обычно этого достаточно; asset-URL теперь `?v=210`.
3. Если старая версия осталась: Chrome → значок замка/настроек слева от адреса → **Настройки сайта** → **Хранилище/Удалить данные** (или ⋮ → Настройки → Настройки сайтов → Все сайты → `digital-sanctuary.website.twcstorage.ru` → Удалить данные). Затем открыть сайт заново.
4. Если используется установленная PWA: удалить/переустановить её из Chrome (или очистить хранилище приложения) после деплоя; приложение с `?debug=1` должно показать версию `v210`.
5. Если пользователь проверяет не Chrome, а установленный APK/Capacitor-приложение: оно содержит собственные старые `android-build/android/app/src/main/assets/public/player.js` (`target.loop = false`, [строка 900](../android-build/android/app/src/main/assets/public/player.js#L900)) и старый `style.css`. Веб-деплой его не обновит; нужна пересборка APK через `android-build/copy-www.js` и Capacitor, а не только выкладка сайта.

### 8.5. Проверка на Android

1. Открыть сайт в Chrome (лучше приватную вкладку или после очистки данных) и добавить `?debug=1` — в панели должна быть версия **v210**.
2. Войти в journey, дать ролику доиграть до конца: повтора с чёрным провалом быть не должно, нативный loop начинается без тёмного veil.
3. Сделать 10–20 свайпов, включая быстрый темп и свайп за 0,5–1 с до конца: старый кадр должен оставаться до появления нового, без чёрной вспышки.
4. Повторить на stars/fate, проверить prewarm (следующий кадр после спокойного свайпа появляется быстро).
5. Если вспышка сохраняется именно на v210 — записать модель, версию Chrome/Android, маршрут и ключ клипа, loop это или переход, и экранную запись. Тогда следующий минимальный кандидат — усилить gate перед `handOver` (ждать `playing` + два paint после него) или держать старый слот дольше; менять это без данных не нужно.

### 8.6. Проверки этого раунда

```text
node scripts/check_app.js
  OK 1938 checks

node scripts/check_app.js --online
  OK 3093 checks (including the online media pass)

node scripts/check_buffer.js
  OK 30 checks

node --check app/app.js app/sw.js app/diagnostics.js app/player.js scripts/check_app.js
  OK
```

После бампа функциональные проверки плеера не изменились; изменились только версии shell и проверка синхронности версии v210.

## 9. Выкладка 2026-12-19 — выполнена

### 9.1. Доступ

- В `timeweb.env` найдены `S3_ACCESS_KEY` и `S3_SECRET_KEY` (значения не выводились и не записывались в отчёт); в `.env` — только Cloudflare-переменные.
- Python `boto3` доступен. Endpoint — `https://s3.twcstorage.ru`, bucket — `digital-sanctuary`, region — `ru-1`.
- Отдельного deploy-workflow для `app/` нет; выкладка ручная. Для неё добавлен `scripts/deploy_app.py` (dry-run по умолчанию, `--apply`, бэкап, проверка, остановка на первой ошибке; ничего не удаляет).

### 9.2. Что выложено

Команда:

```text
python scripts/deploy_app.py --apply --backup-dir docs/deploy-before-2026-12-19
```

- Dry-run: 32 файла в `app/`, из них 8 изменённых (`app.js`, `diagnostics.js`, `index.html`, `manifest.json`, `player.js`, `style.css`, `sw.js`, `videos-unified.js`), 24 совпадали по MD5.
- Выложены все 32 файла в корень бакета с сохранением структуры `assets/` и `fonts/`. Лишние объекты не удалялись.
- Бэкап изменённых старых объектов: [docs/deploy-before-2026-12-19](../docs/deploy-before-2026-12-19) — 8 файлов + `manifest.json` (35 объектов в корне и app-ассетах). Это только старые версии изменённых файлов; неизменившиеся бинарные ассеты не скачивались.
- После загрузки `Content-Encoding` у всех 32 объектов приведён к `identity` (устранён побочный `aws-chunked`, который добавлял потоковый PUT). Три ранее существовавших лишних объекта в корне/`assets/` не трогались.
- S3-медиа `new_relise_v2/*`, CDN и перекодирование не затрагивались.

### 9.3. Проверка прода (GET с cache-busting и `Cache-Control: no-cache`)

| Файл | Ожидание | Факт | Результат |
| --- | --- | --- | --- |
| `player.js` | `nativeLoopFor` и `target.loop = nativeLoopFor(currentClip)` | обе строки присутствуют | **OK** |
| `style.css` | у `.player-video` `background: transparent` | `background: transparent`, без `var(--void)` | **OK** |
| `sw.js` | `VERSION = '210'` и `sanctuary-shell-v210` | `const VERSION = '210'`, shell v210 | **OK** |
| `index.html` | ссылки `player.js?v=210`, `style.css?v=210`, без `?v=209` | обе ссылки v210, `?v=209` отсутствует | **OK** |
| `player.js?v=209` | старый query тоже получает обновлённый объект | `nativeLoopFor` присутствует | **OK** |

Дополнительно: все 18 текстовых файлов shell совпали с локальными байт-в-байт после загрузки; HTTP-проверка прошла.

### 9.4. Что осталось пользователю

- На Android Chrome открыть сайт заново (или закрыть вкладку/переоткрыть PWA). Если старая версия всё ещё видна — очистить данные сайта в Chrome или переустановить PWA; `?debug=1` должен показать **v210**.
- Проверить loop и свайпы по чек-листу из 8.5.
- Если используется Capacitor/APK-приложение, оно содержит старые встроенные ассеты и веб-деплой его не обновляет: нужна пересборка APK.

### 9.5. Проверки

```text
node scripts/check_app.js
  OK 1938 checks

node scripts/check_app.js --online
  OK 3093 checks (including the online media pass)

python -m unittest discover -s scripts/tests -p "test_*.py"
  Ran 43 tests ... OK

python -m py_compile scripts/deploy_app.py scripts/tests/test_deploy_app.py
  OK
```

S3-проверка после выкладки: 32/32 загруженных объекта соответствуют локальным размеру, MD5, `Content-Type`, `Cache-Control`; `Content-Encoding` — `identity`. Публичная проверка текстовых файлов — 18/18.
