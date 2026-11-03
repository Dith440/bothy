/* CYBERDECK_RELEASE5B4_UNIFIED_UNIVERSAL_PDF_VIEWER_V1 */
/* CYBERDECK_RELEASE5B3_KIWIX_STYLE_BACK_NAV_V1 */
(() => {
  'use strict';

  const params = new URLSearchParams(location.search);
  const sections = {
    home: { path: '/', icon: 'home', en: 'Home', de: 'Start' },
    medical: { path: '/medical/', icon: 'medical', en: 'Medical', de: 'Medizin' },
    maps: { path: '/maps/viewer.html', icon: 'map', en: 'Maps', de: 'Karten' },
    mesh: { path: '/mesh/', icon: 'mesh', en: 'Mesh', de: 'Mesh' },
    kiwix: { path: '/kiwix/', icon: 'library', en: 'Library', de: 'Bibliothek' },
    ops: { path: '/ops/', icon: 'notes', en: 'Notes', de: 'Notizen' },
    tools: { path: '/tools/', icon: 'tools', en: 'Field tools', de: 'Feldwerkzeuge' },
    translate: { path: '/translate/', icon: 'translate', en: 'Translate', de: 'Übersetzer' },
    media: { path: '/media/', icon: 'media', en: 'Media', de: 'Medien' },
    ask: { path: '/ask/', icon: 'ai', en: 'Ask AI', de: 'Ask AI' },
    vault: { path: '/vault/', icon: 'vault', en: 'Vault', de: 'Tresor' },
    knowledge: { path: '/knowledge/', icon: 'knowledge', en: 'Knowledge', de: 'Wissensbasis' },
    settings: { path: '/settings/', icon: 'settings', en: 'Settings', de: 'Einstellungen' }
  };
  const section = Object.hasOwn(sections, params.get('section')) ? params.get('section') : 'home';
  const meta = sections[section];
  document.body.dataset.page = section;

  const copy = {
    en: {
      kicker: 'Local document',
      invalid: 'Document unavailable',
      invalidText: 'The requested file is not an allowed local PDF.',
      local: 'Local PDF',
      page: 'Page',
      loading: 'Loading local PDF'
    },
    de: {
      kicker: 'Lokales Dokument',
      invalid: 'Dokument nicht verfügbar',
      invalidText: 'Die angeforderte Datei ist keine zulässige lokale PDF-Datei.',
      local: 'Lokale PDF',
      page: 'Seite',
      loading: 'Lokale PDF wird geladen'
    }
  };

  function lang() {
    return window.CyberdeckViewerShell.language();
  }

  function safeSource() {
    const raw = params.get('src') || '';
    let url;
    try { url = new URL(raw, location.origin); } catch (_error) { return null; }
    if (url.origin !== location.origin) return null;
    if (!url.pathname.toLowerCase().endsWith('.pdf')) return null;
    if (url.pathname.startsWith('/viewer/')) return null;
    const page = Number((params.get('page') || '').match(/\d+/)?.[0] || 1);
    url.hash = `page=${Number.isFinite(page) && page > 0 ? Math.floor(page) : 1}`;
    return url;
  }

  function safeBack() {
    return window.CyberdeckViewerShell.sameOriginPath(params.get('back') || meta.path, meta.path);
  }

  function titleFor(url) {
    const supplied = (params.get('title') || '').trim();
    if (supplied) return supplied.slice(0, 180);
    try { return decodeURIComponent(url.pathname.split('/').pop() || 'PDF'); }
    catch (_error) { return url.pathname.split('/').pop() || 'PDF'; }
  }

  const shell = window.CyberdeckViewerShell.init({
    context: {
      path: meta.path,
      icon: meta.icon,
      label: { en: meta.en, de: meta.de },
      kicker: { en: copy.en.kicker, de: copy.de.kicker }
    },
    backUrl: safeBack()
  });

  const source = safeSource();
  if (!source) {
    shell.showError(
      { en: copy.en.invalid, de: copy.de.invalid },
      { en: copy.en.invalidText, de: copy.de.invalidText }
    );
    return;
  }

  const title = titleFor(source);
  const page = Number((params.get('page') || '1').match(/\d+/)?.[0] || 1);

  function renderStatus(state = 'ready') {
    const current = copy[lang()];
    shell.setStatus({
      title: state === 'loading' ? current.loading : title,
      detail: `${current.local} · ${current.page} ${page}`,
      state
    });
  }

  shell.onLanguageChange(() => renderStatus('ready'));
  document.title = `${title} - Cyberdeck`;
  renderStatus('loading');
  shell.frame.addEventListener('load', () => renderStatus('ready'), { once: true });
  shell.setSource(source.href, title);
})();
