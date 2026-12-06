import type { SupportedFileKind } from './types.ts';

export type AdobeVersionId =
  | '2026'
  | '2025'
  | '2024'
  | '2023'
  | '2022'
  | '2021'
  | '2020'
  | '2019'
  | '2018'
  | '2017'
  | '2015.3'
  | '2015'
  | '2014';

export interface DecodedAeVersionWord {
  rawWord: number;
  major: number;
  minor: number;
  bugfix: number;
  stage: number;
  build: number;
}

export interface AeVersionEntry {
  id: AdobeVersionId;
  rank: number;
  major: number;
  minor: number;
  /** Format generation byte stored at head Word 0 byte +1 (AEP) or head Word 1 (FFX FaFX) */
  formatByte: number;
  /** Format revision stored at head Word 0 lower 16 bits (AEP) or head Word 2 (FFX FaFX) */
  formatRev: number;
  /** Standard Adobe 32-bit big-endian PF_VERSION word written at head Word 1 (+4..+7) & svap */
  fileVersionWord: number;
  label: string;
  shortLabel: string;
  release: string;
  fileSuffix: string;
  compactSuffix: string;
  isLegacy?: boolean;
  isLegacyWarn?: boolean;
}

export interface PrVersionEntry {
  id: Exclude<AdobeVersionId, '2015.3'>;
  rank: number;
  xmlVersion: string;
  label: string;
  shortLabel: string;
  release: string;
  fileSuffix: string;
  compactSuffix: string;
  isLegacy?: boolean;
  isLegacyWarn?: boolean;
}

export type VersionEntry = AeVersionEntry | PrVersionEntry;

/**
 * Encodes an After Effects 32-bit big-endian `PF_VERSION` word (head chunk Word 1, bytes +4..+7, and `svap`):
 *   bits 26..29: major >> 3 (4 bits)
 *   bits 19..21: major & 7  (3 bits)
 *   bits 15..18: minor      (4 bits)
 *   bits 11..14: bugfix     (4 bits)
 *   bits  9..10: stage      (2 bits; 3 = release, 2 = beta)
 *   bits  0..8 : build      (9 bits)
 */
export function encodeAeFileVersionWord(
  major: number,
  minor = 0,
  options: { bugfix?: number; stage?: number; build?: number } = {}
): number {
  const bugfix = options.bugfix ?? 0;
  const stage = options.stage ?? 3;
  const build = options.build ?? 0;
  const majorHigh = (major >>> 3) & 0x0f;
  const majorLow = major & 0x07;

  return (
    ((majorHigh << 26) |
      (majorLow << 19) |
      ((minor & 0x0f) << 15) |
      ((bugfix & 0x0f) << 11) |
      ((stage & 0x03) << 9) |
      (build & 0x1ff)) >>>
    0
  );
}

/**
 * Decodes a 32-bit big-endian `PF_VERSION` word from AE `head` Word 1 or `svap`.
 */
export function decodeAeFileVersionWord(word: number): DecodedAeVersionWord | null {
  const u32 = word >>> 0;
  if (u32 === 0) return null;

  const major = (((u32 >>> 26) & 0x0f) << 3) | ((u32 >>> 19) & 0x07);
  const minor = (u32 >>> 15) & 0x0f;
  const bugfix = (u32 >>> 11) & 0x0f;
  const stage = (u32 >>> 9) & 0x03;
  const build = u32 & 0x1ff;

  if (major < 8 || major > 40) return null;
  return { rawWord: u32, major, minor, bugfix, stage, build };
}

export function encodeAeFormatWord0(formatByte: number, formatRev: number): number {
  return (((formatByte & 0xff) << 16) | (formatRev & 0xffff)) >>> 0;
}

