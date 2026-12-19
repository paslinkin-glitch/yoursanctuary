# Аудит загрузки видео / медиа-приёма — Yoursanctuary

- Дата: 2026-12-19 (Europe/Moscow).
- Репозиторий: `https://github.com/paslinkin-glitch/yoursanctuary`, ветка `main`, HEAD `9bd0532` + незакоммиченные изменения рабочего дерева.
- Роль: аудит проводился как QA/backend/frontend-проверка цепочки «вход → валидация → сохранение → обработка → воспроизведение».
- **Главный вывод:** пользовательской загрузки видео (UI/API) в репозитории нет. Проверена фактическая цепочка автоматического медиа-приёма и воспроизведения: поиск стока → скачивание → проверка контейнера/метаданных → FFmpeg → S3 → каталоги → `<video>` в PWA.

## 1. Краткое описание текущей реализации загрузки

### 1.1. Что отсутствует

- В `app/` нет формы, `<input type="file">`, `FormData`, запросов загрузки или серверного API: поиск по `type="file"`, `<form>`, `FormData`, `upload`, `/api/` не даёт совпадений; единственные `fetch` — в service worker [app/sw.js](../app/sw.js).
- Приложение статическое: [app/manifest.json](../app/manifest.json), [app/index.html](../app/index.html), [app/player.js](../app/player.js). Видео уже лежат в S3, а каталоги содержат готовые URL: [app/videos-pexels.js:1](../app/videos-pexels.js#L1), [app/videos-data.js:1](../app/videos-data.js#L1), [app/videos-unified.js:90](../app/videos-unified.js#L90), [app/videos-unified.js:545](../app/videos-unified.js#L545).
- Нет пользовательской авторизации, ролей, прогресса загрузки, перезаписи пользователем и очереди. Это соответствует продуктовому контракту (закрытая PWA без аккаунтов), см. `AGENTS.md`.

### 1.2. Фактическая цепочка «загрузки» медиа в проект

| Шаг | Код | Что делает |
| --- | --- | --- |
| 1. Поиск источников | [scripts/stock/cli.mjs:10-26](../scripts/stock/cli.mjs#L10-L26), [scripts/stock/src/search.mjs](../scripts/stock/src/search.mjs) | CLI `search` по 7 стоковым провайдерам; проверяет лицензию, AI-сигналы, preview, разрешение, портрет, длительность и размер по метаданным. Скачивания в CLI нет; интеграция growth-бота использует только `search --json` ([docs/stock-sources.md:217-236](../docs/stock-sources.md#L217-L236)). |
| 2. Скачивание и валидация (Python, cloud-only) | [video_pipeline.py:1223](../video_pipeline.py#L1223) `download_file`; [scripts/build_catalog.py:1048](../scripts/build_catalog.py#L1048) `download`; [scripts/import_pexels.py:679](../scripts/import_pexels.py#L679) `stream_download` | Размерный потолок (300 МБ / 2 ГБ / 2.6 ГБ), `.part`, проверка Content-Type, `Content-Length`, размера, сигнатуры контейнера; затем `ffprobe`, проверка видеодорожки и параметров. |
| 3. Обработка | [video_pipeline.py:957](../video_pipeline.py#L957) `encode_clip`, [scripts/build_catalog.py:1103](../scripts/build_catalog.py#L1103) `encode_720`, [scripts/import_pexels.py:773](../scripts/import_pexels.py#L773) | FFmpeg только в GitHub Actions: 1080×1920, H.264, без звука, faststart и т. п.; локальная обработка запрещена контрактом. |
| 4. Сохранение | [scripts/build_catalog.py:1215-1221](../scripts/build_catalog.py#L1215-L1221), [scripts/import_pexels.py:847-853](../scripts/import_pexels.py#L847-L853), [video_pipeline.py:1070-1083](../video_pipeline.py#L1070-L1083), [scripts/adaptive_video.py:227-233](../scripts/adaptive_video.py#L227-L233) | Timeweb S3, `ContentType: video/mp4`, `CacheControl: public, max-age=31536000, immutable`, `ContentEncoding: identity`; публичный ACL для медиа. |
| 5. Каталоги | [scripts/build_catalog.py:1693-1697](../scripts/build_catalog.py#L1693-L1697), [scripts/import_pexels.py:958-959](../scripts/import_pexels.py#L958-L959) | Каталоги `videos*.js/json` перезаписываются только после сборки; URL указывают на S3. |
| 6. Воспроизведение | [app/player.js:602](../app/player.js#L602) (назначение `src`), [app/sw.js:114-117](../app/sw.js#L114-L117) (Range и медиа не кешируются), [app/audio.js:1092](../app/audio.js#L1092) (`crossOrigin=anonymous`) | `<video>` грузит S3 напрямую; service worker пропускает медиа-запросы и Range. CORS на S3: `Access-Control-Allow-Origin: *`. |

Публичных HTTP-эндпоинтов загрузки/API в репозитории нет. «Сервер» в обычном смысле — только GitHub Actions и S3.

### 1.3. Границы проверки

- Проверка выполнялась **без локальной обработки медиа** (ffmpeg/ffprobe не запускались, медиа не скачивалось): это прямой запрет `AGENTS.md`. Все проверки загрузчиков — офлайн-юнит-тесты с подменённым HTTP; метаданные живых файлов проверены HEAD/Range-запросами к S3.
- Реальный production-прогон (`workflow_dispatch` → скачивание → FFmpeg → S3) в этом окружении **не запускался**: нет доступа к секретам и это запрещено условиями задачи/контракта. Он отмечен как BLOCKED.

## 2. Матрица проверок

Легенда: **OK** — проверено и соответствует ожиданию; **FAIL** — дефект найден и (если не указано иное) воспроизводится; **BLOCKED** — нельзя выполнить в этом окружении; **N/A** — сценария/функции нет в системе.

| Сценарий | Ожидание | Факт | Статус | Доказательство |
| --- | --- | --- | --- | --- |
| Успешная загрузка валидного видео (mp4, webm, mov; mkv/avi — при поддержке) | Приём, валидация, сохранение, появление в плеере | Пользовательской загрузки нет. Автоматические загрузчики принимают контейнеры ISO BMFF (mp4/mov/m4v), EBML (webm/mkv), Ogg, AVI, MPEG-PS; финально проверяют через ffprobe | N/A (UI/API); OK (код загрузчиков) | `grep` по `app/` — нет `type="file"`, `FormData`, `upload`; тесты `scripts/stock/test/download.test.mjs`, `scripts/tests/test_media_downloads.py` |
| Прогресс загрузки, завершение, появление в списке/плеере | Прогресс и завершение в UI | UI-загрузки нет; каталоги статические, «появление» = presence URL в каталоге и S3 | N/A | [app/videos-pexels.js:1](../app/videos-pexels.js#L1); `node scripts/check_app.js` — OK 1931; `--online` — OK 3086 |
| Воспроизведение: доступность, MIME, Range, CORS | 200, `video/mp4`, поддержка Range, CORS для приложения | S3 отдаёт 200/`video/mp4`, `Accept-Ranges: bytes`, на `Range: bytes=0-1` — 206, CORS `*` | OK | `curl -I` и `curl -r 0-1` для `px-01-28716851-720.mp4` и `sc-01-720.mp4`; `node scripts/check_app.js --online` — OK 3086 |
| Воспроизведение: реальное декодирование на устройстве | Кадр воспроизводится, звук синхронизирован | В этом окружении браузер/устройство недоступны; локальный Chromium/Playwright запрещён | BLOCKED | Нужна ручная проверка на iOS Safari/Chrome; серверная часть проверена |
| Извлечение метаданных (длительность, разрешение, кодек) | Метаданные из ffprobe, отказ при отсутствии видеодорожки | Парсеры `parseFfprobe`/`ffprobe` проверены на фикстурах, включая rotation и audio-only; реальный ffprobe локально не запускался | OK (юнит); BLOCKED (живой файл) | `scripts/stock/test/core.test.mjs`; `scripts/tests/test_media_downloads.py` (audio-only → `no video stream`); [video_pipeline.py:873](../video_pipeline.py#L873), [scripts/build_catalog.py:1008](../scripts/build_catalog.py#L1008) |
| Превью/постер для видео | Генерация или согласованный постер | Отдельного постера для стоковых видео нет; приложение использует готовые обложки входа/брендинга, не постеры видео | N/A | `AGENTS.md`; в каталогах видео URL без `poster` |
| Несколько файлов / конкурентные загрузки | Нет гонок, потерь и перезаписи | Для `downloadMedia` гонка исправлена (атомарная публикация без перезаписи), есть тест. В `video_pipeline.py` при `max_concurrent_downloads=2` остаётся гонка проверки/записи `state["hashes"]` | FAIL (Python, низкий) | `download.test.mjs` — `two concurrent downloads...`; [video_pipeline.py:1356-1359](../video_pipeline.py#L1356-L1359) и [video_pipeline.py:1646-1670](../video_pipeline.py#L1646-L1670) |
| Повторная загрузка / перезапись | Явная перезапись, без неожиданного затирания | `downloadMedia` без `overwrite` не затирает (тест), с `overwrite` — заменяет; S3-ключи детерминированы и перезаписываются при повторе; live-прогон не выполнялся | OK (юнит/код); BLOCKED (live S3) | `download.test.mjs` — `refuses an existing destination...`; [scripts/build_catalog.py:1694-1695](../scripts/build_catalog.py#L1694-L1695) |
| Неверный формат: txt/jpg/pdf под видом .mp4; подмена MIME | Отказ до сохранения | Проверка Content-Type (html/json/text) + сигнатура контейнера; HTML с `ftyp` в теле отклоняется; тесты | OK | `scripts/tests/test_media_downloads.py`; `scripts/stock/test/download.test.mjs` |
| Проверка по magic bytes, а не только расширению/MIME | Сигнатура проверяется | Введена единая проверка с якорными сигнатурами: ISO BMFF на offset 4, EBML, Ogg, RIFF/AVI, MPEG-PS; раньше был поиск подстроки (или отсутствовала) | OK (исправлено) | [scripts/video_signature.py:13](../scripts/video_signature.py#L13); [scripts/stock/src/download.mjs:51](../scripts/stock/src/download.mjs#L51); тесты |
| Превышение размера: ровно лимит и лимит+1 | Лимит принимается, +1 отклоняется | `downloadMedia`: ровно `maxBytes` — OK, `maxBytes - 1` — отказ (тест); Python-загрузчики используют строгие `>` и проверку Content-Length/потока | OK | `download.test.mjs` — `accepts the exact size ceiling and rejects one byte over it`; [video_pipeline.py:1244-1257](../video_pipeline.py#L1244-L1257) |
| Пустой файл (0 байт) | Отказ | `downloadMedia` — «downloaded file is empty»; Python — минимальный порог `min_file_bytes`/300 000/200 000 | OK | `download.test.mjs` — `rejects an empty body`; [config.json](../config.json) `download.min_file_bytes`; [scripts/build_catalog.py:1075-1077](../scripts/build_catalog.py#L1075-L1077) |
| Битый/обрезанный видеофайл | Отказ при несоответствии длине/контейнеру | Все три Python-загрузчика теперь сверяют `Content-Length` с записанным (кроме сжатых ответов), проверяют сигнатуру; `downloadMedia` тоже; тесты | OK (исправлено) | [scripts/build_catalog.py:1077-1082](../scripts/build_catalog.py#L1077-L1082); [scripts/import_pexels.py:717-724](../scripts/import_pexels.py#L717-L724); [video_pipeline.py:1259-1267](../video_pipeline.py#L1259-L1267); тесты |
| Файл без видеодорожки (только аудио) | Отказ | `ffprobe`-обёртки всех трёх скриптов бросают «no video stream»; проверено на подменённом JSON | OK (юнит) | `scripts/tests/test_media_downloads.py` — три теста `audio_only...` |
| Спецсимволы, кириллица, пробелы, эмодзи в имени | Безопасное имя, без выхода из каталога | `safeName` нормализует/заменяет на ASCII, имя ограничено 180 байтами; тест с `../../etc/passwd`, «Лес 🌲 clip», длинным id | OK (исправлено) | [scripts/stock/src/download.mjs:21-44](../scripts/stock/src/download.mjs#L21-L44); `download.test.mjs` |
| Очень длинное имя файла | Не падать по ENAMETOOLONG | Имя обрезается до 180 байт, `.part` — до ~198; тест | OK (исправлено) | `download.test.mjs`; [scripts/stock/src/download.mjs:18](../scripts/stock/src/download.mjs#L18) |
| Path traversal в имени | Файл не выходит за `destDir` | `safeName` убирает `/`, `\`; путь проверяется тестом; Python S3-ключи строятся из uid/slug, не из имени пользователя | OK | `download.test.mjs` — traversal; [video_pipeline.py:112-118](../video_pipeline.py#L112-L118) |
| Загрузка без авторизации / с чужими правами | Отказ | Пользовательской загрузки и авторизации нет; приложение публичное по контракту; скрипты используют секреты GitHub Actions и не печатают их | N/A | `AGENTS.md`; `grep` по `app/`; [.github/workflows/video_pipeline.yml:108-118](../.github/workflows/video_pipeline.yml#L108-L118) |
| XSS через имя файла и метаданные | Нет исполнения | Имена пользовательских файлов нигде не выводятся; заголовки/подписи каталогов вставляются через `textContent`; `innerHTML` только очищается | N/A (нет upload); OK (код) | [app/app.js:1579](../app/app.js#L1579), [app/app.js:651](../app/app.js#L651), `grep innerHTML app/` |
| SSRF, если есть загрузка по URL | Только https, без внутренних адресов | Введены https-only и ручные редиректы для JS и https-only redirect handler для Python; **но нет allowlist хостов и проверки частных IP/DNS-rebinding**; источники URL — доверенные API провайдеров, не пользователь | OK (схема/редиректы); риск остаётся | [scripts/stock/src/guard.mjs](../scripts/stock/src/guard.mjs); [scripts/https_fetch.py:14-39](../scripts/https_fetch.py#L14-L39); тесты `HttpsRedirectTests` |
| Ограничение размера на сервере, а не только на клиенте | Серверный потолок | В облачных загрузчиках — проверка Content-Length и потока; в браузере ограничения нет, т. к. загрузки нет | N/A (UI); OK (скрипты) | [video_pipeline.py:1244-1257](../video_pipeline.py#L1244-L1257); `scripts/stock/test/download.test.mjs` |
| Загруженный файл не исполняется и не отдаётся с опасным Content-Type | Только видео-MIME | S3-выгрузка принудительно задаёт `video/mp4` для роликов; оригиналы в `video_pipeline` — по белому списку расширений; HTML/JSON отклоняются. На ряде существующих S3-объектов есть `Content-Encoding: aws-chunked` — см. риски | OK (код); риск (заголовок) | [scripts/build_catalog.py:1218-1220](../scripts/build_catalog.py#L1218-L1220); [scripts/import_pexels.py:850-852](../scripts/import_pexels.py#L850-L852); `curl -I` |
| Обрыв соединения / таймаут при большой загрузке | Ошибка, очистка, повтор | JS: таймаут 15 мин по умолчанию + очистка `.part`; Python: таймауты, повторы, очистка `.part`; тесты на сетевую ошибку/обрыв; большой реальный поток не проверялся | OK (юнит); BLOCKED (нагрузка) | [scripts/stock/src/download.mjs:19](../scripts/stock/src/download.mjs#L19), [scripts/stock/test/download.test.mjs](../scripts/stock/test/download.test.mjs) — `network request fails`; [scripts/tests/test_media_downloads.py](../scripts/tests/test_media_downloads.py) — `network_failure...` |
| Недоступный storage: ошибка, ретрай, очистка | Понятная ошибка, ретрай, отсутствие мусора | boto3-клиенты настроены с `retries max_attempts=5…8`; ошибка записи помечается `STORAGE_FAILED`; живого отказа S3 не проверялось. Оригинал, уже загруженный до падения второй загрузки, остаётся в S3 | BLOCKED (live) + FAIL (частичные объекты) | [video_pipeline.py:1070-1083](../video_pipeline.py#L1070-L1083), [video_pipeline.py:1401-1410](../video_pipeline.py#L1401-L1410), [scripts/build_catalog.py:1693-1697](../scripts/build_catalog.py#L1693-L1697) |
| Нет «осиротевших» файлов при ошибке валидации/сохранения | Не остаётся `.part` и частичных объектов | `.part` очищается (тесты). В S3 при частичной загрузке пары файлов возможны «осиротевшие» ключи (см. выше) | FAIL (S3, низкий/средний) | `scripts/tests/test_media_downloads.py`; `download.test.mjs`; код upload-циклов |
| Идемпотентность / повтор при ретраях | Повтор не создаёт дублей | Ключи S3 детерминированы; `build_catalog` перезаписывает; `video_pipeline` хранит `state` и `hashes`/`urls`; гонка hash-check при 2 потоках остаётся | FAIL (низкий) | [video_pipeline.py:1356-1359](../video_pipeline.py#L1356-L1359), [video_pipeline.py:1646-1670](../video_pipeline.py#L1646-L1670) |
| Соответствие каталога реальным размерам | `size`/`size720` совпадают с S3 | До исправления `stars-01` давал 2 FAIL из 3086; после исправления — 3086 OK | OK (исправлено) | До: `FAILED 2 of 3086 ... 1916243 / 433299`, `4814527 / 762133`; после: `OK 3086 checks`; [app/videos-unified.js:552-553](../app/videos-unified.js#L552-L553) |

## 3. Баги

### B1. Устаревшие размеры `stars-01` в каталоге (исправлено)
- **Severity:** Low (метаданные; на воспроизведение не влияет, но ломает онлайн-аудит и может влиять на внешние расчёты).
- **Шаги:** `node scripts/check_app.js --online`.
- **Ожидалось:** все проверки размеров проходят.
- **Фактически:** `FAILED 2 of 3086`: `stars 720 stars-01 size matches — 1916243 / 433299`, `stars 1080 stars-01 size matches — 4814527 / 762133`.
- **Исправление:** [app/videos-unified.js:553](../app/videos-unified.js#L553) — `[762133, 433299]` → `[4814527, 1916243]`. После: `OK 3086 checks`.

### B2. `scripts/build_catalog.py`: `.part` оставался при сетевой ошибке; не было Content-Type/магии/проверки обрыва (исправлено)
- **Severity:** Medium.
- **Шаги:** прервать чтение ответа после начала загрузки или получить `200 text/html`/`application/json`/`text/plain`.
- **Ожидалось:** ошибка, удаление `.part`, файл не публикуется.
- **Фактически:** в старой версии `download()` не было `try/except`, `.part` мог остаться; проверялся только размер, без сигнатуры контейнера и сверки `Content-Length` с записанным.
- **Исправление:** [scripts/build_catalog.py:1048-1087](../scripts/build_catalog.py#L1048-L1087) — `try/except` с `part.unlink`, проверка Content-Type, `Content-Length`, сигнатуры; тесты `BuildCatalogDownloadTests`.

### B3. `scripts/import_pexels.py`: обрезанная загрузка и `ftyp` в произвольном месте считались валидными (исправлено)
- **Severity:** Medium (риск публикации неполного видео в S3).
- **Шаги:** отдать ответ с `Content-Length` больше фактического тела (≥300 КБ), либо текст с вхождением `ftyp` в первых 64 байтах.
- **Ожидалось:** отказ.
- **Фактически:** проверка была `b"ftyp" not in head` (поиск подстроки) и отсутствовала сверка `Content-Length`.
- **Исправление:** [scripts/import_pexels.py:679-726](../scripts/import_pexels.py#L679-L726) — якорная сигнатура, сверка длины, только https; тесты `ImportPexelsDownloadTests`.

### B4. `video_pipeline.py`: сигнатура искалась подстрокой в первых 4096 байтах (исправлено)
- **Severity:** Low/Medium.
- **Шаги:** файл, начинающийся с произвольного текста, с `ftyp`/`OggS` в первых 4096 байтах.
- **Ожидалось:** отказ «not a known video container».
- **Фактически:** `any(magic in head ...)` — подстрочное совпадение; ложное принятие.
- **Исправление:** [video_pipeline.py:1265](../video_pipeline.py#L1265) + [scripts/video_signature.py:13](../scripts/video_signature.py#L13); тест `ftyp_inside_text...`.

### B5. `scripts/stock/src/download.mjs`: отсутствовали защита редиректов, проверка контейнера, таймаут, атомарная публикация и лимит имени (исправлено)
- **Severity:** Medium (SSRF/понижение схемы, публикация не-видео, гонки, ENAMETOOLONG — для будущей очереди; сейчас `downloadMedia` в CLI не подключён).
- **Шаги:** https-URL, отвечающий 302 на `http://...`; 200 с HTML и MIME `video/mp4`; два параллельных вызова с одним именем; id длиной 500+; id `../../etc/passwd`.
- **Ожидалось:** редирект отклоняется; не-видео отклоняется; без `overwrite` второй вызов не затирает; имя ограничено; файл внутри `destDir`.
- **Фактически (до правок):** `fetch(..., redirect: 'follow')`; проверка сигнатуры только через необязательный `verify`; гонка `stat` → `rename`; имя без ограничения длины.
- **Исправление:** [scripts/stock/src/download.mjs](../scripts/stock/src/download.mjs), [scripts/stock/src/guard.mjs](../scripts/stock/src/guard.mjs): ручные https-редиректы, якорная сигнатура, timeout 15 мин, `link()`/`COPYFILE_EXCL` для no-clobber, лимит 180 байт, очистка `.part`; тесты в `download.test.mjs`.

### B6. Python-загрузчики допускали http/ftp и понижение схемы на редиректе (исправлено)
- **Severity:** Medium (SSRF/утечка запросов; источники URL — метаданные провайдеров, не пользователь).
- **Шаги:** `http://...` в `file_url`/`candidate`; https-URL с 302 на `http://`/`ftp://`.
- **Ожидалось:** только https.
- **Фактически:** `urllib.request.urlopen` по умолчанию следует 301/302 на http/https/ftp; `video_pipeline` не проверял схему `file_url`; `import_pexels.add_candidate` принимал `http`.
- **Исправление:** [scripts/https_fetch.py](../scripts/https_fetch.py) (https-only redirect handler + `require_https`), [video_pipeline.py:348](../video_pipeline.py#L348), [scripts/build_catalog.py:1048-1049](../scripts/build_catalog.py#L1048-L1049), [scripts/import_pexels.py:528](../scripts/import_pexels.py#L528), [video_pipeline.py:1225](../video_pipeline.py#L1225); тесты `HttpsRedirectTests` и `http_url...`.

### B7. `scripts/adaptive_video.py` не задавал `ContentEncoding`; на живых S3-объектах виден `Content-Encoding: aws-chunked` (код исправлен, существующие объекты требуют перезагрузки)
- **Severity:** Medium (риск для воспроизведения/кеширования в строгих клиентах и CDN; в браузере не воспроизведён — нужен ручной тест).
- **Шаги:** `curl -sI https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/story%201/1-01-720.mp4` (и другие живые URL `new_relise_v2`).
- **Ожидалось:** для готового mp4 нет `Content-Encoding` либо `identity`.
- **Фактически:** выборочно проверено 9 URL: у 6 (`px-01...-720`, `sc-01-720`, `story 1/1-01-720`, `story 1/1-01-1080`, `story 2/2-02-720`, `px-02...-720`) — `Content-Encoding: aws-chunked`; у 3 (`story 2/2-01.mp4`, `2-01-720.mp4`, `2-01-1080.mp4`) — заголовка нет. `Range` и размеры при этом корректны. `aws-chunked` — транспортный маркер SigV4, который не должен сохраняться как метаданные объекта; см. [обсуждение проблемы](https://silo.pigsty.io/blog/design/replica-metadata-normalization/#1) и [issue о заголовке](https://github.com/aws/aws-sdk/issues/498#1).
- **Причина/исправление:** `video_pipeline.py`, `build_catalog.py`, `import_pexels.py` уже задают `ContentEncoding: identity`; [scripts/adaptive_video.py:232](../scripts/adaptive_video.py#L232) теперь тоже. Старые объекты нужно перезалить/переписать метаданные (CopyObject с `MetadataDirective: REPLACE`) и только потом добавлять онлайн-проверку заголовка.

### B8. Остаточные риски (не исправлены)
- **B8.1 [Low/Medium] Частичные S3-объекты:** `video_pipeline.process_one` загружает original, затем processed; падение второй загрузки оставляет original в S3 ([video_pipeline.py:1401-1410](../video_pipeline.py#L1401-L1410)). `build_catalog` загружает 60 файлов до записи каталога; падение в середине оставляет уже загруженные объекты ([scripts/build_catalog.py:1693-1697](../scripts/build_catalog.py#L1693-L1697)). `import_pexels` загружает пару в `build_scene` ([scripts/import_pexels.py:958-959](../scripts/import_pexels.py#L958-L959)). Нужна очистка/стейджинг или идемпотентный манифест.
- **B8.2 [Low] Гонка дедупликации:** при `max_concurrent_downloads=2` проверка и запись `state["hashes"]` не защищены блокировкой ([video_pipeline.py:1356-1359](../video_pipeline.py#L1356-L1359), [video_pipeline.py:1646-1670](../video_pipeline.py#L1646-L1670)). Возможны дубли при одинаковом содержимом разных кандидатов и потерянные инкременты `stats`/`counters`.
- **B8.3 [Low] SSRF-остаток:** нет allowlist хостов и проверки частных IP/DNS-rebinding ни в JS (`guard.mjs`), ни в Python (`https_fetch.py`). Сейчас это смягчено тем, что URL приходят из доверенных API провайдеров и не вводятся пользователем.
- **B8.4 [Low] `scripts/stock/src/http.mjs`:** ветка без `response.body` возвращает `response.text()` без ограничения размера. В Node `fetch` для 200-ответа тело обычно есть, поэтому это не воспроизводится на практике.

## 4. Что покрыто автотестами, что нет

### Покрыто (после изменений)

- **Node (строковый резолвер):** `node --test scripts/stock/test/*.test.mjs` → **49 тестов, 49 pass** (было 30). Новые проверки: https/http, редиректы, declared/streamed лимит, ровно лимит и +1, пустой файл, обрезание, сигнатура, соответствие контейнера расширению, очистка `.part` при ошибке сети/verifier-а, no-clobber и `overwrite`, конкурентная гонка, traversal/кириллица/эмодзи/длинное имя, редирект https.
- **Python (3 облачных загрузчика):** `python -m unittest discover -s scripts/tests -p "test_*.py"` → **27 тестов, OK** (новый файл `scripts/tests/test_media_downloads.py`). Покрыты: успешная загрузка и очистка, html/json, `ftyp` в тексте, обрыв по `Content-Length`, лимит, http-URL, https-редиректы, отсутствие видеодорожки (через подменённый ffprobe), `adaptive_video` — `ContentEncoding: identity`.
- **Приложение:** `node scripts/check_app.js` → **OK 1931 checks**; `node scripts/check_app.js --online` → **OK 3086 checks** (после исправления B1).
- **Self-test конвейера:** `python video_pipeline.py --self-test` → **SELF-TEST OK: 334 checks, 52 queries, 9 automated sources**.
- **Синтаксис:** `node --check` для изменённых JS; `python -m py_compile` для изменённых Python — OK.
- **Живые S3-заголовки/диапазоны:** HEAD 200/`video/mp4`/`Accept-Ranges: bytes`; `Range: bytes=0-1` → 206; CORS `Access-Control-Allow-Origin: *` (проверено с Origin приложения).
- **CI:** в [`.github/workflows/media-ci.yml`](../.github/workflows/media-ci.yml) добавлен шаг Python-тестов; Node-шаг уже был добавлен в рабочем дереве.

### Не покрыто / нельзя было покрыть

- Реальная загрузка через UI: функциональности нет (N/A), тесты не добавлялись.
- Полный облачный E2E: реальный провайдер → скачивание → FFmpeg → S3 → каталог. Требует GitHub Actions с секретами; локально запрещён контрактом.
- Реальное воспроизведение и звук на iOS Safari/Android/desktop; локальный браузер/Playwright запрещён `AGENTS.md`.
- Нагрузочный тест большого файла/обрыва соединения на реальном канале.
- Отказ S3/очистка частично загруженных объектов; ретраи/идемпотентность на живом хранилище.
- SSRF с частными IP и DNS-rebinding (нет allowlist/IP-проверки).
- Content-Encoding `aws-chunked` на живых объектах: не проверено, как его обрабатывают браузеры; автоматической проверки заголовка пока нет.
- Линтеры: в репозитории не настроены ESLint/Ruff/преттиер; использованы `node --check`, `py_compile` и проектные проверки.

## 5. Предлагаемые исправления

### Уже применено

| Файл/строки | Что изменено |
| --- | --- |
| [app/videos-unified.js:553](../app/videos-unified.js#L553) | Актуальные размеры `stars-01`; онлайн-аудит снова проходит. |
| [scripts/stock/src/guard.mjs](../scripts/stock/src/guard.mjs) | Единый https-only helper: проверка схемы и ручное следование редиректам без понижения до http. |
| [scripts/stock/src/download.mjs](../scripts/stock/src/download.mjs) | Сигнатура контейнера, лимит и обрыв, пустой файл, очистка `.part`, timeout 15 мин, атомарная no-clobber публикация, лимит имени 180 байт. |
| [scripts/stock/src/http.mjs](../scripts/stock/src/http.mjs) | https-only редиректы, корректный `Retry-After`, закрытие тела при ошибке. |
| [scripts/stock/test/download.test.mjs](../scripts/stock/test/download.test.mjs), [scripts/stock/test/core.test.mjs](../scripts/stock/test/core.test.mjs) | Новые тесты загрузчика и HTTP-клиента. |
| [scripts/https_fetch.py](../scripts/https_fetch.py), [scripts/video_signature.py](../scripts/video_signature.py) | Общие Python-помощники: https-only редиректы и якорные сигнатуры. |
| [video_pipeline.py:348](../video_pipeline.py#L348), [video_pipeline.py:1225](../video_pipeline.py#L1225), [video_pipeline.py:1265](../video_pipeline.py#L1265) | Отказ `insecure_file_url`; https-only opener; якорная магия. |
| [scripts/build_catalog.py:1048-1087](../scripts/build_catalog.py#L1048-L1087) | Полная очистка `.part`, Content-Type, Content-Length, сигнатура, https. |
| [scripts/import_pexels.py:524-528](../scripts/import_pexels.py#L524-L528), [scripts/import_pexels.py:679-726](../scripts/import_pexels.py#L679-L726) | Только https-кандидаты; https-only opener; сигнатура/длина/очистка. |
| [scripts/adaptive_video.py:232](../scripts/adaptive_video.py#L232) | `ContentEncoding: identity` для новых rendition-объектов. |
| [scripts/tests/test_media_downloads.py](../scripts/tests/test_media_downloads.py), [`.github/workflows/media-ci.yml`](../.github/workflows/media-ci.yml) | 27 Python-тестов и шаг CI. |
| [docs/stock-sources.md](../docs/stock-sources.md) | Синхронизировано описание проверок/тестов; зафиксированы остаточные риски. |

### Предлагается сделать (не применялось, требует решения/доступа)

1. **Очистка частичных S3-загрузок.** В `video_pipeline.process_one` после `storage_failed` удалять уже загруженный original (или грузить в staging-префикс и переносить парой); в `build_catalog`/`import_pexels` — собирать список загруженных ключей и удалять их при исключении до фиксации каталога. Строки: [video_pipeline.py:1401-1410](../video_pipeline.py#L1401-L1410), [scripts/build_catalog.py:1693-1697](../scripts/build_catalog.py#L1693-L1697), [scripts/import_pexels.py:958-959](../scripts/import_pexels.py#L958-L959).
2. **Синхронизация дедупликации.** Обернуть проверку/запись `state["hashes"]` и инкременты `stats`/`counters` в `threading.Lock` (или вынести хеш-проверку в последовательную стадию) — [video_pipeline.py:1356-1359](../video_pipeline.py#L1356-L1359), [video_pipeline.py:1646-1670](../video_pipeline.py#L1646-L1670).
3. **Allowlist/private-IP guard** для URL-загрузок: разрешённые хосты по провайдеру + резолв и запрет loopback/private/link-local перед запросом — [scripts/stock/src/guard.mjs](../scripts/stock/src/guard.mjs), [scripts/https_fetch.py](../scripts/https_fetch.py). Это особенно желательно, если в будущем появится загрузка по URL от пользователя.
4. **Перезалить существующие видео без `aws-chunked`.** Проверочный скрипт/разовый workflow: для затронутых ключей сделать CopyObject на себя с `MetadataDirective: REPLACE` и `ContentEncoding: identity`; затем добавить в онлайн-аудит проверку `Content-Encoding` (например, в `head()` [scripts/check_app.js:4933](../scripts/check_app.js#L4933)) — сейчас она будет падать на старых объектах.
5. **Онлайн-проверка заголовков** после п. 4: `content-encoding` отсутствует или `identity`; при желании — проверять `Access-Control-Allow-Methods` для Range/GET.
6. **Добавить `python -m py_compile`/self-test в CI** — сейчас self-test запускается вручную в workflow video_pipeline; можно добавить в `media-ci.yml` для быстрой регрессии (необязательно).

## 6. Риски и что осталось проверить

1. **Несоответствие запроса и системы.** Если под «загрузкой видео» подразумевался пользовательский upload (админка/API/бот), его в этом репозитории нет; аудит проверяет только автоматический медиа-приём. Для пользовательской загрузки нужны новые требования: хранилище, auth/роли, лимиты, форматы, антивирус, превью.
2. **E2E production не выполнен.** Нужен ручной `workflow_dispatch` (`build.yml`, `video_pipeline.yml`, `adaptive-video.yml`) после ревью изменений и последующий `node scripts/check_app.js --online`; локальная обработка медиа запрещена.
3. **Ручное воспроизведение на устройствах.** Проверить iOS Safari, Chrome Android и desktop на сценах, у которых в S3 есть `Content-Encoding: aws-chunked`, и на `stars-01` (после обновления размеров). Автоматически это не проверялось.
4. **`aws-chunked` на существующих объектах.** Заголовок подтверждён выборочно (6 из 9 URL); влияние на браузер/CDN не воспроизведено. Пока не перезалито — риск для строгих декодеров/кешей.
5. **SSRF-остаток** (нет allowlist/private IP) и **частичные S3-объекты** (п. 5) остаются.
6. **Лицензии/атрибуция.** Стоковые клипы требуют атрибуции/ShareAlike; отчёт это фиксирует, но автоматической вставки кредитов в описание нет (см. [docs/stock-sources.md](../docs/stock-sources.md), раздел «Риски и ограничения»).
7. **`downloadMedia` не подключён к CLI/очереди.** Его новые проверки будут работать только после реального подключения; текущая интеграция growth-бота делает только `search`.
8. **Внешние API и фикстуры.** Тесты офлайн; реальные ответы Wikimedia/NASA/Archive/Pexels/Pixabay/ESA могут измениться. Онлайн-аудит проверяет только итоговые S3-ссылки, не поиск.
9. **Нет линтеров.** Стиль проверен только существующими проектными проверками и синтаксисом; при добавлении ESLint/Ruff их нужно будет подключить отдельно.

## Приложение: ключевые команды и результаты

```text
node --test scripts/stock/test/*.test.mjs
  tests 49, pass 49, fail 0

python -m unittest discover -s scripts/tests -p "test_*.py"
  Ran 27 tests ... OK

python video_pipeline.py --self-test
  SELF-TEST OK: 334 checks, 52 queries, 9 automated sources

node scripts/check_app.js
  OK 1931 checks

node scripts/check_app.js --online
  до исправления B1: FAILED 2 of 3086 (stars-01 sizes)
  после:             OK 3086 checks
```

Проверка S3 (выборочно):

```text
HEAD .../new_relise_v2/random/px-01-28716851-720.mp4
  200, Content-Type: video/mp4, Content-Length: 2337118,
  Accept-Ranges: bytes, Cache-Control: public, max-age=31536000, immutable,
  Content-Encoding: aws-chunked

GET Range: bytes=0-1
  206 Partial Content, Content-Range: bytes 0-1/2337118,
  Accept-Ranges: bytes

HEAD .../new_relise_v2/story%202/2-01.mp4
  200, Content-Type: video/mp4, Content-Encoding отсутствует

HEAD .../new_relise_v2/story%202/2-02-720.mp4
  200, Content-Type: video/mp4, Content-Encoding: aws-chunked
```

CORS с Origin приложения (`https://digital-sanctuary.website.twcstorage.ru` и `https://app.yoursanctuary.ru`):

```text
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: HEAD
Access-Control-Expose-Headers: Accept-Ranges,Content-Range,Content-Length
```
