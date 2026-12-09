import {
  type AdobeVersionId,
  type ConvertResult,
  type HeadHexDebug,
  type LegacyChunkRisk,
  type OutputNamingPattern,
  type ParsedProjectInfo,
  type SupportedFileKind,
  buildOutputFileName,
  formatHexByte,
} from './types.ts';
import {
  type AeVersionEntry,
  decodeAeFileVersionWord,
  encodeAeFormatWord0,
  formatHexWord32,
  getAeVersionByFormatWord,
  getAeVersionById,
  getAeVersionByMajorMinor,
} from './versionMaps.ts';
import { inspectAfterEffectsProject } from '../inspectors/afterEffectsInspector.ts';
import { inspectXmpHistory, stripXmpEditHistoryFromBuffer } from './xmpStripper.ts';

const MAGIC_RIFX = [0x52, 0x49, 0x46, 0x58] as const; // "RIFX"
const MAGIC_EGG = [0x45, 0x67, 0x67, 0x21] as const; // "Egg!" (.aep)
const MAGIC_FAFX = [0x46, 0x61, 0x46, 0x58] as const; // "FaFX" (.ffx)
const TAG_HEAD = [0x68, 0x65, 0x61, 0x64] as const; // "head"
const TAG_SVAP = [0x73, 0x76, 0x61, 0x70] as const; // "svap"
const TAG_LIST = [0x4c, 0x49, 0x53, 0x54] as const; // "LIST"
const LATIN1_DECODER = new TextDecoder('latin1');

// Max fixed-struct payload sizes accepted safely by AE CC 2018 (v15) and older readers
const LEGACY_STRUCT_MAX_SIZES: Record<string, number> = {
  head: 20,
  cdta: 160,
  ldta: 144,
  idta: 38,
};

function readTagAscii(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

interface RifxAuditResult {
  rifxDeclaredSize: number;
  rifxEnd: number;
  integrityOk: boolean;
  legacyOversizedChunks: LegacyChunkRisk[];
}

/**
 * Recursively walks RIFX & nested LIST chunks to verify exact `uint32` sizes,
 * 2-byte IFF padding bounds, and post-2018 oversized struct chunks that trigger (33 :: 5).
 */
export function auditRifxStructure(buffer: ArrayBuffer): RifxAuditResult {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes.length < 12 || !matchesBytes(bytes, 0, MAGIC_RIFX)) {
    return { rifxDeclaredSize: 0, rifxEnd: 0, integrityOk: false, legacyOversizedChunks: [] };
  }

  const rifxDeclaredSize = view.getUint32(4, false);
  const rifxEnd = Math.min(bytes.length, rifxDeclaredSize + 8);
  let integrityOk = rifxDeclaredSize >= 4 && rifxDeclaredSize + 8 <= bytes.length;
  const legacyOversizedChunks: LegacyChunkRisk[] = [];

  const walkRange = (start: number, end: number, depth: number) => {
    if (depth > 32) {
      integrityOk = false;
      return;
    }
    let off = start;
    while (off + 8 <= end) {
      const size = view.getUint32(off + 4, false);
      const dataStart = off + 8;
      const dataEnd = dataStart + size;
      const paddedEnd = dataEnd + (size % 2);
      if (dataEnd > end || paddedEnd > bytes.length) {
        integrityOk = false;
        return;
      }

      if (matchesBytes(bytes, off, TAG_LIST) && size >= 4) {
        walkRange(dataStart + 4, dataEnd, depth + 1);
      } else {
        const tag = readTagAscii(bytes, off);
        const legacyMax = LEGACY_STRUCT_MAX_SIZES[tag];
        if (legacyMax !== undefined && size > legacyMax) {
          legacyOversizedChunks.push({ tag, offset: off, size, legacyMax });
        }
      }

      if (paddedEnd <= off) {
        integrityOk = false;
        return;
      }
      off = paddedEnd;
    }
    if (off !== end && off !== end + 1) {
      integrityOk = false;
    }
  };

  if (integrityOk) {
    walkRange(12, rifxEnd, 0);
  }

  return { rifxDeclaredSize, rifxEnd, integrityOk, legacyOversizedChunks };
}

