import { createFileRoute } from '@tanstack/react-router';
import { publicClient } from '@defero/smart-websites-cms/src/lib/cms.functions.ts';

// Authorize every download before importing the privileged storage client.
export const Route = createFileRoute('/cms-media/$')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const path = params._splat ?? '';
        if (!/^[\w./-]+$/.test(path) || path.includes('..')) return new Response('Not found', { status: 404 });
        const sb = publicClient();
        const { getCookie } = await import('@tanstack/react-start/server');
        const token = getCookie('cms-media-preview');
        let staff = false;
        if (token) {
          const { data: auth } = await sb.auth.getUser(token);
          if (auth.user) {
            const { data: allowed } = await publicClient(token).rpc('can_edit', { _user_id: auth.user.id });
            staff = allowed === true;
          }
        }
        if (!staff) {
          const { publishedMediaAccess, publishedFolderPhotos } = await import('@defero/smart-websites-cms/src/lib/published-media.server.ts');
          const refs = await publishedMediaAccess();
          const url = '/cms-media/' + path;
          let published = refs.urls.has(url);
          for (const folder of refs.folders) {
            if (published) break;
            const photos = await publishedFolderPhotos(folder);
            if (photos.some(p => p.url === url)) published = true;
          }
          if (!published) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
        }
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        // SEO names (n/...) map to the original private storage object.
        let objectPath = path;
        if (path.startsWith('n/')) {
          const { data: row } = await supabaseAdmin.from('media').select('storage_path').eq('url', '/cms-media/' + path).maybeSingle();
          if (!row?.storage_path) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
          objectPath = row.storage_path;
        }
        const { data, error } = await supabaseAdmin.storage.from('cms-media').download(objectPath);
        if (error || !data) return new Response('Not found', { status: 404 });
        const type = data.type || 'application/octet-stream';
        const headers: Record<string, string> = { 'content-type': type, 'cache-control': 'private, no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' };
        // SVG and text files never run code, even when opened directly.
        if (/svg|text\//.test(type)) headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
        return new Response(data, { headers });
      },
    },
  },
});
