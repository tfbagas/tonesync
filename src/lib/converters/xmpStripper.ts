const LATIN1_DECODER = new TextDecoder('latin1');
const UTF8_ENCODER = new TextEncoder();

const XMP_HISTORY_TAG_REGEX = /<xmpMM:History\b[^>]*>[\s\S]*?<\/xmpMM:History>/i;
const COMPACT_HISTORY_REPLACEMENT = '<xmpMM:History><rdf:Seq/></xmpMM:History>';

export interface XmpHistoryInspection {
  hasHistory: boolean;
  historyBytes: number;
  estimatedSavingsBytes: number;
}

export interface XmpStripResult {
  buffer: ArrayBuffer;
  stripped: boolean;
  bytesSaved: number;
}

function findXmpWindowOffset(bytes: Uint8Array): { windowStart: number; text: string } {
  // Scan the trailing 2 MB (or full file if smaller) where Adobe writes XMP
  const maxScan = 2 * 1024 * 1024;
  const windowStart = Math.max(0, bytes.length - maxScan);
  const text = LATIN1_DECODER.decode(bytes.subarray(windowStart));
  return { windowStart, text };
}

export function inspectXmpHistory(buffer: ArrayBuffer): XmpHistoryInspection {
  const bytes = new Uint8Array(buffer);
  const { text } = findXmpWindowOffset(bytes);
  const match = XMP_HISTORY_TAG_REGEX.exec(text);
  if (!match) {
    return { hasHistory: false, historyBytes: 0, estimatedSavingsBytes: 0 };
  }

  const historyBytes = match[0].length;
  const savings = Math.max(0, historyBytes - COMPACT_HISTORY_REPLACEMENT.length);
  return {
    hasHistory: savings > 0,
    historyBytes,
    estimatedSavingsBytes: savings,
  };
}

function isPrintableTag(bytes: Uint8Array, offset: number): boolean {
  for (let i = 0; i < 4; i++) {
    const b = bytes[offset + i];
    if (b < 0x20 || b > 0x7e) return false;
  }
  return true;
}

/**
 * Strips verbose `<xmpMM:History>` logs inside `.aep` files while preserving
 * `<xmp:CreatorTool>` and all composition/layer chunks intact.
 * Supports both RIFX-chunked XMP (`XMP ` / `xmp `) with accurate chunk + RIFX
 * size recalculation and Adobe's appended trailing `<?xpacket>` layout.
 */
export function stripXmpEditHistoryFromBuffer(buffer: ArrayBuffer): XmpStripResult {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const { windowStart, text } = findXmpWindowOffset(bytes);
  const match = XMP_HISTORY_TAG_REGEX.exec(text);

  if (!match || match.index === undefined) {
    return { buffer, stripped: false, bytesSaved: 0 };
  }

  const historyStart = windowStart + match.index;
  const historyEnd = historyStart + match[0].length;
  const replacementBytes = UTF8_ENCODER.encode(COMPACT_HISTORY_REPLACEMENT);

  if (historyEnd - historyStart <= replacementBytes.length) {
    return { buffer, stripped: false, bytesSaved: 0 };
  }

  const isRifx =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x58;

  // Walk top-level RIFX chunks to see if `<xmpMM:History>` lives inside a RIFX chunk
  let enclosingChunk: { tagOffset: number; oldSize: number; oldPaddedEnd: number } | null = null;
  let rifxContainerEnd = bytes.length;

  if (isRifx) {
    const declaredRiffSize = view.getUint32(4, false);
    if (declaredRiffSize + 8 <= bytes.length) {
      rifxContainerEnd = declaredRiffSize + 8;
    }

    let off = 12;
    while (off + 8 <= rifxContainerEnd && isPrintableTag(bytes, off)) {
      const size = view.getUint32(off + 4, false);
      const dataStart = off + 8;
      const paddedSize = size + (size % 2);
      const paddedEnd = dataStart + paddedSize;
      if (paddedSize < 0 || paddedEnd > bytes.length) break;

      if (historyStart >= dataStart && historyEnd <= dataStart + size) {
        enclosingChunk = { tagOffset: off, oldSize: size, oldPaddedEnd: paddedEnd };
        break;
      }

      if (paddedEnd <= off) break;
      off = paddedEnd;
    }
  }

  if (enclosingChunk) {
    // Chunked RIFX XMP: splice inside chunk, adjust 2-byte IFF padding, update chunk size + RIFX total size
    const { tagOffset, oldSize, oldPaddedEnd } = enclosingChunk;
    const oldDataEnd = tagOffset + 8 + oldSize;
    const delta = replacementBytes.length - (historyEnd - historyStart);
    const newSize = oldSize + delta;
    const newPad = newSize % 2;
    const newPaddedLen = newSize + newPad;

    const beforeHistory = bytes.subarray(0, historyStart);
    const afterHistoryInChunk = bytes.subarray(historyEnd, oldDataEnd);
    const afterChunk = bytes.subarray(oldPaddedEnd);

    const newTotalLen = tagOffset + 8 + newPaddedLen + afterChunk.length;
    const out = new Uint8Array(newTotalLen);
    const outView = new DataView(out.buffer);

    out.set(bytes.subarray(0, historyStart), 0);
    out.set(replacementBytes, beforeHistory.length);
    out.set(afterHistoryInChunk, beforeHistory.length + replacementBytes.length);
    // Zero pad byte if odd chunk length
    if (newPad === 1) {
      out[tagOffset + 8 + newSize] = 0x00;
    }
    out.set(afterChunk, tagOffset + 8 + newPaddedLen);

    // Update enclosing chunk's 4-byte big-endian size
    outView.setUint32(tagOffset + 4, newSize, false);
    // Update outer RIFX total size (`rifxContainerEnd` shifted by chunk padded delta)
    const containerDelta = newPaddedLen - (oldPaddedEnd - (tagOffset + 8));
    const newRifxSize = rifxContainerEnd + containerDelta - 8;
    outView.setUint32(4, newRifxSize, false);

    // Guard against misaligned chunk sizes before returning stripped buffer
    const expectedEnd = newRifxSize + 8;
    let verifyOff = 12;
    let valid = expectedEnd <= out.length && expectedEnd >= 12;
    while (valid && verifyOff + 8 <= expectedEnd) {
      const sz = outView.getUint32(verifyOff + 4, false);
      const next = verifyOff + 8 + sz + (sz % 2);
      if (next <= verifyOff || next > expectedEnd) {
        valid = false;
        break;
      }
      verifyOff = next;
    }
    if (!valid || verifyOff !== expectedEnd) {
      return { buffer, stripped: false, bytesSaved: 0 };
    }

    return {
      buffer: out.buffer,
      stripped: true,
      bytesSaved: bytes.length - out.length,
    };
  }

  // Trailing XMP packet appended after `rifxContainerEnd` (real Adobe AE .aep layout)
  const out = new Uint8Array(bytes.length - (historyEnd - historyStart) + replacementBytes.length);
  out.set(bytes.subarray(0, historyStart), 0);
  out.set(replacementBytes, historyStart);
  out.set(bytes.subarray(historyEnd), historyStart + replacementBytes.length);

  return {
    buffer: out.buffer,
    stripped: true,
    bytesSaved: bytes.length - out.length,
  };
}
