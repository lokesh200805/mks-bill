/* ==========================================================
   js/whatsapp.js — WhatsApp बिल शेयरिंग, लेजर हिसाब, भुगतान रिमाइंडर और Cloud API
   ========================================================== */
'use strict';

(function (MKS) {
  function fmtAmt(val) {
    return MKS.utils.round2(val).toFixed(2);
  }

  function buildBillMessage(bill, shopInfo) {
    const custName = String(bill.customerName || 'ग्राहक').trim() || 'ग्राहक';
    const shopName = (shopInfo && shopInfo.name) || 'मालवी किराना स्टोर';
    return [
      `नमस्कार ${custName} जी!`,
      '',
      `${shopName} से आपकी खरीदारी के लिए धन्यवाद।`,
      '',
      'आपका बिल तैयार है।',
      '',
      `बिल नंबर: ${bill.billNumber}`,
      '',
      `कुल राशि: ₹${fmtAmt(bill.finalAmount)}`,
      '',
      `प्राप्त राशि: ₹${fmtAmt(bill.receivedAmount)}`,
      '',
      `बाकी राशि: ₹${fmtAmt(bill.dueAmount)}`,
      '',
      'आप अपना बिल संलग्न PDF में देख सकते हैं।',
      '',
      'धन्यवाद!',
      shopName
    ].join('\n');
  }

  function buildLedgerStatementMessage(customer, shopInfo) {
    const shopName = (shopInfo && shopInfo.name) || 'मालवी किराना स्टोर';
    const dueAmt = MKS.utils.round2(
      customer.currentBalance !== undefined ? customer.currentBalance : customer.totalDue || 0
    );
    return [
      `नमस्कार ${customer.name || 'ग्राहक'} जी!`,
      '',
      `${shopName} की ओर से आपके खाते का विवरण भेजा जा रहा है।`,
      '',
      `आपकी कुल बकाया राशि: ₹${fmtAmt(dueAmt)}`,
      '',
      'कृपया अपनी सुविधा अनुसार भुगतान करें।',
      '',
      'धन्यवाद!',
      shopName
    ].join('\n');
  }

  function buildDirectUdharMessage(customer, txn, shopInfo) {
    const shopName = (shopInfo && shopInfo.name) || 'मालवी किराना स्टोर';
    const bal = MKS.utils.round2(
      customer.currentBalance !== undefined ? customer.currentBalance : customer.totalDue || 0
    );
    return [
      `नमस्कार ${customer.name} जी!`,
      '',
      `${shopName} के आपके उधारी खाते में नई प्रविष्टि जोड़ी गई है:`,
      `तारीख़: ${MKS.utils.formatDateShort(txn.dateKey || txn.createdAt)}`,
      `संदर्भ संख्या: ${txn.refNumber}`,
      `विवरण: ${txn.description}`,
      `जोड़ी गई उधारी: ₹${fmtAmt(txn.creditAmount)}`,
      `वर्तमान कुल बकाया: ₹${fmtAmt(bal)}`,
      '',
      'धन्यवाद!',
      shopName
    ].join('\n');
  }

  function buildPaymentReceiptMessage(customer, txn, meta, shopInfo) {
    const shopName = (shopInfo && shopInfo.name) || 'मालवी किराना स्टोर';
    const newBal = MKS.utils.round2(meta.newBalance || 0);
    const lines = [
      `नमस्कार ${customer.name} जी!`,
      '',
      `${shopName} में आपके भुगतान के लिए धन्यवाद।`,
      `रसीद संख्या: ${txn.refNumber}`,
      `तारीख़: ${MKS.utils.formatDateShort(txn.dateKey || txn.createdAt)}`,
      `जमा राशि (${txn.paymentMethod || 'नकद'}): ₹${fmtAmt(txn.paidAmount)}`,
      newBal === 0 ? 'शेष बकाया: ₹0.00 (पूरा भुगतान हो गया)' : `शेष बकाया राशि: ₹${fmtAmt(newBal)}`
    ];
    if (meta.newAdvance > 0) {
      lines.push(`अग्रिम जमा शेष: ₹${fmtAmt(meta.newAdvance)}`);
    }
    lines.push('', 'धन्यवाद!', shopName);
    return lines.join('\n');
  }

  function buildReminderTemplates(customer, shopInfo) {
    const name = customer.name || 'ग्राहक';
    const due = fmtAmt(
      customer.currentBalance !== undefined ? customer.currentBalance : customer.totalDue || 0
    );
    const shopName = (shopInfo && shopInfo.name) || 'मालवी किराना स्टोर';
    return {
      friendly: [
        `नमस्कार ${name} जी!`,
        `आपके ${shopName} के खाते में ₹${due} बकाया हैं।`,
        'कृपया सुविधानुसार भुगतान कर दें।',
        'धन्यवाद!'
      ].join('\n'),
      polite: [
        `नमस्कार ${name} जी!`,
        `आपको याद दिलाना चाहते हैं कि आपके खाते में ₹${due} शेष हैं।`,
        'कृपया भुगतान करने की कृपा करें।',
        `${shopName}।`
      ].join('\n')
    };
  }

  function buildWaUrl(tenDigitPhone, message) {
    const norm = MKS.utils.normalizeIndianPhone(tenDigitPhone);
    const base = norm.valid ? `https://wa.me/${norm.waNumber}` : 'https://wa.me/';
    return `${base}?text=${encodeURIComponent(message)}`;
  }

  async function tryNativeFileShare(blob, filename, title, text) {
    if (!navigator.share || !navigator.canShare) return { supported: false };
    try {
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (!navigator.canShare({ files: [file] })) {
        return { supported: false };
      }
      await navigator.share({ title, text, files: [file] });
      return { supported: true, shared: true };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { supported: true, cancelled: true };
      }
      return { supported: false, error: err };
    }
  }

  async function sendViaCloudApi({ toPhone, message }) {
    const prefs = MKS.store.state.preferences || {};
    if (!prefs.whatsappApiEnabled || !prefs.whatsappPhoneNumberId || !prefs.whatsappAccessToken) {
      throw new Error('WhatsApp Business Cloud API सेटिंग्स सक्रिय या पूर्ण नहीं हैं।');
    }
    const norm = MKS.utils.normalizeIndianPhone(toPhone);
    if (!norm.valid) {
      throw new Error('वैध 10 अंकों का भारतीय मोबाइल नंबर आवश्यक है।');
    }

    const endpoint = `https://graph.facebook.com/v20.0/${encodeURIComponent(prefs.whatsappPhoneNumberId.trim())}/messages`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${prefs.whatsappAccessToken.trim()}`
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: norm.waNumber,
        type: 'text',
        text: { body: message }
      })
    });

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = (json && json.error && json.error.message) || `HTTP ${resp.status}`;
      throw new Error(`WhatsApp Cloud API त्रुटि: ${msg}`);
    }
    return json;
  }

  function openWhatsAppSendModal({
    title,
    phone = '',
    customerId = '',
    message = '',
    generatePdfFn = null,
    requireConsentCheck = false,
    consentLabel = 'ग्राहक की सहमति से WhatsApp संदेश भेजने की पुष्टि करें'
  }) {
    const e = MKS.utils.escapeHtml;
    const normInit = MKS.utils.normalizeIndianPhone(phone);
    const prefs = MKS.store.state.preferences || {};
    const hasCloudApi = Boolean(prefs.whatsappApiEnabled && prefs.whatsappPhoneNumberId && prefs.whatsappAccessToken);

    MKS.ui.openModal({
      title,
      bodyHtml: `
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="wa-phone-input">ग्राहक का WhatsApp मोबाइल नंबर (+91 सहित स्वतः जुड़ेगा)</label>
            <input type="tel" id="wa-phone-input" class="input" inputmode="tel" maxlength="15" placeholder="10 अंकों का मोबाइल नंबर दर्ज करें" value="${e(normInit.tenDigit || phone)}" />
            <span class="error-text hidden" id="wa-phone-error">कृपया 10 अंकों का मान्य भारतीय मोबाइल नंबर दर्ज करें।</span>
          </div>

          <div class="field">
            <label class="field-label" for="wa-msg-textarea">WhatsApp संदेश (आप आवश्यकतानुसार बदल सकते हैं)</label>
            <textarea id="wa-msg-textarea" class="textarea" rows="8">${e(message)}</textarea>
          </div>

          ${requireConsentCheck ? `
            <label style="display:flex;align-items:flex-start;gap:8px;font-size:0.86rem;font-weight:700;color:var(--maroon-700);cursor:pointer;">
              <input type="checkbox" id="wa-consent-check" style="width:20px;height:20px;margin-top:2px;flex-shrink:0;" />
              <span>${e(consentLabel)}</span>
            </label>` : ''}

          <div style="background:var(--cream-bg);border:1px solid var(--border-color);border-radius:10px;padding:9px 11px;font-size:0.8rem;color:var(--text-secondary);">
            ${generatePdfFn
              ? '• Android फ़ोन पर <strong>"PDF सहित शेयर करें"</strong> से WhatsApp में PDF सीधे संलग्न होता है।<br/>• यदि केवल चैट खोलनी हो, तो <strong>"WhatsApp खोलें + PDF डाउनलोड"</strong> चुनें और चैट में डाउनलोड हुई PDF संलग्न करें।'
              : '• संदेश सीधे ग्राहक के WhatsApp चैट (+91) में पूर्व-भरे टेक्स्ट के साथ खुलेगा।'}
          </div>
        </div>
      `,
      footerHtml: `
        ${generatePdfFn ? `<button type="button" class="btn btn-gold" id="wa-native-pdf-btn" style="flex:1 1 100%;">PDF सहित WhatsApp / शेयर करें</button>` : ''}
        <button type="button" class="btn btn-primary" id="wa-open-chat-btn" style="flex:1 1 100%;">${generatePdfFn ? 'WhatsApp खोलें + PDF डाउनलोड करें' : 'WhatsApp पर भेजें'}</button>
        ${hasCloudApi ? `<button type="button" class="btn btn-soft" id="wa-cloud-send-btn" style="flex:1 1 100%;">WhatsApp Business Cloud API से भेजें</button>` : ''}
        <button type="button" class="btn btn-outline" id="wa-copy-only-btn" style="flex:1;">संदेश कॉपी करें</button>
        <button type="button" class="btn btn-outline" id="wa-close-btn" style="flex:1;">बंद करें</button>
      `,
      onMount: (root) => {
        const phoneInp = root.querySelector('#wa-phone-input');
        const phoneErr = root.querySelector('#wa-phone-error');
        const msgInp = root.querySelector('#wa-msg-textarea');
        const consentChk = root.querySelector('#wa-consent-check');

        const validatePhoneAndConsent = async () => {
          const norm = MKS.utils.normalizeIndianPhone(phoneInp.value);
          if (!norm.valid) {
            phoneErr.classList.remove('hidden');
            phoneInp.focus();
            MKS.ui.toast('कृपया वैध 10 अंकों का मोबाइल नंबर दर्ज करें।', 'error');
            return null;
          }
          phoneErr.classList.add('hidden');
          if (consentChk && !consentChk.checked) {
            MKS.ui.toast('कृपया पहले संदेश भेजने की पुष्टि (चेकबॉक्स) चुनें।', 'error');
            return null;
          }
          // यदि ग्राहक का मोबाइल नंबर बदला/जोड़ा गया है तो ग्राहक रिकॉर्ड में सहेजें
          if (customerId) {
            const cust = MKS.store.state.customers.find((c) => c.id === customerId);
            if (cust && cust.phone !== norm.tenDigit) {
              await MKS.db.saveCustomer({ id: cust.id, name: cust.name, phone: norm.tenDigit, address: cust.address });
              await MKS.store.refreshAll();
            }
          }
          return norm;
        };

        const nativeBtn = root.querySelector('#wa-native-pdf-btn');
        if (nativeBtn && generatePdfFn) {
          nativeBtn.addEventListener('click', async () => {
            const norm = await validatePhoneAndConsent();
            if (!norm) return;
            const orig = nativeBtn.textContent;
            try {
              nativeBtn.disabled = true;
              nativeBtn.textContent = 'PDF तैयार हो रहा है...';
              const pdfRes = await generatePdfFn();
              const res = await tryNativeFileShare(pdfRes.blob, pdfRes.filename, title, msgInp.value);
              if (res.shared) {
                MKS.ui.toast('PDF और संदेश WhatsApp / शेयर के माध्यम से सफलतापूर्वक भेजा गया!');
              } else if (res.cancelled) {
                MKS.ui.toast('शेयरिंग रद्द की गई।', 'warning');
              } else {
                // डिवाइस पर नेटिव फ़ाइल शेयर उपलब्ध नहीं -> स्पष्ट रूप से डाउनलोड + WhatsApp चैट विकल्प बताएँ
                MKS.pdf.triggerBlobDownload(pdfRes.blob, pdfRes.filename);
                window.open(buildWaUrl(norm.tenDigit, msgInp.value), '_blank', 'noopener,noreferrer');
                MKS.ui.toast(`PDF (${pdfRes.filename}) डाउनलोड हो गया। खुले WhatsApp चैट में संलग्न कर भेजें।`);
              }
            } catch (err) {
              MKS.ui.toast('PDF तैयार करने में त्रुटि हुई।', 'error');
            } finally {
              nativeBtn.disabled = false;
              nativeBtn.textContent = orig;
            }
          });
        }

        const openChatBtn = root.querySelector('#wa-open-chat-btn');
        openChatBtn.addEventListener('click', async () => {
          const norm = await validatePhoneAndConsent();
          if (!norm) return;
          const orig = openChatBtn.textContent;
          try {
            if (generatePdfFn) {
              openChatBtn.disabled = true;
              openChatBtn.textContent = 'PDF बन रहा है...';
              const pdfRes = await generatePdfFn();
              MKS.pdf.triggerBlobDownload(pdfRes.blob, pdfRes.filename);
            }
            window.open(buildWaUrl(norm.tenDigit, msgInp.value), '_blank', 'noopener,noreferrer');
            MKS.ui.toast(
              generatePdfFn
                ? 'WhatsApp चैट खोली गई और PDF डाउनलोड हो गया — कृपया चैट में PDF संलग्न करके भेजें।'
                : 'WhatsApp चैट पूर्व-भरे संदेश के साथ खोली गई!'
            );
          } catch (err) {
            MKS.ui.toast('WhatsApp खोलने में समस्या आई।', 'error');
          } finally {
            openChatBtn.disabled = false;
            openChatBtn.textContent = orig;
          }
        });

        const cloudBtn = root.querySelector('#wa-cloud-send-btn');
        if (cloudBtn) {
          cloudBtn.addEventListener('click', async () => {
            const norm = await validatePhoneAndConsent();
            if (!norm) return;
            const orig = cloudBtn.textContent;
            try {
              cloudBtn.disabled = true;
              cloudBtn.textContent = 'भेजा जा रहा है...';
              await sendViaCloudApi({ toPhone: norm.tenDigit, message: msgInp.value });
              MKS.ui.toast('WhatsApp Business Cloud API से संदेश सफलतापूर्वक भेजा गया!');
            } catch (err) {
              MKS.ui.toast(err.message || 'Cloud API से भेजने में त्रुटि।', 'error');
            } finally {
              cloudBtn.disabled = false;
              cloudBtn.textContent = orig;
            }
          });
        }

        root.querySelector('#wa-copy-only-btn').addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(msgInp.value);
            MKS.ui.toast('संदेश कॉपी हो गया।');
          } catch (_) {
            msgInp.select();
            document.execCommand('copy');
            MKS.ui.toast('संदेश कॉपी हो गया।');
          }
        });

        root.querySelector('#wa-close-btn').addEventListener('click', MKS.ui.closeModal);
      }
    });
  }

  MKS.whatsapp = {
    buildBillMessage,
    buildLedgerStatementMessage,
    buildDirectUdharMessage,
    buildPaymentReceiptMessage,
    buildReminderTemplates,
    buildWaUrl,
    tryNativeFileShare,
    sendViaCloudApi,
    openWhatsAppSendModal
  };
})(window.MKS = window.MKS || {});
