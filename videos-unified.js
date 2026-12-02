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
})();
