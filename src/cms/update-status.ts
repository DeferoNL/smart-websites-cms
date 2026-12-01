import { CMS_CONFIG } from './config.ts';
import { compareVersions } from './version.ts';

const MASTER_PROJECT_ID = '163c7967-d238-4f84-b24c-278935268606';

/** True on the Master itself: its published host, its preview hosts, or the editor preview. */
export function isMasterHost(host: string): boolean {
  const masterHost = new URL(CMS_CONFIG.masterUrl).host;
  const slug = masterHost.split('.')[0] ?? '';
  return host === masterHost || host.includes(MASTER_PROJECT_ID) || (slug !== '' && host.startsWith(`preview--${slug}.`));
}

export type UpdateStatus = 'master-live' | 'master-unpublished' | 'master-stale' | 'up-to-date' | 'update';

/** running = version of the code on this page; latest = version the published Master reports. */
export function updateStatus(master: boolean, running: string, latest: string): UpdateStatus {
  const c = compareVersions(running, latest);
  if (master) return c > 0 ? 'master-unpublished' : c < 0 ? 'master-stale' : 'master-live';
  return c >= 0 ? 'up-to-date' : 'update';
}