export const AE_VERSION_MAP: readonly AeVersionEntry[] = [
  { id: '2026', rank: 13, major: 26, minor: 0, formatByte: 0x61, formatRev: 0x0001, fileVersionWord: encodeAeFileVersionWord(26, 0), label: 'AE 2026', shortLabel: 'AE 2026', release: 'v26.x', fileSuffix: 'AE2026', compactSuffix: 'v26' },
  { id: '2025', rank: 12, major: 25, minor: 0, formatByte: 0x60, formatRev: 0x0001, fileVersionWord: encodeAeFileVersionWord(25, 0), label: 'AE 2025', shortLabel: 'AE 2025', release: 'v25.x', fileSuffix: 'AE2025', compactSuffix: 'v25' },
  { id: '2024', rank: 11, major: 24, minor: 0, formatByte: 0x5f, formatRev: 0x0001, fileVersionWord: encodeAeFileVersionWord(24, 0), label: 'AE 2024', shortLabel: 'AE 2024', release: 'v24.x', fileSuffix: 'AE2024', compactSuffix: 'v24' },
  { id: '2023', rank: 10, major: 23, minor: 0, formatByte: 0x5e, formatRev: 0x0001, fileVersionWord: encodeAeFileVersionWord(23, 0), label: 'AE 2023', shortLabel: 'AE 2023', release: 'v23.x', fileSuffix: 'AE2023', compactSuffix: 'v23' },
  { id: '2022', rank: 9, major: 22, minor: 0, formatByte: 0x5d, formatRev: 0x001d, fileVersionWord: encodeAeFileVersionWord(22, 0), label: 'AE 2022', shortLabel: 'AE 2022', release: 'v22.x', fileSuffix: 'AE2022', compactSuffix: 'v22' },
  { id: '2021', rank: 8, major: 18, minor: 0, formatByte: 0x5d, formatRev: 0x0019, fileVersionWord: encodeAeFileVersionWord(18, 0), label: 'AE 2021', shortLabel: 'AE 2021', release: 'v18.x', fileSuffix: 'AE2021', compactSuffix: 'v21' },
  { id: '2020', rank: 7, major: 17, minor: 0, formatByte: 0x5d, formatRev: 0x0011, fileVersionWord: encodeAeFileVersionWord(17, 0), label: 'AE 2020', shortLabel: 'AE 2020', release: 'v17.x', fileSuffix: 'AE2020', compactSuffix: 'v20' },
  { id: '2019', rank: 6, major: 16, minor: 0, formatByte: 0x5d, formatRev: 0x0004, fileVersionWord: encodeAeFileVersionWord(16, 0), label: 'AE CC 2019', shortLabel: 'AE CC 2019', release: 'v16.x', fileSuffix: 'CC2019', compactSuffix: 'cc19' },
  { id: '2018', rank: 5, major: 15, minor: 0, formatByte: 0x5c, formatRev: 0x000e, fileVersionWord: encodeAeFileVersionWord(15, 0), label: 'AE CC 2018', shortLabel: 'AE CC 2018', release: 'v15.x', fileSuffix: 'CC2018', compactSuffix: 'cc18' },
  { id: '2017', rank: 4, major: 14, minor: 0, formatByte: 0x58, formatRev: 0x000a, fileVersionWord: encodeAeFileVersionWord(14, 0), label: 'AE CC 2017 (v14.0)', shortLabel: 'AE CC 2017', release: 'v14.0', fileSuffix: 'CC2017', compactSuffix: 'cc17', isLegacy: true },
  { id: '2015.3', rank: 3, major: 13, minor: 8, formatByte: 0x57, formatRev: 0x0003, fileVersionWord: encodeAeFileVersionWord(13, 8), label: 'AE CC 2015.3 (v13.8)', shortLabel: 'AE CC 2015.3', release: 'v13.8', fileSuffix: 'CC2015_3', compactSuffix: 'cc15_3', isLegacy: true },
  { id: '2015', rank: 2, major: 13, minor: 5, formatByte: 0x57, formatRev: 0x0001, fileVersionWord: encodeAeFileVersionWord(13, 5), label: 'AE CC 2015 (v13.5)', shortLabel: 'AE CC 2015', release: 'v13.5', fileSuffix: 'CC2015', compactSuffix: 'cc15', isLegacy: true },
  { id: '2014', rank: 1, major: 13, minor: 0, formatByte: 0x57, formatRev: 0x0001, fileVersionWord: encodeAeFileVersionWord(13, 0), label: 'AE CC 2014 (v13.0)', shortLabel: 'AE CC 2014', release: 'v13.0', fileSuffix: 'CC2014', compactSuffix: 'cc14', isLegacy: true, isLegacyWarn: true },
];

