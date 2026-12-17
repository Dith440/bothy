/* BOTHY_POPUP_FRAME_V1: one close button for every popup.
 *
 * Every popup gets the X of the medicine popup: a round 44px button without a frame, 16px from the popup's top right
 * corner, with the popup's first line of title text centred on it. The pages keep their own markup; this finds open
 * popups (a <dialog>, an aria-modal box or one of the older modal layers), and for each one:
 *   - finds the popup's box (the "card": the first box with a background that doesn't cover the whole screen),
 *   - takes the popup's own icon-only close button, or adds one when the popup has a Cancel or Close button (it then
 *     does what that button does) or is a <dialog> (it closes it),
 *   - puts it in the corner: in the card, or around it when the card itself scrolls, so it never scrolls away,
 *   - moves the title row so its first line sits on the X's centre, and keeps it clear of the X.
 * A popup that must be answered (a lock screen) opts out with data-bothy-popup-no-x on its outer element.
 */
(function () {
  'use strict';
  if (window.bothyPopupFrame) return;

  var ROOTS = 'dialog[open], [aria-modal="true"], [role="dialog"], [role="alertdialog"], .maplibregl-popup-content, .vault-modal-backdrop, .media-modal-backdrop, ' +
    '.media-folder-modal, .tr-modal, .med20-modal, .mesh-pref-modal, .mesh-settings-modal-v8, ' +
    '.settings-backup-dialog-layer-v1, .settings-connectivity-dialog-v7c, .kh-media-modal';
  var SKIP = '[data-bothy-popup-no-x], ' +
    '.settings-auth-dialog, .settings-lock-overlay';
  var CLOSE_LABEL = /^(close|schließen|schliessen|dismiss)\b/i;
  var CLOSE_CLASS = /(^|[\s_-])close([\s_-]|$)/i;
  var GLYPH = /^[×✕✖xX]$/;
  var CANCEL_TEXT = /^(cancel|abbrechen|close|schließen|done|fertig|not now|nicht jetzt|keep|behalten|later|später|back|zurück)$/i;
  var EDGE = 16, SIZE = 44, GAP = 10;
  var ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  var state = new WeakMap();  // popup root -> {card, x, head, made, shown}
  var queued = false;

  function de() { return String(document.documentElement.lang || '').toLowerCase().indexOf('de') === 0; }
  function px(v) { return parseFloat(v) || 0; }
  function hasBg(el) {
    var s = getComputedStyle(el), c = s.backgroundColor;
    return (c && c !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(c)) || (s.backgroundImage && s.backgroundImage !== 'none');
  }
  function full(el) {
    var r = el.getBoundingClientRect();
    return r.width >= window.innerWidth * 0.98 && r.height >= window.innerHeight * 0.98;
  }
  function shown(el) {
    if (!el.isConnected) return false;
    var r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' &&
      !el.closest('[hidden]') && !(el.tagName === 'DIALOG' && !el.open);
  }
  function scroller(el) { return /(auto|scroll)/.test(getComputedStyle(el).overflowY); }
  function sameBox(a, b) {
    var x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
    return Math.abs(x.left - y.left) < 2 && Math.abs(x.top - y.top) < 2 && Math.abs(x.width - y.width) < 2 && Math.abs(x.height - y.height) < 2;
  }

  // The popup's box: the outer element when it is the box, else the first child box with a background.
  function findCard(root) {
    // Scrollbars can make an overlay narrower than the viewport. Prefer the
    // declared dialog to guessing by the backdrop's size or paint order.
    var box = root.querySelector(':scope > [role="dialog"], :scope > [role="alertdialog"]');
    if (box && shown(box)) return box;
    if (root.matches('.cd-mobile-nav-drawer, #cd-ups-v3-panel, .maplibregl-popup-content')) return root;
    var el = root;
    for (var depth = 0; depth < 6; depth++) {
      if (el !== root || root.tagName === 'DIALOG' || !full(el)) {
        if (hasBg(el) && !full(el)) return el;
      }
      var kids = [].filter.call(el.children, function (k) {
        var r = k.getBoundingClientRect();
        return r.width >= 200 && r.height >= 40 && getComputedStyle(k).display !== 'none' && !k.matches('.bothy-popup-x');
      });
      // A full-screen child with a background is a backdrop next to the box (Translate, Medical): the box comes first.
      var next = kids.filter(function (k) { return hasBg(k) && !full(k); })[0] ||
        kids.filter(function (k) { return !full(k); })[0] || kids.filter(hasBg)[0] || kids[0];
      if (!next) break;
      // A box that fills the whole screen (a phone, a short window). A backdrop next to a smaller box never gets
      // here: the smaller box is preferred above.
      if (hasBg(next) && full(next) && (el !== root || hasBg(root) || root.tagName === 'DIALOG')) return next;
      el = next;
    }
    return hasBg(el) ? el : root;
  }

  function isCloseButton(b) {
    if (b.matches('[data-track-close], [data-album-close], [data-media-player-close], .maplibregl-popup-close-button')) return true;
    if (b.matches('[class*="backdrop"], [aria-hidden="true"]')) return false;
    if (b.closest('.bothy-popup-x')) return b.classList.contains('bothy-popup-x');
    var text = (b.textContent || '').trim(), label = b.getAttribute('aria-label') || b.getAttribute('title') || '';
    var r = b.getBoundingClientRect();
    // Icon-only: no text, a × glyph, or a "Close" the icon layer shows as an icon in a small square button.
    var iconOnly = text === '' || GLYPH.test(text) || b.hasAttribute('data-cd-icon-only') || b.dataset.cdIconOnly === '1' ||
      (CLOSE_LABEL.test(text) && r.width <= 56);
    var closey = CLOSE_LABEL.test(label) || CLOSE_LABEL.test(text) || CLOSE_CLASS.test(typeof b.className === 'string' ? b.className : '') ||
      (!label && /^[×✕✖]$/.test(text)) || b.dataset.cdIcon === 'close' || b.hasAttribute('data-med-close');
    return iconOnly && closey && r.width <= 64 && r.height <= 64;
  }

  function cancelButton(root) {
    return [].filter.call(root.querySelectorAll('button, [role="button"]'), function (b) {
      return !b.classList.contains('bothy-popup-x') && shown(b) && CANCEL_TEXT.test((b.textContent || '').trim());
    })[0] || null;
  }

  function makeX(root) {
    var cancel = cancelButton(root);
    if (!cancel && root.tagName !== 'DIALOG') return null;  // nothing safe to do: leave the popup as it is
    var x = document.createElement('button');
    x.type = 'button';
    x.addEventListener('click', function () {
      var now = cancelButton(root);
      if (now) now.click();
      else if (root.tagName === 'DIALOG' && root.open) {
        var ev = new Event('cancel', {cancelable: true});
        if (root.dispatchEvent(ev)) root.close();
      }
    });
    return x;
  }

  function dress(x) {
    if (!x.classList.contains('bothy-popup-x')) {
      x.classList.add('bothy-popup-x');
      x.innerHTML = ICON;
      x.setAttribute('data-rf-no-icons', '');
      x.removeAttribute('data-cd-icon');
    }
    var word = de() ? 'Schließen' : 'Close';
    if (!x.getAttribute('aria-label')) x.setAttribute('aria-label', word);
    if (!x.getAttribute('title')) x.setAttribute('title', word);
    if (x.tagName === 'BUTTON' && !x.getAttribute('type')) x.type = 'button';
  }

  // Where the X lives: the card, or the box around it when the card scrolls (so the X stays in place).
  function anchorFor(card, root) {
    var el = card;
    while (scroller(el) && el !== root && el.parentElement && sameBox(el.parentElement, el)) el = el.parentElement;
    return el;
  }

  // The title row: the card's child that holds the first heading (or the first text) near the top.
  function titleRow(card, x) {
    var cr = card.getBoundingClientRect();
    var heads = card.querySelectorAll('h1, h2, h3, h4, legend, [class*="title"]:not(button):not(input), header');
    for (var i = 0; i < heads.length; i++) {
      var h = heads[i];
      if (x.contains(h) || !shown(h)) continue;
      var r = h.getBoundingClientRect();
      if (r.top - cr.top > 120) break;
      var row = h;
      // Climb to the header row around the heading, never to a box that holds the popup's content too (that box
      // would get the X's room taken off its whole width).
      var tallest = Math.max(160, cr.height * 0.45);
      while (row.parentElement && row.parentElement !== card && row.parentElement.contains(h) &&
             row.parentElement.getBoundingClientRect().top - cr.top < 120 && row.parentElement !== x.parentElement) {
        var p = row.parentElement;
        if (scroller(p) || p.children.length > 6 || p.getBoundingClientRect().height > tallest) break;
        row = p;
      }
      return row;
    }
    return null;
  }

  // The first line of text in the row: its vertical middle.
  function firstLineMiddle(row) {
    var walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, {acceptNode: function (n) {
      return n.textContent.trim() && n.parentElement && shown(n.parentElement) && !n.parentElement.closest('.bothy-popup-x, button, input, select, textarea')
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }});
    var node = walker.nextNode();
    if (!node) return null;
    var range = document.createRange();
    range.selectNodeContents(node);
    var rects = range.getClientRects();
    if (!rects.length) return null;
    return rects[0].top + rects[0].height / 2;
  }

  // Padding changes at mobile breakpoints, even on a previously opened dialog.
  function stickyOffsets(x, anchor) {
    var cs = getComputedStyle(anchor);
    x.style.setProperty('--bpx-top', (EDGE - px(cs.paddingTop)) + 'px');
    x.style.setProperty('--bpx-mr', (EDGE - px(cs.paddingRight)) + 'px');
  }

  function align(s) {
    if (!s.x.isConnected) return;
    if (s.x.dataset.bothyPopupX === 'sticky') {
      stickyOffsets(s.x, s.x.parentElement);
      if (s.x.parentElement.scrollTop) return;
    }
    var head = s.head;
    if (!head || !head.isConnected) return;
    if (head.dataset.bpfMt === undefined) {
      head.dataset.bpfMt = head.style.marginTop || '';
      head.dataset.bpfPr = head.style.paddingRight || '';
    }
    head.style.marginTop = head.dataset.bpfMt;
    head.style.paddingRight = head.dataset.bpfPr;
    var xr = s.x.getBoundingClientRect();
    var mid = firstLineMiddle(head);
    if (mid !== null) {
      var shift = (xr.top + xr.height / 2) - mid;
      if (Math.abs(shift) > 0.5 && Math.abs(shift) <= 28) head.style.setProperty('margin-top', (px(getComputedStyle(head).marginTop) + shift) + 'px', 'important');
    }
    var hr = head.getBoundingClientRect(), room = xr.left - GAP;
    if (hr.right > room && hr.left < xr.left && hr.top < xr.bottom) {
      head.style.setProperty('padding-right', (px(getComputedStyle(head).paddingRight) + (hr.right - room)) + 'px', 'important');
    }
  }

  function frame(root) {
    var s = state.get(root);
    if (s && s.x.isConnected && s.card.isConnected && root.contains(s.x)) {
      if (!s.head || !s.head.isConnected) { s.head = titleRow(s.card, s.x); s.shown = false; }  // the page redrew it
      if (!s.shown) { s.shown = true; requestAnimationFrame(function () { align(s); }); }
      return;
    }
    var card = findCard(root);
    var x = [].find.call(card.querySelectorAll('button, [role="button"]'), function (b) {
      return isCloseButton(b) && shown(b);
    });
    var made = false;
    if (!x && root.matches('.maplibregl-popup-content')) return;
    if (!x) { x = makeX(root); made = true; }
    if (!x) return;
    dress(x);
    var focused = document.activeElement === x;
    var anchor = anchorFor(card, root);
    var sticky = scroller(anchor);
    var head = titleRow(card, x);
    anchor.setAttribute('data-bothy-popup-anchor', sticky ? 'sticky' : (getComputedStyle(anchor).position === 'static' ? 'relative' : 'kept'));
    card.setAttribute('data-bothy-popup-card', full(card) ? 'full' : 'framed');
    if (sticky) {
      // The card scrolls and nothing tight sits around it: the X goes first in it and sticks to the top.
      // A sticky offset counts from inside the box's padding, so both the start and the stuck place get it taken off.
      stickyOffsets(x, anchor);
      x.setAttribute('data-bothy-popup-x', 'sticky');
      anchor.insertBefore(x, anchor.firstChild);
    } else {
      x.setAttribute('data-bothy-popup-x', 'corner');
      anchor.appendChild(x);
    }
    if (focused && document.activeElement !== x) x.focus({preventScroll: true});
    s = {card: card, x: x, head: head, made: made, shown: true};
    state.set(root, s);
    requestAnimationFrame(function () { align(s); });
  }

  function scan() {
    queued = false;
    var done = [];
    var roots = document.querySelectorAll(ROOTS);
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      var s = state.get(root);
      if (root.closest(SKIP) || root.querySelector(':scope > [data-bothy-popup-no-x]')) continue;
      if (!shown(root)) { if (s) s.shown = false; continue; }
      if (done.some(function (d) { return d.contains(root); })) continue;
      done.push(root);
      try { frame(root); } catch (e) { /* a popup this can't frame keeps its own close */ }
    }
  }

  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(scan);
  }

  function relayout() {
    document.querySelectorAll(ROOTS).forEach(function (root) {
      var s = state.get(root);
      if (s && s.shown && shown(root)) align(s);
    });
  }

  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      var t = records[i].target;
      if (t.nodeType === 1 && (t.classList.contains('bothy-popup-x') || t.hasAttribute('data-bpf-mt'))) continue;
      queue();
      return;
    }
  }).observe(document.documentElement, {subtree: true, childList: true, attributes: true,
    attributeFilter: ['open', 'hidden', 'class', 'style', 'aria-hidden', 'data-open']});
  window.addEventListener('resize', function () { requestAnimationFrame(relayout); });
  document.addEventListener('DOMContentLoaded', queue);
  queue();

  window.bothyPopupFrame = {refresh: function () { queue(); requestAnimationFrame(relayout); }};
})();
