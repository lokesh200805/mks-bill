/* ==========================================================
   js/utils.js — वित्तीय गणना, दिनांक/समय, और हिंदी फ़ॉर्मेटिंग सहायक
   ========================================================== */
'use strict';

(function (MKS) {
  const UNITS = [
    { value: 'किलो', label: 'किलोग्राम (किलो)' },
    { value: 'ग्राम', label: 'ग्राम' },
    { value: 'लीटर', label: 'लीटर' },
    { value: 'मिलीलीटर', label: 'मिलीलीटर' },
    { value: 'पीस', label: 'पीस' },
    { value: 'पैकेट', label: 'पैकेट' },
    { value: 'दर्जन', label: 'दर्जन' },
    { value: 'बोरी', label: 'बोरी' }
  ];

  const PAYMENT_STATUSES = ['पूरा भुगतान', 'आंशिक भुगतान', 'उधार'];
  const PAYMENT_METHODS = ['नकद', 'UPI', 'अन्य'];
  const LEDGER_PAYMENT_METHODS = ['नकद', 'UPI', 'बैंक ट्रांसफर', 'अन्य'];
  const TXN_TYPES = {
    BILL_CREDIT: 'BILL_CREDIT',
    DIRECT_CREDIT: 'DIRECT_CREDIT',
    PAYMENT: 'PAYMENT',
    ADJUSTMENT: 'ADJUSTMENT'
  };

  const HINDI_MONTHS = [
    'जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून',
    'जुलाई', 'अगस्त', 'सितम्बर', 'अक्टूबर', 'नवम्बर', 'दिसम्बर'
  ];

  const DEFAULT_SHOP_INFO = {
    name: 'मालवी किराना स्टोर',
    tagline: 'Your Home, Our Priority',
    address: 'पुराने नवदीप स्कूल के पास, वार्ड नंबर 2, अमरवाड़ा',
    phone: '9755434190',
    udyamNumber: 'UDYAM-MP-13-0053108',
    upiId: '',
    upiNumber: '9755434190',
    upiMerchantName: 'Malvi Kirana Store',
    billPrefix: 'MKS',
    footerNote: 'आपका धन्यवाद! पुनः पधारें।',
    signatureLabel: 'बिल बनाने वाले के हस्ताक्षर'
  };

  function parseNum(value) {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : 0;
    }
    if (typeof value === 'string') {
      const cleaned = value.replace(/[₹,\s]/g, '').trim();
      if (!cleaned) return 0;
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : 0;
    }
    return 0;
  }

  function round2(n) {
    const val = parseNum(n);
    return Math.round((val + Number.EPSILON) * 100) / 100;
  }

  function toPaise(n) {
    return Math.round((parseNum(n) + Number.EPSILON) * 100);
  }

  function fromPaise(paise) {
    return Math.round(paise) / 100;
  }

  function calcItemTotal(quantity, pricePerUnit) {
    const q = Math.max(0, parseNum(quantity));
    const p = Math.max(0, parseNum(pricePerUnit));
    return round2(q * p);
  }

  function calcBillTotals({
    items = [],
    discount = 0,
    additionalCharges = 0,
    receivedAmount = 0,
    paymentStatus = 'पूरा भुगतान'
  }) {
    let subtotalPaise = 0;
    for (const item of items) {
      const lineTotal = calcItemTotal(item.quantity, item.price);
      subtotalPaise += toPaise(lineTotal);
    }

    const discountPaise = Math.max(0, toPaise(discount));
    const chargesPaise = Math.max(0, toPaise(additionalCharges));
    const rawFinalPaise = subtotalPaise - discountPaise + chargesPaise;
    const discountExceedsTotal = rawFinalPaise < 0;
    const finalPaise = Math.max(0, rawFinalPaise);

    let receivedPaise = 0;
    if (paymentStatus === 'पूरा भुगतान') {
      receivedPaise = finalPaise;
    } else if (paymentStatus === 'उधार') {
      receivedPaise = 0;
    } else {
      receivedPaise = Math.min(finalPaise, Math.max(0, toPaise(receivedAmount)));
    }

    const duePaise = Math.max(0, finalPaise - receivedPaise);

    return {
      subtotal: fromPaise(subtotalPaise),
      discount: fromPaise(discountPaise),
      additionalCharges: fromPaise(chargesPaise),
      finalAmount: fromPaise(finalPaise),
      receivedAmount: fromPaise(receivedPaise),
      dueAmount: fromPaise(duePaise),
      discountExceedsTotal
    };
  }

  function formatINR(amount, fixed2 = false) {
    const val = round2(amount);
    const hasFraction = Math.round(val * 100) % 100 !== 0;
    const minFrac = fixed2 || hasFraction ? 2 : 0;
    const formatted = Math.abs(val).toLocaleString('en-IN', {
      minimumFractionDigits: minFrac,
      maximumFractionDigits: 2
    });
    return (val < 0 ? '-₹' : '₹') + formatted;
  }

  function formatQty(qty) {
    const val = Math.max(0, parseNum(qty));
    const rounded = Math.round((val + Number.EPSILON) * 1000) / 1000;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
  }

  function getLocalDateKey(dateInput = new Date()) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return getLocalDateKey(new Date());
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatDateHindi(dateInput) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    const day = String(d.getDate()).padStart(2, '0');
    const month = HINDI_MONTHS[d.getMonth()];
    const year = d.getFullYear();
    return `${day} ${month} ${year}`;
  }

  function formatDateShort(dateInput) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  }

  function formatTimeHindi(dateInput) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    let hours = d.getHours();
    const mins = String(d.getMinutes()).padStart(2, '0');
    let period = 'पूर्वाह्न';
    if (hours >= 12 && hours < 16) period = 'दोपहर';
    else if (hours >= 16 && hours < 20) period = 'शाम';
    else if (hours >= 20 || hours < 4) period = 'रात';
    else if (hours >= 4 && hours < 12) period = 'सुबह';
    hours = hours % 12 || 12;
    return `${String(hours).padStart(2, '0')}:${mins} ${period}`;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function generateId(prefix = 'id') {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function normalizeText(str) {
    return String(str || '').trim().toLowerCase();
  }

  function getStatusBadgeClass(status) {
    if (status === 'पूरा भुगतान') return 'badge-paid';
    if (status === 'आंशिक भुगतान') return 'badge-partial';
    return 'badge-due';
  }

  function formatBillNumber(prefix, num) {
    const cleanPrefix = (prefix || 'MKS').trim().toUpperCase() || 'MKS';
    return `${cleanPrefix}-${String(Math.max(1, Number(num) || 1)).padStart(4, '0')}`;
  }

  function extractBillCounter(billNumber) {
    const match = String(billNumber || '').match(/(\d+)\s*$/);
    return match ? parseInt(match[1], 10) : 0;
  }

  function normalizeIndianPhone(rawPhone) {
    let digits = String(rawPhone || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    const valid = /^[6-9]\d{9}$/.test(digits);
    return {
      valid,
      tenDigit: digits,
      waNumber: valid ? `91${digits}` : '',
      display: valid ? `+91 ${digits}` : String(rawPhone || '').trim()
    };
  }

  function formatTxnRef(num) {
    return `TXN-${String(Math.max(1, Number(num) || 1)).padStart(4, '0')}`;
  }

  function debounce(fn, delay = 180) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  MKS.utils = {
    UNITS,
    PAYMENT_STATUSES,
    PAYMENT_METHODS,
    LEDGER_PAYMENT_METHODS,
    TXN_TYPES,
    DEFAULT_SHOP_INFO,
    parseNum,
    round2,
    toPaise,
    fromPaise,
    calcItemTotal,
    calcBillTotals,
    formatINR,
    formatQty,
    getLocalDateKey,
    formatDateHindi,
    formatDateShort,
    formatTimeHindi,
    escapeHtml,
    generateId,
    normalizeText,
    getStatusBadgeClass,
    formatBillNumber,
    extractBillCounter,
    normalizeIndianPhone,
    formatTxnRef,
    debounce
  };
})(window.MKS = window.MKS || {});
