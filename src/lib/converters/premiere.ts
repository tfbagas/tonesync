import {
  type AdobeVersionId,
  type ConvertResult,
  type OutputNamingPattern,
  type ParsedProjectInfo,
  buildOutputFileName,
} from './types.ts';
import { getPrVersionById, getPrVersionByXml } from './versionMaps.ts';
import { inspectPremiereXml } from '../inspectors/premiereInspector.ts';

const HEAD_SEARCH_LIMIT = 2000;
const PROJECT_VERSION_REGEX = /(<Project\b[^>]*?\bVersion=)(["'])(\d+)\2/;

function isGzipBuffer(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

async function gunzipToText(buffer: ArrayBuffer): Promise<string> {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

async function gzipFromText(text: string): Promise<ArrayBuffer> {
  const stream = new Blob([text], { type: 'application/xml' })
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

async function decodePremiereXml(buffer: ArrayBuffer): Promise<{ xml: string; wasGzipped: boolean }> {
  if (isGzipBuffer(buffer)) {
    try {
      const xml = await gunzipToText(buffer);
      return { xml, wasGzipped: true };
    } catch {
      throw new Error('Failed to decompress Gzip .prproj stream. File may be truncated or corrupt.');
    }
  }

  const xml = new TextDecoder('utf-8').decode(buffer);
  const trimmed = xml.replace(/^\uFEFF/, '').trimStart();
  if (!trimmed.startsWith('<?xml') && !trimmed.startsWith('<PremiereData')) {
    throw new Error('Invalid Premiere Pro file: expected Gzip header (1F 8B) or UTF-8 XML ("<?xml").');
  }

  return { xml, wasGzipped: false };
}

function findProjectVersionMatch(xml: string): {
  version: string;
  matchIndex: number;
  snippet: string;
} {
  const headSlice = xml.slice(0, HEAD_SEARCH_LIMIT);
  const match = PROJECT_VERSION_REGEX.exec(headSlice);
  if (!match || match.index === undefined) {
    throw new Error('Could not locate <Project ... Version="XX"> tag in the first 2,000 characters of XML.');
  }

  const tagEnd = headSlice.indexOf('>', match.index);
  const snippet = headSlice.slice(match.index, tagEnd > match.index ? tagEnd + 1 : match.index + match[0].length + 1);

  return {
    version: match[3],
    matchIndex: match.index,
    snippet,
  };
}

export async function inspectPremiereBuffer(buffer: ArrayBuffer): Promise<ParsedProjectInfo> {
  const { xml, wasGzipped } = await decodePremiereXml(buffer);
  const { version, matchIndex, snippet } = findProjectVersionMatch(xml);
  const entry = getPrVersionByXml(version);
  const inspection = inspectPremiereXml(xml);

  return {
    kind: 'prproj',
    detectedVersionId: entry ? entry.id : null,
    detectedShortLabel: entry ? entry.shortLabel : `Premiere (v${version})`,
    detectedLabel: entry ? `${entry.shortLabel} (v${version})` : `Premiere (v${version})`,
    rawVersionToken: `v${version}`,
    detectedPlugins: inspection.plugins.map((p) => p.name),
    xmpHistorySavingsBytes: 0,
    inspection,
    prMeta: {
      wasGzipped,
      xmlVersionOffset: matchIndex,
      xmlSnippet: snippet,
    },
  };
}

export async function patchPremiereBuffer(
  buffer: ArrayBuffer,
  originalFileName: string,
  targetVersionId: AdobeVersionId,
  namingPattern: OutputNamingPattern = 'append-tag'
): Promise<ConvertResult> {
  const { xml, wasGzipped } = await decodePremiereXml(buffer);
  const targetEntry = getPrVersionById(targetVersionId);

  const headSlice = xml.slice(0, HEAD_SEARCH_LIMIT);
  const match = PROJECT_VERSION_REGEX.exec(headSlice);
  if (!match || match.index === undefined) {
    throw new Error('Could not locate <Project ... Version="XX"> tag in the first 2,000 characters of XML.');
  }

  const patchedHead = headSlice.replace(PROJECT_VERSION_REGEX, `$1$2${targetEntry.xmlVersion}$2`);
  const patchedXml = patchedHead + xml.slice(HEAD_SEARCH_LIMIT);

  const updatedMatch = findProjectVersionMatch(patchedXml);

  const blob = wasGzipped
    ? new Blob([await gzipFromText(patchedXml)], { type: 'application/octet-stream' })
    : new Blob([new TextEncoder().encode(patchedXml)], { type: 'application/xml' });

  return {
    blob,
    outputFileName: buildOutputFileName(originalFileName, 'prproj', targetVersionId, namingPattern),
    targetVersionId,
    updatedPrSnippet: updatedMatch.snippet,
  };
}
