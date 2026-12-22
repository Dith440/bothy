const cdGameTitle=g=>window.BothyTitles.game(g&&g.title);
/* BOTHY_GAMING_HUB_V1 */
(()=>{'use strict';
const API='/api/gaming';
const $=(s,r=document)=>r.querySelector(s);const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const state={status:null,games:[],total:0,tab:'library',system:'all',favorite:false,recent:false,q:'',selectedGame:null,poll:null,libraryKey:'',libraryRevision:0,scanAsked:false};
const dict={
  en:{kicker:'Native emulation',title:'Games',subtitle:'Your games on this Bothy.',games:'Games',controllers:'Controllers',storage:'Free',gamingMode:'While a game runs',scan:'Look for games',retroarchMenu:'RetroArch menu',libraryLabel:'Game library',sidebarTitle:'Gaming',sidebarCopy:'Your games, saves and controllers.',library:'Library',setup:'Setup',activity:'Activity',browseGames:'Browse games',refresh:'Refresh',searchPlaceholder:'Search games',system:'System',favorites:'Favorites',recent:'Recent',noGames:'No games found',noGamesCopy:'Add your own game files from this device or a USB stick.',addGames:'Add games',noMatch:'No matching games',noMatchCopy:'Try another search, system or filter.',showMore:'Show more',addPicture:'Add picture',changePicture:'Change picture',removePicture:'Remove picture',removePictureAsk:'Remove this picture from the Bothy?',pictureWorking:'Saving the picture…',pictureSaved:'Picture saved.',pictureRemoved:'Picture removed.',pictureBad:'This file can’t be opened as a picture. Use a JPG, PNG or WebP file.',deleteGame:'Delete game',deleteForGood:'Delete for good',keepGame:'Keep it',deleteText:(n,size,files)=>`Delete “${n}” (${files===1?'1 file':`${files} files`}, ${size}) from the Bothy? This can’t be undone. Your saves stay, so you can add the game again and continue.`,deleteWorking:'Deleting…',deleted:n=>`“${n}” was deleted.`,deleteBusy:'A game is running. Stop it first.',shownOf:(n,m)=>`${n} of ${m} games`,scanDone:n=>`Scan finished: ${n} game${n===1?'':'s'}.`,failedStart:n=>`“${n}” didn’t start.`,failedGame:n=>`“${n}” closed with an error.`,stopping:'Stopping the game…',stopped:'The game was stopped.',exitCode:n=>`Exit code ${n}`,systemSetup:'System setup',emulatorsControllers:'Emulators and controllers',setupCopy:'The Bothy never downloads games or BIOS files.',emulatorHealth:'Emulators',controllerHelp:'Connect your controller before you start a game; common USB and Bluetooth controllers work by themselves. To leave a game, hold Select and Start for two seconds.',controllerSetup:'Set its buttons in the RetroArch menu',controllerSetupPill:'Needs setup',psxBios:'PlayStation BIOS',biosCopy:'PlayStation games run better with a BIOS file from your own console. It goes here:',importBios:'Import BIOS',modeOne:'The browser on the Bothy’s screen closes.',modeTwo:'Some services pause so the game has more memory.',modeThree:'Everything comes back when you leave the game.',modeFour:'Maps, Library, Mesh and Settings stay as they are.',operations:'Operations',activityAndRecovery:'Activity',stopGame:'Stop game',backupState:'Back up saves',currentSession:'Current session',jobs:'Working on',history:'History',backupNoteTitle:'What a backup holds',backupNote:'Saves, settings, screenshots and the game list. Not the games and BIOS files themselves.',launch:'Launch',favorite:'Favorite',unfavorite:'Remove favorite',ready:'Ready',missing:'Missing',idle:'Idle',active:'Active',starting:'Starting',running:'Running',connected:'Connected',piOnly:'Games start on this screen',remoteBrowse:'Games start on the Bothy’s own screen',gamesCount:n=>`${n} game${n===1?'':'s'}`,scanStarted:'Looking for games.',backupStarted:'Backing up your saves.',launchConfirm:t=>`Launch “${t}”? The browser on the Bothy closes and comes back when you leave the game.`,menuConfirm:'Open the RetroArch menu? The browser on the Bothy closes until you leave it.',launchScheduled:'The game is starting.',noController:'No controller found.',notInstalled:'Not installed',experimental:'May not run well',lastPlayed:'Last played',playCount:'Played',engine:'Emulator',fileSize:'File size',never:'Never',times:n=>`${n} time${n===1?'':'s'}`,requestFailed:'Request failed',localOnly:'This works only on the Bothy’s own screen.',apiOffline:'Games isn’t answering',apiReady:'Ready',biosReady:'BIOS found',biosMissing:'BIOS missing',allGames:'All games',jobEmpty:'Nothing right now.',historyEmpty:'Nothing yet.',sessionIdle:'No game is running',sessionIdleCopy:'Pick a game in the Library.',stopConfirm:'Stop the game and go back to the Bothy?',returned:'Back from the game.'},
  de:{kicker:'Native Emulation',title:'Spiele',subtitle:'Deine Spiele auf diesem Bothy.',games:'Spiele',controllers:'Controller',storage:'Frei',gamingMode:'Während ein Spiel läuft',scan:'Spiele suchen',retroarchMenu:'RetroArch-Menü',libraryLabel:'Spielebibliothek',sidebarTitle:'Gaming',sidebarCopy:'Deine Spiele, Spielstände und Controller.',library:'Bibliothek',setup:'Einrichtung',activity:'Aktivität',browseGames:'Spiele durchsuchen',refresh:'Aktualisieren',searchPlaceholder:'Spiele suchen',system:'System',favorites:'Favoriten',recent:'Zuletzt',noGames:'Keine Spiele gefunden',noGamesCopy:'Füge eigene Spieldateien von diesem Gerät oder einem USB-Stick hinzu.',addGames:'Spiele hinzufügen',noMatch:'Keine passenden Spiele',noMatchCopy:'Versuche eine andere Suche, ein anderes System oder einen anderen Filter.',showMore:'Mehr anzeigen',addPicture:'Bild hinzufügen',changePicture:'Bild ändern',removePicture:'Bild entfernen',removePictureAsk:'Dieses Bild vom Bothy entfernen?',pictureWorking:'Bild wird gespeichert…',pictureSaved:'Bild gespeichert.',pictureRemoved:'Bild entfernt.',pictureBad:'Diese Datei lässt sich nicht als Bild öffnen. Nimm eine JPG-, PNG- oder WebP-Datei.',deleteGame:'Spiel löschen',deleteForGood:'Endgültig löschen',keepGame:'Behalten',deleteText:(n,size,files)=>`„${n}“ (${files===1?'1 Datei':`${files} Dateien`}, ${size}) vom Bothy löschen? Das lässt sich nicht rückgängig machen. Deine Spielstände bleiben, du kannst das Spiel also wieder hinzufügen und weiterspielen.`,deleteWorking:'Wird gelöscht…',deleted:n=>`„${n}“ wurde gelöscht.`,deleteBusy:'Ein Spiel läuft. Beende es zuerst.',shownOf:(n,m)=>`${n} von ${m} Spielen`,scanDone:n=>`Scan fertig: ${n} Spiel${n===1?'':'e'}.`,failedStart:n=>`„${n}“ ist nicht gestartet.`,failedGame:n=>`„${n}“ wurde mit einem Fehler beendet.`,stopping:'Spiel wird beendet…',stopped:'Das Spiel wurde beendet.',exitCode:n=>`Code ${n}`,systemSetup:'Systemeinrichtung',emulatorsControllers:'Emulatoren und Controller',setupCopy:'Der Bothy lädt nie Spiele oder BIOS-Dateien herunter.',emulatorHealth:'Emulatoren',controllerHelp:'Verbinde deinen Controller, bevor du ein Spiel startest; übliche USB- und Bluetooth-Controller funktionieren von selbst. Um ein Spiel zu verlassen, halte Select und Start zwei Sekunden lang.',controllerSetup:'Belege die Tasten im RetroArch-Menü',controllerSetupPill:'Einrichten',psxBios:'PlayStation-BIOS',biosCopy:'PlayStation-Spiele laufen besser mit einer BIOS-Datei aus deiner eigenen Konsole. Sie kommt hierhin:',importBios:'BIOS importieren',modeOne:'Der Browser am Bildschirm des Bothy wird geschlossen.',modeTwo:'Einige Dienste machen Pause, damit das Spiel mehr Speicher hat.',modeThree:'Alles kommt zurück, wenn du das Spiel verlässt.',modeFour:'Karten, Bibliothek, Mesh und Einstellungen bleiben, wie sie sind.',operations:'Betrieb',activityAndRecovery:'Aktivität',stopGame:'Spiel beenden',backupState:'Spielstände sichern',currentSession:'Aktuelle Sitzung',jobs:'In Arbeit',history:'Verlauf',backupNoteTitle:'Was gesichert wird',backupNote:'Spielstände, Einstellungen, Bildschirmfotos und die Spieleliste. Nicht die Spiele und BIOS-Dateien selbst.',launch:'Starten',favorite:'Favorit',unfavorite:'Favorit entfernen',ready:'Bereit',missing:'Fehlt',idle:'Inaktiv',active:'Aktiv',starting:'Startet',running:'Läuft',connected:'Verbunden',piOnly:'Spiele starten an diesem Bildschirm',remoteBrowse:'Spiele starten am Bildschirm des Bothy',gamesCount:n=>`${n} Spiel${n===1?'':'e'}`,scanStarted:'Spiele werden gesucht.',backupStarted:'Spielstände werden gesichert.',launchConfirm:t=>`„${t}“ starten? Der Browser am Bothy wird geschlossen und kommt nach dem Spiel zurück.`,menuConfirm:'RetroArch-Menü öffnen? Der Browser am Bothy wird so lange geschlossen.',launchScheduled:'Das Spiel startet.',noController:'Kein Controller gefunden.',notInstalled:'Nicht installiert',experimental:'Läuft vielleicht nicht gut',lastPlayed:'Zuletzt gespielt',playCount:'Gestartet',engine:'Emulator',fileSize:'Dateigröße',never:'Nie',times:n=>`${n} Mal`,requestFailed:'Anfrage fehlgeschlagen',localOnly:'Das geht nur am Bildschirm des Bothy.',apiOffline:'Spiele antwortet nicht',apiReady:'Bereit',biosReady:'BIOS gefunden',biosMissing:'BIOS fehlt',allGames:'Alle Spiele',jobEmpty:'Gerade nichts.',historyEmpty:'Noch nichts.',sessionIdle:'Kein Spiel läuft',sessionIdleCopy:'Such dir ein Spiel in der Bibliothek aus.',stopConfirm:'Spiel beenden und zum Bothy zurückkehren?',returned:'Zurück vom Spiel.'}
};
function lang(){return document.documentElement.lang==='de'?'de':'en'}function t(key,...args){const value=dict[lang()][key]??dict.en[key]??key;return typeof value==='function'?value(...args):value}
function escapeHtml(v){return String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
async function api(path,options={}){const response=await fetch(`${API}${path}`,{credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',...(options.headers||{})},...options});let data={};try{data=await response.json()}catch{}if(!response.ok||data.ok===false)throw new Error(data.message||data.error||`${response.status} ${response.statusText}`);return data}
function toast(message,error=false,time=4800){const el=$('#gamingToast');el.textContent=message;el.classList.toggle('error',error);el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>{el.hidden=true},time)}
function formatDate(value){if(!value)return t('never');try{return new Intl.DateTimeFormat(lang()==='de'?'de-DE':'en-GB',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value))}catch{return value}}
function setTab(name){if(name==='setup'&&!emulatorJob)emulatorAction('status');state.tab=name;$$('[data-gaming-tab]').forEach(btn=>{const on=btn.dataset.gamingTab===name;btn.classList.toggle('active',on);btn.setAttribute('aria-selected',on?'true':'false')});$$('[data-gaming-panel]').forEach(panel=>{const on=panel.dataset.gamingPanel===name;panel.hidden=!on;panel.classList.toggle('active',on)});if(name==='activity'){loadJobs();loadActivity()}if(name==='setup')renderSetup();history.replaceState(null,'',`#${name}`)}
function applyI18n(){$$('[data-i18n]').forEach(el=>{const key=el.dataset.i18n;if(dict[lang()][key]!=null&&typeof dict[lang()][key]!=='function')el.textContent=t(key)});$$('[data-i18n-placeholder]').forEach(el=>el.setAttribute('placeholder',t(el.dataset.i18nPlaceholder)));renderSystems();renderStatus();renderLibrary();renderSetup();renderJobs();renderActivity()}
// Saved messages are English: the other words for them, and the kinds and states they come with.
const WORDS={scan:['Scan','Scan'],session:['Game','Spiel'],launch:['Start','Start'],import:['USB','USB'],upload:['Upload','Upload'],backup:['Backup','Sicherung'],delete:['Deleted','Gelöscht'],queued:['Waiting','Wartet'],working:['Running','Läuft'],done:['Done','Fertig'],failed:['Failed','Fehlgeschlagen'],'job-scan':['Library scan','Bibliotheksscan'],'job-import':['Games from USB','Spiele von USB'],'job-backup':['Gaming backup','Gaming-Sicherung']};
function word(key){return WORDS[key]?.[lang()==='de'?1:0]??key}
const MESSAGES=[
  [/^Library scan found (\d+) game\(s\)\.$/,(n)=>[`${n} game${n==='1'?'':'s'} in the library.`,`${n} Spiel${n==='1'?'':'e'} in der Bibliothek.`]],
  [/^Imported (\d+) (\w+) file\(s\) from USB\.$/,(n,k)=>[`${n} file${n==='1'?'':'s'} added from USB (${k}).`,`${n} Datei${n==='1'?'':'en'} von USB hinzugefügt (${k}).`]],
  [/^Uploaded (.+) \((\w+)\)\.$/,(n,k)=>[`${n} added (${k}).`,`${n} hinzugefügt (${k}).`]],
  [/^Deleted (.+)\.$/,n=>[`${n} deleted.`,`${n} gelöscht.`]],
  [/^Launching (.+)\.$/,n=>[`${n} started.`,`${n} gestartet.`]],
  [/^Finished (.+) \((\d+) min\)\.$/,(n,m)=>[`${n} played for ${m} min.`,`${n} ${m} Min. gespielt.`]],
  [/^Stopped (.+) \((\d+) min\)\.$/,(n,m)=>[`${n} stopped after ${m} min.`,`${n} nach ${m} Min. beendet.`]],
  [/^(.+) didn't start\.$/,n=>[`${n} didn’t start.`,`${n} ist nicht gestartet.`]],
  [/^(.+) closed with an error\.$/,n=>[`${n} closed with an error.`,`${n} wurde mit einem Fehler beendet.`]],
  [/^(.+) exited with code (-?\d+)\.$/,(n,c)=>[`${n} closed (code ${c}).`,`${n} beendet (Code ${c}).`]],
  [/^Created gaming state backup (.+)\.$/,n=>[`Backup saved: ${n}`,`Sicherung gespeichert: ${n}`]],
];
function messageText(message){for(const [pattern,words] of MESSAGES){const found=String(message).match(pattern);if(found)return words(...found.slice(1))[lang()==='de'?1:0]}return message}
function engineName(engine){return engine?.available?engine.name:t('notInstalled')}
function setLocalActions(){const local=!!state.status?.local_actions;$$('[data-local-action]').forEach(el=>{el.disabled=!local;el.title=local?'':t('localOnly')});$('#localAccessText').textContent=local?t('piOnly'):t('remoteBrowse')}
function renderSystems(){const systems=state.status?.systems||{};const filter=$('#systemFilter');if(!filter)return;
  // Only when it changes: filling it again closes the list someone has open.
  const key=lang()+Object.keys(systems).join();if(filter.dataset.filled===key)return;filter.dataset.filled=key;
  filter.innerHTML=`<option value="all">${escapeHtml(t('allGames'))}</option>`+Object.entries(systems).map(([id,val])=>`<option value="${id}">${escapeHtml(lang()==='de'?val.label_de:val.label_en)}</option>`).join('');filter.value=systems[state.system]?state.system:'all'}
function sessionStateLabel(session){if(!session?.active)return t('idle');if(session.phase==='scheduled'||session.phase==='launching')return t('starting');return t('running')}
function renderStatus(){const s=state.status;if(!s)return;$('#heroGameCount').textContent=s.game_count??0;$('#heroControllerCount').textContent=s.controllers?.length??0;$('#heroFreeSpace').textContent=s.disk?`${s.disk.free_gb} GB`:'--';const session=s.session||{};const active=!!session.active;$('#heroSessionState').textContent=sessionStateLabel(session);$('#heroSessionState').dataset.state=active?'active':'idle';$('#navLibraryCount').textContent=s.game_count??0;const engines=Object.values(s.engines||{});const ready=engines.filter(e=>e.available).length;$('#navSetupState').textContent=`${ready}/${engines.length}`;$('#apiStateDot').classList.add('ready');$('#apiStateText').textContent=t('apiReady');$('#navJobCount').textContent=(s.jobs||[]).filter(j=>['queued','working'].includes(j.state)).length;$('#stopSessionBtn').disabled=!active;$('#heroStopBtn').hidden=!active;$('#launchMenuBtn').hidden=active;$('#sessionCard').dataset.state=active?'active':'idle';$('#sessionTitle').textContent=active?(session.title||t('running')):t('sessionIdle');$('#sessionMessage').textContent=active?(session.phase==='scheduled'?t('launchScheduled'):session.message||t('running')):t('sessionIdleCopy');$('#sessionBadge').textContent=sessionStateLabel(session);$('#sessionBadge').dataset.state=active?'active':'idle';setLocalActions();renderSetup()}
function renderSetup(){const s=state.status;if(!s)return;const key=JSON.stringify([lang(),s.engines,s.controllers,s.bios]);if(state.setupKey===key)return;state.setupKey=key;$('#biosPath').textContent=`${s.bios?.psx?.directory||''}/`;const entries=Object.entries(s.engines||{});$('#engineSummary').textContent=`${entries.filter(([,v])=>v.available).length}/${entries.length} ${t('ready')}`;$('#engineSummary').dataset.state=entries.some(([,v])=>v.available)?'ready':'attention';$('#engineList').innerHTML=entries.map(([key,engine])=>{const sys=s.systems[key]||{};return `<div class="gaming-engine-row"><div><strong>${escapeHtml(lang()==='de'?sys.label_de:sys.label_en)}</strong><span>${escapeHtml(engineName(engine))}${engine.experimental?` · ${escapeHtml(t('experimental'))}`:''}</span></div><span class="gaming-status-pill" data-state="${engine.available?'ready':'attention'}">${escapeHtml(engine.available?t('ready'):t('missing'))}</span></div>`}).join('');const controllers=s.controllers||[];$('#controllerBadge').textContent=controllers.length;$('#controllerList').innerHTML=controllers.length?controllers.map(c=>`<div class="gaming-controller-row"><div><strong>${escapeHtml(c.name)}</strong>${c.ready===false?`<span>${escapeHtml(t('controllerSetup'))}</span>`:''}</div><span class="gaming-status-pill" data-state="${c.ready===false?'attention':'ready'}">${escapeHtml(t(c.ready===false?'controllerSetupPill':'ready'))}</span></div>`).join(''):`<div class="gaming-empty compact"><p>${escapeHtml(t('noController'))}</p></div>`;const bios=s.bios?.psx;$('#biosStatus').textContent=bios?.ready?t('biosReady'):t('biosMissing');$('#biosStatus').dataset.state=bios?.ready?'ready':'attention';}
function libraryKey(s){return JSON.stringify([s.game_count,s.last_scan,s.last_session?.ended_at,Object.values(s.engines||{}).map(e=>e.core||e.command)])}
async function loadStatus(silent=false){try{const data=await api('/status');const before=state.libraryKey;state.status=data;state.libraryKey=libraryKey(data);renderSystems();renderStatus();
    // A scan, a game or an emulator install changed the library: show it.
    if(before&&before!==state.libraryKey){await loadLibrary();if(state.scanAsked&&data.last_scan){state.scanAsked=false;toast(t('scanDone',data.last_scan.files))}}
  }catch(error){$('#apiStateDot').classList.remove('ready');$('#apiStateText').textContent=t('apiOffline');if(!silent)toast(`${t('apiOffline')}: ${error.message}`,true)}}
const PAGE=250;
// The library comes in pages of 250. `more` adds the next one; otherwise as many as were shown are read again.
async function loadLibrary({more=false,reset=false}={}){const revision=++state.libraryRevision;const want=more?state.games.length+PAGE:Math.max(PAGE,reset?0:state.games.length);const games=more?[...state.games]:[];
  const button=$('#showMoreGames');button.disabled=true;
  try{let total=0;do{const params=new URLSearchParams({system:state.system,q:state.q,favorite:state.favorite?'1':'0',recent:state.recent?'1':'0',limit:String(PAGE),offset:String(games.length)});const data=await api(`/library?${params}`);if(revision!==state.libraryRevision)return;total=data.total||0;const page=data.games||[];const known=new Set(games.map(game=>game.id));games.push(...page.filter(game=>!known.has(game.id)));if(!page.length)break}while(games.length<Math.min(want,total));state.games=games;state.total=total;renderLibrary()}catch(error){if(revision===state.libraryRevision)toast(`${t('requestFailed')}: ${error.message}`,true)}finally{button.disabled=false}}
function renderLibrary(){const grid=$('#gameGrid'),empty=$('#libraryEmpty');if(!grid||!empty)return;const more=state.games.length<state.total,filtered=!!(state.q||state.favorite||state.recent||state.system!=='all');$('#librarySummary').textContent=more?t('shownOf',state.games.length,state.total):t('gamesCount',state.total);$('#showMoreGames').hidden=!more;empty.querySelector('h3').textContent=t(filtered?'noMatch':'noGames');empty.querySelector('p').textContent=t(filtered?'noMatchCopy':'noGamesCopy');empty.querySelector('button').hidden=filtered;const scan=state.status?.last_scan;$('#libraryScanState').textContent=scan?.scanned_at?`Scan: ${formatDate(scan.scanned_at)}`:'Scan: --';empty.hidden=state.games.length!==0;grid.hidden=state.games.length===0;grid.innerHTML=state.games.map(game=>`<article class="gaming-game-card" data-game-id="${game.id}"><button class="gaming-favorite-btn ${game.favorite?'active':''}" type="button" data-game-favorite="${game.id}" aria-label="${escapeHtml(game.favorite?t('unfavorite'):t('favorite'))}">★</button><div class="gaming-game-art">${game.artwork_url?`<img src="${game.artwork_url}" alt="" loading="lazy">`:'<span>▶</span>'}</div><div class="gaming-game-copy"><div class="gaming-game-meta"><span class="gaming-system-chip">${escapeHtml(game.system_short)}</span><span>${escapeHtml(game.size_label)}</span></div><h3>${escapeHtml(cdGameTitle(game))}</h3><div class="gaming-game-actions"><button class="gaming-btn quiet" type="button" data-game-detail="${game.id}">Info</button><button class="gaming-btn primary" type="button" data-game-launch="${game.id}" ${!state.status?.local_actions||!game.launch_ready?'disabled':''}>${escapeHtml(t('launch'))}</button></div></div></article>`).join('')}
function gameById(id){return state.games.find(g=>g.id===id)||null}
function diagnostics(game){
  const german=lang()==='de', s=state.status||{}, tips=[];
  if(!s.local_actions) tips.push(t('localOnly'));
  if(!game.launch_ready) tips.push(german?'Emulator unter Einrichtung prüfen.':'Check the emulator in Setup.');
  if(game.system==='psx'&&!s.bios?.psx?.ready) tips.push(t('biosMissing'));
  if(game.system==='gamecube'&&s.diagnostics?.xwayland===false) tips.push(german?'XWayland fehlt. Bei Videofehlern in Dolphin prüfen.':'XWayland missing. Check it if Dolphin video fails.');
  if((s.controllers||[]).some(c=>c.ready===false))tips.push(t('controllerSetup'));
  if(game.experimental) tips.push(t('experimental')+'.');
  if(game.launch_ready) tips.push(german?'Beenden: Select + Start 2 Sekunden halten oder „Spiel stoppen“.':'Exit by holding Select + Start for 2 seconds or using Stop game.');
  return tips.join(' ');
}
function testInput(){
  const say=(en,de)=>lang()==='de'?de:en;
  const dialog=document.createElement('dialog');
  dialog.className='deck-sheet';dialog.id='deckInput';dialog.setAttribute('aria-labelledby','deckTestTitle');
  dialog.innerHTML='<header><h2 id="deckTestTitle"></h2><p></p></header><div class="deck-list"><h3></h3><p data-key aria-live="polite"></p><pre data-pad></pre></div>';
  dialog.querySelector('h2').textContent=say('Test inputs','Eingaben testen');
  dialog.querySelector('header p').textContent=say('Press a key or move a stick. Escape closes this test.','Taste drücken oder Stick bewegen. Esc beendet den Test.');
  dialog.querySelector('h3').textContent=say('Keyboard','Tastatur');
  const key=dialog.querySelector('[data-key]'),pad=dialog.querySelector('[data-pad]');
  key.textContent='—';
  function handle(e){
    if(!dialog.open || e.key==='Escape'||e.key==='Tab')return;
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    e.stopImmediatePropagation();e.preventDefault();key.textContent=e.code||e.key;
  }
  function draw(){
    if(!dialog.open || document.hidden)return;
    let pads=[];
    try{pads=Array.from(navigator.getGamepads?.()||[]).filter(Boolean)}catch(_){}
    const text=pads.map(p=>[p.id,say('Buttons','Tasten')+' · '+(p.buttons.map((b,i)=>b.pressed?i:null).filter(n=>n!==null).join(' ')||'—'),
      say('Axes','Achsen')+' · '+p.axes.map(a=>a.toFixed(2)).join('  ')].join('\n')).join('\n\n')||
      say('No gamepad input yet. Press a button on the controller.','Noch keine Gamepad-Eingabe. Drücke eine Controller-Taste am Gerät.');
    if(text!==pad.textContent)pad.textContent=text;
  }
  document.body.append(dialog);dialog.showModal();
  window.addEventListener('keydown',handle,true);
  const timer=setInterval(draw,100);draw();
  dialog.addEventListener('close',()=>{clearInterval(timer);window.removeEventListener('keydown',handle,true);dialog.remove()},{once:true});
}
function openGame(game){
  window.BothyActivity?.visit('/gaming/#game='+encodeURIComponent(game.id),cdGameTitle(game));
  state.selectedGame=game;$('#gameDetailSystem').textContent=`${game.system_short} · ${lang()==='de'?game.system_label_de:game.system_label_en}`;$('#gameDialogTitle').textContent=cdGameTitle(game);$('#gameDetailPath').textContent=game.relpath;$('#gameDetailArt').innerHTML=game.artwork_url?`<img src="${game.artwork_url}" alt="">`:'<span>▶</span>';$('#gameDetailStats').innerHTML=`<div><span>${t('engine')}</span><strong>${escapeHtml(engineName(game.engine))}</strong></div><div><span>${t('fileSize')}</span><strong>${escapeHtml(game.size_label)}</strong></div><div><span>${t('lastPlayed')}</span><strong>${escapeHtml(formatDate(game.last_played))}</strong></div><div><span>${t('playCount')}</span><strong>${escapeHtml(t('times',game.play_count))}</strong></div>`;$('#gameFavoriteBtn').textContent=game.favorite?t('unfavorite'):t('favorite');$('#gameLaunchBtn').disabled=!state.status?.local_actions||!game.launch_ready;$('#gameLaunchWarning').textContent=diagnostics(game);$('#gamePictureBtn').textContent=t(game.artwork_url?'changePicture':'addPicture');$('#gamePictureRemoveBtn').hidden=!game.artwork_url;if(!$('#gameDialog').open){manageNote('');$('#gameDeleteBox').hidden=true;$('#gameDialog').showModal()}}
// Pictures and deleting go through the Settings gateway (with the PIN). What happens is said in the window itself: a toast would be behind it.
function manageNote(text,error=false){const el=$('#gameManageNote');el.textContent=text;el.classList.toggle('error',error)}
function manageBusy(on){$$('.gaming-dialog-manage button,.gaming-delete-box button').forEach(el=>{el.disabled=on})}
// A phone's photo is several MB; 900 pixels are plenty for a card, and quick to load on the Bothy.
async function smallPicture(file){const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();const scale=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.86));if(!blob)throw new Error();return new File([blob],'picture.jpg',{type:'image/jpeg'})}catch{throw new Error(t('pictureBad'))}finally{URL.revokeObjectURL(url)}}
function gameChanged(game){const i=state.games.findIndex(g=>g.id===game.id);if(i>=0)state.games[i]=game;renderLibrary();if($('#gameDialog').open&&state.selectedGame?.id===game.id)openGame(game)}
async function manage(work){manageBusy(true);try{await work()}catch(error){manageNote(error.message,true)}finally{manageBusy(false)}}
function addPicture(file){const game=state.selectedGame;if(!game||!file)return;manage(async()=>{manageNote(t('pictureWorking'));const small=await smallPicture(file);const data=await window.BothyProtectedAPI.upload('/gaming/upload',small,{query:{system:'picture',game:game.id}});gameChanged(data.game);manageNote(t('pictureSaved'))})}
function removePicture(){const game=state.selectedGame;if(!game||!confirm(t('removePictureAsk')))return;manage(async()=>{const data=await window.BothyProtectedAPI.request('/gaming/picture/remove',{body:JSON.stringify({id:game.id})});gameChanged(data.game);manageNote(t('pictureRemoved'))})}
function askDelete(){const game=state.selectedGame;if(!game)return;if(state.status?.session?.active){manageNote(t('deleteBusy'),true);return}manage(async()=>{manageNote('');const data=await api(`/game?id=${encodeURIComponent(game.id)}`);if(state.selectedGame?.id!==game.id)return;$('#gameDeleteText').textContent=t('deleteText',cdGameTitle(game),data.files_size_label,data.files.length);$('#gameDeleteBox').hidden=false;$('#gameDeleteBox').scrollIntoView({block:'nearest'});$('#gameDeleteCancelBtn').disabled=false;$('#gameDeleteCancelBtn').focus()})}
function deleteGame(){const game=state.selectedGame;if(!game)return;manage(async()=>{manageNote(t('deleteWorking'));await window.BothyProtectedAPI.request('/gaming/delete',{body:JSON.stringify({id:game.id})});$('#gameDialog').close();toast(t('deleted',cdGameTitle(game)));await loadLibrary();await loadStatus(true);loadActivity()})}
async function toggleFavorite(game){try{await api('/favorite',{method:'POST',body:JSON.stringify({id:game.id,favorite:!game.favorite})});game.favorite=!game.favorite;renderLibrary();if(state.selectedGame?.id===game.id)openGame(game)}catch(error){toast(error.message,true)}}
async function launchGame(game){if(!state.status?.local_actions){toast(t('localOnly'),true);return}if(!game.launch_ready){toast(t('notInstalled'),true);return}if(!confirm(t('launchConfirm',cdGameTitle(game))))return;try{await api('/launch',{method:'POST',body:JSON.stringify({id:game.id})});toast(t('launchScheduled'));$('#gameDialog').close();schedulePoll(1500)}catch(error){toast(error.message,true)}}
async function scanLibrary(){try{await api('/scan',{method:'POST',body:'{}'});state.scanAsked=true;toast(t('scanStarted'));schedulePoll(1000)}catch(error){toast(error.message,true)}}
async function launchMenu(){if(!confirm(t('menuConfirm')))return;try{await api('/menu',{method:'POST',body:'{}'});toast(t('launchScheduled'))}catch(error){toast(error.message,true)}}
// The Bothy's own page is closed while a game runs, so this mostly comes from another device, with the Settings PIN.
async function stopSession(){if(!confirm(t('stopConfirm')))return;const buttons=[$('#stopSessionBtn'),$('#heroStopBtn')];buttons.forEach(el=>{el.disabled=true});try{if(state.status?.local_actions){toast(t('stopping'),false,20000);await api('/stop',{method:'POST',body:'{}'})}else{await window.BothyProtectedAPI.ensureUnlocked();toast(t('stopping'),false,20000);await window.BothyProtectedAPI.request('/gaming/stop',{body:'{}'})}toast(t('stopped'))}catch(error){toast(error.message,true)}finally{buttons.forEach(el=>{el.disabled=false});await loadStatus(true);schedulePoll()}}
function renderJobs(){const jobs=state.status?.jobs||state.jobs||[];const root=$('#jobList');if(!root)return;root.innerHTML=jobs.length?jobs.map(job=>{const total=Number(job.total)||0,progress=Number(job.progress)||0,pct=total?Math.min(100,Math.round(progress/total*100)):(job.state==='done'?100:0);return `<div class="gaming-job-row"><div><strong>${escapeHtml(WORDS['job-'+job.kind]?word('job-'+job.kind):job.title||job.kind)}</strong><span>${escapeHtml(job.state==='failed'?job.error||word('failed'):job.current||word(job.state))}</span><div class="gaming-progress"><span style="width:${pct}%"></span></div></div><span class="gaming-status-pill" data-state="${job.state==='done'?'ready':job.state==='failed'?'failed':job.state==='working'?'active':'idle'}">${escapeHtml(word(job.state))}</span></div>`}).join(''):`<div class="gaming-empty compact"><p>${escapeHtml(t('jobEmpty'))}</p></div>`}
async function loadJobs(){try{const data=await api('/jobs');state.jobs=data.jobs||[];renderJobs();$('#navJobCount').textContent=state.jobs.filter(j=>['queued','working'].includes(j.state)).length}catch(error){toast(error.message,true)}}
function activityDetail(item){const d=item.details||{};return item.kind!=='session'||d.stopped?'':d.error||(d.returncode?t('exitCode',d.returncode):'')}
function renderActivity(){const values=state.activity||[];const root=$('#activityList');if(!root)return;root.innerHTML=values.length?values.map(item=>`<div class="gaming-activity-row"><div><strong>${escapeHtml(messageText(item.message))}</strong><span>${escapeHtml([formatDate(item.created_at),activityDetail(item)].filter(Boolean).join(' · '))}</span></div><span class="gaming-system-chip">${escapeHtml(word(item.kind))}</span></div>`).join(''):`<div class="gaming-empty compact"><p>${escapeHtml(t('historyEmpty'))}</p></div>`}
async function loadActivity(){try{const data=await api('/activity');state.activity=data.activity||[];renderActivity()}catch(error){toast(error.message,true)}}
async function backupState(){try{await api('/backup',{method:'POST',body:'{}'});toast(t('backupStarted'));loadJobs();schedulePoll(1500)}catch(error){toast(error.message,true)}}

let emulatorJob;
let emulatorTimer;
let emulatorRevision = 0;
const emulatorText = (en, de) => lang() === 'de' ? de : en;

function renderEmulatorJob(job) {
  emulatorJob = job;
  clearTimeout(emulatorTimer);
  const busy = job.state === 'estimating' || job.state === 'installing';
  $('#estimateEmulators').disabled = busy;
  $('#installEmulators').hidden = job.state !== 'estimated' || !job.packages;
  const size = new Intl.NumberFormat(lang(), {maximumFractionDigits: 1}).format(job.bytes / 1048576);
  const messages = {
    estimating: emulatorText('Checking download size…', 'Downloadgröße wird geprüft…'),
    estimated: job.packages
      ? emulatorText(`${job.packages} emulator packages · ${size} MiB download`, `${job.packages} Emulatorpakete · ${size} MiB Download`)
      : emulatorText('No additional emulator packages are available to install.', 'Keine weiteren Emulatorpakete verfügbar.'),
    installing: emulatorText('Installing emulator packages…', 'Emulatorpakete werden installiert…'),
    complete: emulatorText('Emulator installation finished.', 'Emulatorinstallation abgeschlossen.'),
    error: job.message,
  };
  $('#emulatorInstallStatus').textContent = messages[job.state] || '';
  if (busy) emulatorTimer = setTimeout(() => emulatorAction('status'), 2500);
  if (job.state === 'complete') loadStatus(true);
}

async function emulatorAction(phase) {
  clearTimeout(emulatorTimer);
  const revision = ++emulatorRevision;
  if (phase !== 'status') {
    $('#estimateEmulators').disabled = true;
    $('#installEmulators').hidden = true;
  }
  try {
    const payload = {
      action: 'gaming-emulators-' + phase,
      estimate: phase === 'install' ? emulatorJob.id : undefined,
    };
    let result;
    if (phase === 'status') {
      const auth = await window.BothyProtectedAPI.authStatus();
      const response = await fetch('/api/settings/action', {
        method:'POST', cache:'no-store',
        headers:{'Content-Type':'application/json', 'X-Bothy-CSRF':auth.csrf_token},
        body:JSON.stringify(payload),
      });
      if (response.status === 401 || response.status === 403) return;
      result = await response.json();
      if (!response.ok) throw new Error(result.error);
    } else {
      result = await window.BothyProtectedAPI.settingsAction(payload);
    }
    if (revision === emulatorRevision) renderEmulatorJob(result.details);
  } catch (error) {
    if (revision !== emulatorRevision || (phase === 'status' && error.authenticationRequired)) return;
    renderEmulatorJob({state:'error', message:error.message});
  }
}


function bind(){
  const test=document.createElement('button');test.id='deckTestInputs';test.type='button';test.className='gaming-btn';
  const label=()=>{test.textContent=lang()==='de'?'Eingaben testen':'Test inputs'};
  label();window.addEventListener('bothyLanguageChanged',label);
  test.addEventListener('click',testInput);$('#controllerList').after(test);
  document.addEventListener('click',event=>{const tab=event.target.closest('[data-gaming-tab]');if(tab){setTab(tab.dataset.gamingTab);return}const detail=event.target.closest('[data-game-detail]');if(detail){const game=gameById(detail.dataset.gameDetail);if(game)openGame(game);return}const launch=event.target.closest('[data-game-launch]');if(launch){const game=gameById(launch.dataset.gameLaunch);if(game)launchGame(game);return}const fav=event.target.closest('[data-game-favorite]');if(fav){const game=gameById(fav.dataset.gameFavorite);if(game)toggleFavorite(game);return}});$('#scanLibraryBtn').addEventListener('click',scanLibrary);$('#launchMenuBtn').addEventListener('click',launchMenu);$('#refreshLibraryBtn').addEventListener('click',()=>loadLibrary());$('#showMoreGames').addEventListener('click',()=>loadLibrary({more:true}));$('#gameSearch').addEventListener('input',()=>{clearTimeout(state.searchTimer);state.searchTimer=setTimeout(()=>{state.q=$('#gameSearch').value.trim();loadLibrary({reset:true})},180)});$('#systemFilter').addEventListener('change',()=>{state.system=$('#systemFilter').value;loadLibrary({reset:true})});$('#favoriteFilter').addEventListener('click',()=>{state.favorite=!state.favorite;$('#favoriteFilter').setAttribute('aria-pressed',state.favorite?'true':'false');loadLibrary({reset:true})});$('#recentFilter').addEventListener('click',()=>{state.recent=!state.recent;$('#recentFilter').setAttribute('aria-pressed',state.recent?'true':'false');loadLibrary({reset:true})});$('#estimateEmulators').onclick = () => emulatorAction('estimate');$('#installEmulators').onclick = () => emulatorAction('install');$('#stopSessionBtn').addEventListener('click',stopSession);$('#heroStopBtn').addEventListener('click',stopSession);$('#backupGamingBtn').addEventListener('click',backupState);$('#refreshJobsBtn').addEventListener('click',loadJobs);$('#refreshActivityBtn').addEventListener('click',loadActivity);$('#gameDialogClose').addEventListener('click',()=>$('#gameDialog').close());$('#gameLaunchBtn').addEventListener('click',()=>state.selectedGame&&launchGame(state.selectedGame));$('#gameFavoriteBtn').addEventListener('click',()=>state.selectedGame&&toggleFavorite(state.selectedGame));$('#gamePictureBtn').addEventListener('click',()=>$('#gamePictureFile').click());$('#gamePictureFile').addEventListener('change',event=>{const file=event.target.files[0];event.target.value='';addPicture(file)});$('#gamePictureRemoveBtn').addEventListener('click',removePicture);$('#gameDeleteBtn').addEventListener('click',askDelete);$('#gameDeleteConfirmBtn').addEventListener('click',deleteGame);$('#gameDeleteCancelBtn').addEventListener('click',()=>{$('#gameDeleteBox').hidden=true;$('#gameDeleteBtn').focus()});window.addEventListener('bothyLanguageChanged',applyI18n);window.addEventListener('pageshow',event=>{if(event.persisted)refreshNow()});document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(state.poll);else refreshNow()})}
