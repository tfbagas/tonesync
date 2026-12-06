import JSZip from 'jszip';
import {
  type AdobeVersionId,
  type OutputNamingPattern,
  type SupportedFileKind,
  convertProjectBuffer,
} from './converters/index.ts';

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function deduplicateZipName(
  folder: string,
  fileName: string,
  usedNames: Map<string, number>
): string {
  let finalName = fileName;
  const key = `${folder}/${finalName}`.toLowerCase();
  const count = usedNames.get(key) ?? 0;
  if (count > 0) {
    const dotIdx = finalName.lastIndexOf('.');
    const stem = dotIdx > 0 ? finalName.slice(0, dotIdx) : finalName;
    const ext = dotIdx > 0 ? finalName.slice(dotIdx) : '';
    finalName = `${stem}_${count + 1}${ext}`;
  }
  usedNames.set(key, count + 1);
  return folder ? `${folder}/${finalName}` : finalName;
}

export async function buildBatchZip(
  entries: Array<{ fileName: string; blob: Blob }>
): Promise<Blob> {
  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const entry of entries) {
    const path = deduplicateZipName('', entry.fileName, usedNames);
    zip.file(path, entry.blob);
  }

  return zip.generateAsync({ type: 'blob' });
}

export interface MultiVersionPackInput {
  fileName: string;
  kind: Extract<SupportedFileKind, 'aep' | 'ffx'>;
  buffer: ArrayBuffer;
  detectedPlugins: string[];
}

export const MULTI_VERSION_TIERS: ReadonlyArray<{
  folder: string;
  targetVersionId: AdobeVersionId;
  description: string;
}> = [
  {
    folder: '01_AE_2024_2026',
    targetVersionId: '2024',
    description: 'Patched to AE 2024 (v24.0). Opens cleanly in AE 2024, 2025, and 2026.',
  },
  {
    folder: '02_AE_2020_2023',
    targetVersionId: '2020',
    description: 'Patched to AE 2020 (v17.0). Opens cleanly in AE 2020, 2021, 2022, and 2023.',
  },
  {
    folder: '03_AE_CC2014_Legacy',
    targetVersionId: '2014',
    description: 'Patched to AE CC 2014 (v13.0). Maximum legacy compatibility (CC 2014-CC 2019).',
  },
];

export async function buildMultiVersionPackZip(
  items: MultiVersionPackInput[],
  options: {
    namingPattern?: OutputNamingPattern;
    stripXmpHistory?: boolean;
  } = {}
): Promise<Blob> {
  if (items.length === 0) {
    throw new Error('Add at least one .aep or .ffx file to build a Multi-Version Pack.');
  }

  const zip = new JSZip();
  const usedNames = new Map<string, number>();
  const allPlugins = new Set<string>();

  for (const item of items) {
    for (const plugin of item.detectedPlugins) {
      allPlugins.add(plugin);
    }

    for (const tier of MULTI_VERSION_TIERS) {
      const converted = await convertProjectBuffer(
        item.fileName,
        item.kind,
        item.buffer,
        tier.targetVersionId,
        {
          namingPattern: options.namingPattern ?? 'append-tag',
          stripXmpHistory: options.stripXmpHistory,
        }
      );
      const entryPath = deduplicateZipName(
        tier.folder,
        converted.outputFileName,
        usedNames
      );
      zip.file(entryPath, converted.blob);
    }
  }

  const readmeLines = [
    '============================================================',
    '  ToneSync Multi-Version Compatibility Pack',
    '  Powered by ToneSync (ToneBench Studio)',
    '============================================================',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Included Files (${items.length}):`,
    ...items.map(
      (item) =>
        `  - ${item.fileName} (${item.kind.toUpperCase()})${
          item.detectedPlugins.length > 0
            ? ` [Plugins: ${item.detectedPlugins.join(', ')}]`
            : ''
        }`
    ),
    '',
    'Folder Guide:',
    ...MULTI_VERSION_TIERS.map((t) => `  - ${t.folder}/\n      ${t.description}`),
    '',
    `Detected Third-Party Plugins: ${
      allPlugins.size > 0 ? Array.from(allPlugins).join(', ') : 'None detected'
    }`,
    '',
    'Compatibility Notes:',
    '  1. Pick the folder matching your After Effects installation.',
    '  2. Projects saved in AE 2023+ using independent Track Mattes may require',
    '     manual Track Matte layer re-linking when opened in AE 2022 or older.',
    '  3. Modern ES6 expressions (const/let/arrow functions) require AE CC 2019+',
    '     and may need conversion to Legacy ExtendScript (var/function) for CC 2014–2018.',
    '',
    'Processed 100% locally in your browser with ToneSync.',
    'https://tonebenchstudio.pages.dev',
    '',
  ];

  zip.file('README_Compatibility.txt', readmeLines.join('\n'));
  return zip.generateAsync({ type: 'blob' });
}
