/* Yoursanctuary — application shell. */
(function () {
  'use strict';

  var LOCK_MS = 2 * 60 * 60 * 1000;
  var LOCK_KEY = 'sanctuary.door.until';
  var LANG_KEY = 'sanctuary.lang';
  var DB_KEY = 'sanctuary.db';
  var MUTE_KEY = 'sanctuary.muted';
  var HOLD_DELAY_MS = 250;
  var SWIPE_MIN = 42;
  var ENTRY_SWIPE = -45;
  var TAP_WINDOW_MS = 450;
  var MIST_CLEAR = 65;
  var PRESENCE_MIN = 940;
  var PRESENCE_MAX = 1780;
  var PRESENCE_DELTAS = [-3, -2, -1, 1, 2, 3, 4];
  var PRESENCE_MIN_DELAY = 6000;
  var PRESENCE_MAX_DELAY = 11000;

  var el = {};
  var state = {
    lang: 'en',
    db: 'v1',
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
    holdStart: 0,
    holdTimer: 0,
    held: false,
    pointer: null,
    swipeTimes: [],
    lastFrameAt: 0,
    frameStartedAt: 0,
    dwell: [],
    holds: 0,
    quickSwipes: 0,
    kind: 'even',
    completedAt: null,
    muted: false,
    paused: false,
    stageTotal: 0,
    cardUrl: '',
    lockTimer: 0,
    depth: 1,
    switchFlashTimer: 0,
    lastCyclePulse: 0,
    finaleNoteKey: '',
    presence: 0,
    presenceTimer: 0,
    presenceFadeTimer: 0,
    footerLabel: '',
    footerLabelTimer: 0,
    installPrompt: null,
    installKind: ''
  };

  var I18N = {
    en: {
      lang: 'English',
      brand: 'YOURSANCTUARY',
      subtitle: 'A JOURNEY BACK TO YOURSELF',
      prompt: 'TOUCH TO ENTER THE SANCTUARY',
      portalLabel: 'Touch to enter the sanctuary',
      presence: 'IN SILENCE NOW',
      stageAudio: 'AUDIO • NATURAL REVERBERATION',
      stageAudioOff: 'AUDIO • SILENCED',
      stageAudioAria: 'Mute or unmute ambient sound',
      stageHold: 'HOLD TO PAUSE',
      stagePaused: 'PAUSED • RESUME',
      scene: 'SCENE',
      cycle: 'CYCLE',
      archetypes: {
        shadow: 'SHADOW',
        trickster_abyss: 'TRICKSTER',
        calm: 'CALM',
        path: 'PATH'
      },
      finaleCycle: 'CYCLE II COMPLETED · 30 OF 30',
      finaleTitle: 'THE JOURNEY IS COMPLETE',
      finaleArchive: 'ARCHIVE NO. 030',
      finaleCardCycle: 'CYCLE II · SCENE 30',
      finaleCardTitle: 'DAWN OVER THE STILL WATERS',
      finaleCompleted: 'COMPLETED',
      finaleEcho: '“Your journey had its own rhythm.”',
      doorLabel: 'THE SANCTUARY WILL OPEN AGAIN IN',
      iosTitle: 'Add Yoursanctuary to the home screen',
      iosStep: 'In Safari, tap Share, then “Add to Home Screen”, then “Add”.',
      iosOpen: 'Open in the browser',
      gift: 'Give silence',
      restart: 'Enter again',
      giftLine: 'Someone passed you 3 minutes of silence.',
      giftNote: 'The door is open. The gift is already yours.',
      openNow: 'The door is open.',
      cardOpen: 'Open the session card',
      save: 'Save the card',
      lockKicker: 'The space is resting',
      lockHint: 'It will open by itself. Or swipe right to enter now.',
      installedTitle: 'Your personal space is installed',
      installedSub: 'Open the app to watch in full screen.',
      installedBtn: 'Open the sanctuary',
      install: 'Install app',
      installTitle: 'Install Yoursanctuary',
      installIosStep: 'In Safari, tap Share, then “Add to Home Screen”, then “Add”.',
      installAndroidStep: 'In Chrome, open the menu ⋮ and choose “Install app” or “Add to Home screen”.',
      installYandexStep: 'In Yandex Browser, open the menu ⋮ and choose “Add to Home screen”.',
      installDefaultStep: 'Open the browser menu and choose “Install app” or “Add to Home screen”.',
      installClose: 'Close',
      closed: 'The sanctuary is temporarily closed',
      giftShare: 'Three minutes of silence, from Yoursanctuary.'
    },
    ru: {
      lang: 'Русский',
      brand: 'YOURSANCTUARY',
      subtitle: 'ПУТЕШЕСТВИЕ ОБРАТНО К СЕБЕ',
      prompt: 'КОСНИТЕСЬ, ЧТОБЫ ВОЙТИ',
      portalLabel: 'Коснитесь, чтобы войти в пространство',
      presence: 'СЕЙЧАС В ТИШИНЕ',
      stageAudio: 'ЗВУК • ЕСТЕСТВЕННАЯ РЕВЕРБЕРАЦИЯ',
      stageAudioOff: 'ЗВУК • ОТКЛЮЧЁН',
      stageAudioAria: 'Выключить или включить звук',
      stageHold: 'УДЕРЖИВАЙТЕ ДЛЯ ПАУЗЫ',
      stagePaused: 'ПАУЗА • ПРОДОЛЖИТЬ',
      scene: 'СЦЕНА',
      cycle: 'ЦИКЛ',
      archetypes: {
        shadow: 'ТЕНЬ',
        trickster_abyss: 'ТРИКСТЕР',
        calm: 'ПОКОЙ',
        path: 'ПУТЬ'
      },
      finaleCycle: 'ЦИКЛ II ЗАВЕРШЁН · 30 ИЗ 30',
      finaleTitle: 'ПУТЬ ЗАВЕРШЁН',
      finaleArchive: 'АРХИВ № 030',
      finaleCardCycle: 'ЦИКЛ II · СЦЕНА 30',
      finaleCardTitle: 'РАССВЕТ НАД ТИХИМИ ВОДАМИ',
      finaleCompleted: 'ЗАВЕРШЕНО',
      finaleEcho: '«У твоего пути был свой собственный ритм.»',
      doorLabel: 'САНКТУАРИЙ ОТКРОЕТСЯ СНОВА ЧЕРЕЗ',
      iosTitle: 'Добавить Yoursanctuary на домашний экран',
      iosStep: 'В Safari нажмите «Поделиться», затем «На экран «Домой»», затем «Добавить».',
      iosOpen: 'Открыть в браузере',
      gift: 'Подарить тишину',
      restart: 'Войти снова',
      giftLine: 'Тебе передали 3 минуты тишины.',
      giftNote: 'Дверь открыта. Подарок уже твой.',
      openNow: 'Дверь открыта.',
      cardOpen: 'Открыть карточку сессии',
      save: 'Сохранить карточку',
      lockKicker: 'Пространство отдыхает',
      lockHint: 'Оно откроется само. Или свайпните вправо, чтобы войти сейчас.',
      installedTitle: 'Твоё личное пространство установлено',
      installedSub: 'Откройте приложение, чтобы смотреть во весь экран.',
      installedBtn: 'Открыть пространство',
      install: 'Установить приложение',
      installTitle: 'Установить Yoursanctuary',
      installIosStep: 'В Safari нажмите «Поделиться», затем «На экран «Домой»», затем «Добавить».',
      installAndroidStep: 'В Chrome откройте меню ⋮ и выберите «Установить приложение» или «Добавить на главный экран».',
      installYandexStep: 'В Яндекс Браузере откройте меню ⋮ и выберите «Добавить на главный экран».',
      installDefaultStep: 'Откройте меню браузера и выберите «Установить приложение» или «Добавить на главный экран».',
      installClose: 'Закрыть',
      closed: 'Пространство временно закрыто',
      giftShare: 'Три минуты тишины — от Yoursanctuary.'
    }
  };

  var STAGE_AUDIO_COPY = {
    fog: {
      en: 'AUDIO • MIST OVER NORTHERN PINES',
      ru: 'ЗВУК • ТУМАН НАД СЕВЕРНЫМИ СОСНАМИ'
    },
    rain: {
      en: 'AUDIO • SOFT RAIN ON CEDAR BRANCHES',
      ru: 'ЗВУК • ТИХИЙ ДОЖДЬ В ХВОЙНЫХ ВЕТВЯХ'
    },
    water: {
      en: 'AUDIO • DEEP OCEAN CURRENTS',
      ru: 'ЗВУК • ГЛУБОКОЕ ДЫХАНИЕ ОКЕАНА'
    },
    road: {
      en: 'AUDIO • QUIET FOREST PATHWAY',
      ru: 'ЗВУК • ТИХАЯ ЛЕСНАЯ ТРОПА'
    },
    space: {
      en: 'AUDIO • DISTANT DAWN HORIZON',
      ru: 'ЗВУК • ДЫХАНИЕ РАССВЕТНОГО ГОРИЗОНТА'
    }
  };

  function t(key) {
    var pack = I18N[state.lang] || I18N.en;
    return pack[key] || I18N.en[key] || '';
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function on(target, type, handler, options) {
    if (!target) return;
    target.addEventListener(type, handler, options || false);
  }

  function noop() {}

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function nowMs() {
    return Date.now();
  }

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

  function isMobileDevice() {
    try {
      var ua = navigator.userAgent || '';
      if (/iphone|ipod|ipad|android|windows phone/i.test(ua)) return true;
      if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;
    } catch (_) {
      return false;
    }
    return false;
  }

  function isIos() {
    try {
      var ua = navigator.userAgent || '';
      if (/iphone|ipod|ipad/i.test(ua)) return true;
      return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    } catch (_) {
      return false;
    }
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
    if (el.entryTitle) el.entryTitle.textContent = pack.brand;
    if (el.entrySubtitle) el.entrySubtitle.textContent = pack.subtitle;
    if (el.entryPrompt) el.entryPrompt.textContent = pack.prompt;
    if (el.enterBtn) el.enterBtn.setAttribute('aria-label', pack.portalLabel);
    if (el.iosSheetTitle) el.iosSheetTitle.textContent = pack.iosTitle;
    if (el.iosSheetStep) el.iosSheetStep.textContent = pack.iosStep;
    if (el.iosBrowserLink) el.iosBrowserLink.textContent = pack.iosOpen;
    if (el.entryNote) {
      el.entryNote.textContent = state.gift ? pack.giftLine : '';
      el.entryNote.hidden = !state.gift;
    }
    applyMutedState();
    applyPausedState();
    if (el.finaleCycle) el.finaleCycle.textContent = pack.finaleCycle;
    if (el.finaleTitle) el.finaleTitle.textContent = pack.finaleTitle;
    if (el.finaleArchive) el.finaleArchive.textContent = pack.finaleArchive;
    if (el.finaleCardCycle) el.finaleCardCycle.textContent = pack.finaleCardCycle;
    if (el.finaleCardTitle) el.finaleCardTitle.textContent = pack.finaleCardTitle;
    if (el.finaleCardStamp) el.finaleCardStamp.textContent = completionStamp();
    if (el.finaleEcho) el.finaleEcho.textContent = pack.finaleEcho;
    if (el.finaleDoorLabel) el.finaleDoorLabel.textContent = pack.doorLabel;
    if (el.giftBtn) el.giftBtn.textContent = pack.gift;
    if (el.restartBtn) el.restartBtn.textContent = pack.restart;
    if (el.lightboxGift) el.lightboxGift.textContent = pack.gift;
    if (el.cardButton) el.cardButton.setAttribute('aria-label', pack.cardOpen);
    if (el.lightboxSave) el.lightboxSave.textContent = pack.save;
    if (el.installedTitle) el.installedTitle.textContent = pack.installedTitle;
    if (el.installedSub) el.installedSub.textContent = pack.installedSub;
    if (el.installedBtn) el.installedBtn.textContent = pack.installedBtn;
    if (el.installBtn) el.installBtn.textContent = pack.install;
    renderInstallCopy(state.installKind || installKind());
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

  /* -------------------------------------------------------------- databases */

  function pexelsClips() {
    var list = window.VIDEOS_PEXELS_DATA;
    if (!list || !list.length) return [];
    return Array.prototype.filter.call(list, function (clip) {
      return clip && clip.url;
    });
  }

  function pexelsAvailable() {
    return pexelsClips().length > 0;
  }

  function readDbParam() {
    try {
      var params = new URLSearchParams(window.location.search);
      var raw = String(params.get('db') || '').toLowerCase();
      if (raw === 'pexels' || raw === 'v1') return raw;
    } catch (_) {}
    return '';
  }

  function readDb() {
    var fromUrl = readDbParam();
    if (fromUrl) return fromUrl;
    return storageGet(DB_KEY) === 'pexels' ? 'pexels' : 'v1';
  }

  function sceneTotal() {
    var clips = state.session && state.session.clips ? state.session.clips : null;
    if (clips && clips.length) return clips.length;
    var list = state.db === 'pexels' ? pexelsClips() : (window.VIDEOS_DATA || []);
    return list.length || 30;
  }

  function pad2(value) {
    var number = Math.max(0, Number(value) || 0);
    return (number < 10 ? '0' : '') + number;
  }

  function buildStageProgress(total) {
    if (!el.stageProgress) return;
    var count = Math.max(1, Number(total) || 30);
    if (state.stageTotal === count && el.stageProgress.children.length === count) return;
    state.stageTotal = count;
    el.stageProgress.innerHTML = '';
    for (var i = 0; i < count; i += 1) {
      var tick = document.createElement('span');
      tick.className = 'stage-progress-tick';
      el.stageProgress.appendChild(tick);
    }
  }

  function updateStageHud(index, clip) {
    var pack = I18N[state.lang] || I18N.en;
    var total = state.stageTotal || sceneTotal();
    buildStageProgress(total);
    var current = clamp(Number(index) || 0, 0, total - 1);
    if (el.stageCounter) el.stageCounter.textContent = pad2(current + 1) + ' / ' + pad2(total);
    var stage = clip && clip.stage ? clip.stage : 'shadow';
    if (el.stageArchetype) {
      el.stageArchetype.textContent = (pack.archetypes && pack.archetypes[stage]) || '';
    }
    if (el.stageSceneMeta) {
      el.stageSceneMeta.textContent = pack.scene + ' ' + pad2(current + 1) + ' • '
        + pack.cycle + ' ' + (current < 15 ? 'I' : 'II');
    }
    if (el.stageProgress) {
      var ticks = el.stageProgress.children;
      for (var i = 0; i < ticks.length; i += 1) {
        ticks[i].classList.toggle('is-on', i <= current);
      }
    }
  }

  function currentClip() {
    if (!state.session || !state.session.clips) return null;
    return state.session.clips[state.index] || null;
  }

  function stageAudioText(clip) {
    var pack = I18N[state.lang] || I18N.en;
    if (state.muted) return pack.stageAudioOff;
    var category = clip && clip.soundCategory ? String(clip.soundCategory) : '';
    var copy = STAGE_AUDIO_COPY[category];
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
    state.paused = next;
    if (next) {
      window.SanctuaryPlayer.pause();
      if (window.SanctuaryAudio.pause) window.SanctuaryAudio.pause();
    } else if (!opts.silent) {
      window.SanctuaryPlayer.resume();
      if (!state.muted && window.SanctuaryAudio.resume) {
        window.SanctuaryAudio.resume();
        var clip = currentClip();
        if (clip && !window.SanctuaryAudio.current()) {
          window.SanctuaryAudio.play(clip.soundCategory, clip.trackId);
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
    if (state.muted) {
      window.SanctuaryAudio.stop();
    } else if (clip && state.inside && !state.paused) {
      window.SanctuaryAudio.unlock();
      window.SanctuaryAudio.play(clip.soundCategory, clip.trackId);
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
    if (state.footerLabel) {
      el.entryFooter.textContent = state.footerLabel;
      el.entryFooterCount = null;
      return;
    }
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
    if (!state.footerLabel && el.entryFooterCount) {
      el.entryFooterCount.textContent = formatPresence(state.presence);
      pulsePresenceCount();
    }
    schedulePresence();
  }

  function startPresence() {
    if (!state.presence) state.presence = presenceCount();
    if (!state.footerLabel) renderEntryFooter();
    schedulePresence();
  }

  function stopPresence() {
    window.clearTimeout(state.presenceTimer);
    state.presenceTimer = 0;
  }

  function flashDatabaseFooter() {
    if (!el.entryFooter) return;
    var database = state.db === 'pexels' ? 'PEXELS' : 'V1';
    state.footerLabel = database + ' • ' + sceneTotal();
    el.entryFooter.classList.add('is-db-flash');
    renderEntryFooter();
    window.clearTimeout(state.footerLabelTimer);
    state.footerLabelTimer = window.setTimeout(function () {
      state.footerLabel = '';
      if (el.entryFooter) el.entryFooter.classList.remove('is-db-flash');
      renderEntryFooter();
    }, 2000);
  }

  function syncDbParam() {
    if (!window.history || !window.history.replaceState) return;
    try {
      var url = new URL(window.location.href);
      if (state.db === 'pexels') url.searchParams.set('db', 'pexels');
      else url.searchParams.delete('db');
      window.history.replaceState(null, '', url.toString());
    } catch (_) {}
  }

  function flashPortal() {
    if (!el.enterBtn) return;
    el.enterBtn.classList.remove('is-switched');
    // Restart the golden ring flash even on rapid switches.
    void el.enterBtn.offsetWidth;
    el.enterBtn.classList.add('is-switched');
    window.clearTimeout(state.switchFlashTimer);
    state.switchFlashTimer = window.setTimeout(function () {
      if (el.enterBtn) el.enterBtn.classList.remove('is-switched');
    }, 600);
  }

  function switchDatabase() {
    if (state.inside || state.locked) return;
    var next = state.db === 'pexels' ? 'v1' : 'pexels';
    if (next === 'pexels' && !pexelsAvailable()) return;
    state.db = next;
    storageSet(DB_KEY, state.db);
    syncDbParam();
    var clips = buildSession();
    state.session = clips.length ? { clips: clips } : null;
    flashDatabaseFooter();
    flashPortal();
    pulse([5, 60, 5]);
    if (clips.length) window.SanctuaryPlayer.warm(clips[0]);
    track('db_switch', { db: state.db });
  }

  /* --------------------------------------------------------------- session */

  function clipIsBed(clip) {
    if (!clip) return false;
    return clip.soundCategory === 'fog' || clip.soundCategory === 'rain';
  }

  function buildSession() {
    var pexelsMode = state.db === 'pexels' && pexelsAvailable();
    var clips = pexelsMode ? pexelsClips() : (window.VIDEOS_DATA || []).filter(function (clip) {
      return clip && clip.url;
    });
    if (!clips.length) return [];

    if (pexelsMode) {
      state.mistIndex = clips.length >= 15
        ? 14
        : Math.max(1, Math.floor(clips.length / 2) - 1);
      return clips;
    }

    var stageOrder = ['shadow', 'trickster_abyss', 'calm', 'path'];
    var ordered = [];
    var pool = clips.slice();

    stageOrder.forEach(function (stage) {
      var group = pool.filter(function (clip) { return clip.stage === stage; });
      if (!group.length) return;
      group = shuffle(group);
      if (stage === 'shadow' && isMobileDevice()) {
        group.sort(function (a, b) {
          return (a.size720 || a.size || 0) - (b.size720 || b.size || 0);
        });
        var lightest = group.shift();
        group = shuffle(group);
        group.unshift(lightest);
      }
      ordered = ordered.concat(group);
    });

    var leftovers = pool.filter(function (clip) {
      return ordered.indexOf(clip) === -1;
    });
    if (leftovers.length) ordered = ordered.concat(shuffle(leftovers));

    var mistIndex = Math.max(1, Math.floor(ordered.length / 2) - 1);
    if (!clipIsBed(ordered[mistIndex])) {
      var candidates = [];
      for (var i = 0; i < ordered.length; i += 1) {
        if (i === mistIndex) continue;
        if (!clipIsBed(ordered[i])) continue;
        if (ordered[i].stage === 'path') continue;
        candidates.push(i);
      }
      candidates.sort(function (a, b) {
        var da = Math.abs(a - mistIndex);
        var db = Math.abs(b - mistIndex);
        if (da !== db) return da - db;
        return b - a;
      });
      if (candidates.length) {
        var chosen = candidates[0];
        var swap = ordered[mistIndex];
        ordered[mistIndex] = ordered[chosen];
        ordered[chosen] = swap;
      }
    }

    state.mistIndex = mistIndex;
    return ordered;
  }

  function startSession() {
    var clips = state.session && state.session.clips ? state.session.clips : buildSession();
    if (!clips.length) return false;
    state.session = { clips: clips };
    state.index = 0;
    state.mistDone = false;
    state.inside = true;
    state.finaleOpen = false;
    state.dwell = [];
    state.holds = 0;
    state.quickSwipes = 0;
    state.swipeTimes = [];
    state.completedAt = null;
    state.kind = 'even';
    state.frameStartedAt = nowMs();
    state.paused = false;
    applyPausedState();
    stopPresence();

    document.body.classList.add('is-inside');
    if (el.installSheet) el.installSheet.hidden = true;
    if (el.entry) {
      el.entry.classList.add('is-leaving');
      window.setTimeout(function () {
        if (el.entry) el.entry.hidden = true;
      }, 880);
    }
    window.SanctuaryPlayer.init();
    window.SanctuaryPlayer.warm(clips[0]);
    showFrame(0, { fadeMs: 520, silent: true });
    track('session_start', { scenes: clips.length });
    return true;
  }

  function showFrame(index, options) {
    var opts = options || {};
    if (!state.session) return;
    var clips = state.session.clips;
    if (index < 0 || index >= clips.length) return;
    if (state.index !== index && state.inside) {
      state.dwell.push(Math.max(0, nowMs() - state.frameStartedAt));
      state.frameStartedAt = nowMs();
    }
    state.index = index;
    var clip = clips[index];
    var following = clips[index + 1] || null;
    var fadeMs = opts.fadeMs || 320;
    var mistNow = index === state.mistIndex && !state.mistDone && !opts.skipMist;

    window.SanctuaryPlayer.show(clip, following, { fadeMs: fadeMs });
    window.SanctuaryAudio.unlock();
    applyDepth(depthFor(index, clips.length));
    if (!state.muted) window.SanctuaryAudio.play(clip.soundCategory, clip.trackId);

    state.storyActive = false;
    if (el.stage) el.stage.classList.remove('is-story-active');

    if (mistNow) {
      hideCaption();
      startMist();
    } else {
      updateCaption(clip);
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
    window.SanctuaryAudio.setDepth(nextDepth);
  }

  function nextFrame(options) {
    if (state.paused) return;
    if (state.storyActive) return;
    if (!state.session) return;
    if (state.index >= state.session.clips.length - 1) {
      endSession();
      return;
    }
    showFrame(state.index + 1, options);
  }

  function previousFrame() {
    if (state.paused) return;
    if (state.storyActive) return;
    if (!state.session) return;
    if (state.index <= 0) return;
    showFrame(state.index - 1, { skipMist: state.mistDone, fadeMs: 320 });
  }

  function updateCaption(clip) {
    if (!clip || !el.captionText) return;
    var text = state.lang === 'ru' ? (clip.caption_ru || clip.caption_en) : (clip.caption_en || clip.caption_ru);
    if (!text) {
      hideCaption();
      return;
    }
    var phrase = String(text).trim().toUpperCase();
    el.captionText.textContent = state.lang === 'ru' ? '«' + phrase + '»' : '“' + phrase + '”';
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
    applyDepth(0.45);
    window.SanctuaryMist.start({
      onGesturePrime: function () {
        window.SanctuaryAudio.unlock();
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
        window.setTimeout(function () {
          if (!state.inside) return;
          state.storyActive = false;
          if (el.stage) el.stage.classList.remove('is-story-active');
          cyclePulse();
          nextFrame({ fadeMs: 950 });
        }, 850 + 1800);
        track('mist_cleared', { frame: state.index + 1 });
      },
      onStop: function () {
        state.storyActive = false;
        if (el.stage) el.stage.classList.remove('is-story-active');
      }
    });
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
    window.setTimeout(function () {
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
      if (!state.locked) return;
      if (!event.touches || !event.touches.length) return;
      state.pointer = { x: event.touches[0].clientX, y: event.touches[0].clientY, at: nowMs() };
    }, { passive: true });

    on(el.entry, 'touchend', function (event) {
      if (!state.locked || !state.pointer) return;
      var start = state.pointer;
      state.pointer = null;
      var end = event.changedTouches && event.changedTouches[0];
      if (end && end.clientX - start.x > 70) unlockDoor();
    }, { passive: true });

    if (el.entryPortal) {
      on(el.entryPortal, 'touchstart', function (event) {
        if (state.locked) return;
        if (!event.touches || !event.touches.length) return;
        state.pointer = { x: event.touches[0].clientX, y: event.touches[0].clientY, at: nowMs() };
      }, { passive: true });

      on(el.entryPortal, 'touchend', function (event) {
        if (state.locked || !state.pointer) return;
        var end = event.changedTouches && event.changedTouches[0];
        if (!end) {
          state.pointer = null;
          return;
        }
        var dy = end.clientY - state.pointer.y;
        var dt = nowMs() - state.pointer.at;
        state.pointer = null;
        if (dy < ENTRY_SWIPE && dt < 900) enter();
      }, { passive: true });

      on(el.entryPortal, 'mousedown', function (event) {
        if (state.locked) return;
        state.pointer = { x: event.clientX, y: event.clientY, at: nowMs() };
      });
      on(el.entryPortal, 'mouseup', function (event) {
        if (!state.pointer || state.locked) return;
        var dy = event.clientY - state.pointer.y;
        var dt = nowMs() - state.pointer.at;
        state.pointer = null;
        if (dy < ENTRY_SWIPE && dt < 900) enter();
      });
    }

    on(el.stage, 'touchstart', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive || window.SanctuaryMist.isActive()) return;
      if (!event.touches || !event.touches.length) return;
      var touch = event.touches[0];
      state.pointer = { x: touch.clientX, y: touch.clientY, at: nowMs(), moved: false };
      beginHold();
    }, { passive: true });

    on(el.stage, 'touchmove', function (event) {
      if (!state.pointer || !event.touches || !event.touches.length) return;
      var touch = event.touches[0];
      if (Math.abs(touch.clientY - state.pointer.y) > 8 || Math.abs(touch.clientX - state.pointer.x) > 8) {
        state.pointer.moved = true;
        endHold(false);
      }
    }, { passive: true });

    on(el.stage, 'touchend', function (event) {
      if (!state.inside || state.finaleOpen || state.paused) return;
      if (state.storyActive || window.SanctuaryMist.isActive()) {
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
      }
    }, { passive: true });

    on(el.stage, 'mousedown', function (event) {
      if (!state.inside || state.finaleOpen || state.paused || state.storyActive) return;
      state.pointer = { x: event.clientX, y: event.clientY, at: nowMs(), moved: false };
      beginHold();
    });

    on(el.stage, 'mouseup', function (event) {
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

    on(el.finaleTimer, 'dblclick', unlockDoor);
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
    on(el.finaleTimer, 'touchend', doorDoubleTap, { passive: true });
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

    on(document, 'pointerdown', function () {
      window.SanctuaryAudio.unlock();
    }, { once: true, passive: true });

    on(document, 'keydown', function (event) {
      if (event.key === 'Enter' && !state.inside && !state.locked && el.entry && !el.entry.hidden) enter();
      if (event.key === 'ArrowDown' && state.inside && !state.finaleOpen && !state.paused) nextFrame();
      if (event.key === 'ArrowUp' && state.inside && !state.finaleOpen && !state.paused) previousFrame();
      if (event.key === 'Escape') closeLightbox();
    });

  }

  function beginHold() {
    endHold(false);
    state.holdStart = 0;
    state.holdTimer = window.setTimeout(function () {
      if (!state.pointer || state.pointer.moved) return;
      state.held = true;
      state.holdStart = nowMs();
      window.SanctuaryPlayer.setRate(0.45);
      window.SanctuaryAudio.setHold(true);
      if (el.stage) el.stage.classList.add('is-held');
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
    window.SanctuaryAudio.setHold(false);
    if (el.stage) el.stage.classList.remove('is-held');
    if (el.stageReticle) el.stageReticle.classList.remove('is-holding');
    if (record && duration >= 1000) {
      state.holds += 1;
      track('hold', { frame: state.index + 1, ms: duration });
    }
    return true;
  }

  /* ---------------------------------------------------------------- finale */

  function endSession(silent) {
    if (!state.session) return;
    var dwell = state.dwell.slice();
    dwell.push(Math.max(0, nowMs() - state.frameStartedAt));
    var average = dwell.length ? dwell.reduce(function (a, b) { return a + b; }, 0) / dwell.length : 0;
    var kind = 'even';
    if (state.holds >= 2 || average > 6500) kind = 'held';
    else if (state.quickSwipes >= 2 || average < 2400) kind = 'quick';
    state.kind = kind;
    state.completedAt = new Date();
    state.inside = false;
    state.finaleOpen = true;
    state.paused = false;
    applyPausedState();
    stopPresence();

    window.SanctuaryPlayer.pause();
    window.SanctuaryAudio.stop();
    state.depth = 1;
    if (window.SanctuaryMist.isActive()) window.SanctuaryMist.stop();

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

  function openFinale() {
    if (!el.finale) return;
    pauseActiveVideo();
    stopPresence();
    el.finale.hidden = false;
    renderLanguage();
    updateLockText();
    startLockTicker();
    if (el.finaleDoorBlock) el.finaleDoorBlock.hidden = !state.locked;
    if (el.restartBtn) el.restartBtn.hidden = state.locked;
    setFinaleNote(state.gift ? 'giftNote' : '');
  }

  function pauseActiveVideo() {
    try {
      var active = window.SanctuaryPlayer && typeof window.SanctuaryPlayer.active === 'function'
        ? window.SanctuaryPlayer.active()
        : null;
      if (active && typeof active.pause === 'function') active.pause();
    } catch (_) {}
    try {
      window.SanctuaryPlayer.pause();
    } catch (_) {}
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
      if (el.finaleTimer) el.finaleTimer.textContent = formatClock(remaining);
      if (el.lockTime) el.lockTime.textContent = formatClock(remaining);
      if (el.restartBtn) el.restartBtn.hidden = true;
      if (el.finaleDoorBlock) el.finaleDoorBlock.hidden = false;
    } else {
      if (el.finaleTimer) el.finaleTimer.textContent = '00:00:00';
      if (el.restartBtn) el.restartBtn.hidden = false;
      if (el.finaleDoorBlock) el.finaleDoorBlock.hidden = true;
    }
  }

  function unlockDoor() {
    window.clearInterval(state.lockTimer);
    storageRemove(LOCK_KEY);
    state.locked = false;
    state.lockUntil = 0;
    if (el.entryLock) el.entryLock.hidden = true;
    if (el.entryHead) el.entryHead.hidden = false;
    if (el.entryPortal) el.entryPortal.hidden = false;
    if (el.restartBtn) el.restartBtn.hidden = false;
    if (el.finaleDoorBlock) el.finaleDoorBlock.hidden = true;
    if (el.finaleTimer) el.finaleTimer.textContent = '00:00:00';
    if (state.finaleOpen) {
      state.finaleOpen = false;
      state.inside = false;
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
    if (el.installSheet) el.installSheet.hidden = true;
    updateInstallVisibility();
    startPresence();
    setFinaleNote('openNow');
    renderLanguage();
    track('door_open', {});
  }

  function lockEntry() {
    if (!state.locked) return;
    if (el.entryHead) el.entryHead.hidden = true;
    if (el.entryPortal) el.entryPortal.hidden = true;
    if (el.iosSheet) el.iosSheet.hidden = true;
    if (el.installSheet) el.installSheet.hidden = true;
    if (el.installBtn) el.installBtn.hidden = true;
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
    if (el.finale) el.finale.hidden = true;
    if (el.lightbox) el.lightbox.hidden = true;
    state.finaleOpen = false;
    state.locked = false;
    state.lockUntil = 0;
    state.index = 0;
    state.inside = true;
    state.dwell = [];
    state.holds = 0;
    state.quickSwipes = 0;
    state.mistDone = false;
    state.completedAt = null;
    state.kind = 'even';
    state.paused = false;
    applyPausedState();
    stopPresence();
    var clips = buildSession();
    if (!clips.length) return;
    state.session = { clips: clips };
    state.frameStartedAt = nowMs();
    if (el.stage) el.stage.classList.remove('is-story-active');
    applyDepth(1);
    window.SanctuaryPlayer.init();
    window.SanctuaryPlayer.warm(clips[0]);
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
    var horizon = Math.round(h * 0.56);

    var sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#F4F0E7');
    sky.addColorStop(0.62, '#ECE7DC');
    sky.addColorStop(1, '#E2DCCF');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizon);

    var glow = ctx.createRadialGradient(w * 0.63, h * 0.37, 0, w * 0.63, h * 0.37, w * 0.56);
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

    drawCardFir(ctx, w * 0.10, horizon + h * 0.002, h * 0.075, w * 0.040, '#AFB8AC', 0.5);
    drawCardFir(ctx, w * 0.18, horizon + h * 0.002, h * 0.096, w * 0.048, '#AFB8AC', 0.47);
    drawCardFir(ctx, w * 0.27, horizon + h * 0.002, h * 0.068, w * 0.036, '#AFB8AC', 0.42);
    drawCardFir(ctx, w * 0.82, horizon + h * 0.002, h * 0.082, w * 0.042, '#AFB8AC', 0.45);
    drawCardFir(ctx, w * 0.91, horizon + h * 0.002, h * 0.094, w * 0.046, '#AFB8AC', 0.42);

    cardFog(ctx, w * 0.36, horizon - h * 0.006, w * 0.44, h * 0.028, 0.5);
    cardFog(ctx, w * 0.72, horizon - h * 0.002, w * 0.40, h * 0.026, 0.44);

    ctx.save();
    ctx.translate(w * 0.655, horizon + h * 0.012);
    ctx.scale(1, -1);
    drawCardFir(ctx, 0, 0, h * 0.25, w * 0.064, '#5F6D64', 0.18);
    ctx.restore();

    var sunPath = ctx.createLinearGradient(w * 0.46, 0, w * 0.80, 0);
    sunPath.addColorStop(0, 'rgba(255,247,226,0)');
    sunPath.addColorStop(0.5, 'rgba(255,247,226,0.34)');
    sunPath.addColorStop(1, 'rgba(255,247,226,0)');
    ctx.fillStyle = sunPath;
    ctx.fillRect(w * 0.46, horizon, w * 0.34, h - horizon);

    for (var r = 0; r < 18; r += 1) {
      var ratio = r / 17;
      var lineY = horizon + h * (0.018 + ratio * 0.32);
      var lineHalf = w * (0.10 + ratio * 0.28);
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,255,250,' + (0.18 - ratio * 0.08).toFixed(3) + ')';
      ctx.lineWidth = r < 9 ? 1.4 : 1;
      ctx.moveTo(w * 0.64 - lineHalf, lineY);
      ctx.lineTo(w * 0.64 + lineHalf, lineY);
      ctx.stroke();
    }

    drawCardFir(ctx, w * 0.37, horizon + h * 0.004, h * 0.132, w * 0.058, '#8D9B8E', 0.62);
    drawCardFir(ctx, w * 0.48, horizon + h * 0.004, h * 0.170, w * 0.068, '#8D9B8E', 0.58);
    drawCardFir(ctx, w * 0.56, horizon + h * 0.004, h * 0.122, w * 0.054, '#8D9B8E', 0.5);
    drawCardFir(ctx, w * 0.77, horizon + h * 0.004, h * 0.112, w * 0.050, '#8D9B8E', 0.5);

    cardFog(ctx, w * 0.50, horizon + h * 0.014, w * 0.52, h * 0.022, 0.36);

    drawCardFir(ctx, w * 0.655, horizon + h * 0.016, h * 0.295, w * 0.079, '#5F6D64', 0.88);
    drawCardFir(ctx, w * 0.605, horizon + h * 0.014, h * 0.205, w * 0.055, '#5F6D64', 0.7);

    cardFog(ctx, w * 0.22, horizon + h * 0.055, w * 0.32, h * 0.018, 0.24);
    cardFog(ctx, w * 0.80, horizon + h * 0.075, w * 0.30, h * 0.016, 0.2);

    state.cardUrl = canvas.toDataURL('image/png');
  }

  function openLightbox() {
    if (!state.cardUrl) drawArtifactCard();
    if (!state.cardUrl || !el.lightbox) return;
    if (el.lightboxImage) el.lightboxImage.src = state.cardUrl;
    if (el.lightboxSave) {
      el.lightboxSave.href = state.cardUrl;
      el.lightboxSave.download = 'yoursanctuary-dawn-030.png';
    }
    el.lightbox.hidden = false;
  }

  function closeLightbox() {
    if (el.lightbox) el.lightbox.hidden = true;
  }

  function giveGift() {
    var url = location.origin + location.pathname + '?gift=1';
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

  function requestFullscreen() {
    try {
      if (isStandalone()) return;
      if (document.fullscreenElement || document.webkitFullscreenElement) return;
      var root = document.documentElement;
      if (!root) return;
      var ask = root.requestFullscreen || root.webkitRequestFullscreen;
      if (typeof ask !== 'function') return;
      var result = ask.call(root, { navigationUI: 'hide' });
      if (result && typeof result.catch === 'function') result.catch(noop);
    } catch (_) {}
  }

  function enter() {
    if (state.locked || state.inside) return;
    window.SanctuaryAudio.unlock();
    requestFullscreen();
    if (el.iosSheet) el.iosSheet.hidden = true;
    if (el.installSheet) el.installSheet.hidden = true;
    if (!startSession()) {
      // No catalog: keep the entrance usable instead of a black screen.
      state.inside = false;
      if (el.entry) el.entry.hidden = false;
      return;
    }
    pulse(4);
    track('enter', {});
  }

  function bindTapPair(node, onSingle, onDouble) {
    if (!node) return;
    var lastAt = 0;
    var lastTouchAt = 0;
    var singleTimer = 0;

    function clearSingle() {
      if (!singleTimer) return;
      window.clearTimeout(singleTimer);
      singleTimer = 0;
    }

    function register(source, at) {
      if (source === 'click' && at - lastTouchAt < 800) return;
      if (source === 'touch') lastTouchAt = at;
      var isDouble = lastAt > 0 && at - lastAt > 40 && at - lastAt < TAP_WINDOW_MS;
      if (isDouble) {
        lastAt = 0;
        clearSingle();
        if (onDouble) onDouble(at);
        return;
      }
      lastAt = at;
      if (!onSingle) return;
      clearSingle();
      singleTimer = window.setTimeout(function () {
        singleTimer = 0;
        lastAt = 0;
        onSingle(at);
      }, TAP_WINDOW_MS);
    }

    on(node, 'touchend', function (event) {
      if (event.touches && event.touches.length) return;
      register('touch', nowMs());
    }, { passive: true });
    on(node, 'click', function () {
      register('click', nowMs());
    });
  }

  function bindEntry() {
    on(el.enterBtn, 'touchend', function () {
      window.SanctuaryAudio.unlock();
    }, { passive: true });
    on(el.enterBtn, 'click', function () {
      window.SanctuaryAudio.unlock();
    });

    bindTapPair(el.enterBtn, function () {
      if (state.locked || state.inside) return;
      enter();
    }, function () {
      if (state.locked || state.inside) return;
      switchDatabase();
    });

    bindTapPair(el.entryFooter, null, function () {
      if (state.locked || state.inside) return;
      switchDatabase();
    });

    on(el.lang, 'click', function (event) {
      var button = event.target.closest ? event.target.closest('[data-lang]') : null;
      if (!button) return;
      var lang = button.getAttribute('data-lang');
      applyLanguage(lang, true);
      if (el.lang) {
        Array.prototype.forEach.call(el.lang.querySelectorAll('[data-lang]'), function (node) {
          var active = node.getAttribute('data-lang') === state.lang;
          node.classList.toggle('is-active', active);
          node.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      }
      track('language', { lang: state.lang });
    });
  }

  /* -------------------------------------------------------------------- pwa */

  function installKind() {
    try {
      var ua = navigator.userAgent || '';
      if (/yabrowser/i.test(ua)) return 'Yandex';
      if (isIos()) return 'Ios';
      if (/android/i.test(ua)) return 'Android';
    } catch (_) {}
    return 'Default';
  }

  function renderInstallCopy(kind) {
    var pack = I18N[state.lang] || I18N.en;
    var key = 'install' + (kind || 'Default') + 'Step';
    if (!pack[key]) key = 'installDefaultStep';
    if (el.installSheetTitle) el.installSheetTitle.textContent = pack.installTitle;
    if (el.installSheetStep) el.installSheetStep.textContent = pack[key];
    if (el.installSheetClose) el.installSheetClose.textContent = pack.installClose;
  }

  function updateInstallVisibility() {
    if (!el.installBtn) return;
    var standalone = isStandalone() || document.body.classList.contains('is-standalone');
    var show = !standalone && !state.locked && !state.inside && !state.finaleOpen;
    el.installBtn.hidden = !show;
    if (!show && el.installSheet) el.installSheet.hidden = true;
  }

  function showInstallSheet() {
    state.installKind = installKind();
    renderInstallCopy(state.installKind);
    if (el.installSheet) el.installSheet.hidden = false;
  }

  function hideInstallSheet() {
    if (el.installSheet) el.installSheet.hidden = true;
  }

  function promptInstall() {
    var prompt = state.installPrompt;
    if (prompt && typeof prompt.prompt === 'function') {
      state.installPrompt = null;
      try {
        prompt.prompt();
      } catch (_) {
        showInstallSheet();
        return;
      }
      var choice = prompt.userChoice;
      if (choice && typeof choice.then === 'function') {
        choice.then(function () {
          updateInstallVisibility();
        }).catch(noop);
      }
      track('pwa_prompt', {});
      return;
    }
    if (el.installSheet && !el.installSheet.hidden) {
      hideInstallSheet();
      return;
    }
    showInstallSheet();
    track('pwa_install_hint', { kind: state.installKind });
  }

  function bindInstall() {
    var standalone = isStandalone();
    document.body.classList.toggle('is-standalone', standalone);
    updateInstallVisibility();
    renderInstallCopy(installKind());

    on(window, 'beforeinstallprompt', function (event) {
      if (event && event.preventDefault) event.preventDefault();
      state.installPrompt = event;
      updateInstallVisibility();
    });

    on(window, 'appinstalled', function () {
      state.installPrompt = null;
      if (el.installed) el.installed.hidden = false;
      document.body.classList.add('is-standalone');
      updateInstallVisibility();
      track('pwa_installed', {});
    });

    on(el.installBtn, 'click', function (event) {
      if (event && event.stopPropagation) event.stopPropagation();
      promptInstall();
    });

    on(el.installSheetClose, 'click', hideInstallSheet);

    on(el.installedBtn, 'click', function () {
      if (el.installed) el.installed.hidden = true;
      if (!state.inside && !state.locked) enter();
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
        navigator.serviceWorker.register('./sw.js?v=26').catch(noop);
      }, 2000);
    }, { once: true });
  }

  /* ------------------------------------------------------------------- boot */

  function cacheElements() {
    el.stage = byId('stage');
    el.entry = byId('entry');
    el.entryHead = byId('entryHead');
    el.entryPortal = byId('entryPortal');
    el.entryTitle = byId('entryTitle');
    el.entrySubtitle = byId('entrySubtitle');
    el.entryPrompt = byId('entryPrompt');
    el.entryFooter = byId('entryFooter');
    el.entryNote = byId('entryNote');
    el.enterBtn = byId('enterBtn');
    el.iosSheet = byId('iosSheet');
    el.iosSheetTitle = byId('iosSheetTitle');
    el.iosSheetStep = byId('iosSheetStep');
    el.iosBrowserLink = byId('iosBrowserLink');
    el.installBtn = byId('installBtn');
    el.installSheet = byId('installSheet');
    el.installSheetTitle = byId('installSheetTitle');
    el.installSheetStep = byId('installSheetStep');
    el.installSheetClose = byId('installSheetClose');
    el.lang = byId('lang');
    el.stageCounter = byId('stageCounter');
    el.stageArchetype = byId('stageArchetype');
    el.stageSceneMeta = byId('stageSceneMeta');
    el.stageProgress = byId('stageProgress');
    el.stageAudioBtn = byId('stageAudioBtn');
    el.stageAudioLabel = byId('stageAudioLabel');
    el.eqBars = byId('eqBars');
    el.stageHoldHint = byId('stageHoldHint');
    el.stageReticle = byId('stageReticle');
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
    el.finaleDoorBlock = byId('finaleDoorBlock');
    el.finaleDoorLabel = byId('finaleDoorLabel');
    el.finaleTimer = byId('finaleTimer');
    el.finaleNote = byId('finaleNote');
    el.cardButton = byId('cardButton');
    el.cardCanvas = byId('cardCanvas');
    el.giftBtn = byId('giftBtn');
    el.restartBtn = byId('restartBtn');
    el.lightbox = byId('lightbox');
    el.lightboxImage = byId('lightboxImage');
    el.lightboxSave = byId('lightboxSave');
    el.lightboxGift = byId('lightboxGift');
    el.lightboxClose = byId('lightboxClose');
    el.installed = byId('installed');
    el.installedTitle = byId('installedTitle');
    el.installedSub = byId('installedSub');
    el.installedBtn = byId('installedBtn');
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

    var dbParam = readDbParam();
    state.db = dbParam || readDb();
    if (dbParam) storageSet(DB_KEY, dbParam);
    if (state.db === 'pexels' && !pexelsAvailable()) state.db = 'v1';

    applyLanguage(readLanguage(), false);

    state.lockUntil = readLock();
    if (!state.gift && state.lockUntil > nowMs()) {
      state.locked = true;
    } else {
      state.locked = false;
      if (state.lockUntil && state.lockUntil <= nowMs()) storageRemove(LOCK_KEY);
    }

    window.SanctuaryPlayer.init();
    window.SanctuaryMist.init({});
    bindEntry();
    bindGestures();
    bindInstall();
    attachAnalytics();
    attachServiceWorker();

    buildStageProgress(sceneTotal());
    renderLanguage();
    startPresence();
    on(document, 'visibilitychange', function () {
      if (document.hidden) {
        stopPresence();
        return;
      }
      if (!state.inside && !state.finaleOpen) startPresence();
    });

    if (state.locked) {
      lockEntry();
    } else {
      if (el.entryLock) el.entryLock.hidden = true;
      if (el.entryHead) el.entryHead.hidden = false;
      if (el.entryPortal) el.entryPortal.hidden = false;
      var first = buildSession();
      if (first.length) {
        state.session = { clips: first };
        window.SanctuaryPlayer.warm(first[0]);
        updateStageHud(0, first[0]);
      }
    }

    track('boot', { lang: state.lang, db: state.db, gift: state.gift, locked: state.locked });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
