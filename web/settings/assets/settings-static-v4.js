/* BOTHY_SETTINGS_STATIC_V4
   BOTHY_RELEASE7A1_OPERATIONS_RADIO_FIX_V1
   Category switching and translation only. The page structure is already final in HTML. */
(function(){
  'use strict';
  if(window.__BOTHY_SETTINGS_STATIC_V4__) return;
  window.__BOTHY_SETTINGS_STATIC_V4__=true;
  const KEY='bothy.settings.category.v4';
  const LEGACY_KEY='bothy.settings.category.v3';
  const FALLBACK_ORDER=['overview','power','services','display','appearance','input','maintenance','operations','backup'];
  const COPY={
    en:{
      kicker:'SYSTEM CONTROL',title:'Settings',intro:'Power, connections, looks and backups.',local:'Local controls',
      overview:'Overview',overviewSub:'Status and shortcuts',overviewDesc:'How the Bothy is doing right now.',
      power:'Power + radios',powerSub:'Profiles and connectivity',powerDesc:'How fast the Bothy works, Wi-Fi and Bluetooth.',
      services:'Services',servicesSub:'What runs in the background',servicesDesc:'Start or stop the Bothy services you use.',
      display:'Display',displaySub:'Screen and start page',displayDesc:'Brightness, start page and zoom of the Bothy’s own screen.',
      appearance:'Appearance',appearanceSub:'Themes and layout',appearanceDesc:'Colours, spacing and contrast.',
      input:'Input',inputSub:'Trackpad controls',inputDesc:'Pointer speed, scrolling speed and scrolling direction.',
      maintenance:'Maintenance',maintenanceSub:'Backups and shutdown',maintenanceDesc:'Restart parts of the Bothy, or all of it.',
      updates:'Updates',updatesSub:'Bothy releases',updatesDesc:'Look for a new Bothy version on GitHub.',
      operations:'Operations',operationsSub:'Health and recovery',operationsDesc:'How the Bothy has been running, a report for support, and what was changed.',
      current:'Selected'
    },
    de:{
      kicker:'SYSTEMSTEUERUNG',title:'Einstellungen',intro:'Energie, Verbindungen, Aussehen und Sicherungen.',local:'Lokale Steuerung',
      overview:'Übersicht',overviewSub:'Status und Schnellzugriff',overviewDesc:'So geht es dem Bothy gerade.',
      power:'Energie + Funk',powerSub:'Profile und Verbindungen',powerDesc:'Wie schnell der Bothy arbeitet, WLAN und Bluetooth.',
      services:'Dienste',servicesSub:'Was im Hintergrund läuft',servicesDesc:'Bothy-Dienste starten oder stoppen.',
      display:'Anzeige',displaySub:'Bildschirm und Startseite',displayDesc:'Helligkeit, Startseite und Zoom am Bildschirm des Bothy.',
      appearance:'Darstellung',appearanceSub:'Design und Layout',appearanceDesc:'Farben, Abstände und Kontrast.',
      input:'Eingabe',inputSub:'Trackpad-Steuerung',inputDesc:'Zeigergeschwindigkeit, Scrolltempo und Scrollrichtung.',
      maintenance:'Wartung',maintenanceSub:'Backups und Ausschalten',maintenanceDesc:'Teile des Bothy neu starten, oder alles.',
      updates:'Updates',updatesSub:'Bothy-Releases',updatesDesc:'Auf GitHub nach einer neuen Bothy-Version suchen.',
      operations:'Betrieb',operationsSub:'Zustand und Wiederherstellung',operationsDesc:'Wie der Bothy gelaufen ist, ein Bericht für die Fehlersuche und was geändert wurde.',
      current:'Ausgewählt'
    }
  };

  function language(){
    try{
      return String(localStorage.getItem('bothy.lang')||document.documentElement.lang||navigator.language||'en').toLowerCase().startsWith('de')?'de':'en';
    }catch(_){return'en';}
  }

  function categoryOrder(){
    const found=Array.from(document.querySelectorAll('[data-settings-category-target]'))
      .map(button=>String(button.dataset.settingsCategoryTarget||'').trim())
      .filter(Boolean);
    return found.length?Array.from(new Set(found)):FALLBACK_ORDER.slice();
  }

  function translated(key){
    const table=COPY[language()]||COPY.en;
    return Object.prototype.hasOwnProperty.call(table,key)?table[key]:null;
  }

  function replaceIfKnown(element,key){
    const value=translated(key);
    if(element&&value!==null) element.replaceChildren(value);
  }

  function updateLanguage(){
    replaceIfKnown(document.querySelector('[data-sl4-kicker]'),'kicker');
    replaceIfKnown(document.querySelector('[data-sl4-title]'),'title');
    replaceIfKnown(document.querySelector('[data-sl4-intro]'),'intro');
    replaceIfKnown(document.querySelector('[data-sl4-local]'),'local');
    for(const id of categoryOrder()){
      const button=document.querySelector(`[data-settings-category-target="${id}"]`);
      const pane=document.querySelector(`[data-settings-category="${id}"]`);
      const title=translated(id);
      const subtitle=translated(id+'Sub');
      const description=translated(id+'Desc');
      if(button){
        if(title!==null) button.querySelector('strong')?.replaceChildren(title);
        if(subtitle!==null) button.querySelector('small')?.replaceChildren(subtitle);
        if(title!==null) button.setAttribute('aria-label',title);
      }
      if(pane){
        if(title!==null) pane.querySelector('.settings-pane-heading-v3 h2')?.replaceChildren(title);
        if(description!==null) pane.querySelector('.settings-pane-heading-v3 p')?.replaceChildren(description);
        replaceIfKnown(pane.querySelector('.settings-pane-badge-v3'),'current');
      }
    }
  }

  function activate(id,writeHash=true){
    const order=categoryOrder();
    if(!order.includes(id)) id=order[0]||'overview';
    document.querySelectorAll('[data-settings-category]').forEach(pane=>{
      const on=pane.dataset.settingsCategory===id;
      pane.classList.toggle('active',on);
      pane.setAttribute('aria-hidden',on?'false':'true');
    });
    document.querySelectorAll('[data-settings-category-target]').forEach(button=>{
      const on=button.dataset.settingsCategoryTarget===id;
      button.classList.toggle('active',on);
      if(on) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    });
    try{localStorage.setItem(KEY,id);}catch(_){}
    if(writeHash&&history.replaceState) history.replaceState(null,'','#'+id);
    const pane=document.querySelector(`[data-settings-category="${id}"]`);
    pane?.scrollTo({top:0,behavior:'instant'});
    // On a phone on its side the page scrolls as a whole: picked from the end of the menu, a category would start
    // above the window.
    if(pane&&pane.getBoundingClientRect().top<0) pane.scrollIntoView({block:'start',behavior:'instant'});
  }

  function boot(){
    document.querySelectorAll('[data-settings-category-target]').forEach(button=>{
      button.addEventListener('click',()=>activate(button.dataset.settingsCategoryTarget));
    });
    const order=categoryOrder();
    let initial=(location.hash||'').replace(/^#/,'');
    if(!order.includes(initial)){
      try{initial=localStorage.getItem(KEY)||localStorage.getItem(LEGACY_KEY)||order[0]||'overview';}
      catch(_){initial=order[0]||'overview';}
    }
    updateLanguage();
    activate(initial,false);
    window.addEventListener('bothyLanguageChanged',updateLanguage);
    document.addEventListener('click',event=>{if(event.target.closest('.cf-lang [data-lang]'))setTimeout(updateLanguage,0);});
    window.addEventListener('hashchange',()=>{
      const id=(location.hash||'').replace(/^#/,'');
      if(categoryOrder().includes(id)) activate(id,false);
    });
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
