/** Does something as soon as there is nothing else to do, but not much later than after `ms`. */
export function idle(f: () => void, ms: number) {
  if (window.requestIdleCallback) window.requestIdleCallback(f, { timeout: ms });
  else setTimeout(f, 30);
}
