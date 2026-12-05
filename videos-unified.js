/* Yoursanctuary — unified 60-scene registry. */
(function () {
  'use strict';

  var TOTAL = 60;
  var TABLE = [
    // 1–6. Укрытие
    ['v1', 5], ['pexels', 1], ['v1', 10], ['pexels', 17], ['v1', 9], ['pexels', 3],

    // 7–17. Сумрачный лес
    ['v1', 3], ['v1', 2], ['v1', 7], ['pexels', 4], ['pexels', 16], ['v1', 16],
    ['pexels', 2], ['v1', 8], ['pexels', 5], ['v1', 18], ['pexels', 19],

    // 18–29. Спуск
    ['pexels', 6], ['pexels', 18], ['pexels', 8], ['v1', 14], ['pexels', 21],
    ['v1', 12], ['pexels', 9], ['v1', 28], ['v1', 15], ['v1', 17],
    ['pexels', 22], ['pexels', 24],

    // 30. Порог
    ['pexels', 15],

    // 31–38. Восхождение
    ['v1', 21], ['pexels', 10], ['v1', 24], ['v1', 20],
    ['pexels', 11], ['v1', 19], ['pexels', 25], ['v1', 22],

    // 39–46. Возвращение в знакомый мир
    ['v1', 6], ['pexels', 7], ['pexels', 12], ['v1', 4],
    ['v1', 13], ['pexels', 26], ['v1', 23], ['pexels', 27],

    // 47–54. Свой путь
    ['v1', 25], ['pexels', 20], ['pexels', 13], ['v1', 26],
    ['pexels', 29], ['v1', 29], ['v1', 27], ['pexels', 28],

    // 55–60. Свобода
    ['v1', 30], ['v1', 1], ['pexels', 14], ['v1', 11], ['pexels', 23], ['pexels', 30]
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
    var base = row[0] === 'v1' ? v1[row[1]] : pexels[row[1]];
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
  var PROD_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/releases/ys-prod-02/video/';
  var PROD_02 = [
    {
      id: 'p02-01', order: 1, kind: 'ys-prod-02', sourceId: 'ys14-01-17360918', sourcePage: 'https://www.pexels.com/video/17360918/',
      title: "Forest seen from a dark cave", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/01.mp4', url1080: PROD_ROOT + '1080p/01.mp4', url720: PROD_ROOT + '720p/01.mp4',
      url2160: PROD_ROOT + '2160p/01.mp4',
      size: 6130043, size720: 2088938, size2160: 12646187, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'entry', archetype: 'ENTRY', stageLabel: { en: 'ENTRY', ru: 'ВХОД' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-01', caption_en: "It's lighter beyond the opening", caption_ru: "За проёмом светлее"
    },
    {
      id: 'p02-02', order: 2, kind: 'ys-prod-02', sourceId: 'ys14-02-5473790', sourcePage: 'https://www.pexels.com/video/5473790/',
      title: "A trail between a boulder and a leaning trunk", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/02.mp4', url1080: PROD_ROOT + '1080p/02.mp4', url720: PROD_ROOT + '720p/02.mp4',
      url2160: PROD_ROOT + '2160p/02.mp4',
      size: 6191745, size720: 2091073, size2160: 12992094, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'entry', archetype: 'ENTRY', stageLabel: { en: 'ENTRY', ru: 'ВХОД' }, is_finale: false, is_surreal: false,
      soundCategory: 'road', trackId: 'road-01', caption_en: "you step into the light", caption_ru: "я выхожу на свет"
    },
    {
      id: 'p02-03', order: 3, kind: 'ys-prod-02', sourceId: 'ys14-03-31808047', sourcePage: 'https://www.pexels.com/video/31808047/',
      title: "Forest trail", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/03.mp4', url1080: PROD_ROOT + '1080p/03.mp4', url720: PROD_ROOT + '720p/03.mp4',
      size: 6140360, size720: 2100229, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'shadow', archetype: 'SHADOW', stageLabel: { en: 'SHADOW', ru: 'ТЕНЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'road', trackId: 'road-02', caption_en: "the path leads into the woods", caption_ru: "тропа ведёт в лес"
    },
    {
      id: 'p02-04', order: 4, kind: 'ys-prod-02', sourceId: 'ys14-04-11514997', sourcePage: 'https://www.pexels.com/video/11514997/',
      title: "Dark trail with fog ahead", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/04.mp4', url1080: PROD_ROOT + '1080p/04.mp4', url720: PROD_ROOT + '720p/04.mp4',
      size: 6148345, size720: 2105135, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'shadow', archetype: 'SHADOW', stageLabel: { en: 'SHADOW', ru: 'ТЕНЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-03', caption_en: "ahead, the path is barely visible", caption_ru: "дальше тропу едва видно"
    },
    {
      id: 'p02-05', order: 5, kind: 'ys-prod-02', sourceId: 'px-15-36687354', sourcePage: 'https://www.pexels.com/video/36687354/',
      title: "Serene foggy forest path in autumn woods", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/05.mp4', url1080: PROD_ROOT + '1080p/05.mp4', url720: PROD_ROOT + '720p/05.mp4',
      size: 6206146, size720: 2076048, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'threshold', archetype: 'THRESHOLD', stageLabel: { en: 'THRESHOLD', ru: 'ПОРОГ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-02', caption_en: "only what's close is clear", caption_ru: "я различаю только то, что рядом"
    },
    {
      id: 'p02-06', order: 6, kind: 'ys-prod-02', sourceId: 'px-02-38839630', sourcePage: 'https://www.pexels.com/video/38839630/',
      title: "Eerie misty landscape with fog and trees", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/06.mp4', url1080: PROD_ROOT + '1080p/06.mp4', url720: PROD_ROOT + '720p/06.mp4',
      size: 6184244, size720: 2103819, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'shadow', archetype: 'SHADOW', stageLabel: { en: 'SHADOW', ru: 'ТЕНЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-02', caption_en: "that's enough for one step", caption_ru: "этого хватает на один шаг"
    },
    {
      id: 'p02-07', order: 7, kind: 'ys-prod-02', sourceId: 'px-4k-06', sourcePage: 'https://pixabay.com/videos/id-208837/',
      title: "Light Falling Through the Canopy", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/07.mp4', url1080: PROD_ROOT + '1080p/07.mp4', url720: PROD_ROOT + '720p/07.mp4',
      size: 6269768, size720: 2085135, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-02', caption_en: "light comes through the branches", caption_ru: "между ветвями проступает свет"
    },
    {
      id: 'p02-08', order: 8, kind: 'ys-prod-02', sourceId: 'px-14-17701266', sourcePage: 'https://www.pexels.com/video/17701266/',
      title: "The sun is setting over a river and a mountain", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/08.mp4', url1080: PROD_ROOT + '1080p/08.mp4', url720: PROD_ROOT + '720p/08.mp4',
      size: 6283567, size720: 2090312, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-01', caption_en: "a little warmth lingers by the water", caption_ru: "у воды ещё держится тепло"
    },
    {
      id: 'p02-09', order: 9, kind: 'ys-prod-02', sourceId: 'sc-16', sourcePage: 'https://pixabay.com/videos/id-272770/',
      title: "Light Cuts Through the Dark Canopy", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/09.mp4', url1080: PROD_ROOT + '1080p/09.mp4', url720: PROD_ROOT + '720p/09.mp4',
      size: 6224918, size720: 2103936, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-05', caption_en: "you want to stay here a little longer", caption_ru: "здесь хочется задержаться"
    },
    {
      id: 'p02-10', order: 10, kind: 'ys-prod-02', sourceId: 'sc-22', sourcePage: 'https://pixabay.com/videos/id-231589/',
      title: "Grey Clouds Without Any Sound", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/10.mp4', url1080: PROD_ROOT + '1080p/10.mp4', url720: PROD_ROOT + '720p/10.mp4',
      size: 6207999, size720: 2107240, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-01', caption_en: "but the light fades", caption_ru: "но свет уходит"
    },
    {
      id: 'p02-11', order: 11, kind: 'ys-prod-02', sourceId: 'px-01-28716851', sourcePage: 'https://www.pexels.com/video/28716851/',
      title: "Misty forest with lush greenery", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/11.mp4', url1080: PROD_ROOT + '1080p/11.mp4', url720: PROD_ROOT + '720p/11.mp4',
      size: 6242269, size720: 2140803, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-01', caption_en: "you look back to where the light was", caption_ru: "я оглядываюсь туда, где было светло"
    },
    {
      id: 'p02-12', order: 12, kind: 'ys-prod-02', sourceId: 'px-04-28462206', sourcePage: 'https://www.pexels.com/video/28462206/',
      title: "A foggy forest with trees and fog", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/12.mp4', url1080: PROD_ROOT + '1080p/12.mp4', url720: PROD_ROOT + '720p/12.mp4',
      size: 5745647, size720: 2084644, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-03', caption_en: "now there's only mist behind you", caption_ru: "теперь за спиной только туман"
    },
    {
      id: 'p02-13', order: 13, kind: 'ys-prod-02', sourceId: 'sc-03', sourcePage: 'https://pixabay.com/videos/id-171443/',
      title: "Rain Falling Through Black Spruce", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/13.mp4', url1080: PROD_ROOT + '1080p/13.mp4', url720: PROD_ROOT + '720p/13.mp4',
      size: 6220070, size720: 2097502, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'rain', trackId: 'rain-01', caption_en: "beneath the rain, you hear a river", caption_ru: "за шумом дождя слышна река"
    },
    {
      id: 'p02-14', order: 14, kind: 'ys-prod-02', sourceId: 'px-05-5873218', sourcePage: 'https://www.pexels.com/video/5873218/',
      title: "A rocky river in a forest", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/14.mp4', url1080: PROD_ROOT + '1080p/14.mp4', url720: PROD_ROOT + '720p/14.mp4',
      size: 6244005, size720: 2053921, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-01', caption_en: "you follow the sound", caption_ru: "я иду на звук"
    },
    {
      id: 'p02-15', order: 15, kind: 'ys-prod-02', sourceId: 'sc-06', sourcePage: 'https://pixabay.com/videos/id-188746/',
      title: "Fog Drifts Through Dark Woods", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/15.mp4', url1080: PROD_ROOT + '1080p/15.mp4', url720: PROD_ROOT + '720p/15.mp4',
      size: 6158246, size720: 2104462, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-05', caption_en: "the path disappears again", caption_ru: "тропа снова исчезает"
    },
    {
      id: 'p02-16', order: 16, kind: 'ys-prod-02', sourceId: 'ys14-15-8303295', sourcePage: 'https://www.pexels.com/video/8303295/',
      title: "Caucasus valley", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/16.mp4', url1080: PROD_ROOT + '1080p/16.mp4', url720: PROD_ROOT + '720p/16.mp4',
      size: 6216833, size720: 2079293, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'path', archetype: 'PATH', stageLabel: { en: 'PATH', ru: 'ПУТЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-01', caption_en: "beyond the mist, a valley opens up", caption_ru: "за туманом открывается долина"
    },
    {
      id: 'p02-17', order: 17, kind: 'ys-prod-02', sourceId: 'ys14-16-40531225', sourcePage: 'https://www.pexels.com/video/40531225/',
      title: "Coastal cliffs under a cloudy sky", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/17.mp4', url1080: PROD_ROOT + '1080p/17.mp4', url720: PROD_ROOT + '720p/17.mp4',
      size: 6180027, size720: 2111939, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-01', caption_en: "beyond the cliffs, the sea roars", caption_ru: "за скалами гремит море"
    },
    {
      id: 'p02-18', order: 18, kind: 'ys-prod-02', sourceId: 'ys14-17-16072994', sourcePage: 'https://www.pexels.com/video/16072994/',
      title: "Storm beach from the air", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/18.mp4', url1080: PROD_ROOT + '1080p/18.mp4', url720: PROD_ROOT + '720p/18.mp4',
      size: 6149843, size720: 2127321, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-02', caption_en: "the waves reach farther up the shore", caption_ru: "волны доходят всё дальше"
    },
    {
      id: 'p02-19', order: 19, kind: 'ys-prod-02', sourceId: 'ys14-18-20363746', sourcePage: 'https://www.pexels.com/video/20363746/',
      title: "A powerful wave", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/19.mp4', url1080: PROD_ROOT + '1080p/19.mp4', url720: PROD_ROOT + '720p/19.mp4',
      size: 6242897, size720: 2097105, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-03', caption_en: "for a moment, even the horizon disappears", caption_ru: "на миг исчезает даже горизонт"
    },
    {
      id: 'p02-20', order: 20, kind: 'ys-prod-02', sourceId: 'px-21-20545943', sourcePage: 'https://www.pexels.com/video/20545943/',
      title: "Niagara", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/20.mp4', url1080: PROD_ROOT + '1080p/20.mp4', url720: PROD_ROOT + '720p/20.mp4',
      size: 6262328, size720: 2063075, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: true, is_surreal: false,
      soundCategory: 'water', trackId: 'water-04', caption_en: "the water falls, and you take a step.", caption_ru: "вода падает, и я делаю шаг."
    }
  ];
  window.VIDEOS_PROD_02 = PROD_02;
  window.VIDEOS_PROD_02_TOTAL = PROD_02.length;

  /* YS-PROD-08B: the twenty-four scene To the Stars route. The media is
     already published under releases/ys-stars/video/; this file only binds
     the ordered scenes to the shared player. */
  var STARS_VIDEO_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/releases/ys-stars/video/';
  var STARS_PEXELS = [
    19943927, 40732120, 5873894, 37497803, 32924806, 36256933,
    35740664, 7565442, 35570772, 34654492, 26792376, 32256219,
    37543052, 40761944, 36628438, 36129566, 6316945, 32349013,
    37291881, 27835798, 36100122, 32486499, 35608692, 30635398
  ];
  var STARS_SIZES = [
    [36988177, 17008596], [3379249, 1094299], [13869922, 5843286], [2901572, 937127],
    [6747627, 2721033], [15395034, 6685076], [6772720, 2098544], [30098371, 13202233],
    [15720895, 3478341], [13100835, 4844010], [10604436, 5732018], [66441460, 27554026],
    [32947202, 14801938], [24056956, 9657698], [18488969, 4495700], [7457220, 2448997],
    [1672757, 240185], [10844928, 4468765], [2594721, 679808], [2919298, 580470],
    [24571898, 10676217], [23044444, 7834009], [12776924, 3540989], [8851308, 2511402]
  ];
  var STARS_TITLES = [
    'First step into the dark', 'Eyes on the sky', 'Cold light above', 'The first star',
    'Thin air', 'Visible breath', 'The ridge', 'The climb',
    'Quiet distances', 'No more counting', 'A star in the hand', 'Gentle cold',
    'Small and relieved', 'One more step', 'Without looking down', 'The last of the day',
    'Above the clouds', 'The early stars', 'Blue, then silver', 'Snow trail',
    'Footprints of starlight', 'The silence of cold', 'Among the stars', 'The last frame'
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
    ['a snow trail leads into the night', 'снежная тропа ведёт в ночь'],
    ['your footprints fill with starlight', 'следы наполняются звёздным светом'],
    ['the cold keeps its own silence', 'холод хранит своё молчание'],
    ['you are walking among the stars', 'я иду среди звёзд'],
    ['the last frame stays, and you breathe', 'последний кадр остаётся, и я дышу']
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
    { theme: 'adrift-among-infinite-stars', name: 'Adrift Among Infinite Stars', stage: 'snow', from: 18, to: 24 }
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
    var videoRoot = STARS_VIDEO_ROOT + '1080p/' + scene + '.mp4';
    STARS.push({
      id: 'stars-' + scene, order: order, kind: 'ys-stars',
      sourceId: 'pexels-' + STARS_PEXELS[s],
      sourcePage: 'https://www.pexels.com/video/' + STARS_PEXELS[s] + '/',
      title: STARS_TITLES[s], source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: videoRoot, url1080: videoRoot,
      url720: STARS_VIDEO_ROOT + '720p/' + scene + '.mp4',
      size: size[0], size720: size[1], width: 1080, height: 1920, tier: '1080', vertical: true,
      stage: stage, archetype: stageLabel.en, stageLabel: { en: stageLabel.en, ru: stageLabel.ru },
      episode: themeIndex + 1, theme: theme.theme, themeName: theme.name,
      palette: order >= 20 ? 'cold' : 'night',
      startAt: order === 20 ? 4.4 : 0,
      holdEnd: order === 24,
      earlyStars: order === 18,
      is_finale: order === 24, is_surreal: false,
      soundCategory: 'space', trackId: theme.theme,
      caption_en: caption[0], caption_ru: caption[1]
    });
  }
  window.VIDEOS_STARS = STARS;
  window.VIDEOS_STARS_TOTAL = STARS.length;
  window.VIDEOS_STARS_PEXELS = STARS_PEXELS.slice();
})();
