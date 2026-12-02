import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Download, FileText, Folder, FolderInput, Minimize2, MoreVertical, Plus, Search, Trash2, UploadCloud, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '../components/ui/button.tsx';
import { Input } from '../components/ui/input.tsx';
import { Label } from '../components/ui/label.tsx';
import { Checkbox } from '../components/ui/checkbox.tsx';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/ui/dropdown-menu.tsx';
import { siteMedia } from './site-media.ts';
import { cn } from '../lib/utils.ts';
import { belongsToMediaFolder, mediaFolderName, ROOT_FOLDER_NAME, sortMediaFolders, type MediaFolder, type MediaFolderKey } from './media-folders.ts';
import { isAllowedUpload, seoFileName, UPLOAD_ACCEPT, uploadRule, type MediaKind } from './media-files.ts';
import { enableCmsMediaPreview, finalizeMediaUpload } from '../lib/media.functions.ts';

type Item = { key: string; id?: string; storagePath?: string; url: string; name: string; alt: string; folder: 'site' | 'uploads'; kind: MediaKind; type: string; mime?: string | undefined; size?: number | undefined; folderId?: string | null };
type FolderKey = MediaFolderKey;

const QUALITY = [{ l: 'Laag', v: 60 }, { l: 'Gemiddeld', v: 75 }, { l: 'Hoog', v: 85 }, { l: 'Max', v: 100 }];
const SIZES = [{ l: '1280 px', v: 1280 }, { l: '1920 px', v: 1920 }, { l: '2560 px', v: 2560 }, { l: 'Geen resize', v: 0 }];
const originalSiteMedia = siteMedia.filter(s => s.folder !== 'icons');
const originalSiteUrls = new Set(originalSiteMedia.map(s => s.url));

