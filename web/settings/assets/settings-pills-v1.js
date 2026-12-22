/* BOTHY_SETTINGS_PILLS_V1
   The small badges at the top right of Settings cards. The page scripts keep writing their raw state
   into them ("protected", "wifi on", "12 verified", "0"); this shows a badge only when there is something
   to know, in plain English or German, and hides it otherwise. */
(() => {
  'use strict';
  const de = () => (document.documentElement.lang || '').toLowerCase().startsWith('de');
  const say = (en, deText) => de() ? deText : en;
  const count = raw => { const n = Number(String(raw).trim()); return Number.isFinite(n) && n > 0 ? [String(n)] : null; };
  const has = (pill, name) => pill.classList.contains(name);

  // id -> (raw text, pill) -> [text, tone] to show it, or null to hide it.
  const RULES = {
    controlPlaneState: raw => /error/i.test(raw) ? [say('Problem', 'Problem'), 'bad'] : null,
    powerMode: (raw, pill) => has(pill, 'pending') ? [say('Changed by hand', 'Von Hand geändert'), 'warn']
      : /^manual$/i.test(raw) ? [say('No profile', 'Kein Profil'), 'muted'] : null,
    wifiState: raw => /hotspot/i.test(raw) ? [say('Hotspot on', 'Hotspot an'), 'ok']
      : /missing|not detected|fehlt|nicht gefunden/i.test(raw) ? [say('No Wi-Fi', 'Kein WLAN'), 'warn'] : null,
    kioskState: raw => /restart/i.test(raw) ? [say('Restart needed', 'Neustart nötig'), 'warn'] : null,
    brightnessSupport: raw => /unsupported/i.test(raw) ? [say('Not available', 'Nicht verfügbar'), 'muted'] : null,
    screenSupport: raw => /unsupported/i.test(raw) ? [say('Not available', 'Nicht verfügbar'), 'muted'] : null,
    // Its own script already writes the words in the right language; only the fine state is hidden.
    trackpadSettingsState: (raw, pill) => has(pill, 'ok') || /^(--|…|)$/.test(raw.trim()) ? null : [raw.trim(), 'warn'],
    opsOverallState: raw => /attention/i.test(raw) ? [say('Needs attention', 'Braucht Aufmerksamkeit'), 'warn']
      : /unavailable/i.test(raw) ? [say('Unavailable', 'Nicht verfügbar'), 'bad'] : null,
    diagnosticsState: raw => /^ready$/i.test(raw.trim()) ? [say('Ready to download', 'Bereit zum Herunterladen'), 'ok'] : null,
    previousProfileState: raw => /^(none|--|…|)$/i.test(raw.trim()) ? null : [raw.trim(), 'muted'],
    auditState: raw => /chain error/i.test(raw) ? [say('Damaged', 'Beschädigt'), 'bad'] : null,
    wifiNetworkCount: count,
    wifiSavedCount: count,
    bluetoothDeviceCount: count,
    wifiHotspotClientBadge: count,
    wifiHotspotState: (raw, pill) => has(pill, 'ok') || has(pill, 'pending') ? [raw.trim(), has(pill, 'ok') ? 'ok' : 'warn'] : null,
  };
  // Tones use the classes Settings already colours: ok green, pending amber, failed red, muted grey.
  const TONES = {ok: 'ok', warn: 'pending', bad: 'failed', muted: 'muted'};

  function apply(pill) {
    const rule = RULES[pill.id];
    if (!rule) return;
    const text = pill.textContent || '';
    if (text !== pill.dataset.pillShown) pill.dataset.pillRaw = text;  // a page script wrote a new state
    const result = rule(pill.dataset.pillRaw || '', pill);
    if (!result) {
      pill.style.setProperty('display', 'none', 'important');
      pill.dataset.pillShown = text;
      return;
    }
    const [shown, tone] = result;
    pill.style.removeProperty('display');
    Object.values(TONES).forEach(name => pill.classList.toggle(name, name === TONES[tone]));
    pill.dataset.pillShown = shown;
    if (pill.textContent !== shown) pill.textContent = shown;
  }

  function boot() {
    const pills = Object.keys(RULES).map(id => document.getElementById(id)).filter(Boolean);
    const watch = new MutationObserver(records => {
      new Set(records.map(record => record.target.nodeType === 1 ? record.target : record.target.parentElement))
        .forEach(node => { const pill = node?.closest?.('[id]'); if (pill && RULES[pill.id]) apply(pill); });
    });
    pills.forEach(pill => {
      apply(pill);
      watch.observe(pill, {childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class']});
    });
    const again = () => pills.forEach(apply);
    window.addEventListener('bothyLanguageChanged', again);
    new MutationObserver(again).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once: true});
  else boot();
})();
