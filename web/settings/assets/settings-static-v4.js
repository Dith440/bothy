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
      kicker:'SYSTEM CONTROL',title:'Settings',intro:'Make the deck work for you. Manage power, connections and preferences.',local:'Local controls',
      overview:'Overview',overviewSub:'Status and shortcuts',overviewDesc:'Live system information and the most-used actions.',
      power:'Power + radios',powerSub:'Profiles and connectivity',powerDesc:'Performance modes, Wi-Fi and Bluetooth controls.',
      services:'Services',servicesSub:'Background modules',servicesDesc:'Start or stop the Bothy services you use.',
      display:'Display',displaySub:'Screen and kiosk',displayDesc:'Brightness, screen power, kiosk target and zoom.',
      appearance:'Appearance',appearanceSub:'Themes and layout',appearanceDesc:'Colors, spacing, contrast and interface profiles.',
      input:'Input',inputSub:'Trackpad controls',inputDesc:'Pointer speed, scrolling speed and scrolling direction.',
      maintenance:'Maintenance',maintenanceSub:'Backups and shutdown',maintenanceDesc:'Safe maintenance actions, activity log and power control.',
      updates:'Updates',updatesSub:'Bothy releases',updatesDesc:'Check GitHub for the latest stable Bothy release.',
      operations:'Operations',operationsSub:'Health and recovery',operationsDesc:'Read-only health history, external recovery and privacy-filtered diagnostics.',
      current:'Selected'
    },
    de:{
      kicker:'SYSTEMSTEUERUNG',title:'Einstellungen',intro:'Passe dein Deck an. Verwalte Energie, Verbindungen und Einstellungen.',local:'Lokale Steuerung',
      overview:'Übersicht',overviewSub:'Status und Schnellzugriff',overviewDesc:'Live-Systeminformationen und häufig verwendete Aktionen.',
      power:'Energie + Funk',powerSub:'Profile und Verbindungen',powerDesc:'Leistungsprofile, WLAN- und Bluetooth-Steuerung.',
      services:'Dienste',servicesSub:'Hintergrundmodule',servicesDesc:'Bothy-Dienste starten oder stoppen.',
      display:'Anzeige',displaySub:'Bildschirm und Kiosk',displayDesc:'Helligkeit, Bildschirm, Kiosk-Ziel und Zoom.',
      appearance:'Darstellung',appearanceSub:'Design und Layout',appearanceDesc:'Farben, Abstände, Kontrast und Oberflächenprofile.',
      input:'Eingabe',inputSub:'Trackpad-Steuerung',inputDesc:'Zeigergeschwindigkeit, Scrolltempo und Scrollrichtung.',
      maintenance:'Wartung',maintenanceSub:'Backups und Ausschalten',maintenanceDesc:'Sichere Wartung, Aktivitätsprotokoll und Energieaktionen.',
      updates:'Updates',updatesSub:'Bothy-Releases',updatesDesc:'Auf GitHub nach der neuesten stabilen Bothy-Version suchen.',
      operations:'Betrieb',operationsSub:'Zustand und Wiederherstellung',operationsDesc:'Schreibgeschützte Zustandsdaten, externe Wiederherstellung und datensparsame Diagnose.',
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
    document.querySelector(`[data-settings-category="${id}"]`)?.scrollTo({top:0,behavior:'instant'});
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
