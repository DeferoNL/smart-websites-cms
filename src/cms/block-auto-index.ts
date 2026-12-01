// Decides when the dashboard indexes the site's blocks automatically. Browser- and server-safe.
export const autoIndexMarkerKey = (host: string) => `sw-blocks-auto-indexed:${host.toLowerCase()}`;

/** Only when no indexed block exists yet and this browser never auto-indexed this site (deleted blocks stay deleted). */
export function blocksAutoIndexDue(indexedCount: number, marker: string | null): boolean {
  return indexedCount === 0 && !marker;
}
