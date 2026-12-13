(function () {
  'use strict';

  // Shared accessible semantic confirmation modal for BLAGSH (Customer & Admin)
  const STYLE_ID = 'blagsh-semantic-modal-styles';
  const ROOT_ID = 'blagsh-semantic-modal';

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .blagsh-modal-backdrop {
        position: fixed;
        inset: 0;
        background-color: rgba(20, 31, 19, 0.44);
        backdrop-filter: blur(3px);
        -webkit-backdrop-filter: blur(3px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.18s ease;
        z-index: 120;
      }

      .blagsh-modal-backdrop.is-open {
        opacity: 1;
        pointer-events: auto;
      }

      .blagsh-modal-dialog {
        width: min(432px, 100%);
        background-color: #FCFBF7;
        border: 1px solid rgba(28, 41, 27, 0.13);
        border-radius: 16px;
        box-shadow: 0 24px 60px -20px rgba(20, 31, 19, 0.32);
        padding: 24px 24px 22px;
        display: flex;
        flex-direction: column;
        gap: 16px;
        transform: translateY(8px) scale(0.985);
        transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
        font-family: 'Figtree', system-ui, -apple-system, sans-serif;
        color: #1C291B;
      }

      .blagsh-modal-backdrop.is-open .blagsh-modal-dialog {
        transform: translateY(0) scale(1);
      }

      .blagsh-modal-top {
        display: flex;
        align-items: flex-start;
        gap: 14px;
      }

      .blagsh-modal-icon {
        width: 42px;
        height: 42px;
        border-radius: 12px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .blagsh-modal-icon .lucide {
        width: 20px;
        height: 20px;
        stroke-linecap: round;
        stroke-linejoin: round;
        stroke-width: 1.9;
      }

      .blagsh-modal-dialog[data-tone="danger"] .blagsh-modal-icon {
        background-color: #FCF0ED;
        color: #9E3325;
        border: 1px solid rgba(158, 51, 37, 0.18);
      }

      .blagsh-modal-dialog[data-tone="warning"] .blagsh-modal-icon {
        background-color: #FAF0E2;
        color: #8C4E1F;
        border: 1px solid rgba(140, 78, 31, 0.2);
      }

      .blagsh-modal-dialog[data-tone="brand"] .blagsh-modal-icon {
        background-color: #E3ECD9;
        color: #2A4028;
        border: 1px solid rgba(42, 64, 40, 0.16);
      }

      .blagsh-modal-text {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
        flex: 1;
      }

      .blagsh-modal-title {
        font-family: 'Bricolage Grotesque', system-ui, -apple-system, sans-serif;
        font-size: 1.2rem;
        font-weight: 600;
        letter-spacing: -0.02em;
        line-height: 1.25;
        color: #1C291B;
        margin: 0;
      }

      .blagsh-modal-message {
        font-size: 0.9rem;
        line-height: 1.55;
        color: #4D5B4A;
        margin: 0;
      }

      .blagsh-modal-detail {
        background-color: #F7F4ED;
        border: 1px solid rgba(28, 41, 27, 0.1);
        border-radius: 10px;
        padding: 11px 14px;
        font-size: 0.8125rem;
        line-height: 1.5;
        color: #4D5B4A;
      }

      .blagsh-modal-detail[hidden] {
        display: none;
      }

      .blagsh-modal-detail strong {
        color: #1C291B;
        font-weight: 600;
      }

      .blagsh-modal-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 10px;
        padding-top: 4px;
      }

      .blagsh-modal-btn {
        height: 40px;
        padding: 0 16px;
        border-radius: 9px;
        font-family: inherit;
        font-size: 0.875rem;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.14s ease;
      }

      .blagsh-modal-btn:active {
        transform: translateY(1px);
      }

      .blagsh-modal-btn:focus-visible {
        outline: 2px solid #2A4028;
        outline-offset: 2px;
      }

      .blagsh-modal-btn.is-cancel {
        background-color: transparent;
        border: 1px solid rgba(28, 41, 27, 0.16);
        color: #1C291B;
        font-weight: 500;
      }

      .blagsh-modal-btn.is-cancel:hover {
        background-color: #F2EFE7;
        border-color: rgba(28, 41, 27, 0.26);
      }

      .blagsh-modal-btn.is-confirm {
        border: 0;
        color: #FCFBF7;
      }

      .blagsh-modal-dialog[data-tone="danger"] .blagsh-modal-btn.is-confirm {
        background-color: #9E3325;
      }

      .blagsh-modal-dialog[data-tone="danger"] .blagsh-modal-btn.is-confirm:hover {
        background-color: #82281D;
      }

      .blagsh-modal-dialog[data-tone="warning"] .blagsh-modal-btn.is-confirm {
        background-color: #9A5522;
      }

      .blagsh-modal-dialog[data-tone="warning"] .blagsh-modal-btn.is-confirm:hover {
        background-color: #7E441A;
      }

      .blagsh-modal-dialog[data-tone="brand"] .blagsh-modal-btn.is-confirm {
        background-color: #2A4028;
      }

      .blagsh-modal-dialog[data-tone="brand"] .blagsh-modal-btn.is-confirm:hover {
        background-color: #1E301C;
      }

      @media (max-width: 480px) {
        .blagsh-modal-dialog {
          padding: 20px 18px 18px;
        }

        .blagsh-modal-actions {
          flex-direction: column-reverse;
          align-items: stretch;
        }

        .blagsh-modal-btn {
          width: 100%;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .blagsh-modal-backdrop,
        .blagsh-modal-dialog,
        .blagsh-modal-btn {
          transition: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons({
        attrs: {
          'stroke-width': 1.85,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        }
      });
    }
  }

  let activeResolve = null;
  let lastFocused = null;

  function ensureRoot() {
    injectStyles();
    let root = document.getElementById(ROOT_ID);
    if (root) return root;

    root = document.createElement('div');
    root.id = ROOT_ID;
    root.className = 'blagsh-modal-backdrop';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML =
      '<div class="blagsh-modal-dialog" role="alertdialog" aria-modal="true" aria-labelledby="blagsh-modal-title" aria-describedby="blagsh-modal-message" data-tone="brand">' +
        '<div class="blagsh-modal-top">' +
          '<span class="blagsh-modal-icon" id="blagsh-modal-icon" aria-hidden="true">' +
            '<i data-lucide="alert-triangle"></i>' +
          '</span>' +
          '<div class="blagsh-modal-text">' +
            '<h2 class="blagsh-modal-title" id="blagsh-modal-title"></h2>' +
            '<p class="blagsh-modal-message" id="blagsh-modal-message"></p>' +
          '</div>' +
        '</div>' +
        '<div class="blagsh-modal-detail" id="blagsh-modal-detail" hidden></div>' +
        '<div class="blagsh-modal-actions">' +
          '<button type="button" class="blagsh-modal-btn is-cancel" id="blagsh-modal-cancel"></button>' +
          '<button type="button" class="blagsh-modal-btn is-confirm" id="blagsh-modal-confirm"></button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(root);

    const cancelBtn = root.querySelector('#blagsh-modal-cancel');
    const confirmBtn = root.querySelector('#blagsh-modal-confirm');

    cancelBtn.addEventListener('click', () => finish(false));
    confirmBtn.addEventListener('click', () => finish(true));
    root.addEventListener('click', (event) => {
      if (event.target === root) finish(false);
    });

    document.addEventListener('keydown', (event) => {
      if (!activeResolve) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        finish(false);
      } else if (event.key === 'Tab') {
        const focusables = [cancelBtn, confirmBtn];
        const idx = focusables.indexOf(document.activeElement);
        if (event.shiftKey) {
          if (idx <= 0) {
            event.preventDefault();
            focusables[focusables.length - 1].focus();
          }
        } else if (idx === focusables.length - 1 || idx === -1) {
          event.preventDefault();
          focusables[0].focus();
        }
      }
    }, true);

    return root;
  }

  function finish(result) {
    const root = document.getElementById(ROOT_ID);
    if (root) {
      root.classList.remove('is-open');
      root.setAttribute('aria-hidden', 'true');
    }
    const resolve = activeResolve;
    activeResolve = null;
    if (lastFocused && typeof lastFocused.focus === 'function') {
      try {
        lastFocused.focus();
      } catch (e) {}
    }
    lastFocused = null;
    if (resolve) resolve(Boolean(result));
  }

  function confirm(options) {
    const opts = options || {};
    const tone = opts.tone === 'danger' || opts.tone === 'warning' ? opts.tone : 'brand';
    const iconName =
      opts.icon ||
      (tone === 'danger' ? 'trash-2' : tone === 'warning' ? 'alert-triangle' : 'help-circle');

    const root = ensureRoot();
    const dialog = root.querySelector('.blagsh-modal-dialog');
    const iconWrap = root.querySelector('#blagsh-modal-icon');
    const titleEl = root.querySelector('#blagsh-modal-title');
    const msgEl = root.querySelector('#blagsh-modal-message');
    const detailEl = root.querySelector('#blagsh-modal-detail');
    const cancelBtn = root.querySelector('#blagsh-modal-cancel');
    const confirmBtn = root.querySelector('#blagsh-modal-confirm');

    if (activeResolve) {
      activeResolve(false);
      activeResolve = null;
    }

    lastFocused = document.activeElement;
    dialog.dataset.tone = tone;
    iconWrap.innerHTML = '<i data-lucide="' + iconName + '" aria-hidden="true"></i>';
    titleEl.textContent = opts.title || 'Are you sure?';
    msgEl.textContent = opts.message || '';

    if (opts.detail) {
      detailEl.textContent = opts.detail;
      detailEl.hidden = false;
    } else {
      detailEl.textContent = '';
      detailEl.hidden = true;
    }

    cancelBtn.textContent = opts.cancelText || 'Cancel';
    confirmBtn.textContent = opts.confirmText || 'Confirm';

    refreshIcons();

    root.setAttribute('aria-hidden', 'false');
    root.classList.add('is-open');

    // Focus the safe Cancel button by default for destructive actions
    setTimeout(() => {
      (tone === 'danger' ? cancelBtn : confirmBtn).focus();
    }, 30);

    return new Promise((resolve) => {
      activeResolve = resolve;
    });
  }

  window.BLAGSH_MODAL = { confirm };
})();
