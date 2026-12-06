import { inspectAfterEffectsBuffer, patchAfterEffectsBuffer } from './afterEffects.ts';
import { inspectPremiereBuffer, patchPremiereBuffer } from './premiere.ts';
import {
  type AdobeVersionId,
  type ConvertResult,
  type OutputNamingPattern,
  type ParsedProjectInfo,
  type SupportedFileKind,
  detectFileKind,
} from './types.ts';

export * from './versionMaps.ts';
export * from './types.ts';
export * from './afterEffects.ts';
export * from './premiere.ts';
export * from './pluginScanner.ts';
export * from './sampleGenerator.ts';
export * from './xmpStripper.ts';

export async function inspectProjectFile(
  fileName: string,
  buffer: ArrayBuffer
): Promise<ParsedProjectInfo> {
  const kind = detectFileKind(fileName);
  if (!kind) {
    throw new Error(`Unsupported file extension for "${fileName}". Expected .aep, .ffx, or .prproj.`);
  }

  if (kind === 'prproj') {
    return inspectPremiereBuffer(buffer);
  }
  return inspectAfterEffectsBuffer(buffer, kind);
}

export interface ConvertProjectOptions {
  namingPattern?: OutputNamingPattern;
  stripXmpHistory?: boolean;
}

export async function convertProjectBuffer(
  fileName: string,
  kind: SupportedFileKind,
  buffer: ArrayBuffer,
  targetVersionId: AdobeVersionId,
  namingPatternOrOptions: OutputNamingPattern | ConvertProjectOptions = 'append-tag'
): Promise<ConvertResult> {
  const options: ConvertProjectOptions =
    typeof namingPatternOrOptions === 'string'
      ? { namingPattern: namingPatternOrOptions }
      : namingPatternOrOptions;
  const namingPattern = options.namingPattern ?? 'append-tag';

  if (kind === 'prproj') {
    return patchPremiereBuffer(buffer, fileName, targetVersionId, namingPattern);
  }
  return patchAfterEffectsBuffer(buffer, fileName, kind, targetVersionId, {
    namingPattern,
    stripXmpHistory: options.stripXmpHistory,
  });
}
