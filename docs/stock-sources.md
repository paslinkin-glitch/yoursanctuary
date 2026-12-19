# Пул стоковых источников для Reels/Images

Независимый Node-резолвер для поиска стоковых видео. Он не вызывает LLM,
не использует Playwright, не скачивает превью и не запускает production,
Telegram или очередь. Это отдельный слой для будущих шаблонов Reels/Images:
поиск и проверка кандидатов до любого скачивания.

Код: `scripts/stock/`. CLI: `node scripts/stock/cli.mjs`. Нужны Node.js 22+
и `ffprobe` в `PATH` для ESA. Тесты:
`node --test scripts/stock/test/*.test.mjs` (49 тестов, без сети).

Существующий Python-конвейер `video_pipeline.py` с выходом 1080×1920 не
изменялся. Его гейты качества и service worker приложения не затронуты.

## Что добавлено

| Провайдер | Режим | Что работает |
| --- | --- | --- |
| Wikimedia Commons | `auto` | MediaWiki API, `videoinfo` с лицензией, длительностью и размерами |
| NASA Image and Video Library | `auto` | `images-api.nasa.gov` + `metadata.json` оригинала |
| Internet Archive | `auto` | advanced search + `/metadata/{id}`, только явная лицензия |
| ESA Multimedia | `auto` | `/api/search`, страница материала, Source File, ffprobe |
| Pexels | `api_key` | официальный видео-API, только если `PEXELS_API_KEY` уже есть |
| Pixabay | `api_key` | официальный API, только если `PIXABAY_API_KEY` уже есть |
| Dareful | `manual` | адаптер не подключён: Cloudflare блокирует автоматический доступ |

Pexels и Pixabay включаются без новых ключей: если переменных окружения нет,
провайдер пропускается с причиной `missing_env:...`. В текущем окружении
ключей нет.

## Аудит источников (18.12.2026)

| Источник | Поиск | Прямая загрузка | Лицензия | Максимальное разрешение | Вертикаль | AI-признаки |
| --- | --- | --- | --- | --- | --- | --- |
| Wikimedia Commons | `action=query&prop=videoinfo&generator=search`, `filetype:video` | оригинал из `videoinfo[].url`; query-метка `utm_*` снимается | per file: CC BY, CC BY-SA, CC0, public domain. NC/ND, fair use, неизвестные и `License review needed` отбрасываются | оригинал, обычно до 4K и выше | `width`/`height` из API; вертикальных меньше, но они есть | эвристика по title/description/categories; категории AI-видео учитываются |
| NASA Image and Video Library | `/search?media_type=video`, затем `/asset/{nasa_id}` | `images-assets.nasa.gov/...~orig.mp4` или `.mov`; `~preview`, `~small`, `~mobile` не берутся | NASA Media Usage Guidelines: коммерческое использование возможно без подразумеваемого одобрения; логотипы, узнаваемые люди и сторонние права требуют отдельной проверки | оригинальный мастер; `metadata.json` даёт `ImageWidth/ImageHeight` и `QuickTime:Duration` | в основном landscape; проверяется по метаданным | эвристика по title/description/keywords/author; одиночное «AI» сигналом не считается |
| Dareful | публичного API нет; HTML, robots, sitemap и `wp-json` вернули HTTP 403 Cloudflare | стабильную прямую ссылку получить нельзя | CC BY 4.0: коммерческое использование и адаптация разрешены с атрибуцией | HD/4K заявлены, автоматически не проверены | нет автоматических метаданных | нет автоматических метаданных |
| Internet Archive | `advancedsearch.php` JSON; коллекции `opensource_movies`, `stock_footage`, `prelinger`, `avgeeks`, `nasa` | `archive.org/download/{id}/{file}`; только MP4/M4V, preview-имена отбрасываются | per item: только явные CC BY, CC BY-SA, CC0, public domain; NC/ND и неизвестные отбрасываются | `width`/`height`/`length` из `/metadata/{id}` | по `width`/`height`; вертикальные редки | эвристика по title/description/subject |
| ESA Multimedia | `www.esa.int/api/search?category=multimedia&contentType=video&q=...&pageSize=...&page=...` | Source File из dropdown на странице материала; Preview file никогда не выбирается | большинство материалов — ESA Standard Licence, которая исключает коммерческое использование. Проходят только материалы с явной CC-лицензией на странице (например, CC BY-SA 3.0 IGO) | Source File; размеры и длительность подтверждаются ffprobe | ширина/высота неизвестны из поиска, поэтому используется ffprobe | эвристика по title/description/credits |
| Pexels | `api.pexels.com/videos/search` | `video_files[].link`, только `video/mp4` | Pexels License: коммерческое использование и изменение разрешены, перепродажа немодифицированных клипов ограничена | лучший MP4 из ответа API, обычно HD/4K | API `orientation=portrait` при Reels-режиме | достоверного AI-флага в API нет; только эвристика по тегам/названию |
| Pixabay | `pixabay.com/api/videos/` | `videos.large/medium/small/tiny` | Pixabay Content License: коммерческое использование и изменение разрешены, ограничения на перераспространение | лучший вариант из API, часто 4K | по `width`/`height` варианта | достоверного AI-флага в API нет; только эвристика |

