// CYBERDECK_RELEASE2A_PROTECTED_API_V1
(() => {
  'use strict';
  if (window.CyberdeckProtectedAPI) return;

  const AUTH_URL = '/api/settings/auth/status';
  const GATEWAY_BASE = '/api/settings/gateway';
  let authCache = null;
  let authCachedAt = 0;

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
    return 'Administrator session required. Open Settings, unlock the controls, then try again.';
  }

  async function request(route, options = {}) {
    if (!String(route || '').startsWith('/')) throw new TypeError('Protected API route must start with /');
    let auth = await authStatus(false);
    const method = String(options.method || 'POST').toUpperCase();
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/json');
    if (!['GET', 'HEAD'].includes(method)) {
      if (!auth.csrf_token) auth = await authStatus(true);
      if (!auth.csrf_token) throw new ProtectedAPIError(authMessage(), 401, {authentication_required: true});
      headers.set('X-Cyberdeck-CSRF', auth.csrf_token);
      if (options.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    }
    const response = await fetch(GATEWAY_BASE + route, {
      ...options,
      method,
      headers,
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (response.status === 401 || response.status === 403) invalidate();
    return parseResponse(response);
  }

  async function settingsAction(payload) {
    let auth = await authStatus(false);
    if (!auth.csrf_token) auth = await authStatus(true);
    const response = await fetch('/api/settings/action', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'X-Cyberdeck-CSRF': auth.csrf_token || '',
      },
      body: JSON.stringify(payload || {}),
    });
    if (response.status === 401 || response.status === 403) invalidate();
    return parseResponse(response);
  }

  function invalidate() {
    authCache = null;
    authCachedAt = 0;
  }

  function openSettings() { window.location.href = '/settings/'; }

  window.CyberdeckProtectedAPI = Object.freeze({
    request,
    settingsAction,
    authStatus,
    invalidate,
    openSettings,
    authMessage,
    ProtectedAPIError,
  });
})();
