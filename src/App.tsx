import { useCallback, useEffect, useRef, useState } from 'react';
import { Link2, X } from 'lucide-react';
import {
  type AdobeVersionId,
  convertProjectBuffer,
  createSampleTestFiles,
  getVersionEntry,
  inspectProjectFile,
} from './lib/converters/index.ts';
import {
  buildBatchZip,
  buildMultiVersionPackZip,
  triggerBlobDownload,
} from './lib/download.ts';
import {
  type DeepLinkTarget,
  parseTargetQueryParam,
  resolveDeepLinkForKind,
} from './lib/urlTarget.ts';
import { resolveInitialTargetVersion, useSettings } from './hooks/useSettings.ts';
import { PlanetaryHorizon } from './components/PlanetaryHorizon.tsx';
import { Header } from './components/Header.tsx';
import { type QueueItem, StudioDropzone } from './components/StudioDropzone.tsx';
import { VersionPickerModal } from './components/VersionPickerModal.tsx';
import { type InspectorTab, ProjectInspectorModal } from './components/ProjectInspectorModal.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { AboutModal } from './components/AboutModal.tsx';
import { StudioFooter } from './components/StudioFooter.tsx';
import { Button } from './components/ui/Button.tsx';
import { type CapabilityAction, ValueAnchorStrip } from './components/ValueAnchorStrip.tsx';
import { PostDownloadBanner } from './components/PostDownloadBanner.tsx';
import {
  dismissSupportForSession,
  isSupportDismissedForSession,
  shouldShowSupportBanner,
} from './config/support.ts';

