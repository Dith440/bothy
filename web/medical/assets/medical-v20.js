// BOTHY_MEDICAL_DASHBOARD_V20
(() => {
  'use strict';

  const LANG_KEY = 'bothy.lang';
  const qs = (sel, root = document) => root.querySelector(sel);
  const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const safe = (value = '') => String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

  function storedLanguage(){
    try { return localStorage.getItem(LANG_KEY); }
    catch (_error) { return null; }
  }

  function persistLanguage(code){
    try { localStorage.setItem(LANG_KEY,code); }
    catch (_error) { /* Storage can be unavailable in locked-down kiosk profiles. */ }
  }

  let currentLang = storedLanguage() || ((navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en');
  let currentTab = 'dashboard';
  let currentFilter = 'all';
  let currentRegion = 'whole';
  let currentVisualIndex = 0;

  const UI = {
    en: {
      kicker: 'OFFLINE MEDICAL OPS', offlineBadge: 'LOCAL / OFFLINE', sourceBadge: 'SOURCES',
      title: 'Medical',
      subtitle: 'Rapid priorities, body-region lookup, visual algorithms and the original offline documents in one place.',
      globalSearch: 'Search protocols, symptoms or documents...', emergencyLabel: 'Emergency services',
      emergencyText: 'Use local emergency services for a real emergency.',
      shortcutCpr: 'Unresponsive / no normal breathing', shortcutCprSub: 'Open CPR priority card',
      shortcutBleeding: 'Severe bleeding', shortcutBleedingSub: 'Control catastrophic bleeding',
      shortcutAirway: 'Airway / anaphylaxis', shortcutAirwaySub: 'Swelling, stridor, collapse',
      shortcutSepsis: 'Sepsis / infection with deterioration', shortcutSepsisSub: 'Recognise organ dysfunction early',
      tabDashboard: 'Dashboard', tabBody: 'Body map', tabProtocols: 'Protocols', tabVisuals: 'Visuals', tabLibrary: 'Library', tabMedication: 'Medication',
      primarySurveyKicker: 'FIRST MINUTES', primarySurveyTitle: 'Primary survey (xABCDE)', showCabcde: 'Show xABCDE graphic',
      priorityKicker: 'QUICK ACCESS', priorityTitle: 'Emergency protocols', viewAllProtocols: 'View all protocols',
      proKicker: 'TRAINED PERSONNEL', proTitle: 'Professional quick references',
      safetyTitle: 'Reference, not authorization',
      safetyText: 'This dashboard supports training and offline reference. Follow current local protocols, scope of practice, device instructions and professional judgement. Verify medication and dosing in the original source.',
      regionKicker: 'NAVIGATION', regionTitle: 'Body regions', resetRegion: 'Reset region',
      bodyNote: 'Select a region to find related emergency topics. The map is a navigation aid, not a diagnostic tool.',
      front: 'Front', back: 'Back', frontView: 'FRONT VIEW', backView: 'BACK VIEW',
      protocolKicker: 'CONCISE FIELD REFERENCE', protocolTitle: 'Protocols and priority cards',
      protocolCopy: 'Open a card for red flags, immediate priorities, cautions, visuals and exact source pages.',
      visualKicker: 'SOURCE GRAPHICS', visualTitle: 'Visual reference wall',
      visualCopy: 'Open a figure for a larger offline view and its source when available.',
      libraryKicker: 'ORIGINAL DOCUMENTS', libraryTitle: 'Offline guideline library',
      libraryCopy: 'Browse installed guidelines and check each document’s review status.',
      getMedicalPacks: 'Get medical packs', uploadPdf: 'Upload PDF', deletePdf: 'Delete PDF',
      deletePdfTitle: 'Delete uploaded PDF?', deletePdfLead: 'This permanently removes this uploaded file from the Medical Library.',
      pdfDeleted: 'PDF deleted.', deletePdfRefresh: 'PDF deleted. Reload to refresh the library.', cancelFileDelete: 'Cancel', deleteImage: 'Delete image',
      deleteImageTitle: 'Delete uploaded image?', deleteImageLead: 'This permanently removes this uploaded image from Medical Visuals.',
      imageDeleted: 'Image deleted.', deleteImageRefresh: 'Image deleted. Reload to refresh Visuals.', uploadImage: 'Upload image',
      uploadTooLarge: 'Choose a file up to 20 MiB.', uploadingFile: 'Adding file…', uploadSaved: 'File added.', statusUnreviewed: 'Not medically reviewed',
      librarySearch: 'Filter library...', archiveTitle: 'Source-age warning',
      archiveText: 'Older or expired documents remain available for historical reference only and are clearly marked. Prefer the newest authorised local protocol when sources conflict.',
      footerLeft: 'BOTHY MEDICAL · OFFLINE REFERENCE', footerRight: 'Works offline · Nothing leaves this device',
      openSourcePdf: 'Open source PDF', open: 'Open', view: 'View', page: 'Page', pages: 'pages', source: 'Source',
      redFlags: 'Red flags', immediatePriorities: 'Immediate priorities', cautions: 'Cautions / do not', sources: 'Original sources',
      relatedVisuals: 'Related visuals', ownSection: 'Own section', backToProtocols: 'Back', disclaimer: 'Educational field reference only. It does not replace emergency services, local medical direction, formal training or individual clinical judgement.',
      categoryAll: 'All', categorySurvey: 'Primary survey', categoryAirway: 'Airway / breathing', categoryTrauma: 'Trauma',
      categoryMedical: 'Medical', categoryObstetric: 'Pregnancy / birth', categorySkills: 'Procedures', categoryResus: 'Resuscitation', categoryMedication: 'Medication', categoryBasics: 'Basics',
      noProtocols: 'No protocols match the current filter.', noProtocolsYet: 'No protocols yet. Medical starts empty: write one with Edit, or install a medical pack in Files › Packs.', noVisualsYet: 'No figures yet. They come with a medical pack.', noDocsYet: 'No guideline documents yet. They come with a medical pack.', figureMissing: 'Figure not added yet. Add your copy of the guideline to show it here.', noSearchResults: 'No matching protocols, medicines or documents.',
      searchProtocol: 'Protocol', searchDocument: 'Document', selectedRegion: 'Selected region', relatedTopics: 'Related topics',
      statusCurrent: 'Current', statusReview: 'Review due', statusArchived: 'Archived', statusManufacturer: 'Manufacturer',
      professional: 'Professional', emergency: 'Emergency', priority: 'Priority', reference: 'Reference',
      languageOriginal: 'Original: German', close: 'Close', regionNoTopics: 'No linked topics.',
      activeSourceNote: 'Source status reflects the copies supplied with this dashboard, not a live online validity check.'
    },
    de: {
      kicker: 'OFFLINE MEDICAL OPS', offlineBadge: 'LOKAL / OFFLINE', sourceBadge: 'QUELLEN',
      title: 'Medizin',
      subtitle: 'Schnelle Prioritäten, Körperregionen, visuelle Algorithmen und die originalen Offline-Dokumente an einem Ort.',
      globalSearch: 'Protokolle, Symptome oder Dokumente suchen...', emergencyLabel: 'Rettungsdienst',
      emergencyText: 'Bei einem echten Notfall den örtlichen Rettungsdienst alarmieren.',
      shortcutCpr: 'Bewusstlos / keine normale Atmung', shortcutCprSub: 'CPR-Prioritätskarte öffnen',
      shortcutBleeding: 'Starke Blutung', shortcutBleedingSub: 'Lebensbedrohliche Blutung kontrollieren',
      shortcutAirway: 'Atemweg / Anaphylaxie', shortcutAirwaySub: 'Schwellung, Stridor, Kollaps',
      shortcutSepsis: 'Sepsis / Infekt mit Verschlechterung', shortcutSepsisSub: 'Organdysfunktion früh erkennen',
      tabDashboard: 'Dashboard', tabBody: 'Körperkarte', tabProtocols: 'Protokolle', tabVisuals: 'Grafiken', tabLibrary: 'Bibliothek', tabMedication: 'Medikamente',
      primarySurveyKicker: 'ERSTE MINUTEN', primarySurveyTitle: 'Ersteinschätzung (xABCDE)', showCabcde: 'xABCDE-Grafik anzeigen',
      priorityKicker: 'SCHNELLZUGRIFF', priorityTitle: 'Notfallprotokolle', viewAllProtocols: 'Alle Protokolle',
      proKicker: 'GESCHULTES PERSONAL', proTitle: 'Professionelle Kurzreferenzen',
      safetyTitle: 'Referenz, keine Handlungserlaubnis',
      safetyText: 'Dieses Dashboard dient Training und Offline-Nachschlagen. Aktuelle lokale Vorgaben, Kompetenzrahmen, Herstellerangaben und fachliche Beurteilung haben Vorrang. Medikamente und Dosierungen immer in der Originalquelle prüfen.',
      regionKicker: 'NAVIGATION', regionTitle: 'Körperregionen', resetRegion: 'Region zurücksetzen',
      bodyNote: 'Eine Region auswählen, um passende Notfallthemen zu finden. Die Karte ist eine Navigationshilfe und kein Diagnosewerkzeug.',
      front: 'Vorne', back: 'Hinten', frontView: 'VORDERANSICHT', backView: 'RÜCKANSICHT',
      protocolKicker: 'KOMPAKTE FELDREFERENZ', protocolTitle: 'Protokolle und Prioritätskarten',
      protocolCopy: 'Eine Karte öffnen für Warnzeichen, erste Prioritäten, Vorsichtshinweise, Grafiken und genaue Quellseiten.',
      visualKicker: 'QUELLGRAFIKEN', visualTitle: 'Visuelle Referenzwand',
      visualCopy: 'Öffne eine Abbildung für die größere Offline-Ansicht und, falls verfügbar, ihre Quelle.',
      libraryKicker: 'ORIGINALDOKUMENTE', libraryTitle: 'Offline-Leitlinienbibliothek',
      libraryCopy: 'Installierte Leitlinien durchsuchen und den Prüfstatus der Dokumente ansehen.',
      getMedicalPacks: 'Medizin-Pakete öffnen', uploadPdf: 'PDF hochladen', deletePdf: 'PDF löschen',
      deletePdfTitle: 'Hochgeladene PDF löschen?', deletePdfLead: 'Diese hochgeladene Datei wird endgültig aus der Medizin-Bibliothek entfernt.',
      pdfDeleted: 'PDF gelöscht.', deletePdfRefresh: 'PDF gelöscht. Lade die Seite neu, um die Bibliothek zu aktualisieren.', cancelFileDelete: 'Abbrechen', deleteImage: 'Bild löschen',
      deleteImageTitle: 'Hochgeladenes Bild löschen?', deleteImageLead: 'Dieses hochgeladene Bild wird endgültig aus den medizinischen Abbildungen entfernt.',
      imageDeleted: 'Bild gelöscht.', deleteImageRefresh: 'Bild gelöscht. Lade die Seite neu, um die Abbildungen zu aktualisieren.', uploadImage: 'Bild hochladen',
      uploadTooLarge: 'Wähle eine Datei bis 20 MiB.', uploadingFile: 'Datei wird hinzugefügt…', uploadSaved: 'Datei hinzugefügt.', statusUnreviewed: 'Nicht medizinisch geprüft',
      librarySearch: 'Bibliothek filtern...', archiveTitle: 'Hinweis zum Quellenalter',
      archiveText: 'Ältere oder abgelaufene Dokumente bleiben nur als historische Referenz verfügbar und sind deutlich markiert. Bei Widersprüchen gilt das neueste autorisierte lokale Protokoll.',
      footerLeft: 'BOTHY MEDICAL · OFFLINE-REFERENZ', footerRight: 'Funktioniert offline · Nichts verlässt dieses Gerät',
      openSourcePdf: 'Quell-PDF öffnen', open: 'Öffnen', view: 'Anzeigen', page: 'Seite', pages: 'Seiten', source: 'Quelle',
      redFlags: 'Warnzeichen', immediatePriorities: 'Sofortige Prioritäten', cautions: 'Vorsicht / vermeiden', sources: 'Originalquellen',
      relatedVisuals: 'Passende Grafiken', ownSection: 'Eigener Abschnitt', backToProtocols: 'Zurück', disclaimer: 'Nur Ausbildungs- und Feldreferenz. Kein Ersatz für Rettungsdienst, lokale ärztliche Vorgaben, formale Schulung oder individuelle fachliche Entscheidung.',
      categoryAll: 'Alle', categorySurvey: 'Ersteinschätzung', categoryAirway: 'Atemweg / Atmung', categoryTrauma: 'Trauma',
      categoryMedical: 'Medizinisch', categoryObstetric: 'Schwangerschaft / Geburt', categorySkills: 'Maßnahmen', categoryResus: 'Reanimation', categoryMedication: 'Medikamente', categoryBasics: 'Grundlagen',
      noProtocols: 'Keine Protokolle passen zum aktuellen Filter.', noProtocolsYet: 'Noch keine Protokolle. Medizin startet leer: Schreibe eines mit Bearbeiten oder installiere ein Medizin-Paket unter Dateien › Pakete.', noVisualsYet: 'Noch keine Abbildungen. Sie kommen mit einem Medizin-Paket.', noDocsYet: 'Noch keine Leitlinien. Sie kommen mit einem Medizin-Paket.', figureMissing: 'Abbildung noch nicht hinzugefügt. Füge deine Leitlinie hinzu, um sie hier zu zeigen.', noSearchResults: 'Keine passenden Protokolle, Medikamente oder Dokumente.',
      searchProtocol: 'Protokoll', searchDocument: 'Dokument', selectedRegion: 'Ausgewählte Region', relatedTopics: 'Passende Themen',
      statusCurrent: 'Aktuell', statusReview: 'Prüfung fällig', statusArchived: 'Archiv', statusManufacturer: 'Hersteller',
      professional: 'Professionell', emergency: 'Notfall', priority: 'Priorität', reference: 'Referenz',
      languageOriginal: 'Original: Deutsch', close: 'Schließen', regionNoTopics: 'Keine verknüpften Themen.',
      activeSourceNote: 'Der Quellenstatus bezieht sich auf die mitgelieferten Kopien und ist keine Online-Gültigkeitsprüfung.'
    }
  };

  // Protocols, guideline documents and figures come from the device's medical packs (docs/knowledge-packs.md),
  // compiled into /medical/data/content.js. A fresh install has none yet.
  // BOTHY_MEDICAL_EDIT_MODE_V1: the content can be swapped for a freshly built copy (window.BothyMedical.applyContent),
  // so edit mode redraws the page in place after a change.
  let MEDICAL_CONTENT = window.BOTHY_MEDICAL_CONTENT || {};
  let DOCS = MEDICAL_CONTENT.docs || [];
  let VISUALS = MEDICAL_CONTENT.visuals || [];
  let PROTOCOLS = MEDICAL_CONTENT.protocols || [];
  let openProtocolId = null;

  const CABCD = [
    {letter:'x', title:{en:'eXsanguination',de:'Kritische Blutung (eXsanguination)'}, desc:{en:'Stop life-threatening bleeding first.',de:'Lebensbedrohliche Blutung zuerst stoppen.'}, protocol:'bleeding'},
    {letter:'A', title:{en:'Airway',de:'Atemweg'}, desc:{en:'Open, assess and protect the airway.',de:'Atemweg öffnen, beurteilen und schützen.'}, protocol:'airway'},
    {letter:'B', title:{en:'Breathing',de:'Atmung'}, desc:{en:'Assess ventilation, oxygenation and chest threats.',de:'Ventilation, Oxygenierung und Thoraxgefahren beurteilen.'}, protocol:'dyspnea'},
    {letter:'C', title:{en:'Circulation',de:'Kreislauf'}, desc:{en:'Perfusion, bleeding and shock.',de:'Perfusion, Blutung und Schock.'}, protocol:'shock'},
    {letter:'D', title:{en:'Disability',de:'Neurologie'}, desc:{en:'Consciousness and neurological change.',de:'Bewusstsein und neurologische Veränderung.'}, protocol:'consciousness'},
    {letter:'E', title:{en:'Exposure',de:'Untersuchung'}, desc:{en:'Expose as needed, protect from cold, reassess.',de:'Nur soweit nötig untersuchen, wärmen, reevaluieren.'}, protocol:'xabcde'}
  ];

  const REGIONS = [
    {id:'whole', symbol:'ALL', label:{en:'Whole body',de:'Ganzer Körper'}, summary:{en:'Collapse, shock, infection, cardiac arrest or major trauma.',de:'Kollaps, Schock, Infektion, Kreislaufstillstand oder schweres Trauma.'}, protocols:['xabcde','cpr','shock','sepsis','trauma','syncope','intoxication','hypothermia']},
    {id:'headneck', symbol:'A', label:{en:'Head / neck / airway',de:'Kopf / Hals / Atemweg'}, summary:{en:'Airway obstruction, swelling, difficult airway and trauma.',de:'Atemwegsverlegung, Schwellung, schwieriger Atemweg und Trauma.'}, protocols:['airway','foreign-body','anaphylaxis','stroke','seizure-adult','croup','tracheostomy']},
    {id:'chest', symbol:'B', label:{en:'Chest / breathing',de:'Brust / Atmung'}, summary:{en:'Cardiac arrest, acute asthma, anaphylaxis and chest trauma.',de:'Kreislaufstillstand, akutes Asthma, Anaphylaxie und Thoraxtrauma.'}, protocols:['cpr','chest-pain','acs','dyspnea','asthma','pulmonary-oedema','pulmonary-embolism','aortic-syndrome','needle-decompression']},
    {id:'abdomen', symbol:'C', label:{en:'Abdomen / circulation',de:'Bauch / Kreislauf'}, summary:{en:'Shock, sepsis and occult trauma-related bleeding.',de:'Schock, Sepsis und verdeckte traumatische Blutung.'}, protocols:['shock','sepsis','aortic-syndrome','pain','dehydration','trauma']},
    {id:'pelvis', symbol:'OB', label:{en:'Pelvis / pregnancy',de:'Becken / Schwanger­schaft'}, summary:{en:'Pregnancy emergencies, unplanned birth and pelvic trauma.',de:'Schwangerschaftsnotfälle, ungeplante Geburt und Beckentrauma.'}, protocols:['childbirth','pelvic-binder','trauma']},
    {id:'arms', symbol:'UL', label:{en:'Arms / hands',de:'Arme / Hände'}, summary:{en:'Bleeding, burns, trauma and selected IO access sites.',de:'Blutung, Verbrennung, Trauma und ausgewählte IO-Punktionsorte.'}, protocols:['bleeding','tourniquet','burns','iv-access','io']},
    {id:'legs', symbol:'LL', label:{en:'Legs / feet',de:'Beine / Füße'}, summary:{en:'Bleeding, major limb trauma and IO access considerations.',de:'Blutung, schwere Extremitätenverletzung und IO-Zugangsüberlegungen.'}, protocols:['bleeding','tourniquet','arterial-occlusion','io']},
    {id:'skin', symbol:'SK', label:{en:'Skin / burns',de:'Haut / Verbrennung'}, summary:{en:'Thermal injury, allergic skin signs and burn-area assessment.',de:'Thermische Verletzung, allergische Hautzeichen und Flächenschätzung.'}, protocols:['burns','anaphylaxis','electrical-injury','hypothermia']},
    {id:'back', symbol:'SP', label:{en:'Back / spine',de:'Rücken / Wirbelsäule'}, summary:{en:'Major trauma, spinal precautions and repeated primary survey.',de:'Schweres Trauma, Wirbelsäulenschutz und wiederholte Ersteinschätzung.'}, protocols:['trauma','fracture-alignment','xabcde']}
  ];

  // BOTHY_MEDICAL_BODY_ZONES_V1_PATHS_BEGIN
  // BOTHY_MEDICAL_BODY_MAP_V6: a plain human silhouette (traced from the figure picture), front and back side by side.
  // Each region is its own finished outline, cut from the silhouette ahead of time (no clipping, no <use> in the
  // page), so what is coloured is exactly what was tapped and nothing on the drawing moves when it is pressed.
  const BODY_VIEWBOX = '44 14 442 946';
  const BODY_REGION_PATHS = {"front":{"headneck":"M261.0 24.2 L246.7 27.0 L242.8 28.9 L237.6 32.8 L231.6 38.1 L227.4 43.0 L224.9 47.7 L223.0 53.0 L221.5 62.1 L221.3 81.1 L220.9 82.1 L218.5 83.8 L217.1 85.8 L216.5 87.9 L216.5 92.5 L217.6 99.4 L220.0 106.5 L222.6 111.0 L226.3 113.5 L227.9 115.6 L233.3 131.3 L233.9 137.8 L233.8 153.4 L233.0 161.1 L230.5 165.9 L224.6 171.1 L215.2 176.1 L265.0 216.0 L314.5 176.4 L304.2 170.9 L299.7 167.3 L297.6 164.6 L295.0 158.2 L294.0 147.5 L294.2 137.4 L295.4 130.5 L297.8 124.8 L300.2 116.0 L301.4 114.4 L305.3 111.3 L308.0 106.9 L311.1 96.6 L312.0 89.5 L311.4 85.8 L308.8 82.8 L307.8 80.0 L307.6 64.1 L306.6 56.3 L303.0 47.0 L299.2 41.1 L295.9 37.3 L290.0 32.2 L282.0 27.5 L277.7 26.1 L270.3 24.7Z","chest":"M215.2 176.1 L200.0 182.6 L200.0 190.0 L176.0 304.5 L177.5 304.5 L179.4 311.6 L185.8 340.6 L189.0 360.0 L340.3 360.0 L343.8 338.8 L348.7 317.4 L352.0 305.0 L353.7 303.4 L330.0 190.0 L330.0 182.9 L314.5 176.4 L265.0 216.0Z","abdomen":"M153.2 406.3 L158.5 389.5 L160.3 376.0ZM189.0 360.0 L190.0 373.0 L189.8 384.5 L187.2 407.1 L185.3 418.2 L177.9 448.1 L174.4 466.7 L171.0 490.0 L170.2 505.0 L358.3 505.0 L357.6 488.0 L355.5 472.1 L350.9 447.8 L343.4 416.9 L341.0 401.5 L339.4 380.2 L339.5 370.0 L340.3 360.0ZM369.4 374.5 L372.1 392.8 L377.4 408.9Z","pelvis":"M170.2 505.0 L170.6 547.4 L172.5 569.5 L175.0 588.0 L254.3 588.0 L259.8 551.8 L262.6 518.8 L263.5 516.0 L264.9 515.5 L266.3 516.7 L266.8 520.2 L267.2 543.5 L268.0 553.0 L273.9 588.0 L352.8 588.0 L355.9 569.1 L357.6 551.5 L358.9 527.1 L358.9 509.2 L358.3 505.0Z","arms":"M200.0 182.6 L188.4 186.5 L174.7 189.7 L167.0 192.0 L159.7 195.2 L153.4 199.0 L147.9 203.8 L143.0 210.1 L138.7 217.8 L135.4 226.7 L133.1 236.6 L131.7 246.3 L131.2 256.8 L132.0 265.9 L131.6 275.0 L124.6 309.4 L121.1 337.6 L118.7 347.6 L108.8 373.2 L105.6 385.3 L103.5 398.2 L99.5 439.2 L97.6 451.3 L94.3 466.8 L92.3 473.7 L90.5 477.5 L72.7 495.5 L57.2 520.4 L54.9 525.4 L55.4 526.3 L57.2 526.9 L59.0 527.0 L61.4 526.2 L64.8 523.9 L74.5 515.0 L77.0 514.0 L77.7 518.0 L77.2 524.6 L71.7 553.4 L70.8 559.6 L71.0 563.0 L72.2 565.2 L73.4 565.9 L75.8 565.8 L77.3 564.5 L82.2 547.4 L84.9 540.3 L86.9 537.6 L87.5 539.0 L87.5 544.1 L85.4 559.1 L85.0 566.6 L85.7 570.9 L86.7 572.4 L88.5 573.5 L90.0 573.6 L91.5 573.0 L92.7 570.7 L99.5 540.5 L100.0 547.7 L98.6 564.6 L99.1 567.2 L100.6 569.1 L102.3 569.6 L104.2 569.0 L105.6 567.6 L106.3 566.0 L109.9 539.4 L110.7 535.7 L111.3 534.7 L112.7 535.1 L113.6 537.5 L115.0 553.4 L115.8 557.1 L117.0 558.5 L118.2 558.7 L119.6 558.3 L120.3 557.3 L122.2 530.0 L124.3 515.9 L124.6 486.5 L126.4 472.5 L132.5 454.6 L152.9 407.0 L160.4 373.8 L161.1 362.2 L162.4 352.8 L171.2 322.5 L174.9 306.9 L176.0 304.5 L200.0 190.0ZM354.0 303.5 L355.4 307.0 L360.4 329.1 L366.3 350.8 L368.0 360.0 L369.2 371.9 L377.6 409.4 L397.8 456.5 L402.2 469.4 L405.2 480.4 L405.6 485.9 L404.2 494.5 L404.2 508.6 L406.6 528.0 L407.2 548.1 L408.4 555.2 L409.2 557.1 L411.0 558.5 L413.2 558.3 L414.3 556.8 L415.3 539.1 L415.9 536.3 L417.0 534.5 L418.4 538.2 L422.8 563.2 L424.5 568.5 L426.3 569.8 L427.7 569.8 L429.5 568.5 L430.2 566.6 L429.3 546.8 L429.5 544.0 L430.2 542.9 L432.5 549.2 L436.5 570.5 L437.5 572.5 L438.6 573.3 L440.3 573.6 L442.2 573.2 L443.7 572.2 L444.0 565.5 L443.6 558.2 L441.4 539.7 L441.5 537.0 L442.2 535.4 L443.5 536.5 L444.6 538.9 L448.0 553.0 L452.0 563.8 L454.0 565.6 L456.0 566.0 L458.0 565.0 L458.8 563.4 L458.6 556.9 L452.4 526.5 L452.0 518.8 L452.5 513.5 L453.4 513.5 L455.7 515.0 L461.4 522.1 L467.7 526.9 L471.0 527.7 L473.0 527.5 L474.1 526.2 L474.5 524.2 L472.3 519.4 L458.0 497.2 L453.8 492.3 L438.9 477.4 L437.2 474.6 L432.4 451.9 L430.5 439.8 L427.0 401.4 L425.5 390.0 L422.5 379.2 L412.2 350.4 L409.2 338.1 L405.4 308.5 L399.1 276.6 L398.5 267.1 L398.5 244.0 L395.0 228.5 L391.0 216.9 L387.9 211.3 L381.9 204.3 L373.9 197.6 L369.7 195.1 L362.8 192.1 L341.1 186.6 L330.0 182.9 L330.0 190.0Z","legs":"M175.0 588.0 L182.8 632.5 L184.7 646.5 L185.5 658.5 L185.4 669.8 L184.4 681.6 L178.8 719.8 L178.2 731.5 L179.2 746.5 L182.6 767.4 L193.1 823.0 L195.1 838.3 L195.6 856.0 L194.4 865.8 L194.5 878.5 L187.2 894.1 L172.0 918.0 L169.8 923.4 L169.1 928.6 L170.1 931.5 L173.5 934.9 L175.4 937.8 L179.1 939.4 L183.2 942.1 L188.8 943.4 L193.3 946.0 L195.3 945.8 L198.7 944.1 L200.0 944.0 L205.1 947.9 L209.9 948.6 L214.1 947.3 L217.0 944.9 L220.4 935.0 L223.3 928.9 L224.7 922.5 L225.8 908.6 L228.9 899.2 L230.1 893.8 L230.6 887.2 L230.3 873.1 L231.0 866.0 L228.5 848.1 L228.5 834.5 L229.2 819.1 L231.1 801.8 L239.0 759.5 L240.7 743.8 L240.1 724.9 L238.1 704.3 L238.3 689.0 L239.3 681.0 L243.8 659.2 L249.0 619.5 L254.3 588.0ZM273.9 588.0 L279.6 623.4 L284.0 659.8 L288.5 683.4 L289.5 692.0 L289.5 700.9 L287.2 729.1 L287.3 749.8 L288.7 762.8 L292.1 779.9 L295.0 799.0 L296.7 812.9 L297.9 831.2 L297.6 849.4 L295.5 863.6 L295.6 893.4 L296.4 896.9 L298.9 902.5 L300.4 907.2 L302.5 925.5 L303.7 929.8 L306.7 936.6 L307.7 942.3 L309.8 945.0 L313.0 947.0 L315.6 948.0 L319.0 948.3 L322.6 946.8 L326.1 943.9 L330.0 945.6 L332.7 945.9 L338.0 942.6 L342.9 942.1 L346.9 939.4 L350.9 937.5 L354.0 933.5 L356.8 931.5 L357.6 928.6 L357.1 925.1 L355.2 920.2 L342.2 899.4 L337.0 889.0 L334.2 882.0 L332.1 872.8 L331.8 863.2 L330.0 851.6 L330.5 841.2 L332.8 824.8 L344.3 769.1 L348.0 744.4 L348.6 733.2 L348.4 724.9 L346.3 705.6 L342.4 682.0 L342.1 660.2 L343.2 644.1 L344.5 633.5 L352.8 588.0Z"},"back":{"headneck":"M261.0 24.2 L246.7 27.0 L242.8 28.9 L237.6 32.8 L231.6 38.1 L227.4 43.0 L224.9 47.7 L223.0 53.0 L221.5 62.1 L221.3 81.1 L220.9 82.1 L218.5 83.8 L217.1 85.8 L216.5 87.9 L216.5 92.5 L217.6 99.4 L220.0 106.5 L222.6 111.0 L226.3 113.5 L227.9 115.6 L233.3 131.3 L233.9 137.8 L233.8 153.4 L233.0 161.1 L230.5 165.9 L224.6 171.1 L215.2 176.1 L265.0 216.0 L314.5 176.4 L304.2 170.9 L299.7 167.3 L297.6 164.6 L295.0 158.2 L294.0 147.5 L294.2 137.4 L295.4 130.5 L297.8 124.8 L300.2 116.0 L301.4 114.4 L305.3 111.3 L308.0 106.9 L311.1 96.6 L312.0 89.5 L311.4 85.8 L308.8 82.8 L307.8 80.0 L307.6 64.1 L306.6 56.3 L303.0 47.0 L299.2 41.1 L295.9 37.3 L290.0 32.2 L282.0 27.5 L277.7 26.1 L270.3 24.7Z","back":"M215.2 176.1 L200.0 182.6 L200.0 190.0 L176.0 304.5 L177.5 304.5 L178.4 307.8 L187.3 348.6 L189.8 368.0 L189.9 381.2 L186.1 414.2 L179.1 442.4 L173.4 472.4 L171.0 490.0 L170.2 505.0 L358.3 505.0 L357.6 488.0 L356.1 476.0 L350.9 447.8 L344.3 421.5 L342.5 412.0 L340.4 396.0 L339.4 380.2 L339.8 364.8 L342.4 346.0 L350.8 308.8 L352.0 305.0 L353.0 303.6 L353.8 303.4 L330.0 190.0 L330.0 182.9 L314.5 176.4 L265.0 216.0ZM152.9 407.0 L158.5 389.5 L160.4 373.8ZM369.2 371.9 L371.5 390.5 L377.6 409.4Z","pelvis":"M170.2 505.0 L170.6 547.4 L172.5 569.5 L175.0 588.0 L254.3 588.0 L259.8 551.8 L262.6 518.8 L263.5 516.0 L264.9 515.5 L266.3 516.7 L266.8 520.2 L267.2 543.5 L268.0 553.0 L273.9 588.0 L352.8 588.0 L355.9 569.1 L357.6 551.5 L358.9 527.1 L358.9 509.2 L358.3 505.0Z","arms":"M200.0 182.6 L188.4 186.5 L174.7 189.7 L167.0 192.0 L159.7 195.2 L153.4 199.0 L147.9 203.8 L143.0 210.1 L138.7 217.8 L135.4 226.7 L133.1 236.6 L131.7 246.3 L131.2 256.8 L132.0 265.9 L131.6 275.0 L124.6 309.4 L121.1 337.6 L118.7 347.6 L108.8 373.2 L105.6 385.3 L103.5 398.2 L99.5 439.2 L97.6 451.3 L94.3 466.8 L92.3 473.7 L90.5 477.5 L72.7 495.5 L57.2 520.4 L54.9 525.4 L55.4 526.3 L57.2 526.9 L59.0 527.0 L61.4 526.2 L64.8 523.9 L74.5 515.0 L77.0 514.0 L77.7 518.0 L77.2 524.6 L71.7 553.4 L70.8 559.6 L71.0 563.0 L72.2 565.2 L73.4 565.9 L75.8 565.8 L77.3 564.5 L82.2 547.4 L84.9 540.3 L86.9 537.6 L87.5 539.0 L87.5 544.1 L85.4 559.1 L85.0 566.6 L85.7 570.9 L86.7 572.4 L88.5 573.5 L90.0 573.6 L91.5 573.0 L92.7 570.7 L99.5 540.5 L100.0 547.7 L98.6 564.6 L99.1 567.2 L100.6 569.1 L102.3 569.6 L104.2 569.0 L105.6 567.6 L106.3 566.0 L109.9 539.4 L110.7 535.7 L111.3 534.7 L112.7 535.1 L113.6 537.5 L115.0 553.4 L115.8 557.1 L117.0 558.5 L118.2 558.7 L119.6 558.3 L120.3 557.3 L122.2 530.0 L124.3 515.9 L124.6 486.5 L126.4 472.5 L132.5 454.6 L152.9 407.0 L160.4 373.8 L161.1 362.2 L162.4 352.8 L171.2 322.5 L174.9 306.9 L176.0 304.5 L200.0 190.0ZM354.0 303.5 L355.4 307.0 L360.4 329.1 L366.3 350.8 L368.0 360.0 L369.2 371.9 L377.6 409.4 L397.8 456.5 L402.2 469.4 L405.2 480.4 L405.6 485.9 L404.2 494.5 L404.2 508.6 L406.6 528.0 L407.2 548.1 L408.4 555.2 L409.2 557.1 L411.0 558.5 L413.2 558.3 L414.3 556.8 L415.3 539.1 L415.9 536.3 L417.0 534.5 L418.4 538.2 L422.8 563.2 L424.5 568.5 L426.3 569.8 L427.7 569.8 L429.5 568.5 L430.2 566.6 L429.3 546.8 L429.5 544.0 L430.2 542.9 L432.5 549.2 L436.5 570.5 L437.5 572.5 L438.6 573.3 L440.3 573.6 L442.2 573.2 L443.7 572.2 L444.0 565.5 L443.6 558.2 L441.4 539.7 L441.5 537.0 L442.2 535.4 L443.5 536.5 L444.6 538.9 L448.0 553.0 L452.0 563.8 L454.0 565.6 L456.0 566.0 L458.0 565.0 L458.8 563.4 L458.6 556.9 L452.4 526.5 L452.0 518.8 L452.5 513.5 L453.4 513.5 L455.7 515.0 L461.4 522.1 L467.7 526.9 L471.0 527.7 L473.0 527.5 L474.1 526.2 L474.5 524.2 L472.3 519.4 L458.0 497.2 L453.8 492.3 L438.9 477.4 L437.2 474.6 L432.4 451.9 L430.5 439.8 L427.0 401.4 L425.5 390.0 L422.5 379.2 L412.2 350.4 L409.2 338.1 L405.4 308.5 L399.1 276.6 L398.5 267.1 L398.5 244.0 L395.0 228.5 L391.0 216.9 L387.9 211.3 L381.9 204.3 L373.9 197.6 L369.7 195.1 L362.8 192.1 L341.1 186.6 L330.0 182.9 L330.0 190.0Z","legs":"M175.0 588.0 L182.8 632.5 L184.7 646.5 L185.5 658.5 L185.4 669.8 L184.4 681.6 L178.8 719.8 L178.2 731.5 L179.2 746.5 L182.6 767.4 L193.1 823.0 L195.1 838.3 L195.6 856.0 L194.4 865.8 L194.5 878.5 L187.2 894.1 L172.0 918.0 L169.8 923.4 L169.1 928.6 L170.1 931.5 L173.5 934.9 L175.4 937.8 L179.1 939.4 L183.2 942.1 L188.8 943.4 L193.3 946.0 L195.3 945.8 L198.7 944.1 L200.0 944.0 L205.1 947.9 L209.9 948.6 L214.1 947.3 L217.0 944.9 L220.4 935.0 L223.3 928.9 L224.7 922.5 L225.8 908.6 L228.9 899.2 L230.1 893.8 L230.6 887.2 L230.3 873.1 L231.0 866.0 L228.5 848.1 L228.5 834.5 L229.2 819.1 L231.1 801.8 L239.0 759.5 L240.7 743.8 L240.1 724.9 L238.1 704.3 L238.3 689.0 L239.3 681.0 L243.8 659.2 L249.0 619.5 L254.3 588.0ZM273.9 588.0 L279.6 623.4 L284.0 659.8 L288.5 683.4 L289.5 692.0 L289.5 700.9 L287.2 729.1 L287.3 749.8 L288.7 762.8 L292.1 779.9 L295.0 799.0 L296.7 812.9 L297.9 831.2 L297.6 849.4 L295.5 863.6 L295.6 893.4 L296.4 896.9 L298.9 902.5 L300.4 907.2 L302.5 925.5 L303.7 929.8 L306.7 936.6 L307.7 942.3 L309.8 945.0 L313.0 947.0 L315.6 948.0 L319.0 948.3 L322.6 946.8 L326.1 943.9 L330.0 945.6 L332.7 945.9 L338.0 942.6 L342.9 942.1 L346.9 939.4 L350.9 937.5 L354.0 933.5 L356.8 931.5 L357.6 928.6 L357.1 925.1 L355.2 920.2 L342.2 899.4 L337.0 889.0 L334.2 882.0 L332.1 872.8 L331.8 863.2 L330.0 851.6 L330.5 841.2 L332.8 824.8 L344.3 769.1 L348.0 744.4 L348.6 733.2 L348.4 724.9 L346.3 705.6 L342.4 682.0 L342.1 660.2 L343.2 644.1 L344.5 633.5 L352.8 588.0Z"}};
  const BODY_VIEWS = {
    front: ['headneck', 'chest', 'abdomen', 'pelvis', 'arms', 'legs'],
    back: ['headneck', 'back', 'pelvis', 'arms', 'legs']
  };
  // BOTHY_MEDICAL_BODY_ZONES_V1_PATHS_END
  const CATEGORY_LABELS = {
    all:'categoryAll', survey:'categorySurvey', airway:'categoryAirway', trauma:'categoryTrauma',
    medical:'categoryMedical', obstetric:'categoryObstetric', skills:'categorySkills', resus:'categoryResus', medication:'categoryMedication', basics:'categoryBasics'
  };

  function ui(key){ return UI[currentLang]?.[key] ?? UI.en[key] ?? key; }
  function l(value){
    if(!value || typeof value !== 'object' || Array.isArray(value)) return value ?? '';
    const other = currentLang === 'de' ? 'en' : 'de';
    const own = value[currentLang];
    if(Array.isArray(own)) return own.some(x => String(x || '').trim()) ? own : (value[other] || own);
    return own || value[other] || '';
  }
  function doc(id){ return DOCS.find(item => item.id === id); }
  function visual(id){ return VISUALS.find(item => item.id === id); }
  function protocol(id){ return PROTOCOLS.find(item => item.id === id); }
  function region(id){ return REGIONS.find(item => item.id === id); }
  // Packs come from other people: an address in one may be a page of this Bothy or a website, never a script.
  function pageUrl(value){
    const url = String(value || '');
    const scheme = url.replace(/[\x00-\x20]/g, '').match(/^([^/?#]*?):/);
    return scheme && !/^https?$/i.test(scheme[1]) ? '#' : url;
  }
  function docUrl(id, page){ const d = doc(id); return d && hasFile(d) ? pageUrl(`${d.url || `docs/${d.file}`}${page ? `#page=${page}` : ''}`) : '#'; }
  // A document the device has no copy of (a pack may cite one without carrying it): cited, but not a link.
  function hasFile(d){ return !!(d && (d.url || d.file)); }
  function docOpen(d, page, cls){
    return hasFile(d) ? `<a class="${cls}" data-rf-no-icons href="${safe(docUrl(d.id,page))}" data-pdf-title="${safe(l(d.title))}" target="_blank" rel="noreferrer">`
      : `<div class="${cls} med20-no-file" data-rf-no-icons>`;
  }
  const docClose = d => hasFile(d) ? '</a>' : '</div>';
  function statusLabel(value){ const status = String(value || ''); return ui(`status${status.charAt(0).toUpperCase()}${status.slice(1)}`); }
  function protocolStatus(p){
    if(p.professional) return ui('professional');
    if(p.severity === 'critical') return ui('emergency');
    if(p.severity === 'priority') return ui('priority');
    return ui('reference');
  }
  function protocolText(p){
    return [l(p.title),l(p.summary),...l(p.red),...l(p.steps),...l(p.avoid)].join(' ').toLowerCase();
  }
  function docText(d){ return [l(d.title),l(d.summary),d.code,d.year,d.level].join(' ').toLowerCase(); }

  function applyStaticTranslations(){
    qsa('[data-ui]').forEach(el => { el.textContent = ui(el.dataset.ui); });
    qsa('[data-ui="sourceBadge"]').forEach(el => { el.textContent = `${DOCS.length} ${ui('sourceBadge')}`; });
    qsa('[data-ui-placeholder]').forEach(el => { el.placeholder = ui(el.dataset.uiPlaceholder); });
    qsa('[data-ui-title]').forEach(el => { el.title = ui(el.dataset.uiTitle); });
    document.documentElement.lang = currentLang;
  }

  function renderCabcde(){
    const root = qs('#cabcdeRail');
    if(!root) return;
    root.innerHTML = CABCD.map(item => `
      <button type="button" class="med20-cabcde-step" data-open-protocol="${item.protocol}">
        <span class="med20-cabcde-letter">${safe(item.letter)}</span>
        <strong>${safe(l(item.title))}</strong>
        <small>${safe(l(item.desc))}</small>
      </button>`).join('');
  }

  function protocolCard(p){
    return `
      <button type="button" class="med20-protocol-card" data-open-protocol="${safe(p.id)}" data-severity="${safe(p.severity)}">
        <span class="med20-card-top">
          <span class="med20-card-icon">${safe(p.icon)}</span>
          <span class="med20-card-status">${safe(protocolStatus(p))}</span>
        </span>
        <h3>${safe(l(p.title))}</h3>
        <p>${safe(l(p.summary))}</p>
        <span class="med20-card-footer"><span>${p.sources.length ? `${safe(ui('source'))}: ${p.sources.length}` : ''}</span><span>${safe(ui('open'))} →</span></span>
      </button>`;
  }

  // Medical starts empty: say so where protocols, figures or documents would appear.
  function emptyNote(key){ return `<div class="med20-empty-state">${safe(ui(key))}</div>`; }

  function renderDashboard(){
    const priorityIds = ['cpr','bleeding','anaphylaxis','asthma','sepsis','burns','trauma','childbirth'];
    const proIds = ['airway','io','sga','manual-defibrillation','pregnancy'];
    const cards = ids => ids.map(protocol).filter(Boolean).map(protocolCard).join('');
    qs('#priorityProtocolGrid').innerHTML = PROTOCOLS.length ? cards(priorityIds) : emptyNote('noProtocolsYet');
    qs('#professionalProtocolGrid').innerHTML = cards(proIds);
    // Shortcut buttons only for protocols this device has.
    qsa('.med20-priority[data-open-protocol]').forEach(el => { el.hidden = !protocol(el.dataset.openProtocol); });
    const strip = qs('.med20-priority-strip');
    if(strip) strip.hidden = !qsa('.med20-priority[data-open-protocol]').some(el => !el.hidden);
  }

  function renderFilters(){
    const root = qs('#protocolFilters');
    const order = ['all','survey','resus','airway','medical','trauma','obstetric','skills','medication','basics'];
    root.innerHTML = order.map(id => `<button type="button" class="med20-filter-button ${currentFilter===id?'active':''}" data-filter="${id}">${safe(ui(CATEGORY_LABELS[id]))}</button>`).join('');
  }

  function renderProtocols(){
    const query = (qs('#globalSearch')?.value || '').trim().toLowerCase();
    const list = PROTOCOLS.filter(p => (currentFilter === 'all' || p.category === currentFilter) && (!query || protocolText(p).includes(query)));
    qs('#protocolGrid').innerHTML = list.map(protocolCard).join('');
    const empty = qs('#protocolEmpty');
    empty.hidden = list.length > 0;
    empty.textContent = ui(PROTOCOLS.length ? 'noProtocols' : 'noProtocolsYet');
  }

  function renderVisuals(){
    if(!VISUALS.length){ qs('#visualGrid').innerHTML = emptyNote('noVisualsYet'); return; }
    qs('#visualGrid').innerHTML = VISUALS.map(v => {
      const d = doc(v.doc);
      return `${canDeleteUpload(v, 'image') ? '<article class="med20-uploaded-file">' : ''}<button type="button" class="med20-visual-card" data-open-visual="${safe(v.id)}">
        <span class="med20-visual-thumb" data-missing="${safe(ui('figureMissing'))}"><img src="${safe(v.thumb)}" loading="lazy" decoding="async" alt="${safe(l(v.title))}" onerror="this.parentNode.classList.add('is-missing');this.remove()"></span>
        <h3>${safe(l(v.title))}</h3>
        <p>${safe(l(v.desc))}</p>
        <span class="med20-card-footer"><span>${v.local ? safe(ui('statusUnreviewed')) : safe(d?.code || '') + ' · ' + safe(ui('page')) + ' ' + safe(v.page)}</span><span>${safe(ui('view'))} →</span></span>
      </button>${uploadDeleteAction(v, 'image')}`;
    }).join('');
  }

  function canDeleteUpload(item, kind){
    if (item.local !== true || !/^local-medical-[0-9a-f]{32}$/.test(item.id)) return false;
    const base = '/knowledge/packs/local-medical-files/';
    if (kind === 'pdf') return item.url === `${base}_files/${item.id}.pdf`;
    const image = `${base}images/${item.id}.webp`;
    return item.image === image && item.thumb === image;
  }

  function uploadDeleteAction(item, kind){
    if (!canDeleteUpload(item, kind)) return '';
    const action = ui(kind === 'pdf' ? 'deletePdf' : 'deleteImage');
    return `<div class="med20-uploaded-file-actions"><button class="cf-btn" type="button" data-cd-icon="trash"
      data-delete-medical-upload="${safe(item.id)}" data-upload-kind="${kind}" aria-label="${safe(action + ': ' + l(item.title))}">${safe(action)}</button></div></article>`;
  }

  function renderLibrary(){
    if(!DOCS.length){ qs('#libraryGrid').innerHTML = emptyNote('noDocsYet'); return; }
    qs('#libraryGrid').innerHTML = DOCS.map(d => `
      ${canDeleteUpload(d, 'pdf') ? '<article class="med20-uploaded-file">' : ''}
      ${docOpen(d, 0, 'med20-doc-card')}
        <span class="med20-doc-top"><span class="med20-doc-code">${safe(d.code)}</span><span class="med20-doc-status ${safe(d.status)}">${safe(statusLabel(d.status))}</span></span>
        <h3>${safe(l(d.title))}</h3>
        <p>${safe(l(d.summary))}</p>
        <span class="med20-doc-meta"><span>${safe(d.year)}</span><span>${safe(d.level)}</span>${Number(d.pages) > 0 ? `<span>${safe(d.pages)} ${safe(ui('pages'))}</span>` : ''}<span>${safe(ui('languageOriginal'))}</span></span>
      ${docClose(d)}
      ${uploadDeleteAction(d, 'pdf')}`).join('');
  }

  function renderRegions(){
    const list = qs('#regionList');
    if(list.dataset.lang === currentLang && list.children.length){  // already there: only the choice changes
      qsa('[data-region]', list).forEach(btn => {
        const on = btn.dataset.region === currentRegion;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      return;
    }
    list.dataset.lang = currentLang;
    list.innerHTML = REGIONS.map(r => `
      <button type="button" data-case-side-item="1" aria-pressed="${r.id===currentRegion}" class="med20-region-button ${r.id===currentRegion?'active':''}" data-region="${r.id}">
        <span data-cds-leading="1" class="med20-region-symbol">${safe(r.symbol)}</span>
        <span data-cds-label="1">${safe(l(r.label))}</span>
        <span data-cds-meta="1" class="med20-region-count">${r.protocols.length}</span>
      </button>`).join('');
  }

  // BOTHY_MEDICAL_BODY_ZONES_V1_RENDER_BEGIN
  const marked = id => currentRegion === 'whole' || currentRegion === 'skin' || currentRegion === id;
  // Light anatomical landmarks above the original, keyboard-accessible hit regions.
  function landmarks(view) {
    const front = view === 'front';
    const armLeg = 'M179 210 Q148 215 147 287 M151 291 Q162 319 144 345 M137 348 Q117 398 120 433 L101 491 M128 347 Q116 343 116 357 M100 494 L114 499 M189 553 Q178 612 207 666 M246 577 Q229 613 225 661 M203 692 Q190 735 206 783 L216 870 M236 709 Q224 737 224 779 L224 856 M208 890 Q217 896 230 890';
    const half = front ?
      'M220 84 Q225 113 235 123 L253 136 M231 81 Q244 74 253 80 M236 88 Q243 93 251 88 M239 144 Q244 178 261 194 M186 210 Q208 199 258 216 M184 226 Q217 212 254 234 L258 292 Q215 315 188 284 M189 302 Q211 349 261 360 M197 327 Q211 370 197 414 M237 363 Q230 385 236 440 M203 460 Q216 483 249 518 M188 480 Q207 530 228 535 M193 675 Q209 661 225 679 L219 701 Q204 710 196 694' :
      'M226 112 Q247 120 260 111 M242 143 Q248 163 228 181 L192 200 M191 224 Q217 205 249 250 Q239 287 214 307 Q198 270 191 224 M194 226 L236 243 M195 315 Q218 351 248 371 L255 442 M195 410 Q204 462 241 471 L263 497 M189 507 Q228 487 258 530 M183 556 Q224 575 251 546 M194 667 Q219 681 229 675 M201 739 Q203 711 220 706 Q245 747 216 792';
    const axis = front ?
      '<path d="M265 85 L260 102 L267 104 M254 116 Q265 120 276 116 M265 227 V295 M265 364 V422"/><circle cx="265" cy="435" r="4"/>' :
      '<path d="M265 135 V481 M265 506 V547"/><path stroke-width="8" stroke-dasharray="1 13" d="M265 173 V451"/>';
    const side='<path d="'+half+' '+armLeg+'"/>';
    return '<g aria-hidden="true" class="bm-ink">'+side+'<g transform="translate(530 0) scale(-1 1)">'+side+'</g>'+axis+'</g>';
  }
  function bodyFigure(view){
    const regions = BODY_VIEWS[view].map(id => {
      const label = safe(l(region(id)?.label));
      // Each region can be reached once with the keyboard: on the front, and the back only where the back has it alone.
      const key = view === 'front' || !BODY_VIEWS.front.includes(id);
      return `<path class="med20-bm-region" data-region="${id}" d="${BODY_REGION_PATHS[view][id]}" tabindex="${key ? 0 : -1}" role="button" aria-label="${label}"><title>${label}</title></path>`;
    }).join('');
    return `<figure class="med20-bm-figure" data-view="${view}">
      <svg class="med20-bm-svg" viewBox="${BODY_VIEWBOX}" role="group" aria-label="${safe(ui(view === 'back' ? 'backView' : 'frontView'))}">${regions}${landmarks(view)}</svg>
      <figcaption>${safe(ui(view))}</figcaption>
    </figure>`;
  }
  function renderHotspots(){
    const root = qs('#bodyFigures');
    if(!root) return;
    if(root.dataset.lang !== currentLang){  // drawn once (and again only for the other language's labels)
      root.innerHTML = bodyFigure('front') + bodyFigure('back');
      root.dataset.lang = currentLang;
    }
    root.classList.toggle('is-skin', currentRegion === 'skin');
    qsa('[data-region]', root).forEach(g => {
      g.classList.toggle('is-marked', marked(g.dataset.region));
      g.setAttribute('aria-pressed', currentRegion === g.dataset.region ? 'true' : 'false');
    });
  }
  // BOTHY_MEDICAL_BODY_ZONES_V1_RENDER_END

  function renderRegionDetail(){
    const r = region(currentRegion) || REGIONS[0];
    const links = r.protocols.map(id => protocol(id)).filter(Boolean);
    qs('#regionDetail').innerHTML = `
      <div class="med20-region-detail-head">
        <div><p class="med20-kicker">${safe(ui('selectedRegion'))}</p><h2>${safe(l(r.label))}</h2><p>${safe(l(r.summary))}</p></div>
        <span class="med20-region-visual">${safe(r.symbol)}</span>
      </div>
      <p class="med20-kicker" style="margin-top:15px">${safe(ui('relatedTopics'))}</p>
      <div class="med20-region-links">
        ${links.length ? links.map(p => `<button type="button" class="med20-region-link" data-open-protocol="${safe(p.id)}">
          <span class="med20-card-icon">${safe(p.icon)}</span><span><strong>${safe(l(p.title))}</strong><small>${safe(l(p.summary))}</small></span><span>→</span>
        </button>`).join('') : `<div class="med20-mini-note">${safe(ui('regionNoTopics'))}</div>`}
      </div>`;
  }

  function setRegion(id){
    if(!region(id)) return;
    currentRegion = id;
    renderRegions(); renderHotspots(); renderRegionDetail();
    const detail = qs('#regionDetail');
    if(detail) detail.scrollTop = 0;  // the detail keeps its size; only its own list starts at the top again
  }

  function sourceLinks(p){
    return p.sources.map(([docId,page]) => {
      const d = doc(docId);
      if(!d) return '';
      return `${docOpen(d, page, 'med20-source-link')}
        <span>${safe(d.code)}</span><span><strong>${safe(l(d.title))}</strong><small>${safe(ui('page'))} ${safe(page)} · ${safe(statusLabel(d.status))}</small></span><span>${hasFile(d) ? '↗' : ''}</span>
      ${docClose(d)}`;
    }).join('');
  }

  function relatedVisuals(p){
    return p.visuals.map(id => visual(id)).filter(Boolean).map(v => `
      <button type="button" class="med20-related-visual" data-open-visual="${safe(v.id)}">
        <span>IMG</span><span><strong>${safe(l(v.title))}</strong><small>${safe(doc(v.doc)?.code || '')} · ${safe(ui('page'))} ${safe(v.page)}</small></span><span>→</span>
      </button>`).join('');
  }

  // The modules of a protocol in their order: its layout if it has one, else red flags, steps, things to avoid and its
  // own sections; a module the protocol has but the layout doesn't list comes at the end.
  // Icons a protocol's own sections can carry (the Knowledge pages' shapes), drawn in the section's colour.
  const MEDICAL_ICONS = {"info": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 11v5.5M12 7.5h.01\"/>", "alert": "<path d=\"M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z\"/><path d=\"M12 9.5v4M12 17h.01\"/>", "check": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m8 12.5 2.8 2.8L16.5 9\"/>", "xcircle": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m9 9 6 6M15 9l-6 6\"/>", "heart": "<path d=\"M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z\"/>", "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3.2 2\"/>", "steps": "<path d=\"M10 6.5h10M10 12h10M10 17.5h10\"/><path d=\"M4 5.5 5.5 4.5v4.5M3.8 14.3a1.4 1.4 0 0 1 2.5.6c0 1.2-2.5 1.8-2.5 3.6h2.6\"/>", "list": "<path d=\"M9 6.5h11M9 12h11M9 17.5h11\"/><path d=\"M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01\"/>", "star": "<path d=\"m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/>", "flag": "<path d=\"M5 21V4M5 4.5h12l-2.5 4 2.5 4H5\"/>", "care": "<rect x=\"3.5\" y=\"7\" width=\"17\" height=\"13\" rx=\"2\"/> <path d=\"M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M12 10.5v6M9 13.5h6\"/>", "pin": "<path d=\"M12 21s6-6 6-12a6 6 0 1 0-12 0c0 6 6 12 6 12z\"/><circle cx=\"12\" cy=\"9\" r=\"2\"/>", "lightbulb": "<path d=\"M9 18h6M10 21h4\"/><path d=\"M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z\"/>", "book": "<path d=\"M3.5 5.5A1.5 1.5 0 0 1 5 4h5a2 2 0 0 1 2 2v14a1.6 1.6 0 0 0-1.6-1.6H3.5zM20.5 5.5A1.5 1.5 0 0 0 19 4h-5a2 2 0 0 0-2 2v14a1.6 1.6 0 0 1 1.6-1.6h6.9z\"/>", "backpack": "<path d=\"M5.5 10a6.5 6.5 0 0 1 13 0v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2z\"/><path d=\"M9.5 3.6V3h5v.6M8.5 14h7v4h-7z\"/>", "water": "<path d=\"M12 3c-3.3 4.1-6.2 7.1-6.2 11a6.2 6.2 0 0 0 12.4 0C18.2 10.1 15.3 7.1 12 3zM9 14.5a3 3 0 0 0 2.1 2.8\"/>", "fire": "<path d=\"M12 2.8c1.8 3.5 1.2 5.1-.2 7 1.9-.1 3-1.1 3.7-2.4 2.3 2.1 3.6 4.3 3.6 7.1a7.1 7.1 0 0 1-14.2 0c0-2.8 1.2-5.3 3.4-7 .1 1.5.4 2.6 1.3 3.3C10 7.3 12.1 6 12 2.8z\"/> <path d=\"M12.3 13.4c.6 2 2.4 2.8 2.4 4.7a2.7 2.7 0 0 1-5.4 0c0-1.4 1.4-3.2 3-4.7z\"/>", "security": "<path d=\"M12 3.3 4.8 6.6v4.9c0 4.2 2.9 7.3 7.2 9.2 4.3-1.9 7.2-5 7.2-9.2V6.6L12 3.3zM8.9 12.2l2.1 2.1 4.1-4.2\"/>", "edit": "<path d=\"M4 20h4l11-11a2.8 2.8 0 0 0-4-4L4 16z\"/><path d=\"m13.5 6.5 4 4\"/>", "width": "<path d=\"M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4\"/>"};
  const iconSvg = name => MEDICAL_ICONS[name] ? `<svg class="med20-module-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${MEDICAL_ICONS[name]}</svg>` : '';
  const MODULE_LOOK = {red:{icon:'alert',color:'red'}, steps:{icon:'steps',color:'teal'}, avoid:{icon:'xcircle',color:'amber'}};
  const MODULE_WIDE = {red:false, steps:false, avoid:false, note:false};
  function protocolModules(p){
    const notes = p.notes || [];
    const out = [];
    const used = {note:0};
    for(const m of (p.layout || [])){
      if(m.module === 'note'){ if(used.note < notes.length) out.push({module:'note', index:used.note++, wide:m.wide}); continue; }
      if(!used[m.module] && ['red','steps','avoid'].includes(m.module)){ used[m.module] = 1; out.push({module:m.module, wide:m.wide}); }
    }
    for(const key of ['red','steps','avoid']) if(!used[key] && (!p.layout || (l(p[key]) || []).length)) out.push({module:key, wide:MODULE_WIDE[key]});
    while(used.note < notes.length) out.push({module:'note', index:used.note++, wide:MODULE_WIDE.note});
    return out;
  }
  // BOTHY_MEDICAL_READABLE_V1: an item that starts with a short lead ("Kinder < 6 J.: 0,15 mg i.m.") shows the lead in
  // bold, and → as a quiet arrow, so a list reads at a glance. The text itself stays as written.
  function richItem(text){
    const m = String(text || '').match(/^([^:]{2,64}?):\s+([\s\S]+)$/);
    const arrows = x => safe(x).replace(/ (→|-&gt;) /g, ' <span class="med20-arrow" aria-hidden="true">→</span> ');
    return m ? `<strong class="med20-lead">${arrows(m[1])}</strong> ${arrows(m[2])}` : arrows(text);
  }
  function noteBody(n){
    const text = l(n.text) || '';
    const lines = text.split('\n').filter(Boolean);
    if(n.style === 'list') return `<ul>${lines.map(x=>`<li>${richItem(x)}</li>`).join('')}</ul>`;
    if(n.style === 'numbered') return `<ol>${lines.map(x=>`<li>${richItem(x)}</li>`).join('')}</ol>`;
    if(n.style === 'table'){
      const rows = lines.map(x => x.split('|').map(c => c.trim()));
      const [head, ...body] = rows;
      return `<div class="med20-note-table-wrap"><table class="med20-note-table"><thead><tr>${(head || []).map(c=>`<th scope="col">${safe(c)}</th>`).join('')}</tr></thead><tbody>${body.map(r=>`<tr>${r.map(c=>`<td>${safe(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    return lines.map(x => `<p class="med20-note-text">${richItem(x)}</p>`).join('');
  }
  function moduleMarkup(p, m, k){
    const attrs = `data-module="${m.module}" data-module-index="${k}"${m.module === 'note' ? ` data-note="${m.index}"` : ''}`;
    const cls = `med20-modal-section${m.module === 'avoid' ? ' caution' : ''}${m.wide ? ' med20-module-wide' : ''}`;
    if(m.module === 'note'){
      const n = p.notes[m.index];
      // A text section with the lightbulb reads as the protocol's short explanation; a grey one with the book as fine print.
      const look = (n.style || 'text') === 'text' && n.icon === 'lightbulb' ? ' med20-explain' : n.icon === 'book' && n.color === 'grey' ? ' med20-fineprint' : '';
      return `<section class="${cls}${look}" ${attrs} data-style="${safe(n.style || 'text')}" data-tone="${safe(n.color || 'teal')}"><h3>${n.icon ? iconSvg(n.icon) : ''}<span class="med20-module-title">${safe(l(n.title) || ui('ownSection'))}</span></h3>${noteBody(n)}</section>`;
    }
    const title = {red:'redFlags', steps:'immediatePriorities', avoid:'cautions'}[m.module];
    const tag = m.module === 'steps' ? 'ol' : 'ul';
    return `<section class="${cls}" ${attrs} data-tone="${MODULE_LOOK[m.module].color}"><h3>${iconSvg(MODULE_LOOK[m.module].icon)}<span class="med20-module-title">${safe(ui(title))}</span></h3><${tag}>${(l(p[m.module]) || []).map(item=>`<li>${richItem(item)}</li>`).join('')}</${tag}></section>`;
  }

  // BOTHY_MEDICAL_PROTOCOL_PAGE_V1: a protocol opens as a page of its own in the workspace, at #/protocol/<id>, like a
  // guide on the Knowledge pages; the browser's Back and the page's Back button return to where it was opened from.
  const protocolHash = id => '#/protocol/' + encodeURIComponent(id);
  const hashProtocol = () => { const m = location.hash.match(/^#\/protocol\/([^/]+)$/); return m ? decodeURIComponent(m[1]) : null; };
  // BOTHY_MEDICAL_PROTOCOL_PAGE_V2: it opens inside the Protocols tab, in place of the cards; the tab row, the heading
  // and the filters stay. Opened from another tab (Dashboard, Body map, search), Back returns there.
  let returnTab = null;
  const activeTab = () => qs('.med20-tabs')?.dataset.activeMedicalTab || null;
  function openProtocol(id, {push = true, keepScroll = false} = {}){
    const p = protocol(id); if(!p) return;
    window.BothyActivity?.visit('/medical/'+protocolHash(id),l(p.title));
    const wasOpen = openProtocolId;
    if(!wasOpen) returnTab = activeTab() && activeTab() !== 'protocols' ? activeTab() : null;
    openProtocolId = id;
    if(activeTab() !== 'protocols') window.bothyMedicalActivateTab?.('protocols');
    const page = qs('#protocolPage');
    const modules = protocolModules(p);
    qs('#protocolPageContent').innerHTML = `
      <button type="button" class="med20-button med20-protocol-back" data-close-protocol>← ${safe(ui('backToProtocols'))}</button>
      <div class="med20-modal-title-row">
        <div><p class="med20-kicker">${safe(ui(CATEGORY_LABELS[p.category] || 'categoryAll'))}</p><h2 id="protocolModalTitle">${safe(l(p.title))}</h2><p class="med20-modal-summary">${safe(l(p.summary))}</p></div>
        <span class="med20-modal-status" data-severity="${safe(p.severity)}">${safe(protocolStatus(p))}</span>
      </div>
      <div class="med20-modal-grid" data-protocol="${safe(p.id)}">
        ${modules.map((m,k)=>moduleMarkup(p,m,k)).join('')}
        ${p.sources.length ? `<section class="med20-modal-section med20-modal-fixed"><h3>${safe(ui('activeSourceNote'))}</h3><p style="margin:0;color:var(--med20-muted);line-height:1.45">${safe(ui('disclaimer'))}</p></section>` : ''}
      </div>
      ${p.sources.length || p.visuals.length ? `<div class="med20-modal-resources">
        ${p.sources.length ? `<section><p class="med20-kicker">${safe(ui('sources'))}</p><div class="med20-source-list">${sourceLinks(p)}</div></section>` : ''}
        ${p.visuals.length ? `<section><p class="med20-kicker">${safe(ui('relatedVisuals'))}</p><div class="med20-related-visuals">${relatedVisuals(p)}</div></section>` : ''}
      </div>` : ''}
      <div class="med20-modal-disclaimer">${safe(ui('disclaimer'))}</div>`;
    page.hidden = false;
    qs('#panel-protocols')?.setAttribute('data-protocol-open', '');
    if(push && location.hash !== protocolHash(id)) history.pushState(null, '', location.pathname + location.search + protocolHash(id));
    if(!keepScroll && wasOpen !== id) qs('.med20-workspace')?.scrollIntoView({block:'start'});
    window.dispatchEvent(new CustomEvent('bothyMedicalProtocolShown',{detail:{id}}));
  }
  function closeProtocol({fromHash = false, stay = false} = {}){
    if(!openProtocolId) return;
    openProtocolId = null;
    qs('#protocolPage').hidden = true;
    qs('#protocolPageContent').replaceChildren();
    qs('#panel-protocols')?.removeAttribute('data-protocol-open');
    if(!stay && returnTab) window.bothyMedicalActivateTab?.(returnTab);
    returnTab = null;
    if(!fromHash && hashProtocol()) history.replaceState(null, '', location.pathname + location.search);
    window.dispatchEvent(new CustomEvent('bothyMedicalProtocolShown',{detail:{id:null}}));
  }

  function openVisual(id){
    const index = VISUALS.findIndex(v => v.id === id);
    if(index < 0) return;
    currentVisualIndex = index;
    renderVisualModal();
    showModal(qs('#visualModal'));
  }

  function renderVisualModal(){
    const v = VISUALS[currentVisualIndex];
    const d = doc(v.doc);
    qs('#visualModalTitle').textContent = l(v.title);
    qs('#visualModalSource').textContent = d ? l(d.title) : ui('source');
    qs('#visualModalMeta').textContent = v.local ? ui('statusUnreviewed') : `${d?.code || ''} · ${ui('page')} ${v.page} · ${d ? statusLabel(d.status) : ''}`;
    const img = qs('#visualModalImage');
    img.alt = l(v.title);
    img.src = v.image;
    const link = qs('#visualPdfLink');
    link.hidden = !!v.local;
    if (v.local) link.style.setProperty('display', 'none', 'important');
    else link.style.removeProperty('display');
    link.href = docUrl(v.doc,v.page);
    link.dataset.pdfTitle = d ? l(d.title) : '';  // the viewer's title: the document's, not the link's text
    link.textContent = ui('openSourcePdf');
  }

  function showModal(modal){
    modal.hidden = false;
    modal.setAttribute('aria-hidden','false');
    document.body.classList.add('modal-open');
    requestAnimationFrame(() => qs('.med20-modal-close',modal)?.focus());
  }

  function hideModal(modal){
    modal.hidden = true;
    modal.setAttribute('aria-hidden','true');
    document.body.classList.remove('modal-open');
    if(modal.id === 'visualModal') qs('#visualModalImage').removeAttribute('src');
  }

  function setTab(tab){
    if(!qs(`[data-panel="${tab}"]`)) return;
    closeProtocol();
    currentTab = tab;
    qsa('.med20-tabs [data-tab]').forEach(btn => {
      const on=btn.dataset.tab===tab;
      btn.classList.toggle('active',on);
      btn.setAttribute('aria-selected',on?'true':'false');
      btn.tabIndex=on?0:-1;
    });
    qsa('[data-panel]').forEach(panel => {
      const on=panel.dataset.panel===tab;
      panel.classList.toggle('active',on);
      panel.hidden=!on;
    });
    window.dispatchEvent(new CustomEvent('bothyTabChanged',{detail:{page:'medical',tab}}));
    if(tab === 'body') requestAnimationFrame(renderHotspots);
    window.scrollTo({top:0,behavior:'smooth'});
  }

  function renderSearchResults(){
    const root = qs('#searchResults');
    const query = (qs('#globalSearch').value || '').trim().toLowerCase();
    if(!query){ root.hidden = true; root.innerHTML = ''; renderProtocols(); return; }
    // Best matches first: the title starts with the words typed, then a word of the title does, then the title
    // contains them, then only the summary or the protocol's text does.
    const rank = p => {
      const title = String(l(p.title) || '').toLowerCase();
      if(title.startsWith(query)) return 0;
      if(title.split(/[\s/(),.–-]+/).some(w => w.startsWith(query))) return 1;
      if(title.includes(query)) return 2;
      if(String(l(p.summary) || '').toLowerCase().includes(query)) return 3;
      return protocolText(p).includes(query) ? 4 : 9;
    };
    const ps = PROTOCOLS.map(p => [rank(p), p]).filter(([r]) => r < 9).sort((x, y) => x[0] - y[0]).slice(0, 10).map(([, p]) => p);
    const ds = DOCS.filter(d => docText(d).includes(query)).slice(0,5);
    const rows = [
      ...ps.map(p => `<button type="button" class="med20-search-result" data-rf-no-icons data-open-protocol="${safe(p.id)}"><span class="med20-search-result-icon">${safe(p.icon)}</span><span><strong>${safe(l(p.title))}</strong><small>${safe(l(p.summary))}</small></span><span class="med20-search-result-kind">${safe(ui('searchProtocol'))}</span></button>`),
      ...medSearchRows(query),
      ...ds.map(d => `${docOpen(d, 0, 'med20-search-result')}<span class="med20-search-result-icon">${safe(d.code)}</span><span><strong>${safe(l(d.title))}</strong><small>${safe(l(d.summary))}</small></span><span class="med20-search-result-kind">${safe(ui('searchDocument'))}</span>${docClose(d)}`)
    ];
    root.innerHTML = rows.length ? rows.join('') : `<div class="med20-mini-note">${safe(ui('noSearchResults'))}</div>`;
    root.hidden = false;
    renderProtocols();
  }

  function setLanguage(code, persist = true){
    currentLang = code === 'de' ? 'de' : 'en';
    if(persist) persistLanguage(currentLang);
    applyStaticTranslations();
    renderCabcde(); renderDashboard(); renderRegions(); renderHotspots(); renderRegionDetail();
    redrawPanels();
    if(openProtocolId) openProtocol(openProtocolId, {push: false, keepScroll: true});
    if(!qs('#visualModal').hidden) renderVisualModal();
    if(qs('#globalSearch').value) renderSearchResults();
  }

  function bindEvents(){
    document.addEventListener('click', event => {
      const p = event.target.closest('[data-open-protocol]');
      if(p){ event.preventDefault(); qs('#searchResults').hidden = true; openProtocol(p.dataset.openProtocol); return; }
      const v = event.target.closest('[data-open-visual]');
      if(v){ event.preventDefault(); openVisual(v.dataset.openVisual); return; }
      const tab = event.target.closest('[data-tab]');
      if(tab){ setTab(tab.dataset.tab); return; }
      const switchTab = event.target.closest('[data-switch-tab]');
      if(switchTab){ setTab(switchTab.dataset.switchTab); return; }
      const filter = event.target.closest('[data-filter]');
      if(filter){ currentFilter = filter.dataset.filter; renderFilters(); renderProtocols(); return; }
      const reg = event.target.closest('[data-region]');
      if(reg){ setRegion(reg.dataset.region); return; }
      if(event.target.closest('[data-close-protocol]')){ event.preventDefault(); closeProtocol(); return; }
      if(event.target.closest('[data-close-visual]')) hideModal(qs('#visualModal'));
    });

    qs('#resetRegion').addEventListener('click',()=>setRegion('whole'));
    // BOTHY_MEDICAL_BODY_ZONES_V1_KEYBOARD_BEGIN
    // A region of the figure is chosen by tapping it (the page's click handler) or with Enter / Space; the pointer over
    // a region lights it on both sides.
    qs('#bodyFigures').addEventListener('keydown', event => {
      const g = event.target.closest?.('[data-region]');
      if(!g || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      setRegion(g.dataset.region);
    });
    // Pressing and holding does nothing visible: no focus ring, no drag, no text selection (the click still chooses).
    qs('#bodyFigures').addEventListener('mousedown', event => { if(event.target.closest('[data-region]')) event.preventDefault(); });
    qs('#bodyFigures').addEventListener('dragstart', event => event.preventDefault());
    qs('#bodyFigures').addEventListener('pointerover', event => {
      const id = event.target.closest?.('[data-region]')?.dataset.region || '';
      qsa('#bodyFigures [data-region]').forEach(g => g.classList.toggle('is-hover', g.dataset.region === id));
    });
    qs('#bodyFigures').addEventListener('pointerleave', () => qsa('#bodyFigures .is-hover').forEach(g => g.classList.remove('is-hover')));
    // BOTHY_MEDICAL_BODY_ZONES_V1_KEYBOARD_END
    qs('#globalSearch').addEventListener('input',renderSearchResults);
    qs('#globalSearch').addEventListener('keydown',event=>{ if(event.key==='Escape'){ event.currentTarget.value=''; renderSearchResults(); event.currentTarget.blur(); } });
    qs('#clearSearch').addEventListener('click',()=>{ qs('#globalSearch').value=''; renderSearchResults(); qs('#globalSearch').focus(); });
    qs('#visualPrev').addEventListener('click',()=>{ currentVisualIndex=(currentVisualIndex-1+VISUALS.length)%VISUALS.length; renderVisualModal(); });
    qs('#visualNext').addEventListener('click',()=>{ currentVisualIndex=(currentVisualIndex+1)%VISUALS.length; renderVisualModal(); });
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'){
        if(!qs('#visualModal').hidden) hideModal(qs('#visualModal'));
        else if(!qs('#searchResults').hidden) qs('#searchResults').hidden=true;
      }
      if(!qs('#visualModal').hidden && event.key==='ArrowLeft') qs('#visualPrev').click();
      if(!qs('#visualModal').hidden && event.key==='ArrowRight') qs('#visualNext').click();
    });
    document.addEventListener('click',event=>{
      if(!event.target.closest('.med20-hero-tools') && !event.target.closest('[data-open-protocol], [data-open-med]')) qs('#searchResults').hidden=true;
    });
  }

  function bindMedicalUploadDelete(){
    const dialog = qs('#medicalUploadDeleteDialog');
    const confirm = qs('[data-confirm-upload-delete]', dialog);
    const cancel = qs('[data-cancel-upload-delete]', dialog);
    const error = qs('[role="alert"]', dialog);
    let selection = null;
    const modes = {
      pdf: {get: doc, title: 'deletePdfTitle', lead: 'deletePdfLead', action: 'deletePdf',
        deleted: 'pdfDeleted', refresh: 'deletePdfRefresh', discard: id => { DOCS = DOCS.filter(item => item.id !== id); renderLibrary(); }},
      image: {get: visual, title: 'deleteImageTitle', lead: 'deleteImageLead', action: 'deleteImage',
        deleted: 'imageDeleted', refresh: 'deleteImageRefresh', discard: id => { VISUALS = VISUALS.filter(item => item.id !== id); renderVisuals(); }},
    };
    for (const grid of qsa('#libraryGrid, #visualGrid')) {
      grid.addEventListener('click', event => {
        const button = event.target.closest('[data-delete-medical-upload]');
        if (!button) return;
        const kind = button.dataset.uploadKind;
        const mode = modes[kind];
        const item = mode.get(button.dataset.deleteMedicalUpload);
        if (!item || !canDeleteUpload(item, kind)) return;
        selection = {item, kind, mode};
        qs('#medicalUploadDeleteTitle').textContent = ui(mode.title);
        qs('#medicalUploadDeleteLead').textContent = ui(mode.lead);
        qs('[data-upload-delete-name]', dialog).textContent = l(item.title);
        confirm.textContent = ui(mode.action);
        error.textContent = '';
        dialog.showModal();
      });
    }
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', event => {
      if (confirm.disabled) event.preventDefault();
    });
    confirm.addEventListener('click', async () => {
      if (!selection || confirm.disabled) return;
      const {item, kind, mode} = selection;
      const upload = qs(`[data-medical-upload="${kind}"]`);
      const status = qs('[role="status"]', upload.parentElement);
      confirm.disabled = cancel.disabled = true;
      error.textContent = '';
      try {
        const api = window.BothyProtectedAPI;
        await api.ensureUnlocked();
        await api.request('/knowledge-editor/medical/attachment/delete', {
          body: JSON.stringify({id: item.id, kind, confirmed: true}),
        });
        dialog.close();
        try {
          applyContent(await fetchContent());
          status.textContent = ui(mode.deleted);
        } catch (_) {
          mode.discard(item.id);
          status.textContent = ui(mode.refresh);
        }
        upload.focus();
      } catch (err) {
        error.textContent = err.message;
      } finally {
        confirm.disabled = cancel.disabled = false;
      }
    });
  }

  function bindMedicalUploads() {
    for (const button of qsa('[data-medical-upload]')) {
      const controls = button.parentElement;
      const input = qs('input[type="file"]', controls);
      const status = qs('[role="status"]', controls);
      button.addEventListener('click', () => input.click());
      input.addEventListener('change', async () => {
        const file = input.files[0];
        input.value = '';
        if (!file) return;
        if (file.size > 20 * 1024 * 1024) {
          status.textContent = ui('uploadTooLarge');
          return;
        }
        button.disabled = true;
        status.textContent = ui('uploadingFile');
        try {
          const api = window.BothyProtectedAPI;
          await api.ensureUnlocked();
          const data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
          await api.request('/knowledge-editor/medical/attachment', {
            body: JSON.stringify({kind: button.dataset.medicalUpload, name: file.name, data}),
          });
          applyContent(await fetchContent());
          status.textContent = ui('uploadSaved');
        } catch (error) {
          status.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      });
    }
  }


  // Build the larger panels when they are first opened.
  const panelRenderers = new Map([
    ['protocols', () => { renderFilters(); renderProtocols(); }],
    ['visuals', renderVisuals],
    ['library', renderLibrary],
    ['medication', renderMedications],
  ]);
  const renderedPanels = new Set();
  function renderPanel(tab){
    const render = panelRenderers.get(tab);
    if(render && !renderedPanels.has(tab)){
      renderedPanels.add(tab);
      render();
    }
  }
  function redrawPanels(){
    for(const tab of renderedPanels) panelRenderers.get(tab)();
  }

  function boot(){
    bindMedicalUploads();
    bindMedicalUploadDelete();
    applyStaticTranslations();
    renderCabcde(); renderDashboard(); renderRegions(); renderRegionDetail(); renderHotspots();
    renderPanel(activeTab());
    bindEvents(); bindMedications();
    // The tab row (the navigation script) leaves the protocol page open; a tab chosen there shows that tab instead.
    document.addEventListener('click', event => {
      if(openProtocolId && event.target.closest('.med20-tabs button, [data-switch-tab], [data-filter]')) closeProtocol({stay: true});
    }, true);
    // The navigation script picks its first tab when it starts (after a protocol was opened from the address): keep the
    // Protocols tab while a protocol is open.
    window.addEventListener('bothyMedicalTabChanged', event => {
      renderPanel(event.detail?.tab);
      if(openProtocolId && event.detail?.tab !== 'protocols') setTimeout(() => { if(openProtocolId) window.bothyMedicalActivateTab?.('protocols'); }, 0);
    });
    window.addEventListener('popstate', () => { const id = hashProtocol(); if(id) openProtocol(id, {push: false}); else closeProtocol({fromHash: true}); });
    window.addEventListener('hashchange', () => { const id = hashProtocol(); if(id && id !== openProtocolId) openProtocol(id, {push: false}); else if(!id) closeProtocol({fromHash: true}); });
    if(hashProtocol()) openProtocol(hashProtocol(), {push: false});
  }

  function renderAll(){
    applyStaticTranslations();
    renderCabcde(); renderDashboard(); renderRegions(); renderHotspots(); renderRegionDetail();
    redrawPanels();
    window.dispatchEvent(new CustomEvent('bothyMedicalRendered'));
  }
  // A freshly built copy of /medical/data/content.js, without reloading the page.
  function fetchContent(){
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      const before = window.BOTHY_MEDICAL_CONTENT;
      script.src = '/medical/data/content.js' + (location.search ? location.search + '&' : '?') + 't=' + Date.now();  // a draft's page keeps its query
      script.onload = () => { script.remove(); resolve(window.BOTHY_MEDICAL_CONTENT || {}); };
      script.onerror = () => { script.remove(); window.BOTHY_MEDICAL_CONTENT = before; reject(new Error('content')); };
      document.head.append(script);
    });
  }
  function applyContent(content){
    MEDICAL_CONTENT = content || {};
    DOCS = MEDICAL_CONTENT.docs || []; VISUALS = MEDICAL_CONTENT.visuals || []; PROTOCOLS = MEDICAL_CONTENT.protocols || [];
    MEDS = MEDICAL_CONTENT.medications || []; MED_GROUPS = MEDICAL_CONTENT.medicationGroups || []; MED_SOURCES = MEDICAL_CONTENT.medicationSources || [];
    const reopen = openProtocolId;
    renderAll();
    if(reopen && protocol(reopen)) openProtocol(reopen, {push: false, keepScroll: true});
    else if(reopen) closeProtocol();
  }

  // BOTHY_MEDICAL_MEDICATIONS_V1_BEGIN
  // The Medication tab: a shelf of medicines from the medical packs (medications.json, compiled into content.js as
  // medications / medicationGroups / medicationSources). Browse by aisle, search any name (generic, other spelling,
  // brand), open a medicine for its uses, forms, side effects, cautions, pregnancy notes, doses and sources.
  let MEDS = MEDICAL_CONTENT.medications || [];
  let MED_GROUPS = MEDICAL_CONTENT.medicationGroups || [];
  let MED_SOURCES = MEDICAL_CONTENT.medicationSources || [];
  let medGroup = 'all';
  let medQuery = '';
  let medForm = 'all';
  let medEssential = false;
  let openMedId = null;
  const MED_UI = {
    en: {
      tab: 'Medication', kicker: 'PHARMACY SHELF', title: 'Medication library',
      copy: 'Browse by aisle or search any name – generic, other spelling or brand. Open a medicine for side effects, cautions and doses.',
      search: 'Search name, brand or use…', all: 'All aisles', allForms: 'All forms', essential: 'WHO essential only',
      count1: '1 medicine', countN: '{n} medicines', seeAll: 'See all {n}', none: 'No medicine matches. Try another name or spelling.',
      empty: 'No medication library yet. Install a medical pack with medications (for example “Medication library”) in Files › Packs.',
      openPacks: 'Open Files › Packs', back: 'Back to the shelf', also: 'Also', otherNames: 'Other names', brands: 'Brand names (examples)',
      uses: 'Used for', forms: 'Forms and strengths', common: 'Common side effects', serious: 'Get medical help if', cautions: 'Take care',
      pregnancy: 'Pregnancy', breastfeeding: 'Breastfeeding', dose: 'Usual doses', doseNote: 'Orientation only – check the leaflet, local protocol or a clinician. Doses for children go by weight.',
      tips: 'Good to know', sources: 'Sources', pregBf: 'Pregnancy and breastfeeding', protocol: 'Open protocol', who: 'WHO essential', whoTitle: 'On the WHO Model List of Essential Medicines (2019)',
      more: 'More in this aisle', medicine: 'Medicine', safety: 'Reference, not a prescription',
      safetyText: 'Not medically reviewed. Names, side effects and doses are a summary – the leaflet, local protocols and a clinician decide.',
      sourcesTitle: 'Sources', further: 'Further reading (not on this Bothy)', noneListed: 'None listed',
      close: 'Close', names: 'Other names and brands',
      form_tablet: 'Tablet', form_capsule: 'Capsule', form_liquid: 'Liquid', form_injection: 'Injection', form_inhaled: 'Inhaled',
      form_drops: 'Drops / spray', form_topical: 'Skin', form_rectal: 'Rectal', form_kit: 'Pack'
    },
    de: {
      tab: 'Medikamente', kicker: 'APOTHEKENREGAL', title: 'Medikamenten-Bibliothek',
      copy: 'Nach Regal stöbern oder jeden Namen suchen – Wirkstoff, andere Schreibweise oder Marke. Ein Medikament öffnen für Nebenwirkungen, Vorsicht und Dosen.',
      search: 'Name, Marke oder Anwendung suchen…', all: 'Alle Regale', allForms: 'Alle Formen', essential: 'Nur WHO-Liste',
      count1: '1 Medikament', countN: '{n} Medikamente', seeAll: 'Alle {n} zeigen', none: 'Kein Medikament gefunden. Anderen Namen oder andere Schreibweise versuchen.',
      empty: 'Noch keine Medikamenten-Bibliothek. Installiere unter Dateien › Pakete ein Medizin-Paket mit Medikamenten (z. B. „Medikamenten-Bibliothek“).',
      openPacks: 'Dateien › Pakete öffnen', back: 'Zurück zum Regal', also: 'Auch', otherNames: 'Andere Namen', brands: 'Markennamen (Beispiele)',
      uses: 'Anwendung', forms: 'Formen und Stärken', common: 'Häufige Nebenwirkungen', serious: 'Ärztliche Hilfe, wenn', cautions: 'Vorsicht',
      pregnancy: 'Schwangerschaft', breastfeeding: 'Stillzeit', dose: 'Übliche Dosen', doseNote: 'Nur zur Orientierung – Packungsbeilage, lokales Protokoll oder Ärztin/Arzt entscheiden. Kinderdosen nach Gewicht.',
      tips: 'Gut zu wissen', sources: 'Quellen', pregBf: 'Schwangerschaft und Stillzeit', protocol: 'Protokoll öffnen', who: 'WHO-Liste', whoTitle: 'Auf der WHO-Modellliste der unentbehrlichen Arzneimittel (2019)',
      more: 'Mehr in diesem Regal', medicine: 'Medikament', safety: 'Nachschlagewerk, keine Verordnung',
      safetyText: 'Nicht medizinisch geprüft. Namen, Nebenwirkungen und Dosen sind eine Zusammenfassung – Packungsbeilage, lokale Protokolle und Fachpersonal entscheiden.',
      sourcesTitle: 'Quellen', further: 'Weiterlesen (nicht auf diesem Bothy)', noneListed: 'Keine angegeben',
      close: 'Schließen', names: 'Andere Namen und Marken',
      form_tablet: 'Tablette', form_capsule: 'Kapsel', form_liquid: 'Saft', form_injection: 'Spritze', form_inhaled: 'Inhalation',
      form_drops: 'Tropfen / Spray', form_topical: 'Haut', form_rectal: 'Rektal', form_kit: 'Packung'
    }
  };
  const mt = (key, vars) => String(MED_UI[currentLang]?.[key] ?? MED_UI.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars?.[k] ?? '');
  const MED_HUE = {red: 4, orange: 26, amber: 44, green: 145, teal: 178, blue: 212, purple: 268, pink: 330, slate: 200};
  const svg = paths => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths}</svg>`;
  const MED_GROUP_ICONS = {
    emergency: svg('<path d="M12 3v4M5.6 5.6l2.8 2.8M18.4 5.6l-2.8 2.8"/><path d="M6 20v-5a6 6 0 0 1 12 0v5"/><path d="M4 20h16M12 13v4M10 15h4"/>'),
    pain: svg('<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z"/><path d="M12 11v6"/>'),
    infection: svg('<circle cx="12" cy="12" r="5"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.9 2.9M15.5 15.5l2.9 2.9M18.4 5.6l-2.9 2.9M8.5 15.5l-2.9 2.9"/><circle cx="10.5" cy="11" r=".6"/><circle cx="13.5" cy="13" r=".6"/>'),
    heart: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/><path d="M5.5 12h3l1.5-2.5 2 5 1.5-2.5h5"/>'),
    blood: svg('<path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11Z"/><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5"/>'),
    lungs: svg('<path d="M12 4v8M12 12l-3-3M12 12l3-3"/><path d="M8.5 8.5C6 9 4 12.5 4 16.5 4 19 5 20 6.5 20 9 20 9.5 17 9.5 14V9.6"/><path d="M15.5 8.5c2.5.5 4.5 4 4.5 8 0 2.5-1 3.5-2.5 3.5-2.5 0-3-3-3-6V9.6"/>'),
    stomach: svg('<path d="M10 3v4a4 4 0 0 0 4 4h1a4 4 0 0 1 4 4v.5A5.5 5.5 0 0 1 13.5 21H11a6 6 0 0 1-6-6v-1"/><path d="M5 14a2 2 0 0 1 4 0"/>'),
    hormones: svg('<path d="M9 3h6M10 3v6l-5 8.5A2.3 2.3 0 0 0 7 21h10a2.3 2.3 0 0 0 2-3.5L14 9V3"/><path d="M7.5 15h9"/>'),
    mind: svg('<path d="M9 20v-3a6 6 0 1 1 8.5-5.5L19 15h-2v2a2 2 0 0 1-2 2h-1v1"/><path d="M10 9.5a2 2 0 0 1 3.5-1.3"/>'),
    nerves: svg('<path d="M13 3 6 13h5l-1 8 7-10h-5l1-8Z"/>'),
    women: svg('<circle cx="12" cy="8.5" r="4.5"/><path d="M12 13v8M9 18h6"/>'),
    skin: svg('<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="M10.6 10.6h.01M13.4 13.4h.01M10.6 13.4h.01M13.4 10.6h.01"/>'),
    vitamins: svg('<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="m9.5 9.5 5 5"/>'),
    fluids: svg('<path d="M8 3h8v9a4 4 0 0 1-8 0V3Z"/><path d="M8 8h8M12 16v5M10 21h4"/>'),
    vaccines: svg('<path d="m18 2 4 4M17 7l3-3M19 9 8.7 19.3a1 1 0 0 1-1.4 0l-2.6-2.6a1 1 0 0 1 0-1.4L15 5M9 11l4 4M5 19l-3 3M14 4l6 6"/>'),
    anaesthesia: svg('<path d="M6 10a6 6 0 0 1 12 0v2a6 6 0 0 1-12 0Z"/><path d="M9 11h6M3 9l3 1M21 9l-3 1"/>'),
    all: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18M8 8h.01M12 8h.01M8 16h.01M12 16h.01"/>')
  };
  const MED_FORM_ICONS = {
    tablet: svg('<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>'),
    capsule: svg('<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="m9.5 9.5 5 5"/>'),
    liquid: svg('<path d="M9 3h6v3l2 3v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9l2-3V3Z"/><path d="M7 13h10"/>'),
    injection: svg('<path d="m18 2 4 4M17 7l3-3M19 9 8.7 19.3a1 1 0 0 1-1.4 0l-2.6-2.6a1 1 0 0 1 0-1.4L15 5M5 19l-3 3M14 4l6 6"/>'),
    inhaled: svg('<path d="M9 3h5v6H9z"/><path d="M7 9h9l1 8a3 3 0 0 1-3 3h-4l-3-3V9Z"/><path d="M17 15h4"/>'),
    drops: svg('<path d="M12 4s5 5.4 5 9a5 5 0 0 1-10 0c0-3.6 5-9 5-9Z"/>'),
    topical: svg('<path d="M6 21h12M8 21l1-12h6l1 12M10 9V5h4v4M10 3h4"/>'),
    rectal: svg('<path d="M12 3c3 0 5 4 5 9v6a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3v-6c0-5 2-9 5-9Z"/>'),
    kit: svg('<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M9 6V4h6v2M12 10v6M9 13h6"/>')
  };
  const medGroup_ = id => MED_GROUPS.find(g => g.id === id);
  const medHue = m => MED_HUE[medGroup_(m.groups?.[0])?.color] ?? 178;
  const med = id => MEDS.find(m => m.id === id);
  const medList = (value) => { const v = l(value); return Array.isArray(v) ? v.filter(Boolean) : []; };
  const medNames = m => [l(m.name), ...(m.aka || []), ...(m.brands || [])];
  function medRank(m, q){
    if(!q) return 0;
    const name = String(l(m.name)).toLowerCase();
    const other = [m.name?.en, m.name?.de, ...(m.aka || []), ...(m.brands || [])].map(x => String(x || '').toLowerCase());
    const words = s => s.split(/[\s/(),.+–-]+/);
    if(name === q || other.includes(q)) return -1;
    if(name.startsWith(q)) return 0;
    if(other.some(n => n.startsWith(q))) return 1;
    if(words(name).some(w => w.startsWith(q)) || other.some(n => words(n).some(w => w.startsWith(q)))) return 2;
    if(name.includes(q) || other.some(n => n.includes(q))) return 3;
    const text = [l(m.class), l(m.summary), ...medList(m.uses)].join(' ').toLowerCase();
    if(text.includes(q)) return 4;
    return [...medList(m.common), ...medList(m.serious)].join(' ').toLowerCase().includes(q) ? 5 : 9;
  }
  function medFiltered(){
    const q = medQuery.trim().toLowerCase();
    return MEDS.map(m => [medRank(m, q), m])
      .filter(([r, m]) => r < 9 && (medGroup === 'all' || m.groups?.includes(medGroup)) && (medForm === 'all' || m.formKinds?.includes(medForm)) && (!medEssential || m.essential))
      .sort((a, b) => a[0] - b[0] || String(l(a[1].name)).localeCompare(String(l(b[1].name)), currentLang))
      .map(([, m]) => m);
  }
  // A shelf card says only what tells medicines apart: name, what it is, other names, forms and the WHO mark.
  // Everything else is in the popup.
  function medCard(m){
    const also = [...(m.aka || []), ...(m.brands || [])].slice(0, 3).join(' · ');
    const forms = (m.formKinds || []).slice(0, 3).map(k => mt('form_' + k)).join(' · ');
    return `<button type="button" class="mdl-card mdl-card-v3" data-open-med="${safe(m.id)}" aria-haspopup="dialog">
      <strong class="mdl-card-name">${safe(l(m.name))}</strong>
      <span class="mdl-card-class">${safe(l(m.class))}</span>
      ${also ? `<span class="mdl-card-also">${safe(also)}</span>` : ''}
      <span class="mdl-card-foot"><span>${safe(forms)}</span>${m.essential ? `<span class="mdl-card-who" title="${safe(mt('whoTitle'))}">WHO</span>` : ''}</span>
    </button>`;
  }
  function renderMedToolbar(){
    const groups = qs('#medGroups');
    if(!groups) return;
    const count = id => id === 'all' ? MEDS.length : MEDS.filter(m => m.groups?.includes(id)).length;
    groups.innerHTML = [{id: 'all', title: {en: mt('all'), de: mt('all')}}, ...MED_GROUPS].filter(g => count(g.id)).map(g => `
      <button type="button" class="mdl-aisle${g.id === medGroup ? ' active' : ''}" data-med-group="${safe(g.id)}" aria-pressed="${g.id === medGroup}" style="--mdl-h:${MED_HUE[g.color] ?? 178}">
        <span class="mdl-aisle-icon">${MED_GROUP_ICONS[g.id] || MED_GROUP_ICONS.all}</span><span class="mdl-aisle-name">${safe(l(g.title))}</span><span class="mdl-aisle-count">${count(g.id)}</span>
      </button>`).join('');
    const kinds = [...new Set(MEDS.flatMap(m => m.formKinds || []))];
    const form = qs('#medForm');
    form.innerHTML = `<option value="all">${safe(mt('allForms'))}</option>` + Object.keys(MED_FORM_ICONS).filter(k => kinds.includes(k)).map(k => `<option value="${k}"${k === medForm ? ' selected' : ''}>${safe(mt('form_' + k))}</option>`).join('');
    qs('#medSearch').placeholder = mt('search');
    qs('#medClearSearch')?.setAttribute('aria-label', currentLang === 'de' ? 'Suche leeren' : 'Clear search');
    qs('#medEssentialLabel').textContent = mt('essential');
    qs('#medEssential').checked = medEssential;
  }
  function renderMedShelf(){
    const root = qs('#medShelf');
    if(!root) return;
    if(!MEDS.length){
      root.innerHTML = `<div class="med20-empty-state mdl-empty"><p>${safe(mt('empty'))}</p><a class="med20-button" href="/transfer/?tab=packs">${safe(mt('openPacks'))}</a></div>`;
      qs('#medCount').textContent = '';
      return;
    }
    const list = medFiltered();
    qs('#medCount').textContent = list.length === 1 ? mt('count1') : mt('countN', {n: list.length});
    if(!list.length){ root.innerHTML = `<div class="med20-empty-state">${safe(mt('none'))}</div>`; return; }
    const browsing = medGroup === 'all' && !medQuery.trim() && medForm === 'all' && !medEssential;
    if(browsing){
      // The whole shop: one shelf per aisle, the first few medicines each, "See all" opens the aisle.
      root.innerHTML = MED_GROUPS.map(g => {
        const items = list.filter(m => m.groups?.[0] === g.id);
        if(!items.length) return '';
        const all = list.filter(m => m.groups?.includes(g.id)).length;
        return `<section class="mdl-shelf" style="--mdl-h:${MED_HUE[g.color] ?? 178}">
          <header class="mdl-shelf-head"><span class="mdl-shelf-icon">${MED_GROUP_ICONS[g.id] || ''}</span><div><h3>${safe(l(g.title))}</h3><p>${safe(l(g.description))}</p></div>
          <button type="button" class="med20-button mdl-see-all" data-med-group="${safe(g.id)}">${safe(mt('seeAll', {n: all}))}</button></header>
          <div class="mdl-grid">${items.slice(0, 8).map(medCard).join('')}</div>
        </section>`;
      }).join('');
    } else {
      root.innerHTML = `<div class="mdl-grid">${list.map(medCard).join('')}</div>`;
    }
  }
  // Section icons in the medicine popup (each section: icon + title, then a list or chips).
  const MED_SEC_ICONS = {
    otherNames: svg('<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><path d="M7.5 7.5h.01"/>'),
    brands: svg('<path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="m3 8 9 5 9-5M12 13v8"/>'),
    uses: svg('<path d="M20 6 9 17l-5-5"/>'),
    forms: svg('<path d="M10.5 20.5 20.5 10.5a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>'),
    common: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
    serious: svg('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>'),
    cautions: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="M12 8v4M12 16h.01"/>'),
    pregBf: svg('<circle cx="12" cy="6" r="3"/><path d="M12 9c-3 0-5 2.5-5 5.5V17h3v4h4v-4h3v-2.5C17 11.5 15 9 12 9Z"/>'),
    dose: svg('<path d="M12 3v18M5 7h14M5 7l-3 7a4 4 0 0 0 6 0L5 7ZM19 7l-3 7a4 4 0 0 0 6 0l-3-7ZM8 21h8"/>'),
    tips: svg('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>'),
    more: svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
    sources: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>')
  };
  function medLevel(key, value){
    if(!value) return '';
    return `<div class="mdl-level" data-level="${safe(value.level)}"><span class="mdl-level-dot"></span><div><strong>${safe(mt(key))}</strong><span>${safe(l(value))}</span>${value.note ? `<small>${safe(l(value.note))}</small>` : ''}</div></div>`;
  }
  // BOTHY_MEDICAL_MEDICATIONS_POPUP_V1: a medicine opens in a popup over whatever the page shows, so the shelf (or
  // the dashboard, or the search) keeps its place. What matters in the field comes first – uses and forms, the usual
  // doses, when to get help and what to take care with – and the sources sit at the end in small print.
  function renderMedPage(){
    const dlg = qs('#medDialog'), root = qs('#medDialogContent');
    if(!dlg || !root) return;
    const m = openMedId && med(openMedId);
    if(!m){ root.innerHTML = ''; if(dlg.open) dlg.close(); return; }
    const chips = names => `<div class="mdd-chips">${names.map(n => `<span class="mdd-chip">${safe(n)}</span>`).join('')}</div>`;
    const p = m.protocol && protocol(m.protocol);
    const group = medGroup_(m.groups?.[0]);
    const sources = (m.sources || []).map(id => MED_SOURCES.find(s => s.id === id)).filter(Boolean);
    const related = MEDS.filter(x => x.id !== m.id && x.groups?.[0] === m.groups?.[0]).slice(0, 10);
    const names = [l(m.name) !== m.name?.en ? m.name?.en : m.name?.de, ...(m.aka || []), ...(m.brands || [])]
      .filter((x, i, a) => x && x !== l(m.name) && a.indexOf(x) === i);
    const sec = (key, body, cls = '') => body ? `<section class="mdd-sec ${cls}"><h3><span class="mdd-sec-icon">${MED_SEC_ICONS[key] || MED_SEC_ICONS.otherNames}</span>${safe(mt(key))}</h3>${body}</section>` : '';
    const list = items => items.length ? `<ul class="mdd-list">${items.map(x => `<li>${safe(x)}</li>`).join('')}</ul>` : '';
    const levels = medLevel('pregnancy', m.pregnancy) + medLevel('breastfeeding', m.breastfeeding);
    const doses = medList(m.dose);
    // Pairs share a row; one without its partner, and the rest, take the whole width.
    const pairs = [
      [sec('uses', list(medList(m.uses))), sec('forms', list(medList(m.forms)))],
      [doses.length ? sec('dose', list(doses) + `<p class="mdd-fine">${safe(mt('doseNote'))}</p>`, 'mdd-sec-dose') : ''],
      [sec('serious', list(medList(m.serious)), 'mdd-sec-serious'), sec('cautions', list(medList(m.cautions)), 'mdd-sec-caution')],
      [sec('common', list(medList(m.common))), levels ? sec('pregBf', `<div class="mdd-levels">${levels}</div>`) : ''],
      [sec('tips', list(medList(m.tips)))],
      [names.length ? sec('names', chips(names)) : ''],
      [related.length ? sec('more', `<div class="mdd-chips">${related.map(r => `<button type="button" class="mdd-chip mdd-chip-link" data-open-med="${safe(r.id)}">${safe(l(r.name))}</button>`).join('')}</div>`) : '']
    ];
    const cells = pairs.flatMap(([a, b]) => a && b ? [a, b] : [(a || b || '').replace('class="mdd-sec ', 'class="mdd-sec mdd-wide ')]).filter(Boolean);
    const sourceText = sources.map(s => `<span class="mdd-source"><b>${safe(l(s.title))}</b>${l(s.detail) ? ` – ${safe(l(s.detail))}` : ''}</span>`).join('');
    root.innerHTML = `
      <header class="mdd-head">
        <span class="mdd-icon" aria-hidden="true">${MED_GROUP_ICONS[m.groups?.[0]] || MED_GROUP_ICONS.all}</span>
        <div class="mdd-title">
          <h2 id="mddTitle">${safe(l(m.name))}</h2>
          <p>${safe(l(m.class))}${group ? ` <span class="mdd-aisle">· ${safe(l(group.title))}</span>` : ''}</p>
        </div>
        <button type="button" class="mdd-close" data-med-close aria-label="${safe(mt('close'))}" title="${safe(mt('close'))}">${svg('<path d="M18 6 6 18M6 6l12 12"/>')}</button>
      </header>
      <div class="mdd-scroll">
        ${l(m.summary) ? `<p class="mdd-summary">${safe(l(m.summary))}</p>` : ''}
        <div class="mdd-tags">
          ${m.essential ? `<span class="mdd-tag mdd-tag-who" title="${safe(mt('whoTitle'))}">${safe(mt('who'))}</span>` : ''}
          ${(m.formKinds || []).map(k => `<span class="mdd-tag">${MED_FORM_ICONS[k] || ''}${safe(mt('form_' + k))}</span>`).join('')}
          ${p ? `<button type="button" class="med20-button mdd-protocol" data-open-protocol="${safe(p.id)}" data-cd-icon="list">${safe(mt('protocol'))}</button>` : ''}
        </div>
        <div class="mdd-grid">${cells.join('')}</div>
        <footer class="mdd-foot">
          <p><b>${safe(mt('safety'))}.</b> ${safe(mt('safetyText'))}</p>
          ${sourceText ? `<p class="mdd-sources"><span class="mdd-sources-label">${safe(mt('sourcesTitle'))}:</span> ${sourceText}</p>` : ''}
        </footer>
      </div>`;
    root.querySelector('.mdd-scroll').scrollTop = 0;
    if(!dlg.open){ dlg.showModal(); root.querySelector('.mdd-close')?.focus({preventScroll: true}); }
  }
  // The shelf's sources: small print under the shelf, like a disclaimer.
  function renderMedSourcesNote(){
    const root = qs('#medSourcesNote');
    if(!root) return;
    if(!MED_SOURCES.length){ root.hidden = true; root.innerHTML = ''; return; }
    const item = s => `<span class="mdl-src" title="${safe(l(s.detail))}">${safe(l(s.title))}</span>`;
    const used = MED_SOURCES.filter(s => s.kind !== 'further');
    const further = MED_SOURCES.filter(s => s.kind === 'further');
    root.hidden = false;
    root.innerHTML = `<b>${safe(mt('safety'))}.</b> ${safe(mt('safetyText'))}<br>
      <b>${safe(mt('sourcesTitle'))}:</b> ${used.map(item).join(' · ')}${further.length ? `<br><b>${safe(mt('further'))}:</b> ${further.map(item).join(' · ')}` : ''}`;
  }
  function renderMedications(){
    if(!qs('#panel-medication')) return;
    const tabLabel = qs('#medical-tab-medication [data-ui="tabMedication"]');
    if(tabLabel) tabLabel.textContent = mt('tab');
    qsa('#panel-medication [data-med-ui]').forEach(el => { el.textContent = mt(el.dataset.medUi); });
    if(openMedId && !med(openMedId)) openMedId = null;
    renderMedToolbar(); renderMedShelf(); renderMedPage(); renderMedSourcesNote();
  }
  // #/medication opens the tab, #/medication/<id> a medicine in the popup. Closing it returns to the address the
  // page had before; Back in the browser closes it too.
  const hashMed = () => { const m = location.hash.match(/^#\/medication(?:\/([^/]+))?$/); return m ? {id: m[1] ? decodeURIComponent(m[1]) : null} : null; };
  let medReturnHash = '';
  function openMedication(id, {push = true} = {}){
    if(!med(id)) return;
    if(!openMedId) medReturnHash = hashMed()?.id ? '#/medication' : location.hash;
    const switching = Boolean(openMedId);
    window.BothyActivity?.visit('/medical/#/medication/'+encodeURIComponent(id),l(med(id).name));
    openMedId = id;
    const target = `#/medication/${encodeURIComponent(id)}`;
    // Moving to a related medicine replaces the address, so one Back still closes the popup.
    if(push && location.hash !== target) history[switching ? 'replaceState' : 'pushState'](null, '', location.pathname + location.search + target);
    renderMedPage();
  }
  function closeMedication({fromHash = false} = {}){
    if(!openMedId) return;
    openMedId = null;
    if(!fromHash && hashMed()?.id) history.replaceState(null, '', location.pathname + location.search + medReturnHash);
    renderMedPage();
  }
  function bindMedications(){
    const panel = qs('#panel-medication'), dlg = qs('#medDialog');
    if(!panel) return;
    document.addEventListener('click', event => {
      const open = event.target.closest('[data-open-med]');
      if(open){ event.preventDefault(); const results = qs('#searchResults'); if(results) results.hidden = true; openMedication(open.dataset.openMed); return; }
      const group = event.target.closest('[data-med-group]');
      if(group){
        medGroup = group.dataset.medGroup;
        renderMedToolbar(); renderMedShelf();
        if(group.classList.contains('mdl-see-all')) qs('#medGroups')?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
      }
    });
    if(dlg){
      dlg.addEventListener('click', event => {
        // The close button, or a tap on the dimmed page around the popup.
        if(event.target.closest('[data-med-close]') || event.target === dlg){ event.preventDefault(); closeMedication(); return; }
        // A protocol opens on the page: the popup makes way first.
        if(event.target.closest('[data-open-protocol]')) closeMedication();
      });
      dlg.addEventListener('close', () => { if(openMedId) closeMedication(); });
    }
    qs('#medSearch').addEventListener('input', event => { medQuery = event.target.value; renderMedShelf(); });
    qs('#medSearch').addEventListener('keydown', event => { if(event.key === 'Escape'){ event.target.value = ''; medQuery = ''; renderMedShelf(); } });
    qs('#medClearSearch')?.addEventListener('click', () => { qs('#medSearch').value = ''; medQuery = ''; renderMedShelf(); qs('#medSearch').focus(); });
    qs('#medForm').addEventListener('change', event => { medForm = event.target.value; renderMedShelf(); });
    qs('#medEssential').addEventListener('change', event => { medEssential = event.target.checked; renderMedShelf(); });
    const fromHash = () => {
      const h = hashMed();
      if(h?.id && med(h.id)){
        // An address opened directly (or a bookmark) shows the shelf behind the popup.
        if(!openMedId && qs('#panel-medication')?.hidden) window.bothyMedicalActivateTab?.('medication');
        if(h.id !== openMedId) openMedication(h.id, {push: false});
      }
      else if(h){ if(openMedId) closeMedication({fromHash: true}); window.bothyMedicalActivateTab?.('medication'); }
      else if(openMedId) closeMedication({fromHash: true});
    };
    window.addEventListener('popstate', fromHash);
    window.addEventListener('hashchange', fromHash);
    // The tab row starts after this script (DOMContentLoaded): open an address like /medical/#/medication/paracetamol then.
    if(hashMed()){
      if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(fromHash, 0), {once: true});
      else setTimeout(fromHash, 0);
    }
  }
  // Medicines in the page's own search, below protocols and documents.
  function medSearchRows(query){
    const q = query.trim().toLowerCase();
    if(!q || !MEDS.length) return [];
    return MEDS.map(m => [medRank(m, q), m]).filter(([r]) => r < 4).sort((a, b) => a[0] - b[0]).slice(0, 6)
      .map(([, m]) => `<button type="button" class="med20-search-result" data-rf-no-icons data-open-med="${safe(m.id)}"><span class="med20-search-result-icon mdl-search-icon" style="--mdl-h:${medHue(m)}">${MED_GROUP_ICONS[m.groups?.[0]] || ''}</span><span><strong>${safe(l(m.name))}</strong><small>${safe([...(m.aka || []), ...(m.brands || [])].slice(0, 3).join(' · ') || l(m.class))}</small></span><span class="med20-search-result-kind">${safe(mt('medicine'))}</span></button>`);
  }
  // BOTHY_MEDICAL_MEDICATIONS_V1_END

  window.bothySetLanguage = code => setLanguage(code,true);
  window.BothyMedical = {fetchContent, applyContent, openProtocol, closeProtocol: () => closeProtocol(),
    get protocols(){ return PROTOCOLS; }, get openId(){ return openProtocolId; }, get lang(){ return currentLang; },
    openMedication, get medications(){ return MEDS; },
    modulesOf: protocolModules, rerender: renderAll, icons: Object.keys(MEDICAL_ICONS), iconSvg, moduleLook: MODULE_LOOK};
  window.bothyMedicalOpenProtocol = openProtocol;

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
