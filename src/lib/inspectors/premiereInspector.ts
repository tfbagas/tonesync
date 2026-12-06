import { scanPluginsInText } from '../converters/pluginScanner.ts';
import {
  type InspectedComp,
  type InspectedEffect,
  type InspectedFont,
  type InspectedLayer,
  type InspectedLinkedFile,
  type InspectedPlugin,
  type InspectedSolid,
  type ProjectInspectionReport,
  inferMediaTypeFromExt,
} from './types.ts';

const PREMIERE_TICKS_PER_SECOND = 254_016_000_000;

function extractTagValue(block: string, tagName: string): string | null {
  const re = new RegExp(`<${tagName}\\b[^>]*>([^<]+)</${tagName}>`, 'i');
  const match = re.exec(block);
  return match ? match[1].trim() : null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function parsePremiereTicks(value: string | null): number | null {
  if (!value) return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  // Values > 1e7 are Premiere ticks (254,016,000,000 ticks/sec); smaller values are already seconds
  return num > 10_000_000 ? num / PREMIERE_TICKS_PER_SECOND : num;
}

function parseFrameRect(rectStr: string | null): { width: number; height: number } {
  if (!rectStr) return { width: 1920, height: 1080 };
  const parts = rectStr.split(',').map((s) => Number(s.trim()));
  if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
    const w = Math.abs(parts[2] - parts[0]);
    const h = Math.abs(parts[3] - parts[1]);
    if (w >= 16 && h >= 16) return { width: w, height: h };
  }
  return { width: 1920, height: 1080 };
}

