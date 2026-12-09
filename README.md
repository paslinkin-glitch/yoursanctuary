# YOURSANCTUARY

Веб-приложение (PWA) проекта [yoursanctuary.ru](https://yoursanctuary.ru/).

## Структура

| Компонент | Назначение |
| --- | --- |
| `index.html`, `style.css`, `app.js` | Интерфейс и сценарии приложения |
| `player.js` | Воспроизведение и предварительная загрузка видео |
| `audio.js`, `mist.js` | Звуковой движок и визуальный эффект |
| `videos-data.js`, `videos-pexels.js`, `videos-unified.js` | Каталоги, используемые приложением |
| `sw.js`, `manifest.json` | PWA, кеширование и установка |
| `assets/`, `fonts/` | Локальные ресурсы |
| `scripts/check_app.js` | Актуальные автоматические проверки |
| `scripts/`, `video_pipeline.py`, `.github/workflows/` | Обслуживание и формирование медиакаталогов |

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

[Инструкция по видеоконвейеру](docs/media-pipeline.md) содержит исторические
и ручные операции подготовки медиа. Не запускайте операции записи или удаления
в S3 как часть обычной проверки приложения. Старые версионные тесты
check_v15, check_v27 и check_v35 сохранены в истории Git; для текущего
приложения используйте check_app.js.

## Music

Every production episode runs one continuous Scott Buckley composition. Each
theme is a shortened and faded excerpt prepared for web playback, encoded as
WebM/Opus with an M4A/AAC fallback:

| Scenes | Composition |
| --- | --- |
| 01–02 | Aurora |
| 03–04 | Life in Motion |
| 05–06 | The Long Dark |
| 07–09 | A Kind of Hope |
| 10–13 | I Walk With Ghosts |
| 14–16 | Undertow |
| 17–19 | Never Dying |
| 20 | The Distant Sun |

All eight compositions are by Scott Buckley, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The source library is
[scottbuckley.com.au/library](https://www.scottbuckley.com.au/library/); the
opening theme is [Aurora](https://www.scottbuckley.com.au/library/aurora/).

### To the Stars

The five-episode route uses one continuous Scott Buckley theme per episode.
The excerpts are published under `releases/ys-stars/audio/` as WebM/Opus and
M4A/AAC, prepared by `.github/workflows/build-stars-audio.yml`:

| Scenes | Composition |
| --- | --- |
| 01–04 | [Shadows and Dust](https://www.scottbuckley.com.au/library/shadows-and-dust/) |
| 05–08 | [Penumbra](https://www.scottbuckley.com.au/library/penumbra/) |
| 09–13 | [Ephemera](https://www.scottbuckley.com.au/library/ephemera/) |
| 14–17 | [The Climb](https://www.scottbuckley.com.au/library/the-climb/) |
| 18–20 | [Adrift Among Infinite Stars](https://www.scottbuckley.com.au/library/adrift-among-infinite-stars/) |

All five compositions are by Scott Buckley, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Attribution format:
`'<title>' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au`.
The Climb excerpt stops before its orchestral chorus; Adrift Among Infinite
Stars fades out with the final held frame.
