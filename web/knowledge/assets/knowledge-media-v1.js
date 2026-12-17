/* BOTHY_KNOWLEDGE_MEDIA_V1 */
(() => {
  'use strict';

  const VERSION = '1.5.0';
  let mountGeneration = 0;
  let activeUpload = null;
  let activeJobPoll = null;

  const text = {
    en: {
      title: 'Media',
      lead: 'Local demonstration videos and field-reference clips assigned to this category.',
      libraryTitle: 'Video library',
      searchVideos: 'Search videos',
      allSections: 'All sections',
      sortNewest: 'Newest first',
      sortOldest: 'Oldest first',
      sortTitle: 'Title A–Z',
      sortLargest: 'Largest files',
      sortBy: 'Sort',
      clearFilters: 'Clear filters',
      noMatchesTitle: 'No matching videos',
      noMatchesCopy: 'Try another search term or clear the section filter.',
      oneVideo: 'video',
      manyVideos: 'videos',
      of: 'of',
      uploadDialogTitle: 'Upload a local video',
      uploadDialogLead: 'Choose a video from this device or a computer on your local network.',
      closeDialog: 'Close',
      storageDetails: 'Storage and manual import',
      importedFrom: 'Imported from',
      connecting: 'Connecting…',
      online: 'Media service online',
      offline: 'Media service unavailable',
      uploadVideo: 'Upload video',
      refresh: 'Refresh',
      scanFolder: 'Scan folder',
      hideUploader: 'Close uploader',
      chooseVideo: 'Choose or drop a video or audio file',
      chooseHelp: 'Video: MP4 (H.264/AAC) or WebM is recommended; MOV and MKV playback depends on the installed Chromium codecs. Audio: MP3, M4A, Opus, WAV or FLAC.',
      noFile: 'No video selected',
      titleLabel: 'Title',
      titlePlaceholder: 'Example: Make a feather stick',
      sectionLabel: 'Related section',
      allCategory: 'General category media',
      languageLabel: 'Language',
      neutral: 'Language-neutral',
      english: 'English',
      german: 'German',
      notesLabel: 'Short note',
      notesPlaceholder: 'What does this clip demonstrate?',
      upload: 'Upload to Bothy',
      stopUpload: 'Stop upload',
      uploading: 'Uploading…',
      uploadComplete: 'Upload complete.',
      uploadFailed: 'Upload failed.',
      loading: 'Loading local media…',
      emptyTitle: 'No videos in this category yet',
      emptyCopy: 'Upload a clip here, or copy a supported video into the category folder and select “Scan folder”.',
      play: 'Play',
      remove: 'Remove',
      download: 'Download',
      closePlayer: 'Close player',
      confirmRemove: 'Remove this video from the Knowledge Hub and delete its local file?',
      removed: 'Video removed.',
      scanDone: 'Folder scan complete.',
      fileTooLarge: 'The selected file exceeds the configured upload limit.',
      unsupported: 'Choose an MP4, M4V, WebM, OGV, MOV, or MKV video.',
      serviceHelp: 'The interface is ready, but the local upload service did not answer. Restart it with the button, or on the Bothy:',
      restartService: 'Restart service', restarting: 'Restarting …', restarted: 'The media service is running again.',
      restartFailed: 'The media service was restarted but still does not answer. Check it on the Bothy with: bothy doctor',
      storagePath: 'Persistent category folder',
      storageCopy: 'Videos remain under /data/knowledge during later interface updates and rollbacks.',
      free: 'free',
      items: 'videos',
      uploaded: 'Added',
      section: 'Section',
      sha: 'SHA-256',
      unknown: 'Unknown',
      manualCopy: 'Manual copy example',
      retry: 'Retry connection',
      selected: 'Selected',
      requiredTitle: 'Enter a title before uploading.',
      uploadAborted: 'Upload cancelled.',
      browserUpload: 'Browser upload',
      scannedFile: 'Folder scan',
      playerError: 'This browser could not play the file. Try MP4 with H.264 video and AAC audio, or download it for another player.',
      noNotes: 'No note added.',
      status: 'Status',
      uploadLimit: 'Upload limit',
      version: 'Service',
      importLink: 'Import link',
      closeImport: 'Close link import',
      youtubeTitle: 'Import a YouTube video',
      youtubeLead: 'Save a public YouTube video in this category without re-encoding it.',
      youtubeUrl: 'YouTube link',
      youtubePlaceholder: 'https://www.youtube.com/watch?v=…',
      optionalTitle: 'Title (optional)',
      optionalTitlePlaceholder: 'Leave blank to use the YouTube title',
      qualityLabel: 'Maximum quality',
      quality360: '360p · smallest and most compatible',
      quality720: 'Up to 720p · recommended',
      rightsConfirm: 'I own this video, have permission, or the licence/law allows me to save it.',
      rightsHelp: 'Single public videos only. A local signed-in session may satisfy YouTube’s bot check. Private, members-only, paywalled, or DRM-protected content is not supported.',
      startImport: 'Download to Bothy',
      downloaderReady: 'YouTube import ready',
      downloaderLimited: 'YouTube import available with limited format support',
      downloaderMissing: 'YouTube importer unavailable',
      downloaderMissingHelp: 'Importing from a link needs the download helper (yt-dlp), an optional add-on that is not installed on this Bothy. Installing it needs an internet connection and takes a minute or two.',
      installDownloader: 'Install download helper', installing: 'Installing …', installUnavailable: 'The installer finished, but the media service could not start the download helper.',
      installFailed: 'Could not enable the download helper: {detail}', manualInstall: 'Or on the Bothy:',
      jobQueued: 'Download queued…',
      jobProbing: 'Reading video information…',
      jobDownloading: 'Downloading video…',
      jobIndexing: 'Adding video to the Media library…',
      jobComplete: 'Video imported successfully.',
      jobFailed: 'YouTube import failed.',
      jobCancelled: 'YouTube import cancelled.',
      cancelDownload: 'Cancel download',
      importStarted: 'YouTube import started.',
      importUrlRequired: 'Paste a YouTube video link.',
      rightsRequired: 'Confirm that you are allowed to save this video.',
      anotherDownload: 'Another YouTube download is already running.',
      youtubeImport: 'YouTube import',
      sourceChannel: 'Channel',
      sourceDuration: 'Duration',
      fullSupport: 'Full support',
      limitedSupport: 'Limited support',
      noLive: 'Live and upcoming streams are not supported.',
      updateCommand: 'Update downloader',
      authTitle: 'YouTube access',
      authManage: 'Manage access',
      authClose: 'Close access',
      authConfigured: 'Signed-in session installed',
      authMissing: 'No signed-in session',
      authInvalid: 'Saved session file is invalid',
      authLead: 'YouTube sometimes requires a signed-in browser session for this network. Add a Netscape-format cookies.txt file only when the bot check appears.',
      authStep1: 'Open a private or incognito browser window and sign in to YouTube.',
      authStep2: 'In that same tab, open youtube.com/robots.txt and export only the YouTube cookies as a Netscape cookies.txt file.',
      authStep3: 'Close the private window and do not reopen that session.',
      authSecurity: 'Treat cookies.txt like a password. It stays on this Bothy, is never displayed, and cookies from unrelated sites are discarded during import. Using a YouTube account with yt-dlp can still trigger temporary or permanent account restrictions; use it only when necessary and avoid repeated downloads.',
      authChoose: 'Choose cookies.txt',
      authReplace: 'Replace cookies.txt',
      authRemove: 'Remove session',
      authUploaded: 'YouTube session installed.',
      authRemoved: 'YouTube session removed.',
      authConfirmRemove: 'Remove the saved YouTube session cookies from this Bothy?',
      authWrongFile: 'Choose a Netscape-format cookies.txt file.',
      authFreshHint: 'If YouTube rejects it later, export a fresh private-window session.',
      authStoredAt: 'Stored locally at',
      authUsed: 'Signed-in session used',
      authNotUsed: 'No signed-in session used',
    },
    de: {
      title: 'Medien',
      lead: 'Lokale Demonstrationsvideos und Feldreferenz-Clips für diese Kategorie.',
      libraryTitle: 'Videobibliothek',
      searchVideos: 'Videos durchsuchen',
      allSections: 'Alle Bereiche',
      sortNewest: 'Neueste zuerst',
      sortOldest: 'Älteste zuerst',
      sortTitle: 'Titel A–Z',
      sortLargest: 'Größte Dateien',
      sortBy: 'Sortierung',
      clearFilters: 'Filter löschen',
      noMatchesTitle: 'Keine passenden Videos',
      noMatchesCopy: 'Versuche einen anderen Suchbegriff oder entferne den Bereichsfilter.',
      oneVideo: 'Video',
      manyVideos: 'Videos',
      of: 'von',
      uploadDialogTitle: 'Lokales Video hochladen',
      uploadDialogLead: 'Wähle ein Video von diesem Gerät oder einem Computer im lokalen Netzwerk.',
      closeDialog: 'Schließen',
      storageDetails: 'Speicher und manueller Import',
      importedFrom: 'Importiert von',
      connecting: 'Verbindung wird hergestellt…',
      online: 'Mediendienst online',
      offline: 'Mediendienst nicht erreichbar',
      uploadVideo: 'Video hochladen',
      refresh: 'Aktualisieren',
      scanFolder: 'Ordner scannen',
      hideUploader: 'Uploader schließen',
      chooseVideo: 'Video- oder Audiodatei wählen oder hier ablegen',
      chooseHelp: 'Video: MP4 (H.264/AAC) oder WebM wird empfohlen; die Wiedergabe von MOV und MKV hängt von den Chromium-Codecs ab. Audio: MP3, M4A, Opus, WAV oder FLAC.',
      noFile: 'Kein Video ausgewählt',
      titleLabel: 'Titel',
      titlePlaceholder: 'Beispiel: Feather Stick herstellen',
      sectionLabel: 'Zugehöriger Bereich',
      allCategory: 'Allgemeines Kategoriemedium',
      languageLabel: 'Sprache',
      neutral: 'Sprachneutral',
      english: 'Englisch',
      german: 'Deutsch',
      notesLabel: 'Kurze Notiz',
      notesPlaceholder: 'Was zeigt dieser Clip?',
      upload: 'Auf Bothy hochladen',
      stopUpload: 'Upload stoppen',
      uploading: 'Upload läuft…',
      uploadComplete: 'Upload abgeschlossen.',
      uploadFailed: 'Upload fehlgeschlagen.',
      loading: 'Lokale Medien werden geladen…',
      emptyTitle: 'Noch keine Videos in dieser Kategorie',
      emptyCopy: 'Lade hier einen Clip hoch oder kopiere ein unterstütztes Video in den Kategorieordner und wähle „Ordner scannen“.',
      play: 'Abspielen',
      remove: 'Entfernen',
      download: 'Herunterladen',
      closePlayer: 'Player schließen',
      confirmRemove: 'Dieses Video aus der Wissensbasis entfernen und die lokale Datei löschen?',
      removed: 'Video entfernt.',
      scanDone: 'Ordnerscan abgeschlossen.',
      fileTooLarge: 'Die ausgewählte Datei überschreitet das eingestellte Upload-Limit.',
      unsupported: 'Wähle ein MP4-, M4V-, WebM-, OGV-, MOV- oder MKV-Video.',
      serviceHelp: 'Die Oberfläche ist bereit, aber der lokale Upload-Dienst antwortet nicht. Starte ihn mit dem Knopf neu, oder auf dem Bothy:',
      restartService: 'Dienst neu starten', restarting: 'Startet neu …', restarted: 'Der Mediendienst läuft wieder.',
      restartFailed: 'Der Mediendienst wurde neu gestartet, antwortet aber noch nicht. Prüfe ihn auf dem Bothy mit: bothy doctor',
      storagePath: 'Dauerhafter Kategorieordner',
      storageCopy: 'Videos bleiben bei späteren Interface-Updates und Rollbacks unter /data/knowledge erhalten.',
      free: 'frei',
      items: 'Videos',
      uploaded: 'Hinzugefügt',
      section: 'Bereich',
      sha: 'SHA-256',
      unknown: 'Unbekannt',
      manualCopy: 'Beispiel für manuelles Kopieren',
      retry: 'Verbindung erneut versuchen',
      selected: 'Ausgewählt',
      requiredTitle: 'Gib vor dem Hochladen einen Titel ein.',
      uploadAborted: 'Upload abgebrochen.',
      browserUpload: 'Browser-Upload',
      scannedFile: 'Ordnerscan',
      playerError: 'Dieser Browser konnte die Datei nicht abspielen. Nutze möglichst MP4 mit H.264-Video und AAC-Audio oder lade sie für einen anderen Player herunter.',
      noNotes: 'Keine Notiz hinzugefügt.',
      status: 'Status',
      uploadLimit: 'Upload-Limit',
      version: 'Dienst',
      importLink: 'Link importieren',
      closeImport: 'Link-Import schließen',
      youtubeTitle: 'YouTube-Video importieren',
      youtubeLead: 'Ein öffentliches YouTube-Video ohne Neucodierung in dieser Kategorie speichern.',
      youtubeUrl: 'YouTube-Link',
      youtubePlaceholder: 'https://www.youtube.com/watch?v=…',
      optionalTitle: 'Eigener Titel (optional)',
      optionalTitlePlaceholder: 'Leer lassen, um den YouTube-Titel zu verwenden',
      qualityLabel: 'Maximale Qualität',
      quality360: '360p · kleinste und kompatibelste Datei',
      quality720: 'Bis 720p · empfohlen',
      rightsConfirm: 'Ich besitze dieses Video, habe die Erlaubnis zum Speichern oder eine Lizenz bzw. das Gesetz erlaubt es.',
      rightsHelp: 'Nur einzelne öffentliche Videos. Eine lokal gespeicherte Anmeldung kann die YouTube-Botprüfung erfüllen. Private, kostenpflichtige, DRM-geschützte oder nur für Mitglieder bestimmte Inhalte werden nicht unterstützt.',
      startImport: 'Auf Bothy herunterladen',
      downloaderReady: 'YouTube-Import bereit',
      downloaderLimited: 'YouTube-Import mit eingeschränkter Formatauswahl verfügbar',
      downloaderMissing: 'YouTube-Import nicht verfügbar',
      downloaderMissingHelp: 'Zum Importieren über einen Link braucht es den Download-Helfer (yt-dlp), einen optionalen Zusatz, der auf diesem Bothy nicht installiert ist. Die Installation braucht eine Internetverbindung und dauert ein, zwei Minuten.',
      installDownloader: 'Download-Helfer installieren', installing: 'Wird installiert …', installUnavailable: 'Die Installation ist abgeschlossen, aber der Mediendienst konnte den Download-Helfer nicht starten.',
      installFailed: 'Der Download-Helfer konnte nicht aktiviert werden: {detail}', manualInstall: 'Oder auf dem Bothy:',
      jobQueued: 'Download eingereiht…',
      jobProbing: 'Videoinformationen werden gelesen…',
      jobDownloading: 'Video wird heruntergeladen…',
      jobIndexing: 'Video wird der Medienbibliothek hinzugefügt…',
      jobComplete: 'Video erfolgreich importiert.',
      jobFailed: 'YouTube-Import fehlgeschlagen.',
      jobCancelled: 'YouTube-Import abgebrochen.',
      cancelDownload: 'Download abbrechen',
      importStarted: 'YouTube-Import gestartet.',
      importUrlRequired: 'Füge einen YouTube-Videolink ein.',
      rightsRequired: 'Bestätige, dass du dieses Video speichern darfst.',
      anotherDownload: 'Ein anderer YouTube-Download läuft bereits.',
      youtubeImport: 'YouTube-Import',
      sourceChannel: 'Kanal',
      sourceDuration: 'Dauer',
      fullSupport: 'Volle Unterstützung',
      limitedSupport: 'Eingeschränkte Unterstützung',
      noLive: 'Live- und bevorstehende Streams werden nicht unterstützt.',
      updateCommand: 'Downloader aktualisieren',
      authTitle: 'YouTube-Zugriff',
      authManage: 'Zugriff verwalten',
      authClose: 'Zugriff schließen',
      authConfigured: 'Angemeldete Sitzung installiert',
      authMissing: 'Keine angemeldete Sitzung',
      authInvalid: 'Gespeicherte Sitzungsdatei ist ungültig',
      authLead: 'YouTube verlangt für dieses Netzwerk manchmal eine angemeldete Browsersitzung. Füge nur bei der Botprüfung eine cookies.txt-Datei im Netscape-Format hinzu.',
      authStep1: 'Öffne ein privates oder Inkognito-Browserfenster und melde dich bei YouTube an.',
      authStep2: 'Öffne im selben Tab youtube.com/robots.txt und exportiere nur die YouTube-Cookies als Netscape-cookies.txt.',
      authStep3: 'Schließe das private Fenster und öffne diese Sitzung nicht erneut.',
      authSecurity: 'Behandle cookies.txt wie ein Passwort. Die Datei bleibt auf diesem Bothy, wird nie angezeigt und Cookies anderer Webseiten werden beim Import verworfen. Die Nutzung eines YouTube-Kontos mit yt-dlp kann trotzdem zu vorübergehenden oder dauerhaften Kontobeschränkungen führen; nutze sie nur bei Bedarf und vermeide wiederholte Downloads.',
      authChoose: 'cookies.txt auswählen',
      authReplace: 'cookies.txt ersetzen',
      authRemove: 'Sitzung entfernen',
      authUploaded: 'YouTube-Sitzung installiert.',
      authRemoved: 'YouTube-Sitzung entfernt.',
      authConfirmRemove: 'Die gespeicherten YouTube-Sitzungscookies von diesem Bothy entfernen?',
      authWrongFile: 'Wähle eine cookies.txt-Datei im Netscape-Format.',
      authFreshHint: 'Wenn YouTube sie später ablehnt, exportiere eine neue private Sitzung.',
      authStoredAt: 'Lokal gespeichert unter',
      authUsed: 'Angemeldete Sitzung verwendet',
      authNotUsed: 'Keine angemeldete Sitzung verwendet',

    }
  };

  const allowedExtensions = new Set(['mp4', 'm4v', 'webm', 'ogv', 'ogg', 'mov', 'mkv']);

  function tr(lang, key) {
    return text[lang]?.[key] || text.en[key] || key;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
  }

  function apiBase() {
    if (typeof window.KNOWLEDGE_MEDIA_API_BASE === 'string' && window.KNOWLEDGE_MEDIA_API_BASE) {
      return window.KNOWLEDGE_MEDIA_API_BASE.replace(/\/$/, '');
    }
    const config = window.KNOWLEDGE_MEDIA_CONFIG || {};
    if (typeof config.base === 'string' && config.base) {
      return config.base.replace(/\/$/, '');
    }
    const host = location.hostname || '127.0.0.1';
    const scheme = location.protocol === 'https:' ? 'https:' : 'http:';
    const port = Number(config.port) || 8097;
    return `${scheme}//${host}:${port}`;
  }

  function icon(name) {
    return `<svg class="kh-icon" aria-hidden="true"><use href="#kh-icon-${escapeHtml(name)}"></use></svg>`;
  }

  function formatBytes(value) {
    let bytes = Number(value) || 0;
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
    let index = 0;
    while (bytes >= 1024 && index < units.length - 1) { bytes /= 1024; index += 1; }
    const digits = index === 0 || bytes >= 100 ? 0 : bytes >= 10 ? 1 : 2;
    return `${bytes.toFixed(digits)} ${units[index]}`;
  }

  function formatDate(value, lang) {
    const date = new Date(value || 0);
    if (Number.isNaN(date.getTime())) return tr(lang, 'unknown');
    return new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    }).format(date);
  }

  function formatDuration(value) {
    const total = Math.max(0, Math.round(Number(value) || 0));
    if (!total) return '';
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  function sectionsOptions(sections, lang) {
    const base = `<option value="">${escapeHtml(tr(lang, 'allCategory'))}</option>`;
    return base + sections.map(section => `<option value="${escapeHtml(section.id)}">${escapeHtml(section.title)}</option>`).join('');
  }


  function filterSectionOptions(sections, lang) {
    const base = `<option value="">${escapeHtml(tr(lang, 'allSections'))}</option>`;
    return base + sections.map(section => `<option value="${escapeHtml(section.id)}">${escapeHtml(section.title)}</option>`).join('');
  }

  function videoCountText(lang, shown, total) {
    const noun = total === 1 ? tr(lang, 'oneVideo') : tr(lang, 'manyVideos');
    if (shown !== total) return `${shown} ${tr(lang, 'of')} ${total} ${noun}`;
    return `${total} ${noun}`;
  }

  function openModal(root, name, focusSelector) {
    const modal = root.querySelector(`[data-media-${name}-modal]`);
    if (!modal) return;
    root._mediaReturnFocus = document.activeElement;
    modal.hidden = false;
    document.documentElement.classList.add('kh-media-modal-open');
    requestAnimationFrame(() => {
      const target = modal.querySelector(focusSelector || 'button, input, select, textarea, [tabindex]');
      if (target && typeof target.focus === 'function') target.focus();
    });
  }

  function closeModal(root, name, {restoreFocus = true} = {}) {
    const modal = root.querySelector(`[data-media-${name}-modal]`);
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (!root.querySelector('.kh-media-modal:not([hidden])')) {
      document.documentElement.classList.remove('kh-media-modal-open');
    }
    if (restoreFocus && root._mediaReturnFocus && typeof root._mediaReturnFocus.focus === 'function') {
      try { root._mediaReturnFocus.focus(); } catch (_) {}
    }
    root._mediaReturnFocus = null;
  }

  function closeAllModals(root) {
    ['link', 'upload', 'player'].forEach(name => closeModal(root, name, {restoreFocus:false}));
    document.documentElement.classList.remove('kh-media-modal-open');
  }

  function renderShell(config) {
    function importHeader(name, id, title, lead) {
      return `<header class="kh-media-dialog-head">
              <div>
                <h3 id="khMedia${id}Title">${escapeHtml(tr(lang, title))}</h3>
                <p id="khMedia${id}Lead">${escapeHtml(tr(lang, lead))}</p>
              </div>
              <button class="kh-icon-button" type="button" data-media-modal-close="${name}" data-cd-icon="close" title="${escapeHtml(tr(lang, 'closeDialog'))}" aria-label="${escapeHtml(tr(lang, 'closeDialog'))}">${icon('close')}</button>
            </header>`;
    }

    const lang = config.lang === 'de' ? 'de' : 'en';
    const categoryId = String(config.categoryId || 'general');
    const sectionOptions = sectionsOptions(config.sections || [], lang);
    const filterOptions = filterSectionOptions(config.sections || [], lang);
    const path = `/data/knowledge/media/videos/${categoryId}/`;
    return `
      <section class="kh-page-panel kh-media-panel" data-kh-media-root data-category="${escapeHtml(categoryId)}">
        <header class="kh-media-library-header">
          <div class="kh-media-library-title">
            <p class="kh-kicker">${escapeHtml(tr(lang, 'libraryTitle'))}</p>
            <h3>${escapeHtml(tr(lang, 'title'))}</h3>
            <p>${escapeHtml(tr(lang, 'lead'))}</p>
          </div>
          <div class="kh-media-head-actions">
            <span class="kh-media-service connecting" data-media-service>${escapeHtml(tr(lang, 'connecting'))}</span>
            <button class="kh-media-action icon-only" type="button" data-media-refresh title="${escapeHtml(tr(lang, 'refresh'))}" aria-label="${escapeHtml(tr(lang, 'refresh'))}">${icon('refresh')}</button>
            <button class="kh-media-action" type="button" data-media-scan>${icon('folder')}<span>${escapeHtml(tr(lang, 'scanFolder'))}</span></button>
            <button class="kh-media-action" type="button" data-media-link-toggle disabled>${icon('external')}<span>${escapeHtml(tr(lang, 'importLink'))}</span></button>
            <button class="kh-media-action primary" type="button" data-media-upload-toggle>${icon('upload')}<span>${escapeHtml(tr(lang, 'uploadVideo'))}</span></button>
          </div>
        </header>

        <div class="kh-media-toolbar" aria-label="${escapeHtml(tr(lang, 'libraryTitle'))}">
          <label class="kh-media-search" data-cd-ui-search-shell>
            ${icon('search')}
            <input type="search" maxlength="160" autocomplete="off" data-media-search placeholder="${escapeHtml(tr(lang, 'searchVideos'))}">
          </label>
          <label class="kh-media-select"><span>${escapeHtml(tr(lang, 'sectionLabel'))}</span><select data-media-filter-section>${filterOptions}</select></label>
          <label class="kh-media-select"><span>${escapeHtml(tr(lang, 'sortBy'))}</span><select data-media-sort><option value="newest">${escapeHtml(tr(lang, 'sortNewest'))}</option><option value="oldest">${escapeHtml(tr(lang, 'sortOldest'))}</option><option value="title">${escapeHtml(tr(lang, 'sortTitle'))}</option><option value="largest">${escapeHtml(tr(lang, 'sortLargest'))}</option></select></label>
          <button class="kh-media-clear" type="button" data-media-clear-filters hidden>${icon('close')}<span>${escapeHtml(tr(lang, 'clearFilters'))}</span></button>
          <strong class="kh-media-count" data-media-count>0 ${escapeHtml(tr(lang, 'manyVideos'))}</strong>
        </div>

        <section class="kh-media-download-job" data-media-job hidden aria-live="polite">
          <header><div><p class="kh-kicker">${escapeHtml(tr(lang, 'youtubeImport'))}</p><h3 data-media-job-title>${escapeHtml(tr(lang, 'jobQueued'))}</h3><p data-media-job-message></p></div><button class="kh-media-action danger" type="button" data-media-job-cancel>${escapeHtml(tr(lang, 'cancelDownload'))}</button></header>
          <div class="kh-media-job-progress"><progress max="100" value="0" data-media-job-progress></progress><strong data-media-job-percent>0%</strong></div>
          <div class="kh-media-job-meta"><span data-media-job-size></span><span data-media-job-speed></span><span data-media-job-eta></span><span data-media-job-auth></span></div>
        </section>

        <div class="kh-media-feedback" data-media-feedback hidden role="status" aria-live="polite"></div>
        <div class="kh-media-loading" data-media-loading>${icon('media')}<span>${escapeHtml(tr(lang, 'loading'))}</span></div>
        <div class="kh-media-grid" data-media-grid hidden></div>
        <div class="kh-media-empty" data-media-empty hidden>
          <span>${icon('media')}</span><div><h3 data-media-empty-title>${escapeHtml(tr(lang, 'emptyTitle'))}</h3><p data-media-empty-copy>${escapeHtml(tr(lang, 'emptyCopy'))}</p></div>
        </div>
        <div class="kh-media-offline" data-media-offline hidden>
          <span>${icon('security')}</span><div><h3>${escapeHtml(tr(lang, 'offline'))}</h3><p>${escapeHtml(tr(lang, 'serviceHelp'))}</p><code>sudo systemctl restart bothy-knowledge-media</code><div class="kh-media-offline-actions"><button class="kh-media-action primary" type="button" data-media-restart>${icon('refresh')}<span>${escapeHtml(tr(lang, 'restartService'))}</span></button><button class="kh-media-action" type="button" data-media-retry>${escapeHtml(tr(lang, 'retry'))}</button></div></div>
        </div>

        <details class="kh-media-storage">
          <summary>${icon('folder')}<span>${escapeHtml(tr(lang, 'storageDetails'))}</span><code>${escapeHtml(path)}</code></summary>
          <div class="kh-media-storage-body">
            <p>${escapeHtml(tr(lang, 'storageCopy'))}</p>
            <small>${escapeHtml(tr(lang, 'manualCopy'))}: <code>sudo install -m 0644 "/home/user/video.mp4" "${escapeHtml(path)}"</code></small>
          </div>
        </details>

        <div class="kh-media-modal" data-media-link-modal hidden>
          <section class="kh-media-dialog kh-media-dialog-import kh-media-dialog-link" role="dialog" aria-modal="true" aria-labelledby="khMediaLinkTitle" aria-describedby="khMediaLinkLead">
            ${importHeader('link', 'Link', 'youtubeTitle', 'youtubeLead')}
            <form class="kh-media-link-import" data-media-link-form>
              <div class="kh-media-link-status-row kh-media-auth-row">
                <div>
                  <strong class="kh-media-downloader-state" data-media-downloader-state>${escapeHtml(tr(lang, 'connecting'))}</strong>
                  <span data-media-auth-summary>${escapeHtml(tr(lang, 'authMissing'))}</span>
                </div>
                <button class="kh-media-action" type="button" data-media-auth-toggle aria-expanded="false" aria-controls="khMediaLinkAccess">${icon('security')}<span>${escapeHtml(tr(lang, 'authManage'))}</span></button>
              </div>
              <section class="kh-media-auth-panel" id="khMediaLinkAccess" data-media-auth-panel hidden>
                <div class="kh-media-auth-copy"><span>${icon('security')}</span><div><h4>${escapeHtml(tr(lang, 'authTitle'))}</h4><p>${escapeHtml(tr(lang, 'authLead'))}</p></div><small data-media-auth-badge>${escapeHtml(tr(lang, 'authMissing'))}</small></div>
                <ol><li>${escapeHtml(tr(lang, 'authStep1'))}</li><li>${escapeHtml(tr(lang, 'authStep2'))}</li><li>${escapeHtml(tr(lang, 'authStep3'))}</li></ol>
                <p class="kh-media-auth-security">${escapeHtml(tr(lang, 'authSecurity'))}</p>
                <div class="kh-media-auth-actions"><label class="kh-media-action primary kh-media-auth-file"><input type="file" accept=".txt,text/plain" data-media-auth-file hidden>${icon('upload')}<span data-media-auth-file-label>${escapeHtml(tr(lang, 'authChoose'))}</span></label><button class="kh-media-action danger" type="button" data-media-auth-remove hidden>${icon('trash')}<span>${escapeHtml(tr(lang, 'authRemove'))}</span></button></div>
                <small class="kh-media-auth-detail" data-media-auth-detail>${escapeHtml(tr(lang, 'authFreshHint'))}</small>
                <code>${escapeHtml(tr(lang, 'authStoredAt'))}: /data/knowledge/media/auth/youtube-cookies.txt</code>
              </section>
              <div class="kh-media-form-grid kh-media-link-grid">
                <label class="wide"><span>${escapeHtml(tr(lang, 'youtubeUrl'))}</span><input type="url" maxlength="2000" inputmode="url" autocomplete="off" data-media-link-url placeholder="${escapeHtml(tr(lang, 'youtubePlaceholder'))}" required></label>
                <label><span>${escapeHtml(tr(lang, 'optionalTitle'))}</span><input type="text" maxlength="160" data-media-link-title placeholder="${escapeHtml(tr(lang, 'optionalTitlePlaceholder'))}"></label>
                <label><span>${escapeHtml(tr(lang, 'sectionLabel'))}</span><select data-media-link-section>${sectionOptions}</select></label>
                <label><span>${escapeHtml(tr(lang, 'qualityLabel'))}</span><select data-media-link-quality><option value="720">${escapeHtml(tr(lang, 'quality720'))}</option><option value="360">${escapeHtml(tr(lang, 'quality360'))}</option></select></label>
                <label><span>${escapeHtml(tr(lang, 'languageLabel'))}</span><select data-media-link-language><option value="neutral">${escapeHtml(tr(lang, 'neutral'))}</option><option value="en">${escapeHtml(tr(lang, 'english'))}</option><option value="de">${escapeHtml(tr(lang, 'german'))}</option></select></label>
                <label class="wide"><span>${escapeHtml(tr(lang, 'notesLabel'))}</span><textarea rows="2" maxlength="1200" data-media-link-notes placeholder="${escapeHtml(tr(lang, 'notesPlaceholder'))}"></textarea></label>
              </div>
              <label class="kh-media-rights"><input type="checkbox" data-media-link-rights required><span><strong>${escapeHtml(tr(lang, 'rightsConfirm'))}</strong><small>${escapeHtml(tr(lang, 'rightsHelp'))}</small></span></label>
              <div class="kh-media-downloader-missing" data-media-downloader-missing hidden><strong>${escapeHtml(tr(lang, 'downloaderMissing'))}</strong><p>${escapeHtml(tr(lang, 'downloaderMissingHelp'))}</p><div class="kh-media-offline-actions"><button class="kh-media-action primary" type="button" data-media-downloader-install>${icon('upload')}<span>${escapeHtml(tr(lang, 'installDownloader'))}</span></button></div><p class="kh-media-downloader-progress" data-media-downloader-progress role="status" aria-live="polite" hidden></p><small>${escapeHtml(tr(lang, 'manualInstall'))}</small><code>sudo /usr/local/lib/bothy-knowledge-media/install-downloader.sh</code></div>
              <div class="kh-media-form-actions">
                <button class="kh-media-action primary" type="submit" data-media-link-submit data-cd-icon="download" disabled><span>${escapeHtml(tr(lang, 'startImport'))}</span></button>
              </div>
            </form>
          </section>
          <div class="kh-media-modal-backdrop" data-media-modal-close="link" aria-hidden="true"></div>
        </div>

        <div class="kh-media-modal" data-media-upload-modal hidden>
          <section class="kh-media-dialog kh-media-dialog-import kh-media-dialog-upload" role="dialog" aria-modal="true" aria-labelledby="khMediaUploadTitle" aria-describedby="khMediaUploadLead">
            ${importHeader('upload', 'Upload', 'uploadDialogTitle', 'uploadDialogLead')}
            <form class="kh-media-uploader" data-media-upload-form>
              <label class="kh-media-dropzone" data-media-dropzone><input type="file" accept="video/mp4,video/webm,video/ogg,video/quicktime,audio/*,.mp4,.m4v,.webm,.ogv,.ogg,.mov,.mkv,.mp3,.m4a,.opus,.wav,.flac" data-media-file><span class="kh-media-drop-icon">${icon('upload')}</span><strong>${escapeHtml(tr(lang, 'chooseVideo'))}</strong><small>${escapeHtml(tr(lang, 'chooseHelp'))}</small><em data-media-file-name>${escapeHtml(tr(lang, 'noFile'))}</em></label>
              <div class="kh-media-upload-fields">
                <div class="kh-media-form-grid">
                  <label class="wide"><span>${escapeHtml(tr(lang, 'titleLabel'))}</span><input type="text" maxlength="160" data-media-title placeholder="${escapeHtml(tr(lang, 'titlePlaceholder'))}" required></label>
                  <label><span>${escapeHtml(tr(lang, 'sectionLabel'))}</span><select data-media-section>${sectionOptions}</select></label>
                  <label><span>${escapeHtml(tr(lang, 'languageLabel'))}</span><select data-media-language><option value="neutral">${escapeHtml(tr(lang, 'neutral'))}</option><option value="en">${escapeHtml(tr(lang, 'english'))}</option><option value="de">${escapeHtml(tr(lang, 'german'))}</option></select></label>
                  <label class="wide"><span>${escapeHtml(tr(lang, 'notesLabel'))}</span><textarea rows="2" maxlength="1200" data-media-notes placeholder="${escapeHtml(tr(lang, 'notesPlaceholder'))}"></textarea></label>
                </div>
                <div class="kh-media-upload-progress" data-media-progress-wrap hidden>
                  <div>
                    <span data-media-progress-text>${escapeHtml(tr(lang, 'uploading'))}</span>
                    <strong data-media-progress-percent>0%</strong>
                    <button class="kh-media-action" type="button" data-media-upload-stop hidden>${escapeHtml(tr(lang, 'stopUpload'))}</button>
                  </div>
                  <progress max="100" value="0" data-media-progress></progress>
                </div>
                <div class="kh-media-form-actions">
                  <button class="kh-media-action primary" type="submit" data-media-upload-submit data-cd-icon="upload"><span>${escapeHtml(tr(lang, 'upload'))}</span></button>
                </div>
              </div>
            </form>
          </section>
          <div class="kh-media-modal-backdrop" data-media-modal-close="upload" aria-hidden="true"></div>
        </div>

        <div class="kh-media-modal" data-media-player-modal hidden>
          <div class="kh-media-modal-backdrop" data-media-modal-close="player" aria-hidden="true"></div>
          <section class="kh-media-dialog kh-media-dialog-player" role="dialog" aria-modal="true" aria-labelledby="khMediaPlayerTitle">
            <section class="kh-media-player" data-media-player>
              <header><div><p class="kh-kicker">${escapeHtml(tr(lang, 'selected'))}</p><h3 id="khMediaPlayerTitle" data-media-player-title></h3><p data-media-player-meta></p></div><button class="kh-icon-button" type="button" data-media-player-close title="${escapeHtml(tr(lang, 'closePlayer'))}" aria-label="${escapeHtml(tr(lang, 'closePlayer'))}">${icon('close')}</button></header>
              <div class="kh-media-player-frame"><video controls playsinline preload="metadata" data-media-video></video></div>
              <div class="kh-media-player-copy"><p data-media-player-notes></p><a class="kh-media-action" data-media-download href="#">${icon('external')}<span>${escapeHtml(tr(lang, 'download'))}</span></a></div>
              <p class="kh-media-player-error" data-media-player-error hidden>${escapeHtml(tr(lang, 'playerError'))}</p>
            </section>
          </section>
        </div>
      </section>`;
  }

  function showFeedback(root, message, type = 'ok') {
    const node = root.querySelector('[data-media-feedback]');
    if (!node) return;
    node.textContent = message;
    node.className = `kh-media-feedback ${type}`;
    node.hidden = false;
    clearTimeout(node._timer);
    node._timer = setTimeout(() => { node.hidden = true; }, 4500);
  }

  async function request(path, options = {}, timeout = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(`${apiBase()}${path}`, {
        cache: 'no-store',
        ...options,
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || `HTTP ${response.status}`);
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  // Changes (uploads, removals, URL imports, the YouTube session file, scans) go through the Settings gateway: other
  // devices unlock with the Settings PIN first, the Bothy screen itself is let in. Reading stays on request().
  async function unlock() {
    if (!window.BothyProtectedAPI) throw new Error('Settings gateway unavailable');
    if (typeof window.BothyKnowledgeUnlock === 'function' && !(await window.BothyKnowledgeUnlock())) {
      throw new Error(document.documentElement.lang === 'de' ? 'Entsperren abgebrochen.' : 'Unlock cancelled.');
    }
    return window.BothyProtectedAPI;
  }

  async function change(path, options = {}, timeout = 15000) {
    const api = await unlock();
    return api.request(`/knowledge-media${path.replace(/^\/api/, '')}`, {...options, timeout});
  }

  function sectionLabel(item, sectionMap, lang) {
    if (!item.section) return tr(lang, 'allCategory');
    return sectionMap.get(item.section) || item.section;
  }

  function compatibilityLabel(item) {
    const ext = String(item.extension || '').replace('.', '').toUpperCase();
    return ext || 'VIDEO';
  }

  function mediaCard(item, config, status) {
    const lang = config.lang;
    const section = sectionLabel(item, config.sectionMap, lang);
    const source = item.source === 'folder-scan' ? tr(lang, 'scannedFile') : item.source === 'youtube-import' ? tr(lang, 'youtubeImport') : tr(lang, 'browserUpload');
    const byline = item.sourceUploader || source;
    const duration = item.duration ? formatDuration(item.duration) : '';
    const stream = `${apiBase()}${item.streamPath}`;
    return `<article class="kh-media-card" data-media-id="${escapeHtml(item.id)}">
      <button class="kh-media-card-thumb" type="button" data-media-play="${escapeHtml(item.id)}" aria-label="${escapeHtml(`${tr(lang, 'play')}: ${item.title}`)}">
        <span class="kh-media-thumb-frame">
          <span class="kh-media-thumb-fallback">${icon('media')}</span>
          <video muted playsinline preload="none" tabindex="-1" aria-hidden="true" data-media-thumb data-src="${escapeHtml(stream)}"></video>
          <span class="kh-media-thumb-shade"></span>
          <span class="kh-media-play-mark">${icon('play')}</span>
          <small class="kh-media-duration" data-media-duration>${escapeHtml(duration)}</small>
          <small class="kh-media-format">${escapeHtml(compatibilityLabel(item))}</small>
        </span>
      </button>
      <div class="kh-media-card-copy">
        <div class="kh-media-card-title-row"><button type="button" data-media-play="${escapeHtml(item.id)}">${escapeHtml(item.title)}</button><button class="kh-media-card-remove" type="button" data-media-delete="${escapeHtml(item.id)}" title="${escapeHtml(tr(lang, 'remove'))}" aria-label="${escapeHtml(`${tr(lang, 'remove')}: ${item.title}`)}">${icon('trash')}</button></div>
        <p class="kh-media-card-byline">${escapeHtml(byline)} · ${escapeHtml(formatDate(item.createdAt, lang))}</p>
        <div class="kh-media-card-tags"><span>${escapeHtml(section)}</span><span>${escapeHtml(formatBytes(item.size))}</span></div>
      </div>
    </article>`;
  }

  function hydrateThumbnails(root, config) {
    if (config.thumbObserver) {
      try { config.thumbObserver.disconnect(); } catch (_) {}
      config.thumbObserver = null;
    }
    const videos = [...root.querySelectorAll('[data-media-thumb]')];
    // Release the decoder and detach unfinished event handlers well outside
    // the viewport. Only muted preview elements are observed, never the player.
    const pending = new WeakMap();
    const unload = video => {
      if (!pending.has(video)) return;
      pending.get(video).abort();
      pending.delete(video);
      delete video.dataset.mediaLoaded;
      video.classList.remove('ready', 'failed');
      video.removeAttribute('src');
      video.preload = 'none';
      video.load();
    };
    const loadThumb = video => {
      if (!video || video.dataset.mediaLoaded === 'true') return;
      video.dataset.mediaLoaded = 'true';
      const src = video.dataset.src;
      if (!src) return;
      const controller = new AbortController();
      pending.set(video, controller);
      const card = video.closest('[data-media-id]');
      const badge = card?.querySelector('[data-media-duration]');
      const markReady = () => video.classList.add('ready');
      video.addEventListener('loadedmetadata', () => {
        if (badge && !badge.textContent.trim() && Number.isFinite(video.duration) && video.duration > 0) badge.textContent = formatDuration(video.duration);
        if (Number.isFinite(video.duration) && video.duration > 0.25) {
          try { video.currentTime = Math.min(2, Math.max(0.1, video.duration * 0.06)); } catch (_) {}
        }
      }, {once:true,signal:controller.signal});
      video.addEventListener('loadeddata', markReady, {once:true,signal:controller.signal});
      video.addEventListener('seeked', markReady, {once:true,signal:controller.signal});
      video.addEventListener('error', () => video.classList.add('failed'), {once:true,signal:controller.signal});
      video.src = src;
      video.preload = 'metadata';
      video.load();
    };
    if ('IntersectionObserver' in window) {
      config.thumbObserver = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) loadThumb(entry.target);
          else unload(entry.target);
        }
      }, {rootMargin:'220px 0px'});
      videos.forEach(video => config.thumbObserver.observe(video));
    } else {
      videos.forEach(loadThumb);
    }
  }

  function applyLibraryFilters(root, config) {
    const grid = root.querySelector('[data-media-grid]');
    const empty = root.querySelector('[data-media-empty]');
    const loading = root.querySelector('[data-media-loading]');
    const query = String(root.querySelector('[data-media-search]')?.value || '').trim().toLocaleLowerCase();
    const sectionFilter = String(root.querySelector('[data-media-filter-section]')?.value || '');
    const sort = String(root.querySelector('[data-media-sort]')?.value || 'newest');
    const allItems = [...(config.items || [])];
    let items = allItems.filter(item => {
      if (sectionFilter && item.section !== sectionFilter) return false;
      if (!query) return true;
      const haystack = [item.title, item.notes, item.sourceUploader, item.sourceTitle, item.originalName, sectionLabel(item, config.sectionMap, config.lang)].join(' ').toLocaleLowerCase();
      return haystack.includes(query);
    });
    items.sort((a,b) => {
      if (sort === 'oldest') return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      if (sort === 'title') return String(a.title || '').localeCompare(String(b.title || ''), config.lang === 'de' ? 'de' : 'en', {sensitivity:'base'});
      if (sort === 'largest') return (Number(b.size) || 0) - (Number(a.size) || 0);
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
    loading.hidden = true;
    root.querySelector('[data-media-count]').textContent = videoCountText(config.lang, items.length, allItems.length);
    const clear = root.querySelector('[data-media-clear-filters]');
    clear.hidden = !query && !sectionFilter && sort === 'newest';
    if (!allItems.length) {
      grid.hidden = true;
      grid.innerHTML = '';
      empty.hidden = false;
      root.querySelector('[data-media-empty-title]').textContent = tr(config.lang, 'emptyTitle');
      root.querySelector('[data-media-empty-copy]').textContent = tr(config.lang, 'emptyCopy');
      return;
    }
    if (!items.length) {
      grid.hidden = true;
      grid.innerHTML = '';
      empty.hidden = false;
      root.querySelector('[data-media-empty-title]').textContent = tr(config.lang, 'noMatchesTitle');
      root.querySelector('[data-media-empty-copy]').textContent = tr(config.lang, 'noMatchesCopy');
      return;
    }
    empty.hidden = true;
    grid.innerHTML = items.map(item => mediaCard(item, config, config.status || {})).join('');
    grid.hidden = false;
    hydrateThumbnails(root, config);
  }

  function renderAuth(root, lang, auth = {}) {
    const summary = root.querySelector('[data-media-auth-summary]');
    const badge = root.querySelector('[data-media-auth-badge]');
    const detail = root.querySelector('[data-media-auth-detail]');
    const remove = root.querySelector('[data-media-auth-remove]');
    const label = root.querySelector('[data-media-auth-file-label]');
    const valid = Boolean(auth.valid);
    const configured = Boolean(auth.configured);
    const message = valid ? tr(lang, 'authConfigured') : configured ? tr(lang, 'authInvalid') : tr(lang, 'authMissing');
    if (summary) {
      summary.textContent = message;
      summary.className = valid ? 'ready' : configured ? 'invalid' : 'missing';
    }
    if (badge) {
      badge.textContent = message;
      badge.className = `kh-media-auth-badge ${valid ? 'ready' : configured ? 'invalid' : 'missing'}`;
    }
    if (remove) remove.hidden = !configured;
    if (label) label.textContent = valid ? tr(lang, 'authReplace') : tr(lang, 'authChoose');
    if (detail) {
      if (valid) {
        const count = Number(auth.cookieCount) || 0;
        const date = auth.updatedAt ? formatDate(auth.updatedAt, lang) : '';
        detail.textContent = `${count} cookies${date ? ` · ${date}` : ''}. ${tr(lang, 'authFreshHint')}`;
      } else {
        detail.textContent = auth.error || tr(lang, 'authFreshHint');
      }
    }
  }

  function openAuthPanel(root, lang) {
    const panel = root.querySelector('[data-media-auth-panel]');
    const toggle = root.querySelector('[data-media-auth-toggle] span:last-child');
    if (panel) panel.hidden = false;
    if (toggle) {
      toggle.textContent = tr(lang, 'authClose');
      toggle.closest('button').setAttribute('aria-expanded', 'true');
    }
  }

  async function uploadAuthCookies(root, config, file) {
    if (!file || !/\.txt$/i.test(file.name || '')) {
      showFeedback(root, tr(config.lang, 'authWrongFile'), 'error');
      return;
    }
    const limit = Number(config.status?.downloader?.authentication?.maxBytes) || (2 * 1024 * 1024);
    if (file.size < 1 || file.size > limit) {
      showFeedback(root, tr(config.lang, 'authWrongFile'), 'error');
      return;
    }
    const input = root.querySelector('[data-media-auth-file]');
    const label = root.querySelector('[data-media-auth-file-label]');
    if (input) input.disabled = true;
    if (label) label.textContent = tr(config.lang, 'uploading');
    try {
      const payload = await change('/api/youtube/auth/cookies', {
        method: 'PUT',
        headers: {'Content-Type': 'text/plain; charset=utf-8', 'X-Knowledge-Media-Client': VERSION},
        body: file,
      }, 30000);
      config.status.downloader.authentication = payload.authentication;
      renderAuth(root, config.lang, payload.authentication);
      showFeedback(root, tr(config.lang, 'authUploaded'));
    } catch (error) {
      showFeedback(root, `${tr(config.lang, 'authWrongFile')} ${error.message}`, 'error');
    } finally {
      if (input) { input.disabled = false; input.value = ''; }
      renderAuth(root, config.lang, config.status?.downloader?.authentication || {});
    }
  }

  async function removeAuthCookies(root, config) {
    if (!window.confirm(tr(config.lang, 'authConfirmRemove'))) return;
    const button = root.querySelector('[data-media-auth-remove]');
    if (button) button.disabled = true;
    try {
      const payload = await change('/api/youtube/auth/cookies', {method: 'DELETE'}, 15000);
      config.status.downloader.authentication = payload.authentication;
      renderAuth(root, config.lang, payload.authentication);
      showFeedback(root, tr(config.lang, 'authRemoved'));
    } catch (error) {
      showFeedback(root, `${tr(config.lang, 'jobFailed')} ${error.message}`, 'error');
    } finally {
      if (button) button.disabled = false;
    }
  }

  function setConnected(root, status, lang) {
    const badge = root.querySelector('[data-media-service]');
    badge.className = 'kh-media-service online';
    badge.textContent = `${tr(lang, 'online')} · ${formatBytes(status.disk?.free)} ${tr(lang, 'free')}`;
    root.dataset.mediaOnline = 'true';
    const downloader = status.downloader || {};
    const linkButton = root.querySelector('[data-media-link-toggle]');
    const state = root.querySelector('[data-media-downloader-state]');
    const missing = root.querySelector('[data-media-downloader-missing]');
    const submit = root.querySelector('[data-media-link-submit]');
    renderAuth(root, lang, downloader.authentication || {});
    const form = root.querySelector('[data-media-link-form]');
    form?.classList.toggle('kh-link-missing', !downloader.available);
    linkButton.disabled = false;  // opens the import, or (without the helper) why it isn't there and how to add it
    if (downloader.available) {
      submit.disabled = false;
      state.className = `kh-media-downloader-state ${downloader.fullYouTubeSupport ? 'ready' : 'limited'}`;
      state.textContent = downloader.fullYouTubeSupport ? tr(lang, 'downloaderReady') : tr(lang, 'downloaderLimited');
      missing.hidden = true;
    } else {
      submit.disabled = true;
      state.className = 'kh-media-downloader-state missing';
      state.textContent = tr(lang, 'downloaderMissing');
      missing.hidden = false;
    }
  }

  function setDisconnected(root, lang) {
    const badge = root.querySelector('[data-media-service]');
    badge.className = 'kh-media-service offline';
    badge.textContent = tr(lang, 'offline');
    root.dataset.mediaOnline = 'false';
    root.querySelector('[data-media-loading]').hidden = true;
    root.querySelector('[data-media-grid]').hidden = true;
    root.querySelector('[data-media-empty]').hidden = true;
    root.querySelector('[data-media-offline]').hidden = false;
  }

  function renderItems(root, config, items, status) {
    root.querySelector('[data-media-offline]').hidden = true;
    root.querySelector('[data-media-loading]').hidden = true;
    config.items = items;
    config.itemMap = new Map(items.map(item => [item.id, item]));
    applyLibraryFilters(root, config);
  }

  function jobStateText(lang, status) {
    const map = {
      queued: 'jobQueued', probing: 'jobProbing', downloading: 'jobDownloading',
      indexing: 'jobIndexing', complete: 'jobComplete', failed: 'jobFailed',
      cancelled: 'jobCancelled', cancelling: 'jobCancelled'
    };
    return tr(lang, map[status] || 'jobDownloading');
  }

  function renderJob(root, config, job) {
    if(job)window.BothyActivity?.observe('video',{jobs:[job]});
    if (!job) return;
    const panel = root.querySelector('[data-media-job]');
    const progress = root.querySelector('[data-media-job-progress]');
    const percent = Math.max(0, Math.min(100, Number(job.percent) || 0));
    panel.className = `kh-media-download-job ${escapeHtml(job.status || '')}`;
    panel.hidden = false;
    root.querySelector('[data-media-job-title]').textContent = job.sourceTitle || job.title || jobStateText(config.lang, job.status);
    root.querySelector('[data-media-job-message]').textContent = job.error || job.message || jobStateText(config.lang, job.status);
    if (['queued', 'probing'].includes(job.status)) progress.removeAttribute('value');
    else progress.value = percent;
    root.querySelector('[data-media-job-percent]').textContent = ['queued', 'probing'].includes(job.status) ? '…' : `${Math.round(percent)}%`;
    const downloaded = Number(job.downloadedBytes) || 0;
    const total = Number(job.totalBytes) || 0;
    root.querySelector('[data-media-job-size]').textContent = total ? `${formatBytes(downloaded)} / ${formatBytes(total)}` : downloaded ? formatBytes(downloaded) : '';
    root.querySelector('[data-media-job-speed]').textContent = job.speed || '';
    root.querySelector('[data-media-job-eta]').textContent = job.eta ? `ETA ${job.eta}` : '';
    root.querySelector('[data-media-job-auth]').textContent = job.authenticationUsed ? tr(config.lang, 'authUsed') : tr(config.lang, 'authNotUsed');
    const cancel = root.querySelector('[data-media-job-cancel]');
    cancel.hidden = ['complete', 'failed', 'cancelled'].includes(job.status);
    cancel.disabled = job.status === 'cancelling';
    cancel.dataset.jobId = job.id || '';
    config.activeJobId = ['complete', 'failed', 'cancelled'].includes(job.status) ? null : job.id;
  }

  function stopJobPolling() {
    if (activeJobPoll) clearTimeout(activeJobPoll);
    activeJobPoll = null;
  }

  function pollJob(root, config, jobId, generation) {
    stopJobPolling();
    const tick = async () => {
      if (generation !== mountGeneration || !root.isConnected) return;
      try {
        const payload = await request(`/api/youtube/job/${encodeURIComponent(jobId)}`, {}, 15000);
        if (generation !== mountGeneration || !root.isConnected) return;
        const job = payload.job;
        renderJob(root, config, job);
        if (['complete', 'failed', 'cancelled'].includes(job.status)) {
          const key = job.status === 'complete' ? 'jobComplete' : job.status === 'cancelled' ? 'jobCancelled' : 'jobFailed';
          showFeedback(root, job.status === 'failed' && job.error ? `${tr(config.lang, key)} ${job.error}` : tr(config.lang, key), job.status === 'complete' ? 'ok' : 'error');
          if (job.status === 'failed' && /cookies\.txt|signed-in session|angemeldete sitzung/i.test(job.error || '')) {
            openModal(root, 'link', '[data-media-link-url]');
            openAuthPanel(root, config.lang);
          }
          if (job.status === 'complete') {
            const linkForm = root.querySelector('[data-media-link-form]');
            resetLinkForm(linkForm);
            closeModal(root, 'link', {restoreFocus:false});
            await load(root, config, generation);
            setTimeout(() => { const panel = root.querySelector('[data-media-job]'); if (panel && panel.classList.contains('complete')) panel.hidden = true; }, 2200);
          }
          return;
        }
        activeJobPoll = setTimeout(tick, 1000);
      } catch (error) {
        if (generation !== mountGeneration || !root.isConnected) return;
        showFeedback(root, `${tr(config.lang, 'jobFailed')} ${error.message}`, 'error');
        activeJobPoll = setTimeout(tick, 2500);
      }
    };
    tick();
  }

  function resetLinkForm(form) {
    if (!form) return;
    form.reset();
    form.querySelector('[data-media-link-quality]').value = '720';
    form.querySelector('[data-media-link-language]').value = 'neutral';
    form.querySelector('[data-media-link-submit]').disabled = form.closest('[data-kh-media-root]')?.dataset.mediaOnline !== 'true';
  }

  async function startLinkImport(root, config, form, generation) {
    const url = form.querySelector('[data-media-link-url]').value.trim();
    const rights = form.querySelector('[data-media-link-rights]').checked;
    if (!url) {
      showFeedback(root, tr(config.lang, 'importUrlRequired'), 'error');
      form.querySelector('[data-media-link-url]').focus();
      return;
    }
    if (!rights) {
      showFeedback(root, tr(config.lang, 'rightsRequired'), 'error');
      form.querySelector('[data-media-link-rights]').focus();
      return;
    }
    const submit = form.querySelector('[data-media-link-submit]');
    submit.disabled = true;
    try {
      const payload = await change('/api/youtube', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-Knowledge-Media-Client': VERSION},
        body: JSON.stringify({
          url,
          category: config.categoryId,
          title: form.querySelector('[data-media-link-title]').value.trim(),
          section: form.querySelector('[data-media-link-section]').value,
          language: form.querySelector('[data-media-link-language]').value,
          quality: form.querySelector('[data-media-link-quality]').value,
          notes: form.querySelector('[data-media-link-notes]').value.trim(),
          rightsConfirmed: true,
        }),
      }, 20000);
      showFeedback(root, tr(config.lang, 'importStarted'));
      renderJob(root, config, payload.job);
      closeModal(root, 'link');
      pollJob(root, config, payload.job.id, generation);
    } catch (error) {
      showFeedback(root, `${tr(config.lang, 'jobFailed')} ${error.message}`, 'error');
      if (/cookies\.txt|signed-in session|angemeldete sitzung/i.test(error.message || '')) { openModal(root, 'link', '[data-media-link-url]'); openAuthPanel(root, config.lang); }
      submit.disabled = false;
    }
  }

  async function cancelJob(root, config, jobId) {
    if (!jobId) return;
    try {
      const payload = await change(`/api/youtube/job/${encodeURIComponent(jobId)}`, {method: 'DELETE'}, 15000);
      renderJob(root, config, payload.job);
    } catch (error) {
      showFeedback(root, `${tr(config.lang, 'jobFailed')} ${error.message}`, 'error');
    }
  }

  async function load(root, config, generation) {
    root.querySelector('[data-media-loading]').hidden = false;
    try {
      const [status, list, jobs] = await Promise.all([
        request('/api/status', {}, 8000),
        request(`/api/items?category=${encodeURIComponent(config.categoryId)}`, {}, 12000),
        request(`/api/youtube/jobs?category=${encodeURIComponent(config.categoryId)}`, {}, 12000),
      ]);
      if (generation !== mountGeneration || !root.isConnected) return;
      config.status = status;
      setConnected(root, status, config.lang);
      renderItems(root, config, list.items || [], status);
      const latestJob = (jobs.jobs || [])[0] || null;
      if (latestJob && !['complete', 'failed', 'cancelled'].includes(latestJob.status)) {
        renderJob(root, config, latestJob);
        pollJob(root, config, latestJob.id, generation);
      } else {
        root.querySelector('[data-media-job]').hidden = true;
      }
    } catch (error) {
      if (generation !== mountGeneration || !root.isConnected) return;
      setDisconnected(root, config.lang);
      console.warn('Knowledge media service:', error);
    }
  }

  function selectedFile(form) {
    return form.querySelector('[data-media-file]').files?.[0] || form._droppedFile || null;
  }

  function updateFileSelection(form, file, lang) {
    form._droppedFile = file || null;
    const input = form.querySelector('[data-media-file]');
    const label = form.querySelector('[data-media-file-name]');
    const title = form.querySelector('[data-media-title]');
    if (!file) {
      label.textContent = tr(lang, 'noFile');
      label.classList.remove('selected');
      return;
    }
    label.textContent = `${file.name} · ${formatBytes(file.size)}`;
    label.classList.add('selected');
    if (!title.value.trim()) title.value = file.name.replace(/\.[^.]+$/, '').replace(/[_\.]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (input.files?.[0] !== file) {
      try {
        const transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
      } catch (_) {}
    }
  }

  function validVideo(file) {
    const ext = String(file?.name || '').split('.').pop().toLowerCase();
    return allowedExtensions.has(ext);
  }

  function resetForm(form, lang) {
    form.reset();
    form._droppedFile = null;
    form.querySelector('[data-media-file-name]').textContent = tr(lang, 'noFile');
    form.querySelector('[data-media-file-name]').classList.remove('selected');
    form.querySelector('[data-media-progress-wrap]').hidden = true;
    form.querySelector('[data-media-progress]').value = 0;
    form.querySelector('[data-media-progress-percent]').textContent = '0%';
    form.querySelector('[data-media-upload-submit]').disabled = false;
  }

  function closePlayer(root) {
    const video = root.querySelector('[data-media-video]');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    closeModal(root, 'player');
  }

  function openPlayer(root, config, id) {
    const item = config.itemMap?.get(id);
    if (!item) return;
    const video = root.querySelector('[data-media-video]');
    const error = root.querySelector('[data-media-player-error]');
    root.querySelector('[data-media-player-title]').textContent = item.title;
    const metaParts = [sectionLabel(item, config.sectionMap, config.lang), formatBytes(item.size), formatDate(item.createdAt, config.lang)];
    if (item.sourceUploader) metaParts.push(`${tr(config.lang, 'sourceChannel')}: ${item.sourceUploader}`);
    if (item.duration) metaParts.push(`${tr(config.lang, 'sourceDuration')}: ${formatDuration(item.duration)}`);
    root.querySelector('[data-media-player-meta]').textContent = metaParts.join(' · ');
    root.querySelector('[data-media-player-notes]').textContent = item.notes || tr(config.lang, 'noNotes');
    video.src = `${apiBase()}${item.streamPath}`;
    video.setAttribute('aria-label', item.title);
    root.querySelector('[data-media-download]').href = `${apiBase()}${item.downloadPath}`;
    error.hidden = true;
    video.onerror = () => { error.hidden = false; };
    openModal(root, 'player', '[data-media-player-close]');
    video.load();
  }


  function uploadFile(root, config, form) {
    const file = selectedFile(form);
    const title = form.querySelector('[data-media-title]').value.trim();
    if (!file || !validVideo(file)) {
      showFeedback(root, tr(config.lang, 'unsupported'), 'error');
      return;
    }
    if (!title) {
      showFeedback(root, tr(config.lang, 'requiredTitle'), 'error');
      form.querySelector('[data-media-title]').focus();
      return;
    }
    if (config.status?.maxUploadBytes && file.size > config.status.maxUploadBytes) {
      showFeedback(root, tr(config.lang, 'fileTooLarge'), 'error');
      return;
    }

    const query = {
      category: config.categoryId,
      title,
      section: form.querySelector('[data-media-section]').value,
      language: form.querySelector('[data-media-language]').value,
      notes: form.querySelector('[data-media-notes]').value.trim(),
    };
    const wrap = form.querySelector('[data-media-progress-wrap]');
    const progress = form.querySelector('[data-media-progress]');
    const percent = form.querySelector('[data-media-progress-percent]');
    const progressText = form.querySelector('[data-media-progress-text]');
    const submit = form.querySelector('[data-media-upload-submit]');
    const controller = new AbortController();
    activeUpload = controller;
    const stop = form.querySelector('[data-media-upload-stop]');
    stop.hidden = false;
    wrap.hidden = false;
    progress.value = 0;
    percent.textContent = '0%';
    progressText.textContent = tr(config.lang, 'uploading');
    submit.disabled = true;

    // Through the Settings gateway (BothyProtectedAPI.upload): it asks whether the file would be taken first, then
    // streams it with progress.
    unlock()
      .then(api => api.upload('/knowledge-media/upload', file, {
        query,
        signal: controller.signal,
        onProgress(loaded, total) {
          const value = Math.min(100, Math.round((loaded / total) * 100));
          progress.value = value;
          percent.textContent = `${value}%`;
        },
      }))
      .then(() => finish(true, tr(config.lang, 'uploadComplete')),
            error => finish(false, error?.data?.cancelled ? tr(config.lang, 'uploadAborted') : `${tr(config.lang, 'uploadFailed')} ${error.message}`));

    async function finish(ok, message) {
      if (activeUpload !== controller) return;
      activeUpload = null;
      stop.hidden = true;
      submit.disabled = false;
      progressText.textContent = message;
      showFeedback(root, message, ok ? 'ok' : 'error');
      if (!ok) return;
      resetForm(form, config.lang);
      closeModal(root, 'upload');
      await load(root, config, mountGeneration);
    }
  }

  async function deleteItem(root, config, id) {
    const item = config.itemMap?.get(id);
    if (!item || !window.confirm(`${tr(config.lang, 'confirmRemove')}\n\n${item.title}`)) return;
    try {
      await change(`/api/item/${encodeURIComponent(id)}`, {method: 'DELETE'}, 15000);
      showFeedback(root, tr(config.lang, 'removed'));
      closePlayer(root);
      await load(root, config, mountGeneration);
    } catch (error) {
      showFeedback(root, `${tr(config.lang, 'uploadFailed')} ${error.message}`, 'error');
    }
  }

  async function scan(root, config) {
    const button = root.querySelector('[data-media-scan]');
    button.disabled = true;
    try {
      const result = await change(`/api/scan?category=${encodeURIComponent(config.categoryId)}`, {method: 'POST'}, 120000);
      showFeedback(root, `${tr(config.lang, 'scanDone')} +${result.added || 0} / -${result.removed || 0}`);
      renderItems(root, config, result.items || [], config.status || {});
    } catch (error) {
      showFeedback(root, `${tr(config.lang, 'uploadFailed')} ${error.message}`, 'error');
    } finally {
      button.disabled = false;
    }
  }

  // Install the YouTube download helper through the Knowledge editor (a systemd trigger runs the installer as root),
  // showing its progress until it is done.
  async function installDownloader(root, config, generation) {
    const api = window.BothyProtectedAPI;
    const button = root.querySelector('[data-media-downloader-install]');
    const progress = root.querySelector('[data-media-downloader-progress]');
    if (!api || !button || !progress) return;
    if (typeof window.BothyKnowledgeUnlock === 'function' && !(await window.BothyKnowledgeUnlock())) return;
    const say = (text, kind = '') => { progress.hidden = false; progress.className = `kh-media-downloader-progress ${kind}`; progress.textContent = text; };
    button.disabled = true;
    say(tr(config.lang, 'installing'));
    try {
      await api.request('/knowledge-editor/media/downloader/install', {method: 'POST', body: '{}'});
      const started = Date.now();
      while (Date.now() - started < 20 * 60 * 1000) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        if (generation !== mountGeneration) return;
        const s = await api.request('/knowledge-editor/media/downloader', {method: 'GET'});
        if (s.state === 'done') {
          const status = await request('/api/status', {}, 20000);
          if (generation !== mountGeneration || !root.isConnected) return;
          if (!status.downloader?.available) {
            say(tr(config.lang, 'installUnavailable'), 'error');
            return;
          }
          config.status = status;
          setConnected(root, status, config.lang);
          progress.hidden = true;
          return;
        }
        if (s.state === 'failed') throw new Error(s.log || 'failed');
        say(`${tr(config.lang, 'installing')}${s.log ? ' ' + s.log : ''}`);
      }
      throw new Error('timeout');
    } catch (error) {
      say(tr(config.lang, 'installFailed').replace('{detail}', error.message), 'error');
    } finally {
      button.disabled = false;
    }
  }

  // Restart the media service through the Knowledge editor (a systemd trigger restarts it as root). Other devices
  // unlock with the Settings PIN first; the Bothy screen itself is let in.
  async function restartService(root, config, generation) {
    const api = window.BothyProtectedAPI;
    const button = root.querySelector('[data-media-restart]');
    if (!api || !button) return;
    if (typeof window.BothyKnowledgeUnlock === 'function' && !(await window.BothyKnowledgeUnlock())) return;
    const label = button.querySelector('span');
    const before = label.textContent;
    button.disabled = true;
    label.textContent = tr(config.lang, 'restarting');
    try {
      const result = await api.request('/knowledge-editor/media/restart', {method: 'POST', body: '{}'});
      showFeedback(root, tr(config.lang, result.running ? 'restarted' : 'restartFailed'), result.running ? 'ok' : 'error');
    } catch (error) {
      showFeedback(root, `${tr(config.lang, 'restartFailed')} (${error.message})`, 'error');
    } finally {
      button.disabled = false;
      label.textContent = before;
      load(root, config, generation);
    }
  }

  function mount(configInput) {
    document.documentElement.classList.remove('kh-media-modal-open');
    const generation = ++mountGeneration;
    stopJobPolling();
    if (activeUpload) { try { activeUpload.abort(); } catch (_) {} activeUpload = null; }
    const root = document.querySelector('[data-kh-media-root]');
    if (!root) return;
    const config = {
      categoryId: String(configInput.categoryId || root.dataset.category || 'general'),
      categoryTitle: String(configInput.categoryTitle || ''),
      lang: configInput.lang === 'de' ? 'de' : 'en',
      sections: configInput.sections || [],
      sectionMap: new Map((configInput.sections || []).map(section => [section.id, section.title])),
      items: [], itemMap: new Map(), status: {downloader: {authentication: {}}}, activeJobId: null, thumbObserver:null,
    };
    const form = root.querySelector('[data-media-upload-form]');
    const linkForm = root.querySelector('[data-media-link-form]');
    const fileInput = root.querySelector('[data-media-file]');
    const authInput = root.querySelector('[data-media-auth-file]');
    const dropzone = root.querySelector('[data-media-dropzone]');

    root.addEventListener('click', event => {
      const modalClose = event.target.closest('[data-media-modal-close]');
      if (modalClose) {
        const name = modalClose.dataset.mediaModalClose;
        if (name === 'player') closePlayer(root);
        else closeModal(root, name);
        return;
      }
      const uploadToggle = event.target.closest('[data-media-upload-toggle]');
      if (uploadToggle) { openModal(root, 'upload', '[data-media-title]'); return; }
      const linkToggle = event.target.closest('[data-media-link-toggle]');
      if (linkToggle && !linkToggle.disabled) {
        const missing = root.querySelector('[data-media-link-form]')?.classList.contains('kh-link-missing');
        openModal(root, 'link', missing ? '[data-media-downloader-install]' : '[data-media-link-url]');
        return;
      }
      if (event.target.closest('[data-media-downloader-install]')) { installDownloader(root, config, generation); return; }
      const authToggle = event.target.closest('[data-media-auth-toggle]');
      if (authToggle) {
        const panel = root.querySelector('[data-media-auth-panel]');
        const opening = panel.hidden;
        panel.hidden = !opening;
        authToggle.setAttribute('aria-expanded', String(opening));
        authToggle.querySelector('span:last-child').textContent = opening ? tr(config.lang, 'authClose') : tr(config.lang, 'authManage');
        if (opening) authInput?.focus();
        return;
      }
      if (event.target.closest('[data-media-auth-remove]')) { removeAuthCookies(root, config); return; }
      if (event.target.closest('[data-media-restart]')) { restartService(root, config, generation); return; }
      if (event.target.closest('[data-media-refresh], [data-media-retry]')) { load(root, config, generation); return; }
      if (event.target.closest('[data-media-scan]')) { scan(root, config); return; }
      if (event.target.closest('[data-media-clear-filters]')) {
        root.querySelector('[data-media-search]').value = '';
        root.querySelector('[data-media-filter-section]').value = '';
        root.querySelector('[data-media-sort]').value = 'newest';
        applyLibraryFilters(root, config);
        return;
      }
      if (event.target.closest('[data-media-upload-stop]')) {
        activeUpload?.abort();
        return;
      }
      const jobCancel = event.target.closest('[data-media-job-cancel]');
      if (jobCancel) { cancelJob(root, config, jobCancel.dataset.jobId || config.activeJobId); return; }
      const play = event.target.closest('[data-media-play]');
      if (play) { openPlayer(root, config, play.dataset.mediaPlay); return; }
      const remove = event.target.closest('[data-media-delete]');
      if (remove) { deleteItem(root, config, remove.dataset.mediaDelete); return; }
      if (event.target.closest('[data-media-player-close]')) { closePlayer(root); }
    });

    root.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      if (!root.querySelector('[data-media-player-modal]').hidden) { closePlayer(root); return; }
      if (!root.querySelector('[data-media-upload-modal]').hidden) { closeModal(root, 'upload'); return; }
      if (!root.querySelector('[data-media-link-modal]').hidden) { closeModal(root, 'link'); }
    });

    root.querySelector('[data-media-search]').addEventListener('input', () => applyLibraryFilters(root, config));
    root.querySelector('[data-media-filter-section]').addEventListener('change', () => applyLibraryFilters(root, config));
    root.querySelector('[data-media-sort]').addEventListener('change', () => applyLibraryFilters(root, config));
    form.addEventListener('submit', event => { event.preventDefault(); uploadFile(root, config, form); });
    linkForm.addEventListener('submit', event => { event.preventDefault(); startLinkImport(root, config, linkForm, generation); });
    fileInput.addEventListener('change', () => updateFileSelection(form, fileInput.files?.[0] || null, config.lang));
    authInput?.addEventListener('change', () => uploadAuthCookies(root, config, authInput.files?.[0] || null));
    ['dragenter', 'dragover'].forEach(type => dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.add('dragging'); }));
    ['dragleave', 'drop'].forEach(type => dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.remove('dragging'); }));
    dropzone.addEventListener('drop', event => {
      const file = [...(event.dataTransfer?.files || [])].find(validVideo);
      if (!file) { showFeedback(root, tr(config.lang, 'unsupported'), 'error'); return; }
      updateFileSelection(form, file, config.lang);
    });

    load(root, config, generation);
  }

  window.KnowledgeMediaV1 = {version: VERSION, renderShell, mount, apiBase};
})();
