/* ==========================================================
   js/db.js — स्थायी IndexedDB (v2): बिल, ग्राहक, उधारी खाता (Ledger), उत्पाद और बैकअप
   ========================================================== */
'use strict';

(function (MKS) {
  const DB_NAME = 'MalviKiranaDB';
  const DB_VERSION = 2;

  const STARTER_PRODUCTS = [
    { name: 'आटा', unit: 'किलो', price: 35, usageCount: 25 },
    { name: 'बासमती चावल', unit: 'किलो', price: 90, usageCount: 20 },
    { name: 'चावल', unit: 'किलो', price: 48, usageCount: 22 },
    { name: 'अरहर दाल', unit: 'किलो', price: 145, usageCount: 19 },
    { name: 'मूंग दाल', unit: 'किलो', price: 120, usageCount: 14 },
    { name: 'चना दाल', unit: 'किलो', price: 85, usageCount: 15 },
    { name: 'सरसों तेल', unit: 'लीटर', price: 150, usageCount: 24 },
    { name: 'रिफाइंड तेल', unit: 'लीटर', price: 135, usageCount: 18 },
    { name: 'देसी घी', unit: 'किलो', price: 620, usageCount: 10 },
    { name: 'चीनी', unit: 'किलो', price: 44, usageCount: 26 },
    { name: 'गुड़', unit: 'किलो', price: 55, usageCount: 12 },
    { name: 'नमक', unit: 'पैकेट', price: 28, usageCount: 23 },
    { name: 'चाय पत्ती', unit: 'पैकेट', price: 120, usageCount: 21 },
    { name: 'साबुन', unit: 'पीस', price: 35, usageCount: 20 },
    { name: 'कपड़े का साबुन', unit: 'पीस', price: 15, usageCount: 16 },
    { name: 'डिटर्जेंट पाउडर', unit: 'किलो', price: 95, usageCount: 15 },
    { name: 'हल्दी पाउडर', unit: 'ग्राम', price: 30, usageCount: 13 },
    { name: 'लाल मिर्च पाउडर', unit: 'ग्राम', price: 38, usageCount: 13 },
    { name: 'धनिया पाउडर', unit: 'ग्राम', price: 28, usageCount: 12 },
    { name: 'जीरा', unit: 'ग्राम', price: 65, usageCount: 11 },
    { name: 'बेसन', unit: 'किलो', price: 95, usageCount: 14 },
    { name: 'सूजी / रवा', unit: 'किलो', price: 52, usageCount: 11 },
    { name: 'मैदा', unit: 'किलो', price: 44, usageCount: 10 },
    { name: 'पोहा', unit: 'किलो', price: 54, usageCount: 14 },
    { name: 'दूध', unit: 'लीटर', price: 62, usageCount: 18 },
    { name: 'बिस्कुट', unit: 'पैकेट', price: 10, usageCount: 20 },
    { name: 'नूडल्स / मैगी', unit: 'पैकेट', price: 14, usageCount: 15 },
    { name: 'टूथपेस्ट', unit: 'पीस', price: 60, usageCount: 11 },
    { name: 'नारियल तेल', unit: 'मिलीलीटर', price: 85, usageCount: 10 },
    { name: 'माचिस', unit: 'पैकेट', price: 12, usageCount: 14 },
    { name: 'अगरबत्ती', unit: 'पैकेट', price: 25, usageCount: 12 },
    { name: 'आलू', unit: 'किलो', price: 30, usageCount: 17 },
    { name: 'प्याज', unit: 'किलो', price: 40, usageCount: 17 },
    { name: 'केला', unit: 'दर्जन', price: 50, usageCount: 10 },
    { name: 'आटा बोरी (25 किलो)', unit: 'बोरी', price: 850, usageCount: 9 }
  ];

  let dbPromise = null;

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB अनुरोध विफल'));
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB लेनदेन विफल'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB लेनदेन रद्द'));
    });
  }

  function openDatabase() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('इस ब्राउज़र में IndexedDB उपलब्ध नहीं है।'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        if (!db.objectStoreNames.contains('bills')) {
          const billStore = db.createObjectStore('bills', { keyPath: 'id' });
          billStore.createIndex('billNumber', 'billNumber', { unique: true });
          billStore.createIndex('dateKey', 'dateKey', { unique: false });
          billStore.createIndex('customerId', 'customerId', { unique: false });
          billStore.createIndex('createdAt', 'createdAt', { unique: false });
        }

        if (!db.objectStoreNames.contains('customers')) {
          const custStore = db.createObjectStore('customers', { keyPath: 'id' });
          custStore.createIndex('name', 'name', { unique: false });
          custStore.createIndex('phone', 'phone', { unique: false });
        }

        if (!db.objectStoreNames.contains('products')) {
          const prodStore = db.createObjectStore('products', { keyPath: 'id' });
          prodStore.createIndex('nameNorm', 'nameNorm', { unique: true });
          prodStore.createIndex('usageCount', 'usageCount', { unique: false });
        }

        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains('ledger')) {
          const ledgerStore = db.createObjectStore('ledger', { keyPath: 'id' });
          ledgerStore.createIndex('refNumber', 'refNumber', { unique: true });
          ledgerStore.createIndex('customerId', 'customerId', { unique: false });
          ledgerStore.createIndex('dateKey', 'dateKey', { unique: false });
          ledgerStore.createIndex('createdAt', 'createdAt', { unique: false });
          ledgerStore.createIndex('type', 'type', { unique: false });
          ledgerStore.createIndex('billId', 'billId', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('डेटाबेस खोलने में त्रुटि'));
    });

    return dbPromise;
  }

  async function requestPersistentStorage() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        await navigator.storage.persist();
      }
    } catch (_) {}
  }

  async function init() {
    const db = await openDatabase();
    await requestPersistentStorage();

    const tx = db.transaction(['settings', 'products', 'meta', 'bills', 'ledger', 'customers'], 'readwrite');
    const settingsStore = tx.objectStore('settings');
    const prodStore = tx.objectStore('products');
    const metaStore = tx.objectStore('meta');
    const billStore = tx.objectStore('bills');
    const ledgerStore = tx.objectStore('ledger');
    const custStore = tx.objectStore('customers');

    const existingShop = await reqToPromise(settingsStore.get('shopInfo'));
    if (!existingShop) {
      settingsStore.put({ key: 'shopInfo', value: { ...MKS.utils.DEFAULT_SHOP_INFO } });
    }

    const existingPrefs = await reqToPromise(settingsStore.get('preferences'));
    if (!existingPrefs) {
      settingsStore.put({
        key: 'preferences',
        value: {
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
        }
      });
    }

    const seededFlag = await reqToPromise(metaStore.get('starterSeeded'));
    if (!seededFlag) {
      const existingCount = await reqToPromise(prodStore.count());
      if (existingCount === 0) {
        const now = new Date().toISOString();
        for (const p of STARTER_PRODUCTS) {
          prodStore.put({
            id: MKS.utils.generateId('prod'),
            name: p.name,
            nameNorm: MKS.utils.normalizeText(p.name),
            unit: p.unit,
            price: MKS.utils.round2(p.price),
            usageCount: p.usageCount || 1,
            updatedAt: now
          });
        }
      }
      metaStore.put({ key: 'starterSeeded', value: true });
    }

    const counterRec = await reqToPromise(metaStore.get('billCounter'));
    if (!counterRec) {
      metaStore.put({ key: 'billCounter', value: 0 });
    }

    const txnCounterRec = await reqToPromise(metaStore.get('txnCounter'));
    if (!txnCounterRec) {
      metaStore.put({ key: 'txnCounter', value: 0 });
    }

    // पुराने v1 बिलों को बिना डुप्लिकेट किए ledger में सिंक करें
    const migratedV2 = await reqToPromise(metaStore.get('ledgerMigratedV2'));
    if (!migratedV2) {
      const allBills = await reqToPromise(billStore.getAll());
      const allTxns = await reqToPromise(ledgerStore.getAll());
      const existingBillIds = new Set(allTxns.filter((t) => t.billId).map((t) => t.billId));
      const touchedCustomers = new Set();

      for (const bill of allBills) {
        if (!bill || bill.status === 'CANCELLED') continue;
        if (!bill.customerId) continue;
        const unpaid = MKS.utils.round2(bill.dueAmount);
        if (unpaid > 0 && !existingBillIds.has(bill.id)) {
          const refInfo = await computeNextTxnRefInTx(tx);
          ledgerStore.put({
            id: MKS.utils.generateId('txn'),
            refNumber: refInfo.refNumber,
            customerId: bill.customerId,
            type: MKS.utils.TXN_TYPES.BILL_CREDIT,
            billId: bill.id,
            billNumber: bill.billNumber,
            dateKey: bill.dateKey || MKS.utils.getLocalDateKey(new Date(bill.createdAt)),
            createdAt: bill.createdAt,
            description: `किराना बिल (${bill.billNumber})`,
            notes: bill.notes || '',
            paymentMethod: bill.paymentMethod || 'नकद',
            creditAmount: unpaid,
            paidAmount: 0,
            status: 'ACTIVE'
          });
          touchedCustomers.add(bill.customerId);
        }
      }

      const allCust = await reqToPromise(custStore.getAll());
      for (const c of allCust) {
        if (touchedCustomers.has(c.id) || c.currentBalance === undefined) {
          await recalculateCustomerInTx(custStore, billStore, ledgerStore, c.id);
        }
      }

      metaStore.put({ key: 'ledgerMigratedV2', value: true });
    }

    await txDone(tx);
    return true;
  }

  async function getAll(storeName) {
    const db = await openDatabase();
    const tx = db.transaction(storeName, 'readonly');
    const result = await reqToPromise(tx.objectStore(storeName).getAll());
    await txDone(tx);
    return result || [];
  }

  async function getByKey(storeName, key) {
    const db = await openDatabase();
    const tx = db.transaction(storeName, 'readonly');
    const result = await reqToPromise(tx.objectStore(storeName).get(key));
    await txDone(tx);
    return result || null;
  }

  async function putRecord(storeName, record) {
    const db = await openDatabase();
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    await txDone(tx);
    return record;
  }

  async function deleteRecord(storeName, key) {
    const db = await openDatabase();
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    await txDone(tx);
  }

  async function getSettings() {
    const shopRec = await getByKey('settings', 'shopInfo');
    const prefsRec = await getByKey('settings', 'preferences');
    return {
      shopInfo: { ...MKS.utils.DEFAULT_SHOP_INFO, ...(shopRec ? shopRec.value : {}) },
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
        whatsappTemplateName: 'malvi_kirana_bill',
        ...(prefsRec ? prefsRec.value : {})
      }
    };
  }

  async function saveShopInfo(shopInfo) {
    const current = (await getSettings()).shopInfo;
    const merged = { ...current, ...shopInfo };
    const clean = {
      name: String(merged.name || '').trim() || MKS.utils.DEFAULT_SHOP_INFO.name,
      tagline: String(merged.tagline || '').trim() || MKS.utils.DEFAULT_SHOP_INFO.tagline,
      address: String(merged.address || '').trim() || MKS.utils.DEFAULT_SHOP_INFO.address,
      phone: String(merged.phone || '').trim() || MKS.utils.DEFAULT_SHOP_INFO.phone,
      udyamNumber: String(merged.udyamNumber || '').trim(),
      upiId: String(merged.upiId || '').trim(),
      upiNumber: String(merged.upiNumber || '').trim() || MKS.utils.DEFAULT_SHOP_INFO.upiNumber,
      upiMerchantName: String(merged.upiMerchantName || '').trim() || MKS.utils.DEFAULT_SHOP_INFO.upiMerchantName,
      billPrefix: (String(merged.billPrefix || 'MKS').trim().toUpperCase() || 'MKS').slice(0, 8),
      footerNote: String(merged.footerNote || '').trim() || MKS.utils.DEFAULT_SHOP_INFO.footerNote,
      signatureLabel: String(merged.signatureLabel || '').trim() || MKS.utils.DEFAULT_SHOP_INFO.signatureLabel
    };
    await putRecord('settings', { key: 'shopInfo', value: clean });
    return clean;
  }

  async function savePreferences(prefs) {
    const current = (await getSettings()).preferences;
    const next = { ...current, ...prefs };
    await putRecord('settings', { key: 'preferences', value: next });
    return next;
  }

  async function computeNextCounterValue(tx, prefix) {
    const metaStore = tx.objectStore('meta');
    const billStore = tx.objectStore('bills');

    const counterRec = await reqToPromise(metaStore.get('billCounter'));
    const allBills = await reqToPromise(billStore.getAll());

    let maxCounter = counterRec ? Number(counterRec.value) || 0 : 0;
    const existingSet = new Set();
    for (const b of allBills) {
      existingSet.add(b.billNumber);
      const n = MKS.utils.extractBillCounter(b.billNumber);
      if (n > maxCounter) maxCounter = n;
    }

    let nextNum = maxCounter + 1;
    let candidate = MKS.utils.formatBillNumber(prefix, nextNum);
    while (existingSet.has(candidate)) {
      nextNum += 1;
      candidate = MKS.utils.formatBillNumber(prefix, nextNum);
    }
    return { nextNum, billNumber: candidate };
  }

  async function computeNextTxnRefInTx(tx) {
    const metaStore = tx.objectStore('meta');
    const ledgerStore = tx.objectStore('ledger');

    const counterRec = await reqToPromise(metaStore.get('txnCounter'));
    const allTxns = await reqToPromise(ledgerStore.getAll());

    let maxCounter = counterRec ? Number(counterRec.value) || 0 : 0;
    const existingSet = new Set();
    for (const t of allTxns) {
      if (t.refNumber) {
        existingSet.add(t.refNumber);
        const n = MKS.utils.extractBillCounter(t.refNumber);
        if (n > maxCounter) maxCounter = n;
      }
    }

    let nextNum = maxCounter + 1;
    let candidate = MKS.utils.formatTxnRef(nextNum);
    while (existingSet.has(candidate)) {
      nextNum += 1;
      candidate = MKS.utils.formatTxnRef(nextNum);
    }
    metaStore.put({ key: 'txnCounter', value: nextNum });
    return { nextNum, refNumber: candidate };
  }

  async function peekNextBillNumber(prefix = 'MKS') {
    const db = await openDatabase();
    const tx = db.transaction(['meta', 'bills'], 'readonly');
    const res = await computeNextCounterValue(tx, prefix);
    await txDone(tx);
    return res.billNumber;
  }

  async function recalculateCustomerInTx(custStore, billStore, ledgerStore, customerId) {
    if (!customerId) return null;
    const cust = await reqToPromise(custStore.get(customerId));
    if (!cust) return null;

    const bills = await reqToPromise(billStore.index('customerId').getAll(customerId));
    const txns = await reqToPromise(ledgerStore.index('customerId').getAll(customerId));

    let totalPurchasesPaise = 0;
    let activeBillCount = 0;
    let lastPurchaseDate = '';

    for (const b of bills) {
      if (b.status === 'CANCELLED') continue;
      activeBillCount += 1;
      totalPurchasesPaise += MKS.utils.toPaise(b.finalAmount);
      if (!lastPurchaseDate || new Date(b.createdAt) > new Date(lastPurchaseDate)) {
        lastPurchaseDate = b.createdAt;
      }
    }

    let totalCreditPaise = 0;
    let totalPaidPaise = 0;
    for (const t of txns) {
      totalCreditPaise += MKS.utils.toPaise(t.creditAmount);
      totalPaidPaise += MKS.utils.toPaise(t.paidAmount);
    }

    const netPaise = totalCreditPaise - totalPaidPaise;
    const currentBalancePaise = Math.max(0, netPaise);
    const advanceBalancePaise = Math.max(0, -netPaise);

    cust.totalPurchases = MKS.utils.fromPaise(totalPurchasesPaise);
    cust.totalCredit = MKS.utils.fromPaise(totalCreditPaise);
    cust.totalPaid = MKS.utils.fromPaise(totalPaidPaise);
    cust.totalDue = MKS.utils.fromPaise(currentBalancePaise);
    cust.currentBalance = MKS.utils.fromPaise(currentBalancePaise);
    cust.advanceBalance = MKS.utils.fromPaise(advanceBalancePaise);
    cust.billCount = activeBillCount;
    cust.lastPurchaseDate = lastPurchaseDate;
    cust.updatedAt = new Date().toISOString();

    custStore.put(cust);
    return cust;
  }

  async function resolveOrCreateCustomerInTx(custStore, { customerId, name, phone, address, allowCreate = true }) {
    const cleanName = String(name || '').trim();
    const cleanPhone = String(phone || '').trim();
    const cleanAddr = String(address || '').trim();
    const normPhone = MKS.utils.normalizeIndianPhone(cleanPhone);

    if (customerId) {
      const existing = await reqToPromise(custStore.get(customerId));
      if (existing) {
        if (cleanName) existing.name = cleanName;
        if (cleanPhone) existing.phone = cleanPhone;
        if (cleanAddr) existing.address = cleanAddr;
        custStore.put(existing);
        return existing;
      }
    }

    if (!cleanName && !cleanPhone) return null;

    const allCust = await reqToPromise(custStore.getAll());
    const matched = allCust.find((c) => {
      if (cleanPhone) {
        const cp = MKS.utils.normalizeIndianPhone(c.phone);
        if (normPhone.valid && cp.valid && normPhone.tenDigit === cp.tenDigit) return true;
        if (c.phone && c.phone.trim() === cleanPhone) return true;
      }
      if (cleanName && !cleanPhone && MKS.utils.normalizeText(c.name) === MKS.utils.normalizeText(cleanName)) {
        return true;
      }
      return false;
    });

    if (matched) {
      if (cleanAddr && !matched.address) matched.address = cleanAddr;
      if (cleanName && !matched.name) matched.name = cleanName;
      if (cleanPhone && !matched.phone) matched.phone = cleanPhone;
      custStore.put(matched);
      return matched;
    }

    if (!allowCreate) return null;

    const nowIso = new Date().toISOString();
    const created = {
      id: MKS.utils.generateId('cust'),
      name: cleanName || `ग्राहक (${cleanPhone})`,
      phone: cleanPhone,
      address: cleanAddr,
      totalPurchases: 0,
      totalCredit: 0,
      totalPaid: 0,
      totalDue: 0,
      currentBalance: 0,
      advanceBalance: 0,
      billCount: 0,
      lastPurchaseDate: '',
      createdAt: nowIso,
      updatedAt: nowIso
    };
    custStore.put(created);
    return created;
  }

  async function saveBillAtomic(billPayload, options = { autoLearnProducts: true }) {
    const db = await openDatabase();
    const settings = await getSettings();
    const prefix = settings.shopInfo.billPrefix || 'MKS';

    const tx = db.transaction(['bills', 'customers', 'products', 'meta', 'ledger'], 'readwrite');
    const billStore = tx.objectStore('bills');
    const custStore = tx.objectStore('customers');
    const prodStore = tx.objectStore('products');
    const metaStore = tx.objectStore('meta');
    const ledgerStore = tx.objectStore('ledger');

    const custName = String(billPayload.customerName || '').trim();
    const custPhone = String(billPayload.customerPhone || '').trim();
    const custAddress = String(billPayload.customerAddress || '').trim();

    let customer = null;
    const unpaidAmountInitial = MKS.utils.round2(
      Math.max(0, MKS.utils.parseNum(billPayload.finalAmount) - MKS.utils.parseNum(billPayload.receivedAmount))
    );

    if (billPayload.customerId || ((custName || custPhone) && billPayload.saveCustomer !== false)) {
      customer = await resolveOrCreateCustomerInTx(custStore, {
        customerId: billPayload.customerId,
        name: custName,
        phone: custPhone,
        address: custAddress,
        allowCreate: true
      });
    } else if (unpaidAmountInitial > 0 && (custName || custPhone)) {
      customer = await resolveOrCreateCustomerInTx(custStore, {
        name: custName,
        phone: custPhone,
        address: custAddress,
        allowCreate: true
      });
    }

    const customerId = customer ? customer.id : '';

    // अग्रिम समायोजन (यदि ग्राहक के पास अग्रिम शेष है और दुकानदार ने लागू किया है)
    const finalAmt = MKS.utils.round2(billPayload.finalAmount);
    const paidAtCounter = MKS.utils.round2(Math.min(finalAmt, Math.max(0, MKS.utils.parseNum(billPayload.receivedAmount))));
    const unpaidAtCounter = MKS.utils.round2(Math.max(0, finalAmt - paidAtCounter));

    let advanceApplied = 0;
    if (customer && billPayload.applyAdvance && unpaidAtCounter > 0) {
      const availAdvance = MKS.utils.round2(customer.advanceBalance || 0);
      advanceApplied = MKS.utils.round2(Math.min(availAdvance, unpaidAtCounter));
    }

    const totalSettled = MKS.utils.round2(paidAtCounter + advanceApplied);
    const dueAfterAdvance = MKS.utils.round2(Math.max(0, finalAmt - totalSettled));

    let finalStatus = billPayload.paymentStatus;
    if (dueAfterAdvance === 0) {
      finalStatus = 'पूरा भुगतान';
    } else if (totalSettled > 0) {
      finalStatus = 'आंशिक भुगतान';
    } else {
      finalStatus = 'उधार';
    }

    const { nextNum, billNumber } = await computeNextCounterValue(tx, prefix);
    metaStore.put({ key: 'billCounter', value: nextNum });

    const createdAt = billPayload.createdAt || new Date().toISOString();
    const dateKey = billPayload.dateKey || MKS.utils.getLocalDateKey(new Date(createdAt));

    const billRecord = {
      id: MKS.utils.generateId('bill'),
      billNumber,
      createdAt,
      dateKey,
      customerId,
      customerName: custName || (customer ? customer.name : ''),
      customerPhone: custPhone || (customer ? customer.phone : ''),
      customerAddress: custAddress || (customer ? customer.address : ''),
      items: billPayload.items.map((it) => ({
        id: it.id || MKS.utils.generateId('item'),
        name: String(it.name || '').trim(),
        quantity: MKS.utils.parseNum(it.quantity),
        unit: it.unit || 'किलो',
        price: MKS.utils.round2(it.price),
        total: MKS.utils.calcItemTotal(it.quantity, it.price)
      })),
      subtotal: MKS.utils.round2(billPayload.subtotal),
      discount: MKS.utils.round2(billPayload.discount),
      additionalCharges: MKS.utils.round2(billPayload.additionalCharges),
      finalAmount: finalAmt,
      paidAtCounter,
      advanceApplied,
      receivedAmount: totalSettled,
      dueAmount: dueAfterAdvance,
      paymentStatus: finalStatus,
      paymentMethod: billPayload.paymentMethod,
      notes: String(billPayload.notes || '').trim(),
      status: 'ACTIVE'
    };

    billStore.put(billRecord);

    // ग्राहक उधारी खाते में बिना दोहराए स्वचालित प्रविष्टि जोड़ें (काउंटर पर बकाया राशि = finalAmt - paidAtCounter)
    if (customerId && unpaidAtCounter > 0) {
      const existingBillTxns = await reqToPromise(ledgerStore.index('billId').getAll(billRecord.id));
      const alreadyPosted = existingBillTxns.some((t) => t.type === MKS.utils.TXN_TYPES.BILL_CREDIT);
      if (!alreadyPosted) {
        const { refNumber } = await computeNextTxnRefInTx(tx);
        ledgerStore.put({
          id: MKS.utils.generateId('txn'),
          refNumber,
          customerId,
          type: MKS.utils.TXN_TYPES.BILL_CREDIT,
          billId: billRecord.id,
          billNumber: billRecord.billNumber,
          dateKey,
          createdAt,
          description: advanceApplied > 0
            ? `किराना बिल (${billRecord.billNumber}) • अग्रिम ₹${advanceApplied.toFixed(2)} समायोजित`
            : `किराना बिल (${billRecord.billNumber})`,
          notes: billRecord.notes,
          paymentMethod: billRecord.paymentMethod,
          creditAmount: unpaidAtCounter,
          paidAmount: 0,
          status: 'ACTIVE'
        });
      }
    }

    if (customerId) {
      await recalculateCustomerInTx(custStore, billStore, ledgerStore, customerId);
    }

    if (options.autoLearnProducts !== false) {
      const prodIndex = prodStore.index('nameNorm');
      const nowIso = new Date().toISOString();
      for (const item of billRecord.items) {
        const norm = MKS.utils.normalizeText(item.name);
        if (!norm) continue;
        const existingProd = await reqToPromise(prodIndex.get(norm));
        if (existingProd) {
          existingProd.unit = item.unit;
          existingProd.price = item.price;
          existingProd.usageCount = (existingProd.usageCount || 0) + 1;
          existingProd.updatedAt = nowIso;
          prodStore.put(existingProd);
        } else {
          prodStore.put({
            id: MKS.utils.generateId('prod'),
            name: item.name,
            nameNorm: norm,
            unit: item.unit,
            price: item.price,
            usageCount: 1,
            updatedAt: nowIso
          });
        }
      }
    }

    await txDone(tx);
    return billRecord;
  }

  async function addDirectUdharAtomic(payload) {
    const amount = MKS.utils.round2(payload.amount);
    if (amount <= 0) throw new Error('उधारी राशि ₹0 से अधिक होनी चाहिए।');

    const db = await openDatabase();
    const tx = db.transaction(['customers', 'bills', 'ledger', 'meta'], 'readwrite');
    const custStore = tx.objectStore('customers');
    const billStore = tx.objectStore('bills');
    const ledgerStore = tx.objectStore('ledger');

    const customer = await resolveOrCreateCustomerInTx(custStore, {
      customerId: payload.customerId,
      name: payload.customerName,
      phone: payload.customerPhone,
      address: payload.customerAddress,
      allowCreate: true
    });

    if (!customer) {
      throw new Error('कृपया ग्राहक का नाम या मोबाइल नंबर दर्ज करें।');
    }

    // डुप्लिकेट सबमिट से बचाव (clientRequestId यदि दिया गया हो)
    if (payload.clientRequestId) {
      const existingCustTxns = await reqToPromise(ledgerStore.index('customerId').getAll(customer.id));
      const dup = existingCustTxns.find((t) => t.clientRequestId && t.clientRequestId === payload.clientRequestId);
      if (dup) {
        await txDone(tx);
        return { customer, transaction: dup, duplicate: true };
      }
    }

    const { refNumber } = await computeNextTxnRefInTx(tx);
    const nowIso = new Date().toISOString();
    const dateKey = payload.dateKey || MKS.utils.getLocalDateKey();

    const txn = {
      id: MKS.utils.generateId('txn'),
      refNumber,
      clientRequestId: payload.clientRequestId || '',
      customerId: customer.id,
      type: MKS.utils.TXN_TYPES.DIRECT_CREDIT,
      billId: '',
      billNumber: '',
      dateKey,
      createdAt: payload.createdAt || nowIso,
      description: String(payload.description || '').trim() || 'सीधे जोड़ी गई उधारी',
      notes: String(payload.notes || '').trim(),
      paymentMethod: '',
      creditAmount: amount,
      paidAmount: 0,
      status: 'ACTIVE'
    };

    ledgerStore.put(txn);
    const updatedCustomer = await recalculateCustomerInTx(custStore, billStore, ledgerStore, customer.id);

    await txDone(tx);
    return { customer: updatedCustomer, transaction: txn };
  }

  async function collectPaymentAtomic(payload) {
    const amount = MKS.utils.round2(payload.amount);
    if (amount <= 0) throw new Error('जमा राशि ₹0 से अधिक होनी चाहिए।');
    if (!payload.customerId) throw new Error('ग्राहक चयन आवश्यक है।');

    const db = await openDatabase();
    const tx = db.transaction(['customers', 'bills', 'ledger', 'meta'], 'readwrite');
    const custStore = tx.objectStore('customers');
    const billStore = tx.objectStore('bills');
    const ledgerStore = tx.objectStore('ledger');

    const customerBefore = await recalculateCustomerInTx(custStore, billStore, ledgerStore, payload.customerId);
    if (!customerBefore) throw new Error('ग्राहक नहीं मिला।');

    if (payload.clientRequestId) {
      const existingCustTxns = await reqToPromise(ledgerStore.index('customerId').getAll(customerBefore.id));
      const dup = existingCustTxns.find((t) => t.clientRequestId && t.clientRequestId === payload.clientRequestId);
      if (dup) {
        await txDone(tx);
        return { customer: customerBefore, transaction: dup, duplicate: true };
      }
    }

    const previousBalance = MKS.utils.round2(customerBefore.currentBalance || 0);
    if (!payload.allowAdvance && MKS.utils.toPaise(amount) > MKS.utils.toPaise(previousBalance)) {
      throw new Error(
        `जमा राशि (${MKS.utils.formatINR(amount, true)}) वर्तमान बकाया (${MKS.utils.formatINR(previousBalance, true)}) से अधिक है। अग्रिम भुगतान विकल्प चुनें।`
      );
    }

    const { refNumber } = await computeNextTxnRefInTx(tx);
    const nowIso = new Date().toISOString();
    const dateKey = payload.dateKey || MKS.utils.getLocalDateKey();
    const method = payload.paymentMethod || 'नकद';

    const txn = {
      id: MKS.utils.generateId('txn'),
      refNumber,
      clientRequestId: payload.clientRequestId || '',
      customerId: customerBefore.id,
      type: MKS.utils.TXN_TYPES.PAYMENT,
      billId: payload.billId || '',
      billNumber: payload.billNumber || '',
      dateKey,
      createdAt: payload.createdAt || nowIso,
      description: `${method} भुगतान जमा`,
      notes: String(payload.notes || '').trim(),
      paymentMethod: method,
      creditAmount: 0,
      paidAmount: amount,
      status: 'ACTIVE'
    };

    ledgerStore.put(txn);

    // यदि किसी विशेष बिल से भुगतान जुड़ा है तो बिल का स्टेटस भी सिंक करें
    if (payload.billId) {
      const bill = await reqToPromise(billStore.get(payload.billId));
      if (bill) {
        const finalPaise = MKS.utils.toPaise(bill.finalAmount);
        const newRecvPaise = Math.min(finalPaise, MKS.utils.toPaise(bill.receivedAmount) + MKS.utils.toPaise(amount));
        const newDuePaise = Math.max(0, finalPaise - newRecvPaise);
        bill.receivedAmount = MKS.utils.fromPaise(newRecvPaise);
        bill.dueAmount = MKS.utils.fromPaise(newDuePaise);
        bill.paymentStatus = newDuePaise === 0 ? 'पूरा भुगतान' : (newRecvPaise > 0 ? 'आंशिक भुगतान' : 'उधार');
        bill.paymentMethod = method;
        bill.updatedAt = nowIso;
        billStore.put(bill);
      }
    }

    const customerAfter = await recalculateCustomerInTx(custStore, billStore, ledgerStore, customerBefore.id);
    await txDone(tx);

    return {
      customer: customerAfter,
      transaction: txn,
      previousBalance,
      newBalance: customerAfter.currentBalance,
      newAdvance: customerAfter.advanceBalance
    };
  }

  async function addAdjustmentAtomic(payload) {
    if (!payload.customerId) throw new Error('ग्राहक चयन आवश्यक है।');
    const reason = String(payload.reason || '').trim();
    if (!reason) throw new Error('सुधार का कारण लिखना अनिवार्य है।');

    const creditDelta = MKS.utils.round2(payload.creditDelta || 0);
    const paidDelta = MKS.utils.round2(payload.paidDelta || 0);
    if (creditDelta === 0 && paidDelta === 0) {
      throw new Error('सुधार राशि 0 नहीं हो सकती।');
    }

    const db = await openDatabase();
    const tx = db.transaction(['customers', 'bills', 'ledger', 'meta'], 'readwrite');
    const custStore = tx.objectStore('customers');
    const billStore = tx.objectStore('bills');
    const ledgerStore = tx.objectStore('ledger');

    const cust = await reqToPromise(custStore.get(payload.customerId));
    if (!cust) throw new Error('ग्राहक नहीं मिला।');

    const { refNumber } = await computeNextTxnRefInTx(tx);
    const nowIso = new Date().toISOString();
    const txn = {
      id: MKS.utils.generateId('txn'),
      refNumber,
      customerId: cust.id,
      type: MKS.utils.TXN_TYPES.ADJUSTMENT,
      billId: '',
      billNumber: '',
      dateKey: payload.dateKey || MKS.utils.getLocalDateKey(),
      createdAt: nowIso,
      description: `सुधार / समायोजन: ${reason}`,
      notes: payload.auditOfTxnRef ? `संदर्भ: ${payload.auditOfTxnRef}` : '',
      auditOfTxnId: payload.auditOfTxnId || '',
      adjustmentReason: reason,
      paymentMethod: '',
      creditAmount: creditDelta,
      paidAmount: paidDelta,
      status: 'ACTIVE'
    };

    ledgerStore.put(txn);
    const updatedCustomer = await recalculateCustomerInTx(custStore, billStore, ledgerStore, cust.id);
    await txDone(tx);
    return { customer: updatedCustomer, transaction: txn };
  }

  async function getCustomerLedgerWithBalances(customerId) {
    const db = await openDatabase();
    const tx = db.transaction('ledger', 'readonly');
    const txns = await reqToPromise(tx.objectStore('ledger').index('customerId').getAll(customerId));
    await txDone(tx);

    txns.sort((a, b) => {
      const da = a.dateKey || '';
      const dbKey = b.dateKey || '';
      if (da !== dbKey) return da.localeCompare(dbKey);
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      if (ta !== tb) return ta - tb;
      return String(a.refNumber || '').localeCompare(String(b.refNumber || ''));
    });

    let runningPaise = 0;
    return txns.map((t) => {
      runningPaise += MKS.utils.toPaise(t.creditAmount) - MKS.utils.toPaise(t.paidAmount);
      return {
        ...t,
        runningBalance: MKS.utils.fromPaise(runningPaise)
      };
    });
  }

  async function updateBillPayment(billId, newReceivedAmount, paymentMethod) {
    const db = await openDatabase();
    const tx = db.transaction(['bills', 'customers', 'ledger', 'meta'], 'readwrite');
    const billStore = tx.objectStore('bills');
    const custStore = tx.objectStore('customers');
    const ledgerStore = tx.objectStore('ledger');

    const bill = await reqToPromise(billStore.get(billId));
    if (!bill) throw new Error('बिल नहीं मिला।');

    const finalPaise = MKS.utils.toPaise(bill.finalAmount);
    const oldRecvPaise = MKS.utils.toPaise(bill.receivedAmount);
    const recvPaise = Math.min(finalPaise, Math.max(0, MKS.utils.toPaise(newReceivedAmount)));
    const deltaPaise = recvPaise - oldRecvPaise;
    const duePaise = Math.max(0, finalPaise - recvPaise);

    bill.receivedAmount = MKS.utils.fromPaise(recvPaise);
    bill.dueAmount = MKS.utils.fromPaise(duePaise);
    if (duePaise === 0) bill.paymentStatus = 'पूरा भुगतान';
    else if (recvPaise > 0) bill.paymentStatus = 'आंशिक भुगतान';
    else bill.paymentStatus = 'उधार';

    if (paymentMethod) bill.paymentMethod = paymentMethod;
    bill.updatedAt = new Date().toISOString();
    billStore.put(bill);

    // यदि ग्राहक जुड़ा है और अतिरिक्त भुगतान हुआ है, तो लेजर में PAYMENT प्रविष्टि जोड़ें (कोई साइलेंट बदलाव नहीं!)
    if (bill.customerId && deltaPaise !== 0) {
      const { refNumber } = await computeNextTxnRefInTx(tx);
      const nowIso = new Date().toISOString();
      ledgerStore.put({
        id: MKS.utils.generateId('txn'),
        refNumber,
        customerId: bill.customerId,
        type: deltaPaise > 0 ? MKS.utils.TXN_TYPES.PAYMENT : MKS.utils.TXN_TYPES.ADJUSTMENT,
        billId: bill.id,
        billNumber: bill.billNumber,
        dateKey: MKS.utils.getLocalDateKey(),
        createdAt: nowIso,
        description: deltaPaise > 0
          ? `बिल ${bill.billNumber} भुगतान जमा (${bill.paymentMethod})`
          : `बिल ${bill.billNumber} भुगतान सुधार`,
        notes: '',
        paymentMethod: bill.paymentMethod,
        creditAmount: 0,
        paidAmount: MKS.utils.fromPaise(deltaPaise),
        status: 'ACTIVE'
      });
      await recalculateCustomerInTx(custStore, billStore, ledgerStore, bill.customerId);
    }

    await txDone(tx);
    return bill;
  }

  async function deleteBill(billId) {
    const db = await openDatabase();
    const tx = db.transaction(['bills', 'customers', 'ledger', 'meta'], 'readwrite');
    const billStore = tx.objectStore('bills');
    const custStore = tx.objectStore('customers');
    const ledgerStore = tx.objectStore('ledger');

    const bill = await reqToPromise(billStore.get(billId));
    if (!bill) {
      await txDone(tx);
      return;
    }

    // यदि बिल से उधारी जुड़ी थी तो ऑडिट ट्रेल के रूप में समायोजन प्रविष्टि जोड़ें (वित्तीय रिकॉर्ड गुम न हो)
    if (bill.customerId) {
      const linkedTxns = await reqToPromise(ledgerStore.index('billId').getAll(bill.id));
      let netBillCreditPaise = 0;
      for (const t of linkedTxns) {
        netBillCreditPaise += MKS.utils.toPaise(t.creditAmount) - MKS.utils.toPaise(t.paidAmount);
      }
      if (netBillCreditPaise !== 0) {
        const { refNumber } = await computeNextTxnRefInTx(tx);
        ledgerStore.put({
          id: MKS.utils.generateId('txn'),
          refNumber,
          customerId: bill.customerId,
          type: MKS.utils.TXN_TYPES.ADJUSTMENT,
          billId: bill.id,
          billNumber: bill.billNumber,
          dateKey: MKS.utils.getLocalDateKey(),
          createdAt: new Date().toISOString(),
          description: `सुधार: बिल ${bill.billNumber} हटाया गया`,
          notes: 'बिल हटाने पर स्वचालित ऑडिट समायोजन',
          adjustmentReason: `बिल ${bill.billNumber} हटाया गया`,
          paymentMethod: '',
          creditAmount: MKS.utils.fromPaise(-netBillCreditPaise),
          paidAmount: 0,
          status: 'ACTIVE'
        });
      }
    }

    billStore.delete(billId);
    if (bill.customerId) {
      await recalculateCustomerInTx(custStore, billStore, ledgerStore, bill.customerId);
    }
    await txDone(tx);
  }

  async function saveCustomer(custData) {
    const db = await openDatabase();
    const tx = db.transaction(['customers', 'bills', 'ledger'], 'readwrite');
    const custStore = tx.objectStore('customers');
    const billStore = tx.objectStore('bills');
    const ledgerStore = tx.objectStore('ledger');

    const nowIso = new Date().toISOString();
    let record;
    if (custData.id) {
      const existing = await reqToPromise(custStore.get(custData.id));
      record = {
        ...(existing || {}),
        id: custData.id,
        name: String(custData.name || '').trim(),
        phone: String(custData.phone || '').trim(),
        address: String(custData.address || '').trim(),
        updatedAt: nowIso
      };
    } else {
      record = {
        id: MKS.utils.generateId('cust'),
        name: String(custData.name || '').trim(),
        phone: String(custData.phone || '').trim(),
        address: String(custData.address || '').trim(),
        totalPurchases: 0,
        totalCredit: 0,
        totalPaid: 0,
        totalDue: 0,
        currentBalance: 0,
        advanceBalance: 0,
        billCount: 0,
        lastPurchaseDate: '',
        createdAt: nowIso,
        updatedAt: nowIso
      };
    }

    custStore.put(record);
    if (custData.id) {
      await recalculateCustomerInTx(custStore, billStore, ledgerStore, record.id);
    }
    await txDone(tx);
    return record;
  }

  async function deleteCustomer(customerId) {
    const db = await openDatabase();
    const tx = db.transaction(['customers', 'bills', 'ledger'], 'readwrite');
    const custStore = tx.objectStore('customers');
    const billStore = tx.objectStore('bills');

    const cust = await reqToPromise(custStore.get(customerId));
    if (cust && MKS.utils.round2(cust.currentBalance || cust.totalDue || 0) > 0) {
      throw new Error('जिस ग्राहक पर उधारी बकाया है उसे सीधे नहीं हटाया जा सकता। पहले भुगतान दर्ज करें या समायोजन करें।');
    }

    custStore.delete(customerId);

    const bills = await reqToPromise(billStore.index('customerId').getAll(customerId));
    for (const b of bills) {
      b.customerId = '';
      billStore.put(b);
    }

    await txDone(tx);
  }

  async function saveProduct(prodData) {
    const db = await openDatabase();
    const tx = db.transaction('products', 'readwrite');
    const prodStore = tx.objectStore('products');
    const name = String(prodData.name || '').trim();
    const norm = MKS.utils.normalizeText(name);
    if (!norm) throw new Error('सामान का नाम आवश्यक है।');

    const nowIso = new Date().toISOString();
    let record;
    if (prodData.id) {
      const existing = await reqToPromise(prodStore.get(prodData.id));
      record = {
        ...(existing || {}),
        id: prodData.id,
        name,
        nameNorm: norm,
        unit: prodData.unit || 'किलो',
        price: MKS.utils.round2(prodData.price),
        usageCount: existing ? existing.usageCount : 1,
        updatedAt: nowIso
      };
    } else {
      const existingByName = await reqToPromise(prodStore.index('nameNorm').get(norm));
      if (existingByName) {
        record = {
          ...existingByName,
          name,
          unit: prodData.unit || existingByName.unit,
          price: MKS.utils.round2(prodData.price),
          updatedAt: nowIso
        };
      } else {
        record = {
          id: MKS.utils.generateId('prod'),
          name,
          nameNorm: norm,
          unit: prodData.unit || 'किलो',
          price: MKS.utils.round2(prodData.price),
          usageCount: 1,
          updatedAt: nowIso
        };
      }
    }

    prodStore.put(record);
    await txDone(tx);
    return record;
  }

  async function deleteProduct(productId) {
    await deleteRecord('products', productId);
  }

  async function saveDraftBill(draft) {
    await putRecord('meta', { key: 'draftBill', value: draft });
  }

  async function getDraftBill() {
    const rec = await getByKey('meta', 'draftBill');
    return rec ? rec.value : null;
  }

  async function clearDraftBill() {
    await deleteRecord('meta', 'draftBill');
  }

  async function exportAllData() {
    const [bills, customers, ledger, products, settingsRecs, metaRecs] = await Promise.all([
      getAll('bills'),
      getAll('customers'),
      getAll('ledger'),
      getAll('products'),
      getAll('settings'),
      getAll('meta')
    ]);

    const counterRec = metaRecs.find((m) => m.key === 'billCounter');
    const txnCounterRec = metaRecs.find((m) => m.key === 'txnCounter');
    return {
      app: 'MALVI_KIRANA_STORE_BILLING',
      schemaVersion: DB_VERSION,
      exportedAt: new Date().toISOString(),
      billCounter: counterRec ? Number(counterRec.value) || 0 : 0,
      txnCounter: txnCounterRec ? Number(txnCounterRec.value) || 0 : 0,
      settings: settingsRecs,
      customers,
      products,
      bills,
      ledger
    };
  }

  async function importAllData(payload, mode = 'replace') {
    if (!payload || typeof payload !== 'object' || payload.app !== 'MALVI_KIRANA_STORE_BILLING') {
      throw new Error('यह मान्य मालवी किराना स्टोर बैकअप फ़ाइल नहीं है।');
    }
    if (!Array.isArray(payload.bills) || !Array.isArray(payload.customers)) {
      throw new Error('बैकअप फ़ाइल में बिल या ग्राहक डेटा अधूरा है।');
    }

    const db = await openDatabase();
    const tx = db.transaction(['bills', 'customers', 'ledger', 'products', 'settings', 'meta'], 'readwrite');
    const billStore = tx.objectStore('bills');
    const custStore = tx.objectStore('customers');
    const ledgerStore = tx.objectStore('ledger');
    const prodStore = tx.objectStore('products');
    const settingsStore = tx.objectStore('settings');
    const metaStore = tx.objectStore('meta');

    if (mode === 'replace') {
      billStore.clear();
      custStore.clear();
      ledgerStore.clear();
      prodStore.clear();
      settingsStore.clear();
    }

    if (Array.isArray(payload.settings)) {
      for (const s of payload.settings) {
        if (s && s.key) settingsStore.put(s);
      }
    }

    for (const c of payload.customers) {
      if (c && c.id) custStore.put(c);
    }

    if (Array.isArray(payload.products)) {
      for (const p of payload.products) {
        if (p && p.id && p.name) {
          prodStore.put({
            ...p,
            nameNorm: p.nameNorm || MKS.utils.normalizeText(p.name)
          });
        }
      }
    }

    const existingBills = mode === 'merge' ? await reqToPromise(billStore.getAll()) : [];
    const existingBillNumbers = new Set(existingBills.map((b) => b.billNumber));
    let maxCounter = Number(payload.billCounter) || 0;
    for (const eb of existingBills) {
      const n = MKS.utils.extractBillCounter(eb.billNumber);
      if (n > maxCounter) maxCounter = n;
    }

    for (const b of payload.bills) {
      if (!b || !b.id || !b.billNumber) continue;
      if (mode === 'merge' && existingBills.some((eb) => eb.id === b.id)) continue;
      if (mode === 'merge' && existingBillNumbers.has(b.billNumber)) {
        maxCounter += 1;
        b.billNumber = MKS.utils.formatBillNumber('MKS', maxCounter);
      }
      existingBillNumbers.add(b.billNumber);
      const n = MKS.utils.extractBillCounter(b.billNumber);
      if (n > maxCounter) maxCounter = n;
      billStore.put(b);
    }

    const existingTxns = mode === 'merge' ? await reqToPromise(ledgerStore.getAll()) : [];
    const existingRefs = new Set(existingTxns.map((t) => t.refNumber));
    let maxTxn = Number(payload.txnCounter) || 0;
    for (const et of existingTxns) {
      const n = MKS.utils.extractBillCounter(et.refNumber);
      if (n > maxTxn) maxTxn = n;
    }

    if (Array.isArray(payload.ledger)) {
      for (const t of payload.ledger) {
        if (!t || !t.id) continue;
        if (mode === 'merge' && existingTxns.some((et) => et.id === t.id)) continue;
        if (!t.refNumber || (mode === 'merge' && existingRefs.has(t.refNumber))) {
          maxTxn += 1;
          t.refNumber = MKS.utils.formatTxnRef(maxTxn);
        }
        existingRefs.add(t.refNumber);
        const n = MKS.utils.extractBillCounter(t.refNumber);
        if (n > maxTxn) maxTxn = n;
        ledgerStore.put(t);
      }
    } else {
      // v1 बैकअप आयात करते समय बकाया बिलों को लेजर में जोड़ें
      for (const b of payload.bills) {
        if (b && b.customerId && MKS.utils.round2(b.dueAmount) > 0) {
          maxTxn += 1;
          ledgerStore.put({
            id: MKS.utils.generateId('txn'),
            refNumber: MKS.utils.formatTxnRef(maxTxn),
            customerId: b.customerId,
            type: MKS.utils.TXN_TYPES.BILL_CREDIT,
            billId: b.id,
            billNumber: b.billNumber,
            dateKey: b.dateKey || MKS.utils.getLocalDateKey(new Date(b.createdAt)),
            createdAt: b.createdAt,
            description: `किराना बिल (${b.billNumber})`,
            notes: b.notes || '',
            paymentMethod: b.paymentMethod || 'नकद',
            creditAmount: MKS.utils.round2(b.dueAmount),
            paidAmount: 0,
            status: 'ACTIVE'
          });
        }
      }
    }

    const allCustomers = await reqToPromise(custStore.getAll());
    for (const c of allCustomers) {
      await recalculateCustomerInTx(custStore, billStore, ledgerStore, c.id);
    }

    metaStore.put({ key: 'billCounter', value: maxCounter });
    metaStore.put({ key: 'txnCounter', value: maxTxn });
    metaStore.put({ key: 'starterSeeded', value: true });
    metaStore.put({ key: 'ledgerMigratedV2', value: true });

    await txDone(tx);
    return {
      billsCount: payload.bills.length,
      customersCount: payload.customers.length,
      ledgerCount: Array.isArray(payload.ledger) ? payload.ledger.length : 0
    };
  }

  async function resetAllData() {
    const db = await openDatabase();
    const tx = db.transaction(['bills', 'customers', 'ledger', 'products', 'settings', 'meta'], 'readwrite');
    tx.objectStore('bills').clear();
    tx.objectStore('customers').clear();
    tx.objectStore('ledger').clear();
    tx.objectStore('products').clear();
    tx.objectStore('settings').clear();
    tx.objectStore('meta').clear();
    await txDone(tx);
    await init();
  }

  MKS.db = {
    init,
    getAll,
    getSettings,
    saveShopInfo,
    savePreferences,
    peekNextBillNumber,
    saveBillAtomic,
    addDirectUdharAtomic,
    collectPaymentAtomic,
    addAdjustmentAtomic,
    getCustomerLedgerWithBalances,
    updateBillPayment,
    deleteBill,
    saveCustomer,
    deleteCustomer,
    saveProduct,
    deleteProduct,
    saveDraftBill,
    getDraftBill,
    clearDraftBill,
    exportAllData,
    importAllData,
    resetAllData
  };
})(window.MKS = window.MKS || {});