export const PR_VERSION_MAP: readonly PrVersionEntry[] = [
  { id: '2026', rank: 13, xmlVersion: '45', label: 'Premiere 2026', shortLabel: 'Premiere 2026', release: 'v26.x', fileSuffix: 'PR2026', compactSuffix: 'v26' },
  { id: '2025', rank: 12, xmlVersion: '43', label: 'Premiere 2025', shortLabel: 'Premiere 2025', release: 'v25.x', fileSuffix: 'PR2025', compactSuffix: 'v25' },
  { id: '2024', rank: 11, xmlVersion: '42', label: 'Premiere 2024', shortLabel: 'Premiere 2024', release: 'v24.x', fileSuffix: 'PR2024', compactSuffix: 'v24' },
  { id: '2023', rank: 10, xmlVersion: '41', label: 'Premiere 2023', shortLabel: 'Premiere 2023', release: 'v23.x', fileSuffix: 'PR2023', compactSuffix: 'v23' },
  { id: '2022', rank: 9, xmlVersion: '40', label: 'Premiere 2022', shortLabel: 'Premiere 2022', release: 'v22.x', fileSuffix: 'PR2022', compactSuffix: 'v22' },
  { id: '2021', rank: 8, xmlVersion: '39', label: 'Premiere 2021', shortLabel: 'Premiere 2021', release: 'v15.x', fileSuffix: 'PR2021', compactSuffix: 'v21' },
  { id: '2020', rank: 7, xmlVersion: '37', label: 'Premiere 2020', shortLabel: 'Premiere 2020', release: 'v14.0', fileSuffix: 'PR2020', compactSuffix: 'v20' },
  { id: '2019', rank: 6, xmlVersion: '35', label: 'Premiere CC 2019', shortLabel: 'Premiere CC 2019', release: 'v13.0', fileSuffix: 'PR2019', compactSuffix: 'cc19' },
  { id: '2018', rank: 5, xmlVersion: '33', label: 'Premiere CC 2018', shortLabel: 'Premiere CC 2018', release: 'v12.0', fileSuffix: 'PR2018', compactSuffix: 'cc18' },
  { id: '2017', rank: 4, xmlVersion: '32', label: 'Premiere CC 2017 (v11.x)', shortLabel: 'Premiere CC 2017', release: 'v11.x', fileSuffix: 'PR2017', compactSuffix: 'cc17', isLegacy: true },
  { id: '2015', rank: 2, xmlVersion: '29', label: 'Premiere CC 2015 (v9.0)', shortLabel: 'Premiere CC 2015', release: 'v9.0', fileSuffix: 'PR2015', compactSuffix: 'cc15', isLegacy: true },
  { id: '2014', rank: 1, xmlVersion: '27', label: 'Premiere CC 2014 (v8.0)', shortLabel: 'Premiere CC 2014', release: 'v8.0', fileSuffix: 'PR2014', compactSuffix: 'cc14', isLegacy: true, isLegacyWarn: true },
];

