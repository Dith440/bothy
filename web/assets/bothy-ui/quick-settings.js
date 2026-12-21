/* Quick settings: what you change often, in one tap. A status line, the operating mode, brightness, volume,
   Wi-Fi, Bluetooth and power. The existing Settings gateway owns authentication and writes. */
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
    d.innerHTML='<header><h2 id="deckQuickTitle"></h2><p class="qs-glance" aria-live="polite"></p></header><div class="deck-list"></div><footer><span role="status"></span><a class="cf-btn" href="/settings/"></a></footer>';
    d.querySelector('h2').textContent=t('Quick settings','Schnelleinstellungen');
    d.title=t('Swipe down from the top or press Alt + Q','Von oben wischen oder Alt + Q drücken');
    d.querySelector('a').textContent=t('All settings','Alle Einstellungen');
    const tools=document.createElement('button');
    tools.type='button';tools.className='cf-btn';tools.dataset.dk='controls';
    tools.textContent=t('System status','Systemstatus');tools.title='Alt + D';
    tools.onclick=()=>{d.addEventListener('close',()=>window.BothyDeck?.open(),{once:true});d.close()};
    d.querySelector('footer').insertBefore(tools,d.querySelector('a'));
    glance(d.querySelector('.qs-glance'));
    const list=d.querySelector('.deck-list'),msg=d.querySelector('[role=status]');
    document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
    const api=window.BothyProtectedAPI;
    let busy=false;
    const report=err=>{msg.textContent=err.message || t('Unavailable','Nicht verfügbar')};
    async function apply(data,success) {
      if(busy)return;
      busy=true;list.inert=true;msg.textContent=t('Applying…','Wird angewendet…');
      try{await api.settingsAction(data);await success();msg.textContent=t('Updated','Aktualisiert')}
      catch(e){report(e);if(d.open)await load(false)}
      finally{busy=false;list.inert=false}
    }
    function row(name) {
      const row=document.createElement('div');row.className='deck-row';
      const text=document.createElement('strong');text.textContent=name;row.append(text);list.append(row);return row;
    }
    function slider(name,value,min,onChange){
      const r=row(name),input=document.createElement('input'),out=document.createElement('output');
      input.type='range';input.min=min;input.max=100;input.value=value;
      input.setAttribute('aria-label',name);
      input.oninput=()=>{out.textContent=input.value+'%'};input.oninput();
      input.onchange=()=>onChange(Number(input.value));r.append(input,out);
    }
    function chips(){
      const deck=window.BothyDeck;
      if(!deck?.modes)return;
      const r=row(t('Mode','Modus'));r.classList.add('qs-modes');
      const group=document.createElement('div');group.className='qs-chips';group.setAttribute('role','group');
      group.setAttribute('aria-label',t('Mode','Modus'));
      for(const m of deck.modes()){
        const b=document.createElement('button');b.type='button';b.className='cf-btn';b.textContent=m.label;
        b.setAttribute('aria-pressed',String(m.active));
        b.onclick=async()=>{
          if(busy||m.active)return;
          busy=true;group.inert=true;msg.textContent=t('Switching…','Wird umgestellt…');
          try{msg.textContent=await deck.setMode(m.id)?t('Mode: ','Modus: ')+m.label:''}
          catch(e){report(e)}
          finally{busy=false;group.inert=false;if(d.open)await load(false)}
        };
        group.append(b);
      }
      const edit=document.createElement('button');edit.type='button';edit.className='cf-btn qs-edit';
      edit.textContent=t('Edit modes','Modi bearbeiten');
      edit.onclick=()=>{d.addEventListener('close',()=>deck.open('modes'),{once:true});d.close()};
      r.append(edit,group);
    }
    function toggle(name,on,available,change,why) {
      const r=row(name),b=document.createElement('button');b.type='button';b.className='cf-btn';
      if(!available&&why){const p=document.createElement('span');p.className='qs-why';p.textContent=why;r.querySelector('strong').append(p)}
      const show=()=>{b.setAttribute('aria-pressed',String(on));b.textContent=available?(on?t('On','An'):t('Off','Aus')):'—';b.setAttribute('aria-label',name+' · '+b.textContent)};
      b.disabled=!available;b.onclick=()=>change(!on,()=>{on=!on;show()});show();r.append(b);
    }
    async function load(show=true){
      if(show)msg.textContent=t('Loading…','Wird geladen…');
      try{
        const s=await api.quickStatus();
        if(!d.open)return;
        list.replaceChildren();if(show)msg.textContent='';
        chips();
        if(s.brightness?.available) slider(t('Brightness','Helligkeit'),s.brightness.percent,10,percent=>apply({action:'brightness',percent},()=>{}));
        else slider(t('Screen dimmer · browser','Bildschirmfilter · Browser'),level,30,n=>{level=dim(n);try{localStorage.setItem(dimKey,String(level))}catch(_){ /* session only */ }});
        if(Number.isFinite(s.volume))slider(t('Volume','Lautstärke'),s.volume,0,percent=>apply({action:'volume',percent},()=>{}));
        else row(t('Volume unavailable','Lautstärke nicht verfügbar'));
        for(const radio of ['wifi','bluetooth']){
          const info=s.radios?.[radio];
          const remote=radio==='wifi'&&info?.present&&!s.local_client;
          toggle(radio==='wifi'?t('Wi-Fi','WLAN'):'Bluetooth',info?.blocked===false,!!info?.present && (radio!=='wifi'||s.local_client),
            (enabled,ok)=>apply({action:'radio',radio,blocked:!enabled},ok),
            remote?t('Only on the Bothy itself, so this connection stays up','Nur am Bothy selbst, damit diese Verbindung bleibt'):info?.present?'':t('Not found','Nicht gefunden'));
        }
        const label=t('Power profile','Energieprofil'),select=document.createElement('select');
        select.setAttribute('aria-label',label);
        for (const [mode,name] of Object.entries({full:t('Full','Voll'),balanced:t('Balanced','Ausgewogen'),cool:t('Cool','Kühl'),mesh:'Mesh',maps:t('Maps','Karten')}))select.add(new Option(name,mode));
        if (![...select.options].some(o=>o.value===s.mode)){
          const manual=new Option(t('Manual','Manuell'),'manual');manual.disabled=true;select.add(manual);s.mode='manual';
        }
        select.value=s.mode;
        select.onchange=()=>apply({action:'profile',mode:select.value},()=>load());
        row(label).append(select);
        toggle(t('Adaptive power','Adaptive Leistung'),s.adaptive,!!s.ups || s.adaptive,(enabled,ok)=>apply({action:'adaptive',enabled},ok));
        const note=document.createElement('p');
        note.textContent=s.ups?t('Caps CPU speed below 25% on battery. Restores it on charge or at 35%. Services stay available.','Begrenzt die CPU unter 25 % bis zum Laden oder 35 %. Dienste bleiben verfügbar.'):t('No recent battery reading.','Keine aktuelle Akkumessung.');
        list.append(note);
      }catch(e){report(e)}
    }
    load();
  }
  // One line at the top: battery, temperature and free storage.
  async function glance(line){
    const get=url=>fetch(url,{cache:'no-store',signal:AbortSignal.timeout(5000)}).then(r=>r.ok?r.json():null).catch(()=>null);
    const [s,ups]=await Promise.all([get('/api/status'),get('/api/ups/status.json')]);
    if(!line.isConnected)return;
    const parts=[];
    const pct=ups?.ok?ups.battery?.estimated_percent:null;
    if(pct!=null)parts.push(t('Battery','Akku')+' '+Math.round(pct)+'%'+(ups.charger_present?' · '+t('charging','lädt'):''));
    if(s?.temp_display)parts.push(s.temp_display);
    if(s?.data_disk?.free_gb!=null)parts.push(Math.round(s.data_disk.free_gb)+' GB '+t('free','frei'));
    line.textContent=parts.join('  ·  ')||t('Swipe down from the top or press Alt + Q','Von oben wischen oder Alt + Q drücken');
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
