// BOTHY_KNOWLEDGE_VIEWER_SHELL_V2
// BOTHY_KNOWLEDGE_WATER_V1
// BOTHY_KNOWLEDGE_FIRE_V1
(function(){
  'use strict';
  if(window.__BOTHY_KNOWLEDGE_VIEWER_SHELL_V2__) return;
  window.__BOTHY_KNOWLEDGE_VIEWER_SHELL_V2__=true;

  const frame=document.getElementById('kvFrame');
  const empty=document.getElementById('kvEmpty');
  const mark=document.getElementById('kvMark');
  const emptyTitle=document.getElementById('kvEmptyTitle');
  const emptyText=document.getElementById('kvEmptyText');
  const expected=document.getElementById('kvExpected');
  const command=document.getElementById('kvCommand');
  const documentTitle=document.getElementById('kvTitle');
  const documentPath=document.getElementById('kvPath');
  const status=document.getElementById('kvStatus');
  const reload=document.getElementById('kvReload');
  const back=document.getElementById('kvBack');

  const params=new URLSearchParams(location.search);
  const rawSource=params.get('src')||'';
  const requestedTitle=(params.get('title')||'').trim();
  const requestedPage=Math.max(0,Number.parseInt(params.get('page')||'0',10)||0);

  let sourcePath='';
  let loading=false;

  function language(){
    try{
      const saved=String(localStorage.getItem('bothy.lang')||document.documentElement.lang||'en');
      return saved.startsWith('de')?'de':'en';
    }catch(_){return'en';}
  }

  function choose(en,de){return language()==='de'?de:en;}

  function applyStaticLabels(){
    const lang=language();
    document.documentElement.lang=lang;
    document.querySelectorAll('[data-en]').forEach(element=>{
      element.textContent=lang==='de'?element.dataset.de:element.dataset.en;
    });
    if(sourcePath&&!loading) updateDocumentStatus(status.dataset.state||'ready');
  }

  function normalizeSource(value){
    if(!value) return '';
    try{
      const url=new URL(value,location.origin);
      const path=url.pathname;
      if(url.origin!==location.origin) return '';
      if(!path.startsWith('/knowledge/pdfs/')&&!path.startsWith('/knowledge/packs/')) return '';  // your PDFs, or a pack's
      if(!path.toLowerCase().endsWith('.pdf')) return '';
      return path;
    }catch(_){return'';}
  }

  function fileTitle(path){
    const name=decodeURIComponent((path.split('/').pop()||'').replace(/\.pdf$/i,''));
    return name.replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim()||choose('Knowledge document','Wissensdokument');
  }

  function dataPath(path){return path.replace(/^\/knowledge\/pdfs\//,'/data/knowledge/pdfs/');}

  function frameUrl(path){
    const hash=[];
    if(requestedPage) hash.push(`page=${requestedPage}`);
    hash.push('zoom=page-width');
    return `${path}#${hash.join('&')}`;
  }

  function setEmptyState(kind){
    frame.hidden=true;
    empty.hidden=false;
    expected.hidden=true;
    command.hidden=true;
    empty.dataset.state=kind;

    if(kind==='checking'){
      mark.textContent='…';
      emptyTitle.textContent=choose('Checking local source','Lokale Quelle wird geprüft');
      emptyText.textContent=choose('The Knowledge Hub is looking for the PDF in the persistent data folder.','Die Wissenszentrale sucht die PDF im dauerhaften Datenordner.');
      return;
    }
    if(kind==='missing'){
      mark.textContent='PDF?';
      emptyTitle.textContent=choose('Source PDF not installed','Quellen-PDF nicht installiert');
      emptyText.textContent=choose('The practical guide remains available, but the original book is not present at the expected local path. Copy the PDF there or use the package importer, then press Reload.','Die praktische Anleitung bleibt verfügbar, aber das Originalbuch fehlt am erwarteten lokalen Pfad. Kopiere die PDF dorthin oder nutze den Paket-Importer und drücke danach Neu laden.');
      expected.textContent=dataPath(sourcePath);
      expected.hidden=false;
      const file=decodeURIComponent(sourcePath.split('/').pop()||'source.pdf');
      command.textContent=`sudo install -D -m 0644 "/home/user/Documents/${file}" "${dataPath(sourcePath)}"`;
      command.hidden=false;
      return;
    }
    if(kind==='invalid'){
      mark.textContent='!';
      emptyTitle.textContent=choose('Invalid document link','Ungültiger Dokumentlink');
      emptyText.textContent=choose('Only local PDFs inside /knowledge/pdfs/ can be opened in this viewer.','In dieser Anzeige können nur lokale PDFs unter /knowledge/pdfs/ geöffnet werden.');
      expected.textContent='/data/knowledge/pdfs/';
      expected.hidden=false;
      return;
    }
    mark.textContent='PDF';
    emptyTitle.textContent=choose('No document selected','Kein Dokument ausgewählt');
    emptyText.textContent=choose('Open a source from a guide or from the Source Library.','Öffne eine Quelle aus einer Anleitung oder aus der Quellenbibliothek.');
    expected.textContent='/data/knowledge/pdfs/';
    expected.hidden=false;
  }

  function updateDocumentStatus(state){
    status.dataset.state=state;
    if(state==='checking') status.textContent=choose('CHECKING','PRÜFUNG');
    else if(state==='ready') status.textContent=requestedPage?choose(`READY · PAGE ${requestedPage}`,`BEREIT · SEITE ${requestedPage}`):choose('READY','BEREIT');
    else if(state==='missing') status.textContent=choose('SOURCE MISSING','QUELLE FEHLT');
    else status.textContent=choose('NO SOURCE','KEINE QUELLE');
  }

  async function loadSource(force=false){
    if(loading) return;
    sourcePath=normalizeSource(rawSource);
    const title=requestedTitle||fileTitle(sourcePath);
    documentTitle.textContent=title;
    documentPath.textContent=sourcePath?dataPath(sourcePath):'/data/knowledge/pdfs/';
    document.title=`${title} · Bothy`;

    if(!rawSource){
      reload.disabled=true;
      updateDocumentStatus('none');
      setEmptyState('none');
      return;
    }
    if(!sourcePath){
      reload.disabled=true;
      updateDocumentStatus('none');
      setEmptyState('invalid');
      return;
    }

    loading=true;
    reload.disabled=true;
    updateDocumentStatus('checking');
    setEmptyState('checking');
    if(force) frame.src='about:blank';

    try{
      const response=await fetch(sourcePath,{method:'HEAD',cache:'no-store'});
      if(!response.ok) throw new Error(`HTTP ${response.status}`);
      frame.src=frameUrl(sourcePath);
      frame.hidden=false;
      empty.hidden=true;
      reload.disabled=false;
      updateDocumentStatus('ready');
    }catch(_){
      frame.src='about:blank';
      reload.disabled=false;
      updateDocumentStatus('missing');
      setEmptyState('missing');
    }finally{
      loading=false;
    }
  }

  back.addEventListener('click',()=>{
    if(history.length>1) history.back();
    else location.assign('/knowledge/');
  });
  reload.addEventListener('click',()=>loadSource(true));
  window.addEventListener('bothyLanguageChanged',()=>{
    applyStaticLabels();
    if(empty.hidden===false) setEmptyState(empty.dataset.state||'none');
  });

  applyStaticLabels();
  loadSource();
})();
