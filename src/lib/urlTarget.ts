import {
  AE_VERSION_MAP,
  type AdobeVersionId,
  PR_VERSION_MAP,
  getAeVersionById,
  getPrVersionById,
} from './converters/index.ts';

export interface DeepLinkTarget {
  rawParam: string;
  versionId: AdobeVersionId;
  appHint: 'ae' | 'pr' | null;
  displayLabel: string;
}

const TOKEN_ALIASES: Record<string, { versionId: AdobeVersionId; appHint: 'ae' | 'pr' | null }> = {
  '2026': { versionId: '2026', appHint: null },
  ae2026: { versionId: '2026', appHint: 'ae' },
  pr2026: { versionId: '2026', appHint: 'pr' },
  '2025': { versionId: '2025', appHint: null },
  ae2025: { versionId: '2025', appHint: 'ae' },
  pr2025: { versionId: '2025', appHint: 'pr' },
  '2024': { versionId: '2024', appHint: null },
  ae2024: { versionId: '2024', appHint: 'ae' },
  pr2024: { versionId: '2024', appHint: 'pr' },
  '2023': { versionId: '2023', appHint: null },
  ae2023: { versionId: '2023', appHint: 'ae' },
  pr2023: { versionId: '2023', appHint: 'pr' },
  '2022': { versionId: '2022', appHint: null },
  ae2022: { versionId: '2022', appHint: 'ae' },
  pr2022: { versionId: '2022', appHint: 'pr' },
  '2021': { versionId: '2021', appHint: null },
  ae2021: { versionId: '2021', appHint: 'ae' },
  pr2021: { versionId: '2021', appHint: 'pr' },
  '2020': { versionId: '2020', appHint: null },
  ae2020: { versionId: '2020', appHint: 'ae' },
  pr2020: { versionId: '2020', appHint: 'pr' },
  '2019': { versionId: '2019', appHint: null },
  cc2019: { versionId: '2019', appHint: null },
  ae2019: { versionId: '2019', appHint: 'ae' },
  aecc2019: { versionId: '2019', appHint: 'ae' },
  pr2019: { versionId: '2019', appHint: 'pr' },
  prcc2019: { versionId: '2019', appHint: 'pr' },
  '2018': { versionId: '2018', appHint: null },
  cc2018: { versionId: '2018', appHint: null },
  ae2018: { versionId: '2018', appHint: 'ae' },
  pr2018: { versionId: '2018', appHint: 'pr' },
  '2017': { versionId: '2017', appHint: null },
  cc2017: { versionId: '2017', appHint: null },
  ae2017: { versionId: '2017', appHint: 'ae' },
  pr2017: { versionId: '2017', appHint: 'pr' },
  '2015.3': { versionId: '2015.3', appHint: 'ae' },
  'cc2015.3': { versionId: '2015.3', appHint: 'ae' },
  '2015_3': { versionId: '2015.3', appHint: 'ae' },
  cc2015_3: { versionId: '2015.3', appHint: 'ae' },
  '2015': { versionId: '2015', appHint: null },
  cc2015: { versionId: '2015', appHint: null },
  ae2015: { versionId: '2015', appHint: 'ae' },
  pr2015: { versionId: '2015', appHint: 'pr' },
  '2014': { versionId: '2014', appHint: null },
  cc2014: { versionId: '2014', appHint: null },
  ae2014: { versionId: '2014', appHint: 'ae' },
  aecc2014: { versionId: '2014', appHint: 'ae' },
  pr2014: { versionId: '2014', appHint: 'pr' },
  prcc2014: { versionId: '2014', appHint: 'pr' },
};

export function parseTargetQueryParam(search: string): DeepLinkTarget | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('target');
    if (!raw) return null;

    const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '');
    const resolved = TOKEN_ALIASES[normalized];
    if (!resolved) {
      // Also match bare AE/PR version ids directly
      const aeMatch = AE_VERSION_MAP.find((v) => v.id === normalized);
      if (!aeMatch) return null;
      return {
        rawParam: raw,
        versionId: aeMatch.id,
        appHint: null,
        displayLabel: aeMatch.shortLabel,
      };
    }

    const displayLabel =
      resolved.appHint === 'pr'
        ? getPrVersionById(resolved.versionId).shortLabel
        : getAeVersionById(resolved.versionId).shortLabel;

    return {
      rawParam: raw,
      versionId: resolved.versionId,
      appHint: resolved.appHint,
      displayLabel,
    };
  } catch {
    return null;
  }
}

export function resolveDeepLinkForKind(
  deepLink: DeepLinkTarget,
  kind: 'aep' | 'ffx' | 'prproj'
): AdobeVersionId {
  if (kind === 'prproj') {
    return PR_VERSION_MAP.find((p) => p.id === deepLink.versionId)?.id ?? '2015';
  }
  return deepLink.versionId;
}
