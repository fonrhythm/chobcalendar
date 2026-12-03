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
