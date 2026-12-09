import type { RefObject } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  type AdobeVersionId,
  type HeadHexDebug,
  type ParsedProjectInfo,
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
  status: 'ready' | 'converting' | 'done' | 'error';
  error?: string;
  lastOutputName?: string;
  lastSavedXmpBytes?: number;
  patchedDebug?: HeadHexDebug;
  patchedPrSnippet?: string;
}

interface StudioDropzoneProps {
  fileInputRef: RefObject<HTMLInputElement | null>;
  queue: QueueItem[];
  isDragging: boolean;
  isLoadingSamples: boolean;
  isZipping: boolean;
  isPackingMulti: boolean;
  onDragChange: (dragging: boolean) => void;
  onFilesSelected: (files: FileList | File[]) => void;
  onLoadSamples: () => void;
  onOpenVersionPicker: (id: string) => void;
  onInspectItem: (id: string) => void;
  onConvertItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onConvertAllZip: () => void;
  onExportMultiVersion: () => void;
  onClearQueue: () => void;
  onOpenGuide: () => void;
}

const STRIPE_COLORS: Record<'aep' | 'ffx' | 'prproj' | 'unknown', string> = {
  aep: 'bg-violet-400',
  ffx: 'bg-cyan-400',
  prproj: 'bg-indigo-400',
  unknown: 'bg-red-400',
};

function FileDocBadge({ kind }: { kind: 'aep' | 'ffx' | 'prproj' | 'unknown' }) {
  return (
    <span
      aria-hidden="true"
      className="relative flex h-8 w-7 shrink-0 items-center justify-center overflow-hidden rounded-[5px] border border-white/[0.12] bg-[#1F2027]"
    >
      <span className={`absolute inset-x-0 bottom-0 h-[5px] ${STRIPE_COLORS[kind]}`} />
      <span className="font-tech-compact mb-0.5 text-[7.5px] font-semibold uppercase text-[#CBD5E1]">
        {kind === 'unknown' ? 'ERR' : kind === 'prproj' ? 'PR' : kind.toUpperCase()}
      </span>
    </span>
  );
}

