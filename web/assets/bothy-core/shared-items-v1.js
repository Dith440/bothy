/* BOTHY_SHARED_ITEMS_V1: notes and map waypoints that are kept on the Bothy, one set for every device.
   They come through the Settings gateway (/api/settings/gateway/notes/sync, services/notes/bothy_notes.py), so the
   Bothy's own screen gets them straight away and another browser after the Settings PIN. Needs protected-api-v1.js.

     const store = BothyShared.open('note' | 'place', {label, onChange})
       label()           what goes behind the title of a second version ("from another device")
       onChange(info)    something changed; info.copies: [{from, to}], a change that was kept as an item of its own
     await store.start(ms)     the first try to load them; after ms it goes on in the background
     store.loaded              the set was loaded, so the page shows it (it stays true when the connection is lost)
     store.status              'checking' | 'ready' | 'locked' (PIN needed) | 'unreachable'
     store.problem             '' | 'full' | 'storage' | 'limit' | 'invalid': why changes aren't saved
     store.damaged             the name of a file the Bothy had to put aside, or ''
     store.waiting             how many changes aren't on the Bothy yet
     store.items(state)        [{id, rev, state, at, record}], state 'live' or 'trash', with the waiting changes in them
     store.item(id)            one of them
     store.put(id, record, base) / trash(id, base) / restore(id) / purge(id)     base: the rev a change was made from
     store.unlock()            asks for the PIN; store.flush() sends and loads now

   The set itself stays in memory: closing the page leaves nothing of it in the browser. Only changes that weren't sent
   yet are kept there (localStorage bothy.shared.<kind>.outbox), until the Bothy has them. */
