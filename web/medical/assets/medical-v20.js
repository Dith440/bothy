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
  let bodyView = 'front';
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
      tabDashboard: 'Dashboard', tabBody: 'Body map', tabProtocols: 'Protocols', tabVisuals: 'Visuals', tabLibrary: 'Library',
      primarySurveyKicker: 'FIRST MINUTES', primarySurveyTitle: 'Primary survey (cABCDE)', showCabcde: 'Show cABCDE graphic',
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
      visualCopy: 'Low-resolution previews stay light on the Pi. Open a graphic for a larger offline view and the original PDF page.',
      libraryKicker: 'ORIGINAL DOCUMENTS', libraryTitle: 'Offline guideline library',
      libraryCopy: 'The source documents are installed under /medical/docs. Status badges distinguish current material from review-due, archived and manufacturer material.',
      librarySearch: 'Filter library...', archiveTitle: 'Source-age warning',
      archiveText: 'Older or expired documents remain available for historical reference only and are clearly marked. Prefer the newest authorised local protocol when sources conflict.',
      footerLeft: 'BOTHY MEDICAL · OFFLINE REFERENCE', footerRight: 'No cloud services · No external assets · Original sources included',
      openSourcePdf: 'Open source PDF', open: 'Open', view: 'View', page: 'Page', pages: 'pages', source: 'Source',
      redFlags: 'Red flags', immediatePriorities: 'Immediate priorities', cautions: 'Cautions / do not', sources: 'Original sources',
      relatedVisuals: 'Related visuals', disclaimer: 'Educational field reference only. It does not replace emergency services, local medical direction, formal training or individual clinical judgement.',
      categoryAll: 'All', categorySurvey: 'Primary survey', categoryAirway: 'Airway / breathing', categoryTrauma: 'Trauma',
      categoryMedical: 'Medical', categoryObstetric: 'Pregnancy / birth', categorySkills: 'Skills',
      noProtocols: 'No protocols match the current filter.', noProtocolsYet: 'No protocols yet. Medical starts empty: copy a medical pack into knowledge/packs in your content folder, using Files or a USB stick.', noVisualsYet: 'No figures yet. They come with a medical pack.', noDocsYet: 'No guideline documents yet. They come with a medical pack.', figureMissing: 'Figure not added yet. Add your copy of the guideline to show it here.', noSearchResults: 'No matching protocols or documents.',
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
      tabDashboard: 'Dashboard', tabBody: 'Körperkarte', tabProtocols: 'Protokolle', tabVisuals: 'Grafiken', tabLibrary: 'Bibliothek',
      primarySurveyKicker: 'ERSTE MINUTEN', primarySurveyTitle: 'Ersteinschätzung (cABCDE)', showCabcde: 'cABCDE-Grafik anzeigen',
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
      visualCopy: 'Kleine Vorschaubilder entlasten den Pi. Eine Grafik öffnen für die größere Offline-Ansicht und die Original-PDF-Seite.',
      libraryKicker: 'ORIGINALDOKUMENTE', libraryTitle: 'Offline-Leitlinienbibliothek',
      libraryCopy: 'Die Quelldokumente werden unter /medical/docs installiert. Status-Badges unterscheiden aktuelle, prüffällige, archivierte und Herstellerunterlagen.',
      librarySearch: 'Bibliothek filtern...', archiveTitle: 'Hinweis zum Quellenalter',
      archiveText: 'Ältere oder abgelaufene Dokumente bleiben nur als historische Referenz verfügbar und sind deutlich markiert. Bei Widersprüchen gilt das neueste autorisierte lokale Protokoll.',
      footerLeft: 'BOTHY MEDICAL · OFFLINE-REFERENZ', footerRight: 'Keine Cloud · Keine externen Assets · Originalquellen enthalten',
      openSourcePdf: 'Quell-PDF öffnen', open: 'Öffnen', view: 'Anzeigen', page: 'Seite', pages: 'Seiten', source: 'Quelle',
      redFlags: 'Warnzeichen', immediatePriorities: 'Sofortige Prioritäten', cautions: 'Vorsicht / vermeiden', sources: 'Originalquellen',
      relatedVisuals: 'Passende Grafiken', disclaimer: 'Nur Ausbildungs- und Feldreferenz. Kein Ersatz für Rettungsdienst, lokale ärztliche Vorgaben, formale Schulung oder individuelle fachliche Entscheidung.',
      categoryAll: 'Alle', categorySurvey: 'Ersteinschätzung', categoryAirway: 'Atemweg / Atmung', categoryTrauma: 'Trauma',
      categoryMedical: 'Medizinisch', categoryObstetric: 'Schwangerschaft / Geburt', categorySkills: 'Maßnahmen',
      noProtocols: 'Keine Protokolle passen zum aktuellen Filter.', noProtocolsYet: 'Noch keine Protokolle. Medizin startet leer: Kopiere ein Medizin-Paket über Dateien oder einen USB-Stick nach knowledge/packs in deinem Inhaltsordner.', noVisualsYet: 'Noch keine Abbildungen. Sie kommen mit einem Medizin-Paket.', noDocsYet: 'Noch keine Leitlinien. Sie kommen mit einem Medizin-Paket.', figureMissing: 'Abbildung noch nicht hinzugefügt. Füge deine Leitlinie hinzu, um sie hier zu zeigen.', noSearchResults: 'Keine passenden Protokolle oder Dokumente.',
      searchProtocol: 'Protokoll', searchDocument: 'Dokument', selectedRegion: 'Ausgewählte Region', relatedTopics: 'Passende Themen',
      statusCurrent: 'Aktuell', statusReview: 'Prüfung fällig', statusArchived: 'Archiv', statusManufacturer: 'Hersteller',
      professional: 'Professionell', emergency: 'Notfall', priority: 'Priorität', reference: 'Referenz',
      languageOriginal: 'Original: Deutsch', close: 'Schließen', regionNoTopics: 'Keine verknüpften Themen.',
      activeSourceNote: 'Der Quellenstatus bezieht sich auf die mitgelieferten Kopien und ist keine Online-Gültigkeitsprüfung.'
    }
  };

  // Protocols, guideline documents and figures come from the device's medical packs (docs/knowledge-packs.md),
  // compiled into /medical/data/content.js. A fresh install has none yet.
  const MEDICAL_CONTENT = window.BOTHY_MEDICAL_CONTENT || {};
  const DOCS = MEDICAL_CONTENT.docs || [];
  const VISUALS = MEDICAL_CONTENT.visuals || [];
  const PROTOCOLS = MEDICAL_CONTENT.protocols || [];

  const CABCD = [
    {letter:'c', title:{en:'Catastrophic bleeding',de:'Kritische Blutung'}, desc:{en:'Stop life-threatening external bleeding first.',de:'Lebensbedrohliche äußere Blutung zuerst stoppen.'}, protocol:'bleeding'},
    {letter:'A', title:{en:'Airway',de:'Atemweg'}, desc:{en:'Open, assess and protect the airway.',de:'Atemweg öffnen, beurteilen und schützen.'}, protocol:'airway'},
    {letter:'B', title:{en:'Breathing',de:'Atmung'}, desc:{en:'Assess ventilation, oxygenation and chest threats.',de:'Ventilation, Oxygenierung und Thoraxgefahren beurteilen.'}, protocol:'asthma'},
    {letter:'C', title:{en:'Circulation',de:'Kreislauf'}, desc:{en:'Perfusion, bleeding and shock.',de:'Perfusion, Blutung und Schock.'}, protocol:'shock'},
    {letter:'D', title:{en:'Disability',de:'Neurologie'}, desc:{en:'Consciousness and neurological change.',de:'Bewusstsein und neurologische Veränderung.'}, protocol:'cabcde'},
    {letter:'E', title:{en:'Exposure',de:'Untersuchung'}, desc:{en:'Expose as needed, protect from cold, reassess.',de:'Nur soweit nötig untersuchen, wärmen, reevaluieren.'}, protocol:'trauma'}
  ];

  const REGIONS = [
    {id:'whole', symbol:'ALL', label:{en:'Whole body',de:'Ganzer Körper'}, summary:{en:'Collapse, shock, infection, cardiac arrest or major trauma.',de:'Kollaps, Schock, Infektion, Kreislaufstillstand oder schweres Trauma.'}, protocols:['cabcde','cpr','shock','sepsis','trauma']},
    {id:'headneck', symbol:'A', label:{en:'Head / neck / airway',de:'Kopf / Hals / Atemweg'}, summary:{en:'Airway obstruction, swelling, difficult airway and trauma.',de:'Atemwegsverlegung, Schwellung, schwieriger Atemweg und Trauma.'}, protocols:['anaphylaxis','airway','trauma']},
    {id:'chest', symbol:'B', label:{en:'Chest / breathing',de:'Brust / Atmung'}, summary:{en:'Cardiac arrest, acute asthma, anaphylaxis and chest trauma.',de:'Kreislaufstillstand, akutes Asthma, Anaphylaxie und Thoraxtrauma.'}, protocols:['cpr','asthma','anaphylaxis','trauma']},
    {id:'abdomen', symbol:'C', label:{en:'Abdomen / circulation',de:'Bauch / Kreislauf'}, summary:{en:'Shock, sepsis and occult trauma-related bleeding.',de:'Schock, Sepsis und verdeckte traumatische Blutung.'}, protocols:['shock','sepsis','trauma']},
    {id:'pelvis', symbol:'OB', label:{en:'Pelvis / pregnancy',de:'Becken / Schwangerschaft'}, summary:{en:'Pregnancy emergencies, unplanned birth and pelvic trauma.',de:'Schwangerschaftsnotfälle, ungeplante Geburt und Beckentrauma.'}, protocols:['pregnancy','childbirth','trauma']},
    {id:'arms', symbol:'UL', label:{en:'Arms / hands',de:'Arme / Hände'}, summary:{en:'Bleeding, burns, trauma and selected IO access sites.',de:'Blutung, Verbrennung, Trauma und ausgewählte IO-Punktionsorte.'}, protocols:['bleeding','burns','trauma','io']},
    {id:'legs', symbol:'LL', label:{en:'Legs / feet',de:'Beine / Füße'}, summary:{en:'Bleeding, major limb trauma and IO access considerations.',de:'Blutung, schwere Extremitätenverletzung und IO-Zugangsüberlegungen.'}, protocols:['bleeding','trauma','io']},
    {id:'skin', symbol:'SK', label:{en:'Skin / burns',de:'Haut / Verbrennung'}, summary:{en:'Thermal injury, allergic skin signs and burn-area assessment.',de:'Thermische Verletzung, allergische Hautzeichen und Flächenschätzung.'}, protocols:['burns','anaphylaxis']},
    {id:'back', symbol:'SP', label:{en:'Back / spine',de:'Rücken / Wirbelsäule'}, summary:{en:'Major trauma, spinal precautions and repeated primary survey.',de:'Schweres Trauma, Wirbelsäulenschutz und wiederholte Ersteinschätzung.'}, protocols:['trauma','cabcde']}
  ];

  // BOTHY_MEDICAL_BODY_ZONES_V1_PATHS_BEGIN
  const HOTSPOT_PATHS = {
    front: {
      "chest": "M197 184 L201 286 L186 336 L190 359 L339 359 L352 304 L356 306 L369 359 L380 359 L359 286 L362 192 L339 186 L336 210 L315 226 L245 226 L224 210 L219 175Z",
      "abdomen": "M190 360 L195 504 L358 504 L354 463 L342 416 L339 360Z",
      "pelvis": "M171 505 L170 539 L175 584 L255 584 L262 515 L267 516 L273 584 L354 583 L358 505Z",
      "arms": "M196 184 L164 193 L152 200 L142 211 L135 227 L132 242 L133 272 L125 305 L122 341 L106 384 L101 435 L93 475 L72 496 L55 523 L56 527 L61 527 L75 513 L78 514 L71 565 L77 565 L85 536 L88 535 L85 567 L87 573 L93 571 L97 547 L100 548 L99 568 L103 570 L106 567 L111 532 L114 533 L115 557 L119 559 L121 556 L125 474 L155 401 L160 380 L162 351 L174 306 L179 307 L185 336 L199 290ZM364 193 L360 286 L385 372 L411 495 L430 559 L429 547 L432 546 L436 570 L441 574 L444 571 L441 534 L444 535 L452 564 L457 566 L459 563 L451 514 L454 513 L468 527 L474 527 L475 524 L456 494 L438 478 L430 443 L424 383 L408 341 L406 311 L398 280 L396 231 L384 206Z",
      "legs": "M255 585 L175 585 L184 632 L186 681 L179 718 L179 745 L195 826 L197 855 L194 881 L176 911 L169 931 L185 943 L189 942 L193 946 L201 943 L206 948 L215 947 L224 928 L225 906 L231 893 L228 825 L240 753 L237 689ZM274 585 L290 688 L287 753 L299 828 L296 882 L309 943 L314 948 L321 948 L325 944 L333 946 L343 942 L357 931 L354 918 L332 879 L330 859 L332 825 L348 745 L348 716 L341 671 L343 636 L353 585Z",
      "headneck": "M238 32 L225 48 L222 58 L222 82 L217 85 L220 106 L229 114 L235 133 L234 161 L220 174 L225 210 L245 225 L315 225 L335 210 L338 186 L304 172 L294 159 L294 131 L300 114 L307 109 L312 93 L311 84 L306 82 L305 51 L299 40 L281 27 L255 25Z"
    },
    back: {
      "chest": "M219 175 L197 184 L201 286 L186 336 L190 359 L243 359 L243 224 L224 210ZM339 186 L336 210 L317 225 L317 359 L340 358 L352 304 L356 306 L369 359 L380 359 L359 286 L363 192Z",
      "abdomen": "M190 360 L195 504 L243 504 L243 360ZM317 360 L317 504 L358 504 L354 463 L342 415 L339 360Z",
      "pelvis": "M171 505 L170 539 L175 584 L255 584 L257 567 L243 521 L243 505ZM358 505 L317 505 L317 521 L302 573 L272 575 L273 584 L353 584 L358 543Z",
      "arms": "M196 184 L164 193 L152 200 L142 211 L135 227 L132 242 L132 280 L125 305 L122 341 L106 384 L101 436 L93 475 L72 496 L55 523 L56 527 L61 527 L75 513 L78 514 L71 565 L77 565 L85 536 L88 535 L85 567 L87 573 L93 571 L97 547 L100 548 L99 568 L105 568 L111 532 L114 533 L115 557 L119 559 L121 556 L125 474 L155 401 L160 381 L162 351 L174 306 L179 307 L185 336 L199 290ZM364 193 L360 286 L385 372 L411 495 L430 559 L429 547 L432 546 L436 570 L441 574 L444 571 L441 534 L444 535 L452 564 L457 566 L459 563 L451 514 L454 513 L466 526 L474 527 L475 524 L456 494 L438 478 L431 450 L424 383 L408 341 L406 311 L398 280 L396 231 L384 206Z",
      "legs": "M255 585 L175 585 L185 638 L186 681 L179 718 L179 745 L195 826 L197 855 L194 881 L175 913 L169 931 L182 942 L189 942 L193 946 L201 943 L206 948 L213 948 L219 941 L225 923 L225 906 L231 893 L228 825 L240 753 L237 689ZM274 585 L290 688 L287 753 L299 828 L296 882 L309 943 L314 948 L321 948 L325 944 L333 946 L343 942 L357 931 L354 918 L332 879 L330 859 L332 824 L348 745 L348 716 L341 671 L343 636 L353 585Z",
      "headneck": "M238 32 L225 48 L222 58 L222 82 L217 85 L220 106 L229 114 L235 133 L234 161 L220 174 L225 210 L245 225 L315 225 L335 210 L338 186 L304 172 L294 159 L294 131 L300 114 L308 107 L312 92 L311 84 L306 82 L305 51 L299 40 L281 27 L255 25Z",
      "back": "M244 185 L244 521 L258 568 L261 516 L266 515 L272 574 L300 574 L316 521 L316 185Z"
    }
  };
  // BOTHY_MEDICAL_BODY_ZONES_V1_PATHS_END
  const CATEGORY_LABELS = {
    all:'categoryAll', survey:'categorySurvey', airway:'categoryAirway', trauma:'categoryTrauma',
    medical:'categoryMedical', obstetric:'categoryObstetric', skills:'categorySkills'
  };

  function ui(key){ return UI[currentLang]?.[key] ?? UI.en[key] ?? key; }
  function l(value){ return value?.[currentLang] ?? value?.en ?? value ?? ''; }
  function doc(id){ return DOCS.find(item => item.id === id); }
  function visual(id){ return VISUALS.find(item => item.id === id); }
  function protocol(id){ return PROTOCOLS.find(item => item.id === id); }
  function region(id){ return REGIONS.find(item => item.id === id); }
  function docUrl(id, page){ const d = doc(id); return d ? `docs/${d.file}${page ? `#page=${page}` : ''}` : '#'; }
  function statusLabel(status){ return ui(`status${status.charAt(0).toUpperCase()}${status.slice(1)}`); }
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
      <button type="button" class="med20-protocol-card" data-open-protocol="${p.id}" data-severity="${p.severity}">
        <span class="med20-card-top">
          <span class="med20-card-icon">${safe(p.icon)}</span>
          <span class="med20-card-status">${safe(protocolStatus(p))}</span>
        </span>
        <h3>${safe(l(p.title))}</h3>
        <p>${safe(l(p.summary))}</p>
        <span class="med20-card-footer"><span>${safe(ui('source'))}: ${p.sources.length}</span><span>${safe(ui('open'))} →</span></span>
      </button>`;
  }

  // Medical starts empty: say so where protocols, figures or documents would appear.
  function emptyNote(key){ return `<div class="med20-empty-state">${safe(ui(key))}</div>`; }

  function renderDashboard(){
    const priorityIds = ['cpr','bleeding','anaphylaxis','asthma','sepsis','burns','trauma','childbirth'];
    const proIds = ['airway','io','pregnancy'];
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
    const order = ['all','survey','airway','medical','trauma','obstetric','skills'];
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
    qs('#visualGrid').innerHTML = VISUALS.map((v,index) => {
      const d = doc(v.doc);
      return `<button type="button" class="med20-visual-card" data-open-visual="${v.id}">
        <span class="med20-visual-thumb" data-missing="${safe(ui('figureMissing'))}"><img src="${v.thumb}" loading="lazy" decoding="async" alt="${safe(l(v.title))}" onerror="this.parentNode.classList.add('is-missing');this.remove()"></span>
        <h3>${safe(l(v.title))}</h3>
        <p>${safe(l(v.desc))}</p>
        <span class="med20-card-footer"><span>${safe(d?.code || '')} · ${safe(ui('page'))} ${v.page}</span><span>${safe(ui('view'))} →</span></span>
      </button>`;
    }).join('');
  }

  function renderLibrary(){
    const query = (qs('#librarySearch')?.value || '').trim().toLowerCase();
    const list = DOCS.filter(d => !query || docText(d).includes(query));
    if(!DOCS.length){ qs('#libraryGrid').innerHTML = emptyNote('noDocsYet'); return; }
    qs('#libraryGrid').innerHTML = list.map(d => `
      <a class="med20-doc-card" href="${docUrl(d.id)}" target="_blank" rel="noreferrer">
        <span class="med20-doc-top"><span class="med20-doc-code">${safe(d.code)}</span><span class="med20-doc-status ${d.status}">${safe(statusLabel(d.status))}</span></span>
        <h3>${safe(l(d.title))}</h3>
        <p>${safe(l(d.summary))}</p>
        <span class="med20-doc-meta"><span>${safe(d.year)}</span><span>${safe(d.level)}</span><span>${d.pages} ${safe(ui('pages'))}</span><span>${safe(ui('languageOriginal'))}</span></span>
      </a>`).join('');
  }

  function renderRegions(){
    qs('#regionList').innerHTML = REGIONS.map(r => `
      <button type="button" data-case-side-item="1" aria-pressed="${r.id===currentRegion}" class="med20-region-button ${r.id===currentRegion?'active':''}" data-region="${r.id}">
        <span data-cds-leading="1" class="med20-region-symbol">${safe(r.symbol)}</span>
        <span data-cds-label="1">${safe(l(r.label))}</span>
        <span data-cds-meta="1" class="med20-region-count">${r.protocols.length}</span>
      </button>`).join('');
  }

  // BOTHY_MEDICAL_BODY_ZONES_V1_RENDER_BEGIN
  function renderHotspots(){
    const root = qs('#hotspotLayer');
    if(!root) return;
    const paths = HOTSPOT_PATHS[bodyView] || {};
    const markup = Object.entries(paths).map(([id,path]) => {
      const r = region(id);
      const label = safe(l(r?.label));
      const active = id === currentRegion;
      return `<path class="med20-hotspot-path ${active?'active':''}" data-region="${id}" d="${path}" role="button" tabindex="0" focusable="true" aria-label="${label}" aria-pressed="${active?'true':'false'}"><title>${label}</title></path>`;
    }).join('');
    root.innerHTML = `<svg class="med20-hotspot-svg" viewBox="0 0 560 976" preserveAspectRatio="xMidYMid meet" aria-label="Interactive body regions">${markup}</svg>`;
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
        ${links.length ? links.map(p => `<button type="button" class="med20-region-link" data-open-protocol="${p.id}">
          <span class="med20-card-icon">${safe(p.icon)}</span><span><strong>${safe(l(p.title))}</strong><small>${safe(l(p.summary))}</small></span><span>→</span>
        </button>`).join('') : `<div class="med20-mini-note">${safe(ui('regionNoTopics'))}</div>`}
      </div>`;
  }

  function setRegion(id){
    if(!region(id)) return;
    currentRegion = id;
    renderRegions(); renderHotspots(); renderRegionDetail();
  }

  function setBodyView(view){
    bodyView = view === 'back' ? 'back' : 'front';
    qs('#humanImage').src = bodyView === 'back' ? 'assets/human-back-v14.webp' : 'assets/human-front-v14.webp';
    qs('#frontView').classList.toggle('active', bodyView === 'front');
    qs('#backView').classList.toggle('active', bodyView === 'back');
    qs('#bodyViewLabel').textContent = bodyView === 'back' ? ui('backView') : ui('frontView');
    renderHotspots();
  }

  function sourceLinks(p){
    return p.sources.map(([docId,page]) => {
      const d = doc(docId);
      if(!d) return '';
      return `<a class="med20-source-link" href="${docUrl(docId,page)}" target="_blank" rel="noreferrer">
        <span>${safe(d.code)}</span><span><strong>${safe(l(d.title))}</strong><small>${safe(ui('page'))} ${page} · ${safe(statusLabel(d.status))}</small></span><span>↗</span>
      </a>`;
    }).join('');
  }

  function relatedVisuals(p){
    return p.visuals.map(id => visual(id)).filter(Boolean).map(v => `
      <button type="button" class="med20-related-visual" data-open-visual="${v.id}">
        <span>IMG</span><span><strong>${safe(l(v.title))}</strong><small>${safe(doc(v.doc)?.code || '')} · ${safe(ui('page'))} ${v.page}</small></span><span>→</span>
      </button>`).join('');
  }

  function openProtocol(id){
    const p = protocol(id); if(!p) return;
    const modal = qs('#protocolModal');
    qs('#protocolModalContent').innerHTML = `
      <div class="med20-modal-title-row">
        <div><p class="med20-kicker">${safe(ui(CATEGORY_LABELS[p.category] || 'categoryAll'))}</p><h2 id="protocolModalTitle">${safe(l(p.title))}</h2><p>${safe(l(p.summary))}</p></div>
        <span class="med20-modal-status">${safe(protocolStatus(p))}</span>
      </div>
      <div class="med20-modal-grid">
        <section class="med20-modal-section"><h3>${safe(ui('redFlags'))}</h3><ul>${l(p.red).map(item=>`<li>${safe(item)}</li>`).join('')}</ul></section>
        <section class="med20-modal-section"><h3>${safe(ui('immediatePriorities'))}</h3><ol>${l(p.steps).map(item=>`<li>${safe(item)}</li>`).join('')}</ol></section>
        <section class="med20-modal-section caution"><h3>${safe(ui('cautions'))}</h3><ul>${l(p.avoid).map(item=>`<li>${safe(item)}</li>`).join('')}</ul></section>
        <section class="med20-modal-section"><h3>${safe(ui('activeSourceNote'))}</h3><p style="margin:0;color:var(--med20-muted);line-height:1.45">${safe(ui('disclaimer'))}</p></section>
      </div>
      <div class="med20-modal-resources">
        <section><p class="med20-kicker">${safe(ui('sources'))}</p><div class="med20-source-list">${sourceLinks(p)}</div></section>
        <section><p class="med20-kicker">${safe(ui('relatedVisuals'))}</p><div class="med20-related-visuals">${relatedVisuals(p)}</div></section>
      </div>
      <div class="med20-modal-disclaimer">${safe(ui('disclaimer'))}</div>`;
    showModal(modal);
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
    qs('#visualModalMeta').textContent = `${d?.code || ''} · ${ui('page')} ${v.page} · ${d ? statusLabel(d.status) : ''}`;
    const img = qs('#visualModalImage');
    img.alt = l(v.title);
    img.src = v.image;
    const link = qs('#visualPdfLink');
    link.href = docUrl(v.doc,v.page);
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
    const ps = PROTOCOLS.filter(p => protocolText(p).includes(query)).slice(0,6);
    const ds = DOCS.filter(d => docText(d).includes(query)).slice(0,5);
    const rows = [
      ...ps.map(p => `<button type="button" class="med20-search-result" data-open-protocol="${p.id}"><span class="med20-search-result-icon">${safe(p.icon)}</span><span><strong>${safe(l(p.title))}</strong><small>${safe(l(p.summary))}</small></span><span class="med20-search-result-kind">${safe(ui('searchProtocol'))}</span></button>`),
      ...ds.map(d => `<a class="med20-search-result" href="${docUrl(d.id)}" target="_blank" rel="noreferrer"><span class="med20-search-result-icon">${safe(d.code)}</span><span><strong>${safe(l(d.title))}</strong><small>${safe(l(d.summary))}</small></span><span class="med20-search-result-kind">${safe(ui('searchDocument'))}</span></a>`)
    ];
    root.innerHTML = rows.length ? rows.join('') : `<div class="med20-mini-note">${safe(ui('noSearchResults'))}</div>`;
    root.hidden = false;
    renderProtocols();
  }

  function setLanguage(code, persist = true){
    currentLang = code === 'de' ? 'de' : 'en';
    if(persist) persistLanguage(currentLang);
    applyStaticTranslations();
    renderCabcde(); renderDashboard(); renderFilters(); renderProtocols(); renderVisuals(); renderLibrary(); renderRegions(); renderHotspots(); renderRegionDetail();
    qs('#bodyViewLabel').textContent = bodyView === 'back' ? ui('backView') : ui('frontView');
    if(!qs('#protocolModal').hidden){
      hideModal(qs('#protocolModal'));
    }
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
      if(event.target.closest('[data-close-modal]')) hideModal(qs('#protocolModal'));
      if(event.target.closest('[data-close-visual]')) hideModal(qs('#visualModal'));
    });

    qs('#frontView').addEventListener('click',()=>setBodyView('front'));
    qs('#backView').addEventListener('click',()=>setBodyView('back'));
    qs('#resetRegion').addEventListener('click',()=>setRegion('whole'));
    // BOTHY_MEDICAL_BODY_ZONES_V1_KEYBOARD_BEGIN
    qs('#hotspotLayer').addEventListener('keydown', event => {
      const hotspot = event.target.closest?.('.med20-hotspot-path');
      if(!hotspot || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      setRegion(hotspot.dataset.region);
    });
    // BOTHY_MEDICAL_BODY_ZONES_V1_KEYBOARD_END
    qs('#globalSearch').addEventListener('input',renderSearchResults);
    qs('#globalSearch').addEventListener('keydown',event=>{ if(event.key==='Escape'){ event.currentTarget.value=''; renderSearchResults(); event.currentTarget.blur(); } });
    qs('#clearSearch').addEventListener('click',()=>{ qs('#globalSearch').value=''; renderSearchResults(); qs('#globalSearch').focus(); });
    qs('#librarySearch').addEventListener('input',renderLibrary);
    qs('#visualPrev').addEventListener('click',()=>{ currentVisualIndex=(currentVisualIndex-1+VISUALS.length)%VISUALS.length; renderVisualModal(); });
    qs('#visualNext').addEventListener('click',()=>{ currentVisualIndex=(currentVisualIndex+1)%VISUALS.length; renderVisualModal(); });
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'){
        if(!qs('#visualModal').hidden) hideModal(qs('#visualModal'));
        else if(!qs('#protocolModal').hidden) hideModal(qs('#protocolModal'));
        else if(!qs('#searchResults').hidden) qs('#searchResults').hidden=true;
      }
      if(!qs('#visualModal').hidden && event.key==='ArrowLeft') qs('#visualPrev').click();
      if(!qs('#visualModal').hidden && event.key==='ArrowRight') qs('#visualNext').click();
    });
    document.addEventListener('click',event=>{
      if(!event.target.closest('.med20-hero-tools') && !event.target.closest('[data-open-protocol]')) qs('#searchResults').hidden=true;
    });
  }

  function boot(){
    applyStaticTranslations();
    renderCabcde(); renderDashboard(); renderFilters(); renderProtocols(); renderVisuals(); renderLibrary(); renderRegions(); renderRegionDetail(); renderHotspots();
    setBodyView('front');
    bindEvents();
  }

  window.bothySetLanguage = code => setLanguage(code,true);
  window.bothyMedicalOpenProtocol = openProtocol;

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
