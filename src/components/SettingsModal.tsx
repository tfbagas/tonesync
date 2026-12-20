import { useRef, useState } from 'react';
import {
  Archive,
  Check,
  FileCode2,
  FileText,
  FolderArchive,
  RotateCcw,
  Tag,
  X,
} from 'lucide-react';
import {
  AE_VERSION_MAP,
  type AdobeVersionId,
  type OutputNamingPattern,
  PR_VERSION_MAP,
  buildOutputFileName,
} from '../lib/converters/index.ts';
import type { AutoZipThreshold, ToneSyncSettings } from '../hooks/useSettings.ts';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';
import { Button } from './ui/Button.tsx';

interface SettingsModalProps {
  settings: ToneSyncSettings;
  onUpdate: (patch: Partial<ToneSyncSettings>) => void;
  onReset: () => void;
  onClose: () => void;
}

const NAMING_OPTIONS: Array<{
  id: OutputNamingPattern;
  label: string;
  description: string;
  icon: typeof Tag;
}> = [
  {
    id: 'append-tag',
    label: 'Append version tag',
    description: 'Labels target app and release clearly',
    icon: Tag,
  },
  {
    id: 'compact-tag',
    label: 'Append compact tag',
    description: 'Short version suffix for tidy folders',
    icon: FileCode2,
  },
  {
    id: 'keep-original',
    label: 'Keep original filename',
    description: 'Preserves exact name (browser may append (1))',
    icon: FileText,
  },
];

const AUTO_ZIP_OPTIONS: Array<{
  id: AutoZipThreshold;
  label: string;
  description: string;
  icon: typeof Archive;
}> = [
  {
    id: 'manual',
    label: 'Manual (Recommended)',
    description: 'Review detected versions and targets before exporting',
    icon: FileText,
  },
  {
    id: '3',
    label: 'Auto-ZIP on 3+ files',
    description: 'Automatically convert and package when 3 or more valid files drop',
    icon: Archive,
  },
  {
    id: '2',
    label: 'Auto-ZIP on 2+ files',
    description: 'Automatically convert and package when 2 or more valid files drop',
    icon: FolderArchive,
  },
];

