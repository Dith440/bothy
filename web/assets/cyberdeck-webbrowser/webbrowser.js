/* Browser v4. Opening a page is always an explicit user action. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!$('browserApp')) return;
  const cfg = window.CYBERDECK_NATIVE_WEBBROWSER_CONFIG || {};
  const local = ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(location.hostname);
  const words = {
    en: {
      eyebrow:'WEB BROWSER', heading:'Browser', lead:'Open a website or search the web. Your saved links are kept on this device.',
      address:'Website address or search', placeholder:'Search or enter a website address', open:'Open', openIn:'Open in', tab:'A browser tab', native:'Cyberdeck window', check:'Check Cyberdeck window',
      direct:'Open website in a browser tab ↗', bookmarks:'Saved websites', add:'Add website', name:'Name', website:'Website address', save:'Save', cancel:'Cancel', local:'On your Cyberdeck', library:'Offline library', knowledge:'Knowledge Hub', maps:'Maps', recent:'Recently opened', clear:'Clear',
      note:'Internet websites need a network connection. The Cyberdeck links work offline.', checking:'Checking the Cyberdeck window…', ready:'Cyberdeck window ready. It includes address, back and tab controls.', remote:'Websites open in the browser on this device.', unavailable:'The Cyberdeck window is unavailable. You can still open websites in a browser tab.', desktop:'Sign in to the Pi desktop to use the Cyberdeck window. Browser tabs are available.', missing:'The Cyberdeck window needs the browser repair installer. Browser tabs are available.', opening:'Opening the Cyberdeck window…', opened:'Website opened.', failed:'The Cyberdeck window could not open. Use the link below or run the browser repair installer.', blocked:'Your browser blocked the new tab. Use the link below to open the website.', invalid:'Enter a website address using http:// or https://, or a search phrase.', empty:'No recent websites yet.', noBookmarks:'No saved websites. Add one above.', remove:'Remove saved website', full:'You can save up to 12 websites. Remove one before adding another.', bookmarkInvalid:'Enter a website address, such as example.com.', storage:'Saved links are available for this visit. This browser is blocking local storage.'
    },
    de: {
      eyebrow:'WEBBROWSER', heading:'Browser', lead:'Öffne eine Website oder suche im Web. Gespeicherte Links bleiben auf diesem Gerät.',
      address:'Webadresse oder Suchbegriff', placeholder:'Suchen oder eine Webadresse eingeben', open:'Öffnen', openIn:'Öffnen in', tab:'Browser-Tab', native:'Cyberdeck-Fenster', check:'Cyberdeck-Fenster prüfen',
      direct:'Website in einem Browser-Tab öffnen ↗', bookmarks:'Gespeicherte Websites', add:'Website hinzufügen', name:'Name', website:'Webadresse', save:'Speichern', cancel:'Abbrechen', local:'Auf deinem Cyberdeck', library:'Offline-Bibliothek', knowledge:'Wissens-Hub', maps:'Karten', recent:'Zuletzt geöffnet', clear:'Leeren',
      note:'Websites im Internet benötigen eine Netzwerkverbindung. Die Cyberdeck-Links funktionieren offline.', checking:'Cyberdeck-Fenster wird geprüft…', ready:'Cyberdeck-Fenster bereit. Es bietet Adressleiste, Zurück-Taste und Tabs.', remote:'Websites öffnen sich im Browser auf diesem Gerät.', unavailable:'Das Cyberdeck-Fenster ist nicht erreichbar. Websites lassen sich weiterhin in einem Browser-Tab öffnen.', desktop:'Melde dich am Pi-Desktop an, um das Cyberdeck-Fenster zu nutzen. Browser-Tabs sind verfügbar.', missing:'Das Cyberdeck-Fenster benötigt den Browser-Reparaturinstaller. Browser-Tabs sind verfügbar.', opening:'Cyberdeck-Fenster wird geöffnet…', opened:'Website geöffnet.', failed:'Das Cyberdeck-Fenster konnte nicht geöffnet werden. Nutze den Link unten oder den Browser-Reparaturinstaller.', blocked:'Dein Browser hat den neuen Tab blockiert. Nutze den Link unten, um die Website zu öffnen.', invalid:'Gib eine Webadresse mit http:// oder https:// oder einen Suchbegriff ein.', empty:'Noch keine Websites geöffnet.', noBookmarks:'Keine Websites gespeichert. Füge oben eine hinzu.', remove:'Gespeicherte Website entfernen', full:'Du kannst bis zu 12 Websites speichern. Entferne zuerst eine andere.', bookmarkInvalid:'Gib eine Webadresse ein, zum Beispiel example.com.', storage:'Gespeicherte Links sind für diesen Besuch verfügbar. Dieser Browser blockiert den lokalen Speicher.'
    }
  };
  const t = key => words[document.documentElement.lang === 'de' ? 'de' : 'en'][key];
  let statusKey = '', statusState = '', busy = false, checkSerial = 0;
  function setStatus(key, state = '') {
    statusKey = key; statusState = state;
    $('nativeBrowserStatus').textContent = t(key);
    $('nativeBrowserStatus').dataset.state = state;
  }
  function normalize(value, websiteOnly = false) {
    let raw = value.trim();
    if (!raw || raw.length > 4096 || /[\x00-\x1f\x7f]/.test(raw)) throw new Error('invalid');
    const host = /^(localhost|[\w-]+(?:\.[\w-]+)+|\[[0-9a-f:]+\])(?::\d+)?(?:[/?#].*)?$/i.test(raw) && !/\s/.test(raw);
    if (host) {
      const name = new URL('http://' + raw).hostname.toLowerCase();
      const lan = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]|\[f[cd]|\[fe[89ab])/i.test(name) || name.endsWith('.local');
      raw = (lan ? 'http://' : 'https://') + raw;
    }
    if (/^https?:\/\//i.test(raw)) {
      const url = new URL(raw);
      if (!url.hostname || url.username || url.password) throw new Error('invalid');
      return url.href;
    }
    if (websiteOnly || /^[a-z][a-z0-9+.-]*:/i.test(raw)) throw new Error('invalid');
    return 'https://duckduckgo.com/?q=' + encodeURIComponent(raw);
  }
  function read(key, fallback) {
    try { const value = JSON.parse(localStorage.getItem(key)); return Array.isArray(value) ? value : fallback; }
    catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { setStatus('storage'); }
  }
  function valid(items, limit) {
    return items.filter(item => {
      try { return typeof item.name === 'string' && item.name.length <= 100 && normalize(item.url, true); }
      catch { return false; }
    }).slice(0, limit).map(item => ({name:item.name, url:normalize(item.url, true)}));
  }
  let bookmarks = valid(read('cyberdeck.browser.bookmarks.v4', [
    {name:'DuckDuckGo',url:'https://duckduckgo.com/'}, {name:'Wikipedia',url:'https://www.wikipedia.org/'}, {name:'OpenStreetMap',url:'https://www.openstreetmap.org/'}
  ]), 12);
  let recent = valid(read('cyberdeck.browser.recent.v4', []), 5);
  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }
  function remember(url) {
    recent = [{name:new URL(url).host, url}, ...recent.filter(item => item.url !== url)].slice(0,5);
    save('cyberdeck.browser.recent.v4', recent); renderRecent();
  }
  function renderBookmarks() {
    $('browserBookmarks').replaceChildren();
    if (!bookmarks.length) $('browserBookmarks').append(node('p','browser-empty',t('noBookmarks')));
    bookmarks.forEach((item, index) => {
      const card = node('div','browser-bookmark'), button = node('button','browser-bookmark-open');
      button.type = 'button';
      const mark = node('span','browser-site-mark',item.name.slice(0,1).toUpperCase()); mark.setAttribute('aria-hidden','true');
      const label = node('span','browser-bookmark-label');
      label.append(node('strong','',item.name),node('small','',new URL(item.url).host));
      button.append(mark,label); button.addEventListener('click',() => open(item.url));
      const remove = node('button','browser-remove','×'); remove.type = 'button';
      remove.setAttribute('aria-label',t('remove') + ': ' + item.name); remove.title = t('remove');
      remove.addEventListener('click',() => { bookmarks.splice(index,1);save('cyberdeck.browser.bookmarks.v4',bookmarks);renderBookmarks();$('browserAddBookmark').focus(); });
      card.append(button,remove); $('browserBookmarks').append(card);
    });
  }
  function renderRecent() {
    $('browserRecent').replaceChildren(); $('browserClearRecent').disabled = !recent.length;
    if (!recent.length) $('browserRecent').append(node('p','browser-empty',t('empty')));
    recent.forEach(item => { const button = node('button','',item.url);button.type = 'button';button.addEventListener('click',() => open(item.url));$('browserRecent').append(button); });
  }
  function labels() {
    document.querySelectorAll('[data-browser-i18n]').forEach(element => { element.textContent = t(element.dataset.browserI18n); });
    $('nativeBrowserAddress').placeholder = t('placeholder');
    if (statusKey) setStatus(statusKey,statusState);
    renderBookmarks(); renderRecent();
  }
  async function request(path, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), path === '/open' ? 6000 : 3000);
    try {
      const response = await fetch(cfg.api + path, {...options,signal:controller.signal,cache:'no-store',headers:{'Content-Type':'application/json','X-Cyberdeck-Token':cfg.token}});
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error('unavailable');
      return result;
    } finally { clearTimeout(timer); }
  }
  function fallback(url) { $('browserDirectLink').href = url; $('browserDirectLink').hidden = false; }
  function appearance() {
    const settings = window.cyberdeckAppearance?.get() || {};
    const palette = {};
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
    document.body.append(probe);
    const canvas = document.createElement('canvas');canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', {willReadFrequently:true});
    if (context) {
      for (const name of ['bg','panel','raised','line','muted','text','accent','soft','header']) {
        probe.style.color = name === 'header' ? getComputedStyle($('cf-header')).backgroundColor : `var(--case-${name})`;
        context.clearRect(0,0,1,1);context.fillStyle = getComputedStyle(probe).color;context.fillRect(0,0,1,1);
        const rgb = context.getImageData(0,0,1,1).data;
        palette[name] = '#' + [...rgb].slice(0,3).map(n => n.toString(16).padStart(2,'0')).join('');
      }
    }
    probe.remove();
    return {settings, palette, language:document.documentElement.lang === 'de' ? 'de' : 'en'};
  }
  async function open(value) {
    if (busy) return;
    let url;
    try { url = normalize(value); } catch { setStatus('invalid','error');$('nativeBrowserAddress').focus();return; }
    $('browserDirectLink').hidden = true;
    if ($('browserMode').value === 'tab') {
      // Open synchronously inside the gesture; detach before navigating off-site.
      const tab = window.open('about:blank','_blank');
      if (tab) { tab.opener = null;tab.location.replace(url);remember(url);setStatus('opened','ok'); }
      else { fallback(url);setStatus('blocked','error'); }
      return;
    }
    busy = true; $('nativeBrowserLaunch').disabled = true; $('browserMode').disabled = true; $('browserRetry').disabled = true;
    setStatus('opening');
    try { await request('/open',{method:'POST',body:JSON.stringify({url,display_scale:window.devicePixelRatio || 1,appearance:appearance()})});remember(url);setStatus('opened','ok'); }
    catch { fallback(url);$('browserMode').value = 'tab';setStatus('failed','error'); }
    finally { busy = false;$('nativeBrowserLaunch').disabled = false;$('browserMode').disabled = false;$('browserRetry').disabled = false; }
  }
  async function check() {
    const serial = ++checkSerial;
    const option = $('browserMode').querySelector('[value="native"]');
    if (!local) { option.disabled = true;$('browserRetry').hidden = true;setStatus('remote');return; }
    $('browserRetry').disabled = true;setStatus('checking');
    try {
      const health = await request('/health');
      if (serial !== checkSerial) return;
      const ready = health.pyqt6 && health.display_ready;
      option.disabled = !ready; $('browserMode').value = ready ? 'native' : 'tab';
      setStatus(ready ? 'ready' : !health.pyqt6 ? 'missing' : 'desktop', ready ? 'ok' : '');
    } catch { if (serial === checkSerial) { option.disabled = true;$('browserMode').value = 'tab';setStatus('unavailable'); } }
    finally { if (serial === checkSerial) $('browserRetry').disabled = false; }
  }
  $('browserForm').addEventListener('submit',event => { event.preventDefault();open($('nativeBrowserAddress').value); });
  $('browserRetry').addEventListener('click',check);
  $('browserMode').querySelector('[value="native"]').disabled = true;
  $('browserAddBookmark').addEventListener('click',() => {
    if (bookmarks.length >= 12) { setStatus('full');return; }
    $('browserBookmarkForm').hidden = false;$('browserBookmarkName').focus();
  });
  $('browserCancelBookmark').addEventListener('click',() => { $('browserBookmarkForm').hidden = true;$('browserBookmarkForm').reset();$('browserAddBookmark').focus(); });
  $('browserBookmarkForm').addEventListener('submit',event => {
    event.preventDefault();
    let url;try { url = normalize($('browserBookmarkUrl').value,true); } catch { setStatus('bookmarkInvalid','error');$('browserBookmarkUrl').focus();return; }
    if (bookmarks.length >= 12) { setStatus('full');return; }
    const name = $('browserBookmarkName').value.trim(); if (!name) { $('browserBookmarkName').focus();return; }
    bookmarks.push({name,url});save('cyberdeck.browser.bookmarks.v4',bookmarks);renderBookmarks();
    $('browserBookmarkForm').reset();$('browserBookmarkForm').hidden = true;$('browserAddBookmark').focus();
  });
  $('browserClearRecent').addEventListener('click',() => { recent = [];save('cyberdeck.browser.recent.v4',recent);renderRecent(); });
  window.addEventListener('cyberdeckLanguageChanged',labels);
  labels();check();
})();
