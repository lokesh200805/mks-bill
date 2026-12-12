/* ==========================================================
   js/views/billing.js — नया बिल स्क्रीन (तेज़ आइटम एंट्री और स्वचालित गणना)
   ========================================================== */
'use strict';

(function (MKS) {
  let clockTimer = null;

  function stopClock() {
    if (clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
  }

  function getDraft() {
    if (!MKS.store.state.draftBill) {
      MKS.store.state.draftBill = MKS.store.createEmptyDraft(
        MKS.store.state.preferences.defaultPaymentMethod,
        MKS.store.state.preferences.defaultUnit
      );
    }
    return MKS.store.state.draftBill;
  }

  function getComputedTotals() {
    const draft = getDraft();
    return MKS.utils.calcBillTotals({
      items: draft.items,
      discount: draft.discount,
      additionalCharges: draft.additionalCharges,
      receivedAmount: draft.receivedAmount,
      paymentStatus: draft.paymentStatus
    });
  }

  function syncDraftTotalsOnly(container) {
    const draft = getDraft();
    const totals = getComputedTotals();
    if (draft.paymentStatus === 'पूरा भुगतान') {
      draft.receivedAmount = totals.finalAmount;
    } else if (draft.paymentStatus === 'उधार') {
      draft.receivedAmount = 0;
    }

    const elSub = container.querySelector('#sum-subtotal');
    const elFinal = container.querySelector('#sum-final');
    const elDue = container.querySelector('#sum-due');
    const elCount = container.querySelector('#sum-items-count');
    const elRecvInput = container.querySelector('#bill-received-input');
    const elDiscErr = container.querySelector('#discount-error-msg');
    const selectedCust = draft.customerId
      ? MKS.store.state.customers.find((c) => c.id === draft.customerId)
      : null;
    const availAdv = selectedCust ? MKS.utils.round2(selectedCust.advanceBalance || 0) : 0;
    const unpaidCounter = MKS.utils.round2(Math.max(0, totals.finalAmount - totals.receivedAmount));
    const advUsed = (availAdv > 0 && draft.applyAdvance !== false)
      ? MKS.utils.round2(Math.min(availAdv, unpaidCounter))
      : 0;
    const netDue = MKS.utils.round2(Math.max(0, unpaidCounter - advUsed));

    if (elSub) elSub.textContent = MKS.utils.formatINR(totals.subtotal, true);
    if (elFinal) elFinal.textContent = MKS.utils.formatINR(totals.finalAmount, true);
    if (elDue) {
      elDue.textContent = advUsed > 0
        ? `${MKS.utils.formatINR(netDue, true)} (अग्रिम ${MKS.utils.formatINR(advUsed, true)} लागू)`
        : MKS.utils.formatINR(netDue, true);
      elDue.style.color = netDue > 0 ? 'var(--maroon-700)' : 'var(--purple-700)';
    }
    if (elCount) elCount.textContent = `${draft.items.length} सामान`;

    if (elRecvInput && document.activeElement !== elRecvInput) {
      elRecvInput.value = totals.receivedAmount === 0 && draft.paymentStatus === 'उधार'
        ? '0'
        : String(totals.receivedAmount);
    }

    if (elDiscErr) {
      elDiscErr.classList.toggle('hidden', !totals.discountExceedsTotal);
    }

    MKS.store.persistDraft();
  }

  function openCustomerPickerModal(container) {
    const e = MKS.utils.escapeHtml;
    const customers = MKS.store.state.customers;

    const renderList = (query = '') => {
      const q = MKS.utils.normalizeText(query);
      const filtered = q
        ? customers.filter(
            (c) =>
              MKS.utils.normalizeText(c.name).includes(q) ||
              MKS.utils.normalizeText(c.phone).includes(q) ||
              MKS.utils.normalizeText(c.address).includes(q)
          )
        : customers;

      if (!filtered.length) {
        return `<p style="text-align:center;color:var(--text-muted);padding:18px 0;">कोई मिलता-जुलता ग्राहक नहीं मिला।</p>`;
      }

      return filtered
        .map(
          (c) => `
          <button type="button" class="suggestion-item pick-cust-row" data-id="${e(c.id)}" style="border:1px solid var(--border-color);border-radius:10px;margin-bottom:8px;padding:10px 12px;">
            <div>
              <div class="suggestion-name">${e(c.name)}</div>
              <div class="suggestion-meta">${e(c.phone || 'मोबाइल नहीं')} ${c.address ? `• ${e(c.address)}` : ''}</div>
            </div>
            <div style="text-align:right;flex-shrink:0;">
              ${c.totalDue > 0 ? `<span class="badge badge-due">बकाया ${e(MKS.utils.formatINR(c.totalDue))}</span>` : `<span class="badge badge-paid">साफ़ खाता</span>`}
            </div>
          </button>`
        )
        .join('');
    };

    MKS.ui.openModal({
      title: 'मौजूदा ग्राहक चुनें',
      bodyHtml: `
        <div class="field" style="margin-bottom:12px;">
          <input type="search" class="input" id="modal-cust-search" placeholder="नाम या मोबाइल नंबर से खोजें..." />
        </div>
        <div id="modal-cust-list">${renderList('')}</div>
      `,
      footerHtml: `<button type="button" class="btn btn-outline btn-block" id="cust-pick-close">बंद करें</button>`,
      onMount: (root) => {
        const listEl = root.querySelector('#modal-cust-list');
        const searchEl = root.querySelector('#modal-cust-search');
        const bindRows = () => {
          listEl.querySelectorAll('.pick-cust-row').forEach((btn) => {
            btn.addEventListener('click', () => {
              const cust = customers.find((c) => c.id === btn.getAttribute('data-id'));
              if (cust) {
                const draft = getDraft();
                draft.customerId = cust.id;
                draft.customerName = cust.name;
                draft.customerPhone = cust.phone || '';
                draft.customerAddress = cust.address || '';
                MKS.store.persistDraft();
                MKS.ui.closeModal();
                render(container);
                MKS.ui.toast(`ग्राहक चुना गया: ${cust.name}`);
              }
            });
          });
        };
        bindRows();
        searchEl.addEventListener('input', (ev) => {
          listEl.innerHTML = renderList(ev.target.value);
          bindRows();
        });
        root.querySelector('#cust-pick-close').addEventListener('click', MKS.ui.closeModal);
      }
    });
  }

  function renderItemsList(container) {
    const e = MKS.utils.escapeHtml;
    const draft = getDraft();
    const listEl = container.querySelector('#bill-items-list');
    if (!listEl) return;

    listEl.innerHTML = draft.items
      .map((item, idx) => {
        const lineTotal = MKS.utils.calcItemTotal(item.quantity, item.price);
        item.total = lineTotal;
        const unitOpts = MKS.utils.UNITS.map(
          (u) => `<option value="${e(u.value)}" ${item.unit === u.value ? 'selected' : ''}>${e(u.label)}</option>`
        ).join('');

        return `
          <div class="bill-item-card" data-idx="${idx}">
            <div class="bill-item-top">
              <span class="item-index-badge">सामान #${idx + 1}</span>
              <span class="item-line-total" id="item-total-${idx}">${e(MKS.utils.formatINR(lineTotal, true))}</span>
              <button type="button" class="item-remove-btn" data-remove="${idx}" aria-label="सामान हटाएँ" title="हटाएँ">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
              </button>
            </div>

            <div class="field autocomplete-wrap">
              <label class="field-label" for="item-name-${idx}">सामान का नाम</label>
              <input
                type="text"
                id="item-name-${idx}"
                class="input item-name-input"
                data-idx="${idx}"
                placeholder="उदा. आटा, सरसों तेल, साबुन..."
                value="${e(item.name)}"
                autocomplete="off"
              />
              <div class="suggestions-dropdown hidden" id="item-suggest-${idx}"></div>
            </div>

            <div class="item-fields-grid">
              <div class="field">
                <label class="field-label" for="item-qty-${idx}">मात्रा</label>
                <div class="qty-stepper">
                  <button type="button" class="qty-step-btn" data-step="-1" data-idx="${idx}" aria-label="मात्रा घटाएँ">−</button>
                  <input
                    type="number"
                    id="item-qty-${idx}"
                    class="qty-input item-qty-input"
                    data-idx="${idx}"
                    step="any"
                    min="0"
                    inputmode="decimal"
                    value="${e(item.quantity)}"
                  />
                  <button type="button" class="qty-step-btn" data-step="1" data-idx="${idx}" aria-label="मात्रा बढ़ाएँ">+</button>
                </div>
                <div class="qty-presets">
                  <button type="button" class="qty-preset-btn" data-idx="${idx}" data-preset="0.25">0.25</button>
                  <button type="button" class="qty-preset-btn" data-idx="${idx}" data-preset="0.5">0.5</button>
                  <button type="button" class="qty-preset-btn" data-idx="${idx}" data-preset="1">1</button>
                  <button type="button" class="qty-preset-btn" data-idx="${idx}" data-preset="2">2</button>
                  <button type="button" class="qty-preset-btn" data-idx="${idx}" data-preset="5">5</button>
                </div>
              </div>

              <div class="field">
                <label class="field-label" for="item-unit-${idx}">इकाई</label>
                <select id="item-unit-${idx}" class="select item-unit-select" data-idx="${idx}">
                  ${unitOpts}
                </select>
              </div>

              <div class="field">
                <label class="field-label" for="item-price-${idx}">दर / कीमत (₹)</label>
                <input
                  type="number"
                  id="item-price-${idx}"
                  class="input item-price-input"
                  data-idx="${idx}"
                  step="0.01"
                  min="0"
                  inputmode="decimal"
                  placeholder="0.00"
                  value="${item.price === '' || item.price === null || item.price === undefined ? '' : e(item.price)}"
                />
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    bindItemRowEvents(container);
    syncDraftTotalsOnly(container);
  }

  function bindItemRowEvents(container) {
    const draft = getDraft();
    const products = MKS.store.state.products;
    const e = MKS.utils.escapeHtml;

    const updateRowLineTotal = (idx) => {
      const it = draft.items[idx];
      if (!it) return;
      it.total = MKS.utils.calcItemTotal(it.quantity, it.price);
      const totalEl = container.querySelector(`#item-total-${idx}`);
      if (totalEl) totalEl.textContent = MKS.utils.formatINR(it.total, true);
      syncDraftTotalsOnly(container);
    };

    container.querySelectorAll('.item-name-input').forEach((input) => {
      const idx = Number(input.getAttribute('data-idx'));
      const dropEl = container.querySelector(`#item-suggest-${idx}`);

      const showSuggestions = (val) => {
        const q = MKS.utils.normalizeText(val);
        const matches = q
          ? products.filter((p) => MKS.utils.normalizeText(p.name).includes(q)).slice(0, 7)
          : products.slice(0, 6);
        if (!matches.length) {
          dropEl.classList.add('hidden');
          return;
        }
        dropEl.innerHTML = matches
          .map(
            (p) => `
            <button type="button" class="suggestion-item" data-pname="${e(p.name)}" data-punit="${e(p.unit)}" data-pprice="${p.price}">
              <span class="suggestion-name">${e(p.name)}</span>
              <span class="suggestion-meta">${e(MKS.utils.formatINR(p.price))} / ${e(p.unit)}</span>
            </button>`
          )
          .join('');
        dropEl.classList.remove('hidden');

        dropEl.querySelectorAll('.suggestion-item').forEach((sBtn) => {
          sBtn.addEventListener('mousedown', (ev) => {
            ev.preventDefault();
            const pname = sBtn.getAttribute('data-pname');
            const punit = sBtn.getAttribute('data-punit');
            const pprice = Number(sBtn.getAttribute('data-pprice'));
            draft.items[idx].name = pname;
            draft.items[idx].unit = punit;
            draft.items[idx].price = pprice;
            input.value = pname;
            const unitSel = container.querySelector(`#item-unit-${idx}`);
            const priceInp = container.querySelector(`#item-price-${idx}`);
            if (unitSel) unitSel.value = punit;
            if (priceInp) priceInp.value = pprice;
            dropEl.classList.add('hidden');
            updateRowLineTotal(idx);
          });
        });
      };

      input.addEventListener('input', (ev) => {
        draft.items[idx].name = ev.target.value;
        showSuggestions(ev.target.value);
        MKS.store.persistDraft();
      });

      input.addEventListener('focus', () => {
        if (!input.value.trim()) showSuggestions('');
      });

      input.addEventListener('blur', () => {
        setTimeout(() => dropEl.classList.add('hidden'), 140);
      });
    });

    container.querySelectorAll('.item-qty-input').forEach((input) => {
      const idx = Number(input.getAttribute('data-idx'));
      input.addEventListener('input', (ev) => {
        const raw = ev.target.value;
        draft.items[idx].quantity = raw === '' ? 0 : Math.max(0, MKS.utils.parseNum(raw));
        updateRowLineTotal(idx);
      });
    });

    container.querySelectorAll('.qty-step-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-idx'));
        const delta = Number(btn.getAttribute('data-step'));
        const current = MKS.utils.parseNum(draft.items[idx].quantity);
        const next = Math.max(0.25, Math.round((current + delta) * 100) / 100);
        draft.items[idx].quantity = next;
        const qtyInput = container.querySelector(`#item-qty-${idx}`);
        if (qtyInput) qtyInput.value = String(next);
        updateRowLineTotal(idx);
      });
    });

    container.querySelectorAll('.qty-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-idx'));
        const preset = Number(btn.getAttribute('data-preset'));
        draft.items[idx].quantity = preset;
        const qtyInput = container.querySelector(`#item-qty-${idx}`);
        if (qtyInput) qtyInput.value = String(preset);
        updateRowLineTotal(idx);
      });
    });

    container.querySelectorAll('.item-unit-select').forEach((sel) => {
      const idx = Number(sel.getAttribute('data-idx'));
      sel.addEventListener('change', (ev) => {
        draft.items[idx].unit = ev.target.value;
        MKS.store.persistDraft();
      });
    });

    container.querySelectorAll('.item-price-input').forEach((input) => {
      const idx = Number(input.getAttribute('data-idx'));
      input.addEventListener('input', (ev) => {
        const raw = ev.target.value;
        draft.items[idx].price = raw === '' ? '' : Math.max(0, MKS.utils.parseNum(raw));
        updateRowLineTotal(idx);
      });
    });

    container.querySelectorAll('.item-remove-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-remove'));
        if (draft.items.length <= 1) {
          draft.items[0] = {
            id: MKS.utils.generateId('item'),
            name: '',
            quantity: 1,
            unit: MKS.store.state.preferences.defaultUnit || 'किलो',
            price: '',
            total: 0
          };
          renderItemsList(container);
          MKS.ui.toast('पहली पंक्ति साफ़ कर दी गई।', 'warning');
          return;
        }
        draft.items.splice(idx, 1);
        renderItemsList(container);
      });
    });
  }

  function addQuickProduct(container, prod) {
    const draft = getDraft();
    const norm = MKS.utils.normalizeText(prod.name);
    const existingIdx = draft.items.findIndex(
      (it) => MKS.utils.normalizeText(it.name) === norm && it.unit === prod.unit
    );

    if (existingIdx !== -1) {
      draft.items[existingIdx].quantity = Math.round((MKS.utils.parseNum(draft.items[existingIdx].quantity) + 1) * 100) / 100;
      draft.items[existingIdx].total = MKS.utils.calcItemTotal(draft.items[existingIdx].quantity, draft.items[existingIdx].price);
      renderItemsList(container);
      MKS.ui.toast(`${prod.name} की मात्रा +1 बढ़ाई गई`);
      return;
    }

    const emptyIdx = draft.items.findIndex((it) => !String(it.name || '').trim() && (it.price === '' || it.price === 0));
    const itemData = {
      id: MKS.utils.generateId('item'),
      name: prod.name,
      quantity: 1,
      unit: prod.unit,
      price: prod.price,
      total: MKS.utils.calcItemTotal(1, prod.price)
    };

    if (emptyIdx !== -1) {
      draft.items[emptyIdx] = itemData;
    } else {
      draft.items.push(itemData);
    }

    renderItemsList(container);
    MKS.ui.toast(`${prod.name} जोड़ा गया`);
  }

  function render(container) {
    stopClock();
    const e = MKS.utils.escapeHtml;
    const draft = getDraft();
    const totals = getComputedTotals();
    const topProducts = MKS.store.state.products.slice(0, 10);
    const selectedCust = draft.customerId
      ? MKS.store.state.customers.find((c) => c.id === draft.customerId)
      : null;

    const now = new Date();
    const quickChipsHtml = topProducts
      .map(
        (p) => `
        <button type="button" class="quick-chip" data-prod-id="${e(p.id)}">
          <span>+ ${e(p.name)}</span>
          <span class="chip-price">${e(MKS.utils.formatINR(p.price))}</span>
        </button>`
      )
      .join('');

    container.innerHTML = `
      <div class="bill-meta-strip">
        <div>
          <div style="font-size:0.78rem;color:var(--gold-200);">स्वचालित बिल नंबर</div>
          <div class="bill-number-pill" id="preview-bill-number">${e(MKS.store.state.nextBillNumber)}</div>
        </div>
        <div style="text-align:right;">
          <div class="bill-datetime-text" id="live-bill-date">दिनांक: ${e(MKS.utils.formatDateHindi(now))}</div>
          <div class="bill-datetime-text" id="live-bill-time" style="font-weight:700;">${e(MKS.utils.formatTimeHindi(now))}</div>
        </div>
      </div>

      ${draft.duplicatedFrom ? `
        <div class="dup-banner">
          <span>पिछले बिल <strong>${e(draft.duplicatedFrom)}</strong> से कॉपी किया गया</span>
          <button type="button" class="btn btn-sm btn-outline" id="clear-dup-banner">नया साफ़ बिल</button>
        </div>` : ''}

      <section class="card" aria-label="ग्राहक जानकारी">
        <div class="card-title-row">
          <h2 class="card-title">ग्राहक की जानकारी <span style="font-size:0.78rem;font-weight:500;color:var(--text-muted);">(वैकल्पिक)</span></h2>
          <button type="button" class="btn btn-sm btn-soft" id="open-customer-picker">मौजूदा ग्राहक चुनें</button>
        </div>

        ${selectedCust && (selectedCust.currentBalance || selectedCust.totalDue || 0) > 0 ? `
          <div style="background:var(--maroon-100);color:var(--maroon-700);padding:8px 11px;border-radius:9px;font-size:0.84rem;font-weight:700;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
            <span>पुराना बकाया (${e(selectedCust.name)}): ${e(MKS.utils.formatINR(selectedCust.currentBalance !== undefined ? selectedCust.currentBalance : selectedCust.totalDue, true))}</span>
            <button type="button" class="btn btn-sm btn-outline" id="unlink-customer-btn" style="min-height:30px;padding:2px 8px;font-size:0.76rem;">हटाएँ</button>
          </div>` : ''}

        ${selectedCust && (selectedCust.advanceBalance || 0) > 0 ? `
          <div style="background:var(--gold-100);border:1.5px solid var(--gold-500);color:var(--purple-900);padding:8px 11px;border-radius:9px;font-size:0.84rem;font-weight:700;margin-bottom:10px;">
            <div>ग्राहक का अग्रिम जमा शेष (Advance): <strong>${e(MKS.utils.formatINR(selectedCust.advanceBalance, true))}</strong></div>
            <label style="display:flex;align-items:center;gap:8px;margin-top:5px;cursor:pointer;">
              <input type="checkbox" id="apply-advance-checkbox" ${draft.applyAdvance !== false ? 'checked' : ''} style="width:18px;height:18px;" />
              <span>इस बिल में अग्रिम राशि स्वतः लागू करें</span>
            </label>
          </div>` : ''}

        <div class="form-grid form-grid-2">
          <div class="field autocomplete-wrap">
            <label class="field-label" for="cust-name-input">ग्राहक का नाम</label>
            <input type="text" id="cust-name-input" class="input" placeholder="उदा. राजेश शर्मा (खाली छोड़ सकते हैं)" value="${e(draft.customerName)}" autocomplete="off" />
            <div class="suggestions-dropdown hidden" id="cust-name-suggest"></div>
          </div>
          <div class="field">
            <label class="field-label" for="cust-phone-input">ग्राहक का मोबाइल नंबर</label>
            <input type="tel" id="cust-phone-input" class="input" inputmode="tel" maxlength="15" placeholder="10 अंकों का मोबाइल नंबर" value="${e(draft.customerPhone)}" />
          </div>
        </div>
        <div class="field" style="margin-top:10px;">
          <label class="field-label" for="cust-address-input">ग्राहक का पता</label>
          <input type="text" id="cust-address-input" class="input" placeholder="गली / वार्ड / ग्राम का नाम" value="${e(draft.customerAddress)}" />
        </div>
        <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:0.86rem;color:var(--text-secondary);cursor:pointer;">
          <input type="checkbox" id="save-cust-checkbox" ${draft.saveCustomer !== false ? 'checked' : ''} style="width:18px;height:18px;" />
          <span>नाम या नंबर दर्ज होने पर ग्राहक सूची में सहेजें</span>
        </label>
      </section>

      <section class="card" aria-label="सामान जोड़ें">
        <div class="card-title-row" style="margin-bottom:8px;">
          <h2 class="card-title">सामान की सूची</h2>
          <span class="badge badge-purple" id="sum-items-count">${draft.items.length} सामान</span>
        </div>

        ${topProducts.length ? `
          <div style="font-size:0.78rem;font-weight:700;color:var(--text-muted);margin-bottom:4px;">तेज़ सामान जोड़ें (टैप करें):</div>
          <div class="quick-chips-bar" id="quick-chips-bar">${quickChipsHtml}</div>` : ''}

        <div class="items-list" id="bill-items-list"></div>

        <div class="items-actions-row">
          <button type="button" class="btn btn-soft-gold" id="add-item-btn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 5v14M5 12h14"/></svg>
            + नया सामान जोड़ें
          </button>
          <button type="button" class="btn btn-danger-soft" id="clear-items-btn">सभी साफ़ करें</button>
        </div>
      </section>

      <section class="card" aria-label="बिल गणना और भुगतान">
        <div class="card-title-row">
          <h2 class="card-title">कुल योग और भुगतान</h2>
        </div>

        <div class="summary-rows">
          <div class="summary-row">
            <span>कुल सामान का मूल्य</span>
            <strong id="sum-subtotal" style="font-size:1.08rem;">${e(MKS.utils.formatINR(totals.subtotal, true))}</strong>
          </div>

          <div class="summary-row">
            <label for="bill-discount-input">छूट (₹)</label>
            <input type="number" id="bill-discount-input" class="input summary-row-input" step="0.01" min="0" inputmode="decimal" value="${draft.discount || 0}" />
          </div>
          <div class="error-text hidden" id="discount-error-msg">छूट की राशि कुल मूल्य से अधिक है।</div>

          <div class="summary-row">
            <label for="bill-charges-input">अतिरिक्त शुल्क (यदि हो)</label>
            <input type="number" id="bill-charges-input" class="input summary-row-input" step="0.01" min="0" inputmode="decimal" value="${draft.additionalCharges || 0}" />
          </div>

          <div class="summary-final-box">
            <span class="summary-final-label">अंतिम देय राशि</span>
            <span class="summary-final-amount" id="sum-final">${e(MKS.utils.formatINR(totals.finalAmount, true))}</span>
          </div>

          <div class="field">
            <span class="field-label">भुगतान की स्थिति</span>
            <div class="pill-group" id="payment-status-group">
              ${MKS.utils.PAYMENT_STATUSES.map((st) => {
                let cls = '';
                if (draft.paymentStatus === st) {
                  cls = st === 'पूरा भुगतान' ? 'active-paid' : st === 'आंशिक भुगतान' ? 'active-partial' : 'active-due';
                }
                return `<button type="button" class="pill-choice ${cls}" data-status="${e(st)}">${e(st)}</button>`;
              }).join('')}
            </div>
          </div>

          <div class="field">
            <span class="field-label">भुगतान का तरीका</span>
            <div class="pill-group" id="payment-method-group">
              ${MKS.utils.PAYMENT_METHODS.map((m) => `
                <button type="button" class="pill-choice ${draft.paymentMethod === m ? 'active' : ''}" data-method="${e(m)}">${e(m)}</button>
              `).join('')}
            </div>
          </div>

          <div class="summary-row">
            <label for="bill-received-input">प्राप्त राशि (₹)</label>
            <input type="number" id="bill-received-input" class="input summary-row-input" step="0.01" min="0" inputmode="decimal" value="${totals.receivedAmount}" />
          </div>

          <div class="due-highlight-row">
            <span>बाकी राशि</span>
            <span id="sum-due" style="font-size:1.12rem;color:${totals.dueAmount > 0 ? 'var(--maroon-700)' : 'var(--purple-700)'};">${e(MKS.utils.formatINR(totals.dueAmount, true))}</span>
          </div>

          <div class="field">
            <label class="field-label" for="bill-notes-input">टिप्पणी / नोट (वैकल्पिक)</label>
            <input type="text" id="bill-notes-input" class="input" placeholder="उदा. होम डिलीवरी, बकाया अगले सप्ताह..." value="${e(draft.notes || '')}" />
          </div>
        </div>

        <div class="bill-submit-bar">
          <button type="button" class="btn btn-primary btn-block" id="save-bill-btn" style="min-height:52px;font-size:1.05rem;border:2px solid var(--gold-500);">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M20 6L9 17l-5-5"/></svg>
            बिल सहेजें और PDF बनाएँ
          </button>
        </div>
      </section>
    `;

    clockTimer = setInterval(() => {
      const d = new Date();
      const dEl = container.querySelector('#live-bill-date');
      const tEl = container.querySelector('#live-bill-time');
      if (!dEl || !tEl) {
        stopClock();
        return;
      }
      dEl.textContent = `दिनांक: ${MKS.utils.formatDateHindi(d)}`;
      tEl.textContent = MKS.utils.formatTimeHindi(d);
    }, 15000);

    renderItemsList(container);
    bindBillingScreenEvents(container);
  }

  function bindBillingScreenEvents(container) {
    const draft = getDraft();
    const e = MKS.utils.escapeHtml;

    const custPickBtn = container.querySelector('#open-customer-picker');
    if (custPickBtn) custPickBtn.addEventListener('click', () => openCustomerPickerModal(container));

    const unlinkBtn = container.querySelector('#unlink-customer-btn');
    if (unlinkBtn) {
      unlinkBtn.addEventListener('click', () => {
        draft.customerId = '';
        draft.customerName = '';
        draft.customerPhone = '';
        draft.customerAddress = '';
        MKS.store.persistDraft();
        render(container);
      });
    }

    const clearDupBtn = container.querySelector('#clear-dup-banner');
    if (clearDupBtn) {
      clearDupBtn.addEventListener('click', async () => {
        await MKS.store.resetDraft();
        render(container);
      });
    }

    const custNameInp = container.querySelector('#cust-name-input');
    const custPhoneInp = container.querySelector('#cust-phone-input');
    const custAddrInp = container.querySelector('#cust-address-input');
    const custSuggestEl = container.querySelector('#cust-name-suggest');

    custNameInp.addEventListener('input', (ev) => {
      draft.customerName = ev.target.value;
      draft.customerId = '';
      const q = MKS.utils.normalizeText(ev.target.value);
      const matches = q
        ? MKS.store.state.customers.filter(
            (c) =>
              MKS.utils.normalizeText(c.name).includes(q) ||
              MKS.utils.normalizeText(c.phone).includes(q)
          ).slice(0, 6)
        : [];
      if (!matches.length) {
        custSuggestEl.classList.add('hidden');
      } else {
        custSuggestEl.innerHTML = matches
          .map(
            (c) => `
            <button type="button" class="suggestion-item" data-cid="${e(c.id)}">
              <span class="suggestion-name">${e(c.name)}</span>
              <span class="suggestion-meta">${e(c.phone || '')}</span>
            </button>`
          )
          .join('');
        custSuggestEl.classList.remove('hidden');
        custSuggestEl.querySelectorAll('.suggestion-item').forEach((btn) => {
          btn.addEventListener('mousedown', (mev) => {
            mev.preventDefault();
            const cust = MKS.store.state.customers.find((c) => c.id === btn.getAttribute('data-cid'));
            if (cust) {
              draft.customerId = cust.id;
              draft.customerName = cust.name;
              draft.customerPhone = cust.phone || '';
              draft.customerAddress = cust.address || '';
              custNameInp.value = cust.name;
              custPhoneInp.value = cust.phone || '';
              custAddrInp.value = cust.address || '';
              custSuggestEl.classList.add('hidden');
              MKS.store.persistDraft();
            }
          });
        });
      }
      MKS.store.persistDraft();
    });
    custNameInp.addEventListener('blur', () => setTimeout(() => custSuggestEl.classList.add('hidden'), 140));

    custPhoneInp.addEventListener('input', (ev) => {
      draft.customerPhone = ev.target.value;
      MKS.store.persistDraft();
    });

    custAddrInp.addEventListener('input', (ev) => {
      draft.customerAddress = ev.target.value;
      MKS.store.persistDraft();
    });

    container.querySelector('#save-cust-checkbox').addEventListener('change', (ev) => {
      draft.saveCustomer = ev.target.checked;
      MKS.store.persistDraft();
    });

    const applyAdvChk = container.querySelector('#apply-advance-checkbox');
    if (applyAdvChk) {
      applyAdvChk.addEventListener('change', (ev) => {
        draft.applyAdvance = ev.target.checked;
        syncDraftTotalsOnly(container);
      });
    }

    container.querySelectorAll('.quick-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const prod = MKS.store.state.products.find((p) => p.id === chip.getAttribute('data-prod-id'));
        if (prod) addQuickProduct(container, prod);
      });
    });

    container.querySelector('#add-item-btn').addEventListener('click', () => {
      draft.items.push({
        id: MKS.utils.generateId('item'),
        name: '',
        quantity: 1,
        unit: MKS.store.state.preferences.defaultUnit || 'किलो',
        price: '',
        total: 0
      });
      renderItemsList(container);
      const lastInput = container.querySelector(`#item-name-${draft.items.length - 1}`);
      if (lastInput) lastInput.focus();
    });

    container.querySelector('#clear-items-btn').addEventListener('click', async () => {
      const ok = await MKS.ui.confirmModal({
        title: 'सभी सामान साफ़ करें?',
        message: 'क्या आप वाकई वर्तमान बिल के सभी जोड़े गए सामान और विवरण हटाना चाहते हैं?',
        confirmText: 'हाँ, साफ़ करें',
        danger: true
      });
      if (ok) {
        await MKS.store.resetDraft();
        render(container);
        MKS.ui.toast('सभी सामान साफ़ कर दिए गए।');
      }
    });

    container.querySelector('#bill-discount-input').addEventListener('input', (ev) => {
      draft.discount = Math.max(0, MKS.utils.parseNum(ev.target.value));
      syncDraftTotalsOnly(container);
    });

    container.querySelector('#bill-charges-input').addEventListener('input', (ev) => {
      draft.additionalCharges = Math.max(0, MKS.utils.parseNum(ev.target.value));
      syncDraftTotalsOnly(container);
    });

    const updateStatusPillsUI = () => {
      container.querySelectorAll('#payment-status-group .pill-choice').forEach((btn) => {
        const st = btn.getAttribute('data-status');
        btn.classList.remove('active-paid', 'active-partial', 'active-due');
        if (st === draft.paymentStatus) {
          btn.classList.add(st === 'पूरा भुगतान' ? 'active-paid' : st === 'आंशिक भुगतान' ? 'active-partial' : 'active-due');
        }
      });
    };

    container.querySelectorAll('#payment-status-group .pill-choice').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = btn.getAttribute('data-status');
        draft.paymentStatus = st;
        const t = getComputedTotals();
        if (st === 'पूरा भुगतान') {
          draft.receivedAmount = t.finalAmount;
        } else if (st === 'उधार') {
          draft.receivedAmount = 0;
        } else if (st === 'आंशिक भुगतान' && (draft.receivedAmount >= t.finalAmount || draft.receivedAmount < 0)) {
          draft.receivedAmount = 0;
        }
        const recvInp = container.querySelector('#bill-received-input');
        if (recvInp) recvInp.value = String(draft.receivedAmount);
        updateStatusPillsUI();
        syncDraftTotalsOnly(container);
      });
    });

    container.querySelectorAll('#payment-method-group .pill-choice').forEach((btn) => {
      btn.addEventListener('click', () => {
        draft.paymentMethod = btn.getAttribute('data-method');
        container.querySelectorAll('#payment-method-group .pill-choice').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        MKS.store.persistDraft();
      });
    });

    const recvInput = container.querySelector('#bill-received-input');
    recvInput.addEventListener('input', (ev) => {
      const val = Math.max(0, MKS.utils.parseNum(ev.target.value));
      draft.receivedAmount = val;
      const totalsNow = MKS.utils.calcBillTotals({
        items: draft.items,
        discount: draft.discount,
        additionalCharges: draft.additionalCharges,
        receivedAmount: val,
        paymentStatus: 'आंशिक भुगतान'
      });

      if (totalsNow.finalAmount > 0) {
        if (val >= totalsNow.finalAmount) {
          draft.paymentStatus = 'पूरा भुगतान';
          draft.receivedAmount = totalsNow.finalAmount;
        } else if (val === 0) {
          draft.paymentStatus = 'उधार';
        } else {
          draft.paymentStatus = 'आंशिक भुगतान';
        }
      } else {
        draft.paymentStatus = 'पूरा भुगतान';
        draft.receivedAmount = 0;
      }
      updateStatusPillsUI();
      syncDraftTotalsOnly(container);
    });

    container.querySelector('#bill-notes-input').addEventListener('input', (ev) => {
      draft.notes = ev.target.value;
      MKS.store.persistDraft();
    });

    const saveBtn = container.querySelector('#save-bill-btn');
    saveBtn.addEventListener('click', async () => {
      const validItems = draft.items.filter(
        (it) => String(it.name || '').trim() || MKS.utils.parseNum(it.price) > 0
      );
      if (validItems.length === 0) {
        MKS.ui.toast('कृपया कम से कम एक सामान जोड़ें।', 'error');
        const firstName = container.querySelector('#item-name-0');
        if (firstName) firstName.focus();
        return;
      }

      for (let i = 0; i < draft.items.length; i++) {
        const it = draft.items[i];
        const isBlank = !String(it.name || '').trim() && (it.price === '' || MKS.utils.parseNum(it.price) === 0);
        if (isBlank && draft.items.length > 1) continue;

        if (!String(it.name || '').trim()) {
          MKS.ui.toast(`सामान #${i + 1} का नाम दर्ज करें।`, 'error');
          const el = container.querySelector(`#item-name-${i}`);
          if (el) el.focus();
          return;
        }
        if (MKS.utils.parseNum(it.quantity) <= 0) {
          MKS.ui.toast(`"${it.name}" की मात्रा 0 से अधिक होनी चाहिए।`, 'error');
          const el = container.querySelector(`#item-qty-${i}`);
          if (el) el.focus();
          return;
        }
        if (it.price === '' || MKS.utils.parseNum(it.price) <= 0) {
          MKS.ui.toast(`"${it.name}" की प्रति इकाई दर दर्ज करें।`, 'error');
          const el = container.querySelector(`#item-price-${i}`);
          if (el) el.focus();
          return;
        }
      }

      const cleanItems = draft.items.filter((it) => String(it.name || '').trim() && MKS.utils.parseNum(it.quantity) > 0);
      const totals = MKS.utils.calcBillTotals({
        items: cleanItems,
        discount: draft.discount,
        additionalCharges: draft.additionalCharges,
        receivedAmount: draft.receivedAmount,
        paymentStatus: draft.paymentStatus
      });

      if (totals.discountExceedsTotal) {
        MKS.ui.toast('छूट की राशि कुल मूल्य और अतिरिक्त शुल्क से अधिक नहीं हो सकती।', 'error');
        return;
      }

      if (MKS.utils.parseNum(draft.receivedAmount) > totals.finalAmount && draft.paymentStatus === 'आंशिक भुगतान') {
        MKS.ui.toast('प्राप्त राशि अंतिम देय राशि से अधिक नहीं हो सकती।', 'error');
        return;
      }

      try {
        saveBtn.disabled = true;
        saveBtn.textContent = 'बिल सहेजा जा रहा है...';

        const savedBill = await MKS.db.saveBillAtomic(
          {
            customerId: draft.customerId,
            customerName: draft.customerName,
            customerPhone: draft.customerPhone,
            customerAddress: draft.customerAddress,
            saveCustomer: draft.saveCustomer,
            applyAdvance: draft.applyAdvance !== false,
            items: cleanItems,
            subtotal: totals.subtotal,
            discount: totals.discount,
            additionalCharges: totals.additionalCharges,
            finalAmount: totals.finalAmount,
            receivedAmount: totals.receivedAmount,
            dueAmount: totals.dueAmount,
            paymentStatus: draft.paymentStatus,
            paymentMethod: draft.paymentMethod,
            notes: draft.notes
          },
          { autoLearnProducts: MKS.store.state.preferences.autoLearnProducts }
        );

        await MKS.store.refreshAll();
        await MKS.store.resetDraft();
        render(container);
        MKS.ui.openBillPreviewModal(savedBill, { justCreated: true });
      } catch (err) {
        console.error(err);
        MKS.ui.toast('बिल सहेजने में त्रुटि हुई। कृपया पुनः प्रयास करें।', 'error');
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  MKS.views = MKS.views || {};
  MKS.views.billing = { render, stopClock };
})(window.MKS = window.MKS || {});
