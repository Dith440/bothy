// BOTHY_APPS_MENU_POLISH_V1_COMPONENT_LOADER
// BOTHY_OPTIMIZATION_SUITE_V1
// BOTHY_RELEASE9B3_SETTINGS_STYLE_SIDEBARS_V1
// BOTHY_RELEASE9A_PROFESSIONAL_UI_V1
// BOTHY_RELEASE9B_MOBILE_COMPANION_V1
/* BOTHY_UI_COMPONENTS_V2
   Shared non-destructive component enhancer for the complete Bothy UI. */
(function(){
  'use strict';
  if(window.__BOTHY_UI_COMPONENTS_V2__) return;
  window.__BOTHY_UI_COMPONENTS_V2__=true;

  const ROOT=document.documentElement;
  ROOT.dataset.cdUi='v2';

  // Service-rendered pages (notably /ask/) use this shared entry point too.
  // Their HTML is outside the static web root, so attach the same design here.
  function installSharedDesign(){
    if(document.querySelector('link[data-case-design-styles]'))return;
    ROOT.id='case-root';ROOT.dataset.caseDesign='1';
    const style=document.createElement('link');
    style.rel='stylesheet';style.href='/assets/case-ui/design.css?v=2c1bf734c6';
    style.dataset.caseDesignStyles='';document.head.append(style);
    if(/^\/ask(?:\/|$)/.test(location.pathname)){
      const bridge=document.createElement('script');
      bridge.src='/assets/case-ui/ask-bridge.js?v=72b0844fb9';
      bridge.async=false;document.head.append(bridge);
    }
  }

  // A synchronous head script can run before the later static link is parsed.
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installSharedDesign,{once:true});else installSharedDesign();

  function stylesheetAt(pathname){
    return [...document.querySelectorAll('link[rel=stylesheet]')].find(link=>new URL(link.href,location.href).pathname===pathname);
  }

  // BOTHY_SIDEBAR_RHYTHM_V1_LOADER
  // The pages link these files at the end of their <head>, so the first paint already has the layout. Only a
  // page that doesn't (a page served by a service) gets them here; a link that is there is never touched, because
  // changing or moving it makes the browser drop the stylesheet and lay the page out again.
  function scriptAt(pathname){
    return [...document.scripts].find(script=>script.src&&new URL(script.src,location.href).pathname===pathname);
  }
  function ensureStylesheet(head,url,data){
    const node=stylesheetAt(new URL(url,location.href).pathname);
    if(node){Object.assign(node.dataset,data);return;}
    const link=document.createElement('link');
    link.rel='stylesheet';link.href=url;Object.assign(link.dataset,data);
    head.append(link);
  }
  function ensureScript(head,url,data){
    const node=scriptAt(new URL(url,location.href).pathname);
    if(node){Object.assign(node.dataset,data);return;}
    const script=document.createElement('script');
    script.src=url;script.async=false;Object.assign(script.dataset,data);
    head.append(script);
  }
  function installUnifiedSidebarAssets(){
    const head=document.head||document.documentElement;
    const path=location.pathname||'/';
    const preserveKnowledge=path==='/knowledge'||path.startsWith('/knowledge/');
    if(preserveKnowledge){
      document.documentElement.removeAttribute('data-cd-layout-system');
      ensureStylesheet(head,'/assets/bothy-ui/sidebar-v3.css?v=ad303e9dab',{cdSidebarStyle:'v3'});
      ensureScript(head,'/assets/bothy-ui/sidebar-v3.js?v=9dd76f50b8',{cdSidebarComponents:'v3'});
      return;
    }
    document.documentElement.dataset.cdLayoutSystem='v3';
    ensureStylesheet(head,'/assets/bothy-ui/page-rhythm-v1.css?v=db56a318d4',{cdPageRhythm:'v1'});
    ensureStylesheet(head,'/assets/bothy-ui/sidebar-system-v2-1.css?v=6398e01138',{cdSidebarSystem:'v2-1'});
    ensureScript(head,'/assets/bothy-ui/sidebar-system-v2-1.js?v=efb3eca277',{cdSidebarSystem:'v2-1'});
  }
  // Loaded without defer (the Knowledge pages), this runs before the rest of <head> is parsed: wait for it.
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installUnifiedSidebarAssets,{once:true});
  else installUnifiedSidebarAssets();

