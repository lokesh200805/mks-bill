/* ==========================================================
   js/views/dashboard.js — स्मार्ट डैशबोर्ड (आधिकारिक लोगो, 6 कार्ड, सीधे उधारी और त्वरित विकल्प)
   ========================================================== */
'use strict';

(function (MKS) {
  function render(container) {
    const e = MKS.utils.escapeHtml;
    const shop = MKS.store.state.shopInfo;
    const today = MKS.store.getSalesSummaryForDate();
    const recentBills = MKS.store.state.bills.slice(0, 4);
    const upiConfigured = MKS.qr.isValidUpiId(shop.upiId);

    const recentHtml = recentBills.length
      ? recentBills
          .map(
            (b) => `
          <div class="history-card" style="margin-bottom:8px;">
            <div class="history-card-head" style="margin-bottom:4px;">
              <div>
                <div class="history-bill-no">${e(b.billNumber)}</div>
                <div class="history-date">${e(MKS.utils.formatDateShort(b.createdAt))} • ${e(MKS.utils.formatTimeHindi(b.createdAt))}</div>
              </div>
              <div class="history-amount">
                <div>${e(MKS.utils.formatINR(b.finalAmount, true))}</div>
                <span class="badge ${MKS.utils.getStatusBadgeClass(b.paymentStatus)}">${e(b.paymentStatus)}</span>
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap;">
              <span style="font-size:0.88rem;color:var(--text-secondary);">
                ${e(b.customerName || 'नकद ग्राहक')} • ${(b.items || []).length} सामान
              </span>
              <div style="display:flex;gap:6px;flex-shrink:0;">
                <button type="button" class="btn btn-sm btn-soft dash-view-bill" data-id="${e(b.id)}">देखें</button>
                <button type="button" class="btn btn-sm btn-primary dash-wa-bill" data-id="${e(b.id)}">WhatsApp</button>
                <button type="button" class="btn btn-sm btn-gold dash-pdf-bill" data-id="${e(b.id)}">PDF</button>
              </div>
            </div>
          </div>`
          )
          .join('')
      : `<div class="empty-state" style="padding:24px 14px;">
           <p style="margin:0 0 10px;font-weight:700;">अभी तक कोई बिल नहीं बनाया गया है।</p>
           <button type="button" class="btn btn-gold btn-sm" id="dash-empty-new-bill">+ पहला बिल बनाएँ</button>
         </div>`;

    container.innerHTML = `
      <section class="hero-store-card" aria-label="दुकान की जानकारी">
        <div class="hero-brand-row">
          <div class="hero-logo-box">
            <img src="./assets/images/logo.png" alt="मालवी किराना स्टोर लोगो" class="hero-logo-img" />
          </div>
          <div style="min-width:0;flex:1;">
            <h2 class="hero-store-title">${e(shop.name)}</h2>
            <p class="hero-tagline">${e(shop.tagline || 'Your Home, Our Priority')}</p>
            <p class="hero-store-meta">पता: ${e(shop.address)}</p>
            <p class="hero-store-meta">मोबाइल नंबर: <strong>${e(shop.phone)}</strong></p>
          </div>
        </div>
        <div class="hero-cta-row">
          <button type="button" class="btn btn-gold" id="hero-new-bill-btn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
            नया बिल बनाएँ
          </button>
          <button type="button" class="btn btn-maroon" id="hero-direct-udhar-btn" style="border:1.5px solid var(--gold-500);">
            सीधे उधारी जोड़ें
          </button>
        </div>
      </section>

      ${!upiConfigured ? `
        <div class="card" id="upi-setup-alert" style="background:var(--maroon-100);border-color:var(--maroon-700);padding:11px 13px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div style="font-size:0.84rem;color:var(--maroon-800);font-weight:700;">
            बिल पर स्कैन करने योग्य UPI QR कोड के लिए अपनी UPI ID सेट करें (मोबाइल: ${e(shop.upiNumber || shop.phone)})
          </div>
          <button type="button" class="btn btn-sm btn-maroon" id="dash-setup-upi-btn">UPI सेट करें</button>
        </div>` : ''}

      <div class="section-heading">
        <span>स्मार्ट डैशबोर्ड (${e(MKS.utils.formatDateHindi(new Date()))})</span>
        <button type="button" class="btn btn-sm btn-outline" id="dash-store-info-btn">दुकान विवरण</button>
      </div>

      <!-- 6 स्मार्ट डैशबोर्ड कार्ड -->
      <section class="stats-grid" aria-label="स्मार्ट डैशबोर्ड आंकड़े">
        <div class="stat-card stat-purple">
          <span class="stat-label">आज की कुल बिक्री</span>
          <span class="stat-value" id="stat-total-sales">${e(MKS.utils.formatINR(today.totalSales, true))}</span>
        </div>
        <div class="stat-card stat-maroon">
          <span class="stat-label">आज की उधारी</span>
          <span class="stat-value" id="stat-credit-sales">${e(MKS.utils.formatINR(today.creditSales, true))}</span>
        </div>
        <div class="stat-card stat-gold">
          <span class="stat-label">आज की जमा राशि</span>
          <span class="stat-value" id="stat-today-collection">${e(MKS.utils.formatINR(today.totalReceived, true))}</span>
        </div>
        <div class="stat-card stat-maroon">
          <span class="stat-label">कुल बकाया उधारी</span>
          <span class="stat-value" id="stat-total-outstanding">${e(MKS.utils.formatINR(today.totalOutstandingDue, true))}</span>
        </div>
        <div class="stat-card stat-purple">
          <span class="stat-label">कुल ग्राहक</span>
          <span class="stat-value" id="stat-total-customers">${today.totalCustomers}</span>
        </div>
        <div class="stat-card stat-gold">
          <span class="stat-label">उधारी वाले ग्राहक</span>
          <span class="stat-value" id="stat-due-customers">${today.dueCustomersCount}</span>
        </div>
      </section>

      <div class="section-heading">
        <span>त्वरित कार्य</span>
      </div>

      <section class="menu-grid" aria-label="मुख्य मेनू और त्वरित कार्य">
        <button type="button" class="menu-tile highlight" data-action="new-bill">
          <span class="menu-tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 5v14M5 12h14"/></svg>
          </span>
          <span class="menu-tile-title">नया बिल बनाएँ</span>
          <span class="menu-tile-sub">तेज़ बिल और WhatsApp</span>
        </button>

        <button type="button" class="menu-tile udhar" data-action="direct-udhar">
          <span class="menu-tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M12 18v-6M9 15h6"/></svg>
          </span>
          <span class="menu-tile-title">सीधे उधारी जोड़ें</span>
          <span class="menu-tile-sub">बिना बिल उधार लिखें</span>
        </button>

        <button type="button" class="menu-tile" data-action="collect-payment">
          <span class="menu-tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/><path d="M2 10h4M18 10h4"/></svg>
          </span>
          <span class="menu-tile-title">भुगतान जमा करें</span>
          <span class="menu-tile-sub">बकाया वसूली व रसीद</span>
        </button>

        <button type="button" class="menu-tile" data-action="view-ledger">
          <span class="menu-tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
          </span>
          <span class="menu-tile-title">ग्राहक का हिसाब देखें</span>
          <span class="menu-tile-sub">ग्राहक उधारी खाता</span>
        </button>

        <button type="button" class="menu-tile" data-action="wa-ledger">
          <span class="menu-tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
          </span>
          <span class="menu-tile-title">WhatsApp पर हिसाब भेजें</span>
          <span class="menu-tile-sub">लेजर PDF व रिमाइंडर</span>
        </button>

        <button type="button" class="menu-tile" data-action="customers">
          <span class="menu-tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          </span>
          <span class="menu-tile-title">ग्राहक सूची</span>
          <span class="menu-tile-sub">उधारी व पूरा खाता</span>
        </button>

        <button type="button" class="menu-tile" data-action="history">
          <span class="menu-tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2V8z"/><path d="M14 2v6h6M8 12h8M8 16h5"/></svg>
          </span>
          <span class="menu-tile-title">पुराने बिल</span>
          <span class="menu-tile-sub">खोजें व PDF डाउनलोड</span>
        </button>

        <button type="button" class="menu-tile" data-action="today-sales">
          <span class="menu-tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="M18 9l-5 5-4-4-3 3"/></svg>
          </span>
          <span class="menu-tile-title">आज की बिक्री</span>
          <span class="menu-tile-sub">नकद, UPI व कुल बिल (${today.billCount})</span>
        </button>

        <button type="button" class="menu-tile" data-action="settings">
          <span class="menu-tile-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          </span>
          <span class="menu-tile-title">सेटिंग</span>
          <span class="menu-tile-sub">UPI QR, WhatsApp व बैकअप</span>
        </button>
      </section>

      <div class="section-heading">
        <span>हाल के बिल</span>
        ${recentBills.length ? `<button type="button" class="btn btn-sm btn-outline" id="dash-all-history-btn">सभी देखें</button>` : ''}
      </div>
      <div>${recentHtml}</div>
    `;

    container.querySelector('#hero-new-bill-btn').addEventListener('click', () => MKS.app.navigate('billing'));
    container.querySelector('#hero-direct-udhar-btn').addEventListener('click', () => MKS.ui.openDirectUdharModal());
    container.querySelector('#dash-store-info-btn').addEventListener('click', () => MKS.ui.openStoreInfoModal());

    const setupUpiBtn = container.querySelector('#dash-setup-upi-btn');
    if (setupUpiBtn) setupUpiBtn.addEventListener('click', () => MKS.app.navigate('settings'));

    const emptyNewBtn = container.querySelector('#dash-empty-new-bill');
    if (emptyNewBtn) emptyNewBtn.addEventListener('click', () => MKS.app.navigate('billing'));

    const allHistBtn = container.querySelector('#dash-all-history-btn');
    if (allHistBtn) allHistBtn.addEventListener('click', () => MKS.app.navigate('history'));

    container.querySelectorAll('.menu-tile').forEach((tile) => {
      tile.addEventListener('click', () => {
        const act = tile.getAttribute('data-action');
        if (act === 'new-bill') MKS.app.navigate('billing');
        else if (act === 'direct-udhar') MKS.ui.openDirectUdharModal();
        else if (act === 'collect-payment') MKS.ui.openPaymentCollectionModal();
        else if (act === 'view-ledger') {
          MKS.ui.openCustomerSelectQuickModal({
            title: 'ग्राहक का हिसाब देखें — ग्राहक चुनें',
            onSelect: (cust) => MKS.ui.openCustomerLedgerModal(cust)
          });
        } else if (act === 'wa-ledger') {
          MKS.ui.openCustomerSelectQuickModal({
            title: 'WhatsApp पर हिसाब भेजें — ग्राहक चुनें',
            onSelect: (cust) => MKS.ui.sendLedgerViaWhatsApp(cust)
          });
        } else if (act === 'history') MKS.app.navigate('history');
        else if (act === 'customers') {
          MKS.store.state.customerFilter.filterType = 'all';
          MKS.app.navigate('customers');
        } else if (act === 'today-sales') MKS.ui.openDailySalesModal();
        else if (act === 'settings') MKS.app.navigate('settings');
      });
    });

    container.querySelectorAll('.dash-view-bill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bill = MKS.store.state.bills.find((b) => b.id === btn.getAttribute('data-id'));
        if (bill) MKS.ui.openBillPreviewModal(bill);
      });
    });

    container.querySelectorAll('.dash-wa-bill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bill = MKS.store.state.bills.find((b) => b.id === btn.getAttribute('data-id'));
        if (bill) MKS.ui.sendBillViaWhatsApp(bill);
      });
    });

    container.querySelectorAll('.dash-pdf-bill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bill = MKS.store.state.bills.find((b) => b.id === btn.getAttribute('data-id'));
        if (bill) MKS.ui.handleDownloadPdf(bill, btn);
      });
    });
  }

  MKS.views = MKS.views || {};
  MKS.views.dashboard = { render };
})(window.MKS = window.MKS || {});
