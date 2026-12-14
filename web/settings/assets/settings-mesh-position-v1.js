/* BOTHY_MESH_SHARE_V1: the "Your position over Mesh" card in Settings › Power + radios. Off until it's switched on
   here; the Mesh service then sends the GPS position every few minutes (services/mesh/bothy_mesh_share.py). */
(() => {
  'use strict';
  if (window.__BOTHY_SETTINGS_MESH_POSITION_V1__) return;
  window.__BOTHY_SETTINGS_MESH_POSITION_V1__ = true;

  const COPY = {
    en: {title: 'Your position over Mesh', intro: 'Sends where this Bothy is to other Meshtastic radios now and then, so your group sees you on their maps.',
         channel: 'Channel', precision: 'How exact', minutes: 'How often', p32: 'Exact position', p16: 'To about 350 m', p14: 'To about 1.5 km',
         every: n => n === 60 ? 'Every hour' : `Every ${n} minutes`, primary: 'Primary channel', numbered: n => `Channel ${n}`, open: 'public', missing: 'not on the radio',
         turnOn: 'Switch on', turnOff: 'Switch off', on: 'on', off: 'off', held: 'waiting', unknown: '--',
         publicNote: 'Public channel: anyone with a Meshtastic radio in range can read it, and some pass what they hear on to maps on the internet. For your group only, set up a channel with its own key.',
         roundedNote: m => `The radio itself rounds positions on this channel to about ${m}.`,
         askPublic: 'This channel is public: anyone with a Meshtastic radio in range will see where you are, and it may end up on maps on the internet. Send your position anyway?',
         ask: 'Everyone on this channel will see where you are. Send your position?',
         s_off: 'Off: nothing is sent.', repeats: when => `Off. Last sent ${when}. The radio may go on repeating that position by itself until it restarts: to be sure, switch the radio off and on.`,
         s_waiting: 'On: the first position goes out in a moment.', s_sharing: when => `On. Last sent ${when}.`,
         's_no-fix': 'On, but the GPS receiver has no fix. Nothing is sent until it finds satellites.',
         's_gps-off': 'On, but no GPS receiver is switched on, so there is nothing to send.',
         s_disconnected: 'On, but the Mesh radio is not connected.', 's_no-radio': 'No Mesh radio is set up.',
         's_no-channel': 'On, but the radio does not have this channel. Choose another one.',
         's_channel-closed': 'On, but the radio lets no positions through on this channel. Choose another, or allow it in the radio’s own channel settings.',
         s_error: why => `The radio did not take the position: ${why}`,
         locked: 'Unlock Settings to see and change this.', down: 'The Mesh service is not running.', failed: why => `Not changed: ${why}`},
    de: {title: 'Eigene Position über Mesh', intro: 'Sendet ab und zu an andere Meshtastic-Funkgeräte, wo dieser Bothy ist, damit deine Gruppe dich auf der Karte sieht.',
         channel: 'Kanal', precision: 'Wie genau', minutes: 'Wie oft', p32: 'Genaue Position', p16: 'Auf etwa 350 m', p14: 'Auf etwa 1,5 km',
         every: n => n === 60 ? 'Jede Stunde' : `Alle ${n} Minuten`, primary: 'Hauptkanal', numbered: n => `Kanal ${n}`, open: 'öffentlich', missing: 'nicht im Funkgerät',
         turnOn: 'Einschalten', turnOff: 'Ausschalten', on: 'an', off: 'aus', held: 'wartet', unknown: '--',
         publicNote: 'Öffentlicher Kanal: Jeder mit einem Meshtastic-Funkgerät in Reichweite kann mitlesen, und manche geben Empfangenes an Karten im Internet weiter. Nur für deine Gruppe: einen Kanal mit eigenem Schlüssel einrichten.',
         roundedNote: m => `Das Funkgerät selbst rundet Positionen auf diesem Kanal auf etwa ${m}.`,
         askPublic: 'Dieser Kanal ist öffentlich: Jeder mit einem Meshtastic-Funkgerät in Reichweite sieht, wo du bist, und es kann auf Karten im Internet landen. Position trotzdem senden?',
         ask: 'Alle auf diesem Kanal sehen dann, wo du bist. Position senden?',
         s_off: 'Aus: Es wird nichts gesendet.', repeats: when => `Aus. Zuletzt gesendet ${when}. Das Funkgerät wiederholt diese Position eventuell von selbst, bis es neu startet: Schalte es zur Sicherheit aus und wieder ein.`,
         s_waiting: 'An: Die erste Position geht gleich raus.', s_sharing: when => `An. Zuletzt gesendet ${when}.`,
         's_no-fix': 'An, aber der GPS-Empfänger hat keinen Fix. Gesendet wird erst, wenn er Satelliten findet.',
         's_gps-off': 'An, aber es ist kein GPS-Empfänger eingeschaltet, also gibt es nichts zu senden.',
         s_disconnected: 'An, aber das Mesh-Funkgerät ist nicht verbunden.', 's_no-radio': 'Es ist kein Mesh-Funkgerät eingerichtet.',
         's_no-channel': 'An, aber das Funkgerät hat diesen Kanal nicht. Wähle einen anderen.',
         's_channel-closed': 'An, aber das Funkgerät lässt auf diesem Kanal keine Positionen durch. Wähle einen anderen oder erlaube es in den Kanaleinstellungen des Funkgeräts.',
         s_error: why => `Das Funkgerät hat die Position nicht angenommen: ${why}`,
         locked: 'Entsperre die Einstellungen, um das zu sehen und zu ändern.', down: 'Der Mesh-Dienst läuft nicht.', failed: why => `Nicht geändert: ${why}`}
  };
  const $ = id => document.getElementById(id);
  const lang = () => (/^de\b/i.test(document.documentElement.lang || '') ? 'de' : 'en');
  const t = key => COPY[lang()][key] ?? COPY.en[key];
  const SELECTS = {channel: 'meshShareChannel', precision: 'meshSharePrecision', minutes: 'meshShareMinutes'};
  let data = null, problem = '', failure = '', busy = false;

  const channelInfo = index => data && data.channels.find(item => item.index === index);
  const chosen = () => Object.fromEntries(Object.entries(SELECTS).map(([key, id]) => [key, Number($(id).value)]));
  function when(seconds) {
    const date = new Date(seconds * 1000), today = new Date().toDateString() === date.toDateString();
    return date.toLocaleString(lang(), today ? {hour: '2-digit', minute: '2-digit'} : {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});
  }
  function distance(bits) {  // half the square Meshtastic rounds to, in words
    const metres = 23345 * 2 ** (10 - bits);
    const text = metres >= 1000 ? (metres / 1000).toFixed(1) : String(Math.max(10, Math.round(metres / 10) * 10));
    return (lang() === 'de' ? text.replace('.', ',') : text) + (metres >= 1000 ? ' km' : ' m');
  }
  // Rebuilt only when the choices change, so an open list doesn't close under the finger.
  function fill(id, options, value) {
    const select = $(id), key = JSON.stringify(options);
    if (select.dataset.options !== key) {
      const keep = select.options.length ? select.value : String(value);
      select.replaceChildren(...options.map(([v, label]) => new Option(label, v)));
      select.dataset.options = key;
      select.value = keep;
    }
  }

  function paint() {
    const card = $('meshShareCard');
    if (!card) return;
    card.querySelectorAll('[data-mesh-share]').forEach(node => { const text = t(node.dataset.meshShare); if (node.textContent !== text) node.textContent = text; });
    const usable = !!data && !problem, conf = data || {channel: 0, precision: 16, minutes: 15, channels: []};
    const list = conf.channels.map(item => [item.index, (item.name || (item.primary ? t('primary') : t('numbered')(item.index))) + (item.public ? ` (${t('open')})` : '')]);
    if (!list.some(([index]) => index === conf.channel)) list.push([conf.channel, `${t('numbered')(conf.channel)}${conf.channels.length ? ` (${t('missing')})` : ''}`]);
    fill('meshShareChannel', list, conf.channel);
    fill('meshSharePrecision', [32, 16, 14].map(bits => [bits, t(`p${bits}`)]), conf.precision);
    fill('meshShareMinutes', [5, 15, 30, 60].map(n => [n, t('every')(n)]), conf.minutes);
    Object.values(SELECTS).forEach(id => { $(id).disabled = !usable || busy || !data.radio; });

    const on = usable && data.enabled, pill = $('meshShareState');
    pill.textContent = !usable ? t('unknown') : !on ? t('off') : data.state === 'sharing' ? t('on') : t('held');
    pill.classList.toggle('ok', on && data.state === 'sharing');
    pill.classList.toggle('muted', !(on && data.state === 'sharing'));
    const button = $('meshShareToggle');
    const label = t(on ? 'turnOff' : 'turnOn');
    if (button.textContent.trim() !== label) button.textContent = label;  // (the icon is drawn into it afterwards)
    button.disabled = busy || problem === 'down' || (usable && !on && !data.radio);

    const channel = usable ? channelInfo(Number($('meshShareChannel').value)) : null;
    $('meshSharePublic').hidden = !(channel && channel.public);
    const coarser = channel && channel.precision > 0 && channel.precision < Number($('meshSharePrecision').value);
    $('meshShareRounded').hidden = !coarser;
    if (coarser) $('meshShareRounded').textContent = t('roundedNote')(distance(channel.precision));

    let note;
    if (problem) note = t(problem);
    else if (!usable) note = '';
    else if (failure) note = t('failed')(failure);
    else if (!data.radio) note = t('s_no-radio');
    else if (!on) note = data.lastSent ? t('repeats')(when(data.lastSent)) : t('s_off');
    else if (data.state === 'sharing') note = data.lastSent ? t('s_sharing')(when(data.lastSent)) : t('s_waiting');
    else if (data.state === 'error') note = t('s_error')(data.error);
    else note = t(`s_${data.state}`) || t('s_waiting');
    $('meshShareNote').textContent = note;
  }

  function take(answer) {
    data = answer; problem = '';
    Object.entries(SELECTS).forEach(([key, id]) => { if ($(id).options.length) $(id).value = String(answer[key]); });
  }
  // Asks only while the card is on screen: not from another tab of Settings.
  async function refresh() {
    if (document.hidden || busy || !window.BothyProtectedAPI || !$('meshShareCard').getClientRects().length) return;
    try {
      const answer = await window.BothyProtectedAPI.request('/mesh/position-sharing', {method: 'GET', prompt: false, timeout: 6000});
      if (busy) return;
      // While it's off the lists may hold a choice not yet switched on: leave those alone.
      if (!data || answer.enabled) take(answer); else { data = answer; problem = ''; }
    } catch (error) {
      if (busy) return;
      const status = error && error.status;
      problem = status === 401 || status === 403 || (error && error.authenticationRequired) ? 'locked'
        : status === 429 ? problem : 'down';
    }
    paint();
  }
  async function save(enabled) {
    const wanted = {...chosen(), enabled};
    if (enabled) {
      const channel = channelInfo(wanted.channel);
      const asked = !data.enabled || wanted.channel !== data.channel;
      if (asked && !window.confirm(t(channel && channel.public ? 'askPublic' : 'ask'))) { if (data.enabled) take(data); paint(); return; }
    }
    busy = true; failure = ''; paint();
    try {
      take(await window.BothyProtectedAPI.request('/mesh/position-sharing/set', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(wanted), timeout: 10000}));
    } catch (error) {
      failure = String(error && error.message || error);
      if (data.enabled) take(data);
    }
    busy = false;
    paint();
  }

  function start() {
    if (!$('meshShareCard')) return;
    paint();
    $('meshShareToggle').addEventListener('click', async () => {
      if (!data) { await window.BothyProtectedAPI.request('/mesh/position-sharing', {method: 'GET'}).then(take).catch(() => {}); paint(); return; }
      save(!data.enabled);
    });
    Object.values(SELECTS).forEach(id => $(id).addEventListener('change', () => { if (data && data.enabled) save(true); else paint(); }));
    refresh();
    setInterval(refresh, 10000);
    if (window.IntersectionObserver) new IntersectionObserver(seen => { if (seen.some(s => s.isIntersecting)) refresh(); }).observe($('meshShareCard'));
    document.addEventListener('visibilitychange', refresh);
    new MutationObserver(paint).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
