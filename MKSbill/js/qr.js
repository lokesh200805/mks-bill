/* ==========================================================
   js/qr.js — शुद्ध ऑफ़लाइन ISO/IEC 18004 QR कोड जनरेटर और UPI URI निर्माता
   ========================================================== */
'use strict';

(function (MKS) {
  // GF(256) लॉग/एक्सपोनेंट तालिका (प्रिमिटिव पॉलीनॉमियल 0x11D = 285)
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      EXP[i] = EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
      const next = new Uint8Array(poly.length + 1);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEC(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const work = new Uint8Array(data.length + ecCount);
    work.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const coef = work[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          work[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return work.slice(data.length);
  }

  // Error Correction Level M तालिका (संस्करण 1 से 10)
  // blocks: [[count, dataCodewords, ecCodewordsPerBlock], ...]
  const VERSION_SPECS_M = [
    null,
    { ver: 1, totalData: 16, remBits: 0, align: [], blocks: [[1, 16, 10]] },
    { ver: 2, totalData: 28, remBits: 7, align: [6, 18], blocks: [[1, 28, 16]] },
    { ver: 3, totalData: 44, remBits: 7, align: [6, 22], blocks: [[1, 44, 26]] },
    { ver: 4, totalData: 64, remBits: 7, align: [6, 26], blocks: [[2, 32, 18]] },
    { ver: 5, totalData: 86, remBits: 7, align: [6, 30], blocks: [[2, 43, 24]] },
    { ver: 6, totalData: 108, remBits: 7, align: [6, 34], blocks: [[4, 27, 16]] },
    { ver: 7, totalData: 124, remBits: 0, align: [6, 22, 38], blocks: [[4, 31, 18]] },
    { ver: 8, totalData: 154, remBits: 0, align: [6, 24, 42], blocks: [[2, 38, 22], [2, 39, 22]] },
    { ver: 9, totalData: 182, remBits: 0, align: [6, 26, 46], blocks: [[3, 36, 22], [2, 37, 22]] },
    { ver: 10, totalData: 216, remBits: 0, align: [6, 28, 50], blocks: [[4, 43, 26], [1, 44, 26]] }
  ];

  function chooseVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const countBits = v <= 9 ? 8 : 16;
      const neededBits = 4 + countBits + byteLen * 8;
      if (neededBits <= VERSION_SPECS_M[v].totalData * 8) {
        return VERSION_SPECS_M[v];
      }
    }
    throw new Error('QR कोड डेटा बहुत लंबा है।');
  }

  function encodeDataBytes(utf8Bytes, spec) {
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    };

    // Byte mode indicator = 0100
    pushBits(0b0100, 4);
    const countBits = spec.ver <= 9 ? 8 : 16;
    pushBits(utf8Bytes.length, countBits);
    for (const b of utf8Bytes) pushBits(b, 8);

    const maxDataBits = spec.totalData * 8;
    const terminatorLen = Math.min(4, maxDataBits - bits.length);
    for (let i = 0; i < terminatorLen; i++) bits.push(0);

    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      codewords.push(byte);
    }

    const pads = [0xec, 0x11];
    let padIdx = 0;
    while (codewords.length < spec.totalData) {
      codewords.push(pads[padIdx % 2]);
      padIdx++;
    }

    return new Uint8Array(codewords);
  }

  function interleaveBlocks(dataCodewords, spec) {
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [count, dataLen, ecLen] of spec.blocks) {
      for (let b = 0; b < count; b++) {
        const chunk = dataCodewords.slice(offset, offset + dataLen);
        offset += dataLen;
        dataBlocks.push(chunk);
        ecBlocks.push(rsComputeEC(chunk, ecLen));
      }
    }

    const out = [];
    const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) {
        if (i < blk.length) out.push(blk[i]);
      }
    }
    const maxEcLen = Math.max(...ecBlocks.map((b) => b.length));
    for (let i = 0; i < maxEcLen; i++) {
      for (const blk of ecBlocks) {
        if (i < blk.length) out.push(blk[i]);
      }
    }
    return new Uint8Array(out);
  }

  function computeBchFormat(maskIndex) {
    // EC level M = 00
    const data = (0b00 << 3) | (maskIndex & 7);
    let rem = data << 10;
    const poly = 0b10100110111;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 10);
    }
    return ((data << 10) | rem) ^ 0b101010000010010;
  }

  function computeBchVersion(version) {
    let rem = version << 12;
    const poly = 0b1111100100101;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 12);
    }
    return (version << 12) | rem;
  }

  function createMatrix(spec) {
    const size = spec.ver * 4 + 17;
    const modules = Array.from({ length: size }, () => new Int8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setMod = (r, c, dark, func = true) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      modules[r][c] = dark ? 1 : 0;
      if (func) isFunc[r][c] = 1;
    };

    const drawFinder = (row, col) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = row + dr;
          const c = col + dc;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark =
            inBox &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r, c, dark, true);
        }
      }
    };

    const drawAlignment = (row, col) => {
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setMod(row + dr, col + dc, dark, true);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment patterns
    const align = spec.align;
    for (let i = 0; i < align.length; i++) {
      for (let j = 0; j < align.length; j++) {
        const r = align[i];
        const c = align[j];
        if ((i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0)) {
          continue;
        }
        drawAlignment(r, c);
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      const dark = i % 2 === 0;
      if (!isFunc[6][i]) setMod(6, i, dark, true);
      if (!isFunc[i][6]) setMod(i, 6, dark, true);
    }

    // Dark module & reserve format info areas
    setMod(size - 8, 8, true, true);
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        if (!isFunc[8][i]) setMod(8, i, false, true);
        if (!isFunc[i][8]) setMod(i, 8, false, true);
      }
    }
    for (let i = 0; i < 8; i++) {
      if (!isFunc[8][size - 1 - i]) setMod(8, size - 1 - i, false, true);
      if (!isFunc[size - 1 - i][8]) setMod(size - 1 - i, 8, false, true);
    }

    // Version info for >= 7
    if (spec.ver >= 7) {
      const vBits = computeBchVersion(spec.ver);
      for (let i = 0; i < 18; i++) {
        const dark = ((vBits >>> i) & 1) === 1;
        const r = Math.floor(i / 3);
        const c = size - 11 + (i % 3);
        setMod(r, c, dark, true);
        setMod(c, r, dark, true);
      }
    }

    return { size, modules, isFunc };
  }

  function placeDataBits(matrix, allCodewords, remBits) {
    const { size, modules, isFunc } = matrix;
    const totalBits = allCodewords.length * 8 + remBits;
    let bitIdx = 0;

    const getNextBit = () => {
      if (bitIdx >= allCodewords.length * 8) {
        bitIdx++;
        return 0;
      }
      const b = (allCodewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
      bitIdx++;
      return b;
    };

    let upward = true;
    for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
      if (rightCol === 6) rightCol = 5;
      for (let step = 0; step < size; step++) {
        const r = upward ? size - 1 - step : step;
        for (let offset = 0; offset < 2; offset++) {
          const c = rightCol - offset;
          if (!isFunc[r][c] && bitIdx < totalBits) {
            modules[r][c] = getNextBit();
          }
        }
      }
      upward = !upward;
    }
  }

  function applyMask(matrix, maskIndex) {
    const { size, modules, isFunc } = matrix;
    const copy = modules.map((row) => new Int8Array(row));
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (isFunc[r][c]) continue;
        let invert = false;
        switch (maskIndex) {
          case 0: invert = (r + c) % 2 === 0; break;
          case 1: invert = r % 2 === 0; break;
          case 2: invert = c % 3 === 0; break;
          case 3: invert = (r + c) % 3 === 0; break;
          case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: invert = ((r * c) % 2) + ((r * c) % 3) === 0; break;
          case 6: invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; break;
          case 7: invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; break;
        }
        if (invert) copy[r][c] ^= 1;
      }
    }

    // Format info bits लिखें
    const fmt = computeBchFormat(maskIndex);
    for (let i = 0; i <= 5; i++) copy[8][i] = (fmt >>> i) & 1;
    copy[8][7] = (fmt >>> 6) & 1;
    copy[8][8] = (fmt >>> 7) & 1;
    copy[7][8] = (fmt >>> 8) & 1;
    for (let i = 9; i < 15; i++) copy[14 - i][8] = (fmt >>> i) & 1;

    for (let i = 0; i < 8; i++) copy[8][size - 1 - i] = (fmt >>> i) & 1;
    for (let i = 8; i < 15; i++) copy[size - 15 + i][8] = (fmt >>> i) & 1;

    return copy;
  }

  function scoreMask(grid) {
    const n = grid.length;
    let penalty = 0;

    // Rule 1: 5+ consecutive same-color modules
    for (let r = 0; r < n; r++) {
      let runCol = grid[r][0], runLen = 1;
      let runColV = grid[0][r], runLenV = 1;
      for (let c = 1; c < n; c++) {
        if (grid[r][c] === runCol) runLen++;
        else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runCol = grid[r][c];
          runLen = 1;
        }
        if (grid[c][r] === runColV) runLenV++;
        else {
          if (runLenV >= 5) penalty += 3 + (runLenV - 5);
          runColV = grid[c][r];
          runLenV = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
      if (runLenV >= 5) penalty += 3 + (runLenV - 5);
    }

    // Rule 2: 2x2 blocks
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const v = grid[r][c];
        if (grid[r][c + 1] === v && grid[r + 1][c] === v && grid[r + 1][c + 1] === v) {
          penalty += 3;
        }
      }
    }

    // Rule 3: finder-like 1:1:3:1:1 patterns
    const patA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    const patB = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c <= n - 11; c++) {
        let mHA = true, mHB = true, mVA = true, mVB = true;
        for (let k = 0; k < 11; k++) {
          if (grid[r][c + k] !== patA[k]) mHA = false;
          if (grid[r][c + k] !== patB[k]) mHB = false;
          if (grid[c + k][r] !== patA[k]) mVA = false;
          if (grid[c + k][r] !== patB[k]) mVB = false;
        }
        if (mHA || mHB) penalty += 40;
        if (mVA || mVB) penalty += 40;
      }
    }

    // Rule 4: dark ratio
    let darkCount = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) if (grid[r][c]) darkCount++;
    }
    const pct = (darkCount * 100) / (n * n);
    const k = Math.floor(Math.abs(pct - 50) / 5);
    penalty += k * 10;

    return penalty;
  }

  function generateMatrix(text) {
    const utf8Bytes = new TextEncoder().encode(String(text));
    const spec = chooseVersion(utf8Bytes.length);
    const dataCodewords = encodeDataBytes(utf8Bytes, spec);
    const interleaved = interleaveBlocks(dataCodewords, spec);
    const baseMatrix = createMatrix(spec);
    placeDataBits(baseMatrix, interleaved, spec.remBits);

    let bestGrid = null;
    let bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      const masked = applyMask(baseMatrix, m);
      const score = scoreMask(masked);
      if (score < bestScore) {
        bestScore = score;
        bestGrid = masked;
      }
    }
    return bestGrid;
  }

  function drawQrOnCanvas(ctx, text, x, y, targetSizePx, quietModules = 3) {
    const grid = generateMatrix(text);
    const n = grid.length;
    const totalModules = n + quietModules * 2;
    const modPx = Math.max(2, Math.floor(targetSizePx / totalModules));
    const actualSize = modPx * totalModules;
    const startX = Math.round(x + (targetSizePx - actualSize) / 2);
    const startY = Math.round(y + (targetSizePx - actualSize) / 2);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, targetSizePx, targetSizePx);

    ctx.fillStyle = '#000000';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (grid[r][c]) {
          ctx.fillRect(
            startX + (c + quietModules) * modPx,
            startY + (r + quietModules) * modPx,
            modPx,
            modPx
          );
        }
      }
    }
    return { moduleCount: n, actualSize };
  }

  function toDataUrl(text, sizePx = 240) {
    const canvas = document.createElement('canvas');
    canvas.width = sizePx;
    canvas.height = sizePx;
    const ctx = canvas.getContext('2d', { alpha: false });
    drawQrOnCanvas(ctx, text, 0, 0, sizePx, 3);
    return canvas.toDataURL('image/png');
  }

  function isValidUpiId(upiId) {
    const clean = String(upiId || '').trim();
    if (!clean) return false;
    return /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z0-9]{2,64}$/.test(clean);
  }

  function buildUpiPaymentUri(bill, shopInfo) {
    const pa = String((shopInfo && shopInfo.upiId) || '').trim();
    if (!isValidUpiId(pa)) {
      return {
        valid: false,
        reason: 'UPI_NOT_CONFIGURED',
        upiId: pa,
        upiNumber: (shopInfo && (shopInfo.upiNumber || shopInfo.phone)) || '9755434190'
      };
    }

    const pnRaw = String((shopInfo && shopInfo.upiMerchantName) || 'Malvi Kirana Store').trim() || 'Malvi Kirana Store';
    const rawAmount = MKS.utils.round2(bill ? bill.finalAmount : 0);
    const params = [
      `pa=${encodeURIComponent(pa)}`,
      `pn=${encodeURIComponent(pnRaw)}`
    ];
    if (rawAmount > 0) {
      params.push(`am=${rawAmount.toFixed(2)}`);
    }
    params.push('cu=INR');
    if (bill && bill.billNumber) {
      params.push(`tn=${encodeURIComponent(`Bill ${bill.billNumber}`)}`);
    }

    return {
      valid: true,
      uri: `upi://pay?${params.join('&')}`,
      upiId: pa,
      upiNumber: (shopInfo && (shopInfo.upiNumber || shopInfo.phone)) || '9755434190',
      merchantName: pnRaw,
      amount: rawAmount
    };
  }

  MKS.qr = {
    generateMatrix,
    drawQrOnCanvas,
    toDataUrl,
    isValidUpiId,
    buildUpiPaymentUri
  };
})(window.MKS = window.MKS || {});
