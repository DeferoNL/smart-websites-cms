import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Copy, ExternalLink, Pencil, Plus, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@defero/smart-websites-cms/src/components/ui/button.tsx';
import { Input } from '@defero/smart-websites-cms/src/components/ui/input.tsx';
import { CMS_VERSION, CHANGELOG, compareVersions, latestSecurityVersion } from '@defero/smart-websites-cms/src/cms/version.ts';
import { CMS_CONFIG } from '@defero/smart-websites-cms/src/cms/config.ts';
import { MANUAL_SITE_VERSION, siteStatus, statsSchema, type SiteStatus, type SiteStats } from '@defero/smart-websites-cms/src/cms/site-report.ts';
import { updatePrompt } from '@defero/smart-websites-cms/src/cms/update-prompt.ts';
import { needsMfa } from '@defero/smart-websites-cms/src/cms/TwoFactor.tsx';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { addClientSite, issueSiteTicket } from '@defero/smart-websites-cms/src/lib/sso.functions.ts';
import { compareClientSites } from '@defero/smart-websites-cms/src/lib/client-site-order.ts';

export const Route = createFileRoute('/smart-websites_/sites')({
  ssr: false,
  head: () => ({
    meta: [
      { title: 'Smart Websites | Overzicht klantwebsites' },
      { name: 'description', content: 'Centraal overzicht van versies, updates en gebruikers van alle klantwebsites.' },
      { property: 'og:title', content: 'Smart Websites | Overzicht klantwebsites' },
      { property: 'og:description', content: 'Status van alle klantwebsites in één overzicht.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: SitesOverview,
});

type Row = { host: string; site_name: string | null; version: string; last_seen: string; stats: SiteStats | null; status: SiteStatus };
const LABEL: Record<SiteStatus, string> = { ok: 'Actueel', update: 'Update beschikbaar', security: 'Beveiligingsupdate nodig', silent: 'Geeft niets meer door' };
const TONE: Record<SiteStatus, string> = { ok: 'text-success', update: 'text-unpublished', security: 'text-destructive', silent: 'text-muted-foreground' };

function SitesOverview() {
  const [state, setState] = useState<'loading' | 'denied' | 'ready'>('loading');
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<SiteStatus | 'all'>('all');
  const [copied, setCopied] = useState(false);
  const sec = latestSecurityVersion(CHANGELOG);
  const issue = useServerFn(issueSiteTicket);
  const [opening, setOpening] = useState<string | null>(null);
  const add = useServerFn(addClientSite);
  const [adding, setAdding] = useState(false);
  const [newHost, setNewHost] = useState('');
  const [newName, setNewName] = useState('');
  const submitAdd = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const r = await add({ data: { host: newHost, name: newName } });
      toast.success(r.added ? 'Website toegevoegd.' : 'Deze website stond al in het overzicht.');
      setNewHost(''); setNewName(''); setAdding(false); void load();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Toevoegen mislukt.'); }
  };
  const manage = async (host: string) => {
    const tab = window.open('about:blank', '_blank');
    setOpening(host);
    try {
      const { url } = await issue({ data: { host } });
      if (tab) tab.location.href = url; else window.location.href = url;
    } catch (e) { tab?.close(); toast.error(e instanceof Error ? e.message : 'Centraal inloggen mislukt.'); }
    finally { setOpening(null); }
  };

  const load = async () => {
    setState('loading');
    // The overview is a Master screen; on a client website it stays closed even for that site's own administrator.
    if (!(CMS_CONFIG.masterHosts as readonly string[]).includes(window.location.host)) { setState('denied'); return; }
    const { data: u } = await supabase.auth.getUser();
    if (!u.user || (await needsMfa())) { setState('denied'); return; }
    const { data: admin } = await supabase.rpc('has_role', { _user_id: u.user.id, _role: 'admin' });
    if (!admin) { setState('denied'); return; }
    const { data } = await supabase.from('cms_client_sites').select('host, site_name, version, last_seen, stats').order('host');
    setRows((data ?? []).map(r => {
      const p = statsSchema.safeParse(r.stats);
      return { ...r, stats: p.success ? p.data : null, status: siteStatus(r.version, r.last_seen, CMS_VERSION, sec) };
    }));
    setState('ready');
  };
  useEffect(() => { void load(); }, []);

  const counts = useMemo(() => {
    const c = { all: rows.length, ok: 0, update: 0, security: 0, silent: 0 };
    rows.forEach(r => { c[r.status]++; });
    return c;
  }, [rows]);
  const shown = rows.filter(r => (filter === 'all' || r.status === filter) && `${r.site_name ?? ''} ${r.host}`.toLowerCase().includes(q.toLowerCase())).sort(compareClientSites);
  const copy = () => void navigator.clipboard.writeText(updatePrompt()).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  const date = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('nl-NL') : '–');

  return (
    <div className="dark sw-admin min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link to="/smart-websites" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Terug naar beheer</Link>
            <h1 className="mt-2 text-2xl font-semibold">Klantwebsites</h1>
            <p className="text-sm text-muted-foreground">Nieuwste versie {CMS_VERSION}{sec ? ` · minimaal veilige versie ${sec}` : ''}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setAdding(a => !a)}><Plus className="mr-1 h-4 w-4" />Website toevoegen</Button>
            <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="mr-1 h-4 w-4" />Vernieuwen</Button>
            <Button variant="outline" size="sm" onClick={copy}><Copy className="mr-1 h-4 w-4" />{copied ? 'Gekopieerd' : 'Kopieer update-opdracht'}</Button>
          </div>
        </header>

        {state === 'loading' && <p className="text-muted-foreground">Laden…</p>}
        {state === 'denied' && <p>Alleen een beheerder van de Master kan dit overzicht bekijken. <Link to="/smart-websites" className="underline">Inloggen</Link></p>}
        {state === 'ready' && (
          <>
            {adding && (
              <form onSubmit={e => void submitAdd(e)} className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-4">
                <label className="grid gap-1 text-xs text-muted-foreground">Domein<Input required placeholder="voorbeeld.nl" value={newHost} onChange={e => setNewHost(e.target.value)} className="w-64" /></label>
                <label className="grid gap-1 text-xs text-muted-foreground">Naam (optioneel)<Input placeholder="Naam van de website" value={newName} onChange={e => setNewName(e.target.value)} className="w-64" /></label>
                <Button type="submit" size="sm">Toevoegen</Button>
                <p className="w-full text-xs text-muted-foreground">Bewerken werkt zodra de website minimaal CMS 3.1.0 heeft; de eerste melding van de website vult de versie en gegevens aan.</p>
              </form>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(['all', 'ok', 'update', 'security', 'silent'] as const).map(k => (
                <button key={k} type="button" onClick={() => setFilter(k)}
                  className={`rounded-lg border p-4 text-left transition-colors ${filter === k ? 'border-cms-brand bg-cms-brand/10' : 'border-border hover:bg-muted/40'}`}>
                  <p className="text-xs text-muted-foreground">{k === 'all' ? 'Totaal' : LABEL[k]}</p>
                  <p className={`text-2xl font-semibold ${k === 'all' ? '' : TONE[k]}`}>{counts[k]}</p>
                </button>
              ))}
            </div>
            <Input placeholder="Zoek op naam of adres" value={q} onChange={e => setQ(e.target.value)} className="max-w-sm" />
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[960px] table-fixed text-sm">
                <colgroup>
                  <col className="w-[30%]" />
                  <col className="w-[9%]" />
                  <col className="w-[19%]" />
                  <col className="w-[9%]" />
                  <col className="w-[8%]" />
                  <col className="w-[13%]" />
                  <col className="w-[12%]" />
                </colgroup>
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>{['Website', 'Versie', 'Status', 'Gebruikers', 'Zonder 2FA', 'Laatst gepubliceerd', 'Ongelezen formulieren'].map((h, i) => <th key={h} scope="col" className={`px-3 py-3 font-medium ${i >= 3 ? 'text-center' : 'text-left'}`}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {shown.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">Geen websites gevonden.</td></tr>}
                  {shown.map(r => {
                    const s = r.stats;
                    return (
                      <tr key={r.host} className="border-t border-border align-middle">
                        <td className="space-y-2 px-3 py-4">
                          <div className="space-y-1">
                            <p className="break-words font-medium">{r.site_name || r.host}</p>
                            <a href={`https://${r.host}`} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><span className="break-all">{r.host}</span><ExternalLink className="h-3 w-3 shrink-0" /></a>
                          </div>
                          <div className="flex items-center gap-3">
                            <Button size="sm" disabled={opening === r.host || (r.version !== MANUAL_SITE_VERSION && compareVersions(r.version, '3.1.0') < 0)} title={r.version === MANUAL_SITE_VERSION ? 'Handmatig toegevoegd: werkt als de website minimaal CMS 3.1.0 heeft' : compareVersions(r.version, '3.1.0') < 0 ? 'Werk deze website eerst bij naar CMS 3.1.0 of hoger' : undefined} className="cms-go" onClick={() => void manage(r.host)} aria-label={`${r.site_name || r.host} bewerken als Defero-beheerder`}><Pencil className="h-3 w-3" />{opening === r.host ? 'Bezig…' : 'Bewerken'}</Button>
                            <a href={`https://${r.host}/smart-websites`} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground underline">inlogscherm</a>
                          </div>
                        </td>
                        <td className="px-3 py-2 font-medium">{r.version === MANUAL_SITE_VERSION ? <span className="text-muted-foreground">Nog niet aangemeld</span> : r.version}</td>
                        <td className={`px-3 py-2 font-semibold ${TONE[r.status]}`}>{LABEL[r.status]}</td>
                        {s ? (
                          <>
                            <td className="px-3 py-2 text-center tabular-nums">{s.users}</td>
                            <td className={`px-3 py-2 text-center tabular-nums ${s.no_2fa > 0 ? 'font-semibold text-unpublished' : ''}`}>{s.no_2fa}</td>
                            <td className="whitespace-nowrap px-3 py-2 text-center tabular-nums">{date(s.last_publish)}</td>
                            <td className={`px-3 py-2 text-center tabular-nums ${s.unread_forms > 0 ? 'font-semibold' : ''}`}>{s.unread_forms}</td>
                          </>
                        ) : <td colSpan={4} className="px-3 py-2 text-center text-muted-foreground">Meer gegevens na update naar 3.0.0</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