// How it stands: every 3 seconds while a game runs or a job works, otherwise every 15, and never while the page is hidden.
function schedulePoll(delay){clearTimeout(state.poll);if(document.hidden)return;const s=state.status,busy=s?.session?.active||state.scanAsked||(s?.jobs||[]).some(job=>['queued','working'].includes(job.state));state.poll=setTimeout(refreshNow,delay??(busy?3000:15000))}
async function refreshNow(){clearTimeout(state.poll);await loadStatus(true);if(state.tab==='activity')loadJobs();schedulePoll()}
// Back from a game: say so, or why there was none.
function welcomeBack(){const last=state.status?.last_session,title=cdGameTitle(last||{});if(last?.result==='failed_start'||last?.result==='failed')toast([t(last.result==='failed'?'failedGame':'failedStart',title),last.error].filter(Boolean).join(' '),true,15000);else toast(t('returned'));history.replaceState(null,'',location.pathname+location.hash)}
// BOTHY_ITEM_LINKS_V1: /gaming/#game=<id> opens one game, as from the search.
async function openLinked(){const link=location.hash.match(/^#game=([\w-]+)$/);if(!link)return;history.replaceState(null,'',location.pathname+location.search);try{const data=await api(`/game?id=${encodeURIComponent(link[1])}`);openGame(gameById(link[1])||data.game)}catch(error){toast(error.message,true)}}
async function boot(){bind();applyI18n();window.addEventListener('hashchange',openLinked);const hash=location.hash.slice(1);if(['library','setup','activity'].includes(hash))setTab(hash);await loadStatus();await loadLibrary();openLinked();loadJobs();loadActivity();if(new URLSearchParams(location.search).has('returned'))welcomeBack();schedulePoll()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
