// BOTHY_MEDICAL_EDIT_MODE_V1: write and change Medical protocols right on the Medical page.
// Its own system, separate from the Knowledge pages' edit mode, and working the same way: "Edit" turns it on; an open
// protocol's texts are typed straight into the page, its lists get add / move / remove, and it is built from modules
// (red flags, steps, things to avoid, sections of its own) that can be added, moved, widened and removed. Changes go
// to the editor service through the Settings gateway (the Bothy screen needs no PIN, other devices do) and the page
// is redrawn in place from the freshly built content.
(() => {
  'use strict';
  const API = window.BothyProtectedAPI;
  const MED = window.BothyMedical;
  const tools = document.querySelector('.med20-hero-tools');
  if (!API || !MED || !tools) return;

  const LANGS = ['en', 'de'];
  const STATE_KEY = 'bothy.medicalEdit';
  const CATEGORIES = ['survey', 'resus', 'airway', 'medical', 'trauma', 'obstetric', 'skills', 'medication', 'basics'];
  const SEVERITIES = ['standard', 'priority', 'critical'];
  const LIST_MODULES = ['red', 'steps', 'avoid'];

  const T = {
    en: {
      edit: 'Edit', done: 'Done', editTitle: 'Edit protocols', editing: 'Edit mode', saving: 'Saving…', saved: 'Saved', notSaved: 'Not saved',
      failed: 'Not saved: {error}', hint: 'Tap a text to change it. Enter keeps it, Esc takes it back.',
      hintPage: 'Open a protocol to change it, or write a new one.', writing: 'Protocols are written in English.',
      typeHere: 'Type here', newProtocol: 'New protocol', newProtocolHint: 'Give it a title; red flags, steps and what to avoid come next, right on the page.',
      writeNew: 'Write a new protocol', title: 'Title', summary: 'Summary', inPack: 'Pack', myProtocols: 'My protocols (made now)',
      category: 'Category', categories: {survey: 'Primary survey', airway: 'Airway / breathing', medical: 'Medical', trauma: 'Trauma',
        obstetric: 'Pregnancy / birth', skills: 'Procedures', resus: 'Resuscitation', medication: 'Medication', basics: 'Basics'},
      create: 'Create', cancel: 'Cancel', close: 'Close', save: 'Save', remove: 'Remove', restore: 'Restore', leave: 'Leave',
      addModule: 'Add a module', modulesTitle: 'Modules', modulesHint: 'Drag a module to where it should go in the protocol, or tap it to add it at the end.',
      dragModule: 'Drag to move', moduleLook: 'Heading, icon, colour and form', iconLabel: 'Icon', colorLabel: 'Colour', addIt: 'Add', another: '+ another',
      colors: {teal: 'Teal', green: 'Green', blue: 'Blue', violet: 'Violet', amber: 'Yellow', red: 'Red', grey: 'Grey'},
      modules: {red: ['Red flags', 'Signs that it is serious'], steps: ['Immediate priorities', 'Numbered steps'],
        avoid: ['Cautions / do not', 'What not to do'], note: ['Own section', 'A heading and a text or a list'],
        custom: ['Own module', 'Your icon, colour and form'],
        indications: ['Indications', 'When it is used'], contraindications: ['Contraindications', 'When it must not be used'],
        dosage: ['Dosage', 'A table: who, dose, route, note'], effects: ['Side effects / risks', 'What to watch for'],
        target: ['Targets', 'Values to reach and keep']},
      dosageHead: 'Patient | Dose | Route | Note', formTable: 'Table',
      tableHint: 'A table: each line is a row, the cells separated by |; the first line is the header.',
      ownTitle: 'Your own module', form: 'Form', formText: 'Text', formList: 'Bullet list', formNumbered: 'Numbered list',
      formHint: 'In a list, each line is one item (Shift+Enter starts the next).', changeForm: 'Form', heading: 'Heading', text: 'Write the text here',
      moveUp: 'Move up', moveDown: 'Move down', makeWide: 'Full width', makeNarrow: 'Half width', removeModule: 'Remove module',
      removeModuleTitle: 'Remove “{name}”?', removeModuleText: 'What is written in it goes too. Undo brings it back.',
      addItem: 'Add an item', up: 'Move up', down: 'Move down', item: 'New item',
      undo: 'Undo', undoTitle: 'Undo the last change?', undoText: 'The protocol goes back to how it was before the last save.', nothingToUndo: 'Nothing to undo yet.',
      history: 'History', historyTitle: 'Earlier versions', historyEmpty: 'No earlier versions yet.', deletedVersion: 'deleted',
      historyLead: 'Each save keeps the version before it. Restore brings one back; the version you have now is kept as well.',
      details: 'Details', detailsTitle: 'About this protocol', detailsLead: 'Its category, short label, severity, who it is for, and who checked it.',
      shortLabel: 'Short label', shortLabelHint: 'One to three characters on its card, e.g. CPR.', severity: 'Severity',
      severities: {standard: 'Reference', priority: 'Priority', critical: 'Emergency'}, professional: 'For trained people only',
      review: 'Review', reviewDraft: 'Draft', reviewReady: 'Ready for review', reviewReviewed: 'Medically reviewed', reviewedBy: 'Reviewed by',
      reviewNote: 'Review note', needReviewer: 'A protocol counts as medically reviewed only with the name of the qualified person who checked it.',
      markReady: 'Mark as ready', markDraft: 'Back to draft', markedReady: 'Marked as ready for review.', markedDraft: 'Marked as a draft again.',
      deleteProtocol: 'Delete protocol', deleteTitle: 'Delete this protocol?',
      deleteText: 'It disappears from Medical. Deleted protocols in the bar brings it back.', deleted: 'Protocol deleted.',
      deletedTitle: 'Deleted protocols', deletedLead: 'Kept in their pack’s history. Restore brings a protocol back.', noDeleted: 'No deleted protocols.',
      deletedButton: 'Deleted protocols', deletedOn: 'deleted {when}', restored: 'Restored.',
      community: 'This protocol comes from a pack that can’t be changed here.', copyToMine: 'Copy to My protocols', copied: 'Copied. You can change it now.',
      pinTitle: 'Unlock editing', pinLead: 'Enter the Settings PIN. On the Bothy screen itself this isn’t needed.', pin: 'Settings PIN',
      unlock: 'Unlock', wrongPin: 'That PIN is not right.', missing: 'Not written in English yet',
    },
    de: {
      edit: 'Bearbeiten', done: 'Fertig', editTitle: 'Protokolle bearbeiten', editing: 'Bearbeiten', saving: 'Speichert …', saved: 'Gespeichert', notSaved: 'Nicht gespeichert',
      failed: 'Nicht gespeichert: {error}', hint: 'Tippe einen Text an, um ihn zu ändern. Enter übernimmt, Esc nimmt zurück.',
      hintPage: 'Öffne ein Protokoll, um es zu ändern, oder schreibe ein neues.', writing: 'Protokolle werden auf Englisch geschrieben.',
      typeHere: 'Hier tippen', newProtocol: 'Neues Protokoll', newProtocolHint: 'Gib ihm einen Titel; Warnzeichen, Schritte und was zu vermeiden ist, folgen direkt auf der Seite.',
      writeNew: 'Neues Protokoll schreiben', title: 'Titel', summary: 'Zusammenfassung', inPack: 'Paket', myProtocols: 'Meine Protokolle (wird angelegt)',
      category: 'Kategorie', categories: {survey: 'Ersteinschätzung', airway: 'Atemweg / Atmung', medical: 'Medizinisch', trauma: 'Trauma',
        obstetric: 'Schwangerschaft / Geburt', skills: 'Maßnahmen', resus: 'Reanimation', medication: 'Medikamente', basics: 'Grundlagen'},
      create: 'Anlegen', cancel: 'Abbrechen', close: 'Schließen', save: 'Speichern', remove: 'Entfernen', restore: 'Zurückholen', leave: 'Verwerfen',
      addModule: 'Modul hinzufügen', modulesTitle: 'Module', modulesHint: 'Zieh ein Modul an die Stelle im Protokoll, wo es hin soll, oder tippe es an, um es unten anzufügen.',
      dragModule: 'Ziehen zum Verschieben', moduleLook: 'Überschrift, Symbol, Farbe und Form', iconLabel: 'Symbol', colorLabel: 'Farbe', addIt: 'Hinzufügen', another: '+ noch eins',
      colors: {teal: 'Türkis', green: 'Grün', blue: 'Blau', violet: 'Violett', amber: 'Gelb', red: 'Rot', grey: 'Grau'},
      modules: {red: ['Warnzeichen', 'Woran man erkennt, dass es ernst ist'], steps: ['Sofortige Prioritäten', 'Nummerierte Schritte'],
        avoid: ['Vorsicht / vermeiden', 'Was man nicht tun darf'], note: ['Eigener Abschnitt', 'Überschrift und Text oder Liste'],
        custom: ['Eigenes Modul', 'Dein Symbol, deine Farbe, deine Form'],
        indications: ['Indikationen', 'Wann es angewendet wird'], contraindications: ['Kontraindikationen', 'Wann es nicht angewendet werden darf'],
        dosage: ['Dosierung', 'Eine Tabelle: wer, Dosis, Weg, Hinweis'], effects: ['Nebenwirkungen / Risiken', 'Worauf zu achten ist'],
        target: ['Zielwerte', 'Was erreicht und gehalten werden soll']},
      dosageHead: 'Pat. | Dosis | Weg | Hinweis', formTable: 'Tabelle',
      tableHint: 'Eine Tabelle: jede Zeile ist eine Zeile, die Zellen durch | getrennt; die erste Zeile ist die Kopfzeile.',
      ownTitle: 'Eigenes Modul', form: 'Form', formText: 'Text', formList: 'Aufzählung', formNumbered: 'Nummerierte Liste',
      formHint: 'In einer Liste ist jede Zeile ein Punkt (Umschalt+Enter beginnt den nächsten).', changeForm: 'Form', heading: 'Überschrift', text: 'Text hier schreiben',
      moveUp: 'Nach oben', moveDown: 'Nach unten', makeWide: 'Ganze Breite', makeNarrow: 'Halbe Breite', removeModule: 'Modul entfernen',
      removeModuleTitle: '„{name}“ entfernen?', removeModuleText: 'Was darin steht, geht mit. Rückgängig holt es zurück.',
      addItem: 'Eintrag hinzufügen', up: 'Nach oben', down: 'Nach unten', item: 'Neuer Eintrag',
      undo: 'Rückgängig', undoTitle: 'Letzte Änderung rückgängig machen?', undoText: 'Das Protokoll kehrt zum Stand vor dem letzten Speichern zurück.', nothingToUndo: 'Noch nichts rückgängig zu machen.',
      history: 'Verlauf', historyTitle: 'Frühere Fassungen', historyEmpty: 'Noch keine früheren Fassungen.', deletedVersion: 'gelöscht',
      historyLead: 'Jedes Speichern bewahrt die Fassung davor auf. Zurückholen stellt eine wieder her; die jetzige bleibt ebenfalls erhalten.',
      details: 'Details', detailsTitle: 'Über dieses Protokoll', detailsLead: 'Kategorie, Kurzzeichen, Dringlichkeit, für wen es ist und wer es geprüft hat.',
      shortLabel: 'Kurzzeichen', shortLabelHint: 'Ein bis drei Zeichen auf der Karte, z. B. CPR.', severity: 'Dringlichkeit',
      severities: {standard: 'Referenz', priority: 'Priorität', critical: 'Notfall'}, professional: 'Nur für Ausgebildete',
      review: 'Prüfung', reviewDraft: 'Entwurf', reviewReady: 'Bereit zur Prüfung', reviewReviewed: 'Medizinisch geprüft', reviewedBy: 'Geprüft von',
      reviewNote: 'Prüfnotiz', needReviewer: 'Ein Protokoll gilt nur dann als medizinisch geprüft, wenn die qualifizierte Person, die es geprüft hat, namentlich genannt ist.',
      markReady: 'Als fertig markieren', markDraft: 'Zurück auf Entwurf', markedReady: 'Als bereit zur Prüfung markiert.', markedDraft: 'Wieder als Entwurf markiert.',
      deleteProtocol: 'Protokoll löschen', deleteTitle: 'Dieses Protokoll löschen?',
      deleteText: 'Es verschwindet aus Medizin. Gelöschte Protokolle in der Leiste holt es zurück.', deleted: 'Protokoll gelöscht.',
      deletedTitle: 'Gelöschte Protokolle', deletedLead: 'Im Verlauf ihres Pakets aufbewahrt. Zurückholen stellt ein Protokoll wieder her.', noDeleted: 'Keine gelöschten Protokolle.',
      deletedButton: 'Gelöschte Protokolle', deletedOn: 'gelöscht {when}', restored: 'Zurückgeholt.',
      community: 'Dieses Protokoll stammt aus einem Paket, das sich hier nicht ändern lässt.', copyToMine: 'In Meine Protokolle kopieren', copied: 'Kopiert. Du kannst es jetzt ändern.',
      pinTitle: 'Bearbeiten entsperren', pinLead: 'Gib die Einstellungs-PIN ein. Am Bothy-Bildschirm selbst ist das nicht nötig.', pin: 'Einstellungs-PIN',
      unlock: 'Entsperren', wrongPin: 'Diese PIN stimmt nicht.', missing: 'Noch nicht auf Englisch geschrieben',
    },
  };

  const lang = () => (String(MED.lang || document.documentElement.lang || 'en').startsWith('de') ? 'de' : 'en');
  // Protocols are written in English; a German text from older packs is only shown as a hint, and changing a text
  // replaces it with the English one.
  const WRITE = 'en';
  const other = () => 'de';
  const written = (old, text) => ({...pair(), ...(old && typeof old === 'object' ? old : {}), en: text, de: ''});
  const t = (key, vars) => {
    let text = (T[lang()] || T.en)[key] ?? T.en[key] ?? key;
    for (const [k, v] of Object.entries(vars || {})) text = text.replace(`{${k}}`, v);
    return text;
  };
  const label = (value) => (value && (value[lang()] || value.en || value.de)) || '';
  const pair = () => ({en: '', de: ''});
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const store = {
    get(key) { try { return sessionStorage.getItem(key); } catch (_) { return null; } },
    set(key, value) { try { value === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, value); } catch (_) { /* ignore */ } },
  };

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = Boolean(v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  // Server --------------------------------------------------------------------------------------------------------
  const get = (route, params) => API.request('/knowledge-editor' + route + (params ? '?' + new URLSearchParams(params) : ''), {method: 'GET'});
  const post = (route, body) => API.request('/knowledge-editor' + route, {method: 'POST', body: JSON.stringify(body || {})});

  // Toast and dialogs ---------------------------------------------------------------------------------------------
  const toastBox = h('div', {class: 'mem-toast', role: 'status', 'aria-live': 'polite', hidden: true});
  document.body.append(toastBox);
  function toast(text, bad = false) {
    toastBox.textContent = text;
    toastBox.toggleAttribute('data-bad', bad);
    toastBox.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { toastBox.hidden = true; }, bad ? 8000 : 3000);
  }
  const dlg = h('dialog', {class: 'mem-dialog'});
  const card = h('div', {class: 'mem-card'});
  dlg.append(card);
  document.body.append(dlg);
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });  // the page's Esc closes the protocol
  function dialog(...kids) {
    card.replaceChildren(...kids.flat().filter(Boolean));
    if (!dlg.open) dlg.showModal();
    const first = card.querySelector('textarea, input:not([type=radio]):not([type=checkbox]), select');
    if (first) setTimeout(() => first.focus(), 30);
  }
  const closeDialog = () => { if (dlg.open) dlg.close(); };
  const actions = (...buttons) => h('div', {class: 'mem-actions'}, ...buttons);
  const button = (text, onclick, primary = false) => h('button', {type: 'button', class: 'cf-btn' + (primary ? ' primary' : ''), onclick}, text);
  const field = (name, control, hint) => h('label', {class: 'mem-field'}, h('span', {text: name}), control, hint ? h('small', {text: hint}) : null);
  const words = (...parts) => parts.filter(Boolean).join(' · ');
  function ask(title, text, okText) {
    return new Promise((resolve) => {
      dialog(h('h2', {text: title}), text ? h('p', {text}) : null,
        actions(button(t('cancel'), () => { closeDialog(); resolve(false); }), button(okText, () => { closeDialog(); resolve(true); }, true)));
      dlg.addEventListener('cancel', () => resolve(false), {once: true});
    });
  }
  function formDialog(title, lead, fields, onOk, okText) {
    const error = h('p', {class: 'mem-error', role: 'alert', hidden: true});
    const go = button(okText, async () => {
      go.disabled = true;
      error.hidden = true;
      try { await onOk(); } catch (err) { error.textContent = err.message; error.hidden = false; go.disabled = false; }
    }, true);
    dialog(h('h2', {text: title}), lead ? h('p', {class: 'mem-note', text: lead}) : null, ...fields, error, actions(button(t('cancel'), closeDialog), go));
    card.querySelectorAll('input:not([type=radio]):not([type=checkbox])').forEach((input) => input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); }));
  }
  function radios(name, options, selected, onchange) {
    return h('div', {class: 'mem-choice'}, options.map((o) => h('label', {},
      h('input', {type: 'radio', name, value: o.value, checked: o.value === selected, onchange: () => onchange(o.value)}),
      h('span', {class: 'mem-choice-text'}, h('strong', {text: o.label}), o.hint ? h('small', {text: o.hint}) : null))));
  }
  const when = (version) => {
    const m = String(version || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})/);
    return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]))
      .toLocaleString(lang() === 'de' ? 'de-DE' : 'en-GB', {dateStyle: 'medium', timeStyle: 'short'}) : String(version || '');
  };

  // Access: the Bothy screen is let in automatically; other devices enter the Settings PIN ---------------------------
  async function unlocked() {
    if (window.BothyCommunity?.medicalAccess) return window.BothyCommunity.medicalAccess();
    try { await API.authStatus(true); return true; } catch (_) { /* needs the PIN */ }
    return new Promise((resolve) => {
      const pin = h('input', {type: 'password', inputmode: 'numeric', autocomplete: 'off', 'aria-label': t('pin')});
      const error = h('p', {class: 'mem-error', hidden: true});
      const go = async () => {
        const r = await fetch('/api/settings/auth/login', {method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: {'Content-Type': 'application/json', Accept: 'application/json'}, body: JSON.stringify({pin: pin.value})});
        if (r.ok) { API.invalidate(); closeDialog(); resolve(true); return; }
        error.textContent = r.status === 401 ? t('wrongPin') : (await r.json().catch(() => ({}))).error || `HTTP ${r.status}`;
        error.hidden = false;
      };
      pin.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      dialog(h('h2', {text: t('pinTitle')}), h('p', {text: t('pinLead')}), field(t('pin'), pin), error,
        actions(button(t('cancel'), () => { closeDialog(); resolve(false); }), button(t('unlock'), go, true)));
      dlg.addEventListener('cancel', () => resolve(false), {once: true});
    });
  }

  // Edit mode on / off ------------------------------------------------------------------------------------------
  let on = store.get(STATE_KEY) === '1';
  // Edit sits in one row with the search field, at its height, like the Knowledge bar's Edit (pencil and word).
  const toggleWord = h('span', {class: 'mem-toggle-word'});
  const toggle = h('button', {type: 'button', class: 'cf-btn mem-toggle', id: 'medEditToggle', 'aria-pressed': 'false', 'data-cd-icon': 'edit'}, toggleWord);
  const search = tools.querySelector('.med20-searchbox');
  if (search) { const row = h('div', {class: 'mem-search-row'}); search.before(row); row.append(search, toggle); }
  else tools.append(h('div', {class: 'mem-search-row'}, toggle));
  const bar = h('div', {class: 'mem-bar', role: 'region', hidden: true});
  document.body.append(bar);
  const labelToggle = () => {
    toggleWord.textContent = on ? t('done') : t('edit');
    toggle.title = t('editTitle');
    toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  async function setMode(value) {
    if (value && !(await unlocked())) return;
    if (!value) await saveChain;
    on = value;
    store.set(STATE_KEY, value ? '1' : null);
    document.documentElement.classList.toggle('mem-on', on);
    labelToggle();
    if (!value) {
      closePalette();
      current = null;
      if (stale) { await reloadInPlace(); return; }
      if (MED.openId) MED.openProtocol(MED.openId);  // drawn again without the edit controls
    }
    refresh();
  }
  toggle.addEventListener('click', () => setMode(!on));

  // Saving -------------------------------------------------------------------------------------------------------
  // Typed text is saved in the background and the page stays as it is. Changes to what a protocol holds (adding,
  // moving or removing a module or an item) are saved and the page is drawn again from the freshly built content.
  let current = null;   // {id, located, protocol, review}
  let saveChain = Promise.resolve();
  let stale = false;    // the page's copy of the content is older than what's saved
  let focusAfter = null;
  let statusNow = '';
  function setStatus(state) {
    statusNow = state;
    const el = bar.querySelector('.mem-status');
    if (!el) return;
    el.dataset.state = state;
    el.textContent = state === 'saving' ? t('saving') : state === 'saved' ? t('saved') : state === 'failed' ? t('notSaved') : '';
  }
  const payload = (protocol, review) => ({pack: current.located.pack, protocol, review: review || current.review || {state: 'draft'}});
  function quickSave(change) {
    change(current.protocol);
    const snapshot = clone(current.protocol);
    const body = payload(snapshot);
    stale = true;
    setStatus('saving');
    saveChain = saveChain.then(() => post('/protocol/save', body)).then(() => setStatus('saved'))
      .catch((error) => { setStatus('failed'); toast(t('failed', {error: error.message}), true); });
    return saveChain;
  }
  async function saveProtocol(change, focus = null, review = null) {
    await saveChain;
    const protocol = clone(current.protocol);
    change(protocol);
    document.documentElement.classList.add('mem-saving');
    setStatus('saving');
    try {
      await post('/protocol/save', payload(protocol, review));
      if (review) current.review = review;
      setStatus('saved');
      await reloadInPlace(focus);
    } catch (error) {
      setStatus('failed');
      toast(t('failed', {error: error.message}), true);
    } finally {
      document.documentElement.classList.remove('mem-saving');
    }
  }
  // BOTHY_MEDICAL_EDIT_SMOOTH_V1: the fresh content and the open protocol are fetched first, then the page and the
  // protocol are drawn and decorated in one go, where they were.
  async function reloadInPlace(focus = null, openId = MED.openId) {
    const pageTop = window.scrollY;
    try {
      const [content, loaded] = await Promise.all([MED.fetchContent(), on && openId ? loadProtocol(openId) : null]);
      current = loaded;
      focusAfter = focus;
      stale = false;
      MED.applyContent(content);
      if (openId && !MED.openId && content.protocols?.some((p) => p.id === openId)) MED.openProtocol(openId);
      if (!focus) window.scrollTo({top: pageTop});
    } catch (_) {
      location.reload();
    }
  }
  async function loadProtocol(id) {
    let located;
    try { located = await get('/locate', {id}); } catch (_) { return null; }
    const data = await get('/protocol', {pack: located.pack, id: located.id});
    return {id, located, protocol: data.protocol, review: data.review || {state: 'draft'}};
  }

  // Typing straight into the page ---------------------------------------------------------------------------------
  const EDITABLE = (() => { const probe = document.createElement('span'); probe.contentEditable = 'plaintext-only';
    return probe.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true'; })();
  function inline(el, value, commit, {name = '', keepLines = false, focusKey = null} = {}) {
    if (!el) return null;
    const box = h('span', {class: 'mem-inline' + (keepLines ? ' mem-lines' : ''), spellcheck: 'true', role: 'textbox',
      'aria-label': name, 'data-placeholder': String(value?.[other()] || '').trim() || name || t('typeHere')});
    box.contentEditable = EDITABLE;
    box.textContent = value?.[WRITE] || '';
    if (focusKey) box.dataset.focusKey = focusKey;
    el.replaceChildren(box);
    el.classList.add('mem-text');
    const mark = () => el.toggleAttribute('data-mem-missing', !box.textContent.trim() && Boolean(String(value?.[other()] || '').trim()));
    mark();
    let before = box.textContent;
    const tidy = (text) => keepLines ? text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')
      : text.replace(/\s+/g, ' ').trim();
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !(keepLines && e.shiftKey)) { e.preventDefault(); box.blur(); }
      else if (e.key === 'Escape') { e.stopPropagation(); box.textContent = before; box.blur(); }
    });
    box.addEventListener('paste', (e) => {
      e.preventDefault();
      const text = e.clipboardData?.getData('text/plain') || '';
      document.execCommand('insertText', false, keepLines ? text : text.replace(/\s*\n\s*/g, ' '));
    });
    box.addEventListener('click', (e) => e.stopPropagation());
    let timer = null;
    const save = (final) => {
      clearTimeout(timer);
      const text = tidy(box.textContent);
      if (final && text !== box.textContent) box.textContent = text;
      if (text !== before) { before = text; commit(text); }
      mark();
    };
    box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => save(false), 1000); });
    box.addEventListener('blur', () => save(true));
    return box;
  }
  const setLangText = (obj, key, text) => { obj[key] = written(obj[key], text); };
  function tool(text, title, disabled, fn, cls = 'mem-tool') {
    // ✕ gets the icon layer's close icon straight away (as the layer would); the other glyphs stay as they are.
    const close = text === '✕' ? {'data-cd-icon': 'close', 'data-rf-icon': '1', 'data-rf-glyph': '1', 'data-cd-icon-only': '1'} : {'data-rf-no-icons': ''};
    return h('button', {type: 'button', class: cls, title, 'aria-label': title, disabled: disabled || null, ...close,
      onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); }}, text);
  }

  // A list of the protocol (red flags, steps, things to avoid) is one list per language; both keep the same length.
  const listLength = (lists) => Math.max(lists?.en?.length || 0, lists?.de?.length || 0);
  function evenLists(p, key) {
    p[key] = p[key] || {en: [], de: []};
    const n = listLength(p[key]);
    for (const l of LANGS) { p[key][l] = p[key][l] || []; while (p[key][l].length < n) p[key][l].push(''); }
    return p[key];
  }

  // Modules --------------------------------------------------------------------------------------------------------
  const moduleName = (m, p) => m.module === 'note' ? (label(p.notes?.[m.index]?.title) || t('modules').note[0]) : t('modules')[m.module][0];
  // The protocol's modules as the page shows them, and a protocol rebuilt from a changed list of them.
  const modulesNow = (p) => MED.modulesOf(p).map((m) => ({...m}));
  function withModules(p, modules) {
    const notes = modules.filter((m) => m.module === 'note').map((m) => m.note || p.notes[m.index]);
    if (notes.length || p.notes) p.notes = notes;
    if (!p.notes?.length && p.notes) delete p.notes;
    p.layout = modules.map((m) => ({module: m.module, wide: Boolean(m.wide)}));
    for (const key of LIST_MODULES) if (!modules.some((m) => m.module === key)) p[key] = {en: [], de: []};
    return p;
  }
  function changeModules(fn, focus) {
    saveProtocol((p) => { const modules = modulesNow(p); fn(modules, p); withModules(p, modules); }, focus);
  }

  function decorate() {
    if (!on || !current || !MED.openId || current.id !== MED.openId) return;
    const root = document.querySelector('#protocolPageContent');
    if (!root || root.querySelector('.mem-mod-bar, .mem-locked')) return;
    const p = current.protocol;
    if (current.located.readOnly) {
      root.prepend(h('p', {class: 'mem-locked', text: t('community')}));
      return;
    }
    inline(root.querySelector('#protocolModalTitle'), p.title, (v) => quickSave((x) => setLangText(x, 'title', v)), {name: t('title'), focusKey: 'title'});
    inline(root.querySelector('.med20-modal-summary'), p.summary, (v) => quickSave((x) => setLangText(x, 'summary', v)), {name: t('summary'), focusKey: 'summary'});
    const modules = modulesNow(p);
    root.querySelectorAll('.med20-modal-grid > [data-module]').forEach((section) => {
      const k = Number(section.dataset.moduleIndex);
      const m = modules[k];
      if (!m) return;
      section.classList.add('mem-module');
      if (m.module === 'note') decorateNote(section, p, m.index, k);
      else decorateList(section, p, m.module, k);
      section.prepend(moduleBar(modules, k, p, section));
    });
    const grid = root.querySelector('.med20-modal-grid');
    const fixed = grid?.querySelector('.med20-modal-fixed');
    const add = h('button', {type: 'button', class: 'mem-module-add', 'data-rf-no-icons': '', onclick: () => openPalette()},
      h('strong', {text: t('addModule')}), h('span', {text: t('modulesHint')}));
    if (fixed) fixed.before(add); else grid?.append(add);
    if (focusAfter) {
      const target = root.querySelector(`[data-focus-key="${CSS.escape(focusAfter)}"]`);
      focusAfter = null;
      if (target) {
        target.focus({preventScroll: true});
        const r = target.getBoundingClientRect();
        const barTop = bar.hidden ? innerHeight : bar.getBoundingClientRect().top;
        if (r.top < 70 || r.bottom > barTop - 20) target.scrollIntoView({block: 'center'});
      }
    }
  }
  function decorateList(section, p, key, k) {
    const lists = p[key] || {en: [], de: []};
    const n = listLength(lists);
    const list = section.querySelector('ul, ol');
    if (!list) return;
    list.replaceChildren();
    for (let i = 0; i < n; i++) {
      const li = h('li', {});
      list.append(li);
      inline(li, {en: lists.en?.[i] || '', de: lists.de?.[i] || ''}, (v) => quickSave((x) => { const lists = evenLists(x, key); lists.en[i] = v; if (lists.de) lists.de[i] = ''; }),
        {name: t('item'), focusKey: `${key}-${i}`});
      li.append(h('span', {class: 'mem-tools'},
        tool('↑', t('up'), i === 0, () => saveProtocol((x) => { const l_ = evenLists(x, key); for (const l of LANGS) [l_[l][i - 1], l_[l][i]] = [l_[l][i], l_[l][i - 1]]; })),
        tool('↓', t('down'), i === n - 1, () => saveProtocol((x) => { const l_ = evenLists(x, key); for (const l of LANGS) [l_[l][i + 1], l_[l][i]] = [l_[l][i], l_[l][i + 1]]; })),
        tool('✕', t('remove'), false, () => saveProtocol((x) => { const l_ = evenLists(x, key); for (const l of LANGS) l_[l].splice(i, 1); }))));
    }
    list.after(h('button', {type: 'button', class: 'mem-add', 'data-cd-icon': 'add', 'data-rf-icon': '1', onclick: () =>
      saveProtocol((x) => { const l_ = evenLists(x, key); for (const l of LANGS) l_[l].push(''); }, `${key}-${n}`)}, t('addItem')));
  }
  function decorateNote(section, p, i, k) {
    const note = p.notes[i];
    inline(section.querySelector('h3 .med20-module-title') || section.querySelector('h3'), note.title,
      (v) => quickSave((x) => setLangText(x.notes[i], 'title', v)), {name: t('heading'), focusKey: `note-${i}-title`});
    const body = h('p', {class: 'med20-note-text'});
    section.querySelector(':scope > :is(ul, ol, p)')?.replaceWith(body);
    inline(body, note.text, (v) => quickSave((x) => setLangText(x.notes[i], 'text', v)), {name: t('text'), keepLines: true, focusKey: `note-${i}-text`});
    if ((note.style || 'text') !== 'text') section.append(h('p', {class: 'mem-note mem-form-hint', text: note.style === 'table' ? t('tableHint') : t('formHint')}));
  }

  // BOTHY_MEDICAL_EDIT_MODULES_V2: modules work as on the Knowledge pages. Each has a small bar: ⠿ to drag it somewhere
  // else (arrow keys too), ◐ for an own section's look (heading, icon, colour, form), ↔ / ½ for full or half width,
  // ✕ to remove it. The palette lists every kind of module: drag one to where it should go, or tap it to add it at
  // the end. A kind the protocol already has comes in again as an own section that looks like it.
  const NOTE_COLORS = ['teal', 'green', 'blue', 'violet', 'amber', 'red', 'grey'];
  const icon = (name, cls = 'mem-icon') => { const box = h('span', {class: cls, 'aria-hidden': 'true'}); box.innerHTML = MED.iconSvg(name); return box; };
  const PALETTE = [
    {module: 'red', ...MED.moduleLook.red}, {module: 'steps', ...MED.moduleLook.steps}, {module: 'avoid', ...MED.moduleLook.avoid},
    {module: 'indications', icon: 'check', color: 'green', style: 'list', preset: true},
    {module: 'contraindications', icon: 'xcircle', color: 'red', style: 'list', preset: true},
    {module: 'dosage', icon: 'list', color: 'teal', style: 'table', preset: true, wide: true},
    {module: 'effects', icon: 'alert', color: 'amber', style: 'list', preset: true},
    {module: 'target', icon: 'heart', color: 'blue', style: 'list', preset: true},
    {module: 'note', icon: 'info', color: 'blue'}, {module: 'custom', icon: 'star', color: 'violet'},
  ];
  const sectionsOf = () => [...document.querySelectorAll('#protocolPageContent .med20-modal-grid > [data-module]')];
  function addModule(def, at = null, note = null) {
    const p = current.protocol;
    const present = modulesNow(p);
    const index = at === null || at === undefined ? present.length : at;
    const asNote = def.preset || def.module === 'note' || def.module === 'custom' || present.some((m) => m.module === def.module);
    const notesBefore = present.slice(0, index).filter((m) => m.module === 'note').length;
    let focus = `${def.module}-0`;
    if (asNote) {
      const fresh = note || {title: def.module === 'note' ? pair() : {...pair(), en: T.en.modules[def.module][0]},
        text: def.module === 'dosage' ? {...pair(), en: T.en.dosageHead} : pair(),
        ...(def.module === 'note' ? {} : {icon: def.icon, color: def.color, style: def.style || (def.module === 'steps' ? 'numbered' : 'list')})};
      focus = label(fresh.title) ? `note-${notesBefore}-text` : `note-${notesBefore}-title`;
      changeModules((list) => { list.splice(index, 0, {module: 'note', wide: Boolean(def.wide), note: fresh}); }, focus);
    } else {
      changeModules((list, x) => {
        list.splice(index, 0, {module: def.module, wide: false});
        const l_ = evenLists(x, def.module);
        if (!listLength(l_)) for (const l of LANGS) l_[l].push('');
      }, focus);
    }
  }
  function moveModule(from, to) {
    if (to === from || to === from + 1) return;  // dropped where it was
    changeModules((list) => { const [m] = list.splice(from, 1); list.splice(to > from ? to - 1 : to, 0, m); });
  }
  function lookDialog(index, dropAt = null) {
    const existing = index === null ? null : current.protocol.notes[index];
    let iconName = existing?.icon || 'star', color = existing?.color || 'violet', style = existing?.style || 'text';
    const heading = h('input', {value: label(existing?.title) || '', placeholder: t('heading')});
    const preview = h('div', {class: 'mem-look-preview'});
    const draw = () => preview.replaceChildren(h('span', {class: 'mem-look-mark', 'data-tone': color}, icon(iconName)),
      h('strong', {text: heading.value.trim() || t('heading')}));
    heading.addEventListener('input', draw);
    const pick = (cls, values, now, body, title, set) => h('div', {class: cls}, values.map((v) => {
      const b = h('button', {type: 'button', class: 'mem-look-choice', title: title(v), 'aria-label': title(v), 'aria-pressed': v === now ? 'true' : 'false',
        onclick: () => { set(v); b.parentElement.querySelectorAll('.mem-look-choice').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); draw(); }}, body(v));
      return b;
    }));
    const icons = pick('mem-look-icons', MED.icons.filter((n) => n !== 'edit' && n !== 'width'), iconName, (v) => icon(v), (v) => v, (v) => { iconName = v; });
    const colors = pick('mem-look-colors', NOTE_COLORS, color, (v) => h('span', {class: 'mem-swatch', 'data-tone': v}), (v) => t('colors')[v], (v) => { color = v; });
    draw();
    formDialog(index === null ? t('ownTitle') : t('moduleLook'), null, [preview,
      field(t('heading'), heading),
      h('div', {class: 'mem-field'}, h('span', {text: t('iconLabel')}), icons),
      h('div', {class: 'mem-field'}, h('span', {text: t('colorLabel')}), colors),
      h('div', {class: 'mem-field'}, h('span', {text: t('form')}), radios('memLookForm', [{value: 'text', label: t('formText')},
        {value: 'list', label: t('formList')}, {value: 'numbered', label: t('formNumbered')}, {value: 'table', label: t('formTable')}],
        style, (v) => { style = v; }), h('small', {text: t('formHint')}), h('small', {text: t('tableHint')})),
    ], async () => {
      closeDialog();
      const look = {icon: iconName, color};
      if (style !== 'text') look.style = style;
      if (index === null) {
        addModule({module: 'note'}, dropAt, {title: {...pair(), en: heading.value.trim()}, text: pair(), ...look});
      } else {
        await saveProtocol((x) => {
          const n = x.notes[index];
          delete n.style;
          Object.assign(n, look);
          if (heading.value.trim()) setLangText(n, 'title', heading.value.trim());
        });
      }
    }, index === null ? t('addIt') : t('save'));
  }
  function moduleBar(modules, k, p, section) {
    const m = modules[k];
    const name = moduleName(m, p);
    const handle = h('button', {type: 'button', class: 'mem-mod-tool mem-mod-handle', title: t('dragModule'), 'aria-label': `${t('dragModule')}: ${name}`}, '⠿');
    handle.addEventListener('pointerdown', (e) => dragFrom(e, {label: name, source: section, drop: (to) => moveModule(k, to)}));
    handle.addEventListener('keydown', (e) => {  // without a mouse: arrow keys move the module
      const step = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0;
      if (!step || !modules[k + step]) return;
      e.preventDefault();
      changeModules((list) => { [list[k + step], list[k]] = [list[k], list[k + step]]; });
    });
    return h('div', {class: 'mem-mod-bar', role: 'toolbar', 'aria-label': name}, h('span', {class: 'mem-mod-name', text: name}), handle,
      m.module === 'note' ? tool('◐', t('moduleLook'), false, () => lookDialog(m.index), 'mem-mod-tool') : null,
      tool(m.wide ? '½' : icon('width', 'mem-width-icon'), m.wide ? t('makeNarrow') : t('makeWide'), false,
        () => changeModules((list) => { list[k].wide = !list[k].wide; }), 'mem-mod-tool'),
      tool('✕', t('removeModule'), false, async () => {
        const has = m.module === 'note' ? Boolean(label(p.notes[m.index].title) || label(p.notes[m.index].text)) : listLength(p[m.module]) > 0;
        if (has && !(await ask(t('removeModuleTitle', {name}), t('removeModuleText'), t('remove')))) return;
        changeModules((list) => { list.splice(k, 1); });
      }, 'mem-mod-tool mem-mod-remove'));
  }

  // The palette, beside the protocol.
  const palette = h('aside', {class: 'mem-palette', hidden: true});
  document.body.append(palette);
  const closePalette = () => { palette.hidden = true; };
  function openPalette() {
    if (!current || current.located.readOnly || !MED.openId) return;
    const present = modulesNow(current.protocol);
    const tiles = PALETTE.map((def) => {
      const again = def.module !== 'note' && def.module !== 'custom' && present.some((m) => m.module === def.module);
      const name = t('modules')[def.module][0];
      const tile = h('button', {type: 'button', class: 'mem-palette-tile' + (def.module === 'custom' ? ' mem-tile-custom' : ''), 'data-module': def.module},
        h('span', {class: 'mem-look-mark', 'data-tone': def.color}, icon(def.icon)),
        h('span', {class: 'mem-tile-text'}, h('strong', {text: name}), h('span', {text: t('modules')[def.module][1]}),
          again ? h('em', {class: 'mem-tile-more', text: t('another')}) : null));
      const add = (to) => { closePalette(); if (def.module === 'custom') lookDialog(null, to); else addModule(def, to); };
      tile.addEventListener('pointerdown', (e) => dragFrom(e, {label: name, drop: (to) => add(to), click: () => add(null)}));
      tile.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(null); } });
      return tile;
    });
    palette.setAttribute('aria-label', t('modulesTitle'));
    palette.replaceChildren(
      h('header', {}, h('h2', {text: t('modulesTitle')}), tool('✕', t('close'), false, closePalette, 'mem-mod-tool')),
      h('p', {class: 'mem-note', text: t('modulesHint')}),
      h('div', {class: 'mem-palette-tiles'}, tiles));
    palette.hidden = false;
    palette.querySelector('.mem-palette-tile')?.focus();
  }

  // Dragging with mouse, pen or finger (pointer events, so it works on the touch screen too).
  function dragFrom(e, {label: name, source = null, drop, click = null}) {
    if (e.button) return;
    const el = e.currentTarget;
    const start = {x: e.clientX, y: e.clientY};
    let active = false, ghost = null, marker = null, spot = null, raf = 0, lastY = e.clientY;
    try { el.setPointerCapture(e.pointerId); } catch (_) { /* fine */ }
    const begin = () => {
      active = true;
      ghost = h('div', {class: 'mem-drag-ghost', text: name});
      marker = h('div', {class: 'mem-drop-marker', hidden: true});
      document.body.append(ghost, marker);
      document.documentElement.classList.add('mem-dragging');
      source?.classList.add('mem-drag-source');
      const edge = () => {  // near the top or the bar at the bottom: scroll the page
        const bottom = (document.querySelector('.mem-bar:not([hidden])')?.getBoundingClientRect().top || innerHeight);
        if (lastY < 80) window.scrollBy(0, -14);
        else if (lastY > bottom - 60) window.scrollBy(0, 14);
        raf = requestAnimationFrame(edge);
      };
      raf = requestAnimationFrame(edge);
    };
    const move = (ev) => {
      lastY = ev.clientY;
      if (!active) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
        begin();
      }
      ev.preventDefault();
      ghost.style.transform = `translate(${ev.clientX + 14}px, ${ev.clientY + 14}px)`;
      spot = dropSpot(ev.clientX, ev.clientY, source);
      placeMarker(marker, spot);
    };
    const finish = (dropIt) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      cancelAnimationFrame(raf);
      ghost?.remove();
      marker?.remove();
      document.documentElement.classList.remove('mem-dragging');
      source?.classList.remove('mem-drag-source');
      if (active && dropIt && spot) drop(spot.index);
      else if (!active && dropIt && click) click();
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
  }
  // Where a drop at (x, y) lands: before or after the nearest module (left / right for half-width ones). The index
  // counts every module on the page, the one being dragged included.
  function dropSpot(x, y, source) {
    const grid = document.querySelector('#protocolPageContent .med20-modal-grid');
    if (!grid) return null;
    const all = sectionsOf();
    const items = all.filter((el) => el !== source);
    if (!items.length) return {index: 0, rect: grid.getBoundingClientRect(), side: 'before', vertical: false};
    let best = null;
    for (const el of items) {
      const r = el.getBoundingClientRect();
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const d = Math.hypot(dx, dy);
      if (!best || d < best.d) best = {d, el, r};
    }
    const vertical = best.r.width < grid.getBoundingClientRect().width * 0.75;
    const before = vertical ? x < best.r.left + best.r.width / 2 : y < best.r.top + best.r.height / 2;
    const at = all.indexOf(best.el);
    return {index: before ? at : at + 1, rect: best.r, side: before ? 'before' : 'after', vertical};
  }
  function placeMarker(marker, spot) {
    marker.hidden = !spot;
    if (!spot) return;
    const r = spot.rect;
    Object.assign(marker.style, spot.vertical
      ? {left: `${spot.side === 'before' ? r.left - 7 : r.right + 3}px`, top: `${r.top}px`, width: '3px', height: `${r.height}px`}
      : {left: `${r.left}px`, top: `${spot.side === 'before' ? r.top - 7 : r.bottom + 3}px`, width: `${r.width}px`, height: '3px'});
  }

  // The bar's dialogs -----------------------------------------------------------------------------------------------
  async function newProtocolDialog() {
    let packs = [];
    try { packs = ((await get('/packs')).packs || []).filter((p) => p.kind === 'medical' && !p.readOnly); } catch (err) { toast(err.message, true); return; }
    const title = h('input', {});
    const packSel = h('select', {}, packs.map((p) => h('option', {value: p.id, selected: p.id === 'my-protocols'}, label(p.title) || p.id)),
      packs.some((p) => p.id === 'my-protocols') ? null : h('option', {value: 'my-protocols', selected: true}, t('myProtocols')));
    const catSel = h('select', {}, CATEGORIES.map((c) => h('option', {value: c, selected: c === 'medical'}, t('categories')[c])));
    formDialog(t('newProtocol'), t('newProtocolHint'), [field(t('title'), title), packs.length ? field(t('inPack'), packSel) : null, field(t('category'), catSel)].filter(Boolean),
      async () => {
        if (!title.value.trim()) { title.focus(); throw new Error(t('title')); }
        const r = await post('/protocol/create', {title: title.value.trim(), pack: packSel.value || 'my-protocols', category: catSel.value, lang: WRITE});
        closeDialog();
        await reloadInPlace('summary', r.id);
        if (!MED.openId) MED.openProtocol(r.id);
      }, t('create'));
  }
  async function historyDialog() {
    const loc = current?.located;
    if (!loc) return;
    let versions = [];
    try { versions = (await get('/protocol/history', {pack: loc.pack, id: loc.id})).versions || []; } catch (err) { toast(err.message, true); return; }
    const error = h('p', {class: 'mem-error', role: 'alert', hidden: true});
    const rows = versions.map((v) => h('div', {class: 'mem-row'},
      h('span', {class: 'mem-row-main'}, h('strong', {text: v.at ? new Date(v.at * 1000).toLocaleString(lang() === 'de' ? 'de-DE' : 'en-GB',
        {dateStyle: 'medium', timeStyle: 'short'}) : when(v.version)}), h('small', {text: words(v.title, v.deleted ? t('deletedVersion') : '')})),
      loc.readOnly ? null : button(t('restore'), async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        await saveChain;
        try {
          await post('/protocol/restore', {pack: loc.pack, id: loc.id, version: v.version});
          closeDialog();
          toast(t('restored'));
          await reloadInPlace();
        } catch (err) { error.textContent = err.message; error.hidden = false; b.disabled = false; }
      })));
    dialog(h('h2', {text: t('historyTitle')}), h('p', {class: 'mem-note', text: t('historyLead')}),
      rows.length ? h('div', {class: 'mem-rows'}, rows) : h('p', {class: 'mem-note', text: t('historyEmpty')}), error, actions(button(t('close'), closeDialog)));
  }
  async function undo() {
    const loc = current?.located;
    try {
      const versions = (await get('/protocol/history', {pack: loc.pack, id: loc.id})).versions || [];
      const last = versions.find((v) => !v.deleted);
      if (!last) { toast(t('nothingToUndo')); return; }
      if (!(await ask(t('undoTitle'), t('undoText'), t('undo')))) return;
      await saveChain;
      await post('/protocol/restore', {pack: loc.pack, id: loc.id, version: last.version});
      await reloadInPlace();
    } catch (err) { toast(err.message, true); }
  }
  function detailsDialog() {
    const p = current.protocol;
    const icon = h('input', {value: p.icon || ''});
    const cats = CATEGORIES.includes(p.category) || !p.category ? CATEGORIES : CATEGORIES.concat([p.category]);
    const catSel = h('select', {}, cats.map((c) => h('option', {value: c, selected: c === (p.category || 'medical')}, t('categories')[c] || c)));
    const sevs = SEVERITIES.includes(p.severity) || !p.severity ? SEVERITIES : SEVERITIES.concat([p.severity]);
    const sevSel = h('select', {}, sevs.map((s) => h('option', {value: s, selected: s === (p.severity || 'standard')}, t('severities')[s] || s)));
    const professional = h('input', {type: 'checkbox', checked: Boolean(p.professional)});
    const review = {state: 'draft', ...(current.review || {})};
    const by = h('input', {value: review.by || ''});
    const note = h('input', {value: review.note || ''});
    const reviewOptions = [{value: 'draft', label: t('reviewDraft')}, {value: 'ready', label: t('reviewReady')}];
    if (!window.BothyCommunity) reviewOptions.push({value: 'reviewed', label: t('reviewReviewed')});  // the community's reviewers do that there
    formDialog(t('detailsTitle'), t('detailsLead'), [
      h('div', {class: 'mem-grid'}, field(t('category'), catSel), field(t('severity'), sevSel)),
      field(t('shortLabel'), icon, t('shortLabelHint')),
      h('label', {class: 'mem-check'}, professional, h('span', {text: t('professional')})),
      h('div', {class: 'mem-field'}, h('span', {text: t('review')}), radios('memReview', reviewOptions, review.state, (v) => { review.state = v; })),
      window.BothyCommunity ? null : h('div', {class: 'mem-grid'}, field(t('reviewedBy'), by), field(t('reviewNote'), note)),
      window.BothyCommunity ? null : h('p', {class: 'mem-note', text: t('needReviewer')}),
    ].filter(Boolean), async () => {
      const next = {state: review.state};
      if (by.value.trim()) next.by = by.value.trim();
      if (note.value.trim()) next.note = note.value.trim();
      if (next.state === 'reviewed' && !next.by) throw new Error(t('needReviewer'));
      closeDialog();
      await saveProtocol((x) => {
        x.icon = icon.value.trim();
        x.category = catSel.value;
        x.severity = sevSel.value;
        x.professional = professional.checked;
      }, null, next);
    }, t('save'));
  }
  async function deletedDialog() {
    let list = [];
    try { list = (await get('/protocol/deleted')).protocols || []; } catch (err) { toast(err.message, true); return; }
    const rows = list.map((p) => h('div', {class: 'mem-row'},
      h('span', {class: 'mem-row-main'}, h('strong', {text: label(p.title) || p.id}), h('small', {text: words(label(p.packTitle) || p.pack, t('deletedOn', {when: when(p.version)}))})),
      button(t('restore'), async (e) => {
        e.currentTarget.disabled = true;
        try {
          await post('/protocol/restore', {pack: p.pack, id: p.id, version: p.version});
          closeDialog();
          toast(t('restored'));
          await reloadInPlace(null, p.id);
          if (!MED.openId) MED.openProtocol(p.id);
        } catch (err) { toast(err.message, true); }
      })));
    dialog(h('h2', {text: t('deletedTitle')}), h('p', {class: 'mem-note', text: t('deletedLead')}),
      rows.length ? h('div', {class: 'mem-rows'}, rows) : h('p', {class: 'mem-note', text: t('noDeleted')}), actions(button(t('close'), closeDialog)));
  }
  async function deleteProtocol() {
    const loc = current.located;
    if (!(await ask(t('deleteTitle'), t('deleteText'), t('deleteProtocol')))) return;
    try {
      await saveChain;
      await post('/protocol/delete', {pack: loc.pack, id: loc.id});
      stale = false;  // the reload below shows it
      MED.closeProtocol();
      current = null;
      toast(t('deleted'));
      await reloadInPlace(null, null);
    } catch (err) { toast(err.message, true); }
  }

  // The bar -------------------------------------------------------------------------------------------------------
  function stateButton() {
    if (window.BothyCommunity?.stateBadge) return window.BothyCommunity.stateBadge();  // the community has its own states
    if (!current || current.located.readOnly) return null;
    const state = current.review?.state || 'draft';
    if (state === 'reviewed') return h('span', {class: 'mem-state', text: '✓ ' + t('reviewReviewed')});
    const ready = state === 'ready';
    return h('span', {class: 'mem-state-group'}, h('span', {class: 'mem-state', 'data-state': state, text: ready ? t('reviewReady') : t('reviewDraft')}),
      button(ready ? t('markDraft') : t('markReady'), async () => {
        await saveProtocol(() => {}, null, {state: ready ? 'draft' : 'ready'});
        toast(ready ? t('markedDraft') : t('markedReady'));
      }));
  }
  function renderBar() {
    bar.hidden = !on;
    if (!on) return;
    const open = current && MED.openId && current.id === MED.openId;
    const loc = open ? current.located : null;
    const buttons = open ? [] : [button(t('newProtocol'), newProtocolDialog, true)];
    if (loc && !loc.readOnly) {
      const del = button(t('deleteProtocol'), deleteProtocol);
      del.classList.add('mem-danger');
      buttons.push(button(t('addModule'), openPalette, true), button(t('undo'), undo), button(t('history'), historyDialog),
        button(t('details'), detailsDialog), del);
    }
    if (loc && loc.readOnly && !window.BothyCommunity?.frozen) {
      buttons.push(button(t('copyToMine'), async () => {
        try { const r = await post('/protocol/copy', {pack: loc.pack, id: loc.id}); toast(t('copied')); await reloadInPlace('title', r.id); }
        catch (err) { toast(err.message, true); }
      }));
    }
    if (!loc && !window.BothyCommunity) buttons.push(button(t('deletedButton'), deletedDialog));
    buttons.push(...(window.BothyCommunity?.medicalButtons?.(button) || []), button(t('done'), () => setMode(false)));
    bar.replaceChildren(
      h('div', {class: 'mem-bar-text'},
        h('div', {class: 'mem-bar-title'}, h('strong', {}, t('editing'), ' ', h('span', {class: 'mem-status'})), open ? stateButton() : null),
        h('span', {text: loc ? (loc.readOnly ? t('community') : t('hint')) : t('hintPage')})),
      h('div', {class: 'mem-bar-buttons'}, ...buttons));
    setStatus(statusNow);
  }
  // On the page: "Write a new protocol" before the protocol cards.
  function decoratePage() {
    document.querySelectorAll('.mem-new-card').forEach((el) => el.remove());
    if (!on) return;
    for (const sel of ['#protocolGrid', '#priorityProtocolGrid']) {
      const grid = document.querySelector(sel);
      if (!grid) continue;
      grid.prepend(h('button', {type: 'button', class: 'mem-new-card', onclick: newProtocolDialog},
        h('strong', {text: t('writeNew')}), h('span', {text: t('newProtocolHint')})));
    }
    const empty = document.querySelector('#protocolEmpty');
    if (empty && !MED.protocols.length) empty.hidden = true;
  }
  async function refresh() {
    labelToggle();
    document.documentElement.classList.toggle('mem-on', on);
    decoratePage();
    if (on && MED.openId && (!current || current.id !== MED.openId)) {
      try { current = await loadProtocol(MED.openId); } catch (err) { toast(err.message, true); current = null; }
    }
    if (on) decorate();
    renderBar();
  }
  window.addEventListener('bothyMedicalProtocolShown', (e) => {
    if (!e.detail?.id) {  // closed: show the page as saved
      closePalette();
      if (stale && on) saveChain.then(() => reloadInPlace(null, null));
      renderBar();
      return;
    }
    if (current && current.id !== e.detail.id) current = null;
    // BOTHY_MEDICAL_EDIT_SMOOTH_V2: the protocol was just drawn; decorate it now, in the same task, so no frame shows it
    // without its edit controls. Only a protocol not loaded yet waits for it.
    if (on && current && current.id === e.detail.id) { decoratePage(); decorate(); renderBar(); }
    else refresh();
  });
  window.addEventListener('bothyMedicalRendered', () => decoratePage());
  new MutationObserver(() => { labelToggle(); renderBar(); }).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  window.addEventListener('beforeunload', (e) => { if (stale && document.querySelector('.mem-status')?.dataset.state === 'saving') { e.preventDefault(); e.returnValue = ''; } });

  labelToggle();
  if (on) unlocked().then((ok) => { if (!ok) { on = false; store.set(STATE_KEY, null); } refresh(); });
  else refresh();
})();