### Что проверено вживую

- Wikimedia API отдаёт `videoinfo` с `width`, `height`, `duration`, `extmetadata`.
  Встречались ответы `cirrussearch-too-busy-error`; HTTP-клиент делает повтор,
  а сбой провайдера не останавливает остальные.
- NASA `metadata.json` действительно содержит
  `QuickTime:SourceImageWidth`, `QuickTime:SourceImageHeight` и
  `QuickTime:Duration`; это позволяет отсечь 360p и короткие ролики до загрузки.
- Internet Archive отдаёт `licenseurl`, но у многих элементов лицензии нет.
  Найден старый адрес `creativecommons.org/licenses/publicdomain/` — он
  распознаётся как public domain. Элементы без явной лицензии не скачиваются.
- ESA API отвечает на `q`, `pageSize`, `page`; у большинства проверенных
  материалов лицензия `ESA Standard Licence`, поэтому они отклоняются.
- Dareful вернул Cloudflare 403 на `/`, `/videos`, `/robots.txt`, `/sitemap.xml`
  и `/wp-json/`. Без Playwright или официального API источник остаётся ручным.
- Репозиторий сейчас публичный (`visibility=public`), поэтому стандартные
  Linux-раннеры GitHub Actions для него бесплатны. Расчёт для private-репозитория
  — ниже.

## Архитектура

```
scripts/stock/
  cli.mjs                  # поиск, отчёт, без production-вызовов
  src/
    registry.mjs           # 7 источников, аудит, env-условия
    search.mjs             # независимый запуск провайдеров и дедлайн
    filters.mjs            # лицензия, AI, preview, 360p, portrait, длительность
    providers/
      wikimedia.mjs
      nasa.mjs
      archive.mjs
      esa.mjs
      pexels.mjs
      pixabay.mjs
    report.mjs             # JSON + CSV
    http.mjs               # bounded fetch, таймауты, retry, красные URL
    guard.mjs              # только https; ручные редиректы без понижения схемы
    probe.mjs              # ffprobe только для метаданных, не для кодирования
    download.mjs           # облачная загрузка, по умолчанию заблокирована локально
```

- Каждый провайдер изолирован. Ошибка или таймаут одного попадает в
  `providers[].status = "error"`; остальные продолжают работу.
- Внешние вызовы — Node `fetch`, `ffprobe` для недостающих размеров. LLM,
  Playwright, браузерная автоматизация и генерация видео не используются.
- `downloadMedia` требует `GITHUB_ACTIONS=true` или явный
  `STOCK_ALLOW_DOWNLOAD=1`; локальная загрузка по умолчанию запрещена.
- `downloadMedia` принимает только https на каждом редиректе, проверяет
  сигнатуру контейнера и её соответствие расширению (ISO BMFF, EBML/WebM/MKV,
  Ogg, AVI, MPEG-PS), объявленный и фактический размер, пишет во временный
  `.part`, удаляет его при ошибке и публикует файл атомарно: без `overwrite`
  второй файл с тем же именем не затрёт первый.
- Ошибки загрузки не оставляют `.part`; имя ограничено 180 байтами, а
  `safeName` убирает `/`, `..`-сегменты не выходят за `destDir`.
- Поиск ограничен `--max-seconds` (по умолчанию 90 с), `--limit` на источник
  (по умолчанию 6) и размером ответа. В CLI нет расписания и production-хуков.

## Жёсткие фильтры до скачивания

Порядок проверки намеренно фиксирован, чтобы в отчёте была понятная причина:

1. лицензия разрешает коммерческое использование и адаптацию;
2. нет AI-сигнала в метаданных;
3. нет preview/watermark/sample/thumbnail/`~small`/`~mobile` в URL или варианте;
4. есть прямая `https`-ссылка;
5. известны ширина и высота;
6. короткая сторона не меньше 540 px; 720 px и выше получают tier `preferred`;
7. для Reels — портрет (`height > width`);
8. длительность не меньше 3 с;
9. при известном размере — не больше 300 МБ.

