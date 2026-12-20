import { useCallback, useEffect, useState } from 'react';
import {
  type AdobeVersionId,
  type OutputNamingPattern,
  type SupportedFileKind,
  getDefaultTargetVersion,
} from '../lib/converters/index.ts';

export type AutoZipThreshold = '2' | '3' | 'manual';

export interface ToneSyncSettings {
  defaultAeTarget: 'auto' | AdobeVersionId;
  defaultPrTarget: 'auto' | Exclude<AdobeVersionId, '2015.3'>;
  namingPattern: OutputNamingPattern;
  instantSingleDownload: boolean;
  autoZipThreshold: AutoZipThreshold;
  showCompatibilityWarnings: boolean;
  expandHexDebugByDefault: boolean;
  stripXmpHistoryByDefault: boolean;
}

export const SETTINGS_STORAGE_KEY = 'tonesync.settings.v1';

export const DEFAULT_SETTINGS: ToneSyncSettings = {
  defaultAeTarget: 'auto',
  defaultPrTarget: 'auto',
  namingPattern: 'append-tag',
  instantSingleDownload: false,
  autoZipThreshold: 'manual',
  showCompatibilityWarnings: true,
  expandHexDebugByDefault: false,
  stripXmpHistoryByDefault: false,
};

export function loadStoredSettings(storage?: Pick<Storage, 'getItem'>): ToneSyncSettings {
  try {
    const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!targetStorage) return { ...DEFAULT_SETTINGS };
    const raw = targetStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ToneSyncSettings>;
    return {
      defaultAeTarget: parsed.defaultAeTarget ?? DEFAULT_SETTINGS.defaultAeTarget,
      defaultPrTarget: parsed.defaultPrTarget ?? DEFAULT_SETTINGS.defaultPrTarget,
      namingPattern:
        parsed.namingPattern === 'append-tag' ||
        parsed.namingPattern === 'compact-tag' ||
        parsed.namingPattern === 'keep-original'
          ? parsed.namingPattern
          : DEFAULT_SETTINGS.namingPattern,
      instantSingleDownload:
        typeof parsed.instantSingleDownload === 'boolean'
          ? parsed.instantSingleDownload
          : DEFAULT_SETTINGS.instantSingleDownload,
      autoZipThreshold:
        parsed.autoZipThreshold === '2' ||
        parsed.autoZipThreshold === '3' ||
        parsed.autoZipThreshold === 'manual'
          ? parsed.autoZipThreshold
          : DEFAULT_SETTINGS.autoZipThreshold,
      showCompatibilityWarnings:
        typeof parsed.showCompatibilityWarnings === 'boolean'
          ? parsed.showCompatibilityWarnings
          : DEFAULT_SETTINGS.showCompatibilityWarnings,
      expandHexDebugByDefault:
        typeof parsed.expandHexDebugByDefault === 'boolean'
          ? parsed.expandHexDebugByDefault
          : DEFAULT_SETTINGS.expandHexDebugByDefault,
      stripXmpHistoryByDefault:
        typeof parsed.stripXmpHistoryByDefault === 'boolean'
          ? parsed.stripXmpHistoryByDefault
          : DEFAULT_SETTINGS.stripXmpHistoryByDefault,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveStoredSettings(
  settings: ToneSyncSettings,
  storage?: Pick<Storage, 'setItem'>
): void {
  try {
    const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!targetStorage) return;
    targetStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-browsing write errors
  }
}

export function resolveInitialTargetVersion(
  kind: SupportedFileKind,
  detectedVersionId: AdobeVersionId | null,
  settings: ToneSyncSettings
): AdobeVersionId {
  if (kind === 'prproj') {
    return settings.defaultPrTarget !== 'auto'
      ? settings.defaultPrTarget
      : getDefaultTargetVersion('prproj', detectedVersionId);
  }
  return settings.defaultAeTarget !== 'auto'
    ? settings.defaultAeTarget
    : getDefaultTargetVersion(kind, detectedVersionId);
}

export function useSettings() {
  const [settings, setSettings] = useState<ToneSyncSettings>(() => loadStoredSettings());

  useEffect(() => {
    saveStoredSettings(settings);
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<ToneSyncSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings({ ...DEFAULT_SETTINGS });
  }, []);

  return {
    settings,
    updateSettings,
    resetSettings,
  };
}
