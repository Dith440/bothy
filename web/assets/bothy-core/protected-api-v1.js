// BOTHY_RELEASE2A_PROTECTED_API_V1
(() => {
  'use strict';
  if (window.BothyProtectedAPI) return;

  const AUTH_URL = '/api/settings/auth/status';
  const GATEWAY_BASE = '/api/settings/gateway';
  let authCache = null;
  let authCachedAt = 0;
  let pendingUnlock;

  class ProtectedAPIError extends Error {
    constructor(message, status = 0, data = null) {
      super(message);
      this.name = 'ProtectedAPIError';
      this.status = status;
      this.data = data;
      this.authenticationRequired = Boolean(data && data.authentication_required);
    }
  }

  async function parseResponse(response) {
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; }
    catch { data = {ok: response.ok, error: text || `HTTP ${response.status}`}; }
    if (!response.ok || data.ok === false) {
      throw new ProtectedAPIError(data.error || data.message || `HTTP ${response.status}`, response.status, data);
    }
    return data;
  }

  async function authStatus(force = false) {
    const now = Date.now();
    if (!force && authCache && now - authCachedAt < 15000) return authCache;
    const response = await fetch(AUTH_URL, {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {'Accept': 'application/json'},
    });
    const data = await parseResponse(response);
    authCache = data;
    authCachedAt = now;
    return data;
  }

  function authMessage() {
    return document.documentElement.lang === 'de' ? 'Administrator-PIN erforderlich.' : 'Administrator PIN required.';
  }

  function promptForPin() {
    if (pendingUnlock) return pendingUnlock;
    const de = document.documentElement.lang === 'de';
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby', 'bothy-unlock-title');
    dialog.style.cssText = 'box-sizing:border-box;width:min(600px,calc(100vw - 32px));max-height:85dvh;padding:0;margin:auto;inset:0';
    dialog.style.setProperty('border-color', 'var(--ui-border-strong, var(--cab-edge, currentColor))', 'important');
    dialog.innerHTML = `<form style="display:grid;gap:12px;padding:18px">
      <h2 id="bothy-unlock-title" style="margin:0;font-size:19px">${de ? 'Einstellungen entsperren' : 'Unlock Settings'}</h2>
      <p style="margin:0;color:var(--cab-muted,currentColor)">${de ? 'Gib die Einstellungen-PIN ein, um fortzufahren.' : 'Enter the Settings PIN to continue.'}</p>
      <label style="display:grid;gap:4px">${de ? 'Einstellungen-PIN' : 'Settings PIN'}
        <input type="password" inputmode="numeric" autocomplete="current-password" required autofocus style="width:100%;min-width:0;min-height:44px;box-sizing:border-box">
      </label>
      <p role="alert" hidden style="margin:0;color:var(--cab-danger,currentColor)"></p>
      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
        <button type="button" class="cf-btn">${de ? 'Abbrechen' : 'Cancel'}</button>
        <button type="submit" class="cf-btn primary">${de ? 'Entsperren' : 'Unlock'}</button>
      </div>
    </form>`;
    const input = dialog.querySelector('input');
    const submit = dialog.querySelector('[type="submit"]');
    const feedback = dialog.querySelector('[role="alert"]');
    const previousFocus = document.activeElement;
    let session;
    pendingUnlock = new Promise((resolve, reject) => {
      dialog.addEventListener('close', () => {
        input.value = '';
        dialog.remove();
        if (previousFocus?.isConnected) previousFocus.focus();
        if (session) resolve(session);
        else reject(new ProtectedAPIError(de ? 'Entsperren abgebrochen.' : 'Unlock cancelled.'));
      }, {once: true});
      dialog.querySelector('[type="button"]').onclick = () => dialog.close();
      dialog.querySelector('form').onsubmit = async event => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        feedback.hidden = true;
        try {
          const response = await fetch('/api/settings/auth/login', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({pin: input.value}),
            signal: AbortSignal.timeout(10000),
          });
          input.value = '';
          const data = await parseResponse(response);
          if (!data.csrf_token) throw new Error(authMessage());
          if (!dialog.open) return;
          session = authCache = data;
          authCachedAt = Date.now();
          dialog.close();
        } catch (error) {
          feedback.textContent = error.message;
          feedback.hidden = false;
          input.focus();
          input.select();
        } finally {
          submit.disabled = false;
        }
      };
      document.body.append(dialog);
      dialog.showModal();
    }).finally(() => { pendingUnlock = null; });
    return pendingUnlock;
  }

  async function ensureUnlocked(prompt = true) {
    try {
      const auth = await authStatus();
      if (auth.csrf_token) return auth;
    } catch (error) {
      if (!error.authenticationRequired || !prompt) throw error;
    }
    if (prompt) return promptForPin();
    throw new ProtectedAPIError(authMessage(), 401, {authentication_required: true});
  }

  async function send(url, options) {
    const {prompt = true, timeout, ...init} = options;
    const method = String(init.method || 'POST').toUpperCase();
    const headers = new Headers(init.headers || {});
    const fetchWithSession = async auth => {
      if (!['GET', 'HEAD'].includes(method)) {
        headers.set('X-Bothy-CSRF', auth.csrf_token);
        if (init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      }
      const signal = timeout ? AbortSignal.timeout(timeout) : init.signal;
      const response = await fetch(url, {...init, method, headers, signal, cache: 'no-store', credentials: 'same-origin'});
      if (response.status === 401 || response.status === 403) invalidate();
      return parseResponse(response);
    };
    const auth = await ensureUnlocked(prompt);
    try {
      return await fetchWithSession(auth);
    } catch (error) {
      // Only replay a request the server explicitly rejected before executing it.
      if (!prompt || error.status !== 401 || !error.authenticationRequired) throw error;
      return fetchWithSession(await ensureUnlocked());
    }
  }

  function request(route, options = {}) {
    if (!String(route || '').startsWith('/')) throw new TypeError('Protected API route must start with /');
    return send(GATEWAY_BASE + route, options);
  }

  // BOTHY_UPLOADS_V1: one file to a gateway upload route (Media, Games, Knowledge Media), streamed as the request body, with progress
  // (fetch can't report upload progress). Asks for the PIN first when needed, like the other protected requests.
  async function upload(route, file, {query = {}, onProgress, signal} = {}) {
    if (!/^\/(media|gaming|knowledge-media)\/upload$/.test(String(route))) throw new TypeError('Unknown upload route');
    const de = document.documentElement.lang === 'de';
    const attempt = auth => new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const params = new URLSearchParams({...query, name: file.name});
      xhr.open('PUT', `${GATEWAY_BASE}${route}?${params}`);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Bothy-CSRF', auth.csrf_token);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.upload.onprogress = event => { if (event.lengthComputable && onProgress) onProgress(event.loaded, event.total); };
      xhr.onload = () => {
        let data;
        try { data = xhr.responseText ? JSON.parse(xhr.responseText) : {}; }
        catch { data = {ok: xhr.status < 300, error: xhr.responseText || `HTTP ${xhr.status}`}; }
        if (xhr.status >= 200 && xhr.status < 300 && data.ok !== false) { resolve(data); return; }
        if (xhr.status === 401 || xhr.status === 403) invalidate();
        reject(new ProtectedAPIError(data.message || data.error || `HTTP ${xhr.status}`, xhr.status, data));
      };
      xhr.onerror = () => reject(new ProtectedAPIError(de ? 'Die Verbindung zum Bothy ist abgebrochen.' : 'The connection to the Bothy was lost.', 0));
      xhr.onabort = () => reject(new ProtectedAPIError(de ? 'Abgebrochen.' : 'Stopped.', 0, {cancelled: true}));
      if (signal) {
        if (signal.aborted) { reject(new ProtectedAPIError(de ? 'Abgebrochen.' : 'Stopped.', 0, {cancelled: true})); return; }
        signal.addEventListener('abort', () => xhr.abort(), {once: true});
      }
      xhr.send(file);
    });
    // First ask whether the Bothy would take this file (type, name, free space), so a refused file is never sent.
    const check = async auth => {
      const params = new URLSearchParams({...query, name: file.name, check: '1', size: String(file.size)});
      const response = await fetch(`${GATEWAY_BASE}${route}?${params}`, {
        method: 'PUT', credentials: 'same-origin', cache: 'no-store', signal,
        headers: {'X-Bothy-CSRF': auth.csrf_token},
      });
      let data;
      try { data = await response.json(); } catch { data = {ok: response.ok}; }
      if (response.ok && data.ok !== false) return data;
      if (response.status === 401 || response.status === 403) invalidate();
      throw new ProtectedAPIError(data.message || data.error || `HTTP ${response.status}`, response.status, data);
    };
    let auth = await ensureUnlocked(true);
    try {
      await check(auth);
    } catch (error) {
      if (error.status !== 401 || !error.authenticationRequired) throw error;
      auth = await ensureUnlocked();
      await check(auth);
    }
    try {
      return await attempt(auth);
    } catch (error) {
      if (error.status !== 401 || !error.authenticationRequired) throw error;
      return attempt(await ensureUnlocked());
    }
  }

  function settingsAction(payload) {
    return send('/api/settings/action', {body: JSON.stringify(payload)});
  }

  function invalidate() {
    authCache = null;
    authCachedAt = 0;
  }

  function openSettings() { window.location.href = '/settings/'; }

  window.BothyProtectedAPI = Object.freeze({
    request,
    upload,
    settingsAction,
    quickStatus: () => send('/api/settings/status?quick=1', {method:'GET', timeout:12000}),
    authStatus,
    ensureUnlocked,
    settingsConnectivity: payload => send('/api/settings/connectivity', {body: JSON.stringify(payload)}),
    invalidate,
    openSettings,
    authMessage,
    ProtectedAPIError,
  });
})();
