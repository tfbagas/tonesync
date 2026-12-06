import { scanPluginsInBinary, scanPluginsInText } from '../converters/pluginScanner.ts';
import {
  type InspectedComp,
  type InspectedEffect,
  type InspectedExpression,
  type InspectedFont,
  type InspectedLayer,
  type InspectedLinkedFile,
  type InspectedPlugin,
  type InspectedSolid,
  type LayerKind,
  type ProjectInspectionReport,
  inferMediaTypeFromExt,
  isEs6Expression,
} from './types.ts';

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });
const LATIN1_DECODER = new TextDecoder('latin1');

const STRUCTURAL_ADBE_MATCH_NAMES = new Set([
  'ADBE Group End',
  'ADBE Transform Group',
  'ADBE Effect Parade',
  'ADBE Mask Parade',
  'ADBE Text Properties',
  'ADBE Text Document',
  'ADBE Text Animators',
  'ADBE Text Path Options',
  'ADBE Text More Options',
  'ADBE Layer Styles',
  'ADBE Audio Group',
  'ADBE Audio Levels',
  'ADBE AV Layer',
  'ADBE Root Vectors Group',
  'ADBE Vector Group',
  'ADBE Material Options Group',
  'ADBE Geometry Options Group',
  'ADBE Plane Options Group',
  'ADBE Light Options Group',
  'ADBE Camera Options Group',
  'ADBE Marker',
  'ADBE Time Remapping',
  'ADBE Motion Tracker',
  'ADBE Position',
  'ADBE Scale',
  'ADBE Opacity',
  'ADBE Rotate Z',
  'ADBE Anchor Point',
  'ADBE MTrackers',
  'ADBE Essential Property',
]);

const BUILTIN_EFFECT_DISPLAY_NAMES: Record<string, string> = {
  'ADBE Gaussian Blur 2': 'Gaussian Blur',
  'ADBE Gaussian Blur': 'Gaussian Blur',
  'ADBE Glo2': 'Glow',
  'ADBE CurvesCustom': 'Curves',
  'ADBE Lumetri': 'Lumetri Color',
  'ADBE Tint': 'Tint',
  'ADBE Fast Blur': 'Fast Box Blur',
  'ADBE Box Blur2': 'Fast Box Blur',
  'ADBE HUE SATURATION': 'Hue/Saturation',
  'ADBE Easy Levels2': 'Levels',
  'ADBE Ramp': 'Gradient Ramp',
  'ADBE Fill': 'Fill',
  'ADBE Drop Shadow': 'Drop Shadow',
  'ADBE Fractal Noise': 'Fractal Noise',
  'ADBE Exposure2': 'Exposure',
  'ADBE Sharpen': 'Sharpen',
  'ADBE Optics Compensation': 'Optics Compensation',
  'ADBE Corner Pin': 'Corner Pin',
  'ADBE Camera Lens Blur': 'Camera Lens Blur',
  'ADBE Turbulent Displace': 'Turbulent Displace',
  'ADBE Motion Tile': 'Motion Tile',
  'ADBE Transform': 'Transform',
  'ADBE Invert': 'Invert',
  'ADBE Noise': 'Noise',
  'ADBE Color Balance (HLS)': 'Color Balance (HLS)',
  'ADBE Tritone': 'Tritone',
  'ADBE Vignette': 'Vignette',
  'ADBE Linear Wipe': 'Linear Wipe',
  'ADBE Radial Blur': 'Radial Blur',
  'ADBE Directional Blur': 'Directional Blur',
  'ADBE Shift Channels': 'Shift Channels',
  'ADBE Set Matte3': 'Set Matte',
  'ADBE Simple Choker': 'Simple Choker',
  'ADBE Keylight 906': 'Keylight (1.2)',
};

