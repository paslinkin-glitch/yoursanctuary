# Аудит скорости загрузки видео в ленте — 2026-12-19

- Репозиторий: `https://github.com/paslinkin-glitch/yoursanctuary`, ветка `main`, HEAD `9bd0532` + рабочие изменения.
- Приложение: вертикальная swipe-лента (`journey` / `stars` / `fate`), не бесконечный scroll-фид.
- Методика: 20 клипов из текущих каталогов (12 journey, 4 stars, 4 fate), 40 файлов (720p и 1080p), `HEAD` + `Range: bytes=0-1023`, плюс маленькие `Range`-фрагменты для `faststart` и фактической длительности; полный S3-аудит метаданных — read-only dry-run.
- Полные сырые данные: [feed-measurements-2026-12-19.csv](feed-measurements-2026-12-19.csv), [feed-throughput-2026-12-19.csv](feed-throughput-2026-12-19.csv), [feed-s3-headers-2026-12-19.csv](feed-s3-headers-2026-12-19.csv), [feed-s3-headers-2026-12-19.json](feed-s3-headers-2026-12-19.json).
- Полный предыдущий аудит медиа-конвейера: [video-ingest-audit-2026-12-19.md](video-ingest-audit-2026-12-19.md).
- **Обновление 2026-12-19:** S3-миграция применена (459 ключей, 0 ошибок) через `scripts/feed_s3_headers_batch.py`; см. [feed-s3-headers-migration-2026-12-19.md](feed-s3-headers-migration-2026-12-19.md).

## 1. Замеры

### 1.1. Сводка

- Все 40 проверенных файлов: `HEAD 200`, `Content-Type: video/mp4`, `Accept-Ranges: bytes`, `Range: bytes=0-1023` → `206` с корректным `Content-Range`; **range работает у всех**, включая объекты с `aws-chunked`.
- `faststart`: у всех 40 файлов `moov` находится до `mdat` в первых 64 КиБ (проверено разбором контейнера).
- Фактическая длительность из `mvhd`: 7.000 с у journey/stars (stars-01 — 7.007 с), 12.946 с у `u-01`; совпадает с каталогом (`u-01` — 12.95 с).
- `Content-Encoding: aws-chunked` — 37 из 40 файлов; без него — `stars-01` (720/1080) и `u-01` 1080.
- `Cache-Control`: 38 из 40 — `public, max-age=31536000, immutable`; `stars-01` 720/1080 — `no-cache`.
- **Превью/постеров для видео в каталогах нет**: свойства `poster`/`preview` отсутствуют у всех 20 клипов; в разметке плеера `poster` не задавался.
- **CDN нет**: все URL — `https://s3.twcstorage.ru/...`, DNS → `217.78.234.145`; тот же IP у `digital-sanctuary.website.twcstorage.ru`; ответы `Server: nginx`, есть `x-amz-request-id`, нет CDN-заголовков (`cf-cache-status`, `x-cache`, `x-amz-cf-id`).
- Задержки на 40 `HEAD`: min 115 мс, median 119 мс, p90 148 мс, max 545 мс (первый холодный запрос). На 20 фрагментах 64 КиБ: TTFB median 128 мс, total median 131 мс, первый холодный `p02-01` — TTFB 579 мс / total 813 мс. Это **не измерение steady-state полосы**: медианная «эффективная» скорость 64 КиБ с учётом TTFB ~4.0 Мбит/с, но большая часть времени — задержка; для реального iPhone нужен отдельный замер.
- Размеры мобильного 720p journey: 0.41–2.22 МБ, битрейт 0.49–2.66 Мбит/с; ни один 720p journey-файл не превышает 5 МБ. Для stars 720p: 0.41–2.24 МБ. Тяжёлые файлы — в основном Fate и 1080p (см. приоритеты).

### 1.2. Таблица по 20 клипам (720p — мобильный tier, 1080p — desktop tier)

Столбец «Превью» отражает состояние **до** правок этого дня.

