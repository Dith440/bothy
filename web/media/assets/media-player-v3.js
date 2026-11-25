/* BOTHY_MEDIA_PLAYER_V3: the Media page's player, with its own controls.
 *
 * Videos the browser can't play as they are (H.265/HEVC, or H.264 in MKV/AVI) come from /api/play/<id>, repackaged or
 * converted while they play. Such a stream has no length and no byte ranges, so the browser's own controls can't
 * jump in it: these controls know the film's length from the library, and a jump asks the Bothy for the stream from
 * that point (?start=seconds). Files the browser plays as they are use the same controls with normal seeking.
 *
 *   const player = BothyMediaPlayer.mount(stage, item, {url, subtitles: [{url, label, srclang}], words});
 *   player behaves like a media element for the page: currentTime, duration, paused, play(), pause(), muted,
 *   requestFullscreen(), addEventListener(...).
 */
(function () {
  'use strict';
  if (window.BothyMediaPlayer) return;

  var de = function () { return String(document.documentElement.lang || '').toLowerCase().indexOf('de') === 0; };
  var ICONS = {
    play: '<path d="M7 5.5v13l11-6.5z"/>',
    pause: '<path d="M8 5h3v14H8zM13 5h3v14h-3z"/>',
    volume: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    muted: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    subtitles: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M7 12.5h4M13 12.5h4M7 15.5h7"/>',
    fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    back: '<path d="M11 7l-5 5 5 5M6 12h7a5 5 0 0 1 5 5"/>',
    forward: '<path d="M13 7l5 5-5 5M18 12h-7a5 5 0 0 0-5 5"/>',
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>'; }
  function clock(t) {
    if (!Number.isFinite(t) || t < 0) t = 0;
    var h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = Math.floor(t % 60);
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0');
  }
  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; }
  function button(cls, name, label) {
    var b = el('button', 'mp3-btn ' + cls, icon(name));
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.setAttribute('data-rf-no-icons', '');
    return b;
  }

  function mount(stage, item, opts) {
    var w = de()
      ? {play: 'Abspielen', pause: 'Pause', mute: 'Ton aus', unmute: 'Ton an', subtitles: 'Untertitel', fullscreen: 'Vollbild',
         back: '10 Sekunden zurück', forward: '30 Sekunden vor', seek: 'Position', volume: 'Lautstärke',
         converting: 'Wird beim Abspielen umgewandelt', repacking: 'Wird beim Abspielen umgepackt', loading: 'Lädt…'}
      : {play: 'Play', pause: 'Pause', mute: 'Mute', unmute: 'Unmute', subtitles: 'Subtitles', fullscreen: 'Full screen',
         back: 'Back 10 seconds', forward: 'Forward 30 seconds', seek: 'Position', volume: 'Volume',
         converting: 'Converting while playing', repacking: 'Repackaging while playing', loading: 'Loading…'};
    var live = item.play_mode === 'remux' || item.play_mode === 'convert';
    var audioOnly = item.kind === 'music' || (!item.video_codec && item.audio_codec);
    var wrap = el('div', 'mp3 ' + (audioOnly ? 'mp3-audio' : 'mp3-video'));
    var media = document.createElement(audioOnly ? 'audio' : 'video');
    media.autoplay = true;
    media.preload = 'metadata';
    if (!audioOnly) media.playsInline = true;
    var offset = 0;            // where the current live stream starts in the film
    var known = Number(item.duration) || NaN;
    var source = function (start) { return live ? opts.url + (opts.url.indexOf('?') < 0 ? '?' : '&') + 'start=' + start.toFixed(1) : opts.url; };
    media.src = source(0);

    if (audioOnly) {
      wrap.append(el('div', 'mp3-disc', '<span aria-hidden="true">♫</span>'));
    }
    wrap.append(media);

    // Subtitles: kept in step with a live stream, whose own clock starts at the jump point.
    var tracks = (opts.subtitles || []).map(function (sub, index) {
      var track = document.createElement('track');
      track.kind = 'subtitles';
      track.label = sub.label || ('Subtitles ' + (index + 1));
      track.srclang = sub.srclang || 'und';
      track.src = sub.url;
      track.addEventListener('error', function () { if (opts.onSubtitleError) opts.onSubtitleError(); }, {once: true});
      media.append(track);
      return track;
    });
    var subtitlesOn = false;
    var shiftCues = function () {
      tracks.forEach(function (t) {
        var cues = t.track && t.track.cues;
        if (!cues) return;
        [].forEach.call(cues, function (cue) {
          if (cue._bothyStart === undefined) { cue._bothyStart = cue.startTime; cue._bothyEnd = cue.endTime; }
          cue.startTime = cue._bothyStart - offset;
          cue.endTime = cue._bothyEnd - offset;
        });
      });
    };
    tracks.forEach(function (t) { t.addEventListener('load', shiftCues); });

    // The control bar
    var bar = el('div', 'mp3-bar');
    var playBtn = button('mp3-play', 'pause', w.pause);
    var backBtn = button('mp3-back', 'back', w.back);
    var fwdBtn = button('mp3-forward', 'forward', w.forward);
    var now = el('span', 'mp3-time mp3-now', '0:00');
    var range = document.createElement('input');
    range.type = 'range'; range.min = '0'; range.max = '1000'; range.step = '1'; range.value = '0';
    range.className = 'mp3-seek';
    range.setAttribute('aria-label', w.seek);
    var total = el('span', 'mp3-time mp3-total', Number.isFinite(known) ? clock(known) : '--:--');
    var muteBtn = button('mp3-mute', 'volume', w.mute);
    var volume = document.createElement('input');
    volume.type = 'range'; volume.min = '0'; volume.max = '1'; volume.step = '0.05'; volume.value = '1';
    volume.className = 'mp3-volume';
    volume.setAttribute('aria-label', w.volume);
    var subBtn = tracks.length ? button('mp3-subs', 'subtitles', w.subtitles) : null;
    var fullBtn = audioOnly ? null : button('mp3-full', 'fullscreen', w.fullscreen);
    var badge = live ? el('span', 'mp3-badge', item.play_mode === 'convert' ? w.converting : w.repacking) : null;
    var spinner = el('div', 'mp3-spinner');
    spinner.setAttribute('role', 'status');
    spinner.setAttribute('aria-label', w.loading);
    var group = function (cls, kids) { var g = el('div', cls); kids.forEach(function (k) { if (k) g.append(k); }); return g; };
    bar.append(range,
      group('mp3-row', [
        group('mp3-left', [backBtn, playBtn, fwdBtn, now, el('span', 'mp3-sep', '/'), total, badge]),
        group('mp3-right', [muteBtn, volume, subBtn, fullBtn]),
      ]));
    wrap.append(spinner, bar);
    stage.append(wrap);

    var duration = function () {
      if (Number.isFinite(known) && known > 0) return known;
      return Number.isFinite(media.duration) ? media.duration : NaN;
    };
    var position = function () { return offset + (media.currentTime || 0); };
    var dragging = false;
    var render = function () {
      var d = duration(), p = position();
      now.textContent = clock(p);
      if (Number.isFinite(d)) total.textContent = clock(d);
      if (!dragging && Number.isFinite(d) && d > 0) range.value = String(Math.round(Math.min(1, p / d) * 1000));
      range.style.setProperty('--mp3-fill', (Number(range.value) / 10) + '%');
    };
    var renderPlay = function () {
      var paused = media.paused;
      playBtn.innerHTML = icon(paused ? 'play' : 'pause');
      playBtn.setAttribute('aria-label', paused ? w.play : w.pause);
      playBtn.title = paused ? w.play : w.pause;
      wrap.classList.toggle('is-paused', paused);
    };
    var renderMute = function () {
      var silent = media.muted || media.volume === 0;
      muteBtn.innerHTML = icon(silent ? 'muted' : 'volume');
      muteBtn.setAttribute('aria-label', silent ? w.unmute : w.mute);
      muteBtn.title = silent ? w.unmute : w.mute;
      volume.value = String(media.muted ? 0 : media.volume);
    };

    function seek(t) {
      var d = duration();
      t = Math.max(0, Number.isFinite(d) ? Math.min(t, d - 0.5) : t);
      if (!live) { media.currentTime = t; render(); return; }
      var resume = !media.paused;
      offset = t;
      wrap.classList.add('is-loading');
      media.src = source(t);
      shiftCues();
      if (resume) media.play().catch(function () {});
      render();
    }
    function toggle() { if (media.paused) media.play().catch(function () {}); else media.pause(); }

    playBtn.addEventListener('click', toggle);
    backBtn.addEventListener('click', function () { seek(position() - 10); });
    fwdBtn.addEventListener('click', function () { seek(position() + 30); });
    range.addEventListener('input', function () {
      dragging = true;
      var d = duration();
      if (Number.isFinite(d)) now.textContent = clock(d * Number(range.value) / 1000);
      range.style.setProperty('--mp3-fill', (Number(range.value) / 10) + '%');
    });
    range.addEventListener('change', function () {
      dragging = false;
      var d = duration();
      if (Number.isFinite(d)) seek(d * Number(range.value) / 1000);
    });
    muteBtn.addEventListener('click', function () { media.muted = !media.muted; if (!media.muted && media.volume === 0) media.volume = 0.6; renderMute(); });
    volume.addEventListener('input', function () { media.volume = Number(volume.value); media.muted = media.volume === 0; renderMute(); });
    if (subBtn) subBtn.addEventListener('click', function () {
      subtitlesOn = !subtitlesOn;
      tracks.forEach(function (t, i) { if (t.track) t.track.mode = subtitlesOn && i === 0 ? 'showing' : 'disabled'; });
      subBtn.classList.toggle('is-on', subtitlesOn);
      subBtn.setAttribute('aria-pressed', String(subtitlesOn));
      shiftCues();
    });
    if (fullBtn) fullBtn.addEventListener('click', function () {
      if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
      else wrap.requestFullscreen().catch(function () {});
    });
    if (!audioOnly) media.addEventListener('click', toggle);
    media.addEventListener('timeupdate', render);
    media.addEventListener('durationchange', render);
    media.addEventListener('play', renderPlay);
    media.addEventListener('pause', renderPlay);
    media.addEventListener('volumechange', renderMute);
    media.addEventListener('waiting', function () { wrap.classList.add('is-loading'); });
    media.addEventListener('playing', function () { wrap.classList.remove('is-loading'); });
    media.addEventListener('canplay', function () { wrap.classList.remove('is-loading'); });
    media.addEventListener('loadstart', function () { wrap.classList.add('is-loading'); });

    // The bar fades away while a video plays and nothing moves; any touch, click or key brings it back.
    var idle = 0;
    var wake = function () {
      wrap.classList.remove('is-idle');
      clearTimeout(idle);
      if (!audioOnly) idle = setTimeout(function () { if (!media.paused && !dragging) wrap.classList.add('is-idle'); }, 2800);
    };
    ['pointermove', 'pointerdown', 'keydown', 'focusin'].forEach(function (type) { wrap.addEventListener(type, wake); });
    media.addEventListener('play', wake);
    media.addEventListener('pause', wake);
    wake();
    renderPlay();
    renderMute();
    render();

    // What the page talks to: like a media element, but with the film's own clock and jumps.
    return {
      element: wrap,
      media: media,
      get currentTime() { return position(); },
      set currentTime(t) { seek(Number(t) || 0); },
      get duration() { return duration(); },
      get paused() { return media.paused; },
      get muted() { return media.muted; },
      set muted(v) { media.muted = Boolean(v); },
      play: function () { return media.play(); },
      pause: function () { media.pause(); },
      load: function () { media.load(); },
      removeAttribute: function (name) { media.removeAttribute(name); },
      requestFullscreen: function () { return wrap.requestFullscreen(); },
      addEventListener: function (type, fn, o) { media.addEventListener(type, fn, o); },
      removeEventListener: function (type, fn, o) { media.removeEventListener(type, fn, o); },
    };
  }

  window.BothyMediaPlayer = Object.freeze({mount: mount});
})();