const PLUGIN_COMPATIBILITY_NOTES: Record<string, string> = {
  Sapphire: 'Boris FX Sapphire must be installed in the target AE/Premiere version.',
  BCC: 'Boris FX Continuum (BCC) required; older CC builds need matching legacy license.',
  'Deep Glow': 'Plugin Everything Deep Glow required for glow rendering.',
  'Optical Flares': 'Video Copilot Optical Flares required for flare layers.',
  Particular: 'Maxon Trapcode Particular required; physics engine differs in CC 2014–2018.',
  Twixtor: 'RE:Vision Effects Twixtor required for optical-flow retiming.',
  RSMB: 'RE:Vision Effects ReelSmart Motion Blur required.',
  'Magic Bullet': 'Maxon Magic Bullet Suite required for Looks / Mojo / Denoiser.',
  Element: 'Video Copilot Element 3D required; ensure matching GPU driver & plugin build.',
  Twitch: 'Video Copilot Twitch required for procedural glitch effects.',
  Universe: 'Maxon Red Giant Universe required; older CC 2014–2017 builds have limited support.',
};

const ES6_EXPRESSION_REGEX = /\b(?:const|let)\s+[A-Za-z_$][\w$]*|=>|`/;

function readTag(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

function decodeUtf8Trimmed(bytes: Uint8Array, start: number, end: number): string {
  const raw = UTF8_DECODER.decode(bytes.subarray(start, end));
  const nulIdx = raw.indexOf('\0');
  return (nulIdx >= 0 ? raw.slice(0, nulIdx) : raw).trim();
}

interface RifxChunk {
  tag: string;
  listType?: string;
  dataStart: number;
  dataEnd: number;
  chunkStart: number;
  chunkEnd: number;
}

function iterateChunks(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
  onChunk: (chunk: RifxChunk) => void
): void {
  let offset = start;
  while (offset + 8 <= end) {
    const tag = readTag(bytes, offset);
    // Bail cleanly if tag bytes are non-printable (shifted/undocumented sub-chunk)
    if (
      bytes[offset] < 0x20 ||
      bytes[offset] > 0x7e ||
      bytes[offset + 1] < 0x20 ||
      bytes[offset + 1] > 0x7e
    ) {
      break;
    }

    const size = view.getUint32(offset + 4, false);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > end || size > 0x7fffffff) {
      break;
    }

    if (tag === 'LIST' && size >= 4) {
      const listType = readTag(bytes, dataStart);
      onChunk({
        tag,
        listType,
        dataStart: dataStart + 4,
        dataEnd,
        chunkStart: offset,
        chunkEnd: dataEnd,
      });
    } else {
      onChunk({
        tag,
        dataStart,
        dataEnd,
        chunkStart: offset,
        chunkEnd: dataEnd,
      });
    }

    const paddedSize = size + (size % 2);
    const nextOffset = offset + 8 + paddedSize;
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }
}

function parseCdta(view: DataView, start: number, end: number): {
  width: number;
  height: number;
  pixelAspect: number;
  fps: number;
  duration: number;
  timeScale: number;
} {
  const len = end - start;
  let timeScale = 2400;
  let fps = 24;
  let duration = 10;
  let width = 1920;
  let height = 1080;
  let pixelAspect = 1.0;

  if (len >= 8) {
    const rawScale = view.getUint32(start + 4, false);
    if (rawScale >= 24 && rawScale <= 10_000_000) {
      timeScale = rawScale;
    }
    const frameDur = view.getUint16(start + 2, false);
    if (frameDur > 0 && timeScale / frameDur >= 1 && timeScale / frameDur <= 240) {
      fps = timeScale / frameDur;
    }
  }

  if (len >= 44) {
    const dur40 = view.getUint32(start + 40, false);
    const dur36 = view.getUint32(start + 36, false);
    const candidate40 = dur40 / timeScale;
    const candidate36 = dur36 / timeScale;
    if (candidate40 > 0.01 && candidate40 < 86400) {
      duration = candidate40;
    } else if (candidate36 > 0.01 && candidate36 < 86400) {
      duration = candidate36;
    }
  }

  if (len >= 140) {
    const intFps = view.getUint16(start + 136, false);
    const fracFps = view.getUint16(start + 138, false);
    const computed = intFps + fracFps / 65536;
    if (computed >= 1 && computed <= 240) {
      fps = computed;
    }
  }

  if (len >= 144) {
    const w = view.getUint16(start + 140, false);
    const h = view.getUint16(start + 142, false);
    if (w >= 16 && w <= 16384 && h >= 16 && h <= 16384) {
      width = w;
      height = h;
    }
  }

  if (len >= 152) {
    const parNum = view.getUint32(start + 144, false);
    const parDen = view.getUint32(start + 148, false);
    if (parDen > 0) {
      const ratio = parNum / parDen;
      if (ratio >= 0.25 && ratio <= 4.0) {
        pixelAspect = ratio;
      }
    }
  }

  return { width, height, pixelAspect, fps, duration, timeScale };
}

function parseLdta(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
  timeScale: number,
  compDuration: number
): {
  inPoint: number;
  outPoint: number;
  kindHint: LayerKind | null;
  enabled: boolean;
  sourceId: number;
} {
  const len = end - start;
  let inPoint = 0;
  let outPoint = compDuration;
  let kindHint: LayerKind | null = null;
  let enabled = true;
  let sourceId = 0;

  if (len >= 24 && timeScale > 0) {
    const rawIn = view.getUint32(start + 12, false) / timeScale;
    const rawOut = view.getUint32(start + 20, false) / timeScale;
    if (rawOut > rawIn && rawIn >= 0 && rawOut <= compDuration * 2 + 1) {
      inPoint = Math.max(0, Math.min(rawIn, compDuration));
      outPoint = Math.max(inPoint + 0.05, Math.min(rawOut, compDuration));
    }
  }

  if (len >= 40) {
    const flags = bytes[start + 39];
    if ((flags & 0x08) !== 0) kindHint = 'adjustment';
    else if ((flags & 0x10) !== 0) kindHint = 'null';
    else if ((flags & 0x02) !== 0 && (flags & 0x01) === 0) kindHint = 'audio';
    if ((flags & 0x01) === 0 && (flags & 0x02) === 0 && flags !== 0) {
      enabled = false;
    }
  }

  if (len >= 60) {
    sourceId = view.getUint32(start + 56, false);
  }

  if (len >= 132) {
    const layerType = bytes[start + 131];
    if (layerType === 3) kindHint = 'text';
    else if (layerType === 4) kindHint = 'shape';
  }

  return { inPoint, outPoint, kindHint, enabled, sourceId };
}

function inferLayerKindByName(name: string): LayerKind {
  const lower = name.toLowerCase();
  if (/\.(wav|mp3|aif|aiff|m4a|aac|flac)$/.test(lower) || lower.includes('audio') || lower.includes('sfx') || lower.includes('music')) {
    return 'audio';
  }
  if (/\.(mp4|mov|mkv|avi|mxf|r3d|braw|png|jpg|jpeg|psd|exr|tif)$/.test(lower) || lower.includes('footage') || lower.includes('clip') || lower.includes('b-roll')) {
    return 'video';
  }
  if (lower.includes('adjustment')) return 'adjustment';
  if (lower.includes('null')) return 'null';
  if (lower.includes('solid') || lower.includes('bg') || lower.includes('matte') || lower.includes('vignette')) {
    return 'solid';
  }
  if (lower.includes('precomp') || lower.includes('comp')) return 'comp';
  if (lower.includes('shape')) return 'shape';
  return 'text';
}

function extractFontsFromBtdk(bytes: Uint8Array, start: number, end: number, target: Set<string>): void {
  const slice = bytes.subarray(start, end);
  const latin = LATIN1_DECODER.decode(slice);

  // Match Adobe COS `/Name (...)` entries inside CoolType btdk dictionaries
  const regex = /\/Name\s*\(([^)]{1,120})\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(latin)) !== null) {
    const raw = match[1];
    let decoded = raw;

    // Handle UTF-16BE COS strings beginning with BOM 0xFE 0xFF
    if (raw.length >= 4 && raw.charCodeAt(0) === 0xfe && raw.charCodeAt(1) === 0xff) {
      const chars: string[] = [];
      for (let i = 2; i + 1 < raw.length; i += 2) {
        const code = (raw.charCodeAt(i) << 8) | raw.charCodeAt(i + 1);
        if (code >= 0x20 && code <= 0x7e) {
          chars.push(String.fromCharCode(code));
        }
      }
      decoded = chars.join('');
    }

    const cleaned = decoded.replace(/[^\x20-\x7e]/g, '').trim();
    if (
      cleaned.length >= 2 &&
      cleaned !== 'AdobeInvisFont' &&
      !cleaned.startsWith('Normal') &&
      /[A-Za-z]/.test(cleaned)
    ) {
      target.add(cleaned);
    }
  }
}

function extractPathFromAlas(bytes: Uint8Array, start: number, end: number): string | null {
  const text = UTF8_DECODER.decode(bytes.subarray(start, end));

  // Modern AE CC+ stores JSON metadata inside `alas` / `Als2`
  const jsonPathMatch = /"fullpath"\s*:\s*"([^"]+)"/.exec(text);
  if (jsonPathMatch) {
    return jsonPathMatch[1].replace(/\\\\/g, '\\').replace(/\\\//g, '/').trim();
  }

  // Fallback: match POSIX or Windows path ending with a media extension
  const pathMatch =
    /((?:[A-Za-z]:\\|\/)[^\x00-\x1f"<>|*?]{2,240}\.(?:mp4|mov|mkv|avi|mxf|r3d|braw|wav|mp3|aif|aiff|aac|m4a|png|jpg|jpeg|tif|tiff|psd|ai|exr|svg|webp|gif))/i.exec(
      text
    );
  return pathMatch ? pathMatch[1].trim() : null;
}

function splitFontName(postScriptName: string): InspectedFont {
  const parts = postScriptName.split('-');
  if (parts.length >= 2) {
    return {
      name: postScriptName,
      family: parts[0].replace(/([a-z])([A-Z])/g, '$1 $2'),
      style: parts.slice(1).join(' '),
    };
  }
  return { name: postScriptName, family: postScriptName };
}

function detectPluginFamilyFromEffect(matchName: string, displayName: string): string | undefined {
  const combined = `${matchName} ${displayName}`;
  const matches = scanPluginsInText(combined);
  if (matches.length > 0) return matches[0];
  if (/^S_[A-Z]/.test(matchName)) return 'Sapphire';
  if (/^BCC\b|^BCC\d/i.test(matchName)) return 'BCC';
  if (/^PB\s*Deep\s*Glow/i.test(matchName)) return 'Deep Glow';
  if (/^VIDEOCOPILOT\s*Optical/i.test(matchName)) return 'Optical Flares';
  if (/^VIDEOCOPILOT\s*3D/i.test(matchName)) return 'Element';
  if (/^tc\s*Particular|^RG\s*Trapcode/i.test(matchName)) return 'Particular';
  if (/^uni\./i.test(matchName)) return 'Universe';
  return undefined;
}

export function inspectAfterEffectsProject(buffer: ArrayBuffer): ProjectInspectionReport {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const comps: InspectedComp[] = [];
  const solidsMap = new Map<string, InspectedSolid>();
  const linkedFilesMap = new Map<string, InspectedLinkedFile>();
  const effectsMap = new Map<string, InspectedEffect>();
  const fontSet = new Set<string>();
  const pluginCounts = new Map<string, number>();
  const expressions: InspectedExpression[] = [];
  const seenExpressions = new Set<string>();
  const modernJsSnippets: string[] = [];
  const itemKindById = new Map<number, LayerKind>();
  let hasModernJsExpressions = false;

  const recordEffect = (matchName: string, displayName?: string) => {
    const cleanMatch = matchName.trim();
    if (!cleanMatch || STRUCTURAL_ADBE_MATCH_NAMES.has(cleanMatch)) return;
    if (cleanMatch.startsWith('ADBE ') && cleanMatch.endsWith(' Group')) return;
    // Ignore internal property match names when not an effect
    if (/^ADBE (Mask|Text|Vector|Light|Camera|Layer|Audio|Transform|Material|Geometry)/i.test(cleanMatch)) {
      return;
    }

    const pluginFamily = detectPluginFamilyFromEffect(cleanMatch, displayName ?? '');
    const isThirdParty = Boolean(pluginFamily) || !cleanMatch.startsWith('ADBE ');
    const resolvedName =
      (displayName && displayName.trim()) ||
      BUILTIN_EFFECT_DISPLAY_NAMES[cleanMatch] ||
      cleanMatch.replace(/^ADBE\s+/, '');

    const key = cleanMatch.toLowerCase();
    const existing = effectsMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      effectsMap.set(key, {
        name: resolvedName,
        matchName: cleanMatch,
        count: 1,
        isThirdParty,
        pluginFamily,
      });
    }

    if (pluginFamily) {
      pluginCounts.set(pluginFamily, (pluginCounts.get(pluginFamily) ?? 0) + 1);
    }
  };

  const recordLinkedPath = (fullPath: string, fallbackName?: string) => {
    const normalized = fullPath.replace(/\\/g, '/');
    const baseName = normalized.split('/').pop() || fallbackName || fullPath;
    const dotIdx = baseName.lastIndexOf('.');
    const ext = dotIdx > 0 ? baseName.slice(dotIdx + 1).toLowerCase() : '';
    const key = fullPath.toLowerCase();
    if (!linkedFilesMap.has(key)) {
      linkedFilesMap.set(key, {
        name: baseName,
        extension: ext ? `.${ext}` : '',
        path: fullPath,
        mediaType: inferMediaTypeFromExt(ext),
        status: fullPath.includes('/') || fullPath.includes('\\') ? 'linked' : 'missing-path',
      });
    }
  };

  const checkExpressionText = (
    text: string,
    context?: { compName?: string; layerName?: string; propertyName?: string; fromExprBlock?: boolean }
  ) => {
    if (!text || text.length < 4 || text.length > 65_536) return;
    // Ignore XML/XMP, JSON metadata, internal AE markers, or ADBE match names
    if (
      text.startsWith('<?xml') ||
      text.startsWith('<x:xmpmeta') ||
      text.startsWith('{"fullpath"') ||
      text === '-_0_/' ||
      text.startsWith('ADBE ')
    ) {
      return;
    }

    const isEs6 = isEs6Expression(text);
    const looksLikeCode =
      context?.fromExprBlock ||
      isEs6 ||
      /[;()[\]=.+\-*/]/.test(text) ||
      /\b(wiggle|time|value|loopOut|loopIn|linear|ease|comp|thisLayer|thisComp|effect|Math\.)\b/.test(
        text
      );

    if (looksLikeCode && (context?.fromExprBlock || text.includes('\n') || /[;()=>]/.test(text))) {
      const dedupeKey = `${context?.compName ?? ''}|${context?.layerName ?? ''}|${text}`;
      if (!seenExpressions.has(dedupeKey)) {
        seenExpressions.add(dedupeKey);
        expressions.push({
          id: `expr-${expressions.length + 1}`,
          compName: context?.compName,
          layerName: context?.layerName,
          propertyName: context?.propertyName,
          code: text,
          isEs6,
        });
      }
    }

    if (isEs6) {
      hasModernJsExpressions = true;
      if (modernJsSnippets.length < 3) {
        const firstLine = text.split(/\r?\n/).find((line) => ES6_EXPRESSION_REGEX.test(line)) ?? text;
        const snippet = firstLine.trim().slice(0, 72);
        if (snippet && !modernJsSnippets.includes(snippet)) {
          modernJsSnippets.push(snippet);
        }
      }
    }
  };

  const scanGroupForEffectsFontsAndExpressions = (
    start: number,
    end: number,
    inEffectParade: boolean,
    inExpressionBlock: boolean,
    layerHints?: { hasText: boolean; hasShape: boolean },
    exprContext?: { compName?: string; layerName?: string; propertyName?: string }
  ) => {
    let pendingMatchName: string | null = null;
    let activeEffectParade = inEffectParade;
    let currentPropertyName = exprContext?.propertyName;

    iterateChunks(bytes, view, start, end, (chunk) => {
      if (chunk.tag === 'tdmn') {
        const mn = decodeUtf8Trimmed(bytes, chunk.dataStart, chunk.dataEnd);
        if (mn === 'ADBE Effect Parade') {
          activeEffectParade = true;
          pendingMatchName = null;
        } else if (mn === 'ADBE Text Properties') {
          if (layerHints) layerHints.hasText = true;
          pendingMatchName = null;
        } else if (mn === 'ADBE Root Vectors Group') {
          if (layerHints) layerHints.hasShape = true;
          pendingMatchName = null;
        } else if (mn === 'ADBE Group End') {
          pendingMatchName = null;
        } else if (activeEffectParade || (!mn.startsWith('ADBE ') && mn.length >= 2)) {
          pendingMatchName = mn;
          currentPropertyName = mn.replace(/^ADBE\s+/, '');
        } else {
          pendingMatchName = null;
          currentPropertyName = mn.replace(/^ADBE\s+/, '');
        }
        return;
      }

      if ((chunk.tag === 'tdsn' || chunk.tag === 'Utf8' || chunk.tag === 'utf8') && pendingMatchName) {
        const display = decodeUtf8Trimmed(bytes, chunk.dataStart, chunk.dataEnd);
        if (display) currentPropertyName = display;
        recordEffect(pendingMatchName, display || undefined);
        pendingMatchName = null;
        return;
      }

      if (chunk.tag === 'btdk') {
        if (layerHints) layerHints.hasText = true;
        extractFontsFromBtdk(bytes, chunk.dataStart, chunk.dataEnd, fontSet);
        return;
      }

      if (chunk.tag === 'fnam') {
        const fontName = decodeUtf8Trimmed(bytes, chunk.dataStart, chunk.dataEnd);
        if (fontName.length >= 2) fontSet.add(fontName);
        return;
      }

      if (chunk.tag === 'utf8' && (inExpressionBlock || chunk.dataEnd - chunk.dataStart >= 6)) {
        const text = decodeUtf8Trimmed(bytes, chunk.dataStart, chunk.dataEnd);
        checkExpressionText(text, {
          compName: exprContext?.compName,
          layerName: exprContext?.layerName,
          propertyName: currentPropertyName,
          fromExprBlock: inExpressionBlock,
        });
        return;
      }

      if (chunk.tag === 'LIST') {
        if (pendingMatchName) {
          let childDisplay: string | undefined;
          if (chunk.listType === 'tdgp' || chunk.listType === 'tdsn') {
            iterateChunks(bytes, view, chunk.dataStart, chunk.dataEnd, (sub) => {
              if (!childDisplay && (sub.tag === 'Utf8' || sub.tag === 'utf8' || sub.tag === 'tdsn')) {
                const candidate = decodeUtf8Trimmed(bytes, sub.dataStart, sub.dataEnd);
                if (candidate && candidate !== '-_0_/' && candidate.length <= 64) {
                  childDisplay = candidate;
                }
              }
            });
          }
          if (childDisplay) currentPropertyName = childDisplay;
          recordEffect(pendingMatchName, childDisplay);
          pendingMatchName = null;
        }

        const nextExpr =
          inExpressionBlock ||
          chunk.listType === 'tdbs' ||
          chunk.listType === 'otst' ||
          chunk.listType === 'expr';
        scanGroupForEffectsFontsAndExpressions(
          chunk.dataStart,
          chunk.dataEnd,
          activeEffectParade,
          nextExpr,
          layerHints,
          {
            compName: exprContext?.compName,
            layerName: exprContext?.layerName,
            propertyName: currentPropertyName,
          }
        );
      }
    });

    if (pendingMatchName) {
      recordEffect(pendingMatchName);
    }
  };

  const parseLayerChunk = (
    start: number,
    end: number,
    index: number,
    timeScale: number,
    compDuration: number,
    compName?: string
  ): InspectedLayer => {
    let name = `Layer ${index}`;
    let inPoint = 0;
    let outPoint = compDuration;
    let kindHint: LayerKind | null = null;
    let enabled = true;
    let sourceId = 0;
    const layerHints = { hasText: false, hasShape: false };

    iterateChunks(bytes, view, start, end, (chunk) => {
      if (chunk.tag === 'Utf8' || chunk.tag === 'utf8') {
        const text = decodeUtf8Trimmed(bytes, chunk.dataStart, chunk.dataEnd);
        if (text && name === `Layer ${index}`) {
          name = text;
        }
      } else if (chunk.tag === 'ldta') {
        const parsed = parseLdta(bytes, view, chunk.dataStart, chunk.dataEnd, timeScale, compDuration);
        inPoint = parsed.inPoint;
        outPoint = parsed.outPoint;
        kindHint = parsed.kindHint;
        enabled = parsed.enabled;
        sourceId = parsed.sourceId;
      } else if (chunk.tag === 'LIST') {
        scanGroupForEffectsFontsAndExpressions(
          chunk.dataStart,
          chunk.dataEnd,
          false,
          chunk.listType === 'expr',
          layerHints,
          { compName, layerName: name }
        );
      } else if (chunk.tag === 'btdk') {
        layerHints.hasText = true;
        extractFontsFromBtdk(bytes, chunk.dataStart, chunk.dataEnd, fontSet);
      }
    });

    let kind: LayerKind = kindHint ?? itemKindById.get(sourceId) ?? inferLayerKindByName(name);
    if (layerHints.hasText) kind = 'text';
    else if (layerHints.hasShape) kind = 'shape';

    return { index, name, kind, inPoint, outPoint, enabled };
  };

  const parseItemChunk = (start: number, end: number) => {
    let itemName = '';
    let itemType = 0;
    let itemId = 0;
    let cdtaBounds: [number, number] | null = null;
    const layerChunks: Array<[number, number]> = [];
    let isSolid = false;
    let solidWidth: number | undefined;
    let solidHeight: number | undefined;
    let linkedPath = '';

    iterateChunks(bytes, view, start, end, (chunk) => {
      if ((chunk.tag === 'Utf8' || chunk.tag === 'utf8') && !itemName) {
        itemName = decodeUtf8Trimmed(bytes, chunk.dataStart, chunk.dataEnd);
      } else if (chunk.tag === 'idta' && chunk.dataEnd - chunk.dataStart >= 20) {
        itemType = view.getUint16(chunk.dataStart, false);
        itemId = view.getUint32(chunk.dataStart + 16, false);
      } else if (chunk.tag === 'cdta') {
        cdtaBounds = [chunk.dataStart, chunk.dataEnd];
      } else if (chunk.tag === 'LIST' && chunk.listType === 'Layr') {
        layerChunks.push([chunk.dataStart, chunk.dataEnd]);
      } else if (chunk.tag === 'LIST' && chunk.listType === 'Fold') {
        walkContainer(chunk.dataStart, chunk.dataEnd);
      } else if (chunk.tag === 'LIST' && (chunk.listType === 'Pin ' || chunk.listType === 'Als2')) {
        iterateChunks(bytes, view, chunk.dataStart, chunk.dataEnd, (sub) => {
          if (sub.tag === 'opti' && sub.dataEnd - sub.dataStart >= 4) {
            const optiType = readTag(bytes, sub.dataStart);
            if (optiType === 'Soli') {
              isSolid = true;
              if (sub.dataEnd - sub.dataStart >= 18) {
                const w = view.getUint32(sub.dataStart + 6, false);
                const h = view.getUint32(sub.dataStart + 10, false);
                if (w >= 1 && w <= 16384 && h >= 1 && h <= 16384) {
                  solidWidth = w;
                  solidHeight = h;
                }
              }
            }
          } else if (sub.tag === 'alas' || sub.tag === 'Als2') {
            const p = extractPathFromAlas(bytes, sub.dataStart, sub.dataEnd);
            if (p) linkedPath = p;
          } else if (sub.tag === 'LIST' && sub.listType === 'Als2') {
            iterateChunks(bytes, view, sub.dataStart, sub.dataEnd, (alsSub) => {
              if (alsSub.tag === 'alas') {
                const p = extractPathFromAlas(bytes, alsSub.dataStart, alsSub.dataEnd);
                if (p) linkedPath = p;
              }
            });
          }
        });
      } else if (chunk.tag === 'alas') {
        const p = extractPathFromAlas(bytes, chunk.dataStart, chunk.dataEnd);
        if (p) linkedPath = p;
      } else if (chunk.tag === 'opti' && chunk.dataEnd - chunk.dataStart >= 4) {
        if (readTag(bytes, chunk.dataStart) === 'Soli') isSolid = true;
      } else if (chunk.tag === 'LIST' && chunk.listType === 'tdgp') {
        scanGroupForEffectsFontsAndExpressions(chunk.dataStart, chunk.dataEnd, false, false);
      }
    });

    if (cdtaBounds || itemType === 4) {
      const meta = cdtaBounds
        ? parseCdta(view, cdtaBounds[0], cdtaBounds[1])
        : { width: 1920, height: 1080, pixelAspect: 1.0, fps: 24, duration: 10, timeScale: 2400 };

      const compDisplayName = itemName || `Comp ${comps.length + 1}`;
      const layers = layerChunks.map(([ls, le], idx) =>
        parseLayerChunk(ls, le, idx + 1, meta.timeScale, meta.duration, compDisplayName)
      );

      if (itemId) itemKindById.set(itemId, 'comp');
      comps.push({
        id: `comp-${comps.length + 1}-${itemId || comps.length}`,
        name: compDisplayName,
        width: meta.width,
        height: meta.height,
        pixelAspect: meta.pixelAspect,
        fps: meta.fps,
        duration: meta.duration,
        layers,
      });
    } else if (isSolid) {
      const solidName = itemName || `Solid ${solidsMap.size + 1}`;
      if (itemId) itemKindById.set(itemId, 'solid');
      solidsMap.set(solidName.toLowerCase(), {
        name: solidName,
        width: solidWidth,
        height: solidHeight,
      });
    } else if (linkedPath) {
      const normalizedExt = linkedPath.split('.').pop() ?? '';
      const mediaType = inferMediaTypeFromExt(normalizedExt);
      if (itemId) {
        itemKindById.set(itemId, mediaType === 'audio' ? 'audio' : 'video');
      }
      recordLinkedPath(linkedPath, itemName || undefined);
    }
  };

  const walkContainer = (start: number, end: number) => {
    iterateChunks(bytes, view, start, end, (chunk) => {
      if (chunk.tag === 'LIST') {
        if (chunk.listType === 'Item') {
          parseItemChunk(chunk.dataStart, chunk.dataEnd);
        } else if (chunk.listType === 'tdgp' || chunk.listType === 'ParT' || chunk.listType === 'ParM') {
          scanGroupForEffectsFontsAndExpressions(chunk.dataStart, chunk.dataEnd, false, false);
        } else {
          walkContainer(chunk.dataStart, chunk.dataEnd);
        }
      } else if (chunk.tag === 'btdk') {
        extractFontsFromBtdk(bytes, chunk.dataStart, chunk.dataEnd, fontSet);
      } else if (chunk.tag === 'fnam') {
        const fontName = decodeUtf8Trimmed(bytes, chunk.dataStart, chunk.dataEnd);
        if (fontName.length >= 2) fontSet.add(fontName);
      } else if (chunk.tag === 'alas') {
        const p = extractPathFromAlas(bytes, chunk.dataStart, chunk.dataEnd);
        if (p) recordLinkedPath(p);
      }
    });
  };

  // Run structured RIFX traversal safely
  try {
    if (bytes.length >= 12) {
      walkContainer(12, bytes.length);
    }
  } catch {
    // Graceful fallback: partial structured data + heuristic scan below
  }

  // Merge third-party plugins detected anywhere in the binary container
  const scannedPlugins = scanPluginsInBinary(buffer);
  for (const pluginName of scannedPlugins) {
    if (!pluginCounts.has(pluginName)) {
      pluginCounts.set(pluginName, 1);
    }
  }

  const plugins: InspectedPlugin[] = Array.from(pluginCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({
      name,
      count,
      note: PLUGIN_COMPATIBILITY_NOTES[name] ?? `Third-party plugin "${name}" must be installed to render properly.`,
    }));

  const effects = Array.from(effectsMap.values()).sort((a, b) => b.count - a.count);
  const fonts = Array.from(fontSet).sort().map(splitFontName);
  const solids = Array.from(solidsMap.values());
  const linkedFiles = Array.from(linkedFilesMap.values());
  const totalLayers = comps.reduce((sum, c) => sum + c.layers.length, 0);
  const totalEffectsInstances = effects.reduce((sum, e) => sum + e.count, 0);

  return {
    comps,
    solids,
    linkedFiles,
    effects,
    fonts,
    plugins,
    expressions,
    totalLayers,
    totalEffectsInstances,
    hasModernJsExpressions,
    modernJsSnippets,
  };
}
