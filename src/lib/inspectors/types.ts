export type LayerKind =
  | 'text'
  | 'solid'
  | 'video'
  | 'audio'
  | 'shape'
  | 'adjustment'
  | 'null'
  | 'comp'
  | 'other';

export interface InspectedLayer {
  index: number;
  name: string;
  kind: LayerKind;
  inPoint: number;
  outPoint: number;
  enabled: boolean;
}

export interface InspectedComp {
  id: string;
  name: string;
  width: number;
  height: number;
  pixelAspect: number;
  fps: number;
  duration: number;
  layers: InspectedLayer[];
}

export interface InspectedLinkedFile {
  name: string;
  extension: string;
  path: string;
  mediaType: 'video' | 'audio' | 'image' | 'other';
  status: 'linked' | 'missing-path';
}

export interface InspectedSolid {
  name: string;
  width?: number;
  height?: number;
  color?: string;
}

export interface InspectedEffect {
  name: string;
  matchName?: string;
  count: number;
  isThirdParty: boolean;
  pluginFamily?: string;
}

export interface InspectedFont {
  name: string;
  family?: string;
  style?: string;
}

export interface InspectedPlugin {
  name: string;
  count: number;
  note: string;
}

export interface InspectedExpression {
  id: string;
  compName?: string;
  layerName?: string;
  propertyName?: string;
  code: string;
  isEs6: boolean;
}

export interface ProjectInspectionReport {
  comps: InspectedComp[];
  solids: InspectedSolid[];
  linkedFiles: InspectedLinkedFile[];
  effects: InspectedEffect[];
  fonts: InspectedFont[];
  plugins: InspectedPlugin[];
  expressions: InspectedExpression[];
  totalLayers: number;
  totalEffectsInstances: number;
  hasModernJsExpressions: boolean;
  modernJsSnippets: string[];
}

const ES6_SYNTAX_REGEX = /\b(?:const|let)\s+[A-Za-z_$][\w$]*|=>|`/;

export function isEs6Expression(code: string): boolean {
  return ES6_SYNTAX_REGEX.test(code);
}

/**
 * Converts common ES6 expression patterns (`const`/`let`, simple arrow functions)
 * into ES3 ExtendScript compatible with AE CC 2014–CC 2018.
 */
export function convertEs6ToExtendScript(code: string): string {
  let out = code;

  // 1. Replace `const` / `let` declarations with `var`
  out = out.replace(/\b(?:const|let)\b(?=\s+[A-Za-z_$[{\n])/g, 'var');

  // 2. Convert block arrow functions: `(a, b) => { ... }` or `x => { ... }` -> `function(a, b) { ... }`
  out = out.replace(
    /\(([^()]*)\)\s*=>\s*\{/g,
    (_m, params: string) => `function(${params.trim()}) {`
  );
  out = out.replace(
    /\b([A-Za-z_$][\w$]*)\s*=>\s*\{/g,
    (_m, param: string) => `function(${param}) {`
  );

  // 3. Convert concise single-line arrow functions: `(x) => expr` or `x => expr`
  out = out.replace(
    /\(([^()]*)\)\s*=>\s*([^;\n{}]+)(;?)/g,
    (_m, params: string, body: string, semi: string) =>
      `function(${params.trim()}) { return ${body.trim()}; }${semi ? '' : ''}`
  );
  out = out.replace(
    /\b([A-Za-z_$][\w$]*)\s*=>\s*([^;\n{}]+)(;?)/g,
    (_m, param: string, body: string) =>
      `function(${param}) { return ${body.trim()}; }`
  );

  return out;
}

export function formatHandoffNotes(options: {
  fileName: string;
  targetVersionLabel: string;
  report: ProjectInspectionReport;
}): string {
  const { fileName, targetVersionLabel, report } = options;
  const primary = report.comps[0];
  const compSummary = primary
    ? `${report.comps.length} (${primary.width}×${primary.height}, ${Number(primary.fps.toFixed(2))} fps, ${formatTimecode(primary.duration, primary.fps)})`
    : `${report.comps.length} (Preset / No Comp)`;
  const pluginsList =
    report.plugins.length > 0 ? report.plugins.map((p) => p.name).join(', ') : 'None';
  const fontsList =
    report.fonts.length > 0 ? report.fonts.map((f) => f.name).join(', ') : 'None';

  return [
    `📦 Project: ${fileName} (Target: ${targetVersionLabel})`,
    `🎬 Comps: ${compSummary}`,
    `🔌 Required Plugins: ${pluginsList}`,
    `🔤 Fonts: ${fontsList}`,
    `📁 Linked Media: ${report.linkedFiles.length} files`,
    `⚡ Converted locally with ToneSync (ToneBench Studio)`,
  ].join('\n');
}

/**
 * Formats seconds into Adobe-style SMPTE timecode: `H:MM:SS:FF` (e.g., `0:00:52:02`).
 */
export function formatTimecode(seconds: number, fps = 24): string {
  const safeSec = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const safeFps = fps > 0 && Number.isFinite(fps) ? fps : 24;
  const totalFrames = Math.round(safeSec * safeFps);
  const roundedFps = Math.max(1, Math.round(safeFps));

  const frames = totalFrames % roundedFps;
  const totalWholeSeconds = Math.floor(totalFrames / roundedFps);
  const secs = totalWholeSeconds % 60;
  const mins = Math.floor(totalWholeSeconds / 60) % 60;
  const hours = Math.floor(totalWholeSeconds / 3600);

  return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

/**
 * Formats seconds into compact ruler ticks `M:SS:FF` or `H:MM:SS`.
 */
export function formatRulerTime(seconds: number): string {
  const safeSec = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalWholeSeconds = Math.floor(safeSec);
  const secs = totalWholeSeconds % 60;
  const mins = Math.floor(totalWholeSeconds / 60) % 60;
  const hours = Math.floor(totalWholeSeconds / 3600);
  return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function inferMediaTypeFromExt(ext: string): 'video' | 'audio' | 'image' | 'other' {
  const lower = ext.toLowerCase().replace(/^\./, '');
  if (['mp4', 'mov', 'mkv', 'avi', 'mxf', 'r3d', 'braw', 'webm', 'mpg', 'mpeg', 'm4v', 'wmv'].includes(lower)) {
    return 'video';
  }
  if (['wav', 'mp3', 'aif', 'aiff', 'aac', 'm4a', 'flac', 'ogg'].includes(lower)) {
    return 'audio';
  }
  if (['png', 'jpg', 'jpeg', 'tif', 'tiff', 'psd', 'ai', 'exr', 'dpx', 'svg', 'webp', 'gif', 'bmp'].includes(lower)) {
    return 'image';
  }
  return 'other';
}
