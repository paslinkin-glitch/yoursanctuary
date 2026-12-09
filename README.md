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

`audio.js` mixes two streaming layers under one master bus: the score and a
quieter ambience bed. Every layer is fetching a single AAC-LC `.m4a` loop that
was folded seamless in the cloud, so a theme is never restarted while it sounds
and two themes always overlap through a 2.2 s / 1.8 s crossfade.

All masters live in `audio-v2/music/` and `audio-v2/amb/` of
`s3://digital-sanctuary`, rendered by `scripts/build_audio_v2.py` through
`.github/workflows/build-audio-v2.yml` from the owner's own takes in
`source-audio-v2/`. Music is normalised to `-16 LUFS` at `160 kbps`; ambience is
normalised to the same loudness at `128 kbps` and held 10 dB lower by the engine
(`AMB_OFFSET_DB = 10`), inside the approved 8–12 dB window.

| Scenes | Theme |
| --- | --- |
| 01–04 | Wayfarer |
| 05–09 | Tension |
| 10–15 | The Abyss |
| 16–20 | Hope |

### To the Stars

| Scenes | Theme |
| --- | --- |
| 01–06 | Dark Stars |
| 07–12 | Rising Stars |
| 13–17 | Starlight |
| 18–20 | Hope |

### The Fate circle

The sixty-frame Pexels circle walks the same arc twice: Wayfarer 01–06,
Tension 07–17, The Abyss 18–30, Hope 31–46, Wayfarer 47–54, Hope 55–60.

### Ambience

The second layer follows the picture and never competes with the score:

| Bed | Scenes |
| --- | --- |
| Hearth (`fire`) | the journey cave, frame 01 |
| Forest wind (`wind`) | trails, clearings, ridges, the climb |
| Rain (`rain`) | the spruce rain, the Pexels rain frame |
| River (`river`) | rivers, lakes, waterfalls, inland water |
| Ocean (`ocean`) | cliffs, storms, waves, Niagara, the coast |
| Night wood (`night`) | fog, moss and dark forest frames |
| Space (`space`) | every frame of the stars route |

The complete scene tables are `SCENE_MUSIC` and `SCENE_AMB` in `audio.js`;
`scripts/check_app.js` walks all three routes against them.

