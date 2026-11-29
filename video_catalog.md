# Yoursanctuary — fresh 30-scene vertical 4K catalog (v9)

Built **2026-11-29 13:31 UTC** on GitHub Actions (`ubuntu-latest`). The catalog was rebuilt from scratch: `videos.json` and `videos-data.js` contain only the thirty new scenes `sc-01` … `sc-30`. The previous ten scenes live in `videos-archive.json` and `videos-data-archive.js`.

## Acceptance matrix

| Stage | Scenes | Sound group |
| --- | ---: | --- |
| Shadow | 10 | shadow |
| Trickster / Abyss | 8 | trickster_abyss |
| Calm | 6 | calm |
| Path | 6 | path |

- Semantic threshold: **80/100**.
- Source: native vertical 4K only — `height >= 2160`, `height > width`, aspect `0.50..0.64`, duration `>= 9.0 s`.
- Loop: `7.0 s` from `2.0 s`, `30 fps`, `-an`, lanczos, `-g 30 -keyint_min 30 -sc_threshold 0`, `+faststart`, `-aq-mode 2 -aq-strength 1.15 -deblock -1:-1`.
- Delivery: `mp4-720-new/` two-pass 2400 kbps, `1.95–2.45 MB`; `mp4-1080-new/` CRF 16 cap 6500k, `<= 6.5 MB`.
- `soundCategory` and `trackId` point at the sixteen `audio-v2/tp-*.mp3` tracks.

Pixabay's Video API exposes tags; where a separate title or description is absent, the first six tag phrases act as the tag-derived title and the complete tag string as the description. No frames, posters or thumbnails were downloaded or analysed.

## Accepted scenes

| # | ID | Stage | Sound | Track | Score | Source | 720 weight | 1080 weight | Caption EN |
| ---: | --- | --- | --- | --- | ---: | --- | ---: | ---: | --- |
| 1 | `sc-01` | Shadow | shadow | `tp-shadow-01` | 100.0 | 2160×3840 | 2.08 MB | 6.26 MB | Fog moves between the silent spruces |
| 2 | `sc-02` | Shadow | shadow | `tp-shadow-02` | 100.0 | 2160×3840 | 2.09 MB | 6.20 MB | Low fog settles under dark pines |
| 3 | `sc-03` | Shadow | shadow | `tp-shadow-03` | 96.0 | 2160×3840 | 2.10 MB | 6.22 MB | Rain falls through the black spruce |
| 4 | `sc-04` | Shadow | shadow | `tp-shadow-04` | 96.0 | 2160×3840 | 2.09 MB | 6.28 MB | Moss keeps the forest floor quiet |
| 5 | `sc-05` | Shadow | shadow | `tp-shadow-01` | 96.0 | 2160×3840 | 2.07 MB | 6.20 MB | Dusk gathers between the tall pines |
| 6 | `sc-06` | Shadow | shadow | `tp-shadow-02` | 89.0 | 2160×3840 | 2.10 MB | 6.16 MB | Fog drifts through the dark woods |
| 7 | `sc-07` | Shadow | shadow | `tp-shadow-03` | 100.0 | 2160×4096 | 2.10 MB | 6.26 MB | Cloud rests above the dark spruce |
| 8 | `sc-08` | Shadow | shadow | `tp-shadow-04` | 89.0 | 2160×3840 | 2.08 MB | 6.27 MB | Blue mist rises in the twilight woods |
| 9 | `sc-09` | Shadow | shadow | `tp-shadow-01` | 96.0 | 2160×3840 | 2.07 MB | 6.19 MB | Moss keeps the dark forest quiet |
| 10 | `sc-15` | Trickster / Abyss | water | `tp-water-01` | 100.0 | 2160×3840 | 2.12 MB | 6.29 MB | Water falls through the dark forest |
| 11 | `sc-11` | Trickster / Abyss | water | `tp-water-01` | 100.0 | 2160×3840 | 2.10 MB | 6.26 MB | The dark ocean rises without warning |
| 12 | `sc-12` | Trickster / Abyss | water | `tp-water-02` | 96.0 | 2160×3840 | 2.09 MB | 6.07 MB | Waves break against the black cliffs |
| 13 | `sc-13` | Trickster / Abyss | water | `tp-water-03` | 89.0 | 2160×3840 | 2.09 MB | 6.26 MB | A wild river cuts the stone |
| 14 | `sc-14` | Trickster / Abyss | water | `tp-water-04` | 100.0 | 2160×3840 | 2.10 MB | 6.18 MB | A waterfall falls into the canyon |
| 15 | `sc-10` | Shadow | shadow | `tp-shadow-02` | 96.0 | 2160×3840 | 2.10 MB | 6.07 MB | Dark trunks hold the silent forest |
| 16 | `sc-16` | Trickster / Abyss | calm | `tp-calm-01` | 100.0 | 2160×3840 | 2.10 MB | 6.22 MB | Light cuts through the dark canopy |
| 17 | `sc-17` | Trickster / Abyss | water | `tp-water-02` | 100.0 | 2160×3840 | 2.11 MB | 6.27 MB | Storm light trembles on the water |
| 18 | `sc-18` | Trickster / Abyss | water | `tp-water-03` | 89.0 | 2160×3840 | 2.10 MB | 6.22 MB | The gorge breathes mist and thunder |
| 19 | `sc-19` | Calm | water | `tp-water-04` | 89.0 | 2160×3840 | 2.09 MB | 6.25 MB | The lake holds the whole mountain |
| 20 | `sc-20` | Calm | water | `tp-water-01` | 100.0 | 2160×3840 | 2.07 MB | 6.29 MB | The forest repeats itself in water |
| 21 | `sc-21` | Calm | calm | `tp-calm-02` | 96.0 | 2160×3840 | 2.10 MB | 6.28 MB | Morning fog rests on the water |
| 22 | `sc-22` | Calm | calm | `tp-calm-03` | 96.0 | 2160×3840 | 2.11 MB | 6.21 MB | Grey clouds move without any sound |
| 23 | `sc-23` | Calm | calm | `tp-calm-04` | 100.0 | 2160×3840 | 2.12 MB | 6.29 MB | Dawn opens slowly over the valley |
| 24 | `sc-24` | Calm | water | `tp-water-02` | 82.0 | 2160×3840 | 2.10 MB | 6.26 MB | Still water accepts the grey sky |
| 25 | `sc-25` | Path | path | `tp-path-01` | 100.0 | 2160×3840 | 2.11 MB | 6.25 MB | A narrow trail enters the forest |
| 26 | `sc-26` | Path | path | `tp-path-02` | 100.0 | 2160×3840 | 2.17 MB | 6.26 MB | The narrow road enters the trees |
| 27 | `sc-27` | Path | path | `tp-path-03` | 96.0 | 2160×3840 | 2.08 MB | 6.25 MB | A mountain valley opens into cloud |
| 28 | `sc-28` | Path | path | `tp-path-04` | 96.0 | 2160×3840 | 2.13 MB | 6.23 MB | The horizon opens at first light |
| 29 | `sc-29` | Path | path | `tp-path-01` | 93.0 | 2160×3840 | 2.10 MB | 6.17 MB | The path fades into the fog |
| 30 | `sc-30` | Path | path | `tp-path-02` | 82.0 | 2160×3840 | 2.09 MB | 6.16 MB | Sunrise fills the wide open valley |

## Technical summary

- Mobile 720p weights: **2.07–2.17 MB**.
- Studio 1080p weights: **6.07–6.29 MB**.
- Semantic scores: **82.0–100.0**.
- Every accepted source was probed with `ffprobe` after download; the table below reports the real master dimensions.
- Mist threshold: catalog slot **15** is `sc-10` (shadow).
- Finale scenes: `sc-27`, `sc-28`, `sc-29`, `sc-30` (4).
- Surreal scenes: `sc-12`, `sc-16`, `sc-18` (3).

## Scene-by-scene report

### 01 · `sc-01` · Shadow

**Brief:** Fog Between the Silent Spruces — *Fog moves between the silent spruces* / *Туман идёт между молчаливыми елями*  
**Queries:** `dense spruce forest fog`, `foggy coniferous forest`, `spruce forest mist`, `dark forest fog vertical` (fallback), `evergreen forest mist` (fallback)

**Accepted:** `pixabay:383186` — fog, forest, nature, landscape, trees, autumn, woods, river, water, latvia

