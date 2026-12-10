/* BOTHY_MESH_MAP_V1: the Mesh radios that share their position, on the map.
   They come from the Mesh service through the Settings gateway (/api/settings/gateway/mesh/positions), like the
   device's own GPS position: the Bothy's own screen sees them straight away, another browser once it is unlocked
   with the Settings PIN. A button under the GPS button shows or hides them (kept in this browser); it hides when
   no radio is set up or the Mesh app is off. Each radio is a tag with its short name; its popup says when it was
   heard, how exact its position is, and offers "Save as waypoint" and "Send a message" (the Mesh page).
   /maps/viewer.html?mesh=!a1b2c3d4 opens the map on that radio (the Mesh page's "Show on map"). */
(function () {
  'use strict';
  if (window.BothyMapMesh) return;

  const ROUTE = '/mesh/positions';
  const SHOW_KEY = 'bothy.map.mesh';
  const ALIASES_KEY = 'bothy.mesh.preferences.v5a';  // the Mesh page's local names for radios
  const SOURCE = 'bothy-mesh-areas-v1';
  const FILL = 'bothy-mesh-areas-fill-v1';
  const LINE = 'bothy-mesh-areas-line-v1';
  const OLD = 2 * 3600;  // a radio not heard, or a position not renewed, for two hours is shown faded
  const WORDS = {
    en: {show: 'Show Mesh radios', hide: 'Hide Mesh radios', locked: 'Enter the Settings PIN to show where the Mesh radios are',
         none: 'No Mesh radio has shared its position yet.', noData: 'The Mesh service doesn’t answer.',
         notFound: 'This radio hasn’t shared its position.', own: 'This Bothy’s radio', heard: d => `heard ${d ? d + ' ago' : 'just now'}`,
         posFrom: d => `position from ${d ? d + ' ago' : 'just now'}`, within: 'somewhere within', alt: 'altitude', battery: 'battery', plugged: 'on power',
         hop: 'hop', hops: 'hops', direct: 'heard directly', waypoint: 'Save as waypoint', message: 'Send a message'},
    de: {show: 'Mesh-Funkgeräte zeigen', hide: 'Mesh-Funkgeräte ausblenden', locked: 'Gib die Einstellungen-PIN ein, um zu zeigen, wo die Mesh-Funkgeräte sind',
         none: 'Noch kein Mesh-Funkgerät hat seine Position geteilt.', noData: 'Der Mesh-Dienst antwortet nicht.',
         notFound: 'Dieses Funkgerät hat seine Position nicht geteilt.', own: 'Funkgerät dieses Bothy', heard: d => (d ? `vor ${d} gehört` : 'gerade eben gehört'),
         posFrom: d => (d ? `Position von vor ${d}` : 'Position von gerade eben'), within: 'irgendwo im Umkreis von', alt: 'Höhe', battery: 'Akku', plugged: 'am Strom',
         hop: 'Sprung', hops: 'Sprünge', direct: 'direkt gehört', waypoint: 'Als Wegpunkt speichern', message: 'Nachricht senden'}
  };
  let map = null, button = null, note = null, noteTimer = 0, timer = 0;
  let state = 'unknown', radios = [], shown = localStorage.getItem(SHOW_KEY) !== 'off';
  let wanted = new URLSearchParams(location.search).get('mesh') || '';
  const markers = new Map();

  const words = () => (/^de\b/i.test(document.documentElement.lang || '') ? WORDS.de : WORDS.en);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  function aliases() {
    try { return (JSON.parse(localStorage.getItem(ALIASES_KEY) || 'null') || {}).aliases || {}; } catch (_) { return {}; }
  }
  function name(radio) {
    const alias = aliases()[radio.id];
    return String(alias || radio.longName || radio.shortName || radio.id || '');
  }
  // '' for under a minute
  function duration(seconds) {
    if (seconds < 60) return '';
    return seconds < 3600 ? `${Math.round(seconds / 60)} min` : seconds < 172800 ? `${Math.round(seconds / 3600)} h`
      : `${Math.round(seconds / 86400)} d`;
  }
  function distance(meters) {
    return meters >= 1000 ? `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)} km` : `${Math.round(meters)} m`;
  }
  const old = radio => (Number.isFinite(radio.heard) && radio.heard > OLD) || (Number.isFinite(radio.positionAge) && radio.positionAge > OLD);

  function circle(lon, lat, meters) {
    const points = [], d = meters / 6378137, la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    for (let i = 0; i <= 48; i++) {
      const b = i / 48 * 2 * Math.PI;
      const lat2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
      const lon2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat2));
      points.push([lon2 * 180 / Math.PI, lat2 * 180 / Math.PI]);
    }
    return {type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: [points]}};
  }
  // A position shared less exactly on purpose (the channel's precision) is an area, not a point.
  function areas() {
    const features = shown ? radios.filter(r => Number.isFinite(r.accuracy) && r.accuracy > 30)
      .map(r => circle(r.lon, r.lat, Math.min(r.accuracy, 30000))) : [];
    return {type: 'FeatureCollection', features};
  }
  function ink() {
    return getComputedStyle(document.documentElement).getPropertyValue('--cab-ink').trim() || '#333';
  }
  function ensureLayer() {
    if (!map || !map.isStyleLoaded()) return;
    try {
      const source = map.getSource(SOURCE);
      if (source) { source.setData(areas()); return; }
      map.addSource(SOURCE, {type: 'geojson', data: areas()});
      map.addLayer({id: FILL, type: 'fill', source: SOURCE, paint: {'fill-color': ink(), 'fill-opacity': 0.06}});
      map.addLayer({id: LINE, type: 'line', source: SOURCE, paint: {'line-color': ink(), 'line-opacity': 0.4, 'line-width': 1, 'line-dasharray': [2, 2]}});
    } catch (error) { console.warn('Mesh radio layer', error); }
  }

  function popupHtml(radio) {
    const w = words(), lines = [], facts = [];
    if (Number.isFinite(radio.heard)) lines.push(w.heard(duration(radio.heard)));
    if (Number.isFinite(radio.positionAge) && (!Number.isFinite(radio.heard) || radio.positionAge - radio.heard > 300)) {
      lines.push(w.posFrom(duration(radio.positionAge)));
    }
    if (Number.isFinite(radio.accuracy) && radio.accuracy > 30) lines.push(`${w.within} ${distance(radio.accuracy)}`);
    if (Number.isFinite(radio.alt)) facts.push(`${w.alt} ${Math.round(radio.alt)} m`);
    if (Number.isFinite(radio.battery)) facts.push(radio.battery > 100 ? w.plugged : `${w.battery} ${radio.battery}%`);
    if (radio.hops === 0) facts.push(w.direct);
    else if (Number.isFinite(radio.hops)) facts.push(`${radio.hops} ${radio.hops === 1 ? w.hop : w.hops}`);
    if (Number.isFinite(radio.snr) && radio.hops === 0) facts.push(`SNR ${radio.snr}`);
    const title = name(radio);
    const sub = radio.self ? w.own : [radio.shortName, radio.id].filter(Boolean).join(' · ');
    return `<div class="popup-title">${esc(title)}</div>`
      + `<div class="popup-sub">${esc(sub)}</div>`
      + `<div class="popup-sub">${esc(window.BothyGPS ? window.BothyGPS.format(radio.lat, radio.lon) : `${radio.lat}, ${radio.lon}`)}</div>`
      + lines.map(line => `<div class="popup-sub">${esc(line)}</div>`).join('')
      + (facts.length ? `<div class="popup-sub">${esc(facts.join(' · '))}</div>` : '')
      + '<div class="bothy-mesh-actions">'
      + (window.BothyMapTools && window.BothyMapTools.addWaypoint ? `<button type="button" class="bothy-mesh-save">${esc(w.waypoint)}</button>` : '')
      + (radio.self ? '' : `<button type="button" class="bothy-mesh-message">${esc(w.message)}</button>`)
      + '</div><span class="popup-tag">Mesh</span>';
  }

  function paintMarker(marker, radio) {
    const element = marker.getElement();
    element.querySelector('b').textContent = String(radio.shortName || radio.id || '').slice(0, 4);
    element.classList.toggle('old', old(radio));
    element.classList.toggle('self', !!radio.self);
    element.setAttribute('aria-label', `${name(radio)}: ${window.BothyGPS ? window.BothyGPS.format(radio.lat, radio.lon) : ''}`);
    marker.setLngLat([radio.lon, radio.lat]);
  }

  function placeMarkers() {
    const keep = new Set();
    if (shown) radios.forEach(radio => {
      keep.add(radio.id);
      let marker = markers.get(radio.id);
      if (!marker) {
        const element = document.createElement('div');
        element.className = 'bothy-mesh-pin';
        element.setAttribute('role', 'img');
        element.appendChild(document.createElement('b'));
        // The tag stands above its point: a popup above it starts above the tag, one below it at the point.
        const above = [0, -34], below = [0, 4];
        const popup = new maplibregl.Popup({maxWidth: '300px', offset: {
          bottom: above, 'bottom-left': above, 'bottom-right': above, top: below, 'top-left': below, 'top-right': below,
          left: [14, -17], right: [-14, -17], center: [0, 0]}});
        popup.on('open', () => {
          const current = radios.find(r => r.id === radio.id) || radio;
          popup.setHTML(popupHtml(current));
          const save = popup.getElement() && popup.getElement().querySelector('.bothy-mesh-save');
          if (save) save.addEventListener('click', () => {
            popup.remove();
            window.BothyMapTools.addWaypoint(current.lon, current.lat, name(current));
          });
          const message = popup.getElement() && popup.getElement().querySelector('.bothy-mesh-message');
          if (message) message.addEventListener('click', () => { location.href = '/mesh/?to=' + encodeURIComponent(current.id); });
        });
        marker = new maplibregl.Marker({element, anchor: 'bottom'}).setLngLat([radio.lon, radio.lat]).setPopup(popup).addTo(map);
        markers.set(radio.id, marker);
      }
      paintMarker(marker, radio);
    });
    for (const [id, marker] of markers) {
      if (!keep.has(id)) { marker.remove(); markers.delete(id); }
    }
    ensureLayer();
  }

  function showNote(text) {
    if (!note) return;
    note.textContent = text;
    note.hidden = !text;
    clearTimeout(noteTimer);
    if (text) noteTimer = setTimeout(() => { note.hidden = true; }, 6000);
  }

  function paintButton() {
    if (!button) return;
    const w = words();
    button.parentElement.hidden = state === 'off' || state === 'unknown' || (state === 'unavailable' && !radios.length);
    button.dataset.state = state;
    button.classList.toggle('shown', shown && state === 'ready');
    button.setAttribute('aria-pressed', shown && state === 'ready' ? 'true' : 'false');
    const title = state === 'locked' ? w.locked : shown ? w.hide : w.show;
    button.title = title;
    button.setAttribute('aria-label', title);
  }

  function openWanted() {
    if (!wanted || !map || state !== 'ready') return;
    const radio = radios.find(r => r.id === wanted);
    wanted = '';
    if (!radio) { showNote(words().notFound); return; }
    if (!shown) { shown = true; placeMarkers(); }
    map.flyTo({center: [radio.lon, radio.lat], zoom: Math.max(map.getZoom(), 13), essential: true});
    const marker = markers.get(radio.id);
    if (marker && !marker.getPopup().isOpen()) marker.togglePopup();
  }

  async function load({prompt = false} = {}) {
    const api = window.BothyProtectedAPI;
    let answer;
    if (!api) answer = {unavailable: true};
    else {
      try {
        answer = await api.request(ROUTE, {method: 'GET', prompt, timeout: 6000});
      } catch (error) {
        if (error && (error.authenticationRequired || error.status === 401)) answer = {locked: true};
        else if (error && /cancel|abgebrochen/i.test(String(error.message))) answer = {locked: true};
        else answer = {unavailable: true};
      }
    }
    if (answer.enabled === false) { state = 'off'; radios = []; }
    else if (answer.locked) state = 'locked';
    else if (answer.unavailable || !Array.isArray(answer.nodes)) state = 'unavailable';
    else {
      state = 'ready';
      radios = answer.nodes.filter(r => r && typeof r.id === 'string' && Number.isFinite(r.lat) && Number.isFinite(r.lon));
    }
    placeMarkers();
    paintButton();
    openWanted();
    return answer;
  }

  function schedule() {
    clearTimeout(timer);
    const every = state === 'ready' ? 10000 : 30000;
    timer = setTimeout(async () => {
      if (!document.hidden) await load();
      schedule();
    }, every);
  }

  async function press() {
    const w = words();
    if (state !== 'ready') {
      const answer = await load({prompt: true});
      if (answer.locked) return;
      if (state !== 'ready') { showNote(w.noData); return; }
      shown = true;
    } else {
      shown = !shown;
    }
    localStorage.setItem(SHOW_KEY, shown ? 'on' : 'off');
    placeMarkers();
    paintButton();
    showNote(shown && !radios.length ? w.none : '');
  }

  function control() {
    return {
      onAdd() {
        const group = document.createElement('div');
        group.className = 'maplibregl-ctrl maplibregl-ctrl-group bothy-mesh-ctrl';
        group.hidden = true;
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'bothy-mesh-button';
        button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 13v8"/><circle cx="12" cy="11" r="2"/><path d="M8.2 7.2a5.5 5.5 0 0 0 0 7.6M15.8 7.2a5.5 5.5 0 0 1 0 7.6M5.3 4.3a9.5 9.5 0 0 0 0 13.4M18.7 4.3a9.5 9.5 0 0 1 0 13.4"/></svg>';
        button.addEventListener('click', press);
        group.appendChild(button);
        note = document.createElement('div');
        note.className = 'bothy-gps-note';
        note.setAttribute('role', 'status');
        note.hidden = true;
        group.appendChild(note);
        paintButton();
        return group;
      },
      onRemove() {}
    };
  }

  function attach(instance) {
    if (!instance || map === instance || typeof maplibregl === 'undefined') return;
    map = instance;
    map.addControl(control(), 'top-right');
    map.on('load', ensureLayer);
    map.on('style.load', () => setTimeout(ensureLayer, 0));
    window.addEventListener('bothyLookChanged', () => {
      try {
        if (map.getLayer(FILL)) map.setPaintProperty(FILL, 'fill-color', ink());
        if (map.getLayer(LINE)) map.setPaintProperty(LINE, 'line-color', ink());
      } catch (_) { /* the style is being replaced; style.load adds them again */ }
    });
    window.addEventListener('storage', event => { if (event.key === ALIASES_KEY) placeMarkers(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load().then(schedule); });
    // Asked for one radio (Show on map): ask for the PIN straight away on another device.
    load({prompt: !!wanted}).then(schedule);
  }

  window.BothyMapMesh = Object.freeze({attach, radios: () => radios.slice()});
})();