function concatUint8Arrays(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/**
 * Rebuilds a RIFX container recursively so oversized post-2018 struct chunks
 * (`head`, `cdta`, `ldta`, `idta`) are clamped cleanly to <= CC 2018 limits with
 * exact recalculated `uint32` LIST/RIFX chunk sizes and 2-byte IFF padding.
 */
function normalizeLegacyCrossGenRifx(
  sourceBytes: Uint8Array<ArrayBuffer>
): { bytes: Uint8Array<ArrayBuffer>; normalizedCount: number } | null {
  const view = new DataView(sourceBytes.buffer, sourceBytes.byteOffset, sourceBytes.byteLength);
  const audit = auditRifxStructure(sourceBytes.buffer);
  if (!audit.integrityOk || audit.legacyOversizedChunks.length === 0) {
    return null;
  }

  let normalizedCount = 0;

  const rebuildRange = (start: number, end: number, depth: number): Uint8Array | null => {
    if (depth > 32) return null;
    const chunks: Uint8Array[] = [];
    let off = start;
    while (off + 8 <= end) {
      const size = view.getUint32(off + 4, false);
      const dataStart = off + 8;
      const dataEnd = dataStart + size;
      const paddedEnd = dataEnd + (size % 2);
      if (dataEnd > end || paddedEnd > sourceBytes.length) return null;

      let newPayload: Uint8Array;
      if (matchesBytes(sourceBytes, off, TAG_LIST) && size >= 4) {
        const listType = sourceBytes.subarray(dataStart, dataStart + 4);
        const rebuiltChildren = rebuildRange(dataStart + 4, dataEnd, depth + 1);
        if (!rebuiltChildren) return null;
        newPayload = concatUint8Arrays([listType, rebuiltChildren]);
      } else {
        const tag = readTagAscii(sourceBytes, off);
        const legacyMax = LEGACY_STRUCT_MAX_SIZES[tag];
        if (legacyMax !== undefined && size > legacyMax) {
          newPayload = sourceBytes.subarray(dataStart, dataStart + legacyMax);
          normalizedCount += 1;
        } else {
          newPayload = sourceBytes.subarray(dataStart, dataEnd);
        }
      }

      const pad = newPayload.length % 2;
      const chunkBuf = new Uint8Array(8 + newPayload.length + pad);
      const chunkView = new DataView(chunkBuf.buffer);
      chunkBuf.set(sourceBytes.subarray(off, off + 4), 0);
      chunkView.setUint32(4, newPayload.length, false);
      chunkBuf.set(newPayload, 8);
      chunks.push(chunkBuf);

      off = paddedEnd;
    }

    if (off !== end && off !== end + 1) return null;
    return concatUint8Arrays(chunks);
  };

  const rebuiltBody = rebuildRange(12, audit.rifxEnd, 0);
  if (!rebuiltBody || normalizedCount === 0) return null;

  const trailingBytes = sourceBytes.subarray(audit.rifxEnd);
  const newRifxPayloadSize = 4 + rebuiltBody.length;
  const out = new Uint8Array(new ArrayBuffer(12 + rebuiltBody.length + trailingBytes.length));
  const outView = new DataView(out.buffer);
  out.set(sourceBytes.subarray(0, 12), 0);
  outView.setUint32(4, newRifxPayloadSize, false);
  out.set(rebuiltBody, 12);
  if (trailingBytes.length > 0) {
    out.set(trailingBytes, 12 + rebuiltBody.length);
  }

  // Strictly verify rebuilt container integrity before accepting
  const postAudit = auditRifxStructure(out.buffer);
  if (!postAudit.integrityOk || postAudit.legacyOversizedChunks.length > 0) {
    return null;
  }

  return { bytes: out, normalizedCount };
}

function matchesBytes(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  if (offset + expected.length > bytes.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected[i]) return false;
  }
  return true;
}

