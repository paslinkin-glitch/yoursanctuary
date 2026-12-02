/* Yoursanctuary — unified 60-scene registry (YS-006 montage). */
(function () {
  'use strict';

  var TOTAL = 60;

  /* The YS-006 montage, assembled from the owner's All.7z archive. Each row is
     a stable source name: S = sc-NN.mp4, P = px-NN-*.mp4, K = px-4k-NN.mp4.
     A K row is a confirmed archive name, never a guessed URL. */
  var MONTAGE = [
    ['S', 5], ['P', 1], ['S', 10], ['S', 29], ['S', 7], ['K', 1], ['K', 9], ['P', 2], ['P', 20], ['S', 9],
    ['S', 3], ['P', 3], ['K', 3], ['S', 4], ['P', 5], ['S', 8], ['P', 18], ['S', 14], ['P', 8], ['P', 21],
    ['P', 4], ['P', 29], ['K', 2], ['P', 16], ['P', 13], ['K', 6], ['S', 15], ['P', 22], ['P', 24], ['P', 15],
    ['S', 21], ['S', 1], ['P', 7], ['S', 16], ['P', 11], ['S', 20], ['P', 10], ['P', 25], ['S', 19], ['S', 22],
    ['P', 17], ['P', 12], ['S', 6], ['S', 27], ['K', 8], ['P', 28], ['S', 25], ['S', 26], ['S', 13], ['P', 14],
    ['P', 19], ['P', 26], ['K', 10], ['P', 6], ['K', 5], ['P', 23], ['S', 23], ['S', 11], ['S', 28], ['P', 27]
  ];

  /* The eight 4K Pexels recordings named by the archive, in archive order.
     They are declared by name only: there is no catalogue URL for them yet. */
  var K_FILES = {
    1: 'px-4k-01.mp4',
    2: 'px-4k-02.mp4',
    3: 'px-4k-03.mp4',
    5: 'px-4k-05.mp4',
    6: 'px-4k-06.mp4',
    8: 'px-4k-08.mp4',
    9: 'px-4k-09.mp4',
    10: 'px-4k-10.mp4'
  };

  /* The order the published v63 site runs today. It stays active until every
     K source of the YS-006 montage is confirmed: an incomplete montage must
     never replace a complete session behind the viewer's back. */
  var PUBLISHED = [
    ['S', 5], ['P', 1], ['S', 10], ['P', 17], ['S', 9], ['P', 3],
    ['S', 3], ['S', 2], ['S', 7], ['P', 4], ['P', 16], ['S', 16],
    ['P', 2], ['S', 8], ['P', 5], ['S', 18], ['P', 19],
    ['P', 6], ['P', 18], ['P', 8], ['S', 14], ['P', 21],
    ['S', 12], ['P', 9], ['S', 28], ['S', 15], ['S', 17],
    ['P', 22], ['P', 24],
    ['P', 15],
    ['S', 21], ['P', 10], ['S', 24], ['S', 20],
    ['P', 11], ['S', 19], ['P', 25], ['S', 22],
    ['S', 6], ['P', 7], ['P', 12], ['S', 4],
    ['S', 13], ['P', 26], ['S', 23], ['P', 27],
    ['S', 25], ['P', 20], ['P', 13], ['S', 26],
    ['P', 29], ['S', 29], ['S', 27], ['P', 28],
    ['S', 30], ['S', 1], ['P', 14], ['S', 11], ['P', 23], ['P', 30]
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

  var v1List = globalList('VIDEOS_DATA') || [];
  var pexelsList = globalList('VIDEOS_PEXELS') || globalList('VIDEOS_PEXELS_DATA') || [];

  var bySource = { S: {}, P: {} };
  var i;
  for (i = 0; i < v1List.length; i += 1) {
    var sc = v1List[i];
    var scNumber = /(\d+)$/.exec(String(sc && sc.id ? sc.id : ''));
    if (scNumber) bySource.S[Number(scNumber[1])] = sc;
  }
  for (i = 0; i < pexelsList.length; i += 1) {
    var px = pexelsList[i];
    if (px && px.order) bySource.P[Number(px.order)] = px;
  }

  function missingClip(order, kind, number) {
    var stage = stageForOrder(order);
    return {
      id: 'u-' + pad2(order),
      order: order,
      sourceKind: kind,
      sourceId: kind === 'K' ? 'px-4k-' + pad2(number) : kind + '-' + pad2(number),
      sourceNumber: number,
      sourceFile: kind === 'K' ? K_FILES[number] || '' : '',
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
      title: kind === 'K' ? K_FILES[number] || '' : ''
    };
  }

  function buildList(table, label) {
    var clips = [];
    var missing = [];
    for (var index = 0; index < table.length && clips.length < TOTAL; index += 1) {
      var kind = table[index][0];
      var number = Number(table[index][1]);
      var order = clips.length + 1;
      var base = kind === 'K' ? null : bySource[kind][number];
      if (!hasSource(base)) {
        var gap = missingClip(order, kind, number);
        gap.kind = label;
        clips.push(gap);
        missing.push({
          position: order,
          sourceId: gap.sourceId,
          sourceFile: gap.sourceFile || (kind === 'S' ? 'sc-' + pad2(number) + '.mp4' : '')
        });
        continue;
      }
      var stage = stageForOrder(order);
      var clip = copyClip(base);
      clip.id = 'u-' + pad2(order);
      clip.order = order;
      clip.kind = label;
      clip.sourceKind = kind;
      clip.sourceId = base.id;
      clip.sourceNumber = kind === 'P' ? Number(base.order) : number;
      clip.sourceOrder = Number(base.order) || null;
      clip.sourceFile = kind === 'P' ? 'px-' + pad2(number) + '-' + String(base.id).replace(/^px-\d+-/, '') + '.mp4' : 'sc-' + pad2(number) + '.mp4';
      clip.missing = false;
      clip.stage = stage;
      clip.archetype = STAGES[stage].en;
      clip.stageLabel = { en: STAGES[stage].en, ru: STAGES[stage].ru };
      clips.push(clip);
    }
    return { clips: clips, missing: missing };
  }

  /* A short table stays short. A missing archive source becomes an explicit
     gap with its exact filename, never another scene's video. */
  var montage = buildList(MONTAGE, 'ys-006');
  var published = buildList(PUBLISHED, 'v63');

  var complete = montage.clips.length === TOTAL && montage.missing.length === 0;

  window.VIDEOS_UNIFIED = montage.clips;
  window.VIDEOS_UNIFIED_TOTAL = montage.clips.length;
  window.VIDEOS_UNIFIED_COMPLETE = complete;
  window.VIDEOS_UNIFIED_ACTIVE = complete;
  window.VIDEOS_UNIFIED_MISSING = montage.missing;
  window.VIDEOS_UNIFIED_PUBLISHED = published.clips;
  window.VIDEOS_UNIFIED_PUBLISHED_TOTAL = published.clips.length;
})();
