// BOTHY_RELEASE5A_MESH_RELIABILITY_V1
// Same-origin, LAN-friendly Mesh UI. State-changing actions still use the
// existing Settings administrator session; read-only status stays available.
(() => {
  'use strict';
  const API = '/api/mesh';
  const PREF_KEY = 'bothy.mesh.preferences.v5a';
  const PREF_SCHEMA = 1;
  const MAX_ALIASES = 100;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));

  const i18n = {
    en: {
      eyebrow:'Offline mesh console', title:'Mesh',
      subtitle:'Local dashboard for a Meshtastic radio connected to this Bothy over USB serial.',
      noNodes:'No nodes yet.', lastHeard:'heard', signal:'Signal', battery:'Battery', onPower:'plugged in', hop:'hop', hops:'hops', yours:'your radio', showOnMap:'Show on map', draftIn:'Text from another app: check it, choose who gets it, then send.', openInTools:'Decrypt in Tools',
      refresh:'Refresh', reconnect:'Reconnect', home:'Home', statusTitle:'Mesh status', mode:'Mode', serial:'Serial', nodes:'Nodes', lastPacket:'Last packet',
      messages:'Messages', userOnly:'Text messages only. What radios send by themselves is hidden.', guide:'Guide', systemPackets:'System packets', sendText:'Send text', destination:'Destination', channel:'Channel', message:'Message', send:'Send', nodesTitle:'Nodes', packetLog:'Packet log', clear:'Clear log', broadcast:'All nodes / broadcast', preferences:'Preferences',
      noMessages:'No text messages yet.', deleteMessages:'Delete messages', deleteAsk:n=>`Delete all ${n} messages from this Bothy? They stay on the other radios.`, deleted:'Messages deleted', deleting:'Deleting…',
      pending:'Waiting', sent:'Sent', relayed:'On its way', delivered:'Delivered', unconfirmed:'Not confirmed', failed:'Failed',
      pendingHelp:'Waiting for this Bothy’s radio.', sentHelp:'This Bothy’s radio sent it.', relayedHelp:'Another radio passed it on.', deliveredHelp:'The other radio confirmed it.',
      hint:'A message to one radio shows “Delivered” once that radio confirms it. Nobody confirms a message to all nodes.', hintDemo:'Demo mode: no real radio transmission.',
      kept:n=>`The newest ${n} messages stay on this Bothy, also after a restart.`, notKept:'Messages can’t be saved right now and are lost after a restart.', keptDemo:'Demo messages aren’t saved.',
      reconnectAsk:'Restart the connection to the radio? Your messages stay.',
      reasons:{UNCONFIRMED:'No confirmation came. The message may still have arrived.', RESTARTED:'Bothy restarted before the message was sent.',
        NO_CHANNEL:'The other radio can’t read this channel.', PKI_UNKNOWN_PUBKEY:'The other radio doesn’t know this radio’s key yet. Try again once they have heard each other.',
        PKI_SEND_FAIL_PUBLIC_KEY:'This radio doesn’t know the other radio’s key yet. Try again once they have heard each other.', PKI_FAILED:'The message couldn’t be encrypted for the other radio.',
        DUTY_CYCLE_LIMIT:'This radio has used up its sending time for now. Try again later.', RATE_LIMIT_EXCEEDED:'Too many messages in a short time. Wait a moment.',
        TOO_LARGE:'The message is too long for this radio.', NO_INTERFACE:'This radio can’t send. Check its region in Radio settings.'}
    },
    de: {
      noNodes:'Noch keine Knoten.', lastHeard:'gehört', signal:'Signal', battery:'Akku', onPower:'am Strom', hop:'Hop', hops:'Hops', yours:'dein Funkgerät', showOnMap:'Auf der Karte zeigen', draftIn:'Text aus einer anderen App: prüfen, Empfänger wählen, dann senden.', openInTools:'In Tools entschlüsseln',
      eyebrow:'Offline Mesh-Konsole', title:'Mesh',
      subtitle:'Lokales Dashboard für ein Meshtastic-Funkgerät an diesem Bothy über USB-Serial.',
      refresh:'Aktualisieren', reconnect:'Neu verbinden', home:'Home', statusTitle:'Mesh Status', mode:'Modus', serial:'Seriell', nodes:'Knoten', lastPacket:'Letztes Paket',
      messages:'Nachrichten', userOnly:'Nur Textnachrichten. Was Funkgeräte von selbst senden, ist ausgeblendet.', guide:'Anleitung', systemPackets:'Systempakete', sendText:'Text senden', destination:'Ziel', channel:'Kanal', message:'Nachricht', send:'Senden', nodesTitle:'Knoten', packetLog:'Paket-Log', clear:'Lokales Log leeren', broadcast:'Alle Knoten / Broadcast', preferences:'Einstellungen',
      noMessages:'Noch keine Textnachrichten.', deleteMessages:'Nachrichten löschen', deleteAsk:n=>`Alle ${n} Nachrichten von diesem Bothy löschen? Auf den anderen Funkgeräten bleiben sie.`, deleted:'Nachrichten gelöscht', deleting:'Lösche…',
      pending:'Wartet', sent:'Gesendet', relayed:'Unterwegs', delivered:'Zugestellt', unconfirmed:'Nicht bestätigt', failed:'Fehlgeschlagen',
      pendingHelp:'Wartet auf das Funkgerät dieses Bothy.', sentHelp:'Das Funkgerät dieses Bothy hat sie gesendet.', relayedHelp:'Ein anderes Funkgerät hat sie weitergegeben.', deliveredHelp:'Das andere Funkgerät hat sie bestätigt.',
      hint:'Eine Nachricht an ein Funkgerät zeigt „Zugestellt“, sobald es sie bestätigt. Eine Nachricht an alle Knoten bestätigt niemand.', hintDemo:'Demo-Modus: Es wird nichts gefunkt.',
      kept:n=>`Die neuesten ${n} Nachrichten bleiben auf diesem Bothy, auch nach einem Neustart.`, notKept:'Nachrichten können gerade nicht gespeichert werden und sind nach einem Neustart weg.', keptDemo:'Demo-Nachrichten werden nicht gespeichert.',
      reconnectAsk:'Verbindung zum Funkgerät neu starten? Deine Nachrichten bleiben.',
      reasons:{UNCONFIRMED:'Es kam keine Bestätigung. Die Nachricht kann trotzdem angekommen sein.', RESTARTED:'Bothy wurde neu gestartet, bevor die Nachricht gesendet war.',
        NO_CHANNEL:'Das andere Funkgerät kann diesen Kanal nicht lesen.', PKI_UNKNOWN_PUBKEY:'Das andere Funkgerät kennt den Schlüssel dieses Funkgeräts noch nicht. Versuch es wieder, wenn sie sich gehört haben.',
        PKI_SEND_FAIL_PUBLIC_KEY:'Dieses Funkgerät kennt den Schlüssel des anderen noch nicht. Versuch es wieder, wenn sie sich gehört haben.', PKI_FAILED:'Die Nachricht konnte für das andere Funkgerät nicht verschlüsselt werden.',
        DUTY_CYCLE_LIMIT:'Dieses Funkgerät hat seine Sendezeit vorerst aufgebraucht. Versuch es später wieder.', RATE_LIMIT_EXCEEDED:'Zu viele Nachrichten in kurzer Zeit. Warte einen Moment.',
        TOO_LARGE:'Die Nachricht ist zu lang für dieses Funkgerät.', NO_INTERFACE:'Dieses Funkgerät kann nicht senden. Prüfe seine Region in den Funkgerät-Einstellungen.'}
    }
  };

  let nodeMap = new Map();
  let lastNodes = [];
  let lastMessages = [];
  let lastStatus = {};
  let shownMessages = null;  // the list as it is on the page: drawn again only when something changed
  let preferences = loadPreferences();
  let refreshTimer = 0;
  // /mesh/?to=!a1b2c3d4 (a radio's "Send a message" on the map): that radio is the destination once it's listed.
  let wantedDestination = (() => { const to = new URLSearchParams(location.search).get('to') || ''; return /^[A-Za-z0-9_!^.-]{1,64}$/.test(to) ? to : ''; })();

  function lang(){ return localStorage.getItem('bothy.lang') || 'en'; }
  function t(key){ return (i18n[lang()] && i18n[lang()][key]) || i18n.en[key] || key; }
  function localTime(){ return new Date().toLocaleTimeString(document.documentElement.lang.startsWith('de')?'de-DE':'en-GB', {hour:'2-digit', minute:'2-digit', second:'2-digit'}); }
  function ago(ts){ if(!ts)return'--'; const delta=Math.max(0,Date.now()/1000-Number(ts)); if(delta<3)return'now'; if(delta<60)return Math.round(delta)+'s'; if(delta<3600)return Math.round(delta/60)+'m'; return Math.round(delta/3600)+'h'; }
  function cleanAlias(value){ return String(value || '').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,40); }
  function defaultPreferences(){ return {schema:PREF_SCHEMA, showSystem:false, channel:0, destination:'all', aliases:{}}; }
  function normalizePreferences(value){
    const base=defaultPreferences(); if(!value || typeof value!=='object')return base;
    base.showSystem=Boolean(value.showSystem);
    const channel=Number.parseInt(value.channel,10); base.channel=Number.isInteger(channel)&&channel>=0&&channel<=7?channel:0;
    const destination=String(value.destination||'all').trim(); base.destination=/^[A-Za-z0-9_!^.-]{1,64}$/.test(destination)?destination:'all';
    const aliases=value.aliases&&typeof value.aliases==='object'?value.aliases:{};
    Object.entries(aliases).slice(0,MAX_ALIASES).forEach(([id,name])=>{const key=String(id).trim(),alias=cleanAlias(name);if(/^[A-Za-z0-9_!^.-]{1,64}$/.test(key)&&alias)base.aliases[key]=alias;});
    return base;
  }
  function loadPreferences(){ try{return normalizePreferences(JSON.parse(localStorage.getItem(PREF_KEY)||'null'));}catch(_){return defaultPreferences();} }
  function savePreferences(next=preferences){ preferences=normalizePreferences(next); try{localStorage.setItem(PREF_KEY,JSON.stringify(preferences));}catch(error){toast('Browser storage error: '+error.message,'bad');} }

  async function getJSON(path){ const response=await fetch(API+path,{cache:'no-store'}); if(!response.ok)throw new Error(path+' HTTP '+response.status); return response.json(); }
  function log(line){ const el=$('packetLog'); if(!el)return; el.textContent=localTime()+'  '+line+'\n'+el.textContent.slice(0,9000); }
  function toast(text,type='good'){ const area=$('toastArea'); if(!area)return; const el=document.createElement('div'); el.className='mesh-toast '+type; el.textContent=text; area.appendChild(el); setTimeout(()=>{el.style.opacity='0';el.style.transform='translateY(4px)';},1800); setTimeout(()=>el.remove(),2500); }
  async function feedback(btn,busyText,doneText,fn){ const old=btn.textContent; btn.disabled=true; btn.classList.add('busy'); btn.textContent=busyText; try{const result=await fn();btn.textContent=doneText;toast(doneText,'good');setTimeout(()=>btn.textContent=old,900);return result;}catch(error){btn.textContent='Error';toast(error.message||String(error),'bad');log('error: '+(error.message||error));setTimeout(()=>btn.textContent=old,1200);throw error;}finally{setTimeout(()=>{btn.disabled=false;btn.classList.remove('busy');},350);} }

  function nodeLabel(id){
    if(!id)return'';const value=String(id);if(['all','^all','broadcast'].includes(value.toLowerCase()))return t('broadcast');
    if(preferences.aliases[value])return preferences.aliases[value];
    const node=nodeMap.get(value);return node?(node.longName||node.shortName||node.id||value):value;
  }
  function nodeOptionLabel(node){ const id=String(node.id||'');const alias=preferences.aliases[id];const name=node.longName||node.shortName||id||'node';return alias?`${alias} (${name})`:name; }
  function packetKind(message){ return String(message.type||message.app||message.portnum||message.port||message.text||'').toUpperCase(); }
  // No text of its own, only the packet's kind (NODEINFO_APP, POSITION_APP ...): sent by the radio, not by a person.
  function isSystemPacket(message){ return Boolean(message.system)||/^[A-Z_]+_APP$/.test(messageText(message))&&messageText(message)===String(message.app||message.portnum||messageText(message)); }
  function isOutgoing(message){ const direction=String(message.direction||'').toLowerCase(),sender=String(message.from||message.fromId||message.sender||'').toLowerCase();return ['out','tx','tx-demo'].includes(direction)||['you','me','self','you/demo'].includes(sender); }
  function sender(message){ return isOutgoing(message)?'you':nodeLabel(message.from||message.fromId||message.sender||message.source)||'unknown'; }
  function receiver(message){ return nodeLabel(message.to||message.toId||message.destination||'')||''; }
  function messageText(message){ return String(message.text||message.message||message.payload||message.type||message.app||''); }
  function deliveryState(message){ const state=String(message.delivery||'').toLowerCase();return ['pending','sent','relayed','delivered','unconfirmed','failed'].includes(state)?state:''; }
  // BOTHY_MESH_DELIVERY_V1: what the state means, in the tooltip; why it wasn't confirmed or sent, under the message.
  function deliveryNote(message){ const state=deliveryState(message),reasons=t('reasons');if(state==='unconfirmed')return reasons.UNCONFIRMED;if(state==='failed')return reasons[message.delivery_reason]||String(message.delivery_detail||'');return state?t(state+'Help'):''; }
  // Messages outlive a restart (BOTHY_MESH_STORE_V1): one from another day says which.
  function messageTime(message){ const at=new Date(Number(message.ts)*1000);if(!message.ts||Number.isNaN(at.getTime())||at.toDateString()===new Date().toDateString())return message.time||'';
    return at.toLocaleString(lang()==='de'?'de-DE':'en-GB',{day:'numeric',month:'short',...(at.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'}),hour:'2-digit',minute:'2-digit'}); }
  // The service sends "--" for an unknown value; as two hyphens it broke over two lines.
  const dash=value=>value==null||value===''||value==='--'?'–':value;
  function messageMeta(message){ const de=lang()==='de',bits=[isOutgoing(message)?(de?'gesendet':'out'):de?'empfangen':'in'];const time=messageTime(message);if(time)bits.push(time);const to=receiver(message);if(to&&isOutgoing(message))bits.push((de?'an ':'to ')+to);if(message.snr!==undefined&&message.snr!==null&&message.snr!=='--')bits.push('SNR '+message.snr);if(message.rssi!==undefined&&message.rssi!==null&&message.rssi!=='--')bits.push('RSSI '+message.rssi);return bits.join(' · '); }

  function connectionText(status){
    if(status.connected)return lang()==='de'?'verbunden':'connected';
    if(status.next_reconnect_at){const seconds=Math.max(0,Math.ceil(Number(status.next_reconnect_at)-Date.now()/1000));return `${lang()==='de'?'erneut in':'retry in'} ${seconds}s`;}
    return status.error&&status.error!=='connecting'?(lang()==='de'?'Fehler':'error'):(lang()==='de'?'verbinde':'connecting');
  }
  function renderNotes(){ const demo=lastStatus.mode==='demo',retention=lastStatus.retention;$('sendHint').textContent=t(demo?'hintDemo':'hint');if(!retention)return;
    const note=demo?t('keptDemo'):retention.persistent?t('kept')(retention.message_limit||500):t('notKept');$('meshKept').textContent=note;$('meshRetentionNote').textContent=note;
    $('meshRetentionNote').classList.toggle('warn',!demo&&!retention.persistent); }  // under the send box only as a warning (bothy-ui.css)
  // /dev/serial/by-id/usb-Espressif_USB_JTAG_…-if00 → Espressif USB: the maker is enough to tell radios apart.
  function portName(path){const id=String(path||'').match(/by-id\/usb-([^/]+)$/);return id?id[1].split('_').slice(0,2).join(' '):path||'--';}
  async function loadStatus(){
    const status=await getJSON('/status');lastStatus=status;
    $('statusMode').textContent=status.mode||'--';$('statusApi').textContent=status.api||'--';$('statusApi').className=status.api==='online'?'mesh-online':'mesh-offline';
    const health=status.serial_health||{};$('statusSerial').textContent=portName(health.selected||status.serial);$('statusSerial').title=health.stable_by_id?'Stable /dev/serial/by-id path':'Serial selection is not using a stable by-id path';
    $('statusNodes').textContent=status.node_count??'--';$('statusConnection').textContent=connectionText(status);$('statusConnection').className=status.connected?'mesh-online':'mesh-offline';
    $('statusQueue').textContent=`${status.queue_depth??0}/${status.queue_capacity??'--'}`;$('statusLast').textContent=status.last_packet?ago(status.last_packet):'--';
    const stable=health.network?'network radio':health.stable_by_id?'stable by-id':health.exists?'device path':'device missing';
    renderNotes();$('meshRetentionNote').title=`${stable} · reconnects ${status.reconnect_attempts||0}`;
    scheduleRefresh();
  }

  // BOTHY_MESH_LOOK_V1: a radio's short name as a badge, a colour of its own, and its signal and battery as meters.
  // mesh-look-v1.css draws them in each design's way; Classic shows the meters only.
  const number=value=>value===null||value===''||typeof value==='boolean'||!Number.isFinite(Number(value))?null:Number(value);
  const tones=new Map();  // in the order the radios turn up, so that the first four never share a colour
  const toneOf=id=>{id=String(id);if(!tones.has(id))tones.set(id,tones.size%4+1);return tones.get(id);};
  const shortName=id=>String(nodeMap.get(String(id))?.shortName||String(id).slice(-4)).slice(0,4);
  const segments=(on,of)=>Array.from({length:of},(_,i)=>i<on?'<i class="on"></i>':'<i></i>').join('');
  // SNR from -20 dB (barely heard) to +10 dB; good from -7 dB, weak under -15 dB, as in Meshtastic's own apps.
  const signalLevel=snr=>snr>=-7?'ok':snr>=-15?'fair':'warn';
  const signalFill=(snr,of)=>Math.max(1,Math.min(of,Math.round((snr+20)/30*of)));
  const meter=(kind,on,text,level)=>`<span class="mesh-meter" data-kind="${kind}" data-level="${level}"><span class="mesh-meter-name">${esc(t(kind))}</span><span class="mesh-segs" aria-hidden="true">${segments(on,10)}</span><span class="mesh-meter-value">${esc(text)}</span></span>`;
  const batteryText=level=>level>100?t('onPower'):`${level}%`;
  function nodeMeters(node){
    const snr=number(node.snr),hops=number(node.hops),battery=number(node.battery);let html='';
    // Heard through other radios: its SNR is the last one's, so the meter says how many instead.
    if(!node.self)html+=hops>0?meter('signal',0,`${hops} ${t(hops===1?'hop':'hops')}`,'via'):snr===null?meter('signal',0,'–','none'):meter('signal',signalFill(snr,10),`${Math.round(snr*10)/10} dB`,signalLevel(snr));
    if(battery!==null)html+=meter('battery',Math.max(1,Math.min(10,Math.round(battery/10))),batteryText(battery),battery<=20?'warn':'ok');
    return html?`<div class="mesh-meters">${html}</div>`:'';
  }
  const sentence=value=>String(value||'').toLowerCase().replace(/_/g,' ').replace(/^./,first=>first.toUpperCase());
  /** "17m", "3h" or "297h" from the service, as "heard 12 days ago". */
  function heardAgo(value){
    const found=String(value||'').match(/^(\d+)\s*([smhd])$/),german=document.documentElement.lang.startsWith('de');
    if(!found)return /^now$/i.test(value||'')?(german?'gerade gehört':'heard just now'):`${t('lastHeard')} ${dash(value)}`;
    let count=Number(found[1]),unit=found[2];if(unit==='h'&&count>=48){count=Math.round(count/24);unit='d';}
    if(unit==='s')return german?'gerade gehört':'heard just now';
    const words=german?{m:'Min.',h:'Std.',d:count===1?'Tag':'Tagen'}:{m:'min',h:'h',d:count===1?'day':'days'};
    return german?`vor ${count} ${words[unit]} gehört`:`heard ${count} ${words[unit]} ago`;
  }
  function nodeCard(node){
    const id=String(node.id||''),alias=preferences.aliases[id],name=node.longName||node.shortName||id,battery=number(node.battery);
    return `<div class="mesh-node" data-node-id="${esc(id)}" data-tone="${toneOf(id)}"><span class="mesh-node-code" aria-hidden="true">${esc(shortName(id))}</span><div class="mesh-node-info"><div class="name">${esc(alias||name)}${alias?` <span class="mesh-node-original">${esc(name)}</span>`:''}${node.self?` <span class="mesh-node-original">${esc(t('yours'))}</span>`:''}</div><div class="sub">${esc(id)} · ${node.role&&!/^(client|node)$/i.test(node.role)?`${esc(sentence(node.role))} · `:''}${esc(heardAgo(node.lastHeard))}<span class="mesh-sub-figures"> · SNR ${esc(dash(node.snr))}${battery!==null?` · ${esc(t('battery'))} ${esc(batteryText(battery))}`:''}</span></div>${node.hasPosition?`<a class="mesh-node-map" href="/maps/viewer.html?mesh=${encodeURIComponent(id)}">${esc(t('showOnMap'))}</a>`:''}</div>${nodeMeters(node)}</div>`;
  }

  function renderNodes(nodes){
    const dest=$('dest'),selected=dest.value||preferences.destination||'all';nodeMap=new Map(nodes.map(node=>[String(node.id||''),node]).filter(([id])=>id));
    dest.innerHTML=`<option value="all">${esc(t('broadcast'))}</option>`+nodes.map(node=>`<option value="${esc(node.id||'')}">${esc(nodeOptionLabel(node))}</option>`).join('');
    if([...dest.options].some(option=>option.value===selected))dest.value=selected;else dest.value='all';
    if(wantedDestination&&[...dest.options].some(option=>option.value===wantedDestination)){dest.value=wantedDestination;preferences.destination=wantedDestination;savePreferences();wantedDestination='';setTimeout(()=>$('messageText')?.focus(),0);}
    // BOTHY_MESH_MAP_V1: a radio that shared its position opens on the map (where it is needs the Settings PIN there).
    $('nodes').innerHTML=nodes.length?nodes.map(nodeCard).join(''):`<div class="mesh-empty">${esc(t('noNodes'))}</div>`;
    document.querySelectorAll('.mesh-node[data-node-id]').forEach(el=>el.addEventListener('click',event=>{if(event.target.closest('a'))return;const id=el.dataset.nodeId;if(id){dest.value=id;preferences.destination=id;savePreferences();toast('Destination: '+nodeLabel(id));}}));
  }
  async function loadNodes(){ const data=await getJSON('/nodes');lastNodes=data.nodes||[];renderNodes(lastNodes); }

  function renderMessages(){
    const showSystem=$('showSystemPackets').checked;const all=lastMessages.slice().reverse();const visible=showSystem?all:all.filter(message=>!isSystemPacket(message));const hidden=all.length-visible.length;
    $('messageSubline').textContent=hidden?`${visible.length} message${visible.length===1?'':'s'} · ${hidden} system packets hidden`:t('userOnly');
    const html=visible.length?visible.map(message=>{const out=isOutgoing(message),delivery=out?deliveryState(message):'',detail=deliveryNote(message);const badge=delivery?`<span class="mesh-delivery ${esc(delivery)}" title="${esc(detail)}">${esc(t(delivery))}</span>`:'';const from=out?'':String(message.from||message.fromId||message.sender||''),snr=out?null:number(message.snr);const code=from?`<span class="mesh-from-code" aria-hidden="true">${esc(shortName(from))}</span>`:'';const heard=snr===null?'':`<span class="mesh-segs mesh-bubble-signal" data-level="${signalLevel(snr)}" aria-hidden="true">${segments(signalFill(snr,5),5)}</span>`;return `<div class="mesh-bubble ${out?'self':'remote'} ${delivery?`delivery-${delivery}`:''}"${from?` data-tone="${toneOf(from)}"`:''}><div class="from">${code}<span class="mesh-from-name">${esc(sender(message))}</span>${badge}${heard}</div><div class="text">${esc(messageText(message))}</div>${!out&&isSealed(messageText(message))?`<button type="button" class="mesh-open-tools" data-sealed="${esc(messageText(message))}">${esc(t('openInTools'))}</button>`:''}<div class="mesh-meta">${esc(messageMeta(message))}</div>${['failed','unconfirmed'].includes(delivery)&&detail?`<div class="mesh-delivery-error ${delivery}">${esc(detail)}</div>`:''}</div>`;}).join(''):`<div class="mesh-empty">${esc(t('noMessages'))}</div>`;
    if(html!==shownMessages){shownMessages=html;$('messages').innerHTML=html;}
    if(!$('deleteMessagesBtn').classList.contains('busy'))$('deleteMessagesBtn').disabled=!all.some(message=>!message.system);
    scheduleRefresh();
  }
  // BOTHY_MESH_SEND_V1: a message encrypted in Tools (BEGIN BOTHY MESSAGE text, or the one-line form "Send over
  // Mesh" uses: the same bytes in Base64, which start with "BOTHYENC") opens there to decrypt, handed over like
  // the text other apps send here.
  function isSealed(text){ text=String(text||'').trim();return text.includes('-----BEGIN BOTHY MESSAGE-----')||/^Qk9USFlFTkM[A-Za-z0-9+/=_-]{20,}$/.test(text); }
  function openInTools(text){ try{sessionStorage.setItem('bothy.tools.decrypt.v1',JSON.stringify({text,at:Date.now()}));}catch(_){return;}location.href='/tools/#encrypt-text'; }
  function takeDraft(){ let draft=null;try{draft=JSON.parse(sessionStorage.getItem('bothy.mesh.draft.v1')||'null');sessionStorage.removeItem('bothy.mesh.draft.v1');}catch(_){}
    if(!draft||typeof draft.text!=='string'||!(Date.now()-Number(draft.at)<10*60*1000))return;
    const box=$('messageText');if(!box)return;box.value=draft.text.slice(0,240);box.dispatchEvent(new Event('input',{bubbles:true}));toast(t('draftIn'),'warn');setTimeout(()=>{box.focus();box.scrollIntoView({block:'center'});},0); }

  // BOTHY_MESH_BADGE_V1: messages shown here are read: the top bar's count on the Mesh link starts after the newest.
  function markSeen(){ if(document.hidden)return;const newest=Math.max(0,...lastMessages.filter(message=>String(message.direction||'')==='in'&&!message.system).map(message=>Number(message.ts)||0));const seen=Number(localStorage.getItem('bothy.mesh.seen.v1'))||0;if(newest>seen){try{localStorage.setItem('bothy.mesh.seen.v1',String(newest));}catch(_){}window.dispatchEvent(new Event('bothyMeshSeen'));} }
  async function loadMessages(){ const data=await getJSON('/messages');lastMessages=data.messages||[];renderMessages();markSeen(); }
  async function refreshAll(){ await Promise.allSettled([loadStatus(),loadNodes(),loadMessages()]); }
  // Waiting for the radio, or for a confirmation, which usually comes within a minute: look more often.
  function hasPending(){ return lastMessages.some(message=>{const state=deliveryState(message);return state==='pending'||message.confirm&&['sent','relayed'].includes(state)&&Date.now()/1000-Number(message.ts)<90;}); }
  function scheduleRefresh(){ clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{if(!document.hidden)refreshAll().catch(()=>{});},hasPending()?2000:8000); }

  async function sendMessage(){
    const text=$('messageText').value.trim();if(!text){toast('No message text','warn');log('no message text');return;}
    const bytes=new TextEncoder().encode(text).length;if(bytes>240){toast(`Message is ${bytes} UTF-8 bytes; maximum is 240.`,'bad');log('message exceeds 240 UTF-8 bytes');return;}
    const body={destination:$('dest').value||'all',channel:parseInt($('channel').value||'0',10),text};if(!window.BothyProtectedAPI)throw new Error('Unlock Settings once in this browser before sending.');
    const result=await window.BothyProtectedAPI.request('/mesh/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    $('messageText').value='';preferences.destination=body.destination;preferences.channel=body.channel;savePreferences();log(`queued ${result.message_id||''} to ${nodeLabel(body.destination)}: ${text}`);await loadMessages();scheduleRefresh();
  }


  async function deleteMessages(){
    if(!window.BothyProtectedAPI)throw new Error('Unlock Settings once in this browser before deleting.');
    await window.BothyProtectedAPI.request('/mesh/messages/clear',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await loadMessages();
  }
  function exportMessages(){
    const payload={format:'bothy-mesh-messages',version:1,exported_at:new Date().toISOString(),retention:lastStatus.retention||{},delivery_semantics:lastStatus.delivery_semantics||'',messages:lastMessages};
    const blob=new Blob([JSON.stringify(payload,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`bothy-mesh-messages-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`${lastMessages.length} messages exported`);
  }

  function applyText(){ document.querySelectorAll('[data-i18n]').forEach(el=>{const key=el.dataset.i18n;if(i18n.en[key])el.textContent=t(key);});$('messageText').placeholder=lang()==='de'?'Kurze Mesh-Nachricht eingeben...':'Type a short mesh message...';if($('meshPrefsBtn'))$('meshPrefsBtn').textContent=t('preferences');renderNodes(lastNodes);renderNotes();renderMessages(); }

  function openPreferences(){
    const modal=$('meshPrefModal');if(!modal)return;$('meshPrefSystem').checked=preferences.showSystem;$('meshPrefChannel').value=preferences.channel;renderAliasInputs();modal.hidden=false;$('meshPrefClose').focus();
  }
  function closePreferences(){ if($('meshPrefModal'))$('meshPrefModal').hidden=true; }
  function renderAliasInputs(){
    const list=$('meshAliasList');if(!list)return;list.textContent='';if(!lastNodes.length){const empty=document.createElement('div');empty.className='mesh-empty';empty.textContent='No nodes are currently known.';list.appendChild(empty);return;}
    lastNodes.slice(0,MAX_ALIASES).forEach(node=>{const row=document.createElement('label');row.className='mesh-alias-row';const name=document.createElement('span');name.textContent=`${node.longName||node.shortName||node.id} · ${node.id}`;const input=document.createElement('input');input.type='text';input.maxLength=40;input.dataset.nodeId=node.id;input.value=preferences.aliases[node.id]||'';input.placeholder=(document.documentElement.lang.startsWith('de')?'Eigener Name':'Your own name');row.append(name,input);list.appendChild(row);});
  }
  function savePreferenceForm(){
    const next={...preferences,showSystem:$('meshPrefSystem').checked,channel:parseInt($('meshPrefChannel').value||'0',10),aliases:{...preferences.aliases}};
    document.querySelectorAll('#meshAliasList input[data-node-id]').forEach(input=>{const alias=cleanAlias(input.value);if(alias)next.aliases[input.dataset.nodeId]=alias;else delete next.aliases[input.dataset.nodeId];});savePreferences(next);$('showSystemPackets').checked=preferences.showSystem;$('channel').value=preferences.channel;renderNodes(lastNodes);renderMessages();toast((document.documentElement.lang.startsWith('de')?'Gespeichert':'Saved'));
  }
  function downloadPreferences(){
    const payload={format:'bothy-mesh-preferences',version:1,exported_at:new Date().toISOString(),preferences};const blob=new Blob([JSON.stringify(payload,null,2)+'\n'],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`bothy-mesh-preferences-${new Date().toISOString().slice(0,10)}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function importPreferences(file){
    if(!file)return;if(file.size>64*1024){toast('Import is larger than 64 KB','bad');return;}let parsed;try{parsed=JSON.parse(await file.text());}catch(_){toast('Invalid JSON file','bad');return;}
    const source=parsed&&parsed.format==='bothy-mesh-preferences'?parsed.preferences:parsed;const next=normalizePreferences(source);const aliasCount=Object.keys(next.aliases).length;
    if(!confirm(`Import Mesh preferences?\n\nAliases: ${aliasCount}\nChannel: ${next.channel}\nSystem packets: ${next.showSystem?'shown':'hidden'}`))return;
    savePreferences(next);$('showSystemPackets').checked=preferences.showSystem;$('channel').value=preferences.channel;renderAliasInputs();renderNodes(lastNodes);renderMessages();toast((document.documentElement.lang.startsWith('de')?'Geladen':'Loaded'));
  }

  $('refreshBtn').addEventListener('click',()=>feedback($('refreshBtn'),lang()==='de'?'Aktualisiere…':'Refreshing…',lang()==='de'?'Aktualisiert':'Updated',refreshAll));
  $('sendBtn').addEventListener('click',()=>feedback($('sendBtn'),lang()==='de'?'Stelle ein…':'Queueing…',lang()==='de'?'Eingestellt':'Queued',sendMessage));
  $('exportMessagesBtn')?.addEventListener('click',exportMessages);
  $('deleteMessagesBtn').addEventListener('click',()=>{if(!confirm(t('deleteAsk')(lastMessages.filter(message=>!message.system).length)))return;feedback($('deleteMessagesBtn'),t('deleting'),t('deleted'),deleteMessages).catch(()=>{}).finally(()=>setTimeout(renderMessages,400));});
  $('clearBtn').addEventListener('click',()=>feedback($('clearBtn'),lang()==='de'?'Leere…':'Clearing…',lang()==='de'?'Geleert':'Cleared',async()=>{$('packetLog').textContent='Ready.';}));
  $('reconnectBtn').addEventListener('click',()=>{if(!confirm(t('reconnectAsk')))return;feedback($('reconnectBtn'),lang()==='de'?'Verbinde…':'Reconnecting…',lang()==='de'?'Neustart erfolgt':'Bridge restarted',async()=>{if(!window.BothyProtectedAPI)throw new Error('Unlock Settings once in this browser before reconnecting.');log('Requesting a bridge restart...');const result=await window.BothyProtectedAPI.request('/mesh/reconnect',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});let online=false;for(let attempt=0;attempt<10;attempt++){await new Promise(resolve=>setTimeout(resolve,1000));try{await loadStatus();if(lastStatus.api==='online'){online=true;break;}}catch(_){}}if(!online)throw new Error('Bridge restart was requested, but the Mesh API did not return within 10 seconds.');await Promise.allSettled([loadNodes(),loadMessages()]);return result;});});
  $('showSystemPackets').addEventListener('change',()=>{preferences.showSystem=$('showSystemPackets').checked;savePreferences();renderMessages();});
  $('dest').addEventListener('change',()=>{preferences.destination=$('dest').value||'all';savePreferences();});
  $('channel').addEventListener('change',()=>{preferences.channel=parseInt($('channel').value||'0',10);savePreferences();});
  $('meshPrefsBtn')?.addEventListener('click',openPreferences);$('meshPrefClose')?.addEventListener('click',closePreferences);$('meshPrefModal')?.addEventListener('click',event=>{if(event.target===$('meshPrefModal'))closePreferences();});
  $('meshPrefSave')?.addEventListener('click',savePreferenceForm);$('meshAliasClear')?.addEventListener('click',()=>{if(confirm('Clear all local node aliases?')){preferences.aliases={};savePreferences();renderAliasInputs();renderNodes(lastNodes);}});
  $('meshPrefExport')?.addEventListener('click',downloadPreferences);$('meshPrefImport')?.addEventListener('click',()=>$('meshPrefFile').click());$('meshPrefFile')?.addEventListener('change',event=>{importPreferences(event.target.files?.[0]);event.target.value='';});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('meshPrefModal')?.hidden)closePreferences();});
  window.addEventListener('storage',event=>{if(event.key==='bothy.lang')applyText();if(event.key===PREF_KEY){preferences=loadPreferences();applyPreferences();}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshAll().catch(()=>{});else clearTimeout(refreshTimer);});

  function applyPreferences(){ $('showSystemPackets').checked=preferences.showSystem;$('channel').value=preferences.channel;renderNodes(lastNodes);renderMessages(); }
  $('messages')?.addEventListener('click',event=>{const button=event.target.closest('.mesh-open-tools');if(button)openInTools(button.dataset.sealed);});
  applyPreferences();applyText();takeDraft();refreshAll().catch(error=>log('refresh error: '+error.message));
})();
