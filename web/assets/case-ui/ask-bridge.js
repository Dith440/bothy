/* Apply the shared shell to the service-rendered Ask page. AI controllers,
   form fields, source links and existing widget listeners remain in place. */
(()=>{
  'use strict';
  if(window.__caseAskBridge)return;
  window.__caseAskBridge=true;
  const SHARED_HEADER = /* CASE_ASK_HEADER */ "<header class=\"cf-header cd-lite-header\" data-cd-header-version=\"4\" data-lite-header=\"2\" id=\"cf-header\" data-cd-topbar-static=\"1\" data-cd-persistent-topbar=\"1\">\n<a data-cy-path=\"/\" href=\"/\" class=\"cf-brand\"><span class=\"case-brand-mark\" aria-hidden=\"true\">B/</span><span>Bothy</span></a>\n<nav aria-label=\"Bothy navigation\" class=\"cf-nav cd-lite-nav\" data-cd-header-layout=\"primary-v1\">\n<a data-cy-path=\"/\" data-page=\"home\" href=\"/\" data-label-en=\"Home\" data-label-de=\"Start\">Home</a>\n<a data-cy-path=\"/ask/\" data-page=\"ask\" href=\"/ask/\" data-label-en=\"Ask AI\" data-label-de=\"KI fragen\">Ask AI</a>\n<a data-cy-path=\"/medical/\" data-page=\"medical\" href=\"/medical/\" data-label-en=\"Medical\" data-label-de=\"Medizin\">Medical</a>\n<a data-cy-path=\"/maps/viewer.html\" data-page=\"maps\" href=\"/maps/viewer.html\" data-label-en=\"Maps\" data-label-de=\"Karten\">Maps</a>\n<a data-cy-path=\"/knowledge/\" data-page=\"knowledge\" href=\"/knowledge/\" data-label-en=\"Knowledge\" data-label-de=\"Wissen\">Knowledge</a>\n<a data-cy-path=\"/mesh/\" data-page=\"mesh\" href=\"/mesh/\" data-label-en=\"Mesh\" data-label-de=\"Mesh\">Mesh</a>\n<a data-cy-path=\"/kiwix/\" data-page=\"kiwix\" href=\"/kiwix/\" data-label-en=\"Library\" data-label-de=\"Bibliothek\">Library</a>\n<a data-cy-path=\"/radio/\" data-page=\"radio\" href=\"/radio/\" data-label-en=\"Radio\" data-label-de=\"Radio\">Radio</a>\n<details class=\"cf-apps\">\n<summary data-cd-icon=\"apps\"><span data-cd-apps-label=\"\">Apps</span><span aria-hidden=\"true\" class=\"cf-apps-caret\">&#9662;</span></summary>\n<div class=\"cf-apps-menu\" role=\"menu\">\n<a data-cd-icon=\"notes\" data-cy-path=\"/ops/\" data-label-de=\"Notizen\" data-label-en=\"Notes\" data-page=\"ops\" href=\"/ops/\" role=\"menuitem\"><span data-cd-menu-label>Notes</span></a>\n<a data-cd-icon=\"translate\" data-cy-path=\"/translate/\" data-label-de=\"&#220;bersetzer\" data-label-en=\"Translate\" data-page=\"translate\" href=\"/translate/\" role=\"menuitem\"><span data-cd-menu-label>Translate</span></a>\n<a data-cd-icon=\"media\" data-cy-path=\"/media/\" data-label-de=\"Medien\" data-label-en=\"Media\" data-page=\"media\" href=\"/media/\" role=\"menuitem\"><span data-cd-menu-label>Media</span></a>\n<a data-cd-icon=\"controller\" data-cy-path=\"/gaming/\" data-label-de=\"Gaming\" data-label-en=\"Gaming\" data-page=\"gaming\" href=\"/gaming/\" role=\"menuitem\"><span data-cd-menu-label>Gaming</span></a>\n<div aria-hidden=\"true\" class=\"cf-apps-separator\" role=\"separator\"></div>\n<a data-cd-icon=\"vault\" data-cy-path=\"/vault/\" data-label-de=\"Tresor\" data-label-en=\"Vault\" data-page=\"vault\" href=\"/vault/\" role=\"menuitem\"><span data-cd-menu-label>Vault</span></a>\n<a data-cd-icon=\"tools\" data-cy-path=\"/tools/\" data-label-de=\"Feldwerkzeuge\" data-label-en=\"Field tools\" data-page=\"tools\" href=\"/tools/\" role=\"menuitem\"><span data-cd-menu-label>Field tools</span></a>\n<a data-cd-icon=\"media\" data-cy-path=\"/transfer/\" data-label-de=\"Dateiaustausch\" data-label-en=\"File exchange\" data-page=\"transfer\" href=\"/transfer/\" role=\"menuitem\"><span data-cd-menu-label>File exchange</span></a>\n<a data-cd-icon=\"tools\" data-cy-path=\"/terminal/\" data-label-de=\"Terminal\" data-label-en=\"Terminal\" data-page=\"terminal\" href=\"/terminal/\" role=\"menuitem\"><span data-cd-menu-label>Terminal</span></a>\n<a data-cd-icon=\"open\" data-cy-path=\"/webbrowser/\" data-label-de=\"Webbrowser\" data-label-en=\"Web Browser\" data-page=\"webbrowser\" href=\"/webbrowser/\" role=\"menuitem\"><span data-cd-menu-label>Web Browser</span></a>\n</div>\n</details>\n</nav>\n<div class=\"cf-spacer\"></div>\n\n<a aria-label=\"Search\" data-cy-path=\"/search/\" data-page=\"search\" href=\"/search/\" title=\"Search\" class=\"cf-gear cf-search\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"6.5\"/><path d=\"m16 16 4.5 4.5\"/></svg></a>\n<a aria-label=\"Settings\" data-cy-path=\"/settings/\" href=\"/settings/\" title=\"Settings\" class=\"cf-gear\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m9 3-.7 2.1-2 .9-2.1-.4-2 3.4 1.5 1.7v2.6L2.2 15l2 3.4 2.1-.4 2 .9L9 21h4l.7-2.1 2-.9 2.1.4 2-3.4-1.5-1.7v-2.6L19.8 9l-2-3.4-2.1.4-2-.9L13 3Z\"/><circle cx=\"11\" cy=\"12\" r=\"3\"/></svg></a>\n<span class=\"cd-ups-v3-slot\" data-cd-ups-v3-slot>\n<!-- BOTHY_UPS_V3_PRERENDER_START -->\n<button id=\"cd-ups-v3-button\" type=\"button\" data-version=\"3.3.0\" data-prerendered=\"1\" data-state=\"offline\" data-external=\"0\" aria-haspopup=\"dialog\" aria-expanded=\"false\" aria-label=\"UPS battery\">\n  <svg class=\"ups-v3-icon\" viewBox=\"0 0 28 16\" aria-hidden=\"true\"><rect class=\"ups-v3-outline\" x=\"1\" y=\"1\" width=\"23\" height=\"14\" rx=\"3\"/><rect class=\"ups-v3-terminal\" x=\"25\" y=\"5\" width=\"3\" height=\"6\" rx=\"1\"/><rect class=\"ups-v3-fill\" x=\"4\" y=\"4\" width=\"0\" height=\"8\" rx=\"1\"/><path class=\"ups-v3-bolt\" d=\"M14 1 9 9h3l-1 6 6-9h-3z\"/></svg>\n  <span class=\"ups-v3-percent\">--%</span><span class=\"ups-v3-dot\" aria-hidden=\"true\"></span><span class=\"ups-v3-voltage\">--.--V</span>\n</button>\n<!-- BOTHY_UPS_V3_PRERENDER_END -->\n</span>\n<div class=\"cf-status\" title=\"CPU temperature\"><span class=\"cf-dot\"></span><span data-cf-temp=\"\">--.-°C</span></div>\n</header>";
  function boot(){
    const header=document.getElementById('cf-header');
    if(!header)return;
    try{
      const template=document.createElement('template');
      template.innerHTML=SHARED_HEADER;
      const incoming=template.content.querySelector('#cf-header');
      if(!incoming)throw new Error('Invalid shared header');
      // Preserve live language, battery and temperature nodes and their listeners.
      for(const selector of ['.cf-lang','.cd-ups-v3-slot','.cf-status']){
        const existing=header.querySelector(selector),slot=incoming.querySelector(selector);
        if(existing&&slot)slot.replaceWith(existing);
      }
      // Keep any locally added applications that are not in the standard menu.
      header.querySelectorAll('.cf-nav a[data-page]').forEach(link=>{
        if(![...incoming.querySelectorAll('a[data-page]')].some(item=>item.dataset.page===link.dataset.page)){
          incoming.querySelector('.cf-apps-menu').append(link);
        }
      });
      const bell=header.querySelector('#dkBell'),status=incoming.querySelector('.cf-status');
      if(bell&&status)status.before(bell);
      const toggle=header.querySelector('.cd-mobile-menu-toggle');
      for(const attr of incoming.attributes)header.setAttribute(attr.name,attr.value);
      header.replaceChildren(...incoming.childNodes);
      if(toggle)header.append(toggle);
      header.dataset.caseSharedHeader='1';
      window.bothyUiRefresh?.();
    }catch(error){
      // Existing navigation remains usable if a future template is invalid.
      console.warn('Bothy shared Ask header:',error.message);
    }
    if(!document.querySelector('script[src^="/assets/case-ui/shell.js"]')){
      const script=document.createElement('script');
      script.src='/assets/case-ui/shell.js?v=521623fe72';
      document.head.append(script);
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
