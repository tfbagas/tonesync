import { useEffect, useState } from 'react';
import { AlertTriangle, History, Layers, Sparkles } from 'lucide-react';
import {
  type AdobeVersionId,
  type SupportedFileKind,
  getVersionEntry,
  getVersionListForKind,
  isLargeGenerationJump,
} from '../lib/converters/index.ts';
import { Button } from './ui/Button.tsx';

interface VersionPickerModalProps {
  fileName: string;
  kind: SupportedFileKind;
  detectedVersionId: AdobeVersionId | null;
  value: AdobeVersionId;
  onApply: (versionId: AdobeVersionId) => void;
  onClose: () => void;
}

export function VersionPickerModal({
  fileName,
  kind,
  detectedVersionId,
  value,
  onApply,
  onClose,
}: VersionPickerModalProps) {
  const [draft, setDraft] = useState<AdobeVersionId>(value);
  const versions = getVersionListForKind(kind);
  const detectedEntry = detectedVersionId ? getVersionEntry(kind, detectedVersionId) : null;
  const draftEntry = getVersionEntry(kind, draft);
  const showLargeJumpWarning = isLargeGenerationJump(kind, detectedVersionId, draft);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onApply(draft);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draft, onApply, onClose]);

  return (
    <div
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Select target version for ${fileName}`}
      onClick={onClose}
    >
      <div
        className="ts-modal-panel w-full max-w-[420px] rounded-2xl border border-white/[0.09] bg-[#18191D] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.78)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#F3F4F6]">
            Target version
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-[#8E929F]">
            Choose the Adobe release header to patch locally in RAM for{' '}
            <span className="font-tech-compact text-xs font-medium text-[#CBD5E1]">{fileName}</span>.
          </p>
        </div>

        <div
          role="listbox"
          aria-label="Adobe release versions"
          className="mt-4 max-h-[340px] space-y-1 overflow-y-auto pr-1"
        >
          {versions.map((entry) => {
            const selected = draft === entry.id;
            const isSource = detectedEntry !== null && entry.rank === detectedEntry.rank;
            const isLegacy = entry.isLegacyWarn;
            const Icon = isLegacy ? History : entry.id === '2024' ? Sparkles : Layers;

            const subtitle = isSource
              ? `${entry.release} · Detected source build`
              : entry.id === '2024'
                ? `${entry.release} · Recommended modern baseline`
                : entry.id === '2014'
                  ? `${entry.release} · Maximum legacy compatibility`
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
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-left transition-colors duration-[140ms] ${
                  selected ? 'bg-[#25262C]' : 'bg-transparent hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Icon
                    aria-hidden="true"
                    className={`h-[18px] w-[18px] shrink-0 ${
                      selected ? 'text-[#F3F4F6]' : 'text-[#8E929F]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-[#F3F4F6]">
                      {entry.shortLabel}{' '}
                      <span className="font-tech-compact text-xs text-[#8E929F]">({entry.release})</span>
                    </div>
                    <div className="truncate text-[12.5px] text-[#8E929F]">{subtitle}</div>
                  </div>
                </div>

                {selected && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-[#F3F4F6]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {showLargeJumpWarning && (
          <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 text-xs text-amber-100/90">
            <div className="flex items-center gap-1.5 font-medium text-amber-300">
              <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>
                Large generation jump ({detectedEntry?.shortLabel} &rarr; {draftEntry.shortLabel})
              </span>
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-amber-100/80">
              Pre-CC 2019 builds use smaller RIFX chunk structs and may fail with error{' '}
              <span className="font-tech-compact font-medium text-amber-200">(33 :: 5)</span> on
              post-2018 features. Consider testing an intermediate target alongside{' '}
              {draftEntry.shortLabel}:
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {(['2024', '2020'] as AdobeVersionId[]).map((vid) => (
                <button
                  key={vid}
                  type="button"
                  onClick={() => setDraft(vid)}
                  className="font-tech-compact rounded-md border border-amber-400/35 bg-[#1C1D24] px-2 py-1 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
                >
                  Select AE {vid}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <Button variant="secondary" size="md" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="md" onClick={() => onApply(draft)}>
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}
