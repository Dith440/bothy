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
      doneUpdate1: 'Updated 1 pack.', doneUpdateN: 'Updated {n} packs.', doneRemoved1: 'Removed 1 withdrawn pack.', doneRemovedN: 'Removed {n} withdrawn packs.',
      withdrawn: 'Withdrawn by the community · Update all removes it', withdrawnHint: 'Its guides were taken back on the community site.', doneInstall: 'Installed {x}.', failed: '{x} couldn’t be updated: {e}',
      reloading: 'Showing the new guides…',
      account: 'Your community account', linkLead: 'Send your own guides straight to the community, without a file or GitHub: link this Bothy to your account on {site} (sign in with Discord).',
      link: 'Link account', linking: 'Getting a code…', linkSteps: 'On your phone or laptop, open {address}, sign in, and enter this code:',
      linkWaiting: 'Waiting for the code… This window carries on by itself.', cancel: 'Cancel', codeExpired: 'The code expired. Get a new one.',
      linkedAs: 'Linked to {user} on {site}.', linkedNow: 'Linked to {user}. You can now send guides: pencil → Share.', unlink: 'Unlink', unlinking: 'Unlinking…',
      refused: 'The community site no longer accepts this Bothy (it was unlinked there, or the account is locked). Link it again.',
      sendHint: 'To send a guide: open it, pencil → Share.', sent: 'Sent from this Bothy',
      stateQueued: 'Waiting to be sent', stateSending: 'Sending…', stateFailed: 'Not sent', stateReview: 'In review', stateAccepted: 'Accepted',
      stateChanges: 'Changes requested', stateDrafts: 'Saved as drafts on the site', stateWithdrawn: 'Withdrawn',
      retry: 'Send again', remove: 'Remove', changesHint: 'Change it on the site, under My contributions.'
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
      doneUpdate1: '1 Paket aktualisiert.', doneUpdateN: '{n} Pakete aktualisiert.', doneRemoved1: '1 zurückgezogenes Paket entfernt.', doneRemovedN: '{n} zurückgezogene Pakete entfernt.',
      withdrawn: 'Von der Community zurückgezogen · Alle aktualisieren entfernt es', withdrawnHint: 'Die Anleitungen wurden auf der Community-Seite zurückgenommen.', doneInstall: '{x} installiert.', failed: '{x} ließ sich nicht aktualisieren: {e}',
      reloading: 'Neue Anleitungen werden angezeigt…',
      account: 'Dein Community-Konto', linkLead: 'Schick eigene Anleitungen direkt an die Community, ohne Datei und ohne GitHub: Verbinde diesen Bothy mit deinem Konto auf {site} (Anmeldung mit Discord).',
      link: 'Konto verbinden', linking: 'Code wird geholt…', linkSteps: 'Öffne auf Handy oder Laptop {address}, melde dich an und gib diesen Code ein:',
      linkWaiting: 'Wartet auf den Code … Dieses Fenster macht von selbst weiter.', cancel: 'Abbrechen', codeExpired: 'Der Code ist abgelaufen. Hol dir einen neuen.',
      linkedAs: 'Verbunden mit {user} auf {site}.', linkedNow: 'Mit {user} verbunden. Jetzt kannst du Anleitungen senden: Stift → Teilen.', unlink: 'Trennen', unlinking: 'Wird getrennt…',
      refused: 'Die Community-Seite nimmt diesen Bothy nicht mehr an (dort getrennt, oder das Konto ist gesperrt). Verbinde ihn neu.',
      sendHint: 'Eine Anleitung senden: sie öffnen, Stift → Teilen.', sent: 'Von diesem Bothy gesendet',
      stateQueued: 'Wartet aufs Senden', stateSending: 'Wird gesendet…', stateFailed: 'Nicht gesendet', stateReview: 'In Prüfung', stateAccepted: 'Angenommen',
      stateChanges: 'Änderungen erbeten', stateDrafts: 'Als Entwurf auf der Seite gespeichert', stateWithdrawn: 'Zurückgezogen',
      retry: 'Erneut senden', remove: 'Entfernen', changesHint: 'Auf der Seite unter Meine Beiträge ändern.'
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
    if (e.state === 'withdrawn') {
      return el('div', {class: 'kcl-row kcl-row-withdrawn'},
        el('div', {class: 'kcl-row-text'},
          el('strong', {text: label(e.title) || e.id}),
          el('small', {text: [t('withdrawn'), e.installedVersion].filter(Boolean).join(' · ')}),
          el('span', {class: 'kcl-desc', text: t('withdrawnHint')})),
        action);
    }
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
    const updates = packs.filter((e) => e.state === 'update' || e.state === 'withdrawn');
    const fresh = packs.filter((e) => e.state === 'new' || e.state === 'newer');
    const have = packs.filter((e) => e.state === 'installed' || e.state === 'taken');
    const body = $('.kcl-body', dialog);
    body.replaceChildren(accountBox);
    if (!s.reachable) body.append(el('p', {class: 'kcl-warn', text: packs.length ? t('offline') : t('offlineEmpty')}));
    if (s.reachable && !packs.length) body.append(el('p', {class: 'kcl-muted', text: t('empty')}));
    if (packs.length) {
      const updateAll = el('button', {type: 'button', class: 'kcl-primary', 'data-act': true, text: t('updateAll'), onclick: (ev) => act(ev.currentTarget, t('updating'), async () => {
        const result = await editor('/community/update', {method: 'POST', body: '{}'});
        status = result.status; paint();
        if (result.failed?.length) note(result.failed.map((f) => t('failed', {x: f.id, e: f.error})).join(' '), true);
        const said = [result.updated?.length ? (result.updated.length === 1 ? t('doneUpdate1') : t('doneUpdateN', {n: result.updated.length})) : '',
          result.removed?.length ? (result.removed.length === 1 ? t('doneRemoved1') : t('doneRemovedN', {n: result.removed.length})) : ''].filter(Boolean).join(' ');
        if (said) reloadSoon(said);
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
    renderAccount();
  }

  // This Bothy's community account: linking it with a code, and what was sent from here -----------------------
  let accountBox = null, account = null, items = [], polling = false, qrFor = '';
  const host = (url) => String(url || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  async function loadAccount() {
    try {
      const r = await editor('/community/outbox', {method: 'GET', prompt: false});
      account = r.link; items = r.items || [];
    } catch (_) { account = null; items = []; }
  }
  function itemState(item) {
    if (item.state !== 'sent') return {queued: t('stateQueued'), sending: t('stateSending'), failed: t('stateFailed')}[item.state] || item.state;
    const reviews = Object.values(item.reviews || {});
    if (!reviews.length) return t('stateDrafts');
    if (reviews.some((r) => r.state === 'changes')) return t('stateChanges');
    if (reviews.every((r) => r.state === 'accepted')) return t('stateAccepted');
    if (reviews.every((r) => r.state === 'withdrawn')) return t('stateWithdrawn');
    return t('stateReview');
  }
  function itemRow(item) {
    const when = (item.sent || item.created || '').slice(0, 10);
    const notes = Object.values(item.reviews || {}).filter((r) => r.state === 'changes').map((r) => r.note).filter(Boolean);
    const detail = item.state === 'sent' ? (notes.length ? `${notes.join(' · ')} ${t('changesHint')}` : item.problem || '') : item.error || '';
    const buttons = [];
    if (item.state === 'failed' || (item.state === 'queued' && item.error)) buttons.push(el('button', {type: 'button', class: 'kcl-secondary', 'data-act': true, text: t('retry'),
      onclick: (ev) => act(ev.currentTarget, t('stateSending'), async () => { const r = await editor('/community/outbox/retry', {method: 'POST', body: JSON.stringify({id: item.id})}); account = r.link; items = r.items; renderAccount(); })}));
    if (item.state === 'sent' || item.state === 'failed') buttons.push(el('button', {type: 'button', class: 'kcl-secondary', 'data-act': true, text: t('remove'),
      onclick: (ev) => act(ev.currentTarget, t('remove'), async () => { const r = await editor('/community/outbox/remove', {method: 'POST', body: JSON.stringify({id: item.id})}); account = r.link; items = r.items; renderAccount(); })}));
    return el('div', {class: 'kcl-row'},
      el('div', {class: 'kcl-row-text'}, el('strong', {text: item.title}), el('small', {text: `${itemState(item)} · ${when}`}),
        detail ? el('span', {class: 'kcl-desc', text: detail}) : null),
      buttons.length ? el('div', {class: 'kcl-row-actions'}, ...buttons) : null);
  }
  async function showQr(box, url) {
    if (qrFor === url && box.childElementCount) return;
    qrFor = url;
    try {
      const r = await fetch('/api/transfer/qr', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text: url})});
      if (r.ok && qrFor === url) box.innerHTML = await r.text();
    } catch (_) { /* the code and address are enough */ }
  }
  function renderAccount() {
    if (!accountBox) return;
    accountBox.replaceChildren();
    if (!account) return;  // the editor service doesn't answer: leave the account out
    const site = host(account.site);
    const head = el('div', {class: 'kcl-section-head'}, el('h3', {text: t('account')}));
    accountBox.append(head);
    if (account.pending) {
      const p = account.pending;
      const qrBox = el('div', {class: 'kcl-qr', 'aria-hidden': 'true'});
      accountBox.append(el('div', {class: 'kcl-link'},
        el('div', {class: 'kcl-link-text'}, el('p', {class: 'kcl-muted', text: t('linkSteps', {address: p.address})}),
          el('strong', {class: 'kcl-code', text: p.code}), el('small', {class: 'kcl-muted', text: t('linkWaiting')}),
          el('div', {}, el('button', {type: 'button', class: 'kcl-secondary', 'data-act': true, text: t('cancel'), onclick: (ev) => act(ev.currentTarget, t('cancel'), async () => {
            account = await editor('/community/unlink', {method: 'POST', body: '{}'}); renderAccount();
          })}))), qrBox));
      showQr(qrBox, p.url);
      poll();
      return;
    }
    const linkButton = el('button', {type: 'button', class: 'kcl-primary', 'data-act': true, text: t('link'), onclick: (ev) => act(ev.currentTarget, t('linking'), async () => {
      account = await editor('/community/link/start', {method: 'POST', body: '{}'}); note(''); renderAccount();
    })});
    if (!account.linked) {
      if (account.refused) accountBox.append(el('p', {class: 'kcl-warn', text: t('refused')}));
      accountBox.append(el('p', {class: 'kcl-muted', text: t('linkLead', {site})}), el('div', {}, linkButton));
    } else {
      head.append(el('button', {type: 'button', class: 'kcl-secondary', 'data-act': true, text: t('unlink'), onclick: (ev) => act(ev.currentTarget, t('unlinking'), async () => {
        account = await editor('/community/unlink', {method: 'POST', body: '{}'}); renderAccount();
      })}));
      accountBox.append(el('p', {class: 'kcl-muted', text: `${t('linkedAs', {user: account.username, site})} ${t('sendHint')}`}));
    }
    if (items.length) accountBox.append(el('h3', {class: 'kcl-subhead', text: t('sent')}), el('div', {class: 'kcl-rows'}, ...items.slice(0, 12).map(itemRow)));
  }
  // While a code is shown, ask every few seconds whether it was entered on the site.
  function poll() {
    if (polling) return;
    polling = true;
    setTimeout(async () => {
      polling = false;
      if (!dialog?.open || !account?.pending) return;
      try {
        const r = await editor('/community/link/poll', {method: 'POST', body: '{}', prompt: false});
        account = r;
        // Linked by this check, or by Bothy itself in the meantime.
        if (r.justLinked || (r.linked && !r.pending)) { note(t('linkedNow', {user: r.username})); await loadAccount(); }
        else if (r.expired) note(t('codeExpired'), true);
      } catch (_) { /* ask again */ }
      renderAccount();
    }, 4000);
  }

  function build() {
    dialog = el('dialog', {class: 'kcl', 'aria-labelledby': 'kclTitle', 'data-polish-content': true, 'data-rf-no-icons': true},
      el('div', {class: 'kcl-card'},
        el('header', {class: 'kcl-head'},
          el('div', {}, el('h2', {id: 'kclTitle', text: t('title')}), el('p', {class: 'kcl-muted', text: t('lead')})),
          el('button', {type: 'button', class: 'kcl-close', 'aria-label': t('close'), title: t('close'), onclick: close, text: '×'})),
        el('p', {class: 'kcl-note', role: 'status', hidden: true}),
        el('div', {class: 'kcl-body'}, accountBox = el('section', {class: 'kcl-section kcl-account'})),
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
    await loadAccount();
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
