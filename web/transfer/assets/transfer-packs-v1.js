// BOTHY_PACK_MANAGER_V1: Files › Packs, one place for Knowledge and Medical packs. It lists the pack files in the
// Inbox and on USB sticks, each compared with what's installed (new, an update, the same version, an older one),
// the packs installed (export, remove), and updates from the community collection. Installing goes through the same
// checks as everywhere else (the editor service, through the Settings gateway: the Bothy screen needs no PIN).
(() => {
  'use strict';
  const API = window.BothyProtectedAPI;
  const medicalDialog = document.getElementById('medicalPacksDialog');
  function choosePackZip(button, onUploaded, report) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,application/zip';
    const label = button.textContent;
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      const de = document.documentElement.lang.startsWith('de');
      if (!/\.zip$/i.test(file.name)) {
        report(de ? 'Wähle eine ZIP-Datei.' : 'Choose a ZIP file.', true);
        return;
      }
      button.disabled = true;
      report(de ? 'ZIP wird hochgeladen …' : 'Uploading ZIP…');
      try {
        const response = await fetch('/api/transfer/inbox/upload?name=' + encodeURIComponent(file.name), {
          method: 'PUT', headers: {'Content-Type': 'application/octet-stream'}, body: file,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.item?.id) {
          throw new Error(result.error || (de ? 'ZIP konnte nicht hochgeladen werden.' : 'Could not upload the ZIP.'));
        }
        window.dispatchEvent(new CustomEvent('bothyInboxChanged'));
        await onUploaded({source: 'files', id: result.item.id, name: result.item.name});
      } catch (error) {
        report(error.message, true);
      } finally {
        button.disabled = false;
        button.textContent = label;
      }
    }, {once: true});
    input.click();
  }

  window.BothyPackUpload = choosePackZip;

  const panel = document.getElementById('transfer-panel-packs') || medicalDialog?.querySelector('.tpk-panel');
  const medical = Boolean(medicalDialog);
  const showPack = pack => !medical || pack?.kind === 'medical';
  async function refreshMedical() {
    if (medical) window.BothyMedical.applyContent(await window.BothyMedical.fetchContent());
  }
  if (!API || !panel) return;

  const T = {
    en: {
      kicker: 'KNOWLEDGE AND MEDICAL', title: 'Packs', lead: 'Everything you read under Knowledge and Medical lives in packs. This is the one place to make, add, pass on and remove them.',
      howTitle: 'How packs work',
      how1: 'A pack is a folder of guides (shown under Knowledge) or of protocols (shown under Medical).',
      how2: 'To write, open Knowledge or Medical and tap Edit. New Knowledge guides are saved in My guides.',
      how3: 'To pass a pack on, export it: the ZIP appears under Exports. On another Bothy, add that file here.',
      yours: 'Packs on this Bothy', newPack: 'New pack', newPackLead: 'An empty pack of your own. You fill it on the Knowledge or Medical page with Edit.',
      packName: 'Name', packFor: 'What is it for?', forGuides: 'Guides', forGuidesHint: 'Shown under Knowledge.', forProtocols: 'Medical protocols', forProtocolsHint: 'Shown under Medical.',
      create: 'Create', created: '“{name}” is ready. Open it to start writing.', nameNeeded: 'Give the pack a name.',
      copy: 'Copy to edit', copied: 'Copied. The copy is yours to change.', copyName: '{name} (my copy)',
      open: 'Open', showsKnowledge: 'Shown under Knowledge', showsMedical: 'Shown under Medical',
      addTitle: 'Incoming packs', 
      locked: 'Managing packs needs the Settings PIN. On the Bothy screen itself this isn’t needed.', unlock: 'Unlock', pin: 'Settings PIN', wrongPin: 'That PIN is not right.', cancel: 'Cancel',
      files: 'Pack files', uploadZip: 'Upload pack ZIP', uploadedZip: 'ZIP uploaded. Review it below before installing.', filesLead: 'Pack files (.bothy-pack.zip) found in the Inbox and on USB sticks. Upload a pack ZIP here to add it to this list.', noFiles: 'No pack files in the Inbox or on a USB stick.',
      installed: 'Installed', noPacks: 'No packs yet. Make one with New pack, or add a pack file below.', community: 'Community collection', communityLead: 'Packs other Bothy users shared. Needs the internet.',
      check: 'Check for updates', checking: 'Checking…', offline: 'Can’t reach the community collection right now (no internet?).', communityEmpty: 'The collection doesn’t offer any packs yet.',
      inbox: 'Inbox', refresh: 'Refresh',
      exports: 'Exports', exportsLead: 'ZIP copies made on this Bothy for backup or sharing.', noExports: 'No exports yet.',
      deleteExport: 'Delete export', exportDeleted: 'Export moved to Files Trash.',
      deleteFileTitle: 'Move “{name}” to Files Trash?', deleteFileText: 'Only this ZIP file moves to Trash. Installed packs and their content stay available.',
      installTitle: 'Install “{name}”?', installLead: 'Adds a separate pack. Its content will appear in Knowledge or Medical.',
      stateNew: 'Not installed', stateUpdate: 'Newer than the installed {v}', stateSame: 'Installed', stateOlder: 'Older than the installed {v}', stateUnreadable: 'Not a pack file',
      install: 'Install', update: 'Update', replace: 'Replace…', putAway: 'Delete incoming file', putAwayDone: 'Incoming file moved to Files Trash.',
      kindKnowledge: 'Knowledge guides', kindMedical: 'Medical protocols', guides1: '1 guide', guidesN: '{n} guides', protocols1: '1 protocol', protocolsN: '{n} protocols', meds1: '1 medication', medsN: '{n} medications',
      own: 'Your own', fromCommunity: 'From the community collection, read-only', builtIn: 'Built in, read-only', versionOf: 'version {v}', broken: 'Doesn’t load: {error}',
      export: 'Export', remove: 'Move installed pack to Trash', removeTitle: 'Move “{name}” to Trash?', removeText: 'Removes this pack’s content from Knowledge or Medical. Copies in other packs may still appear. ZIP files stay available. Restore this pack from Pack Trash.', removed: 'Pack moved to Trash.',
      checkingFile: 'Checking the file…', installedDone: '{name} is installed.', installedZipTrashed: 'The ZIP was moved to Files Trash.', installedZipLeft: 'The ZIP is still in the Inbox.', replaceTitle: '{name} is already installed', replaceLead: 'Installed: version {have}. This file: version {file}.',
      replaceIt: 'Replace it', replaceHint: 'The installed pack is kept aside, not deleted.', asCopy: 'Install as a copy', copyId: 'Id for the copy', go: 'Install',
      exportTitle: 'Export “{name}”', sharedName: 'Shared pack name', sharedAuthor: 'Author (optional)', sharedNameHint: 'Use the same name to publish an update.', imported: 'Imported pack', backup: 'Backup', backupHint: 'Everything, as it is, for your own decks.', shareable: 'Shareable',
      shareableHint: 'Only pictures with an open licence, for passing on and the community collection.', exporting: 'Exporting… a large pack can take a minute.',
      exported: 'Saved in Exports: {name}', leftOut: '{n} pictures without an open licence were left out.', download: 'Download', close: 'Close',
      communityNew: 'Install', communityUpdate: 'Update to {v}', communityHave: 'Installed', communityTaken: 'One of your packs uses this name',
      busy: 'Working…', idHint: 'Lowercase letters, digits and hyphens.',
    },
    de: {
      kicker: 'WISSEN UND MEDIZIN', title: 'Pakete', lead: 'Alles, was du unter Wissen und Medizin liest, liegt in Paketen. Hier ist die eine Stelle, um sie anzulegen, hinzuzufügen, weiterzugeben und zu entfernen.',
      howTitle: 'So funktionieren Pakete',
      how1: 'Ein Paket ist ein Ordner mit Anleitungen (erscheinen unter Wissen) oder mit Protokollen (erscheinen unter Medizin).',
      how2: 'Zum Schreiben öffnest du Wissen oder Medizin und tippst auf Bearbeiten. Neue Anleitungen werden in Meine Anleitungen gespeichert.',
      how3: 'Zum Weitergeben exportierst du ein Paket: Die ZIP-Datei erscheint unter Exporte. Auf einem anderen Bothy fügst du diese Datei hier hinzu.',
      yours: 'Pakete auf diesem Bothy', newPack: 'Neues Paket', newPackLead: 'Ein leeres eigenes Paket. Du füllst es auf der Wissen- oder Medizin-Seite mit Bearbeiten.',
      packName: 'Name', packFor: 'Wofür ist es?', forGuides: 'Anleitungen', forGuidesHint: 'Erscheinen unter Wissen.', forProtocols: 'Medizin-Protokolle', forProtocolsHint: 'Erscheinen unter Medizin.',
      create: 'Anlegen', created: '„{name}“ ist bereit. Öffne es, um zu schreiben.', nameNeeded: 'Gib dem Paket einen Namen.',
      copy: 'Kopie zum Bearbeiten', copied: 'Kopiert. Die Kopie kannst du ändern.', copyName: '{name} (meine Kopie)',
      open: 'Öffnen', showsKnowledge: 'Erscheint unter Wissen', showsMedical: 'Erscheint unter Medizin',
      addTitle: 'Eingehende Pakete', 
      locked: 'Pakete zu verwalten braucht die Einstellungs-PIN. Am Bothy-Bildschirm selbst ist das nicht nötig.', unlock: 'Entsperren', pin: 'Einstellungs-PIN', wrongPin: 'Diese PIN stimmt nicht.', cancel: 'Abbrechen',
      files: 'Paketdateien', uploadZip: 'Paket-ZIP hochladen', uploadedZip: 'ZIP hochgeladen. Prüfe sie unten vor der Installation.', filesLead: 'Paketdateien (.bothy-pack.zip) aus dem Eingang und von USB-Sticks. Lade eine Paket-ZIP direkt hier hoch, um sie der Liste hinzuzufügen.', noFiles: 'Keine Paketdateien im Eingang oder auf einem USB-Stick.',
      installed: 'Installiert', noPacks: 'Noch keine Pakete. Lege eines mit Neues Paket an oder füge unten eine Paketdatei hinzu.', community: 'Community-Sammlung', communityLead: 'Pakete, die andere Bothy-Nutzer geteilt haben. Braucht Internet.',
      check: 'Nach Updates suchen', checking: 'Sucht …', offline: 'Die Community-Sammlung ist gerade nicht erreichbar (kein Internet?).', communityEmpty: 'Die Sammlung bietet noch keine Pakete an.',
      inbox: 'Eingang', refresh: 'Aktualisieren',
      exports: 'Exporte', exportsLead: 'Auf diesem Bothy erstellte ZIP-Kopien zum Sichern oder Teilen.', noExports: 'Noch keine Exporte.',
      deleteExport: 'Export löschen', exportDeleted: 'Export in den Datei-Papierkorb verschoben.',
      deleteFileTitle: '„{name}“ in den Datei-Papierkorb verschieben?', deleteFileText: 'Nur diese ZIP-Datei wird verschoben. Installierte Pakete und ihre Inhalte bleiben verfügbar.',
      installTitle: '„{name}“ installieren?', installLead: 'Fügt ein eigenes Paket hinzu. Seine Inhalte erscheinen unter Wissen oder Medizin.',
      stateNew: 'Nicht installiert', stateUpdate: 'Neuer als die installierte {v}', stateSame: 'Installiert', stateOlder: 'Älter als die installierte {v}', stateUnreadable: 'Keine Paketdatei',
      install: 'Installieren', update: 'Aktualisieren', replace: 'Ersetzen …', putAway: 'Importdatei löschen', putAwayDone: 'Importdatei in den Datei-Papierkorb verschoben.',
      kindKnowledge: 'Wissens-Anleitungen', kindMedical: 'Medizin-Protokolle', guides1: '1 Anleitung', guidesN: '{n} Anleitungen', protocols1: '1 Protokoll', protocolsN: '{n} Protokolle', meds1: '1 Medikament', medsN: '{n} Medikamente',
      own: 'Dein eigenes', fromCommunity: 'Aus der Community-Sammlung, schreibgeschützt', builtIn: 'Eingebaut, schreibgeschützt', versionOf: 'Version {v}', broken: 'Lädt nicht: {error}',
      export: 'Exportieren', remove: 'Installiertes Paket in den Papierkorb', removeTitle: '„{name}“ in den Papierkorb verschieben?', removeText: 'Die Inhalte dieses Pakets werden aus Wissen oder Medizin entfernt. Kopien in anderen Paketen und ZIP-Dateien bleiben erhalten. Dieses Paket lässt sich aus dem Paket-Papierkorb wiederherstellen.', removed: 'Paket in den Papierkorb verschoben.',
      checkingFile: 'Datei wird geprüft …', installedDone: '{name} ist installiert.', installedZipTrashed: 'Die ZIP-Datei wurde in den Datei-Papierkorb verschoben.', installedZipLeft: 'Die ZIP-Datei liegt noch im Eingang.', replaceTitle: '{name} ist schon installiert', replaceLead: 'Installiert: Version {have}. Diese Datei: Version {file}.',
      replaceIt: 'Ersetzen', replaceHint: 'Das installierte Paket wird beiseitegelegt, nicht gelöscht.', asCopy: 'Als Kopie installieren', copyId: 'ID der Kopie', go: 'Installieren',
      exportTitle: '„{name}“ exportieren', sharedName: 'Name des geteilten Pakets', sharedAuthor: 'Autor (optional)', sharedNameHint: 'Verwende denselben Namen für ein Update.', imported: 'Importiertes Paket', backup: 'Sicherung', backupHint: 'Alles, wie es ist, für deine eigenen Geräte.', shareable: 'Teilbar',
      shareableHint: 'Nur Bilder mit freier Lizenz, zum Weitergeben und für die Community-Sammlung.', exporting: 'Exportiert … ein großes Paket kann eine Minute dauern.',
      exported: 'Unter Exporte gespeichert: {name}', leftOut: '{n} Bilder ohne freie Lizenz wurden weggelassen.', download: 'Herunterladen', close: 'Schließen',
      communityNew: 'Installieren', communityUpdate: 'Auf {v} aktualisieren', communityHave: 'Installiert', communityTaken: 'Eines deiner Pakete hat diesen Namen',
      busy: 'Arbeitet …', idHint: 'Kleinbuchstaben, Ziffern und Bindestriche.',
    },
  };
  const lang = () => {
    let saved = '';
    try { saved = localStorage.getItem('bothy.lang') || ''; } catch (_) { /* private window */ }
    return String(saved || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
  };
  const t = (key, vars) => {
    let text = (T[lang()] || T.en)[key] ?? T.en[key] ?? key;
    for (const [k, v] of Object.entries(vars || {})) text = text.replace(`{${k}}`, v);
    return text;
  };
  const label = (v) => (v && typeof v === 'object' ? (v[lang()] || v.en || v.de) : v) || '';
  const words = (...parts) => parts.filter(Boolean).join(' · ');
  const size = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round((b || 0) / 1e3))} kB`);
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
  const get = (route, params) => API.request('/knowledge-editor' + route + (params ? '?' + new URLSearchParams(params) : ''), {method: 'GET'});
  const post = (route, body) => API.request('/knowledge-editor' + route, {method: 'POST', body: JSON.stringify(body || {})});
  const btn = (text, onclick, primary = false, icon = null) => h('button', {type: 'button', class: 'cf-btn transfer-compact' + (primary ? ' primary' : ''), 'data-cd-ui-button': '', 'data-cd-icon': icon, onclick}, text);

  // A dialog of its own, for the few questions (replace or copy, export, remove).
  const dlg = h('dialog', {class: 'tpk-dialog'});
  const card = h('div', {class: 'tpk-card'});
  dlg.append(card);
  document.body.append(dlg);
  const dialog = (...kids) => { card.replaceChildren(...kids.flat().filter(Boolean)); if (!dlg.open) dlg.showModal(); };
  const closeDialog = () => { if (dlg.open) dlg.close(); };
  const actions = (...buttons) => h('div', {class: 'tpk-actions'}, ...buttons.filter(Boolean));
  const radios = (name, options, selected, onchange) => h('div', {class: 'tpk-choice'}, options.map((o) => h('label', {},
    h('input', {type: 'radio', name, checked: o.value === selected, onchange: () => onchange(o.value)}),
    h('span', {}, h('strong', {text: o.label}), o.hint ? h('small', {text: o.hint}) : null))));

  const state = {data: null, community: null, notice: '', bad: false, shown: false};
  const say = (text, bad = false) => { state.notice = text; state.bad = bad; render(); };

  async function unlock() {
    const pin = h('input', {type: 'password', inputmode: 'numeric', autocomplete: 'off', 'aria-label': t('pin')});
    const error = h('p', {class: 'tpk-error', hidden: true});
    const go = async () => {
      const r = await fetch('/api/settings/auth/login', {method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: {'Content-Type': 'application/json', Accept: 'application/json'}, body: JSON.stringify({pin: pin.value})});
      if (r.ok) { API.invalidate(); closeDialog(); load(); return; }
      error.textContent = r.status === 401 ? t('wrongPin') : `HTTP ${r.status}`;
      error.hidden = false;
    };
    pin.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    dialog(h('h2', {text: t('unlock')}), h('p', {text: t('locked')}), h('label', {class: 'tpk-field'}, h('span', {text: t('pin')}), pin), error,
      actions(btn(t('cancel'), closeDialog), btn(t('unlock'), go, true)));
    setTimeout(() => pin.focus(), 30);
  }

  async function load() {
    state.shown = true;
    try {
      if (medical) await API.ensureUnlocked();
      else await API.authStatus(true);
    } catch (_) {
      state.data = null;
      render(true);
      return;
    }
    try { state.data = await get('/packfiles'); } catch (err) { state.data = null; say(err.message, true); return; }
    render();
    if (medical && !state.community) {
      const button = panel.querySelector('[data-medical-community-check]');
      if (button) await checkCommunity(button);
    }
  }

  // BOTHY_PACK_MEDICATIONS_V1: a medical pack may hold medications (the Medication library) besides protocols.
  const medicalCount = (p) => {
    const parts = [];
    if (p.protocols || !p.medications) parts.push(p.protocols === 1 ? t('protocols1') : t('protocolsN', {n: p.protocols ?? 0}));
    if (p.medications) parts.push(p.medications === 1 ? t('meds1') : t('medsN', {n: p.medications}));
    return parts.join(' · ');
  };
  const countOf = (p) => p.kind === 'medical' ? medicalCount(p)
    : (p.guides === 1 ? t('guides1') : t('guidesN', {n: p.guides ?? 0}));
  const packKind = (pack) => {
    if (!['medical', 'knowledge'].includes(pack?.kind)) return null;
    const names = lang() === 'de' ? {medical: 'Medizin', knowledge: 'Wissen'} : {medical: 'Medical', knowledge: 'Knowledge'};
    return h('span', {class: 'tpk-kind', 'data-kind': pack.kind, text: names[pack.kind]});
  };
  const stateWords = (f) => ({new: t('stateNew'), update: t('stateUpdate', {v: f.installedVersion}), same: t('stateSame'),
    older: t('stateOlder', {v: f.installedVersion}), unreadable: t('stateUnreadable')})[f.state] || '';

  async function install(file, mode, newId) {
    if (state.installing) return;
    state.installing = true;
    say(t('checkingFile'));
    try {
      const r = await post('/import/install', {...file, mode, newId, archiveInbox: !medical});
      const message = t('installedDone', {name: label(r.summary?.title) || r.installed});
      const inbox = r.inbox === 'trashed' ? t('installedZipTrashed') : r.inbox === 'left' ? t('installedZipLeft') : '';
      say([message, inbox].filter(Boolean).join(' '));
      if (r.inbox === 'trashed' || r.inbox === 'removed') window.dispatchEvent(new CustomEvent('bothyInboxChanged'));
      await refreshMedical();
      await load();
    } catch (err) { say(err.message, true); }
    finally { state.installing = false; }
  }
  function replaceDialog(file) {
    let mode = 'replace';
    const copyId = h('input', {value: `${file.pack.id}-copy`});
    const copyBox = h('label', {class: 'tpk-field', hidden: true}, h('span', {text: t('copyId')}), copyId, h('small', {text: t('idHint')}));
    dialog(h('h2', {text: t('replaceTitle', {name: label(file.pack.title) || file.pack.id})}),
      h('p', {class: 'tpk-note', text: t('replaceLead', {have: file.installedVersion || '?', file: file.pack.version || '?'})}),
      radios('tpkMode', [{value: 'replace', label: t('replaceIt'), hint: t('replaceHint')}, {value: 'copy', label: t('asCopy')}], mode,
        (v) => { mode = v; copyBox.hidden = v !== 'copy'; }), copyBox,
      actions(btn(t('cancel'), closeDialog), btn(t('go'), () => { closeDialog(); install(file, mode, copyId.value.trim()); }, true)));
  }
  function fileRow(file, place) {
    const p = file.pack;
    const buttons = [];
    if (file.state === 'new') buttons.push(btn(t('install'), () => {
      dialog(h('h2', {text: t('installTitle', {name: label(p.title) || p.id})}),
        h('p', {text: t('installLead')}), actions(btn(t('cancel'), closeDialog),
          btn(t('install'), () => { closeDialog(); install(file, 'new'); }, true)));
    }, true));
    if (file.state === 'update') buttons.push(btn(t('update'), () => replaceDialog(file), true));
    if (file.state === 'same' || file.state === 'older') buttons.push(btn(t('replace'), () => replaceDialog(file)));
    if (!medical && file.source === 'files') buttons.push(deleteFileButton(file));
    return h('div', {class: 'tpk-row', 'data-file': file.id || file.name},
      h('span', {class: 'tpk-row-main'}, h('span', {class: 'tpk-title'}, h('strong', {text: p ? (label(p.title) || p.id) : file.name}), packKind(p)),
        h('small', {text: words(p?.version ? t('versionOf', {v: p.version}) : '', place, size(file.size))}),
        h('small', {class: 'tpk-state', 'data-state': file.state, text: words(stateWords(file), p ? file.name : '')})),
      h('span', {class: 'tpk-row-buttons'}, ...buttons));
  }
  function deleteFileButton(file) {
    const exported = file.source === 'export';
    const action = t(exported ? 'deleteExport' : 'putAway');
    return trashButton(action, () => {
      const confirm = trashButton(action, async () => {
        confirm.disabled = true;
        try {
          await post('/packfiles/trash', {source: file.source, id: file.id});
          closeDialog();
          say(t(exported ? 'exportDeleted' : 'putAwayDone'));
          await load();
          window.dispatchEvent(new CustomEvent('bothyInboxChanged'));
        } catch (err) {
          closeDialog();
          say(err.message, true);
        }
      });
      dialog(h('h2', {text: t('deleteFileTitle', {name: file.name})}),
        h('p', {text: t('deleteFileText')}), actions(btn(t('cancel'), closeDialog), confirm));
    });
  }

  function exportsSection(files) {
    const rows = files.map(file => h('div', {class: 'tpk-row', 'data-export': file.id},
      h('span', {class: 'tpk-row-main'}, h('strong', {text: file.name}),
        h('small', {text: words(size(file.size), file.added?.slice(0, 10))})),
      h('span', {class: 'tpk-row-buttons'},
        h('a', {class: 'cf-btn', href: file.download, download: file.name}, t('download')), deleteFileButton(file))));
    return h('section', {class: 'tpk-section', 'aria-labelledby': 'tpk-exports-title'},
      h('h3', {id: 'tpk-exports-title', text: t('exports')}), h('p', {class: 'tpk-note', text: t('exportsLead')}),
      rows.length ? h('div', {class: 'tpk-rows'}, rows) : h('p', {class: 'tpk-note', text: t('noExports')}));
  }

  function exportDialog(pack) {
    let mode = 'backup';
    const name = h('input', {type: 'text', maxlength: 120});
    const author = h('input', {type: 'text', maxlength: 120});
    const fields = h('div', {class: 'tpk-rows', hidden: true},
      h('label', {class: 'tpk-field'}, h('span', {text: t('sharedName')}), name, h('small', {text: t('sharedNameHint')})),
      h('label', {class: 'tpk-field'}, h('span', {text: t('sharedAuthor')}), author));
    const status = h('p', {class: 'tpk-note', role: 'status'});
    const go = btn(t('export'), async () => {
      if (mode === 'shareable' && !name.value.trim()) {
        name.reportValidity();
        name.focus();
        return;
      }
      go.disabled = true;
      status.className = 'tpk-note';
      status.textContent = t('exporting');
      try {
        const sharing = mode === 'shareable';
        const r = await post('/export', {pack: pack.id, scope: 'pack', mode, toFiles: true,
          ...(sharing ? {title: name.value.trim(), author: author.value.trim()} : {}),
          licence: sharing && !/^(CC|Public)/.test(pack.licence || '') ? 'CC BY-SA 4.0' : null});
        status.replaceChildren(t('exported', {name: r.name}), r.leftOut ? h('br') : '', r.leftOut ? t('leftOut', {n: r.leftOut}) : '', ' ',
          r.download ? h('a', {href: r.download, download: r.name}, t('download')) : '');
        window.dispatchEvent(new CustomEvent('bothyInboxChanged'));
        load();
      } catch (err) { status.className = 'tpk-error'; status.textContent = err.message; }
      go.disabled = false;
    }, true);
    dialog(h('h2', {text: t('exportTitle', {name: label(pack.title) || pack.id})}),
      radios('tpkExport', [{value: 'backup', label: t('backup'), hint: t('backupHint')}, {value: 'shareable', label: t('shareable'), hint: t('shareableHint')}],
        mode, (v) => { mode = v; fields.hidden = v !== 'shareable'; name.required = !fields.hidden; }),
      fields, status, actions(btn(t('close'), closeDialog), go));
  }
  function trashButton(text, onclick) {
    const button = btn(text, onclick);
    button.classList.add('tpk-pack-danger');
    return button;
  }

  function trashBlock(packs) {
    const de = lang() === 'de';
    const title = de ? 'Paket-Papierkorb' : 'Pack Trash';
    const restore = de ? 'Wiederherstellen' : 'Restore';
    const permanent = de ? 'Paket endgültig löschen' : 'Delete pack permanently';
    const rows = packs.map(pack => {
      const name = label(pack.title) || pack.id;
      const change = async (route, fields, message) => {
        try {
          await post('/packs/' + route, {trashId:pack.trashId, ...fields});
          say(message);
          await load();
        } catch (error) { say(error.message, true); }
      };
      return h('div', {class:'tpk-row'},
        h('span', {class:'tpk-row-main'}, h('span', {class:'tpk-title'}, h('strong', {text:name}), packKind(pack)),
          h('small', {text:words(pack.version ? t('versionOf', {v:pack.version}) : '', pack.removed?.slice(0,10))})),
        h('span', {class:'tpk-row-buttons'},
          btn(restore, async event => {
            event.currentTarget.disabled = true;
            await change('restore', {}, de ? 'Paket wiederhergestellt.' : 'Pack restored.');
          }),
          trashButton(permanent, () => {
            const confirm = trashButton(permanent, async () => {
              confirm.disabled = true;
              closeDialog();
              await change('delete', {confirmed:true}, de ? 'Paket endgültig gelöscht.' : 'Pack permanently deleted.');
            });
            dialog(h('h2', {text:de ? 'Paket endgültig löschen?' : 'Permanently delete this pack?'}),
              h('p', {text:de ? '„' + name + '“ und die Inhalte dieser Kopie können danach nicht wiederhergestellt werden. ZIP-Dateien und andere Pakete bleiben erhalten.' : '“' + name + '” and the content in this trashed copy cannot be restored. ZIP files and other packs stay available.'}),
              actions(btn(t('cancel'), closeDialog), confirm));
          })));
    });
    return h('details', {class:'tpk-how', open:state.trashOpen || null, ontoggle:event => {
      if (event.currentTarget.isConnected) state.trashOpen = event.currentTarget.open;
    }}, h('summary', {text:title + ' · ' + packs.length}),
      rows.length ? h('div', {class:'tpk-rows'}, rows) : h('p', {class:'tpk-note', text:de ? 'Der Papierkorb ist leer.' : 'Trash is empty.'}));
  }


  function removeDialog(pack) {
    const name = label(pack.title) || pack.id;
    dialog(h('h2', {text: t('removeTitle', {name})}), h('p', {text: t('removeText')}),
      actions(btn(t('cancel'), closeDialog), trashButton(t('remove'), async () => {
        closeDialog();
        try { await post('/packs/remove', {pack: pack.id}); say(t('removed')); await load(); } catch (err) { say(err.message, true); }
      }, true)));
  }
  const slugify = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  function newPackDialog() {
    let kind = 'knowledge';
    const name = h('input', {maxlength: 60, 'aria-label': t('packName')});
    const error = h('p', {class: 'tpk-error', hidden: true});
    const go = btn(t('create'), async () => {
      const title = name.value.trim();
      if (!title) { error.textContent = t('nameNeeded'); error.hidden = false; name.focus(); return; }
      go.disabled = true;
      const taken = new Set((state.data?.packs || []).map((p) => p.id));
      const base = slugify(title) || 'pack';
      let id = base;
      for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;  // the id is made from the name; you never type it
      try {
        await post('/packs/create', {id, title, kind});
        closeDialog();
        say(t('created', {name: title}));
        await load();
        const row = panel.querySelector(`[data-pack="${CSS.escape(id)}"]`);
        if (row) { row.classList.add('tpk-focus'); row.scrollIntoView({block: 'center'}); setTimeout(() => row.classList.remove('tpk-focus'), 2500); }
      } catch (err) { error.textContent = err.message; error.hidden = false; go.disabled = false; }
    }, true);
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
    dialog(h('h2', {text: t('newPack')}), h('p', {class: 'tpk-note', text: t('newPackLead')}),
      h('label', {class: 'tpk-field'}, h('span', {text: t('packName')}), name),
      h('div', {class: 'tpk-field'}, h('span', {text: t('packFor')})),
      radios('tpkKind', [{value: 'knowledge', label: t('forGuides'), hint: t('forGuidesHint')}, {value: 'medical', label: t('forProtocols'), hint: t('forProtocolsHint')}],
        kind, (v) => { kind = v; }), error, actions(btn(t('cancel'), closeDialog), go));
    setTimeout(() => name.focus(), 30);
  }
  function packRow(pack, broken) {
    return h('div', {class: 'tpk-row', 'data-pack': pack.id},
      h('span', {class: 'tpk-row-main'}, h('span', {class: 'tpk-title'}, h('strong', {text: label(pack.title) || pack.id}), packKind(pack)),
        h('small', {text: words(countOf(pack))}),
        h('small', {text: words(pack.community ? t('fromCommunity') : pack.readOnly ? t('builtIn') : pack.imported ? t('imported') : t('own'),
          Array.isArray(pack.authors) ? pack.authors.filter(author => typeof author === 'string').join(', ') : '', pack.version ? t('versionOf', {v: pack.version}) : '')}),
        broken ? h('small', {class: 'tpk-state', 'data-state': 'unreadable', text: t('broken', {error: broken})}) : null),
      h('span', {class: 'tpk-row-buttons'},
        h('a', {class: 'cf-btn transfer-compact', 'data-cd-ui-button': '', href: pack.kind === 'medical' ? '/medical/' : '/knowledge/'}, t('open')),
        pack.readOnly || pack.community ? btn(t('copy'), async (e) => {
          e.currentTarget.disabled = true;
          const taken = new Set((state.data?.packs || []).map((x) => x.id));
          let id = `${pack.id}-copy`;
          for (let n = 2; taken.has(id); n += 1) id = `${pack.id}-copy-${n}`;
          try { await post('/packs/copy', {pack: pack.id, newId: id, title: t('copyName', {name: label(pack.title) || pack.id})}); say(t('copied')); await load(); }
          catch (err) { say(err.message, true); }
        }) : null,
        btn(t('export'), () => exportDialog(pack)), trashButton(t('remove'), () => removeDialog(pack))));
  }
  async function checkCommunity(button) {
    button.disabled = true;
    button.textContent = t('checking');
    try { state.community = await get('/community'); } catch (err) { state.community = {reachable: false}; }
    render();
  }
  function communityBlock() {
    const c = state.community;
    if (!c || !c.reachable) {
      const check = btn(t('check'), e => checkCommunity(e.currentTarget));
      if (medical) check.setAttribute('data-medical-community-check', '');
      return h('div', {class: 'tpk-actions tpk-left'}, c ? h('p', {class:'tpk-note', text:t('offline')}) : null, check);
    }
    const rows = (c.packs || []).filter(showPack).map((e) => h('div', {class: 'tpk-row'},
      h('span', {class: 'tpk-row-main'}, h('span', {class: 'tpk-title'}, h('strong', {text: label(e.title) || e.id}), packKind(e)), h('small', {text: words(countOf(e), t('versionOf', {v: e.version}))}),
        e.description ? h('small', {text: label(e.description)}) : null),
      h('span', {class: 'tpk-row-buttons'}, e.state === 'new' || e.state === 'update'
        ? btn(e.state === 'update' ? t('communityUpdate', {v: e.version}) : t('communityNew'), async (ev) => {
          if (state.installing) return;
          state.installing = true;
          ev.currentTarget.disabled = true;
          say(t('busy'));
          try { await post('/community/install', {id: e.id}); state.community = null; say(t('installedDone', {name: label(e.title) || e.id})); await refreshMedical(); await load(); }
          catch (err) { say(err.message, true); }
          finally { state.installing = false; }
        }, true)
        : h('small', {class: 'tpk-note', text: e.state === 'taken' ? t('communityTaken') : t('communityHave')}))));
    return rows.length ? h('div', {class: 'tpk-rows'}, rows) : h('p', {class: 'tpk-note', text: t('communityEmpty')});
  }
  function render(locked = false) {
    const head = h('div', {class: 'transfer-section-head'}, h('div', {}, h('p', {class: 'cf-kicker', text: t('kicker')}), h('h2', {text: t('title')}),
      h('p', {text: t('lead')})), state.data ? btn(t('refresh'), () => load()) : null);
    const notice = state.notice ? h('p', {class: 'tpk-notice', role: 'status', 'data-bad': state.bad || null, text: state.notice}) : null;
    if (locked || !state.data) {
      panel.replaceChildren(...[medical ? null : head, notice, locked ? h('div', {class: 'tpk-locked'}, h('p', {text: t('locked')}), btn(t('unlock'), medical ? load : unlock, true)) : null].filter(Boolean));
      return;
    }
    const d = state.data;
    const broken = new Map(((d.build || {}).packs || []).filter((p) => !p.ok).map((p) => [p.id, p.error]));
    const files = [...(d.files || []).filter(f => showPack(f.pack)).map((f) => fileRow(f, t('inbox'))), ...(d.drives || []).flatMap((dr) => (dr.files || []).filter(f => showPack(f.pack)).map((f) => fileRow(f, dr.label)))];
    if (medical) {
      panel.replaceChildren(...[notice].filter(Boolean),
        h('section', {class:'tpk-section'}, h('h3', {text:t('community')}), communityBlock()),
        h('section', {class:'tpk-section'}, h('h3', {text:t('files')}),
          files.length ? h('div', {class:'tpk-rows'}, files) : h('p', {class:'tpk-note', text:t('noFiles')})));
      return;
    }
    panel.replaceChildren(...[head, notice].filter(Boolean),
      h('details', {class: 'tpk-how', open: !(d.packs || []).length || null}, h('summary', {text: t('howTitle')}),
        h('ol', {}, h('li', {text: t('how1')}), h('li', {text: t('how2')}), h('li', {text: t('how3')}))),
      h('section', {class: 'tpk-section'}, h('div', {class: 'tpk-section-head'}, h('h3', {text: t('yours')}), btn(t('newPack'), newPackDialog, true)),
        (d.packs || []).length ? h('div', {class: 'tpk-rows'}, d.packs.map((p) => packRow(p, broken.get(p.id)))) : h('p', {class: 'tpk-note', text: t('noPacks')})),
      trashBlock(d.trash || []),
      exportsSection(d.exports || []),
      h('section', {class: 'tpk-section'}, h('div', {class: 'tpk-section-head'}, h('h3', {text: t('addTitle')}),
        btn(t('uploadZip'), event => {
          const trigger = event.currentTarget;
          choosePackZip(trigger, async file => {
            say(t('uploadedZip'));
            await window.BothyPackManager.focusFile(file.id);
          }, (message, bad) => { if (bad) say(message, true); else trigger.textContent = message; });
        }, false, 'upload')), h('p', {class: 'tpk-note', text: t('filesLead')}),
        files.length ? h('div', {class: 'tpk-rows'}, files) : h('p', {class: 'tpk-note', text: t('noFiles')})),
      h('section', {class: 'tpk-section'}, h('h3', {text: t('community')}), h('p', {class: 'tpk-note', text: t('communityLead')}), communityBlock()));
  }

  if (medical) {
    document.querySelectorAll('[data-open-medical-packs]').forEach(button => button.addEventListener('click', () => {
      medicalDialog.showModal();
      load();
    }));
    medicalDialog.querySelector('[data-close-medical-packs]').addEventListener('click', () => medicalDialog.close());
  }
  window.BothyPackManager = {show: load, focusFile(id) {
    return load().then(() => {
      const row = panel.querySelector(`[data-file="${CSS.escape(id)}"]`);
      if (row) { row.classList.add('tpk-focus'); row.scrollIntoView({block: 'center'}); setTimeout(() => row.classList.remove('tpk-focus'), 2500); }
    });
  }};
  window.addEventListener('bothyLanguageChanged', () => { if (state.shown) render(!state.data); });
  render();
})();
