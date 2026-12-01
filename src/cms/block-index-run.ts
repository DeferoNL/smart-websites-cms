// Runs the block indexer in the browser (needs the site's CSS) and stores new unique blocks.
import DOMPurify from 'dompurify';
import { supabase } from '@/integrations/supabase/client';
import { sitePages } from '@/site/cms-adapter';
import { indexSite } from './block-index.ts';
import { safeBackground } from './block-background.ts';
import { blocksAutoIndexDue, autoIndexMarkerKey } from './block-auto-index.ts';

export async function indexSiteBlocks(): Promise<{ added: number; total: number }> {
  // Match the real page's CSS without executing forms/scripts or displaying a second page.
  const computed = new Map<string, { background: string; color: string }[]>();
  for (const [path, page] of Object.entries(sitePages)) {
    const host = document.createElement('div');
    host.inert = true; host.style.cssText = 'position:fixed;left:-100000px;width:1280px;visibility:hidden;pointer-events:none';
    host.innerHTML = DOMPurify.sanitize(page.html, { FORBID_TAGS: ['script', 'iframe', 'style', 'link'] });
    document.body.appendChild(host);
    const sections = Array.from(host.querySelectorAll<HTMLElement>('div.page > section')).filter(el => !el.querySelector('header,nav,footer') && !/\bblock-(121|47|48|55)-\d+\b/.test(el.className));
    computed.set(path, sections.map(el => { const css = getComputedStyle(el); return { background: css.backgroundColor, color: css.color }; }));
    host.remove();
  }
  const blocks = indexSite(sitePages, (path, _section, i) => {
    const appearance = computed.get(path)?.[i];
    if (!appearance) return undefined;
    // Computed rgb values are browser-generated, never arbitrary stylesheet declarations.
    const bg = appearance.background.replace(/^rgb\((.*)\)$/, 'rgba($1, 1)');
    return safeBackground(bg) ? { background: bg, color: appearance.color } : undefined;
  });
  const { data: u } = await supabase.auth.getUser();
  const { data, error } = await supabase.from('block_templates')
    .upsert(blocks.map(b => ({ ...b, source: 'index', created_by: u.user?.id ?? null })), { onConflict: 'fingerprint', ignoreDuplicates: true })
    .select('id');
  if (error) throw new Error(error.message);
  const added = data?.length ?? 0;
  void supabase.rpc('log_audit', { _action: 'Blokken geïndexeerd', _target: `${added} nieuw` });
  return { added, total: blocks.length };
}

/** Indexes once, silently, when the library has never received indexed blocks on this site. */
export async function autoIndexBlocksOnce(host: string): Promise<number | null> {
  const key = autoIndexMarkerKey(host);
  let marker: string | null = null;
  try { marker = window.localStorage.getItem(key); } catch { /* storage blocked */ }
  const { count, error } = await supabase.from('block_templates').select('id', { count: 'exact', head: true }).eq('source', 'index');
  if (error || !blocksAutoIndexDue(count ?? 0, marker)) return null;
  try { window.localStorage.setItem(key, new Date().toISOString()); } catch { /* storage blocked */ }
  const { added } = await indexSiteBlocks();
  return added;
}
