/* Yoursanctuary — unified 60-scene registry. */
(function () {
  'use strict';

  var TOTAL = 60;
  var TABLE = [
    // 1–6. Укрытие
    ['v1', 5], ['archive', 1], ['v1', 10], ['pexels', 17], ['v1', 9], ['pexels', 3],

    // 7–17. Сумрачный лес
    ['archive', 2], ['v1', 2], ['v1', 7], ['archive', 3], ['pexels', 16], ['archive', 4],
    ['archive', 5], ['v1', 8], ['archive', 6], ['v1', 18], ['pexels', 19],

    // 18–29. Спуск
    ['pexels', 6], ['pexels', 18], ['pexels', 8], ['v1', 14], ['archive', 7],
    ['v1', 12], ['pexels', 9], ['v1', 28], ['v1', 15], ['v1', 17],
    ['pexels', 22], ['pexels', 24],

    // 30. Порог
    ['archive', 8],

    // 31–38. Восхождение
    ['v1', 21], ['pexels', 10], ['v1', 24], ['v1', 20],
    ['pexels', 11], ['v1', 19], ['pexels', 25], ['archive', 9],

    // 39–46. Возвращение в знакомый мир
    ['archive', 10], ['pexels', 7], ['pexels', 12], ['v1', 4],
    ['v1', 13], ['pexels', 26], ['v1', 23], ['pexels', 27],

    // 47–54. Свой путь
    ['v1', 25], ['pexels', 20], ['pexels', 13], ['v1', 26],
    ['pexels', 29], ['v1', 29], ['v1', 27], ['pexels', 28],

    // 55–60. Свобода
    ['v1', 30], ['v1', 1], ['archive', 11], ['v1', 11], ['pexels', 23], ['pexels', 30]
  ];

  var STAGES = {
    entry: { en: 'ENTRY', ru: 'ВХОД' },
    shadow: { en: 'SHADOW', ru: 'ТЕНЬ' },
    abyss: { en: 'ABYSS', ru: 'БЕЗДНА' },
    threshold: { en: 'THRESHOLD', ru: 'ПОРОГ' },
    awakening: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' },
    integration: { en: 'INTEGRATION', ru: 'ИНТЕГРАЦИЯ' },
    path: { en: 'PATH', ru: 'ПУТЬ' },
    horizon: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }
  };

  function stageForOrder(order) {
    if (order <= 6) return 'entry';
    if (order <= 17) return 'shadow';
    if (order <= 29) return 'abyss';
    if (order === 30) return 'threshold';
    if (order <= 38) return 'awakening';
    if (order <= 46) return 'integration';
    if (order <= 54) return 'path';
    return 'horizon';
  }

  function pad2(value) {
    var number = Math.max(0, Number(value) || 0);
    return (number < 10 ? '0' : '') + number;
  }

  function numberFromId(id) {
    var match = /(\d+)$/.exec(String(id || ''));
    return match ? Number(match[1]) : null;
  }

  function copyClip(clip) {
    var copy = {};
    for (var key in clip) {
      if (Object.prototype.hasOwnProperty.call(clip, key)) copy[key] = clip[key];
    }
    return copy;
  }

  function globalList(name) {
    try {
      if (typeof window === 'undefined') return null;
      var value = window[name];
      return Array.isArray(value) ? value : null;
    } catch (_) {
      return null;
    }
  }

  function hasSource(clip) {
    return Boolean(clip && (clip.url720 || clip.url1080 || clip.url));
  }

  function collect(list, keyOf) {
    var map = {};
    if (!list || !list.length) return map;
    for (var i = 0; i < list.length; i += 1) {
      var clip = list[i];
      if (!hasSource(clip)) continue;
      var key = keyOf(clip);
      if (key === null || key === undefined || key === '') continue;
      if (!Object.prototype.hasOwnProperty.call(map, key)) map[key] = clip;
    }
    return map;
  }

  var v1List = globalList('VIDEOS_DATA');
  var pexelsList = globalList('VIDEOS_PEXELS');
  if (!pexelsList || !pexelsList.length) pexelsList = globalList('VIDEOS_PEXELS_DATA');

  var v1 = collect(v1List, function (clip) {
    return numberFromId(clip.id);
  });
  var pexels = collect(pexelsList, function (clip) {
    return Number(clip.order);
  });

  var ARCHIVE_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/random/';
  var ARCHIVE = [
    {
      id: 'ar-01', order: 1, title: 'A Foggy Morning in the Forest',
      sourcePage: 'https://mixkit.co/free-stock-video/', source: 'mixkit', credit: 'Mixkit', license: 'Mixkit License',
      size: 6456262, soundCategory: 'fog', trackId: 'fog-01',
      caption_en: 'fog moves between the trees', caption_ru: 'туман идёт между деревьями'
    },
    {
      id: 'ar-02', order: 2, title: 'The Forest Holds Its Breath',
      sourcePage: 'https://mixkit.co/free-stock-video/', source: 'mixkit', credit: 'Mixkit', license: 'Mixkit License',
      size: 6655822, soundCategory: 'fog', trackId: 'fog-02',
      caption_en: 'the wood keeps its own silence', caption_ru: 'лес хранит своё молчание'
    },
    {
      id: 'ar-03', order: 3, title: 'Rain Over the Dark Forest',
      sourcePage: 'https://mixkit.co/free-stock-video/', source: 'mixkit', credit: 'Mixkit', license: 'Mixkit License',
      size: 8107058, soundCategory: 'rain', trackId: 'rain-01',
      caption_en: 'rain settles on the needles', caption_ru: 'дождь оседает на иглах'
    },
    {
      id: 'ar-04', order: 4, title: 'Above the Cloud Forest',
      sourcePage: 'https://mixkit.co/free-stock-video/', source: 'mixkit', credit: 'Mixkit', license: 'Mixkit License',
      size: 2541101, soundCategory: 'space', trackId: 'space-02',
      caption_en: 'from above, the mist is a sea', caption_ru: 'сверху туман — это море'
    },
    {
      id: 'ar-05', order: 5, title: 'Fog Between the Pines',
      sourcePage: 'https://pixabay.com/videos/id-388695/', source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      size: 8529807, soundCategory: 'fog', trackId: 'fog-03',
      caption_en: 'the pines dissolve into the haze', caption_ru: 'сосны растворяются в дымке'
    },
    {
      id: 'ar-06', order: 6, title: 'A Clearing in the Mist',
      sourcePage: 'https://pixabay.com/videos/id-388696/', source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      size: 8600601, soundCategory: 'fog', trackId: 'fog-04',
      caption_en: 'the clearing appears and is gone', caption_ru: 'поляна появляется и исчезает'
    },
    {
      id: 'ar-07', order: 7, title: 'Wind in the Conifers',
      sourcePage: 'https://pixabay.com/videos/id-389186/', source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      size: 8743494, soundCategory: 'fog', trackId: 'fog-05',
      caption_en: 'the wind moves through the needles', caption_ru: 'ветер идёт по хвое'
    },
    {
      id: 'ar-08', order: 8, title: 'Mist on the Old Trail',
      sourcePage: 'https://pixabay.com/videos/id-389194/', source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      size: 8506596, soundCategory: 'fog', trackId: 'fog-01',
      caption_en: 'the trail is only a suggestion', caption_ru: 'тропа — только намёк'
    },
    {
      id: 'ar-09', order: 9, title: 'Dew on a Single Thread',
      sourcePage: 'https://pixabay.com/videos/id-389208/', source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      size: 5396357, soundCategory: 'fog', trackId: 'fog-02',
      caption_en: 'a small world holds its light', caption_ru: 'маленький мир держит свой свет'
    },
    {
      id: 'ar-10', order: 10, title: 'An Alpine Meadow at Dawn',
      sourcePage: 'https://pixabay.com/videos/id-388565/', source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      size: 8555268, soundCategory: 'space', trackId: 'space-01',
      caption_en: 'the valley opens under the light', caption_ru: 'долина открывается под светом'
    },
    {
      id: 'ar-11', order: 11, title: 'A Mountain Under Cloud',
      sourcePage: 'https://pixabay.com/videos/id-388567/', source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      size: 8198928, soundCategory: 'space', trackId: 'space-02',
      caption_en: 'the ridge disappears into the sky', caption_ru: 'хребет уходит в небо'
    }
  ];
  for (var a = 0; a < ARCHIVE.length; a += 1) {
    var archiveUrl = ARCHIVE_ROOT + ARCHIVE[a].id + '.mp4';
    ARCHIVE[a].url = archiveUrl;
    ARCHIVE[a].url720 = archiveUrl;
    ARCHIVE[a].url1080 = archiveUrl;
    ARCHIVE[a].size720 = ARCHIVE[a].size;
    ARCHIVE[a].width = 1080;
    ARCHIVE[a].height = 1920;
    ARCHIVE[a].duration = 7.0;
    ARCHIVE[a].tier = '1080';
    ARCHIVE[a].vertical = true;
    ARCHIVE[a].is_finale = false;
    ARCHIVE[a].is_surreal = false;
  }
  var archive = collect(ARCHIVE, function (clip) {
    return Number(clip.order);
  });
  window.VIDEOS_FATE_ARCHIVE = ARCHIVE;

  var usedIds = {};
  var usedUrls = {};
  var unified = [];

  function pushClip(base, source) {
    if (!hasSource(base)) return false;
    var order = unified.length + 1;
    if (order > TOTAL) return false;
    var idKey = source + ':' + String(base.id || base.order || '');
    var urlKey = String(base.url720 || base.url1080 || base.url || '');
    if (usedIds[idKey] || usedUrls[urlKey]) return false;
    usedIds[idKey] = true;
    usedUrls[urlKey] = true;

    var stage = stageForOrder(order);
    var clip = copyClip(base);
    clip.id = 'u-' + pad2(order);
    clip.order = order;
    clip.sourceId = base.id;
    clip.sourceNumber = source === 'v1' ? numberFromId(base.id) : Number(base.order);
    clip.sourceOrder = Number(base.order) || null;
    clip.stage = stage;
    clip.archetype = STAGES[stage].en;
    clip.stageLabel = { en: STAGES[stage].en, ru: STAGES[stage].ru };
    unified.push(clip);
    return true;
  }

  for (var i = 0; i < TABLE.length && unified.length < TOTAL; i += 1) {
    var row = TABLE[i];
    var base = row[0] === 'v1' ? v1[row[1]] : (row[0] === 'archive' ? archive[row[1]] : pexels[row[1]]);
    pushClip(base, row[0]);
  }

  function fillFrom(list, source) {
    if (!list || unified.length >= TOTAL) return;
    for (var index = 0; index < list.length && unified.length < TOTAL; index += 1) {
      pushClip(list[index], source);
    }
  }

  if (unified.length < TOTAL) {
    fillFrom(v1List, 'v1');
    fillFrom(pexelsList, 'pexels');
  }

  window.VIDEOS_UNIFIED = unified;
  window.VIDEOS_UNIFIED_TOTAL = unified.length;

  /* YS-PROD-02: the approved twenty-scene production route. */
  var PROD_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/story%201/';
  var PROD_02 = [
    {
      id: 'p02-01', order: 1, kind: 'ys-prod-02', sourceId: 'ys14-01-17360918', sourcePage: 'https://www.pexels.com/video/17360918/',
      title: "Forest seen from a dark cave", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-01.mp4', url1080: PROD_ROOT + '1-01.mp4', url720: PROD_ROOT + '1-01.mp4',
      size: 1160564, size720: 1160564, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'entry', archetype: 'ENTRY', stageLabel: { en: 'ENTRY', ru: 'ВХОД' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-01', caption_en: "It's lighter beyond the opening", caption_ru: "За проёмом светлее"
    },
    {
      id: 'p02-02', order: 2, kind: 'ys-prod-02', sourceId: 'ys14-02-5473790', sourcePage: 'https://www.pexels.com/video/5473790/',
      title: "A trail between a boulder and a leaning trunk", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-02.mp4', url1080: PROD_ROOT + '1-02.mp4', url720: PROD_ROOT + '1-02.mp4',
      size: 1213426, size720: 1213426, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'entry', archetype: 'ENTRY', stageLabel: { en: 'ENTRY', ru: 'ВХОД' }, is_finale: false, is_surreal: false,
      soundCategory: 'road', trackId: 'road-01', caption_en: "you step into the light", caption_ru: "я выхожу на свет"
    },
    {
      id: 'p02-03', order: 3, kind: 'ys-prod-02', sourceId: 'ys14-03-31808047', sourcePage: 'https://www.pexels.com/video/31808047/',
      title: "Forest trail", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-03.mp4', url1080: PROD_ROOT + '1-03.mp4', url720: PROD_ROOT + '1-03.mp4',
      size: 2861730, size720: 2861730, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'shadow', archetype: 'SHADOW', stageLabel: { en: 'SHADOW', ru: 'ТЕНЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'road', trackId: 'road-02', caption_en: "the path leads into the woods", caption_ru: "тропа ведёт в лес"
    },
    {
      id: 'p02-04', order: 4, kind: 'ys-prod-02', sourceId: 'ys14-04-11514997', sourcePage: 'https://www.pexels.com/video/11514997/',
      title: "Dark trail with fog ahead", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-04.mp4', url1080: PROD_ROOT + '1-04.mp4', url720: PROD_ROOT + '1-04.mp4',
      size: 4331040, size720: 4331040, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'shadow', archetype: 'SHADOW', stageLabel: { en: 'SHADOW', ru: 'ТЕНЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-03', caption_en: "ahead, the path is barely visible", caption_ru: "дальше тропу едва видно"
    },
    {
      id: 'p02-05', order: 5, kind: 'ys-prod-02', sourceId: 'px-15-36687354', sourcePage: 'https://www.pexels.com/video/36687354/',
      title: "Serene foggy forest path in autumn woods", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-05.mp4', url1080: PROD_ROOT + '1-05.mp4', url720: PROD_ROOT + '1-05.mp4',
      size: 2928820, size720: 2928820, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'threshold', archetype: 'THRESHOLD', stageLabel: { en: 'THRESHOLD', ru: 'ПОРОГ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-02', caption_en: "only what's close is clear", caption_ru: "я различаю только то, что рядом"
    },
    {
      id: 'p02-06', order: 6, kind: 'ys-prod-02', sourceId: 'px-02-38839630', sourcePage: 'https://www.pexels.com/video/38839630/',
      title: "Eerie misty landscape with fog and trees", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-06.mp4', url1080: PROD_ROOT + '1-06.mp4', url720: PROD_ROOT + '1-06.mp4',
      size: 3266385, size720: 3266385, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'shadow', archetype: 'SHADOW', stageLabel: { en: 'SHADOW', ru: 'ТЕНЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-02', caption_en: "that's enough for one step", caption_ru: "этого хватает на один шаг"
    },
    {
      id: 'p02-07', order: 7, kind: 'ys-prod-02', sourceId: 'px-4k-06', sourcePage: 'https://pixabay.com/videos/id-208837/',
      title: "Light Falling Through the Canopy", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1-07.mp4', url1080: PROD_ROOT + '1-07.mp4', url720: PROD_ROOT + '1-07.mp4',
      size: 393458, size720: 393458, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-02', caption_en: "light comes through the branches", caption_ru: "между ветвями проступает свет"
    },
    {
      id: 'p02-08', order: 8, kind: 'ys-prod-02', sourceId: 'px-14-17701266', sourcePage: 'https://www.pexels.com/video/17701266/',
      title: "The sun is setting over a river and a mountain", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-08.mp4', url1080: PROD_ROOT + '1-08.mp4', url720: PROD_ROOT + '1-08.mp4',
      size: 1943474, size720: 1943474, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-01', caption_en: "a little warmth lingers by the water", caption_ru: "у воды ещё держится тепло"
    },
    {
      id: 'p02-09', order: 9, kind: 'ys-prod-02', sourceId: 'sc-16', sourcePage: 'https://pixabay.com/videos/id-272770/',
      title: "Light Cuts Through the Dark Canopy", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1-09.mp4', url1080: PROD_ROOT + '1-09.mp4', url720: PROD_ROOT + '1-09.mp4',
      size: 327788, size720: 327788, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-05', caption_en: "you want to stay here a little longer", caption_ru: "здесь хочется задержаться"
    },
    {
      id: 'p02-10', order: 10, kind: 'ys-prod-02', sourceId: 'sc-22', sourcePage: 'https://pixabay.com/videos/id-231589/',
      title: "Grey Clouds Without Any Sound", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1-10.mp4', url1080: PROD_ROOT + '1-10.mp4', url720: PROD_ROOT + '1-10.mp4',
      size: 1492264, size720: 1492264, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-01', caption_en: "but the light fades", caption_ru: "но свет уходит"
    },
    {
      id: 'p02-11', order: 11, kind: 'ys-prod-02', sourceId: 'px-01-28716851', sourcePage: 'https://www.pexels.com/video/28716851/',
      title: "Misty forest with lush greenery", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-11.mp4', url1080: PROD_ROOT + '1-11.mp4', url720: PROD_ROOT + '1-11.mp4',
      size: 718388, size720: 718388, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-01', caption_en: "you look back to where the light was", caption_ru: "я оглядываюсь туда, где было светло"
    },
    {
      id: 'p02-12', order: 12, kind: 'ys-prod-02', sourceId: 'px-04-28462206', sourcePage: 'https://www.pexels.com/video/28462206/',
      title: "A foggy forest with trees and fog", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-12.mp4', url1080: PROD_ROOT + '1-12.mp4', url720: PROD_ROOT + '1-12.mp4',
      size: 288987, size720: 288987, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-03', caption_en: "now there's only mist behind you", caption_ru: "теперь за спиной только туман"
    },
    {
      id: 'p02-13', order: 13, kind: 'ys-prod-02', sourceId: 'sc-03', sourcePage: 'https://pixabay.com/videos/id-171443/',
      title: "Rain Falling Through Black Spruce", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1-13.mp4', url1080: PROD_ROOT + '1-13.mp4', url720: PROD_ROOT + '1-13.mp4',
      size: 201161, size720: 201161, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'rain', trackId: 'rain-01', caption_en: "beneath the rain, you hear a river", caption_ru: "за шумом дождя слышна река"
    },
    {
      id: 'p02-14', order: 14, kind: 'ys-prod-02', sourceId: 'px-05-5873218', sourcePage: 'https://www.pexels.com/video/5873218/',
      title: "A rocky river in a forest", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-14.mp4', url1080: PROD_ROOT + '1-14.mp4', url720: PROD_ROOT + '1-14.mp4',
      size: 212739, size720: 212739, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-01', caption_en: "you follow the sound", caption_ru: "я иду на звук"
    },
    {
      id: 'p02-15', order: 15, kind: 'ys-prod-02', sourceId: 'sc-06', sourcePage: 'https://pixabay.com/videos/id-188746/',
      title: "Fog Drifts Through Dark Woods", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1-15.mp4', url1080: PROD_ROOT + '1-15.mp4', url720: PROD_ROOT + '1-15.mp4',
      size: 1253292, size720: 1253292, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-05', caption_en: "the path disappears again", caption_ru: "тропа снова исчезает"
    },
    {
      id: 'p02-16', order: 16, kind: 'ys-prod-02', sourceId: 'ys14-15-8303295', sourcePage: 'https://www.pexels.com/video/8303295/',
      title: "Caucasus valley", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-16.mp4', url1080: PROD_ROOT + '1-16.mp4', url720: PROD_ROOT + '1-16.mp4',
      size: 4424072, size720: 4424072, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'path', archetype: 'PATH', stageLabel: { en: 'PATH', ru: 'ПУТЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-01', caption_en: "beyond the mist, a valley opens up", caption_ru: "за туманом открывается долина"
    },
    {
      id: 'p02-17', order: 17, kind: 'ys-prod-02', sourceId: 'ys14-16-40531225', sourcePage: 'https://www.pexels.com/video/40531225/',
      title: "Coastal cliffs under a cloudy sky", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-17.mp4', url1080: PROD_ROOT + '1-17.mp4', url720: PROD_ROOT + '1-17.mp4',
      size: 380488, size720: 380488, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-01', caption_en: "beyond the cliffs, the sea roars", caption_ru: "за скалами гремит море"
    },
    {
      id: 'p02-18', order: 18, kind: 'ys-prod-02', sourceId: 'ys14-17-16072994', sourcePage: 'https://www.pexels.com/video/16072994/',
      title: "Storm beach from the air", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-18.mp4', url1080: PROD_ROOT + '1-18.mp4', url720: PROD_ROOT + '1-18.mp4',
      size: 2934518, size720: 2934518, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-02', caption_en: "the waves reach farther up the shore", caption_ru: "волны доходят всё дальше"
    },
    {
      id: 'p02-19', order: 19, kind: 'ys-prod-02', sourceId: 'ys14-18-20363746', sourcePage: 'https://www.pexels.com/video/20363746/',
      title: "A powerful wave", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-19.mp4', url1080: PROD_ROOT + '1-19.mp4', url720: PROD_ROOT + '1-19.mp4',
      size: 2475804, size720: 2475804, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-03', caption_en: "for a moment, even the horizon disappears", caption_ru: "на миг исчезает даже горизонт"
    },
    {
      id: 'p02-20', order: 20, kind: 'ys-prod-02', sourceId: 'px-21-20545943', sourcePage: 'https://www.pexels.com/video/20545943/',
      title: "Niagara", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1-20.mp4', url1080: PROD_ROOT + '1-20.mp4', url720: PROD_ROOT + '1-20.mp4',
      size: 628409, size720: 628409, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: true, is_surreal: false,
      soundCategory: 'water', trackId: 'water-04', caption_en: "the water falls, and you take a step.", caption_ru: "вода падает, и я делаю шаг."
    }
  ];
  window.VIDEOS_PROD_02 = PROD_02;
  window.VIDEOS_PROD_02_TOTAL = PROD_02.length;

  /* The twenty-scene To the Stars route. This file only binds the ordered
     scenes to the shared player. */
  var STARS_VIDEO_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/new_relise_v2/story%202/';
  var STARS_PEXELS = [
    19943927, 40732120, 5873894, 37497803, 32924806, 36256933,
    35740664, 7565442, 35570772, 34654492, 26792376, 32256219,
    37543052, 40761944, 36628438, 36129566, 6316945, 32349013,
    37291881, 27835798
  ];
  var STARS_SIZES = [
    [282874, 282874], [3343950, 3343950], [561202, 561202], [4118833, 4118833],
    [1020273, 1020273], [1729211, 1729211], [365712, 365712], [2876885, 2876885],
    [777566, 777566], [1209873, 1209873], [754319, 754319], [874398, 874398],
    [1001896, 1001896], [433190, 433190], [3051023, 3051023], [1246187, 1246187],
    [3512575, 3512575], [2157801, 2157801], [784880, 784880], [644173, 644173]
  ];
  var STARS_TITLES = [
    'First step into the dark', 'Eyes on the sky', 'Cold light above', 'The first star',
    'Thin air', 'Visible breath', 'The ridge', 'The climb',
    'Quiet distances', 'No more counting', 'A star in the hand', 'Gentle cold',
    'Small and relieved', 'One more step', 'Without looking down', 'The last of the day',
    'Above the clouds', 'The early stars', 'Blue, then silver', 'Snow trail'
  ];
  var STARS_CAPTIONS = [
    ['the ground ends where the sky begins', 'земля кончается там, где начинается небо'],
    ['you lift your eyes from the path', 'я поднимаю глаза от тропы'],
    ['a colder light gathers above', 'наверху собирается холодный свет'],
    ['the first star is barely there', 'первая звезда едва заметна'],
    ['the air thins, and you keep going', 'воздух редеет, а я иду дальше'],
    ['your breath becomes visible', 'дыхание становится видимым'],
    ['the ridge opens into the dark', 'хребет открывается в темноту'],
    ['nothing holds you but the climb', 'меня держит только подъём'],
    ['the sky is full of quiet distances', 'небо полно тихих далей'],
    ['you stop counting the steps', 'я перестаю считать шаги'],
    ['a star drifts through your hand', 'звезда проплывает сквозь ладонь'],
    ['the cold is gentle here', 'здесь холод мягкий'],
    ['you are small, and that is a relief', 'я мал, и это облегчение'],
    ['the mountain asks for one more step', 'гора просит ещё один шаг'],
    ['you climb without looking down', 'я поднимаюсь, не глядя вниз'],
    ['the wind carries the last of the day', 'ветер уносит остаток дня'],
    ['above the clouds, the path is clear', 'над облаками тропа ясна'],
    ['the first stars were always there', 'первые звёзды были всегда'],
    ['the dark turns blue, then silver', 'тьма становится синей, потом серебряной'],
    ['a snow trail leads into the night', 'снежная тропа ведёт в ночь']
  ];
  var STARS_STAGES = {
    approach: { en: 'APPROACH', ru: 'ПРИБЛИЖЕНИЕ' },
    ascent: { en: 'ASCENT', ru: 'ВОСХОЖДЕНИЕ' },
    stars: { en: 'STARS', ru: 'ЗВЁЗДЫ' },
    climb: { en: 'CLIMB', ru: 'ПОДЪЁМ' },
    snow: { en: 'SNOW', ru: 'СНЕГ' }
  };
  var STARS_THEMES = [
    { theme: 'shadows-and-dust', name: 'Shadows and Dust', stage: 'approach', from: 1, to: 4 },
    { theme: 'penumbra', name: 'Penumbra', stage: 'ascent', from: 5, to: 8 },
    { theme: 'ephemera', name: 'Ephemera', stage: 'stars', from: 9, to: 13 },
    { theme: 'the-climb', name: 'The Climb', stage: 'climb', from: 14, to: 17 },
    { theme: 'adrift-among-infinite-stars', name: 'Adrift Among Infinite Stars', stage: 'snow', from: 18, to: 20 }
  ];
  var STARS = [];
  for (var s = 0; s < STARS_PEXELS.length; s += 1) {
    var order = s + 1;
    var scene = pad2(order);
    var themeIndex = order <= 4 ? 0 : (order <= 8 ? 1 : (order <= 13 ? 2 : (order <= 17 ? 3 : 4)));
    var theme = STARS_THEMES[themeIndex];
    var stage = theme.stage;
    var stageLabel = STARS_STAGES[stage];
    var caption = STARS_CAPTIONS[s];
    var size = STARS_SIZES[s];
    var videoRoot = STARS_VIDEO_ROOT + '2-' + scene + '.mp4';
    STARS.push({
      id: 'stars-' + scene, order: order, kind: 'ys-stars',
      sourceId: 'pexels-' + STARS_PEXELS[s],
      sourcePage: 'https://www.pexels.com/video/' + STARS_PEXELS[s] + '/',
      title: STARS_TITLES[s], source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: videoRoot, url1080: videoRoot, url720: videoRoot,
      size: size[0], size720: size[1], width: 1080, height: 1920, tier: '1080', vertical: true,
      stage: stage, archetype: stageLabel.en, stageLabel: { en: stageLabel.en, ru: stageLabel.ru },
      episode: themeIndex + 1, theme: theme.theme, themeName: theme.name,
      palette: order >= 20 ? 'cold' : 'night',
      startAt: order === 20 ? 4.4 : 0,
      holdEnd: order === 20,
      earlyStars: order === 18,
      is_finale: order === 20, is_surreal: false,
      soundCategory: 'space', trackId: theme.theme,
      caption_en: caption[0], caption_ru: caption[1]
    });
  }
  window.VIDEOS_STARS = STARS;
  window.VIDEOS_STARS_TOTAL = STARS.length;
  window.VIDEOS_STARS_PEXELS = STARS_PEXELS.slice();
})();
