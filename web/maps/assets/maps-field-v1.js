// BOTHY_RELEASE3B_MAP_FIELD_TOOLS_V1
(function(root, factory){
  'use strict';
  const api = factory();
  if(root) root.BothyMapTools = api;
  if(typeof module === 'object' && module.exports) module.exports = api.__test;
})(typeof window !== 'undefined' ? window : null, function(){
  'use strict';

  const STORAGE_KEY = 'bothy.maps.waypoints.v1';
  const MAX_WAYPOINTS = 500;
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
  const SOURCE_ID = 'bothy-waypoints-v1';
  const LAYER_ID = 'bothy-waypoints-circles-v1';
  const HEADER_LENGTH = 127;
  let map = null;
  let capturing = false;
  let suppressPopupUntil = 0;
  let preflightResult = null;
  let waypoints = [];
  let dialog = null;
  let statusNode = null;
  let waypointButton = null;
  let fileInput = null;
  let importMode = null;
  let listNode = null;
  let dialogStatus = null;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const xmlEsc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[character]));

  function parsePmtilesHeader(input){
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const result = {ok:false, header_bytes:bytes.byteLength};
    if(bytes.byteLength < HEADER_LENGTH){
      result.error = `Map header is shorter than ${HEADER_LENGTH} bytes.`;
      return result;
    }
    const magic = String.fromCharCode(...bytes.slice(0, 7));
    if(magic !== 'PMTiles'){
      result.error = 'PMTiles signature is missing.';
      result.zero_filled_prefix = !bytes.slice(0, 64).some(value => value !== 0);
      return result;
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = view.getUint8(7);
    if(version !== 3){
      result.version = version;
      result.error = `Unsupported PMTiles version ${version}.`;
      return result;
    }
    const minZoom = view.getUint8(100);
    const maxZoom = view.getUint8(101);
    const bounds = [
      view.getInt32(102, true) / 1e7,
      view.getInt32(106, true) / 1e7,
      view.getInt32(110, true) / 1e7,
      view.getInt32(114, true) / 1e7
    ];
    const center = [view.getInt32(119, true) / 1e7, view.getInt32(123, true) / 1e7];
    const errors = [];
    if(minZoom > maxZoom || maxZoom > 30) errors.push('invalid zoom range');
    if(bounds[0] < -180 || bounds[2] > 180 || bounds[0] > bounds[2]) errors.push('invalid longitude bounds');
    if(bounds[1] < -90 || bounds[3] > 90 || bounds[1] > bounds[3]) errors.push('invalid latitude bounds');
    if(center[0] < -180 || center[0] > 180 || center[1] < -90 || center[1] > 90) errors.push('invalid center');
    return {
      ok: errors.length === 0,
      version,
      tile_type_code: view.getUint8(99),
      min_zoom:minZoom,
      max_zoom:maxZoom,
      bounds,
      center,
      center_zoom:view.getUint8(118),
      error:errors.join('; ')
    };
  }

  async function readPrefix(url, length){
    const response = await fetch(url, {cache:'no-store', headers:{Range:`bytes=0-${length - 1}`}});
    if(!response.ok && response.status !== 206) throw new Error(`Map file returned HTTP ${response.status}.`);
    if(response.body && response.body.getReader){
      const reader = response.body.getReader();
      const output = new Uint8Array(length);
      let offset = 0;
      try{
        while(offset < length){
          const part = await reader.read();
          if(part.done) break;
          const chunk = part.value || new Uint8Array(0);
          const take = Math.min(chunk.byteLength, length - offset);
          output.set(chunk.subarray(0, take), offset);
          offset += take;
        }
      }finally{
        try{ await reader.cancel(); }catch(_error){}
      }
      return output.subarray(0, offset);
    }
    const contentLength = Number(response.headers.get('content-length') || 0);
    if(contentLength > 1024 * 1024) throw new Error('The web server did not provide a safe header range response.');
    return new Uint8Array(await response.arrayBuffer()).subarray(0, length);
  }

  function setPreflightStatus(label, level, title){
    if(!statusNode) return;
    statusNode.textContent = label;
    statusNode.dataset.level = level;
    statusNode.title = title || label;
  }

  async function preflight(url){
    setPreflightStatus('Checking map…', 'checking', 'Reading the local PMTiles header');
    try{
      const bytes = await readPrefix(url, HEADER_LENGTH);
      const result = parsePmtilesHeader(bytes);
      if(!result.ok) throw new Error(result.error || 'Invalid PMTiles header.');
      result.url = url;
      preflightResult = result;
      setPreflightStatus(`Map ready · z${result.min_zoom}–${result.max_zoom}`, 'ready', `PMTiles v${result.version}; bounds ${result.bounds.join(', ')}`);
      return result;
    }catch(error){
      preflightResult = {ok:false, url, error:error.message || String(error)};
      setPreflightStatus('Map data error', 'error', preflightResult.error);
      throw error;
    }
  }

  function identifier(){
    if(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return `wp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function normalizeWaypoint(raw, fallbackIndex){
    if(!raw || typeof raw !== 'object') return null;
    const lon = Number(raw.lon ?? raw.longitude ?? (Array.isArray(raw.coordinates) ? raw.coordinates[0] : NaN));
    const lat = Number(raw.lat ?? raw.latitude ?? (Array.isArray(raw.coordinates) ? raw.coordinates[1] : NaN));
    if(!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) return null;
    const name = String(raw.name || raw.title || `Waypoint ${fallbackIndex + 1}`).replace(/\s+/g, ' ').trim().slice(0, 100) || `Waypoint ${fallbackIndex + 1}`;
    const note = String(raw.note || raw.description || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    const created = /^\d{4}-\d{2}-\d{2}T/.test(String(raw.created || '')) ? String(raw.created) : new Date().toISOString();
    return {id:String(raw.id || identifier()).slice(0, 120), name, note, lon, lat, created};
  }

  function loadWaypoints(){
    if(typeof localStorage === 'undefined') return [];
    try{
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"schema":1,"items":[]}');
      const source = Array.isArray(parsed) ? parsed : parsed.items;
      if(!Array.isArray(source)) return [];
      return source.slice(0, MAX_WAYPOINTS).map(normalizeWaypoint).filter(Boolean);
    }catch(_error){
      return [];
    }
  }

  function saveWaypoints(items = waypoints){
    if(typeof localStorage === 'undefined') return false;
    try{
      localStorage.setItem(STORAGE_KEY, JSON.stringify({schema:1, updated:new Date().toISOString(), items}));
      return true;
    }catch(error){
      setDialogStatus('Could not save waypoints in this browser profile: ' + (error.message || error), 'error');
      return false;
    }
  }

  function toFeatureCollection(items){
    return {
      type:'FeatureCollection',
      features:items.map(item => ({
        type:'Feature',
        id:item.id,
        properties:{id:item.id, name:item.name, note:item.note, created:item.created},
        geometry:{type:'Point', coordinates:[item.lon, item.lat]}
      }))
    };
  }

  function toGpx(items){
    const rows = items.map(item => [
      `  <wpt lat="${item.lat.toFixed(7)}" lon="${item.lon.toFixed(7)}">`,
      `    <name>${xmlEsc(item.name)}</name>`,
      item.note ? `    <desc>${xmlEsc(item.note)}</desc>` : '',
      item.created ? `    <time>${xmlEsc(item.created)}</time>` : '',
      '  </wpt>'
    ].filter(Boolean).join('\n')).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Bothy" xmlns="http://www.topografix.com/GPX/1/1">\n${rows}\n</gpx>\n`;
  }

  function parseGeoJson(value){
    const features = value && value.type === 'FeatureCollection' ? value.features : value && value.type === 'Feature' ? [value] : [];
    if(!Array.isArray(features)) return [];
    return features.slice(0, MAX_WAYPOINTS).map((feature, index) => {
      if(!feature || feature.geometry?.type !== 'Point' || !Array.isArray(feature.geometry.coordinates)) return null;
      return normalizeWaypoint({
        id:feature.id || feature.properties?.id,
        name:feature.properties?.name || feature.properties?.title,
        note:feature.properties?.note || feature.properties?.description,
        created:feature.properties?.created || feature.properties?.time,
        coordinates:feature.geometry.coordinates
      }, index);
    }).filter(Boolean);
  }

  function parseGpx(text){
    if(typeof DOMParser === 'undefined') return [];
    const documentValue = new DOMParser().parseFromString(text, 'application/xml');
    if(documentValue.querySelector('parsererror')) throw new Error('The GPX file is not valid XML.');
    let nodes = Array.from(documentValue.getElementsByTagNameNS('*', 'wpt'));
    if(!nodes.length) nodes = Array.from(documentValue.getElementsByTagName('wpt'));
    return nodes.slice(0, MAX_WAYPOINTS).map((node, index) => normalizeWaypoint({
      lat:node.getAttribute('lat'),
      lon:node.getAttribute('lon'),
      name:(node.getElementsByTagNameNS('*', 'name')[0] || node.getElementsByTagName('name')[0])?.textContent,
      note:(node.getElementsByTagNameNS('*', 'desc')[0] || node.getElementsByTagName('desc')[0])?.textContent,
      created:(node.getElementsByTagNameNS('*', 'time')[0] || node.getElementsByTagName('time')[0])?.textContent
    }, index)).filter(Boolean);
  }

  function download(name, type, content){
    const blob = new Blob([content], {type});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function updateSource(){
    if(!map) return;
    const data = toFeatureCollection(waypoints);
    const source = map.getSource(SOURCE_ID);
    if(source && typeof source.setData === 'function') source.setData(data);
    updateCount();
    renderList();
  }

  function ensureLayer(){
    if(!map || !map.isStyleLoaded()) return;
    try{
      if(!map.getSource(SOURCE_ID)) map.addSource(SOURCE_ID, {type:'geojson', data:toFeatureCollection(waypoints)});
      if(!map.getLayer(LAYER_ID)){
        map.addLayer({
          id:LAYER_ID,
          type:'circle',
          source:SOURCE_ID,
          paint:{
            'circle-radius':['interpolate',['linear'],['zoom'],4,4,12,6,18,9],
            'circle-color':'#68e5c5',
            'circle-stroke-color':'#061113',
            'circle-stroke-width':2,
            'circle-opacity':0.95
          }
        });
      }
      updateSource();
    }catch(error){
      setDialogStatus('Could not draw waypoints: ' + (error.message || error), 'error');
    }
  }

  function updateCount(){
    if(waypointButton) waypointButton.textContent = `Waypoints · ${waypoints.length}`;
    document.querySelectorAll('[data-map-waypoint-count]').forEach(node => { node.textContent = String(waypoints.length); });
  }

  function setDialogStatus(message, level){
    if(!dialogStatus) return;
    dialogStatus.textContent = message || '';
    dialogStatus.dataset.level = level || 'normal';
  }

  // BOTHY_MESH_SEND_V1: a waypoint as a Mesh message (name, position, and the note if it still fits).
  function waypointText(item){
    const base = `${item.name}: ${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}`;
    const full = item.note ? `${base} (${item.note})` : base;
    return window.BothyMeshSend && window.BothyMeshSend.fits(full) ? full : base;
  }
  function sendWaypoint(item){
    if(!window.BothyMeshSend || !window.BothyMeshSend.open(waypointText(item))) setDialogStatus(document.documentElement.lang === 'de' ? 'Der Name ist zu lang für eine Mesh-Nachricht.' : 'The name is too long for a Mesh message.', 'error');
  }

  function renderList(){
    if(!listNode) return;
    if(!waypoints.length){
      listNode.innerHTML = '<div class="map-waypoint-empty">No saved waypoints in this browser profile.</div>';
      return;
    }
    listNode.innerHTML = waypoints.map(item => `<article class="map-waypoint-row" data-waypoint-id="${esc(item.id)}"><div><strong>${esc(item.name)}</strong><span>${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}</span>${item.note ? `<small>${esc(item.note)}</small>` : ''}</div><div class="map-waypoint-row-actions"><button type="button" data-action="go">Go</button><button type="button" data-action="mesh">Mesh</button><button type="button" data-action="edit">Edit</button><button type="button" data-action="delete">Delete</button></div></article>`).join('');
    listNode.querySelectorAll('[data-waypoint-id]').forEach(row => {
      const item = waypoints.find(candidate => candidate.id === row.dataset.waypointId);
      if(!item) return;
      row.querySelector('[data-action="go"]')?.addEventListener('click', () => {
        map?.flyTo({center:[item.lon, item.lat], zoom:Math.max(map.getZoom(), 15), duration:600});
        dialog?.close();
      });
      row.querySelector('[data-action="edit"]')?.addEventListener('click', () => editWaypoint(item));
      row.querySelector('[data-action="mesh"]')?.addEventListener('click', () => sendWaypoint(item));
      row.querySelector('[data-action="delete"]')?.addEventListener('click', () => {
        if(confirm(`Delete “${item.name}”?`)){
          const next = waypoints.filter(candidate => candidate.id !== item.id);
          if(!saveWaypoints(next)) return;
          waypoints = next;
          updateSource();
          setDialogStatus('Waypoint deleted.', 'ready');
        }
      });
    });
  }

  function addWaypoint(lon, lat, suggestedName){
    if(waypoints.length >= MAX_WAYPOINTS){
      setDialogStatus(`The ${MAX_WAYPOINTS}-waypoint limit has been reached.`, 'error');
      return false;
    }
    const name = prompt('Waypoint name', suggestedName || `Waypoint ${waypoints.length + 1}`);
    if(name === null) return false;
    const item = normalizeWaypoint({name, lon, lat, created:new Date().toISOString()}, waypoints.length);
    if(!item) return false;
    const next = [...waypoints, item];
    if(!saveWaypoints(next)) return false;
    waypoints = next;
    updateSource();
    setDialogStatus('Waypoint saved in this browser profile.', 'ready');
    return true;
  }

  function editWaypoint(item){
    const name = prompt('Waypoint name', item.name);
    if(name === null) return;
    const note = prompt('Optional note', item.note || '');
    if(note === null) return;
    const normalized = normalizeWaypoint({...item, name, note}, 0);
    if(!normalized) return;
    const next = waypoints.map(candidate => candidate.id === item.id ? normalized : candidate);
    if(!saveWaypoints(next)) return;
    waypoints = next;
    updateSource();
    setDialogStatus('Waypoint updated.', 'ready');
  }

  async function importFile(file){
    if(!file) return;
    if(Number(file.size || 0) > MAX_IMPORT_BYTES) throw new Error('Import files are limited to 2 MB.');
    const text = await file.text();
    if(text.length > MAX_IMPORT_BYTES) throw new Error('Import files are limited to 2 MB.');
    let imported = [];
    if(/\.gpx$/i.test(file.name) || /<gpx[\s>]/i.test(text)){
      imported = parseGpx(text);
    }else{
      imported = parseGeoJson(JSON.parse(text));
    }
    if(!imported.length) throw new Error('No valid point waypoints were found.');
    const mode = importMode?.value || 'merge';
    if(mode === 'replace' && waypoints.length && !confirm(`Replace all ${waypoints.length} saved waypoints with this import?`)) return;
    const combined = mode === 'replace' ? imported : [...waypoints, ...imported];
    const unique = [];
    const seen = new Set();
    const seenIds = new Set();
    for(const rawItem of combined){
      const key = `${rawItem.name.toLowerCase()}|${rawItem.lon.toFixed(6)}|${rawItem.lat.toFixed(6)}`;
      if(seen.has(key)) continue;
      seen.add(key);
      const item = seenIds.has(rawItem.id) ? {...rawItem, id:identifier()} : rawItem;
      seenIds.add(item.id);
      unique.push(item);
      if(unique.length >= MAX_WAYPOINTS) break;
    }
    if(!saveWaypoints(unique)) return;
    waypoints = unique;
    updateSource();
    setDialogStatus(`${imported.length} waypoint${imported.length === 1 ? '' : 's'} imported (${mode}).`, 'ready');
  }

  function showDialog(){
    // "Add my position" only while the GPS receiver has a position (maps-position-v1.js).
    const gps = dialog?.querySelector('[data-waypoint-command="gps"]');
    if(gps) gps.hidden = !(typeof window !== 'undefined' && window.BothyMapPosition?.current());
    if(!dialog) return;
    renderList();
    setDialogStatus('Waypoints are saved in this browser. Export them to keep a backup.', 'normal');
    if(typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function createDialog(){
    if(typeof document === 'undefined' || dialog) return;
    dialog = document.createElement('dialog');
    dialog.id = 'mapWaypointDialog';
    dialog.className = 'map-waypoint-dialog';
    dialog.setAttribute('aria-labelledby', 'mapWaypointTitle');
    dialog.innerHTML = `<div class="map-waypoint-shell"><div class="map-waypoint-head"><div><h2 id="mapWaypointTitle">Map waypoints</h2></div><button type="button" class="map-waypoint-close" aria-label="Close">×</button></div><p class="map-waypoint-help">Add points to the map or import them from a file.</p><div class="map-waypoint-actions"><button type="button" data-waypoint-command="gps" hidden>Add my position</button><button type="button" data-waypoint-command="center">Add map center</button><button type="button" data-waypoint-command="click">Add by map click</button><button type="button" data-waypoint-command="import">Import</button><button type="button" data-waypoint-command="geojson">Export GeoJSON</button><button type="button" data-waypoint-command="gpx">Export GPX</button><label>Import mode<select id="mapWaypointImportMode"><option value="merge">Merge</option><option value="replace">Replace</option></select></label></div><input id="mapWaypointFile" type="file" accept=".geojson,.json,.gpx,application/geo+json,application/json,application/gpx+xml" hidden><div class="map-waypoint-dialog-status" id="mapWaypointDialogStatus" aria-live="polite"></div><div class="map-waypoint-list" id="mapWaypointList"></div><div class="map-waypoint-footer"><button type="button" data-cd-icon="trash" data-waypoint-command="clear">Clear all</button></div></div>`;
    document.body.appendChild(dialog);
    fileInput = dialog.querySelector('#mapWaypointFile');
    importMode = dialog.querySelector('#mapWaypointImportMode');
    listNode = dialog.querySelector('#mapWaypointList');
    dialogStatus = dialog.querySelector('#mapWaypointDialogStatus');
    dialog.querySelector('.map-waypoint-close')?.addEventListener('click', () => dialog.close());
    dialog.querySelector('[data-waypoint-command="gps"]')?.addEventListener('click', () => {
      const here = window.BothyMapPosition?.current();
      if(!here){ setDialogStatus('No GPS position yet.', 'error'); return; }
      addWaypoint(here.lon, here.lat, 'My position');
    });
    dialog.querySelector('[data-waypoint-command="center"]')?.addEventListener('click', () => {
      if(!map) return;
      const center = map.getCenter();
      addWaypoint(center.lng, center.lat, 'Map center');
    });
    dialog.querySelector('[data-waypoint-command="click"]')?.addEventListener('click', () => {
      capturing = true;
      dialog.close();
      setPreflightStatus('Click map to add waypoint', 'capture', 'The next map click creates a browser-local waypoint');
    });
    dialog.querySelector('[data-waypoint-command="import"]')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', async () => {
      try{
        await importFile(fileInput.files?.[0]);
      }catch(error){
        setDialogStatus('Import failed: ' + (error.message || error), 'error');
      }finally{
        fileInput.value = '';
      }
    });
    dialog.querySelector('[data-waypoint-command="geojson"]')?.addEventListener('click', () => {
      download(`bothy-waypoints-${new Date().toISOString().slice(0, 10)}.geojson`, 'application/geo+json', JSON.stringify(toFeatureCollection(waypoints), null, 2) + '\n');
      setDialogStatus('GeoJSON export created.', 'ready');
    });
    dialog.querySelector('[data-waypoint-command="gpx"]')?.addEventListener('click', () => {
      download(`bothy-waypoints-${new Date().toISOString().slice(0, 10)}.gpx`, 'application/gpx+xml', toGpx(waypoints));
      setDialogStatus('GPX export created.', 'ready');
    });
    dialog.querySelector('[data-waypoint-command="clear"]')?.addEventListener('click', () => {
      if(waypoints.length && confirm(`Clear all ${waypoints.length} saved waypoints from this browser profile?`)){
        if(!saveWaypoints([])) return;
        waypoints = [];
        updateSource();
        setDialogStatus('All browser-local waypoints were cleared.', 'ready');
      }
    });
    dialog.addEventListener('click', event => {
      if(event.target === dialog) dialog.close();
    });
  }

  function initializeUi(){
    if(typeof document === 'undefined') return;
    statusNode = document.getElementById('mapDataStatus');
    waypointButton = document.getElementById('waypointBtn');
    waypoints = loadWaypoints();
    createDialog();
    updateCount();
    waypointButton?.addEventListener('click', showDialog);
  }

  function attach(mapInstance){
    if(!mapInstance || map === mapInstance) return;
    map = mapInstance;
    ensureLayer();
    map.on('load', ensureLayer);
    map.on('style.load', () => setTimeout(ensureLayer, 0));
    map.on('click', event => {
      if(!capturing) return;
      capturing = false;
      suppressPopupUntil = Date.now() + 500;
      const added = addWaypoint(event.lngLat.lng, event.lngLat.lat, 'Map point');
      if(preflightResult?.ok){
        setPreflightStatus(`Map ready · z${preflightResult.min_zoom}–${preflightResult.max_zoom}`, 'ready', 'Local PMTiles header verified');
      }
      if(added) showDialog();
    });
    map.on('click', LAYER_ID, event => {
      const feature = event.features?.[0];
      const id = feature?.properties?.id;
      const item = waypoints.find(candidate => candidate.id === id);
      if(!item || typeof maplibregl === 'undefined') return;
      suppressPopupUntil = Date.now() + 300;
      const popup = new maplibregl.Popup({maxWidth:'320px'})
        .setLngLat([item.lon, item.lat])
        .setHTML(`<div class="popup-title">${esc(item.name)}</div><div class="popup-sub">${esc(item.note || `${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}`)}</div><div class="bothy-mesh-actions"><button type="button" class="bothy-mesh-message map-waypoint-mesh">${document.documentElement.lang === 'de' ? 'Über Mesh senden' : 'Send over Mesh'}</button></div><span class="popup-tag">Saved waypoint</span>`)
        .addTo(map);
      popup.getElement()?.querySelector('.map-waypoint-mesh')?.addEventListener('click', () => sendWaypoint(item));
    });
    map.on('mouseenter', LAYER_ID, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', LAYER_ID, () => { map.getCanvas().style.cursor = ''; });
  }

  function infoText(){
    if(!preflightResult) return 'preflight: not run';
    if(!preflightResult.ok) return `preflight: failed (${preflightResult.error || 'unknown error'})`;
    return `preflight: PMTiles v${preflightResult.version}; z${preflightResult.min_zoom}-${preflightResult.max_zoom}; bounds ${preflightResult.bounds.join(',')}; waypoints ${waypoints.length}`;
  }

  initializeUi();

  return {
    preflight,
    attach,
    addWaypoint:(lon, lat, name) => { const added = addWaypoint(lon, lat, name); if(added && !dialog?.open) showDialog(); return added; },
    infoText,
    isCapturing:() => capturing,
    shouldSuppressPopup:() => Date.now() < suppressPopupUntil,
    __test:{parsePmtilesHeader, normalizeWaypoint, toFeatureCollection, toGpx, parseGeoJson, STORAGE_KEY, MAX_WAYPOINTS, MAX_IMPORT_BYTES}
  };
});
