/* BOTHY_MEDICAL_NAVIGATION_RECOVERY_V1_0_1
   Adaptive Medical section navigation recovery.
   Supports data attributes, ARIA controls, panel IDs, current data-ui labels,
   and the stable five-button/five-panel ordering used by the Medical dashboard. */
(function(){
  'use strict';
  if(window.__BOTHY_MEDICAL_NAVIGATION_RECOVERY_V1_0_1__) return;
  window.__BOTHY_MEDICAL_NAVIGATION_RECOVERY_V1_0_1__=true;

  const ORDER=['dashboard','body','protocols','visuals','library','medication'];  // BOTHY_MEDICAL_MEDICATIONS_V1: sixth tab
  const ALIASES=new Map([
    ['dashboard','dashboard'],['home','dashboard'],['overview','dashboard'],
    ['body','body'],['bodymap','body'],['body-map','body'],['körperkarte','body'],['koerperkarte','body'],
    ['protocol','protocols'],['protocols','protocols'],['protokoll','protocols'],['protokolle','protocols'],
    ['visual','visuals'],['visuals','visuals'],['graphic','visuals'],['graphics','visuals'],['grafik','visuals'],['grafiken','visuals'],
    ['library','library'],['bibliothek','library'],['documents','library'],['document','library'],
    ['medication','medication'],['medications','medication'],['medikamente','medication'],['medikament','medication'],['medicines','medication']
  ]);

  function clean(value){
    return String(value||'').trim().toLowerCase()
      .normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
      .replace(/^panel[-_:]/,'').replace(/^medical[-_:]/,'')
      .replace(/^tab[-_:]/,'').replace(/[^a-z0-9äöüß-]+/g,'-')
      .replace(/^-+|-+$/g,'');
  }
  function canonical(value){
    const key=clean(value);
    if(ALIASES.has(key)) return ALIASES.get(key);
    for(const [alias,name] of ALIASES){
      if(key===alias || key.includes(alias)) return name;
    }
    return '';
  }
  function descendantUi(node){
    const value=node.querySelector?.('[data-ui]')?.getAttribute('data-ui')||'';
    return value.replace(/^tab/i,'');
  }
  function tabName(tab,index){
    const candidates=[
      tab.dataset?.tab,tab.dataset?.section,tab.dataset?.medicalTab,
      tab.dataset?.targetPanel,tab.getAttribute('aria-controls'),tab.id,
      descendantUi(tab),tab.textContent
    ];
    for(const value of candidates){ const name=canonical(value); if(name) return name; }
    return ORDER[index]||'';
  }
  function panelName(panel,index){
    const candidates=[
      panel.dataset?.panel,panel.dataset?.section,panel.dataset?.medicalPanel,
      panel.id,panel.getAttribute('aria-labelledby')
    ];
    for(const value of candidates){ const name=canonical(value); if(name) return name; }
    return ORDER[index]||'';
  }

  function boot(){
    const app=document.getElementById('medicalApp')||document.querySelector('.med20-page main')||document;
    const candidates=[...app.querySelectorAll('.med20-tabs,[data-medical-tabs],[role="tablist"]')];
    const tablist=candidates.find(node=>node.querySelectorAll('button,[role="tab"]').length>=ORDER.length)
      || [...app.querySelectorAll('nav')].find(node=>node.querySelectorAll('button').length>=ORDER.length);
    if(!tablist) return;

    let tabs=[...tablist.querySelectorAll('button,[role="tab"]')].slice(0,ORDER.length);
    if(tabs.length<ORDER.length) return;

    const panelCandidates=[...app.querySelectorAll('.med20-panel,[role="tabpanel"],section[id^="panel-"]')];
    const panelMap=new Map();
    panelCandidates.forEach((panel,index)=>{
      const name=panelName(panel,index);
      if(name && !panelMap.has(name)) panelMap.set(name,panel);
    });
    // Stable ID lookup is authoritative when a page has unrelated med20 panels.
    ORDER.forEach(name=>{
      const byId=app.querySelector(`#panel-${name}`);
      if(byId) panelMap.set(name,byId);
    });
    if(ORDER.some(name=>!panelMap.has(name))) return;

    const tabMap=new Map();
    tabs.forEach((tab,index)=>{
      const name=tabName(tab,index);
      if(name && !tabMap.has(name)) tabMap.set(name,tab);
    });
    // Fall back to the established visual order only for names that are absent.
    ORDER.forEach((name,index)=>{ if(!tabMap.has(name) && tabs[index]) tabMap.set(name,tabs[index]); });
    if(ORDER.some(name=>!tabMap.has(name))) return;

    tabs=ORDER.map(name=>tabMap.get(name));
    const panels=ORDER.map(name=>panelMap.get(name));
    let activeName='';
    let syncing=false;
    let observerQueued=false;

    tablist.setAttribute('role','tablist');
    ORDER.forEach((name,index)=>{
      const tab=tabMap.get(name); const panel=panelMap.get(name);
      tab.dataset.medicalNavName=name;
      panel.dataset.medicalPanelName=name;
      tab.setAttribute('role','tab');
      if(!tab.id) tab.id=`medical-tab-${name}`;
      if(!panel.id) panel.id=`panel-${name}`;
      tab.setAttribute('aria-controls',panel.id);
      panel.setAttribute('role','tabpanel');
      panel.setAttribute('aria-labelledby',tab.id);
      if(!tab.hasAttribute('type') && tab.tagName==='BUTTON') tab.type='button';
      tab.dataset.medicalNavIndex=String(index);
    });

    function activate(name,options={}){
      if(!tabMap.has(name)||!panelMap.has(name)) return false;
      syncing=true;
      activeName=name;
      ORDER.forEach(itemName=>{
        const tab=tabMap.get(itemName); const panel=panelMap.get(itemName);
        const selected=itemName===name;
        tab.classList.toggle('active',selected);
        tab.setAttribute('aria-selected',selected?'true':'false');
        tab.tabIndex=selected?0:-1;
        panel.classList.toggle('active',selected);
        panel.hidden=!selected;
        panel.setAttribute('aria-hidden',selected?'false':'true');
      });
      tablist.dataset.activeMedicalTab=name;
      if(options.focus) tabMap.get(name).focus({preventScroll:true});
      if(name==='body'){
        requestAnimationFrame(()=>{
          window.dispatchEvent(new Event('resize'));
          document.getElementById('bodyFrame')?.dispatchEvent(new CustomEvent('bothyMedicalBodyShown'));
        });
      }
      window.dispatchEvent(new CustomEvent('bothyMedicalTabChanged',{detail:{tab:name}}));
      queueMicrotask(()=>{ syncing=false; });
      return true;
    }

    function initialName(){
      for(const name of ORDER){
        const tab=tabMap.get(name); const panel=panelMap.get(name);
        if(tab.classList.contains('active')||tab.getAttribute('aria-selected')==='true') return name;
        if(panel.classList.contains('active')&&!panel.hidden) return name;
      }
      return 'dashboard';
    }

    function targetName(control){
      const candidates=[
        control.dataset?.switchTab,control.dataset?.medicalSwitch,
        control.dataset?.sectionTarget,control.getAttribute('aria-controls'),
        control.getAttribute('href'),control.id,control.textContent
      ];
      for(const value of candidates){ const name=canonical(value); if(name) return name; }
      return '';
    }

    tablist.addEventListener('click',event=>{
      const tab=event.target.closest('[data-medical-nav-name]');
      if(!tab||!tablist.contains(tab)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      activate(tab.dataset.medicalNavName);
    },true);

    tablist.addEventListener('keydown',event=>{
      const current=event.target.closest('[data-medical-nav-name]');
      if(!current||!tablist.contains(current)) return;
      const index=Number(current.dataset.medicalNavIndex||0);
      let next=-1;
      if(event.key==='ArrowRight'||event.key==='ArrowDown') next=(index+1)%ORDER.length;
      else if(event.key==='ArrowLeft'||event.key==='ArrowUp') next=(index-1+ORDER.length)%ORDER.length;
      else if(event.key==='Home') next=0;
      else if(event.key==='End') next=ORDER.length-1;
      else if(event.key==='Enter'||event.key===' '){
        event.preventDefault(); event.stopImmediatePropagation(); activate(current.dataset.medicalNavName); return;
      }
      if(next<0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      activate(ORDER[next],{focus:true});
    },true);

    document.addEventListener('click',event=>{
      const control=event.target.closest('[data-switch-tab],[data-medical-switch],[data-section-target],a[href^="#panel-"]');
      if(!control) return;
      const name=targetName(control);
      if(!tabMap.has(name)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      activate(name);
    },true);

    const observer=new MutationObserver(records=>{
      if(syncing||observerQueued) return;
      if(!records.some(record=>record.type==='attributes')) return;
      observerQueued=true;
      requestAnimationFrame(()=>{
        observerQueued=false;
        if(syncing) return;
        for(const name of ORDER){
          const tab=tabMap.get(name); const panel=panelMap.get(name);
          if(tab.classList.contains('active')||tab.getAttribute('aria-selected')==='true'||(panel.classList.contains('active')&&!panel.hidden)){
            if(name!==activeName) activate(name);
            return;
          }
        }
        activate(activeName||'dashboard');
      });
    });
    ORDER.forEach(name=>{
      observer.observe(tabMap.get(name),{attributes:true,attributeFilter:['class','aria-selected']});
      observer.observe(panelMap.get(name),{attributes:true,attributeFilter:['class','hidden','aria-hidden']});
    });

    activate(initialName());
    window.addEventListener('pageshow',()=>activate(activeName||initialName()));
    window.bothyMedicalActivateTab=name=>activate(canonical(name));
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
