// BOTHY_RELEASE2A_SAME_ORIGIN_V1
// BOTHY_RELEASE4B_TRANSLATOR_RELIABILITY_V1
/* BOTHY_TRANSLATOR_OFFLINE_V2 */
(() => {
  'use strict';

  const API = '/api/translate';
  const LANG_KEY = 'bothy.lang';
  const SOURCE_KEY = 'bothy.translator.source.v2';
  const TARGET_KEY = 'bothy.translator.target.v2';
  const HISTORY_KEY = 'bothy.translator.history.v3';
  const LEGACY_HISTORY_KEY = 'bothy.translator.history.v2';
  const HISTORY_SCHEMA = 3;
  const MAX_HISTORY = 50;

  const languageFallback = [
    {code:'en',name_en:'English',name_de:'Englisch',speech:'en-US',rtl:false},
    {code:'zh',name_en:'Mandarin Chinese',name_de:'Mandarin-Chinesisch',speech:'zh-CN',rtl:false},
    {code:'hi',name_en:'Hindi',name_de:'Hindi',speech:'hi-IN',rtl:false},
    {code:'es',name_en:'Spanish',name_de:'Spanisch',speech:'es-ES',rtl:false},
    {code:'ar',name_en:'Standard Arabic',name_de:'Hocharabisch',speech:'ar',rtl:true},
    {code:'fr',name_en:'French',name_de:'Französisch',speech:'fr-FR',rtl:false},
    {code:'bn',name_en:'Bengali',name_de:'Bengalisch',speech:'bn-BD',rtl:false},
    {code:'pt',name_en:'Portuguese',name_de:'Portugiesisch',speech:'pt-PT',rtl:false},
    {code:'id',name_en:'Indonesian',name_de:'Indonesisch',speech:'id-ID',rtl:false},
    {code:'ur',name_en:'Urdu',name_de:'Urdu',speech:'ur-PK',rtl:true},
    {code:'de',name_en:'German',name_de:'Deutsch',speech:'de-DE',rtl:false}
  ];

  const UI = {
    en: {
      kicker:'OFFLINE LANGUAGE CONSOLE', noOllama:'NO OLLAMA', languageBadge:'TOP 10 + GERMAN',
      title:'Translate', subtitle:'Offline phrases and text translation. Everything stays on your Bothy.',
      startTranslate:'Start translating', managePacks:'Language packs', engineKicker:'LOCAL ENGINE', engineTitle:'Translation readiness',
      checking:'Checking', readyStatus:'Ready', limitedStatus:'Phrasebook only', offlineStatus:'Service offline', busyStatus:'Translating',
      serviceLabel:'Service', engineLabel:'Engine', packsLabel:'Directions', warmLabel:'In memory', phrasesLabel:'Phrasebook', privacyLabel:'Privacy', privacyValue:'Local only',
      engineNote:'The phrasebook works instantly. Free text needs the matching offline language packs.', refresh:'Refresh', releaseMemory:'Release models',
      workbenchKicker:'FREE TEXT', workbenchTitle:'Translate text', routeWaiting:'Route selected after input',
      fromLabel:'From', toLabel:'To', automatic:'Detect automatically', sourceTitle:'Source text', resultTitle:'Translation',
      sourcePlaceholder:'Type or paste text here...', resultPlaceholder:'The translated text will appear here.', clear:'Clear', useOutput:'Use result as source',
      copy:'Copy', speak:'Speak', showLarge:'Show large', waiting:'Waiting', translate:'Translate',
      ready:'Phrasebook ready. Free-text route will be checked when you translate.', translating:'Translating locally…', enterText:'Enter text to translate.', sameLanguage:'Source and target are the same.',
      translated:'Translation complete.', fixedReady:'Instant fixed phrase.', cached:'cache', detected:'detected', via:'via', direct:'direct', phrasebook:'fixed phrase', identity:'same language',
      phrasesKicker:'INSTANT PHRASEBOOK', phrasesTitle:'Phrasebook', modelFree:'MODEL-FREE', phraseHint:'Tap a phrase for an immediate fixed translation. Change the target language above at any time.',
      historyKicker:'LOCAL SESSION', historyTitle:'Recent translations', exportHistory:'Export', clearHistory:'Clear history', historyEmpty:'No translations stored yet.', historyScope:'Stored only in this browser profile. Translation text is not saved by the server.',
      packsKicker:'OFFLINE LANGUAGE PACKS', packsTitle:'Language packs', packsText:'English acts as the hub. Direct pairs are used when available; otherwise the route is shown as “via English”.',
      viewPackStatus:'View pack status', warningTitle:'Translation can be wrong.', warningText:'For emergencies, medication, consent, legal decisions or other critical information, use a qualified interpreter whenever possible and confirm meaning with the other person. Fixed phrases are not medical instructions.',
      footerLeft:'BOTHY TRANSLATOR · OFFLINE NMT + FIXED PHRASES', footerRight:'No Ollama · No cloud API · Local browser history',
      presentationTitle:'Show this translation', reply:'Reply / reverse', packDialogKicker:'MODEL STORAGE', packDialogTitle:'Offline language packs',
      packDialogIntro:'Free text uses small Argos-compatible translation packages. Install both directions for each language you need.', corePack:'CORE PACK', allPacks:'ALL LANGUAGES', allDirections:'20 English-hub directions',
      offlineInstallTitle:'Install a downloaded package', copyCommand:'Copy command', commandHint:'Tap any command card to copy it.', done:'Done',
      installed:'installed', missing:'missing', toEnglish:'to EN', fromEnglish:'from EN', directionsInstalled:'{count} / 20 hub directions',
      online:'online', offline:'offline', compactNmt:'compact NMT', unavailable:'unavailable', none:'none', loaded:'loaded', phrasesCount:'{count} fixed',
      copied:'Copied.', copyFailed:'Copy failed.', noResult:'There is no translation yet.', noSpeech:'No suitable local speech voice is available.',
      historyCleared:'Local history cleared.', historyExported:'History exported.', cancel:'Cancel', cancelling:'Cancelling…', cancelled:'Translation cancelled.', memoryReleased:'Translation models released from memory.', serviceFailed:'Translator service is unavailable. Fixed phrases still work.',
      missingPacks:'Missing offline package: {pairs}', runtimeMissing:'The compact translation runtime is incomplete.', requestFailed:'Translation failed',
      commandCopied:'Command copied.', packDataUnavailable:'Pack status is unavailable while the service is offline.', packVersion:'version', packLicense:'license', metadataHash:'metadata',
      category_emergency:'Emergency', category_medical:'Medical', category_field:'Field / travel', category_conversation:'Conversation',
      resultMeta:'{route} · {seconds}s', targetLanguage:'TARGET LANGUAGE'
    },
    de: {
      kicker:'OFFLINE-SPRACHKONSOLE', noOllama:'OHNE OLLAMA', languageBadge:'TOP 10 + DEUTSCH',
      title:'Übersetzen', subtitle:'Phrasen und Texte offline übersetzen. Alles bleibt auf deinem Bothy.',
      startTranslate:'Übersetzen', managePacks:'Sprachpakete', engineKicker:'LOKALE ENGINE', engineTitle:'Übersetzungsbereitschaft',
      checking:'Prüfe', readyStatus:'Bereit', limitedStatus:'Nur Phrasen', offlineStatus:'Dienst offline', busyStatus:'Übersetzt',
      serviceLabel:'Dienst', engineLabel:'Engine', packsLabel:'Richtungen', warmLabel:'Im Speicher', phrasesLabel:'Phrasenbuch', privacyLabel:'Datenschutz', privacyValue:'Nur lokal',
      engineNote:'Das Phrasenbuch reagiert sofort. Freitext benötigt die passenden Offline-Sprachpakete.', refresh:'Aktualisieren', releaseMemory:'Modelle freigeben',
      workbenchKicker:'FREITEXT', workbenchTitle:'Text übersetzen', routeWaiting:'Route wird nach Eingabe gewählt',
      fromLabel:'Von', toLabel:'Nach', automatic:'Automatisch erkennen', sourceTitle:'Ausgangstext', resultTitle:'Übersetzung',
      sourcePlaceholder:'Text eingeben oder einfügen…', resultPlaceholder:'Die Übersetzung erscheint hier.', clear:'Leeren', useOutput:'Ergebnis als Ausgangstext',
      copy:'Kopieren', speak:'Vorlesen', showLarge:'Groß anzeigen', waiting:'Wartet', translate:'Übersetzen',
      ready:'Phrasenbuch bereit. Die Freitext-Route wird beim Übersetzen geprüft.', translating:'Wird lokal übersetzt…', enterText:'Bitte Text zum Übersetzen eingeben.', sameLanguage:'Ausgangs- und Zielsprache sind gleich.',
      translated:'Übersetzung abgeschlossen.', fixedReady:'Sofortige feste Phrase.', cached:'Cache', detected:'erkannt', via:'über', direct:'direkt', phrasebook:'feste Phrase', identity:'gleiche Sprache',
      phrasesKicker:'SOFORT-PHRASENBUCH', phrasesTitle:'Sprachführer', modelFree:'OHNE MODELL', phraseHint:'Phrase antippen für eine sofortige feste Übersetzung. Die Zielsprache kann oben jederzeit geändert werden.',
      historyKicker:'LOKALE SITZUNG', historyTitle:'Letzte Übersetzungen', exportHistory:'Exportieren', clearHistory:'Verlauf leeren', historyEmpty:'Noch keine Übersetzungen gespeichert.', historyScope:'Nur in diesem Browserprofil gespeichert. Der Server speichert keine Übersetzungstexte.',
      packsKicker:'OFFLINE-SPRACHPAKETE', packsTitle:'Sprachpakete', packsText:'Englisch dient als Drehkreuz. Direkte Paare werden bevorzugt; andernfalls wird die Route „über Englisch“ angezeigt.',
      viewPackStatus:'Paketstatus öffnen', warningTitle:'Übersetzungen können falsch sein.', warningText:'Bei Notfällen, Medikamenten, Einwilligungen, rechtlichen Entscheidungen oder anderen kritischen Informationen möglichst qualifizierte Dolmetscher einsetzen und die Bedeutung mit der anderen Person bestätigen. Feste Phrasen sind keine medizinischen Anweisungen.',
      footerLeft:'BOTHY TRANSLATOR · OFFLINE-NMT + FESTE PHRASEN', footerRight:'Kein Ollama · Keine Cloud-API · Lokaler Browserverlauf',
      presentationTitle:'Diese Übersetzung zeigen', reply:'Antwort / umkehren', packDialogKicker:'MODELLSPEICHER', packDialogTitle:'Offline-Sprachpakete',
      packDialogIntro:'Freitext verwendet kleine Argos-kompatible Übersetzungspakete. Für jede benötigte Sprache beide Richtungen installieren.', corePack:'KERNPAKET', allPacks:'ALLE SPRACHEN', allDirections:'20 Englisch-Hub-Richtungen',
      offlineInstallTitle:'Heruntergeladenes Paket installieren', copyCommand:'Befehl kopieren', commandHint:'Befehlskarte antippen, um sie zu kopieren.', done:'Fertig',
      installed:'installiert', missing:'fehlt', toEnglish:'nach EN', fromEnglish:'von EN', directionsInstalled:'{count} / 20 Hub-Richtungen',
      online:'online', offline:'offline', compactNmt:'kompakte NMT', unavailable:'nicht verfügbar', none:'keine', loaded:'geladen', phrasesCount:'{count} fest',
      copied:'Kopiert.', copyFailed:'Kopieren fehlgeschlagen.', noResult:'Noch keine Übersetzung vorhanden.', noSpeech:'Keine passende lokale Sprachausgabe verfügbar.',
      historyCleared:'Lokaler Verlauf geleert.', historyExported:'Verlauf exportiert.', cancel:'Abbrechen', cancelling:'Wird abgebrochen…', cancelled:'Übersetzung abgebrochen.', memoryReleased:'Übersetzungsmodelle aus dem Speicher entfernt.', serviceFailed:'Der Übersetzerdienst ist nicht erreichbar. Feste Phrasen funktionieren weiterhin.',
      missingPacks:'Fehlendes Offline-Paket: {pairs}', runtimeMissing:'Die kompakte Übersetzungs-Laufzeit ist unvollständig.', requestFailed:'Übersetzung fehlgeschlagen',
      commandCopied:'Befehl kopiert.', packDataUnavailable:'Paketstatus ist bei offline geschaltetem Dienst nicht verfügbar.', packVersion:'Version', packLicense:'Lizenz', metadataHash:'Metadaten',
      category_emergency:'Notfall', category_medical:'Medizin', category_field:'Feld / Reise', category_conversation:'Gespräch',
      resultMeta:'{route} · {seconds}s', targetLanguage:'ZIELSPRACHE'
    }
  };

  const state = {
    uiLang: localStorage.getItem(LANG_KEY) === 'de' ? 'de' : 'en',
    languages: languageFallback,
    status: null,
    phrasebook: null,
    category: 'emergency',
    busy: false,
    cancelRequested: false,
    activeController: null,
    toastTimer: null
  };

  const $ = id => document.getElementById(id);
  const el = {
    sourceLang:$('sourceLang'), targetLang:$('targetLang'), sourceText:$('sourceText'), targetText:$('targetText'),
    charCount:$('charCount'), resultMeta:$('resultMeta'), translateButton:$('translateButton'), cancelTranslation:$('cancelTranslation'), swapLanguages:$('swapLanguages'),
    clearSource:$('clearSource'), useOutput:$('useOutput'), copyResult:$('copyResult'), speakResult:$('speakResult'), presentResult:$('presentResult'),
    liveMessage:$('liveMessage'), routeIndicator:$('routeIndicator'), phraseCategories:$('phraseCategories'), phraseGrid:$('phraseGrid'),
    historyList:$('historyList'), historyEmpty:$('historyEmpty'), exportHistory:$('exportHistory'), clearHistory:$('clearHistory'),
    enginePill:$('enginePill'), enginePillText:$('enginePillText'), serviceState:$('serviceState'), engineState:$('engineState'), packState:$('packState'),
    warmState:$('warmState'), phraseState:$('phraseState'), engineNote:$('engineNote'), refreshStatus:$('refreshStatus'), releaseMemory:$('releaseMemory'),
    packSummary:$('packSummary'), packTable:$('packTable'), packModal:$('packModal'), openPacks:$('openPacks'), openPacksBottom:$('openPacksBottom'), focusInput:$('focusInput'),
    presentationModal:$('presentationModal'), presentationLanguage:$('presentationLanguage'), presentationText:$('presentationText'),
    presentationSpeak:$('presentationSpeak'), presentationReply:$('presentationReply'), toast:$('toast')
  };

  function t(key, vars={}) {
    let value = (UI[state.uiLang] && UI[state.uiLang][key]) || UI.en[key] || key;
    Object.entries(vars).forEach(([name,replacement]) => { value = value.replaceAll(`{${name}}`, String(replacement)); });
    return value;
  }

  function language(code) { return state.languages.find(item => item.code === code); }
  function languageName(code) {
    if(code === 'auto') return t('automatic');
    const item = language(code);
    return item ? (state.uiLang === 'de' ? item.name_de : item.name_en) : code.toUpperCase();
  }
  function isRtl(code) { const item=language(code); return Boolean(item && item.rtl); }

  function applyUi() {
    document.documentElement.lang = state.uiLang;
    document.querySelectorAll('[data-ui]').forEach(node => { const key=node.dataset.ui; if(UI.en[key]) node.textContent=t(key); });
    document.querySelectorAll('[data-ui-placeholder]').forEach(node => { node.placeholder=t(node.dataset.uiPlaceholder); });
    renderLanguageOptions();
    renderPhraseCategories();
    renderPhrases();
    renderHistory();
    updateStatusUi();
    setTextDirection();
  }

  function setUiLanguage(lang) {
    state.uiLang = lang === 'de' ? 'de' : 'en';
    localStorage.setItem(LANG_KEY, state.uiLang);
    applyUi();
  }
  window.bothySetLanguage = setUiLanguage;

  function renderLanguageOptions() {
    const savedSource = el.sourceLang.value || localStorage.getItem(SOURCE_KEY) || 'auto';
    const savedTarget = el.targetLang.value || localStorage.getItem(TARGET_KEY) || (state.uiLang === 'de' ? 'en' : 'de');
    el.sourceLang.textContent='';
    const auto=document.createElement('option'); auto.value='auto'; auto.textContent=t('automatic'); el.sourceLang.appendChild(auto);
    state.languages.forEach(item => {
      const option=document.createElement('option'); option.value=item.code; option.textContent=languageName(item.code); el.sourceLang.appendChild(option);
    });
    el.targetLang.textContent='';
    state.languages.forEach(item => {
      const option=document.createElement('option'); option.value=item.code; option.textContent=languageName(item.code); el.targetLang.appendChild(option);
    });
    el.sourceLang.value=[...el.sourceLang.options].some(o=>o.value===savedSource)?savedSource:'auto';
    el.targetLang.value=[...el.targetLang.options].some(o=>o.value===savedTarget)?savedTarget:(state.uiLang==='de'?'en':'de');
  }

  function updateCounter(){ el.charCount.textContent=`${el.sourceText.value.length} / ${el.sourceText.maxLength}`; }
  function setTextDirection(){
    const source=el.sourceLang.value; const target=el.targetLang.value;
    el.sourceText.dir=source==='auto'?'auto':(isRtl(source)?'rtl':'ltr');
    el.targetText.dir=isRtl(target)?'rtl':'ltr';
    el.presentationText.dir=isRtl(target)?'rtl':'ltr';
  }

  function setLive(message, kind='') {
    const span=el.liveMessage.querySelector('span:last-child'); span.textContent=message;
    el.liveMessage.className=`tr-live-message${kind?` is-${kind}`:''}`;
  }
  function setRoute(message, kind='') {
    el.routeIndicator.querySelector('span:last-child').textContent=message;
    el.routeIndicator.className=`tr-route-indicator${kind?` is-${kind}`:''}`;
  }
  function setPill(kind, message) {
    el.enginePill.className=`tr-status-pill is-${kind}`;
    el.enginePillText.textContent=message;
  }

  function setBusy(value) {
    state.busy=value;
    el.translateButton.disabled=value;
    el.cancelTranslation.hidden=!value;
    el.cancelTranslation.disabled=false;
    el.swapLanguages.disabled=value;
    el.sourceLang.disabled=value;
    el.targetLang.disabled=value;
    if(value) setPill('checking',t('busyStatus'));
    else updateStatusUi();
  }

  async function fetchJson(url, options={}, timeout=12000) {
    const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),timeout);
    try {
      const response=await fetch(url,{cache:'no-store',...options,signal:controller.signal});
      const text=await response.text(); let data={};
      try{data=text?JSON.parse(text):{};}catch(_){data={error:text||`HTTP ${response.status}`};}
      if(!response.ok){const error=new Error(data.error||`HTTP ${response.status}`);error.status=response.status;error.data=data;throw error;}
      return data;
    } finally { clearTimeout(timer); }
  }

  async function loadPhrasebook() {
    try { state.phrasebook=await fetchJson(`${API}/phrases`,{},8000); }
    catch(_) {
      try { state.phrasebook=await fetchJson('assets/phrasebook.json',{},5000); }
      catch(error) { state.phrasebook={categories:[],phrases:[]}; console.error(error); }
    }
    if(Array.isArray(state.phrasebook.languages) && state.phrasebook.languages.length) state.languages=state.phrasebook.languages;
    renderLanguageOptions(); renderPhraseCategories(); renderPhrases(); updateStatusUi();
  }

  async function refreshStatus(silent=false) {
    try {
      const data=await fetchJson(`${API}/status`,{},8000);
      state.status=data;
      if(Array.isArray(data.languages)&&data.languages.length) state.languages=data.languages;
      if(!silent) setLive(state.busy?t('translating'):t('ready'),state.busy?'working':'ok');
    } catch(error) {
      state.status=null;
      if(!silent) setLive(t('serviceFailed'),'error');
    }
    renderLanguageOptions(); updateStatusUi(); renderPackTable();
  }

  function updateStatusUi() {
    const status=state.status;
    const localPhraseCount=(state.phrasebook&&state.phrasebook.phrases||[]).length;
    if(!status) {
      el.serviceState.textContent=t('offline'); el.engineState.textContent=t('unavailable'); el.packState.textContent='--'; el.warmState.textContent=t('none');
      el.phraseState.textContent=t('phrasesCount',{count:localPhraseCount}); el.packSummary.textContent=t('packDataUnavailable');
      setPill('offline',t('offlineStatus')); el.releaseMemory.disabled=true; return;
    }
    el.serviceState.textContent=t('online');
    el.engineState.textContent=status.free_text_enabled===false?t('limitedStatus'):(status.dependencies&&Object.values(status.dependencies).every(Boolean)?t('compactNmt'):t('unavailable'));
    el.packState.textContent=String(status.package_count||0);
    const worker=status.worker||{}; const memory=worker.memory_mib==null?null:Number(worker.memory_mib); el.warmState.textContent=worker.alive?`${worker.route||t('loaded')}${Number.isFinite(memory)?` · ${memory.toFixed(1)} MiB`:''}`:t('none');
    el.phraseState.textContent=t('phrasesCount',{count:status.phrase_count||localPhraseCount});
    const hubCount=(status.pack_matrix||[]).reduce((sum,row)=>sum+Number(Boolean(row.to_english))+Number(Boolean(row.from_english)),0);
    el.packSummary.textContent=t('directionsInstalled',{count:hubCount});
    el.releaseMemory.disabled=!worker.alive;
    if(state.busy||status.busy) setPill('checking',t('busyStatus'));
    else if(status.free_text_ready) setPill('online',t('readyStatus'));
    else setPill('limited',t('limitedStatus'));
  }

  function renderPhraseCategories() {
    if(!el.phraseCategories) return;
    const categories=(state.phrasebook&&state.phrasebook.categories)||['emergency','medical','field','conversation'];
    el.phraseCategories.textContent='';
    categories.forEach(category=>{
      const button=document.createElement('button'); button.type='button'; button.dataset.category=category;
      button.classList.toggle('active',state.category===category); button.textContent=t(`category_${category}`); el.phraseCategories.appendChild(button);
    });
  }

  function renderPhrases() {
    el.phraseGrid.textContent='';
    const phrases=((state.phrasebook&&state.phrasebook.phrases)||[]).filter(item=>item.category===state.category);
    phrases.forEach((phrase,index)=>{
      const button=document.createElement('button'); button.type='button'; button.className='tr-phrase-card'; button.dataset.phrase=phrase.id;
      const label=document.createElement('span'); label.textContent=String(index+1).padStart(2,'0');
      const text=document.createElement('strong'); text.textContent=(phrase.translations&&phrase.translations[state.uiLang])||(phrase.translations&&phrase.translations.en)||phrase.id;
      button.append(label,text); el.phraseGrid.appendChild(button);
    });
  }

  function phraseById(id){return ((state.phrasebook&&state.phrasebook.phrases)||[]).find(item=>item.id===id);}
  function loadPhrase(id) {
    const phrase=phraseById(id); if(!phrase)return;
    const source=state.uiLang; const target=el.targetLang.value;
    const input=phrase.translations[source]||phrase.translations.en; const output=phrase.translations[target]||'';
    el.sourceLang.value=source; el.sourceText.value=input; el.targetText.value=output;
    localStorage.setItem(SOURCE_KEY,source); updateCounter(); setTextDirection();
    el.resultMeta.textContent=t('phrasebook'); setRoute(`${languageName(source)} → ${languageName(target)} · ${t('phrasebook')}`,'ready'); setLive(t('fixedReady'),'ok');
    addHistory({source,target,input,output,route:'phrasebook',fixed:true,time:Date.now()});
    el.targetText.scrollIntoView({behavior:'smooth',block:'nearest'});
  }

  function normalizeHistoryEntry(value){
    if(!value||typeof value!=='object')return null;
    const source=String(value.source||'auto');const target=String(value.target||'');
    if(!(source==='auto'||state.languages.some(item=>item.code===source))||!state.languages.some(item=>item.code===target))return null;
    const input=String(value.input||'').trim().slice(0,1500);const output=String(value.output||'').trim().slice(0,4000);
    if(!input||!output)return null;
    const time=Number(value.time);
    return{source,target,input,output,route:String(value.route||'').slice(0,80),fixed:Boolean(value.fixed),time:Number.isFinite(time)&&time>0?time:Date.now()};
  }
  function saveHistory(items){
    const entries=(Array.isArray(items)?items:[]).map(normalizeHistoryEntry).filter(Boolean).slice(0,MAX_HISTORY);
    try{localStorage.setItem(HISTORY_KEY,JSON.stringify({schema:HISTORY_SCHEMA,updated_at:new Date().toISOString(),entries}));}catch(error){console.warn('Translator history could not be saved',error);}
    return entries;
  }
  function readHistory(){
    let raw=null;let migrated=false;
    try{raw=JSON.parse(localStorage.getItem(HISTORY_KEY)||'null');}catch(_){}
    let entries=raw&&raw.schema===HISTORY_SCHEMA&&Array.isArray(raw.entries)?raw.entries:null;
    if(!entries){try{const legacy=JSON.parse(localStorage.getItem(LEGACY_HISTORY_KEY)||'[]');entries=Array.isArray(legacy)?legacy:[];migrated=entries.length>0;}catch(_){entries=[];}}
    const clean=(entries||[]).map(normalizeHistoryEntry).filter(Boolean).slice(0,MAX_HISTORY);
    if(migrated||clean.length!==(entries||[]).length)saveHistory(clean);
    return clean;
  }
  function addHistory(item){if(!item.output)return;const items=readHistory().filter(old=>!(old.input===item.input&&old.target===item.target));items.unshift(item);saveHistory(items);renderHistory();}
  function exportHistory(){
    const payload={format:'bothy-translator-history',schema:HISTORY_SCHEMA,exported_at:new Date().toISOString(),entries:readHistory()};
    const blob=new Blob([JSON.stringify(payload,null,2)+'\n'],{type:'application/json'});const url=URL.createObjectURL(blob);
    const link=document.createElement('a');link.href=url;link.download=`bothy-translator-history-${new Date().toISOString().slice(0,10)}.json`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(t('historyExported'));
  }
  function renderHistory(){
    const items=readHistory(); el.historyList.textContent=''; el.historyEmpty.hidden=items.length>0;
    items.forEach((item,index)=>{
      const button=document.createElement('button');button.type='button';button.className='tr-history-item';button.dataset.history=String(index);
      const strong=document.createElement('strong');strong.textContent=item.output;
      const meta=document.createElement('span');const route=document.createElement('em');route.textContent=`${String(item.source).toUpperCase()} → ${String(item.target).toUpperCase()}`;
      const time=document.createElement('time');time.textContent=new Date(item.time||Date.now()).toLocaleTimeString(state.uiLang==='de'?'de-DE':'en-GB',{hour:'2-digit',minute:'2-digit'});
      meta.append(route,time);button.append(strong,meta);el.historyList.appendChild(button);
    });
  }
  function loadHistory(index){const item=readHistory()[index];if(!item)return;el.sourceLang.value=item.source;el.targetLang.value=item.target;el.sourceText.value=item.input;el.targetText.value=item.output;updateCounter();setTextDirection();setRoute(`${languageName(item.source)} → ${languageName(item.target)} · ${item.route||''}`,'ready');setLive(t('translated'),'ok');}

  function renderPackTable() {
    el.packTable.textContent='';
    const matrix=state.status&&state.status.pack_matrix;
    if(!Array.isArray(matrix)){
      const empty=document.createElement('div');empty.className='tr-history-empty';empty.textContent=t('packDataUnavailable');el.packTable.appendChild(empty);return;
    }
    const packages=Array.isArray(state.status&&state.status.packages)?state.status.packages:[];
    matrix.forEach(row=>{
      const wrapper=document.createElement('div');wrapper.className='tr-pack-row';
      const name=document.createElement('strong');name.textContent=`${languageName(row.code)} · ${String(row.code).toUpperCase()}`;
      const incoming=document.createElement('span');incoming.className=`tr-pack-direction${row.to_english?' is-installed':''}`;incoming.innerHTML=`<i></i>${t('toEnglish')}`;
      const outgoing=document.createElement('span');outgoing.className=`tr-pack-direction${row.from_english?' is-installed':''}`;outgoing.innerHTML=`<i></i>${t('fromEnglish')}`;
      wrapper.append(name,incoming,outgoing);
      const related=packages.filter(item=>(item.from===row.code&&item.to==='en')||(item.from==='en'&&item.to===row.code));
      if(related.length){const meta=document.createElement('div');meta.className='tr-pack-meta';related.forEach(item=>{const part=document.createElement('span');const hash=String(item.metadata_sha256||'').slice(0,12)||'--';part.textContent=`${String(item.from).toUpperCase()}→${String(item.to).toUpperCase()} · ${t('packVersion')} ${item.version||'--'} · ${t('packLicense')} ${item.license||'unknown'} · ${t('metadataHash')} ${hash}`;meta.appendChild(part);});wrapper.appendChild(meta);}
      el.packTable.appendChild(wrapper);
    });
  }

  function formatPairs(pairs){return (pairs||[]).map(pair=>`${String(pair.from).toUpperCase()}→${String(pair.to).toUpperCase()}`).join(', ');}
  function routeDescription(result){
    const route=result.route||`${String(result.source).toUpperCase()} → ${String(result.target).toUpperCase()}`;
    const tag=result.route_type==='phrasebook'?t('phrasebook'):result.route_type==='pivot'?t('via'):result.route_type==='direct'?t('direct'):result.route_type==='identity'?t('identity'):'';
    return tag?`${route} · ${tag}`:route;
  }

  async function translate() {
    const input=el.sourceText.value.trim(); if(!input){setLive(t('enterText'),'error');el.sourceText.focus();return;}
    const source=el.sourceLang.value,target=el.targetLang.value;
    if(source!=='auto'&&source===target){setLive(t('sameLanguage'),'error');return;}
    state.cancelRequested=false;state.activeController=new AbortController();
    setBusy(true);setLive(t('translating'),'working');setRoute(t('translating'),'');el.resultMeta.textContent=t('translating');el.targetText.value='';
    const started=performance.now();
    try{
      const response=await fetch(`${API}/translate-stream`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:input,source,target}),cache:'no-store',signal:state.activeController.signal});
      if(!response.ok){let data={};try{data=await response.json();}catch(_){}const error=new Error(data.error||`HTTP ${response.status}`);error.status=response.status;error.data=data;throw error;}
      if(!response.body) throw new Error('Streaming response is unavailable');
      const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',segments=[],doneResult=null;
      while(true){
        const chunk=await reader.read(); if(chunk.done)break; buffer+=decoder.decode(chunk.value,{stream:true});
        const lines=buffer.split('\n');buffer=lines.pop()||'';
        for(const line of lines){
          if(!line.trim())continue; const event=JSON.parse(line);
          if(event.event==='segment'){segments[Number(event.index)||0]=String(event.text||'');el.targetText.value=segments.join('');setTextDirection();}
          else if(event.event==='done'){doneResult=event;}
          else if(event.event==='cancelled'){const error=new Error(event.error||t('cancelled'));error.data={...event,cancelled:true};throw error;}
          else if(event.event==='error'){const error=new Error(event.error||t('requestFailed'));error.status=event.status;error.data=event;throw error;}
        }
      }
      if(buffer.trim()){const event=JSON.parse(buffer);if(event.event==='done')doneResult=event;else if(event.event==='cancelled'){const error=new Error(event.error||t('cancelled'));error.data={...event,cancelled:true};throw error;}else if(event.event==='error'){const error=new Error(event.error);error.data=event;throw error;}}
      if(!doneResult||!doneResult.translation)throw new Error('Empty translation response');
      el.targetText.value=String(doneResult.translation);setTextDirection();
      const seconds=Number(doneResult.request_seconds||doneResult.duration_seconds||((performance.now()-started)/1000));
      const route=routeDescription(doneResult);el.resultMeta.textContent=t('resultMeta',{route,seconds:seconds.toFixed(1)});setRoute(route,'ready');
      let message=t('translated');if(doneResult.fixed_phrase)message=t('fixedReady');else if(doneResult.cached)message+=` · ${t('cached')}`;
      if(doneResult.detection&&doneResult.detection.language)message+=` · ${languageName(doneResult.detection.language)} ${t('detected')}`;
      setLive(message,'ok');
      if(doneResult.source&&doneResult.source!=='auto'&&el.sourceLang.value==='auto') el.sourceText.dir=isRtl(doneResult.source)?'rtl':'ltr';
      addHistory({source:doneResult.source||source,target,input,output:doneResult.translation,route:doneResult.route_type||'',fixed:Boolean(doneResult.fixed_phrase),time:Date.now()});
    }catch(error){
      const data=error.data||{};
      if(state.cancelRequested||error.name==='AbortError'||data.cancelled){setLive(t('cancelled'),'ok');setRoute(t('routeWaiting'),'');el.resultMeta.textContent=t('cancelled');}
      else if(Array.isArray(data.missing_pairs)){const pairs=formatPairs(data.missing_pairs);setLive(t('missingPacks',{pairs}),'error');setRoute(pairs,'error');openPackModal();el.resultMeta.textContent=t('waiting');}
      else if(data.dependencies){setLive(t('runtimeMissing'),'error');el.resultMeta.textContent=t('waiting');}
      else{setLive(`${t('requestFailed')}: ${error.message}`,'error');el.resultMeta.textContent=t('waiting');}
    }finally{state.activeController=null;setBusy(false);refreshStatus(true);}
  }

  async function cancelActiveTranslation(){
    if(!state.busy)return;
    state.cancelRequested=true;el.cancelTranslation.disabled=true;setLive(t('cancelling'),'working');
    if(state.activeController)state.activeController.abort();
    try{await fetchJson(`${API}/cancel`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'},6000);}catch(_){}
  }

  function swapLanguages(moveText=true){
    const source=el.sourceLang.value,target=el.targetLang.value;
    if(source==='auto'){el.sourceLang.value=target;el.targetLang.value=target===state.uiLang?(target==='en'?'de':'en'):state.uiLang;}
    else{el.sourceLang.value=target;el.targetLang.value=source;}
    if(moveText&&el.targetText.value){const old=el.sourceText.value;el.sourceText.value=el.targetText.value;el.targetText.value=old;}
    localStorage.setItem(SOURCE_KEY,el.sourceLang.value);localStorage.setItem(TARGET_KEY,el.targetLang.value);updateCounter();setTextDirection();setRoute(t('routeWaiting'),'');
  }

  async function copyText(text){
    if(!text)return false;
    try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(text);return true;}}catch(_){}
    const helper=document.createElement('textarea');helper.value=text;helper.setAttribute('readonly','');helper.style.position='fixed';helper.style.opacity='0';document.body.appendChild(helper);helper.select();let ok=false;try{ok=document.execCommand('copy');}catch(_){}helper.remove();return ok;
  }
  function speak(text,code){if(!text){toast(t('noResult'));return;}if(!('speechSynthesis'in window)){toast(t('noSpeech'));return;}const item=language(code);const utterance=new SpeechSynthesisUtterance(text);utterance.lang=item?item.speech:'en-US';utterance.rate=.9;const voices=speechSynthesis.getVoices();const exact=voices.find(v=>v.lang.toLowerCase()===utterance.lang.toLowerCase())||voices.find(v=>v.lang.toLowerCase().startsWith(utterance.lang.slice(0,2).toLowerCase()));if(exact)utterance.voice=exact;speechSynthesis.cancel();speechSynthesis.speak(utterance);}
  function toast(message){clearTimeout(state.toastTimer);el.toast.textContent=message;el.toast.hidden=false;state.toastTimer=setTimeout(()=>{el.toast.hidden=true;},2800);}

  function openPresentation(){const text=el.targetText.value.trim();if(!text){toast(t('noResult'));return;}el.presentationLanguage.textContent=`${t('targetLanguage')} · ${languageName(el.targetLang.value).toUpperCase()}`;el.presentationText.textContent=text;setTextDirection();el.presentationModal.hidden=false;el.presentationModal.setAttribute('aria-hidden','false');document.body.style.overflow='hidden';}
  function closePresentation(){el.presentationModal.hidden=true;el.presentationModal.setAttribute('aria-hidden','true');document.body.style.overflow='';}
  let packJob;
  let packPoll;
  let packRevision = 0;
  const packProgress = $('packDownloadStatus');
  const packConfirm = $('packDownloadConfirm');
  const packButtons = [...document.querySelectorAll('[data-pack-group]')];
  const packText = (en, de) => document.documentElement.lang === 'de' ? de : en;
  function showPackJob(job) {
    packJob = job;
    clearTimeout(packPoll);
    const active = ['estimating', 'downloading'].includes(job.state);
    packButtons.forEach(button => { button.disabled = active; });
    packConfirm.hidden = job.state !== 'estimated' || !job.total;
    const size = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 }).format(job.bytes / 1048576);
    const messages = {
      estimating: packText('Checking download size…', 'Downloadgröße wird geprüft…'),
      estimated: job.total
        ? packText(`${job.total} missing directions · ${size} MiB download`, `${job.total} fehlende Richtungen · ${size} MiB Download`)
        : packText('All directions in this pack are installed.', 'Alle Richtungen dieses Pakets sind installiert.'),
      downloading: packText(`Installing ${job.direction || ''} · ${job.completed} of ${job.total}`, `Installation ${job.direction || ''} · ${job.completed} von ${job.total}`),
      complete: packText('Language packs installed.', 'Sprachpakete installiert.'),
      error: job.error,
    };
    packProgress.textContent = messages[job.state] || '';
    packProgress.parentElement.hidden = !job.state;
    if (active && !el.packModal.hidden) packPoll = setTimeout(pollPackJob, 1500);
    if (job.state === 'complete' || job.state === 'error') refreshStatus(true);
  }
  async function packRequest(action, payload = {}, prompt = true) {
    const revision = ++packRevision;
    try {
      const result = await window.BothyProtectedAPI.request('/translator/packs/' + action, {
        body: JSON.stringify(payload), prompt,
      });
      if (revision === packRevision) showPackJob(result.job);
    } catch (error) {
      if (revision !== packRevision) return;
      if (action === 'status' && error.authenticationRequired) return;
      showPackJob({state:'error', error:error.message});
    }
  }
  function pollPackJob() { return packRequest('status', {}, false); }
  packButtons.forEach(button => button.addEventListener('click', () => {
    if (packButtons.some(button => button.disabled)) return;
    packButtons.forEach(button => { button.disabled = true; });
    packConfirm.hidden = true;
    packRequest('estimate', {group:button.dataset.packGroup});
  }));
  packConfirm.addEventListener('click', () => {
    packConfirm.hidden = true;
    packButtons.forEach(button => { button.disabled = true; });
    packRequest('download', {id:packJob.id});
  });


  function openPackModal(){renderPackTable();el.packModal.hidden=false;el.packModal.setAttribute('aria-hidden','false');document.body.style.overflow='hidden';pollPackJob();}
  function closePackModal(){clearTimeout(packPoll);el.packModal.hidden=true;el.packModal.setAttribute('aria-hidden','true');document.body.style.overflow='';}

  async function releaseMemory(){try{if(!window.BothyProtectedAPI)throw new Error('Protected controls are unavailable. Reload the page.');await window.BothyProtectedAPI.request('/translator/worker/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});toast(t('memoryReleased'));await refreshStatus(true);}catch(error){toast(error&&error.authenticationRequired?window.BothyProtectedAPI.authMessage():error.message);}}

  function bindEvents(){
    el.sourceText.addEventListener('input',updateCounter);
    el.sourceText.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();translate();}});
    el.sourceLang.addEventListener('change',()=>{localStorage.setItem(SOURCE_KEY,el.sourceLang.value);setTextDirection();setRoute(t('routeWaiting'),'');});
    el.targetLang.addEventListener('change',()=>{localStorage.setItem(TARGET_KEY,el.targetLang.value);setTextDirection();setRoute(t('routeWaiting'),'');renderPhrases();});
    el.swapLanguages.addEventListener('click',()=>swapLanguages(true));el.translateButton.addEventListener('click',translate);el.cancelTranslation.addEventListener('click',cancelActiveTranslation);
    el.clearSource.addEventListener('click',()=>{el.sourceText.value='';el.targetText.value='';updateCounter();el.resultMeta.textContent=t('waiting');setRoute(t('routeWaiting'),'');setLive(t('ready'),'ok');el.sourceText.focus();});
    el.useOutput.addEventListener('click',()=>{if(!el.targetText.value.trim()){toast(t('noResult'));return;}const prior=el.sourceLang.value;el.sourceText.value=el.targetText.value;el.sourceLang.value=el.targetLang.value;el.targetLang.value=prior==='auto'?(el.sourceLang.value==='en'?'de':'en'):prior;el.targetText.value='';updateCounter();setTextDirection();setRoute(t('routeWaiting'),'');el.sourceText.focus();});
    el.copyResult.addEventListener('click',async()=>toast(await copyText(el.targetText.value)?t('copied'):t('copyFailed')));
    el.speakResult.addEventListener('click',()=>speak(el.targetText.value,el.targetLang.value));el.presentResult.addEventListener('click',openPresentation);
    el.phraseCategories.addEventListener('click',event=>{const button=event.target.closest('[data-category]');if(!button)return;state.category=button.dataset.category;renderPhraseCategories();renderPhrases();});
    el.phraseGrid.addEventListener('click',event=>{const button=event.target.closest('[data-phrase]');if(button)loadPhrase(button.dataset.phrase);});
    el.historyList.addEventListener('click',event=>{const button=event.target.closest('[data-history]');if(button)loadHistory(Number(button.dataset.history));});
    el.exportHistory.addEventListener('click',exportHistory);el.clearHistory.addEventListener('click',()=>{saveHistory([]);renderHistory();toast(t('historyCleared'));});
    el.refreshStatus.addEventListener('click',()=>refreshStatus(false));el.releaseMemory.addEventListener('click',releaseMemory);
    el.focusInput.addEventListener('click',()=>{el.sourceText.scrollIntoView({behavior:'smooth',block:'center'});el.sourceText.focus();});
    el.openPacks.addEventListener('click',openPackModal);el.openPacksBottom.addEventListener('click',openPackModal);
    document.addEventListener('click',async event=>{
      if(event.target.closest('[data-close-presentation]'))closePresentation();
      if(event.target.closest('[data-close-packs]'))closePackModal();
      const command=event.target.closest('[data-copy-command]');if(command){toast(await copyText(command.dataset.copyCommand)?t('commandCopied'):t('copyFailed'));}
    });
    document.addEventListener('keydown',event=>{if(event.key==='Escape'){closePresentation();closePackModal();}});
    el.presentationSpeak.addEventListener('click',()=>speak(el.presentationText.textContent,el.targetLang.value));
    el.presentationReply.addEventListener('click',()=>{closePresentation();swapLanguages(false);el.sourceText.value=el.targetText.value;el.targetText.value='';updateCounter();setTextDirection();el.sourceText.focus();});
  }

  async function boot(){
    renderLanguageOptions();applyUi();bindEvents();updateCounter();setTextDirection();renderHistory();
    await Promise.all([loadPhrasebook(),refreshStatus(true)]);
    setLive(state.status?t('ready'):t('serviceFailed'),state.status?'ok':'error');
    setInterval(()=>refreshStatus(true),30000);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
