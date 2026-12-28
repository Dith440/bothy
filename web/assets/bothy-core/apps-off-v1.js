/* BOTHY_APPS_OFF_V1
   Apps the device has switched off (bothy apps, BOTHY_APPS_OFF in /etc/bothy/bothy.conf) disappear from
   navigation and Home except for Ask AI and Translate. An app's own page says it is off instead of showing a
   page whose services aren't running. /bothy/apps.js, loaded just before this, sets
   window.BOTHY_APPS_OFF, and window.BOTHY_PORTABLE when Bothy runs inside Windows or Linux from the stick. Runs in <head>, so a hidden app is never drawn and then removed. */
(function () {
  'use strict';
  var off = window.BOTHY_APPS_OFF;
  if (!off || !off.length || window.__BOTHY_APPS_OFF_V1__) return;
  window.__BOTHY_APPS_OFF_V1__ = true;

  // id (the Home tile's name): [the top bar's data-page, the page's path, English name, German name]
  var APPS = {
    medical: ['medical', '/medical/', 'Medical', 'Medizin'],
    maps: ['maps', '/maps/', 'Maps', 'Karten'],
    knowledge: ['knowledge', '/knowledge/', 'Knowledge', 'Wissen'],
    library: ['kiwix', '/kiwix/', 'Library', 'Bibliothek'],
    ask: ['ask', '/ask/', 'Ask AI', 'KI fragen'],
    mesh: ['mesh', '/mesh/', 'Mesh', 'Mesh'],
    notes: ['ops', '/ops/', 'Notes', 'Notizen'],
    tools: ['tools', '/tools/', 'Tools', 'Werkzeuge'],
    translate: ['translate', '/translate/', 'Translate', 'Übersetzen'],
    transfer: ['transfer', '/transfer/', 'Files', 'Dateien'],
    vault: ['vault', '/vault/', 'Vault', 'Tresor'],
    webbrowser: ['webbrowser', '/webbrowser/', 'Browser', 'Browser'],
    media: ['media', '/media/', 'Media', 'Medien'],
    gaming: ['gaming', '/gaming/', 'Games', 'Spiele'],
    radio: ['radio', '/radio/', 'Radio', 'Radio'],
    terminal: ['terminal', '/terminal/', 'Terminal', 'Terminal']
  };

  // The design layers set display with very specific !important rules (several ids); :is(#x, *) matches
  // every element and counts as one id, so a chain of them outranks those rules on any page.
  var STRONG = 'html' + new Array(13).join(':is(#bothy-apps-off, *)') + ' body ';
  var hide = [], here = null, path = location.pathname || '/';
  off.forEach(function (id) {
    var app = APPS[id];
    if (!app) return;
    // Top bar, Apps menu and the phone menu link to the page by data-page; Home tiles name the app.
    if (id !== 'ask' && id !== 'translate') hide.push(STRONG + ':not(body)[data-page="' + app[0] + '"]', STRONG + '[data-home-id="' + id + '"]');
    if (path.indexOf(app[1]) === 0) here = id;
  });
  var css = hide.length ? hide.join(',\n') + ' { display: none !important; }\n' : '';
  if (here) {
    // Everything but the top bar makes way for the note.
    css += STRONG.replace(/ body $/, '') + ' body > :not(#cf-header):not(.cf-header):not(.bothy-app-off):not(script):not(style):not(link) { display: none !important; }\n' +
      '.bothy-app-off { display: grid; place-items: center; min-height: calc(100vh - 140px); padding: 24px 16px; box-sizing: border-box; }\n' +
      '.bothy-app-off > div { max-width: 520px; display: grid; justify-items: center; gap: 10px; text-align: center; padding: 32px 28px;' +
      ' background: var(--cab-surface, #fff); border: 1px solid var(--cab-edge, #ddd); border-radius: var(--cab-r-card, 12px); }\n' +
      '.bothy-app-off svg { width: 40px; height: 40px; color: var(--cab-muted, #777); margin-bottom: 6px; }\n' +
      '.bothy-app-off h1 { margin: 0; font-size: 1.5rem; font-weight: 750; color: var(--cab-ink, #222); }\n' +
      '.bothy-app-off p { margin: 0; color: var(--cab-muted, #666); line-height: 1.5; }\n' +
      '.bothy-app-off code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .875rem; padding: 6px 10px;' +
      ' border-radius: 8px; background: var(--cab-sunken, #f3f3f3); color: var(--cab-ink, #222); }\n' +
      '.bothy-app-off a { margin-top: 8px; font-weight: 650; color: var(--cab-accent-text, #2463c9); }\n';
  }
  var csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
  // A page whose own policy forbids inline styles (Vault) gets the rules as a constructed sheet instead.
  var strict = !!(csp && /style-src(?![^;]*unsafe-inline)/.test(csp.content) && document.adoptedStyleSheets);
  function addCss(text, attr, value) {
    if (strict) { var sheet = new CSSStyleSheet(); sheet.replaceSync(text); document.adoptedStyleSheets = document.adoptedStyleSheets.concat(sheet); return sheet; }
    var el = document.createElement('style'); if (attr) el.setAttribute(attr, value); el.textContent = text;
    (document.head || document.documentElement).appendChild(el); return el;
  }
  addCss(css, 'data-bothy-apps-off', 'v1');
  if (!here) return;

  function show() {
    if (document.querySelector('.bothy-app-off')) return;
    var de = String(document.documentElement.lang || '').toLowerCase().indexOf('de') === 0;
    var name = APPS[here][de ? 3 : 2];
    var box = document.createElement('section');
    box.className = 'bothy-app-off';
    box.setAttribute('aria-live', 'polite');
    box.innerHTML = '<div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"' +
      ' stroke-linejoin="round" aria-hidden="true"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg>' +
      '<h1></h1><p></p><code>sudo bothy apps on ' + here + '</code><a href="/"></a></div>';
    box.querySelector('h1').textContent = de ? '„' + name + '“ ist ausgeschaltet' : '“' + name + '” is switched off';
    box.querySelector('p').textContent = de
      ? 'Die App ist auf diesem Gerät ausgeschaltet: Ihre Dienste laufen nicht. Um sie wieder zu nutzen, auf dem Gerät ausführen:'
      : 'This app is switched off on this device: its services are stopped. To use it again, run this on the device:';
    if (window.BOTHY_PORTABLE) {
      box.querySelector('h1').textContent = de ? '„' + name + '“ braucht das ganze Bothy' : '“' + name + '” needs the whole Bothy';
      box.querySelector('p').textContent = de
        ? 'Im Browser geht diese App nicht. Starte den Computer von diesem Stick, um sie zu nutzen.'
        : 'This app doesn’t work in the browser. Start the computer from this stick to use it.';
      box.querySelector('code').remove();
    }
    box.querySelector('a').textContent = de ? 'Zur Startseite' : 'Go to Home';
    var header = document.getElementById('cf-header') || document.querySelector('body > .cf-header');
    if (header && header.parentNode === document.body) header.insertAdjacentElement('afterend', box);
    else document.body.insertBefore(box, document.body.firstChild);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show);
  else show();
})();
