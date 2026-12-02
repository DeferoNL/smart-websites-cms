import { useEffect, useState } from 'react';
import { LifeBuoy } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '../components/ui/button.tsx';
import { buildHelpdeskUrl, HELPDESK_URL } from './helpdesk-link.ts';
import { CMS_VERSION } from './version.ts';

/** Opens the helpdesk with the signed-in user's role and rights, so answers match what they may do. */
export function HelpdeskButton() {
  const [href, setHref] = useState(HELPDESK_URL);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const [{ data: adm }, { data: p }, { data: ur }] = await Promise.all([
        supabase.rpc('has_role', { _user_id: u.user.id, _role: 'admin' }),
        supabase.rpc('my_perms'),
        supabase.from('user_roles').select('cms_role_id').eq('user_id', u.user.id).maybeSingle(),
      ]);
      let role = adm ? 'Administrator' : 'Basic';
      if (!adm && ur?.cms_role_id) {
        const { data: r } = await supabase.from('cms_roles').select('name').eq('id', ur.cms_role_id).maybeSingle();
        if (r?.name) role = r.name;
      }
      if (alive) setHref(buildHelpdeskUrl({ role, admin: Boolean(adm), perms: (p ?? {}) as Record<string, boolean>, site: window.location.host, version: CMS_VERSION }));
    })().catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return <Button size="icon" variant="outline" asChild title="Helpdesk"><a href={href} target="_blank" rel="noopener noreferrer" aria-label="Helpdesk"><LifeBuoy className="h-4 w-4" /></a></Button>;
}
