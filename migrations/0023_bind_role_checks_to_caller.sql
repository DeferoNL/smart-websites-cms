CREATE OR REPLACE FUNCTION public.role_check_allowed(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public'
AS $$ SELECT _user_id = auth.uid() OR COALESCE(auth.role(), '') NOT IN ('anon','authenticated') $$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select public.role_check_allowed(_user_id) and exists (select 1 from public.user_roles where user_id = _user_id) $$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select public.role_check_allowed(_user_id) and exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

CREATE OR REPLACE FUNCTION public.can_edit(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.role_check_allowed(_user_id) AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role::text IN ('admin','editor')) $$;

CREATE OR REPLACE FUNCTION public.has_perm(_user_id uuid, _perm text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.role_check_allowed(_user_id) AND (public.has_role(_user_id,'admin') OR (_perm NOT IN ('users','dns','updates') AND EXISTS (SELECT 1 FROM public.user_roles ur LEFT JOIN public.cms_roles c ON c.id=ur.cms_role_id WHERE ur.user_id=_user_id AND ur.role='editor' AND CASE WHEN _perm IN ('restore','buttonColors') THEN c.system_key='webbuilder' ELSE COALESCE(((CASE WHEN c.system_key IS NOT NULL THEN public.cms_default_perms(c.system_key) || COALESCE(c.overrides,'{}'::jsonb) ELSE c.perms END)->>_perm)::boolean,_perm IN ('text','images','forms','stats')) END))) $$;

REVOKE EXECUTE ON FUNCTION public.role_check_allowed(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.role_check_allowed(uuid) TO anon, authenticated, service_role;