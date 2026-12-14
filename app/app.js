/* Yoursanctuary — application shell (v202). */
(function () {
  'use strict';

  var LOCK_MS = 2 * 60 * 60 * 1000;
  var LOCK_KEY = 'sanctuary.fate.door.until';
  var LEGACY_LOCK_KEY = 'sanctuary.door.until';
  var LANG_KEY = 'sanctuary.lang';
  var ONBOARDING_KEY = 'sanctuary_onboarding_seen_v2';
  var SEO_TITLE_RU = 'YOURSANCTUARY — пространство для эмоционального отдыха';
  var SEO_DESC_RU = 'Атмосферные путешествия через природу, музыку и кинематографические образы. Возможность отвлечься от повседневности.';
  var SEO_TITLE_EN = 'YOURSANCTUARY — a space for emotional rest';
  var SEO_DESC_EN = 'Atmospheric journeys through nature, music and cinematic imagery. A moment away from the everyday.';
  var MUTE_KEY = 'sanctuary.muted';
  var HOLD_DELAY_MS = 250;
  var SWIPE_MIN = 42;
  var SWIPE_INTENT_MIN = 22;
  var ENTRY_SWIPE = -45;
  var ENTRY_DISSOLVE_MS = 760;
  var ONBOARDING_DISSOLVE_MS = 560;
  var ONBOARDING_HANDOFF_MAX_MS = 12000;
  var CONTROLS_IDLE_MS = 3000;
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
  var FINAL_ACTIONS_DELAY_MS = 2400;
  var FINAL_ROUTE_FADE_MS = 900;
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
  var FATE_REPEAT_FADE_MS = 320;
  var FATE_FADE_MS = 950;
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
    installIntent: false,
    installAppMode: false,
    installPrompt: null,
    installManual: false,
    installDismissed: false,
    installUsed: false,
    installSheetOpen: false,
    installSheetInert: false,
    installPromptPending: false,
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
    entryPending: false,
    onboardingOpen: false,
    onboardingRoute: 'fate',
    onboardingTimer: 0,
    onboardingHandoff: false,
    onboardingHandoffTimer: 0,
    onboardingSeenThisSession: false,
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
      order: [],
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
      kind: 'even',
      cardTimer: 0
    }
  };

  var I18N = {
    en: {
      brand: 'YOURSANCTUARY',
      subtitle: 'Change your world with a swipe',
      prompt: 'TOUCH TO ENTER THE SANCTUARY',
      enter: 'ENTER',
      enterLabel: 'Begin the journey',
      journeyAction: 'Begin the journey',
      fateAction: 'Open your sanctuary',
      starsAction: 'To the stars',
      entryGroup: 'Choose a route',
      onboardingTitle: 'You can simply be',
      onboardingIntro: 'Cinematic imagery and sound — a space for mindfulness, grounding and rest.',
      onboardingEyebrow: 'YOURSANCTUARY',
      onboardingAbout: 'About the project',
      onboardingClose: 'Back to the entrance',
      onboardingGuide: 'How to use',
      onboardingSwipe: 'Swipe up or down to change videos.',
      onboardingSound: 'Tap the screen for sound and pause controls.',
      onboardingContinue: 'Immerse yourself',
      onboardingSocial: 'Social',
      onboardingTelegram: 'Telegram — YOURSANCTUARY, new tab',
      onboardingInstagram: 'Instagram — YOURSANCTUARY, new tab',
      installButton: 'Install the app',
      installPrimary: 'Install',
      installContinue: 'Continue without installing',
      installLater: 'Later',
      installClose: 'Close',
      installIos: 'Share → Add to Home Screen',
      installManual: 'Browser menu → Install app',
      installDismiss: 'Dismiss',
      stageHintSwipe: 'Swipe up or down',
      stageHintTap: 'Tap for menu',
      choiceTitle: 'Choose your path',
      choiceGroup: 'Choose a story',
      choiceJourneyMeta: '2 min 20 s · from light to storm',
      choiceStarsMeta: '2 min 20 s · from dark to light',
      choiceContinue: 'Stay in the flow',
      swipeHint: 'Swipe',
      fateWhisper: 'The first circle is complete. Now the dream sinks deeper.',
      fateFinaleKicker: 'THE SECOND CIRCLE IS COMPLETE · 60 OF 60',
      fateTitle: 'THE FATE IS COMPLETE',
      fateSave: 'Save the card',
      fateLockKicker: 'The space is resting',
      fateLockHint: 'The door will open by itself. Or swipe right to step in sooner.',
      fateResponses: {
        held: '“You slowed down long enough for the deep to answer.”',
        quick: '“You moved like wind over water, and the dream still found you.”',
        even: '“Your own quiet rhythm carried you through both circles.”'
      },
      portalLabel: 'Touch to enter the sanctuary',
      presence: 'IN SILENCE NOW',
      stageAudio: 'AUDIO • NOCTURNE DREAM',
      stageAudioOff: 'AUDIO • SILENCED',
      mute: 'Mute music',
      unmute: 'Turn on music',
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
        horizon: 'HORIZON',
        approach: 'APPROACH',
        ascent: 'ASCENT',
        stars: 'STARS',
        climb: 'CLIMB',
        snow: 'SNOW'
      },
      finaleCycle: 'ACT I COMPLETED · 20 OF 20',
      finaleTitle: 'THE JOURNEY IS COMPLETE',
      finaleArchive: 'ARCHIVE NO.',
      finaleCardCycle: 'ACT I · SCENE 20',
      finaleCardTitle: 'NIAGARA',
      finaleCompleted: 'COMPLETED',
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
      giftNote: 'The door is open. The gift is already yours.',
      openNow: 'The door is open.',
      entryLoading: 'Opening the first scene…',
      entryError: 'The first scene did not load. Choose a route to try again.',
      sceneError: 'The connection to this world has broken…',
      retry: 'Return',
      skip: 'Go on',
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
      subtitle: 'Смени мир свайпом',
      prompt: 'КОСНИТЕСЬ, ЧТОБЫ ВОЙТИ',
      enter: 'ВОЙТИ',
      enterLabel: 'Отправиться в путешествие',
      journeyAction: 'Отправиться в путешествие',
      fateAction: 'Открыть пространство',
      starsAction: 'К звёздам',
      entryGroup: 'Выберите маршрут',
      onboardingTitle: 'Можно просто быть',
      onboardingIntro: 'Кинематографические образы и звук — пространство для осознанности, заземления и отдыха.',
      onboardingEyebrow: 'YOURSANCTUARY',
      onboardingAbout: 'О проекте',
      onboardingClose: 'Вернуться на главную',
      onboardingGuide: 'Как пользоваться',
      onboardingSwipe: 'Листайте вверх или вниз — меняйте видео.',
      onboardingSound: 'Коснитесь экрана — меню звука и паузы.',
      onboardingContinue: 'Погрузиться',
      onboardingSocial: 'Соцсети',
      onboardingTelegram: 'Telegram — YOURSANCTUARY, новая вкладка',
      onboardingInstagram: 'Instagram — YOURSANCTUARY, новая вкладка',
      installButton: 'Установить приложение',
      installPrimary: 'Установить',
      installContinue: 'Продолжить без установки',
      installLater: 'Позже',
      installClose: 'Закрыть',
      installIos: 'Поделиться → На экран «Домой»',
      installManual: 'Меню браузера → Установить приложение',
      installDismiss: 'Скрыть',
      stageHintSwipe: 'Листайте вверх/вниз',
      stageHintTap: 'Коснитесь — меню',
      choiceTitle: 'Выбери свой путь',
      choiceGroup: 'Выберите историю',
      choiceJourneyMeta: '2 мин 20 с · от света к буре',
      choiceStarsMeta: '2 мин 20 с · из тьмы к свету',
      choiceContinue: 'Остаться в потоке',
      swipeHint: 'Свайпните',
      fateWhisper: 'Первый круг завершён. Теперь сон опускается глубже.',
      fateFinaleKicker: 'ВТОРОЙ КРУГ ЗАВЕРШЁН · 60 ИЗ 60',
      fateTitle: 'СУДЬБА ЗАВЕРШЕНА',
      fateSave: 'Сохранить карточку',
      fateLockKicker: 'Пространство отдыхает',
      fateLockHint: 'Дверь откроется сама. Или свайпните вправо, если захочется войти раньше.',
      fateResponses: {
        held: '«Ты замедлился настолько, что глубина ответила.»',
        quick: '«Ты шёл как ветер над водой, и сон всё равно нашёл тебя.»',
        even: '«Твой ровный тихий ритм провёл тебя через оба круга.»'
      },
      portalLabel: 'Коснитесь, чтобы войти в пространство',
      presence: 'СЕЙЧАС В ТИШИНЕ',
      stageAudio: 'ЗВУК • СУМЕРЕЧНЫЙ ДРИМ',
      stageAudioOff: 'ЗВУК • ОТКЛЮЧЁН',
      mute: 'Выключить музыку',
      unmute: 'Включить музыку',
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
        horizon: 'ГОРИЗОНТ',
        approach: 'ПРИБЛИЖЕНИЕ',
        ascent: 'ВОСХОЖДЕНИЕ',
        stars: 'ЗВЁЗДЫ',
        climb: 'ПОДЪЁМ',
        snow: 'СНЕГ'
      },
      finaleCycle: 'АКТ I ЗАВЕРШЁН · 20 ИЗ 20',
      finaleTitle: 'ПУТЬ ЗАВЕРШЁН',
      finaleArchive: 'АРХИВ №',
      finaleCardCycle: 'АКТ I · СЦЕНА 20',
      finaleCardTitle: 'НИАГАРА',
      finaleCompleted: 'ЗАВЕРШЕНО',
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
      giftNote: 'Дверь открыта. Подарок уже твой.',
      openNow: 'Дверь открыта.',
      entryLoading: 'Открываем первую сцену…',
      entryError: 'Первая сцена не загрузилась. Выберите маршрут, чтобы попробовать снова.',
      sceneError: 'Связь с этим миром прервалась…',
      retry: 'Вернуться',
      skip: 'Идти дальше',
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

  var FATE_CAPTION_POOL = JOURNEY_CAPTIONS.concat(STARS_CAPTIONS);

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
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch (_) {}
    }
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
      var node = document.head ? document.head.querySelector(selector) : null;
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

  function readLanguage() {
    var requested = readLangParam();
    if (requested) return requested;
    var saved = storageGet(LANG_KEY);
    if (saved === 'ru' || saved === 'en') return saved;
    return 'ru';
  }

  function applyLanguage(lang, persist) {
    state.lang = lang === 'ru' ? 'ru' : 'en';
    document.documentElement.lang = state.lang;
    if (persist) storageSet(LANG_KEY, state.lang);
    renderLanguage();
  }

  function renderLanguage() {
    var pack = I18N[state.lang] || I18N.en;
    var feedback = byId('entryFeedback'); if (feedback) feedback.textContent = state.lang === 'ru' ? 'Обратная связь' : 'Feedback';
    if (el.lang) {
      Array.prototype.forEach.call(el.lang.querySelectorAll('[data-lang]'), function (node) {
        var active = node.getAttribute('data-lang') === state.lang;
        node.classList.toggle('is-active', active);
        node.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    if (el.entryTitle) el.entryTitle.textContent = pack.brand;
    if (document.getElementById('portalTagline')) document.getElementById('portalTagline').textContent = pack.subtitle === 'Смени мир свайпом' ? 'Две минуты за пределами повседневности' : 'Two minutes beyond the everyday';
    if (el.entrySubtitle) { el.entrySubtitle.textContent = pack.subtitle; if (typeof el.entrySubtitle.replaceChildren === 'function') { var parts = pack.subtitle === I18N.ru.subtitle ? ['У каждого ', 'может быть ', 'другой мир'] : ['Everyone ', 'can have another ', 'world']; var emphasis = document.createElement('em'); emphasis.textContent = parts[2]; el.entrySubtitle.replaceChildren(parts[0], document.createElement('br'), parts[1], emphasis); } }
    if (el.entryActions) el.entryActions.setAttribute('aria-label', pack.entryGroup || 'Choose a route');
    if (el.swipeHintText) el.swipeHintText.textContent = pack.swipeHint || 'Swipe';
    if (el.journeyLabel) el.journeyLabel.textContent = pack.journeyAction || pack.enterLabel;
    if (el.fateLabel) el.fateLabel.textContent = pack.fateAction || 'Leave it to fate';
    if (el.starsLabel) el.starsLabel.textContent = pack.starsAction || 'To the stars';
    if (el.entryCompass) el.entryCompass.setAttribute('aria-label', pack.journeyAction || pack.enterLabel);
    if (el.onboardingTitle) el.onboardingTitle.textContent = pack.onboardingTitle || I18N.en.onboardingTitle;
    if (el.onboardingIntro) el.onboardingIntro.textContent = pack.onboardingIntro || I18N.en.onboardingIntro;
    if (el.onboardingEyebrow) el.onboardingEyebrow.textContent = pack.onboardingEyebrow || I18N.en.onboardingEyebrow;
    if (el.onboardingClose) el.onboardingClose.setAttribute('aria-label', pack.onboardingClose || I18N.en.onboardingClose);
    if (el.onboardingAbout) el.onboardingAbout.textContent = pack.onboardingAbout || I18N.en.onboardingAbout;
    if (el.onboardingGuideLabel) el.onboardingGuideLabel.textContent = pack.onboardingGuide || I18N.en.onboardingGuide;
    if (el.onboardingSwipe) el.onboardingSwipe.textContent = pack.onboardingSwipe || I18N.en.onboardingSwipe;
    if (el.onboardingSound) el.onboardingSound.textContent = pack.onboardingSound || I18N.en.onboardingSound;
    if (el.onboardingContinue) el.onboardingContinue.textContent = pack.onboardingContinue || I18N.en.onboardingContinue;
    if (el.onboardingSocial) el.onboardingSocial.setAttribute('aria-label', pack.onboardingSocial || I18N.en.onboardingSocial);
    if (el.onboardingTelegram) el.onboardingTelegram.setAttribute('aria-label', pack.onboardingTelegram || I18N.en.onboardingTelegram);
    if (el.onboardingInstagram) el.onboardingInstagram.setAttribute('aria-label', pack.onboardingInstagram || I18N.en.onboardingInstagram);
    renderOnboardingGift();
    if (el.fateBtn) el.fateBtn.setAttribute('aria-label', pack.fateAction || 'Leave it to fate');
    if (el.starsBtn) el.starsBtn.setAttribute('aria-label', pack.starsAction || 'To the stars');
    if (el.iosSheetStep) el.iosSheetStep.textContent = pack.iosFullscreenHint;
    if (el.entryNote) renderEntryNote();
    if (el.fateWhisper) el.fateWhisper.textContent = pack.fateWhisper || '';
    if (el.fateLockKicker) el.fateLockKicker.textContent = pack.fateLockKicker || '';
    if (el.fateLockHint) el.fateLockHint.textContent = pack.fateLockHint || '';
    if (el.fateFinaleKicker) el.fateFinaleKicker.textContent = pack.fateFinaleKicker || '';
    if (el.fateSaveBtn) el.fateSaveBtn.textContent = pack.fateSave || 'Save the card';
    if (el.fateReturnBtn) el.fateReturnBtn.textContent = pack.restart || 'Return';
    if (el.fateFinaleLockLabel) el.fateFinaleLockLabel.textContent = pack.fateLockKicker || '';
    if (el.fateFinaleLockHint) el.fateFinaleLockHint.textContent = pack.fateLockHint || '';
    renderFateLock();
    applyMutedState();
    applyPausedState();
    if (el.restartBtn) el.restartBtn.textContent = state.lang === 'ru' ? 'Вернуться' : 'Return';
    renderFinaleCopy();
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
    renderStageHintCopy();
    renderInstallBanner();
    renderInstallSheet();
    if (state.finaleOpen && state.route === 'fate' && el.fateFinalePhrase) {
      state.fate.response = fateResponse(state.fate.kind);
      el.fateFinalePhrase.textContent = state.fate.response;
      if (el.fateCardNumber) el.fateCardNumber.textContent = '№ ' + state.fate.number;
      drawFateCard(state.fate.kind);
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

  function renderOnboardingGift() {
    if (!el.onboardingGift) return;
    var visible = Boolean(state.gift);
    el.onboardingGift.hidden = !visible;
    if (visible) el.onboardingGift.textContent = t('giftLine');
  }

  function renderStageHintCopy() {
    var pack = I18N[state.lang] || I18N.en;
    if (el.stageHintSwipe) el.stageHintSwipe.textContent = pack.stageHintSwipe || I18N.en.stageHintSwipe;
    if (el.stageHintTap) el.stageHintTap.textContent = pack.stageHintTap || I18N.en.stageHintTap;
    if (el.stageHintGift) {
      el.stageHintGift.hidden = !state.gift;
      if (state.gift) el.stageHintGift.textContent = pack.giftLine || I18N.en.giftLine;
    }
  }

  function showStageHint() {
    if (!el.stageHint || !state.inside || !state.frameReady || state.finaleOpen) return;
    if (state.installSheetOpen) return;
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
    el.stageAudioLabel.textContent = stageAudioText(clip || currentClip());
  }

  function applyMutedState() {
    var pack = I18N[state.lang] || I18N.en;
    updateStageAudio(currentClip());
    if (el.stageAudioBtn) {
      el.stageAudioBtn.classList.toggle('is-muted', state.muted);
      el.stageAudioBtn.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
      el.stageAudioBtn.setAttribute('aria-label', state.muted ? pack.unmute : pack.mute);
    }
  }

  function applyPausedState() {
    if (el.stage) el.stage.classList.toggle('is-paused', state.paused);
    if (el.stageAudioBtn) el.stageAudioBtn.classList.toggle('is-paused', state.paused);
    if (el.stageHoldHint) {
      el.stageHoldHint.textContent = state.paused ? t('stagePaused') : t('stageHold');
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
    el.stage.classList.toggle('is-controls-visible', visible);
    if (!visible || state.paused) return;
    state.controlsTimer = window.setTimeout(function () {
      state.controlsTimer = 0;
      if (!state.paused && !(el.stage.matches && el.stage.matches(':has(button:focus-visible)'))) {
        el.stage.classList.remove('is-controls-visible');
      }
    }, CONTROLS_IDLE_MS);
  }

  function clearFrameTimers() {
    clearControlsTimer();
    window.clearTimeout(state.audioTimer);
    window.clearTimeout(state.warmTimer);
    window.clearTimeout(state.prickTimer);
    window.clearTimeout(state.prickClassTimer);
    state.audioTimer = 0;
    state.warmTimer = 0;
    state.prickTimer = 0;
    state.prickClassTimer = 0;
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
    if (state.inside || state.finaleOpen || state.onboardingOpen || document.hidden) return;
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

  function buildFateSession() {
    var pool = gatherFatePool();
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
    if (!state.inside) viewedScenes.clear();
    state.route = name;
    state.lastAction = name;
    state.stars.ended = false;
    state.stars.startedAt = nowMs();
    clearFrameTimers();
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
    state.fate.maxSeen = 0;
    state.fate.whisperShown = false;
    state.fate.whisperPending = false;
    state.fate.boundaryOpened = false;
    state.fate.idlePaused = false;
    state.fate.idleRemaining = 0;
    state.fate.idleDueAt = 0;
    state.fate.seed = Math.floor(Math.random() * 900) + 100;
    state.fate.number = 'F-' + pad3(state.fate.seed) + '-' + pad2(new Date().getDate());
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
    showFrame(0, { fadeMs: 1, silent: true });
    if (state.route === 'fate') startFateIdle(FATE_IDLE_MS);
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
      document.body.classList.remove('is-onboarding-handoff');
      updateEntryControlVisibility();
      renderInstallBanner();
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
    updateCaption(clip, state.index);
    var hadEntry = state.entryPending;
    revealEntryOnFirstFrame();
    startPendingAudio(clip);
    settleOnboardingHandoff();
    if (!hadEntry) showStageHint();
    renderInstallBanner();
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
      abortOnboardingHandoff('frame_error');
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
    hideSceneError();
    if (state.index !== index && state.inside) {
      state.dwell.push(Math.max(0, nowMs() - state.frameStartedAt));
      state.frameStartedAt = nowMs();
    }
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
    var following = clips[index + 1] || null;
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
      previous: quietTail ? null : (clips[index - 1] || null)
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

    if (state.route === 'fate' && index === FATE_SECOND && state.fate.whisperPending && !state.fate.whisperShown) {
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
    if (state.route !== 'fate' || !state.session) return;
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

  function closeStoryChoice() {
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
    byId('chooseJourneyTitle').textContent = ru ? 'Путешествие' : 'Journey';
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

  function selectStory(route) {
    if (!state.storyActive || !state.inside) return;
    var clips = buildSession(route);
    if (!clips.length) { state.route = 'fate'; return; }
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
    if (state.route === 'fate') {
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
     A drag that ends without a swipe hands the spare back to the frame on screen. */
  function intendSwipe(direction) {
    if (!state.session || !state.inside || state.paused || state.finaleOpen || state.storyActive) return;
    if (state.index >= state.session.clips.length - FINAL_TAIL_SCENES) return;
    var player = window.SanctuaryPlayer;
    if (!player || typeof player.intend !== 'function') return;
    var clip = state.session.clips[state.index + direction];
    if (clip) player.intend(clip);
  }

  function dropSwipeIntent() {
    var player = window.SanctuaryPlayer;
    if (player && typeof player.abandonIntent === 'function') player.abandonIntent();
  }

  function noteSwipeIntent(dx, dy) {
    if (!state.pointer || state.pointer.intent) return;
    if (Math.abs(dy) < SWIPE_INTENT_MIN || Math.abs(dy) <= Math.abs(dx)) return;
    state.pointer.intent = dy < 0 ? 1 : -1;
    intendSwipe(state.pointer.intent);
  }

  function fateCaptionIndex(clip, index) {
    var frame = typeof index === 'number' ? index : state.index;
    var key = String((clip && clip.id) || '') + '|' + String(Number(frame) || 0) + '|' + String(state.fate.seed || 0);
    var hash = 2166136261;
    for (var i = 0; i < key.length; i += 1) {
      hash ^= key.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash % FATE_CAPTION_POOL.length;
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

  function bindGestures() {
    on(el.entry, 'touchstart', function (event) {
      if (!state.locked && !document.body.classList.contains('is-pwa')) return;
      if (!event.touches || !event.touches.length) return;
      if (isSystemBottomTouch(event.touches[0])) { state.pointer = null; return; }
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
        enter(readOnboardingRoute() || 'fate');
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
        enter(readOnboardingRoute() || 'fate');
      }
    });

    on(el.stage, 'touchstart', function (event) {
      state.lastStageTouch = nowMs();
      hideStageHint();
      if (!state.inside || state.finaleOpen || state.storyActive) return;
      if (!event.touches || event.touches.length !== 1) {
        state.pointer = null;
        endHold(false);
        return;
      }
      var touch = event.touches[0];
      if (isSystemBottomTouch(touch)) { state.pointer = null; endHold(false); return; }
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
    }, { passive: true });

    on(el.stage, 'touchend', function (event) {
      state.lastStageTouch = nowMs();
      if (!state.inside || state.finaleOpen) return;
      if (state.storyActive) {
        state.pointer = null;
        return;
      }
      if (!state.pointer) return;
      var end = event.changedTouches && event.changedTouches[0];
      var start = state.pointer;
      state.pointer = null;
      var held = endHold(true);
      if (!end || end.identifier !== start.id) {
        if (start.intent) dropSwipeIntent();
        return;
      }
      var dy = end.clientY - start.y;
      var dx = end.clientX - start.x;
      var dt = nowMs() - start.at;
      if (held) {
        if (start.intent) dropSwipeIntent();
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
      if (start.intent) dropSwipeIntent();
      if (!start.moved && Math.abs(dx) <= SWIPE_MIN && Math.abs(dy) <= SWIPE_MIN) {
        if (PROD_ROUTE) setControls(state.paused || !el.stage.classList.contains('is-controls-visible'));
      }
    }, { passive: true });

    on(el.stage, 'mousedown', function (event) {
      if (nowMs() - state.lastStageTouch < 750) return;
      if (!state.inside || state.finaleOpen || state.storyActive) return;
      hideStageHint();
      state.pointer = { x: event.clientX, y: event.clientY, at: nowMs(), moved: false };
      beginHold();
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
        if (dy < 0) {
          noteSwipe();
          nextFrame();
        } else {
          previousFrame();
        }
        return;
      }
      if (start.intent) dropSwipeIntent();
      if (!start.moved && Math.abs(dx) <= SWIPE_MIN && Math.abs(dy) <= SWIPE_MIN) {
        if (PROD_ROUTE) setControls(state.paused || !el.stage.classList.contains('is-controls-visible'));
      }
    });

    on(el.stage, 'wheel', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive) return;
      hideStageHint();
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
    on(el.finaleStayBtn, 'click', stayWithStars);
    on(el.fateReturnBtn, 'click', returnToEntry);
    on(el.fateSaveBtn, 'click', downloadFateCard);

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
    on(el.fateFinaleTimer, 'dblclick', unlockDoor);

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
      if (state.installSheetOpen) {
        if (event.key === 'Escape') {
          if (event.preventDefault) event.preventDefault();
          state.installDismissed = true;
          closeInstallSheet();
        }
        return;
      }
      if (state.onboardingOpen) {
        if (event.key === 'Escape') {
          if (event.preventDefault) event.preventDefault();
          closeOnboarding();
          return;
        }
        if (event.key === 'Enter') {
          var onboardingTarget = event.target;
          var onboardingTag = onboardingTarget && onboardingTarget.tagName ? String(onboardingTarget.tagName).toUpperCase() : '';
          if (onboardingTag !== 'BUTTON' && onboardingTag !== 'A') {
            if (event.preventDefault) event.preventDefault();
            finishOnboarding();
          }
        }
        return;
      }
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
        var enterRoute = readOnboardingRoute() || 'fate';
        if (enterTag !== 'BUTTON' && (enterRoute !== 'fate' || !state.locked)) enter(enterRoute);
      }
      if (event.key === 'ArrowDown' && state.inside && !state.finaleOpen && !state.paused && !state.errorOpen) {
        hideStageHint();
        nextFrame();
      }
      if (event.key === 'ArrowUp' && state.inside && !state.finaleOpen && !state.paused && !state.errorOpen) {
        hideStageHint();
        previousFrame();
      }
      if (state.inside && !state.finaleOpen && !state.errorOpen && !state.storyActive) {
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
      el.finaleStayBtn.hidden = state.route !== 'stars';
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
        el.finale.classList.add('is-settled');
      }
      state.finaleActionsTimer = window.setTimeout(function () {
        state.finaleActionsTimer = 0;
        if (!state.finaleOpen) return;
        if (el.finale) el.finale.classList.add('is-actions');
      }, reduce ? 0 : FINAL_ACTIONS_DELAY_MS);
    }, reduce ? 0 : FINAL_DARK_MS);
  }

  function endSession(silent) {
    if (!state.session || state.finaleOpen) return;
    hideStageHint();
    endHold(false);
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
        state.lockUntil = 0;
        storageRemove(LOCK_KEY);
      }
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
    if (el.restartBtn) el.restartBtn.focus({ preventScroll: true });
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

  function drawFateCard(kind) {
    if (!el.fateCard || !el.fateCard.getContext) return;
    var canvas = el.fateCard;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var width = canvas.width;
    var height = canvas.height;
    var pack = I18N[state.lang] || I18N.en;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#F5F5F0';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(230, 219, 197, 0.16)';
    ctx.fillRect(0, 0, width, height);
    var paper = ctx.createLinearGradient(0, 0, width, height);
    paper.addColorStop(0, 'rgba(255, 252, 243, 0.6)');
    paper.addColorStop(0.52, 'rgba(255, 252, 243, 0.1)');
    paper.addColorStop(1, 'rgba(214, 199, 178, 0.14)');
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(214,199,178,0.42)';
    ctx.fillRect(64, 64, width - 128, 1);
    ctx.fillStyle = '#2A2C28';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '500 30px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('YOURSANCTUARY', width / 2, 126);
    ctx.font = '400 17px "Manrope", sans-serif';
    ctx.fillStyle = '#5B5C56';
    ctx.fillText(pack.fateFinaleKicker || 'THE SECOND CIRCLE IS COMPLETE · 60 OF 60', width / 2, 168);
    ctx.fillStyle = '#2A2C28';
    ctx.font = '500 58px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('№ ' + state.fate.number, width / 2, 300);
    ctx.fillStyle = '#5B5C56';
    ctx.font = 'italic 400 30px "Cormorant Garamond", Georgia, serif';
    var phrase = state.fate.response || fateResponse(kind || 'even');
    var lines = wrapCanvasText(ctx, phrase, width - 140);
    var startY = 420;
    for (var i = 0; i < lines.length; i += 1) {
      ctx.fillText(lines[i], width / 2, startY + i * 42);
    }
    ctx.strokeStyle = 'rgba(42,44,40,0.24)';
    ctx.beginPath();
    ctx.moveTo(width / 2 - 36, 620);
    ctx.lineTo(width / 2 + 36, 620);
    ctx.stroke();
    ctx.fillStyle = '#5B5C56';
    ctx.font = '400 16px "Manrope", sans-serif';
    ctx.fillText('60 SCENES · TWO CIRCLES', width / 2, 670);
    ctx.fillText(new Date().toLocaleDateString(state.lang === 'ru' ? 'ru-RU' : 'en-GB'), width / 2, 702);
    ctx.fillStyle = 'rgba(214,199,178,0.42)';
    ctx.fillRect(64, height - 72, width - 128, 1);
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
    if (el.fateFinaleKicker) el.fateFinaleKicker.textContent = (I18N[state.lang] || I18N.en).fateFinaleKicker;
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
      el.fateFinale.classList.add('is-settled');
      state.finaleActionsTimer = window.setTimeout(function () {
        state.finaleActionsTimer = 0;
        if (!state.finaleOpen || state.route !== 'fate') return;
        el.fateFinale.classList.add('is-actions');
        if (el.fateReturnBtn) { try { el.fateReturnBtn.focus({ preventScroll: true }); } catch (_) {} }
      }, reduce ? 0 : FINAL_ACTIONS_DELAY_MS);
    }, reduce ? 0 : FINAL_DARK_MS);
  }

  function downloadFateCard() {
    if (!el.fateCard || !el.fateCard.toDataURL) return;
    try {
      var link = document.createElement('a');
      link.href = el.fateCard.toDataURL('image/png');
      link.download = 'yoursanctuary-fate-' + String(state.fate.number || '060').replace(/[^A-Za-z0-9-]/g, '') + '.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      track('fate_card_save', { number: state.fate.number });
    } catch (_) {}
  }

  function returnToEntry() {
    if (!state.finaleOpen) return;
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
    document.body.classList.remove('is-onboarding-handoff');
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
    document.body.classList.remove('is-onboarding-handoff');
    if (state.onboardingHandoff) {
      endOnboardingHandoff();
      hideOnboarding(null, { duration: ONBOARDING_DISSOLVE_MS + 20 });
    }
    if (el.entryHead) el.entryHead.hidden = false;
    if (el.entryLock) el.entryLock.hidden = true;
    if (el.stage) el.stage.classList.remove('is-deep-shadow', 'is-holding', 'is-story-active', 'is-prick', 'is-controls-visible', 'is-error', 'is-zero-ui', 'is-fate-route');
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
      if (el.fateFinaleTimer) el.fateFinaleTimer.textContent = formatClock(remaining);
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
    if (el.iosSheet) el.iosSheet.hidden = true;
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
    if (el.fateFinaleLock) el.fateFinaleLock.hidden = !(visible && state.finaleOpen);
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

  function handleFullscreenChange() {
    if (fullscreenElement() && el.iosSheet) el.iosSheet.hidden = true;
  }

  function enterFromCompass(event) {
    if (event) {
      if (event.stopPropagation) event.stopPropagation();
      if (event.preventDefault) event.preventDefault();
    }
    if (state.inside) return;
    if (el.iosSheet) el.iosSheet.hidden = true;
    window.SanctuaryAudio.unlock();
    requestFullscreen();
    enter(readOnboardingRoute() || 'journey');
  }

  function enterFromFate(event) {
    if (event) {
      if (event.stopPropagation) event.stopPropagation();
      if (event.preventDefault) event.preventDefault();
    }
    if (state.inside) return;
    var target = readOnboardingRoute() || 'fate';
    if (target === 'fate' && state.locked) {
      renderFateLock();
      return;
    }
    if (el.iosSheet) el.iosSheet.hidden = true;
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
    if (el.iosSheet) el.iosSheet.hidden = true;
    window.SanctuaryAudio.unlock();
    requestFullscreen();
    enter(readOnboardingRoute() || 'stars');
  }

  function bindCompass() {
    on(byId('chooseJourney'), 'click', function () { selectStory('journey'); });
    on(byId('chooseStars'), 'click', function () { selectStory('stars'); });
    on(byId('continueFlow'), 'click', function () { continueRandom(); });
    on(byId('choiceExit'), 'click', function () { closeStoryChoice(); abortSession('choice_exit'); });
    updateEntryControlVisibility();
    on(el.entryCompass, 'click', enterFromCompass);
    on(el.fateBtn, 'click', enterFromFate);
    on(el.starsBtn, 'click', enterFromStars);
    on(document, 'fullscreenchange', handleFullscreenChange);
    on(document, 'webkitfullscreenchange', handleFullscreenChange);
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
    if (el.iosSheet) el.iosSheet.hidden = true;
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

  function onboardingSeen() {
    return state.onboardingSeenThisSession === true || storageGet(ONBOARDING_KEY) === '1';
  }

  function readOnboardingRoute() {
    try {
      var value = new URLSearchParams(window.location.search).get('route');
      return value === 'fate' || value === 'stars' || value === 'journey' ? value : '';
    } catch (_) {
      return '';
    }
  }

  function openOnboarding(route, options) {
    var node = el.onboarding;
    if (!node || state.inside) return false;
    var target = readOnboardingRoute() || routeName(route || 'fate');
    var forced = Boolean(options && options.forced);
    window.clearTimeout(state.onboardingTimer);
    state.onboardingTimer = 0;
    endOnboardingHandoff();
    state.onboardingOpen = true;
    state.onboardingRoute = target;
    node.hidden = false;
    node.scrollTop = 0;
    node.classList.remove('is-leaving', 'is-handoff');
    node.removeAttribute('aria-busy');
    document.body.classList.remove('is-onboarding-handoff');
    document.documentElement.classList.add('is-onboarding');
    if (el.entry) el.entry.inert = true;
    if (el.stage) el.stage.inert = true;
    if (el.onboardingTitle && typeof el.onboardingTitle.focus === 'function') {
      window.setTimeout(function () {
        if (!state.onboardingOpen) return;
        try { el.onboardingTitle.focus({ preventScroll: true }); } catch (_) {}
      }, 40);
    }
    track('onboarding_show', { route: target, forced: forced });
    return true;
  }

  function gateOnboarding(route) {
    return false;
  }

  /* The handoff keeps the graphite plate on screen after Continue: the copy
     leaves at once, the first scene loads underneath, and only the player's
     own onReady (a really presented frame) releases the plate. */
  function endOnboardingHandoff() {
    state.onboardingHandoff = false;
    window.clearTimeout(state.onboardingHandoffTimer);
    state.onboardingHandoffTimer = 0;
  }

  function markOnboardingHandoff() {
    state.onboardingHandoff = true;
    window.clearTimeout(state.onboardingHandoffTimer);
    state.onboardingHandoffTimer = window.setTimeout(function () {
      state.onboardingHandoffTimer = 0;
      if (!state.onboardingHandoff) return;
      abortOnboardingHandoff('timeout');
    }, ONBOARDING_HANDOFF_MAX_MS);
    document.body.classList.add('is-onboarding-handoff');
    if (el.onboarding) {
      el.onboarding.classList.add('is-handoff');
      el.onboarding.setAttribute('aria-busy', 'true');
    }
  }

  function settleOnboardingHandoff() {
    if (!state.onboardingHandoff) return;
    endOnboardingHandoff();
    if (el.stage) el.stage.inert = true;
    hideOnboarding(function () {
      if (el.stage) {
        el.stage.inert = false;
        try { el.stage.focus({ preventScroll: true }); } catch (_) {}
      }
      if (!state.entryTimer) document.body.classList.remove('is-onboarding-handoff');
      updateEntryControlVisibility();
    }, { duration: ONBOARDING_DISSOLVE_MS + 20 });
    track('onboarding_handoff', { settled: true });
  }

  function abortOnboardingHandoff(reason) {
    if (!state.onboardingHandoff) return;
    endOnboardingHandoff();
    if (state.inside) abortSession(reason || 'onboarding_handoff');
    document.documentElement.classList.remove('is-onboarding');
    document.body.classList.remove('is-onboarding-handoff');
    if (el.entry) el.entry.inert = false;
    if (el.stage) el.stage.inert = true;
    hideOnboarding(function () {
      focusEntry();
    }, { duration: ONBOARDING_DISSOLVE_MS + 20 });
    track('onboarding_handoff', { settled: false, reason: String(reason || 'abort') });
  }

  function hideOnboarding(done, options) {
    var node = el.onboarding;
    var duration = options && isFinite(options.duration) ? Number(options.duration) : 300;
    window.clearTimeout(state.onboardingTimer);
    state.onboardingTimer = 0;
    if (!node) {
      document.documentElement.classList.remove('is-onboarding');
      if (done) done();
      return;
    }
    var finish = function () {
      state.onboardingTimer = 0;
      node.classList.remove('is-leaving', 'is-handoff');
      node.removeAttribute('aria-busy');
      node.hidden = true;
      document.documentElement.classList.remove('is-onboarding');
      if (done) done();
    };
    if (prefersReducedMotion()) {
      finish();
      return;
    }
    node.classList.add('is-leaving');
    state.onboardingTimer = window.setTimeout(finish, duration);
  }

  function closeOnboarding(event) {
    if (event) {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
    }
    if (!state.onboardingOpen) return;
    state.onboardingOpen = false;
    hideOnboarding(function () {
      if (el.entry) el.entry.inert = false;
      if (el.stage) el.stage.inert = true;
      focusEntry();
    });
    track('onboarding_close', { route: state.onboardingRoute });
  }

  function finishOnboarding(event) {
    if (!state.onboardingOpen || state.onboardingHandoff) return;
    if (event) {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
    }
    state.onboardingOpen = false;
    state.onboardingSeenThisSession = true;
    storageSet(ONBOARDING_KEY, '1');
    var route = state.onboardingRoute || 'fate';
    markOnboardingHandoff();
    window.SanctuaryAudio.unlock();
    requestFullscreen();
    var started = enter(route);
    if (started === false) {
      /* The session never started: put the screen back exactly as it was. */
      endOnboardingHandoff();
      state.onboardingOpen = true;
      document.documentElement.classList.add('is-onboarding');
      document.body.classList.remove('is-onboarding-handoff');
      if (el.onboarding) {
        el.onboarding.classList.remove('is-handoff');
        el.onboarding.removeAttribute('aria-busy');
      }
      if (el.entry) el.entry.inert = true;
      if (el.stage) el.stage.inert = true;
      if (el.onboardingContinue && typeof el.onboardingContinue.focus === 'function') {
        try { el.onboardingContinue.focus({ preventScroll: true }); } catch (_) {}
      }
      track('onboarding_continue', { started: false, route: route });
      return;
    }
    track('onboarding_continue', { started: true, route: route });
  }

  function bindOnboarding() {
    if (!el.onboarding) return false;
    on(el.onboardingContinue, 'click', finishOnboarding);
    if (el.onboardingClose) on(el.onboardingClose, 'click', closeOnboarding);
    if (el.onboardingAbout) {
      on(el.onboardingAbout, 'click', function (event) {
        if (event) {
          if (event.preventDefault) event.preventDefault();
          if (event.stopPropagation) event.stopPropagation();
        }
        var menu = byId('entryMenu');
        if (menu) menu.open = false;
        if (!state.onboardingOpen) openOnboarding(readOnboardingRoute() || 'fate', { forced: true });
      });
    }
    return true;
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
      queue.forEach(function (item) { sendAnalytics(item[0], item[1]); });
    }
  }

  // A requested frame can fail, be skipped or be warmed in a spare slot.
  // Count one second of visible media progress on three distinct clips.
  function samplePlayback(event) {
    if (!analyticsEnabled || !state.inside || !state.frameReady || viewedScenes.size >= 3) return;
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
    var props = { route: state.route, scene: clip.id, index: state.index + 1 };
    if (viewedScenes.size === 1) track('first_scene_view', props);
    if (viewedScenes.size === 3) track('three_scenes_viewed', props);
  }

  function attachAnalytics() {
    if (!/^(www\.)?yoursanctuary\.ru$/i.test(location.hostname) ||
        navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true) {
      pendingAnalytics = null;
      return;
    }
    analyticsEnabled = true;
    ['timeupdate', 'pause', 'seeking'].forEach(function (type) {
      document.addEventListener(type, samplePlayback, true);
    });
    document.addEventListener('visibilitychange', function () { playbackSample = null; });
    if (window.umami && typeof window.umami.track === 'function') return flushAnalytics();
    try {
      var script = document.createElement('script');
      script.async = true;
      script.fetchPriority = 'low';
      script.src = 'https://cloud.umami.is/script.js';
      script.setAttribute('data-website-id', '98b1238a-4891-4ea4-b7ea-2b054f78a98d');
      script.setAttribute('data-do-not-track', 'true');
      script.onload = flushAnalytics;
      script.onerror = function () { analyticsEnabled = false; pendingAnalytics = null; };
      document.head.appendChild(script);
    } catch (_) { analyticsEnabled = false; pendingAnalytics = null; }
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
          if (state.inside || state.finaleOpen || state.onboardingOpen || document.hidden) {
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

        navigator.serviceWorker.register('./sw.js?v=202', { updateViaCache: 'none' }).then(function (registration) {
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
    el.iosSheet = byId('iosSheet');
    el.iosSheetStep = byId('iosSheetStep');
    el.entryCompass = byId('installBtn');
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
    el.fateCardNumber = byId('fateCardNumber');
    el.fateFinalePhrase = byId('fateFinalePhrase');
    el.fateSaveBtn = byId('fateSaveBtn');
    el.fateReturnBtn = byId('fateReturnBtn');
    el.fateFinaleLock = byId('fateFinaleLock');
    el.fateFinaleTimer = byId('fateFinaleTimer');
    el.fateFinaleLockLabel = byId('fateFinaleLockLabel');
    el.fateFinaleLockHint = byId('fateFinaleLockHint');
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
    el.onboarding = byId('onboarding');
    el.onboardingTitle = byId('onboardingTitle');
    el.onboardingEyebrow = byId('onboardingEyebrow');
    el.onboardingClose = byId('onboardingClose');
    el.onboardingAbout = byId('onboardingAbout');
    el.onboardingIntro = byId('onboardingIntro');
    el.onboardingGift = byId('onboardingGift');
    el.onboardingGuideLabel = byId('onboardingGuideLabel');
    el.onboardingSwipe = byId('onboardingSwipe');
    el.onboardingSound = byId('onboardingSound');
    el.onboardingSocial = byId('onboardingSocial');
    el.onboardingTelegram = byId('onboardingTelegram');
    el.onboardingInstagram = byId('onboardingInstagram');
    el.onboardingContinue = byId('onboardingContinue');
    el.stageHint = byId('stageHint');
    el.stageHintSwipe = byId('stageHintSwipe');
    el.stageHintTap = byId('stageHintTap');
    el.stageHintGift = byId('stageHintGift');
    el.installBanner = byId('installBanner');
    el.installButton = byId('pwaInstallBtn');
    el.installText = byId('installBannerText');
    el.installClose = byId('pwaInstallClose');
    el.installSheetLayer = byId('installSheetLayer');
    el.installSheetBackdrop = byId('installSheetBackdrop');
    el.installSheetTitle = byId('installSheetTitle');
    el.installSheetNote = byId('installSheetNote');
    el.installSheetPrimary = byId('installSheetPrimary');
    el.installSheetContinue = byId('installSheetContinue');
    el.installSheetClose = byId('installSheetClose');
  }

  function readGift() {
    try {
      var params = new URLSearchParams(window.location.search);
      return params.get('gift') === '1';
    } catch (_) {
      return false;
    }
  }

  function readInstallIntent() {
    try {
      return new URLSearchParams(window.location.search).get('install') === '1';
    } catch (_) {
      return false;
    }
  }

  function readAppMode() {
    try {
      return new URLSearchParams(window.location.search).get('app') === '1';
    } catch (_) {
      return false;
    }
  }

  function isIosDevice() {
    var agent = navigator.userAgent || '';
    return /iPad|iPhone|iPod/i.test(agent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function installInstruction() {
    var pack = I18N[state.lang] || I18N.en;
    return isIosDevice()
      ? (pack.installIos || 'Share → Add to Home Screen')
      : (pack.installManual || 'Browser menu → Install app');
  }

  function goToAppUrl() {
    try {
      var params = new URLSearchParams(window.location.search);
      if (params.get('app') !== '1' || params.get('install') !== null) {
        params.delete('install');
        params.set('app', '1');
        var next = '?' + params.toString();
        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState(window.history.state || null, '', next);
        }
      }
    } catch (_) {}
    state.installAppMode = true;
    state.installIntent = false;
  }

  function renderInstallSheet() {
    if (!el.installSheetLayer) return;
    var open = Boolean(state.installSheetOpen) && !state.installPromptPending;
    el.installSheetLayer.hidden = !open;
    if (!open) return;
    var pack = I18N[state.lang] || I18N.en;
    var promptEvent = state.installPrompt;
    if (el.installSheetTitle) el.installSheetTitle.textContent = pack.installButton || 'Install the app';
    if (el.installSheetClose) el.installSheetClose.setAttribute('aria-label', pack.installClose || 'Close');
    if (el.installSheetPrimary) {
      el.installSheetPrimary.hidden = !promptEvent;
      el.installSheetPrimary.disabled = !promptEvent;
      el.installSheetPrimary.textContent = pack.installPrimary || 'Install';
      el.installSheetPrimary.setAttribute('aria-label', pack.installPrimary || 'Install');
    }
    if (el.installSheetContinue) {
      el.installSheetContinue.textContent = promptEvent
        ? (pack.installLater || 'Later')
        : (pack.installContinue || 'Continue without installing');
    }
    if (el.installSheetNote) {
      var showNote = !promptEvent;
      el.installSheetNote.hidden = !showNote;
      if (showNote) el.installSheetNote.textContent = installInstruction();
    }
  }

  function showInstallSheet() {
    if (!state.installIntent || state.installDismissed) return false;
    if (isPwaMode()) {
      goToAppUrl();
      renderInstallBanner();
      return false;
    }
    hideStageHint();
    state.installSheetOpen = true;
    state.installSheetInert = true;
    if (el.stage) el.stage.inert = true;
    document.body.classList.add('is-install-screen');
    renderInstallSheet();
    window.setTimeout(function () {
      if (!state.installSheetOpen || state.installPromptPending) return;
      var target = state.installPrompt ? el.installSheetPrimary : el.installSheetContinue;
      if (target && typeof target.focus === 'function') {
        try { target.focus({ preventScroll: true }); } catch (_) {}
      }
    }, 30);
    track('install_sheet_show', { prompt: Boolean(state.installPrompt) });
    return true;
  }

  function closeInstallSheet() {
    var wasOpen = state.installSheetOpen;
    state.installSheetOpen = false;
    state.installPromptPending = false;
    document.body.classList.remove('is-install-screen');
    if (state.installSheetInert) {
      state.installSheetInert = false;
      if (el.stage) el.stage.inert = false;
    }
    renderInstallSheet();
    if (wasOpen && el.stage && state.inside && typeof el.stage.focus === 'function') {
      try { el.stage.focus({ preventScroll: true }); } catch (_) {}
    }
    if (wasOpen) showStageHint();
  }

  function renderInstallBanner() {
    if (!el.installBanner) return;
    var pack = I18N[state.lang] || I18N.en;
    var promptEvent = state.installPrompt;
    var visible = state.inside && !state.entryPending && !state.finaleOpen &&
      !isPwaMode() && !state.installIntent && !state.installAppMode &&
      !state.installSheetOpen && !state.installPromptPending &&
      !state.installDismissed && !state.installUsed &&
      Boolean(promptEvent);
    el.installBanner.hidden = !visible;
    if (!visible) return;
    el.installBanner.setAttribute('aria-label', pack.installButton || 'Install the app');
    if (el.installButton) {
      el.installButton.hidden = !promptEvent;
      el.installButton.disabled = false;
      el.installButton.textContent = pack.installButton || 'Install the app';
      el.installButton.setAttribute('aria-label', pack.installButton || 'Install the app');
    }
    if (el.installText) {
      var showHint = !promptEvent;
      el.installText.hidden = !showHint;
      if (showHint) el.installText.textContent = installInstruction();
    }
    if (el.installClose) el.installClose.setAttribute('aria-label', pack.installDismiss || 'Dismiss');
  }

  function promptInstall(event) {
    if (event) {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
    }
    if (!state.installPrompt) {
      renderInstallSheet();
      renderInstallBanner();
      return false;
    }
    var promptEvent = state.installPrompt;
    state.installPrompt = null;
    state.installUsed = true;
    state.installManual = false;
    state.installPromptPending = true;
    renderInstallSheet();
    renderInstallBanner();
    try {
      var result = promptEvent.prompt();
      if (result && typeof result.catch === 'function') result.catch(noop);
    } catch (_) {
      state.installPromptPending = false;
      renderInstallSheet();
      renderInstallBanner();
      return false;
    }
    if (promptEvent.userChoice && typeof promptEvent.userChoice.then === 'function') {
      promptEvent.userChoice.then(function (choice) {
        var outcome = choice && choice.outcome;
        if (outcome === 'dismissed' || outcome === 'accepted') finishInstall(outcome);
        else finishInstall('dismissed');
      }).catch(function () {
        state.installPromptPending = false;
        renderInstallSheet();
        renderInstallBanner();
      });
    } else {
      finishInstall('dismissed');
    }
    return true;
  }

  function finishInstall(outcome) {
    state.installPromptPending = false;
    state.installPrompt = null;
    state.installUsed = true;
    state.installDismissed = true;
    state.installIntent = false;
    goToAppUrl();
    closeInstallSheet();
    renderInstallBanner();
    track('install_prompt_outcome', { outcome: outcome || 'dismissed' });
  }

  function dismissBanner(event) {
    if (event) {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
    }
    state.installDismissed = true;
    renderInstallBanner();
  }

  function leaveInstallFlow() {
    state.installDismissed = true;
    state.installPrompt = null;
    state.installPromptPending = false;
    goToAppUrl();
    closeInstallSheet();
    renderInstallBanner();
  }

  function dismissSheet(event) {
    if (event) {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
    }
    leaveInstallFlow();
  }

  function continueInBrowser(event) {
    if (event) {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
    }
    leaveInstallFlow();
    track('install_continue_browser', {});
  }

  function bindInstall() {
    on(el.installButton, 'click', promptInstall);
    on(el.installClose, 'click', dismissBanner);
    on(el.installSheetPrimary, 'click', promptInstall);
    on(el.installSheetContinue, 'click', continueInBrowser);
    on(el.installSheetClose, 'click', dismissSheet);
    on(el.installSheetBackdrop, 'click', dismissSheet);
    renderInstallSheet();
    renderInstallBanner();
  }

  function bootRoute() {
    return readOnboardingRoute() || 'fate';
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
    state.installIntent = readInstallIntent();
    state.installAppMode = readAppMode();
    if (isPwaMode()) {
      document.body.classList.add('is-pwa');
      goToAppUrl();
    }
    state.gift = readGift();
    state.muted = storageGet(MUTE_KEY) === '1';
    storageRemove(LEGACY_LOCK_KEY);
    if (state.gift) {
      storageRemove(LOCK_KEY);
      state.locked = false;
      state.lockUntil = 0;
    }

    applyLanguage(readLanguage(), false);
    if (readLangParam()) syncSeoForLanguage(state.lang);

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
    window.SanctuaryPlayer.onEnd = handlePlayerEnd;
    if (window.SanctuaryAudio) {
      if (window.SanctuaryAudio.setMuted) window.SanctuaryAudio.setMuted(state.muted);
      window.SanctuaryAudio.onChange = function () {
        updateStageAudio(currentClip());
      };
    }
    bindEntry();
    bindInstall();
    bindGestures();
    bindCompass();
    bindOnboarding();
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

    var direct = state.installIntent || state.installAppMode || isPwaMode();
    if (direct && !state.locked) {
      if (el.entry) {
        el.entry.hidden = true;
        el.entry.inert = true;
      }
      bootIntoApp();
    }
    if (state.installIntent) showInstallSheet();

    var splash = byId('bootSplash');
    if (splash) {
      var finishSplash = function () { splash.classList.add('is-ready'); };
      if (document.readyState === 'complete') finishSplash();
      else window.addEventListener('load', finishSplash, { once: true });
      window.setTimeout(finishSplash, 2500);
    }
    track('boot', { lang: state.lang, gift: state.gift, locked: state.locked });
  }

  window.addEventListener('beforeinstallprompt', function (event) {
    if (!event) return;
    if (event.preventDefault) event.preventDefault();
    state.installPrompt = event;
    state.installUsed = false;
    state.installManual = false;
    renderInstallSheet();
    renderInstallBanner();
  });
  window.addEventListener('appinstalled', function () {
    state.installPrompt = null;
    state.installUsed = true;
    state.installIntent = false;
    state.installDismissed = true;
    state.installPromptPending = false;
    goToAppUrl();
    closeInstallSheet();
    renderInstallSheet();
    renderInstallBanner();
    if (!state.inside && !state.locked) bootIntoApp();
    else showStageHint();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
