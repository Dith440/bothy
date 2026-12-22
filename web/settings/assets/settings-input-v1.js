/* BOTHY_TRACKPAD_SETTINGS_V1 */
(() => {
  'use strict';
  if (window.__BOTHY_TRACKPAD_SETTINGS_V1__) return;
  window.__BOTHY_TRACKPAD_SETTINGS_V1__ = true;

  const API = 'http://127.0.0.1:8788/settings';
  const $ = (id) => document.getElementById(id);
  const COPY = {
    en: {
      kicker:'Trackpad', title:'Speed and scrolling', intro:'Takes effect at once, no restart needed.',
      pointerLabel:'Pointer speed', pointerHint:'From −1.00 to +1.00.',
      scrollLabel:'Scroll speed', scrollHint:'How far two fingers scroll.',
      naturalLabel:'Natural scrolling', naturalHint:'Move content in the same direction as your fingers.',
      slower:'Slower', default:'Default', faster:'Faster', apply:'Apply', reset:'Reset defaults',
      checking:'checking', ready:'ready', saving:'saving', unavailable:'local only',
      localOnly:'Available on the Bothy’s own screen only.',
      loaded:'', applied:'Trackpad settings applied.', saved:'Saved. Takes effect after the next start.',
      resetConfirm:'Reset pointer and scrolling speed to their default values?',
      serviceMissing:'The trackpad service on this Bothy isn’t answering.',
      notTouchpad:'The Bothy doesn’t see the trackpad as a trackpad right now.'
    },
    de: {
      kicker:'Trackpad', title:'Tempo und Scrollen', intro:'Wirkt sofort, ohne Neustart.',
      pointerLabel:'Zeigergeschwindigkeit', pointerHint:'Von −1,00 bis +1,00.',
      scrollLabel:'Scrollgeschwindigkeit', scrollHint:'Wie weit zwei Finger scrollen.',
      naturalLabel:'Natürliches Scrollen', naturalHint:'Der Inhalt bewegt sich in dieselbe Richtung wie die Finger.',
      slower:'Langsamer', default:'Standard', faster:'Schneller', apply:'Anwenden', reset:'Standardwerte',
      checking:'prüfen', ready:'bereit', saving:'speichern', unavailable:'nur lokal',
      localOnly:'Nur am Bildschirm des Bothy verfügbar.',
      loaded:'', applied:'Trackpad-Einstellungen angewendet.', saved:'Gespeichert. Wirkt nach dem nächsten Start.',
      resetConfirm:'Zeiger- und Scrollgeschwindigkeit auf Standardwerte zurücksetzen?',
      serviceMissing:'Der Trackpad-Dienst auf diesem Bothy antwortet nicht.',
      notTouchpad:'Der Bothy erkennt das Trackpad gerade nicht als Trackpad.'
    }
  };

  let state = null;
  function language() {
    try { return String(localStorage.getItem('bothy.lang') || document.documentElement.lang || 'en').toLowerCase().startsWith('de') ? 'de' : 'en'; }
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
    window.addEventListener('bothyLanguageChanged', applyLanguage);
    document.addEventListener('click', (event) => {
      if (event.target.closest('.cf-lang [data-lang]')) setTimeout(applyLanguage, 0);
      if (event.target.closest('[data-settings-category-target="input"]')) load();
    });
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
