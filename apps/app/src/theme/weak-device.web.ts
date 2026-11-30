/** The browser or the OS asked for less transparency. */
export function isWeakDevice(): boolean {
  return typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(prefers-reduced-transparency: reduce)').matches;
}
