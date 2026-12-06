import {
  type AdobeVersionId,
  type ConvertResult,
  type HeadHexDebug,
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
const LATIN1_DECODER = new TextDecoder('latin1');

function matchesBytes(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  if (offset + expected.length > bytes.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected[i]) return false;
  }
  return true;
}

interface RifxHeaderLocations {
  containerForm: 'Egg!' | 'FaFX';
  headTagOffset: number;
  headChunkSize: number;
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

  let headTagOffset = -1;
  let headChunkSize = 0;
  let svapDataOffset: number | undefined;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunkSize = view.getUint32(offset + 4, false);
    if (matchesBytes(bytes, offset, TAG_SVAP) && chunkSize === 4 && offset + 12 <= bytes.length) {
      svapDataOffset = offset + 8;
    } else if (matchesBytes(bytes, offset, TAG_HEAD)) {
      if (offset + 8 + chunkSize > bytes.length || chunkSize < 12) {
        throw new Error(`Corrupt "head" chunk at offset 0x${offset.toString(16)} (size ${chunkSize}).`);
      }
      headTagOffset = offset;
      headChunkSize = chunkSize;
      break;
    }
    const paddedSize = chunkSize + (chunkSize % 2);
    if (paddedSize <= 0 || offset + 8 + paddedSize > bytes.length) {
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

  return { containerForm, headTagOffset, headChunkSize, svapDataOffset };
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
  const { containerForm, headTagOffset, headChunkSize, svapDataOffset } = locateRifxHeaders(buffer);
  const headDataOffset = headTagOffset + 8;
  const versionWordOffset = headDataOffset + 4;
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const detected = detectAeVersion(buffer, headDataOffset, containerForm);
  const previewLen = Math.min(headChunkSize, bytes.length - headDataOffset);
  const rawBytes = Array.from(bytes.subarray(headDataOffset, headDataOffset + previewLen));
  const rawSvapWord = svapDataOffset !== undefined ? view.getUint32(svapDataOffset, false) : undefined;
  const inspection = inspectAfterEffectsProject(buffer);
  const xmpHistory = inspectXmpHistory(buffer);

  const aeDebug: HeadHexDebug = {
    containerForm,
    headTagOffset,
    headChunkSize,
    headDataOffset,
    versionWordOffset,
    svapDataOffset,
    rawSvapWord,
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

  const { containerForm, headTagOffset, headChunkSize, svapDataOffset } = locateRifxHeaders(buffer);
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
    outView.setUint32(headDataOffset + 4, targetEntry.formatByte, false);
    outView.setUint32(headDataOffset + 8, targetEntry.formatRev, false);
    patchedVersionWord = targetEntry.formatByte;
    patchedVersionString = `0x${formatHexByte(targetEntry.formatByte)} rev ${targetEntry.formatRev}`;
  } else {
    // Egg! `.aep`: W0 = (formatByte << 16) | formatRev, W1 = PF_VERSION, and align `svap` if present
    patchedWord0 = encodeAeFormatWord0(targetEntry.formatByte, targetEntry.formatRev);
    patchedVersionWord = targetEntry.fileVersionWord;

    outView.setUint32(headDataOffset, patchedWord0, false);
    outView.setUint32(versionWordOffset, patchedVersionWord, false);

    if (svapDataOffset !== undefined) {
      outView.setUint32(svapDataOffset, targetEntry.fileVersionWord, false);
      patchedSvapWord = targetEntry.fileVersionWord;
    }
  }

  const patchedBytes = Array.from(outBytes.subarray(headDataOffset, headDataOffset + previewLen));
  const changedIndices: number[] = [];
  for (let i = 0; i < rawBytes.length; i++) {
    if (rawBytes[i] !== patchedBytes[i]) {
      changedIndices.push(i);
    }
  }

  let finalBytes = outBytes;
  let xmpBytesSaved = 0;

  if (options.stripXmpHistory) {
    const stripped = stripXmpEditHistoryFromBuffer(outBytes.buffer);
    if (stripped.stripped) {
      finalBytes = new Uint8Array(stripped.buffer);
      xmpBytesSaved = stripped.bytesSaved;
    }
  }

  return {
    blob: new Blob([finalBytes], { type: 'application/octet-stream' }),
    outputFileName: buildOutputFileName(originalFileName, kind, targetVersionId, namingPattern),
    targetVersionId,
    xmpBytesSaved,
    updatedDebug: {
      containerForm,
      headTagOffset,
      headChunkSize,
      headDataOffset,
      versionWordOffset,
      svapDataOffset,
      rawSvapWord,
      patchedSvapWord,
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
