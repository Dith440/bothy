/* Shared components and explicitly marked UI labels. No device writes. */
(() => {
  'use strict';
  const pairs = {
    'Your library':'Bibliothek','Library':'Bibliothek','Ask AI':'KI fragen','Inbox':'Eingang','Releases and checks':'Versionen und Prüfungen','Media':'Medien','Mesh':'Mesh','Files':'Dateien','Games':'Spiele','Tools':'Werkzeuge','Browser':'Browser','System':'System','Offline reference':'Offline-Bibliothek','Browse your saved books or search their articles. Everything opens in the local viewer.':'Durchsuche deine Bücher oder suche nach Artikeln. Alles öffnet sich im lokalen Leser.',
    'Search books and articles':'Bücher und Artikel suchen','Page language':'Inhaltssprache','Search':'Suchen','Open Kiwix':'Kiwix öffnen','Native Kiwix':'Kiwix-Dienst','ZIM files':'Bücher','Catalog':'Katalog','Updated':'Aktualisiert','CPU temp':'CPU-Temperatur','Synced':'Abgeglichen',
    'Ask local knowledge.':'KI fragen','Searches your local Kiwix ZIM library first, then asks a small local Ollama model to answer from the retrieved context.':'Frage deine Offline-Bibliothek. Die lokale KI antwortet mit Hilfe der gefundenen Quellen.',
    'Question':'Frage','Language':'Sprache','Model':'Modell','Context':'Kontextumfang','Sources':'Quellen','System':'System','Answer':'Antwort','Ask':'Fragen','Stop':'Stoppen','Ready':'Bereit','Ready.':'Bereit.','Copy answer':'Antwort kopieren','Kiwix dashboard':'Bibliothek öffnen',
    'Use with care':'Antworten prüfen','AI can be wrong. Treat it as a local search helper and verify medical, electrical, radio, repair, and navigation claims in the linked Kiwix source before acting.':'Die KI kann sich irren. Prüfe wichtige Angaben in den verlinkten Originalquellen, bevor du danach handelst.',
    'Questions and answers are not stored by this service. Copy anything you need before leaving the page.':'Fragen und Antworten werden nicht gespeichert. Kopiere wichtige Antworten vor dem Verlassen der Seite.',
    'Sources will appear here after a search.':'Gefundene Quellen erscheinen hier nach deiner Frage.','Checking installed models...':'Installierte Modelle werden geprüft…','Only locally installed, allowed models are shown.':'Angezeigt werden nur installierte lokale Modelle.',
    'Example: Wie reinigt man Wasser im Notfall?':'Zum Beispiel: Wie reinigt man Wasser im Notfall?',
    'Radio settings':'Funk-Einstellungen','Home':'Start','Connection':'Verbindung','Queue':'Warteschlange','No user text messages yet.':'Noch keine Nachrichten.','Export messages':'Nachrichten exportieren','Sent means accepted by the local radio, not end-to-end delivered.':'Gesendet bedeutet: vom lokalen Funkgerät angenommen. Die Zustellung ist damit noch nicht bestätigt.',
    'File exchange':'Dateien','Inbox, hotspot and USB workflows.':'Dateien teilen und Geräte verbinden.','Local exchange inbox':'Gemeinsamer Dateieingang','Direct phone connection':'Telefon direkt verbinden','Stage verified bundles':'Geprüfte Pakete vorbereiten','Create verified bundles':'Geprüfte Pakete erstellen','Transfer jobs':'Übertragungen',
    'Map info':'Karteninformationen','Offline Map':'Offline-Karte','More':'Mehr','Details':'Details','Refresh':'Aktualisieren','Refresh status':'Status aktualisieren','Online':'Online','online':'Online','offline':'Offline','active':'Aktiv','checking':'Wird geprüft','checking…':'Wird geprüft…','none':'Keine','Unavailable':'Nicht verfügbar','Failed':'Fehlgeschlagen','Verified':'Geprüft',
    'Unlock Settings':'Einstellungen entsperren','Administrator PIN':'Administrator-PIN','Enter the Cyberdeck Settings administrator PIN.':'Gib die Administrator-PIN deines Cyberdecks ein.','Unlock controls':'Entsperren','Return home':'Zur Startseite',
    'Remote browsers require the Cyberdeck Settings administrator PIN. The local Pi kiosk is paired automatically.':'Der Zugriff von einem anderen Gerät benötigt die Administrator-PIN. Am Pi wird der Zugriff automatisch freigegeben.',
    'Controls locked':'Bedienung gesperrt','Remote PIN required':'PIN erforderlich','Lock':'Sperren','Settings.':'Einstellungen','SYSTEM CONFIGURATION':'SYSTEMSTEUERUNG','Protection + verification':'Schutz und Prüfung','Settings PIN':'Zugriffs-PIN','remote browsers':'Andere Geräte',
    'Protected controls for power, radios, services, display, kiosk, backups and maintenance.':'Verwalte Energie, Verbindungen, Anzeige, Darstellung und Sicherungen.',
    'Current PIN':'Aktuelle PIN','New PIN':'Neue PIN','Repeat new PIN':'Neue PIN wiederholen','Change LAN PIN':'Zugriffs-PIN ändern',
    'Change the PIN used to unlock Settings from another device on your local network. The Pi kiosk will still open Settings automatically.':'Ändere die PIN für andere Geräte im lokalen Netzwerk. Am Pi bleiben die Einstellungen automatisch zugänglich.',
    'Use 4–16 digits. Other unlocked LAN browsers will be signed out after the change.':'Verwende 4–16 Ziffern. Andere freigegebene Geräte werden nach der Änderung abgemeldet.',
    'Primary action':'Hauptaktion','Secondary':'Nebenaktion','Quiet action':'Textaktion','Danger':'Kritische Aktion','Disabled':'Deaktiviert','Text input':'Textfeld','Select':'Auswahl','Open dialog':'Dialog öffnen','Nothing selected yet.':'Noch nichts ausgewählt.',
    'Overview':'Übersicht','Releases':'Versionen','Routes':'Seiten','Quality':'Prüfungen','Assets':'Dateien','Build tools':'Werkzeuge','Platform':'System','Release manifest':'Versionsübersicht','Latest checks':'Letzte Prüfungen','LAN read-only':'Im Netzwerk nur lesbar','One contract for every future release.':'System und Versionen im Überblick.',
    'Status':'Status','Information':'Information','All':'Alle','Clear':'Leeren','Close':'Schließen','Settings':'Einstellungen','Field translator.':'Übersetzen','Feldübersetzer.':'Übersetzen','Translation readiness':'Dienststatus','Übersetzungsbereitschaft':'Dienststatus',
    'Your tools. Wherever you are.':'Dein Cyberdeck','Deine Werkzeuge. Überall dabei.':'Dein Cyberdeck','Media Vault.':'Medien','Medienarchiv.':'Medien','Meshtastic Mesh-Viewer.':'Mesh-Funk','Medizinisches Einsatz-Dashboard.':'Medizin',
    'Praktisches Wissen für draußen. Entdecke Anleitungen, Bildreferenzen und die ursprünglichen Quellenbücher.':'Anleitungen, Referenzen und Quellen für unterwegs.',
    'Practical skills for life outdoors. Explore field guides, illustrated references and the original source books.':'Anleitungen, Referenzen und Quellen für unterwegs.',
    'About this topic':'Über dieses Thema','OFFLINE KIWIX + OLLAMA':'OFFLINE-BIBLIOTHEK + KI','OFFLINE MEDICAL OPS':'MEDIZIN · OFFLINE','Local time':'Ortszeit','Host':'Gerät','Storage':'Speicher','Throttling':'Drosselung','LIVE STATUS':'AKTUELLER STATUS','CONTROL PLANE':'SYSTEMSTEUERUNG','LAN ACCESS':'NETZWERKZUGRIFF','LAST ACTION':'LETZTE AKTION','POWER DRIFT':'ENERGIESTATUS','BACKUP':'SICHERUNG',
    'Vault-API nicht erreichbar':'Tresor auf dem Pi öffnen',
    'A power or thermal event was recorded since boot':'Seit dem Start wurde ein Strom- oder Temperaturereignis erfasst',
    'AI active':'KI aktiv','Radio service ready':'Funkdienst bereit','Translator ready':'Übersetzer bereit','Local app manifest':'Lokales App-Verzeichnis','No second header':'Gemeinsame Kopfzeile'
  };
  const inverse = new Map(Object.entries(pairs).map(([en,de])=>[de,en]));
  [['Dein Cyberdeck','Your Cyberdeck'],['Übersetzen','Translate'],['Dienststatus','Service status'],['Medien','Media'],['Medizin','Medical'],['Mesh-Funk','Mesh radio']].forEach(([de,en])=>inverse.set(de,en));
  const saved = new WeakMap();
  // Content is never a translation source, even if a reused node has UI markers.
  const contentSelector = 'script,style,pre,code,textarea,svg,[contenteditable],[translate="no"],[data-polish-content],#noteForm,#notesList,.note-row,.notes-trash-row,#editorHeading,.notes-note,.gaming-game-copy,.media-card-copy,.kh-guide-body,.med20-detail-body,#sourceList a,.ask-source-title,.ask-source-section,#searchResults,.kfv-book-card,#browserBookmarks,.browser-bookmark-label,.browser-recent-list,.ft3-check-text,.ft3-output,.ft3-result strong,.ft3-log-list,.map-waypoint-row,.popup-title,.popup-sub,.mesh-bubble,.mesh-message-body,#packetLog,#nodes';
  let pending=false;
  const language=()=>document.documentElement.lang.toLowerCase().startsWith('de')?'de':'en';
  function labelNode(el) {
    const nodes=[];
    const visit=parent=>{
      for(const child of parent.childNodes){
        if(child.nodeType===Node.TEXT_NODE){if(child.textContent.trim())nodes.push(child);}
        else if(child.nodeType===Node.ELEMENT_NODE&&!child.matches('svg,img,[aria-hidden="true"],.icon,.glyph'))visit(child);
      }
    };
    visit(el);
    return nodes.length===1?nodes[0]:null;
  }
  function writeLabel(el,en,de,source){
    if(!el||el.closest(contentSelector))return;
    const node=labelNode(el);if(!node)return;
    const current=node.textContent.trim(),last=saved.get(el)?.text;
    if(![en,de,source,last].some(value=>typeof value==='string'&&value===current))return;
    const next=language()==='de'?de:en;if(typeof next!=='string')return;
    if(current!==next)node.textContent=node.textContent.replace(current,next);
    const memory=saved.get(el)||{};memory.text=next;saved.set(el,memory);
  }
  function label(el,en,de){el.dataset.polishEn=en;el.dataset.polishDe=de;if(!el.firstChild)el.append(document.createTextNode(en));writeLabel(el,en,de,el.textContent.trim());}
  const statusSelector='#kiwixStatus,#ollamaStatus,#sourceStatus,#modelNote,#askPhase,#kiwixCatalogNote,#searchStatus,#statusConnection,#messageSubline,#cyberdeck-ai-ask-state,#cyberdeck-ai-ollama-state,#cyberdeck-ai-kiwix-state,[data-kfv-native],[data-kfv-catalog],[data-cf-kiwix],[data-cf-ai]';
  const statusPairs={
    'Ready':'Bereit','Ready.':'Bereit.','checking':'Wird geprüft','checking…':'Wird geprüft…',
    'Online':'Online','online':'Online','offline':'Offline','active':'Aktiv','inactive':'Inaktiv',
    'Stopped':'Gestoppt','Complete':'Abgeschlossen','Working':'Wird bearbeitet','Error':'Fehler',
    'Unavailable':'Nicht verfügbar','unavailable':'nicht verfügbar','unknown':'unbekannt','none':'Keine',
    'Indexed':'Indiziert','Mismatch':'Abweichung','File scan':'Dateiprüfung','Synced':'Abgeglichen',
    'searching':'Wird gesucht','indexing PDFs':'PDFs werden indiziert','Kiwix only':'Nur Kiwix',
    'Searching local PDFs and Kiwix':'Lokale PDFs und Kiwix werden durchsucht',
    'Searching local PDFs':'Lokale PDFs werden durchsucht','Searching local Kiwix':'Kiwix wird durchsucht',
    'Searching native Kiwix…':'Kiwix wird durchsucht…','No installed model':'Kein Modell installiert',
    'Loading the live ZIM inventory…':'Die lokale Bibliothek wird geladen…',
    'No allowed local model is installed.':'Kein freigegebenes lokales Modell ist installiert.'
  };
  function statusLabel(text){
    if(Object.prototype.hasOwnProperty.call(statusPairs,text))return[text,statusPairs[text]];
    for(const [en,de] of Object.entries(statusPairs))if(text===de)return[en,de];
    const patterns=[
      [/^(\d+) local ZIM files? indexed from the live library\.$/,/^(\d+) lokale Bücher verfügbar\.$/,n=>`${n} local ZIM file${n==='1'?'':'s'} indexed from the live library.`,n=>`${n} lokale Bücher verfügbar.`],
      [/^(\d+) installed models? available · one request at a time$/,/^(\d+) lokale Modelle · eine Anfrage gleichzeitig$/,n=>`${n} installed model${n==='1'?'':'s'} available · one request at a time`,n=>`${n} lokale Modelle · eine Anfrage gleichzeitig`],
      [/^(\d+) linked$/,/^(\d+) verknüpft$/,n=>`${n} linked`,n=>`${n} verknüpft`],
      [/^(\d+) user messages · (\d+) system packets hidden$/,/^(\d+) Nachrichten · (\d+) Systempakete ausgeblendet$/,(n,m)=>`${n} user messages · ${m} system packets hidden`,(n,m)=>`${n} Nachrichten · ${m} Systempakete ausgeblendet`]
    ];
    for(const [enPattern,dePattern,en,de] of patterns){const match=text.match(enPattern)||text.match(dePattern);if(match)return[en(...match.slice(1)),de(...match.slice(1))];}
    return null;
  }
  function translateUI(){
    document.querySelectorAll('[data-polish-ui-en][data-polish-ui-de]').forEach(el=>{
      writeLabel(el,el.getAttribute('data-polish-ui-en'),el.getAttribute('data-polish-ui-de'),el.getAttribute('data-polish-ui-source'));
    });
    document.querySelectorAll('[data-polish-en][data-polish-de]').forEach(el=>writeLabel(el,el.dataset.polishEn,el.dataset.polishDe));
    for(const name of ['placeholder','title','aria-label']){
      document.querySelectorAll(`[data-polish-ui-${name}-en][data-polish-ui-${name}-de]`).forEach(el=>{
        if(el.closest(contentSelector))return;
        const en=el.getAttribute(`data-polish-ui-${name}-en`),de=el.getAttribute(`data-polish-ui-${name}-de`),source=el.getAttribute(`data-polish-ui-${name}-source`);
        const current=el.getAttribute(name),memory=saved.get(el)||{};
        if(![en,de,source,memory[name]].some(value=>typeof value==='string'&&value===current))return;
        const next=language()==='de'?de:en;if(current!==next)el.setAttribute(name,next);memory[name]=next;saved.set(el,memory);
      });
    }
    document.querySelectorAll(statusSelector).forEach(el=>{
      if(el.closest(contentSelector))return;
      const node=labelNode(el);if(!node)return;const names=statusLabel(node.textContent.trim());if(names)writeLabel(el,...names);
    });
  }
  function disclosure(el,en,de){
    if(!el||el.matches('details')||el.dataset.polishWrapped)return;
    const box=document.createElement('details');box.className=el.className+' case-disclosure';box.dataset.polishWrapped='1';
    const summary=document.createElement('summary');label(summary,en,de);
    const body=document.createElement('div');body.className='case-disclosure-body';
    while(el.firstChild)body.append(el.firstChild);box.append(summary,body);el.replaceWith(box);
  }
  function menu(container,ids){
    if(!container||container.querySelector('.case-more'))return;
    const details=document.createElement('details');details.className='case-more';
    const summary=document.createElement('summary');label(summary,'More','Mehr');const body=document.createElement('div');
    ids.forEach(id=>{const el=document.getElementById(id);if(el)body.append(el);});
    if(!body.children.length)return;details.append(summary,body);container.append(details);
    body.addEventListener('click',event=>{if(event.target.closest('button'))details.open=false;});
  }
  function structure(){
    const page=document.body.dataset.page;
    if(page==='home')disclosure(document.querySelector('.cf-system'),'Status','Status');
    if(page==='translate')disclosure(document.querySelector('.tr-engine'),'Status','Status');
    if(page==='translate'){
      const action=document.getElementById('translateButton'),head=document.querySelector('.tr-workbench-head');
      if(action&&head&&!head.contains(action))head.append(action);
      const focus=document.getElementById('focusInput');if(focus&&!focus.dataset.polishEn)label(focus,'Enter text','Text eingeben');
    }
    if(page==='media')disclosure(document.querySelector('.media-telemetry'),'Status','Status');
    if(page==='mesh')disclosure(document.querySelector('.cf-hero .cf-system'),'Status','Status');
    if(page==='ask'){
      disclosure(document.querySelector('.cf-hero .cf-system,.ask-hero .cf-system'),'Status','Status');
      const aside=document.querySelector('.ask-panels>aside');disclosure(aside,'About answers','Hinweise zur Antwort');
    }
    document.querySelectorAll('.kh-quick-panel:not(details)').forEach(el=>disclosure(el,'Quick access','Schnellzugriff'));
    if(page==='ops')menu(document.querySelector('.notes-editor-head>.notes-actions'),['insertTime','exportText','exportJson','exportEncrypted']);
    if(document.querySelector('.cdh-map-secondary')&&!document.querySelector('.case-map-options')){
      const parent=document.querySelector('.cdh-map-secondary');const details=document.createElement('details');details.className='case-more case-map-options';
      const summary=document.createElement('summary');label(summary,'Display','Darstellung');const body=document.createElement('div');
      ['langSelect','themeSelect','iconSelect'].forEach(id=>{const el=document.getElementById(id);if(el)body.append(el);});
      const state=document.querySelector('.control-title');if(state)body.append(state);
      details.append(summary,body);parent.prepend(details);
    }
    // Keep hashes visible in file details while using the available width well.
    document.querySelectorAll('.transfer-table,.transfer-files-table').forEach(el=>el.classList.add('screen-table'));
  }
  function refresh(){
    pending=false;structure();
    const navNames={home:['Home','Start'],ask:['Ask AI','KI fragen'],medical:['Medical','Medizin'],maps:['Maps','Karten'],knowledge:['Knowledge','Wissen'],mesh:['Mesh','Mesh'],kiwix:['Library','Bibliothek'],ops:['Notes','Notizen'],tools:['Tools','Werkzeuge'],vault:['Vault','Tresor'],transfer:['Files','Dateien'],media:['Media','Medien'],gaming:['Games','Spiele'],translate:['Translate','Übersetzen'],terminal:['Terminal','Terminal'],webbrowser:['Browser','Browser']};
    document.querySelectorAll('#cf-header a[data-page]').forEach(el=>{
      const names=navNames[el.dataset.page];if(!names)return;const next=names[language()==='de'?1:0];
      const labelEl=el.querySelector('[data-cd-menu-label]');
      if(labelEl){if(labelEl.textContent!==next)labelEl.textContent=next;}
      else{const node=[...el.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim());if(node&&node.textContent!==next)node.textContent=next;}
    });
    translateUI();
  }
  function queue(){if(!pending){pending=true;setTimeout(refresh,60);}}
  function tabletNavigation(){
    const header=document.querySelector('#cf-header'),menu=header?.querySelector('.cf-apps-menu');if(!header||!menu)return;
    const tablet=matchMedia('(min-width:900px) and (max-width:1279px)').matches;
    header.classList.toggle('case-tablet-nav',tablet);
    for(const page of ['ask','mesh','kiwix']){
      const clone=menu.querySelector('[data-polish-tablet="'+page+'"]');
      if(!tablet){if(clone)clone.remove();continue;}
      if(!clone){const original=header.querySelector('.cf-nav>a[data-page="'+page+'"]');if(original){const link=original.cloneNode(true);link.dataset.polishTablet=page;link.setAttribute('role','menuitem');menu.prepend(link);}}
    }
  }
  function boot(){tabletNavigation();refresh();new MutationObserver(queue).observe(document.body,{childList:true,subtree:true,characterData:true});new MutationObserver(queue).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});window.addEventListener('cyberdeckLanguageChanged',queue);matchMedia('(min-width:900px) and (max-width:1279px)').addEventListener('change',tabletNavigation);
    document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;const open=document.querySelector('.case-more[open]');if(open){open.open=false;open.querySelector('summary').focus();event.preventDefault();event.stopPropagation();}},true);
    document.addEventListener('pointerdown',event=>{document.querySelectorAll('.case-more[open]').forEach(menu=>{if(!menu.contains(event.target))menu.open=false;});});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
