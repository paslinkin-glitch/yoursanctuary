/* Yoursanctuary — united 60-scene registry. */
(function () {
  'use strict';

  var TABLE = [
    ['pexels', 1], ['v1', 5], ['pexels', 3], ['v1', 2], ['pexels', 5], ['v1', 9],
    ['pexels', 4], ['v1', 7], ['pexels', 16], ['v1', 10], ['pexels', 17], ['v1', 3],
    ['pexels', 18], ['v1', 16], ['pexels', 19], ['v1', 8], ['pexels', 2],
    ['pexels', 6], ['v1', 13], ['pexels', 21], ['v1', 14], ['pexels', 8], ['v1', 12],
    ['pexels', 9], ['v1', 11], ['pexels', 23], ['v1', 17], ['pexels', 22], ['v1', 18],
    ['pexels', 15],
    ['pexels', 24], ['v1', 21], ['pexels', 10], ['v1', 19], ['pexels', 25], ['v1', 22],
    ['pexels', 11], ['v1', 20],
    ['pexels', 26], ['v1', 24], ['pexels', 12], ['v1', 23], ['pexels', 7], ['v1', 4],
    ['pexels', 27], ['v1', 6],
    ['pexels', 20], ['v1', 25], ['pexels', 13], ['v1', 26], ['pexels', 14], ['v1', 27],
    ['pexels', 28], ['v1', 29],
    ['pexels', 29], ['v1', 28], ['pexels', 30], ['v1', 30], ['pexels', 27], ['pexels', 30]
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

  function collect(list, keyOf) {
    var map = {};
    if (!list || !list.length) return map;
    for (var i = 0; i < list.length; i += 1) {
      var clip = list[i];
      if (!clip) continue;
      var key = keyOf(clip);
      if (key === null || key === undefined) continue;
      if (!Object.prototype.hasOwnProperty.call(map, key)) map[key] = clip;
    }
    return map;
  }

  var v1 = collect(window.VIDEOS_DATA, function (clip) {
    return numberFromId(clip.id);
  });
  var pexels = collect(window.VIDEOS_PEXELS || window.VIDEOS_PEXELS_DATA, function (clip) {
    return Number(clip.order);
  });

  var unified = [];
  for (var i = 0; i < TABLE.length; i += 1) {
    var row = TABLE[i];
    var order = i + 1;
    var base = row[0] === 'v1' ? v1[row[1]] : pexels[row[1]];
    if (!base || !base.url) continue;
    var stage = stageForOrder(order);
    var clip = copyClip(base);
    clip.id = 'u-' + pad2(order);
    clip.order = order;
    clip.sourceId = base.id;
    clip.stage = stage;
    clip.archetype = STAGES[stage].en;
    clip.stageLabel = { en: STAGES[stage].en, ru: STAGES[stage].ru };
    unified.push(clip);
  }

  window.VIDEOS_UNIFIED = unified;
})();
