import { useState } from 'react';
import {
  Archive,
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
    id: '2',
    label: '2+ files',
    description: 'Auto-package into a .ZIP when 2 or more files drop',
    icon: FolderArchive,
  },
  {
    id: '3',
    label: '3+ files',
    description: 'Auto-package into a .ZIP when 3 or more files drop',
    icon: Archive,
  },
  {
    id: 'manual',
    label: 'Manual ZIP',
    description: 'Always wait for Convert All or single Convert clicks',
    icon: FileText,
  },
];

export function SettingsModal({ settings, onUpdate, onReset, onClose }: SettingsModalProps) {
  const [draft, setDraft] = useState<ToneSyncSettings>(settings);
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
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="ToneSync Settings"
      onClick={onClose}
    >
      <div
        className="ts-modal-panel flex max-h-[88vh] w-full max-w-[520px] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#18191D] shadow-[0_24px_64px_rgba(0,0,0,0.78)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#F3F4F6]">Settings</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[#8E929F]">
              Saved locally in your browser for default targets, output naming, and batch behavior.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Close settings"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-2">
          {/* 1. Default Target Versions */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-medium text-[#CBD5E1]">Default target versions</h3>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[12px] text-[#8E929F]">After Effects (.aep / .ffx)</span>
                <select
                  value={draft.defaultAeTarget}
                  onChange={(e) =>
                    patchDraft({ defaultAeTarget: e.target.value as 'auto' | AdobeVersionId })
                  }
                  className="h-9 w-full rounded-lg border border-white/[0.09] bg-[#121317] px-3 text-xs text-[#F3F4F6]"
                >
                  <option value="auto">Auto (1 version below detected)</option>
                  {AE_VERSION_MAP.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[12px] text-[#8E929F]">Premiere Pro (.prproj)</span>
                <select
                  value={draft.defaultPrTarget}
                  onChange={(e) =>
                    patchDraft({
                      defaultPrTarget: e.target.value as 'auto' | Exclude<AdobeVersionId, '2015.3'>,
                    })
                  }
                  className="h-9 w-full rounded-lg border border-white/[0.09] bg-[#121317] px-3 text-xs text-[#F3F4F6]"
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

          {/* 2. Output File Naming Pattern (Matte Radio Rows with White Dot) */}
          <section className="space-y-2 border-t border-white/[0.07] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-[#CBD5E1]">Output file naming</h3>
              <span className="font-tech-compact rounded-md bg-[#121317] px-2 py-0.5 text-[11px] text-[#8E929F]">
                MMG.aep &rarr; <span className="text-[#F3F4F6]">{previewFilename}</span>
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
                        <div className="text-[14px] font-medium text-[#F3F4F6]">{opt.label}</div>
                        <div className="truncate text-[12.5px] text-[#8E929F]">
                          {opt.description} &middot;{' '}
                          <span className="font-tech-compact text-[11.5px]">{sampleOut}</span>
                        </div>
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
          </section>

          {/* 3. Auto-ZIP Batch Threshold */}
          <section className="space-y-2 border-t border-white/[0.07] pt-4">
            <h3 className="text-xs font-medium text-[#CBD5E1]">Auto-ZIP batch threshold</h3>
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
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors duration-[140ms] ${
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
                        <div className="text-[14px] font-medium text-[#F3F4F6]">{opt.label}</div>
                        <div className="truncate text-[12.5px] text-[#8E929F]">
                          {opt.description}
                        </div>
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
          </section>

          {/* 4. Automation & Inspector Toggles */}
          <section className="space-y-1.5 border-t border-white/[0.07] pt-4">
            <h3 className="text-xs font-medium text-[#CBD5E1]">Workflow preferences</h3>

            <ToggleOptionRow
              label="Instant auto-download (single file)"
              description="Patch and download immediately when one file is dropped"
              checked={draft.instantSingleDownload}
              onChange={(checked) => patchDraft({ instantSingleDownload: checked })}
            />

            <ToggleOptionRow
              label="Show compatibility warnings"
              description="Highlight AE 2023+ Track Matte and Legacy CC 2014 ES6 alerts"
              checked={draft.showCompatibilityWarnings}
              onChange={(checked) => patchDraft({ showCompatibilityWarnings: checked })}
            />

            <ToggleOptionRow
              label="Strip XMP edit history by default"
              description="Trim <xmpMM:History> logs in .aep files to reduce output size"
              checked={draft.stripXmpHistoryByDefault}
              onChange={(checked) => patchDraft({ stripXmpHistoryByDefault: checked })}
            />

            <ToggleOptionRow
              label="Open Hex Debug tab by default"
              description="Start Project Inspector on the RIFX / XML Hex Debug audit view"
              checked={draft.expandHexDebugByDefault}
              onChange={(checked) => patchDraft({ expandHexDebugByDefault: checked })}
            />
          </section>
        </div>

        {/* Bottom-Right Aligned Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.07] px-5 py-3.5">
          <Button variant="destructive" size="sm" onClick={handleReset}>
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Reset</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" size="md" onClick={handleSave}>
              Save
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
      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors duration-[140ms] ${
        checked ? 'bg-[#25262C]' : 'bg-transparent hover:bg-white/[0.04]'
      }`}
    >
      <div className="min-w-0">
        <div className="text-[13.5px] font-medium text-[#F3F4F6]">{label}</div>
        <div className="truncate text-[12px] text-[#8E929F]">{description}</div>
      </div>
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-[#F3F4F6]' : 'bg-white/[0.16]'
        }`}
      />
    </button>
  );
}