export default function App() {
  const { settings, updateSettings, resetSettings } = useSettings();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [isPackingMulti, setIsPackingMulti] = useState(false);
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);
  const [busyCapability, setBusyCapability] = useState<CapabilityAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [versionPickerItemId, setVersionPickerItemId] = useState<string | null>(null);
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [previewInitialTab, setPreviewInitialTab] = useState<InspectorTab>('all');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutModalTab, setAboutModalTab] = useState<'overview' | 'matrix' | null>(null);
  const [postDownloadFileName, setPostDownloadFileName] = useState<string | null>(null);
  const [deepLinkTarget, setDeepLinkTarget] = useState<DeepLinkTarget | null>(() =>
    typeof window !== 'undefined' ? parseTargetQueryParam(window.location.search) : null
  );
  const conversionCountRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notifyPostDownloadSupport = useCallback((downloadedName: string) => {
    conversionCountRef.current += 1;
    if (shouldShowSupportBanner(conversionCountRef.current, isSupportDismissedForSession())) {
      setPostDownloadFileName(downloadedName);
    }
  }, []);

  const packageAndDownloadZip = useCallback(
    async (items: QueueItem[]) => {
      const convertible = items.filter((q) => q.info !== null && q.buffer !== null);
      if (convertible.length === 0) return;

      setIsZipping(true);
      setNotice(null);

      const zipEntries: Array<{ fileName: string; blob: Blob }> = [];
      const updates = new Map<string, Partial<QueueItem>>();

      for (const item of convertible) {
        try {
          const result = await convertProjectBuffer(
            item.file.name,
            item.info!.kind,
            item.buffer!,
            item.targetVersionId,
            {
              namingPattern: settings.namingPattern,
              stripXmpHistory: item.stripXmpHistory,
            }
          );
          zipEntries.push({ fileName: result.outputFileName, blob: result.blob });
          updates.set(item.id, {
            status: 'done',
            lastOutputName: result.outputFileName,
            lastSavedXmpBytes: result.xmpBytesSaved,
            patchedDebug: result.updatedDebug,
            patchedPrSnippet: result.updatedPrSnippet,
            error: undefined,
          });
        } catch (err) {
          updates.set(item.id, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Conversion failed.',
          });
        }
      }

      setQueue((prev) =>
        prev.map((item) => {
          const patch = updates.get(item.id);
          return patch ? { ...item, ...patch } : item;
        })
      );

      try {
        if (zipEntries.length > 0) {
          const zipBlob = await buildBatchZip(zipEntries);
          const timestamp = new Date().toISOString().slice(0, 10);
          const zipName = `ToneSync_Batch_${timestamp}.zip`;
          triggerBlobDownload(zipBlob, zipName);
          setNotice(
            `Converted and packaged ${zipEntries.length} file${zipEntries.length === 1 ? '' : 's'} into ${zipName}.`
          );
          notifyPostDownloadSupport(zipName);
        }
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Failed to package ZIP archive.');
      } finally {
        setIsZipping(false);
      }
    },
    [notifyPostDownloadSupport, settings.namingPattern]
  );

  const exportMultiVersionPack = useCallback(
    async (items: QueueItem[]) => {
      const aeItems = items.filter(
        (q) => q.info !== null && q.buffer !== null && (q.info.kind === 'aep' || q.info.kind === 'ffx')
      );
      if (aeItems.length === 0) return;

      setIsPackingMulti(true);
      setNotice(null);

      try {
        const zipBlob = await buildMultiVersionPackZip(
          aeItems.map((item) => ({
            fileName: item.file.name,
            kind: item.info!.kind as 'aep' | 'ffx',
            buffer: item.buffer!,
            detectedPlugins: item.info!.detectedPlugins,
          })),
          {
            namingPattern: settings.namingPattern,
            stripXmpHistory: aeItems.some((item) => item.stripXmpHistory),
          }
        );

        const packName =
          aeItems.length === 1
            ? `${aeItems[0].file.name.replace(/\.[^.]+$/, '')}_MultiVersion_Pack.zip`
            : 'ToneSync_MultiVersion_Pack.zip';
        triggerBlobDownload(zipBlob, packName);
        setNotice(
          `Built ${packName} with 3 compatibility folders (2024 to 2026, 2020 to 2023, CC 2014) plus README_Compatibility.txt.`
        );
        notifyPostDownloadSupport(packName);
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Failed to create Multi-Version Pack.');
      } finally {
        setIsPackingMulti(false);
      }
    },
    [notifyPostDownloadSupport, settings.namingPattern]
  );

  const convertAndDownloadItem = useCallback(
    async (target: QueueItem) => {
      if (!target.info || !target.buffer) return;

      setQueue((prev) =>
        prev.map((q) => (q.id === target.id ? { ...q, status: 'converting', error: undefined } : q))
      );

      try {
        const result = await convertProjectBuffer(
          target.file.name,
          target.info.kind,
          target.buffer,
          target.targetVersionId,
          {
            namingPattern: settings.namingPattern,
            stripXmpHistory: target.stripXmpHistory,
          }
        );

        triggerBlobDownload(result.blob, result.outputFileName);
        notifyPostDownloadSupport(result.outputFileName);

        setQueue((prev) =>
          prev.map((q) =>
            q.id === target.id
              ? {
                  ...q,
                  status: 'done',
                  lastOutputName: result.outputFileName,
                  lastSavedXmpBytes: result.xmpBytesSaved,
                  patchedDebug: result.updatedDebug,
                  patchedPrSnippet: result.updatedPrSnippet,
                }
              : q
          )
        );
      } catch (err) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === target.id
              ? {
                  ...q,
                  status: 'error',
                  error: err instanceof Error ? err.message : 'Conversion failed.',
                }
              : q
          )
        );
      }
    },
    [notifyPostDownloadSupport, settings.namingPattern]
  );

  const ingestFiles = useCallback(
    async (files: FileList | File[], options: { skipAutomation?: boolean } = {}) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;
      setNotice(null);

      const parsedItems: QueueItem[] = await Promise.all(
        fileArray.map(async (file) => {
          const id = `${file.name}-${file.size}-${crypto.randomUUID()}`;
          try {
            const buffer = await file.arrayBuffer();
            const info = await inspectProjectFile(file.name, buffer);
            const initialTarget = deepLinkTarget
              ? resolveDeepLinkForKind(deepLinkTarget, info.kind)
              : resolveInitialTargetVersion(info.kind, info.detectedVersionId, settings);
            return {
              id,
              file,
              buffer,
              info,
              targetVersionId: initialTarget,
              stripXmpHistory: info.kind === 'aep' && settings.stripXmpHistoryByDefault,
              status: 'ready' as const,
            };
          } catch (err) {
            return {
              id,
              file,
              buffer: null,
              info: null,
              targetVersionId: '2024' as AdobeVersionId,
              stripXmpHistory: false,
              status: 'error' as const,
              error: err instanceof Error ? err.message : 'Unable to parse file.',
            };
          }
        })
      );

      setQueue((prev) => [...prev, ...parsedItems]);

      if (options.skipAutomation) return;

      const validItems = parsedItems.filter((item) => item.info !== null && item.buffer !== null);
      if (validItems.length === 1 && settings.instantSingleDownload) {
        await convertAndDownloadItem(validItems[0]);
        setNotice(
          `Instant Auto-Download triggered for ${validItems[0].file.name} (${validItems[0].targetVersionId}).`
        );
      } else if (
        settings.autoZipThreshold !== 'manual' &&
        validItems.length >= Number(settings.autoZipThreshold)
      ) {
        await packageAndDownloadZip(validItems);
      }
    },
    [convertAndDownloadItem, deepLinkTarget, packageAndDownloadZip, settings]
  );

  // Global keyboard shortcuts: Ctrl/Cmd+O, Ctrl/Cmd+,, Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (versionPickerItemId) setVersionPickerItemId(null);
        else if (previewItemId) setPreviewItemId(null);
        else if (settingsOpen) setSettingsOpen(false);
        else if (aboutModalTab) setAboutModalTab(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aboutModalTab, previewItemId, settingsOpen, versionPickerItemId]);

  const handleLoadSamples = async () => {
    setIsLoadingSamples(true);
    setNotice(null);
    try {
      const sampleFiles = await createSampleTestFiles();
      await ingestFiles(sampleFiles, { skipAutomation: true });
      setNotice(
        'Loaded 3 synthetic Adobe 2025 samples (MMG.aep, CRT_Halation_Preset_2025.ffx, Commercial_Master_2025.prproj). Select a target version or click Inspect.'
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to generate sample files.');
    } finally {
      setIsLoadingSamples(false);
    }
  };

  const ensureSampleAepInQueue = async (overrides?: {
    targetVersionId?: AdobeVersionId;
    stripXmpHistory?: boolean;
  }): Promise<QueueItem | null> => {
    const existing = queue.find((q) => q.info?.kind === 'aep' && q.buffer !== null);
    if (existing) {
      if (overrides?.targetVersionId !== undefined || overrides?.stripXmpHistory !== undefined) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === existing.id
              ? {
                  ...q,
                  targetVersionId: overrides.targetVersionId ?? q.targetVersionId,
                  stripXmpHistory: overrides.stripXmpHistory ?? q.stripXmpHistory,
                }
              : q
          )
        );
      }
      return {
        ...existing,
        targetVersionId: overrides?.targetVersionId ?? existing.targetVersionId,
        stripXmpHistory: overrides?.stripXmpHistory ?? existing.stripXmpHistory,
      };
    }

    const sampleFiles = await createSampleTestFiles();
    const sampleAep =
      sampleFiles.find((f) => f.name.toLowerCase().endsWith('.aep')) ?? sampleFiles[0];
    const buffer = await sampleAep.arrayBuffer();
    const info = await inspectProjectFile(sampleAep.name, buffer);
    const initialTarget =
      overrides?.targetVersionId ??
      (deepLinkTarget
        ? resolveDeepLinkForKind(deepLinkTarget, info.kind)
        : resolveInitialTargetVersion(info.kind, info.detectedVersionId, settings));

    const item: QueueItem = {
      id: `${sampleAep.name}-${sampleAep.size}-${crypto.randomUUID()}`,
      file: sampleAep,
      buffer,
      info,
      targetVersionId: initialTarget,
      stripXmpHistory: overrides?.stripXmpHistory ?? settings.stripXmpHistoryByDefault,
      status: 'ready',
    };
    setQueue((prev) => [...prev, item]);
    return item;
  };

  const scrollToQueue = () => {
    window.requestAnimationFrame(() => {
      document.getElementById('tonesync-queue')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  };

  const handleTriggerCapability = async (action: CapabilityAction) => {
    setBusyCapability(action);
    setNotice(null);
    try {
      if (action === 'hex-debug') {
        const item = await ensureSampleAepInQueue();
        if (!item) return;
        setPreviewInitialTab('hex');
        setPreviewItemId(item.id);
      } else if (action === 'inspector') {
        const item = await ensureSampleAepInQueue();
        if (!item) return;
        setPreviewInitialTab('all');
        setPreviewItemId(item.id);
      } else if (action === 'xmp-strip') {
        const item = await ensureSampleAepInQueue({ stripXmpHistory: true });
        if (!item) return;
        setNotice(
          `Loaded ${item.file.name} with Strip XMP enabled to trim bloated <xmpMM:History> entries on export.`
        );
        scrollToQueue();
      } else if (action === 'multi-zip') {
        const item = await ensureSampleAepInQueue();
        if (!item) return;
        await exportMultiVersionPack([item]);
      } else if (action === 'extendscript') {
        const item = await ensureSampleAepInQueue({ targetVersionId: '2014' });
        if (!item) return;
        setPreviewInitialTab('expressions');
        setPreviewItemId(item.id);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to launch sample tool.');
    } finally {
      setBusyCapability(null);
    }
  };

  const handleTargetVersionChange = (id: string, versionId: AdobeVersionId) => {
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              targetVersionId: versionId,
              status: item.info ? 'ready' : item.status,
              error: undefined,
            }
          : item
      )
    );
  };

  const handleToggleStripXmp = (id: string) => {
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, stripXmpHistory: !item.stripXmpHistory } : item
      )
    );
  };

  const handleRemove = (id: string) => {
    if (previewItemId === id) setPreviewItemId(null);
    if (versionPickerItemId === id) setVersionPickerItemId(null);
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearQueue = () => {
    setQueue([]);
    setPreviewItemId(null);
    setVersionPickerItemId(null);
    setNotice(null);
  };

  const handleConvertSingle = async (id: string) => {
    const target = queue.find((q) => q.id === id);
    if (!target) return;
    await convertAndDownloadItem(target);
  };

  const handleConvertAllZip = async () => {
    await packageAndDownloadZip(queue);
  };

  const aeValidCount = queue.filter(
    (q) => q.info !== null && q.buffer !== null && (q.info.kind === 'aep' || q.info.kind === 'ffx')
  ).length;
  const prValidCount = queue.filter(
    (q) => q.info !== null && q.buffer !== null && q.info.kind === 'prproj'
  ).length;
  const breadcrumbTarget =
    aeValidCount > 0 && prValidCount === 0
      ? 'After Effects (.aep / .ffx)'
      : prValidCount > 0 && aeValidCount === 0
        ? 'Premiere Pro (.prproj)'
        : 'After Effects & Premiere';

  const previewItem = previewItemId ? queue.find((q) => q.id === previewItemId) ?? null : null;
  const versionPickerItem = versionPickerItemId
    ? queue.find((q) => q.id === versionPickerItemId) ?? null
    : null;

  return (
    <div className="relative flex min-h-screen flex-col bg-[#020305] text-[#F4F7FB] font-sans">
      {/* Pitch-Black Space Starfield + Curved Planetary Horizon Arc */}
      <PlanetaryHorizon dimmed={queue.length > 0} />

      <Header
        breadcrumbTarget={breadcrumbTarget}
        onOpenGuide={() => setAboutModalTab('matrix')}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => setAboutModalTab('overview')}
      />

      <main className="relative z-10 mx-auto w-full max-w-[1040px] flex-1 space-y-5 px-6 pt-6 pb-8 sm:pt-8">
        {/* Deep-Link Target Badge (?target=...) */}
        {deepLinkTarget && (
          <div className="instrument-surface mx-auto flex w-full max-w-[820px] items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs text-[#CBD5E1]">
            <div className="flex items-center gap-2">
              <Link2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#58A6FF]" />
              <span>
                Preset target locked via link:{' '}
                <strong className="font-tech-compact text-[#F4F7FB]">{deepLinkTarget.displayLabel}</strong>
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={() => setDeepLinkTarget(null)}
              aria-label="Unlock preset target"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {/* Layered Switzer TONESYNC Display Wordmark + Scaled-Down Overlapping Headline */}
        <section aria-label="ToneSync hero" className="mx-auto max-w-3xl py-1 text-center sm:py-2">
          <h1 className="relative">
            <span className="block select-none bg-gradient-to-b from-white/95 via-white/75 to-white/20 bg-clip-text font-display text-[56px] font-extrabold uppercase leading-[0.86] tracking-[-0.04em] text-transparent sm:text-[78px]">
              TONESYNC
            </span>
            <span className="relative z-10 -mt-3.5 block font-display text-xl font-semibold leading-[1.22] tracking-[-0.02em] text-white drop-shadow-[0_4px_20px_rgba(2,3,5,0.98)] sm:-mt-5 sm:text-[26px]">
              <span className="block">Convert After Effects &amp; Premiere projects</span>
              <span className="block">without version walls.</span>
            </span>
          </h1>

          <p className="ts-stagger-sub font-tech mx-auto mt-2.5 max-w-md text-xs font-normal leading-relaxed text-[#8A8F9E] sm:text-[13px]">
            Downgrade <code className="font-tech-compact text-[12px] font-medium text-[#CBD5E1]">.aep</code>,{' '}
            <code className="font-tech-compact text-[12px] font-medium text-[#CBD5E1]">.ffx</code>, and{' '}
            <code className="font-tech-compact text-[12px] font-medium text-[#CBD5E1]">.prproj</code> files from{' '}
            <span className="font-tech-compact text-[12px] font-medium text-[#CBD5E1]">2026</span> down to{' '}
            <span className="font-tech-compact text-[12px] font-medium text-[#CBD5E1]">CC 2014</span> locally in RAM:
            unlimited file size, zero uploads.
          </p>
        </section>

        {/* Unified Matte-Dark Dropzone + Stacked File Queue Card */}
        <StudioDropzone
          fileInputRef={fileInputRef}
          queue={queue}
          isDragging={isDragging}
          isLoadingSamples={isLoadingSamples}
          isZipping={isZipping}
          isPackingMulti={isPackingMulti}
          onDragChange={setIsDragging}
          onFilesSelected={(files) => void ingestFiles(files)}
          onLoadSamples={() => void handleLoadSamples()}
          onOpenVersionPicker={(id) => setVersionPickerItemId(id)}
          onInspectItem={(id) => {
            setPreviewInitialTab(settings.expandHexDebugByDefault ? 'hex' : 'all');
            setPreviewItemId(id);
          }}
          onConvertItem={(id) => void handleConvertSingle(id)}
          onRemoveItem={handleRemove}
          onConvertAllZip={() => void handleConvertAllZip()}
          onExportMultiVersion={() => void exportMultiVersionPack(queue)}
          onClearQueue={handleClearQueue}
          onOpenGuide={() => setAboutModalTab('matrix')}
        />

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="mx-auto w-full max-w-[820px] rounded-xl border border-white/[0.08] bg-[#141519]/95 px-4 py-2.5 text-xs text-[#CBD5E1]"
          >
            {notice}
          </div>
        )}

        {/* Bottom 2-Column Interactive Deck */}
        <ValueAnchorStrip
          busyAction={busyCapability}
          onTriggerCapability={(action) => void handleTriggerCapability(action)}
        />
      </main>

      <StudioFooter onOpenSettings={() => setSettingsOpen(true)} />

      {/* Target Version Selector Pop Window */}
      {versionPickerItem && versionPickerItem.info && (
        <VersionPickerModal
          fileName={versionPickerItem.file.name}
          kind={versionPickerItem.info.kind}
          detectedVersionId={versionPickerItem.info.detectedVersionId}
          value={versionPickerItem.targetVersionId}
          onApply={(versionId) => {
            handleTargetVersionChange(versionPickerItem.id, versionId);
            setVersionPickerItemId(null);
          }}
          onClose={() => setVersionPickerItemId(null)}
        />
      )}

      {/* Split-Pane Project Inspector Modal */}
      {previewItem && previewItem.info && (
        <ProjectInspectorModal
          fileName={previewItem.file.name}
          info={previewItem.info}
          targetVersionId={previewItem.targetVersionId}
          targetVersionLabel={
            getVersionEntry(previewItem.info.kind, previewItem.targetVersionId).shortLabel
          }
          stripXmpHistory={previewItem.stripXmpHistory}
          patchedDebug={previewItem.patchedDebug}
          patchedPrSnippet={previewItem.patchedPrSnippet}
          initialTab={previewInitialTab}
          onToggleStripXmp={() => handleToggleStripXmp(previewItem.id)}
          onConvertNow={() => void handleConvertSingle(previewItem.id)}
          onClose={() => setPreviewItemId(null)}
        />
      )}

      {/* Persistent Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onUpdate={updateSettings}
          onReset={resetSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* About & Compatibility Matrix Modal */}
      {aboutModalTab && (
        <AboutModal
          initialTab={aboutModalTab}
          onClose={() => setAboutModalTab(null)}
        />
      )}

      {/* Smart Post-Download Reciprocity Card */}
      {postDownloadFileName && (
        <PostDownloadBanner
          fileName={postDownloadFileName}
          onClose={() => setPostDownloadFileName(null)}
          onDismissToday={() => {
            dismissSupportForSession();
            setPostDownloadFileName(null);
          }}
        />
      )}
    </div>
  );
}
