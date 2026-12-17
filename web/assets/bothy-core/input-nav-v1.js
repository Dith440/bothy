/* BOTHY_INPUT_NAV_V1
   Moving around the pages without a pointer: with a gamepad, and with GPIO buttons (BOTHY_BUTTONS).

   Gamepad: the D-pad or left stick moves to the nearest button or link in that direction, A presses it,
   B goes back (closes the open dialog first), Start goes Home, the shoulder buttons scroll. It only
   reacts to the gamepad, and only while this page has the focus, so a game running in its own window
   doesn't move the page behind it.

   GPIO buttons send the arrow keys, Enter and Escape. When /bothy/input.json says the device has
   them (bothy buttons apply), the arrow keys move between buttons and links the same way, and Escape
   goes back when no dialog is open. Without buttons the keyboard works as it always did.

   Where nothing lies in a direction, the page scrolls instead. Text fields keep their own keys. */
(function () {
  'use strict';
  if (window.__BOTHY_INPUT_NAV_V1__) return;
  window.__BOTHY_INPUT_NAV_V1__ = true;

  var FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex], ' +
    '[contenteditable="true"], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"]';
  var MODAL = 'dialog[open], [aria-modal="true"], [role="dialog"], [role="alertdialog"]';
  var TEXT_TYPES = /^(text|search|email|url|tel|password|number|date|time|datetime-local|month|week)$/;
  var REPEAT_DELAY = 380, REPEAT_EVERY = 110, STICK = 0.6;
  var keysNavigate = false;

  // ---- the focus ring while navigating ------------------------------------------------------------
  var csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
  // A page whose own policy forbids inline styles (Vault) gets the rules as a constructed sheet instead.
  var strict = !!(csp && /style-src(?![^;]*unsafe-inline)/.test(csp.content) && document.adoptedStyleSheets);
  function addCss(text, attr, value) {
    if (strict) { var sheet = new CSSStyleSheet(); sheet.replaceSync(text); document.adoptedStyleSheets = document.adoptedStyleSheets.concat(sheet); return sheet; }
    var el = document.createElement('style'); if (attr) el.setAttribute(attr, value); el.textContent = text;
    (document.head || document.documentElement).appendChild(el); return el;
  }
  addCss(
    // As strong as the design layer's own rules (Cabin, the classic core), which turn the outline off on :focus.
    ':is(html#case-root#case-root#case-root, html).bothy-input-nav body [data-bothy-nav-focus]:not(#bothy-x):not(#bothy-y):not(#bothy-z) {' +
    ' outline: 3px solid var(--cab-accent-text, #4ea3ff) !important; outline-offset: 2px !important; }');

  function navigating(on) {
    document.documentElement.classList.toggle('bothy-input-nav', on);
  }

  // The ring follows an attribute rather than :focus, so it also shows the place a dialog or the page
  // moved the focus to, and never depends on the window having the system focus.
  var marked = null;
  function mark(el) {
    if (marked === el) return;
    if (marked) marked.removeAttribute('data-bothy-nav-focus');
    marked = el && el !== document.body ? el : null;
    if (marked) marked.setAttribute('data-bothy-nav-focus', '');
  }
  document.addEventListener('focusin', function (event) { mark(event.target); });
  ['pointerdown', 'mousemove', 'touchstart'].forEach(function (type) {
    window.addEventListener(type, function () { navigating(false); }, { passive: true, capture: true });
  });

  // ---- what can be reached ----------------------------------------------------------------------------
  function shown(el) {
    if (!el.getClientRects().length || el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    // Parked off the page until it gets the focus, like a "Skip to content" link: not a place to move to.
    var r = el.getBoundingClientRect();
    if (r.bottom + window.scrollY <= 0 || r.right + window.scrollX <= 0 || r.width < 2 || r.height < 2) return false;
    var css = getComputedStyle(el);
    return css.visibility !== 'hidden' && css.display !== 'none' && css.pointerEvents !== 'none';
  }

  function openModal() {
    var all = Array.prototype.filter.call(document.querySelectorAll(MODAL), function (el) {
      return el.tagName !== 'DIALOG' || el.open ? shown(el) : false;
    });
    return all.length ? all[all.length - 1] : null;  // the last one opened sits on top
  }

  // An open dropdown menu, such as the top bar's Apps menu (a <details> whose summary controls a panel).
  function openMenu() {
    var summary = document.querySelector('details[open] > summary[aria-controls], details[open] > summary[aria-expanded="true"]');
    return summary && shown(summary) ? summary.parentElement : null;
  }

  function candidates(scope) {
    return Array.prototype.filter.call(scope.querySelectorAll(FOCUSABLE), function (el) {
      return !el.disabled && el.tabIndex >= 0 && shown(el);
    });
  }

  function typing(el) {
    if (!el || el === document.body) return false;
    if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
    return el.tagName === 'INPUT' && TEXT_TYPES.test(el.type || 'text');
  }

  // ---- moving -----------------------------------------------------------------------------------------
  var AXIS = {
    up: { dx: 0, dy: -1 }, down: { dx: 0, dy: 1 }, left: { dx: -1, dy: 0 }, right: { dx: 1, dy: 0 }
  };

  function gap(a1, a2, b1, b2) {  // distance between two ranges, 0 when they overlap
    return Math.max(0, Math.max(a1, b1) - Math.min(a2, b2));
  }

  function best(from, list, dir) {
    var d = AXIS[dir], r = from.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var winner = null, score = Infinity;
    list.forEach(function (el) {
      if (el === from || el.contains(from) || from.contains(el)) return;
      var c = el.getBoundingClientRect();
      var ex = c.left + c.width / 2, ey = c.top + c.height / 2;
      var ahead, along, across;
      if (d.dy) {
        ahead = d.dy > 0 ? ey > cy + 1 && c.bottom > r.bottom - 1 : ey < cy - 1 && c.top < r.top + 1;
        along = d.dy > 0 ? Math.max(0, c.top - r.bottom) : Math.max(0, r.top - c.bottom);
        across = gap(r.left, r.right, c.left, c.right);
      } else {
        ahead = d.dx > 0 ? ex > cx + 1 && c.right > r.right - 1 : ex < cx - 1 && c.left < r.left + 1;
        along = d.dx > 0 ? Math.max(0, c.left - r.right) : Math.max(0, r.left - c.right);
        across = gap(r.top, r.bottom, c.top, c.bottom);
      }
      if (!ahead) return;
      var s = along + across * 3 + Math.hypot(ex - cx, ey - cy) / 100;
      if (s < score) { score = s; winner = el; }
    });
    return winner;
  }

  function scroller(el) {
    for (var node = el; node && node !== document.body; node = node.parentElement) {
      var css = getComputedStyle(node);
      if (/(auto|scroll)/.test(css.overflowY + css.overflowX) &&
          (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1)) return node;
    }
    return document.scrollingElement || document.documentElement;
  }

  function scrollBy(dir, from, share) {
    var box = scroller(from || document.body);
    var h = box === document.scrollingElement ? window.innerHeight : box.clientHeight;
    var w = box === document.scrollingElement ? window.innerWidth : box.clientWidth;
    box.scrollBy({ left: AXIS[dir].dx * w * share, top: AXIS[dir].dy * h * share, behavior: 'smooth' });
  }

  function focusEl(el) {
    navigating(true);
    el.focus({ preventScroll: true });
    mark(el);
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }

  // Returns true when the focus moved; otherwise the caller lets the page scroll.
  function move(dir) {
    var scope = openModal() || document;
    var list = candidates(scope);
    if (!list.length) return false;
    var from = document.activeElement;
    if (!from || from === document.body || !scope.contains(from) || !shown(from)) {
      // Nothing chosen yet: start with the first control in view (top left), or the first one at all.
      var inView = list.filter(function (el) {
        var c = el.getBoundingClientRect();
        return c.bottom > 0 && c.top < window.innerHeight && c.right > 0 && c.left < window.innerWidth;
      });
      var pick = (inView.length ? inView : list).slice().sort(function (a, b) {
        var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return (ra.top - rb.top) || (ra.left - rb.left);
      })[0];
      focusEl(pick);
      return true;
    }
    var next = best(from, list, dir);
    if (!next) return false;
    focusEl(next);
    return true;
  }

  function press() {
    var el = document.activeElement;
    if (!el || el === document.body) return move('down');
    navigating(true);
    if (typing(el)) { el.focus(); return true; }
    el.click();
    return true;
  }

  function goBack(fromKey) {
    var menu = !openModal() && openMenu();
    if (menu) {
      if (!fromKey) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      if (menu.open) menu.querySelector('summary').click();  // its own toggle, so the page updates with it
      if (menu.open) menu.open = false;
      var summary = menu.querySelector('summary');
      if (summary && shown(summary)) focusEl(summary);
      return;
    }
    var modal = openModal();
    if (modal) {
      if (!fromKey) {  // a gamepad's B: let the page close its dialog the way Escape does
        var target = document.activeElement && modal.contains(document.activeElement) ? document.activeElement : modal;
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      }
      if (openModal() === modal && modal.tagName === 'DIALOG' && modal.open) modal.close();
      if (openModal() === modal) {
        var close = modal.querySelector('[data-close], [data-dismiss], .close, [aria-label*="lose" i], [aria-label*="chließen" i]');
        if (close && shown(close)) close.click();
      }
      return;
    }
    if (location.pathname !== '/' && history.length > 1) history.back();
    else if (location.pathname !== '/') location.href = '/';
  }

  // ---- keys (GPIO buttons) -----------------------------------------------------------------------------
  var KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  var modalAtKeydown = null;

  window.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') modalAtKeydown = openModal() || openMenu();
  }, true);

  window.addEventListener('keydown', function (event) {
    if (!keysNavigate || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    var target = event.target;
    if (event.key === 'Escape') {
      // A dialog that was open got its Escape already; with none, Escape means back.
      if (!typing(target) && (!modalAtKeydown || modalAtKeydown.tagName === 'DETAILS' && modalAtKeydown.open)) {
        event.preventDefault();
        goBack(true);
      }
      return;
    }
    var dir = KEYS[event.key];
    if (!dir || typing(target) || (target && target.closest &&
        target.closest('[role="slider"], [role="listbox"], [role="menu"], [role="tablist"], [role="grid"], .maplibregl-canvas-container, .xterm'))) return;
    if (move(dir)) event.preventDefault();
  });

  function loadSetting() {
    fetch('/bothy/input.json', { cache: 'no-cache' }).then(function (r) {
      return r.status === 200 ? r.json() : null;
    }).then(function (data) {
      keysNavigate = !!(data && data.buttons && data.buttons.length);
    }).catch(function () {});
  }
  loadSetting();

  // ---- gamepads -----------------------------------------------------------------------------------------
  var held = {};       // control -> {since, last}
  var polling = false;

  function pads() {
    try { return Array.prototype.filter.call(navigator.getGamepads ? navigator.getGamepads() : [], Boolean); }
    catch (e) { return []; }
  }

  function pressedNow(pad) {
    var b = function (i) { return !!(pad.buttons[i] && pad.buttons[i].pressed); };
    var x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    return {
      up: b(12) || y < -STICK, down: b(13) || y > STICK, left: b(14) || x < -STICK, right: b(15) || x > STICK,
      a: b(0), b: b(1), start: b(9), lb: b(4), rb: b(5)
    };
  }

  function act(control) {
    if (AXIS[control]) { if (!move(control)) scrollBy(control, document.activeElement, 0.35); }
    else if (control === 'a') press();
    else if (control === 'b') goBack(false);
    else if (control === 'start') { if (location.pathname !== '/') location.href = '/'; }
    else if (control === 'lb') scrollBy('up', document.activeElement, 0.8);
    else if (control === 'rb') scrollBy('down', document.activeElement, 0.8);
  }

  function poll() {
    if (document.hidden || !document.hasFocus() || document.querySelector('#deckInput[open]')) {
      held = {}; polling = false; return;
    }
    var list = pads();
    if (!list.length) { polling = false; held = {}; return; }
    requestAnimationFrame(poll);

    var now = performance.now(), state = {};
    list.forEach(function (pad) {
      var p = pressedNow(pad);
      Object.keys(p).forEach(function (k) { state[k] = state[k] || p[k]; });
    });
    Object.keys(state).forEach(function (control) {
      if (!state[control]) { delete held[control]; return; }
      var h = held[control];
      if (!h) { held[control] = { since: now, last: now }; act(control); return; }
      if (h.stale) return;  // held since the page opened: waits for a release
      var repeats = AXIS[control] || control === 'lb' || control === 'rb';
      if (repeats && now - h.since > REPEAT_DELAY && now - h.last > REPEAT_EVERY) { h.last = now; act(control); }
    });
  }

  function startPolling() {
    // Only the top page reads the gamepad, so a page shown inside another doesn't act twice.
    if (polling || window.top !== window || !pads().length) return;
    polling = true;
    // A button held while the page loaded (the press that opened it) mustn't act again here.
    var now = performance.now();
    pads().forEach(function (pad) {
      var p = pressedNow(pad);
      Object.keys(p).forEach(function (k) { if (p[k]) held[k] = { since: now, last: now, stale: true }; });
    });
    requestAnimationFrame(poll);
  }

  window.addEventListener('gamepadconnected', startPolling);
  window.addEventListener('focus', startPolling);
  document.addEventListener('visibilitychange', startPolling);
  document.addEventListener('close', startPolling, true);
  startPolling();

  window.BothyInputNav = { move: move, press: press, back: function () { goBack(false); }, reload: loadSetting };
})();
