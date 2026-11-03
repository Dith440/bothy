/* CYBERDECK_TRACKPAD_SETTINGS_V1 */
(() => {
  'use strict';
  if (window.__CYBERDECK_TRACKPAD_SETTINGS_V1__) return;
  window.__CYBERDECK_TRACKPAD_SETTINGS_V1__ = true;

  const API = 'http://127.0.0.1:8788/settings';
  const $ = (id) => document.getElementById(id);
  const COPY = {
    en: {
      kicker:'Trackpad', title:'IQS550 controls', intro:'These controls update the local Labwc input profile and apply without rebooting.',
      pointerLabel:'Pointer speed', pointerHint:'Labwc pointer speed from −1.00 to +1.00.',
      scrollLabel:'Scroll speed', scrollHint:'Multiplies two-finger scroll distance.',
      naturalLabel:'Natural scrolling', naturalHint:'Move content in the same direction as your fingers.',
      slower:'Slower', default:'Default', faster:'Faster', apply:'Apply', reset:'Reset defaults',
      checking:'checking', ready:'ready', saving:'saving', unavailable:'local only',
      localOnly:'Available from the Raspberry Pi display only.',
      loaded:'Current trackpad profile loaded.', applied:'Trackpad settings applied.', saved:'Saved. Labwc will use the settings at the next desktop start.',
      resetConfirm:'Reset pointer and scrolling speed to their default values?',
      serviceMissing:'The local trackpad settings helper is not reachable. Install or start the Cyberdeck trackpad settings service on the Pi.',
      notTouchpad:'The IQS550 is not currently classified as a touchpad.'
    },
    de: {
      kicker:'Trackpad', title:'IQS550-Steuerung', intro:'Diese Regler aktualisieren das lokale Labwc-Eingabeprofil und werden ohne Neustart angewendet.',
      pointerLabel:'Zeigergeschwindigkeit', pointerHint:'Labwc-Zeigergeschwindigkeit von −1,00 bis +1,00.',
      scrollLabel:'Scrollgeschwindigkeit', scrollHint:'Multipliziert die Strecke beim Scrollen mit zwei Fingern.',
      naturalLabel:'Natürliches Scrollen', naturalHint:'Der Inhalt bewegt sich in dieselbe Richtung wie die Finger.',
      slower:'Langsamer', default:'Standard', faster:'Schneller', apply:'Anwenden', reset:'Standardwerte',
      checking:'prüfen', ready:'bereit', saving:'speichern', unavailable:'nur lokal',
      localOnly:'Nur am Bildschirm des Raspberry Pi verfügbar.',
      loaded:'Aktuelles Trackpad-Profil geladen.', applied:'Trackpad-Einstellungen angewendet.', saved:'Gespeichert. Labwc verwendet die Werte beim nächsten Desktop-Start.',
      resetConfirm:'Zeiger- und Scrollgeschwindigkeit auf Standardwerte zurücksetzen?',
      serviceMissing:'Der lokale Trackpad-Einstellungsdienst ist nicht erreichbar. Installiere oder starte den Cyberdeck-Trackpad-Dienst auf dem Pi.',
      notTouchpad:'Der IQS550 wird derzeit nicht als Trackpad erkannt.'
    }
  };

  let state = null;
  function language() {
    try { return String(localStorage.getItem('cyberdeck.lang') || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en'; }
    catch (_) { return 'en'; }
  }
  function t(key) { return COPY[language()]?.[key] || COPY.en[key] || key; }
  function applyLanguage() {
    document.querySelectorAll('[data-trackpad-i18n]').forEach((node) => {
      const value = t(node.dataset.trackpadI18n);
      if (value) node.textContent = value;
    });
    if (!state) setMessage(t('localOnly'));
  }
  function setMessage(message, status='') {
    const node = $('trackpadSettingsMessage');
    if (node) node.textContent = message;
    const pill = $('trackpadSettingsState');
    if (pill) {
      pill.textContent = status ? t(status) : t('ready');
      pill.classList.toggle('ok', status === 'ready');
      pill.classList.toggle('muted', status !== 'ready');
    }
  }
  function setAvailable(available) {
    const card = $('trackpadSettingsCard');
    card?.classList.toggle('is-unavailable', !available);
    card?.querySelectorAll('input,button').forEach((node) => { node.disabled = !available; });
  }
  function renderValues() {
    const pointer = Number($('trackpadPointerSpeed')?.value || 0);
    const scroll = Number($('trackpadScrollFactor')?.value || 1);
    if ($('trackpadPointerSpeedValue')) $('trackpadPointerSpeedValue').textContent = `${pointer >= 0 ? '+' : ''}${pointer.toFixed(2)}`;
    if ($('trackpadScrollFactorValue')) $('trackpadScrollFactorValue').textContent = `${scroll.toFixed(2)}×`;
  }
  async function api(options={}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(API, {
        ...options,
        mode:'cors',
        cache:'no-store',
        credentials:'omit',
        headers:{'Accept':'application/json', ...(options.headers || {})},
        signal:controller.signal
      });
      const text = await response.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch (_) { data = {error:text || `HTTP ${response.status}`}; }
      if (!response.ok || data.ok === false) throw new Error(data.error || data.message || `HTTP ${response.status}`);
      return data;
    } finally { clearTimeout(timeout); }
  }
  function render(data) {
    state = data;
    const settings = data.settings || {};
    if ($('trackpadPointerSpeed')) $('trackpadPointerSpeed').value = Number(settings.pointer_speed ?? 0);
    if ($('trackpadScrollFactor')) $('trackpadScrollFactor').value = Number(settings.scroll_factor ?? 1);
    if ($('trackpadNaturalScroll')) $('trackpadNaturalScroll').checked = Boolean(settings.natural_scroll);
    renderValues();
    setAvailable(true);
    if (data.device?.found && data.device?.touchpad === false) setMessage(t('notTouchpad'), 'unavailable');
    else setMessage(t('loaded'), 'ready');
  }
  async function load() {
    setMessage(t('checking'), 'checking');
    try { render(await api()); }
    catch (error) {
      state = null;
      setAvailable(false);
      setMessage(error.name === 'AbortError' ? t('serviceMissing') : `${t('serviceMissing')} (${error.message})`, 'unavailable');
    }
  }
  async function save() {
    const button = $('trackpadApply');
    const payload = {
      pointer_speed:Number($('trackpadPointerSpeed')?.value || 0),
      scroll_factor:Number($('trackpadScrollFactor')?.value || 1),
      natural_scroll:Boolean($('trackpadNaturalScroll')?.checked)
    };
    button && (button.disabled = true);
    setMessage(t('saving'), 'saving');
    try {
      const data = await api({method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
      render(data);
      setMessage(data.reloaded ? t('applied') : t('saved'), 'ready');
    } catch (error) {
      setMessage(error.message || t('serviceMissing'), 'unavailable');
    } finally { if (button) button.disabled = false; }
  }
  async function reset() {
    if (!window.confirm(t('resetConfirm'))) return;
    if ($('trackpadPointerSpeed')) $('trackpadPointerSpeed').value = '0';
    if ($('trackpadScrollFactor')) $('trackpadScrollFactor').value = '1';
    renderValues();
    await save();
  }
  function boot() {
    applyLanguage();
    $('trackpadPointerSpeed')?.addEventListener('input', renderValues);
    $('trackpadScrollFactor')?.addEventListener('input', renderValues);
    $('trackpadApply')?.addEventListener('click', save);
    $('trackpadReset')?.addEventListener('click', reset);
    window.addEventListener('cyberdeckLanguageChanged', applyLanguage);
    document.addEventListener('click', (event) => {
      if (event.target.closest('.cf-lang [data-lang]')) setTimeout(applyLanguage, 0);
      if (event.target.closest('[data-settings-category-target="input"]')) load();
    });
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
