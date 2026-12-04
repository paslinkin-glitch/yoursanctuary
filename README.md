# Yoursanctuary — видеоконвейер

Один Python-скрипт `video_pipeline.py`, который ищет свободные по лицензии видео
по пяти категориям проекта, скачивает их, приводит строго к стандарту
**1080×1920, 30 fps, 7 секунд, H.264, yuv420p, без звука, faststart, SDR Rec.709**
и складывает исходники и результаты **в папку на вашем компьютере**:

```
C:\!Deepseek Harness\yoursanctuary-video\
  ORIGINALS\<категория>\<id>-<название>.<расширение>
  PROCESSED\<категория>\<id>.mp4
  REPORTS\catalogue.csv
  REPORTS\sources.csv
  REPORTS\state.json
```

Timeweb S3 больше не обязателен: если он всё-таки нужен, запустите с флагом
`--s3` (или задайте `storage.backend = "s3"` в `config.json`).

Скрипт работает и на вашем компьютере, и в GitHub Actions. В облаке локальной
папкой считается `/home/runner/video-out`, а готовые ролики упаковываются в
артефакт `sanctuary-clips`, который скачивается одним архивом.

Никакого ИИ: нет нейросетей, компьютерного зрения, распознавания объектов и
анализа кадров. Категория определяется только по поисковому запросу, названию и
описанию источника. Обработка — только техническая: FFmpeg, FFprobe, SHA-256,
файловая система.

---

## 1. Что лежит в проекте

| Файл | Назначение |
| --- | --- |
| `video_pipeline.py` | весь конвейер: поиск, скачивание, проверка, FFmpeg, сохранение файлов, CSV, состояние |
| `sources.json` | 50 источников и режим работы каждого |
| `config.json` | поисковые запросы, фильтры, лимиты расходов, папка сохранения, параметры кодирования |
| `requirements.txt` | зависимость Python (только `boto3`, и только для режима `--s3`) |
| `.github/workflows/video_pipeline.yml` | облачный запуск: вручную и по расписанию |
| `README.md` | эта инструкция |

Видеофайлы в GitHub не попадают: они сохраняются в папку
`C:\!Deepseek Harness\yoursanctuary-video` (или в S3, если включить `--s3`).

---

## 2. Как загрузить файлы скрипта в GitHub

Вариант А — через веб-интерфейс GitHub:

1. Откройте репозиторий `paslinkin-glitch/yoursanctuary`.
2. Кнопка **Add file → Upload files**.
3. Перетащите `video_pipeline.py`, `sources.json`, `config.json`, `requirements.txt`.
4. В **Commit changes** напишите, например, `video pipeline` и нажмите **Commit**.
5. Отдельно создайте папку workflows: **Add file → Create new file**, в имени
   напишите `.github/workflows/video_pipeline.yml`, вставьте содержимое файла и
   сохраните.

Вариант Б — через git:

```bash
git add video_pipeline.py sources.json config.json requirements.txt README.md
git add .github/workflows/video_pipeline.yml
git commit -m "video pipeline"
git push origin main
```

Если файлы лежат в подпапке (например `pipeline/`), ничего менять не нужно:
все пути внутри скрипта считаются от его собственного расположения, а рабочая
папка `work/` и отчёты `reports/` создаются рядом с ним.

---

## 3. Куда сохраняются файлы

По умолчанию — в папку на вашем компьютере. Адрес задаётся в `config.json`:

```json
"storage": {
  "backend": "local",
  "local_root": "C:\\!Deepseek Harness\\yoursanctuary-video"
}
```

или флагом `--local-root "D:\\video"` при запуске. Структура папки:

```
<local_root>/
  ORIGINALS/<категория>/<id>-<название>.<расширение>
  PROCESSED/<категория>/<id>.mp4
  REPORTS/catalogue.csv
  REPORTS/sources.csv
  REPORTS/state.json
```

Исходник после обработки не удаляется. `state.json` — простая память между
запусками: что уже скачано и обработано, хеши, позиция продолжения. Именно
поэтому повторный запуск не качает одно и то же дважды.

**Timeweb S3 (необязательно).** Если файлы нужны в облаке, запустите с `--s3`
или поставьте `"backend": "s3"`. Тогда работают секреты
**Settings → Secrets and variables → Actions**:

