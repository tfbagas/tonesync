import {
  type AdobeVersionId,
  type ConvertResult,
  type HeadHexDebug,
  type LegacyChunkRisk,
  type OutputNamingPattern,
  type ParsedProjectInfo,
  type RifxChunkAuditEntry,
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
const MAGIC_AETP = [0x41, 0x45, 0x54, 0x50] as const; // "AETP" (.aet/.aep template)
const MAGIC_FAFX = [0x46, 0x61, 0x46, 0x58] as const; // "FaFX" (.ffx)
const TAG_HEAD = [0x68, 0x65, 0x61, 0x64] as const; // "head"
const TAG_SVAP = [0x73, 0x76, 0x61, 0x70] as const; // "svap"
const TAG_LIST = [0x4c, 0x49, 0x53, 0x54] as const; // "LIST"
const LATIN1_DECODER = new TextDecoder('latin1');
const MAX_AUDIT_TREE_ENTRIES = 240;

/**
 * Calibrated fixed-struct payload ceilings accepted by AE CC 2018 (v15.x) and older
 * without throwing `chunk in file too big ? probably unsupported file version. ( 33 :: 5 )`.
 * Verified against real AE 2025 -> CC 2018 `.aep` binaries:
 * - `ldta`: 148 B in CC 2018 (144 B in <= CC 2017); AE 2023+ appended 16 B Track Matte fields -> 164 B.
 * - `cdta`: 204 B, `nnhd`: 40 B, `nhed`: 40 B, `idta`: 38 B, `tdb4`: 152 B, `head`: 20 B.
 */
function getLegacyStructMaxSizes(targetMajor: number): Record<string, number> {
  return {
    head: 20,
    nnhd: 40,
    nhed: 40,
    idta: 38,
    cdta: 204,
    ldta: targetMajor <= 14 ? 144 : 148,
    tdb4: 152,
    tdsb: 4,
  };
}

const DEFAULT_LEGACY_STRUCT_MAX_SIZES = getLegacyStructMaxSizes(15);

/**
 * Post-CC 2018 AE 2023+ OCIO / HDR color management 1-byte marker tags that are
 * immediately followed by a sibling `Utf8` JSON payload chunk (up to 4 KB+).
 * Both the marker chunk and its paired `Utf8` sibling must be stripped together for <= CC 2018.
 */
const PAIRED_UTF8_POST_2018_CHUNKS = new Set([
  'pcms', // Project Color Management Settings (ACES/OCIO JSON)
  'PwCs', // Project Working Color Space JSON
  'pdvc', // Project Display Color Space JSON
  'mcsp', // Media Color Space JSON (inside LIST:CLRS)
  'Mcsp', // Media Color Space override JSON (inside LIST:CLRS)
  'ocsp', // Output / ICC Color Space JSON (up to 4,295 B inside LIST:CLRS)
  'hdrm', // HDR Metadata JSON (inside LIST:CLRS & LOm)
]);

/**
 * Strictly post-CC 2018 non-essential chunks / LIST types that can be safely removed
 * for <= CC 2018 without triggering `( 33 :: 4 ) missing data in file`.
 * Pre-2018 containers (`LRdr`, `LSIf`, `CPPl`, `cpid`, `dwga`, `acer`, `PTRE`, `CLRS`)
 * MUST remain present so AE CC 2018's project reader finds every expected block.
 */
const STRIPPABLE_POST_2018_CHUNKS = new Set([
  'ExEn', // CC 2019+ JavaScript expression engine (`javascript-1.0`)
  'OCIO',
  'ocio',
  'Mtdt',
  'cprp',
  'Cprp',
  '3dmd',
]);

function containsPost2018RenderItem(bytes: Uint8Array, start: number, end: number): boolean {
  const slice = bytes.subarray(start, end);
  // Detect AE 2023+ native H.264 Output Module (`Ropt` starting with `H264`) or `hdrm` HDR metadata
  for (let i = 0; i + 4 <= slice.length; i++) {
    const b0 = slice[i];
    if (
      b0 === 0x68 &&
      slice[i + 1] === 0x64 &&
      slice[i + 2] === 0x72 &&
      slice[i + 3] === 0x6d // "hdrm"
    ) {
      return true;
    }
    if (
      b0 === 0x52 &&
      slice[i + 1] === 0x6f &&
      slice[i + 2] === 0x70 &&
      slice[i + 3] === 0x74 && // "Ropt"
      i + 12 <= slice.length &&
      slice[i + 8] === 0x48 &&
      slice[i + 9] === 0x32 &&
      slice[i + 10] === 0x36 &&
      slice[i + 11] === 0x34 // "H264"
    ) {
      return true;
    }
  }
  return false;
}

const ASCII_ENCODER = new TextEncoder();
const COS_SPACE = new Uint8Array([0x20]);
const COS_DICT_OPEN = ASCII_ENCODER.encode('<<');
const COS_DICT_CLOSE = ASCII_ENCODER.encode('>>');
const COS_ARR_OPEN = ASCII_ENCODER.encode('[');
const COS_ARR_CLOSE = ASCII_ENCODER.encode(']');

type CosValue =
  | { kind: 'dict'; entries: Array<{ key: string; value: CosValue }> }
  | { kind: 'array'; items: CosValue[] }
  | { kind: 'raw'; bytes: Uint8Array };

function isCosWhitespace(b: number): boolean {
  return b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d;
}

function isCosDelimiter(b: number): boolean {
  return (
    b === 0x28 || // (
    b === 0x29 || // )
    b === 0x3c || // <
    b === 0x3e || // >
    b === 0x5b || // [
    b === 0x5d || // ]
    b === 0x2f // /
  );
}

/**
 * Binary-safe Adobe CoolType/ATE COS parser for `LIST:btdk` text documents.
 * Preserves `(...)` literal strings (raw UTF-16BE bytes + escapes) as exact byte slices.
 */
function parseCosRootDict(bytes: Uint8Array): Array<{ key: string; value: CosValue }> | null {
  let pos = 0;
  const len = bytes.length;

  const skipWs = () => {
    while (pos < len && isCosWhitespace(bytes[pos])) pos += 1;
  };

  const readName = (): string | null => {
    skipWs();
    if (pos >= len || bytes[pos] !== 0x2f) return null;
    const start = pos;
    pos += 1;
    while (pos < len && !isCosWhitespace(bytes[pos]) && !isCosDelimiter(bytes[pos])) {
      pos += 1;
    }
    if (pos === start + 1) return null;
    return LATIN1_DECODER.decode(bytes.subarray(start, pos));
  };

  const readValue = (depth: number): CosValue | null => {
    if (depth > 48) return null;
    skipWs();
    if (pos >= len) return null;
    const b = bytes[pos];

    // Dictionary: << /key val ... >>
    if (b === 0x3c && pos + 1 < len && bytes[pos + 1] === 0x3c) {
      pos += 2;
      const entries: Array<{ key: string; value: CosValue }> = [];
      while (true) {
        skipWs();
        if (pos + 1 < len && bytes[pos] === 0x3e && bytes[pos + 1] === 0x3e) {
          pos += 2;
          return { kind: 'dict', entries };
        }
        const key = readName();
        if (!key) return null;
        const value = readValue(depth + 1);
        if (!value) return null;
        entries.push({ key, value });
      }
    }

    // Array: [ val ... ]
    if (b === 0x5b) {
      pos += 1;
      const items: CosValue[] = [];
      while (true) {
        skipWs();
        if (pos >= len) return null;
        if (bytes[pos] === 0x5d) {
          pos += 1;
          return { kind: 'array', items };
        }
        const item = readValue(depth + 1);
        if (!item) return null;
        items.push(item);
      }
    }

    // Literal byte string: (...) with balanced parens & backslash escapes
    if (b === 0x28) {
      const start = pos;
      pos += 1;
      let parenDepth = 1;
      while (pos < len && parenDepth > 0) {
        const ch = bytes[pos];
        if (ch === 0x5c) {
          pos += 2;
          continue;
        }
        if (ch === 0x28) parenDepth += 1;
        else if (ch === 0x29) parenDepth -= 1;
        pos += 1;
      }
      if (parenDepth !== 0) return null;
      return { kind: 'raw', bytes: bytes.subarray(start, pos) };
    }

    // Name token: /Name
    if (b === 0x2f) {
      const start = pos;
      pos += 1;
      while (pos < len && !isCosWhitespace(bytes[pos]) && !isCosDelimiter(bytes[pos])) {
        pos += 1;
      }
      if (pos === start + 1) return null;
      return { kind: 'raw', bytes: bytes.subarray(start, pos) };
    }

    // Atom: number, boolean, etc.
    const start = pos;
    while (pos < len && !isCosWhitespace(bytes[pos]) && !isCosDelimiter(bytes[pos])) {
      pos += 1;
    }
    if (pos === start) return null;
    return { kind: 'raw', bytes: bytes.subarray(start, pos) };
  };

  const entries: Array<{ key: string; value: CosValue }> = [];
  while (true) {
    skipWs();
    if (pos >= len) break;
    const key = readName();
    if (!key) return null;
    const value = readValue(0);
    if (!value) return null;
    entries.push({ key, value });
  }
  return entries.length > 0 ? entries : null;
}

function serializeCosRootDict(entries: Array<{ key: string; value: CosValue }>): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];

  const emit = (token: Uint8Array) => {
    parts.push(COS_SPACE, token);
  };

  const emitValue = (val: CosValue) => {
    if (val.kind === 'raw') {
      emit(val.bytes);
      return;
    }
    if (val.kind === 'array') {
      emit(COS_ARR_OPEN);
      for (const item of val.items) emitValue(item);
      emit(COS_ARR_CLOSE);
      return;
    }
    emit(COS_DICT_OPEN);
    for (const entry of val.entries) {
      emit(ASCII_ENCODER.encode(entry.key));
      emitValue(entry.value);
    }
    emit(COS_DICT_CLOSE);
  };

  for (const entry of entries) {
    emit(ASCII_ENCODER.encode(entry.key));
    emitValue(entry.value);
  }
  return concatUint8Arrays(parts);
}