interface RifxHeaderLocations {
  containerForm: 'Egg!' | 'FaFX';
  rifxDeclaredSize: number;
  headTagOffset: number;
  headChunkSize: number;
  svapTagOffset?: number;
  svapChunkSize?: number;
  svapDataOffset?: number;
}

function locateRifxHeaders(buffer: ArrayBuffer): RifxHeaderLocations {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (bytes.length < 28) {
    throw new Error('File is too small to be a valid After Effects RIFX container.');
  }

  if (!matchesBytes(bytes, 0, MAGIC_RIFX)) {
    throw new Error('Invalid After Effects file: missing "RIFX" magic header.');
  }

  let containerForm: 'Egg!' | 'FaFX';
  if (matchesBytes(bytes, 8, MAGIC_EGG)) {
    containerForm = 'Egg!';
  } else if (matchesBytes(bytes, 8, MAGIC_FAFX)) {
    containerForm = 'FaFX';
  } else {
    throw new Error('Invalid After Effects file: expected "Egg!" (.aep) or "FaFX" (.ffx) form header.');
  }

  const rifxDeclaredSize = view.getUint32(4, false);
  const containerEnd =
    rifxDeclaredSize >= 4 && rifxDeclaredSize + 8 <= bytes.length
      ? rifxDeclaredSize + 8
      : bytes.length;

  let headTagOffset = -1;
  let headChunkSize = 0;
  let svapTagOffset: number | undefined;
  let svapChunkSize: number | undefined;
  let svapDataOffset: number | undefined;

  let offset = 12;
  while (offset + 8 <= containerEnd) {
    const chunkSize = view.getUint32(offset + 4, false);
    if (matchesBytes(bytes, offset, TAG_SVAP) && chunkSize === 4 && offset + 12 <= containerEnd) {
      svapTagOffset = offset;
      svapChunkSize = chunkSize;
      svapDataOffset = offset + 8;
    } else if (matchesBytes(bytes, offset, TAG_HEAD) && headTagOffset === -1) {
      if (offset + 8 + chunkSize > containerEnd || chunkSize < 12) {
        throw new Error(`Corrupt "head" chunk at offset 0x${offset.toString(16)} (size ${chunkSize}).`);
      }
      headTagOffset = offset;
      headChunkSize = chunkSize;
    }

    // Stop once both head and svap are found (or after scanning past initial header chunks)
    if (headTagOffset !== -1 && (svapDataOffset !== undefined || offset > 512)) {
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (paddedSize <= 0 || offset + 8 + paddedSize > containerEnd) {
      break;
    }
    offset += 8 + paddedSize;
  }

  if (headTagOffset === -1) {
    const scanLimit = Math.min(bytes.length - 12, 4096);
    for (let i = 12; i <= scanLimit; i++) {
      if (matchesBytes(bytes, i, TAG_HEAD)) {
        const chunkSize = view.getUint32(i + 4, false);
        if (chunkSize >= 12 && i + 8 + chunkSize <= bytes.length) {
          headTagOffset = i;
          headChunkSize = chunkSize;
          break;
        }
      }
    }
  }

  if (headTagOffset === -1) {
    throw new Error('Could not locate "head" chunk inside RIFX container.');
  }

  return {
    containerForm,
    rifxDeclaredSize,
    headTagOffset,
    headChunkSize,
    svapTagOffset,
    svapChunkSize,
    svapDataOffset,
  };
}

interface XmpVersionHint {
  agentText: string;
  entry: AeVersionEntry | null;
  major: number | null;
  minor: number;
}

function parseAeAgentString(agentText: string): XmpVersionHint | null {
  const cleaned = agentText.trim();
  if (!cleaned || !/After\s*Effects/i.test(cleaned)) return null;

  const numericMatch = /(?:After\s*Effects[^0-9]{0,20}|v|\()(\d{2})\.(\d{1,2})\b/i.exec(cleaned);
  if (numericMatch) {
    const major = Number(numericMatch[1]);
    const minor = Number(numericMatch[2]);
    const entry = getAeVersionByMajorMinor(major, minor);
    if (entry) {
      return { agentText: cleaned, entry, major, minor };
    }
  }

  const yearMatch = /\b(2026|2025|2024|2023|2022|2021|2020|2019|2018|2017|2015\.3|2015|2014)\b/.exec(cleaned);
  if (yearMatch) {
    const entry = getAeVersionById(yearMatch[1] as AdobeVersionId);
    return { agentText: cleaned, entry, major: entry.major, minor: entry.minor };
  }

  return null;
}

/**
 * Scans trailing & leading regions of the buffer for XMP `<xmp:CreatorTool>`
 * or `<stEvt:softwareAgent>` belonging specifically to Adobe After Effects.
 */
function extractXmpAeVersionHint(buffer: ArrayBuffer): XmpVersionHint | null {
  const bytes = new Uint8Array(buffer);
  const windowSize = 512 * 1024;

  const regions: Uint8Array[] = [];
  if (bytes.length <= windowSize * 2) {
    regions.push(bytes);
  } else {
    regions.push(bytes.subarray(bytes.length - windowSize));
    regions.push(bytes.subarray(0, windowSize));
  }

  const tagPatterns = [
    /<xmp:CreatorTool>([^<]{4,140})<\/xmp:CreatorTool>/gi,
    /<stEvt:softwareAgent>([^<]{4,140})<\/stEvt:softwareAgent>/gi,
    /xmp:CreatorTool="([^"]{4,140})"/gi,
    /stEvt:softwareAgent="([^"]{4,140})"/gi,
  ];

  for (const slice of regions) {
    const text = LATIN1_DECODER.decode(slice);
    for (const pattern of tagPatterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const parsed = parseAeAgentString(match[1]);
        if (parsed) return parsed;
      }
    }
  }

  return null;
}

