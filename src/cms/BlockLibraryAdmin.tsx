import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '../components/ui/button.tsx';
import { Input } from '../components/ui/input.tsx';
import { BLOCK_CATEGORIES, categoryLabel } from './block-index.ts';
import { indexSiteBlocks } from './block-index-run.ts';

type Row = { id: string; name: string; category: string; hidden: boolean; source: string };

/** Settings section: index the site's blocks into the library and manage them. */
export function BlockLibraryAdmin() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => void supabase.from('block_templates').select('id, name, category, hidden, source').order('category').order('name').then(({ data }) => setRows((data ?? []) as Row[])), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const f = () => load(); window.addEventListener('sw-blocks-indexed', f); return () => window.removeEventListener('sw-blocks-indexed', f); }, [load]);

  const runIndex = async () => {
    setBusy(true);
    try {
      const { added, total } = await indexSiteBlocks();
      toast.success(`${added} nieuwe blokken toegevoegd, ${total - added} al aanwezig.`);
      load();
    } catch (e) {
      toast.error('Indexeren mislukt: ' + (e instanceof Error ? e.message : 'onbekende fout'));
    } finally { setBusy(false); }
  };
  const update = async (id: string, patch: Partial<Row>) => {
    const { error } = await supabase.from('block_templates').update(patch).eq('id', id);
    if (error) toast.error(error.message); else setRows(r => r?.map(x => (x.id === id ? { ...x, ...patch } : x)) ?? null);
  };
  const remove = async (r: Row) => {
    if (!window.confirm(`"${r.name}" uit de bibliotheek verwijderen? Bij opnieuw indexeren komt een websiteblok terug.`)) return;
    const { error } = await supabase.from('block_templates').delete().eq('id', r.id);
    if (error) toast.error(error.message); else load();
  };

  return (
    <div className="max-w-2xl space-y-4 rounded-lg border border-border bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Blokkenbibliotheek</h3>
          <p className="text-xs text-muted-foreground">Zoekt alle blokken op de website en zet nieuwe unieke blokken in de juiste categorie. Header, menu en footer worden overgeslagen.</p>
        </div>
        <Button disabled={busy} className="bg-success text-success-foreground hover:bg-success/90" onClick={() => void runIndex()}>{busy ? 'Bezig…' : 'Blokken indexeren'}</Button>
      </div>
      {!rows ? <p>Laden…</p> : !rows.length ? <p className="text-sm text-muted-foreground">Nog geen blokken. Klik op "Blokken indexeren".</p> : (
        <ul className="divide-y divide-border">
          {rows.map(r => (
            <li key={r.id} className={`flex items-center gap-2 py-2 ${r.hidden ? 'opacity-50' : ''}`}>
              <Input className="h-8 flex-1" defaultValue={r.name} onBlur={e => { const v = e.target.value.trim(); if (v && v !== r.name) void update(r.id, { name: v }); }} />
              <select aria-label="Categorie" className="h-8 rounded-md border border-border bg-muted text-sm" value={r.category} onChange={e => void update(r.id, { category: e.target.value })}>
                {BLOCK_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <Button size="sm" variant="ghost" title={r.hidden ? 'Tonen' : 'Verbergen'} onClick={() => void update(r.id, { hidden: !r.hidden })}>{r.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button>
              <Button size="sm" variant="ghost" title="Verwijderen" onClick={() => void remove(r)}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      )}
      {rows && <p className="text-xs text-muted-foreground">{rows.length} blokken in {new Set(rows.map(r => r.category)).size} categorieën ({[...new Set(rows.map(r => categoryLabel(r.category)))].join(', ')}).</p>}
    </div>
  );
}
