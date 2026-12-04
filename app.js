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
  var ENTRY_DISSOLVE_MS = 760;
  var PRESENCE_MIN = 940;
  var PRESENCE_MAX = 1780;
  var PRESENCE_DELTAS = [-3, -2, -1, 1, 2, 3, 4];
  var PRESENCE_MIN_DELAY = 6000;
  var PRESENCE_MAX_DELAY = 11000;
  var FAST_FRAME_MS = 1800;
  var DEEP_FADE_MS = 920;
  var FINAL_FADE_MS = 2.4;
  var TOTAL = 20;
  var ACT_SCENES = 20;
  var MIST_INDEX = 4;
  var PROD_ROUTE = Boolean(window.VIDEOS_PROD_02 && window.VIDEOS_PROD_02.length);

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
    entryError: false,
    errorOpen: false,
    errorClip: null,
    completed: false,
    historyPushed: false,
    mistStartTimer: 0,
    holdStart: 0,
    holdTimer: 0,
    held: false,
    pointer: null,
    lastStageTouch: -Infinity,
    swipeTimes: [],
    lastWheel: 0,
    audioTimer: 0,
    warmTimer: 0,
    frameStartedAt: 0,
    dwell: [],
    holds: 0,
    quickSwipes: 0,
    muted: false,
    paused: false,
    audioPending: null,
    pendingFrameError: null,
    lockTimer: 0,
    depth: 1,
    lastCyclePulse: 0,
    presence: 0,
    presenceTimer: 0,
    presenceFadeTimer: 0,
    entryTimer: 0,
    entryPending: false,
    entryAudioDue: false,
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
      entryError: 'The first scene did not load. Tap the compass to try again.',
      sceneError: 'This scene did not load. Try again or skip it.',
      retry: 'Try again',
      skip: 'Skip scene',
      exit: 'Exit',
      exitAria: 'Exit the session',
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
      entryError: 'Первая сцена не загрузилась. Коснитесь компаса, чтобы попробовать снова.',
      sceneError: 'Сцена не загрузилась. Повторите или пропустите её.',
      retry: 'Повторить',
      skip: 'Пропустить',
      exit: 'Выход',
      exitAria: 'Выйти из сессии',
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
    if (el.entryNote) renderEntryNote();
    applyMutedState();
    applyPausedState();
    if (el.restartBtn) el.restartBtn.textContent = state.lang === 'ru' ? 'Вернуться' : 'Return';
    if (el.exitBtn) el.exitBtn.setAttribute('aria-label', pack.exitAria);
    if (el.sceneErrorText) el.sceneErrorText.textContent = pack.sceneError;
    if (el.sceneRetryBtn) el.sceneRetryBtn.textContent = pack.retry;
    if (el.sceneSkipBtn) el.sceneSkipBtn.textContent = pack.skip;
    renderEntryLabel();
    if (el.lockKicker) el.lockKicker.textContent = pack.lockKicker;
    if (el.lockHint) el.lockHint.textContent = pack.lockHint;
    if (state.session && !state.finaleOpen && !state.storyActive) updateCaption(state.session.clips[state.index]);
    var clip = state.session && state.session.clips[state.index];
    updateStageHud(state.index, clip || null);
    renderEntryFooter();
    updateLockText();
  }

  function renderEntryNote() {
    if (!el.entryNote) return;
    var pack = I18N[state.lang] || I18N.en;
    var text = state.entryError ? pack.entryError : (state.gift ? pack.giftLine : '');
    el.entryNote.textContent = text;
    el.entryNote.hidden = !text;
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
    if (state.errorOpen) {
      applyPausedState();
      return;
    }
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
      nextFrame({ fadeMs: 950 });
    }, wait);
  }

  function mistActive() {
    return Boolean(window.SanctuaryMist && typeof window.SanctuaryMist.isActive === 'function' && window.SanctuaryMist.isActive());
  }

  function suspendRuntime() {
    endHold(false);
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
    revealEntryOnFirstFrame();
    if (state.inside && !state.finaleOpen && !state.paused && !state.muted && !state.entryPending) {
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
    state.entryError = false;
    state.errorOpen = false;
    state.errorClip = null;
    state.completed = false;
    state.inside = true;
    state.finaleOpen = false;
    state.dwell = [];
    state.holds = 0;
    state.quickSwipes = 0;
    state.swipeTimes = [];
    state.frameStartedAt = nowMs();
    state.paused = false;
    state.pointer = null;
    state.held = false;
    state.lastWheel = 0;
    applyPausedState();
    hideSceneError();
    renderEntryNote();
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active');
    stopPresence();
    pushHistory();

    document.body.classList.remove('is-first-frame');
    document.body.classList.add('is-inside');
    state.entryPending = Boolean(el.entry && !el.entry.hidden);
    state.entryAudioDue = false;
    if (el.entry) el.entry.classList.remove('is-leaving');
    updateEntryControlVisibility();
    if (PROD_ROUTE && el.stage) el.stage.classList.add('is-zero-ui');
    window.SanctuaryPlayer.init();
    window.SanctuaryPlayer.warm(clips[0]);
    if (window.SanctuaryAudio) {
      window.SanctuaryAudio.unlock();
      if (window.SanctuaryAudio.setPaused) window.SanctuaryAudio.setPaused(false);
      window.SanctuaryAudio.warm(1);
    }
    showFrame(0, { fadeMs: 1, silent: true });
    track('session_start', { scenes: clips.length });
    return true;
  }

  function revealEntryOnFirstFrame() {
    if (!state.entryPending || !state.frameReady || !state.inside || document.hidden) return;
    state.entryPending = false;
    el.entry.classList.add('is-leaving');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    state.entryTimer = window.setTimeout(function () {
      state.entryTimer = 0;
      if (state.inside) el.entry.hidden = true;
      updateEntryControlVisibility();
    }, reduce ? 0 : ENTRY_DISSOLVE_MS + 25);
    if (state.entryAudioDue) {
      state.entryAudioDue = false;
      startPendingAudio(currentClip());
    }
  }

  function startPendingAudio(clip) {
    window.clearTimeout(state.audioTimer);
    state.audioTimer = 0;
    if (state.paused || document.hidden) return;
    if (clip && clip !== currentClip()) return;
    var task = state.audioPending;
    if (!task) return;
    if (state.entryPending) {
      state.entryAudioDue = true;
      return;
    }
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
      window.SanctuaryPlayer.pause();
      var preview = window.SanctuaryPlayer.active();
      if (preview && preview.currentTime > 0) {
        try { preview.currentTime = 0; } catch (_) {}
      }
      return;
    }
    state.frameReady = true;
    revealEntryOnFirstFrame();
    if (PROD_ROUTE && state.index === MIST_INDEX) startPendingAudio(clip);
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
    if (state.finaleOpen) return;
    if (!state.inside) {
      if (!state.previewing) return;
      state.previewing = false;
      state.firstFrameReady = false;
      state.entryError = true;
      renderEntryNote();
      updateEntryControlVisibility();
      focusEntry();
      dropHistory();
      return;
    }
    if (!clip || clip !== currentClip()) return;
    if (state.errorOpen) return;
    if (state.paused) {
      state.pendingFrameError = clip;
      return;
    }
    if (state.storyActive || mistActive()) return;
    clearFrameTimers();
    state.audioPending = null;
    state.mistPending = false;
    track('frame_error', { index: state.index + 1, scene: clip && clip.id });
    if (state.entryPending) {
      state.entryPending = false;
      state.entryAudioDue = false;
      state.inside = false;
      state.previewing = false;
      state.entryError = true;
      state.frameReady = false;
      document.body.classList.remove('is-inside');
      window.SanctuaryPlayer.pause();
      updateEntryControlVisibility();
      renderEntryNote();
      startPresence();
      focusEntry();
      dropHistory();
      return;
    }
    showSceneError(clip);
  }

  function showSceneError(clip) {
    if (!state.session || state.finaleOpen) return;
    state.errorOpen = true;
    state.errorClip = clip || currentClip();
    state.frameReady = false;
    state.audioPending = null;
    state.mistPending = false;
    state.storyActive = false;
    if (window.SanctuaryMist && window.SanctuaryMist.isActive()) window.SanctuaryMist.stop();
    if (el.stage) {
      el.stage.classList.remove('is-story-active', 'is-controls-visible');
      el.stage.classList.add('is-error');
    }
    if (el.sceneError) el.sceneError.hidden = false;
    if (el.sceneErrorText) {
      var pack = I18N[state.lang] || I18N.en;
      el.sceneErrorText.textContent = pack.sceneError;
    }
    if (el.sceneRetryBtn) {
      el.sceneRetryBtn.textContent = t('retry');
      try { el.sceneRetryBtn.focus({ preventScroll: true }); } catch (_) {}
    }
    if (el.sceneSkipBtn) el.sceneSkipBtn.textContent = t('skip');
    track('scene_error_shown', { index: state.index + 1 });
  }

  function hideSceneError() {
    if (!state.errorOpen && (!el.sceneError || el.sceneError.hidden)) return;
    state.errorOpen = false;
    state.errorClip = null;
    if (el.sceneError) el.sceneError.hidden = true;
    if (el.stage) el.stage.classList.remove('is-error');
  }

  function retryScene() {
    if (!state.errorOpen || !state.session) return;
    hideSceneError();
    showFrame(state.index, { fadeMs: 320, retry: true });
    track('scene_retry', { index: state.index + 1 });
  }

  function skipScene() {
    if (!state.errorOpen || !state.session) return;
    var last = state.session.clips.length - 1;
    hideSceneError();
    if (state.index >= last) {
      abortSession('scene-skip');
      return;
    }
    showFrame(state.index + 1, { fadeMs: 220, skipMist: state.mistDone });
    track('scene_skip', { index: state.index });
  }

  function showFrame(index, options) {
    var opts = options || {};
    if (!state.session) return;
    if (state.held) endHold(false);
    var clips = state.session.clips;
    if (index < 0 || index >= clips.length) return;
    hideSceneError();
    if (window.SanctuaryMist && index !== state.mistIndex &&
      typeof window.SanctuaryMist.isActive === 'function' && window.SanctuaryMist.isActive()) {
      window.SanctuaryMist.stop();
    }
    if (state.mistWait && index !== state.mistIndex) cancelMistAdvance();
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
    var fadeMs = opts.fadeMs || (PROD_ROUTE && index === clips.length - 1 ? 900 : 320);
    if (el.stage) el.stage.classList.remove('is-controls-visible');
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
    window.SanctuaryPlayer.show(clip, following, { fadeMs: fadeMs, retry: Boolean(opts.retry) });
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
    if (state.paused || state.entryPending || state.errorOpen) return;
    if (state.storyActive) return;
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
      if (PROD_ROUTE && nextIndex === state.session.clips.length - 1) nextOptions.fadeMs = 900;
      else if (quick && isViscousFrame(nextClip)) nextOptions.fadeMs = DEEP_FADE_MS;
    }
    showFrame(nextIndex, nextOptions);
  }

  function previousFrame() {
    if (state.paused || state.entryPending || state.errorOpen) return;
    if (state.storyActive) return;
    if (!state.session) return;
    if (state.index <= 0) return;
    showFrame(state.index - 1, { skipMist: state.mistDone, fadeMs: 320 });
  }

  function captionForClip(clip, index, lang) {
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
      if (PROD_ROUTE && (!state.locked || !el.entryLock || el.entryLock.hidden)) return;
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
      if (PROD_ROUTE) return;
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

    on(el.stage, 'touchstart', function (event) {
      state.lastStageTouch = nowMs();
      if (!state.inside || state.finaleOpen || state.storyActive || mistActive()) return;
      if (!event.touches || event.touches.length !== 1) {
        state.pointer = null;
        endHold(false);
        return;
      }
      var touch = event.touches[0];
      state.pointer = { x: touch.clientX, y: touch.clientY, at: nowMs(), moved: false, id: touch.identifier };
      beginHold();
    }, { passive: true });

    on(el.stage, 'touchmove', function (event) {
      if (!state.pointer || !event.touches || !event.touches.length) return;
      var touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== state.pointer.id) {
        state.pointer = null;
        endHold(false);
        return;
      }
      if (Math.abs(touch.clientY - state.pointer.y) > 8 || Math.abs(touch.clientX - state.pointer.x) > 8) {
        state.pointer.moved = true;
        endHold(false);
      }
    }, { passive: true });

    on(el.stage, 'touchcancel', function () {
      state.pointer = null;
      state.lastStageTouch = nowMs();
      endHold(false);
    }, { passive: true });

    on(el.stage, 'touchend', function (event) {
      state.lastStageTouch = nowMs();
      if (!state.inside || state.finaleOpen) return;
      if (state.storyActive || mistActive()) {
        state.pointer = null;
        return;
      }
      if (!state.pointer) return;
      var end = event.changedTouches && event.changedTouches[0];
      var start = state.pointer;
      state.pointer = null;
      var held = endHold(true);
      if (!end || end.identifier !== start.id) return;
      var dy = end.clientY - start.y;
      var dx = end.clientX - start.x;
      var dt = nowMs() - start.at;
      if (held) {
        return;
      }
      if (!state.paused && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE_MIN && dt < 1200) {
        if (dy < 0) {
          noteSwipe();
          nextFrame();
        } else {
          previousFrame();
        }
        return;
      }
      if (!start.moved && Math.abs(dx) <= SWIPE_MIN && Math.abs(dy) <= SWIPE_MIN) {
        if (PROD_ROUTE) el.stage.classList.toggle('is-controls-visible');
      }
    }, { passive: true });

    on(el.stage, 'mousedown', function (event) {
      if (nowMs() - state.lastStageTouch < 750) return;
      if (!state.inside || state.finaleOpen || state.storyActive) return;
      state.pointer = { x: event.clientX, y: event.clientY, at: nowMs(), moved: false };
      beginHold();
    });

    on(el.stage, 'mousemove', function (event) {
      if (!state.pointer) return;
      if (Math.abs(event.clientY - state.pointer.y) > 8 || Math.abs(event.clientX - state.pointer.x) > 8) {
        state.pointer.moved = true;
        endHold(false);
      }
    });

    on(el.stage, 'mouseup', function (event) {
      if (!state.inside || state.finaleOpen || !state.pointer) return;
      var start = state.pointer;
      state.pointer = null;
      var held = endHold(true);
      var dy = event.clientY - start.y;
      var dx = event.clientX - start.x;
      if (held) return;
      if (!state.paused && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE_MIN) {
        if (dy < 0) {
          noteSwipe();
          nextFrame();
        } else {
          previousFrame();
        }
        return;
      }
      if (!start.moved && Math.abs(dx) <= SWIPE_MIN && Math.abs(dy) <= SWIPE_MIN) {
        if (PROD_ROUTE) el.stage.classList.toggle('is-controls-visible');
      }
    });

    on(el.stage, 'wheel', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive) return;
      var delta = event.deltaY;
      var time = nowMs();
      if (time - state.lastWheel < 700) return;
      state.lastWheel = time;
      if (delta > 0) nextFrame();
      else previousFrame();
    }, { passive: true });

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

    on(el.restartBtn, 'click', returnToEntry);

    if (el.exitBtn) {
      on(el.exitBtn, 'touchstart', function (event) {
        if (event.stopPropagation) event.stopPropagation();
      }, { passive: true });
      on(el.exitBtn, 'mousedown', function (event) {
        if (event.stopPropagation) event.stopPropagation();
      });
      on(el.exitBtn, 'click', function (event) {
        if (event.stopPropagation) event.stopPropagation();
        abortSession('exit');
      });
    }

    if (el.sceneRetryBtn) {
      on(el.sceneRetryBtn, 'touchstart', function (event) {
        if (event.stopPropagation) event.stopPropagation();
      }, { passive: true });
      on(el.sceneRetryBtn, 'click', function (event) {
        if (event.stopPropagation) event.stopPropagation();
        retryScene();
      });
    }

    if (el.sceneSkipBtn) {
      on(el.sceneSkipBtn, 'touchstart', function (event) {
        if (event.stopPropagation) event.stopPropagation();
      }, { passive: true });
      on(el.sceneSkipBtn, 'click', function (event) {
        if (event.stopPropagation) event.stopPropagation();
        skipScene();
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

    on(document, 'keydown', function (event) {
      if (event.key === 'Escape') {
        if (state.finaleOpen) {
          returnToEntry();
        } else if (state.inside) {
          abortSession('escape');
        }
        return;
      }
      if (event.key === 'Enter' && !state.inside && !state.locked && el.entry && !el.entry.hidden) enter();
      if (event.key === 'ArrowDown' && state.inside && !state.finaleOpen && !state.paused && !state.errorOpen) nextFrame();
      if (event.key === 'ArrowUp' && state.inside && !state.finaleOpen && !state.paused && !state.errorOpen) previousFrame();
      if (state.inside && !state.finaleOpen && !state.errorOpen) {
        if (event.key === 'm' || event.key === 'M') toggleMute();
        if (event.key === ' ' || event.key === 'p' || event.key === 'P') {
          var tag = event.target && event.target.tagName ? String(event.target.tagName).toUpperCase() : '';
          if (tag !== 'BUTTON') {
            if (event.preventDefault) event.preventDefault();
            toggleStagePause();
          }
        }
      }
    });

    on(window, 'popstate', function () {
      state.historyPushed = false;
      if (state.finaleOpen) {
        returnToEntry();
        return;
      }
      if (state.inside) abortSession('back');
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
    state.inside = false;
    state.finaleOpen = true;
    state.paused = false;
    applyPausedState();
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active');
    stopPresence();

    window.SanctuaryPlayer.pause();
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(PROD_ROUTE ? FINAL_FADE_MS : 4.5);
    clearFrameTimers();
    cancelMistAdvance();
    hideSceneError();
    state.errorOpen = false;
    state.errorClip = null;
    state.completed = true;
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
    }
  }

  function openFinale() {
    if (!el.finale) return;
    try {
      window.SanctuaryPlayer.freezeForFinale();
    } catch (_) {}
    stopPresence();
    el.finale.hidden = false;
    document.body.classList.add('is-finale-open');
    renderLanguage();
    updateLockText();
    if (state.locked) {
      startLockTicker();
    } else {
      window.clearInterval(state.lockTimer);
      state.lockTimer = 0;
    }
  }

  function returnToEntry() {
    if (!state.finaleOpen) return;
    state.finaleOpen = false;
    state.entryPending = false;
    state.entryAudioDue = false;
    state.entryError = false;
    state.session = null;
    state.index = 0;
    state.errorOpen = false;
    state.errorClip = null;
    hideSceneError();
    if (el.finale) el.finale.hidden = true;
    document.body.classList.remove('is-finale-open');
    document.body.classList.remove('is-inside');
    if (el.entry) {
      el.entry.hidden = false;
      el.entry.classList.remove('is-leaving');
    }
    if (el.entryHead) el.entryHead.hidden = false;
    if (el.entryLock) el.entryLock.hidden = true;
    if (el.stage) el.stage.classList.remove('is-controls-visible', 'is-error');
    updateEntryControlVisibility();
    startPresence();
    renderLanguage();
    prepareEntrance();
    dropHistory();
    focusEntry();
    maybeReloadForUpdate();
  }

  function focusEntry() {
    if (!el.entryCompass || typeof el.entryCompass.focus !== 'function') return;
    try { el.entryCompass.focus({ preventScroll: true }); } catch (_) {}
  }

  function pushHistory() {
    if (state.historyPushed) return;
    try {
      if (!window.history || typeof window.history.pushState !== 'function') return;
      window.history.pushState({ sanctuary: true }, '');
      state.historyPushed = true;
    } catch (_) {}
  }

  function dropHistory() {
    if (!state.historyPushed) return;
    state.historyPushed = false;
    try {
      if (window.history && typeof window.history.back === 'function') window.history.back();
    } catch (_) {}
  }

  function abortSession(reason) {
    if (!state.inside && !state.finaleOpen) return;
    endHold(false);
    state.pointer = null;
    clearFrameTimers();
    cancelMistAdvance();
    if (window.SanctuaryMist && window.SanctuaryMist.isActive()) window.SanctuaryMist.stop();
    hideSceneError();
    state.inside = false;
    state.finaleOpen = false;
    state.paused = false;
    state.storyActive = false;
    state.mistPending = false;
    state.entryPending = false;
    state.entryAudioDue = false;
    state.session = null;
    state.index = 0;
    state.depth = 1;
    window.clearTimeout(state.entryTimer);
    state.entryTimer = 0;
    window.SanctuaryPlayer.pause();
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(1.2);
    if (el.finale) el.finale.hidden = true;
    document.body.classList.remove('is-finale-open');
    document.body.classList.remove('is-inside');
    if (el.entry) {
      el.entry.hidden = false;
      el.entry.classList.remove('is-leaving');
    }
    if (el.entryHead) el.entryHead.hidden = false;
    if (el.entryLock) el.entryLock.hidden = true;
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active', 'is-controls-visible', 'is-error');
    applyPausedState();
    updateEntryControlVisibility();
    startPresence();
    renderLanguage();
    prepareEntrance();
    dropHistory();
    focusEntry();
    maybeReloadForUpdate();
    track('session_exit', { reason: String(reason || 'exit') });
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
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active');
    if (window.SanctuaryMist && window.SanctuaryMist.isActive()) window.SanctuaryMist.stop();
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(0.7);
    storageRemove(LOCK_KEY);
    state.locked = false;
    state.lockUntil = 0;
    if (el.entryLock) el.entryLock.hidden = true;
    if (el.entryHead) el.entryHead.hidden = false;
    if (state.finaleOpen) {
      state.finaleOpen = false;
      state.inside = false;
      if (el.finale) el.finale.hidden = true;
      document.body.classList.remove('is-finale-open');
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

  /* ------------------------------------------------------------------ entry */

  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function askFullscreen(target, onReject) {
    if (!target) return false;
    var names = ['requestFullscreen', 'webkitRequestFullscreen', 'mozRequestFullScreen', 'msRequestFullscreen'];
    for (var i = 0; i < names.length; i += 1) {
      if (typeof target[names[i]] !== 'function') continue;
      try {
        var result = names[i] === 'requestFullscreen'
          ? target[names[i]].call(target, { navigationUI: 'hide' })
          : target[names[i]].call(target);
        if (result && typeof result.catch === 'function') result.catch(onReject || noop);
        return true;
      } catch (_) {
        return false;
      }
    }
    return false;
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
    var show = (!state.inside || state.entryPending || state.entryTimer) && !state.finaleOpen;
    el.entryCompass.hidden = !show;
    el.entryCompass.disabled = state.entryPending;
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
    if (state.inside) return;
    if (state.locked) {
      lockEntry();
      return;
    }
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
      state.entryError = true;
      renderEntryNote();
      if (el.entry) el.entry.hidden = false;
      updateEntryControlVisibility();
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

        navigator.serviceWorker.register('./sw.js?v=77').then(function (registration) {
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
    el.exitBtn = byId('exitBtn');
    el.sceneError = byId('sceneError');
    el.sceneErrorText = byId('sceneErrorText');
    el.sceneRetryBtn = byId('sceneRetryBtn');
    el.sceneSkipBtn = byId('sceneSkipBtn');
    el.caption = byId('caption');
    el.captionText = byId('captionText');
    el.finale = byId('finale');
    el.restartBtn = byId('restartBtn');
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
    bindEntry();
    bindGestures();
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
