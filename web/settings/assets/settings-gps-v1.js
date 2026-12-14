/* BOTHY_GPS_V1: the GPS receiver card in Settings › Power + radios: whether GPS is on, the fix, the satellites,
   where the clock takes its time from, and the position (Settings is unlocked, so the position may be shown).
   The receiver is switched on and off on the device (sudo bothy gps on|off), since that changes config.txt. */
(() => {
  'use strict';
  if (window.__BOTHY_SETTINGS_GPS_V1__) return;
  window.__BOTHY_SETTINGS_GPS_V1__ = true;

  const COPY = {
    en: {kicker: 'Location', title: 'GPS receiver', fix: 'Fix', satellites: 'Satellites', clock: 'Clock', position: 'Position',
         note: 'Switch the receiver on or off on the device: sudo bothy gps on (or off), then restart.',
         off: 'off', on: 'fix', searching: 'searching', noReceiver: 'no data', noGpsd: 'gpsd stopped', problem: 'setting', unknown: 'checking',
         none: 'none', used: (u, s) => `${u} of ${s}`, gps: 'from GPS', network: 'from the network', unsynced: 'not set',
         offNote: 'No GPS receiver is switched on. For a board on the GPIO serial port (pins 8 and 10): sudo bothy gps on, then restart.',
         noReceiverNote: 'No data from the receiver. Check its wiring: its TX to pin 10 (GPIO 15), its RX to pin 8 (GPIO 14), power and ground. After sudo bothy gps on the device needs a restart.',
         searchingNote: 'Searching for satellites. Outdoors with a view of the sky this takes a minute or two.',
         noSignalNote: 'No satellite heard yet. The receiver needs its antenna plugged in and a view of the sky: by a window or outdoors, ceramic side up. The first fix can take several minutes.',
         fixNote: 'The map and Tools can use this position. Only this screen and browsers unlocked with the Settings PIN see it.',
         stale: 'last known'},
    de: {kicker: 'Standort', title: 'GPS-Empfänger', fix: 'Fix', satellites: 'Satelliten', clock: 'Uhr', position: 'Position',
         note: 'Den Empfänger am Gerät ein- oder ausschalten: sudo bothy gps on (oder off), danach neu starten.',
         off: 'aus', on: 'Fix', searching: 'sucht', noReceiver: 'keine Daten', noGpsd: 'gpsd gestoppt', problem: 'Einstellung', unknown: 'prüfen',
         none: 'keiner', used: (u, s) => `${u} von ${s}`, gps: 'per GPS', network: 'per Netzwerk', unsynced: 'nicht gestellt',
         offNote: 'Kein GPS-Empfänger eingeschaltet. Für ein Modul am seriellen GPIO-Anschluss (Pins 8 und 10): sudo bothy gps on, danach neu starten.',
         noReceiverNote: 'Keine Daten vom Empfänger. Verkabelung prüfen: sein TX an Pin 10 (GPIO 15), sein RX an Pin 8 (GPIO 14), Strom und Masse. Nach sudo bothy gps on braucht das Gerät einen Neustart.',
         searchingNote: 'Sucht Satelliten. Im Freien mit Blick zum Himmel dauert das ein bis zwei Minuten.',
         noSignalNote: 'Noch kein Satellit empfangen. Der Empfänger braucht seine angesteckte Antenne und freie Sicht zum Himmel: am Fenster oder im Freien, Keramikseite nach oben. Der erste Fix kann einige Minuten dauern.',
         fixNote: 'Karte und Werkzeuge können diese Position verwenden. Nur dieser Bildschirm und mit der Einstellungen-PIN entsperrte Browser sehen sie.',
         stale: 'zuletzt'}
  };
  const $ = id => document.getElementById(id);
  const lang = () => (/^de\b/i.test(document.documentElement.lang || '') ? 'de' : 'en');
  const t = key => COPY[lang()][key] ?? COPY.en[key];
  let summary = null, place = null;

  function paint() {
    const card = $('gpsSettingsCard');
    if (!card) return;
    card.querySelectorAll('[data-gps-i18n]').forEach(node => { if (node.id !== 'gpsNote') node.textContent = t(node.dataset.gpsI18n); });
    const state = summary ? summary.state : 'unknown';
    const pill = $('gpsState');
    const words = {off: 'off', fix: 'on', searching: 'searching', 'no-receiver': 'noReceiver', 'no-gpsd': 'noGpsd', problem: 'problem'};
    pill.textContent = t(words[state] || 'unknown');
    pill.classList.toggle('ok', state === 'fix');
    pill.classList.toggle('muted', state !== 'fix');
    const on = summary && summary.enabled;
    $('gpsFix').textContent = on && summary.fix ? summary.fix.toUpperCase() : on ? t('none') : '--';
    const sats = summary && summary.satellites || {};
    $('gpsSatellites').textContent = on && sats.seen != null ? t('used')(sats.used ?? 0, sats.seen) : '--';
    const clock = summary && summary.clock;
    $('gpsClock').textContent = !on ? '--' : clock === 'gps' ? t('gps') : clock === 'network' ? t('network') : clock === 'none' ? t('unsynced') : '--';
    $('gpsPosition').textContent = on && place && place.fix && window.BothyGPS
      ? window.BothyGPS.format(place.lat, place.lon) + (place.stale ? ` (${t('stale')})` : Number.isFinite(place.accuracy) ? ` ± ${Math.round(place.accuracy)} m` : '')
      : '--';
    $('gpsNote').textContent = state === 'off' ? t('offNote') : state === 'fix' ? t('fixNote') : state === 'searching' ? t(sats.seen ? 'searchingNote' : 'noSignalNote')
      : state === 'no-receiver' ? t('noReceiverNote') : t('note');
  }

  // Asks only while the card is on screen: not from another tab of Settings.
  async function refresh() {
    if (document.hidden || !$('gpsSettingsCard').getClientRects().length) return;
    try {
      const response = await fetch('/api/status', {cache: 'no-store', headers: {Accept: 'application/json'}});
      const data = await response.json();
      summary = data && data.gps || null;
    } catch (_) { summary = null; }
    if (summary && summary.enabled && window.BothyGPS) place = await window.BothyGPS.position();
    else place = null;
    paint();
  }

  function start() {
    if (!$('gpsSettingsCard')) return;
    paint();
    refresh();
    setInterval(refresh, 5000);
    if (window.IntersectionObserver) new IntersectionObserver(seen => { if (seen.some(s => s.isIntersecting)) refresh(); }).observe($('gpsSettingsCard'));
    new MutationObserver(paint).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