| Секрет | Обязателен | Значение |
| --- | --- | --- |
| `S3_ENDPOINT` | для `--s3` | `https://s3.twcstorage.ru` |
| `S3_BUCKET` | для `--s3` | имя бакета |
| `S3_ACCESS_KEY` | для `--s3` | ключ доступа |
| `S3_SECRET_KEY` | для `--s3` | секретный ключ |
| `S3_REGION` | нет | по умолчанию `ru-1` |
| `PIXABAY_API_KEY` | нет | включает источник Pixabay |
| `PEXELS_API_KEY` | нет | включает источник Pexels (бесплатный ключ на pexels.com/api) |
| `COVERR_API_KEY` | нет | включает источник Coverr |

В коде, CSV, логах и репозитории секретов нет. Скрипт читает их только из
переменных окружения, которые подставляет workflow.

---

## 4. Как запустить через GitHub Actions

1. Вкладка **Actions** → **video pipeline**.
2. Кнопка **Run workflow**.
3. Параметры:

| Параметр | Что делает |
| --- | --- |
| `mode` | `full` — обычный прогон; `smoke` — по одному ролику с каждого автоматического источника (проверка связки) |
| `category` | ключи или номера категорий через запятую, пусто — все пять |
| `source` | id источников через запятую, пусто — все автоматические |
| `max_found` | потолок найденных материалов за запуск, `0` — значение из `config.json` |
| `max_downloads` | потолок скачиваний за запуск, `0` — значение из `config.json` |
| `upload` | сохранять ли файлы (`true`/`false`) |
| `storage` | `local` — сложить ролики в артефакт `sanctuary-clips`; `s3` — загрузить в Timeweb S3 |
| `dry_run` | только поиск, без скачивания, кодирования и сохранения |

Расписание тоже включено: каждый понедельник в 04:00 UTC. Если не нужно —
удалите блок `schedule` в workflow.

Первый прогон лучше делать так: `mode = smoke`, `upload = true`. Он покажет по
каждому источнику, работает ли поиск и скачивание, и займёт несколько минут.

---

## 5. Где смотреть результаты

1. **Папка на компьютере**:
   `C:\!Deepseek Harness\yoursanctuary-video\PROCESSED\<категория>\` — готовые
   ролики, `ORIGINALS\<категория>\` — исходники, `REPORTS\catalogue.csv` — каталог.
2. **GitHub Actions** (если запускали в облаке): артефакт `sanctuary-clips` —
   архив с `PROCESSED` и `REPORTS`, хранится 3 дня; артефакт `pipeline-reports` —
   CSV и лог, 14 дней. Скачайте архив и распакуйте в
   `C:\!Deepseek Harness\yoursanctuary-video`.
3. **Лог запуска**: по каждому источнику видно `found / down / processed / saved`
   и причину ошибки.

Колонки каталога: id, категория, сцена/запрос, название, источник, автор, ссылка
на страницу, прямая ссылка на файл, разрешение, длительность, fps, размер
исходника, SHA-256, статус скачивания, статус обработки, путь исходника,
путь результата, причина ошибки, лицензия, ссылка на лицензию, параметры
готового файла, факт удаления звука, даты и id запуска.

Колонки `original_s3_path` и `processed_s3_path` названы так по историческим
причинам: при локальном хранении в них лежит полный путь на диске, при `--s3` —
адрес `s3://bucket/key`.

Статусы обработки: `PROCESSED` — готово и сохранено, `PROCESSED_LOCAL_ONLY` —
готово, но сохранение отключено (`--no-upload`), `REJECTED` — не прошло по
техническим требованиям, `NEEDS_REVIEW` — нужно посмотреть глазами,
`STORAGE_FAILED` — не удалось записать файл, `SKIPPED`/`DUPLICATE` — пропущено.

---

## 6. Источники: что работает автоматически, а что нет

Режимы в `sources.json`:

- `auto` — автоматический поиск и скачивание.
- `api_key` — то же, но нужен ключ из секретов.
- `manual` — только ручной просмотр: сайт не даёт стабильного автоматического
  доступа. В файле указана ссылка на поисковую страницу.
