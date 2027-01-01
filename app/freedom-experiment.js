/* Opt-in playlist controller. Does not own, load, or mutate media elements. */
(function (root) {
  'use strict';
  var FIRST = 20;
  var TOTAL = 30;
  var ANCHOR = 'u-37'; // Existing tested lake; replace only with reviewed hotspot geometry.
  function category(clip) {
    return String(clip.emotionCategory || clip.soundCategory || 'unknown');
  }
  function direction(clip) { return String(clip.choiceDirection || clip.soundCategory || ''); }
  function shuffle(list, random) {
    var result = list.slice();
    for (var i = result.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var swap = result[i]; result[i] = result[j]; result[j] = swap;
    }
    return result;
  }
  function contrast(list, count, before) {
    var available = list.slice(), out = [], used = Object.create(null);
    while (out.length < count && available.length) {
      var last = out.length ? category(out[out.length - 1]) : before;
      var best = -1;
      for (var i = 0; i < available.length; i++) {
        var cat = category(available[i]);
        if (cat === last && available.some(function(c) { return category(c) !== last; })) continue;
        if (best < 0 || (used[cat] || 0) < (used[category(available[best])] || 0)) best = i;
      }
      var clip = available.splice(best, 1)[0];
      used[category(clip)] = (used[category(clip)] || 0) + 1;
      out.push(clip);
    }
    return out;
  }
  function build(pool, sourceKey, random) {
    random = random || Math.random;
    var keys = new Set();
    var unique = shuffle(pool.filter(function(c) {
      var key = sourceKey(c);
      if (!key || keys.has(key)) return false;
      keys.add(key); return true;
    }), random);
    var anchor = unique.find(function(c) { return c.id === ANCHOR; });
    if (unique.length < TOTAL || !anchor) return [];
    var rest = unique.filter(function(c) { return c !== anchor; });
    var water = rest.find(function(c) { return direction(c) === 'water'; });
    var mountain = rest.find(function(c) { return direction(c) === 'space'; });
    if (!water || !mountain) return [];
    var tailPool = rest.filter(function(c) { return c !== water && c !== mountain; });
    var tail = contrast(tailPool, TOTAL - FIRST - 2, category(anchor)).concat([water, mountain]);
    var prefix = contrast(rest.filter(function(c) { return tail.indexOf(c) === -1; }), FIRST - 1);
    if (prefix.length !== FIRST - 1 || tail.length !== TOTAL - FIRST) return [];
    return prefix.concat([anchor], contrast(tail, tail.length, category(anchor)));
  }
  function choose(session, choice) {
    if (session.length !== TOTAL) return session.slice();
    if (choice !== 'water' && choice !== 'mountain') return session.slice();
    var prefix = session.slice(0,FIRST), tail = session.slice(FIRST);
    var desired = choice === 'water' ? 'water' : 'space';
    var lead = tail.find(function(c) { return direction(c) === desired; });
    if (!lead) return session.slice();
    return prefix.concat([lead], contrast(tail.filter(function(c){return c !== lead;}),tail.length-1,category(lead)));
  }
  root.YSFreedomExperiment = {first:FIRST,total:TOTAL,anchor:ANCHOR,build:build,choose:choose,category:category};
})(window);