export interface DetectedAeVersion {
  entry: AeVersionEntry | null;
  rawWord0: number;
  rawVersionWord: number;
  decodedVersionString: string;
  detectionSource: 'head-word1' | 'head-word1+xmp' | 'fafx-head' | 'format-word0' | 'xmp-fallback' | 'unknown';
  xmpAgent?: string;
}

/**
 * Multi-layer AE version detection calibrated against genuine Adobe binaries:
 * - For `Egg!` (`.aep`):
 *   - `head` Word 0 (`+0..3`) = `(formatByte << 16) | formatRev`
 *   - `head` Word 1 (`+4..7`) = 32-bit `PF_VERSION` (`major`, `minor`, `bugfix`, `stage`, `build`)
 * - For `FaFX` (`.ffx`):
 *   - `head` Word 1 (`+4..7`) = `formatByte` (`0x57..0x61`)
 *   - `head` Word 2 (`+8..11`) = `formatRev`
 * - Secondary verification: XMP `<xmp:CreatorTool>` / `<stEvt:softwareAgent>`.
 */
export function detectAeVersion(
  buffer: ArrayBuffer,
  headDataOffset: number,
  containerForm: 'Egg!' | 'FaFX' = 'Egg!'
): DetectedAeVersion {
  const view = new DataView(buffer);
  const rawWord0 = view.getUint32(headDataOffset, false);
  const rawWord1 = view.getUint32(headDataOffset + 4, false);
  const rawWord2 = view.getUint32(headDataOffset + 8, false);
  const xmpHint = extractXmpAeVersionHint(buffer);

  if (containerForm === 'FaFX') {
    const formatByte = rawWord1 & 0xff;
    const formatRev = rawWord2 & 0xffff;
    let entry = getAeVersionByFormatWord(formatByte, formatRev);

    // Refine shared format bytes using XMP when available (e.g. 0x57 CC 2014 vs 2015, or 0x5F in 2024/2025/2026)
    if (entry && xmpHint?.entry) {
      if (formatByte === 0x57 && formatRev <= 0x02 && xmpHint.entry.id === '2015') {
        entry = xmpHint.entry;
      } else if (formatByte === 0x5f && (xmpHint.entry.id === '2025' || xmpHint.entry.id === '2026')) {
        entry = xmpHint.entry;
      }
    }

    if (entry) {
      return {
        entry,
        rawWord0,
        rawVersionWord: rawWord1,
        decodedVersionString: `0x${formatHexByte(formatByte)} rev ${formatRev}`,
        detectionSource: 'fafx-head',
        xmpAgent: xmpHint?.agentText,
      };
    }

    if (xmpHint?.entry) {
      return {
        entry: xmpHint.entry,
        rawWord0,
        rawVersionWord: rawWord1,
        decodedVersionString: `v${xmpHint.major ?? xmpHint.entry.major}.${xmpHint.minor}`,
        detectionSource: 'xmp-fallback',
        xmpAgent: xmpHint.agentText,
      };
    }

    return {
      entry: null,
      rawWord0,
      rawVersionWord: rawWord1,
      decodedVersionString: `0x${formatHexByte(formatByte)} rev ${formatRev}`,
      detectionSource: 'unknown',
      xmpAgent: xmpHint?.agentText,
    };
  }

  // `Egg!` (.aep) detection: Primary = Word 1 PF_VERSION
  const decoded = decodeAeFileVersionWord(rawWord1);
  if (decoded) {
    const entry = getAeVersionByMajorMinor(decoded.major, decoded.minor);
    if (entry) {
      const versionStr = `v${decoded.major}.${decoded.minor}.${decoded.bugfix}`;
      return {
        entry,
        rawWord0,
        rawVersionWord: rawWord1,
        decodedVersionString: versionStr,
        detectionSource: xmpHint ? 'head-word1+xmp' : 'head-word1',
        xmpAgent: xmpHint?.agentText,
      };
    }
  }

  // Secondary = Word 0 format tag (byte +1 + rev)
  const formatByte = (rawWord0 >>> 16) & 0xff;
  const formatRev = rawWord0 & 0xffff;
  const formatEntry = getAeVersionByFormatWord(formatByte, formatRev);
  if (formatEntry) {
    return {
      entry: formatEntry,
      rawWord0,
      rawVersionWord: rawWord1,
      decodedVersionString: `0x${formatHexByte(formatByte)} rev ${formatRev}`,
      detectionSource: 'format-word0',
      xmpAgent: xmpHint?.agentText,
    };
  }

  // Tertiary = XMP CreatorTool
  if (xmpHint?.entry) {
    return {
      entry: xmpHint.entry,
      rawWord0,
      rawVersionWord: rawWord1,
      decodedVersionString: `v${xmpHint.major ?? xmpHint.entry.major}.${xmpHint.minor}`,
      detectionSource: 'xmp-fallback',
      xmpAgent: xmpHint.agentText,
    };
  }

  return {
    entry: null,
    rawWord0,
    rawVersionWord: rawWord1,
    decodedVersionString: formatHexWord32(rawWord1),
    detectionSource: 'unknown',
    xmpAgent: xmpHint?.agentText,
  };
}

