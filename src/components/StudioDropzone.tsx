import type { RefObject } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Download,
  FileSearch,
  FolderArchive,
  Loader2,
  Lock,
  Plus,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  type AdobeVersionId,
  type HeadHexDebug,
  type OutputNamingPattern,
  type ParsedProjectInfo,
  buildOutputFileName,
  detectFileKind,
  getCompatibilityWarnings,
  getVersionEntry,
  isLargeGenerationJump,
  isLegacyExpressionTarget,
} from '../lib/converters/index.ts';
import { formatFileSize } from '../lib/download.ts';
import { Button } from './ui/Button.tsx';

export interface QueueItem {
  id: string;
  file: File;
  buffer: ArrayBuffer | null;
  info: ParsedProjectInfo | null;
  targetVersionId: AdobeVersionId;
  stripXmpHistory: boolean;
  status: 'analyzing' | 'ready' | 'converting' | 'done' | 'error';
  isSample?: boolean;
  error?: string;
  lastOutputName?: string;
  lastSavedXmpBytes?: number;
  patchedDebug?: HeadHexDebug;
  patchedPrSnippet?: string;
}

export interface BatchProgress {
  completed: number;
  total: number;
  phase: 'converting' | 'packaging';
  currentFileName?: string;
}

interface StudioDropzoneProps {
  fileInputRef: RefObject<HTMLInputElement | null>;
  queue: QueueItem[];
  namingPattern: OutputNamingPattern;
  showCompatibilityWarnings: boolean;
  isDragging: boolean;
  isZipping: boolean;
  batchProgress: BatchProgress | null;
  isPackingMulti: boolean;
  dropSettleKey: number;
  onDragChange: (dragging: boolean) => void;
  onFilesSelected: (files: FileList | File[]) => void;
  onOpenVersionPicker: (id: string) => void;
  onOpenBatchVersionPicker: (ecosystem: 'ae' | 'prproj') => void;
  onInspectItem: (id: string) => void;
  onConvertItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onConvertAllZip: () => void;
  onExportMultiVersion: () => void;
  onClearQueue: () => void;
  onOpenGuide: () => void;
}

const KIND_STYLES: Record<
  'aep' | 'ffx' | 'prproj' | 'unknown',
  { bar: string; text: string; badgeBg: string; label: string }
> = {
  aep: {
    bar: 'bg-[#A78BFA]',
    text: 'text-[#C4B5FD]',
    badgeBg: 'border-[#A78BFA]/25 bg-[#A78BFA]/10',
    label: 'AEP',
  },
  ffx: {
    bar: 'bg-[#67DFF5]',
    text: 'text-[#8EEBFF]',
    badgeBg: 'border-[#67DFF5]/25 bg-[#67DFF5]/10',
    label: 'FFX',
  },
  prproj: {
    bar: 'bg-[#818CF8]',
    text: 'text-[#A5B4FC]',
    badgeBg: 'border-[#818CF8]/25 bg-[#818CF8]/10',
    label: 'PR',
  },
  unknown: {
    bar: 'bg-[#F87171]',
    text: 'text-[#FCA5A5]',
    badgeBg: 'border-[#F87171]/25 bg-[#F87171]/10',
    label: 'ERR',
  },
};

function FileDocBadge({ kind }: { kind: 'aep' | 'ffx' | 'prproj' | 'unknown' }) {
  const style = KIND_STYLES[kind];
  return (
    <span
      aria-hidden="true"
      className={`relative flex h-9 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[7px] border transition-transform duration-200 ease-[var(--ease-entrance)] group-hover/row:-translate-y-0.5 group-hover/row:scale-105 ${style.badgeBg}`}
    >
      <span className={`absolute inset-x-0 bottom-0 h-[3.5px] ${style.bar}`} />
      <span className={`font-mono mb-0.5 text-[9.5px] font-semibold tracking-tight ${style.text}`}>
        {style.label}
      </span>
    </span>
  );
}

