/* BOTHY_PORTABLE_MODE_V1
   Bothy in the browser of a Windows or Linux computer (bothy_portable.py). Its server sends this at the end of
   /bothy/apps.js, which every page loads in <head>. It hides what only Bothy's own system has: the battery and
   temperature, notices, quick settings, the system status, and every settings page but Appearance. */
(function () {
  'use strict';
  var strong = 'html' + new Array(13).join(':is(#bothy-portable, *)') + ' body ';
  var gone = ['.cd-ups-v3-slot', '#cd-ups-v3-button', '.cf-header .cf-status', '#dkBell', '.deck-home-bar',
    '.cd-status-disclosure', 'details:has(> summary[data-cd-status])', '[data-home-id="ask"]',
    ':not(body)[data-page="ask"]', '[data-home-backup-notice]',
    '[data-settings-category-target]:not([data-settings-category-target="appearance"])',
    '[data-settings-category]:not([data-settings-category="appearance"])', '#settingsAuthStrip', '#authSidebarState'];
  var css = gone.map(function (part) { return strong + part; }).join(',\n') + ' { display: none !important; }\n';
  // In a title row the status also keeps the buttons on the right: there it stays as an empty place.
  css += strong + '[data-cd-std-row] > details[data-cd-slot="status"] { display: block !important; visibility: hidden !important;'
    + ' width: 0 !important; height: 0 !important; min-width: 0 !important; min-height: 0 !important; margin: 0 auto 0 -8px !important;'
    + ' padding: 0 !important; border: 0 !important; overflow: hidden !important; }\n';
  // A constructed sheet: the Vault's own policy forbids inline styles.
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = document.adoptedStyleSheets.concat(sheet);
  if (location.pathname.indexOf('/settings/') === 0 && location.hash !== '#appearance') {
    history.replaceState(null, '', '#appearance');
  }
  // Alt + Q and a swipe from the top open the quick settings: there is nothing in them to set here.
  document.addEventListener('keydown', function (event) {
    if (event.altKey && String(event.key).toLowerCase() === 'q') event.stopImmediatePropagation();
  }, true);
})();
