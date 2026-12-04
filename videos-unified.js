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
      size: 6130043, size720: 2088938, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'entry', archetype: 'ENTRY', stageLabel: { en: 'ENTRY', ru: 'ВХОД' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-01', caption_en: "Beyond the opening, there is light.", caption_ru: "За проёмом светлее."
    },
    {
      id: 'p02-02', order: 2, kind: 'ys-prod-02', sourceId: 'ys14-02-5473790', sourcePage: 'https://www.pexels.com/video/5473790/',
      title: "A trail between a boulder and a leaning trunk", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/02.mp4', url1080: PROD_ROOT + '1080p/02.mp4', url720: PROD_ROOT + '720p/02.mp4',
      size: 6191745, size720: 2091073, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'entry', archetype: 'ENTRY', stageLabel: { en: 'ENTRY', ru: 'ВХОД' }, is_finale: false, is_surreal: false,
      soundCategory: 'road', trackId: 'road-01', caption_en: "I step out from beneath the stone.", caption_ru: "Я выхожу из-под камня."
    },
    {
      id: 'p02-03', order: 3, kind: 'ys-prod-02', sourceId: 'ys14-03-31808047', sourcePage: 'https://www.pexels.com/video/31808047/',
      title: "Forest trail", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/03.mp4', url1080: PROD_ROOT + '1080p/03.mp4', url720: PROD_ROOT + '720p/03.mp4',
      size: 6140360, size720: 2100229, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'shadow', archetype: 'SHADOW', stageLabel: { en: 'SHADOW', ru: 'ТЕНЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'road', trackId: 'road-02', caption_en: "A path runs between the trees.", caption_ru: "Между деревьями есть тропа."
    },
    {
      id: 'p02-04', order: 4, kind: 'ys-prod-02', sourceId: 'ys14-04-11514997', sourcePage: 'https://www.pexels.com/video/11514997/',
      title: "Dark trail with fog ahead", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/04.mp4', url1080: PROD_ROOT + '1080p/04.mp4', url720: PROD_ROOT + '720p/04.mp4',
      size: 6148345, size720: 2105135, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'shadow', archetype: 'SHADOW', stageLabel: { en: 'SHADOW', ru: 'ТЕНЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-03', caption_en: "With each step, it grows harder to see.", caption_ru: "С каждым шагом её видно хуже."
    },
    {
      id: 'p02-05', order: 5, kind: 'ys-prod-02', sourceId: 'px-15-36687354', sourcePage: 'https://www.pexels.com/video/36687354/',
      title: "Serene foggy forest path in autumn woods", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/05.mp4', url1080: PROD_ROOT + '1080p/05.mp4', url720: PROD_ROOT + '720p/05.mp4',
      size: 6206146, size720: 2076048, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'threshold', archetype: 'THRESHOLD', stageLabel: { en: 'THRESHOLD', ru: 'ПОРОГ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-02', caption_en: "An opening appears within reach.", caption_ru: "На расстоянии руки появляется просвет."
    },
    {
      id: 'p02-06', order: 6, kind: 'ys-prod-02', sourceId: 'px-02-38839630', sourcePage: 'https://www.pexels.com/video/38839630/',
      title: "Eerie misty landscape with fog and trees", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/06.mp4', url1080: PROD_ROOT + '1080p/06.mp4', url720: PROD_ROOT + '720p/06.mp4',
      size: 6184244, size720: 2103819, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'shadow', archetype: 'SHADOW', stageLabel: { en: 'SHADOW', ru: 'ТЕНЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-02', caption_en: "The mist still hangs beyond it.", caption_ru: "За ним туман всё ещё держится."
    },
    {
      id: 'p02-07', order: 7, kind: 'ys-prod-02', sourceId: 'px-4k-06', sourcePage: 'https://pixabay.com/videos/id-208837/',
      title: "Light Falling Through the Canopy", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/07.mp4', url1080: PROD_ROOT + '1080p/07.mp4', url720: PROD_ROOT + '720p/07.mp4',
      size: 6269768, size720: 2085135, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-02', caption_en: "Light slips between the branches.", caption_ru: "Между ветвями проходит свет."
    },
    {
      id: 'p02-08', order: 8, kind: 'ys-prod-02', sourceId: 'px-14-17701266', sourcePage: 'https://www.pexels.com/video/17701266/',
      title: "The sun is setting over a river and a mountain", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/08.mp4', url1080: PROD_ROOT + '1080p/08.mp4', url720: PROD_ROOT + '720p/08.mp4',
      size: 6283567, size720: 2090312, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-01', caption_en: "Some of its warmth lingers by the water.", caption_ru: "У воды в нём ещё есть тепло."
    },
    {
      id: 'p02-09', order: 9, kind: 'ys-prod-02', sourceId: 'sc-16', sourcePage: 'https://pixabay.com/videos/id-272770/',
      title: "Light Cuts Through the Dark Canopy", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/09.mp4', url1080: PROD_ROOT + '1080p/09.mp4', url720: PROD_ROOT + '720p/09.mp4',
      size: 6224918, size720: 2103936, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-05', caption_en: "For a moment, the forest grows brighter.", caption_ru: "Лес ненадолго становится светлее."
    },
    {
      id: 'p02-10', order: 10, kind: 'ys-prod-02', sourceId: 'sc-22', sourcePage: 'https://pixabay.com/videos/id-231589/',
      title: "Grey Clouds Without Any Sound", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/10.mp4', url1080: PROD_ROOT + '1080p/10.mp4', url720: PROD_ROOT + '720p/10.mp4',
      size: 6207999, size720: 2107240, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-01', caption_en: "Then the light slips behind the clouds.", caption_ru: "Потом свет уходит за облака."
    },
    {
      id: 'p02-11', order: 11, kind: 'ys-prod-02', sourceId: 'px-01-28716851', sourcePage: 'https://www.pexels.com/video/28716851/',
      title: "Misty forest with lush greenery", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/11.mp4', url1080: PROD_ROOT + '1080p/11.mp4', url720: PROD_ROOT + '720p/11.mp4',
      size: 6242269, size720: 2140803, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-01', caption_en: "The forest shows through the haze.", caption_ru: "Лес проступает сквозь дымку."
    },
    {
      id: 'p02-12', order: 12, kind: 'ys-prod-02', sourceId: 'px-04-28462206', sourcePage: 'https://www.pexels.com/video/28462206/',
      title: "A foggy forest with trees and fog", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/12.mp4', url1080: PROD_ROOT + '1080p/12.mp4', url720: PROD_ROOT + '720p/12.mp4',
      size: 5745647, size720: 2084644, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-03', caption_en: "Then its outline fades again.", caption_ru: "И снова теряет очертания."
    },
    {
      id: 'p02-13', order: 13, kind: 'ys-prod-02', sourceId: 'sc-03', sourcePage: 'https://pixabay.com/videos/id-171443/',
      title: "Rain Falling Through Black Spruce", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/13.mp4', url1080: PROD_ROOT + '1080p/13.mp4', url720: PROD_ROOT + '720p/13.mp4',
      size: 6220070, size720: 2097502, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'rain', trackId: 'rain-01', caption_en: "Drops linger on the glass.", caption_ru: "На стекле остаются капли.", effect: 'rain-glass'
    },
    {
      id: 'p02-14', order: 14, kind: 'ys-prod-02', sourceId: 'px-05-5873218', sourcePage: 'https://www.pexels.com/video/5873218/',
      title: "A rocky river in a forest", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/14.mp4', url1080: PROD_ROOT + '1080p/14.mp4', url720: PROD_ROOT + '720p/14.mp4',
      size: 6244005, size720: 2053921, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-01', caption_en: "Beyond them, water finds its way between the stones.", caption_ru: "За ними вода находит дорогу между камнями."
    },
    {
      id: 'p02-15', order: 15, kind: 'ys-prod-02', sourceId: 'sc-06', sourcePage: 'https://pixabay.com/videos/id-188746/',
      title: "Fog Drifts Through Dark Woods", source: 'pixabay', credit: 'Pixabay', license: 'Pixabay Content License',
      url: PROD_ROOT + '1080p/15.mp4', url1080: PROD_ROOT + '1080p/15.mp4', url720: PROD_ROOT + '720p/15.mp4',
      size: 6158246, size720: 2104462, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'awakening', archetype: 'AWAKENING', stageLabel: { en: 'AWAKENING', ru: 'ПРОБУЖДЕНИЕ' }, is_finale: false, is_surreal: false,
      soundCategory: 'fog', trackId: 'fog-05', caption_en: "I go on, even when the mist hides the path.", caption_ru: "Я иду дальше, даже когда тропу скрывает туман."
    },
    {
      id: 'p02-16', order: 16, kind: 'ys-prod-02', sourceId: 'ys14-15-8303295', sourcePage: 'https://www.pexels.com/video/8303295/',
      title: "Caucasus valley", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/16.mp4', url1080: PROD_ROOT + '1080p/16.mp4', url720: PROD_ROOT + '720p/16.mp4',
      size: 6216833, size720: 2079293, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'path', archetype: 'PATH', stageLabel: { en: 'PATH', ru: 'ПУТЬ' }, is_finale: false, is_surreal: false,
      soundCategory: 'space', trackId: 'space-01', caption_en: "In the valley, the view opens again.", caption_ru: "В долине снова есть куда смотреть."
    },
    {
      id: 'p02-17', order: 17, kind: 'ys-prod-02', sourceId: 'ys14-16-40531225', sourcePage: 'https://www.pexels.com/video/40531225/',
      title: "Coastal cliffs under a cloudy sky", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/17.mp4', url1080: PROD_ROOT + '1080p/17.mp4', url720: PROD_ROOT + '720p/17.mp4',
      size: 6180027, size720: 2111939, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-01', caption_en: "Beyond the cliffs, the sea begins.", caption_ru: "За скалами начинается море."
    },
    {
      id: 'p02-18', order: 18, kind: 'ys-prod-02', sourceId: 'ys14-17-16072994', sourcePage: 'https://www.pexels.com/video/16072994/',
      title: "Storm beach from the air", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/18.mp4', url1080: PROD_ROOT + '1080p/18.mp4', url720: PROD_ROOT + '720p/18.mp4',
      size: 6149843, size720: 2127321, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-02', caption_en: "From above, I see it reach the shore.", caption_ru: "С высоты видно, как оно доходит до берега."
    },
    {
      id: 'p02-19', order: 19, kind: 'ys-prod-02', sourceId: 'ys14-18-20363746', sourcePage: 'https://www.pexels.com/video/20363746/',
      title: "A powerful wave", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/19.mp4', url1080: PROD_ROOT + '1080p/19.mp4', url720: PROD_ROOT + '720p/19.mp4',
      size: 6242897, size720: 2097105, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: false, is_surreal: false,
      soundCategory: 'water', trackId: 'water-03', caption_en: "Up close, the wave covers the whole horizon.", caption_ru: "Вблизи волна закрывает весь горизонт."
    },
    {
      id: 'p02-20', order: 20, kind: 'ys-prod-02', sourceId: 'px-21-20545943', sourcePage: 'https://www.pexels.com/video/20545943/',
      title: "Niagara", source: 'pexels', credit: 'Pexels', license: 'Pexels License',
      url: PROD_ROOT + '1080p/20.mp4', url1080: PROD_ROOT + '1080p/20.mp4', url720: PROD_ROOT + '720p/20.mp4',
      size: 6262328, size720: 2063075, width: 1080, height: 1920, duration: 7.0, tier: '1080', vertical: true,
      stage: 'horizon', archetype: 'HORIZON', stageLabel: { en: 'HORIZON', ru: 'ГОРИЗОНТ' }, is_finale: true, is_surreal: false,
      soundCategory: 'water', trackId: 'water-04', caption_en: "The water keeps going.", caption_ru: "Вода идёт дальше."
    }
  ];
  window.VIDEOS_PROD_02 = PROD_02;
  window.VIDEOS_PROD_02_TOTAL = PROD_02.length;
})();