export function inspectAfterEffectsBuffer(
  buffer: ArrayBuffer,
  kind: Extract<SupportedFileKind, 'aep' | 'ffx'>
): ParsedProjectInfo {
  const {
    containerForm,
    rifxDeclaredSize,
    headTagOffset,
    headChunkSize,
    svapTagOffset,
    svapChunkSize,
    svapDataOffset,
  } = locateRifxHeaders(buffer);
  const headDataOffset = headTagOffset + 8;
  const versionWordOffset = headDataOffset + 4;
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const rifxAudit = auditRifxStructure(buffer);
  const detected = detectAeVersion(buffer, headDataOffset, containerForm);
  const previewLen = Math.min(headChunkSize, bytes.length - headDataOffset);
  const rawBytes = Array.from(bytes.subarray(headDataOffset, headDataOffset + previewLen));
  const rawSvapWord = svapDataOffset !== undefined ? view.getUint32(svapDataOffset, false) : undefined;
  const inspection = inspectAfterEffectsProject(buffer);
  const xmpHistory = inspectXmpHistory(buffer);

  const aeDebug: HeadHexDebug = {
    containerForm,
    rifxDeclaredSize,
    rifxIntegrityOk: rifxAudit.integrityOk,
    headTagOffset,
    headChunkSize,
    headDataOffset,
    versionWordOffset,
    svapTagOffset,
    svapChunkSize,
    svapDataOffset,
    rawSvapWord,
    legacyOversizedChunks: rifxAudit.legacyOversizedChunks,
    rawBytes,
    rawWord0: detected.rawWord0,
    rawVersionWord: detected.rawVersionWord,
    decodedVersionString: detected.decodedVersionString,
    detectionSource: detected.detectionSource,
    xmpAgent: detected.xmpAgent,
  };

  return {
    kind,
    detectedVersionId: detected.entry ? detected.entry.id : null,
    detectedShortLabel: detected.entry
      ? detected.entry.shortLabel
      : `Unknown AE (${formatHexWord32(detected.rawVersionWord)})`,
    detectedLabel: detected.entry
      ? `${detected.entry.shortLabel} (${detected.decodedVersionString})`
      : `Unknown AE (${formatHexWord32(detected.rawVersionWord)})`,
    rawVersionToken: detected.entry ? detected.decodedVersionString : formatHexWord32(detected.rawVersionWord),
    detectedPlugins: inspection.plugins.map((p) => p.name),
    xmpHistorySavingsBytes: xmpHistory.estimatedSavingsBytes,
    inspection,
    aeDebug,
  };
}

