type NamedSite = { site_name: string | null; host: string };

export function compareClientSites(a: NamedSite, b: NamedSite): number {
  return (a.site_name?.trim() || a.host).localeCompare(b.site_name?.trim() || b.host, 'nl', { sensitivity: 'base', numeric: true })
    || a.host.localeCompare(b.host, 'nl', { sensitivity: 'base', numeric: true });
}