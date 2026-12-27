/* BOTHY_GAMING_HUB_V1_NAV
   BOTHY_APPS_MENU_POLISH_V1 */
(()=>{'use strict';
  if(window.__bothyGamingNavV1)return;
  window.__bothyGamingNavV1=true;

  const path=location.pathname||'/';
  const active=path==='/gaming'||path.startsWith('/gaming/');
  const TOP_ORDER=['ops','translate','media','gaming'];
  const BOTTOM_ORDER=['vault','tools','transfer','terminal'];

  function isDe(){return document.documentElement.lang==='de'}
  function menu(){return document.querySelector('.cf-apps-menu')}

  function ensureIconStyles(){
    if(document.querySelector('link[data-bothy-app-icons="v1"]'))return;
    const link=document.createElement('link');
    link.rel='stylesheet';
    link.href='/gaming/assets/gaming-menu-polish-v1.css?v=9809731b02';
    link.dataset.bothyAppIcons='v1';
    (document.head||document.documentElement).append(link);
  }

  function ensureGamingLink(root){
    let link=root.querySelector('[data-page="gaming"]');
    if(!link){
      link=document.createElement('a');
      link.href='/gaming/';
      link.dataset.cyPath='/gaming/';
      link.dataset.page='gaming';
      link.dataset.labelEn='Games';
      link.dataset.labelDe='Spiele';
      link.setAttribute('role','menuitem');
      const label=document.createElement('span');
      label.dataset.cdMenuLabel='';
      link.append(label);
    }
    link.dataset.cdIcon='controller';
    link.dataset.labelEn='Games';
    link.dataset.labelDe='Spiele';
    link.href='/gaming/';
    link.dataset.cyPath='/gaming/';
    const label=link.querySelector('[data-cd-menu-label]');
    const name=isDe()?'Spiele':'Games';
    if(label)label.textContent=name;else link.textContent=name;
    link.classList.toggle('active',active);
    if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    return link;
  }

  function normalizeMenu(){
    const root=menu();
    if(!root)return null;
    const gaming=ensureGamingLink(root);
    const terminal=root.querySelector('[data-page="terminal"]');
    if(terminal)terminal.dataset.cdIcon='terminal';

    const separators=[...root.querySelectorAll('.cf-apps-separator')];
    let separator=separators.shift();
    separators.forEach(node=>node.remove());
    if(!separator){
      separator=document.createElement('div');
      separator.className='cf-apps-separator';
      separator.setAttribute('role','separator');
      separator.setAttribute('aria-hidden','true');
    }

    const known=new Set([...TOP_ORDER,...BOTTOM_ORDER]);
    const extras=[...root.querySelectorAll('a[data-page]')].filter(link=>!known.has(link.dataset.page));
    TOP_ORDER.forEach(page=>{const link=root.querySelector(`[data-page="${page}"]`);if(link)root.append(link)});
    root.append(separator);
    BOTTOM_ORDER.forEach(page=>{const link=root.querySelector(`[data-page="${page}"]`);if(link)root.append(link)});
    extras.forEach(link=>root.append(link));

    const details=root.closest('.cf-apps');
    if(details){
      // Not Settings (it has the gear) and not the copies of Mesh and Library for phones, as in case-ui/shell.js.
      const anyAppActive=!!root.querySelector(':is(a.active,a[aria-current="page"]):not(.rg-more-link,[data-page="settings"])');
      details.classList.toggle('active',anyAppActive);
      if(anyAppActive)details.dataset.appActive='1';else delete details.dataset.appActive;
      const summary=details.querySelector('summary');
      if(summary){if(anyAppActive)summary.setAttribute('aria-current','page');else summary.removeAttribute('aria-current')}
    }
    return gaming;
  }

  function ensureHomeCard(){
    if(document.body?.dataset.page!=='home')return;
    const grid=document.querySelector('.cf-grid');
    if(!grid)return;
    let card=document.querySelector('[data-home-id="gaming"]');
    if(!card){
      card=document.createElement('a');
      card.className='cf-card';
      card.href='/gaming/';
      card.dataset.homeId='gaming';
      card.dataset.homeKind='static';
      card.dataset.homeStatic='gaming';
      card.innerHTML='<span class="cf-badge" data-cd-icon="controller">GAME</span><h2></h2><p></p><span class="cf-meta"><span class="cf-dot"></span><span data-home-card-state>Native emulation</span></span>';
      const settings=grid.querySelector('[data-home-id="settings"]');
      if(settings)grid.insertBefore(card,settings);else grid.append(card);
    }
    const badge=card.querySelector('.cf-badge');
    if(badge)badge.dataset.cdIcon='controller';
    if(!card.hasAttribute('data-case-card')){
      card.querySelector('h2').textContent='Gaming Hub';
      card.querySelector('p').textContent=isDe()?'Native Emulatoren, Controller, Spielstände und USB-Import.':'Native emulators, controllers, saves, and USB import.';
    }
    const state=card.querySelector('[data-home-card-state]');
    if(state)state.textContent=isDe()?'Native Emulation':'Native emulation';
    fetch('/api/gaming/status',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
      if(data&&state){const n=Number(data.game_count)||0;state.textContent=`${n} ${isDe()?(n===1?'Spiel':'Spiele'):(n===1?'game':'games')}`;}
    }).catch(()=>{});
  }

  function sync(){
    ensureIconStyles();
    try{window.bothyHeaderReorganize?.()}catch(_){ }
    normalizeMenu();
    ensureHomeCard();
    if(active){
      document.body?.setAttribute('data-page','gaming');
      document.querySelectorAll('.cf-nav a[data-page]').forEach(link=>{
        if(link.dataset.page!=='gaming'){
          link.classList.remove('active');
          if(link.getAttribute('aria-current')==='page')link.removeAttribute('aria-current');
        }
      });
    }
    queueMicrotask(()=>window.bothyUiRefresh?.());
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync,{once:true});else sync();
  window.addEventListener('bothyLanguageChanged',sync);
  window.addEventListener('pageshow',sync);
})();