export interface PatchAeOptions {
  namingPattern?: OutputNamingPattern;
  stripXmpHistory?: boolean;
}

export function patchAeVersion(
  buffer: ArrayBuffer,
  originalFileName: string,
  kind: Extract<SupportedFileKind, 'aep' | 'ffx'>,
  targetVersionId: AdobeVersionId,
  namingPatternOrOptions: OutputNamingPattern | PatchAeOptions = 'append-tag'
): ConvertResult {
  const options: PatchAeOptions =
    typeof namingPatternOrOptions === 'string'
      ? { namingPattern: namingPatternOrOptions }
      : namingPatternOrOptions;
  const namingPattern = options.namingPattern ?? 'append-tag';

  const {
    containerForm,
    rifxDeclaredSize,
    headTagOffset,
    headChunkSize,
    svapTagOffset,
    svapChunkSize,
    svapDataOffset,
  } = locateRifxHeaders(buffer);
  const headDataOffset = headTagOffset + 8;
  const versionWordOffset = headDataOffset + 4;

  const detected = detectAeVersion(buffer, headDataOffset, containerForm);
  const targetEntry = getAeVersionById(targetVersionId);

  const outBytes = new Uint8Array(buffer).slice();
  const outView = new DataView(outBytes.buffer);
  const previewLen = Math.min(headChunkSize, outBytes.length - headDataOffset);
  const rawBytes = Array.from(outBytes.subarray(headDataOffset, headDataOffset + previewLen));
  const rawSvapWord = svapDataOffset !== undefined ? outView.getUint32(svapDataOffset, false) : undefined;

  let patchedWord0 = detected.rawWord0;
  let patchedVersionWord = detected.rawVersionWord;
  let patchedSvapWord = rawSvapWord;
  let patchedVersionString = `v${targetEntry.major}.${targetEntry.minor}.0`;

  if (containerForm === 'FaFX') {
    // FaFX `.ffx`: W1 = formatByte, W2 = formatRev (W0=3 and W3=flags stay intact)
    if (headDataOffset + 12 > headDataOffset + headChunkSize) {
      throw new Error('FaFX "head" chunk is too short to patch version words safely.');
    }
    outView.setUint32(headDataOffset + 4, targetEntry.formatByte, false);
    outView.setUint32(headDataOffset + 8, targetEntry.formatRev, false);
    patchedVersionWord = targetEntry.formatByte;
    patchedVersionString = `0x${formatHexByte(targetEntry.formatByte)} rev ${targetEntry.formatRev}`;
  } else {
    // Egg! `.aep`: patch W0 & W1 strictly in-place within `headChunkSize` bounds
    if (headDataOffset + 8 > headDataOffset + headChunkSize) {
      throw new Error('Egg! "head" chunk is too short to patch version words safely.');
    }
    patchedWord0 = encodeAeFormatWord0(targetEntry.formatByte, targetEntry.formatRev);
    patchedVersionWord = targetEntry.fileVersionWord;

    outView.setUint32(headDataOffset, patchedWord0, false);
    outView.setUint32(versionWordOffset, patchedVersionWord, false);

    if (svapDataOffset !== undefined && svapChunkSize === 4) {
      outView.setUint32(svapDataOffset, targetEntry.fileVersionWord, false);
      patchedSvapWord = targetEntry.fileVersionWord;
    }
  }

  let finalBytes = outBytes;
  let normalizedLegacyChunksCount = 0;

  // Cross-generation guard (AE CC 2019+ v16+ -> <= CC 2018 v15):
  // Clamp oversized post-2018 struct chunks (`head`, `cdta`, `ldta`, `idta`) with exact
  // recursive uint32 LIST/RIFX chunk size recalculation so CC 2018 does not throw (33 :: 5).
  const isCrossGenToLegacy =
    containerForm === 'Egg!' &&
    targetEntry.major < 16 &&
    (detected.entry === null || detected.entry.major >= 16);

  if (isCrossGenToLegacy) {
    const normalized = normalizeLegacyCrossGenRifx(finalBytes);
    if (normalized) {
      finalBytes = normalized.bytes;
      normalizedLegacyChunksCount = normalized.normalizedCount;
    }
  }

  let xmpBytesSaved = 0;
  if (options.stripXmpHistory) {
    const stripped = stripXmpEditHistoryFromBuffer(finalBytes.buffer);
    if (stripped.stripped) {
      finalBytes = new Uint8Array(stripped.buffer);
      xmpBytesSaved = stripped.bytesSaved;
    }
  }

  // Re-verify final RIFX header offsets, chunk sizes & container integrity after patching
  const finalLoc = locateRifxHeaders(finalBytes.buffer);
  const finalAudit = auditRifxStructure(finalBytes.buffer);
  const finalHeadDataOffset = finalLoc.headTagOffset + 8;
  const finalPreviewLen = Math.min(finalLoc.headChunkSize, finalBytes.length - finalHeadDataOffset);
  const patchedBytes = Array.from(
    finalBytes.subarray(finalHeadDataOffset, finalHeadDataOffset + finalPreviewLen)
  );
  const changedIndices: number[] = [];
  const compareLen = Math.min(rawBytes.length, patchedBytes.length);
  for (let i = 0; i < compareLen; i++) {
    if (rawBytes[i] !== patchedBytes[i]) {
      changedIndices.push(i);
    }
  }

  return {
    blob: new Blob([finalBytes], { type: 'application/octet-stream' }),
    outputFileName: buildOutputFileName(originalFileName, kind, targetVersionId, namingPattern),
    targetVersionId,
    xmpBytesSaved,
    updatedDebug: {
      containerForm,
      rifxDeclaredSize: finalAudit.rifxDeclaredSize || rifxDeclaredSize,
      rifxIntegrityOk: finalAudit.integrityOk,
      headTagOffset: finalLoc.headTagOffset,
      headChunkSize: finalLoc.headChunkSize,
      headDataOffset: finalHeadDataOffset,
      versionWordOffset: finalHeadDataOffset + 4,
      svapTagOffset: finalLoc.svapTagOffset ?? svapTagOffset,
      svapChunkSize: finalLoc.svapChunkSize ?? svapChunkSize,
      svapDataOffset: finalLoc.svapDataOffset ?? svapDataOffset,
      rawSvapWord,
      patchedSvapWord,
      legacyOversizedChunks: finalAudit.legacyOversizedChunks,
      normalizedLegacyChunksCount,
      rawBytes,
      rawWord0: detected.rawWord0,
      rawVersionWord: detected.rawVersionWord,
      decodedVersionString: detected.decodedVersionString,
      detectionSource: detected.detectionSource,
      xmpAgent: detected.xmpAgent,
      patchedBytes,
      patchedWord0,
      patchedVersionWord,
      patchedVersionString,
      changedIndices,
    },
  };
}

export const patchAfterEffectsBuffer = patchAeVersion;
