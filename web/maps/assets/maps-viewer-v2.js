/* BOTHY_MAP_VIEWER_EXTERNAL_V2 */
const VERSION = 'bothy-ui-v3-map';
    const DEFAULT_FILE = '/maps/files/pmtiles/basemap.pmtiles';
    const VENDOR = '/maps/assets/vendor';

    let map, protocol, header, metadata = {}, sourceLayers = new Set();
    const explicitFile = new URLSearchParams(location.search).get('file');
    let file = explicitFile || DEFAULT_FILE;
    let lang = interfaceLang();
    let theme = localStorage.getItem('bothy.map.theme') || 'dark';
    let iconMode = localStorage.getItem('bothy.map.icons') || new URLSearchParams(location.search).get('icons') || 'max';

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
      const language = interfaceLang();
      const c=MAP_COPY[language];
      setLabelLanguage(language);
      const title=document.querySelector('.control-title');if(title&&title.firstChild)title.firstChild.nodeValue=c.title+' ';
      els.search.placeholder=c.search;els.search.title=c.searchTitle;els.searchBtn.textContent=c.searchButton;
      els.lang.title=c.labelLanguage;els.theme.title=c.theme;els.icons.title=c.icons;
      const options=(select,values)=>Array.from(select.options).forEach((option,index)=>{if(values[index])option.textContent=values[index];});
      const languageLabels = {local: c.local, en: c.english, de: c.german};
      for (const option of els.lang.options) option.textContent = languageLabels[option.value];
      options(els.theme,[c.dark,c.light,c.grayscale]);options(els.icons,[c.iconsNormal,c.iconsMore,c.iconsMax]);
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
    function featureKind(f, includeLayer = true){
      const p = f.properties || {};
      return [p.kind, p.kind_detail, p.class, includeLayer ? f.sourceLayer : ''].filter(Boolean).join(' / ');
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
    function popupAt(lngLat, title, category){
      const label = category === 'bus_stop' && interfaceLang() === 'de'
        ? 'Bushaltestelle'
        : category.replace(/_/g, ' ').replace(/^./, char => char.toUpperCase());
      const type = label ? '<div class="popup-sub">' + esc(label) + '</div>' : '';
      new maplibregl.Popup({maxWidth:'380px'})
        .setLngLat(lngLat)
        .setHTML('<div class="popup-title">' + esc(title || 'Map feature') + '</div>' + type)
        .addTo(map);
    }
    function clickPopup(e){
      if (window.BothyMapTools && window.BothyMapTools.shouldSuppressPopup()) return;
      const features = map.queryRenderedFeatures(e.point).filter(featureName).slice(0,5);
      if (!features.length) return;
      const f = features[0];
      popupAt(e.lngLat, featureName(f), featureKind(f, false));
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

    let spriteCache;
    const poiMarkers = new Map();
    let markerUpdateTimer;
    let markerRevision = 0;
    let markerSettings;
    let markerZoom;

    function removePoiMarkers(){
      for (const marker of poiMarkers.values()) marker.remove();
      poiMarkers.clear();
    }

    async function loadSpriteSheet(){
      if (spriteCache?.theme === theme) return spriteCache.promise;
      const base = VENDOR + '/basemaps-assets/sprites/v4/' + theme;
      const url = base + '.png';
      const promise = (async () => {
        const response = await fetch(base + '.json');
        if (!response.ok) throw new Error('Could not load sprite JSON: ' + response.status);
        const json = await response.json();
        const image = new Image();
        image.src = url;
        await image.decode();
        return {json, url, image};
      })();
      spriteCache = {theme, promise};
      try {
        return await promise;
      } catch (error) {
        if (spriteCache.promise === promise) spriteCache = null;
        throw error;
      }
    }
    function iconNameForFeature(f, sprites){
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
      add(k,'attraction','circle'); return c.find(name => sprites[name]);
    }
    function makeSpriteElement(iconName, sprites){
      const meta = sprites.json[iconName]; if (!meta) return null;
      const el=document.createElement('div'); el.className='poi-sprite-marker'; const w=meta.width||16, h=meta.height||16;
      // Scaling this element also scales MapLibre's translation from the map origin.
      el.style.setProperty('scale', 'none', 'important');
      el.style.width=w+'px'; el.style.height=h+'px'; el.style.backgroundImage='url("'+sprites.url+'")'; el.style.backgroundRepeat='no-repeat'; el.style.backgroundPosition='-'+(meta.x||0)+'px -'+(meta.y||0)+'px';
      el.style.backgroundSize = sprites.image.naturalWidth + 'px ' + sprites.image.naturalHeight + 'px';
      return el;
    }
    function updatePoiSpriteMarkers(){
      clearTimeout(markerUpdateTimer);
      const revision = ++markerRevision;
      markerUpdateTimer = setTimeout(async () => {
        if (!map || !map.isStyleLoaded() || map.isMoving()) return;
        const settings = [theme, iconMode, lang].join('|');
        const zoom = map.getZoom();
        const minZoom = iconMode === 'max' ? 13 : 14;
        if (iconMode === 'normal' || zoom < minZoom) {
          removePoiMarkers();
          return;
        }

        let sprites;
        try { sprites = await loadSpriteSheet(); }
        catch (error) { console.warn(error); return; }
        if (revision !== markerRevision || !map.isStyleLoaded() || map.isMoving() ||
            settings !== [theme, iconMode, lang].join('|') || zoom !== map.getZoom()) return;

        const level = Math.floor(zoom);
        if (markerSettings !== settings) {
          removePoiMarkers();
          markerSettings = settings;
        }

        const layers = map.getStyle().layers
          .filter(layer => ['pois', 'poi'].includes(layer['source-layer']))
          .map(layer => layer.id);
        const features = layers.length ? map.queryRenderedFeatures({layers}) : [];
        const candidates = new Map();
        for (const feature of features) {
          const name = featureName(feature);
          if (!name) continue;
          const coord = centerOfGeometry(feature.geometry);
          const icon = iconNameForFeature(feature, sprites.json);
          if (!coord || !coord.every(Number.isFinite) || !icon) continue;
          const locationKey = feature.id || coord.map(value => value.toFixed(5)).join(',');
          const key = [feature.sourceLayer, icon, locationKey, name].join('|');
          if (!candidates.has(key)) candidates.set(key, {name, coord, icon, feature});
        }

        // Keep visible markers during a pan, even if label placement briefly hides their source symbol.
        const canvas = map.getCanvas();
        for (const [key, marker] of poiMarkers) {
          const {x, y} = map.project(marker.getLngLat());
          const inView = x >= -24 && y >= -24 && x <= canvas.clientWidth + 24 && y <= canvas.clientHeight + 24;
          if (inView && (markerZoom === level || candidates.has(key))) continue;
          marker.remove();
          poiMarkers.delete(key);
        }
        markerZoom = level;

        const limit = iconMode === 'max' ? 260 : 150;
        for (const [key, {name, coord, icon, feature}] of candidates) {
          if (poiMarkers.size >= limit) break;
          if (poiMarkers.has(key)) continue;
          const element = makeSpriteElement(icon, sprites);
          if (!element) continue;
          const category = featureKind(feature, false);
          element.title = name;
          element.addEventListener('click', event => {
            event.stopPropagation();
            popupAt(coord, name, category);
          });
          const marker = new maplibregl.Marker({element, anchor:'center'}).setLngLat(coord).addTo(map);
          poiMarkers.set(key, marker);
        }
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
        out.push({name, kind:featureKind(f), category:featureKind(f, false), coord:c});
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
        popupAt(r.coord, r.name, r.category);
        els.results.classList.remove('show');
      }));
    }

    function info(){
      const layers = Array.from(sourceLayers).sort().join(', ') || 'metadata not available';
      const fieldInfo = window.BothyMapTools ? window.BothyMapTools.infoText() : 'preflight: unavailable';
      show('<h2>Map info</h2><pre>viewer: ' + VERSION + '\nfile: ' + esc(file) + '\nzoom: ' + esc(header?.minZoom) + ' - ' + esc(header?.maxZoom) + '\nbounds: ' + esc([header?.minLon, header?.minLat, header?.maxLon, header?.maxLat].join(',')) + '\nlayers: ' + esc(layers) + '\n' + esc(fieldInfo) + '</pre>');
    }

    function setLabelLanguage(language){
      els.lang.value = language;
      if (lang === language) return;
      lang = language;
      rebuildStyle();
    }

    function rebuildStyle(){
      if (!map) return;
      map.setStyle(makeStyle());
      setTimeout(applyIconMode, 500);
    }

    function showNoMap(){
      show(interfaceLang() === 'de'
        ? '<h2>Noch keine Karte geöffnet</h2><p>Wähle eine gespeicherte Karte oder lade eine Region für die Offline-Nutzung herunter.</p><button type="button" class="primary" data-map-library-open>Offline-Karten</button>'
        : '<h2>No map open</h2><p>Choose a saved map or download a region to use offline.</p><button type="button" class="primary" data-map-library-open>Offline maps</button>');
    }

    async function boot(){
      show('<h2>Loading map</h2><p>Loading local PMTiles map viewer…</p>');
      try {
        if (!explicitFile && window.BothyMapLibrary) {
          file = await window.BothyMapLibrary.initialFile();
          if (!file) { showNoMap(); return; }
        }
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
        map.on('idle', updatePoiSpriteMarkers);
        map.on('error', e => console.warn('MapLibre error', e?.error || e));
      } catch (err) {
        if (/HTTP (403|404)/.test(String(err && err.message))) { showNoMap(); return; }
        show('<h2>Map setup incomplete</h2><p>' + esc(err.message || err) + '</p><pre>Check:\nls -lh /data/maps/pmtiles/basemap.pmtiles\ncurl -I http://localhost/maps/assets/vendor/maplibre-gl.js\ncurl -I http://localhost/maps/assets/vendor/basemaps.js\ncurl -I http://localhost/maps/files/pmtiles/basemap.pmtiles</pre>');
      }
    }

    els.searchBtn.addEventListener('click', runSearch);
    els.search.addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(); });
    els.lang.addEventListener('change', () => setLabelLanguage(els.lang.value));
    els.theme.addEventListener('change', () => { theme = els.theme.value; localStorage.setItem('bothy.map.theme', theme); rebuildStyle(); });
    els.icons.addEventListener('change', () => { iconMode = els.icons.value; localStorage.setItem('bothy.map.icons', iconMode); rebuildStyle(); });
    els.fit.addEventListener('click', () => fit(true));
    els.info.addEventListener('click', info);

    boot();