- Source metadata: **2160×3840**, 14.0 s; actual `ffprobe`: **2160×3840**, 14.30 s, 30.00 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `forest`, `fog`, `trees`, `woods`
- Source page: https://pixabay.com/videos/id-383186/ · credit: **gosht550** · Pixabay Content License.
- Encoded: 720p **2.08 MB**, 1080p **6.26 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:375607` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375608` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375609` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375615` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375621` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375626` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:386545` | burney falls, mcalthur burney falls, california, cascade waterfall, waterfall bridge, lus… | 70.0 | score_below_80 |
| `pixabay:374719` | tree, nature, forest, landscape, wood, trees, branches, autumn, woods | 68.0 | score_below_80 |
| `pixabay:175977` | river, stream, trees, forest, fog, view, clouds, sky, nature | 64.0 | score_below_80 |
| `pixabay:197166` | hills, mountains, hill, trees, forest, bali, fog, clouds, sky, valley, scenery, mystical,… | 52.0 | score_below_80 |

### 02 · `sc-02` · Shadow

**Brief:** Low Fog Under Dark Pines — *Low fog settles under dark pines* / *Низкий туман ложится под тёмные сосны*  
**Queries:** `low fog pine forest`, `ground fog forest`, `pine forest twilight`, `dark pine forest evening` (fallback), `fog between trees vertical` (fallback)

**Accepted:** `pixabay:383187` — fog, forest, nature, landscape, trees, autumn, woods, latvia

- Source metadata: **2160×3840**, 16.0 s; actual `ffprobe`: **2160×3840**, 16.97 s, 30.00 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `fog`, `forest`, `trees`, `woods`
- Source page: https://pixabay.com/videos/id-383187/ · credit: **gosht550** · Pixabay Content License.
- Encoded: 720p **2.09 MB**, 1080p **6.20 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:143145` | snow, winter, california, mountains, frost, frozen, landscape, view, scenery, pine, fores… | 70.0 | score_below_80 |
| `pixabay:375607` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375608` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375609` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375615` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375621` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375626` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:386545` | burney falls, mcalthur burney falls, california, cascade waterfall, waterfall bridge, lus… | 70.0 | score_below_80 |
| `pixabay:175977` | river, stream, trees, forest, fog, view, clouds, sky, nature | 64.0 | score_below_80 |
| `pixabay:197166` | hills, mountains, hill, trees, forest, bali, fog, clouds, sky, valley, scenery, mystical,… | 52.0 | score_below_80 |

### 03 · `sc-03` · Shadow

**Brief:** Rain Falling Through Black Spruce — *Rain falls through the black spruce* / *Дождь идёт сквозь чёрные ели*  
**Queries:** `rain coniferous forest`, `rain spruce forest`, `rainy forest dark`, `rain forest`, `rain on trees`, `rain falling trees` (fallback), `wet forest rain vertical` (fallback), `forest rain` (fallback)

**Accepted:** `pixabay:171443` — trees, foliage, forest, rain, woodland, wilderness, green, outdoors, flora, scenic, ecology, nature

- Source metadata: **2160×3840**, 15.0 s; actual `ffprobe`: **2160×3840**, 15.27 s, 30.00 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `rain`, `forest`, `trees`
- Source page: https://pixabay.com/videos/id-171443/ · credit: **DigitalDreamer** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.22 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:375607` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375608` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375609` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375615` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375621` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375626` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:374719` | tree, nature, forest, landscape, wood, trees, branches, autumn, woods | 68.0 | score_below_80 |
| `pixabay:228341` | leaves, foliage, rain, raining, raindrops, droplets, wet, green, storm, forest, fall, sea… | 64.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:119127` | river, waterfall, forest, beautiful wallpaper, stream, cascade, nature, view, gezi, backg… | 0.0 | insufficient_theme_words |

### 04 · `sc-04` · Shadow

**Brief:** Moss Keeps the Forest Floor — *Moss keeps the forest floor quiet* / *Мох хранит лесную землю тихой*  
**Queries:** `moss forest floor`, `mossy forest`, `green moss trees`, `mossy rocks forest` (fallback), `forest floor moss vertical` (fallback)

**Accepted:** `pixabay:375621` — moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mountain, trip, background, calm, peaceful, leaf, autumn, spring, climate, beautiful, flow, d…

- Source metadata: **2160×3840**, 12.0 s; actual `ffprobe`: **2160×3840**, 12.75 s, 29.97 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `moss`, `forest`, `green`
- Source page: https://pixabay.com/videos/id-375621/ · credit: **Engin_Akyurt** · Pixabay Content License.
- Encoded: 720p **2.09 MB**, 1080p **6.28 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:171257` | river, beautiful wallpaper, stream, flow, waterfall, forest, green, moss, wave, nature, b… | 77.0 | score_below_80 |
| `pixabay:228847` | waterfall, mountain stream, flow, stone, moss, forest, nature, japan | 77.0 | score_below_80 |
| `pixabay:241692` | river, view, nature, waterfall, that, dd, forest, moss, mountain, green, rocks, flow, tre… | 77.0 | score_below_80 |
| `pixabay:375607` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 77.0 | score_below_80 |
| `pixabay:375608` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 77.0 | score_below_80 |
| `pixabay:375609` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 77.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | no_theme_anchor |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | no_theme_anchor |
| `pixabay:124774` | mountains, lake, water, sky, clouds, rain, vertical video | 0.0 | no_theme_anchor |

### 05 · `sc-05` · Shadow

**Brief:** Dusk Between the Tall Pines — *Dusk gathers between the tall pines* / *Сумерки собираются между высокими соснами*  
**Queries:** `pine forest dusk`, `dark forest twilight`, `tall pines evening`, `dark woods sunset` (fallback), `forest at dusk vertical` (fallback)

**Accepted:** `pixabay:228930` — trees, sunset, sunrise, sun, summer, forest, travel, outdoor, nature, landscape

