/* BOTHY_UPS_HEADER_WIDGET_V3_3_0 */
/* BOTHY_UPS_HEADER_STATIC_SLOT_V1 */
(() => {
  'use strict';
  const VERSION = '3.3.1';
  // Through nginx, so the reading also arrives on a phone or PC, not only on the deck itself.
  const ENDPOINT = '/api/ups/status.json';
  const POLL_MS = 5000;
  const STALE_SECONDS = 45;
  const BUTTON_ID = 'cd-ups-v3-button';
  const PANEL_ID = 'cd-ups-v3-panel';
  const RING_CIRCUMFERENCE = 175.93;
  const CACHE_KEY = 'bothy.ups.v3.lastStatus.3.3';
  const NONE_KEY = 'bothy.ups.none';  // '1' while the device has no battery (read by topbar-first-frame-v1.js)

  if (window.__bothyUpsHeaderV3 === VERSION) return;
  window.__bothyUpsHeaderV3 = VERSION;

  let button = null;
  let panel = null;
  let lastStatus = null;
  let timer = null;

  const labels = {
    en: {
      battery: 'UPS battery',
      external: 'External power',
      onBattery: 'On battery',
      low: 'Battery low',
      critical: 'Battery critical',
      unavailable: 'UPS unavailable',
      stale: 'UPS data stale',
      voltage: 'Voltage',
      updated: 'Updated',
      runtime: 'Runtime',
      powerDraw: 'Power draw',
      powerFlow: 'Power flow',
      current: 'Current',
      charging: 'Charging',
      calculating: 'Calculating…',
      notAvailable: 'Not available',
      monitorMethod: 'UPS monitor estimate',
      autoCapacityMethod: 'Auto-calibrated load estimate',
      capacityMethod: 'Configured-capacity estimate',
            reserveMethod: 'Reserve reached',
      learningMethod: 'Learning discharge rate',
      powerMissing: 'Current sensor data unavailable',
      estimate: 'Charge level is estimated from battery voltage.',
      powerEstimate: 'Runtime follows the UPS monitor when available. Effective battery capacity is learned automatically from runtime and net battery draw.',
      close: 'Close',
      live: 'Live power status',
      supplied: 'Power adapter detected',
      discharging: 'Running from the UPS battery',
      staleHint: 'Waiting for fresh monitor data',
      unavailableHint: 'The local UPS bridge is not responding'
    },
    de: {
      battery: 'USV-Akku',
      external: 'Externe Stromversorgung',
      onBattery: 'Akkubetrieb',
      low: 'Akkustand niedrig',
      critical: 'Akkustand kritisch',
      unavailable: 'USV nicht verfügbar',
      stale: 'USV-Daten veraltet',
      voltage: 'Spannung',
      updated: 'Aktualisiert',
      runtime: 'Laufzeit',
      powerDraw: 'Leistungsaufnahme',
      powerFlow: 'Leistungsfluss',
      current: 'Strom',
      charging: 'Wird geladen',
      calculating: 'Wird berechnet…',
      notAvailable: 'Nicht verfügbar',
      monitorMethod: 'Schätzung des USV-Monitors',
      autoCapacityMethod: 'Automatisch kalibrierte Lastschätzung',
      capacityMethod: 'Schätzung mit konfigurierter Kapazität',
            reserveMethod: 'Reserve erreicht',
      learningMethod: 'Entladerate wird gelernt',
      powerMissing: 'Keine Stromsensordaten verfügbar',
      estimate: 'Der Ladezustand wird aus der Akkuspannung geschätzt.',
      powerEstimate: 'Die Laufzeit folgt nach Möglichkeit dem USV-Monitor. Die effektive Akkukapazität wird automatisch aus Laufzeit und Netto-Akkuleistung gelernt.',
      close: 'Schließen',
      live: 'Live-Stromstatus',
      supplied: 'Netzteil erkannt',
      discharging: 'Betrieb über den USV-Akku',
      staleHint: 'Warte auf aktuelle Monitordaten',
      unavailableHint: 'Die lokale USV-Schnittstelle antwortet nicht'
    }
  };

  const language = () => {
    const doc = String(document.documentElement.lang || '').toLowerCase();
    if (doc.startsWith('de')) return 'de';
    try {
      const saved = String(localStorage.getItem('bothy.lang') || localStorage.getItem('bothy-language') || '').toLowerCase();
      if (saved.startsWith('de')) return 'de';
    } catch (_) {}
    return 'en';
  };
  const t = key => labels[language()][key] || labels.en[key] || key;
  const finite = value => { const n = Number(value); return Number.isFinite(n) ? n : null; };
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function normalize(raw) {
    if (!raw || raw.ok !== true) return null;
    const battery = raw.battery && typeof raw.battery === 'object' ? raw.battery : {};
    const powerBlock = raw.power && typeof raw.power === 'object' ? raw.power : {};
    const runtimeBlock = raw.runtime && typeof raw.runtime === 'object' ? raw.runtime : {};
    const percent = finite(battery.estimated_percent ?? battery.percent);
    const voltage = finite(battery.voltage_v ?? battery.voltage);
    const epoch = finite(raw.timestamp_epoch ?? raw.updated_epoch);
    if (percent === null || epoch === null) return null;   // some batteries report no voltage
    const age = Math.max(0, Date.now() / 1000 - epoch);
    const power = finite(powerBlock.power_w);
    const current = finite(powerBlock.current_a);
    const runtimeMinutes = finite(runtimeBlock.minutes);
    return {
      percent: clamp(percent, 0, 100),
      voltage,
      sampledAt: epoch * 1000,
      age,
      stale: age > STALE_SECONDS,
      external: raw.charger_present === true,
      power: power === null ? null : Math.max(0, power),
      current: current === null ? null : Math.max(0, current),
      powerAvailable: powerBlock.available === true && (power !== null || current !== null),
      powerProvisional: powerBlock.provisional !== false,
      runtimeMinutes: runtimeMinutes === null ? null : Math.max(0, runtimeMinutes),
      runtimeAvailable: runtimeBlock.available === true && runtimeMinutes !== null,
      runtimeMethod: String(runtimeBlock.method || 'none'),
      runtimeReason: String(runtimeBlock.reason || 'unavailable'),
      reservePercent: finite(runtimeBlock.reserve_percent),
      capacityWh: finite(runtimeBlock.capacity_wh)
    };
  }

  function refreshAge(status) {
    if (!status) return status;
    status.age = Math.max(0, (Date.now() - status.sampledAt) / 1000);
    status.stale = status.age > STALE_SECONDS;
    return status;
  }

  function visualState(status) {
    if (!status || status.stale) return 'offline';
    if (status.percent < 15) return 'critical';
    if (status.percent < 35) return 'low';
    return 'normal';
  }

  function stateCopy(status) {
    if (!status) return { title: t('unavailable'), hint: t('unavailableHint') };
    if (status.stale) return { title: t('stale'), hint: t('staleHint') };
    if (status.external) return { title: t('external'), hint: t('supplied') };
    if (status.percent < 15) return { title: t('critical'), hint: t('discharging') };
    if (status.percent < 35) return { title: t('low'), hint: t('discharging') };
    return { title: t('onBattery'), hint: t('discharging') };
  }

  function removeLegacyDom() {
    ['cd-ups-header-widget','cd-ups-header-panel','cd-ups-header-popover'].forEach(id => {
      const node = document.getElementById(id);
      if (node) node.remove();
    });
  }

  function cacheStatus(status) {
    if (!status || status.stale) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        percent: status.percent,
        voltage: status.voltage,
        external: status.external === true,
        power: status.power,
        current: status.current,
        powerAvailable: status.powerAvailable === true,
        runtimeMinutes: status.runtimeMinutes,
        runtimeAvailable: status.runtimeAvailable === true,
        runtimeMethod: status.runtimeMethod,
        runtimeReason: status.runtimeReason,
        reservePercent: status.reservePercent,
        capacityWh: status.capacityWh,
        sampledAt: status.sampledAt,
        savedAt: Date.now()
      }));
    } catch (_) {}
  }

  function loadCachedStatus() {
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (!raw || !Number.isFinite(Number(raw.percent)) || !Number.isFinite(Number(raw.savedAt))) return null;
      const sampledAt = Number.isFinite(Number(raw.sampledAt)) && Number(raw.sampledAt) > 0 ? Number(raw.sampledAt) : Number(raw.savedAt);
      const age = Math.max(0, (Date.now() - sampledAt) / 1000);
      return {
        percent: clamp(Number(raw.percent), 0, 100),
        voltage: finite(raw.voltage),
        external: raw.external === true,
        power: Number.isFinite(Number(raw.power)) ? Math.max(0, Number(raw.power)) : null,
        current: Number.isFinite(Number(raw.current)) ? Math.max(0, Number(raw.current)) : null,
        powerAvailable: raw.powerAvailable === true,
        powerProvisional: true,
        runtimeMinutes: Number.isFinite(Number(raw.runtimeMinutes)) ? Math.max(0, Number(raw.runtimeMinutes)) : null,
        runtimeAvailable: raw.runtimeAvailable === true,
        runtimeMethod: String(raw.runtimeMethod || 'none'),
        runtimeReason: String(raw.runtimeReason || 'unavailable'),
        reservePercent: Number.isFinite(Number(raw.reservePercent)) ? Number(raw.reservePercent) : null,
        capacityWh: Number.isFinite(Number(raw.capacityWh)) ? Number(raw.capacityWh) : null,
        sampledAt,
        age,
        stale: age > STALE_SECONDS
      };
    } catch (_) {
      return null;
    }
  }

  function buttonMarkup() {
    return '<svg class="ups-v3-icon" viewBox="0 0 28 16" aria-hidden="true"><rect class="ups-v3-outline" x="1" y="1" width="23" height="14" rx="3"/><rect class="ups-v3-terminal" x="25" y="5" width="3" height="6" rx="1"/><rect class="ups-v3-fill" x="4" y="4" width="0" height="8" rx="1"/><path class="ups-v3-bolt" d="M14 1 9 9h3l-1 6 6-9h-3z"/></svg><span class="ups-v3-percent">--%</span><span class="ups-v3-dot" aria-hidden="true"></span><span class="ups-v3-voltage">--.--V</span>';
  }

  function prepareButton(el) {
    el.id = BUTTON_ID;
    el.type = 'button';
    el.dataset.version = VERSION;
    el.dataset.prerendered = '1';
    if (!el.dataset.state) el.dataset.state = 'offline';
    if (!el.dataset.external) el.dataset.external = '0';
    el.setAttribute('aria-haspopup', 'dialog');
    if (!el.hasAttribute('aria-expanded')) el.setAttribute('aria-expanded', 'false');
    if (!el.querySelector('.ups-v3-icon') || !el.querySelector('.ups-v3-percent') || !el.querySelector('.ups-v3-voltage')) {
      el.innerHTML = buttonMarkup();
    }
    if (el.dataset.boundVersion !== VERSION) {
      el.addEventListener('click', () => panel && panel.dataset.open === '1' ? closePanel() : openPanel());
      el.dataset.boundVersion = VERSION;
    }
    return el;
  }

  function makeButton() {
    return prepareButton(document.createElement('button'));
  }

  function makePanel() {
    const el = document.createElement('section');
    el.id = PANEL_ID;
    el.dataset.open = '0';
    el.dataset.state = 'offline';
    el.dataset.external = '0';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'false');
    el.setAttribute('aria-label', t('battery'));
    document.body.appendChild(el);
    return el;
  }

  function relativeAge(status) {
    if (!status || !Number.isFinite(status.age)) return '—';
    const seconds = Math.max(0, Math.round(status.age));
    if (seconds < 2) return language() === 'de' ? 'gerade eben' : 'just now';
    return `${seconds}s`;
  }

  function ringOffset(percent, usable) {
    if (!usable) return RING_CIRCUMFERENCE.toFixed(2);
    return (RING_CIRCUMFERENCE * (1 - clamp(percent, 0, 100) / 100)).toFixed(2);
  }

  function formatPower(watts) {
    if (!Number.isFinite(watts)) return '—';
    return `${watts < 10 ? watts.toFixed(1) : watts.toFixed(0)} W`;
  }

  function formatCurrent(amps) {
    if (!Number.isFinite(amps)) return '—';
    if (amps < 1) return `${Math.round(amps * 1000)} mA`;
    return `${amps.toFixed(2)} A`;
  }

  function formatRuntime(status) {
    if (!status || status.stale) return '—';
    if (status.external) return t('charging');
    if (status.runtimeAvailable && Number.isFinite(status.runtimeMinutes)) {
      const minutes = Math.max(0, Math.round(status.runtimeMinutes));
      if (minutes < 60) return `${minutes} min`;
      if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
      return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
    }
    if (status.runtimeReason === 'calibrating') return t('calculating');
    return '—';
  }

  function runtimeHint(status) {
    if (!status || status.stale) return t('notAvailable');
    if (status.external) return t('supplied');
    if (status.runtimeAvailable) {
      if (status.runtimeMethod === 'monitor') return t('monitorMethod');
      if (status.runtimeMethod === 'auto_capacity') return t('autoCapacityMethod');
      if (status.runtimeMethod === 'capacity') return t('capacityMethod');
      if (status.runtimeMethod === 'reserve') return t('reserveMethod');
    }
    if (status.runtimeReason === 'calibrating') return t('learningMethod');
    if (status.runtimeReason === 'power_unavailable') return t('powerMissing');
    return t('notAvailable');
  }

  function renderPanel() {
    if (!panel) return;
    const s = refreshAge(lastStatus);
    const usable = !!(s && !s.stale);
    const copy = stateCopy(s);
    const percent = usable ? Math.round(s.percent) : null;
    const progress = usable ? clamp(percent, 0, 100) : 0;
    const offset = ringOffset(progress, usable);
    const external = usable && s.external;
    const state = visualState(s);
    const powerLabel = external ? t('powerFlow') : t('powerDraw');
    panel.dataset.state = state;
    panel.dataset.external = external ? '1' : '0';
    panel.setAttribute('aria-label', `${t('battery')}: ${copy.title}`);
    panel.innerHTML = `
      <div class="ups-v3-head">
        <div>
          <p class="ups-v3-kicker">BOTHY POWER</p>
          <h2>${escapeHtml(t('battery'))}</h2>
        </div>
        <button class="ups-v3-close" type="button" data-cd-icon-only aria-label="${escapeHtml(t('close'))}">×</button>
      </div>
      <div class="ups-v3-status-row">
        <span class="ups-v3-status-badge"><span class="ups-v3-status-dot" aria-hidden="true"></span>${escapeHtml(copy.title)}</span>
        <span class="ups-v3-updated">${escapeHtml(t('updated'))} ${escapeHtml(relativeAge(s))}</span>
      </div>
      <div class="ups-v3-hero">
        <div class="ups-v3-ring" aria-hidden="true">
          <svg viewBox="0 0 64 64">
            <circle class="ups-v3-ring-track" cx="32" cy="32" r="28"></circle>
            <circle class="ups-v3-ring-meter" cx="32" cy="32" r="28" stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${offset}"></circle>
          </svg>
          <span class="ups-v3-ring-bolt">⚡</span>
        </div>
        <div>
          <div class="ups-v3-big">${usable ? `${percent}%` : '--%'}</div>
          <div class="ups-v3-state">${escapeHtml(copy.title)}</div>
          <div class="ups-v3-substate">${escapeHtml(copy.hint)}</div>
        </div>
      </div>
      <div class="ups-v3-progress" role="progressbar" aria-label="${escapeHtml(t('battery'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${usable ? progress : 0}">
        <svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
          <rect class="ups-v3-progress-track" x="0" y="0" width="100" height="8" rx="4"></rect>
          <rect class="ups-v3-progress-fill" x="0" y="0" width="${progress}" height="8" rx="4"></rect>
        </svg>
      </div>
      <div class="ups-v3-metrics">
        <div class="ups-v3-metric ups-v3-metric--runtime">
          <span class="ups-v3-metric-label">${escapeHtml(t('runtime'))}</span>
          <span class="ups-v3-metric-value">${escapeHtml(formatRuntime(s))}</span>
          <span class="ups-v3-metric-hint">${escapeHtml(runtimeHint(s))}</span>
        </div>
        <div class="ups-v3-metric">
          <span class="ups-v3-metric-label">${escapeHtml(powerLabel)}</span>
          <span class="ups-v3-metric-value">${usable && s.powerAvailable ? escapeHtml(formatPower(s.power)) : '—'}</span>
          <span class="ups-v3-metric-hint">${usable && s.powerAvailable ? escapeHtml(t('live')) : escapeHtml(t('notAvailable'))}</span>
        </div>
        <div class="ups-v3-metric">
          <span class="ups-v3-metric-label">${escapeHtml(t('current'))}</span>
          <span class="ups-v3-metric-value">${usable && s.powerAvailable ? escapeHtml(formatCurrent(s.current)) : '—'}</span>
        </div>
        <div class="ups-v3-metric">
          <span class="ups-v3-metric-label">${escapeHtml(t('voltage'))}</span>
          <span class="ups-v3-metric-value">${usable && s.voltage !== null ? `${s.voltage.toFixed(3)} V` : '—'}</span>
        </div>
      </div>
      <p class="ups-v3-note"><span class="ups-v3-note-icon" aria-hidden="true">◇</span><span>${escapeHtml(t('estimate'))} ${escapeHtml(t('powerEstimate'))}</span></p>`;

    const close = panel.querySelector('.ups-v3-close');
    if (close) close.addEventListener('click', closePanel);
  }

  function openPanel() {
    if (!panel || !button) return;
    renderPanel();
    panel.dataset.open = '1';
    button.setAttribute('aria-expanded', 'true');
  }

  function closePanel() {
    if (!panel || !button) return;
    panel.dataset.open = '0';
    button.setAttribute('aria-expanded', 'false');
  }

  function render(status) {
    lastStatus = refreshAge(status);
    if (!button) return;
    const usable = !!(status && !status.stale);
    const state = visualState(status);
    const external = usable && status.external;
    button.dataset.state = state;
    button.dataset.external = external ? '1' : '0';
    const percentText = usable ? `${Math.round(status.percent)}%` : '--%';
    const voltageText = usable && status.voltage !== null ? `${status.voltage.toFixed(2)}V` : '--.--V';
    const fill = button.querySelector('.ups-v3-fill');
    if (fill) fill.setAttribute('width', usable ? String(Math.max(1, Math.round(17 * status.percent / 100))) : '0');
    const percent = button.querySelector('.ups-v3-percent');
    const voltage = button.querySelector('.ups-v3-voltage');
    if (percent) percent.textContent = percentText;
    if (voltage) voltage.textContent = voltageText;
    const copy = stateCopy(status);
    let title = usable ? `${t('battery')}: ${Math.round(status.percent)}%, ${copy.title}${status.voltage !== null ? `, ${status.voltage.toFixed(2)} V` : ''}` : copy.title;
    if (usable && status.powerAvailable && Number.isFinite(status.power)) title += `, ${formatPower(status.power)}`;
    if (usable && !status.external && status.runtimeAvailable) title += `, ${formatRuntime(status)}`;
    button.title = title;
    button.setAttribute('aria-label', title);
    if (panel) {
      panel.dataset.state = state;
      panel.dataset.external = external ? '1' : '0';
    }
    if (panel && panel.dataset.open === '1') renderPanel();
  }

  async function fetchStatus() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(`${ENDPOINT}?t=${Date.now()}`, { cache:'no-store', mode:'cors', credentials:'omit', signal:controller.signal, headers:{Accept:'application/json'} });
      if (!response.ok) {
        // No battery on this device: say so, so the top bar can leave the button out.
        const body = await response.json().catch(() => null);
        return body && body.driver === 'none' ? { noBattery: true } : null;
      }
      const body = await response.json();
      if (body && body.ok === false && body.driver === 'none') return { noBattery: true };
      return normalize(body);
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  // A device without a battery shows no battery button. It comes back by itself when a battery
  // turns up (BOTHY_POWER=auto keeps looking).
  function setNoBattery(none) {
    try { if (none) localStorage.setItem(NONE_KEY, '1'); else localStorage.removeItem(NONE_KEY); } catch (_) {}
    const slot = button && button.closest('[data-cd-ups-v3-slot]');
    const target = slot || button;
    if (!target) return;
    if (none) target.style.setProperty('display', 'none', 'important');
    else target.style.removeProperty('display');
    if (none && panel && panel.dataset.open === '1') panel.dataset.open = '0';
  }

  async function poll() {
    const status = await fetchStatus();
    if (status && status.noBattery) {
      setNoBattery(true);
      return;
    }
    setNoBattery(false);
    if (status) {
      cacheStatus(status);
      render(status);
    } else if (lastStatus) {
      render(lastStatus);
    } else {
      render(null);
    }
  }

  function install() {
    const header = document.getElementById('cf-header') || document.querySelector('header.cf-header');
    if (!header) return false;
    removeLegacyDom();
    const oldPanel = document.getElementById(PANEL_ID);
    if (oldPanel) oldPanel.remove();

    const existingButton = document.getElementById(BUTTON_ID);
    button = existingButton ? prepareButton(existingButton) : makeButton();
    panel = makePanel();

    if (!button.isConnected) {
      const slot = header.querySelector('[data-cd-ups-v3-slot]');
      const temperature = header.querySelector('.cf-status');
      if (slot) {
        slot.replaceChildren(button);
        slot.removeAttribute('aria-hidden');
      } else if (temperature) {
        header.insertBefore(button, temperature);
      } else {
        header.appendChild(button);
      }
    }

    const cached = loadCachedStatus();
    render(cached);
    schedulePolling();
    return true;
  }

  function boot(attempt = 0) {
    if (install()) return;
    if (attempt < 80) setTimeout(() => boot(attempt + 1), 100);
  }

  document.addEventListener('click', event => {
    if (panel && panel.dataset.open === '1' && !panel.contains(event.target) && (!button || !button.contains(event.target))) closePanel();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closePanel(); });
  window.addEventListener('bothyLanguageChanged', () => render(lastStatus));
  function schedulePolling() {
    clearInterval(timer);
    timer = null;
    if (document.hidden || !panel) return;
    render(lastStatus);
    poll();
    timer = setInterval(poll, POLL_MS);
  }
  document.addEventListener('visibilitychange', schedulePolling);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => boot(), { once: true }); else boot();
})();
