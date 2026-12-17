/* BOTHY_RELEASE5B4_UNIFIED_KIWIX_VIEWER_V1 */
(() => {
  'use strict';

  const nativeBase = '/kiwix-native';
  const params = new URLSearchParams(location.search);
  const copy = {
    en: {
      context: 'Library',
      kicker: 'Offline article',
      loading: 'Loading Kiwix article',
      detail: 'Local Kiwix library',
      article: 'Kiwix article',
      unavailable: 'Article unavailable',
      unavailableText: 'The requested Kiwix article could not be opened through the local library.'
    },
    de: {
      context: 'Bibliothek',
      kicker: 'Offline-Artikel',
      loading: 'Kiwix-Artikel wird geladen',
      detail: 'Lokale Kiwix-Bibliothek',
      article: 'Kiwix-Artikel',
      unavailable: 'Artikel nicht verfügbar',
      unavailableText: 'Der angeforderte Kiwix-Artikel konnte nicht über die lokale Bibliothek geöffnet werden.'
    }
  };

  function lang() {
    return window.BothyViewerShell.language();
  }

  function safeNative(raw) {
    try {
      const input = String(raw || nativeBase + '/');
      const url = new URL(input, location.origin + nativeBase + '/');
      if (!/^https?:$/.test(url.protocol)) return null;
      let path = url.pathname || '/';
      if (!path.startsWith(nativeBase + '/') && path !== nativeBase) {
        path = nativeBase + (path.startsWith('/') ? path : '/' + path);
      }
      if (path === nativeBase) path += '/';
      return `${path}${url.search}${url.hash}`;
    } catch (_error) {
      return null;
    }
  }

  function fallbackTitle(path) {
    const supplied = (params.get('title') || '').trim();
    if (supplied) return supplied.slice(0, 180);
    try {
      const last = decodeURIComponent(new URL(path, location.origin).pathname.split('/').filter(Boolean).pop() || '');
      if (last && !/^kiwix-native$/i.test(last)) return last.replace(/[_-]+/g, ' ').slice(0, 180);
    } catch (_error) {
      // Use the generic title below.
    }
    return copy[lang()].article;
  }

  const shell = window.BothyViewerShell.init({
    context: {
      path: '/kiwix/',
      icon: 'library',
      label: { en: copy.en.context, de: copy.de.context },
      kicker: { en: copy.en.kicker, de: copy.de.kicker }
    },
    backUrl: '/kiwix/'
  });

  const source = safeNative(params.get('u') || params.get('url') || nativeBase + '/');
  let title = source ? fallbackTitle(source) : copy[lang()].article;

  // Some books (the zimgit ones, for example) open their PDFs in a new window. That window has no Bothy bar,
  // and on the device's own screen no way back, so links to anything in the library stay in this viewer.
  const pdfTitles = new Map();

  function pdfPath(href) {
    const url = new URL(href, location.origin);
    return /\.pdf$/i.test(url.pathname) ? url.pathname : '';
  }

  function linkTitle(link) {
    const nearby = link.closest('li, tr, article')?.querySelector('h1, h2, h3, h4, .title');
    const text = [link, nearby].map(node => (node?.textContent || '').replace(/\s+/g, ' ').trim()).find(Boolean);
    return (text || decodeURIComponent(pdfPath(link.href).split('/').pop())).slice(0, 180);
  }

  function keepInViewer(event) {
    const link = event.target?.closest?.('a[href]');
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (link.origin !== location.origin || !link.pathname?.startsWith(nativeBase + '/') || link.hasAttribute('download')) return;
    const pdf = pdfPath(link.href);
    // A browser that can't show a PDF in a page (some phones) opens it its own way.
    if (pdf && navigator.pdfViewerEnabled === false) return;
    if (pdf) {
      try { pdfTitles.set(pdf, linkTitle(link)); } catch (_error) { /* the file name is shown instead */ }
    }
    const target = link.target || link.ownerDocument.querySelector('base[target]')?.target || '';
    if (/^_(blank|new|top|parent)$/i.test(target)) link.target = '_self';
  }

  function renderStatus(state = 'ready') {
    shell.setStatus({
      title,
      detail: { en: copy.en.detail, de: copy.de.detail },
      state
    });
  }

  shell.onLanguageChange(() => {
    if (!params.get('title') && (!title || title === copy.en.article || title === copy.de.article)) title = copy[lang()].article;
    renderStatus('ready');
  });

  if (!source) {
    shell.showError(
      { en: copy.en.unavailable, de: copy.de.unavailable },
      { en: copy.en.unavailableText, de: copy.de.unavailableText }
    );
    return;
  }

  shell.setStatus({
    title: { en: copy.en.loading, de: copy.de.loading },
    detail: { en: copy.en.detail, de: copy.de.detail },
    state: 'loading'
  });
  shell.frame.addEventListener('load', () => {
    try {
      const page = shell.frame.contentDocument;
      page.addEventListener('click', keepInViewer, true);
      const pdf = pdfPath(page.URL);
      const pageTitle = pdf ? pdfTitles.get(pdf) || decodeURIComponent(pdf.split('/').pop()) : page.title?.trim();
      if (pageTitle) title = pageTitle.slice(0, 180);
      if(page.URL.startsWith(location.origin + nativeBase + '/')){
        const address='/kiwix/viewer.html?u='+encodeURIComponent(safeNative(page.URL));
        window.BothyActivity?.visit(address,title);
        window.BothyDeck?.attachReader(address,title,pdf?null:page.scrollingElement,page);
      }
    } catch (_error) {
      // The route should be same-origin, but a readable title is optional.
    }
    document.title = `${title} - Bothy`;
    renderStatus('ready');
  });
  shell.setSource(source, title);
})();