- Source metadata: **2160×3840**, 11.0 s; actual `ffprobe`: **2160×3840**, 11.93 s, 30.00 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `sunset`, `forest`, `trees`
- Source page: https://pixabay.com/videos/id-228930/ · credit: **SkyScapeDrone** · Pixabay Content License.
- Encoded: 720p **2.07 MB**, 1080p **6.20 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:143145` | snow, winter, california, mountains, frost, frozen, landscape, view, scenery, pine, fores… | 70.0 | score_below_80 |
| `pixabay:386545` | burney falls, mcalthur burney falls, california, cascade waterfall, waterfall bridge, lus… | 70.0 | score_below_80 |
| `pixabay:386546` | multnomah falls, oregon, columbia river gorge, oregon waterfalls, tiered waterfall, pacif… | 70.0 | score_below_80 |
| `pixabay:386547` | multnomah falls, oregon, columbia river gorge, oregon waterfalls, tiered waterfall, pacif… | 70.0 | score_below_80 |
| `pixabay:224280` | trees, branches, forest, view, path, mystic, scenic, pine, herb, green, nature | 68.0 | score_below_80 |
| `pixabay:257898` | tree, cone, coniferous, pine, fir, pine glue, pine gum, pine resin, green, needles, park,… | 57.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | no_theme_anchor |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | no_theme_anchor |
| `pixabay:124774` | mountains, lake, water, sky, clouds, rain, vertical video | 0.0 | no_theme_anchor |

### 06 · `sc-06` · Shadow

**Brief:** Fog Drifts Through Dark Woods — *Fog drifts through the dark woods* / *Туман плывёт через тёмный лес*  
**Queries:** `fog dark woods`, `misty forest dark`, `foggy woods`, `deep forest fog` (fallback), `mist through trees vertical` (fallback)

**Accepted:** `pixabay:188746` — peak, fog, trees, forest, leaves, woods, panorama, landscape, sky, outdoor, wallpaper, nature

- Source metadata: **2160×3840**, 14.0 s; actual `ffprobe`: **2160×3840**, 14.19 s, 30.00 fps.
- Score: **89.0** = title 18 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `fog`, `woods`, `forest`
- Source page: https://pixabay.com/videos/id-188746/ · credit: **SkyScapeDrone** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.16 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | no_theme_anchor |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | no_theme_anchor |
| `pixabay:123180` | stones, machine, auto, mountains, vertical video, nature | 0.0 | no_theme_anchor |
| `pixabay:124774` | mountains, lake, water, sky, clouds, rain, vertical video | 0.0 | no_theme_anchor |
| `pixabay:125210` | mountains, summer, stones, hike, tourist, clouds, vertical video, nature | 0.0 | stop_words:tourist |
| `pixabay:125307` | rocks, lake, mountains, water, clouds, vertical video, nature | 0.0 | no_theme_anchor |
| `pixabay:125314` | river, forest, mountains, water, nature, flow, vertical video | 0.0 | duration_below_9s |
| `pixabay:125316` | pigeon, birds, beach, feed, food, vertical video, nature | 0.0 | stop_words:birds |
| `pixabay:125449` | mountains, forest, vertical video, nature, landscape, green, clouds | 0.0 | duration_below_9s |

### 07 · `sc-07` · Shadow

**Brief:** Cloud Over the Dark Spruce — *Cloud rests above the dark spruce* / *Облако лежит над тёмными елями*  
**Queries:** `cloud forest`, `spruce forest clouds`, `cloudy forest`, `fog spruce forest`, `clouds over trees` (fallback), `conifer forest cloud` (fallback), `misty spruce forest` (fallback)

**Accepted:** `pixabay:212431` — sky, trees, forest, sunset, clouds, dusk, autumn, woods, path, mountains, nature, fantasy, landscape

- Source metadata: **2160×4096**, 11.0 s; actual `ffprobe`: **2160×4096**, 11.38 s, 29.97 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `clouds`, `forest`, `trees`, `woods`
- Source page: https://pixabay.com/videos/id-212431/ · credit: **43413641** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.26 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:225285` | river, water, sky, clouds, trees, forest, drone, mountain, island, travel, nature | 77.0 | score_below_80 |
| `pixabay:225287` | river, bridge, water, sky, clouds, road, trees, forest, drone, nature | 77.0 | score_below_80 |
| `pixabay:225288` | river, bridge, road, water, sky, clouds, trees, forest, drone, island, sea, travel, nature | 77.0 | score_below_80 |
| `pixabay:370913` | nature, valley, landscape, mountain, forest, scotland, switzerland, mountains, river, fie… | 77.0 | score_below_80 |
| `pixabay:375607` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375608` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375609` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375615` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375621` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375626` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |

### 08 · `sc-08` · Shadow

**Brief:** Blue Mist in the Twilight Woods — *Blue mist rises in the twilight woods* / *Синий туман поднимается в сумерках*  
**Queries:** `blue hour forest`, `twilight mist woods`, `evening forest fog`, `dark forest dusk`, `misty forest evening` (fallback), `blue twilight trees` (fallback), `forest at nightfall` (fallback)

**Accepted:** `pixabay:220161` — trees, forest, nature, fog, desert, moss, landscape

- Source metadata: **2160×3840**, 30.0 s; actual `ffprobe`: **2160×3840**, 30.11 s, 23.98 fps.
- Score: **89.0** = title 25 + description 25 + tags 16 + combinations 8 + stop words 10 + nature 5.
- Matched theme words: `fog`, `forest`, `trees`
- Source page: https://pixabay.com/videos/id-220161/ · credit: **xBriantcx** · Pixabay Content License.
- Encoded: 720p **2.08 MB**, 1080p **6.27 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:175977` | river, stream, trees, forest, fog, view, clouds, sky, nature | 57.0 | score_below_80 |
| `pixabay:197166` | hills, mountains, hill, trees, forest, bali, fog, clouds, sky, valley, scenery, mystical,… | 45.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:120255` | waterfall, cascade, river, beautiful wallpaper, that, nature, view, trip, stream, wave, v… | 0.0 | missing_required_theme |
| `pixabay:125314` | river, forest, mountains, water, nature, flow, vertical video | 0.0 | duration_below_9s |
| `pixabay:131983` | sunset, clouds, sky, sun, forest, trees, nature, drone view, aerial, landscape | 0.0 | large:not_vertical,medium:not_vertical,small:not_vertical |
| `pixabay:134208` | plant, autumn, mountains, sky, flora, forest, nature | 0.0 | duration_below_9s |
| `pixabay:136459` | highway, road, car, transportation, vehicle, driving, trees, forest, nature, asphalt, dro… | 0.0 | stop_words:car,vehicle,driving |
| `pixabay:136460` | highway, road, car, transportation, vehicle, driving, trees, forest, nature, asphalt, dro… | 0.0 | stop_words:car,vehicle,driving |
| `pixabay:136461` | highway, road, car, transportation, vehicle, driving, trees, forest, nature, asphalt, dro… | 0.0 | stop_words:car,vehicle,driving |

### 09 · `sc-09` · Shadow

**Brief:** Moss Keeps the Dark Forest Quiet — *Moss keeps the dark forest quiet* / *Мох бережно хранит лесную тишину*  
**Queries:** `mossy forest floor`, `moss covered stones`, `forest moss rocks`, `green moss forest`, `mossy woods floor`, `moss covered logs` (fallback), `mossy woods floor` (fallback), `green moss forest` (fallback)

**Accepted:** `pixabay:270899` — forest, trees, moss, green, vegetation, nature, sun, spring

- Source metadata: **2160×3840**, 19.0 s; actual `ffprobe`: **2160×3840**, 19.10 s, 30.00 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `moss`, `forest`, `green`
- Source page: https://pixabay.com/videos/id-270899/ · credit: **ValeriyPet-ko** · Pixabay Content License.
- Encoded: 720p **2.07 MB**, 1080p **6.19 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:171257` | river, beautiful wallpaper, stream, flow, waterfall, forest, green, moss, wave, nature, b… | 77.0 | score_below_80 |
| `pixabay:227511` | river, waterfall, cave, forest, moss, cascade, trees, mountain, scenic, rocks, fall, kenn… | 77.0 | score_below_80 |
| `pixabay:228847` | waterfall, mountain stream, flow, stone, moss, forest, nature, japan | 77.0 | score_below_80 |
| `pixabay:233376` | river, waterfall, trees, forest, moss, mountain, cascade, rocks, beautiful wallpaper, cal… | 77.0 | score_below_80 |
| `pixabay:375607` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 77.0 | score_below_80 |
| `pixabay:375608` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 77.0 | score_below_80 |
| `pixabay:375609` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 77.0 | score_below_80 |
| `pixabay:231799` | close up, bach, stream, rock, water, flow, nature, moss, stones, landscape | 52.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:120255` | waterfall, cascade, river, beautiful wallpaper, that, nature, view, trip, stream, wave, v… | 0.0 | missing_required_theme |

### 10 · `sc-15` · Trickster / Abyss

**Brief:** Water Falls Through the Dark Forest — *Water falls through the dark forest* / *Вода падает сквозь тёмный лес*  
**Queries:** `forest waterfall`, `waterfall dark forest`, `cascade forest rocks`, `waterfall woods` (fallback), `forest cascade vertical` (fallback)

**Accepted:** `pixabay:267095` — waterfall, forest, nature, river, moss, cascade, trees, mountain, fall, rocks, green, light, natural, calm, pond

- Source metadata: **2160×3840**, 59.0 s; actual `ffprobe`: **2160×3840**, 59.69 s, 29.97 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `waterfall`, `cascade`, `forest`, `rocks`
- Source page: https://pixabay.com/videos/id-267095/ · credit: **Engin_Akyurt** · Pixabay Content License.
- Encoded: 720p **2.12 MB**, 1080p **6.29 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:309945` | the water, nature, liquid, drink, to flow, landscape, cascade, garden, flora, park, fall,… | 78.0 | score_below_80 |
| `pixabay:173176` | river, trees, leaves, waterfall, nature, stream, flow, forest, season, climate, summer, s… | 77.0 | score_below_80 |
| `pixabay:173179` | river, trees, leaves, waterfall, nature, stream, flow, forest, season, climate, summer, s… | 77.0 | score_below_80 |
| `pixabay:241692` | river, view, nature, waterfall, that, dd, forest, moss, mountain, green, rocks, flow, tre… | 77.0 | score_below_80 |
| `pixabay:229232` | waterfall, water, river, mountain, rocks, forest, serenity, current, adventure, natural l… | 75.0 | score_below_80 |
| `pixabay:326081` | nature, autumn, river, water, stream, forest, landscape, fall, leaves, rocks, flowing, pe… | 74.0 | score_below_80 |
| `pixabay:126433` | waterfall, mountains, forest, trees, water, summer, sun, nature | 71.0 | score_below_80 |
| `pixabay:386375` | soca river, triglav national park, slovenia, emerald river, turquoise water, alpine river… | 70.0 | score_below_80 |
| `pixabay:310758` | tree, autumn, nature, foliage, forest, landscape, water, wet, stream, river, rocks, water… | 56.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |

### 11 · `sc-11` · Trickster / Abyss

**Brief:** The Dark Ocean Rises — *The dark ocean rises without warning* / *Тёмный океан поднимается без предупреждения*  
**Queries:** `dark storm ocean`, `night ocean waves`, `black sea storm`, `dark ocean`, `black sea`, `rough dark sea` (fallback), `stormy ocean vertical` (fallback)

**Accepted:** `pixabay:336929` — the black sea, varna, bulgaria, sunrise, dawn, reflections, walleye, movement, waves, light breeze, nature, brilliant, glowing, light, landscape, sand, beach, side, marin, maritim…

