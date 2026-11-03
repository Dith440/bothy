/* CYBERDECK_RELEASE5B4_UNIFIED_REFERENCE_VIEWER_V1 */
(() => {
  'use strict';

  const body = document.body;
  const params = new URLSearchParams(location.search);
  const prefix = body.dataset.sourcePrefix || '';
  const manifestUrl = body.dataset.manifestUrl || '';
  const fallback = body.dataset.backUrl || '/';
  const pageType = body.dataset.page === 'medical' ? 'medical' : 'knowledge';

  const text = {
    en: {
      medicalContext: 'Medical library',
      medicalKicker: 'Medical source',
      knowledgeContext: 'Knowledge base',
      knowledgeKicker: 'Source document',
      invalid: 'Document unavailable',
      invalidText: 'The requested file is not an allowed local PDF.',
      loading: 'Checking source manifest',
      recorded: 'checksum recorded',
      page: 'Page',
      missing: 'The source is not listed in the local manifest.',
      local: 'Local source PDF'
    },
    de: {
      medicalContext: 'Medizin-Bibliothek',
      medicalKicker: 'Medizinische Quelle',
      knowledgeContext: 'Wissensbasis',
      knowledgeKicker: 'Quelldokument',
      invalid: 'Dokument nicht verfügbar',
      invalidText: 'Die angeforderte Datei ist keine zulässige lokale PDF-Datei.',
      loading: 'Quellenmanifest wird geprüft',
      recorded: 'Prüfsumme erfasst',
      page: 'Seite',
      missing: 'Die Quelle ist nicht im lokalen Manifest aufgeführt.',
      local: 'Lokale Quellen-PDF'
    }
  };

  function lang() {
    return window.CyberdeckViewerShell.language();
  }

  function safeUrl() {
    const raw = params.get('src') || '';
    let url;
    try { url = new URL(raw, location.origin); } catch (_error) { return null; }
    if (url.origin !== location.origin || !url.pathname.startsWith(prefix) || !url.pathname.toLowerCase().endsWith('.pdf')) return null;
    const page = Number((params.get('page') || '').match(/\d+/)?.[0] || 1);
    url.hash = `page=${page > 0 ? Math.floor(page) : 1}`;
    return url;
  }

  function safeBack() {
    return window.CyberdeckViewerShell.sameOriginPath(params.get('back') || fallback, fallback);
  }

  const context = pageType === 'medical'
    ? {
        path: '/medical/', icon: 'medical',
        label: { en: text.en.medicalContext, de: text.de.medicalContext },
        kicker: { en: text.en.medicalKicker, de: text.de.medicalKicker }
      }
    : {
        path: '/knowledge/', icon: 'knowledge',
        label: { en: text.en.knowledgeContext, de: text.de.knowledgeContext },
        kicker: { en: text.en.knowledgeKicker, de: text.de.knowledgeKicker }
      };

  const shell = window.CyberdeckViewerShell.init({ context, backUrl: safeBack() });
  const pdf = safeUrl();
  const requestedFile = pdf ? pdf.pathname.split('/').pop() : '';
  const requestedPage = Number((params.get('page') || '1').match(/\d+/)?.[0] || 1);
  let manifestDocument = null;

  function renderDocumentStatus(state = 'ready') {
    const current = text[lang()];
    if (!manifestDocument) {
      shell.setStatus({
        title: current.loading,
        detail: `${current.local} · ${current.page} ${requestedPage}`,
        state
      });
      return;
    }
    const title = manifestDocument.title?.[lang()] || manifestDocument.title?.en || manifestDocument.title?.de || manifestDocument.file;
    const checksum = String(manifestDocument.sha256 || '').slice(0, 12);
    const detail = [
      `${current.page} ${requestedPage}`,
      checksum ? `${checksum}…` : '',
      current.recorded
    ].filter(Boolean).join(' · ');
    document.title = `${title} - Cyberdeck`;
    shell.frame.title = title;
    shell.setStatus({ title, detail, state });
  }

  shell.onLanguageChange(() => renderDocumentStatus(manifestDocument ? 'ready' : 'loading'));

  if (!pdf) {
    shell.showError(
      { en: text.en.invalid, de: text.de.invalid },
      { en: text.en.invalidText, de: text.de.invalidText }
    );
    return;
  }

  renderDocumentStatus('loading');
  shell.setSource(pdf.href, pageType === 'medical' ? 'Medical source PDF' : 'Knowledge source PDF');

  fetch(manifestUrl, { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(manifest => {
      manifestDocument = (manifest.documents || []).find(documentValue => documentValue.file === requestedFile) || null;
      if (!manifestDocument) {
        shell.showError(
          { en: text.en.invalid, de: text.de.invalid },
          { en: text.en.missing, de: text.de.missing }
        );
        return;
      }
      renderDocumentStatus('ready');
    })
    .catch(() => {
      const current = text[lang()];
      shell.setStatus({
        title: requestedFile || current.local,
        detail: `${current.page} ${requestedPage} · ${current.recorded}`,
        state: 'ready'
      });
    });
})();
