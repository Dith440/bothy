/* CYBERDECK_MAINTAINABILITY_FOUNDATION_V1 · Settings entry point */
(() => {
  'use strict';
  function addLink() {
    if (!location.pathname.startsWith('/settings') || document.getElementById('cyberdeckPlatformCard')) return;
    const pane = document.querySelector('[data-settings-category="maintenance"]') || document.querySelector('[data-settings-category="operations"]');
    if (!pane) return;
    const card = document.createElement('section');
    card.id = 'cyberdeckPlatformCard';
    card.className = 'cf-panel settings-card';
    card.dataset.cyberdeckMaintainability = 'v1';
    card.innerHTML = `
      <div class="settings-head">
        <div><p class="cf-kicker">Platform</p><h2>Releases + quality</h2></div>
        <span class="settings-pill">maintainability</span>
      </div>
      <p class="settings-muted">Installed releases, route registry, header and design contracts, browser checks, staging, atomic activation and rollback tools.</p>
      <div class="button-grid two"><a class="cf-btn" href="/system/">Open Platform</a></div>`;
    pane.appendChild(card);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addLink, { once: true });
  else addLink();
  [250, 900, 2200].forEach(delay => setTimeout(addLink, delay));
  document.addEventListener('cyberdeck:settings-ready', addLink);
})();
