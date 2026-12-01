import { createServerFn } from '@tanstack/react-start';
import { CMS_CONFIG } from '../cms/config.ts';
import { type ChangelogEntry } from '../cms/version.ts';
import { announceDue } from '../cms/master-announce.ts';
import { reportToMaster } from './version.server.ts';

// Fetches the master's latest version server-side (8s timeout) and reports this site's host,
// installed version and numeric stats (POST, per-site token). Falls back to a plain GET.
export const getMasterVersion = createServerFn({ method: 'GET' }).handler(async () => {
  try {
    const endpoint = `${CMS_CONFIG.masterUrl}/api/public/cms-version`;
    let res = await reportToMaster();
    if (!res) res = await fetch(endpoint, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!res.ok) return { ok: false as const, error: 'Master niet bereikbaar.' };
    const j = (await res.json()) as { version?: unknown; changelog?: unknown };
    if (typeof j.version !== 'string' || !Array.isArray(j.changelog)) return { ok: false as const, error: 'Onverwacht antwoord van de master.' };
    return { ok: true as const, version: j.version, changelog: (j.changelog as ChangelogEntry[]).slice(0, 20) };
  } catch {
    return { ok: false as const, error: 'Master niet bereikbaar.' };
  }
});

let lastAnnounce: number | null = null;

/**
 * Called when /smart-websites opens (also signed out): registers this site in the master's
 * overview so Defero can open it via "Bewerken" without a local admin. Best-effort, hourly per
 * server instance; returns nothing private.
 * Only performs the first registration; later reports come from the staff Updates check.
 */
export const announceToMaster = createServerFn({ method: 'POST' }).handler(async () => {
  const now = Date.now();
  if (!announceDue(lastAnnounce, now)) return { ok: true };
  lastAnnounce = now;
  const res = await reportToMaster({ onlyIfUnregistered: true });
  return { ok: Boolean(res) };
});