function StackedFormatIcons({ active }: { active: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto mb-5 flex h-16 w-36 items-center justify-center"
    >
      {/* Left: After Effects (.aep) */}
      <span
        className={`absolute left-3.5 flex h-12 w-10 flex-col items-center justify-center overflow-hidden rounded-[9px] border border-[#A78BFA]/35 bg-[#151821] shadow-[0_10px_24px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)] transition-transform duration-[260ms] ease-[var(--ease-entrance)] ${
          active
            ? '-translate-x-3 -translate-y-2 -rotate-[18deg] scale-105'
            : '-rotate-[11deg] group-hover/drop:-translate-x-2.5 group-hover/drop:-translate-y-1 group-hover/drop:-rotate-[17deg] group-hover/drop:scale-105'
        }`}
      >
        <span className="font-display text-[13px] font-bold tracking-tight text-[#C4B5FD]">Ae</span>
        <span className="font-mono text-[7.5px] uppercase tracking-wider text-[#A78BFA]/80">aep</span>
        <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#A78BFA]" />
      </span>

      {/* Right: Premiere Pro (.prproj) */}
      <span
        className={`absolute right-3.5 flex h-12 w-10 flex-col items-center justify-center overflow-hidden rounded-[9px] border border-[#818CF8]/35 bg-[#151821] shadow-[0_10px_24px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)] transition-transform duration-[260ms] ease-[var(--ease-entrance)] ${
          active
            ? 'translate-x-3 -translate-y-2 rotate-[18deg] scale-105'
            : 'rotate-[11deg] group-hover/drop:translate-x-2.5 group-hover/drop:-translate-y-1 group-hover/drop:rotate-[17deg] group-hover/drop:scale-105'
        }`}
      >
        <span className="font-display text-[13px] font-bold tracking-tight text-[#A5B4FC]">Pr</span>
        <span className="font-mono text-[7.5px] uppercase tracking-wider text-[#818CF8]/80">proj</span>
        <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#818CF8]" />
      </span>

      {/* Center: Preset (.ffx) / Drop Focal with Sheen Sweep */}
      <span
        className={`relative z-10 flex h-14 w-12 flex-col items-center justify-center overflow-hidden rounded-[10px] border shadow-[0_14px_32px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.12)] transition-[transform,border-color,background-color] duration-[260ms] ease-[var(--ease-entrance)] ${
          active
            ? '-translate-y-2.5 scale-108 border-[#62A8FF]/80 bg-[#1B2433]'
            : 'border-[#67DFF5]/40 bg-[#1C2029] group-hover/drop:-translate-y-2 group-hover/drop:scale-105 group-hover/drop:border-[#67DFF5]/70'
        }`}
      >
        <span className="ts-card-sheen" />
        {active ? (
          <Upload className="ts-ico-upload h-5 w-5 text-[#62A8FF]" />
        ) : (
          <>
            <span className="font-display text-[14px] font-bold tracking-tight text-[#8EEBFF]">Fx</span>
            <span className="font-mono text-[8px] uppercase tracking-wider text-[#67DFF5]/80">ffx</span>
          </>
        )}
        <span className="absolute inset-x-0 bottom-0 h-[3.5px] bg-[#67DFF5]" />
      </span>
    </div>
  );
}

function StatusPill({
  status,
  hasVisibleWarning,
}: {
  status: QueueItem['status'];
  hasVisibleWarning: boolean;
}) {
  if (status === 'analyzing') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#62A8FF]/30 bg-[#62A8FF]/10 px-2 py-0.5 text-[11px] font-medium text-[#93C5FD]">
        <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" />
        <span>Analyzing</span>
      </span>
    );
  }
  if (status === 'converting') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#62A8FF]/35 bg-[#62A8FF]/15 px-2 py-0.5 text-[11px] font-medium text-[#93C5FD]">
        <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" />
        <span>Converting</span>
      </span>
    );
  }
  if (status === 'done') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#4ADE9C]/30 bg-[#4ADE9C]/12 px-2 py-0.5 text-[11px] font-medium text-[#4ADE9C]">
        <CheckCircle2 aria-hidden="true" className="ts-check-pop h-3 w-3" />
        <span>Converted</span>
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#F87171]/30 bg-[#F87171]/12 px-2 py-0.5 text-[11px] font-medium text-[#FCA5A5]">
        <AlertCircle aria-hidden="true" className="h-3 w-3" />
        <span>Failed</span>
      </span>
    );
  }
  if (hasVisibleWarning) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#F5BC62]/30 bg-[#F5BC62]/12 px-2 py-0.5 text-[11px] font-medium text-[#F5BC62]">
        <AlertTriangle aria-hidden="true" className="h-3 w-3" />
        <span>Review</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.10] bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-[#A1A8B5]">
      <CircleDot aria-hidden="true" className="h-3 w-3 text-[#62A8FF]" />
      <span>Ready</span>
    </span>
  );
}

