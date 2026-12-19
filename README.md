# YOURSANCTUARY

Проект разделён на два независимых веб-сайта.

| Каталог | Назначение |
| --- | --- |
| `app/` | PWA-приложение; целевой поддомен `app.yoursanctuary.ru`, сейчас работает на S3 |
| `landing/` | Лёгкий лендинг для основного домена `yoursanctuary.ru` |
| `scripts/`, `video_pipeline.py`, `.github/workflows/` | Обслуживание, сборка и CI/CD; на хостинг не загружаются |

## Структура приложения (`app/`)

| Компонент | Назначение |
| --- | --- |
| `index.html`, `style.css`, `app.js` | Интерфейс и сценарии приложения |
| `player.js` | Воспроизведение и предварительная загрузка видео |
| `audio.js` | Звуковой движок |
| `videos-data.js`, `videos-pexels.js`, `videos-unified.js` | Каталоги, используемые приложением |
| `sw.js`, `manifest.json` | PWA, кеширование и установка |
| `assets/`, `fonts/` | Локальные ресурсы |
| `scripts/check_app.js` | Актуальные автоматические проверки |

## Размещение на Timeweb

- Содержимое `app/` загружается в корень сайта; пока поддомен не поднят, рабочий
  адрес приложения — `https://digital-sanctuary.website.twcstorage.ru/`.
- Содержимое `landing/` загружается в корень сайта `yoursanctuary.ru`.
- Файлы и каталоги из корня репозитория (`scripts/`, `video_pipeline.py`,
  `.github/`, каталоги сборки, `*.json`-каталоги) на хостинг не загружаются.
- Пока DNS основного домена указывает на GitHub Pages, в корне лежит временная
  копия `landing/` (`index.html`, `privacy.html`, `og-preview.png`,
  `robots.txt`, `sitemap.xml`, `.well-known/`). Это fallback; после перевода
  домена на Timeweb корневые копии можно удалить, а `landing/` загрузить в
  корень сайта.
- Публикация GitHub Pages ограничена лендингом: `_config.yml` исключает `app/`,
  `landing/`, `scripts/`, `docs/`, `marketing/`, `README.md`, `.gitignore`,
  `video_pipeline.py` и другие служебные файлы. `CNAME` и `.well-known/`
  остаются доступными.
- Кнопка «Войти» в корневой копии и в `landing/index.html` ведёт на рабочий
  S3-адрес `https://digital-sanctuary.website.twcstorage.ru/`; целевой
  поддомен `app.yoursanctuary.ru` подключится после настройки CDN.
- В корне лежит временный `sw.js`-kill-switch: он удаляет старый service worker
  основного домена и сам отключается. Из публикации GitHub Pages он исключён;
  старый worker снимается встроенным скриптом лендинга. На Timeweb он не
  загружается.

`app/manifest.json` открывает приложение с корня поддомена (`start_url: "/"`,
`scope: "/"`), а service worker хранит оболочку по относительным адресам и не
выходит за пределы origin приложения. `landing/index.html` не содержит
манифеста, service worker и скриптов приложения; на нём подключены только
лёгкие счётчики Яндекс.Метрики и Google Analytics 4 с проверкой DNT.

## Проверка перед выпуском

Требуется Node.js 22. Установка npm-зависимостей не требуется.

```sh
node scripts/check_app.js
```

Дополнительная проверка доступности медиа (требует сети):

```sh
node scripts/check_app.js --online
```

Автоматическая проверка не заменяет тестирование на реальных устройствах.
Версии ресурсов в HTML и service worker должны быть согласованы.

## Обслуживание медиа

[Порядок обслуживания и карта веток](docs/maintenance.md).

[Пул стоковых источников для Reels/Images](docs/stock-sources.md) — независимый
Node-резолвер с проверкой лицензий, AI/preview-фильтрами и отчётом. Он подключён
как дополнительный источник поиска в production-агенте `yoursanctuary-growth-bot`
(ветка `main`); production, Telegram и очередь при этом не запускаются.

[Инструкция по видеоконвейеру](docs/media-pipeline.md) содержит исторические
и ручные операции подготовки медиа. Не запускайте операции записи или удаления
в S3 как часть обычной проверки приложения. Старые версионные тесты
check_v15, check_v27 и check_v35 сохранены в истории Git; для текущего
приложения используйте check_app.js.

## Music

`audio.js` mixes two streaming layers under one master bus: the score and a
quieter ambience bed. Journey and To the Stars each run on seven self-contained
episode tracks in `audio-v2/music/story/`: the first is 14 s, the other six are
21 s. Every episode is a native looping element, so moving between frames inside
one block keeps the same key and never seeks or changes `playbackRate`. The key
changes only at the approved episode boundaries, where the standard 1.0 s
`startTheme` / `fadeVoice` crossfade hands over the score. The Fate circle keeps
its seven looping takes unchanged.

The fourteen episode files are clean AAC-LC, 48 kHz, stereo, 192 kbit/s. They
preserve the owner's source edges and are level-matched with a linear gain to
-19 LUFS (no compressor or limiter, true peak well below -1.5 dBFS). The old
140 s `journey_master` and `stars_master` objects remain on S3 as reserve and
are no longer referenced by the scene tables. `.github/workflows/build-story-masters.yml`
is now a manual verification-only workflow and never writes to S3.

The legacy music masters live in `audio-v2/music/`, rendered by
`scripts/build_audio_v2.py` through `.github/workflows/build-audio-v2.yml`
from the owner's own takes in `source-audio-v2/`. They are normalised to
`-16 LUFS` at `160 kbps`; ambience is normalised to the same loudness at
`128 kbps`, held 18 dB lower by the engine (`AMB_OFFSET_DB = 18`), above the
designer's 8–12 dB band, and handed over in `0.75 s`. The field recordings are
dense and read louder than the low score on a phone speaker, so 18 dB of
electrical offset is what keeps the music clearly on top there.

### Frame blocks

| Frames | Journey block | Stars block |
| --- | --- | --- |
| 01–02 | entrance | awakening |
| 03–05 | the path | the descent |
| 06–08 | the obstacle | the abyss |
| 09–11 | the meeting | purification |
| 12–14 | the loss | the ascent |
| 15–17 | the path again | the light |
| 18–20 | the absorption | rebirth |

### The Fate circle

The sixty-frame circle uses the seven looping takes, never a story episode or old master, and
plays each take exactly once: Wayfarer 01–09, Tension 10–17, The Abyss 18–30,
Dark Stars 31–38, Rising Stars 39–46, Starlight 47–54, Hope 55–60.

### Ambience

The second layer follows the picture and never competes with the score:

| Bed | Scenes |
| --- | --- |
| Hearth (`fire`) | the Fate hearth frames and Stars 06–08 |
| Forest wind (`wind`) | trails, clearings, ridges, the climb; Journey 01–05, Stars 15–17 |
| Rain (`rain`) | the spruce rain, the Pexels rain frame |
| River (`river`) | rivers, lakes, waterfalls, inland water |
| Ocean (`ocean`) | cliffs, storms, waves, Niagara, the coast; Journey 18–20 |
| Night wood (`night`) | fog, moss and dark forest frames |
| Space (`space`) | the stars route, never its luminous day frames 15–17 |

The complete scene tables are `SCENE_MUSIC` and `SCENE_AMB` in `audio.js`;
`scripts/check_app.js` walks all three routes against them.