(() => {
  'use strict';
  if (window.BothyShared) return;

  const ROUTE = '/notes/sync';
  const POLL = 15000, POLL_LOCKED = 60000, BATCH_BYTES = 48000, BATCH = 100;
  const bytes = value => new TextEncoder().encode(value).length;
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');

  function open(kind, {label = () => '', onChange = () => {}} = {}) {
    const KEY = `bothy.shared.${kind}.outbox`;
    const writer = random();  // this page, as long as it is open
    const server = new Map();
    const outbox = new Map();  // id -> {id, base, state, record, at, writer, n}
    let epoch = '', cursor = 0, loaded = false, status = 'checking', problem = '', damaged = '', csrf = '', alone = false;
    let timer = 0, running = null, again = false, count = 0;

    // ---- changes that wait, also over closing the page
    const stored = () => {
      try {
        const value = JSON.parse(localStorage.getItem(KEY) || '{}');
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
      } catch (_) { return {}; }
    };
    const store = change => {  // another tab may keep its own changes there: only this one is touched
      try {
        const all = stored();
        change(all);
        if (Object.keys(all).length) localStorage.setItem(KEY, JSON.stringify(all));
        else localStorage.removeItem(KEY);
      } catch (_) { /* no room or not allowed: it is still in memory and will be sent */ }
    };
    for (const entry of Object.values(stored())) {
      if (entry && typeof entry.id === 'string' && typeof entry.n === 'string') outbox.set(entry.id, entry);
    }
    function queue(id, state, record, base) {
      const before = outbox.get(id);
      const entry = {
        id, state, record: record ? JSON.parse(JSON.stringify(record)) : null, at: state === 'live' ? 0 : Date.now() / 1000,
        base: before ? before.base : base ?? (server.get(id)?.rev || 0),
        writer: before ? before.writer : writer, n: `${writer}-${++count}`,
      };
      outbox.set(id, entry);
      store(all => { all[id] = entry; });
      outbox.forEach(value => { delete value.refused; });
      problem = '';
      soon(250);
    }

    // ---- what the page sees
    function item(id) {
      const entry = outbox.get(id), saved = server.get(id);
      const value = entry ? {id, rev: saved?.rev || 0, state: entry.state, at: entry.at, record: entry.record || saved?.record, waiting: true} : saved;
      return value && value.state !== 'gone' && value.record ? value : null;
    }
    function items(state = 'live') {
      return [...new Set([...server.keys(), ...outbox.keys()])].map(item).filter(value => value && value.state === state);
    }

    // ---- sending and loading
    function batch() {
      const list = [];
      let size = 0;
      for (const entry of outbox.values()) {
        if (entry.refused) continue;
        if (list.length && entry.writer !== list[0].writer) continue;  // one page's changes in a call
        size += bytes(JSON.stringify(entry));
        if (list.length && (size > BATCH_BYTES || list.length >= (alone ? 1 : BATCH))) break;
        list.push(entry);
      }
      return list;
    }
    const wire = sent => sent.map(({n, id, base, state, record, at}) => ({n, id, base, state, record, at}));
    function take(results, sent, set) {
      const copies = [];
      results.forEach((result, index) => {
        const entry = sent[index];
        if (!entry || result.id !== entry.id) return;
        const now = outbox.get(entry.id), changed = now && now.n !== entry.n;  // changed again while it was on its way
        if (result.error) {
          problem = result.error;
          if (now && !changed) now.refused = true;
          return;
        }
        if (result.item) set.set(result.item.id, result.item);
        if (result.copy) {
          set.set(result.copy.id, result.copy);
          copies.push({from: entry.id, to: result.copy.id});
        }
        if (changed) {  // the newer one goes on from what was just saved
          const next = {...now, id: (result.copy || entry).id, base: (result.copy || result.item || {}).rev || 0, writer};
          outbox.delete(entry.id);
          outbox.set(next.id, next);
          store(all => { if (all[entry.id]?.n === now.n) delete all[entry.id]; all[next.id] = next; });
        } else {
          outbox.delete(entry.id);
          store(all => { if (all[entry.id]?.n === entry.n) delete all[entry.id]; });
        }
      });
      return copies;
    }
    async function round(prompt, retried = false) {
      const before = JSON.stringify([status, problem, damaged, loaded]);
      let copies = [], news = false, sent = [], fresh = null;  // fresh: the whole set again, until all of it is here
      try {
        for (let more = true; more;) {
          sent = batch();
          const answer = await window.BothyProtectedAPI.request(ROUTE, {
            method: 'POST', prompt, timeout: 20000,
            body: JSON.stringify({
              kind, epoch, since: cursor, writer: sent[0]?.writer || writer, label: label(),
              changes: wire(sent),
            }),
          });
          if (answer.full) fresh = new Map();
          const set = fresh || server;
          copies = copies.concat(take(answer.results || [], sent, set));
          for (const value of answer.items || []) {
            if (value.state === 'gone') set.delete(value.id);
            else set.set(value.id, value);
          }
          if (fresh && !answer.more) {
            server.clear();
            fresh.forEach((value, id) => server.set(id, value));
            fresh = null;
          }
          news = news || answer.full || sent.length > 0 || (answer.items || []).length > 0;
          epoch = answer.epoch;
          cursor = answer.cursor;
          damaged = answer.damaged || '';
          more = answer.more || batch().length > 0;
          if (!answer.more) loaded = true;
        }
        status = 'ready';
        alone = false;
        csrf = (await window.BothyProtectedAPI.authStatus()).csrf_token || '';
        if (['full', 'storage'].includes(problem)) problem = '';
      } catch (error) {
        const reason = error?.data?.reason;
        if (fresh) { epoch = ''; cursor = 0; }  // only a part of it came: from the start next time
        if (!retried && (error?.status === 401 || error?.status === 403)) return round(prompt, true);  // a new session, if this is the Bothy's screen
        if ((error?.status === 400 || error?.status === 413) && sent.length) {  // one of these can't be sent: find out which
          if (sent.length === 1) { sent[0].refused = true; problem = 'invalid'; } else alone = true;
          return round(prompt, retried);
        }
        if (error?.authenticationRequired || error?.status === 401 || error?.status === 403) status = 'locked';
        else if (reason) { status = loaded ? 'ready' : 'unreachable'; problem = reason; }
        else if (/cancel|abgebrochen/i.test(String(error?.message)) && !error?.status) status = 'locked';
        else if (error?.status !== 429) status = 'unreachable';
      }
      if (news || copies.length || before !== JSON.stringify([status, problem, damaged, loaded])) {
        try { onChange({copies}); } catch (error) { console.warn('BothyShared', error); }
      }
    }
    function flush({prompt = false} = {}) {
      if (running) { again = true; return running; }
      clearTimeout(timer);
      timer = 0;
      running = round(prompt).finally(() => {
        running = null;
        soon(again ? 0 : status === 'locked' ? POLL_LOCKED : POLL);
        again = false;
      });
      return running;
    }
    let due = 0;
    function soon(ms) {
      if (timer && due <= Date.now() + ms) return;
      clearTimeout(timer);
      due = Date.now() + ms;
      timer = setTimeout(() => {
        timer = 0;
        if (document.hidden && !outbox.size) { soon(POLL); return; }
        flush();
      }, ms);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(0); });
    window.addEventListener('online', () => soon(0));
    // Leaving the page: send what waits without hearing the answer. It is sent again next time; the Bothy knows it by n.
    window.addEventListener('pagehide', () => {
      const sent = csrf && status === 'ready' ? batch() : [];
      if (!sent.length) return;
      try {
        fetch('/api/settings/gateway' + ROUTE, {
          method: 'POST', keepalive: true, credentials: 'same-origin', cache: 'no-store',
          headers: {'Content-Type': 'application/json', 'X-Bothy-CSRF': csrf},
          body: JSON.stringify({kind, epoch, since: cursor, writer: sent[0].writer, label: label(), changes: wire(sent)}),
        }).catch(() => {});
      } catch (_) { /* it waits for the next time */ }
    });

    return Object.freeze({
      start: (ms = 2500) => Promise.race([flush(), new Promise(done => { setTimeout(done, ms); })]),
      flush,
      unlock: async () => {
        while (running) await running;
        await flush({prompt: true});
        return status === 'ready';
      },
      item, items,
      put: (id, record, base) => queue(id, 'live', record, base),
      trash: (id, base) => { const value = item(id); if (value) queue(id, 'trash', value.record, base); },
      restore: id => { const value = item(id); if (value) queue(id, 'live', value.record); },
      purge: id => queue(id, 'gone', null),
      get loaded() { return loaded; },
      get status() { return status; },
      get problem() { return problem; },
      get damaged() { return damaged; },
      get waiting() { return outbox.size; },
    });
  }

  window.BothyShared = Object.freeze({open, random});
})();
