import { expect, test } from 'vitest';
import { isNewer, readRelease } from '../src/platform/update';

const rel = (body: string) => ({ body, assets: [{ name: 'notes.txt', browser_download_url: 'x' }, { name: 'stellar-drop.apk', browser_download_url: 'https://example.com/stellar-drop.apk' }] });

test('reads the build and the link out of a release', () => {
  expect(readRelease(rel('build: 7ba55d641e8b (run 12, 166859f)'))).toEqual({ build: '7ba55d641e8b', run: 12, download: 'https://example.com/stellar-drop.apk' });
  expect(readRelease(rel('nothing here'))).toBeNull();
  expect(readRelease({ body: 'build: abc', assets: [] })).toBeNull();
});

test('only a later build with other code is offered', () => {
  const l = { build: 'bbb', run: 12, download: '' };
  expect(isNewer(l, 'aaa', 11)).toBe(true);
  expect(isNewer(l, 'bbb', 11)).toBe(false);
  // a preview may be newer than the released one
  expect(isNewer(l, 'aaa', 12)).toBe(false);
  expect(isNewer(l, 'aaa', 15)).toBe(false);
});
