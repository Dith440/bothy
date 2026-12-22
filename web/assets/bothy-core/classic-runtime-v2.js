// BOTHY_RELEASE9A_PROFESSIONAL_UI_V1
// BOTHY_RELEASE9B_MOBILE_COMPANION_V1
// BOTHY_RELEASE8C_TRANSFER_USB_STANDALONE_V1
// BOTHY_RELEASE6_UNIFIED_DESIGN_SYSTEM_V1
// BOTHY_RELEASE5B5_UNIFIED_SEARCH_SURFACES_V1
// BOTHY_RELEASE5B3_KIWIX_STYLE_PDF_NAV_V1
// BOTHY_RELEASE5B2_UNIVERSAL_PDF_ROUTER_V1
// BOTHY_RELEASE2A_SAME_ORIGIN_V1
/* BOTHY_CLASSIC_RUNTIME_V2
   Stable controller for the pre-rendered classic header. It never rebuilds or
   resizes the header. Release 5B.3 keeps every dashboard PDF navigation in
   the current tab, matching the Kiwix Library wrapper behavior. */
(function(){
  'use strict';
  if(window.__BOTHY_CLASSIC_RUNTIME_V2__) return;
  window.__BOTHY_CLASSIC_RUNTIME_V2__=true;

  const APP_PAGES=new Set(['ops','transfer','tools','translate','media','vault','terminal','gaming','webbrowser','system']);
  const PAGE_IDS=new Set(['home','medical','maps','mesh','kiwix','ops','transfer','tools','translate','media','ask','vault','knowledge','settings','terminal','gaming','radio','search']);
  const PDF_OPT_OUT='[download],[data-cd-no-pdf-viewer],[data-cd-pdf-route="off"]';
  let statusTimer=0, statusPending=false;
  let pdfObserver=null;

  const base=()=>location.origin;

  function pageId(){
    const b=document.body?.dataset?.page||'';
    if(b)return PAGE_IDS.has(b)?b:'home';
    const p=location.pathname||'/';
    if(p.startsWith('/medical'))return'medical';
    if(p.startsWith('/maps'))return'maps';
    if(p.startsWith('/mesh')||p.startsWith('/meshtastic'))return'mesh';
    if(p.startsWith('/kiwix'))return'kiwix';
    if(p.startsWith('/ops'))return'ops';
    if(p.startsWith('/transfer'))return'transfer';
    if(p.startsWith('/tools'))return'tools';
    if(p.startsWith('/translate'))return'translate';
    if(p.startsWith('/media'))return'media';
    if(p.startsWith('/ask'))return'ask';
    if(p.startsWith('/vault'))return'vault';
    if(p.startsWith('/knowledge'))return'knowledge';
    if(p.startsWith('/gaming'))return'gaming';
    if(p.startsWith('/radio'))return'radio';
    if(p.startsWith('/terminal'))return'terminal';
    if(p.startsWith('/settings'))return'settings';
    if(p.startsWith('/webbrowser'))return'webbrowser';
    if(p.startsWith('/system'))return'system';
    return'home';
  }

  function lang(){
    try{return String(localStorage.getItem('bothy.lang')||document.documentElement.lang||navigator.language||'en').toLowerCase().startsWith('de')?'de':'en';}
    catch(_){return'en';}
  }

  function header(){return document.getElementById('cf-header')||document.querySelector('header.cf-header');}
  function rewriteLinks(root){const origin=base();root?.querySelectorAll('[data-cy-path]').forEach(el=>{el.href=origin+(el.dataset.cyPath||'/');});}

  function active(){
    const id=pageId(),h=header();if(!h)return;
    h.querySelectorAll('[data-page]').forEach(el=>el.classList.toggle('active',el.dataset.page===id));
    const apps=h.querySelector('.cf-apps');
    if(apps){const on=APP_PAGES.has(id);apps.classList.toggle('active',on);if(on)apps.dataset.appActive='1';else delete apps.dataset.appActive;}
    h.querySelector('.cf-gear:not(.cf-search)')?.classList.toggle('active',id==='settings');
  }

  function ensureTransferApp(){
    const h=header();
    const menu=h?.querySelector('.cf-apps-menu');
    if(menu&&!menu.querySelector('[data-page="transfer"]')){
      const link=document.createElement('a');
      link.dataset.cdIcon='media';
      link.dataset.cyPath='/transfer/';
      link.dataset.labelEn='File exchange';
      link.dataset.labelDe='Dateiaustausch';
      link.dataset.page='transfer';
      link.href='/transfer/';
      link.setAttribute('role','menuitem');
      const label=document.createElement('span');
      label.dataset.cdMenuLabel='';
      label.textContent=lang()==='de'?'Dateiaustausch':'File exchange';
      link.append(label);
      const media=menu.querySelector('[data-page="media"]');
      if(media?.nextSibling)menu.insertBefore(link,media.nextSibling);else menu.append(link);
    }
    if(pageId()==='home'&&!document.querySelector('[data-home-id="transfer"]')){
      const grid=document.querySelector('.cf-grid');
      if(grid){
        const card=document.createElement('a');
        card.className='cf-card';
        card.dataset.homeId='transfer';
        card.dataset.homeKind='static';
        card.dataset.homeStatic='transfer';
        card.href='/transfer/';
        card.innerHTML='<span class="cf-badge" data-cd-icon="media">XFER</span><h2 data-cd-transfer-title></h2><p data-cd-transfer-copy></p><span class="cf-meta"><span class="cf-dot"></span><span data-home-card-state data-cd-transfer-meta></span></span>';
        const settings=grid.querySelector('[data-home-id="settings"]');
        grid.insertBefore(card,settings||null);
      }
    }
    if(!document.getElementById('cdTransferAppsStyle')&&!window.cdTransferAppsSheet){
      const css='.cf-apps-menu{max-height:calc(100vh - 92px);overflow:auto;overscroll-behavior:contain}';
      const csp=document.querySelector('meta[http-equiv="Content-Security-Policy"]');
      if(csp&&/style-src(?![^;]*unsafe-inline)/.test(csp.content)&&document.adoptedStyleSheets){
        // Vault's own policy forbids inline styles: a constructed sheet is allowed.
        const sheet=new CSSStyleSheet();sheet.replaceSync(css);
        document.adoptedStyleSheets=document.adoptedStyleSheets.concat(sheet);window.cdTransferAppsSheet=sheet;
      }else{
        const style=document.createElement('style');
        style.id='cdTransferAppsStyle';
        style.textContent=css;
        document.head.append(style);
      }
    }
  }

  function labels(value){
    const h=header();if(!h)return;
    h.querySelectorAll('.cf-lang [data-lang]').forEach(b=>b.classList.toggle('active',b.dataset.lang===value));
    h.querySelectorAll('.cf-apps-menu [data-label-en]').forEach(a=>{const text=value==='de'?a.dataset.labelDe:a.dataset.labelEn;const label=a.querySelector('[data-cd-menu-label]');if(label)label.textContent=text;else a.textContent=text;});
    const l=h.querySelector('[data-cd-apps-label]');if(l)l.textContent=value==='de'?'Mehr':'Apps';
    [['.cf-gear:not(.cf-search)','Settings','Einstellungen'],['.cf-search','Search','Suche']].forEach(([s,en,de])=>{const g=h.querySelector(s);if(g){const t=value==='de'?de:en;g.title=t;g.setAttribute('aria-label',t);}});
    const transfer={
      title:value==='de'?'Dateiaustausch':'File exchange',
      copy:value==='de'?'Dateien im vertrauten LAN austauschen und geprüfte USB-Pakete sicher bereitstellen.':'Exchange files on the trusted LAN and safely stage verified USB bundles.',
      meta:value==='de'?'LAN-Inbox · USB-Pakete':'LAN inbox · USB bundles'
    };
    document.querySelectorAll('[data-cd-transfer-title]').forEach(el=>{el.textContent=transfer.title;});
    document.querySelectorAll('[data-cd-transfer-copy]').forEach(el=>{el.textContent=transfer.copy;});
    document.querySelectorAll('[data-cd-transfer-meta]').forEach(el=>{el.textContent=transfer.meta;});
  }

  function setLang(value,propagate=true){
    value=String(value).toLowerCase().startsWith('de')?'de':'en';
    try{localStorage.setItem('bothy.lang',value);}catch(_){}
    document.documentElement.lang=value;labels(value);
    if(!propagate)return;
    try{window.bothySetLanguage?.(value);}catch(_){}
    try{window.bothyKiwixSetLanguage?.(value);}catch(_){}
    for(const id of ['lang','langSelect']){try{const el=document.getElementById(id);if(el){el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));}}catch(_){}}
    window.dispatchEvent(new CustomEvent('bothyLanguageChanged',{detail:{lang:value}}));
  }

  // A newer release (the status API checks GitHub every few hours): a link to Settings → Updates, left of the temperature.
  function updateNotice(u){
    const header=document.getElementById('cf-header');if(!header)return;
    let link=header.querySelector(':scope > .cf-update');
    const tag=u&&u.available&&typeof u.tag==='string'?u.tag.replace(/^v/,''):'';
    if(!/^\d+\.\d+\.\d+$/.test(tag)){link?.remove();return;}
    if(!link){
      link=document.createElement('a');link.className='cf-update';link.href='/settings/#updates';
      link.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg><span data-cf-update-label></span>';
      header.insertBefore(link,header.querySelector(':scope > .cf-status'));
    }
    const de=document.documentElement.lang==='de';
    const title=de?`Bothy ${tag} ist da: Einstellungen → Updates`:`Bothy ${tag} is available: Settings → Updates`;
    const label=link.querySelector('[data-cf-update-label]'),text=`Update ${tag}`;
    if(label.textContent!==text)label.textContent=text;
    if(link.title!==title){link.title=title;link.setAttribute('aria-label',title);}
  }

  // BOTHY_MESH_BADGE_V1: the number of text messages from other radios that came in since this browser last showed
  // the Mesh page, on the Mesh links (the bar's, and those in the menus) and as a dot on the menu button that holds
  // Mesh where the bar has no room for it (Apps on tablets, More or the phone menu on phones). The times come
  // with the status; the Mesh page keeps the last one it showed (bothy.mesh.seen.v1).
  const MESH_SEEN='bothy.mesh.seen.v1';let meshTexts=[];
  function meshBadge(){
    const seen=Number(localStorage.getItem(MESH_SEEN))||0,onMesh=location.pathname.startsWith('/mesh/');
    const n=onMesh?0:meshTexts.filter(ts=>ts>seen).length,de=document.documentElement.lang==='de';
    const text=n>99?'99+':String(n),title=de?`${n} neue Mesh-Nachricht${n===1?'':'en'}`:`${n} new Mesh message${n===1?'':'s'}`;
    document.querySelectorAll('#cf-header a[data-page="mesh"],.cd-mobile-nav-list a[data-page="mesh"]').forEach(link=>{
      let badge=link.querySelector(':scope>.cf-mesh-badge');
      if(!n){if(badge)badge.remove();return;}
      if(!badge){badge=document.createElement('span');badge.className='cf-mesh-badge';link.append(badge);}
      if(badge.textContent!==text)badge.textContent=text;
      if(badge.title!==title)badge.title=title;
    });
    const bar=document.querySelector('#cf-header .cf-nav>a[data-page="mesh"]'),inBar=!!bar&&bar.getClientRects().length>0;
    const buttons=[...document.querySelectorAll('#cf-header details')].filter(menu=>menu.querySelector('a[data-page="mesh"]'))
      .map(menu=>menu.querySelector(':scope>summary')).concat([...document.querySelectorAll('.cd-mobile-menu-toggle')]).filter(Boolean);
    const dotted=new Set(n>0&&!inBar?buttons.filter(button=>button.getClientRects().length>0):[]);
    document.querySelectorAll('.cf-mesh-dot').forEach(dot=>{if(!dotted.has(dot.parentElement))dot.remove();});
    dotted.forEach(button=>{if(!button.querySelector(':scope>.cf-mesh-dot')){const dot=document.createElement('span');dot.className='cf-mesh-dot';dot.setAttribute('aria-hidden','true');button.append(dot);}});
  }
  window.addEventListener('storage',event=>{if(event.key===MESH_SEEN)meshBadge();});

  // BOTHY_MESH_SEND_V1: "Send over Mesh" in other apps (Tools, Maps). The text waits in this tab's sessionStorage
  // (never in the address, so it stays out of logs and history) and the Mesh page puts it in its send box, where
  // it is checked and sent by hand. 220 bytes is what the send box takes.
  window.BothyMeshSend={limit:220,
    bytes:text=>new TextEncoder().encode(String(text??'')).length,
    fits(text){const n=this.bytes(String(text??'').trim());return n>0&&n<=this.limit;},
    open(text,to){
      text=String(text??'').trim();if(!this.fits(text))return false;
      try{sessionStorage.setItem('bothy.mesh.draft.v1',JSON.stringify({text,at:Date.now()}));}catch(_){return false;}
      location.href='/mesh/'+(to&&/^[A-Za-z0-9_!^.-]{1,64}$/.test(to)?'?to='+encodeURIComponent(to):'');return true;
    }};
  window.addEventListener('bothyMeshSeen',meshBadge);
  window.addEventListener('resize',()=>{if(meshTexts.length)meshBadge();});
  // The phone menu and Rugged's More are filled in after the page loads: count again when one opens.
  document.addEventListener('click',event=>{if(meshTexts.length&&event.target.closest?.('.cd-mobile-menu-toggle,#cf-header summary'))setTimeout(meshBadge,0);});

  async function status(){
    if(document.hidden || statusPending)return;
    statusPending=true;
    const c=new AbortController(),t=setTimeout(()=>c.abort(),2200);
    try{
      const r=await fetch('/api/status',{cache:'no-store',signal:c.signal});clearTimeout(t);
      if(!r.ok)throw new Error();const d=await r.json();
      const write=(s,v)=>document.querySelectorAll(s).forEach(e=>{const next=String(v??'--');if(e.textContent!==next)e.textContent=next;});
      write('[data-cf-temp]',d.temp_display||(Number.isFinite(d.temp_c)?d.temp_c.toFixed(1)+'°C':'--.-°C'));
      write('[data-cf-host]',d.primary_ip||d.hostname||location.hostname);
      write('[data-cf-time]',d.local_time||new Date().toLocaleTimeString(document.documentElement.lang.startsWith('de')?'de-DE':'en-GB',{hour:'2-digit',minute:'2-digit'}));
      write('[data-cf-throttle]',d.throttle_short||d.throttle||'--');
      write('[data-cf-kiwix]',d.services?.['bothy-kiwix']||'--');
      write('[data-cf-ai]',d.services?.['bothy-ask']||'--');
      write('[data-cf-disk]',d.data_disk?.percent||'--');
      updateNotice(d.update);
      meshTexts=Array.isArray(d.mesh?.texts)?d.mesh.texts.filter(Number.isFinite):[];meshBadge();
      window.dispatchEvent(new CustomEvent('bothyStatus',{detail:d}));
    }catch(_){} finally { clearTimeout(t); statusPending=false; }
  }

  function closeMenus(except){document.querySelectorAll('.cf-apps[open]').forEach(d=>{if(d!==except)d.removeAttribute('open');});}
  function closeTopModal(){
    const candidates=[...document.querySelectorAll('[aria-modal="true"]')].filter(el=>{const s=getComputedStyle(el);return s.display!=='none'&&s.visibility!=='hidden'&&!el.closest('[hidden]');});
    const m=candidates.at(-1);if(!m)return false;
    const b=m.querySelector('[data-close-visual],[data-close-protocol],[data-close-packs],.media-close,.mesh-settings-close-v8,.cdh-close-control,.med20-modal-close,.map-waypoint-close,.mesh-pref-close,.ft4-close');
    if(b){b.click();return true;}return false;
  }

  function ensureDesignSystem(){
    document.documentElement.dataset.cdUi='v2';
    if(!document.querySelector('link[data-cd-ui-bundle]')){
      const link=document.createElement('link');
      link.rel='stylesheet';
      link.href='/assets/bothy-ui/bothy-ui-v3.min.css?v=bc3a4b8f6c';
      link.dataset.cdUiBundle='v3';
      document.head.append(link);
    }
    if(!window.__BOTHY_UI_COMPONENTS_V2__&&!document.querySelector('script[data-cd-ui-components="v2"]')){
      const script=document.createElement('script');
      script.src='/assets/bothy-ui/components-v2.js?v=60900b2b8f';
      script.defer=true;
      script.dataset.cdUiComponents='v2';
      document.head.append(script);
    }
  }

  function safeBackTarget(){return `${location.pathname}${location.search}${location.hash}`;}

  function pdfPage(url){
    const hash=String(url.hash||'');
    const hit=hash.match(/(?:^#|[&#])page=(\d+)/i)||hash.match(/^#(\d+)$/);
    const value=Number(hit?.[1]||1);
    return Number.isFinite(value)&&value>0?Math.floor(value):1;
  }

  function routeForPdf(url,anchor){
    const path=url.pathname;
    const page=pdfPage(url);
    const source=`${path}${url.search}`;
    const title=(anchor?.getAttribute('data-pdf-title')||anchor?.textContent||path.split('/').pop()||'PDF').trim().slice(0,180);
    const params=new URLSearchParams({src:source,page:String(page),back:safeBackTarget(),title});
    if(path.startsWith('/medical/docs/'))return `/medical/viewer.html?${params.toString()}`;
    if(path.startsWith('/knowledge/sources/'))return `/knowledge/viewer.html?${params.toString()}`;
    params.set('section',pageId());
    return `/viewer/?${params.toString()}`;
  }

  function rawPdfUrl(anchor){
    if(!(anchor instanceof HTMLAnchorElement))return null;
    if(anchor.matches(PDF_OPT_OUT))return null;
    const raw=anchor.dataset.cdPdfOriginal||anchor.getAttribute('href')||'';
    if(!raw||raw.startsWith('#')||/^(?:javascript|data|blob|mailto|tel):/i.test(raw))return null;
    let url;try{url=new URL(raw,location.href);}catch(_){return null;}
    if(url.origin!==location.origin)return null;
    if(!url.pathname.toLowerCase().endsWith('.pdf'))return null;
    return url;
  }

  function dashboardViewerUrl(anchor){
    if(!(anchor instanceof HTMLAnchorElement)||anchor.matches(PDF_OPT_OUT))return null;
    const raw=anchor.getAttribute('href')||'';
    if(!raw||raw.startsWith('#'))return null;
    let url;try{url=new URL(raw,location.href);}catch(_){return null;}
    if(url.origin!==location.origin)return null;
    if(url.pathname==='/medical/viewer.html'||url.pathname==='/knowledge/viewer.html'||url.pathname==='/viewer/'||url.pathname==='/viewer')return url;
    return null;
  }

  function rememberPdfTarget(anchor){
    if(anchor.dataset.cdPdfTargetSaved!=='1'){
      anchor.dataset.cdPdfTargetSaved='1';
      anchor.dataset.cdPdfHadTarget=anchor.hasAttribute('target')?'1':'0';
      anchor.dataset.cdPdfOriginalTarget=anchor.getAttribute('target')||'';
    }
  }

  function forcePdfSameTab(anchor){
    rememberPdfTarget(anchor);
    anchor.removeAttribute('target');
    anchor.dataset.cdPdfSameTab='1';
  }

  function restorePdfTarget(anchor){
    if(anchor.dataset.cdPdfTargetSaved!=='1')return;
    if(anchor.dataset.cdPdfHadTarget==='1')anchor.setAttribute('target',anchor.dataset.cdPdfOriginalTarget||'');
    else anchor.removeAttribute('target');
    delete anchor.dataset.cdPdfTargetSaved;
    delete anchor.dataset.cdPdfHadTarget;
    delete anchor.dataset.cdPdfOriginalTarget;
    delete anchor.dataset.cdPdfSameTab;
  }

  function restoreDownload(anchor){
    if(anchor.dataset.cdPdfOriginal){
      const original=anchor.dataset.cdPdfOriginal;
      delete anchor.dataset.cdPdfOriginal;
      delete anchor.dataset.cdPdfRouted;
      if(anchor.getAttribute('href')!==original)anchor.setAttribute('href',original);
    }
    restorePdfTarget(anchor);
  }

  function decoratePdfAnchor(anchor){
    if(!(anchor instanceof HTMLAnchorElement))return;
    if(anchor.matches(PDF_OPT_OUT)){restoreDownload(anchor);return;}
    if(dashboardViewerUrl(anchor)){forcePdfSameTab(anchor);return;}
    if(anchor.dataset.cdPdfRouted==='1'){
      delete anchor.dataset.cdPdfOriginal;
      delete anchor.dataset.cdPdfRouted;
    }
    const url=rawPdfUrl(anchor);
    if(!url){restorePdfTarget(anchor);return;}
    const original=anchor.getAttribute('href')||url.href;
    const routed=routeForPdf(url,anchor);
    anchor.dataset.cdPdfOriginal=original;
    anchor.dataset.cdPdfRouted='1';
    anchor.setAttribute('href',routed);
    forcePdfSameTab(anchor);
  }

  function pdfNavigationTarget(anchor){
    const viewer=dashboardViewerUrl(anchor);
    if(viewer)return `${viewer.pathname}${viewer.search}${viewer.hash}`;
    const pdf=rawPdfUrl(anchor);
    return pdf?routeForPdf(pdf,anchor):'';
  }

  function sameTabPdfNavigation(event){
    if(event.type==='click'&&event.button!==0)return;
    if(event.type==='auxclick'&&event.button!==1)return;
    const anchor=event.target?.closest?.('a[href]');
    if(!anchor||anchor.matches(PDF_OPT_OUT))return;
    const target=pdfNavigationTarget(anchor);if(!target)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    forcePdfSameTab(anchor);
    location.assign(target);
  }

  function scanPdfLinks(root){
    if(root instanceof HTMLAnchorElement)decoratePdfAnchor(root);
    root?.querySelectorAll?.('a[href]').forEach(decoratePdfAnchor);
  }

  function initPdfRouting(){
    if(document.body?.classList.contains('universal-pdf-viewer-page'))return;
    scanPdfLinks(document);
    document.addEventListener('click',sameTabPdfNavigation,true);
    document.addEventListener('auxclick',sameTabPdfNavigation,true);
    pdfObserver=new MutationObserver(records=>{
      for(const record of records){
        if(record.type==='attributes')decoratePdfAnchor(record.target);
        else record.addedNodes.forEach(node=>{if(node.nodeType===1)scanPdfLinks(node);});
      }
    });
    pdfObserver.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['href','target','download','data-cd-no-pdf-viewer','data-cd-pdf-route']});
  }

  function boot(){
    ensureDesignSystem();
    const h=header();if(!h){console.warn('Bothy classic header missing; runtime did not create a replacement.');return;}
    ensureTransferApp();rewriteLinks(h);active();setLang(lang(),false);initPdfRouting();
    document.addEventListener('click',e=>{const b=e.target.closest('.cf-lang [data-lang]');if(b){e.preventDefault();setLang(b.dataset.lang,true);return;}const apps=e.target.closest('.cf-apps');if(!apps)closeMenus();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(closeTopModal())return;closeMenus();}});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)status();});
    status();statusTimer=setInterval(status,30000);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  window.bothyUnifiedHeaderEnsure=()=>header();
  window.bothyUnifiedHeaderSetLang=setLang;
  window.bothyFinalEnsureHeader=()=>header();
  window.bothyFinalSetLang=setLang;
})();
/* BOTHY_TERMINAL_APP_V1_RUNTIME */

/* BOTHY_TOPBAR_STABILITY_V1 */