| Ключ | Маршрут | Длит., с | Разрешение | 720: размер / Мбит/с | 1080: размер / Мбит/с | Range 0–1023 | Content-Encoding 720 / 1080 | Cache-Control | Превью | CDN |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- | --- | --- |
| p02-01 | journey | 7 | 720x1280 / 1080x1920 | 0.86 MB / 1.028 Mbps | 1.29 MB / 1.545 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-02 | journey | 7 | 720x1280 / 1080x1920 | 0.88 MB / 1.058 Mbps | 1.32 MB / 1.582 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-03 | journey | 7 | 720x1280 / 1080x1920 | 2.10 MB / 2.516 Mbps | 3.17 MB / 3.8 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-04 | journey | 7 | 720x1280 / 1080x1920 | 2.18 MB / 2.617 Mbps | 4.73 MB / 5.665 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-05 | journey | 7 | 720x1280 / 1080x1920 | 2.14 MB / 2.563 Mbps | 3.26 MB / 3.903 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-06 | journey | 7 | 720x1280 / 1080x1920 | 2.19 MB / 2.623 Mbps | 3.58 MB / 4.293 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-07 | journey | 7 | 720x1280 / 1080x1920 | 0.41 MB / 0.489 Mbps | 0.72 MB / 0.866 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-08 | journey | 7 | 720x1280 / 1080x1920 | 1.44 MB / 1.721 Mbps | 2.15 MB / 2.571 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-09 | journey | 7 | 720x1280 / 1080x1920 | 0.41 MB / 0.496 Mbps | 0.73 MB / 0.877 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-10 | journey | 7 | 720x1280 / 1080x1920 | 1.10 MB / 1.32 Mbps | 1.66 MB / 1.989 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-11 | journey | 7 | 720x1280 / 1080x1920 | 0.53 MB / 0.634 Mbps | 0.80 MB / 0.954 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| p02-16 | journey | 7 | 720x1280 / 1080x1920 | 2.22 MB / 2.656 Mbps | 4.92 MB / 5.9 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| stars-01 | stars | 7 | 720x1280 / 1080x1920 | 1.83 MB / 2.19 Mbps | 4.59 MB / 5.502 Mbps | 206 / 206 | none / none | no-cache | нет | нет (s3.twcstorage.ru) |
| stars-02 | stars | 7 | 720x1280 / 1080x1920 | 1.30 MB / 1.563 Mbps | 1.95 MB / 2.339 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| stars-03 | stars | 7 | 720x1280 / 1080x1920 | 0.41 MB / 0.487 Mbps | 0.72 MB / 0.862 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| stars-04 | stars | 7 | 720x1280 / 1080x1920 | 2.24 MB / 2.685 Mbps | 4.59 MB / 5.497 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| u-01 | fate | 12.95 | 720x1280 / 1080x1920 | 4.15 MB / 2.688 Mbps | 15.45 MB / 10.006 Mbps | 206 / 206 | aws-chunked / none | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| u-02 | fate | 7 | 720x1280 / 1080x1920 | 1.74 MB / 2.087 Mbps | 5.94 MB / 7.119 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| u-03 | fate | 7 | 720x1280 / 1080x1920 | 0.92 MB / 1.105 Mbps | 1.37 MB / 1.645 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |
| u-04 | fate | 7 | 720x1280 / 1080x1920 | 0.59 MB / 0.702 Mbps | 0.88 MB / 1.059 Mbps | 206 / 206 | aws-chunked / aws-chunked | public, max-age=31536000, immutable | нет | нет (s3.twcstorage.ru) |

### 1.3. Полный S3-аудит метаданных (dry-run, без записи)

Команда (read-only): `python scripts/feed_s3_headers.py --dry-run --prefix new_relise_v2/ --report reports/feed-s3-headers-2026-12-19.json`.

- Просканировано **546** объектов `*.mp4` под `new_relise_v2/`.
- Проблемных: **459**; чистых: 87.
- `Content-Encoding: aws-chunked`: **360**.
- Неверный `Cache-Control`: **99** (96 × `max-age=0`, 3 × `no-cache`).
- Неверный `Content-Type`: **0**.
- 3 объекта `no-cache`: `new_relise_v2/story 2/2-01.mp4`, `.../2-01-720.mp4`, `.../2-01-1080.mp4` (stars-01).
- Затронуты также 96 базовых мастеров с `max-age=0`; варианты в основном имеют `immutable` + `aws-chunked`.
- **`--apply` не запускался.**

