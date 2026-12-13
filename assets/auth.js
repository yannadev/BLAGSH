(function () {
  'use strict';

  // Shared vanilla session & route-guard helper for BLAGSH pages
  const api = {
    account: null,
    isStaticPreview: window.location.protocol === 'file:',
    ready: null,
    async logout() {
      if (window.BLAGSH_MODAL && typeof window.BLAGSH_MODAL.confirm === 'function') {
        const isAdmin = api.account && api.account.role === 'admin';
        const detail = api.account
          ? 'Signed in as ' + api.account.name + ' (' + api.account.email + ')'
          : '';
        const confirmed = await window.BLAGSH_MODAL.confirm({
          tone: 'brand',
          icon: 'log-out',
          title: 'Sign out of BLAGSH?',
          message: isAdmin
            ? 'You will be signed out of the BLAGSH admin portal and returned to the sign-in screen.'
            : 'You can keep browsing as a guest, and any muffins in your bag will stay saved on this device.',
          detail,
          confirmText: 'Sign out',
          cancelText: 'Stay signed in'
        });
        if (!confirmed) return;
      }
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'same-origin'
        });
      } catch (e) {}
      window.location.href = '../login.html';
    }
  };

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons({
        attrs: {
          'stroke-width': 1.8,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        }
      });
    }
  }

  function buildNextParam() {
    const cleanPath = window.location.pathname.replace(/^\/+/, '');
    const search = window.location.search || '';
    const hash = window.location.hash || '';
    return encodeURIComponent(cleanPath + search + hash);
  }

  function applyNavbarAuthState(account) {
    const isSignedIn = Boolean(account);

    // Desktop & mobile client auth links
    document.querySelectorAll('[data-auth-action]').forEach((el) => {
      if (isSignedIn) {
        el.setAttribute('href', '#signout');
        el.innerHTML =
          '<i data-lucide="log-out" aria-hidden="true"></i>' +
          '<span>Sign out</span>';
        el.onclick = function (event) {
          event.preventDefault();
          api.logout();
        };
      } else {
        el.setAttribute('href', '../login.html?next=' + buildNextParam());
        el.innerHTML =
          '<i data-lucide="log-in" aria-hidden="true"></i>' +
          '<span>Sign in</span>';
        el.onclick = null;
      }
    });

    // Admin sidebar sign-out links
    document.querySelectorAll('[data-admin-signout]').forEach((el) => {
      el.onclick = function (event) {
        event.preventDefault();
        api.logout();
      };
    });

    // Admin sidebar "View shop" reminder modal
    document.querySelectorAll('[data-view-shop]').forEach((el) => {
      el.onclick = async function (event) {
        event.preventDefault();
        const dest = el.getAttribute('href') || '../client/home.html';
        if (window.BLAGSH_MODAL && typeof window.BLAGSH_MODAL.confirm === 'function') {
          const confirmed = await window.BLAGSH_MODAL.confirm({
            tone: 'brand',
            icon: 'store',
            title: 'Leave admin to view the shop?',
            message: 'You are switching to the customer storefront. You will stay signed in as admin and can return anytime using the Admin link at the top.',
            confirmText: 'View shop',
            cancelText: 'Stay in admin'
          });
          if (!confirmed) return;
        }
        window.location.href = dest;
      };
    });

    // If an admin is browsing the storefront, surface a 1-click "Admin" return link
    const isAdminUser = Boolean(account && account.role === 'admin');
    const desktopNav = document.querySelector('.nav-links');
    if (desktopNav) {
      const existing = desktopNav.querySelector('[data-admin-return]');
      if (isAdminUser && !existing) {
        const link = document.createElement('a');
        link.href = '../admin/dashboard.html';
        link.className = 'nav-item';
        link.setAttribute('data-admin-return', '');
        link.textContent = 'Admin';
        desktopNav.appendChild(link);
      } else if (!isAdminUser && existing) {
        existing.remove();
      }
    }

    const mobileNav = document.querySelector('.mobile-nav-list');
    if (mobileNav) {
      const existingMob = mobileNav.querySelector('[data-admin-return]');
      if (isAdminUser && !existingMob) {
        const link = document.createElement('a');
        link.href = '../admin/dashboard.html';
        link.className = 'mobile-nav-link';
        link.setAttribute('data-admin-return', '');
        link.innerHTML =
          '<i data-lucide="layout-dashboard" aria-hidden="true"></i>' +
          '<span>Admin dashboard</span>';
        const authLink = mobileNav.querySelector('[data-auth-action]');
        if (authLink) {
          mobileNav.insertBefore(link, authLink);
        } else {
          mobileNav.appendChild(link);
        }
      } else if (!isAdminUser && existingMob) {
        existingMob.remove();
      }
    }

    refreshIcons();
  }

  async function initAuth() {
    const guard = document.body ? document.body.dataset.authGuard : '';

    if (api.isStaticPreview) {
      applyNavbarAuthState(null);
      return null;
    }

    try {
      const res = await fetch('/api/account/me', { credentials: 'same-origin' });
      if (res.ok) {
        api.account = await res.json();
      } else {
        api.account = null;
      }
    } catch (err) {
      api.account = null;
    }

    // Enforce route guards
    if (guard === 'customer' && !api.account) {
      window.location.replace('../login.html?next=' + buildNextParam());
      return null;
    }

    if (guard === 'admin') {
      if (!api.account) {
        window.location.replace('../login.html?next=' + buildNextParam());
        return null;
      }
      if (api.account.role !== 'admin') {
        window.location.replace('../client/home.html');
        return null;
      }
    }

    applyNavbarAuthState(api.account);
    document.dispatchEvent(new CustomEvent('blagsh:auth-ready', { detail: api.account }));
    return api.account;
  }

  api.ready = initAuth();
  window.BLAGSH_AUTH = api;
})();
