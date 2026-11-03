/* CYBERDECK_RELEASE5B_MEDICAL_ASSURANCE_V1 */
(() => {
  'use strict';
  const MANIFEST='/medical/reference-manifest-v5b.json';
  const VIEWER='/medical/viewer.html';
  let manifest=null;
  let byFile=new Map();
  let refApi=null;
  const lang=()=>{try{return localStorage.getItem('cyberdeck.lang')==='de'?'de':'en';}catch{return document.documentElement.lang==='de'?'de':'en';}};
  const t=(en,de)=>lang()==='de'?de:en;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function parsePdfLink(anchor){
    const stored=anchor.dataset.cdrefOriginalHref || anchor.getAttribute('href') || '';
    if(!anchor.dataset.cdrefOriginalHref) anchor.dataset.cdrefOriginalHref=stored;
    let url; try{url=new URL(stored,location.origin);}catch{return null;}
    if(url.origin!==location.origin || !url.pathname.startsWith('/medical/docs/') || !url.pathname.toLowerCase().endsWith('.pdf')) return null;
    const file=url.pathname.split('/').pop();
    const page=Number((url.hash.match(/page=(\d+)/i)||[])[1]||1);
    return {file,page:Number.isFinite(page)&&page>0?page:1};
  }
  function viewerUrl(doc,page=1){
    const p=new URLSearchParams({src:doc.url,title:(doc.title?.[lang()]||doc.title?.en||doc.file),page:String(page),back:'/medical/'});
    return `${VIEWER}?${p.toString()}`;
  }
  function rewriteLinks(root=document){
    root.querySelectorAll('a[href*="medical/docs/"],a[href^="docs/"]').forEach(anchor=>{
      if(anchor.closest('#medicalReferenceAssurance')) return;
      const info=parsePdfLink(anchor); if(!info) return;
      const doc=byFile.get(info.file); if(!doc) return;
      anchor.dataset.cdrefFile=info.file;
      anchor.dataset.cdrefPage=String(info.page);
      const nextHref=viewerUrl(doc,info.page);
      if(anchor.getAttribute('href')!==nextHref)anchor.setAttribute('href',nextHref);
      if(anchor.getAttribute('rel')!=='noopener')anchor.setAttribute('rel','noopener');
    });
  }
  function proof(doc){
    return `<span>${esc(doc.identifier||doc.code||doc.file)}</span><span>${esc(t('SHA-256 recorded','SHA-256 erfasst'))}: <code>${esc(doc.sha256.slice(0,12))}…</code></span><span>${esc(t('No internal clinical approval','Keine interne klinische Freigabe'))}</span>`;
  }
  function decorateCards(){
    document.querySelectorAll('.med20-doc-card').forEach(card=>{
      rewriteLinks(card);
      const anchor=card.querySelector('a[data-cdref-file],a[href*="medical/docs/"],a[href^="docs/"]');
      const file=anchor?.dataset.cdrefFile || (anchor?parsePdfLink(anchor)?.file:'');
      const doc=byFile.get(file); if(!doc) return;
      let row=card.querySelector('.cdref-proof');
      if(!row){row=document.createElement('span');row.className='cdref-proof';card.append(row);}
      const html=proof(doc);if(row.innerHTML!==html)row.innerHTML=html;
    });
  }
  function decorateProtocolModal(){
    const root=document.getElementById('protocolModalContent'); if(!root) return;
    rewriteLinks(root);
    const links=[...root.querySelectorAll('.med20-source-link[data-cdref-file]')];
    if(!links.length){root.querySelector('.cdref-provenance')?.remove();return;}
    let panel=root.querySelector('.cdref-provenance');
    if(!panel){panel=document.createElement('section');panel.className='cdref-provenance';root.append(panel);}
    const html=`<h4>${esc(t('Source identity and review status','Quellenidentität und Prüfstatus'))}</h4><div class="cdref-provenance-list">${links.map(link=>{
      const doc=byFile.get(link.dataset.cdrefFile); if(!doc)return'';
      const page=link.dataset.cdrefPage||'1';
      const title=doc.title?.[lang()]||doc.title?.en||doc.file;
      return `<div class="cdref-provenance-row"><span><strong>${esc(title)}</strong><br>${esc(doc.identifier||doc.code)} · ${esc(t('Page','Seite'))} ${esc(page)}</span><span><code>${esc(doc.sha256.slice(0,12))}…</code><br>${esc(t('Review owner not assigned','Prüfverantwortung nicht zugewiesen'))}</span></div>`;
    }).join('')}</div><p class="med20-mini-note">${esc(t('The checksum confirms the local file copy, not clinical currency.','Die Prüfsumme bestätigt die lokale Dateikopie, nicht die klinische Aktualität.'))}</p>`;
    if(panel.innerHTML!==html)panel.innerHTML=html;
  }
  function decorateVisual(){rewriteLinks(document.getElementById('visualModal')||document);}
  function addBodyHelp(){
    const card=document.querySelector('.med20-body-card'); if(!card||document.getElementById('med5bBodyHelp'))return;
    const p=document.createElement('p');p.id='med5bBodyHelp';p.className='med20-mini-note cdref-body-help';
    p.textContent=t('Keyboard: use Tab to focus a body region, then Enter or Space to select it. The region list is the non-visual alternative.','Tastatur: Mit Tab eine Körperregion fokussieren und mit Enter oder Leertaste auswählen. Die Regionenliste ist die nicht-visuelle Alternative.');
    card.append(p); card.setAttribute('aria-describedby','med5bBodyHelp');
  }
  function addJump(){
    const head=document.querySelector('#panel-library .med20-section-head'); if(!head||document.getElementById('medicalOpenSourceSearch'))return;
    const button=document.createElement('button');button.type='button';button.id='medicalOpenSourceSearch';button.className='cdref-jump';
    button.textContent=t('Search inside PDFs','In PDFs suchen');
    button.addEventListener('click',()=>{document.getElementById('medicalReferenceAssurance')?.scrollIntoView({block:'start'});setTimeout(()=>refApi?.focus(),50);});
    head.append(button);
  }
  function refreshLabels(){
    const b=document.getElementById('medicalOpenSourceSearch');if(b)b.textContent=t('Search inside PDFs','In PDFs suchen');
    const h=document.getElementById('med5bBodyHelp');if(h)h.textContent=t('Keyboard: use Tab to focus a body region, then Enter or Space to select it. The region list is the non-visual alternative.','Tastatur: Mit Tab eine Körperregion fokussieren und mit Enter oder Leertaste auswählen. Die Regionenliste ist die nicht-visuelle Alternative.');
    setTimeout(()=>{decorateCards();decorateProtocolModal();},20);
  }
  function decorateAll(){decorateCards();decorateProtocolModal();decorateVisual();addBodyHelp();addJump();rewriteLinks();}
  async function boot(){
    if(!window.CyberdeckReferenceAssurance)return;
    refApi=window.CyberdeckReferenceAssurance.mount({
      root:'#medicalReferenceAssurance',manifestUrl:MANIFEST,indexUrl:'/medical/reference-index-v5b.json',viewerPath:VIEWER,backUrl:'/medical/',
      labels:{en:{title:'Search original medical source pages',lead:'Search the supplied guideline and device PDFs. Results are page references, not diagnosis or authorization.'},de:{title:'Originale medizinische Quellseiten durchsuchen',lead:'Die mitgelieferten Leitlinien- und Geräte-PDFs durchsuchen. Treffer sind Seitenverweise, keine Diagnose oder Handlungsbefugnis.'}},
      onManifest(value){manifest=value;byFile=new Map(value.documents.map(doc=>[doc.file,doc]));decorateAll();}
    });
    const observer=new MutationObserver(()=>queueMicrotask(decorateAll));
    ['libraryGrid','protocolModalContent','visualModal','hotspotLayer'].forEach(id=>{const node=document.getElementById(id);if(node)observer.observe(node,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});});
    document.addEventListener('click',event=>{if(event.target.closest('.cf-lang [data-lang]'))setTimeout(refreshLabels,40);});
    decorateAll();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
