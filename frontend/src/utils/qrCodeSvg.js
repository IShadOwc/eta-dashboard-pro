/**
 * Lokalny generator kodów QR (ISO/IEC 18004, Byte Mode, ECC Level L, wersje 1..10)
 * Wzorowany 1:1 na specyfikacji referencyjnej (x = kolumna, y = wiersz).
 * Generuje wektorowy kod SVG w 100% po stronie przeglądarki — sekret 2FA nigdy nie opuszcza serwera!
 */

const VERSION_PARAMS_L = [
  null,
  [26, 7, 1, 19, 0, 0, []],
  [44, 10, 1, 34, 0, 0, [6, 18]],
  [70, 15, 1, 55, 0, 0, [6, 22]],
  [100, 20, 1, 80, 0, 0, [6, 26]],
  [134, 26, 1, 108, 0, 0, [6, 30]],
  [172, 18, 2, 68, 0, 0, [6, 34]],
  [196, 20, 2, 78, 0, 0, [6, 22, 38]],
  [242, 24, 2, 97, 0, 0, [6, 24, 42]],
  [292, 30, 2, 116, 0, 0, [6, 26, 46]],
  [346, 18, 2, 68, 2, 69, [6, 28, 50]]
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

const rsGeneratorPoly = (degree) => {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
};

const rsEncode = (data, ecLen) => {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
};

const getBchFormatBits = (ecLevelBits, maskPattern) => {
  const data = (ecLevelBits << 3) | maskPattern;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
};

const getBchVersionBits = (version) => {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x1f25 << (i - 12);
    }
  }
  return (version << 12) | rem;
};

