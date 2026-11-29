/* Yoursanctuary — application shell. */
(function () {
  'use strict';

  var LOCK_MS = 2 * 60 * 60 * 1000;
  var LOCK_KEY = 'sanctuary.door.until';
  var LANG_KEY = 'sanctuary.lang';
  var DB_KEY = 'sanctuary.db';
  var HOLD_DELAY_MS = 250;
  var SWIPE_MIN = 42;
  var ENTRY_SWIPE = -45;
  var TAP_WINDOW_MS = 420;
  var MIST_CLEAR = 65;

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
    seed: 0,
    cardUrl: '',
    lockTimer: 0,
    tapTimer: 0,
    lastTapAt: 0,
    footerTapAt: 0,
    depth: 1,
    switchFlashTimer: 0,
    lastCyclePulse: 0,
    finaleNoteKey: ''
  };

  var I18N = {
    en: {
      lang: 'English',
      brand: 'YOURSANCTUARY',
      subtitle: 'A JOURNEY BACK TO YOURSELF',
      meta: 'INNER LANDSCAPES • CYCLE I',
      prompt: 'TOUCH TO ENTER THE SANCTUARY',
      swipe: '↑ SWIPE ↑',
      portalLabel: 'Touch to enter the sanctuary',
      archetype: 'THE GREAT MOTHER ARCHETYPE',
      install: 'Install the app',
      installHint: 'Full screen, no browser bars, one tap from the home screen.',
      iosTitle: 'Add Yoursanctuary to the home screen',
      iosStep: 'In Safari, tap Share, then “Add to Home Screen”, then “Add”.',
      iosOpen: 'Open in the browser',
      presence: 'quiet presences today',
      doorKicker: 'The door is closed',
      doorLine: 'Stay with what remains. It is enough.',
      timerNote: 'The space opens again in two hours.',
      artNote: 'A quiet imprint of this session, with its own archive number.',
      gift: 'Give silence',
      restart: 'Enter again',
      giftLine: 'Someone passed you 3 minutes of silence.',
      giftNote: 'The door is open. The gift is already yours.',
      cardNote: 'Tap the card to save it.',
      save: 'Save the card',
      lockKicker: 'The space is resting',
      lockHint: 'It will open by itself. Or swipe right to enter now.',
      openNow: 'The door is open.',
      installedTitle: 'Your personal space is installed',
      installedSub: 'Open the app to watch in full screen.',
      installedBtn: 'Open the sanctuary',
      closed: 'The sanctuary is temporarily closed',
      giftShare: 'Three minutes of silence, from Yoursanctuary.',
      responses: [
        'You stayed. That is the whole practice.',
        'The hurry left first. You stayed after it.',
        'Nothing had to happen. You were here.'
      ],
      responseKinds: ['held', 'quick', 'even']
    },
    ru: {
      lang: 'Русский',
      brand: 'YOURSANCTUARY',
      subtitle: 'ПУТЕШЕСТВИЕ ОБРАТНО К СЕБЕ',
      meta: 'ВНУТРЕННИЕ ЛАНДШАФТЫ • ЦИКЛ I',
      prompt: 'КОСНИТЕСЬ, ЧТОБЫ ВОЙТИ В ПРОСТРАНСТВО',
      swipe: '↑ СВАЙП ↑',
      portalLabel: 'Коснитесь, чтобы войти в пространство',
      archetype: 'АРХЕТИП ВЕЛИКОЙ МАТЕРИ',
      install: 'Установить приложение',
      installHint: 'Во весь экран, без панелей браузера, одно касание с домашнего экрана.',
      iosTitle: 'Добавить Yoursanctuary на домашний экран',
      iosStep: 'В Safari нажмите «Поделиться», затем «На экран «Домой»», затем «Добавить».',
      iosOpen: 'Открыть в браузере',
      presence: 'тихих присутствий сегодня',
      doorKicker: 'Дверь закрыта',
      doorLine: 'Побудь с тем, что осталось. Этого достаточно.',
      timerNote: 'Пространство откроется снова через два часа.',
      artNote: 'Тихий отпечаток этой сессии со своим номером архива.',
      gift: 'Подарить тишину',
      restart: 'Войти снова',
      giftLine: 'Тебе передали 3 минуты тишины.',
      giftNote: 'Дверь открыта. Подарок уже твой.',
      cardNote: 'Коснитесь карточки, чтобы сохранить.',
      save: 'Сохранить карточку',
      lockKicker: 'Пространство отдыхает',
      lockHint: 'Оно откроется само. Или свайпните вправо, чтобы войти сейчас.',
      openNow: 'Дверь открыта.',
      installedTitle: 'Твоё личное пространство установлено',
      installedSub: 'Откройте приложение, чтобы смотреть во весь экран.',
      installedBtn: 'Открыть пространство',
      closed: 'Пространство временно закрыто',
      giftShare: 'Три минуты тишины — от Yoursanctuary.',
      responses: [
        'Ты остался. В этом и есть вся практика.',
        'Спешка ушла первой. Ты остался после неё.',
        'Ничего не должно было случиться. Ты был здесь.'
      ],
      responseKinds: ['held', 'quick', 'even']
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

  function formatCount(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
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
    if (el.entryMeta) el.entryMeta.textContent = pack.meta;
    if (el.entryPrompt) el.entryPrompt.textContent = pack.prompt;
    if (el.entrySwipeHint) {
      el.entrySwipeHint.textContent = pack.swipe;
      el.entrySwipeHint.setAttribute('aria-label', pack.swipe);
    }
    if (el.enterBtn) el.enterBtn.setAttribute('aria-label', pack.portalLabel);
    if (el.installBtn) el.installBtn.textContent = isIos() ? (state.lang === 'ru' ? 'Добавить на экран' : 'Add to the home screen') : pack.install;
    if (el.installHint) el.installHint.textContent = pack.installHint;
    if (el.iosSheetTitle) el.iosSheetTitle.textContent = pack.iosTitle;
    if (el.iosSheetStep) el.iosSheetStep.textContent = pack.iosStep;
    if (el.iosBrowserLink) el.iosBrowserLink.textContent = pack.iosOpen;
    if (el.entryNote) {
      el.entryNote.textContent = state.gift ? pack.giftLine : '';
      el.entryNote.hidden = !state.gift;
    }
    if (el.presenceLabel) el.presenceLabel.textContent = pack.presence;
    if (el.finaleKicker) el.finaleKicker.textContent = pack.doorKicker;
    if (el.timerNote) el.timerNote.textContent = pack.timerNote;
    if (el.finaleArtNote) el.finaleArtNote.textContent = pack.artNote;
    if (el.giftBtn) el.giftBtn.textContent = pack.gift;
    if (el.restartBtn) el.restartBtn.textContent = pack.restart;
    if (el.cardButton) el.cardButton.setAttribute('aria-label', state.lang === 'ru' ? 'Открыть карточку сессии' : 'Open the session card');
    if (el.lightboxSave) el.lightboxSave.textContent = pack.save;
    if (el.installedTitle) el.installedTitle.textContent = pack.installedTitle;
    if (el.installedSub) el.installedSub.textContent = pack.installedSub;
    if (el.installedBtn) el.installedBtn.textContent = pack.installedBtn;
    if (el.finaleNote) {
      if (state.finaleNoteKey) el.finaleNote.textContent = t(state.finaleNoteKey);
    }
    if (el.finaleLine) el.finaleLine.textContent = state.responseText || pack.doorLine;
    if (el.lockKicker) el.lockKicker.textContent = pack.lockKicker;
    if (el.lockHint) el.lockHint.textContent = pack.lockHint;
    if (state.session && !state.finaleOpen) updateCaption(state.session.clips[state.index]);
    renderEntryFooter();
    updateLockText();
    renderCard();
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

  function renderEntryFooter() {
    if (!el.entryFooter) return;
    var pack = I18N[state.lang] || I18N.en;
    var total = String(sceneTotal());
    var database = state.db === 'pexels' ? 'PEXELS' : 'V1';
    while (total.length < 3) total = '0' + total;
    el.entryFooter.textContent = pack.archetype + ' • ' + database + ' • 01 / ' + total;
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
    renderEntryFooter();
    flashPortal();
    pulse([5, 60, 5]);
    if (clips.length) window.SanctuaryPlayer.warm(clips[0]);
    track('db_switch', { db: state.db });
  }

  /* ------------------------------------------------------------- presence */

  function renderPresence() {
    var day = Math.floor(nowMs() / 86400000);
    var base = 1180 + ((day * 137) % 620);
    var hour = new Date().getHours();
    var value = base + Math.floor(hour * 4.2);
    if (el.presenceCount) el.presenceCount.textContent = formatCount(value);
    if (el.presenceLabel) el.presenceLabel.textContent = t('presence');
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
    state.seed = Math.floor(Math.random() * 90000) + 1000;
    state.responseText = '';
    state.frameStartedAt = nowMs();

    document.body.classList.add('is-inside');
    if (el.entry) {
      el.entry.classList.add('is-leaving');
      window.setTimeout(function () {
        if (el.entry) el.entry.hidden = true;
      }, 880);
    }
    if (el.presence) el.presence.style.opacity = '0';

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
    window.SanctuaryAudio.play(clip.soundCategory, clip.trackId);

    state.storyActive = false;
    if (el.stage) el.stage.classList.remove('is-story-active');

    if (mistNow) {
      hideCaption();
      startMist();
    } else {
      updateCaption(clip);
    }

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
    if (state.storyActive) return;
    if (!state.session) return;
    if (state.index >= state.session.clips.length - 1) {
      endSession();
      return;
    }
    showFrame(state.index + 1, options);
  }

  function previousFrame() {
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
      if (!state.inside || state.finaleOpen || state.storyActive || window.SanctuaryMist.isActive()) return;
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
      if (!state.inside || state.finaleOpen) return;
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
      if (!state.inside || state.finaleOpen || state.storyActive) return;
      state.pointer = { x: event.clientX, y: event.clientY, at: nowMs(), moved: false };
      beginHold();
    });

    on(el.stage, 'mouseup', function (event) {
      if (!state.inside || state.finaleOpen || !state.pointer) return;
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
      if (!state.inside || state.finaleOpen || state.storyActive) return;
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

    on(el.restartBtn, 'click', function () {
      restartSession();
    });

    on(el.timerDigits, 'dblclick', unlockDoor);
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
    on(el.timerDigits, 'touchend', doorDoubleTap, { passive: true });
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
      if (event.key === 'ArrowDown' && state.inside && !state.finaleOpen) nextFrame();
      if (event.key === 'ArrowUp' && state.inside && !state.finaleOpen) previousFrame();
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
    if (record && duration >= 1000) {
      state.holds += 1;
      track('hold', { frame: state.index + 1, ms: duration });
    }
    return true;
  }

  /* ---------------------------------------------------------------- finale */

  function endSession(silent) {
    if (!state.session) return;
    var total = state.session.clips.length;
    var dwell = state.dwell.slice();
    dwell.push(Math.max(0, nowMs() - state.frameStartedAt));
    var average = dwell.length ? dwell.reduce(function (a, b) { return a + b; }, 0) / dwell.length : 0;
    var kind = 'even';
    if (state.holds >= 2 || average > 6500) kind = 'held';
    else if (state.quickSwipes >= 2 || average < 2400) kind = 'quick';
    state.kind = kind;
    state.responseText = t('responses')[I18N[state.lang].responseKinds.indexOf(kind)];
    state.inside = false;
    state.finaleOpen = true;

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
      showFinale();
      cyclePulse();
      track('session_end', { seconds: Math.round(dwell.reduce(function (a, b) { return a + b; }, 0) / 1000), kind: kind });
    }
  }

  function setFinaleNote(key) {
    state.finaleNoteKey = key || '';
    if (el.finaleNote) el.finaleNote.textContent = state.finaleNoteKey ? t(state.finaleNoteKey) : '';
  }

  function showFinale() {
    if (!el.finale) return;
    el.finale.hidden = false;
    renderCard();
    updateLockText();
    startLockTicker();
    if (el.finaleTime) el.finaleTime.hidden = !state.locked;
    if (el.restartBtn) el.restartBtn.hidden = state.locked;
    setFinaleNote(state.gift ? 'giftNote' : 'cardNote');
    if (el.finaleKicker) el.finaleKicker.textContent = t('doorKicker');
    if (el.finaleLine) el.finaleLine.textContent = state.responseText;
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
      if (el.timerDigits) el.timerDigits.textContent = formatClock(remaining);
      if (el.lockTime) el.lockTime.textContent = formatClock(remaining);
      if (el.restartBtn) el.restartBtn.hidden = true;
    } else {
      if (el.timerDigits) el.timerDigits.textContent = '0:00:00';
      if (el.restartBtn) el.restartBtn.hidden = false;
      if (el.timerNote) el.timerNote.textContent = state.gift ? t('giftNote') : t('openNow');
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
    if (el.finaleTime) el.finaleTime.hidden = true;
    if (el.timerNote) el.timerNote.textContent = state.gift ? t('giftNote') : t('openNow');
    setFinaleNote('openNow');
    renderLanguage();
    track('door_open', {});
  }

  function lockEntry() {
    if (!state.locked) return;
    if (el.entryHead) el.entryHead.hidden = true;
    if (el.entryPortal) el.entryPortal.hidden = true;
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
    state.responseText = '';
    state.seed = Math.floor(Math.random() * 90000) + 1000;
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

  function cardNumber() {
    var a = 100 + (state.seed % 900);
    var b = 10 + ((Math.floor(state.seed / 7)) % 90);
    return 'P' + a + '-' + pad(b);
  }

  function renderCard() {
    var canvas = el.sessionCard;
    if (!canvas || !state.session) return;
    var w = canvas.width;
    var h = canvas.height;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var kind = state.kind || 'even';
    var warm = kind === 'held' ? 0.16 : (kind === 'quick' ? 0.06 : 0.11);

    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#101012');
    bg.addColorStop(0.55, '#0a0a0c');
    bg.addColorStop(1, '#060608');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    var glow = ctx.createRadialGradient(w * 0.5, h * 0.33, 0, w * 0.5, h * 0.33, w * 0.6);
    glow.addColorStop(0, 'rgba(214,199,178,' + warm + ')');
    glow.addColorStop(1, 'rgba(214,199,178,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    var horizon = h * (0.5 + (state.seed % 12) * 0.008);
    for (var i = 0; i < 4; i += 1) {
      var y = horizon + i * h * 0.055;
      ctx.beginPath();
      for (var x = 0; x <= w; x += 8) {
        var norm = x / w;
        var line = y
          + Math.sin(norm * 3.4 + i * 1.2 + state.seed * 0.0001) * h * 0.02
          + Math.sin(norm * 8.1 + i * 2.1) * h * 0.006;
        if (x === 0) ctx.moveTo(0, line);
        else ctx.lineTo(x, line);
      }
      ctx.strokeStyle = 'rgba(214,199,178,' + (0.05 + i * 0.028).toFixed(3) + ')';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.strokeStyle = 'rgba(201,169,110,0.55)';
    ctx.lineWidth = 1.2;
    ctx.arc(w * 0.5, h * 0.315, w * 0.145, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.fillStyle = 'rgba(245,245,240,0.7)';
    ctx.arc(w * 0.5, h * 0.315, 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    spacedText(ctx, 'YOURSANCTUARY', w * 0.1, h * 0.84, 4.2, 'rgba(245,245,240,0.62)', '300 13px "JetBrains Mono", monospace');

    var number = cardNumber();
    ctx.fillStyle = 'rgba(214,199,178,0.9)';
    ctx.font = '300 18px "JetBrains Mono", monospace';
    ctx.fillText('№ ' + number, w * 0.1, h * 0.895);

    var date = new Date();
    var dateText = state.lang === 'ru'
      ? date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' })
      : date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(245,245,240,0.34)';
    ctx.font = '300 12px "JetBrains Mono", monospace';
    ctx.fillText(dateText, w * 0.9, h * 0.895);

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(245,245,240,0.72)';
    ctx.font = 'italic 300 26px "Cormorant Garamond", Georgia, serif';
    var line = state.responseText || t('doorLine');
    wrapText(ctx, line, w * 0.5, h * 0.64, w * 0.72, 32);

    ctx.textAlign = 'left';
    state.cardUrl = canvas.toDataURL('image/png');
  }

  function spacedText(ctx, text, x, y, spacing, color, font) {
    ctx.font = font;
    ctx.fillStyle = color;
    var cursor = x;
    for (var i = 0; i < text.length; i += 1) {
      ctx.fillText(text.charAt(i), cursor, y);
      cursor += ctx.measureText(text.charAt(i)).width + spacing;
    }
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    var words = String(text || '').split(/\s+/);
    var line = '';
    var lines = [];
    for (var i = 0; i < words.length; i += 1) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    var start = y - ((lines.length - 1) * lineHeight) / 2;
    for (var j = 0; j < lines.length; j += 1) {
      ctx.fillText(lines[j], x, start + j * lineHeight);
    }
  }

  function openLightbox() {
    if (!state.cardUrl) renderCard();
    if (!state.cardUrl || !el.lightbox) return;
    if (el.lightboxImage) el.lightboxImage.src = state.cardUrl;
    if (el.lightboxSave) {
      el.lightboxSave.href = state.cardUrl;
      el.lightboxSave.download = 'yoursanctuary-' + cardNumber() + '.png';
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
    if (!startSession()) {
      // No catalog: keep the entrance usable instead of a black screen.
      state.inside = false;
      if (el.entry) el.entry.hidden = false;
      return;
    }
    pulse(4);
    track('enter', {});
  }

  function bindPointerTap(node, handler) {
    if (!node) return;
    var lastAt = 0;
    var lastX = 0;
    var lastY = 0;
    on(node, 'pointerup', function (event) {
      if (!event || event.button > 0) return;
      var at = nowMs();
      var x = Number(event.clientX) || 0;
      var y = Number(event.clientY) || 0;
      if (at - lastAt < 90 && Math.abs(x - lastX) < 14 && Math.abs(y - lastY) < 14) return;
      lastAt = at;
      lastX = x;
      lastY = y;
      handler(event, at);
    });
  }

  function bindEntry() {
    bindPointerTap(el.enterBtn, function (event, at) {
      if (state.locked || state.inside) return;
      window.SanctuaryAudio.unlock();
      if (state.tapTimer && at - state.lastTapAt <= TAP_WINDOW_MS) {
        window.clearTimeout(state.tapTimer);
        state.tapTimer = 0;
        state.lastTapAt = 0;
        switchDatabase();
        return;
      }
      state.lastTapAt = at;
      state.tapTimer = window.setTimeout(function () {
        state.tapTimer = 0;
        state.lastTapAt = 0;
        enter();
      }, TAP_WINDOW_MS);
    });

    bindPointerTap(el.entryFooter, function (event, at) {
      if (state.locked || state.inside) return;
      if (state.footerTapAt && at - state.footerTapAt <= TAP_WINDOW_MS) {
        state.footerTapAt = 0;
        if (state.tapTimer) {
          window.clearTimeout(state.tapTimer);
          state.tapTimer = 0;
          state.lastTapAt = 0;
        }
        switchDatabase();
        return;
      }
      state.footerTapAt = at;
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

  var deferredPrompt = null;

  function bindInstall() {
    var standalone = isStandalone();
    document.body.classList.toggle('is-standalone', standalone);

    if (!standalone && !state.locked) {
      if (el.installOffer) el.installOffer.hidden = false;
      if (!isIos() && !deferredPrompt) {
        if (el.installOffer) el.installOffer.hidden = true;
      }
    }

    on(window, 'beforeinstallprompt', function (event) {
      event.preventDefault();
      deferredPrompt = event;
      if (!isStandalone() && el.installOffer) el.installOffer.hidden = false;
      if (el.installHint) el.installHint.hidden = false;
    });

    on(el.installBtn, 'click', function () {
      if (isIos()) {
        if (el.iosSheet) {
          el.iosSheet.hidden = false;
          if (el.iosBrowserLink) el.iosBrowserLink.setAttribute('target', '_blank');
          if (el.iosBrowserLink) el.iosBrowserLink.setAttribute('rel', 'noopener');
        }
        return;
      }
      if (deferredPrompt) {
        deferredPrompt.prompt();
        var choice = deferredPrompt.userChoice;
        if (choice && choice.then) choice.then(function () { deferredPrompt = null; }).catch(noop);
        else deferredPrompt = null;
      }
    });

    on(el.iosBrowserLink, 'click', function (event) {
      if (event) event.preventDefault();
      if (el.iosSheet) el.iosSheet.hidden = true;
      window.open(location.href, '_blank', 'noopener');
    });

    on(window, 'appinstalled', function () {
      if (el.installed) el.installed.hidden = false;
      document.body.classList.add('is-standalone');
      track('pwa_installed', {});
    });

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
        navigator.serviceWorker.register('./sw.js?v=18').catch(noop);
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
    el.entryMeta = byId('entryMeta');
    el.entryPrompt = byId('entryPrompt');
    el.entrySwipeHint = byId('entrySwipeHint');
    el.entryFooter = byId('entryFooter');
    el.entryNote = byId('entryNote');
    el.enterBtn = byId('enterBtn');
    el.installOffer = byId('installOffer');
    el.installBtn = byId('installBtn');
    el.installHint = byId('installHint');
    el.iosSheet = byId('iosSheet');
    el.iosSheetTitle = byId('iosSheetTitle');
    el.iosSheetStep = byId('iosSheetStep');
    el.iosBrowserLink = byId('iosBrowserLink');
    el.lang = byId('lang');
    el.presence = byId('presence');
    el.presenceCount = byId('presenceCount');
    el.presenceLabel = byId('presenceLabel');
    el.caption = byId('caption');
    el.captionText = byId('captionText');
    el.finale = byId('finale');
    el.finaleKicker = byId('finaleKicker');
    el.finaleLine = byId('finaleLine');
    el.finaleTime = byId('finaleTime');
    el.timerDigits = byId('timerDigits');
    el.timerNote = byId('timerNote');
    el.finaleArtNote = byId('finaleArtNote');
    el.finaleNote = byId('finaleNote');
    el.cardButton = byId('cardButton');
    el.sessionCard = byId('sessionCard');
    el.giftBtn = byId('giftBtn');
    el.restartBtn = byId('restartBtn');
    el.lightbox = byId('lightbox');
    el.lightboxImage = byId('lightboxImage');
    el.lightboxSave = byId('lightboxSave');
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
    renderPresence();
    window.setInterval(renderPresence, 45000);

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

    renderLanguage();
    renderEntryFooter();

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
