/* Quick settings: what you change often, in one tap. Battery, temperature and storage at a glance, the operating
   mode, brightness, volume, Wi-Fi, Bluetooth and power. The existing Settings gateway owns authentication and writes. */
(() => {
  'use strict';
  if (window.top !== window || document.querySelector('#deckQuick')) return;
  const t=(en,de)=>document.documentElement.lang==='de'?de:en;
  const dimKey='bothy.display.shade';
  const shade=document.createElement('div');
  shade.id='deckShade';shade.setAttribute('aria-hidden','true');
  function dim(value) {
    const n=Math.min(100,Math.max(30,Number(value)||100));
    shade.style.opacity=String(1-n/100); shade.hidden=n===100;
    return n;
  }
  let level=100;
  try { level=dim(localStorage.getItem(dimKey)) } catch (_) {dim(100)}
  document.body.append(shade);
  function open(){
    if([...document.querySelectorAll('dialog[open], [aria-modal="true"]')].some(n=>n.getClientRects().length) || document.querySelector('#deckQuick')) return;
    const d=document.createElement('dialog');
    d.id='deckQuick'; d.className='deck-sheet';d.setAttribute('aria-labelledby','deckQuickTitle');
    d.innerHTML='<header><h2 id="deckQuickTitle"></h2><span role="status"></span></header><div class="deck-list"><div class="qs-glance" aria-live="polite"></div><div class="qs-modes"></div><div class="qs-body"></div></div><footer><a class="cf-btn" href="/settings/"></a></footer>';
    d.querySelector('h2').textContent=t('Quick settings','Schnelleinstellungen');
    d.title=t('Swipe down from the top or press Alt + Q','Von oben wischen oder Alt + Q drücken');
    d.querySelector('a').textContent=t('All settings','Alle Einstellungen');
    const deck=window.BothyDeck,icon=(parent,key)=>{deck?.icon?.(parent,key)};
    const tools=document.createElement('button');
    tools.type='button';tools.className='cf-btn';tools.dataset.dk='controls';
    tools.textContent=t('System status','Systemstatus');tools.title='Alt + D';
    tools.onclick=()=>{d.addEventListener('close',()=>window.BothyDeck?.open(),{once:true});d.close()};
    d.querySelector('footer').insertBefore(tools,d.querySelector('a'));
    icon(tools,'resources');icon(d.querySelector('footer a'),'display');
    glance(d.querySelector('.qs-glance'));
    const list=d.querySelector('.qs-body'),msg=d.querySelector('[role=status]');
    document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
    const api=window.BothyProtectedAPI;
    let busy=false,first=true;
    const report=err=>{msg.textContent=err.message || t('Unavailable','Nicht verfügbar')};
    async function apply(data,success) {
      if(busy)return;
      busy=true;list.inert=true;msg.textContent=t('Applying…','Wird angewendet…');
      try{await api.settingsAction(data);await success();msg.textContent=t('Updated','Aktualisiert')}
      catch(e){report(e);if(d.open)await load(false)}
      finally{busy=false;list.inert=false}
    }
    const el=(tag,parent,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;parent.append(n);return n};
    function row(name) {
      const row=el('div',list,'deck-row');
      el('strong',row,null,name);return row;
    }
    // A wide bar you can grab anywhere. The range input covers it, so keys and screen readers work as before.
    function slider(name,value,min,onChange,key){
      const box=el('label',list,'qs-slider'),fill=el('span',box,'qs-fill');
      fill.setAttribute('aria-hidden','true');
      icon(el('span',box,'qs-slider-icon'),key);
      el('span',box,'qs-slider-name',name);
      const out=el('output',box),input=el('input',box);
      input.type='range';input.min=min;input.max=100;input.value=value;
      input.setAttribute('aria-label',name);
      input.oninput=()=>{out.textContent=input.value+'%';box.style.setProperty('--v',((input.value-min)*100/(100-min))+'%')};input.oninput();
      input.onchange=()=>onChange(Number(input.value));
    }
    // The mode buttons are drawn once and kept, so the highlight can glide between them.
    const modes=d.querySelector('.qs-modes');
    function chips(){
      if(!deck?.modes)return;
      let group=modes.querySelector('.qs-chips');
      if(!group){
        const head=el('div',modes,'qs-section');
        el('strong',head,null,t('Mode','Modus'));
        const edit=el('button',head,'cf-btn qs-edit',t('Edit modes','Modi bearbeiten'));edit.type='button';
        edit.onclick=()=>{d.addEventListener('close',()=>deck.open('modes'),{once:true});d.close()};
        group=el('div',modes,'qs-chips');group.setAttribute('role','group');
        group.setAttribute('aria-label',t('Mode','Modus'));
        for(const m of deck.modes()){
          const b=el('button',group,'cf-btn');b.type='button';b.dataset.mode=m.id;
          icon(b,'mode-'+m.id);el('span',b,null,m.label);
          b.onclick=async()=>{
            if(busy||b.getAttribute('aria-pressed')==='true')return;
            for(const x of group.querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b));
            deck.slide?.(group,'quick-mode');
            busy=true;group.inert=true;msg.textContent=t('Switching…','Wird umgestellt…');
            try{msg.textContent=await deck.setMode(m.id)?t('Mode: ','Modus: ')+m.label:''}
            catch(e){report(e)}
            finally{busy=false;group.inert=false;if(d.open)await load(false)}
          };
        }
      }
      for(const m of deck.modes())group.querySelector('[data-mode="'+m.id+'"]')?.setAttribute('aria-pressed',String(m.active));
      deck.slide?.(group,'quick-mode');
    }
    // A tile that lights up when on. Its second line says the state, or why it can't be used here.
    function tile(parent,name,on,available,change,why,key) {
      const b=el('button',parent,'qs-tile');b.type='button';
      icon(b,key);el('strong',b,null,name);const state=el('small',b);
      const show=()=>{
        b.setAttribute('aria-pressed',String(available&&on));
        state.textContent=available?(on?t('On','An'):t('Off','Aus')):why||'—';
        b.setAttribute('aria-label',name+' · '+state.textContent);
      };
      b.disabled=!available;b.onclick=()=>change(!on,()=>{on=!on;show()});show();
    }
    async function load(show=true){
      if(show)msg.textContent=t('Loading…','Wird geladen…');
      try{
        const s=await api.quickStatus();
        if(!d.open)return;
        list.replaceChildren();if(show)msg.textContent='';
        chips();
        if(s.brightness?.available) slider(t('Brightness','Helligkeit'),s.brightness.percent,10,percent=>apply({action:'brightness',percent},()=>{}),'mode-everyday');
        else slider(t('Screen dimmer · browser','Bildschirmfilter · Browser'),level,30,n=>{level=dim(n);try{localStorage.setItem(dimKey,String(level))}catch(_){ /* session only */ }},'mode-everyday');
        if(Number.isFinite(s.volume))slider(t('Volume','Lautstärke'),s.volume,0,percent=>apply({action:'volume',percent},()=>{}),'volume');
        else row(t('Volume unavailable','Lautstärke nicht verfügbar'));
        const tiles=el('div',list,'qs-tiles');
        for(const radio of ['wifi','bluetooth']){
          const info=s.radios?.[radio];
          const remote=radio==='wifi'&&info?.present&&!s.local_client;
          tile(tiles,radio==='wifi'?t('Wi-Fi','WLAN'):'Bluetooth',info?.blocked===false,!!info?.present && (radio!=='wifi'||s.local_client),
            (enabled,ok)=>apply({action:'radio',radio,blocked:!enabled},ok),
            remote?t('Only on the Bothy itself, so this connection stays up','Nur am Bothy selbst, damit diese Verbindung bleibt'):info?.present?'':t('Not found','Nicht gefunden'),radio);
        }
        tile(tiles,t('Adaptive power','Adaptive Leistung'),s.adaptive,!!s.ups || s.adaptive,(enabled,ok)=>apply({action:'adaptive',enabled},ok),'','bolt');
        const label=t('Power profile','Energieprofil'),select=document.createElement('select');
        select.setAttribute('aria-label',label);
        for (const [mode,name] of Object.entries({full:t('Full','Voll'),balanced:t('Balanced','Ausgewogen'),cool:t('Cool','Kühl'),mesh:'Mesh',maps:t('Maps','Karten')}))select.add(new Option(name,mode));
        if (![...select.options].some(o=>o.value===s.mode)){
          const manual=new Option(t('Manual','Manuell'),'manual');manual.disabled=true;select.add(manual);s.mode='manual';
        }
        select.value=s.mode;
        select.onchange=()=>apply({action:'profile',mode:select.value},()=>load());
        const power=row(label);power.classList.add('qs-profile');power.append(select);
        el('p',list,'qs-note',s.ups?t('Adaptive power caps CPU speed below 25% on battery. Restores it on charge or at 35%. Services stay available.','Adaptive Leistung begrenzt die CPU unter 25 % bis zum Laden oder 35 %. Dienste bleiben verfügbar.'):t('No recent battery reading.','Keine aktuelle Akkumessung.'));
        if(first){deck?.rise?.([modes,...list.children]);first=false}
      }catch(e){report(e)}
    }
    load();
  }
  // Three tiles at the top: battery, temperature and free storage.
  async function glance(box){
    const get=url=>fetch(url,{cache:'no-store',signal:AbortSignal.timeout(5000)}).then(r=>r.ok?r.json():null).catch(()=>null);
    const [s,ups]=await Promise.all([get('/api/status'),get('/api/ups/status.json')]);
    if(!box.isConnected)return;
    const tile=(label,value,sub)=>{
      const n=document.createElement('div');n.className='qs-stat';
      const v=document.createElement('strong');v.textContent=value;
      const l=document.createElement('small');l.textContent=sub||label;
      n.append(v,l);box.append(n);return n;
    };
    const pct=ups?.ok?ups.battery?.estimated_percent:null;
    if(pct!=null){
      const n=tile(t('Battery','Akku'),Math.round(pct)+'%',ups.charger_present?t('Charging','Lädt'):t('Battery','Akku'));
      n.classList.add('qs-battery');n.dataset.low=String(pct<20&&!ups.charger_present);
      n.style.setProperty('--p',String(Math.max(0,Math.min(100,pct))));
      n.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"/><circle cx="20" cy="20" r="16" pathLength="100"/></svg>');
      n.title=t('Battery','Akku')+' '+Math.round(pct)+'%';
    }
    if(s?.temp_display)tile('CPU',s.temp_display,t('CPU temperature','CPU-Temperatur'));
    if(s?.data_disk?.free_gb!=null)tile(t('Free','Frei'),Math.round(s.data_disk.free_gb)+' GB',t('Free storage','Freier Speicher'));
    if(!box.children.length){
      const p=document.createElement('p');p.textContent=t('Swipe down from the top or press Alt + Q','Von oben wischen oder Alt + Q drücken');box.append(p);
    }
    box.classList.add('dk-rise');
  }
  const launcher=document.querySelector('.cf-status [data-cf-temp]')?.closest('.cf-status');
  if(launcher){
    launcher.title=t('Temperature · Quick settings','Temperatur · Schnelleinstellungen');
    launcher.setAttribute('aria-label',launcher.title);launcher.tabIndex=0;launcher.setAttribute('role','button');launcher.style.cursor='pointer';
    launcher.addEventListener('click',open);
    launcher.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});
  }
  document.addEventListener('keydown',e=>{if(e.altKey && e.code==='KeyQ'){e.preventDefault();open()}});
  document.addEventListener('click',e=>{if(e.target.closest('[data-quick-settings]'))open()});
  let start;
  document.addEventListener('touchstart',e=>{
    const f=e.touches[0]; start=e.touches.length===1 && f.clientY<=56 && scrollY<2?[f.clientX,f.clientY]:null;
  },{passive:true});
  document.addEventListener('touchcancel',()=>{start=null});
  document.addEventListener('touchend',e=>{
    const f=e.changedTouches[0];if(start&&f.clientY-start[1]>75&&Math.abs(f.clientX-start[0])<50)open();start=null;
  },{passive:true});
})();