export const generateQrMatrix = (text) => {
  const utf8Bytes = new TextEncoder().encode(String(text || ''));
  const len = utf8Bytes.length;

  let version = 1;
  for (; version <= 10; version++) {
    const [, , b1, d1, b2, d2] = VERSION_PARAMS_L[version];
    const totalDataCap = b1 * d1 + b2 * d2;
    const headerBytes = version <= 9 ? 2 : 3;
    if (len + headerBytes <= totalDataCap) break;
  }
  if (version > 10) {
    throw new Error('Tekst jest zbyt długi dla lokalnego generatora QR (max ~270 bajtów).');
  }

  const [totalCw, ecLen, b1, d1, b2, d2, alignCenters] = VERSION_PARAMS_L[version];
  const totalDataCw = b1 * d1 + b2 * d2;

  const bitBuf = [];
  const pushBits = (val, count) => {
    for (let i = count - 1; i >= 0; i--) {
      bitBuf.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(len, version <= 9 ? 8 : 16);
  for (let i = 0; i < len; i++) {
    pushBits(utf8Bytes[i], 8);
  }

  const maxBits = totalDataCw * 8;
  for (let i = 0; i < 4 && bitBuf.length < maxBits; i++) {
    bitBuf.push(0);
  }
  while (bitBuf.length % 8 !== 0) {
    bitBuf.push(0);
  }

  const dataBytes = new Uint8Array(totalDataCw);
  const byteLen = bitBuf.length / 8;
  for (let i = 0; i < byteLen; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bitBuf[i * 8 + j];
    }
    dataBytes[i] = b;
  }
  const padBytes = [0xec, 0x11];
  for (let i = byteLen; i < totalDataCw; i++) {
    dataBytes[i] = padBytes[(i - byteLen) % 2];
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let i = 0; i < b1; i++) {
    const block = dataBytes.subarray(offset, offset + d1);
    offset += d1;
    dataBlocks.push(block);
    ecBlocks.push(rsEncode(block, ecLen));
  }
  for (let i = 0; i < b2; i++) {
    const block = dataBytes.subarray(offset, offset + d2);
    offset += d2;
    dataBlocks.push(block);
    ecBlocks.push(rsEncode(block, ecLen));
  }

  const finalCodewords = new Uint8Array(totalCw);
  let cwIdx = 0;
  const maxDataBlockLen = Math.max(d1, d2);
  for (let i = 0; i < maxDataBlockLen; i++) {
    for (let b = 0; b < dataBlocks.length; b++) {
      if (i < dataBlocks[b].length) {
        finalCodewords[cwIdx++] = dataBlocks[b][i];
      }
    }
  }
  for (let i = 0; i < ecLen; i++) {
    for (let b = 0; b < ecBlocks.length; b++) {
      finalCodewords[cwIdx++] = ecBlocks[b][i];
    }
  }

  const size = version * 4 + 17;
  // modules[y][x] gdzie y = wiersz (0..size-1), x = kolumna (0..size-1)
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunction = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunctionModule = (x, y, dark) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    modules[y][x] = dark ? 1 : 0;
    isFunction[y][x] = 1;
  };

  // Finder patterns + separatory (środki w (3,3), (size-4,3), (3,size-4))
  const drawFinder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (0 <= x && x < size && 0 <= y && y < size) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFunctionModule(x, y, dist !== 2 && dist !== 4);
        }
      }
    }
  };

  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  // Timing patterns
  for (let i = 0; i < size; i++) {
    if (!isFunction[6][i]) setFunctionModule(i, 6, i % 2 === 0);
    if (!isFunction[i][6]) setFunctionModule(6, i, i % 2 === 0);
  }

  // Alignment patterns
  for (const cy of alignCenters) {
    for (const cx of alignCenters) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunctionModule(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Rezerwacja miejsca na Format Info + Dark Module (x=8, y=size-8)
  for (let i = 0; i <= 5; i++) setFunctionModule(8, i, false);
  setFunctionModule(8, 7, false);
  setFunctionModule(8, 8, false);
  setFunctionModule(7, 8, false);
  for (let i = 9; i < 15; i++) setFunctionModule(14 - i, 8, false);
  for (let i = 0; i < 8; i++) setFunctionModule(size - 1 - i, 8, false);
  for (let i = 8; i < 15; i++) setFunctionModule(8, size - 15 + i, false);
  setFunctionModule(8, size - 8, true);

  // Version info dla version >= 7
  if (version >= 7) {
    const vBits = getBchVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunctionModule(a, b, bit);
      setFunctionModule(b, a, bit);
    }
  }

  // Wypełnienie bitów danych zygzakiem
  let bitIdx = 0;
  const totalBits = finalCodewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((finalCodewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
            bitIdx++;
          }
          // Mask pattern 0: (x + y) % 2 === 0
          if ((x + y) % 2 === 0) dark = !dark;
          modules[y][x] = dark ? 1 : 0;
        }
      }
    }
  }

  // Zapis właściwych bitów Format Info (ECC Level L = 01, Mask = 000)
  const formatBits = getBchFormatBits(0b01, 0);
  for (let i = 0; i <= 5; i++) setFunctionModule(8, i, ((formatBits >>> i) & 1) !== 0);
  setFunctionModule(8, 7, ((formatBits >>> 6) & 1) !== 0);
  setFunctionModule(8, 8, ((formatBits >>> 7) & 1) !== 0);
  setFunctionModule(7, 8, ((formatBits >>> 8) & 1) !== 0);
  for (let i = 9; i < 15; i++) setFunctionModule(14 - i, 8, ((formatBits >>> i) & 1) !== 0);

  for (let i = 0; i < 8; i++) setFunctionModule(size - 1 - i, 8, ((formatBits >>> i) & 1) !== 0);
  for (let i = 8; i < 15; i++) setFunctionModule(8, size - 15 + i, ((formatBits >>> i) & 1) !== 0);

  return modules;
};

/**
 * Zwraca kompletny kod SVG dla podanego tekstu / adresu otpauth://
 */
export const generateQrSvgDataUrl = (text, margin = 4) => {
  const matrix = generateQrMatrix(text);
  const size = matrix.length;
  const total = size + margin * 2;

  let pathD = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (matrix[y][x]) {
        pathD += `M${x + margin},${y + margin}h1v1h-1z`;
      }
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#ffffff"/><path d="${pathD}" fill="#000000"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};
