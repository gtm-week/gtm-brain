-- A host grant ends when the slot or any supporting record becomes restricted.
CREATE OR REPLACE FUNCTION brain.host_slots(c text) RETURNS TABLE(id text,kind text,account_id text,data jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,brain AS $$
 SELECT r.id,r.kind,r.account_id,r.data FROM brain.records r WHERE r.company_id=c
 AND brain.allowed(c) AND r.kind='appointment' AND r.data->>'status'='confirmed'
 AND r.data->>'host'=current_setting('brain.actor')
 AND r.visibility IN ('engineer','shared','user:'||current_setting('brain.actor'))
 AND brain.readable(c,r.account_id,current_setting('brain.actor'))
 AND brain.dependencies(c,r.kind,r.data,current_setting('brain.actor'),0)
$$;
REVOKE ALL ON FUNCTION brain.host_slots(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION brain.host_slots(text) TO brain_app;
