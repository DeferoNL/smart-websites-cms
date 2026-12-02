import { ADMIN_ONLY_PERMISSIONS, BUILDER_PERMISSION_LABELS, PERMISSION_LABELS } from './roles.ts';

export const HELPDESK_URL = 'https://helpdesk.smart-websites.nl';
const KNOWN_PERMS: readonly string[] = [...PERMISSION_LABELS.map(([k]) => k), ...BUILDER_PERMISSION_LABELS.map(([k]) => k), ...ADMIN_ONLY_PERMISSIONS];

export type HelpdeskContext = { role: string; admin: boolean; perms: Record<string, boolean>; site: string; version: string };

/** Only role, rights, site address and CMS version: never names or e-mail addresses. Carried after '#' so it never reaches server logs or referrers. */
export function buildHelpdeskUrl(ctx: HelpdeskContext): string {
  const perms: Record<string, boolean> = {};
  for (const k of KNOWN_PERMS) perms[k] = ctx.admin || (!(ADMIN_ONLY_PERMISSIONS as readonly string[]).includes(k) && ctx.perms[k] === true);
  const payload = { v: 1, role: ctx.role.slice(0, 60), admin: ctx.admin, perms, site: ctx.site.slice(0, 200), version: ctx.version.slice(0, 20) };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${HELPDESK_URL}/assistent#ctx=${b64}`;
}