function cosRawText(val: CosValue | undefined): string | null {
  if (!val || val.kind !== 'raw') return null;
  return LATIN1_DECODER.decode(val.bytes);
}

function cosNumericKey(key: string): number | null {
  if (!/^\/\d+$/.test(key)) return null;
  return Number(key.slice(1));
}

function cosDictGet(
  entries: Array<{ key: string; value: CosValue }>,
  key: string
): { key: string; value: CosValue } | undefined {
  return entries.find((e) => e.key === key);
}

function containsUtf16DvaMarker(bytes: Uint8Array): boolean {
  // UTF-16BE "DVA": 0x00 0x44 0x00 0x56 0x00 0x41
  for (let i = 0; i + 6 <= bytes.length; i++) {
    if (
      bytes[i] === 0x00 &&
      bytes[i + 1] === 0x44 &&
      bytes[i + 2] === 0x00 &&
      bytes[i + 3] === 0x56 &&
      bytes[i + 4] === 0x00 &&
      bytes[i + 5] === 0x41
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a `LIST:btdk` payload (after the 4-byte `btdk` listType) contains
 * AE 2022+ Universal Text Engine / CoolType COS v12+ fields or Variable Font axes
 * that crash AE CC 2018's "Character Palette" plug-in.
 */
function hasPost2018BtdkFeatures(payload: Uint8Array, targetMajor = 15): boolean {
  if (payload.length < 16) return false;
  let off = 0;
  while (off < payload.length && isCosWhitespace(payload[off])) off += 1;
  if (
    off + 3 > payload.length ||
    payload[off] !== 0x2f ||
    payload[off + 1] !== 0x39 ||
    payload[off + 2] !== 0x38
  ) {
    return false;
  }
  const maxSchema = targetMajor < 16 ? 9 : 11;
  const headerSlice = LATIN1_DECODER.decode(payload.subarray(off, Math.min(payload.length, off + 32)));
  const schemaMatch = /^\/98\s*<<\s*\/0\s+(\d+)\s*>>/.exec(headerSlice);
  if (schemaMatch && Number(schemaMatch[1]) > maxSchema) {
    return true;
  }
  const text = LATIN1_DECODER.decode(payload);
  return /\/CoolTypeFont\s*\/0\s*<<[^>]*?\/4\s*\[/.test(text);
}

/**
 * Down-converts AE 2022–2025 `LIST:btdk` CoolType/ATE COS text documents to a legacy-safe
 * schema for <= AE 2021 (and strictly CC 2018 ATE v9 for targetMajor < 16), preventing
 * `crash occurred while invoking plug-in "Character Palette"` while preserving all UTF-16BE
 * text content, font names, sizes, colors, and CC 2018 character/paragraph attributes.
 */
function sanitizeLegacyBtdkPayload(
  payload: Uint8Array,
  targetMajor: number
): Uint8Array<ArrayBuffer> | null {
  if (!hasPost2018BtdkFeatures(payload, targetMajor)) return null;
  const rootEntries = parseCosRootDict(payload);
  if (!rootEntries) return null;

  const isPre2019 = targetMajor < 16;
  const maxSchemaVersion = isPre2019 ? 9 : 11;
  const targetDvaMajor = isPre2019 ? '4' : '5';
  let changed = false;

  const filterKeys = (
    entries: Array<{ key: string; value: CosValue }>,
    shouldDrop: (key: string, numericKey: number | null) => boolean
  ) => {
    for (let i = entries.length - 1; i >= 0; i--) {
      const k = entries[i].key;
      if (shouldDrop(k, cosNumericKey(k))) {
        entries.splice(i, 1);
        changed = true;
      }
    }
  };

  // 1. Downgrade top-level ATE COS schema version (/98 << /0 13 >> -> /98 << /0 9 >>)
  const verEntry = cosDictGet(rootEntries, '/98');
  if (verEntry?.value.kind === 'dict') {
    const v0 = cosDictGet(verEntry.value.entries, '/0');
    const v0Text = cosRawText(v0?.value);
    if (v0 && v0Text && /^\d+$/.test(v0Text) && Number(v0Text) > maxSchemaVersion) {
      v0.value = { kind: 'raw', bytes: ASCII_ENCODER.encode(String(maxSchemaVersion)) };
      changed = true;
    }
  }

  // 2. Sanitize top-level /1 (DocumentObjects) post-2018 Universal Text Engine tables
  const docObjs = cosDictGet(rootEntries, '/1');
  if (docObjs?.value.kind === 'dict') {
    // Strip /1 /5 (AE 2022+ Universal Text Engine shaping bitstrings + font version table)
    filterKeys(docObjs.value.entries, (k) => k === '/5');

    // Strip /1 /0 keys >= /10 (/16, /17 added after CC 2018)
    const docSettings = cosDictGet(docObjs.value.entries, '/0');
    if (isPre2019 && docSettings?.value.kind === 'dict') {
      filterKeys(docSettings.value.entries, (_k, n) => n !== null && n >= 10);
    }
  }

  // 3. Recursively sanitize CoolTypeFont, DVA version headers, StyleSheets, and glyph cache dicts
  const sanitizeNode = (node: CosValue) => {
    if (node.kind === 'array') {
      for (const item of node.items) sanitizeNode(item);
      return;
    }
    if (node.kind !== 'dict') return;

    const entries = node.entries;
    const tag99 = cosRawText(cosDictGet(entries, '/99')?.value);

    // CoolTypeFont: strip Variable Font design axes (/4 [...]) and font version string (/5 (...))
    if (tag99 === '/CoolTypeFont') {
      const fontInfo = cosDictGet(entries, '/0');
      if (fontInfo?.value.kind === 'dict') {
        filterKeys(fontInfo.value.entries, (_k, n) => n !== null && n >= 4);
      }
    }

    // Cached glyph run (/99 /G): strip post-2018 layout metrics (>= /24)
    if (isPre2019 && tag99 === '/G') {
      filterKeys(entries, (_k, n) => n !== null && n >= 24);
    }

    // DVA engine version dict: << /0 7 /1 9 /2 0 /3 (UTF-16BE "DVA") >> -> 4.0.0 (or 5.0.0)
    const d0 = cosDictGet(entries, '/0');
    const d1 = cosDictGet(entries, '/1');
    const d2 = cosDictGet(entries, '/2');
    const d3 = cosDictGet(entries, '/3');
    const d0Text = cosRawText(d0?.value);
    if (
      d0 &&
      d1 &&
      d2 &&
      d3?.value.kind === 'raw' &&
      d0Text &&
      /^\d+$/.test(d0Text) &&
      Number(d0Text) >= 6 &&
      containsUtf16DvaMarker(d3.value.bytes)
    ) {
      d0.value = { kind: 'raw', bytes: ASCII_ENCODER.encode(targetDvaMajor) };
      d1.value = { kind: 'raw', bytes: ASCII_ENCODER.encode('0') };
      d2.value = { kind: 'raw', bytes: ASCII_ENCODER.encode('0') };
      changed = true;
    }

    // Character StyleSheet (has /53 fill SimplePaint & /86 SimpleCustomFeature): strip keys > /88 (/92..96)
    const hasCharStyleSignature =
      cosDictGet(entries, '/53')?.value.kind === 'dict' &&
      cosDictGet(entries, '/86')?.value.kind === 'dict';
    if (hasCharStyleSignature) {
      filterKeys(entries, (_k, n) => n !== null && n > 88);
    }

    // Paragraph StyleSheet (has /17 array, /30 dict, /32 dict, /36): strip keys > /36 (/37..41)
    const hasParaStyleSignature =
      cosDictGet(entries, '/17')?.value.kind === 'array' &&
      cosDictGet(entries, '/30')?.value.kind === 'dict' &&
      cosDictGet(entries, '/32')?.value.kind === 'dict' &&
      cosDictGet(entries, '/36') !== undefined;
    if (isPre2019 && hasParaStyleSignature) {
      filterKeys(entries, (_k, n) => n !== null && n > 36);
    }

    for (const entry of entries) {
      sanitizeNode(entry.value);
    }
  };

  for (const entry of rootEntries) {
    sanitizeNode(entry.value);
  }

  if (!changed) return null;
  return serializeCosRootDict(rootEntries);
}

function isPrintableFourCC(bytes: Uint8Array, offset: number): boolean {
  if (offset + 4 > bytes.length) return false;
  for (let i = 0; i < 4; i++) {
    const b = bytes[offset + i];
    if (b < 0x20 || b > 0x7e) return false;
  }
  return true;
}

function readTagAscii(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

/**
 * Checks whether a `LIST` payload range `[start, end)` contains well-formed RIFX sub-chunks
 * so opaque binary `LIST` payloads (e.g. CoolType/plugin blobs) are copied verbatim instead
 * of breaking traversal of the rest of the project.
 */
function isWalkableRifxRange(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number
): boolean {
  if (start === end) return true;
  if (start > end || end > bytes.length) return false;
  let off = start;
  let count = 0;
  while (off + 8 <= end) {
    if (!isPrintableFourCC(bytes, off)) return false;
    const size = view.getUint32(off + 4, false);
    const dataEnd = off + 8 + size;
    const paddedEnd = dataEnd + (size % 2);
    if (size > 0x7fffffff || dataEnd > end || paddedEnd > bytes.length || paddedEnd <= off) {
      return false;
    }
    count += 1;
    off = paddedEnd;
  }
  return count > 0 && (off === end || off === end + 1);
}

interface RifxAuditResult {
  rifxDeclaredSize: number;
  rifxEnd: number;
  integrityOk: boolean;
  legacyOversizedChunks: LegacyChunkRisk[];
  chunkTree: RifxChunkAuditEntry[];
  totalChunkCount: number;
}

/**
 * Recursively walks RIFX & nested LIST chunks to verify exact `uint32` sizes,
 * 2-byte IFF odd-byte word alignment padding, and post-2018 oversized/incompatible chunks
 * that trigger AE CC 2018 error `( 33 :: 5 )`.
 */
export function auditRifxStructure(buffer: ArrayBuffer): RifxAuditResult {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes.length < 12 || !matchesBytes(bytes, 0, MAGIC_RIFX)) {
    return {
      rifxDeclaredSize: 0,
      rifxEnd: 0,
      integrityOk: false,
      legacyOversizedChunks: [],
      chunkTree: [],
      totalChunkCount: 0,
    };
  }

  const rifxDeclaredSize = view.getUint32(4, false);
  const rifxEnd = Math.min(bytes.length, rifxDeclaredSize + 8);
  let integrityOk = rifxDeclaredSize >= 4 && rifxDeclaredSize + 8 <= bytes.length;
  const legacyOversizedChunks: LegacyChunkRisk[] = [];
  const chunkTree: RifxChunkAuditEntry[] = [];
  let totalChunkCount = 0;

  const walkRange = (start: number, end: number, depth: number) => {
    if (depth > 32) {
      integrityOk = false;
      return;
    }
    let off = start;
    while (off + 8 <= end) {
      if (!isPrintableFourCC(bytes, off)) {
        integrityOk = false;
        return;
      }
      const tag = readTagAscii(bytes, off);
      const size = view.getUint32(off + 4, false);
      const dataStart = off + 8;
      const dataEnd = dataStart + size;
      const padded = size % 2 === 1;
      const paddedEnd = dataEnd + (padded ? 1 : 0);
      if (dataEnd > end || paddedEnd > bytes.length || paddedEnd <= off) {
        integrityOk = false;
        return;
      }

      totalChunkCount += 1;

      if (matchesBytes(bytes, off, TAG_LIST) && size >= 4) {
        const listType = isPrintableFourCC(bytes, dataStart)
          ? readTagAscii(bytes, dataStart)
          : undefined;
        const isStrippableList =
          listType !== undefined &&
          (STRIPPABLE_POST_2018_CHUNKS.has(listType) ||
            (listType === 'LItm' && containsPost2018RenderItem(bytes, dataStart + 4, dataEnd)));
        const isPost2018Btdk =
          listType === 'btdk' && hasPost2018BtdkFeatures(bytes.subarray(dataStart + 4, dataEnd), 15);

        if (isStrippableList) {
          legacyOversizedChunks.push({
            tag: `LIST:${listType}`,
            offset: off,
            size,
            legacyMax: 0,
            reason:
              listType === 'LItm'
                ? 'AE 2023+ H.264/HDR render item stripped while preserving LIST:LRdr'
                : 'Post-2018 metadata list stripped for <= CC 2018',
          });
        } else if (isPost2018Btdk) {
          legacyOversizedChunks.push({
            tag: 'LIST:btdk',
            offset: off,
            size,
            legacyMax: size,
            reason: 'AE 2022+ CoolType/Variable Font text schema sanitized for <= AE 2021 / CC 2018',
          });
        }

        if (chunkTree.length < MAX_AUDIT_TREE_ENTRIES) {
          chunkTree.push({
            tag,
            listType,
            depth,
            offset: off,
            size,
            padded,
            status: isStrippableList || isPost2018Btdk ? 'flagged' : 'ok',
            note: isStrippableList
              ? 'post-2018 LIST'
              : isPost2018Btdk
                ? 'AE 2022+ text btdk'
                : undefined,
          });
        }

        if (isWalkableRifxRange(bytes, view, dataStart + 4, dataEnd)) {
          walkRange(dataStart + 4, dataEnd, depth + 1);
        }
      } else {
        const legacyMax = DEFAULT_LEGACY_STRUCT_MAX_SIZES[tag];
        const isOversized = legacyMax !== undefined && size > legacyMax;
        const isPost2018Tag =
          STRIPPABLE_POST_2018_CHUNKS.has(tag) || PAIRED_UTF8_POST_2018_CHUNKS.has(tag);

        if (isOversized) {
          legacyOversizedChunks.push({
            tag,
            offset: off,
            size,
            legacyMax,
            reason: `Exceeds CC 2018 max (${legacyMax} B)`,
          });
        } else if (isPost2018Tag) {
          legacyOversizedChunks.push({
            tag,
            offset: off,
            size,
            legacyMax: 0,
            reason: 'Post-2018 chunk stripped for <= CC 2018',
          });
        }

        if (chunkTree.length < MAX_AUDIT_TREE_ENTRIES) {
          chunkTree.push({
            tag,
            depth,
            offset: off,
            size,
            padded,
            status: isOversized || isPost2018Tag ? 'flagged' : 'ok',
            note: isOversized
              ? `>${legacyMax} B (CC 2018 risk)`
              : isPost2018Tag
                ? 'post-2018 chunk'
                : undefined,
          });
        }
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

  return {
    rifxDeclaredSize,
    rifxEnd,
    integrityOk,
    legacyOversizedChunks,
    chunkTree,
    totalChunkCount,
  };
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

interface LegacySanitizeAdjustment {
  tag: string;
  listType?: string;
  depth: number;
  oldOffset: number;
  oldSize: number;
  newSize: number;
  action: 'clamped' | 'stripped';
}

/**
 * Resiliently rebuilds a RIFX container for legacy AE targets (<= CC 2018 / major < 16):
 * - Clamps oversized post-2018 fixed-struct chunks (`head`, `nnhd`, `nhed`, `idta`, `cdta`, `ldta`, `tdb4`, `tdsb`)
 *   to CC 2018 ceilings without truncating valid CC 2018 fields.
 * - Strips non-essential post-2018 chunks (`OCIO`, `ocio`, `Mtdt`, `cprp`, `Cprp`, `3dmd`).
 * - Copies opaque non-chunk `LIST` payloads verbatim without aborting traversal.
 * - Recalculates exact big-endian `uint32` chunk sizes up every ancestor `LIST` and root `RIFX`
 *   with strict 2-byte IFF odd-byte alignment padding and post-rebuild verification.
 */
function normalizeLegacyCrossGenRifx(
  sourceBytes: Uint8Array<ArrayBuffer>,
  targetMajor: number
): {
  bytes: Uint8Array<ArrayBuffer>;
  clampedCount: number;
  strippedCount: number;
  adjustments: LegacySanitizeAdjustment[];
} | null {
  const view = new DataView(sourceBytes.buffer, sourceBytes.byteOffset, sourceBytes.byteLength);
  if (sourceBytes.length < 12 || !matchesBytes(sourceBytes, 0, MAGIC_RIFX)) {
    return null;
  }

  const declaredSize = view.getUint32(4, false);
  if (declaredSize < 4 || declaredSize + 8 > sourceBytes.length) {
    return null;
  }
  const rifxEnd = declaredSize + 8;
  const isPre2019 = targetMajor < 16;
  const legacyMaxSizes = getLegacyStructMaxSizes(targetMajor);

  let clampedCount = 0;
  let strippedCount = 0;
  const adjustments: LegacySanitizeAdjustment[] = [];

  const rebuildRange = (
    start: number,
    end: number,
    depth: number,
    parentListType?: string
  ): Uint8Array<ArrayBuffer> | null => {
    if (depth > 32) return null;
    const chunks: Uint8Array[] = [];

    // Pre-scan `LIST:LRdr` to check whether any `LIST:LItm` holds AE 2023+ H.264/HDR output modules
    // so `Rhed` item count and companion `LIST:list` stay 100% consistent when stripping them.
    let stripLegacyRenderItems = false;
    if (isPre2019 && parentListType === 'LRdr') {
      let scanOff = start;
      while (scanOff + 8 <= end) {
        const sSz = view.getUint32(scanOff + 4, false);
        const sEnd = scanOff + 8 + sSz;
        const sPadEnd = sEnd + (sSz % 2);
        if (sEnd > end || sPadEnd <= scanOff) break;
        if (
          matchesBytes(sourceBytes, scanOff, TAG_LIST) &&
          sSz >= 4 &&
          readTagAscii(sourceBytes, scanOff + 8) === 'LItm' &&
          containsPost2018RenderItem(sourceBytes, scanOff + 12, sEnd)
        ) {
          stripLegacyRenderItems = true;
          break;
        }
        scanOff = sPadEnd;
      }
    }

    let off = start;
    let stripNextPairedUtf8 = false;
    while (off + 8 <= end) {
      if (!isPrintableFourCC(sourceBytes, off)) return null;
      const tag = readTagAscii(sourceBytes, off);
      const size = view.getUint32(off + 4, false);
      const dataStart = off + 8;
      const dataEnd = dataStart + size;
      const paddedEnd = dataEnd + (size % 2);
      if (dataEnd > end || paddedEnd > sourceBytes.length || paddedEnd <= off) {
        return null;
      }

      if (stripNextPairedUtf8 && (tag === 'Utf8' || tag === 'utf8')) {
        stripNextPairedUtf8 = false;
        strippedCount += 1;
        adjustments.push({
          tag,
          depth,
          oldOffset: off,
          oldSize: size,
          newSize: 0,
          action: 'stripped',
        });
        off = paddedEnd;
        continue;
      }
      stripNextPairedUtf8 = false;

      if (matchesBytes(sourceBytes, off, TAG_LIST) && size >= 4) {
        const listType = isPrintableFourCC(sourceBytes, dataStart)
          ? readTagAscii(sourceBytes, dataStart)
          : undefined;

        const isIncompatibleLrdrChild =
          isPre2019 &&
          stripLegacyRenderItems &&
          parentListType === 'LRdr' &&
          (listType === 'LItm' || listType === 'list');

        if (
          (isPre2019 && listType && STRIPPABLE_POST_2018_CHUNKS.has(listType)) ||
          isIncompatibleLrdrChild
        ) {
          strippedCount += 1;
          adjustments.push({
            tag: 'LIST',
            listType,
            depth,
            oldOffset: off,
            oldSize: size,
            newSize: 0,
            action: 'stripped',
          });
          off = paddedEnd;
          continue;
        }

        let newPayload: Uint8Array;
        if (listType === 'btdk') {
          const sanitizedBtdk = sanitizeLegacyBtdkPayload(
            sourceBytes.subarray(dataStart + 4, dataEnd),
            targetMajor
          );
          if (sanitizedBtdk) {
            const listTypeBytes = sourceBytes.subarray(dataStart, dataStart + 4);
            newPayload = concatUint8Arrays([listTypeBytes, sanitizedBtdk]);
            clampedCount += 1;
            adjustments.push({
              tag: 'LIST',
              listType: 'btdk',
              depth,
              oldOffset: off,
              oldSize: size,
              newSize: newPayload.length,
              action: 'clamped',
            });
          } else {
            newPayload = sourceBytes.subarray(dataStart, dataEnd);
          }
        } else if (isWalkableRifxRange(sourceBytes, view, dataStart + 4, dataEnd)) {
          const listTypeBytes = sourceBytes.subarray(dataStart, dataStart + 4);
          const rebuiltChildren = rebuildRange(dataStart + 4, dataEnd, depth + 1, listType);
          if (!rebuiltChildren) return null;
          newPayload = concatUint8Arrays([listTypeBytes, rebuiltChildren]);
        } else {
          // Opaque non-chunk LIST payload: preserve byte-for-byte
          newPayload = sourceBytes.subarray(dataStart, dataEnd);
        }

        const pad = newPayload.length % 2;
        const chunkBuf = new Uint8Array(8 + newPayload.length + pad);
        const chunkView = new DataView(chunkBuf.buffer);
        chunkBuf.set(sourceBytes.subarray(off, off + 4), 0);
        chunkView.setUint32(4, newPayload.length, false);
        chunkBuf.set(newPayload, 8);
        chunks.push(chunkBuf);
      } else {
        if (isPre2019 && PAIRED_UTF8_POST_2018_CHUNKS.has(tag)) {
          strippedCount += 1;
          stripNextPairedUtf8 = true;
          adjustments.push({
            tag,
            depth,
            oldOffset: off,
            oldSize: size,
            newSize: 0,
            action: 'stripped',
          });
          off = paddedEnd;
          continue;
        }

        if (isPre2019 && STRIPPABLE_POST_2018_CHUNKS.has(tag)) {
          strippedCount += 1;
          adjustments.push({
            tag,
            depth,
            oldOffset: off,
            oldSize: size,
            newSize: 0,
            action: 'stripped',
          });
          off = paddedEnd;
          continue;
        }

        const legacyMax = isPre2019 ? legacyMaxSizes[tag] : undefined;
        let newPayload: Uint8Array;
        if (legacyMax !== undefined && size > legacyMax) {
          newPayload = sourceBytes.subarray(dataStart, dataStart + legacyMax);
          clampedCount += 1;
          adjustments.push({
            tag,
            depth,
            oldOffset: off,
            oldSize: size,
            newSize: legacyMax,
            action: 'clamped',
          });
        } else if (stripLegacyRenderItems && parentListType === 'LRdr' && tag === 'Rhed' && size >= 20) {
          // Align Rhed render-queue item count (bytes 16..19) to 0 when incompatible LItm items were removed
          const rhedCopy = new Uint8Array(size);
          rhedCopy.set(sourceBytes.subarray(dataStart, dataEnd));
          new DataView(rhedCopy.buffer).setUint32(16, 0, false);
          newPayload = rhedCopy;
        } else {
          newPayload = sourceBytes.subarray(dataStart, dataEnd);
        }

        const pad = newPayload.length % 2;
        const chunkBuf = new Uint8Array(8 + newPayload.length + pad);
        const chunkView = new DataView(chunkBuf.buffer);
        chunkBuf.set(sourceBytes.subarray(off, off + 4), 0);
        chunkView.setUint32(4, newPayload.length, false);
        chunkBuf.set(newPayload, 8);
        chunks.push(chunkBuf);
      }

      off = paddedEnd;
    }

    if (off !== end && off !== end + 1) return null;
    return concatUint8Arrays(chunks);
  };

  const rebuiltBody = rebuildRange(12, rifxEnd, 0);
  if (!rebuiltBody || (clampedCount === 0 && strippedCount === 0)) return null;

  const trailingBytes = sourceBytes.subarray(rifxEnd);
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
  if (!postAudit.integrityOk || (isPre2019 && postAudit.legacyOversizedChunks.length > 0)) {
    return null;
  }

  return { bytes: out, clampedCount, strippedCount, adjustments };
}

function matchesBytes(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  if (offset + expected.length > bytes.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected[i]) return false;
  }
  return true;
}

interface RifxHeaderLocations {
  containerForm: 'Egg!' | 'AETP' | 'FaFX';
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

  let containerForm: 'Egg!' | 'AETP' | 'FaFX';
  if (matchesBytes(bytes, 8, MAGIC_EGG)) {
    containerForm = 'Egg!';
  } else if (matchesBytes(bytes, 8, MAGIC_AETP)) {
    containerForm = 'AETP';
  } else if (matchesBytes(bytes, 8, MAGIC_FAFX)) {
    containerForm = 'FaFX';
  } else {
    throw new Error(
      'Invalid After Effects file: expected "Egg!" (.aep), "AETP" (template), or "FaFX" (.ffx) form header.'
    );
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
  containerForm: 'Egg!' | 'AETP' | 'FaFX' = 'Egg!'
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
    rifxChunkTree: rifxAudit.chunkTree,
    totalChunkCount: rifxAudit.totalChunkCount,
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
  let strippedPost2018ChunksCount = 0;
  let adjustments: LegacySanitizeAdjustment[] = [];

  // Cross-generation guard for legacy targets:
  // - <= CC 2018 (major < 16): clamps post-2018 structs (ldta 164B->148B), strips OCIO/HDR & ExEn,
  //   sanitizes H.264 LRdr items, and down-converts AE 2022+ LIST:btdk CoolType text docs.
  // - CC 2019..AE 2021 (major < 19): down-converts AE 2022+ LIST:btdk Universal Text Engine / Variable Font docs.
  const isLegacyTarget = (containerForm === 'Egg!' || containerForm === 'AETP') && targetEntry.major < 19;

  if (isLegacyTarget) {
    const normalized = normalizeLegacyCrossGenRifx(finalBytes, targetEntry.major);
    if (normalized) {
      finalBytes = normalized.bytes;
      normalizedLegacyChunksCount = normalized.clampedCount;
      strippedPost2018ChunksCount = normalized.strippedCount;
      adjustments = normalized.adjustments;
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

  // Annotate final chunk tree with patched header markers and clamped/stripped adjustments
  const clampedByTag = new Map<string, LegacySanitizeAdjustment[]>();
  for (const adj of adjustments) {
    if (adj.action === 'clamped') {
      const key = adj.listType ? `${adj.tag}:${adj.listType}` : adj.tag;
      const list = clampedByTag.get(key) ?? [];
      list.push(adj);
      clampedByTag.set(key, list);
    }
  }
  const annotatedTree: RifxChunkAuditEntry[] = finalAudit.chunkTree.map((entry) => {
    if (entry.offset === finalLoc.headTagOffset) {
      const headClamp = clampedByTag.get('head')?.shift();
      return {
        ...entry,
        status: headClamp ? 'clamped' : 'patched',
        note: headClamp
          ? `W0/W1 patched · clamped ${headClamp.oldSize}B -> ${headClamp.newSize}B`
          : `W0/W1 patched (${patchedVersionString})`,
      };
    }
    if (finalLoc.svapTagOffset !== undefined && entry.offset === finalLoc.svapTagOffset) {
      return {
        ...entry,
        status: 'patched',
        note: `svap aligned (${patchedVersionString})`,
      };
    }
    const lookupKey = entry.listType ? `${entry.tag}:${entry.listType}` : entry.tag;
    const clampQueue = clampedByTag.get(lookupKey);
    if (clampQueue && clampQueue.length > 0) {
      const adj = clampQueue.shift()!;
      return {
        ...entry,
        status: 'clamped',
        note:
          entry.listType === 'btdk'
            ? `sanitized text btdk ${adj.oldSize}B -> ${adj.newSize}B`
            : `clamped ${adj.oldSize}B -> ${adj.newSize}B for <= CC 2018`,
      };
    }
    return entry;
  });

  for (const adj of adjustments) {
    if (adj.action === 'stripped' && annotatedTree.length < MAX_AUDIT_TREE_ENTRIES) {
      annotatedTree.push({
        tag: adj.tag,
        listType: adj.listType,
        depth: adj.depth,
        offset: adj.oldOffset,
        size: adj.oldSize,
        padded: adj.oldSize % 2 === 1,
        status: 'stripped',
        note: `stripped post-2018 chunk (${adj.oldSize}B)`,
      });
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
      strippedPost2018ChunksCount,
      rifxChunkTree: annotatedTree,
      totalChunkCount: finalAudit.totalChunkCount,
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
