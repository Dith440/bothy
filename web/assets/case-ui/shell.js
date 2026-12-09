/* Shared, event-driven finishing touches. No polling and no DOM observer. */
(()=>{
  'use strict';
  const header=document.getElementById('cf-header');
  if(!header)return;
  if(window.__caseShellReady)return;
  window.__caseShellReady=true;
  const knowledgeNav=document.getElementById('khNavigation');
  let topicsButton;
  if(knowledgeNav){
    topicsButton=document.createElement('button');
    topicsButton.type='button';topicsButton.className='case-topics-toggle case-button';
    topicsButton.setAttribute('aria-controls','khNavigation');topicsButton.setAttribute('aria-expanded','false');
    knowledgeNav.before(topicsButton);
    topicsButton.addEventListener('click',()=>{
      const open=document.body.classList.toggle('case-topics-open');
      topicsButton.setAttribute('aria-expanded',String(open));labels();
    });
    knowledgeNav.addEventListener('click',event=>{
      if(!event.target.closest('[data-route]'))return;
      document.body.classList.remove('case-topics-open');
      topicsButton.setAttribute('aria-expanded','false');labels();
      if(matchMedia('(max-width:820px)').matches)topicsButton.focus({preventScroll:true});
    });
  }
  function labels(){
    const de=document.documentElement.lang==='de';
    if(topicsButton)topicsButton.textContent=document.body.classList.contains('case-topics-open')?(de?'Themen schließen':'Close topics'):(de?'Themen durchsuchen':'Browse topics');
    header.querySelectorAll('.cf-nav>a[data-label-en]').forEach(link=>{
      const value=de?link.dataset.labelDe:link.dataset.labelEn;
      if(link.textContent!==value)link.textContent=value;
    });
    header.querySelectorAll('[data-cy-path]').forEach(link=>{
      const href=new URL(link.dataset.cyPath,location.origin).href;
      if(link.href!==href)link.href=href;
    });
    header.querySelectorAll('.cf-lang button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.lang===(de?'de':'en'))));
    const current=document.body.dataset.page;
    header.querySelectorAll('[data-page]').forEach(link=>{
      const active=link.dataset.page===current;
      link.classList.toggle('active',active);
      if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    const apps=header.querySelector('.cf-apps');
    // Apps is where you are only for the apps in its menu: not for Settings, which has the gear, nor for the
    // menu's copies of Mesh and Library for phones (rugged.js), which have their own link in the bar.
    if(apps)apps.classList.toggle('active',!!apps.querySelector('a.active:not(.rg-more-link,[data-page="settings"])'));
  }
  labels();
  window.addEventListener('bothyLanguageChanged',labels);
  window.addEventListener('pageshow',labels);
  const apps=header.querySelector('.cf-apps');
  apps?.addEventListener('keydown',event=>{
    if(event.key==='Escape'){apps.open=false;apps.querySelector('summary').focus();}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    const links=[...apps.querySelectorAll('a')];if(!links.length)return;
    event.preventDefault();apps.open=true;
    let index=links.indexOf(document.activeElement);
    if(event.key==='Home')index=0;
    else if(event.key==='End')index=links.length-1;
    else index=(index+(event.key==='ArrowDown'?1:-1)+links.length)%links.length;
    links[index].focus();
  });
})();
