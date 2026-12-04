/* Yoursanctuary — application shell. */
(function () {
  'use strict';

  var LOCK_MS = 2 * 60 * 60 * 1000;
  var LOCK_KEY = 'sanctuary.door.until';
  var LANG_KEY = 'sanctuary.lang';
  var MUTE_KEY = 'sanctuary.muted';
  var HOLD_DELAY_MS = 250;
  var SWIPE_MIN = 42;
  var ENTRY_SWIPE = -45;
  var PRESENCE_MIN = 940;
  var PRESENCE_MAX = 1780;
  var PRESENCE_DELTAS = [-3, -2, -1, 1, 2, 3, 4];
  var PRESENCE_MIN_DELAY = 6000;
  var PRESENCE_MAX_DELAY = 11000;
  var FAST_FRAME_MS = 1800;
  var DEEP_FADE_MS = 920;
  var THRESHOLD_MS = 2400;
  var TOTAL = 20;
  var ACT_SCENES = 20;
  var MIST_INDEX = 4;
  var RAIN_INDEX = -1;
  var DROP_INDEX = 12;
  var PROD_ROUTE = Boolean(window.VIDEOS_PROD_02 && window.VIDEOS_PROD_02.length);
  var RAIN_CUT_MS = 1;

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
    rainActive: false,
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
      subtitle: 'A journey back to yourself',
      prompt: 'TOUCH TO ENTER THE SANCTUARY',
      enter: 'ENTER',
      enterLabel: 'Enter the sanctuary',
      portalLabel: 'Touch to enter the sanctuary',
      presence: 'IN SILENCE NOW',
      stageAudio: 'AUDIO • NOCTURNE DREAM',
      stageAudioOff: 'AUDIO • SILENCED',
      stageAudioAria: 'Mute or unmute ambient sound',
      stageHold: 'HOLD TO PAUSE',
      stagePaused: 'PAUSED • RESUME',
      motherThreshold: 'No path, no bounds. Only the depths.',
      fullscreen: 'FULL SCREEN',
      fullscreenExit: 'EXIT FULL SCREEN',
      fullscreenAria: 'Enter or leave full screen',
      iosFullscreenHint: 'In Safari tap “Aa” in the address bar → “Hide Toolbar”',
      scene: 'SCENE',
      act: 'ACT',
      archetypes: {
        entry: 'ENTRY',
        shadow: 'SHADOW',
        abyss: 'ABYSS',
        threshold: 'THRESHOLD',
        awakening: 'AWAKENING',
        integration: 'INTEGRATION',
        path: 'PATH',
        horizon: 'HORIZON'
      },
      finaleCycle: 'ACT I COMPLETED · 20 OF 20',
      finaleTitle: 'THE JOURNEY IS COMPLETE',
      finaleArchive: 'ARCHIVE NO.',
      finaleCardCycle: 'ACT I · SCENE 20',
      finaleCardTitle: 'NIAGARA',
      finaleCompleted: 'COMPLETED',
      finaleEcho: {
        held: '“You ceased resisting the current — and the depths received you.”',
        quick: '“You moved like wind over water, touching only the peaks of stillness.”',
        even: '“Your journey had its own steady rhythm, unhurried and clear.”'
      },
      gift: 'Give silence',
      restart: 'Enter again',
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
      subtitle: 'Путешествие к себе',
      prompt: 'КОСНИТЕСЬ, ЧТОБЫ ВОЙТИ',
      enter: 'ВОЙТИ',
      enterLabel: 'Войти в пространство',
      portalLabel: 'Коснитесь, чтобы войти в пространство',
      presence: 'СЕЙЧАС В ТИШИНЕ',
      stageAudio: 'ЗВУК • СУМЕРЕЧНЫЙ ДРИМ',
      stageAudioOff: 'ЗВУК • ОТКЛЮЧЁН',
      stageAudioAria: 'Выключить или включить звук',
      stageHold: 'УДЕРЖИВАЙТЕ ДЛЯ ПАУЗЫ',
      stagePaused: 'ПАУЗА • ПРОДОЛЖИТЬ',
      motherThreshold: 'Там нет ни пути, ни границ. Только глубина.',
      fullscreen: 'ПОЛНЫЙ ЭКРАН',
      fullscreenExit: 'ВЫЙТИ ИЗ ПОЛНОГО ЭКРАНА',
      fullscreenAria: 'Открыть или закрыть полноэкранный режим',
      iosFullscreenHint: 'В Safari нажмите «Aa» в адресной строке → «Скрыть панель инструментов»',
      scene: 'СЦЕНА',
      act: 'АКТ',
      archetypes: {
        entry: 'ВХОД',
        shadow: 'ТЕНЬ',
        abyss: 'БЕЗДНА',
        threshold: 'ПОРОГ',
        awakening: 'ПРОБУЖДЕНИЕ',
        integration: 'ИНТЕГРАЦИЯ',
        path: 'ПУТЬ',
        horizon: 'ГОРИЗОНТ'
      },
      finaleCycle: 'АКТ I ЗАВЕРШЁН · 20 ИЗ 20',
      finaleTitle: 'ПУТЬ ЗАВЕРШЁН',
      finaleArchive: 'АРХИВ №',
      finaleCardCycle: 'АКТ I · СЦЕНА 20',
      finaleCardTitle: 'НИАГАРА',
      finaleCompleted: 'ЗАВЕРШЕНО',
      finaleEcho: {
        held: '«Ты перестал сопротивляться течению — и глубина приняла тебя.»',
        quick: '«Ты шёл как ветер над водой, касаясь лишь вершин тишины.»',
        even: '«У твоего пути был свой ровный ритм — неторопливый и ясный.»'
      },
      gift: 'Подарить тишину',
      restart: 'Войти снова',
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

  var STAGE_AUDIO_COPY = {
    shadow: {
      en: 'AUDIO • FOREST WIND',
      ru: 'ЗВУК • ЛЕСНОЙ ВЕТЕР'
    },
    fog: {
      en: 'AUDIO • FOREST WIND',
      ru: 'ЗВУК • ЛЕСНОЙ ВЕТЕР'
    },
    rain: {
      en: 'AUDIO • FOREST WIND',
      ru: 'ЗВУК • ЛЕСНОЙ ВЕТЕР'
    },
    trickster_abyss: {
      en: 'AUDIO • DEEP WATER',
      ru: 'ЗВУК • ГЛУБОКАЯ ВОДА'
    },
    water: {
      en: 'AUDIO • DEEP WATER',
      ru: 'ЗВУК • ГЛУБОКАЯ ВОДА'
    },
    calm: {
      en: 'AUDIO • CALM STREAM',
      ru: 'ЗВУК • ТИХАЯ ВОДА'
    },
    path: {
      en: 'AUDIO • OPEN SHORE',
      ru: 'ЗВУК • ОТКРЫТЫЙ БЕРЕГ'
    },
    road: {
      en: 'AUDIO • OPEN SHORE',
      ru: 'ЗВУК • ОТКРЫТЫЙ БЕРЕГ'
    },
    space: {
      en: 'AUDIO • OPEN SHORE',
      ru: 'ЗВУК • ОТКРЫТЫЙ БЕРЕГ'
    }
  };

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
    return 'en';
  }

  function applyLanguage(lang, persist) {
    state.lang = lang === 'ru' ? 'ru' : 'en';
    document.documentElement.lang = state.lang;
    if (persist) storageSet(LANG_KEY, state.lang);
    renderLanguage();
  }

  function renderLanguage() {
    var pack = I18N[state.lang] || I18N.en;
    if (el.lang) {
      Array.prototype.forEach.call(el.lang.querySelectorAll('[data-lang]'), function (node) {
        var active = node.getAttribute('data-lang') === state.lang;
        node.classList.toggle('is-active', active);
        node.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    if (el.entryTitle) el.entryTitle.textContent = pack.brand;
    if (el.entrySubtitle) el.entrySubtitle.textContent = pack.subtitle;
    if (el.entryCompass) el.entryCompass.setAttribute('aria-label', pack.enterLabel || pack.portalLabel);
    if (el.iosSheetStep) el.iosSheetStep.textContent = pack.iosFullscreenHint;
    if (el.entryNote) {
      el.entryNote.textContent = state.gift ? pack.giftLine : '';
      el.entryNote.hidden = !state.gift;
    }
    applyMutedState();
    applyPausedState();
    if (el.finaleCycle) el.finaleCycle.textContent = pack.finaleCycle;
    if (el.finaleTitle) el.finaleTitle.textContent = pack.finaleTitle;
    if (el.finaleArchive) el.finaleArchive.textContent = archiveLabel();
    if (el.finaleCardCycle) el.finaleCardCycle.textContent = pack.finaleCardCycle;
    if (el.finaleCardTitle) el.finaleCardTitle.textContent = pack.finaleCardTitle;
    if (el.finaleCardStamp) el.finaleCardStamp.textContent = completionStamp();
    if (el.finaleEcho) el.finaleEcho.textContent = finaleEchoText();
    if (el.finaleFeedbackText) el.finaleFeedbackText.textContent = pack.feedbackPrompt;
    if (el.motherThreshold && el.motherThreshold.classList.contains('is-visible')) {
      el.motherThreshold.textContent = pack.motherThreshold;
    }
    if (el.giftBtn) el.giftBtn.textContent = pack.gift;
    if (el.restartBtn) el.restartBtn.textContent = pack.restart;
    if (el.lightboxGift) el.lightboxGift.textContent = pack.gift;
    if (el.cardButton) el.cardButton.setAttribute('aria-label', pack.cardOpen);
    if (el.lightboxSave) el.lightboxSave.textContent = pack.save;
    renderEntryLabel();
    if (el.finaleNote) {
      if (state.finaleNoteKey) el.finaleNote.textContent = t(state.finaleNoteKey);
    }
    if (el.lockKicker) el.lockKicker.textContent = pack.lockKicker;
    if (el.lockHint) el.lockHint.textContent = pack.lockHint;
    if (state.session && !state.finaleOpen && !state.storyActive) updateCaption(state.session.clips[state.index]);
    var clip = state.session && state.session.clips[state.index];
    updateStageHud(state.index, clip || null);
    renderEntryFooter();
    updateLockText();
    drawArtifactCard();
  }

  /* --------------------------------------------------------------- session */

  function sceneTotal() {
    var clips = state.session && state.session.clips ? state.session.clips : null;
    if (clips && clips.length) return clips.length;
    var list = window.VIDEOS_PROD_02;
    return list && list.length ? list.length : TOTAL;
  }

  function pad2(value) {
    var number = Math.max(0, Number(value) || 0);
    return (number < 10 ? '0' : '') + number;
  }

  function pad3(value) {
    var number = Math.max(0, Math.round(Number(value) || 0));
    return ('00' + number).slice(-3);
  }

  function buildStageProgress() {
    if (!el.stageProgress) return;
    if (el.stageProgress.children.length === ACT_SCENES) return;
    el.stageProgress.innerHTML = '';
    for (var i = 0; i < ACT_SCENES; i += 1) {
      var tick = document.createElement('span');
      tick.className = 'stage-progress-tick';
      el.stageProgress.appendChild(tick);
    }
  }

  function updateStageHud(index, clip) {
    var pack = I18N[state.lang] || I18N.en;
    var total = sceneTotal();
    buildStageProgress();
    var current = clamp(Number(index) || 0, 0, total - 1);
    if (el.stageCounterCurrent) el.stageCounterCurrent.textContent = pad2(current + 1);
    if (el.stageCounterTotal) el.stageCounterTotal.textContent = ' / ' + pad2(total);
    var stage = clip && clip.stage ? clip.stage : 'entry';
    if (el.stageArchetype) {
      el.stageArchetype.textContent = (pack.archetypes && pack.archetypes[stage]) || '';
    }
    var act = current < ACT_SCENES ? 1 : 2;
    var inAct = current - (act === 1 ? 0 : ACT_SCENES);
    if (el.stageSceneMeta) {
      el.stageSceneMeta.textContent = pack.scene + ' ' + pad2(current + 1) + ' • '
        + pack.act + ' ' + (act === 1 ? 'I' : 'II');
    }
    if (el.stageProgress) {
      var ticks = el.stageProgress.children;
      var active = Math.floor(inAct * ticks.length / ACT_SCENES);
      for (var i = 0; i < ticks.length; i += 1) {
        ticks[i].classList.toggle('is-on', i <= active);
      }
    }
  }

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

  function audioPhase() {
    var id = '';
    try {
      if (window.SanctuaryAudio && typeof window.SanctuaryAudio.current === 'function') {
        id = String(window.SanctuaryAudio.current() || '');
      }
    } catch (_) {}
    if (id === 'part1') return 'shadow';
    if (id === 'part2') return 'trickster_abyss';
    if (id === 'part3') return 'trickster_abyss';
    if (id === 'part4') return 'calm';
    if (id === 'part5') return 'path';
    return '';
  }

  function stageAudioText(clip) {
    var pack = I18N[state.lang] || I18N.en;
    if (state.muted) return pack.stageAudioOff;
    var category = clip && clip.soundCategory ? String(clip.soundCategory) : '';
    var stage = clip && clip.stage ? String(clip.stage) : '';
    var phase = stagePhase(stage) || audioPhase();
    var copy = STAGE_AUDIO_COPY[phase] || STAGE_AUDIO_COPY[category] || STAGE_AUDIO_COPY[stage];
    if (copy) return copy[state.lang] || copy.en;
    return pack.stageAudio;
  }

  function updateStageAudio(clip) {
    if (!el.stageAudioLabel) return;
    el.stageAudioLabel.textContent = stageAudioText(clip || currentClip());
  }

  function applyMutedState() {
    var pack = I18N[state.lang] || I18N.en;
    updateStageAudio(currentClip());
    if (el.stageAudioBtn) {
      el.stageAudioBtn.classList.toggle('is-muted', state.muted);
      el.stageAudioBtn.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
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
      pauseDrops('paused');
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

  function suspendRuntime(reason) {
    endHold(false);
    state.pointer = null;
    window.clearTimeout(state.audioTimer);
    window.clearTimeout(state.warmTimer);
    state.audioTimer = 0;
    state.warmTimer = 0;
    pauseMistAdvance();
    if (reason === 'blur') finishDropGesture('blur');
    else pauseDrops();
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
    if (state.inside) syncRain();
    syncDrops();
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
    var list = window.VIDEOS_PROD_02;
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
    var clips = state.session && state.session.clips ? state.session.clips : buildSession();
    if (!clips.length) return false;
    clearFrameTimers();
    cancelMistAdvance();
    stopRain();
    stopDrops();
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
    state.kind = 'even';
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
    updateEntryControlVisibility();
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
    window.clearTimeout(state.audioTimer);
    state.audioTimer = 0;
    if (state.paused || document.hidden) return;
    if (clip && clip !== currentClip()) return;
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
    if (state.index === RAIN_INDEX) revealRain();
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
    if (state.paused) {
      state.pendingFrameError = clip;
      return;
    }
    if (state.storyActive || mistActive()) return;
    clearFrameTimers();
    state.audioPending = null;
    state.mistPending = false;
    track('frame_error', { index: state.index + 1, scene: clip && clip.id });
    if (!state.session || state.index >= state.session.clips.length - 1) {
      endSession();
      return;
    }
    showFrame(state.index + 1, { fadeMs: 220 });
  }

  function showFrame(index, options) {
    var opts = options || {};
    if (!state.session) return;
    if (state.held) endHold(false);
    var clips = state.session.clips;
    if (index < 0 || index >= clips.length) return;
    stopRain();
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
    var fadeMs = opts.fadeMs || 320;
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
    state.audioPending = state.muted ? null : {
      scene: index + 1
    };
    window.SanctuaryPlayer.show(clip, following, { fadeMs: fadeMs });
    if (index === DROP_INDEX) startDrops();
    else stopDrops();
    if (index === RAIN_INDEX) startRain();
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
    } else {
      updateCaption(clip, index);
    }
    updateStageHud(index, clip);
    updateStageAudio(clip);
    if (previousIndex === MIST_INDEX && index === MIST_INDEX + 1) showMotherThreshold();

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

  function nextFrame(options) {
    if (state.paused) return;
    if (state.storyActive) return;
    if (dropsBlocking()) return;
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
      if (state.index === RAIN_INDEX && nextIndex === RAIN_INDEX + 1) nextOptions.fadeMs = RAIN_CUT_MS;
      else if (quick && isViscousFrame(nextClip)) nextOptions.fadeMs = DEEP_FADE_MS;
    }
    showFrame(nextIndex, nextOptions);
  }

  function previousFrame() {
    if (state.paused) return;
    if (state.storyActive) return;
    if (dropsBlocking()) return;
    if (!state.session) return;
    if (state.index <= 0) return;
    showFrame(state.index - 1, { skipMist: state.mistDone, fadeMs: 320 });
  }

  function captionForClip(clip, index, lang) {
    if (state.drops && state.drops.remaining > 0) {
      var gathered = state.drops.targets.length - state.drops.remaining;
      if (gathered) return gathered + '/' + state.drops.targets.length;
      return lang === 'ru' ? 'Собери капли движением по стеклу' : 'Brush the glass to gather the drops';
    }
    if (clip && (clip.caption_en || clip.caption_ru)) {
      if (lang === 'ru') return clip.caption_ru || clip.caption_en || '';
      return clip.caption_en || clip.caption_ru || '';
    }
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
    if (!el.captionText) return;
    var index = typeof frameIndex === 'number' ? frameIndex : state.index;
    var text = captionForClip(clip || currentClip(), index, state.lang);
    if (!text) {
      hideCaption();
      return;
    }
    el.captionText.textContent = text;
    if (el.caption) {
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

  /* ------------------------------------------------------------------ rain */

  function stopRain() {
    state.rainActive = false;
    if (!window.SanctuaryRain) return;
    if (typeof window.SanctuaryRain.isActive === 'function' && window.SanctuaryRain.isActive()) {
      window.SanctuaryRain.stop();
    }
  }

  function startRain() {
    state.rainActive = false;
    if (!window.SanctuaryRain || state.index !== RAIN_INDEX) return false;
    var started = window.SanctuaryRain.start({
      source: rainSource,
      onGesturePrime: function () {
        if (window.SanctuaryAudio) window.SanctuaryAudio.unlock();
      },
      onStart: function () {
        state.rainActive = true;
        track('rain_start', { frame: state.index + 1 });
      }
    });
    if (started === false) return false;
    state.rainActive = true;
    return true;
  }

  function rainFollowing() {
    return state.session && state.session.clips ? state.session.clips[state.index + 1] || null : null;
  }

  function rainSource() {
    var following = rainFollowing();
    if (!following || !window.SanctuaryPlayer || typeof window.SanctuaryPlayer.nextReady !== 'function') return null;
    return window.SanctuaryPlayer.nextReady(following) || null;
  }

  function revealRain() {
    if (!state.inside || state.finaleOpen || state.index !== RAIN_INDEX) return false;
    if (!state.rainActive || !window.SanctuaryRain || typeof window.SanctuaryRain.reveal !== 'function') return false;
    return window.SanctuaryRain.reveal() !== false;
  }

  function syncRain() {
    if (!state.inside || state.finaleOpen || state.index !== RAIN_INDEX) {
      if (state.rainActive) stopRain();
      return false;
    }
    if (!state.rainActive) startRain();
    if (state.frameReady) revealRain();
    return state.rainActive;
  }

  function rainTap(x, y) {
    if (!window.SanctuaryRain || state.index !== RAIN_INDEX) return false;
    if (typeof window.SanctuaryRain.isActive === 'function' && !window.SanctuaryRain.isActive()) return false;
    window.SanctuaryRain.tap(x, y, rainSource());
    return true;
  }

  /* ----------------------------------------------------------------- drops */

  var DROP_SPOTS = [
    [0.28, 0.24], [0.68, 0.20], [0.38, 0.44],
    [0.72, 0.50], [0.26, 0.68], [0.62, 0.76]
  ];
  var DROP_SPECK_COUNT = 132;
  var DROP_TRICKLE_COUNT = 9;
  var DROP_TRAIL_MAX = 28;
  var DROP_TRAIL_MS = 900;
  var DROP_MERGE_MS = 240;
  var DROP_MAX_RADIUS = 78;
  var DROP_GRAB_PAD = 14;
  var DROP_MERGE_LIMIT = 6;
  var DROP_FRAME_MS = 33;

  function pointerGestures() {
    return typeof window.PointerEvent !== 'undefined';
  }

  function touchGestures() {
    return ('ontouchstart' in window) || Number(navigator.maxTouchPoints) > 0;
  }

  function dropContext() {
    if (!el.drops || typeof el.drops.getContext !== 'function') return null;
    var ctx = null;
    try { ctx = el.drops.getContext('2d'); } catch (_) { return null; }
    if (!ctx) return null;
    var rect = null;
    try { rect = el.drops.getBoundingClientRect ? el.drops.getBoundingClientRect() : null; } catch (_) { rect = null; }
    var host = null;
    try { host = el.stage && el.stage.getBoundingClientRect ? el.stage.getBoundingClientRect() : null; } catch (_) { host = null; }
    var width = Math.max(1, Math.round((rect && rect.width) || (host && host.width) ||
      window.innerWidth || 1));
    var height = Math.max(1, Math.round((rect && rect.height) || (host && host.height) ||
      window.innerHeight || 1));
    var ratio = Math.min(2, Math.max(1, Number(window.devicePixelRatio) || 1));
    var pixelWidth = Math.round(width * ratio);
    var pixelHeight = Math.round(height * ratio);
    try {
      if (el.drops.width !== pixelWidth) el.drops.width = pixelWidth;
      if (el.drops.height !== pixelHeight) el.drops.height = pixelHeight;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    } catch (_) {
      return null;
    }
    return { ctx: ctx, width: width, height: height, ratio: ratio };
  }

  function dropRadius(index, width, height) {
    return clamp(Math.min(width, height) * 0.032, 22, 32) + (index % 3) * 2;
  }

  function seedGlassSpecks() {
    var rand = seededRandom(1313);
    var specks = [];
    for (var i = 0; i < DROP_SPECK_COUNT; i += 1) {
      var radius = 0.8 + Math.pow(rand(), 2) * 3.0;
      specks.push({
        x: rand(),
        y: rand(),
        r: radius,
        a: 0.35 + radius * 0.09
      });
    }
    return specks;
  }

  function seedGlassTrickles() {
    var rand = seededRandom(9109);
    var trickles = [];
    for (var i = 0; i < DROP_TRICKLE_COUNT; i += 1) {
      trickles.push({
        x: rand(),
        y: rand(),
        r: 1.7 + rand() * 2.6,
        speed: 11 + rand() * 17
      });
    }
    return trickles;
  }

  function buildGlassSprite() {
    var sprite = document.createElement('canvas');
    if (!sprite || typeof sprite.getContext !== 'function') return null;
    sprite.width = 72;
    sprite.height = 72;
    var ink = null;
    try { ink = sprite.getContext('2d'); } catch (_) { return null; }
    if (!ink || typeof ink.translate !== 'function') return null;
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
    return sprite;
  }

  function drawGlassDrop(ctx, drops, x, y, r, stretch, alpha) {
    if (!(r > 0) || !drops || !drops.sprite) return;
    var edge = r * 1.38;
    var height = edge * (stretch || 1);
    ctx.globalAlpha = typeof alpha === 'number' ? alpha : 1;
    ctx.drawImage(drops.sprite, x - edge, y - height, edge * 2, height * 2);
    ctx.globalAlpha = 1;
  }

  function drawGlassPane(ctx, drops, width, height, ratio) {
    if (!drops || !drops.sprite) return;
    var scale = ratio || 1;
    if (!drops.pane || typeof drops.pane.getContext !== 'function') {
      drops.pane = document.createElement('canvas');
      drops.paneContext = drops.pane && typeof drops.pane.getContext === 'function'
        ? drops.pane.getContext('2d') : null;
    }
    var pane = drops.pane;
    var paneContext = drops.paneContext;
    if (!paneContext) return;
    var pixelWidth = Math.max(1, Math.round(width * scale));
    var pixelHeight = Math.max(1, Math.round(height * scale));
    if (pane.width !== pixelWidth || pane.height !== pixelHeight) {
      pane.width = pixelWidth;
      pane.height = pixelHeight;
      paneContext.setTransform(scale, 0, 0, scale, 0, 0);
      paneContext.clearRect(0, 0, width, height);
      var reflection = paneContext.createLinearGradient(0, 0, width, height * 0.7);
      reflection.addColorStop(0, 'rgba(178, 212, 200, 0.10)');
      reflection.addColorStop(0.27, 'rgba(178, 212, 200, 0.02)');
      reflection.addColorStop(0.56, 'rgba(225, 246, 237, 0.05)');
      reflection.addColorStop(1, 'rgba(178, 212, 200, 0)');
      paneContext.fillStyle = reflection;
      paneContext.fillRect(0, 0, width, height);
      drops.small.forEach(function (drop) {
        var radius = drop.r * 1.38;
        paneContext.globalAlpha = drop.a;
        paneContext.drawImage(drops.sprite,
          drop.x * width - radius, drop.y * height - radius,
          radius * 2, radius * 2);
      });
      paneContext.globalAlpha = 1;
    }
    ctx.drawImage(pane, 0, 0, width, height);
  }

  function drawGlassTrickles(ctx, drops, width, height, step, reduced) {
    drops.trickles.forEach(function (drop) {
      var x = drop.x * width;
      if (!reduced && drop.speed) {
        drop.y += drop.speed * step / height;
        if (drop.y > 1.04) drop.y = -0.035;
        var bottom = drop.y * height;
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(0.65, drop.r * 0.34);
        ctx.strokeStyle = 'rgba(204, 239, 225, 0.49)';
        ctx.beginPath();
        ctx.moveTo(x, bottom - drop.r * 5);
        ctx.lineTo(x, bottom - drop.r * 0.7);
        ctx.stroke();
      }
      drawGlassDrop(ctx, drops, x, drop.y * height, drop.r,
        drop.speed ? 1.34 : 1, 0.52);
    });
  }

  function drawDropTrail(ctx, drops) {
    var trail = drops.trail;
    if (trail.length < 2) return;
    var now = nowMs();
    var span = trail.length - 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var i = 1; i < trail.length; i += 1) {
      var from = trail[i - 1];
      var to = trail[i];
      var fade = 1 - (now - to.t) / DROP_TRAIL_MS;
      if (fade <= 0) continue;
      var head = i / span;
      var width = Math.max(0.7, to.w * (0.22 + 0.78 * head) * fade);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.lineWidth = width;
      ctx.strokeStyle = 'rgba(226, 240, 250, ' + (0.16 * fade * (0.4 + 0.6 * head)).toFixed(3) + ')';
      ctx.stroke();
    }
  }

  function drawDropMerges(ctx, drops) {
    if (!drops.merges.length) return;
    var now = nowMs();
    drops.merges.forEach(function (merge) {
      var life = 1 - (now - merge.t) / DROP_MERGE_MS;
      if (life <= 0) return;
      drawGlassDrop(ctx, drops, merge.x2, merge.y2,
        merge.r2 * (0.35 + 0.65 * life), 1, life * 0.85);
      ctx.beginPath();
      ctx.moveTo(merge.x1, merge.y1);
      ctx.quadraticCurveTo(
        (merge.x1 + merge.x2) / 2, (merge.y1 + merge.y2) / 2 - Math.min(merge.r1, merge.r2) * 0.35,
        merge.x2, merge.y2
      );
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1, Math.min(merge.r1, merge.r2) * 0.7 * life);
      ctx.strokeStyle = 'rgba(226, 240, 250, ' + (0.22 * life).toFixed(3) + ')';
      ctx.stroke();
    });
  }

  function drawDrops() {
    var drops = state.drops;
    if (!drops || !drops.active) return;
    var frame = dropContext();
    if (!frame) {
      if (state.drops === drops) stopDrops();
      return;
    }
    var ctx = frame.ctx;
    var now = nowMs();
    var step = drops.lastFrame ? Math.min(0.06, (now - drops.lastFrame) / 1000) : 0;
    drops.lastFrame = now;
    ctx.clearRect(0, 0, frame.width, frame.height);
    drawGlassPane(ctx, drops, frame.width, frame.height, frame.ratio);
    drawGlassTrickles(ctx, drops, frame.width, frame.height, step, drops.reduced);
    drawDropTrail(ctx, drops);
    drops.targets.forEach(function (drop) {
      if (drop.collected) return;
      drawGlassDrop(ctx, drops, drop.x, drop.y, drop.r, 1, 1);
    });
    drawDropMerges(ctx, drops);
    if (drops.held) drawGlassDrop(ctx, drops, drops.held.x, drops.held.y, drops.held.r, 1.12, 1);
    else if (drops.resting) {
      drawGlassDrop(ctx, drops, drops.resting.x, drops.resting.y, drops.resting.r, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  function requestDropsFrame() {
    var drops = state.drops;
    if (!drops || !drops.active || drops.frame || drops.reduced) return;
    if (typeof window.requestAnimationFrame === 'function') {
      drops.frameNative = true;
      drops.frame = window.requestAnimationFrame(dropsFrame);
    } else {
      drops.frameNative = false;
      drops.frame = window.setTimeout(dropsFrame, 16);
    }
  }

  function cancelDropsFrame(drops) {
    var target = drops || state.drops;
    if (!target || !target.frame) return;
    var frame = target.frame;
    target.frame = 0;
    if (target.frameNative && typeof window.cancelAnimationFrame === 'function') {
      try { window.cancelAnimationFrame(frame); } catch (_) {}
    } else {
      window.clearTimeout(frame);
    }
    target.frameNative = false;
  }

  function dropsFrame() {
    var drops = state.drops;
    if (!drops) return;
    drops.frame = 0;
    if (!drops.active) return;
    var now = nowMs();
    if (drops.trail.length) {
      drops.trail = drops.trail.filter(function (point) { return now - point.t < DROP_TRAIL_MS; });
    }
    if (drops.merges.length) {
      drops.merges = drops.merges.filter(function (merge) { return now - merge.t < DROP_MERGE_MS; });
    }
    if (now - drops.lastDraw >= DROP_FRAME_MS) {
      try { drawDrops(); } catch (_) { stopDrops(); return; }
      drops.lastDraw = now;
    }
    if (drops.active) requestDropsFrame();
  }

  function dropsGestureReady() {
    return Boolean(
      state.drops && state.drops.active && !state.drops.complete &&
      state.inside && !state.finaleOpen && !state.paused && state.drops.remaining > 0
    );
  }

  function dropsBlocking() {
    var drops = state.drops;
    if (!drops || !drops.active) return false;
    return drops.remaining > 0 || drops.dragging;
  }

  function prefersReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function startDrops() {
    stopDrops();
    if (!PROD_ROUTE || state.index !== DROP_INDEX || !el.drops) return false;
    el.drops.hidden = false;
    el.drops.classList.add('is-active');
    el.drops.classList.remove('is-complete');
    el.drops.setAttribute('aria-hidden', 'false');
    var frame = dropContext();
    if (!frame) {
      stopDrops();
      return false;
    }
    var targets = DROP_SPOTS.map(function (spot, index) {
      return {
        x: spot[0] * frame.width,
        y: spot[1] * frame.height,
        r: dropRadius(index, frame.width, frame.height),
        collected: false
      };
    });
    state.drops = {
      targets: targets,
      small: seedGlassSpecks(),
      trickles: seedGlassTrickles(),
      sprite: buildGlassSprite(),
      pane: null,
      paneContext: null,
      reduced: prefersReducedMotion(),
      remaining: targets.length,
      width: frame.width,
      height: frame.height,
      dragging: false,
      held: null,
      pointerId: null,
      touchId: null,
      captured: false,
      lastX: null,
      lastY: null,
      active: true,
      complete: false,
      frame: 0,
      frameNative: false,
      hideTimer: 0,
      resizeTimer: 0,
      trail: [],
      merges: [],
      resting: null,
      picked: 0,
      merged: 0,
      lastDraw: 0,
      lastFrame: 0
    };
    try {
      drawDrops();
      state.drops.lastDraw = nowMs();
      requestDropsFrame();
    } catch (_) {
      stopDrops();
      return false;
    }
    if (!state.drops) return false;
    if (!state.drops.sprite) {
      stopDrops();
      return false;
    }
    track('drops_start', { frame: state.index + 1, drops: targets.length });
    return true;
  }

  function stopDrops() {
    var drops = state.drops;
    if (drops) {
      drops.active = false;
      drops.captured = false;
      window.clearTimeout(drops.hideTimer);
      window.clearTimeout(drops.resizeTimer);
      cancelDropsFrame(drops);
      state.drops = null;
    }
    if (!el.drops) return;
    el.drops.classList.remove('is-active', 'is-complete');
    el.drops.hidden = true;
    el.drops.setAttribute('aria-hidden', 'true');
  }

  function completeDrops() {
    var drops = state.drops;
    if (!drops || drops.complete) return;
    drops.complete = true;
    el.drops.classList.remove('is-active');
    el.drops.classList.add('is-complete');
    window.clearTimeout(drops.hideTimer);
    drops.hideTimer = window.setTimeout(function () {
      if (!state.drops || state.drops !== drops) return;
      drops.hideTimer = 0;
      drops.active = false;
      cancelDropsFrame(drops);
      el.drops.classList.remove('is-complete');
      el.drops.hidden = true;
      el.drops.setAttribute('aria-hidden', 'true');
      if (state.drops === drops) state.drops = null;
    }, 900);
    track('drops_cleared', { frame: state.index + 1 });
  }

  function finishDropGesture(reason) {
    var drops = state.drops;
    if (!drops) return false;
    var wasDragging = drops.dragging;
    if (wasDragging && drops.held && drops.remaining <= 0) {
      drops.resting = { x: drops.held.x, y: drops.held.y, r: drops.held.r };
    }
    drops.dragging = false;
    drops.held = null;
    drops.pointerId = null;
    drops.touchId = null;
    drops.captured = false;
    drops.lastX = null;
    drops.lastY = null;
    if (!wasDragging) return false;
    track('drop_release', { reason: reason || 'up', remaining: drops.remaining });
    try { drawDrops(); } catch (_) {}
    requestDropsFrame();
    if (drops.remaining <= 0) completeDrops();
    return true;
  }

  function pauseDrops(reason) {
    var drops = state.drops;
    if (!drops) return;
    finishDropGesture(reason || 'hidden');
    window.clearTimeout(drops.resizeTimer);
    drops.resizeTimer = 0;
    drops.trail.length = 0;
    drops.merges.length = 0;
    cancelDropsFrame(drops);
    if (!document.hidden) {
      try { drawDrops(); } catch (_) {}
    }
  }

  function syncDrops() {
    if (!state.drops) return false;
    if (!state.inside || state.finaleOpen || state.index !== DROP_INDEX) {
      stopDrops();
      return false;
    }
    resizeDrops();
    return Boolean(state.drops);
  }

  function resizeDrops() {
    var drops = state.drops;
    if (!drops || !drops.active) return;
    var oldWidth = drops.width || 1;
    var oldHeight = drops.height || 1;
    var frame = dropContext();
    if (!frame) {
      stopDrops();
      return;
    }
    if (frame.width === oldWidth && frame.height === oldHeight) {
      drawDrops();
      requestDropsFrame();
      return;
    }
    if (drops.dragging) finishDropGesture('viewport');
    cancelDropsFrame(drops);
    drops.trail.length = 0;
    drops.merges.length = 0;
    var scaleX = frame.width / oldWidth;
    var scaleY = frame.height / oldHeight;
    var scaleR = Math.min(scaleX, scaleY);
    drops.targets.forEach(function (drop, index) {
      drop.x *= scaleX;
      drop.y *= scaleY;
      drop.r = dropRadius(index, frame.width, frame.height);
    });
    if (drops.resting) {
      drops.resting.x *= scaleX;
      drops.resting.y *= scaleY;
      drops.resting.r *= scaleR;
    }
    drops.width = frame.width;
    drops.height = frame.height;
    drawDrops();
    requestDropsFrame();
  }

  function scheduleDropsViewport() {
    var drops = state.drops;
    if (!drops || document.hidden) return;
    window.clearTimeout(drops.resizeTimer);
    drops.resizeTimer = window.setTimeout(function () {
      if (state.drops !== drops) return;
      drops.resizeTimer = 0;
      resizeDrops();
    }, 120);
  }

  function dropSegmentHit(startX, startY, endX, endY, target, reach) {
    var dx = endX - startX;
    var dy = endY - startY;
    var length = dx * dx + dy * dy;
    var t = length > 0 ? clamp(((target.x - startX) * dx + (target.y - startY) * dy) / length, 0, 1) : 0;
    var offsetX = startX + dx * t - target.x;
    var offsetY = startY + dy * t - target.y;
    return offsetX * offsetX + offsetY * offsetY <= reach * reach;
  }

  function pushDropTrail(drops, x, y) {
    var held = drops.held;
    if (!held) return;
    var last = drops.trail[drops.trail.length - 1];
    if (last) {
      var dx = x - last.x;
      var dy = y - last.y;
      if (dx * dx + dy * dy < 9) {
        last.t = nowMs();
        last.w = Math.max(2, held.r * 0.42);
        return;
      }
    }
    drops.trail.push({ x: x, y: y, w: Math.max(2, held.r * 0.42), t: nowMs() });
    if (drops.trail.length > DROP_TRAIL_MAX) drops.trail.shift();
    requestDropsFrame();
  }

  function grabDropAt(x, y) {
    var drops = state.drops;
    if (!drops) return false;
    var best = null;
    var bestDistance = Infinity;
    drops.targets.forEach(function (drop) {
      if (drop.collected) return;
      var dx = x - drop.x;
      var dy = y - drop.y;
      var distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > drop.r + DROP_GRAB_PAD || distance >= bestDistance) return;
      best = drop;
      bestDistance = distance;
    });
    if (!best) return false;
    best.collected = true;
    best.x = x;
    best.y = y;
    drops.held = best;
    drops.dragging = true;
    drops.lastX = x;
    drops.lastY = y;
    drops.trail.length = 0;
    drops.merges.length = 0;
    drops.trail.push({ x: x, y: y, w: Math.max(2, best.r * 0.42), t: nowMs() });
    drops.remaining -= 1;
    drops.picked += 1;
    pulse(5);
    updateCaption(currentClip(), state.index);
    track('drop_pick', { remaining: drops.remaining });
    try { drawDrops(); } catch (_) {}
    requestDropsFrame();
    return true;
  }

  function mergeDrop(target) {
    var drops = state.drops;
    if (!drops || !drops.held || target === drops.held || target.collected) return false;
    var held = drops.held;
    drops.merges.push({
      x1: held.x, y1: held.y, x2: target.x, y2: target.y,
      r1: held.r, r2: target.r, t: nowMs()
    });
    if (drops.merges.length > DROP_MERGE_LIMIT) drops.merges.shift();
    held.r = Math.min(DROP_MAX_RADIUS, Math.sqrt(held.r * held.r + target.r * target.r) * 1.02);
    target.collected = true;
    drops.remaining -= 1;
    drops.merged += 1;
    updateCaption(currentClip(), state.index);
    track('drop_merge', { remaining: drops.remaining });
    try { drawDrops(); } catch (_) {}
    requestDropsFrame();
    return true;
  }

  function collectDropsAt(x, y, fromX, fromY) {
    var drops = state.drops;
    if (!drops || !drops.active || drops.complete) return false;
    if (!drops.held) return grabDropAt(x, y);
    var held = drops.held;
    var startX = typeof fromX === 'number' ? fromX : drops.lastX;
    var startY = typeof fromY === 'number' ? fromY : drops.lastY;
    if (typeof startX !== 'number' || typeof startY !== 'number') {
      startX = x;
      startY = y;
    }
    held.x = x;
    held.y = y;
    var merged = false;
    drops.targets.forEach(function (target) {
      if (target.collected || target === held) return;
      if (!dropSegmentHit(startX, startY, x, y, target, held.r + target.r)) return;
      if (mergeDrop(target)) merged = true;
    });
    drops.lastX = x;
    drops.lastY = y;
    pushDropTrail(drops, x, y);
    if (merged) pulse([4, 26, 4]);
    try { drawDrops(); } catch (_) {}
    requestDropsFrame();
    return merged;
  }

  function findDropTouch(list, id) {
    if (!list || !list.length) return null;
    if (id === null || id === undefined) return list[0];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].identifier === id) return list[i];
    }
    return null;
  }

  function dropsPoint(event, touch) {
    if (!el.drops || typeof el.drops.getBoundingClientRect !== 'function') return null;
    var rect = null;
    try { rect = el.drops.getBoundingClientRect(); } catch (_) { rect = null; }
    if (!rect) return null;
    var source = touch || event;
    if (!touch) {
      if (event && event.touches && event.touches.length) source = event.touches[0];
      else if (event && event.changedTouches && event.changedTouches.length &&
        typeof event.clientX !== 'number') source = event.changedTouches[0];
    }
    if (!source || typeof source.clientX !== 'number' || typeof source.clientY !== 'number') return null;
    var drops = state.drops;
    var scaleX = drops && drops.width && rect.width ? drops.width / rect.width : 1;
    var scaleY = drops && drops.height && rect.height ? drops.height / rect.height : 1;
    var x = (source.clientX - rect.left) * scaleX;
    var y = (source.clientY - rect.top) * scaleY;
    if (!isFinite(x) || !isFinite(y)) return null;
    if (drops && drops.width) x = clamp(x, 0, drops.width);
    if (drops && drops.height) y = clamp(y, 0, drops.height);
    return { x: x, y: y };
  }

  function bindDropGestures() {
    if (!el.drops) return;

    if (pointerGestures()) {
      on(el.drops, 'pointerdown', function (event) {
        if (!dropsGestureReady() || event.isPrimary === false) return;
        if (event.preventDefault) event.preventDefault();
        if (event.stopPropagation) event.stopPropagation();
        var point = dropsPoint(event);
        if (!point) return;
        finishDropGesture('restart');
        if (!state.drops) return;
        state.drops.pointerId = event.pointerId;
        try {
          if (el.drops.setPointerCapture) {
            el.drops.setPointerCapture(event.pointerId);
            state.drops.captured = true;
          }
        } catch (_) {}
        collectDropsAt(point.x, point.y, point.x, point.y);
      }, { passive: false });

      on(el.drops, 'pointermove', function (event) {
        var drops = state.drops;
        if (!drops || !drops.dragging || drops.pointerId !== event.pointerId) return;
        if (event.preventDefault) event.preventDefault();
        var point = dropsPoint(event);
        if (!point) return;
        collectDropsAt(point.x, point.y, drops.lastX, drops.lastY);
      }, { passive: false });

      on(el.drops, 'pointerup', function (event) {
        var drops = state.drops;
        if (!drops || drops.pointerId !== event.pointerId) return;
        var captured = drops.captured;
        finishDropGesture('up');
        if (!captured) return;
        try {
          if (el.drops.releasePointerCapture) el.drops.releasePointerCapture(event.pointerId);
        } catch (_) {}
      });

      on(el.drops, 'pointercancel', function (event) {
        var drops = state.drops;
        if (!drops || !drops.dragging || drops.pointerId !== event.pointerId) return;
        finishDropGesture('cancel');
      });

      on(el.drops, 'lostpointercapture', function (event) {
        var drops = state.drops;
        if (!drops || !drops.dragging) return;
        if (drops.pointerId !== event.pointerId) return;
        finishDropGesture('lost');
      });

      on(window, 'pointerup', function (event) {
        var drops = state.drops;
        if (!drops || !drops.dragging || drops.pointerId !== event.pointerId) return;
        finishDropGesture('up');
      });

      on(window, 'pointercancel', function (event) {
        var drops = state.drops;
        if (!drops || !drops.dragging || drops.pointerId !== event.pointerId) return;
        finishDropGesture('cancel');
      });
      return;
    }

    on(el.drops, 'touchstart', function (event) {
      if (!dropsGestureReady()) return;
      if (event.touches && event.touches.length > 1) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      var touch = event.touches && event.touches[0];
      var point = dropsPoint(event, touch);
      if (!point) return;
      finishDropGesture('restart');
      if (!state.drops) return;
      state.drops.pointerId = 'touch';
      state.drops.touchId = touch ? touch.identifier : null;
      collectDropsAt(point.x, point.y, point.x, point.y);
    }, { passive: false });

    on(el.drops, 'touchmove', function (event) {
      var drops = state.drops;
      if (!drops || !drops.dragging || drops.pointerId !== 'touch') return;
      var touch = findDropTouch(event.touches, drops.touchId);
      if (!touch) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      var point = dropsPoint(event, touch);
      if (!point) return;
      collectDropsAt(point.x, point.y, drops.lastX, drops.lastY);
    }, { passive: false });

    on(el.drops, 'touchend', function (event) {
      var drops = state.drops;
      if (!drops || drops.pointerId !== 'touch') return;
      if (!findDropTouch(event.changedTouches, drops.touchId)) return;
      finishDropGesture('up');
    }, { passive: true });

    on(el.drops, 'touchcancel', function (event) {
      var drops = state.drops;
      if (!drops || drops.pointerId !== 'touch') return;
      if (!findDropTouch(event.changedTouches, drops.touchId)) return;
      finishDropGesture('cancel');
    }, { passive: true });

    on(window, 'touchend', function (event) {
      var drops = state.drops;
      if (!drops || !drops.dragging || drops.pointerId !== 'touch') return;
      if (!findDropTouch(event.changedTouches, drops.touchId)) return;
      finishDropGesture('up');
    });

    on(window, 'touchcancel', function (event) {
      var drops = state.drops;
      if (!drops || !drops.dragging || drops.pointerId !== 'touch') return;
      if (!findDropTouch(event.changedTouches, drops.touchId)) return;
      finishDropGesture('cancel');
    });

    if (touchGestures()) return;

    on(el.drops, 'mousedown', function (event) {
      if (!dropsGestureReady()) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      var point = dropsPoint(event);
      if (!point) return;
      finishDropGesture('restart');
      if (!state.drops) return;
      state.drops.pointerId = 'mouse';
      collectDropsAt(point.x, point.y, point.x, point.y);
    });

    on(el.drops, 'mousemove', function (event) {
      var drops = state.drops;
      if (!drops || !drops.dragging || drops.pointerId !== 'mouse') return;
      var point = dropsPoint(event);
      if (!point) return;
      collectDropsAt(point.x, point.y, drops.lastX, drops.lastY);
    });

    on(el.drops, 'mouseup', function () {
      var drops = state.drops;
      if (!drops || drops.pointerId !== 'mouse') return;
      finishDropGesture('up');
    });

    on(window, 'mouseup', function () {
      var drops = state.drops;
      if (!drops || !drops.dragging || drops.pointerId !== 'mouse') return;
      finishDropGesture('up');
    });
  }

  /* ------------------------------------------------------------------ mist */

  function startMist() {
    state.storyActive = true;
    if (el.stage) el.stage.classList.add('is-story-active');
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
      onProgress: function () {
        /* The fog is a visual threshold on the production route. The score
           keeps its own continuous level while the glass is cleared. */
      },
      onCleared: function () {
        state.mistDone = true;
        window.SanctuaryMist.dissolve(850);
        scheduleMistAdvance(850 + 1800);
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
      updateCaption(currentClip(), state.index);
      return;
    }
    if (window.SanctuaryAudio) {
      if (typeof window.SanctuaryAudio.threshold === 'function' && !PROD_ROUTE) window.SanctuaryAudio.threshold();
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

  function bindGestures() {
    on(el.entry, 'touchstart', function (event) {
      if (!event.touches || !event.touches.length) return;
      state.pointer = { x: event.touches[0].clientX, y: event.touches[0].clientY, at: nowMs() };
    }, { passive: true });

    on(el.entry, 'touchend', function (event) {
      if (!state.pointer) return;
      var start = state.pointer;
      state.pointer = null;
      var end = event.changedTouches && event.changedTouches[0];
      if (!end) return;
      var dy = end.clientY - start.y;
      var dx = end.clientX - start.x;
      var dt = nowMs() - start.at;
      if (state.locked) {
        if (dx > 70) unlockDoor();
        return;
      }
      if (state.inside) return;
      if (dy < ENTRY_SWIPE && Math.abs(dy) > Math.abs(dx) && dt < 900) enter();
    }, { passive: true });

    on(el.entry, 'mousedown', function (event) {
      state.pointer = null;
      if (state.locked || state.inside) return;
      if (event.target && event.target.closest && event.target.closest('button')) return;
      state.pointer = { x: event.clientX, y: event.clientY, at: nowMs() };
    });
    on(el.entry, 'mouseup', function (event) {
      if (!state.pointer || state.locked || state.inside) return;
      var dy = event.clientY - state.pointer.y;
      var dt = nowMs() - state.pointer.at;
      state.pointer = null;
      if (dy < ENTRY_SWIPE && dt < 900) enter();
    });

    bindDropGestures();

    on(el.stage, 'touchstart', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive || mistActive()) return;
      if (dropsBlocking()) return;
      if (!event.touches || !event.touches.length) return;
      var touch = event.touches[0];
      state.pointer = { x: touch.clientX, y: touch.clientY, at: nowMs(), moved: false };
      beginHold();
    }, { passive: true });

    on(el.stage, 'touchmove', function (event) {
      if (dropsBlocking()) return;
      if (!state.pointer || !event.touches || !event.touches.length) return;
      var touch = event.touches[0];
      if (Math.abs(touch.clientY - state.pointer.y) > 8 || Math.abs(touch.clientX - state.pointer.x) > 8) {
        state.pointer.moved = true;
        endHold(false);
      }
    }, { passive: true });

    on(el.stage, 'touchend', function (event) {
      if (!state.inside || state.finaleOpen || state.paused) return;
      if (dropsBlocking()) {
        state.pointer = null;
        return;
      }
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
      if (!start.moved && Math.abs(dx) <= SWIPE_MIN && Math.abs(dy) <= SWIPE_MIN) {
        rainTap(end.clientX, end.clientY);
      }
    }, { passive: true });

    on(el.stage, 'mousedown', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive) return;
      if (dropsBlocking()) return;
      state.pointer = { x: event.clientX, y: event.clientY, at: nowMs(), moved: false };
      beginHold();
    });

    on(el.stage, 'mousemove', function (event) {
      if (dropsBlocking()) return;
      if (!state.pointer) return;
      if (Math.abs(event.clientY - state.pointer.y) > 8 || Math.abs(event.clientX - state.pointer.x) > 8) {
        state.pointer.moved = true;
        endHold(false);
      }
    });

    on(el.stage, 'mouseup', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || !state.pointer) return;
      if (dropsBlocking()) {
        state.pointer = null;
        return;
      }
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
      if (!start.moved && Math.abs(dx) <= SWIPE_MIN && Math.abs(dy) <= SWIPE_MIN) {
        rainTap(event.clientX, event.clientY);
      }
    });

    on(el.stage, 'wheel', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive) return;
      if (dropsBlocking()) return;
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

    on(el.restartBtn, 'click', function () {
      restartSession();
    });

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
      if (event.key === 'Enter' && !state.inside && !state.locked && el.entry && !el.entry.hidden) enter();
      if (event.key === 'ArrowDown' && state.inside && !state.finaleOpen && !state.paused) nextFrame();
      if (event.key === 'ArrowUp' && state.inside && !state.finaleOpen && !state.paused) previousFrame();
      if (event.key === 'Escape') closeLightbox();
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
      if (el.stageReticle) el.stageReticle.classList.add('is-holding');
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
    if (el.stageReticle) el.stageReticle.classList.remove('is-holding');
    if (record && duration >= 1000) {
      state.holds += 1;
      track('hold', { frame: state.index + 1, ms: duration });
    }
    return true;
  }

  /* ---------------------------------------------------------------- finale */

  function finaleEchoText() {
    var pack = I18N[state.lang] || I18N.en;
    var echoes = pack.finaleEcho || I18N.en.finaleEcho;
    return echoes[state.kind] || echoes.even || '';
  }

  function rhythmCode(kind) {
    if (kind === 'held') return 'H';
    if (kind === 'quick') return 'Q';
    return 'E';
  }

  function computeSessionHash(kind, average, dwell) {
    var total = dwell.reduce(function (a, b) {
      return a + Math.max(0, Number(b) || 0);
    }, 0);
    var stamp = state.completedAt instanceof Date ? state.completedAt.getTime() : nowMs();
    var rhythm = kind === 'held' ? 3 : (kind === 'quick' ? 2 : 1);
    var mixed = (stamp ^ Math.round(total) ^ Math.round(average * 31) ^ (rhythm * 2654435761)) >>> 0;
    return (mixed * 1664525 + 1013904223) >>> 0;
  }

  function archiveNumber() {
    var number = state.sessionHash ? (state.sessionHash % 900) + 100 : 142;
    return rhythmCode(state.kind) + '-' + number;
  }

  function archiveLabel() {
    var pack = I18N[state.lang] || I18N.en;
    return String(pack.finaleArchive || '').trim() + ' ' + pad3(sceneTotal()) + ' · ' + archiveNumber();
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
    state.kind = kind;
    state.completedAt = new Date();
    state.sessionHash = computeSessionHash(kind, average, dwell);
    state.inside = false;
    state.finaleOpen = true;
    state.paused = false;
    applyPausedState();
    hideMotherThreshold();
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active');
    stopPresence();

    window.SanctuaryPlayer.pause();
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(PROD_ROUTE ? 0.7 : 4.5);
    clearFrameTimers();
    cancelMistAdvance();
    stopRain();
    stopDrops();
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

  function completionStamp() {
    var date = state.completedAt instanceof Date ? state.completedAt : new Date();
    var minutes = pad(date.getMinutes());
    if (state.lang === 'ru') {
      return pad(date.getHours()) + ':' + minutes + ' · ' + t('finaleCompleted');
    }
    var suffix = date.getHours() >= 12 ? 'PM' : 'AM';
    var hour = date.getHours() % 12;
    if (hour === 0) hour = 12;
    return pad(hour) + ':' + minutes + ' ' + suffix + ' · ' + t('finaleCompleted');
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
    if (el.restartBtn) el.restartBtn.hidden = state.locked;
    setFinaleNote(state.gift ? 'giftNote' : '');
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
      if (el.restartBtn) el.restartBtn.hidden = true;
    } else {
      if (el.restartBtn) el.restartBtn.hidden = false;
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
    stopRain();
    stopDrops();
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(0.7);
    storageRemove(LOCK_KEY);
    state.locked = false;
    state.lockUntil = 0;
    if (el.entryLock) el.entryLock.hidden = true;
    if (el.entryHead) el.entryHead.hidden = false;
    if (el.restartBtn) el.restartBtn.hidden = false;
    if (state.finaleOpen) {
      state.finaleOpen = false;
      state.inside = false;
      hideFinaleFeedback();
      if (el.finale) el.finale.hidden = true;
      if (el.lightbox) el.lightbox.hidden = true;
      document.body.classList.remove('is-inside');
      if (el.entry) {
        el.entry.hidden = false;
        el.entry.classList.remove('is-leaving');
      }
      window.SanctuaryPlayer.pause();
    }
    state.paused = false;
    applyPausedState();
    updateEntryControlVisibility();
    startPresence();
    setFinaleNote('openNow');
    renderLanguage();
    prepareEntrance();
    maybeReloadForUpdate();
    track('door_open', {});
  }

  function lockEntry() {
    if (!state.locked) return;
    if (el.entryHead) el.entryHead.hidden = true;
    if (el.iosSheet) el.iosSheet.hidden = true;
    if (el.entryLock) el.entryLock.hidden = false;
    updateLockText();
    window.clearInterval(state.lockTimer);
    state.lockTimer = window.setInterval(function () {
      updateLockText();
    }, 1000);
  }

  function restartSession() {
    if (state.locked) return;
    window.clearInterval(state.lockTimer);
    state.lockTimer = 0;
    endHold(false);
    clearFrameTimers();
    cancelMistAdvance();
    window.clearTimeout(state.entryTimer);
    state.entryTimer = 0;
    if (window.SanctuaryMist && window.SanctuaryMist.isActive()) window.SanctuaryMist.stop();
    stopRain();
    stopDrops();
    hideFinaleFeedback();
    if (el.finale) el.finale.hidden = true;
    if (el.lightbox) el.lightbox.hidden = true;
    state.finaleOpen = false;
    state.locked = false;
    state.lockUntil = 0;
    state.index = 0;
    state.inside = true;
    document.body.classList.add('is-inside');
    state.dwell = [];
    state.holds = 0;
    state.quickSwipes = 0;
    state.mistDone = false;
    state.storyActive = false;
    state.mistPending = false;
    state.frameReady = false;
    state.pendingFrameError = null;
    state.completedAt = null;
    state.kind = 'even';
    state.sessionHash = 0;
    state.swipeTimes = [];
    state.pointer = null;
    state.held = false;
    state.lastWheel = 0;
    state.audioTimer = 0;
    state.warmTimer = 0;
    state.prickTimer = 0;
    state.audioPending = null;
    state.paused = false;
    applyPausedState();
    hideMotherThreshold();
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active');
    stopPresence();
    var clips = buildSession();
    if (!clips.length) return;
    state.session = { clips: clips };
    state.frameStartedAt = nowMs();
    applyDepth(1);
    window.SanctuaryPlayer.init();
    window.SanctuaryPlayer.warm(clips[0]);
    if (window.SanctuaryAudio) {
      window.SanctuaryAudio.unlock();
      if (window.SanctuaryAudio.setPaused) window.SanctuaryAudio.setPaused(false);
      window.SanctuaryAudio.warm(1);
    }
    showFrame(0, { fadeMs: 520 });
    track('session_restart', {});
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
  }

  function closeLightbox() {
    if (el.lightbox) el.lightbox.hidden = true;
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

  function renderEntryLabel() {
    if (!el.entryCompass) return;
    el.entryCompass.setAttribute('aria-label', t('enterLabel'));
  }

  function updateEntryControlVisibility() {
    if (!el.entryCompass) return;
    var show = !state.inside && !state.finaleOpen;
    el.entryCompass.hidden = !show;
    renderEntryLabel();
  }

  function handleFullscreenChange() {
    if (fullscreenElement() && el.iosSheet) el.iosSheet.hidden = true;
  }

  function enterFromCompass(event) {
    if (event) {
      if (event.stopPropagation) event.stopPropagation();
      if (event.preventDefault) event.preventDefault();
    }
    if (state.locked || state.inside) return;
    if (el.iosSheet) el.iosSheet.hidden = true;
    window.SanctuaryAudio.unlock();
    requestFullscreen();
    enter();
  }

  function bindCompass() {
    updateEntryControlVisibility();
    on(el.entryCompass, 'click', enterFromCompass);
    on(document, 'fullscreenchange', handleFullscreenChange);
    on(document, 'webkitfullscreenchange', handleFullscreenChange);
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
    updateStageHud(0, clips[0]);
    return previewFirstFrame();
  }

  function enter() {
    if (state.locked || state.inside) return;
    window.SanctuaryAudio.unlock();
    if (el.iosSheet) el.iosSheet.hidden = true;
    if (!startSession()) {
      // No catalog: keep the entrance usable instead of a black screen.
      state.inside = false;
      state.previewing = false;
      if (el.entry) el.entry.hidden = false;
      return;
    }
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

    on(el.lang, 'click', function (event) {
      var button = event.target.closest ? event.target.closest('[data-lang]') : null;
      if (!button) return;
      var lang = button.getAttribute('data-lang');
      applyLanguage(lang, true);
      track('language', { lang: state.lang });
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

        navigator.serviceWorker.register('./sw.js?v=73').then(function (registration) {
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
    el.drops = byId('rainGlass');
    el.entry = byId('entry');
    el.entryHead = byId('entryHead');
    el.entryTitle = byId('entryTitle');
    el.entrySubtitle = byId('entrySubtitle');
    el.entryFooter = byId('entryFooter');
    el.entryNote = byId('entryNote');
    el.iosSheet = byId('iosSheet');
    el.iosSheetStep = byId('iosSheetStep');
    el.entryCompass = byId('installBtn');
    el.lang = byId('lang');
    el.stageCounterCurrent = byId('stageCounterCurrent');
    el.stageCounterTotal = byId('stageCounterTotal');
    el.stageArchetype = byId('stageArchetype');
    el.stageSceneMeta = byId('stageSceneMeta');
    el.stageProgress = byId('stageProgress');
    el.stageAudioBtn = byId('stageAudioBtn');
    el.stageAudioLabel = byId('stageAudioLabel');
    el.stageHoldHint = byId('stageHoldHint');
    el.stageReticle = byId('stageReticle');
    el.motherThreshold = byId('motherThreshold');
    el.caption = byId('caption');
    el.captionText = byId('captionText');
    el.finale = byId('finale');
    el.finaleCycle = byId('finaleCycle');
    el.finaleTitle = byId('finaleTitle');
    el.finaleArchive = byId('finaleArchive');
    el.finaleCardCycle = byId('finaleCardCycle');
    el.finaleCardTitle = byId('finaleCardTitle');
    el.finaleCardStamp = byId('finaleCardStamp');
    el.finaleEcho = byId('finaleEcho');
    el.finaleNote = byId('finaleNote');
    el.finaleFeedback = byId('finaleFeedback');
    el.finaleFeedbackText = byId('finaleFeedbackText');
    el.finaleFeedbackLink = byId('finaleFeedbackLink');
    el.finaleFeedbackClose = byId('finaleFeedbackClose');
    el.cardButton = byId('cardButton');
    el.cardCanvas = byId('cardCanvas');
    el.giftBtn = byId('giftBtn');
    el.restartBtn = byId('restartBtn');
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
    if (state.gift) {
      storageRemove(LOCK_KEY);
      state.locked = false;
      state.lockUntil = 0;
    }

    applyLanguage(readLanguage(), false);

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
      window.SanctuaryAudio.onChange = function () {
        updateStageAudio(currentClip());
      };
    }
    window.SanctuaryMist.init({});
    if (window.SanctuaryRain && typeof window.SanctuaryRain.init === 'function') window.SanctuaryRain.init({});
    bindEntry();
    bindGestures();
    bindFinale();
    bindCompass();
    attachAnalytics();
    attachServiceWorker();

    buildStageProgress();
    renderLanguage();
    startPresence();
    on(document, 'visibilitychange', function () {
      if (document.hidden) {
        suspendRuntime();
        return;
      }
      resumeRuntime();
    });
    on(window, 'orientationchange', scheduleDropsViewport);
    on(window, 'resize', scheduleDropsViewport);
    on(document, 'fullscreenchange', scheduleDropsViewport);
    on(document, 'webkitfullscreenchange', scheduleDropsViewport);
    on(window, 'pagehide', function () {
      suspendRuntime();
    });
    on(window, 'pageshow', function (event) {
      if (event && event.persisted) resumeRuntime();
    });
    on(window, 'blur', function () {
      if (!document.hidden) suspendRuntime('blur');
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
