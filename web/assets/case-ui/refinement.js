/* Layout finishing for the shared interface. No data or service writes. */
(() => {
  'use strict';
  const de=()=>document.documentElement.lang.toLowerCase().startsWith('de');
  function uiLabel(el,en,german){if(!el)return;el.dataset.refinementEn=en;el.dataset.refinementDe=german;el.textContent=de()?german:en;}
  function labels(){
    document.querySelectorAll('[data-refinement-en]').forEach(el=>{const next=de()?el.dataset.refinementDe:el.dataset.refinementEn;if(el.textContent!==next)el.textContent=next;});
    if(document.body.dataset.page==='home'){
      const lead=document.querySelector('[data-case-copy="lead"]');
      if(lead)lead.textContent=de()?'Wissen, Orientierung und Werkzeuge für unterwegs.':'Knowledge, maps and practical tools, ready when you need them.';
    }
    if(document.body.dataset.page==='ask'){
      const lead=document.querySelector('.ask-hero .cf-lead,.cf-hero-main .cf-lead');
      if(lead)lead.textContent=de()?'Stelle eine Frage und finde Antworten in deiner Offline-Bibliothek.':'Ask a question and find answers in your offline library.';
      const question=document.getElementById('question');
      if(question)question.placeholder=de()?'Zum Beispiel: Wie bereite ich Trinkwasser auf?':'For example: How do I make water safe to drink?';
    }
  }
  function wrapStatus(el,en,german){
    if(!el||el.tagName==='DETAILS')return el;
    const box=document.createElement('details');box.className=el.className+' case-disclosure';
    const summary=document.createElement('summary');uiLabel(summary,en,german);
    const body=document.createElement('div');body.className='case-disclosure-body';
    while(el.firstChild)body.append(el.firstChild);box.append(summary,body);el.replaceWith(box);return box;
  }
  function layout(){
    if(document.body.dataset.page==='kiwix')wrapStatus(document.querySelector('.kfv-system:not(details)'),'Status','Status');
    if(document.body.dataset.page==='ask'){
      const hero=document.querySelector('.ask-hero,.cf-hero'),panels=document.querySelector('.ask-panels');
      if(hero&&!hero.querySelector('.case-ask-utilities')){
        const utilities=document.createElement('div');utilities.className='case-ask-utilities';
        const status=hero.querySelector(':scope>.case-disclosure');
        const help=panels?.querySelector(':scope>details.case-disclosure');
        if(status)utilities.append(status);if(help)utilities.append(help);if(utilities.children.length)hero.append(utilities);
      }
      const form=document.getElementById('askForm'),prompts=form?.querySelector('.quick:has([data-prompt])');
      const actions=form?.querySelector('.quick:has(#askSubmit)');
      if(prompts&&actions&&!form.querySelector('.case-ask-examples')){
        const examples=document.createElement('details');examples.className='case-more case-ask-examples';
        const summary=document.createElement('summary');uiLabel(summary,'Examples','Beispiele');
        const body=document.createElement('div');body.append(prompts);examples.append(summary,body);
        actions.classList.add('case-ask-actions');actions.append(examples);
      }
    }
  }
  function popoverEvents(){
    const selector='details.case-disclosure,details.case-more,#cf-header details.cf-apps';
    const registered=new WeakMap(),entries=new Set();
    let active=null,frame=0,serial=0;
    function close(entry,restoreFocus=false){
      if(!entry)return;
      if(entry.owner.open)entry.owner.open=false;
      entry.panel.removeAttribute('data-case-popover-open');
      entry.summary.setAttribute('aria-expanded','false');
      if(typeof entry.panel.hidePopover==='function'&&entry.panel.matches(':popover-open'))entry.panel.hidePopover();
      if(active===entry)active=null;
      if(restoreFocus)entry.summary.focus({preventScroll:true});
    }
    // Panels stay clear of the bars across the screen: the top bar (in Rugged, the status line above the side
    // rail) from above and Rugged's bottom bar on phones from below. A side rail spans neither way.
    function bars(top,width,height){
      let above=top,below=top+height;
      for(const bar of document.querySelectorAll('#cf-header,#rg-strip')){
        const r=bar.getBoundingClientRect();
        if(!r.height||r.width<width/2)continue;
        if(r.top<=top+1)above=Math.max(above,r.bottom);
        else if(r.bottom>=top+height-1)below=Math.min(below,r.top);
      }
      return {above,below};
    }
    function place(entry){
      const {owner,summary,panel}=entry;
      if(!owner.isConnected||!owner.open){close(entry);return;}
      const viewport=window.visualViewport;
      const left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0;
      const width=viewport?.width||innerWidth,height=viewport?.height||innerHeight;
      const edge=12,gap=8;
      const anchor=summary.getBoundingClientRect();
      const bar=bars(top,width,height),inBar=owner.closest('#cf-header');
      const ceiling=Math.max(top+edge,bar.above>top?bar.above+gap:top+edge);
      const floor=bar.below-edge;
      if(anchor.bottom<(inBar?top:ceiling-gap)||anchor.top>(inBar?top+height:floor)||anchor.right<left||anchor.left>left+width){close(entry);return;}
      const preferred=owner.matches('.cf-apps')?(width>=900?432:280):owner.matches('.kh-quick-panel')?440:owner.matches('.case-map-options')?280:320;
      const w=Math.min(preferred,width-edge*2);
      panel.style.setProperty('--case-popover-width',w+'px');
      const belowStart=Math.max(ceiling,anchor.bottom+gap);
      const below=Math.max(0,floor-belowStart),above=Math.max(0,anchor.top-gap-ceiling);
      panel.style.setProperty('--case-popover-height',Math.max(below,above,1)+'px');
      const natural=panel.scrollHeight+2;
      const upward=natural>below&&above>below;
      const available=upward?above:below;
      panel.style.setProperty('--case-popover-height',Math.max(1,available)+'px');
      // The native browser expands its 64px header view after detecting an open menu.
      panel.style.setProperty('--case-popover-opacity',available<46?'0':'1');
      const h=panel.getBoundingClientRect().height;
      const x=Math.min(Math.max(anchor.right-w,left+edge),left+width-edge-w);
      const y=upward?Math.max(ceiling,anchor.top-gap-h):Math.min(belowStart,floor-h);
      panel.style.setProperty('--case-popover-x',Math.round(x)+'px');
      panel.style.setProperty('--case-popover-y',Math.round(y)+'px');
      // A clamped menu can sit well to one side of the button that opened it.
      panel.style.setProperty('--case-popover-origin',Math.round(Math.max(0,Math.min(w,anchor.left+anchor.width/2-x)))+'px');
      panel.dataset.casePopoverSide=upward?'above':'below';
    }
    function open(entry){
      if(active&&active!==entry)close(active);
      active=entry;if(!entry.owner.open)entry.owner.open=true;
      entry.summary.setAttribute('aria-expanded','true');
      entry.panel.setAttribute('data-case-popover-open','');
      if(typeof entry.panel.showPopover==='function'&&!entry.panel.matches(':popover-open'))entry.panel.showPopover();
      place(entry);
    }
    function register(owner){
      if(registered.has(owner))return registered.get(owner);
      const summary=owner.querySelector(':scope>summary');
      const panel=owner.querySelector(':scope>.case-disclosure-body,:scope>.cf-apps-menu,:scope>div');
      if(!summary||!panel)return null;
      const entry={owner,summary,panel};registered.set(owner,entry);entries.add(entry);
      summary.id||='case-popover-trigger-'+(++serial);
      panel.id||='case-popover-panel-'+(++serial);
      summary.setAttribute('aria-controls',panel.id);
      summary.setAttribute('aria-expanded',String(owner.open));
      panel.setAttribute('aria-labelledby',summary.id);
      panel.setAttribute('data-case-popover-panel','');
      if(typeof panel.showPopover==='function')panel.setAttribute('popover','manual');
      entry.observer=new MutationObserver(()=>{if(owner.open)open(entry);else close(entry);});
      entry.observer.observe(owner,{attributes:true,attributeFilter:['open']});
      if(typeof ResizeObserver==='function'){entry.resizeObserver=new ResizeObserver(()=>{if(active===entry)schedule();});entry.resizeObserver.observe(panel);}
      if(owner.open)open(entry);
      return entry;
    }
    function discover(root){
      if(root.matches?.(selector))register(root);
      root.querySelectorAll?.(selector).forEach(register);
    }
    function schedule(){if(frame||!active)return;frame=requestAnimationFrame(()=>{frame=0;if(active)place(active);});}
    discover(document);
    new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1)discover(node);for(const entry of entries)if(!entry.owner.isConnected){close(entry);entry.observer.disconnect();entry.resizeObserver?.disconnect();registered.delete(entry.owner);entries.delete(entry);}}).observe(document.body,{childList:true,subtree:true});
    document.addEventListener('click',event=>{
      const summary=event.target.closest('summary');
      if(!summary||!summary.parentElement.matches(selector))return;
      const entry=register(summary.parentElement);if(!entry)return;
      event.preventDefault();
      if(entry.owner.open)close(entry);else open(entry);
    },true);
    document.addEventListener('pointerdown',event=>{if(active&&!active.owner.contains(event.target))close(active);},true);
    document.addEventListener('keydown',event=>{
      if(event.key!=='Escape'||!active||event.defaultPrevented)return;
      close(active,true);event.preventDefault();event.stopPropagation();
    },true);
    document.addEventListener('scroll',event=>{if(active&&!active.panel.contains(event.target))schedule();},true);
    addEventListener('resize',schedule);
    window.visualViewport?.addEventListener('resize',schedule);
    window.visualViewport?.addEventListener('scroll',schedule);
  }
  function boot(){layout();labels();popoverEvents();new MutationObserver(labels).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});window.addEventListener('bothyLanguageChanged',()=>queueMicrotask(labels));}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();

