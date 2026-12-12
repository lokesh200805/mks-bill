/* ==========================================================
   js/views/settings.js — UPI भुगतान सेटिंग, दुकान जानकारी, पिन लॉगिन, कैटलॉग व बैकअप
   ========================================================== */
'use strict';

(function (MKS) {
  function openProductFormModal(prod = null, onDone) {
    const e = MKS.utils.escapeHtml;
    const isEdit = Boolean(prod && prod.id);
    const unitOpts = MKS.utils.UNITS.map(
      (u) => `<option value="${e(u.value)}" ${prod && prod.unit === u.value ? 'selected' : ''}>${e(u.label)}</option>`
    ).join('');

    MKS.ui.openModal({
      title: isEdit ? 'सामान की दर / विवरण बदलें' : 'नया त्वरित सामान जोड़ें',
      bodyHtml: `
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="pf-name">सामान का नाम *</label>
            <input type="text" id="pf-name" class="input" placeholder="उदा. अरहर दाल" value="${e(prod ? prod.name : '')}" />
          </div>
          <div class="field">
            <label class="field-label" for="pf-unit">डिफ़ॉल्ट इकाई</label>
            <select id="pf-unit" class="select">${unitOpts}</select>
          </div>
          <div class="field">
            <label class="field-label" for="pf-price">डिफ़ॉल्ट दर (₹) *</label>
            <input type="number" step="0.01" min="0" inputmode="decimal" id="pf-price" class="input" value="${prod ? prod.price : ''}" placeholder="0.00" />
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="pf-cancel" style="flex:1;">रद्द करें</button>
        <button type="button" class="btn btn-primary" id="pf-save" style="flex:1;">सहेजें</button>
      `,
      onMount: (root) => {
        root.querySelector('#pf-cancel').addEventListener('click', MKS.ui.closeModal);
        root.querySelector('#pf-save').addEventListener('click', async () => {
          const name = root.querySelector('#pf-name').value.trim();
          const unit = root.querySelector('#pf-unit').value;
          const price = MKS.utils.parseNum(root.querySelector('#pf-price').value);
          if (!name) {
            MKS.ui.toast('कृपया सामान का नाम दर्ज करें।', 'error');
            return;
          }
          if (price <= 0) {
            MKS.ui.toast('कृपया सही दर दर्ज करें।', 'error');
            return;
          }
          await MKS.db.saveProduct({
            id: isEdit ? prod.id : undefined,
            name,
            unit,
            price
          });
          await MKS.store.refreshAll();
          MKS.ui.closeModal();
          MKS.ui.toast('सामान सूची में सहेजा गया।');
          if (typeof onDone === 'function') onDone();
        });
      }
    });
  }

  function renderCatalogList(container, query = '') {
    const e = MKS.utils.escapeHtml;
    const wrap = container.querySelector('#settings-catalog-list');
    if (!wrap) return;
    const q = MKS.utils.normalizeText(query);
    const list = (q
      ? MKS.store.state.products.filter((p) => MKS.utils.normalizeText(p.name).includes(q))
      : MKS.store.state.products
    ).slice(0, 40);

    if (!list.length) {
      wrap.innerHTML = `<p style="color:var(--text-muted);text-align:center;margin:12px 0;">कोई सामान नहीं मिला।</p>`;
      return;
    }

    wrap.innerHTML = list
      .map(
        (p) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 0;border-bottom:1px solid var(--border-color);">
          <div>
            <div style="font-weight:700;font-size:0.94rem;">${e(p.name)}</div>
            <div style="font-size:0.8rem;color:var(--text-muted);">${e(MKS.utils.formatINR(p.price, true))} / ${e(p.unit)}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm btn-outline cat-edit-btn" data-id="${e(p.id)}">बदलें</button>
            <button type="button" class="btn btn-sm btn-danger-soft cat-del-btn" data-id="${e(p.id)}">हटाएँ</button>
          </div>
        </div>`
      )
      .join('');

    wrap.querySelectorAll('.cat-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prod = MKS.store.state.products.find((x) => x.id === btn.getAttribute('data-id'));
        if (prod) openProductFormModal(prod, () => renderCatalogList(container, query));
      });
    });

    wrap.querySelectorAll('.cat-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const prod = MKS.store.state.products.find((x) => x.id === btn.getAttribute('data-id'));
        if (!prod) return;
        const ok = await MKS.ui.confirmModal({
          title: `"${prod.name}" हटाएँ?`,
          message: 'क्या आप इसे त्वरित सामान सुझाव सूची से हटाना चाहते हैं?',
          confirmText: 'हाँ, हटाएँ',
          danger: true
        });
        if (ok) {
          await MKS.db.deleteProduct(prod.id);
          await MKS.store.refreshAll();
          renderCatalogList(container, query);
          MKS.ui.toast('सामान सूची से हटा दिया गया।');
        }
      });
    });
  }

  function updateUpiPreviewBox(container, shopDraft) {
    const e = MKS.utils.escapeHtml;
    const previewBox = container.querySelector('#upi-qr-preview-box');
    if (!previewBox) return;

    const res = MKS.qr.buildUpiPaymentUri({ finalAmount: 100, billNumber: 'TEST' }, shopDraft);
    if (res.valid) {
      const qrData = MKS.qr.toDataUrl(res.uri, 160);
      previewBox.innerHTML = `
        <div class="inv-upi-box" style="margin-top:8px;">
          <img src="${qrData}" alt="UPI QR पूर्वावलोकन" class="inv-upi-qr-img" style="width:92px;height:92px;" />
          <div style="min-width:0;">
            <div style="font-weight:800;color:var(--purple-700);font-size:0.88rem;">सक्रिय UPI QR पूर्वावलोकन (₹100 परीक्षण)</div>
            <div style="font-size:0.8rem;font-weight:700;word-break:break-all;">UPI ID: ${e(res.upiId)}</div>
            <div style="font-size:0.78rem;color:var(--text-secondary);">नंबर: ${e(res.upiNumber)} • ${e(res.merchantName)}</div>
          </div>
        </div>
      `;
    } else {
      previewBox.innerHTML = `
        <div class="inv-upi-warn" style="margin-top:8px;">
          <strong>⚠ वैध UPI ID सेट नहीं है</strong>
          <div>कृपया "@" सहित अपनी वास्तविक UPI ID दर्ज करें (जैसे <strong>9755434190@ybl</strong> या <strong>malvikirana@okaxis</strong>)। बिना वैध UPI ID के बिल पर भ्रामक QR कोड नहीं दिखाया जाएगा।</div>
        </div>
      `;
    }
  }

  function render(container) {
    const e = MKS.utils.escapeHtml;
    const shop = MKS.store.state.shopInfo;
    const prefs = MKS.store.state.preferences;

    container.innerHTML = `
      <!-- 1. UPI भुगतान सेटिंग (महत्वपूर्ण) -->
      <section class="card" style="border:2px solid var(--gold-500);">
        <div class="card-title-row">
          <h2 class="card-title">UPI भुगतान सेटिंग (QR कोड)</h2>
          <span class="badge ${MKS.qr.isValidUpiId(shop.upiId) ? 'badge-paid' : 'badge-due'}">
            ${MKS.qr.isValidUpiId(shop.upiId) ? 'सक्रिय' : 'सेट करें'}
          </span>
        </div>
        <p style="margin-top:0;font-size:0.84rem;color:var(--text-secondary);">
          केवल मोबाइल नंबर से UPI QR नहीं बनता — Google Pay, PhonePe या Paytm में जुड़ा अपना वास्तविक <strong>UPI ID (VPA)</strong> यहाँ दर्ज करें।
        </p>

        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="set-upi-id">दुकान की UPI ID (VPA) *</label>
            <input type="text" id="set-upi-id" class="input" placeholder="उदा. 9755434190@ybl या malvikirana@okaxis" value="${e(shop.upiId || '')}" autocomplete="off" />
            <div class="qty-presets" style="margin-top:6px;">
              <button type="button" class="qty-preset-btn upi-suffix-btn" data-suffix="@ybl">@ybl</button>
              <button type="button" class="qty-preset-btn upi-suffix-btn" data-suffix="@oksbi">@oksbi</button>
              <button type="button" class="qty-preset-btn upi-suffix-btn" data-suffix="@okaxis">@okaxis</button>
              <button type="button" class="qty-preset-btn upi-suffix-btn" data-suffix="@okicici">@okicici</button>
              <button type="button" class="qty-preset-btn upi-suffix-btn" data-suffix="@paytm">@paytm</button>
              <button type="button" class="qty-preset-btn upi-suffix-btn" data-suffix="@ibl">@ibl</button>
            </div>
          </div>

          <div class="form-grid form-grid-2">
            <div class="field">
              <label class="field-label" for="set-upi-number">UPI भुगतान मोबाइल नंबर</label>
              <input type="tel" id="set-upi-number" class="input" inputmode="tel" value="${e(shop.upiNumber || shop.phone)}" />
            </div>
            <div class="field">
              <label class="field-label" for="set-upi-merchant">प्राप्तकर्ता नाम (QR में)</label>
              <input type="text" id="set-upi-merchant" class="input" value="${e(shop.upiMerchantName || 'Malvi Kirana Store')}" />
            </div>
          </div>

          <div id="upi-qr-preview-box"></div>

          <button type="button" class="btn btn-gold" id="save-upi-settings-btn">UPI सेटिंग सहेजें</button>
        </div>
      </section>

      <!-- 2. दुकान की जानकारी -->
      <section class="card">
        <div class="card-title-row">
          <h2 class="card-title">दुकान की जानकारी</h2>
        </div>
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="set-shop-name">दुकान का नाम</label>
            <input type="text" id="set-shop-name" class="input" value="${e(shop.name)}" />
          </div>
          <div class="field">
            <label class="field-label" for="set-shop-addr">दुकान का पता</label>
            <textarea id="set-shop-addr" class="textarea" rows="2">${e(shop.address)}</textarea>
          </div>
          <div class="form-grid form-grid-2">
            <div class="field">
              <label class="field-label" for="set-shop-phone">मोबाइल नंबर</label>
              <input type="tel" id="set-shop-phone" class="input" inputmode="tel" value="${e(shop.phone)}" />
            </div>
            <div class="field">
              <label class="field-label" for="set-udyam-no">उद्यम नंबर (वैकल्पिक)</label>
              <input type="text" id="set-udyam-no" class="input" value="${e(shop.udyamNumber || '')}" placeholder="UDYAM-MP-13-0053108" />
            </div>
          </div>
          <div class="form-grid form-grid-2">
            <div class="field">
              <label class="field-label" for="set-bill-prefix">बिल नंबर प्रीफिक्स</label>
              <input type="text" id="set-bill-prefix" class="input" maxlength="8" value="${e(shop.billPrefix)}" />
            </div>
            <div class="field">
              <label class="field-label" for="set-sig-label">हस्ताक्षर लेबल</label>
              <input type="text" id="set-sig-label" class="input" value="${e(shop.signatureLabel)}" />
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="set-footer-note">बिल फ़ुटर संदेश</label>
            <input type="text" id="set-footer-note" class="input" value="${e(shop.footerNote)}" />
          </div>
          <button type="button" class="btn btn-primary" id="save-shop-info-btn">दुकान की जानकारी सहेजें</button>
        </div>
      </section>

      <!-- 3. बिल और ऐप सेटिंग (पिन लॉक व डार्क मोड) -->
      <section class="card">
        <div class="card-title-row">
          <h2 class="card-title">बिल और सुरक्षा सेटिंग</h2>
        </div>

        <div class="form-grid">
          <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;cursor:pointer;">
            <div>
              <div style="font-weight:700;">डार्क मोड</div>
              <div style="font-size:0.8rem;color:var(--text-muted);">रात में कम रोशनी के लिए गहरी थीम</div>
            </div>
            <input type="checkbox" id="set-dark-mode" ${prefs.darkMode ? 'checked' : ''} style="width:22px;height:22px;" />
          </label>

          <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid var(--border-color);cursor:pointer;">
            <div>
              <div style="font-weight:700;">नया सामान स्वतः सहेजें</div>
              <div style="font-size:0.8rem;color:var(--text-muted);">बिल बनाते समय नई दरें और सामान याद रखें</div>
            </div>
            <input type="checkbox" id="set-auto-learn" ${prefs.autoLearnProducts !== false ? 'checked' : ''} style="width:22px;height:22px;" />
          </label>

          <div style="padding-top:8px;border-top:1px solid var(--border-color);">
            <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer;">
              <div>
                <div style="font-weight:700;">पिन लॉगिन सुरक्षा चालू करें</div>
                <div style="font-size:0.8rem;color:var(--text-muted);">ऐप खोलने पर मालवी किराना लॉगिन स्क्रीन दिखाएँ</div>
              </div>
              <input type="checkbox" id="set-pin-lock" ${prefs.pinLockEnabled ? 'checked' : ''} style="width:22px;height:22px;" />
            </label>
            <div class="form-grid form-grid-2" style="margin-top:8px;">
              <div class="field">
                <label class="field-label" for="set-pin-code">सुरक्षा पिन (4–8 अंक)</label>
                <input type="text" id="set-pin-code" class="input" inputmode="numeric" maxlength="8" value="${e(prefs.pinCode || '1234')}" />
              </div>
              <div class="field" style="justify-content:flex-end;">
                <button type="button" class="btn btn-soft" id="test-lock-screen-btn">लॉगिन स्क्रीन देखें</button>
              </div>
            </div>
          </div>

          <div class="form-grid form-grid-2" style="padding-top:6px;border-top:1px solid var(--border-color);">
            <div class="field">
              <label class="field-label" for="set-def-method">डिफ़ॉल्ट भुगतान का तरीका</label>
              <select id="set-def-method" class="select">
                ${MKS.utils.PAYMENT_METHODS.map((m) => `<option value="${e(m)}" ${prefs.defaultPaymentMethod === m ? 'selected' : ''}>${e(m)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="set-def-unit">डिफ़ॉल्ट माप इकाई</label>
              <select id="set-def-unit" class="select">
                ${MKS.utils.UNITS.map((u) => `<option value="${e(u.value)}" ${prefs.defaultUnit === u.value ? 'selected' : ''}>${e(u.label)}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>
      </section>

      <!-- 4. सहेजे गए सामान और दरें -->
      <section class="card">
        <div class="card-title-row">
          <h2 class="card-title">सहेजे गए सामान (${MKS.store.state.products.length})</h2>
          <button type="button" class="btn btn-sm btn-gold" id="add-catalog-prod-btn">+ नया जोड़ें</button>
        </div>
        <div class="field" style="margin-bottom:8px;">
          <input type="search" id="settings-cat-search" class="input" placeholder="सहेजा गया सामान खोजें..." />
        </div>
        <div id="settings-catalog-list" style="max-height:300px;overflow-y:auto;"></div>
      </section>

      <!-- 5. WhatsApp Business Cloud API (वैकल्पिक स्वचालित भेजने हेतु) -->
      <section class="card">
        <div class="card-title-row">
          <h2 class="card-title">WhatsApp Business Cloud API (वैकल्पिक)</h2>
          <span class="badge ${prefs.whatsappApiEnabled ? 'badge-paid' : 'badge-partial'}">
            ${prefs.whatsappApiEnabled ? 'चालू' : 'वैकल्पिक'}
          </span>
        </div>
        <p style="margin-top:0;font-size:0.82rem;color:var(--text-secondary);">
          सामान्य Android WhatsApp और PDF शेयरिंग बिना किसी API के काम करती है। यदि आप Meta Cloud API से स्वचालित संदेश भेजना चाहते हैं, तो अपने क्रेडेंशियल यहाँ सहेजें।
        </p>
        <div class="form-grid">
          <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer;">
            <span style="font-weight:700;">WhatsApp Cloud API सक्षम करें</span>
            <input type="checkbox" id="set-wa-api-enabled" ${prefs.whatsappApiEnabled ? 'checked' : ''} style="width:20px;height:20px;" />
          </label>
          <div class="field">
            <label class="field-label" for="set-wa-phone-id">Phone Number ID</label>
            <input type="text" id="set-wa-phone-id" class="input" placeholder="Meta Cloud API Phone Number ID" value="${e(prefs.whatsappPhoneNumberId || '')}" />
          </div>
          <div class="field">
            <label class="field-label" for="set-wa-token">Permanent Access Token</label>
            <input type="password" id="set-wa-token" class="input" placeholder="Bearer Token" value="${e(prefs.whatsappAccessToken || '')}" />
          </div>
          <button type="button" class="btn btn-soft" id="save-wa-api-btn">WhatsApp API सेटिंग सहेजें</button>
        </div>
      </section>

      <!-- 6. डेटा बैकअप और रीस्टोर -->
      <section class="card">
        <div class="card-title-row">
          <h2 class="card-title">डेटा बैकअप और रीस्टोर</h2>
        </div>
        <p style="margin-top:0;font-size:0.86rem;color:var(--text-secondary);">
          आपका सारा डेटा (बिल, ग्राहक, UPI सेटिंग और सामान) स्थायी रूप से आपके फ़ोन में सुरक्षित है। फ़ोन बदलने से पहले बैकअप फ़ाइल सहेज लें।
        </p>
        <div class="form-grid">
          <button type="button" class="btn btn-primary" id="backup-export-btn">बैकअप डाउनलोड करें (JSON)</button>
          <label class="btn btn-soft-gold" style="cursor:pointer;">
            <span>बैकअप रीस्टोर करें (JSON फ़ाइल चुनें)</span>
            <input type="file" id="backup-import-input" accept=".json,application/json" class="sr-only" />
          </label>
          <button type="button" class="btn btn-danger-soft" id="reset-all-data-btn">सभी डेटा रीसेट करें</button>
        </div>
      </section>
    `;

    renderCatalogList(container, '');

    const upiIdInput = container.querySelector('#set-upi-id');
    const upiNumInput = container.querySelector('#set-upi-number');
    const upiMerchantInput = container.querySelector('#set-upi-merchant');

    const refreshUpiPreview = () => {
      updateUpiPreviewBox(container, {
        upiId: upiIdInput.value.trim(),
        upiNumber: upiNumInput.value.trim(),
        upiMerchantName: upiMerchantInput.value.trim()
      });
    };
    refreshUpiPreview();

    upiIdInput.addEventListener('input', refreshUpiPreview);
    upiNumInput.addEventListener('input', refreshUpiPreview);
    upiMerchantInput.addEventListener('input', refreshUpiPreview);

    container.querySelectorAll('.upi-suffix-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const suffix = btn.getAttribute('data-suffix');
        const current = upiIdInput.value.trim();
        const base = current.includes('@') ? current.split('@')[0] : (current || upiNumInput.value.trim() || shop.phone);
        upiIdInput.value = `${base}${suffix}`;
        refreshUpiPreview();
      });
    });

    container.querySelector('#save-upi-settings-btn').addEventListener('click', async () => {
      const upiIdVal = upiIdInput.value.trim();
      const upiNumVal = upiNumInput.value.trim();
      const upiMerchVal = upiMerchantInput.value.trim() || 'Malvi Kirana Store';

      if (upiIdVal && !MKS.qr.isValidUpiId(upiIdVal)) {
        MKS.ui.toast('अमान्य UPI ID — कृपया "@" वाला सही UPI ID दर्ज करें (जैसे 9755434190@ybl)', 'error');
        upiIdInput.focus();
        return;
      }

      await MKS.db.saveShopInfo({
        upiId: upiIdVal,
        upiNumber: upiNumVal,
        upiMerchantName: upiMerchVal
      });
      await MKS.store.refreshAll();
      render(container);
      MKS.ui.toast(upiIdVal ? 'UPI ID और QR सेटिंग सहेजी गई!' : 'UPI ID हटाई गई।');
    });

    container.querySelector('#save-shop-info-btn').addEventListener('click', async () => {
      const updated = await MKS.db.saveShopInfo({
        name: container.querySelector('#set-shop-name').value,
        address: container.querySelector('#set-shop-addr').value,
        phone: container.querySelector('#set-shop-phone').value,
        udyamNumber: container.querySelector('#set-udyam-no').value,
        billPrefix: container.querySelector('#set-bill-prefix').value,
        footerNote: container.querySelector('#set-footer-note').value,
        signatureLabel: container.querySelector('#set-sig-label').value
      });
      await MKS.store.refreshAll();
      MKS.app.syncHeaderWithShop();
      MKS.ui.toast(`दुकान की जानकारी सहेजी गई (${updated.name})`);
    });

    container.querySelector('#set-dark-mode').addEventListener('change', async (ev) => {
      const dark = ev.target.checked;
      await MKS.db.savePreferences({ darkMode: dark });
      await MKS.store.refreshAll();
      MKS.app.applyTheme(dark);
    });

    container.querySelector('#set-auto-learn').addEventListener('change', async (ev) => {
      await MKS.db.savePreferences({ autoLearnProducts: ev.target.checked });
      await MKS.store.refreshAll();
      MKS.ui.toast('सेटिंग अपडेट की गई।');
    });

    container.querySelector('#save-wa-api-btn').addEventListener('click', async () => {
      const enabled = container.querySelector('#set-wa-api-enabled').checked;
      const phoneId = container.querySelector('#set-wa-phone-id').value.trim();
      const token = container.querySelector('#set-wa-token').value.trim();
      if (enabled && (!phoneId || !token)) {
        MKS.ui.toast('Cloud API चालू करने के लिए Phone Number ID और Access Token दोनों आवश्यक हैं।', 'error');
        return;
      }
      await MKS.db.savePreferences({
        whatsappApiEnabled: enabled,
        whatsappPhoneNumberId: phoneId,
        whatsappAccessToken: token
      });
      await MKS.store.refreshAll();
      render(container);
      MKS.ui.toast('WhatsApp Cloud API सेटिंग सहेजी गई।');
    });

    container.querySelector('#set-pin-lock').addEventListener('change', async (ev) => {
      const pinVal = container.querySelector('#set-pin-code').value.trim() || '1234';
      await MKS.db.savePreferences({ pinLockEnabled: ev.target.checked, pinCode: pinVal });
      await MKS.store.refreshAll();
      MKS.app.syncLockButton();
      MKS.ui.toast(ev.target.checked ? 'पिन लॉगिन सुरक्षा चालू की गई।' : 'पिन लॉगिन सुरक्षा बंद की गई।');
    });

    container.querySelector('#set-pin-code').addEventListener('change', async (ev) => {
      const pinVal = ev.target.value.trim();
      if (pinVal.length >= 4) {
        await MKS.db.savePreferences({ pinCode: pinVal });
        await MKS.store.refreshAll();
        MKS.ui.toast('सुरक्षा पिन सहेजा गया।');
      } else {
        MKS.ui.toast('पिन कम से कम 4 अंकों का होना चाहिए।', 'error');
      }
    });

    container.querySelector('#test-lock-screen-btn').addEventListener('click', () => {
      MKS.app.showLoginScreen(true);
    });

    container.querySelector('#set-def-method').addEventListener('change', async (ev) => {
      await MKS.db.savePreferences({ defaultPaymentMethod: ev.target.value });
      await MKS.store.refreshAll();
      MKS.ui.toast('डिफ़ॉल्ट भुगतान माध्यम अपडेट हुआ।');
    });

    container.querySelector('#set-def-unit').addEventListener('change', async (ev) => {
      await MKS.db.savePreferences({ defaultUnit: ev.target.value });
      await MKS.store.refreshAll();
      MKS.ui.toast('डिफ़ॉल्ट इकाई अपडेट हुई।');
    });

    container.querySelector('#add-catalog-prod-btn').addEventListener('click', () => {
      openProductFormModal(null, () => render(container));
    });

    container.querySelector('#settings-cat-search').addEventListener('input', (ev) => {
      renderCatalogList(container, ev.target.value);
    });

    container.querySelector('#backup-export-btn').addEventListener('click', async () => {
      try {
        const data = await MKS.db.exportAllData();
        const json = JSON.stringify(data, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const dateStr = MKS.utils.getLocalDateKey();
        const filename = `Malvi-Kirana-Backup-${dateStr}.json`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, 10000);
        MKS.ui.toast(`बैकअप डाउनलोड हुआ: ${data.bills.length} बिल, ${data.customers.length} ग्राहक`);
      } catch (err) {
        MKS.ui.toast('बैकअप बनाने में त्रुटि हुई।', 'error');
      }
    });

    const importInput = container.querySelector('#backup-import-input');
    importInput.addEventListener('change', async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || parsed.app !== 'MALVI_KIRANA_STORE_BILLING') {
          MKS.ui.toast('अमान्य बैकअप फ़ाइल। कृपया सही मालवी किराना JSON फ़ाइल चुनें।', 'error');
          return;
        }
        MKS.ui.openModal({
          title: 'बैकअप रीस्टोर विकल्प',
          bodyHtml: `
            <p style="margin-top:0;">बैकअप फ़ाइल में <strong>${(parsed.bills || []).length} बिल</strong> और <strong>${(parsed.customers || []).length} ग्राहक</strong> मिले हैं।</p>
            <p style="font-size:0.88rem;color:var(--text-secondary);">आप कैसे रीस्टोर करना चाहते हैं?</p>
          `,
          footerHtml: `
            <button type="button" class="btn btn-primary" id="imp-merge-btn" style="flex:1 1 100%;">मौजूदा डेटा के साथ जोड़ें</button>
            <button type="button" class="btn btn-danger" id="imp-replace-btn" style="flex:1 1 100%;">पूरा डेटा बदलें</button>
            <button type="button" class="btn btn-outline" id="imp-cancel-btn" style="flex:1 1 100%;">रद्द करें</button>
          `,
          onMount: (root) => {
            root.querySelector('#imp-cancel-btn').addEventListener('click', MKS.ui.closeModal);
            const runImport = async (mode) => {
              try {
                const res = await MKS.db.importAllData(parsed, mode);
                await MKS.store.refreshAll();
                MKS.app.syncHeaderWithShop();
                MKS.app.syncLockButton();
                MKS.app.applyTheme(MKS.store.state.preferences.darkMode);
                MKS.ui.closeModal();
                render(container);
                MKS.ui.toast(`बैकअप रीस्टोर सफल! (${res.billsCount} बिल, ${res.customersCount} ग्राहक)`);
              } catch (err) {
                MKS.ui.toast(err.message || 'रीस्टोर करने में त्रुटि।', 'error');
              }
            };
            root.querySelector('#imp-merge-btn').addEventListener('click', () => runImport('merge'));
            root.querySelector('#imp-replace-btn').addEventListener('click', () => runImport('replace'));
          }
        });
      } catch (err) {
        MKS.ui.toast('फ़ाइल पढ़ने में त्रुटि। कृपया मान्य JSON फ़ाइल चुनें।', 'error');
      }
    });

    container.querySelector('#reset-all-data-btn').addEventListener('click', async () => {
      const ok = await MKS.ui.confirmModal({
        title: 'चेतावनी: सभी डेटा हटाएँ?',
        message: 'इससे सभी बिल, ग्राहक और कस्टम सेटिंग्स स्थायी रूप से मिट जाएँगी। कृपया आगे बढ़ने से पहले बैकअप डाउनलोड कर लें।',
        confirmText: 'हाँ, सब मिटा दें',
        danger: true
      });
      if (!ok) return;
      await MKS.db.resetAllData();
      await MKS.store.refreshAll();
      await MKS.store.resetDraft();
      MKS.app.syncHeaderWithShop();
      MKS.app.syncLockButton();
      MKS.app.applyTheme(false);
      render(container);
      MKS.ui.toast('ऐप डेटा प्रारंभिक स्थिति में रीसेट कर दिया गया।');
    });
  }

  MKS.views = MKS.views || {};
  MKS.views.settings = { render };
})(window.MKS = window.MKS || {});