## 2. Проверка фронтенда ленты

Лента — не scroll-список с N карточками, а два `<video>`-слота и swipe-навигация. Поэтому `IntersectionObserver`/`loading="lazy"` здесь не используются; ленивость реализована логикой плеера.

| Проверка | Факт | Файл/строка |
| --- | --- | --- |
| Количество видео-слотов | Ровно два плеерных `<video>`; третий — только `brandVideo` на входе | [app/index.html:201-202](../app/index.html#L201-L202), проверка [scripts/check_app.js:874](../scripts/check_app.js#L874) |
| Загружаются ли все видео сразу | Нет: `show()` назначает `src` только входящему слоту; `prewarm()` — только одному следующему; `canPrewarm()`/`schedulePrewarm()` ограничивают загрузку | [app/player.js:1817](../app/player.js#L1817), [app/player.js:1202](../app/player.js#L1202), [app/player.js:1260](../app/player.js#L1260), [app/player.js:1287](../app/player.js#L1287) |
| `preload` | В разметке у обоих слотов `preload="auto"`; атрибут без `src` инертен. `prepare()` выставляет `auto` при назначении источника; при отпускании слота на ограниченной сети — `none`. Это осознанная политика: активный слот и один следующий. | [app/index.html:201-202](../app/index.html#L201-L202), [app/player.js:505-513](../app/player.js#L505-L513), [app/player.js:958-963](../app/player.js#L958-L963) |
| Prewarm следующего | На телефоне — только следующий кадр, не раньше 500 мс после показа, вне перехода, пока текущий играет и до конца >2 с; один свободный слот. На медленном канале всё равно грузит следующий кадр. | [app/player.js:14-15](../app/player.js#L14-L15), [app/player.js:1260-1285](../app/player.js#L1260-L1285) |
| Poster/превью | До правок: ни у одного клипа нет `poster`; в плеере атрибут не задавался. Пустой кадр — `background: var(--void)`; veil появляется только на `waiting`/`stalled`, а не на первичной загрузке. | [app/style.css:139-153](../app/style.css#L139-L153), [app/buffer.js:49-60](../app/buffer.js#L49-L60), [app/buffer.js:124](../app/buffer.js#L124) |
| «Сначала превью, потом видео» | После правок: для первого кадра journey/stars устанавливается существующий route-poster до `loadSource`; для последующих кадров poster снимается, виден предыдущий кадр. | [app/app.js:1224](../app/app.js#L1224), [app/app.js:1593](../app/app.js#L1593), [app/player.js:516](../app/player.js#L516), [app/player.js:1952-1955](../app/player.js#L1952-L1955) |
| Preconnect | Есть `preconnect` к `s3.twcstorage.ru`, но с `crossorigin`; для no-cors `<video>` это может не прогревать нужный пул соединений. Не менял без замера на устройстве. | [app/index.html:83](../app/index.html#L83) |
| Постеры-исходники | `assets/story-journey.webp` (71 716 Б) и `assets/story-stars.webp` (28 988 Б) — это кадры на 2-й секунде роликов `1-01.mp4` и `2-01.mp4`, то есть ровно первых кадров соответствующих маршрутов. | [.github/workflows/story-posters.yml:17-20](../.github/workflows/story-posters.yml#L17-L20) |
| Сервер ленты / CDN | Видео идут прямо с `s3.twcstorage.ru` (Timeweb S3), не через CDN; приложение — тоже S3/`nginx`. | DNS и `curl -I`; см. раздел 1.1 |

Итог по фронтенду: «грузить все видео сразу» не подтверждается; проблема первого кадра — отсутствие превью и ожидание `readyState` для старта; `preload="auto"` на двух слотах — намеренная часть плавного swipe, а не загрузка всей ленты.

## 3. Причины медленной загрузки, по влиянию

| # | Причина | Доказательство | Ожидаемый эффект | Сложность |
| --- | --- | --- | --- | --- |
| 1 | **Нет превью первого кадра.** До правок пользователь видел `--void`, пока не загрузится и не декодируется первый кадр. | Нет `poster` у 20/20 клипов; `buffer.js` показывает veil только после `waiting`; первый journey-клип 720p — 899 626 Б, первый stars — 1 916 243 Б; route-постеры 71 716/28 988 Б (в 12–66 раз меньше). | Сразу после входа виден осмысленный кадр; время до «первого кадра» сокращается с загрузки видео до загрузки 29–72 КБ. | S (сделано для journey/stars первого кадра) |
| 2 | **Нет CDN + неоднородный Cache-Control.** Все запросы идут на один origin Timeweb; 96 базовых мастеров `max-age=0`, у stars-01 все три файла `no-cache`; повторные заходы/выбор stars-маршрута требуют revalidation. | URL host `s3.twcstorage.ru` → 217.78.234.145; тот же IP у app-хоста; нет CDN-заголовков; dry-run: 99 проблемных Cache-Control; HEAD median 119 мс, холодный 545 мс. | CDN: меньше TTFB и стабильнее скорость на мобильных; Cache-Control: кэширование 29–72 КБ постеров и видео без повторных запросов. | S (метаданные S3) / L (CDN-инфраструктура) |
| 3 | **Тяжёлые/длинные файлы Fate и 1080p.** Для journey/stars 720p всё в пределах 0.4–2.24 МБ и 0.49–2.69 Мбит/с; проблема — в Fate и desktop-1080. | В Fate 27/60 файлов 1080p >5 МБ, максимум 25.78 МБ / 10.14 Мбит/с; 4/60 файлов 720p >5 МБ, максимум 8.69 МБ / 3.38 Мбит/с. У journey один 1080p >5 МБ — `p02-16` 5.16 МБ / 5.9 Мбит/с. Все 720p journey/stars < 2.35 МБ / 2.69 Мбит/с. | Для desktop/Fate: меньше байт и быстрее первый кадр; для мобильного journey — эффекта почти нет (файлы уже в целевом диапазоне). | M (перекодирование, только после подтверждения) |
| 4 | **`aws-chunked` как метаданные.** Не ломает Range: 40/40 `206`; но заголовок является транспортным маркером и может мешать кэшам/прокси. | 37/40 измеренных файлов; dry-run 360/546; Range 206 и корректный `Content-Range` у всех. | Убирает риск для CDN/строгих клиентов; **на измеренную скорость Range сейчас не влияет**. | S (миграция метаданных) |
| 5 | **`preload`/ленивость.** Подтверждения нет: два слота, следующий грузится по условиям; все видео сразу не тянутся. | См. раздел 2; проверки двух слотов в `check_app.js:874`, `2308-2309`. | Менять `auto→none/metadata` на активном слоте не нужно — ухудшит swipe; возможна отдельная настройка prewarm на 2G/3G. | S (эксперимент, не обязателен) |
| 6 | **Медленный старт из-за `moov` в конце.** Не подтвердилось. | Все 40 файлов: `moov` до `mdat`. | — | — |

**Топ-3 для объяснения жалобы:** №1 (нет превью) — для всех; №2 (origin без CDN + Cache-Control) — для всех, особенно повторных/мобильных; №3 (тяжёлые файлы) — для Fate и desktop-1080. Для основного мобильного journey 720p тяжёлые файлы не являются причиной: измеренные 720p лежат в 0.49–2.66 Мбит/с.

## 4. Что исправлено

1. **Превью первого кадра journey/stars.** Использованы уже существующие постеры `assets/story-journey.webp` и `assets/story-stars.webp`, полученные в `story-posters.yml` из первых роликов маршрутов. `firstFramePoster()` в [app/app.js:1224](../app/app.js#L1224) передаёт poster только для `index === 0`; плеер ставит его до `loadSource` ([app/player.js:1952-1955](../app/player.js#L1952-L1955)) и снимает при переходе к следующим кадрам. Для Fate постера нет — нужен отдельный кадр/облачная генерация.
2. **Скрипт миграции S3-заголовков.** [scripts/feed_s3_headers.py](../scripts/feed_s3_headers.py): по умолчанию read-only dry-run; с `--apply` делает CopyObject с `MetadataDirective=REPLACE`, `ContentEncoding: identity`, `Cache-Control: public, max-age=31536000, immutable`, `ContentType: video/mp4`, сохраняя `Metadata`, `ContentDisposition`, `ContentLanguage`; `--limit` для канареечного прогона, `--acl` настраиваемый. Полный dry-run выполнен; **применение не выполнялось**.
3. **Подготовка перекодирования.** В [scripts/adaptive_video.py](../scripts/adaptive_video.py) добавлены `--only` (id/ключ), `--cap-720`, `--cap-1080`; существующий `--force`/`--plan` сохранён. Параметры ladder: 720p H.264 High, CRF 22, `maxrate 2400k`, `bufsize 4800k`; 1080p CRF 18, `maxrate 6500k` (для ленты можно `--cap-1080 5000`); оба `+faststart`, без звука, 30 fps, 7 с — [scripts/adaptive_video.py:34-37](../scripts/adaptive_video.py#L34-L37), [scripts/adaptive_video.py:151-174](../scripts/adaptive_video.py#L151-L174). Проверочный план без загрузки/перекодирования: `python scripts/adaptive_video.py --plan --only p02-16 --cap-1080 5000` → `selected 1 of 111`.
   - Ограничение: манифест `scripts/adaptive-sources.json` (111 источников) не содержит файлов Fate-архетипов (`new_relise_v2/anima_animus/...` и т. п.), а `encode()` жёстко режет на `-t 7`. Для Fate с длительностью 12–30 с нужен отдельный проход с сохранением длительности; **не запускать** текущий скрипт на Fate без этого исправления.
4. **Тесты.**
   - `node scripts/check_app.js` → **OK 1934 checks** (добавлены проверки poster: [scripts/check_app.js:2157-2182](../scripts/check_app.js#L2157-L2182)).
   - `python -m unittest discover -s scripts/tests -p "test_*.py"` → **33 tests OK** (включая 5 тестов `feed_s3_headers` и тест `--only`).
   - Node-резолвер: `49/49`.
   - `video_pipeline.py --self-test` → `334 checks`.
   - `node --check` / `python -m py_compile` — OK.
5. **Документация:** этот отчёт и четыре CSV/JSON-файла замеров/сухого прогона лежат в `docs/`. Предыдущий отчёт перенесён из `reports/` в `docs/`.

## 5. Что осталось и что BLOCKED

| Пункт | Состояние | Что нужно |
| --- | --- | --- |
| Применить S3-миграцию | **DONE (2026-12-19)** — 459 ключей, 0 ошибок, через `scripts/feed_s3_headers_batch.py` | См. [feed-s3-headers-migration-2026-12-19.md](feed-s3-headers-migration-2026-12-19.md). |
| CDN перед S3 | **BLOCKED** — инфраструктура | Настроить CDN/прокси, обновить базовые URL в каталогах, проверить CORS/Range/Cache-Control. В репозитории CDN-конфигурации нет. |
| Постер Fate (и per-video постеры) | **BLOCKED** — нужна облачная генерация | Сгенерировать кадр первого (или ключевого) кадра и завести поле `poster`; локальная обработка медиа запрещена. Для journey/stars уже используется существующий route-poster. |
| Перекодирование тяжёлых Fate/1080 | **BLOCKED** — не запускалось | Отдельный манифест/скрипт с сохранением длительности; параметры 720p 2.4 Мбит/с / 1080p 5 Мбит/с; после подтверждения. Текущий adaptive-скрипт покрывает только 111 источников и режет до 7 с. |
| Проверка `aws-chunked` на iPhone Safari | **BLOCKED** — нет устройства/браузера | Ручной прогон; измеренный Range уже 206 для всех 40 файлов. |
| Онлайн-проверка Cache-Control/Encoding в CI | Не добавлял | После миграции можно добавить в `onlineAudit` проверку отсутствия `Content-Encoding: aws-chunked` и `immutable` для вариантов; сейчас она бы падала на 459 объектах. |
| Prewarm на 2G/3G | Не менял | Возможный следующий шаг: не запускать prewarm следующего кадра при `effectiveType` 2G/3G или `saveData`; нужен отдельный замер. |

## 6. Чек-лист ручной проверки на iPhone Safari

1. Открыть `https://digital-sanctuary.website.twcstorage.ru/` (или `https://app.yoursanctuary.ru/`, когда домен будет live) в Safari. Для чистого замера — приватная вкладка или удалить данные сайта.
2. Нажать **«Отправиться в путешествие»** (journey) — засечь время от нажатия до первого видимого кадра. Ожидание после правки: сразу виден route-постер `story-journey.webp`, затем видео без чёрного экрана.
3. Сделать 10–20 свайпов вверх; наблюдать: чёрные вспышки, надпись «Настраиваем кадры…» (появляется только после 2 с stall), плавность перехода, отсутствие повторной загрузки текущего кадра.
4. Вернуться на вход, нажать **«К звёздам»** (stars): первый кадр должен показать `story-stars.webp`; сравнить время первого кадра на первом и повторном заходе. После S3-миграции `stars-01` перестанет быть `no-cache`; до неё возможен revalidation.
5. Нажать **«Открыть пространство»** (fate): поостера пока нет; зафиксировать, сколько идёт первый кадр (первый fate-клип 720p — 4.35 МБ), и есть ли заметная задержка на длинных клипах.
6. Проверить звук: после первого кадра музыка/эмбиент должны стартовать вместе с кадром; нажать кнопку Mute/Unmute; проверить с включённым и выключенным бесшумным режимом, с наушниками.
7. Повторить на Wi-Fi и на сотовой сети (Wi-Fi выключить), при желании — в Low Power Mode. Записать модель iPhone, iOS, тип сети, маршрут, ключ клипа, время до первого кадра и число stall-ов.
8. Свернуть/развернуть Safari, заблокировать экран на 10 с и вернуться: воспроизведение должно продолжиться/остановиться без повторного скачивания всего клипа.
9. После миграции S3 проверить `HEAD`/`Range` для `stars-01` и любого `aws-chunked`-ключа: `Content-Encoding` отсутствует/`identity`, `Cache-Control` immutable, Range отвечает `206`.
10. Проверить CORS в Safari: звук не должен быть «немым» (это признак CORS-провала у `crossOrigin=anonymous` в audio.js); сетевые запросы к S3 должны идти с `200/206`, без ошибок CORS.

## Приложение: команды и результаты

```text
node --test scripts/stock/test/*.test.mjs
  tests 49, pass 49, fail 0

python -m unittest discover -s scripts/tests -p "test_*.py"
  Ran 33 tests ... OK

node scripts/check_app.js
  OK 1934 checks

node scripts/check_app.js --online
  OK 3089 checks

python scripts/feed_s3_headers.py --dry-run --prefix new_relise_v2/
  scanned 546, clean 87, problems 459,
  aws_chunked 360, cache_control_wrong 99,
  content_type_wrong 0, repaired 0, failed 0

python scripts/adaptive_video.py --plan --only p02-16 --cap-1080 5000
  selected: 1 of 111, outputs: 2, caps: 720=2400k, 1080=5000k
```

**Записи о том, что не запускалось:** `feed_s3_headers.py --apply` не выполнялся; `adaptive_video.py --force` не выполнялся; ffmpeg/ffprobe локально не запускались; S3-перекодирование и CDN не менялись.

**Обновление 2026-12-19:** миграция заголовков S3 применена через `scripts/feed_s3_headers_batch.py` (459 ключей, 0 ошибок); исходный `scripts/feed_s3_headers.py --apply` по-прежнему не запускался. Подробности: [feed-s3-headers-migration-2026-12-19.md](feed-s3-headers-migration-2026-12-19.md).