/* Knowledge navigation: keep topics visible on the 10-inch display.
   Only existing interface nodes move; route handlers and content stay intact. */
(() => {
  'use strict';
  function boot() {
    if (document.body.dataset.page !== 'knowledge') return;
    const navigation = document.getElementById('khNavigation');
    if (!navigation) return;
    let rememberedOpen = false;
    function compactOverview() {
      const overview = navigation.querySelector('.kh-nav-overview');
      if (!overview) return;
      let views = overview.querySelector('.case-kh-library-views');
      if (!views) {
        const links = [...overview.querySelectorAll('.kh-nav-item')]
          .filter(button => button.dataset.route !== '#/dashboard');
        if (!links.length) return;
        views = document.createElement('details');
        views.className = 'case-kh-library-views';
        const summary = document.createElement('summary');
        const group = document.createElement('div');
        links.forEach(link => group.append(link));
        views.append(summary, group);
        views.open = rememberedOpen || links.some(link => link.getAttribute('aria-current') === 'page');
        views.addEventListener('toggle', () => { rememberedOpen = views.open; });
        overview.append(views);
      }
      const summary = views.querySelector('summary');
      const label = document.documentElement.lang.toLowerCase().startsWith('de') ? 'Bibliothek' : 'Library';
      if (summary.textContent !== label) summary.textContent = label;
    }
    compactOverview();
    new MutationObserver(compactOverview).observe(navigation, {childList:true});
    new MutationObserver(compactOverview).observe(document.documentElement, {attributes:true,attributeFilter:['lang']});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
