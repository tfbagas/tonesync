import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Link2, X } from 'lucide-react';
import {
  type AdobeVersionId,
  convertProjectBuffer,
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
import { type HorizonMode, PlanetaryHorizon } from './components/PlanetaryHorizon.tsx';
import { Header } from './components/Header.tsx';
import {
  type BatchProgress,
  type QueueItem,
  StudioDropzone,
} from './components/StudioDropzone.tsx';
import { VersionPickerModal } from './components/VersionPickerModal.tsx';
import { type InspectorTab, ProjectInspectorModal } from './components/ProjectInspectorModal.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { AboutModal } from './components/AboutModal.tsx';
import { StudioFooter } from './components/StudioFooter.tsx';
import { Button } from './components/ui/Button.tsx';
import { ValueAnchorStrip } from './components/ValueAnchorStrip.tsx';
import { PostDownloadBanner } from './components/PostDownloadBanner.tsx';
import {
  dismissSupportForSession,
  isSupportDismissedForSession,
  shouldShowSupportBanner,
} from './config/support.ts';

interface AppNotice {
  tone: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export default function App() {
  const { settings, updateSettings, resetSettings } = useSettings();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [batchProgress, setBatchProgress] = useState<BatchProgress | null>(null);
  const [isPackingMulti, setIsPackingMulti] = useState(false);
  const [notice, setNotice] = useState<AppNotice | null>(null);
  const [dropSettleKey, setDropSettleKey] = useState(0);
  const [versionPickerItemId, setVersionPickerItemId] = useState<string | null>(null);
  const [batchPickerEcosystem, setBatchPickerEcosystem] = useState<'ae' | 'prproj' | null>(null);
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [previewInitialTab, setPreviewInitialTab] = useState<InspectorTab>('overview');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutModalTab, setAboutModalTab] = useState<'overview' | 'matrix' | null>(null);
  const [postDownloadFileName, setPostDownloadFileName] = useState<string | null>(null);
  const [deepLinkTarget, setDeepLinkTarget] = useState<DeepLinkTarget | null>(() =>
    typeof window !== 'undefined' ? parseTargetQueryParam(window.location.search) : null
  );

  const conversionCountRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const busyIdsRef = useRef<Set<string>>(new Set());
  const batchBusyRef = useRef(false);

  const notifyPostDownloadSupport = useCallback((downloadedName: string) => {
    conversionCountRef.current += 1;
    if (shouldShowSupportBanner(conversionCountRef.current, isSupportDismissedForSession())) {
      setPostDownloadFileName(downloadedName);
    }
  }, []);

  const packageAndDownloadZip = useCallback(
    async (items: QueueItem[]) => {
      if (batchBusyRef.current) return;
      const convertible = items.filter(
        (q) =>
          q.info !== null &&
          q.buffer !== null &&
          q.status !== 'analyzing' &&
          !busyIdsRef.current.has(q.id)
      );
      if (convertible.length === 0) return;

      batchBusyRef.current = true;
      setIsZipping(true);
      setNotice(null);

      const zipEntries: Array<{ fileName: string; blob: Blob }> = [];
      let failedCount = 0;

      try {
        for (let i = 0; i < convertible.length; i++) {
          const item = convertible[i];
          busyIdsRef.current.add(item.id);
          setBatchProgress({
            completed: i,
            total: convertible.length,
            phase: 'converting',
            currentFileName: item.file.name,
          });
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: 'converting', error: undefined } : q))
          );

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
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: 'done',
                      lastOutputName: result.outputFileName,
                      lastSavedXmpBytes: result.xmpBytesSaved,
                      patchedDebug: result.updatedDebug,
                      patchedPrSnippet: result.updatedPrSnippet,
                      error: undefined,
                    }
                  : q
              )
            );
          } catch (err) {
            failedCount += 1;
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: 'error',
                      error: err instanceof Error ? err.message : 'Conversion failed.',
                    }
                  : q
              )
            );
          } finally {
            busyIdsRef.current.delete(item.id);
          }
        }

        if (zipEntries.length > 0) {
          setBatchProgress({
            completed: convertible.length,
            total: convertible.length,
            phase: 'packaging',
          });
          const zipBlob = await buildBatchZip(zipEntries);
          const timestamp = new Date().toISOString().slice(0, 10);
          const zipName = `ToneSync_Batch_${timestamp}.zip`;
          triggerBlobDownload(zipBlob, zipName);
          if (failedCount > 0) {
            setNotice({
              tone: 'warning',
              message: `Packaged ${zipEntries.length} of ${convertible.length} files into ${zipName}. ${failedCount} file${failedCount === 1 ? '' : 's'} failed — review details in the queue.`,
            });
          } else {
            setNotice({
              tone: 'success',
              message: `Converted and packaged ${zipEntries.length} file${zipEntries.length === 1 ? '' : 's'} into ${zipName}.`,
            });
          }
          notifyPostDownloadSupport(zipName);
        } else {
          setNotice({
            tone: 'error',
            message: `Conversion failed for all ${convertible.length} files. Review the error messages in the queue below.`,
          });
        }
      } catch (err) {
        setNotice({
          tone: 'error',
          message: err instanceof Error ? err.message : 'Failed to package ZIP archive.',
        });
      } finally {
        batchBusyRef.current = false;
        setBatchProgress(null);
        setIsZipping(false);
      }
    },
    [notifyPostDownloadSupport, settings.namingPattern]
  );

  const exportMultiVersionPack = useCallback(
    async (items: QueueItem[]) => {
      if (batchBusyRef.current) return;
      const aeItems = items.filter(
        (q) =>
          q.info !== null &&
          q.buffer !== null &&
          q.status !== 'analyzing' &&
          (q.info.kind === 'aep' || q.info.kind === 'ffx')
      );
      if (aeItems.length === 0) return;

      batchBusyRef.current = true;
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
        setNotice({
          tone: 'success',
          message: `Exported ${packName} (${aeItems.length} AE/FFX file${aeItems.length === 1 ? '' : 's'} across 2024–2026, 2020–2023, and CC 2014 folders + README_Compatibility.txt).`,
        });
        notifyPostDownloadSupport(packName);
      } catch (err) {
        setNotice({
          tone: 'error',
          message: err instanceof Error ? err.message : 'Failed to create Multi-Version Pack.',
        });
      } finally {
        batchBusyRef.current = false;
        setIsPackingMulti(false);
      }
    },
    [notifyPostDownloadSupport, settings.namingPattern]
  );

  const convertAndDownloadItem = useCallback(
    async (target: QueueItem): Promise<boolean> => {
      if (!target.info || !target.buffer) return false;
      if (batchBusyRef.current || busyIdsRef.current.has(target.id)) return false;

      busyIdsRef.current.add(target.id);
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
                  error: undefined,
                }
              : q
          )
        );
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Conversion failed.';
        setQueue((prev) =>
          prev.map((q) =>
            q.id === target.id
              ? {
                  ...q,
                  status: 'error',
                  error: message,
                }
              : q
          )
        );
        setNotice({
          tone: 'error',
          message: `Could not convert ${target.file.name}: ${message}`,
        });
        return false;
      } finally {
        busyIdsRef.current.delete(target.id);
      }
    },
    [notifyPostDownloadSupport, settings.namingPattern]
  );

  const ingestFiles = useCallback(
    async (
      files: FileList | File[],
      options: { skipAutomation?: boolean; isSample?: boolean } = {}
    ) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;
      setNotice(null);
      setDropSettleKey((k) => k + 1);

      // Immediately insert placeholder rows so users get instant analyzing feedback
      const placeholders: QueueItem[] = fileArray.map((file) => ({
        id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
        file,
        buffer: null,
        info: null,
        targetVersionId: '2024',
        stripXmpHistory: false,
        status: 'analyzing',
        isSample: options.isSample,
      }));

      setQueue((prev) => [...prev, ...placeholders]);

      const resolvedItems: QueueItem[] = await Promise.all(
        placeholders.map(async (placeholder) => {
          const { file, id } = placeholder;
          try {
            const buffer = await file.arrayBuffer();
            const info = await inspectProjectFile(file.name, buffer);
            const initialTarget = deepLinkTarget
              ? resolveDeepLinkForKind(deepLinkTarget, info.kind)
              : resolveInitialTargetVersion(info.kind, info.detectedVersionId, settings);
            const readyItem: QueueItem = {
              id,
              file,
              buffer,
              info,
              targetVersionId: initialTarget,
              stripXmpHistory: info.kind === 'aep' && settings.stripXmpHistoryByDefault,
              status: 'ready',
              isSample: options.isSample,
            };
            setQueue((prev) => prev.map((q) => (q.id === id ? readyItem : q)));
            return readyItem;
          } catch (err) {
            const errorItem: QueueItem = {
              id,
              file,
              buffer: null,
              info: null,
              targetVersionId: '2024',
              stripXmpHistory: false,
              status: 'error',
              isSample: options.isSample,
              error: err instanceof Error ? err.message : 'Unable to parse file.',
            };
            setQueue((prev) => prev.map((q) => (q.id === id ? errorItem : q)));
            return errorItem;
          }
        })
      );

      if (options.skipAutomation) return;

      const validItems = resolvedItems.filter((item) => item.info !== null && item.buffer !== null);
      if (validItems.length === 1 && settings.instantSingleDownload) {
        const ok = await convertAndDownloadItem(validItems[0]);
        if (ok) {
          const targetLabel = getVersionEntry(
            validItems[0].info!.kind,
            validItems[0].targetVersionId
          ).shortLabel;
          setNotice({
            tone: 'success',
            message: `Instant auto-download completed for ${validItems[0].file.name} (${targetLabel}).`,
          });
        }
      } else if (
        settings.autoZipThreshold !== 'manual' &&
        validItems.length >= Number(settings.autoZipThreshold)
      ) {
        await packageAndDownloadZip(validItems);
      }
    },
    [convertAndDownloadItem, deepLinkTarget, packageAndDownloadZip, settings]
  );

  const anyModalOpen =
    Boolean(versionPickerItemId) ||
    Boolean(batchPickerEcosystem) ||
    Boolean(previewItemId) ||
    settingsOpen ||
    Boolean(aboutModalTab);

  // Global keyboard shortcuts: Ctrl/Cmd+O (when no modal is open), Ctrl/Cmd+,
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'o' && !anyModalOpen) {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen]);

  const handleTargetVersionChange = (id: string, versionId: AdobeVersionId) => {
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              targetVersionId: versionId,
              status: item.info ? 'ready' : item.status,
              patchedDebug: undefined,
              patchedPrSnippet: undefined,
              error: undefined,
            }
          : item
      )
    );
  };

  const handleBatchTargetVersionChange = (
    ecosystem: 'ae' | 'prproj',
    versionId: AdobeVersionId
  ) => {
    setQueue((prev) =>
      prev.map((item) => {
        if (!item.info || !item.buffer || item.status === 'analyzing' || item.status === 'converting') {
          return item;
        }
        const matches =
          ecosystem === 'prproj'
            ? item.info.kind === 'prproj'
            : item.info.kind === 'aep' || item.info.kind === 'ffx';
        if (!matches) return item;
        return {
          ...item,
          targetVersionId: versionId,
          status: 'ready',
          patchedDebug: undefined,
          patchedPrSnippet: undefined,
          error: undefined,
        };
      })
    );
    const label = getVersionEntry(ecosystem === 'prproj' ? 'prproj' : 'aep', versionId).shortLabel;
    setNotice({
      tone: 'info',
      message: `Updated target version to ${label} for all ${ecosystem === 'prproj' ? 'Premiere Pro' : 'After Effects'} files in the queue.`,
    });
  };

  const handleToggleStripXmp = (id: string) => {
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, stripXmpHistory: !item.stripXmpHistory } : item
      )
    );
  };

  const handleRemove = (id: string) => {
    if (busyIdsRef.current.has(id) || batchBusyRef.current) return;
    if (previewItemId === id) setPreviewItemId(null);
    if (versionPickerItemId === id) setVersionPickerItemId(null);
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearQueue = () => {
    if (batchBusyRef.current || busyIdsRef.current.size > 0) return;
    setQueue([]);
    setPreviewItemId(null);
    setVersionPickerItemId(null);
    setBatchPickerEcosystem(null);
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

  const previewItem = previewItemId ? queue.find((q) => q.id === previewItemId) ?? null : null;
  const versionPickerItem = versionPickerItemId
    ? queue.find((q) => q.id === versionPickerItemId) ?? null
    : null;

  const hasQueue = queue.length > 0;
  const isAnyConverting =
    isZipping || isPackingMulti || queue.some((q) => q.status === 'converting');

  const horizonMode: HorizonMode = isAnyConverting
    ? 'converting'
    : previewItem
      ? 'inspector'
      : isDragging
        ? 'dragging'
        : hasQueue
          ? 'workspace'
          : 'welcome';

  const batchPickerSeed = batchPickerEcosystem
    ? queue.find((q) =>
        batchPickerEcosystem === 'prproj'
          ? q.info?.kind === 'prproj'
          : q.info?.kind === 'aep' || q.info?.kind === 'ffx'
      )
    : null;

  return (
    <div className="relative flex min-h-screen flex-col bg-[#050608] text-[#F4F6FA] font-sans">
      {/* Adaptive Cinematic Space & Planetary Horizon Background */}
      <PlanetaryHorizon mode={horizonMode} />

      <Header
        onOpenGuide={() => setAboutModalTab('matrix')}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => setAboutModalTab('overview')}
      />

      <main
        className={`relative z-10 mx-auto w-full max-w-[1040px] flex-1 px-4 pb-8 transition-[padding] duration-[250ms] ease-[var(--ease-entrance)] sm:px-6 ${
          hasQueue ? 'pt-5 sm:pt-7' : 'pt-6 sm:pt-9'
        }`}
      >
        <div className={hasQueue ? 'space-y-4' : 'space-y-5'}>
          {/* Deep-Link Target Badge (?target=...) */}
          {deepLinkTarget && (
            <div
              className={`ts-surface mx-auto flex w-full items-center justify-between gap-2 rounded-[12px] px-3.5 py-2 text-[12.5px] text-[#A1A8B5] ${
                hasQueue ? 'max-w-[960px]' : 'max-w-[840px]'
              }`}
            >
              <div className="flex items-center gap-2">
                <Link2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#62A8FF]" />
                <span>
                  Preset target locked via link:{' '}
                  <strong className="font-mono text-[#F4F6FA]">{deepLinkTarget.displayLabel}</strong>
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                onClick={() => setDeepLinkTarget(null)}
                aria-label="Unlock preset target"
                className="h-7 w-7"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          {/* Adaptive Hero: Prominent in Welcome State, Smoothly Collapses in Workspace State */}
          <div className="ts-collapse-grid" data-expanded={!hasQueue} aria-hidden={hasQueue}>
            <div className="ts-collapse-inner">
              <section
                aria-label="ToneSync introduction"
                className="mx-auto max-w-[760px] pb-1 text-center"
              >
                <h1 className="ts-hero-enter">
                  <span className="block select-none bg-gradient-to-b from-white via-[#E5EDF8] to-white/25 bg-clip-text font-display text-[clamp(44px,11vw,96px)] font-extrabold uppercase leading-[0.88] tracking-[-0.045em] text-transparent">
                    TONESYNC
                  </span>
                  <span className="mt-2.5 block font-display text-[clamp(20px,3vw,28px)] font-semibold leading-[1.2] tracking-[-0.025em] text-[#F4F6FA] sm:mt-3">
                    Open newer Adobe projects in older versions.
                  </span>
                </h1>

                <p className="ts-stagger-sub mx-auto mt-2.5 max-w-[640px] text-[13.5px] leading-relaxed text-[#A1A8B5] sm:text-[14.5px]">
                  Most online converters upload your client files, cap daily projects, and charge
                  monthly for heavy or batch files. ToneSync patches{' '}
                  <span className="text-[#F4F6FA]">.aep</span>,{' '}
                  <span className="text-[#F4F6FA]">.ffx</span>, and{' '}
                  <span className="text-[#F4F6FA]">.prproj</span> from 2026 down to CC 2014 straight
                  in your browser, free with no artificial limits.
                </p>
              </section>
            </div>
          </div>

          {/* Primary Dropzone / Focused Workspace Surface */}
          <StudioDropzone
            fileInputRef={fileInputRef}
            queue={queue}
            namingPattern={settings.namingPattern}
            showCompatibilityWarnings={settings.showCompatibilityWarnings}
            isDragging={isDragging}
            isZipping={isZipping}
            batchProgress={batchProgress}
            isPackingMulti={isPackingMulti}
            dropSettleKey={dropSettleKey}
            onDragChange={setIsDragging}
            onFilesSelected={(files) => void ingestFiles(files)}
            onOpenVersionPicker={(id) => setVersionPickerItemId(id)}
            onOpenBatchVersionPicker={(ecosystem) => setBatchPickerEcosystem(ecosystem)}
            onInspectItem={(id) => {
              setPreviewInitialTab(settings.expandHexDebugByDefault ? 'hex' : 'overview');
              setPreviewItemId(id);
            }}
            onConvertItem={(id) => void handleConvertSingle(id)}
            onRemoveItem={handleRemove}
            onConvertAllZip={() => void handleConvertAllZip()}
            onExportMultiVersion={() => void exportMultiVersionPack(queue)}
            onClearQueue={handleClearQueue}
            onOpenGuide={() => setAboutModalTab('matrix')}
          />

          {/* Status Notice Banner */}
          {notice && (
            <div
              role={notice.tone === 'error' ? 'alert' : 'status'}
              aria-live="polite"
              className={`ts-toast-enter mx-auto flex w-full items-start justify-between gap-3 rounded-[12px] border px-4 py-3 text-[13px] leading-relaxed ${
                hasQueue ? 'max-w-[960px]' : 'max-w-[840px]'
              } ${
                notice.tone === 'error'
                  ? 'border-[#F87171]/30 bg-[#F87171]/[0.10] text-[#FECACA]'
                  : notice.tone === 'warning'
                    ? 'border-[#F5BC62]/30 bg-[#F5BC62]/[0.09] text-[#FDE68A]'
                    : notice.tone === 'success'
                      ? 'border-[#4ADE9C]/30 bg-[#4ADE9C]/[0.09] text-[#D1FAE5]'
                      : 'border-white/[0.09] bg-[#101216]/95 text-[#A1A8B5]'
              }`}
            >
              <div className="flex min-w-0 items-start gap-2.5">
                {notice.tone === 'error' ? (
                  <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                ) : notice.tone === 'warning' ? (
                  <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#F5BC62]" />
                ) : notice.tone === 'success' ? (
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#4ADE9C]" />
                ) : (
                  <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#62A8FF]" />
                )}
                <span className="break-words">{notice.message}</span>
              </div>

              <Button
                variant="ghost"
                size="sm"
                iconOnly
                onClick={() => setNotice(null)}
                aria-label="Dismiss notice"
                className="h-7 w-7 shrink-0"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          {/* Welcome-Only Capabilities & Compact Creator Strip (Collapses in Workspace State) */}
          <div className="ts-collapse-grid" data-expanded={!hasQueue} aria-hidden={hasQueue}>
            <div className="ts-collapse-inner pt-1">
              <ValueAnchorStrip
                onSelectFiles={() => fileInputRef.current?.click()}
                onOpenGuide={() => setAboutModalTab('matrix')}
              />
            </div>
          </div>
        </div>
      </main>

      <StudioFooter onOpenSettings={() => setSettingsOpen(true)} />

      {/* Single-File Target Version Picker */}
      {versionPickerItem && versionPickerItem.info && (
        <VersionPickerModal
          fileName={versionPickerItem.file.name}
          kind={versionPickerItem.info.kind}
          detectedVersionId={versionPickerItem.info.detectedVersionId}
          value={versionPickerItem.targetVersionId}
          showCompatibilityWarnings={settings.showCompatibilityWarnings}
          onApply={(versionId) => {
            handleTargetVersionChange(versionPickerItem.id, versionId);
            setVersionPickerItemId(null);
          }}
          onClose={() => setVersionPickerItemId(null)}
        />
      )}

      {/* Batch "Set Target for All" Version Picker */}
      {batchPickerEcosystem && batchPickerSeed?.info && (
        <VersionPickerModal
          fileName={
            batchPickerEcosystem === 'prproj'
              ? 'All Premiere Pro files'
              : 'All After Effects files'
          }
          subtitle={`Apply one target release to all ${
            batchPickerEcosystem === 'prproj' ? 'Premiere Pro (.prproj)' : 'After Effects (.aep / .ffx)'
          } files in the queue.`}
          kind={batchPickerEcosystem === 'prproj' ? 'prproj' : 'aep'}
          detectedVersionId={batchPickerSeed.info.detectedVersionId}
          value={batchPickerSeed.targetVersionId}
          showCompatibilityWarnings={settings.showCompatibilityWarnings}
          onApply={(versionId) => {
            handleBatchTargetVersionChange(batchPickerEcosystem, versionId);
            setBatchPickerEcosystem(null);
          }}
          onClose={() => setBatchPickerEcosystem(null)}
        />
      )}

      {/* Flagship Split-Pane / Fullscreen Mobile Project Inspector */}
      {previewItem && previewItem.info && (
        <ProjectInspectorModal
          fileName={previewItem.file.name}
          info={previewItem.info}
          targetVersionId={previewItem.targetVersionId}
          targetVersionLabel={
            getVersionEntry(previewItem.info.kind, previewItem.targetVersionId).shortLabel
          }
          stripXmpHistory={previewItem.stripXmpHistory}
          isConverting={previewItem.status === 'converting' || isZipping}
          patchedDebug={previewItem.patchedDebug}
          patchedPrSnippet={previewItem.patchedPrSnippet}
          initialTab={previewInitialTab}
          onToggleStripXmp={() => handleToggleStripXmp(previewItem.id)}
          onConvertNow={() => void handleConvertSingle(previewItem.id)}
          onClose={() => setPreviewItemId(null)}
        />
      )}

      {/* Settings Modal */}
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

      {/* Unobtrusive Post-Download Support Notification */}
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