- `disabled` — автоматизация запрещена правами или условиями сервиса
  (платные библиотеки, YouTube, Vimeo и подобное).

| № | Источник | Режим | Почему так |
| --- | --- | --- | --- |
| 1 | Pexels | api_key | официальный видео-API: HTML-поиск отвечает 403 на серверные адреса, ключ `PEXELS_API_KEY` |
| 2 | Pixabay | api_key | официальный API видео, ключ `PIXABAY_API_KEY` |
| 3 | Mixkit | auto | страницы тегов + прямой файл: вертикальный 1080p, иначе 4K, который обрезается до 9:16 без растяжения |
| 4 | Coverr | api_key | публичный API требует бесплатный ключ |
| 21 | Wikimedia Commons | auto | MediaWiki API, лицензия берётся из метаданных |
| 22 | Internet Archive | auto | advanced search API + метаданные элемента |
| 23 | NASA Image and Video Library | auto | `images-api.nasa.gov` |
| 26 | Library of Congress | auto | JSON-вид каталога, только элементы с прямым видеофайлом; из GitHub Actions часто отвечает 429 и пропускается до конца прогона |
| 29 | Prelinger Archives | auto | тот же адаптер archive.org, коллекция `prelinger` |
| 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20, 24, 25, 27, 28, 31–38, 43 | Videvo, Vidsplay, Motion Places, Mazwai, Dareful, Life of Vids, Splitshire, Distill, Vecteezy, Freepik, Clipstill, Ignite Motion, Beachfront B-Roll, Free Nature Stock, Stock Footage for Free, NPS, NOAA, Europeana, Smithsonian, USGS, NOAA Ocean Exploration, NOAA Fisheries, NASA Earth Observatory, NASA SVS, EUMETSAT, ESA, MBARI, DVIDS | manual | нужен аккаунт, API-ключ, Vimeo-хостинг, защита от ботов или нестабильная вёрстка |
| 15, 30, 39, 40, 41, 42, 44–50 | Videezy, British Pathé, Monterey Bay Aquarium, National Geographic, YouTube, Vimeo, Pond5, Storyblocks, Artgrid, Filmsupply, Envato, Motion Array, Adobe Stock | disabled | платный контент или условия сервиса прямо запрещают скачивание |

Важно про Vecteezy: публичные превью у него с водяным знаком, поэтому скрипт его
не скачивает — это прямое требование технического задания.

Список честный: если источник помечен `manual` или `disabled`, скрипт не
притворяется, что качает оттуда. Он даже не тратит на него запросы.

---

## 7. Как добавить свои запросы

Откройте `config.json`, раздел `queries`. Ключ — папка категории:

```json
"queries": {
  "01_Entrance": [
    "winding mountain road disappearing into fog",
    "новая фраза на английском"
  ]
}
```

Правила простые:

- фразы только латиницей (скрипт проверяет это в `--self-test`);
- пишите то, что видно в кадре, а не настроение: «fog», «lake», «cliff», «rain»;
- 3–6 слов работает лучше длинных литературных фраз на стоках с тегами.

---

## 8. Как добавить новый источник

1. Добавьте запись в `sources.json` с уникальным `id` и номером.
2. Если у источника есть программный доступ — напишите функцию-адаптер в
   `video_pipeline.py` рядом с остальными `adapter_*` и зарегистрируйте её в
   словаре `ADAPTERS`.
3. Адаптер возвращает список кандидатов через `candidate(...)`:
   `item_id`, `title`, `page_url`, `file_url`, `author`, лицензия, размеры,
   длительность. Всё остальное — общая часть.
4. Если автоматического доступа нет, поставьте `mode: "manual"`, `adapter: null`
   и напишите причину в `note`.
5. Прогоните `python video_pipeline.py --self-test` — он проверит нумерацию,
   уникальность id, наличие адаптера и лицензии.

---

## 9. Ограничения расходов

Всё в `config.json`:

| Ключ | Смысл |
| --- | --- |
| `search.max_found_per_run` | сколько материалов искать за запуск |
| `search.max_steps_per_run` | сколько поисковых шагов делать за запуск (страховка от долгих прогонов) |
| `search.results_per_query` | сколько брать с одного запроса |
| `download.max_downloads_per_run` | сколько скачивать за запуск |
| `download.max_per_category_downloads` | сколько максимум брать в одну категорию |
| `download.max_per_source_category` | сколько максимум брать с одного источника в одну категорию |
| `filters.max_source_mb` | максимальный размер одного исходника |
| `download.max_total_source_mb` | максимальный общий объём скачивания |
| `download.max_concurrent_downloads` | сколько загрузок идёт одновременно |
| `download.download_retries` | число повторов при сетевых ошибках |
| `download.max_run_seconds` | время, после которого запуск аккуратно завершается |
| `enabled: false` в `sources.json` | отключает конкретный источник |

Запуск сам останавливается по любому из лимитов, а не «как получится».
Квоты категории и источника не дают одному стоку забрать весь прогон.

---

## 10. Запуск на своём компьютере (с сохранением файлов на диск)

Скрипту нужен только Python 3.10+ и FFmpeg в `PATH`.

**Шаг 1. FFmpeg** (один раз):

- Windows: `winget install Gyan.FFmpeg` — или скачать сборку с ffmpeg.org и
  добавить её папку `bin` в `PATH`;
- macOS: `brew install ffmpeg`;
- Ubuntu/Debian: `sudo apt-get install -y ffmpeg`.

Проверка: `ffmpeg -version` и `ffprobe -version` должны ответить версией.

**Шаг 2. Запуск:**

```powershell
cd "C:\!Deepseek Harness\yoursanctuary"
python video_pipeline.py --category 1 --max-downloads 10 --per-category-downloads 10
```

Всё найдётся в `C:\!Deepseek Harness\yoursanctuary-video\PROCESSED\01_Entrance`.
Другая папка: `--local-root "D:\video"`. Ключи источников — переменными
окружения (`$env:PIXABAY_API_KEY="..."`).

**Проверки без сети и без FFmpeg:**

```bash
python video_pipeline.py --self-test
python video_pipeline.py --mode smoke --source wikimedia --dry-run --no-upload
```

`--self-test` не ходит в сеть и не трогает видео: проверяет конфиг, 50
источников, запросы, математику кадрирования, фильтры, колонки CSV и отсутствие
ключей в файлах. `--dry-run` делает только поиск и пишет каталог.

**Если FFmpeg не установлен**, скрипт честно останавливается с кодом 2 и
сообщением `ffmpeg/ffprobe not found in PATH` — вместо того чтобы сохранить
битые файлы.

---

## 11. Что именно гарантирует обработка

- Кадрирование строго по центру до 9:16: `crop=trunc(ih*9/16/2)*2:trunc(ih/2)*2`,
  затем масштаб `1080:1920` Ланцошем. Никакого «умного» кадрирования и
  перемещения области кадра.
- Вертикальный исходник не кадрируется по композиции, только приводится к
  размеру.
- Поворот камеры из метаданных учитывается: размеры считаются по отображаемым
  осям, FFmpeg autorotate включён.
- Переменная частота кадров приводится к постоянным 30 fps (`fps=30`).
- Растягивания нет: после `crop` соотношение уже 9:16, `setsar=1` убирает
  анаморфные пиксели.
- Чёрных полос нет: нет `pad`, только `crop` + `scale`.
- Звук удаляется (`-an`), аудиодорожка в исходнике не сохраняется.
- `+faststart`, `-map_metadata -1`, `-colorspace/-color_primaries/-color_trc bt709`.
- Готовый файл проверяется FFprobe: размер, кодек, pix_fmt, отсутствие аудио,
  длительность 7.0 ± 0.15 с, 30 fps, `moov` перед `mdat`.
- Если 9:16-обрезка даёт меньше 1080 пикселей по ширине, файл не растягивается,
  а отклоняется (`REJECTED`) или помечается `NEEDS_REVIEW` — настройка
  `filters.reject_low_resolution`.
- Источник короче 9 секунд отклоняется: окно 2–9 с не заполняется повторами.

---

## 12. Повторный запуск и восстановление

- Дубликаты ловятся трижды: по id материала, по ссылке и по SHA-256 файла.
- Уже обработанные материалы не скачиваются снова.
- Состояние сохраняется после каждого шага и после каждого ролика, а также
  выгружается в `YOURSANCTUARY/REPORTS/state.json`.
