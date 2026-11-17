/* BOTHY_TOPBAR_STABILITY_V1_1_0_JS */
(() => {
  'use strict';
  if (window.__BOTHY_TOPBAR_STABILITY_V1_1_0__) return;
  window.__BOTHY_TOPBAR_STABILITY_V1_1_0__ = true;

  const root = document.documentElement;
  let released = false;

  function nextTwoFrames() {
    return new Promise(resolve => {
      if (!window.requestAnimationFrame) {
        window.setTimeout(resolve, 34);
        return;
      }
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
    });
  }

  function waitForFonts() {
    if (!document.fonts || !document.fonts.ready) return Promise.resolve();
    return Promise.race([
      document.fonts.ready.catch(() => undefined),
      new Promise(resolve => window.setTimeout(resolve, 700))
    ]);
  }

  function waitForKnowledge() {
    const body = document.body;
    if (!body || body.dataset.page !== 'knowledge') return Promise.resolve();
    if (!root.dataset.khBoot || root.dataset.khBoot === 'ready') return Promise.resolve();
    return new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        observer.disconnect();
        window.removeEventListener('bothyKnowledgeReady', finish);
        resolve();
      };
      const observer = new MutationObserver(() => {
        if (root.dataset.khBoot === 'ready') finish();
      });
      observer.observe(root, { attributes: true, attributeFilter: ['data-kh-boot'] });
      window.addEventListener('bothyKnowledgeReady', finish, { once: true });
      window.setTimeout(finish, 4500);
    });
  }

  function release() {
    if (released) return;
    released = true;
    root.dataset.cdPageBoot = 'ready';
    const boot = document.getElementById('cdPersistentPageBoot');
    if (boot) boot.remove();
    window.dispatchEvent(new CustomEvent('bothyPageReady'));
  }

  async function settleAndRelease() {
    // These pages render their content during startup. Their assets preload the
    // shared header font, so there is no need to wait for unrelated fonts here.
    if (/^\/(?:medical|knowledge)\//.test(location.pathname)) {
      release();
      return;
    }
    try {
      await waitForKnowledge();
      await waitForFonts();
      const body = document.body;
      if (body) {
        void body.offsetWidth;
        void body.offsetHeight;
      }
      await nextTwoFrames();
    } catch (_) {}
    release();
  }

  function start() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', settleAndRelease, { once: true });
    } else {
      settleAndRelease();
    }
    window.setTimeout(release, 5200);
  }

  window.addEventListener('pageshow', event => {
    if (event.persisted) release();
  }, { once: true });

  start();
})();
