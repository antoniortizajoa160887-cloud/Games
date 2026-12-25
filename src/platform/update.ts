/** Looks for a newer APK on the GitHub release that the build publishes. */
import { sound } from '../audio/audio';
import { t } from '../i18n';
import { openSheet } from '../ui/app';
import { h, pic } from '../ui/dom';
import { btn } from '../ui/parts';
import { isNative, openOutside } from './native';

declare const __BUILD_ID__: string;
declare const __APP_VERSION__: string;
declare const __BUILD_RUN__: number;
/** The id of the build that is running (see vite.config.ts). */
export const BUILD_ID = __BUILD_ID__;
export const APP_VERSION = __APP_VERSION__;
/** The number of the GitHub build that made this APK, 0 for a build made by hand. */
export const BUILD_RUN = __BUILD_RUN__;

const REPO = 'antoniortizajoa160887-cloud/Games';
export const RELEASE_PAGE = `https://github.com/${REPO}/releases/tag/apk-latest`;
const RELEASE = `https://api.github.com/repos/${REPO}/releases/tags/apk-latest`;
const EVERY = 30 * 60 * 1000;

export interface Latest { build: string; run: number; download: string }

/** Reads the build id and the APK link out of the release. */
export function readRelease(rel: { body?: string | null; assets?: { name: string; browser_download_url: string }[] }): Latest | null {
  const build = /build:\s*([0-9a-f]+)/.exec(rel.body ?? '')?.[1];
  const run = Number(/run (\d+)/.exec(rel.body ?? '')?.[1] ?? Infinity);
  const apk = rel.assets?.find(a => a.name.endsWith('.apk'));
  return build && apk ? { build, run, download: apk.browser_download_url } : null;
}

/** Only a later build counts: Android would refuse to install an older one over this one. */
export const isNewer = (l: Latest, build = BUILD_ID, run = BUILD_RUN) => l.build !== build && l.run > run;

let shown = false;
let last = 0;

function tell(latest: Latest) {
  if (shown) return;
  shown = true;
  sound.play('goal');
  const s = openSheet({
    title: t('update.title'),
    body: [h('div', { class: 'tippic tall' }, pic('luma/show')), h('p', { class: 'big' }, t('update.text'))],
    foot: [btn(t('update.later'), () => s.close(), 'white slim'), btn(t('update.get'), () => {
      openOutside(latest.download);
      s.close();
    }, 'gold glow')],
  });
}

export async function checkForUpdate(force = false): Promise<'new' | 'same' | 'unknown'> {
  if (!force && (shown || !navigator.onLine || Date.now() - last < 60_000 || document.querySelector('#app.playing'))) return 'unknown';
  last = Date.now();
  try {
    const r = await fetch(RELEASE, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return 'unknown';
    const latest = readRelease(await r.json());
    if (!latest) return 'unknown';
    if (!isNewer(latest)) return 'same';
    if (force) shown = false;
    tell(latest);
    return 'new';
  } catch {
    return 'unknown'; // offline, or asked too often: try again later
  }
}

/** Checks at the start, now and then, and when the game comes back to the front. Only in the Android app. */
export function watchForUpdates() {
  if (import.meta.env.DEV || !isNative) return;
  setTimeout(() => void checkForUpdate(), 4000);
  window.setInterval(() => void checkForUpdate(), EVERY);
  document.addEventListener('visibilitychange', () => !document.hidden && void checkForUpdate());
}
