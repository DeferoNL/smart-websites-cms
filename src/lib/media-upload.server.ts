import { autoCategory, contentMatches, uploadRule } from '../cms/media-files.ts';
import { sanitizeSvg } from '../cms/svg-sanitize.ts';

type UserClient = { from: (t: 'media_folders' | 'media') => any };

/** Verifies an uploaded object's real content, cleans SVGs and records it; removes it on refusal. */
export async function finalizeUpload(sb: UserClient, userId: string, input: { path: string; name: string; folderId: string | null }) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const bucket = supabaseAdmin.storage.from('cms-media');
  const rule = uploadRule(input.path);
  const refuse = async (msg: string) => { await bucket.remove([input.path]); throw new Error(msg); };
  if (!rule || uploadRule(input.name)?.mime !== rule.mime) return refuse('Dit bestandstype is niet toegestaan.');

  const { data: signed, error: se } = await bucket.createSignedUrl(input.path, 60);
  if (se || !signed) throw new Error('Bestand niet gevonden.');
  const whole = rule.ext === 'svg' || rule.ext === 'txt' || rule.ext === 'csv';
  const res = await fetch(signed.signedUrl, whole ? {} : { headers: { Range: 'bytes=0-4095' } });
  if (!res.ok) throw new Error('Bestand niet gevonden.');
  let buf = new Uint8Array(await res.arrayBuffer());
  if (whole && buf.byteLength > 2 * 1024 * 1024 && rule.ext === 'svg') return refuse('SVG-bestand is te groot.');
  if (!contentMatches(input.path, buf.subarray(0, 4096))) return refuse('De inhoud van het bestand past niet bij het bestandstype.');
  if (rule.ext === 'txt' || rule.ext === 'csv') {
    try { new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return refuse('De inhoud van het bestand past niet bij het bestandstype.'); }
  }
  let size: number | null = null;
  if (rule.ext === 'svg') {
    const clean = sanitizeSvg(new TextDecoder().decode(buf));
    if (!clean) return refuse('Deze SVG kon niet veilig worden opgeschoond.');
    buf = new TextEncoder().encode(clean);
    const { error } = await bucket.upload(input.path, buf, { contentType: rule.mime, upsert: true });
    if (error) return refuse('Opslaan mislukt.');
    size = buf.byteLength;
  }
  if (size == null) {
    const { data: info } = await bucket.info(input.path);
    size = (info as { size?: number } | null)?.size ?? null;
  }

  let folderId = input.folderId;
  if (!folderId) {
    const cat = autoCategory(input.name, rule.kind);
    if (cat) {
      const { data: f } = await sb.from('media_folders').select('id').eq('system_key', cat).maybeSingle();
      folderId = f?.id ?? null;
    }
  }
  const { data, error } = await sb.from('media').insert({
    path: input.path, storage_path: input.path, url: `/cms-media/${input.path}`, kind: rule.kind, name: input.name,
    mime: rule.mime, size_bytes: size, folder_id: folderId, created_by: userId,
  }).select('id').single();
  if (error) return refuse('Opslaan mislukt.');
  return { id: data.id as string, folderId };
}