- Source metadata: **2160×3840**, 12.0 s; actual `ffprobe`: **2160×3840**, 12.63 s, 30.00 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `sea`, `waves`, `black`, `water`
- Source page: https://pixabay.com/videos/id-336929/ · credit: **TatianaTz** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.26 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:243212` | beach, sea, waves, dusk, maritime, seaside, sand, shore, reflections, light breeze, sunse… | 75.0 | score_below_80 |
| `pixabay:303617` | the black sea, varna, bulgaria, sunrise, dawn, reflections, walleye, movement, waves, lig… | 75.0 | score_below_80 |
| `pixabay:305322` | full moon, the black sea, moonlight, the water, to flow, illuminated, night, sky, reflect… | 75.0 | score_below_80 |
| `pixabay:337670` | sea, ocean, coast, wave, nature, view, beach, trip, climate, season, that, tourism, dayti… | 75.0 | score_below_80 |
| `pixabay:118129` | stones, sea, black sea, nature, water, sky, clouds, holiday, vacation, beach, sand | 0.0 | stop_words:vacation |
| `pixabay:119127` | river, waterfall, forest, beautiful wallpaper, stream, cascade, nature, view, gezi, backg… | 0.0 | no_theme_anchor |
| `pixabay:119129` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | no_theme_anchor |
| `pixabay:119131` | cascade, river, waterfall, forest, stream, nature, view, gezi, background, beautiful wall… | 0.0 | no_theme_anchor |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | no_theme_anchor |
| `pixabay:120255` | waterfall, cascade, river, beautiful wallpaper, that, nature, view, trip, stream, wave, v… | 0.0 | missing_required_theme |

### 12 · `sc-12` · Trickster / Abyss

**Brief:** Waves Break Against Black Cliffs — *Waves break against the black cliffs* / *Волны разбиваются о чёрные скалы*  
**Queries:** `waves black cliffs`, `ocean waves rocks`, `storm waves coast`, `big waves cliff` (fallback), `sea waves rocks vertical` (fallback)

**Accepted:** `pixabay:389191` — sea stack, aerial view, ocean waves, coastal cliffs, green cliffs, rugged coastline, dramatic coastline, blue ocean, landscape, nature, scenic view, isolated island

- Source metadata: **2160×3840**, 10.0 s; actual `ffprobe`: **2160×3840**, 10.00 s, 50.00 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `waves`, `cliffs`, `ocean`
- Source page: https://pixabay.com/videos/id-389191/ · credit: **Razzak_100** · Pixabay Content License.
- Encoded: 720p **2.09 MB**, 1080p **6.07 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:383986` | nature, landscape, travel, clouds, mountains, sea, ocean, island, adventure, waterfall, f… | 77.0 | score_below_80 |
| `pixabay:251385` | wave, sea, water, nature, beach, coast, landscape, durres, albania, tide, winter, storm, … | 69.0 | score_below_80 |
| `pixabay:337670` | sea, ocean, coast, wave, nature, view, beach, trip, climate, season, that, tourism, dayti… | 64.0 | score_below_80 |
| `pixabay:118129` | stones, sea, black sea, nature, water, sky, clouds, holiday, vacation, beach, sand | 0.0 | stop_words:vacation |
| `pixabay:120255` | waterfall, cascade, river, beautiful wallpaper, that, nature, view, trip, stream, wave, v… | 0.0 | insufficient_theme_words |
| `pixabay:125314` | river, forest, mountains, water, nature, flow, vertical video | 0.0 | duration_below_9s |
| `pixabay:125315` | sea, ocean, stones, wave, water, thunderstorm, clouds, nature | 0.0 | insufficient_theme_words |
| `pixabay:131824` | spitz, pet, dog, mountains, waterfall, vertical video, animal, nature | 0.0 | stop_words:animal |
| `pixabay:133801` | sign, path, direction, arrow, symbol, writing, sea, wave, nature, ocean, background, sky,… | 0.0 | insufficient_theme_words |
| `pixabay:133802` | sea, ocean, beach, wave, sky, climate, season, sunny, trip, holiday, tourism, clean, rela… | 0.0 | insufficient_theme_words |

### 13 · `sc-13` · Trickster / Abyss

**Brief:** A Wild River Cuts the Stone — *A wild river cuts the stone* / *Дикая река быстро режет камень*  
**Queries:** `mountain river rapids`, `wild river stones`, `fast river rocks`, `river rapids rocks` (fallback), `mountain stream vertical` (fallback)

**Accepted:** `pixabay:375831` — river, forest, water, flowing, nature, mountain, environment, outdoors, summer, freshness, tree, valley, wilderness, stream - body of water, flowing water, landscape - scenery, gr…

- Source metadata: **2160×3840**, 45.0 s; actual `ffprobe`: **2160×3840**, 45.01 s, 29.97 fps.
- Score: **89.0** = title 18 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `river`, `rapids`, `mountain`
- Source page: https://pixabay.com/videos/id-375831/ · credit: **Matthias_Groeneveld** · Pixabay Content License.
- Encoded: 720p **2.09 MB**, 1080p **6.26 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:118129` | stones, sea, black sea, nature, water, sky, clouds, holiday, vacation, beach, sand | 0.0 | stop_words:vacation |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:119127` | river, waterfall, forest, beautiful wallpaper, stream, cascade, nature, view, gezi, backg… | 0.0 | insufficient_theme_words |
| `pixabay:119128` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | insufficient_theme_words |
| `pixabay:119129` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | insufficient_theme_words |
| `pixabay:119131` | cascade, river, waterfall, forest, stream, nature, view, gezi, background, beautiful wall… | 0.0 | insufficient_theme_words |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | no_theme_anchor |
| `pixabay:120255` | waterfall, cascade, river, beautiful wallpaper, that, nature, view, trip, stream, wave, v… | 0.0 | insufficient_theme_words |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | no_theme_anchor |
| `pixabay:123180` | stones, machine, auto, mountains, vertical video, nature | 0.0 | no_theme_anchor |

### 14 · `sc-14` · Trickster / Abyss

**Brief:** A Waterfall Falls Into the Canyon — *A waterfall falls into the canyon* / *Водопад падает в глубокий каньон*  
**Queries:** `canyon waterfall`, `waterfall gorge`, `big waterfall canyon`, `waterfall deep gorge` (fallback), `canyon cascade vertical` (fallback)

**Accepted:** `pixabay:386546` — multnomah falls, oregon, columbia river gorge, oregon waterfalls, tiered waterfall, pacific northwest, pnw, forest valley, river stream, nature, landscape, scenic view, aerial vie…

- Source metadata: **2160×3840**, 10.0 s; actual `ffprobe`: **2160×3840**, 10.00 s, 30.00 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `waterfall`, `falls`, `gorge`, `cliff`, `river`
- Source page: https://pixabay.com/videos/id-386546/ · credit: **Razzak_100** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.18 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:132263` | water, river, waterfall, mountains, nature, vertical video, stone | 64.0 | score_below_80 |
| `pixabay:229232` | waterfall, water, river, mountain, rocks, forest, serenity, current, adventure, natural l… | 64.0 | score_below_80 |
| `pixabay:119127` | river, waterfall, forest, beautiful wallpaper, stream, cascade, nature, view, gezi, backg… | 0.0 | insufficient_theme_words |
| `pixabay:119128` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | insufficient_theme_words |
| `pixabay:119129` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | insufficient_theme_words |
| `pixabay:119131` | cascade, river, waterfall, forest, stream, nature, view, gezi, background, beautiful wall… | 0.0 | insufficient_theme_words |
| `pixabay:120110` | buddha, money, nature, waterfall, water, mountains, wealth, journey | 0.0 | insufficient_theme_words |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | insufficient_theme_words |
| `pixabay:120255` | waterfall, cascade, river, beautiful wallpaper, that, nature, view, trip, stream, wave, v… | 0.0 | insufficient_theme_words |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | insufficient_theme_words |

### 15 · `sc-10` · Shadow

**Brief:** Dark Trunks in the Silent Forest — *Dark trunks hold the silent forest* / *Тёмные стволы хранят лесную тишину*  
**Queries:** `tree trunks forest`, `dark forest trunks`, `old tree trunks`, `forest trunk`, `tree bark forest` (fallback), `wood trunks` (fallback), `trunks woods` (fallback)

**Accepted:** `pixabay:224752` — trees, forest, trunk, landscape, nature

