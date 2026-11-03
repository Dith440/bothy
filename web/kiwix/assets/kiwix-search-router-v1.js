// CYBERDECK_KIWIX_SEARCH_ROUTER_V1
// CYBERDECK_RELEASE2A_KIWIX_PROXY_V1
(function(){
  const nativePrefix = '/kiwix-native';
  function globalLang(){
    const stored = localStorage.getItem('cyberdeck.lang') || localStorage.getItem('cyberdeckFinalLang') || localStorage.getItem('cyberdeckKiwixLang') || '';
    return /^de/i.test(stored) ? 'deu' : 'eng';
  }
  function isSearchPath(pathname){
    return pathname === '/search' || pathname === nativePrefix + '/search';
  }
  function normalizeSearchUrl(raw){
    try {
      const u = new URL(raw, location.href);
      if (!isSearchPath(u.pathname)) return null;
      const p = new URLSearchParams(u.search);
      const pattern = p.get('pattern') || p.get('q') || '';
      if (!pattern) return null;
      if (!p.get('books.filter.lang')) p.set('books.filter.lang', globalLang());
      return '/kiwix/search.html?' + p.toString();
    } catch { return null; }
  }
  document.addEventListener('click', function(ev){
    const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a) return;
    const target = normalizeSearchUrl(a.href || a.getAttribute('href'));
    if (!target) return;
    ev.preventDefault();
    location.href = target;
  }, true);
  document.addEventListener('submit', function(ev){
    const form = ev.target;
    if (!form || !form.action) return;
    let u;
    try { u = new URL(form.action, location.href); } catch { return; }
    if (!isSearchPath(u.pathname)) return;
    const fd = new FormData(form);
    const p = new URLSearchParams();
    for (const [k,v] of fd.entries()) p.set(k, String(v));
    if (!p.get('pattern')) {
      const input = form.querySelector('input[type="search"],input[name="q"],input[name="pattern"]');
      if (input && input.value) p.set('pattern', input.value);
    }
    if (!p.get('books.filter.lang')) p.set('books.filter.lang', globalLang());
    if (p.get('pattern')) {
      ev.preventDefault();
      location.href = '/kiwix/search.html?' + p.toString();
    }
  }, true);
})();