const SELECTORS={
    panel:[
      '.cf-panel','.cf-card','.settings-card','.settings-log-panel','.mesh-panel','.kfv-book-card',
      '.med20-panel','.tr-hero-copy','.tr-engine','.tr-workbench','.tr-panel','.tr-pack-strip','.tr-safety-note',
      '.media-telemetry','.media-toolbar','.media-resume-section','.media-sidebar','.media-library',
      '.vault-panel','.vault-auth-card','.vault-principles-card','.notes-panel','.notes-dialog-card',
      '.ft4-dialog-card','.kb-panel','.kb-category-head','.kb-tabs','.cdref-panel','.cd-home-self-test',
      '.map-waypoint-dialog','.mesh-pref-dialog','.transfer-panel','.transfer-hero','.transfer-access-card',
      '.settings-auth-strip','.settings-pane-heading-v3','.settings-connectivity-panel-v7c'
    ].join(','),
    subpanel:[
      '.cdref-result','.cdref-source-card','.cdref-provenance','.cd-home-self-test-summary','.cd-home-test-row',
      '.map-waypoint-row','.map-waypoint-empty','.mesh-pref-card','.ft4-status-grid>div','.ft4-dialog-section',
      '.ft4-import-preview','.ft4-method-card','.ft4-method-limit','.ft4-preview-grid','.ft4-test-output',
      '.med20-modal-section','.med20-source-link','.med20-related-visual','.kb-source-card','.notes-import-choice',
      '.notes-state','.media-side-panel','.vault-step','.vault-stat-card','.transfer-hotspot-card','.transfer-qr-card',
      '.transfer-facts>div','.transfer-client-list>div'
    ].join(','),
    sidebar:'.settings-sidebar-v3,.notes-sidebar,.ft3-sidebar,.transfer-rail,.kb-sidebar,.media-sidebar,.vault-sidebar',
    toolbar:'.map-controls,.media-toolbar,.cdv-toolbar,.med20-filter-row,.med20-visual-modal-toolbar,.kfv-search-row,.kfv-filters,.notes-search-row,.tr-language-bar,.tr-action-row,.transfer-list-toolbar,.transfer-controls-row',
    badge:'.cf-badge,.settings-pill,.med20-badge,.tr-badge,.media-chip,.vault-state-badge,.vault-pill,.kb-domain-count,.cdref-badges span,.map-data-status,.mesh-count,.transfer-summary,.transfer-status-badge',
    button:'.cf-btn,.med20-button,.tr-button,.media-btn,.vault-btn,.notes-button,.ft3-button,.kb-btn,.cdv-action,.settings-lock-btn,.cdref-search button,.cdref-open,.cdref-result-foot a,.transfer-dialog-close',
    nav:'.settings-nav-v3 button,.notes-filter,.ft3-category-nav button,.transfer-tab,.kb-home-link,.kb-group-button,.kb-subnav button,.kb-domain-main,.kb-category,.media-side-item,.vault-sidebar button',
    tabs:'.med20-tabs,.kb-tabs,.transfer-tabs,.tr-category-row,.media-view-switch',
    tab:'.med20-tabs button,.kb-tabs button,.tr-category-row button,.media-view-switch button,.transfer-tab,[role="tab"]',
    state:'.med20-empty-state,.notes-empty,.ft3-empty,.tr-history-empty,.media-empty,.media-offline,.vault-empty-state,.map-waypoint-empty,.ask-source-empty,.transfer-empty',
    dialogs:'[aria-modal="true"],.med20-modal:not([hidden]),.tr-modal:not([hidden]),.media-modal-backdrop:not([hidden]),.vault-modal-backdrop:not([hidden]),.notes-dialog:not([hidden]),.ft4-dialog:not([hidden]),.kb-modal:not([hidden]),.mesh-pref-modal:not([hidden]),.transfer-dialog:not([hidden]),.settings-connectivity-dialog:not([hidden]),.cd-mobile-nav-layer:not([hidden])'
  };

  const VISIBLE_FOCUS='a[href]:not([tabindex="-1"]),button:not([disabled]):not([tabindex="-1"]),input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]),select:not([disabled]):not([tabindex="-1"]),textarea:not([disabled]):not([tabindex="-1"]),[tabindex]:not([tabindex="-1"])';

  function each(root,selector,fn){
    if(root?.matches?.(selector)) fn(root);
    root?.querySelectorAll?.(selector).forEach(fn);
  }
  function visible(el){
    if(!el||!el.isConnected||el.hidden)return false;
    const s=getComputedStyle(el);
    if(s.display==='none'||s.visibility==='hidden')return false;
    const r=el.getBoundingClientRect();
    return r.width>0&&r.height>0;
  }
  function text(el){return String(el?.textContent||'').replace(/\s+/g,' ').trim().toLowerCase();}
  function isHeaderControl(el){return Boolean(el.closest('.cf-header,#cf-header,#mesh-header'));}
  function isMapNativeControl(el){return Boolean(el.closest('.maplibregl-ctrl,.mapboxgl-ctrl'));}
  function isStructuralControl(el){
    return Boolean(el.matches('.med20-priority,.med20-cabcde-step,.med20-protocol-card,.med20-visual-card,.med20-region-link,.ft3-tool-card,.kb-domain-main,.kb-category,.media-side-item,.settings-nav-v3 button,.notes-filter,.transfer-tab,[role=\"tab\"]') || el.closest('[data-cd-ui-tabs]'));
  }

  function classifyState(el){
    const value=text(el);
    let state='';
    if(/\b(emergency|danger|critical|failed|failure|error|fehler|fehlgeschlagen|notfall)\b/.test(value)) state=/emergency|notfall|critical/.test(value)?'emergency':'failed';
    else if(/\b(warning|attention|pending|scheduled|warnung|achtung|ausstehend|geplant)\b/.test(value)) state='attention';
    else if(/\b(unavailable|nicht verfügbar|nicht verfugbar)\b/.test(value)) state='unavailable';
    else if(/\b(disabled|deaktiviert|ausgeschaltet)\b/.test(value)) state='disabled';
    else if(/\b(offline|disconnected|getrennt|stopped)\b/.test(value)) state='offline';
    else if(/\b(ready|verified|active|online|connected|completed|bereit|verifiziert|aktiv|verbunden|abgeschlossen)\b/.test(value)) state=/verified|verifiziert/.test(value)?'verified':'ready';
    if(state) el.dataset.cdState=state;
  }

  function classifyButton(el){
    if(isHeaderControl(el)||isMapNativeControl(el)||isStructuralControl(el))return;
    el.dataset.cdUiButton='1';
    const classes=el.classList;
    const explicit=el.dataset.variant||el.dataset.cdVariant||'';
    if(explicit)el.dataset.cdVariant=explicit;
    else if(classes.contains('primary')||classes.contains('med20-button-primary')||classes.contains('tr-button-primary')||classes.contains('vault-primary')||classes.contains('settings-primary')) el.dataset.cdVariant='primary';
    else if(classes.contains('danger')||classes.contains('vault-danger-outline')||classes.contains('transfer-danger')) el.dataset.cdVariant='danger';
    else if(classes.contains('warn')||classes.contains('warning')) el.dataset.cdVariant='warning';
    else if(classes.contains('subtle')||classes.contains('tr-button-quiet')||classes.contains('media-text-btn')||classes.contains('notes-text-button')||classes.contains('quiet')) el.dataset.cdVariant='quiet';
    const clone=el.cloneNode(true);
    clone.querySelectorAll('svg,img,[aria-hidden="true"],.icon,.glyph').forEach(n=>n.remove());
    if(!String(clone.textContent||'').trim()&&el.getAttribute('aria-label')) el.dataset.cdIconOnly='1';
  }

  function decorateAllButtons(root){
    each(root,SELECTORS.button,classifyButton);
    each(root,'button',el=>{if(!isHeaderControl(el)&&!isMapNativeControl(el))classifyButton(el);});
    each(root,'a[role="button"],a.button,a.btn',classifyButton);
  }

  function decorateInteractive(root){
    each(root,'a.cf-card,a.kfv-book-card,a.med20-protocol-card,button.med20-priority,.ft3-tool-card,.media-card,.kb-guide-card,.kb-source-card,.transfer-file-row',el=>el.dataset.cdUiInteractive='1');
  }

  function decorateSearch(root){
    each(root,'input[type="search"],input[inputmode="search"],input[data-cdref-input],#inboxFilter',el=>{
      el.dataset.cdUiSearch='1';
      const wrapper=el.closest('.med20-searchbox,.med20-inline-search,.vault-search-wrap,.media-search,.ft3-search,.kb-search,.cdref-search,.transfer-search,[data-cd-ui-search-shell]');
      if(wrapper)wrapper.dataset.cdUiSearchShell='1';
    });
  }

  function decorateDialogs(root){
    each(root,SELECTORS.dialogs,dialog=>{
      if(dialog.classList?.contains('cd-mobile-nav-layer')||dialog.closest?.('.cd-mobile-nav-layer'))return;
      dialog.dataset.cdUiDialogLayer='1';
      const card=dialog.querySelector('.med20-modal-card,.tr-modal-card,.media-detail,.vault-modal,.notes-dialog-card,.ft4-dialog-card,.kb-modal-card,.mesh-pref-dialog,.map-waypoint-dialog,.transfer-dialog-card,.settings-connectivity-dialog-card,[role="dialog"]')||dialog;
      card.dataset.cdUiDialog='1';
      card.setAttribute('role','dialog');
      card.setAttribute('aria-modal','true');
    });
  }

  function decorate(root){
    each(root,SELECTORS.panel,el=>el.dataset.cdUiPanel='1');
    each(root,SELECTORS.subpanel,el=>el.dataset.cdUiSubpanel='1');
    each(root,SELECTORS.sidebar,el=>el.dataset.cdUiSidebar='1');
    each(root,SELECTORS.toolbar,el=>el.dataset.cdUiToolbar='1');
    each(root,SELECTORS.badge,el=>{el.dataset.cdUiBadge='1';classifyState(el);});
    decorateAllButtons(root);
    each(root,SELECTORS.nav,el=>el.dataset.cdUiNavItem='1');
    each(root,SELECTORS.tabs,el=>el.dataset.cdUiTabs='1');
    each(root,SELECTORS.tab,el=>el.dataset.cdUiTab='1');
    each(root,SELECTORS.state,el=>el.dataset.cdUiState=el.classList.contains('media-offline')?'warning':'empty');
    each(root,'table',el=>el.dataset.cdUiTable='1');
    decorateSearch(root);
    decorateDialogs(root);
    decorateInteractive(root);

    each(root,'.med20-modal-close,.tr-modal-close,.media-close,.vault-modal-close,.notes-icon-button,.ft3-icon-button,.kb-modal-close,.map-waypoint-close,.mesh-pref-close,.cdh-close-control,.transfer-dialog-close',el=>{
      el.dataset.cdIconOnly='1';
      if(!el.getAttribute('aria-label'))el.setAttribute('aria-label',document.documentElement.lang==='de'?'Schließen':'Close');
    });

    each(root,'.settings-log,.notes-list,.ft3-tool-content,.kb-scroll,.kb-domain-list,.mesh-messages,.media-library,.tr-history,.transfer-table-wrap',el=>el.dataset.cdUiScroll='1');
  }


  const MOBILE_QUERY=window.matchMedia('(max-width: 899px)');
  let mobileNav=null;
  let mobileReturnFocus=null;
  let mobileNavigationSignature='';

  function ensureHeadLink(rel,href,extra={}){
    let link=[...document.head.querySelectorAll(`link[rel="${rel}"]`)].find(item=>item.getAttribute('href')===href);
    if(link)return link;
    link=document.createElement('link');
    link.rel=rel;link.href=href;
    Object.entries(extra).forEach(([key,value])=>link.setAttribute(key,value));
    document.head.append(link);
    return link;
  }

  function ensureMeta(name,content,attribute='name'){
    let meta=document.head.querySelector(`meta[${attribute}="${name}"]`);
    if(!meta){meta=document.createElement('meta');meta.setAttribute(attribute,name);document.head.append(meta);}
    meta.setAttribute('content',content);
    return meta;
  }

  function installMobileMetadata(){
    ensureHeadLink('manifest','/manifest.webmanifest');
    ensureHeadLink('apple-touch-icon','/assets/bothy-ui/icons/bothy-180.png',{sizes:'180x180'});
    ensureMeta('mobile-web-app-capable','yes');
    ensureMeta('apple-mobile-web-app-capable','yes');
    ensureMeta('apple-mobile-web-app-status-bar-style','black-translucent');
    ensureMeta('application-name','Bothy');
    const viewport=document.head.querySelector('meta[name="viewport"]')||ensureMeta('viewport','width=device-width,initial-scale=1');
    const values=new Set(String(viewport.content||'').split(',').map(value=>value.trim()).filter(Boolean));
    if(![...values].some(value=>value.startsWith('viewport-fit=')))values.add('viewport-fit=cover');
    viewport.content=[...values].join(',');
    const standalone=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
    ROOT.dataset.cdStandalone=standalone?'1':'0';
  }

  function routeLabel(link,de){
    if(!link)return '';
    return String(link.dataset[de?'labelDe':'labelEn']||link.textContent||'').replace(/\s+/g,' ').trim();
  }

  function makeMobileLink(source,de){
    const link=document.createElement('a');
    link.className='cd-mobile-nav-link';
    link.href=source.getAttribute('href')||'/';
    if(source.dataset.cyPath)link.dataset.cyPath=source.dataset.cyPath;
    if(source.dataset.page)link.dataset.page=source.dataset.page;
    link.textContent=routeLabel(source,de);
    if(source.matches('.active,[aria-current="page"]')||source.dataset.page===document.body?.dataset.page)link.setAttribute('aria-current','page');
    link.addEventListener('click',()=>closeMobileNavigation(false));
    return link;
  }

  function mobileStrings(){
    const de=document.documentElement.lang==='de';
    return de?{
      menu:'Navigation öffnen',close:'Navigation schließen',title:'Navigation',main:'Hauptbereiche',apps:'Apps',settings:'Einstellungen',language:'Sprache',status:'System',temperature:'Temperatur'
    }:{
      menu:'Open navigation',close:'Close navigation',title:'Navigation',main:'Main areas',apps:'Apps',settings:'Settings',language:'Language',status:'System',temperature:'Temperature'
    };
  }

  function syncMobileNavigation(){
    if(!mobileNav)return;
    const de=document.documentElement.lang==='de';
    const strings=mobileStrings();
    const currentPage=document.body?.dataset.page||'';
    const mainSources=[...document.querySelectorAll('.cf-nav>a')];
    const appSources=[...document.querySelectorAll('.cf-apps-menu>a')];
    const allSources=[...mainSources,...appSources];
    // Rebuilding the drawer triggers the document observer. Keep it stable until
    // the actual navigation changes, including language and active-page state.
    const signature=JSON.stringify([de,currentPage,mainSources.length,allSources.map(item=>[
      item.getAttribute('href'),item.dataset.cyPath,item.dataset.page,routeLabel(item,de),
      item.matches('.active,[aria-current="page"]')
    ])]);
    if(signature===mobileNavigationSignature)return;
    mobileNavigationSignature=signature;
    mobileNav.toggle.setAttribute('aria-label',strings.menu);
    mobileNav.close.setAttribute('aria-label',strings.close);
    mobileNav.title.textContent=strings.title;
    mobileNav.mainTitle.textContent=strings.main;
    mobileNav.appsTitle.textContent=strings.apps;
    mobileNav.settings.textContent=strings.settings;
    mobileNav.languageTitle.textContent=strings.language;
    mobileNav.statusTitle.textContent=strings.status;
    mobileNav.temperatureTitle.textContent=strings.temperature;
    const sourceByPage=new Map(allSources.map(item=>[item.dataset.page||'',item]));
    mobileNav.mainList.replaceChildren(...mainSources.map(item=>makeMobileLink(item,de)));
    mobileNav.appsList.replaceChildren(...appSources.map(item=>makeMobileLink(item,de)));
    const activeSource=sourceByPage.get(currentPage)||document.querySelector('.cf-nav a.active,.cf-apps-menu a.active');
    mobileNav.active.textContent=routeLabel(activeSource,de)||strings.title;
    mobileNav.languages.querySelectorAll('button[data-lang]').forEach(button=>{
      button.classList.toggle('active',button.dataset.lang===document.documentElement.lang);
      button.setAttribute('aria-pressed',button.classList.contains('active')?'true':'false');
    });
  }

  function closeMobileNavigation(restore=true){
    if(!mobileNav||mobileNav.layer.hidden)return;
    mobileNav.layer.hidden=true;
    mobileNav.toggle.setAttribute('aria-expanded','false');
    document.body?.classList.remove('cd-mobile-nav-open');
    if(restore&&mobileReturnFocus?.isConnected)mobileReturnFocus.focus({preventScroll:true});
    mobileReturnFocus=null;
  }

  function openMobileNavigation(){
    if(!mobileNav||!MOBILE_QUERY.matches)return;
    mobileReturnFocus=document.activeElement;
    syncMobileNavigation();
    mobileNav.layer.hidden=false;
    mobileNav.toggle.setAttribute('aria-expanded','true');
    document.body?.classList.add('cd-mobile-nav-open');
    requestAnimationFrame(()=>mobileNav.close.focus({preventScroll:true}));
  }

  function installMobileNavigation(){
    const header=document.querySelector('.cf-header,#cf-header,#mesh-header');
    if(!header||header.querySelector('.cd-mobile-menu-toggle'))return;

    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='cd-mobile-menu-toggle';
    toggle.setAttribute('aria-expanded','false');
    toggle.setAttribute('aria-controls','cdMobileNavigation');
    toggle.innerHTML='<span class="cd-mobile-menu-icon" aria-hidden="true"><span></span></span>';
    header.append(toggle);

    const layer=document.createElement('div');
    layer.className='cd-mobile-nav-layer';
    layer.id='cdMobileNavigation';
    layer.hidden=true;
    layer.innerHTML=`
      <div class="cd-mobile-nav-backdrop" data-cd-mobile-backdrop></div>
      <aside class="cd-mobile-nav-drawer" role="dialog" aria-modal="true" aria-labelledby="cdMobileNavTitle">
        <header class="cd-mobile-nav-head">
          <div class="cd-mobile-nav-brand"><small id="cdMobileNavTitle"></small><strong data-cd-mobile-active></strong></div>
          <button class="cd-mobile-nav-close" type="button">×</button>
        </header>
        <div class="cd-mobile-nav-scroll">
          <section class="cd-mobile-nav-section"><h2 class="cd-mobile-nav-section-title" data-cd-mobile-main-title></h2><nav class="cd-mobile-nav-list" data-cd-mobile-main></nav></section>
          <section class="cd-mobile-nav-section"><h2 class="cd-mobile-nav-section-title" data-cd-mobile-apps-title></h2><nav class="cd-mobile-nav-list" data-cd-mobile-apps></nav></section>
        </div>
        <footer class="cd-mobile-nav-foot">
          <div class="cd-mobile-nav-section-title" data-cd-mobile-language-title></div>
          <div class="cd-mobile-nav-language" role="group" aria-label="Language"><button type="button" data-lang="en">EN</button><button type="button" data-lang="de">DE</button></div>
          <a class="cd-mobile-nav-settings" href="/settings/" data-cy-path="/settings/"></a>
          <div class="cd-mobile-nav-status"><span data-cd-mobile-status-title></span><span><span data-cd-mobile-temperature-title></span> <strong data-cf-temp>--.-°C</strong></span></div>
        </footer>
      </aside>`;
    document.body.append(layer);

    mobileNav={
      toggle,layer,
      close:layer.querySelector('.cd-mobile-nav-close'),
      title:layer.querySelector('#cdMobileNavTitle'),
      active:layer.querySelector('[data-cd-mobile-active]'),
      mainTitle:layer.querySelector('[data-cd-mobile-main-title]'),
      appsTitle:layer.querySelector('[data-cd-mobile-apps-title]'),
      mainList:layer.querySelector('[data-cd-mobile-main]'),
      appsList:layer.querySelector('[data-cd-mobile-apps]'),
      languageTitle:layer.querySelector('[data-cd-mobile-language-title]'),
      languages:layer.querySelector('.cd-mobile-nav-language'),
      settings:layer.querySelector('.cd-mobile-nav-settings'),
      statusTitle:layer.querySelector('[data-cd-mobile-status-title]'),
      temperatureTitle:layer.querySelector('[data-cd-mobile-temperature-title]')
    };

    toggle.addEventListener('click',()=>mobileNav.layer.hidden?openMobileNavigation():closeMobileNavigation());
    mobileNav.close.addEventListener('click',()=>closeMobileNavigation());
    layer.querySelector('[data-cd-mobile-backdrop]').addEventListener('click',()=>closeMobileNavigation());
    mobileNav.settings.addEventListener('click',()=>closeMobileNavigation(false));
    mobileNav.languages.addEventListener('click',event=>{
      const button=event.target.closest('button[data-lang]');if(!button)return;
      document.querySelector(`.cf-lang button[data-lang="${button.dataset.lang}"]`)?.click();
      syncMobileNavigation();
    });
    MOBILE_QUERY.addEventListener?.('change',event=>{if(!event.matches)closeMobileNavigation(false);});
    window.addEventListener('pageshow',syncMobileNavigation);
    syncMobileNavigation();
  }

  function mainTarget(){
    return document.querySelector('main,[role="main"],.cf-shell,.settings-content-v3,.notes-editor,.ft3-workspace,.kb-workspace,.map-app,.cdv-app,.tr-shell,.media-shell,.vault-page-shell,.transfer-shell');
  }

  function installSkipLink(){
    if(document.querySelector('.cd-ui-skip-link'))return;
    const header=document.querySelector('.cf-header');
    const main=mainTarget();
    if(!header||!main)return;
    if(!main.id)main.id='cd-main';
    if(!main.hasAttribute('tabindex'))main.tabIndex=-1;
    if(!main.hasAttribute('role')&&!main.matches('main'))main.setAttribute('role','main');
    const link=document.createElement('a');
    link.className='cd-ui-skip-link';
    link.href='#'+main.id;
    link.textContent=document.documentElement.lang==='de'?'Zum Inhalt':'Skip to content';
    document.body.prepend(link);
  }

  function addReferenceLink(){
    const pane=document.querySelector('[data-settings-category="appearance"]');
    const actions=pane?.querySelector('.cd-custom-actions,.cd-custom-footer');
    if(!actions||actions.querySelector('.cd-ui-reference-link'))return;
    const link=document.createElement('a');
    link.className='cf-btn cd-ui-reference-link';
    link.dataset.cdVariant='quiet';
    link.href='/ui/';
    link.textContent=document.documentElement.lang==='de'?'UI-Referenz':'UI reference';
    link.title=document.documentElement.lang==='de'?'Gemeinsame Komponenten und Design-Tokens prüfen':'Review shared components and design tokens';
    actions.append(link);
    classifyButton(link);
  }

  // BOTHY_TAB_STATE_SYNC_V1_BEGIN
  function markActiveNavigation(){
    document.querySelectorAll('.cf-nav a').forEach(el=>{
      const current=el.classList.contains('active');
      if(current&&el.getAttribute('aria-current')!=='page')el.setAttribute('aria-current','page');
      else if(!current&&el.getAttribute('aria-current')==='page')el.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-cd-ui-tab]').forEach(el=>{
      const selected=el.classList.contains('active')?'true':'false';
      if(el.getAttribute('aria-selected')!==selected)el.setAttribute('aria-selected',selected);
    });
    document.querySelectorAll('[data-cd-ui-nav-item]').forEach(el=>{
      const current=el.classList.contains('active');
      if(current&&el.getAttribute('aria-current')!=='page')el.setAttribute('aria-current','page');
      else if(!current&&el.getAttribute('aria-current')==='page')el.removeAttribute('aria-current');
    });
  }
  // BOTHY_TAB_STATE_SYNC_V1_END

  function topDialog(){return [...document.querySelectorAll(SELECTORS.dialogs)].filter(visible).at(-1)||null;}
  function trapFocus(event){
    if(event.key!=='Tab')return;
    const layer=topDialog();if(!layer)return;
    const scope=layer.querySelector('[data-cd-ui-dialog]')||layer;
    const items=[...scope.querySelectorAll(VISIBLE_FOCUS)].filter(visible);
    if(!items.length){event.preventDefault();scope.tabIndex=-1;scope.focus();return;}
    const first=items[0],last=items.at(-1),active=document.activeElement;
    if(event.shiftKey&&(active===first||!scope.contains(active))){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&active===last){event.preventDefault();first.focus();}
  }

  function handleGlobalKeydown(event){
    if(event.key==='Escape'&&mobileNav&&!mobileNav.layer.hidden){
      event.preventDefault();
      closeMobileNavigation();
      return;
    }
    trapFocus(event);
  }

  function updateLanguage(){
    const de=document.documentElement.lang==='de';
    const skip=document.querySelector('.cd-ui-skip-link');if(skip)skip.textContent=de?'Zum Inhalt':'Skip to content';
    const link=document.querySelector('.cd-ui-reference-link');if(link)link.textContent=de?'UI-Referenz':'UI reference';
    syncMobileNavigation();
  }

  function boot(){
    ROOT.dataset.cdUi='v2';
    document.body?.classList.add('cd-ui-ready','cd-ui-v2-ready');
    decorate(document);
    installMobileMetadata();
    installMobileNavigation();
    installSkipLink();
    addReferenceLink();
    markActiveNavigation();
    document.addEventListener('keydown',handleGlobalKeydown,true);
    window.addEventListener('bothyLanguageChanged',updateLanguage);

    const refresh=()=>{decorate(document);installMobileMetadata();installMobileNavigation();installSkipLink();addReferenceLink();markActiveNavigation();syncMobileNavigation();};
    const observer=new MutationObserver(records=>{
      const changes=records.filter(record=>!mobileNav?.layer.contains(record.target));
      if(!changes.length)return;
      for(const record of changes)record.addedNodes.forEach(node=>{if(node.nodeType===1){decorate(node);observeActiveRoots(node);}});
      addReferenceLink();requestActiveSync();
    });
    observer.observe(document.documentElement,{subtree:true,childList:true});
    // BOTHY_OPTIMIZED_SCOPED_ACTIVE_STATE_V1_BEGIN
    let activeSyncFrame=0;
    const requestActiveSync=()=>{if(activeSyncFrame)return;activeSyncFrame=requestAnimationFrame(()=>{activeSyncFrame=0;markActiveNavigation();syncMobileNavigation();});};
    const activeRoots=new WeakSet();
    const activeObserver=new MutationObserver(requestActiveSync);
    const observeActiveRoots=root=>{
      const selectors='.cf-nav,.med20-tabs,.kb-tabs,.transfer-tabs,.settings-nav-v3,.ft3-category-nav,.media-sidebar,.vault-sidebar,[data-cd-ui-tabs]';
      const nodes=[];
      if(root?.matches?.(selectors))nodes.push(root);
      root?.querySelectorAll?.(selectors).forEach(node=>nodes.push(node));
      nodes.forEach(node=>{if(activeRoots.has(node))return;activeRoots.add(node);activeObserver.observe(node,{subtree:true,attributes:true,attributeFilter:['class','aria-selected','aria-current'],childList:true});});
    };
    observeActiveRoots(document);
    document.addEventListener('click',event=>{if(event.target.closest?.(SELECTORS.tab+','+SELECTORS.nav))requestActiveSync();},true);
    window.addEventListener('hashchange',requestActiveSync);
    window.addEventListener('bothyTabChanged',requestActiveSync);
    window.addEventListener('bothyNavigationChanged',requestActiveSync);
    // BOTHY_OPTIMIZED_SCOPED_ACTIVE_STATE_V1_END
    window.addEventListener('bothyStatus',()=>requestAnimationFrame(refresh));
    window.bothyUiRefresh=refresh;
    window.dispatchEvent(new CustomEvent('bothyUiReady',{detail:{version:'3.0.0'}}));
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
/* BOTHY_GAMING_HUB_V1_LOADER_BEGIN */
(()=>{
  if(window.__bothyGamingNavLoaderV1)return;
  window.__bothyGamingNavLoaderV1=true;
  const load=()=>{
    if(document.querySelector('script[data-bothy-gaming-nav="v1"]'))return;
    const script=document.createElement('script');
    script.src='/gaming/assets/gaming-nav-v1.js?v=4fb67c891f';
    script.dataset.bothyGamingNav='v1';
    script.defer=true;
    (document.head||document.documentElement).append(script);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});else load();
})();
/* BOTHY_GAMING_HUB_V1_LOADER_END */

