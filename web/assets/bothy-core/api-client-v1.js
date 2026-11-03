/* BOTHY_MAINTAINABILITY_FOUNDATION_V1 · shared same-origin API client */
(() => {
  'use strict';
  if (window.BothyAPI && window.BothyAPI.version === '1.0.0') return;
  class BothyAPIError extends Error {
    constructor(message, status = 0, payload = null) {
      super(message); this.name = 'BothyAPIError'; this.status = status; this.payload = payload;
    }
  }
  const csrf = () => document.querySelector('meta[name="bothy-csrf"]')?.content || window.__BOTHY_CSRF__ || '';
  async function request(path, options = {}) {
    const controller = new AbortController();
    const timeout = Number(options.timeout || 20000);
    const timer = setTimeout(() => controller.abort(), timeout);
    const headers = new Headers(options.headers || {});
    if (options.json !== undefined) {
      headers.set('Content-Type', 'application/json');
      options.body = JSON.stringify(options.json);
    }
    const token = csrf();
    if (token && !headers.has('X-Bothy-CSRF')) headers.set('X-Bothy-CSRF', token);
    try {
      const response = await fetch(path, {
        credentials: 'same-origin', cache: 'no-store', ...options, headers,
        signal: options.signal || controller.signal
      });
      const text = await response.text();
      let payload = null;
      try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = text; }
      if (!response.ok) {
        const message = payload?.message || payload?.error || `${response.status} ${response.statusText}`;
        throw new BothyAPIError(String(message), response.status, payload);
      }
      return payload;
    } catch (error) {
      if (error?.name === 'AbortError') throw new BothyAPIError('Request timed out', 0, null);
      throw error;
    } finally { clearTimeout(timer); }
  }
  window.BothyAPI = {
    version: '1.0.0', Error: BothyAPIError, request,
    get: (path, options = {}) => request(path, { ...options, method: 'GET' }),
    post: (path, json = {}, options = {}) => request(path, { ...options, method: 'POST', json })
  };
})();
