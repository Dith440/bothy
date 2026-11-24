/* BOTHY_SETTINGS_LANGUAGE_V1: Settings > Display > Language, the language of Bothy's screens on this screen.
   It replaces the EN/DE switch that was in the top bar. Every page reads it when it loads (bothy.lang), so a change
   reloads this page. Guides and protocols are written in English; German texts in older packs still show. */
(() => {
  'use strict';
  const select = document.getElementById('screenLanguage');
  if (!select) return;
  const current = () => {
    let saved = '';
    try { saved = localStorage.getItem('bothy.lang') || ''; } catch (_) { /* private storage: the page's language */ }
    return String(saved || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
  };
  select.value = current();
  select.addEventListener('change', () => {
    const value = select.value === 'de' ? 'de' : 'en';
    try { localStorage.setItem('bothy.lang', value); } catch (_) { /* then only this page changes */ }
    document.documentElement.lang = value;
    window.dispatchEvent(new CustomEvent('bothyLanguageChanged', {detail: {lang: value}}));
    location.reload();
  });
})();
