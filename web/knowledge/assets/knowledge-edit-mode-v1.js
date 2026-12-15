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
      addFieldHint: 'Choose what this entry shows. ✕ on a field removes it again.', removeField: 'Remove this field',
      removeFieldTitle: 'Remove “{name}”?', removeFieldText: 'What is written in it goes too. Undo brings it back.',
      addSource: 'Add a source', sourcePick: 'Source', newSource: 'A new source …', kindDocument: 'Book or document', kindWebsite: 'Website',
      sourceTitle: 'Title', authorOfSource: 'Author', organization: 'Published by', year: 'Year', address: 'Address',
      pdfOptional: 'PDF (optional)', pdfNeeds: 'The PDF needs who made it, where it comes from, and its licence. Without an open licence it stays on this Bothy and isn’t shared.',
      privateLicence: 'Other (not shareable)', pages: 'Pages', sourceNote: 'What it says about this entry',
      stateDraft: 'Draft', stateReady: 'Ready to share', stateReviewed: 'Reviewed', markReady: 'Mark as ready',
      markDraft: 'Back to draft', markedReady: 'Marked as ready to share.', markedDraft: 'Marked as a draft again.',
      draftsShared: '{n} of these entries are still drafts. They are shared marked as drafts; mark each one ready in its bar when it is finished.',
      draftShared: 'This entry is still a draft. It is shared marked as a draft; “Mark as ready” in the bar when it is finished.',
      addModule: 'Add a module', modulesTitle: 'Modules', inTitleCard: 'In the title card',
      modulesHint: 'Drag a module to where it should go on the page, or tap it to add it at the end.',
      dragModule: 'Drag to move', makeWide: 'Full width', makeNarrow: 'Half width', removeModule: 'Remove',
      modules: {figures: ['Pictures', 'Photos and drawings'], album: ['Album', 'Several pictures to look through'], technical: ['Controls', 'Parameters and commands'],
        tools: ['You need', 'What to have at hand'], warning: ['Warning', 'What to watch out for'],
        steps: ['Steps', 'Numbered steps'], note: ['Own section', 'A heading and a text'],
        checks: ['Check', 'How to tell it worked'], mistakes: ['Common mistakes', 'What often goes wrong'],
        sources: ['Sources', 'Books, PDFs, websites'], custom: ['Own module', 'Your icon, colour and form'],
        text: ['Text', 'Paragraphs, sub-headings, lists, links'], factsheet: ['Key facts', 'Label and value, like a fact sheet'],
        table: ['Table', 'Rows and columns'], callout: ['Callout', 'Good to know, tip, caution, danger'],
        links: ['See also', 'Other entries, pages, websites'],
        qa: ['Q&A', 'Questions and their answers'], quote: ['Quote', 'A passage from a source'],
        features: ['Features', 'What it looks like, with pictures'], lookalike: ['Look-alikes', 'How to tell it from others'],
        season: ['Season calendar', 'Months: flowering, harvest, …'], comparison: ['Comparison', 'Two to four options side by side'],
        media: ['Video or audio', 'A clip from this shelf’s media'], place: ['Place', 'A spot that opens in Maps']},
      question: 'Question', answer: 'Answer', addQuestion: 'Add a question', quoteSource: 'Source and page', quoteText: 'The passage',
      addFeature: 'Add a feature', lookalikeName: 'Name', lookalikeText: 'How to tell them apart', addLookalike: 'Add a look-alike',
      pictureTool: 'Picture', pickPicture: 'Which picture?', noPicture: 'No picture', noPicturesYet: 'Add pictures to this entry first (the Pictures module); then pick one of them here.',
      seasonRow: 'What happens', addSeasonRow: 'Add a row', seasonHint: 'Tap a month to mark it, again to clear it.',
      optionName: 'Option', addOption: 'Add an option', optionWhat: 'What it is', optionGood: 'Good for', optionBad: 'Downsides', optionWhen: 'Choose it when',
      clipName: 'Name of the clip', addClip: 'Add a clip', pickClip: 'Which clip?', clipNone: 'This shelf has no videos or audio yet. Add them on the shelf’s Media tab first.',
      clipLoad: 'The shelf’s media can’t be read right now.', placeName: 'Name of the place', placeNote: 'Note', addPlace: 'Add a place', editPlace: 'Place',
      placeCoords: 'Coordinates', placeCoordsHint: 'Latitude, longitude in degrees, e.g. 47.5123, 9.2501', placeBad: 'Write the coordinates as latitude, longitude, e.g. 47.5123, 9.2501.',
      coordsTool: 'Coordinates',
      another: '+ another', onPage: 'On the page', customTitle: 'Your own module', moduleLook: 'Icon, colour and form',
      iconLabel: 'Icon', colorLabel: 'Colour', formLabel: 'Form', formText: 'Text', formList: 'Bullet list', formNumbered: 'Numbered list',
      formHint: 'In a list, each line is one item (Shift+Enter starts the next).', addIt: 'Add',
      colors: {teal: 'Teal', green: 'Green', blue: 'Blue', violet: 'Violet', amber: 'Yellow', red: 'Red', grey: 'Grey'},
      lexiconTab: 'Lexicon', addTerm: '+ Add a term', addTermHint: 'A word and what it means, for this shelf.', term: 'Term', definition: 'What it means',
      editButton: 'Edit', new: 'New', newWhat: 'What would you like to make?',
      newGuide: 'An entry', newGuideHint: 'A how-to, an explainer, a profile or a reference card.',
      newSection: 'A section', newSectionHint: 'A new group of entries on a shelf, e.g. “Smoking fish”.',
      newPage: 'A page (tab)', newPageHint: 'A free page next to Sections, Entries, Lexicon …, e.g. “Season calendar”.',
      newShelf: 'A shelf', newShelfHint: 'A whole new topic, e.g. “Fishing”, with its own sections.',
      shelf: 'Shelf', section: 'Section', newSectionOption: '+ New section …', sectionName: 'Name of the new section',
      name: 'Name', description: 'Description (optional)', group: 'Group', icon: 'Symbol', next: 'Create',
      startWriting: 'Write a new entry', startWritingHint: 'Choose what kind of entry, where it goes, and give it a title.',
      addGuideHere: '+ Entry', addSection: '+ Add a section', addSectionHint: 'A new group of entries on this shelf.',
      addPage: '+ Page', rename: 'Rename', describe: 'Describe', deleteSection: 'Delete this section?',
      deleteSectionText: 'Only sections you made, and only when no entry is left in them.',
      shelfIntro: 'About this shelf', shelfName: 'Name of the shelf', deleteShelf: 'Delete shelf',
      deleteShelfTitle: 'Delete this shelf?', deleteShelfText: 'Only when no entry or page is left on it.',
      pageTitle: 'Name of the page', addHeading: '+ Heading', addText: '+ Text', addImage: '+ Picture',
      heading: 'Heading', text: 'Text', deletePage: 'Delete page', deletePageTitle: 'Delete this page?',
      deletePageText: 'It disappears from this shelf.', communityPage: 'This page comes from the community collection.',
      guideIn: 'New entry in “{section}”',
      editGuides: 'Edit entries', editing: 'Edit mode', more: 'More', shortcuts: 'Shortcuts', manageGuides: 'Manage entries', guideLanguage: 'Editing in English', fromPack: 'From {pack}', hint: 'Click a text to change it. Enter saves, Shift+Enter starts a new line, Esc undoes.',
      writing: 'Entries are written in English.', done: 'Done', undo: 'Undo', share: 'Share',
      getGuides: 'Get entries', deleteGuide: 'Delete entry', copyToMine: 'Copy to My entries',
      community: 'This entry comes from the community collection, so it can’t be changed here.',
      addGuide: 'Add an entry here', addGuideLead: 'A how-to, an explainer, a profile or a reference card, in this section.',
      guideTitle: 'Title', create: 'Create', cancel: 'Cancel', save: 'Save', remove: 'Remove', close: 'Close',
      add: 'Add', addItem: 'Add an item', addStep: 'Add a step', addPicture: 'Add a picture', replace: 'Replace', labels: 'Labels',
      up: 'Move up', down: 'Move down', saving: 'Saving…', saved: 'Saved', failed: 'Not saved: {error}',
      title: 'Title', summary: 'Summary', outcome: 'Outcome', time: 'Time', level: 'Level',
      warningTitle: 'Warning', warningText: 'What to watch out for', tool: 'You need', stepTitle: 'Step title',
      stepBody: 'What to do', check: 'Check', mistake: 'Common mistake', alt: 'What the picture shows', legend: 'Label',
      empty: '(empty)', missing: 'Not written in English yet', otherLang: 'English',
      language: 'Writing in English', otherHint: 'In German it says:',
      moveLeft: 'Move left', moveRight: 'Move right', addPictures: 'Add pictures', picturesTitle: 'Add pictures', dropPictures: 'Drop pictures here or tap; you can choose several at once',
      picturesHint: 'These details go with every picture you add now. Write what each one shows under it on the page.',
      uploadingOf: 'Adding picture {n} of {total}…', addedSome: '{n} of {total} pictures added. {error}',
      pictureTitle: 'Add a picture', replaceTitle: 'Replace the picture', pictureFile: 'Picture (JPG, PNG, WebP or SVG)',
      dropHere: 'Drop a picture here or tap', author: 'Made by', origin: 'Where it comes from', licence: 'Licence',
      otherLicence: 'Other (can’t be shared)', licenceName: 'Licence name', pictureNeeds: 'Fill in who made the picture, where it comes from and its licence.',
      tooBig: 'That picture is larger than 20 MB.', uploading: 'Adding the picture…', removePicture: 'Remove this picture?',
      deleteTitle: 'Delete this entry?', deleteText: 'This removes only this entry from {pack}. You can restore it from All entries → Deleted entries. Copies in other packs and exported files stay available.',
      undoTitle: 'Undo the last change?', undoText: 'The entry goes back to how it was before the last save.', nothingToUndo: 'Nothing to undo yet.',
      pinTitle: 'Unlock editing', pinLead: 'Enter the Settings PIN. On the Bothy screen itself this isn’t needed.', pin: 'Settings PIN',
      unlock: 'Unlock', wrongPin: 'That PIN is not right.',
      shareTitle: 'Share with the community', shareLead: 'Bothy makes a file with your entries, leaving out pictures that aren’t free to share. Then you send it with your phone or laptop.',
      shareAuthor: 'Author (optional)', shareWhat: 'What to share', thisGuide: 'This entry', thisShelf: 'This shelf from {pack}', allMine: 'Everything in {pack}',
      shareName: 'Name for the shared entries', shareNameHint: 'Shown to others, for example “Water purification basics”.',
      makeFile: 'Make the file', making: 'Making the file…', leftOut: '{n} pictures without an open licence were left out.',
      step1: '1. Get the file on your phone or laptop', step1Hint: 'Scan the code (same network as Bothy), or find it under Files → Packs → Exports.',
      step2: '2. Send it to the community', step2Hint: 'Open the form, sign in to GitHub (free), and attach the file. A robot checks it and replies within minutes.',
      download: 'Download the file', openForm: 'Open the form', noShareable: 'Only entries you wrote can be shared from here.',
      sendTitle: 'Send to the community', sendLead: 'Goes to {user}’s account on {site}; moderators read it before it’s published. Pictures without an open licence are left out.',
      sendRights: 'I wrote these entries, or may share them, under this licence.', sendRightsNeeded: 'Tick the box to confirm you may share these entries.',
      send: 'Send', sendingNow: 'Sending…', orFile: 'Or make a file (for the GitHub form)',
      sentReview: 'Sent. It’s now in review on the community site. Community shows what the moderators decide.',
      sentDrafts: 'Sent, and saved as drafts on the community site: {problem}', sentQueued: 'No connection to the community site right now. It waits in the outbox and goes out on its own.',
      drawingsLeftOut: '{n} drawings (SVG) weren’t sent: the community site takes photos only (JPEG, PNG, WebP).',
      sentFailed: 'Not sent: {error}', sendHintText: 'Link your community account to send entries directly, without a file or GitHub.', linkAccount: 'Link account',
      getTitle: 'Entries from the community', getLead: 'Entries other Bothy users shared. Installed ones update from here.',
      offline: 'Can’t reach the community collection right now (no internet?).', none: 'The collection doesn’t offer any entries yet.',
      install: 'Install', update: 'Update to {v}', installed: 'Installed', taken: 'One of your packs uses this name',
      guides1: '1 entry', guidesN: '{n} entries', protocols: 'protocols',
      packs: 'Packs', packsTitle: 'Packs on this Bothy', noPacks: 'There are no packs yet.', back: 'Back', open: 'Open', leave: 'Leave', stay: 'Stay',
      packsLead: 'Knowledge entries and Medical protocols come in packs. Here you make, export, import and remove packs, and write protocols.',
      kindKnowledge: 'Knowledge entries', kindMedical: 'Medical protocols', protocol1: '1 protocol', protocolsN: '{n} protocols',
      ownPack: 'Your own', communityPack: 'From the community collection, read-only', builtInPack: 'Built in, read-only',
      versionOf: 'version {v}', textsUnder: 'texts under {licence}', packBroken: 'Doesn’t load: {error}',
      allPacks: 'Files › Packs', newPack: 'New pack', newPackLead: 'An empty pack of your own, for Knowledge entries or for Medical protocols.',
      packId: 'Pack id', idHint: 'Lowercase letters, digits and hyphens.', packKind: 'Kind', packLicence: 'Licence for its texts',
      packAuthor: 'Author (optional)', packMade: 'Pack created.', exportPack: 'Export', removePack: 'Remove pack',
      removePackTitle: 'Remove “{name}”?', removePackText: 'What it holds disappears from this Bothy. The pack is kept aside on the device, not deleted.',
      packRemoved: 'Pack removed.', makeCopy: 'Make an editable copy',
      copyLead: 'A pack of your own with the same contents, which you can change. Your own packs come first when both have the same entry.',
      copyDone: 'Copy made. You can change it now.', readOnlyPack: 'This pack can’t be changed here.',
      protocolsTitle: 'Protocols', noProtocols: 'No protocols in this pack yet.', newProtocol: 'New protocol',
      deletedTitle: 'Deleted entries', deletedLead: 'Kept in the pack’s history. Restore brings an entry back where it was.',
      noDeleted: 'No deleted entries.', restore: 'Restore', restored: 'Restored.', deletedOn: 'deleted {when}',
      history: 'History', historyTitle: 'Earlier versions', historyEmpty: 'No earlier versions yet.', deletedVersion: 'deleted',
      historyLead: 'Each save keeps the version before it. Restore brings one back; the version you have now is kept as well.',
      newProtocolMenu: 'A Medical protocol', newProtocolHint: 'For the Medical app: red flags, steps and what to avoid.',
      protocolNew: 'New protocol', inPack: 'Pack', protocolId: 'Protocol id', shortLabel: 'Short label', category: 'Category',
      severity: 'Severity', severities: {standard: 'Standard', urgent: 'Urgent', critical: 'Critical', professional: 'Professional'},
      professional: 'For trained people only', redFlags: 'Red flags', avoid: 'Avoid', addRow: 'Add',
      review: 'Review', reviewDraft: 'Draft', reviewReady: 'Ready for review', reviewReviewed: 'Medically reviewed',
      reviewedBy: 'Reviewed by', reviewNote: 'Review note', reviewedByName: 'reviewed by {name}',
      medicalReviewed: 'A protocol counts as medically reviewed only with the name of the qualified person who checked it.',
      savedMedical: 'Saved. The Medical app is updated.', openMedical: 'Open Medical', deleteProtocol: 'Delete protocol',
      deleteProtocolTitle: 'Delete this protocol?', deleteProtocolText: 'It disappears from the Medical app.', protocolDeleted: 'Protocol deleted.',
      needTitle: 'Give it a title first.', leaveUnsaved: 'What you changed here isn’t saved. Leave anyway?',
      exportTitle: 'Export a pack file', exportWhat: 'What', wholePack: 'The whole pack', shelfOnly: 'This shelf: {name}',
      guideOnly: 'This entry: {name}', exportKind: 'Kind', backup: 'Backup', backupHint: 'Everything, as it is, for your own decks.',
      shareable: 'Shareable', shareableHint: 'Only pictures with an open licence, for passing on and the community collection.',
      textLicence: 'Licence for the texts', textLicenceHint: 'Only if you wrote the texts or may share them.',
      fileName: 'Name in the file', fileId: 'Pack id in the file', saveTo: 'Save to', toFiles: 'Files (download it from any device)',
      toDrive: 'USB stick', noDrive: 'No USB stick', exportBtn: 'Export', exporting: 'Exporting… a large pack can take a minute.',
      exported: 'Pack file ready', savedOn: 'Saved on {where}.', inFiles: 'It is also in the Files app.', picturesN: 'pictures: {n}',
      importTitle: 'Import a pack file', importBtn: 'Import', openFiles: 'Open Files', noPackFiles: 'No pack files found.',
      importLead: 'Pack files in the Files app and on USB sticks. Add one from a phone or laptop in the Files app; packs others shared are under Get entries.',
      filesApp: 'Files app', checking: 'Checking the file…', packInfo: '{kind} · version {version} · {count} · pictures: {pics} ({open} openly licensed)',
      licenceTexts: 'Texts: {licence}', alreadyHere: 'This pack is already installed (version {version}).', replacePack: 'Replace it',
      replaceHint: 'The installed pack is kept aside, not deleted.', asCopy: 'Import as a copy', copyId: 'Id for the copy',
      imported: 'Pack imported.', importedZipTrashed: 'The ZIP was moved to Files Trash.', importedZipLeft: 'The ZIP is still in the Inbox.', notShareable: '{n} reasons it can’t be shared as it is.', notShareable1: '1 reason it can’t be shared as it is.',
      details: 'Details', detailsTitle: 'About this entry', detailsLead: 'Where the entry stands, how risky it is, what finds it, and who checked it.',
      risk: 'Risk', risks: {normal: 'Normal', caution: 'Caution', 'high-consequence': 'High consequence', critical: 'Critical'},
      keywords: 'Search words', keywordsHint: 'Separated by commas, in the language you write in.', keywordsBoth: 'Search words (both languages)',
      guideReviewed: 'Reviewed', guideReviewedBy: 'A reviewed entry needs the name of the person who checked it.',
      entryKind: 'What kind of entry?', kindHint: 'Only a starting point: any entry can hold any module.',
      kinds: {howto: ['How-to', 'Doing something, step by step'], explainer: ['Explainer', 'How and why something works'],
        profile: ['Profile', 'One thing: a plant, an animal, a knot, a device'],
        reference: ['Reference card', 'Numbers, codes and tables to look up']},
      quickFact: '+ Quick fact', factLabel: 'Label', factValue: 'Value', addFactRow: 'Add a row', removeFact: 'Remove this quick fact',
      addTableRow: 'Add a row', addColumn: 'Add a column', removeColumn: 'Remove this column', columnHeading: 'Column heading', cell: 'Cell',
      calloutType: 'Kind of callout', calloutTypes: {info: 'Good to know', tip: 'Tip', caution: 'Caution', danger: 'Danger'},
      addLink: 'Add a link', linkTo: 'Leads to', linkEntry: 'An entry in Knowledge', linkAddress: 'A page of this Bothy or a website',
      linkAddressHint: 'For example /tools/#knots or https://…', linkText: 'Text (optional: the entry’s title otherwise)',
      linkBad: 'Enter an address that starts with / or https://.', linkPick: 'Choose an entry.',
      textHint: 'Shift+Enter: new line. ### a sub-heading, - a bullet, **bold**, *italic*, [text](https://…).',
    },
    de: {
      typeHere: 'Hier tippen', notSaved: 'Nicht gespeichert', figuresField: 'Bilder', stepsField: 'Schritte', sourcesField: 'Quellen',
      ownSection: '+ Eigener Abschnitt', noteTitle: 'Überschrift', noteText: 'Text', addField: 'Feld hinzufügen',
      addFieldHint: 'Wähle, was dieser Eintrag zeigt. ✕ an einem Feld entfernt es wieder.', removeField: 'Feld entfernen',
      removeFieldTitle: '„{name}“ entfernen?', removeFieldText: 'Was darin steht, geht mit. Rückgängig holt es zurück.',
      addSource: 'Quelle hinzufügen', sourcePick: 'Quelle', newSource: 'Eine neue Quelle …', kindDocument: 'Buch oder Dokument', kindWebsite: 'Webseite',
      sourceTitle: 'Titel', authorOfSource: 'Autor', organization: 'Herausgeber', year: 'Jahr', address: 'Adresse',
      pdfOptional: 'PDF (optional)', pdfNeeds: 'Zum PDF gehören, wer es gemacht hat, woher es stammt und die Lizenz. Ohne freie Lizenz bleibt es auf diesem Bothy und wird nicht geteilt.',
      privateLicence: 'Andere (nicht teilbar)', pages: 'Seiten', sourceNote: 'Was sie zu diesem Eintrag sagt',
      stateDraft: 'Entwurf', stateReady: 'Bereit zum Teilen', stateReviewed: 'Geprüft', markReady: 'Als fertig markieren',
      markDraft: 'Zurück auf Entwurf', markedReady: 'Als bereit zum Teilen markiert.', markedDraft: 'Wieder als Entwurf markiert.',
      draftsShared: '{n} dieser Einträge sind noch Entwürfe. Sie werden als Entwurf markiert geteilt; markiere jeden in seiner Leiste als fertig, wenn er es ist.',
      draftShared: 'Dieser Eintrag ist noch ein Entwurf. Er wird als Entwurf markiert geteilt; „Als fertig markieren“ in der Leiste, wenn er fertig ist.',
      addModule: 'Modul hinzufügen', modulesTitle: 'Module', inTitleCard: 'Im Titelbereich',
      modulesHint: 'Zieh ein Modul an die Stelle der Seite, wo es hin soll, oder tippe es an, um es unten anzufügen.',
      dragModule: 'Ziehen zum Verschieben', makeWide: 'Ganze Breite', makeNarrow: 'Halbe Breite', removeModule: 'Entfernen',
      modules: {figures: ['Bilder', 'Fotos und Zeichnungen'], album: ['Album', 'Mehrere Bilder zum Durchblättern'], technical: ['Bedienung', 'Parameter und Befehle'],
        tools: ['Du brauchst', 'Was man bereithalten muss'], warning: ['Warnung', 'Worauf man achten muss'],
        steps: ['Schritte', 'Nummerierte Schritte'], note: ['Eigener Abschnitt', 'Überschrift und Text'],
        checks: ['Ergebnis prüfen', 'Woran man den Erfolg erkennt'], mistakes: ['Häufige Fehler', 'Was oft schiefgeht'],
        sources: ['Quellen', 'Bücher, PDFs, Webseiten'], custom: ['Eigenes Modul', 'Dein Symbol, deine Farbe, deine Form'],
        text: ['Text', 'Absätze, Zwischenüberschriften, Listen, Links'], factsheet: ['Steckbrief', 'Bezeichnung und Wert'],
        table: ['Tabelle', 'Zeilen und Spalten'], callout: ['Hinweis', 'Gut zu wissen, Tipp, Vorsicht, Gefahr'],
        links: ['Siehe auch', 'Andere Einträge, Seiten, Websites'],
        qa: ['Fragen', 'Fragen und ihre Antworten'], quote: ['Zitat', 'Eine Stelle aus einer Quelle'],
        features: ['Merkmale', 'Wie es aussieht, mit Bildern'], lookalike: ['Verwechslungen', 'Woran man es von anderen unterscheidet'],
        season: ['Jahreskalender', 'Monate: Blüte, Ernte, …'], comparison: ['Vergleich', 'Zwei bis vier Möglichkeiten nebeneinander'],
        media: ['Video oder Audio', 'Ein Clip aus den Medien des Regals'], place: ['Ort', 'Eine Stelle, die sich in Karten öffnet']},
      question: 'Frage', answer: 'Antwort', addQuestion: 'Frage hinzufügen', quoteSource: 'Quelle und Seite', quoteText: 'Die Stelle',
      addFeature: 'Merkmal hinzufügen', lookalikeName: 'Name', lookalikeText: 'Woran man sie unterscheidet', addLookalike: 'Verwechslung hinzufügen',
      pictureTool: 'Bild', pickPicture: 'Welches Bild?', noPicture: 'Kein Bild', noPicturesYet: 'Füge dem Eintrag zuerst Bilder hinzu (Modul Bilder); dann wählst du hier eines davon.',
      seasonRow: 'Was passiert', addSeasonRow: 'Zeile hinzufügen', seasonHint: 'Tippe auf einen Monat, um ihn zu markieren, noch einmal, um ihn zu entfernen.',
      optionName: 'Möglichkeit', addOption: 'Möglichkeit hinzufügen', optionWhat: 'Was es ist', optionGood: 'Gut für', optionBad: 'Nachteile', optionWhen: 'Wählen, wenn',
      clipName: 'Name des Clips', addClip: 'Clip hinzufügen', pickClip: 'Welcher Clip?', clipNone: 'Dieses Regal hat noch keine Videos oder Audios. Füge sie zuerst im Reiter Medien des Regals hinzu.',
      clipLoad: 'Die Medien des Regals lassen sich gerade nicht lesen.', placeName: 'Name des Orts', placeNote: 'Notiz', addPlace: 'Ort hinzufügen', editPlace: 'Ort',
      placeCoords: 'Koordinaten', placeCoordsHint: 'Breite, Länge in Grad, z. B. 47.5123, 9.2501', placeBad: 'Schreibe die Koordinaten als Breite, Länge, z. B. 47.5123, 9.2501.',
      coordsTool: 'Koordinaten',
      another: '+ noch eins', onPage: 'Schon auf der Seite', customTitle: 'Eigenes Modul', moduleLook: 'Symbol, Farbe und Form',
      iconLabel: 'Symbol', colorLabel: 'Farbe', formLabel: 'Form', formText: 'Text', formList: 'Aufzählung', formNumbered: 'Nummerierte Liste',
      formHint: 'In einer Liste ist jede Zeile ein Punkt (Umschalt+Enter beginnt den nächsten).', addIt: 'Hinzufügen',
      colors: {teal: 'Türkis', green: 'Grün', blue: 'Blau', violet: 'Violett', amber: 'Gelb', red: 'Rot', grey: 'Grau'},
      lexiconTab: 'Lexikon', addTerm: '+ Begriff hinzufügen', addTermHint: 'Ein Wort und was es bedeutet, für dieses Regal.', term: 'Begriff', definition: 'Bedeutung',
      editButton: 'Bearbeiten', new: 'Neu', newWhat: 'Was möchtest du anlegen?',
      newGuide: 'Ein Eintrag', newGuideHint: 'Eine Anleitung, ein Hintergrund, ein Steckbrief oder eine Nachschlagekarte.',
      newSection: 'Einen Abschnitt', newSectionHint: 'Eine neue Gruppe von Einträgen in einem Regal, z. B. „Fisch räuchern“.',
      newPage: 'Eine Seite (Reiter)', newPageHint: 'Eine freie Seite neben Abschnitte, Einträge, Lexikon …, z. B. „Saison-Kalender“.',
      newShelf: 'Ein Regal', newShelfHint: 'Ein ganz neues Thema, z. B. „Fischen“, mit eigenen Abschnitten.',
      shelf: 'Regal', section: 'Abschnitt', newSectionOption: '+ Neuer Abschnitt …', sectionName: 'Name des neuen Abschnitts',
      name: 'Name', description: 'Beschreibung (optional)', group: 'Gruppe', icon: 'Symbol', next: 'Anlegen',
      startWriting: 'Neuen Eintrag schreiben', startWritingHint: 'Art des Eintrags, Ort und Titel wählen, dann losschreiben.',
      addGuideHere: '+ Eintrag', addSection: '+ Abschnitt hinzufügen', addSectionHint: 'Eine neue Gruppe von Einträgen in diesem Regal.',
      addPage: '+ Seite', rename: 'Umbenennen', describe: 'Beschreiben', deleteSection: 'Diesen Abschnitt löschen?',
      deleteSectionText: 'Nur selbst angelegte Abschnitte, und nur wenn kein Eintrag mehr darin ist.',
      shelfIntro: 'Über dieses Regal', shelfName: 'Name des Regals', deleteShelf: 'Regal löschen',
      deleteShelfTitle: 'Dieses Regal löschen?', deleteShelfText: 'Nur wenn kein Eintrag und keine Seite mehr darauf ist.',
      pageTitle: 'Name der Seite', addHeading: '+ Überschrift', addText: '+ Text', addImage: '+ Bild',
      heading: 'Überschrift', text: 'Text', deletePage: 'Seite löschen', deletePageTitle: 'Diese Seite löschen?',
      deletePageText: 'Sie verschwindet aus diesem Regal.', communityPage: 'Diese Seite stammt aus der Community-Sammlung.',
      guideIn: 'Neuer Eintrag in „{section}“',
      editGuides: 'Einträge bearbeiten', editing: 'Bearbeiten', more: 'Mehr', shortcuts: 'Tastenkürzel', manageGuides: 'Einträge verwalten', guideLanguage: 'Bearbeitung auf Deutsch', fromPack: 'Aus „{pack}“', hint: 'Klicke in einen Text, um ihn zu ändern. Enter speichert, Umschalt+Enter macht eine neue Zeile, Esc macht rückgängig.',
      writing: 'Einträge werden auf Englisch geschrieben.', done: 'Fertig', undo: 'Rückgängig', share: 'Teilen',
      getGuides: 'Einträge holen', deleteGuide: 'Eintrag löschen', copyToMine: 'In Meine Einträge kopieren',
      community: 'Dieser Eintrag stammt aus der Community-Sammlung und lässt sich hier nicht ändern.',
      addGuide: 'Hier einen Eintrag hinzufügen', addGuideLead: 'Eine Anleitung, ein Hintergrund, ein Steckbrief oder eine Nachschlagekarte, in diesem Abschnitt.',
      guideTitle: 'Titel des Eintrags', create: 'Anlegen', cancel: 'Abbrechen', save: 'Speichern', remove: 'Entfernen', close: 'Schließen',
      add: 'Hinzufügen', addItem: 'Eintrag hinzufügen', addStep: 'Schritt hinzufügen', addPicture: 'Bild hinzufügen', replace: 'Ersetzen', labels: 'Beschriftungen',
      up: 'Nach oben', down: 'Nach unten', saving: 'Speichert …', saved: 'Gespeichert', failed: 'Nicht gespeichert: {error}',
      title: 'Titel', summary: 'Zusammenfassung', outcome: 'Ergebnis', time: 'Zeit', level: 'Stufe',
      warningTitle: 'Warnung', warningText: 'Worauf zu achten ist', tool: 'Du brauchst', stepTitle: 'Titel des Schritts',
      stepBody: 'Was zu tun ist', check: 'Prüfpunkt', mistake: 'Häufiger Fehler', alt: 'Was das Bild zeigt', legend: 'Beschriftung',
      empty: '(leer)', missing: 'Noch nicht auf Englisch geschrieben', otherLang: 'Deutsch',
      language: 'Du schreibst Deutsch', otherHint: 'Auf Deutsch steht da:',
      moveLeft: 'Nach links', moveRight: 'Nach rechts', addPictures: 'Bilder hinzufügen', picturesTitle: 'Bilder hinzufügen', dropPictures: 'Bilder hierher ziehen oder tippen; mehrere auf einmal gehen auch',
      picturesHint: 'Diese Angaben gelten für alle Bilder, die du jetzt hinzufügst. Was jedes zeigt, schreibst du auf der Seite darunter.',
      uploadingOf: 'Bild {n} von {total} wird hinzugefügt …', addedSome: '{n} von {total} Bildern hinzugefügt. {error}',
      pictureTitle: 'Bild hinzufügen', replaceTitle: 'Bild ersetzen', pictureFile: 'Bild (JPG, PNG, WebP oder SVG)',
      dropHere: 'Bild hierher ziehen oder tippen', author: 'Erstellt von', origin: 'Herkunft', licence: 'Lizenz',
      otherLicence: 'Andere (nicht teilbar)', licenceName: 'Name der Lizenz', pictureNeeds: 'Gib an, wer das Bild gemacht hat, woher es stammt und die Lizenz.',
      tooBig: 'Das Bild ist größer als 20 MB.', uploading: 'Bild wird hinzugefügt …', removePicture: 'Dieses Bild entfernen?',
      deleteTitle: 'Diesen Eintrag löschen?', deleteText: 'Nur dieser Eintrag wird aus „{pack}“ entfernt. Du kannst ihn unter Alle Einträge → Gelöschte Einträge wiederherstellen. Kopien in anderen Paketen und exportierte Dateien bleiben erhalten.',
      undoTitle: 'Letzte Änderung rückgängig machen?', undoText: 'Der Eintrag kehrt zum Stand vor dem letzten Speichern zurück.', nothingToUndo: 'Noch nichts rückgängig zu machen.',
      pinTitle: 'Bearbeiten entsperren', pinLead: 'Gib die Einstellungs-PIN ein. Am Bothy-Bildschirm selbst ist das nicht nötig.', pin: 'Einstellungs-PIN',
      unlock: 'Entsperren', wrongPin: 'Diese PIN stimmt nicht.',
      shareTitle: 'Mit der Community teilen', shareLead: 'Bothy erstellt eine Datei mit deinen Einträgen und lässt Bilder weg, die nicht frei teilbar sind. Dann schickst du sie mit Handy oder Laptop.',
      sendTitle: 'An die Community senden', sendLead: 'Geht an das Konto {user} auf {site}; die Moderation liest es vor der Veröffentlichung. Bilder ohne freie Lizenz werden weggelassen.',
      sendRights: 'Ich habe diese Einträge geschrieben oder darf sie unter dieser Lizenz teilen.', sendRightsNeeded: 'Bestätige mit dem Häkchen, dass du diese Einträge teilen darfst.',
      send: 'Senden', sendingNow: 'Wird gesendet…', orFile: 'Oder eine Datei erstellen (für das GitHub-Formular)',
      sentReview: 'Gesendet. Es ist jetzt auf der Community-Seite in Prüfung. Unter Community siehst du, wie die Moderation entscheidet.',
      sentDrafts: 'Gesendet und auf der Community-Seite als Entwurf gespeichert: {problem}', sentQueued: 'Gerade keine Verbindung zur Community-Seite. Es wartet im Postausgang und geht von selbst raus.',
      drawingsLeftOut: '{n} Zeichnungen (SVG) wurden nicht gesendet: Die Community-Seite nimmt nur Fotos (JPEG, PNG, WebP).',
      sentFailed: 'Nicht gesendet: {error}', sendHintText: 'Verbinde dein Community-Konto, um Einträge direkt zu senden, ohne Datei und ohne GitHub.', linkAccount: 'Konto verbinden',
      shareAuthor: 'Autor (optional)', shareWhat: 'Was geteilt wird', thisGuide: 'Dieser Eintrag', thisShelf: 'Dieses Regal aus {pack}', allMine: 'Alles in {pack}',
      shareName: 'Name der geteilten Einträge', shareNameHint: 'Für andere sichtbar, z. B. „Wasser aufbereiten – Grundlagen“.',
      makeFile: 'Datei erstellen', making: 'Datei wird erstellt …', leftOut: '{n} Bilder ohne freie Lizenz wurden weggelassen.',
      step1: '1. Datei aufs Handy oder den Laptop holen', step1Hint: 'Code scannen (im selben Netz wie Bothy) oder unter Dateien → Pakete → Exporte finden.',
      step2: '2. An die Community schicken', step2Hint: 'Formular öffnen, bei GitHub anmelden (kostenlos) und die Datei anhängen. Ein Roboter prüft sie und antwortet in wenigen Minuten.',
      download: 'Datei herunterladen', openForm: 'Formular öffnen', noShareable: 'Von hier lassen sich nur Einträge teilen, die du geschrieben hast.',
      getTitle: 'Einträge aus der Community', getLead: 'Einträge, die andere Bothy-Nutzer geteilt haben. Installierte werden hier aktualisiert.',
      offline: 'Die Community-Sammlung ist gerade nicht erreichbar (kein Internet?).', none: 'Die Sammlung bietet noch keine Einträge an.',
      install: 'Installieren', update: 'Auf {v} aktualisieren', installed: 'Installiert', taken: 'Eines deiner Pakete hat diesen Namen',
      guides1: '1 Eintrag', guidesN: '{n} Einträge', protocols: 'Protokolle',
      packs: 'Pakete', packsTitle: 'Pakete auf diesem Bothy', noPacks: 'Noch keine Pakete.', back: 'Zurück', open: 'Öffnen', leave: 'Verwerfen', stay: 'Bleiben',
      packsLead: 'Wissens-Einträge und Medizin-Protokolle kommen in Paketen. Hier legst du Pakete an, exportierst, importierst und entfernst sie und schreibst Protokolle.',
      kindKnowledge: 'Wissens-Einträge', kindMedical: 'Medizin-Protokolle', protocol1: '1 Protokoll', protocolsN: '{n} Protokolle',
      ownPack: 'Dein eigenes', communityPack: 'Aus der Community-Sammlung, schreibgeschützt', builtInPack: 'Eingebaut, schreibgeschützt',
      versionOf: 'Version {v}', textsUnder: 'Texte unter {licence}', packBroken: 'Lädt nicht: {error}',
      allPacks: 'Dateien › Pakete', newPack: 'Neues Paket', newPackLead: 'Ein leeres eigenes Paket, für Wissens-Einträge oder für Medizin-Protokolle.',
      packId: 'Paket-ID', idHint: 'Kleinbuchstaben, Ziffern und Bindestriche.', packKind: 'Art', packLicence: 'Lizenz der Texte',
      packAuthor: 'Autor (optional)', packMade: 'Paket angelegt.', exportPack: 'Exportieren', removePack: 'Paket entfernen',
      removePackTitle: '„{name}“ entfernen?', removePackText: 'Was darin ist, verschwindet von diesem Bothy. Das Paket wird auf dem Gerät beiseitegelegt, nicht gelöscht.',
      packRemoved: 'Paket entfernt.', makeCopy: 'Bearbeitbare Kopie anlegen',
      copyLead: 'Ein eigenes Paket mit demselben Inhalt, das du ändern kannst. Haben beide denselben Eintrag, kommen deine eigenen Pakete zuerst.',
      copyDone: 'Kopie angelegt. Du kannst sie jetzt ändern.', readOnlyPack: 'Dieses Paket lässt sich hier nicht ändern.',
      protocolsTitle: 'Protokolle', noProtocols: 'Dieses Paket hat noch keine Protokolle.', newProtocol: 'Neues Protokoll',
      deletedTitle: 'Gelöschte Einträge', deletedLead: 'Im Verlauf des Pakets aufbewahrt. Zurückholen stellt einen Eintrag wieder an seinen Platz.',
      noDeleted: 'Keine gelöschten Einträge.', restore: 'Zurückholen', restored: 'Zurückgeholt.', deletedOn: 'gelöscht {when}',
      history: 'Verlauf', historyTitle: 'Frühere Fassungen', historyEmpty: 'Noch keine früheren Fassungen.', deletedVersion: 'gelöscht',
      historyLead: 'Jedes Speichern bewahrt die Fassung davor auf. Zurückholen stellt eine wieder her; die jetzige bleibt ebenfalls erhalten.',
      newProtocolMenu: 'Ein Medizin-Protokoll', newProtocolHint: 'Für die Medizin-App: Warnzeichen, Schritte und was zu vermeiden ist.',
      protocolNew: 'Neues Protokoll', inPack: 'Paket', protocolId: 'Protokoll-ID', shortLabel: 'Kurzzeichen', category: 'Kategorie',
      severity: 'Dringlichkeit', severities: {standard: 'Normal', urgent: 'Dringend', critical: 'Kritisch', professional: 'Fachpersonal'},
      professional: 'Nur für Ausgebildete', redFlags: 'Warnzeichen', avoid: 'Vermeiden', addRow: 'Hinzufügen',
      review: 'Prüfung', reviewDraft: 'Entwurf', reviewReady: 'Bereit zur Prüfung', reviewReviewed: 'Medizinisch geprüft',
      reviewedBy: 'Geprüft von', reviewNote: 'Prüfnotiz', reviewedByName: 'geprüft von {name}',
      medicalReviewed: 'Ein Protokoll gilt nur dann als medizinisch geprüft, wenn die qualifizierte Person, die es geprüft hat, namentlich genannt ist.',
      savedMedical: 'Gespeichert. Die Medizin-App ist aktualisiert.', openMedical: 'Medizin öffnen', deleteProtocol: 'Protokoll löschen',
      deleteProtocolTitle: 'Dieses Protokoll löschen?', deleteProtocolText: 'Es verschwindet aus der Medizin-App.', protocolDeleted: 'Protokoll gelöscht.',
      needTitle: 'Gib ihm zuerst einen Titel.', leaveUnsaved: 'Deine Änderungen hier sind nicht gespeichert. Trotzdem verlassen?',
      exportTitle: 'Paketdatei exportieren', exportWhat: 'Was', wholePack: 'Das ganze Paket', shelfOnly: 'Dieses Regal: {name}',
      guideOnly: 'Dieser Eintrag: {name}', exportKind: 'Art', backup: 'Sicherung', backupHint: 'Alles, wie es ist, für deine eigenen Geräte.',
      shareable: 'Teilbar', shareableHint: 'Nur Bilder mit freier Lizenz, zum Weitergeben und für die Community-Sammlung.',
      textLicence: 'Lizenz der Texte', textLicenceHint: 'Nur wenn du die Texte geschrieben hast oder teilen darfst.',
      fileName: 'Name in der Datei', fileId: 'Paket-ID in der Datei', saveTo: 'Speichern in', toFiles: 'Dateien (von jedem Gerät herunterladen)',
      toDrive: 'USB-Stick', noDrive: 'Kein USB-Stick', exportBtn: 'Exportieren', exporting: 'Exportiert … ein großes Paket kann eine Minute dauern.',
      exported: 'Paketdatei bereit', savedOn: 'Gespeichert auf {where}.', inFiles: 'Sie liegt auch in der Dateien-App.', picturesN: 'Bilder: {n}',
      importTitle: 'Paketdatei importieren', importBtn: 'Importieren', openFiles: 'Dateien öffnen', noPackFiles: 'Keine Paketdateien gefunden.',
      importLead: 'Paketdateien in der Dateien-App und auf USB-Sticks. Vom Handy oder Laptop fügst du sie in der Dateien-App hinzu; was andere geteilt haben, steht unter Einträge holen.',
      filesApp: 'Dateien-App', checking: 'Datei wird geprüft …', packInfo: '{kind} · Version {version} · {count} · Bilder: {pics} ({open} frei lizenziert)',
      licenceTexts: 'Texte: {licence}', alreadyHere: 'Dieses Paket ist schon installiert (Version {version}).', replacePack: 'Ersetzen',
      replaceHint: 'Das installierte Paket wird beiseitegelegt, nicht gelöscht.', asCopy: 'Als Kopie importieren', copyId: 'ID der Kopie',
      imported: 'Paket importiert.', importedZipTrashed: 'Die ZIP-Datei wurde in den Datei-Papierkorb verschoben.', importedZipLeft: 'Die ZIP-Datei liegt noch im Eingang.', notShareable: '{n} Gründe, warum es so nicht teilbar ist.', notShareable1: '1 Grund, warum es so nicht teilbar ist.',
      details: 'Details', detailsTitle: 'Über diesen Eintrag', detailsLead: 'Wo der Eintrag steht, wie riskant er ist, womit man ihn findet und wer ihn geprüft hat.',
      risk: 'Risiko', risks: {normal: 'Normal', caution: 'Vorsicht', 'high-consequence': 'Folgenschwer', critical: 'Kritisch'},
      keywords: 'Suchwörter', keywordsHint: 'Durch Kommas getrennt, in der Sprache, in der du schreibst.', keywordsBoth: 'Suchwörter (beide Sprachen)',
      guideReviewed: 'Geprüft', guideReviewedBy: 'Ein geprüfter Eintrag braucht den Namen der Person, die ihn geprüft hat.',
      entryKind: 'Was für ein Eintrag?', kindHint: 'Nur ein Anfang: jeder Eintrag kann jedes Modul enthalten.',
      kinds: {howto: ['Anleitung', 'Etwas tun, Schritt für Schritt'], explainer: ['Hintergrund', 'Wie und warum etwas funktioniert'],
        profile: ['Steckbrief', 'Eine Sache: Pflanze, Tier, Knoten, Gerät'],
        reference: ['Nachschlagen', 'Zahlen, Codes und Tabellen']},
      quickFact: '+ Kurzinfo', factLabel: 'Bezeichnung', factValue: 'Wert', addFactRow: 'Zeile hinzufügen', removeFact: 'Diese Kurzinfo entfernen',
      addTableRow: 'Zeile hinzufügen', addColumn: 'Spalte hinzufügen', removeColumn: 'Diese Spalte entfernen', columnHeading: 'Spaltenüberschrift', cell: 'Zelle',
      calloutType: 'Art des Hinweises', calloutTypes: {info: 'Gut zu wissen', tip: 'Tipp', caution: 'Vorsicht', danger: 'Gefahr'},
      addLink: 'Link hinzufügen', linkTo: 'Führt zu', linkEntry: 'Einem Eintrag in Wissen', linkAddress: 'Einer Seite dieses Bothy oder einer Website',
      linkAddressHint: 'Zum Beispiel /tools/#knots oder https://…', linkText: 'Text (optional: sonst der Titel des Eintrags)',
      linkBad: 'Eine Adresse eingeben, die mit / oder https:// beginnt.', linkPick: 'Einen Eintrag wählen.',
      textHint: 'Umschalt+Enter: neue Zeile. ### Zwischenüberschrift, - Aufzählung, **fett**, *kursiv*, [Text](https://…).',
    },
  };

  const lang = () => {
    let saved = '';
    try { saved = localStorage.getItem('bothy.lang') || ''; } catch (_) { /* private window */ }
    return String(saved || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
  };
  // Guides are written in English. A German text from older packs is only shown as a hint; changing a text replaces
  // it with the English one (and drops the German one, so a German screen doesn't keep showing an outdated text).
  const WRITE = 'en';
  const other = () => 'de';
  const written = (old, text) => ({...pair(), ...(old && typeof old === 'object' ? old : {}), en: text, de: ''});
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
  // A view with unsaved changes sets dialogGuard; Esc then asks first. A pack change made in a dialog sets
  // reloadOnClose, so the page shows it once the dialog is closed.
  let dialogGuard = null;
  let reloadOnClose = false;
  dlg.addEventListener('cancel', (e) => { if (dialogGuard && dialogGuard() === false) e.preventDefault(); });
  dlg.addEventListener('close', () => setTimeout(() => {
    if (dlg.open || !reloadOnClose) return;
    reloadOnClose = false;
    reloadKeepingPlace();
  }, 0));
  function dialog(...kids) {
    dialogGuard = null;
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
    // BOTHY_KNOWLEDGE_EDIT_SMOOTH_V1: everything the redrawn page needs (the content and, on a guide, the guide
    // itself) is fetched first; then the page is drawn and decorated in one go, so it never shows a frame without
    // its edit controls, and the scroll position stays where it was.
    if (!hard && hub && hub.fetchContent && hub.applyContent) {
      try {
        store.set(FOCUS_KEY, focus || null);
        const route = routeNow();
        const [fresh, guide] = await Promise.all([hub.fetchContent(), route.type === 'guide' ? loadGuide(route) : null]);
        hub.applyContent(fresh);
        staleHub = false;
        current = guide;
        loadedKey = route.type === 'guide' ? routeKey(route) : '';
        if (scroller) scroller.scrollTop = top;
        await refresh(route.type !== 'guide');
        if (scroller && !focus) scroller.scrollTop = top;
        document.documentElement.classList.remove('kem-saving');
        return;
      } catch (_) { /* fall back to the older ways below */ }
    }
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
      return true;
    } catch (error) {
      document.documentElement.classList.remove('kem-saving');
      toast(t('failed', {error: error.message}), true);
      return false;
    }
  }

  // Text dialog (shelf and section texts on the shelf pages) ------------------------------------------------------
  function editText(name, value, {multiline = false, keepLines = false, onSave, onRemove} = {}) {
    const l = WRITE;
    const box = h(multiline ? 'textarea' : 'input', {value: value?.[l] || '', rows: multiline ? 5 : null,
      placeholder: value?.[other()] || ''});
    const save = () => { closeDialog(); onSave(keepLines ? box.value.trim() : box.value.replace(/\s*\n\s*/g, ' ').trim()); };
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
    });
    const otherText = value?.[other()];
    dialog(h('h2', {text: name}),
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
  const setLang = (obj, key, text) => { obj[key] = written(obj[key], text); };
  // Make the text of el editable in place. Labels inside el (like "Outcome:") stay; the text is replaced by a field
  // holding this language's text, with the other language as a hint when it's still empty.
  function inline(el, value, commit, {name = '', keepLines = false, focusKey = null} = {}) {
    if (!el) return null;
    const field = h('span', {class: 'kem-inline' + (keepLines ? ' kem-lines' : ''), spellcheck: 'true', role: 'textbox',
      'aria-label': name, 'data-placeholder': String(value?.[other()] || '').trim() || name || t('typeHere')});
    field.contentEditable = EDITABLE;
    field.textContent = value?.[WRITE] || '';
    if (focusKey) field.dataset.focusKey = focusKey;
    // What the page showed while this language's text is empty (a usual heading, the other language): back on leaving.
    const shownBefore = [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join('').trim();
    if (!String(value?.[WRITE] || '').trim() && shownBefore) el.dataset.kemFallback = shownBefore;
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
  // sideways: the items are in a row (an album), so they move left and right.
  function itemTools(list, index, onChange, sideways = false) {
    const tool = (text, title, disabled, fn) => h('button', {type: 'button', class: 'kem-tool', title, 'aria-label': title,
      disabled: disabled || null, onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); }}, text);
    return h('span', {class: 'kem-tools'},
      tool(sideways ? '←' : '↑', t(sideways ? 'moveLeft' : 'up'), index === 0, () => onChange((arr) => { [arr[index - 1], arr[index]] = [arr[index], arr[index - 1]]; })),
      tool(sideways ? '→' : '↓', t(sideways ? 'moveRight' : 'down'), index === list.length - 1, () => onChange((arr) => { [arr[index + 1], arr[index]] = [arr[index], arr[index + 1]]; })),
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
      inline(li, items[i], (v) => quickSave((g) => { g[key][at] = written(g[key][at], v); }), {name, focusKey: `${key}-${at}`});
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
      const title = written(m.title, v);
      x.layout[k].title = title;
      m.title = title;
      m.el.dataset.title = JSON.stringify(title);
    }), {name: fallback, focusKey: `module-${k}-title`});
  }

  function decorateGuide() {
    const g = current.guide;
    const intro = content.querySelector('.kh-guide-intro');
    if (!intro) return;
    const heading = intro.querySelector('h2');
    inline(heading, g.title, (v) => quickSave((x) => setLang(x, 'title', v)), {name: t('title')});
    const pack = current.located;
    const origin = t('fromPack', {pack: label(pack.packTitle) || pack.pack});
    heading?.after(h('p', {class: 'kem-guide-language', text: origin}));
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
      if (m.module === 'figures') (m.look === 'album' ? decorateAlbum : decorateFigures)(m, k);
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
    decorateEntryParts();
    decorateModules();
  }
  // BOTHY_KNOWLEDGE_ENTRIES_V1: quick facts on the title card, and key facts, tables, callouts and see-also links.
  const entryItem = (m) => (current.guide[INDEXED[m.module]] || [])[m.index];
  const typeIn = (m, change) => quickSave((g) => change(g[INDEXED[m.module]][m.index]));
  const reshape = (m, change, focus) => saveGuide((g) => change(g[INDEXED[m.module]][m.index]), focus);
  const smallTool = (text, title, fn) => h('button', {type: 'button', class: 'kem-tool', title, 'aria-label': title,
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); }}, text);
  function decorateEntryParts() {
    const g = current.guide;
    content.querySelectorAll('.kh-guide-intro [data-field="facts"][data-fact]').forEach((pill) => {
      const i = Number(pill.dataset.fact), fact = (g.facts || [])[i];
      if (!fact) return;
      inline(pill.querySelector('span'), fact.label, (v) => quickSave((x) => setLang(x.facts[i], 'label', v)), {name: t('factLabel'), focusKey: `facts-${i}-label`});
      inline(pill.querySelector('strong'), fact.value, (v) => quickSave((x) => setLang(x.facts[i], 'value', v)), {name: t('factValue'), focusKey: `facts-${i}-value`});
      pill.append(smallTool('✕', t('removeFact'), () => saveGuide((x) => { x.facts.splice(i, 1); if (!x.facts.length) delete x.facts; })));
    });
    content.querySelectorAll('.kh-guide-note[data-style="text"]').forEach((box) => box.append(h('small', {class: 'kem-note kem-text-hint', text: t('textHint')})));
    for (const m of placed()) {
      if (m.module === 'factsheet') decorateFactsheet(m);
      if (m.module === 'table') decorateTable(m);
      if (m.module === 'callout') decorateCallout(m);
      if (m.module === 'links') decorateLinks(m);
      if (m.module === 'qa') decorateQa(m);
      if (m.module === 'quote') decorateQuote(m);
      if (m.module === 'features') decorateFeatures(m);
      if (m.module === 'lookalike') decorateLookalike(m);
      if (m.module === 'season') decorateSeason(m);
      if (m.module === 'comparison') decorateComparison(m);
      if (m.module === 'media') decorateMedia(m);
      if (m.module === 'place') decoratePlaces(m);
    }
  }
  function decorateFactsheet(m) {
    const sheet = entryItem(m);
    if (!sheet) return;
    inline(m.el.querySelector('header h3'), sheet.title, (v) => typeIn(m, (x) => setLang(x, 'title', v)), {name: moduleText('factsheet', 0), focusKey: `factsheet-${m.index}-title`});
    m.el.querySelectorAll('.kh-fact-row').forEach((row, j) => {
      if (!sheet.rows[j]) return;
      inline(row.querySelector('dt'), sheet.rows[j].label, (v) => typeIn(m, (x) => setLang(x.rows[j], 'label', v)), {name: t('factLabel'), focusKey: `factsheet-${m.index}-${j}-label`});
      inline(row.querySelector('dd'), sheet.rows[j].value, (v) => typeIn(m, (x) => setLang(x.rows[j], 'value', v)), {name: t('factValue'), focusKey: `factsheet-${m.index}-${j}-value`});
      row.append(itemTools(sheet.rows, j, (fn) => reshape(m, (x) => fn(x.rows))));
    });
    m.el.querySelector('.kh-fact-list')?.after(h('button', {type: 'button', class: 'kem-add', onclick: () =>
      reshape(m, (x) => x.rows.push({label: pair(), value: pair()}), `factsheet-${m.index}-${sheet.rows.length}-label`)}, '+ ' + t('addFactRow')));
  }
  function decorateTable(m) {
    const table = entryItem(m);
    if (!table) return;
    const cols = table.header.length;
    inline(m.el.querySelector('header h3'), table.title, (v) => typeIn(m, (x) => setLang(x, 'title', v)), {name: moduleText('table', 0), focusKey: `table-${m.index}-title`});
    m.el.querySelectorAll('thead th').forEach((th, c) => {
      inline(th, table.header[c], (v) => typeIn(m, (x) => setLang(x.header, c, v)), {name: t('columnHeading'), focusKey: `table-${m.index}-h${c}`});
      if (cols > 1) th.append(smallTool('✕', t('removeColumn'), () => reshape(m, (x) => { x.header.splice(c, 1); x.rows.forEach((row) => row.splice(c, 1)); })));
    });
    m.el.querySelector('thead tr')?.append(h('th', {class: 'kem-row-tools-head'}));
    m.el.querySelectorAll('tbody tr').forEach((tr, r) => {
      tr.querySelectorAll('td').forEach((td, c) => inline(td, table.rows[r][c], (v) => typeIn(m, (x) => setLang(x.rows[r], c, v)), {name: t('cell'), focusKey: `table-${m.index}-${r}-${c}`}));
      tr.append(h('td', {class: 'kem-row-tools'}, itemTools(table.rows, r, (fn) => reshape(m, (x) => fn(x.rows)))));
    });
    m.el.querySelector('.kh-entry-table-wrap')?.after(h('div', {class: 'kem-table-adds'},
      h('button', {type: 'button', class: 'kem-add', onclick: () =>
        reshape(m, (x) => x.rows.push(x.header.map(() => pair())), `table-${m.index}-${table.rows.length}-0`)}, '+ ' + t('addTableRow')),
      cols < 8 ? h('button', {type: 'button', class: 'kem-add', onclick: () =>
        reshape(m, (x) => { x.header.push(pair()); x.rows.forEach((row) => row.push(pair())); }, `table-${m.index}-h${cols}`)}, '+ ' + t('addColumn')) : null));
  }
  function decorateCallout(m) {
    const c = entryItem(m);
    if (!c) return;
    inline(m.el.querySelector('header h3'), c.title, (v) => typeIn(m, (x) => setLang(x, 'title', v)), {name: moduleText('callout', 0), focusKey: `callout-${m.index}-title`});
    inline(m.el.querySelector('p.kh-note-text'), c.text, (v) => typeIn(m, (x) => setLang(x, 'text', v)), {name: t('noteText'), focusKey: `callout-${m.index}-text`, keepLines: true});
    m.el.querySelector('.kh-callout').append(h('small', {class: 'kem-note kem-text-hint', text: t('textHint')}));
  }
  function calloutTypeDialog(index) {
    let type = (current.guide.callouts || [])[index]?.type || 'tip';
    const types = (T[lang()] || T.en).calloutTypes;
    const choices = h('div', {class: 'kem-choice'}, ['info', 'tip', 'caution', 'danger'].map((v) =>
      h('label', {}, h('input', {type: 'radio', name: 'kemCalloutType', checked: v === type, onchange: () => { type = v; }}), h('span', {text: types[v]}))));
    dialog(h('h2', {text: t('calloutType')}), choices,
      actions(button(t('cancel'), closeDialog), button(t('save'), () => { closeDialog(); saveGuide((g) => { g.callouts[index].type = type; }); }, true)));
  }
  function decorateLinks(m) {
    const block = entryItem(m);
    if (!block) return;
    inline(m.el.querySelector('header h3'), block.title, (v) => typeIn(m, (x) => setLang(x, 'title', v)), {name: moduleText('links', 0), focusKey: `links-${m.index}-title`});
    // In edit mode a link is a text to change, not a way off the page.
    m.el.addEventListener('click', (e) => { if (e.target.closest('a.kh-link-item')) e.preventDefault(); }, true);
    m.el.querySelectorAll('.kh-link-list > li').forEach((li, j) => {
      if (!block.items[j]) return;
      inline(li.querySelector('.kh-link-text'), block.items[j].label, (v) => typeIn(m, (x) => setLang(x.items[j], 'label', v)), {name: t('linkText'), focusKey: `links-${m.index}-${j}`});
      li.append(itemTools(block.items, j, (fn) => reshape(m, (x) => fn(x.items))));
    });
    m.el.querySelector('.kh-link-list')?.after(h('button', {type: 'button', class: 'kem-add', onclick: () => linkDialog(m)}, '+ ' + t('addLink')));
  }
  function linkDialog(m) {
    let mode = 'entry';
    const shelves = Object.values(window.KNOWLEDGE_HUB_CONTENT?.categories || {});
    const entry = h('select', {}, h('option', {value: ''}, '—'), shelves.filter((c) => (c.guides || []).length).map((c) =>
      h('optgroup', {label: label(c.title) || c.id}, c.guides.map((g) => h('option', {value: `guide:${c.id}/${g.id}`}, label(g.title) || g.id)))));
    const address = h('input', {type: 'text', placeholder: 'https://'});
    const text = h('input', {type: 'text'});
    const entryBox = field(t('linkEntry'), entry), addressBox = field(t('linkAddress'), address, t('linkAddressHint'));
    addressBox.hidden = true;
    const modes = h('div', {class: 'kem-choice'}, [['entry', t('linkEntry')], ['address', t('linkAddress')]].map(([v, words]) =>
      h('label', {}, h('input', {type: 'radio', name: 'kemLinkMode', checked: v === mode, onchange: () => { mode = v; entryBox.hidden = v !== 'entry'; addressBox.hidden = v === 'entry'; }}), h('span', {text: words}))));
    formDialog(t('addLink'), null, [h('div', {class: 'kem-field'}, h('span', {text: t('linkTo')}), modes), entryBox, addressBox, field(t('linkText'), text)], async () => {
      const to = mode === 'entry' ? entry.value : address.value.trim();
      if (mode === 'entry' && !to) throw new Error(t('linkPick'));
      if (mode !== 'entry' && !/^(?:\/(?!\/)|https?:\/\/)\S+$/.test(to)) throw new Error(t('linkBad'));
      closeDialog();
      reshape(m, (x) => x.items.push({to, label: {...pair(), [WRITE]: text.value.trim()}}));
    }, t('add'));
  }
  // Release 2 (profiles and comparisons) ------------------------------------------------------------------------
  // The community site (contribute…) has no media folder and no Maps; its page body says it is that site.
  const onCommunitySite = () => document.body.hasAttribute('data-community-kind');
  const addButton = (text, fn) => h('button', {type: 'button', class: 'kem-add', onclick: fn}, '+ ' + text);
  const hint = (text) => h('small', {class: 'kem-note kem-text-hint', text});
  const blockTitle = (m, block, name) => inline(m.el.querySelector('header h3'), block.title, (v) => typeIn(m, (x) => setLang(x, 'title', v)),
    {name, focusKey: `${m.module}-${m.index}-title`});
  function decorateQa(m) {
    const b = entryItem(m);
    if (!b) return;
    blockTitle(m, b, moduleText('qa', 0));
    m.el.querySelectorAll('.kh-qa-item').forEach((row, j) => {
      if (!b.items[j]) return;
      inline(row.querySelector('dt'), b.items[j].q, (v) => typeIn(m, (x) => setLang(x.items[j], 'q', v)), {name: t('question'), focusKey: `qa-${m.index}-${j}-q`});
      inline(row.querySelector('.kh-note-text'), b.items[j].a, (v) => typeIn(m, (x) => setLang(x.items[j], 'a', v)), {name: t('answer'), focusKey: `qa-${m.index}-${j}-a`, keepLines: true});
      row.append(itemTools(b.items, j, (fn) => reshape(m, (x) => fn(x.items))));
    });
    m.el.querySelector('.kh-qa-list')?.after(addButton(t('addQuestion'), () => reshape(m, (x) => x.items.push({q: pair(), a: pair()}), `qa-${m.index}-${b.items.length}-q`)),
      hint(t('textHint')));
  }
  function decorateQuote(m) {
    const q = entryItem(m);
    if (!q) return;
    inline(m.el.querySelector('.kh-note-text'), q.text, (v) => typeIn(m, (x) => setLang(x, 'text', v)), {name: t('quoteText'), focusKey: `quote-${m.index}-text`, keepLines: true});
    inline(m.el.querySelector('.kh-quote-source'), q.source, (v) => typeIn(m, (x) => setLang(x, 'source', v)), {name: t('quoteSource'), focusKey: `quote-${m.index}-source`});
    m.el.querySelector('.kh-quote')?.after(hint(t('textHint')));
  }
  // A picture of the entry for a feature or a look-alike (the entry's own pictures, with their licences).
  function choosePictureDialog(chosen, set) {
    const figs = current.guide.figures || [];
    const pick = (src) => { closeDialog(); set(src); };
    const choices = figs.length ? h('div', {class: 'kem-picture-choices'},
      figs.map((f) => h('button', {type: 'button', class: 'kem-picture-choice', 'aria-pressed': f.src === chosen ? 'true' : 'false',
        title: label(f.alt) || '', onclick: () => pick(f.src)}, h('img', {src: f.src, alt: label(f.alt) || ''}))),
      h('button', {type: 'button', class: 'kem-picture-choice kem-picture-none', 'aria-pressed': chosen ? 'false' : 'true', onclick: () => pick(null)}, t('noPicture')))
      : h('p', {class: 'kem-note', text: t('noPicturesYet')});
    dialog(h('h2', {text: t('pickPicture')}), choices, actions(button(t('cancel'), closeDialog)));
  }
  const pictureTool = (m, item, change) => smallTool(svgIcon('image', 'kem-tool-icon'), t('pictureTool'), () => choosePictureDialog(item.picture, (src) =>
    reshape(m, (x) => { const target = change(x); if (src) target.picture = src; else delete target.picture; })));
  function decorateFeatures(m) {
    const b = entryItem(m);
    if (!b) return;
    blockTitle(m, b, moduleText('features', 0));
    m.el.querySelectorAll('.kh-feature-row').forEach((row, j) => {
      if (!b.rows[j]) return;
      inline(row.querySelector('dt'), b.rows[j].label, (v) => typeIn(m, (x) => setLang(x.rows[j], 'label', v)), {name: t('factLabel'), focusKey: `features-${m.index}-${j}-label`});
      inline(row.querySelector('dd'), b.rows[j].value, (v) => typeIn(m, (x) => setLang(x.rows[j], 'value', v)), {name: t('factValue'), focusKey: `features-${m.index}-${j}-value`});
      const tools = itemTools(b.rows, j, (fn) => reshape(m, (x) => fn(x.rows)));
      tools.prepend(pictureTool(m, b.rows[j], (x) => x.rows[j]));
      row.append(tools);
    });
    m.el.querySelector('.kh-fact-list')?.after(addButton(t('addFeature'), () =>
      reshape(m, (x) => x.rows.push({label: pair(), value: pair()}), `features-${m.index}-${b.rows.length}-label`)));
  }
  function decorateLookalike(m) {
    const b = entryItem(m);
    if (!b) return;
    blockTitle(m, b, moduleText('lookalike', 0));
    m.el.querySelectorAll('.kh-lookalike').forEach((card_, j) => {
      if (!b.items[j]) return;
      inline(card_.querySelector('h4'), b.items[j].name, (v) => typeIn(m, (x) => setLang(x.items[j], 'name', v)), {name: t('lookalikeName'), focusKey: `lookalike-${m.index}-${j}-name`});
      inline(card_.querySelector('.kh-note-text'), b.items[j].text, (v) => typeIn(m, (x) => setLang(x.items[j], 'text', v)), {name: t('lookalikeText'), focusKey: `lookalike-${m.index}-${j}-text`, keepLines: true});
      const tools = itemTools(b.items, j, (fn) => reshape(m, (x) => fn(x.items)));
      tools.prepend(pictureTool(m, b.items[j], (x) => x.items[j]));
      card_.append(tools);
    });
    m.el.querySelector('.kh-lookalike-grid')?.after(addButton(t('addLookalike'), () =>
      reshape(m, (x) => x.items.push({name: pair(), text: pair()}), `lookalike-${m.index}-${b.items.length}-name`)), hint(t('textHint')));
  }
  function decorateSeason(m) {
    const b = entryItem(m);
    if (!b) return;
    blockTitle(m, b, moduleText('season', 0));
    m.el.querySelector('thead tr')?.append(h('th', {class: 'kem-row-tools-head'}));
    m.el.querySelectorAll('tbody tr').forEach((tr_, j) => {
      if (!b.rows[j]) return;
      inline(tr_.querySelector('th'), b.rows[j].label, (v) => typeIn(m, (x) => setLang(x.rows[j], 'label', v)), {name: t('seasonRow'), focusKey: `season-${m.index}-${j}-label`});
      tr_.querySelectorAll('td[data-month]').forEach((td) => {
        const month = Number(td.dataset.month);
        td.tabIndex = 0;
        td.setAttribute('role', 'checkbox');
        td.setAttribute('aria-checked', td.classList.contains('on') ? 'true' : 'false');
        td.setAttribute('aria-label', `${label(b.rows[j].label) || t('seasonRow')}: ${td.title}`);
        const toggle = () => reshape(m, (x) => {
          const months = new Set(x.rows[j].months || []);
          if (months.has(month)) months.delete(month); else months.add(month);
          x.rows[j].months = [...months].sort((a, c) => a - c);
        });
        td.addEventListener('click', toggle);
        td.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      });
      tr_.append(h('td', {class: 'kem-row-tools'}, itemTools(b.rows, j, (fn) => reshape(m, (x) => fn(x.rows)))));
    });
    m.el.querySelector('.kh-season-wrap')?.after(addButton(t('addSeasonRow'), () =>
      reshape(m, (x) => x.rows.push({label: pair(), months: []}), `season-${m.index}-${b.rows.length}-label`)), hint(t('seasonHint')));
  }
  function decorateComparison(m) {
    const b = entryItem(m);
    if (!b) return;
    blockTitle(m, b, moduleText('comparison', 0));
    const words = {what: 'optionWhat', good: 'optionGood', bad: 'optionBad', when: 'optionWhen'};
    m.el.querySelectorAll('.kh-option').forEach((card_, j) => {
      if (!b.options[j]) return;
      inline(card_.querySelector('h4'), b.options[j].name, (v) => typeIn(m, (x) => setLang(x.options[j], 'name', v)), {name: t('optionName'), focusKey: `comparison-${m.index}-${j}-name`});
      card_.querySelectorAll('.kh-option-field').forEach((box) => {
        const key = box.dataset.key;
        inline(box.querySelector('dd'), b.options[j][key], (v) => typeIn(m, (x) => setLang(x.options[j], key, v)), {name: t(words[key]), focusKey: `comparison-${m.index}-${j}-${key}`});
      });
      const tools = h('span', {class: 'kem-tools'},
        smallTool('←', t('up'), () => j > 0 && reshape(m, (x) => { [x.options[j - 1], x.options[j]] = [x.options[j], x.options[j - 1]]; })),
        smallTool('→', t('down'), () => j < b.options.length - 1 && reshape(m, (x) => { [x.options[j + 1], x.options[j]] = [x.options[j], x.options[j + 1]]; })),
        b.options.length > 1 ? smallTool('✕', t('remove'), () => reshape(m, (x) => { x.options.splice(j, 1); })) : null);
      card_.append(tools);
    });
    if (b.options.length < 4) m.el.querySelector('.kh-option-grid')?.after(addButton(t('addOption'), () =>
      reshape(m, (x) => x.options.push(newOption()), `comparison-${m.index}-${b.options.length}-name`)));
  }
  function decorateMedia(m) {
    const b = entryItem(m);
    if (!b) return;
    blockTitle(m, b, moduleText('media', 0));
    m.el.querySelectorAll('.kh-clip').forEach((li, j) => {
      if (!b.items[j]) return;
      inline(li.querySelector('.kh-clip-name'), b.items[j].label, (v) => typeIn(m, (x) => setLang(x.items[j], 'label', v)), {name: t('clipName'), focusKey: `media-${m.index}-${j}`});
      li.append(itemTools(b.items, j, (fn) => reshape(m, (x) => fn(x.items))));
    });
    if (!onCommunitySite()) m.el.querySelector('.kh-clip-list')?.after(addButton(t('addClip'), () => clipDialog(m)));
  }
  async function clipDialog(m) {
    let items = [];
    try {
      const base = window.KnowledgeMediaV1?.apiBase?.() ?? '';
      const r = await fetch(`${base}/api/items?category=${encodeURIComponent(current.located.category)}`, {cache: 'no-store'});
      if (!r.ok) throw new Error();
      items = (await r.json()).items || [];
    } catch (_) { toast(t('clipLoad'), true); return; }
    if (!items.length) { dialog(h('h2', {text: t('addClip')}), h('p', {class: 'kem-note', text: t('clipNone')}), actions(button(t('cancel'), closeDialog))); return; }
    let chosen = items[0];
    const list_ = h('div', {class: 'kem-choice kem-clip-choice'}, items.map((item, i) =>
      h('label', {}, h('input', {type: 'radio', name: 'kemClip', checked: i === 0, onchange: () => { chosen = item; }}),
        h('span', {text: `${item.title || item.storedName} · ${String(item.mime || '').startsWith('audio/') ? 'Audio' : 'Video'}`}))));
    dialog(h('h2', {text: t('pickClip')}), list_, actions(button(t('cancel'), closeDialog), button(t('add'), () => {
      closeDialog();
      reshape(m, (x) => x.items.push({file: chosen.storedName, label: {...pair(), [WRITE]: chosen.title || ''}}));
    }, true)));
  }
  function parseCoordinates(text) {
    const m_ = String(text || '').trim().match(/^(-?\d{1,2}(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)$/);
    if (!m_) return null;
    const lat = Number(m_[1].replace(',', '.')), lon = Number(m_[2].replace(',', '.'));
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? {lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6} : null;
  }
  function placeDialog(m, j) {
    const b = entryItem(m), item = j === null ? null : b.items[j];
    const name = h('input', {type: 'text', value: label(item?.name) || ''});
    const coords = h('input', {type: 'text', inputmode: 'decimal', placeholder: '47.5123, 9.2501', value: item ? `${item.lat}, ${item.lon}` : ''});
    const note = h('input', {type: 'text', value: label(item?.note) || ''});
    const fields = item ? [field(t('placeCoords'), coords, t('placeCoordsHint'))]
      : [field(t('placeName'), name), field(t('placeCoords'), coords, t('placeCoordsHint')), field(t('placeNote'), note)];
    formDialog(item ? t('editPlace') : t('addPlace'), null, fields, async () => {
      const at = parseCoordinates(coords.value);
      if (!at) throw new Error(t('placeBad'));
      closeDialog();
      if (item) reshape(m, (x) => Object.assign(x.items[j], at));
      else reshape(m, (x) => x.items.push({name: {...pair(), [WRITE]: name.value.trim()}, note: {...pair(), [WRITE]: note.value.trim()}, ...at}));
    }, item ? t('save') : t('add'));
  }
  function decoratePlaces(m) {
    const b = entryItem(m);
    if (!b) return;
    blockTitle(m, b, moduleText('place', 0));
    m.el.addEventListener('click', (e) => { if (e.target.closest('a.kh-place-open')) e.preventDefault(); }, true);
    m.el.querySelectorAll('.kh-place').forEach((li, j) => {
      if (!b.items[j]) return;
      inline(li.querySelector('.kh-place-name'), b.items[j].name, (v) => typeIn(m, (x) => setLang(x.items[j], 'name', v)), {name: t('placeName'), focusKey: `place-${m.index}-${j}-name`});
      inline(li.querySelector('.kh-place-note'), b.items[j].note, (v) => typeIn(m, (x) => setLang(x.items[j], 'note', v)), {name: t('placeNote'), focusKey: `place-${m.index}-${j}-note`});
      const tools = itemTools(b.items, j, (fn) => reshape(m, (x) => fn(x.items)));
      tools.prepend(smallTool(svgIcon('pin', 'kem-tool-icon'), t('coordsTool'), () => placeDialog(m, j)));
      li.append(tools);
    });
    m.el.querySelector('.kh-place-list')?.after(addButton(t('addPlace'), () => placeDialog(m, null)));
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
    // An album is a pictures module with a look of its own: its pictures are part of the same list.
    {module: 'figures', look: 'album', key: 'figures', icon: 'album', tone: 'violet', make: () => []},
    // BOTHY_KNOWLEDGE_ENTRIES_V1: modules beyond how-tos. "text" is an own section in the Text form; the others are
    // indexed like own sections (the n-th module of a kind shows the n-th item of its list).
    {module: 'text', key: 'notes', icon: 'list', tone: 'teal', text: true},
    {module: 'factsheet', key: 'factSheets', icon: 'list', tone: 'blue', indexed: true,
      make: () => ({title: pair(), rows: [{label: pair(), value: pair()}]}), focus: (n) => `factsheet-${n}-0-label`},
    {module: 'table', key: 'tables', icon: 'table', tone: 'teal', indexed: true,
      make: () => ({title: pair(), header: [pair(), pair(), pair()], rows: [[pair(), pair(), pair()]]}), focus: (n) => `table-${n}-h0`},
    {module: 'callout', key: 'callouts', icon: 'lightbulb', tone: 'green', indexed: true,
      make: () => ({type: 'tip', title: pair(), text: pair()}), focus: (n) => `callout-${n}-text`},
    {module: 'links', key: 'links', icon: 'guides', tone: 'violet', indexed: true, make: () => ({title: pair(), items: []})},
    // Release 2: profiles and comparisons.
    {module: 'features', key: 'features', icon: 'search', tone: 'blue', indexed: true,
      make: () => ({title: pair(), rows: [{label: pair(), value: pair()}]}), focus: (n) => `features-${n}-0-label`},
    {module: 'lookalike', key: 'lookalikes', icon: 'alert', tone: 'amber', indexed: true,
      make: () => ({title: pair(), items: [{name: pair(), text: pair()}]}), focus: (n) => `lookalike-${n}-0-name`},
    {module: 'season', key: 'seasons', icon: 'clock', tone: 'green', indexed: true,
      make: () => ({title: pair(), rows: [{label: pair(), months: []}]}), focus: (n) => `season-${n}-0-label`},
    {module: 'comparison', key: 'comparisons', icon: 'planning', tone: 'teal', indexed: true,
      make: () => ({title: pair(), options: [newOption(), newOption()]}), focus: (n) => `comparison-${n}-0-name`},
    {module: 'qa', key: 'qas', icon: 'info', tone: 'blue', indexed: true,
      make: () => ({title: pair(), items: [{q: pair(), a: pair()}]}), focus: (n) => `qa-${n}-0-q`},
    {module: 'quote', key: 'quotes', icon: 'book', tone: 'violet', indexed: true,
      make: () => ({source: pair(), text: pair()}), focus: (n) => `quote-${n}-text`},
    {module: 'media', key: 'media', icon: 'play', tone: 'blue', indexed: true, bothyOnly: true, make: () => ({title: pair(), items: []})},
    {module: 'place', key: 'places', icon: 'pin', tone: 'green', indexed: true, make: () => ({title: pair(), items: []})},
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
    box.innerHTML = `<svg class="kh-icon"><use></use></svg>`; box.querySelector('use').setAttribute('href', `#kh-icon-${name}`); return box; };
  const noteFilled = (note) => filled({title: note?.title, text: note?.text});
  const WIDE = {figures: false, album: true, technical: true, tools: false, warning: false, steps: true, note: true, checks: false, mistakes: false, sources: true,
    factsheet: false, table: true, callout: false, links: true,
    features: false, lookalike: true, season: true, comparison: true, qa: true, quote: false, media: true, place: false};
  const INDEXED = {factsheet: 'factSheets', table: 'tables', callout: 'callouts', links: 'links',
    qa: 'qas', quote: 'quotes', features: 'features', lookalike: 'lookalikes', season: 'seasons', comparison: 'comparisons',
    media: 'media', place: 'places'};
  const newOption = () => ({name: pair(), what: pair(), good: pair(), bad: pair(), when: pair()});
  const nameOf = (m) => m.look || m.module;  // the name an album has in the texts and WIDE, for a palette entry or a placed module
  const moduleText = (module, part) => ((T[lang()] || T.en).modules[module] || [module, ''])[part];
  const moduleGrid = () => content.querySelector('.kh-guide-modules');
  const SLICED = {figures: 'figures', tools: 'tools', steps: 'steps', checks: 'checks', mistakes: 'mistakes'};  // module: its list
  const placed = () => [...(moduleGrid()?.querySelectorAll(':scope > .kh-module') || [])].map((el) => {
    let title = null;
    try { title = el.dataset.title ? JSON.parse(el.dataset.title) : null; } catch (_) { /* none */ }
    return {module: el.dataset.module, look: el.dataset.look || null, wide: el.dataset.wide === '1', note: el.dataset.note === undefined ? null : Number(el.dataset.note),
      index: el.dataset.index === undefined ? null : Number(el.dataset.index),
      from: Number(el.dataset.from || 0), count: Number(el.dataset.count || 0), title, el};
  });
  const partOf = (m) => JSON.parse(JSON.stringify((current.guide[SLICED[m.module]] || []).slice(m.from, m.from + m.count)));
  // The layout entry of each module: list modules that are on the page more than once say how many items each shows.
  const layoutOf = (items) => items.map((m) => {
    const entry = {module: m.module, wide: Boolean(m.wide)};
    if (SLICED[m.module] && items.filter((x) => x.module === m.module).length > 1) entry.count = m.fresh ? m.fresh.length : m.count;
    if (m.look) entry.look = m.look;
    if (m.title && Object.values(m.title).some((v) => String(v).trim())) entry.title = m.title;
    return entry;
  });
  // Change the part of a list that copy k shows (fn gets that part as an array), save, and show the page again.
  function editPart(k, fn, focus) {
    const items = placed();
    const part = partOf(items[k]);
    fn(part);
    items[k].fresh = part;
    return saveGuide((g) => withLayout(g, items), focus);
  }
  const hasModule = (def) => def.module === 'sources' ? has('sourceRefs') || has('externalRefs') : has(def.key);
  // Save the modules in this order; own sections (notes) are kept in the order they appear on the page.
  function withLayout(g, items) {
    const old = g.notes || [];
    const notes = items.filter((m) => m.module === 'note').map((m) => m.fresh || old[m.note]).filter(Boolean);
    if (notes.length) g.notes = notes; else delete g.notes;
    for (const [module, key] of Object.entries(INDEXED)) {  // the same for key facts, tables, callouts, see also
      const before = g[key] || [];
      const list_ = items.filter((m) => m.module === module).map((m) => m.fresh || before[m.index]).filter(Boolean);
      if (list_.length) g[key] = list_; else delete g[key];
    }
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
    if (def.indexed || def.text) {  // as often as wanted, each with its own content
      const module = def.text ? 'note' : def.module;
      const fresh = def.text ? {title: pair(), text: pair(), icon: 'info', color: 'teal', style: 'text'} : def.make();
      const n = items.slice(0, at).filter((m) => m.module === module).length;
      items.splice(at, 0, {module, wide: WIDE[module], fresh});
      saveGuide((g) => withLayout(g, items), def.text ? `notes-${n}-text` : def.focus ? def.focus(n) : null);
      return;
    }
    const sliced = Boolean(SLICED[def.module]);
    const asNote = def.module === 'note' || (!sliced && hasModule(def));
    const item = {module: asNote ? 'note' : def.module, look: def.look || null, wide: WIDE[nameOf(def)]};
    if (asNote) item.fresh = note || {title: {...pair(), en: (T.en.modules[def.module] || [def.module, ''])[0]}, text: pair(), ...def.preset};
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
        addModule(MODULES.find((d) => d.module === 'note'), dropAt, {title: {...pair(), en: heading.value.trim()}, text: pair(), ...look});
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
      : INDEXED[item.module] ? (g[INDEXED[item.module]] || [])[item.index]
      : item.module === 'sources' ? [...(g.sourceRefs || []), ...(g.externalRefs || [])] : g[def.key];
    const shownValue = SLICED[item.module] ? partOf(item) : value;
    if (filled(shownValue) && !(await ask(t('removeFieldTitle', {name: moduleText(nameOf(item), 0)}), t('removeFieldText'), t('remove')))) return;
    items.splice(index, 1);
    saveGuide((x) => {
      if (item.module === 'sources') { delete x.sourceRefs; delete x.externalRefs; }
      else if (SLICED[item.module]) { if (!items.some((m) => m.module === item.module)) delete x[def.key]; }
      else if (item.module !== 'note' && !INDEXED[item.module]) delete x[def.key];
      withLayout(x, items);
    });
  }
  function decorateModules() {
    const grid = moduleGrid();
    if (!grid) return;
    const items = placed();
    items.forEach((m, i) => {
      const name = moduleText(m.module === 'note' ? 'custom' : nameOf(m), 0);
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
        m.module === 'callout' ? tool('◐', t('calloutType'), () => calloutTypeDialog(m.index)) : null,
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
    const tiles = MODULES.filter((d) => !(d.bothyOnly && onCommunitySite())).map((d) => {
      const present = d.module === 'figures' ? placed().some((m) => nameOf(m) === nameOf(d))
        : d.module !== 'note' && !d.indexed && !d.text && hasModule(d);
      const single = present && d.module === 'sources';  // sources: already here, add to that one
      const name = moduleText(d.custom ? 'custom' : nameOf(d), 0);
      const tile = h('button', {type: 'button', class: 'kem-palette-tile' + (single ? ' kem-tile-here' : '') + (d.custom ? ' kem-tile-custom' : ''),
        'data-module': nameOf(d)},
        h('span', {class: 'kem-tile-tone', 'data-tone': d.tone}, svgIcon(d.icon)),
        h('span', {class: 'kem-tile-text'}, h('strong', {text: name}),
          h('span', {text: single ? t('onPage') : moduleText(d.custom ? 'custom' : nameOf(d), 1)}),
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
    small.push(h('button', {type: 'button', class: 'kem-chip', onclick: () => {
      closePalette();
      const n = (current.guide.facts || []).length;
      saveGuide((x) => { (x.facts = x.facts || []).push({label: pair(), value: pair()}); }, `facts-${n}-label`);
    }}, t('quickFact')));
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
        const body = {pack: loc.pack, category: loc.category, guide: loc.id, lang: WRITE, note: note.value, pages: pages.value};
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
      dropTarget(fig, ([file]) => pictureDialog(i, file));
    });
    const slot = h('div', {role: 'button', tabindex: '0', class: 'kem-picture-slot', onclick: () => pictureDialog(null, null, k),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pictureDialog(null, null, k); } }},
      h('strong', {text: '+ ' + t('addPicture')}), h('span', {text: t('dropHere')}));
    dropTarget(slot, ([file]) => pictureDialog(null, file, k));
    box.append(slot);
  }
  function decorateAlbum(m, k) {
    const strip = m.el.querySelector('.kh-album-strip');
    if (!strip) return;
    copyHeading(m.el.querySelector('header h3'), m, k, moduleText('album', 0));
    const all = current.guide.figures || [];
    const figs = partOf(m);
    [...strip.querySelectorAll(':scope > figure')].forEach((fig, at) => {
      const i = m.from + at;  // the picture's place in the guide's list
      if (!all[i]) return;
      inline(fig.querySelector('figcaption'), all[i].alt, (v) => quickSave((x) => setLang(x.figures[i], 'alt', v)), {name: t('alt'), focusKey: `figures-${i}-alt`});
      fig.append(h('div', {class: 'kem-figure-tools'}, button(t('replace'), () => pictureDialog(i)), itemTools(figs, at, (fn) => editPart(k, fn), true)));
      dropTarget(fig, ([file]) => pictureDialog(i, file));
    });
    const slot = h('div', {role: 'button', tabindex: '0', class: 'kem-picture-slot kem-album-slot', onclick: () => pictureDialog(null, null, k),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pictureDialog(null, null, k); } }},
      h('strong', {text: '+ ' + t('addPictures')}), h('span', {text: t('dropPictures')}));
    dropTarget(slot, (files) => pictureDialog(null, files, k));
    strip.parentElement.after(slot);  // under the row, so it stays in reach however long the album is
  }
  // onFiles gets the dropped files (at least one).
  function dropTarget(el, onFiles) {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('kem-drag'); });
    el.addEventListener('dragleave', () => el.classList.remove('kem-drag'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('kem-drag');
      const files = [...(e.dataTransfer?.files || [])];
      if (files.length) onFiles(files);
    });
  }
  // index: the picture to replace; otherwise the new one goes at the end of the pictures module `copy` (its place on the page).
  // An album takes several at once: dropped is one file or a list of them.
  function pictureDialog(index, dropped, copy = null) {
    const replacing = index !== null && index !== undefined;
    const many = !replacing && copy !== null && placed()[copy]?.look === 'album';
    const droppedFiles = dropped ? [dropped].flat() : null;
    let remembered = {};
    try { remembered = JSON.parse(localStorage.getItem(PICTURE_KEY) || '{}'); } catch (_) { /* none */ }
    const file = h('input', {type: 'file', accept: 'image/jpeg,image/png,image/webp,image/svg+xml', multiple: many || null, onchange: () => drawAlt()});
    const author = h('input', {value: remembered.author || ''});
    const origin = h('input', {value: remembered.source || ''});
    const otherName = h('input', {placeholder: t('licenceName'), hidden: remembered.licence && !OPEN_LICENCES.includes(remembered.licence) ? null : true,
      value: remembered.licence && !OPEN_LICENCES.includes(remembered.licence) ? remembered.licence : ''});
    const licence = h('select', {onchange: () => { otherName.hidden = licence.value !== 'other'; }},
      OPEN_LICENCES.map((l) => h('option', {value: l, selected: l === (remembered.licence || 'CC BY-SA 4.0')}, l)),
      h('option', {value: 'other', selected: remembered.licence && !OPEN_LICENCES.includes(remembered.licence)}, t('otherLicence')));
    const alt = h('input', {value: replacing ? (current.guide.figures[index].alt?.[WRITE] || '') : ''});
    // What a picture shows is asked here for one picture; several get it on the page, each under its picture.
    const altField = h('label', {class: 'kem-field'}, h('span', {text: t('alt')}), alt);
    const manyHint = h('p', {class: 'kem-note', text: t('picturesHint')});
    const chosen = () => droppedFiles || [...file.files];
    const drawAlt = () => { altField.hidden = chosen().length > 1; manyHint.hidden = !altField.hidden; };
    drawAlt();
    const error = h('p', {class: 'kem-error', hidden: true});
    const go = button(t('save'), async () => {
      const picked = chosen();
      const lic = licence.value === 'other' ? otherName.value.trim() : licence.value;
      const show = (text) => { error.textContent = text; error.hidden = false; };
      if (!picked.length || !author.value.trim() || !origin.value.trim() || !lic) return show(t('pictureNeeds'));
      const big = picked.find((one) => one.size > MAX_PICTURE);
      if (big) return show(picked.length > 1 ? `${big.name}: ${t('tooBig')}` : t('tooBig'));
      go.disabled = true;
      try {
        localStorage.setItem(PICTURE_KEY, JSON.stringify({author: author.value.trim(), source: origin.value.trim(), licence: lic}));
      } catch (_) { /* fine */ }
      const added = [];
      let failed = null;
      for (const [n, one] of picked.entries()) {  // one after another; what is in stays in when a later one fails
        toast(picked.length > 1 ? t('uploadingOf', {n: n + 1, total: picked.length}) : t('uploading'));
        try {
          const data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '');
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(one);
          });
          const up = await post('/image/upload', {pack: current.located.pack, category: current.located.category,
            guide: current.located.id, name: one.name, data, author: author.value, source: origin.value, licence: lic});
          added.push({src: up.url, alt: {...pair(), en: picked.length > 1 ? '' : alt.value.trim()}, kind: 'original-diagram', file: up.file});
        } catch (err) { failed = picked.length > 1 ? `${one.name}: ${err.message}` : err.message; break; }
      }
      if (!added.length) { show(failed); go.disabled = false; return; }
      try {
        closeDialog();
        if (!replacing && copy !== null && placed()[copy]) {
          const saved = await editPart(copy, (arr) => arr.push(...added));
          const strip = saved && placed()[copy]?.el.querySelector('.kh-album-strip');
          if (strip) strip.scrollLeft = strip.scrollWidth;  // the new pictures are at the end of the row
          if (saved && failed) toast(t('addedSome', {n: added.length, total: picked.length, error: failed}), true);
          return;
        }
        await saveGuide((x) => {
          x.figures = x.figures || [];
          if (replacing) {
            x.figures[index].file = added[0].file;
            x.figures[index].src = added[0].src;
            setLang(x.figures[index], 'alt', alt.value.trim());
          } else {
            x.figures.push(...added);
          }
        });
      } catch (err) { show(err.message); go.disabled = false; }
    }, true);
    dialog(h('h2', {text: replacing ? t('replaceTitle') : many ? t('picturesTitle') : t('pictureTitle')}),
      droppedFiles ? h('p', {class: 'kem-note', text: droppedFiles.map((one) => one.name).join(', ')})
        : h('label', {class: 'kem-field'}, h('span', {text: t('pictureFile')}), file),
      altField, manyHint,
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
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } },
      onclick: () => newGuideDialog(route.category, route.section)}, h('strong', {text: '+ ' + t('addGuide')}), h('span', {text: t('addGuideLead')}));
    // In the list of guides; on a section without guides above the "No guides yet" notice.
    const grid = panel.querySelector('.kh-guide-grid');
    const heading = panel.querySelector('.kh-section-heading');
    if (grid) grid.prepend(add); else if (heading) heading.after(add); else panel.prepend(add);
  }
  function decorateAllGuides() {
    const panel = content.querySelector('.kh-page-panel');
    if (!panel) return;
    const controls = h('div', {class: 'kem-collection-actions'},
      button(t('new'), newMenu, true), button(t('getGuides'), getGuidesDialog),
      button(t('deletedTitle'), deletedDialog), button(t('share'), shareDialog),
      h('a', {class: 'cf-btn', href: '/transfer/?tab=packs'}, t('packs')));
    const heading = panel.querySelector('.kh-section-heading');
    if (heading) heading.after(controls); else panel.prepend(controls);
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
  function formDialog(title, lead, fields, onCreate, okText = t('next')) {
    const error = h('p', {class: 'kem-error', hidden: true});
    const go = button(okText, async () => {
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
    let kind = 'howto';
    const kinds = (T[lang()] || T.en).kinds;
    const kindCards = h('div', {class: 'kem-kinds', role: 'radiogroup', 'aria-label': t('entryKind')}, Object.entries(kinds).map(([v, [name, hint]]) =>
      h('label', {class: 'kem-kind'}, h('input', {type: 'radio', name: 'kemKind', value: v, checked: v === kind, onchange: () => { kind = v; }}),
        h('strong', {text: name}), h('span', {text: hint}))));
    formDialog(t('startWriting'), t('startWritingHint'), [h('div', {class: 'kem-field'}, h('span', {text: t('entryKind')}), kindCards,
      h('small', {text: t('kindHint')})), field(t('shelf'), shelfSel), field(t('section'), sectionSel), newBox,
      field(t('guideTitle'), title)], async () => {
      if (!title.value.trim()) throw new Error(t('guideTitle'));
      let section = sectionSel.value;
      if (section === '__new') {
        if (!newName.value.trim()) throw new Error(t('sectionName'));
        section = (await post('/section/create', {category: shelfSel.value, title: newName.value, lang: WRITE})).section;
      }
      const r = await post('/guide/create', {category: shelfSel.value, section, title: title.value, kind, lang: WRITE});
      goTo(`#/guide/${r.category}/${r.id}`);
    });
  }
  async function newSectionDialog(preShelf) {
    const data = await shelfData();
    const shelfSel = shelfSelect(data, preShelf || where().shelf || data.shelves[0]?.id);
    const name = h('input', {});
    const desc = h('input', {});
    formDialog(t('newSection'), t('newSectionHint'), [field(t('shelf'), shelfSel), field(t('name'), name), field(t('description'), desc)], async () => {
      const r = await post('/section/create', {category: shelfSel.value, title: name.value, description: desc.value, lang: WRITE});
      goTo(`#/category/${r.category}/overview`);
    });
  }
  async function newPageDialog(preShelf) {
    const data = await shelfData();
    const shelfSel = shelfSelect(data, preShelf || where().shelf || data.shelves[0]?.id);
    const name = h('input', {});
    formDialog(t('newPage'), t('newPageHint'), [field(t('shelf'), shelfSel), field(t('pageTitle'), name)], async () => {
      const r = await post('/page/create', {category: shelfSel.value, title: name.value, lang: WRITE});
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
      const r = await post('/shelf/create', {title: name.value, group: group.value, icon: chosen, description: desc.value, lang: WRITE});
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
      choice(t('newShelf'), t('newShelfHint'), () => newShelfDialog()),
      choice(t('newProtocolMenu'), t('newProtocolHint'), () => newProtocolStart())),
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
        onSave: async (v) => { await post('/shelf/update', {category: categoryId, title: v, lang: WRITE}); reloadKeepingPlace(); }})));
    }
    const intro = hero?.querySelector('.kh-intro-detail');
    if (intro) {
      intro.open = true;
      const p = intro.querySelector('p');
      if (p) {
        p.classList.add('kem-text');
        if (!p.textContent.trim()) p.setAttribute('data-kem-empty', t('empty'));
        p.append(pencil(t('shelfIntro'), () => editText(t('shelfIntro'), {en: p.firstChild?.textContent || ''}, {multiline: true,
          onSave: async (v) => { await post('/shelf/update', {category: categoryId, intro: v, lang: WRITE}); reloadKeepingPlace(); }})));
      }
    }
    // The tabs: + Page
    const nav = content.querySelector('.kh-tabs');
    // A shelf without terms hides its Lexicon tab; while editing it's there, to add the first one.
    if (nav && !nav.querySelector('[data-route$="/lexicon"]')) {
      nav.querySelector('[data-route$="/guides"]')?.after(h('button', {type: 'button', class: 'kh-tab kem-tab-lexicon', 'data-route': `#/category/${categoryId}/lexicon`},
        iconSvg('lexicon'), h('span', {text: t('lexiconTab')})));
    }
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
          h('span', {role: 'button', tabindex: '0', class: 'kem-chip', onclick: stop(() => editText(t('describe'), {en: cardEl.querySelector('p')?.textContent || ''}, {multiline: true,
            onSave: async (v) => { await post('/section/update', {category: categoryId, section: sid, description: v, lang: WRITE}); reloadKeepingPlace(); }}))}, '✎ ' + t('describe')),
          sec.custom && sec.mine ? h('span', {role: 'button', tabindex: '0', class: 'kem-chip', onclick: stop(() => editText(t('rename'), sec.title, {
            onSave: async (v) => { await post('/section/update', {category: categoryId, section: sid, title: v, lang: WRITE}); reloadKeepingPlace(); }}))}, t('rename')) : null,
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
      const change = (part, v) => { entries[i][part] = written(entries[i][part], v);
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
    dropTarget(panel, ([file]) => pagePictureDialog(categoryId, savePage, file));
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
        await savePage((x) => { x.blocks.push({type: 'image', src: up.src, alt: {...pair(), en: alt.value.trim()}}); });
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
    let link = null;
    try { link = await get('/community/link'); } catch (_) { /* the community part is left out */ }
    let choice = options[0];
    const author = h('input', {maxlength: 120});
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
      make.disabled = true;
      make.textContent = t('making');
      error.hidden = true;
      try {
        const body = {pack: choice.pack, scope: choice.value, mode: 'shareable', title, author: author.value.trim(), toFiles: true};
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
    // Linked to a community account: Send is the main way, the file the other.
    const SITE_LICENCES = ['CC BY-SA 4.0', 'CC BY 4.0', 'CC0'];
    const packLicence = packs.find((p) => p.id === choice.pack)?.licence;
    const sendLicence = h('select', {}, SITE_LICENCES.map((l) => h('option', {value: l, selected: l === (SITE_LICENCES.includes(packLicence) ? packLicence : 'CC BY-SA 4.0')}, l)));
    const rights = h('input', {type: 'checkbox'});
    const linked = !!link?.linked;
    const send = button(t('send'), async () => {
      if (!rights.checked) { error.textContent = t('sendRightsNeeded'); error.hidden = false; return; }
      send.disabled = true; send.textContent = t('sendingNow'); error.hidden = true;
      try {
        const body = {pack: choice.pack, scope: choice.value, title: name.value.trim() || (choice.value === 'guide' ? label(current.guide.title) : ''),
          author: author.value.trim(), licence: sendLicence.value, rights: true};
        if (choice.value !== 'pack') { body.category = loc.category; body.guide = loc.id; }
        const item = (await post('/community/send', body)).item;
        const text = item.state === 'sent' ? (item.problem ? t('sentDrafts', {problem: item.problem}) : t('sentReview'))
          : item.state === 'failed' ? t('sentFailed', {error: item.error || ''}) : t('sentQueued');
        result.replaceChildren(h('p', {class: 'kem-note' + (item.state === 'failed' ? ' kem-error' : ''), text}),
          item.leftOut ? h('p', {class: 'kem-note', text: t('leftOut', {n: item.leftOut})}) : null,
          item.picturesLeftOut ? h('p', {class: 'kem-note', text: t('drawingsLeftOut', {n: item.picturesLeftOut})}) : null);
        send.hidden = true; make.hidden = true;
        window.BothyCommunity?.refresh?.();
      } catch (err) {
        error.textContent = err.message; error.hidden = false;
        send.disabled = false; send.textContent = t('send');
      }
    }, true);
    if (linked) make.className = 'cf-btn';
    const site = String(link?.site || '').replace(/^https?:\/\//, '');
    const sendPart = linked ? h('section', {class: 'kem-send'}, h('h3', {text: t('sendTitle')}),
      h('p', {class: 'kem-note', text: t('sendLead', {user: link.username, site})}),
      field(t('textLicence'), sendLicence), h('label', {class: 'kem-check'}, rights, h('span', {text: t('sendRights')})))
      : link ? h('p', {class: 'kem-note kem-send-hint'}, t('sendHintText'), ' ',
        h('button', {type: 'button', class: 'cf-btn', onclick: () => { closeDialog(); window.BothyCommunity?.open?.(); }}, t('linkAccount'))) : null;
    dialog(h('h2', {text: t('shareTitle')}), linked ? null : h('p', {class: 'kem-note', text: t('shareLead')}),
      h('div', {class: 'kem-field'}, h('span', {text: t('shareWhat')}), radios),
      h('label', {class: 'kem-field'}, h('span', {text: t('shareName')}), name, h('small', {text: t('shareNameHint')})),
      field(t('shareAuthor'), author), sendPart, linked ? h('p', {class: 'kem-note', text: t('orFile')}) : null,
      error, result, actions(button(t('close'), closeDialog), make, linked ? send : null));
  }
  async function getGuidesDialog() {
    if (window.BothyCommunity) { closeDialog(); window.BothyCommunity.open(); return; }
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

  // Packs, Medical protocols, history and a guide's details ---------------------------------------------------------
  // BOTHY_KNOWLEDGE_PACKS_IN_EDIT_MODE_V1: what the separate editor page used to do, now in edit mode. The
  // Packs dialog moves between views (the packs, one pack, a protocol, export, import) inside the one dialog; status
  // is said in words at the top of the view it leads to.
  const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
  const slugify = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
  const sizeText = (bytes) => bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round((bytes || 0) / 1e3))} kB`;
  const when = (version) => {
    const m = String(version || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})/);
    return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]))
      .toLocaleString(lang() === 'de' ? 'de-DE' : 'en-GB', {dateStyle: 'medium', timeStyle: 'short'}) : String(version || '');
  };
  const countOf = (p) => p.kind === 'medical'
    ? (p.protocols === 1 ? t('protocol1') : t('protocolsN', {n: p.protocols ?? 0}))
    : (p.guides === 1 ? t('guides1') : t('guidesN', {n: p.guides ?? 0}));
  const kindOf = (kind) => (kind === 'medical' ? t('kindMedical') : t('kindKnowledge'));
  const ownerOf = (p) => (p.community ? t('communityPack') : p.readOnly ? t('builtInPack') : t('ownPack'));
  const notice = (text, bad = false) => (text ? h('p', {class: 'kem-notice', role: 'status', 'data-bad': bad || null, text}) : null);
  const subhead = (text) => h('h3', {class: 'kem-subhead', text});
  const row = (main, ...buttons) => h('div', {class: 'kem-row'}, h('span', {class: 'kem-row-main'}, ...main),
    buttons.some(Boolean) ? h('span', {class: 'kem-row-buttons'}, ...buttons) : null);
  const words = (...parts) => parts.filter(Boolean).join(' · ');
  function radios(name, options, selected, onchange) {
    return h('div', {class: 'kem-choice'}, options.map((o) => h('label', {},
      h('input', {type: 'radio', name, value: o.value, checked: o.value === selected, onchange: () => onchange(o.value)}),
      h('span', {class: 'kem-choice-text'}, h('strong', {text: o.label}), o.hint ? h('small', {text: o.hint}) : null))));
  }
  function reviewWords(review, medical) {
    const state = review?.state || 'draft';
    if (state === 'reviewed') return (medical ? t('reviewReviewed') : t('guideReviewed')) + (review.by ? ', ' + t('reviewedByName', {name: review.by}) : '');
    return state === 'ready' ? (medical ? t('reviewReady') : t('stateReady')) : t('reviewDraft');
  }
  // A question asked inside the view, so what was typed in it stays.
  function inlineConfirm() {
    const text = h('p');
    let onOk = null;
    const ok = button('', () => { el.hidden = true; if (onOk) onOk(); }, true);
    const el = h('div', {class: 'kem-confirm', role: 'alert', hidden: true}, text,
      actions(button(t('cancel'), () => { el.hidden = true; }), ok));
    return {el, ask(question, okText, fn) {
      text.textContent = question;
      ok.textContent = okText;
      onOk = fn;
      el.hidden = false;
      el.scrollIntoView({block: 'nearest'});
    }};
  }
  // A pack's name; with its id when another pack has the same name (a copy keeps the name it was copied from).
  const packName = (p, all) => {
    const name = label(p.title) || p.id;
    return (all || []).some((x) => x.id !== p.id && (label(x.title) || x.id) === name) ? `${name} (${p.id})` : name;
  };
  async function shelfNames() {
    try { const data = await shelfData(); return (id) => label(data.shelves.find((s) => s.id === id)?.title) || id; }
    catch (_) { return (id) => id; }
  }

  // BOTHY_PACK_MANAGER_V2: packs are listed and managed in one place, Files › Packs. What used to lead back to the list
  // of packs here says its message and closes.
  function packsDialog(message = '', bad = false) {
    closeDialog();
    if (message) toast(message, bad);
  }
  // Deleted guides of all your Knowledge packs, with Restore.
  async function deletedDialog() {
    let packs = [];
    try { packs = ((await get('/packs')).packs || []).filter((p) => p.kind !== 'medical' && !p.readOnly); } catch (err) { toast(err.message, true); return; }
    const shelfName = await shelfNames();
    const rows = [];
    for (const p of packs) {
      let gone = [];
      try { gone = (await get('/deleted', {pack: p.id})).guides || []; } catch (_) { /* shown as none */ }
      for (const g of gone) rows.push(row([h('strong', {text: label(g.title) || g.id}),
        h('small', {text: words(packName(p, packs), shelfName(g.category), t('deletedOn', {when: when(g.version)}))})],
        button(t('restore'), async (e) => {
          e.currentTarget.disabled = true;
          try {
            await post('/history/restore', {pack: p.id, category: g.category, id: g.id, version: g.version});
            closeDialog();
            goTo(`#/guide/${g.category}/${g.id}`);
          } catch (err) { toast(err.message, true); }
        })));
    }
    dialog(h('h2', {text: t('deletedTitle')}), h('p', {class: 'kem-note', text: t('deletedLead')}),
      rows.length ? h('div', {class: 'kem-rows'}, rows) : h('p', {class: 'kem-note', text: t('noDeleted')}),
      actions(button(t('close'), closeDialog)));
  }

  async function packView(id, message = '', bad = false) {
    let pack, list;
    try { [pack, list] = await Promise.all([get('/pack', {id}), get('/packs')]); } catch (err) { packsDialog(err.message, true); return; }
    const info = (list.packs || []).find((p) => p.id === id) || {id, kind: pack.kind};
    const meta = pack.meta || {};
    const ro = Boolean(meta.readOnly);
    const parts = [];
    if (pack.kind === 'medical') {
      const protocols = pack.protocols || [];
      parts.push(subhead(t('protocolsTitle')), protocols.length
        ? h('div', {class: 'kem-rows'}, protocols.map((p) => row([h('strong', {text: p.title || p.id}),
          h('small', {text: words(p.category, reviewWords(p.review, true))})], button(t('open'), () => protocolEditor(id, p.id)))))
        : h('p', {class: 'kem-note', text: t('noProtocols')}));
      if (!ro) parts.push(h('div', {}, h('button', {type: 'button', class: 'kem-add', onclick: () => protocolEditor(id, null)}, t('newProtocol'))));
    } else if (!ro) {
      let gone = [];
      try { gone = (await get('/deleted', {pack: id})).guides || []; } catch (_) { /* shown as none */ }
      const shelfName = await shelfNames();
      parts.push(subhead(t('deletedTitle')), h('p', {class: 'kem-note', text: t('deletedLead')}), gone.length
        ? h('div', {class: 'kem-rows'}, gone.map((g) => row([h('strong', {text: label(g.title) || g.id}),
          h('small', {text: words(shelfName(g.category), t('deletedOn', {when: when(g.version)}))})],
          button(t('restore'), async (e) => {
            const b = e.currentTarget;
            b.disabled = true;
            try {
              await post('/history/restore', {pack: id, category: g.category, id: g.id, version: g.version});
              closeDialog();
              goTo(`#/guide/${g.category}/${g.id}`);
            } catch (err) { packView(id, err.message, true); }
          }))))
        : h('p', {class: 'kem-note', text: t('noDeleted')}));
    }
    dialog(h('h2', {text: packName({id, title: meta.title}, list.packs)}), notice(message, bad),
      h('p', {class: 'kem-note', text: words(kindOf(pack.kind), countOf(info), ownerOf(info),
        meta.version ? t('versionOf', {v: meta.version}) : '', meta.licence ? t('textsUnder', {licence: meta.licence}) : '')}),
      h('div', {class: 'kem-row-buttons'}, button(t('exportPack'), () => exportDialog(pack)),
        ro ? button(t('makeCopy'), () => copyPackDialog(pack)) : null,
        pack.kind === 'medical' ? h('a', {class: 'cf-btn', href: '/medical/'}, t('openMedical')) : null,
        button(t('removePack'), () => removePackDialog(pack))),
      ...parts,
      actions(h('a', {class: 'cf-btn', href: '/transfer/?tab=packs'}, t('allPacks')), button(t('close'), closeDialog)));
  }

  function newPackDialog(kind = 'knowledge', then = null) {
    const name = h('input', {});
    const id = h('input', {});
    let auto = true;
    name.addEventListener('input', () => { if (auto) id.value = slugify(name.value); });
    id.addEventListener('input', () => { auto = false; });
    const kindSel = h('select', {}, h('option', {value: 'knowledge', selected: kind === 'knowledge'}, t('kindKnowledge')),
      h('option', {value: 'medical', selected: kind === 'medical'}, t('kindMedical')));
    const licence = h('select', {}, OPEN_LICENCES.map((l) => h('option', {value: l, selected: l === 'CC BY-SA 4.0'}, l)),
      h('option', {value: 'private'}, t('privateLicence')));
    const author = h('input', {});
    formDialog(t('newPack'), t('newPackLead'), [field(t('name'), name), field(t('packId'), id, t('idHint')), field(t('packKind'), kindSel),
      field(t('packLicence'), licence), field(t('packAuthor'), author)], async () => {
      if (!name.value.trim()) { name.focus(); throw new Error(t('name')); }
      const r = await post('/packs/create', {id: id.value.trim(), title: name.value.trim(), kind: kindSel.value,
        licence: licence.value, author: author.value.trim()});
      if (then && kindSel.value === 'medical') then(r.pack); else packView(r.pack, t('packMade'));
    });
  }

  function copyPackDialog(pack) {
    const title = label(pack.meta?.title) || pack.pack;
    const name = h('input', {value: `${title} (${lang() === 'de' ? 'Kopie' : 'copy'})`});
    const id = h('input', {value: `${pack.pack}-mine`});
    formDialog(t('makeCopy'), t('copyLead'), [field(t('name'), name), field(t('packId'), id, t('idHint'))], async () => {
      const r = await post('/packs/copy', {pack: pack.pack, newId: id.value.trim(), title: name.value.trim()});
      reloadOnClose = true;
      packView(r.pack, t('copyDone'));
    });
  }

  function removePackDialog(pack) {
    const name = label(pack.meta?.title) || pack.pack;
    const error = h('p', {class: 'kem-error', hidden: true});
    const go = button(t('removePack'), async () => {
      go.disabled = true;
      try {
        await post('/packs/remove', {pack: pack.pack});
        reloadOnClose = true;
        packsDialog(t('packRemoved'));
      } catch (err) { error.textContent = err.message; error.hidden = false; go.disabled = false; }
    }, true);
    dialog(h('h2', {text: t('removePackTitle', {name})}), h('p', {text: t('removePackText')}), error,
      actions(button(t('cancel'), () => packView(pack.pack)), go));
  }

  async function exportDialog(pack) {
    let drives = [];
    try { drives = ((await get('/files')).drives || []).filter((d) => d.writable); } catch (_) { /* no USB sticks */ }
    const meta = pack.meta || {};
    const packTitle = label(meta.title) || pack.pack;
    const loc = current?.located && current.located.pack === pack.pack ? current.located : null;
    const here = where().shelf;
    const shelf = loc ? loc.category : (here && (pack.categories || {})[here] ? here : '');
    const shelfName = await shelfNames();
    const guideName = loc ? (label(current.guide?.title) || loc.id) : '';
    const opt = {scope: 'pack', mode: 'backup', licence: 'CC BY-SA 4.0'};
    const scopes = [{value: 'pack', label: t('wholePack')}];
    if (pack.kind !== 'medical' && shelf) scopes.push({value: 'category', label: t('shelfOnly', {name: shelfName(shelf)})});
    if (pack.kind !== 'medical' && loc) scopes.push({value: 'guide', label: t('guideOnly', {name: guideName})});
    const idInput = h('input', {value: pack.pack});
    const titleInput = h('input', {value: packTitle, maxlength: 120});
    const author = h('input', {maxlength: 120});
    const authorField = field(t('shareAuthor'), author);
    const idField = field(t('fileId'), idInput, t('idHint'));
    authorField.hidden = true;
    const suggest = () => {
      idInput.value = opt.scope === 'category' ? `${pack.pack}-${shelf}` : opt.scope === 'guide' ? loc.id : pack.pack;
      titleInput.value = opt.scope === 'category' ? `${packTitle} · ${shelfName(shelf)}` : opt.scope === 'guide' ? guideName : packTitle;
    };
    const licenceBox = field(t('textLicence'), h('select', {onchange: (e) => { opt.licence = e.target.value; }},
      OPEN_LICENCES.slice(0, 3).map((l) => h('option', {value: l, selected: l === opt.licence}, l))), t('textLicenceHint'));
    licenceBox.hidden = true;
    const showLicence = () => { licenceBox.hidden = !(opt.mode === 'shareable' && !OPEN_LICENCES.includes(meta.licence)); };
    const toFiles = h('input', {type: 'checkbox', checked: true});
    const driveSel = h('select', {}, h('option', {value: ''}, t('noDrive')), drives.map((d) => h('option', {value: d.id}, d.label)));
    const status = h('p', {class: 'kem-note', role: 'status', hidden: true});
    const result = h('div', {class: 'kem-result'});
    const go = button(t('exportBtn'), async () => {
      go.disabled = true;
      status.className = 'kem-note';
      status.textContent = t('exporting');
      status.hidden = false;
      result.replaceChildren();
      try {
        const body = {pack: pack.pack, scope: opt.scope, mode: opt.mode, id: idInput.value.trim(), toFiles: toFiles.checked,
          drive: driveSel.value || null, licence: licenceBox.hidden ? null : opt.licence, title: titleInput.value.trim(), author: opt.mode === 'shareable' ? author.value.trim() : undefined};
        if (opt.scope !== 'pack') { body.category = shelf; if (loc) body.guide = loc.id; }
        const r = await post('/export', body);
        const s = r.summary || {};
        status.hidden = true;
        result.replaceChildren(...[h('h3', {text: t('exported')}),
          h('p', {}, h('strong', {text: r.name}), ` · ${sizeText(r.size)} · ${countOf(s)} · ${t('picturesN', {n: s.pictures ?? 0})}`),
          r.leftOut ? h('p', {class: 'kem-note', text: t('leftOut', {n: r.leftOut})}) : null,
          r.download ? h('p', {}, h('a', {class: 'cf-btn primary', href: r.download, download: r.name}, t('download')), ' ',
            h('span', {class: 'kem-note', text: t('inFiles')})) : null,
          r.drive ? h('p', {class: 'kem-note', text: t('savedOn', {where: r.drive})}) : null].filter(Boolean));
        result.scrollIntoView({block: 'nearest'});
      } catch (err) {
        status.className = 'kem-error';
        status.textContent = err.message;
      }
      go.disabled = false;
    }, true);
    dialog(h('h2', {text: t('exportTitle')}), h('p', {class: 'kem-note', text: packTitle}),
      h('div', {class: 'kem-field'}, h('span', {text: t('exportWhat')}), radios('kemScope', scopes, opt.scope, (v) => { opt.scope = v; suggest(); })),
      h('div', {class: 'kem-field'}, h('span', {text: t('exportKind')}), radios('kemMode', [
        {value: 'backup', label: t('backup'), hint: t('backupHint')},
        {value: 'shareable', label: t('shareable'), hint: t('shareableHint')}], opt.mode, (v) => { opt.mode = v; showLicence(); authorField.hidden = v !== 'shareable'; idField.hidden = v === 'shareable'; })),
      licenceBox, field(t('fileName'), titleInput), idField, authorField,
      h('div', {class: 'kem-field'}, h('span', {text: t('saveTo')}), h('label', {class: 'kem-check'}, toFiles, h('span', {text: t('toFiles')})),
        drives.length ? field(t('toDrive'), driveSel) : null),
      status, result,
      actions(button(t('back'), () => packView(pack.pack)), go));
  }

  function uploadPackZip(button) {
    window.BothyPackUpload(button, async file => {
      await API.ensureUnlocked();
      await inspectFile(file);
    }, (message, bad) => toast(message, bad));
  }

  content.addEventListener('click', event => {
    const button = event.target.closest('[data-upload-knowledge-pack]');
    if (button) uploadPackZip(button);
  });

  async function importDialog(message = '', bad = false) {
    let sources;
    try { sources = await get('/files'); } catch (err) { packsDialog(err.message, true); return; }
    const rows = [];
    const add = (file, place) => rows.push(row([h('strong', {text: file.name}), h('small', {text: words(place, sizeText(file.size))})],
      button(t('importBtn'), () => inspectFile(file))));
    for (const f of sources.files || []) add(f, t('filesApp'));
    for (const d of sources.drives || []) for (const f of d.files || []) add(f, d.label);
    dialog(h('h2', {text: t('importTitle')}), notice(message, bad), h('p', {class: 'kem-note', text: t('importLead')}),
      rows.length ? h('div', {class: 'kem-rows'}, rows) : h('p', {class: 'kem-note', text: t('noPackFiles')}),
      actions(button(t('back'), () => packsDialog()),
        button(lang() === 'de' ? 'Paket-ZIP hochladen' : 'Upload pack ZIP', event => uploadPackZip(event.currentTarget)),
        h('a', {class: 'cf-btn', href: '/transfer/'}, t('openFiles'))));
  }

  async function inspectFile(file) {
    dialog(h('h2', {text: t('importTitle')}), h('p', {class: 'kem-note', role: 'status', text: t('checking')}));
    let info;
    try { info = await post('/import/inspect', file); } catch (err) { importDialog(err.message, true); return; }
    const s = info.summary || {};
    const opt = {mode: info.exists ? 'replace' : 'new'};
    const copyId = h('input', {value: `${s.id}-copy`});
    const copyBox = field(t('copyId'), copyId, t('idHint'));
    copyBox.hidden = true;
    const error = h('p', {class: 'kem-error', hidden: true});
    const go = button(t('importBtn'), async () => {
      go.disabled = true;
      error.hidden = true;
      try {
        const r = await post('/import/install', {...file, mode: opt.mode, newId: copyId.value.trim(), archiveInbox: file.source === 'files'});
        reloadOnClose = true;
        const inbox = r.inbox === 'trashed' ? t('importedZipTrashed') : r.inbox === 'left' ? t('importedZipLeft') : '';
        if (r.inbox === 'trashed' || r.inbox === 'removed') window.dispatchEvent(new CustomEvent('bothyInboxChanged'));
        packView(r.installed, [t('imported'), inbox].filter(Boolean).join(' '));
      } catch (err) { error.textContent = err.message; error.hidden = false; go.disabled = false; }
    }, true);
    dialog(h('h2', {text: label(s.title) || s.id}), h('p', {class: 'kem-note'}, h('code', {text: s.id || ''})),
      h('p', {text: t('packInfo', {kind: kindOf(s.kind), version: s.version || '?', count: countOf(s), pics: s.pictures ?? 0, open: s.openPictures ?? 0})}),
      h('p', {class: 'kem-note', text: t('licenceTexts', {licence: s.licence || '—'})}),
      info.shareProblems?.length ? h('p', {class: 'kem-note', text: info.shareProblems.length === 1 ? t('notShareable1')
        : t('notShareable', {n: info.shareProblems.length})}) : null,
      info.exists ? h('p', {class: 'kem-warn-note', text: t('alreadyHere', {version: info.installed?.version || '?'})}) : null,
      info.exists ? radios('kemImportMode', [{value: 'replace', label: t('replacePack'), hint: t('replaceHint')},
        {value: 'copy', label: t('asCopy')}], opt.mode, (v) => { opt.mode = v; copyBox.hidden = v !== 'copy'; }) : null,
      info.exists ? copyBox : null, error,
      actions(button(t('back'), () => importDialog()), go));
  }

  // Medical protocols: written in a form (the Medical app shows them), one language at a time like the guides.
  const SEVERITIES = ['standard', 'urgent', 'critical', 'professional'];
  const toRows = (lists) => Array.from({length: Math.max(lists?.en?.length || 0, lists?.de?.length || 0)},
    (_, i) => ({en: lists.en?.[i] || '', de: lists.de?.[i] || ''}));
  const fromRows = (rows) => {
    const kept = rows.filter((r) => LANGS.some((l) => String(r[l] || '').trim()));
    return {en: kept.map((r) => r.en), de: kept.map((r) => r.de)};
  };
  async function newProtocolStart() {
    let packs = [];
    try { packs = (await get('/packs')).packs || []; } catch (err) { toast(err.message, true); return; }
    const mine = packs.filter((p) => p.kind === 'medical' && !p.readOnly);
    if (!mine.length) { newPackDialog('medical', (id) => protocolEditor(id, null)); return; }
    protocolEditor(mine[0].id, null, mine);
  }
  async function protocolEditor(packId, protocolId, choices = null) {
    let pack, data = null;
    try {
      [pack, data] = await Promise.all([get('/pack', {id: packId}), protocolId ? get('/protocol', {pack: packId, id: protocolId}) : null]);
    } catch (err) { packView(packId, err.message, true); return; }
    const ro = Boolean(pack.meta?.readOnly) || null;
    const isNew = !protocolId;
    const l = WRITE;
    const p = data ? data.protocol : {id: '', icon: '', category: '', severity: 'standard', professional: false, title: pair(), summary: pair(),
      red: {en: [], de: []}, steps: {en: [], de: []}, avoid: {en: [], de: []}, sources: [], visuals: []};
    const review = {state: 'draft', ...(data?.review || {})};
    const rows = {red: toRows(p.red), steps: toRows(p.steps), avoid: toRows(p.avoid)};
    let target = packId;
    let dirty = false;
    let autoId = isNew;
    const touch = () => { dirty = true; };
    const text = (key, area = false) => {
      p[key] = p[key] && typeof p[key] === 'object' ? p[key] : pair();
      return h(area ? 'textarea' : 'input', {value: p[key][l] || '', rows: area ? 3 : null, disabled: ro, placeholder: p[key][other()] || null,
        oninput: (e) => { p[key][l] = e.target.value; p[key].de = ''; touch(); }});
    };
    const plain = (key, attrs = {}) => h('input', {value: p[key] ?? '', disabled: ro, ...attrs,
      oninput: (e) => { p[key] = e.target.value.trim(); touch(); }});
    const lines = (arr, name) => {
      const box = h('div', {class: 'kem-lines'});
      const draw = () => box.replaceChildren(...arr.map((r, i) => h('div', {class: 'kem-line'},
        h('span', {class: 'kem-line-num', text: String(i + 1)}),
        h('input', {value: r[l] || '', placeholder: r[other()] || null, 'aria-label': `${name} ${i + 1}`, disabled: ro,
          oninput: (e) => { r[l] = e.target.value; r.de = ''; touch(); }}),
        ro ? null : itemTools(arr, i, (fn) => { fn(arr); touch(); draw(); }))));
      draw();
      return h('div', {class: 'kem-field'}, h('span', {text: name}), box, ro ? null : h('button', {type: 'button', class: 'kem-add', onclick: () => {
        arr.push(pair());
        touch();
        draw();
        box.lastElementChild?.querySelector('input')?.focus();
      }}, t('addRow')));
    };
    const idInput = plain('id', {disabled: ro || !isNew || null});
    idInput.addEventListener('input', () => { autoId = false; });
    const titleInput = text('title');
    titleInput.addEventListener('input', () => {
      if (autoId) { p.id = slugify(p.title.en || p.title.de); idInput.value = p.id; }
    });
    const categories = [...new Set((pack.protocols || []).map((x) => x.category).filter(Boolean))];
    const severities = SEVERITIES.includes(p.severity) || !p.severity ? SEVERITIES : SEVERITIES.concat([p.severity]);
    const severity = h('select', {disabled: ro, onchange: (e) => { p.severity = e.target.value; touch(); }},
      severities.map((s) => h('option', {value: s, selected: s === (p.severity || 'standard')}, t('severities')[s] || s)));
    const professional = h('label', {class: 'kem-check'}, h('input', {type: 'checkbox', checked: p.professional, disabled: ro,
      onchange: (e) => { p.professional = e.target.checked; touch(); }}), h('span', {text: t('professional')}));
    const by = h('input', {value: review.by || '', disabled: ro, oninput: (e) => { review.by = e.target.value; touch(); }});
    const note = h('input', {value: review.note || '', disabled: ro, oninput: (e) => { review.note = e.target.value; touch(); }});
    const reviewBox = ro ? h('p', {class: 'kem-note', text: `${t('review')}: ${reviewWords(review, true)}`}) : h('div', {class: 'kem-field'},
      h('span', {text: t('review')}),
      radios('kemProtocolReview', [{value: 'draft', label: t('reviewDraft')}, {value: 'ready', label: t('reviewReady')},
        {value: 'reviewed', label: t('reviewReviewed')}], review.state, (v) => { review.state = v; touch(); }),
      h('div', {class: 'kem-grid'}, field(t('reviewedBy'), by), field(t('reviewNote'), note)),
      h('small', {text: t('medicalReviewed')}));
    const confirm = inlineConfirm();
    const error = h('p', {class: 'kem-error', role: 'alert', hidden: true});
    const show = (message) => { error.textContent = message; error.hidden = false; error.scrollIntoView({block: 'nearest'}); };
    const leave = (to) => { if (!dirty) to(); else confirm.ask(t('leaveUnsaved'), t('leave'), () => { dirty = false; to(); }); };
    const save = ro ? null : button(t('save'), async () => {
      const out = JSON.parse(JSON.stringify(p));
      if (!LANGS.some((x) => String(out.title?.[x] || '').trim())) return show(t('needTitle'));
      if (!ID_RE.test(out.id || '')) return show(`${t('protocolId')}: ${t('idHint')}`);
      if (review.state === 'reviewed' && !String(review.by || '').trim()) return show(t('medicalReviewed'));
      for (const key of ['red', 'steps', 'avoid']) out[key] = fromRows(rows[key]);
      save.disabled = true;
      try {
        await post('/protocol/save', {pack: target, protocol: out, review});
        dirty = false;
        packView(target, t('savedMedical'));
      } catch (err) { show(err.message); save.disabled = false; }
    }, true);
    const remove = isNew || ro ? null : button(t('deleteProtocol'), () => confirm.ask(`${t('deleteProtocolTitle')} ${t('deleteProtocolText')}`,
      t('deleteProtocol'), async () => {
        try { await post('/protocol/delete', {pack: packId, id: protocolId}); dirty = false; packView(packId, t('protocolDeleted')); }
        catch (err) { show(err.message); }
      }));
    const packSel = isNew && choices && choices.length > 1 ? h('select', {onchange: (e) => { target = e.target.value; }},
      choices.map((c) => h('option', {value: c.id, selected: c.id === packId}, packName(c, choices)))) : null;
    dialog(h('h2', {text: isNew ? t('protocolNew') : (label(p.title) || p.id)}),
      h('p', {class: 'kem-note', text: label(pack.meta?.title) || packId}),
      ro ? notice(t('readOnlyPack')) : null,
      packSel ? field(t('inPack'), packSel) : null,
      field(t('title'), titleInput), field(t('summary'), text('summary', true)),
      h('div', {class: 'kem-grid'}, field(t('protocolId'), idInput, isNew ? t('idHint') : null),
        field(t('shortLabel'), plain('icon')),
        field(t('category'), plain('category', {list: 'kemProtocolCategories'})), field(t('severity'), severity)),
      h('datalist', {id: 'kemProtocolCategories'}, categories.map((c) => h('option', {value: c}))),
      professional,
      lines(rows.red, t('redFlags')), lines(rows.steps, t('stepsField')), lines(rows.avoid, t('avoid')),
      reviewBox, confirm.el, error,
      actions(remove, button(t('back'), () => leave(() => packView(packId))), save));
    dialogGuard = () => {
      if (!dirty) return true;
      confirm.ask(t('leaveUnsaved'), t('leave'), () => { dirty = false; closeDialog(); });
      return false;
    };
  }

  // A guide's earlier versions.
  async function historyDialog() {
    const loc = current?.located;
    if (!loc) return;
    let versions = [];
    try { versions = (await get('/history', {pack: loc.pack, category: loc.category, id: loc.id})).versions || []; }
    catch (err) { toast(err.message, true); return; }
    const error = h('p', {class: 'kem-error', role: 'alert', hidden: true});
    const rows = versions.map((v) => row([h('strong', {text: when(v.version)}),
      h('small', {text: words(v.title, v.deleted ? t('deletedVersion') : '')})],
      loc.readOnly ? null : button(t('restore'), async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        await saveChain;
        try {
          await post('/history/restore', {pack: loc.pack, category: loc.category, id: loc.id, version: v.version});
          closeDialog();
          toast(t('restored'));
          reloadKeepingPlace();
        } catch (err) { error.textContent = err.message; error.hidden = false; b.disabled = false; }
      })));
    dialog(h('h2', {text: t('historyTitle')}), h('p', {class: 'kem-note', text: t('historyLead')}),
      rows.length ? h('div', {class: 'kem-rows'}, rows) : h('p', {class: 'kem-note', text: t('historyEmpty')}), error,
      actions(button(t('close'), closeDialog)));
  }

  // A guide's details: its shelf and section (moving it), risk, search words, and who reviewed it.
  const RISKS = ['normal', 'caution', 'high-consequence', 'critical'];
  async function detailsDialog() {
    const loc = current?.located;
    if (!loc || loc.readOnly) return;
    let data;
    try { data = await shelfData(); } catch (err) { toast(err.message, true); return; }
    const g = current.guide;
    const l = WRITE;
    const shelfSel = shelfSelect(data, loc.category);
    const sectionSel = h('select', {});
    const fill = (keep) => {
      const shelf = data.shelves.find((s) => s.id === shelfSel.value);
      const sections = (shelf?.sections || []).map((s) => ({id: s.id, title: label(s.title) || s.id}));
      if (keep && !sections.some((s) => s.id === keep)) sections.push({id: keep, title: keep});
      sectionSel.replaceChildren(...sections.map((s) => h('option', {value: s.id, selected: s.id === keep}, s.title)));
    };
    fill(g.sectionId);
    shelfSel.addEventListener('change', () => fill(''));
    const riskValues = RISKS.includes(g.risk) || !g.risk ? RISKS : RISKS.concat([g.risk]);
    const riskSel = h('select', {}, riskValues.map((r) => h('option', {value: r, selected: r === (g.risk || 'normal')}, t('risks')[r] || r)));
    const toText = (list_) => (list_ || []).join(', ');
    const parse = (value) => value.split(',').map((x) => x.trim()).filter(Boolean);
    const kw = g.keywords;
    const both = Array.isArray(kw) && kw.length > 0 && kw.every((k) => typeof k === 'string');
    const lists = both ? null : Array.isArray(kw) ? {en: kw.map((k) => k.en || ''), de: kw.map((k) => k.de || '')} : {en: kw?.en || [], de: kw?.de || []};
    const kwInput = h('input', {value: both ? toText(kw) : toText(lists[l]), placeholder: both ? null : toText(lists[other()]) || null});
    const kwBefore = kwInput.value;
    const review = {state: 'draft', ...(current.review || {})};
    const by = h('input', {value: review.by || ''});
    const note = h('input', {value: review.note || ''});
    formDialog(t('detailsTitle'), t('detailsLead'), [
      h('div', {class: 'kem-grid'}, field(t('shelf'), shelfSel), field(t('section'), sectionSel)),
      field(t('risk'), riskSel),
      field(both ? t('keywordsBoth') : t('keywords'), kwInput, both ? null : t('keywordsHint')),
      h('div', {class: 'kem-field'}, h('span', {text: t('review')}),
        radios('kemGuideReview', [{value: 'draft', label: t('stateDraft')}, {value: 'ready', label: t('stateReady')},
          {value: 'reviewed', label: t('guideReviewed')}], review.state, (v) => { review.state = v; })),
      h('div', {class: 'kem-grid'}, field(t('reviewedBy'), by), field(t('reviewNote'), note)),
    ], async () => {
      const nextReview = {state: review.state};
      if (by.value.trim()) nextReview.by = by.value.trim();
      if (note.value.trim()) nextReview.note = note.value.trim();
      if (nextReview.state === 'reviewed' && !nextReview.by) throw new Error(t('guideReviewedBy'));
      const toShelf = shelfSel.value;
      const toSection = sectionSel.value;
      if (!toSection) throw new Error(t('section'));
      await saveChain;
      const copy = JSON.parse(JSON.stringify(current.guide));
      if (copy.risk || riskSel.value !== 'normal') copy.risk = riskSel.value;
      if (kwInput.value !== kwBefore) {
        if (both) copy.keywords = parse(kwInput.value);
        else {
          const next = {...lists, [l]: parse(kwInput.value)};
          copy.keywords = Array.isArray(kw) && next.en.length === next.de.length ? next.en.map((x, i) => ({en: x, de: next.de[i]})) : next;
        }
      }
      if (toShelf === loc.category) copy.sectionId = toSection;
      await post('/guide/save', {...guidePayload(copy), review: nextReview});
      current.review = nextReview;
      if (toShelf !== loc.category) {
        await post('/guide/move', {pack: loc.pack, category: loc.category, id: loc.id, toCategory: toShelf, toSection});
        closeDialog();
        goTo(`#/guide/${toShelf}/${loc.id}`);
        return;
      }
      closeDialog();
      reloadKeepingPlace();
    }, t('save'));
  }

  // The bar -----------------------------------------------------------------------------------------------------
  function barDisclosure(label, className, ...children) {
    const trigger = h('summary', {class: 'cf-btn'}, label, h('span', {'aria-hidden': 'true'}, '⌄'));
    const disclosure = h('details', {class: 'kem-bar-disclosure ' + className}, trigger,
      h('div', {class: 'kem-bar-popover'}, children));
    trigger.addEventListener('click', () => {
      bar.querySelectorAll('.kem-bar-disclosure[open]').forEach((open) => {
        if (open !== disclosure) open.open = false;
      });
    });
    return disclosure;
  }

  document.addEventListener('click', (event) => {
    bar.querySelectorAll('.kem-bar-disclosure[open]').forEach((open) => {
      if (!open.contains(event.target)) open.open = false;
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const open = bar.querySelector('.kem-bar-disclosure[open]');
    if (!open) return;
    const hadFocus = open.contains(document.activeElement);
    open.open = false;
    if (hadFocus) {
      event.preventDefault();
      open.querySelector('summary').focus();
    }
  });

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
      const deleteGuide = button(t('deleteGuide'), async () => {
        if (!(await ask(t('deleteTitle'), t('deleteText', {pack: label(loc.packTitle) || loc.pack}), t('deleteGuide')))) return;
        try {
          await post('/guide/delete', {pack: loc.pack, category: loc.category, id: loc.id});
          location.hash = `#/section/${loc.category}/${current.guide.sectionId}`;
          location.reload();
        } catch (err) { toast(err.message, true); }
      });
      deleteGuide.dataset.cdIcon = 'trash';
      const more = barDisclosure(t('more'), 'kem-bar-more',
        button(t('details'), detailsDialog), button(t('history'), historyDialog),
        button(t('share'), shareDialog), h('hr', {class: 'kem-menu-divider'}), deleteGuide);
      more.querySelector('.kem-bar-popover').addEventListener('click', (event) => {
        if (!event.target.closest('button')) return;
        more.open = false;
        more.querySelector('summary').focus();
      }, {capture: true});
      guideButtons.push(more);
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
    bar.setAttribute('aria-label', t('editing'));
    const editable = loc && !loc.readOnly;
    const onGuideList = routeNow().type === 'guides';
    const help = editable ? barDisclosure(t('shortcuts'), 'kem-bar-help',
      h('p', {text: t('hint')})) : null;
    bar.replaceChildren(
      h('div', {class: 'kem-bar-text'}, h('div', {class: 'kem-bar-title'},
        h('strong', {text: t('editing')}), help, stateButton(loc), h('span', {class: 'kem-status', role: 'status'}))),
      h('div', {class: 'kem-bar-buttons'},
        editable ? button(t('addModule'), openPalette, true) : null, ...guideButtons,
        !loc && !onGuideList ? h('a', {class: 'cf-btn', href: '#/guides'}, t('manageGuides')) : null,
        button(t('done'), () => setMode(false))));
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
      }));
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
    content.querySelectorAll('.kem-pencil, .kem-tools, .kem-add, .kem-add-guide, .kem-picture-slot, .kem-figure-tools, .kem-bar-mark, .kem-card-tools, .kem-tab-add, .kem-tab-lexicon, .kem-page-adds, .kem-warn-note, .kem-guide-language, .kem-collection-actions')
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
  const routeKey = (route) => `${route.type}/${route.category}/${route.id || route.section || route.tab}`;
  // The guide a route shows, as the editor service has it (null when it isn't one of the editable packs).
  async function loadGuide(route) {
    let located = null;
    try { located = await get('/locate', {category: route.category, id: route.id}); } catch (_) { located = null; }
    if (!located) return null;
    const data = await get('/guide', {pack: located.pack, category: located.category, id: located.id});
    return {route, located, guide: data.guide, review: data.review};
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
      const key = routeKey(route);
      if (route.type === 'guide') {
        if (!current || loadedKey !== key || force) {
          current = await loadGuide(route);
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