- Source metadata: **2160×3840**, 37.0 s; actual `ffprobe`: **2160×3840**, 37.50 s, 30.00 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `trunk`, `trees`, `forest`
- Source page: https://pixabay.com/videos/id-224752/ · credit: **Gucellos** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.07 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:375607` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 74.0 | score_below_80 |
| `pixabay:375608` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 74.0 | score_below_80 |
| `pixabay:375609` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 74.0 | score_below_80 |
| `pixabay:227511` | river, waterfall, cave, forest, moss, cascade, trees, mountain, scenic, rocks, fall, kenn… | 70.0 | score_below_80 |
| `pixabay:241692` | river, view, nature, waterfall, that, dd, forest, moss, mountain, green, rocks, flow, tre… | 70.0 | score_below_80 |
| `pixabay:374719` | tree, nature, forest, landscape, wood, trees, branches, autumn, woods | 68.0 | score_below_80 |
| `pixabay:229606` | waterfall, brook, river, stream, rocks, water, ripples, liquid, surface, nature, log, woo… | 45.0 | score_below_80 |
| `pixabay:229615` | waterfall, brook, river, stream, rocks, water, ripples, liquid, surface, nature, wood, ti… | 45.0 | score_below_80 |
| `pixabay:229648` | waterfall, brook, river, stream, rocks, water, ripples, liquid, surface, nature, log, woo… | 45.0 | score_below_80 |
| `pixabay:229653` | waterfall, brook, river, stream, rocks, water, ripples, liquid, surface, nature, log, woo… | 45.0 | score_below_80 |

### 16 · `sc-16` · Trickster / Abyss

**Brief:** Light Cuts Through the Dark Canopy — *Light cuts through the dark canopy* / *Свет пробивает тёмные кроны деревьев*  
**Queries:** `light rays dark forest`, `sun beams forest`, `god rays trees`, `sunlight through canopy`, `sun rays forest` (fallback), `light through canopy` (fallback), `sunbeams through trees` (fallback)

**Accepted:** `pixabay:272770` — forest, sun, spring, summer, nature, trees, sunlight, green, leaves, woods, sky, warm, season, forest path, forest trees, spring forest, summer forest, sun rays, forest sunlight, …

- Source metadata: **2160×3840**, 9.0 s; actual `ffprobe`: **2160×3840**, 9.30 s, 60.00 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `rays`, `sun`, `sunlight`, `forest`, `trees`
- Source page: https://pixabay.com/videos/id-272770/ · credit: **ZT_OSCAR** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.22 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:375607` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 77.0 | score_below_80 |
| `pixabay:375608` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 77.0 | score_below_80 |
| `pixabay:375609` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 77.0 | score_below_80 |
| `pixabay:375615` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 77.0 | score_below_80 |
| `pixabay:375621` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 77.0 | score_below_80 |
| `pixabay:375626` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 77.0 | score_below_80 |
| `pixabay:364769` | park path, walkway, garden, greenery, trees, tree lined, benches, park bench, outdoor, na… | 74.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:125314` | river, forest, mountains, water, nature, flow, vertical video | 0.0 | duration_below_9s |
| `pixabay:131983` | sunset, clouds, sky, sun, forest, trees, nature, drone view, aerial, landscape | 0.0 | large:not_vertical,medium:not_vertical,small:not_vertical |

### 17 · `sc-17` · Trickster / Abyss

**Brief:** Storm Light Trembles on the Water — *Storm light trembles on the water* / *Свет бури дрожит на воде*  
**Queries:** `stormy sea`, `dark ocean storm`, `rough sea night`, `storm waves`, `dark sea waves` (fallback), `ocean storm clouds` (fallback), `night sea storm` (fallback)

**Accepted:** `pixabay:240448` — sea, waves, bridge, to stem, splash, ocean, mousse, storm, concrete, reflections, power, strength, natural, movement, bubbles, action, liquid, water, shore, preserve, environment,…

- Source metadata: **2160×3840**, 19.0 s; actual `ffprobe`: **2160×3840**, 19.89 s, 29.67 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `storm`, `water`, `sea`, `ocean`, `waves`
- Source page: https://pixabay.com/videos/id-240448/ · credit: **TatianaTz** · Pixabay Content License.
- Encoded: 720p **2.11 MB**, 1080p **6.27 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:125315` | sea, ocean, stones, wave, water, thunderstorm, clouds, nature | 75.0 | score_below_80 |
| `pixabay:337670` | sea, ocean, coast, wave, nature, view, beach, trip, climate, season, that, tourism, dayti… | 75.0 | score_below_80 |
| `pixabay:118129` | stones, sea, black sea, nature, water, sky, clouds, holiday, vacation, beach, sand | 0.0 | stop_words:vacation |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:119127` | river, waterfall, forest, beautiful wallpaper, stream, cascade, nature, view, gezi, backg… | 0.0 | no_theme_anchor |
| `pixabay:119128` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | no_theme_anchor |
| `pixabay:119129` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | no_theme_anchor |
| `pixabay:119131` | cascade, river, waterfall, forest, stream, nature, view, gezi, background, beautiful wall… | 0.0 | no_theme_anchor |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | missing_required_theme |
| `pixabay:120255` | waterfall, cascade, river, beautiful wallpaper, that, nature, view, trip, stream, wave, v… | 0.0 | no_theme_anchor |

### 18 · `sc-18` · Trickster / Abyss

**Brief:** The Gorge Breathes Mist and Thunder — *The gorge breathes mist and thunder* / *Ущелье дышит туманом и громом*  
**Queries:** `waterfall mist gorge`, `canyon mist waterfall`, `dark gorge water`, `misty waterfall canyon` (fallback), `dark gorge cascade vertical` (fallback)

**Accepted:** `pixabay:155186` — waterfall, river, cliff, mountain, outdoor, water, nature, environment, landscape

- Source metadata: **2160×3840**, 22.0 s; actual `ffprobe`: **2160×3840**, 22.24 s, 25.00 fps.
- Score: **89.0** = title 25 + description 25 + tags 16 + combinations 8 + stop words 10 + nature 5.
- Matched theme words: `waterfall`, `water`, `cliff`
- Source page: https://pixabay.com/videos/id-155186/ · credit: **waseemhassan313** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.22 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:386545` | burney falls, mcalthur burney falls, california, cascade waterfall, waterfall bridge, lus… | 70.0 | score_below_80 |
| `pixabay:115179` | poznan, shafts, lake, water, insects, flora, cane, west, plants, poland, sunset, landscap… | 0.0 | no_theme_anchor |
| `pixabay:118129` | stones, sea, black sea, nature, water, sky, clouds, holiday, vacation, beach, sand | 0.0 | stop_words:vacation |
| `pixabay:119127` | river, waterfall, forest, beautiful wallpaper, stream, cascade, nature, view, gezi, backg… | 0.0 | insufficient_theme_words |
| `pixabay:119128` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | insufficient_theme_words |
| `pixabay:119129` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | insufficient_theme_words |
| `pixabay:119131` | cascade, river, waterfall, forest, stream, nature, view, gezi, background, beautiful wall… | 0.0 | insufficient_theme_words |
| `pixabay:120110` | buddha, money, nature, waterfall, water, mountains, wealth, journey | 0.0 | insufficient_theme_words |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | insufficient_theme_words |
| `pixabay:120255` | waterfall, cascade, river, beautiful wallpaper, that, nature, view, trip, stream, wave, v… | 0.0 | insufficient_theme_words |

### 19 · `sc-19` · Calm

**Brief:** The Lake Holds the Whole Mountain — *The lake holds the whole mountain* / *Озеро бережно держит целую гору*  
**Queries:** `mirror lake mountain`, `still lake reflection`, `calm mountain lake`, `lake reflection mountains` (fallback), `quiet mountain lake vertical` (fallback)

**Accepted:** `pixabay:292430` — albula, lake, switzerland, summer, blue, turquoise, water, mountain, landscape, flyover, drone, reel

