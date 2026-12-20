import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, History, Layers, Sparkles, X } from 'lucide-react';
import {
  type AdobeVersionId,
  type SupportedFileKind,
  getVersionEntry,
  getVersionListForKind,
  isLargeGenerationJump,
  isLegacyWarnTarget,
} from '../lib/converters/index.ts';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';
import { Button } from './ui/Button.tsx';

interface VersionPickerModalProps {
  fileName: string;
  subtitle?: string;
  kind: SupportedFileKind;
  detectedVersionId: AdobeVersionId | null;
  value: AdobeVersionId;
  showCompatibilityWarnings?: boolean;
  onApply: (versionId: AdobeVersionId) => void;
  onClose: () => void;
}

export function VersionPickerModal({
  fileName,
  subtitle,
  kind,
  detectedVersionId,
  value,
  showCompatibilityWarnings = true,
  onApply,
  onClose,
}: VersionPickerModalProps) {
  const [draft, setDraft] = useState<AdobeVersionId>(value);
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, onClose);

  const versions = getVersionListForKind(kind);
  const detectedEntry = detectedVersionId ? getVersionEntry(kind, detectedVersionId) : null;
  const draftEntry = getVersionEntry(kind, draft);
  const showLargeJumpWarning =
    showCompatibilityWarnings && isLargeGenerationJump(kind, detectedVersionId, draft);
  const showLegacyWarning =
    showCompatibilityWarnings && !showLargeJumpWarning && isLegacyWarnTarget(kind, draft);

  // Cmd/Ctrl+Enter applies without hijacking normal Enter on focused buttons
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        onApply(draft);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draft, onApply]);

  return (
    <div
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Select target version for ${fileName}`}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="ts-modal-panel ts-surface-elevated flex max-h-[min(90dvh,640px)] w-full max-w-[440px] flex-col overflow-hidden rounded-[18px] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.07] px-5 pt-4 pb-3.5">
          <div className="min-w-0">
            <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#F4F6FA]">
              Target version
            </h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-[#A1A8B5]">
              {subtitle ?? (
                <>
                  Choose target release for{' '}
                  <span className="font-mono text-[12px] font-medium text-[#F4F6FA] break-all">
                    {fileName}
                  </span>
                </>
              )}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Close target version picker"
          >
            <X aria-hidden="true" className="ts-ico-close h-4 w-4" />
          </Button>
        </div>

        {/* Scrollable Body (Version List + Compatibility Warning) */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          <div
            role="listbox"
            aria-label="Adobe release versions"
            className="space-y-1"
          >
            {versions.map((entry) => {
              const selected = draft === entry.id;
              const isSource = detectedEntry !== null && entry.rank === detectedEntry.rank;
              const isLegacy = entry.isLegacyWarn;
              const Icon = isLegacy ? History : entry.id === '2024' ? Sparkles : Layers;

              const rowSubtitle = isSource
                ? `${entry.release} · Detected source build`
                : entry.id === '2024'
                  ? `${entry.release} · Recommended modern baseline`
                  : entry.id === '2014'
                    ? `${entry.release} · Maximum legacy reach`
                    : isLegacy
                      ? `${entry.release} · Legacy ExtendScript engine`
                      : `${entry.release} · Modern build`;

              return (
                <button
                  key={entry.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => setDraft(entry.id)}
                  className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[11px] border px-3.5 py-2.5 text-left transition-colors duration-[130ms] ${
                    selected
                      ? 'border-[#62A8FF]/35 bg-[#22262E]'
                      : 'border-transparent bg-transparent hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Icon
                      aria-hidden="true"
                      className={`h-4 w-4 shrink-0 ${
                        selected
                          ? 'text-[#62A8FF]'
                          : isLegacy
                            ? 'text-[#F5BC62]/80'
                            : 'text-[#6E7685]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate font-display text-[14px] font-medium text-[#F4F6FA]">
                        {entry.shortLabel}{' '}
                        <span className="font-mono text-[11.5px] font-normal text-[#A1A8B5]">
                          ({entry.release})
                        </span>
                      </div>
                      <div className="truncate text-[12px] text-[#A1A8B5]">{rowSubtitle}</div>
                    </div>
                  </div>

                  {selected && (
                    <Check
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-[#62A8FF]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {showLargeJumpWarning && (
            <div className="mt-3 rounded-[12px] border border-[#F5BC62]/30 bg-[#F5BC62]/[0.08] p-3 text-[12px] text-[#FDE68A]">
              <div className="flex items-center gap-1.5 font-medium text-[#F5BC62]">
                <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Large generation jump ({detectedEntry?.shortLabel} &rarr; {draftEntry.shortLabel})
                </span>
              </div>
              <p className="mt-1 leading-relaxed text-[#FDE68A]/85">
                Pre-CC 2019 builds use smaller RIFX chunk structs and may fail with error{' '}
                <span className="font-mono font-medium text-[#FEF3C7]">(33 :: 5)</span> on post-2018
                features. Consider testing an intermediate target alongside {draftEntry.shortLabel}:
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {(['2024', '2020'] as AdobeVersionId[]).map((vid) => (
                  <button
                    key={vid}
                    type="button"
                    onClick={() => setDraft(vid)}
                    className="font-mono rounded-[7px] border border-[#F5BC62]/35 bg-[#181B21] px-2.5 py-1.5 text-[11.5px] font-medium text-[#FDE68A] transition-colors hover:bg-[#F5BC62]/15"
                  >
                    Select AE {vid}
                  </button>
                ))}
              </div>
            </div>
          )}

          {showLegacyWarning && (
            <div className="mt-3 rounded-[12px] border border-[#F5BC62]/25 bg-[#F5BC62]/[0.07] p-3 text-[12px] leading-relaxed text-[#FDE68A]/90">
              <div className="flex items-center gap-1.5 font-medium text-[#F5BC62]">
                <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>Legacy target compatibility</span>
              </div>
              <p className="mt-1">
                {kind === 'prproj'
                  ? 'Downgrading to CC 2017 / CC 2014 may omit newer Essential Graphics, Lumetri, or sequence metadata.'
                  : 'Targeting CC 2017 or earlier uses Legacy ExtendScript and older Track Matte / 3D engines.'}
              </p>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions (Always Reachable on 360x640) */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-[#14171D] px-5 py-3.5">
          <span className="ts-kbd-hint items-center gap-1.5 text-[11.5px] text-[#6E7685]">
            <kbd className="keycap-hint">Ctrl+↵</kbd>
            <span>Apply</span>
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="secondary" size="md" onClick={onClose} className="min-h-[40px] sm:min-h-0">
              Cancel
            </Button>
            <Button variant="primary" size="md" onClick={() => onApply(draft)} className="min-h-[40px] sm:min-h-0">
              Apply
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
