# Плавное зацикливание видео — crossfade петли через скрытый ghost-слой (v218)

- Дата: 2026-12-22.
- Ветка: `main`, коммит `53c2cf1`.
- Shell: `217 → 218` (`sanctuary-shell-v218`).
- Видеофайлы S3, APK/AAB, `versionCode` и RuStore не менялись.

## 1. Реализация

- `app/index.html`: добавлен скрытый слой
  `<video id="loopGhostVideo" class="loop-ghost-video" muted playsinline ... aria-hidden="true" preload="none">`.
  Он вложен в `.video-slots` рядом с двумя штатными слотами, но не является
  `#playerCurrent`/`#playerNext` и не участвует в свайпах.
- `app/style.css`: `.loop-ghost-video` — `position:absolute; inset:0; width:100%;
  height:100%; object-fit:cover; pointer-events:none; opacity:0; z-index:2;
  filter:none`. Классы `is-loop-visible` и `.player-video.is-loop-fading`
  задают кроссфейд. Слой лежит над обоими слотами и под затемнением
  `.video-slots::after`, не меняет раскладку stage и не делит экран.
- `app/player.js`, `window.SanctuaryPlayer`:
  - `LOOP_XFADE_S = 0.5` — длительность растворения; визуальный цикл 7-секундного
    ролика становится примерно 6.5 с.
  - `armLoopCrossfade()` — за 1.8 с до конца ролика тихо готовит ghost с тем же
    `src` (`preload="none"` в покое, `preload="auto"` и `load()` только при
    приближении шва), ставит его на 0 и планирует старт за `LOOP_XFADE_S` до конца.
  - `beginLoopCrossfade()` — при спокойном просмотре запускает ghost с 0, снимает
    `loop` с основного слота и одновременно меняет opacity: ghost `0 → 1`,
    основной `1 → 0`.
  - `prealignLoopHandback()` — во время растворения переводит основной слот на
    тот же момент, что и ghost, чтобы после шва не было обратного скачка.
  - `completeLoopCrossfade()`/`stepLoopHandback()`/`finishLoopHandback()` —
    возвращают основной слот в кадр на том же моменте, останавливают и скрывают
    ghost, возвращают `loop` и стабильное состояние. Свайповый `#playerNext`
    не переписывается.
  - `cancelLoopCrossfade()` вызывается на `pointerdown`/`touchstart`/`mousedown`,
    `show()`/`applyShow()`, `intend()`, `pause()`, `reset()`, `freezeForFinale()`,
    `setRate()` (включая hold 0.45x), `visibilitychange`/`blur`/`pagehide`,
    ошибку текущего слоя и ошибку ghost. Кроссфейд снимается сразу, ghost
    скрывается, а штатный свайп/пауза продолжают работать.
  - Гейт `loopCrossfadeGate()` отключает кроссфейд при `rawFate`, reduced motion,
    скрытой вкладке, паузе/заморозке, pending/promoting/loopInFlight/hi-res,
    активном drag (`intentClip`), pointer-down, rapidTempo или storm, выходе из
    кадра, `readyState < 3`, seek, `current.loop === false` и при неготовой
    длительности. Если ghost не успел, вызывается штатный `loop`/ручной fallback.
  - `primeLoopGhostSource()` держит на ghost тот же `src`, что у текущего ролика,
    но не держит лишний декодер: `preload="none"` до окна подготовки.
  - `resetLoopGhostForScene()` отменяет кроссфейд и сбрасывает старый `src` при
    смене сцены; `releaseLoopGhostSource()` освобождает его в `reset()`.
  - `reapSurplusSlots()` не удаляет `#loopGhostVideo`.

## 2. Проверки

