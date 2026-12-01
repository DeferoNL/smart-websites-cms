import { CMS_CONFIG } from '../cms/config.ts';
import { CMS_VERSION } from '../cms/version.ts';
import { normDomain } from '../cms/site-address.ts';

/** Reports this site's host, version and numeric stats to the master (per-site token). Returns the master's response or null. */
export async function reportToMaster(opts: { onlyIfUnregistered?: boolean } = {}): Promise<Response | null> {
  try {
    const endpoint = `${CMS_CONFIG.masterUrl}/api/public/cms-version`;
    const { getRequest } = await import('@tanstack/react-start/server');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: s } = await supabaseAdmin.from('site_settings').select('site_domain, project_name').eq('id', 1).maybeSingle();
    const requestHost = new URL(getRequest().url).host.toLowerCase();
    // The master itself and local development never register as a client site.
    if ((CMS_CONFIG.masterHosts as readonly string[]).includes(requestHost) || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(requestHost)) return null;
    const host = normDomain(s?.site_domain ?? '') || requestHost;
    if (!host || new URL(CMS_CONFIG.masterUrl).host === host || (CMS_CONFIG.masterHosts as readonly string[]).includes(host)) return null;
    let { data: t } = await supabaseAdmin.from('cms_site_token').select('token').eq('id', 1).maybeSingle();
    // Unauthenticated callers may only trigger the one-time first registration.
    if (t && opts.onlyIfUnregistered) return null;
    if (!t) {
      const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
      await supabaseAdmin.from('cms_site_token').insert({ id: 1, token });
      ({ data: t } = await supabaseAdmin.from('cms_site_token').select('token').eq('id', 1).maybeSingle());
    }
    const { data: stats } = await supabaseAdmin.rpc('cms_site_stats');
    if (!t || !stats) return null;
    const res = await fetch(endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ host, version: CMS_VERSION, name: s?.project_name ? String(s.project_name).slice(0, 120) : undefined, token: t.token, stats }),
    });
    return res.ok ? res : null;
  } catch {
    return null;
  }
}
