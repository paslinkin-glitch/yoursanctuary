/* Yoursanctuary — application shell (v243). */
(function () {
  'use strict';

  var LOCK_KEY = 'sanctuary.fate.door.until';
  var LEGACY_LOCK_KEY = 'sanctuary.door.until';
  var LANG_KEY = 'sanctuary.lang';
  var WEB_LANG_KEY = 'sanctuary.web.lang.v241';
  var SEO_TITLE_RU = 'Твое пространство — пространство для эмоционального отдыха';
  var SEO_DESC_RU = 'Атмосферные путешествия через природу, музыку и кинематографические образы. Возможность отвлечься от повседневности.';
  var SEO_TITLE_EN = 'Твое пространство — a space for emotional rest';
  var SEO_DESC_EN = 'Atmospheric journeys through nature, music and cinematic imagery. A moment away from the everyday.';
  var MUTE_KEY = 'sanctuary.muted';
  var SHARE_TITLE = 'Твое пространство';
  var SHARE_URL = 'https://yoursanctuary.ru/?app=1';
  var STAGE_HINT_KEY = 'sanctuary.hint.seen';
  var HOLD_DELAY_MS = 250;
  var SWIPE_MIN = 42;
  var SWIPE_INTENT_MIN = 16;
  var SWIPE_TRANSITION_LOCK_MS = 80;
  var ENTRY_SWIPE = -45;
  var ENTRY_DISSOLVE_MS = 760;
  var PRESENCE_MIN = 940;
  var PRESENCE_MAX = 1780;
  var PRESENCE_DELTAS = [-3, -2, -1, 1, 2, 3, 4];
  var PRESENCE_MIN_DELAY = 6000;
  var PRESENCE_MAX_DELAY = 11000;
  var FAST_FRAME_MS = 1800;
  var TRANSITION_MS = 750;
  var DEEP_FADE_MS = 920;
  var FINAL_CLOSING_FADE_MS = 4.2;
  var FINAL_HOLD_MS = 700;
  var FINAL_CURTAIN_MS = 3500;
  var FINAL_DARK_MS = FINAL_HOLD_MS + FINAL_CURTAIN_MS;
  var FINAL_FREEZE_WAIT_MS = 520;
  var FINAL_TAIL_SCENES = 3;
  var TOTAL = 20;
  var ACT_SCENES = 20;
  var STARS_TOTAL = 20;
  var STARS_JOIN_INDEX = 18;
  var STARS_FADE_MS = 900;
  var FATE_TOTAL = 60;
  var FATE_BOUNDARY = 29;
  var FATE_SECOND = 30;
  var FATE_CIRCLE = 30;
  var FATE_IDLE_MS = 32000;
  var ROUTE_TRANSITIONS = {
    journey: {
      defaultMs: TRANSITION_MS,
      finalMs: 900,
      deepMs: DEEP_FADE_MS
    },
    fate: {
      defaultMs: TRANSITION_MS,
      finalMs: 900,
      deepMs: DEEP_FADE_MS
    },
    stars: {
      defaultMs: TRANSITION_MS,
      finalMs: STARS_FADE_MS,
      deepMs: TRANSITION_MS
    }
  };
  var PROD_ROUTE = Boolean(window.VIDEOS_PROD_02 && window.VIDEOS_PROD_02.length);

  var el = {};
  var state = {
    lang: 'ru',
    gift: false,
    stageHintTimer: 0,
    route: 'journey',
    lastAction: 'journey',
    locked: false,
    lockUntil: 0,
    inside: false,
    finaleOpen: false,
    finaleKind: 'even',
    finaleSettleTimer: 0,
    finaleActionsTimer: 0,
    session: null,
    index: 0,
    storyActive: false,
    frameReady: false,
    entryError: false,
    errorOpen: false,
    completed: false,
    historyPushed: false,
    historyReturning: false,
    holdStart: 0,
    holdTimer: 0,
    held: false,
    pointer: null,
    lastStageTouch: -Infinity,
    swallowControlClick: 0,
    swipeLockUntil: 0,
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
    controlsTimer: 0,
    shareTimer: 0,
    entryPending: false,
    prickTimer: 0,
    prickClassTimer: 0,
    swUpdatePending: false,
    swReloading: false,
    stars: {
      ended: false,
      startedAt: 0,
      staying: false,
      enterTimer: 0
    },
    fate: {
      available: true,
      missing: 0,
      maxSeen: 0,
      whisperShown: false,
      whisperPending: false,
      whisperTimer: 0,
      boundaryOpened: false,
      idleTimer: 0,
      idlePaused: false,
      idleRemaining: 0,
      idleDueAt: 0,
      seed: 0,
      number: '',
      response: '',
      kind: 'even'
    }
  };

  var I18N = {
    en: {
      brand: 'Твое пространство',
      subtitle: 'Change your world with a swipe',
      enter: 'ENTER',
      enterLabel: 'Begin the journey',
      journeyAction: 'Begin the journey',
      fateAction: 'Open your sanctuary',
      starsAction: 'To the stars',
      entryGroup: 'Choose a route',
      stageHintSwipe: 'Swipe up for the next scene',
      choiceTitle: 'Choose your path',
      choiceGroup: 'Choose a story',
      choiceJourneyMeta: '2 min 20 s · from light to storm',
      choiceStarsMeta: '2 min 20 s · from dark to light',
      choiceContinue: 'Stay in the flow',
      swipeHint: 'Swipe up',
      fateWhisper: 'The first circle is complete. Now the dream sinks deeper.',
      fateFinaleKicker: 'THE SECOND CIRCLE IS COMPLETE · 60 OF 60',
      fateCardSummary: '60 SCENES · TWO CIRCLES',
      fateSave: 'These two minutes were for you.\nWant to give them to someone who is tired right now?',
      cardShareUnsupported: 'Your browser cannot share image files. You can save the PNG instead.',
      cardDownloadFallback: 'Download PNG',
      fateLockKicker: 'The space is resting',
      fateLockHint: 'The door will open by itself. Or swipe right to step in sooner.',
      fateResponses: {
        held: '“You slowed down long enough for the deep to answer.”',
        quick: '“You moved like wind over water, and the dream still found you.”',
        even: '“Your own quiet rhythm carried you through both circles.”'
      },
      presence: 'IN SILENCE NOW',
      stageAudio: 'AUDIO • NOCTURNE DREAM',
      stageAudioOff: 'AUDIO • SILENCED',
      mute: 'Mute music',
      unmute: 'Turn on music',
      nextMusic: 'Change the music',
      nextMusicLabel: 'NEXT MUSIC',
      share: 'Share',
      shareAria: 'Share Твое пространство',
      shareText: 'A quiet vertical space — two minutes beyond the everyday.',
      shareCopied: 'Link copied',
      stageHold: 'HOLD TO PAUSE',
      stagePaused: 'PAUSED • RESUME',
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
        horizon: 'HORIZON',
        approach: 'APPROACH',
        ascent: 'ASCENT',
        stars: 'STARS',
        climb: 'CLIMB',
        snow: 'SNOW'
      },
      finaleHope: 'Beyond the last dark ridge, the stars are already waiting.',
      finaleStayAction: 'Stay a little longer',
      finaleStayAria: 'Stay on the last frame with the music',
      finaleStarsAria: 'Continue to the stars',
      starsFinalePhrase: '“You are among the stars now, and nothing here asks you to hurry.”',
      finaleEcho: {
        held: '“You ceased resisting the current — and the depths received you.”',
        quick: '“You moved like wind over water, touching only the peaks of stillness.”',
        even: '“Your journey had its own steady rhythm, unhurried and clear.”'
      },
      gift: 'Give silence',
      restart: 'Enter again',
      giftLine: 'Someone passed you 3 minutes of silence.',
      entryError: 'The first scene did not load. Choose a route to try again.',
      sceneError: 'The connection to this world has broken…',
      retry: 'Return',
      skip: 'Go on',
      exit: 'Exit',
      lockKicker: 'The space is resting',
      lockHint: 'It will open by itself. Or swipe right to enter now.'
    },
    ru: {
      brand: 'Твое пространство',
      subtitle: 'Смени мир свайпом',
      enter: 'ВОЙТИ',
      enterLabel: 'Отправиться в путешествие',
      journeyAction: 'Отправиться в путешествие',
      fateAction: 'Открыть пространство',
      starsAction: 'К звёздам',
      entryGroup: 'Выберите маршрут',
      stageHintSwipe: 'Листай вверх, чтобы сменить сцену',
      choiceTitle: 'Выбери свой путь',
      choiceGroup: 'Выберите историю',
      choiceJourneyMeta: '2 мин 20 с · от света к буре',
      choiceStarsMeta: '2 мин 20 с · из тьмы к свету',
      choiceContinue: 'Остаться в потоке',
      swipeHint: 'Свайпни вверх',
      fateWhisper: 'Первый круг завершён. Теперь сон опускается глубже.',
      fateFinaleKicker: 'ВТОРОЙ КРУГ ЗАВЕРШЁН · 60 ИЗ 60',
      fateCardSummary: '60 СЦЕН · ДВА КРУГА',
      fateSave: 'Эти две минуты были для тебя.\nХочешь подарить их кому-то, кто сейчас устал?',
      cardShareUnsupported: 'Браузер не может отправить изображение. Можно сохранить PNG.',
      cardDownloadFallback: 'Скачать PNG',
      fateLockKicker: 'Пространство отдыхает',
      fateLockHint: 'Дверь откроется сама. Или свайпните вправо, если захочется войти раньше.',
      fateResponses: {
        held: '«Ты замедлился настолько, что глубина ответила.»',
        quick: '«Ты шёл как ветер над водой, и сон всё равно нашёл тебя.»',
        even: '«Твой ровный тихий ритм провёл тебя через оба круга.»'
      },
      presence: 'СЕЙЧАС В ТИШИНЕ',
      stageAudio: 'ЗВУК • СУМЕРЕЧНЫЙ ДРИМ',
      stageAudioOff: 'ЗВУК • ОТКЛЮЧЁН',
      mute: 'Выключить музыку',
      unmute: 'Включить музыку',
      nextMusic: 'Сменить музыку',
      nextMusicLabel: 'СМЕНИТЬ МУЗЫКУ',
      share: 'Поделиться',
      shareAria: 'Поделиться Твое пространство',
      shareText: 'Тишина, в которую можно войти свайпом.',
      shareCopied: 'Ссылка скопирована',
      stageHold: 'УДЕРЖИВАЙТЕ ДЛЯ ПАУЗЫ',
      stagePaused: 'ПАУЗА • ПРОДОЛЖИТЬ',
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
        horizon: 'ГОРИЗОНТ',
        approach: 'ПРИБЛИЖЕНИЕ',
        ascent: 'ВОСХОЖДЕНИЕ',
        stars: 'ЗВЁЗДЫ',
        climb: 'ПОДЪЁМ',
        snow: 'СНЕГ'
      },
      finaleHope: 'За последним тёмным хребтом звёзды уже ждут.',
      finaleStayAction: 'Побыть здесь ещё',
      finaleStayAria: 'Остаться на последнем кадре со звуком',
      finaleStarsAria: 'Продолжить путь к звёздам',
      starsFinalePhrase: '«Ты среди звёзд, и здесь ничто не торопит.»',
      finaleEcho: {
        held: '«Ты перестал сопротивляться течению — и глубина приняла тебя.»',
        quick: '«Ты шёл как ветер над водой, касаясь лишь вершин тишины.»',
        even: '«У твоего пути был свой ровный ритм — неторопливый и ясный.»'
      },
      gift: 'Подарить тишину',
      restart: 'Войти снова',
      giftLine: 'Тебе передали 3 минуты тишины.',
      entryError: 'Первая сцена не загрузилась. Выберите маршрут, чтобы попробовать снова.',
      sceneError: 'Связь с этим миром прервалась…',
      retry: 'Вернуться',
      skip: 'Идти дальше',
      exit: 'Выход',
      lockKicker: 'Пространство отдыхает',
      lockHint: 'Оно откроется само. Или свайпните вправо, чтобы войти сейчас.'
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

  var JOURNEY_CAPTIONS = [
    { ru: 'Там начиналось что-то новое', en: 'Something new was beginning there' },
    { ru: 'Мир оказался гораздо больше', en: 'The world was much bigger' },
    { ru: 'Неизвестность манила за собой', en: 'The unknown was calling' },
    { ru: 'Хотелось узнать, что дальше', en: 'I wondered what lay ahead' },
    { ru: 'Время текло вместе с нами', en: 'Time flowed along with us' },
    { ru: 'Дорога постепенно теряла очертания', en: 'The path slowly lost definition' },
    { ru: 'Мир вдруг стал таким далёким', en: 'The world suddenly felt distant' },
    { ru: 'Небо больше не указывало путь', en: 'The sky no longer guided' },
    { ru: 'И вдруг вернулось тепло', en: 'And suddenly warmth returned' },
    { ru: 'Счастье оказалось совсем рядом', en: 'Happiness was closer than expected' },
    { ru: 'Хотелось остаться здесь навсегда', en: 'I wanted to stay forever' },
    { ru: 'Но тепло снова исчезало', en: 'But warmth was fading again' },
    { ru: 'Знакомый мир становился чужим', en: 'The familiar world felt strange' },
    { ru: 'Тишина больше не утешала', en: 'Silence no longer brought comfort' },
    { ru: 'Каждый шаг давался труднее', en: 'Every step was growing harder' },
    { ru: 'Мир больше не оберегал', en: 'The world offered no shelter' },
    { ru: 'Последнее тепло растворялось в сумерках', en: 'The last warmth faded away' },
    { ru: 'Впереди не осталось ничего знакомого', en: 'Nothing familiar lay ahead' },
    { ru: 'Всё, что держало, рушилось', en: 'Everything holding us was crumbling' },
    { ru: 'Мир поглотил последний свет', en: 'The world swallowed the light' }
  ];

  var STARS_CAPTIONS = [
    { ru: 'Всё началось с неизвестности', en: 'Everything began with the unknown' },
    { ru: 'Прошлое больше не указывало путь', en: 'The past offered no direction' },
    { ru: 'Свет оставался где-то наверху', en: 'Light remained somewhere far above' },
    { ru: 'Течение было сильнее воли', en: 'The current overpowered the will' },
    { ru: 'Обратный путь уже исчез', en: 'The way back had vanished' },
    { ru: 'От прошлого остались искры', en: 'Only sparks of yesterday remained' },
    { ru: 'Мир терял привычную форму', en: 'The world lost its shape' },
    { ru: 'Темнота оказалась глубже страха', en: 'Darkness reached deeper than fear' },
    { ru: 'И вдруг стало легче', en: 'And suddenly the weight lifted' },
    { ru: 'Мир возвращался по капле', en: 'The world returned drop by drop' },
    { ru: 'В тишине зарождалось утро', en: 'Morning was born in silence' },
    { ru: 'Земля снова держала нас', en: 'The earth held us again' },
    { ru: 'Страх остался где-то внизу', en: 'Fear remained somewhere far below' },
    { ru: 'Больше ничто не сдерживало', en: 'Nothing held us back anymore' },
    { ru: 'Свет наконец стал родным', en: 'Light finally felt like home' },
    { ru: 'Мир снова наполнился цветом', en: 'The world filled with color' },
    { ru: 'Тепло вернулось без обещаний', en: 'Warmth returned without any promises' },
    { ru: 'Больше некуда было спешить', en: 'There was nowhere to hurry' },
    { ru: 'Темнота больше не пугала', en: 'Darkness was no longer frightening' },
    { ru: 'Мы тоже часть бесконечности', en: 'We too belong to infinity' }
  ];

  /* The HUD line names the two layers that are actually playing: the music
     theme and the ambience bed the engine holds 10 dB under it. */
  var MUSIC_COPY = {
    journey: { en: 'WAYFARER', ru: 'СТРАННИК' },
    tension: { en: 'TENSION', ru: 'НАПРЯЖЕНИЕ' },
    abyss: { en: 'THE ABYSS', ru: 'БЕЗДНА' },
    hope: { en: 'HOPE', ru: 'НАДЕЖДА' },
    stars_dark: { en: 'DARK STARS', ru: 'ТЁМНЫЕ ЗВЁЗДЫ' },
    stars_rise: { en: 'RISING STARS', ru: 'ЗВЁЗДЫ ВВЫСЬ' },
    stars_light: { en: 'STARLIGHT', ru: 'ЗВЁЗДНЫЙ СВЕТ' }
  };

  var AMB_COPY = {
    wind: { en: 'FOREST WIND', ru: 'ЛЕСНОЙ ВЕТЕР' },
    rain: { en: 'RAIN', ru: 'ДОЖДЬ' },
    river: { en: 'RIVER', ru: 'РЕКА' },
    ocean: { en: 'OCEAN', ru: 'ОКЕАН' },
    fire: { en: 'HEARTH', ru: 'ОГОНЬ' },
    night: { en: 'NIGHT WOOD', ru: 'НОЧНОЙ ЛЕС' },
    space: { en: 'SPACE', ru: 'КОСМОС' }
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

  function isPwaMode() {
    try {
      if (window.matchMedia('(display-mode: standalone)').matches) return true;
      if (navigator.standalone === true) return true;
      if (window.matchMedia('(display-mode: fullscreen)').matches && !document.fullscreenElement) return true;
      return false;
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
    if (!navigator.vibrate) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { navigator.vibrate(pattern); } catch (_) {}
  }

  function readLangParam() {
    try {
      var value = new URLSearchParams(window.location.search).get('lang');
      return value === 'ru' || value === 'en' ? value : '';
    } catch (_) {
      return '';
    }
  }

  function syncSeoForLanguage(lang) {
    var russian = lang !== 'en';
    var title = russian ? SEO_TITLE_RU : SEO_TITLE_EN;
    var description = russian ? SEO_DESC_RU : SEO_DESC_EN;
    document.title = title;
    function setMeta(selector, value) {
      var node = document.head && typeof document.head.querySelector === 'function' ? document.head.querySelector(selector) : null;
      if (node) node.setAttribute('content', value);
    }
    setMeta('meta[name="description"]', description);
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:description"]', description);
    setMeta('meta[property="og:locale"]', russian ? 'ru_RU' : 'en_US');
    setMeta('meta[property="og:locale:alternate"]', russian ? 'en_US' : 'ru_RU');
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="twitter:description"]', description);
    setMeta('meta[property="og:image:alt"]', title);
    setMeta('meta[name="twitter:image:alt"]', title);
  }

  function isPublicWebLanguageHost() {
    var host = window.location.hostname || '';
    return host === 'digital-sanctuary.website.twcstorage.ru' ||
      host === 'yoursanctuary.ru' || host === 'www.yoursanctuary.ru';
  }

  function readLanguage() {
    var requested = readLangParam();
    if (isPublicWebLanguageHost()) {
      // Start the web feed in Russian even on devices carrying a legacy EN
      // setting or an old app link. Only a new explicit choice enables EN.
      // The standalone English SEO landing remains an intentional EN entry.
      if (requested === 'ru') return 'ru';
      var webSaved = storageGet(WEB_LANG_KEY);
      if (webSaved === 'ru' || webSaved === 'en') return webSaved;
      try {
        var params = new URLSearchParams(window.location.search);
        if (requested === 'en' && !params.has('app') && !params.has('route')) return 'en';
      } catch (_) {}
      return 'ru';
    }
    if (requested) return requested;
    var saved = storageGet(LANG_KEY);
    if (saved === 'ru' || saved === 'en') return saved;
    return 'ru';
  }

  function applyLanguage(lang, persist) {
    state.lang = lang === 'ru' ? 'ru' : 'en';
    document.documentElement.lang = state.lang;
    if (persist) {
      storageSet(LANG_KEY, state.lang);
      if (isPublicWebLanguageHost()) storageSet(WEB_LANG_KEY, state.lang);
      try {
        var url = new URL(window.location.href);
        url.searchParams.set('lang', state.lang);
        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState(window.history.state, '', url.toString());
        }
      } catch (_) {}
      syncSeoForLanguage(state.lang);
    }
    renderLanguage();
  }

  function renderLanguage() {
    var pack = I18N[state.lang] || I18N.en;
    var feedback = byId('entryFeedback');
    if (feedback) feedback.textContent = state.lang === 'ru' ? 'Обратная связь' : 'Feedback';
    if (el.lang) {
      el.lang.setAttribute('aria-label', state.lang === 'ru' ? 'Язык' : 'Language');
      Array.prototype.forEach.call(el.lang.querySelectorAll('[data-lang]'), function (node) {
        var active = node.getAttribute('data-lang') === state.lang;
        node.classList.toggle('is-active', active);
        node.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    if (el.entryTitle) el.entryTitle.textContent = pack.brand;
    var wordmark = byId('entryMinimalWordmark');
    var visibleBrand = state.lang === 'ru' ? 'Твое пространство' : 'Your sanctuary';
    if (wordmark) {
      var wordmarkParts = wordmark.querySelectorAll ? wordmark.querySelectorAll('span') : [];
      if (wordmarkParts.length === 2) {
        wordmarkParts[0].textContent = state.lang === 'ru' ? 'Твое' : 'Your';
        wordmarkParts[1].textContent = state.lang === 'ru' ? 'пространство' : 'sanctuary';
      }
      wordmark.setAttribute('aria-label', visibleBrand);
    }
    var bootWordmark = document.querySelector ? document.querySelector('.boot-wordmark') : null;
    if (bootWordmark) bootWordmark.textContent = visibleBrand;
    if (el.bootSplash) el.bootSplash.setAttribute('aria-label', visibleBrand);
    renderFinaleBrand();
    if (el.entry) el.entry.setAttribute('aria-label', state.lang === 'ru' ? 'Твое пространство' : 'Your sanctuary');
    var tagline = document.getElementById('portalTagline');
    if (tagline) tagline.textContent = pack.subtitle === 'Смени мир свайпом' ? 'Две минуты за пределами повседневности' : 'Two minutes beyond the everyday';
    if (el.entrySubtitle) {
      el.entrySubtitle.textContent = pack.subtitle;
      if (typeof el.entrySubtitle.replaceChildren === 'function') {
        var parts = pack.subtitle === I18N.ru.subtitle ? ['У каждого ', 'может быть ', 'другой мир'] : ['Everyone ', 'can have another ', 'world'];
        var emphasis = document.createElement('em');
        emphasis.textContent = parts[2];
        el.entrySubtitle.replaceChildren(parts[0], document.createElement('br'), parts[1], emphasis);
      }
    }
    if (el.entryActions) el.entryActions.setAttribute('aria-label', pack.entryGroup || 'Choose a route');
    if (el.swipeHintText) el.swipeHintText.textContent = pack.swipeHint || 'Swipe';
    if (el.entryNote) renderEntryNote();
    if (el.fateWhisper) el.fateWhisper.textContent = pack.fateWhisper || '';
    if (el.fateLockKicker) el.fateLockKicker.textContent = pack.fateLockKicker || '';
    if (el.fateLockHint) el.fateLockHint.textContent = pack.fateLockHint || '';
    if (el.fateFinaleKicker) el.fateFinaleKicker.textContent = freedomExperiment() ? (state.lang === 'ru' ? '30 ИЗ 30' : '30 OF 30') : (pack.fateFinaleKicker || '');
    if (el.fateSaveBtn) el.fateSaveBtn.textContent = pack.fateSave || 'Share';
    if (el.storySaveBtn) el.storySaveBtn.textContent = pack.fateSave || 'Share';
    if (el.fateReturnBtn) el.fateReturnBtn.textContent = pack.restart || 'Return';
    renderFateLock();
    applyMutedState();
    applyShareCopy();
    applyPausedState();
    if (el.restartBtn) el.restartBtn.textContent = state.lang === 'ru' ? 'Вернуться' : 'Return';
    renderFinaleCopy();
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
    renderStageHintCopy();
    if (state.finaleOpen && state.route === 'fate' && el.fateFinalePhrase) {
      state.fate.response = fateResponse(state.fate.kind);
      el.fateFinalePhrase.textContent = state.fate.response;
      if (el.fateCardNumber) el.fateCardNumber.textContent = '№ ' + state.fate.number;
      drawFateCard(state.fate.kind);
    } else if (state.finaleOpen && state.route !== 'fate') {
      drawFateCard(state.finaleKind);
    }
    updateLockText();
  }

  function renderEntryNote() {
    if (!el.entryNote) return;
    var pack = I18N[state.lang] || I18N.en;
    var text = state.entryPending ? '' :
      (state.entryError ? pack.entryError : (state.gift && !state.inside ? pack.giftLine : ''));
    el.entryNote.textContent = text;
  }

  function renderStageHintCopy() {
    var pack = I18N[state.lang] || I18N.en;
    if (el.stageHintSwipe) el.stageHintSwipe.textContent = pack.stageHintSwipe || I18N.en.stageHintSwipe;
    if (el.stageHintGift) {
      el.stageHintGift.hidden = !state.gift;
      if (state.gift) el.stageHintGift.textContent = pack.giftLine || I18N.en.giftLine;
    }
  }

  function stageHintSeen() {
    return storageGet(STAGE_HINT_KEY) === '1';
  }

  function markStageHintSeen() {
    storageSet(STAGE_HINT_KEY, '1');
  }

  function showStageHint() {
    if (!el.stageHint || !state.inside || !state.frameReady || state.finaleOpen) return;
    if (state.index !== 0) return;
    if (stageHintSeen()) return;
    if (document.hidden || state.entryPending || state.storyActive || state.errorOpen) return;
    markStageHintSeen();
    renderStageHintCopy();
    el.stageHint.hidden = false;
    window.clearTimeout(state.stageHintTimer);
    state.stageHintTimer = window.setTimeout(function () {
      state.stageHintTimer = 0;
      hideStageHint();
    }, 3600);
  }

  function hideStageHint() {
    window.clearTimeout(state.stageHintTimer);
    state.stageHintTimer = 0;
    if (el.stageHint) el.stageHint.hidden = true;
  }

  /* --------------------------------------------------------------- session */

  function sceneTotal() {
    var clips = state.session && state.session.clips ? state.session.clips : null;
    if (clips && clips.length) return clips.length;
    var list = window.VIDEOS_PROD_02;
    return list && list.length ? list.length : TOTAL;
  }

  function routeCircle() {
    if (freedomExperiment()) return window.YSFreedomV2.first;
    if (state.route === 'fate') return FATE_CIRCLE;
    if (state.route === 'stars') return STARS_TOTAL;
    return ACT_SCENES;
  }

  function pad2(value) {
    var number = Math.max(0, Number(value) || 0);
    return (number < 10 ? '0' : '') + number;
  }

  function pad3(value) {
    var number = Math.max(0, Math.round(Number(value) || 0));
    return (number < 10 ? '00' : (number < 100 ? '0' : '')) + number;
  }

  function buildStageProgress() {
    if (!el.stageProgress) return;
    var total = 7;
    if (el.stageProgress.children.length === total) return;
    el.stageProgress.innerHTML = '';
    el.stageProgress.style.gridTemplateColumns = 'repeat(' + total + ', minmax(0, 1fr))';
    for (var i = 0; i < total; i += 1) {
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
    var circle = routeCircle();
    var act = current < circle ? 1 : 2;
    var inAct = current - (act === 1 ? 0 : circle);
    if (el.stageSceneMeta) {
      el.stageSceneMeta.textContent = state.route === 'fate' ? '' : pack.scene + ' ' + pad2(current + 1) + ' • '
        + pack.act + ' ' + (act === 1 ? 'I' : 'II');
    }
    if (el.stageProgress) {
      var ticks = el.stageProgress.children;
      var boundaries = state.route === 'fate' ? [0,4,8,12,16,20,25] : [0,2,5,8,11,14,17];
      var active = boundaries.reduce(function (n, start, i) { return inAct >= start ? i : n; }, 0);
      for (var i = 0; i < ticks.length; i += 1) {
        ticks[i].classList.toggle('is-on', i <= active);
        ticks[i].classList.toggle('is-active', i === active);
      }
    }
  }

  function handheldDevice() {
    try {
      var ua = navigator.userAgent || '';
      if (/iphone|ipod|ipad|android|windows phone/i.test(ua)) return true;
      return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    } catch (_) {
      return false;
    }
  }

  function networkInfo() {
    var conn = null;
    try {
      conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
    } catch (_) {
      conn = null;
    }
    return {
      saveData: Boolean(conn && conn.saveData === true),
      type: conn && conn.type ? String(conn.type).toLowerCase() : '',
      effectiveType: conn && conn.effectiveType ? String(conn.effectiveType).toLowerCase() : ''
    };
  }

  function getBestVideoUrl(clip) {
    if (!clip) return '';
    if (window.SanctuaryPlayer && typeof window.SanctuaryPlayer.pickUrl === 'function') {
      return window.SanctuaryPlayer.pickUrl(clip);
    }
    var high = clip.url1080 || clip.url720 || clip.url || '';
    var low = clip.url720 || high;
    var info = networkInfo();
    if (info.saveData || handheldDevice()) return low;
    if (info.type === 'cellular') return low;
    if (info.type === 'wifi' || info.type === 'ethernet') return high;
    if (/^(slow-2g|2g|3g)$/.test(info.effectiveType)) return low;
    return high;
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

  function stageAudioText(clip) {
    var pack = I18N[state.lang] || I18N.en;
    if (state.muted) return pack.stageAudioOff;
    var music = '';
    var ambience = '';
    try {
      if (window.SanctuaryAudio) {
        if (typeof window.SanctuaryAudio.current === 'function') music = String(window.SanctuaryAudio.current() || '');
        if (typeof window.SanctuaryAudio.ambience === 'function') ambience = String(window.SanctuaryAudio.ambience() || '');
      }
    } catch (_) {}
    var parts = [];
    var theme = MUSIC_COPY[music];
    if (theme) parts.push(theme[state.lang] || theme.en);
    var beds = ambience ? ambience.split('+') : [];
    var bedNames = [];
    beds.forEach(function (key) {
      var bed = AMB_COPY[key];
      if (bed) bedNames.push(bed[state.lang] || bed.en);
    });
    if (bedNames.length) parts.push(bedNames.join(' + '));
    if (!parts.length) return pack.stageAudio;
    return (state.lang === 'ru' ? 'ЗВУК' : 'AUDIO') + ' • ' + parts.join(' · ');
  }

  function updateStageAudio(clip) {
    if (!el.stageAudioLabel) return;
    var pack = I18N[state.lang] || I18N.en;
    if (state.route === 'fate') {
      el.stageAudioLabel.textContent = pack.nextMusicLabel;
      return;
    }
    el.stageAudioLabel.textContent = stageAudioText(clip || currentClip());
  }

  function applyMutedState() {
    var pack = I18N[state.lang] || I18N.en;
    var fate = state.route === 'fate';
    updateStageAudio(currentClip());
    if (el.stageAudioBtn) {
      el.stageAudioBtn.classList.toggle('is-next-track', fate);
      el.stageAudioBtn.classList.toggle('is-muted', !fate && state.muted);
      el.stageAudioBtn.setAttribute('aria-pressed', fate ? 'false' : (state.muted ? 'true' : 'false'));
      el.stageAudioBtn.setAttribute('aria-label', fate ? pack.nextMusic : (state.muted ? pack.unmute : pack.mute));
      el.stageAudioBtn.setAttribute('data-action', fate ? 'next-track' : 'mute');
    }
  }

  function applyShareCopy() {
    var pack = I18N[state.lang] || I18N.en;
    if (el.stageShareBtn) el.stageShareBtn.setAttribute('aria-label', pack.shareAria || 'Share');
  }

  function applyPausedState() {
    if (el.stage) el.stage.classList.toggle('is-paused', state.paused);
    if (el.stageAudioBtn) el.stageAudioBtn.classList.toggle('is-paused', state.paused);
    if (el.stageHoldHint) {
      el.stageHoldHint.setAttribute('aria-label', state.paused ? t('stagePaused') : (state.lang === 'ru' ? 'Пауза' : 'Pause'));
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
        if (!state.muted && window.SanctuaryAudio && window.SanctuaryAudio.setPaused) {
          window.SanctuaryAudio.setPaused(false);
          if (state.audioPending) {
            startPendingAudio();
          } else {
            var clip = currentClip();
            if (clip && !window.SanctuaryAudio.current()) {
              window.SanctuaryAudio.play(state.index + 1, clip.archetype);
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
    if (!state.storyActive && !state.errorOpen) setControls(true);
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
    } else if (clip && state.inside && !state.paused && !document.hidden &&
      (state.route !== 'fate' || state.frameReady)) {
      if (window.SanctuaryAudio) {
        window.SanctuaryAudio.unlock();
        window.SanctuaryAudio.play(state.index + 1, clip.archetype);
      }
    } else if (!state.muted && clip && state.inside) {
      state.audioPending = {
        scene: state.index + 1,
        archetype: clip.archetype
      };
    }
    pulse(5);
    if (el.stage && el.stage.classList.contains('is-controls-visible')) setControls(true);
    track('audio_toggle', { muted: state.muted });
  }

  function nextFateMusic() {
    if (state.route !== 'fate' || !state.inside || state.finaleOpen || state.storyActive) return false;
    if (state.paused || state.errorOpen) return false;
    var engine = window.SanctuaryAudio;
    if (!engine || typeof engine.nextFateTrack !== 'function') return false;
    var changed = false;
    try { changed = Boolean(engine.nextFateTrack()); } catch (_) { changed = false; }
    pulse(5);
    if (el.stage && el.stage.classList.contains('is-controls-visible')) setControls(true);
    track('music_next', { route: 'fate', changed: changed });
    return changed;
  }

  function stageAudioAction() {
    if (state.route === 'fate') {
      nextFateMusic();
      return;
    }
    toggleMute();
  }

  function copyShareUrl() {
    var url = SHARE_URL;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return Promise.resolve(navigator.clipboard.writeText(url)).then(function () {
          return true;
        }, function () {
          return legacyCopyShareUrl(url);
        });
      }
    } catch (_) {}
    return Promise.resolve(legacyCopyShareUrl(url));
  }

  function legacyCopyShareUrl(text) {
    var area = null;
    try {
      area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '-9999px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      if (area.select) area.select();
      if (area.setSelectionRange) area.setSelectionRange(0, text.length);
      var copied = typeof document.execCommand === 'function' && document.execCommand('copy');
      if (area.remove) area.remove();
      return Boolean(copied);
    } catch (_) {
      if (area && area.remove) { try { area.remove(); } catch (__) {} }
      return false;
    }
  }

  function showShareNote() {
    if (!el.stageShareNote) return;
    var pack = I18N[state.lang] || I18N.en;
    el.stageShareNote.textContent = pack.shareCopied || 'Link copied';
    el.stageShareNote.hidden = false;
    window.clearTimeout(state.shareTimer);
    state.shareTimer = window.setTimeout(function () {
      state.shareTimer = 0;
      if (el.stageShareNote) el.stageShareNote.hidden = true;
    }, 2200);
  }

  function fallbackShareCopy() {
    copyShareUrl().then(function () { showShareNote(); }, function () { showShareNote(); });
  }

  function shareStage() {
    if (!state.inside || state.finaleOpen || state.storyActive) return;
    var pack = I18N[state.lang] || I18N.en;
    var payload = {
      title: SHARE_TITLE,
      text: pack.shareText || SHARE_TITLE,
      url: SHARE_URL
    };
    try {
      if (navigator.share) {
        var result = navigator.share(payload);
        if (result && typeof result.then === 'function') {
          result.then(function () {}, fallbackShareCopy);
        } else if (result === false) {
          fallbackShareCopy();
        }
      } else {
        fallbackShareCopy();
      }
    } catch (_) {
      fallbackShareCopy();
    }
    pulse(5);
    if (el.stage && el.stage.classList.contains('is-controls-visible')) setControls(true);
    goal('ys_share', { route: state.route, surface: 'app' });
    track('share', { route: state.route });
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
    if (!el.entryFooter || el.entryFooter.hidden) return;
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
    if (!el.entryFooter || el.entryFooter.hidden) return;
    if (!state.presence) state.presence = presenceCount();
    renderEntryFooter();
    schedulePresence();
  }

  function stopPresence() {
    window.clearTimeout(state.presenceTimer);
    state.presenceTimer = 0;
  }

  /* --------------------------------------------------------- runtime guards */

  function clearControlsTimer() {
    window.clearTimeout(state.controlsTimer);
    state.controlsTimer = 0;
  }

  function setControls(visible) {
    clearControlsTimer();
    if (!el.stage) return;
    el.stage.classList.toggle('is-controls-visible', visible !== false);
  }

  function clearFrameTimers() {
    clearControlsTimer();
    window.clearTimeout(state.audioTimer);
    window.clearTimeout(state.warmTimer);
    window.clearTimeout(state.prickTimer);
    window.clearTimeout(state.prickClassTimer);
    window.clearTimeout(state.shareTimer);
    state.audioTimer = 0;
    state.warmTimer = 0;
    state.prickTimer = 0;
    state.prickClassTimer = 0;
    state.shareTimer = 0;
    if (el.stageShareNote) el.stageShareNote.hidden = true;
  }


  function clearFateIdle() {
    window.clearTimeout(state.fate.idleTimer);
    state.fate.idleTimer = 0;
    state.fate.idleRemaining = 0;
    state.fate.idleDueAt = 0;
  }

  function pauseFateIdle() {
    if (state.route !== 'fate') return;
    if (!state.fate.idleTimer) return;
    state.fate.idleRemaining = Math.max(0, state.fate.idleDueAt - nowMs());
    window.clearTimeout(state.fate.idleTimer);
    state.fate.idleTimer = 0;
    state.fate.idlePaused = true;
  }

  function startFateIdle(delay) {
    if (state.route !== 'fate') return;
    clearFateIdle();
    if (!state.inside || state.finaleOpen || state.storyActive || state.paused) return;
    var wait = Math.max(0, Number(delay) || FATE_IDLE_MS);
    state.fate.idlePaused = false;
    state.fate.idleRemaining = wait;
    state.fate.idleDueAt = nowMs() + wait;
    state.fate.idleTimer = window.setTimeout(function () {
      state.fate.idleTimer = 0;
      state.fate.idleRemaining = 0;
      state.fate.idleDueAt = 0;
      if (state.route !== 'fate' || !state.inside || state.finaleOpen || state.storyActive) return;
      track('fate_idle', { frame: state.index + 1 });
    }, wait);
  }

  function resumeFateIdle() {
    if (state.route !== 'fate') return;
    if (!state.fate.idlePaused && !state.fate.idleRemaining) return;
    var wait = state.fate.idleRemaining || FATE_IDLE_MS;
    state.fate.idlePaused = false;
    startFateIdle(wait);
  }





  function suspendRuntime() {
    endHold(false);
    resetSwipeDrag();
    state.pointer = null;
    window.clearTimeout(state.audioTimer);
    window.clearTimeout(state.warmTimer);
    state.audioTimer = 0;
    state.warmTimer = 0;
    if (state.stars.staying) {
      var stay = window.SanctuaryPlayer && typeof window.SanctuaryPlayer.active === 'function'
        ? window.SanctuaryPlayer.active() : null;
      if (stay && typeof stay.pause === 'function') {
        try { stay.pause(); } catch (_) {}
      }
    }
    pauseFateIdle();
    stopPresence();
  }

  function resumeRuntime() {
    if (document.hidden) return;
    revealEntryOnFirstFrame();
    if (!state.entryTimer && !state.paused) showStageHint();
    if (state.stars.staying) {
      var stay = window.SanctuaryPlayer && typeof window.SanctuaryPlayer.active === 'function'
        ? window.SanctuaryPlayer.active() : null;
      playStayVideo(stay);
    }
    if (state.inside && !state.finaleOpen && !state.paused && !state.muted && !state.entryPending) {
      if (state.audioPending) {
        startPendingAudio();
      } else {
        var clip = currentClip();
        if (clip && window.SanctuaryAudio && !window.SanctuaryAudio.current()) {
          window.SanctuaryAudio.play(state.index + 1, clip.archetype);
        }
      }
    }
    resumeFateIdle();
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

  function shuffle(list) {
    var copy = list.slice();
    for (var i = copy.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var swap = copy[i];
      copy[i] = copy[j];
      copy[j] = swap;
    }
    return copy;
  }

  function copyClip(clip) {
    var copy = {};
    for (var key in clip) {
      if (Object.prototype.hasOwnProperty.call(clip, key)) copy[key] = clip[key];
    }
    return copy;
  }

  function fateSourceKey(clip) {
    var page = String(clip.sourcePage || '');
    var host = /pexels/i.test(page) ? 'pexels' : (/pixabay/i.test(page) ? 'pixabay' : 'local');
    var match = /(?:id-|video\/)(\d+)/.exec(page);
    var id = match ? match[1] : String(clip.sourceId || clip.id || '');
    return host + ':' + id;
  }

  function gatherFatePool() {
    var source = window.VIDEOS_UNIFIED;
    if (!source || !source.length) {
      source = [];
      var first = window.VIDEOS_DATA || [];
      var second = window.VIDEOS_PEXELS || window.VIDEOS_PEXELS_DATA || [];
      for (var a = 0; a < first.length; a += 1) source.push(first[a]);
      for (var b = 0; b < second.length; b += 1) source.push(second[b]);
    }
    var storyKeys = {};
    var stories = [window.VIDEOS_PROD_02, window.VIDEOS_STARS];
    for (var s = 0; s < stories.length; s += 1) {
      var story = stories[s];
      if (!Array.isArray(story)) continue;
      for (var t = 0; t < story.length; t += 1) storyKeys[fateSourceKey(story[t])] = true;
    }
    var seen = {};
    var pool = [];
    for (var i = 0; i < source.length; i += 1) {
      var clip = source[i];
      if (!clip || !(clip.url720 || clip.url1080 || clip.url)) continue;
      var key = fateSourceKey(clip);
      if (!key || seen[key] || storyKeys[key]) continue;
      seen[key] = true;
      pool.push(clip);
    }
    return pool;
  }

  function fateKind(clip) {
    var category = String(clip && clip.soundCategory ? clip.soundCategory : '');
    if (category === 'water') return 'water';
    if (category === 'road') return 'road';
    if (category === 'space') return 'space';
    return 'fog';
  }

  function fateBoundaryClip(pool) {
    var forest = [];
    var fog = [];
    for (var i = 0; i < pool.length; i += 1) {
      var clip = pool[i];
      var category = String(clip.soundCategory || '');
      if (category !== 'fog' && category !== 'rain') continue;
      var text = String(clip.title || '') + ' ' + String(clip.caption_en || '');
      if (/forest|wood|tree|spruce|pine|branch|canopy|grove|thicket/i.test(text)) forest.push(clip);
      else fog.push(clip);
    }
    var pick = forest.length ? forest[Math.floor(Math.random() * forest.length)] : fog[0];
    if (pick) return pick;
    for (var j = 0; j < pool.length; j += 1) {
      if (fateKind(pool[j]) === 'fog') return pool[j];
    }
    return pool[0] || null;
  }

  function takeKind(list, kind, count) {
    var taken = [];
    for (var i = 0; i < list.length && taken.length < count; i += 1) {
      if (fateKind(list[i]) === kind) {
        taken.push(list.splice(i, 1)[0]);
        i -= 1;
      }
    }
    return taken;
  }

  function byFateKinds(list, order) {
    var out = [];
    for (var i = 0; i < order.length; i += 1) {
      for (var j = 0; j < list.length; j += 1) {
        if (fateKind(list[j]) === order[i]) out.push(list[j]);
      }
    }
    return out;
  }

  function freedomV2Enabled() {
    try {
      return Boolean(window.YSFreedomV2 && window.YSFreedomV2.enabled());
    } catch (_) { return false; }
  }

  function freedomExperiment() {
    return state.route === 'fate' && freedomV2Enabled();
  }

  function freedomBoundary(index) {
    return freedomExperiment() && index === window.YSFreedomV2.first - 1 && !state.fate.boundaryOpened;
  }

  function buildFateSession() {
    var pool = gatherFatePool();
    if (freedomExperiment()) {
      var experimental = window.YSFreedomV2.build(pool, fateSourceKey);
      state.fate.available = experimental.length === window.YSFreedomV2.total;
      state.fate.missing = Math.max(0, window.YSFreedomV2.total - experimental.length);
      state.fate.maxSeen = 0;
      return experimental.map(copyClip);
    }
    if (pool.length < FATE_TOTAL) {
      state.fate.available = false;
      state.fate.missing = FATE_TOTAL - pool.length;
      return [];
    }
    state.fate.available = true;
    state.fate.missing = 0;
    var boundary = fateBoundaryClip(pool);
    if (!boundary) return [];
    var working = [];
    for (var i = 0; i < pool.length; i += 1) {
      if (pool[i] !== boundary) working.push(pool[i]);
    }
    var fog = shuffle(working.filter(function (clip) { return fateKind(clip) === 'fog'; }));
    var water = shuffle(working.filter(function (clip) { return fateKind(clip) === 'water'; }));
    var space = shuffle(working.filter(function (clip) { return fateKind(clip) === 'space'; }));
    var road = shuffle(working.filter(function (clip) { return fateKind(clip) === 'road'; }));
    var first = [];
    first = first.concat(takeKind(fog, 'fog', 11));
    first = first.concat(takeKind(water, 'water', 12));
    first = first.concat(takeKind(space, 'space', 3));
    first = first.concat(takeKind(road, 'road', 3));
    if (first.length < FATE_BOUNDARY) {
      var spare = shuffle(fog.concat(water, space, road));
      for (var s = 0; s < spare.length && first.length < FATE_BOUNDARY; s += 1) {
        if (first.indexOf(spare[s]) === -1) first.push(spare[s]);
      }
    }
    first = first.slice(0, FATE_BOUNDARY);
    first.push(boundary);
    var remaining = working.filter(function (clip) { return first.indexOf(clip) === -1; });
    var second = byFateKinds(shuffle(remaining), ['water', 'fog', 'space', 'road']);
    if (second.length > FATE_TOTAL - FATE_CIRCLE) second = second.slice(0, FATE_TOTAL - FATE_CIRCLE);
    var result = first.concat(second);
    var clips = [];
    for (var k = 0; k < result.length; k += 1) clips.push(copyClip(result[k]));
    state.fate.maxSeen = 0;
    return clips;
  }

  function routeName(route) {
    if (route === 'fate') return 'fate';
    if (route === 'stars') return 'stars';
    return 'journey';
  }

  function firstFramePoster(route) {
    var name = routeName(route);
    if (name === 'journey') return './assets/story-journey.webp';
    if (name === 'stars') return './assets/story-stars.webp?v=243';
    return '';
  }

  function bindCaptions(clips, captions) {
    for (var i = 0; i < clips.length && i < captions.length; i += 1) {
      clips[i].caption_en = captions[i].en;
      clips[i].caption_ru = captions[i].ru;
    }
    return clips;
  }

  function buildSession(route) {
    var name = routeName(route);
    state.route = name;
    if (name === 'fate') return buildFateSession();
    if (name === 'stars') {
      var stars = window.VIDEOS_STARS;
      if (!Array.isArray(stars) || stars.length !== STARS_TOTAL) return [];
      var starClips = [];
      for (var s = 0; s < stars.length; s += 1) {
        var starClip = stars[s];
        if (starClip && (starClip.url720 || starClip.url1080 || starClip.url)) {
          starClips.push(copyClip(starClip));
        }
      }
      if (starClips.length !== STARS_TOTAL) return [];
      return bindCaptions(starClips, STARS_CAPTIONS);
    }
    var list = window.VIDEOS_PROD_02;
    if (!list || !list.length) return [];
    var clips = [];
    for (var i = 0; i < list.length && clips.length < TOTAL; i += 1) {
      var clip = list[i];
      if (clip && clip.url) clips.push(copyClip(clip));
    }
    if (!clips.length) return [];
    return bindCaptions(clips, JOURNEY_CAPTIONS);
  }

  function startSession(route) {
    var name = routeName(route);
    if (state.stars.staying) stopStarsStay();
    clearStarsEnter();
    clearFinaleSequence();
    var clips = state.session && state.session.route === name && state.session.clips && state.session.clips.length
      ? state.session.clips
      : buildSession(name);
    if (!clips.length) return false;
    viewedScenes.clear();
    state.route = name;
    state.lastAction = name;
    state.stars.ended = false;
    state.stars.startedAt = nowMs();
    clearFrameTimers();
    resetSwipeDrag();
    hideStageHint();
    window.clearTimeout(state.entryTimer);
    state.entryTimer = 0;
    state.session = { route: name, clips: clips };
    state.index = 0;
    state.storyActive = false;
    state.frameReady = false;
    state.pendingFrameError = null;
    state.entryError = false;
    state.errorOpen = false;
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
    state.swipeLockUntil = 0;
    state.fate.maxSeen = 0;
    state.fate.whisperShown = false;
    state.fate.whisperPending = false;
    state.fate.boundaryOpened = false;
    hideFreedomChoice();
    state.fate.idlePaused = false;
    state.fate.idleRemaining = 0;
    state.fate.idleDueAt = 0;
    fateCardImages = {}; // Drop the previous postcard's decoded image.
    fateCardDrawToken += 1;
    state.fate.seed = Math.floor(Math.random() * 900) + 100;
    state.fate.number = (name === 'fate' ? 'F-' : name === 'stars' ? 'S-' : 'P-') + pad3(state.fate.seed) + '-' + pad2(new Date().getDate());
    state.fate.response = '';
    state.fate.kind = 'even';
    window.clearTimeout(state.fate.whisperTimer);
    window.clearTimeout(state.fate.idleTimer);
    state.fate.whisperTimer = 0;
    state.fate.idleTimer = 0;
    hideFateWhisper();
    applyPausedState();
    hideSceneError();
    renderEntryNote();
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active', 'is-prick');
    if (el.stage) el.stage.classList.toggle('is-stars-route', name === 'stars');
    if (el.stage) el.stage.classList.toggle('is-fate-route', name === 'fate');
    stopPresence();
    pushHistory();

    document.body.classList.add('is-inside');
    state.entryPending = Boolean(el.entry && !el.entry.hidden);
    if (el.stage) el.stage.inert = state.entryPending;
    if (el.entry) el.entry.classList.remove('is-leaving');
    updateEntryControlVisibility();
    renderEntryNote();
    if ((PROD_ROUTE || state.route === 'fate') && el.stage) el.stage.classList.add('is-zero-ui');
    window.SanctuaryPlayer.init();
    if (window.SanctuaryAudio) {
      if (typeof window.SanctuaryAudio.setRoute === 'function') window.SanctuaryAudio.setRoute(name);
      window.SanctuaryAudio.unlock();
      if (window.SanctuaryAudio.setPaused) window.SanctuaryAudio.setPaused(false);
      // Start audio after the first video frame, not during its initial download.
    }
    applyMutedState();
    showFrame(0, { fadeMs: 1, silent: true });
    if (state.route === 'fate') startFateIdle(FATE_IDLE_MS);
    goal('ys_start', { route: state.route });
    track('session_start', { scenes: clips.length, route: state.route });
    return true;
  }

  function revealEntryOnFirstFrame() {
    if (!state.entryPending || !state.frameReady || !state.inside || document.hidden) return;
    state.entryPending = false;
    renderEntryNote();
    el.entry.inert = true;
    if (el.stage) {
      el.stage.inert = false;
      el.stage.focus({ preventScroll: true });
    }
    el.entry.classList.add('is-leaving');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    state.entryTimer = window.setTimeout(function () {
      state.entryTimer = 0;
      if (state.inside) el.entry.hidden = true;
      updateEntryControlVisibility();
      showStageHint();
    }, reduce ? 0 : ENTRY_DISSOLVE_MS + 25);
    startPendingAudio(currentClip());
  }

  function startPendingAudio(clip) {
    window.clearTimeout(state.audioTimer);
    state.audioTimer = 0;
    if (state.paused || document.hidden) return;
    if (clip && clip !== currentClip()) return;
    var task = state.audioPending;
    if (!task) return;
    if (state.entryPending || (state.route === 'fate' && !state.frameReady)) return;
    state.audioPending = null;
    if (state.muted) return;
    if (window.SanctuaryAudio) window.SanctuaryAudio.play(task.scene, task.archetype);
  }

  function warmFollowingFrame() {
    if (!state.inside || state.paused || state.finaleOpen || !state.session || document.hidden) return;
    if (freedomBoundary(state.index)) return;
    if (state.index >= state.session.clips.length - FINAL_TAIL_SCENES) return;
    var following = state.session.clips[state.index + 1];
    if (!following) return;
    var player = window.SanctuaryPlayer;
    var active = player && typeof player.active === 'function' ? player.active() : null;
    if (!active || active.readyState < 3) return;
    if (typeof player.canWarmAudio === 'function' && !player.canWarmAudio()) return;
    try {
      var at = active.currentTime;
      var safe = false;
      for (var i = 0; i < active.buffered.length; i++) {
        if (active.buffered.start(i) <= at && active.buffered.end(i) - at >= Math.min(3, Math.max(0, active.duration - at))) safe = true;
      }
      if (!safe && active.readyState < 4) return;
    } catch (_) { return; }
    if (window.SanctuaryAudio && typeof window.SanctuaryAudio.warm === 'function') {
      window.SanctuaryAudio.warm(state.index + 2, following.archetype);
    }
  }

  function handleFrameReady(clip) {
    if (!clip || clip !== currentClip()) return;
    if (!state.inside) return;
    state.frameReady = true;
    if (freedomBoundary(state.index)) showFreedomChoice();
    if (el.stage && window.SanctuaryPlayer && typeof window.SanctuaryPlayer.level === 'function') {
      el.stage.dataset.quality = window.SanctuaryPlayer.level();
    }
    updateCaption(clip, state.index);
    var hadEntry = state.entryPending;
    revealEntryOnFirstFrame();
    startPendingAudio(clip);
    if (!hadEntry) showStageHint();
  }


  function handleFrameError(clip) {
    if (state.finaleOpen) return;
    if (!state.inside) return;
    if (!clip || clip !== currentClip()) return;
    if (state.errorOpen) return;
    if (state.paused) {
      state.pendingFrameError = clip;
      return;
    }
    if (state.storyActive) return;
    clearFrameTimers();
    hideStageHint();
    state.audioPending = null;
    track('frame_error', { index: state.index + 1, scene: clip && clip.id });
    if (state.entryPending) {
      state.entryPending = false;
      state.inside = false;
      state.entryError = true;
      state.frameReady = false;
      document.body.classList.remove('is-inside');
      window.SanctuaryPlayer.reset();
      if (window.SanctuaryAudio) window.SanctuaryAudio.stop(0.15);
      if (el.entry) el.entry.inert = false;
      updateEntryControlVisibility();
      renderEntryNote();
      startPresence();
      focusEntry();
      dropHistory();
      return;
    }
    showSceneError(clip);
  }

  function handlePlayerEnd(clip) {
    if (!state.inside || state.finaleOpen || state.entryPending) return;
    if (state.route !== 'stars' || !state.session) return;
    if (state.index !== state.session.clips.length - 1) return;
    if (clip && clip !== currentClip()) return;
    endSession();
  }

  function resetStarsRoute() {
    state.stars.ended = false;
    state.stars.startedAt = 0;
    state.stars.staying = false;
    if (el.stage) el.stage.classList.remove('is-stars-route');
    document.body.classList.remove('is-stars-finale', 'is-stars-stay');
  }

  function showSceneError(clip) {
    if (!state.session || state.finaleOpen) return;
    hideFreedomChoice();
    resetSwipeDrag();
    state.errorOpen = true;
    state.frameReady = false;
    state.audioPending = null;
    state.storyActive = false;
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
    if (freedomBoundary(state.index)) lockFreedomChoice('default');
    showFrame(state.index + 1, { fadeMs: 220 });
    track('scene_skip', { index: state.index });
  }

  function transitionProfile(route) {
    return ROUTE_TRANSITIONS[route] || ROUTE_TRANSITIONS.journey;
  }

  /* Raw test mode (v182): the Fate route cuts from frame to frame with no
     dissolve, so the scene engine itself is what the check sees. */
  function rawFateMode() {
    return window.RAW_TEST_MODE === true && state.route === 'fate';
  }


  function forwardFadeMs(index, total, clip) {
    var profile = transitionProfile(state.route);
    if (state.route === 'stars' && index === STARS_JOIN_INDEX) return STARS_FADE_MS;
    if (PROD_ROUTE && index === total - 1) return profile.finalMs;
    var quick = state.frameStartedAt > 0 && nowMs() - state.frameStartedAt < FAST_FRAME_MS;
    if (quick && isViscousFrame(clip)) return profile.deepMs;
    return profile.defaultMs;
  }

  function backwardFadeMs(index) {
    var profile = transitionProfile(state.route);
    if (state.route === 'stars' && index === STARS_JOIN_INDEX) return STARS_FADE_MS;
    return profile.defaultMs;
  }

  function showFrame(index, options) {
    var opts = options || {};
    if (!state.session) return;
    if (state.held) endHold(false);
    var clips = state.session.clips;
    if (index < 0 || index >= clips.length) return;
    var fromIndex = state.index;
    hideFreedomChoice();
    hideSceneError();
    if (state.index !== index && state.inside) {
      state.dwell.push(Math.max(0, nowMs() - state.frameStartedAt));
      state.frameStartedAt = nowMs();
    }
    if (index !== 0) hideStageHint();
    state.index = index;
    playbackSample = null;
    state.frameReady = false;
    state.pendingFrameError = null;
    var clip = clips[index];
    var quality = getBestVideoUrl(clip);
    if (el.stage) {
      el.stage.dataset.phase = stagePhase(clip && clip.stage);
      el.stage.dataset.quality = quality && quality === (clip && clip.url1080) ? '1080' : '720';
      el.stage.classList.toggle('is-deep-shadow', isDeepShadowFrame(clip));
    }
    var following = freedomBoundary(index) ? null : (clips[index + 1] || null);
    var quietTail = index >= clips.length - FINAL_TAIL_SCENES;
    /* Nothing is warmed past the tail: the closing frame is the only picture
       left, so the spare must not spend a decoder or the last of the channel
       on a clip the session will never show. */
    if (quietTail) following = null;
    var fadeMs = opts.fadeMs || forwardFadeMs(index, clips.length, clip);
    if (rawFateMode()) fadeMs = 0;
    setControls(false);

    window.clearTimeout(state.audioTimer);
    window.clearTimeout(state.warmTimer);
    window.clearTimeout(state.prickTimer);
    window.clearTimeout(state.prickClassTimer);
    state.audioTimer = 0;
    state.warmTimer = 0;
    state.prickTimer = 0;
    state.prickClassTimer = 0;
    state.audioPending = state.muted ? null : {
      scene: index + 1,
      archetype: clip && clip.archetype
    };
    hideCaption();
    if (el.captionText) el.captionText.textContent = captionForClip(clip, index, state.lang) || '';
    window.SanctuaryPlayer.show(clip, following, {
      fadeMs: fadeMs,
      retry: Boolean(opts.retry),
      raw: rawFateMode(),
      backward: index < fromIndex,
      previous: quietTail ? null : (clips[index - 1] || null),
      poster: index === 0 ? firstFramePoster(state.route) : ''
    });
    if (window.SanctuaryAudio && window.SanctuaryAudio.unlock) window.SanctuaryAudio.unlock();
    state.warmTimer = window.setTimeout(function () {
      state.warmTimer = 0;
      warmFollowingFrame();
    }, 180);
    applyDepth(depthFor(index, clips.length));

    state.storyActive = false;
    if (el.stage) el.stage.classList.remove('is-story-active');

    updateStageHud(index, clip);
    updateStageAudio(clip);

    if (!freedomExperiment() && state.route === 'fate' && index === FATE_SECOND && state.fate.whisperPending && !state.fate.whisperShown) {
      state.fate.whisperPending = false;
      scheduleFateWhisper(420);
    }

    track('frame', { index: index + 1, scene: clip.id, stage: clip.stage, route: state.route, quality: el.stage && el.stage.dataset.quality });
  }

  function depthFor(index, total) {
    /* A continuous story master owns its own closing tail; only the looping
       Fate takes use the three-step engine duck. */
    if (state.route === 'journey' || state.route === 'stars') return 1;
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

  function averageDwell() {
    var dwell = state.dwell || [];
    if (dwell.length < 3) return 0;
    var total = 0;
    for (var i = 0; i < dwell.length; i += 1) total += dwell[i];
    return total / dwell.length;
  }

  function adaptFateNext(nextIndex) {
    if (state.route !== 'fate' || !state.session || freedomExperiment()) return;
    var clips = state.session.clips;
    if (nextIndex <= state.fate.maxSeen) return;
    if (nextIndex === FATE_BOUNDARY || nextIndex === FATE_SECOND) return;
    if (nextIndex >= clips.length) return;
    var average = averageDwell();
    var want = '';
    if (state.holds >= 2 || average > 6500) want = 'calm';
    else if (state.quickSwipes >= 2 || (average && average < 2400)) want = 'intense';
    if (!want) return;
    var currentKind = fateKind(clips[nextIndex]);
    if (want === 'calm' && (currentKind === 'fog' || currentKind === 'space')) return;
    if (want === 'intense' && currentKind === 'water') return;
    var start = nextIndex < FATE_CIRCLE ? 0 : FATE_CIRCLE;
    var end = nextIndex < FATE_CIRCLE ? FATE_BOUNDARY : clips.length;
    for (var j = end - 1; j > nextIndex; j -= 1) {
      if (j === FATE_BOUNDARY || j === FATE_SECOND) continue;
      if (j < start) continue;
      var kind = fateKind(clips[j]);
      var hit = want === 'calm'
        ? (kind === 'fog' || kind === 'space')
        : (kind === 'water');
      if (!hit) continue;
      var swap = clips[nextIndex];
      clips[nextIndex] = clips[j];
      clips[j] = swap;
      return;
    }
  }

  // Overlay is solely presentation. Its anchors are from Lab v2's reviewed
  // u-37 remains the interaction anchor; new video uses the same cover fit.
  function hideFreedomChoice() {
    var panel = byId('freedomChoice');
    if (panel) panel.hidden = true;
  }

  function showFreedomChoice() {
    var panel = byId('freedomChoice');
    if (!panel || !state.frameReady || !freedomBoundary(state.index)) return;
    var clip = currentClip();
    if (!clip || clip.id !== window.YSFreedomV2.anchor) return;
    panel.setAttribute('aria-label', state.lang === 'ru' ? 'Выбрать сюжет' : 'Choose a story');
    byId('freedomWater').textContent = state.lang === 'ru' ? 'Путь' : 'Journey';
    byId('freedomMountain').textContent = state.lang === 'ru' ? 'К звёздам' : 'To the stars';
    byId('freedomContinue').textContent = state.lang === 'ru' ? 'Продолжить' : 'Continue';
    panel.hidden = false;
    // Scale normalized video coordinates through the same cover fit.
    var video = window.SanctuaryPlayer.active();
    if (!el.stage || !video || !video.videoWidth || !video.videoHeight) return;
    var w=el.stage.clientWidth, h=el.stage.clientHeight;
    if (!w || !h) return;
    var scale=Math.max(w/video.videoWidth,h/video.videoHeight);
    var vw=video.videoWidth*scale, vh=video.videoHeight*scale;
    [['freedomWater',.50,.62],['freedomMountain',.60,.24]].forEach(function(z) {
      var button=byId(z[0]);
      button.style.left=(w/2+(z[1]-.5)*vw)+'px';
      button.style.top=(h/2+(z[2]-.5)*vh)+'px';
    });
  }

  function lockFreedomChoice(choice) {
    if (!freedomBoundary(state.index) || !state.session) return;
    state.fate.boundaryOpened = true;
    hideFreedomChoice();
    track('freedom_v2_choice', { choice: choice, position: state.index + 1 });
  }

  function chooseFreedomDirection(route) {
    if (route !== 'journey' && route !== 'stars' && route !== 'continue') return;
    if (!state.inside || state.paused || state.entryPending || state.errorOpen || !state.frameReady || !freedomBoundary(state.index)) return;
    if (route === 'continue') {
      lockFreedomChoice('continue');
      nextFrame();
      return;
    }
    track('freedom_v2_choice', { choice: route, position: state.index + 1 });
    selectStory(route, true);
  }

  function closeStoryChoice() {
    hideFreedomChoice();
    var panel = byId('storyChoice');
    if (panel) panel.hidden = true;
    if (el.stage) el.stage.classList.remove('is-story-active');
    state.storyActive = false;
  }

  function openStoryChoice() {
    var panel = byId('storyChoice');
    if (!panel) return;
    state.storyActive = true;
    clearFateIdle();
    hideCaption();
    hideFateWhisper();
    setControls(false);
    el.stage.classList.add('is-story-active');
    panel.hidden = false;
    var ru = state.lang === 'ru';
    var pack = I18N[state.lang] || I18N.en;
    byId('chooseJourneyTitle').textContent = ru ? 'Путь' : 'Journey';
    byId('chooseStarsTitle').textContent = ru ? 'К звёздам' : 'To the stars';
    byId('chooseJourneyMeta').textContent = pack.choiceJourneyMeta || '2 min 20 s';
    byId('chooseStarsMeta').textContent = pack.choiceStarsMeta || '2 min 20 s';
    byId('continueFlow').textContent = pack.choiceContinue || 'Stay in the flow';
    var title = byId('choiceTitle');
    if (title) title.textContent = pack.choiceTitle || 'Choose your path';
    panel.setAttribute('aria-label', pack.choiceGroup || 'Choose a story');
    byId('choiceExit').setAttribute('aria-label', ru ? 'Выйти' : 'Exit');
    var shell = byId('choicePanel');
    if (shell && typeof shell.focus === 'function') shell.focus({preventScroll:true});
  }

  function continueRandom() {
    if (!state.storyActive || !state.inside) return;
    closeStoryChoice();
    nextFrame();
    if (el.stage && typeof el.stage.focus === 'function') el.stage.focus({preventScroll:true});
    if (state.route === 'fate') startFateIdle(FATE_IDLE_MS);
  }

  function selectStory(route, fromFreedomHotspot) {
    if (!state.inside || (!state.storyActive && !fromFreedomHotspot)) return;
    var clips = buildSession(route);
    if (!clips.length) {
      state.route = 'fate';
      return;
    }
    closeStoryChoice();
    state.session = {route:route, clips:clips};
    startSession(route);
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
    if (freedomExperiment()) {
      if (freedomBoundary(state.index)) lockFreedomChoice('default');
      state.fate.maxSeen = Math.max(state.fate.maxSeen, nextIndex);
    } else if (state.route === 'fate') {
      if (state.index === FATE_BOUNDARY && nextIndex === FATE_SECOND && !state.fate.boundaryOpened) {
        state.fate.boundaryOpened = true;
        state.fate.whisperPending = false;
        openStoryChoice();
        return;
      }
      adaptFateNext(nextIndex);
      state.fate.maxSeen = Math.max(state.fate.maxSeen, nextIndex);
    }
    var nextOptions = {};
    if (options) {
      for (var key in options) {
        if (Object.prototype.hasOwnProperty.call(options, key)) nextOptions[key] = options[key];
      }
    }
    if (!nextOptions.fadeMs) {
      nextOptions.fadeMs = forwardFadeMs(nextIndex, state.session.clips.length, state.session.clips[nextIndex] || null);
    }
    showFrame(nextIndex, nextOptions);
  }

  function previousFrame() {
    if (state.paused || state.entryPending || state.errorOpen) return;
    if (state.storyActive) return;
    if (!state.session) return;
    if (state.index <= 0) return;
    showFrame(state.index - 1, { fadeMs: backwardFadeMs(state.index) });
  }

  /* The engine warms the spare as soon as a drag clearly runs in one direction,
     not when the finger lifts: the frame the viewer is heading to gets the same
     head start forward and back. It is a hint only; the committed swipe decides.
     On a handheld the player allows this only for the next catalogue frame and
     only while the visible frame is playing; the idle 500 ms prewarm is unchanged.
     A drag that ends without a swipe hands the spare back to the frame on screen. */
  function intendSwipe(direction) {
    if (!state.session || !state.inside || state.paused || state.finaleOpen || state.storyActive) return false;
    if (direction > 0 && freedomBoundary(state.index)) return false;
    if (state.index >= state.session.clips.length - FINAL_TAIL_SCENES) return false;
    var player = window.SanctuaryPlayer;
    if (!player || typeof player.intend !== 'function') return false;
    var clip = state.session.clips[state.index + direction];
    if (!clip) return false;
    return Boolean(player.intend(clip));
  }

  function dropSwipeIntent() {
    var player = window.SanctuaryPlayer;
    if (player && typeof player.abandonIntent === 'function') player.abandonIntent();
  }

  function noteSwipeIntent(dx, dy) {
    if (!state.pointer) return;
    var vertical = Math.abs(dy) >= SWIPE_INTENT_MIN && Math.abs(dy) > Math.abs(dx);
    if (!vertical) {
      if (state.pointer.intent) {
        dropSwipeIntent();
        state.pointer.intent = 0;
      }
      return;
    }
    var direction = dy < 0 ? 1 : -1;
    if (state.pointer.intent === direction) return;
    if (state.pointer.intent) dropSwipeIntent();
    state.pointer.intent = 0;
    if (intendSwipe(direction)) state.pointer.intent = direction;
  }

  function captionForClip(clip, index, lang) {
    if (state.route === 'fate') return '';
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

  /* Measure only the caption before its reveal, never during a video swap. */
  function fitStoryCaption() {
    if (state.route === 'fate' || !el.caption || !el.captionText) return;
    var available = el.caption.clientWidth;
    if (!(available > 2) || !el.captionText.textContent ||
        typeof window.getComputedStyle !== 'function' ||
        typeof el.captionText.getBoundingClientRect !== 'function') return;
    el.captionText.style.fontSize = '';
    var natural = el.captionText.getBoundingClientRect().width;
    var base = parseFloat(window.getComputedStyle(el.captionText).fontSize);
    if (natural > available - 2 && base > 0) {
      el.captionText.style.fontSize = Math.floor(base * (available - 2) / natural * 100) / 100 + 'px';
    }
  }

  function refitVisibleStoryCaption() {
    if (el.caption && el.caption.classList.contains('is-visible')) fitStoryCaption();
  }

  var captionShowTimer = 0, captionHideTimer = 0;
  function updateCaption(clip, frameIndex) {
    hideCaption();
    if (state.route === 'fate') {
      if (el.captionText) el.captionText.textContent = '';
      return;
    }
    if (!el.captionText || !state.frameReady || state.finaleOpen || state.storyActive) return;
    var index = typeof frameIndex === 'number' ? frameIndex : state.index;
    var text = captionForClip(clip || currentClip(), index, state.lang);
    if (!text) return;
    el.captionText.textContent = text;
    captionShowTimer = window.setTimeout(function () {
      if (!state.inside || state.index !== index || state.finaleOpen || state.storyActive) return;
      fitStoryCaption();
      if (el.caption) el.caption.classList.add('is-visible');
      captionHideTimer = window.setTimeout(hideCaption, 4000);
    }, 1000);
  }
  function hideCaption() {
    window.clearTimeout(captionShowTimer);
    window.clearTimeout(captionHideTimer);
    if (el.caption) el.caption.classList.remove('is-visible');
  }

  function scheduleFateWhisper(delay) {
    if (state.fate.whisperShown || state.route !== 'fate') return;
    window.clearTimeout(state.fate.whisperTimer);
    state.fate.whisperTimer = window.setTimeout(function () {
      state.fate.whisperTimer = 0;
      showFateWhisper();
    }, Math.max(0, Number(delay) || 0));
  }

  function showFateWhisper() {
    if (!el.fateWhisper || state.fate.whisperShown || state.route !== 'fate') return;
    var pack = I18N[state.lang] || I18N.en;
    state.fate.whisperShown = true;
    el.fateWhisper.textContent = pack.fateWhisper || '';
    el.fateWhisper.hidden = false;
    void el.fateWhisper.offsetWidth;
    el.fateWhisper.classList.add('is-visible');
    window.clearTimeout(state.fate.whisperTimer);
    state.fate.whisperTimer = window.setTimeout(function () {
      state.fate.whisperTimer = 0;
      hideFateWhisper();
    }, 6200);
    track('fate_circle_whisper', {});
  }

  function hideFateWhisper() {
    window.clearTimeout(state.fate.whisperTimer);
    state.fate.whisperTimer = 0;
    if (!el.fateWhisper) return;
    el.fateWhisper.classList.remove('is-visible');
    el.fateWhisper.hidden = true;
  }



  /* ---------------------------------------------------------------- pulses */

  function commitSwipe(dy) {
    // Check the release, so a drag can begin during the previous fade.
    if (swipeTransitionLocked()) {
      dropSwipeIntent();
      return;
    }
    var before = state.index;
    if (dy < 0) {
      noteSwipe();
      nextFrame();
    } else {
      previousFrame();
    }
    if (state.index !== before) {
      state.swipeLockUntil = nowMs() + SWIPE_TRANSITION_LOCK_MS;
      goal('ys_swipe', { route: state.route, from: before + 1, to: state.index + 1 });
    }
  }

  function noteSwipe() {
    if (state.storyActive) return;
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
    if (el.stage) {
      el.stage.classList.add('is-prick');
      window.clearTimeout(state.prickClassTimer);
      state.prickClassTimer = window.setTimeout(function () {
        state.prickClassTimer = 0;
        if (el.stage) el.stage.classList.remove('is-prick');
      }, 260);
    }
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

  function isSystemBottomTouch(touch) {
    return !!touch && touch.clientY >= document.documentElement.clientHeight - 24;
  }

  function isStageControlTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    var control = target.closest('button, a, input, label, summary');
    if (!control) return false;
    return !el.stage || !el.stage.contains || el.stage.contains(control);
  }

  function consumeControlSwipeClick() {
    if (!state.swallowControlClick) return false;
    var elapsed = nowMs() - state.swallowControlClick;
    state.swallowControlClick = 0;
    return elapsed < 600;
  }

  function playerVideos() {
    var list = [];
    var first = byId('playerCurrent');
    var second = byId('playerNext');
    if (first) list.push(first);
    if (second) list.push(second);
    return list;
  }

  function resetSwipeDrag() {
    if (el.stage) el.stage.classList.remove('is-dragging');
    var list = playerVideos();
    for (var i = 0; i < list.length; i += 1) {
      var video = list[i];
      if (!video.style) continue;
      video.style.transform = '';
      video.style.transition = '';
      video.style.opacity = '';
    }
  }

  function swipeTransitionLocked() {
    return nowMs() < (Number(state.swipeLockUntil) || 0);
  }

  function bindGestures() {
    on(el.entry, 'touchstart', function (event) {
      if (event.target && event.target.closest && event.target.closest('#lang')) {
        state.pointer = null;
        return;
      }
      if (!event.touches || !event.touches.length) return;
      if (isSystemBottomTouch(event.touches[0])) {
        state.pointer = null;
        return;
      }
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
      if (dy < ENTRY_SWIPE && Math.abs(dy) > Math.abs(dx) && dt < 900) {
        enter(readRouteParam() || 'fate');
      }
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
      if (dy < ENTRY_SWIPE && dt < 900) {
        enter(readRouteParam() || 'fate');
      }
    });

    on(el.stage, 'touchstart', function (event) {
      state.lastStageTouch = nowMs();
      state.swallowControlClick = 0;
      resetSwipeDrag();
      if (!state.inside || state.finaleOpen || state.storyActive) return;
      if (!event.touches || event.touches.length !== 1) {
        state.pointer = null;
        endHold(false);
        return;
      }
      var touch = event.touches[0];
      if (isSystemBottomTouch(touch)) {
        state.pointer = null;
        endHold(false);
        return;
      }
      var control = isStageControlTarget(event.target);
      state.pointer = { x: touch.clientX, y: touch.clientY, at: nowMs(), moved: false, id: touch.identifier, control: control };
      if (!control) beginHold();
    }, { passive: true });

    on(el.stage, 'touchmove', function (event) {
      if (!state.pointer || !event.touches || !event.touches.length) return;
      var touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== state.pointer.id) {
        if (state.pointer.intent) dropSwipeIntent();
        state.pointer = null;
        endHold(false);
        resetSwipeDrag();
        return;
      }
      var dy = touch.clientY - state.pointer.y;
      var dx = touch.clientX - state.pointer.x;
      if (Math.abs(dy) > 8 || Math.abs(dx) > 8) {
        state.pointer.moved = true;
        endHold(false);
      }
      noteSwipeIntent(dx, dy);
    }, { passive: true });

    on(el.stage, 'touchcancel', function () {
      if (state.pointer && state.pointer.intent) dropSwipeIntent();
      state.pointer = null;
      state.lastStageTouch = nowMs();
      endHold(false);
      resetSwipeDrag();
    }, { passive: true });

    on(el.stage, 'touchend', function (event) {
      state.lastStageTouch = nowMs();
      if (!state.inside || state.finaleOpen) {
        state.pointer = null;
        resetSwipeDrag();
        return;
      }
      if (state.storyActive) {
        state.pointer = null;
        resetSwipeDrag();
        return;
      }
      if (!state.pointer) return;
      var end = event.changedTouches && event.changedTouches[0];
      var start = state.pointer;
      var held = endHold(true);
      if (!end || end.identifier !== start.id) {
        if (start.intent) dropSwipeIntent();
        state.pointer = null;
        resetSwipeDrag();
        return;
      }
      var dy = end.clientY - start.y;
      var dx = end.clientX - start.x;
      if (held) {
        if (start.intent) dropSwipeIntent();
        state.pointer = null;
        resetSwipeDrag();
        return;
      }
      if (!state.paused && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE_MIN) {
        if (start.control) state.swallowControlClick = nowMs();
        state.pointer = null;
        resetSwipeDrag();
        commitSwipe(dy);
        return;
      }
      state.pointer = null;
      resetSwipeDrag();
      if (start.intent) dropSwipeIntent();
      if (!start.control && !start.moved && Math.abs(dx) <= SWIPE_MIN && Math.abs(dy) <= SWIPE_MIN) {
        if (PROD_ROUTE) setControls(state.paused || !el.stage.classList.contains('is-controls-visible'));
        requestFullscreenOnTap();
      }
    }, { passive: true });

    on(el.stage, 'mousedown', function (event) {
      if (nowMs() - state.lastStageTouch < 750) return;
      state.swallowControlClick = 0;
      if (!state.inside || state.finaleOpen || state.storyActive) return;
      var control = isStageControlTarget(event.target);
      state.pointer = { x: event.clientX, y: event.clientY, at: nowMs(), moved: false, control: control };
      if (!control) beginHold();
    });

    on(el.stage, 'mousemove', function (event) {
      if (!state.pointer) return;
      var dy = event.clientY - state.pointer.y;
      var dx = event.clientX - state.pointer.x;
      if (Math.abs(dy) > 8 || Math.abs(dx) > 8) {
        state.pointer.moved = true;
        endHold(false);
      }
      noteSwipeIntent(dx, dy);
    });

    on(el.stage, 'mouseup', function (event) {
      if (!state.inside || state.finaleOpen || !state.pointer) return;
      var start = state.pointer;
      state.pointer = null;
      var held = endHold(true);
      var dy = event.clientY - start.y;
      var dx = event.clientX - start.x;
      if (held) {
        if (start.intent) dropSwipeIntent();
        return;
      }
      if (!state.paused && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE_MIN) {
        if (start.control) state.swallowControlClick = nowMs();
        commitSwipe(dy);
        return;
      }
      if (start.intent) dropSwipeIntent();
      if (!start.control && !start.moved && Math.abs(dx) <= SWIPE_MIN && Math.abs(dy) <= SWIPE_MIN) {
        if (PROD_ROUTE) setControls(state.paused || !el.stage.classList.contains('is-controls-visible'));
        requestFullscreenOnTap();
      }
    });

    on(el.stage, 'wheel', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive) return;
      if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      var time = nowMs();
      var gap = time - state.lastWheel;
      state.lastWheel = time;
      // Ignore the momentum tail of a single trackpad gesture.
      if (gap < 120 || swipeTransitionLocked()) return;
      if (event.deltaY > 0) nextFrame();
      else previousFrame();
    }, { passive: true });

    if (el.stageAudioBtn) {
      on(el.stageAudioBtn, 'click', function (event) {
        if (event.stopPropagation) event.stopPropagation();
        if (consumeControlSwipeClick()) return;
        stageAudioAction();
      });
    }

    if (el.stageShareBtn) {
      on(el.stageShareBtn, 'click', function (event) {
        if (event.stopPropagation) event.stopPropagation();
        if (consumeControlSwipeClick()) return;
        shareStage();
      });
    }

    if (el.stageHoldHint) {
      on(el.stageHoldHint, 'click', function (event) {
        if (event.stopPropagation) event.stopPropagation();
        if (consumeControlSwipeClick()) return;
        toggleStagePause();
      });
    }

    on(el.restartBtn, 'click', returnToEntry);
    on(el.finaleStayBtn, 'click', stayWithStars);
    on(el.fateReturnBtn, 'click', returnToEntry);
    on(el.fateSaveBtn, 'click', downloadFateCard);
    on(el.storySaveBtn, 'click', downloadFateCard);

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

    var fatePointer = null;
    on(el.fateFinale, 'touchstart', function (event) {
      if (!event.touches || !event.touches.length) return;
      fatePointer = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    on(el.fateFinale, 'touchend', function (event) {
      if (!fatePointer || !event.changedTouches || !event.changedTouches.length) return;
      var dx = event.changedTouches[0].clientX - fatePointer.x;
      var dy = event.changedTouches[0].clientY - fatePointer.y;
      fatePointer = null;
      if (state.locked && dx > 80 && Math.abs(dx) > Math.abs(dy)) unlockDoor();
    }, { passive: true });
    on(el.fateFinale, 'mousedown', function (event) {
      fatePointer = { x: event.clientX, y: event.clientY };
    });
    on(el.fateFinale, 'mouseup', function (event) {
      if (!fatePointer) return;
      var dx = event.clientX - fatePointer.x;
      var dy = event.clientY - fatePointer.y;
      fatePointer = null;
      if (state.locked && dx > 80 && Math.abs(dx) > Math.abs(dy)) unlockDoor();
    });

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
    on(el.fateLockTime, 'dblclick', unlockDoor);
    on(el.fateLockTime, 'touchend', doorDoubleTap, { passive: true });

    on(el.stage, 'focusout', function (event) {
      if (!el.stage.classList.contains('is-controls-visible')) return;
      var next = event.relatedTarget;
      if (!next || !el.stage.contains(next) || !next.matches || !next.matches('button:focus-visible')) setControls(true);
    });

    on(document, 'keydown', function (event) {
      if (event.key === 'Tab' && state.inside && !state.entryPending && !state.errorOpen && el.stage) {
        setControls(true);
      }
      if (event.key === 'Escape') {
        if (state.finaleOpen) {
          returnToEntry();
        } else if (state.inside) {
          abortSession('escape');
        }
        return;
      }
      if (event.key === 'Enter' && !state.inside && el.entry && !el.entry.hidden) {
        var enterTag = event.target && event.target.tagName ? String(event.target.tagName).toUpperCase() : '';
        var enterRoute = readRouteParam() || 'fate';
        if (enterTag !== 'BUTTON' && (enterRoute !== 'fate' || !state.locked)) enter(enterRoute);
      }
      if (event.key === 'ArrowDown' && state.inside && !state.finaleOpen && !state.paused && !state.errorOpen) {
        nextFrame();
      }
      if (event.key === 'ArrowUp' && state.inside && !state.finaleOpen && !state.paused && !state.errorOpen) {
        previousFrame();
      }
      if (state.inside && !state.finaleOpen && !state.errorOpen && !state.storyActive) {
        if (event.key === 'm' || event.key === 'M') stageAudioAction();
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
      if (state.historyReturning) {
        state.historyReturning = false;
        if (state.inside || state.finaleOpen) pushHistory();
        return;
      }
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

  function prefersReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  /* The freeze is a capture of the last presented frame, not a stopwatch. The
     engine reports it from the clip's own end; the only thing that can still be
     open at that instant is the final seek that holds the last frame. Capturing
     a slot mid-seek is what makes the frozen picture jump as the fade begins,
     so the capture waits for that one `seeked` (bounded, well inside the 700 ms
     hold) instead of firing a timer and hoping the frame is already there. */
  function freezeFinalFrame() {
    var player = window.SanctuaryPlayer;
    if (!player || typeof player.freezeForFinale !== 'function') return;
    var frame = typeof player.active === 'function' ? player.active() : null;
    var captured = false;
    function capture() {
      if (captured) return;
      captured = true;
      window.clearTimeout(timer);
      try {
        if (frame && frame.removeEventListener) frame.removeEventListener('seeked', capture);
      } catch (_) {}
      if (!state.finaleOpen) return;
      try { player.freezeForFinale(); } catch (_) {}
    }
    if (!frame || !frame.seeking) {
      capture();
      return;
    }
    var timer = window.setTimeout(capture, FINAL_FREEZE_WAIT_MS);
    try {
      frame.addEventListener('seeked', capture);
    } catch (_) {
      capture();
    }
  }

  function finaleEchoFor(kind) {
    var pack = I18N[state.lang] || I18N.en;
    var echoes = pack.finaleEcho || I18N.en.finaleEcho || {};
    return echoes[kind] || echoes.even || '';
  }

  function finaleSummary() {
    var pack = I18N[state.lang] || I18N.en;
    if (state.route === 'stars') return pack.starsFinalePhrase || '';
    return finaleEchoFor(state.finaleKind);
  }

  function renderFinaleBrand() {
    var brand = state.lang === 'ru' ? 'Твое пространство' : 'Your sanctuary';
    var storyBrand = byId('storyCardBrand');
    var fateBrand = byId('fateFinaleBrand');
    if (storyBrand) storyBrand.textContent = brand;
    if (fateBrand) fateBrand.textContent = brand;
    var russian = state.lang === 'ru';
    if (el.finale) el.finale.setAttribute('aria-label', russian ? 'Сюжет завершён' : 'The session is complete');
    if (el.fateFinale) el.fateFinale.setAttribute('aria-label', russian ? 'Свобода: сеанс завершён' : 'The session is complete');
    if (el.storyCard) el.storyCard.setAttribute('aria-label', russian ? 'Карточка сюжета' : 'Story session card');
    if (el.fateCard) el.fateCard.setAttribute('aria-label', russian ? 'Карточка Свободы' : 'Freedom session card');
  }

  function renderFinaleCopy() {
    var pack = I18N[state.lang] || I18N.en;
    if (el.finalePhrase) el.finalePhrase.textContent = finaleSummary();
    if (el.finaleHope) {
      el.finaleHope.textContent = pack.finaleHope || '';
      el.finaleHope.hidden = true;
    }
    if (el.finaleStarsBtn) {
      el.finaleStarsBtn.textContent = pack.starsAction || 'To the stars';
      el.finaleStarsBtn.setAttribute('aria-label', pack.finaleStarsAria || pack.starsAction || 'To the stars');
      el.finaleStarsBtn.hidden = true;
    }
    if (el.finaleStayBtn) {
      el.finaleStayBtn.textContent = pack.finaleStayAction || 'Stay a little longer';
      el.finaleStayBtn.setAttribute('aria-label', pack.finaleStayAria || pack.finaleStayAction || 'Stay a little longer');
      el.finaleStayBtn.hidden = true;
    }
  }

  function clearFinaleSequence() {
    window.clearTimeout(state.finaleSettleTimer);
    window.clearTimeout(state.finaleActionsTimer);
    state.finaleSettleTimer = 0;
    state.finaleActionsTimer = 0;
    if (el.finale) el.finale.classList.remove('is-closing', 'is-settled', 'is-actions', 'is-fading');
    if (el.fateFinale) el.fateFinale.classList.remove('is-closing', 'is-settled', 'is-actions');
  }

  function beginFinaleClosing() {
    clearFinaleSequence();
    if (!el.finale) return;
    el.finale.classList.add('is-closing');
    var reduce = prefersReducedMotion();
    state.finaleSettleTimer = window.setTimeout(function () {
      state.finaleSettleTimer = 0;
      if (!state.finaleOpen) return;
      if (el.finale) {
        el.finale.classList.remove('is-closing');
        el.finale.classList.add('is-settled', 'is-actions');
      }
    }, reduce ? 0 : FINAL_DARK_MS);
  }

  function endSession(silent) {
    if (!state.session || state.finaleOpen) return;
    goal('ys_finish', { route: state.route, depth: viewedScenes.size });
    hideStageHint();
    endHold(false);
    resetSwipeDrag();
    state.pointer = null;
    var dwell = state.dwell.slice();
    dwell.push(Math.max(0, nowMs() - state.frameStartedAt));
    var average = dwell.length ? dwell.reduce(function (a, b) { return a + b; }, 0) / dwell.length : 0;
    var kind = 'even';
    if (state.holds >= 2 || average > 6500) kind = 'held';
    else if (state.quickSwipes >= 2 || average < 2400) kind = 'quick';
    state.finaleKind = kind;
    state.inside = false;
    state.finaleOpen = true;
    if (el.stage) el.stage.inert = true;
    state.paused = false;
    applyPausedState();
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active', 'is-prick');
    stopPresence();

    window.SanctuaryPlayer.pause();
    if (window.SanctuaryAudio) {
      window.SanctuaryAudio.stop(FINAL_CLOSING_FADE_MS);
    }
    clearFrameTimers();
    hideSceneError();
    state.errorOpen = false;
    state.completed = true;
    if (state.route === 'stars') state.stars.ended = true;
    window.clearTimeout(state.entryTimer);
    state.entryTimer = 0;
    state.audioPending = null;
    state.pendingFrameError = null;
    state.depth = 1;
    clearFateIdle();
    hideFateWhisper();

    if (state.route === 'fate') {
      state.fate.kind = kind;
      state.fate.response = fateResponse(kind);
      // Completing Freedom never locks its next entry.
      storageRemove(LOCK_KEY);
      state.locked = false;
      state.lockUntil = 0;
    }

    if (!silent) {
      if (state.route === 'fate') openFateFinale(kind);
      else if (state.route === 'stars') openStarsFinale();
      else openFinale();
      cyclePulse();
    }
  }

  function openStarsFinale() {
    state.stars.ended = true;
    openFinale();
    document.body.classList.add('is-stars-finale');
  }

  function clearStarsEnter() {
    window.clearTimeout(state.stars.enterTimer);
    state.stars.enterTimer = 0;
  }

  function playStayVideo(video) {
    if (!video || typeof video.play !== 'function') return;
    try {
      var attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') attempt.catch(noop);
    } catch (_) {}
  }

  function stopStarsStay() {
    if (!state.stars.staying) return;
    state.stars.staying = false;
    var player = window.SanctuaryPlayer;
    var video = player && typeof player.active === 'function' ? player.active() : null;
    if (video) {
      try { video.loop = false; } catch (_) {}
      if (typeof video.pause === 'function') {
        try { video.pause(); } catch (_) {}
      }
    }
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(1.2);
    if (el.finale) el.finale.classList.remove('is-staying');
    document.body.classList.remove('is-stars-stay');
  }

  function stayWithStars() {
    if (state.route !== 'stars' || !state.finaleOpen || state.stars.staying) return;
    var clips = state.session && state.session.clips ? state.session.clips : null;
    if (!clips || !clips.length) return;
    clearFinaleSequence();
    state.stars.staying = true;
    if (el.finale) {
      el.finale.classList.remove('is-closing', 'is-leaving');
      el.finale.classList.add('is-settled', 'is-staying');
    }
    document.body.classList.add('is-stars-stay');
    var player = window.SanctuaryPlayer;
    var video = player && typeof player.active === 'function' ? player.active() : null;
    if (video) {
      try { video.loop = true; } catch (_) {}
      try { video.currentTime = 0.04; } catch (_) {}
    }
    playStayVideo(video);
    if (!state.muted && window.SanctuaryAudio) {
      window.SanctuaryAudio.unlock();
      if (window.SanctuaryAudio.setPaused) window.SanctuaryAudio.setPaused(false);
      window.SanctuaryAudio.play(state.index + 1);
    }
    track('stars_stay', { scene: state.index + 1 });
  }

  function fateResponse(kind) {
    var pack = I18N[state.lang] || I18N.en;
    var responses = pack.fateResponses || I18N.en.fateResponses;
    return responses[kind] || responses.even;
  }

  function openFinale() {
    if (!el.finale) return;
    hideStageHint();
    clearFinaleSequence();
    freezeFinalFrame();
    stopPresence();
    if (el.fateFinale) el.fateFinale.hidden = true;
    document.body.classList.remove('is-fate-finale', 'is-stars-finale', 'is-stars-stay');
    el.finale.hidden = false;
    el.finale.classList.remove('is-leaving', 'is-staying');
    document.body.classList.add('is-finale-open');
    renderLanguage();
    beginFinaleClosing();
    updateLockText();
    window.clearInterval(state.lockTimer);
    state.lockTimer = 0;
    if (el.storySaveBtn) el.storySaveBtn.focus({ preventScroll: true });
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    var words = String(text || '').split(/\s+/);
    var lines = [];
    var line = '';
    for (var i = 0; i < words.length; i += 1) {
      var probe = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(probe).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
      } else {
        line = probe;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  // Finish-only artwork: one small local image, chosen once by the session seed.
  // No media requests during playback; failure leaves a usable typographic card.
  var fateCardArtwork = {
    fate: ['./assets/fate-card-01.webp','./assets/fate-card-02.webp','./assets/fate-card-03.webp'],
    journey: ['./assets/journey-card-03.webp','./assets/journey-card-11.webp','./assets/journey-card-16.webp'],
    stars: ['./assets/stars-card-07.webp','./assets/stars-card-19.webp','./assets/stars-card-20.webp']
  };
  var fateCardImages = {};
  var fateCardDrawToken = 0;
  function loadFateCardImage(src) {
    if (typeof Image !== 'function') return Promise.resolve(null);
    if (fateCardImages[src]) return fateCardImages[src];
    fateCardImages[src] = new Promise(function (resolve) {
      var picture = new Image();
      var timer = window.setTimeout(function () { resolve(null); }, 2500);
      picture.onload = function () { window.clearTimeout(timer); resolve(picture); };
      picture.onerror = function () { window.clearTimeout(timer); resolve(null); };
      picture.src = src;
    });
    return fateCardImages[src];
  }

  function drawFateCard(kind) {
    renderFinaleBrand();
    var canvas = state.route === 'fate' ? el.fateCard : el.storyCard;
    var saveButton = state.route === 'fate' ? el.fateSaveBtn : el.storySaveBtn;
    var notice = state.route === 'fate' ? el.fateShareNotice : el.storyShareNotice;
    if (notice) notice.hidden = true;
    if (saveButton && saveButton.dataset) delete saveButton.dataset.cardFallback;
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var token = ++fateCardDrawToken;
    var number = state.fate.number;
    var language = state.lang;
    var route = state.route;
    var labels = language === 'ru' ? {fate:'СВОБОДА',journey:'ПУТЬ',stars:'К ЗВЁЗДАМ'} :
      {fate:'FREEDOM',journey:'THE PATH',stars:'TO THE STARS'};
    var phrase = String(route === 'fate' ? (state.fate.response || fateResponse(kind || 'even')) : finaleSummary())
      .replace(/^[«“"]/,'').replace(/[»”"]$/,'').replace(/\.$/,'');
    var date = new Date().toLocaleDateString(language === 'ru' ? 'ru-RU' : 'en-GB');
    var artworks = fateCardArtwork[route] || fateCardArtwork.fate;
    var src = artworks[(Number(state.fate.seed) || 0) % artworks.length];
    function paint(picture) {
      ctx.clearRect(0, 0, 1080, 1350);
      ctx.fillStyle = '#E8E4D9';
      ctx.fillRect(0, 0, 1080, 1350);
      ctx.textBaseline = 'alphabetic';
      ctx.font = '400 28px "YS Story Helvetica", Helvetica, sans-serif';
      ctx.fillStyle = '#363A37';
      ctx.textAlign = 'left';
      ctx.fillText(labels[route] || labels.fate, 68, 88);
      ctx.textAlign = 'right';
      ctx.fillText('№ ' + number, 1012, 88);

      if (picture) ctx.drawImage(picture, 68, 129, 944, 650);
      else {
        // No image/network support: preserve the same attractive keepsake,
        // without a broken-image icon or an empty blank box.
        var gradient = ctx.createLinearGradient(68,129,1012,779);
        gradient.addColorStop(0, '#9EA99B');
        gradient.addColorStop(1, '#404D45');
        ctx.fillStyle = gradient;
        ctx.fillRect(68,129,944,650);
      }

      ctx.fillStyle = '#262B26';
      ctx.textAlign = 'center';
      ctx.font = '400 48px "YS Card Georgia", Georgia, serif';
      var lines = wrapCanvasText(ctx, phrase, 944);
      var startY = 914 - (lines.length - 2) * 36;
      for (var i = 0; i < lines.length; i += 1) {
        ctx.fillText(lines[i], 540, startY + i * 72);
      }
      ctx.fillStyle = '#B8B7AD';
      ctx.fillRect(68, 1193, 944, 1);
      ctx.fillStyle = '#555B55';
      ctx.font = '400 26px "YS Story Helvetica", Helvetica, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(date, 68, 1256);
      ctx.textAlign = 'right';
      ctx.fillText('yoursanctuary.ru', 1012, 1256);
    }
    paint(null);
    if (typeof Image !== 'function') return;
    if (saveButton) saveButton.disabled = true;
    var fonts = document.fonts && document.fonts.load
      ? Promise.all([
          document.fonts.load('400 48px "YS Card Georgia"', phrase),
          document.fonts.load('400 28px "YS Story Helvetica"', 'СВОБОДА № FREEDOM')
        ]).catch(function () {})
      : Promise.resolve();
    var fontDeadline = new Promise(function (resolve) { window.setTimeout(resolve, 1800); });
    Promise.all([loadFateCardImage(src), Promise.race([fonts, fontDeadline])]).then(function (result) {
      if (token !== fateCardDrawToken || !state.finaleOpen || state.route !== route) return;
      paint(result[0]);
      if (saveButton) saveButton.disabled = false;
    }).catch(function () {
      if (token === fateCardDrawToken && saveButton) saveButton.disabled = false;
    });
  }

  function openFateFinale(kind) {
    if (!el.fateFinale) return;
    clearFinaleSequence();
    clearStarsEnter();
    freezeFinalFrame();
    stopPresence();
    if (el.finale) {
      el.finale.hidden = true;
      el.finale.classList.remove('is-leaving', 'is-staying');
    }
    el.fateFinale.hidden = false;
    el.fateFinale.classList.add('is-closing');
    document.body.classList.add('is-finale-open', 'is-fate-finale');
    document.body.classList.remove('is-stars-stay');
    state.finaleOpen = true;
    renderLanguage();
    if (el.fateCardNumber) el.fateCardNumber.textContent = '№ ' + state.fate.number;
    if (el.fateFinalePhrase) el.fateFinalePhrase.textContent = state.fate.response;
    if (el.fateFinaleKicker) el.fateFinaleKicker.textContent = freedomExperiment() ? (state.lang === 'ru' ? '30 ИЗ 30' : '30 OF 30') : (I18N[state.lang] || I18N.en).fateFinaleKicker;
    drawFateCard(kind);
    renderFateLock();
    updateLockText();
    if (state.locked) startLockTicker();
    else {
      window.clearInterval(state.lockTimer);
      state.lockTimer = 0;
    }
    var reduce = prefersReducedMotion();
    state.finaleSettleTimer = window.setTimeout(function () {
      state.finaleSettleTimer = 0;
      if (!state.finaleOpen || state.route !== 'fate') return;
      el.fateFinale.classList.remove('is-closing');
      el.fateFinale.classList.add('is-settled', 'is-actions');
      if (el.fateSaveBtn) { try { el.fateSaveBtn.focus({ preventScroll: true }); } catch (_) {} }
    }, reduce ? 0 : FINAL_DARK_MS);
  }

  // The Share action never silently downloads a file. Expose an explicit
  // PNG download only if native file sharing is disabled or unsupported.
  function downloadFateCard() {
    var canvas = state.route === 'fate' ? el.fateCard : el.storyCard;
    var button = state.route === 'fate' ? el.fateSaveBtn : el.storySaveBtn;
    var notice = state.route === 'fate' ? el.fateShareNotice : el.storyShareNotice;
    if (!canvas || !canvas.toDataURL || !button) return;
    var pack = I18N[state.lang] || I18N.en;
    var filename = 'yoursanctuary-' + state.route + '-' + String(state.fate.number || '000').replace(/[^A-Za-z0-9-]/g, '') + '.png';
    function offerDownload() {
      if (notice) {
        notice.textContent = pack.cardShareUnsupported;
        notice.hidden = false;
      }
      button.textContent = pack.cardDownloadFallback;
      if (button.dataset) button.dataset.cardFallback = filename;
    }
    try {
      var dataUrl = canvas.toDataURL('image/png');
      function saveImage() {
        var link = document.createElement('a');
        link.href = dataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        track('fate_card_save', { number: state.fate.number, route: state.route });
      }
      if (button.dataset && button.dataset.cardFallback === filename) {
        saveImage();
        return;
      }
      if (typeof File === 'function' && typeof atob === 'function' && typeof navigator.share === 'function') {
        var binary = atob(dataUrl.split(',')[1]);
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        var file = new File([bytes], filename, {type:'image/png'});
        var payload = {files:[file]};
        if (!navigator.canShare || navigator.canShare(payload)) {
          navigator.share(payload).then(function () {
            track('card_share', { number: state.fate.number, route: state.route });
          }, function (error) {
            if (!error || error.name !== 'AbortError') offerDownload();
          });
          return;
        }
      }
      offerDownload();
    } catch (_) { offerDownload(); }
  }

  function returnToEntry() {
    if (!state.finaleOpen) return;
    resetSwipeDrag();
    state.finaleOpen = false;
    clearFinaleSequence();
    clearStarsEnter();
    stopStarsStay();
    hideStageHint();
    state.entryPending = false;
    state.entryError = false;
    state.session = null;
    state.index = 0;
    state.errorOpen = false;
    hideSceneError();
    clearFateIdle();
    hideFateWhisper();
    window.clearTimeout(state.shareTimer);
    state.shareTimer = 0;
    if (el.stageShareNote) el.stageShareNote.hidden = true;
    if (el.finale) el.finale.hidden = true;
    if (el.fateFinale) el.fateFinale.hidden = true;
    document.body.classList.remove('is-finale-open', 'is-fate-finale', 'is-stars-finale', 'is-stars-stay');
    if (el.finale) el.finale.classList.remove('is-leaving', 'is-staying');
    document.body.classList.remove('is-inside');
    if (el.entry) {
      el.entry.hidden = false;
      el.entry.inert = false;
      el.entry.classList.remove('is-leaving');
    }
    document.body.classList.remove('is-hint-gone');
    if (el.entryHead) el.entryHead.hidden = false;
    if (el.entryLock) el.entryLock.hidden = true;
    if (el.stage) el.stage.classList.remove('is-controls-visible', 'is-error', 'is-zero-ui', 'is-fate-route');
    resetStarsRoute();
    state.route = 'journey';
    if (window.SanctuaryAudio && typeof window.SanctuaryAudio.setRoute === 'function') {
      window.SanctuaryAudio.setRoute('journey', { keepFade: true });
    }
    updateEntryControlVisibility();
    startPresence();
    renderLanguage();
    window.SanctuaryPlayer.reset();
    if (el.stage) el.stage.inert = true;
    dropHistory();
    focusEntry();
    maybeReloadForUpdate();
  }

  function focusEntry() {
    var target = el.fateBtn;
    if (!target || typeof target.focus !== 'function' || target.hidden) return;
    try { target.focus({ preventScroll: true }); } catch (_) {}
  }

  function pushHistory() {
    if (state.historyPushed || state.historyReturning) return;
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
      if (!window.history || typeof window.history.back !== 'function') return;
      state.historyReturning = true;
      window.history.back();
    } catch (_) {
      state.historyReturning = false;
    }
  }

  function abortSession(reason) {
    closeStoryChoice();
    if (!state.inside && !state.finaleOpen) return;
    endHold(false);
    resetSwipeDrag();
    state.pointer = null;
    clearFrameTimers();
    hideStageHint();
    hideSceneError();
    state.inside = false;
    state.finaleOpen = false;
    clearFinaleSequence();
    clearStarsEnter();
    stopStarsStay();
    state.paused = false;
    state.storyActive = false;
    state.entryPending = false;
    state.session = null;
    state.index = 0;
    state.depth = 1;
    clearFateIdle();
    hideFateWhisper();
    window.clearTimeout(state.shareTimer);
    state.shareTimer = 0;
    if (el.stageShareNote) el.stageShareNote.hidden = true;
    window.clearTimeout(state.entryTimer);
    state.entryTimer = 0;
    if (window.SanctuaryAudio) window.SanctuaryAudio.stop(1.2);
    resetStarsRoute();
    state.route = 'journey';
    if (window.SanctuaryAudio && typeof window.SanctuaryAudio.setRoute === 'function') {
      window.SanctuaryAudio.setRoute('journey', { keepFade: true });
    }
    if (el.finale) el.finale.hidden = true;
    if (el.fateFinale) el.fateFinale.hidden = true;
    document.body.classList.remove('is-finale-open', 'is-fate-finale', 'is-stars-finale', 'is-stars-stay');
    if (el.finale) el.finale.classList.remove('is-leaving', 'is-staying');
    document.body.classList.remove('is-inside');
    if (el.entry) {
      el.entry.hidden = false;
      el.entry.inert = false;
      el.entry.classList.remove('is-leaving');
    }
    document.body.classList.remove('is-hint-gone');
    if (el.entryHead) el.entryHead.hidden = false;
    if (el.entryLock) el.entryLock.hidden = true;
    if (el.stage) {
      el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active', 'is-prick',
        'is-controls-visible', 'is-error', 'is-zero-ui', 'is-fate-route');
    }
    applyPausedState();
    updateEntryControlVisibility();
    startPresence();
    renderLanguage();
    window.SanctuaryPlayer.reset();
    if (el.stage) el.stage.inert = true;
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
      if (el.fateLockTime) el.fateLockTime.textContent = formatClock(remaining);
    }
  }

  function unlockDoor() {
    window.clearInterval(state.lockTimer);
    state.lockTimer = 0;
    storageRemove(LOCK_KEY);
    state.locked = false;
    state.lockUntil = 0;
    renderFateLock();
    if (state.finaleOpen && state.route === 'fate') returnToEntry();
    track('door_open', {});
  }

  function lockEntry() {
    if (!state.locked) return;
    if (el.entryHead) el.entryHead.hidden = false;
    if (el.entryLock) el.entryLock.hidden = true;
    renderFateLock();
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
    if (isEmbeddedFrame()) return;
    if (isStandalone() && !/Android/i.test(navigator.userAgent || '')) return;
    if (fullscreenElement()) return;
    var root = document.documentElement;
    var body = document.body;
    var fallback = function () {
      if (fullscreenElement()) return;
      askFullscreen(body);
    };
    if (!askFullscreen(root, fallback)) fallback();
  }

  function isEmbeddedFrame() {
    try {
      return Boolean(window.top && window.top !== window.self);
    } catch (_) {
      return true;
    }
  }

  function requestFullscreenOnTap() {
    if (isEmbeddedFrame()) return;
    requestFullscreen();
  }

  function renderEntryLabel() {
    var pack = I18N[state.lang] || I18N.en;
    if (el.entryCompass) el.entryCompass.setAttribute('aria-label', pack.journeyAction || pack.enterLabel);
    if (el.fateBtn) el.fateBtn.setAttribute('aria-label', pack.fateAction || 'Leave it to fate');
    if (el.starsBtn) el.starsBtn.setAttribute('aria-label', pack.starsAction || 'To the stars');
    if (el.journeyLabel) el.journeyLabel.textContent = pack.journeyAction || pack.enterLabel;
    if (el.fateLabel) el.fateLabel.textContent = pack.fateAction || 'Leave it to fate';
    if (el.starsLabel) el.starsLabel.textContent = pack.starsAction || 'To the stars';
  }

  function renderFateLock() {
    var visible = Boolean(state.locked && state.lockUntil > nowMs());
    if (el.fateLock) el.fateLock.hidden = !visible;
    if (el.fateBtn) {
      el.fateBtn.classList.toggle('is-locked', visible);
      el.fateBtn.setAttribute('aria-disabled', visible ? 'true' : 'false');
    }
    if (visible) updateLockText();
  }

  function updateEntryControlVisibility() {
    if (!el.entryCompass) return;
    var show = (!state.inside || state.entryPending || state.entryTimer) && !state.finaleOpen;
    if (el.entryActions) el.entryActions.hidden = !show;
    if (el.fateLock) el.fateLock.hidden = !(show && state.locked);
    el.entryCompass.hidden = !show;
    el.entryCompass.disabled = state.entryPending;
    if (el.fateBtn) {
      el.fateBtn.hidden = !show;
      el.fateBtn.disabled = state.entryPending;
      el.fateBtn.classList.toggle('is-locked', Boolean(state.locked));
      el.fateBtn.setAttribute('aria-disabled', state.locked ? 'true' : 'false');
    }
    if (el.starsBtn) {
      el.starsBtn.hidden = !show;
      el.starsBtn.disabled = state.entryPending;
    }
    renderEntryLabel();
    renderFateLock();
  }

  function enterFromCompass(event) {
    if (event) {
      if (event.stopPropagation) event.stopPropagation();
      if (event.preventDefault) event.preventDefault();
    }
    if (state.inside) return;
    window.SanctuaryAudio.unlock();
    requestFullscreen();
    enter(readRouteParam() || 'journey');
  }

  function enterFromFate(event) {
    if (event) {
      if (event.stopPropagation) event.stopPropagation();
      if (event.preventDefault) event.preventDefault();
    }
    if (state.inside) return;
    var target = readRouteParam() || 'fate';
    if (target === 'fate' && state.locked) {
      renderFateLock();
      return;
    }
    window.SanctuaryAudio.unlock();
    requestFullscreen();
    enter(target);
  }

  function enterFromStars(event) {
    if (event) {
      if (event.stopPropagation) event.stopPropagation();
      if (event.preventDefault) event.preventDefault();
    }
    if (state.inside) return;
    window.SanctuaryAudio.unlock();
    requestFullscreen();
    enter(readRouteParam() || 'stars');
  }

  function bindCompass() {
    on(byId('freedomWater'), 'click', function(event) {
      if (event.stopPropagation) event.stopPropagation();
      if (!consumeControlSwipeClick()) chooseFreedomDirection('journey');
    });
    on(byId('freedomMountain'), 'click', function(event) {
      if (event.stopPropagation) event.stopPropagation();
      if (!consumeControlSwipeClick()) chooseFreedomDirection('stars');
    });
    on(byId('freedomContinue'), 'click', function(event) {
      if (event.stopPropagation) event.stopPropagation();
      if (!consumeControlSwipeClick()) chooseFreedomDirection('continue');
    });
    on(byId('chooseJourney'), 'click', function () { selectStory('journey'); });
    on(byId('chooseStars'), 'click', function () { selectStory('stars'); });
    on(byId('continueFlow'), 'click', function () { continueRandom(); });
    on(byId('choiceExit'), 'click', function () {
      closeStoryChoice();
      abortSession('choice_exit');
    });
    updateEntryControlVisibility();
    on(el.entryCompass, 'click', enterFromCompass);
    on(el.fateBtn, 'click', enterFromFate);
    on(el.starsBtn, 'click', enterFromStars);
  }

  function enter(route) {
    var name = routeName(route);
    if (state.inside) return false;
    if (name === 'fate' && state.locked) {
      renderFateLock();
      return false;
    }
    state.lastAction = name;
    window.SanctuaryAudio.unlock();
    if (!startSession(name)) {
      // Keep the entrance usable instead of a black screen.
      state.inside = false;
      state.entryError = true;
      state.route = state.session && state.session.route ? state.session.route : 'journey';
      renderEntryNote();
      renderFateLock();
      if (el.entry) {
        el.entry.hidden = false;
        el.entry.inert = false;
      }
      updateEntryControlVisibility();
      focusEntry();
      return false;
    }
    pulse(4);
    track('enter', { route: name });
    return true;
  }

  function readRouteParam() {
    try {
      var value = new URLSearchParams(window.location.search).get('route');
      return value === 'fate' || value === 'stars' || value === 'journey' ? value : '';
    } catch (_) {
      return '';
    }
  }

  function bindEntry() {
    var dismissHint = function () {
      document.body.classList.add('is-hint-gone');
    };
    on(el.entry, 'touchstart', dismissHint, { passive: true });
    on(el.entry, 'pointerdown', dismissHint, { passive: true });
    on(el.lang, 'click', function (event) {
      var button = event.target.closest ? event.target.closest('[data-lang]') : null;
      if (!button) return;
      var lang = button.getAttribute('data-lang');
      applyLanguage(lang, true);
      track('language', { lang: state.lang });
    });
  }

  /* -------------------------------------------------------------- analytics */

  // Preserve early actions until the async tracker loads. Keep no persistent
  // queue or user identifier and fail closed if the tracker is blocked.
  var pendingAnalytics = [];
  var analyticsEnabled = false;
  var viewedScenes = new Set();
  var playbackSample = null;

  function sendAnalytics(name, props) {
    try {
      var result = window.umami.track(name, props);
      if (result && typeof result.catch === 'function') result.catch(function () {});
    } catch (_) {}
  }

  window.trackSanctuaryEvent = window.trackSanctuaryEvent || function (name, props) {
    if (!analyticsEnabled) return;
    if (pendingAnalytics) {
      if (pendingAnalytics.length < 48) pendingAnalytics.push([name, props || {}]);
    } else if (window.umami && typeof window.umami.track === 'function') {
      sendAnalytics(name, props || {});
    }
  };

  function track(name, props) {
    try { window.trackSanctuaryEvent(name, props); } catch (_) {}
  }

  function flushAnalytics() {
    var queue = pendingAnalytics || [];
    pendingAnalytics = null;
    if (window.umami && typeof window.umami.track === 'function') {
      queue.forEach(function (item) {
        sendAnalytics(item[0], item[1]);
      });
    }
  }

  // A requested frame can fail, be skipped or be warmed in a spare slot.
  // Count one second of visible media progress on three distinct clips.
  function samplePlayback(event) {
    if (!analyticsEnabled || !state.inside || !state.frameReady) return;
    var video = event.target;
    if (!video || !window.SanctuaryPlayer || typeof window.SanctuaryPlayer.active !== 'function' ||
        video !== window.SanctuaryPlayer.active()) return;
    if (event.type !== 'timeupdate' || document.hidden || state.paused || state.entryPending ||
        state.errorOpen || state.storyActive || state.finaleOpen || video.paused ||
        video.seeking || video.readyState < 2) {
      playbackSample = null;
      return;
    }
    var clip = currentClip();
    if (!clip || viewedScenes.has(clip.id)) return;
    var time = video.currentTime;
    if (!playbackSample || playbackSample.video !== video) {
      playbackSample = { video: video, time: time, elapsed: 0 };
      return;
    }
    var delta = time - playbackSample.time;
    playbackSample.time = time;
    if (delta > 0 && delta <= 0.6) playbackSample.elapsed += delta;
    if (playbackSample.elapsed < 1) return;
    playbackSample = null;
    viewedScenes.add(clip.id);
    goal('ys_view', { route: state.route, position: state.index + 1, depth: viewedScenes.size });
    if (viewedScenes.size === 3) goal('ys_three', { route: state.route });
    if (viewedScenes.size === 1 && ['fate','journey','stars'].indexOf(state.route) !== -1) goal('ys_route_' + state.route);
    var props = { route: state.route, scene: clip.id, index: state.index + 1 };
    if (viewedScenes.size === 1) track('first_scene_view', props);
    if (viewedScenes.size === 3) track('three_scenes_viewed', props);
  }

  var metrikaReady = false;
  function goal(id, params) {
    if (!metrikaReady) return;
    try { window.ym(115057699, 'reachGoal', id, params || {}); } catch (_) {}
  }

  function attachMetrika() {
    try {
      if (!window.ym) {
        var ym = window.ym = function () { (ym.a = ym.a || []).push(arguments); };
        ym.l = Date.now();
        var tag = document.createElement('script');
        tag.async = true;
        tag.fetchPriority = 'low';
        tag.src = 'https://mc.yandex.ru/metrika/tag.js?id=115057699';
        tag.onerror = function () { metrikaReady = false; ym.a = []; };
        document.head.appendChild(tag);
      }
      window.ym(115057699, 'init', { webvisor: false, clickmap: false, trackLinks: false, accurateTrackBounce: true });
      metrikaReady = true;
    } catch (_) {}
  }

  function attachAnalytics() {
    var originalHost = /^(www\.)?yoursanctuary\.ru$/i.test(location.hostname);
    if (new URLSearchParams(location.search).has('verify') ||
        (!originalHost && !/^(app\.yoursanctuary\.ru|digital-sanctuary\.website\.twcstorage\.ru)$/i.test(location.hostname)) ||
        navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true) {
      pendingAnalytics = null;
      return;
    }
    attachMetrika();
    analyticsEnabled = true;
    ['timeupdate', 'pause', 'seeking'].forEach(function (type) {
      document.addEventListener(type, samplePlayback, true);
    });
    document.addEventListener('visibilitychange', function () {
      playbackSample = null;
    });
    if (!originalHost) { pendingAnalytics = null; return; }
    if (window.umami && typeof window.umami.track === 'function') return flushAnalytics();
    try {
      var script = document.createElement('script');
      script.async = true;
      script.fetchPriority = 'low';
      script.src = 'https://cloud.umami.is/script.js';
      script.setAttribute('data-website-id', '98b1238a-4891-4ea4-b7ea-2b054f78a98d');
      script.setAttribute('data-do-not-track', 'true');
      script.onload = flushAnalytics;
      script.onerror = function () {
        analyticsEnabled = metrikaReady;
        pendingAnalytics = null;
      };
      document.head.appendChild(script);
    } catch (_) {
      analyticsEnabled = metrikaReady;
      pendingAnalytics = null;
    }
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

        navigator.serviceWorker.register('./sw.js?v=243', { updateViaCache: 'none' }).then(function (registration) {
          if (registration.waiting && navigator.serviceWorker.controller) {
            registration.waiting.postMessage('SKIP_WAITING');
          }
          registration.update().catch(noop);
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
    el.swipeHint = byId('swipeHint');
    el.swipeHintText = byId('swipeHintText');
    el.entryCompass = byId('journeyBtn');
    el.entryActions = byId('entryActions');
    el.journeyLabel = byId('journeyLabel');
    el.fateBtn = byId('fateBtn');
    el.fateLabel = byId('fateLabel');
    el.starsBtn = byId('starsBtn');
    el.starsLabel = byId('starsLabel');
    el.fateLock = byId('fateLock');
    el.fateLockTime = byId('fateLockTime');
    el.fateLockKicker = byId('fateLockKicker');
    el.fateLockHint = byId('fateLockHint');
    el.fateWhisper = byId('fateWhisper');
    el.fateFinale = byId('fateFinale');
    el.fateFinaleKicker = byId('fateFinaleKicker');
    el.fateCard = byId('fateCard');
    el.storyCard = byId('storyCard');
    el.storySaveBtn = byId('storySaveBtn');
    el.storyShareNotice = byId('storyShareNotice');
    el.fateShareNotice = byId('fateShareNotice');
    el.fateCardNumber = byId('fateCardNumber');
    el.fateFinalePhrase = byId('fateFinalePhrase');
    el.fateSaveBtn = byId('fateSaveBtn');
    el.fateReturnBtn = byId('fateReturnBtn');
    el.lang = byId('lang');
    el.stageCounterCurrent = byId('stageCounterCurrent');
    el.stageCounterTotal = byId('stageCounterTotal');
    el.stageArchetype = byId('stageArchetype');
    el.stageSceneMeta = byId('stageSceneMeta');
    el.stageProgress = byId('stageProgress');
    el.stageAudioBtn = byId('stageAudioBtn');
    el.stageAudioLabel = byId('stageAudioLabel');
    el.stageShareBtn = byId('stageShareBtn');
    el.stageShareNote = byId('stageShareNote');
    el.stageHoldHint = byId('stageHoldHint');
    el.stageReticle = byId('stageReticle');
    el.sceneError = byId('sceneError');
    el.sceneErrorText = byId('sceneErrorText');
    el.sceneRetryBtn = byId('sceneRetryBtn');
    el.sceneSkipBtn = byId('sceneSkipBtn');
    el.caption = byId('caption');
    el.captionText = byId('captionText');
    el.finale = byId('finale');
    el.finaleCurtain = byId('finaleCurtain');
    el.finalePhrase = byId('finalePhrase');
    el.finaleHope = byId('finaleHope');
    el.finaleActions = byId('finaleActions');
    el.finaleStarsBtn = byId('finaleStarsBtn');
    el.finaleStayBtn = byId('finaleStayBtn');
    el.restartBtn = byId('restartBtn');
    el.entryLock = byId('entryLock');
    el.lockTime = byId('entryLockTime');
    el.lockKicker = byId('entryLockKicker');
    el.lockHint = byId('entryLockHint');
    el.stageHint = byId('stageHint');
    el.stageHintSwipe = byId('stageHintSwipe');
    el.stageHintGift = byId('stageHintGift');
  }

  function readGift() {
    try {
      var params = new URLSearchParams(window.location.search);
      return params.get('gift') === '1';
    } catch (_) {
      return false;
    }
  }

  function readHintSuppressed() {
    try {
      return new URLSearchParams(window.location.search).get('hint') === '0';
    } catch (_) {
      return false;
    }
  }

  function bootRoute() {
    return readRouteParam() || 'fate';
  }

  function bootIntoApp() {
    if (state.inside) return true;
    var route = bootRoute();
    if (route === 'fate' && state.locked) {
      if (el.entry) {
        el.entry.hidden = false;
        el.entry.inert = false;
        el.entry.classList.remove('is-leaving');
      }
      lockEntry();
      renderFateLock();
      return false;
    }
    return enter(route);
  }

  function boot() {
    cacheElements();
    if (isPwaMode()) document.body.classList.add('is-pwa');
    state.gift = readGift();
    state.muted = storageGet(MUTE_KEY) === '1';
    if (readHintSuppressed()) markStageHintSeen();
    storageRemove(LEGACY_LOCK_KEY);
    if (state.gift) {
      storageRemove(LOCK_KEY);
      state.locked = false;
      state.lockUntil = 0;
    }

    applyLanguage(readLanguage(), false);
    syncSeoForLanguage(state.lang);

    // Clear legacy locks written by older releases; Freedom is always available.
    storageRemove(LOCK_KEY);
    state.locked = false;
    state.lockUntil = 0;

    window.SanctuaryPlayer.init();
    window.SanctuaryPlayer.onStart = startPendingAudio;
    window.SanctuaryPlayer.onReady = handleFrameReady;
    window.SanctuaryPlayer.onError = handleFrameError;
    window.SanctuaryPlayer.onEnd = handlePlayerEnd;
    if (window.SanctuaryAudio) {
      if (window.SanctuaryAudio.setMuted) window.SanctuaryAudio.setMuted(state.muted);
      window.SanctuaryAudio.onChange = function () {
        updateStageAudio(currentClip());
      };
    }
    on(window, 'resize', refitVisibleStoryCaption);
    if (freedomV2Enabled()) on(window, 'resize', showFreedomChoice);
    if (document.fonts && typeof document.fonts.addEventListener === 'function') {
      document.fonts.addEventListener('loadingdone', refitVisibleStoryCaption);
    }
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
    }

    if (el.entry) {
      el.entry.hidden = true;
      el.entry.inert = true;
    }
    bootIntoApp();

    var splash = byId('bootSplash');
    if (splash) {
      var finishSplash = function () {
        splash.classList.add('is-ready');
      };
      if (document.readyState === 'complete') finishSplash();
      else window.addEventListener('load', finishSplash, { once: true });
      window.setTimeout(finishSplash, 2500);
    }
    track('boot', { lang: state.lang, gift: state.gift, locked: state.locked });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