/* BOTHY_MAINTAINABILITY_FOUNDATION_V1_LOADER */
(() => {
  const load = (tag, attrs) => {
    const key = attrs.src || attrs.href;
    if (!key || document.querySelector(`[src="${key}"],[href="${key}"]`)) return;
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k,v]) => node.setAttribute(k,v));
    document.head.appendChild(node);
  };
  load('script', {src:'/assets/bothy-core/api-client-v1.js?v=17eb136fbd', defer:'defer', 'data-cd-api-client':'v1'});
  load('script', {src:'/assets/bothy-core/maintainability-link-v1.js?v=ff6977d897', defer:'defer', 'data-cd-maintainability-link':'v1'});
})();

/* BOTHY_ASK_UPS_WIDGET_BRIDGE_V1_1_0_START */
(function(){
  'use strict';
  if(window.__BOTHY_ASK_UPS_WIDGET_BRIDGE_V1_1_0__) return;
  window.__BOTHY_ASK_UPS_WIDGET_BRIDGE_V1_1_0__=true;

  const CSS_URL='/assets/bothy-ups-v3/widget.css?v=34fe440ecb';
  const JS_URL='/assets/bothy-ups-v3/widget.js?v=583018d75f';

  function isAskPage(){
    const path=(location.pathname||'').replace(/\/+$/,'')||'/';
    return path==='/ask' || !!(document.body && document.body.dataset.page==='ask');
  }

  function reserveSlot(){
    const header=document.getElementById('cf-header')||document.querySelector('header.cf-header');
    if(!header) return;
    if(header.querySelector('[data-cd-ups-v3-slot]') || document.getElementById('cd-ups-v3-button')) return;
    const slot=document.createElement('span');
    slot.className='cd-ups-v3-slot';
    slot.dataset.cdUpsV3Slot='';
    slot.setAttribute('aria-hidden','true');
    const temperature=header.querySelector('.cf-status');
    if(temperature) header.insertBefore(slot,temperature); else header.appendChild(slot);
  }

  function ensureStyle(){
    let link=document.querySelector('link[data-bothy-ups-widget-v3-css]');
    if(link) return link;
    link=document.createElement('link');
    link.rel='stylesheet';
    link.href=CSS_URL;
    link.dataset.bothyUpsWidgetV3Css='3.3.0';
    (document.head||document.documentElement).appendChild(link);
    return link;
  }

  function ensureScript(){
    if(document.querySelector('script[data-bothy-ups-widget-v3]')) return;
    const script=document.createElement('script');
    script.src=JS_URL;
    script.async=false;
    script.dataset.bothyUpsWidgetV3='3.3.0';
    (document.body||document.head||document.documentElement).appendChild(script);
  }

  function install(){
    if(!isAskPage()) return;
    reserveSlot();
    const link=ensureStyle();
    let started=false;
    const start=function(){
      if(started) return;
      started=true;
      ensureScript();
    };
    if(link.sheet) start();
    else {
      link.addEventListener('load',start,{once:true});
      link.addEventListener('error',start,{once:true});
      setTimeout(start,800);
    }
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',install,{once:true});
  else install();
})();
/* BOTHY_ASK_UPS_WIDGET_BRIDGE_V1_1_0_END */

/* BOTHY_WEBBROWSER_APPS_BRIDGE_V2_0_0_START */
(() => {
  'use strict';
  if (window.__BOTHY_WEBBROWSER_APPS_BRIDGE_V2_0_0__) return;
  window.__BOTHY_WEBBROWSER_APPS_BRIDGE_V2_0_0__ = true;
  const ensure = () => {
    const lang = String(localStorage.getItem('bothy.lang') || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
    document.querySelectorAll('.cf-apps-menu').forEach(menu => {
      menu.querySelectorAll('[data-page="webbrowser"]').forEach((node, index) => { if (index) node.remove(); });
      let link = menu.querySelector('[data-page="webbrowser"]');
      if (!link) {
        link = document.createElement('a');
        link.dataset.cdIcon = 'open';
        link.dataset.cyPath = '/webbrowser/';
        link.dataset.labelDe = 'Webbrowser';
        link.dataset.labelEn = 'Web Browser';
        link.dataset.page = 'webbrowser';
        link.href = new URL('/webbrowser/', location.origin).href;
        link.setAttribute('role', 'menuitem');
        const label = document.createElement('span');
        label.dataset.cdMenuLabel = '';
        link.append(label);
        menu.append(link);
      }
      const label = link.querySelector('[data-cd-menu-label]');
      if (label) label.textContent = lang === 'de' ? 'Webbrowser' : 'Web Browser';
      link.classList.toggle('active', location.pathname.startsWith('/webbrowser'));
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensure, { once: true });
  else ensure();
  window.addEventListener('bothyLanguageChanged', ensure);
})();
/* BOTHY_WEBBROWSER_APPS_BRIDGE_V2_0_0_END */
