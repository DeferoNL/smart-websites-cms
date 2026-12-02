ALTER TABLE public.media_folders ADD COLUMN IF NOT EXISTS system_key text;
CREATE UNIQUE INDEX IF NOT EXISTS media_folders_system_key_key ON public.media_folders(system_key) WHERE system_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS media_url_key ON public.media(url);

INSERT INTO public.media_folders(name, system_key)
SELECT v.name, v.key FROM (VALUES ('Huisstijl','huisstijl'),('Producten','producten'),('Documenten','documenten'),('Video''s','videos')) v(name,key)
WHERE NOT EXISTS (SELECT 1 FROM public.media_folders f WHERE f.system_key=v.key);

CREATE OR REPLACE FUNCTION public.guard_system_media_folder() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='DELETE' AND OLD.system_key IS NOT NULL THEN RAISE EXCEPTION 'Vaste mappen kunnen niet worden verwijderd.'; END IF;
  IF TG_OP='UPDATE' AND (NEW.system_key IS DISTINCT FROM OLD.system_key OR (OLD.system_key IS NOT NULL AND NEW.name IS DISTINCT FROM OLD.name)) THEN RAISE EXCEPTION 'Vaste mappen kunnen niet worden gewijzigd.'; END IF;
  IF TG_OP='INSERT' AND NEW.system_key IS NOT NULL THEN RAISE EXCEPTION 'Vaste mappen kunnen niet worden toegevoegd.'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS guard_system_media_folder ON public.media_folders;
CREATE TRIGGER guard_system_media_folder BEFORE INSERT OR UPDATE OR DELETE ON public.media_folders FOR EACH ROW EXECUTE FUNCTION public.guard_system_media_folder();

UPDATE public.media m SET folder_id = f.id FROM public.media_folders f
WHERE m.folder_id IS NULL AND f.system_key = CASE
  WHEN m.kind='video' OR coalesce(m.mime,'') LIKE 'video/%' THEN 'videos'
  WHEN coalesce(m.mime,'') IN ('application/pdf','text/plain','text/csv') OR coalesce(m.mime,'') LIKE 'application/vnd.openxmlformats%' OR lower(m.name) ~ '\.(pdf|docx|xlsx|pptx|txt|csv)$' THEN 'documenten'
  WHEN lower(m.name) ~ '(logo|huisstijl|brand|favicon|beeldmerk)' THEN 'huisstijl'
  WHEN lower(m.name) ~ '(product|artikel)' THEN 'producten'
  ELSE NULL END;

CREATE OR REPLACE FUNCTION public.guard_page_layout() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF coalesce(current_setting('cms.media_rename', true),'')='1' THEN RETURN NEW; END IF; IF NEW.state='draft' AND auth.uid() IS NOT NULL AND NEW.layout IS DISTINCT FROM(CASE WHEN TG_OP='UPDATE' THEN OLD.layout ELSE NULL END) AND NOT public.has_perm(auth.uid(),'blocks') THEN RAISE EXCEPTION 'Je hebt geen rechten om blokken te wijzigen.'; END IF; RETURN NEW; END $$;
REVOKE EXECUTE ON FUNCTION public.guard_page_layout() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rename_media(_id uuid, _name text, _url text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old_url text;
BEGIN
  IF NOT public.has_perm(auth.uid(),'images') THEN RAISE EXCEPTION 'Geen rechten om bestanden te hernoemen.'; END IF;
  IF _name !~ '^[a-z0-9][a-z0-9-]{0,118}\.[a-z0-9]{2,5}$' OR _url <> '/cms-media/n/' || _name THEN RAISE EXCEPTION 'Ongeldige bestandsnaam.'; END IF;
  SELECT url INTO old_url FROM media WHERE id=_id FOR UPDATE;
  IF old_url IS NULL THEN RAISE EXCEPTION 'Bestand niet gevonden.'; END IF;
  IF old_url = _url THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM media WHERE url=_url) THEN RAISE EXCEPTION 'Deze bestandsnaam bestaat al.'; END IF;
  UPDATE media SET name=_name, url=_url WHERE id=_id;
  PERFORM set_config('cms.media_rename','1',true);
  UPDATE page_content SET data = replace(data::text, old_url, _url)::jsonb, layout = CASE WHEN layout IS NULL THEN NULL ELSE replace(layout::text, old_url, _url)::jsonb END
    WHERE strpos(data::text, old_url) > 0 OR strpos(coalesce(layout::text,''), old_url) > 0;
  PERFORM set_config('cms.media_rename','',true);
  UPDATE page_seo SET og_image = replace(og_image, old_url, _url) WHERE strpos(coalesce(og_image,''), old_url) > 0;
END $$;
REVOKE EXECUTE ON FUNCTION public.rename_media(uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rename_media(uuid,text,text) TO authenticated, service_role;