Фильтр не скачивает файл, чтобы узнать размеры. Для ESA, где API не отдаёт
пиксели, вызывается `ffprobe` по HTTPS-URL — это чтение метаданных, не
транскодирование. `ffprobe` запускается только после лицензии, AI и preview:
некоммерческий материал не должен тратить сеть на probe. Если факты не
получены, кандидат отклоняется с `dimensions_unknown` или `duration_unknown`.

## Отчёт

JSON и CSV пишутся в `--report`:

```sh
node scripts/stock/cli.mjs search \
  --query "fog forest" \
  --provider wikimedia,nasa,internetarchive,esa \
  --limit 6 \
  --min-short-side 540 \
  --preferred-short-side 720 \
  --max-seconds 90 \
  --report reports/stock-search.json
```

CSV-колонки: `provider`, `title`, `url`, `width_x_height`,
`duration_seconds`, `license`, `license_url`, `source_page`, `author`,
`accepted`, `reason`, `quality_tier`, `variant`, `size_bytes`.
JSON дополнительно хранит `width`, `height`, `licenseCommercial`,
`licenseAdaptation`, `licenseObligations`, `aiSignal`, `previewSignal`,
`score`, `probeError`, статусы и причины пропуска провайдеров.

Пустой `reason` у принятого кандидата; у отклонённого — например
`low_resolution:360x640:short_side_360`, `not_portrait:1920x1080`,
`license:license_noncommercial`, `ai_generated:AI-generated`,
`preview_variant:preview`, `too_short:2.95s`.

## Тесты

```sh
node --test scripts/stock/test/*.test.mjs
```

Покрыто:

- фикстуры поиска/парсинга Wikimedia, NASA, Internet Archive, ESA, Pexels,
  Pixabay;
- отказ одного провайдера не останавливает остальные;
- отсутствие ключей у Pexels/Pixabay даёт `missing_env`, провайдер не вызывается;
- 360p отклоняется, 540p — минимум, 720p — предпочтительный tier;
- AI-фильтр ловит генеративные маркеры, но не слово «AI» в обычной статье;
- CC BY-NC, CC BY-ND, неизвестная лицензия, `ESA Standard Licence`,
  non-free и review-needed отклоняются;
- preview-варианты и 9:16-портрет;
- probe не вызывается для отклонённого по лицензии кандидата;
- JSON/CSV-отчёт и облачный guard загрузки;
- downloadMedia: отказ от http и редиректа на http, проверка сигнатуры
  контейнера и её соответствия расширению, лимит по Content-Length и по потоку,
  обрыв по длине, пустой файл, очистка `.part` при ошибке сети/verifier-а,
  запрет перезаписи и конкурентных гонок, безопасные имена с
  кириллицей/эмодзи/traversal/длиной;
- Python-загрузчики (video_pipeline, build_catalog, import_pexels): только
  https (включая редиректы), сигнатура контейнера, обрезанная загрузка, отказ
  от HTML/JSON, очистка `.part`, отсутствие видеодорожки —
  `scripts/tests/test_media_downloads.py` (27 тестов).

## Риски и ограничения

- **Атрибуция и ShareAlike не отображаются автоматически.** CC BY требует
  указать автора и лицензию, CC BY-SA — ещё и распространять адаптацию на тех
  же условиях. Отчёт содержит `author`, `license` и `licenseUrl`, но очередь
  обязана вывести кредит в описании/шаблоне. Если это невозможно, используйте
  только CC0/public domain.
- **AI-фильтр — только метаданные.** Визуального определения AI-видео нет:
  оно потребовало бы модели и запрещённых вызовов LLM/vision. Pexels/Pixabay
  вообще не дают достоверного AI-флага; остаётся ручная проверка.
- **NASA — не безусловный public domain.** Возможны сторонние права, логотипы
  и узнаваемые люди; коммерческое использование не должно подразумевать
  одобрение NASA. Это отмечено в отчёте, но не может быть проверено кодом.
- **ESA в основном некоммерческая.** Стандартная лицензия отклоняется; проходят
  только редкие материалы с явной CC-лицензией.
- **Internet Archive требует явной лицензии.** Многие элементы без
  `licenseurl`/`rights` отклоняются, даже если лежат в открытой коллекции.
- **Dareful заблокирован.** Cloudflare 403 без API; обход через Playwright
  запрещён. Источник не подключён.
- **Прямые ссылки могут меняться.** Каждый запуск заново получает URL и
  проверяет метаданные; кэшировать ссылки без повторной проверки нельзя.
