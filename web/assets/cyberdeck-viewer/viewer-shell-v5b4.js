/* CYBERDECK_RELEASE5B4_UNIFIED_VIEWER_SHELL_V1 */
(() => {
  'use strict';

  const TEXT = {
    en: {
      viewer: 'Viewer',
      back: 'Back',
      reload: 'Reload',
      loading: 'Loading content',
      local: 'Local offline content',
      unavailable: 'Content unavailable',
      unavailableText: 'The requested local content could not be opened.'
    },
    de: {
      viewer: 'Ansicht',
      back: 'Zurück',
      reload: 'Neu laden',
      loading: 'Inhalt wird geladen',
      local: 'Lokaler Offline-Inhalt',
      unavailable: 'Inhalt nicht verfügbar',
      unavailableText: 'Der angeforderte lokale Inhalt konnte nicht geöffnet werden.'
    }
  };

  function language() {
    try {
      return localStorage.getItem('cyberdeck.lang') === 'de' ? 'de' : 'en';
    } catch (_error) {
      return document.documentElement.lang === 'de' ? 'de' : 'en';
    }
  }

  function localized(value, fallback = '') {
    if (value && typeof value === 'object') {
      return String(value[language()] || value.en || value.de || fallback);
    }
    return String(value || fallback);
  }

  function sameOriginPath(raw, fallback = '/') {
    try {
      const url = new URL(raw || fallback, location.origin);
      if (url.origin !== location.origin) return fallback;
      return `${url.pathname}${url.search}${url.hash}`;
    } catch (_error) {
      return fallback;
    }
  }

  function init(options = {}) {
    const root = document.querySelector('[data-cdv-shell]');
    const frame = document.getElementById('viewerFrame');
    const contextLink = document.getElementById('viewerContextLink');
    const contextKicker = document.getElementById('viewerContextKicker');
    const contextLabel = document.getElementById('viewerContextLabel');
    const status = document.getElementById('viewerStatus');
    const statusTitle = document.getElementById('viewerStatusTitle');
    const statusDetail = document.getElementById('viewerStatusDetail');
    const backButton = document.getElementById('viewerBackBtn');
    const reloadButton = document.getElementById('viewerReloadBtn');
    const stage = document.querySelector('.cdv-stage');

    if (!root || !frame || !contextLink || !contextKicker || !contextLabel || !status || !statusTitle || !statusDetail || !backButton || !reloadButton || !stage) {
      throw new Error('Cyberdeck viewer shell markup is incomplete.');
    }

    const body = document.body;
    const listeners = new Set();
    const context = {
      path: options.context?.path || body.dataset.viewerContextPath || '/',
      icon: options.context?.icon || body.dataset.viewerContextIcon || 'home',
      label: options.context?.label || {
        en: body.dataset.viewerContextEn || 'Cyberdeck',
        de: body.dataset.viewerContextDe || body.dataset.viewerContextEn || 'Cyberdeck'
      },
      kicker: options.context?.kicker || { en: 'Viewer', de: 'Ansicht' }
    };
    let backUrl = sameOriginPath(options.backUrl || body.dataset.backUrl || context.path, context.path);
    let lastSource = '';
    let lastStatus = {
      title: { en: TEXT.en.loading, de: TEXT.de.loading },
      detail: { en: TEXT.en.local, de: TEXT.de.local },
      state: 'loading'
    };

    function renderContext() {
      contextLink.href = sameOriginPath(context.path, '/');
      contextLink.dataset.cdIcon = context.icon;
      contextKicker.textContent = localized(context.kicker, TEXT[language()].viewer);
      contextLabel.textContent = localized(context.label, 'Cyberdeck');
    }

    function renderStatus() {
      status.dataset.state = lastStatus.state || 'ready';
      statusTitle.textContent = localized(lastStatus.title, TEXT[language()].loading);
      statusDetail.textContent = localized(lastStatus.detail, TEXT[language()].local);
    }

    function renderLabels() {
      const lang = language();
      document.documentElement.lang = lang;
      const backLabel = backButton.querySelector('[data-viewer-label="back"]');
      const reloadLabel = reloadButton.querySelector('[data-viewer-label="reload"]');
      if (backLabel) backLabel.textContent = TEXT[lang].back;
      if (reloadLabel) reloadLabel.textContent = TEXT[lang].reload;
      renderContext();
      renderStatus();
      listeners.forEach(listener => {
        try { listener(lang); } catch (_error) { /* keep the viewer usable */ }
      });
    }

    function clearError() {
      stage.querySelector('.cdv-error')?.remove();
      frame.hidden = false;
      reloadButton.disabled = false;
    }

    function setSource(source, title = '') {
      clearError();
      lastSource = String(source || '');
      frame.title = title || frame.title || 'Cyberdeck viewer content';
      frame.src = lastSource;
      reloadButton.disabled = !lastSource;
    }

    function setStatus(next = {}) {
      lastStatus = {
        title: next.title ?? lastStatus.title,
        detail: next.detail ?? lastStatus.detail,
        state: next.state || 'ready'
      };
      renderStatus();
    }

    function showError(title, message) {
      const lang = language();
      const heading = localized(title, TEXT[lang].unavailable);
      const detail = localized(message, TEXT[lang].unavailableText);
      frame.removeAttribute('src');
      frame.hidden = true;
      reloadButton.disabled = true;
      stage.querySelector('.cdv-error')?.remove();
      const wrap = document.createElement('div');
      wrap.className = 'cdv-error';
      wrap.setAttribute('role', 'alert');
      const card = document.createElement('div');
      card.className = 'cdv-error-card';
      const h1 = document.createElement('h1');
      const p = document.createElement('p');
      h1.textContent = heading;
      p.textContent = detail;
      card.append(h1, p);
      wrap.append(card);
      stage.append(wrap);
      setStatus({ title: heading, detail, state: 'error' });
    }

    function reload() {
      if (typeof options.onReload === 'function') {
        options.onReload({ frame, source: lastSource });
        return;
      }
      try {
        if (frame.contentWindow?.location) {
          frame.contentWindow.location.reload();
          return;
        }
      } catch (_error) {
        // The iframe may be a browser PDF surface. Reassigning src is the safe fallback.
      }
      if (lastSource) frame.src = lastSource;
    }

    function goBack() {
      if (typeof options.onBack === 'function') {
        options.onBack({ backUrl });
        return;
      }
      if (history.length > 1) history.back();
      else location.href = backUrl;
    }

    backButton.addEventListener('click', goBack);
    reloadButton.addEventListener('click', reload);
    document.querySelectorAll('.cf-lang [data-lang]').forEach(button => {
      button.addEventListener('click', () => setTimeout(renderLabels, 30));
    });
    window.addEventListener('storage', event => {
      if (event.key === 'cyberdeck.lang') renderLabels();
    });

    renderLabels();
    reloadButton.disabled = true;

    return {
      root,
      frame,
      language,
      setSource,
      setStatus,
      showError,
      clearError,
      reload,
      goBack,
      setBackUrl(value) { backUrl = sameOriginPath(value, context.path); },
      setContext(next = {}) {
        if (next.path) context.path = next.path;
        if (next.icon) context.icon = next.icon;
        if (next.label) context.label = next.label;
        if (next.kicker) context.kicker = next.kicker;
        renderContext();
      },
      onLanguageChange(listener) {
        if (typeof listener !== 'function') return () => {};
        listeners.add(listener);
        return () => listeners.delete(listener);
      }
    };
  }

  window.CyberdeckViewerShell = Object.freeze({ init, language, localized, sameOriginPath });
})();
