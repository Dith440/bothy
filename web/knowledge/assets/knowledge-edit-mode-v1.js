// BOTHY_KNOWLEDGE_EDIT_MODE_V1: write and change guides right on the Knowledge pages.
// The pencil in the Knowledge bar turns edit mode on. On a section page, "Add a guide here" starts a new guide; on a
// guide, every text gets a pencil, lists and steps get add / move / remove buttons, and pictures get their own slots.
// Changes go to the editor service through the Settings gateway (the Bothy screen needs no PIN, other devices do)
// and are saved one at a time; the page then reloads to show them as readers will see them.
(() => {
  'use strict';
  const API = window.BothyProtectedAPI;
  const toggle = document.getElementById('khEditToggle');
  const content = document.getElementById('khContent');
  const scroller = document.getElementById('khContentScroll');
  if (!API || !toggle || !content) return;

  const LANGS = ['en', 'de'];
  const OPEN_LICENCES = ['CC BY-SA 4.0', 'CC BY 4.0', 'CC0', 'Public domain'];
  const STATE_KEY = 'bothy.knowledgeEdit';
  const SCROLL_KEY = 'bothy.knowledgeEdit.scroll';
  const PICTURE_KEY = 'bothy.knowledgeEdit.picture';
  const MAX_PICTURE = 20 * 1024 * 1024;

  const T = {
    en: {
      typeHere: 'Type here', notSaved: 'Not saved', figuresField: 'Pictures', stepsField: 'Steps', sourcesField: 'Sources',
      ownSection: '+ Section of your own', noteTitle: 'Heading', noteText: 'Text', addField: 'Add a field',
      addFieldHint: 'Choose what this guide shows. ✕ on a field removes it again.', removeField: 'Remove this field',
      removeFieldTitle: 'Remove “{name}”?', removeFieldText: 'What is written in it goes too. Undo brings it back.',
      addSource: 'Add a source', sourcePick: 'Source', newSource: 'A new source …', kindDocument: 'Book or document', kindWebsite: 'Website',
      sourceTitle: 'Title', authorOfSource: 'Author', organization: 'Published by', year: 'Year', address: 'Address',
      pdfOptional: 'PDF (optional)', pdfNeeds: 'The PDF needs who made it, where it comes from, and its licence. Without an open licence it stays on this Bothy and isn’t shared.',
      privateLicence: 'Other (not shareable)', pages: 'Pages', sourceNote: 'What it says about this guide',
      stateDraft: 'Draft', stateReady: 'Ready to share', stateReviewed: 'Reviewed', markReady: 'Mark as ready',
      markDraft: 'Back to draft', markedReady: 'Marked as ready to share.', markedDraft: 'Marked as a draft again.',
      draftsShared: '{n} of these guides are still drafts. They are shared marked as drafts; mark each one ready in its bar when it is finished.',
      draftShared: 'This guide is still a draft. It is shared marked as a draft; “Mark as ready” in the bar when it is finished.',
      addModule: 'Add a module', modulesTitle: 'Modules', inTitleCard: 'In the title card',
      modulesHint: 'Drag a module to where it should go on the page, or tap it to add it at the end.',
      dragModule: 'Drag to move', makeWide: 'Full width', makeNarrow: 'Half width', removeModule: 'Remove',
      modules: {figures: ['Pictures', 'Photos and drawings'], technical: ['Controls', 'Parameters and commands'],
        tools: ['You need', 'What to have at hand'], warning: ['Warning', 'What to watch out for'],
        steps: ['Steps', 'Numbered steps'], note: ['Own section', 'A heading and a text'],
        checks: ['Check', 'How to tell it worked'], mistakes: ['Common mistakes', 'What often goes wrong'],
        sources: ['Sources', 'Books, PDFs, websites'], custom: ['Own module', 'Your icon, colour and form']},
      another: '+ another', onPage: 'On the page', customTitle: 'Your own module', moduleLook: 'Icon, colour and form',
      iconLabel: 'Icon', colorLabel: 'Colour', formLabel: 'Form', formText: 'Text', formList: 'Bullet list', formNumbered: 'Numbered list',
      formHint: 'In a list, each line is one item (Shift+Enter starts the next).', addIt: 'Add',
      colors: {teal: 'Teal', green: 'Green', blue: 'Blue', violet: 'Violet', amber: 'Yellow', red: 'Red', grey: 'Grey'},
      addTerm: '+ Add a term', addTermHint: 'A word and what it means, for this shelf.', term: 'Term', definition: 'What it means',
      editButton: 'Edit', new: 'New', newWhat: 'What would you like to make?',
      newGuide: 'A guide', newGuideHint: 'Step-by-step instructions, in a section of a shelf.',
      newSection: 'A section', newSectionHint: 'A new group of guides on a shelf, e.g. “Smoking fish”.',
      newPage: 'A page (tab)', newPageHint: 'A free page next to Sections, Guides, Lexicon …, e.g. “Season calendar”.',
      newShelf: 'A shelf', newShelfHint: 'A whole new topic, e.g. “Fishing”, with its own sections.',
      shelf: 'Shelf', section: 'Section', newSectionOption: '+ New section …', sectionName: 'Name of the new section',
      name: 'Name', description: 'Description (optional)', group: 'Group', icon: 'Symbol', next: 'Create',
      startWriting: 'Write a new guide', startWritingHint: 'Choose a shelf and a section, give it a title, and start writing.',
      addGuideHere: '+ Guide', addSection: '+ Add a section', addSectionHint: 'A new group of guides on this shelf.',
      addPage: '+ Page', rename: 'Rename', describe: 'Describe', deleteSection: 'Delete this section?',
      deleteSectionText: 'Only sections you made, and only when no guide is left in them.',
      shelfIntro: 'About this shelf', shelfName: 'Name of the shelf', deleteShelf: 'Delete shelf',
      deleteShelfTitle: 'Delete this shelf?', deleteShelfText: 'Only when no guide or page is left on it.',
      pageTitle: 'Name of the page', addHeading: '+ Heading', addText: '+ Text', addImage: '+ Picture',
      heading: 'Heading', text: 'Text', deletePage: 'Delete page', deletePageTitle: 'Delete this page?',
      deletePageText: 'It disappears from this shelf.', communityPage: 'This page comes from the community collection.',
      guideIn: 'New guide in “{section}”',
      editGuides: 'Edit guides', editing: 'Edit mode', hint: 'Click a text to change it. Enter saves, Shift+Enter starts a new line, Esc undoes.',
      writing: 'Writing in English — choose DE at the top for German.', done: 'Done', undo: 'Undo', share: 'Share',
      getGuides: 'Get guides', deleteGuide: 'Delete guide', copyToMine: 'Copy to My guides',
      community: 'This guide comes from the community collection, so it can’t be changed here.',
      addGuide: 'Add a guide here', addGuideLead: 'A new guide in this section. You can change the title later.',
      guideTitle: 'Title of the guide', create: 'Create', cancel: 'Cancel', save: 'Save', remove: 'Remove', close: 'Close',
      add: 'Add', addItem: 'Add an item', addStep: 'Add a step', addPicture: 'Add a picture', replace: 'Replace', labels: 'Labels',
      up: 'Move up', down: 'Move down', saving: 'Saving…', saved: 'Saved', failed: 'Not saved: {error}',
      title: 'Title', summary: 'Summary', outcome: 'Outcome', time: 'Time', level: 'Level',
      warningTitle: 'Warning', warningText: 'What to watch out for', tool: 'You need', stepTitle: 'Step title',
      stepBody: 'What to do', check: 'Check', mistake: 'Common mistake', alt: 'What the picture shows', legend: 'Label',
      empty: '(empty)', missing: 'Not written in this language yet', otherLang: 'English',
      language: 'Writing in English', otherHint: 'In German it says:',
      pictureTitle: 'Add a picture', replaceTitle: 'Replace the picture', pictureFile: 'Picture (JPG, PNG, WebP or SVG)',
      dropHere: 'Drop a picture here or tap', author: 'Made by', origin: 'Where it comes from', licence: 'Licence',
      otherLicence: 'Other (can’t be shared)', licenceName: 'Licence name', pictureNeeds: 'Fill in who made the picture, where it comes from and its licence.',
      tooBig: 'That picture is larger than 20 MB.', uploading: 'Adding the picture…', removePicture: 'Remove this picture?',
      deleteTitle: 'Delete this guide?', deleteText: 'It disappears from Knowledge. Undo is not possible, but History in the advanced editor keeps it.',
      undoTitle: 'Undo the last change?', undoText: 'The guide goes back to how it was before the last save.', nothingToUndo: 'Nothing to undo yet.',
      pinTitle: 'Unlock editing', pinLead: 'Enter the Settings PIN. On the Bothy screen itself this isn’t needed.', pin: 'Settings PIN',
      unlock: 'Unlock', wrongPin: 'That PIN is not right.',
      shareTitle: 'Share with the community', shareLead: 'Bothy makes a file with your guides, leaving out pictures that aren’t free to share. Then you send it with your phone or laptop.',
      shareWhat: 'What to share', thisGuide: 'This guide', thisShelf: 'This shelf from {pack}', allMine: 'Everything in {pack}',
      shareName: 'Name for the shared guides', shareNameHint: 'Shown to others, for example “Water purification basics”.',
      makeFile: 'Make the file', making: 'Making the file…', leftOut: '{n} pictures without an open licence were left out.',
      step1: '1. Get the file on your phone or laptop', step1Hint: 'Scan the code (same network as Bothy), or find it in the Files app.',
      step2: '2. Send it to the community', step2Hint: 'Open the form, sign in to GitHub (free), and attach the file. A robot checks it and replies within minutes.',
      download: 'Download the file', openForm: 'Open the form', noShareable: 'Only guides you wrote can be shared from here.',
      getTitle: 'Guides from the community', getLead: 'Guides other Bothy users shared. Installed ones update from here.',
      offline: 'Can’t reach the community collection right now (no internet?).', none: 'The collection doesn’t offer any guides yet.',
      install: 'Install', update: 'Update to {v}', installed: 'Installed', taken: 'One of your packs uses this name',
      guides1: '1 guide', guidesN: '{n} guides', protocols: 'protocols',
    },
    de: {
      typeHere: 'Hier tippen', notSaved: 'Nicht gespeichert', figuresField: 'Bilder', stepsField: 'Schritte', sourcesField: 'Quellen',
      ownSection: '+ Eigener Abschnitt', noteTitle: 'Überschrift', noteText: 'Text', addField: 'Feld hinzufügen',
      addFieldHint: 'Wähle, was diese Anleitung zeigt. ✕ an einem Feld entfernt es wieder.', removeField: 'Feld entfernen',
      removeFieldTitle: '„{name}“ entfernen?', removeFieldText: 'Was darin steht, geht mit. Rückgängig holt es zurück.',
      addSource: 'Quelle hinzufügen', sourcePick: 'Quelle', newSource: 'Eine neue Quelle …', kindDocument: 'Buch oder Dokument', kindWebsite: 'Webseite',
      sourceTitle: 'Titel', authorOfSource: 'Autor', organization: 'Herausgeber', year: 'Jahr', address: 'Adresse',
      pdfOptional: 'PDF (optional)', pdfNeeds: 'Zum PDF gehören, wer es gemacht hat, woher es stammt und die Lizenz. Ohne freie Lizenz bleibt es auf diesem Bothy und wird nicht geteilt.',
      privateLicence: 'Andere (nicht teilbar)', pages: 'Seiten', sourceNote: 'Was sie zu dieser Anleitung sagt',
      stateDraft: 'Entwurf', stateReady: 'Bereit zum Teilen', stateReviewed: 'Geprüft', markReady: 'Als fertig markieren',
      markDraft: 'Zurück auf Entwurf', markedReady: 'Als bereit zum Teilen markiert.', markedDraft: 'Wieder als Entwurf markiert.',
      draftsShared: '{n} dieser Anleitungen sind noch Entwürfe. Sie werden als Entwurf markiert geteilt; markiere jede in ihrer Leiste als fertig, wenn sie es ist.',
      draftShared: 'Diese Anleitung ist noch ein Entwurf. Sie wird als Entwurf markiert geteilt; „Als fertig markieren“ in der Leiste, wenn sie fertig ist.',
      addModule: 'Modul hinzufügen', modulesTitle: 'Module', inTitleCard: 'Im Titelbereich',
      modulesHint: 'Zieh ein Modul an die Stelle der Seite, wo es hin soll, oder tippe es an, um es unten anzufügen.',
      dragModule: 'Ziehen zum Verschieben', makeWide: 'Ganze Breite', makeNarrow: 'Halbe Breite', removeModule: 'Entfernen',
      modules: {figures: ['Bilder', 'Fotos und Zeichnungen'], technical: ['Bedienung', 'Parameter und Befehle'],
        tools: ['Du brauchst', 'Was man bereithalten muss'], warning: ['Warnung', 'Worauf man achten muss'],
        steps: ['Schritte', 'Nummerierte Schritte'], note: ['Eigener Abschnitt', 'Überschrift und Text'],
        checks: ['Ergebnis prüfen', 'Woran man den Erfolg erkennt'], mistakes: ['Häufige Fehler', 'Was oft schiefgeht'],
        sources: ['Quellen', 'Bücher, PDFs, Webseiten'], custom: ['Eigenes Modul', 'Dein Symbol, deine Farbe, deine Form']},
      another: '+ noch eins', onPage: 'Schon auf der Seite', customTitle: 'Eigenes Modul', moduleLook: 'Symbol, Farbe und Form',
      iconLabel: 'Symbol', colorLabel: 'Farbe', formLabel: 'Form', formText: 'Text', formList: 'Aufzählung', formNumbered: 'Nummerierte Liste',
      formHint: 'In einer Liste ist jede Zeile ein Punkt (Umschalt+Enter beginnt den nächsten).', addIt: 'Hinzufügen',
      colors: {teal: 'Türkis', green: 'Grün', blue: 'Blau', violet: 'Violett', amber: 'Gelb', red: 'Rot', grey: 'Grau'},
      addTerm: '+ Begriff hinzufügen', addTermHint: 'Ein Wort und was es bedeutet, für dieses Regal.', term: 'Begriff', definition: 'Bedeutung',
      editButton: 'Bearbeiten', new: 'Neu', newWhat: 'Was möchtest du anlegen?',
      newGuide: 'Eine Anleitung', newGuideHint: 'Schritt für Schritt, in einem Abschnitt eines Regals.',
      newSection: 'Einen Abschnitt', newSectionHint: 'Eine neue Gruppe von Anleitungen in einem Regal, z. B. „Fisch räuchern“.',
      newPage: 'Eine Seite (Reiter)', newPageHint: 'Eine freie Seite neben Abschnitte, Anleitungen, Lexikon …, z. B. „Saison-Kalender“.',
      newShelf: 'Ein Regal', newShelfHint: 'Ein ganz neues Thema, z. B. „Fischen“, mit eigenen Abschnitten.',
      shelf: 'Regal', section: 'Abschnitt', newSectionOption: '+ Neuer Abschnitt …', sectionName: 'Name des neuen Abschnitts',
      name: 'Name', description: 'Beschreibung (optional)', group: 'Gruppe', icon: 'Symbol', next: 'Anlegen',
      startWriting: 'Neue Anleitung schreiben', startWritingHint: 'Regal und Abschnitt wählen, Titel geben und losschreiben.',
      addGuideHere: '+ Anleitung', addSection: '+ Abschnitt hinzufügen', addSectionHint: 'Eine neue Gruppe von Anleitungen in diesem Regal.',
      addPage: '+ Seite', rename: 'Umbenennen', describe: 'Beschreiben', deleteSection: 'Diesen Abschnitt löschen?',
      deleteSectionText: 'Nur selbst angelegte Abschnitte, und nur wenn keine Anleitung mehr darin ist.',
      shelfIntro: 'Über dieses Regal', shelfName: 'Name des Regals', deleteShelf: 'Regal löschen',
      deleteShelfTitle: 'Dieses Regal löschen?', deleteShelfText: 'Nur wenn keine Anleitung und keine Seite mehr darauf ist.',
      pageTitle: 'Name der Seite', addHeading: '+ Überschrift', addText: '+ Text', addImage: '+ Bild',
      heading: 'Überschrift', text: 'Text', deletePage: 'Seite löschen', deletePageTitle: 'Diese Seite löschen?',
      deletePageText: 'Sie verschwindet aus diesem Regal.', communityPage: 'Diese Seite stammt aus der Community-Sammlung.',
      guideIn: 'Neue Anleitung in „{section}“',
      editGuides: 'Anleitungen bearbeiten', editing: 'Bearbeiten', hint: 'Klicke in einen Text, um ihn zu ändern. Enter speichert, Umschalt+Enter macht eine neue Zeile, Esc macht rückgängig.',
      writing: 'Du schreibst Deutsch – oben EN wählen für Englisch.', done: 'Fertig', undo: 'Rückgängig', share: 'Teilen',
      getGuides: 'Anleitungen holen', deleteGuide: 'Anleitung löschen', copyToMine: 'In Meine Anleitungen kopieren',
      community: 'Diese Anleitung stammt aus der Community-Sammlung und lässt sich hier nicht ändern.',
      addGuide: 'Hier eine Anleitung hinzufügen', addGuideLead: 'Eine neue Anleitung in diesem Abschnitt. Den Titel kannst du später ändern.',
      guideTitle: 'Titel der Anleitung', create: 'Anlegen', cancel: 'Abbrechen', save: 'Speichern', remove: 'Entfernen', close: 'Schließen',
      add: 'Hinzufügen', addItem: 'Eintrag hinzufügen', addStep: 'Schritt hinzufügen', addPicture: 'Bild hinzufügen', replace: 'Ersetzen', labels: 'Beschriftungen',
      up: 'Nach oben', down: 'Nach unten', saving: 'Speichert …', saved: 'Gespeichert', failed: 'Nicht gespeichert: {error}',
      title: 'Titel', summary: 'Zusammenfassung', outcome: 'Ergebnis', time: 'Zeit', level: 'Stufe',
      warningTitle: 'Warnung', warningText: 'Worauf zu achten ist', tool: 'Du brauchst', stepTitle: 'Titel des Schritts',
      stepBody: 'Was zu tun ist', check: 'Prüfpunkt', mistake: 'Häufiger Fehler', alt: 'Was das Bild zeigt', legend: 'Beschriftung',
      empty: '(leer)', missing: 'In dieser Sprache noch nicht geschrieben', otherLang: 'Deutsch',
      language: 'Du schreibst Deutsch', otherHint: 'Auf Englisch steht da:',
      pictureTitle: 'Bild hinzufügen', replaceTitle: 'Bild ersetzen', pictureFile: 'Bild (JPG, PNG, WebP oder SVG)',
      dropHere: 'Bild hierher ziehen oder tippen', author: 'Erstellt von', origin: 'Herkunft', licence: 'Lizenz',
      otherLicence: 'Andere (nicht teilbar)', licenceName: 'Name der Lizenz', pictureNeeds: 'Gib an, wer das Bild gemacht hat, woher es stammt und die Lizenz.',
      tooBig: 'Das Bild ist größer als 20 MB.', uploading: 'Bild wird hinzugefügt …', removePicture: 'Dieses Bild entfernen?',
      deleteTitle: 'Diese Anleitung löschen?', deleteText: 'Sie verschwindet aus Wissen. Rückgängig geht nicht, aber der Verlauf im erweiterten Editor behält sie.',
      undoTitle: 'Letzte Änderung rückgängig machen?', undoText: 'Die Anleitung kehrt zum Stand vor dem letzten Speichern zurück.', nothingToUndo: 'Noch nichts rückgängig zu machen.',
      pinTitle: 'Bearbeiten entsperren', pinLead: 'Gib die Einstellungs-PIN ein. Am Bothy-Bildschirm selbst ist das nicht nötig.', pin: 'Einstellungs-PIN',
      unlock: 'Entsperren', wrongPin: 'Diese PIN stimmt nicht.',
      shareTitle: 'Mit der Community teilen', shareLead: 'Bothy erstellt eine Datei mit deinen Anleitungen und lässt Bilder weg, die nicht frei teilbar sind. Dann schickst du sie mit Handy oder Laptop.',
      shareWhat: 'Was geteilt wird', thisGuide: 'Diese Anleitung', thisShelf: 'Dieses Regal aus {pack}', allMine: 'Alles in {pack}',
      shareName: 'Name der geteilten Anleitungen', shareNameHint: 'Für andere sichtbar, z. B. „Wasser aufbereiten – Grundlagen“.',
      makeFile: 'Datei erstellen', making: 'Datei wird erstellt …', leftOut: '{n} Bilder ohne freie Lizenz wurden weggelassen.',
      step1: '1. Datei aufs Handy oder den Laptop holen', step1Hint: 'Code scannen (im selben Netz wie Bothy) oder in der Dateien-App finden.',
      step2: '2. An die Community schicken', step2Hint: 'Formular öffnen, bei GitHub anmelden (kostenlos) und die Datei anhängen. Ein Roboter prüft sie und antwortet in wenigen Minuten.',
      download: 'Datei herunterladen', openForm: 'Formular öffnen', noShareable: 'Von hier lassen sich nur Anleitungen teilen, die du geschrieben hast.',
      getTitle: 'Anleitungen aus der Community', getLead: 'Anleitungen, die andere Bothy-Nutzer geteilt haben. Installierte werden hier aktualisiert.',
      offline: 'Die Community-Sammlung ist gerade nicht erreichbar (kein Internet?).', none: 'Die Sammlung bietet noch keine Anleitungen an.',
      install: 'Installieren', update: 'Auf {v} aktualisieren', installed: 'Installiert', taken: 'Eines deiner Pakete hat diesen Namen',
      guides1: '1 Anleitung', guidesN: '{n} Anleitungen', protocols: 'Protokolle',
    },
  };

  const lang = () => {
    let saved = '';
    try { saved = localStorage.getItem('bothy.lang') || ''; } catch (_) { /* private window */ }
    return String(saved || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
  };
  const other = () => (lang() === 'de' ? 'en' : 'de');
  const t = (key, vars) => {
    let text = (T[lang()] || T.en)[key] ?? T.en[key] ?? key;
    for (const [k, v] of Object.entries(vars || {})) text = text.replace(`{${k}}`, v);
    return text;
  };
  const label = (pair) => (pair && (pair[lang()] || pair.en || pair.de)) || '';
  const pair = () => ({en: '', de: ''});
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

  // Server ------------------------------------------------------------------------------------------------------
  const get = (route, params) => API.request('/knowledge-editor' + route + (params ? '?' + new URLSearchParams(params) : ''), {method: 'GET'});
  const post = (route, body) => API.request('/knowledge-editor' + route, {method: 'POST', body: JSON.stringify(body || {})});

  // Toast and dialogs -------------------------------------------------------------------------------------------
  const toastBox = h('div', {class: 'kem-toast', role: 'status', 'aria-live': 'polite', hidden: true});
  document.body.append(toastBox);
  function toast(text, bad = false) {
    toastBox.textContent = text;
    toastBox.toggleAttribute('data-bad', bad);
    toastBox.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { toastBox.hidden = true; }, bad ? 8000 : 3000);
  }
  const dlg = h('dialog', {class: 'kem-dialog'});
  const card = h('div', {class: 'kem-card'});
  dlg.append(card);
  document.body.append(dlg);
  function dialog(...kids) {
    card.replaceChildren(...kids.flat().filter(Boolean));
    if (!dlg.open) dlg.showModal();
    const first = card.querySelector('textarea, input:not([type=radio]):not([type=checkbox]), select');
    if (first) setTimeout(() => first.focus(), 30);
  }
  const closeDialog = () => { if (dlg.open) dlg.close(); };
  const actions = (...buttons) => h('div', {class: 'kem-actions'}, ...buttons);
  const button = (text, onclick, primary = false) => h('button', {type: 'button', class: 'cf-btn' + (primary ? ' primary' : ''), onclick}, text);
  function ask(title, text, okText) {
    return new Promise((resolve) => {
      dialog(h('h2', {text: title}), text ? h('p', {text}) : null,
        actions(button(t('cancel'), () => { closeDialog(); resolve(false); }), button(okText, () => { closeDialog(); resolve(true); }, true)));
      dlg.addEventListener('cancel', () => resolve(false), {once: true});
    });
  }

  // Access: the Bothy screen is let in automatically; other devices enter the Settings PIN -----------------------
  async function unlocked() {
    try { await API.authStatus(true); return true; } catch (_) { /* needs the PIN */ }
    return new Promise((resolve) => {
      const pin = h('input', {type: 'password', inputmode: 'numeric', autocomplete: 'off', 'aria-label': t('pin')});
      const error = h('p', {class: 'kem-error', hidden: true});
      const go = async () => {
        const r = await fetch('/api/settings/auth/login', {method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: {'Content-Type': 'application/json', Accept: 'application/json'}, body: JSON.stringify({pin: pin.value})});
        if (r.ok) { API.invalidate(); closeDialog(); resolve(true); return; }
        error.textContent = r.status === 401 ? t('wrongPin') : (await r.json().catch(() => ({}))).error || `HTTP ${r.status}`;
        error.hidden = false;
      };
      pin.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      dialog(h('h2', {text: t('pinTitle')}), h('p', {text: t('pinLead')}), h('label', {class: 'kem-field'}, h('span', {text: t('pin')}), pin), error,
        actions(button(t('cancel'), () => { closeDialog(); resolve(false); }), button(t('unlock'), go, true)));
      dlg.addEventListener('cancel', () => resolve(false), {once: true});
    });
  }

  window.BothyKnowledgeUnlock = unlocked;  // the Media tab's "Restart service" asks for the PIN the same way

  // Edit mode on / off ------------------------------------------------------------------------------------------
  let on = store.get(STATE_KEY) === '1';
  const bar = h('div', {class: 'kem-bar', hidden: true, role: 'region'});
  document.body.append(bar);
  toggle.removeAttribute('aria-disabled');
  async function setMode(value) {
    if (value && !(await unlocked())) return;
    if (!value && staleHub) await saveChain;  // typed text still on its way: let it arrive, then show the fresh page
    on = value;
    store.set(STATE_KEY, value ? '1' : null);
    document.documentElement.classList.toggle('kem-on', on);
    toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (!value && staleHub) { reloadKeepingPlace(); return; }
    refresh(true);
  }
  toggle.addEventListener('click', () => setMode(!on));
  const toggleWord = h('span', {class: 'kem-toggle-word'});
  toggle.append(toggleWord);
  const labelToggle = () => {
    toggle.title = t('editGuides');
    toggle.setAttribute('aria-label', t('editGuides'));
    toggleWord.textContent = on ? t('done') : t('editButton');
  };

  // Saving -------------------------------------------------------------------------------------------------------
  // Text typed into a field is saved in the background and the page stays as it is. Changes to what a guide holds
  // (adding, moving or removing a module or an entry, pictures) are saved and the page is drawn again from the
  // freshly built content, where it was; only when that fails (or a shelf or section is gone) does the page reload.
  let current = null;  // {route, located, guide, review}
  let saveChain = Promise.resolve();
  let staleHub = false;  // the page's own copy of the content is older than what's saved: reload before moving on
  const FOCUS_KEY = 'bothy.knowledgeEdit.focus';
  async function reloadKeepingPlace(focus, hard = false) {
    const top = scroller ? scroller.scrollTop : 0;
    const hub = window.BothyKnowledgeHub;
    if (!hard && hub && hub.reloadContent) {
      try {
        store.set(FOCUS_KEY, focus || null);
        current = null;
        await hub.reloadContent();
        staleHub = false;
        if (scroller) scroller.scrollTop = top;
        await refresh(true);
        if (scroller && !focus) scroller.scrollTop = top;
        document.documentElement.classList.remove('kem-saving');
        return;
      } catch (_) { /* fall back to reloading the page */ }
    }
    store.set(SCROLL_KEY, JSON.stringify({hash: location.hash, top}));
    store.set(FOCUS_KEY, focus || null);
    location.reload();
  }
  function setStatus(state) {
    const el = bar.querySelector('.kem-status');
    if (!el) return;
    el.dataset.state = state;
    el.textContent = state === 'saving' ? t('saving') : state === 'saved' ? '✓ ' + t('saved') : state === 'failed' ? t('notSaved') : '';
  }
  function backgroundSave(send) {
    staleHub = true;
    setStatus('saving');
    saveChain = saveChain.then(send).then(() => setStatus('saved'))
      .catch((error) => { setStatus('failed'); toast(t('failed', {error: error.message}), true); });
    return saveChain;
  }
  function guidePayload(guide) {
    const cur = current;
    return {pack: cur.located.pack, category: cur.located.category, guide, originalId: cur.located.id, review: cur.review || {state: 'draft'}};
  }
  function quickSave(change) {
    change(current.guide);
    const snapshot = JSON.parse(JSON.stringify(current.guide));
    return backgroundSave(() => post('/guide/save', guidePayload(snapshot)));
  }
  async function saveGuide(change, focus) {
    await saveChain;
    const guide = JSON.parse(JSON.stringify(current.guide));
    change(guide);
    toast(t('saving'));
    document.documentElement.classList.add('kem-saving');  // no second change until this one is in
    try {
      await post('/guide/save', guidePayload(guide));
      await reloadKeepingPlace(focus);
    } catch (error) {
      document.documentElement.classList.remove('kem-saving');
      toast(t('failed', {error: error.message}), true);
    }
  }

  // Text dialog (shelf and section texts on the shelf pages) ------------------------------------------------------
  function editText(name, value, {multiline = false, keepLines = false, onSave, onRemove} = {}) {
    const l = lang();
    const box = h(multiline ? 'textarea' : 'input', {value: value?.[l] || '', rows: multiline ? 5 : null,
      placeholder: value?.[other()] || ''});
    const save = () => { closeDialog(); onSave(keepLines ? box.value.trim() : box.value.replace(/\s*\n\s*/g, ' ').trim()); };
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
    });
    const otherText = value?.[other()];
    dialog(h('h2', {text: name}), h('p', {class: 'kem-note', text: t('language')}),
      h('label', {class: 'kem-field'}, box),
      otherText ? h('p', {class: 'kem-note'}, h('strong', {text: t('otherHint') + ' '}), otherText) : null,
      actions(onRemove ? button(t('remove'), () => { closeDialog(); onRemove(); }) : null,
        button(t('cancel'), closeDialog), button(t('save'), save, true)));
  }

  // Typing straight into the page -------------------------------------------------------------------------------
  const EDITABLE = (() => { const probe = document.createElement('span'); probe.contentEditable = 'plaintext-only';
    return probe.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true'; })();
  const pencil = (title, onclick) => h('button', {type: 'button', class: 'kem-pencil', title, 'aria-label': title,
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); onclick(); }}, '✎');
  const setLang = (obj, key, text) => { obj[key] = obj[key] && typeof obj[key] === 'object' ? obj[key] : pair(); obj[key][lang()] = text; };
  // Make the text of el editable in place. Labels inside el (like "Outcome:") stay; the text is replaced by a field
  // holding this language's text, with the other language as a hint when it's still empty.
  function inline(el, value, commit, {name = '', keepLines = false, focusKey = null} = {}) {
    if (!el) return null;
    const field = h('span', {class: 'kem-inline' + (keepLines ? ' kem-lines' : ''), spellcheck: 'true', role: 'textbox',
      'aria-label': name, 'data-placeholder': String(value?.[other()] || '').trim() || name || t('typeHere')});
    field.contentEditable = EDITABLE;
    field.textContent = value?.[lang()] || '';
    if (focusKey) field.dataset.focusKey = focusKey;
    // What the page showed while this language's text is empty (a usual heading, the other language): back on leaving.
    const shownBefore = [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join('').trim();
    if (!String(value?.[lang()] || '').trim() && shownBefore) el.dataset.kemFallback = shownBefore;
    [...el.childNodes].forEach((node) => { if (node.nodeType === 3) node.remove(); });
    el.append(field);
    el.classList.add('kem-text');
    const mark = () => el.toggleAttribute('data-kem-missing', !field.textContent.trim() && Boolean(String(value?.[other()] || '').trim()));
    mark();
    let before = field.textContent;
    // Shift+Enter starts a new line where a text may have several; each line is trimmed and empty ones go.
    const tidyText = (text) => keepLines ? text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')
      : text.replace(/\s+/g, ' ').trim();
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !(keepLines && e.shiftKey)) { e.preventDefault(); field.blur(); }
      else if (e.key === 'Escape') { field.textContent = before; field.blur(); }
    });
    field.addEventListener('paste', (e) => {
      e.preventDefault();
      const text = e.clipboardData?.getData('text/plain') || '';
      document.execCommand('insertText', false, keepLines ? text : text.replace(/\s*\n\s*/g, ' '));
    });
    field.addEventListener('click', (e) => e.stopPropagation());
    let timer = null;
    const save = (final) => {
      clearTimeout(timer);
      const text = tidyText(field.textContent);
      if (final && text !== field.textContent) field.textContent = text;
      if (text !== before) { before = text; commit(text); }
      mark();
    };
    field.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => save(false), 1000); });  // saves a second after typing stops
    field.addEventListener('blur', () => save(true));
    return field;
  }
  function focusAfterReload() {
    const key = store.get(FOCUS_KEY);
    if (!key) return;
    store.set(FOCUS_KEY, null);
    const target = content.querySelector(`[data-focus-key="${CSS.escape(key)}"]`);
    if (target) { target.focus(); target.scrollIntoView({block: 'center'}); }
  }
  function itemTools(list, index, onChange) {
    const tool = (text, title, disabled, fn) => h('button', {type: 'button', class: 'kem-tool', title, 'aria-label': title,
      disabled: disabled || null, onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); }}, text);
    return h('span', {class: 'kem-tools'},
      tool('↑', t('up'), index === 0, () => onChange((arr) => { [arr[index - 1], arr[index]] = [arr[index], arr[index - 1]]; })),
      tool('↓', t('down'), index === list.length - 1, () => onChange((arr) => { [arr[index + 1], arr[index]] = [arr[index], arr[index + 1]]; })),
      tool('✕', t('remove'), false, () => onChange((arr) => { arr.splice(index, 1); })));
  }

  // The fields a guide can have. "make" is what a newly added field starts with.
  const FIELDS = [
    {key: 'summary', name: 'summary', make: () => pair()},
    {key: 'outcome', name: 'outcome', make: () => pair()},
    {key: 'time', name: 'time', make: () => pair()},
    {key: 'level', name: 'level', make: () => pair()},
    {key: 'figures', name: 'figuresField', make: () => []},
    {key: 'tools', name: 'tool', make: () => [pair()], focus: 'tools-0'},
    {key: 'warning', name: 'warningTitle', make: () => ({title: pair(), text: pair()}), focus: 'warning-text'},
    {key: 'steps', name: 'stepsField', make: () => [{title: pair(), body: pair()}], focus: 'steps-0-title'},
    {key: 'checks', name: 'check', make: () => [pair()], focus: 'checks-0'},
    {key: 'mistakes', name: 'mistake', make: () => [pair()], focus: 'mistakes-0'},
    {key: 'sourceRefs', name: 'sourcesField', make: () => []},
  ];
  const has = (key) => Object.prototype.hasOwnProperty.call(current.guide, key);
  function filled(value) {
    if (Array.isArray(value)) return value.length > 0;
    if (value && typeof value === 'object') return Object.values(value).some((v) => typeof v === 'string' ? v.trim() : filled(v));
    return Boolean(value);
  }
  async function removeField(key, label_) {
    const value = key === 'sourceRefs' ? [...(current.guide.sourceRefs || []), ...(current.guide.externalRefs || [])] : current.guide[key];
    if (filled(value) && !(await ask(t('removeFieldTitle', {name: label_}), t('removeFieldText'), t('remove')))) return;
    saveGuide((g) => {
      delete g[key];
      if (key === 'sourceRefs') delete g.externalRefs;
    });
  }
  const removeButton = (key, label_) => h('button', {type: 'button', class: 'kem-field-remove', title: t('removeField'),
    'aria-label': `${t('removeField')}: ${label_}`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); removeField(key, label_); }}, '✕');
  // One copy of a list module: m.from / m.count say which part of the guide's list it shows (k: its place on the page).
  function list(ul, key, name, m, k) {
    if (!ul) return;
    const items = partOf(m);
    [...ul.children].forEach((li, i) => {
      if (!items[i]) return;
      const at = m.from + i;
      inline(li, items[i], (v) => quickSave((g) => { g[key][at][lang()] = v; }), {name, focusKey: `${key}-${at}`});
      li.append(itemTools(items, i, (fn) => editPart(k, fn)));
    });
    ul.after(h('button', {type: 'button', class: 'kem-add', onclick: () =>
      editPart(k, (arr) => arr.push(pair()), `${key}-${m.from + m.count}`)}, '+ ' + t('addItem')));
  }
  // The heading of a copy of a list module (empty: the usual heading), kept in the guide's layout.
  function copyHeading(h3, m, k, fallback) {
    if (!h3) return;
    inline(h3, m.title || pair(), (v) => quickSave((x) => {
      x.layout = layoutOf(placed());
      const title = {...pair(), ...(m.title || {}), [lang()]: v};
      x.layout[k].title = title;
      m.title = title;
      m.el.dataset.title = JSON.stringify(title);
    }), {name: fallback, focusKey: `module-${k}-title`});
  }

  function decorateGuide() {
    const g = current.guide;
    const intro = content.querySelector('.kh-guide-intro');
    if (!intro) return;
    inline(intro.querySelector('h2'), g.title, (v) => quickSave((x) => setLang(x, 'title', v)), {name: t('title')});
    for (const key of ['summary', 'outcome', 'time', 'level']) {
      const host = intro.querySelector(`[data-field="${key}"]`);
      if (!host || !has(key)) continue;
      const target = key === 'time' || key === 'level' ? host.querySelector('strong') : host;
      inline(target, g[key], (v) => quickSave((x) => setLang(x, key, v)), {name: t(key), focusKey: key});
      host.append(removeButton(key, t(key)));
    }
    for (const [k, m] of placed().entries()) {
      if (m.module === 'tools' || m.module === 'checks' || m.module === 'mistakes') {
        const name = t(m.module === 'tools' ? 'tool' : m.module === 'checks' ? 'check' : 'mistake');
        copyHeading(m.el.querySelector('header h3'), m, k, m.el.querySelector('header h3')?.textContent || name);
        list(m.el.querySelector('.kh-simple-list'), m.module, name, m, k);
      }
      if (m.module === 'steps') decorateSteps(m, k);
      if (m.module === 'figures') decorateFigures(m, k);
    }
    const warn = content.querySelector('[data-field="warning"]');
    if (warn && has('warning')) {
      const set = (part, v) => quickSave((x) => { x.warning = x.warning || {title: pair(), text: pair()}; setLang(x.warning, part, v); });
      inline(warn.querySelector('h3'), g.warning?.title, (v) => set('title', v), {name: t('warningTitle'), focusKey: 'warning-title'});
      inline(warn.querySelector('p'), g.warning?.text, (v) => set('text', v), {name: t('warningText'), focusKey: 'warning-text', keepLines: true});
    }
    const notes = g.notes || [];
    content.querySelectorAll('[data-field="notes"]').forEach((box) => {
      const i = Number(box.dataset.note);
      if (!notes[i]) return;
      inline(box.querySelector('h3'), notes[i].title, (v) => quickSave((x) => setLang(x.notes[i], 'title', v)), {name: t('noteTitle'), focusKey: `notes-${i}-title`});
      inline(box.querySelector('p'), notes[i].text, (v) => quickSave((x) => setLang(x.notes[i], 'text', v)), {name: t('noteText'), focusKey: `notes-${i}-text`, keepLines: true});
    });
    decorateSources();
    decorateModules();
  }
  function decorateSteps(m, k) {
    const steps = partOf(m);
    const h3 = m.el.querySelector('.kh-guide-section > header h3');
    copyHeading(h3, m, k, h3?.textContent || t('stepsField'));
    [...m.el.querySelectorAll('.kh-step-card')].forEach((cardEl, i) => {
      if (!steps[i]) return;
      const at = m.from + i;
      inline(cardEl.querySelector('h3'), steps[i].title, (v) => quickSave((x) => setLang(x.steps[at], 'title', v)), {name: t('stepTitle'), focusKey: `steps-${at}-title`});
      inline(cardEl.querySelector('p'), steps[i].body, (v) => quickSave((x) => setLang(x.steps[at], 'body', v)), {name: t('stepBody'), focusKey: `steps-${at}-body`, keepLines: true});
      cardEl.append(itemTools(steps, i, (fn) => editPart(k, fn)));
    });
    m.el.querySelector('.kh-step-list')?.after(h('button', {type: 'button', class: 'kem-add', onclick: () =>
      editPart(k, (arr) => arr.push({title: pair(), body: pair()}), `steps-${m.from + m.count}-title`)}, '+ ' + t('addStep')));
  }

  // Modules ------------------------------------------------------------------------------------------------------
  // Below the title card a guide page is a grid of modules. Each has a bar to drag it somewhere else, switch between
  // half and full width, or remove it; "Add a module" opens a palette to drag new ones onto the page. The order and
  // widths are saved in guide.layout; the page (knowledge-hub-shell) draws the grid from it.
  // icon and tone are how the module looks (the page draws the same); preset is what a second one of a kind becomes:
  // a module of one's own that looks like it (a guide has one of each built-in kind).
  const MODULES = [
    {module: 'figures', key: 'figures', icon: 'image', tone: 'blue', make: () => []},
    {module: 'tools', key: 'tools', icon: 'backpack', tone: 'teal', make: () => [pair()], focus: 'tools-0', preset: {icon: 'backpack', color: 'teal', style: 'list'}},
    {module: 'warning', key: 'warning', icon: 'alert', tone: 'amber', make: () => ({title: pair(), text: pair()}), focus: 'warning-title', preset: {icon: 'alert', color: 'amber', style: 'text'}},
    {module: 'steps', key: 'steps', icon: 'steps', tone: 'teal', make: () => [{title: pair(), body: pair()}], focus: 'steps-0-title', preset: {icon: 'steps', color: 'teal', style: 'numbered'}},
    {module: 'checks', key: 'checks', icon: 'check', tone: 'green', make: () => [pair()], focus: 'checks-0', preset: {icon: 'check', color: 'green', style: 'list'}},
    {module: 'mistakes', key: 'mistakes', icon: 'xcircle', tone: 'red', make: () => [pair()], focus: 'mistakes-0', preset: {icon: 'xcircle', color: 'red', style: 'list'}},
    {module: 'sources', key: 'sourceRefs', icon: 'book', tone: 'violet', make: () => []},
    {module: 'note', key: 'notes', icon: 'star', tone: 'violet', custom: true},
  ];
  const NOTE_ICONS = ['info', 'alert', 'check', 'xcircle', 'backpack', 'steps', 'list', 'image', 'book', 'lightbulb', 'star', 'heart',
    'flag', 'clock', 'guides', 'water', 'fire', 'shelter', 'food', 'knot', 'navigation', 'tools', 'communications', 'plant', 'mushroom',
    'tracking', 'weather', 'gardening', 'livestock', 'construction', 'clothing', 'radiation', 'energy', 'electrical', 'measurement',
    'planning', 'sanitation', 'care', 'security', 'lexicon', 'table', 'folder', 'media', 'pin'];
  const NOTE_COLORS = ['teal', 'green', 'blue', 'violet', 'amber', 'red', 'grey'];
  const svgIcon = (name, cls = 'kem-tile-icon') => { const box = h('span', {class: cls, 'aria-hidden': 'true'});
    box.innerHTML = `<svg class="kh-icon"><use href="#kh-icon-${name}"></use></svg>`; return box; };
  const noteFilled = (note) => filled({title: note?.title, text: note?.text});
  const WIDE = {figures: false, technical: true, tools: false, warning: false, steps: true, note: true, checks: false, mistakes: false, sources: true};
  const moduleText = (module, part) => ((T[lang()] || T.en).modules[module] || [module, ''])[part];
  const moduleGrid = () => content.querySelector('.kh-guide-modules');
  const SLICED = {figures: 'figures', tools: 'tools', steps: 'steps', checks: 'checks', mistakes: 'mistakes'};  // module: its list
  const placed = () => [...(moduleGrid()?.querySelectorAll(':scope > .kh-module') || [])].map((el) => {
    let title = null;
    try { title = el.dataset.title ? JSON.parse(el.dataset.title) : null; } catch (_) { /* none */ }
    return {module: el.dataset.module, wide: el.dataset.wide === '1', note: el.dataset.note === undefined ? null : Number(el.dataset.note),
      from: Number(el.dataset.from || 0), count: Number(el.dataset.count || 0), title, el};
  });
  const partOf = (m) => JSON.parse(JSON.stringify((current.guide[SLICED[m.module]] || []).slice(m.from, m.from + m.count)));
  // The layout entry of each module: list modules that are on the page more than once say how many items each shows.
  const layoutOf = (items) => items.map((m) => {
    const entry = {module: m.module, wide: Boolean(m.wide)};
    if (SLICED[m.module] && items.filter((x) => x.module === m.module).length > 1) entry.count = m.fresh ? m.fresh.length : m.count;
    if (m.title && Object.values(m.title).some((v) => String(v).trim())) entry.title = m.title;
    return entry;
  });
  // Change the part of a list that copy k shows (fn gets that part as an array), save, and show the page again.
  function editPart(k, fn, focus) {
    const items = placed();
    const part = partOf(items[k]);
    fn(part);
    items[k].fresh = part;
    saveGuide((g) => withLayout(g, items), focus);
  }
  const hasModule = (def) => def.module === 'sources' ? has('sourceRefs') || has('externalRefs') : has(def.key);
  // Save the modules in this order; own sections (notes) are kept in the order they appear on the page.
  function withLayout(g, items) {
    const old = g.notes || [];
    const notes = items.filter((m) => m.module === 'note').map((m) => m.fresh || old[m.note]).filter(Boolean);
    if (notes.length) g.notes = notes; else delete g.notes;
    // Each list is put together again from its modules' parts, in their order on the page.
    for (const [module, key] of Object.entries(SLICED)) {
      const copies = items.filter((m) => m.module === module);
      if (!copies.length) continue;
      const before = g[key] || [];
      g[key] = copies.flatMap((m) => m.fresh || before.slice(m.from, m.from + m.count));
    }
    g.layout = layoutOf(items);
  }
  // Add a module at index (the end when there's none). A kind the guide already has, or a module of one's own (note:
  // its look from the dialog), goes in as an own section.
  // Add a module at index (the end when there's none). List modules (pictures, you need, steps, checks, mistakes) can
  // be on the page as often as wanted, each with its own items; a second warning, or a module of one's own (note: its
  // look from the dialog), goes in as an own section.
  function addModule(def, index, note = null) {
    const items = placed();
    const at = index === undefined || index === null ? items.length : index;
    const sliced = Boolean(SLICED[def.module]);
    const asNote = def.module === 'note' || (!sliced && hasModule(def));
    const item = {module: asNote ? 'note' : def.module, wide: WIDE[def.module]};
    if (asNote) item.fresh = note || {title: {...pair(), [lang()]: moduleText(def.module, 0)}, text: pair(), ...def.preset};
    else if (sliced) item.fresh = def.make();
    items.splice(at, 0, item);
    const noteIndex = items.slice(0, at).filter((m) => m.module === 'note').length;
    const offset = items.slice(0, at).filter((m) => m.module === def.module).reduce((n, m) => n + (m.fresh ? m.fresh.length : m.count), 0);
    const focus = asNote ? (label(item.fresh.title) ? `notes-${noteIndex}-text` : `notes-${noteIndex}-title`)
      : sliced ? (def.module === 'steps' ? `steps-${offset}-title` : def.module === 'figures' ? null : `${def.key}-${offset}`) : def.focus;
    saveGuide((g) => { if (!asNote && !sliced) g[def.key] = def.make(); withLayout(g, items); }, focus);
  }
  // The look of a module of one's own: icon, colour and form (text, bullets, numbered). For a new one (index null) it
  // also asks the heading, then adds it at dropAt.
  function lookDialog(index, dropAt = null) {
    const existing = index === null ? null : (current.guide.notes || [])[index];
    let icon = existing?.icon || 'star', color = existing?.color || 'violet', style = existing?.style || 'text';
    const heading = h('input', {value: label(existing?.title) || '', placeholder: t('noteTitle')});
    const preview = h('div', {class: 'kem-look-preview'});
    const drawPreview = () => preview.replaceChildren(h('span', {class: 'kem-tile-tone', 'data-tone': color}, svgIcon(icon)),
      h('strong', {text: heading.value.trim() || t('noteTitle')}));
    heading.addEventListener('input', drawPreview);
    const pick = (cls, values, current_, draw, set) => h('div', {class: cls}, values.map((v) => {
      const b = h('button', {type: 'button', class: 'kem-look-choice', 'aria-pressed': v === current_() ? 'true' : 'false', title: draw.title(v),
        'aria-label': draw.title(v), onclick: () => { set(v); b.parentElement.querySelectorAll('.kem-look-choice').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); drawPreview(); }},
        draw.body(v));
      return b;
    }));
    const icons = pick('kem-look-icons', NOTE_ICONS, () => icon, {title: (v) => v, body: (v) => svgIcon(v, 'kem-look-icon')}, (v) => { icon = v; });
    const colors = pick('kem-look-colors', NOTE_COLORS, () => color, {title: (v) => (T[lang()] || T.en).colors[v], body: (v) => h('span', {class: 'kem-swatch', 'data-tone': v})}, (v) => { color = v; });
    const forms = h('div', {class: 'kem-choice kem-choice-row3'}, [['text', t('formText')], ['list', t('formList')], ['numbered', t('formNumbered')]].map(([v, text]) =>
      h('label', {}, h('input', {type: 'radio', name: 'kemLookForm', checked: v === style, onchange: () => { style = v; }}), h('span', {text}))));
    drawPreview();
    const save = () => {
      closeDialog();
      const look = {icon, color, style};
      if (index === null) {
        addModule(MODULES.find((d) => d.module === 'note'), dropAt, {title: {...pair(), [lang()]: heading.value.trim()}, text: pair(), ...look});
      } else {
        saveGuide((g) => { Object.assign(g.notes[index], look); if (heading.value.trim()) setLang(g.notes[index], 'title', heading.value.trim()); });
      }
    };
    dialog(h('h2', {text: index === null ? t('customTitle') : t('moduleLook')}), preview,
      h('label', {class: 'kem-field'}, h('span', {text: t('noteTitle')}), heading),
      h('div', {class: 'kem-field'}, h('span', {text: t('iconLabel')}), icons),
      h('div', {class: 'kem-field'}, h('span', {text: t('colorLabel')}), colors),
      h('div', {class: 'kem-field'}, h('span', {text: t('formLabel')}), forms, h('small', {class: 'kem-note', text: t('formHint')})),
      actions(button(t('cancel'), closeDialog), button(index === null ? t('addIt') : t('save'), save, true)));
  }
  function moveModule(from, to) {
    const items = placed();
    const [item] = items.splice(from, 1);
    items.splice(Math.max(0, Math.min(to, items.length)), 0, item);
    if (items.every((m, i) => m.el === placed()[i].el)) return;  // dropped where it was
    saveGuide((g) => withLayout(g, items), null);
  }
  function toggleWide(index) {
    const items = placed();
    items[index].wide = !items[index].wide;
    saveGuide((g) => withLayout(g, items));
  }
  async function removeModule(index) {
    const items = placed();
    const item = items[index];
    const def = MODULES.find((d) => d.module === item.module);
    const g = current.guide;
    const value = item.module === 'note' ? {title: (g.notes || [])[item.note]?.title, text: (g.notes || [])[item.note]?.text}
      : item.module === 'sources' ? [...(g.sourceRefs || []), ...(g.externalRefs || [])] : g[def.key];
    const shownValue = SLICED[item.module] ? partOf(item) : value;
    if (filled(shownValue) && !(await ask(t('removeFieldTitle', {name: moduleText(item.module, 0)}), t('removeFieldText'), t('remove')))) return;
    items.splice(index, 1);
    saveGuide((x) => {
      if (item.module === 'sources') { delete x.sourceRefs; delete x.externalRefs; }
      else if (SLICED[item.module]) { if (!items.some((m) => m.module === item.module)) delete x[def.key]; }
      else if (item.module !== 'note') delete x[def.key];
      withLayout(x, items);
    });
  }
  function decorateModules() {
    const grid = moduleGrid();
    if (!grid) return;
    const items = placed();
    items.forEach((m, i) => {
      const name = moduleText(m.module === 'note' ? 'custom' : m.module, 0);
      const tool = (text, title, fn, extra = '') => h('button', {type: 'button', class: 'kem-mod-tool' + extra, title, 'aria-label': `${title}: ${name}`,
        onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); }}, text);
      const handle = h('button', {type: 'button', class: 'kem-mod-tool kem-mod-handle', title: t('dragModule'), 'aria-label': `${t('dragModule')}: ${name}`}, '⠿');
      handle.addEventListener('pointerdown', (e) => dragFrom(e, {label: name, source: m.el, drop: (to) => moveModule(i, to)}));
      handle.addEventListener('keydown', (e) => {  // without a mouse: arrow keys move the module
        const step = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0;
        if (!step) return;
        e.preventDefault();
        if (items[i + step]) moveModule(i, i + step);
      });
      m.el.append(h('div', {class: 'kem-mod-bar'}, h('span', {class: 'kem-mod-name', text: name}), handle,
        m.module === 'note' ? tool('◐', t('moduleLook'), () => lookDialog(m.note)) : null,
        tool(m.wide ? '½' : svgIcon('width', 'kem-width-icon'), m.wide ? t('makeNarrow') : t('makeWide'), () => toggleWide(i)),
        m.module === 'technical' ? null : tool('✕', t('removeModule'), () => removeModule(i), ' kem-mod-remove')));
    });
    grid.append(h('button', {type: 'button', class: 'kem-module-add', onclick: openPalette},
      h('strong', {text: '+ ' + t('addModule')}), h('span', {text: t('modulesHint')})));
  }

  // The palette: every kind of module, each as often as wanted (a second one of a kind is a module of one's own that
  // looks like it; pictures and sources gather in one module), a module of one's own, and the title card's small fields.
  const palette = h('aside', {class: 'kem-palette', hidden: true});
  document.body.append(palette);
  const closePalette = () => { palette.hidden = true; };
  function openPalette() {
    if (!current || current.located.readOnly) return;
    const tiles = MODULES.map((d) => {
      const present = d.module !== 'note' && hasModule(d);
      const single = present && d.module === 'sources';  // sources: already here, add to that one
      const name = moduleText(d.custom ? 'custom' : d.module, 0);
      const tile = h('button', {type: 'button', class: 'kem-palette-tile' + (single ? ' kem-tile-here' : '') + (d.custom ? ' kem-tile-custom' : ''),
        'data-module': d.module},
        h('span', {class: 'kem-tile-tone', 'data-tone': d.tone}, svgIcon(d.icon)),
        h('span', {class: 'kem-tile-text'}, h('strong', {text: name}),
          h('span', {text: single ? t('onPage') : moduleText(d.custom ? 'custom' : d.module, 1)}),
          present && !single ? h('em', {class: 'kem-tile-more', text: t('another')}) : null));
      const add = (to) => {
        closePalette();
        if (single) { placed().find((m) => m.module === d.module)?.el.scrollIntoView({behavior: 'smooth', block: 'center'}); return; }
        if (d.custom) lookDialog(null, to); else addModule(d, to);
      };
      tile.addEventListener('pointerdown', (e) => single ? null : dragFrom(e, {label: name, drop: (to) => add(to), click: () => add(null)}));
      if (single) tile.addEventListener('click', () => add(null));
      tile.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(null); } });
      return tile;
    });
    const small = FIELDS.filter((f) => ['summary', 'outcome', 'time', 'level'].includes(f.key) && !has(f.key)).map((f) =>
      h('button', {type: 'button', class: 'kem-chip', onclick: () => { closePalette(); saveGuide((x) => { x[f.key] = f.make(); }, f.key); }}, t(f.name)));
    palette.setAttribute('aria-label', t('modulesTitle'));
    palette.replaceChildren(...[  // (replaceChildren would write a left-out part as the text "null")
      h('header', {}, h('h2', {text: t('modulesTitle')}),
        h('button', {type: 'button', class: 'kem-mod-tool', title: t('close'), 'aria-label': t('close'), onclick: closePalette}, '✕')),
      h('p', {class: 'kem-note', text: t('modulesHint')}),
      h('div', {class: 'kem-palette-tiles'}, tiles),
      small.length ? h('div', {class: 'kem-palette-small'}, h('h3', {text: t('inTitleCard')}), h('div', {class: 'kem-chips'}, small)) : null,
    ].filter(Boolean));
    palette.hidden = false;
    palette.querySelector('.kem-palette-tile')?.focus();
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
      ghost = h('div', {class: 'kem-drag-ghost', text: name});
      marker = h('div', {class: 'kem-drop-marker', hidden: true});
      document.body.append(ghost, marker);
      document.documentElement.classList.add('kem-dragging');
      source?.classList.add('kem-drag-source');
      const edge = () => {  // near the top or bottom: scroll
        const box = scroller ? scroller.getBoundingClientRect() : {top: 0, bottom: innerHeight};
        const target = scroller || document.scrollingElement;
        if (lastY < box.top + 70) target.scrollTop -= 14;
        else if (lastY > box.bottom - 90) target.scrollTop += 14;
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
      document.documentElement.classList.remove('kem-dragging');
      source?.classList.remove('kem-drag-source');
      if (active && dropIt && spot) drop(spot.index);
      else if (!active && dropIt && click) click();
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
  }
  // Where a drop at (x, y) lands: before or after the nearest module (left/right for half-width ones).
  function dropSpot(x, y, source) {
    const grid = moduleGrid();
    if (!grid) return null;
    const items = placed().filter((m) => m.el !== source);
    if (!items.length) return {index: 0, rect: grid.getBoundingClientRect(), side: 'before', vertical: false};
    let best = null;
    items.forEach((m, k) => {
      const r = m.el.getBoundingClientRect();
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const d = Math.hypot(dx, dy);
      if (!best || d < best.d) best = {d, k, r};
    });
    const vertical = best.r.width < grid.getBoundingClientRect().width * 0.75;
    const before = vertical ? x < best.r.left + best.r.width / 2 : y < best.r.top + best.r.height / 2;
    return {index: before ? best.k : best.k + 1, rect: best.r, side: before ? 'before' : 'after', vertical};
  }
  function placeMarker(marker, spot) {
    marker.hidden = !spot;
    if (!spot) return;
    const r = spot.rect;
    Object.assign(marker.style, spot.vertical
      ? {left: `${spot.side === 'before' ? r.left - 7 : r.right + 3}px`, top: `${r.top}px`, width: '4px', height: `${r.height}px`}
      : {left: `${r.left}px`, top: `${spot.side === 'before' ? r.top - 7 : r.bottom + 3}px`, width: `${r.width}px`, height: '4px'});
  }

  // Sources --------------------------------------------------------------------------------------------------------
  function decorateSources() {
    const box = content.querySelector('[data-field="sources"]');
    if (!box || !(has('sourceRefs') || has('externalRefs'))) return;
    box.querySelectorAll('[data-ref]').forEach((el) => {
      const sid = el.getAttribute('data-ref');
      el.append(h('button', {type: 'button', class: 'kem-tool', title: t('remove'), 'aria-label': t('remove'), onclick: async () => {
        await saveChain;
        try { await post('/source/remove', {pack: current.located.pack, category: current.located.category, guide: current.located.id, sourceId: sid}); reloadKeepingPlace(); }
        catch (err) { toast(err.message, true); }
      }}, '✕'));
    });
    box.append(h('button', {type: 'button', class: 'kem-add', onclick: sourceDialog}, '+ ' + t('addSource')));
  }
  async function sourceDialog() {
    const loc = current.located;
    let known = {sources: [], verificationSources: []};
    try { known = await get('/sources', {pack: loc.pack}); } catch (_) { /* none yet */ }
    let kind = 'document';
    const pick = h('select', {}, h('option', {value: ''}, t('newSource')),
      [...known.sources, ...known.verificationSources].map((x) => h('option', {value: x.id}, label(x.title) || x.id)));
    const title = h('input', {});
    const author = h('input', {});
    const year = h('input', {inputmode: 'numeric'});
    const url = h('input', {type: 'url', placeholder: 'https://'});
    const pages = h('input', {placeholder: '12–14'});
    const note = h('input', {});
    const file = h('input', {type: 'file', accept: 'application/pdf'});
    let remembered = {};
    try { remembered = JSON.parse(localStorage.getItem(PICTURE_KEY) || '{}'); } catch (_) { /* none */ }
    const fileAuthor = h('input', {value: remembered.author || ''});
    const fileOrigin = h('input', {value: remembered.source || ''});
    const fileLicence = h('select', {}, [...OPEN_LICENCES, t('privateLicence')].map((l) => h('option', {value: l, selected: l === (remembered.licence || 'CC BY-SA 4.0')}, l)));
    const pdfBox = h('div', {class: 'kem-subform', hidden: true}, h('p', {class: 'kem-note', text: t('pdfNeeds')}),
      h('label', {class: 'kem-field'}, h('span', {text: t('author')}), fileAuthor),
      h('label', {class: 'kem-field'}, h('span', {text: t('origin')}), fileOrigin),
      h('label', {class: 'kem-field'}, h('span', {text: t('licence')}), fileLicence));
    file.addEventListener('change', () => { pdfBox.hidden = !file.files[0]; });
    const fieldOf = (name, control) => h('label', {class: 'kem-field'}, h('span', {text: name}), control);
    const newBox = h('div', {class: 'kem-subform'});
    const drawNew = () => newBox.replaceChildren(
      h('div', {class: 'kem-choice kem-choice-row'}, ...[['document', t('kindDocument')], ['website', t('kindWebsite')]].map(([value, text]) =>
        h('label', {}, h('input', {type: 'radio', name: 'kemSourceKind', checked: kind === value, onchange: () => { kind = value; drawNew(); }}), h('span', {text})))),
      fieldOf(t('sourceTitle'), title), fieldOf(kind === 'website' ? t('organization') : t('authorOfSource'), author), fieldOf(t('year'), year),
      kind === 'website' ? fieldOf(t('address'), url) : fieldOf(t('pdfOptional'), file), ...(kind === 'website' ? [] : [pdfBox]));
    drawNew();
    pick.addEventListener('change', () => { newBox.hidden = Boolean(pick.value); });
    const error = h('p', {class: 'kem-error', hidden: true});
    const go = button(t('save'), async () => {
      go.disabled = true;
      error.hidden = true;
      try {
        const body = {pack: loc.pack, category: loc.category, guide: loc.id, lang: lang(), note: note.value, pages: pages.value};
        if (pick.value) body.sourceId = pick.value;
        else {
          Object.assign(body, {kind, title: title.value, author: author.value, year: year.value, url: url.value});
          const picked = kind === 'document' ? file.files[0] : null;
          if (picked) {
            if (picked.size > MAX_PICTURE) throw new Error(t('tooBig'));
            const lic = fileLicence.value === t('privateLicence') ? 'private (not shareable)' : fileLicence.value;
            try { localStorage.setItem(PICTURE_KEY, JSON.stringify({author: fileAuthor.value.trim(), source: fileOrigin.value.trim(), licence: fileLicence.value})); } catch (_) { /* fine */ }
            const data = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '');
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(picked);
            });
            body.file = {name: picked.name, data, author: fileAuthor.value, source: fileOrigin.value, licence: lic};
          }
        }
        await saveChain;
        await post('/source/add', body);
        closeDialog();
        reloadKeepingPlace();
      } catch (err) { error.textContent = err.message; error.hidden = false; go.disabled = false; }
    }, true);
    dialog(h('h2', {text: t('addSource')}), fieldOf(t('sourcePick'), pick), newBox,
      fieldOf(t('pages'), pages), fieldOf(t('sourceNote'), note), error, actions(button(t('cancel'), closeDialog), go));
  }

  // Pictures ----------------------------------------------------------------------------------------------------
  function decorateFigures(m, k) {
    const box = m.el.querySelector('.kh-guide-figures');
    if (!box) return;
    const all = current.guide.figures || [];
    const figs = partOf(m);
    [...box.querySelectorAll(':scope > figure')].forEach((fig, at) => {
      const i = m.from + at;  // the picture's place in the guide's list
      if (!all[i]) return;
      const cap = fig.querySelector('figcaption');
      inline(cap, all[i].alt, (v) => quickSave((x) => setLang(x.figures[i], 'alt', v)), {name: t('alt'), focusKey: `figures-${i}-alt`});
      [...fig.querySelectorAll('.kh-figure-legend li')].forEach((li, j) => {
        const leg = all[i].legend || [];
        inline(li.querySelector('p'), leg[j], (v) => quickSave((x) => setLang(x.figures[i].legend, j, v)), {name: t('legend'), focusKey: `figures-${i}-legend-${j}`});
        li.append(itemTools(leg, j, (fn) => saveGuide((x) => { fn(x.figures[i].legend); if (!x.figures[i].legend.length) delete x.figures[i].legend; })));
      });
      fig.append(h('div', {class: 'kem-figure-tools'},
        button(t('replace'), () => pictureDialog(i)),
        button('+ ' + t('labels'), () => saveGuide((x) => { (x.figures[i].legend = x.figures[i].legend || []).push(pair()); },
          `figures-${i}-legend-${(all[i].legend || []).length}`)),
        figs.length > 1 ? itemTools(figs, at, (fn) => editPart(k, fn)) : null,
        button(t('remove'), async () => { if (await ask(t('removePicture'), '', t('remove'))) editPart(k, (arr) => { arr.splice(at, 1); }); })));
      dropTarget(fig, (file) => pictureDialog(i, file));
    });
    const slot = h('div', {role: 'button', tabindex: '0', class: 'kem-picture-slot', onclick: () => pictureDialog(null, null, k),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pictureDialog(null, null, k); } }},
      h('strong', {text: '+ ' + t('addPicture')}), h('span', {text: t('dropHere')}));
    dropTarget(slot, (file) => pictureDialog(null, file, k));
    box.append(slot);
  }
  function dropTarget(el, onFile) {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('kem-drag'); });
    el.addEventListener('dragleave', () => el.classList.remove('kem-drag'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('kem-drag');
      const file = e.dataTransfer?.files?.[0];
      if (file) onFile(file);
    });
  }
  // index: the picture to replace; otherwise the new one goes at the end of the pictures module `copy` (its place on the page).
  function pictureDialog(index, droppedFile, copy = null) {
    const replacing = index !== null && index !== undefined;
    let remembered = {};
    try { remembered = JSON.parse(localStorage.getItem(PICTURE_KEY) || '{}'); } catch (_) { /* none */ }
    const file = h('input', {type: 'file', accept: 'image/jpeg,image/png,image/webp,image/svg+xml'});
    const author = h('input', {value: remembered.author || ''});
    const origin = h('input', {value: remembered.source || ''});
    const otherName = h('input', {placeholder: t('licenceName'), hidden: remembered.licence && !OPEN_LICENCES.includes(remembered.licence) ? null : true,
      value: remembered.licence && !OPEN_LICENCES.includes(remembered.licence) ? remembered.licence : ''});
    const licence = h('select', {onchange: () => { otherName.hidden = licence.value !== 'other'; }},
      OPEN_LICENCES.map((l) => h('option', {value: l, selected: l === (remembered.licence || 'CC BY-SA 4.0')}, l)),
      h('option', {value: 'other', selected: remembered.licence && !OPEN_LICENCES.includes(remembered.licence)}, t('otherLicence')));
    const alt = h('input', {value: replacing ? (current.guide.figures[index].alt?.[lang()] || '') : ''});
    const error = h('p', {class: 'kem-error', hidden: true});
    const go = button(t('save'), async () => {
      const picked = droppedFile || file.files[0];
      const lic = licence.value === 'other' ? otherName.value.trim() : licence.value;
      const show = (text) => { error.textContent = text; error.hidden = false; };
      if (!picked || !author.value.trim() || !origin.value.trim() || !lic) return show(t('pictureNeeds'));
      if (picked.size > MAX_PICTURE) return show(t('tooBig'));
      go.disabled = true;
      toast(t('uploading'));
      try {
        localStorage.setItem(PICTURE_KEY, JSON.stringify({author: author.value.trim(), source: origin.value.trim(), licence: lic}));
      } catch (_) { /* fine */ }
      try {
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '');
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(picked);
        });
        const up = await post('/image/upload', {pack: current.located.pack, category: current.located.category,
          guide: current.located.id, name: picked.name, data, author: author.value, source: origin.value, licence: lic});
        closeDialog();
        const added = {src: up.url, alt: {...pair(), [lang()]: alt.value.trim()}, kind: 'original-diagram', file: up.file};
        if (!replacing && copy !== null && placed()[copy]) { await editPart(copy, (arr) => arr.push(added)); return; }
        await saveGuide((x) => {
          x.figures = x.figures || [];
          if (replacing) {
            x.figures[index].file = up.file;
            x.figures[index].src = up.url;
            setLang(x.figures[index], 'alt', alt.value.trim());
          } else {
            x.figures.push(added);
          }
        });
      } catch (err) { show(err.message); go.disabled = false; }
    }, true);
    dialog(h('h2', {text: replacing ? t('replaceTitle') : t('pictureTitle')}),
      droppedFile ? h('p', {class: 'kem-note', text: droppedFile.name}) : h('label', {class: 'kem-field'}, h('span', {text: t('pictureFile')}), file),
      h('label', {class: 'kem-field'}, h('span', {text: t('alt')}), alt),
      h('label', {class: 'kem-field'}, h('span', {text: t('author')}), author),
      h('label', {class: 'kem-field'}, h('span', {text: t('origin')}), origin),
      h('label', {class: 'kem-field'}, h('span', {text: t('licence')}), licence), otherName,
      h('p', {class: 'kem-note', text: t('pictureNeeds')}), error, actions(button(t('cancel'), closeDialog), go));
  }

  // Section pages: add a guide ----------------------------------------------------------------------------------
  function decorateSection(route) {
    const panel = content.querySelector('.kh-section-page-grid > .kh-page-panel');
    if (!panel) return;
    const add = h('div', {role: 'button', tabindex: '0', class: 'kem-add-guide',
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }, onclick: () => {
      const title = h('input', {});
      const error = h('p', {class: 'kem-error', hidden: true});
      const create = async () => {
        if (!title.value.trim()) return;
        try {
          const r = await post('/guide/create', {category: route.category, section: route.section, title: title.value, lang: lang()});
          closeDialog();
          store.set(SCROLL_KEY, null);
          location.hash = `#/guide/${r.category}/${r.id}`;
          location.reload();
        } catch (err) { error.textContent = err.message; error.hidden = false; }
      };
      title.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
      dialog(h('h2', {text: t('addGuide')}), h('p', {class: 'kem-note', text: t('addGuideLead')}),
        h('label', {class: 'kem-field'}, h('span', {text: t('guideTitle')}), title), error,
        actions(button(t('cancel'), closeDialog), button(t('create'), create, true)));
    }}, h('strong', {text: '+ ' + t('addGuide')}), h('span', {text: t('addGuideLead')}));
    // In the list of guides; on a section without guides above the "No guides yet" notice.
    const grid = panel.querySelector('.kh-guide-grid');
    const heading = panel.querySelector('.kh-section-heading');
    if (grid) grid.prepend(add); else if (heading) heading.after(add); else panel.prepend(add);
  }
  // "All guides" with none yet: a start card above the notice.
  function decorateAllGuides() {
    if (content.querySelector('.kh-guide-card')) return;
    const panel = content.querySelector('.kh-page-panel');
    const add = bigCard('+ ' + t('startWriting'), t('startWritingHint'), () => newGuideDialog());
    const empty = panel?.querySelector('.kh-empty-state');
    if (empty) empty.before(add); else (panel || content).append(add);
  }

  // Shelves, sections and pages ----------------------------------------------------------------------------------
  let shelfCache = null;
  async function shelfData() {
    if (!shelfCache) shelfCache = await get('/shelves');
    return shelfCache;
  }
  const iconSvg = (name) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'kh-icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#kh-icon-${name}`);
    svg.append(use);
    return svg;
  };
  function goTo(hash) {
    store.set(SCROLL_KEY, null);
    location.hash = hash;
    location.reload();
  }
  function shelfSelect(data, selected) {
    const groups = new Map(data.groups.map((g) => [g.id, g]));
    const select = h('select', {});
    for (const g of data.groups) {
      const items = data.shelves.filter((s) => s.group === g.id);
      if (!items.length) continue;
      select.append(h('optgroup', {label: label(g.title)}, items.map((s) =>
        h('option', {value: s.id, selected: s.id === selected}, label(s.title)))));
    }
    const loose = data.shelves.filter((s) => !groups.has(s.group));
    if (loose.length) select.append(h('optgroup', {label: '…'}, loose.map((s) => h('option', {value: s.id, selected: s.id === selected}, label(s.title)))));
    return select;
  }
  function formDialog(title, lead, fields, onCreate) {
    const error = h('p', {class: 'kem-error', hidden: true});
    const go = button(t('next'), async () => {
      go.disabled = true;
      error.hidden = true;
      try { await onCreate(); } catch (err) { error.textContent = err.message; error.hidden = false; go.disabled = false; }
    }, true);
    dialog(h('h2', {text: title}), lead ? h('p', {class: 'kem-note', text: lead}) : null, ...fields, error,
      actions(button(t('cancel'), closeDialog), go));
    card.querySelectorAll('input').forEach((input) => input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); }));
  }
  const field = (name, control, hint) => h('label', {class: 'kem-field'}, h('span', {text: name}), control, hint ? h('small', {text: hint}) : null);
  const where = () => {
    const r = routeNow();
    if (r.category) return {shelf: r.category, section: r.section || (current?.guide?.sectionId) || ''};
    const m = location.hash.match(/^#\/category\/([^/]+)/);
    return {shelf: m ? decodeURIComponent(m[1]) : '', section: ''};
  };

  async function newGuideDialog(preShelf, preSection) {
    const data = await shelfData();
    const here = where();
    const shelfSel = shelfSelect(data, preShelf || here.shelf || data.shelves[0]?.id);
    const sectionSel = h('select', {});
    const newName = h('input', {});
    const newBox = field(t('sectionName'), newName);
    const fill = () => {
      const shelf = data.shelves.find((x) => x.id === shelfSel.value);
      sectionSel.replaceChildren(...(shelf?.sections || []).map((sec) =>
        h('option', {value: sec.id, selected: sec.id === (preSection || here.section)}, label(sec.title))),
        h('option', {value: '__new'}, t('newSectionOption')));
      newBox.hidden = sectionSel.value !== '__new';
    };
    shelfSel.addEventListener('change', () => { preSection = ''; fill(); });
    sectionSel.addEventListener('change', () => { newBox.hidden = sectionSel.value !== '__new'; });
    fill();
    const title = h('input', {});
    formDialog(t('startWriting'), t('startWritingHint'), [field(t('shelf'), shelfSel), field(t('section'), sectionSel), newBox,
      field(t('guideTitle'), title)], async () => {
      if (!title.value.trim()) throw new Error(t('guideTitle'));
      let section = sectionSel.value;
      if (section === '__new') {
        if (!newName.value.trim()) throw new Error(t('sectionName'));
        section = (await post('/section/create', {category: shelfSel.value, title: newName.value, lang: lang()})).section;
      }
      const r = await post('/guide/create', {category: shelfSel.value, section, title: title.value, lang: lang()});
      goTo(`#/guide/${r.category}/${r.id}`);
    });
  }
  async function newSectionDialog(preShelf) {
    const data = await shelfData();
    const shelfSel = shelfSelect(data, preShelf || where().shelf || data.shelves[0]?.id);
    const name = h('input', {});
    const desc = h('input', {});
    formDialog(t('newSection'), t('newSectionHint'), [field(t('shelf'), shelfSel), field(t('name'), name), field(t('description'), desc)], async () => {
      const r = await post('/section/create', {category: shelfSel.value, title: name.value, description: desc.value, lang: lang()});
      goTo(`#/category/${r.category}/overview`);
    });
  }
  async function newPageDialog(preShelf) {
    const data = await shelfData();
    const shelfSel = shelfSelect(data, preShelf || where().shelf || data.shelves[0]?.id);
    const name = h('input', {});
    formDialog(t('newPage'), t('newPageHint'), [field(t('shelf'), shelfSel), field(t('pageTitle'), name)], async () => {
      const r = await post('/page/create', {category: shelfSel.value, title: name.value, lang: lang()});
      goTo(`#/category/${r.category}/page-${r.page}`);
    });
  }
  async function newShelfDialog() {
    const data = await shelfData();
    const name = h('input', {});
    const desc = h('input', {});
    const group = h('select', {}, data.groups.map((g) => h('option', {value: g.id}, label(g.title))));
    let chosen = 'guides';
    const icons = h('div', {class: 'kem-icons'}, ['guides', 'water', 'fire', 'shelter', 'food', 'knot', 'navigation', 'tools',
      'communications', 'plant', 'mushroom', 'tracking', 'weather', 'gardening', 'livestock', 'construction', 'clothing',
      'radiation', 'energy', 'electrical', 'measurement', 'planning', 'sanitation', 'care', 'security', 'lexicon', 'table',
      'folder', 'media', 'pin'].map((name) => h('button', {type: 'button', class: 'kem-icon-choice', 'aria-pressed': name === chosen ? 'true' : 'false',
      title: name, onclick: (e) => {
        chosen = name;
        icons.querySelectorAll('.kem-icon-choice').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', 'true');
      }}, iconSvg(name))));
    formDialog(t('newShelf'), t('newShelfHint'), [field(t('shelfName'), name), field(t('group'), group),
      h('div', {class: 'kem-field'}, h('span', {text: t('icon')}), icons), field(t('description'), desc)], async () => {
      const r = await post('/shelf/create', {title: name.value, group: group.value, icon: chosen, description: desc.value, lang: lang()});
      goTo(`#/category/${r.category}/overview`);
    });
  }
  function newMenu() {
    const choice = (title, hint, fn) => h('button', {type: 'button', class: 'kem-menu-choice', onclick: () => { closeDialog(); fn(); }},
      h('strong', {text: title}), h('span', {text: hint}));
    dialog(h('h2', {text: t('newWhat')}), h('div', {class: 'kem-menu'},
      choice(t('newGuide'), t('newGuideHint'), () => newGuideDialog()),
      choice(t('newSection'), t('newSectionHint'), () => newSectionDialog()),
      choice(t('newPage'), t('newPageHint'), () => newPageDialog()),
      choice(t('newShelf'), t('newShelfHint'), () => newShelfDialog())),
      actions(button(t('cancel'), closeDialog)));
  }
  function bigCard(title, hint, onclick) {
    return h('div', {role: 'button', tabindex: '0', class: 'kem-add-guide', onclick,
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onclick(); } }},
      h('strong', {text: title}), h('span', {text: hint}));
  }

  function decorateDashboard() {
    const target = content.querySelector('.kh-page-panel, section, div');
    const cardEl = bigCard('+ ' + t('startWriting'), t('startWritingHint'), () => newGuideDialog());
    cardEl.classList.add('kem-start-card');
    if (target) target.before(cardEl); else content.prepend(cardEl);
  }

  async function decorateShelf(categoryId, tab) {
    const data = await shelfData();
    const shelf = data.shelves.find((x) => x.id === categoryId);
    if (!shelf) return;
    // The hero: name (shelves you made) and the "about" text (any shelf)
    const hero = content.querySelector('.kh-page-hero');
    const title = hero?.querySelector('h2');
    if (title && shelf.custom && shelf.mine) {
      title.classList.add('kem-text');
      title.append(pencil(t('shelfName'), () => editText(t('shelfName'), shelf.title, {
        onSave: async (v) => { await post('/shelf/update', {category: categoryId, title: v, lang: lang()}); reloadKeepingPlace(); }})));
    }
    const intro = hero?.querySelector('.kh-intro-detail');
    if (intro) {
      intro.open = true;
      const p = intro.querySelector('p');
      if (p) {
        p.classList.add('kem-text');
        if (!p.textContent.trim()) p.setAttribute('data-kem-empty', t('empty'));
        p.append(pencil(t('shelfIntro'), () => editText(t('shelfIntro'), {[lang()]: p.firstChild?.textContent || ''}, {multiline: true,
          onSave: async (v) => { await post('/shelf/update', {category: categoryId, intro: v, lang: lang()}); reloadKeepingPlace(); }})));
      }
    }
    // The tabs: + Page
    const nav = content.querySelector('.kh-tabs');
    if (nav) nav.append(h('button', {type: 'button', class: 'kh-tab kem-tab-add', onclick: () => newPageDialog(categoryId)}, t('addPage')));
    if (tab === 'overview') {
      const grid = content.querySelector('.kh-subsection-grid');
      grid?.querySelectorAll(':scope > .kh-section-card').forEach((cardEl) => {
        const sid = (cardEl.getAttribute('data-route') || '').split('/').pop();
        const sec = shelf.sections.find((x) => x.id === sid);
        if (!sec) return;
        const stop = (fn) => (e) => { e.preventDefault(); e.stopPropagation(); fn(); };
        const tools = h('div', {class: 'kem-card-tools'},
          h('span', {role: 'button', tabindex: '0', class: 'kem-chip kem-chip-main', onclick: stop(() => newGuideDialog(categoryId, sid))}, t('addGuideHere')),
          h('span', {role: 'button', tabindex: '0', class: 'kem-chip', onclick: stop(() => editText(t('describe'), {[lang()]: cardEl.querySelector('p')?.textContent || ''}, {multiline: true,
            onSave: async (v) => { await post('/section/update', {category: categoryId, section: sid, description: v, lang: lang()}); reloadKeepingPlace(); }}))}, '✎ ' + t('describe')),
          sec.custom && sec.mine ? h('span', {role: 'button', tabindex: '0', class: 'kem-chip', onclick: stop(() => editText(t('rename'), sec.title, {
            onSave: async (v) => { await post('/section/update', {category: categoryId, section: sid, title: v, lang: lang()}); reloadKeepingPlace(); }}))}, t('rename')) : null,
          sec.custom && sec.mine ? h('span', {role: 'button', tabindex: '0', class: 'kem-chip', onclick: stop(async () => {
            if (!(await ask(t('deleteSection'), t('deleteSectionText'), t('remove')))) return;
            try { await post('/section/delete', {category: categoryId, section: sid}); reloadKeepingPlace(null, true); } catch (err) { toast(err.message, true); }
          })}, '✕') : null);
        cardEl.append(tools);
      });
      const add = bigCard(t('addSection'), t('addSectionHint'), () => newSectionDialog(categoryId));
      if (grid) grid.append(add); else content.append(add);
    }
    if (tab === 'guides') {
      const panel = content.querySelector('.kh-page-panel');
      const add = bigCard('+ ' + t('startWriting'), t('startWritingHint'), () => newGuideDialog(categoryId));
      if (panel) panel.prepend(add); else content.append(add);
    }
    if (tab.startsWith('page-')) await decoratePage(categoryId, tab.slice(5));
    if (tab === 'lexicon') await decorateLexicon(categoryId);
    shelfContext = {shelf, categoryId};
  }
  let shelfContext = null;

  async function decorateLexicon(categoryId) {
    let entries = [];
    try { entries = (await get('/lexicon', {category: categoryId})).entries || []; } catch (_) { return; }
    const send = (list) => post('/lexicon/save', {category: categoryId, entries: list});
    content.querySelectorAll('.kh-term-card').forEach((cardEl) => {
      const id = (cardEl.id || '').replace(/^term-/, '');
      const i = entries.findIndex((e) => e.id === id);
      if (i < 0) return;
      const change = (part, v) => { entries[i][part] = {...pair(), ...(entries[i][part] || {}), [lang()]: v};
        backgroundSave(async () => {
          const saved = await send(JSON.parse(JSON.stringify(entries)));
          (saved.entries || []).forEach((e, k) => { if (entries[k]) entries[k].id = e.id; });  // a new term's id follows its name
          return saved;
        }); };
      inline(cardEl.querySelector('h3'), entries[i].title, (v) => change('title', v), {name: t('term'), focusKey: `term-${i}-title`});
      inline(cardEl.querySelector('p'), entries[i].definition, (v) => change('definition', v), {name: t('definition'), focusKey: `term-${i}-definition`});
      cardEl.querySelector('code')?.remove();
      cardEl.append(itemTools(entries, i, async (fn) => {
        const next = JSON.parse(JSON.stringify(entries));
        fn(next);
        await saveChain;
        try { await send(next); reloadKeepingPlace(); } catch (err) { toast(err.message, true); }
      }));
    });
    const add = bigCard(t('addTerm'), t('addTermHint'), async () => {
      await saveChain;
      try {
        await send([...entries, {title: pair(), definition: pair()}]);
        reloadKeepingPlace(`term-${entries.length}-title`);
      } catch (err) { toast(err.message, true); }
    });
    const grid = content.querySelector('.kh-lexicon-content-grid');
    if (grid) grid.append(add); else (content.querySelector('.kh-page-panel') || content).append(add);
  }

  async function decoratePage(categoryId, pageId) {
    let data;
    try { data = await get('/page', {category: categoryId, id: pageId}); } catch (_) { return; }
    const panel = content.querySelector('.kh-free-page');
    if (!panel) return;
    if (!data.mine) {
      panel.prepend(h('p', {class: 'kem-note kem-warn-note', text: t('communityPage')}));
      return;
    }
    const page = data.page;
    const savePage = async (change, focus) => {
      await saveChain;
      const copy = JSON.parse(JSON.stringify(page));
      change(copy);
      document.documentElement.classList.add('kem-saving');
      try { await post('/page/save', {category: categoryId, page: copy}); reloadKeepingPlace(focus); }
      catch (err) { document.documentElement.classList.remove('kem-saving'); toast(t('failed', {error: err.message}), true); }
    };
    const typed = (change) => { change(page); backgroundSave(() => post('/page/save', {category: categoryId, page: JSON.parse(JSON.stringify(page))})); };
    inline(panel.querySelector('.kh-free-page-title'), page.title, (v) => typed((x) => setLang(x, 'title', v)), {name: t('pageTitle')});
    const blocks = page.blocks || [];
    panel.querySelectorAll('.kh-page-block').forEach((el) => {
      const i = Number(el.getAttribute('data-block'));
      const block = blocks[i];
      if (!block) return;
      if (block.type === 'image') {
        inline(el.querySelector('figcaption'), block.alt, (v) => typed((x) => setLang(x.blocks[i], 'alt', v)), {name: t('alt')});
      } else {
        inline(el, block.text, (v) => typed((x) => setLang(x.blocks[i], 'text', v)),
          {name: block.type === 'heading' ? t('heading') : t('text'), keepLines: block.type === 'text', focusKey: `block-${i}`});
      }
      el.append(itemTools(blocks, i, (fn) => savePage((x) => fn(x.blocks))));
    });
    const addText = (type) => savePage((x) => { x.blocks.push({type, text: pair()}); }, `block-${blocks.length}`);
    const adds = h('div', {class: 'kem-page-adds'},
      h('button', {type: 'button', class: 'kem-add', onclick: () => addText('heading')}, t('addHeading')),
      h('button', {type: 'button', class: 'kem-add', onclick: () => addText('text')}, t('addText')),
      h('button', {type: 'button', class: 'kem-add', onclick: () => pagePictureDialog(categoryId, savePage)}, t('addImage')),
      h('button', {type: 'button', class: 'kem-add kem-add-danger', onclick: async () => {
        if (!(await ask(t('deletePageTitle'), t('deletePageText'), t('deletePage')))) return;
        try { await post('/page/delete', {category: categoryId, id: pageId}); goTo(`#/category/${categoryId}/overview`); }
        catch (err) { toast(err.message, true); }
      }}, t('deletePage')));
    panel.append(adds);
    dropTarget(panel, (file) => pagePictureDialog(categoryId, savePage, file));
  }

  function pagePictureDialog(categoryId, savePage, droppedFile) {
    let remembered = {};
    try { remembered = JSON.parse(localStorage.getItem(PICTURE_KEY) || '{}'); } catch (_) { /* none */ }
    const file = h('input', {type: 'file', accept: 'image/jpeg,image/png,image/webp,image/svg+xml'});
    const author = h('input', {value: remembered.author || ''});
    const origin = h('input', {value: remembered.source || ''});
    const licence = h('select', {}, OPEN_LICENCES.map((l) => h('option', {value: l, selected: l === (remembered.licence || 'CC BY-SA 4.0')}, l)));
    const alt = h('input', {});
    const error = h('p', {class: 'kem-error', hidden: true});
    const go = button(t('save'), async () => {
      const picked = droppedFile || file.files[0];
      const show = (text) => { error.textContent = text; error.hidden = false; };
      if (!picked || !author.value.trim() || !origin.value.trim()) return show(t('pictureNeeds'));
      if (picked.size > MAX_PICTURE) return show(t('tooBig'));
      go.disabled = true;
      try { localStorage.setItem(PICTURE_KEY, JSON.stringify({author: author.value.trim(), source: origin.value.trim(), licence: licence.value})); } catch (_) { /* fine */ }
      try {
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '');
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(picked);
        });
        const up = await post('/page/image', {category: categoryId, name: picked.name, data, author: author.value, source: origin.value, licence: licence.value});
        closeDialog();
        await savePage((x) => { x.blocks.push({type: 'image', src: up.src, alt: {...pair(), [lang()]: alt.value.trim()}}); });
      } catch (err) { show(err.message); go.disabled = false; }
    }, true);
    dialog(h('h2', {text: t('pictureTitle')}),
      droppedFile ? h('p', {class: 'kem-note', text: droppedFile.name}) : field(t('pictureFile'), file),
      field(t('alt'), alt), field(t('author'), author), field(t('origin'), origin), field(t('licence'), licence),
      h('p', {class: 'kem-note', text: t('pictureNeeds')}), error, actions(button(t('cancel'), closeDialog), go));
  }

  // Share and get guides ----------------------------------------------------------------------------------------
  async function qr(text) {
    try {
      const r = await fetch('/api/transfer/qr', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text})});
      if (!r.ok) return null;
      const box = h('div', {class: 'kem-qr'});
      box.innerHTML = await r.text();
      return box;
    } catch (_) { return null; }
  }
  async function shareDialog() {
    let packs = [];
    try { packs = (await get('/packs')).packs || []; } catch (err) { toast(err.message, true); return; }
    const mine = packs.find((p) => p.id === 'my-guides');
    const loc = current?.located;
    const options = [];
    if (loc && !loc.readOnly) options.push({value: 'guide', label: t('thisGuide'), pack: loc.pack});
    if (loc && !loc.readOnly) {
      const owner = packs.find((p) => p.id === loc.pack);
      options.push({value: 'category', label: t('thisShelf', {pack: label(owner?.title) || loc.pack}), pack: loc.pack});
    }
    if (mine) options.push({value: 'pack', label: t('allMine', {pack: label(mine.title)}), pack: 'my-guides'});
    if (!options.length) { toast(t('noShareable'), true); return; }
    let choice = options[0];
    const name = h('input', {value: choice.value === 'guide' ? label(current.guide.title) : ''});
    const radios = h('div', {class: 'kem-choice'}, options.map((o, i) => h('label', {},
      h('input', {type: 'radio', name: 'kemShare', checked: i === 0, onchange: () => {
        choice = o;
        name.value = o.value === 'guide' ? label(current.guide.title) : '';
      }}), h('span', {text: o.label}))));
    const result = h('div', {class: 'kem-result'});
    const error = h('p', {class: 'kem-error', hidden: true});
    const make = button(t('makeFile'), async () => {
      const title = name.value.trim();
      if (!title) { name.focus(); return; }
      const id = title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'guides';
      make.disabled = true;
      make.textContent = t('making');
      error.hidden = true;
      try {
        const body = {pack: choice.pack, scope: choice.value, mode: 'shareable', id, title, toFiles: true};
        if (choice.value !== 'pack') { body.category = loc.category; body.guide = loc.id; }
        const r = await post('/export', body);
        let host = location.host;
        if (/^(localhost|127\.|\[::1\])/.test(location.hostname)) {
          const addresses = (await get('/addresses').catch(() => ({}))).addresses || [];
          if (addresses[0]) host = addresses[0];
        }
        const fileUrl = `${location.protocol}//${host}${r.download}`;
        let formUrl = '';
        try { formUrl = (await get('/community')).shareUrl || ''; } catch (_) { /* offline */ }
        const [qrFile, qrForm] = await Promise.all([qr(fileUrl), formUrl ? qr(formUrl) : null]);
        result.replaceChildren(...[
          h('p', {}, h('strong', {text: r.name})), r.leftOut ? h('p', {class: 'kem-note', text: t('leftOut', {n: r.leftOut})}) : null,
          r.drafts ? h('p', {class: 'kem-note kem-draft-note', text: choice.value === 'guide' ? t('draftShared') : t('draftsShared', {n: r.drafts})}) : null,
          h('div', {class: 'kem-steps'},
            h('section', {}, h('h3', {text: t('step1')}), qrFile, h('p', {class: 'kem-note', text: t('step1Hint')}),
              h('a', {class: 'cf-btn', href: r.download, download: r.name}, t('download'))),
            formUrl ? h('section', {}, h('h3', {text: t('step2')}), qrForm, h('p', {class: 'kem-note', text: t('step2Hint')}),
              h('a', {class: 'cf-btn', href: formUrl, target: '_blank', rel: 'noopener'}, t('openForm'))) : null)].filter(Boolean));
        make.hidden = true;
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        make.disabled = false;
        make.textContent = t('makeFile');
      }
    }, true);
    dialog(h('h2', {text: t('shareTitle')}), h('p', {class: 'kem-note', text: t('shareLead')}),
      h('div', {class: 'kem-field'}, h('span', {text: t('shareWhat')}), radios),
      h('label', {class: 'kem-field'}, h('span', {text: t('shareName')}), name, h('small', {text: t('shareNameHint')})),
      error, result, actions(button(t('close'), closeDialog), make));
  }
  async function getGuidesDialog() {
    let data;
    try { data = await get('/community'); } catch (err) { toast(err.message, true); return; }
    const count = (e) => e.kind === 'medical' ? `${e.protocols} ${t('protocols')}` : (e.guides === 1 ? t('guides1') : t('guidesN', {n: e.guides}));
    const rows = (data.packs || []).map((e) => h('div', {class: 'kem-row'},
      h('span', {}, h('strong', {text: label(e.title) || e.id}), ` · ${count(e)} · ${e.version}`, h('br'), h('small', {text: label(e.description)})),
      e.state === 'new' || e.state === 'update'
        ? button(e.state === 'update' ? t('update', {v: e.version}) : t('install'), async (ev) => {
            ev.currentTarget.disabled = true;
            try { await post('/community/install', {id: e.id}); closeDialog(); reloadKeepingPlace(null, true); }
            catch (err) { toast(err.message, true); ev.currentTarget.disabled = false; }
          }, true)
        : h('span', {class: 'kem-note', text: e.state === 'taken' ? t('taken') : t('installed')})));
    dialog(h('h2', {text: t('getTitle')}), h('p', {class: 'kem-note', text: t('getLead')}),
      !data.reachable ? h('p', {text: t('offline')}) : rows.length ? h('div', {class: 'kem-rows'}, rows) : h('p', {text: t('none')}),
      actions(button(t('close'), closeDialog)));
  }

  // The bar -----------------------------------------------------------------------------------------------------
  function renderBar() {
    bar.hidden = !on;
    if (!on) return;
    const loc = current?.located;
    const guideButtons = [];
    if (loc && !loc.readOnly) {
      guideButtons.push(button(t('undo'), async () => {
        try {
          const versions = (await get('/history', {pack: loc.pack, category: loc.category, id: loc.id})).versions || [];
          const last = versions.find((v) => !v.deleted);
          if (!last) { toast(t('nothingToUndo')); return; }
          if (!(await ask(t('undoTitle'), t('undoText'), t('undo')))) return;
          await post('/history/restore', {pack: loc.pack, category: loc.category, id: loc.id, version: last.version});
          reloadKeepingPlace();
        } catch (err) { toast(err.message, true); }
      }));
      guideButtons.push(button(t('deleteGuide'), async () => {
        if (!(await ask(t('deleteTitle'), t('deleteText'), t('deleteGuide')))) return;
        try {
          await post('/guide/delete', {pack: loc.pack, category: loc.category, id: loc.id});
          location.hash = `#/section/${loc.category}/${current.guide.sectionId}`;
          location.reload();
        } catch (err) { toast(err.message, true); }
      }));
    }
    if (loc && loc.readOnly) {
      guideButtons.push(h('span', {class: 'kem-bar-note', text: t('community')}));
      guideButtons.push(button(t('copyToMine'), async () => {
        try { await post('/guide/copy', {pack: loc.pack, category: loc.category, id: loc.id}); reloadKeepingPlace(); }
        catch (err) { toast(err.message, true); }
      }, true));
    }
    if (shelfContext?.shelf?.custom && shelfContext.shelf.mine && !loc) {
      guideButtons.push(button(t('deleteShelf'), async () => {
        if (!(await ask(t('deleteShelfTitle'), t('deleteShelfText'), t('deleteShelf')))) return;
        try { await post('/shelf/delete', {category: shelfContext.categoryId}); goTo('#/dashboard'); } catch (err) { toast(err.message, true); }
      }));
    }
    bar.replaceChildren(
      h('div', {class: 'kem-bar-text'}, h('div', {class: 'kem-bar-title'}, h('strong', {}, t('editing'), ' ', h('span', {class: 'kem-status'})), stateButton(loc)),
        h('span', {text: loc && !loc.readOnly ? t('hint') : ''}), h('small', {text: t('writing')})),
      h('div', {class: 'kem-bar-buttons'}, button(t('new'), newMenu, true),
        loc && !loc.readOnly ? button(t('addModule'), openPalette) : null, ...guideButtons, button(t('share'), shareDialog),
        button(t('getGuides'), getGuidesDialog), button(t('done'), () => setMode(false))));
  }

  // Draft or ready to share: what the author says about a guide of theirs; the pages mark drafts.
  function stateButton(loc) {
    if (!loc || loc.readOnly || !current) return null;
    const state = current.review?.state || 'draft';
    if (state === 'reviewed') return h('span', {class: 'kem-state kem-state-reviewed', text: '✓ ' + t('stateReviewed')});
    const ready = state === 'ready';
    return h('span', {class: 'kem-state-group'},
      h('span', {class: 'kem-state ' + (ready ? 'kem-state-ready' : 'kem-state-draft'), text: ready ? '✓ ' + t('stateReady') : t('stateDraft')}),
      button(ready ? t('markDraft') : t('markReady'), () => {
        current.review = {state: ready ? 'draft' : 'ready'};
        saveGuide(() => {}).then(() => toast(ready ? t('markedDraft') : t('markedReady')));
      }, !ready));
  }

  // Following the Knowledge pages --------------------------------------------------------------------------------
  function routeNow() {
    const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    if (parts[0] === 'guide' && parts[1] && parts[2]) return {type: 'guide', category: parts[1], id: parts[2]};
    if (parts[0] === 'section' && parts[1] && parts[2]) return {type: 'section', category: parts[1], section: parts[2]};
    if (parts[0] === 'category' && parts[1]) return {type: 'category', category: parts[1], tab: parts[2] || 'overview'};
    return {type: parts[0] || 'dashboard'};
  }
  let busy = false;
  let loadedKey = '';
  function cleanup() {
    content.querySelectorAll('.kem-pencil, .kem-tools, .kem-add, .kem-add-guide, .kem-picture-slot, .kem-figure-tools, .kem-bar-mark, .kem-card-tools, .kem-tab-add, .kem-page-adds, .kem-warn-note')
      .forEach((el) => el.remove());
    content.querySelectorAll('.kem-inline').forEach((el) => {
      const host = el.parentElement;
      // An empty heading of a copy shows its usual heading again (the page shows it the same way).
      el.replaceWith(document.createTextNode(el.textContent || host?.dataset.kemFallback || ''));
      host?.removeAttribute('data-kem-fallback');
      host?.normalize();
    });
    content.querySelectorAll('.kem-field-remove, .kem-field-adder, .kem-mod-bar, .kem-module-add').forEach((el) => el.remove());
    closePalette();
    content.querySelectorAll('.kem-text').forEach((el) => {
      el.classList.remove('kem-text');
      el.removeAttribute('data-kem-missing');
      el.removeAttribute('data-kem-empty');
    });
  }
  async function refresh(force = false) {
    labelToggle();
    document.documentElement.classList.toggle('kem-on', on);
    toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (!on) { cleanup(); current = null; renderBar(); return; }
    if (busy) return;
    if (!force && content.querySelector('.kem-pencil, .kem-add-guide, .kem-bar-mark')) return;  // already done
    busy = true;
    cleanup();  // the page may still show the last decoration (a language switch doesn't always redraw it)
    try {
      const route = routeNow();
      const key = `${route.type}/${route.category}/${route.id || route.section || route.tab}`;
      if (route.type === 'guide') {
        if (!current || loadedKey !== key || force) {
          let located = null;
          try { located = await get('/locate', {category: route.category, id: route.id}); } catch (_) { located = null; }
          if (located) {
            const data = await get('/guide', {pack: located.pack, category: located.category, id: located.id});
            current = {route, located, guide: data.guide, review: data.review};
          } else current = null;
          loadedKey = key;
        }
        if (current && !current.located.readOnly) decorateGuide();
      } else {
        current = null;
        shelfContext = null;
        loadedKey = key;
        if (route.type === 'section') decorateSection(route);
        if (route.type === 'dashboard' || route.type === '') decorateDashboard();
        if (route.type === 'guides') decorateAllGuides();
        if (route.type === 'category') await decorateShelf(route.category, route.tab || 'overview');
      }
      content.append(h('span', {class: 'kem-bar-mark', hidden: true}));
      renderBar();
      focusAfterReload();
      const saved = store.get(SCROLL_KEY);
      if (saved && scroller) {
        store.set(SCROLL_KEY, null);
        try { const s = JSON.parse(saved); if (s.hash === location.hash) scroller.scrollTop = s.top; } catch (_) { /* ignore */ }
      }
    } catch (err) {
      toast(err.message, true);
    } finally {
      busy = false;
    }
  }
  let timer = null;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => refresh(false), 80); })
    .observe(content, {childList: true});
  window.addEventListener('hashchange', async () => {
    current = null;
    loadedKey = '';
    if (staleHub) {  // the page still holds the content from before the changes: load it fresh
      await saveChain;
      store.set(SCROLL_KEY, null);
      location.reload();
    }
  });
  // A language switch redraws the decorations. The page sets <html lang> on every redraw, often to the same value:
  // only a real change counts (a second decoration would take the cursor out of the field just focused).
  let shownLang = lang();
  const languageChanged = () => {
    if (lang() === shownLang) return;
    shownLang = lang();
    setTimeout(() => refresh(true), 120);
  };
  window.addEventListener('bothyLanguageChanged', languageChanged);
  new MutationObserver(languageChanged).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  labelToggle();
  if (on) {
    // Coming back after a save: the session is still there; check quietly, and ask for the PIN only if it expired.
    unlocked().then((ok) => { if (!ok) { on = false; store.set(STATE_KEY, null); } refresh(true); });
  } else {
    refresh(false);
  }
})();
