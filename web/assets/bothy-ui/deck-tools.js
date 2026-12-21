/* System status (Alt + D): health at a glance, then battery, resources, hardware tests, the operating modes
   and storage. Its other pages open
   where they belong: reading from Knowledge and Library, Media Trash from Media, and this screen's options from
   Settings > Display. Browsing preferences are scoped to this browser. */
(() => {
  'use strict';
  if (window !== window.top || window.BothyDeck) return;
  const $ = (s,p=document) => p.querySelector(s);
  const t = (en,de) => document.documentElement.lang === 'de' ? de : en;
  const read = (key, fallback) => {
    try {return JSON.parse(localStorage.getItem('bothy.deck.'+key)) ?? fallback} catch {return fallback}
  };
  function save(key,value) {
    try {localStorage.setItem('bothy.deck.'+key,JSON.stringify(value))}
    catch {throw Error(t('Browser storage is full or unavailable.','Browserspeicher voll oder nicht verfügbar.'))}
  }
  function el(parent,tag,text,cls){
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text!=null)n.textContent=text;
    parent.append(n);return n;
  }
  function btn(parent,text,fn,id){
    const b=el(parent,'button',text,'cf-btn');b.type='button';b.onclick=fn;
    if(id)b.dataset.dk=id;
    return b;
  }
  const bytes=n=>n>=1073741824?(n/1073741824).toFixed(1)+' GB':(n/1048576).toFixed(1)+' MB';
  const date=n=>new Date(n*1000).toLocaleString(t('en-GB','de-DE'),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  const api=()=>window.BothyProtectedAPI;
  async function get(url){
    const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(6000)});
    if(!res.ok)throw Error('HTTP '+res.status);
    return res.json();
  }
  const send=(route,body={})=>api().request(route,{body:JSON.stringify(body),timeout:20000});
  const names=()=>({home:t('System status','Systemstatus'),energy:t('Battery history','Akkuverlauf'),
    resources:t('Resource monitor','Ressourcen'),tests:t('Hardware diagnostics','Hardwaretests'),
    reading:t('Reading & bookmarks','Lesen & Lesezeichen'),trash:t('Media Trash','Medienpapierkorb'),
    modes:t('Operating modes','Betriebsarten'),display:t('This screen','Dieser Bildschirm')});
  // What System status lists. The others are opened from their own app.
  const MENU=['energy','resources','tests','modes'];
  const icons={
    bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
    energy:'M3 6h16v12H3zM22 10v4M7 10v4m4-4v4m4-4v4',
    resources:'M2 12h5l3-9 4 18 3-9h5', tests:'M3 4h18v13H3zM12 17v4M8 21h8M8 10l3 3 5-6',
    reading:'M6 3h12v18l-6-4-6 4z',trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
    modes:'M3 7h3m4 0h11M3 17h11m4 0h3M6 4h4v6H6zM14 14h4v6h-4z',
    display:'M3 3h18v14H3zM12 17v4m-5 0h10',empty:'M3 6h18v14H3zM3 13h5l2 3h4l2-3h5',
    'mode-everyday':'M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    'mode-expedition':'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z',
    'mode-emergency':'M4 7h16v13H4zM9 7V4h6v3M12 10.5v6m-3-3h6',
    'mode-night':'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
    'mode-entertainment':'M4 5h16v14H4zM10 9l5 3-5 3z',
    'mode-saver':'M5 20c0-9 5-15 15-15 0 10-6 15-14 15M5 20l7-7',
    storage:'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
    mesh:'M4 5h16v11H9l-5 4z',shield:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
    warn:'M12 3l10 18H2zM12 10v4m0 3v.5',map:'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14m6-12v14',
    book:'M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2zM5 5v15a2 2 0 0 0 2 2h12',
    medical:'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z',radio:'M4 9h16v11H4zM8 9l10-5M8 15h.5m3.5 0h4',
    wifi:'M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5v.5',
    bluetooth:'M7 7l10 10-5 4V3l5 4L7 17',bolt:'M13 2 4 14h7l-1 8 9-12h-7z',
    volume:'M4 9h4l5-4v14l-5-4H4zM16.5 9a4 4 0 0 1 0 6m2.5-8.5a8 8 0 0 1 0 11',
    temp:'M10 4a2 2 0 0 1 4 0v10a4 4 0 1 1-4 0zM12 10v6',download:'M12 3v12m-5-5 5 5 5-5M4 20h16',
    star:'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.5 2.9 1-6.2L3 9.6l6.2-.9z',
    clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',chevron:'M9 6l6 6-6 6'
  };
  function icon(parent,key) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="'+icons[key]+'"/>';
    svg.classList.add('dk-icon');parent.prepend(svg);
    return svg;
  }
  // A highlight that glides to the pressed button of a group. It starts where the group's last one stood, so
  // it still slides when the group is drawn again. Pressed buttons stay readable without it.
  const pills={};
  function slide(group,key){
    let pill=group.querySelector(':scope > .dk-pill');
    const fresh=!pill;
    if(fresh){
      pill=document.createElement('span');pill.className='dk-pill';pill.setAttribute('aria-hidden','true');
      group.prepend(pill);group.classList.add('dk-seg');
      if(window.ResizeObserver)new ResizeObserver(()=>place(true)).observe(group);
    }
    function place(still){
      const on=group.querySelector(':scope > [aria-pressed=true]');
      pill.hidden=!on;
      if(!on||!on.offsetWidth)return;
      const box=[on.offsetLeft,on.offsetTop,on.offsetWidth,on.offsetHeight];
      if(still)pill.style.transition='none';
      [pill.style.left,pill.style.top,pill.style.width,pill.style.height]=box.map(n=>n+'px');
      if(still){void pill.offsetWidth;pill.style.transition=''}
      pills[key]=box;
    }
    // A running glide is left alone; a new highlight starts from where the last one stood.
    if(!fresh)return place(false);
    const last=pills[key];
    if(last){
      pill.style.transition='none';pill.hidden=false;
      [pill.style.left,pill.style.top,pill.style.width,pill.style.height]=last.map(n=>n+'px');
      void pill.offsetWidth;pill.style.transition='';
    }
    place(!last);
  }
  // Rows rise in one after another when a page opens.
  function rise(nodes){[...nodes].forEach((n,i)=>{n.classList.add('dk-rise');n.style.setProperty('--i',String(Math.min(i,12)))})}
  function empty(parent,text,key='empty'){
    const box=el(parent,'div',text,'dk-empty');icon(box,key);return box;
  }
  function skeleton(parent){
    const box=el(parent,'div',null,'dk-skeleton');
    box.setAttribute('aria-hidden','true');
    for(let i=0;i<3;i++)el(box,'div');
    return box;
  }
  function row(parent,title,sub){
    const r=el(parent,'div',null,'deck-row');
    const info=el(r,'div',null,'dk-info');
    el(info,'strong',title);
    if(sub)el(info,'p',sub);
    return r;
  }
  function choice(parent,label,options,value,fn){
    const select=el(row(parent,label),'select');
    select.setAttribute('aria-label',label);
    for(const [k,v] of Object.entries(options))select.add(new Option(v,k));
    select.value=String(value);
    select.onchange=()=>fn(select.value);return select;
  }
  function toggle(parent,label,value,fn){
    const b=btn(row(parent,label),'',()=>{value=!value;fn(value);paint()});
    const paint=()=>{b.setAttribute('aria-pressed',String(value));b.textContent=value?t('On','An'):t('Off','Aus');b.setAttribute('aria-label',label+' · '+b.textContent)};
    paint();
  }
  function replaceSheet(d,fn){
    if(!d)return fn();
    d.addEventListener('close',fn,{once:true});d.close();
  }
  let sheet,serial=0,cleanup=()=>{};
  function open(page='home'){
    if(sheet?.open)return;
    const root=page;
    const d=sheet=el(document.body,'dialog',null,'deck-sheet');
    d.id='deckTools';d.setAttribute('aria-labelledby','dkTitle');d.setAttribute('data-rf-no-icons','');
    const head=el(d,'header');el(head,'h2').id='dkTitle';
    const list=el(d,'div',null,'deck-list'),foot=el(d,'footer');
    d.onclose=()=>{if(d===sheet){serial++;cleanup()}d.remove()};
    d.showModal();
    function draw(key){
      const token=++serial;
      cleanup();cleanup=()=>{};
      d.dataset.page=key;
      $('h2',head).textContent=names()[key];
      list.replaceChildren();list.scrollTop=0;foot.replaceChildren();
      const status=el(foot,'span');status.setAttribute('role','status');
      if(key!=='home'&&root==='home')btn(foot,names().home,()=>draw('home'),'back');
      const report=e=>{if(token===serial)status.textContent=e.message||String(e)};
      async function load(work,paint){
        const placeholder=skeleton(list);
        status.textContent=t('Loading…','Wird geladen…');
        try {
          const data=await work();
          if(token!==serial||!d.open)return;
          status.textContent='';placeholder.remove();paint(data);
        }catch(e){
          if(token!==serial||!d.open)return;
          placeholder.remove();report(e);
          btn(empty(list,t('No data available','Keine Daten verfügbar')),t('Try again','Erneut versuchen'),()=>draw(key));
        }
      }
      if(key==='home'){
        cleanup=overview(list,draw);
        status.textContent=t('Alt + D · System status','Alt + D · Systemstatus');
      }
      if(key==='energy')load(()=>api().settingsAction({action:'energy-history'}),v=>energy(list,v.details.samples));
      if(key==='resources')load(()=>api().settingsAction({action:'service-metrics'}),v=>{
        const items=v.details.services;
        el(list,'p',t('100% CPU equals one core. Memory is approximate and can include shared pages.','100 % CPU entspricht einem Kern. Speicher kann gemeinsam genutzte Seiten enthalten.'));
        if(!items.length)empty(list,t('No running services reported.','Keine aktiven Dienste gemeldet.'));
        for(const x of items){
          const r=row(list,x.name,x.unit);
          el(r,'span',x.cpu.toFixed(1)+'% · '+(x.memory==null?'—':bytes(x.memory)),'dk-value');
        }
        btn(foot,t('Refresh','Aktualisieren'),()=>draw(key),'refresh');
      });
      if(key==='tests')cleanup=diagnostics(list,report);
      if(key==='modes')modes(list,status,()=>draw(key));
      if(key==='display')display(list);
      if(key==='reading')reading(list,()=>draw(key));
      if(key==='trash')load(()=>send('/media/trash'),v=>trash(list,v.items,v.days||30,()=>draw(key),report));
    }
    draw(page);
  }

  // The first page: health, battery and three gauges, then the tools, each with a live line.
  function overview(list,go){
    const box=el(list,'div',null,'dk-overview');
    const health=el(box,'p',null,'dk-health');health.setAttribute('aria-live','polite');health.hidden=true;
    const power=el(box,'button',null,'dk-power');power.type='button';power.onclick=()=>go('energy');
    const top=el(power,'span',null,'dk-power-top');
    el(top,'strong',t('Battery','Akku'));
    const reading=el(top,'span','—','dk-value');
    const spark=el(power,'span',null,'dk-spark');
    const gauges=el(box,'div',null,'dk-gauges');
    function gauge(name){
      const g=el(gauges,'div',null,'dk-gauge');
      el(g,'small',name);const value=el(g,'strong','—');const fill=el(el(g,'span',null,'dk-meter'),'i');
      return (text,percent,level='')=>{value.textContent=text;g.dataset.level=level;fill.style.setProperty('--p',Math.max(2,Math.min(100,percent||0))+'%')};
    }
    const temp=gauge(t('Temperature','Temperatur')),memory=gauge(t('Memory','Arbeitsspeicher')),disk=gauge(t('Storage','Speicher'));
    const menu=el(list,'div',null,'dk-menu'),lines={};
    const items=[...MENU,...(window.BothyActivity?['storage']:[])];
    for(const id of items){
      const b=el(menu,'button',null,'dk-item');b.type='button';b.dataset.dk=id;
      b.onclick=()=>id==='storage'?replaceSheet(sheet,()=>window.BothyActivity.open('storage')):go(id);
      icon(el(b,'span',null,'dk-item-icon'),id);
      const text=el(b,'span',null,'dk-item-text');
      el(text,'strong',id==='storage'?t('Storage','Speicher'):names()[id]);
      lines[id]=el(text,'small',{tests:t('Touch, screen, sound and GPS','Touch, Bildschirm, Ton und GPS'),
        modes:labels()[mode]+t(' is on',' ist aktiv')}[id]||'');
      icon(el(b,'span',null,'dk-item-go'),'chevron');
    }
    rise([health,power,gauges,...menu.children]);
    const gb=n=>(n/1024).toFixed(1);
    async function refresh(){
      const [s,ups]=await Promise.all([get('/api/status').catch(()=>null),get('/api/ups/status.json').catch(()=>null)]);
      if(!box.isConnected)return;
      if(s){
        const level=s.health?.level||'ok';
        health.hidden=false;health.dataset.level=level;
        health.textContent=level==='ok'?t('All good','Alles in Ordnung'):s.health.summary||t('Needs attention','Bitte prüfen');
        if(Number.isFinite(s.temp_c))temp(s.temp_display,(s.temp_c-30)*100/55,s.temp_c>=80?'bad':s.temp_c>=70?'warn':'');
        const m=s.memory;
        if(m?.available)memory(gb(m.used_mb)+' / '+gb(m.total_mb)+' GB',m.percent_value,m.percent_value>=90?'bad':m.percent_value>=75?'warn':'');
        const dd=s.data_disk;
        if(dd){
          disk(dd.percent+' '+t('used','belegt'),dd.percent_value,dd.percent_value>=95?'bad':dd.percent_value>=85?'warn':'');
          if(lines.storage)lines.storage.textContent=Math.round(dd.free_gb)+' GB '+t('free','frei');
        }
        const running=Object.values(s.services||{}).filter(x=>x==='active').length;
        lines.resources.textContent=running+t(' services running',' Dienste aktiv');
      }
      const pct=ups?.ok?ups.battery?.estimated_percent:null;
      if(pct!=null){
        const state=ups.charger_present?t('charging','lädt'):t('on battery','Akkubetrieb');
        const watts=ups.power?.power_w;
        reading.textContent=Math.round(pct)+'% · '+state+(Number.isFinite(watts)?' · '+Math.abs(watts).toFixed(1)+' W':'');
        lines.energy.textContent=Math.round(pct)+'% · '+state;
      }else{
        reading.textContent=t('No reading','Keine Messung');lines.energy.textContent=t('No battery reading','Keine Akkumessung');
      }
    }
    refresh();
    const poll=setInterval(()=>{if(!document.hidden)refresh()},10000);
    // The 24-hour curve needs Settings access. It never asks for the PIN here.
    Promise.resolve(api()?.ensureUnlocked(false)).then(()=>api().settingsAction({action:'energy-history'}))
      .then(v=>{if(box.isConnected)sparkline(spark,v.details.samples)}).catch(()=>spark.remove());
    return ()=>clearInterval(poll);
  }
  function sparkline(box,data){
    const now=Math.max(Date.now()/1000,data.at(-1)?.at||0),w=Math.max(200,Math.round(box.clientWidth||400));
    let path='',prev=null;
    for(const p of data){
      if(!Number.isFinite(p.percent)){prev=null;continue}
      const x=(w*(1-(now-p.at)/86400)).toFixed(1),y=(60-56*p.percent/100).toFixed(1);
      path+=(prev&&p.at-prev<640?'L':'M')+x+' '+y;prev=p.at;
    }
    if(!path)return box.remove();
    box.innerHTML='<svg viewBox="0 0 '+w+' 62" aria-hidden="true"><path pathLength="1" d="'+path+'"/></svg>';
    el(box,'small',t('Last 24 hours','Letzte 24 Stunden'));
  }
  function energy(list,data){
    const now=Math.max(Date.now()/1000,data.at(-1)?.at||0);
    el(list,'p',t('Last 24 hours · one sample every five minutes. Gaps indicate missing readings.','Letzte 24 Stunden · alle fünf Minuten. Lücken zeigen fehlende Messwerte.'));
    if(!data.length)return empty(list,t('Waiting for a battery reading. Check the UPS in Diagnostics.','Warten auf Akkudaten. USV in Hardwaretests prüfen.'),'energy');
    const last=data.at(-1),power=n=>n==null?'—':Math.abs(n).toFixed(1)+' W';
    row(list,last.percent+'% · '+(last.charging?t('Charging','Lädt'):last.external?t('Plugged in','Netzbetrieb'):t('On battery','Akkubetrieb')),date(last.at)+' · '+power(last.watts));
    const maxW=Math.max(1,...data.map(x=>Math.abs(x.watts||0)));
    for(const [name,field,max] of [[t('Battery level','Akkustand'),'percent',100],[t('Battery power','Akkuleistung'),'watts',maxW]]){
      const block=el(list,'section',null,'dk-chart');
      el(block,'strong',name);
      const canvas=el(block,'canvas');canvas.width=1080;canvas.height=200;
      canvas.setAttribute('aria-label',name);canvas.setAttribute('role','img');
      const ctx=canvas.getContext('2d'),css=getComputedStyle(list);
      ctx.strokeStyle=css.getPropertyValue('--cab-rule').trim()||css.color;ctx.lineWidth=2;
      for(let i=0;i<=4;i++){ctx.beginPath();ctx.moveTo(6+i*267,5);ctx.lineTo(6+i*267,195);ctx.stroke()}
      ctx.strokeStyle=css.getPropertyValue('--cab-accent-text').trim()||css.color;
      ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=4;
      let prev=null;
      for(const point of data){
        if(!Number.isFinite(point[field])){prev=null;continue}
        const x=6+1068*(1-(now-point.at)/86400),y=192-184*Math.abs(point[field])/max;
        if(prev && point.at-prev.at<640){ctx.beginPath();ctx.moveTo(prev.x,prev.y);ctx.lineTo(x,y);ctx.stroke()}
        ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();
        if(point.charging)ctx.fillRect(x-2,0,5,10);
        prev={x,y,at:point.at};
      }
      el(block,'p',t('24h ago → now','Vor 24 Std. → jetzt')+' · 0–'+(field==='percent'?'100%':power(max))+' · '+t('Top marks show charging','Obere Markierungen zeigen Ladezeiten'));
    }
    const detail=el(list,'details');el(detail,'summary',t('Readings','Messwerte')+' · '+data.length);
    for(const x of [...data].reverse())row(detail,date(x.at),x.percent+'% · '+power(x.watts)+(x.charging?t(' · Charging',' · Lädt'):''));
  }
  function diagnostics(list,report){
    const abort=new AbortController(),opt={signal:abort.signal};
    const pad=btn(list,t('Tap to test touch or click','Tippen für Touch- oder Maustest'),()=>{},'touch');
    pad.onpointerdown=e=>pad.textContent=e.pointerType+' · '+Math.round(e.clientX)+' × '+Math.round(e.clientY);
    const keys=row(list,t('Keyboard','Tastatur'),t('Press any key here','Hier eine Taste drücken'));
    document.addEventListener('keydown',e=>{$('p',keys).textContent=e.code},opt);
    const controller=row(list,t('Controller','Controller'),t('Connect and press a button','Verbinden und Taste drücken'));
    const poll=setInterval(()=>{
      if(document.hidden)return;
      const gamepad=[...(navigator.getGamepads?.()||[])].find(Boolean);
      if(gamepad)$('p',controller).textContent=gamepad.id+' · '+gamepad.buttons.map((b,i)=>b.pressed?'#'+i:'').filter(Boolean).join(' ');
    },250);
    const display=btn(list,t('Display test · cycle colors','Displaytest · Farben wechseln'),()=>{},'colors');
    display.onclick=()=>{
      const colors=['#ef4444','#22c55e','#2563eb','#fff','#000'];
      const stage=btn(sheet,'',()=>next(),'color-test');stage.classList.add('dk-stage');
      function next(){
        if(!colors.length){stage.remove();display.focus();return}
        stage.style.setProperty('--swatch',colors.shift());
        stage.textContent=t('Tap for next color','Tippen für nächste Farbe');
      }
      next();stage.focus();
    };
    btn(list,t('Play a quiet test tone','Leisen Testton abspielen'),async()=>{
      try{
        const ctx=new AudioContext(),osc=ctx.createOscillator(),gain=ctx.createGain();
        gain.gain.value=.035;osc.connect(gain);gain.connect(ctx.destination);
        osc.onended=()=>ctx.close();osc.start();osc.stop(ctx.currentTime+.4);
      }catch(e){report(e)}
    },'audio');
    get('/api/status').then(s=>{
      if(abort.signal.aborted)return;
      const none=t('Unavailable','Nicht verfügbar');
      row(list,'GPS',s.gps?.fix||t('No position fix','Keine Position'));
      row(list,t('Storage','Speicher'),s.data_disk?s.data_disk.free_gb+' GB '+t('free','frei'):none);
      row(list,'CPU',s.temp_display||none);
    }).catch(report);
    get('/api/ups/status.json').then(s=>{
      if(!abort.signal.aborted)row(list,t('Battery','Akku'),s.ok&&s.battery?.estimated_percent!=null?s.battery.estimated_percent+'%':t('No reading','Keine Messung'));
    }).catch(()=>{if(!abort.signal.aborted)row(list,'UPS',t('Unavailable','Nicht verfügbar'))});
    return ()=>{abort.abort();clearInterval(poll);$('.dk-stage',sheet)?.remove()};
  }

  const presets={
    everyday:{apps:[],level:100},
    expedition:{apps:['maps','knowledge','mesh','notes'],level:85,reduced:true},
    emergency:{apps:['medical','maps','mesh'],level:100,large:true,reduced:true},
    night:{apps:[],red:true,level:50,quiet:true},
    entertainment:{apps:['media','gaming'],level:100,quiet:true},
    saver:{apps:['maps','mesh','knowledge'],level:65,reduced:true,quiet:true}
  };
  const labels=()=>({everyday:t('Everyday','Alltag'),expedition:'Expedition',emergency:t('Emergency','Notfall'),
    night:t('Night','Nacht'),entertainment:t('Entertainment','Unterhaltung'),saver:t('Ultra Saver','Stromsparen')});
  const appNames=()=>({maps:t('Maps','Karten'),medical:t('Medical','Medizin'),mesh:'Mesh',notes:t('Notes','Notizen'),
    knowledge:t('Knowledge','Wissen'),media:t('Media','Medien'),gaming:t('Games','Spiele'),radio:'Radio',library:t('Library','Bibliothek'),
    tools:t('Tools','Werkzeuge'),transfer:t('Files','Dateien'),translate:t('Translate','Übersetzen'),ask:t('Ask AI','KI fragen')});
  let mode=read('mode','everyday');
  if(!Object.hasOwn(presets,mode))mode='everyday';
  function config(id){return {...presets[id],...read('profiles',{})[id]}}
  function applyMode(){
    const cfg=config(mode),look=window.BothyLook;
    document.documentElement.dataset.deckMode=mode;
    document.documentElement.toggleAttribute('data-dk-quiet',!!cfg.quiet);
    if(look && mode!=='everyday'){
      const design=look.current().design;
      const theme=look.themes(design).find(x=>['night','redlight','starlight','red','ember'].includes(x));
      look.preview({...look.current(),...(cfg.red&&theme?{theme}:{}),...(cfg.large?{text:'125',contrast:'strong'}:{}),...(cfg.reduced?{motion:'reduced'}:{})});
    }else if(look && document.documentElement.dataset.dkApplied)look.revert();
    document.documentElement.dataset.dkApplied=mode;
    window.dispatchEvent(new CustomEvent('bothyMode',{detail:cfg}));
    wake();
  }
  // Switches the mode. A power profile changes the whole Bothy, so it asks first. False when the answer was no.
  async function activate(id,cfg=config(id)){
    const previous=read('previousPower','');
    const requested=cfg.profile||previous;
    if(requested){
      const s=await api().quickStatus();
      if(s.mode!==requested){
        if(!['full','balanced','cool','mesh','maps'].includes(s.mode))throw Error(t('Select a named power profile in Quick Settings first.','Zuerst ein Energieprofil in den Schnelleinstellungen wählen.'));
        if(!confirm(t('Switch the whole Bothy to ','Gesamten Bothy umstellen auf ')+requested+t('? Running apps or downloads may stop.','? Laufende Apps oder Downloads können stoppen.')))return false;
        await api().settingsAction({action:'profile',mode:requested});
        if(!previous)save('previousPower',s.mode);
      }
      if(!cfg.profile)save('previousPower','');
    }
    if(id!=='everyday')save('profiles',{...read('profiles',{}),[id]:cfg});
    mode=id;save('mode',mode);applyMode();
    return true;
  }
  function modes(list,status,redraw){
    let selected=mode;
    const panel=el(list,'div');
    function editor(){
      panel.replaceChildren();
      const cfg=config(selected);
      cfg.apps=[...cfg.apps];
      status.textContent=t('Active · ','Aktiv · ')+labels()[mode];
      choice(panel,t('Preset','Voreinstellung'),labels(),selected,id=>{selected=id;editor()});
      if(selected==='everyday'){
        el(panel,'p',t('Use your saved appearance.','Gespeichertes Design verwenden.'));
      }else{
        el(panel,'p',t('Show these apps first on Home.','Diese Apps auf der Startseite zuerst anzeigen.'));
        const grid=el(panel,'div',null,'dk-grid dk-apps');
        for(const [id,title] of Object.entries(appNames())){
          const b=btn(grid,title,()=>{
            cfg.apps=cfg.apps.includes(id)?cfg.apps.filter(x=>x!==id):[...cfg.apps,id];
            b.setAttribute('aria-pressed',String(cfg.apps.includes(id)));
          });
          b.setAttribute('aria-pressed',String(cfg.apps.includes(id)));
        }
        for(const [key,name] of Object.entries({red:t('Red light','Rotlicht'),large:t('Large text','Große Schrift'),
          reduced:t('Reduce motion','Bewegung reduzieren'),quiet:t('Hide unread badges','Ungelesen-Zähler ausblenden')}))
          toggle(panel,name,!!cfg[key],on=>cfg[key]=on);
        choice(panel,t('Screen filter','Bildschirmfilter'),{100:'100%',85:'85%',65:'65%',50:'50%'},cfg.level,v=>cfg.level=Number(v));
        choice(panel,t('Power profile','Energieprofil'),{'':t('Keep current','Beibehalten'),full:'Full',balanced:'Balanced',cool:'Cool',mesh:'Mesh',maps:t('Maps','Karten')},cfg.profile||'',v=>cfg.profile=v);
        el(panel,'p',t('Appearance and shortcuts are local. A power profile changes the whole device and may stop services.','Design und Favoriten gelten hier. Energieprofile betreffen das Gerät und können Dienste stoppen.'));
      }
      const controls=el(panel,'div',null,'dk-actions');
      btn(controls,t('Apply mode','Modus anwenden'),async e=>{
        const apply=e.currentTarget;
        apply.disabled=true;
        try{if(await activate(selected,cfg))redraw()}
        catch(error){status.textContent=error.message}
        finally{apply.disabled=false}
      },'apply-mode').classList.add('primary');
      if(selected!=='everyday')btn(controls,t('Reset preset','Zurücksetzen'),()=>{
        const profiles=read('profiles',{});delete profiles[selected];save('profiles',profiles);
        editor();
      });
    }
    editor();
  }

  const filter=el(document.body,'div');filter.id='dkDim';filter.setAttribute('aria-hidden','true');
  // Start at the mode's level, so a new page never fades in from black.
  filter.style.opacity=String(1-config(mode).level/100);
  let idleTimer,blankTimer,lastInput=0,asleep=false,cycle=0;
  function wake(){
    clearTimeout(idleTimer);clearTimeout(blankTimer);
    const seq=++cycle;
    asleep=false;filter.classList.remove('dk-asleep');
    filter.style.opacity=String(1-config(mode).level/100);
    const seconds=Number(read('dim',0));
    if(!seconds||document.hidden)return;
    idleTimer=setTimeout(async()=>{
      if(seq!==cycle)return;
      if([...document.querySelectorAll('video,audio')].some(m=>!m.paused&&!m.ended)||document.pictureInPictureElement)return wake();
      if($('dialog[open],[aria-modal=true]:not([hidden])')?.getClientRects().length)return wake();
      if(location.pathname.startsWith('/gaming/')){
        try{if((await get('/api/gaming/status')).session?.active)return wake()}catch{return wake()}
      }
      if(seq!==cycle || document.hidden)return;
      filter.style.opacity='.76';
      blankTimer=setTimeout(()=>{
        if(seq!==cycle||document.hidden)return;
        asleep=true;filter.style.opacity='1';filter.classList.add('dk-asleep');
      },60000);
    },seconds*1000);
  }
  let suppress=0;
  function input(e){
    if(asleep){
      suppress=Date.now()+450;
      if(e.cancelable)e.preventDefault();
      e.stopImmediatePropagation();
    }
    if(!asleep && Date.now()-lastInput<350 && e.type==='pointermove')return;
    lastInput=Date.now();wake();
  }
  for(const name of ['keydown','pointerdown','pointermove','wheel','play','playing','visibilitychange','focusin'])
    document.addEventListener(name,input,true);
  document.addEventListener('click',e=>{if(Date.now()<suppress){e.preventDefault();e.stopImmediatePropagation()}},true);
  function display(list){
    list.replaceChildren();
    choice(list,t('Dim after inactivity','Bei Inaktivität dimmen'),{0:t('Off','Aus'),30:'30 s',60:'1 min',120:'2 min',300:'5 min',600:'10 min'},read('dim',0),n=>{save('dim',Number(n));wake()});
    el(list,'p',t('Dims this browser, then covers it in black one minute later. Move or tap to wake. Physical screen power stays under kiosk control.',
      'Dimmt diesen Browser und blendet nach einer weiteren Minute Schwarz ein. Bewegen oder tippen zum Aufwecken. Die Hardware steuert der Kiosk.'));
    toggle(list,t('Notification bell','Benachrichtigungsglocke'),read('bell',true),on=>{save('bell',on);placeBell()});
    toggle(list,t('Item menus','Eintragsmenüs'),read('menus',true),on=>save('menus',on));
    toggle(list,t('Remember reading position','Leseposition merken'),read('resume',true),on=>save('resume',on));
    toggle(list,t('Loading placeholders','Ladeplatzhalter'),read('placeholders',true),on=>{save('placeholders',on);document.documentElement.toggleAttribute('data-dk-plain',!on)});
  }

  function trash(list,items,days,redraw,report){
    el(list,'p',t(`Deleted films, music and photos stay here for ${days} days with their subtitles, then they are removed for good. Restore puts them back in their folder. Received files have their own trash in Files.`,
      `Gelöschte Filme, Musik und Fotos bleiben samt Untertiteln ${days} Tage hier und werden dann endgültig entfernt. Wiederherstellen legt sie zurück in ihren Ordner. Empfangene Dateien haben einen eigenen Papierkorb unter Dateien.`));
    if(!items.length)return empty(list,t('Media Trash is empty','Medienpapierkorb ist leer'),'trash');
    for(const item of items){
      const left=Math.ceil((item.created+days*86400-Date.now()/1000)/86400);
      const when=left>1?t(`removed in ${left} days`,`wird in ${left} Tagen entfernt`):left===1?t('removed tomorrow','wird morgen entfernt'):t('removed soon','wird bald entfernt');
      const r=row(list,item.relpath,date(item.created)+' · '+bytes(item.size)+' · '+when);
      for(const action of ['restore','purge']){
        const purge=action==='purge';
        btn(r,purge?t('Delete forever','Endgültig löschen'):t('Restore','Wiederherstellen'),async()=>{
          if(purge && prompt(item.relpath+'\n'+t('Type DELETE to permanently remove this file and its subtitles.','Zum endgültigen Löschen mit Untertiteln DELETE eingeben.'))!=='DELETE')return;
          r.inert=true;
          try{
            await send('/media/trash/'+action,{id:item.id,...(purge?{confirm:'DELETE'}:{})});
            window.dispatchEvent(new Event('bothyTrashChanged'));
            redraw();
          }catch(e){r.inert=false;report(e)}
        },action);
      }
    }
  }

  // A position is a fraction of scrollable height, independent of the current font size.
  let reader,detach=()=>{};
  const pct=x=>Math.round(x*100)+'%';
  const safePage=url=>typeof url==='string' && /^\/(knowledge\/#\/(guide|section|species)\/|kiwix\/viewer\.html\?u=)/.test(url);
  function attachReader(url,title,container,owner){
    detach();reader=null;
    if(!container||!safePage(url))return;
    const frame=owner!==document;
    const actions=frame?$('.cdv-actions'):$('#khContentScroll')?.parentElement;
    if(!actions)return;
    const mark=btn(actions,'',()=>open('reading'),'reader');
    mark.classList.add('dk-reader');mark.setAttribute('aria-label',names().reading);
    // A class, not :has() in the styles: :has() here made every change in Knowledge slower.
    if(!frame)actions.classList.add('dk-reader-host');
    const getScroll=()=>!frame && (container.scrollHeight<=container.clientHeight+1 ||
      getComputedStyle(container).overflowY==='visible')?document.scrollingElement:container;
    const item=reader={url,title:String(title).slice(0,128),fraction:0};
    const log=()=>read('progress',[]);
    let timer,resize,settle,ready=false,interacted=false;
    function stopRestore(){
      interacted=true;
      resize?.disconnect();
      clearTimeout(settle);
    }
    const measure=()=>{
      const area=getScroll();
      item.fraction=Math.min(1,Math.max(0,area.scrollTop/Math.max(1,area.scrollHeight-area.clientHeight)));
      mark.textContent='☆ '+pct(item.fraction);
    };
    function store(){
      if(ready&&read('resume',true))save('progress',[{title:item.title,url,fraction:item.fraction},...log().filter(x=>x.url!==url)].slice(0,60));
    }
    function scroll(e){
      if(!ready || (e.target!==getScroll()&&e.target!==owner))return;
      measure();clearTimeout(timer);timer=setTimeout(store,450);
    }
    function jump(x){
      const area=getScroll();
      area.scrollTop=x*Math.max(0,area.scrollHeight-area.clientHeight);measure();
    }
    item.jump=x=>{stopRestore();jump(x)};
    measure();
    const timeout=setTimeout(()=>{
      let wanted;
      try{
        const target=JSON.parse(sessionStorage.getItem('bothy.deck.jump'));
        if(target?.url===url){wanted=target.fraction;sessionStorage.removeItem('bothy.deck.jump')}
      }catch{}
      const at=wanted??(read('resume',true)?log().find(x=>x.url===url)?.fraction:0);
      // Images and web fonts can change the scroll range after the first paint.
      // Keep the saved fraction until layout settles or the reader takes over.
      if(at&&!interacted){
        jump(at);
        const content=frame?owner.body:$('#khContent');
        if(content&&window.ResizeObserver){
          resize=new ResizeObserver(()=>{if(!interacted)jump(at)});
          resize.observe(content);
          settle=setTimeout(stopRestore,5000);
        }
      }
      ready=true;measure();
    },180);
    const ctrl=new AbortController();
    for(const type of ['pointerdown','keydown','wheel','touchstart'])
      owner.addEventListener(type,stopRestore,{capture:true,passive:true,signal:ctrl.signal});
    owner.addEventListener('scroll',scroll,{capture:true,passive:true,signal:ctrl.signal});
    if(frame)for(const type of ['pointerdown','keydown','pointermove','play','wheel'])
      owner.addEventListener(type,input,{capture:true,signal:ctrl.signal});
    window.addEventListener('pagehide',store,{signal:ctrl.signal});
    detach=()=>{stopRestore();ctrl.abort();clearTimeout(timeout);clearTimeout(timer);store();mark.remove();if(!frame)actions.classList.remove('dk-reader-host')};
  }
  function reading(list,redraw){
    const bookmarks=read('bookmarks',[]);
    if(reader){
      row(list,reader.title,pct(reader.fraction));
      btn(list,t('Bookmark this position','Leseposition speichern'),()=>{
        const label=prompt(t('Bookmark name','Name des Lesezeichens'),reader.title);
        if(label?.trim()){
          save('bookmarks',[{url:reader.url,title:label.trim().slice(0,128),fraction:reader.fraction,id:Date.now()},...bookmarks]);redraw();
        }
      },'bookmark');
    }
    function go(x){
      if(reader?.url===x.url){sheet.close();reader.jump(x.fraction);return}
      sessionStorage.setItem('bothy.deck.jump',JSON.stringify(x));location.assign(x.url);
    }
    for(const [key,title,values] of [['bookmarks',t('Bookmarks','Lesezeichen'),bookmarks],['progress',t('Continue reading','Weiterlesen'),read('progress',[])]]){
      el(list,'h3',title);
      if(!values.length)empty(list,t('Open a Knowledge guide or Library article to get started.','Öffne eine Anleitung oder einen Bibliotheksartikel.'),'reading');
      for(const x of values.filter(i=>safePage(i.url))){
        const r=row(list,x.title,pct(x.fraction));
        btn(r,t('Open','Öffnen'),()=>go(x));
        btn(r,t('Remove','Entfernen'),()=>{save(key,values.filter(y=>y!==x));redraw()});
      }
    }
  }

  const itemSelector='a[data-home-id],.sr-item,.ac-info[href],.media-card[data-id],.gaming-game-card[data-game-id],[data-route^="#/"],[data-note-id],.transfer-file-name,.ft3-tool-card,a[href*="/kiwix/viewer.html?"]';
  function target(e){
    if(!read('menus',true)||e.target.closest('input,textarea,select,[contenteditable=true],#deckTools,#deckMenu,.bothy-popup-x'))return;
    return e.target.closest(itemSelector);
  }
  function context(item){
    if(!item||!item.isConnected||$('#deckMenu'))return;
    const file=item.closest('tr');
    const card=item.dataset;
    const title=(item.getAttribute('aria-label')||$('h2,h3,strong,.media-card-title',item)?.textContent||item.textContent).trim().slice(0,112);
    const link=item.matches('a') && item.origin===location.origin?item.pathname+item.search+item.hash:
      card.route?'/knowledge/'+card.route:card.gameId?'/gaming/#game='+encodeURIComponent(card.gameId):
      item.matches('.media-card')?'/media/#'+(card.kind==='series'?'series='+encodeURIComponent(card.series):'item='+encodeURIComponent(card.id)):
      card.noteId?'/ops/#note='+encodeURIComponent(card.noteId):card.openTool?'/tools/#'+encodeURIComponent(card.openTool):null;
    const d=el(document.body,'dialog',null,'deck-sheet');
    d.id='deckMenu';d.setAttribute('aria-labelledby','dkMenuTitle');d.setAttribute('data-rf-no-icons','');
    el(el(d,'header'),'h2',card.noteId?t('Note','Notiz'):title).id='dkMenuTitle';
    const list=el(d,'div',null,'deck-list dk-grid');
    const action=(text,fn)=>btn(list,text,()=>replaceSheet(d,fn));
    if(file && $('[data-copy-id]',file)){
      action(t('Copy link','Link kopieren'),()=>$('[data-copy-id]',file).click());
      action(t('Download','Herunterladen'),()=>$('a[download]',file).click());
      action(t('Move to Trash','In den Papierkorb'),()=>$('[data-trash-id]',file).click());
    }else{
      action(t('Open','Öffnen'),()=>($('[data-game-detail]',item)||item).click());
      if(link && window.BothyActivity?.canSave(link)){
        const active=BothyActivity.saved(link);
        action(active?t('Remove favorite','Favorit entfernen'):t('Add favorite','Als Favorit merken'),()=>{
          BothyActivity.star(link,card.noteId?t('Note','Notiz'):title);
          if(item.closest('#deckActivity'))BothyActivity.refresh();
        });
        if(!card.noteId)action(t('Share link','Link teilen'),async()=>{
          const url=new URL(link,location.origin).href;
          try{
            if(navigator.share)await navigator.share({title,url});
            else prompt(t('Copy this link','Link kopieren'),url);
          }catch(e){if(e.name!=='AbortError')prompt(t('Copy this link','Link kopieren'),url)}
        });
      }
      const favorite=$('[data-favorite-id],[data-game-favorite]',item);
      if(favorite)action(t('Toggle app favorite','App-Favorit umschalten'),()=>favorite.click());
      if(card.noteId)action(t('Rename','Umbenennen'),()=>{item.click();$('#noteTitle')?.select()});
    }
    d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
  }
  let hold,origin,afterHold=0;
  document.addEventListener('contextmenu',e=>{
    const item=target(e);if(!item)return;
    e.preventDefault();clearTimeout(hold);
    if(Date.now()>afterHold)context(item);
  });
  document.addEventListener('pointerdown',e=>{
    clearTimeout(hold);
    if(e.pointerType==='mouse'||!e.isPrimary)return;
    const item=target(e);if(!item)return;
    origin=[e.clientX,e.clientY];
    hold=setTimeout(()=>{afterHold=Date.now()+850;context(item)},620);
  },true);
  document.addEventListener('pointermove',e=>{if(origin&&Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>9)clearTimeout(hold)},true);
  for(const name of ['pointerup','pointercancel','scroll'])document.addEventListener(name,()=>clearTimeout(hold),true);
  document.addEventListener('click',e=>{
    if(Date.now()<afterHold&&!e.target.closest('#deckMenu')){e.preventDefault();e.stopImmediatePropagation()}
  },true);
  document.addEventListener('keydown',e=>{
    if(e.altKey&&!e.ctrlKey&&!e.metaKey&&e.code==='KeyD'&&!$('dialog[open]')&&
       ![...document.querySelectorAll('[aria-modal=true]')].some(x=>x.getClientRects().length)){
      e.preventDefault();open();
    }
    if(e.key==='F10'&&e.shiftKey&&target(e)){e.preventDefault();context(target(e))}
  });

  function placeBell(){
    const header=$('#cf-header');if(!header)return;
    let bell=$('#dkBell');
    // A mark on the page instead of :has(#dkBell) in the styles, which made every change on a page slow.
    document.documentElement.toggleAttribute('data-dk-bell',read('bell',true));
    if(!read('bell',true)){bell?.remove();return}
    // Normally topbar-first-frame-v1.js has put it in already, so it doesn't flash when a page opens.
    if(!bell){
      bell=btn(header,'');
      bell.id='dkBell';bell.setAttribute('data-rf-no-icons','');icon(bell,'bell');
      const status=$(':scope > .cf-status',header);
      if(status)header.insertBefore(bell,status);
      requestAnimationFrame(positionBell);
    }
    bell.onclick=()=>window.BothyActivity?.open();
    const count=window.BothyActivity?.count()||0;
    bell.dataset.unread=String(count>0&&!config(mode).quiet);
    bell.title=t('Notifications','Meldungen')+' · '+count;
    bell.setAttribute('aria-label',bell.title);
    rememberBell({unread:bell.dataset.unread==='true'});
  }
  // How the bell looks now, for the first frame of the next page.
  let bellNote='';
  function rememberBell(part){
    try{
      const note=JSON.stringify({...JSON.parse(localStorage.getItem('bothy.topbar.bell')||'{}'),...part});
      if(note!==bellNote)localStorage.setItem('bothy.topbar.bell',bellNote=note);
    }catch{/* only the first frame uses it */}
  }
  function positionBell(){
    const bell=$('#dkBell'),slot=$('#cf-header .cd-ups-v3-slot');
    if(!bell||!slot)return;
    const edge=slot.getBoundingClientRect().left;
    if(!(edge>0))return;
    const right=Math.round(document.documentElement.clientWidth-edge+5);
    bell.style.setProperty('--dk-bell-right',right+'px');
    rememberBell({right,width:innerWidth,design:document.documentElement.dataset.bothyDesign||null});
  }
  function install(){
    document.documentElement.toggleAttribute('data-dk-plain',!read('placeholders',true));
    placeBell();applyMode();requestAnimationFrame(positionBell);
    const observer=new ResizeObserver(positionBell);
    for(const n of document.querySelectorAll('#cf-header,#cf-header .cd-ups-v3-slot,#cf-header .cf-status'))observer.observe(n);
    window.addEventListener('resize',positionBell);
    new MutationObserver(()=>requestAnimationFrame(positionBell)).observe(document.documentElement,{attributes:true,attributeFilter:['data-bothy-design','data-bothy-theme']});
    const home=$('.deck-home-bar');
    if(home)btn(home,names().home,()=>open(),'controls').dataset.cdIcon='tools';
    const folder=$('#openMediaFolder');
    if(folder)btn(folder.parentNode,t('Trash','Papierkorb'),()=>open('trash'),'trash');
    // Bookmarks and "continue reading" open from the apps you read in.
    const library=$('[data-library-downloads]');
    if(library)btn(library.parentNode,t('Bookmarks','Lesezeichen'),()=>open('reading'),'reading').dataset.cdIcon='bookmark';
    const knowledge=$('#khReading');
    if(knowledge){knowledge.onclick=()=>open('reading');knowledge.title=knowledge.ariaLabel=names().reading}
    // The options for this screen live in Settings > Display.
    const language=$('#languageCard');
    if(language){
      const card=el(language.parentNode,'section',null,'cf-panel settings-card dk-screen-card');card.id='dkScreenCard';
      const head=el(el(card,'div',null,'settings-head'),'div');
      el(head,'p',null,'cf-kicker');el(head,'h2');
      const body=el(card,'div',null,'dk-screen-list');
      const paint=()=>{$('.cf-kicker',card).textContent=t('This browser','Dieser Browser');$('h2',card).textContent=names().display;display(body)};
      paint();window.addEventListener('bothyLanguageChanged',paint);
    }
  }
  // Modes for Quick settings: the list, the active one, and switching.
  const modeList=()=>Object.entries(labels()).map(([id,label])=>({id,label,active:id===mode}));
  window.BothyDeck={open,attachReader,mode:()=>config(mode),modes:modeList,setMode:id=>Object.hasOwn(presets,id)?activate(id):Promise.resolve(false),empty,skeleton,icon,slide,rise};
  window.addEventListener('bothyUnread',placeBell);
  window.addEventListener('bothyMode',placeBell);
  window.addEventListener('bothyLanguageChanged',()=>{
    placeBell();
    const tools=$('.deck-home-bar [data-dk=controls]');
    if(tools)tools.textContent=names().home;
    const shelf=$('[data-library-downloads] ~ [data-dk=reading]');
    if(shelf)shelf.textContent=t('Bookmarks','Lesezeichen');
    const mark=$('#khReading');
    if(mark)mark.title=mark.ariaLabel=names().reading;
    const trash=$('#mediaApp [data-dk=trash]');
    if(trash)trash.textContent=t('Trash','Papierkorb');
  });
  document.addEventListener('DOMContentLoaded',install);
})();
