/* ==========================================================
   js/store.js — ऐप स्टेट प्रबंधन, दैनिक बिक्री, उधारी खाता व डैशबोर्ड आंकड़े
   ========================================================== */
'use strict';

(function (MKS) {
  const state = {
    route: 'dashboard',
    shopInfo: { ...MKS.utils.DEFAULT_SHOP_INFO },
    preferences: {
      darkMode: false,
      autoLearnProducts: true,
      defaultPaymentMethod: 'नकद',
      defaultUnit: 'किलो',
      pinLockEnabled: false,
      pinCode: '1234',
      whatsappApiEnabled: false,
      whatsappPhoneNumberId: '',
      whatsappAccessToken: '',
      whatsappTemplateName: 'malvi_kirana_bill'
    },
    bills: [],
    customers: [],
    ledger: [],
    products: [],
    nextBillNumber: 'MKS-0001',
    draftBill: null,
    historyFilter: {
      query: '',
      status: 'सभी',
      datePreset: 'सभी',
      customDate: ''
    },
    customerFilter: {
      query: '',
      filterType: 'all' // 'all' | 'due' | 'clear' | 'paid'
    }
  };

  const listeners = new Set();

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function notify(changedKey = 'all') {
    for (const fn of listeners) {
      try {
        fn(state, changedKey);
      } catch (err) {
        console.error('Store listener error:', err);
      }
    }
  }

  function createEmptyDraft(defaultPaymentMethod = 'नकद', defaultUnit = 'किलो') {
    return {
      customerId: '',
      customerName: '',
      customerPhone: '',
      customerAddress: '',
      saveCustomer: true,
      applyAdvance: true,
      duplicatedFrom: '',
      customDateKey: '',
      items: [
        {
          id: MKS.utils.generateId('item'),
          name: '',
          quantity: 1,
          unit: defaultUnit || 'किलो',
          price: '',
          total: 0
        }
      ],
      discount: 0,
      additionalCharges: 0,
      paymentStatus: 'पूरा भुगतान',
      paymentMethod: defaultPaymentMethod || 'नकद',
      receivedAmount: 0,
      notes: ''
    };
  }

  async function refreshAll() {
    const [settings, bills, customers, ledger, products] = await Promise.all([
      MKS.db.getSettings(),
      MKS.db.getAll('bills'),
      MKS.db.getAll('customers'),
      MKS.db.getAll('ledger'),
      MKS.db.getAll('products')
    ]);

    state.shopInfo = settings.shopInfo;
    state.preferences = settings.preferences;

    bills.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    customers.sort((a, b) => a.name.localeCompare(b.name, 'hi'));
    ledger.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    products.sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0));

    state.bills = bills;
    state.customers = customers;
    state.ledger = ledger;
    state.products = products;
    state.nextBillNumber = await MKS.db.peekNextBillNumber(state.shopInfo.billPrefix);

    notify('refresh');
  }

  async function init() {
    await MKS.db.init();
    await refreshAll();

    const savedDraft = await MKS.db.getDraftBill();
    if (savedDraft && Array.isArray(savedDraft.items) && savedDraft.items.length > 0) {
      state.draftBill = savedDraft;
    } else {
      state.draftBill = createEmptyDraft(
        state.preferences.defaultPaymentMethod,
        state.preferences.defaultUnit
      );
    }
  }

  function getSalesSummaryForDate(dateKey = MKS.utils.getLocalDateKey()) {
    const dayBills = state.bills.filter((b) => b.dateKey === dateKey && b.status !== 'CANCELLED');
    const dayTxns = state.ledger.filter((t) => t.dateKey === dateKey);

    let totalSalesPaise = 0;
    let cashPaise = 0;
    let upiPaise = 0;
    let otherPaise = 0;
    let counterCollectedPaise = 0;
    let unlinkedDuePaise = 0;
    let discountPaise = 0;

    for (const bill of dayBills) {
      totalSalesPaise += MKS.utils.toPaise(bill.finalAmount);
      const paidCounter = bill.paidAtCounter !== undefined ? bill.paidAtCounter : bill.receivedAmount;
      const recv = MKS.utils.toPaise(paidCounter);
      counterCollectedPaise += recv;
      discountPaise += MKS.utils.toPaise(bill.discount);
      if (!bill.customerId) {
        unlinkedDuePaise += MKS.utils.toPaise(bill.dueAmount);
      }

      if (bill.paymentMethod === 'नकद') cashPaise += recv;
      else if (bill.paymentMethod === 'UPI') upiPaise += recv;
      else otherPaise += recv;
    }

    let ledgerCreditPaise = 0;
    let ledgerPaymentPaise = 0;

    for (const t of dayTxns) {
      if (t.type === MKS.utils.TXN_TYPES.BILL_CREDIT || t.type === MKS.utils.TXN_TYPES.DIRECT_CREDIT) {
        ledgerCreditPaise += MKS.utils.toPaise(t.creditAmount);
      } else if (t.type === MKS.utils.TXN_TYPES.PAYMENT) {
        const p = MKS.utils.toPaise(t.paidAmount);
        ledgerPaymentPaise += p;
        if (t.paymentMethod === 'नकद') cashPaise += p;
        else if (t.paymentMethod === 'UPI') upiPaise += p;
        else otherPaise += p;
      }
    }

    let totalOutstandingPaise = 0;
    let dueCustomersCount = 0;
    for (const c of state.customers) {
      const bal = MKS.utils.toPaise(c.currentBalance !== undefined ? c.currentBalance : c.totalDue);
      if (bal > 0) {
        totalOutstandingPaise += bal;
        dueCustomersCount += 1;
      }
    }
    for (const b of state.bills) {
      if (!b.customerId && b.status !== 'CANCELLED') {
        totalOutstandingPaise += MKS.utils.toPaise(b.dueAmount);
      }
    }

    return {
      dateKey,
      billCount: dayBills.length,
      totalSales: MKS.utils.fromPaise(totalSalesPaise),
      cashSales: MKS.utils.fromPaise(cashPaise),
      upiSales: MKS.utils.fromPaise(upiPaise),
      otherSales: MKS.utils.fromPaise(otherPaise),
      totalReceived: MKS.utils.fromPaise(counterCollectedPaise + ledgerPaymentPaise),
      creditSales: MKS.utils.fromPaise(ledgerCreditPaise + unlinkedDuePaise),
      totalDiscount: MKS.utils.fromPaise(discountPaise),
      totalOutstandingDue: MKS.utils.fromPaise(totalOutstandingPaise),
      totalCustomers: state.customers.length,
      dueCustomersCount,
      bills: dayBills,
      transactions: dayTxns
    };
  }

  async function persistDraft() {
    if (state.draftBill) {
      await MKS.db.saveDraftBill(state.draftBill);
    }
  }

  async function resetDraft(options = {}) {
    state.draftBill = createEmptyDraft(
      state.preferences.defaultPaymentMethod,
      state.preferences.defaultUnit
    );
    if (options.customer) {
      state.draftBill.customerId = options.customer.id || '';
      state.draftBill.customerName = options.customer.name || '';
      state.draftBill.customerPhone = options.customer.phone || '';
      state.draftBill.customerAddress = options.customer.address || '';
    }
    await MKS.db.clearDraftBill();
    notify('draft');
  }

  async function loadDuplicateBill(sourceBill) {
    state.draftBill = {
      customerId: sourceBill.customerId || '',
      customerName: sourceBill.customerName || '',
      customerPhone: sourceBill.customerPhone || '',
      customerAddress: sourceBill.customerAddress || '',
      saveCustomer: true,
      applyAdvance: true,
      duplicatedFrom: sourceBill.billNumber,
      customDateKey: '',
      items: (sourceBill.items || []).map((it) => ({
        id: MKS.utils.generateId('item'),
        name: it.name,
        quantity: it.quantity,
        unit: it.unit,
        price: it.price,
        total: MKS.utils.calcItemTotal(it.quantity, it.price)
      })),
      discount: sourceBill.discount || 0,
      additionalCharges: sourceBill.additionalCharges || 0,
      paymentStatus: 'पूरा भुगतान',
      paymentMethod: sourceBill.paymentMethod || state.preferences.defaultPaymentMethod || 'नकद',
      receivedAmount: 0,
      notes: sourceBill.notes || ''
    };
    const totals = MKS.utils.calcBillTotals(state.draftBill);
    state.draftBill.receivedAmount = totals.receivedAmount;
    await persistDraft();
    notify('draft');
  }

  MKS.store = {
    state,
    subscribe,
    notify,
    init,
    refreshAll,
    createEmptyDraft,
    getSalesSummaryForDate,
    persistDraft,
    resetDraft,
    loadDuplicateBill
  };
})(window.MKS = window.MKS || {});
