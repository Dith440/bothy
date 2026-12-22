/* BOTHY_MAINTAINABILITY_FOUNDATION_V1 · Settings entry point */
(() => {
  'use strict';
  function addLink() {
    if (!location.pathname.startsWith('/settings') || document.getElementById('bothyPlatformCard')) return;
    const pane = document.querySelector('[data-settings-category="maintenance"]') || document.querySelector('[data-settings-category="operations"]');
    if (!pane) return;
    const card = document.createElement('section');
    card.id = 'bothyPlatformCard';
    card.className = 'cf-panel settings-card';
    card.dataset.bothyMaintainability = 'v1';
    card.innerHTML = `
      <div class="settings-head">
        <div><h2>Versions and checks</h2></div>
      </div>
      <p class="settings-muted">Which version runs here, and whether its files are in order.</p>
      <div class="button-grid two"><a class="cf-btn" href="/system/">Open System</a></div>`;
    pane.appendChild(card);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addLink, { once: true });
  else addLink();
  [250, 900, 2200].forEach(delay => setTimeout(addLink, delay));
  document.addEventListener('bothy:settings-ready', addLink);
})();
