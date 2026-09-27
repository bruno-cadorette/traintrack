/**
 * Verbose drag and reducer tracing. Off by default: logging on every cell the
 * finger crosses is slow enough in dev builds to make drawing feel laggy.
 */
export const DEBUG_DRAG = false;

/**
 * Free tickets added to the shop balance in dev builds, to try items without
 * earning them. Never applies to release builds or tests; set to 0 to turn off.
 */
export const DEBUG_BONUS_TICKETS = 100_000;

export function debugBonusTickets(): number {
  return __DEV__ && process.env.NODE_ENV !== 'test' ? DEBUG_BONUS_TICKETS : 0;
}
