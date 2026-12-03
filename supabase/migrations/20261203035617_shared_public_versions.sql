BEGIN;
DO $$ DECLARE r record; matches integer; BEGIN
 FOR r IN SELECT * FROM (VALUES
 ('public','chob_public_feed','f9eb8ec6901683bd76eae459e75dc12d'),
 ('public','chob_public_feed_legacy034','481369bf3fcc3e9c2b3ed5421680d006'),
 ('public','chob_drama_public_feed','43216aab0f0043d9d0c7863f9a14cf3d'),
 ('public','chob_activity_category','b159c9f96da0dfc37763a427cc80bacd'),
 ('chob_private','artist_category_key','7896a491466c098cfe82a849e45bb300'),
 ('chob_private','event_artist_count','9c6cef4864f319ad85bc563ae02ccf72'),
 ('chob_private','event_artist_types','9c5a0904929a99a92224cc83c75ee48f'),
 ('chob_private','task_completion_date','2957db0c1dd4873b9aa920f5fc951568'),
 ('chob_private','task_completion_state','7833984ad0f99e1e7f9d16a3299855b6')
 ) x(schema_name,function_name,fingerprint)
 LOOP
 SELECT count(*) INTO matches FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=r.schema_name AND p.proname=r.function_name AND md5(pg_get_functiondef(p.oid))=r.fingerprint;
 IF matches<>1 THEN RAISE EXCEPTION 'Feed definition changed; review dependencies before migration: %.%',r.schema_name,r.function_name; END IF;
 END LOOP;
END $$;

SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE SCHEMA chob_cache;
REVOKE ALL ON SCHEMA chob_cache FROM PUBLIC,anon,authenticated;
CREATE TABLE chob_cache.versions(kind text PRIMARY KEY CHECK(kind IN ('feed','drama')), revision bigint NOT NULL DEFAULT 1, generation text NOT NULL DEFAULT md5(random()::text));
INSERT INTO chob_cache.versions(kind) VALUES ('feed'),('drama');
ALTER TABLE chob_cache.versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON chob_cache.versions FROM PUBLIC,anon,authenticated;
CREATE FUNCTION chob_cache.bump() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN IF NOT EXISTS(SELECT 1 FROM new_rows) THEN RETURN NULL; END IF; END IF;
 IF TG_OP='DELETE' THEN IF NOT EXISTS(SELECT 1 FROM old_rows) THEN RETURN NULL; END IF; END IF;
 IF TG_OP='UPDATE' THEN
  IF NOT EXISTS(SELECT to_jsonb(n) FROM new_rows n EXCEPT SELECT to_jsonb(o) FROM old_rows o)
   AND NOT EXISTS(SELECT to_jsonb(o) FROM old_rows o EXCEPT SELECT to_jsonb(n) FROM new_rows n) THEN RETURN NULL; END IF;
 END IF;
 UPDATE chob_cache.versions SET revision=revision+1 WHERE kind=ANY(string_to_array(TG_ARGV[0],','));
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION chob_cache.bump() FROM PUBLIC,anon,authenticated;
DO $$ DECLARE item record; target record; BEGIN
 FOR item IN SELECT * FROM (VALUES
 ('events','feed,drama'),('tasks','feed'),('artists','feed'),('cp_pairs','feed'),
 ('participation_conditions','feed'),('event_type_definitions','feed'),('chob_corrections','feed'),
 ('chob_announcements','feed'),('venues','feed'),('sources','feed'),('event_sources','feed'),
 ('event_changes','feed'),('companies','feed'),('event_companies','feed'),
 ('drama_release','drama'),('drama_series','drama'),('drama_platforms','drama'),
 ('drama_notices','drama'),('drama_event_links','drama')) AS x(name,kinds)
 LOOP
  IF to_regclass('public.'||item.name) IS NULL THEN RAISE EXCEPTION 'Required feed dependency missing: %',item.name; END IF;
  FOR target IN WITH RECURSIVE rels AS (SELECT to_regclass('public.'||item.name)::oid oid UNION SELECT i.inhrelid FROM pg_inherits i JOIN rels r ON i.inhparent=r.oid) SELECT oid::regclass rel FROM rels
  LOOP
   EXECUTE format('CREATE TRIGGER chob_cache_version_insert AFTER INSERT ON %s REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION chob_cache.bump(%L)',target.rel,item.kinds);
   EXECUTE format('CREATE TRIGGER chob_cache_version_update AFTER UPDATE ON %s REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION chob_cache.bump(%L)',target.rel,item.kinds);
   EXECUTE format('CREATE TRIGGER chob_cache_version_delete AFTER DELETE ON %s REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION chob_cache.bump(%L)',target.rel,item.kinds);
   EXECUTE format('CREATE TRIGGER chob_cache_version_truncate AFTER TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION chob_cache.bump(%L)',target.rel,item.kinds);
   EXECUTE format('ALTER TABLE %s ENABLE ALWAYS TRIGGER chob_cache_version_insert',target.rel);
   EXECUTE format('ALTER TABLE %s ENABLE ALWAYS TRIGGER chob_cache_version_update',target.rel);
   EXECUTE format('ALTER TABLE %s ENABLE ALWAYS TRIGGER chob_cache_version_delete',target.rel);
   EXECUTE format('ALTER TABLE %s ENABLE ALWAYS TRIGGER chob_cache_version_truncate',target.rel);
  END LOOP;
 END LOOP;
END $$;
-- Only tiny metadata leaves Postgres. Time transitions cover scheduled publication and task deadlines.
CREATE FUNCTION public.chob_public_versions() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH boundaries AS (
 SELECT e.scheduled_publish_at at FROM public.events e WHERE e.status='published'
 UNION ALL SELECT (e.date+1)::timestamp AT TIME ZONE 'Asia/Bangkok' FROM public.events e WHERE e.status='published'
 UNION ALL SELECT (chob_private.task_completion_date(e.attributes->>'end_date')+1)::timestamp AT TIME ZONE 'Asia/Bangkok' FROM public.events e WHERE e.status='published'
 UNION ALL SELECT (chob_private.task_completion_date(e.attributes->>'postponed_to_date')+1)::timestamp AT TIME ZONE 'Asia/Bangkok' FROM public.events e WHERE e.status='published'
 UNION ALL SELECT (t.end_date+coalesce(t.end_time,time '00:00')+CASE WHEN t.end_time IS NULL THEN interval '1 day' ELSE interval '0' END) AT TIME ZONE 'Asia/Bangkok' FROM public.tasks t WHERE t.status='published'
 ), clock AS (SELECT coalesce(max(at)::text,'none') v FROM boundaries WHERE at<=now())
 SELECT jsonb_object_agg(kind,generation||':'||revision::text||CASE WHEN kind='feed' THEN ':'||(SELECT v FROM clock) ELSE '' END) FROM chob_cache.versions;
$$;
REVOKE ALL ON FUNCTION public.chob_public_versions() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chob_public_versions() TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
