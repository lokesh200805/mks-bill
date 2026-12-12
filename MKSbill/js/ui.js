/* ==========================================================
   js/ui.js — मोडल, टोस्ट, बिल प्रिव्यू, सीधे उधारी, भुगतान जमा, ग्राहक खाता और रिमाइंडर
   ========================================================== */
'use strict';

(function (MKS) {
  function toast(message, type = 'success', duration = 3400) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);

    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      el.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, duration);
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.classList.add('hidden');
    root.innerHTML = '';
    document.body.style.overflow = '';
  }

  function openModal({ title, bodyHtml, footerHtml = '', onMount }) {
    const root = document.getElementById('modal-root');
    if (!root) return;

    root.innerHTML = `
      <div class="modal-sheet" role="document">
        <div class="modal-header">
          <h3 class="modal-title">${MKS.utils.escapeHtml(title)}</h3>
          <button type="button" class="modal-close-btn" id="modal-x-close" aria-label="बंद करें">×</button>
        </div>
        <div class="modal-body" id="modal-body-content">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer" id="modal-footer-content">${footerHtml}</div>` : ''}
      </div>
    `;
    root.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    const closeBtn = root.querySelector('#modal-x-close');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    root.onclick = (e) => {
      if (e.target === root) closeModal();
    };

    if (typeof onMount === 'function') {
      onMount(root);
    }
  }

  function confirmModal({
    title = 'कृपया पुष्टि करें',
    message = '',
    confirmText = 'हाँ, पुष्टि करें',
    cancelText = 'रद्द करें',
    danger = false
  }) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        closeModal();
        resolve(val);
      };

      openModal({
        title,
        bodyHtml: `<p style="margin:0;font-size:0.98rem;line-height:1.6;">${MKS.utils.escapeHtml(message)}</p>`,
        footerHtml: `
          <button type="button" class="btn btn-outline" id="confirm-cancel-btn" style="flex:1;">${MKS.utils.escapeHtml(cancelText)}</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn" style="flex:1;">${MKS.utils.escapeHtml(confirmText)}</button>
        `,
        onMount: (root) => {
          root.querySelector('#confirm-cancel-btn').addEventListener('click', () => done(false));
          root.querySelector('#confirm-ok-btn').addEventListener('click', () => done(true));
          root.querySelector('#modal-x-close').addEventListener('click', () => done(false));
          root.onclick = (e) => {
            if (e.target === root) done(false);
          };
        }
      });
    });
  }

  async function handleDownloadPdf(bill, btnEl) {
    const shopInfo = MKS.store.state.shopInfo;
    const origHtml = btnEl ? btnEl.innerHTML : '';
    try {
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = 'PDF बन रहा है...';
      }
      const res = await MKS.pdf.downloadBillPdf(bill, shopInfo);
      toast(`PDF बिल डाउनलोड हो गया (${res.pageCount} पृष्ठ)`);
    } catch (err) {
      console.error(err);
      toast('PDF बनाने में त्रुटि हुई। कृपया पुनः प्रयास करें।', 'error');
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerHTML = origHtml;
      }
    }
  }

  function sendBillViaWhatsApp(bill) {
    const shopInfo = MKS.store.state.shopInfo;
    const msg = MKS.whatsapp.buildBillMessage(bill, shopInfo);
    MKS.whatsapp.openWhatsAppSendModal({
      title: `WhatsApp पर बिल भेजें — ${bill.billNumber}`,
      phone: bill.customerPhone || '',
      customerId: bill.customerId || '',
      message: msg,
      generatePdfFn: () => MKS.pdf.generateBillPdfBlob(bill, shopInfo)
    });
  }

  function sendLedgerViaWhatsApp(customer) {
    const shopInfo = MKS.store.state.shopInfo;
    const msg = MKS.whatsapp.buildLedgerStatementMessage(customer, shopInfo);
    MKS.whatsapp.openWhatsAppSendModal({
      title: `WhatsApp पर उधारी हिसाब भेजें — ${customer.name}`,
      phone: customer.phone || '',
      customerId: customer.id,
      message: msg,
      generatePdfFn: async () => {
        const rows = await MKS.db.getCustomerLedgerWithBalances(customer.id);
        return MKS.pdf.generateLedgerPdfBlob(customer, rows, shopInfo);
      }
    });
  }

  function printHtmlContent(html) {
    const printArea = document.getElementById('print-area');
    if (!printArea) return;
    printArea.innerHTML = html;
    setTimeout(() => {
      window.print();
    }, 120);
  }

  function printBill(bill) {
    printHtmlContent(MKS.pdf.buildInvoiceHtml(bill, MKS.store.state.shopInfo));
  }

  function openPaymentUpdateModal(bill, onUpdated) {
    if (bill.customerId) {
      const cust = MKS.store.state.customers.find((c) => c.id === bill.customerId);
      if (cust) {
        openPaymentCollectionModal(cust, onUpdated, bill);
        return;
      }
    }

    const e = MKS.utils.escapeHtml;
    openModal({
      title: `बकाया भुगतान दर्ज करें — ${bill.billNumber}`,
      bodyHtml: `
        <div class="card" style="margin-bottom:12px;">
          <div class="inv-sum-row"><span>अंतिम देय राशि:</span><strong>${e(MKS.utils.formatINR(bill.finalAmount, true))}</strong></div>
          <div class="inv-sum-row"><span>पहले प्राप्त राशि:</span><span>${e(MKS.utils.formatINR(bill.receivedAmount, true))}</span></div>
          <div class="inv-sum-row" style="color:var(--maroon-700);font-weight:800;"><span>वर्तमान बाकी राशि:</span><span>${e(MKS.utils.formatINR(bill.dueAmount, true))}</span></div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="upd-recv-input">कुल प्राप्त राशि (₹)</label>
            <input type="number" step="0.01" min="0" max="${bill.finalAmount}" inputmode="decimal" class="input" id="upd-recv-input" value="${bill.finalAmount}" />
          </div>
          <div class="field">
            <label class="field-label" for="upd-method-select">भुगतान का तरीका</label>
            <select class="select" id="upd-method-select">
              ${MKS.utils.PAYMENT_METHODS.map((m) => `<option value="${e(m)}" ${bill.paymentMethod === m ? 'selected' : ''}>${e(m)}</option>`).join('')}
            </select>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="upd-cancel" style="flex:1;">रद्द करें</button>
        <button type="button" class="btn btn-primary" id="upd-save" style="flex:1;">भुगतान सहेजें</button>
      `,
      onMount: (root) => {
        root.querySelector('#upd-cancel').addEventListener('click', closeModal);
        root.querySelector('#upd-save').addEventListener('click', async () => {
          const val = MKS.utils.parseNum(root.querySelector('#upd-recv-input').value);
          const method = root.querySelector('#upd-method-select').value;
          if (val < 0 || val > bill.finalAmount) {
            toast(`राशि ₹0 से ${MKS.utils.formatINR(bill.finalAmount, true)} के बीच होनी चाहिए।`, 'error');
            return;
          }
          try {
            const updated = await MKS.db.updateBillPayment(bill.id, val, method);
            await MKS.store.refreshAll();
            toast('भुगतान स्थिति सफलतापूर्वक अपडेट हुई!');
            if (typeof onUpdated === 'function') onUpdated(updated);
            else openBillPreviewModal(updated);
          } catch (err) {
            toast('भुगतान अपडेट करने में त्रुटि हुई।', 'error');
          }
        });
      }
    });
  }

  function openBillPreviewModal(bill, options = {}) {
    const e = MKS.utils.escapeHtml;
    const shopInfo = MKS.store.state.shopInfo;
    const banner = options.justCreated
      ? `<div style="background:var(--gold-100);color:var(--purple-900);border:1.5px solid var(--gold-500);padding:10px 12px;border-radius:10px;font-weight:800;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
           <span>बिल ${e(bill.billNumber)} सफलतापूर्वक बन गया!</span>
           <span class="badge ${MKS.utils.getStatusBadgeClass(bill.paymentStatus)}">${e(bill.paymentStatus)}</span>
         </div>`
      : '';

    openModal({
      title: `बिल विवरण — ${bill.billNumber}`,
      bodyHtml: `${banner}${MKS.pdf.buildInvoiceHtml(bill, shopInfo)}`,
      footerHtml: `
        <button type="button" class="btn btn-primary" id="prev-wa-send-btn" style="flex:1 1 100%;border:2px solid var(--gold-500);">
          WhatsApp पर बिल भेजें
        </button>
        <button type="button" class="btn btn-gold" id="prev-dl-pdf" style="flex:1;">
          PDF डाउनलोड करें
        </button>
        <button type="button" class="btn btn-outline" id="prev-print-btn" style="flex:1;">प्रिंट करें</button>
        ${bill.dueAmount > 0 ? `<button type="button" class="btn btn-soft-gold" id="prev-pay-btn" style="flex:1 1 100%;">बकाया जमा करें (${e(MKS.utils.formatINR(bill.dueAmount, true))})</button>` : ''}
        ${options.justCreated ? `<button type="button" class="btn btn-soft" id="prev-new-bill-btn" style="flex:1 1 100%;">+ अगला नया बिल बनाएँ</button>` : ''}
      `,
      onMount: (root) => {
        const waBtn = root.querySelector('#prev-wa-send-btn');
        const dlBtn = root.querySelector('#prev-dl-pdf');
        const printBtn = root.querySelector('#prev-print-btn');
        const payBtn = root.querySelector('#prev-pay-btn');
        const newBillBtn = root.querySelector('#prev-new-bill-btn');

        waBtn.addEventListener('click', () => sendBillViaWhatsApp(bill));
        dlBtn.addEventListener('click', () => handleDownloadPdf(bill, dlBtn));
        printBtn.addEventListener('click', () => printBill(bill));
        if (payBtn) {
          payBtn.addEventListener('click', () => openPaymentUpdateModal(bill));
        }
        if (newBillBtn) {
          newBillBtn.addEventListener('click', async () => {
            newBillBtn.disabled = true;
            await MKS.store.resetDraft();
            closeModal();
            MKS.app.navigate('billing');
          });
        }
      }
    });
  }

  // ==================== सीधे उधारी जोड़ें (बिना बिल बनाए) ====================
  function openDirectUdharModal(preselectedCustomer = null, onDone = null) {
    const e = MKS.utils.escapeHtml;
    const customers = MKS.store.state.customers;
    const todayKey = MKS.utils.getLocalDateKey();
    const requestNonce = MKS.utils.generateId('req');
    let mode = preselectedCustomer ? 'existing' : (customers.length ? 'existing' : 'new');

    openModal({
      title: 'सीधे उधारी जोड़ें (बिना बिल बनाए)',
      bodyHtml: `
        <div class="pill-group" style="grid-template-columns:1fr 1fr;margin-bottom:12px;" id="du-mode-group">
          <button type="button" class="pill-choice ${mode === 'existing' ? 'active' : ''}" data-mode="existing">पहले से मौजूद ग्राहक चुनें</button>
          <button type="button" class="pill-choice ${mode === 'new' ? 'active' : ''}" data-mode="new">नया ग्राहक जोड़ें</button>
        </div>

        <div id="du-existing-box" class="${mode === 'existing' ? '' : 'hidden'}" style="margin-bottom:10px;">
          <div class="field">
            <label class="field-label" for="du-cust-select">ग्राहक चुनें *</label>
            <select id="du-cust-select" class="select">
              <option value="">-- ग्राहक चुनें --</option>
              ${customers
                .map(
                  (c) =>
                    `<option value="${e(c.id)}" ${preselectedCustomer && preselectedCustomer.id === c.id ? 'selected' : ''}>
                      ${e(c.name)} ${c.phone ? `(${e(c.phone)})` : ''} — बकाया ${e(MKS.utils.formatINR(c.currentBalance !== undefined ? c.currentBalance : c.totalDue || 0))}
                    </option>`
                )
                .join('')}
            </select>
          </div>
        </div>

        <div class="form-grid">
          <div class="form-grid form-grid-2">
            <div class="field">
              <label class="field-label" for="du-name">ग्राहक का नाम *</label>
              <input type="text" id="du-name" class="input" placeholder="उदा. रामलाल" value="${e(preselectedCustomer ? preselectedCustomer.name : '')}" />
            </div>
            <div class="field">
              <label class="field-label" for="du-phone">ग्राहक का मोबाइल नंबर</label>
              <input type="tel" id="du-phone" class="input" inputmode="tel" maxlength="15" placeholder="10 अंकों का नंबर" value="${e(preselectedCustomer ? preselectedCustomer.phone : '')}" />
            </div>
          </div>

          <div class="form-grid form-grid-2">
            <div class="field">
              <label class="field-label" for="du-amount">उधारी की राशि (₹) *</label>
              <input type="number" step="0.01" min="0.01" inputmode="decimal" id="du-amount" class="input" placeholder="500" />
            </div>
            <div class="field">
              <label class="field-label" for="du-date">उधारी जोड़ने की तारीख़</label>
              <input type="date" id="du-date" class="input" value="${e(todayKey)}" />
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="du-desc">उधारी का विवरण / कारण *</label>
            <input type="text" id="du-desc" class="input" value="किराना सामान की उधारी" placeholder="उदा. किराना सामान की उधारी" />
            <div class="qty-presets" style="margin-top:5px;">
              <button type="button" class="qty-preset-btn du-desc-chip" data-val="किराना सामान की उधारी">किराना सामान की उधारी</button>
              <button type="button" class="qty-preset-btn du-desc-chip" data-val="सीधे उधारी">सीधे उधारी</button>
              <button type="button" class="qty-preset-btn du-desc-chip" data-val="नकद उधार">नकद उधार</button>
              <button type="button" class="qty-preset-btn du-desc-chip" data-val="पुराना बकाया">पुराना बकाया</button>
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="du-notes">टिप्पणी (वैकल्पिक)</label>
            <input type="text" id="du-notes" class="input" placeholder="अतिरिक्त जानकारी यदि हो..." />
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="du-cancel" style="flex:1;">रद्द करें</button>
        <button type="button" class="btn btn-primary" id="du-submit" style="flex:1.5;border:2px solid var(--gold-500);">उधारी खाते में जोड़ें</button>
      `,
      onMount: (root) => {
        const custSel = root.querySelector('#du-cust-select');
        const nameInp = root.querySelector('#du-name');
        const phoneInp = root.querySelector('#du-phone');
        const existingBox = root.querySelector('#du-existing-box');

        root.querySelectorAll('#du-mode-group .pill-choice').forEach((btn) => {
          btn.addEventListener('click', () => {
            mode = btn.getAttribute('data-mode');
            root.querySelectorAll('#du-mode-group .pill-choice').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            existingBox.classList.toggle('hidden', mode !== 'existing');
            if (mode === 'new') {
              custSel.value = '';
              nameInp.value = '';
              phoneInp.value = '';
              nameInp.focus();
            }
          });
        });

        custSel.addEventListener('change', () => {
          const c = customers.find((x) => x.id === custSel.value);
          if (c) {
            nameInp.value = c.name;
            phoneInp.value = c.phone || '';
          }
        });

        root.querySelectorAll('.du-desc-chip').forEach((chip) => {
          chip.addEventListener('click', () => {
            root.querySelector('#du-desc').value = chip.getAttribute('data-val');
          });
        });

        root.querySelector('#du-cancel').addEventListener('click', closeModal);

        const submitBtn = root.querySelector('#du-submit');
        submitBtn.addEventListener('click', async () => {
          const selectedId = mode === 'existing' ? custSel.value : '';
          const cname = nameInp.value.trim();
          const cphone = phoneInp.value.trim();
          const amount = MKS.utils.parseNum(root.querySelector('#du-amount').value);
          const dateKey = root.querySelector('#du-date').value || todayKey;
          const description = root.querySelector('#du-desc').value.trim();
          const notes = root.querySelector('#du-notes').value.trim();

          if (!selectedId && !cname) {
            toast('कृपया ग्राहक चुनें या नया नाम दर्ज करें।', 'error');
            return;
          }
          if (amount <= 0) {
            toast('कृपया ₹0 से अधिक उधारी राशि दर्ज करें।', 'error');
            root.querySelector('#du-amount').focus();
            return;
          }
          if (!description) {
            toast('कृपया उधारी का विवरण दर्ज करें।', 'error');
            return;
          }

          try {
            submitBtn.disabled = true;
            submitBtn.textContent = 'जोड़ा जा रहा है...';
            const res = await MKS.db.addDirectUdharAtomic({
              customerId: selectedId,
              customerName: cname,
              customerPhone: cphone,
              amount,
              dateKey,
              description,
              notes,
              clientRequestId: requestNonce
            });
            await MKS.store.refreshAll();
            if (MKS.store.state.route === 'dashboard' || MKS.store.state.route === 'customers') {
              MKS.app.navigate(MKS.store.state.route);
            }
            if (typeof onDone === 'function') onDone(res);

            const amtDisp = MKS.utils.formatINR(amount);
            toast(`ग्राहक के उधारी खाते में ${amtDisp} सफलतापूर्वक जोड़ दिए गए हैं।`);
            openDirectUdharConfirmationModal(res.customer, res.transaction);
          } catch (err) {
            toast(err.message || 'उधारी जोड़ने में त्रुटि हुई।', 'error');
            submitBtn.disabled = false;
            submitBtn.textContent = 'उधारी खाते में जोड़ें';
          }
        });
      }
    });
  }

  function openDirectUdharConfirmationModal(customer, txn) {
    const e = MKS.utils.escapeHtml;
    const shopInfo = MKS.store.state.shopInfo;
    const msg = MKS.whatsapp.buildDirectUdharMessage(customer, txn, shopInfo);

    openModal({
      title: `उधारी दर्ज सफल — ${txn.refNumber}`,
      bodyHtml: `
        <div style="background:var(--gold-100);border:1.5px solid var(--gold-500);color:var(--purple-900);padding:12px;border-radius:12px;font-weight:800;margin-bottom:12px;">
          ग्राहक के उधारी खाते में ${e(MKS.utils.formatINR(txn.creditAmount))} सफलतापूर्वक जोड़ दिए गए हैं।
        </div>
        <div class="card" style="margin-bottom:0;">
          <div class="inv-sum-row"><span>संदर्भ संख्या:</span><strong>${e(txn.refNumber)}</strong></div>
          <div class="inv-sum-row"><span>ग्राहक का नाम:</span><strong>${e(customer.name)}</strong></div>
          <div class="inv-sum-row"><span>विवरण:</span><span>${e(txn.description)}</span></div>
          <div class="inv-sum-row"><span>जोड़ी गई उधारी:</span><strong style="color:var(--maroon-700);">${e(MKS.utils.formatINR(txn.creditAmount, true))}</strong></div>
          <div class="inv-sum-row final" style="margin-top:6px;">
            <span>वर्तमान कुल बकाया:</span>
            <span style="color:var(--maroon-700);">${e(MKS.utils.formatINR(customer.currentBalance, true))}</span>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-primary" id="du-conf-wa" style="flex:1 1 100%;">WhatsApp पर उधारी रसीद भेजें</button>
        <button type="button" class="btn btn-gold" id="du-conf-ledger" style="flex:1;">ग्राहक खाता देखें</button>
        <button type="button" class="btn btn-outline" id="du-conf-close" style="flex:1;">बंद करें</button>
      `,
      onMount: (root) => {
        root.querySelector('#du-conf-wa').addEventListener('click', () => {
          MKS.whatsapp.openWhatsAppSendModal({
            title: `WhatsApp उधारी रसीद — ${customer.name}`,
            phone: customer.phone || '',
            customerId: customer.id,
            message: msg
          });
        });
        root.querySelector('#du-conf-ledger').addEventListener('click', () => {
          openCustomerLedgerModal(customer);
        });
        root.querySelector('#du-conf-close').addEventListener('click', closeModal);
      }
    });
  }

  // ==================== भुगतान जमा करें + भुगतान रसीद ====================
  function openPaymentCollectionModal(preselectedCustomer = null, onDone = null, linkedBill = null) {
    const e = MKS.utils.escapeHtml;
    const customers = MKS.store.state.customers;
    const todayKey = MKS.utils.getLocalDateKey();
    const requestNonce = MKS.utils.generateId('payreq');

    const getTargetCustomer = (cid) => customers.find((c) => c.id === cid) || preselectedCustomer;
    let activeCust = preselectedCustomer || customers.find((c) => (c.currentBalance || c.totalDue || 0) > 0) || customers[0] || null;
    const initBal = activeCust ? MKS.utils.round2(activeCust.currentBalance !== undefined ? activeCust.currentBalance : activeCust.totalDue || 0) : 0;

    openModal({
      title: 'भुगतान जमा करें',
      bodyHtml: `
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="pc-cust-select">ग्राहक का नाम *</label>
            <select id="pc-cust-select" class="select">
              <option value="">-- ग्राहक चुनें --</option>
              ${customers
                .map((c) => {
                  const bal = MKS.utils.round2(c.currentBalance !== undefined ? c.currentBalance : c.totalDue || 0);
                  return `<option value="${e(c.id)}" ${activeCust && activeCust.id === c.id ? 'selected' : ''}>
                    ${e(c.name)} ${c.phone ? `(${e(c.phone)})` : ''} — बकाया ${e(MKS.utils.formatINR(bal, true))}
                  </option>`;
                })
                .join('')}
            </select>
          </div>

          <div class="card" style="margin-bottom:0;padding:11px 13px;">
            <div class="inv-sum-row"><span>ग्राहक:</span><strong id="pc-cust-name-lbl">${e(activeCust ? activeCust.name : '—')}</strong></div>
            <div class="inv-sum-row" style="margin-top:4px;">
              <span>वर्तमान बकाया:</span>
              <strong id="pc-cur-bal-lbl" style="color:var(--maroon-700);font-size:1.08rem;">${e(MKS.utils.formatINR(initBal, true))}</strong>
            </div>
          </div>

          <div class="form-grid form-grid-2">
            <div class="field">
              <label class="field-label" for="pc-amount">जमा की जाने वाली राशि (₹) *</label>
              <input type="number" step="0.01" min="0.01" inputmode="decimal" id="pc-amount" class="input" value="${initBal > 0 ? initBal : ''}" placeholder="0.00" />
              <div class="qty-presets" style="margin-top:4px;">
                <button type="button" class="qty-preset-btn" id="pc-fill-full">पूरा बकाया भरें</button>
              </div>
            </div>
            <div class="field">
              <label class="field-label" for="pc-date">भुगतान की तारीख़</label>
              <input type="date" id="pc-date" class="input" value="${e(todayKey)}" />
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="pc-method">भुगतान का माध्यम</label>
            <select id="pc-method" class="select">
              ${MKS.utils.LEDGER_PAYMENT_METHODS.map((m) => `<option value="${e(m)}">${e(m)}</option>`).join('')}
            </select>
          </div>

          <div id="pc-advance-wrap" class="hidden" style="background:var(--gold-100);border:1.5px solid var(--gold-500);padding:10px;border-radius:10px;">
            <label style="display:flex;align-items:flex-start;gap:8px;font-size:0.85rem;font-weight:700;cursor:pointer;">
              <input type="checkbox" id="pc-allow-advance" style="width:20px;height:20px;margin-top:2px;" />
              <span>जमा राशि वर्तमान बकाया से अधिक है। क्या आप अतिरिक्त राशि को <strong>अग्रिम भुगतान (Advance)</strong> के रूप में सहेजना चाहते हैं?</span>
            </label>
          </div>

          <div class="field">
            <label class="field-label" for="pc-notes">टिप्पणी (वैकल्पिक)</label>
            <input type="text" id="pc-notes" class="input" placeholder="उदा. UPI संदर्भ / नकद प्राप्त" value="${linkedBill ? e(`बिल ${linkedBill.billNumber} हेतु`) : ''}" />
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="pc-cancel" style="flex:1;">रद्द करें</button>
        <button type="button" class="btn btn-primary" id="pc-submit" style="flex:1.5;border:2px solid var(--gold-500);">भुगतान जमा करें</button>
      `,
      onMount: (root) => {
        const custSel = root.querySelector('#pc-cust-select');
        const amtInp = root.querySelector('#pc-amount');
        const advWrap = root.querySelector('#pc-advance-wrap');
        const advChk = root.querySelector('#pc-allow-advance');

        const syncCustUi = () => {
          activeCust = getTargetCustomer(custSel.value);
          const bal = activeCust ? MKS.utils.round2(activeCust.currentBalance !== undefined ? activeCust.currentBalance : activeCust.totalDue || 0) : 0;
          root.querySelector('#pc-cust-name-lbl').textContent = activeCust ? activeCust.name : '—';
          root.querySelector('#pc-cur-bal-lbl').textContent = MKS.utils.formatINR(bal, true);
          return bal;
        };

        const checkOverpay = () => {
          const bal = activeCust ? MKS.utils.round2(activeCust.currentBalance !== undefined ? activeCust.currentBalance : activeCust.totalDue || 0) : 0;
          const entered = MKS.utils.parseNum(amtInp.value);
          const over = MKS.utils.toPaise(entered) > MKS.utils.toPaise(bal);
          advWrap.classList.toggle('hidden', !over);
        };

        custSel.addEventListener('change', () => {
          const bal = syncCustUi();
          amtInp.value = bal > 0 ? String(bal) : '';
          advChk.checked = false;
          checkOverpay();
        });

        amtInp.addEventListener('input', checkOverpay);
        checkOverpay();

        root.querySelector('#pc-fill-full').addEventListener('click', () => {
          const bal = syncCustUi();
          amtInp.value = String(bal);
          checkOverpay();
        });

        root.querySelector('#pc-cancel').addEventListener('click', closeModal);

        const submitBtn = root.querySelector('#pc-submit');
        submitBtn.addEventListener('click', async () => {
          if (!activeCust || !custSel.value) {
            toast('कृपया पहले ग्राहक चुनें।', 'error');
            return;
          }
          const bal = MKS.utils.round2(activeCust.currentBalance !== undefined ? activeCust.currentBalance : activeCust.totalDue || 0);
          const amount = MKS.utils.parseNum(amtInp.value);
          const method = root.querySelector('#pc-method').value;
          const dateKey = root.querySelector('#pc-date').value || todayKey;
          const notes = root.querySelector('#pc-notes').value.trim();

          if (amount <= 0) {
            toast('कृपया ₹0 से अधिक जमा राशि दर्ज करें।', 'error');
            return;
          }

          if (MKS.utils.toPaise(amount) > MKS.utils.toPaise(bal) && !advChk.checked) {
            advWrap.classList.remove('hidden');
            toast('राशि बकाया से अधिक है — अग्रिम भुगतान विकल्प चुनें या राशि सुधारें।', 'warning');
            return;
          }

          try {
            submitBtn.disabled = true;
            submitBtn.textContent = 'भुगतान सहेजा जा रहा है...';
            const res = await MKS.db.collectPaymentAtomic({
              customerId: activeCust.id,
              amount,
              paymentMethod: method,
              dateKey,
              notes,
              allowAdvance: advChk.checked,
              billId: linkedBill ? linkedBill.id : '',
              billNumber: linkedBill ? linkedBill.billNumber : '',
              clientRequestId: requestNonce
            });
            await MKS.store.refreshAll();
            if (MKS.store.state.route === 'dashboard' || MKS.store.state.route === 'customers' || MKS.store.state.route === 'history') {
              MKS.app.navigate(MKS.store.state.route);
            }
            if (typeof onDone === 'function') onDone(res);
            toast(
              res.newBalance === 0
                ? 'पूरा भुगतान हो गया! रसीद तैयार है।'
                : `${MKS.utils.formatINR(amount)} भुगतान सफलतापूर्वक जमा हुआ।`
            );
            openPaymentReceiptModal(res.customer, res.transaction, {
              previousBalance: res.previousBalance,
              newBalance: res.newBalance,
              newAdvance: res.newAdvance
            });
          } catch (err) {
            toast(err.message || 'भुगतान जमा करने में त्रुटि हुई।', 'error');
            submitBtn.disabled = false;
            submitBtn.textContent = 'भुगतान जमा करें';
          }
        });
      }
    });
  }

  function openPaymentReceiptModal(customer, txn, meta) {
    const shopInfo = MKS.store.state.shopInfo;
    const html = MKS.pdf.buildPaymentReceiptHtml(customer, txn, meta, shopInfo);

    openModal({
      title: `भुगतान रसीद — ${txn.refNumber}`,
      bodyHtml: html,
      footerHtml: `
        <button type="button" class="btn btn-primary" id="pr-wa-btn" style="flex:1 1 100%;border:2px solid var(--gold-500);">WhatsApp पर रसीद भेजें</button>
        <button type="button" class="btn btn-gold" id="pr-pdf-btn" style="flex:1;">PDF डाउनलोड करें</button>
        <button type="button" class="btn btn-outline" id="pr-print-btn" style="flex:1;">प्रिंट करें</button>
        <button type="button" class="btn btn-soft" id="pr-ledger-btn" style="flex:1 1 100%;">ग्राहक उधारी खाता देखें</button>
      `,
      onMount: (root) => {
        root.querySelector('#pr-wa-btn').addEventListener('click', () => {
          const msg = MKS.whatsapp.buildPaymentReceiptMessage(customer, txn, meta, shopInfo);
          MKS.whatsapp.openWhatsAppSendModal({
            title: `WhatsApp भुगतान रसीद — ${customer.name}`,
            phone: customer.phone || '',
            customerId: customer.id,
            message: msg,
            generatePdfFn: () => MKS.pdf.generatePaymentReceiptPdfBlob(customer, txn, meta, shopInfo)
          });
        });

        const pdfBtn = root.querySelector('#pr-pdf-btn');
        pdfBtn.addEventListener('click', async () => {
          try {
            pdfBtn.disabled = true;
            pdfBtn.textContent = 'PDF बन रहा है...';
            const res = await MKS.pdf.generatePaymentReceiptPdfBlob(customer, txn, meta, shopInfo);
            MKS.pdf.triggerBlobDownload(res.blob, res.filename);
            toast('भुगतान रसीद PDF डाउनलोड हो गया!');
          } finally {
            pdfBtn.disabled = false;
            pdfBtn.textContent = 'PDF डाउनलोड करें';
          }
        });

        root.querySelector('#pr-print-btn').addEventListener('click', () => printHtmlContent(html));
        root.querySelector('#pr-ledger-btn').addEventListener('click', () => openCustomerLedgerModal(customer));
      }
    });
  }

  // ==================== भुगतान रिमाइंडर ====================
  function openPaymentReminderModal(customer) {
    const shopInfo = MKS.store.state.shopInfo;
    const templates = MKS.whatsapp.buildReminderTemplates(customer, shopInfo);
    const dueAmt = MKS.utils.round2(customer.currentBalance !== undefined ? customer.currentBalance : customer.totalDue || 0);

    if (dueAmt <= 0) {
      toast(`${customer.name} पर कोई बकाया राशि शेष नहीं है।`, 'warning');
      return;
    }

    const e = MKS.utils.escapeHtml;
    openModal({
      title: `भुगतान रिमाइंडर भेजें — ${customer.name}`,
      bodyHtml: `
        <div style="background:var(--maroon-100);color:var(--maroon-800);padding:9px 12px;border-radius:10px;font-weight:700;margin-bottom:10px;">
          वर्तमान बकाया राशि: ${e(MKS.utils.formatINR(dueAmt, true))}
        </div>

        <div class="field" style="margin-bottom:10px;">
          <span class="field-label">रिमाइंडर संदेश प्रकार चुनें</span>
          <div class="pill-group" style="grid-template-columns:1fr 1fr;" id="rem-tpl-group">
            <button type="button" class="pill-choice active" data-tpl="friendly">मित्रवत रिमाइंडर</button>
            <button type="button" class="pill-choice" data-tpl="polite">विनम्र रिमाइंडर</button>
          </div>
        </div>

        <div class="field" style="margin-bottom:10px;">
          <label class="field-label" for="rem-phone">ग्राहक का मोबाइल नंबर</label>
          <input type="tel" id="rem-phone" class="input" inputmode="tel" maxlength="15" value="${e(customer.phone || '')}" placeholder="10 अंकों का मोबाइल नंबर" />
        </div>

        <div class="field" style="margin-bottom:10px;">
          <label class="field-label" for="rem-msg">संदेश (आप भेजने से पहले बदल सकते हैं)</label>
          <textarea id="rem-msg" class="textarea" rows="6">${e(templates.friendly)}</textarea>
        </div>

        <label style="display:flex;align-items:flex-start;gap:8px;font-size:0.85rem;font-weight:700;color:var(--purple-700);cursor:pointer;">
          <input type="checkbox" id="rem-consent-chk" style="width:20px;height:20px;margin-top:2px;" />
          <span>मैं ग्राहक की सहमति से यह भुगतान रिमाइंडर WhatsApp पर भेजने की पुष्टि करता हूँ।</span>
        </label>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="rem-cancel" style="flex:1;">रद्द करें</button>
        <button type="button" class="btn btn-primary" id="rem-send" style="flex:1.5;border:2px solid var(--gold-500);">WhatsApp रिमाइंडर भेजें</button>
      `,
      onMount: (root) => {
        const msgBox = root.querySelector('#rem-msg');
        const phoneInp = root.querySelector('#rem-phone');
        const consentChk = root.querySelector('#rem-consent-chk');

        root.querySelectorAll('#rem-tpl-group .pill-choice').forEach((btn) => {
          btn.addEventListener('click', () => {
            root.querySelectorAll('#rem-tpl-group .pill-choice').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            msgBox.value = btn.getAttribute('data-tpl') === 'polite' ? templates.polite : templates.friendly;
          });
        });

        root.querySelector('#rem-cancel').addEventListener('click', closeModal);
        root.querySelector('#rem-send').addEventListener('click', async () => {
          const norm = MKS.utils.normalizeIndianPhone(phoneInp.value);
          if (!norm.valid) {
            toast('कृपया वैध 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।', 'error');
            phoneInp.focus();
            return;
          }
          if (!consentChk.checked) {
            toast('कृपया रिमाइंडर भेजने की सहमति/पुष्टि चेकबॉक्स चुनें।', 'error');
            return;
          }
          if (customer.phone !== norm.tenDigit) {
            await MKS.db.saveCustomer({ id: customer.id, name: customer.name, phone: norm.tenDigit, address: customer.address });
            await MKS.store.refreshAll();
          }
          window.open(MKS.whatsapp.buildWaUrl(norm.tenDigit, msgBox.value), '_blank', 'noopener,noreferrer');
          toast('WhatsApp भुगतान रिमाइंडर खोला गया!');
        });
      }
    });
  }

  // ==================== लेनदेन सुधार (ऑडिट ट्रेल) ====================
  function openAdjustmentModal(customer, txn, onDone) {
    const e = MKS.utils.escapeHtml;
    openModal({
      title: `लेनदेन सुधार / समायोजन — ${txn.refNumber}`,
      bodyHtml: `
        <div class="card" style="margin-bottom:10px;">
          <div style="font-weight:700;">मूल प्रविष्टि: ${e(txn.description)}</div>
          <div style="font-size:0.84rem;color:var(--text-secondary);margin-top:4px;">
            उधारी: ${e(MKS.utils.formatINR(txn.creditAmount, true))} • जमा: ${e(MKS.utils.formatINR(txn.paidAmount, true))}
          </div>
          <div style="font-size:0.78rem;color:var(--maroon-700);margin-top:4px;">
            सुरक्षा नियम: पुराना रिकॉर्ड कभी हटाया नहीं जाता — सुधार हेतु एक नई ऑडिट प्रविष्टि जोड़ी जाएगी।
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="adj-type">सुधार का प्रकार</label>
            <select id="adj-type" class="select">
              <option value="reduce_credit">उधारी कम करें (गलत उधारी घटाएँ)</option>
              <option value="add_credit">उधारी बढ़ाएँ</option>
              <option value="reduce_paid">जमा राशि कम करें</option>
              <option value="add_paid">जमा राशि बढ़ाएँ</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="adj-amount">सुधार राशि (₹) *</label>
            <input type="number" step="0.01" min="0.01" inputmode="decimal" id="adj-amount" class="input" placeholder="0.00" />
          </div>
          <div class="field">
            <label class="field-label" for="adj-reason">सुधार का कारण (अनिवार्य) *</label>
            <input type="text" id="adj-reason" class="input" placeholder="उदा. मात्रा गलती से अधिक दर्ज हुई थी" />
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="adj-cancel" style="flex:1;">रद्द करें</button>
        <button type="button" class="btn btn-maroon" id="adj-save" style="flex:1;">सुधार सहेजें</button>
      `,
      onMount: (root) => {
        root.querySelector('#adj-cancel').addEventListener('click', () => openCustomerLedgerModal(customer));
        root.querySelector('#adj-save').addEventListener('click', async () => {
          const adjType = root.querySelector('#adj-type').value;
          const amt = MKS.utils.parseNum(root.querySelector('#adj-amount').value);
          const reason = root.querySelector('#adj-reason').value.trim();
          if (amt <= 0) {
            toast('कृपया सही सुधार राशि दर्ज करें।', 'error');
            return;
          }
          if (!reason) {
            toast('सुधार का कारण लिखना अनिवार्य है।', 'error');
            return;
          }

          let creditDelta = 0;
          let paidDelta = 0;
          if (adjType === 'reduce_credit') creditDelta = -amt;
          else if (adjType === 'add_credit') creditDelta = amt;
          else if (adjType === 'reduce_paid') paidDelta = -amt;
          else if (adjType === 'add_paid') paidDelta = amt;

          const res = await MKS.db.addAdjustmentAtomic({
            customerId: customer.id,
            creditDelta,
            paidDelta,
            reason,
            auditOfTxnId: txn.id,
            auditOfTxnRef: txn.refNumber
          });
          await MKS.store.refreshAll();
          if (typeof onDone === 'function') onDone(res);
          toast('लेनदेन सुधार ऑडिट ट्रेल सहित सहेजा गया।');
          openCustomerLedgerModal(res.customer);
        });
      }
    });
  }

  // ==================== ग्राहक उधारी खाता (Digital Ledger) ====================
  async function openCustomerLedgerModal(customerInput, onChanged = null) {
    const freshCust = MKS.store.state.customers.find((c) => c.id === customerInput.id) || customerInput;
    const ledgerRows = await MKS.db.getCustomerLedgerWithBalances(freshCust.id);
    const e = MKS.utils.escapeHtml;
    const shopInfo = MKS.store.state.shopInfo;
    const bal = MKS.utils.round2(freshCust.currentBalance !== undefined ? freshCust.currentBalance : freshCust.totalDue || 0);
    const advBal = MKS.utils.round2(freshCust.advanceBalance || 0);

    const rowsHtml = ledgerRows.length
      ? ledgerRows
          .map((r) => {
            const runBal = MKS.utils.round2(r.runningBalance || 0);
            const typeLabel =
              r.type === MKS.utils.TXN_TYPES.BILL_CREDIT
                ? 'बिल से उधारी'
                : r.type === MKS.utils.TXN_TYPES.DIRECT_CREDIT
                ? 'सीधे उधारी'
                : r.type === MKS.utils.TXN_TYPES.PAYMENT
                ? 'भुगतान जमा'
                : 'सुधार';
            return `
              <tr>
                <td class="inv-center">${e(MKS.utils.formatDateShort(r.dateKey || r.createdAt))}</td>
                <td>
                  <div style="font-weight:700;">${e(r.description)}</div>
                  <div style="font-size:0.72rem;color:var(--text-muted);">${e(r.refNumber)} • ${e(typeLabel)}${r.notes ? ` • ${e(r.notes)}` : ''}</div>
                </td>
                <td class="inv-num" style="color:${r.creditAmount > 0 ? '#963d49' : '#7a6d7e'};">${e(MKS.utils.formatINR(r.creditAmount || 0, true))}</td>
                <td class="inv-num" style="color:${r.paidAmount > 0 ? '#702477' : '#7a6d7e'};">${e(MKS.utils.formatINR(r.paidAmount || 0, true))}</td>
                <td class="inv-num" style="font-weight:800;color:${runBal > 0 ? '#963d49' : '#702477'};">
                  ${runBal < 0 ? `अग्रिम ${e(MKS.utils.formatINR(Math.abs(runBal), true))}` : e(MKS.utils.formatINR(runBal, true))}
                </td>
                <td class="inv-center">
                  <button type="button" class="btn btn-sm btn-outline txn-adj-btn" data-tid="${e(r.id)}" style="min-height:28px;padding:2px 7px;font-size:0.72rem;">सुधार</button>
                </td>
              </tr>`;
          })
          .join('')
      : `<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--text-muted);">अभी इस ग्राहक के खाते में कोई लेनदेन नहीं है।</td></tr>`;

    openModal({
      title: `ग्राहक उधारी खाता — ${freshCust.name}`,
      bodyHtml: `
        <div class="card" style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
            <div>
              <div style="font-weight:800;font-size:1.08rem;color:var(--purple-700);">${e(freshCust.name)}</div>
              <div style="font-size:0.84rem;color:var(--text-secondary);">
                ${freshCust.phone ? `मोबाइल: ${e(freshCust.phone)}` : 'मोबाइल दर्ज नहीं'}
                ${freshCust.address ? ` • पता: ${e(freshCust.address)}` : ''}
              </div>
              ${freshCust.lastPurchaseDate ? `<div style="font-size:0.78rem;color:var(--text-muted);">पिछली खरीदारी: ${e(MKS.utils.formatDateShort(freshCust.lastPurchaseDate))}</div>` : ''}
            </div>
            <div>
              ${bal > 0
                ? `<span class="badge badge-due">बकाया: ${e(MKS.utils.formatINR(bal, true))}</span>`
                : `<span class="badge badge-paid">पूरा भुगतान हो गया</span>`}
              ${advBal > 0 ? `<div style="margin-top:4px;"><span class="badge badge-partial">अग्रिम जमा: ${e(MKS.utils.formatINR(advBal, true))}</span></div>` : ''}
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:10px;">
            <div style="background:var(--bg-card-white);padding:8px;border-radius:8px;border:1px solid var(--border-color);">
              <div style="font-size:0.72rem;color:var(--text-muted);">कुल उधारी</div>
              <div style="font-weight:800;color:var(--maroon-700);font-size:0.94rem;">${e(MKS.utils.formatINR(freshCust.totalCredit || 0, true))}</div>
            </div>
            <div style="background:var(--bg-card-white);padding:8px;border-radius:8px;border:1px solid var(--border-color);">
              <div style="font-size:0.72rem;color:var(--text-muted);">कुल जमा राशि</div>
              <div style="font-weight:800;color:var(--purple-700);font-size:0.94rem;">${e(MKS.utils.formatINR(freshCust.totalPaid || 0, true))}</div>
            </div>
            <div style="background:var(--bg-card-white);padding:8px;border-radius:8px;border:1px solid var(--border-color);">
              <div style="font-size:0.72rem;color:var(--text-muted);">वर्तमान बकाया</div>
              <div style="font-weight:800;color:${bal > 0 ? 'var(--maroon-700)' : 'var(--purple-700)'};font-size:0.94rem;">${e(MKS.utils.formatINR(bal, true))}</div>
            </div>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:7px;margin-bottom:12px;">
          <button type="button" class="btn btn-sm btn-primary" id="ld-collect-pay-btn">भुगतान जमा करें</button>
          <button type="button" class="btn btn-sm btn-gold" id="ld-add-udhar-btn">+ सीधे उधारी जोड़ें</button>
          <button type="button" class="btn btn-sm btn-soft" id="ld-wa-share-btn">WhatsApp पर उधारी हिसाब भेजें</button>
          <button type="button" class="btn btn-sm btn-outline" id="ld-pdf-dl-btn">हिसाब PDF डाउनलोड करें</button>
          ${bal > 0 ? `<button type="button" class="btn btn-sm btn-danger-soft" id="ld-reminder-btn">भुगतान रिमाइंडर भेजें</button>` : ''}
        </div>

        <h4 style="margin:6px 0 8px;color:var(--purple-700);">लेनदेन इतिहास (${ledgerRows.length})</h4>
        <div class="inv-table-scroll">
          <table class="inv-ref-table" style="font-size:0.8rem;">
            <thead>
              <tr>
                <th class="inv-center">तारीख़</th>
                <th>विवरण</th>
                <th class="inv-num">उधारी</th>
                <th class="inv-num">जमा</th>
                <th class="inv-num">शेष</th>
                <th class="inv-center">क्रिया</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-gold" id="ld-new-bill-btn" style="flex:1;">+ नया बिल बनाएँ</button>
        <button type="button" class="btn btn-outline" id="ld-close-btn" style="flex:1;">बंद करें</button>
      `,
      onMount: (root) => {
        root.querySelector('#ld-close-btn').addEventListener('click', closeModal);
        root.querySelector('#ld-new-bill-btn').addEventListener('click', async () => {
          closeModal();
          await MKS.store.resetDraft({ customer: freshCust });
          MKS.app.navigate('billing');
        });
        root.querySelector('#ld-collect-pay-btn').addEventListener('click', () => {
          openPaymentCollectionModal(freshCust, onChanged);
        });
        root.querySelector('#ld-add-udhar-btn').addEventListener('click', () => {
          openDirectUdharModal(freshCust, onChanged);
        });
        root.querySelector('#ld-wa-share-btn').addEventListener('click', () => {
          sendLedgerViaWhatsApp(freshCust);
        });

        const pdfBtn = root.querySelector('#ld-pdf-dl-btn');
        pdfBtn.addEventListener('click', async () => {
          try {
            pdfBtn.disabled = true;
            pdfBtn.textContent = 'PDF बन रहा है...';
            const res = await MKS.pdf.generateLedgerPdfBlob(freshCust, ledgerRows, shopInfo);
            MKS.pdf.triggerBlobDownload(res.blob, res.filename);
            toast(`ग्राहक खाता PDF डाउनलोड हो गया (${res.pageCount} पृष्ठ)`);
          } finally {
            pdfBtn.disabled = false;
            pdfBtn.textContent = 'हिसाब PDF डाउनलोड करें';
          }
        });

        const remBtn = root.querySelector('#ld-reminder-btn');
        if (remBtn) {
          remBtn.addEventListener('click', () => openPaymentReminderModal(freshCust));
        }

        root.querySelectorAll('.txn-adj-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const txn = ledgerRows.find((r) => r.id === btn.getAttribute('data-tid'));
            if (txn) openAdjustmentModal(freshCust, txn, onChanged);
          });
        });
      }
    });
  }

  function openCustomerSelectQuickModal({ title, onlyDue = false, onSelect }) {
    const e = MKS.utils.escapeHtml;
    const baseList = onlyDue
      ? MKS.store.state.customers.filter((c) => MKS.utils.round2(c.currentBalance !== undefined ? c.currentBalance : c.totalDue || 0) > 0)
      : MKS.store.state.customers;

    const renderList = (qText = '') => {
      const q = MKS.utils.normalizeText(qText);
      const filtered = q
        ? baseList.filter((c) => `${c.name} ${c.phone}`.toLowerCase().includes(q))
        : baseList;
      if (!filtered.length) {
        return `<p style="text-align:center;color:var(--text-muted);padding:16px 0;">कोई ग्राहक नहीं मिला।</p>`;
      }
      return filtered
        .map((c) => {
          const bal = MKS.utils.round2(c.currentBalance !== undefined ? c.currentBalance : c.totalDue || 0);
          return `
            <button type="button" class="suggestion-item quick-cust-sel" data-cid="${e(c.id)}" style="border:1px solid var(--border-color);border-radius:10px;margin-bottom:8px;padding:10px 12px;">
              <div>
                <div class="suggestion-name">${e(c.name)}</div>
                <div class="suggestion-meta">${e(c.phone || 'मोबाइल दर्ज नहीं')}</div>
              </div>
              <div>
                ${bal > 0 ? `<span class="badge badge-due">बकाया ${e(MKS.utils.formatINR(bal, true))}</span>` : `<span class="badge badge-paid">साफ़ खाता</span>`}
              </div>
            </button>`;
        })
        .join('');
    };

    openModal({
      title,
      bodyHtml: `
        <div class="field" style="margin-bottom:10px;">
          <input type="search" id="qc-search" class="input" placeholder="ग्राहक का नाम या मोबाइल नंबर खोजें..." />
        </div>
        <div id="qc-list">${renderList('')}</div>
      `,
      footerHtml: `<button type="button" class="btn btn-outline btn-block" id="qc-close">बंद करें</button>`,
      onMount: (root) => {
        const listEl = root.querySelector('#qc-list');
        const bind = () => {
          listEl.querySelectorAll('.quick-cust-sel').forEach((btn) => {
            btn.addEventListener('click', () => {
              const cust = baseList.find((x) => x.id === btn.getAttribute('data-cid'));
              if (cust && typeof onSelect === 'function') {
                onSelect(cust);
              }
            });
          });
        };
        bind();
        root.querySelector('#qc-search').addEventListener('input', (ev) => {
          listEl.innerHTML = renderList(ev.target.value);
          bind();
        });
        root.querySelector('#qc-close').addEventListener('click', closeModal);
      }
    });
  }

  function openDailySalesModal(initialDateKey = MKS.utils.getLocalDateKey()) {
    const e = MKS.utils.escapeHtml;

    const renderBody = (dateKey) => {
      const s = MKS.store.getSalesSummaryForDate(dateKey);
      const billsHtml = s.bills.length
        ? s.bills
            .map(
              (b) => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border-color);font-size:0.88rem;">
            <div>
              <strong style="color:var(--purple-700);">${e(b.billNumber)}</strong> • ${e(b.customerName || 'नकद ग्राहक')}
              <div style="font-size:0.77rem;color:var(--text-muted);">${e(MKS.utils.formatTimeHindi(b.createdAt))} • ${e(b.paymentMethod)}</div>
            </div>
            <div style="text-align:right;">
              <strong>${e(MKS.utils.formatINR(b.finalAmount, true))}</strong>
              <div><span class="badge ${MKS.utils.getStatusBadgeClass(b.paymentStatus)}">${e(b.paymentStatus)}</span></div>
            </div>
          </div>`
            )
            .join('')
        : '<p style="color:var(--text-muted);text-align:center;margin:16px 0;">इस दिनांक को कोई बिल नहीं बनाया गया।</p>';

      return `
        <div class="field" style="margin-bottom:12px;">
          <label class="field-label" for="sales-date-picker">दिनांक चुनें</label>
          <input type="date" id="sales-date-picker" class="input" value="${e(dateKey)}" />
        </div>
        <div class="stats-grid" style="margin-bottom:12px;">
          <div class="stat-card stat-purple">
            <span class="stat-label">कुल बिक्री</span>
            <span class="stat-value">${e(MKS.utils.formatINR(s.totalSales, true))}</span>
          </div>
          <div class="stat-card stat-gold">
            <span class="stat-label">बनाए गए कुल बिल</span>
            <span class="stat-value">${s.billCount}</span>
          </div>
          <div class="stat-card stat-purple">
            <span class="stat-label">कुल जमा राशि</span>
            <span class="stat-value">${e(MKS.utils.formatINR(s.totalReceived, true))}</span>
          </div>
          <div class="stat-card stat-maroon">
            <span class="stat-label">नई उधारी</span>
            <span class="stat-value">${e(MKS.utils.formatINR(s.creditSales, true))}</span>
          </div>
        </div>
        <div class="card" style="padding:11px 13px;margin-bottom:12px;">
          <div class="inv-sum-row"><span>नकद प्राप्ति:</span><strong>${e(MKS.utils.formatINR(s.cashSales, true))}</strong></div>
          <div class="inv-sum-row"><span>UPI प्राप्ति:</span><strong>${e(MKS.utils.formatINR(s.upiSales, true))}</strong></div>
          <div class="inv-sum-row"><span>अन्य माध्यम प्राप्ति:</span><strong>${e(MKS.utils.formatINR(s.otherSales, true))}</strong></div>
          <div class="inv-sum-row"><span>कुल दी गई छूट:</span><strong>${e(MKS.utils.formatINR(s.totalDiscount, true))}</strong></div>
        </div>
        <h4 style="margin:8px 0 6px;">इस दिन के बिल (${s.billCount})</h4>
        <div>${billsHtml}</div>
      `;
    };

    openModal({
      title: 'आज की बिक्री और दैनिक सारांश',
      bodyHtml: renderBody(initialDateKey),
      footerHtml: `<button type="button" class="btn btn-primary btn-block" id="sales-close-btn">बंद करें</button>`,
      onMount: (root) => {
        const bindPicker = () => {
          const picker = root.querySelector('#sales-date-picker');
          if (picker) {
            picker.addEventListener('change', (ev) => {
              root.querySelector('#modal-body-content').innerHTML = renderBody(ev.target.value || initialDateKey);
              bindPicker();
            });
          }
        };
        bindPicker();
        root.querySelector('#sales-close-btn').addEventListener('click', closeModal);
      }
    });
  }

  function openStoreInfoModal() {
    const s = MKS.store.state.shopInfo;
    const e = MKS.utils.escapeHtml;
    openModal({
      title: 'दुकान की जानकारी',
      bodyHtml: `
        <div class="hero-store-card" style="margin-bottom:12px;">
          <div class="hero-brand-row">
            <div class="hero-logo-box">
              <img src="./assets/images/logo.png" alt="मालवी किराना स्टोर लोगो" class="hero-logo-img" />
            </div>
            <div>
              <h2 class="hero-store-title">${e(s.name)}</h2>
              <p class="hero-tagline">${e(s.tagline || 'Your Home, Our Priority')}</p>
              <p class="hero-store-meta">पता: ${e(s.address)}</p>
              <p class="hero-store-meta">मोबाइल नंबर: ${e(s.phone)}</p>
            </div>
          </div>
        </div>
        <div class="card" style="margin-bottom:0;">
          ${s.udyamNumber ? `<div class="inv-sum-row"><span>उद्यम नंबर:</span><strong>${e(s.udyamNumber)}</strong></div>` : ''}
          <div class="inv-sum-row" style="margin-top:4px;"><span>बिल नंबर प्रीफिक्स:</span><strong>${e(s.billPrefix)}</strong></div>
          <div class="inv-sum-row" style="margin-top:4px;"><span>UPI ID:</span><strong>${e(s.upiId || 'सेट नहीं है (सेटिंग में जोड़ें)')}</strong></div>
          <div class="inv-sum-row" style="margin-top:4px;"><span>फ़ुटर संदेश:</span><strong>${e(s.footerNote)}</strong></div>
        </div>
      `,
      footerHtml: `
        <a href="tel:${e(s.phone)}" class="btn btn-gold" style="flex:1;">कॉल करें</a>
        <button type="button" class="btn btn-primary" id="store-edit-go-btn" style="flex:1;">जानकारी बदलें</button>
      `,
      onMount: (root) => {
        root.querySelector('#store-edit-go-btn').addEventListener('click', () => {
          closeModal();
          MKS.app.navigate('settings');
        });
      }
    });
  }

  MKS.ui = {
    toast,
    openModal,
    closeModal,
    confirmModal,
    handleDownloadPdf,
    sendBillViaWhatsApp,
    sendLedgerViaWhatsApp,
    printBill,
    openBillPreviewModal,
    openPaymentUpdateModal,
    openDirectUdharModal,
    openPaymentCollectionModal,
    openCustomerLedgerModal,
    openPaymentReminderModal,
    openCustomerSelectQuickModal,
    openDailySalesModal,
    openStoreInfoModal
  };
})(window.MKS = window.MKS || {});
