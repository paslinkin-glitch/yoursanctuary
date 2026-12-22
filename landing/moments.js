(function () {
  'use strict';

  var API_BASE = 'https://telegram-review.yoursanctuary-growth.workers.dev';
  var MAX_BYTES = 20 * 1024 * 1024;
  var MAX_CAPTION = 120;
  var MIN_SECONDS = 5;
  var MAX_SECONDS = 30;
  var MAX_WIDTH = 720;
  var MAX_HEIGHT = 1280;
  var VIDEO_BITS_PER_SECOND = 2500000;
  var AUDIO_BITS_PER_SECOND = 96000;
  var DEVICE_STORAGE_KEY = 'sanctuary.moment.device';
  var TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
  var ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
  var busy = false;
  var pendingFile = null;
  var currentManageToken = '';
  var currentMoment = null;
  var elements = {};
  var lastFocus = null;

  function byId(id) { return document.getElementById(id); }
  function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function userError(message) { var error = new Error(message); error.userMessage = message; return error; }
  function messageFor(error) {
    return error && error.userMessage ? error.userMessage : 'Не удалось выполнить действие. Попробуйте ещё раз.';
  }

  function setStatus(element, text, isError) {
    if (!element) return;
    element.textContent = text || '';
    if (isError) element.classList.add('is-error');
    else element.classList.remove('is-error');
  }

  function visibleLayers() {
    return [elements.uploadLayer, elements.manageLayer, elements.viewerLayer].filter(function (layer) {
      return layer && !layer.hidden;
    });
  }

  function cleanQuery() {
    try {
      var url = new URL(window.location.href);
      var changed = false;
      if (url.searchParams.has('manage')) { url.searchParams.delete('manage'); changed = true; }
      if (url.searchParams.has('moment')) { url.searchParams.delete('moment'); changed = true; }
      if (/^#manage=/.test(url.hash || '')) { url.hash = ''; changed = true; }
      if (changed) window.history.replaceState(null, '', url.toString());
    } catch (_) {}
  }

  function openLayer(layer, focusTarget) {
    if (!layer) return;
    lastFocus = document.activeElement;
    layer.hidden = false;
    document.documentElement.classList.add('moment-modal-open');
    if (focusTarget && focusTarget.focus) {
      setTimeout(function () {
        try { focusTarget.focus(); } catch (_) {}
      }, 0);
    }
  }

  function clearHost(host) {
    if (!host) return;
    var video = host.querySelector('video');
    if (video) {
      try { video.pause(); } catch (_) {}
      video.removeAttribute('src');
      try { video.load(); } catch (_) {}
    }
    host.textContent = '';
  }

  function createVideo(host, id, src) {
    if (!host) return null;
    clearHost(host);
    var video = document.createElement('video');
    video.id = id;
    video.className = 'moment-video';
    video.controls = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'metadata';
    video.src = src;
    host.appendChild(video);
    return video;
  }

  function closeLayer(layer) {
    if (!layer) return;
    if (layer === elements.uploadLayer && busy) return;
    if (layer === elements.manageLayer) clearHost(elements.manageVideoHost);
    if (layer === elements.viewerLayer) clearHost(elements.viewerVideoHost);
    layer.hidden = true;
    if (!visibleLayers().length) document.documentElement.classList.remove('moment-modal-open');
    if (lastFocus && lastFocus.focus) {
      try { lastFocus.focus(); } catch (_) {}
    }
    lastFocus = null;
    cleanQuery();
  }

  function getDeviceId() {
    try {
      var existing = window.localStorage.getItem(DEVICE_STORAGE_KEY);
      if (existing) return existing;
      var value = window.crypto && window.crypto.randomUUID
        ? window.crypto.randomUUID()
        : 'device-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
      window.localStorage.setItem(DEVICE_STORAGE_KEY, value);
      return value;
    } catch (_) {
      return 'session-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    }
  }

  function extensionForName(name, type) {
    var lower = String(name || '').toLowerCase();
    if (/\.mp4$/.test(lower)) return 'mp4';
    if (/\.webm$/.test(lower)) return 'webm';
    return String(type || '').indexOf('mp4') !== -1 ? 'mp4' : 'webm';
  }

  function isAllowedFile(file) {
    var name = String(file.name || '').toLowerCase();
    var type = String(file.type || '').toLowerCase();
    if (/\.(mp4|webm)$/.test(name)) return true;
    return type === 'video/mp4' || type === 'video/webm' ||
      type.indexOf('video/mp4;') === 0 || type.indexOf('video/webm;') === 0;
  }

  function pickRecorderMime() {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
    var candidates = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for (var index = 0; index < candidates.length; index += 1) {
      if (MediaRecorder.isTypeSupported(candidates[index])) return candidates[index];
    }
    return '';
  }

  function canCompress() {
    return typeof MediaRecorder !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
      Boolean(pickRecorderMime());
  }

  function createAudioContext() {
    try {
      var Constructor = window.AudioContext || window.webkitAudioContext;
      if (!Constructor) return null;
      var context = new Constructor();
      if (context.state === 'suspended' && context.resume) {
        context.resume().catch(function () {});
      }
      return context;
    } catch (_) {
      return null;
    }
  }

  function closeAudioContext(context) {
    if (!context) return;
    try {
      if (context.state !== 'closed' && context.close) context.close().catch(function () {});
    } catch (_) {}
  }

  function inspectVideo(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      var timer = 0;
      var resolved = false;

      function cleanup() {
        try { video.pause(); } catch (_) {}
        video.removeAttribute('src');
        try { video.load(); } catch (_) {}
        try { URL.revokeObjectURL(url); } catch (_) {}
      }

      function fail(message) {
        if (resolved) return;
        resolved = true;
        if (timer) clearTimeout(timer);
        cleanup();
        reject(userError(message));
      }

      function finish(duration) {
        if (resolved) return;
        var width = video.videoWidth;
        var height = video.videoHeight;
        if (!width || !height) {
          fail('Не удалось определить размеры видео.');
          return;
        }
        resolved = true;
        if (timer) clearTimeout(timer);
        resolve({
          video: video,
          url: url,
          duration: duration,
          width: width,
          height: height,
          cleanup: cleanup
        });
      }

      function settleDuration() {
        if (resolved) return;
        if (isFinite(video.duration)) {
          finish(video.duration);
        }
      }

      timer = setTimeout(function () {
        fail('Не удалось прочитать видео. Попробуйте другой файл.');
      }, 12000);

      video.onloadedmetadata = function () {
        if (timer) clearTimeout(timer);
        var duration = video.duration;
        if (isFinite(duration)) {
          finish(duration);
          return;
        }
        try { video.currentTime = 1e101; } catch (_) {}
        video.ondurationchange = settleDuration;
        timer = setTimeout(function () {
          if (isFinite(video.duration)) finish(video.duration);
          else fail('Не удалось определить длительность видео.');
        }, 2500);
      };
      video.onerror = function () {
        fail('Не удалось прочитать видео. Попробуйте MP4 или WebM.');
      };
      video.src = url;
    });
  }

  function isCompliant(info) {
    if (info.width > MAX_WIDTH || info.height > MAX_HEIGHT) return false;
    if (info.height <= info.width) return false;
    return Math.abs(info.width / info.height - 9 / 16) <= 0.03;
  }

  function cropTarget(info) {
    var sourceWidth = info.width;
    var sourceHeight = info.height;
    var targetRatio = 9 / 16;
    var cropWidth;
    var cropHeight;
    if (sourceWidth / sourceHeight > targetRatio) {
      cropHeight = sourceHeight;
      cropWidth = sourceHeight * targetRatio;
    } else {
      cropWidth = sourceWidth;
      cropHeight = sourceWidth / targetRatio;
    }
    var sx = Math.max(0, (sourceWidth - cropWidth) / 2);
    var sy = Math.max(0, (sourceHeight - cropHeight) / 2);
    var outWidth = Math.min(MAX_WIDTH, Math.floor(cropWidth / 2) * 2);
    var outHeight = Math.floor((outWidth * 16 / 9) / 2) * 2;
    if (outWidth < 2 || outHeight < 2) throw userError('Не удалось подготовить видео.');
    return {
      sx: sx,
      sy: sy,
      cropWidth: cropWidth,
      cropHeight: cropHeight,
      outWidth: outWidth,
      outHeight: outHeight
    };
  }

  async function compressVideo(info, audioContext) {
    var target = cropTarget(info);
    var sourceVideo = info.video;
    var canvas = document.createElement('canvas');
    canvas.width = target.outWidth;
    canvas.height = target.outHeight;
    var context = canvas.getContext('2d');
    if (!context || typeof canvas.captureStream !== 'function') {
      throw userError('Этот браузер не умеет сжимать видео.');
    }
    var mime = pickRecorderMime();
    if (!mime) throw userError('Этот браузер не умеет сжимать видео.');
    var stream = canvas.captureStream(30);
    var audioNode = null;
    var audioDestination = null;
    var audioTrackAdded = false;

    if (audioContext) {
      try {
        if (audioContext.state === 'suspended' && audioContext.resume) {
          await audioContext.resume().catch(function () {});
        }
        audioNode = audioContext.createMediaElementSource(sourceVideo);
        audioDestination = audioContext.createMediaStreamDestination();
        audioNode.connect(audioDestination);
        var audioTrack = audioDestination.stream.getAudioTracks()[0];
        if (audioTrack) {
          stream.addTrack(audioTrack);
          audioTrackAdded = true;
        }
      } catch (_) {
        audioNode = null;
        audioDestination = null;
        audioTrackAdded = false;
      }
    }

    sourceVideo.muted = !audioTrackAdded;
    sourceVideo.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
    document.body.appendChild(sourceVideo);

    var recorder = null;
    var chunks = [];
    var recorderError = null;
    var stopped = false;

    try {
      var options = { mimeType: mime, videoBitsPerSecond: VIDEO_BITS_PER_SECOND };
      if (audioTrackAdded) options.audioBitsPerSecond = AUDIO_BITS_PER_SECOND;
      try {
        recorder = new MediaRecorder(stream, options);
      } catch (_) {
        try {
          recorder = new MediaRecorder(stream, { mimeType: mime });
        } catch (_) {
          recorder = new MediaRecorder(stream);
        }
      }
      var stopPromise = new Promise(function (resolve) {
        recorder.ondataavailable = function (event) {
          if (event.data && event.data.size) chunks.push(event.data);
        };
        recorder.onstop = resolve;
        recorder.onerror = function (event) {
          recorderError = (event && event.error) || new Error('recorder');
          resolve();
        };
      });
      var endedPromise = new Promise(function (resolve) {
        sourceVideo.addEventListener('ended', resolve, { once: true });
      });
      try { sourceVideo.currentTime = 0; } catch (_) {}
      recorder.start(1000);
      await sourceVideo.play();
      var draw = function () {
        if (stopped || sourceVideo.ended) return;
        try {
          context.drawImage(
            sourceVideo,
            target.sx, target.sy, target.cropWidth, target.cropHeight,
            0, 0, target.outWidth, target.outHeight
          );
        } catch (_) {}
        if (typeof sourceVideo.requestVideoFrameCallback === 'function') {
          sourceVideo.requestVideoFrameCallback(draw);
        } else {
          window.requestAnimationFrame(draw);
        }
      };
      draw();
      await Promise.race([
        endedPromise,
        wait(Math.ceil(info.duration * 1000) + 5000)
      ]);
      await wait(120);
      stopped = true;
      if (recorder.state !== 'inactive') recorder.stop();
      await stopPromise;
      if (recorderError) throw userError('Не удалось сжать видео. Попробуйте другой файл.');
    } catch (error) {
      if (error && error.userMessage) throw error;
      throw userError('Не удалось сжать видео. Попробуйте другой файл.');
    } finally {
      stopped = true;
      try { sourceVideo.pause(); } catch (_) {}
      try {
        if (recorder && recorder.state !== 'inactive') recorder.stop();
      } catch (_) {}
      try {
        if (sourceVideo.parentNode) sourceVideo.parentNode.removeChild(sourceVideo);
      } catch (_) {}
      try {
        stream.getTracks().forEach(function (track) { track.stop(); });
      } catch (_) {}
      try {
        if (audioNode) audioNode.disconnect();
      } catch (_) {}
    }

    var baseMime = String((recorder && recorder.mimeType) || mime).split(';')[0];
    if (!chunks.length) throw userError('Не удалось сжать видео. Попробуйте другой файл.');
    var blob = new Blob(chunks, { type: baseMime });
    if (!blob.size) throw userError('Не удалось сжать видео. Попробуйте другой файл.');
    var extension = baseMime === 'video/mp4' ? 'mp4' : 'webm';
    return {
      file: blob,
      name: 'moment-' + Date.now() + '.' + extension,
      mime: baseMime,
      extension: extension,
      width: target.outWidth,
      height: target.outHeight
    };
  }

  async function uploadMoment(prepared, caption, duration) {
    var form = new FormData();
    form.append('file', prepared.file, prepared.name);
    form.append('caption', caption);
    form.append('rights_confirmed', 'true');
    form.append('device_id', getDeviceId());
    form.append('duration', Number(duration).toFixed(2));
    form.append('width', String(prepared.width));
    form.append('height', String(prepared.height));
    var response;
    try {
      response = await fetch(API_BASE + '/api/moments/upload', { method: 'POST', body: form });
    } catch (_) {
      throw userError('Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.');
    }
    var data = null;
    try { data = await response.json(); } catch (_) {}
    if (!response.ok || !data || data.ok !== true) {
      throw userError(data && typeof data.message === 'string'
        ? data.message
        : 'Не удалось отправить видео. Попробуйте ещё раз.');
    }
    return data;
  }

  function resetUpload() {
    if (!elements.form) return;
    elements.form.hidden = false;
    elements.result.hidden = true;
    elements.form.reset();
    var controls = elements.form.querySelectorAll('input,textarea,button');
    for (var index = 0; index < controls.length; index += 1) controls[index].disabled = false;
    pendingFile = null;
    elements.counter.textContent = '0 / ' + MAX_CAPTION;
    elements.submit.textContent = 'Отправить';
    elements.manageLink.href = '#';
    elements.manageLink.textContent = '';
    elements.code.textContent = '';
    setStatus(elements.status, '');
  }

  function showResult(result) {
    var token = result && result.manage_token;
    var url = new URL(window.location.href);
    url.search = '';
    url.hash = token ? '#manage=' + encodeURIComponent(token) : '';
    var manageUrl = url.toString();
    elements.manageLink.href = manageUrl;
    elements.manageLink.textContent = manageUrl;
    elements.code.textContent = token || '';
    elements.form.hidden = true;
    elements.result.hidden = false;
    setStatus(elements.status, '');
    try { elements.manageLink.focus(); } catch (_) {}
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(area);
        area.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(area);
        if (ok) resolve();
        else reject(new Error('copy'));
      } catch (error) {
        reject(error);
      }
    });
  }

  function renderManage(moment) {
    if (!moment) return;
    currentMoment = moment;
    var labels = {
      pending: 'На модерации',
      approved: 'Опубликовано',
      rejected: 'Отклонено — видео удалится в течение 48 часов',
      deleted: 'Удалено'
    };
    setStatus(elements.manageStatus, labels[moment.status] || moment.status || '');
    elements.manageCaption.textContent = moment.caption || '';
    elements.manageDelete.hidden = moment.status === 'deleted';
    if (moment.status === 'approved' && moment.video_url) {
      elements.manageShare.hidden = false;
      elements.manageShare.href = moment.share_url || '#';
      createVideo(elements.manageVideoHost, 'manage-video', moment.video_url);
    } else {
      elements.manageShare.hidden = true;
      elements.manageShare.href = '#';
      clearHost(elements.manageVideoHost);
    }
  }

  async function loadManage(token) {
    currentManageToken = token;
    currentMoment = null;
    elements.manageCaption.textContent = '';
    elements.manageShare.hidden = true;
    elements.manageDelete.hidden = true;
    setStatus(elements.manageStatus, 'Загружаем…');
    setStatus(elements.manageMessage, '');
    clearHost(elements.manageVideoHost);
    openLayer(elements.manageLayer, elements.manageLayer && elements.manageLayer.querySelector('.moment-x'));
    if (!TOKEN_PATTERN.test(token)) {
      setStatus(elements.manageStatus, 'Ссылка не найдена.', true);
      return;
    }
    try {
      var response = await fetch(API_BASE + '/api/moments/manage/' + encodeURIComponent(token), {
        headers: { Accept: 'application/json' }
      });
      var data = null;
      try { data = await response.json(); } catch (_) {}
      if (!response.ok || !data || data.ok !== true) {
        throw userError(data && typeof data.message === 'string' ? data.message : 'Ссылка не найдена.');
      }
      renderManage(data.moment);
    } catch (error) {
      setStatus(elements.manageStatus, messageFor(error), true);
    }
  }

  async function deleteMoment() {
    if (!currentMoment || !currentManageToken) return;
    if (!window.confirm('Удалить видео без возможности восстановления?')) return;
    elements.manageDelete.disabled = true;
    setStatus(elements.manageMessage, 'Удаляем…');
    try {
      var response = await fetch(API_BASE + '/api/moments/' + encodeURIComponent(currentMoment.id) +
        '?manage_token=' + encodeURIComponent(currentManageToken), { method: 'DELETE' });
      var data = null;
      try { data = await response.json(); } catch (_) {}
      if (!response.ok || !data || data.ok !== true) {
        throw userError(data && typeof data.message === 'string' ? data.message : 'Не удалось удалить видео.');
      }
      renderManage(Object.assign({}, currentMoment, {
        status: 'deleted',
        video_url: null,
        share_url: null
      }));
      setStatus(elements.manageMessage, 'Видео удалено.');
    } catch (error) {
      setStatus(elements.manageMessage, messageFor(error), true);
    } finally {
      elements.manageDelete.disabled = false;
    }
  }

  async function loadViewer(id) {
    elements.viewerCaption.textContent = '';
    clearHost(elements.viewerVideoHost);
    setStatus(elements.viewerStatus, 'Загружаем…');
    openLayer(elements.viewerLayer, elements.viewerLayer && elements.viewerLayer.querySelector('.moment-x'));
    if (!ID_PATTERN.test(id)) {
      setStatus(elements.viewerStatus, 'Момент не найден.', true);
      return;
    }
    try {
      var response = await fetch(API_BASE + '/api/moments/' + encodeURIComponent(id), {
        headers: { Accept: 'application/json' }
      });
      var data = null;
      try { data = await response.json(); } catch (_) {}
      if (!response.ok || !data || data.ok !== true) {
        throw userError(data && typeof data.message === 'string' ? data.message : 'Момент не найден.');
      }
      elements.viewerCaption.textContent = data.moment.caption || '';
      createVideo(elements.viewerVideoHost, 'viewer-video', data.moment.video_url);
      setStatus(elements.viewerStatus, '');
    } catch (error) {
      setStatus(elements.viewerStatus, messageFor(error), true);
    }
  }

  function setBusy(value) {
    busy = value;
    if (elements.form) {
      var controls = elements.form.querySelectorAll('input,textarea,button');
      for (var index = 0; index < controls.length; index += 1) controls[index].disabled = value;
    }
    if (elements.submit) elements.submit.textContent = value ? 'Обрабатываем…' : 'Отправить';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    var file = pendingFile;
    if (!file) {
      setStatus(elements.status, 'Выберите видео.', true);
      return;
    }
    if (!isAllowedFile(file)) {
      setStatus(elements.status, 'Поддерживаются только MP4 и WebM.', true);
      return;
    }
    if (file.size > MAX_BYTES) {
      setStatus(elements.status, 'Видео больше 20 МБ. Выберите файл до 20 МБ.', true);
      return;
    }
    if (!elements.rights.checked) {
      setStatus(elements.status, 'Нужно подтвердить права на видео и музыку.', true);
      try { elements.rights.focus(); } catch (_) {}
      return;
    }
    var caption = elements.caption.value.trim();
    if (caption.length > MAX_CAPTION) {
      setStatus(elements.status, 'Подпись не длиннее 120 символов.', true);
      return;
    }

    setBusy(true);
    var audioContext = createAudioContext();
    var info = null;
    try {
      setStatus(elements.status, 'Проверяем видео…');
      info = await inspectVideo(file);
      if (!Number.isFinite(info.duration) || info.duration < MIN_SECONDS - 0.05 ||
          info.duration > MAX_SECONDS + 0.5) {
        throw userError('Видео должно длиться от 5 до 30 секунд.');
      }
      if (!info.width || !info.height) throw userError('Не удалось определить размеры видео.');
      var prepared;
      if (isCompliant(info)) {
        var extension = extensionForName(file.name, file.type);
        prepared = {
          file: file,
          name: file.name || ('moment.' + extension),
          mime: file.type || (extension === 'mp4' ? 'video/mp4' : 'video/webm'),
          extension: extension,
          width: info.width,
          height: info.height
        };
      } else {
        if (!canCompress()) {
          throw userError('Этот браузер не умеет сжимать видео. Выберите вертикальное видео 9:16 до 720p и до 20 МБ.');
        }
        setStatus(elements.status, 'Сжимаем видео до 720p и 9:16…');
        prepared = await compressVideo(info, audioContext);
      }
      if (prepared.file.size > MAX_BYTES) {
        throw userError('Видео больше 20 МБ. Выберите файл до 20 МБ.');
      }
      setStatus(elements.status, 'Отправляем на модерацию…');
      var result = await uploadMoment(prepared, caption, info.duration);
      showResult(result);
    } catch (error) {
      setStatus(elements.status, messageFor(error), true);
    } finally {
      closeAudioContext(audioContext);
      if (info && info.cleanup) info.cleanup();
      setBusy(false);
    }
  }

  function handleFileChange(event) {
    var file = event.target.files && event.target.files[0];
    pendingFile = file || null;
    setStatus(elements.status, '');
    if (!file) return;
    if (!isAllowedFile(file)) {
      event.target.value = '';
      pendingFile = null;
      setStatus(elements.status, 'Поддерживаются только MP4 и WebM.', true);
      return;
    }
    if (file.size > MAX_BYTES) {
      event.target.value = '';
      pendingFile = null;
      setStatus(elements.status, 'Видео больше 20 МБ. Выберите файл до 20 МБ.', true);
    }
  }

  function init() {
    elements.uploadLayer = byId('moment-upload-layer');
    elements.manageLayer = byId('moment-manage-layer');
    elements.viewerLayer = byId('moment-viewer-layer');
    if (!elements.uploadLayer || !elements.manageLayer || !elements.viewerLayer) return;

    elements.open = byId('moment-open');
    elements.form = byId('moment-form');
    elements.file = byId('moment-file');
    elements.caption = byId('moment-caption');
    elements.counter = byId('moment-counter');
    elements.rights = byId('moment-rights');
    elements.submit = byId('moment-submit');
    elements.status = byId('moment-status');
    elements.result = byId('moment-result');
    elements.manageLink = byId('moment-manage-link');
    elements.code = byId('moment-code');
    elements.copy = byId('moment-copy');
    elements.done = byId('moment-done');
    elements.manageStatus = byId('moment-manage-status');
    elements.manageVideoHost = byId('moment-manage-video');
    elements.manageCaption = byId('moment-manage-caption');
    elements.manageShare = byId('moment-manage-share');
    elements.manageDelete = byId('moment-delete');
    elements.manageMessage = byId('moment-manage-message');
    elements.viewerVideoHost = byId('moment-viewer-video');
    elements.viewerCaption = byId('moment-viewer-caption');
    elements.viewerStatus = byId('moment-viewer-status');

    if (elements.open) {
      elements.open.addEventListener('click', function () {
        resetUpload();
        openLayer(elements.uploadLayer, elements.file);
      });
    }
    if (elements.form) elements.form.addEventListener('submit', handleSubmit);
    if (elements.file) elements.file.addEventListener('change', handleFileChange);
    if (elements.caption) {
      elements.caption.addEventListener('input', function () {
        elements.counter.textContent = elements.caption.value.length + ' / ' + MAX_CAPTION;
      });
    }
    if (elements.copy) {
      elements.copy.addEventListener('click', function () {
        var text = elements.manageLink && elements.manageLink.href ? elements.manageLink.href : '';
        if (!text || text === '#') return;
        copyText(text).then(function () {
          elements.copy.textContent = 'Скопировано';
          setTimeout(function () { elements.copy.textContent = 'Скопировать ссылку'; }, 2200);
        }).catch(function () {
          setStatus(elements.status, 'Не удалось скопировать ссылку. Выделите её вручную.', true);
        });
      });
    }
    if (elements.done) {
      elements.done.addEventListener('click', function () {
        closeLayer(elements.uploadLayer);
      });
    }
    if (elements.manageDelete) elements.manageDelete.addEventListener('click', deleteMoment);

    [elements.uploadLayer, elements.manageLayer, elements.viewerLayer].forEach(function (layer) {
      layer.addEventListener('click', function (event) {
        if (event.target === layer) closeLayer(layer);
      });
    });
    var closers = document.querySelectorAll('[data-moment-close]');
    for (var index = 0; index < closers.length; index += 1) {
      closers[index].addEventListener('click', function (event) {
        var layer = event.currentTarget.closest ? event.currentTarget.closest('.moment-layer') : null;
        if (layer) closeLayer(layer);
      });
    }
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      var layers = visibleLayers();
      if (!layers.length) return;
      closeLayer(layers[layers.length - 1]);
    });

    var pending = window.__YS_MOMENTS_LINK || {};
    var manage = pending.manage;
    var momentId = pending.moment;
    try { delete window.__YS_MOMENTS_LINK; } catch (_) { window.__YS_MOMENTS_LINK = null; }
    if (!manage && !momentId) {
      var params = new URLSearchParams(window.location.search);
      manage = params.get('manage');
      momentId = params.get('moment');
    }
    if (!manage && !momentId) {
      var match = /^#(manage|moment)=([A-Za-z0-9_-]+)$/.exec(window.location.hash || '');
      if (match) {
        if (match[1] === 'manage') manage = match[2];
        else momentId = match[2];
      }
    }
    cleanQuery();
    if (manage) loadManage(manage);
    else if (momentId) loadViewer(momentId);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
