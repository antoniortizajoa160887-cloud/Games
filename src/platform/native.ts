/** The few things that only exist inside the Android app. */
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { profile } from '../save/store';

export const isNative = Capacitor.isNativePlatform();

type Buzz = 'tick' | 'light' | 'medium' | 'heavy';
const STYLE = { light: ImpactStyle.Light, medium: ImpactStyle.Medium, heavy: ImpactStyle.Heavy };
const MS = { tick: 6, light: 12, medium: 22, heavy: 45 };
let last = 0;

export function buzz(kind: Buzz) {
  if (!profile.settings.vibration) return;
  const now = performance.now();
  // quick chains would turn into one long rattle
  if (now - last < 60 && kind !== 'heavy') return;
  last = now;
  if (isNative) {
    if (kind === 'tick') void Haptics.selectionChanged().catch(() => {});
    else void Haptics.impact({ style: STYLE[kind] }).catch(() => {});
  } else if (navigator.userActivation?.hasBeenActive) {
    try {
      navigator.vibrate?.(MS[kind]);
    } catch {
      /* not allowed here */
    }
  }
}

/** Calls `back` for the phone's back button. It returns false when there is nothing left to go back to. */
export function onBack(back: () => boolean) {
  if (isNative) {
    void App.addListener('backButton', () => {
      if (!back()) void App.minimizeApp();
    });
  }
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') back();
  });
}

/** Opens a page in the phone's browser. */
export function openOutside(url: string) {
  window.open(url, '_blank', 'noopener');
}
