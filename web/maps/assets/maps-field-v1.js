// BOTHY_RELEASE3B_MAP_FIELD_TOOLS_V1
// Waypoints are kept on the Bothy, one set for every device (BOTHY_SHARED_ITEMS_V1, shared-items-v1.js): its own screen
// sees them straight away, another browser after the Settings PIN. Until then the map shows this browser's own ones, as
// before. Own waypoints only go to the Bothy when somebody presses "Add them".
(function(root, factory){
  'use strict';
  const api = factory();
  if(root) root.BothyMapTools = api;
  if(typeof module === 'object' && module.exports) module.exports = api.__test;
})(typeof window !== 'undefined' ? window : null, function(){
  'use strict';

  const STORAGE_KEY = 'bothy.maps.waypoints.v1';
  const ADDED_KEY = 'bothy.maps.waypoints.added';  // a copy of the own ones after "Add them", for 30 days
  const LATER_KEY = 'bothy.maps.waypoints.add-later';
  const MAX_WAYPOINTS = 500;
  const MAX_SHARED = 2000;  // bothy_notes.py has the same limit
  const MAX_TRASH = 100;
  const TRASH_MS = 30 * 24 * 60 * 60 * 1000;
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
  let trash = [];      // [{...waypoint, deletedAt}]
  let store = null;    // BothyShared, null without its script
  let shared = false;  // the map shows the waypoints on the Bothy
  let adding = false;

  const WORDS = {
    en: {
      title: 'Map waypoints', close: 'Close', button: n => `Waypoints · ${n}`, unnamed: n => `Waypoint ${n}`,
      help: 'Add points to the map or import them from a file.', addMine: 'Add my position', addCenter: 'Add map center',
      addClick: 'Add by map click', import: 'Import', geojson: 'Export GeoJSON', gpx: 'Export GPX', mode: 'Import mode',
      merge: 'Merge', replace: 'Replace', clear: 'Clear all', go: 'Go', edit: 'Edit', remove: 'Delete', mesh: 'Mesh',
      sendMesh: 'Send over Mesh', tag: 'Saved waypoint', mine: 'My position', center: 'Map center', point: 'Map point',
      noPosition: 'No GPS position yet.', click: 'Click map to add waypoint', clickTitle: 'The next click on the map adds a waypoint',
      empty: 'No waypoints yet.', name: 'Waypoint name', note: 'Optional note', saved: 'Waypoint saved.', updated: 'Waypoint updated.',
      deleted: 'Waypoint moved to the trash.', askDelete: name => `Move “${name}” to the trash?`,
      askClear: n => n === 1 ? 'Move the waypoint to the trash?' : `Move all ${n} waypoints to the trash?`, cleared: 'All waypoints are in the trash.',
      askReplace: n => `Replace ${n === 1 ? 'the saved waypoint' : `all ${n} saved waypoints`} with this import? The old ones go to the trash.`,
      imported: n => n === 1 ? '1 waypoint imported.' : `${n} waypoints imported.`, importFailed: 'Import failed: ',
      tooLarge: 'Import files are limited to 2 MB.', nothing: 'No valid point waypoints were found.', badGpx: 'The GPX file is not valid XML.',
      exported: 'The file was saved.', limit: n => `The limit of ${n} waypoints has been reached.`, notSaved: 'The waypoint can’t be saved in this browser: ',
      draw: 'Could not draw waypoints: ', longName: 'The name is too long for a Mesh message.',
      trash: n => `Trash · ${n}`, trashHelp: 'Deleted waypoints stay here for 30 days.', restore: 'Restore', forever: 'Delete forever',
      askForever: name => `Delete “${name}” for good?`, restored: 'Waypoint restored.', gone: 'Deleted for good.',
      shared: 'These waypoints are on the Bothy. Every device you unlock sees them.', own: 'These waypoints are only in this browser. Export them to keep a copy.',
      locked: 'These are this browser’s own waypoints. Enter the Settings PIN to see the ones on the Bothy.', enterPin: 'Enter PIN',
      off: 'These are this browser’s own waypoints. The ones on the Bothy can’t be reached right now.', retry: 'Try again',
      relock: 'The PIN is needed again to save your changes on the Bothy.', lost: 'The Bothy can’t be reached. Your changes are sent as soon as it answers.',
      waiting: n => n === 1 ? ' 1 change isn’t on the Bothy yet.' : ` ${n} changes aren’t on the Bothy yet.`,
      ask: n => (n === 1 ? 'This browser has 1 waypoint that isn’t on the Bothy.' : `This browser has ${n} waypoints that aren’t on the Bothy.`)
        + ' Add them, so that every device you unlock sees them and backups include them?',
      add: 'Add them', later: 'Not now', adding: 'Adding…', addRow: n => n === 1 ? 'Add 1 from this browser' : `Add ${n} from this browser`,
      added: n => n === 1 ? '1 waypoint added to the Bothy.' : `${n} waypoints added to the Bothy.`,
      other: 'other version', bothKept: 'Somebody else changed this waypoint too. Both versions are kept.',
      problem: {full: 'The Bothy’s disk is full, so your changes can’t be saved. Make room in Settings › Storage.',
        storage: 'The Bothy can’t save waypoints right now. Your changes are kept in this browser until it can.',
        limit: 'The Bothy keeps up to 2000 waypoints. Delete some, and your changes are saved.',
        invalid: 'The Bothy didn’t accept one of your changes. Export your waypoints before you close this page.'}
    },
    de: {
      title: 'Wegpunkte', close: 'Schließen', button: n => `Wegpunkte · ${n}`, unnamed: n => `Wegpunkt ${n}`,
      help: 'Füge der Karte Punkte hinzu oder importiere sie aus einer Datei.', addMine: 'Meine Position hinzufügen', addCenter: 'Kartenmitte hinzufügen',
      addClick: 'Per Klick auf die Karte', import: 'Importieren', geojson: 'GeoJSON exportieren', gpx: 'GPX exportieren', mode: 'Beim Import',
      merge: 'Zusammenführen', replace: 'Ersetzen', clear: 'Alle löschen', go: 'Zeigen', edit: 'Bearbeiten', remove: 'Löschen', mesh: 'Mesh',
      sendMesh: 'Über Mesh senden', tag: 'Gespeicherter Wegpunkt', mine: 'Meine Position', center: 'Kartenmitte', point: 'Punkt auf der Karte',
      noPosition: 'Noch keine GPS-Position.', click: 'Klicke auf die Karte', clickTitle: 'Der nächste Klick auf die Karte fügt einen Wegpunkt hinzu',
      empty: 'Noch keine Wegpunkte.', name: 'Name des Wegpunkts', note: 'Notiz (optional)', saved: 'Wegpunkt gespeichert.', updated: 'Wegpunkt geändert.',
      deleted: 'Wegpunkt in den Papierkorb verschoben.', askDelete: name => `„${name}“ in den Papierkorb verschieben?`,
      askClear: n => n === 1 ? 'Den Wegpunkt in den Papierkorb verschieben?' : `Alle ${n} Wegpunkte in den Papierkorb verschieben?`, cleared: 'Alle Wegpunkte sind im Papierkorb.',
      askReplace: n => `${n === 1 ? 'Den gespeicherten Wegpunkt' : `Alle ${n} gespeicherten Wegpunkte`} durch diesen Import ersetzen? Die alten kommen in den Papierkorb.`,
      imported: n => n === 1 ? '1 Wegpunkt importiert.' : `${n} Wegpunkte importiert.`, importFailed: 'Import fehlgeschlagen: ',
      tooLarge: 'Importdateien dürfen höchstens 2 MB groß sein.', nothing: 'In der Datei sind keine gültigen Wegpunkte.', badGpx: 'Die GPX-Datei ist kein gültiges XML.',
      exported: 'Die Datei wurde gespeichert.', limit: n => `Das Limit von ${n} Wegpunkten ist erreicht.`, notSaved: 'Der Wegpunkt kann in diesem Browser nicht gespeichert werden: ',
      draw: 'Die Wegpunkte können nicht gezeichnet werden: ', longName: 'Der Name ist zu lang für eine Mesh-Nachricht.',
      trash: n => `Papierkorb · ${n}`, trashHelp: 'Gelöschte Wegpunkte bleiben 30 Tage hier.', restore: 'Wiederherstellen', forever: 'Endgültig löschen',
      askForever: name => `„${name}“ endgültig löschen?`, restored: 'Wegpunkt wiederhergestellt.', gone: 'Endgültig gelöscht.',
      shared: 'Diese Wegpunkte sind auf dem Bothy. Jedes Gerät, das du entsperrst, sieht sie.', own: 'Diese Wegpunkte sind nur in diesem Browser. Exportiere sie, um eine Kopie zu behalten.',
      locked: 'Das sind die eigenen Wegpunkte dieses Browsers. Gib die Einstellungen-PIN ein, um die auf dem Bothy zu sehen.', enterPin: 'PIN eingeben',
      off: 'Das sind die eigenen Wegpunkte dieses Browsers. Die auf dem Bothy sind gerade nicht erreichbar.', retry: 'Erneut versuchen',
      relock: 'Die PIN wird noch einmal gebraucht, um deine Änderungen auf dem Bothy zu speichern.', lost: 'Der Bothy ist nicht erreichbar. Deine Änderungen werden gesendet, sobald er antwortet.',
      waiting: n => n === 1 ? ' 1 Änderung ist noch nicht auf dem Bothy.' : ` ${n} Änderungen sind noch nicht auf dem Bothy.`,
      ask: n => (n === 1 ? 'Dieser Browser hat 1 Wegpunkt, der nicht auf dem Bothy ist.' : `Dieser Browser hat ${n} Wegpunkte, die nicht auf dem Bothy sind.`)
        + ' Hinzufügen, damit jedes entsperrte Gerät sie sieht und Sicherungen sie enthalten?',
      add: 'Hinzufügen', later: 'Nicht jetzt', adding: 'Wird hinzugefügt…', addRow: n => n === 1 ? '1 aus diesem Browser hinzufügen' : `${n} aus diesem Browser hinzufügen`,
      added: n => n === 1 ? '1 Wegpunkt zum Bothy hinzugefügt.' : `${n} Wegpunkte zum Bothy hinzugefügt.`,
      other: 'andere Version', bothKept: 'Dieser Wegpunkt wurde auch woanders geändert. Beide Versionen bleiben erhalten.',
      problem: {full: 'Der Speicher des Bothy ist voll, deshalb können deine Änderungen nicht gespeichert werden. Schaffe Platz unter Einstellungen › Speicher.',
        storage: 'Der Bothy kann gerade keine Wegpunkte speichern. Deine Änderungen bleiben in diesem Browser, bis es wieder geht.',
        limit: 'Der Bothy behält bis zu 2000 Wegpunkte. Lösche welche, dann werden deine Änderungen gespeichert.',
        invalid: 'Der Bothy hat eine deiner Änderungen nicht angenommen. Exportiere deine Wegpunkte, bevor du diese Seite schließt.'}
    }
  };
  const words = () => (typeof document !== 'undefined' && /^de\b/i.test(document.documentElement.lang || '') ? WORDS.de : WORDS.en);
  const limit = () => (shared ? MAX_SHARED : MAX_WAYPOINTS);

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
    const name = String(raw.name || raw.title || words().unnamed(fallbackIndex + 1)).replace(/\s+/g, ' ').trim().slice(0, 100) || words().unnamed(fallbackIndex + 1);
    const note = String(raw.note || raw.description || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    const created = /^\d{4}-\d{2}-\d{2}T/.test(String(raw.created || '')) ? String(raw.created) : new Date().toISOString();
    return {id:String(raw.id || identifier()).slice(0, 120), name, note, lon, lat, created};
  }

  function readOwn(){
    const result = {items:[], trash:[]};
    if(typeof localStorage === 'undefined') return result;
    try{
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"schema":1,"items":[]}');
      const source = Array.isArray(parsed) ? parsed : parsed.items;
      if(Array.isArray(source)) result.items = source.slice(0, MAX_WAYPOINTS).map(normalizeWaypoint).filter(Boolean);
      if(Array.isArray(parsed.trash)) result.trash = parsed.trash.slice(0, MAX_TRASH).map((raw, index) => {
        const item = normalizeWaypoint(raw, index);
        return item && Date.now() - Date.parse(raw.deletedAt) < TRASH_MS ? {...item, deletedAt:raw.deletedAt} : null;
      }).filter(Boolean);
    }catch(_error){ /* nothing that can be read */ }
    return result;
  }

  const sameWaypoint = (a, b) => ['name', 'note', 'lon', 'lat'].every(field => a[field] === b[field]);

  function fromStore(value){
    const item = {...value.record, id:value.id};
    if(value.state === 'trash') item.deletedAt = new Date(value.at * 1000).toISOString();
    return item;
  }

  function loadWaypoints(){
    if(shared){
      waypoints = store.items('live').map(fromStore).sort((a, b) => String(a.created).localeCompare(String(b.created)));
      trash = store.items('trash').map(fromStore);
    }else{
      const own = readOwn();
      waypoints = own.items;
      trash = own.trash;
    }
    trash.sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));
  }

  // Save the new list. What is missing from it goes to the trash; only `gone` is deleted for good.
  function saveWaypoints(items, {gone = ''} = {}){
    const keep = new Set(items.map(item => item.id));
    if(shared){
      for(const item of items){
        const before = store.item(item.id);
        if(!before || before.state !== 'live' || !sameWaypoint(item, before.record)) store.put(item.id, item);
      }
      for(const item of waypoints) if(!keep.has(item.id)) store.trash(item.id);
      if(gone) store.purge(gone);
      loadWaypoints();
      return true;
    }
    if(typeof localStorage === 'undefined') return false;
    const deletedAt = new Date().toISOString();
    const nextTrash = [...waypoints.filter(item => !keep.has(item.id)).map(item => ({...item, deletedAt})),
      ...trash.filter(item => !keep.has(item.id) && item.id !== gone)].slice(0, MAX_TRASH);
    try{
      localStorage.setItem(STORAGE_KEY, JSON.stringify({schema:1, updated:new Date().toISOString(), items, trash:nextTrash}));
      waypoints = items;
      trash = nextTrash;
      return true;
    }catch(error){
      setDialogStatus(words().notSaved + (error.message || error), 'error');
      return false;
    }
  }

  // ---- this browser's own waypoints, once the map shows the ones on the Bothy
  function ownLeft(){
    const there = store.items('live').map(value => value.record);
    return readOwn().items.filter(item => !there.some(record => sameWaypoint(item, record)));
  }

  async function addOwn(){
    if(adding) return;
    const left = ownLeft(), own = readOwn(), ids = left.map(item => item.id);
    if(waypoints.length + left.length > MAX_SHARED){ setDialogStatus(words().limit(MAX_SHARED), 'error'); return; }
    adding = true;
    left.forEach(item => store.put(item.id, item, 0));
    loadWaypoints();
    updateSource();
    // Until the Bothy has all of them, this browser keeps them as its own.
    for(let tries = 0; tries < 30 && ids.some(id => store.item(id)?.waiting); tries++){
      await store.flush();
      if(store.status !== 'ready' || store.problem) break;
    }
    adding = false;
    if(!ids.some(id => store.item(id)?.waiting)){
      try{
        localStorage.setItem(ADDED_KEY, JSON.stringify({at:new Date().toISOString(), items:own.items}));
        localStorage.setItem(STORAGE_KEY, JSON.stringify({schema:1, updated:new Date().toISOString(), items:[], trash:own.trash}));
        localStorage.removeItem(LATER_KEY);
      }catch(_error){ /* no room for the copy: they simply stay, and are known to be on the Bothy */ }
      setDialogStatus(words().added(left.length), 'ready');
    }
    storeChanged();
  }

  function storeChanged({copies = []} = {}){
    shared = shared || Boolean(store?.loaded);
    if(shared) loadWaypoints();
    updateSource();
    if(copies.length) setDialogStatus(words().bothKept, 'normal');
    openWanted();
  }

  // Where the waypoints are, and what to do about it: {text, act, button, later}
  function shareNotice(){
    const w = words();
    if(!store || store.status === 'checking') return {text:shared ? w.shared : w.own};
    const waiting = store.waiting ? w.waiting(store.waiting) : '';
    if(!shared) return store.status === 'locked' ? {text:w.locked + waiting, act:'unlock', button:w.enterPin}
      : {text:w.off + waiting, act:'retry', button:w.retry};
    if(store.problem) return {text:w.problem[store.problem] + waiting, act:'retry', button:w.retry, alarm:true};
    if(store.status === 'locked') return {text:w.relock + waiting, act:'unlock', button:w.enterPin};
    if(store.status === 'unreachable') return {text:w.lost + waiting, act:'retry', button:w.retry};
    const left = ownLeft().length;
    let later = 0;
    try{ later = Number(localStorage.getItem(LATER_KEY)) || 0; }catch(_error){ /* asks again */ }
    if(adding) return {text:w.ask(left || 1), act:'add', button:w.adding, busy:true};
    if(left > later) return {text:w.ask(left), act:'add', button:w.add, later:true};
    return left ? {text:w.shared, act:'add', button:w.addRow(left)} : {text:w.shared};
  }

  function renderShare(){
    const bar = dialog?.querySelector('#mapWaypointShare');
    if(!bar) return;
    const notice = shareNotice(), button = bar.querySelector('[data-share="act"]'), later = bar.querySelector('[data-share="later"]');
    bar.dataset.level = notice.alarm ? 'error' : 'normal';
    bar.querySelector('span').textContent = notice.text;
    button.hidden = !notice.act;
    button.textContent = notice.button || '';
    button.dataset.act = notice.act || '';
    button.disabled = Boolean(notice.busy);
    later.hidden = !notice.later;
    later.textContent = words().later;
  }

  async function shareAct(button){
    if(button.dataset.act === 'add') return addOwn();
    button.disabled = true;
    try{
      if(button.dataset.act === 'unlock') await store.unlock(); else await store.flush();
    }finally{
      button.disabled = false;
      storeChanged();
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
    if(documentValue.querySelector('parsererror')) throw new Error(words().badGpx);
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
    const source = map?.getSource(SOURCE_ID);
    if(source && typeof source.setData === 'function') source.setData(toFeatureCollection(waypoints));
    updateCount();
    renderList();
    renderShare();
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
      setDialogStatus(words().draw + (error.message || error), 'error');
    }
  }

  function updateCount(){
    if(waypointButton) waypointButton.textContent = words().button(waypoints.length);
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
    if(!window.BothyMeshSend || !window.BothyMeshSend.open(waypointText(item))) setDialogStatus(words().longName, 'error');
  }

  function renderList(){
    if(!listNode) return;
    renderTrash();
    const w = words();
    dialog.querySelector('.map-waypoint-footer').hidden = !waypoints.length;
    if(!waypoints.length){
      listNode.innerHTML = `<div class="map-waypoint-empty">${esc(w.empty)}</div>`;
      return;
    }
    listNode.innerHTML = waypoints.map(item => `<article class="map-waypoint-row" data-waypoint-id="${esc(item.id)}"><div><strong>${esc(item.name)}</strong><span>${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}</span>${item.note ? `<small>${esc(item.note)}</small>` : ''}</div><div class="map-waypoint-row-actions"><button type="button" data-action="go">${esc(w.go)}</button><button type="button" data-action="mesh">${esc(w.mesh)}</button><button type="button" data-action="edit">${esc(w.edit)}</button><button type="button" data-action="delete">${esc(w.remove)}</button></div></article>`).join('');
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
        if(confirm(words().askDelete(item.name))){
          if(!saveWaypoints(waypoints.filter(candidate => candidate.id !== item.id))) return;
          updateSource();
          setDialogStatus(words().deleted, 'ready');
        }
      });
    });
  }

  function renderTrash(){
    const box = dialog?.querySelector('#mapWaypointTrash');
    if(!box) return;
    const w = words();
    box.hidden = !trash.length;
    box.querySelector('summary').textContent = w.trash(trash.length);
    box.querySelector('p').textContent = w.trashHelp;
    const rows = box.querySelector('.map-waypoint-list');
    rows.innerHTML = trash.map(item => `<article class="map-waypoint-row" data-waypoint-id="${esc(item.id)}"><div><strong>${esc(item.name)}</strong><span>${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}</span>${item.note ? `<small>${esc(item.note)}</small>` : ''}</div><div class="map-waypoint-row-actions"><button type="button" data-action="restore">${esc(w.restore)}</button><button type="button" data-action="forever">${esc(w.forever)}</button></div></article>`).join('');
    rows.querySelectorAll('[data-waypoint-id]').forEach(row => {
      const item = trash.find(candidate => candidate.id === row.dataset.waypointId);
      row.querySelector('[data-action="restore"]').addEventListener('click', () => {
        if(waypoints.length >= limit()){ setDialogStatus(words().limit(limit()), 'error'); return; }
        const back = {...item};
        delete back.deletedAt;
        if(!saveWaypoints([...waypoints, back])) return;
        updateSource();
        setDialogStatus(words().restored, 'ready');
      });
      row.querySelector('[data-action="forever"]').addEventListener('click', () => {
        if(!confirm(words().askForever(item.name)) || !saveWaypoints(waypoints, {gone:item.id})) return;
        updateSource();
        setDialogStatus(words().gone, 'ready');
      });
    });
  }

  function addWaypoint(lon, lat, suggestedName){
    if(waypoints.length >= limit()){
      setDialogStatus(words().limit(limit()), 'error');
      return false;
    }
    const name = prompt(words().name, suggestedName || words().unnamed(waypoints.length + 1));
    if(name === null) return false;
    const item = normalizeWaypoint({name, lon, lat, created:new Date().toISOString()}, waypoints.length);
    if(!item) return false;
    if(!saveWaypoints([...waypoints, item])) return false;
    updateSource();
    setDialogStatus(words().saved, 'ready');
    return true;
  }

  function editWaypoint(item){
    const name = prompt(words().name, item.name);
    if(name === null) return;
    const note = prompt(words().note, item.note || '');
    if(note === null) return;
    const normalized = normalizeWaypoint({...item, name, note}, 0);
    if(!normalized) return;
    if(!saveWaypoints(waypoints.map(candidate => candidate.id === item.id ? normalized : candidate))) return;
    updateSource();
    setDialogStatus(words().updated, 'ready');
  }

  async function importFile(file){
    if(!file) return;
    if(Number(file.size || 0) > MAX_IMPORT_BYTES) throw new Error(words().tooLarge);
    const text = await file.text();
    if(text.length > MAX_IMPORT_BYTES) throw new Error(words().tooLarge);
    let imported = [];
    if(/\.gpx$/i.test(file.name) || /<gpx[\s>]/i.test(text)){
      imported = parseGpx(text);
    }else{
      imported = parseGeoJson(JSON.parse(text));
    }
    if(!imported.length) throw new Error(words().nothing);
    const mode = importMode?.value || 'merge';
    if(mode === 'replace' && waypoints.length && !confirm(words().askReplace(waypoints.length))) return;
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
    }
    if(unique.length > limit()) throw new Error(words().limit(limit()));
    if(!saveWaypoints(unique)) return;
    updateSource();
    setDialogStatus(words().imported(imported.length), 'ready');
  }

  function showDialog(){
    // "Add my position" only while the GPS receiver has a position (maps-position-v1.js).
    const gps = dialog?.querySelector('[data-waypoint-command="gps"]');
    if(gps) gps.hidden = !(typeof window !== 'undefined' && window.BothyMapPosition?.current());
    if(!dialog) return;
    setDialogStatus('', 'normal');
    labelDialog();
    updateSource();
    if(store && store.status !== 'checking') store.flush();
    if(typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  // The words of the window itself; the lists and the line about where they are get theirs when they are drawn.
  function labelDialog(){
    if(!dialog) return;
    const w = words();
    dialog.querySelectorAll('[data-word]').forEach(node => { node.textContent = w[node.dataset.word]; });
    dialog.querySelector('.map-waypoint-close').setAttribute('aria-label', w.close);
  }

  function createDialog(){
    if(typeof document === 'undefined' || dialog) return;
    dialog = document.createElement('dialog');
    dialog.id = 'mapWaypointDialog';
    dialog.className = 'map-waypoint-dialog';
    dialog.setAttribute('aria-labelledby', 'mapWaypointTitle');
    dialog.innerHTML = `<div class="map-waypoint-shell"><div class="map-waypoint-head"><div><h2 id="mapWaypointTitle" data-word="title"></h2></div><button type="button" class="map-waypoint-close">×</button></div><p class="map-waypoint-help" data-word="help"></p><div class="map-waypoint-share" id="mapWaypointShare" role="status"><span></span><div class="map-waypoint-row-actions"><button type="button" data-share="act" hidden></button><button type="button" data-share="later" hidden></button></div></div><div class="map-waypoint-actions"><button type="button" data-waypoint-command="gps" data-word="addMine" hidden></button><button type="button" data-waypoint-command="center" data-word="addCenter"></button><button type="button" data-waypoint-command="click" data-word="addClick"></button><button type="button" data-waypoint-command="import" data-word="import"></button><button type="button" data-waypoint-command="geojson" data-word="geojson"></button><button type="button" data-waypoint-command="gpx" data-word="gpx"></button><label><span data-word="mode"></span><select id="mapWaypointImportMode"><option value="merge" data-word="merge"></option><option value="replace" data-word="replace"></option></select></label></div><input id="mapWaypointFile" type="file" accept=".geojson,.json,.gpx,application/geo+json,application/json,application/gpx+xml" hidden><div class="map-waypoint-dialog-status" id="mapWaypointDialogStatus" aria-live="polite"></div><div class="map-waypoint-list" id="mapWaypointList"></div><details class="map-waypoint-trash" id="mapWaypointTrash" hidden><summary></summary><p class="map-waypoint-help"></p><div class="map-waypoint-list"></div></details><div class="map-waypoint-footer"><button type="button" data-cd-icon="trash" data-waypoint-command="clear" data-word="clear"></button></div></div>`;
    document.body.appendChild(dialog);
    dialog.querySelector('[data-share="act"]').addEventListener('click', event => shareAct(event.currentTarget));
    dialog.querySelector('[data-share="later"]').addEventListener('click', () => {
      try{ localStorage.setItem(LATER_KEY, String(ownLeft().length)); }catch(_error){ /* asks again */ }
      renderShare();
    });
    fileInput = dialog.querySelector('#mapWaypointFile');
    importMode = dialog.querySelector('#mapWaypointImportMode');
    listNode = dialog.querySelector('#mapWaypointList');
    dialogStatus = dialog.querySelector('#mapWaypointDialogStatus');
    dialog.querySelector('.map-waypoint-close')?.addEventListener('click', () => dialog.close());
    dialog.querySelector('[data-waypoint-command="gps"]')?.addEventListener('click', () => {
      const here = window.BothyMapPosition?.current();
      if(!here){ setDialogStatus(words().noPosition, 'error'); return; }
      addWaypoint(here.lon, here.lat, words().mine);
    });
    dialog.querySelector('[data-waypoint-command="center"]')?.addEventListener('click', () => {
      if(!map) return;
      const center = map.getCenter();
      addWaypoint(center.lng, center.lat, words().center);
    });
    dialog.querySelector('[data-waypoint-command="click"]')?.addEventListener('click', () => {
      capturing = true;
      dialog.close();
      setPreflightStatus(words().click, 'capture', words().clickTitle);
    });
    dialog.querySelector('[data-waypoint-command="import"]')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', async () => {
      try{
        await importFile(fileInput.files?.[0]);
      }catch(error){
        setDialogStatus(words().importFailed + (error.message || error), 'error');
      }finally{
        fileInput.value = '';
      }
    });
    dialog.querySelector('[data-waypoint-command="geojson"]')?.addEventListener('click', () => {
      download(`bothy-waypoints-${new Date().toISOString().slice(0, 10)}.geojson`, 'application/geo+json', JSON.stringify(toFeatureCollection(waypoints), null, 2) + '\n');
      setDialogStatus(words().exported, 'ready');
    });
    dialog.querySelector('[data-waypoint-command="gpx"]')?.addEventListener('click', () => {
      download(`bothy-waypoints-${new Date().toISOString().slice(0, 10)}.gpx`, 'application/gpx+xml', toGpx(waypoints));
      setDialogStatus(words().exported, 'ready');
    });
    dialog.querySelector('[data-waypoint-command="clear"]')?.addEventListener('click', () => {
      if(waypoints.length && confirm(words().askClear(waypoints.length))){
        if(!saveWaypoints([])) return;
        updateSource();
        setDialogStatus(words().cleared, 'ready');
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
    try{
      const kept = JSON.parse(localStorage.getItem(ADDED_KEY) || 'null');
      if(kept && !(Date.now() - Date.parse(kept.at) < TRASH_MS)) localStorage.removeItem(ADDED_KEY);
    }catch(_error){ /* nothing to clear away */ }
    loadWaypoints();
    createDialog();
    labelDialog();
    updateCount();
    waypointButton?.addEventListener('click', showDialog);
    window.addEventListener('bothyLanguageChanged', () => { labelDialog(); updateSource(); });
    if(window.BothyShared && window.BothyProtectedAPI){
      store = window.BothyShared.open('place', {label:() => words().other, onChange:storeChanged});
      store.start(0);
    }
  }

  function showPopup(item){
    window.BothyActivity?.visit('/maps/viewer.html?waypoint='+encodeURIComponent(item.id),item.name);
    suppressPopupUntil = Date.now() + 300;
    const popup = new maplibregl.Popup({maxWidth:'320px'})
      .setLngLat([item.lon, item.lat])
      .setHTML(`<div class="popup-title">${esc(item.name)}</div><div class="popup-sub">${esc(item.note || `${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}`)}</div><div class="bothy-mesh-actions"><button type="button" class="bothy-mesh-message map-waypoint-mesh">${esc(words().sendMesh)}</button></div><span class="popup-tag">${esc(words().tag)}</span>`)
      .addTo(map);
    popup.getElement()?.querySelector('.map-waypoint-mesh')?.addEventListener('click', () => sendWaypoint(item));
  }

  // BOTHY_ITEM_LINKS_V1: /maps/viewer.html?waypoint=<id> shows one waypoint, as from the search. It may only be there
  // once the waypoints on the Bothy are loaded, and the map first shows all of its area (fit, when it has loaded).
  let wanted = typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('waypoint') || '';
  let mapReady = false;
  function openWanted(){
    if(!wanted || !mapReady || typeof maplibregl === 'undefined') return;
    const item = waypoints.find(candidate => candidate.id === wanted);
    if(!item) return;
    wanted = '';
    map.jumpTo({center:[item.lon, item.lat], zoom:Math.max(map.getZoom(), 14)});
    showPopup(item);
  }

  function attach(mapInstance){
    if(!mapInstance || map === mapInstance) return;
    map = mapInstance;
    ensureLayer();
    map.on('load', ensureLayer);
    map.on('load', () => setTimeout(() => { mapReady = true; openWanted(); }, 0));
    map.on('style.load', () => setTimeout(ensureLayer, 0));
    map.on('click', event => {
      if(!capturing) return;
      capturing = false;
      suppressPopupUntil = Date.now() + 500;
      const added = addWaypoint(event.lngLat.lng, event.lngLat.lat, words().point);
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
      showPopup(item);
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
