/* BOTHY_KNOWLEDGE_COMMUNITY_V1: the community library on the Knowledge page.
   A Community button in the Knowledge bar shows how many installed packs have a newer version ("3"), and opens
   one dialog: Update all, packs to install, and what's installed. The count comes from the editor service's last
   check, which it renews in the background once a day while Knowledge is opened, so the page never waits for the
   internet. Installed community packs are read-only, so updating replaces them safely. */
(() => {
  'use strict';
  const API = window.BothyProtectedAPI;
  const button = document.getElementById('khCommunity');
  if (!API || !button) return;
  const $ = (sel, root = document) => root.querySelector(sel);
  // The Knowledge editor service, through the Settings gateway (as the editor's own get/post do).
  const editor = (route, options) => API.request('/knowledge-editor' + route, options);

  const WORDS = {
    en: {
      button: 'Community', buttonUpdates: 'Community: {n} updates', title: 'Community library',
      lead: 'Guides and protocols other Bothy users shared, checked before they were published.',
      updates: 'Updates', updateAll: 'Update all', updating: 'Updating…', more: 'More from the community', installed: 'Installed',
      install: 'Install', installing: 'Installing…', checkNow: 'Check now', checking: 'Checking…', close: 'Close',
      checked: 'Checked {when}', never: 'Not checked yet', justNow: 'just now', minutes: '{n} min ago', hours: '{n} h ago', days: '{n} days ago',
      offline: 'Can’t reach the community library right now (no internet?). What’s shown is from the last check.',
      offlineEmpty: 'Can’t reach the community library right now (no internet?).',
      upToDate: 'Everything installed is up to date.', nothingNew: 'Nothing new to install.', empty: 'The community library is empty so far.',
      guides1: '1 guide', guidesN: '{n} guides', protocols1: '1 protocol', protocolsN: '{n} protocols',
      from: '{from} → {to}', taken: 'One of your own packs uses this name', newer: 'Needs a newer Bothy ({v})',
      doneUpdate1: 'Updated 1 pack.', doneUpdateN: 'Updated {n} packs.', doneInstall: 'Installed {x}.', failed: '{x} couldn’t be updated: {e}',
      reloading: 'Showing the new guides…'
    },
    de: {
      button: 'Community', buttonUpdates: 'Community: {n} Updates', title: 'Community-Bibliothek',
      lead: 'Anleitungen und Protokolle, die andere Bothy-Nutzer geteilt haben, vor der Veröffentlichung geprüft.',
      updates: 'Updates', updateAll: 'Alle aktualisieren', updating: 'Wird aktualisiert…', more: 'Mehr aus der Community', installed: 'Installiert',
      install: 'Installieren', installing: 'Wird installiert…', checkNow: 'Jetzt prüfen', checking: 'Wird geprüft…', close: 'Schließen',
      checked: 'Geprüft {when}', never: 'Noch nicht geprüft', justNow: 'gerade eben', minutes: 'vor {n} Min.', hours: 'vor {n} Std.', days: 'vor {n} Tagen',
      offline: 'Die Community-Bibliothek ist gerade nicht erreichbar (kein Internet?). Angezeigt wird der Stand der letzten Prüfung.',
      offlineEmpty: 'Die Community-Bibliothek ist gerade nicht erreichbar (kein Internet?).',
      upToDate: 'Alles Installierte ist aktuell.', nothingNew: 'Nichts Neues zum Installieren.', empty: 'Die Community-Bibliothek ist noch leer.',
      guides1: '1 Anleitung', guidesN: '{n} Anleitungen', protocols1: '1 Protokoll', protocolsN: '{n} Protokolle',
      from: '{from} → {to}', taken: 'Eines deiner eigenen Pakete heißt so', newer: 'Braucht ein neueres Bothy ({v})',
      doneUpdate1: '1 Paket aktualisiert.', doneUpdateN: '{n} Pakete aktualisiert.', doneInstall: '{x} installiert.', failed: '{x} ließ sich nicht aktualisieren: {e}',
      reloading: 'Neue Anleitungen werden angezeigt…'
    }
  };
  const lang = () => ((document.documentElement.lang || '').toLowerCase().startsWith('de') ? 'de' : 'en');
  const t = (key, vars = {}) => String(WORDS[lang()][key] ?? WORDS.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const label = (value) => (value && typeof value === 'object' ? value[lang()] || value.en || value.de : value) || '';
  const count = (e) => e.kind === 'medical'
    ? ((e.protocols ?? 0) === 1 ? t('protocols1') : t('protocolsN', {n: e.protocols ?? 0}))
    : ((e.guides ?? 0) === 1 ? t('guides1') : t('guidesN', {n: e.guides ?? 0}));
  function ago(iso) {
    const then = Date.parse(iso || '');
    if (!then) return t('never');
    const min = Math.max(0, Math.round((Date.now() - then) / 60000));
    const when = min < 2 ? t('justNow') : min < 60 ? t('minutes', {n: min}) : min < 48 * 60 ? t('hours', {n: Math.round(min / 60)}) : t('days', {n: Math.round(min / 1440)});
    return t('checked', {when});
  }
  function el(tag, attrs = {}, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = v; else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v); else node.setAttribute(k, v === true ? '' : v);
    }
    node.append(...kids.filter((x) => x != null && x !== false));
    return node;
  }

  // The count on the button -------------------------------------------------------------------------------------
  let status = null;
  function paint() {
    const n = status?.updates || 0;
    $('.kcl-count', button).textContent = n ? String(n) : '';
    $('.kcl-count', button).hidden = !n;
    const name = n ? t('buttonUpdates', {n}) : t('button');
    button.title = name;
    button.setAttribute('aria-label', name);
  }
  let polls = 0;
  async function quietStatus() {
    try {
      status = await editor('/community/status', {method: 'GET', prompt: false});
      paint();
      // A check started in the background: look again once it has had time to finish.
      if (status.checking && polls++ < 3) setTimeout(quietStatus, 20000);
    } catch (_) { /* locked (another device without the PIN) or offline service: no count */ }
  }

  // The dialog --------------------------------------------------------------------------------------------------
  let dialog = null;
  function close() { dialog?.close(); }
  let reloading = false;
  async function act(btn, busyText, run) {
    const before = btn.textContent;
    btn.disabled = true; btn.textContent = busyText;
    dialog.querySelectorAll('button[data-act]').forEach((b) => { b.disabled = true; });
    try { await run(); }
    catch (err) { note(err.message || String(err), true); }
    if (reloading) return;  // the page is about to show the new guides
    dialog.querySelectorAll('button[data-act]').forEach((b) => { b.disabled = false; });
    if (btn.isConnected) btn.textContent = before;
  }
  function note(text, bad = false) {
    const box = $('.kcl-note', dialog);
    box.textContent = text; box.hidden = !text; box.classList.toggle('is-bad', bad);
  }
  function reloadSoon(text) {
    reloading = true;
    note(`${text} ${t('reloading')}`);
    setTimeout(() => location.reload(), 900);
  }
  function row(e, action) {
    return el('div', {class: 'kcl-row'},
      el('div', {class: 'kcl-row-text'},
        el('strong', {text: label(e.title) || e.id}),
        el('small', {text: [count(e), e.state === 'update' ? t('from', {from: e.installedVersion, to: e.version}) : e.version].join(' · ')}),
        label(e.description) ? el('span', {class: 'kcl-desc', text: label(e.description)}) : null),
      action);
  }
  function render() {
    const s = status || {packs: []};
    const packs = s.packs || [];
    const updates = packs.filter((e) => e.state === 'update');
    const fresh = packs.filter((e) => e.state === 'new' || e.state === 'newer');
    const have = packs.filter((e) => e.state === 'installed' || e.state === 'taken');
    const body = $('.kcl-body', dialog);
    body.replaceChildren();
    if (!s.reachable) body.append(el('p', {class: 'kcl-warn', text: packs.length ? t('offline') : t('offlineEmpty')}));
    if (s.reachable && !packs.length) body.append(el('p', {class: 'kcl-muted', text: t('empty')}));
    if (packs.length) {
      const updateAll = el('button', {type: 'button', class: 'kcl-primary', 'data-act': true, text: t('updateAll'), onclick: (ev) => act(ev.currentTarget, t('updating'), async () => {
        const result = await editor('/community/update', {method: 'POST', body: '{}'});
        status = result.status; paint();
        if (result.failed?.length) note(result.failed.map((f) => t('failed', {x: f.id, e: f.error})).join(' '), true);
        if (result.updated?.length) reloadSoon(result.updated.length === 1 ? t('doneUpdate1') : t('doneUpdateN', {n: result.updated.length}));
      })});
      body.append(el('section', {class: 'kcl-section'},
        el('div', {class: 'kcl-section-head'}, el('h3', {text: `${t('updates')}${updates.length ? ` (${updates.length})` : ''}`}), updates.length && s.reachable ? updateAll : null),
        updates.length ? el('div', {class: 'kcl-rows'}, ...updates.map((e) => row(e, null))) : el('p', {class: 'kcl-muted', text: t('upToDate')})));
      body.append(el('section', {class: 'kcl-section'},
        el('div', {class: 'kcl-section-head'}, el('h3', {text: t('more')})),
        fresh.length ? el('div', {class: 'kcl-rows'}, ...fresh.map((e) => row(e, e.state === 'newer'
          ? el('small', {class: 'kcl-muted', text: t('newer', {v: e.minBothy})}) : s.reachable ? el('button', {type: 'button', class: 'kcl-secondary', 'data-act': true, text: t('install'),
          onclick: (ev) => act(ev.currentTarget, t('installing'), async () => {
            await editor('/community/install', {method: 'POST', body: JSON.stringify({id: e.id})});
            reloadSoon(t('doneInstall', {x: label(e.title) || e.id}));
          })}) : null))) : el('p', {class: 'kcl-muted', text: t('nothingNew')})));
      if (have.length) body.append(el('details', {class: 'kcl-section kcl-installed'},
        el('summary', {text: `${t('installed')} (${have.length})`}),
        el('div', {class: 'kcl-rows'}, ...have.map((e) => row(e, e.state === 'taken' ? el('small', {class: 'kcl-muted', text: t('taken')}) : null)))));
    }
    $('.kcl-checked', dialog).textContent = ago(s.checked);
  }
  function build() {
    dialog = el('dialog', {class: 'kcl', 'aria-labelledby': 'kclTitle', 'data-polish-content': true, 'data-rf-no-icons': true},
      el('div', {class: 'kcl-card'},
        el('header', {class: 'kcl-head'},
          el('div', {}, el('h2', {id: 'kclTitle', text: t('title')}), el('p', {class: 'kcl-muted', text: t('lead')})),
          el('button', {type: 'button', class: 'kcl-close', 'aria-label': t('close'), title: t('close'), onclick: close, text: '×'})),
        el('p', {class: 'kcl-note', role: 'status', hidden: true}),
        el('div', {class: 'kcl-body'}),
        el('footer', {class: 'kcl-foot'},
          el('span', {class: 'kcl-checked'}),
          el('button', {type: 'button', class: 'kcl-secondary', 'data-act': true, text: t('checkNow'), onclick: (ev) => act(ev.currentTarget, t('checking'), async () => {
            status = await editor('/community', {method: 'GET'});
            paint(); render();
          })}))));
    dialog.addEventListener('click', (ev) => { if (ev.target === dialog) close(); });
    document.body.append(dialog);
  }
  async function open() {
    if (!dialog) build();
    try {
      status = await editor('/community/status', {method: 'GET'});
    } catch (err) { if (err.authenticationRequired) return; status = status || {reachable: false, packs: []}; }
    paint(); note('');
    // Never checked on this Bothy: ask the library now instead of showing an empty list.
    if (!status.checked) {
      try { status = await editor('/community', {method: 'GET'}); paint(); } catch (_) { /* shown as offline */ }
    }
    render();
    if (!dialog.open) dialog.showModal();
  }

  button.addEventListener('click', open);
  window.BothyCommunity = Object.freeze({open, refresh: quietStatus});
  // A language switch: the button at once; an open dialog is rebuilt in the new language.
  new MutationObserver(() => {
    paint();
    if (!dialog) return;
    const wasOpen = dialog.open;
    dialog.remove(); dialog = null;
    if (wasOpen) { build(); render(); dialog.showModal(); }
  }).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  paint();
  quietStatus();
})();
