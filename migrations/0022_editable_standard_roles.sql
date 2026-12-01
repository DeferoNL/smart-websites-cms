ALTER TABLE public.cms_roles ADD COLUMN IF NOT EXISTS overrides jsonb;

CREATE OR REPLACE FUNCTION public.guard_cms_standard_role()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$ BEGIN
IF auth.uid() IS NOT NULL THEN
  IF TG_OP='INSERT' AND NEW.system_key IS NOT NULL THEN RAISE EXCEPTION 'Standaardrollen worden door de master beheerd'; END IF;
  IF TG_OP='DELETE' AND OLD.system_key IS NOT NULL THEN RAISE EXCEPTION 'Standaardrollen kunnen niet worden verwijderd'; END IF;
  IF TG_OP='UPDATE' AND OLD.system_key IS NOT NULL AND (NEW.system_key IS DISTINCT FROM OLD.system_key OR NEW.name IS DISTINCT FROM OLD.name OR NEW.perms IS DISTINCT FROM OLD.perms) THEN RAISE EXCEPTION 'Van standaardrollen zijn alleen de vakjes aan te passen'; END IF;
  IF TG_OP='UPDATE' AND NEW.system_key IS DISTINCT FROM OLD.system_key THEN RAISE EXCEPTION 'Standaardrollen worden door de master beheerd'; END IF;
END IF;
IF TG_OP IN ('INSERT','UPDATE') AND NEW.overrides IS NOT NULL THEN
  IF NEW.system_key IS NULL THEN NEW.overrides := NULL;
  ELSIF jsonb_typeof(NEW.overrides)<>'object' OR EXISTS (SELECT 1 FROM jsonb_each(NEW.overrides) e WHERE e.key NOT IN ('text','images','forms','stats','blocks','translate','activity','pages','settings','backups') OR jsonb_typeof(e.value)<>'boolean') THEN
    RAISE EXCEPTION 'Ongeldige rechten';
  ELSIF NEW.overrides='{}'::jsonb THEN NEW.overrides := NULL;
  END IF;
END IF;
IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $function$;

CREATE OR REPLACE FUNCTION public.has_perm(_user_id uuid, _perm text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT public.has_role(_user_id,'admin') OR (_perm NOT IN ('users','dns','updates') AND EXISTS (SELECT 1 FROM public.user_roles ur LEFT JOIN public.cms_roles c ON c.id=ur.cms_role_id WHERE ur.user_id=_user_id AND ur.role='editor' AND CASE WHEN _perm IN ('restore','buttonColors') THEN c.system_key='webbuilder' ELSE COALESCE(((CASE WHEN c.system_key IS NOT NULL THEN public.cms_default_perms(c.system_key) || COALESCE(c.overrides,'{}'::jsonb) ELSE c.perms END)->>_perm)::boolean,_perm IN ('text','images','forms','stats')) END)) $function$;