- Source metadata: **2160×3840**, 20.0 s; actual `ffprobe`: **2160×3840**, 20.69 s, 29.97 fps.
- Score: **89.0** = title 18 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `lake`, `mountain`, `water`
- Source page: https://pixabay.com/videos/id-292430/ · credit: **xat-ch** · Pixabay Content License.
- Encoded: 720p **2.09 MB**, 1080p **6.25 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:227511` | river, waterfall, cave, forest, moss, cascade, trees, mountain, scenic, rocks, fall, kenn… | 70.0 | score_below_80 |
| `pixabay:375615` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375617` | river, goal, forest, view, nature, mountain, moss, green, herb, reflection, trees, tree, … | 70.0 | score_below_80 |
| `pixabay:375618` | river, goal, forest, view, nature, mountain, moss, green, herb, reflection, trees, tree, … | 70.0 | score_below_80 |
| `pixabay:375619` | river, goal, forest, view, nature, mountain, moss, green, herb, reflection, trees, tree, … | 70.0 | score_below_80 |
| `pixabay:375621` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375622` | river, goal, forest, view, nature, mountain, moss, green, herb, reflection, trees, tree, … | 70.0 | score_below_80 |
| `pixabay:375623` | river, goal, forest, view, nature, mountain, moss, green, herb, reflection, trees, tree, … | 70.0 | score_below_80 |
| `pixabay:375624` | river, goal, forest, view, nature, mountain, moss, green, herb, reflection, trees, tree, … | 70.0 | score_below_80 |
| `pixabay:375626` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |

### 20 · `sc-20` · Calm

**Brief:** The Forest Repeats Itself in Water — *The forest repeats itself in water* / *Лес повторяет себя в воде*  
**Queries:** `forest lake reflection`, `trees reflected water`, `still water forest`, `tree reflection lake` (fallback), `calm forest water vertical` (fallback)

**Accepted:** `pixabay:327504` — lake, the water, nature, liquid, blue, sky, trees, forest, landscape, fall, branches, sun, silhouette, foliage, undergrowth, reflections, luminous, garden, colorful, dead leaves, …

- Source metadata: **2160×3840**, 10.0 s; actual `ffprobe`: **2160×3840**, 10.07 s, 30.00 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `forest`, `trees`, `water`, `lake`
- Source page: https://pixabay.com/videos/id-327504/ · credit: **TatianaTz** · Pixabay Content License.
- Encoded: 720p **2.07 MB**, 1080p **6.29 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:386545` | burney falls, mcalthur burney falls, california, cascade waterfall, waterfall bridge, lus… | 77.0 | score_below_80 |
| `pixabay:152469` | river, mountain, beautiful wallpaper, trees, forest, cloudy, nature, that, flow, trip, se… | 70.0 | score_below_80 |
| `pixabay:152470` | reeds, river, mountain, nature, beautiful wallpaper, flow, trip, season, climate, botanic… | 70.0 | score_below_80 |
| `pixabay:152472` | reeds, river, mountain, nature, beautiful wallpaper, flow, trip, season, climate, botanic… | 70.0 | score_below_80 |
| `pixabay:152475` | reeds, river, mountain, nature, flow, trip, season, climate, botanical, calm, peaceful, r… | 70.0 | score_below_80 |
| `pixabay:152481` | reeds, river, flow, season, climate, botanical, calm, forest, trees, park, nature, daytime | 70.0 | score_below_80 |
| `pixabay:326081` | nature, autumn, river, water, stream, forest, landscape, fall, leaves, rocks, flowing, pe… | 70.0 | score_below_80 |
| `pixabay:387085` | kayaking, adventure, travel, kayak, water, lake, outdoors, forest | 70.0 | score_below_80 |
| `pixabay:275420` | dawn, heaven, lake, forest, reflection, nature, finland, silence | 64.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |

### 21 · `sc-21` · Calm

**Brief:** Morning Fog Rests on the Water — *Morning fog rests on the water* / *Утренний туман лежит на воде*  
**Queries:** `morning fog lake`, `misty lake morning`, `calm water fog`, `lake mist dawn` (fallback), `morning water fog vertical` (fallback)

**Accepted:** `pixabay:375833` — lake, water, mountain, nature, tranquility, blue, reflection, summer, sunlight, travel, relaxation, environment, coastline, horizon, idyllic, europe, sky, rippled, landscape - sce…

- Source metadata: **2160×3840**, 47.0 s; actual `ffprobe`: **2160×3840**, 47.38 s, 29.97 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `lake`, `water`, `calm`
- Source page: https://pixabay.com/videos/id-375833/ · credit: **Matthias_Groeneveld** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.28 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:115179` | poznan, shafts, lake, water, insects, flora, cane, west, plants, poland, sunset, landscap… | 0.0 | insufficient_theme_words |
| `pixabay:118129` | stones, sea, black sea, nature, water, sky, clouds, holiday, vacation, beach, sand | 0.0 | stop_words:vacation |
| `pixabay:119131` | cascade, river, waterfall, forest, stream, nature, view, gezi, background, beautiful wall… | 0.0 | no_theme_anchor |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | insufficient_theme_words |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | insufficient_theme_words |
| `pixabay:123180` | stones, machine, auto, mountains, vertical video, nature | 0.0 | no_theme_anchor |
| `pixabay:123995` | stones, sea, waves, lake, summer, water, nature | 0.0 | insufficient_theme_words |
| `pixabay:124774` | mountains, lake, water, sky, clouds, rain, vertical video | 0.0 | insufficient_theme_words |
| `pixabay:125210` | mountains, summer, stones, hike, tourist, clouds, vertical video, nature | 0.0 | stop_words:tourist |
| `pixabay:125307` | rocks, lake, mountains, water, clouds, vertical video, nature | 0.0 | insufficient_theme_words |

### 22 · `sc-22` · Calm

**Brief:** Grey Clouds Without Any Sound — *Grey clouds move without any sound* / *Серые облака идут без звука*  
**Queries:** `overcast sky`, `grey clouds`, `cloudy sky`, `soft clouds sky`, `grey sky timelapse` (fallback), `overcast clouds sky` (fallback), `clouds without sun` (fallback)

**Accepted:** `pixabay:231589` — sky, clouds, cloudscape, cloudformation, cloudy skies, nature

- Source metadata: **2160×3840**, 25.0 s; actual `ffprobe`: **2160×3840**, 25.37 s, 30.00 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `clouds`, `cloudy`, `sky`
- Source page: https://pixabay.com/videos/id-231589/ · credit: **PWLPL** · Pixabay Content License.
- Encoded: 720p **2.11 MB**, 1080p **6.21 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:133802` | sea, ocean, beach, wave, sky, climate, season, sunny, trip, holiday, tourism, clean, rela… | 77.0 | score_below_80 |
| `pixabay:155031` | tree, leaves, branch, wind, view, sky, cloudy, calm, peaceful, background, forest, enviro… | 77.0 | score_below_80 |
| `pixabay:156291` | sea, ocean, wave, cliff, beautiful wallpaper, coast, sky, beach, nature, background, seas… | 77.0 | score_below_80 |
| `pixabay:156292` | ocean, sea, wave, cliff, coast, beach, beautiful wallpaper, nature, season, trip, gezi, i… | 77.0 | score_below_80 |
| `pixabay:156323` | ocean, sea, beautiful wallpaper, wave, cliff, coast, beach, nature, season, trip, gezi, i… | 77.0 | score_below_80 |
| `pixabay:232363` | sailboat, trip, sea, ocean, tourism, wave, calm, peaceful, light, holiday, climate, seaso… | 77.0 | score_below_80 |
| `pixabay:232419` | tree, thorny, summer, herb, sky, sun, sunset, silhouette, sea, clouds, light, atmosphere,… | 77.0 | score_below_80 |
| `pixabay:245992` | tree, nature, autumn, leaves, branches, herb, cloudy, sky, clouds, winter, wind, gloomy, … | 77.0 | score_below_80 |
| `pixabay:337759` | sea, ocean, coast, wave, nature, view, beach, trip, climate, season, that, tourism, dayti… | 77.0 | score_below_80 |
| `pixabay:378423` | sunrise, nature, landscape, sun, beach, sea, sand, reflections, the water, to flow, sky, … | 77.0 | score_below_80 |

### 23 · `sc-23` · Calm

**Brief:** Dawn Opens Over the Valley — *Dawn opens slowly over the valley* / *Рассвет медленно открывается над долиной*  
**Queries:** `dawn valley`, `sunrise valley mist`, `morning valley light`, `valley sunrise fog` (fallback), `dawn over valley vertical` (fallback), `morning lake sunrise` (fallback)

**Accepted:** `pixabay:86548` — sunrise, lake, water, landscape, dawn, morning, nature, live wallpaper, mobile screensaver

- Source metadata: **2160×3840**, 10.0 s; actual `ffprobe`: **2160×3840**, 10.31 s, 29.97 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `dawn`, `sunrise`, `morning`, `lake`, `water`
- Source page: https://pixabay.com/videos/id-86548/ · credit: **WOKANDAPIX** · Pixabay Content License.
- Encoded: 720p **2.12 MB**, 1080p **6.29 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:305320` | dawn, sunrise, beach, sea, landscape, nature, waves, the water, foam, sand, side, mousse,… | 75.0 | score_below_80 |
| `pixabay:375844` | mountain, sun, nature, snow, glacier, sky, sunlight, blue, morning, beauty in nature, out… | 70.0 | score_below_80 |
| `pixabay:229045` | sea, beach, sunrise, reflections, waves, light breeze, sand, maritime, sunny, freshness, … | 64.0 | score_below_80 |
| `pixabay:301800` | nature, landscape, mountain, sky, trees, summer, sunrise, dawn, forest, environment, clou… | 58.0 | score_below_80 |
| `pixabay:115179` | poznan, shafts, lake, water, insects, flora, cane, west, plants, poland, sunset, landscap… | 0.0 | no_theme_anchor |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | no_theme_anchor |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | no_theme_anchor |
| `pixabay:123180` | stones, machine, auto, mountains, vertical video, nature | 0.0 | no_theme_anchor |
| `pixabay:124774` | mountains, lake, water, sky, clouds, rain, vertical video | 0.0 | no_theme_anchor |
| `pixabay:125210` | mountains, summer, stones, hike, tourist, clouds, vertical video, nature | 0.0 | stop_words:tourist |

