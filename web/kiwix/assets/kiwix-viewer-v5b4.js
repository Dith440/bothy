/* CYBERDECK_RELEASE5B4_UNIFIED_KIWIX_VIEWER_V1 */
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
    return window.CyberdeckViewerShell.language();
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

  const shell = window.CyberdeckViewerShell.init({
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
      const documentTitle = shell.frame.contentDocument?.title?.trim();
      if (documentTitle) title = documentTitle.slice(0, 180);
    } catch (_error) {
      // The route should be same-origin, but a readable title is optional.
    }
    document.title = `${title} - Cyberdeck`;
    renderStatus('ready');
  });
  shell.setSource(source, title);
})();
