// BOTHY_KNOWLEDGE_EDITOR_V2: write and change Knowledge guides and Medical protocols in the device's packs.
// Talks to the editor service through the Settings gateway (/api/settings/gateway/knowledge-editor/...), so every
// change needs the Settings session; on the Bothy screen itself that session is automatic.
(() => {
  'use strict';
  const API = window.BothyProtectedAPI;
  const LANGS = ['en', 'de'];
  const STRUCT = window.KNOWLEDGE_HUB_STRUCTURE || {groups: [], categories: []};
  const OPEN_LICENCES = ['CC0', 'CC BY 4.0', 'CC BY-SA 4.0', 'Public domain'];
  const RISKS = ['normal', 'caution', 'high-consequence', 'critical'];
  const SEVERITIES = ['standard', 'urgent', 'critical', 'professional'];
  const MAX_PICTURE = 20 * 1024 * 1024;

  const T = {
    en: {
      kicker: 'KNOWLEDGE', title: 'Editor', gateTitle: 'Knowledge editor',
      gateLead: 'Enter the Settings PIN to write and change guides. On the Bothy screen itself this happens automatically.',
      pin: 'Settings PIN', unlock: 'Unlock', wrongPin: 'That PIN is not right.', sideLabel: 'Packs and guides',
      pack: 'Pack', newGuide: 'New guide', newProtocol: 'New protocol', newPack: 'New pack', find: 'Find a guide',
      guides: 'Guides', protocols: 'protocols', guidesCount: 'guides', noGuides: 'No guides in this pack yet.',
      noProtocols: 'No protocols in this pack yet.', noPacks: 'There are no packs yet. Start with a new pack.',
      noMatch: 'Nothing matches.', save: 'Save', saving: 'Saving…', history: 'History', delete: 'Delete',
      view: 'Open in Knowledge', viewMedical: 'Open in Medical', unsaved: 'Not saved', readOnly: 'This pack is built in and can’t be changed.',
      startTitle: 'Write a guide', startLead: 'Pick a guide on the left to change it, or start a new one. Everything you save appears in the Knowledge app straight away, and every earlier version is kept.',
      basics: 'Basics', basicsHint: 'Where the guide lives and what it is called.',
      shelf: 'Shelf', section: 'Section', guideId: 'Folder name', guideIdHint: 'lowercase letters, digits and hyphens',
      risk: 'Risk', titleF: 'Title', summary: 'Summary', outcome: 'Outcome', time: 'Time', level: 'Level',
      warning: 'Warning', warningHint: 'The one thing that can hurt someone.', warningTitle: 'Warning title', warningText: 'Warning text',
      figures: 'Pictures', figuresHint: 'Your own pictures or openly licensed ones.', addPicture: 'Add picture',
      alt: 'What the picture shows', legend: 'Labels', addLabel: 'Add label', licenceOf: 'Licence',
      privateOnly: 'Private only: this picture can’t go into a shareable pack.', tools: 'You need', addTool: 'Add item',
      steps: 'Steps', stepsHint: 'One action per step, with a short title.', stepTitle: 'Step title', stepBody: 'What to do', addStep: 'Add step',
      checks: 'Check', checksHint: 'How to tell it worked.', addCheck: 'Add check', mistakes: 'Common mistakes', addMistake: 'Add mistake',
      sources: 'Source notes', sourcesHint: 'The book or document this comes from.', source: 'Source', pages: 'Pages', note: 'Note',
      addSource: 'Add source note', further: 'Further reading', addFurther: 'Add reading', noSources: 'This pack lists no sources yet.',
      keywords: 'Search words', keywordsHint: 'Separated by commas.', keywordsBoth: 'Search words (both languages)',
      extra: 'This guide also has {n} parameters, commands or actions; they are kept as they are.',
      review: 'Review', reviewHint: 'Who checked this guide.', draft: 'Draft', ready: 'Ready for review', reviewed: 'Reviewed',
      reviewedBy: 'Reviewed by', reviewNote: 'Review note', missing: '{n} texts not in English yet', missing1: '1 text not in English yet',
      writingIn: 'You are writing the English texts. Choose DE at the top to write the German ones; texts still missing there are marked yellow.',
      saved: 'Saved. The Knowledge app is updated.', savedMedical: 'Saved. The Medical app is updated.',
      discard: 'You have changes that aren’t saved. Leave them?', leave: 'Leave', stay: 'Stay', cancel: 'Cancel',
      deleteTitle: 'Delete this guide?', deleteText: 'It disappears from the Knowledge app. You can bring it back from History.',
      deleteProtocol: 'Delete this protocol?', deleteProtocolText: 'It disappears from the Medical app.',
      deleted: 'Deleted. It is kept in History.', historyTitle: 'Earlier versions', historyEmpty: 'No earlier versions yet.',
      restore: 'Restore', restored: 'Restored.', deletedVersion: 'deleted', close: 'Close',
      pictureTitle: 'Add a picture', pictureFile: 'Picture (JPG, PNG, WebP or SVG)', author: 'Made by', origin: 'Where it comes from',
      licence: 'Licence', otherLicence: 'Other licence (private only)', licenceText: 'Licence name', upload: 'Add',
      pictureNeeds: 'Give the picture its maker, where it comes from and its licence.', tooBig: 'That picture is larger than 20 MB.',
      needId: 'Give the guide a title first; its folder name comes from it.', needShelf: 'Pick a shelf and a section first.',
      packTitle: 'New pack', packId: 'Pack id', packName: 'Name', packKind: 'Kind', knowledge: 'Knowledge guides', medical: 'Medical protocols',
      packLicence: 'Licence for its texts', create: 'Create', packMade: 'Pack created.',
      protocol: 'Protocol', icon: 'Short label', category: 'Category', severity: 'Severity', professional: 'For trained people only',
      red: 'Red flags', addRed: 'Add red flag', avoid: 'Avoid', addAvoid: 'Add item', protocolId: 'Protocol id',
      medicalReviewed: 'A protocol counts as medically reviewed only with the name of the qualified person who checked it.',
      notFound: 'Not found.', up: 'Move up', down: 'Move down', remove: 'Remove', locked: 'Locked. Enter the PIN again.',
      community: 'Community collection', communityLead: 'Guides and protocols shared by other Bothy users. Installed packs are read-only and can be updated here.',
      offline: 'Can’t reach the community collection right now (no internet?).', communityEmpty: 'The collection doesn’t offer any packs yet.',
      install: 'Install', update: 'Update to {version}', installedV: 'Installed', taken: 'Your own pack uses this id',
      installing: 'Installing…', communityDone: '{name} is installed.', yourFiles: 'Your pack files',
      communityPack: 'This pack comes from the community collection and is updated from there, so it can’t be changed here.',
      makeCopy: 'Make an editable copy', copyTitle: 'Make an editable copy', copyDone: 'Copy made. You can change it now.',
      export: 'Export', import: 'Import', removePack: 'Remove', duplicates: '{n} guides in two packs (the first pack’s shown)', packName: 'Name',
      exportTitle: 'Export a pack file', exportWhat: 'What', wholePack: 'The whole pack', thisShelf: 'This shelf: {name}',
      thisGuide: 'This guide: {name}', exportKind: 'Kind', backup: 'Backup', backupHint: 'Everything, as it is, for your own decks.',
      shareable: 'Shareable', shareableHint: 'Only pictures with an open licence, for passing on and the community collection.',
      textLicence: 'Licence for the texts', textLicenceHint: 'Only if you wrote the texts or may share them.',
      newId: 'Pack id in the file', where: 'Save to', toFiles: 'Files (download it from any device)', toDrive: 'USB stick',
      noDrive: 'No USB stick', exporting: 'Exporting… a large pack can take a minute.', exported: 'Pack file ready',
      download: 'Download', savedOn: 'Saved on {where}', inFiles: 'It is also in the Files app.',
      leftOut: '{n} pictures without an open licence were left out, with what showed them.', exportBtn: 'Export',
      importTitle: 'Import a pack file', importLead: 'Pack files in the Files app and on USB sticks. Add one from a phone or laptop in the Files app.',
      openFiles: 'Open Files', noPackFiles: 'No pack files found.', filesApp: 'Files app', checking: 'Checking the file…',
      packInfo: '{kind} · version {version} · {count} · pictures: {pics} ({open} openly licensed)',
      licenceTexts: 'Texts: {licence}', alreadyHere: 'This pack is already installed (version {version}).',
      replace: 'Replace it', replaceHint: 'The installed pack is kept aside, not deleted.', asCopy: 'Import as a copy',
      copyId: 'Id for the copy', importBtn: 'Import', imported: 'Pack imported.', notShareable: '{n} reasons it can’t be shared as it is',
      removeTitle: 'Remove this pack?', removeText: 'Its guides disappear from the Knowledge app. The pack is kept aside on the device, not deleted.',
      removed: 'Pack removed.', back: 'Back', guidesN: '{n} guides', protocolsN: '{n} protocols', guide1: '1 guide', protocol1: '1 protocol',
      helpTitle: 'How to write a guide',
      help: [
        'One task per guide. The title says what you do: “Boil water to make it safe”.',
        'Summary: one sentence on what and why. Outcome: what it looks like when it worked.',
        'Steps: one action each, starting with a short title. Give numbers, times and amounts.',
        'Warning: the one thing that can hurt someone, in plain words.',
        'Check and common mistakes: how to tell it worked, and what usually goes wrong.',
        'Pictures: only your own or openly licensed ones. Say who made each one, where it comes from, and its licence.',
        'Source notes: name the book and page you used, so others can check.',
        'Write both languages: choose EN or DE at the top. Texts still missing in that language are marked yellow, with the other language as a hint.',
        'Review: Draft while you write, Ready for review when done, Reviewed once someone else checked it (with their name).',
      ],
    },
    de: {
      kicker: 'WISSEN', title: 'Editor', gateTitle: 'Wissens-Editor',
      gateLead: 'Gib die Einstellungs-PIN ein, um Anleitungen zu schreiben und zu ändern. Am Bothy-Bildschirm selbst geht das automatisch.',
      pin: 'Einstellungs-PIN', unlock: 'Entsperren', wrongPin: 'Diese PIN stimmt nicht.', sideLabel: 'Pakete und Anleitungen',
      pack: 'Paket', newGuide: 'Neue Anleitung', newProtocol: 'Neues Protokoll', newPack: 'Neues Paket', find: 'Anleitung suchen',
      guides: 'Anleitungen', protocols: 'Protokolle', guidesCount: 'Anleitungen', noGuides: 'Dieses Paket hat noch keine Anleitungen.',
      noProtocols: 'Dieses Paket hat noch keine Protokolle.', noPacks: 'Noch keine Pakete. Beginne mit einem neuen Paket.',
      noMatch: 'Nichts gefunden.', save: 'Speichern', saving: 'Speichert …', history: 'Verlauf', delete: 'Löschen',
      view: 'In Wissen öffnen', viewMedical: 'In Medizin öffnen', unsaved: 'Nicht gespeichert', readOnly: 'Dieses Paket ist eingebaut und kann nicht geändert werden.',
      startTitle: 'Anleitung schreiben', startLead: 'Wähle links eine Anleitung zum Ändern oder beginne eine neue. Was du speicherst, erscheint sofort in der Wissens-App, und jede frühere Fassung bleibt erhalten.',
      basics: 'Grunddaten', basicsHint: 'Wo die Anleitung steht und wie sie heißt.',
      shelf: 'Regal', section: 'Abschnitt', guideId: 'Ordnername', guideIdHint: 'Kleinbuchstaben, Ziffern und Bindestriche',
      risk: 'Risiko', titleF: 'Titel', summary: 'Zusammenfassung', outcome: 'Ergebnis', time: 'Zeit', level: 'Stufe',
      warning: 'Warnung', warningHint: 'Das eine, was jemanden verletzen kann.', warningTitle: 'Titel der Warnung', warningText: 'Text der Warnung',
      figures: 'Bilder', figuresHint: 'Eigene Bilder oder frei lizenzierte.', addPicture: 'Bild hinzufügen',
      alt: 'Was das Bild zeigt', legend: 'Beschriftungen', addLabel: 'Beschriftung hinzufügen', licenceOf: 'Lizenz',
      privateOnly: 'Nur privat: Dieses Bild darf nicht in ein teilbares Paket.', tools: 'Du brauchst', addTool: 'Eintrag hinzufügen',
      steps: 'Schritte', stepsHint: 'Ein Handgriff pro Schritt, mit kurzem Titel.', stepTitle: 'Titel des Schritts', stepBody: 'Was zu tun ist', addStep: 'Schritt hinzufügen',
      checks: 'Prüfen', checksHint: 'Woran man erkennt, dass es geklappt hat.', addCheck: 'Prüfpunkt hinzufügen', mistakes: 'Häufige Fehler', addMistake: 'Fehler hinzufügen',
      sources: 'Quellenhinweise', sourcesHint: 'Das Buch oder Dokument, aus dem es stammt.', source: 'Quelle', pages: 'Seiten', note: 'Hinweis',
      addSource: 'Quellenhinweis hinzufügen', further: 'Weiterführend', addFurther: 'Lesetipp hinzufügen', noSources: 'Dieses Paket führt noch keine Quellen.',
      keywords: 'Suchwörter', keywordsHint: 'Durch Kommas getrennt.', keywordsBoth: 'Suchwörter (beide Sprachen)',
      extra: 'Diese Anleitung hat außerdem {n} Parameter, Befehle oder Aktionen; sie bleiben, wie sie sind.',
      review: 'Prüfung', reviewHint: 'Wer diese Anleitung geprüft hat.', draft: 'Entwurf', ready: 'Bereit zur Prüfung', reviewed: 'Geprüft',
      reviewedBy: 'Geprüft von', reviewNote: 'Prüfnotiz', missing: '{n} Texte noch nicht auf Deutsch', missing1: '1 Text noch nicht auf Deutsch',
      writingIn: 'Du schreibst die deutschen Texte. Wähle oben EN für die englischen; dort noch fehlende Texte sind gelb markiert.',
      saved: 'Gespeichert. Die Wissens-App ist aktualisiert.', savedMedical: 'Gespeichert. Die Medizin-App ist aktualisiert.',
      discard: 'Es gibt ungespeicherte Änderungen. Verwerfen?', leave: 'Verwerfen', stay: 'Bleiben', cancel: 'Abbrechen',
      deleteTitle: 'Diese Anleitung löschen?', deleteText: 'Sie verschwindet aus der Wissens-App. Im Verlauf kannst du sie zurückholen.',
      deleteProtocol: 'Dieses Protokoll löschen?', deleteProtocolText: 'Es verschwindet aus der Medizin-App.',
      deleted: 'Gelöscht. Im Verlauf bleibt es erhalten.', historyTitle: 'Frühere Fassungen', historyEmpty: 'Noch keine früheren Fassungen.',
      restore: 'Zurückholen', restored: 'Zurückgeholt.', deletedVersion: 'gelöscht', close: 'Schließen',
      pictureTitle: 'Bild hinzufügen', pictureFile: 'Bild (JPG, PNG, WebP oder SVG)', author: 'Erstellt von', origin: 'Herkunft',
      licence: 'Lizenz', otherLicence: 'Andere Lizenz (nur privat)', licenceText: 'Name der Lizenz', upload: 'Hinzufügen',
      pictureNeeds: 'Gib an, wer das Bild gemacht hat, woher es stammt und unter welcher Lizenz.', tooBig: 'Das Bild ist größer als 20 MB.',
      needId: 'Gib der Anleitung zuerst einen Titel; daraus entsteht ihr Ordnername.', needShelf: 'Wähle zuerst Regal und Abschnitt.',
      packTitle: 'Neues Paket', packId: 'Paket-ID', packName: 'Name', packKind: 'Art', knowledge: 'Wissens-Anleitungen', medical: 'Medizin-Protokolle',
      packLicence: 'Lizenz der Texte', create: 'Anlegen', packMade: 'Paket angelegt.',
      protocol: 'Protokoll', icon: 'Kurzzeichen', category: 'Kategorie', severity: 'Dringlichkeit', professional: 'Nur für Ausgebildete',
      red: 'Warnzeichen', addRed: 'Warnzeichen hinzufügen', avoid: 'Vermeiden', addAvoid: 'Eintrag hinzufügen', protocolId: 'Protokoll-ID',
      medicalReviewed: 'Ein Protokoll gilt nur dann als medizinisch geprüft, wenn die qualifizierte Person, die es geprüft hat, namentlich genannt ist.',
      notFound: 'Nicht gefunden.', up: 'Nach oben', down: 'Nach unten', remove: 'Entfernen', locked: 'Gesperrt. Gib die PIN erneut ein.',
      community: 'Community-Sammlung', communityLead: 'Anleitungen und Protokolle, die andere Bothy-Nutzer teilen. Installierte Pakete sind schreibgeschützt und lassen sich hier aktualisieren.',
      offline: 'Die Community-Sammlung ist gerade nicht erreichbar (kein Internet?).', communityEmpty: 'Die Sammlung bietet noch keine Pakete an.',
      install: 'Installieren', update: 'Auf {version} aktualisieren', installedV: 'Installiert', taken: 'Dein eigenes Paket hat diese ID',
      installing: 'Installiert …', communityDone: '{name} ist installiert.', yourFiles: 'Deine Paketdateien',
      communityPack: 'Dieses Paket stammt aus der Community-Sammlung und wird von dort aktualisiert, darum lässt es sich hier nicht ändern.',
      makeCopy: 'Bearbeitbare Kopie anlegen', copyTitle: 'Bearbeitbare Kopie anlegen', copyDone: 'Kopie angelegt. Du kannst sie jetzt ändern.',
      export: 'Exportieren', import: 'Importieren', removePack: 'Entfernen', duplicates: '{n} Anleitungen in zwei Paketen (die des ersten werden gezeigt)', packName: 'Name',
      exportTitle: 'Paketdatei exportieren', exportWhat: 'Was', wholePack: 'Das ganze Paket', thisShelf: 'Dieses Regal: {name}',
      thisGuide: 'Diese Anleitung: {name}', exportKind: 'Art', backup: 'Sicherung', backupHint: 'Alles, wie es ist, für deine eigenen Geräte.',
      shareable: 'Teilbar', shareableHint: 'Nur Bilder mit freier Lizenz, zum Weitergeben und für die Community-Sammlung.',
      textLicence: 'Lizenz der Texte', textLicenceHint: 'Nur wenn du die Texte geschrieben hast oder teilen darfst.',
      newId: 'Paket-ID in der Datei', where: 'Speichern in', toFiles: 'Dateien (von jedem Gerät herunterladen)', toDrive: 'USB-Stick',
      noDrive: 'Kein USB-Stick', exporting: 'Exportiert … ein großes Paket kann eine Minute dauern.', exported: 'Paketdatei bereit',
      download: 'Herunterladen', savedOn: 'Gespeichert auf {where}', inFiles: 'Sie liegt auch in der Dateien-App.',
      leftOut: '{n} Bilder ohne freie Lizenz wurden weggelassen, samt dem, was sie zeigte.', exportBtn: 'Exportieren',
      importTitle: 'Paketdatei importieren', importLead: 'Paketdateien in der Dateien-App und auf USB-Sticks. Vom Handy oder Laptop fügst du sie in der Dateien-App hinzu.',
      openFiles: 'Dateien öffnen', noPackFiles: 'Keine Paketdateien gefunden.', filesApp: 'Dateien-App', checking: 'Datei wird geprüft …',
      packInfo: '{kind} · Version {version} · {count} · Bilder: {pics} ({open} frei lizenziert)',
      licenceTexts: 'Texte: {licence}', alreadyHere: 'Dieses Paket ist schon installiert (Version {version}).',
      replace: 'Ersetzen', replaceHint: 'Das installierte Paket wird beiseitegelegt, nicht gelöscht.', asCopy: 'Als Kopie importieren',
      copyId: 'ID der Kopie', importBtn: 'Importieren', imported: 'Paket importiert.', notShareable: '{n} Gründe, warum es so nicht teilbar ist',
      removeTitle: 'Dieses Paket entfernen?', removeText: 'Seine Anleitungen verschwinden aus der Wissens-App. Das Paket wird auf dem Gerät beiseitegelegt, nicht gelöscht.',
      removed: 'Paket entfernt.', back: 'Zurück', guidesN: '{n} Anleitungen', protocolsN: '{n} Protokolle', guide1: '1 Anleitung', protocol1: '1 Protokoll',
      helpTitle: 'So schreibst du eine Anleitung',
      help: [
        'Eine Aufgabe pro Anleitung. Der Titel sagt, was man tut: „Wasser abkochen, damit es sicher ist“.',
        'Zusammenfassung: ein Satz zu Was und Warum. Ergebnis: woran man sieht, dass es geklappt hat.',
        'Schritte: je ein Handgriff, mit kurzem Titel. Nenne Zahlen, Zeiten und Mengen.',
        'Warnung: das eine, was jemanden verletzen kann, in einfachen Worten.',
        'Prüfen und häufige Fehler: woran man Erfolg erkennt und was meist schiefgeht.',
        'Bilder: nur eigene oder frei lizenzierte. Gib zu jedem an, wer es gemacht hat, woher es stammt und die Lizenz.',
        'Quellenhinweise: nenne Buch und Seite, damit andere es prüfen können.',
        'Schreibe beide Sprachen: oben EN oder DE wählen. In dieser Sprache noch fehlende Texte sind gelb markiert, mit der anderen Sprache als Hinweis.',
        'Prüfung: Entwurf beim Schreiben, Bereit zur Prüfung wenn fertig, Geprüft sobald jemand anderes es geprüft hat (mit Namen).',
      ],
    },
  };

  const $ = (sel) => document.querySelector(sel);
  const state = {packs: [], build: null, pack: null, cur: null, dirty: false, search: ''};
  const lang = () => String(localStorage.getItem('bothy.lang') || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
  const t = (key, vars) => {
    let text = (T[lang()] || T.en)[key] ?? T.en[key] ?? key;
    if (vars && typeof text === 'string') for (const [k, v] of Object.entries(vars)) text = text.replace(`{${k}}`, v);
    return text;
  };
  const label = (pair) => (pair && (pair[lang()] || pair.en || pair.de)) || '';
  const pretty = (id) => String(id || '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const slugify = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const pair = () => ({en: '', de: ''});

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

  const put = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));

  // Shelves and sections -----------------------------------------------------------------------------------------
  const shelves = new Map();
  const groups = [];
  for (const group of STRUCT.groups || []) {
    const cats = [];
    for (const cat of group.categories || []) {
      const full = typeof cat === 'string' ? (STRUCT.categories || []).find((c) => c.id === cat) : cat;
      if (full) { shelves.set(full.id, full); cats.push(full); }
    }
    groups.push({...group, categories: cats});
  }
  for (const cat of STRUCT.categories || []) if (!shelves.has(cat.id)) shelves.set(cat.id, cat);
  const shelfTitle = (id) => label(shelves.get(id)?.title) || pretty(id);
  function sectionsOf(cat) {
    const known = (shelves.get(cat)?.sections || []).map((s) => ({id: s.id, title: label(s.title)}));
    const extra = ((state.pack?.structure || {})[cat] || []).filter((id) => !known.some((s) => s.id === id));
    return known.concat(extra.map((id) => ({id, title: pretty(id)})));
  }

  // Server ------------------------------------------------------------------------------------------------------
  async function get(route, params) {
    const query = params ? '?' + new URLSearchParams(params).toString() : '';
    return guard(() => API.request('/knowledge-editor' + route + query, {method: 'GET'}));
  }
  async function post(route, body) {
    return guard(() => API.request('/knowledge-editor' + route, {method: 'POST', body: JSON.stringify(body || {})}));
  }
  async function guard(call) {
    try { return await call(); }
    catch (error) {
      if (error && (error.authenticationRequired || error.status === 401)) { showGate(t('locked')); }
      throw error;
    }
  }

  function toast(message, bad = false, link = null) {
    const box = $('#keToast');
    box.replaceChildren(message, link ? h('span', {}, ' ', h('a', {href: link.href}, link.text)) : '');
    box.toggleAttribute('data-bad', bad);
    box.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { box.hidden = true; }, bad ? 9000 : 5000);
  }
  const fail = (error) => toast(error?.message || String(error), true);

  // Dialogs -----------------------------------------------------------------------------------------------------
  function dialog(...content) {
    const dlg = $('#keDialog');
    put($('#keDialogCard'), ...content);
    if (!dlg.open) dlg.showModal();
    return dlg;
  }
  const closeDialog = () => { const dlg = $('#keDialog'); if (dlg.open) dlg.close(); };
  function ask(title, text, okLabel, cancelLabel = t('cancel')) {
    return new Promise((resolve) => {
      const done = (value) => { closeDialog(); resolve(value); };
      const dlg = dialog(h('h2', {text: title}), text ? h('p', {text}) : null,
        h('div', {class: 'ke-dialog-actions'},
          h('button', {class: 'cf-btn', type: 'button', onclick: () => done(false)}, cancelLabel),
          h('button', {class: 'cf-btn primary', type: 'button', onclick: () => done(true)}, okLabel)));
      dlg.addEventListener('cancel', () => resolve(false), {once: true});
    });
  }
  async function okToLeave() {
    return !state.dirty || ask(t('discard'), '', t('leave'), t('stay'));
  }

  // Sign-in -----------------------------------------------------------------------------------------------------
  function showGate(message) {
    $('#keMain').dataset.keState = 'locked';
    $('#keWorkbench').hidden = true;
    $('#keGate').hidden = false;
    const err = $('#keGateError');
    err.textContent = message || '';
    err.hidden = !message;
    setTimeout(() => $('#kePin').focus(), 50);
  }
  async function login(event) {
    event.preventDefault();
    const pin = $('#kePin').value;
    try {
      const response = await fetch('/api/settings/auth/login', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
        body: JSON.stringify({pin}),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(response.status === 401 ? t('wrongPin') : (data.error || `HTTP ${response.status}`));
      $('#kePin').value = '';
      API.invalidate();
      await start();
    } catch (error) {
      showGate(error.message);
    }
  }

  // Packs and the tree ------------------------------------------------------------------------------------------
  async function loadPacks() {
    const data = await get('/packs');
    state.packs = data.packs || [];
    state.build = data.build || null;
    const select = $('#kePack');
    select.replaceChildren(...state.packs.map((p) => h('option', {value: p.id},
      `${label(p.title) || p.id}${p.kind === 'medical' ? ' · ' + t('medical') : ''}`)));
    renderBuild();
  }
  function renderBuild() {
    const build = state.build;
    const el = $('#keBuild');
    if (!build) { el.textContent = ''; return; }
    const bad = (build.packs || []).filter((p) => !p.ok);
    el.toggleAttribute('data-bad', bad.length > 0);
    const dup = (build.duplicates || []).length;
    el.textContent = bad.length ? bad.map((p) => `${p.id}: ${p.error}`).join(' · ')
      : `${build.guides ?? 0} ${t('guidesCount')} · ${build.protocols ?? 0} ${t('protocols')}` + (dup ? ` · ${t('duplicates', {n: dup})}` : '');
    el.title = dup ? build.duplicates.slice(0, 30).map((d) => `${d.guide}: ${d.hidden} → ${d.shown}`).join(' · ') : '';
  }
  async function openPack(id) {
    if (!id) { state.pack = null; renderTree(); return; }
    $('#kePack').value = id;
    state.pack = await get('/pack', {id});
    $('#keNew').textContent = state.pack.kind === 'medical' ? t('newProtocol') : t('newGuide');
    renderTree();
  }
  function renderTree() {
    const tree = $('#keTree');
    const pack = state.pack;
    if (!pack) { tree.replaceChildren(h('p', {class: 'ke-empty', text: state.packs.length ? '' : t('noPacks')})); return; }
    const q = state.search.trim().toLowerCase();
    const cur = state.cur;
    const item = (text, review, onclick, current) => h('button', {class: 'ke-item', type: 'button', 'aria-current': current ? 'true' : 'false', onclick},
      h('span', {class: 'ke-dot', 'data-state': review?.state || 'draft', title: t(review?.state || 'draft')}), h('span', {text}));
    if (pack.kind === 'medical') {
      const list = (pack.protocols || []).filter((p) => !q || `${p.title} ${p.id}`.toLowerCase().includes(q));
      tree.replaceChildren(...(list.length ? list.map((p) => item(p.title || p.id, p.review,
        () => go(`#/protocol/${pack.pack}/${p.id}`), cur?.kind === 'protocol' && cur.id === p.id))
        : [h('p', {class: 'ke-empty', text: q ? t('noMatch') : t('noProtocols')})]));
      return;
    }
    const blocks = [];
    for (const [cat, info] of Object.entries(pack.categories || {})) {
      const guides = (info.guides || []).filter((g) => !q || `${label(g.title)} ${g.id}`.toLowerCase().includes(q));
      if (!guides.length) continue;
      const open = Boolean(q) || cur?.category === cat;
      blocks.push(h('details', {open},
        h('summary', {}, h('span', {text: shelfTitle(cat)}), h('span', {class: 'ke-count', text: guides.length})),
        guides.map((g) => item(label(g.title) || g.id, g.review, () => go(`#/guide/${pack.pack}/${cat}/${g.id}`),
          cur?.kind === 'guide' && cur.category === cat && cur.id === g.id))));
    }
    tree.replaceChildren(...(blocks.length ? blocks : [h('p', {class: 'ke-empty', text: q ? t('noMatch') : t('noGuides')})]));
  }

  // Shared form pieces ------------------------------------------------------------------------------------------
  function touch() {
    state.dirty = true;
    const dirty = $('#keDirty');
    if (dirty) dirty.hidden = false;
    updateMissing();
  }
  const otherLang = () => (lang() === 'de' ? 'en' : 'de');
  const needsText = (value) => !String(value[lang()] || '').trim() && Boolean(String(value[otherLang()] || '').trim());
  function markMissing(wrap, value) {
    const input = wrap.querySelector(':scope > .ke-field > :is(input, textarea)');
    if (input) input.toggleAttribute('data-missing', needsText(value));
  }
  function countFilled(value) {
    if (typeof value === 'string') return value.trim() ? 1 : 0;
    if (!value || typeof value !== 'object') return 0;
    return Object.values(value).reduce((n, v) => n + countFilled(v), 0);
  }
  function countMissing(value) {
    if (!value || typeof value !== 'object') return 0;
    if (!Array.isArray(value) && typeof value.en === 'string' && typeof value.de === 'string') {
      return needsText(value) ? 1 : 0;
    }
    return Object.values(value).reduce((n, v) => n + countMissing(v), 0);
  }
  function updateMissing() {
    const el = $('#keMissing');
    if (!el || !state.cur) return;
    const n = countMissing(state.cur.data);
    el.hidden = n === 0;
    el.textContent = n === 1 ? t('missing1') : t('missing', {n});
  }
  // One field per text, in the language chosen at the top (EN or DE); the other language's text, if any, shows as
  // a hint while this one is still empty. The guide keeps both languages.
  function pairField(name, obj, key, opts = {}) {
    if (!obj[key] || typeof obj[key] !== 'object') obj[key] = pair();
    const value = obj[key];
    const l = lang();
    const wrap = h('div', {class: 'ke-pair'});
    const input = h(opts.area ? 'textarea' : 'input', {value: value[l] || '', rows: opts.area ? 2 : null, disabled: state.cur?.readOnly,
      placeholder: value[otherLang()] || null,
      oninput: (e) => { value[l] = e.target.value; markMissing(wrap, value); touch(); if (opts.onInput) opts.onInput(l, e.target.value); }});
    wrap.append(h('label', {class: 'ke-field'}, name ? h('span', {text: name}) : null, input));
    markMissing(wrap, value);
    return wrap;
  }
  function field(name, control, hint) {
    return h('label', {class: 'ke-field'}, h('span', {text: name}), control, hint ? h('small', {text: hint}) : null);
  }
  function section(title, hint, ...body) {
    return h('section', {class: 'ke-section'}, h('header', {}, h('h3', {text: title}), hint ? h('p', {text: hint}) : null), ...body);
  }
  function listEditor(arr, renderItem, makeNew, addText) {
    const box = h('div', {class: 'ke-list'});
    const ro = state.cur?.readOnly;
    const tool = (text, title, disabled, onclick) => h('button', {class: 'ke-icon', type: 'button', title, 'aria-label': title, disabled: disabled || ro, onclick}, text);
    const draw = () => {
      box.replaceChildren(...arr.map((item, i) => h('div', {class: 'ke-row'},
        h('span', {class: 'ke-row-num', text: i + 1}),
        h('div', {class: 'ke-row-body'}, renderItem(item, i)),
        h('div', {class: 'ke-row-tools'},
          tool('↑', t('up'), i === 0, () => { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; touch(); draw(); }),
          tool('↓', t('down'), i === arr.length - 1, () => { [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; touch(); draw(); }),
          tool('✕', t('remove'), false, () => { arr.splice(i, 1); touch(); draw(); })))));
    };
    draw();
    return h('div', {}, box, ro || !addText ? null : h('button', {class: 'cf-btn ke-add', type: 'button', onclick: () => {
      arr.push(makeNew()); touch(); draw();
      const last = box.lastElementChild?.querySelector('input, textarea');
      if (last) last.focus();
    }}, addText));
  }
  const pairList = (arr, addText) => listEditor(arr, (item, i) => pairField('', arr, i), pair, addText);
  function reviewBlock(review, medical) {
    review.state = review.state || 'draft';
    const by = h('input', {value: review.by || '', disabled: state.cur.readOnly, oninput: (e) => { review.by = e.target.value; touch(); }});
    const note = h('input', {value: review.note || '', disabled: state.cur.readOnly, oninput: (e) => { review.note = e.target.value; touch(); }});
    const radios = h('div', {class: 'ke-review', role: 'radiogroup'}, ['draft', 'ready', 'reviewed'].map((s) =>
      h('label', {}, h('input', {type: 'radio', name: 'keReview', value: s, checked: review.state === s, disabled: state.cur.readOnly,
        onchange: () => { review.state = s; touch(); }}), t(s))));
    return section(t('review'), t('reviewHint'), radios,
      h('div', {class: 'ke-grid'}, field(t('reviewedBy'), by), field(t('reviewNote'), note)),
      medical ? h('p', {class: 'ke-note ke-warn-note', text: t('medicalReviewed')}) : null);
  }
  function helpBox(open) {
    return h('details', {class: 'ke-help', open}, h('summary', {text: t('helpTitle')}), h('ol', {}, t('help').map((x) => h('li', {text: x}))));
  }
  function topBar(title, actions) {
    return [h('div', {class: 'ke-bar'}, h('h2', {text: title}),
      h('span', {class: 'ke-dirty', id: 'keDirty', hidden: !state.dirty, text: t('unsaved')}),
      h('span', {class: 'ke-dirty', id: 'keMissing', hidden: true}), ...actions),
      h('p', {class: 'ke-note ke-lang-note', text: t('writingIn')})];
  }

  // Start screen ------------------------------------------------------------------------------------------------
  function renderStart() {
    state.cur = null;
    state.dirty = false;
    put($('#keEditor'), h('div', {class: 'ke-start'},
      h('p', {class: 'cf-kicker', text: t('kicker')}), h('h2', {text: t('startTitle')}), h('p', {class: 'ke-intro', text: t('startLead')}),
      helpBox(true)));
    renderTree();
  }

  // Guides ------------------------------------------------------------------------------------------------------
  function newGuide() {
    const first = state.cur?.category || Object.keys(state.pack?.categories || {})[0] || groups[0]?.categories[0]?.id || '';
    const keys = ['id', 'sectionId', 'title', 'summary', 'outcome', 'time', 'level', 'risk', 'figures', 'tools', 'warning', 'steps',
      'checks', 'mistakes', 'sourceRefs', 'externalRefs', 'keywords'];
    return {
      kind: 'guide', pack: state.pack.pack, category: first, id: '', folderId: '', isNew: true, autoId: true, originalKeys: keys,
      readOnly: Boolean(state.pack.meta?.readOnly),
      review: {state: 'draft'},
      data: {id: '', sectionId: sectionsOf(first)[0]?.id || '', title: pair(), summary: pair(), outcome: pair(), time: pair(), level: pair(),
        risk: 'normal', figures: [], tools: [], warning: {title: pair(), text: pair()}, steps: [], checks: [], mistakes: [],
        sourceRefs: [], externalRefs: [], keywords: {en: [], de: []}},
    };
  }
  async function openGuide(pack, cat, id) {
    const data = await get('/guide', {pack, category: cat, id});
    state.cur = {kind: 'guide', pack, category: cat, id, folderId: id, originalCategory: cat, isNew: false, originalKeys: Object.keys(data.guide),
      readOnly: Boolean(state.pack?.meta?.readOnly), review: data.review || {state: 'draft'}, data: data.guide};
    state.dirty = false;
    renderGuide();
  }
  function keywordsEditor(g) {
    const toText = (list) => (list || []).join(', ');
    const parse = (text) => text.split(',').map((x) => x.trim()).filter(Boolean);
    const kw = g.keywords;
    if (Array.isArray(kw) && kw.every((k) => typeof k === 'string')) {
      return field(t('keywordsBoth'), h('input', {value: toText(kw), disabled: state.cur.readOnly,
        oninput: (e) => { g.keywords = parse(e.target.value); touch(); }}), t('keywordsHint'));
    }
    const lists = Array.isArray(kw) ? {en: kw.map((k) => k.en), de: kw.map((k) => k.de)} : {en: kw?.en || [], de: kw?.de || []};
    const pairsForm = Array.isArray(kw);
    const text = {en: toText(lists.en), de: toText(lists.de)};
    const sync = () => {
      const en = parse(text.en), de = parse(text.de);
      g.keywords = pairsForm && en.length === de.length ? en.map((x, i) => ({en: x, de: de[i]})) : {en, de};
    };
    const wrap = pairField(t('keywords'), {v: text}, 'v', {onInput: sync});
    return h('div', {}, wrap, h('p', {class: 'ke-note', text: t('keywordsHint')}));
  }
  function refsEditor(arr, sources, withPages, addText) {
    const options = (selected) => {
      const list = sources.slice();
      if (selected && !list.some((s) => s.id === selected)) list.push({id: selected, title: null});
      return list.map((s) => h('option', {value: s.id, selected: s.id === selected}, label(s.title) || s.id));
    };
    if (!sources.length && !arr.length) return h('p', {class: 'ke-note', text: t('noSources')});
    return listEditor(arr, (ref) => {
      ref.note = ref.note || pair();
      return [h('div', {class: 'ke-grid'},
        field(t('source'), h('select', {disabled: state.cur.readOnly, onchange: (e) => { ref.sourceId = e.target.value; touch(); }}, options(ref.sourceId))),
        withPages ? field(t('pages'), h('input', {value: ref.pages ?? '', disabled: state.cur.readOnly,
          oninput: (e) => { ref.pages = e.target.value; touch(); }})) : null),
      pairField(t('note'), ref, 'note')];
    }, () => (withPages ? {sourceId: sources[0]?.id || '', pages: '', note: pair()} : {sourceId: sources[0]?.id || '', note: pair()}), addText);
  }
  function figureEditor(g) {
    const cur = state.cur;
    const box = h('div', {});
    const draw = () => box.replaceChildren(listEditor(g.figures, (fig) => {
      const lic = fig.licence || {};
      const licText = [lic.licence, lic.author, lic.source].filter(Boolean).join(' · ');
      const legendBox = fig.legend ? h('div', {}, h('p', {class: 'ke-note', text: t('legend')}), pairList(fig.legend, t('addLabel'))) : null;
      return h('div', {class: 'ke-figure'},
        h('div', {}, h('img', {src: fig.url || fig.src, alt: label(fig.alt), loading: 'lazy'}),
          h('p', {class: 'ke-licence', 'data-private': lic.licence && !OPEN_LICENCES.includes(lic.licence) ? '' : null,
            text: licText ? `${t('licenceOf')}: ${licText}` : fig.file})),
        h('div', {class: 'ke-row-body'}, pairField(t('alt'), fig, 'alt'),
          lic.licence && !OPEN_LICENCES.includes(lic.licence) ? h('p', {class: 'ke-note ke-warn-note', text: t('privateOnly')}) : null,
          legendBox || (cur.readOnly ? null : h('button', {class: 'cf-btn', type: 'button', onclick: () => { fig.legend = [pair()]; touch(); draw(); }}, t('addLabel')))));
    }, null, ''));
    draw();
    const add = cur.readOnly ? null : h('button', {class: 'cf-btn ke-add', type: 'button', onclick: () => pictureDialog(g, draw)}, t('addPicture'));
    return h('div', {class: 'ke-figures'}, box, add);
  }
  function renderGuide() {
    const cur = state.cur;
    const g = cur.data;
    const editor = $('#keEditor');
    const ro = cur.readOnly;
    const catSelect = h('select', {disabled: ro, onchange: (e) => {
      cur.category = e.target.value;
      g.sectionId = sectionsOf(cur.category)[0]?.id || '';
      touch(); renderGuide();
    }}, groups.map((gr) => h('optgroup', {label: label(gr.title)}, gr.categories.map((c) =>
      h('option', {value: c.id, selected: c.id === cur.category}, label(c.title))))));
    const secSelect = h('select', {disabled: ro, onchange: (e) => { g.sectionId = e.target.value; touch(); }},
      sectionsOf(cur.category).map((s) => h('option', {value: s.id, selected: s.id === g.sectionId}, s.title)));
    const idInput = h('input', {value: g.id, disabled: ro, pattern: '[a-z0-9][a-z0-9-]*', oninput: (e) => {
      g.id = e.target.value.trim(); cur.autoId = false; touch(); }});
    const riskValues = RISKS.includes(g.risk) || !g.risk ? RISKS : RISKS.concat([g.risk]);
    const riskSelect = h('select', {disabled: ro, onchange: (e) => { g.risk = e.target.value; touch(); }},
      riskValues.map((r) => h('option', {value: r, selected: r === (g.risk || 'normal')}, pretty(r))));
    const titleField = pairField(t('titleF'), g, 'title', {onInput: (l, value) => {
      if (cur.autoId && (l === 'en' || !g.title.en)) { g.id = slugify(value); idInput.value = g.id; }
      const head = editor.querySelector('.ke-bar h2'); if (head) head.textContent = label(g.title) || t('newGuide');
    }});
    const extras = ['parameters', 'commands', 'actions'].reduce((n, k) => n + (g[k]?.length || 0), 0);
    const viewHref = `/knowledge/#/guide/${cur.category}/${g.id}`;
    const actions = [
      cur.isNew ? null : h('a', {class: 'cf-btn', href: viewHref, target: '_self'}, t('view')),
      cur.isNew ? null : h('button', {class: 'cf-btn', type: 'button', onclick: () => historyDialog()}, t('history')),
      cur.isNew || ro ? null : h('button', {class: 'cf-btn', type: 'button', onclick: () => deleteGuide()}, t('delete')),
      ro ? null : h('button', {class: 'cf-btn primary', type: 'button', id: 'keSave', onclick: () => saveGuide()}, t('save')),
    ];
    for (const key of ['figures', 'tools', 'steps', 'checks', 'mistakes', 'sourceRefs', 'externalRefs']) if (!Array.isArray(g[key])) g[key] = g[key] || [];
    if (!g.warning) g.warning = {title: pair(), text: pair()};
    put(editor,
      topBar(label(g.title) || t('newGuide'), actions),
      ro ? readOnlyNote() : null,
      helpBox(cur.isNew),
      section(t('basics'), t('basicsHint'),
        h('div', {class: 'ke-grid'}, field(t('shelf'), catSelect), field(t('section'), secSelect),
          field(t('guideId'), idInput, t('guideIdHint')), field(t('risk'), riskSelect)),
        titleField, pairField(t('summary'), g, 'summary', {area: true}), pairField(t('outcome'), g, 'outcome', {area: true}),
        pairField(t('time'), g, 'time'), pairField(t('level'), g, 'level')),
      section(t('warning'), t('warningHint'), pairField(t('warningTitle'), g.warning, 'title'), pairField(t('warningText'), g.warning, 'text', {area: true})),
      section(t('figures'), t('figuresHint'), figureEditor(g)),
      section(t('tools'), '', pairList(g.tools, t('addTool'))),
      section(t('steps'), t('stepsHint'), listEditor(g.steps, (step) => [pairField(t('stepTitle'), step, 'title'), pairField(t('stepBody'), step, 'body', {area: true})],
        () => ({title: pair(), body: pair()}), t('addStep'))),
      section(t('checks'), t('checksHint'), pairList(g.checks, t('addCheck'))),
      section(t('mistakes'), '', pairList(g.mistakes, t('addMistake'))),
      section(t('sources'), t('sourcesHint'), refsEditor(g.sourceRefs, state.pack?.sources || [], true, t('addSource'))),
      section(t('further'), '', refsEditor(g.externalRefs, state.pack?.verificationSources || [], false, t('addFurther'))),
      section(t('keywords'), '', keywordsEditor(g), extras ? h('p', {class: 'ke-note', text: t('extra', {n: extras})}) : null),
      reviewBlock(cur.review, false));
    updateMissing();
    renderTree();
  }
  function cleanGuide(g) {
    const out = clone(g);
    const filled = (p) => p && LANGS.some((l) => String(p[l] || '').trim());
    for (const key of ['tools', 'checks', 'mistakes']) if (out[key]) out[key] = out[key].filter(filled);
    if (out.steps) out.steps = out.steps.filter((s) => filled(s.title) || filled(s.body));
    for (const fig of out.figures || []) {
      delete fig.url;
      if (fig.legend) fig.legend = fig.legend.filter(filled);
      if (fig.legend && !fig.legend.length) delete fig.legend;
    }
    // Fields the form shows but the guide didn't have stay out when they're still empty, so files change only
    // where something was written.
    const empty = (v) => (Array.isArray(v) && !v.length) || (v && typeof v === 'object' && !Array.isArray(v) && countFilled(v) === 0);
    for (const key of Object.keys(out)) if (!(state.cur.originalKeys || []).includes(key) && empty(out[key])) delete out[key];
    return out;
  }
  async function saveGuide() {
    const cur = state.cur;
    const g = cur.data;
    if (!g.id || !/^[a-z0-9][a-z0-9-]*$/.test(g.id)) { toast(t('needId'), true); return; }
    if (!cur.category || !g.sectionId) { toast(t('needShelf'), true); return; }
    const button = $('#keSave');
    if (button) { button.disabled = true; button.textContent = t('saving'); }
    try {
      if (!cur.isNew && cur.originalCategory && cur.originalCategory !== cur.category) {
        await post('/guide/move', {pack: cur.pack, category: cur.originalCategory, id: cur.folderId, toCategory: cur.category, toSection: g.sectionId});
        cur.originalCategory = cur.category;
      }
      const result = await post('/guide/save', {pack: cur.pack, category: cur.category, guide: cleanGuide(g),
        originalId: cur.folderId || g.id, review: cur.review});
      state.build = result.build || state.build;
      renderBuild();
      state.dirty = false;
      state.pack = await get('/pack', {id: cur.pack});
      toast(t('saved'), false, {href: `/knowledge/#/guide/${cur.category}/${g.id}`, text: t('view')});
      history.replaceState(null, '', `#/guide/${cur.pack}/${cur.category}/${g.id}`);
      await openGuide(cur.pack, cur.category, g.id);
    } catch (error) {
      fail(error);
      if (button) { button.disabled = false; button.textContent = t('save'); }
    }
  }
  async function deleteGuide() {
    const cur = state.cur;
    if (!await ask(t('deleteTitle'), t('deleteText'), t('delete'))) return;
    try {
      const result = await post('/guide/delete', {pack: cur.pack, category: cur.originalCategory || cur.category, id: cur.folderId});
      state.build = result.build || state.build;
      renderBuild();
      state.pack = await get('/pack', {id: cur.pack});
      toast(t('deleted'));
      state.dirty = false;
      go(`#/pack/${cur.pack}`);
    } catch (error) { fail(error); }
  }
  async function historyDialog() {
    const cur = state.cur;
    const isProtocol = cur.kind === 'protocol';
    let versions = [];
    try {
      versions = isProtocol ? [] : (await get('/history', {pack: cur.pack, category: cur.originalCategory || cur.category, id: cur.folderId})).versions || [];
    } catch (error) { fail(error); return; }
    const when = (v) => {
      const m = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})/);
      return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])).toLocaleString(lang() === 'de' ? 'de-DE' : 'en-GB') : v;
    };
    dialog(h('h2', {text: t('historyTitle')}),
      versions.length ? h('div', {class: 'ke-versions'}, versions.map((v) => h('div', {},
        h('span', {}, h('strong', {text: when(v.version)}), ' ', v.title || '', v.deleted ? ` (${t('deletedVersion')})` : ''),
        cur.readOnly ? null : h('button', {class: 'cf-btn', type: 'button', onclick: async () => {
          closeDialog();
          if (!await okToLeave()) return;
          try {
            const result = await post('/history/restore', {pack: cur.pack, category: cur.originalCategory || cur.category, id: cur.folderId, version: v.version});
            state.build = result.build || state.build;
            renderBuild();
            state.pack = await get('/pack', {id: cur.pack});
            toast(t('restored'));
            await openGuide(cur.pack, cur.originalCategory || cur.category, cur.folderId);
          } catch (error) { fail(error); }
        }}, t('restore'))))) : h('p', {text: t('historyEmpty')}),
      h('div', {class: 'ke-dialog-actions'}, h('button', {class: 'cf-btn', type: 'button', onclick: closeDialog}, t('close'))));
  }
  function pictureDialog(g, redraw) {
    const cur = state.cur;
    if (!g.id) { toast(t('needId'), true); return; }
    const file = h('input', {type: 'file', accept: 'image/jpeg,image/png,image/webp,image/svg+xml'});
    const author = h('input', {});
    const origin = h('input', {});
    const other = h('input', {hidden: true, placeholder: t('licenceText')});
    const licence = h('select', {onchange: () => { other.hidden = licence.value !== 'other'; }},
      OPEN_LICENCES.map((l) => h('option', {value: l, selected: l === 'CC BY-SA 4.0'}, l)), h('option', {value: 'other'}, t('otherLicence')));
    const error = h('p', {class: 'ke-problems', hidden: true});
    const go_ = h('button', {class: 'cf-btn primary', type: 'button', onclick: async () => {
      const picked = file.files[0];
      const lic = licence.value === 'other' ? other.value.trim() : licence.value;
      const show = (text) => { error.textContent = text; error.hidden = false; };
      if (!picked || !author.value.trim() || !origin.value.trim() || !lic) return show(t('pictureNeeds'));
      if (picked.size > MAX_PICTURE) return show(t('tooBig'));
      go_.disabled = true;
      try {
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '');
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(picked);
        });
        const folder = cur.folderId || g.id;
        const result = await post('/image/upload', {pack: cur.pack, category: cur.originalCategory || cur.category, guide: folder,
          name: picked.name, data, author: author.value, source: origin.value, licence: lic});
        if (!cur.folderId) cur.folderId = folder;
        g.figures.push({src: result.url, alt: pair(), kind: 'original-diagram', file: result.file, url: result.url,
          licence: {licence: lic, author: author.value, source: origin.value}});
        touch();
        closeDialog();
        redraw();
      } catch (err) { show(err.message || String(err)); go_.disabled = false; }
    }}, t('upload'));
    dialog(h('h2', {text: t('pictureTitle')}), field(t('pictureFile'), file), field(t('author'), author), field(t('origin'), origin),
      field(t('licence'), licence), other, h('p', {class: 'ke-note', text: t('pictureNeeds')}), error,
      h('div', {class: 'ke-dialog-actions'}, h('button', {class: 'cf-btn', type: 'button', onclick: closeDialog}, t('cancel')), go_));
  }

  // Medical protocols -------------------------------------------------------------------------------------------
  const toRows = (lists) => Array.from({length: Math.max(lists?.en?.length || 0, lists?.de?.length || 0)},
    (_, i) => ({en: lists.en?.[i] || '', de: lists.de?.[i] || ''}));
  function fromRows(rows) {
    const kept = rows.filter((r) => LANGS.some((l) => String(r[l] || '').trim()));
    return {en: kept.map((r) => r.en), de: kept.map((r) => r.de)};
  }
  function newProtocol() {
    return {kind: 'protocol', pack: state.pack.pack, id: '', isNew: true, autoId: true, readOnly: Boolean(state.pack.meta?.readOnly),
      review: {state: 'draft'}, rows: {red: [], steps: [], avoid: []},
      data: {id: '', icon: '', category: '', severity: 'standard', professional: false, title: pair(), summary: pair(),
        red: {en: [], de: []}, steps: {en: [], de: []}, avoid: {en: [], de: []}, sources: [], visuals: []}};
  }
  async function openProtocol(pack, id) {
    const data = await get('/protocol', {pack, id});
    const p = data.protocol;
    state.cur = {kind: 'protocol', pack, id, isNew: false, readOnly: Boolean(state.pack?.meta?.readOnly),
      review: data.review || {state: 'draft'}, data: p, rows: {red: toRows(p.red), steps: toRows(p.steps), avoid: toRows(p.avoid)}};
    state.dirty = false;
    renderProtocol();
  }
  function renderProtocol() {
    const cur = state.cur;
    const p = cur.data;
    const ro = cur.readOnly;
    const text = (key) => h('input', {value: p[key] ?? '', disabled: ro, oninput: (e) => { p[key] = e.target.value; touch(); }});
    const idInput = h('input', {value: p.id, disabled: ro || !cur.isNew, oninput: (e) => { p.id = e.target.value.trim(); cur.autoId = false; touch(); }});
    const sev = h('input', {value: p.severity || '', list: 'keSeverities', disabled: ro, oninput: (e) => { p.severity = e.target.value; touch(); }});
    const prof = h('label', {class: 'ke-review'}, h('label', {}, h('input', {type: 'checkbox', checked: p.professional, disabled: ro,
      onchange: (e) => { p.professional = e.target.checked; touch(); }}), t('professional')));
    const actions = [
      cur.isNew ? null : h('a', {class: 'cf-btn', href: '/medical/'}, t('viewMedical')),
      cur.isNew || ro ? null : h('button', {class: 'cf-btn', type: 'button', onclick: () => deleteProtocol()}, t('delete')),
      ro ? null : h('button', {class: 'cf-btn primary', type: 'button', id: 'keSave', onclick: () => saveProtocol()}, t('save')),
    ];
    put($('#keEditor'), 
      topBar(label(p.title) || t('newProtocol'), actions),
      ro ? readOnlyNote() : null,
      h('datalist', {id: 'keSeverities'}, SEVERITIES.map((s) => h('option', {value: s}))),
      section(t('basics'), '',
        h('div', {class: 'ke-grid'}, field(t('protocolId'), idInput, t('guideIdHint')), field(t('icon'), text('icon')),
          field(t('category'), text('category')), field(t('severity'), sev)), prof,
        pairField(t('titleF'), p, 'title', {onInput: (l, value) => { if (cur.autoId && cur.isNew && (l === 'en' || !p.title.en)) { p.id = slugify(value); idInput.value = p.id; } }}),
        pairField(t('summary'), p, 'summary', {area: true})),
      section(t('red'), '', pairList(cur.rows.red, t('addRed'))),
      section(t('steps'), '', pairList(cur.rows.steps, t('addStep'))),
      section(t('avoid'), '', pairList(cur.rows.avoid, t('addAvoid'))),
      reviewBlock(cur.review, true));
    updateMissing();
    renderTree();
  }
  async function saveProtocol() {
    const cur = state.cur;
    const p = clone(cur.data);
    if (!p.id || !/^[a-z0-9][a-z0-9-]*$/.test(p.id)) { toast(t('needId'), true); return; }
    for (const key of ['red', 'steps', 'avoid']) p[key] = fromRows(cur.rows[key]);
    try {
      const result = await post('/protocol/save', {pack: cur.pack, protocol: p, review: cur.review});
      state.build = result.build || state.build;
      renderBuild();
      state.dirty = false;
      state.pack = await get('/pack', {id: cur.pack});
      toast(t('savedMedical'), false, {href: '/medical/', text: t('viewMedical')});
      history.replaceState(null, '', `#/protocol/${cur.pack}/${p.id}`);
      await openProtocol(cur.pack, p.id);
    } catch (error) { fail(error); }
  }
  async function deleteProtocol() {
    const cur = state.cur;
    if (!await ask(t('deleteProtocol'), t('deleteProtocolText'), t('delete'))) return;
    try {
      const result = await post('/protocol/delete', {pack: cur.pack, id: cur.id});
      state.build = result.build || state.build;
      renderBuild();
      state.pack = await get('/pack', {id: cur.pack});
      state.dirty = false;
      toast(t('deleted'));
      go(`#/pack/${cur.pack}`);
    } catch (error) { fail(error); }
  }

  // New pack ----------------------------------------------------------------------------------------------------
  function packDialog() {
    const name = h('input', {});
    const id = h('input', {pattern: '[a-z0-9][a-z0-9-]*'});
    let auto = true;
    name.addEventListener('input', () => { if (auto) id.value = slugify(name.value); });
    id.addEventListener('input', () => { auto = false; });
    const kind = h('select', {}, h('option', {value: 'knowledge'}, t('knowledge')), h('option', {value: 'medical'}, t('medical')));
    const licence = h('select', {}, OPEN_LICENCES.concat(['private']).map((l) => h('option', {value: l, selected: l === 'CC BY-SA 4.0'}, l)));
    const author = h('input', {});
    const error = h('p', {class: 'ke-problems', hidden: true});
    dialog(h('h2', {text: t('packTitle')}), field(t('packName'), name), field(t('packId'), id, t('guideIdHint')), field(t('packKind'), kind),
      field(t('packLicence'), licence), field(t('author'), author), error,
      h('div', {class: 'ke-dialog-actions'}, h('button', {class: 'cf-btn', type: 'button', onclick: closeDialog}, t('cancel')),
        h('button', {class: 'cf-btn primary', type: 'button', onclick: async () => {
          try {
            await post('/packs/create', {id: id.value, title: name.value, kind: kind.value, licence: licence.value, author: author.value});
            closeDialog();
            await loadPacks();
            toast(t('packMade'));
            go(`#/pack/${id.value}`);
          } catch (err) { error.textContent = err.message; error.hidden = false; }
        }}, t('create'))));
  }

  // Pack files: export, import, remove ---------------------------------------------------------------------------
  const sizeText = (bytes) => bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round((bytes || 0) / 1e3))} kB`;
  function radio(name, options, selected, onchange) {
    return h('div', {class: 'ke-choice'}, options.map((o) => h('label', {},
      h('input', {type: 'radio', name, value: o.value, checked: o.value === selected, onchange: () => onchange(o.value)}),
      h('span', {}, h('strong', {text: o.label}), o.hint ? h('small', {text: o.hint}) : null))));
  }
  function countText(summary) {
    const n = (summary.kind === 'medical' ? summary.protocols : summary.guides) ?? 0;
    if (n === 1) return summary.kind === 'medical' ? t('protocol1') : t('guide1');
    return summary.kind === 'medical' ? t('protocolsN', {n}) : t('guidesN', {n});
  }
  async function exportDialog() {
    const pack = state.pack;
    if (!pack) return;
    const cur = state.cur;
    let drives = [];
    try { drives = ((await get('/files')).drives || []).filter((d) => d.writable); } catch (_) { /* no sticks */ }
    const opt = {scope: 'pack', mode: 'backup', licence: OPEN_LICENCES.includes(pack.meta?.licence) ? '' : 'CC BY-SA 4.0'};
    const scopes = [{value: 'pack', label: t('wholePack')}];
    if (pack.kind !== 'medical' && cur?.kind === 'guide' && !cur.isNew) {
      scopes.push({value: 'category', label: t('thisShelf', {name: shelfTitle(cur.category)})});
      scopes.push({value: 'guide', label: t('thisGuide', {name: label(cur.data.title) || cur.id})});
    }
    const idInput = h('input', {value: pack.pack, pattern: '[a-z0-9][a-z0-9-]*'});
    const packTitle = label(pack.meta?.title) || pack.pack;
    const titleInput = h('input', {value: packTitle});
    const suggestId = () => {
      idInput.value = opt.scope === 'category' ? `${pack.pack}-${cur.category}` : opt.scope === 'guide' ? cur.folderId : pack.pack;
      titleInput.value = opt.scope === 'category' ? `${packTitle} · ${shelfTitle(cur.category)}`
        : opt.scope === 'guide' ? (label(cur.data.title) || cur.id) : packTitle;
    };
    const licenceBox = h('div', {hidden: true}, field(t('textLicence'), h('select', {onchange: (e) => { opt.licence = e.target.value; }},
      OPEN_LICENCES.slice(0, 3).map((l) => h('option', {value: l, selected: l === 'CC BY-SA 4.0'}, l))), t('textLicenceHint')));
    const showLicence = () => { licenceBox.hidden = !(opt.mode === 'shareable' && !OPEN_LICENCES.includes(pack.meta?.licence)); };
    const toFiles = h('input', {type: 'checkbox', checked: true});
    const driveSelect = h('select', {}, h('option', {value: ''}, t('noDrive')), drives.map((d) => h('option', {value: d.id}, d.label)));
    const status = h('p', {class: 'ke-note', hidden: true});
    const result = h('div', {class: 'ke-result'});
    const go = h('button', {class: 'cf-btn primary', type: 'button', onclick: async () => {
      go.disabled = true;
      status.textContent = t('exporting');
      status.hidden = false;
      result.replaceChildren();
      try {
        const body = {pack: pack.pack, scope: opt.scope, mode: opt.mode, id: idInput.value.trim(), toFiles: toFiles.checked,
          drive: driveSelect.value || null, licence: licenceBox.hidden ? null : opt.licence, title: titleInput.value.trim()};
        if (opt.scope !== 'pack') { body.category = cur.originalCategory || cur.category; body.guide = cur.folderId; }
        const r = await post('/export', body);
        status.hidden = true;
        put(result, h('h3', {text: t('exported')}),
          h('p', {}, h('strong', {text: r.name}), ` · ${sizeText(r.size)} · ${countText(r.summary)} · ${t('figures')}: ${r.summary.pictures}`),
          r.leftOut ? h('p', {class: 'ke-note ke-warn-note', text: t('leftOut', {n: r.leftOut})}) : null,
          r.download ? h('p', {}, h('a', {class: 'cf-btn primary', href: r.download, download: r.name}, t('download')), ' ', h('span', {class: 'ke-note', text: t('inFiles')})) : null,
          r.drive ? h('p', {class: 'ke-note', text: t('savedOn', {where: r.drive})}) : null);
        result.scrollIntoView({block: 'nearest'});
      } catch (error) {
        status.textContent = error.message;
        status.className = 'ke-problems';
      }
      go.disabled = false;
    }}, t('exportBtn'));
    dialog(h('h2', {text: t('exportTitle')}),
      field(t('exportWhat'), radio('keScope', scopes, opt.scope, (v) => { opt.scope = v; suggestId(); })),
      field(t('exportKind'), radio('keKind', [{value: 'backup', label: t('backup'), hint: t('backupHint')},
        {value: 'shareable', label: t('shareable'), hint: t('shareableHint')}], opt.mode, (v) => { opt.mode = v; showLicence(); })),
      licenceBox, field(t('packName'), titleInput), field(t('newId'), idInput, t('guideIdHint')),
      field(t('where'), h('div', {class: 'ke-choice'}, h('label', {}, toFiles, h('span', {text: t('toFiles')})),
        drives.length ? h('label', {}, h('span', {text: t('toDrive')}), driveSelect) : null)),
      status, result,
      h('div', {class: 'ke-dialog-actions'}, h('button', {class: 'cf-btn', type: 'button', onclick: closeDialog}, t('close')), go));
  }
  function communityBlock(data) {
    if (!data.reachable) return [h('h3', {text: t('community')}), h('p', {class: 'ke-note', text: t('offline')})];
    const rows = (data.packs || []).map((e) => {
      const button = e.state === 'new' || e.state === 'update'
        ? h('button', {class: 'cf-btn primary', type: 'button', onclick: async (ev) => {
            const b = ev.currentTarget;
            b.disabled = true;
            b.textContent = t('installing');
            try {
              const r = await post('/community/install', {id: e.id});
              state.build = r.build || state.build;
              closeDialog();
              await loadPacks();
              toast(t('communityDone', {name: label(e.title) || e.id}));
              state.dirty = false;
              location.hash = `#/pack/${r.installed}`;
            } catch (err) { fail(err); b.disabled = false; b.textContent = e.state === 'update' ? t('update', {version: e.version}) : t('install'); }
          }}, e.state === 'update' ? t('update', {version: e.version}) : t('install'))
        : h('span', {class: 'ke-note', text: e.state === 'taken' ? t('taken') : `${t('installedV')} · ${e.installedVersion}`});
      return h('div', {}, h('span', {}, h('strong', {text: label(e.title) || e.id}),
        ` · ${countText(e)} · ${e.version} · ${sizeText(e.size)}`, h('br'), h('small', {class: 'ke-note', text: label(e.description)})), button);
    });
    return [h('h3', {text: t('community')}), h('p', {class: 'ke-note', text: t('communityLead')}),
      rows.length ? h('div', {class: 'ke-versions'}, rows) : h('p', {class: 'ke-note', text: t('communityEmpty')})];
  }
  async function copyDialog() {
    const pack = state.pack;
    const name = h('input', {value: `${label(pack.meta?.title) || pack.pack} (copy)`});
    const id = h('input', {value: `${pack.pack}-mine`, pattern: '[a-z0-9][a-z0-9-]*'});
    const error = h('p', {class: 'ke-problems', hidden: true});
    dialog(h('h2', {text: t('copyTitle')}), field(t('packName'), name), field(t('packId'), id, t('guideIdHint')), error,
      h('div', {class: 'ke-dialog-actions'}, h('button', {class: 'cf-btn', type: 'button', onclick: closeDialog}, t('cancel')),
        h('button', {class: 'cf-btn primary', type: 'button', onclick: async () => {
          try {
            const r = await post('/packs/copy', {pack: pack.pack, newId: id.value.trim(), title: name.value.trim()});
            state.build = r.build || state.build;
            closeDialog();
            await loadPacks();
            toast(t('copyDone'));
            location.hash = `#/pack/${r.pack}`;
          } catch (err) { error.textContent = err.message; error.hidden = false; }
        }}, t('create'))));
  }
  function readOnlyNote() {
    if (!state.pack?.meta?.readOnly) return h('p', {class: 'ke-note ke-warn-note', text: t('readOnly')});
    return h('p', {class: 'ke-note ke-warn-note'}, (state.pack.meta.origin ? t('communityPack') : t('readOnly')) + ' ',
      h('button', {class: 'cf-btn', type: 'button', onclick: copyDialog}, t('makeCopy')));
  }
  async function importDialog() {
    let sources;
    try { sources = await get('/files'); } catch (error) { fail(error); return; }
    let community = {reachable: false};
    try { community = await get('/community'); } catch (_) { /* shown as offline */ }
    const rows = [];
    const row = (file, where) => h('div', {}, h('span', {}, h('strong', {text: file.name}), ` · ${where} · ${sizeText(file.size)}`),
      h('button', {class: 'cf-btn', type: 'button', onclick: () => inspectFile(file)}, t('importBtn')));
    for (const f of sources.files || []) rows.push(row(f, t('filesApp')));
    for (const d of sources.drives || []) for (const f of d.files || []) rows.push(row(f, d.label));
    dialog(h('h2', {text: t('importTitle')}), ...communityBlock(community), h('h3', {text: t('yourFiles')}),
      h('p', {class: 'ke-note', text: t('importLead')}),
      rows.length ? h('div', {class: 'ke-versions'}, rows) : h('p', {text: t('noPackFiles')}),
      h('div', {class: 'ke-dialog-actions'}, h('a', {class: 'cf-btn', href: '/transfer/'}, t('openFiles')),
        h('button', {class: 'cf-btn', type: 'button', onclick: closeDialog}, t('close'))));
  }
  async function inspectFile(file) {
    dialog(h('h2', {text: t('importTitle')}), h('p', {class: 'ke-note', text: t('checking')}));
    let info;
    try { info = await post('/import/inspect', file); }
    catch (error) {
      dialog(h('h2', {text: t('importTitle')}), h('p', {class: 'ke-problems', text: error.message}),
        h('div', {class: 'ke-dialog-actions'}, h('button', {class: 'cf-btn', type: 'button', onclick: importDialog}, t('back'))));
      return;
    }
    const s = info.summary;
    const opt = {mode: info.exists ? 'replace' : 'new'};
    const copyId = h('input', {value: `${s.id}-copy`, pattern: '[a-z0-9][a-z0-9-]*'});
    const error = h('p', {class: 'ke-problems', hidden: true});
    const go = h('button', {class: 'cf-btn primary', type: 'button', onclick: async () => {
      go.disabled = true;
      try {
        const r = await post('/import/install', {...file, mode: opt.mode, newId: copyId.value.trim()});
        state.build = r.build || state.build;
        closeDialog();
        await loadPacks();
        toast(t('imported'));
        state.dirty = false;
        location.hash = `#/pack/${r.installed}`;
      } catch (err) { error.textContent = err.message; error.hidden = false; go.disabled = false; }
    }}, t('importBtn'));
    dialog(h('h2', {text: label(s.title) || s.id}), h('p', {class: 'ke-note'}, h('code', {text: s.id})),
      h('p', {text: t('packInfo', {kind: s.kind === 'medical' ? t('medical') : t('knowledge'), version: s.version || '?',
        count: countText(s), pics: s.pictures, open: s.openPictures})}),
      h('p', {class: 'ke-note', text: t('licenceTexts', {licence: s.licence || '—'})}),
      info.shareProblems?.length ? h('p', {class: 'ke-note', text: t('notShareable', {n: info.shareProblems.length})}) : null,
      info.exists ? h('p', {class: 'ke-warn-note', text: t('alreadyHere', {version: info.installed?.version || '?'})}) : null,
      info.exists ? radio('keImportMode', [{value: 'replace', label: t('replace'), hint: t('replaceHint')},
        {value: 'copy', label: t('asCopy')}], opt.mode, (v) => { opt.mode = v; copyBox.hidden = v !== 'copy'; }) : null,
      error,
      h('div', {class: 'ke-dialog-actions'}, h('button', {class: 'cf-btn', type: 'button', onclick: importDialog}, t('back')), go));
    const copyBox = field(t('copyId'), copyId, t('guideIdHint'));
    copyBox.hidden = true;
    if (info.exists) error.before(copyBox);
  }
  async function removePack() {
    const pack = state.pack;
    if (!pack || !await okToLeave()) return;
    if (!await ask(t('removeTitle'), `${label(pack.meta?.title) || pack.pack}: ${t('removeText')}`, t('removePack'))) return;
    try {
      const r = await post('/packs/remove', {pack: pack.pack});
      state.build = r.build || state.build;
      state.dirty = false;
      state.pack = null;
      state.cur = null;
      await loadPacks();
      toast(t('removed'));
      location.hash = state.packs[0] ? `#/pack/${state.packs[0].id}` : '#/';
      route();
    } catch (error) { fail(error); }
  }

  // Routing -----------------------------------------------------------------------------------------------------
  let routing = Promise.resolve();
  let lastHash = '';
  async function go(hash) {
    if (hash !== location.hash && !await okToLeave()) return;
    state.dirty = false;
    if (location.hash === hash) route(); else location.hash = hash;
  }
  function route() {
    routing = routing.then(async () => {
      lastHash = location.hash;
      const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent).filter(Boolean);
      try {
        const [what, ...rest] = parts;
        if (what === 'find' || what === 'find-protocol') {
          const found = await get('/locate', what === 'find' ? {category: rest[0], id: rest[1]} : {id: rest[0]});
          location.replace(found.kind === 'medical' ? `#/protocol/${found.pack}/${found.id}` : `#/guide/${found.pack}/${found.category}/${found.id}`);
          return;
        }
        const packId = rest[0] || state.pack?.pack || state.packs[0]?.id;
        if (packId && packId !== state.pack?.pack) await openPack(packId);
        if (what === 'guide' && rest.length === 3) await openGuide(rest[0], rest[1], rest[2]);
        else if (what === 'protocol' && rest.length === 2) await openProtocol(rest[0], rest[1]);
        else if (what === 'new' && state.pack) {
          state.cur = state.pack.kind === 'medical' ? newProtocol() : newGuide();
          state.dirty = false;
          state.pack.kind === 'medical' ? renderProtocol() : renderGuide();
        } else renderStart();
      } catch (error) {
        fail(error);
        renderStart();
      }
    });
  }

  // Start -------------------------------------------------------------------------------------------------------
  function applyStatic() {
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
    document.querySelectorAll('[data-t-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.tAria)));
    document.querySelectorAll('[data-t-placeholder]').forEach((el) => el.setAttribute('placeholder', t(el.dataset.tPlaceholder)));
    if (state.pack) $('#keNew').textContent = state.pack.kind === 'medical' ? t('newProtocol') : t('newGuide');
  }
  function rerender() {
    applyStatic();
    renderBuild();
    if (!state.cur) { if (!$('#keWorkbench').hidden) renderStart(); return; }
    state.cur.kind === 'protocol' ? renderProtocol() : renderGuide();
  }
  async function start() {
    try {
      await API.authStatus(true);
    } catch (error) {
      showGate(error.status === 401 || error.authenticationRequired ? '' : error.message);
      return;
    }
    $('#keGate').hidden = true;
    $('#keWorkbench').hidden = false;
    $('#keMain').dataset.keState = 'ready';
    try {
      await loadPacks();
    } catch (error) { fail(error); return; }
    route();
  }

  function init() {
    applyStatic();
    $('#keGateForm').addEventListener('submit', login);
    $('#kePack').addEventListener('change', async (e) => {
      const wanted = e.target.value;
      if (!await okToLeave()) { e.target.value = state.pack?.pack || ''; return; }
      state.dirty = false;
      location.hash = `#/pack/${wanted}`;
    });
    $('#keNew').addEventListener('click', () => state.pack && go(`#/new/${state.pack.pack}`));
    $('#keNewPack').addEventListener('click', packDialog);
    $('#keExport').addEventListener('click', exportDialog);
    $('#keImport').addEventListener('click', importDialog);
    $('#keRemovePack').addEventListener('click', removePack);
    $('#keSearch').addEventListener('input', (e) => { state.search = e.target.value; renderTree(); });
    window.addEventListener('hashchange', async () => {
      if (location.hash === lastHash) return;
      if (state.dirty && !await ask(t('discard'), '', t('leave'), t('stay'))) { history.replaceState(null, '', lastHash); return; }
      state.dirty = false;
      route();
    });
    window.addEventListener('beforeunload', (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
    window.addEventListener('bothyLanguageChanged', rerender);
    new MutationObserver(rerender).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
    document.addEventListener('click', (e) => {
      const button = e.target.closest('.cf-lang [data-lang]');
      if (!button) return;
      try { localStorage.setItem('bothy.lang', button.dataset.lang); } catch (_) { /* private window */ }
      document.documentElement.lang = button.dataset.lang;
    });
    start();
  }

  if (!API) { document.body.textContent = 'Bothy protected API missing.'; return; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