export function StudioDropzone({
  fileInputRef,
  queue,
  namingPattern,
  showCompatibilityWarnings,
  isDragging,
  isZipping,
  batchProgress,
  isPackingMulti,
  dropSettleKey,
  onDragChange,
  onFilesSelected,
  onOpenVersionPicker,
  onOpenBatchVersionPicker,
  onInspectItem,
  onConvertItem,
  onRemoveItem,
  onConvertAllZip,
  onExportMultiVersion,
  onClearQueue,
  onOpenGuide,
}: StudioDropzoneProps) {
  const isWorkspace = queue.length > 0;
  const isAnyConverting =
    isZipping || isPackingMulti || queue.some((q) => q.status === 'converting');

  // Accurate per-status counts (failed files are NEVER counted as Ready)
  const analyzingCount = queue.filter((q) => q.status === 'analyzing').length;
  const readyCount = queue.filter((q) => q.status === 'ready').length;
  const convertingCount = queue.filter((q) => q.status === 'converting').length;
  const doneCount = queue.filter((q) => q.status === 'done').length;
  const errorCount = queue.filter((q) => q.status === 'error').length;

  // Convertible items: parsed successfully and currently idle (ready or done or retryable conversion error)
  const convertibleItems = queue.filter(
    (q) => q.info !== null && q.buffer !== null && q.status !== 'analyzing'
  );
  const convertibleCount = convertibleItems.length;
  const singleConvertible = convertibleCount === 1 ? convertibleItems[0] : null;
  const aeValidCount = convertibleItems.filter(
    (q) => q.info!.kind === 'aep' || q.info!.kind === 'ffx'
  ).length;
  const prValidCount = convertibleItems.filter((q) => q.info!.kind === 'prproj').length;

  const statusSummaryParts: string[] = [];
  if (analyzingCount > 0) statusSummaryParts.push(`${analyzingCount} analyzing`);
  if (convertingCount > 0) statusSummaryParts.push(`${convertingCount} converting`);
  if (readyCount > 0) statusSummaryParts.push(`${readyCount} ready`);
  if (doneCount > 0) statusSummaryParts.push(`${doneCount} converted`);
  if (errorCount > 0) statusSummaryParts.push(`${errorCount} failed`);

  const handleOpenFilePicker = () => {
    fileInputRef.current?.click();
  };

  return (
    <section
      id="tonesync-queue"
      aria-label={isWorkspace ? 'Project conversion workspace' : 'Project file dropzone'}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) onDragChange(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onDragChange(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDragChange(false);
        if (e.dataTransfer.files.length > 0) {
          onFilesSelected(e.dataTransfer.files);
        }
      }}
      className={`ts-stagger-drop relative mx-auto w-full overflow-hidden rounded-[16px] border bg-[#0E1015]/86 shadow-[0_28px_80px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.09)] backdrop-blur-md transition-[max-width,border-color,box-shadow] duration-[250ms] ease-[var(--ease-entrance)] ${
        isWorkspace ? 'max-w-[960px]' : 'max-w-[820px]'
      } ${
        isDragging
          ? 'border-[#62A8FF]/70 shadow-[0_0_0_1px_rgba(98,168,255,0.3),0_28px_80px_rgba(0,0,0,0.78)]'
          : 'border-white/[0.10]'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".aep,.ffx,.prproj"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* ====================================================================
          STATE A: WELCOME DROPZONE (Queue Empty)
         ==================================================================== */}
      {!isWorkspace ? (
        <div key={`welcome-${dropSettleKey}`}>
          <div className="p-4 sm:p-5">
            <div
              onClick={handleOpenFilePicker}
              className={`group/drop cursor-pointer rounded-[12px] border border-dashed px-5 py-8 text-center transition-[border-color,background-color] duration-[180ms] ease-[var(--ease-standard)] sm:px-8 sm:py-10 ${
                isDragging
                  ? 'border-[#62A8FF]/80 bg-[#62A8FF]/[0.08]'
                  : 'border-white/[0.14] bg-[#14171F]/55 hover:border-white/[0.26] hover:bg-[#181C26]/65'
              }`}
            >
              <StackedFormatIcons active={isDragging} />

              <h2 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#F4F6FA] sm:text-[19px]">
                {isDragging
                  ? 'Release to inspect and prepare locally'
                  : 'Drop your .aep, .ffx, or .prproj files'}
              </h2>

              <p className="mx-auto mt-1.5 max-w-[460px] text-[13.5px] leading-relaxed text-[#A1A8B5]">
                Convert a single project, batch-zip a client handoff, or inspect comps, plugins, and
                expressions before sending.
              </p>

              {/* Primary CTA */}
              <div
                className="mt-5 flex items-center justify-center"
                onClick={(e) => e.stopPropagation()}
              >
                <Button
                  variant="primary"
                  size="lg"
                  onClick={handleOpenFilePicker}
                  className="w-full min-h-[44px] sm:w-auto sm:min-w-[196px]"
                >
                  <Upload aria-hidden="true" className="ts-ico-upload h-4 w-4" />
                  <span>Select Files</span>
                  <kbd className="ts-kbd-hint ml-0.5 rounded bg-black/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#050608]/80">
                    Ctrl+O
                  </kbd>
                </Button>
              </div>

              {/* Privacy & Anti-Paywall Micro-Hook */}
              <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[12px] text-[#A1A8B5]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#F4F6FA]">
                  <Lock aria-hidden="true" className="h-3.5 w-3.5 text-[#4ADE9C]" />
                  Your files stay on your device.
                </span>
                <span aria-hidden="true" className="hidden text-white/20 sm:inline">
                  &middot;
                </span>
                <span>No daily project caps</span>
                <span aria-hidden="true" className="text-white/20">
                  &middot;
                </span>
                <span>No subscription required</span>
              </div>
            </div>
          </div>

          {/* Welcome Footer Bar: Format Badges + Compatibility Guide */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] bg-[#0A0C10]/85 px-4 py-2.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#A1A8B5]">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#A78BFA]" />
                <span>.aep</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#67DFF5]" />
                <span>.ffx</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#818CF8]" />
                <span>.prproj</span>
              </span>
              <span aria-hidden="true" className="hidden text-white/20 sm:inline">
                &middot;
              </span>
              <span className="hidden text-[#6E7685] sm:inline">
                Works offline once loaded
              </span>
            </div>
            <Button variant="ghost" size="sm" onClick={onOpenGuide}>
              Compatibility Matrix
            </Button>
          </div>
        </div>
      ) : (
        /* ==================================================================
           STATE B: FOCUSED WORKSPACE (Files Queued)
           ================================================================== */
        <div key={`workspace-${dropSettleKey}`} className="ts-drop-settle">
          {/* Drag-Over Workspace Banner */}
          {isDragging && (
            <div className="flex items-center justify-center gap-2 border-b border-[#62A8FF]/35 bg-[#62A8FF]/12 px-4 py-2.5 text-[13px] font-medium text-[#EBF4FF]">
              <Upload aria-hidden="true" className="h-4 w-4 text-[#62A8FF]" />
              <span>Drop to add more .aep, .ffx, or .prproj files to the queue</span>
            </div>
          )}

          {/* Compact Workspace Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#14171D]/80 px-4 py-3 sm:px-5">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <h2 className="font-display text-[15px] font-semibold tracking-[-0.015em] text-[#F4F6FA]">
                Workspace Queue
              </h2>
              <span className="font-mono rounded-md border border-white/[0.08] bg-[#101216] px-2 py-0.5 text-[11.5px] text-[#A1A8B5]">
                {statusSummaryParts.join(' · ') || `${queue.length} files`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Compact Add Files Control */}
              <Button
                variant="secondary"
                size="sm"
                onClick={handleOpenFilePicker}
                disabled={isZipping || isPackingMulti}
                className="min-h-[36px] sm:min-h-0"
              >
                <Plus aria-hidden="true" className="ts-ico-plus h-3.5 w-3.5 text-[#62A8FF]" />
                <span>Add Files</span>
              </Button>

              {/* Set Target for All (Batch Compatible Controls) */}
              {aeValidCount >= 2 && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isAnyConverting || analyzingCount > 0}
                  onClick={() => onOpenBatchVersionPicker('ae')}
                  className="min-h-[36px] sm:min-h-0"
                >
                  <SlidersHorizontal aria-hidden="true" className="ts-ico-pop h-3.5 w-3.5 text-[#C4B5FD]" />
                  <span>{prValidCount > 0 ? 'Set Target (AE)' : 'Set Target for All'}</span>
                </Button>
              )}

              {prValidCount >= 2 && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isAnyConverting || analyzingCount > 0}
                  onClick={() => onOpenBatchVersionPicker('prproj')}
                  className="min-h-[36px] sm:min-h-0"
                >
                  <SlidersHorizontal aria-hidden="true" className="ts-ico-pop h-3.5 w-3.5 text-[#A5B4FC]" />
                  <span>{aeValidCount > 0 ? 'Set Target (PR)' : 'Set Target for All'}</span>
                </Button>
              )}

              <Button
                variant="ghost"
                size="sm"
                disabled={isAnyConverting}
                onClick={onClearQueue}
                className="min-h-[36px] text-[#A1A8B5] hover:text-[#FCA5A5] sm:min-h-0"
              >
                <Trash2 aria-hidden="true" className="ts-ico-trash h-3.5 w-3.5" />
                <span>Clear</span>
              </Button>
            </div>
          </div>

          {/* File Queue Rows */}
          <div role="list" aria-label="Queued project files" className="divide-y divide-white/[0.07]">
            {queue.map((item) => {
              const info = item.info;
              const inferredKind = info?.kind ?? detectFileKind(item.file.name) ?? 'unknown';
              const targetEntry = info ? getVersionEntry(info.kind, item.targetVersionId) : null;
              const warnings = info
                ? getCompatibilityWarnings(info.kind, info.detectedVersionId, item.targetVersionId)
                : [];
              const hasEs6Risk =
                info !== null &&
                info.kind !== 'prproj' &&
                info.inspection.hasModernJsExpressions &&
                isLegacyExpressionTarget(item.targetVersionId);
              const hasLargeJump =
                info !== null &&
                isLargeGenerationJump(info.kind, info.detectedVersionId, item.targetVersionId);
              const warningItems = warnings.filter((w) => w.severity === 'warning');
              const hasAnyWarning = warningItems.length > 0 || hasEs6Risk || hasLargeJump;
              const showRowWarning = showCompatibilityWarnings && hasAnyWarning;

              const predictedOutputName = info
                ? buildOutputFileName(item.file.name, info.kind, item.targetVersionId, namingPattern)
                : null;
              const rowBusy = item.status === 'analyzing' || item.status === 'converting' || isZipping;
              const canConvertRow = !rowBusy && !isPackingMulti && info !== null && item.buffer !== null;

              return (
                <div
                  key={item.id}
                  role="listitem"
                  className="group/row ts-queue-enter relative px-4 py-3.5 transition-colors hover:bg-white/[0.015] sm:px-5 sm:py-4"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-4">
                    {/* Left: File Info, Version Route, Output Preview */}
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <FileDocBadge kind={inferredKind} />

                      <div className="min-w-0 flex-1 space-y-1">
                        {/* Top line: Filename + Sample pill + Status pill */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            title={item.file.name}
                            className="max-w-full truncate font-display text-[14.5px] font-medium text-[#F4F6FA]"
                          >
                            {item.file.name}
                          </span>

                          {item.isSample && (
                            <span className="font-mono rounded border border-white/[0.10] bg-[#181B21] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#A1A8B5]">
                              Sample
                            </span>
                          )}

                          <StatusPill status={item.status} hasVisibleWarning={showRowWarning} />
                        </div>

                        {/* Metadata & Version Transition */}
                        {item.status === 'analyzing' ? (
                          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#A1A8B5]">
                            <span className="font-mono text-[12px]">
                              {formatFileSize(item.file.size)}
                            </span>
                            <span aria-hidden="true" className="text-white/20">
                              &middot;
                            </span>
                            <span className="text-[#93C5FD]">
                              Reading header and inspecting project structure locally...
                            </span>
                          </div>
                        ) : info && targetEntry ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[#A1A8B5]">
                              <span className="font-mono text-[12px]">
                                {formatFileSize(item.file.size)}
                              </span>
                              <span aria-hidden="true" className="text-white/20">
                                &middot;
                              </span>
                              <span>
                                Detected{' '}
                                <span className="font-mono text-[12px] font-medium text-[#F4F6FA]">
                                  {info.detectedShortLabel}
                                </span>
                                <span aria-hidden="true" className="mx-1.5 text-[#62A8FF]">
                                  &rarr;
                                </span>
                                Target{' '}
                                <span className="font-mono text-[12px] font-medium text-[#F4F6FA]">
                                  {targetEntry.shortLabel}
                                </span>
                              </span>
                              {item.stripXmpHistory && (
                                <>
                                  <span aria-hidden="true" className="text-white/20">
                                    &middot;
                                  </span>
                                  <span className="font-mono rounded bg-[#4ADE9C]/12 px-1.5 py-0.5 text-[11px] font-medium text-[#4ADE9C]">
                                    Strip XMP
                                  </span>
                                </>
                              )}
                            </div>

                            {/* Output Filename Preview / Exported Confirmation */}
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11.5px]">
                              {item.status === 'done' && item.lastOutputName ? (
                                <span className="text-[#4ADE9C] break-all">
                                  Exported: {item.lastOutputName}
                                  {item.lastSavedXmpBytes && item.lastSavedXmpBytes > 0
                                    ? ` (−${formatFileSize(item.lastSavedXmpBytes)} XMP)`
                                    : ''}
                                </span>
                              ) : predictedOutputName ? (
                                <span className="text-[#6E7685] break-all">
                                  Output: <span className="text-[#A1A8B5]">{predictedOutputName}</span>
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ) : (
                          <div className="font-mono text-[12px] text-[#A1A8B5]">
                            {formatFileSize(item.file.size)}
                          </div>
                        )}

                        {/* Full Non-Truncated Error Box + Recovery Advice */}
                        {item.status === 'error' && (
                          <div
                            role="alert"
                            className="mt-2 rounded-[10px] border border-[#F87171]/30 bg-[#F87171]/[0.08] px-3 py-2.5 text-[12.5px] leading-relaxed text-[#FECACA]"
                          >
                            <p className="break-words font-medium text-[#FCA5A5]">
                              {item.error ?? 'Unable to read or convert this project file.'}
                            </p>
                            <p className="mt-1 text-[12px] text-[#FECACA]/80">
                              {info
                                ? 'Try selecting another target version, inspecting the header, or retrying conversion.'
                                : 'Ensure the file is a valid Adobe After Effects (.aep), Animation Preset (.ffx), or Premiere Pro (.prproj) project.'}
                            </p>
                          </div>
                        )}

                        {/* Inline Compatibility Warnings (Wired to showCompatibilityWarnings setting!) */}
                        {item.status !== 'error' && info && targetEntry && showRowWarning && (
                          <div className="mt-2 flex flex-wrap items-start justify-between gap-2 rounded-[10px] border border-[#F5BC62]/25 bg-[#F5BC62]/[0.07] px-3 py-2 text-[12px] leading-relaxed text-[#FDE68A]">
                            <div className="flex min-w-0 flex-1 items-start gap-2">
                              <AlertTriangle
                                aria-hidden="true"
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F5BC62]"
                              />
                              <div className="min-w-0 space-y-0.5">
                                {hasLargeJump ? (
                                  <p className="break-words">
                                    Large generation jump ({info.detectedShortLabel} &rarr;{' '}
                                    {targetEntry.shortLabel}): pre-CC 2019 builds may report{' '}
                                    <span className="font-mono font-medium text-[#FEF3C7]">
                                      (33 :: 5)
                                    </span>
                                    . Consider testing AE 2024 or AE 2020 alongside{' '}
                                    {targetEntry.shortLabel}.
                                  </p>
                                ) : (
                                  <p className="break-words">
                                    {warningItems[0]?.message ??
                                      `ES6 JavaScript expressions detected — ${targetEntry.shortLabel} uses Legacy ExtendScript.`}
                                  </p>
                                )}
                                {hasEs6Risk && hasLargeJump && (
                                  <p className="text-[11.5px] text-[#FDE68A]/85">
                                    Also contains ES6 expressions requiring manual Legacy ExtendScript copy in Inspector.
                                  </p>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onInspectItem(item.id)}
                              className="shrink-0 font-display text-[12px] font-medium text-[#F5BC62] underline-offset-2 hover:underline"
                            >
                              Inspect details
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Row Action Controls */}
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-11 lg:pl-0">
                      {info && targetEntry && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={rowBusy || isPackingMulti}
                            onClick={() => onOpenVersionPicker(item.id)}
                            aria-label={`Change target version for ${item.file.name}, currently ${targetEntry.shortLabel}`}
                            className="min-h-[38px] font-mono text-[12px] sm:min-h-0"
                          >
                            <span>{targetEntry.shortLabel}</span>
                            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-[#A1A8B5]" />
                          </Button>

                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={item.status === 'analyzing'}
                            onClick={() => onInspectItem(item.id)}
                            className="min-h-[38px] sm:min-h-0"
                          >
                            <FileSearch aria-hidden="true" className="ts-ico-search h-3.5 w-3.5 text-[#A1A8B5]" />
                            <span>Inspect</span>
                          </Button>

                          <Button
                            variant={item.status === 'error' ? 'accent' : 'secondary'}
                            size="sm"
                            disabled={!canConvertRow}
                            onClick={() => onConvertItem(item.id)}
                            className="min-h-[38px] sm:min-h-0"
                          >
                            {item.status === 'converting' ? (
                              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                            ) : item.status === 'error' ? (
                              <RotateCw aria-hidden="true" className="ts-ico-spin-half h-3.5 w-3.5" />
                            ) : (
                              <Download aria-hidden="true" className="ts-ico-download h-3.5 w-3.5 text-[#A1A8B5]" />
                            )}
                            <span>
                              {item.status === 'converting'
                                ? 'Converting'
                                : item.status === 'error'
                                  ? 'Retry'
                                  : item.status === 'done'
                                    ? 'Re-export'
                                    : 'Convert'}
                            </span>
                          </Button>
                        </>
                      )}

                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        disabled={item.status === 'converting' || isZipping}
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        className="min-h-[38px] min-w-[38px] text-[#6E7685] hover:text-[#FCA5A5] sm:min-h-0 sm:min-w-0"
                      >
                        <X aria-hidden="true" className="ts-ico-close h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Row Progress / Result Hairline (Indeterminate for active, solid for done/error) */}
                  {(item.status === 'analyzing' ||
                    item.status === 'converting' ||
                    item.status === 'done' ||
                    item.status === 'error') && (
                    <div
                      aria-hidden="true"
                      className="mt-3 h-[2px] w-full overflow-hidden rounded-full bg-white/[0.06]"
                    >
                      {item.status === 'analyzing' || item.status === 'converting' ? (
                        <div className="ts-progress-indeterminate h-full rounded-full bg-[#62A8FF]" />
                      ) : item.status === 'done' ? (
                        <div className="h-full w-full rounded-full bg-[#4ADE9C]" />
                      ) : (
                        <div className="h-full w-full rounded-full bg-[#F87171]" />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Batch Real Progress Bar (when running Convert All to ZIP) */}
          {batchProgress && (
            <div
              role="status"
              aria-live="polite"
              className="border-t border-white/[0.07] bg-[#14171D] px-4 py-2.5 sm:px-5"
            >
              <div className="flex items-center justify-between gap-2 text-[12px] text-[#A1A8B5]">
                <span className="truncate">
                  {batchProgress.phase === 'packaging'
                    ? 'Packaging ZIP archive locally...'
                    : `Converting ${batchProgress.completed + 1} of ${batchProgress.total}${
                        batchProgress.currentFileName ? ` · ${batchProgress.currentFileName}` : ''
                      }`}
                </span>
                <span className="font-mono shrink-0 text-[#F4F6FA]">
                  {batchProgress.phase === 'packaging'
                    ? 'ZIP'
                    : `${Math.round((batchProgress.completed / Math.max(1, batchProgress.total)) * 100)}%`}
                </span>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                {batchProgress.phase === 'packaging' ? (
                  <div className="ts-progress-indeterminate h-full rounded-full bg-[#62A8FF]" />
                ) : (
                  <div
                    className="h-full rounded-full bg-[#62A8FF] transition-[width] duration-200 ease-out"
                    style={{
                      width: `${Math.max(
                        6,
                        Math.round((batchProgress.completed / Math.max(1, batchProgress.total)) * 100)
                      )}%`,
                    }}
                  />
                )}
              </div>
            </div>
          )}

          {/* Sticky Bottom Export Action Bar */}
          <div className="sticky bottom-0 z-20 flex flex-col gap-3 border-t border-white/[0.08] bg-[#0D1015]/95 px-4 py-3 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:px-5">
            {/* Export Scope Explanation */}
            <div className="min-w-0 text-[12px] text-[#A1A8B5]">
              {analyzingCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[#93C5FD]">
                  <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                  Analyzing {analyzingCount} file{analyzingCount === 1 ? '' : 's'} locally...
                </span>
              ) : singleConvertible && singleConvertible.info ? (
                <p className="truncate">
                  Single export:{' '}
                  <span className="font-mono text-[#F4F6FA]">
                    {buildOutputFileName(
                      singleConvertible.file.name,
                      singleConvertible.info.kind,
                      singleConvertible.targetVersionId,
                      namingPattern
                    )}
                  </span>
                </p>
              ) : convertibleCount >= 2 ? (
                <p>
                  Batch ZIP includes{' '}
                  <strong className="font-medium text-[#F4F6FA]">
                    {convertibleCount} valid file{convertibleCount === 1 ? '' : 's'}
                  </strong>
                  {queue.length > convertibleCount
                    ? ` (${queue.length - convertibleCount} unreadable skipped)`
                    : ''}
                  {aeValidCount > 0 && prValidCount > 0
                    ? ` · Multi-Version ZIP applies to ${aeValidCount} AE/FFX file${aeValidCount === 1 ? '' : 's'}`
                    : ''}
                </p>
              ) : (
                <p className="text-[#FCA5A5]">
                  No convertible files in queue. Remove failed items or add a valid project.
                </p>
              )}
            </div>

            {/* Smart Action Hierarchy (Single vs Batch) */}
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              {aeValidCount > 0 && (
                <Button
                  variant="secondary"
                  size="md"
                  disabled={isAnyConverting || analyzingCount > 0}
                  onClick={onExportMultiVersion}
                  title="Creates a ZIP with 3 AE compatibility folders (2024–2026, 2020–2023, CC 2014) plus README_Compatibility.txt"
                  className="min-h-[42px] flex-1 sm:min-h-0 sm:flex-initial"
                >
                  {isPackingMulti ? (
                    <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FolderArchive aria-hidden="true" className="ts-ico-folder h-3.5 w-3.5 text-[#C4B5FD]" />
                  )}
                  <span>
                    {prValidCount > 0
                      ? `Multi-Version ZIP (${aeValidCount} AE)`
                      : 'Multi-Version ZIP'}
                  </span>
                </Button>
              )}

              {convertibleCount === 1 && singleConvertible ? (
                <Button
                  variant="primary"
                  size="md"
                  disabled={isAnyConverting || analyzingCount > 0}
                  onClick={() => onConvertItem(singleConvertible.id)}
                  className="min-h-[42px] flex-1 sm:min-h-0 sm:flex-initial"
                >
                  {singleConvertible.status === 'converting' ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download aria-hidden="true" className="ts-ico-download h-4 w-4" />
                  )}
                  <span>Convert &amp; Download</span>
                </Button>
              ) : convertibleCount >= 2 ? (
                <Button
                  variant="primary"
                  size="md"
                  disabled={isAnyConverting || analyzingCount > 0}
                  onClick={onConvertAllZip}
                  className="min-h-[42px] flex-1 sm:min-h-0 sm:flex-initial"
                >
                  {isZipping ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : (
                    <Archive aria-hidden="true" className="ts-ico-pop h-4 w-4" />
                  )}
                  <span>Convert All to ZIP ({convertibleCount})</span>
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="md"
                  onClick={handleOpenFilePicker}
                  className="min-h-[42px] flex-1 sm:min-h-0 sm:flex-initial"
                >
                  <Plus aria-hidden="true" className="ts-ico-plus h-4 w-4" />
                  <span>Select Valid Files</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
