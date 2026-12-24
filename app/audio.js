/* Yoursanctuary — streaming score and scene ambience (v135). */
(function () {
  'use strict';

  var MUSIC_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-v2/music/';
  var AMB_ROOT = 'https://s3.twcstorage.ru/digital-sanctuary/audio-v2/amb/';
  var FORMAT = 'm4a';

  /* The master gain is the whole bed. The music bus sits at unity under it and
     the ambience bus is held 18 dB lower (attenuation magnitude, so the bus
     multiplies by 10^(-18/20) ≈ 0.1259): 0.55 × 0.1259 ≈ 0.0692. Both source
     families are normalised to -16 LUFS and the story episodes are levelled
     to -19 LUFS, so the field recordings read hotter than the score; 18 dB of electrical
     offset keeps the weather clearly under the music on a phone speaker, where
     the dense field recordings otherwise mask the low score (the designer's
     8-12 dB still sounded too loud there). A block with two beds trims each
     one by 1/sqrt(count) so the combined bed keeps the same offset. */
  var MUSIC_GAIN = 0.55;
  var AMB_OFFSET_DB = 18;
  var AMB_BUS = Math.pow(10, -AMB_OFFSET_DB / 20);
  /* Ambience is parked for the mobile release: the score is the whole bed.
     The registry, tables and voice code stay here for a later return. */
  var ENABLE_AMBIENCE = false;

  var HOLD_LEVEL = 0.45;
  var MASTER_RAMP = 0.6;
  var HOLD_RAMP = 0.3;
  var PAUSE_FADE = 0.3;
  var RESUME_FADE = 0.9;
  var HARD_STOP_FADE = 0.12;
  /* One second is the designed handover for the story episodes and the legacy
     Fate loops: a new theme enters while the old one leaves. A real archetype
     change gets a longer 3.5 s dissolve so one psychological state flows into
     the next. Story episodes change only on the block boundaries, never inside
     a three-scene episode. */
  var CROSSFADE = 1.0;
  var ARCHETYPE_CROSSFADE = 3.5;
  var MUSIC_IN = CROSSFADE;
  var MUSIC_OUT = CROSSFADE;
  var AMB_CROSSFADE = 0.75;
  var AMB_IN = AMB_CROSSFADE;
  var AMB_OUT = AMB_CROSSFADE;
  var STOP_FADE = 4.2;
  var OPEN_TONE = 12000;
  var AMB_TONE = 7000;
  var MUSIC_RUMBLE = 45;
  var AMB_RUMBLE = 90;

  /* One story frame is seven seconds. The episode boundaries are 14, 35, 56,
     77, 98 and 119 seconds; the retained 140 s masters use the same geometry
     for the master clock. The live story score is now seven 14/21 s episodes
     per route and never uses that clock. */
  var SCENE_SECONDS = 7;
  var MASTER_ENTRY = 2.5;
  /* The two retained 140 s masters already open over 2.5 s and close over 5 s.
     They are no longer used by the story routes; the story episodes are native
     loops. Only the looping Fate takes use the closing depth ramp. */
  var MASTER_IN = 0.6;
  var MASTER_OUT = 0.8;

  /* Hybrid sync. Up to 0.3 s the score is left alone; 0.3–1.0 s is closed by
     nudging the rate inside ±2 %; beyond one second, after the scene has been
     stable for half a second, one faded seek puts the score back on the frame.
     A new swipe cancels a seek that has not happened yet. */
  var SYNC_TICK_MS = 250;
  var SYNC_DEADBAND = 0.3;
  var SYNC_SEEK_AT = 1.0;
  var SYNC_SLOW = 0.98;
  var SYNC_FAST = 1.02;
  var SYNC_SETTLE_MS = 500;
  var SYNC_COOLDOWN_MS = 2500;
  var SEEK_FADE = 0.4;
  var SEEK_LEAD_MS = 140;
  var SYNC_OFFSET_LIMIT = 8;

  /* Audio is the lower-priority stream: the master starts when its frame is
     already on screen and the ambience waits a further 800 ms, then yields
     again while the video is still buffering. */
  var AMB_DELAY_MS = 800;
  var AMB_RETRY_MS = 600;
  var AMB_RETRIES = 3;

  /* Two beds may sound together ("wind+rain"). Uncorrelated recordings add as
     power, so every bed is trimmed by 1/sqrt(count); the combined ambience
     stays exactly AMB_OFFSET_DB under the music instead of climbing 3 dB. */
  var MAX_AMB_VOICES = 2;
  var MOBILE_AMB_VOICES = 1;

  /* Master safety: a fast compressor catches transients, then a soft ceiling
     curve caps the signal at -1 dBFS before it reaches the destination. */
  var CEILING_DB = -1;
  var CEILING = Math.pow(10, CEILING_DB / 20);
  var LIMIT_KNEE = 0.70;
  var LIMIT_STEPS = 8192;

  /* The fourteen story episodes, the seven single-theme legacy takes, the two
     retained 140 s masters and the seven Fate stream takes. Story episodes keep
     their native loop; the legacy takes keep theirs; a stream take plays once. */
  var MUSIC = {
    journey_01: { file: 'story/journey_01_vhod', level: 1 },
    journey_02: { file: 'story/journey_02_put', level: 1 },
    journey_03: { file: 'story/journey_03_prepyatstvie', level: 1 },
    journey_04: { file: 'story/journey_04_vstrecha', level: 1 },
    journey_05: { file: 'story/journey_05_poterya', level: 1 },
    journey_06: { file: 'story/journey_06_snova_put', level: 1 },
    journey_07: { file: 'story/journey_07_pogloshchenie', level: 1 },
    stars_01: { file: 'story/stars_01_probuzhdenie', level: 1 },
    stars_02: { file: 'story/stars_02_spusk', level: 1 },
    stars_03: { file: 'story/stars_03_bezdna', level: 1 },
    stars_04: { file: 'story/stars_04_ochishchenie', level: 1 },
    stars_05: { file: 'story/stars_05_voskhozhdenie', level: 1 },
    stars_06: { file: 'story/stars_06_svet', level: 1 },
    stars_07: { file: 'story/stars_07_vozrozhdenie', level: 1 },
    journey_master: { file: 'journey_master', level: 1, master: true },
    stars_master: { file: 'stars_master', level: 1, master: true },
    journey: { file: 'journey', level: 1 },
    tension: { file: 'tension', level: 1 },
    abyss: { file: 'abyss', level: 0.94 },
    hope: { file: 'hope', level: 1 },
    stars_dark: { file: 'stars_dark', level: 1 },
    stars_rise: { file: 'stars_rise', level: 1 },
    stars_light: { file: 'stars_light', level: 1 },
    'alex-morgan-nature-ambient-548640': {
      file: 'alex-morgan-nature-ambient-548640', level: 1, stream: true
    },
    'atlasaudio-ambient-636769': {
      file: 'atlasaudio-ambient-636769', level: 1, stream: true
    },
    'atlasaudio-nature-ambient-625716': {
      file: 'atlasaudio-nature-ambient-625716', level: 1, stream: true
    },
    'leberch-ambient-ambient-music-595680': {
      file: 'leberch-ambient-ambient-music-595680', level: 1, stream: true
    },
    'starostin-cinematic-cinematic-music-647717': {
      file: 'starostin-cinematic-cinematic-music-647717', level: 1, stream: true
    },
    'tunetank-cinematic-ambient-348342': {
      file: 'tunetank-cinematic-ambient-348342', level: 1, stream: true
    },
    'velariomusic-ambient-cinematic-598430': {
      file: 'velariomusic-ambient-cinematic-598430', level: 1, stream: true
    }
  };

  /* Fate plays a continuous random stream out of this pool. The key is the
     source file without its extension, so a new image is published as
     audio-v2/music/<basename>.m4a with no list change beyond this array. */
  var FATE_RANDOM_TRACKS = [
    'alex-morgan-nature-ambient-548640',
    'atlasaudio-ambient-636769',
    'atlasaudio-nature-ambient-625716',
    'leberch-ambient-ambient-music-595680',
    'starostin-cinematic-cinematic-music-647717',
    'tunetank-cinematic-ambient-348342',
    'velariomusic-ambient-cinematic-598430'
  ];

  /* Seven field recordings for the second, quieter layer. The owner's water
     take is split in two: a river bed for inland water and an ocean bed for the
     coast, storms and waves, so the picture and the sound agree. */
  var AMB = {
    wind: { file: 'wind', level: 1 },
    rain: { file: 'rain', level: 0.95 },
    river: { file: 'river', level: 1 },
    ocean: { file: 'ocean', level: 0.95 },
    fire: { file: 'fire', level: 0.85 },
    night: { file: 'night', level: 0.95 },
    space: { file: 'space', level: 1 }
  };

  function repeat(key, count) {
    var out = [];
    while (count > 0) {
      out.push(key);
      count -= 1;
    }
    return out;
  }

  /* Journey, 20 frames. Each approved block is one self-contained episode
     track; the music changes only on the boundaries 2->3, 5->6, 8->9, 11->12,
     14->15 and 17->18 and keeps looping inside a block. */
  var JOURNEY_MUSIC = [0].concat(
    repeat('journey_01', 2),  /* 1-2   entrance */
    repeat('journey_02', 3),  /* 3-5   the path */
    repeat('journey_03', 3),  /* 6-8   the obstacle */
    repeat('journey_04', 3),  /* 9-11  the meeting */
    repeat('journey_05', 3),  /* 12-14 the loss */
    repeat('journey_06', 3),  /* 15-17 the path again */
    repeat('journey_07', 3)   /* 18-20 the absorption */
  );

  /* To the stars, 20 frames, the same seven-block dramaturgy. */
  var STARS_MUSIC = [0].concat(
    repeat('stars_01', 2),   /* 1-2   awakening */
    repeat('stars_02', 3),   /* 3-5   the descent */
    repeat('stars_03', 3),   /* 6-8   the abyss */
    repeat('stars_04', 3),   /* 9-11  purification */
    repeat('stars_05', 3),   /* 12-14 the ascent */
    repeat('stars_06', 3),   /* 15-17 the light */
    repeat('stars_07', 3)    /* 18-20 rebirth */
  );

  /* The four Fate archetype palettes stay in the engine as the documented
     design vocabulary, but they no longer choose the music: the route runs on
     FATE_RANDOM_TRACKS, independent of the archetype and of the frame number. */
  var FATE_ARCHETYPE_MUSIC = {
    persona: ['journey', 'tension'],
    shadow: ['stars_dark', 'abyss'],
    anima_animus: ['abyss', 'tension'],
    self: ['stars_rise', 'stars_light', 'hope']
  };

  /* The older V1/Pexels tags are kept only as a fallback input vocabulary;
     the four folder names are the canonical keys for score and ambience. */
  var LEGACY_ARCHETYPES = {
    shadow: 'shadow',
    trickster: 'anima_animus',
    trickster_abyss: 'anima_animus',
    tricksterabyss: 'anima_animus',
    calm: 'self',
    path: 'persona',
    animaanimus: 'anima_animus'
  };

  /* A bare key is one bed; "a+b" layers the two beds the block asks for. */
  var JOURNEY_AMB = [0,
    /* 1-2   entrance      */ 'wind', 'wind',
    /* 3-5   the path      */ 'wind', 'wind', 'wind+river',
    /* 6-8   the obstacle  */ 'wind+rain', 'wind+rain', 'wind+rain',
    /* 9-11  the meeting   */ 'river', 'river', 'river',
    /* 12-14 the loss      */ 'night+rain', 'night+rain', 'night+rain',
    /* 15-17 the path again*/ 'rain+wind', 'rain+wind', 'rain+wind',
    /* 18-20 absorption    */ 'ocean+wind', 'ocean+wind', 'ocean+wind'
  ];

  var STARS_AMB = [0,
    /* 1-2   awakening     */ 'night', 'night',
    /* 3-5   the descent   */ 'river', 'river', 'river',
    /* 6-8   the abyss     */ 'fire+wind', 'fire+wind', 'fire+wind',
    /* 9-11  purification  */ 'river', 'river', 'river',
    /* 12-14 the ascent    */ 'wind+space', 'wind+space', 'wind+space',
    /* 15-17 the light     */ 'wind', 'wind', 'ocean+wind',
    /* 18-20 rebirth       */ 'space+wind', 'space+wind', 'space+wind'
  ];

  /* One Pexels circle, thirty frames, matched to the picture: fog and moss to the
     night wood, rain to rain, rivers and lakes to the river bed, the coast and the
     great falls to the ocean bed, trails to the wind. */
  var FATE_AMB_CYCLE = [
    'night', 'night', 'rain', 'night', 'river', 'ocean', 'night', 'river', 'ocean', 'river',
    'night', 'night', 'wind', 'river', 'night', 'wind', 'wind', 'river', 'ocean', 'wind',
    'ocean', 'ocean', 'ocean', 'ocean', 'river', 'ocean', 'ocean', 'wind', 'night', 'ocean'
  ];

  var SCENE_MUSIC = {
    journey: JOURNEY_MUSIC,
    stars: STARS_MUSIC
  };

  var SCENE_AMB = {
    journey: JOURNEY_AMB,
    stars: STARS_AMB,
    fate: [0].concat(FATE_AMB_CYCLE, FATE_AMB_CYCLE)
  };

  var ctx = null;
  var master = null;
  var musicBus = null;
  var ambBus = null;
  var musicVoices = {};
  var ambVoices = {};
  var musicKey = '';
  var ambKeys = [];
  var activeRoute = 'journey';
  var activeScene = 0;
  var pendingScene = 0;
  var unlocked = false;
  var muted = false;
  var uiPaused = false;
  var hiddenPause = false;
  var stopped = true;
  var hold = false;
  var depth = 1;
  var masterTimer = 0;
  var musicRequest = 0;
  var ambienceTimer = 0;
  var ambSwapTimer = 0;
  var ambSwapToken = 0;
  var lastMusicScene = 0;

  /* The archetype bookkeeping stays as the documented Fate vocabulary; the
     stream below never reads it. */
  var activeArchetype = '';
  var pendingArchetype = '';
  var fateArchetype = '';
  var fateMusicKey = '';
  var fateArchetypeRuns = { persona: 0, shadow: 0, anima_animus: 0, self: 0 };

  /* The Fate stream itself: the take on air, the single take prepared behind
     it, and the one dissolve that may be running. A second ending inside the
     same dissolve is queued instead of starting a second crossfade. */
  var currentFateTrack = '';
  var nextFateCandidate = '';
  var fateSwitchTimer = 0;
  var fateSwitchEnd = 0;
  var fateQueuedEnd = false;

  /* Raw test mode (v182): the Fate route keeps its score but loses the field
     recordings, so the ambience bus is held at silence on that route only. */
  function rawFateSilence() {
    return typeof window !== 'undefined' && window.RAW_TEST_MODE === true && activeRoute === 'fate';
  }

  function ambBusLevel() {
    return ENABLE_AMBIENCE && !rawFateSilence() ? AMB_BUS : 0;
  }

  /* Hybrid sync state. The scene clock is the fallback mapped through the clip
     duration; the video position is the truth whenever the picture runs. */
  var sceneStartedAt = 0;
  var syncOffset = 0;
  var videoRef = { scene: 0, base: null, last: 0, extra: 0 };
  var syncTimer = 0;
  var seekTimer = 0;
  var seekStage = 0;
  var seekTimers = [];
  var seekCooldown = 0;
  var swipeSeq = 0;
  var gestureNeeded = false;

  var api = {
    unlock: unlock,
    play: play,
    warm: warm,
    needsStoryTrack: needsStoryTrack,
    storyTrackReady: storyTrackReady,
    nextFateTrack: nextFateTrack,
    setRoute: setRoute,
    route: function () { return activeRoute; },
    pause: function () { setPaused(true); },
    resume: function () { setPaused(false); },
    setPaused: setPaused,
    setMuted: setMuted,
    setHold: setHold,
    setDepth: setDepth,
    stop: stop,
    isUnlocked: function () { return unlocked; },
    current: function () { return musicKey; },
    ambience: function () { return ambKeys.join('+'); },
    ambienceEnabled: function () { return ENABLE_AMBIENCE; },
    scene: function () { return activeScene; },
    format: function () { return FORMAT; },
    position: position,
    sync: syncState,
    gain: function () { return MUSIC_GAIN; },
    ambienceGain: function () { return ENABLE_AMBIENCE && !rawFateSilence() ? MUSIC_GAIN * AMB_BUS : 0; },
    limiter: function () { return CEILING_DB; },
    gainOffset: function () { return AMB_OFFSET_DB; },
    snapshot: snapshot,
    onChange: null
  };
  window.SanctuaryAudio = api;

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function hidden() {
    return typeof document !== 'undefined' && document.hidden === true;
  }

  function isHandheld() {
    try {
      var ua = navigator.userAgent || '';
      if (/iphone|ipod|ipad|android|windows phone/i.test(ua)) return true;
      return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    } catch (_) {
      return false;
    }
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function noop() {}

  function now() {
    return ctx ? Number(ctx.currentTime) || 0 : 0;
  }

  function fateArchetypeKey(value) {
    var key = String(value || '').trim().toLowerCase().replace(/[^a-z_]/g, '');
    if (has(FATE_ARCHETYPE_MUSIC, key)) return key;
    var legacy = LEGACY_ARCHETYPES[key];
    return legacy && has(FATE_ARCHETYPE_MUSIC, legacy) ? legacy : '';
  }

  function fateMusicFor(archetype) {
    var list = FATE_ARCHETYPE_MUSIC[archetype];
    if (!list) return '';
    if (archetype === fateArchetype && fateMusicKey) return fateMusicKey;
    return list[(fateArchetypeRuns[archetype] || 0) % list.length];
  }

  function commitFateArchetype(archetype) {
    if (!archetype || archetype === fateArchetype) return;
    var list = FATE_ARCHETYPE_MUSIC[archetype];
    if (!list) return;
    fateArchetype = archetype;
    fateMusicKey = list[(fateArchetypeRuns[archetype] || 0) % list.length];
    fateArchetypeRuns[archetype] = (fateArchetypeRuns[archetype] || 0) + 1;
  }

  function musicFor(scene, archetype) {
    var number = Math.round(Number(scene) || 0);
    if (number < 1) return '';
    if (activeRoute === 'fate') {
      /* The stream ignores the archetype and the frame number: a swipe asks
         for the take that is already on air, so setMusic sees the same key and
         never restarts it. The first call of a visit picks a random take. */
      var fateKey = fatePoolKey(currentFateTrack) || selectFateTrack();
      return storyKey(fateKey) ? '' : fateKey;
    }
    var table = SCENE_MUSIC[activeRoute] || JOURNEY_MUSIC;
    if (number >= table.length) return '';
    return table[number] || '';
  }

  function fatePoolKey(key) {
    return key && MUSIC[key] && MUSIC[key].stream && FATE_RANDOM_TRACKS.indexOf(key) !== -1 ? key : '';
  }

  /* A random take that is neither the one leaving nor one that already failed,
     so seven files always offer six alternatives. */
  function fateRandomTrack(exclude) {
    var pool = [];
    for (var i = 0; i < FATE_RANDOM_TRACKS.length; i += 1) {
      var key = fatePoolKey(FATE_RANDOM_TRACKS[i]);
      if (!key || key === exclude) continue;
      var record = musicVoices[key];
      if (record && record.failed) continue;
      pool.push(key);
    }
    if (!pool.length) return '';
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* Exactly one take is prepared behind the current one, and only its
     metadata: the other five files are never fetched at the same time. */
  function prepareFateCandidate(exclude) {
    nextFateCandidate = fateRandomTrack(exclude);
    if (!nextFateCandidate) return '';
    var record = voiceFor('music', nextFateCandidate);
    if (record && record.el && !record.live) {
      try { record.el.preload = 'metadata'; } catch (_) {}
    }
    return nextFateCandidate;
  }

  function selectFateTrack() {
    currentFateTrack = fateRandomTrack();
    rewindFateVoice(currentFateTrack);
    prepareFateCandidate(currentFateTrack);
    return currentFateTrack;
  }

  /* Every visit and every new take starts at its own beginning, never at the
     second where a previous visit left it. */
  function rewindFateVoice(key) {
    var record = key ? musicVoices[key] : null;
    if (!record || !record.el) return;
    try { record.el.currentTime = 0; } catch (_) {}
  }

  function resetFateStream() {
    window.clearTimeout(fateSwitchTimer);
    fateSwitchTimer = 0;
    fateSwitchEnd = 0;
    fateQueuedEnd = false;
    currentFateTrack = '';
    nextFateCandidate = '';
  }

  function startFateCrossfade() {
    fateSwitchEnd = now() + ARCHETYPE_CROSSFADE;
    window.clearTimeout(fateSwitchTimer);
    fateSwitchTimer = window.setTimeout(function () {
      fateSwitchTimer = 0;
      fateSwitchEnd = 0;
      if (!fateQueuedEnd) return;
      fateQueuedEnd = false;
      advanceFateTrack(currentFateTrack);
    }, ARCHETYPE_CROSSFADE * 1000 + 40);
  }

  /* The next take enters only when the current one really ended, or when it
     failed. Never on a swipe. */
  function advanceFateTrack(leaving) {
    if (!ctx || activeRoute !== 'fate' || stopped || muted) return false;
    if (fateSwitchEnd && now() < fateSwitchEnd) {
      /* A dissolve is still running: wait for it instead of stacking one. */
      fateQueuedEnd = true;
      return false;
    }
    var next = fatePoolKey(nextFateCandidate) && nextFateCandidate !== leaving ? nextFateCandidate : '';
    if (!next || (musicVoices[next] && musicVoices[next].failed)) next = fateRandomTrack(leaving);
    nextFateCandidate = '';
    if (!next) {
      /* Every take in the pool failed: silence, and the picture keeps running. */
      currentFateTrack = '';
      var dead = musicVoices[musicKey];
      if (dead && dead.failed) musicKey = '';
      return false;
    }
    currentFateTrack = next;
    rewindFateVoice(next);
    if (!setMusic(next, ARCHETYPE_CROSSFADE)) {
      currentFateTrack = '';
      return false;
    }
    startFateCrossfade();
    prepareFateCandidate(next);
    return true;
  }

  /* A deliberate "next music" request from the Fate control. It uses the same
     handover as a real ending: the prepared candidate enters when it is safe,
     and a request that lands inside a running dissolve is queued for its end
     instead of stacking a second crossfade. */
  function nextFateTrack() {
    if (!ctx || activeRoute !== 'fate' || stopped || muted) return false;
    if (fateSwitchEnd && now() < fateSwitchEnd) {
      fateQueuedEnd = true;
      return false;
    }
    return advanceFateTrack(currentFateTrack);
  }

  /* A take that spent its retry is out of the pool. If it was the one on air,
     the stream steps to another take on its own and the listener hears no gap
     longer than the dissolve. */
  function noteVoiceFailure(record) {
    if (!record || record.layer !== 'music' || record.master) return;
    if (!fatePoolKey(record.key)) return;
    if (nextFateCandidate === record.key) {
      nextFateCandidate = '';
      if (activeRoute === 'fate' && !stopped && !muted && ctx) prepareFateCandidate(currentFateTrack);
    }
    if (activeRoute !== 'fate') return;
    if (record.key !== currentFateTrack && record.key !== musicKey) return;
    /* A failed take must not keep the bus open under the next one. */
    fadeVoice(record, 0.3);
    advanceFateTrack(record.key);
  }

  function ambFor(scene) {
    var table = SCENE_AMB[activeRoute] || JOURNEY_AMB;
    var number = Math.round(Number(scene) || 0);
    if (number < 1 || number >= table.length) return '';
    return table[number] || '';
  }

  function storyKey(key) {
    return Boolean(key && MUSIC[key] && MUSIC[key].master);
  }

  /* "wind+rain" becomes ["wind", "rain"]; duplicate or unknown keys are
     dropped, and no block can ever open more than MAX_AMB_VOICES beds. */
  function ambList(spec) {
    var parts = Array.isArray(spec) ? spec : String(spec || '').split('+');
    var keys = [];
    for (var i = 0; i < parts.length; i += 1) {
      var key = String(parts[i] || '').trim();
      if (key && AMB[key] && keys.indexOf(key) === -1) keys.push(key);
    }
    return keys.slice(0, isHandheld() ? MOBILE_AMB_VOICES : MAX_AMB_VOICES);
  }

  function sameAmb(list) {
    if (list.length !== ambKeys.length) return false;
    for (var i = 0; i < list.length; i += 1) {
      if (ambKeys.indexOf(list[i]) === -1) return false;
    }
    return true;
  }

  /* Power-normalise the active beds: one bed at unity, two at -3 dB each. */
  function ambTrim(count) {
    return Math.pow(Math.max(1, count), -0.5);
  }

  /* The soft ceiling is exactly unity below LIMIT_KNEE and bends smoothly to
     CEILING above it; the curve's largest absolute value is CEILING itself. */
  function limitCurve(steps) {
    var curve = new Float32Array(steps);
    var span = CEILING - LIMIT_KNEE;
    var norm = Math.tanh((1 - LIMIT_KNEE) / span);
    for (var i = 0; i < steps; i += 1) {
      var x = (i * 2) / (steps - 1) - 1;
      var ax = Math.abs(x);
      var y = ax;
      if (ax > LIMIT_KNEE) y = LIMIT_KNEE + span * Math.tanh((ax - LIMIT_KNEE) / span) / norm;
      curve[i] = x < 0 ? -y : y;
    }
    return curve;
  }

  function fireChange() {
    if (typeof api.onChange !== 'function') return;
    try { api.onChange(musicKey, ambKeys.join('+')); } catch (_) {}
  }

  function easeGain(t) { return t * t * (3 - 2 * t); }

  var ENVELOPE_STEPS = 16;
  var envelopes = typeof WeakMap === 'function' ? new WeakMap() : null;

  function envelopeOf(param) {
    if (!param) return null;
    if (envelopes) return envelopes.get(param) || null;
    return param.__ysEnvelope || null;
  }

  function saveEnvelope(param, state) {
    if (!param) return;
    if (envelopes) envelopes.set(param, state);
    else {
      try { param.__ysEnvelope = state; } catch (_) {}
    }
  }

  function envelopeValue(param, at) {
    var state = envelopeOf(param);
    if (!state) return Number(param.value) || 0;
    if (state.end <= state.start) return state.to;
    if (at <= state.start) return state.from;
    if (at >= state.end) return state.to;
    var position = ((at - state.start) / (state.end - state.start)) * ENVELOPE_STEPS;
    var index = Math.floor(position);
    if (index >= ENVELOPE_STEPS) return state.to;
    var local = position - index;
    var low = state.from + (state.to - state.from) * easeGain(index / ENVELOPE_STEPS);
    var high = state.from + (state.to - state.from) * easeGain((index + 1) / ENVELOPE_STEPS);
    return low + (high - low) * local;
  }

  function rememberParam(param, value) {
    saveEnvelope(param, { from: value, to: value, start: 0, end: 0 });
  }

  function setParam(param, value) {
    if (!param) return;
    try { param.value = value; } catch (_) {}
    rememberParam(param, value);
  }

  function holdParam(param) {
    if (!param || !ctx) return;
    var at = ctx.currentTime;
    var value = envelopeValue(param, at);
    try {
      if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(at);
    } catch (_) {}
    try {
      if (typeof param.setValueAtTime === 'function') param.setValueAtTime(value, at);
    } catch (_) {}
    rememberParam(param, value);
  }

  /* Piecewise smoothstep keeps every envelope click-free and lets two
     complementary voices cross without a hard edge. */
  function smoothGain(param, from, to, start, seconds) {
    for (var i = 1; i <= ENVELOPE_STEPS; i += 1) {
      var t = i / ENVELOPE_STEPS;
      param.linearRampToValueAtTime(from + (to - from) * easeGain(t), start + seconds * t);
    }
  }

  function rampParam(param, value, seconds) {
    if (!param || !ctx) return;
    var at = ctx.currentTime;
    var state = envelopeOf(param);
    if (state && Math.abs(value - state.to) < 0.0001) return;
    if (!state && Math.abs(value - (Number(param.value) || 0)) < 0.0001) return;
    var current = envelopeValue(param, at);
    var span = Math.max(0.02, Number(seconds) || 0.02);
    try {
      if (typeof param.cancelScheduledValues === 'function') {
        param.cancelScheduledValues(at);
      } else if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(at);
      }
      if (typeof param.setValueAtTime === 'function') param.setValueAtTime(current, at);
      smoothGain(param, current, value, at, span);
      saveEnvelope(param, { from: current, to: value, start: at, end: at + span });
    } catch (_) {
      try { setParam(param, value); } catch (__) {}
    }
  }

  function masterTarget() {
    return MUSIC_GAIN * clamp(depth, 0.2, 1) * (hold ? HOLD_LEVEL : 1);
  }

  function rampMaster(seconds) {
    if (!master || stopped) return;
    rampParam(master.gain, (muted || uiPaused || hiddenPause || hidden()) ? 0 : masterTarget(), seconds || MASTER_RAMP);
  }

  function ensureContext() {
    if (ctx) return ctx;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      ctx = new Ctx({ latencyHint: 'playback' });
    } catch (_) {
      try {
        ctx = new Ctx();
      } catch (__) {
        return null;
      }
    }
    master = ctx.createGain();
    master.gain.value = 0;
    master.__master = true;
    musicBus = ctx.createGain();
    musicBus.gain.value = 1;
    musicBus.__bus = 'music';
    ambBus = ctx.createGain();
    ambBus.gain.value = ENABLE_AMBIENCE ? AMB_BUS : 0;
    ambBus.__bus = 'amb';
    var musicRumble = ctx.createBiquadFilter();
    musicRumble.type = 'highpass';
    musicRumble.frequency.value = MUSIC_RUMBLE;
    musicRumble.Q.value = 0.5;
    var musicAir = ctx.createBiquadFilter();
    musicAir.type = 'lowpass';
    musicAir.frequency.value = OPEN_TONE;
    musicAir.Q.value = 0.45;
    var ambRumble = ctx.createBiquadFilter();
    ambRumble.type = 'highpass';
    ambRumble.frequency.value = AMB_RUMBLE;
    ambRumble.Q.value = 0.5;
    var ambAir = ctx.createBiquadFilter();
    ambAir.type = 'lowpass';
    ambAir.frequency.value = AMB_TONE;
    ambAir.Q.value = 0.45;
    musicBus.connect(musicRumble);
    musicRumble.connect(musicAir);
    musicAir.connect(master);
    ambBus.connect(ambRumble);
    ambRumble.connect(ambAir);
    ambAir.connect(master);
    var limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    var ceiling = ctx.createWaveShaper();
    ceiling.curve = limitCurve(LIMIT_STEPS);
    ceiling.oversample = '4x';
    master.connect(limiter);
    limiter.connect(ceiling);
    ceiling.connect(ctx.destination);
    /* A context that comes back from an interruption restarts the sync loop
       without waiting for the next frame. */
    if (typeof ctx.addEventListener === 'function') {
      ctx.addEventListener('statechange', function () {
        if (ctx.state === 'running' && !stopped && !muted && !uiPaused) startSync();
      });
    }
    return ctx;
  }

  function createElement() {
    try {
      if (typeof window.Audio === 'function') return new window.Audio();
    } catch (_) {}
    try {
      return document.createElement('audio');
    } catch (_) {
      return null;
    }
  }

  function busGainFor(layer) {
    if (layer === 'music') return 1;
    if (!ENABLE_AMBIENCE) return 0;
    return AMB_BUS * ambTrim(ambKeys.length);
  }

  function voiceTarget(record) {
    if (!record) return 0;
    var spec = (record.layer === 'music' ? MUSIC : AMB)[record.key];
    return spec ? spec.level : 0;
  }

  function bridge(record) {
    /* Without a media-element source the element still has to be heard: the
       element volume then carries the level instead of the gain node. */
    if (!record || !record.direct) return;
    try {
      record.el.volume = clamp(voiceTarget(record) * busGainFor(record.layer) * masterTarget(), 0, 1);
      record.el.playbackRate = record.el.playbackRate || 1;
    } catch (_) {}
  }

  function videoElement() {
    try {
      var player = window.SanctuaryPlayer;
      if (player && typeof player.active === 'function') {
        var active = player.active();
        if (active) return active;
      }
    } catch (_) {}
    try {
      return typeof document !== 'undefined' && document.getElementById
        ? document.getElementById('playerCurrent')
        : null;
    } catch (_) {
      return null;
    }
  }

  /* The real frame position, when the picture is actually presented. */
  function videoPhase() {
    var el = videoElement();
    if (!el) return null;
    var time = Number(el.currentTime);
    if (!isFinite(time) || time < 0) return null;
    var state = Number(el.readyState);
    if (isFinite(state) && state < 2) return null;
    var duration = Number(el.duration);
    return { time: time, duration: isFinite(duration) && duration > 0 ? duration : 0 };
  }

  function videoTime() {
    var phase = videoPhase();
    return phase ? phase.time : null;
  }

  /* A held last pixel (the Stars finale) is not a moving scene: the score is
     never pulled back to a frozen second. */
  function videoFrozen() {
    var phase = videoPhase();
    if (!phase || phase.duration <= 1) return false;
    return phase.time >= phase.duration - 0.35;
  }

  function videoBuffering() {
    var el = videoElement();
    if (!el || el.paused) return false;
    var state = Number(el.readyState);
    return isFinite(state) && state < 2;
  }

  /* The picture is the truth. A frame may enter its clip at an offset (the
     Stars finale opens at 4.4 s), so the elapsed scene time is measured from
     the position the frame really started at. Without a picture the formula
     (scene - 1) * 7 + elapsedSceneTime keeps exactly the same mapping. */
  function elapsedFor(scene) {
    var phase = videoPhase();
    if (!phase) return Math.max(0, now() - sceneStartedAt);
    if (videoRef.scene !== scene) {
      videoRef.scene = scene;
      videoRef.base = phase.time;
      videoRef.last = phase.time;
      videoRef.extra = 0;
      return 0;
    }
    if (videoRef.base === null) videoRef.base = phase.time;
    if (phase.time + 0.5 < videoRef.last) {
      videoRef.extra += videoRef.last;
      videoRef.last = phase.time;
    } else {
      videoRef.last = Math.max(videoRef.last, phase.time);
    }
    return Math.max(0, videoRef.extra + phase.time - (videoRef.base === null ? 0 : videoRef.base));
  }

  function storyTarget(scene) {
    var target = (scene - 1) * SCENE_SECONDS + elapsedFor(scene) + syncOffset;
    var record = musicVoices[musicKey];
    var duration = record ? Number(record.el.duration) : 0;
    if (isFinite(duration) && duration > 1 && target > duration - 0.3) target = duration - 0.3;
    return Math.max(0, target);
  }

  function currentStory() {
    var record = musicVoices[musicKey];
    if (!record || !record.master) return null;
    return record;
  }

  function setRate(record, rate) {
    if (!record || !record.el) return;
    if (Number(record.el.playbackRate) === rate) return;
    try { record.el.playbackRate = rate; } catch (_) {}
  }

  function syncState() {
    var record = currentStory();
    var time = videoTime();
    var target = activeScene ? storyTarget(activeScene) : 0;
    var current = record ? Number(record.el.currentTime) || 0 : 0;
    return {
      master: Boolean(record),
      mode: time === null ? 'clock' : 'video',
      target: Math.round(target * 1000) / 1000,
      drift: Math.round((target - current) * 1000) / 1000,
      rate: record ? Number(record.el.playbackRate) || 1 : 1,
      seeking: seekStage === 1,
      offset: Math.round(syncOffset * 1000) / 1000
    };
  }

  function startSync() {
    if (syncTimer || !currentStory()) return;
    syncTimer = window.setTimeout(syncTick, SYNC_TICK_MS);
  }

  function stopSync() {
    window.clearTimeout(syncTimer);
    syncTimer = 0;
  }

  function scheduleSync() {
    if (!stopped && !muted && !uiPaused && !hidden()) {
      syncTimer = window.setTimeout(syncTick, SYNC_TICK_MS);
    }
  }

  function syncTick() {
    syncTimer = 0;
    var record = currentStory();
    if (!record || !record.live) return;
    var quiet = stopped || muted || uiPaused || hidden() || hiddenPause || hold || ctx.state !== 'running';
    if (quiet) {
      cancelSeek();
      setRate(record, 1);
      scheduleSync();
      return;
    }
    /* A frame held on its last pixel (the Stars finale) must not drag the
       score back every second: it is no longer a moving scene. */
    if (videoFrozen()) {
      cancelSeek();
      setRate(record, 1);
      scheduleSync();
      return;
    }
    if (!seekStage && !record.el.paused && Number(record.el.readyState) >= 2) {
      var scene = activeScene;
      if (scene) {
        var drift = storyTarget(scene) - (Number(record.el.currentTime) || 0);
        var skew = Math.abs(drift);
        if (skew <= SYNC_DEADBAND) {
          cancelSeek();
          setRate(record, 1);
        } else if (skew <= SYNC_SEEK_AT) {
          cancelSeek();
          setRate(record, drift > 0 ? SYNC_FAST : SYNC_SLOW);
        } else {
          setRate(record, drift > 0 ? SYNC_FAST : SYNC_SLOW);
          planSeek(scene);
        }
      }
    }
    scheduleSync();
  }

  function cancelSeek(restore) {
    window.clearTimeout(seekTimer);
    seekTimer = 0;
    if (seekTimers.length) {
      for (var i = 0; i < seekTimers.length; i += 1) window.clearTimeout(seekTimers[i]);
      seekTimers = [];
    }
    if (seekStage && restore !== false) {
      var record = currentStory();
      if (record && record.live && record.gain) rampParam(record.gain.gain, voiceTarget(record), SEEK_FADE);
    }
    seekStage = 0;
  }

  /* One seek, only after the frame has been still for 500 ms, and only when the
     drift ran past a second. A new swipe bumps the token and cancels it. */
  function planSeek(scene) {
    if (seekTimer || seekStage) return;
    if (now() < seekCooldown) return;
    var token = swipeSeq;
    seekTimer = window.setTimeout(function () {
      seekTimer = 0;
      if (token !== swipeSeq) return;
      if (stopped || muted || uiPaused || hidden() || hold || videoFrozen()) return;
      if (!activeScene || activeScene !== scene) return;
      var record = currentStory();
      if (!record || !record.live) return;
      var target = storyTarget(scene);
      if (Math.abs(target - (Number(record.el.currentTime) || 0)) <= SYNC_SEEK_AT) return;
      seekTo(record, target, false);
    }, SYNC_SETTLE_MS);
  }

  function seekTo(record, target, resume) {
    if (!record || !record.el || seekStage) return;
    var token = swipeSeq;
    var duration = Number(record.el.duration);
    if (isFinite(duration) && duration > 1) target = Math.min(target, duration - 0.3);
    target = Math.max(0, target);
    seekStage = 1;
    if (record.gain) rampParam(record.gain.gain, 0, SEEK_FADE);
    seekTimers.push(window.setTimeout(function () {
      if (seekStage !== 1 || token !== swipeSeq) return;
      try {
        record.el.currentTime = target;
        record.el.playbackRate = 1;
      } catch (_) {}
      if (resume && record.el.paused) {
        var attempt;
        try { attempt = record.el.play(); } catch (_) { attempt = null; }
        Promise.resolve(attempt).then(function () {
          record.live = true;
          if (record.gain) rampParam(record.gain.gain, voiceTarget(record), SEEK_FADE);
          startSync();
        }, function (error) {
          playFailure(record, error);
        });
      }
      seekStage = 2;
      seekTimers.push(window.setTimeout(function () {
        if (seekStage !== 2) return;
        seekStage = 0;
        seekCooldown = now() + SYNC_COOLDOWN_MS / 1000;
        if (record.live && record.gain) rampParam(record.gain.gain, voiceTarget(record), SEEK_FADE);
      }, SEEK_FADE * 1000 + 40));
    }, SEEK_FADE * 1000 + SEEK_LEAD_MS));
  }

  /* A hold slows the picture to 0.45×, so the score is deliberately allowed to
     keep its own time; the offset is absorbed on release instead of rewinding
     the music under the user's finger. */
  function absorbHold() {
    var record = currentStory();
    if (!record) return;
    var time = videoTime();
    sceneStartedAt = now();
    if (time === null) return;
    var expected = storyTarget(activeScene);
    var actual = Number(record.el.currentTime) || 0;
    syncOffset = clamp(syncOffset + actual - expected, -SYNC_OFFSET_LIMIT, SYNC_OFFSET_LIMIT);
    videoRef.scene = activeScene;
    videoRef.base = time;
    videoRef.last = time;
    videoRef.extra = 0;
  }

  function alignStory(record, scene, seekAllowed) {
    var target = storyTarget(scene);
    var duration = Number(record.el.duration);
    if (isFinite(duration) && duration > 1) target = Math.min(target, duration - 0.25);
    target = Math.max(0, target);
    var current = Number(record.el.currentTime) || 0;
    var windowStart = (scene - 1) * SCENE_SECONDS + syncOffset;
    var inWindow = current >= windowStart - 0.6 && current <= windowStart + SCENE_SECONDS + 1.6;
    if (seekAllowed && !inWindow) {
      try { record.el.currentTime = target; } catch (_) {}
    }
    try { record.el.playbackRate = 1; } catch (_) {}
    videoRef.scene = scene;
    videoRef.last = videoRef.base === null ? 0 : videoRef.base;
    videoRef.extra = 0;
    sceneStartedAt = now();
  }

  function voiceFor(layer, key) {
    if (!ctx || !key) return null;
    if (layer !== 'music' && !ENABLE_AMBIENCE) return null;
    var store = layer === 'music' ? musicVoices : ambVoices;
    if (store[key]) return store[key];
    var spec = (layer === 'music' ? MUSIC : AMB)[key];
    if (!spec) return null;
    var el = createElement();
    if (!el) return null;
    var root = layer === 'music' ? MUSIC_ROOT : AMB_ROOT;
    var record = {
      layer: layer,
      key: key,
      el: el,
      node: null,
      gain: null,
      direct: false,
      live: false,
      failed: false,
      retries: 0,
      healthy: 0,
      timer: 0,
      starting: false,
      pendingScene: 0,
      master: Boolean(spec.master),
      stream: Boolean(spec.stream),
      url: root + spec.file + '.' + FORMAT
    };
    el.crossOrigin = 'anonymous';
    el.preload = layer === 'music' ? 'metadata' : 'none';
    el.loop = !spec.master && !spec.stream;
    el.volume = 1;
    try {
      record.node = ctx.createMediaElementSource(el);
      record.gain = ctx.createGain();
      record.gain.gain.value = 0;
      record.gain.__voice = key;
      record.gain.__layer = layer;
      record.node.connect(record.gain);
      record.gain.connect(layer === 'music' ? musicBus : ambBus);
    } catch (_) {
      record.failed = true;
      try { el.muted = true; } catch (__) {}
    }
    el.addEventListener('error', function () { retryVoice(record); });
    el.addEventListener('ended', function () { onVoiceEnded(record); });
    store[key] = record;
    try { el.src = record.url; } catch (_) { record.failed = true; }
    return record;
  }

  function retryVoice(record) {
    if (!record || record.failed) return;
    if (record.retries >= 1) {
      record.failed = true;
      record.live = false;
      record.starting = false;
      noteVoiceFailure(record);
      return;
    }
    record.retries += 1;
    try {
      var offset = record.el.currentTime || 0;
      record.el.addEventListener('loadedmetadata', function restore() {
        if (record.live && offset < record.el.duration) record.el.currentTime = offset;
      });
      record.el.src = record.url;
      if (typeof record.el.load === 'function') record.el.load();
      if (record.live) {
        var attempt = record.el.play();
        if (attempt && typeof attempt.catch === 'function') {
          attempt.catch(function (error) { playFailure(record, error); });
        }
      }
    } catch (_) {
      record.failed = true;
      record.starting = false;
      noteVoiceFailure(record);
    }
  }

  /* play() is a promise: a refused gesture is remembered and retried from the
     next real tap instead of being swallowed, and any other failure is a media
     error that gets the single bounded reload. */
  function playFailure(record, error) {
    if (record) record.starting = false;
    var name = error && error.name;
    if (name === 'NotAllowedError') {
      gestureNeeded = true;
      if (activeScene) pendingScene = activeScene;
      if (record && record.gain) rampParam(record.gain.gain, 0, 0.12);
      return false;
    }
    /* A pause or a new load aborts play(); that is not a media failure. */
    if (name === 'AbortError') return false;
    retryVoice(record);
    return false;
  }

  function scheduleVoicePause(record, seconds) {
    if (!record) return;
    window.clearTimeout(record.timer);
    record.timer = window.setTimeout(function () {
      record.timer = 0;
      if (record.live) return;
      try { record.el.pause(); } catch (_) {}
      /* A take that is leaving keeps no download budget: only the take on air
         stays at preload="auto". */
      if (record.stream) {
        try { record.el.preload = 'metadata'; } catch (_) {}
      }
    }, Math.max(0, Number(seconds) || 0) * 1000 + 120);
  }

  function startVoice(record, fade) {
    if (!record || record.failed) return false;
    window.clearTimeout(record.timer);
    record.timer = 0;
    record.live = true;
    try {
      record.el.preload = 'auto';
      var attempt = record.el.play();
      if (attempt && typeof attempt.catch === 'function') {
        attempt.catch(function (error) { playFailure(record, error); });
      }
    } catch (_) {
      return false;
    }
    var target = voiceTarget(record);
    if (record.gain) rampParam(record.gain.gain, target, fade || (record.master ? MASTER_IN : MUSIC_IN));
    bridge(record);
    return true;
  }

  function fadeVoice(record, seconds) {
    if (!record) return;
    var fade = Math.max(0.02, Number(seconds) || (record.master ? MASTER_OUT : MUSIC_OUT));
    record.live = false;
    if (record.gain) rampParam(record.gain.gain, 0, fade);
    else if (record.direct) {
      try { record.el.volume = 0; } catch (_) {}
    }
    scheduleVoicePause(record, fade);
  }

  function onVoiceEnded(record) {
    if (!record || record.key !== musicKey) return;
    if (stopped || muted || uiPaused || hidden()) return;
    /* A Fate stream take plays once. When it really ends, the next random take
       dissolves in over ARCHETYPE_CROSSFADE; nothing else moves the stream. */
    if (record.layer === 'music' && !record.master && activeRoute === 'fate' &&
        fatePoolKey(record.key)) {
      record.live = false;
      advanceFateTrack(record.key);
      return;
    }
    if (!record.master) return;
    /* The master is not an element loop: when the 140 s take reaches its own
       5 s tail, the score returns to the current frame with the sought fade, so
       a long stay on the last page is never left in silence. A seek that is
       already fading is dropped first, otherwise the restart would be skipped
       and the bed would stay silent. */
    record.live = false;
    cancelSeek(false);
    seekTo(record, storyTarget(Math.max(1, activeScene)), true);
  }

  /* One bounded reload per failure, but a take that stays healthy for four
     seconds earns a fresh budget for a later transient error. */
  function markHealthy(record) {
    if (!record) return;
    window.clearTimeout(record.healthy);
    record.healthy = window.setTimeout(function () {
      record.healthy = 0;
      record.retries = 0;
    }, 4000);
  }

  function startStory(record, token) {
    window.clearTimeout(record.timer);
    record.timer = 0;
    record.el.preload = 'auto';
    var settled = false;
    var busy = function () {
      return token !== musicRequest || stopped || muted || uiPaused || hidden() || hiddenPause;
    };
    function finish() {
      settled = true;
      record.starting = false;
      window.clearTimeout(record.timer);
      record.timer = 0;
      record.el.removeEventListener('loadedmetadata', onReady);
      record.el.removeEventListener('canplay', onReady);
      record.el.removeEventListener('error', failed);
    }
    function failed(error) {
      if (settled) return;
      finish();
      record.pendingScene = 0;
      if (token !== musicRequest) return;
      playFailure(record, error);
    }
    function ready() {
      if (settled) return;
      if (Number(record.el.readyState) < 1) return;
      finish();
      if (busy()) return;
      var scene = record.pendingScene || activeScene;
      record.pendingScene = 0;
      alignStory(record, scene, true);
      var attempt;
      try {
        attempt = record.el.play();
      } catch (error) {
        playFailure(record, error);
        return;
      }
      Promise.resolve(attempt).then(function () {
        if (busy()) {
          if (!record.starting && !record.live) {
            try { record.el.pause(); } catch (_) {}
            if (record.gain) rampParam(record.gain.gain, 0, 0.1);
          }
          return;
        }
        record.live = true;
        record.failed = false;
        musicKey = record.key;
        if (record.gain) rampParam(record.gain.gain, voiceTarget(record), MASTER_IN);
        bridge(record);
        sceneStartedAt = now();
        markHealthy(record);
        fireChange();
        startSync();
      }, function (error) {
        playFailure(record, error);
      });
    }
    function onReady() {
      if (Number(record.el.readyState) >= 1) ready();
    }
    record.el.addEventListener('loadedmetadata', onReady);
    record.el.addEventListener('canplay', onReady);
    record.el.addEventListener('error', failed);
    record.timer = window.setTimeout(failed, 15000);
    onReady();
  }

  function needsStoryTrack(scene) {
    return activeRoute !== 'fate' && Boolean(musicKey) && musicFor(scene) !== musicKey;
  }

  function storyAudioReady(record) {
    if (!record || !record.el || record.failed) return false;
    var el = record.el;
    if (el.readyState >= 4) return true;
    if (el.readyState < 3) return false;
    var at = Number(el.currentTime) || 0;
    var remaining = Math.max(0, Number(el.duration) - at);
    try {
      for (var i = 0; i < el.buffered.length; i++) {
        if (el.buffered.start(i) <= at + 0.05 &&
            el.buffered.end(i) - at >= Math.min(2.5, isFinite(remaining) ? remaining : 2.5)) return true;
      }
    } catch (_) {}
    return false;
  }

  function storyTrackReady(scene) {
    return activeRoute !== 'fate' && storyAudioReady(musicVoices[musicFor(scene)]);
  }

  function startTheme(record, previous, token, fade) {
    var crossfade = Math.max(0, Number(fade) || 0) || MUSIC_IN;
    window.clearTimeout(record.timer);
    record.timer = 0;
    record.el.preload = 'auto';
    var settled = false;
    var busy = function () {
      return token !== musicRequest || stopped || muted || uiPaused || hidden() || hiddenPause ||
        (activeRoute !== 'fate' && musicFor(activeScene) !== record.key);
    };
    function finish() {
      settled = true;
      record.starting = false;
      window.clearTimeout(record.timer);
      record.timer = 0;
      record.el.removeEventListener('loadedmetadata', onReady);
      record.el.removeEventListener('canplay', onReady);
      record.el.removeEventListener('canplaythrough', onReady);
      record.el.removeEventListener('progress', onReady);
      record.el.removeEventListener('error', failed);
    }
    function failed(error) {
      if (settled) return;
      finish();
      record.pendingScene = 0;
      if (token !== musicRequest) return;
      if (busy() && record !== previous && musicKey !== record.key) fadeVoice(record, 0.05);
      playFailure(record, error);
    }
    function ready() {
      if (settled) return;
      if (activeRoute !== 'fate' && previous && previous !== record) {
        if (!storyAudioReady(record)) return;
      } else if (Number(record.el.readyState) < 1) return;
      finish();
      if (busy()) return;
      var attempt;
      try {
        attempt = record.el.play();
      } catch (error) {
        playFailure(record, error);
        return;
      }
      Promise.resolve(attempt).then(function () {
        if (busy()) {
          if (musicKey !== record.key && musicFor(activeScene) !== record.key) fadeVoice(record, 0.05);
          return;
        }
        record.live = true;
        musicKey = record.key;
        rampParam(record.gain.gain, voiceTarget(record), crossfade);
        if (previous && previous !== record) fadeVoice(previous, crossfade);
        markHealthy(record);
        fireChange();
      }, function (error) {
        playFailure(record, error);
      });
    }
    function onReady() {
      if (Number(record.el.readyState) >= 1) ready();
    }
    record.el.addEventListener('loadedmetadata', onReady);
    record.el.addEventListener('canplay', onReady);
    record.el.addEventListener('canplaythrough', onReady);
    record.el.addEventListener('progress', onReady);
    record.el.addEventListener('error', failed);
    record.timer = window.setTimeout(failed, 15000);
    onReady();
  }

  function setMusic(key, fade) {
    if (!ctx || !MUSIC[key]) return false;
    var record = voiceFor('music', key);
    if (!record || record.failed) return false;
    var previous = musicVoices[musicKey];
    var scene = activeScene;
    if (record === previous && record.live && !record.el.paused) {
      /* The same take never restarts. A retained 140 s master also needs its
         clock re-anchored and its hybrid loop resumed; a story episode is a
         native loop and must not be seeked or rate-shifted here at all. */
      if (record.master) {
        sceneStartedAt = now();
        if (Number(record.el.playbackRate) !== 1) setRate(record, 1);
        startSync();
      }
      return true;
    }
    if (record.starting) {
      /* A newer swipe owns this element; one load finishes for the latest
         frame instead of a queue of stale requests. */
      record.pendingScene = scene;
      return true;
    }
    var token = ++musicRequest;
    record.starting = true;
    record.pendingScene = scene;
    if (record.master) startStory(record, token);
    else startTheme(record, previous, token, fade);
    return true;
  }

  function clearAmbSwap() {
    window.clearTimeout(ambSwapTimer);
    ambSwapTimer = 0;
    ambSwapToken += 1;
  }

  function setAmbience(spec) {
    if (!ctx) return false;
    if (!ENABLE_AMBIENCE) return false;
    if (rawFateSilence()) return false;
    var next = ambList(spec);
    if (!next.length) return false;
    if (sameAmb(next)) {
      ambKeys = next;
      if (ambSwapTimer) return true;
      for (var n = 0; n < next.length; n += 1) {
        var held = ambVoices[next[n]];
        if (held && !held.failed && (!held.live || held.el.paused)) startVoice(held, RESUME_FADE);
      }
      return true;
    }
    var previous = ambKeys.slice();
    ambKeys = next;
    rampParam(ambBus.gain, AMB_BUS * ambTrim(next.length), AMB_IN);
    if (isHandheld()) {
      window.clearTimeout(ambSwapTimer);
      var token = ++ambSwapToken;
      var leaving = false;
      var p;
      for (p = 0; p < previous.length; p += 1) {
        if (next.indexOf(previous[p]) === -1) {
          fadeVoice(ambVoices[previous[p]], AMB_OUT);
          leaving = true;
        }
      }
      for (var m = 0; m < next.length; m += 1) voiceFor('amb', next[m]);
      function startMobileAmbience() {
        ambSwapTimer = 0;
        if (token !== ambSwapToken) return;
        if (!ctx || stopped || muted || uiPaused || hidden() || hiddenPause || rawFateSilence()) return;
        for (var k = 0; k < ambKeys.length; k += 1) {
          var voice = ambVoices[ambKeys[k]];
          if (voice && !voice.failed && !voice.live) startVoice(voice, AMB_IN);
        }
      }
      if (leaving) ambSwapTimer = window.setTimeout(startMobileAmbience, Math.round(AMB_OUT * 1000) + 150);
      else startMobileAmbience();
      fireChange();
      return true;
    }
    for (var i = 0; i < next.length; i += 1) {
      if (previous.indexOf(next[i]) !== -1) continue;
      var record = voiceFor('amb', next[i]);
      if (record) startVoice(record, AMB_IN);
    }
    /* A bed that also belongs to the new block keeps running; only the beds
       that really leave are faded, so "wind" becomes "wind+rain" seamlessly. */
    for (var p2 = 0; p2 < previous.length; p2 += 1) {
      if (next.indexOf(previous[p2]) === -1) fadeVoice(ambVoices[previous[p2]], AMB_OUT);
    }
    fireChange();
    return true;
  }

  /* The ambience waits for the frame: 800 ms after the music starts, and again
     while the video is still buffering, because the picture owns the bandwidth. */
  function scheduleAmbience(scene, delay, attempts) {
    if (!ENABLE_AMBIENCE) return;
    if (rawFateSilence()) return;
    window.clearTimeout(ambienceTimer);
    ambienceTimer = window.setTimeout(function () {
      ambienceTimer = 0;
      if (stopped || muted || uiPaused || hidden() || hiddenPause || activeScene !== scene) return;
      if (videoBuffering() && attempts < AMB_RETRIES) {
        scheduleAmbience(scene, AMB_RETRY_MS, attempts + 1);
        return;
      }
      var spec = ambFor(scene);
      if (spec) setAmbience(spec);
      else stopAmbience(AMB_OUT);
    }, delay);
  }

  function stopMusic(seconds) {
    var record = musicVoices[musicKey];
    if (record) fadeVoice(record, seconds || (record.master ? MASTER_OUT : MUSIC_OUT));
    musicKey = '';
  }

  function stopAmbience(seconds) {
    clearAmbSwap();
    var fade = seconds || AMB_OUT;
    for (var i = 0; i < ambKeys.length; i += 1) {
      var record = ambVoices[ambKeys[i]];
      if (record) fadeVoice(record, fade);
    }
    ambKeys = [];
    if (ambBus && ctx) rampParam(ambBus.gain, ambBusLevel(), fade);
  }

  /* Raw test mode closes the ambience bus for Fate outright: no bed is started
     and any bed still leaving a previous route is faded into silence. */
  function muteRawAmbience() {
    clearAmbSwap();
    window.clearTimeout(ambienceTimer);
    var changed = ambKeys.length > 0;
    for (var i = 0; i < ambKeys.length; i += 1) {
      var record = ambVoices[ambKeys[i]];
      if (record) fadeVoice(record, AMB_OUT);
    }
    ambKeys = [];
    if (ambBus && ctx) rampParam(ambBus.gain, 0, AMB_OUT);
    if (changed) fireChange();
  }

  function restoreAmbienceBus() {
    if (!ambBus || !ctx) return;
    rampParam(ambBus.gain, ENABLE_AMBIENCE ? AMB_BUS : 0, AMB_IN);
  }

  function eachVoice(fn) {
    var stores = [musicVoices, ambVoices];
    for (var s = 0; s < stores.length; s += 1) {
      for (var key in stores[s]) {
        if (has(stores[s], key)) fn(stores[s][key]);
      }
    }
  }

  function pauseLiveVoices(seconds) {
    eachVoice(function (record) {
      if (!record.live) {
        scheduleVoicePause(record, seconds);
        return;
      }
      record.live = false;
      if (record.gain) rampParam(record.gain.gain, 0, Math.max(0.02, seconds));
      scheduleVoicePause(record, seconds);
    });
  }

  function resumeLiveVoices() {
    eachVoice(function (record) {
      if (record.live || record.failed) return;
      if (record.key !== musicKey && ambKeys.indexOf(record.key) === -1) return;
      if (record.gain && envelopeValue(record.gain.gain, ctx ? ctx.currentTime : 0) > 0.001) return;
      startVoice(record, RESUME_FADE);
    });
  }

  function hardStop() {
    musicRequest += 1;
    swipeSeq += 1;
    stopSync();
    cancelSeek(false);
    lastMusicScene = 0;
    clearAmbSwap();
    window.clearTimeout(ambienceTimer);
    window.clearTimeout(masterTimer);
    stopped = true;
    pendingScene = 0;
    activeScene = 0;
    activeArchetype = '';
    pendingArchetype = '';
    musicKey = '';
    ambKeys = [];
    syncOffset = 0;
    depth = 1;
    videoRef.scene = 0;
    videoRef.base = null;
    videoRef.last = 0;
    videoRef.extra = 0;
    if (master && ctx) rampParam(master.gain, 0, HARD_STOP_FADE);
    if (ambBus && ctx) rampParam(ambBus.gain, ENABLE_AMBIENCE ? AMB_BUS : 0, HARD_STOP_FADE);
    eachVoice(function (record) {
      record.live = false;
      record.starting = false;
      record.pendingScene = 0;
      window.clearTimeout(record.healthy);
      record.healthy = 0;
      record.retries = 0;
      if (record.gain) rampParam(record.gain.gain, 0, HARD_STOP_FADE);
      scheduleVoicePause(record, HARD_STOP_FADE);
    });
  }

  function play(scene, archetype) {
    var number = Math.round(Number(scene) || 0);
    if (number < 1) return false;
    var nextArchetype = activeRoute === 'fate'
      ? (fateArchetypeKey(archetype) || pendingArchetype || activeArchetype || fateArchetype)
      : '';
    var key = musicFor(number, nextArchetype);
    if (!key) return false;
    if (muted) {
      pendingScene = number;
      pendingArchetype = nextArchetype;
      return false;
    }
    if (!ensureContext()) return false;
    if (!unlocked) unlock();
    /* A new swipe invalidates any seek that has not fired yet and takes the
       rate back to 1.0 before the new frame is measured. */
    swipeSeq += 1;
    cancelSeek();
    stopped = false;
    window.clearTimeout(masterTimer);
    if (videoRef.scene !== number) {
      /* The frame may enter its clip at an offset (the Stars finale opens at
         4.4 s); the scene clock starts from the position it really opened at. */
      var phase = videoPhase();
      videoRef.scene = number;
      videoRef.base = phase ? phase.time : null;
      videoRef.last = phase ? phase.time : 0;
      videoRef.extra = 0;
    }
    if (uiPaused || hidden()) {
      pendingScene = number;
      pendingArchetype = nextArchetype;
      return true;
    }
    if (ctx.state !== 'running') {
      pendingScene = number;
      pendingArchetype = nextArchetype;
      resumeContext();
      return true;
    }
    pendingScene = 0;
    pendingArchetype = '';
    activeScene = number;
    activeArchetype = nextArchetype;
    if (activeRoute === 'fate') commitFateArchetype(nextArchetype);
    rampMaster(MASTER_RAMP);
    /* On Fate a swipe never fades the score: the stream opens and changes only
       on its own ending (onVoiceEnded) or on a failure. */
    setMusic(key, MUSIC_IN);
    startSync();
    if (ENABLE_AMBIENCE) {
      if (rawFateSilence()) muteRawAmbience();
      else scheduleAmbience(number, AMB_DELAY_MS, 0);
    }
    return true;
  }

  function warm(scene, archetype, options) {
    if (muted || !unlocked || !ctx) return false;
    if (uiPaused || hidden() || stopped) return false;
    var number = Math.round(Number(scene) || 0);
    var nextArchetype = activeRoute === 'fate'
      ? (fateArchetypeKey(archetype) || activeArchetype || fateArchetype)
      : '';
    var key = musicFor(number, nextArchetype);
    if (!key) return false;
    /* A retained story master is already streaming; warming it would only
       compete with the video. A Fate stream key is the take that is already on
       air, so it is never re-announced behind itself. An episode may be prepared
       at metadata size; it is not started until its own frame block arrives. */
    if (storyKey(key)) return true;
    var record = voiceFor('music', key);
    if (record && record.el && !record.live) {
      // Only the story coordinator, after both video buffers are ready,
      // may request actual bytes rather than metadata.
      try { record.el.preload = activeRoute !== 'fate' && options && options.storyBuffered ? 'auto' : 'metadata'; } catch (_) {}
    }
    return true;
  }

  function position() {
    var record = musicVoices[musicKey];
    if (!record) return 0;
    var value = Number(record.el.currentTime) || 0;
    return isFinite(value) ? value : 0;
  }

  function pauseAudio() {
    if (uiPaused) return;
    uiPaused = true;
    cancelSeek();
    stopSync();
    if (activeScene && !stopped) {
      pendingScene = activeScene;
      pendingArchetype = activeArchetype;
    }
    rampParam(master && master.gain, 0, PAUSE_FADE);
    pauseLiveVoices(PAUSE_FADE);
  }

  function resumeAudio() {
    uiPaused = false;
    if (!ctx || !unlocked) {
      unlock();
      return;
    }
    if (ctx.state !== 'running') {
      resumeContext();
      return;
    }
    if (muted || stopped) return;
    if (activeScene && !musicKey) {
      /* A start that was dropped while the tab was hidden or the route was
         changing is recovered here instead of leaving the bed silent. */
      play(activeScene);
      return;
    }
    if (pendingScene && !currentStory()) {
      var scene = pendingScene;
      pendingScene = 0;
      play(scene);
      return;
    }
    pendingScene = 0;
    pendingArchetype = '';
    rampMaster(RESUME_FADE);
    resumeLiveVoices();
    startSync();
  }

  function setPaused(value) {
    if (value) pauseAudio();
    else resumeAudio();
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (!muted) {
      /* Unmuting always restores the context; the next explicit frame brings
         the bed back. */
      if (ctx) resumeContext();
      else unlock();
      return;
    }
    gestureNeeded = false;
    musicRequest += 1;
    swipeSeq += 1;
    stopSync();
    cancelSeek(false);
    clearAmbSwap();
    window.clearTimeout(ambienceTimer);
    /* Muting forgets the frame on purpose: the app brings the bed back with an
       explicit play() on the next frame after unmute, never by itself. */
    pendingScene = 0;
    activeScene = 0;
    rampParam(master && master.gain, 0, 0.35);
    pauseLiveVoices(0.35);
    musicKey = '';
    ambKeys = [];
    resetFateStream();
    fireChange();
  }

  function setHold(value) {
    var next = Boolean(value);
    if (hold === next) return;
    hold = next;
    if (hold) cancelSeek();
    else absorbHold();
    rampMaster(HOLD_RAMP);
  }

  function setDepth(value) {
    var wanted = Number(value);
    if (!isFinite(wanted) || wanted <= 0) wanted = 1;
    depth = clamp(wanted, 0.2, 1);
    rampMaster(MASTER_RAMP);
  }

  function stop(seconds) {
    var fade = Math.max(0.1, Number(seconds) || STOP_FADE);
    stopped = true;
    musicRequest += 1;
    swipeSeq += 1;
    stopSync();
    cancelSeek(false);
    clearAmbSwap();
    window.clearTimeout(ambienceTimer);
    lastMusicScene = 0;
    pendingScene = 0;
    activeScene = 0;
    activeArchetype = '';
    pendingArchetype = '';
    resetFateStream();
    syncOffset = 0;
    depth = 1;
    videoRef.scene = 0;
    videoRef.base = null;
    videoRef.last = 0;
    videoRef.extra = 0;
    /* The master bus carries the closing 4.2 s, the same span as the video
       curtain, so the master's own tail is never faded twice. */
    if (master && ctx) rampParam(master.gain, 0, fade);
    eachVoice(function (record) {
      window.clearTimeout(record.healthy);
      record.healthy = 0;
      record.retries = 0;
      if (record.gain) holdParam(record.gain.gain);
      record.live = false;
      record.starting = false;
      record.pendingScene = 0;
      scheduleVoicePause(record, fade);
    });
    musicKey = '';
    ambKeys = [];
    window.clearTimeout(masterTimer);
    masterTimer = window.setTimeout(function () {
      masterTimer = 0;
      if (!stopped || !master) return;
      setParam(master.gain, 0);
      eachVoice(function (record) {
        try { record.el.pause(); } catch (_) {}
        try { record.el.currentTime = 0; record.el.playbackRate = 1; } catch (_) {}
        if (record.gain) setParam(record.gain.gain, 0);
      });
    }, fade * 1000 + 120);
    fireChange();
  }

  function setRoute(route, options) {
    var next = route === 'stars' || route === 'fate' ? route : 'journey';
    var keepFade = Boolean(options && options.keepFade);
    var wasRawSilent = rawFateSilence();
    if (next !== activeRoute) {
      musicRequest += 1;
      swipeSeq += 1;
      stopSync();
      lastMusicScene = 0;
      syncOffset = 0;
      clearAmbSwap();
      window.clearTimeout(ambienceTimer);
      if (!keepFade) hardStop();
    }
    activeRoute = next;
    pendingScene = 0;
    activeScene = 0;
    activeArchetype = '';
    pendingArchetype = '';
    /* Every visit opens on a fresh random take, whatever the previous one was. */
    resetFateStream();
    if (next === 'fate') {
      fateArchetype = '';
      fateMusicKey = '';
      fateArchetypeRuns = { persona: 0, shadow: 0, anima_animus: 0, self: 0 };
    }
    if (!ENABLE_AMBIENCE || rawFateSilence()) muteRawAmbience();
    else if (wasRawSilent) restoreAmbienceBus();
    fireChange();
    return true;
  }

  function resumeContext() {
    if (!ctx) return;
    var attempt = null;
    try {
      attempt = ctx.resume();
    } catch (_) {
      attempt = null;
    }
    if (attempt && typeof attempt.then === 'function') {
      attempt.then(function () { activate(); }, function () { activate(); });
    } else {
      activate();
    }
  }

  function activate() {
    if (!ctx || !unlocked || muted || stopped || uiPaused || hidden()) return false;
    if (ctx.state !== 'running') return false;
    gestureNeeded = false;
    if (pendingScene) {
      var scene = pendingScene;
      pendingScene = 0;
      play(scene);
      return true;
    }
    var sounding = musicVoices[musicKey];
    if (sounding && sounding.live && sounding.el && !sounding.el.paused) {
      startSync();
      return true;
    }
    if (activeScene) play(activeScene);
    return true;
  }

  function unlock() {
    var context = ensureContext();
    if (!context) return false;
    unlocked = true;
    gestureNeeded = false;
    if (context.state === 'running') {
      activate();
      return true;
    }
    resumeContext();
    return true;
  }

  function onVisibility(event) {
    if (!ctx) return;
    if (hidden() || (event && event.type === 'pagehide')) {
      if (hiddenPause || uiPaused || stopped || muted) return;
      hiddenPause = true;
      cancelSeek();
      stopSync();
      rampParam(master && master.gain, 0, PAUSE_FADE);
      pauseLiveVoices(PAUSE_FADE);
      return;
    }
    if (!hiddenPause) return;
    hiddenPause = false;
    if (uiPaused || stopped || muted) return;
    if (ctx.state !== 'running') {
      resumeContext();
      return;
    }
    if (activeScene && !musicKey) {
      play(activeScene);
      return;
    }
    rampMaster(RESUME_FADE);
    resumeLiveVoices();
    startSync();
  }

  function snapshot() {
    var voices = [];
    eachVoice(function (record) {
      voices.push(record.key + (record.live ? ':live' : ':idle'));
    });
    var sync = syncState();
    return {
      route: activeRoute,
      scene: activeScene,
      archetype: activeArchetype,
      pending: pendingScene,
      music: musicKey,
      ambience: ambKeys.join('+'),
      playing: Boolean(musicKey) && Boolean(musicVoices[musicKey] && musicVoices[musicKey].live),
      offset: Math.round(position() * 1000) / 1000,
      format: FORMAT,
      level: Math.round(MUSIC_GAIN * 1000) / 1000,
      ambienceEnabled: ENABLE_AMBIENCE,
      ambienceLevel: ENABLE_AMBIENCE && !rawFateSilence() ? (Math.round(MUSIC_GAIN * AMB_BUS * 10000) / 10000) : 0,
      offsetDb: AMB_OFFSET_DB,
      ceilingDb: CEILING_DB,
      depth: depth,
      hold: hold,
      muted: muted,
      paused: uiPaused,
      stopped: stopped,
      master: sync.master,
      target: sync.target,
      drift: sync.drift,
      rate: sync.rate,
      seeking: sync.seeking,
      syncMode: sync.mode,
      gesture: gestureNeeded,
      voices: voices.sort()
    };
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (window.addEventListener) {
    window.addEventListener('pagehide', onVisibility);
    window.addEventListener('pageshow', onVisibility);
  }
})();
