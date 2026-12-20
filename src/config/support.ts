export const SOCIABUZZ_DONATE_URL = 'https://sociabuzz.com/tfbagas/tribe';
export const SOCIABUZZ_SHOP_URL = 'https://sociabuzz.com/tfbagas/shop';

export interface ValuePillar {
  title: string;
  description: string;
}

export const SUPPORT_VALUE_PILLARS: readonly ValuePillar[] = [
  {
    title: 'Local & Zero Paywalls',
    description: 'Process projects locally in browser memory without subscriptions or uploads.',
  },
  {
    title: 'Open & Ad-Free',
    description: 'No intrusive popups, no tracking, no accounts required.',
  },
  {
    title: 'Fuel Future Tools',
    description: 'Directly supports updates for ToneSync, ToneBench, and ToneCaption.',
  },
];

export const SUPPORT_DISMISS_SESSION_KEY = 'tonesync.support.dismissedSession';

export function shouldShowSupportBanner(
  conversionCount: number,
  dismissedForSession: boolean
): boolean {
  if (dismissedForSession || conversionCount <= 0) return false;
  // Show on the 1st conversion, then every 3rd conversion thereafter (1, 4, 7, 10...)
  return conversionCount === 1 || (conversionCount - 1) % 3 === 0;
}

export function isSupportDismissedForSession(storage?: Pick<Storage, 'getItem'>): boolean {
  try {
    const s = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : undefined);
    return s?.getItem(SUPPORT_DISMISS_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissSupportForSession(storage?: Pick<Storage, 'setItem'>): void {
  try {
    const s = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : undefined);
    s?.setItem(SUPPORT_DISMISS_SESSION_KEY, '1');
  } catch {
    // Ignore sessionStorage errors in restricted environments
  }
}
