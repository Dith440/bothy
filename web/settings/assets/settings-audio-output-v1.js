/* BOTHY_AUDIO_OUTPUT_SETTINGS_V1 */
(function(){
  'use strict';
  if(window.__BOTHY_AUDIO_OUTPUT_SETTINGS_V1__) return;
  window.__BOTHY_AUDIO_OUTPUT_SETTINGS_V1__=true;

  // Through the Settings service (needs a Settings session, the PIN off the device), not the helper itself.
  const API='/api/settings';
  async function csrf(){
    try{const r=await fetch('/api/settings/auth/status',{credentials:'same-origin',cache:'no-store'});const d=await r.json();return String(d.csrf_token||'');}
    catch(_){return '';}
  }
  const $=id=>document.getElementById(id);
  let lastOutputs=[];
  let busy=false;

  function lang(){
    try{return String(localStorage.getItem('bothy.lang')||document.documentElement.lang||navigator.language||'en').toLowerCase().startsWith('de')?'de':'en';}
    catch(_){return 'en';}
  }
  const COPY={
    en:{title:'Audio',sub:'Output device',desc:'Choose where Bothy audio is played.',kicker:'Audio output',card:'Playback device',copy:'Select the default output used by the Bothy. USB, HDMI, analog and connected Bluetooth outputs appear automatically.',label:'Output',apply:'Use output',refresh:'Refresh',current:'Current output',backend:'Audio backend',loading:'Detecting audio outputs…',none:'No playback outputs detected.',unavailable:'The audio helper is unavailable. Restart the device, or unlock Settings with the PIN first.',applied:'Audio output changed.',failed:'Could not change audio output.',local:'Works on the deck and, after the Settings PIN, from other devices too. It changes the sound of the deck itself.'},
    de:{title:'Audio',sub:'Audioausgabe',desc:'Auswählen, wo der Bothy-Ton wiedergegeben wird.',kicker:'Audioausgabe',card:'Wiedergabegerät',copy:'Standard-Ausgabegerät für den Bothy auswählen. USB-, HDMI-, Analog- und verbundene Bluetooth-Ausgänge erscheinen automatisch.',label:'Ausgabe',apply:'Ausgabe verwenden',refresh:'Aktualisieren',current:'Aktuelle Ausgabe',backend:'Audio-Backend',loading:'Audioausgänge werden erkannt…',none:'Keine Audioausgänge erkannt.',unavailable:'Der Audio-Helfer ist nicht erreichbar. Gerät neu starten oder zuerst die Einstellungen mit der PIN entsperren.',applied:'Audioausgabe geändert.',failed:'Audioausgabe konnte nicht geändert werden.',local:'Funktioniert am Gerät und, nach der Einstellungs-PIN, auch von anderen Geräten. Es ändert den Ton des Geräts selbst.'}
  };
  const t=key=>(COPY[lang()]||COPY.en)[key]||COPY.en[key]||key;
  function setText(id,value){const el=$(id);if(el)el.textContent=value;}
  function setState(message,state='idle'){const el=$('audioOutputState');if(!el)return;el.textContent=message;el.dataset.state=state;}

  function updateCopy(){
    const nav=document.querySelector('[data-settings-category-target="audio"]');
    nav?.querySelector('strong')?.replaceChildren(t('title'));
    nav?.querySelector('small')?.replaceChildren(t('sub'));
    const pane=document.querySelector('[data-settings-category="audio"]');
    pane?.querySelector('.settings-pane-heading-v3 h2')?.replaceChildren(t('title'));
    pane?.querySelector('.settings-pane-heading-v3 p')?.replaceChildren(t('desc'));
    setText('audioOutputKicker',t('kicker')); setText('audioOutputCardTitle',t('card')); setText('audioOutputCopy',t('copy'));
    setText('audioOutputLabel',t('label')); setText('audioOutputApply',t('apply')); setText('audioOutputRefresh',t('refresh'));
    setText('audioOutputCurrentLabel',t('current')); setText('audioOutputBackendLabel',t('backend')); setText('audioOutputLocalNote',t('local'));
  }

  async function request(path,options={}){
    const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),3500);
    try{
      const token=options.method&&options.method!=='GET'?await csrf():'';
      const response=await fetch(API+path,{...options,credentials:'same-origin',signal:controller.signal,headers:{'Content-Type':'application/json',...(token?{'X-Bothy-CSRF':token}:{}),...(options.headers||{})}});
      const data=await response.json().catch(()=>({}));
      if(!response.ok||data.ok===false) throw new Error(data.error||`HTTP ${response.status}`);
      return data;
    }finally{clearTimeout(timer);}
  }

  function outputLabel(item){
    let text=item.description||item.name||'Audio output';
    if(item.port_description&&!text.toLowerCase().includes(String(item.port_description).toLowerCase())) text+=` — ${item.port_description}`;
    return text;
  }

  function render(data){
    lastOutputs=Array.isArray(data.outputs)?data.outputs:[];
    const select=$('audioOutputSelect'); if(!select)return; select.replaceChildren();
    if(!lastOutputs.length){
      const opt=document.createElement('option'); opt.value=''; opt.textContent=t('none'); select.append(opt); select.disabled=true; $('audioOutputApply').disabled=true;
    }else{
      for(const item of lastOutputs){const opt=document.createElement('option');opt.value=String(item.name||'');opt.textContent=outputLabel(item);if(item.name===data.default)opt.selected=true;select.append(opt);}
      select.disabled=false; $('audioOutputApply').disabled=false;
    }
    const current=lastOutputs.find(x=>x.name===data.default);
    setText('audioOutputCurrent',current?outputLabel(current):(data.default||'--')); setText('audioOutputBackend',data.backend||'PipeWire / PulseAudio');
    setState(lastOutputs.length?`${lastOutputs.length} output${lastOutputs.length===1?'':'s'} available.`:t('none'),'ok');
  }

  async function refresh(){
    if(busy)return; setState(t('loading'));
    try{render(await request('/audio'));}
    catch(error){
      setText('audioOutputCurrent','--');setText('audioOutputBackend','--');
      const select=$('audioOutputSelect');if(select){select.replaceChildren();const opt=document.createElement('option');opt.textContent=t('unavailable');select.append(opt);select.disabled=true;}
      if($('audioOutputApply'))$('audioOutputApply').disabled=true; setState(t('unavailable'),'error'); console.warn('Bothy audio output helper:',error);
    }
  }

  async function apply(){
    if(busy)return; const name=$('audioOutputSelect')?.value||''; if(!name)return; busy=true; $('audioOutputApply').disabled=true; setState('Applying…');
    try{const data=await request('/audio/default',{method:'POST',body:JSON.stringify({name})});render(data);setState(t('applied'),'ok');}
    catch(error){setState(`${t('failed')} ${error.message||''}`.trim(),'error');}
    finally{busy=false;if($('audioOutputApply')&&lastOutputs.length)$('audioOutputApply').disabled=false;}
  }

  function boot(){
    updateCopy(); $('audioOutputRefresh')?.addEventListener('click',refresh); $('audioOutputApply')?.addEventListener('click',apply);
    document.querySelector('[data-settings-category-target="audio"]')?.addEventListener('click',()=>setTimeout(refresh,30));
    window.addEventListener('bothyLanguageChanged',updateCopy); document.addEventListener('click',event=>{if(event.target.closest('.cf-lang [data-lang]'))setTimeout(updateCopy,0);});
    refresh();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
