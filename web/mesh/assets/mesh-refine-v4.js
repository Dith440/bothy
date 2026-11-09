// BOTHY_RELEASE2A_SAME_ORIGIN_V1
// BOTHY_MESH_HIDE_POSITION_APP_V6
// BOTHY_MESH_REFINE_V4
(() => {
  const API = '/api/mesh';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

  const i18n = {
    en: {
      eyebrow:'Offline mesh console', title:'Mesh',
      subtitle:'Local dashboard for a Meshtastic radio connected to the Raspberry Pi over USB serial.',
      refresh:'Refresh', reconnect:'Reconnect', home:'Home', statusTitle:'Mesh status', mode:'Mode', serial:'Serial', nodes:'Nodes', lastPacket:'Last packet',
      messages:'Messages', userOnly:'Text messages only. TELEMETRY_APP, ROUTING_APP and POSITION_APP are hidden.', systemPackets:'System packets', sendText:'Send text', destination:'Destination', channel:'Channel', message:'Message', send:'Send', nodesTitle:'Nodes', packetLog:'Packet log', clear:'Clear local view', broadcast:'All nodes / broadcast'
    },
    de: {
      eyebrow:'Offline Mesh-Konsole', title:'Mesh',
      subtitle:'Lokales Dashboard fuer ein Meshtastic-Funkgeraet am Raspberry Pi ueber USB-Serial.',
      refresh:'Aktualisieren', reconnect:'Neu verbinden', home:'Home', statusTitle:'Mesh Status', mode:'Modus', serial:'Seriell', nodes:'Knoten', lastPacket:'Letztes Paket',
      messages:'Nachrichten', userOnly:'Nur Textnachrichten. TELEMETRY_APP, ROUTING_APP und POSITION_APP werden ausgeblendet.', systemPackets:'Systempakete', sendText:'Text senden', destination:'Ziel', channel:'Kanal', message:'Nachricht', send:'Senden', nodesTitle:'Knoten', packetLog:'Paket-Log', clear:'Lokale Ansicht leeren', broadcast:'Alle Knoten / Broadcast'
    }
  };

  let nodeMap = new Map();
  let lastNodes = [];
  let lastMessages = [];
  let lastStatus = {};
  let lastRenderedCount = 0;

  function lang(){ return localStorage.getItem('bothy.lang') || 'en'; }
  function t(key){ return (i18n[lang()] && i18n[lang()][key]) || i18n.en[key] || key; }
  function localTime(){ return new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit'}); }
  function ago(ts){ if(!ts)return'--'; const d=Math.max(0,Date.now()/1000-ts); if(d<3)return'now'; if(d<60)return Math.round(d)+'s'; if(d<3600)return Math.round(d/60)+'m'; return Math.round(d/3600)+'h'; }
  async function getJSON(path){ const r=await fetch(API+path,{cache:'no-store'}); if(!r.ok)throw new Error(path+' HTTP '+r.status); return r.json(); }
  function log(line){ const el=$('packetLog'); if(!el)return; el.textContent = localTime()+'  '+line+'\n'+el.textContent.slice(0,9000); }
  function toast(text, type='good'){ const area=$('toastArea'); if(!area)return; const el=document.createElement('div'); el.className='mesh-toast '+type; el.textContent=text; area.appendChild(el); setTimeout(()=>{el.style.opacity='0';el.style.transform='translateY(4px)';},1800); setTimeout(()=>el.remove(),2500); }
  async function feedback(btn, busyText, doneText, fn){ const old=btn.textContent; btn.disabled=true; btn.classList.add('busy'); btn.textContent=busyText; try{ const out=await fn(); btn.textContent=doneText; toast(doneText,'good'); setTimeout(()=>btn.textContent=old,900); return out; }catch(e){ btn.textContent='Error'; toast(e.message || String(e),'bad'); log('error: '+(e.message||e)); setTimeout(()=>btn.textContent=old,1200); throw e; }finally{ setTimeout(()=>{btn.disabled=false;btn.classList.remove('busy');},350); } }

  function nodeLabel(id){
    if(!id) return '';
    const value = String(id);
    if(['all','^all','broadcast'].includes(value.toLowerCase())) return t('broadcast');
    const n = nodeMap.get(value);
    return n ? (n.longName || n.shortName || n.id || value) : value;
  }
  function nodeOptionLabel(n){
    const name = n.longName || n.shortName || n.id || 'node';
    return name;
  }
  function packetKind(m){ return String(m.type || m.app || m.portnum || m.port || m.text || '').toUpperCase(); }
  function isSystemPacket(m){ return /TELEMETRY_APP|ROUTING_APP|POSITION_APP/.test(packetKind(m)); }
  function isOutgoing(m){
    const d=String(m.direction || '').toLowerCase();
    const f=String(m.from || m.fromId || m.sender || '').toLowerCase();
    return d === 'out' || d === 'tx' || d === 'tx-demo' || f === 'you' || f === 'me' || f === 'self';
  }
  function sender(m){ if(isOutgoing(m)) return 'you'; return nodeLabel(m.from || m.fromId || m.sender || m.source) || 'unknown'; }
  function receiver(m){ return nodeLabel(m.to || m.toId || m.destination || '') || ''; }
  function messageText(m){ return String(m.text || m.message || m.payload || m.type || m.app || ''); }
  function messageMeta(m){
    const bits=[]; bits.push(isOutgoing(m) ? 'out' : 'in');
    if(m.time) bits.push(m.time);
    const to=receiver(m); if(to && isOutgoing(m)) bits.push('to '+to);
    if(m.snr !== undefined && m.snr !== null && m.snr !== '--') bits.push('SNR '+m.snr);
    if(m.rssi !== undefined && m.rssi !== null && m.rssi !== '--') bits.push('RSSI '+m.rssi);
    return bits.join(' · ');
  }

  async function loadStatus(){
    const s = await getJSON('/status'); lastStatus = s;
    $('statusMode').textContent=s.mode||'--';
    $('statusApi').textContent=s.api||'--'; $('statusApi').className=s.api==='online'?'mesh-online':'mesh-offline';
    $('statusSerial').textContent=s.serial||'--';
    $('statusNodes').textContent=s.node_count??'--';
    $('statusLast').textContent=s.last_packet?ago(s.last_packet):'--';
    $('sendHint').textContent=s.mode==='serial'?'Serial mode active.':s.mode==='tcp'?'Network radio active.':s.mode==='none'?'No radio set up.':'Demo/read-only mode.';
  }

  function renderNodes(nodes){
    const dest=$('dest'); const selected=dest.value || 'all';
    nodeMap = new Map(nodes.map(n => [String(n.id || ''), n]).filter(([id]) => id));
    dest.innerHTML = `<option value="all">${esc(t('broadcast'))}</option>` + nodes.map(n => `<option value="${esc(n.id || '')}">${esc(nodeOptionLabel(n))}</option>`).join('');
    if([...dest.options].some(o=>o.value===selected)) dest.value=selected;
    $('nodes').innerHTML = nodes.length ? nodes.map(n => `<div class="mesh-node" data-node-id="${esc(n.id||'')}"><div class="name">${esc(n.longName||n.shortName||n.id)}</div><div class="sub">${esc(n.id||'')} · ${esc(n.role||'node')} · last ${esc(n.lastHeard||'--')} · SNR ${esc(n.snr??'--')}</div></div>`).join('') : '<div class="mesh-empty">No nodes yet.</div>';
    document.querySelectorAll('.mesh-node[data-node-id]').forEach(el => el.addEventListener('click', () => { const id=el.dataset.nodeId; if(id){ dest.value=id; toast('Destination: '+nodeLabel(id)); }}));
  }
  async function loadNodes(){ const data = await getJSON('/nodes'); lastNodes = data.nodes || []; renderNodes(lastNodes); }

  function renderMessages(){
    const showSystem = $('showSystemPackets').checked;
    const all = lastMessages.slice().reverse();
    const visible = showSystem ? all : all.filter(m => !isSystemPacket(m));
    const hidden = all.length - visible.length;
    $('messageSubline').textContent = hidden ? `${visible.length} user messages · ${hidden} system packets hidden` : t('userOnly');
    $('messageCount').textContent = visible.length;
    lastRenderedCount = visible.length;
    $('messages').innerHTML = visible.length ? visible.map(m => {
      const out = isOutgoing(m);
      return `<div class="mesh-bubble ${out?'self':'remote'}"><div class="from">${esc(sender(m))}</div><div class="text">${esc(messageText(m))}</div><div class="mesh-meta">${esc(messageMeta(m))}</div></div>`;
    }).join('') : '<div class="mesh-empty">No user text messages yet.</div>';
  }
  async function loadMessages(){ const data = await getJSON('/messages'); lastMessages = data.messages || []; renderMessages(); }
  async function refreshAll(){ await Promise.allSettled([loadStatus(), loadNodes(), loadMessages()]); }

  async function sendMessage(){
    const text=$('messageText').value.trim();
    if(!text){ toast('No message text','warn'); log('no message text'); return; }
    const body={destination:$('dest').value || 'all', channel:parseInt($('channel').value||'0',10), text};
    if(!window.BothyProtectedAPI) throw new Error('Protected controls are unavailable. Reload the page.');
    const out=await window.BothyProtectedAPI.request('/mesh/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    $('messageText').value='';
    log('sent to '+nodeLabel(body.destination)+': '+text);
    await refreshAll();
  }

  function applyText(){
    document.querySelectorAll('[data-i18n]').forEach(el => { const key=el.dataset.i18n; if(i18n.en[key]) el.textContent=t(key); });
    $('messageText').placeholder = lang()==='de' ? 'Kurze Mesh-Nachricht eingeben...' : 'Type a short mesh message...';
    renderNodes(lastNodes);
    renderMessages();
  }

  $('refreshBtn').addEventListener('click',()=>feedback($('refreshBtn'), lang()==='de'?'Aktualisiere…':'Refreshing…', lang()==='de'?'Aktualisiert':'Updated', refreshAll));
  $('nodesBtn').addEventListener('click',()=>feedback($('nodesBtn'), lang()==='de'?'Aktualisiere…':'Refreshing…', lang()==='de'?'Knoten aktualisiert':'Nodes updated', loadNodes));
  $('sendBtn').addEventListener('click',()=>feedback($('sendBtn'), lang()==='de'?'Sende…':'Sending…', lang()==='de'?'Gesendet':'Sent', sendMessage));
  $('clearBtn').addEventListener('click',()=>feedback($('clearBtn'), lang()==='de'?'Leere…':'Clearing…', lang()==='de'?'Geleert':'Cleared', async()=>{$('packetLog').textContent='Ready.';}));
  $('reconnectBtn').addEventListener('click',()=>feedback($('reconnectBtn'), lang()==='de'?'Verbinde…':'Reconnecting…', lang()==='de'?'Reconnect gesendet':'Reconnect sent', async()=>{ if(!window.BothyProtectedAPI) throw new Error('Protected controls are unavailable. Reload the page.'); await window.BothyProtectedAPI.request('/mesh/reconnect',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}); setTimeout(()=>refreshAll().catch(()=>{}),1000); }));
  $('showSystemPackets').addEventListener('change',renderMessages);
  window.addEventListener('storage', ev => { if(ev.key==='bothy.lang') applyText(); });
  window.addEventListener('bothyStatus', ev => { /* final header temperature handled by shared final.js */ });

  applyText();
  refreshAll().catch(e=>log('refresh error: '+e.message));
  setInterval(()=>{if(!document.hidden)refreshAll().catch(()=>{});},8000); document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshAll().catch(()=>{});});
})();
