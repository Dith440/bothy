// CYBERDECK_KNOWLEDGE_EDITOR_V1
(function(){
  'use strict';
  if(window.__CYBERDECK_KNOWLEDGE_EDITOR_V1__)return;
  window.__CYBERDECK_KNOWLEDGE_EDITOR_V1__=true;

  const config=window.KNOWLEDGE_EDITOR_CONFIG||{};
  const apiBase=String(config.apiBase||'').replace(/\/$/,'');
  const maxImageBytes=Number(config.maxImageBytes)||20*1024*1024;
  const toggle=document.getElementById('khEditToggle');
  const content=document.getElementById('khContent');
  if(!toggle||!content||!apiBase)return;

  const translations={
    en:{
      toggle:'Edit mode',offline:'Editor service offline',online:'Editor service online',editing:'Edit mode',editingHint:'Click text or drop an image. Changes save automatically.',done:'Done',manage:'Manage edits',backup:'Backup',resetPage:'Reset page',editText:'Edit article text',field:'Field',language:'Language',english:'English',german:'German',cancel:'Cancel',save:'Save',restore:'Restore original',replaceImage:'Drop image or click to replace',addImage:'Drop image or click to add',fit:'Fit whole image',fill:'Fill image box',removeImage:'Restore original image',saving:'Saving…',saved:'Saved',uploading:'Uploading image…',uploaded:'Image saved',invalidImage:'Use a PNG, JPEG, WebP, or GIF image.',tooLarge:'The image is too large.',serviceError:'The editor service could not be reached.',confirmReset:'Remove all custom text and images from this page?',pageReset:'Page edits removed',noPage:'Open a guide, category, section, or track entry to edit it.',currentPage:'Current page',textEdits:'Text edits',imageEdits:'Image edits',storage:'Persistent storage',exportHint:'Download a complete backup of custom text and images before major changes.',customImage:'Custom field image',titleField:'Title',summaryField:'Summary',bodyField:'Text',imageField:'Image',close:'Close',reset:'Reset',original:'Original content',edited:'Custom content',notEditable:'This page has no editable fields yet.',uploadFailed:'Image upload failed.',saveFailed:'Text could not be saved.',removeFailed:'The override could not be removed.',manageTitle:'Knowledge editor',manageLead:'Your changes live outside the website and survive interface updates and rollbacks.',downloadBackup:'Download backup',resetCurrent:'Reset current page',serviceStatus:'Service',connected:'Connected',disconnected:'Disconnected',editCurrentLanguage:'You are editing the currently selected interface language.',ctrlEnter:'Ctrl+Enter saves.',imagePrepared:'Large photographs are resized in the browser before upload.',confirmRestoreImage:'Restore the original image for this slot?'
    },
    de:{
      toggle:'Bearbeitungsmodus',offline:'Editor-Dienst offline',online:'Editor-Dienst online',editing:'Bearbeitungsmodus',editingHint:'Text anklicken oder ein Bild ablegen. Änderungen werden sofort gespeichert.',done:'Fertig',manage:'Änderungen verwalten',backup:'Sicherung',resetPage:'Seite zurücksetzen',editText:'Artikeltext bearbeiten',field:'Feld',language:'Sprache',english:'Englisch',german:'Deutsch',cancel:'Abbrechen',save:'Speichern',restore:'Original wiederherstellen',replaceImage:'Bild ablegen oder zum Ersetzen klicken',addImage:'Bild ablegen oder zum Hinzufügen klicken',fit:'Ganzes Bild einpassen',fill:'Bildfeld ausfüllen',removeImage:'Originalbild wiederherstellen',saving:'Speichern…',saved:'Gespeichert',uploading:'Bild wird hochgeladen…',uploaded:'Bild gespeichert',invalidImage:'PNG-, JPEG-, WebP- oder GIF-Bild verwenden.',tooLarge:'Das Bild ist zu groß.',serviceError:'Der Editor-Dienst ist nicht erreichbar.',confirmReset:'Alle eigenen Texte und Bilder dieser Seite entfernen?',pageReset:'Seitenänderungen entfernt',noPage:'Öffne eine Anleitung, Kategorie, einen Bereich oder Spureneintrag zum Bearbeiten.',currentPage:'Aktuelle Seite',textEdits:'Textänderungen',imageEdits:'Bildänderungen',storage:'Dauerhafte Speicherung',exportHint:'Vor größeren Änderungen eine vollständige Sicherung der eigenen Texte und Bilder herunterladen.',customImage:'Eigenes Feldbild',titleField:'Titel',summaryField:'Zusammenfassung',bodyField:'Text',imageField:'Bild',close:'Schließen',reset:'Zurücksetzen',original:'Originalinhalt',edited:'Eigener Inhalt',notEditable:'Diese Seite enthält noch keine bearbeitbaren Felder.',uploadFailed:'Bild-Upload fehlgeschlagen.',saveFailed:'Text konnte nicht gespeichert werden.',removeFailed:'Die Änderung konnte nicht entfernt werden.',manageTitle:'Wissens-Editor',manageLead:'Eigene Änderungen liegen außerhalb der Website und überstehen Updates und Rollbacks.',downloadBackup:'Sicherung herunterladen',resetCurrent:'Aktuelle Seite zurücksetzen',serviceStatus:'Dienst',connected:'Verbunden',disconnected:'Getrennt',editCurrentLanguage:'Bearbeitet wird die aktuell ausgewählte Oberflächensprache.',ctrlEnter:'Strg+Enter speichert.',imagePrepared:'Große Fotos werden vor dem Upload im Browser verkleinert.',confirmRestoreImage:'Originalbild für dieses Feld wiederherstellen?'
    }
  };

  let state={schemaVersion:1,text:{},images:{}};
  let online=false;
  let editMode=false;
  let busy=false;
  let decorateTimer=0;
  let toastTimer=0;
  let activeText=null;
  let activeImageTarget=null;
  let lastFocused=null;

  const svgPaths={
    edit:'<path d="M4 20h4l11-11a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m5 17 4-4 3 3 2-2 5 5"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    save:'<path d="M5 4h12l2 2v14H5z"/><path d="M8 4v6h8V4M8 20v-6h8v6"/>',
    reset:'<path d="M4 11a8 8 0 1 0 2-5M4 4v7h7"/>',
    download:'<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
    fit:'<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
    fill:'<path d="M4 4h16v16H4zM8 4v16M16 4v16M4 8h16M4 16h16"/>',
    trash:'<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/>',
    manage:'<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    warning:'<path d="M12 3 2 21h20zM12 9v5M12 18h.01"/>'
  };
  function svg(name){return `<svg viewBox="0 0 24 24" aria-hidden="true">${svgPaths[name]||svgPaths.edit}</svg>`;}
  function lang(){try{return String(localStorage.getItem('cyberdeck.lang')||document.documentElement.lang||'en').toLowerCase().startsWith('de')?'de':'en';}catch(_){return'en';}}
  function tr(key){return translations[lang()]?.[key]||translations.en[key]||key;}
  function api(path){return apiBase+path;}
  function esc(value){return String(value??'').replace(/[&<>'"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));}
  function safeState(value){
    if(!value||typeof value!=='object')return{schemaVersion:1,text:{},images:{}};
    if(!value.text||typeof value.text!=='object')value.text={};
    if(!value.images||typeof value.images!=='object')value.images={};
    return value;
  }
  function parseRoute(hash=location.hash){
    const parts=(hash||'#/dashboard').replace(/^#\/?/,'').split('/').filter(Boolean);
    if(parts[0]==='guide'&&parts[1]&&parts[2])return{type:'guide',categoryId:parts[1],id:parts[2]};
    if(parts[0]==='species'&&parts[1]&&parts[2])return{type:'species',categoryId:parts[1],id:parts[2]};
    if(parts[0]==='section'&&parts[1]&&parts[2])return{type:'section',categoryId:parts[1],id:parts[2]};
    if(parts[0]==='category'&&parts[1])return{type:'category',categoryId:parts[1],tab:parts[2]||'overview'};
    if(parts[0]==='dashboard')return{type:'dashboard'};
    return{type:parts[0]||'dashboard'};
  }
  function entityForRoute(route=parseRoute()){
    if(route.type==='guide')return`guide:${route.categoryId}/${route.id}`;
    if(route.type==='species')return`species:${route.categoryId}/${route.id}`;
    if(route.type==='section')return`section:${route.categoryId}/${route.id}`;
    if(route.type==='category')return`category:${route.categoryId}`;
    return'';
  }
  function pageLabel(){return document.getElementById('khContextTitle')?.textContent?.trim()||tr('currentPage');}
  function getText(entity,field,language=lang()){return state.text?.[entity]?.[field]?.[language];}
  function getImage(entity,field){return state.images?.[entity]?.[field];}
  function hasOwn(obj,key){return Object.prototype.hasOwnProperty.call(obj||{},key);}
  function imageUrl(record){return record?.url?api(record.url)+(record.updated?`?v=${encodeURIComponent(record.updated)}`:''):'';}
  function queryCategory(categoryId){return window.KNOWLEDGE_HUB_STRUCTURE?.categories?.find?.(item=>item.id===categoryId)||null;}

  async function requestJson(path,options={}){
    const response=await fetch(api(path),{cache:'no-store',mode:'cors',...options,headers:{Accept:'application/json',...(options.headers||{})}});
    let payload=null;
    try{payload=await response.json();}catch(_){payload=null;}
    if(!response.ok||payload?.ok===false)throw new Error(payload?.error||`${response.status} ${response.statusText}`);
    return payload;
  }
  async function checkService(load=true){
    try{
      const health=await requestJson('/api/health');
      online=health?.ok===true;
      if(online&&load){const payload=await requestJson('/api/state');state=safeState(payload);}
    }catch(_){online=false;}
    updateToggle();
    if(!online&&editMode)setEditMode(false);
    queueDecorate();
    return online;
  }
  function updateToggle(){
    toggle.classList.toggle('is-online',online);
    toggle.classList.toggle('is-offline',!online);
    toggle.setAttribute('aria-pressed',editMode?'true':'false');
    toggle.setAttribute('aria-disabled',online?'false':'true');
    toggle.title=online?tr('toggle'):tr('offline');
    toggle.setAttribute('aria-label',toggle.title);
  }

  function toastMessage(message,error=false){
    const node=ensureToast();
    window.clearTimeout(toastTimer);
    node.textContent=message;
    node.classList.toggle('is-error',Boolean(error));
    node.hidden=false;
    toastTimer=window.setTimeout(()=>{node.hidden=true;},3600);
  }
  function ensureToast(){
    let node=document.getElementById('khEditorToast');
    if(!node){node=document.createElement('div');node.id='khEditorToast';node.className='kh-editor-toast';node.setAttribute('role','status');node.setAttribute('aria-live','polite');node.hidden=true;document.body.appendChild(node);}
    return node;
  }

  function setEditMode(next){
    if(next&&!online){checkService(true).then(ok=>{if(ok)setEditMode(true);else toastMessage(tr('serviceError'),true);});return;}
    editMode=Boolean(next);
    document.documentElement.classList.toggle('kh-edit-mode',editMode);
    updateToggle();
    ensureBar().hidden=!editMode;
    queueDecorate();
  }

  function ensureBar(){
    let bar=document.getElementById('khEditorBar');
    if(bar)return bar;
    bar=document.createElement('div');
    bar.id='khEditorBar';
    bar.className='kh-editor-bar';
    bar.hidden=true;
    bar.innerHTML=`
      <div class="kh-editor-bar-status"><span></span><div><strong data-khe-bar-title></strong><small data-khe-bar-copy></small></div></div>
      <a class="kh-editor-backup" data-khe-backup href="${esc(api('/api/export-bundle'))}" target="_blank" rel="noopener" title="${esc(tr('downloadBackup'))}">${svg('download')}<span>${esc(tr('backup'))}</span></a>
      <button class="kh-editor-manage" data-khe-manage type="button" title="${esc(tr('manage'))}">${svg('manage')}<span>${esc(tr('manage'))}</span></button>
      <button class="kh-editor-reset is-danger" data-khe-reset-page type="button">${svg('reset')}<span>${esc(tr('resetPage'))}</span></button>
      <button data-khe-done type="button">${svg('check')}<span>${esc(tr('done'))}</span></button>`;
    document.body.appendChild(bar);
    bar.querySelector('[data-khe-done]').addEventListener('click',()=>setEditMode(false));
    bar.querySelector('[data-khe-manage]').addEventListener('click',openManageDialog);
    bar.querySelector('[data-khe-reset-page]').addEventListener('click',resetCurrentEntity);
    return bar;
  }
  function updateBar(){
    const bar=ensureBar();
    if(!editMode){bar.hidden=true;return;}
    bar.hidden=false;
    const entity=entityForRoute();
    const counts=countEntity(entity);
    bar.querySelector('[data-khe-bar-title]').textContent=tr('editing');
    bar.querySelector('[data-khe-bar-copy]').textContent=entity?`${pageLabel()} · ${counts.text} ${tr('textEdits').toLowerCase()} · ${counts.images} ${tr('imageEdits').toLowerCase()}`:tr('noPage');
    const reset=bar.querySelector('[data-khe-reset-page]');
    reset.disabled=!entity||!(counts.text+counts.images);
  }
  function countEntity(entity){
    if(!entity)return{text:0,images:0};
    let text=0;
    for(const field of Object.values(state.text?.[entity]||{}))if(field&&typeof field==='object')text+=Object.keys(field).length;
    const images=Object.keys(state.images?.[entity]||{}).length;
    return{text,images};
  }

  function cleanupDecorations(){
    content.querySelectorAll('.kh-editor-field-button').forEach(node=>node.remove());
    content.querySelectorAll('.kh-editor-image-overlay,.kh-editor-image-tools,.kh-editor-upload-progress').forEach(node=>node.remove());
    content.querySelectorAll('.kh-editor-editable').forEach(node=>node.classList.remove('kh-editor-editable','kh-editor-overridden'));
    content.querySelectorAll('.kh-editor-image-stage').forEach(node=>node.classList.remove('kh-editor-dragging'));
  }
  function queueDecorate(){window.clearTimeout(decorateTimer);decorateTimer=window.setTimeout(decorate,28);}

  function registerText(el,entity,field,options={}){
    if(!el)return;
    if(!hasOwn(el.dataset,'kheBase'))el.dataset.kheBase=el.textContent?.trim()||'';
    const base=el.dataset.kheBase||'';
    const override=getText(entity,field);
    el.textContent=override!==undefined?override:base;
    el.dataset.kheEntity=entity;
    el.dataset.kheField=field;
    if(override!==undefined)el.classList.add('kh-editor-overridden');else el.classList.remove('kh-editor-overridden');
    if(!editMode)return;
    el.classList.add('kh-editor-editable');
    const button=document.createElement('button');
    button.type='button';
    button.className='kh-editor-field-button';
    button.setAttribute('aria-label',tr('editText'));
    button.title=tr('editText');
    button.innerHTML=svg('edit');
    button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();openTextDialog({entity,field,element:el,base,label:options.label||field,multiline:options.multiline!==false});});
    el.appendChild(button);
  }
  function registerOutcome(el,entity,field){
    if(!el)return;
    const strong=el.querySelector('strong');
    if(!strong)return;
    let span=el.querySelector('[data-khe-outcome-value]');
    if(!span){
      const base=Array.from(el.childNodes).filter(node=>node!==strong).map(node=>node.textContent||'').join('').trim();
      while(strong.nextSibling)strong.nextSibling.remove();
      el.appendChild(document.createTextNode(' '));
      span=document.createElement('span');
      span.dataset.kheOutcomeValue='1';
      span.dataset.kheBase=base;
      el.appendChild(span);
    }
    registerText(span,entity,field,{label:tr('bodyField'),multiline:true});
  }
  function registerIndexed(nodes,entity,prefix,options={}){Array.from(nodes||[]).forEach((node,index)=>registerText(node,entity,`${prefix}.${index}`,options));}

  function ensureImageStage(container,img){
    let stage=container.querySelector(':scope > .kh-editor-image-stage');
    if(!stage){
      stage=document.createElement('div');
      stage.className='kh-editor-image-stage';
      if(img){container.insertBefore(stage,img);stage.appendChild(img);}else container.prepend(stage);
    }
    if(img&&!stage.contains(img))stage.prepend(img);
    return stage;
  }
  function applyImageOnly(img,entity,field){
    if(!img)return;
    if(!img.dataset.kheOriginalSrc)img.dataset.kheOriginalSrc=img.getAttribute('src')||'';
    const record=getImage(entity,field);
    img.src=record?imageUrl(record):img.dataset.kheOriginalSrc;
    img.style.objectFit=record?.fit==='cover'?'cover':'';
  }
  function registerImage(container,img,entity,field,options={}){
    if(!container)return;
    if(img&&!img.dataset.kheOriginalSrc)img.dataset.kheOriginalSrc=img.getAttribute('src')||'';
    const record=getImage(entity,field);
    if(img){img.src=record?imageUrl(record):img.dataset.kheOriginalSrc;}
    const stage=ensureImageStage(container,img);
    stage.classList.toggle('is-cover',record?.fit==='cover');
    stage.classList.toggle('is-contain',record?.fit!=='cover');
    stage.__kheTarget={container,img,entity,field,options};
    bindDropStage(stage);
    if(!editMode)return;
    const overlay=document.createElement('button');
    overlay.type='button';
    overlay.className='kh-editor-image-overlay';
    overlay.innerHTML=`${svg('image')}<span>${esc(img||record?tr('replaceImage'):tr('addImage'))}</span>`;
    overlay.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();chooseImage(stage.__kheTarget);});
    stage.appendChild(overlay);
    if(record){
      const tools=document.createElement('div');
      tools.className='kh-editor-image-tools';
      const nextFit=record.fit==='cover'?'contain':'cover';
      tools.innerHTML=`<button type="button" data-khe-fit title="${esc(nextFit==='cover'?tr('fill'):tr('fit'))}">${svg(nextFit==='cover'?'fill':'fit')}</button><button type="button" class="is-danger" data-khe-restore title="${esc(tr('removeImage'))}">${svg('reset')}</button>`;
      tools.querySelector('[data-khe-fit]').addEventListener('click',event=>{event.preventDefault();event.stopPropagation();updateImageFit(entity,field,nextFit);});
      tools.querySelector('[data-khe-restore]').addEventListener('click',event=>{event.preventDefault();event.stopPropagation();restoreImage(entity,field);});
      stage.appendChild(tools);
    }
  }
  function bindDropStage(stage){
    if(stage.dataset.kheDropBound)return;
    stage.dataset.kheDropBound='1';
    ['dragenter','dragover'].forEach(type=>stage.addEventListener(type,event=>{if(!editMode)return;event.preventDefault();event.dataTransfer.dropEffect='copy';stage.classList.add('kh-editor-dragging');}));
    ['dragleave','dragend'].forEach(type=>stage.addEventListener(type,()=>stage.classList.remove('kh-editor-dragging')));
    stage.addEventListener('drop',event=>{if(!editMode)return;event.preventDefault();stage.classList.remove('kh-editor-dragging');const file=Array.from(event.dataTransfer?.files||[]).find(item=>item.type.startsWith('image/'));if(file)uploadImage(stage.__kheTarget,file,stage);else toastMessage(tr('invalidImage'),true);});
  }

  function applyGuide(route){
    const entity=`guide:${route.categoryId}/${route.id}`;
    registerText(content.querySelector('.kh-guide-intro h2'),entity,'title',{label:tr('titleField'),multiline:false});
    registerText(content.querySelector('.kh-guide-summary'),entity,'summary',{label:tr('summaryField')});
    registerOutcome(content.querySelector('.kh-guide-outcome'),entity,'outcome');
    const prep=content.querySelector('.kh-guide-prep-grid');
    registerIndexed(prep?.querySelectorAll(':scope > .kh-guide-section:not(.kh-warning-panel) .kh-simple-list li'),entity,'tools',{label:tr('bodyField')});
    registerText(prep?.querySelector(':scope > .kh-warning-panel h3'),entity,'warning.title',{label:tr('titleField'),multiline:false});
    registerText(prep?.querySelector(':scope > .kh-warning-panel > p'),entity,'warning.text',{label:tr('bodyField')});
    content.querySelectorAll('.kh-step-list .kh-step-card').forEach((card,index)=>{
      registerText(card.querySelector('h3'),entity,`steps.${index}.title`,{label:`${tr('titleField')} ${index+1}`,multiline:false});
      registerText(card.querySelector('p'),entity,`steps.${index}.body`,{label:`${tr('bodyField')} ${index+1}`});
    });
    const bottom=content.querySelector('.kh-guide-bottom-grid');
    registerIndexed(bottom?.querySelectorAll(':scope > .kh-guide-section:not(.kh-warning-panel) .kh-simple-list li'),entity,'checks',{label:tr('bodyField')});
    registerIndexed(bottom?.querySelectorAll(':scope > .kh-warning-panel .kh-simple-list li'),entity,'mistakes',{label:tr('bodyField')});
    const figures=content.querySelectorAll('.kh-guide-figures .kh-guide-figure:not([data-khe-custom-image])');
    figures.forEach((figure,index)=>{
      const img=figure.querySelector('img');
      registerImage(figure,img,entity,`figures.${index}`,{captionField:`figures.${index}.alt`});
      registerText(figure.querySelector('figcaption'),entity,`figures.${index}.alt`,{label:tr('summaryField')});
    });
    ensureCustomGuideImage(entity);
  }
  function ensureCustomGuideImage(entity){
    const figuresHost=content.querySelector('.kh-guide-figures');
    if(!figuresHost)return;
    const record=getImage(entity,'custom.0');
    let figure=figuresHost.querySelector('[data-khe-custom-image="custom.0"]');
    if(!record&&!editMode){figure?.remove();return;}
    if(!figure){
      figure=document.createElement('figure');
      figure.className='kh-guide-figure kh-editor-empty-image';
      figure.dataset.kheCustomImage='custom.0';
      const img=document.createElement('img');
      img.alt='';
      img.hidden=!record;
      figure.appendChild(img);
      const caption=document.createElement('figcaption');
      caption.textContent=tr('customImage');
      figure.appendChild(caption);
      figuresHost.appendChild(figure);
    }
    const img=figure.querySelector('img');
    if(record){img.hidden=false;figure.classList.remove('kh-editor-empty-image');}else{img.hidden=true;figure.classList.add('kh-editor-empty-image');}
    registerImage(figure,img,entity,'custom.0',{captionField:'custom.0.alt'});
    registerText(figure.querySelector('figcaption'),entity,'custom.0.alt',{label:tr('summaryField')});
  }
  function applySpecies(route){
    const entity=`species:${route.categoryId}/${route.id}`;
    registerText(content.querySelector('.kh-species-intro h2'),entity,'title',{label:tr('titleField'),multiline:false});
    registerText(content.querySelector('.kh-species-quick'),entity,'quickId',{label:tr('summaryField')});
    registerText(content.querySelector('.kh-species-region span'),entity,'region',{label:tr('bodyField')});
    const facts=content.querySelectorAll('.kh-species-fact strong');
    ['size','toes','claws','shape'].forEach((field,index)=>registerText(facts[index],entity,field,{label:tr('bodyField')}));
    registerIndexed(content.querySelectorAll('.kh-mark-list li'),entity,'fieldMarks',{label:tr('bodyField')});
    registerText(content.querySelector('.kh-species-trail'),entity,'trail',{label:tr('bodyField')});
    registerText(content.querySelector('.kh-species-caution p'),entity,'caution',{label:tr('bodyField')});
    const art=content.querySelector('.kh-species-art');
    registerImage(art,art?.querySelector('img'),entity,'image');
  }
  function applyCategory(route){
    const entity=`category:${route.categoryId}`;
    registerText(content.querySelector('.kh-page-heading > div > p:last-child'),entity,'intro',{label:tr('summaryField')});
    registerText(content.querySelector('.kh-pilot-banner h3'),entity,'bannerTitle',{label:tr('titleField'),multiline:false});
    registerText(content.querySelector('.kh-pilot-banner p'),entity,'bannerCopy',{label:tr('bodyField')});
    registerText(content.querySelector('.kh-content-note p'),entity,'editorialNote',{label:tr('bodyField')});
    if(route.tab==='overview'){
      const category=queryCategory(route.categoryId);
      const cards=content.querySelectorAll('.kh-section-card .kh-section-copy');
      category?.sections?.forEach((section,index)=>registerText(cards[index],entity,`sections.${section.id}.description`,{label:tr('bodyField')}));
    }else if(route.tab==='lexicon'){
      applyLexicon(route);
    }else if(route.tab==='reference'){
      applyReference(route);
    }
  }
  function applyLexicon(route){
    content.querySelectorAll('.kh-term-card').forEach((card,index)=>{
      const termId=(card.querySelector('code')?.textContent||String(index)).trim();
      const entity=`lexicon:${route.categoryId}/${termId}`;
      registerText(card.querySelector('h3'),entity,'title',{label:tr('titleField'),multiline:false});
      registerText(card.querySelector('p'),entity,'definition',{label:tr('bodyField')});
    });
  }
  function applyReference(route){
    content.querySelectorAll('.kh-reference-block').forEach((block,index)=>{
      const entity=`reference:${route.categoryId}/${index}`;
      registerText(block.querySelector(':scope > h3'),entity,'title',{label:tr('titleField'),multiline:false});
      registerText(block.querySelector(':scope > p'),entity,'description',{label:tr('bodyField')});
      registerIndexed(block.querySelectorAll('.kh-reference-card h4'),entity,'cards.title',{label:tr('titleField'),multiline:false});
      registerIndexed(block.querySelectorAll('.kh-reference-card p'),entity,'cards.text',{label:tr('bodyField')});
      registerIndexed(block.querySelectorAll('.kh-reference-table thead th'),entity,'table.headings',{label:tr('titleField'),multiline:false});
      registerIndexed(block.querySelectorAll('.kh-reference-table tbody td'),entity,'table.cells',{label:tr('bodyField'),multiline:false});
    });
  }
  function applySection(route){
    const entity=`section:${route.categoryId}/${route.id}`;
    registerText(content.querySelector('.kh-page-heading > div > p:last-child'),entity,'description',{label:tr('bodyField')});
  }
  function applyCardOverrides(){
    content.querySelectorAll('.kh-guide-card[data-route^="#/guide/"]').forEach(card=>{
      const route=parseRoute(card.dataset.route);
      if(route.type!=='guide')return;
      const entity=`guide:${route.categoryId}/${route.id}`;
      setTextOnly(card.querySelector('h3'),entity,'title');
      setTextOnly(card.querySelector(':scope > p'),entity,'summary');
    });
    content.querySelectorAll('.kh-species-card[data-route^="#/species/"]').forEach(card=>{
      const route=parseRoute(card.dataset.route);
      if(route.type!=='species')return;
      const entity=`species:${route.categoryId}/${route.id}`;
      setTextOnly(card.querySelector('.kh-species-card-head strong'),entity,'title');
      setTextOnly(card.querySelector('.kh-species-card-copy'),entity,'quickId');
      applyImageOnly(card.querySelector('img'),entity,'image');
    });
    content.querySelectorAll('.kh-knot-card[data-route^="#/guide/"]').forEach(card=>{
      const route=parseRoute(card.dataset.route);
      if(route.type!=='guide')return;
      const entity=`guide:${route.categoryId}/${route.id}`;
      setTextOnly(card.querySelector('.kh-knot-card-head strong'),entity,'title');
      applyImageOnly(card.querySelector('img'),entity,'figures.0');
    });
  }
  function setTextOnly(el,entity,field){
    if(!el)return;
    if(!hasOwn(el.dataset,'kheBase'))el.dataset.kheBase=el.textContent?.trim()||'';
    const override=getText(entity,field);
    el.textContent=override!==undefined?override:el.dataset.kheBase;
  }

  function decorate(){
    cleanupDecorations();
    applyCardOverrides();
    const route=parseRoute();
    if(route.type==='guide')applyGuide(route);
    else if(route.type==='species')applySpecies(route);
    else if(route.type==='category')applyCategory(route);
    else if(route.type==='section')applySection(route);
    updateBar();
  }

  function ensureTextModal(){
    let modal=document.getElementById('khEditorTextModal');
    if(modal)return modal;
    modal=document.createElement('div');
    modal.id='khEditorTextModal';
    modal.className='kh-editor-modal';
    modal.hidden=true;
    modal.innerHTML=`<section class="kh-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="khEditorTextTitle">
      <header class="kh-editor-dialog-head"><div><p>${esc(tr('editing'))}</p><h2 id="khEditorTextTitle">${esc(tr('editText'))}</h2></div><button class="kh-editor-close" type="button" data-khe-close aria-label="${esc(tr('close'))}">${svg('close')}</button></header>
      <div class="kh-editor-dialog-body"><div class="kh-editor-field-meta"><span data-khe-field-label></span><span class="kh-editor-language-badge" data-khe-lang></span></div><textarea data-khe-textarea spellcheck="true"></textarea><p class="kh-editor-dialog-note">${esc(tr('editCurrentLanguage'))} ${esc(tr('ctrlEnter'))}</p></div>
      <footer class="kh-editor-dialog-actions"><button class="is-danger" data-khe-restore-text type="button">${svg('reset')}<span>${esc(tr('restore'))}</span></button><button data-khe-close type="button">${esc(tr('cancel'))}</button><button class="kh-editor-save" data-khe-save-text type="button">${svg('save')}<span>${esc(tr('save'))}</span></button></footer>
    </section>`;
    document.body.appendChild(modal);
    modal.querySelectorAll('[data-khe-close]').forEach(button=>button.addEventListener('click',closeTextDialog));
    modal.addEventListener('mousedown',event=>{if(event.target===modal)closeTextDialog();});
    modal.querySelector('[data-khe-save-text]').addEventListener('click',saveTextDialog);
    modal.querySelector('[data-khe-restore-text]').addEventListener('click',restoreTextDialog);
    modal.querySelector('[data-khe-textarea]').addEventListener('keydown',event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();saveTextDialog();}});
    return modal;
  }
  function openTextDialog(target){
    activeText=target;
    lastFocused=document.activeElement;
    const modal=ensureTextModal();
    const textarea=modal.querySelector('[data-khe-textarea]');
    modal.querySelector('[data-khe-field-label]').textContent=`${tr('field')}: ${target.label}`;
    modal.querySelector('[data-khe-lang]').textContent=lang()==='de'?tr('german'):tr('english');
    textarea.value=getText(target.entity,target.field)!==undefined?getText(target.entity,target.field):target.base;
    textarea.rows=target.multiline?8:2;
    modal.querySelector('[data-khe-restore-text]').hidden=getText(target.entity,target.field)===undefined;
    modal.hidden=false;
    window.setTimeout(()=>{textarea.focus();textarea.setSelectionRange(textarea.value.length,textarea.value.length);},0);
  }
  function closeTextDialog(){const modal=ensureTextModal();modal.hidden=true;activeText=null;lastFocused?.focus?.();}
  async function saveTextDialog(){
    if(!activeText||busy)return;
    const modal=ensureTextModal();
    const button=modal.querySelector('[data-khe-save-text]');
    const value=modal.querySelector('[data-khe-textarea]').value.trim();
    busy=true;button.disabled=true;button.querySelector('span').textContent=tr('saving');
    try{
      const payload=await requestJson('/api/text',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({entity:activeText.entity,field:activeText.field,lang:lang(),value})});
      state=safeState(payload.state);toastMessage(tr('saved'));closeTextDialog();queueDecorate();
    }catch(error){toastMessage(`${tr('saveFailed')} ${error.message}`,true);}
    finally{busy=false;button.disabled=false;button.querySelector('span').textContent=tr('save');}
  }
  async function restoreTextDialog(){
    if(!activeText||busy)return;
    busy=true;
    try{
      const payload=await requestJson('/api/remove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({entity:activeText.entity,field:activeText.field,kind:'text',lang:lang()})});
      state=safeState(payload.state);toastMessage(tr('restore'));closeTextDialog();queueDecorate();
    }catch(error){toastMessage(`${tr('removeFailed')} ${error.message}`,true);}
    finally{busy=false;}
  }

  function ensureManageModal(){
    let modal=document.getElementById('khEditorManageModal');
    if(modal)return modal;
    modal=document.createElement('div');
    modal.id='khEditorManageModal';
    modal.className='kh-editor-modal';
    modal.hidden=true;
    modal.innerHTML=`<section class="kh-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="khEditorManageTitle">
      <header class="kh-editor-dialog-head"><div><p>${esc(tr('editing'))}</p><h2 id="khEditorManageTitle">${esc(tr('manageTitle'))}</h2></div><button class="kh-editor-close" type="button" data-khe-close-manage aria-label="${esc(tr('close'))}">${svg('close')}</button></header>
      <div class="kh-editor-dialog-body"><p class="kh-editor-dialog-note" style="margin-top:0">${esc(tr('manageLead'))}</p><div class="kh-editor-manage-grid"><div class="kh-editor-manage-stat"><strong data-khe-manage-text>0</strong><span>${esc(tr('textEdits'))}</span></div><div class="kh-editor-manage-stat"><strong data-khe-manage-images>0</strong><span>${esc(tr('imageEdits'))}</span></div><div class="kh-editor-manage-stat"><strong data-khe-manage-service>—</strong><span>${esc(tr('serviceStatus'))}</span></div></div><div class="kh-editor-storage"><strong>${esc(tr('storage'))}</strong><code>/data/knowledge/editor/</code><p>${esc(tr('exportHint'))}</p></div></div>
      <footer class="kh-editor-dialog-actions"><button class="is-danger" data-khe-manage-reset type="button">${svg('reset')}<span>${esc(tr('resetCurrent'))}</span></button><a class="kh-editor-save" data-khe-manage-backup href="${esc(api('/api/export-bundle'))}" target="_blank" rel="noopener">${svg('download')}<span>${esc(tr('downloadBackup'))}</span></a><button data-khe-close-manage type="button">${esc(tr('close'))}</button></footer>
    </section>`;
    document.body.appendChild(modal);
    modal.querySelectorAll('[data-khe-close-manage]').forEach(button=>button.addEventListener('click',()=>{modal.hidden=true;lastFocused?.focus?.();}));
    modal.querySelector('[data-khe-manage-reset]').addEventListener('click',async()=>{modal.hidden=true;await resetCurrentEntity();});
    modal.addEventListener('mousedown',event=>{if(event.target===modal){modal.hidden=true;lastFocused?.focus?.();}});
    return modal;
  }
  function openManageDialog(){
    lastFocused=document.activeElement;
    const modal=ensureManageModal();
    const counts=countEntity(entityForRoute());
    modal.querySelector('[data-khe-manage-text]').textContent=String(counts.text);
    modal.querySelector('[data-khe-manage-images]').textContent=String(counts.images);
    modal.querySelector('[data-khe-manage-service]').textContent=online?tr('connected'):tr('disconnected');
    modal.querySelector('[data-khe-manage-reset]').disabled=!(counts.text+counts.images);
    modal.hidden=false;
    modal.querySelector('[data-khe-close-manage]').focus();
  }

  function ensureFileInput(){
    let input=document.getElementById('khEditorFileInput');
    if(input)return input;
    input=document.createElement('input');
    input.id='khEditorFileInput';input.type='file';input.accept='image/png,image/jpeg,image/webp,image/gif';input.hidden=true;
    input.addEventListener('change',()=>{const file=input.files?.[0];const target=activeImageTarget;input.value='';if(file&&target)uploadImage(target,file,target.stage);});
    document.body.appendChild(input);
    return input;
  }
  function chooseImage(target){activeImageTarget={...target,stage:ensureImageStage(target.container,target.img)};ensureFileInput().click();}
  async function prepareImage(file){
    if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))throw new Error(tr('invalidImage'));
    if(file.size>maxImageBytes)throw new Error(tr('tooLarge'));
    if(file.type==='image/gif')return file;
    try{
      const bitmap=await createImageBitmap(file);
      const maxDimension=2400;
      const scale=Math.min(1,maxDimension/Math.max(bitmap.width,bitmap.height));
      if(scale>=1||file.type==='image/png'){bitmap.close?.();return file;}
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext('2d',{alpha:true}).drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Image conversion failed')),'image/webp',.9));
      return new File([blob],file.name.replace(/\.[^.]+$/,'.webp'),{type:'image/webp',lastModified:Date.now()});
    }catch(_){return file;}
  }
  async function uploadImage(target,file,stage){
    if(!target||busy)return;
    let prepared;
    try{prepared=await prepareImage(file);}catch(error){toastMessage(error.message||tr('invalidImage'),true);return;}
    const progress=document.createElement('div');progress.className='kh-editor-upload-progress';progress.innerHTML='<span></span>';stage.appendChild(progress);
    busy=true;toastMessage(tr('uploading'));
    try{
      const payload=await xhrUpload(target,prepared,progress.querySelector('span'));
      state=safeState(payload.state);toastMessage(tr('uploaded'));queueDecorate();
    }catch(error){toastMessage(`${tr('uploadFailed')} ${error.message}`,true);}
    finally{busy=false;progress.remove();}
  }
  function xhrUpload(target,file,bar){
    return new Promise((resolve,reject)=>{
      const query=`?entity=${encodeURIComponent(target.entity)}&field=${encodeURIComponent(target.field)}&fit=contain`;
      const xhr=new XMLHttpRequest();
      xhr.open('POST',api('/api/image')+query,true);
      xhr.responseType='json';
      xhr.setRequestHeader('Content-Type',file.type||'application/octet-stream');
      xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name||'image'));
      xhr.upload.onprogress=event=>{if(event.lengthComputable)bar.style.width=`${Math.max(2,Math.round(event.loaded/event.total*100))}%`;};
      xhr.onerror=()=>reject(new Error(tr('serviceError')));
      xhr.onload=()=>{const payload=xhr.response||safeParse(xhr.responseText);if(xhr.status>=200&&xhr.status<300&&payload?.ok!==false)resolve(payload);else reject(new Error(payload?.error||`${xhr.status} ${xhr.statusText}`));};
      xhr.send(file);
    });
  }
  function safeParse(value){try{return JSON.parse(value);}catch(_){return null;}}
  async function updateImageFit(entity,field,fit){
    if(busy)return;busy=true;
    try{const payload=await requestJson('/api/image-meta',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({entity,field,fit})});state=safeState(payload.state);queueDecorate();}
    catch(error){toastMessage(error.message,true);}finally{busy=false;}
  }
  async function restoreImage(entity,field){
    if(busy||!window.confirm(tr('confirmRestoreImage')))return;busy=true;
    try{const payload=await requestJson('/api/remove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({entity,field,kind:'image'})});state=safeState(payload.state);toastMessage(tr('restore'));queueDecorate();}
    catch(error){toastMessage(`${tr('removeFailed')} ${error.message}`,true);}finally{busy=false;}
  }
  async function resetCurrentEntity(){
    const entity=entityForRoute();
    if(!entity){toastMessage(tr('noPage'),true);return;}
    if(!window.confirm(tr('confirmReset')))return;
    try{const payload=await requestJson('/api/reset-entity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({entity})});state=safeState(payload.state);toastMessage(tr('pageReset'));queueDecorate();}
    catch(error){toastMessage(`${tr('removeFailed')} ${error.message}`,true);}
  }

  toggle.addEventListener('click',event=>{event.preventDefault();setEditMode(!editMode);});
  window.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      const textModal=document.getElementById('khEditorTextModal');const manage=document.getElementById('khEditorManageModal');
      if(textModal&&!textModal.hidden){closeTextDialog();return;}
      if(manage&&!manage.hidden){manage.hidden=true;lastFocused?.focus?.();return;}
    }
  });
  window.addEventListener('cyberdeckLanguageChanged',()=>{window.setTimeout(()=>{updateToggle();queueDecorate();},30);});
  window.addEventListener('cyberdeckKnowledgeReady',queueDecorate);
  window.addEventListener('hashchange',()=>window.setTimeout(queueDecorate,35));
  const observer=new MutationObserver(()=>queueDecorate());
  observer.observe(content,{childList:true,subtree:false});

  updateToggle();
  ensureBar();
  ensureToast();
  checkService(true);
  window.setInterval(()=>checkService(false),30000);
})();
