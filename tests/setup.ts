// The few browser things that the save file and the texts look at when they load.
const box = new Map<string, string>();
Object.assign(globalThis, {
  window: Object.assign(globalThis, { addEventListener: () => {}, removeEventListener: () => {} }),
  document: { addEventListener: () => {}, hidden: false, querySelector: () => null },
  localStorage: {
    getItem: (k: string) => box.get(k) ?? null,
    setItem: (k: string, v: string) => void box.set(k, v),
    removeItem: (k: string) => void box.delete(k),
    clear: () => box.clear(),
  },
});
