export const ADMIN_ROLE = 'admin';
export const PERMISSION_LABELS = [
  ['text', 'Teksten, links en knoppen wijzigen'], ['images', "Foto's wijzigen en uploaden"],
  ['forms', 'Formulierinzendingen beheren'], ['stats', 'Statistieken bekijken'],
  ['blocks', 'Blokken verschuiven, dupliceren en invoegen'], ['translate', 'Vertalingen bewerken'],
  ['activity', 'Activiteit bekijken'], ['pages', "Pagina's en structuur beheren"],
  ['settings', 'Site-instellingen wijzigen'], ['backups', 'Back-ups maken'],
] as const;
export const BUILDER_PERMISSION_LABELS = [['buttonColors', 'Knopkleuren aanpassen'], ['restore', 'Back-ups terugzetten']] as const;
export const ADMIN_ONLY_PERMISSIONS = ['users', 'dns', 'updates'] as const;
export function defaultRolePermissions(key: string): Record<string, boolean> {
  const advanced = key === 'webbuilder' || key === 'advanced';
  return { text: true, images: true, forms: true, stats: true, blocks: advanced, translate: advanced,
    activity: advanced, pages: key === 'webbuilder', settings: key === 'webbuilder', backups: key === 'webbuilder',
    users: false, dns: false, updates: false, restore: key === 'webbuilder', buttonColors: key === 'webbuilder' };
}
export function rolePermissionAllowed(admin: boolean, perms: Record<string, boolean>, key: string) {
  return admin || (!ADMIN_ONLY_PERMISSIONS.some(p => p === key) && Boolean(perms[key]));
}
export type CmsRoleProfile = { id: string; name: string; perms: Record<string, boolean>; system_key: string | null; overrides?: Record<string, boolean> | null };
/** Website-specific deviations from a standard role; exclusive rights are never overridable. */
export const OVERRIDABLE_PERMISSIONS = ['text', 'images', 'forms', 'stats', 'blocks', 'translate', 'activity', 'pages', 'settings', 'backups'] as const;
export function standardRolePermissions(key: string, overrides?: Record<string, boolean> | null): Record<string, boolean> {
  const out = defaultRolePermissions(key);
  for (const [k, v] of Object.entries(overrides ?? {})) if ((OVERRIDABLE_PERMISSIONS as readonly string[]).includes(k)) out[k] = v;
  return out;
}
/** Returns the new overrides after toggling one right; null when the role matches the standard again. */
export function nextOverrides(key: string, overrides: Record<string, boolean> | null | undefined, perm: string, value: boolean): Record<string, boolean> | null {
  if (!(OVERRIDABLE_PERMISSIONS as readonly string[]).includes(perm)) return overrides && Object.keys(overrides).length ? overrides : null;
  const next = { ...(overrides ?? {}) };
  if (defaultRolePermissions(key)[perm] === value) delete next[perm]; else next[perm] = value;
  return Object.keys(next).length ? next : null;
}
export function roleAssignment(value: string) {
  if (!value) throw new Error('Kies een rol.');
  return value === ADMIN_ROLE ? { role: 'admin' as const, cmsRoleId: null } : { role: 'editor' as const, cmsRoleId: value };
}