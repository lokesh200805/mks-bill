/* ==========================================================
   js/views/customers.js — ग्राहक प्रबंधन और ग्राहक उधारी खाता (Digital Khata)
   ========================================================== */
'use strict';

(function (MKS) {
  function openCustomerFormModal(customer = null, onDone) {
    const e = MKS.utils.escapeHtml;
    const isEdit = Boolean(customer && customer.id);

    MKS.ui.openModal({
      title: isEdit ? 'ग्राहक जानकारी संपादित करें' : 'नया ग्राहक जोड़ें',
      bodyHtml: `
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="cf-name">ग्राहक का नाम *</label>
            <input type="text" id="cf-name" class="input" placeholder="उदा. रमेश कुमार" value="${e(customer ? customer.name : '')}" />
          </div>
          <div class="field">
            <label class="field-label" for="cf-phone">मोबाइल नंबर</label>
            <input type="tel" id="cf-phone" class="input" inputmode="tel" maxlength="15" placeholder="10 अंकों का मोबाइल नंबर" value="${e(customer ? customer.phone : '')}" />
          </div>
          <div class="field">
            <label class="field-label" for="cf-address">ग्राहक का पता</label>
            <input type="text" id="cf-address" class="input" placeholder="वार्ड / मोहल्ला / गाँव" value="${e(customer ? customer.address : '')}" />
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="cf-cancel" style="flex:1;">रद्द करें</button>
        <button type="button" class="btn btn-primary" id="cf-save" style="flex:1;">सहेजें</button>
      `,
      onMount: (root) => {
        root.querySelector('#cf-cancel').addEventListener('click', MKS.ui.closeModal);
        root.querySelector('#cf-save').addEventListener('click', async () => {
          const name = root.querySelector('#cf-name').value.trim();
          const phone = root.querySelector('#cf-phone').value.trim();
          const address = root.querySelector('#cf-address').value.trim();
          if (!name) {
            MKS.ui.toast('कृपया ग्राहक का नाम दर्ज करें।', 'error');
            root.querySelector('#cf-name').focus();
            return;
          }
          try {
            await MKS.db.saveCustomer({
              id: isEdit ? customer.id : undefined,
              name,
              phone,
              address
            });
            await MKS.store.refreshAll();
            MKS.ui.closeModal();
            MKS.ui.toast(isEdit ? 'ग्राहक जानकारी अपडेट हो गई।' : 'नया ग्राहक सहेजा गया।');
            if (typeof onDone === 'function') onDone();
          } catch (err) {
            MKS.ui.toast('ग्राहक सहेजने में त्रुटि हुई।', 'error');
          }
        });
      }
    });
  }

  function renderCustomerList(container) {
    const e = MKS.utils.escapeHtml;
    const listWrap = container.querySelector('#customers-list-wrap');
    if (!listWrap) return;

    const f = MKS.store.state.customerFilter;
    const q = MKS.utils.normalizeText(f.query);
    const filterType = f.filterType || 'all';

    const filtered = MKS.store.state.customers.filter((c) => {
      const bal = MKS.utils.round2(c.currentBalance !== undefined ? c.currentBalance : c.totalDue || 0);
      const totalPaid = MKS.utils.round2(c.totalPaid || 0);
      const totalCredit = MKS.utils.round2(c.totalCredit || 0);

      if (filterType === 'due' && bal <= 0) return false;
      if (filterType === 'clear' && bal > 0) return false;
      if (filterType === 'paid' && !(bal === 0 && (totalPaid > 0 || (c.billCount > 0 && totalCredit === 0)))) return false;

      if (q) {
        const hay = `${c.name} ${c.phone} ${c.address}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      listWrap.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
          <p style="margin:0 0 8px;font-weight:700;">कोई ग्राहक नहीं मिला</p>
          <p style="margin:0;font-size:0.86rem;">नया ग्राहक जोड़ें, सीधे उधारी जोड़ें या फ़िल्टर बदलकर देखें।</p>
        </div>
      `;
      return;
    }

    listWrap.innerHTML = filtered
      .map((c) => {
        const bal = MKS.utils.round2(c.currentBalance !== undefined ? c.currentBalance : c.totalDue || 0);
        const adv = MKS.utils.round2(c.advanceBalance || 0);
        return `
        <article class="history-card">
          <div class="history-card-head">
            <div>
              <div style="font-size:1.05rem;font-weight:800;color:var(--purple-700);">${e(c.name)}</div>
              <div class="history-date">${e(c.phone || 'मोबाइल नहीं')} ${c.address ? `• ${e(c.address)}` : ''}</div>
              ${c.lastPurchaseDate ? `<div class="history-date">पिछली खरीदारी: ${e(MKS.utils.formatDateShort(c.lastPurchaseDate))}</div>` : ''}
            </div>
            <div style="text-align:right;">
              ${bal > 0
                ? `<span class="badge badge-due">बकाया: ${e(MKS.utils.formatINR(bal, true))}</span>`
                : `<span class="badge badge-paid">पूरा भुगतान हो गया</span>`}
              ${adv > 0 ? `<div style="margin-top:4px;"><span class="badge badge-partial">अग्रिम: ${e(MKS.utils.formatINR(adv, true))}</span></div>` : ''}
            </div>
          </div>

          <div class="history-card-body" style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;font-size:0.84rem;">
            <div>कुल खरीदारी: <strong>${e(MKS.utils.formatINR(c.totalPurchases || 0, true))}</strong></div>
            <div>कुल उधारी: <strong style="color:var(--maroon-700);">${e(MKS.utils.formatINR(c.totalCredit || 0, true))}</strong></div>
            <div>कुल जमा राशि: <strong style="color:var(--purple-700);">${e(MKS.utils.formatINR(c.totalPaid || 0, true))}</strong></div>
            <div>वर्तमान बकाया: <strong style="color:${bal > 0 ? 'var(--maroon-700)' : 'var(--purple-700)'};">${e(MKS.utils.formatINR(bal, true))}</strong></div>
          </div>

          <div class="history-actions">
            <button type="button" class="btn btn-sm btn-primary cust-ledger-btn" data-id="${e(c.id)}">ग्राहक उधारी खाता</button>
            <button type="button" class="btn btn-sm btn-gold cust-pay-btn" data-id="${e(c.id)}">भुगतान जमा करें</button>
            <button type="button" class="btn btn-sm btn-soft cust-udhar-btn" data-id="${e(c.id)}">+ उधारी जोड़ें</button>
            <button type="button" class="btn btn-sm btn-outline cust-wa-khata-btn" data-id="${e(c.id)}">WhatsApp हिसाब</button>
            ${bal > 0 ? `<button type="button" class="btn btn-sm btn-danger-soft cust-rem-btn" data-id="${e(c.id)}">रिमाइंडर</button>` : ''}
            <button type="button" class="btn btn-sm btn-outline cust-bill-btn" data-id="${e(c.id)}">+ बिल</button>
            <button type="button" class="btn btn-sm btn-outline cust-edit-btn" data-id="${e(c.id)}">संपादित करें</button>
            <button type="button" class="btn btn-sm btn-danger-soft cust-del-btn" data-id="${e(c.id)}">हटाएँ</button>
          </div>
        </article>`;
      })
      .join('');

    const findCust = (btn) => MKS.store.state.customers.find((x) => x.id === btn.getAttribute('data-id'));

    listWrap.querySelectorAll('.cust-ledger-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = findCust(btn);
        if (c) MKS.ui.openCustomerLedgerModal(c, () => render(container));
      });
    });

    listWrap.querySelectorAll('.cust-pay-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = findCust(btn);
        if (c) MKS.ui.openPaymentCollectionModal(c, () => render(container));
      });
    });

    listWrap.querySelectorAll('.cust-udhar-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = findCust(btn);
        if (c) MKS.ui.openDirectUdharModal(c, () => render(container));
      });
    });

    listWrap.querySelectorAll('.cust-wa-khata-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = findCust(btn);
        if (c) MKS.ui.sendLedgerViaWhatsApp(c);
      });
    });

    listWrap.querySelectorAll('.cust-rem-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = findCust(btn);
        if (c) MKS.ui.openPaymentReminderModal(c);
      });
    });

    listWrap.querySelectorAll('.cust-bill-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const c = findCust(btn);
        if (c) {
          await MKS.store.resetDraft({ customer: c });
          MKS.app.navigate('billing');
        }
      });
    });

    listWrap.querySelectorAll('.cust-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = findCust(btn);
        if (c) openCustomerFormModal(c, () => render(container));
      });
    });

    listWrap.querySelectorAll('.cust-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const c = findCust(btn);
        if (!c) return;
        const bal = MKS.utils.round2(c.currentBalance !== undefined ? c.currentBalance : c.totalDue || 0);
        if (bal > 0) {
          MKS.ui.toast(`ग्राहक "${c.name}" पर ${MKS.utils.formatINR(bal, true)} बकाया है। पहले भुगतान जमा या समायोजन करें।`, 'error');
          return;
        }
        const ok = await MKS.ui.confirmModal({
          title: `ग्राहक "${c.name}" को हटाएँ?`,
          message: 'ग्राहक का नाम सूची से हट जाएगा (पुराने वित्तीय लेनदेन सुरक्षित रहेंगे)। क्या आप आगे बढ़ना चाहते हैं?',
          confirmText: 'हाँ, हटाएँ',
          danger: true
        });
        if (ok) {
          try {
            await MKS.db.deleteCustomer(c.id);
            await MKS.store.refreshAll();
            render(container);
            MKS.ui.toast('ग्राहक सूची से हटा दिया गया।');
          } catch (err) {
            MKS.ui.toast(err.message || 'ग्राहक हटाने में त्रुटि।', 'error');
          }
        }
      });
    });
  }

  function render(container) {
    const e = MKS.utils.escapeHtml;
    const customers = MKS.store.state.customers;
    const f = MKS.store.state.customerFilter;
    const filterType = f.filterType || 'all';

    let totalDuePaise = 0;
    for (const c of customers) {
      totalDuePaise += MKS.utils.toPaise(c.currentBalance !== undefined ? c.currentBalance : c.totalDue || 0);
    }

    const filterOpts = [
      { id: 'all', label: 'सभी ग्राहक' },
      { id: 'due', label: 'उधारी वाले ग्राहक' },
      { id: 'clear', label: 'बिना उधारी वाले ग्राहक' },
      { id: 'paid', label: 'भुगतान पूरा करने वाले ग्राहक' }
    ];

    container.innerHTML = `
      <div class="stats-grid" style="margin-bottom:12px;">
        <div class="stat-card stat-purple">
          <span class="stat-label">कुल पंजीकृत ग्राहक</span>
          <span class="stat-value">${customers.length}</span>
        </div>
        <div class="stat-card stat-maroon">
          <span class="stat-label">कुल उधारी बकाया</span>
          <span class="stat-value">${e(MKS.utils.formatINR(MKS.utils.fromPaise(totalDuePaise), true))}</span>
        </div>
      </div>

      <div class="card" style="padding:13px;">
        <div class="card-title-row" style="margin-bottom:10px;">
          <h2 class="card-title">ग्राहक उधारी खाता और सूची</h2>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm btn-maroon" id="cust-direct-udhar-btn">+ उधारी</button>
            <button type="button" class="btn btn-sm btn-gold" id="add-new-cust-btn">+ ग्राहक</button>
          </div>
        </div>

        <div class="search-filter-bar" style="margin-bottom:0;">
          <input type="search" id="cust-search-input" class="input" placeholder="ग्राहक का नाम या मोबाइल नंबर खोजें..." value="${e(f.query)}" />
          <div class="filter-pills-scroll" id="cust-filter-pills">
            ${filterOpts
              .map(
                (fo) => `<button type="button" class="filter-pill ${filterType === fo.id ? 'active' : ''}" data-ftype="${fo.id}">${e(fo.label)}</button>`
              )
              .join('')}
          </div>
        </div>
      </div>

      <div id="customers-list-wrap"></div>
    `;

    renderCustomerList(container);

    container.querySelector('#add-new-cust-btn').addEventListener('click', () => {
      openCustomerFormModal(null, () => render(container));
    });

    container.querySelector('#cust-direct-udhar-btn').addEventListener('click', () => {
      MKS.ui.openDirectUdharModal(null, () => render(container));
    });

    container.querySelector('#cust-search-input').addEventListener('input', (ev) => {
      MKS.store.state.customerFilter.query = ev.target.value;
      renderCustomerList(container);
    });

    container.querySelectorAll('#cust-filter-pills .filter-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        MKS.store.state.customerFilter.filterType = pill.getAttribute('data-ftype');
        render(container);
      });
    });
  }

  MKS.views = MKS.views || {};
  MKS.views.customers = { render };
})(window.MKS = window.MKS || {});