### 24 · `sc-24` · Calm

**Brief:** Still Water Accepts the Grey Sky — *Still water accepts the grey sky* / *Тихая вода принимает серое небо*  
**Queries:** `still water grey sky`, `calm lake overcast`, `quiet water sky`, `still lake grey sky` (fallback), `quiet water overcast vertical` (fallback)

**Accepted:** `pixabay:347483` — lake, nature, landscape, water, sky, outdoors, forest, sunset

- Source metadata: **2160×3840**, 28.0 s; actual `ffprobe`: **2160×3840**, 28.60 s, 30.00 fps.
- Score: **82.0** = title 18 + description 25 + tags 16 + combinations 8 + stop words 10 + nature 5.
- Matched theme words: `water`, `sky`, `lake`
- Source page: https://pixabay.com/videos/id-347483/ · credit: **NatureAmbience** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.26 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:374335` | sea, nature, ocean, beach, sunset, water, underwater, waves, sand, seascape, horizon, sky… | 70.0 | score_below_80 |
| `pixabay:374338` | sea, nature, ocean, beach, sunset, water, underwater, waves, sand, seascape, horizon, sky… | 70.0 | score_below_80 |
| `pixabay:124774` | mountains, lake, water, sky, clouds, rain, vertical video | 64.0 | score_below_80 |
| `pixabay:328695` | lake, nature, landscape, water, tourism, reflection, clouds, sky, outdoors, park, fall | 57.0 | score_below_80 |
| `pixabay:118129` | stones, sea, black sea, nature, water, sky, clouds, holiday, vacation, beach, sand | 0.0 | stop_words:vacation |
| `pixabay:118130` | flowers, nature, landscape, sky, mountains, field, holiday, spring, summer, picnic, vacat… | 0.0 | stop_words:vacation |
| `pixabay:119129` | river, that, waterfall, forest, stream, cascade, nature, view, gezi, background, green, w… | 0.0 | no_theme_anchor |
| `pixabay:119131` | cascade, river, waterfall, forest, stream, nature, view, gezi, background, beautiful wall… | 0.0 | no_theme_anchor |
| `pixabay:120110` | buddha, money, nature, waterfall, water, mountains, wealth, journey | 0.0 | insufficient_theme_words |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | insufficient_theme_words |

### 25 · `sc-25` · Path

**Brief:** A Narrow Trail Enters the Forest — *A narrow trail enters the forest* / *Узкая тропа входит в лес*  
**Queries:** `forest trail`, `narrow path forest`, `woodland trail`, `forest walking path` (fallback), `woods trail vertical` (fallback)

**Accepted:** `pixabay:272349` — path, trail, forest, nature, landscape, woods, spring, mountain

- Source metadata: **2160×3840**, 56.0 s; actual `ffprobe`: **2160×3840**, 56.49 s, 29.97 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `trail`, `path`, `forest`, `woods`
- Source page: https://pixabay.com/videos/id-272349/ · credit: **RoseShira** · Pixabay Content License.
- Encoded: 720p **2.11 MB**, 1080p **6.25 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:177568` | river, mountains, fog, haze, trees, foliage, forest, woodland, wilderness, green, outdoor… | 70.0 | score_below_80 |
| `pixabay:386545` | burney falls, mcalthur burney falls, california, cascade waterfall, waterfall bridge, lus… | 70.0 | score_below_80 |
| `pixabay:374719` | tree, nature, forest, landscape, wood, trees, branches, autumn, woods | 57.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | no_theme_anchor |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | no_theme_anchor |
| `pixabay:123180` | stones, machine, auto, mountains, vertical video, nature | 0.0 | no_theme_anchor |
| `pixabay:124774` | mountains, lake, water, sky, clouds, rain, vertical video | 0.0 | no_theme_anchor |
| `pixabay:125210` | mountains, summer, stones, hike, tourist, clouds, vertical video, nature | 0.0 | stop_words:tourist |
| `pixabay:125307` | rocks, lake, mountains, water, clouds, vertical video, nature | 0.0 | no_theme_anchor |

### 26 · `sc-26` · Path

**Brief:** A Narrow Road Enters the Trees — *The narrow road enters the trees* / *Узкая дорога тихо входит в лес*  
**Queries:** `forest road`, `narrow road forest`, `road through trees`, `country road forest`, `road woods` (fallback), `forest lane` (fallback), `asphalt road trees` (fallback)

**Accepted:** `pixabay:237209` — road, trees, path, forest, autumn, mountain, sunset, woods, trail, sunrise, dawn, magical, spring, nature, landscape

- Source metadata: **2160×3840**, 17.0 s; actual `ffprobe`: **2160×3840**, 17.80 s, 30.00 fps.
- Score: **100.0** = title 25 + description 25 + tags 20 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `road`, `forest`, `trees`, `woods`
- Source page: https://pixabay.com/videos/id-237209/ · credit: **neilsubing18** · Pixabay Content License.
- Encoded: 720p **2.17 MB**, 1080p **6.26 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:225287` | river, bridge, water, sky, clouds, road, trees, forest, drone, nature | 77.0 | score_below_80 |
| `pixabay:310897` | autumn, leaves, nature, fall, foliage, forest, wood, maple, tea, road, ground, mood, tree… | 77.0 | score_below_80 |
| `pixabay:375607` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375608` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375609` | river, goal, reflection, forest, nature, view, trees, tree, moss, light, mountain, trip, … | 70.0 | score_below_80 |
| `pixabay:375615` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375621` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:375626` | moss, green, herb, river, goal, reflection, forest, nature, view, trees, tree, light, mou… | 70.0 | score_below_80 |
| `pixabay:374719` | tree, nature, forest, landscape, wood, trees, branches, autumn, woods | 68.0 | score_below_80 |
| `pixabay:315092` | autumn, leaves, fall, nature, foliage, forest, wood, maple, road, ground, trees, mood, la… | 52.0 | score_below_80 |

### 27 · `sc-27` · Path

**Brief:** A Mountain Valley Opens Into Cloud — *A mountain valley opens into cloud* / *Горная долина открывается в облако*  
**Queries:** `mountain valley clouds`, `mountain pass clouds`, `alpine valley`, `mountain ridge clouds`, `high mountain valley` (fallback), `cloudy mountain pass` (fallback), `mountain valley fog` (fallback)

**Accepted:** `pixabay:254787` — mountain, evening adventure, clouds, sky, enjoying nature, amazing nature, hike, wanderlust, beautiful, mountain air, outdoors, bavaria, eibsee, upper bavaria, alpine panorama, la…

