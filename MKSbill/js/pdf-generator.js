/* ==========================================================
   js/pdf-generator.js — A4 लैंडस्केप संदर्भ-आधारित हिंदी PDF इनवॉइस और UPI QR रसीद
   ========================================================== */
'use strict';

(function (MKS) {
  // A4 Landscape (297mm x 210mm)
  const PAGE_W_PT = 841.89;
  const PAGE_H_PT = 595.28;
  const CANVAS_W = 2339; // 200 DPI Landscape width
  const CANVAS_H = 1654; // 200 DPI Landscape height
  const FONT_STACK = '"Noto Sans Devanagari", "Nirmala UI", "Mangal", sans-serif';

  let cachedLogoImg = null;

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Logo load error: ${src}`));
      img.src = src;
    });
  }

  async function ensureAssetsLoaded() {
    if (document.fonts) {
      await document.fonts.ready;
      const sample = 'मालवी किराना स्टोर बिल क्रमांक मात्रा दर कुल राशि धन्यवाद पुनः पधारें ₹0123456789';
      try {
        await Promise.all([
          document.fonts.load('400 24px "Noto Sans Devanagari"', sample),
          document.fonts.load('600 24px "Noto Sans Devanagari"', sample),
          document.fonts.load('700 32px "Noto Sans Devanagari"', sample)
        ]);
      } catch (_) {}
      await document.fonts.ready;
    }

    if (!cachedLogoImg) {
      try {
        cachedLogoImg = await loadImage('./assets/images/logo-transparent.png');
      } catch (_) {
        try {
          cachedLogoImg = await loadImage('./assets/images/logo.png');
        } catch (__) {
          cachedLogoImg = null;
        }
      }
    }
  }

  function wrapText(ctx, text, maxWidth) {
    const str = String(text || '').trim();
    if (!str) return [''];
    const paragraphs = str.split(/\r?\n/);
    const lines = [];

    for (const para of paragraphs) {
      const words = para.split(/\s+/);
      let current = '';
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width <= maxWidth) {
          current = test;
        } else {
          if (current) {
            lines.push(current);
            current = '';
          }
          if (ctx.measureText(word).width > maxWidth) {
            let chunk = '';
            for (const ch of Array.from(word)) {
              const t = chunk + ch;
              if (ctx.measureText(t).width <= maxWidth) {
                chunk = t;
              } else {
                if (chunk) lines.push(chunk);
                chunk = ch;
              }
            }
            current = chunk;
          } else {
            current = word;
          }
        }
      }
      if (current) lines.push(current);
    }
    return lines.length ? lines : [''];
  }

  function drawRoundedRect(ctx, x, y, w, h, r, fillStyle, strokeStyle, lineWidth = 2) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = strokeStyle;
      ctx.stroke();
    }
  }

  function createPageCanvas(w = CANVAS_W, h = CANVAS_H) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    return { canvas, ctx };
  }

  function drawContinuationHeader(ctx, M, W, bill, shopInfo) {
    drawRoundedRect(ctx, M, 50, W, 72, 10, '#fff8ec', '#c8a878', 2);
    ctx.fillStyle = '#702477';
    ctx.font = `800 30px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(shopInfo.name, M + 24, 86);

    ctx.fillStyle = '#963d49';
    ctx.font = `700 24px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(`बिल / INVOICE: ${bill.billNumber} (जारी)`, M + W - 24, 86);
    return 146;
  }

  function drawTableHeader(ctx, M, y, cols) {
    const totalW = cols.reduce((acc, c) => acc + c.w, 0);
    const h = 58;

    ctx.fillStyle = '#faecd8';
    ctx.fillRect(M, y, totalW, h);

    // शीर्ष और निचली सुनहरी रेखा + लंबवत कॉलम रेखाएँ
    ctx.strokeStyle = '#c8a878';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(M, y, totalW, h);

    let cx = M;
    for (let i = 0; i < cols.length - 1; i++) {
      cx += cols[i].w;
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(cx, y + h);
      ctx.stroke();
    }

    ctx.fillStyle = '#29232b';
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    cx = M;
    for (const col of cols) {
      ctx.textAlign = col.align || 'left';
      const pad = 20;
      let tx = cx + pad;
      if (col.align === 'right') tx = cx + col.w - pad;
      else if (col.align === 'center') tx = cx + col.w / 2;
      ctx.fillText(col.label, tx, y + h / 2 + 1);
      cx += col.w;
    }
    return y + h;
  }

  function drawFooter(ctx, M, W, shopInfo, pageNum, totalPages) {
    const footerY = CANVAS_H - 122;
    ctx.strokeStyle = '#d7be98';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(M, footerY);
    ctx.lineTo(M + W, footerY);
    ctx.stroke();

    // बायाँ: मालवी किराना स्टोर + हस्ताक्षर
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#702477';
    ctx.font = `800 23px ${FONT_STACK}`;
    ctx.fillText(shopInfo.name, M, footerY + 14);

    ctx.fillStyle = '#29232b';
    ctx.font = `600 21px ${FONT_STACK}`;
    const sigLabel = shopInfo.signatureLabel || 'बिल बनाने वाले के हस्ताक्षर';
    ctx.fillText(`${sigLabel}: __________________`, M, footerY + 50);

    // मध्य: धन्यवाद संदेश + पृष्ठ संख्या
    ctx.textAlign = 'center';
    ctx.fillStyle = '#963d49';
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText(shopInfo.footerNote || 'आपका धन्यवाद! पुनः पधारें।', M + W / 2, footerY + 16);

    ctx.fillStyle = '#7a6d7e';
    ctx.font = `500 18px ${FONT_STACK}`;
    ctx.fillText(`पृष्ठ ${pageNum} / ${totalPages}`, M + W / 2, footerY + 54);

    // दायाँ: मोबाइल नंबर + पता
    ctx.textAlign = 'right';
    ctx.fillStyle = '#29232b';
    ctx.font = `700 21px ${FONT_STACK}`;
    ctx.fillText(`मोबाइल नंबर: ${shopInfo.phone}`, M + W, footerY + 14);

    ctx.fillStyle = '#584c5c';
    ctx.font = `500 19px ${FONT_STACK}`;
    const addrLines = wrapText(ctx, `पता: ${shopInfo.address}`, 720);
    ctx.fillText(addrLines.join(' '), M + W, footerY + 48);
  }

  async function renderBillPages(bill, shopInfo) {
    await ensureAssetsLoaded();

    const M = 96;
    const W = CANVAS_W - M * 2; // 2147 px
    const TABLE_BOTTOM_LIMIT = CANVAS_H - 154;

    const cols = [
      { key: 'name', label: 'सामान का नाम', w: 987, align: 'left' },
      { key: 'qty', label: 'मात्रा', w: 360, align: 'center' },
      { key: 'rate', label: 'दर', w: 380, align: 'right' },
      { key: 'total', label: 'कुल राशि', w: 420, align: 'right' }
    ];

    const pages = [];
    let page = createPageCanvas();
    pages.push(page);
    let { ctx } = page;
    let y = 52;

    // 1. ऊपरी हेडर (संदर्भ चित्र के अनुसार: बायाँ बिल विवरण, दायाँ आधिकारिक लोगो + दुकान जानकारी)
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    let leftY = y;
    if (shopInfo.udyamNumber) {
      ctx.fillStyle = '#29232b';
      ctx.font = `600 20px ${FONT_STACK}`;
      ctx.fillText(shopInfo.udyamNumber, M, leftY);
      leftY += 28;
    }

    ctx.fillStyle = '#a87b3b';
    ctx.font = `700 58px ${FONT_STACK}`;
    ctx.fillText('बिल / INVOICE', M, leftY);
    leftY += 74;

    const dt = new Date(bill.createdAt);
    const metaLines = [
      `बिल नंबर: ${bill.billNumber}`,
      `दिनांक: ${MKS.utils.formatDateShort(dt)}  (${MKS.utils.formatTimeHindi(dt)})`,
      `ग्राहक का नाम: ${bill.customerName || 'नकद ग्राहक'}${bill.customerPhone ? `  •  मोबाइल: ${bill.customerPhone}` : ''}`
    ];
    if (bill.customerAddress) {
      metaLines.push(`ग्राहक का पता: ${bill.customerAddress}`);
    }
    metaLines.push(`भुगतान का तरीका: ${bill.paymentMethod || 'नकद'}  (${bill.paymentStatus || 'पूरा भुगतान'})`);

    for (const ml of metaLines) {
      const wrapped = wrapText(ctx, ml, 1080);
      ctx.fillStyle = '#29232b';
      ctx.font = `700 23px ${FONT_STACK}`;
      for (const line of wrapped) {
        ctx.fillText(line, M, leftY);
        leftY += 32;
      }
    }

    // दायाँ हिस्सा: मूल लोगो + दुकान की जानकारी
    let rightBottomY = y;
    const logoMaxW = 240;
    const logoMaxH = 208;
    let logoDrawW = 0;
    let logoDrawH = 0;

    if (cachedLogoImg && cachedLogoImg.naturalWidth > 0) {
      const scale = Math.min(logoMaxW / cachedLogoImg.naturalWidth, logoMaxH / cachedLogoImg.naturalHeight);
      logoDrawW = Math.round(cachedLogoImg.naturalWidth * scale);
      logoDrawH = Math.round(cachedLogoImg.naturalHeight * scale);
      const logoX = M + W - logoDrawW;
      const logoY = y;
      ctx.drawImage(cachedLogoImg, logoX, logoY, logoDrawW, logoDrawH);
      rightBottomY = Math.max(rightBottomY, logoY + logoDrawH);
    }

    const shopTextRightX = logoDrawW ? (M + W - logoDrawW - 26) : (M + W);
    const shopTextMaxW = 720;
    let sy = y + 18;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#702477';
    ctx.font = `800 34px ${FONT_STACK}`;
    ctx.fillText(shopInfo.name, shopTextRightX, sy);
    sy += 44;

    ctx.fillStyle = '#29232b';
    ctx.font = `500 21px ${FONT_STACK}`;
    const addrWrap = wrapText(ctx, `पता: ${shopInfo.address}`, shopTextMaxW);
    for (const al of addrWrap) {
      ctx.fillText(al, shopTextRightX, sy);
      sy += 30;
    }

    ctx.fillStyle = '#963d49';
    ctx.font = `700 22px ${FONT_STACK}`;
    ctx.fillText(`मोबाइल नंबर: ${shopInfo.phone}`, shopTextRightX, sy + 2);
    sy += 34;
    rightBottomY = Math.max(rightBottomY, sy);

    y = Math.max(leftY, rightBottomY) + 18;

    // 2. उत्पाद तालिका (सुनहरा/क्रीम संदर्भ स्टाइल)
    y = drawTableHeader(ctx, M, y, cols);

    const items = bill.items || [];
    const minVisibleRows = items.length <= 6 ? 6 : items.length;

    for (let i = 0; i < minVisibleRows; i++) {
      const item = items[i] || null;
      let nameLines = [''];
      if (item) {
        ctx.font = `600 23px ${FONT_STACK}`;
        nameLines = wrapText(ctx, item.name, cols[0].w - 40);
      }
      const rowH = Math.max(52, nameLines.length * 32 + 22);

      if (y + rowH > TABLE_BOTTOM_LIMIT) {
        page = createPageCanvas();
        pages.push(page);
        ctx = page.ctx;
        y = drawContinuationHeader(ctx, M, W, bill, shopInfo);
        y = drawTableHeader(ctx, M, y, cols);
      }

      ctx.fillStyle = i % 2 === 0 ? '#fbf7f0' : '#ffffff';
      ctx.fillRect(M, y, W, rowH);

      // पतली सुनहरी क्षैतिज रेखा और लंबवत कॉलम विभाजन
      ctx.strokeStyle = '#d7be98';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(M, y + rowH);
      ctx.lineTo(M + W, y + rowH);
      ctx.stroke();

      ctx.strokeStyle = '#c8a878';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(M, y, W, rowH);

      let cx = M;
      for (let c = 0; c < cols.length - 1; c++) {
        cx += cols[c].w;
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx, y + rowH);
        ctx.stroke();
      }

      if (item) {
        const pad = 20;
        const midY = y + rowH / 2 + 1;

        ctx.fillStyle = '#29232b';
        ctx.font = `600 23px ${FONT_STACK}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        let ny = y + (rowH - nameLines.length * 32) / 2 + 2;
        for (const nl of nameLines) {
          ctx.fillText(nl, M + pad, ny);
          ny += 32;
        }

        ctx.textBaseline = 'middle';
        // मात्रा (इकाई सहित)
        const qx = M + cols[0].w;
        ctx.font = `600 23px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${MKS.utils.formatQty(item.quantity)} ${item.unit || ''}`.trim(), qx + cols[1].w / 2, midY);

        // दर
        const rx = qx + cols[1].w;
        ctx.font = `500 23px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(MKS.utils.formatINR(item.price, true), rx + cols[2].w - pad, midY);

        // कुल राशि
        const tx = rx + cols[2].w;
        ctx.font = `700 24px ${FONT_STACK}`;
        ctx.fillText(MKS.utils.formatINR(item.total, true), tx + cols[3].w - pad, midY);
      }

      y += rowH;
    }

    // 3. निचला अनुभाग: बायाँ UPI QR कोड + दायाँ कुल देय राशि (फ़ुटर के ऊपर फ़िट जांच)
    const bottomSectionH = 295;
    if (y + bottomSectionH + 22 > CANVAS_H - 132) {
      page = createPageCanvas();
      pages.push(page);
      ctx = page.ctx;
      y = drawContinuationHeader(ctx, M, W, bill, shopInfo);
    } else {
      y += 22;
    }

    // बायाँ बॉक्स: UPI भुगतान QR कोड अनुभाग
    const upiBoxW = 1280;
    const upiBoxH = 278;
    const upiInfo = MKS.qr.buildUpiPaymentUri(bill, shopInfo);

    if (upiInfo.valid) {
      drawRoundedRect(ctx, M, y, upiBoxW, upiBoxH, 14, '#fff8ec', '#e2be74', 2.5);

      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#702477';
      ctx.font = `800 25px ${FONT_STACK}`;
      ctx.fillText('यहाँ स्कैन करके भुगतान करें', M + 24, y + 18);

      const qrBoxSize = 196;
      const qrX = M + 24;
      const qrY = y + 60;
      drawRoundedRect(ctx, qrX - 4, qrY - 4, qrBoxSize + 8, qrBoxSize + 8, 8, '#ffffff', '#d7be98', 1.5);
      MKS.qr.drawQrOnCanvas(ctx, upiInfo.uri, qrX, qrY, qrBoxSize, 3);

      const txStart = qrX + qrBoxSize + 30;
      ctx.fillStyle = '#29232b';
      ctx.font = `700 23px ${FONT_STACK}`;
      ctx.fillText(`UPI ID: ${upiInfo.upiId}`, txStart, y + 72);

      ctx.font = `600 21px ${FONT_STACK}`;
      ctx.fillText(`भुगतान नंबर: ${upiInfo.upiNumber}`, txStart, y + 112);

      ctx.fillStyle = '#702477';
      ctx.font = `800 25px ${FONT_STACK}`;
      ctx.fillText(`देय राशि: ${MKS.utils.formatINR(bill.finalAmount, true)}`, txStart, y + 152);

      ctx.fillStyle = '#963d49';
      ctx.font = `700 19px ${FONT_STACK}`;
      ctx.fillText('Google Pay • PhonePe • Paytm • BHIM मान्य', txStart, y + 196);

      ctx.fillStyle = '#584c5c';
      ctx.font = `500 18px ${FONT_STACK}`;
      ctx.fillText(`प्राप्तकर्ता: ${upiInfo.merchantName}`, txStart, y + 230);
    } else {
      drawRoundedRect(ctx, M, y, upiBoxW, upiBoxH, 14, '#fbe9ec', '#963d49', 2.5);
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#702477';
      ctx.font = `800 25px ${FONT_STACK}`;
      ctx.fillText('यहाँ स्कैन करके भुगतान करें', M + 24, y + 22);

      ctx.fillStyle = '#963d49';
      ctx.font = `800 24px ${FONT_STACK}`;
      ctx.fillText('⚠ वैध UPI ID सेट नहीं है', M + 24, y + 74);

      ctx.fillStyle = '#29232b';
      ctx.font = `600 21px ${FONT_STACK}`;
      const warnLines = wrapText(
        ctx,
        'स्कैन करने योग्य UPI QR कोड दिखाने के लिए ऐप की "सेटिंग → UPI भुगतान सेटिंग" में अपनी वास्तविक UPI ID (जैसे name@okaxis) सहेजें।',
        upiBoxW - 60
      );
      let wy = y + 120;
      for (const wl of warnLines) {
        ctx.fillText(wl, M + 24, wy);
        wy += 32;
      }

      ctx.fillStyle = '#702477';
      ctx.font = `700 22px ${FONT_STACK}`;
      ctx.fillText(`UPI भुगतान मोबाइल नंबर: ${upiInfo.upiNumber}`, M + 24, y + 222);
    }

    // दायाँ बॉक्स: कुल राशि सारांश (ब्रांड सुनहरे हाइलाइट सहित)
    const totBoxW = 820;
    const totBoxX = M + W - totBoxW;
    drawRoundedRect(ctx, totBoxX, y, totBoxW, upiBoxH, 14, '#ffffff', '#c8a878', 2.5);

    const sumRows = [
      { label: 'कुल सामान का मूल्य', val: MKS.utils.formatINR(bill.subtotal, true), color: '#29232b' },
      { label: 'छूट', val: `- ${MKS.utils.formatINR(bill.discount, true)}`, color: '#963d49' },
      { label: 'अतिरिक्त शुल्क', val: `+ ${MKS.utils.formatINR(bill.additionalCharges, true)}`, color: '#29232b' }
    ];

    let ty = y + 18;
    for (const sr of sumRows) {
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#584c5c';
      ctx.font = `600 22px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(sr.label, totBoxX + 24, ty + 18);

      ctx.fillStyle = sr.color;
      ctx.font = `700 23px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.fillText(sr.val, totBoxX + totBoxW - 24, ty + 18);
      ty += 40;
    }

    // अंतिम देय राशि (सुनहरी पृष्ठभूमि हाइलाइट)
    drawRoundedRect(ctx, totBoxX + 14, ty + 4, totBoxW - 28, 60, 10, '#f4c84a', '#702477', 2);
    ctx.fillStyle = '#29232b';
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText('अंतिम देय राशि', totBoxX + 30, ty + 34);

    ctx.fillStyle = '#702477';
    ctx.font = `800 31px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(MKS.utils.formatINR(bill.finalAmount, true), totBoxX + totBoxW - 30, ty + 34);
    ty += 76;

    ctx.fillStyle = '#29232b';
    ctx.font = `600 21px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText('प्राप्त राशि', totBoxX + 24, ty + 14);
    ctx.fillStyle = '#702477';
    ctx.font = `700 22px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(MKS.utils.formatINR(bill.receivedAmount, true), totBoxX + totBoxW - 24, ty + 14);
    ty += 34;

    const dueAmt = MKS.utils.round2(bill.dueAmount);
    ctx.fillStyle = dueAmt > 0 ? '#963d49' : '#702477';
    ctx.font = `700 22px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText('बाकी राशि', totBoxX + 24, ty + 14);
    ctx.font = `800 23px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(MKS.utils.formatINR(dueAmt, true), totBoxX + totBoxW - 24, ty + 14);

    // सभी पृष्ठों पर फ़ुटर बनाएँ
    const totalPages = pages.length;
    for (let p = 0; p < totalPages; p++) {
      drawFooter(pages[p].ctx, M, W, shopInfo, p + 1, totalPages);
    }

    return pages.map((p) => p.canvas);
  }

  async function deflateBytes(uint8) {
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    writer.write(uint8);
    writer.close();
    const compressed = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(compressed);
  }

  async function encodeCanvasForPdf(canvas) {
    const w = canvas.width;
    const h = canvas.height;
    if (typeof CompressionStream !== 'undefined') {
      const ctx = canvas.getContext('2d', { alpha: false });
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const rgb = new Uint8Array(w * h * 3);
      for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
        rgb[j] = rgba[i];
        rgb[j + 1] = rgba[i + 1];
        rgb[j + 2] = rgba[i + 2];
      }
      const compressed = await deflateBytes(rgb);
      return { width: w, height: h, filter: '/FlateDecode', data: compressed };
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    const base64 = dataUrl.split(',')[1];
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return { width: w, height: h, filter: '/DCTDecode', data: bytes };
  }

  function buildPdfBinary(encodedPages, pageWpt = PAGE_W_PT, pageHpt = PAGE_H_PT) {
    const enc = new TextEncoder();
    const chunks = [];
    let byteLen = 0;
    const offsets = [0];

    function pushBytes(u8) {
      chunks.push(u8);
      byteLen += u8.length;
    }

    function pushStr(str) {
      pushBytes(enc.encode(str));
    }

    function beginObj(id) {
      offsets[id] = byteLen;
      pushStr(`${id} 0 obj\n`);
    }

    function endObj() {
      pushStr('\nendobj\n');
    }

    pushStr('%PDF-1.4\n');
    pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const pageCount = encodedPages.length;
    const catalogId = 1;
    const pagesId = 2;
    const pageIds = [];
    let nextId = 3;

    const pageRecords = encodedPages.map((img) => {
      const pageId = nextId++;
      const contentId = nextId++;
      const imgId = nextId++;
      pageIds.push(pageId);
      return { pageId, contentId, imgId, img };
    });

    beginObj(catalogId);
    pushStr(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    endObj();

    beginObj(pagesId);
    pushStr(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`);
    endObj();

    for (const rec of pageRecords) {
      const contentStr = `q\n${pageWpt.toFixed(2)} 0 0 ${pageHpt.toFixed(2)} 0 0 cm\n/Im1 Do\nQ\n`;
      const contentBytes = enc.encode(contentStr);

      beginObj(rec.pageId);
      pushStr(
        `<< /Type /Page /Parent ${pagesId} 0 R ` +
        `/MediaBox [0 0 ${pageWpt.toFixed(2)} ${pageHpt.toFixed(2)}] ` +
        `/Resources << /XObject << /Im1 ${rec.imgId} 0 R >> >> ` +
        `/Contents ${rec.contentId} 0 R >>`
      );
      endObj();

      beginObj(rec.contentId);
      pushStr(`<< /Length ${contentBytes.length} >>\nstream\n`);
      pushBytes(contentBytes);
      pushStr('\nendstream');
      endObj();

      beginObj(rec.imgId);
      pushStr(
        `<< /Type /XObject /Subtype /Image ` +
        `/Width ${rec.img.width} /Height ${rec.img.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 ` +
        `/Filter ${rec.img.filter} /Length ${rec.img.data.length} >>\nstream\n`
      );
      pushBytes(rec.img.data);
      pushStr('\nendstream');
      endObj();
    }

    const totalObjs = nextId;
    const xrefOffset = byteLen;
    pushStr(`xref\n0 ${totalObjs}\n`);
    pushStr('0000000000 65535 f \n');
    for (let id = 1; id < totalObjs; id++) {
      const off = String(offsets[id]).padStart(10, '0');
      pushStr(`${off} 00000 n \n`);
    }

    pushStr(
      `trailer\n<< /Size ${totalObjs} /Root ${catalogId} 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF`
    );

    return new Blob(chunks, { type: 'application/pdf' });
  }

  // ==================== ग्राहक उधारी खाता विवरण (A4 पोर्ट्रेट PDF) ====================
  const PORTRAIT_W_PT = 595.28;
  const PORTRAIT_H_PT = 841.89;
  const PORTRAIT_CANVAS_W = 1654;
  const PORTRAIT_CANVAS_H = 2339;

  function drawPortraitFooter(ctx, M, W, shopInfo, pageNum, totalPages) {
    const footerY = PORTRAIT_CANVAS_H - 135;
    ctx.strokeStyle = '#d7be98';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(M, footerY);
    ctx.lineTo(M + W, footerY);
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#702477';
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillText(shopInfo.name, M, footerY + 14);
    ctx.fillStyle = '#584c5c';
    ctx.font = `500 18px ${FONT_STACK}`;
    ctx.fillText(`मोबाइल: ${shopInfo.phone}`, M, footerY + 46);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#963d49';
    ctx.font = `700 22px ${FONT_STACK}`;
    ctx.fillText(shopInfo.footerNote || 'आपका धन्यवाद! पुनः पधारें।', M + W / 2, footerY + 14);
    ctx.fillStyle = '#7a6d7e';
    ctx.font = `500 18px ${FONT_STACK}`;
    ctx.fillText(`पृष्ठ ${pageNum} / ${totalPages}`, M + W / 2, footerY + 50);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#29232b';
    ctx.font = `600 19px ${FONT_STACK}`;
    ctx.fillText(`${shopInfo.signatureLabel || 'बिल बनाने वाले के हस्ताक्षर'}: ____________`, M + W, footerY + 26);
  }

  function drawLedgerTableHeader(ctx, M, y, cols) {
    const totalW = cols.reduce((acc, c) => acc + c.w, 0);
    const h = 56;
    ctx.fillStyle = '#faecd8';
    ctx.fillRect(M, y, totalW, h);
    ctx.strokeStyle = '#c8a878';
    ctx.lineWidth = 2;
    ctx.strokeRect(M, y, totalW, h);

    let cx = M;
    for (let i = 0; i < cols.length - 1; i++) {
      cx += cols[i].w;
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(cx, y + h);
      ctx.stroke();
    }

    ctx.fillStyle = '#29232b';
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    cx = M;
    for (const col of cols) {
      ctx.textAlign = col.align || 'left';
      const pad = 14;
      let tx = cx + pad;
      if (col.align === 'right') tx = cx + col.w - pad;
      else if (col.align === 'center') tx = cx + col.w / 2;
      ctx.fillText(col.label, tx, y + h / 2 + 1);
      cx += col.w;
    }
    return y + h;
  }

  async function renderLedgerPages(customer, ledgerRows, shopInfo) {
    await ensureAssetsLoaded();
    const M = 84;
    const W = PORTRAIT_CANVAS_W - M * 2; // 1486 px
    const BOTTOM_LIMIT = PORTRAIT_CANVAS_H - 165;

    const cols = [
      { label: 'तारीख़', w: 220, align: 'center' },
      { label: 'विवरण', w: 546, align: 'left' },
      { label: 'उधारी', w: 230, align: 'right' },
      { label: 'जमा', w: 230, align: 'right' },
      { label: 'शेष', w: 260, align: 'right' }
    ];

    const pages = [];
    let page = createPageCanvas(PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);
    pages.push(page);
    let { ctx } = page;
    let y = 54;

    // शीर्ष ब्रांड पट्टी + लोगो
    ctx.fillStyle = '#702477';
    ctx.fillRect(M, y, W, 12);
    ctx.fillStyle = '#f4c84a';
    ctx.fillRect(M, y + 12, W, 5);
    y += 32;

    let logoH = 0;
    if (cachedLogoImg && cachedLogoImg.naturalWidth > 0) {
      const scale = Math.min(200 / cachedLogoImg.naturalWidth, 175 / cachedLogoImg.naturalHeight);
      const lw = Math.round(cachedLogoImg.naturalWidth * scale);
      const lh = Math.round(cachedLogoImg.naturalHeight * scale);
      ctx.drawImage(cachedLogoImg, M + W - lw, y, lw, lh);
      logoH = lh;
    }

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#702477';
    ctx.font = `800 42px ${FONT_STACK}`;
    ctx.fillText(shopInfo.name, M, y);

    ctx.fillStyle = '#29232b';
    ctx.font = `500 22px ${FONT_STACK}`;
    const addrLines = wrapText(ctx, `पता: ${shopInfo.address}`, W - 240);
    let ly = y + 54;
    for (const al of addrLines) {
      ctx.fillText(al, M, ly);
      ly += 30;
    }
    ctx.fillStyle = '#963d49';
    ctx.font = `700 23px ${FONT_STACK}`;
    ctx.fillText(`मोबाइल नंबर: ${shopInfo.phone}`, M, ly + 4);
    ly += 36;

    y = Math.max(ly, y + logoH) + 18;

    drawRoundedRect(ctx, M, y, W, 56, 10, '#f4c84a', '#702477', 2);
    ctx.fillStyle = '#29232b';
    ctx.font = `800 28px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ग्राहक उधारी खाता विवरण', M + W / 2, y + 28);
    y += 76;

    // ग्राहक जानकारी व हिसाब की अवधि
    const firstDate = ledgerRows.length ? MKS.utils.formatDateShort(ledgerRows[0].dateKey || ledgerRows[0].createdAt) : MKS.utils.formatDateShort(new Date());
    const lastDate = MKS.utils.formatDateShort(new Date());
    const periodText = ledgerRows.length ? `${firstDate} से ${lastDate}` : lastDate;

    drawRoundedRect(ctx, M, y, W, 174, 12, '#fff8ec', '#c8a878', 2);
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#702477';
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.fillText(`ग्राहक का नाम: ${customer.name}`, M + 22, y + 18);

    ctx.fillStyle = '#29232b';
    ctx.font = `600 22px ${FONT_STACK}`;
    ctx.fillText(`मोबाइल नंबर: ${customer.phone || '—'}`, M + 22, y + 58);
    ctx.fillText(`पता: ${customer.address || '—'}`, M + 22, y + 94);
    ctx.fillText(`हिसाब की अवधि: ${periodText}`, M + 22, y + 130);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#584c5c';
    ctx.font = `600 21px ${FONT_STACK}`;
    ctx.fillText(`कुल उधारी: ${MKS.utils.formatINR(customer.totalCredit || 0, true)}`, M + W - 22, y + 26);
    ctx.fillText(`कुल जमा राशि: ${MKS.utils.formatINR(customer.totalPaid || 0, true)}`, M + W - 22, y + 62);
    const bal = MKS.utils.round2(customer.currentBalance !== undefined ? customer.currentBalance : customer.totalDue || 0);
    ctx.fillStyle = bal > 0 ? '#963d49' : '#702477';
    ctx.font = `800 27px ${FONT_STACK}`;
    ctx.fillText(`वर्तमान बकाया: ${MKS.utils.formatINR(bal, true)}`, M + W - 22, y + 108);

    y += 196;

    // लेनदेन तालिका
    y = drawLedgerTableHeader(ctx, M, y, cols);

    if (!ledgerRows.length) {
      ctx.fillStyle = '#fbf7f0';
      ctx.fillRect(M, y, W, 72);
      ctx.strokeStyle = '#c8a878';
      ctx.strokeRect(M, y, W, 72);
      ctx.fillStyle = '#584c5c';
      ctx.font = `600 22px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('इस ग्राहक के खाते में अभी कोई लेनदेन दर्ज नहीं है।', M + W / 2, y + 36);
      y += 72;
    } else {
      for (let i = 0; i < ledgerRows.length; i++) {
        const row = ledgerRows[i];
        const desc = row.notes ? `${row.description} (${row.notes})` : row.description;
        ctx.font = `600 21px ${FONT_STACK}`;
        const dLines = wrapText(ctx, desc, cols[1].w - 28);
        const rowH = Math.max(52, dLines.length * 29 + 22);

        if (y + rowH > BOTTOM_LIMIT) {
          page = createPageCanvas(PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);
          pages.push(page);
          ctx = page.ctx;
          drawRoundedRect(ctx, M, 50, W, 62, 10, '#fff8ec', '#c8a878', 2);
          ctx.fillStyle = '#702477';
          ctx.font = `800 24px ${FONT_STACK}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${shopInfo.name} — ${customer.name} (खाता विवरण जारी)`, M + 20, 81);
          y = 132;
          y = drawLedgerTableHeader(ctx, M, y, cols);
        }

        ctx.fillStyle = i % 2 === 0 ? '#fbf7f0' : '#ffffff';
        ctx.fillRect(M, y, W, rowH);
        ctx.strokeStyle = '#c8a878';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(M, y, W, rowH);

        let cx = M;
        for (let c = 0; c < cols.length - 1; c++) {
          cx += cols[c].w;
          ctx.beginPath();
          ctx.moveTo(cx, y);
          ctx.lineTo(cx, y + rowH);
          ctx.stroke();
        }

        const midY = y + rowH / 2 + 1;
        const pad = 14;
        ctx.textBaseline = 'middle';

        // तारीख़
        ctx.fillStyle = '#29232b';
        ctx.font = `600 20px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(MKS.utils.formatDateShort(row.dateKey || row.createdAt), M + cols[0].w / 2, midY);

        // विवरण
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `600 21px ${FONT_STACK}`;
        let dy = y + (rowH - dLines.length * 29) / 2 + 2;
        for (const dl of dLines) {
          ctx.fillText(dl, M + cols[0].w + pad, dy);
          dy += 29;
        }

        ctx.textBaseline = 'middle';
        // उधारी
        const ux = M + cols[0].w + cols[1].w;
        ctx.fillStyle = row.creditAmount > 0 ? '#963d49' : '#7a6d7e';
        ctx.font = `700 21px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(MKS.utils.formatINR(row.creditAmount || 0, true), ux + cols[2].w - pad, midY);

        // जमा
        const jx = ux + cols[2].w;
        ctx.fillStyle = row.paidAmount > 0 ? '#702477' : '#7a6d7e';
        ctx.fillText(MKS.utils.formatINR(row.paidAmount || 0, true), jx + cols[3].w - pad, midY);

        // शेष
        const sx = jx + cols[3].w;
        const runBal = MKS.utils.round2(row.runningBalance || 0);
        ctx.fillStyle = runBal > 0 ? '#963d49' : '#702477';
        ctx.font = `800 21px ${FONT_STACK}`;
        ctx.fillText(
          runBal < 0 ? `अग्रिम ${MKS.utils.formatINR(Math.abs(runBal), true)}` : MKS.utils.formatINR(runBal, true),
          sx + cols[4].w - pad,
          midY
        );

        y += rowH;
      }
    }

    // निचला कुल बकाया और UPI QR सारांश
    const summaryH = 260;
    if (y + summaryH + 24 > PORTRAIT_CANVAS_H - 145) {
      page = createPageCanvas(PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);
      pages.push(page);
      ctx = page.ctx;
      y = 70;
    } else {
      y += 28;
    }

    const totalDue = MKS.utils.round2(customer.currentBalance !== undefined ? customer.currentBalance : customer.totalDue || 0);
    const advBal = MKS.utils.round2(customer.advanceBalance || 0);

    drawRoundedRect(ctx, M, y, W, 236, 14, '#fff8ec', '#702477', 2.5);
    const upi = MKS.qr.buildUpiPaymentUri({ finalAmount: totalDue, billNumber: 'KHATA' }, shopInfo);

    if (upi.valid && totalDue > 0) {
      const qrSize = 166;
      const qrX = M + 24;
      const qrY = y + 34;
      drawRoundedRect(ctx, qrX - 4, qrY - 4, qrSize + 8, qrSize + 8, 8, '#ffffff', '#d7be98', 1.5);
      MKS.qr.drawQrOnCanvas(ctx, upi.uri, qrX, qrY, qrSize, 3);
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#702477';
      ctx.font = `800 21px ${FONT_STACK}`;
      ctx.fillText('यहाँ स्कैन करके भुगतान करें', qrX + qrSize + 24, y + 36);
      ctx.fillStyle = '#29232b';
      ctx.font = `600 20px ${FONT_STACK}`;
      ctx.fillText(`UPI ID: ${upi.upiId}`, qrX + qrSize + 24, y + 74);
      ctx.fillText(`मोबाइल: ${upi.upiNumber}`, qrX + qrSize + 24, y + 108);
      ctx.fillStyle = '#963d49';
      ctx.font = `600 18px ${FONT_STACK}`;
      ctx.fillText('Google Pay • PhonePe • Paytm', qrX + qrSize + 24, y + 148);
    } else {
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#702477';
      ctx.font = `700 22px ${FONT_STACK}`;
      ctx.fillText(`कुल लेनदेन: ${ledgerRows.length}`, M + 28, y + 36);
      ctx.fillStyle = '#29232b';
      ctx.font = `600 21px ${FONT_STACK}`;
      ctx.fillText(`कुल उधारी: ${MKS.utils.formatINR(customer.totalCredit || 0, true)}`, M + 28, y + 78);
      ctx.fillText(`कुल जमा राशि: ${MKS.utils.formatINR(customer.totalPaid || 0, true)}`, M + 28, y + 116);
      if (advBal > 0) {
        ctx.fillStyle = '#702477';
        ctx.font = `800 23px ${FONT_STACK}`;
        ctx.fillText(`अग्रिम जमा शेष: ${MKS.utils.formatINR(advBal, true)}`, M + 28, y + 158);
      }
    }

    // दाएँ हिस्से में प्रमुख "कुल बकाया" बॉक्स
    const boxW = 540;
    const boxX = M + W - boxW - 24;
    drawRoundedRect(ctx, boxX, y + 54, boxW, 124, 12, '#f4c84a', '#702477', 2.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#29232b';
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText(totalDue > 0 ? 'कुल बकाया' : (advBal > 0 ? 'अग्रिम शेष' : 'पूरा भुगतान हो गया'), boxX + boxW / 2, y + 92);
    ctx.fillStyle = totalDue > 0 ? '#963d49' : '#702477';
    ctx.font = `800 38px ${FONT_STACK}`;
    ctx.fillText(
      `कुल बकाया: ${MKS.utils.formatINR(totalDue, true)}`,
      boxX + boxW / 2,
      y + 140
    );

    const totalPages = pages.length;
    for (let p = 0; p < totalPages; p++) {
      drawPortraitFooter(pages[p].ctx, M, W, shopInfo, p + 1, totalPages);
    }
    return pages.map((p) => p.canvas);
  }

  async function generateLedgerPdfBlob(customer, ledgerRows, shopInfo) {
    const canvases = await renderLedgerPages(customer, ledgerRows, shopInfo);
    const encoded = [];
    for (const c of canvases) encoded.push(await encodeCanvasForPdf(c));
    const blob = buildPdfBinary(encoded, PORTRAIT_W_PT, PORTRAIT_H_PT);
    const safeName = String(customer.name || 'Customer').replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-') || 'Khata';
    const filename = `Malvi-Kirana-Khata-${safeName}.pdf`;
    return { blob, filename, pageCount: canvases.length, canvases };
  }

  // ==================== भुगतान रसीद PDF ====================
  async function renderPaymentReceiptPage(customer, txn, meta, shopInfo) {
    await ensureAssetsLoaded();
    const M = 96;
    const W = PORTRAIT_CANVAS_W - M * 2;
    const { canvas, ctx } = createPageCanvas(PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);

    ctx.fillStyle = '#702477';
    ctx.fillRect(M, 60, W, 14);
    ctx.fillStyle = '#f4c84a';
    ctx.fillRect(M, 74, W, 6);

    let y = 110;
    if (cachedLogoImg && cachedLogoImg.naturalWidth > 0) {
      const scale = Math.min(220 / cachedLogoImg.naturalWidth, 190 / cachedLogoImg.naturalHeight);
      const lw = Math.round(cachedLogoImg.naturalWidth * scale);
      const lh = Math.round(cachedLogoImg.naturalHeight * scale);
      ctx.drawImage(cachedLogoImg, M + W - lw, y, lw, lh);
    }

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#702477';
    ctx.font = `800 44px ${FONT_STACK}`;
    ctx.fillText(shopInfo.name, M, y);
    ctx.fillStyle = '#29232b';
    ctx.font = `500 22px ${FONT_STACK}`;
    ctx.fillText(`पता: ${shopInfo.address}`, M, y + 58);
    ctx.fillStyle = '#963d49';
    ctx.font = `700 24px ${FONT_STACK}`;
    ctx.fillText(`मोबाइल नंबर: ${shopInfo.phone}`, M, y + 94);

    y += 210;
    drawRoundedRect(ctx, M, y, W, 68, 12, '#f4c84a', '#702477', 2.5);
    ctx.fillStyle = '#29232b';
    ctx.font = `800 32px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('भुगतान प्राप्ति रसीद', M + W / 2, y + 34);
    y += 96;

    drawRoundedRect(ctx, M, y, W, 560, 14, '#fff8ec', '#c8a878', 2.5);
    const dt = new Date(txn.createdAt);
    const rows = [
      ['रसीद / संदर्भ संख्या:', txn.refNumber],
      ['दिनांक व समय:', `${MKS.utils.formatDateShort(dt)} (${MKS.utils.formatTimeHindi(dt)})`],
      ['ग्राहक का नाम:', customer.name],
      ['मोबाइल नंबर:', customer.phone || '—'],
      ['भुगतान का माध्यम:', txn.paymentMethod || 'नकद'],
      ['पिछला बकाया:', MKS.utils.formatINR(meta.previousBalance || 0, true)],
      ['जमा की गई राशि:', MKS.utils.formatINR(txn.paidAmount, true)],
      ['नया बकाया:', MKS.utils.formatINR(meta.newBalance || 0, true)]
    ];
    if (meta.newAdvance > 0) {
      rows.push(['अग्रिम जमा शेष:', MKS.utils.formatINR(meta.newAdvance, true)]);
    }
    if (txn.notes) {
      rows.push(['टिप्पणी:', txn.notes]);
    }

    let ry = y + 34;
    for (const [label, val] of rows) {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#584c5c';
      ctx.font = `600 24px ${FONT_STACK}`;
      ctx.fillText(label, M + 34, ry + 18);

      ctx.textAlign = 'right';
      ctx.fillStyle = label.includes('जमा की गई') ? '#702477' : (label.includes('नया बकाया') && (meta.newBalance || 0) > 0 ? '#963d49' : '#29232b');
      ctx.font = `800 26px ${FONT_STACK}`;
      ctx.fillText(val, M + W - 34, ry + 18);
      ry += 50;
    }

    if ((meta.newBalance || 0) === 0) {
      drawRoundedRect(ctx, M + W / 2 - 220, y + 480, 440, 56, 28, '#702477', '#f4c84a', 2);
      ctx.fillStyle = '#f4c84a';
      ctx.font = `800 25px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText('पूरा भुगतान हो गया', M + W / 2, y + 508);
    }

    drawPortraitFooter(ctx, M, W, shopInfo, 1, 1);
    return canvas;
  }

  async function generatePaymentReceiptPdfBlob(customer, txn, meta, shopInfo) {
    const canvas = await renderPaymentReceiptPage(customer, txn, meta, shopInfo);
    const encoded = [await encodeCanvasForPdf(canvas)];
    const blob = buildPdfBinary(encoded, PORTRAIT_W_PT, PORTRAIT_H_PT);
    const filename = `Malvi-Kirana-Receipt-${txn.refNumber || 'TXN'}.pdf`;
    return { blob, filename, pageCount: 1 };
  }

  function buildLedgerStatementHtml(customer, ledgerRows, shopInfo) {
    const e = MKS.utils.escapeHtml;
    const totalDue = MKS.utils.round2(customer.currentBalance !== undefined ? customer.currentBalance : customer.totalDue || 0);
    const advBal = MKS.utils.round2(customer.advanceBalance || 0);

    const rowsHtml = ledgerRows.length
      ? ledgerRows
          .map((r) => {
            const bal = MKS.utils.round2(r.runningBalance || 0);
            return `
              <tr>
                <td class="inv-center">${e(MKS.utils.formatDateShort(r.dateKey || r.createdAt))}</td>
                <td>${e(r.description)}${r.notes ? `<div style="font-size:0.75rem;color:#7a6d7e;">${e(r.notes)}</div>` : ''}</td>
                <td class="inv-num" style="color:${r.creditAmount > 0 ? '#963d49' : '#7a6d7e'};">${e(MKS.utils.formatINR(r.creditAmount || 0, true))}</td>
                <td class="inv-num" style="color:${r.paidAmount > 0 ? '#702477' : '#7a6d7e'};">${e(MKS.utils.formatINR(r.paidAmount || 0, true))}</td>
                <td class="inv-num" style="font-weight:800;color:${bal > 0 ? '#963d49' : '#702477'};">
                  ${bal < 0 ? `अग्रिम ${e(MKS.utils.formatINR(Math.abs(bal), true))}` : e(MKS.utils.formatINR(bal, true))}
                </td>
              </tr>`;
          })
          .join('')
      : `<tr><td colspan="5" style="text-align:center;padding:16px;color:#7a6d7e;">अभी कोई लेनदेन दर्ज नहीं है।</td></tr>`;

    return `
      <div class="invoice-sheet">
        <div class="inv-top-grid">
          <div class="inv-left-meta">
            <h2 class="inv-heading" style="font-size:1.3rem;">ग्राहक उधारी खाता विवरण</h2>
            <p class="inv-meta-line"><strong>ग्राहक का नाम:</strong> ${e(customer.name)}</p>
            <p class="inv-meta-line"><strong>मोबाइल नंबर:</strong> ${e(customer.phone || '—')}</p>
            ${customer.address ? `<p class="inv-meta-line"><strong>पता:</strong> ${e(customer.address)}</p>` : ''}
          </div>
          <div class="inv-right-brand">
            <img src="./assets/images/logo-transparent.png" alt="मालवी किराना स्टोर लोगो" class="inv-logo-img" style="width:96px;" />
            <h3 class="inv-shop-title">${e(shopInfo.name)}</h3>
            <p class="inv-shop-sub">${e(shopInfo.address)}</p>
            <p class="inv-shop-sub" style="color:#963d49;font-weight:700;">मोबाइल: ${e(shopInfo.phone)}</p>
          </div>
        </div>
        <div class="inv-table-scroll">
          <table class="inv-ref-table">
            <thead>
              <tr>
                <th class="inv-center">तारीख़</th>
                <th>विवरण</th>
                <th class="inv-num">उधारी</th>
                <th class="inv-num">जमा</th>
                <th class="inv-num">शेष</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
        <div class="inv-totals-box" style="margin-top:12px;">
          <div class="inv-sum-row"><span>कुल उधारी:</span><strong>${e(MKS.utils.formatINR(customer.totalCredit || 0, true))}</strong></div>
          <div class="inv-sum-row"><span>कुल जमा राशि:</span><strong>${e(MKS.utils.formatINR(customer.totalPaid || 0, true))}</strong></div>
          ${advBal > 0 ? `<div class="inv-sum-row"><span>अग्रिम जमा शेष:</span><strong style="color:#702477;">${e(MKS.utils.formatINR(advBal, true))}</strong></div>` : ''}
          <div class="inv-sum-row final"><span>कुल बकाया:</span><span style="color:${totalDue > 0 ? '#963d49' : '#702477'};">${e(MKS.utils.formatINR(totalDue, true))}</span></div>
        </div>
      </div>
    `;
  }

  function buildPaymentReceiptHtml(customer, txn, meta, shopInfo) {
    const e = MKS.utils.escapeHtml;
    const dt = new Date(txn.createdAt);
    return `
      <div class="invoice-sheet">
        <div class="inv-top-grid">
          <div class="inv-left-meta">
            <h2 class="inv-heading" style="font-size:1.3rem;">भुगतान प्राप्ति रसीद</h2>
            <p class="inv-meta-line"><strong>रसीद संख्या:</strong> ${e(txn.refNumber)}</p>
            <p class="inv-meta-line"><strong>दिनांक:</strong> ${e(MKS.utils.formatDateShort(dt))} (${e(MKS.utils.formatTimeHindi(dt))})</p>
            <p class="inv-meta-line"><strong>ग्राहक का नाम:</strong> ${e(customer.name)}</p>
            <p class="inv-meta-line"><strong>मोबाइल नंबर:</strong> ${e(customer.phone || '—')}</p>
          </div>
          <div class="inv-right-brand">
            <img src="./assets/images/logo-transparent.png" alt="मालवी किराना स्टोर लोगो" class="inv-logo-img" style="width:94px;" />
            <h3 class="inv-shop-title">${e(shopInfo.name)}</h3>
            <p class="inv-shop-sub">मोबाइल: ${e(shopInfo.phone)}</p>
          </div>
        </div>
        <div class="inv-totals-box">
          <div class="inv-sum-row"><span>पिछला बकाया:</span><strong>${e(MKS.utils.formatINR(meta.previousBalance || 0, true))}</strong></div>
          <div class="inv-sum-row"><span>जमा राशि (${e(txn.paymentMethod || 'नकद')}):</span><strong style="color:#702477;">${e(MKS.utils.formatINR(txn.paidAmount, true))}</strong></div>
          <div class="inv-sum-row final">
            <span>नया बकाया:</span>
            <span style="color:${(meta.newBalance || 0) > 0 ? '#963d49' : '#702477'};">
              ${(meta.newBalance || 0) === 0 ? 'पूरा भुगतान हो गया (₹0.00)' : e(MKS.utils.formatINR(meta.newBalance || 0, true))}
            </span>
          </div>
          ${meta.newAdvance > 0 ? `<div class="inv-sum-row"><span>अग्रिम जमा शेष:</span><strong style="color:#702477;">${e(MKS.utils.formatINR(meta.newAdvance, true))}</strong></div>` : ''}
        </div>
      </div>
    `;
  }

  async function generateBillPdfBlob(bill, shopInfo) {
    const canvases = await renderBillPages(bill, shopInfo);
    const encodedPages = [];
    for (const canvas of canvases) {
      encodedPages.push(await encodeCanvasForPdf(canvas));
    }
    const blob = buildPdfBinary(encodedPages, PAGE_W_PT, PAGE_H_PT);
    const safeBillNo = String(bill.billNumber || 'BILL').replace(/[^a-zA-Z0-9_-]/g, '-');
    const filename = `Malvi-Kirana-Bill-${safeBillNo}.pdf`;
    return { blob, filename, pageCount: canvases.length };
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 15000);
  }

  async function downloadBillPdf(bill, shopInfo) {
    const { blob, filename, pageCount } = await generateBillPdfBlob(bill, shopInfo);
    triggerBlobDownload(blob, filename);
    return { filename, pageCount, sizeBytes: blob.size };
  }

  function buildWhatsAppText(bill, shopInfo) {
    const dt = new Date(bill.createdAt);
    const upi = MKS.qr.buildUpiPaymentUri(bill, shopInfo);
    const lines = [
      `*${shopInfo.name}*`,
      `${shopInfo.address}`,
      `मोबाइल नंबर: ${shopInfo.phone}`,
      `------------------------`,
      `बिल नंबर: *${bill.billNumber}*`,
      `दिनांक: ${MKS.utils.formatDateShort(dt)} | समय: ${MKS.utils.formatTimeHindi(dt)}`,
      `ग्राहक का नाम: ${bill.customerName || 'नकद ग्राहक'}${bill.customerPhone ? ` (${bill.customerPhone})` : ''}`,
      `------------------------`
    ];
    (bill.items || []).forEach((it, idx) => {
      lines.push(
        `${idx + 1}. ${it.name} — ${MKS.utils.formatQty(it.quantity)} ${it.unit} × ${MKS.utils.formatINR(it.price)} = *${MKS.utils.formatINR(it.total)}*`
      );
    });
    lines.push('------------------------');
    lines.push(`कुल सामान का मूल्य: ${MKS.utils.formatINR(bill.subtotal, true)}`);
    if (bill.discount > 0) lines.push(`छूट: -${MKS.utils.formatINR(bill.discount, true)}`);
    if (bill.additionalCharges > 0) lines.push(`अतिरिक्त शुल्क: +${MKS.utils.formatINR(bill.additionalCharges, true)}`);
    lines.push(`*अंतिम देय राशि: ${MKS.utils.formatINR(bill.finalAmount, true)}*`);
    lines.push(`प्राप्त राशि: ${MKS.utils.formatINR(bill.receivedAmount, true)}`);
    if (bill.dueAmount > 0) lines.push(`*बाकी राशि: ${MKS.utils.formatINR(bill.dueAmount, true)}*`);
    lines.push(`भुगतान का तरीका: ${bill.paymentMethod} (${bill.paymentStatus})`);
    if (upi.valid) {
      lines.push(`UPI ID: ${upi.upiId}`);
    }
    lines.push(`"${shopInfo.footerNote || 'आपका धन्यवाद! पुनः पधारें।'}"`);
    return lines.join('\n');
  }

  async function shareBill(bill, shopInfo) {
    const { blob, filename } = await generateBillPdfBlob(bill, shopInfo);
    const file = new File([blob], filename, { type: 'application/pdf' });
    const summaryText = buildWhatsAppText(bill, shopInfo);

    if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: `बिल ${bill.billNumber} — ${shopInfo.name}`,
          text: summaryText,
          files: [file]
        });
        return { method: 'native_file_share' };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { method: 'cancelled' };
        }
      }
    }

    return { method: 'fallback', blob, filename, summaryText };
  }

  function buildInvoiceHtml(bill, shopInfo) {
    const e = MKS.utils.escapeHtml;
    const dt = new Date(bill.createdAt);
    const upi = MKS.qr.buildUpiPaymentUri(bill, shopInfo);
    const qrImgSrc = upi.valid ? MKS.qr.toDataUrl(upi.uri, 210) : '';

    const rowsHtml = (bill.items || [])
      .map(
        (it) => `
        <tr>
          <td>${e(it.name)}</td>
          <td class="inv-center">${e(MKS.utils.formatQty(it.quantity))} ${e(it.unit)}</td>
          <td class="inv-num">${e(MKS.utils.formatINR(it.price, true))}</td>
          <td class="inv-num"><strong>${e(MKS.utils.formatINR(it.total, true))}</strong></td>
        </tr>`
      )
      .join('');

    const upiHtml = upi.valid
      ? `
        <div class="inv-upi-box">
          <img src="${qrImgSrc}" alt="UPI भुगतान QR कोड" class="inv-upi-qr-img" />
          <div style="min-width:0;">
            <div style="font-weight:800;color:#702477;margin-bottom:4px;">यहाँ स्कैन करके भुगतान करें</div>
            <div style="font-size:0.82rem;font-weight:700;word-break:break-all;">UPI ID: ${e(upi.upiId)}</div>
            <div style="font-size:0.8rem;">मोबाइल नंबर: ${e(upi.upiNumber)}</div>
            <div style="font-size:0.86rem;font-weight:800;color:#702477;margin-top:3px;">राशि: ${e(MKS.utils.formatINR(bill.finalAmount, true))}</div>
            <div style="font-size:0.74rem;color:#963d49;font-weight:700;margin-top:2px;">Google Pay • PhonePe • Paytm</div>
          </div>
        </div>`
      : `
        <div class="inv-upi-warn">
          <div style="font-weight:800;color:#702477;margin-bottom:3px;">यहाँ स्कैन करके भुगतान करें</div>
          <strong>⚠ वैध UPI ID सेट नहीं है</strong>
          <div style="margin-top:4px;">QR कोड दिखाने के लिए <strong>सेटिंग → UPI भुगतान सेटिंग</strong> में अपनी UPI ID दर्ज करें।</div>
          <div style="margin-top:4px;font-weight:700;">भुगतान नंबर: ${e(upi.upiNumber)}</div>
        </div>`;

    return `
      <div class="invoice-sheet">
        <div class="inv-top-grid">
          <div class="inv-left-meta">
            ${shopInfo.udyamNumber ? `<div class="inv-udyam">${e(shopInfo.udyamNumber)}</div>` : ''}
            <h2 class="inv-heading">बिल / INVOICE</h2>
            <p class="inv-meta-line"><strong>बिल नंबर:</strong> ${e(bill.billNumber)}</p>
            <p class="inv-meta-line"><strong>दिनांक:</strong> ${e(MKS.utils.formatDateShort(dt))} (${e(MKS.utils.formatTimeHindi(dt))})</p>
            <p class="inv-meta-line"><strong>ग्राहक का नाम:</strong> ${e(bill.customerName || 'नकद ग्राहक')}${bill.customerPhone ? ` • ${e(bill.customerPhone)}` : ''}</p>
            ${bill.customerAddress ? `<p class="inv-meta-line"><strong>ग्राहक का पता:</strong> ${e(bill.customerAddress)}</p>` : ''}
            <p class="inv-meta-line"><strong>भुगतान का तरीका:</strong> ${e(bill.paymentMethod || 'नकद')} (${e(bill.paymentStatus || 'पूरा भुगतान')})</p>
          </div>
          <div class="inv-right-brand">
            <img src="./assets/images/logo-transparent.png" alt="मालवी किराना स्टोर लोगो" class="inv-logo-img" />
            <h3 class="inv-shop-title">${e(shopInfo.name)}</h3>
            <p class="inv-shop-sub">पता: ${e(shopInfo.address)}</p>
            <p class="inv-shop-sub" style="color:#963d49;font-weight:700;">मोबाइल नंबर: ${e(shopInfo.phone)}</p>
          </div>
        </div>

        <div class="inv-table-scroll">
          <table class="inv-ref-table">
            <thead>
              <tr>
                <th>सामान का नाम</th>
                <th class="inv-center">मात्रा</th>
                <th class="inv-num">दर</th>
                <th class="inv-num">कुल राशि</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>

        <div class="inv-bottom-grid">
          ${upiHtml}
          <div class="inv-totals-box">
            <div class="inv-sum-row"><span>कुल सामान का मूल्य</span><span>${e(MKS.utils.formatINR(bill.subtotal, true))}</span></div>
            <div class="inv-sum-row"><span>छूट</span><span style="color:#963d49;">- ${e(MKS.utils.formatINR(bill.discount, true))}</span></div>
            <div class="inv-sum-row"><span>अतिरिक्त शुल्क</span><span>+ ${e(MKS.utils.formatINR(bill.additionalCharges, true))}</span></div>
            <div class="inv-sum-row final"><span>अंतिम देय राशि</span><span style="color:#702477;">${e(MKS.utils.formatINR(bill.finalAmount, true))}</span></div>
            <div class="inv-sum-row"><span>प्राप्त राशि</span><span>${e(MKS.utils.formatINR(bill.receivedAmount, true))}</span></div>
            <div class="inv-sum-row">
              <span><strong>बाकी राशि</strong></span>
              <strong style="color:${bill.dueAmount > 0 ? '#963d49' : '#702477'};">${e(MKS.utils.formatINR(bill.dueAmount, true))}</strong>
            </div>
          </div>
        </div>

        <div class="inv-footer-grid">
          <div>
            <strong style="color:#702477;">${e(shopInfo.name)}</strong><br/>
            <span>${e(shopInfo.signatureLabel || 'बिल बनाने वाले के हस्ताक्षर')}: ______________</span>
          </div>
          <div style="font-weight:800;color:#963d49;">${e(shopInfo.footerNote || 'आपका धन्यवाद! पुनः पधारें।')}</div>
          <div style="text-align:right;">
            <strong>मोबाइल नंबर: ${e(shopInfo.phone)}</strong><br/>
            <span>पता: ${e(shopInfo.address)}</span>
          </div>
        </div>
      </div>
    `;
  }

  MKS.pdf = {
    generateBillPdfBlob,
    generateLedgerPdfBlob,
    generatePaymentReceiptPdfBlob,
    downloadBillPdf,
    triggerBlobDownload,
    shareBill,
    buildWhatsAppText,
    buildInvoiceHtml,
    buildLedgerStatementHtml,
    buildPaymentReceiptHtml,
    renderBillPages,
    renderLedgerPages
  };
})(window.MKS = window.MKS || {});
