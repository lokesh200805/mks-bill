/* ==========================================================
   js/app.js — मुख्य ऐप नियंत्रक, राउटर, लॉगिन पिन और PWA
   ========================================================== */
'use strict';

(function (MKS) {
  let deferredPrompt = null;
  let isUnlocked = false;

  function applyTheme(dark) {
    const html = document.documentElement;
    html.setAttribute('data-theme', dark ? 'dark' : 'light');
    const moon = document.getElementById('theme-icon-moon');
    const sun = document.getElementById('theme-icon-sun');
    if (moon && sun) {
      moon.classList.toggle('hidden', Boolean(dark));
      sun.classList.toggle('hidden', !dark);
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', dark ? '#140b17' : '#702477');
  }

  function syncHeaderWithShop() {
    const shop = MKS.store.state.shopInfo;
    const titleEl = document.getElementById('header-shop-name');
    const subEl = document.getElementById('header-shop-sub');
    const loginTitle = document.getElementById('login-shop-name');
    const loginSub = document.getElementById('login-shop-sub');
    if (titleEl) titleEl.textContent = shop.name;
    if (subEl) subEl.textContent = `${shop.address} • ${shop.phone}`;
    if (loginTitle) loginTitle.textContent = shop.name;
    if (loginSub) loginSub.textContent = `${shop.address} • ${shop.phone}`;
  }

  function syncLockButton() {
    const lockBtn = document.getElementById('lock-app-btn');
    if (lockBtn) {
      lockBtn.classList.toggle('hidden', !MKS.store.state.preferences.pinLockEnabled);
    }
  }

  function showLoginScreen(forceShow = false) {
    const loginEl = document.getElementById('login-screen');
    const shellEl = document.getElementById('app-shell');
    const pinInput = document.getElementById('login-pin-input');
    const errEl = document.getElementById('login-pin-error');
    if (!loginEl || !shellEl) return;

    if (forceShow || (MKS.store.state.preferences.pinLockEnabled && !isUnlocked)) {
      isUnlocked = false;
      loginEl.classList.remove('hidden');
      shellEl.classList.add('hidden');
      if (errEl) errEl.classList.add('hidden');
      if (pinInput) {
        pinInput.value = '';
        setTimeout(() => pinInput.focus(), 60);
      }
    } else {
      isUnlocked = true;
      loginEl.classList.add('hidden');
      shellEl.classList.remove('hidden');
    }
  }

  function updateNetworkBadge() {
    const badge = document.getElementById('net-status-badge');
    if (!badge) return;
    if (navigator.onLine) {
      badge.textContent = 'ऑफ़लाइन तैयार';
      badge.classList.remove('offline');
    } else {
      badge.textContent = 'ऑफ़लाइन मोड';
      badge.classList.add('offline');
    }
  }

  function navigate(route) {
    if (MKS.views.billing && MKS.views.billing.stopClock) {
      MKS.views.billing.stopClock();
    }
    const validRoutes = ['dashboard', 'billing', 'history', 'customers', 'settings'];
    const target = validRoutes.includes(route) ? route : 'dashboard';
    MKS.store.state.route = target;

    document.querySelectorAll('#bottom-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-route') === target);
    });

    const main = document.getElementById('main-content');
    if (!main) return;
    main.innerHTML = '';

    if (target === 'dashboard') MKS.views.dashboard.render(main);
    else if (target === 'billing') MKS.views.billing.render(main);
    else if (target === 'history') MKS.views.history.render(main);
    else if (target === 'customers') MKS.views.customers.render(main);
    else if (target === 'settings') MKS.views.settings.render(main);

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
    try {
      await navigator.serviceWorker.register('./sw.js');
    } catch (err) {
      console.warn('Service Worker पंजीकरण विफल:', err);
    }
  }

  function bindLoginEvents() {
    const unlockBtn = document.getElementById('login-unlock-btn');
    const pinInput = document.getElementById('login-pin-input');
    const errEl = document.getElementById('login-pin-error');
    const lockBtn = document.getElementById('lock-app-btn');

    const tryUnlock = () => {
      const expected = String(MKS.store.state.preferences.pinCode || '1234');
      const entered = pinInput ? pinInput.value.trim() : '';
      if (entered === expected) {
        isUnlocked = true;
        showLoginScreen(false);
        MKS.ui.toast('लॉगिन सफल!');
      } else {
        if (errEl) errEl.classList.remove('hidden');
        if (pinInput) {
          pinInput.value = '';
          pinInput.focus();
        }
      }
    };

    if (unlockBtn) unlockBtn.addEventListener('click', tryUnlock);
    if (pinInput) {
      pinInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') tryUnlock();
      });
    }
    if (lockBtn) {
      lockBtn.addEventListener('click', () => showLoginScreen(true));
    }
  }

  async function boot() {
    try {
      await MKS.store.init();
      applyTheme(Boolean(MKS.store.state.preferences.darkMode));
      syncHeaderWithShop();
      syncLockButton();
      updateNetworkBadge();
      bindLoginEvents();
      showLoginScreen(false);

      document.querySelectorAll('#bottom-nav .nav-item').forEach((btn) => {
        btn.addEventListener('click', () => navigate(btn.getAttribute('data-route')));
      });

      const brandBtn = document.getElementById('brand-header-btn');
      if (brandBtn) {
        brandBtn.addEventListener('click', () => navigate('dashboard'));
        brandBtn.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            navigate('dashboard');
          }
        });
      }

      const themeBtn = document.getElementById('theme-toggle-btn');
      if (themeBtn) {
        themeBtn.addEventListener('click', async () => {
          const nextDark = !MKS.store.state.preferences.darkMode;
          await MKS.db.savePreferences({ darkMode: nextDark });
          await MKS.store.refreshAll();
          applyTheme(nextDark);
          MKS.ui.toast(nextDark ? 'डार्क मोड चालू किया गया।' : 'लाइट मोड चालू किया गया।');
        });
      }

      const installBtn = document.getElementById('pwa-install-btn');
      window.addEventListener('beforeinstallprompt', (ev) => {
        ev.preventDefault();
        deferredPrompt = ev;
        if (installBtn) installBtn.classList.remove('hidden');
      });

      if (installBtn) {
        installBtn.addEventListener('click', async () => {
          if (!deferredPrompt) return;
          deferredPrompt.prompt();
          const choice = await deferredPrompt.userChoice;
          deferredPrompt = null;
          installBtn.classList.add('hidden');
          if (choice && choice.outcome === 'accepted') {
            MKS.ui.toast('ऐप होम स्क्रीन पर जोड़ा जा रहा है!');
          }
        });
      }

      window.addEventListener('online', updateNetworkBadge);
      window.addEventListener('offline', updateNetworkBadge);

      await registerServiceWorker();
      navigate('dashboard');
    } catch (err) {
      console.error('ऐप प्रारंभ करने में त्रुटि:', err);
      const main = document.getElementById('main-content');
      if (main) {
        main.innerHTML = `
          <div class="card" style="border-color:var(--maroon-700);">
            <h2 style="margin-top:0;color:var(--maroon-700);">डेटाबेस लोड करने में समस्या</h2>
            <p>कृपया पेज को रिफ्रेश करें या आधुनिक क्रोम / Android ब्राउज़र का उपयोग करें।</p>
            <button type="button" class="btn btn-primary" onclick="location.reload()">पेज रिफ्रेश करें</button>
          </div>
        `;
      }
    }
  }

  MKS.app = {
    navigate,
    applyTheme,
    syncHeaderWithShop,
    syncLockButton,
    showLoginScreen,
    boot
  };

  document.addEventListener('DOMContentLoaded', boot);
})(window.MKS = window.MKS || {});
