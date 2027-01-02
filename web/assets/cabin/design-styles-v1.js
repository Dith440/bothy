/* BOTHY_DESIGN_STYLES_V1 — loads the stylesheet of the design in use, and no other; and the sidebar's (side-nav-v1.css)
   where the top bar is set to be one.

   Runs in <head> right after cabin.css, which draws Classic and has the few rules every design needs. By then
   look-v1.js has set data-bothy-design, so the page's own design is written into the page as a normal
   stylesheet: the browser waits for it before it draws, as for the others.

   Settings › Appearance shows a design at once, before it is saved: all() gets the others when that panel
   opens, and any design that is chosen without that (bothyLookChanged) is added here, in the same place, so
   the pages' own styles still come after it. */
(function () {
  'use strict';
  if (window.BothyDesignStyles) return;

  var FILES = {
    rugged: '/assets/rugged/rugged.css?v=0f801f00f3',
    ranger: '/assets/ranger/ranger.css?v=7b9dad0e6c',
    signal: '/assets/signal/signal.css?v=6b57ed2afa',
    hearth: '/assets/hearth/hearth.css?v=3611b82e34'
  };
  var SIDE = '/assets/cabin/side-nav-v1.css?v=2c9cce1202';
  var place = document.currentScript, side = null;

  function has(design) { return !!document.querySelector('link[data-design-styles="' + design + '"]'); }
  function onSide() { return document.documentElement.getAttribute('data-bothy-nav') === 'side'; }

  function add(design) {
    if (!Object.prototype.hasOwnProperty.call(FILES, design) || has(design)) return;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FILES[design];
    link.setAttribute('data-design-styles', design);
    if (place && place.parentNode) place.parentNode.insertBefore(link, place.nextSibling);
    else document.head.appendChild(link);
  }

  function addSide() {
    if (side || document.querySelector('link[data-side-nav]')) return;
    side = document.createElement('link');
    side.rel = 'stylesheet';
    side.href = SIDE;
    side.setAttribute('data-side-nav', '');
    if (place && place.parentNode) place.parentNode.insertBefore(side, place.nextSibling);
    else document.head.appendChild(side);
  }

  var now = document.documentElement.getAttribute('data-bothy-design');
  if (Object.prototype.hasOwnProperty.call(FILES, now)) {
    if (document.readyState === 'loading' && place) {
      document.write('<link rel="stylesheet" href="' + FILES[now] + '" data-design-styles="' + now + '">');
    } else add(now);
  }
  if (onSide()) {
    if (document.readyState === 'loading' && place) document.write('<link rel="stylesheet" href="' + SIDE + '" data-side-nav>');
    else addSide();
  }

  window.addEventListener('bothyLookChanged', function (event) {
    var look = event.detail && event.detail.look;
    if (look) add(look.design);
    if (onSide()) addSide();
  });
  window.BothyDesignStyles = { all: function () { Object.keys(FILES).forEach(add); addSide(); } };
})();