export function inspectPremiereXml(xml: string): ProjectInspectionReport {
  const comps: InspectedComp[] = [];
  const solidsMap = new Map<string, InspectedSolid>();
  const linkedFilesMap = new Map<string, InspectedLinkedFile>();
  const effectsMap = new Map<string, InspectedEffect>();
  const fontSet = new Set<string>();
  const pluginCounts = new Map<string, number>();

  // 1. Extract Sequences (mapped as Comps in the unified inspector)
  const seqRegex = /<Sequence\b[^>]*ObjectID="([^"]+)"[^>]*>([\s\S]*?)<\/Sequence>/gi;
  let seqMatch: RegExpExecArray | null;
  while ((seqMatch = seqRegex.exec(xml)) !== null) {
    const seqId = seqMatch[1];
    const body = seqMatch[2];
    const name = decodeXmlEntities(extractTagValue(body, 'Name') ?? `Sequence ${comps.length + 1}`);
    const { width, height } = parseFrameRect(extractTagValue(body, 'FrameRect'));

    const timebaseRaw = Number(extractTagValue(body, 'Timebase') ?? '');
    let fps = 24;
    if (Number.isFinite(timebaseRaw) && timebaseRaw > 0) {
      fps =
        timebaseRaw > 1000
          ? PREMIERE_TICKS_PER_SECOND / timebaseRaw
          : timebaseRaw;
      if (fps < 1 || fps > 240) fps = 24;
    }

    let duration = parsePremiereTicks(extractTagValue(body, 'Duration')) ?? 0;

    // Extract inline track items if embedded inside sequence
    const layers: InspectedLayer[] = [];
    const trackItemRegex = /<(VideoClipTrackItem|AudioClipTrackItem|TrackItem)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let tiMatch: RegExpExecArray | null;
    while ((tiMatch = trackItemRegex.exec(body)) !== null) {
      const tag = tiMatch[1];
      const itemBody = tiMatch[2];
      const itemName = decodeXmlEntities(
        extractTagValue(itemBody, 'Name') ?? `Clip ${layers.length + 1}`
      );
      const startSec = parsePremiereTicks(extractTagValue(itemBody, 'Start')) ?? 0;
      const endSec = parsePremiereTicks(extractTagValue(itemBody, 'End')) ?? Math.max(startSec + 5, duration || 10);
      if (endSec > duration) duration = endSec;
      layers.push({
        index: layers.length + 1,
        name: itemName,
        kind: tag.startsWith('Audio') ? 'audio' : 'video',
        inPoint: startSec,
        outPoint: endSec,
        enabled: true,
      });
    }

    comps.push({
      id: `seq-${seqId}`,
      name,
      width,
      height,
      pixelAspect: 1.0,
      fps,
      duration: duration > 0 ? duration : 30,
      layers,
    });
  }

  // If track items live at top-level (standard Premiere ObjectRef layout), attach them to the first sequence
  if (comps.length > 0 && comps.every((c) => c.layers.length === 0)) {
    const primary = comps[0];
    const topTrackRegex = /<(VideoClipTrackItem|AudioClipTrackItem)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let match: RegExpExecArray | null;
    while ((match = topTrackRegex.exec(xml)) !== null && primary.layers.length < 100) {
      const tag = match[1];
      const body = match[2];
      const name = decodeXmlEntities(extractTagValue(body, 'Name') ?? `${tag.startsWith('Audio') ? 'Audio' : 'Video'} Track ${primary.layers.length + 1}`);
      const startSec = parsePremiereTicks(extractTagValue(body, 'Start')) ?? 0;
      const endSec = parsePremiereTicks(extractTagValue(body, 'End')) ?? primary.duration;
      if (endSec > primary.duration) primary.duration = endSec;
      primary.layers.push({
        index: primary.layers.length + 1,
        name,
        kind: tag.startsWith('Audio') ? 'audio' : 'video',
        inPoint: startSec,
        outPoint: endSec,
        enabled: true,
      });
    }
  }

  // 2. Extract Linked Media files from <Media> / <ActualMediaFilePath> / <FilePath>
  const pathRegex = /<(?:ActualMediaFilePath|FilePath)\b[^>]*>([^<]+)<\/(?:ActualMediaFilePath|FilePath)>/gi;
  let pathMatch: RegExpExecArray | null;
  while ((pathMatch = pathRegex.exec(xml)) !== null) {
    const fullPath = decodeXmlEntities(pathMatch[1].trim());
    if (!fullPath || fullPath.length < 3) continue;
    const normalized = fullPath.replace(/\\/g, '/');
    const baseName = normalized.split('/').pop() ?? fullPath;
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
  }

  // 3. Extract Color Mattes / Solids
  const matteRegex = /<Name\b[^>]*>([^<]*Color\s*Matte[^<]*)<\/Name>/gi;
  let matteMatch: RegExpExecArray | null;
  while ((matteMatch = matteRegex.exec(xml)) !== null) {
    const name = decodeXmlEntities(matteMatch[1].trim());
    if (name && !solidsMap.has(name.toLowerCase())) {
      solidsMap.set(name.toLowerCase(), { name });
    }
  }

  // 4. Extract Effects / Filters
  const filterRegex = /<(?:VideoFilterComponent|AudioFilterComponent|Filter)\b[^>]*>([\s\S]*?)<\/(?:VideoFilterComponent|AudioFilterComponent|Filter)>/gi;
  let filterMatch: RegExpExecArray | null;
  while ((filterMatch = filterRegex.exec(xml)) !== null) {
    const body = filterMatch[1];
    const displayName = decodeXmlEntities(
      extractTagValue(body, 'DisplayName') ?? extractTagValue(body, 'MatchName') ?? ''
    );
    const matchName = decodeXmlEntities(extractTagValue(body, 'MatchName') ?? displayName);
    if (!displayName) continue;

    const detectedPlugins = scanPluginsInText(`${displayName} ${matchName}`);
    const pluginFamily = detectedPlugins[0];
    const isThirdParty = Boolean(pluginFamily) || (!matchName.startsWith('AE.ADBE') && !matchName.startsWith('PR.ADBE') && !matchName.startsWith('ADBE'));

    const key = displayName.toLowerCase();
    const existing = effectsMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      effectsMap.set(key, {
        name: displayName,
        matchName: matchName || undefined,
        count: 1,
        isThirdParty,
        pluginFamily,
      });
    }

    if (pluginFamily) {
      pluginCounts.set(pluginFamily, (pluginCounts.get(pluginFamily) ?? 0) + 1);
    }
  }

  // 5. Extract Fonts
  const fontTagRegex = /<(?:FontName|FontFamily)\b[^>]*>([^<]+)<\/(?:FontName|FontFamily)>/gi;
  let fontMatch: RegExpExecArray | null;
  while ((fontMatch = fontTagRegex.exec(xml)) !== null) {
    const name = decodeXmlEntities(fontMatch[1].trim());
    if (name.length >= 2) fontSet.add(name);
  }

  // 6. Merge global plugin scan
  for (const pluginName of scanPluginsInText(xml)) {
    if (!pluginCounts.has(pluginName)) {
      pluginCounts.set(pluginName, 1);
    }
  }

  const plugins: InspectedPlugin[] = Array.from(pluginCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({
      name,
      count,
      note: `Third-party plugin "${name}" must be installed in target Premiere Pro.`,
    }));

  const effects = Array.from(effectsMap.values()).sort((a, b) => b.count - a.count);
  const fonts: InspectedFont[] = Array.from(fontSet)
    .sort()
    .map((name) => ({ name, family: name.split('-')[0] }));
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
    expressions: [],
    totalLayers,
    totalEffectsInstances,
    hasModernJsExpressions: false,
    modernJsSnippets: [],
  };
}
