/* BOTHY_MAP_VIEWER_EXTERNAL_V2 */
const VERSION = 'bothy-ui-v3-map';
    const DEFAULT_FILE = '/maps/files/pmtiles/basemap.pmtiles';
    const VENDOR = '/maps/assets/vendor';

    let map, protocol, header, metadata = {}, sourceLayers = new Set();
    let file = new URLSearchParams(location.search).get('file') || DEFAULT_FILE;
    let lang = localStorage.getItem('bothy.map.lang') || 'local';
    let theme = localStorage.getItem('bothy.map.theme') || 'dark';
    let iconMode = localStorage.getItem('bothy.map.icons') || new URLSearchParams(location.search).get('icons') || 'more';

    const els = {
      msg: document.getElementById('message'),
      results: document.getElementById('searchResults'),
      search: document.getElementById('searchInput'),
      searchBtn: document.getElementById('searchBtn'),
      lang: document.getElementById('langSelect'),
      theme: document.getElementById('themeSelect'),
      icons: document.getElementById('iconSelect'),
      fit: document.getElementById('fitBtn'),
      info: document.getElementById('infoBtn')
    };
    els.lang.value = lang; els.theme.value = theme; els.icons.value = iconMode;
    enhanceSelects();
    const MAP_COPY={
      en:{title:'Offline Map',checking:'Checking map…',search:'Search visible area / loaded places',searchTitle:'Searches only map features currently loaded in the visible area',searchButton:'Search',labelLanguage:'Label language',local:'Local names',english:'English',german:'German',theme:'Map theme',dark:'Dark',light:'Light',grayscale:'Grayscale',icons:'POI icons',iconsNormal:'Icons normal',iconsMore:'Icons more',iconsMax:'Icons max',fit:'Fit',waypoints:'Waypoints',info:'Info',noResult:'No loaded feature found',zoomHint:'Zoom in and wait for labels/POIs to load, then search again.'},
      de:{title:'Offline-Karte',checking:'Karte wird geprüft…',search:'Sichtbaren Bereich / geladene Orte durchsuchen',searchTitle:'Durchsucht nur Kartenmerkmale, die im sichtbaren Bereich geladen sind',searchButton:'Suchen',labelLanguage:'Beschriftungssprache',local:'Lokale Namen',english:'Englisch',german:'Deutsch',theme:'Kartendesign',dark:'Dunkel',light:'Hell',grayscale:'Graustufen',icons:'POI-Symbole',iconsNormal:'Symbole normal',iconsMore:'Mehr Symbole',iconsMax:'Maximale Symbole',fit:'Einpassen',waypoints:'Wegpunkte',info:'Info',noResult:'Kein geladenes Merkmal gefunden',zoomHint:'Hineinzoomen und auf Beschriftungen/POIs warten, dann erneut suchen.'}
    };
    function interfaceLang(){try{return String(localStorage.getItem('bothy.lang')||document.documentElement.lang||'en').toLowerCase().startsWith('de')?'de':'en';}catch(_){return'en';}}
    function applyMapCopy(){
      const c=MAP_COPY[interfaceLang()];
      const title=document.querySelector('.control-title');if(title&&title.firstChild)title.firstChild.nodeValue=c.title+' ';
      els.search.placeholder=c.search;els.search.title=c.searchTitle;els.searchBtn.textContent=c.searchButton;
      els.lang.title=c.labelLanguage;els.theme.title=c.theme;els.icons.title=c.icons;
      const options=(select,values)=>Array.from(select.options).forEach((option,index)=>{if(values[index])option.textContent=values[index];});
      options(els.lang,[c.local,c.english,c.german]);options(els.theme,[c.dark,c.light,c.grayscale]);options(els.icons,[c.iconsNormal,c.iconsMore,c.iconsMax]);
      els.fit.textContent=c.fit;els.info.textContent=c.info;
      document.querySelector('[data-map-waypoint-button]')?.setAttribute('data-map-waypoint-label',c.waypoints);
      document.querySelectorAll('.cyber-select').forEach(node=>node.remove());document.querySelectorAll('select.cyber-native-select').forEach(node=>{node.dataset.enhanced='';node.classList.remove('cyber-native-select');});enhanceSelects();
    }

    applyMapCopy();
    window.addEventListener('bothyLanguageChanged',applyMapCopy);

    function esc(s){ return String(s ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }
    function show(html){ els.msg.innerHTML = '<div class="box">' + html + '</div>'; els.msg.classList.add('show'); }
    function hide(){ els.msg.classList.remove('show'); els.msg.innerHTML = ''; }
    function loadCss(href){ return new Promise((resolve,reject)=>{ const l=document.createElement('link'); l.rel='stylesheet'; l.href=href; l.onload=resolve; l.onerror=reject; document.head.appendChild(l); }); }
    function loadScript(src){ return new Promise((resolve,reject)=>{ const s=document.createElement('script'); s.src=src; s.onload=resolve; s.onerror=reject; document.head.appendChild(s); }); }

    async function loadLibraries(){
      await loadCss(VENDOR + '/maplibre-gl.css?v=' + VERSION);
      await loadScript(VENDOR + '/maplibre-gl.js?v=' + VERSION);
      await loadScript(VENDOR + '/pmtiles.js?v=' + VERSION);
      await loadScript(VENDOR + '/basemaps.js?v=' + VERSION);
      if (!window.maplibregl || !window.pmtiles || !window.basemaps) throw new Error('MapLibre, PMTiles, or Protomaps basemaps asset missing.');
    }

    function makeStyle(){
      const options = lang === 'local' ? {} : { lang };
      return {
        version: 8,
        glyphs: VENDOR + '/basemaps-assets/fonts/{fontstack}/{range}.pbf',
        sprite: VENDOR + '/basemaps-assets/sprites/v4/' + theme,
        sources: {
          protomaps: {
            type: 'vector',
            url: 'pmtiles://' + file,
            attribution: 'Protomaps © OpenStreetMap'
          }
        },
        layers: basemaps.layers('protomaps', basemaps.namedFlavor(theme), options)
      };
    }

    async function initPmtiles(){
      protocol = new pmtiles.Protocol();
      try { maplibregl.addProtocol('pmtiles', protocol.tile); } catch(e) {}
      const p = new pmtiles.PMTiles(file);
      protocol.add(p);
      header = await p.getHeader();
      try { metadata = await p.getMetadata(); } catch(e) { metadata = {}; }
      sourceLayers = new Set((metadata.vector_layers || []).map(l => l.id));
    }

    function fit(animated=true){
      if (!map || !header) return;
      const hasBounds = [header.minLon, header.minLat, header.maxLon, header.maxLat].every(Number.isFinite);
      if (hasBounds) map.fitBounds([[header.minLon, header.minLat],[header.maxLon, header.maxLat]], { padding: 34, duration: animated ? 600 : 0, maxZoom: 11 });
      else map.flyTo({ center:[header.centerLon||10, header.centerLat||51], zoom: header.centerZoom||6, duration: animated ? 600 : 0 });
    }

    function featureName(f){
      const p = f.properties || {};
      if (lang === 'de') return p['name:de'] || p.name || p['name:en'] || p.ref || '';
      if (lang === 'en') return p['name:en'] || p.name || p['name:de'] || p.ref || '';
      return p.name || p['name:de'] || p['name:en'] || p.ref || '';
    }
    function featureKind(f){
      const p = f.properties || {};
      return [p.kind, p.kind_detail, p.class, f.sourceLayer || ''].filter(Boolean).join(' / ');
    }
    function centerOfGeometry(g){
      if (!g) return null;
      if (g.type === 'Point') return g.coordinates;
      let coords = [];
      if (g.type === 'LineString' || g.type === 'MultiPoint') coords = g.coordinates;
      else if (g.type === 'Polygon' || g.type === 'MultiLineString') coords = g.coordinates.flat(1);
      else if (g.type === 'MultiPolygon') coords = g.coordinates.flat(2);
      coords = coords.filter(c => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]));
      if (!coords.length) return null;
      return coords[Math.floor(coords.length/2)];
    }
    function popupAt(lngLat, title, sub){
      new maplibregl.Popup({maxWidth:'380px'}).setLngLat(lngLat).setHTML('<div class="popup-title">' + esc(title || 'Map feature') + '</div><div class="popup-sub">' + esc(sub || '') + '</div>' + (sub ? '<span class="popup-tag">' + esc(sub.split('/').pop().trim()) + '</span>' : '')).addTo(map);
    }
    function clickPopup(e){
      if (window.BothyMapTools && window.BothyMapTools.shouldSuppressPopup()) return;
      const features = map.queryRenderedFeatures(e.point).filter(featureName).slice(0,5);
      if (!features.length) return;
      const f = features[0];
      popupAt(e.lngLat, featureName(f), featureKind(f));
    }

    function styleImageFallback(e){
      try {
        if (!map.hasImage(e.id)) map.addImage(e.id, {width:1, height:1, data:new Uint8Array([0,0,0,0])});
      } catch(_) {}
    }

    function enhanceSelects(){
      for (const select of [els.lang, els.theme, els.icons]) {
        if (select) { select.classList.remove('cyber-native-select'); select.dataset.enhanced = 'native'; }
      }
    }

    const spriteCache = { theme: null, json: null, url: null, image: null, ready: false };
    const poiMarkers = [];
    let markerUpdateTimer = null;
    function removePoiMarkers(){ while (poiMarkers.length) { try { poiMarkers.pop().remove(); } catch(e) {} } }
    async function loadSpriteSheet(){
      if (spriteCache.ready && spriteCache.theme === theme) return spriteCache;
      spriteCache.theme = theme; spriteCache.ready = false; spriteCache.url = VENDOR + '/basemaps-assets/sprites/v4/' + theme + '.png';
      const res = await fetch(VENDOR + '/basemaps-assets/sprites/v4/' + theme + '.json?ts=' + Date.now(), {cache:'no-store'});
      if (!res.ok) throw new Error('Could not load sprite JSON: ' + res.status);
      spriteCache.json = await res.json(); spriteCache.image = new Image(); spriteCache.image.src = spriteCache.url;
      await new Promise(resolve => { spriteCache.image.onload = resolve; spriteCache.image.onerror = resolve; }); spriteCache.ready = true; return spriteCache;
    }
    function firstSprite(names){ if (!spriteCache.json) return null; for (const name of names) if (spriteCache.json[name]) return name; return null; }
    function iconNameForFeature(f){
      const p = f.properties || {}; const k = String(p.kind || p.kind_detail || p.class || p.shop || p.amenity || p.tourism || p.leisure || '').toLowerCase();
      const c=[]; const add=(...xs)=>c.push(...xs.filter(Boolean));
      if (/restaurant|food_court/.test(k)) add('restaurant');
      if (/fast_food/.test(k)) add('fast_food','restaurant');
      if (/cafe|coffee|bakery|ice_cream/.test(k)) add('cafe');
      if (/bar|pub|biergarten/.test(k)) add('bar','cafe');
      if (/supermarket|grocery|convenience|mall|department_store/.test(k)) add('supermarket','convenience');
      if (/clothes|fashion|shoes|jewelry/.test(k)) add('clothes','supermarket');
      if (/book|library/.test(k)) add('library','books');
      if (/museum/.test(k)) add('museum');
      if (/theatre|cinema/.test(k)) add('theatre');
      if (/post/.test(k)) add('post_office');
      if (/toilet/.test(k)) add('toilets');
      if (/drinking_water|water/.test(k)) add('drinking_water');
      if (/school|college/.test(k)) add('school');
      if (/university/.test(k)) add('university','school');
      if (/station|train/.test(k)) add('train_station');
      if (/bus/.test(k)) add('bus_stop');
      if (/park/.test(k)) add('park');
      if (/garden/.test(k)) add('garden','park');
      if (/hospital|clinic|doctor|pharmacy|dentist/.test(k)) add('hospital','pharmacy');
      add(k,'attraction','circle'); return firstSprite(c);
    }
    function makeSpriteElement(iconName, scale){
      const meta = spriteCache.json && spriteCache.json[iconName]; if (!meta) return null;
      const el=document.createElement('div'); el.className='poi-sprite-marker'; const w=meta.width||16, h=meta.height||16;
      el.style.width=w+'px'; el.style.height=h+'px'; el.style.backgroundImage='url("'+spriteCache.url+'")'; el.style.backgroundRepeat='no-repeat'; el.style.backgroundPosition='-'+(meta.x||0)+'px -'+(meta.y||0)+'px';
      if (spriteCache.image && spriteCache.image.naturalWidth) el.style.backgroundSize=spriteCache.image.naturalWidth+'px '+spriteCache.image.naturalHeight+'px'; el.style.transform='scale('+scale+')'; return el;
    }
    function updatePoiSpriteMarkers(){
      clearTimeout(markerUpdateTimer); markerUpdateTimer=setTimeout(async()=>{
        if (!map || !map.isStyleLoaded()) return; removePoiMarkers(); if (iconMode === 'normal') return; const zoom=map.getZoom(); const minZoom=iconMode==='max'?13.0:14.0; if (zoom < minZoom) return;
        try { await loadSpriteSheet(); } catch(e) { console.warn(e); return; }
        const maxMarkers=iconMode==='max'?260:150; const scale=iconMode==='max'?1.22:1.05; const seen=new Set(); const features=map.queryRenderedFeatures().filter(f => ['pois','poi'].includes(String(f.sourceLayer || '').toLowerCase()));
        for (const f of features) {
          if (poiMarkers.length >= maxMarkers) break; const name=featureName(f); if (!name) continue; const coord=centerOfGeometry(f.geometry); if (!coord || !Number.isFinite(coord[0]) || !Number.isFinite(coord[1])) continue; const iconName=iconNameForFeature(f); if (!iconName) continue;
          const key=iconName+'|'+coord[0].toFixed(5)+'|'+coord[1].toFixed(5)+'|'+name; if (seen.has(key)) continue; seen.add(key); const el=makeSpriteElement(iconName, scale); if (!el) continue; el.title=name; el.addEventListener('click', (event)=>{ event.stopPropagation(); popupAt(coord, name, featureKind(f)); }); poiMarkers.push(new maplibregl.Marker({element:el, anchor:'center'}).setLngLat(coord).addTo(map));
        }
        console.log('Bothy sprite POI markers:', poiMarkers.length, 'mode:', iconMode);
      }, 120);
    }

    function applyIconMode(){
      if (!map || !map.getStyle) return;
      updatePoiSpriteMarkers();
      if (iconMode === 'normal') return;
      const style = map.getStyle();
      const layers = (style.layers || []).filter(l => l.type === 'symbol' && l.layout && l.layout['icon-image']);
      for (const layer of layers) {
        const id = String(layer.id || '').toLowerCase();
        if (/shield|road|highway|route|boundary/.test(id)) continue;
        try { map.setLayoutProperty(layer.id, 'icon-optional', true); } catch(e) {}
        try { map.setLayoutProperty(layer.id, 'text-optional', true); } catch(e) {}
        if (iconMode === 'more' || iconMode === 'max') {
          try { map.setLayoutProperty(layer.id, 'icon-allow-overlap', true); } catch(e) {}
        }
        if (iconMode === 'max') {
          try { map.setLayoutProperty(layer.id, 'icon-ignore-placement', true); } catch(e) {}
        }
      }
    }

    function visibleFeatures(){
      if (!map || !map.isStyleLoaded()) return [];
      const seen = new Set();
      const out = [];
      for (const f of map.queryRenderedFeatures()) {
        const name = featureName(f); if (!name) continue;
        const c = centerOfGeometry(f.geometry); if (!c) continue;
        const key = name + '|' + c[0].toFixed(5) + '|' + c[1].toFixed(5);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({name, kind:featureKind(f), coord:c});
      }
      return out;
    }
    function runSearch(){
      const q = els.search.value.trim().toLowerCase();
      if (!q) { els.results.classList.remove('show'); els.results.innerHTML=''; return; }
      const matches = visibleFeatures().filter(r => (r.name + ' ' + r.kind).toLowerCase().includes(q)).slice(0,35);
      els.results.innerHTML = matches.length ? matches.map((r,i) => '<div class="result" data-i="' + i + '"><strong>' + esc(r.name) + '</strong><span>' + esc(r.kind) + '</span></div>').join('') : `<div class="result"><strong>${MAP_COPY[interfaceLang()].noResult}</strong><span>${MAP_COPY[interfaceLang()].zoomHint}</span></div>`;
      els.results.classList.add('show');
      els.results.querySelectorAll('[data-i]').forEach(el => el.addEventListener('click', () => {
        const r = matches[Number(el.dataset.i)];
        map.flyTo({center:r.coord, zoom:Math.max(map.getZoom(), 16), duration:600});
        popupAt(r.coord, r.name, r.kind);
        els.results.classList.remove('show');
      }));
    }

    function info(){
      const layers = Array.from(sourceLayers).sort().join(', ') || 'metadata not available';
      const fieldInfo = window.BothyMapTools ? window.BothyMapTools.infoText() : 'preflight: unavailable';
      show('<h2>Map info</h2><pre>viewer: ' + VERSION + '\nfile: ' + esc(file) + '\nzoom: ' + esc(header?.minZoom) + ' - ' + esc(header?.maxZoom) + '\nbounds: ' + esc([header?.minLon, header?.minLat, header?.maxLon, header?.maxLat].join(',')) + '\nlayers: ' + esc(layers) + '\n' + esc(fieldInfo) + '</pre>');
    }

    function rebuildStyle(){
      if (!map) return;
      map.setStyle(makeStyle());
      setTimeout(applyIconMode, 500);
    }

    // A fresh install has no map file yet: say where it goes instead of showing a setup error.
    async function showNoMap(known){
      let path = known || '';
      if (!path) try { path = ((await (await fetch('/api/status', {cache: 'no-store'})).json()).map_data || {}).path || ''; } catch (e) {}
      const where = path ? '<code>' + esc(path) + '</code>' : 'maps/pmtiles/basemap.pmtiles in your content folder';
      const de = document.documentElement.lang === 'de';
      show(de
        ? '<h2>Noch keine Karte</h2><p>Bothy zeigt Karten aus einer PMTiles-Datei, die du selbst hinzufügst. Am einfachsten schneidest du im Terminal ein Land aus der freien Protomaps-Weltkarte aus: <code>sudo bothy content map germany</code> (alle Namen: <code>bothy content map --list</code>). Oder kopiere eine Karte nach ' + where + ' und lade die Seite neu.</p>'
        : '<h2>No map yet</h2><p>Bothy shows maps from a PMTiles file you add yourself. The easiest way is to cut a country from the free Protomaps world map in the Terminal: <code>sudo bothy content map germany</code> (all names: <code>bothy content map --list</code>). Or copy a map to ' + where + ' and reload this page.</p>');
    }

    async function boot(){
      show('<h2>Loading map</h2><p>Loading local PMTiles map viewer…</p>');
      if (file === DEFAULT_FILE) {
        // Ask the deck first, so a missing map isn't requested (and logged as an error) at all.
        try {
          const status = async q => (await (await fetch('/api/status' + q, {cache: 'no-store'})).json()).map_data || {};
          let mapData = await status('');
          // The status is cached for a few minutes; confirm with a fresh check before saying there's no map.
          if (mapData.exists === false) mapData = await status('?fresh=1');
          if (mapData.exists === false) { showNoMap(mapData.path); return; }
        } catch (e) {}
      }
      try {
        if (window.BothyMapTools) await window.BothyMapTools.preflight(file);
        await loadLibraries();
        await initPmtiles();
        map = new maplibregl.Map({
          container: 'map',
          style: makeStyle(),
          center: [header.centerLon || 10, header.centerLat || 51],
          zoom: Math.max(4, Math.min(13, header.centerZoom || 6)),
          hash: true,
          attributionControl: true
        });
        window.bothyMap = map;
        if (window.BothyMapTools) window.BothyMapTools.attach(map);
        map.addControl(new maplibregl.NavigationControl(), 'top-right');
        map.addControl(new maplibregl.ScaleControl({maxWidth:140, unit:'metric'}), 'bottom-left');
        map.on('load', () => { hide(); fit(false); setTimeout(applyIconMode, 500); setTimeout(updatePoiSpriteMarkers, 900); });
        map.on('style.load', () => { setTimeout(applyIconMode, 500); setTimeout(updatePoiSpriteMarkers, 900); });
        map.on('styleimagemissing', styleImageFallback);
        map.on('click', clickPopup);
        map.on('moveend', updatePoiSpriteMarkers);
        map.on('zoomend', updatePoiSpriteMarkers);
        map.on('idle', updatePoiSpriteMarkers);
        map.on('error', e => console.warn('MapLibre error', e?.error || e));
      } catch (err) {
        if (/HTTP 404/.test(String(err && err.message))) { showNoMap(); return; }
        show('<h2>Map setup incomplete</h2><p>' + esc(err.message || err) + '</p><pre>Check:\nls -lh /data/maps/pmtiles/basemap.pmtiles\ncurl -I http://localhost/maps/assets/vendor/maplibre-gl.js\ncurl -I http://localhost/maps/assets/vendor/basemaps.js\ncurl -I http://localhost/maps/files/pmtiles/basemap.pmtiles</pre>');
      }
    }

    els.searchBtn.addEventListener('click', runSearch);
    els.search.addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(); });
    els.lang.addEventListener('change', () => { lang = els.lang.value; localStorage.setItem('bothy.map.lang', lang); rebuildStyle(); });
    els.theme.addEventListener('change', () => { theme = els.theme.value; localStorage.setItem('bothy.map.theme', theme); rebuildStyle(); });
    els.icons.addEventListener('change', () => { iconMode = els.icons.value; localStorage.setItem('bothy.map.icons', iconMode); rebuildStyle(); });
    els.fit.addEventListener('click', () => fit(true));
    els.info.addEventListener('click', info);

    boot();
