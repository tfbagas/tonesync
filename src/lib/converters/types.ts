import {
  type AdobeVersionId,
  AE_VERSION_MAP,
  PR_VERSION_MAP,
  getAeVersionById,
  getPrVersionById,
  getVersionEntry,
  isLegacyWarnTarget,
} from './versionMaps.ts';
import type { ProjectInspectionReport } from '../inspectors/types.ts';

export type SupportedFileKind = 'aep' | 'ffx' | 'prproj';

export type OutputNamingPattern = 'append-tag' | 'compact-tag' | 'keep-original';

export type { AdobeVersionId };

export interface CompatibilityWarning {
  severity: 'warning' | 'info';
  message: string;
}

export interface HeadHexDebug {
  containerForm: 'Egg!' | 'FaFX';
  headTagOffset: number;
  headChunkSize: number;
  headDataOffset: number;
  /** Offset of Word 1 (headDataOffset + 4) */
  versionWordOffset: number;
  /** Optional `svap` chunk payload offset (4 bytes, Egg! only) */
  svapDataOffset?: number;
  rawSvapWord?: number;
  patchedSvapWord?: number;
  /** Full head chunk payload bytes (20 bytes for Egg!, 16 bytes for FaFX) */
  rawBytes: number[];
  /** Raw 32-bit big-endian Word 0 value before patching */
  rawWord0: number;
  /** Raw 32-bit big-endian Word 1 value before patching */
  rawVersionWord: number;
  /** Decoded version string, e.g. "v25.6.4" or "0x5F rev 5" */
  decodedVersionString: string;
  /** Detection source / calibration info */
  detectionSource: 'head-word1' | 'head-word1+xmp' | 'fafx-head' | 'format-word0' | 'xmp-fallback' | 'unknown';
  /** Optional XMP CreatorTool / softwareAgent string found in file */
  xmpAgent?: string;
  /** Last patched head bytes, if converted */
  patchedBytes?: number[];
  patchedWord0?: number;
  /** Patched 32-bit big-endian Word 1 value, if converted */
  patchedVersionWord?: number;
  /** Patched version string, if converted */
  patchedVersionString?: string;
  /** Relative indices inside rawBytes that changed during patching */
  changedIndices?: number[];
}

export interface ParsedProjectInfo {
  kind: SupportedFileKind;
  detectedVersionId: AdobeVersionId | null;
  detectedShortLabel: string;
  detectedLabel: string;
  rawVersionToken: string;
  detectedPlugins: string[];
  xmpHistorySavingsBytes: number;
  inspection: ProjectInspectionReport;
  /** Present for .aep and .ffx files */
  aeDebug?: HeadHexDebug;
  /** Present for .prproj files */
  prMeta?: {
    wasGzipped: boolean;
    xmlVersionOffset: number;
    xmlSnippet: string;
  };
}

export interface ConvertResult {
  blob: Blob;
  outputFileName: string;
  targetVersionId: AdobeVersionId;
  xmpBytesSaved?: number;
  updatedDebug?: HeadHexDebug;
  updatedPrSnippet?: string;
}

export function detectFileKind(fileName: string): SupportedFileKind | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.aep')) return 'aep';
  if (lower.endsWith('.ffx')) return 'ffx';
  if (lower.endsWith('.prproj')) return 'prproj';
  return null;
}

export function buildOutputFileName(
  originalName: string,
  kind: SupportedFileKind,
  targetVersionId: AdobeVersionId,
  namingPattern: OutputNamingPattern = 'append-tag'
): string {
  if (namingPattern === 'keep-original') {
    return originalName;
  }
  const dotIdx = originalName.lastIndexOf('.');
  const stem = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const ext = dotIdx > 0 ? originalName.slice(dotIdx) : `.${kind}`;
  const entry = kind === 'prproj' ? getPrVersionById(targetVersionId) : getAeVersionById(targetVersionId);
  const suffix = namingPattern === 'compact-tag' ? entry.compactSuffix : entry.fileSuffix;
  return `${stem}_${suffix}${ext}`;
}

export function getCompatibilityWarnings(
  kind: SupportedFileKind,
  sourceVersionId: AdobeVersionId | null,
  targetVersionId: AdobeVersionId
): CompatibilityWarning[] {
  const warnings: CompatibilityWarning[] = [];
  const targetEntry = getVersionEntry(kind, targetVersionId);
  const sourceEntry = sourceVersionId ? getVersionEntry(kind, sourceVersionId) : null;

  if (sourceEntry && sourceEntry.id === targetEntry.id) {
    warnings.push({
      severity: 'info',
      message: `Target (${targetEntry.shortLabel}) matches your file's detected version.`,
    });
    return warnings;
  }

  // Legacy CC 2017 / CC 2015 / CC 2014 warning
  if (isLegacyWarnTarget(kind, targetVersionId)) {
    warnings.push({
      severity: 'warning',
      message:
        kind === 'prproj'
          ? 'Warning: Downgrading to CC 2017 / CC 2014 or below may drop Essential Graphics, Lumetri Color updates, and newer sequence metadata.'
          : 'Warning: Downgrading to CC 2014 or below may affect newer JavaScript expressions, 3D engines, and AE 2023+ Track Mattes.',
    });
  }

  // AE 2023+ -> 2022 or older Track Matte reminder
  if (
    (kind === 'aep' || kind === 'ffx') &&
    sourceEntry &&
    sourceEntry.rank >= 10 && // AE 2023+
    targetEntry.rank <= 9 // AE 2022 or older
  ) {
    warnings.push({
      severity: 'info',
      message:
        'AE 2023+ independent Track Matte layer references may need manual re-linking when opened in AE 2022 or older.',
    });
  }

  // Premiere multi-version downgrade reminder (when not already showing legacy warning)
  if (
    kind === 'prproj' &&
    !isLegacyWarnTarget(kind, targetVersionId) &&
    sourceEntry &&
    sourceEntry.rank >= 11 && // Premiere 2024+
    targetEntry.rank <= 9 // Premiere 2022 or older
  ) {
    warnings.push({
      severity: 'info',
      message:
        'Downgrading Premiere projects across multiple major releases may omit newer Text-Based Editing or Color Management settings.',
    });
  }

  return warnings;
}

export function formatHexByte(byte: number): string {
  return byte.toString(16).padStart(2, '0').toUpperCase();
}

export { AE_VERSION_MAP, PR_VERSION_MAP };
