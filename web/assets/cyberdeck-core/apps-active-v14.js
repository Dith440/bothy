/* CYBERDECK_APPS_ACTIVE_HEADER_V14_JS
   External same-origin helper for Vault's script-src 'self' CSP. */
(() => {
  'use strict';

  if (window.__cyberdeckAppsActiveHeaderV14) return;
  window.__cyberdeckAppsActiveHeaderV14 = true;

  const APP_PAGES = new Set([
    'ops', 'translate', 'media', 'gaming',
    'vault', 'tools', 'transfer', 'terminal'
  ]);
  const APP_PATH = /^\/(?:ops|translate|media|gaming|vault|tools|transfer|terminal)(?:\/|$)/;
  let observer = null;
  let pending = false;

  function isAppsPage() {
    const body = document.body;
    const page = body?.dataset?.page || '';
    return APP_PAGES.has(page) ||
      body?.classList?.contains('vault-page') ||
      APP_PATH.test(location.pathname || '/');
  }

  function findApps() {
    return document.querySelector(
      '#cf-header details.cf-apps, ' +
      'header.cf-header details.cf-apps, ' +
      '.cd-lite-header details.cf-apps, ' +
      'details.cf-apps'
    );
  }

  function apply() {
    pending = false;
    if (!isAppsPage()) return;

    const apps = findApps();
    if (!apps) return;

    if (!apps.classList.contains('active')) apps.classList.add('active');
    if (apps.dataset.appActive !== '1') apps.dataset.appActive = '1';

    const summary = apps.querySelector(':scope > summary') || apps.querySelector('summary');
    if (summary && summary.getAttribute('aria-current') !== 'page') {
      summary.setAttribute('aria-current', 'page');
    }

    const page = document.body?.dataset?.page || '';
    apps.querySelectorAll('.cf-apps-menu a[data-page]').forEach((link) => {
      const active = link.dataset.page === page ||
        (page === '' && link.dataset.page === 'vault' && document.body?.classList?.contains('vault-page'));
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else if (link.getAttribute('aria-current') === 'page') link.removeAttribute('aria-current');
    });
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(apply);
  }

  function boot() {
    apply();

    observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'childList') {
          schedule();
          return;
        }
        if (record.type === 'attributes') {
          const target = record.target;
          if (
            target === document.body ||
            target?.matches?.('.cf-apps, .cf-apps > summary, #cf-header, .cf-header')
          ) {
            schedule();
            return;
          }
        }
      }
    });

    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'data-page', 'data-app-active']
    });

    [0, 50, 150, 350, 800, 1600, 3000].forEach((delay) => setTimeout(apply, delay));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  window.addEventListener('pageshow', apply);
  window.addEventListener('focus', apply);
  window.addEventListener('cyberdeckLanguageChanged', apply);
})();
