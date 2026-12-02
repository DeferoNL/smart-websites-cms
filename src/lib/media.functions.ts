import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

export const getPublicGalleryPhotos = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ folder: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { publishedFolderPhotos } = await import('./published-media.server.ts');
    return publishedFolderPhotos(data.folder);
  });

/** Server-side check of an upload: allowlisted type, real content, clean SVG, automatic folder. */
export const finalizeMediaUpload = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    path: z.string().regex(/^(images|videos|documents)\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/),
    name: z.string().min(3).max(160).regex(/^[^/\\\u0000-\u001f]+$/),
    folderId: z.string().uuid().nullable(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc('has_perm', { _user_id: context.userId, _perm: 'images' });
    if (!allowed) throw new Error('Geen toegang');
    const { finalizeUpload } = await import('./media-upload.server.ts');
    return finalizeUpload(context.supabase, context.userId, data);
  });

/** Short-lived HttpOnly credential for image requests; revalidated on every private read. */
export const enableCmsMediaPreview = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: allowed } = await context.supabase.rpc('can_edit', { _user_id: context.userId });
    if (!allowed) throw new Error('Geen toegang');
    const { getRequestHeader, setCookie } = await import('@tanstack/react-start/server');
    const bearer = getRequestHeader('authorization')?.replace(/^Bearer\s+/i, '');
    if (!bearer) throw new Error('Geen toegang');
    setCookie('cms-media-preview', bearer, { httpOnly: true, secure: process.env['NODE_ENV'] === 'production', sameSite: 'strict', path: '/cms-media', maxAge: 300 });
    return true;
  });