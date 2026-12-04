/* Yoursanctuary — unified 60-scene registry. */
(function () {
  'use strict';

  var TOTAL = 60;

  /* The published v63 order. It stays the active feed. */
  var PUBLISHED = [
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
  var published = [];

  function pushClip(base, source) {
    if (!hasSource(base)) return false;
    var order = published.length + 1;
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
    published.push(clip);
    return true;
  }

  for (var i = 0; i < PUBLISHED.length && published.length < TOTAL; i += 1) {
    var row = PUBLISHED[i];
    var base = row[0] === 'v1' ? v1[row[1]] : pexels[row[1]];
    pushClip(base, row[0]);
  }

  function fillFrom(list, source) {
    if (!list || published.length >= TOTAL) return;
    for (var index = 0; index < list.length && published.length < TOTAL; index += 1) {
      pushClip(list[index], source);
    }
  }

  if (published.length < TOTAL) {
    fillFrom(v1List, 'v1');
    fillFrom(pexelsList, 'pexels');
  }

  window.VIDEOS_UNIFIED = published;
  window.VIDEOS_UNIFIED_TOTAL = published.length;
  window.VIDEOS_UNIFIED_PUBLISHED = published;

  /* YS-008: the archive montage from videos-unified.js at 352ea15 (ys-006).
     S = sc-NN.mp4, P = px-NN-*.mp4, K = px-4k-NN.mp4. The eight K rows use the
     confirmed mp4-720-px / mp4-1080-px derivatives, never a 4K original. */
  var MONTAGE = [
    ['S', 5], ['S', 7], ['K', 9], ['P', 20], ['S', 29], ['P', 1], ['P', 2], ['S', 9], ['K', 1], ['S', 10],
    ['S', 3], ['P', 3], ['K', 3], ['S', 4], ['P', 5], ['S', 8], ['P', 18], ['S', 14], ['P', 8], ['P', 21],
    ['P', 4], ['P', 29], ['K', 2], ['P', 16], ['P', 13], ['K', 6], ['S', 15], ['P', 22], ['P', 24], ['P', 15],
    ['S', 21], ['S', 1], ['P', 7], ['S', 16], ['P', 11], ['S', 20], ['P', 10], ['P', 25], ['S', 19], ['S', 22],
    ['P', 17], ['P', 12], ['S', 6], ['S', 27], ['K', 8], ['P', 28], ['S', 25], ['S', 26], ['S', 13], ['P', 14],
    ['P', 19], ['P', 26], ['K', 10], ['P', 6], ['K', 5], ['P', 23], ['S', 23], ['S', 11], ['S', 28], ['P', 27]
  ];

  var K_BASE_1080 = 'https://s3.twcstorage.ru/digital-sanctuary/mp4-1080-px/';
  var K_BASE_720 = 'https://s3.twcstorage.ru/digital-sanctuary/mp4-720-px/';

  /* The eight archive sources, taken from the px-4k manifest and confirmed
     against the bucket listing. Sizes are the exact public HEAD sizes. */
  var K_SOURCES = {
    1: {
      id: 'px-4k-01', file: 'px-4k-01.mp4', title: 'Fog Moving Through a Silent Forest',
      description: 'Fog Moving Through a Silent Forest', title_ru: 'Сон 01',
      size: 6242126, size720: 2142353, stage: 'shadow', archetype: 'Shadow',
      is_finale: false, is_surreal: false, source: 'pixabay',
      sourcePage: 'https://pixabay.com/videos/id-266837/', credit: 'u_fru87lx9su',
      license: 'Pixabay Content License', caption_en: 'Fog moves between the trees without hurry',
      caption_ru: 'Туман идёт между деревьями не спеша', soundCategory: 'fog', trackId: 'fog-02'
    },
    2: {
      id: 'px-4k-02', file: 'px-4k-02.mp4', title: 'Peaks Above a Slow Sea of Clouds',
      description: 'Peaks Above a Slow Sea of Clouds', title_ru: 'Сон 02',
      size: 6216608, size720: 2182196, stage: 'shadow', archetype: 'Shadow',
      is_finale: false, is_surreal: false, source: 'pixabay',
      sourcePage: 'https://pixabay.com/videos/id-369155/', credit: 'Marsel_beijing',
      license: 'Pixabay Content License', caption_en: 'Peaks stand above a slow sea of clouds',
      caption_ru: 'Вершины стоят над медленным морем облаков', soundCategory: 'fog', trackId: 'fog-01'
    },
    3: {
      id: 'px-4k-03', file: 'px-4k-03.mp4', title: 'Rain Falling in a Green Forest',
      description: 'Rain Falling in a Green Forest', title_ru: 'Сон 03',
      size: 6186305, size720: 2111093, stage: 'shadow', archetype: 'Shadow',
      is_finale: false, is_surreal: false, source: 'pixabay',
      sourcePage: 'https://pixabay.com/videos/id-172759/', credit: 'TravelGardenB',
      license: 'Pixabay Content License', caption_en: 'Rain touches the leaves and stays there',
      caption_ru: 'Дождь касается листьев и остаётся там', soundCategory: 'rain', trackId: 'rain-02'
    },
    5: {
      id: 'px-4k-05', file: 'px-4k-05.mp4', title: 'A Black Sea Breathing Slowly',
      description: 'A Black Sea Breathing Slowly', title_ru: 'Сон 05',
      size: 6163021, size720: 2112109, stage: 'trickster_abyss', archetype: 'Trickster',
      is_finale: false, is_surreal: false, source: 'pixabay',
      sourcePage: 'https://pixabay.com/videos/id-244464/', credit: 'helamangile',
      license: 'Pixabay Content License', caption_en: 'The dark water breathes and lets go',
      caption_ru: 'Тёмная вода дышит и отпускает', soundCategory: 'water', trackId: 'water-02'
    },
    6: {
      id: 'px-4k-06', file: 'px-4k-06.mp4', title: 'Light Falling Through the Canopy',
      description: 'Light Falling Through the Canopy', title_ru: 'Сон 06',
      size: 6269768, size720: 2085135, stage: 'trickster_abyss', archetype: 'Trickster',
      is_finale: false, is_surreal: false, source: 'pixabay',
      sourcePage: 'https://pixabay.com/videos/id-208837/', credit: 'u_qs95x0bc1o',
      license: 'Pixabay Content License', caption_en: 'Light falls through the canopy in pieces',
      caption_ru: 'Свет падает сквозь кроны частями', soundCategory: 'space', trackId: 'space-02'
    },
    8: {
      id: 'px-4k-08', file: 'px-4k-08.mp4', title: 'Dawn Coming Over a Wet Valley',
      description: 'Dawn Coming Over a Wet Valley', title_ru: 'Сон 08',
      size: 6224206, size720: 2069284, stage: 'calm', archetype: 'Calm',
      is_finale: false, is_surreal: false, source: 'pixabay',
      sourcePage: 'https://pixabay.com/videos/id-385733/', credit: 'Razzak_100',
      license: 'Pixabay Content License', caption_en: 'Dawn arrives slowly over the wet valley',
      caption_ru: 'Рассвет медленно приходит над влажной долиной', soundCategory: 'fog', trackId: 'fog-04'
    },
    9: {
      id: 'px-4k-09', file: 'px-4k-09.mp4', title: 'A Forest Road Entering the Trees',
      description: 'A Forest Road Entering the Trees', title_ru: 'Сон 09',
      size: 6196497, size720: 2099880, stage: 'path', archetype: 'Path',
      is_finale: false, is_surreal: false, source: 'pixabay',
      sourcePage: 'https://pixabay.com/videos/id-310453/', credit: 'lavri4ok',
      license: 'Pixabay Content License', caption_en: 'The road enters the trees and disappears',
      caption_ru: 'Дорога входит в деревья и исчезает', soundCategory: 'road', trackId: 'road-02'
    },
    10: {
      id: 'px-4k-10', file: 'px-4k-10.mp4', title: 'The Last Light Opening the Horizon',
      description: 'The Last Light Opening the Horizon', title_ru: 'Сон 10',
      size: 6230746, size720: 2092976, stage: 'path', archetype: 'Path',
      is_finale: true, is_surreal: false, source: 'pixabay',
      sourcePage: 'https://pixabay.com/videos/id-377587/', credit: 'MuhammadAhmad10',
      license: 'Pixabay Content License', caption_en: 'Light opens all the way to the horizon',
      caption_ru: 'Свет открывается до самого горизонта', soundCategory: 'road', trackId: 'road-03'
    }
  };

  function kSource(number) {
    if (!Object.prototype.hasOwnProperty.call(K_SOURCES, number)) return null;
    var source = K_SOURCES[number];
    if (!source || !source.id || !source.file) return null;
    return {
      id: source.id,
      title: source.title,
      description: source.description,
      title_ru: source.title_ru,
      url: K_BASE_1080 + source.file,
      url1080: K_BASE_1080 + source.file,
      url720: K_BASE_720 + source.file,
      size: source.size,
      size720: source.size720,
      stage: source.stage,
      archetype: source.archetype,
      is_finale: source.is_finale,
      is_surreal: source.is_surreal,
      source: source.source,
      sourcePage: source.sourcePage,
      credit: source.credit,
      license: source.license,
      vertical: true,
      width: 1080,
      height: 1920,
      duration: 7.0,
      tier: '1080',
      caption_en: source.caption_en,
      caption_ru: source.caption_ru,
      soundCategory: source.soundCategory,
      trackId: source.trackId,
      fileHash: source.id
    };
  }

  function catalogueSource(kind, number) {
    if (kind === 'S') return v1[number];
    if (kind === 'P') return pexels[number];
    return null;
  }

  function missingClip(order, kind, number) {
    var stage = stageForOrder(order);
    var file = kind === 'K' ? 'px-4k-' + pad2(number) + '.mp4'
      : kind === 'S' ? 'sc-' + pad2(number) + '.mp4'
        : 'px-' + pad2(number) + '.mp4';
    return {
      id: 'u-' + pad2(order),
      order: order,
      kind: 'ys-006',
      sourceKind: kind,
      sourceNumber: number,
      sourceId: kind === 'K' ? 'px-4k-' + pad2(number) : kind + '-' + pad2(number),
      sourceOrder: null,
      sourceFile: file,
      missing: true,
      url: '',
      url720: '',
      url1080: '',
      size: 0,
      size720: 0,
      stage: stage,
      archetype: STAGES[stage].en,
      stageLabel: { en: STAGES[stage].en, ru: STAGES[stage].ru },
      soundCategory: '',
      trackId: '',
      title: file
    };
  }

  function montageClip(order, kind, number) {
    var base = kind === 'K' ? kSource(number) : catalogueSource(kind, number);
    if (!hasSource(base)) return null;
    var stage = stageForOrder(order);
    var sourceId = base.id;
    var clip = copyClip(base);
    clip.id = 'u-' + pad2(order);
    clip.order = order;
    clip.kind = 'ys-006';
    clip.sourceKind = kind;
    clip.sourceId = sourceId;
    clip.sourceNumber = kind === 'P' ? Number(base.order) : number;
    clip.sourceOrder = kind === 'K' ? null : (Number(base.order) || null);
    clip.sourceFile = kind === 'K' ? K_SOURCES[number].file : String(base.fileHash || base.id) + '.mp4';
    clip.missing = false;
    clip.stage = stage;
    clip.archetype = STAGES[stage].en;
    clip.stageLabel = { en: STAGES[stage].en, ru: STAGES[stage].ru };
    return clip;
  }

  /* YS-STORY-19: the eight new Pexels shots. Only this test route reads them;
     the published 60-scene feed above is never rebuilt from this list. */
  var STORY_S3_1080 = 'https://s3.twcstorage.ru/digital-sanctuary/mp4-1080-story14/';
  var STORY_S3_720 = 'https://s3.twcstorage.ru/digital-sanctuary/mp4-720-story14/';
  var STORY_NEW = {
    1: {
      vid: '17360918', title: 'Forest seen from a dark cave',
      title_ru: 'Сон 01', stage: 'entry', sound: 'fog', track: 'fog-01',
      caption_en: 'The forest waits beyond the dark cave',
      caption_ru: 'Лес ждёт за тёмной пещерой'
    },
    2: {
      vid: '5473790', title: 'A trail between a boulder and a leaning trunk',
      title_ru: 'Сон 02', stage: 'entry', sound: 'road', track: 'road-01',
      caption_en: 'A trail slips between stone and trunk',
      caption_ru: 'Тропа скользит между камнем и стволом'
    },
    3: {
      vid: '31808047', title: 'Forest trail',
      title_ru: 'Сон 03', stage: 'shadow', sound: 'road', track: 'road-02',
      caption_en: 'The forest path narrows into silence',
      caption_ru: 'Лесная тропа сужается в тишину'
    },
    4: {
      vid: '11514997', title: 'Dark trail with fog ahead',
      title_ru: 'Сон 04', stage: 'shadow', sound: 'fog', track: 'fog-03',
      caption_en: 'Fog waits at the end of the path',
      caption_ru: 'Туман ждёт в конце тропы'
    },
    15: {
      vid: '8303295', title: 'Caucasus valley',
      title_ru: 'Сон 15', stage: 'path', sound: 'space', track: 'space-01',
      caption_en: 'The Caucasus valley breathes under clouds',
      caption_ru: 'Долина Кавказа дышит под облаками'
    },
    16: {
      vid: '40531225', title: 'Coastal cliffs under a cloudy sky',
      title_ru: 'Сон 16', stage: 'horizon', sound: 'water', track: 'water-01',
      caption_en: 'Coastal cliffs hold the cloudy sky',
      caption_ru: 'Береговые скалы держат облачное небо'
    },
    17: {
      vid: '16072994', title: 'Storm beach from the air',
      title_ru: 'Сон 17', stage: 'horizon', sound: 'water', track: 'water-02',
      caption_en: 'The storm beach opens from above',
      caption_ru: 'Штормовой пляж открывается с высоты'
    },
    18: {
      vid: '20363746', title: 'A powerful wave',
      title_ru: 'Сон 18', stage: 'horizon', sound: 'water', track: 'water-03',
      caption_en: 'A powerful wave gathers and breaks',
      caption_ru: 'Мощная волна собирается и разбивается'
    }
  };

  function storyNewClip(route, source) {
    var ident = 'ys14-' + pad2(route) + '-' + source.vid;
    return {
      id: ident,
      order: route,
      kind: 'ys-story-19',
      sourceKind: 'N',
      sourceNumber: Number(source.vid),
      sourceId: ident,
      sourceOrder: null,
      sourceFile: ident + '.mp4',
      missing: false,
      url: STORY_S3_1080 + ident + '.mp4',
      url1080: STORY_S3_1080 + ident + '.mp4',
      url720: STORY_S3_720 + ident + '.mp4',
      size: 0,
      size720: 0,
      stage: source.stage,
      archetype: STAGES[source.stage].en,
      stageLabel: STAGES[source.stage],
      is_finale: false,
      is_surreal: false,
      source: 'pexels',
      sourcePage: 'https://www.pexels.com/video/' + source.vid + '/',
      credit: 'Pexels',
      license: 'Pexels License',
      vertical: true,
      width: 1080,
      height: 1920,
      duration: 7.0,
      tier: '1080',
      caption_en: source.caption_en,
      caption_ru: source.caption_ru,
      soundCategory: source.sound,
      trackId: source.track,
      fileHash: ident
    };
  }

  var storyboardOrder = [
    ['N', 1, 'entry'],
    ['N', 2, 'entry'],
    ['N', 3, 'shadow'],
    ['N', 4, 'shadow'],
    ['P', 15, 'threshold'],
    ['P', 2, 'shadow'],
    ['K', 6, 'awakening'],
    ['P', 14, 'awakening'],
    ['S', 16, 'awakening'],
    ['S', 22, 'awakening'],
    ['P', 1, 'awakening'],
    ['P', 4, 'awakening'],
    ['S', 3, 'awakening', 'rain-glass'],
    ['P', 5, 'awakening'],
    ['S', 6, 'awakening'],
    ['N', 15, 'path'],
    ['N', 16, 'horizon'],
    ['N', 17, 'horizon'],
    ['N', 18, 'horizon'],
    ['P', 21, 'horizon']
  ];

  var storyboard = storyboardOrder.map(function (entry, index, entries) {
    var clip = entry[0] === 'N'
      ? storyNewClip(entry[1], STORY_NEW[entry[1]])
      : montageClip(index + 1, entry[0], entry[1]);
    if (!clip) return null;
    var stage = entry[2];
    clip.id = 'story-' + pad2(index + 1);
    if (entry[3]) clip.effect = entry[3];
    clip.stage = stage;
    clip.stageLabel = STAGES[stage];
    clip.archetype = STAGES[stage].en;
    clip.is_finale = index === entries.length - 1;
    return clip;
  });
  window.VIDEOS_STORYBOARD = storyboard.every(Boolean) ? storyboard : [];

  var montage = [];
  var missing = [];

  for (var j = 0; j < MONTAGE.length && montage.length < TOTAL; j += 1) {
    var kind = MONTAGE[j][0];
    var number = Number(MONTAGE[j][1]);
    var order = montage.length + 1;
    var clip = montageClip(order, kind, number);
    if (!clip) {
      missing.push({ position: order, sourceKind: kind, sourceNumber: number, sourceFile: missingClip(order, kind, number).sourceFile });
      clip = missingClip(order, kind, number);
    }
    montage.push(clip);
  }

  var montageComplete = montage.length === TOTAL && missing.length === 0;
  window.VIDEOS_UNIFIED_MONTAGE = montage;
  window.VIDEOS_UNIFIED_MONTAGE_TOTAL = montage.length;
  window.VIDEOS_UNIFIED_MONTAGE_COMPLETE = montageComplete;
  window.VIDEOS_UNIFIED_ACTIVE = montageComplete;
  window.VIDEOS_UNIFIED_MISSING = missing;
  if (montageComplete) {
    window.VIDEOS_UNIFIED = montage;
    window.VIDEOS_UNIFIED_TOTAL = montage.length;
  }
})();