- Следующий запуск читает состояние из REPORTS/state.json и продолжает с того места, где
  остановился; первая же строка плана продолжается с курсора.
- Если запуск прервали (отмена задачи, лимит времени), `SIGTERM` сохраняет
  состояние, а не теряет его.
- Ошибка одного материала или источника не роняет запуск: она попадает в CSV и
  в колонку `error`.

---

## 13. Что проверено в облаке

Каждый пункт ниже — результат реальных запусков в GitHub Actions, а не заявление.

| Проверка | Результат |
| --- | --- |
| Запуск скрипта в Actions | проходит, `--self-test` 334 проверки |
| Поиск по нескольким источникам | Mixkit, Pixabay, Wikimedia, Internet Archive, NASA, LOC, Prelinger |
| CSV-каталог | `reports/catalogue.csv` + `YOURSANCTUARY/REPORTS/catalogue.csv` |
| Скачивание | 15 файлов, исходники от 14 до 229 МБ |
| SHA-256 и дубли | повторный запуск не скачал ни одного уже готового файла |
| Горизонтальное видео | исходники 3840×2160 и 1920×1080 обрезаны по центру |
| Вертикальное видео | 1080×1920 и 2160×3840 без обрезки по композиции |
| Итоговый стандарт | 11 роликов: 1080×1920, 30.0 fps, 7.0 с (один 6.967 с), без звука, 0.6–8.3 МБ |
| Удаление звука | в готовых файлах аудиопотока нет (FFprobe) |
| Загрузка в S3 | `HTTP/2 200`, `video/mp4`, размеры совпадают |
| Повторный запуск | курсор перешёл со шага 6 на шаг 32, повторов нет |
| Восстановление после ошибки | битая загрузка NASA (4.3 ГБ) и блокировка LOC не остановили прогон |

Ограничения, которые видно в отчёте:

- **Pexels** и **Coverr** ждут бесплатный API-ключ (`PEXELS_API_KEY`,
  `COVERR_API_KEY`). Без ключа они честно показывают `NO_KEY`.
- **Library of Congress** из серверных сетей GitHub отвечает `429` с
  `Retry-After: 1200`; скрипт не ждёт 20 минут, а пропускает источник до конца
  прогона и пишет `BLOCKED`.
- **Pixabay, Wikimedia, Internet Archive** дают в основном горизонтальные
  клипы 1080p. Такие файлы отклоняются по правилу «не растягивать» и остаются в
  каталоге со статусом `SKIPPED` — это видимая часть работы, а не ошибка.
- **NASA** отдаёт мастера по 4 ГБ; скрипт берёт самый крупный файл, который
  проходит лимит размера, и проверяет размер до скачивания.
- Поворот камеры реализован и покрыт unit-проверками (`display_size`,
  autorotate FFmpeg), но повёрнутый исходник в тестовых прогонах не встретился.

## 14. Частые вопросы

**Почему часть источников не качает?** Они помечены `manual` или `disabled`:
аккаунт, платная лицензия, защита от ботов или условия сервиса. Это записано в
`sources.json` в поле `note`.

**Почему мало материалов по категории?** Стоковых вертикальных 9:16 клипов с
разрешением от 1080 по ширине после обрезки немного. Фильтр отбрасывает всё,
что пришлось бы растягивать. Ослаблять его не стоит — это качество ленты.

**Сколько стоит запуск?** Один запуск по умолчанию: до 10 скачиваний и до
2.5 ГБ трафика. Раннер GitHub Actions бесплатный для публичных репозиториев.

**Где проверить, что всё работает?** `mode = smoke` в Actions: по одному ролику
с каждого автоматического источника, полный цикл до сохранения файлов включительно.

### YS-012 music map

All cues are by Scott Buckley and released under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), which permits free
use, excerpting, adaptation and publication on the site with attribution.
The three new cues were taken from the beginning of each official recording,
trimmed to `0:00–0:12`, given a `1.0 s` fade-in, loudness-normalised to
`-21 LUFS` (`TP -3`, `LRA 7`) and a `1.2 s` fade-out, then encoded as
WebM/Opus `96 kbps` and M4A/AAC `128 kbps` in
`s3://digital-sanctuary/audio-ys012-v1/`.

