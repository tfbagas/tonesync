interface PluginRule {
  name: string;
  pattern: RegExp;
}

const PLUGIN_RULES: readonly PluginRule[] = [
  { name: 'Sapphire', pattern: /\b(?:Sapphire|S_Blur|S_Glow|S_Shake|S_Flicker|S_Dissolve|S_LensFlare)\b/i },
  { name: 'BCC', pattern: /\b(?:BCC[\s_\d]|Boris\s*FX|BCC\b)/ },
  { name: 'Deep Glow', pattern: /Deep[\s_]?Glow/i },
  { name: 'Optical Flares', pattern: /Optical[\s_]?Flares/i },
  { name: 'Particular', pattern: /\b(?:Trapcode\s*)?Particular\b/i },
  { name: 'Twixtor', pattern: /\bTwixtor\b/i },
  { name: 'RSMB', pattern: /\b(?:RSMB|ReelSmart\s*Motion\s*Blur)\b/i },
  { name: 'Magic Bullet', pattern: /Magic[\s_]?Bullet|\bMB[\s_]?Looks\b/i },
  { name: 'Element', pattern: /(?<![</])\bElement(?:\s*3D|\.aex)?\b(?!\s*[=>/])|VIDEOCOPILOT\s*3DArray/ },
  { name: 'Twitch', pattern: /\bTwitch\b/ },
  { name: 'Universe', pattern: /\b(?:Red\s*Giant\s*)?Universe\b|\buni\.[A-Za-z]/ },
];

const CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB chunks with overlap so strings across chunk boundaries still match
const OVERLAP_BYTES = 64;

export function scanPluginsInText(text: string): string[] {
  const found: string[] = [];
  for (const rule of PLUGIN_RULES) {
    if (rule.pattern.test(text)) {
      found.push(rule.name);
    }
  }
  return found;
}

/**
 * Scans printable ASCII substrings inside a binary ArrayBuffer without loading
 * the entire buffer into a single JS string.
 */
export function scanPluginsInBinary(buffer: ArrayBuffer): string[] {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('latin1');
  const remaining = new Map<string, RegExp>(PLUGIN_RULES.map((r) => [r.name, r.pattern]));
  const found: string[] = [];

  for (let offset = 0; offset < bytes.length && remaining.size > 0; offset += CHUNK_BYTES - OVERLAP_BYTES) {
    const end = Math.min(offset + CHUNK_BYTES, bytes.length);
    const sliceText = decoder.decode(bytes.subarray(offset, end));

    for (const [name, pattern] of remaining) {
      if (pattern.test(sliceText)) {
        found.push(name);
        remaining.delete(name);
      }
    }

    if (end >= bytes.length) break;
  }

  return found;
}
