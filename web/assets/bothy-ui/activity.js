// Bothy Activity. Keep personal navigation in this browser only. Never copy message bodies.
(() => {
  'use strict';
  if (window.top !== window || window.BothyActivity) return;
  const t = (en,de) => document.documentElement.lang === 'de' ? de : en;
  const api = () => window.BothyProtectedAPI;
  const prefix = 'bothy.activity.v1.';
  const memory = new Map();
  function get(key, fallback=[]) {
    try { return JSON.parse(localStorage.getItem(prefix+key)) ?? fallback }
    catch { return memory.get(key) ?? fallback }
  }
  function put(key, value) {
    memory.set(key,value);
    try { localStorage.setItem(prefix+key,JSON.stringify(value)) } catch { /* session only */ }
  }
  const apps = () => ({
    knowledge:t('Knowledge','Wissen'), medical:t('Medical','Medizin'), kiwix:t('Library','Bibliothek'),
    tools:t('Tools','Werkzeuge'), maps:t('Maps','Karten'), ops:t('Notes','Notizen'), mesh:'Mesh',
    gaming:t('Games','Spiele'), radio:'Radio', media:t('Media','Medien'), transfer:t('Files','Dateien'),
    translate:t('Translate','Übersetzen'), ask:t('Ask AI','KI fragen'), webbrowser:'Browser',
    settings:t('Settings','Einstellungen'), system:'System', search:t('Search','Suche'),
    vault:t('Vault','Tresor'), terminal:'Terminal'
  });
  const clean = s => String(s || '').trim().slice(0,128);
  function local(url) {
    try {
      const u = new URL(url, location.origin);
      if (u.origin !== location.origin || !Object.hasOwn(apps(),u.pathname.split('/')[1])) return '';
      return u.pathname+u.search+u.hash;
    } catch { return '' }
  }
  const list = key => {
    const rows = get(key);
    return Array.isArray(rows) ? rows.filter(x=>x && x.url && local(x.url)===x.url) : [];
  };
  let current;
  function visit(url,title) {
    url=local(url);
    if (!url) return;
    const app=url.split('/')[1];
    // Notes require an unlocked session. Don't leave their text in browser history.
    if(app==='ops' && url.startsWith('/ops/#note='))title=t('Note','Notiz')+' · '+url.slice(-6);
    if (['terminal','vault','ask','webbrowser','search','mesh','transfer'].includes(app)) url='/'+app+'/';
    current={url,title:url==='/'+app+'/'?'':clean(title),time:Date.now()};
    if (get('paused',false) || ['terminal','vault','search'].includes(app)) return;
    const entries=list('recent').filter(r=>r.url!==url);
    if (entries[0]?.url==='/'+app+'/' && url!==entries[0].url) entries.shift();
    put('recent',[current,...entries].slice(0,40));
  }
  function route(){
    const path=location.pathname;
    const app=path.split('/')[1];
    if(!Object.hasOwn(apps(),app))return;
    if(path.endsWith('/viewer.html') && ['medical','knowledge','kiwix'].includes(app)) {
      visit(path+location.search, new URLSearchParams(location.search).get('title') || document.title.split(' · ')[0]);
    } else if(app==='knowledge' && location.hash && location.hash!=='#/dashboard'){
      visit('/knowledge/'+location.hash,document.title.split(' · ')[0]);
    } else if(!current || app==='knowledge') visit('/'+app+'/');
  }
  // The tabs. Storage opens from System status and shows without them.
  const labels = () => ({
    inbox:t('Notifications','Meldungen'), tasks:t('Tasks','Aufgaben'), recent:t('Recent','Verlauf'),
    favorites:t('Favorites','Favoriten')
  });
  const iconFor = url => ({mesh:'mesh',settings:'shield',system:'warn',kiwix:'book',knowledge:'book',maps:'map',
    media:'mode-entertainment',gaming:'mode-entertainment',medical:'medical',radio:'radio',transfer:'download',
    ops:'book',tools:'tests'}[String(url).split('/')[1]]||'clock');
  const clock = ts => new Date(ts).toLocaleTimeString(t('en-GB','de-DE'),{hour:'2-digit',minute:'2-digit'});
  function day(ts){
    const d=new Date(ts),today=new Date();today.setHours(0,0,0,0);
    const diff=Math.round((today-new Date(d).setHours(0,0,0,0))/86400000);
    return diff<=0?t('Today','Heute'):diff===1?t('Yesterday','Gestern'):d.toLocaleDateString(t('en-GB','de-DE'),{weekday:'long',day:'numeric',month:'long'});
  }
  const appName = x => apps()[x.url.split('/')[1]];
  function size(bytes){
    let n=Number(bytes)||0, i=0;
    while(n>=1024 && i<4){i++;n/=1024}
    return n.toLocaleString(t('en-GB','de-DE'),{maximumFractionDigits:1})+' '+['B','KB','MB','GB','TB'][i];
  }
  let dialog, body, tab, message, generation=0, timer, pending=false, status;
  function el(tag,parent,text,cls){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!=null)node.textContent=text;
    parent.append(node);
    return node;
  }
  function button(parent,text,fn,attr=''){
    const b=el('button',parent,text,'cf-btn');
    b.type='button'; b.onclick=fn;
    if(attr)b.dataset.act=attr;
    return b;
  }
  // Items carry an icon for where they lead and, in dated lists, a time on the right under a day heading.
  let lastDay;
  function row(title,detail,url,{time,icon}={}){
    if(time){
      const heading=day(time);
      if(heading!==lastDay){lastDay=heading;el('h3',body,heading,'ac-day')}
    }
    const r=el('div',body,null,'ac-row');
    if(icon!==false && window.BothyDeck?.icon){
      const box=el('span',r,null,'ac-icon');box.setAttribute('aria-hidden','true');
      window.BothyDeck.icon(box,icon||iconFor(url||''));
    }
    const info=el(url?'a':'div',r,null,'ac-info');
    if(url){
      info.href=local(url);
      info.addEventListener('click',()=>dialog.close());
    }
    el('strong',info,title);
    if(detail)el('small',info,detail);
    if(time)el('time',r,clock(time)).dateTime=new Date(time).toISOString();
    return r;
  }
  function empty(text){
    if(window.BothyDeck)BothyDeck.empty(body,text,tab==='inbox'?'bell':'empty');
    else el('p',body,text,'ac-empty');
  }
  function report(error){ message.textContent=error.message || t('Unavailable','Nicht verfügbar') }
  const countUnread=()=>list('events').filter(x=>!x.seen && x.time>get('read',0)).length;
  function unread(){
    const count=window.BothyDeck?.mode().quiet?0:countUnread();
    window.dispatchEvent(new Event('bothyUnread'));
    for(const node of document.querySelectorAll('[data-activity-open]')){
      node.textContent=t('Activity','Aktivität')+(count?' · '+count:'');
    }
    if(dialog?.open)tabs();
  }
  // The cursor survives clearing the inbox so old service snapshots don't come back.
  function notify(key,signature,url,title,detail='',time=Date.now()){
    const last=get('cursor',{});
    if(!signature || last[key]===signature)return;
    put('cursor',{...last,[key]:signature});
    const rows=list('events');
    rows.push({url,title,detail:clean(detail),time});
    put('events',rows.sort((a,b)=>b.time-a.time).slice(0,60));
    unread();
  }
  function system(data){
    status=data;
    const texts=[...new Set((data.mesh?.texts||[]).filter(Number.isFinite))].sort((a,b)=>a-b);
    const previous=get('mesh',0);
    for(const ts of texts.filter(x=>x>previous).slice(-10)){
      notify('mesh',ts,'/mesh/',t('Incoming Mesh message','Neue Mesh-Nachricht'),'',ts*1000);
      put('mesh',ts);
    }
    const b=data.backup;
    if(b?.verified && b.latest_name)notify('backup',b.latest_name,'/settings/#backup',t('Backup verified','Sicherung geprüft'),'',Date.now()-(Number(b.age_seconds)||0)*1000);
    const issues=data.health?.issues;
    if(Array.isArray(issues)){
      const codes=issues.map(x=>x.code+':'+x.level);
      const old=get('warnings');
      for(const [i,x] of issues.entries())if(!old.includes(codes[i])){
        notify('warning:'+x.code,Date.now(),'/system/',t('System warning','Systemwarnung'),x.message);
      }
      if(JSON.stringify(old)!==JSON.stringify(codes))put('warnings',codes);
    }
  }
  window.addEventListener('bothyStatus',e=>system(e.detail));
  window.addEventListener('storage',unread);
  window.addEventListener('bothyMode',unread);
  window.addEventListener('bothyLanguageChanged',unread);

  function collection(){
    const favorites=tab==='favorites', records=list(tab);
    const controls=el('div',body,null,'ac-controls');
    if(favorites){
      if(current && !records.some(x=>x.url===current.url))button(controls,'☆ '+t('Save current page','Diese Seite merken'),()=>star(current),'save');
      if(!records.length)empty(t('Star an item in Recent or save the page you’re viewing.','Markiere einen Eintrag im Verlauf oder speichere diese Seite.'));
    }else{
      const paused=get('paused',false);
      button(controls,paused?t('Resume history','Verlauf fortsetzen'):t('Pause history','Verlauf pausieren'),()=>{put('paused',!paused);render()},'pause-history');
      if(records.length)button(controls,t('Clear history','Verlauf löschen'),()=>{put('recent',[]);render()},'clear-history');
      if(!records.length)empty(t('Pages you open will appear here.','Geöffnete Seiten erscheinen hier.'));
    }
    const saved=list('favorites');
    function star(x){
      const on=saved.some(y=>y.url===x.url);
      put('favorites',on?saved.filter(y=>y.url!==x.url):[x,...saved]);
      render();
    }
    for(const x of records){
      const name=x.title||appName(x);
      const r=row(name,x.title?appName(x):'',x.url,favorites?{icon:'star'}:{time:x.time});
      const on=saved.some(y=>y.url===x.url);
      const b=button(r,on?'★':'☆',()=>star(x),'star');
      b.setAttribute('aria-pressed',String(on));
      b.setAttribute('aria-label',(on?t('Unstar','Entfernen'):t('Favorite','Merken'))+' · '+name);
      if(!favorites)button(r,t('Remove','Entfernen'),()=>{put(tab,records.filter(y=>x.url!==y.url));render()},'remove');
    }
    message.textContent=t('Saved in this browser only.','Nur in diesem Browser gespeichert.');
  }
  function inbox(){
    const rows=list('events');
    if(!rows.length)empty(t('No notifications yet.','Noch keine Meldungen.'));
    else{
      const controls=el('div',body,null,'ac-controls');
      button(controls,t('Mark all read','Alle gelesen'),()=>{put('read',Date.now());unread();render()},'read');
      button(controls,t('Clear','Leeren'),()=>{put('events',[]);unread();render()},'clear');
    }
    for(const x of rows){
      const r=row(x.title,x.detail,x.url,{time:x.time});
      if(!x.seen && x.time>get('read',0))r.classList.add('ac-new');
      r.querySelector('a').onclick=()=>{put('events',list('events').map(y=>y.time===x.time?{...y,seen:true}:y));unread()};
    }
  }

  const workers = () => ({library:t('Library','Bibliothek'),maps:t('Maps','Karten'),video:'YouTube',media:t('Media','Medien')});
  const destinations={library:'/kiwix/',maps:'/maps/viewer.html',video:'/knowledge/',media:'/media/'};
  const sources={library:'/api/library/downloads',maps:'/api/maps/library',media:'/api/media/status',video:'/api/knowledge-media/api/youtube/jobs'};
  const finished=['ready','complete','failed','index_failed','cancelled'];
  const stateLabel = state => ({
    ready:t('Ready','Bereit'),complete:t('Completed','Fertig'),failed:t('Failed','Fehlgeschlagen'),
    index_failed:t('Indexing failed','Indexierung fehlgeschlagen'),cancelled:t('Stopped','Gestoppt'),
    paused:t('Paused','Pausiert'),pausing:t('Pausing','Wird pausiert'),queued:t('Queued','Wartet'),
    preparing:t('Preparing','Vorbereitung'),estimating:t('Estimating size','Größe berechnen'),
    probing:t('Reading details','Details lesen'),downloading:t('Downloading','Download'),
    indexing:t('Indexing','Indexierung'),committing:t('Saving index','Index speichern'),
    verifying:t('Verifying','Prüfung'),cancelling:t('Stopping','Wird gestoppt'),
    converting:t('Live conversion','Live-Konvertierung'),thumbs:t('Previews','Vorschauen')
  }[state]||state);
  function jobs(key,data){
    if(key==='video')return (data.jobs||[]).map(j=>({id:j.id,title:j.sourceTitle||j.title,state:j.status,percent:j.percent}));
    if(key==='media'){
      const scan=data.scan||{}, items=[];
      if(scan.running || scan.finished_at)items.push({
        id:scan.started_at||scan.finished_at,title:t('Library scan','Mediensuche')+' · '+scan.seen,
        state:scan.running?(scan.cancel_requested?'cancelling':data.scan_paused?'paused':scan.phase):scan.cancelled?'cancelled':scan.error?'failed':'complete'
      });
      if(data.converting)items.push({state:'converting'});
      if(data.thumbnail_queue)items.push({state:'thumbs',title:String(data.thumbnail_queue)});
      return items;
    }
    const j=data.job;
    if(!j?.state || ['estimated','removed'].includes(j.state))return [];
    const total=j.size||j.estimate;
    return [{id:j.id||j.filename,title:j.title||j.name,state:j.state,percent:total?100*(j.downloaded||j.written||0)/total:null}];
  }
  function observe(key,data){
    const items=jobs(key,data);
    for(const j of items.slice(0,12).reverse()){
      if(!j.id || !finished.includes(j.state))continue;
      const signature=key+'-'+j.id+'-'+j.state;
      const known=get('finished');
      if(known.includes(signature))continue;
      put('finished',[signature,...known].slice(0,80));
      notify(key,signature,destinations[key],workers()[key]+' · '+stateLabel(j.state),j.title);
    }
    return items;
  }
  async function read(url){
    const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(6000)});
    if(!r.ok)throw Error('HTTP '+r.status);
    const data=await r.json();
    if(data.ok===false)throw Error(data.error);
    return data;
  }
  async function change(work,after){
    if(pending)return;
    pending=true;
    const token=generation;
    const area=body;
    area.inert=true;
    message.textContent=t('Working…','In Arbeit…');
    try{
      const data=await work();
      if(token===generation)after(data);
    }catch(error){if(token===generation)report(error)}
    finally{pending=false;area.inert=false}
  }
  function command(path,payload={},method='POST'){
    return api().request(path,{method,timeout:16000,...(method==='POST'?{body:JSON.stringify(payload)}:{})});
  }
  function task(key,j){
    const state=j.state;
    const r=row(workers()[key]+(j.title?' · '+j.title:''),stateLabel(state),destinations[key],{icon:{library:'book',maps:'map',video:'mode-entertainment',media:'mode-entertainment'}[key]});
    if(state==='downloading' && Number.isFinite(j.percent)){
      const p=el('progress',r.querySelector('.ac-info'));
      p.max=100;p.value=Math.min(100,Math.max(0,j.percent));p.setAttribute('aria-label',stateLabel(state));
      r.querySelector('small').append(' · '+Math.floor(p.value)+'%');
    }
    const act=(label,fn,confirmFirst=false)=>button(r,label,()=>{
      if(!confirmFirst || confirm(t('Stop this task?','Aufgabe stoppen?')))change(fn,()=>render());
    });
    if(key==='library'){
      if(['preparing','downloading','verifying'].includes(state))act(t('Pause','Pausieren'),()=>command('/library/pause'));
      if(['paused','failed','index_failed'].includes(state))act(t('Resume','Fortsetzen'),()=>command('/library/resume'));
    }
    if(key==='media' && ['indexing','paused'].includes(state)){
      const paused=state==='paused';
      act(paused?t('Resume','Fortsetzen'):t('Pause','Pausieren'),()=>command('/media/scan/'+(paused?'resume':'pause')));
      act(t('Stop','Stopp'),()=>command('/media/scan/cancel'),true);
    }
    if(key==='maps' && ['preparing','downloading','estimating'].includes(state))
      act(t('Stop','Stopp'),()=>command('/maps/cancel',{id:j.id}),true);
    if(key==='video' && !finished.includes(state) && state!=='cancelling')
      act(t('Stop','Stopp'),()=>command('/knowledge-media/youtube/job/'+encodeURIComponent(j.id),{},'DELETE'),true);
  }
  function priorities(){
    change(()=>api().settingsAction({action:'task-weights'}),result=>{
      body.replaceChildren();
      el('p',body,t('Share CPU and disk time between busy services. Changes apply until reboot or until you choose Normal.',
        'Prozessor- und Laufwerkszeit bei Last verteilen. Gilt bis zum Neustart oder bis du Normal wählst.'));
      for(const [key,name] of Object.entries(workers())){
        const r=row(name), s=el('select',r);
        s.setAttribute('aria-label',name);
        const levels=result.details.levels;
        for(const [id,title] of Object.entries({low:t('Low','Niedrig'),normal:'Normal',high:t('High','Hoch')}))s.add(new Option(title,id));
        s.disabled=!levels[key];s.value=levels[key]||'';
        s.onchange=()=>{
          const level=s.value;s.value=levels[key];
          change(()=>api().settingsAction({action:'task-priority',task:key,level}),response=>{
            levels[key]=response.details.levels[key];s.value=levels[key];
            message.textContent=t('Priority updated','Priorität geändert');
          });
        };
      }
      button(body,t('Return to tasks','Zur Aufgabenliste'),()=>render());
      message.textContent='';
    });
  }
  async function refresh(token){
    const rows=[],missing=[];
    const requests=Object.entries(sources).map(async ([key,url])=>{
      try{
        const data=await read(url);
        for(const j of observe(key,data)){
          if(!finished.includes(j.state) || (key==='library' && ['failed','index_failed'].includes(j.state)))rows.push([key,j]);
        }
      }catch{missing.push(workers()[key])}
    });
    if(!status)requests.push(read('/api/status').then(system).catch(()=>missing.push('System')));
    await Promise.all(requests);
    if(token!==generation || pending)return;
    body.replaceChildren();lastDay=null;
    if(tab==='tasks'){
      const tools=el('div',body,null,'ac-controls');
      button(tools,t('Service priorities','Dienstprioritäten'),()=>{clearTimeout(timer);priorities()},'priority');
      button(tools,t('Refresh','Aktualisieren'),()=>render(),'refresh');
      if(rows.length)rows.sort(([a],[b])=>a.localeCompare(b)).forEach(args=>task(...args));
      else empty(t('No active tasks reported.','Keine aktiven Aufgaben gemeldet.'));
      {
        const poll=()=>{
          if(token!==generation)return;
          if(document.hidden||body.contains(document.activeElement)||pending)timer=setTimeout(poll,4000);
          else refresh(token);
        };
        timer=setTimeout(poll,rows.length?5000:30000);
      }
    }else inbox();
    settle();
    message.textContent=missing.length?t('Unavailable · ','Nicht verfügbar · ')+missing.join(', '):t('Updated · ','Aktualisiert · ')+new Date().toLocaleTimeString(document.documentElement.lang.startsWith('de')?'de-DE':'en-GB');
  }

  function storage(){
    const disk=status?.data_disk;
    if(disk)row(disk.free_gb+' GB '+t('free','frei'),disk.percent+' '+t('used','belegt'),'',{icon:'storage'});
    el('p',body,t('Measure local folders on demand. A duplicate scan also compares file contents, up to 256 MB per scan. Originals are never deleted.',
      'Ordner bei Bedarf messen. Die Duplikatsuche vergleicht bis zu 256 MB pro Scan. Originale bleiben erhalten.'));
    const controls=el('div',body,null,'ac-controls');
    for(const verify of [false,true]){
      button(controls,verify?t('Find duplicates','Duplikate suchen'):t('Analyze storage','Speicher prüfen'),()=>{
        change(()=>Promise.all([api().settingsAction({action:'storage-analysis',verify}),read('/api/media/status').catch(()=>null)]),
          ([res,media])=>showStorage(res.details,verify,media?.cache));
      },verify?'duplicates':'analyze');
    }
    message.textContent=t('Requires Settings access.','Einstellungszugriff erforderlich.');
  }
  function showStorage(data,verify,cache){
    body.replaceChildren();
    const names={kiwix:'Kiwix',library:apps().kiwix,media:apps().media,gaming:apps().gaming,knowledge:apps().knowledge,
      maps:apps().maps,'bothy-transfer':apps().transfer,'bothy-imports':t('Imports','Importe'),backups:t('Backups','Sicherungen')};
    const folders=data.folders.sort((a,b)=>b.size-a.size);
    const total=folders.reduce((n,f)=>n+f.size,0);
    row(size(data.free)+' '+t('free of ','frei von ')+size(data.total),size(total)+' · '+t('Measured folders','Gemessene Ordner'));
    if(data.partial)el('p',body,t('Partial results. Some folders or files could not be scanned.','Teilergebnis. Einige Dateien oder Ordner wurden nicht geprüft.'));
    if(verify){
      row(t('Verified duplicates','Geprüfte Duplikate')+' · '+size(data.reclaimable),
        data.checked+t(' files hashed · ',' Dateien geprüft · ')+data.skipped+t(' skipped',' übersprungen'));
      for(const group of data.duplicates)row(group.count+' × '+size(group.size),group.paths.join(' · '));
      el('p',body,t('Up to 20 groups, four paths each. Backups and hard links excluded.','Bis zu 20 Gruppen mit je vier Pfaden. Ohne Sicherungen und Hardlinks.'));
    }
    if(cache){
      const r=row(t('Media previews','Medienvorschauen'),size(cache.artwork_bytes));
      if(cache.artwork_bytes)button(r,t('Clear previews','Vorschauen löschen'),()=>{
        if(confirm(t('Delete generated previews? Media will rebuild them as needed.','Erstellte Vorschauen löschen? Medien erstellt sie bei Bedarf neu.')))
          change(()=>command('/media/cache/clear'),out=>{
            r.remove();message.textContent=size(out.bytes)+' '+t('removed','entfernt');
          });
      },'clear-previews');
    }
    el('p',body,t('Share of measured folders','Anteil der gemessenen Ordner'));
    for(const f of folders){
      const r=row(names[f.name]||f.name,size(f.size)+' · '+f.count+t(' files',' Dateien'));
      const p=el('progress',r.querySelector('.ac-info'));p.max=total||1;p.value=f.size;p.setAttribute('aria-label',names[f.name]);
    }
    button(body,t('New scan','Neuer Scan'),()=>render());
    message.textContent=t('Scan complete','Prüfung abgeschlossen');
  }

  // Tab labels with their counts, and the highlight under the open one.
  function tabs(){
    const nav=dialog.querySelector('.ac-nav');
    if(!nav)return;
    nav.hidden=tab==='storage';
    dialog.querySelector('#activityTitle').textContent=tab==='storage'?t('Storage','Speicher'):t('Activity','Aktivität');
    const count=window.BothyDeck?.mode().quiet?0:countUnread();
    for(const b of nav.querySelectorAll('[data-activity-tab]')){
      const key=b.dataset.activityTab;
      b.textContent=labels()[key]+(key==='inbox'&&count?' · '+count:'');
      b.setAttribute('aria-pressed',String(tab===key));
    }
    if(!nav.hidden)window.BothyDeck?.slide?.(nav,'activity');
  }
  // Rows rise in once per tab, not again on every background refresh.
  let shown;
  function settle(){
    if(shown===tab+generation)return;
    shown=tab+generation;
    window.BothyDeck?.rise?.(body.children);
  }
  function render(){
    clearTimeout(timer);
    generation++;lastDay=null;
    body.replaceChildren();body.scrollTop=0;message.textContent='';
    tabs();
    if(['favorites','recent'].includes(tab)){collection();settle()}
    else if(tab==='storage'){storage();settle()}
    else{
      message.textContent=t('Refreshing…','Aktualisieren…');
      window.BothyDeck?.skeleton(body);
      refresh(generation).catch(report);
    }
  }
  function open(which='inbox'){
    if(pending || dialog?.open || document.querySelector('dialog[open]'))return;
    dialog=el('dialog',document.body,null,'deck-sheet');
    dialog.id='deckActivity';dialog.setAttribute('aria-labelledby','activityTitle');
    const header=el('header',dialog);
    el('h2',header,t('Activity','Aktivität')).id='activityTitle';
    const nav=el('div',dialog,null,'ac-nav');
    nav.setAttribute('data-rf-no-icons','');
    for(const [key,name] of Object.entries(labels())){
      const b=button(nav,name,()=>{if(!pending){tab=key;render()}});
      b.dataset.activityTab=key;
    }
    body=el('div',dialog,null,'deck-list');
    message=el('footer',dialog);message.setAttribute('role','status');
    dialog.onclose=e=>{
      if(dialog===e.target){generation++;clearTimeout(timer)}
      e.target.remove();
    };
    tab=which;
    dialog.showModal();render();
  }
  window.BothyActivity={visit,observe,open,count:countUnread,refresh:render,
    canSave:url=>!!local(url)&&!/^\/(vault|terminal|webbrowser|search|ask)\//.test(url),
    saved:url=>list('favorites').some(x=>x.url===local(url)),
    star(url,title){
      url=local(url);
      if(!url||!this.canSave(url))return;
      const saved=list('favorites');
      put('favorites',this.saved(url)?saved.filter(x=>x.url!==url):[{url,title:clean(title),time:Date.now()},...saved]);
    }
  };
  document.addEventListener('keydown',e=>{
    if(!e.altKey || e.code!=='KeyA' || e.ctrlKey || e.metaKey || e.repeat)return;
    if([...document.querySelectorAll('[aria-modal=true]')].some(node=>node.getClientRects().length))return;
    e.preventDefault();open();
  });
  document.addEventListener('click',e=>{
    const trigger=e.target.closest('[data-activity-open]');
    if(!trigger)return;
    const sheet=trigger.closest('dialog');
    if(sheet){sheet.addEventListener('close',()=>open(),{once:true});sheet.close()}
    else open();
  });
  window.addEventListener('hashchange',()=>setTimeout(route));
  window.addEventListener('DOMContentLoaded',()=>{route();unread()});
})();
