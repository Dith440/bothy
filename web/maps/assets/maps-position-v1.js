/* BOTHY_MAP_POSITION_V1: the device's own position on the map, from its GPS receiver (BOTHY_GPS; gps-v1.js).
   A button under the zoom buttons: the first press moves the map to the position and keeps it there as the device
   moves (follow); moving the map by hand, or a second press, stops following. The dot shows the position and a
   ring how exact it is; a grey dot is the last position the receiver had. The button hides when GPS is off.
   On another device than the Bothy itself the position needs the Settings PIN: the button asks for it. */
(function () {
  'use strict';
  if (window.BothyMapPosition) return;

  const SOURCE = 'bothy-gps-accuracy-v1';
  const FILL = 'bothy-gps-accuracy-fill-v1';
  const LINE = 'bothy-gps-accuracy-line-v1';
  const WORDS = {
    en: {find: 'Show my position', follow: 'Following my position (press to stop)', locked: 'Enter the Settings PIN to show this device’s position',
         searching: 'GPS is searching for satellites. Outdoors with a view of the sky this takes a minute or two.',
         noData: 'The GPS service doesn’t answer.', stale: 'Last known position', here: 'This device', accuracy: 'within', alt: 'altitude',
         waypoint: 'Save as waypoint'},
    de: {find: 'Meine Position zeigen', follow: 'Folgt meiner Position (zum Beenden drücken)', locked: 'Gib die Einstellungen-PIN ein, um die Position dieses Geräts zu zeigen',
         searching: 'GPS sucht Satelliten. Im Freien mit Blick zum Himmel dauert das ein bis zwei Minuten.',
         noData: 'Der GPS-Dienst antwortet nicht.', stale: 'Zuletzt bekannte Position', here: 'Dieses Gerät', accuracy: 'auf', alt: 'Höhe',
         waypoint: 'Als Wegpunkt speichern'}
  };
  let map = null, button = null, note = null, noteTimer = 0, marker = null, watcher = null;
  let latest = null, state = 'unknown', follow = false, flyNext = false;

  const words = () => (/^de\b/i.test(document.documentElement.lang || '') ? WORDS.de : WORDS.en);

  function circle(lon, lat, meters) {
    const points = [], r = 6378137, d = meters / r, la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    for (let i = 0; i <= 64; i++) {
      const b = i / 64 * 2 * Math.PI;
      const lat2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
      const lon2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat2));
      points.push([lon2 * 180 / Math.PI, lat2 * 180 / Math.PI]);
    }
    return {type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: [points]}};
  }

  function accuracyData() {
    const empty = {type: 'FeatureCollection', features: []};
    if (!latest || !Number.isFinite(latest.accuracy) || latest.accuracy <= 0) return empty;
    return {type: 'FeatureCollection', features: [circle(latest.lon, latest.lat, Math.min(latest.accuracy, 5000))]};
  }

  function accent() {
    return getComputedStyle(document.documentElement).getPropertyValue('--cab-accent').trim() || '#2f7de1';
  }

  function ensureLayer() {
    if (!map || !map.isStyleLoaded()) return;
    try {
      const source = map.getSource(SOURCE);
      if (source) { source.setData(accuracyData()); return; }
      map.addSource(SOURCE, {type: 'geojson', data: accuracyData()});
      map.addLayer({id: FILL, type: 'fill', source: SOURCE, paint: {'fill-color': accent(), 'fill-opacity': 0.12}});
      map.addLayer({id: LINE, type: 'line', source: SOURCE, paint: {'line-color': accent(), 'line-opacity': 0.5, 'line-width': 1}});
    } catch (error) { console.warn('Map position layer', error); }
  }

  function popupHtml() {
    const w = words(), esc = v => String(v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    const parts = [];
    if (Number.isFinite(latest.accuracy)) parts.push(`${w.accuracy} ${Math.round(latest.accuracy)} m`);
    if (Number.isFinite(latest.alt)) parts.push(`${w.alt} ${Math.round(latest.alt)} m`);
    return `<div class="popup-title">${esc(latest.stale ? w.stale : w.here)}</div>`
      + `<div class="popup-sub">${esc(window.BothyGPS.format(latest.lat, latest.lon))}</div>`
      + (parts.length ? `<div class="popup-sub">${esc(parts.join(' · '))}</div>` : '')
      + (window.BothyMapTools && window.BothyMapTools.addWaypoint ? `<button type="button" class="bothy-gps-save">${esc(w.waypoint)}</button>` : '')
      + `<span class="popup-tag">GPS ${esc(String(latest.fix || '').toUpperCase())}</span>`;
  }

  function placeMarker() {
    if (!latest) { if (marker) { marker.remove(); marker = null; } return; }
    if (!marker) {
      const element = document.createElement('div');
      element.className = 'bothy-gps-dot';
      element.setAttribute('role', 'img');
      element.appendChild(document.createElement('span'));
      const popup = new maplibregl.Popup({offset: 12, maxWidth: '300px'});
      popup.on('open', () => {
        popup.setHTML(popupHtml());
        const save = popup.getElement() && popup.getElement().querySelector('.bothy-gps-save');
        if (save) save.addEventListener('click', () => {
          popup.remove();
          window.BothyMapTools.addWaypoint(latest.lon, latest.lat, words().here);
        });
      });
      marker = new maplibregl.Marker({element, anchor: 'center'}).setLngLat([latest.lon, latest.lat]).setPopup(popup).addTo(map);
    }
    marker.setLngLat([latest.lon, latest.lat]);
    marker.getElement().classList.toggle('stale', !!latest.stale);
    marker.getElement().setAttribute('aria-label', words().here + ': ' + window.BothyGPS.format(latest.lat, latest.lon));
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
    button.parentElement.hidden = state === 'off';
    button.dataset.state = state;
    button.classList.toggle('following', follow);
    button.setAttribute('aria-pressed', follow ? 'true' : 'false');
    const title = state === 'locked' ? w.locked : follow ? w.follow : w.find;
    button.title = title;
    button.setAttribute('aria-label', title);
  }

  function goTo(fly) {
    if (!latest || !map) return;
    const center = [latest.lon, latest.lat];
    if (fly) map.flyTo({center, zoom: Math.max(map.getZoom(), 15), essential: true});
    else map.easeTo({center, duration: 600});
  }

  function update(answer) {
    if (!answer) return;
    if (answer.enabled === false) {
      state = 'off'; latest = null; follow = false;
    } else if (answer.locked) {
      state = 'locked';
    } else if (answer.unavailable) {
      state = latest ? state : 'unavailable';
    } else if (answer.fix && Number.isFinite(answer.lat) && Number.isFinite(answer.lon)) {
      latest = answer;
      state = answer.stale ? 'stale' : 'fix';
    } else {
      state = 'searching';
    }
    placeMarker();
    ensureLayer();
    if (latest && (flyNext || follow)) {
      goTo(flyNext);
      flyNext = false;
    }
    paintButton();
  }

  async function press() {
    const w = words();
    if (follow) { follow = false; paintButton(); return; }
    if (state === 'locked' || state === 'unknown' || state === 'unavailable') {
      const answer = await window.BothyGPS.position({prompt: true});
      update(answer);
      if (answer.locked) return;
      if (answer.unavailable) { showNote(w.noData); return; }
    }
    if (!latest) { showNote(w.searching); return; }
    showNote('');
    follow = true;
    goTo(true);
    paintButton();
    if (watcher) watcher.now();
  }

  function control() {
    return {
      onAdd() {
        const group = document.createElement('div');
        group.className = 'maplibregl-ctrl maplibregl-ctrl-group bothy-gps-ctrl';
        group.hidden = true;
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'bothy-gps-button';
        button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg>';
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
    if (!instance || map === instance || !window.BothyGPS || typeof maplibregl === 'undefined') return;
    map = instance;
    map.addControl(control(), 'top-right');
    map.on('load', ensureLayer);
    map.on('style.load', () => setTimeout(ensureLayer, 0));
    // Moving the map by hand stops following; the page's own moves (easeTo) carry no originalEvent.
    map.on('dragstart', event => { if (event.originalEvent && follow) { follow = false; paintButton(); } });
    window.addEventListener('bothyLookChanged', () => {
      try {
        if (map.getLayer(FILL)) map.setPaintProperty(FILL, 'fill-color', accent());
        if (map.getLayer(LINE)) map.setPaintProperty(LINE, 'line-color', accent());
      } catch (_) { /* the style is being replaced; style.load adds them again */ }
    });
    watcher = window.BothyGPS.watch(update, 3000);
  }

  window.BothyMapPosition = Object.freeze({
    attach,
    current: () => (latest && !latest.stale ? latest : null),
  });
})();
