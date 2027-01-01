/* BOTHY_MAP_VIEWER_EXTERNAL_V2 */
const VERSION = 'bothy-ui-v3-map';
    const DEFAULT_FILE = '/maps/files/pmtiles/basemap.pmtiles';
    const VENDOR = '/maps/assets/vendor';

    let map, protocol, header, metadata = {}, sourceLayers = new Set();
    const explicitFile = new URLSearchParams(location.search).get('file');
    let file = explicitFile || DEFAULT_FILE;
    let lang = interfaceLang();
    // Rugged, Ranger, Signal and Hearth each have a map theme of their own ("rugged", "ranger" …: coloured from the
    // page's theme) and keep their choice apart from Classic's, so switching designs brings back each one's map.
    const OWN_MAPS = { rugged: 'Rugged', ranger: 'Ranger', signal: 'Signal', hearth: 'Hearth' };
    const ownMap = () => {
      const design = document.documentElement.getAttribute('data-bothy-design');
      return Object.prototype.hasOwnProperty.call(OWN_MAPS, design) ? design : '';
    };
    const themeKey = () => ownMap() ? 'bothy.map.theme.' + ownMap() : 'bothy.map.theme';
    const savedTheme = () => {
      const saved = localStorage.getItem(themeKey());
      const known = ['dark', 'light'].concat(ownMap() ? [ownMap()] : []);
      if (known.includes(saved)) return saved;
      // Nothing picked yet: Classic's light themes (Stone, Snow) start with the light map.
      return ownMap() || (/^(stone|snow)$/.test(document.documentElement.getAttribute('data-bothy-theme') || '') ? 'light' : 'dark');
    };
    let theme = savedTheme();
    let iconMode = localStorage.getItem('bothy.map.icons') || new URLSearchParams(location.search).get('icons') || 'max';

    const els = {
      msg: document.getElementById('message'),
      results: document.getElementById('searchResults'),
      search: document.getElementById('searchInput'),
      searchBtn: document.getElementById('searchBtn'),
      lang: document.getElementById('langSelect'),
      theme: document.getElementById('themeSelect'),
      icons: document.getElementById('iconSelect'),
      fit: document.getElementById('fitBtn')
    };
    function themeOptions(){
      for (const id of Object.keys(OWN_MAPS)) {
        let option = els.theme.querySelector('option[value="' + id + '"]');
        if (ownMap() === id && !option) {
          option = document.createElement('option');
          option.value = id;
          option.textContent = OWN_MAPS[id];
          els.theme.prepend(option);
        } else if (ownMap() !== id && option) option.remove();
      }
      els.theme.value = theme;
    }
    themeOptions();
    els.lang.value = lang; els.icons.value = iconMode;
    enhanceSelects();
    const MAP_COPY={
      en:{title:'Offline Map',checking:'Checking map…',search:'Search visible area / loaded places',searchTitle:'Searches only map features currently loaded in the visible area',searchButton:'Search',labelLanguage:'Label language',local:'Local names',english:'English',german:'German',theme:'Map theme',rugged:'Rugged',dark:'Dark',light:'Light',grayscale:'Grayscale',icons:'POI icons',iconsNormal:'Icons normal',iconsMore:'Icons more',iconsMax:'Icons max',fit:'Fit',waypoints:'Waypoints',noResult:'No loaded feature found',zoomHint:'Zoom in and wait for labels/POIs to load, then search again.'},
      de:{title:'Offline-Karte',checking:'Karte wird geprüft…',search:'Sichtbaren Bereich / geladene Orte durchsuchen',searchTitle:'Durchsucht nur Kartenmerkmale, die im sichtbaren Bereich geladen sind',searchButton:'Suchen',labelLanguage:'Beschriftungssprache',local:'Lokale Namen',english:'Englisch',german:'Deutsch',theme:'Kartendesign',rugged:'Rugged',dark:'Dunkel',light:'Hell',grayscale:'Graustufen',icons:'POI-Symbole',iconsNormal:'Symbole normal',iconsMore:'Mehr Symbole',iconsMax:'Maximale Symbole',fit:'Einpassen',waypoints:'Wegpunkte',noResult:'Kein geladenes Merkmal gefunden',zoomHint:'Hineinzoomen und auf Beschriftungen/POIs warten, dann erneut suchen.'}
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
      for (const option of els.theme.options) if (c[option.value]) option.textContent = c[option.value];
      options(els.icons,[c.iconsNormal,c.iconsMore,c.iconsMax]);
      els.fit.textContent=c.fit;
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

    // The Rugged and Ranger maps: drawn from the page's own colours (rugged.css, ranger.css), so they follow the
    // theme (Field kit, Night signal, Whiteout, Red light; Forest, Daylight, Starlight) and the accent. Land is the page's surface, water a cool shade of
    // it, green areas a touch of the "ok" colour, roads lines of the text colour, the big roads in the accent;
    // labels in the text colours with a halo of the page's ground. Red light and Starlight stay red: water and green
    // areas are shades of red too. Ranger's is a trail map: bluer water and greener woods. Signal's is all in its
    // theme's one colour, like Red light's red. Hearth's is in its wools: a loch blue, mossy woods; red under Ember.
    function cssColour(name, fallback){
      const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const probe = document.createElement('canvas').getContext('2d');
      probe.fillStyle = '#000'; probe.fillStyle = value || fallback;
      const hex = /^#[0-9a-f]{6}$/i.test(probe.fillStyle) ? probe.fillStyle : fallback;
      return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    }
    function mix(a, b, t){
      return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
    }
    function ownFlavor(){
      const themeName = document.documentElement.getAttribute('data-bothy-theme');
      const red = themeName === 'redlight' || themeName === 'starlight' || themeName === 'ember' || theme === 'signal';
      const light = themeName === 'whiteout' || themeName === 'daylight' || themeName === 'birch';
      const trail = theme === 'ranger' ? 1.6 : theme === 'hearth' ? 1.3 : 1;
      const bg = cssColour('--cab-bg', '#0D0F0B'), land = cssColour('--cab-surface', '#151912');
      const ink = cssColour('--cab-ink', '#E6E8DC'), muted = cssColour('--cab-muted0', '#A3A996');
      const faint = cssColour('--cab-faint', '#6F7763'), edge = cssColour('--cab-edge0', '#3A4431');
      const accent = cssColour('--cab-accent', '#F5A524'), ok = cssColour('--cab-ok', '#8BD450');
      const blue = red ? ink : theme === 'ranger' ? (light ? [70, 130, 180] : [127, 182, 224]) : theme === 'hearth' ? (light ? [84, 130, 158] : [104, 148, 182]) : (light ? [74, 128, 150] : [62, 120, 140]);
      const green = red ? ink : ok;
      const at = (colour, t) => mix(land, colour, t);
      const water = at(blue, red ? .12 : light ? .32 : .26), park = at(green, (light ? .16 : .1) * trail), wood = at(green, (light ? .22 : .14) * trail);
      const minor = at(ink, light ? .22 : .16), major = at(ink, light ? .34 : .26), highway = at(accent, light ? .7 : .55);
      const casing = mix(bg, ink, light ? .12 : 0), tunnel = at(ink, .1), halo = mix(bg, land, .5);
      const flavor = Object.assign({}, basemaps.namedFlavor(light ? 'light' : 'dark'), {
        background: mix(bg, ink, .02), earth: mix(land, bg, .35), park_a: park, park_b: park, wood_a: wood, wood_b: wood,
        scrub_a: park, scrub_b: park, hospital: at(ink, .05), industrial: at(ink, .04), school: at(ink, .05),
        pedestrian: at(ink, .07), glacier: at(ink, .12), sand: at(accent, .06), beach: at(accent, .08), aerodrome: at(ink, .06),
        runway: at(ink, .18), water, zoo: park, military: at(accent, .05), pier: minor, buildings: at(ink, light ? .1 : .08),
        railway: mix(land, ink, .42), boundaries: mix(land, muted, .7),
        other: minor, minor_service: minor, minor_a: minor, minor_b: minor, link: major, major, highway,
        bridges_other: minor, bridges_minor: minor, bridges_link: major, bridges_major: major, bridges_highway: highway,
        tunnel_other: tunnel, tunnel_minor: tunnel, tunnel_link: tunnel, tunnel_major: tunnel, tunnel_highway: tunnel,
        roads_label_minor: mix(land, muted, .85), roads_label_minor_halo: halo, roads_label_major: mix(land, ink, .8),
        roads_label_major_halo: halo, ocean_label: mix(land, blue, .75), subplace_label: mix(land, muted, .9),
        subplace_label_halo: halo, city_label: mix(land, ink, .95), city_label_halo: halo, state_label: mix(land, faint, .9),
        state_label_halo: halo, country_label: mix(land, muted, .9), address_label: mix(land, faint, .95), address_label_halo: halo
      });
      for (const key of Object.keys(flavor)) if (/_casing/.test(key)) flavor[key] = casing;
      flavor.landcover = {
        grassland: at(green, .07), barren: at(accent, .04), urban_area: at(ink, .03), farmland: at(green, .05),
        glacier: at(ink, .12), scrub: at(green, .08), forest: wood
      };
      if (red) flavor.pois = Object.fromEntries(Object.keys(flavor.pois || {}).map(key => [key, mix(land, ink, .9)]));
      return flavor;
    }
    // Under Red light and Starlight, rugged.css and ranger.css pass the map and its markers through this filter:
    // every colour becomes the red of the same brightness (the themes' own red, #FF7A6B, stays as it is), so
    // coloured place icons turn red without lighting up the rest of the map.
    // Signal does the same in its theme's colour (#bothy-glow, made again when the theme changes).
    function glowFilter(){
      const hex = cssColour('--cab-ink', '#FFB000'), c = Array.isArray(hex) ? hex.map(v => v / 255) : [1, .69, 0];
      const w = [.2126, .7152, .0722], k = 1 / Math.max(.05, w.reduce((sum, v, i) => sum + v * c[i], 0));
      const row = (ci) => w.map(v => (v * k * ci).toFixed(3)).join(' ') + ' 0 0';
      let svg = document.getElementById('bothy-glow-svg');
      if (!svg) {
        svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.id = 'bothy-glow-svg';
        svg.setAttribute('aria-hidden', 'true');
        svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
        document.body.appendChild(svg);
      }
      svg.innerHTML = '<filter id="bothy-glow" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="' +
        row(c[0]) + '  ' + row(c[1]) + '  ' + row(c[2]) + '  0 0 0 1 0"/></filter>';
    }
    function addRedLightFilter(){
      glowFilter();
      if (document.getElementById('bothy-redlight')) return;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
      svg.innerHTML = '<filter id="bothy-redlight" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="' +
        '.363 1.22 .123 0 0  .173 .583 .059 0 0  .152 .512 .052 0 0  0 0 0 1 0"/></filter>';
      document.body.appendChild(svg);
    }
    function spriteName(){ return OWN_MAPS[theme] ? (/^(whiteout|daylight|birch)$/.test(document.documentElement.getAttribute('data-bothy-theme')) ? 'light' : 'dark') : theme; }

    // The library only draws names when it is given a language. For "Local names" it gets English, and then every name
    // is swapped for the one used in the place itself. Some places have up to three, each in its own script.
    function withLocalNames(layer){
      const field = layer.layout?.['text-field'];
      if (!field || !JSON.stringify(field).includes('"name')) return layer;
      const font = layer.layout['text-font'];
      const ownFont = font.length === 1 ? ['literal', font] : font;
      const text = key => ['to-string', ['coalesce', ['get', 'pgf:' + key], ['get', key]]];
      const canDraw = key => ['all', ['has', key], ['any', ['has', 'pgf:' + key], ['is-supported-script', ['to-string', ['get', key]]]]];
      const fontFor = script => ({ 'text-font': ['case', ['==', ['get', script], 'Devanagari'], ['literal', ['Noto Sans Devanagari Regular v1']], ownFont] });
      const names = ['format',
        ['case', canDraw('name'), text('name'), ['to-string', ['get', 'name:en']]], fontFor('script'),
        ['case', canDraw('name2'), ['concat', '\n', text('name2')], ''], fontFor('script2'),
        ['case', canDraw('name3'), ['concat', '\n', text('name3')], ''], fontFor('script3')];
      // Regions show a short code until zoom 6.
      const textField = field[0] === 'step' ? [...field.slice(0, 4), names] : names;
      return { ...layer, layout: { ...layer.layout, 'text-field': textField } };
    }

    function makeStyle(){
      const local = lang === 'local';
      const layers = basemaps.layers('protomaps', OWN_MAPS[theme] ? ownFlavor() : basemaps.namedFlavor(theme), { lang: local ? 'en' : lang });
      return {
        version: 8,
        glyphs: VENDOR + '/basemaps-assets/fonts/{fontstack}/{range}.pbf',
        sprite: VENDOR + '/basemaps-assets/sprites/v4/' + spriteName(),
        sources: {
          protomaps: {
            type: 'vector',
            url: 'pmtiles://' + file,
            attribution: 'Protomaps © OpenStreetMap'
          }
        },
        layers: local ? layers.map(withLocalNames) : layers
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
        // The place icons are drawn as markers (updatePoiSpriteMarkers). Their empty stand-ins on the map are just as
        // big, so names keep clear of them. Road shields, arrows and town dots stay a point.
        const size = /[-:]|^(arrow|capital|townspot)$/.test(e.id) ? 1 : 19;
        if (!map.hasImage(e.id)) map.addImage(e.id, {width:size, height:size, data:new Uint8Array(size * size * 4)});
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

    function removePoiMarkers(){
      for (const marker of poiMarkers.values()) marker.remove();
      poiMarkers.clear();
    }

    async function loadSpriteSheet(){
      const sprite = spriteName();
      if (spriteCache?.theme === sprite) return spriteCache.promise;
      const base = VENDOR + '/basemaps-assets/sprites/v4/' + sprite;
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
      spriteCache = {theme: sprite, promise};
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
        const settings = [theme, spriteName(), iconMode, lang].join('|');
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
            settings !== [theme, spriteName(), iconMode, lang].join('|') || zoom !== map.getZoom()) return;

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

        // The markers stay put while the map moves. Once it rests, the ones that lost their place to a name go.
        for (const [key, marker] of poiMarkers) {
          if (candidates.has(key)) continue;
          marker.remove();
          poiMarkers.delete(key);
        }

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
        try { map.setLayoutProperty(layer.id, 'text-optional', true); } catch(e) {}
        if (id === 'pois') {
          // An icon needs a place of its own, like a name: it never covers one, and later names keep clear of it.
          // Where there is no room for a place's name, its icon shows alone, and icons may overlap each other.
          try { map.setLayoutProperty(layer.id, 'icon-overlap', 'cooperative'); } catch(e) {}
          continue;
        }
        // A town's name counts more than its dot.
        try { map.setLayoutProperty(layer.id, 'icon-optional', true); } catch(e) {}
        try { map.setLayoutProperty(layer.id, 'icon-allow-overlap', true); } catch(e) {}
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
      show(interfaceLang() === 'de' ? '<h2>Karte wird geladen</h2><p>Die Offline-Karte wird geöffnet…</p>' : '<h2>Loading map</h2><p>Opening the offline map…</p>');
      try {
        if (!explicitFile && window.BothyMapLibrary) {
          file = await window.BothyMapLibrary.initialFile();
          if (!file) { showNoMap(); return; }
        }
        if (window.BothyMapTools) await window.BothyMapTools.preflight(file);
        await loadLibraries();
        await initPmtiles();
        addRedLightFilter();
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
        if (window.BothyMapPosition) window.BothyMapPosition.attach(map);
        if (window.BothyMapMesh) window.BothyMapMesh.attach(map);
        map.addControl(new maplibregl.ScaleControl({maxWidth:140, unit:'metric'}), 'bottom-left');
        map.on('load', () => { hide(); fit(false); setTimeout(applyIconMode, 500); setTimeout(updatePoiSpriteMarkers, 900); });
        map.on('style.load', () => { setTimeout(applyIconMode, 500); setTimeout(updatePoiSpriteMarkers, 900); });
        map.on('styleimagemissing', styleImageFallback);
        map.on('click', clickPopup);
        map.on('idle', updatePoiSpriteMarkers);
        map.on('error', e => console.warn('MapLibre error', e?.error || e));
      } catch (err) {
        if (/HTTP (403|404)/.test(String(err && err.message))) { showNoMap(); return; }
        const de = interfaceLang() === 'de', detail = String((err && err.message) || err);
        /* MapLibre's own error for a browser without WebGL is a block of JSON. */
        if (/webgl/i.test(detail)) {
          show(de ? '<h2>Karte kann nicht gezeichnet werden</h2><p>Dieser Browser unterstützt kein WebGL, oder es ist ausgeschaltet. Öffne die Karte in einem anderen Browser oder schalte die Hardwarebeschleunigung ein.</p>'
            : '<h2>The map can’t be drawn</h2><p>This browser has no WebGL, or it is turned off. Open the map in another browser, or turn on hardware acceleration.</p>');
          return;
        }
        show((de ? '<h2>Karte konnte nicht geladen werden</h2><p>' : '<h2>The map didn’t load</h2><p>') + esc(detail) + '</p><pre>' + (de ? 'Prüfen:' : 'Check:') + '\nls -lh /data/maps/pmtiles/basemap.pmtiles\ncurl -I http://localhost/maps/assets/vendor/maplibre-gl.js\ncurl -I http://localhost/maps/assets/vendor/basemaps.js\ncurl -I http://localhost/maps/files/pmtiles/basemap.pmtiles</pre>');
      }
    }

    els.searchBtn.addEventListener('click', runSearch);
    els.search.addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(); });
    els.lang.addEventListener('change', () => setLabelLanguage(els.lang.value));
    els.theme.addEventListener('change', () => { theme = els.theme.value; localStorage.setItem(themeKey(), theme); rebuildStyle(); });
    // Another design brings back that design's map theme; another Rugged, Ranger, Signal or Hearth theme or accent recolours
    // its map (and Signal's colour filter).
    let lookSeen = '';
    function lookNow(){ const root = document.documentElement; return [root.getAttribute('data-bothy-design'), root.getAttribute('data-bothy-theme'), getComputedStyle(root).getPropertyValue('--cab-accent').trim()].join('|'); }
    window.addEventListener('bothyLookChanged', () => {
      const now = lookNow();
      if (now === lookSeen) return;
      const before = theme;
      lookSeen = now;
      if (document.getElementById('bothy-glow-svg')) glowFilter();
      theme = savedTheme();
      themeOptions();
      applyMapCopy();
      if (OWN_MAPS[theme] || theme !== before) rebuildStyle();
    });
    lookSeen = lookNow();
    els.icons.addEventListener('change', () => { iconMode = els.icons.value; localStorage.setItem('bothy.map.icons', iconMode); rebuildStyle(); });
    els.fit.addEventListener('click', () => fit(true));

    boot();
