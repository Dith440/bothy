/* BOTHY_RELEASE2A_SAME_ORIGIN_V1 */
/* BOTHY_MEDIA_VAULT_PERFORMANCE_V2 */
/* BOTHY_RELEASE4B_MEDIA_RELIABILITY_V1 */
(() => {
  'use strict';

  const API = '/api/media';
  const $ = id => document.getElementById(id);
  const $$ = selector => Array.from(document.querySelectorAll(selector));

  const I18N = {
    en: {
      home:'Home', mediaVault:'Media', offlineArchive:'Offline archive', title:'Media', connecting:'Connecting', online:'Online', offline:'Offline',
      lead:'Films, series, photos, music and recordings, all stored on this Bothy.', resume:'Resume', scan:'Look for new files', scanning:'Looking for files', cancelScan:'Stop looking', cancellingScan:'Stopping', folderLayout:'Folder layout',
      vaultStatus:'Vault status', readOnly:'READ ONLY', free:'free', movies:'Movies', series:'Series', photos:'Photos', audio:'Audio', lastScan:'Last checked', indexSize:'Index', artCache:'Art cache',
      search:'Search media…', all:'All', music:'Music', recordings:'Recordings', favorites:'Favorites', pickUp:'Pick up where you left off', continueWatching:'Continue watching', showAll:'Show all', showMore:'Show more', remaining:'remaining',
      library:'Library', overview:'Overview', source:'Folder', checking:'checking', connected:'connected', missing:'missing', fieldTip:'Tip',
      fieldTipText:'Videos play best as MP4 files with H.264 and AAC. Convert others before you add them.', localCollection:'On this Bothy', recentlyIndexed:'Newest', items:'items',
      vaultEmpty:'Nothing here yet', noMedia:'Nothing here yet', emptyHelp:'Copy files into the folders below, then look for new files. The Bothy never renames, moves or deletes them on its own.', scanNow:'Look for new files',
      sourceOffline:'The drive isn’t there', serviceUnavailable:'Media isn’t answering.', offlineHelp:'Your files are safe. Check the drive, then try again.', retry:'Retry', openSettings:'Open settings',
      playerHint:'Space play/pause · ←/→ seek · F fullscreen · Esc close', recommendedLayout:'Folders', organizeVault:'Where to put your files',
      layoutHelp:'The Bothy knows these folders and the usual names for films and episodes. Pictures are optional.', supportedArt:'Artwork: poster.jpg, cover.jpg, folder.jpg', supportedSubs:'Subtitles: matching .vtt or .srt files',
      viewPhoto:'Enlarge photo', play:'Play', resumeFrom:'Resume', details:'Details', favorite:'Favorite', removeFavorite:'Remove favorite', duration:'Duration', resolution:'Resolution', video:'Video', audioCodec:'Audio', size:'Size', format:'Format', path:'Path',
      seasons:'seasons', playFailed:'This video couldn’t be played. Try again, or check the file on a computer.', convertsLabel:'Converts while playing', convertWhilePlaying:'This video is converted while it plays (the Bothy’s browser can’t show its format), which takes more power. Jumping restarts the conversion at the new point.', deleteItem:'Move to Trash', deleteTitle:'Move to Trash?', deleteText:'{name} and its subtitles stay in Media Trash for 30 days, and can be restored from there.', deleteConfirm:'Move to Trash', cancelDelete:'Cancel', deleted:'Moved to Trash.', episodes:'episodes', season:'Season', episode:'Episode', directPlay:'Direct play', conversionRecommended:'This format may not play directly in Chromium. H.264/AAC in an MP4 container is recommended.', tryPlayback:'Try playback',
      noResults:'Nothing found', noResultsHelp:'Try another word or another category.', searchResults:'Search results', favoritesTitle:'Favorites', recentPhotos:'Recent photos', musicLibrary:'Music library', recordingsTitle:'Field recordings', seriesLibrary:'Series library', movieLibrary:'Movie library',
      scanStarted:'Looking for new files.', scanBusy:'Already looking for files.', scanDone:'Finished looking for files.', scanCancelled:'Stopped. The list stays as it was.', scanCancelFailed:'The scan could not be cancelled.', scanFailed:'Library scan could not be started.', serviceError:'Media service is not responding.',
      progressSaved:'Progress saved', now:'now', never:'never', today:'today', yesterday:'yesterday', ago:'ago', min:'min', hour:'h', photo:'Photo', movie:'Movie', recording:'Recording',
      sourceMissingHelp:'The service is online, but the configured media source is not available. Mount or create the drive, then scan again.', noFavorites:'No favorites yet.', noFavoritesHelp:'Use the star on a media card or detail view to build a quick-access collection.', scanSummary:'{seen} checked · {added} new · {changed} changed · {removed} removed · {skipped} skipped', scanCurrent:'{phase} · {seen} checked · {current}', subtitleFailed:'A subtitle track could not be loaded.'
    },
    de: {
      home:'Home', mediaVault:'Medien', offlineArchive:'Offline-Archiv', title:'Medien', connecting:'Verbinden', online:'Online', offline:'Offline',
      lead:'Filme, Serien, Fotos, Musik und Aufnahmen, alle auf diesem Bothy gespeichert.', resume:'Fortsetzen', scan:'Neue Dateien suchen', scanning:'Dateien werden gesucht', cancelScan:'Suche stoppen', cancellingScan:'Wird gestoppt', folderLayout:'Ordnerstruktur',
      vaultStatus:'Archivstatus', readOnly:'NUR LESEN', free:'frei', movies:'Filme', series:'Serien', photos:'Fotos', audio:'Audio', lastScan:'Zuletzt geprüft', indexSize:'Index', artCache:'Bildcache',
      search:'Medien durchsuchen…', all:'Alle', music:'Musik', recordings:'Aufnahmen', favorites:'Favoriten', pickUp:'Dort weitermachen', continueWatching:'Weiter ansehen', showAll:'Alle anzeigen', showMore:'Mehr anzeigen', remaining:'verbleibend',
      library:'Bibliothek', overview:'Übersicht', source:'Ordner', checking:'wird geprüft', connected:'verbunden', missing:'fehlt', fieldTip:'Tipp',
      fieldTipText:'Videos laufen am besten als MP4-Dateien mit H.264 und AAC. Andere vor dem Hinzufügen umwandeln.', localCollection:'Auf diesem Bothy', recentlyIndexed:'Neueste', items:'Einträge',
      vaultEmpty:'Noch nichts da', noMedia:'Noch nichts da', emptyHelp:'Kopiere Dateien in die Ordner unten und suche dann nach neuen Dateien. Der Bothy benennt sie nie von selbst um, verschiebt oder löscht sie nicht.', scanNow:'Neue Dateien suchen',
      sourceOffline:'Das Laufwerk ist nicht da', serviceUnavailable:'Medien antwortet nicht.', offlineHelp:'Deine Dateien sind sicher. Prüfe das Laufwerk und versuche es noch einmal.', retry:'Erneut versuchen', openSettings:'Einstellungen öffnen',
      playerHint:'Leertaste Wiedergabe · ←/→ Spulen · F Vollbild · Esc Schließen', recommendedLayout:'Ordner', organizeVault:'Wohin mit deinen Dateien',
      layoutHelp:'Der Bothy kennt diese Ordner und die üblichen Namen für Filme und Folgen. Bilder sind freiwillig.', supportedArt:'Bilder: poster.jpg, cover.jpg, folder.jpg', supportedSubs:'Untertitel: passende .vtt- oder .srt-Dateien',
      viewPhoto:'Foto vergrößern', play:'Abspielen', resumeFrom:'Fortsetzen', details:'Details', favorite:'Favorit', removeFavorite:'Favorit entfernen', duration:'Dauer', resolution:'Auflösung', video:'Video', audioCodec:'Audio', size:'Größe', format:'Format', path:'Pfad',
      seasons:'Staffeln', playFailed:'Dieses Video konnte nicht abgespielt werden. Versuche es noch einmal oder prüfe die Datei an einem Computer.', convertsLabel:'Wird beim Abspielen umgewandelt', convertWhilePlaying:'Dieses Video wird beim Abspielen umgewandelt (der Browser des Bothy kann sein Format nicht anzeigen). Das braucht mehr Strom. Springen startet die Umwandlung an der neuen Stelle.', deleteItem:'In den Papierkorb', deleteTitle:'In den Papierkorb verschieben?', deleteText:'{name} und die Untertitel bleiben 30 Tage im Medienpapierkorb und lassen sich dort wiederherstellen.', deleteConfirm:'Verschieben', cancelDelete:'Abbrechen', deleted:'Im Papierkorb.', episodes:'Episoden', season:'Staffel', episode:'Episode', directPlay:'Direkte Wiedergabe', conversionRecommended:'Dieses Format wird in Chromium möglicherweise nicht direkt abgespielt. Empfohlen wird H.264/AAC in einem MP4-Container.', tryPlayback:'Wiedergabe versuchen',
      noResults:'Nichts gefunden', noResultsHelp:'Versuche ein anderes Wort oder eine andere Kategorie.', searchResults:'Suchergebnisse', favoritesTitle:'Favoriten', recentPhotos:'Neue Fotos', musicLibrary:'Musikbibliothek', recordingsTitle:'Feldaufnahmen', seriesLibrary:'Serienbibliothek', movieLibrary:'Filmbibliothek',
      scanStarted:'Neue Dateien werden gesucht.', scanBusy:'Es wird schon gesucht.', scanDone:'Suche nach Dateien fertig.', scanCancelled:'Gestoppt. Die Liste bleibt, wie sie war.', scanCancelFailed:'Der Scan konnte nicht abgebrochen werden.', scanFailed:'Bibliotheksscan konnte nicht gestartet werden.', serviceError:'Der Mediendienst antwortet nicht.',
      progressSaved:'Fortschritt gespeichert', now:'jetzt', never:'nie', today:'heute', yesterday:'gestern', ago:'her', min:'Min.', hour:'Std.', photo:'Foto', movie:'Film', recording:'Aufnahme',
      sourceMissingHelp:'Der Dienst ist online, aber die konfigurierte Medienquelle ist nicht verfügbar. Laufwerk einbinden oder Ordner erstellen und erneut scannen.', noFavorites:'Noch keine Favoriten.', noFavoritesHelp:'Mit dem Stern auf einer Medienkarte oder in den Details entsteht eine Schnellzugriffssammlung.', scanSummary:'{seen} geprüft · {added} neu · {changed} geändert · {removed} entfernt · {skipped} übersprungen', scanCurrent:'{phase} · {seen} geprüft · {current}', subtitleFailed:'Eine Untertitelspur konnte nicht geladen werden.'
    }
  };

  const state = {
    lang: localStorage.getItem('bothy.lang') || ((navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en'),
    filter: 'all', query: '', view: localStorage.getItem('bothy.media.view') || 'grid',
    status: null, items: [], continueItems: [], selected: null, currentSeason: null,
    loading: true, offline: false, scanWasRunning: false, scanCancelPending: false, pollTimer: null, progressTimer: 0,
    activeMedia: null, activeItem: null, heroResume: null,
    pageSize: 36, renderLimit: 36, renderedCount: 0, itemRequestToken: 0,
    artworkTimers: new Set()
  };

  const t = key => (I18N[state.lang] && I18N[state.lang][key]) || I18N.en[key] || key;
  const tf = (key, values={}) => Object.entries(values).reduce((text,[name,value]) => text.replaceAll(`{${name}}`, String(value)), t(key));
  const apiPath = path => {
    if (!path) return '';
    try {
      const url = new URL(path, location.origin);
      if (url.pathname.startsWith('/api/media/')) return url.pathname + url.search + url.hash;
      const backendPath = url.pathname.startsWith('/api/') ? url.pathname.slice(4) : url.pathname;
      return `/api/media${backendPath.startsWith('/') ? '' : '/'}${backendPath}${url.search}${url.hash}`;
    } catch (_) { return ''; }
  };
  const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function toast(message, type = 'ok') {
    const box = $('mediaToast');
    box.textContent = message;
    box.className = `media-toast ${type} show`;
    clearTimeout(box._timer);
    box._timer = setTimeout(() => box.classList.remove('show'), 2800);
  }

  async function request(path, options = {}, timeout = 10000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(`${API}${path}`, Object.assign({cache:'no-store', signal:controller.signal}, options));
      const text = await response.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = {error:text}; }
      if (!response.ok || data.ok === false) throw new Error(data.error || `HTTP ${response.status}`);
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function protectedRequest(path, payload = {}, timeout = 15000) {
    if (!window.BothyProtectedAPI) throw new Error('Protected controls are unavailable. Reload the page.');
    return window.BothyProtectedAPI.request(`/media${path}`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify(payload || {}),
      timeout,
      prompt: path !== '/progress',
    });
  }

  function setLanguage(lang) {
    state.lang = lang === 'de' ? 'de' : 'en';
    localStorage.setItem('bothy.lang', state.lang);
    document.documentElement.lang = state.lang;
    $$('[data-i18n]').forEach(el => { const value = t(el.dataset.i18n); if (value) el.textContent = value; });
    $$('[data-i18n-placeholder]').forEach(el => { const value = t(el.dataset.i18nPlaceholder); if (value) el.setAttribute('placeholder', value); });
    updateLibraryHeading();
    if (state.items.length) renderItems(true, true);
    if (state.continueItems.length) renderContinue();
    if (state.status) renderStatus(state.status);
    if (state.selected) reopenSelectedSilently();
  }
  window.bothySetLanguage = setLanguage;

  function formatDuration(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    if (!total) return '--';
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    if (hours) return `${hours}${t('hour')} ${minutes}${t('min')}`;
    return `${minutes || 1} ${t('min')}`;
  }

  function formatRelativeDate(value) {
    if (!value) return t('never');
    const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value);
    if (Number.isNaN(date.getTime())) return '--';
    const diff = Date.now() - date.getTime();
    if (Math.abs(diff) < 60000) return t('now');
    const minutes = Math.floor(diff / 60000);
    if (minutes < 60) return `${minutes} ${t('min')} ${t('ago')}`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} ${t('hour')} ${t('ago')}`;
    const days = Math.floor(hours / 24);
    if (days === 1) return t('yesterday');
    if (days < 7) return `${days} d ${t('ago')}`;
    return new Intl.DateTimeFormat(state.lang === 'de' ? 'de-DE' : 'en-GB', {day:'2-digit', month:'short', year:'numeric'}).format(date);
  }

  function formatPosition(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` : `${m}:${String(s).padStart(2,'0')}`;
  }

  function resolution(item) {
    if (!item.width || !item.height) return '';
    const h = Number(item.height);
    if (h >= 2100) return '4K';
    if (h >= 1400) return '1440p';
    if (h >= 1000) return '1080p';
    if (h >= 700) return '720p';
    return `${item.width}×${item.height}`;
  }

  function kindKey(kind) {
    return ({movie:'movie', series:'series', episode:'episode', photo:'photo', music:'music', recording:'recording'})[kind] || kind;
  }

  function kindLabel(kind) {
    return t(kindKey(kind));
  }

  function itemTitle(item) {
    if (item.kind === 'episode' && item.series_title) return item.title || `${t('episode')} ${item.episode || ''}`;
    return cleanTitle(item.title) || '--';
  }

  const cleanTitle = raw => window.BothyTitles.media(raw);

  function itemMeta(item) {
    const pieces = [];
    if (item.kind === 'series') {
      pieces.push(counted(item.season_count, 'season'));
      pieces.push(counted(item.episode_count, 'episode'));
      return pieces;
    }
    if (item.kind === 'episode') {
      if (item.series_title) pieces.push(item.series_title);
      pieces.push(`S${String(item.season || 0).padStart(2,'0')}E${String(item.episode || 0).padStart(2,'0')}`);
    } else if (item.year) pieces.push(String(item.year));
    if (item.duration) pieces.push(formatDuration(item.duration));
    else if (item.kind === 'photo' && item.mtime) pieces.push(formatRelativeDate(item.mtime));
    const res = resolution(item);
    if (res) pieces.push(res);
    return pieces.filter(Boolean).slice(0, 3);
  }

  /** "1 season", "2 episodes", "1 Staffel", "2 Folgen". */
  function counted(value, name) {
    const count = Number(value) || 0;
    const words = {season: state.lang === 'de' ? ['Staffel', 'Staffeln'] : ['season', 'seasons'], episode: state.lang === 'de' ? ['Folge', 'Folgen'] : ['episode', 'episodes']}[name];
    return `${count} ${words[count === 1 ? 0 : 1]}`;
  }

  function formatBadge(item) {
    if (item.kind === 'series') return '';
    const res = resolution(item);
    if (res) return res;
    return String(item.container || '').toUpperCase().slice(0, 8);
  }

  function cardMarkup(item) {
    const meta = itemMeta(item);
    const progress = clamp(Number(item.progress && item.progress.percent) || 0, 0, 100);
    const favorite = Boolean(item.favorite);
    const canFavorite = item.kind !== 'series';
    const playGlyph = item.kind === 'photo' ? '⌕' : item.kind === 'series' ? '›' : '▶';
    const footText = item.kind === 'photo' ? '' : item.kind === 'series'
      ? (progress >= 1 ? `${Math.round(progress)}%` : '')
      : item.progress && item.progress.position > 5 && !item.progress.completed
        ? `${t('resumeFrom')} ${formatPosition(item.progress.position)}`
        : item.play_mode === 'convert' ? t('convertsLabel') : '';
    return `<article class="media-card" tabindex="0" role="button" data-id="${escapeHtml(item.id)}" data-kind="${escapeHtml(item.kind)}"${item.series_title ? ` data-series="${escapeHtml(item.series_title)}"` : ''} aria-label="${escapeHtml(itemTitle(item))}">
      <div class="media-card-art">
        <img src="${escapeHtml(apiPath(item.art_url))}" data-art-src="${escapeHtml(apiPath(item.art_url))}" alt="" loading="lazy" decoding="async" fetchpriority="low" width="480" height="300">
        <span class="media-kind-badge">${escapeHtml(kindLabel(item.kind))}</span>
        ${formatBadge(item) ? `<span class="media-format-badge">${escapeHtml(formatBadge(item))}</span>` : ''}
        <span class="media-play-mark" aria-hidden="true">${playGlyph}</span>
        ${canFavorite ? `<button class="media-card-favorite${favorite ? ' active' : ''}" type="button" data-favorite-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(favorite ? t('removeFavorite') : t('favorite'))}" title="${escapeHtml(favorite ? t('removeFavorite') : t('favorite'))}">${favorite ? '★' : '☆'}</button>` : ''}
        ${progress > 0 ? `<span class="media-progress" style="--progress:${progress}%"><i></i></span>` : ''}
      </div>
      <div class="media-card-body">
        <h3 title="${escapeHtml(item.title || '')}">${escapeHtml(itemTitle(item))}</h3>
        <div class="media-card-sub">${meta.map((part,index)=>`${index ? '<i></i>' : ''}<span>${escapeHtml(part)}</span>`).join('')}</div>
        <div class="media-card-foot">${item.size_display ? `<span>${escapeHtml(item.size_display)}</span>` : ''}${footText ? `<strong>${escapeHtml(footText)}</strong>` : ''}</div>
      </div>
    </article>`;
  }

  function ensureLoadMore() {
    let wrap = $('mediaLoadMoreWrap');
    if (wrap) return wrap;
    wrap = document.createElement('div');
    wrap.id = 'mediaLoadMoreWrap';
    wrap.className = 'media-load-more-wrap';
    wrap.hidden = true;
    const button = document.createElement('button');
    button.id = 'mediaLoadMore';
    button.className = 'media-btn media-load-more';
    button.type = 'button';
    button.addEventListener('click', () => {
      state.renderLimit = Math.min(state.items.length, state.renderLimit + state.pageSize);
      renderItems(false, true);
    });
    wrap.appendChild(button);
    $('mediaGrid').insertAdjacentElement('afterend', wrap);
    return wrap;
  }

  function clearArtworkTimers() {
    state.artworkTimers.forEach(timer => clearTimeout(timer));
    state.artworkTimers.clear();
  }

  function scheduleArtworkRefresh(scope) {
    if (!scope) return;
    const images = Array.from(scope.querySelectorAll('img[data-art-src]:not([data-art-refresh-bound])'));
    images.forEach((img, index) => {
      img.dataset.artRefreshBound = '1';
      const base = img.dataset.artSrc || img.src;
      [3200, 9000, 20000].forEach((delay, attempt) => {
        const timer = setTimeout(() => {
          state.artworkTimers.delete(timer);
          if (!img.isConnected || document.hidden || !base || img.dataset.artSrc !== base) return;
          const separator = base.includes('?') ? '&' : '?';
          img.src = `${base}${separator}retry=${attempt + 1}`;
        }, delay + ((index % 12) * 110));
        state.artworkTimers.add(timer);
      });
    });
  }

  function updateLoadMore() {
    const wrap = ensureLoadMore();
    const remaining = Math.max(0, state.items.length - state.renderedCount);
    wrap.hidden = remaining === 0 || state.offline || !state.items.length;
    if (!remaining) return;
    const amount = Math.min(state.pageSize, remaining);
    $('mediaLoadMore').textContent = `${t('showMore')} ${amount} · ${remaining} ${t('remaining')}`;
  }

  function renderItems(reset = true, preserveLimit = false) {
    const grid = $('mediaGrid');
    const loading = $('mediaLoading');
    const empty = $('mediaEmpty');
    const offline = $('mediaOffline');
    loading.hidden = true;
    offline.hidden = true;
    grid.classList.toggle('list', state.view === 'list');
    $('gridView').classList.toggle('active', state.view === 'grid');
    $('listView').classList.toggle('active', state.view === 'list');

    if (state.offline || (state.status && !state.status.root_exists)) {
      grid.hidden = true;
      empty.hidden = true;
      offline.hidden = false;
      $('offlineText').textContent = state.offline ? t('offlineHelp') : t('sourceMissingHelp');
      state.renderedCount = 0;
      $('resultCount').textContent = '0';
      updateLoadMore();
      return;
    }
    if (!state.items.length) {
      grid.hidden = true;
      empty.hidden = false;
      state.renderedCount = 0;
      $('resultCount').textContent = '0';
      updateLoadMore();
      if (state.query) {
        $('emptyKicker').textContent = t('searchResults');
        $('emptyTitle').textContent = t('noResults');
        $('emptyText').textContent = t('noResultsHelp');
      } else if (state.filter === 'favorite') {
        $('emptyKicker').textContent = t('favoritesTitle');
        $('emptyTitle').textContent = t('noFavorites');
        $('emptyText').textContent = t('noFavoritesHelp');
      } else {
        $('emptyKicker').textContent = t('vaultEmpty');
        $('emptyTitle').textContent = t('noMedia');
        $('emptyText').textContent = t('emptyHelp');
      }
      return;
    }

    empty.hidden = true;
    if (reset) {
      const priorLimit = preserveLimit ? Math.max(state.pageSize, state.renderLimit || state.pageSize) : state.pageSize;
      state.renderLimit = Math.min(state.items.length, priorLimit);
      state.renderedCount = 0;
      grid.innerHTML = '';
      clearArtworkTimers();
    }
    const end = Math.min(state.items.length, Math.max(state.pageSize, state.renderLimit));
    if (end > state.renderedCount) {
      const markup = state.items.slice(state.renderedCount, end).map(cardMarkup).join('');
      grid.insertAdjacentHTML('beforeend', markup);
      state.renderedCount = end;
    }
    $('resultCount').textContent = state.renderedCount < state.items.length ? `${state.renderedCount} / ${state.items.length}` : String(state.items.length);
    grid.hidden = false;
    updateLoadMore();
    scheduleArtworkRefresh(grid);
  }

  function renderContinue() {
    const section = $('continueSection');
    const rail = $('continueRail');
    if (!state.continueItems.length) {
      section.hidden = true;
      state.heroResume = null;
      $('resumeHero').hidden = true;
      return;
    }
    state.heroResume = state.continueItems[0];
    $('resumeHero').hidden = false;
    section.hidden = false;
    rail.innerHTML = state.continueItems.slice(0, 4).map(item => {
      const progress = clamp(Number(item.progress && item.progress.percent) || 0, 0, 100);
      const label = item.kind === 'episode' && item.series_title ? `${item.series_title} · S${String(item.season || 0).padStart(2,'0')}E${String(item.episode || 0).padStart(2,'0')}` : kindLabel(item.kind);
      return `<button class="media-resume-card" type="button" data-resume-id="${escapeHtml(item.id)}">
        <img src="${escapeHtml(apiPath(item.art_url))}" data-art-src="${escapeHtml(apiPath(item.art_url))}" alt="" loading="lazy" decoding="async" fetchpriority="low" width="288" height="216">
        <span class="media-resume-copy"><span>${escapeHtml(label)}</span><strong>${escapeHtml(itemTitle(item))}</strong><small>${escapeHtml(`${formatPosition(item.progress.position)} / ${formatPosition(item.progress.duration || item.duration)}`)}</small></span>
        <span class="media-progress" style="--progress:${progress}%"><i></i></span>
      </button>`;
    }).join('');
    scheduleArtworkRefresh(rail);
  }

  function scanSummaryText(summary){
    if(!summary||typeof summary!=='object')return '';
    if(summary.cancelled)return t('scanCancelled');
    if(summary.error)return String(summary.error);
    let text=tf('scanSummary',{seen:Number(summary.seen)||0,added:Number(summary.added)||0,changed:Number(summary.changed)||0,removed:Number(summary.removed)||0,skipped:Number(summary.skipped)||0});
    const errors=Array.isArray(summary.errors)?summary.errors:[];
    if(errors.length){const first=errors[0]||{};text+=` · ${errors.length} error${errors.length===1?'':'s'}${first.path?`: ${first.path}`:''}`;}
    return text;
  }

  function renderStatus(status) {
    state.status = status;
    const counts = status.counts || {};
    $('countMovies').textContent = counts.movie || 0;
    $('countSeries').textContent = counts.series || 0;
    $('countPhotos').textContent = counts.photo || 0;
    $('countAudio').textContent = (counts.music || 0) + (counts.recording || 0);
    $('sideAll').textContent = counts.total || 0;
    $('sideMovies').textContent = counts.movie || 0;
    $('sideSeries').textContent = counts.series || 0;
    $('sidePhotos').textContent = counts.photo || 0;
    $('sideMusic').textContent = counts.music || 0;
    $('sideRecordings').textContent = counts.recording || 0;
    $('mediaRoot').textContent = status.media_root || '/data/media';
    $('mountInfo').textContent = status.mount && status.mount.device && status.mount.device !== '--' ? `${status.mount.device} · ${status.mount.filesystem || '--'}` : (status.root_exists ? 'local filesystem' : '--');
    const sourceState = $('mediaSourceState');
    sourceState.textContent = status.root_exists && status.root_readable ? t('connected') : t('missing');
    sourceState.className = `media-source-state ${status.root_exists && status.root_readable ? 'online' : 'offline'}`;
    $('storageFree').textContent = status.storage && status.storage.free_display || '--';
    const used = clamp(Number(status.storage && status.storage.percent) || 0, 0, 100);
    $('storageRing').style.setProperty('--used', `${used * 3.6}deg`);
    $('lastScan').textContent = formatRelativeDate(status.last_scan);
    const cache=status.cache||{};
    $('mediaIndexSize').textContent=cache.database_display||'--';
    $('mediaArtworkCache').textContent=cache.artwork_display?`${cache.artwork_display} · ${Number(cache.artwork_files)||0}`:'--';

    const badge = $('mediaLiveBadge');
    badge.className = 'media-live-badge online';
    $('mediaLiveText').textContent = t('online');
    window.BothyActivity?.observe('media',status);
    const scan = status.scan || {};
    const scanState = $('scanState');
    const scanButton = $('scanLibrary');
    const scanSummary=$('mediaScanSummary');
    if (scan.running) {
      const current=String(scan.current||'').split('/').pop()||t('scanning');
      scanState.className = 'media-scan-state active';
      scanState.textContent = tf('scanCurrent',{phase:scan.phase||t('scanning'),seen:scan.seen||0,current});
      scanButton.disabled = state.scanCancelPending;
      scanButton.classList.add('is-cancel');
      scanButton.querySelector('.media-icon').textContent='×';
      scanButton.querySelector('span:last-child').textContent = state.scanCancelPending?t('cancellingScan'):t('cancelScan');
      scanSummary.className='media-scan-summary is-active';
      scanSummary.textContent=tf('scanSummary',{seen:scan.seen||0,added:scan.added||0,changed:scan.changed||0,removed:0,skipped:scan.skipped||0});
      if (!state.scanWasRunning) state.scanWasRunning = true;
    } else {
      const summary=scan.last_summary||status.last_scan_summary;
      scanState.className = 'media-scan-state';
      scanState.textContent = '';
      scanButton.disabled = false;
      scanButton.classList.remove('is-cancel');
      scanButton.querySelector('.media-icon').textContent='↻';
      scanButton.querySelector('span:last-child').textContent = t('scan');
      scanSummary.textContent=scanSummaryText(summary);
      scanSummary.className=`media-scan-summary${summary&&summary.error?' is-error':''}`;
      if (state.scanWasRunning) {
        state.scanWasRunning = false;state.scanCancelPending=false;
        const cancelled=Boolean(scan.cancelled||(summary&&summary.cancelled));
        toast(cancelled?t('scanCancelled'):(scan.error?scan.error:t('scanDone')),scan.error?'error':'ok');
        loadLibrary(false);
      }
    }
  }

  function renderOffline(error) {
    state.offline = true;
    state.status = null;
    const badge = $('mediaLiveBadge');
    badge.className = 'media-live-badge offline';
    $('mediaLiveText').textContent = t('offline');
    $('scanLibrary').disabled = true;
    $('scanState').textContent = '';
    $('offlineText').textContent = `${t('offlineHelp')} ${error && error.message ? error.message : ''}`.trim();
    renderItems();
  }

  function updateLibraryHeading() {
    let title = t('recentlyIndexed');
    let kicker = t('localCollection');
    if (state.query) { title = t('searchResults'); kicker = `“${state.query}”`; }
    else if (state.filter === 'movie') title = t('movieLibrary');
    else if (state.filter === 'series') title = t('seriesLibrary');
    else if (state.filter === 'photo') title = t('recentPhotos');
    else if (state.filter === 'music') title = t('musicLibrary');
    else if (state.filter === 'recording') title = t('recordingsTitle');
    else if (state.filter === 'favorite') title = t('favoritesTitle');
    $('libraryKicker').textContent = kicker;
    $('libraryTitle').textContent = title;
  }

  async function loadStatus() {
    try {
      const status = await request('/status');
      state.offline = false;
      renderStatus(status);
      return status;
    } catch (error) {
      renderOffline(error);
      throw error;
    }
  }

  async function loadItems() {
    const token = ++state.itemRequestToken;
    const params = new URLSearchParams({kind:state.filter, limit:'180'});
    if (state.query) params.set('q', state.query);
    const data = await request(`/items?${params}`);
    if (token !== state.itemRequestToken) return;
    state.items = data.items || [];
    state.renderLimit = Math.min(state.pageSize, state.items.length);
    renderItems(true, false);
  }

  async function loadContinue() {
    try {
      const data = await request('/continue?limit=12');
      state.continueItems = data.items || [];
      renderContinue();
    } catch {
      state.continueItems = [];
      renderContinue();
    }
  }

  window.addEventListener('bothyTrashChanged',()=>loadLibrary(false));
  async function loadLibrary(showLoading = true) {
    if (showLoading) {
      $('mediaLoading').hidden = false;
      $('mediaGrid').hidden = true;
      $('mediaEmpty').hidden = true;
      $('mediaOffline').hidden = true;
    }
    updateLibraryHeading();
    try {
      const status = await loadStatus();
      if (!status.root_exists || !status.root_readable) {
        state.items = [];
        renderItems();
        return;
      }
      await Promise.all([loadItems(), loadContinue()]);
    } catch {
      state.items = [];
      renderItems();
    }
  }

  function setFilter(filter) {
    state.filter = filter;
    $$('.media-chip').forEach(button => button.classList.toggle('active', button.dataset.filter === filter));
    $$('.media-side-item').forEach(button => button.classList.toggle('active', button.dataset.sideFilter === filter));
    updateLibraryHeading();
    loadItems().catch(error => renderOffline(error));
  }

  function debounce(fn, delay) {
    let timer;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
  }

  const handleSearch = debounce(() => {
    state.query = $('mediaSearch').value.trim();
    updateLibraryHeading();
    loadItems().catch(error => renderOffline(error));
  }, 240);

  async function startScan() {
    const button = $('scanLibrary');
    if(state.status&&state.status.scan&&state.status.scan.running){await cancelScan();return;}
    button.disabled = true;
    try {
      const data = await protectedRequest('/scan', {});
      state.scanWasRunning = true;
      toast(data.started ? t('scanStarted') : t('scanBusy'));
      await loadStatus();
    } catch (error) {
      button.disabled = false;
      toast(`${t('scanFailed')} ${error.message}`, 'error');
    }
  }

  async function cancelScan(){
    const button=$('scanLibrary');state.scanCancelPending=true;button.disabled=true;button.querySelector('span:last-child').textContent=t('cancellingScan');
    try{const data=await protectedRequest('/scan/cancel',{},10000);if(!data.cancel_requested)toast(t('scanDone'));await loadStatus();}
    catch(error){state.scanCancelPending=false;button.disabled=false;toast(`${t('scanCancelFailed')} ${error.message}`,'error');}
  }

  async function toggleFavorite(id, enabled, button) {
    try {
      await protectedRequest('/favorite', {id, enabled});
      const item = state.items.find(entry => entry.id === id);
      if (item) item.favorite = enabled;
      const continued = state.continueItems.find(entry => entry.id === id);
      if (continued) continued.favorite = enabled;
      if (state.selected && state.selected.id === id) state.selected.favorite = enabled;
      if (button) {
        button.classList.toggle('active', enabled);
        button.textContent = enabled ? '★' : '☆';
        button.setAttribute('aria-label', enabled ? t('removeFavorite') : t('favorite'));
      }
      if (state.filter === 'favorite' && !enabled) await loadItems();
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function detailMeta(item) {
    return itemMeta(item).join(' · ');
  }

  function techCell(label, value) {
    return `<div><span>${escapeHtml(label)}</span><strong title="${escapeHtml(value || '--')}">${escapeHtml(value || '--')}</strong></div>`;
  }

  async function openDetailByCard(card) {
    if (card.dataset.kind === 'series') return openSeries(card.dataset.series || '');
    return openItem(card.dataset.id);
  }

  async function openItem(id) {
    try {
      const data = await request(`/item/${encodeURIComponent(id)}`);
      const item = data.item;
      window.BothyActivity?.visit('/media/#item='+encodeURIComponent(id), item.title);
      state.selected = item;
      $('detailBackdrop').hidden = false;
      document.body.style.overflow = 'hidden';
      const photo = item.kind === 'photo';
      $('mediaDetail').classList.toggle('is-photo', photo);
      $('detailArt').src = apiPath(photo ? item.file_url : item.art_url);
      if (photo) delete $('detailArt').dataset.artSrc;
      else $('detailArt').dataset.artSrc = apiPath(item.art_url);
      delete $('detailArt').dataset.artRefreshBound;
      $('detailArt').alt = itemTitle(item);
      scheduleArtworkRefresh($('mediaDetail'));
      $('detailKind').textContent = kindLabel(item.kind);
      $('detailKicker').textContent = item.kind === 'episode' && item.series_title ? item.series_title : '';
      $('detailTitle').textContent = itemTitle(item);
      $('detailMeta').textContent = detailMeta(item);
      $('detailPath').textContent = item.relpath || '';
      $('detailPath').hidden = !item.relpath;
      const favorite = $('favoriteButton');
      favorite.hidden = false;
      favorite.classList.toggle('active', Boolean(item.favorite));
      favorite.textContent = item.favorite ? '★' : '☆';
      favorite.setAttribute('aria-label', item.favorite ? t('removeFavorite') : t('favorite'));
      const tech = [];
      if (!photo && item.duration) tech.push(techCell(t('duration'), formatDuration(item.duration)));
      if (item.width && item.height) tech.push(techCell(t('resolution'), `${item.width}×${item.height}`));
      if (!photo && item.video_codec) tech.push(techCell(t('video'), item.video_codec.toUpperCase()));
      if (!photo && item.audio_codec) tech.push(techCell(t('audioCodec'), item.audio_codec.toUpperCase()));
      tech.push(techCell(t('format'), String(item.container || '').toUpperCase()));
      tech.push(techCell(t('size'), item.size_display || '--'));
      $('detailTech').innerHTML = tech.join('');
      const progress = item.progress || {};
      const actionLabel = photo ? t('viewPhoto') : progress.position > 5 && !progress.completed ? `${t('resumeFrom')} ${formatPosition(progress.position)}` : t('play');
      // BOTHY_MEDIA_DELETE_V1: Delete beside Play, asked once more before anything goes.
      $('detailActions').innerHTML = `<button class="media-btn primary" type="button" data-detail-play="${escapeHtml(item.id)}">${photo ? '' : '<span aria-hidden="true">▶</span>'}<span>${escapeHtml(actionLabel)}</span></button>`
        + `<button class="media-btn danger media-delete" type="button" data-cd-icon="delete" data-detail-delete="${escapeHtml(item.id)}"><span>${escapeHtml(t('deleteItem'))}</span></button>`;
      $('episodeWrap').hidden = true;
      const compat = $('compatNotice');
      compat.hidden = photo || item.play_mode !== 'convert';
      compat.textContent = !compat.hidden ? t('convertWhilePlaying') : '';
      $('closeDetail').focus({preventScroll:true});
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  async function openSeries(name) {
    try {
      const data = await request(`/series?name=${encodeURIComponent(name)}`);
      const item = data.item;
      window.BothyActivity?.visit('/media/#series='+encodeURIComponent(name), name);
      state.selected = item;
      $('detailBackdrop').hidden = false;
      document.body.style.overflow = 'hidden';
      $('mediaDetail').classList.remove('is-photo');
      $('detailArt').src = apiPath(item.art_url);
      $('detailArt').dataset.artSrc = apiPath(item.art_url);
      delete $('detailArt').dataset.artRefreshBound;
      $('detailArt').alt = item.title;
      scheduleArtworkRefresh($('mediaDetail'));
      $('detailKind').textContent = t('series');
      $('detailKicker').textContent = '';
      $('detailTitle').textContent = item.title;
      $('detailMeta').textContent = `${counted(item.season_count, 'season')} · ${counted(item.episode_count, 'episode')}`;
      $('detailPath').hidden = true;
      $('favoriteButton').hidden = true;
      $('detailTech').innerHTML = techCell(t('seasons'), String(item.season_count)) + techCell(t('episodes'), String(item.episode_count));
      $('detailActions').innerHTML = '';
      $('compatNotice').hidden = true;
      renderSeries(item);
      $('closeDetail').focus({preventScroll:true});
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function renderSeries(series) {
    const wrap = $('episodeWrap');
    const keys = Object.keys(series.seasons || {}).sort((a,b)=>Number(a)-Number(b));
    state.currentSeason = state.currentSeason && keys.includes(state.currentSeason) ? state.currentSeason : keys[0];
    $('seasonTabs').innerHTML = keys.map(key => `<button type="button" class="${key === state.currentSeason ? 'active' : ''}" data-season="${escapeHtml(key)}">${escapeHtml(`${t('season')} ${Number(key) || '–'}`)}</button>`).join('');
    const episodes = (series.seasons && series.seasons[state.currentSeason]) || [];
    $('episodeList').innerHTML = episodes.map(item => {
      const progress = item.progress || {};
      const status = progress.position > 5 && !progress.completed ? `${t('resumeFrom')} ${formatPosition(progress.position)}` : formatDuration(item.duration);
      return `<button class="media-episode" type="button" data-episode-id="${escapeHtml(item.id)}">
        <span class="media-episode-num">E${String(item.episode || 0).padStart(2,'0')}</span>
        <span class="media-episode-copy"><strong>${escapeHtml(itemTitle(item))}</strong><span>${escapeHtml(status)}</span></span>
        <span class="media-episode-play">▶</span>
      </button>`;
    }).join('');
    wrap.hidden = false;
  }

  function reopenSelectedSilently() {
    if (!state.selected) return;
    if (state.selected.kind === 'series') renderSeries(state.selected);
    else {
      $('detailKind').textContent = kindLabel(state.selected.kind);
      $('detailMeta').textContent = detailMeta(state.selected);
    }
  }

  function closeDetail() {
    $('detailBackdrop').hidden = true;
    state.selected = null;
    state.currentSeason = null;
    if ($('playerLayer').hidden && $('folderModal').hidden) document.body.style.overflow = '';
  }

  function closeFolder() {
    $('folderModal').hidden = true;
    if ($('playerLayer').hidden && $('detailBackdrop').hidden) document.body.style.overflow = '';
  }

  function showFolder() {
    $('folderModal').hidden = false;
    document.body.style.overflow = 'hidden';
    $('closeFolder').focus({preventScroll:true});
  }

  async function playItem(id) {
    try {
      let item = state.selected && state.selected.id === id ? state.selected : null;
      if (!item || !item.file_url) {
        const data = await request(`/item/${encodeURIComponent(id)}`);
        item = data.item;
      }
      state.activeItem = item;
      $('playerLayer').hidden = false;
      document.body.classList.add('media-playing');
      document.body.style.overflow = 'hidden';
      $('playerTitle').textContent = itemTitle(item);
      $('playerKicker').textContent = item.kind === 'episode' && item.series_title ? `${item.series_title} · S${String(item.season || 0).padStart(2,'0')}E${String(item.episode || 0).padStart(2,'0')}` : kindLabel(item.kind).toUpperCase();
      $('playerInfo').textContent = detailMeta(item);
      const stage = $('playerStage');
      stage.innerHTML = '';
      const fileUrl = apiPath(item.file_url);
      let media;
      if (item.kind === 'photo') {
        media = document.createElement('img');
        media.src = fileUrl;
        media.alt = itemTitle(item);
      } else {
        // BOTHY_MEDIA_PLAYER_V3: own controls; what the browser can't play comes repackaged or converted.
        media = window.BothyMediaPlayer.mount(stage, item, {
          url: apiPath(item.play_url || item.file_url),
          subtitles: (item.subtitles || []).map(track => ({...track, url: apiPath(track.url)})),
          onSubtitleError: () => toast(t('subtitleFailed'), 'error'),
        });
      }
      if (media instanceof HTMLElement && !stage.contains(media)) stage.appendChild(media);
      state.activeMedia = media && typeof media.play === 'function' ? media : null;
      if (state.activeMedia) {
        const progress = item.progress || {};
        state.activeMedia.addEventListener('loadedmetadata', () => {
          if (progress.position > 5 && progress.position < state.activeMedia.duration * .95) {
            try { state.activeMedia.currentTime = progress.position; } catch {}
          }
        }, {once:true});
        state.activeMedia.addEventListener('timeupdate', () => {
          const now = Date.now();
          if (now - state.progressTimer > 15000) {
            state.progressTimer = now;
            saveProgress(false);
          }
        });
        state.activeMedia.addEventListener('ended', () => saveProgress(true));
        state.activeMedia.addEventListener('error', () => toast(t('playFailed'), 'error'));
      }
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  async function saveProgress(completed = false) {
    const media = state.activeMedia;
    const item = state.activeItem;
    if (!media || !item || !Number.isFinite(media.currentTime)) return;
    try {
      await protectedRequest('/progress', {id:item.id, position:media.currentTime, duration:Number.isFinite(media.duration) ? media.duration : item.duration || 0, completed}, 6000);
      if (item.progress) {
        item.progress.position = media.currentTime;
        item.progress.duration = Number.isFinite(media.duration) ? media.duration : item.duration || 0;
        item.progress.completed = completed;
      }
    } catch {}
  }

  // BOTHY_MEDIA_DELETE_V1: asks in a popup, then deletes through the Settings gateway (the PIN on other devices).
  function confirmDelete(id) {
    const item = state.selected && state.selected.id === id ? state.selected : {id, title: ''};
    const dialog = document.createElement('dialog');
    dialog.className = 'media-confirm';
    dialog.setAttribute('aria-labelledby', 'mediaConfirmTitle');
    dialog.innerHTML = `<h2 id="mediaConfirmTitle">${escapeHtml(t('deleteTitle'))}</h2>
      <p>${escapeHtml(t('deleteText').replace('{name}', itemTitle(item) || item.relpath || ''))}</p>
      <p class="media-confirm-error" role="alert" hidden></p>
      <footer><button class="media-btn" type="button" data-confirm-cancel>${escapeHtml(t('cancelDelete'))}</button>
      <button class="media-btn danger" type="button" data-confirm-delete>${escapeHtml(t('deleteConfirm'))}</button></footer>`;
    const error = dialog.querySelector('.media-confirm-error');
    dialog.querySelector('[data-confirm-cancel]').addEventListener('click', () => dialog.close());
    dialog.querySelector('[data-confirm-delete]').addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      error.hidden = true;
      try {
        await protectedRequest('/delete', {id}, 20000);
        dialog.close();
        closeDetail();
        toast(t('deleted'), 'ok');
        window.dispatchEvent(new Event('bothyTrashChanged'));
      } catch (failure) {
        error.textContent = failure.message;
        error.hidden = false;
        button.disabled = false;
      }
    });
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('[data-confirm-cancel]').focus();
  }

  function closePlayer() {
    saveProgress(false);
    if (state.activeMedia) {
      try { state.activeMedia.pause(); state.activeMedia.removeAttribute('src'); state.activeMedia.load(); } catch {}
    }
    $('playerStage').innerHTML = '';
    $('playerLayer').hidden = true;
    document.body.classList.remove('media-playing');
    state.activeMedia = null;
    state.activeItem = null;
    if ($('detailBackdrop').hidden && $('folderModal').hidden) document.body.style.overflow = '';
    loadContinue();
  }

  function setView(view) {
    state.view = view === 'list' ? 'list' : 'grid';
    localStorage.setItem('bothy.media.view', state.view);
    const grid = $('mediaGrid');
    grid.classList.toggle('list', state.view === 'list');
    $('gridView').classList.toggle('active', state.view === 'grid');
    $('listView').classList.toggle('active', state.view === 'list');
  }

  function scheduleStatusPoll(delay) {
    clearTimeout(state.pollTimer);
    const base = document.hidden || !$('playerLayer').hidden ? 30000 : (state.status && state.status.scan && state.status.scan.running ? 2500 : 15000);
    state.pollTimer = setTimeout(async () => {
      if (!document.hidden && $('playerLayer').hidden) {
        try { await loadStatus(); } catch {}
      }
      scheduleStatusPoll();
    }, Number.isFinite(delay) ? delay : base);
  }

  function bindEvents() {
    $('mediaSearch').addEventListener('input', handleSearch);
    $('mediaFilters')?.addEventListener('click', event => {
      const button = event.target.closest('[data-filter]');
      if (button) setFilter(button.dataset.filter);
    });
    document.querySelector('.media-sidebar').addEventListener('click', event => {
      const button = event.target.closest('[data-side-filter]');
      if (button) setFilter(button.dataset.sideFilter);
    });
    $('gridView').addEventListener('click', () => setView('grid'));
    $('listView').addEventListener('click', () => setView('list'));
    $('scanLibrary').addEventListener('click', startScan);
    $('emptyScan').addEventListener('click', startScan);
    $('retryMedia').addEventListener('click', () => loadLibrary(true));
    $('openMediaFolder').addEventListener('click', showFolder);
    $('closeFolder').addEventListener('click', closeFolder);
    $('folderModal').addEventListener('click', event => { if (event.target === $('folderModal')) closeFolder(); });
    $('closeDetail').addEventListener('click', closeDetail);
    $('detailBackdrop').addEventListener('click', event => { if (event.target === $('detailBackdrop')) closeDetail(); });
    $('closePlayer').addEventListener('click', closePlayer);
    $('playerLayer').addEventListener('click', event => { if (event.target === $('playerLayer')) closePlayer(); });
    $('resumeHero').addEventListener('click', () => { if (state.heroResume) playItem(state.heroResume.id); });
    $('clearSearchResume').addEventListener('click', () => { $('mediaSearch').value=''; state.query=''; setFilter('all'); });
    $('favoriteButton').addEventListener('click', () => {
      if (state.selected && state.selected.kind !== 'series') toggleFavorite(state.selected.id, !state.selected.favorite, $('favoriteButton'));
    });
    $('detailActions').addEventListener('click', event => {
      const button = event.target.closest('[data-detail-play]');
      if (button) playItem(button.dataset.detailPlay);
      const remove = event.target.closest('[data-detail-delete]');
      if (remove) confirmDelete(remove.dataset.detailDelete);
    });
    $('seasonTabs').addEventListener('click', event => {
      const button = event.target.closest('[data-season]');
      if (!button || !state.selected || state.selected.kind !== 'series') return;
      state.currentSeason = button.dataset.season;
      renderSeries(state.selected);
    });
    $('episodeList').addEventListener('click', event => {
      const button = event.target.closest('[data-episode-id]');
      if (button) playItem(button.dataset.episodeId);
    });
    $('continueRail').addEventListener('click', event => {
      const button = event.target.closest('[data-resume-id]');
      if (button) playItem(button.dataset.resumeId);
    });
    $('mediaGrid').addEventListener('click', event => {
      const favorite = event.target.closest('[data-favorite-id]');
      if (favorite) {
        event.stopPropagation();
        const item = state.items.find(entry => entry.id === favorite.dataset.favoriteId);
        toggleFavorite(favorite.dataset.favoriteId, !(item && item.favorite), favorite);
        return;
      }
      const card = event.target.closest('.media-card');
      if (card) openDetailByCard(card);
    });
    $('mediaGrid').addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.classList.contains('media-card')) {
        event.preventDefault(); openDetailByCard(event.target);
      }
    });
    document.addEventListener('keydown', event => {
      const tag = (event.target && event.target.tagName || '').toLowerCase();
      const typing = ['input','textarea','select'].includes(tag) || (event.target && event.target.isContentEditable);
      if (event.key === '/' && !typing && $('playerLayer').hidden && $('detailBackdrop').hidden) {
        event.preventDefault(); $('mediaSearch').focus();
      }
      if (event.key === 'Escape') {
        if (!$('playerLayer').hidden) closePlayer();
        else if (!$('detailBackdrop').hidden) closeDetail();
        else if (!$('folderModal').hidden) closeFolder();
      }
      if (!$('playerLayer').hidden && state.activeMedia && !typing) {
        if (event.code === 'Space') { event.preventDefault(); state.activeMedia.paused ? state.activeMedia.play() : state.activeMedia.pause(); }
        else if (event.key === 'ArrowLeft') { event.preventDefault(); state.activeMedia.currentTime = Math.max(0, state.activeMedia.currentTime - 10); }
        else if (event.key === 'ArrowRight') { event.preventDefault(); state.activeMedia.currentTime = Math.min(state.activeMedia.duration || Infinity, state.activeMedia.currentTime + 10); }
        else if (event.key.toLowerCase() === 'f') {
          event.preventDefault();
          const target = state.activeMedia;
          if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});
          else if (target.requestFullscreen) target.requestFullscreen().catch(()=>{});
        }
        else if (event.key.toLowerCase() === 'm') state.activeMedia.muted = !state.activeMedia.muted;
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) scheduleStatusPoll(250);
      else scheduleStatusPoll();
    });
    // BOTHY_MEDIA_UPLOAD_V1: uploaded files start a scan on the Bothy; follow it and show the library when it's done.
    window.addEventListener('bothy:media-uploaded', () => { state.scanWasRunning = true; scheduleStatusPoll(300); });
    window.addEventListener('beforeunload', () => { saveProgress(false); });
  }

  function boot() {
    document.body.classList.add('media-performance-v2');
    setLanguage(state.lang);
    bindEvents();
    setView(state.view);
    loadLibrary(true);
    scheduleStatusPoll();
    openLinked();
    window.addEventListener('hashchange', openLinked);
  }

  // BOTHY_ITEM_LINKS_V1: /media/#item=<id> and #series=<name> open one thing, as from the search.
  function openLinked() {
    const link = location.hash.match(/^#(item|series)=(.+)$/);
    if (!link) return;
    history.replaceState(null, '', location.pathname + location.search);
    let value = link[2];
    try { value = decodeURIComponent(value); } catch { return; }
    if (link[1] === 'series') openSeries(value); else openItem(value);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