```text
node scripts/check_app.js
  OK 2025 checks

node scripts/check_app.js --online
  OK 3180 checks (including the online media pass)

node scripts/check_mobile_shell.js
  EXIT=0
  LOOP_CROSSFADE_PASS 320 {"clip":"p02-01","duration":15.042,"frames":13,"blended":11}
  LOOP_SECOND_PASS 320 {"paused":false,"loop":true,"ghostVisible":false,"ghostPaused":true,"ghostOpacity":"0"}
  LOOP_SWIPE_PASS 320 {"from":"p02-01","to":"p02-02"}
  LOOP_CROSSFADE_PASS 390 {"clip":"p02-01","duration":15.042,"frames":13,"blended":10}
  LOOP_SECOND_PASS 390 {"paused":false,"loop":true,"ghostVisible":false,"ghostPaused":true,"ghostOpacity":"0"}
  LOOP_SWIPE_PASS 390 {"from":"p02-01","to":"p02-02"}
  MOBILE_SHELL_OK (emulated viewport, 4x CPU throttle, external requests held)

node scripts/check_buffer.js
  OK 30 checks
```

`check_mobile_shell.js` теперь проверяет:
- ghost является третьим абсолютным полноэкранным cover-слоем и не виден в покое;
- во время кроссфейда снимаются кадры через `MutationObserver` (13 кадров,
  в 10–11 из них оба слоя имеют промежуточную opacity);
- каждый из трёх video-слоёв остаётся `position:absolute`, `object-fit:cover`,
  `transform:none` и занимает весь viewport, одновременно видимы не более двух;
- два спокойных цикла подряд, затем свайп во время растворения: ghost скрывается
  и останавливается, кадр меняется на следующий;
- после свайпа штатная проверка HUD/свайпов/геометрии проходит.

`scripts/check_cellular_video.js` по-прежнему имеет 5 падений, идентичных
чистому `HEAD` до v218 (5 failed baseline и 5 failed после изменения); к этому
фиксу они не относятся.

## 3. Выкладка

- Коммит `53c2cf1 feat(video): crossfade the loop on a hidden ghost layer (v218)`
  отправлен в `origin/main`.
- S3: `python scripts/deploy_app.py --apply --backup-dir docs/deploy-before-2026-12-22`
  → `DEPLOY OK files 32 backed_up 15`, публичная проверка текстов прошла.
- Бэкап старых объектов S3: `docs/deploy-before-2026-12-22/`.
- Live-проверка `https://digital-sanctuary.website.twcstorage.ru/`:
  `index.html` содержит `player.js?v=218` и `loopGhostVideo`; нет `?v=217`;
  `player.js` содержит `LOOP_XFADE_S = 0.5`, `armLoopCrossfade`,
  `onLoopPointerStart`; `style.css` содержит `.loop-ghost-video` и
  `.player-video.is-loop-fading`; `sw.js` — `VERSION = '218'` и
  `sanctuary-shell-v218`; `manifest.json` и `diagnostics.js` — v218.
- Live-прогон в Chromium на живом 7-секундном ролике `p02-01` (390×844 и
  320×640, `?route=journey`): ghost получает тот же `src`, что и текущий слот;
  кроссфейд наблюдается (`seen: true`), снято 3 кадра, в 2 из них оба слоя
  имеют промежуточную opacity; все три видео-слоя остаются абсолютными
  полноэкранными cover-слоями без transform, одновременно видимы не более двух;
  после шва `loop: true`, ролик играет, ghost скрыт, остановлен и `opacity: 0`;
  ошибок консоли и исключений — 0.
- Лендинг GitHub Pages `https://yoursanctuary.ru/` отвечает 200, CTA ведёт на
  рабочее приложение, плеера/ghost в лендинге нет. Лендинг не менялся.
- Во время выкладки синхронизировались и уже отстававшие на S3 файлы из
  текущего `main`: `audio.js`, `buffer.js`, `videos-data.js`, `videos-pexels.js`,
  `videos-unified.js`, `privacy.html` и лицензии шрифтов. Их содержимое в этом
  коммите не редактировалось.
- S3-медиа (`new_relise_v2/`, audio-архивы и т. п.) не загружались и не удалялись.
- APK/AAB не пересобирались, `versionCode` не менялся, в RuStore ничего не
  загружалось.