export const kb = (n?: number) => (n == null ? '–' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Converts an image to WebP in the browser; returns null when not convertible or not smaller. */
export async function toWebp(file: File, quality: number, maxSide: number): Promise<Blob | null> {
  if (!/^image\/(png|jpeg|webp|bmp)$/.test(file.type)) return null;
  const bmp = await createImageBitmap(file);
  const scale = maxSide ? Math.min(1, maxSide / Math.max(bmp.width, bmp.height)) : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/webp', quality / 100));
  return blob && blob.type === 'image/webp' && blob.size < file.size ? blob : null;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const compressible = (i: Item) => !!i.id && i.kind === 'image' && /^image\/(jpeg|png|webp)$/.test(i.mime ?? '');

export function MediaManager({ open, onClose, initialAlt = '', accept = 'image', onInsert }: {
  open: boolean; onClose: () => void; initialAlt?: string; accept?: 'image' | 'any';
  onInsert?: (url: string, alt: string) => void;
}) {
  const [uploads, setUploads] = useState<Item[]>([]);
  const [folder, setFolder] = useState<FolderKey>('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Item | null>(null);
  const [alt, setAlt] = useState(initialAlt);
  const [fileName, setFileName] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [moving, setMoving] = useState<Item | null>(null);
  const [folders, setFolders] = useState<MediaFolder[]>([]);

  const load = useCallback(async () => {
    await enableCmsMediaPreview();
    const { data: fs } = await supabase.from('media_folders').select('id, name, system_key').order('name');
    setFolders(sortMediaFolders(fs ?? []));
    const { data } = await supabase.from('media').select('*').order('created_at', { ascending: false });
    const rows = (data ?? []).map((m): Item => ({
      key: m.id, id: m.id, storagePath: m.storage_path, url: m.url, name: m.name ?? m.storage_path, alt: m.alt ?? '',
      folder: originalSiteUrls.has(m.url) ? 'site' : 'uploads', kind: m.kind === 'video' ? 'video' : m.kind === 'document' ? 'document' : 'image',
      type: (uploadRule(m.name ?? '')?.ext ?? (m.mime ?? '').split('/')[1] ?? '').toUpperCase(), mime: m.mime ?? undefined, size: m.size_bytes ?? undefined, folderId: m.folder_id,
    }));
    setUploads(rows);
    return rows;
  }, []);
  useEffect(() => { if (open) { void load(); setSel(null); setAlt(initialAlt); } }, [open, load, initialAlt]);

  const all = useMemo<Item[]>(() => [...uploads, ...originalSiteMedia.filter(s => !uploads.some(u => u.url === s.url)).map(s => ({ key: s.url, url: s.url, name: s.name, alt: '', folder: 'site' as const, kind: 'image' as const, type: s.type }))], [uploads]);
  const items = all.filter(i => belongsToMediaFolder(i, folder) && (!q || i.name.toLowerCase().includes(q.toLowerCase())));

  const pick = (i: Item) => { setSel(i); setAlt(i.alt || (onInsert ? alt : '')); setFileName(i.name); };
  const save = async () => {
    if (!sel?.id || sel.folder !== 'uploads') return;
    setSaving(true);
    try {
      let { url, name } = sel;
      if (fileName.trim() !== sel.name) {
        const base = seoFileName(fileName, sel.name);
        if (!base) { toast.error('Geef een geldige bestandsnaam op'); return; }
        const dot = base.lastIndexOf('.');
        let done = false;
        for (let n = 1; n <= 20 && !done; n++) {
          const candidate = n === 1 ? base : `${base.slice(0, dot)}-${n}${base.slice(dot)}`;
          const { error } = await supabase.rpc('rename_media', { _id: sel.id, _name: candidate, _url: `/cms-media/n/${candidate}` });
          if (!error) { done = true; name = candidate; url = `/cms-media/n/${candidate}`; }
          else if (!/bestaat al/.test(error.message)) { toast.error(error.message.includes('rechten') ? 'Geen rechten om bestanden te hernoemen' : 'Hernoemen mislukt'); return; }
        }
        if (!done) { toast.error('Deze bestandsnaam bestaat al'); return; }
      }
      const { error } = await supabase.from('media').update({ alt }).eq('id', sel.id);
      if (error) { toast.error('Opslaan mislukt'); return; }
      toast.success('Opgeslagen');
      setSel({ ...sel, name, url, alt }); setFileName(name);
      void load();
    } finally { setSaving(false); }
  };
  const remove = async (item: Item | null = sel) => {
    if (!item?.id || item.folder !== 'uploads' || !window.confirm(`"${item.name}" verwijderen?`)) return;
    const { error } = await supabase.from('media').delete().eq('id', item.id);
    if (error) { toast.error('Verwijderen mislukt (alleen beheerders)'); return; }
    if (item.storagePath) await supabase.storage.from('cms-media').remove([item.storagePath]);
    if (sel?.key === item.key) setSel(null);
    void load();
  };
  const download = async (item: Item) => {
    try {
      const res = await fetch(item.url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error();
      downloadBlob(await res.blob(), item.name);
    } catch { toast.error('Downloaden mislukt'); }
  };
  const compress = async (item: Item) => {
    if (!compressible(item) || !item.storagePath) return;
    const t = toast.loading('Comprimeren…');
    try {
      const res = await fetch(item.url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const smaller = await toWebp(new File([blob], item.name, { type: item.mime ?? blob.type }), 80, 1920);
      if (!smaller) { toast.info('Deze foto is al zo klein mogelijk', { id: t }); return; }
      const { error } = await supabase.storage.from('cms-media').upload(item.storagePath, smaller, { contentType: 'image/webp', upsert: true });
      if (error) throw error;
      await supabase.from('media').update({ size_bytes: smaller.size, mime: 'image/webp' }).eq('id', item.id!);
      toast.success(`Gecomprimeerd: ${kb(blob.size)} → ${kb(smaller.size)}`, { id: t });
      const rows = await load();
      if (sel?.key === item.key) setSel(rows.find(r => r.key === item.key) ?? null);
    } catch { toast.error('Comprimeren mislukt', { id: t }); }
  };
  const newFolder = async () => {
    const name = window.prompt('Naam van de nieuwe map')?.trim();
    if (!name) return;
    if (name.length > 60) { toast.error('Maximaal 60 tekens'); return; }
    const { data: u } = await supabase.auth.getUser();
    const { data, error } = await supabase.from('media_folders').insert({ name, created_by: u.user?.id ?? null }).select('id').single();
    if (error) { toast.error('Map aanmaken mislukt'); return; }
    await load(); setFolder(`f:${data.id}`);
  };
  const removeFolder = async (id: string) => {
    if (!window.confirm(`Map verwijderen? De bestanden blijven bewaard in ${ROOT_FOLDER_NAME}.`)) return;
    const { error } = await supabase.from('media_folders').delete().eq('id', id);
    if (error) { toast.error('Verwijderen mislukt (alleen beheerders)'); return; }
    setFolder('all'); void load();
  };
  const moveTo = async (fid: string, item: Item | null = sel) => {
    if (!item || (item.folderId ?? '') === fid) return;
    const wasSelected = sel?.key === item.key;
    let id = item.id;
    if (id) {
      const { error } = await supabase.from('media').update({ folder_id: fid || null }).eq('id', id);
      if (error) { toast.error('Verplaatsen mislukt'); return; }
    } else {
      // Register only the folder choice for an original site image; its file and URL stay untouched.
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await supabase.from('media').upsert({
        name: item.name, path: `site:${item.url}`, url: item.url, folder: 'site', folder_id: fid || null,
        kind: item.kind, mime: item.mime ?? null, size_bytes: item.size ?? null, created_by: u.user?.id ?? null,
      }, { onConflict: 'url' }).select('id').single();
      if (error) { toast.error('Verplaatsen mislukt'); return; }
      id = data.id;
    }
    const rows = await load();
    if (wasSelected) setSel(rows.find(r => r.url === item.url) ?? { ...item, id, folderId: fid || null });
    toast.success(`Verplaatst naar ${mediaFolderName(fid || null, folders)}`);
  };
  const dropOn = (fid: string) => ({
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes('text/cms-media')) e.preventDefault(); },
    onDrop: (e: DragEvent) => {
      const url = e.dataTransfer.getData('text/cms-media');
      const item = all.find(i => i.url === url);
      if (item) { e.preventDefault(); void moveTo(fid, item); }
    },
  });
  const insertable = (i: Item) => accept === 'any' || i.kind === 'image';
  const canInsert = !!sel && !!onInsert && insertable(sel);

  return (
    <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="dark sw-admin z-[2147483001] flex h-[90vh] max-w-[96vw] flex-col gap-0 overflow-hidden border-border bg-background p-0 text-foreground sm:max-w-[96vw] [&>button]:hidden">
        <DialogTitle className="sr-only">Bestandsbeheer</DialogTitle>
        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-56 shrink-0 overflow-auto border-r border-border bg-card p-4 md:block">
            <p className="mb-4 font-semibold">Bestandsbeheer</p>
            <div className="flex items-center gap-1">
              <Button variant="ghost" {...dropOn('')} onClick={() => setFolder('all')} className={cn('min-w-0 flex-1 justify-start px-2', folder === 'all' && 'bg-accent text-primary')}><Folder />{ROOT_FOLDER_NAME}</Button>
              <Button variant="ghost" size="icon" title="Nieuwe map" aria-label="Nieuwe map" onClick={() => void newFolder()}><Plus /></Button>
            </div>
            {folders.map(f => (
              <div key={f.id} className="group flex items-center">
                <Button variant="ghost" {...dropOn(f.id)} onClick={() => setFolder(`f:${f.id}`)} className={cn('min-w-0 flex-1 justify-start pl-6 pr-2', folder === `f:${f.id}` && 'bg-accent text-primary')}><Folder /><span className="truncate">{f.name}</span></Button>
                {!f.system_key && <Button variant="ghost" size="icon" aria-label={`Map ${f.name} verwijderen`} onClick={() => void removeFolder(f.id)} className="text-muted-foreground opacity-0 hover:text-destructive focus:opacity-100 group-hover:opacity-100"><Trash2 /></Button>}
              </div>
            ))}
          </aside>
          <main className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
              <Button size="sm" onClick={() => setUploadOpen(true)}><UploadCloud className="mr-1 h-4 w-4" />Bestanden uploaden</Button>
              <div className="flex items-center gap-1 md:hidden"><select aria-label="Map openen" className="h-9 min-w-0 rounded-md border border-border bg-background text-sm" value={folder} onChange={e => setFolder(e.target.value as FolderKey)}><option value="all">{ROOT_FOLDER_NAME}</option>{folders.map(f => <option key={f.id} value={`f:${f.id}`}>{f.name}</option>)}</select><Button variant="ghost" size="icon" aria-label="Nieuwe map" title="Nieuwe map" onClick={() => void newFolder()}><Plus /></Button></div>
              <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{items.length} bestanden</span>
              <div className="relative w-56"><Input className="h-9 pr-9" placeholder="Zoeken" value={q} onChange={e => setQ(e.target.value)} /><Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></div>
              <Button size="icon" variant="ghost" aria-label="Sluiten" onClick={onClose}><X className="h-4 w-4" /></Button>
            </div>
            <div className="grid flex-1 auto-rows-min grid-cols-2 gap-3 overflow-auto p-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
              {items.map(i => (
                <div key={i.key} draggable onDragStart={e => { e.dataTransfer.setData('text/cms-media', i.url); }}
                  className={cn('overflow-hidden rounded-md border bg-background', sel?.key === i.key ? 'border-primary ring-2 ring-primary' : 'border-border hover:border-muted-foreground')}>
                  <div className="flex items-center gap-1 py-1 pl-3 pr-1">
                    <p className="min-w-0 flex-1 truncate text-xs" title={i.name}>{i.name}</p>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label={`Opties voor ${i.name}`}><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="dark sw-admin z-[2147483003]">
                        <DropdownMenuItem onSelect={() => setMoving(i)}><FolderInput className="mr-2 h-4 w-4" />Verplaatsen</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void download(i)}><Download className="mr-2 h-4 w-4" />Downloaden</DropdownMenuItem>
                        <DropdownMenuItem disabled={!compressible(i)} onSelect={() => void compress(i)}><Minimize2 className="mr-2 h-4 w-4" />Comprimeren</DropdownMenuItem>
                        <DropdownMenuItem disabled={!i.id || i.folder !== 'uploads'} className="text-destructive" onSelect={() => void remove(i)}><Trash2 className="mr-2 h-4 w-4" />Verwijderen</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <button type="button" aria-label={`${i.name} selecteren`} onClick={() => pick(i)} onDoubleClick={() => { if (onInsert && insertable(i)) onInsert(i.url, i.alt || alt); }}
                    className="flex aspect-[4/3] w-full items-center justify-center bg-muted/40">
                    {i.kind === 'video' ? <video src={i.url} className="h-full w-full object-cover" muted preload="metadata" />
                      : i.kind === 'document' ? <span className="flex flex-col items-center gap-1 text-muted-foreground"><FileText className="h-10 w-10" /><span className="text-xs font-medium">{i.type}</span></span>
                      : <img src={i.url} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />}
                  </button>
                </div>
              ))}
              {items.length === 0 && <p className="col-span-full p-8 text-center text-sm text-muted-foreground">Geen bestanden gevonden.</p>}
            </div>
          </main>
          <aside className="hidden w-72 shrink-0 space-y-4 overflow-auto border-l border-border bg-card p-4 lg:block">
            {!sel ? <p className="text-sm text-muted-foreground">Selecteer een bestand om details te zien.</p> : (
              <>
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40">
                  {sel.kind === 'video' ? <video src={sel.url} controls className="max-h-full max-w-full" /> : sel.kind === 'document' ? <FileText className="h-14 w-14 text-muted-foreground" /> : <img src={sel.url} alt="" className="max-h-full max-w-full object-contain" />}
                </div>
                {sel.id && sel.folder === 'uploads' ? (
                  <div className="space-y-1"><Label htmlFor="mm-name">Bestandsnaam</Label><Input id="mm-name" value={fileName} onChange={e => setFileName(e.target.value)} /><p className="text-xs text-muted-foreground">Wordt opgeslagen als {seoFileName(fileName, sel.name) ?? '–'}</p></div>
                ) : <div className="space-y-1"><Label>Bestand</Label><p className="break-all text-sm text-foreground">{sel.name}</p></div>}
                {sel.kind !== 'document' && <div className="space-y-1"><Label htmlFor="mm-alt">Omschrijving (alt-tekst)</Label><Input id="mm-alt" value={alt} onChange={e => setAlt(e.target.value)} /></div>}
                {sel.id && sel.folder === 'uploads' && <div className="flex justify-between"><Button size="sm" variant="ghost" onClick={() => void remove()}><Trash2 className="mr-1 h-4 w-4" />Verwijderen</Button><Button size="sm" variant="brand" disabled={saving} onClick={() => void save()}>{saving ? 'Bezig…' : 'Opslaan'}</Button></div>}
                <div className="space-y-1"><Label htmlFor="mm-folder">Map</Label>
                  <select id="mm-folder" className="h-10 w-full rounded-lg border border-border bg-muted text-sm" value={sel.folderId ?? ''} onChange={e => void moveTo(e.target.value)}>
                    <option value="">{ROOT_FOLDER_NAME}</option>
                    {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </div>
                <dl className="space-y-3 border-t border-border pt-4 text-sm">
                  <div><dt className="font-medium">Locatie</dt><dd className="text-muted-foreground">{mediaFolderName(sel.folderId, folders)}</dd></div>
                  <div><dt className="font-medium">Type</dt><dd className="text-muted-foreground">{sel.kind === 'video' ? 'Video' : sel.kind === 'document' ? 'Document' : 'Afbeelding'}{sel.type && ` (${sel.type})`}</dd></div>
                  <div><dt className="font-medium">Grootte</dt><dd className="text-muted-foreground">{kb(sel.size)}</dd></div>
                </dl>
              </>
            )}
          </aside>
        </div>
        {onInsert && (
          <div className="flex justify-end gap-2 border-t border-border p-3">
            <Button variant="ghost" onClick={onClose}>Annuleren</Button>
            <Button disabled={!canInsert} onClick={() => sel && onInsert(sel.url, alt)}>Invoegen</Button>
          </div>
        )}
        <Dialog open={!!moving} onOpenChange={o => { if (!o) setMoving(null); }}>
          <DialogContent className="dark sw-admin z-[2147483002] max-w-sm border-border bg-background text-foreground">
            <DialogHeader><DialogTitle>Verplaatsen naar map</DialogTitle></DialogHeader>
            <div className="grid gap-1">
              {[{ id: '', name: ROOT_FOLDER_NAME }, ...folders].map(f => (
                <Button key={f.id || 'root'} variant="ghost" className={cn('justify-start', (moving?.folderId ?? '') === f.id && 'bg-accent text-primary')} onClick={() => { if (moving) void moveTo(f.id, moving); setMoving(null); }}><Folder />{f.name}</Button>
              ))}
            </div>
          </DialogContent>
        </Dialog>
        <UploadDialog open={uploadOpen} folderId={folder.startsWith('f:') ? folder.slice(2) : null} onClose={() => setUploadOpen(false)} onDone={() => { void load(); }} />
      </DialogContent>
    </Dialog>
  );
}

type Row = { file: File; optimize: boolean; status: 'wait' | 'busy' | 'done' | 'error'; finalName?: string; finalSize?: number; optimized?: boolean };

function UploadDialog({ open, folderId, onClose, onDone }: { open: boolean; folderId: string | null; onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [quality, setQuality] = useState(85);
  const [maxSide, setMaxSide] = useState(2560);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) setRows([]); }, [open]);
  const finished = rows.length > 0 && rows.every(r => r.status === 'done' || r.status === 'error');
  const add = (files: FileList | null) => {
    if (!files) return;
    const ok = [...files].filter(isAllowedUpload);
    const refused = files.length - ok.length;
    if (refused) toast.error(`${refused} bestand(en) geweigerd: alleen JPG, PNG, WebP, SVG, MP4, MOV, WebM, PDF, Word, Excel, PowerPoint, TXT en CSV tot 200 MB`);
    setRows(r => [...r, ...ok.map(file => ({ file, optimize: true, status: 'wait' as const }))]);
  };
  const upd = (i: number, p: Partial<Row>) => setRows(r => r.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const run = async () => {
    setBusy(true);
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      upd(i, { status: 'busy' });
      try {
        const rule = uploadRule(row.file.name);
        if (!rule) throw new Error('Dit bestandstype is niet toegestaan.');
        const webp = row.optimize && rule.kind === 'image' && rule.ext !== 'svg' ? await toWebp(new File([row.file], row.file.name, { type: rule.mime }), quality, maxSide) : null;
        const blob: Blob = webp ?? row.file;
        const base = row.file.name.replace(/\.[^.]+$/, '').replace(/[/\\\u0000-\u001f]/g, '').slice(0, 140) || 'bestand';
        const ext = webp ? 'webp' : rule.ext;
        const path = `${rule.kind}s/${crypto.randomUUID()}.${ext}`;
        const mime = webp ? 'image/webp' : rule.mime;
        const { error } = await supabase.storage.from('cms-media').upload(path, blob, { contentType: mime });
        if (error) throw error;
        await finalizeMediaUpload({ data: { path, name: `${base}.${ext}`, folderId } });
        upd(i, { status: 'done', finalName: `${base}.${ext}`, finalSize: blob.size, optimized: !!webp });
      } catch (e) {
        if (e instanceof Error && /toegestaan|inhoud|SVG/.test(e.message)) toast.error(`${row.file.name}: ${e.message}`);
        upd(i, { status: 'error' });
      }
    }
    setBusy(false);
    onDone();
  };

  const done = rows.filter(r => r.status === 'done');
  const total = done.reduce((s, r) => s + (r.finalSize ?? 0), 0);
  const saved = done.reduce((s, r) => s + (r.optimized ? r.file.size - (r.finalSize ?? 0) : 0), 0);

  const pick = () => input.current?.click();
  const dropProps = { onDragOver: (e: DragEvent) => { e.preventDefault(); setDrag(true); }, onDragLeave: () => setDrag(false), onDrop: (e: DragEvent) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); } };
  const selCls = 'h-10 w-full rounded-md border border-border bg-muted px-3 text-sm';

  return (
    <Dialog open={open} onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent className="dark sw-admin z-[2147483002] max-w-4xl gap-0 overflow-hidden border-border bg-background p-0 text-foreground">
        <DialogHeader className="border-b border-border px-6 py-4"><DialogTitle className="flex items-center gap-2 text-base"><UploadCloud className="h-5 w-5 text-primary" />Media toevoegen</DialogTitle></DialogHeader>
        <input ref={input} type="file" multiple accept={UPLOAD_ACCEPT} className="hidden" onChange={e => { add(e.target.files); e.target.value = ''; }} />
        {finished ? (
          <div className="grid gap-3 p-6 sm:grid-cols-3">
            <p className="col-span-full flex items-center gap-2 font-medium"><CheckCircle2 className="h-5 w-5 text-success" />{done.length === rows.length ? 'Alle bestanden zijn succesvol geüpload.' : `${done.length} van ${rows.length} bestanden geüpload.`}</p>
            {[['Totale grootte', kb(total)], ['Geoptimaliseerd', String(done.filter(r => r.optimized).length)], ['Bespaard', kb(saved)]].map(([l, v]) => (
              <div key={l} className="rounded-lg bg-muted p-4"><p className="text-xs uppercase tracking-wide text-muted-foreground">{l}</p><p className="mt-1 text-xl font-semibold">{v}</p></div>
            ))}
          </div>
        ) : (
          <div className="grid min-h-[22rem] md:grid-cols-[1fr_17rem]">
            <section {...dropProps} className={cn('flex min-w-0 flex-col p-6 transition-colors', drag && 'bg-primary/10')}>
              {rows.length === 0 ? (
                <button type="button" onClick={pick} className={cn('flex flex-1 items-center gap-5 rounded-xl border-2 p-6 text-left', drag ? 'border-primary' : 'border-muted')}>
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary"><Plus className="h-7 w-7" /></span>
                  <span><span className="block font-semibold">Kies foto's, video's of documenten</span><span className="text-sm text-muted-foreground">Je kunt bestanden ook op dit vlak neerzetten.</span></span>
                </button>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col gap-3">
                  <div className="flex items-center justify-between"><p className="text-sm font-semibold">Wachtrij <span className="text-muted-foreground">({rows.length})</span></p>{!busy && <Button size="sm" variant="outline" onClick={pick}><Plus className="mr-1 h-4 w-4" />Meer toevoegen</Button>}</div>
                  <ul className="max-h-72 divide-y divide-border overflow-auto rounded-lg border border-border">
                    {rows.map((r, i) => (
                      <li key={i} className="relative flex items-center gap-3 px-3 py-2.5 text-sm">
                        <span className="absolute inset-y-0 left-0 w-1 bg-success transition-all" style={{ opacity: r.status === 'done' ? 1 : r.status === 'busy' ? 0.5 : 0 }} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{r.finalName ?? r.file.name}</p>
                          <p className="text-xs text-muted-foreground">{kb(r.file.size)}{r.finalSize != null && <span className="text-success"> → {kb(r.finalSize)}{r.finalSize < r.file.size && ` (−${Math.round((1 - r.finalSize / r.file.size) * 100)}%)`}</span>}</p>
                        </div>
                        {r.status === 'wait' ? (
                          <>
                            {/^image\/(jpeg|png|webp)$/.test(r.file.type) && <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Checkbox checked={r.optimize} onCheckedChange={c => upd(i, { optimize: !!c })} />WebP</label>}
                            <Button size="icon" variant="ghost" aria-label="Verwijderen" onClick={() => setRows(x => x.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
                          </>
                        ) : <span className={cn('text-xs', r.status === 'done' ? 'text-success' : r.status === 'error' ? 'text-destructive' : 'text-muted-foreground')}>{r.status === 'busy' ? 'Bezig…' : r.status === 'error' ? 'Mislukt' : r.optimized ? 'Geoptimaliseerd' : 'Geüpload'}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
            <aside className="space-y-4 border-t border-border bg-card p-6 md:border-l md:border-t-0">
              <div><p className="text-sm font-semibold">Optimalisatie</p><p className="mt-1 text-xs text-muted-foreground">Afbeeldingen worden naar WebP omgezet als dat kleiner uitvalt.</p></div>
              <div className="space-y-1"><Label htmlFor="up-quality">Kwaliteit</Label><select id="up-quality" className={selCls} value={quality} onChange={e => setQuality(Number(e.target.value))}>{QUALITY.map(o => <option key={o.v} value={o.v}>{o.l} ({o.v})</option>)}</select></div>
              <div className="space-y-1"><Label htmlFor="up-size">Langste zijde maximaal</Label><select id="up-size" className={selCls} value={maxSide} onChange={e => setMaxSide(Number(e.target.value))}>{SIZES.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}</select></div>
            </aside>
          </div>
        )}
        <DialogFooter className="border-t border-border px-6 py-3">
          {finished ? <Button onClick={onClose}>Klaar</Button> : (
            <><Button variant="ghost" disabled={busy} onClick={onClose}>Annuleren</Button><Button disabled={busy || rows.length === 0} onClick={run}>{busy ? 'Bezig…' : rows.length ? `${rows.length} uploaden` : 'Uploaden'}</Button></>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