export const BATCH_TARGET_VERSIONS: readonly { id: AdobeVersionId; label: string }[] = [
  { id: '2026', label: '2026' },
  { id: '2025', label: '2025' },
  { id: '2024', label: '2024' },
  { id: '2023', label: '2023' },
  { id: '2022', label: '2022' },
  { id: '2021', label: '2021' },
  { id: '2020', label: '2020' },
  { id: '2019', label: 'CC 2019' },
  { id: '2018', label: 'CC 2018' },
  { id: '2017', label: 'CC 2017' },
  { id: '2015', label: 'CC 2015' },
  { id: '2014', label: 'CC 2014' },
];

export function getVersionListForKind(kind: SupportedFileKind): readonly VersionEntry[] {
  return kind === 'prproj' ? PR_VERSION_MAP : AE_VERSION_MAP;
}

export function getAeVersionById(id: AdobeVersionId): AeVersionEntry {
  const found = AE_VERSION_MAP.find((v) => v.id === id);
  if (!found) throw new Error(`Unsupported After Effects version: ${id}`);
  return found;
}

export function getAeVersionByMajorMinor(major: number, minor = 0): AeVersionEntry | null {
  if (major === 13) {
    if (minor >= 8) return getAeVersionById('2015.3');
    if (minor >= 5) return getAeVersionById('2015');
    return getAeVersionById('2014');
  }
  return AE_VERSION_MAP.find((v) => v.major === major) ?? null;
}

/**
 * Maps `(formatByte, formatRev)` from AEP `head` Word 0 or FFX `FaFX` `head` Words 1 & 2.
 */
export function getAeVersionByFormatWord(formatByte: number, formatRev: number): AeVersionEntry | null {
  if (formatByte === 0x61) return getAeVersionById('2026');
  if (formatByte === 0x60) return getAeVersionById('2025');
  if (formatByte === 0x5f) return getAeVersionById('2024');
  if (formatByte === 0x5e) return getAeVersionById('2023');
  if (formatByte === 0x5d) {
    if (formatRev >= 0x1d) return getAeVersionById('2022');
    if (formatRev >= 0x19) return getAeVersionById('2021');
    if (formatRev >= 0x10) return getAeVersionById('2020');
    return getAeVersionById('2019');
  }
  if (formatByte === 0x5c) return getAeVersionById('2018');
  if (formatByte === 0x58) return getAeVersionById('2017');
  if (formatByte === 0x57) {
    if (formatRev >= 0x03) return getAeVersionById('2015.3');
    return getAeVersionById('2014');
  }
  return null;
}

export function getPrVersionById(id: AdobeVersionId): PrVersionEntry {
  const normalized = id === '2015.3' ? '2015' : id;
  const found = PR_VERSION_MAP.find((v) => v.id === normalized);
  if (!found) throw new Error(`Unsupported Premiere Pro version: ${id}`);
  return found;
}

export function getPrVersionByXml(xmlVersion: string): PrVersionEntry | null {
  return PR_VERSION_MAP.find((v) => v.xmlVersion === xmlVersion) ?? null;
}

export function getVersionEntry(kind: SupportedFileKind, id: AdobeVersionId): VersionEntry {
  return kind === 'prproj' ? getPrVersionById(id) : getAeVersionById(id);
}

export function getDefaultTargetVersion(
  kind: SupportedFileKind,
  detectedId: AdobeVersionId | null
): AdobeVersionId {
  const list = getVersionListForKind(kind);
  if (!detectedId) return '2024';
  const idx = list.findIndex((v) => v.id === detectedId);
  if (idx >= 0 && idx + 1 < list.length) {
    return list[idx + 1].id;
  }
  return list[list.length - 1].id;
}

export function isLegacyExpressionTarget(targetId: AdobeVersionId): boolean {
  const entry = AE_VERSION_MAP.find((v) => v.id === targetId);
  return entry ? entry.rank <= 5 : false;
}

export function isLegacyWarnTarget(kind: SupportedFileKind, targetId: AdobeVersionId): boolean {
  const entry = getVersionEntry(kind, targetId);
  return entry.rank <= 4;
}

export function formatHexWord32(word: number): string {
  return `0x${(word >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;
}
