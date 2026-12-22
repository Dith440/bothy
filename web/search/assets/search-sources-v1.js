/* BOTHY_SEARCH_SOURCES_V1: turns what each app has into entries for the search page (search-match-v1.js has their shape,
   plus url, kind and icon). Only what is there is listed: no empty Knowledge topics, no apps that are switched off.
   The Vault's content is never searched, only the app itself is found. */
(root => {
  'use strict';

  const pair = value => value && typeof value === 'object' && !Array.isArray(value)
    ? {en: String(value.en || value.de || ''), de: String(value.de || value.en || '')} : {en: String(value ?? ''), de: String(value ?? '')};

  // All the readable text in a piece of content, in one language.
  const SKIP = new Set(['id', 'icon', 'color', 'module', 'wide', 'sources', 'sourceIds', 'visuals', 'category', 'categoryId', 'sectionId', 'severity',
    'src', 'file', 'image', 'images', 'url', 'href', 'type', 'kind', 'layout', 'reviewState', 'style', 'media', 'video', 'checksum', 'sha256', 'license', 'author', 'relatedIds']);
  function text(value, lang, list = []) {
    if (typeof value === 'string') { const plain = value.replace(/\s+/g, ' ').trim(); if (plain) list.push(plain); }
    else if (Array.isArray(value)) value.forEach(item => text(item, lang, list));
    else if (value && typeof value === 'object') {
      if ('en' in value || 'de' in value) {
        const own = value[lang], other = value[lang === 'de' ? 'en' : 'de'];
        text(own && own.length !== 0 ? own : other, lang, list);
      } else for (const [key, item] of Object.entries(value)) if (!SKIP.has(key)) text(item, lang, list);
    }
    return list;
  }
  const body = (...values) => ({en: values.flatMap(value => text(value, 'en')).join(' · '), de: values.flatMap(value => text(value, 'de')).join(' · ')});
  const join = (...values) => ({en: values.map(value => pair(value).en).filter(Boolean).join(' · '), de: values.map(value => pair(value).de).filter(Boolean).join(' · ')});

  // Packs come from other people: an address in one may be a page of this Bothy or a website, never a script.
  function address(value) {
    const url = String(value || ''), scheme = url.replace(/[\x00-\x20]/g, '').match(/^([^/?#]*?):/);
    if (!url || scheme && !/^https?$/i.test(scheme[1])) return '';
    return scheme || url.startsWith('/') ? url : `/medical/${url}`;
  }

  // What people call it, for protocols whose title is a medical term: [parts of a title, everyday words]. It goes by the
  // title, so it also helps protocols from other packs. Only for finding them; nothing of it is shown.
  const EVERYDAY = [
    [['coronary', 'koronar'], 'heart attack myocardial infarction herzinfarkt herzanfall'],
    [['chest pain', 'brustschmerz'], 'heart attack angina herzinfarkt brustschmerzen'],
    [['stroke', 'schlaganfall'], 'brain attack apoplexy tia hirnschlag apoplex lähmung'],
    [['adult resuscitation', 'paediatric resuscitation', 'newborn resuscitation', 'reanimation erwachsene', 'reanimation kind', 'reanimation neugeborene'], 'cpr cardiac arrest heart stopped not breathing unconscious herzstillstand kreislaufstillstand herzdruckmassage wiederbelebung bewusstlos atmet nicht'],
    [['paediatric', 'in children', 'kind'], 'pediatric child kids kinder'],
    [['newborn', 'neugeborene'], 'baby neonatal säugling'],
    [['critical bleeding', 'kritische blutung'], 'heavy severe haemorrhage hemorrhage blood loss wound blutverlust starke wunde'],
    [['tourniquet'], 'limb abbinden aderpresse bleeding blutung'],
    [['anaphyla'], 'allergic reaction allergy bee wasp insect sting allergie allergische reaktion allergischer schock bienenstich wespenstich insektenstich'],
    [['burns', 'thermische verletzung'], 'burn scald verbrennung verbrennungen verbrühung brandwunde'],
    [['intoxication', 'intoxikation'], 'poisoning poison poisoned overdose alcohol vergiftung vergiftet gift überdosis alkohol'],
    [['opioid'], 'heroin drugs drogen überdosis'],
    [['hypothermia', 'hypothermie'], 'cold freezing frozen unterkühlung unterkühlt kälte erfrieren'],
    [['dehydration', 'dehydratation'], 'thirst thirsty austrocknung flüssigkeitsmangel durst'],
    [['hypoglyc', 'hypoglyk'], 'low blood sugar hypoglycemia diabetes diabetic unterzucker unterzuckerung blutzucker'],
    [['hyperglyc', 'hyperglyk'], 'high blood sugar hyperglycemia diabetes diabetic überzucker überzuckerung blutzucker'],
    [['seizure', 'krampfanfall'], 'fit fits epilepsy epileptic convulsion epilepsie epileptischer anfall krampf'],
    [['seizure in children', 'krampfanfall kind'], 'febrile fever fieberkrampf fieber'],
    [['loss of consciousness', 'kurzzeitige bewusstlos'], 'fainting faint fainted syncope passed out collapse ohnmacht ohnmächtig synkope kollaps'],
    [['altered consciousness', 'bewusstseinsstorung'], 'unconscious confused confusion bewusstlos verwirrt'],
    [['dyspno'], 'shortness of breath breathless dyspnea breathing difficulty atemnot luftnot kurzatmig'],
    [['asthma'], 'attack wheezing shortness of breath atemnot asthmaanfall'],
    [['foreign body', 'fremdkorper'], 'choking choke heimlich ersticken verschlucken verschluckt'],
    [['infants', 'saugling'], 'croup pseudokrupp krupp'],
    [['major trauma', 'polytrauma'], 'accident crash severe injury injuries unfall verkehrsunfall schwere verletzung'],
    [['electrical', 'stromunfall'], 'electric shock electrocution lightning stromschlag blitzschlag elektrounfall'],
    [['birth', 'geburt'], 'labour labor delivery pregnant pregnancy entbindung schwanger schwangerschaft wehen'],
    [['sepsis'], 'blood poisoning blutvergiftung'],
    [['pulmonary oedema', 'lungenodem'], 'edema water in lungs heart failure wasser in der lunge herzschwäche'],
    [['pulmonary embolism', 'lungenarterienembolie'], 'blood clot lung thrombosis lungenembolie blutgerinnsel thrombose'],
    [['hypertensive', 'hypertensiv'], 'high blood pressure bluthochdruck hoher blutdruck'],
    [['bradycardia', 'bradykardie'], 'slow heartbeat heart pulse langsamer puls herzschlag'],
    [['tachycardia', 'tachykardie'], 'fast racing heartbeat heart pulse palpitations herzrasen schneller puls herzschlag'],
    [['arterial occlusion', 'arterieller verschluss'], 'blocked artery arterienverschluss'],
    [['aortic', 'aorten'], 'aneurysm dissection aneurysma dissektion'],
    [['immobilisation', 'immobilisation'], 'broken bone fracture splint knochenbruch bruch fraktur gebrochen schiene schienen'],
    [['pelvic', 'becken'], 'broken pelvis fracture beckenbruch'],
    [['defibrillation'], 'aed defibrillator'],
  ];
  const plain = value => String(value ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
  const everyday = title => {
    const names = [plain(title.en), plain(title.de)];
    return EVERYDAY.filter(([parts]) => parts.some(part => names.some(name => name.includes(part)))).map(([, words]) => words);
  };

  function medical(content) {
    const list = [];
    for (const item of content?.protocols || []) {
      list.push({id: `protocol/${item.id}`, group: 'medical', kind: 'protocol', icon: 'medical', url: `/medical/#/protocol/${encodeURIComponent(item.id)}`,
        title: pair(item.title), sub: pair(item.summary), also: everyday(pair(item.title)), body: body(item.red, item.steps, item.avoid, item.notes),
        weight: item.severity === 'critical' ? 6 : 3});
    }
    for (const item of content?.medications || []) {
      list.push({id: `medication/${item.id}`, group: 'medical', kind: 'medication', icon: 'pill', url: `/medical/#/medication/${encodeURIComponent(item.id)}`,
        title: pair(item.name), sub: pair(item.summary), keys: [...(item.aka || []), ...(item.brands || [])],
        also: [...text(item.uses?.en, 'en'), ...text(item.uses?.de, 'de')], body: body(item.uses, item.class, item.cautions, item.common, item.serious, item.tips)});
    }
    for (const item of content?.docs || []) {
      const url = address(item.url || (item.file ? `docs/${item.file}` : ''));
      if (!url) continue;  // cited, but not on this device
      list.push({id: `document/${item.id}`, group: 'medical', kind: 'document', icon: 'book', url, title: pair(item.title), sub: pair(item.summary),
        keys: [item.code, item.year].filter(Boolean).map(String)});
    }
    return list;
  }

  function knowledge(structure, content) {
    const list = [], groups = new Map((structure?.groups || []).map(group => [group.id, group]));
    const published = content?.categories || {};
    const add = (kind, icon, route, title, sub, more = {}) => list.push({id: `${kind}${route}`, group: 'knowledge', kind, icon, url: `/knowledge/${route}`,
      title: pair(title), sub: pair(sub), ...more});
    const safe = encodeURIComponent;
    const topics = structure?.categories || (structure?.groups || []).flatMap(group => (group.categories || []).map(topic => ({...topic, groupId: group.id})));
    for (const topic of topics) {
      const entry = published[topic.id];
      if (!entry) continue;
      const guides = entry.guides || [], sections = new Map((topic.sections || []).map(section => [section.id, section]));
      const filled = ['guides', 'lexicon', 'references', 'species', 'knotAtlas', 'visualGuides', 'pages'].some(key => (entry[key] || []).length);
      if (!filled) continue;
      add('topic', 'book', `#/category/${safe(topic.id)}/overview`, topic.title, topic.description || groups.get(topic.groupId)?.title);
      for (const section of sections.values()) {
        if (guides.some(guide => guide.sectionId === section.id)) {
          add('section', 'book', `#/section/${safe(topic.id)}/${safe(section.id)}`, section.title, join(topic.title, entry.sections?.[section.id]?.description));
        }
      }
      for (const guide of guides) {
        const {title, summary, keywords, ...rest} = guide;
        add('guide', 'book', `#/guide/${safe(topic.id)}/${safe(guide.id)}`, title, text(summary, 'en').length ? summary : join(topic.title, sections.get(guide.sectionId)?.title),
          {keys: [...text(keywords, 'en'), ...text(keywords, 'de')], body: body(rest), weight: 2});
      }
      for (const species of entry.species || []) {
        const {title, scientific, quickId, ...rest} = species;
        add('species', 'book', `#/species/${safe(topic.id)}/${safe(species.id)}`, title, join(scientific, quickId), {keys: [scientific].filter(Boolean).map(String), body: body(rest), weight: 2});
      }
      for (const knot of entry.knotAtlas || []) {
        add('knot', 'book', knot.guideId ? `#/guide/${safe(topic.id)}/${safe(knot.guideId)}` : `#/category/${safe(topic.id)}/lexicon`, knot.title, knot.purpose,
          {keys: [...text(knot.tags, 'en'), ...text(knot.tags, 'de')], body: body(knot.family, knot.difficulty), weight: 2});
      }
      for (const term of entry.lexicon || []) add('term', 'book', `#/category/${safe(topic.id)}/lexicon`, term.title, term.definition);
      for (const card of entry.references || []) {
        add('reference', 'book', `#/category/${safe(topic.id)}/reference`, card.title, text(card.description, 'en').length ? card.description : topic.title,
          {body: body(card.columns, card.rows, card.items, card.note)});
      }
      for (const page of entry.pages || []) {
        const {title, ...rest} = page;
        add('page', 'book', `#/category/${safe(topic.id)}/page-${safe(page.id)}`, title, topic.title, {body: body(rest)});
      }
    }
    // Two terms or cards of one topic open the same page, but they're two results.
    return list.map((item, n) => ({...item, id: `${item.id}~${n}`}));
  }

  function tools(source) {
    const names = new Map((source?.CATEGORIES || []).map(category => [category.id, category]));
    return (source?.TOOLS || []).map(tool => ({id: `tool/${tool.id}`, group: 'tools', kind: 'tool', icon: 'tools', url: `/tools/#${tool.id}`, title: {en: tool.en, de: tool.de},
      sub: {en: tool.descEn, de: tool.descDe}, keys: [tool.keywords, names.get(tool.cat)?.en, names.get(tool.cat)?.de].filter(Boolean)}));
  }

  // [section, English name, German name, other words for it]. tools/checks/check-search.js compares the sections and
  // names with the Settings page.
  const SETTINGS = [
    ['overview', 'Overview', 'Übersicht', 'status system cpu temperature temperatur memory speicher lock sperren'],
    ['overview', 'Settings PIN', 'PIN für die Einstellungen', 'password passwort code change ändern administrator unlock entsperren'],
    ['power', 'Power profiles', 'Energieprofile', 'cool kühl balanced ausgewogen full vollmodus battery akku save sparen slow fast cpu verified profiles'],
    ['power', 'Wi-Fi', 'WLAN', 'wireless network netzwerk internet connect verbinden hotspot router password passwort wifi'],
    ['power', 'Bluetooth', 'Bluetooth', 'pair koppeln headphones kopfhörer speaker lautsprecher controller keyboard tastatur wireless'],
    ['power', 'GPS receiver', 'GPS-Empfänger', 'position location standort satellites satelliten fix clock uhr'],
    ['power', 'Your position over Mesh', 'Eigene Position über Mesh', 'share teilen location standort radio funk meshtastic'],
    ['services', 'Apps on this device', 'Apps auf diesem Gerät', 'switch off on ausschalten einschalten hide ausblenden'],
    ['services', 'Services', 'Dienste', 'start stop process programm kiwix mesh'],
    ['display', 'Language', 'Sprache', 'german deutsch english englisch translation'],
    ['display', 'Bothy’s screen', 'Bildschirm des Bothy', 'kiosk zoom brightness helligkeit home page startseite display anzeige size größe'],
    ['audio', 'Audio', 'Audio', 'sound ton volume lautstärke speaker lautsprecher headphones kopfhörer hdmi output ausgabe playback'],
    ['appearance', 'Appearance', 'Darstellung', 'design theme farben colours colors dark dunkel light hell night nacht font schrift classic rugged ranger signal hearth look'],
    ['input', 'Input', 'Eingabe', 'trackpad touchpad mouse maus pointer zeiger speed scroll tap tippen'],
    ['maintenance', 'Maintenance', 'Wartung', 'reload neu laden kiwix mesh web services log protokoll'],
    ['maintenance', 'Restart or shut down', 'Neu starten oder ausschalten', 'reboot restart neustart shutdown power off herunterfahren turn off'],
    ['updates', 'Software updates', 'Software-Updates', 'new version neue aktualisieren upgrade release install bothy'],
    ['operations', 'System health', 'Systemzustand', 'temperature temperatur ssd disk storage speicher throttling drosselung'],
    ['operations', 'Diagnostics', 'Diagnose', 'error fehler problem report bericht help hilfe logs'],
    ['backup', 'Backup', 'Sicherung', 'save sichern restore wiederherstellen usb stick recover rettung'],
    ['backup', 'Automatic backups', 'Automatische Sicherungen', 'daily täglich weekly wöchentlich schedule zeitplan usb stick'],
  ];
  const settings = () => SETTINGS.map(([section, en, de, keys]) => ({id: `settings/${section}/${en}`, group: 'settings', kind: 'setting', icon: 'settings', url: `/settings/#${section}`,
    title: {en, de}, sub: {en: '', de: ''}, keys: [keys, 'settings einstellungen']}));

  // id (as in services/common/bothy_apps.py): [path, English, German, what it does, other words]
  const APPS = {
    medical: ['/medical/', 'Medical', 'Medizin', 'Protocols and medications', 'Protokolle und Medikamente', 'first aid erste hilfe health gesundheit emergency notfall doctor arzt'],
    knowledge: ['/knowledge/', 'Knowledge', 'Wissen', 'Field guides and references', 'Anleitungen und Nachschlagewerke', 'guides skills survival wiki'],
    maps: ['/maps/viewer.html', 'Maps', 'Karten', 'Offline maps and waypoints', 'Offline-Karten und Wegpunkte', 'navigation gps route location standort position'],
    library: ['/kiwix/', 'Library', 'Bibliothek', 'Offline books and Wikipedia', 'Offline-Bücher und Wikipedia', 'kiwix zim wikipedia books bücher download'],
    ask: ['/ask/', 'Ask AI', 'KI fragen', 'Ask the local AI a question', 'Der lokalen KI eine Frage stellen', 'chat question frage ollama künstliche intelligenz'],
    mesh: ['/mesh/', 'Mesh', 'Mesh', 'Messages over radio', 'Nachrichten über Funk', 'meshtastic lora radio funk message nachricht chat'],
    notes: ['/ops/', 'Notes', 'Notizen', 'Notes and checklists', 'Notizen und Checklisten', 'write schreiben checklist checkliste todo'],
    tools: ['/tools/', 'Field tools', 'Feldwerkzeuge', 'Calculators, converters and timers', 'Rechner, Umrechner und Timer', 'calculator werkzeuge'],
    translate: ['/translate/', 'Translate', 'Übersetzen', 'Translate text offline', 'Texte offline übersetzen', 'language sprache translator übersetzer phrases'],
    transfer: ['/transfer/', 'Files', 'Dateien', 'Share files over Wi-Fi or USB', 'Dateien über WLAN oder USB teilen', 'upload download files usb stick exchange dateiaustausch'],
    media: ['/media/', 'Media', 'Medien', 'Films, series and music', 'Filme, Serien und Musik', 'video movie film music musik player audio'],
    gaming: ['/gaming/', 'Games', 'Spiele', 'Play retro games', 'Retro-Spiele spielen', 'gaming retroarch emulator controller gamecube playstation'],
    radio: ['/radio/', 'Radio', 'Radio', 'FM, aircraft and sensors', 'UKW, Flugzeuge und Sensoren', 'sdr rtl-sdr fm ukw receiver empfänger funk frequency frequenz shortwave kurzwelle adsb aircraft flugzeug aprs scanner spectrum spektrum antenna antenne sensor wetterstation'],
    vault: ['/vault/', 'Vault', 'Tresor', 'Passwords and private documents', 'Passwörter und private Dokumente', 'password passwort secret geheim encrypted verschlüsselt'],
    webbrowser: ['/webbrowser/', 'Browser', 'Browser', 'Open websites', 'Webseiten öffnen', 'internet web chromium website'],
    terminal: ['/terminal/', 'Terminal', 'Terminal', 'A command line on this Bothy', 'Eine Kommandozeile auf diesem Bothy', 'shell command befehl console linux ssh'],
  };
  const apps = (off = []) => Object.entries(APPS).filter(([id]) => !off.includes(id)).map(([id, [url, en, de, subEn, subDe, keys]]) => ({id: `app/${id}`, group: 'apps',
    kind: 'app', icon: 'apps', url, title: {en, de}, sub: {en: subEn, de: subDe}, keys: [keys], weight: 2}));

  // ---- what search-live-v1.js gets from the services. These have one language, or none.
  const one = value => { const line = String(value ?? '').replace(/\s+/g, ' ').trim(); return {en: line, de: line}; };
  const cut = (value, size) => { const line = one(value).en; return line.length > size ? `${line.slice(0, size).trim()} …` : line; };

  const notes = list => list.map(note => ({id: `note/${note.id}`, group: 'notes', kind: 'note', icon: 'note', url: `/ops/#note=${encodeURIComponent(note.id)}`,
    title: one(note.title || note.body && cut(note.body, 60) || '–'), sub: one(cut(note.body, 160) || [note.tags, note.location].filter(Boolean).join(' · ')),
    keys: [note.tags, note.location].filter(Boolean), body: one(note.body)}));
  const places = list => list.filter(place => Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lon))).map(place => {
    const where = `${Number(place.lat).toFixed(5)}, ${Number(place.lon).toFixed(5)}`;
    return {id: `place/${place.id}`, group: 'places', kind: 'place', icon: 'place', url: `/maps/viewer.html?waypoint=${encodeURIComponent(place.id)}`,
      title: one(place.name || where), sub: one(place.note ? `${cut(place.note, 140)} · ${where}` : where), keys: [], body: one(place.note)};
  });

  const two = value => String(value || 0).padStart(2, '0');
  const media = list => list.map(item => {
    const title = item.kind === 'episode' ? String(item.title || `S${two(item.season)}E${two(item.episode)}`) : root.BothyTitles.media(item.title);
    const series = item.kind === 'series', seasons = item.season_count || 0, episodes = item.episode_count || 0;
    const line = item.kind === 'episode' ? [item.series_title, `S${two(item.season)}E${two(item.episode)}`].filter(Boolean).join(' · ') : item.year && !title.includes(String(item.year)) ? String(item.year) : '';
    return {id: `media/${item.id}`, group: 'media', kind: ['movie', 'series', 'episode', 'photo', 'music', 'recording'].includes(item.kind) ? item.kind : 'media', icon: ['music', 'recording'].includes(item.kind) ? 'music' : item.kind === 'photo' ? 'photo' : 'film',
      url: series ? `/media/#series=${encodeURIComponent(item.title)}` : `/media/#item=${encodeURIComponent(item.id)}`, title: one(title),
      sub: series ? {en: `${seasons} ${seasons === 1 ? 'season' : 'seasons'}, ${episodes} ${episodes === 1 ? 'episode' : 'episodes'}`, de: `${seasons} ${seasons === 1 ? 'Staffel' : 'Staffeln'}, ${episodes} ${episodes === 1 ? 'Folge' : 'Folgen'}`} : one(line),
      keys: [item.title].filter(Boolean)};
  });
  const games = list => list.map(game => ({id: `game/${game.id}`, group: 'gaming', kind: 'game', icon: 'game', url: `/gaming/#game=${encodeURIComponent(game.id)}`,
    title: one(root.BothyTitles.game(game.title)), sub: {en: game.system_label_en || '', de: game.system_label_de || game.system_label_en || ''}, keys: [game.title, game.system_short].filter(Boolean)}));
  const books = list => list.map(book => ({id: `book/${book.id}`, group: 'library', kind: 'book', icon: 'library', url: book.url, title: one(book.title), sub: one(cut(book.summary, 160)), keys: []}));
  const articles = list => list.map((article, n) => ({id: `article/${n}/${article.url}`, group: 'library', kind: 'article', icon: 'library', url: article.url, title: one(article.title),
    sub: one([article.book, cut(article.text.replace(/^[.…\s]+/, ''), 180)].filter(Boolean).join(' · ')), keys: []}));

  root.BothySearchSources = {EVERYDAY, medical, knowledge, tools, settings, apps, notes, places, media, games, books, articles, SETTINGS, APPS};
})(typeof window === 'undefined' ? globalThis : window);