export function SettingsModal({ settings, onUpdate, onReset, onClose }: SettingsModalProps) {
  const [draft, setDraft] = useState<ToneSyncSettings>(settings);
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, onClose);

  const previewFilename = buildOutputFileName('MMG.aep', 'aep', '2024', draft.namingPattern);

  const patchDraft = (patch: Partial<ToneSyncSettings>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = () => {
    onUpdate(draft);
    onClose();
  };

  const handleReset = () => {
    onReset();
    onClose();
  };

  return (
    <div
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ToneSync Settings"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="ts-modal-panel ts-surface-elevated flex max-h-[min(90dvh,720px)] w-full max-w-[540px] flex-col overflow-hidden rounded-[18px] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.07] px-5 pt-4 pb-3.5">
          <div>
            <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#F4F6FA]">
              Settings
            </h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-[#A1A8B5]">
              Saved locally in your browser for default targets, file naming, and batch workflow.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Close settings"
          >
            <X aria-hidden="true" className="ts-ico-close h-4 w-4" />
          </Button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* 1. Default Target Versions */}
          <section className="space-y-2.5">
            <h3 className="font-display text-[13px] font-semibold text-[#F4F6FA]">
              Default target versions
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#A1A8B5]">After Effects (.aep / .ffx)</span>
                <select
                  value={draft.defaultAeTarget}
                  onChange={(e) =>
                    patchDraft({ defaultAeTarget: e.target.value as 'auto' | AdobeVersionId })
                  }
                  className="h-10 w-full rounded-[9px] border border-white/[0.10] bg-[#101216] px-3 text-[13px] text-[#F4F6FA] transition-colors hover:border-white/[0.18]"
                >
                  <option value="auto">Auto (1 version below detected)</option>
                  {AE_VERSION_MAP.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#A1A8B5]">Premiere Pro (.prproj)</span>
                <select
                  value={draft.defaultPrTarget}
                  onChange={(e) =>
                    patchDraft({
                      defaultPrTarget: e.target.value as 'auto' | Exclude<AdobeVersionId, '2015.3'>,
                    })
                  }
                  className="h-10 w-full rounded-[9px] border border-white/[0.10] bg-[#101216] px-3 text-[13px] text-[#F4F6FA] transition-colors hover:border-white/[0.18]"
                >
                  <option value="auto">Auto (1 version below detected)</option>
                  {PR_VERSION_MAP.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* 2. Output File Naming Pattern */}
          <section className="space-y-2 border-t border-white/[0.07] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-[13px] font-semibold text-[#F4F6FA]">
                Output file naming
              </h3>
              <span className="font-mono rounded-md border border-white/[0.07] bg-[#101216] px-2 py-0.5 text-[11px] text-[#A1A8B5]">
                MMG.aep &rarr; <span className="text-[#F4F6FA]">{previewFilename}</span>
              </span>
            </div>

            <div className="space-y-1">
              {NAMING_OPTIONS.map((opt) => {
                const selected = draft.namingPattern === opt.id;
                const Icon = opt.icon;
                const sampleOut = buildOutputFileName('MMG.aep', 'aep', '2024', opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => patchDraft({ namingPattern: opt.id })}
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
                          selected ? 'text-[#62A8FF]' : 'text-[#6E7685]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium text-[#F4F6FA]">{opt.label}</div>
                        <div className="truncate text-[12px] text-[#A1A8B5]">
                          {opt.description} &middot;{' '}
                          <span className="font-mono text-[11.5px]">{sampleOut}</span>
                        </div>
                      </div>
                    </div>
                    {selected && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-[#62A8FF]" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Batch Export Behavior */}
          <section className="space-y-2 border-t border-white/[0.07] pt-4">
            <h3 className="font-display text-[13px] font-semibold text-[#F4F6FA]">
              Batch ZIP automation
            </h3>
            <div className="space-y-1">
              {AUTO_ZIP_OPTIONS.map((opt) => {
                const selected = draft.autoZipThreshold === opt.id;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => patchDraft({ autoZipThreshold: opt.id })}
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
                          selected ? 'text-[#62A8FF]' : 'text-[#6E7685]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium text-[#F4F6FA]">{opt.label}</div>
                        <div className="text-[12px] text-[#A1A8B5]">{opt.description}</div>
                      </div>
                    </div>
                    {selected && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-[#62A8FF]" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Workflow Preferences */}
          <section className="space-y-1.5 border-t border-white/[0.07] pt-4">
            <h3 className="font-display text-[13px] font-semibold text-[#F4F6FA]">
              Workflow preferences
            </h3>

            <ToggleOptionRow
              label="Show compatibility warnings"
              description="Display generation jump, legacy CC 2014, and ES6 alerts in the queue and version picker"
              checked={draft.showCompatibilityWarnings}
              onChange={(checked) => patchDraft({ showCompatibilityWarnings: checked })}
            />

            <ToggleOptionRow
              label="Instant auto-download (single file)"
              description="Convert and download immediately when a single valid file is dropped"
              checked={draft.instantSingleDownload}
              onChange={(checked) => patchDraft({ instantSingleDownload: checked })}
            />

            <ToggleOptionRow
              label="Strip XMP edit history by default"
              description="Trim <xmpMM:History> entries in .aep files to reduce output size"
              checked={draft.stripXmpHistoryByDefault}
              onChange={(checked) => patchDraft({ stripXmpHistoryByDefault: checked })}
            />

            <ToggleOptionRow
              label="Open Advanced Hex Debug by default"
              description="Start Project Inspector on the Advanced RIFX / XML diagnostics tab"
              checked={draft.expandHexDebugByDefault}
              onChange={(checked) => patchDraft({ expandHexDebugByDefault: checked })}
            />
          </section>
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-[#14171D] px-5 py-3.5">
          <Button variant="destructive" size="sm" onClick={handleReset} className="min-h-[38px] sm:min-h-0">
            <RotateCcw aria-hidden="true" className="ts-ico-spin-half h-3.5 w-3.5" />
            <span>Reset</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="md" onClick={onClose} className="min-h-[40px] sm:min-h-0">
              Cancel
            </Button>
            <Button variant="primary" size="md" onClick={handleSave} className="min-h-[40px] sm:min-h-0">
              Save Changes
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ToggleOptionRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[11px] px-3.5 py-2.5 text-left transition-colors duration-[130ms] hover:bg-white/[0.04]"
    >
      <div className="min-w-0">
        <div className="text-[13.5px] font-medium text-[#F4F6FA]">{label}</div>
        <div className="text-[12px] leading-snug text-[#A1A8B5]">{description}</div>
      </div>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-150 ${
          checked
            ? 'border-[#62A8FF]/60 bg-[#62A8FF]/30'
            : 'border-white/[0.12] bg-[#101216]'
        }`}
      >
        <span
          className={`h-3.5 w-3.5 rounded-full transition-transform duration-150 ${
            checked ? 'translate-x-[18px] bg-[#62A8FF]' : 'translate-x-[3px] bg-[#6E7685]'
          }`}
        />
      </span>
    </button>
  );
}
