// CYBERDECK_RELEASE9B2_UNIFIED_SIDEBARS_V1
// CYBERDECK_RELEASE9B2_UNIFIED_SIDEBARS_COMPAT_V1
/* Shared, non-destructive sidebar decorator.
   Application code keeps ownership of navigation and data. This module only
   normalizes structure, styling hooks and active-state semantics. */
(function(){
  'use strict';
  if(window.__CYBERDECK_SIDEBAR_V3__){
    window.cyberdeckSidebarRefresh?.();
    return;
  }
  window.__CYBERDECK_SIDEBAR_V3__=true;

  function mark(element,name,value='1'){
    if(element) element.dataset[name]=value;
  }

  function make(tag,className,html){
    const node=document.createElement(tag);
    if(className) node.className=className;
    if(html!==undefined) node.innerHTML=html;
    return node;
  }

  function prepareTransfer(root){
    let head=root.querySelector('.transfer-rail-head');
    if(!head){
      head=make('div','transfer-rail-head',
        '<p class="cf-kicker" data-i18n="kicker">OFFLINE EXCHANGE</p>'+ 
        '<h2 data-i18n="title">File exchange</h2>'+ 
        '<p data-i18n="trustedTitle">Trusted LAN only.</p>');
      root.insertBefore(head,root.firstChild);
    }
  }

  function prepareMedia(root){
    let head=root.querySelector('.media-sidebar-head');
    if(!head){
      head=make('div','media-sidebar-head',
        '<p class="cf-kicker" data-i18n="offlineArchive">Offline archive</p>'+ 
        '<h2 data-i18n="mediaVault">Media Vault</h2>'+ 
        '<p data-i18n="localCollection">Local collection</p>');
      root.insertBefore(head,root.firstChild);
    }

    const navPanel=root.querySelector('.media-side-panel:not(.media-source-panel):not(.media-tip)');
    if(navPanel) navPanel.dataset.mediaSidebarNav='1';

    let meta=root.querySelector('.media-sidebar-meta');
    if(!meta){
      const source=root.querySelector('.media-source-panel');
      const tip=root.querySelector('.media-tip');
      if(source||tip){
        meta=make('div','media-sidebar-meta');
        if(source) meta.append(source);
        if(tip) meta.append(tip);
        root.append(meta);
      }
    }
  }

  function prepareUiReference(root){
    let head=root.querySelector('[data-cd-sidebar-head]');
    if(!head){
      head=make('div','ui-ref-sidebar-head');
      const kicker=root.querySelector(':scope > .cf-kicker');
      if(kicker) head.append(kicker);
      head.insertAdjacentHTML('beforeend','<h2>Application</h2><p>One shared navigation rail for every sidebar application.</p>');
      root.insertBefore(head,root.firstChild);
    }

    let nav=root.querySelector('[data-cd-sidebar-nav]');
    if(!nav){
      const buttons=[...root.querySelectorAll(':scope > button')];
      if(buttons.length){
        nav=make('nav','ui-ref-sidebar-nav');
        buttons[0].before(nav);
        buttons.forEach(button=>nav.append(button));
      }
    }

    if(!root.querySelector('[data-cd-sidebar-footer]')){
      root.append(make('div','ui-ref-sidebar-foot','Local-first · shared sidebar v3'));
    }
  }

  const CONFIGS=[
    {root:'.settings-sidebar-v3',mode:'nav',head:':scope>header',nav:'.settings-nav-v3',items:'.settings-nav-v3>button',foot:'.settings-sidebar-foot-v3'},
    {root:'.ft3-sidebar',mode:'nav',head:'.ft3-brand-block',search:'.ft3-search',nav:'.ft3-category-nav',items:'.ft3-category-nav>button',foot:'.ft3-sidebar-footer'},
    {root:'.transfer-rail',mode:'nav',prepare:prepareTransfer,head:'.transfer-rail-head',nav:'.transfer-tabs',items:'.transfer-tabs>.transfer-tab',foot:'.transfer-rail-note'},
    {root:'.kb-sidebar',mode:'nav',head:'.kb-side-head',search:'.kb-search',nav:'.kb-domain-list',items:'.kb-domain-main,.kb-category',foot:'.kb-sidebar-foot'},
    {root:'.notes-sidebar',mode:'content',head:'.notes-sidebar-head',searchRow:'.notes-search-row',content:'.notes-list',foot:'.notes-sidebar-foot-v3'},
    {root:'.media-sidebar',mode:'nav',prepare:prepareMedia,head:'.media-sidebar-head',nav:'.media-side-panel[data-media-sidebar-nav]',items:'.media-side-item',foot:'.media-sidebar-meta'},
    {root:'.vault-sidebar',mode:'nav',head:'.vault-sidebar-head',search:'.vault-search-wrap',nav:'.vault-nav',items:'.vault-nav>button',foot:'.vault-sidebar-foot'},
    {root:'.ui-ref-sidebar',mode:'nav',prepare:prepareUiReference,head:'[data-cd-sidebar-head],.ui-ref-sidebar-head',nav:'[data-cd-sidebar-nav],.ui-ref-sidebar-nav',items:'button',foot:'[data-cd-sidebar-footer],.ui-ref-sidebar-foot'}
  ];

  function syncItem(item,tabMode){
    mark(item,'cdSidebarItem');
    item.dataset.cdUiNavItem='1';
    const active=item.classList.contains('active')||item.getAttribute('aria-selected')==='true';
    if(tabMode){
      if(!item.hasAttribute('aria-selected')) item.setAttribute('aria-selected',active?'true':'false');
    }else if(active){
      item.setAttribute('aria-current','page');
    }else if(item.getAttribute('aria-current')==='page'){
      item.removeAttribute('aria-current');
    }
  }

  function decorateConfig(config){
    document.querySelectorAll(config.root).forEach(root=>{
      config.prepare?.(root);
      mark(root,'cdSidebarV3');
      root.dataset.cdSidebarMode=config.mode;
      root.dataset.cdUiSidebar='1';

      const head=config.head?root.querySelector(config.head):null;
      const search=config.search?root.querySelector(config.search):null;
      const searchRow=config.searchRow?root.querySelector(config.searchRow):null;
      const nav=config.nav?root.querySelector(config.nav):null;
      const content=config.content?root.querySelector(config.content):null;
      const foot=config.foot?root.querySelector(config.foot):null;
      mark(head,'cdSidebarHead');
      mark(search,'cdSidebarSearch');
      mark(searchRow,'cdSidebarSearchRow');
      mark(nav,'cdSidebarNav');
      mark(content,'cdSidebarContent');
      mark(foot,'cdSidebarFooter');

      if(nav){
        const tabMode=nav.getAttribute('role')==='tablist';
        nav.querySelectorAll(config.items).forEach(item=>syncItem(item,tabMode||item.getAttribute('role')==='tab'));
      }
    });
  }

  function decorate(){
    CONFIGS.forEach(decorateConfig);
  }

  let scheduled=false;
  function schedule(){
    if(scheduled) return;
    scheduled=true;
    requestAnimationFrame(()=>{
      scheduled=false;
      decorate();
    });
  }

  function boot(){
    document.documentElement.dataset.cdSidebar='v3';
    document.body?.classList.add('cd-sidebar-v3-ready');
    decorate();

    const observer=new MutationObserver(records=>{
      if(records.some(record=>record.type==='childList'||record.attributeName==='class'||record.attributeName==='aria-selected')) schedule();
    });
    observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','aria-selected']});
    window.addEventListener('cyberdeckLanguageChanged',schedule);
    window.cyberdeckSidebarRefresh=decorate;
    window.dispatchEvent(new CustomEvent('cyberdeckSidebarReady',{detail:{version:'3.0.1'}}));
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
