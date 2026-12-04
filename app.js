/* Yoursanctuary — application shell. */
(function () {
  'use strict';

  var LOCK_MS = 2 * 60 * 60 * 1000;
  var STORY_PREVIEW = Boolean(window.location && /(?:^|[?&])story=14(?:&|$)/.test(window.location.search));
  var LOCK_KEY = STORY_PREVIEW ? 'sanctuary.story.door.until' : 'sanctuary.door.until';
  var LANG_KEY = 'sanctuary.lang';
  var MUTE_KEY = STORY_PREVIEW ? 'sanctuary.story.muted' : 'sanctuary.muted';
  var HOLD_DELAY_MS = 250;
  var SWIPE_MIN = 42;
  var ENTRY_SWIPE = -45;
  var MIST_CLEAR = 65;
  var PRESENCE_MIN = 940;
  var PRESENCE_MAX = 1780;
  var PRESENCE_DELTAS = [-3, -2, -1, 1, 2, 3, 4];
  var PRESENCE_MIN_DELAY = 6000;
  var PRESENCE_MAX_DELAY = 11000;
  var FAST_FRAME_MS = 1800;
  var DEEP_FADE_MS = 920;
  var THRESHOLD_MS = 2400;
  var TOTAL = 60;
  var STORY_TOTAL = 20;
  var STORY_CAPTIONS = {
    1: { ru: "За проёмом светлее.", en: "Beyond the opening, there is light." },
    2: { ru: "Я выхожу из-под камня.", en: "I step out from beneath the stone." },
    3: { ru: "Между деревьями есть тропа.", en: "A path runs between the trees." },
    4: { ru: "С каждым шагом её видно хуже.", en: "With each step, it grows harder to see." },
    5: { ru: "На расстоянии руки появляется просвет.", en: "An opening appears within reach." },
    6: { ru: "За ним туман всё ещё держится.", en: "The mist still hangs beyond it." },
    7: { ru: "Между ветвями проходит свет.", en: "Light slips between the branches." },
    8: { ru: "У воды в нём ещё есть тепло.", en: "Some of its warmth lingers by the water." },
    9: { ru: "Лес ненадолго становится светлее.", en: "For a moment, the forest grows brighter." },
    10: { ru: "Потом свет уходит за облака.", en: "Then the light slips behind the clouds." },
    11: { ru: "Лес проступает сквозь дымку.", en: "The forest shows through the haze." },
    12: { ru: "И снова теряет очертания.", en: "Then its outline fades again." },
    13: { ru: "На стекле остаются капли.", en: "Drops linger on the glass." },
    14: { ru: "За ними вода находит дорогу между камнями.", en: "Beyond them, water finds its way between the stones." },
    15: { ru: "Я иду дальше, даже когда тропу скрывает туман.", en: "I go on, even when the mist hides the path." },
    16: { ru: "В долине снова есть куда смотреть.", en: "In the valley, the view opens again." },
    17: { ru: "За скалами начинается море.", en: "Beyond the cliffs, the sea begins." },
    18: { ru: "С высоты видно, как оно доходит до берега.", en: "From above, I see it reach the shore." },
    19: { ru: "Вблизи волна закрывает весь горизонт.", en: "Up close, the wave covers the whole horizon." },
    20: { ru: "Вода идёт дальше.", en: "The water keeps going." }
  };
  var MIST_INDEX = STORY_PREVIEW ? 4 : 29;

  var STORY_TRANSITIONS = {
    '9-10': { fadeMs: 200, saturate: 0.88 },
    '16-17': { fadeMs: 320, brightness: 1, cropX: 50, cropY: 50 },
    '17-18': { fadeMs: 320, brightness: 1, cropX: 50, cropY: 50 },
    '19-20': { cut: true }
  };
  var STORY_SCENE_GRADES = { 10: 'saturate(0.88)' };

  var el = {};
  var state = {
    lang: 'en',
    gift: false,
    locked: false,
    lockUntil: 0,
    inside: false,
    finaleOpen: false,
    session: null,
    index: 0,
    mistIndex: 0,
    mistDone: false,
    storyActive: false,
    mistPending: false,
    frameReady: false,
    previewing: false,
    firstFrameReady: false,
    mistStartTimer: 0,
    holdStart: 0,
    holdTimer: 0,
    held: false,
    pointer: null,
    swipeTimes: [],
    sessionHash: 0,
    lastWheel: 0,
    audioTimer: 0,
    warmTimer: 0,
    finalePointer: null,
    frameStartedAt: 0,
    dwell: [],
    holds: 0,
    quickSwipes: 0,
    kind: 'even',
    completedAt: null,
    muted: false,
    paused: false,
    audioPending: null,
    pendingFrameError: null,
    cardUrl: '',
    lockTimer: 0,
    depth: 1,
    lastCyclePulse: 0,
    finaleNoteKey: '',
    presence: 0,
    presenceTimer: 0,
    presenceFadeTimer: 0,
    thresholdTimer: 0,
    entryTimer: 0,
    mistTimer: 0,
    mistWait: false,
    mistDueAt: 0,
    mistRemaining: 0,
    prickTimer: 0,
    swUpdatePending: false,
    swReloading: false
  };

  var I18N = {
    en: {
      brand: 'YOURSANCTUARY',
      subtitle: 'A JOURNEY BACK TO YOURSELF',
      prompt: 'TOUCH TO ENTER THE SANCTUARY',
      enter: 'ENTER',
      enterLabel: 'Enter the sanctuary',
      portalLabel: 'Touch to enter the sanctuary',
      presence: 'IN SILENCE NOW',
      stageAudioAria: 'Mute or unmute ambient sound',
      stageHold: 'Pause', stagePaused: 'Resume', sound: 'Sound',
      playbackControls: 'Playback controls', exitStage: 'Exit', home: 'Home', back: 'Back',
      journeyComplete: 'The journey is complete.', journeyEcho: 'The quiet stays with you.',
      saveMoment: 'Save this moment',
      motherThreshold: 'No path, no bounds. Only the depths.',
      gift: 'Give silence',
      giftLine: 'Someone passed you 3 minutes of silence.',
      giftNote: 'The door is open. The gift is already yours.',
      openNow: 'The door is open.',
      cardOpen: 'Open the session card',
      save: 'Save the card',
      lockKicker: 'The space is resting',
      lockHint: 'It will open by itself. Or swipe right to enter now.',
      giftShare: 'Three minutes of silence, from Yoursanctuary.',
      feedbackPrompt: 'If the stillness resonated — share a few words on Telegram'
    },
    ru: {
      brand: 'YOURSANCTUARY',
      subtitle: 'ПУТЕШЕСТВИЕ ОБРАТНО К СЕБЕ',
      prompt: 'КОСНИТЕСЬ, ЧТОБЫ ВОЙТИ',
      enter: 'ВОЙТИ',
      enterLabel: 'Войти в пространство',
      portalLabel: 'Коснитесь, чтобы войти в пространство',
      presence: 'СЕЙЧАС В ТИШИНЕ',
      stageAudioAria: 'Выключить или включить звук',
      stageHold: 'Пауза', stagePaused: 'Продолжить', sound: 'Звук',
      playbackControls: 'Управление воспроизведением', exitStage: 'Выход', home: 'На главный экран', back: 'Назад',
      journeyComplete: 'Путь завершён.', journeyEcho: 'Тишина остаётся с тобой.',
      saveMoment: 'Сохранить мгновение',
      motherThreshold: 'Там нет ни пути, ни границ. Только глубина.',
      gift: 'Подарить тишину',
      giftLine: 'Тебе передали 3 минуты тишины.',
      giftNote: 'Дверь открыта. Подарок уже твой.',
      openNow: 'Дверь открыта.',
      cardOpen: 'Открыть карточку сессии',
      save: 'Сохранить карточку',
      lockKicker: 'Пространство отдыхает',
      lockHint: 'Оно откроется само. Или свайпните вправо, чтобы войти сейчас.',
      giftShare: 'Три минуты тишины — от Yoursanctuary.',
      feedbackPrompt: 'Если тишина отозвалась — оставьте пару слов в Telegram'
    }
  };

  var FAUST_PART2_CAPTIONS = [
    { ru: 'В ночной тиши шумит старинный лес...', en: 'In nightly stillness rustles the ancient wood...', stages: ['shadow'], sounds: ['fog', 'rain'] },
    { ru: 'Земля в тумане спит, дыханье затая.', en: 'The earth sleeps veiled in mist, holding its breath.', stages: ['shadow', 'calm'], sounds: ['fog'] },
    { ru: 'В глубокой мгле рождается покой.', en: 'In deepest shadow, quietness is born.', stages: ['shadow', 'trickster_abyss'], sounds: ['fog'] },
    { ru: 'Сквозь сумрак ветвей проступает тайна.', en: 'Through twilight boughs an ancient secret stirs.', stages: ['shadow'], sounds: ['fog', 'rain'] },
    { ru: 'Всё преходящее — лишь только символ.', en: 'All things transitory are but a parable.', stages: ['calm', 'path'], sounds: ['space'] },
    { ru: 'Стремится поток, низвергаясь со скал...', en: 'The torrent plunges headlong down the crags...', stages: ['trickster_abyss'], sounds: ['water'] },
    { ru: 'В брызгах кипящих рождается радуга.', en: 'From seething spray the shifting rainbow rises.', stages: ['trickster_abyss'], sounds: ['water', 'rain'] },
    { ru: 'Вся жизнь наша — в этом цветном отраженье.', en: 'Our life is mirrored in that colored gleam.', stages: ['calm', 'path'], sounds: ['water', 'space'] },
    { ru: 'Стихия дышит мощью первозданной.', en: 'The elements breathe forth primeval might.', stages: ['trickster_abyss'], sounds: ['water', 'rain'] },
    { ru: 'Утихла буря; воздух чист и свеж.', en: 'The storm is hushed; the air is pure and cool.', stages: ['calm'], sounds: ['space', 'rain'] },
    { ru: 'Над гладью вод стелется утренний пар.', en: 'Above the glassy water drifts the morning mist.', stages: ['calm'], sounds: ['water', 'fog'] },
    { ru: 'Душа, как озеро, прозрачна и тиха.', en: 'The soul, like silent waters, lies serene.', stages: ['calm'], sounds: ['water'] },
    { ru: 'Лишь тот достоин жизни и свободы, кто каждый день за них идёт на бой.', en: 'He only earns his freedom and existence who daily conquers them anew.', stages: ['path'], sounds: ['road', 'space'], onlyStage: 'path' },
    { ru: 'Вперёд, к вершинам, где светлеет даль!', en: 'Onward to summits where the distance clears!', stages: ['path'], sounds: ['road', 'space'] },
    { ru: 'Сквозь пелену тумана виден берег.', en: 'Through veils of mist the further shore appears.', stages: ['calm', 'path'], sounds: ['fog', 'water'] },
    { ru: 'Спускайся вглубь — к истокам бытия.', en: 'Descend into the depths, to being’s source.', stages: ['trickster_abyss'], sounds: ['water', 'fog'] },
    { ru: 'В безмолвии веков хранится мудрость.', en: 'Within the silence of the ages wisdom dwells.', stages: ['shadow', 'calm'], sounds: ['fog', 'space'] },
    { ru: 'Камень и мох помнят начало времён.', en: 'Stone and moss remember the dawn of time.', stages: ['shadow', 'calm'], sounds: ['fog', 'road'] },
    { ru: 'Тёмные воды несут отражение звёзд.', en: 'Dark waters bear the quiet light of stars.', stages: ['trickster_abyss', 'calm'], sounds: ['water'] },
    { ru: 'Шагай бесшумно сквозь древнюю чащу.', en: 'Tread silently through the primeval grove.', stages: ['shadow'], sounds: ['fog', 'rain'] },
    { ru: 'Волна за волной — вечный пульс океана.', en: 'Wave upon wave — the ocean’s endless pulse.', stages: ['trickster_abyss'], sounds: ['water'] },
    { ru: 'Гранит стоит незыблемо в прибое.', en: 'The granite stands unshaken in the surf.', stages: ['trickster_abyss', 'path'], sounds: ['water'] },
    { ru: 'Бездна молчит, открывая простор.', en: 'The abyss is silent, opening vast expanse.', stages: ['trickster_abyss'], sounds: ['space', 'fog', 'water'] },
    { ru: 'Плывут облака, меняя очертанья.', en: 'Clouds drift above, reshaping every form.', stages: ['calm', 'path'], sounds: ['space'] },
    { ru: 'Серебряный свет разлился над рекой.', en: 'A silver radiance spreads across the stream.', stages: ['calm', 'path'], sounds: ['water'] },
    { ru: 'Здесь время замедляет свой бег.', en: 'Here time itself slows down its hurried course.', stages: ['calm'], sounds: ['fog', 'space'] },
    { ru: 'Пробуждается мир в тишине рассвета.', en: 'The world awakens in the hush of dawn.', stages: ['calm', 'path'], sounds: ['space'] },
    { ru: 'Хребет горный ведёт прямо к солнцу.', en: 'The mountain ridge leads straight into the sun.', stages: ['path'], sounds: ['road', 'space'] },
    { ru: 'Остановись, мгновенье! Ты прекрасно!', en: 'Stay awhile, moment! You are so fair!', stages: ['path', 'calm'], sounds: ['space'] },
    { ru: 'Недостижимое здесь обретает плоть.', en: 'The unattainable here turns into deed.', stages: ['path'], sounds: ['road'] }
  ];

  var STAGE_PHASE = {
    entry: 'shadow',
    shadow: 'shadow',
    abyss: 'trickster_abyss',
    threshold: 'trickster_abyss',
    awakening: 'calm',
    integration: 'calm',
    path: 'path',
    horizon: 'path'
  };

  function stagePhase(stage) {
    return STAGE_PHASE[String(stage || '')] || '';
  }

  function t(key) {
    var pack = I18N[state.lang] || I18N.en;
    return pack[key] || I18N.en[key] || '';
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function on(target, type, handler, options) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, handler, options || false);
  }

  function noop() {}

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function nowMs() {
    return Date.now();
  }

  function isStandalone() {
    try {
      if (window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia('(display-mode: fullscreen)').matches) return true;
      return navigator.standalone === true;
    } catch (_) {
      return false;
    }
  }

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (_) {}
  }

  function storageRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (_) {}
  }

  function pulse(pattern) {
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch (_) {}
    }
  }

  function readLanguage() {
    var saved = storageGet(LANG_KEY);
    if (saved === 'ru' || saved === 'en') return saved;
    return /^ru(?:-|$)/i.test(navigator.language || '') ? 'ru' : 'en';
  }

  function applyLanguage(lang) {
    state.lang = lang === 'ru' ? 'ru' : 'en';
    document.documentElement.lang = state.lang;
    renderLanguage();
  }

  function renderLanguage() {
    var pack = I18N[state.lang] || I18N.en;
    if (el.entryTitle) el.entryTitle.textContent = pack.brand;
    if (el.enterBtnLabel) el.enterBtnLabel.textContent = pack.enter || 'ENTER';
    if (el.enterBtn) el.enterBtn.setAttribute('aria-label', pack.enterLabel || pack.portalLabel);
    if (el.entryNote) {
      el.entryNote.textContent = state.gift ? pack.giftLine : '';
      el.entryNote.hidden = !state.gift;
    }
    applyMutedState();
    applyPausedState();
    if (el.finaleTitle) el.finaleTitle.textContent = pack.journeyComplete;
    if (el.stageExit) el.stageExit.textContent = pack.exitStage;
    if (el.stageControls) el.stageControls.setAttribute('aria-label', pack.playbackControls);
    if (el.finaleHome) el.finaleHome.textContent = pack.home;
    if (el.lightbox) el.lightbox.setAttribute('aria-label', pack.cardOpen);
    if (el.lightboxClose) el.lightboxClose.setAttribute('aria-label', pack.back);
    if (el.finaleEcho) el.finaleEcho.textContent = pack.journeyEcho;
    if (el.finaleFeedbackText) el.finaleFeedbackText.textContent = pack.feedbackPrompt;
    if (el.motherThreshold && el.motherThreshold.classList.contains('is-visible')) {
      el.motherThreshold.textContent = pack.motherThreshold;
    }
    if (el.giftBtn) el.giftBtn.textContent = pack.gift;
    if (el.lightboxGift) el.lightboxGift.textContent = pack.gift;
    if (el.cardButton) el.cardButton.textContent = pack.saveMoment;
    if (el.lightboxSave) el.lightboxSave.textContent = pack.save;
    if (el.finaleNote) {
      if (state.finaleNoteKey) el.finaleNote.textContent = t(state.finaleNoteKey);
    }
    if (el.lockKicker) el.lockKicker.textContent = pack.lockKicker;
    if (el.lockHint) el.lockHint.textContent = pack.lockHint;
    if (state.session && !state.finaleOpen && !state.storyActive) updateCaption(state.session.clips[state.index]);
    renderEntryFooter();
    updateLockText();
  }

  /* --------------------------------------------------------------- session */

  function currentClip() {
    if (!state.session || !state.session.clips) return null;
    return state.session.clips[state.index] || null;
  }

  var DEEP_STAGES = { entry: true, shadow: true, abyss: true, threshold: true };

  function isDeepShadowFrame(clip) {
    return Boolean(clip && DEEP_STAGES[clip.stage]);
  }

  function isViscousFrame(clip) {
    return Boolean(clip && DEEP_STAGES[clip.stage]);
  }

  function applyMutedState() {
    var pack = I18N[state.lang] || I18N.en;
    if (el.stageAudioBtn) {
      el.stageAudioBtn.classList.toggle('is-muted', state.muted);
      el.stageAudioBtn.textContent = pack.sound;
      el.stageAudioBtn.setAttribute('aria-pressed', state.muted ? 'false' : 'true');
      el.stageAudioBtn.setAttribute('aria-label', pack.stageAudioAria);
    }
  }

  function applyPausedState() {
    if (el.stage) el.stage.classList.toggle('is-paused', state.paused);
    if (el.stageAudioBtn) el.stageAudioBtn.classList.toggle('is-paused', state.paused);
    if (el.stageHoldHint) {
      el.stageHoldHint.textContent = state.paused ? t('stagePaused') : t('stageHold');
      el.stageHoldHint.setAttribute('aria-label', state.paused ? t('stagePaused') : t('stageHold'));
      el.stageHoldHint.classList.toggle('is-paused', state.paused);
      el.stageHoldHint.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
    }
  }

  function setPaused(value, options) {
    var next = Boolean(value);
    var opts = options || {};
    if (state.paused === next) {
      applyPausedState();
      return;
    }
    if (next && (!state.inside || state.finaleOpen)) {
      applyPausedState();
      return;
    }
    state.paused = next;
    if (next) {
      endHold(false);
      finishRainGlassGesture();
      pauseMistAdvance();
      window.clearTimeout(state.audioTimer);
      state.audioTimer = 0;
      window.SanctuaryPlayer.pause();
      if (window.SanctuaryAudio && window.SanctuaryAudio.setPaused) window.SanctuaryAudio.setPaused(true);
    } else {
      var pendingError = state.pendingFrameError;
      state.pendingFrameError = null;
      if (pendingError) {
        handleFrameError(pendingError);
        if (!state.muted && window.SanctuaryAudio && window.SanctuaryAudio.setPaused) {
          window.SanctuaryAudio.setPaused(false);
        }
      } else if (!opts.silent) {
        window.SanctuaryPlayer.resume();
        resumeMistAdvance();
        if (!state.muted && window.SanctuaryAudio && window.SanctuaryAudio.setPaused) {
          window.SanctuaryAudio.setPaused(false);
          if (state.audioPending) {
            startPendingAudio();
          } else {
            var clip = currentClip();
            if (clip && !window.SanctuaryAudio.current()) {
              window.SanctuaryAudio.play(state.index + 1);
            }
          }
        }
      }
    }
    applyPausedState();
    showStageControls();
  }

  function toggleStagePause() {
    if (!state.inside || state.finaleOpen) return;
    setPaused(!state.paused);
    pulse(5);
    track('stage_pause', { paused: state.paused });
  }

  function toggleMute() {
    state.muted = !state.muted;
    storageSet(MUTE_KEY, state.muted ? '1' : '0');
    applyMutedState();
    var clip = currentClip();
    state.audioPending = null;
    window.clearTimeout(state.audioTimer);
    state.audioTimer = 0;
    if (window.SanctuaryAudio && window.SanctuaryAudio.setMuted) {
      window.SanctuaryAudio.setMuted(state.muted);
    }
    if (state.muted) {
      if (window.SanctuaryAudio && !window.SanctuaryAudio.setMuted) {
        window.SanctuaryAudio.stop(0.35);
      }
    } else if (clip && state.inside && !state.paused && !document.hidden) {
      if (window.SanctuaryAudio) {
        window.SanctuaryAudio.unlock();
        window.SanctuaryAudio.play(state.index + 1);
      }
    } else if (!state.muted && clip && state.inside) {
      state.audioPending = {
        scene: state.index + 1
      };
    }
    pulse(5);
    track('audio_toggle', { muted: state.muted });
  }

  function presenceCount() {
    var now = new Date();
    var hours = now.getHours() + now.getMinutes() / 60;
    var wave = Math.cos(((hours - 21.5) / 24) * Math.PI * 2);
    var day = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
    var drift = ((now.getFullYear() * 31 + day * 17) % 61) - 30;
    return Math.round(clamp(1310 + wave * 255 + drift, PRESENCE_MIN, PRESENCE_MAX));
  }

  function formatPresence(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, state.lang === 'ru' ? '\u00A0' : ',');
  }

  function renderEntryFooter() {
    if (!el.entryFooter) return;
    var pack = I18N[state.lang] || I18N.en;
    if (!state.presence) state.presence = presenceCount();
    el.entryFooter.textContent = pack.presence + ' • ';
    var count = document.createElement('span');
    count.className = 'entry-footer-count';
    count.textContent = formatPresence(state.presence);
    el.entryFooter.appendChild(count);
    el.entryFooterCount = count;
  }

  function pulsePresenceCount() {
    var count = el.entryFooterCount;
    if (!count) return;
    count.classList.remove('is-live');
    void count.offsetWidth;
    count.classList.add('is-live');
    window.clearTimeout(state.presenceFadeTimer);
    state.presenceFadeTimer = window.setTimeout(function () {
      if (count) count.classList.remove('is-live');
    }, 520);
  }

  function schedulePresence() {
    window.clearTimeout(state.presenceTimer);
    state.presenceTimer = 0;
    if (state.inside || state.finaleOpen || document.hidden) return;
    var span = PRESENCE_MAX_DELAY - PRESENCE_MIN_DELAY + 1;
    var delay = PRESENCE_MIN_DELAY + Math.floor(Math.random() * span);
    state.presenceTimer = window.setTimeout(presenceTick, delay);
  }

  function presenceTick() {
    state.presenceTimer = 0;
    if (state.inside || state.finaleOpen || document.hidden) return;
    var delta = PRESENCE_DELTAS[Math.floor(Math.random() * PRESENCE_DELTAS.length)];
    var next = (state.presence || presenceCount()) + Number(delta);
    state.presence = Math.round(clamp(next, PRESENCE_MIN, PRESENCE_MAX));
    if (el.entryFooterCount) {
      el.entryFooterCount.textContent = formatPresence(state.presence);
      pulsePresenceCount();
    }
    schedulePresence();
  }

  function startPresence() {
    if (!state.presence) state.presence = presenceCount();
    renderEntryFooter();
    schedulePresence();
  }

  function stopPresence() {
    window.clearTimeout(state.presenceTimer);
    state.presenceTimer = 0;
  }

  /* --------------------------------------------------------- runtime guards */

  function clearFrameTimers() {
    window.clearTimeout(state.audioTimer);
    window.clearTimeout(state.warmTimer);
    window.clearTimeout(state.prickTimer);
    window.clearTimeout(state.mistStartTimer);
    state.audioTimer = 0;
    state.warmTimer = 0;
    state.prickTimer = 0;
    state.mistStartTimer = 0;
  }

  function cancelMistAdvance() {
    window.clearTimeout(state.mistTimer);
    state.mistTimer = 0;
    state.mistWait = false;
    state.mistDueAt = 0;
    state.mistRemaining = 0;
  }

  function pauseMistAdvance() {
    if (!state.mistTimer || !state.mistWait) return;
    state.mistRemaining = Math.max(0, state.mistDueAt - nowMs());
    window.clearTimeout(state.mistTimer);
    state.mistTimer = 0;
  }

  function resumeMistAdvance() {
    if (!state.mistWait || state.mistTimer) return;
    scheduleMistAdvance(state.mistRemaining);
  }

  function scheduleMistAdvance(delay) {
    window.clearTimeout(state.mistTimer);
    var wait = Math.max(0, Number(delay) || 0);
    state.mistWait = true;
    state.mistRemaining = wait;
    state.mistDueAt = nowMs() + wait;
    state.mistTimer = 0;
    if (document.hidden) return;
    state.mistTimer = window.setTimeout(function () {
      state.mistTimer = 0;
      state.mistWait = false;
      state.mistRemaining = 0;
      state.mistDueAt = 0;
      if (!state.inside || state.finaleOpen) return;
      if (!state.session || state.index !== state.mistIndex) return;
      state.storyActive = false;
      if (el.stage) el.stage.classList.remove('is-story-active');
      cyclePulse();
      nextFrame({ fadeMs: 950 });
    }, wait);
  }

  function mistActive() {
    return Boolean(window.SanctuaryMist && typeof window.SanctuaryMist.isActive === 'function' && window.SanctuaryMist.isActive());
  }

  function suspendRuntime() {
    endHold(false);
    finishRainGlassGesture();
    state.pointer = null;
    window.clearTimeout(state.audioTimer);
    window.clearTimeout(state.warmTimer);
    state.audioTimer = 0;
    state.warmTimer = 0;
    pauseMistAdvance();
    stopPresence();
  }

  function resumeRuntime() {
    if (document.hidden) return;
    if (state.inside && !state.finaleOpen && !state.paused && !state.muted) {
      if (state.audioPending) {
        startPendingAudio();
      } else {
        var clip = currentClip();
        if (clip && window.SanctuaryAudio && !window.SanctuaryAudio.current()) {
          window.SanctuaryAudio.play(state.index + 1);
        }
      }
    }
    resumeMistAdvance();
    maybeStartMist();
    if (!state.inside && !state.finaleOpen) startPresence();
    maybeReloadForUpdate();
  }

  function maybeReloadForUpdate() {
    if (!state.swUpdatePending || state.swReloading) return;
    if (state.inside || state.finaleOpen || document.hidden) return;
    state.swUpdatePending = false;
    state.swReloading = true;
    window.location.reload();
  }

  /* --------------------------------------------------------------- session */

  function buildSession() {
    var list = STORY_PREVIEW ? window.VIDEOS_STORYBOARD : window.VIDEOS_UNIFIED;
    if (!list || !list.length) return [];
    var clips = [];
    for (var i = 0; i < list.length && clips.length < TOTAL; i += 1) {
      var clip = list[i];
      if (clip && clip.url) clips.push(clip);
    }
    if (!clips.length) return [];
    state.mistIndex = clips.length > MIST_INDEX ? MIST_INDEX : -1;
    return clips;
  }

  function startSession() {
    hideStageControls();
    var clips = state.session && state.session.clips ? state.session.clips : buildSession();
    if (!clips.length) return false;
    clearFrameTimers();
    cancelMistAdvance();
    window.clearTimeout(state.entryTimer);
    state.entryTimer = 0;
    state.previewing = false;
    state.session = { clips: clips };
    state.index = 0;
    state.mistDone = false;
    state.storyActive = false;
    state.mistPending = false;
    state.frameReady = false;
    state.pendingFrameError = null;
    state.inside = true;
    state.finaleOpen = false;
    state.dwell = [];
    state.holds = 0;
    state.quickSwipes = 0;
    state.swipeTimes = [];
    state.completedAt = null;
    state.sessionHash = 0;
    state.frameStartedAt = nowMs();
    state.paused = false;
    state.pointer = null;
    state.held = false;
    state.lastWheel = 0;
    applyPausedState();
    hideMotherThreshold();
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active');
    stopPresence();

    document.body.classList.remove('is-first-frame');
    document.body.classList.add('is-inside');
    if (el.entry) {
      el.entry.classList.add('is-leaving');
      state.entryTimer = window.setTimeout(function () {
        state.entryTimer = 0;
        if (el.entry && state.inside) el.entry.hidden = true;
      }, 260);
    }
    window.SanctuaryPlayer.init();
    window.SanctuaryPlayer.warm(clips[0]);
    if (window.SanctuaryAudio) {
      window.SanctuaryAudio.unlock();
      if (window.SanctuaryAudio.setPaused) window.SanctuaryAudio.setPaused(false);
      window.SanctuaryAudio.warm(1);
    }
    showFrame(0, { fadeMs: 520, silent: true });
    track('session_start', { scenes: clips.length });
    return true;
  }

  function startPendingAudio(clip) {
    if (clip && clip !== currentClip()) return;
    window.clearTimeout(state.audioTimer);
    state.audioTimer = 0;
    if (state.paused || document.hidden) return;
    var task = state.audioPending;
    if (!task) return;
    state.audioPending = null;
    if (state.muted) return;
    if (window.SanctuaryAudio) window.SanctuaryAudio.play(task.scene);
  }

  function warmFollowingFrame() {
    if (!state.inside || state.paused || state.finaleOpen || !state.session || document.hidden) return;
    var following = state.session.clips[state.index + 1];
    if (!following) return;
    var player = window.SanctuaryPlayer;
    var active = player && typeof player.active === 'function' ? player.active() : null;
    if (!active || active.readyState < 2) return;
    if (window.SanctuaryAudio && typeof window.SanctuaryAudio.warm === 'function') {
      window.SanctuaryAudio.warm(state.index + 2);
    }
  }

  function handleFrameReady(clip) {
    if (!clip || clip !== currentClip()) return;
    if (!state.inside) {
      if (!state.previewing) return;
      state.firstFrameReady = true;
      return;
    }
    state.frameReady = true;
    if (STORY_PREVIEW && clip.effect === 'rain-glass') startRainGlass(clip);
    if (STORY_PREVIEW && !state.mistPending) updateCaption(clip, state.index);
    if (!state.mistPending || state.mistDone) return;
    window.clearTimeout(state.mistStartTimer);
    state.mistStartTimer = window.setTimeout(function () {
      state.mistStartTimer = 0;
      maybeStartMist();
    }, 0);
  }

  function maybeStartMist() {
    if (!state.mistPending) return;
    if (!state.inside || state.finaleOpen || state.paused || document.hidden) return;
    if (!state.session || state.index !== state.mistIndex || state.mistDone) return;
    if (!state.frameReady) return;
    if (mistActive()) {
      state.mistPending = false;
      return;
    }
    state.mistPending = false;
    if (!window.SanctuaryMist) {
      updateCaption(currentClip(), state.index);
      return;
    }
    startMist();
  }

  function handleFrameError(clip) {
    if (!state.inside || state.finaleOpen) return;
    if (!clip || clip !== currentClip()) return;
    if (rainGlassPending || rainGlass) {
      stopRainGlass();
      updateCaption(clip, state.index);
    }
    if (state.paused) {
      state.pendingFrameError = clip;
      return;
    }
    if (state.storyActive || mistActive()) return;
    clearFrameTimers();
    state.audioPending = null;
    state.mistPending = false;
    state.frameReady = false;
    track('frame_error', { index: state.index + 1, scene: clip.id });
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(0.65);
    updateCaption(clip, state.index);
  }

  function prefersReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function storyTransition(from, to) {
    if (!STORY_PREVIEW) return null;
    if (prefersReducedMotion()) return { cut: true, fadeMs: 1 };
    var preset = STORY_TRANSITIONS[(from + 1) + '-' + (to + 1)];
    var grade = STORY_SCENE_GRADES[to + 1];
    if (!preset && !grade) return null;
    var transition = {
      fadeMs: preset && preset.fadeMs ? preset.fadeMs : 320,
      cut: Boolean(preset && preset.cut)
    };
    if (transition.cut) transition.fadeMs = 1;
    if (preset && preset.saturate !== undefined) {
      transition.filter = 'saturate(' + preset.saturate + ')';
    } else if (preset && preset.brightness !== undefined && preset.brightness !== 1) {
      transition.filter = 'brightness(' + preset.brightness + ')';
    } else if (grade) {
      transition.filter = grade;
    }
    if (preset && (preset.cropX !== undefined || preset.cropY !== undefined)) {
      transition.objectPosition = (preset.cropX === undefined ? 50 : preset.cropX)
        + '% ' + (preset.cropY === undefined ? 50 : preset.cropY) + '%';
    }
    return transition;
  }

  var rainGlassPending = false;
  var rainGlassFrame = 0;
  var rainGlassProgressTimer = 0;
  var rainGlass = null;

  function rainGlassLocked() {
    return rainGlass && (rainGlass.remaining > 0 || rainGlass.contact);
  }

  function collectGlassDrop(drop) {
    if (drop.collected) return false;
    drop.collected = true;
    rainGlass.remaining -= 1;
    rainGlass.lastCollected = nowMs();
    return true;
  }

  function addGlassTrail(x, y, toX, toY, radius) {
    var trails = rainGlass.trails;
    if (trails.length >= 72) trails.shift();
    trails.push({ x: x, y: y, toX: toX, toY: toY, radius: radius, at: nowMs() });
  }

  function showRainGlassProgress() {
    window.clearTimeout(rainGlassProgressTimer);
    rainGlass.progressVisible = true;
    updateCaption(currentClip(), state.index);
    if (rainGlass.remaining) {
      rainGlassProgressTimer = window.setTimeout(function () {
        rainGlassProgressTimer = 0;
        if (!rainGlass) return;
        rainGlass.progressVisible = false;
        updateCaption(currentClip(), state.index);
      }, 1100);
    }
    if (rainGlass.repaint) rainGlass.repaint();
  }

  function traceRainGlass(point) {
    if (!rainGlass || !point || state.paused) return;
    var bounds = el.rainGlass.getBoundingClientRect();
    var x = point.clientX - bounds.left;
    var y = point.clientY - bounds.top;
    var start = rainGlass.contact || { x: x, y: y };
    var dx = x - start.x;
    var dy = y - start.y;
    var lengthSquared = dx * dx + dy * dy;
    rainGlass.contact = { x: x, y: y, touchId: point.identifier };
    var merge = rainGlass.merge;
    var remaining = rainGlass.remaining;
    rainGlass.targets.forEach(function (drop) {
      var relativeX = drop.x * bounds.width - start.x;
      var relativeY = drop.y * bounds.height - start.y;
      var fraction = lengthSquared
        ? Math.max(0, Math.min(1, (relativeX * dx + relativeY * dy) / lengthSquared))
        : 0;
      if (Math.hypot(relativeX - fraction * dx, relativeY - fraction * dy) > drop.radius + 19 ||
          !collectGlassDrop(drop)) return;
      if (!merge) {
        merge = { x: drop.x, y: drop.y, radius: 0, angle: 0 };
        rainGlass.merge = merge;
      }
      // Preserve the visible area as droplets join, with a limit for readability.
      merge.radius = Math.min(25, Math.hypot(merge.radius, drop.radius));
    });
    if (merge && bounds.width && bounds.height) {
      var nextX = x / bounds.width;
      var nextY = y / bounds.height;
      var movedX = (nextX - merge.x) * bounds.width;
      var movedY = (nextY - merge.y) * bounds.height;
      if (Math.hypot(movedX, movedY) >= 3) {
        addGlassTrail(merge.x, merge.y, nextX, nextY, merge.radius);
        merge.angle = Math.atan2(movedY, movedX) - Math.PI / 2;
      }
      merge.x = nextX;
      merge.y = nextY;
    }
    if (rainGlass.remaining !== remaining) showRainGlassProgress();
    else if (merge && rainGlass.repaint) rainGlass.repaint();
  }

  function beginRainGlassGesture(point) {
    state.pointer = null;
    endHold(false);
    traceRainGlass(point);
  }

  function finishRainGlassGesture(point) {
    if (!rainGlass || !rainGlass.contact) return false;
    traceRainGlass(point);
    if (rainGlass) {
      rainGlass.contact = null;
      if (rainGlass.merge) {
        rainGlass.merge.releasedAt = nowMs();
        rainGlass.released = rainGlass.merge;
        rainGlass.merge = null;
      }
      if (rainGlass.repaint) rainGlass.repaint();
    }
    return true;
  }

  function stopRainGlass() {
    if (rainGlassFrame) window.cancelAnimationFrame(rainGlassFrame);
    rainGlassFrame = 0;
    window.clearTimeout(rainGlassProgressTimer);
    rainGlassProgressTimer = 0;
    rainGlassPending = false;
    rainGlass = null;
    if (el.rainGlass) el.rainGlass.hidden = true;
  }

  function startRainGlass(clip) {
    if (rainGlass && rainGlass.clip === clip) return;
    stopRainGlass();
    var canvas = el.rainGlass;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    var context;
    try { context = canvas.getContext('2d'); } catch (_) { return; }
    if (!context) return;
    var specks = Array.from({ length: 132 }, function () {
      return { x: Math.random(), y: Math.random(), radius: 0.8 + Math.pow(Math.random(), 2) * 3.0 };
    });
    var trickles = Array.from({ length: 9 }, function () {
      return { x: Math.random(), y: Math.random(), radius: 1.7 + Math.random() * 2.6,
        speed: 11 + Math.random() * 17 };
    });
    var targets = [
      { x: 0.50, y: 0.16, radius: 14 },
      { x: 0.66, y: 0.20, radius: 16 },
      { x: 0.86, y: 0.256, radius: 15 },
      { x: 0.54, y: 0.35, radius: 16 },
      { x: 0.72, y: 0.402, radius: 14 },
      { x: 0.90, y: 0.455, radius: 15 }
    ];
    var reduced = prefersReducedMotion();
    var sprite = document.createElement('canvas');
    sprite.width = sprite.height = 72;
    var ink = sprite.getContext('2d');
    if (!ink) return;
    ink.translate(36, 36);
    ink.beginPath();
    ink.moveTo(0, -25);
    ink.bezierCurveTo(10, -26, 22, -14, 25, 1);
    ink.bezierCurveTo(30, 15, 16, 26, 0, 26);
    ink.bezierCurveTo(-16, 27, -28, 18, -26, 3);
    ink.bezierCurveTo(-25, -11, -13, -23, 0, -25);
    var lens = ink.createLinearGradient(-13, -25, 10, 25);
    lens.addColorStop(0, 'rgba(111, 151, 138, 0.35)');
    lens.addColorStop(0.33, 'rgba(35, 82, 69, 0.18)');
    lens.addColorStop(0.57, 'rgba(206, 237, 220, 0.07)');
    lens.addColorStop(0.86, 'rgba(220, 242, 232, 0.36)');
    lens.addColorStop(1, 'rgba(92, 139, 121, 0.25)');
    ink.fillStyle = lens;
    ink.fill();
    ink.beginPath();
    ink.moveTo(-20, -6);
    ink.quadraticCurveTo(-17, -17, -8, -19);
    ink.strokeStyle = 'rgba(240, 253, 246, 0.79)';
    ink.lineWidth = 2.4;
    ink.lineCap = 'round';
    ink.stroke();
    ink.beginPath();
    ink.moveTo(7, 21);
    ink.quadraticCurveTo(17, 20, 21, 14);
    ink.strokeStyle = 'rgba(210, 248, 228, 0.63)';
    ink.lineWidth = 1.7;
    ink.stroke();
    rainGlass = { clip: clip, targets: targets, remaining: targets.length, contact: null,
      lastCollected: nowMs(), progressVisible: false, merge: null, released: null, trails: [] };
    var pane = document.createElement('canvas');
    var paneContext = pane.getContext('2d');
    var sample = document.createElement('canvas');
    var sampleContext = sample.getContext('2d');
    var sampled = false;
    var lastSample = -Infinity;
    var lastDraw = 0;
    canvas.hidden = false;

    function preparePane(width, height) {
      if (!paneContext || (pane.width === width && pane.height === height)) return;
      pane.width = width;
      pane.height = height;
      var reflection = paneContext.createLinearGradient(0, 0, width, height * 0.7);
      reflection.addColorStop(0, 'rgba(178, 212, 200, 0.10)');
      reflection.addColorStop(0.27, 'rgba(178, 212, 200, 0.02)');
      reflection.addColorStop(0.56, 'rgba(225, 246, 237, 0.05)');
      reflection.addColorStop(1, 'rgba(178, 212, 200, 0)');
      paneContext.fillStyle = reflection;
      paneContext.fillRect(0, 0, width, height);
      specks.forEach(function (drop) {
        var radius = drop.radius * 1.38;
        paneContext.globalAlpha = 0.35 + drop.radius * 0.09;
        paneContext.drawImage(sprite, drop.x * width - radius, drop.y * height - radius,
          radius * 2, radius * 2);
      });
      paneContext.globalAlpha = 1;
    }

    function updateRefraction(width, height, time) {
      if (!sampleContext) return;
      var scale = Math.min(1, 320 / Math.max(width, height));
      var w = Math.max(1, Math.round(width * scale));
      var h = Math.max(1, Math.round(height * scale));
      if (sample.width !== w || sample.height !== h) {
        sample.width = w;
        sample.height = h;
        sampled = false;
        lastSample = -Infinity;
      }
      if ((reduced && sampled) || time - lastSample < 165) return;
      lastSample = time;
      var video = window.SanctuaryPlayer.active();
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      var cover = Math.max(width / video.videoWidth, height / video.videoHeight);
      var sourceW = width / cover;
      var sourceH = height / cover;
      try {
        // One shared, small copy for every drop. No pixel reads or per-drop video copies.
        sampleContext.drawImage(video, (video.videoWidth - sourceW) / 2,
          (video.videoHeight - sourceH) / 2, sourceW, sourceH, 0, 0, w, h);
        sampled = true;
      } catch (_) {
        sampled = false;
      }
    }

    function draw(now) {
      try {
        render(now);
      } catch (_) {
        stopRainGlass();
        updateCaption(clip, state.index);
      }
    }

    function render(now) {
      rainGlassFrame = 0;
      if (!state.inside || state.finaleOpen || clip !== currentClip()) {
        stopRainGlass();
        return;
      }
      if (!reduced) rainGlassFrame = window.requestAnimationFrame(draw);
      if (document.hidden || (lastDraw && (state.paused || now - lastDraw < 33))) return;
      var step = lastDraw ? Math.min(0.06, (now - lastDraw) / 1000) : 0;
      lastDraw = now;
      var width = canvas.clientWidth;
      var height = canvas.clientHeight;
      if (!width || !height) return;
      var scale = Math.min(window.devicePixelRatio || 1, 1.5);
      var pixelWidth = Math.round(width * scale);
      var pixelHeight = Math.round(height * scale);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, width, height);
      var time = nowMs();
      preparePane(width, height);
      if (paneContext) context.drawImage(pane, 0, 0, width, height);
      updateRefraction(width, height, time);
      var idle = time - rainGlass.lastCollected - 3200;
      var hint = !reduced && idle >= 0 && idle < 850
        ? targets.find(function (drop) { return !drop.collected; }) : null;
      function paintDrop(x, y, radius, stretch) {
        var edge = radius * 1.38;
        var height = edge * stretch;
        context.drawImage(sprite, x - edge, y - height, edge * 2, height * 2);
      }

      function paintLens(x, y, radius, stretch, alpha, sourceX, sourceY) {
        if (!sampled) return;
        var sampleScaleX = sample.width / width;
        var sampleScaleY = sample.height / height;
        var w = radius * 1.48 * sampleScaleX;
        var h = radius * 1.48 * stretch * sampleScaleY;
        var sx = clamp(sourceX * sampleScaleX - w * 0.4, 0, Math.max(0, sample.width - w));
        var sy = clamp(sourceY * sampleScaleY - h * 0.42, 0, Math.max(0, sample.height - h));
        context.save();
        context.globalAlpha = alpha * 0.72;
        context.beginPath();
        context.ellipse(x, y + 0.45, radius * 0.91, radius * stretch * 0.89, 0, 0, Math.PI * 2);
        context.clip();
        context.drawImage(sample, sx, sy, w, h, x - radius, y - radius * stretch,
          2 * radius, 2 * radius * stretch);
        context.restore();
      }

      function paintTrail(x, y, toX, toY, radius, alpha) {
        context.globalAlpha = alpha;
        context.lineWidth = radius;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(toX, toY);
        context.stroke();
      }

      context.lineCap = 'round';
      context.strokeStyle = 'rgba(204, 239, 225, 0.47)';
      for (var i = rainGlass.trails.length - 1; i >= 0; i -= 1) {
        var trail = rainGlass.trails[i];
        var age = time - trail.at;
        if (age >= 1700) {
          rainGlass.trails.splice(i, 1);
          continue;
        }
        paintTrail(trail.x * width, trail.y * height, trail.toX * width, trail.toY * height,
          1 + trail.radius * 0.12, 0.59 * (1 - age / 1700));
      }
      trickles.forEach(function (drop) {
        var x = drop.x * width;
        if (!reduced && drop.speed) {
          drop.y += drop.speed * step / height;
          if (drop.y > 1.04) drop.y = -0.035;
          var bottom = drop.y * height;
          paintTrail(x, bottom - drop.radius * 5, x, bottom - drop.radius * 0.7,
            Math.max(0.65, drop.radius * 0.34), 0.49);
        }
        context.globalAlpha = 0.52;
        paintDrop(x, drop.y * height, drop.radius, drop.speed ? 1.34 : 1);
      });
      targets.forEach(function (drop) {
        if (drop.collected) return;
        context.globalAlpha = 1;
        var x = drop.x * width;
        var y = drop.y * height;
        paintLens(x, y, drop.radius, 1, 1, x, y);
        paintDrop(x, y, drop.radius, 1);
        if (drop === hint) {
          context.globalAlpha = 0.5 * Math.sin(Math.PI * idle / 850);
          paintDrop(drop.x * width, drop.y * height, drop.radius, 1);
        }
      });
      var merged = rainGlass.merge || rainGlass.released;
      if (merged) {
        var elapsed = merged.releasedAt ? time - merged.releasedAt : 0;
        if (elapsed >= 450 || (reduced && merged.releasedAt)) {
          rainGlass.released = null;
        } else {
          context.globalAlpha = 1 - elapsed / 450;
          context.save();
          context.translate(merged.x * width, merged.y * height);
          context.rotate(reduced ? 0 : merged.angle);
          var glide = elapsed * 0.085;
          if (glide > 2) {
            paintTrail(0, 0, 0, glide, 1 + merged.radius * 0.12, 0.42 * (1 - elapsed / 450));
            context.globalAlpha = 1 - elapsed / 450;
          }
          var stretch = reduced ? 1 : 1.3;
          paintLens(0, glide, merged.radius, stretch, 1 - elapsed / 450,
            merged.x * width - Math.sin(merged.angle) * glide,
            merged.y * height + Math.cos(merged.angle) * glide);
          paintDrop(0, glide, merged.radius, stretch);
          context.restore();
        }
      }
      context.globalAlpha = 1;
    }

    if (reduced) {
      rainGlass.repaint = function () { draw(0); };
      draw(0);
    } else rainGlassFrame = window.requestAnimationFrame(draw);
  }

  function showFrame(index, options) {
    var opts = options || {};
    if (!state.session) return;
    if (state.held) endHold(false);
    var clips = state.session.clips;
    if (index < 0 || index >= clips.length) return;
    if (window.SanctuaryMist && index !== state.mistIndex &&
      typeof window.SanctuaryMist.isActive === 'function' && window.SanctuaryMist.isActive()) {
      window.SanctuaryMist.stop();
    }
    if (state.mistWait && index !== state.mistIndex) cancelMistAdvance();
    var previousIndex = state.index;
    if (state.index !== index && state.inside) {
      state.dwell.push(Math.max(0, nowMs() - state.frameStartedAt));
      state.frameStartedAt = nowMs();
    }
    state.index = index;
    state.frameReady = false;
    state.pendingFrameError = null;
    var clip = clips[index];
    if (el.stage) {
      el.stage.dataset.phase = stagePhase(clip && clip.stage);
      el.stage.classList.toggle('is-deep-shadow', isDeepShadowFrame(clip));
    }
    var following = clips[index + 1] || null;
    var transition = storyTransition(previousIndex, index);
    var reduced = STORY_PREVIEW && prefersReducedMotion();
    var fadeMs = opts.fadeMs || 320;
    if (reduced) fadeMs = 1;
    if (transition) fadeMs = transition.fadeMs || fadeMs;
    var playerOptions = { fadeMs: fadeMs };
    if (transition && !reduced) {
      if (transition.filter) playerOptions.filter = transition.filter;
      if (transition.objectPosition) playerOptions.objectPosition = transition.objectPosition;
    }
    var mistNow = index === state.mistIndex && !state.mistDone && !opts.skipMist;

    window.clearTimeout(state.audioTimer);
    window.clearTimeout(state.warmTimer);
    window.clearTimeout(state.prickTimer);
    window.clearTimeout(state.mistStartTimer);
    state.audioTimer = 0;
    state.warmTimer = 0;
    state.prickTimer = 0;
    state.mistStartTimer = 0;
    state.mistPending = mistNow;
    state.audioPending = state.muted ? null : { scene: index + 1 };
    if (STORY_PREVIEW) {
      hideCaption();
      stopRainGlass();
      rainGlassPending = clip.effect === 'rain-glass';
    }
    var showing = window.SanctuaryPlayer.show(clip, following, playerOptions);
    if (window.SanctuaryAudio && window.SanctuaryAudio.unlock) window.SanctuaryAudio.unlock();
    state.warmTimer = window.setTimeout(function () {
      state.warmTimer = 0;
      warmFollowingFrame();
    }, 180);
    applyDepth(depthFor(index, clips.length));

    state.storyActive = false;
    if (el.stage) el.stage.classList.remove('is-story-active');

    if (mistNow) {
      hideCaption();
    } else if (!STORY_PREVIEW) {
      updateCaption(clip, index);
    }
    if (showing === false) handleFrameError(clip);
    if (!STORY_PREVIEW && previousIndex === MIST_INDEX && index === MIST_INDEX + 1) showMotherThreshold();

    track('frame', { index: index + 1, scene: clip.id, stage: clip.stage });
  }

  function depthFor(index, total) {
    if (total > 3 && index >= total - 3) {
      return [0.82, 0.65, 0.48][index - (total - 3)] || 0.48;
    }
    return 1;
  }

  function applyDepth(value) {
    var nextDepth = Number(value);
    if (!isFinite(nextDepth) || nextDepth <= 0) nextDepth = 1;
    if (nextDepth === state.depth) return;
    state.depth = nextDepth;
    if (window.SanctuaryAudio && window.SanctuaryAudio.setDepth) window.SanctuaryAudio.setDepth(nextDepth);
  }

  function sceneInteractionLocked() {
    return state.storyActive || rainGlassLocked() ||
      (STORY_PREVIEW && (state.mistPending || rainGlassPending));
  }

  function nextFrame(options) {
    if (state.paused || sceneInteractionLocked()) return;
    if (!state.session) return;
    if (state.index >= state.session.clips.length - 1) {
      endSession();
      return;
    }
    var nextIndex = state.index + 1;
    var nextOptions = {};
    if (options) {
      for (var key in options) {
        if (Object.prototype.hasOwnProperty.call(options, key)) nextOptions[key] = options[key];
      }
    }
    if (!nextOptions.fadeMs) {
      var nextClip = state.session.clips[nextIndex] || null;
      var quick = state.frameStartedAt > 0 && nowMs() - state.frameStartedAt < FAST_FRAME_MS;
      if (quick && isViscousFrame(nextClip)) nextOptions.fadeMs = DEEP_FADE_MS;
    }
    showFrame(nextIndex, nextOptions);
  }

  function previousFrame() {
    if (state.paused || sceneInteractionLocked()) return;
    if (!state.session) return;
    if (state.index <= 0) return;
    showFrame(state.index - 1, { skipMist: state.mistDone, fadeMs: 320 });
  }

  function captionForClip(clip, index, lang) {
    var total = FAUST_PART2_CAPTIONS.length;
    if (!total) return '';
    var stage = stagePhase(clip && clip.stage);
    var sound = clip && clip.soundCategory ? String(clip.soundCategory) : '';
    var exact = [];
    var bySound = [];
    var byStage = [];
    for (var i = 0; i < total; i += 1) {
      var entry = FAUST_PART2_CAPTIONS[i];
      if (entry.onlyStage && entry.onlyStage !== stage) continue;
      var stageHit = Boolean(stage && entry.stages && entry.stages.indexOf(stage) !== -1);
      var soundHit = Boolean(sound && entry.sounds && entry.sounds.indexOf(sound) !== -1);
      if (stageHit && soundHit) exact.push(entry);
      else if (soundHit) bySound.push(entry);
      else if (stageHit) byStage.push(entry);
    }
    var pool = exact.length ? exact : (bySound.length ? bySound : (byStage.length ? byStage : FAUST_PART2_CAPTIONS));
    var stageOrder = { shadow: 0, trickster_abyss: 1, calm: 2, path: 3 };
    var soundOrder = { water: 0, fog: 1, rain: 2, road: 3, space: 4 };
    var offset = (stageOrder[stage] || 0) * 5 + (soundOrder[sound] || 0);
    var position = ((Number(index) || 0) + offset) % pool.length;
    var picked = pool[position];
    if (!picked) return '';
    return lang === 'ru' ? picked.ru : picked.en;
  }

  function updateCaption(clip, frameIndex) {
    if (!el.captionText || (STORY_PREVIEW && !state.frameReady)) return;
    var index = typeof frameIndex === 'number' ? frameIndex : state.index;
    var storyCaption = STORY_PREVIEW && STORY_CAPTIONS[index + 1];
    var text = STORY_PREVIEW ? (storyCaption ? storyCaption[state.lang] || storyCaption.en : '')
      : captionForClip(clip || currentClip(), index, state.lang);
    if (rainGlass && rainGlass.clip === clip && rainGlass.remaining) {
      var progress = rainGlass.targets.length - rainGlass.remaining;
      text = progress === 0 ? (state.lang === 'ru' ? 'Собери капли движением по стеклу' : 'Brush the glass to gather the drops')
        : rainGlass.progressVisible ? progress + '/' + rainGlass.targets.length : '';
    }
    if (!text) {
      hideCaption();
      return;
    }
    el.captionText.textContent = text;
    if (el.caption) {
      el.caption.classList.toggle('is-long-quote', text.length > 54);
      el.caption.classList.remove('is-visible');
      void el.caption.offsetWidth;
      el.caption.classList.add('is-visible');
    }
  }

  function hideCaption() {
    if (el.caption) el.caption.classList.remove('is-visible');
  }

  function showMotherThreshold() {
    if (!el.motherThreshold) return;
    var pack = I18N[state.lang] || I18N.en;
    window.clearTimeout(state.thresholdTimer);
    el.motherThreshold.textContent = pack.motherThreshold || I18N.en.motherThreshold;
    el.motherThreshold.classList.remove('is-visible');
    void el.motherThreshold.offsetWidth;
    el.motherThreshold.classList.add('is-visible');
    state.thresholdTimer = window.setTimeout(function () {
      state.thresholdTimer = 0;
      if (el.motherThreshold) el.motherThreshold.classList.remove('is-visible');
    }, THRESHOLD_MS);
  }

  function hideMotherThreshold() {
    window.clearTimeout(state.thresholdTimer);
    state.thresholdTimer = 0;
    if (el.motherThreshold) el.motherThreshold.classList.remove('is-visible');
  }

  /* ------------------------------------------------------------------ mist */

  function startMist() {
    state.storyActive = true;
    if (el.stage) el.stage.classList.add('is-story-active');
    applyDepth(0.45);
    if (!window.SanctuaryMist) {
      state.storyActive = false;
      if (el.stage) el.stage.classList.remove('is-story-active');
      return;
    }
    var started = window.SanctuaryMist.start({
      onGesturePrime: function () {
        if (window.SanctuaryAudio) window.SanctuaryAudio.unlock();
      },
      onStart: function () {
        track('mist_start', { frame: state.index + 1 });
      },
      onProgress: function (progress) {
        var ratio = clamp(progress / MIST_CLEAR, 0, 1);
        applyDepth(0.45 + 0.55 * ratio);
      },
      onCleared: function () {
        state.mistDone = true;
        applyDepth(1);
        window.SanctuaryMist.dissolve(850);
        scheduleMistAdvance(850 + 1800);
        if (STORY_PREVIEW) {
          if (el.stage) el.stage.classList.remove('is-story-active');
          updateCaption(currentClip(), state.index);
        }
        track('mist_cleared', { frame: state.index + 1 });
      },
      onStop: function () {
        state.storyActive = false;
        if (el.stage) el.stage.classList.remove('is-story-active');
      }
    });
    if (started === false) {
      state.storyActive = false;
      if (el.stage) el.stage.classList.remove('is-story-active');
      applyDepth(depthFor(state.index, state.session ? state.session.clips.length : 0));
      updateCaption(currentClip(), state.index);
      return;
    }
    if (window.SanctuaryAudio) {
      if (!STORY_PREVIEW && typeof window.SanctuaryAudio.threshold === 'function') window.SanctuaryAudio.threshold();
      if (typeof window.SanctuaryAudio.warm === 'function') window.SanctuaryAudio.warm(state.index + 2);
    }
  }

  /* ---------------------------------------------------------------- pulses */

  function noteSwipe() {
    var time = nowMs();
    state.swipeTimes.push(time);
    while (state.swipeTimes.length && time - state.swipeTimes[0] > 1500) state.swipeTimes.shift();
    if (state.swipeTimes.length >= 2) {
      state.swipeTimes = [];
      tricksterPrick();
    }
  }

  function tricksterPrick() {
    state.quickSwipes += 1;
    applyDepth(0.55);
    window.clearTimeout(state.prickTimer);
    state.prickTimer = window.setTimeout(function () {
      state.prickTimer = 0;
      if (state.inside && !state.finaleOpen) applyDepth(depthFor(state.index, state.session ? state.session.clips.length : 0));
    }, 420);
    pulse([5, 75, 5]);
    track('trickster', { frame: state.index + 1 });
  }

  function cyclePulse() {
    var time = nowMs();
    if (time - state.lastCyclePulse < 3000) return;
    state.lastCyclePulse = time;
    pulse([5, 80, 5]);
  }

  /* ------------------------------------------------------------- gestures */

  var stageControlsTimer = 0;

  function hideStageControls() {
    window.clearTimeout(stageControlsTimer);
    stageControlsTimer = 0;
    if (el.stageControls) el.stageControls.classList.remove('is-visible');
  }

  function showStageControls() {
    if (!state.inside || state.finaleOpen || !el.stageControls) return;
    window.clearTimeout(stageControlsTimer);
    el.stageControls.classList.add('is-visible');
    stageControlsTimer = window.setTimeout(function () {
      stageControlsTimer = 0;
      if (!state.paused && !el.stageControls.contains(document.activeElement)) hideStageControls();
    }, 3000);
  }

  function returnToEntrance() {
    hideStageControls();
    endHold(false);
    clearFrameTimers();
    cancelMistAdvance();
    stopRainGlass();
    hideMotherThreshold();
    hideFinaleFeedback();
    closeLightbox();
    window.clearTimeout(state.entryTimer);
    state.entryTimer = 0;
    state.inside = false;
    state.finaleOpen = false;
    state.paused = false;
    state.pointer = null;
    state.session = null;
    state.index = 0;
    state.storyActive = false;
    state.mistPending = false;
    state.audioPending = null;
    state.pendingFrameError = null;
    applyPausedState();
    if (window.SanctuaryMist && window.SanctuaryMist.isActive()) window.SanctuaryMist.stop();
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(0);
    window.SanctuaryPlayer.pause();
    el.stage.classList.remove('is-story-active', 'is-deep-shadow');
    document.body.classList.remove('is-inside');
    el.finale.hidden = true;
    el.entry.hidden = false;
    el.entry.classList.remove('is-leaving');
    if (state.locked) {
      lockEntry();
    } else {
      startPresence();
      prepareEntrance();
      if (el.enterBtn && el.enterBtn.focus) el.enterBtn.focus();
    }
    if (fullscreenElement()) {
      var exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen;
      if (exitFullscreen) {
        try {
          var result = exitFullscreen.call(document);
          if (result && result.catch) result.catch(noop);
        } catch (_) {}
      }
    }
    maybeReloadForUpdate();
  }

  function bindStageControls() {
    var tap = null;
    on(el.stage, 'pointerdown', function (event) {
      if (!state.inside || state.finaleOpen || event.isPrimary === false ||
          event.button !== 0 || (event.target && event.target.closest && event.target.closest('button, a'))) return;
      tap = { id: event.pointerId, x: event.clientX, y: event.clientY, at: nowMs(),
        index: state.index, drops: rainGlass && rainGlass.remaining };
    }, true);
    on(el.stage, 'pointermove', function (event) {
      if (tap && tap.id === event.pointerId &&
          Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 8) tap = null;
    }, true);
    on(el.stage, 'pointerup', function (event) {
      if (!tap || tap.id !== event.pointerId) return;
      var start = tap;
      tap = null;
      if (start.index !== state.index || nowMs() - start.at > 300 ||
          Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8 ||
          start.drops !== (rainGlass && rainGlass.remaining)) return;
      showStageControls();
    }, true);
    on(el.stage, 'pointercancel', function () { tap = null; }, true);
    on(el.stage, 'pointerleave', function () { tap = null; });
    on(el.stageControls, 'focusin', showStageControls);
    on(el.stageControls, 'focusout', showStageControls);
    on(el.stageExit, 'click', returnToEntrance);
    on(el.finaleHome, 'click', returnToEntrance);
  }

  function bindGestures() {
    bindStageControls();
    var entranceGesture = null;
    function startEntranceGesture(point) {
      entranceGesture = { x: point.clientX, y: point.clientY, at: nowMs() };
    }

    function finishEntranceGesture(point) {
      var start = entranceGesture;
      entranceGesture = null;
      if (!start || !point || state.inside) return;
      var dx = point.clientX - start.x;
      var dy = point.clientY - start.y;
      if (state.locked) {
        if (dx > 70 && dx > Math.abs(dy)) unlockDoor();
        return;
      }
      if (dy < ENTRY_SWIPE && Math.abs(dy) > Math.abs(dx) && nowMs() - start.at < 900) enter();
    }

    on(el.entry, 'touchstart', function (event) {
      if (event.touches && event.touches.length === 1) startEntranceGesture(event.touches[0]);
      else entranceGesture = null;
    }, { passive: true });

    on(el.entry, 'touchend', function (event) {
      finishEntranceGesture(event.changedTouches && event.changedTouches[0]);
    }, { passive: true });

    on(el.entry, 'touchcancel', function () { entranceGesture = null; }, { passive: true });

    on(el.entry, 'mousedown', function (event) {
      if (event.button !== 0 || state.inside ||
          (event.target && event.target.closest && event.target.closest('button'))) return;
      startEntranceGesture(event);
    });
    on(el.entry, 'mouseup', function (event) {
      if (event.button === 0) finishEntranceGesture(event);
    });
    on(el.entry, 'mouseleave', function () { entranceGesture = null; });

    on(el.stage, 'touchstart', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive || mistActive()) return;
      if (!event.touches || !event.touches.length) return;
      var touch = event.touches[0];
      if (rainGlassLocked()) {
        if (!rainGlass.contact) beginRainGlassGesture(touch);
        return;
      }
      state.pointer = { x: touch.clientX, y: touch.clientY, at: nowMs(), moved: false };
      beginHold();
    }, { passive: true });

    function rainTouch(touches) {
      if (!touches || !rainGlass || !rainGlass.contact) return null;
      for (var i = 0; i < touches.length; i += 1) {
        if (touches[i].identifier === rainGlass.contact.touchId) return touches[i];
      }
      return null;
    }

    on(el.stage, 'touchmove', function (event) {
      if (!event.touches || !event.touches.length) return;
      var touch = event.touches[0];
      if (rainGlass && rainGlass.contact) {
        traceRainGlass(rainTouch(event.touches));
        return;
      }
      if (!state.pointer) return;
      if (Math.abs(touch.clientY - state.pointer.y) > 8 || Math.abs(touch.clientX - state.pointer.x) > 8) {
        state.pointer.moved = true;
        endHold(false);
      }
    }, { passive: true });

    on(el.stage, 'touchend', function (event) {
      if (rainGlass && rainGlass.contact) {
        var released = rainTouch(event.changedTouches);
        if (released) finishRainGlassGesture(released);
        return;
      }
      if (!state.inside || state.finaleOpen || state.paused) return;
      if (state.storyActive || mistActive()) {
        state.pointer = null;
        return;
      }
      if (!state.pointer) return;
      var end = event.changedTouches && event.changedTouches[0];
      var start = state.pointer;
      state.pointer = null;
      var held = endHold(true);
      if (!end) return;
      var dy = end.clientY - start.y;
      var dx = end.clientX - start.x;
      var dt = nowMs() - start.at;
      if (held) {
        return;
      }
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE_MIN && dt < 1200) {
        if (dy < 0) {
          noteSwipe();
          nextFrame();
        } else {
          previousFrame();
        }
        return;
      }
    }, { passive: true });

    on(el.stage, 'touchcancel', function () {
      finishRainGlassGesture();
      state.pointer = null;
      endHold(false);
    });

    on(el.stage, 'mousedown', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive) return;
      if (rainGlassLocked()) {
        if (event.button === 0) beginRainGlassGesture(event);
        return;
      }
      state.pointer = { x: event.clientX, y: event.clientY, at: nowMs(), moved: false };
      beginHold();
    });

    on(el.stage, 'mousemove', function (event) {
      if (rainGlass && rainGlass.contact) {
        traceRainGlass(event);
        return;
      }
      if (!state.pointer) return;
      if (Math.abs(event.clientY - state.pointer.y) > 8 || Math.abs(event.clientX - state.pointer.x) > 8) {
        state.pointer.moved = true;
        endHold(false);
      }
    });

    on(el.stage, 'mouseleave', function () { finishRainGlassGesture(); });

    on(el.stage, 'mouseup', function (event) {
      if (finishRainGlassGesture(event)) return;
      if (!state.inside || state.finaleOpen || state.paused || !state.pointer) return;
      var start = state.pointer;
      state.pointer = null;
      var held = endHold(true);
      var dy = event.clientY - start.y;
      var dx = event.clientX - start.x;
      if (held) return;
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE_MIN) {
        if (dy < 0) {
          noteSwipe();
          nextFrame();
        } else {
          previousFrame();
        }
        return;
      }
    });

    on(el.stage, 'wheel', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || sceneInteractionLocked()) return;
      var delta = event.deltaY;
      var time = nowMs();
      if (time - state.lastWheel < 700) return;
      state.lastWheel = time;
      if (delta > 0) nextFrame();
      else previousFrame();
    }, { passive: true });

    on(el.cardButton, 'click', openLightbox);
    on(el.lightboxClose, 'click', closeLightbox);
    on(el.lightbox, 'click', function (event) {
      if (event.target === el.lightbox) closeLightbox();
    });

    on(el.giftBtn, 'click', giveGift);
    on(el.lightboxGift, 'click', giveGift);

    if (el.stageAudioBtn) {
      on(el.stageAudioBtn, 'touchstart', function (event) {
        if (event.stopPropagation) event.stopPropagation();
      }, { passive: true });
      on(el.stageAudioBtn, 'mousedown', function (event) {
        if (event.stopPropagation) event.stopPropagation();
      });
      on(el.stageAudioBtn, 'click', function (event) {
        if (event.stopPropagation) event.stopPropagation();
        toggleMute();
      });
    }

    if (el.stageHoldHint) {
      on(el.stageHoldHint, 'touchstart', function (event) {
        if (event.stopPropagation) event.stopPropagation();
      }, { passive: true });
      on(el.stageHoldHint, 'mousedown', function (event) {
        if (event.stopPropagation) event.stopPropagation();
      });
      on(el.stageHoldHint, 'click', function (event) {
        if (event.stopPropagation) event.stopPropagation();
        toggleStagePause();
      });
    }

    on(el.lockTime, 'dblclick', unlockDoor);

    var lastDoorTap = 0;
    function doorDoubleTap() {
      var time = nowMs();
      if (time - lastDoorTap < 420) {
        lastDoorTap = 0;
        if (state.locked) unlockDoor();
      } else {
        lastDoorTap = time;
      }
    }
    on(el.lockTime, 'touchend', doorDoubleTap, { passive: true });

    on(el.finale, 'touchstart', function (event) {
      if (!event.touches || !event.touches.length) return;
      state.finalePointer = { x: event.touches[0].clientX, y: event.touches[0].clientY, at: nowMs() };
    }, { passive: true });

    on(el.finale, 'touchend', function (event) {
      if (!state.finalePointer || !state.locked) return;
      var end = event.changedTouches && event.changedTouches[0];
      if (!end) return;
      if (end.clientX - state.finalePointer.x > 80) unlockDoor();
      state.finalePointer = null;
    }, { passive: true });

    on(document, 'keydown', function (event) {
      if (rainGlass && rainGlass.remaining && !state.paused &&
          (event.key === 'Enter' || event.key === ' ') &&
          !(event.target && event.target.closest && event.target.closest('button, a'))) {
        event.preventDefault();
        if (!event.repeat) {
          collectGlassDrop(rainGlass.targets.find(function (drop) { return !drop.collected; }));
          showRainGlassProgress();
        }
        return;
      }
      if (event.key === 'Enter' && !state.inside && !state.locked && el.entry && !el.entry.hidden) enter();
      if (event.key === 'ArrowDown' && state.inside && !state.finaleOpen && !state.paused) nextFrame();
      if (event.key === 'ArrowUp' && state.inside && !state.finaleOpen && !state.paused) previousFrame();
      if (event.key === 'Escape') {
        if (el.lightbox && !el.lightbox.hidden) closeLightbox();
        else if (state.inside) showStageControls();
      }
    });

  }

  function bindFinale() {
    var start = null;

    on(el.finale, 'touchstart', function (event) {
      if (!event.touches || !event.touches.length) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });

    on(el.finale, 'touchend', function (event) {
      if (!start) return;
      var origin = start;
      start = null;
      var end = event.changedTouches && event.changedTouches[0];
      if (!end) return;
      var dx = end.clientX - origin.x;
      var dy = end.clientY - origin.y;
      if (dy < -42 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        showFinaleFeedback();
        return;
      }
      if (dy > 48) hideFinaleFeedback();
    }, { passive: true });

    on(el.finale, 'wheel', function (event) {
      if (event.deltaY > 18) showFinaleFeedback();
    }, { passive: true });

    on(el.finaleFeedbackClose, 'click', function (event) {
      if (event.stopPropagation) event.stopPropagation();
      hideFinaleFeedback();
    });

    on(el.finaleFeedbackLink, 'click', function () {
      track('feedback_tg', { lang: state.lang });
    });
  }

  function beginHold() {
    endHold(false);
    if (!state.inside || state.finaleOpen || state.paused) return;
    state.holdStart = 0;
    state.holdTimer = window.setTimeout(function () {
      state.holdTimer = 0;
      if (!state.pointer || state.pointer.moved || !state.inside || state.finaleOpen || state.paused) return;
      state.held = true;
      state.holdStart = nowMs();
      window.SanctuaryPlayer.setRate(0.45);
      if (window.SanctuaryAudio && window.SanctuaryAudio.setHold) window.SanctuaryAudio.setHold(true);
      if (el.stage) el.stage.classList.add('is-holding');
      pulse(5);
      track('hold_start', { frame: state.index + 1 });
    }, HOLD_DELAY_MS);
  }

  function endHold(record) {
    window.clearTimeout(state.holdTimer);
    state.holdTimer = 0;
    if (!state.held) return false;
    state.held = false;
    var duration = nowMs() - state.holdStart;
    window.SanctuaryPlayer.setRate(1);
    if (window.SanctuaryAudio && window.SanctuaryAudio.setHold) window.SanctuaryAudio.setHold(false);
    if (el.stage) el.stage.classList.remove('is-holding');
    if (record && duration >= 1000) {
      state.holds += 1;
      track('hold', { frame: state.index + 1, ms: duration });
    }
    return true;
  }

  /* ---------------------------------------------------------------- finale */

  function computeSessionHash(kind, average, dwell) {
    var total = dwell.reduce(function (a, b) {
      return a + Math.max(0, Number(b) || 0);
    }, 0);
    var stamp = state.completedAt instanceof Date ? state.completedAt.getTime() : nowMs();
    var rhythm = kind === 'held' ? 3 : (kind === 'quick' ? 2 : 1);
    var mixed = (stamp ^ Math.round(total) ^ Math.round(average * 31) ^ (rhythm * 2654435761)) >>> 0;
    return (mixed * 1664525 + 1013904223) >>> 0;
  }

  function seededRandom(seed) {
    var value = (Number(seed) >>> 0) || 1;
    return function () {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function endSession(silent) {
    if (!state.session || state.finaleOpen) return;
    endHold(false);
    state.pointer = null;
    var dwell = state.dwell.slice();
    dwell.push(Math.max(0, nowMs() - state.frameStartedAt));
    var average = dwell.length ? dwell.reduce(function (a, b) { return a + b; }, 0) / dwell.length : 0;
    var kind = 'even';
    if (state.holds >= 2 || average > 6500) kind = 'held';
    else if (state.quickSwipes >= 2 || average < 2400) kind = 'quick';
    state.completedAt = new Date();
    state.cardUrl = '';
    hideStageControls();
    state.sessionHash = computeSessionHash(kind, average, dwell);
    state.inside = false;
    state.finaleOpen = true;
    state.paused = false;
    applyPausedState();
    hideMotherThreshold();
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active');
    stopPresence();

    window.SanctuaryPlayer.pause();
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(4.5);
    clearFrameTimers();
    cancelMistAdvance();
    window.clearTimeout(state.entryTimer);
    state.entryTimer = 0;
    state.audioPending = null;
    state.pendingFrameError = null;
    state.mistPending = false;
    state.depth = 1;
    if (window.SanctuaryMist && window.SanctuaryMist.isActive()) window.SanctuaryMist.stop();

    if (!state.gift) {
      var until = readLock();
      if (!until || until <= nowMs()) {
        state.lockUntil = nowMs() + LOCK_MS;
        storageSet(LOCK_KEY, String(state.lockUntil));
      } else {
        state.lockUntil = until;
      }
      state.locked = true;
    } else {
      state.locked = false;
      storageRemove(LOCK_KEY);
    }

    if (!silent) {
      openFinale();
      cyclePulse();
      track('session_end', { seconds: Math.round(dwell.reduce(function (a, b) { return a + b; }, 0) / 1000), kind: kind });
    }
  }

  function setFinaleNote(key) {
    state.finaleNoteKey = key || '';
    if (el.finaleNote) el.finaleNote.textContent = state.finaleNoteKey ? t(state.finaleNoteKey) : '';
  }

  function showFinaleFeedback() {
    if (!el.finaleFeedback) return;
    el.finaleFeedback.classList.add('is-visible');
    el.finaleFeedback.setAttribute('aria-hidden', 'false');
  }

  function hideFinaleFeedback() {
    if (!el.finaleFeedback) return;
    el.finaleFeedback.classList.remove('is-visible');
    el.finaleFeedback.setAttribute('aria-hidden', 'true');
  }

  function openFinale() {
    if (STORY_PREVIEW) stopRainGlass();
    if (!el.finale) return;
    try {
      window.SanctuaryPlayer.freezeForFinale();
    } catch (_) {}
    stopPresence();
    hideFinaleFeedback();
    el.finale.hidden = false;
    renderLanguage();
    updateLockText();
    if (state.locked) {
      startLockTicker();
    } else {
      window.clearInterval(state.lockTimer);
      state.lockTimer = 0;
    }
    setFinaleNote(state.gift ? 'giftNote' : '');
    if (el.cardButton && el.cardButton.focus) el.cardButton.focus();
  }

  function startLockTicker() {
    window.clearInterval(state.lockTimer);
    state.lockTimer = window.setInterval(function () {
      updateLockText();
    }, 1000);
  }

  function readLock() {
    var value = parseInt(storageGet(LOCK_KEY) || '0', 10);
    return isFinite(value) ? value : 0;
  }

  function formatClock(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var seconds = total % 60;
    return pad(hours) + ':' + pad(minutes) + ':' + pad(seconds);
  }

  function pad(value) {
    return (value < 10 ? '0' : '') + value;
  }

  function updateLockText() {
    if (state.locked && state.lockUntil) {
      var remaining = state.lockUntil - nowMs();
      if (remaining <= 0) {
        unlockDoor();
        return;
      }
      if (el.lockTime) el.lockTime.textContent = formatClock(remaining);
    }
  }

  function unlockDoor() {
    window.clearInterval(state.lockTimer);
    state.lockTimer = 0;
    endHold(false);
    clearFrameTimers();
    cancelMistAdvance();
    window.clearTimeout(state.entryTimer);
    state.entryTimer = 0;
    state.pointer = null;
    state.audioPending = null;
    state.session = null;
    state.index = 0;
    state.storyActive = false;
    state.mistPending = false;
    hideMotherThreshold();
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active');
    if (window.SanctuaryMist && window.SanctuaryMist.isActive()) window.SanctuaryMist.stop();
    storageRemove(LOCK_KEY);
    state.locked = false;
    state.lockUntil = 0;
    if (el.entryLock) el.entryLock.hidden = true;
    if (el.entryHead) el.entryHead.hidden = false;
    if (state.finaleOpen) {
      state.finaleOpen = false;
      state.inside = false;
      hideFinaleFeedback();
      if (el.finale) el.finale.hidden = true;
      closeLightbox();
      document.body.classList.remove('is-inside');
      if (el.entry) {
        el.entry.hidden = false;
        el.entry.classList.remove('is-leaving');
      }
      window.SanctuaryPlayer.pause();
    }
    state.paused = false;
    applyPausedState();
    startPresence();
    setFinaleNote('openNow');
    renderLanguage();
    prepareEntrance();
    maybeReloadForUpdate();
    track('door_open', {});
  }

  function lockEntry() {
    if (STORY_PREVIEW) stopRainGlass();
    if (!state.locked) return;
    if (el.entryHead) el.entryHead.hidden = true;
    if (el.entryLock) el.entryLock.hidden = false;
    updateLockText();
    window.clearInterval(state.lockTimer);
    state.lockTimer = window.setInterval(function () {
      updateLockText();
    }, 1000);
  }

  /* ------------------------------------------------------------------ card */

  function drawCardFir(ctx, cx, baseY, height, halfWidth, colour, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colour;
    ctx.fillRect(cx - halfWidth * 0.06, baseY - height * 0.15, halfWidth * 0.12, height * 0.15);
    var layers = 7;
    for (var i = 0; i < layers; i += 1) {
      var t = i / (layers - 1);
      var layerBase = baseY - height * (0.10 + 0.82 * t);
      var layerHalf = halfWidth * (0.18 + 0.82 * t);
      var top = layerBase - height * 0.34;
      ctx.beginPath();
      ctx.moveTo(cx, top);
      ctx.lineTo(cx - layerHalf, layerBase);
      ctx.lineTo(cx + layerHalf, layerBase);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function cardFog(ctx, cx, cy, rx, ry, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    var haze = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    haze.addColorStop(0, 'rgba(249,247,240,' + alpha.toFixed(3) + ')');
    haze.addColorStop(0.58, 'rgba(249,247,240,' + (alpha * 0.52).toFixed(3) + ')');
    haze.addColorStop(1, 'rgba(249,247,240,0)');
    ctx.fillStyle = haze;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawArtifactCard() {
    var canvas = el.cardCanvas;
    if (!canvas || !state.session) return;
    var w = canvas.width || 640;
    var h = canvas.height || 704;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var random = seededRandom(state.sessionHash);
    var horizon = Math.round(h * (0.54 + random() * 0.04));
    var glintX = w * clamp(0.64 + (random() - 0.5) * 0.14, 0.54, 0.76);
    var glintHalf = w * (0.15 + random() * 0.06);

    function jitter(base, amount) {
      return base + (random() - 0.5) * amount;
    }

    function farFir(baseX, baseHeight, baseHalf, alpha) {
      drawCardFir(
        ctx,
        w * clamp(jitter(baseX, 0.05), 0.04, 0.96),
        horizon + h * 0.002,
        h * Math.max(0.045, jitter(baseHeight, 0.026)),
        w * Math.max(0.024, jitter(baseHalf, 0.012)),
        '#AFB8AC',
        alpha
      );
    }

    function nearFir(baseX, baseHeight, baseHalf, alpha) {
      drawCardFir(
        ctx,
        w * clamp(jitter(baseX, 0.045), 0.28, 0.88),
        horizon + h * 0.004,
        h * Math.max(0.085, jitter(baseHeight, 0.04)),
        w * Math.max(0.036, jitter(baseHalf, 0.014)),
        '#8D9B8E',
        alpha
      );
    }

    function fogBand(baseX, baseY, baseRx, baseRy, alpha) {
      cardFog(
        ctx,
        w * clamp(jitter(baseX, 0.06), 0.12, 0.88),
        horizon + h * jitter(baseY, 0.012),
        w * Math.max(0.18, jitter(baseRx, 0.06)),
        h * Math.max(0.010, jitter(baseRy, 0.010)),
        alpha
      );
    }

    var sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#F4F0E7');
    sky.addColorStop(0.62, '#ECE7DC');
    sky.addColorStop(1, '#E2DCCF');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizon);

    var glow = ctx.createRadialGradient(glintX, h * 0.37, 0, glintX, h * 0.37, w * 0.56);
    glow.addColorStop(0, 'rgba(255,247,228,0.82)');
    glow.addColorStop(0.46, 'rgba(255,243,219,0.3)');
    glow.addColorStop(1, 'rgba(255,241,217,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    var water = ctx.createLinearGradient(0, horizon, 0, h);
    water.addColorStop(0, '#D5D8CD');
    water.addColorStop(0.34, '#DDDED4');
    water.addColorStop(1, '#EAE6DE');
    ctx.fillStyle = water;
    ctx.fillRect(0, horizon, w, h - horizon);

    ctx.beginPath();
    ctx.moveTo(0, horizon - h * 0.006);
    for (var x = 0; x <= w; x += 18) {
      var norm = x / w;
      var ridgeY = horizon - h * (0.008 + 0.016 * Math.abs(Math.sin(norm * 8.2 + 0.7)));
      ctx.lineTo(x, ridgeY);
    }
    ctx.lineTo(w, horizon + 2);
    ctx.lineTo(0, horizon + 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(154,165,154,0.32)';
    ctx.fill();

    farFir(0.10, 0.075, 0.040, 0.5);
    farFir(0.18, 0.096, 0.048, 0.47);
    farFir(0.27, 0.068, 0.036, 0.42);
    farFir(0.82, 0.082, 0.042, 0.45);
    farFir(0.91, 0.094, 0.046, 0.42);

    fogBand(0.36, -0.006, 0.44, 0.028, 0.5);
    fogBand(0.72, -0.002, 0.40, 0.026, 0.44);

    var reflectionX = w * clamp(jitter(0.655, 0.05), 0.56, 0.76);
    ctx.save();
    ctx.translate(reflectionX, horizon + h * 0.012);
    ctx.scale(1, -1);
    drawCardFir(ctx, 0, 0, h * Math.max(0.18, jitter(0.25, 0.04)),
      w * Math.max(0.045, jitter(0.064, 0.012)), '#5F6D64', 0.18);
    ctx.restore();

    var sunPath = ctx.createLinearGradient(glintX - glintHalf, 0, glintX + glintHalf, 0);
    sunPath.addColorStop(0, 'rgba(255,247,226,0)');
    sunPath.addColorStop(0.5, 'rgba(255,247,226,0.34)');
    sunPath.addColorStop(1, 'rgba(255,247,226,0)');
    ctx.fillStyle = sunPath;
    ctx.fillRect(glintX - glintHalf, horizon, glintHalf * 2, h - horizon);

    for (var r = 0; r < 18; r += 1) {
      var ratio = r / 17;
      var lineY = horizon + h * (0.018 + ratio * 0.32);
      var lineHalf = w * (0.10 + ratio * 0.28);
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,255,250,' + (0.18 - ratio * 0.08).toFixed(3) + ')';
      ctx.lineWidth = r < 9 ? 1.4 : 1;
      ctx.moveTo(glintX - lineHalf, lineY);
      ctx.lineTo(glintX + lineHalf, lineY);
      ctx.stroke();
    }

    nearFir(0.37, 0.132, 0.058, 0.62);
    nearFir(0.48, 0.170, 0.068, 0.58);
    nearFir(0.56, 0.122, 0.054, 0.5);
    nearFir(0.77, 0.112, 0.050, 0.5);

    fogBand(0.50, 0.014, 0.52, 0.022, 0.36);

    var mainX = clamp(jitter(0.655, 0.05), 0.56, 0.76);
    drawCardFir(ctx, w * mainX, horizon + h * 0.016,
      h * Math.max(0.20, jitter(0.295, 0.045)),
      w * Math.max(0.055, jitter(0.079, 0.014)), '#5F6D64', 0.88);
    drawCardFir(ctx, w * clamp(mainX - jitter(0.050, 0.02), 0.48, 0.68),
      horizon + h * 0.014,
      h * Math.max(0.15, jitter(0.205, 0.035)),
      w * Math.max(0.040, jitter(0.055, 0.010)), '#5F6D64', 0.7);

    fogBand(0.22, 0.055, 0.32, 0.018, 0.24);
    fogBand(0.80, 0.075, 0.30, 0.016, 0.2);

    state.cardUrl = canvas.toDataURL('image/png');
  }

  function openLightbox() {
    if (!state.cardUrl) drawArtifactCard();
    if (!state.cardUrl || !el.lightbox) return;
    if (el.lightboxImage) el.lightboxImage.src = state.cardUrl;
    if (el.lightboxSave) {
      el.lightboxSave.href = state.cardUrl;
      el.lightboxSave.download = 'yoursanctuary-horizon-060.png';
    }
    el.lightbox.hidden = false;
    if (el.finale) el.finale.inert = true;
    if (el.lightboxClose && el.lightboxClose.focus) el.lightboxClose.focus();
  }

  function closeLightbox() {
    if (!el.lightbox || el.lightbox.hidden) return;
    el.lightbox.hidden = true;
    if (el.finale) el.finale.inert = false;
    if (el.cardButton && el.cardButton.focus) el.cardButton.focus();
  }

  function giftUrl() {
    return location.origin + location.pathname + '?gift=1';
  }

  function giveGift() {
    var url = giftUrl();
    var payload = { title: 'Yoursanctuary', text: t('giftShare'), url: url };
    if (navigator.share) {
      navigator.share(payload).catch(noop);
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        state.finaleNoteKey = '';
        if (el.finaleNote) el.finaleNote.textContent = state.lang === 'ru' ? 'Ссылка скопирована.' : 'The link is copied.';
      }).catch(noop);
    }
    track('gift_share', {});
  }

  /* ------------------------------------------------------------------ entry */

  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function fullscreenApi(target) {
    if (!target) return null;
    var names = ['requestFullscreen', 'webkitRequestFullscreen', 'mozRequestFullScreen', 'msRequestFullscreen'];
    for (var i = 0; i < names.length; i += 1) {
      if (typeof target[names[i]] === 'function') return target[names[i]];
    }
    return null;
  }

  function askFullscreen(target, onReject) {
    var ask = fullscreenApi(target);
    if (!ask) return false;
    try {
      var result = ask.call(target);
      if (result && typeof result.catch === 'function') result.catch(onReject || noop);
      return true;
    } catch (_) {
      return false;
    }
  }

  function requestFullscreen() {
    if (isStandalone()) return;
    if (fullscreenElement()) return;
    var root = document.documentElement;
    var body = document.body;
    var fallback = function () {
      if (fullscreenElement()) return;
      askFullscreen(body);
    };
    if (!askFullscreen(root, fallback)) fallback();
  }

  function previewFirstFrame() {
    if (state.locked || state.inside) return false;
    var clips = state.session && state.session.clips ? state.session.clips : null;
    if (!clips || !clips.length) return false;
    var player = window.SanctuaryPlayer;
    if (!player || typeof player.show !== 'function') return false;
    state.firstFrameReady = false;
    if (document.body && document.body.classList) document.body.classList.remove('is-first-frame');
    state.previewing = true;
    player.init();
    player.warm(clips[0]);
    player.show(clips[0], null, { fadeMs: 1 });
    return true;
  }

  function prepareEntrance() {
    if (state.locked || state.inside) return false;
    var clips = buildSession();
    if (!clips.length) return false;
    state.session = { clips: clips };
    state.index = 0;
    state.frameReady = false;
    state.firstFrameReady = false;
    return previewFirstFrame();
  }

  function enter() {
    if (state.locked || state.inside) return;
    window.SanctuaryAudio.unlock();
    if (!startSession()) {
      // No catalog: keep the entrance usable instead of a black screen.
      state.inside = false;
      state.previewing = false;
      if (el.entry) el.entry.hidden = false;
      return;
    }
    requestFullscreen();
    pulse(4);
    track('enter', {});
  }

  function primeEntryAudio() {
    if (!window.SanctuaryAudio) return;
    if (typeof window.SanctuaryAudio.unlock === 'function') window.SanctuaryAudio.unlock();
    var session = state.session;
    var first = session && session.clips && session.clips[0];
    if (!first) return;
    if (typeof window.SanctuaryAudio.warm === 'function') {
      window.SanctuaryAudio.warm(1);
    }
  }

  function bindEntry() {
    on(el.entry, 'touchstart', primeEntryAudio, { passive: true });
    on(el.entry, 'pointerdown', primeEntryAudio, { passive: true });
    on(el.enterBtn, 'touchstart', primeEntryAudio, { passive: true });
    on(el.enterBtn, 'pointerdown', primeEntryAudio, { passive: true });

    on(el.enterBtn, 'touchend', function () {
      window.SanctuaryAudio.unlock();
    }, { passive: true });
    on(el.enterBtn, 'click', function () {
      window.SanctuaryAudio.unlock();
      if (state.locked || state.inside) return;
      enter();
    });

    on(el.enterBtn, 'keydown', function (event) {
      var key = event.key;
      if (key !== 'Enter' && key !== ' ' && key !== 'Spacebar') return;
      if (event.preventDefault) event.preventDefault();
      window.SanctuaryAudio.unlock();
      if (state.locked || state.inside) return;
      enter();
    });

  }

  /* -------------------------------------------------------------- analytics */

  window.trackSanctuaryEvent = window.trackSanctuaryEvent || function (name, props) {
    try {
      if (window.umami && typeof window.umami.track === 'function') window.umami.track(name, props || {});
    } catch (_) {}
  };

  function track(name, props) {
    try { window.trackSanctuaryEvent(name, props); } catch (_) {}
  }

  function attachAnalytics() {
    window.addEventListener('load', function () {
      window.setTimeout(function () {
        try {
          var script = document.createElement('script');
          script.async = true;
          script.src = 'https://cloud.umami.is/script.js';
          script.setAttribute('data-website-id', '98b1238a-4891-4ea4-b7ea-2b054f78a98d');
          script.setAttribute('data-do-not-track', 'true');
          document.head.appendChild(script);
        } catch (_) {}
      }, 3000);
    }, { once: true });
  }

  function attachServiceWorker() {
    window.addEventListener('load', function () {
      window.setTimeout(function () {
        if (!('serviceWorker' in navigator)) return;
        if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;

        var hadController = Boolean(navigator.serviceWorker.controller);
        navigator.serviceWorker.addEventListener('controllerchange', function () {
          if (!hadController || state.swReloading) return;
          hadController = false;
          if (state.inside || state.finaleOpen || document.hidden) {
            state.swUpdatePending = true;
            return;
          }
          state.swReloading = true;
          window.location.reload();
        });

        function watch(worker) {
          if (!worker) return;
          worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              worker.postMessage('SKIP_WAITING');
            }
          });
        }

        navigator.serviceWorker.register('./sw.js?v=82').then(function (registration) {
          if (registration.waiting && navigator.serviceWorker.controller) {
            registration.waiting.postMessage('SKIP_WAITING');
          }
          watch(registration.installing);
          registration.addEventListener('updatefound', function () {
            watch(registration.installing);
          });
        }).catch(noop);
      }, 2000);
    }, { once: true });
  }

  /* ------------------------------------------------------------------- boot */

  function cacheElements() {
    el.stage = byId('stage');
    el.entry = byId('entry');
    el.entryHead = byId('entryHead');
    el.entryTitle = byId('entryTitle');
    el.entryFooter = byId('entryFooter');
    el.entryNote = byId('entryNote');
    el.enterBtn = byId('enterBtn');
    el.enterBtnLabel = byId('enterBtnLabel');
    el.stageControls = byId('stageControls');
    el.stageExit = byId('stageExit');
    el.finaleHome = byId('finaleHome');
    el.stageAudioBtn = byId('stageAudioBtn');
    el.rainGlass = byId('rainGlass');
    el.stageHoldHint = byId('stageHoldHint');
    el.motherThreshold = byId('motherThreshold');
    el.caption = byId('caption');
    el.captionText = byId('captionText');
    el.finale = byId('finale');
    el.finaleTitle = byId('finaleTitle');
    el.finaleEcho = byId('finaleEcho');
    el.finaleNote = byId('finaleNote');
    el.finaleFeedback = byId('finaleFeedback');
    el.finaleFeedbackText = byId('finaleFeedbackText');
    el.finaleFeedbackLink = byId('finaleFeedbackLink');
    el.finaleFeedbackClose = byId('finaleFeedbackClose');
    el.cardButton = byId('cardButton');
    el.cardCanvas = byId('cardCanvas');
    el.giftBtn = byId('giftBtn');
    el.lightbox = byId('lightbox');
    el.lightboxImage = byId('lightboxImage');
    el.lightboxSave = byId('lightboxSave');
    el.lightboxGift = byId('lightboxGift');
    el.lightboxClose = byId('lightboxClose');
    el.entryLock = byId('entryLock');
    el.lockTime = byId('entryLockTime');
    el.lockKicker = byId('entryLockKicker');
    el.lockHint = byId('entryLockHint');
  }

  function readGift() {
    try {
      var params = new URLSearchParams(window.location.search);
      return params.get('gift') === '1';
    } catch (_) {
      return false;
    }
  }

  function boot() {
    cacheElements();
    state.gift = readGift();
    state.muted = storageGet(MUTE_KEY) === '1';
    if (STORY_PREVIEW) document.body.classList.add('is-story-preview');
    if (state.gift) {
      storageRemove(LOCK_KEY);
      state.locked = false;
      state.lockUntil = 0;
    }

    applyLanguage(readLanguage());

    state.lockUntil = readLock();
    if (!state.gift && state.lockUntil > nowMs()) {
      state.locked = true;
    } else {
      state.locked = false;
      if (state.lockUntil && state.lockUntil <= nowMs()) storageRemove(LOCK_KEY);
    }

    window.SanctuaryPlayer.init();
    window.SanctuaryPlayer.onStart = startPendingAudio;
    window.SanctuaryPlayer.onReady = handleFrameReady;
    window.SanctuaryPlayer.onError = handleFrameError;
    if (window.SanctuaryAudio) {
      if (window.SanctuaryAudio.setMuted) window.SanctuaryAudio.setMuted(state.muted);
    }
    window.SanctuaryMist.init({});
    bindEntry();
    bindGestures();
    bindFinale();
    attachAnalytics();
    attachServiceWorker();

    renderLanguage();
    startPresence();
    on(document, 'visibilitychange', function () {
      if (document.hidden) {
        suspendRuntime();
        return;
      }
      resumeRuntime();
    });
    on(window, 'pagehide', function () {
      suspendRuntime();
    });
    on(window, 'pageshow', function (event) {
      if (event && event.persisted) resumeRuntime();
    });
    on(window, 'blur', function () {
      if (!document.hidden) suspendRuntime();
    });
    on(window, 'focus', function () {
      if (!document.hidden) resumeRuntime();
    });

    if (state.locked) {
      lockEntry();
    } else {
      if (el.entryLock) el.entryLock.hidden = true;
      if (el.entryHead) el.entryHead.hidden = false;
      prepareEntrance();
    }

    track('boot', { lang: state.lang, gift: state.gift, locked: state.locked });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
