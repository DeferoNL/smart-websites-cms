// Throttle for the automatic announcement of a client site to the master. Browser- and server-safe.
export const ANNOUNCE_INTERVAL_MS = 60 * 60 * 1000;

export function announceDue(lastAt: number | null, now: number): boolean {
  return lastAt === null || now - lastAt >= ANNOUNCE_INTERVAL_MS || now < lastAt;
}
