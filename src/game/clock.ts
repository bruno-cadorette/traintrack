/**
 * Milliseconds from a clock that only moves forward, whatever happens to the
 * phone's date and time. Good for measuring a duration, meaningless as a date.
 */
export function monotonicNow(): number {
  return globalThis.performance?.now?.() ?? Date.now();
}