export function StudioDropzone({
  fileInputRef,
  queue,
  isDragging,
  isLoadingSamples,
  isZipping,
  isPackingMulti,
  onDragChange,
  onFilesSelected,
  onLoadSamples,
  onOpenVersionPicker,
  onInspectItem,
  onConvertItem,
  onRemoveItem,
  onConvertAllZip,
  onExportMultiVersion,
  onClearQueue,
  onOpenGuide,
}: StudioDropzoneProps) {
  const validCount = queue.filter((q) => q.info !== null && q.buffer !== null).length;
  const errorCount = queue.length - validCount;
  const aeValidCount = queue.filter(
    (q) => q.info !== null && q.buffer !== null && (q.info.kind === 'aep' || q.info.kind === 'ffx')
  ).length;

  return (
    <section
      id="tonesync-queue"
      aria-label="Project file dropzone and queue"
      onDragOver={(e) => {
        e.preventDefault();
        onDragChange(true);
      }}
      onDragLeave={() => onDragChange(false)}
      onDrop={(e) => {
        e.preventDefault();
        onDragChange(false);
        if (e.dataTransfer.files.length > 0) {
          onFilesSelected(e.dataTransfer.files);
        }
      }}
      className="ts-stagger-drop mx-auto w-full max-w-[820px] overflow-hidden rounded-xl border border-white/[0.08] bg-[#141519]/95 shadow-[0_24px_64px_rgba(0,0,0,0.72)]"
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

      {/* 1. Top Inner Dashed Dropzone */}
      <div className="p-4">
        <div
          className={`rounded-lg border border-dashed px-5 py-7 text-center transition-colors duration-150 ${
            isDragging
              ? 'border-sky-400/65 bg-sky-500/[0.06]'
              : 'border-white/[0.14] bg-[#191A1F]/50 hover:border-white/[0.28]'
          }`}
        >
          {/* Layered File-Stack Icon */}
          <div
            aria-hidden="true"
            className="relative mx-auto mb-3.5 flex h-12 w-24 items-center justify-center"
          >
            <span className="absolute left-3.5 flex h-9 w-7 -rotate-12 items-end justify-center overflow-hidden rounded-[5px] border border-white/[0.10] bg-[#1D1E25] pb-1 shadow-md">
              <span className="h-[4px] w-full bg-violet-400/85" />
            </span>
            <span className="absolute right-3.5 flex h-9 w-7 rotate-12 items-end justify-center overflow-hidden rounded-[5px] border border-white/[0.10] bg-[#1D1E25] pb-1 shadow-md">
              <span className="h-[4px] w-full bg-indigo-400/85" />
            </span>
            <span className="relative z-10 flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.10] bg-[#22232A] text-[#CBD5E1] shadow-[0_6px_20px_rgba(0,0,0,0.55)]">
              <Upload className="h-4.5 w-4.5" />
            </span>
          </div>

          <p className="font-display text-[14px] font-medium text-[#F3F4F6]">
            {isDragging ? (
              <span className="text-[#58A6FF]">Release files to inspect and patch locally</span>
            ) : (
              <>
                Drop files here or{' '}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="font-medium text-[#58A6FF] hover:underline"
                >
                  browse
                </button>
                <span aria-hidden="true" className="mx-1.5 text-white/25">
                  &middot;
                </span>
                <button
                  type="button"
                  onClick={onLoadSamples}
                  disabled={isLoadingSamples}
                  className="font-normal text-[#8E929F] transition-colors hover:text-white disabled:opacity-50"
                >
                  {isLoadingSamples ? 'Loading sample...' : 'Load sample'}
                </button>
              </>
            )}
          </p>

          <p className="font-tech mt-1 text-xs text-[#7E828F]">
            <span className="font-tech-compact text-[11.5px] font-medium text-[#9499A8]">AEP, FFX, PRPROJ</span> &middot;{' '}
            <span className="font-tech-compact text-[11.5px] font-medium text-[#9499A8]">CC 2014</span> to{' '}
            <span className="font-tech-compact text-[11.5px] font-medium text-[#9499A8]">2026</span> &middot; unlimited
            size, 100% local RAM &middot; <kbd className="keycap-hint">Ctrl+O</kbd>
          </p>
        </div>
      </div>

      {/* 2. Stacked File Queue Rows (Directly Inside the Same Unified Card) */}
      {queue.length > 0 && (
        <div role="list" aria-label="Queued project files">
          {queue.map((item) => {
            const info = item.info;
            const kind = info?.kind ?? 'unknown';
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
            const hasAlert = warnings.some((w) => w.severity === 'warning') || hasEs6Risk || hasLargeJump;
            const canConvert = item.status !== 'converting' && info !== null && item.buffer !== null;

            return (
              <div
                key={item.id}
                role="listitem"
                className="relative border-t border-white/[0.07] px-4 py-3 transition-colors hover:bg-white/[0.015]"
              >
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <FileDocBadge kind={kind} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          title={item.file.name}
                          className="truncate text-[13px] font-medium text-[#F3F4F6]"
                        >
                          {item.file.name}
                        </span>

                        {item.status === 'error' || !info ? (
                          <AlertCircle
                            aria-label="File error"
                            className="h-3.5 w-3.5 shrink-0 text-[#F27474]"
                          />
                        ) : hasAlert ? (
                          <AlertCircle
                            aria-label="Legacy compatibility alert"
                            className="h-3.5 w-3.5 shrink-0 text-amber-400"
                          />
                        ) : (
                          <CheckCircle2
                            aria-label={item.status === 'done' ? 'Patched' : 'Ready'}
                            className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                          />
                        )}
                      </div>

                      {item.error || !info ? (
                        <p className="mt-0.5 truncate text-xs text-[#F27474]">
                          {item.error ?? 'Unsupported or corrupted Adobe project header'}
                        </p>
                      ) : (
                        <div className="font-tech mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#8E929F]">
                          <span className="font-tech-compact text-[11.5px]">
                            {formatFileSize(item.file.size)}
                          </span>
                          <span aria-hidden="true" className="text-white/20">
                            &middot;
                          </span>
                          <span>
                            Detected{' '}
                            <span className="font-tech-compact text-[11.5px] font-medium text-[#CBD5E1]">
                              {info.detectedShortLabel}
                            </span>{' '}
                            &rarr; Target:{' '}
                            <span className="font-tech-compact text-[11.5px] font-medium text-[#F3F4F6]">
                              {targetEntry?.shortLabel}
                            </span>
                          </span>
                          {item.stripXmpHistory && (
                            <>
                              <span aria-hidden="true" className="text-white/20">
                                &middot;
                              </span>
                              <span className="font-tech-compact text-[11.5px] font-medium text-emerald-300">
                                Strip XMP
                              </span>
                            </>
                          )}
                          {item.status === 'done' && item.lastOutputName && (
                            <>
                              <span aria-hidden="true" className="text-white/20">
                                &middot;
                              </span>
                              <span className="font-tech-compact text-[11.5px] font-medium text-emerald-300">
                                Exported {item.lastOutputName}
                              </span>
                            </>
                          )}
                        </div>
                      )}

                      {info && targetEntry && hasLargeJump && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-amber-500/25 bg-amber-500/[0.08] px-2.5 py-1.5 text-[11.5px] text-amber-200/95">
                          <AlertCircle
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 text-amber-400"
                          />
                          <span>
                            Large jump ({info.detectedShortLabel} &rarr; {targetEntry.shortLabel}):
                            pre-CC 2019 builds may trigger{' '}
                            <span className="font-tech-compact font-medium text-amber-100">
                              (33 :: 5)
                            </span>
                            . Try intermediate{' '}
                            <span className="font-tech-compact font-medium text-amber-100">
                              AE 2024
                            </span>{' '}
                            /{' '}
                            <span className="font-tech-compact font-medium text-amber-100">
                              AE 2020
                            </span>{' '}
                            alongside {targetEntry.shortLabel}.
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Compact Controls */}
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {info && targetEntry && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onOpenVersionPicker(item.id)}
                          aria-label={`Target version for ${item.file.name}`}
                          className="font-tech-compact text-[11.5px]"
                        >
                          <span>{targetEntry.shortLabel}</span>
                          <ChevronDown
                            aria-hidden="true"
                            className="h-3.5 w-3.5 text-[#8E929F]"
                          />
                        </Button>

                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onInspectItem(item.id)}
                        >
                          Inspect
                        </Button>

                        <Button
                          variant="primary"
                          size="sm"
                          disabled={!canConvert}
                          onClick={() => onConvertItem(item.id)}
                        >
                          {item.status === 'converting' && (
                            <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                          )}
                          <span>Convert</span>
                        </Button>
                      </>
                    )}

                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remove ${item.file.name}`}
                    >
                      <X aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Subtle Bottom Status Hairline for Error / Converting / Done */}
                {(item.status === 'error' || item.status === 'converting' || item.status === 'done') && (
                  <div className="mt-2.5 h-[2px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className={`h-full transition-all duration-300 ${
                        item.status === 'error'
                          ? 'w-3/5 bg-[#F27474]'
                          : item.status === 'done'
                            ? 'w-full bg-emerald-400'
                            : 'w-2/3 animate-pulse bg-[#58A6FF]'
                      }`}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 3. Unified Card Footer Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#121317] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs text-[#CBD5E1]">
          {queue.length === 0 ? (
            <>
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="text-[#8E929F]">
                Ready &middot; Drop <span className="font-tech-compact font-medium text-[#CBD5E1]">.aep</span>,{' '}
                <span className="font-tech-compact font-medium text-[#CBD5E1]">.ffx</span>, or{' '}
                <span className="font-tech-compact font-medium text-[#CBD5E1]">.prproj</span> to begin
              </span>
            </>
          ) : errorCount > 0 ? (
            <>
              <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                {validCount} of {queue.length} ready &middot; 100% local RAM
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                {validCount} of {queue.length} ready &middot; 100% local RAM
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {queue.length > 0 ? (
            <>
              {aeValidCount > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isPackingMulti}
                  onClick={onExportMultiVersion}
                >
                  {isPackingMulti && (
                    <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Multi-Version .ZIP</span>
                </Button>
              )}

              <Button
                variant="primary"
                size="sm"
                disabled={validCount === 0 || isZipping}
                onClick={onConvertAllZip}
              >
                {isZipping && (
                  <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>Convert All</span>
              </Button>

              <Button variant="secondary" size="sm" onClick={onClearQueue}>
                Clear
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" onClick={onOpenGuide}>
              Compatibility Matrix
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