- **Порог 540 px — минимум, а не цель.** Старые гейты Python-конвейера
  (1080×1920) не ослаблены. Для шаблонов Reels предпочтителен tier
  `preferred` (≥720), а 540 использовать только как исключение.
- **ffprobe по URL может прочитать больше метаданных, чем ожидается.** Это
  сетевой расход; лимит `--max-seconds` и `--limit` ограничивают запуск.
- **Сетевой guard не заменяет allowlist хостов.** Он запрещает http и редиректы
  на не-https, но не проверяет частные IP/DNS-rebinding. Пока ссылки приходят
  только из доверенных API провайдеров, это приемлемо; для пользовательских
  URL понадобится allowlist и проверка адресов на уровне соединения.
- **downloadMedia не подключён к CLI/очереди.** Его проверки сработают только
  там, где загрузчик реально вызывают; текущая интеграция growth-бота ищет
  кандидатов через `cli.mjs search` и байты не скачивает.
- **Wikimedia API периодически отвечает `cirrussearch-too-busy-error` или
  таймаутом.** Источник изолирован; при массовом сбое запуск не падает.
- **Pexels/Pixabay требуют ключей.** Ключи не читаются из репозитория и не
  выводятся в отчёте; для Pixabay ключ в query-строке, ошибки URL чистятся.
- **В этом checkout нет кода Reels/Images, Telegram или очереди.** Новый слой
  не меняет существующий `video_pipeline.py`; сам production-конвейер живёт в
  отдельном репозитории (см. следующий раздел).

## Подключение к production-агенту (18.12.2026)

Фактический Python-конвейер Reels/Images — не в этом репозитории, а в
`yoursanctuary-growth-bot`, ветка `main`, локальный checkout
`..\yoursanctuary-growth`. Точка поиска исходников — `licensed_media.acquire_verified`,
который через `_cache_api` вызывает `stock_media.StockAggregator`; фото и видео
проходят одни и те же проверки до загрузки.

В агентском репозитории Node-резолвер скопирован в `scripts/stock/` (CI
выкачивает только этот репозиторий). Python вызывает
`stock_media.node_stock_search` (`node scripts/stock/cli.mjs search --json`),
читает только массив `accepted` и повторно прогоняет свои проверки качества,
лицензии, доменов и происхождения. Pexels/Pixabay получают из
`StockAggregator` те же ключи, что уже настроены; при пустом ключе провайдер
пропускается и в Python, и в Node. Dareful остаётся `manual` с причиной 403.
AI-фильтр остаётся метаданным, визуальный допуск спорных случаев — на
рецензенте. Поля `author`, `license`, `license_url`, `source_page`,
`license_obligations` и `quality_tier` проходят в отчёт, чтобы кредиты CC BY /
BY-SA можно было добавить в описание. Production, Telegram и очередь при
интеграции не запускались.

## GitHub Actions: минуты для private-репозитория

Проверено 18.12.2026 по официальным страницам GitHub:

- [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions):
  для private-репозиториев тариф даёт ежемесячный включённый compute-кредит:
  GitHub Free — $12, GitHub Pro/Team — $18; он выражается в деньгах, а не в
  фиксированных минутах.
- [Actions runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing):
  Linux 2-core — $0.006/мин; Linux 1-core — $0.002/мин. Это цены за минуты
  сверх включённого кредита.

Отсюда:

| План | Включённый кредит | Эквивалент Linux 2-core |
| --- | --- | --- |
| GitHub Free | $12/мес | 2 000 минут |
| GitHub Pro / Team | $18/мес | 3 000 минут |

Наш поиск (`--max-seconds 90`) в worst case стоит `0.09 × $0.006 = $0.00054`
за запуск; 100 запусков — около $0.054 сверх включённого кредита. Тесты
добавлены в существующий `media-ci` и занимают секунды. Новых workflow,
расписаний и очередей нет.

Отдельный риск — старый `.github/workflows/video_pipeline.yml`: у него
`timeout-minutes: 350` и еженедельное расписание. Если репозиторий станет
private, один полный запуск в худшем случае стоит `350 × $0.006 = $2.10`, а
четыре недельных — до $8.40/мес; это ещё помещается в $12, но manual/smoke
запуски и хвост других workflow могут вывести за лимит. Для private-режима
разумно оставлять production-конвейер ручным или сначала запускать
search-only аудит.

Сейчас репозиторий публичный, поэтому стандартные GitHub-hosted Linux-раннеры
для него бесплатны; расчёт выше — сценарий на случай смены видимости.
