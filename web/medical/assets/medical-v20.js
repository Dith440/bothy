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
      kicker: 'OFFLINE MEDICAL OPS', offlineBadge: 'LOCAL / OFFLINE', sourceBadge: '11 SOURCES',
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
      noProtocols: 'No protocols match the current filter.', figureMissing: 'Figure not added yet. Add your copy of the guideline to show it here.', noSearchResults: 'No matching protocols or documents.',
      searchProtocol: 'Protocol', searchDocument: 'Document', selectedRegion: 'Selected region', relatedTopics: 'Related topics',
      statusCurrent: 'Current', statusReview: 'Review due', statusArchived: 'Archived', statusManufacturer: 'Manufacturer',
      professional: 'Professional', emergency: 'Emergency', priority: 'Priority', reference: 'Reference',
      languageOriginal: 'Original: German', close: 'Close', regionNoTopics: 'No linked topics.',
      activeSourceNote: 'Source status reflects the copies supplied with this dashboard, not a live online validity check.'
    },
    de: {
      kicker: 'OFFLINE MEDICAL OPS', offlineBadge: 'LOKAL / OFFLINE', sourceBadge: '11 QUELLEN',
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
      noProtocols: 'Keine Protokolle passen zum aktuellen Filter.', figureMissing: 'Abbildung noch nicht hinzugefügt. Füge deine Leitlinie hinzu, um sie hier zu zeigen.', noSearchResults: 'Keine passenden Protokolle oder Dokumente.',
      searchProtocol: 'Protokoll', searchDocument: 'Dokument', selectedRegion: 'Ausgewählte Region', relatedTopics: 'Passende Themen',
      statusCurrent: 'Aktuell', statusReview: 'Prüfung fällig', statusArchived: 'Archiv', statusManufacturer: 'Hersteller',
      professional: 'Professionell', emergency: 'Notfall', priority: 'Priorität', reference: 'Referenz',
      languageOriginal: 'Original: Deutsch', close: 'Schließen', regionNoTopics: 'Keine verknüpften Themen.',
      activeSourceNote: 'Der Quellenstatus bezieht sich auf die mitgelieferten Kopien und ist keine Online-Gültigkeitsprüfung.'
    }
  };

  const DOCS = [
    {
      id: 'saa', code: 'BPR', file: 'saa-bpr-2025.pdf', year: '2025', level: 'SAA/BPR', pages: 163, status: 'current',
      title: {en: 'Emergency service SOPs and treatment pathways 2025', de: 'Standardarbeitsanweisungen und Behandlungspfade Rettungsdienst 2025'},
      summary: {en: 'Six-state emergency service algorithms, invasive procedures, medications and condition pathways. Local authorisation remains required.', de: 'Rettungsdienstliche Algorithmen aus sechs Bundesländern zu Maßnahmen, Medikamenten und Krankheitsbildern. Eine lokale Autorisierung bleibt erforderlich.'}
    },
    {
      id: 'sepsis', code: 'S3', file: 'sepsis-s3-2025.pdf', year: '2025', level: 'AWMF 079-001', pages: 201, status: 'current',
      title: {en: 'Sepsis - prevention, diagnosis, treatment and follow-up', de: 'Sepsis - Prävention, Diagnose, Therapie und Nachsorge'},
      summary: {en: 'German S3 guideline update 2025 with screening, initial measures, antimicrobial therapy and organ support.', de: 'Deutsche S3-Leitlinie 2025 zu Screening, Erstmaßnahmen, antiinfektiver Therapie und Organunterstützung.'}
    },
    {
      id: 'asthma', code: 'NVL', file: 'asthma-nvl-2024.pdf', year: '2024', level: 'NVL-002 v5.0', pages: 183, status: 'current',
      title: {en: 'National care guideline: Asthma', de: 'Nationale VersorgungsLeitlinie Asthma'},
      summary: {en: 'Diagnosis, long-term care, acute attacks in adults and children, pregnancy and a personal action plan.', de: 'Diagnostik, Langzeittherapie, Asthmaanfall bei Erwachsenen und Kindern, Schwangerschaft und persönlicher Aktionsplan.'}
    },
    {
      id: 'burns', code: 'S2k', file: 'burns-children-s2k-2024.pdf', year: '2024', level: 'AWMF 006-128', pages: 64, status: 'current',
      title: {en: 'Thermal injuries in children', de: 'Thermische Verletzungen im Kindesalter'},
      summary: {en: 'Assessment, first measures, transfer criteria, burn depth and Lund-Browder reference for children.', de: 'Beurteilung, Erstmaßnahmen, Verlegungskriterien, Verbrennungstiefe und Lund-Browder-Schema für Kinder.'}
    },
    {
      id: 'poly', code: 'S3', file: 'polytrauma-s3-2023.pdf', year: '2023', level: 'AWMF 187-023', pages: 483, status: 'current',
      title: {en: 'Major trauma / polytrauma treatment', de: 'Polytrauma / Schwerverletzten-Behandlung'},
      summary: {en: 'Prehospital phase, resuscitation room and first operative phase, including bleeding control and trauma-team criteria.', de: 'Prähospitale Phase, Schockraum und erste OP-Phase einschließlich Blutungskontrolle und Schockraumkriterien.'}
    },
    {
      id: 'airway', code: 'S1', file: 'airway-management-s1-2023.pdf', year: '2023', level: 'AWMF 001-028', pages: 86, status: 'current',
      title: {en: 'Airway management guideline', de: 'Leitlinie Atemwegsmanagement'},
      summary: {en: 'Assessment of the difficult airway, preoxygenation, ventilation, supraglottic devices and invasive rescue concepts.', de: 'Beurteilung des schwierigen Atemwegs, Präoxygenierung, Beatmung, supraglottische Atemwege und invasive Rettungskonzepte.'}
    },
    {
      id: 'hes', code: 'S2k', file: 'hypertensive-pregnancy-s2k-2024.pdf', year: '2024', level: 'AWMF 015-018', pages: 132, status: 'current',
      title: {en: 'Hypertensive disorders in pregnancy', de: 'Hypertensive Erkrankungen in der Schwangerschaft'},
      summary: {en: 'Classification, diagnostics, severe hypertension, eclampsia, hospital referral, birth and postpartum management.', de: 'Klassifikation, Diagnostik, schwere Hypertonie, Eklampsie, Klinikeinweisung, Geburt und postpartales Management.'}
    },
    {
      id: 'birth', code: 'S3', file: 'vaginal-birth-s3-2021.pdf', year: '2021', level: 'AWMF 015-083', pages: 259, status: 'archived',
      title: {en: 'Vaginal birth at term', de: 'Vaginale Geburt am Termin'},
      summary: {en: 'Long guideline on term vaginal birth. The supplied version was valid through 21 December 2025 and is marked archival here.', de: 'Langfassung zur vaginalen Geburt am Termin. Die mitgelieferte Version war bis 21.12.2025 gültig und ist hier als Archiv markiert.'}
    },
    {
      id: 'anaphylaxis', code: 'S2k', file: 'anaphylaxis-s2k-2021.pdf', year: '2021', level: 'AWMF 061-025', pages: 29, status: 'review',
      title: {en: 'Acute treatment and management of anaphylaxis', de: 'Akuttherapie und Management der Anaphylaxie'},
      summary: {en: 'Symptom-led emergency algorithm, positioning, intramuscular adrenaline and escalation. Planned review date was 2025.', de: 'Symptomorientierter Notfallalgorithmus, Lagerung, intramuskuläres Adrenalin und Eskalation. Die geplante Überprüfung war 2025.'}
    },
    {
      id: 'ezio', code: 'EZ-IO', file: 'ez-io-pocket-guide-2019.pdf', year: '2019', level: 'Device guide', pages: 12, status: 'manufacturer',
      title: {en: 'Arrow EZ-IO pocket guide', de: 'Arrow EZ-IO Kurzanleitung'},
      summary: {en: 'Manufacturer pocket guide with insertion sites, proximal humerus landmarks, insertion sequence and device-specific cautions.', de: 'Hersteller-Kurzanleitung mit Punktionsorten, Landmarken am proximalen Humerus, Einführtechnik und gerätespezifischen Warnhinweisen.'}
    },
    {
      id: 'io-old', code: 'S1', file: 'intraosseous-access-s1-2017-expired.pdf', year: '2017', level: 'AWMF 001-042', pages: 36, status: 'archived',
      title: {en: 'Intraosseous infusion in emergency medicine - archived', de: 'Intraossäre Infusion in der Notfallmedizin - archiviert'},
      summary: {en: 'Expired S1 guideline supplied for historical reference. Use current local protocols and current device instructions instead.', de: 'Abgelaufene S1-Leitlinie nur zur historischen Referenz. Aktuelle lokale Vorgaben und aktuelle Herstellerangaben verwenden.'}
    }
  ];

  const VISUALS = [
    {id:'cabcd', doc:'saa', page:75, image:'assets/figures/cabcd.webp', thumb:'assets/figures/thumbs/cabcd.webp', title:{en:'cABCDE primary survey',de:'cABCDE-Ersteinschätzung'}, desc:{en:'Catastrophic bleeding, airway, breathing, circulation, disability and exposure.',de:'Kritische Blutung, Atemweg, Atmung, Kreislauf, neurologischer Status und Untersuchung.'}},
    {id:'airway', doc:'saa', page:80, image:'assets/figures/airway.webp', thumb:'assets/figures/thumbs/airway.webp', title:{en:'Airway management pathway',de:'Behandlungspfad Atemwegsmanagement'}, desc:{en:'Structured emergency-service pathway for airway obstruction and escalation.',de:'Strukturierter rettungsdienstlicher Pfad bei Atemwegsproblemen und Eskalation.'}},
    {id:'cpr-adult', doc:'saa', page:85, image:'assets/figures/cpr-adult.webp', thumb:'assets/figures/thumbs/cpr-adult.webp', title:{en:'Adult resuscitation / ALS',de:'Reanimation Erwachsene / ALS'}, desc:{en:'Adult cardiac-arrest algorithm from the 2025 treatment pathways.',de:'Erwachsenen-Reanimationsalgorithmus aus den Behandlungspfaden 2025.'}},
    {id:'critical-bleeding', doc:'saa', page:98, image:'assets/figures/critical-bleeding.webp', thumb:'assets/figures/thumbs/critical-bleeding.webp', title:{en:'Critical bleeding pathway',de:'Behandlungspfad kritische Blutung'}, desc:{en:'Bleeding control, reassessment and transport priorities.',de:'Blutungskontrolle, Reevaluation und Transportprioritäten.'}},
    {id:'anaphylaxis-algorithm', doc:'anaphylaxis', page:11, image:'assets/figures/anaphylaxis-algorithm.webp', thumb:'assets/figures/thumbs/anaphylaxis-algorithm.webp', title:{en:'Anaphylaxis symptom-led algorithm',de:'Symptomorientierter Anaphylaxie-Algorithmus'}, desc:{en:'Escalation according to cardiovascular, upper-airway, bronchial, gastrointestinal or skin symptoms.',de:'Eskalation nach Kreislauf-, oberen Atemwegs-, bronchialen, gastrointestinalen oder Hautsymptomen.'}},
    {id:'asthma-action-plan', doc:'asthma', page:163, image:'assets/figures/asthma-action-plan.webp', thumb:'assets/figures/thumbs/asthma-action-plan.webp', title:{en:'Personal asthma action plan',de:'Persönlicher Asthma-Aktionsplan'}, desc:{en:'Green, yellow and red zones for self-management and escalation.',de:'Grüne, gelbe und rote Zonen für Selbstmanagement und Eskalation.'}},
    {id:'sepsis-pathway', doc:'saa', page:157, image:'assets/figures/sepsis-pathway.webp', thumb:'assets/figures/thumbs/sepsis-pathway.webp', title:{en:'Prehospital sepsis pathway',de:'Präklinischer Sepsis-Behandlungspfad'}, desc:{en:'Infection suspicion, risk screening, supportive care and rapid transport.',de:'Infektionsverdacht, Risikoscreening, supportive Maßnahmen und rascher Transport.'}},
    {id:'sepsis-guideline', doc:'sepsis', page:4, image:'assets/figures/sepsis-guideline.webp', thumb:'assets/figures/thumbs/sepsis-guideline.webp', title:{en:'Sepsis 2025 - screening and first measures',de:'Sepsis 2025 - Screening und Erstmaßnahmen'}, desc:{en:'Selected new and changed recommendations from the 2025 S3 guideline.',de:'Ausgewählte neue und geänderte Empfehlungen der S3-Leitlinie 2025.'}},
    {id:'shock-pathway', doc:'saa', page:106, image:'assets/figures/shock-pathway.webp', thumb:'assets/figures/thumbs/shock-pathway.webp', title:{en:'Shock pathway',de:'Behandlungspfad Schock'}, desc:{en:'Recognition, reassessment and cause-oriented emergency care.',de:'Erkennen, Reevaluation und ursachenorientierte Notfallversorgung.'}},
    {id:'thermal-injury', doc:'saa', page:161, image:'assets/figures/thermal-injury.webp', thumb:'assets/figures/thumbs/thermal-injury.webp', title:{en:'Thermal injury pathway',de:'Behandlungspfad thermische Verletzung'}, desc:{en:'Stop cooling, prevent hypothermia, estimate area, cover dry and transport.',de:'Kühlung beenden, Unterkühlung vermeiden, Fläche schätzen, trocken abdecken und transportieren.'}},
    {id:'burn-area', doc:'burns', page:55, image:'assets/figures/burn-area.webp', thumb:'assets/figures/thumbs/burn-area.webp', title:{en:'Lund-Browder burn-area diagram',de:'Lund-Browder-Schema zur Verbrennungsfläche'}, desc:{en:'Age-sensitive body-area reference for children.',de:'Altersabhängige Körperflächen-Referenz für Kinder.'}},
    {id:'burn-depth', doc:'burns', page:57, image:'assets/figures/burn-depth.webp', thumb:'assets/figures/thumbs/burn-depth.webp', title:{en:'Burn-depth illustration',de:'Abbildung der Verbrennungstiefe'}, desc:{en:'Skin-layer illustration from superficial to deep thermal injury.',de:'Hautschichten von oberflächlicher bis tiefer thermischer Verletzung.'}},
    {id:'emergency-childbirth', doc:'saa', page:127, image:'assets/figures/emergency-childbirth.webp', thumb:'assets/figures/thumbs/emergency-childbirth.webp', title:{en:'Unplanned out-of-hospital birth',de:'Ungeplante außerklinische Geburt'}, desc:{en:'Assessment, birth support, newborn care and placenta phase.',de:'Beurteilung, Geburtsbegleitung, Versorgung des Neugeborenen und Plazentarperiode.'}},
    {id:'io-sites', doc:'ezio', page:2, image:'assets/figures/io-sites.webp', thumb:'assets/figures/thumbs/io-sites.webp', title:{en:'Intraosseous insertion sites',de:'Intraossäre Punktionsorte'}, desc:{en:'Manufacturer diagram of common EZ-IO insertion sites and contraindications.',de:'Herstellergrafik zu typischen EZ-IO-Punktionsorten und Kontraindikationen.'}},
    {id:'io-insertion', doc:'ezio', page:9, image:'assets/figures/io-insertion.webp', thumb:'assets/figures/thumbs/io-insertion.webp', title:{en:'EZ-IO insertion sequence',de:'EZ-IO Einführtechnik'}, desc:{en:'Device-specific insertion steps for trained personnel.',de:'Gerätespezifische Einführschritte für geschultes Personal.'}},
    {id:'pregnancy-emergency', doc:'hes', page:83, image:'assets/figures/pregnancy-emergency.webp', thumb:'assets/figures/thumbs/pregnancy-emergency.webp', title:{en:'Pregnancy hypertension - emergency transport',de:'Schwangerschaftshypertonie - Notfalltransport'}, desc:{en:'Hospital and emergency-transport recommendations for severe symptoms.',de:'Klinik- und Rettungsdienstempfehlungen bei schweren Symptomen.'}},
    {id:'polytrauma-pathway', doc:'saa', page:153, image:'assets/figures/polytrauma-pathway.webp', thumb:'assets/figures/thumbs/polytrauma-pathway.webp', title:{en:'Polytrauma pathway',de:'Behandlungspfad Polytrauma'}, desc:{en:'Scene assessment, cABCDE, injury patterns and transport priorities.',de:'Einsatzstellenbeurteilung, cABCDE, Verletzungsmuster und Transportprioritäten.'}}
  ];

  const PROTOCOLS = [
    {
      id:'cabcde', icon:'cA', category:'survey', severity:'priority', professional:false,
      title:{en:'cABCDE primary survey',de:'cABCDE-Ersteinschätzung'},
      summary:{en:'Find and treat immediately life-threatening problems in a fixed order, then repeat the survey.',de:'Unmittelbar lebensbedrohliche Probleme in fester Reihenfolge erkennen, behandeln und anschließend erneut beurteilen.'},
      red:{en:['Unsafe scene or ongoing hazard','Catastrophic external bleeding','Obstructed airway or abnormal breathing','Shock, altered consciousness or rapid deterioration'],de:['Unsichere Einsatzstelle oder fortbestehende Gefahr','Katastrophale äußere Blutung','Verlegter Atemweg oder auffällige Atmung','Schock, Bewusstseinsstörung oder rasche Verschlechterung']},
      steps:{en:['Make the scene safe and gain an overview.','c: Control catastrophic bleeding immediately.','A: Assess and maintain the airway while protecting the cervical spine when trauma is suspected.','B: Assess breathing and oxygenation; treat immediate chest threats.','C: Assess circulation, bleeding and perfusion.','D: Assess consciousness and neurological change.','E: Expose only as needed, protect from cold and reassess from the beginning.'],de:['Einsatzstelle sichern und Überblick gewinnen.','c: Katastrophale Blutung sofort kontrollieren.','A: Atemweg beurteilen und freihalten; bei Trauma die Halswirbelsäule berücksichtigen.','B: Atmung und Oxygenierung beurteilen; unmittelbar bedrohliche Thoraxprobleme behandeln.','C: Kreislauf, Blutung und Perfusion beurteilen.','D: Bewusstsein und neurologische Veränderungen beurteilen.','E: Nur soweit nötig entkleiden, vor Auskühlung schützen und von vorn erneut beurteilen.']},
      avoid:{en:['Do not delay life-saving actions for a complete history or detailed examination.','Do not forget repeated reassessment after every intervention.'],de:['Lebensrettende Maßnahmen nicht durch vollständige Anamnese oder Detailuntersuchung verzögern.','Nach jeder Maßnahme die erneute Beurteilung nicht vergessen.']},
      sources:[['saa',75],['poly',46]], visuals:['cabcd','polytrauma-pathway']
    },
    {
      id:'cpr', icon:'♥', category:'medical', severity:'critical', professional:false,
      title:{en:'Unresponsive / no normal breathing',de:'Bewusstlos / keine normale Atmung'},
      summary:{en:'Treat unresponsiveness with absent or abnormal breathing as cardiac arrest until proven otherwise.',de:'Bewusstlosigkeit mit fehlender oder nicht normaler Atmung bis zum Beweis des Gegenteils als Kreislaufstillstand behandeln.'},
      red:{en:['No response','No normal breathing or only gasping','No signs of circulation','Sudden collapse or rapidly worsening condition'],de:['Keine Reaktion','Keine normale Atmung oder nur Schnappatmung','Keine Kreislaufzeichen','Plötzlicher Kollaps oder rasche Verschlechterung']},
      steps:{en:['Call emergency services and send for an AED.','Start high-quality chest compressions according to current CPR training.','Use the AED as soon as available and follow its prompts.','Minimise interruptions and continue until professional help takes over or normal signs return.'],de:['Rettungsdienst alarmieren und AED holen lassen.','Hochwertige Thoraxkompressionen nach aktueller CPR-Schulung beginnen.','AED so früh wie möglich anwenden und den Anweisungen folgen.','Unterbrechungen minimieren und fortfahren, bis professionelle Hilfe übernimmt oder normale Lebenszeichen zurückkehren.']},
      avoid:{en:['Do not spend prolonged time checking for a pulse if you are not trained to do so.','Do not delay compressions while waiting for equipment.'],de:['Als ungeschulte Person nicht lange nach einem Puls suchen.','Thoraxkompressionen nicht bis zum Eintreffen von Ausrüstung verzögern.']},
      sources:[['saa',85],['saa',86]], visuals:['cpr-adult']
    },
    {
      id:'bleeding', icon:'BL', category:'trauma', severity:'critical', professional:false,
      title:{en:'Critical external bleeding',de:'Kritische äußere Blutung'},
      summary:{en:'Immediate haemorrhage control takes priority over a detailed examination.',de:'Die unverzügliche Blutstillung hat Vorrang vor einer ausführlichen Untersuchung.'},
      red:{en:['Blood spurting, pooling or rapidly soaking dressings','Partial or complete amputation','Signs of shock or altered consciousness','Bleeding not controlled by firm direct pressure'],de:['Spritzende, sich sammelnde oder Verbände rasch durchtränkende Blutung','Teil- oder Vollamputation','Schockzeichen oder Bewusstseinsstörung','Blutung trotz kräftigem direktem Druck nicht kontrolliert']},
      steps:{en:['Apply firm direct pressure immediately.','Add a pressure dressing when possible without releasing effective pressure.','For life-threatening extremity bleeding not controlled promptly, use a tourniquet according to training and local protocol.','Record the tourniquet time, keep the person warm and arrange rapid transport.'],de:['Sofort kräftigen direkten Druck ausüben.','Wenn möglich einen Druckverband anlegen, ohne wirksamen Druck zu verlieren.','Bei lebensbedrohlicher Extremitätenblutung, die nicht zeitgerecht kontrolliert wird, Tourniquet nach Schulung und lokaler Vorgabe anwenden.','Tourniquet-Zeit dokumentieren, Wärmeerhalt sicherstellen und raschen Transport organisieren.']},
      avoid:{en:['Do not repeatedly remove dressings to inspect the wound.','Do not use a tourniquet for minor bleeding.'],de:['Verbände nicht wiederholt zur Wundkontrolle entfernen.','Kein Tourniquet bei geringfügiger Blutung verwenden.']},
      sources:[['saa',98],['saa',99],['poly',5]], visuals:['critical-bleeding']
    },
    {
      id:'shock', icon:'C', category:'medical', severity:'critical', professional:false,
      title:{en:'Shock / poor perfusion',de:'Schock / Minderdurchblutung'},
      summary:{en:'Shock is a time-critical failure of circulation. Find and treat the cause while preventing heat loss.',de:'Schock ist ein zeitkritisches Kreislaufversagen. Ursache erkennen und behandeln, gleichzeitig Wärmeverlust verhindern.'},
      red:{en:['Pale, cold or mottled skin','Weakness, agitation, confusion or reduced consciousness','Fast breathing, weak rapid pulse or low blood pressure','Delayed capillary refill, severe bleeding or suspected sepsis/anaphylaxis'],de:['Blasse, kalte oder marmorierte Haut','Schwäche, Unruhe, Verwirrtheit oder Bewusstseinsminderung','Schnelle Atmung, schwacher schneller Puls oder niedriger Blutdruck','Verlängerte Rekapillarisierungszeit, schwere Blutung oder Verdacht auf Sepsis/Anaphylaxie']},
      steps:{en:['Call emergency services and use cABCDE.','Control bleeding and treat the likely cause within your training.','Keep warm and monitor breathing, consciousness and circulation repeatedly.','Position according to the condition; breathing difficulty, trauma and pregnancy can change the safest position.'],de:['Rettungsdienst alarmieren und nach cABCDE vorgehen.','Blutung kontrollieren und die wahrscheinliche Ursache im eigenen Kompetenzrahmen behandeln.','Wärmeerhalt und wiederholte Kontrolle von Atmung, Bewusstsein und Kreislauf.','Lagerung an den Zustand anpassen; Atemnot, Trauma und Schwangerschaft können die sichere Position verändern.']},
      avoid:{en:['Do not give food or drink when urgent procedures or impaired consciousness are possible.','Do not use one fixed “shock position” for every patient.'],de:['Keine Nahrung oder Getränke bei möglicher dringlicher Intervention oder Bewusstseinsstörung.','Keine starre „Schocklage“ für jeden Patienten verwenden.']},
      sources:[['saa',106],['saa',75]], visuals:['shock-pathway','cabcd']
    },
    {
      id:'anaphylaxis', icon:'A', category:'airway', severity:'critical', professional:false,
      title:{en:'Anaphylaxis',de:'Anaphylaxie'},
      summary:{en:'A rapidly progressive systemic allergic reaction can threaten the airway, breathing and circulation within minutes.',de:'Eine rasch fortschreitende systemische allergische Reaktion kann innerhalb von Minuten Atemweg, Atmung und Kreislauf bedrohen.'},
      red:{en:['Swelling of tongue, lips or throat','Hoarse voice, stridor, wheeze or severe breathlessness','Collapse, hypotension or altered consciousness','Rapid symptoms involving more than one organ system after likely allergen exposure'],de:['Schwellung von Zunge, Lippen oder Hals','Heisere Stimme, Stridor, Giemen oder schwere Atemnot','Kollaps, Hypotonie oder Bewusstseinsstörung','Rasche Symptome mehrerer Organsysteme nach wahrscheinlichem Allergenkontakt']},
      steps:{en:['Stop further allergen exposure when possible and call emergency services.','Use prescribed adrenaline auto-injector immediately for severe symptoms; trained professionals follow the current local intramuscular adrenaline protocol.','Position according to the leading symptom and do not allow the person to stand or walk after collapse.','Monitor airway, breathing and circulation continuously; be ready for CPR and escalation.'],de:['Weitere Allergenzufuhr wenn möglich stoppen und Rettungsdienst alarmieren.','Bei schweren Symptomen verordneten Adrenalin-Autoinjektor sofort anwenden; Fachpersonal folgt dem aktuellen lokalen Schema für intramuskuläres Adrenalin.','Lagerung nach Leitsymptom; nach Kollaps nicht aufstehen oder gehen lassen.','Atemweg, Atmung und Kreislauf kontinuierlich überwachen; CPR und Eskalation vorbereiten.']},
      avoid:{en:['Do not delay adrenaline in a life-threatening reaction while waiting for antihistamines or steroids.','Do not force a person with severe breathing difficulty to lie flat.'],de:['Adrenalin bei lebensbedrohlicher Reaktion nicht zugunsten von Antihistaminika oder Steroiden verzögern.','Eine Person mit schwerer Atemnot nicht flach hinlegen.']},
      sources:[['anaphylaxis',11],['anaphylaxis',12],['saa',118]], visuals:['anaphylaxis-algorithm']
    },
    {
      id:'asthma', icon:'B', category:'airway', severity:'critical', professional:false,
      title:{en:'Acute asthma / bronchial obstruction',de:'Akutes Asthma / Bronchialobstruktion'},
      summary:{en:'Wheeze and breathlessness can deteriorate rapidly; use the personal action plan and prescribed reliever while assessing severity.',de:'Giemen und Atemnot können sich rasch verschlechtern; persönlichen Aktionsplan und verordnetes Bedarfsmedikament nutzen und den Schweregrad beurteilen.'},
      red:{en:['Unable to speak full sentences','Exhaustion, silent chest, cyanosis or altered consciousness','Very rapid or very slow breathing','Poor response to the prescribed reliever or repeated deterioration'],de:['Keine ganzen Sätze möglich','Erschöpfung, „silent chest“, Zyanose oder Bewusstseinsstörung','Sehr schnelle oder sehr langsame Atmung','Unzureichendes Ansprechen auf das verordnete Bedarfsmedikament oder wiederholte Verschlechterung']},
      steps:{en:['Sit upright and keep calm.','Follow the person’s current asthma action plan and use the prescribed rapid reliever with the prescribed device.','Call emergency services for severe signs or poor response.','Monitor continuously and bring inhalers, action plan and medication list.'],de:['Aufrecht sitzen lassen und beruhigen.','Aktuellen persönlichen Asthma-Aktionsplan befolgen und das verordnete schnell wirksame Bedarfsmedikament mit dem vorgesehenen System anwenden.','Bei schweren Zeichen oder unzureichendem Ansprechen Rettungsdienst alarmieren.','Kontinuierlich überwachen und Inhalatoren, Aktionsplan und Medikamentenliste mitnehmen.']},
      avoid:{en:['Do not exceed the personal prescription or local protocol.','Do not leave a severely breathless person alone or force them flat.'],de:['Persönliche Verordnung oder lokale Vorgabe nicht überschreiten.','Eine schwer atemnötige Person nicht allein lassen oder flach hinlegen.']},
      sources:[['asthma',114],['asthma',116],['asthma',163],['saa',123]], visuals:['asthma-action-plan']
    },
    {
      id:'sepsis', icon:'S', category:'medical', severity:'critical', professional:false,
      title:{en:'Suspected sepsis',de:'Sepsisverdacht'},
      summary:{en:'Sepsis is life-threatening organ dysfunction caused by a dysregulated response to infection. Early recognition and treatment matter.',de:'Sepsis ist eine lebensbedrohliche Organdysfunktion durch eine fehlregulierte Reaktion auf eine Infektion. Frühes Erkennen und Behandeln ist entscheidend.'},
      red:{en:['Suspected infection plus new confusion or reduced consciousness','Fast breathing, breathlessness or low oxygen saturation','Low blood pressure, mottling, cold peripheries or delayed capillary refill','Very high or low temperature, low urine output or rapid deterioration'],de:['Infektionsverdacht plus neue Verwirrtheit oder Bewusstseinsminderung','Schnelle Atmung, Atemnot oder niedrige Sauerstoffsättigung','Niedriger Blutdruck, Marmorierung, kalte Peripherie oder verlängerte Rekapillarisierung','Sehr hohe oder niedrige Temperatur, geringe Urinmenge oder rasche Verschlechterung']},
      steps:{en:['Treat suspected sepsis as a medical emergency and arrange urgent assessment/transport.','Use a structured screening tool whose limitations are understood; a negative qSOFA alone does not exclude sepsis.','Support airway, breathing, circulation and temperature while seeking the source of infection.','Professionals should follow the current sepsis pathway, including indicated lactate measurement and time-critical treatment.'],de:['Sepsisverdacht als medizinischen Notfall behandeln und dringliche Beurteilung/Transport organisieren.','Ein geeignetes Screeninginstrument mit bekannten Grenzen verwenden; ein negativer qSOFA allein schließt Sepsis nicht aus.','Atemweg, Atmung, Kreislauf und Temperatur unterstützen und nach dem Infektionsfokus suchen.','Fachpersonal folgt dem aktuellen Sepsis-Pfad einschließlich indizierter Laktatmessung und zeitkritischer Therapie.']},
      avoid:{en:['Do not dismiss serious illness because fever is absent.','Do not use a single score as the only rule-out test.'],de:['Schwere Erkrankung nicht wegen fehlenden Fiebers ausschließen.','Keinen einzelnen Score als alleinigen Ausschlusstest verwenden.']},
      sources:[['sepsis',24],['sepsis',28],['saa',157],['saa',158]], visuals:['sepsis-pathway','sepsis-guideline']
    },
    {
      id:'burns', icon:'T', category:'trauma', severity:'priority', professional:false,
      title:{en:'Thermal injury / burns',de:'Thermische Verletzung / Verbrennung'},
      summary:{en:'Assess airway risk, burn extent, depth, location and associated trauma while preventing hypothermia.',de:'Atemwegsrisiko, Ausdehnung, Tiefe, Lokalisation und Begleitverletzungen beurteilen und Unterkühlung verhindern.'},
      red:{en:['Face/airway burn, soot, stridor or enclosed-space smoke exposure','Large, deep, electrical or chemical burn','Infant or child with significant burn','Shock, altered consciousness or associated trauma'],de:['Gesichts-/Atemwegsverbrennung, Ruß, Stridor oder Rauchgasexposition in geschlossenem Raum','Großflächige, tiefe, elektrische oder chemische Verbrennung','Säugling oder Kind mit relevanter Verbrennung','Schock, Bewusstseinsstörung oder Begleittrauma']},
      steps:{en:['Stop the burning process and remove constricting items if safe.','For small recent extremity burns in children, the supplied guideline allows local cooling with hand-warm water for no more than 10 minutes; prevent hypothermia.','Do not cool large burns, infants, head or trunk burns; cover dry and clean/sterile and keep warm.','Estimate area and arrange appropriate transport, especially for airway, large, deep, electrical or chemical injuries.'],de:['Verbrennungsvorgang beenden und einengende Gegenstände entfernen, wenn sicher möglich.','Bei kleinen frischen Extremitätenverbrennungen im Kindesalter erlaubt die mitgelieferte Leitlinie lokale Kühlung mit handwarmem Wasser für höchstens 10 Minuten; Unterkühlung verhindern.','Großflächige Verbrennungen, Säuglinge sowie Kopf- oder Stammverbrennungen nicht kühlen; trocken sauber/steril abdecken und wärmen.','Fläche schätzen und geeigneten Transport organisieren, besonders bei Atemwegs-, großen, tiefen, elektrischen oder chemischen Verletzungen.']},
      avoid:{en:['Do not apply ice, cooling packs or burn gel dressings from the supplied paediatric guideline.','Do not continue active cooling during transport.'],de:['Nach der mitgelieferten pädiatrischen Leitlinie kein Eis, keine Kühlpacks und keine Verbrennungsgel-Kompressen anwenden.','Während des Transports nicht weiter aktiv kühlen.']},
      sources:[['burns',10],['burns',15],['saa',161],['saa',162]], visuals:['thermal-injury','burn-area','burn-depth']
    },
    {
      id:'trauma', icon:'X', category:'trauma', severity:'critical', professional:false,
      title:{en:'Major trauma / polytrauma',de:'Schwerverletzung / Polytrauma'},
      summary:{en:'Use scene safety, cABCDE, early bleeding control, temperature protection and rapid destination planning.',de:'Einsatzstellensicherheit, cABCDE, frühe Blutungskontrolle, Wärmeerhalt und schnelle Zielklinikplanung anwenden.'},
      red:{en:['High-energy mechanism, penetrating torso/neck injury or major crush','Airway or breathing problem, SpO₂ below 90%, respiratory rate below 10 or above 29','Systolic blood pressure below 90, heart rate above 120 or shock index above 0.9','GCS 12 or less, hypothermia or major limb injury/amputation'],de:['Hochenergetischer Mechanismus, penetrierende Rumpf-/Halsverletzung oder schwere Quetschung','Atemwegs-/Atemproblem, SpO₂ unter 90 %, Atemfrequenz unter 10 oder über 29','Systolischer Blutdruck unter 90, Herzfrequenz über 120 oder Schockindex über 0,9','GCS 12 oder weniger, Hypothermie oder schwere Extremitätenverletzung/Amputation']},
      steps:{en:['Make the scene safe and use cABCDE.','Control catastrophic bleeding first and minimise unnecessary movement.','Prevent hypothermia and reassess after each intervention.','Arrange early transport to an appropriate trauma destination according to local criteria.'],de:['Einsatzstelle sichern und nach cABCDE vorgehen.','Katastrophale Blutung zuerst kontrollieren und unnötige Bewegung vermeiden.','Hypothermie verhindern und nach jeder Maßnahme reevaluieren.','Frühzeitig Transport in eine geeignete Zielklinik nach lokalen Kriterien organisieren.']},
      avoid:{en:['Do not delay transport for non-essential procedures in a load-go-treat situation.','Do not overlook occult bleeding or repeated deterioration.'],de:['Transport in einer Load-go-treat-Situation nicht durch nicht zwingende Maßnahmen verzögern.','Verdeckte Blutung oder erneute Verschlechterung nicht übersehen.']},
      sources:[['poly',5],['poly',7],['saa',153]], visuals:['polytrauma-pathway','cabcd','critical-bleeding']
    },
    {
      id:'childbirth', icon:'OB', category:'obstetric', severity:'priority', professional:false,
      title:{en:'Unplanned birth / obstetric emergency',de:'Ungeplante Geburt / geburtshilflicher Notfall'},
      summary:{en:'Assess whether birth is imminent, support a physiological birth, protect warmth and identify complications early.',de:'Beurteilen, ob die Geburt unmittelbar bevorsteht, eine physiologische Geburt unterstützen, Wärme sichern und Komplikationen früh erkennen.'},
      red:{en:['Heavy bleeding, collapse or severe abdominal pain','Cord prolapse, abnormal presentation or no progress with visible presenting part','Seizure, severe headache, visual symptoms or severe hypertension','Newborn not breathing normally or poor tone'],de:['Starke Blutung, Kollaps oder starke Bauchschmerzen','Nabelschnurvorfall, regelwidrige Lage oder kein Fortschritt trotz sichtbarem vorangehendem Teil','Krampfanfall, starke Kopfschmerzen, Sehstörungen oder schwere Hypertonie','Neugeborenes ohne normale Atmung oder mit schlechtem Tonus']},
      steps:{en:['Call emergency services early and prepare a clean, warm environment.','Do not pull on the baby or umbilical cord; support the birth according to training.','Dry and warm the newborn, assess breathing and follow newborn-resuscitation training if needed.','Monitor the mother, bleeding and placenta phase; arrange transport even after an apparently uncomplicated birth.'],de:['Rettungsdienst früh alarmieren und eine saubere, warme Umgebung vorbereiten.','Nicht am Kind oder an der Nabelschnur ziehen; Geburt entsprechend der Schulung unterstützen.','Neugeborenes trocknen und wärmen, Atmung beurteilen und bei Bedarf nach Neugeborenen-Reanimationsschulung vorgehen.','Mutter, Blutung und Plazentarperiode überwachen; auch nach scheinbar unkomplizierter Geburt Transport organisieren.']},
      avoid:{en:['Do not force delivery or pull the placenta.','Do not separate mother and newborn unnecessarily when both are stable.'],de:['Geburt nicht erzwingen und nicht an der Plazenta ziehen.','Mutter und Neugeborenes bei Stabilität nicht unnötig trennen.']},
      sources:[['saa',127],['saa',128],['birth',38]], visuals:['emergency-childbirth']
    },
    {
      id:'pregnancy', icon:'BP', category:'obstetric', severity:'critical', professional:false,
      title:{en:'Severe hypertension / eclampsia in pregnancy',de:'Schwere Hypertonie / Eklampsie in der Schwangerschaft'},
      summary:{en:'Severe hypertension, neurological symptoms, dyspnoea or seizure in pregnancy require urgent hospital care.',de:'Schwere Hypertonie, neurologische Symptome, Dyspnoe oder Krampfanfall in der Schwangerschaft erfordern dringliche Klinikversorgung.'},
      red:{en:['Blood pressure at or above 160 systolic or 110 diastolic','Seizure, severe persistent headache, visual disturbance or neurological symptoms','Epigastric/right-upper-quadrant pain, dyspnoea or pulmonary oedema','Reduced consciousness or rapid maternal/fetal deterioration'],de:['Blutdruck ab 160 systolisch oder 110 diastolisch','Krampfanfall, starke anhaltende Kopfschmerzen, Sehstörung oder neurologische Symptome','Epigastrischer/rechter Oberbauchschmerz, Dyspnoe oder Lungenödem','Bewusstseinsminderung oder rasche maternale/fetale Verschlechterung']},
      steps:{en:['Call emergency services and arrange transport to an appropriate hospital/perinatal centre.','During a seizure, prevent injury, maintain airway and oxygenation, and time the event.','Use left lateral positioning when appropriate and continuously monitor mother and fetus within available capability.','Professionals follow the current eclampsia, antihypertensive and magnesium protocol.'],de:['Rettungsdienst alarmieren und Transport in eine geeignete Klinik/ein Perinatalzentrum organisieren.','Während eines Krampfanfalls Verletzungen verhindern, Atemweg und Oxygenierung sichern und die Dauer messen.','Wenn passend Linksseitenlage und kontinuierliche Überwachung von Mutter und Fetus im verfügbaren Rahmen.','Fachpersonal folgt dem aktuellen Eklampsie-, Antihypertensiva- und Magnesium-Protokoll.']},
      avoid:{en:['Do not leave the person alone after a seizure.','Do not give oral medication or fluids during impaired consciousness.'],de:['Nach einem Krampfanfall nicht allein lassen.','Bei Bewusstseinsstörung keine oralen Medikamente oder Flüssigkeiten geben.']},
      sources:[['hes',77],['hes',82],['hes',83]], visuals:['pregnancy-emergency']
    },
    {
      id:'airway', icon:'AW', category:'airway', severity:'professional', professional:true,
      title:{en:'Difficult airway / oxygenation strategy',de:'Schwieriger Atemweg / Oxygenierungsstrategie'},
      summary:{en:'Prioritise oxygenation, preoxygenation, limited attempts, backup plans and early recognition of cannot-ventilate/cannot-oxygenate situations.',de:'Oxygenierung, Präoxygenierung, begrenzte Versuche, Rückfallebenen und frühes Erkennen einer Cannot-ventilate/cannot-oxygenate-Situation priorisieren.'},
      red:{en:['Inability to maintain oxygenation with mask or supraglottic device','Inspiratory stridor, major swelling, blood/vomit or severe facial injury','Known difficult airway or strongly restricted mouth/neck movement','Repeated failed attempts or rapidly falling oxygen saturation'],de:['Oxygenierung mit Maske oder supraglottischem Atemweg nicht aufrechtzuerhalten','Inspiratorischer Stridor, starke Schwellung, Blut/Erbrochenes oder schwere Gesichtsverletzung','Bekannter schwieriger Atemweg oder stark eingeschränkte Mund-/Halsbeweglichkeit','Wiederholte Fehlversuche oder rasch fallende Sauerstoffsättigung']},
      steps:{en:['Call for experienced help early and maintain oxygen delivery.','Preoxygenate and optimise position/equipment before attempts.','Limit repeated attempts; move deliberately through a prepared backup plan.','Use capnography for tube confirmation when available and prepare invasive rescue only within training and protocol.'],de:['Früh erfahrene Hilfe anfordern und Sauerstoffzufuhr aufrechterhalten.','Vor Versuchen präoxygenieren und Position/Ausrüstung optimieren.','Wiederholte Versuche begrenzen und einen vorbereiteten Rückfallplan konsequent abarbeiten.','Kapnographie zur Tubuslagekontrolle nutzen, wenn vorhanden; invasiven Rettungsatemweg nur im Kompetenz- und Protokollrahmen vorbereiten.']},
      avoid:{en:['Do not repeat the same failed technique without changing conditions.','Do not prioritise intubation over oxygenation.'],de:['Dieselbe erfolglose Technik nicht ohne Änderung der Bedingungen wiederholen.','Intubation nicht über die Oxygenierung stellen.']},
      sources:[['airway',13],['airway',14],['saa',80],['saa',81]], visuals:['airway']
    },
    {
      id:'io', icon:'IO', category:'skills', severity:'professional', professional:true,
      title:{en:'Intraosseous access',de:'Intraossärer Zugang'},
      summary:{en:'A time-critical vascular-access option when intravenous access is delayed or impossible. Device use requires training and current local authorization.',de:'Zeitkritische Gefäßzugangsoption, wenn ein intravenöser Zugang verzögert oder unmöglich ist. Anwendung erfordert Schulung und aktuelle lokale Autorisierung.'},
      red:{en:['Urgent medication/fluid need with failed or delayed IV access','Fracture, infection or previous recent IO attempt in the target bone','Unclear landmarks or unsuitable tissue depth','Extravasation, swelling, poor flow or neurovascular compromise after insertion'],de:['Dringender Medikamenten-/Flüssigkeitsbedarf bei fehlgeschlagenem oder verzögertem i.v.-Zugang','Fraktur, Infektion oder kürzlicher IO-Versuch im Zielknochen','Unklare Landmarken oder ungeeignete Gewebetiefe','Extravasation, Schwellung, schlechter Fluss oder neurovaskuläre Beeinträchtigung nach Anlage']},
      steps:{en:['Select a device-approved site using current training and landmarks.','Use aseptic technique, stabilise the limb and confirm device-specific needle depth.','Confirm placement, secure, flush and use pressure infusion when indicated by protocol.','Monitor continuously and replace with definitive access as soon as practical.'],de:['Gerätezugelassenen Punktionsort nach aktueller Schulung und Landmarken wählen.','Aseptisch arbeiten, Extremität stabilisieren und gerätespezifische Nadellänge prüfen.','Lage bestätigen, sichern, spülen und bei Protokollindikation Druckinfusion nutzen.','Kontinuierlich überwachen und baldmöglichst durch definitiven Zugang ersetzen.']},
      avoid:{en:['Do not use the powered EZ-IO system on the sternum.','Do not rely on the expired 2017 guideline when a newer local protocol or device instruction exists.'],de:['Das motorbetriebene EZ-IO-System nicht am Sternum einsetzen.','Nicht auf die abgelaufene Leitlinie von 2017 stützen, wenn aktuelle lokale Vorgaben oder Herstellerangaben vorliegen.']},
      sources:[['ezio',2],['ezio',9],['io-old',9]], visuals:['io-sites','io-insertion']
    }
  ];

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

  function renderDashboard(){
    const priorityIds = ['cpr','bleeding','anaphylaxis','asthma','sepsis','burns','trauma','childbirth'];
    const proIds = ['airway','io','pregnancy'];
    qs('#priorityProtocolGrid').innerHTML = priorityIds.map(id => protocolCard(protocol(id))).join('');
    qs('#professionalProtocolGrid').innerHTML = proIds.map(id => protocolCard(protocol(id))).join('');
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
    empty.textContent = ui('noProtocols');
  }

  function renderVisuals(){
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