- Source metadata: **2160×3840**, 12.0 s; actual `ffprobe`: **2160×3840**, 12.26 s, 59.94 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `mountain`, `clouds`, `alpine`
- Source page: https://pixabay.com/videos/id-254787/ · credit: **nirjharbasakuet** · Pixabay Content License.
- Encoded: 720p **2.08 MB**, 1080p **6.25 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:386375` | soca river, triglav national park, slovenia, emerald river, turquoise water, alpine river… | 77.0 | score_below_80 |
| `pixabay:197166` | hills, mountains, hill, trees, forest, bali, fog, clouds, sky, valley, scenery, mystical,… | 45.0 | score_below_80 |
| `pixabay:120255` | waterfall, cascade, river, beautiful wallpaper, that, nature, view, trip, stream, wave, v… | 0.0 | insufficient_theme_words |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | no_theme_anchor |
| `pixabay:125314` | river, forest, mountains, water, nature, flow, vertical video | 0.0 | duration_below_9s |
| `pixabay:125449` | mountains, forest, vertical video, nature, landscape, green, clouds | 0.0 | duration_below_9s |
| `pixabay:131824` | spitz, pet, dog, mountains, waterfall, vertical video, animal, nature | 0.0 | stop_words:animal |
| `pixabay:134208` | plant, autumn, mountains, sky, flora, forest, nature | 0.0 | duration_below_9s |
| `pixabay:151707` | flowers, spring flowers, meadow, field, wind, golden, blowing, mountain side, spring, cal… | 0.0 | duration_below_9s |
| `pixabay:152469` | river, mountain, beautiful wallpaper, trees, forest, cloudy, nature, that, flow, trip, se… | 0.0 | insufficient_theme_words |

### 28 · `sc-28` · Path

**Brief:** The Horizon Opens at First Light — *The horizon opens at first light* / *Горизонт открывается в первом свете*  
**Queries:** `dawn horizon`, `sunrise horizon`, `open horizon morning`, `horizon sunrise sky` (fallback), `open horizon vertical` (fallback), `sunrise over lake` (fallback)

**Accepted:** `pixabay:188870` — sunset, sunrise, lake, red, orange, water, reflection, tranquil, peaceful, b roll, beautiful, nature, lake shore, smooth, colorful

- Source metadata: **2160×3840**, 12.0 s; actual `ffprobe`: **2160×3840**, 12.70 s, 30.00 fps.
- Score: **96.0** = title 25 + description 25 + tags 16 + combinations 15 + stop words 10 + nature 5.
- Matched theme words: `sunrise`, `lake`, `water`
- Source page: https://pixabay.com/videos/id-188870/ · credit: **JoshuaWoroniecki** · Pixabay Content License.
- Encoded: 720p **2.13 MB**, 1080p **6.23 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:360632` | bee, hoverfly, pollinating insect, garden insect, wildlife, biodiversity, garden helper, … | 77.0 | score_below_80 |
| `pixabay:360633` | bee, hoverfly, pollinating insect, garden insect, wildlife, biodiversity, garden helper, … | 77.0 | score_below_80 |
| `pixabay:360634` | bee, hoverfly, pollinating insect, garden insect, wildlife, wild flowers, garden flowers,… | 77.0 | score_below_80 |
| `pixabay:360963` | garden flowers, flowering, bee, bourdon, hoverfly, pollinating insect, garden insect, bio… | 77.0 | score_below_80 |
| `pixabay:360964` | garden flowers, flowering, bee, bourdon, hoverfly, pollinating insect, garden insect, bio… | 77.0 | score_below_80 |
| `pixabay:360969` | garden flowers, flowering, bee, bourdon, hoverfly, pollinating insect, garden insect, bio… | 77.0 | score_below_80 |
| `pixabay:305320` | dawn, sunrise, beach, sea, landscape, nature, waves, the water, foam, sand, side, mousse,… | 75.0 | score_below_80 |
| `pixabay:374335` | sea, nature, ocean, beach, sunset, water, underwater, waves, sand, seascape, horizon, sky… | 70.0 | score_below_80 |
| `pixabay:374338` | sea, nature, ocean, beach, sunset, water, underwater, waves, sand, seascape, horizon, sky… | 70.0 | score_below_80 |
| `pixabay:375844` | mountain, sun, nature, snow, glacier, sky, sunlight, blue, morning, beauty in nature, out… | 70.0 | score_below_80 |

### 29 · `sc-29` · Path

**Brief:** The Path Fades Into the Fog — *The path fades into the fog* / *Тропа тихо растворяется в тумане*  
**Queries:** `forest path fog`, `foggy trail woods`, `path mist forest`, `misty forest path` (fallback), `foggy trail vertical` (fallback)

**Accepted:** `pixabay:202302` — mountains, trees, forest, woods, sunset, sunrise, sky, travel, path, clouds, water, autumn, nature, landscape

- Source metadata: **2160×3840**, 10.0 s; actual `ffprobe`: **2160×3840**, 10.77 s, 60.00 fps.
- Score: **93.0** = title 25 + description 25 + tags 20 + combinations 8 + stop words 10 + nature 5.
- Matched theme words: `path`, `forest`, `woods`, `trees`
- Source page: https://pixabay.com/videos/id-202302/ · credit: **Excomfy** · Pixabay Content License.
- Encoded: 720p **2.10 MB**, 1080p **6.17 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:386545` | burney falls, mcalthur burney falls, california, cascade waterfall, waterfall bridge, lus… | 70.0 | score_below_80 |
| `pixabay:175977` | river, stream, trees, forest, fog, view, clouds, sky, nature | 57.0 | score_below_80 |
| `pixabay:374719` | tree, nature, forest, landscape, wood, trees, branches, autumn, woods | 57.0 | score_below_80 |
| `pixabay:197166` | hills, mountains, hill, trees, forest, bali, fog, clouds, sky, valley, scenery, mystical,… | 45.0 | score_below_80 |
| `pixabay:118131` | dandelion, flower, nature, landscape, mountains, forest, tree, rocks, picnic, vacation | 0.0 | stop_words:vacation |
| `pixabay:120111` | water, waterfall, nature, tea, cup, vertical video, mountains, landscape | 0.0 | no_theme_anchor |
| `pixabay:121903` | waterfall, water, plant, summer, vertical video, nature, mountains | 0.0 | no_theme_anchor |
| `pixabay:123180` | stones, machine, auto, mountains, vertical video, nature | 0.0 | no_theme_anchor |
| `pixabay:124774` | mountains, lake, water, sky, clouds, rain, vertical video | 0.0 | no_theme_anchor |
| `pixabay:125210` | mountains, summer, stones, hike, tourist, clouds, vertical video, nature | 0.0 | stop_words:tourist |

### 30 · `sc-30` · Path

**Brief:** Sunrise Fills the Wide Valley — *Sunrise fills the wide open valley* / *Рассвет наполняет широкую открытую долину*  
**Queries:** `sunrise valley`, `wide valley morning`, `valley dawn light`, `sunrise mountains valley`, `open valley sunrise` (fallback), `morning valley horizon` (fallback), `dawn over valley` (fallback)

**Accepted:** `pixabay:146303` — plants, morning, frozen, ice, light, snow, cold, nature, sunrise

- Source metadata: **2160×3840**, 9.0 s; actual `ffprobe`: **2160×3840**, 9.12 s, 24.00 fps.
- Score: **82.0** = title 18 + description 25 + tags 16 + combinations 8 + stop words 10 + nature 5.
- Matched theme words: `sunrise`, `morning`, `light`
- Source page: https://pixabay.com/videos/id-146303/ · credit: **PatriciaFrancoM** · Pixabay Content License.
- Encoded: 720p **2.09 MB**, 1080p **6.16 MB** (CRF 16), 7.0 s, 30 fps, no audio.

**Rejected candidates (top 10):**

| Candidate | Metadata | Score | Reason |
| --- | --- | ---: | --- |
| `pixabay:336929` | the black sea, varna, bulgaria, sunrise, dawn, reflections, walleye, movement, waves, lig… | 70.0 | score_below_80 |
| `pixabay:360632` | bee, hoverfly, pollinating insect, garden insect, wildlife, biodiversity, garden helper, … | 70.0 | score_below_80 |
| `pixabay:360633` | bee, hoverfly, pollinating insect, garden insect, wildlife, biodiversity, garden helper, … | 70.0 | score_below_80 |
| `pixabay:360634` | bee, hoverfly, pollinating insect, garden insect, wildlife, wild flowers, garden flowers,… | 70.0 | score_below_80 |
| `pixabay:360963` | garden flowers, flowering, bee, bourdon, hoverfly, pollinating insect, garden insect, bio… | 70.0 | score_below_80 |
| `pixabay:360964` | garden flowers, flowering, bee, bourdon, hoverfly, pollinating insect, garden insect, bio… | 70.0 | score_below_80 |
| `pixabay:360969` | garden flowers, flowering, bee, bourdon, hoverfly, pollinating insect, garden insect, bio… | 70.0 | score_below_80 |
| `pixabay:375844` | mountain, sun, nature, snow, glacier, sky, sunlight, blue, morning, beauty in nature, out… | 70.0 | score_below_80 |
| `pixabay:305320` | dawn, sunrise, beach, sea, landscape, nature, waves, the water, foam, sand, side, mousse,… | 68.0 | score_below_80 |
| `pixabay:260554` | sunrise, nature, landscape, the sun, in the morning, dawn, sky, clouds, warsaw, poland, v… | 67.0 | score_below_80 |

## Rejection reasons

| Reason | Count |
| --- | ---: |
| `archived_v8_source` | 131 |
| `duration_below_9s` | 1612 |
| `insufficient_theme_words` | 2717 |
| `large:not_vertical` | 109 |
| `missing_required_combination` | 1 |
| `missing_required_theme` | 435 |
| `no_theme_anchor` | 1508 |
| `score_below_80` | 191 |
| `stop_words` | 2834 |

The report is generated by `scripts/build_catalog.py` and committed by `.github/workflows/build.yml` together with the catalog files.
