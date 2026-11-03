// BOTHY_KNOWLEDGE_EDIT_LINK_V1: the pencil in the Knowledge bar opens the Knowledge editor, at the guide on screen.
(() => {
  'use strict';
  const button = document.getElementById('khEditToggle');
  if (!button) return;
  const german = () => {
    let saved = '';
    try { saved = localStorage.getItem('bothy.lang') || ''; } catch (_) { /* private window */ }
    return String(saved || document.documentElement.lang || 'en').toLowerCase().startsWith('de');
  };
  const label = () => {
    const text = german() ? 'Anleitungen bearbeiten' : 'Edit guides';
    button.title = text;
    button.setAttribute('aria-label', text);
  };
  button.removeAttribute('aria-pressed');
  button.removeAttribute('aria-disabled');
  label();
  window.addEventListener('bothyLanguageChanged', label);
  button.addEventListener('click', () => {
    const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    const target = parts[0] === 'guide' && parts[1] && parts[2]
      ? `#/find/${encodeURIComponent(parts[1])}/${encodeURIComponent(parts[2])}` : '';
    location.href = '/knowledge/edit/' + target;
  });
})();
