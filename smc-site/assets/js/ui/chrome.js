// Storefront UI chrome: modal focus trap + return, offline banner, double-submit guard, skeleton loaders
import { installImageFallbackHandler } from '../utils/dom.js?v=40';

export function installStorefrontChrome() {
  installImageFallbackHandler();

  const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const isVisible = (el) => {
    if (!el || el.hidden || !el.getClientRects().length) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const getTopModal = () => {
    const nodes = document.querySelectorAll('[aria-modal="true"]');
    let top = null;
    for (let i = 0; i < nodes.length; i++) {
      if (isVisible(nodes[i])) top = nodes[i];
    }
    return top;
  };

  let activeModal = null;
  let returnFocusTo = null;
  let checkTimer = 0;

  function syncFocusTrap() {
    const modal = getTopModal();
    if (modal && modal !== activeModal) {
      activeModal = modal;
      returnFocusTo = modal.contains(document.activeElement) ? returnFocusTo : document.activeElement;
      if (!modal.contains(document.activeElement)) {
        if (!modal.hasAttribute('tabindex')) modal.setAttribute('tabindex', '-1');
        try { modal.focus({ preventScroll: true }); } catch (_) {}
      }
    } else if (!modal && activeModal) {
      activeModal = null;
      const target = returnFocusTo;
      returnFocusTo = null;
      if (target && document.contains(target) && target.focus) {
        try { target.focus({ preventScroll: true }); } catch (_) {}
      }
    }
  }

  function scheduleCheck() {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(syncFocusTrap, 80);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !activeModal) return;
    const items = Array.from(activeModal.querySelectorAll(FOCUSABLE)).filter(isVisible);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const current = document.activeElement;
    if (!activeModal.contains(current) || (current === activeModal && e.shiftKey)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && current === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && current === last) {
      e.preventDefault();
      first.focus();
    }
  }, true);

  // Double-tap submit guard
  let lastSubmitBtn = null;
  let lastSubmitAt = 0;
  document.addEventListener('click', (e) => {
    const btn = e.target?.closest ? e.target.closest('button[type="submit"],input[type="submit"]') : null;
    if (!btn) return;
    const now = Date.now();
    if (btn === lastSubmitBtn && now - lastSubmitAt < 800) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    lastSubmitBtn = btn;
    lastSubmitAt = now;
  }, true);

  function bootChrome() {
    const banner = document.createElement('div');
    banner.id = 'smc-net';
    banner.hidden = true;
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    document.body.appendChild(banner);

    let hideTimer = 0;
    function showNetState(isOffline) {
      clearTimeout(hideTimer);
      banner.className = isOffline ? 'off' : 'on';
      banner.textContent = isOffline ? 'ইন্টারনেট নেই — সংযোগ ফিরলে আবার চেষ্টা করা হবে' : 'সংযোগ ফিরেছে';
      banner.hidden = false;
      if (!isOffline) hideTimer = setTimeout(() => { banner.hidden = true; }, 2500);
    }

    window.addEventListener('offline', () => showNetState(true));
    window.addEventListener('online', () => showNetState(false));
    if (navigator.onLine === false) showNetState(true);

    if (window.MutationObserver) {
      new MutationObserver(scheduleCheck).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'open']
      });
    }

    // Skeleton placeholders for async storefront grids
    ['hcat', 'hbk', 'ht2', 'bk-g', 'rt-wk'].forEach((id) => {
      const container = document.getElementById(id);
      if (!container || container.children.length || !window.MutationObserver) return;
      for (let i = 0; i < 3; i++) {
        const sk = document.createElement('div');
        sk.className = 'smc-sk';
        sk.setAttribute('aria-hidden', 'true');
        container.appendChild(sk);
      }
      const clearSkeletons = () => {
        observer.disconnect();
        container.querySelectorAll('.smc-sk').forEach((n) => n.remove());
      };
      const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          for (const node of m.addedNodes) {
            if (!(node.classList && node.classList.contains('smc-sk'))) {
              clearSkeletons();
              return;
            }
          }
        }
      });
      observer.observe(container, { childList: true });
      setTimeout(clearSkeletons, 12000);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootChrome);
  else bootChrome();
}