| Scene | Cue | Official page | Licence | Excerpt | Processing |
| --- | --- | --- | --- | --- | --- |
| 01 | Undertow | [library](https://www.scottbuckley.com.au/library/undertow/) | CC BY 4.0 | existing excerpt | existing preview master |
| 02 | In This Moment | [library](https://www.scottbuckley.com.au/library/in-this-moment/) | CC BY 4.0 | existing excerpt | existing preview master |
| 03 | A Kind of Hope | [library](https://www.scottbuckley.com.au/library/a-kind-of-hope/) | CC BY 4.0 | existing excerpt | existing preview master |
| 04 | Life in Motion | [library](https://www.scottbuckley.com.au/library/life-in-motion/) | CC BY 4.0 | 0:00–0:12 | 1.0 s in, loudnorm, 1.2 s out; WebM/Opus + M4A/AAC |
| 05 | silence after scene 4 | — | — | — | the scene 4 cue fades for 1.6 s on 4 → 5 |
| 06 | The Distant Sun | [library](https://www.scottbuckley.com.au/library/the-distant-sun/) | CC BY 4.0 | existing excerpt | existing preview master |
| 07 | Never Dying | [library](https://www.scottbuckley.com.au/library/never-dying/) | CC BY 4.0 | 0:00–0:12 | 1.0 s in, loudnorm, 1.2 s out; WebM/Opus + M4A/AAC |
| 08 | I Walk With Ghosts | [library](https://www.scottbuckley.com.au/library/i-walk-with-ghosts/) | CC BY 4.0 | existing excerpt | existing preview master |
| 09 | First Snow | [library](https://www.scottbuckley.com.au/library/first-snow/) | CC BY 4.0 | 0:00–0:12 | 1.0 s in, loudnorm, 1.2 s out; WebM/Opus + M4A/AAC |
| 10 | The Long Dark | [library](https://www.scottbuckley.com.au/library/the-long-dark/) | CC BY 4.0 | existing excerpt | existing preview master |

Preview: `?ys009=swap&clean=1` — the clean route over the first ten forest
scenes with the final cue map.


### 20-shot storyboard preview

Open `index.html?story=14&clean=1`. The `story=14` flag keeps the
existing test address; the route now has twenty scenes. The default
60-scene feed keeps its own order and audio. The storyboard has a
separate session timer and sound preference, short RU/EN captions on key frames,
and the fog gesture on scene 5. It ends after Niagara on scene 20. Scene 13 is rain on glass, drawn over
existing catalogue clip sc-03. The overlay clears when leaving the scene,
and reduced-motion mode renders still droplets.

The preview uses the Scott Buckley excerpts credited above. Each episode has one
continuing musical theme, with a crossfade at the next episode. Music starts
with the displayed video and keeps playing through the fog and rain gestures.
Production audio routing is independent.

| Scenes | Episode | Theme |
| --- | --- | --- |
| 1–2 | Opening | In This Moment |
| 3–4 | Forest path | Life in Motion |
| 5–6 | Resistance | The Long Dark |
| 7–9 | Warmth and encounter | A Kind of Hope |
| 10–13 | Loss and separation | I Walk With Ghosts |
| 14–16 | Toward the mountains | Never Dying |
| 17–19 | Sea and storm | Undertow |
| 20 | Niagara | The Distant Sun |

Scenes 1–4 and 16–19 are eight new Pexels shots,
encoded by `.github/workflows/build.yml` (`mode: story14`) into
`mp4-720-story14/` and `mp4-1080-story14/`. The other twelve scenes
reuse the existing catalogue objects. `px-4k-06` keeps its existing
720p and 1080p renditions. The two new renditions share one centre
crop, and every upload stays under its own test-version key.

Only scene 10 starts with `saturate(0.88)` and a 200 ms opacity
overlap; the 16 → 17 → 18 joins carry neutral crop and brightness
settings, and 19 → 20 is a direct cut. All other joins keep the
player's normal transition. Later joins wait for the first frame of
the next scene, a fast swipe cancels the previous effect, and reduced
motion falls back to a direct cut.
