/** The one profile the game works with, and when it is written down. */
import { fresh, fromV1, repair, type Profile } from './profile';
import { turnPages } from './rewards';

const KEY = 'stellar-drop-save-v2';
/** Version 1 of the game. Read once, never changed, so going back to it stays possible. */
const OLD_KEY = 'stellar-drop-save-v1';

function read(key: string): unknown {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function load(): Profile {
  const now = read(KEY);
  if (now) return repair(now);
  const old = read(OLD_KEY);
  return old ? fromV1(old) : fresh();
}

export const profile: Profile = load();

let timer = 0;

/** Writes the profile soon; many calls in a row become one write. */
export function save() {
  if (!timer) timer = window.setTimeout(saveNow, 400);
}

export function saveNow() {
  clearTimeout(timer);
  timer = 0;
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* storage is full or blocked: keep playing */
  }
}

export function resetProgress() {
  const keep = profile.settings;
  Object.assign(profile, fresh(), { settings: keep });
  turnPages(profile);
  saveNow();
}

window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => document.hidden && saveNow());
