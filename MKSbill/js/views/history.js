/* ==========================================================
   js/views/history.js — पुराने बिल और इतिहास (खोज, फ़िल्टर, PDF, शेयर, दोहराएँ)
   ========================================================== */
'use strict';

(function (MKS) {
  function getFilteredBills() {
    const bills = MKS.store.state.bills;
    const f = MKS.store.state.historyFilter;
    const q = MKS.utils.normalizeText(f.query);

    const today = new Date();
    const todayKey = MKS.utils.getLocalDateKey(today);
    const yest = new Date(today);
    yest.setDate(today.getDate() - 1);
    const yestKey = MKS.utils.getLocalDateKey(yest);

    const weekAgo = new Date(today);
    weekAgo.setDate(today.getDate() - 6);
    const weekAgoKey = MKS.utils.getLocalDateKey(weekAgo);

    const monthPrefix = todayKey.slice(0, 7);

    return bills.filter((b) => {
      if (f.status !== 'सभी' && b.paymentStatus !== f.status) return false;

      if (f.datePreset === 'आज' && b.dateKey !== todayKey) return false;
      if (f.datePreset === 'कल' && b.dateKey !== yestKey) return false;
      if (f.datePreset === '7 दिन' && b.dateKey < weekAgoKey) return false;
      if (f.datePreset === 'इस माह' && !String(b.dateKey).startsWith(monthPrefix)) return false;
      if (f.datePreset === 'विशेष दिनांक' && f.customDate && b.dateKey !== f.customDate) return false;

      if (q) {
        const hay = [
          b.billNumber,
          b.customerName,
          b.customerPhone,
          ...(b.items || []).map((i) => i.name)
        ]
          .map(MKS.utils.normalizeText)
          .join(' ');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderBillsList(container) {
    const e = MKS.utils.escapeHtml;
    const listWrap = container.querySelector('#history-list-wrap');
    const summaryBar = container.querySelector('#history-summary-bar');
    if (!listWrap) return;

    const filtered = getFilteredBills();
    let sumPaise = 0;
    let duePaise = 0;
    for (const b of filtered) {
      sumPaise += MKS.utils.toPaise(b.finalAmount);
      duePaise += MKS.utils.toPaise(b.dueAmount);
    }

    if (summaryBar) {
      summaryBar.innerHTML = `
        <span>मिले बिल: <strong>${filtered.length}</strong></span>
        <span>कुल योग: <strong>${e(MKS.utils.formatINR(MKS.utils.fromPaise(sumPaise), true))}</strong></span>
        ${duePaise > 0 ? `<span style="color:var(--maroon-700);">बाकी: <strong>${e(MKS.utils.formatINR(MKS.utils.fromPaise(duePaise), true))}</strong></span>` : ''}
      `;
    }

    if (!filtered.length) {
      listWrap.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2V8z"/><path d="M14 2v6h6M8 12h8M8 16h5"/></svg>
          <p style="margin:0 0 10px;font-weight:700;">कोई बिल नहीं मिला</p>
          <p style="margin:0;font-size:0.86rem;">खोज शब्द या दिनांक फ़िल्टर बदलकर देखें, या नया बिल बनाएँ।</p>
        </div>
      `;
      return;
    }

    listWrap.innerHTML = filtered
      .map(
        (b) => `
        <article class="history-card" data-bill-id="${e(b.id)}">
          <div class="history-card-head">
            <div>
              <div class="history-bill-no">${e(b.billNumber)}</div>
              <div class="history-date">${e(MKS.utils.formatDateHindi(b.createdAt))} • ${e(MKS.utils.formatTimeHindi(b.createdAt))}</div>
            </div>
            <div class="history-amount">
              <div>${e(MKS.utils.formatINR(b.finalAmount, true))}</div>
              <span class="badge ${MKS.utils.getStatusBadgeClass(b.paymentStatus)}">${e(b.paymentStatus)}</span>
            </div>
          </div>

          <div class="history-card-body">
            <div>
              <div style="font-weight:700;">${e(b.customerName || 'नकद ग्राहक')}</div>
              <div style="font-size:0.8rem;color:var(--text-muted);">
                ${b.customerPhone ? `${e(b.customerPhone)} • ` : ''}${(b.items || []).length} सामान • ${e(b.paymentMethod)}
              </div>
            </div>
            ${b.dueAmount > 0 ? `<div style="text-align:right;color:var(--maroon-700);font-weight:700;font-size:0.86rem;">बाकी: ${e(MKS.utils.formatINR(b.dueAmount, true))}</div>` : ''}
          </div>

          <div class="history-actions">
            <button type="button" class="btn btn-sm btn-primary hist-view-btn" data-id="${e(b.id)}">बिल देखें</button>
            <button type="button" class="btn btn-sm btn-gold hist-pdf-btn" data-id="${e(b.id)}">PDF डाउनलोड करें</button>
            <button type="button" class="btn btn-sm btn-soft hist-share-btn" data-id="${e(b.id)}">WhatsApp पर बिल भेजें</button>
            <button type="button" class="btn btn-sm btn-outline hist-dup-btn" data-id="${e(b.id)}">दोहराएँ</button>
            <button type="button" class="btn btn-sm btn-danger-soft hist-del-btn" data-id="${e(b.id)}">हटाएँ</button>
          </div>
        </article>`
      )
      .join('');

    listWrap.querySelectorAll('.hist-view-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bill = MKS.store.state.bills.find((b) => b.id === btn.getAttribute('data-id'));
        if (bill) MKS.ui.openBillPreviewModal(bill);
      });
    });

    listWrap.querySelectorAll('.hist-pdf-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bill = MKS.store.state.bills.find((b) => b.id === btn.getAttribute('data-id'));
        if (bill) MKS.ui.handleDownloadPdf(bill, btn);
      });
    });

    listWrap.querySelectorAll('.hist-share-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bill = MKS.store.state.bills.find((b) => b.id === btn.getAttribute('data-id'));
        if (bill) MKS.ui.sendBillViaWhatsApp(bill);
      });
    });

    listWrap.querySelectorAll('.hist-dup-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const bill = MKS.store.state.bills.find((b) => b.id === btn.getAttribute('data-id'));
        if (bill) {
          await MKS.store.loadDuplicateBill(bill);
          MKS.app.navigate('billing');
          MKS.ui.toast(`बिल ${bill.billNumber} नया बिल में कॉपी किया गया।`);
        }
      });
    });

    listWrap.querySelectorAll('.hist-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const bill = MKS.store.state.bills.find((b) => b.id === btn.getAttribute('data-id'));
        if (!bill) return;
        const ok = await MKS.ui.confirmModal({
          title: `बिल ${bill.billNumber} हटाएँ?`,
          message: `क्या आप वाकई बिल ${bill.billNumber} (${MKS.utils.formatINR(bill.finalAmount, true)}) को स्थायी रूप से हटाना चाहते हैं? यह क्रिया वापस नहीं की जा सकती।`,
          confirmText: 'हाँ, बिल हटाएँ',
          danger: true
        });
        if (ok) {
          await MKS.db.deleteBill(bill.id);
          await MKS.store.refreshAll();
          renderBillsList(container);
          MKS.ui.toast(`बिल ${bill.billNumber} हटा दिया गया।`);
        }
      });
    });
  }

  function render(container) {
    const e = MKS.utils.escapeHtml;
    const f = MKS.store.state.historyFilter;
    const datePresets = ['सभी', 'आज', 'कल', '7 दिन', 'इस माह', 'विशेष दिनांक'];
    const statusPresets = ['सभी', 'पूरा भुगतान', 'आंशिक भुगतान', 'उधार'];

    container.innerHTML = `
      <div class="card" style="padding:13px;">
        <div class="card-title-row" style="margin-bottom:10px;">
          <h2 class="card-title">पुराने बिल और खोज</h2>
          <button type="button" class="btn btn-sm btn-gold" id="hist-new-bill-btn">+ नया बिल</button>
        </div>

        <div class="search-filter-bar">
          <input type="search" id="hist-search-input" class="input" placeholder="बिल नंबर (MKS-0001), ग्राहक नाम, मोबाइल या सामान खोजें..." value="${e(f.query)}" />

          <div class="filter-pills-scroll" id="hist-date-pills">
            ${datePresets
              .map((dp) => `<button type="button" class="filter-pill ${f.datePreset === dp ? 'active' : ''}" data-dp="${e(dp)}">${e(dp)}</button>`)
              .join('')}
          </div>

          <div class="field ${f.datePreset === 'विशेष दिनांक' ? '' : 'hidden'}" id="hist-custom-date-wrap">
            <label class="field-label" for="hist-custom-date">विशेष दिनांक चुनें</label>
            <input type="date" id="hist-custom-date" class="input" value="${e(f.customDate || MKS.utils.getLocalDateKey())}" />
          </div>

          <div class="filter-pills-scroll" id="hist-status-pills">
            ${statusPresets
              .map((sp) => `<button type="button" class="filter-pill ${f.status === sp ? 'active' : ''}" data-sp="${e(sp)}">${e(sp)}</button>`)
              .join('')}
          </div>
        </div>

        <div id="history-summary-bar" style="display:flex;flex-wrap:wrap;gap:12px;font-size:0.86rem;padding-top:6px;border-top:1px solid var(--border-color);color:var(--text-secondary);"></div>
      </div>

      <div id="history-list-wrap"></div>
    `;

    renderBillsList(container);

    container.querySelector('#hist-new-bill-btn').addEventListener('click', () => MKS.app.navigate('billing'));

    container.querySelector('#hist-search-input').addEventListener('input', (ev) => {
      MKS.store.state.historyFilter.query = ev.target.value;
      renderBillsList(container);
    });

    container.querySelectorAll('#hist-date-pills .filter-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        const dp = pill.getAttribute('data-dp');
        MKS.store.state.historyFilter.datePreset = dp;
        if (dp === 'विशेष दिनांक' && !MKS.store.state.historyFilter.customDate) {
          MKS.store.state.historyFilter.customDate = MKS.utils.getLocalDateKey();
        }
        render(container);
      });
    });

    const customDateEl = container.querySelector('#hist-custom-date');
    if (customDateEl) {
      customDateEl.addEventListener('change', (ev) => {
        MKS.store.state.historyFilter.customDate = ev.target.value;
        renderBillsList(container);
      });
    }

    container.querySelectorAll('#hist-status-pills .filter-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        MKS.store.state.historyFilter.status = pill.getAttribute('data-sp');
        container.querySelectorAll('#hist-status-pills .filter-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        renderBillsList(container);
      });
    });
  }

  MKS.views = MKS.views || {};
  MKS.views.history = { render };
})(window.MKS = window.MKS || {});
