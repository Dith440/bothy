// CYBERDECK_SIDEBAR_SYSTEM_V2_1
// CYBERDECK_SIDEBAR_RHYTHM_V1
/* Presentation-only sidebar controller for Settings, Notes, Field Tools,
   File Exchange, Media and Vault. Knowledge pages are intentionally excluded. */
(function(){
  'use strict';
  if(/^\/knowledge(?:\/|$)/.test(location.pathname)) return;
  if(window.__CYBERDECK_SIDEBAR_SYSTEM_V2_1__){
    window.cyberdeckSidebarSystemRefresh?.();
    return;
  }
  window.__CYBERDECK_SIDEBAR_SYSTEM_V2_1__=true;

  const TEXT={
    en:{
      transfer:['OFFLINE EXCHANGE','File exchange','Inbox, hotspot and USB workflows.'],
      media:['OFFLINE ARCHIVE','Media Vault','Local library and playback.']
    },
    de:{
      transfer:['OFFLINE-AUSTAUSCH','Dateiaustausch','Posteingang, Hotspot und USB-Workflows.'],
      media:['OFFLINE-ARCHIV','Medienarchiv','Lokale Bibliothek und Wiedergabe.']
    }
  };

  const ICONS={
    inbox:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4z"/><path d="M4 14h5l2 3h2l2-3h5"/></svg>',
    hotspot:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9.5a10 10 0 0 1 14 0"/><path d="M8 13a6 6 0 0 1 8 0"/><path d="M11 16.5a2 2 0 0 1 2 0"/><circle cx="12" cy="19" r="1"/></svg>',
    usb:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v13"/><path d="m9 6 3-3 3 3"/><path d="M12 10h5v4"/><circle cx="17" cy="16" r="2"/><path d="M12 13H7v3"/><rect x="5" y="16" width="4" height="4" rx="1"/></svg>',
    export:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 13v7h14v-7"/></svg>',
    jobs:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18h3l2-6 3 9 3-13 2 10h3"/></svg>',
    overview:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
    key:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2 2M14 9l2 2"/></svg>',
    note:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11l3 3v15H5z"/><path d="M16 3v4h4M8 11h8M8 15h8"/></svg>',
    document:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l3 3v15H6z"/><path d="M15 3v4h4M9 12h6M9 16h6"/></svg>',
    generator:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="8"/></svg>',
    backup:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.8 2.9 8 7 10 4.1-2 7-5.2 7-10V6z"/><path d="m9 12 2 2 4-5"/></svg>'
  };

  function lang(){
    const value=(document.documentElement.lang||localStorage.getItem('cyberdeck.lang')||'en').toLowerCase();
    return value.startsWith('de')?'de':'en';
  }
  function mark(node,name,value='1'){if(node)node.dataset[name]=value;return node;}
  function direct(root,selector){try{return root.querySelector(selector);}catch{return null;}}
  function active(item){return item.classList.contains('active')||item.getAttribute('aria-selected')==='true'||item.getAttribute('aria-current')==='page';}

  function generatedHeader(root,type){
    let head=root.querySelector(':scope > .cds-generated-header');
    if(!head){
      head=document.createElement('header');
      head.className='cds-generated-header';
      head.innerHTML='<p class="cds-kicker"></p><h2 class="cds-title"></h2><p class="cds-description"></p>';
      root.prepend(head);
    }
    const copy=TEXT[lang()][type];
    const kicker=head.querySelector('.cds-kicker');
    const title=head.querySelector('.cds-title');
    const description=head.querySelector('.cds-description');
    if(kicker.textContent!==copy[0])kicker.textContent=copy[0];
    if(title.textContent!==copy[1])title.textContent=copy[1];
    if(description.textContent!==copy[2])description.textContent=copy[2];
    return head;
  }

  function iconNode(name){
    const span=document.createElement('span');
    span.className='cds-nav-icon';
    span.setAttribute('aria-hidden','true');
    span.innerHTML=ICONS[name]||ICONS.overview;
    mark(span,'cdsLeading');
    return span;
  }

  function prepareTransferItem(item){
    if(item.querySelector(':scope > [data-cds-leading]')&&item.querySelector(':scope > [data-cds-label]')&&item.querySelector(':scope > [data-cds-meta]'))return;
    const tab=item.dataset.tab||'inbox';
    const codes={inbox:'01',hotspot:'02',usb:'03',export:'04',jobs:'05'};
    const labelText=String(item.textContent||'').replace(/\s+/g,' ').trim();
    const label=document.createElement('span');
    label.className='cds-nav-label';
    label.textContent=labelText;
    mark(label,'cdsLabel');
    const meta=document.createElement('span');
    meta.className='cds-nav-meta';
    meta.textContent=codes[tab]||'';
    meta.setAttribute('aria-hidden','true');
    mark(meta,'cdsMeta');
    item.replaceChildren(iconNode(tab),label,meta);
  }

  function prepareVaultItem(item){
    let leading=item.querySelector(':scope > [data-cds-leading]');
    if(!leading){
      leading=iconNode(item.dataset.vaultIcon||'overview');
      item.prepend(leading);
    }
    const label=[...item.children].find(child=>child.tagName==='SPAN'&&!child.hasAttribute('data-cds-leading'));
    const meta=item.querySelector(':scope > b');
    mark(label,'cdsLabel');
    mark(meta,'cdsMeta');
  }

  function prepareExistingItem(item,config){
    if(config.name==='transfer')prepareTransferItem(item);
    else if(config.name==='vault')prepareVaultItem(item);
    else if(config.name==='settings'){
      mark(item.querySelector(':scope > svg'),'cdsLeading');
      mark(item.querySelector(':scope > .settings-nav-label-v5'),'cdsLabel');
      mark(item.querySelector(':scope > .settings-nav-code-v5'),'cdsMeta');
    }else if(config.name==='tools'){
      mark(item.querySelector(':scope > svg'),'cdsLeading');
      mark([...item.children].find(child=>child.tagName==='SPAN'&&!child.classList.contains('ft3-count')),'cdsLabel');
      mark(item.querySelector(':scope > .ft3-count'),'cdsMeta');
    }else if(config.name==='media'){
      mark(item.querySelector(':scope > .media-side-glyph'),'cdsLeading');
      mark([...item.children].find(child=>child.tagName==='SPAN'&&!child.classList.contains('media-side-glyph')),'cdsLabel');
      mark(item.querySelector(':scope > strong'),'cdsMeta');
    }
  }

  const CONFIGS=[
    {
      name:'settings',root:'.settings-sidebar-v3',shell:'.settings-layout-v3',mode:'nav',
      header:':scope > header',nav:'.settings-nav-v3',items:'.settings-nav-v3 > button',footer:'.settings-sidebar-foot-v3'
    },
    {
      name:'tools',root:'.ft3-sidebar',shell:'.ft3-shell',mode:'nav',
      header:'.ft3-brand-block',search:'.ft3-search',nav:'.ft3-category-nav',items:'.ft3-category-nav > button',footer:'.ft3-sidebar-footer'
    },
    {
      name:'transfer',root:'.transfer-rail',shell:'.transfer-workbench',mode:'nav',
      prepare:r=>generatedHeader(r,'transfer'),header:':scope > .cds-generated-header',nav:'.transfer-tabs',items:'.transfer-tabs > .transfer-tab',footer:'.transfer-rail-note'
    },
    {
      name:'media',root:'.media-sidebar',shell:'.media-workspace',mode:'nav',
      prepare:r=>generatedHeader(r,'media'),header:':scope > .cds-generated-header',nav:'.media-side-panel:first-of-type',items:'.media-side-item',footer:'.media-source-panel'
    },
    {
      name:'vault',root:'.vault-sidebar',shell:'.vault-app',mode:'nav',
      header:'.vault-sidebar-head',search:'.vault-search-wrap',nav:'.vault-nav',items:'.vault-nav > button',footer:'.vault-sidebar-foot'
    },
    {
      name:'notes',root:'.notes-sidebar',shell:'.notes-shell',mode:'content',
      header:'.notes-sidebar-head',searchRow:'.notes-search-row',content:'.notes-list',footer:'.notes-sidebar-foot-v3'
    }
  ];

  function syncItem(item,config){
    mark(item,'cdsItem');
    item.dataset.cdUiNavItem='1';
    prepareExistingItem(item,config);
    if(active(item)){
      if(item.getAttribute('role')==='tab'){
        if(item.getAttribute('aria-selected')!=='true')item.setAttribute('aria-selected','true');
      }else if(item.getAttribute('aria-current')!=='page')item.setAttribute('aria-current','page');
    }else if(item.getAttribute('aria-current')==='page'){
      item.removeAttribute('aria-current');
    }
  }

  function decorate(config){
    document.querySelectorAll(config.root).forEach(root=>{
      config.prepare?.(root);
      mark(root,'cdsRoot');
      root.dataset.cdsMode=config.mode;
      root.dataset.cdsApp=config.name;
      root.dataset.cdUiSidebar='1';
      const shell=document.querySelector(config.shell)||root.parentElement;
      mark(shell,'cdsShell');

      const head=config.header?direct(root,config.header):null;
      const search=config.search?direct(root,config.search):null;
      const searchRow=config.searchRow?direct(root,config.searchRow):null;
      const nav=config.nav?direct(root,config.nav):null;
      const content=config.content?direct(root,config.content):null;
      const footer=config.footer?direct(root,config.footer):null;
      mark(head,'cdsHeader');
      mark(search,'cdsSearch');
      mark(searchRow,'cdsSearchRow');
      mark(nav,'cdsNav');
      mark(content,'cdsContent');
      mark(footer,'cdsFooter');
      if(nav)nav.querySelectorAll(config.items).forEach(item=>syncItem(item,config));
    });
  }

  function removeOldRuntimeArtifacts(){
    document.querySelectorAll('link[data-cd-sidebar-style],script[data-cd-sidebar-components],link[data-cd-sidebar-system],script[data-cd-sidebar-system]').forEach(node=>{
      const url=node.getAttribute('href')||node.getAttribute('src')||'';
      if(/sidebar-(?:v[34]|system-v1)\./.test(url))node.remove();
    });
    document.documentElement.removeAttribute('data-cd-sidebar');
    document.documentElement.removeAttribute('data-cd-sidebar-system-v1');
    ['cd-sidebar-v3-ready','cd-sidebar-v4-ready'].forEach(name=>{
      if(document.body?.classList.contains(name))document.body.classList.remove(name);
    });
  }

  let queued=false;
  function refresh(){
    removeOldRuntimeArtifacts();
    document.documentElement.dataset.cdSidebarSystem='v2-1';
    CONFIGS.forEach(decorate);
  }
  function schedule(){
    if(queued)return;
    queued=true;
    requestAnimationFrame(()=>{queued=false;refresh();});
  }
  function boot(){
    refresh();
    const observer=new MutationObserver(records=>{
      if(records.some(record=>record.type==='childList'||record.attributeName==='class'||record.attributeName==='aria-selected'||record.attributeName==='aria-current'))schedule();
    });
    observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','aria-selected','aria-current']});
    window.addEventListener('cyberdeckLanguageChanged',schedule);
    window.addEventListener('languagechange',schedule);
    window.cyberdeckSidebarSystemRefresh=refresh;
    window.dispatchEvent(new CustomEvent('cyberdeckSidebarSystemReady',{detail:{version:'2.1.0',knowledgeExcluded:true,settingsUnified:true}}));
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
