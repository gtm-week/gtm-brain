-- Keep removable text out of versions, replay receipts and change events.
CREATE TABLE IF NOT EXISTS brain.call_archive (
 company_id text, record_id text, digest text NOT NULL, segments jsonb NOT NULL,
 PRIMARY KEY(company_id,record_id),
 FOREIGN KEY(company_id,record_id) REFERENCES brain.records(company_id,id) ON DELETE CASCADE
);
ALTER TABLE brain.call_archive ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS archive_access ON brain.call_archive;
CREATE POLICY archive_access ON brain.call_archive USING (
 brain.allowed(company_id) AND EXISTS (
 SELECT 1 FROM brain.records r WHERE r.company_id=call_archive.company_id
 AND r.id=record_id AND r.kind='appointment' AND (
 brain.member_role(r.company_id,current_setting('brain.actor'))='engineer'
 OR (r.data->>'host'=current_setting('brain.actor') AND r.data->>'status'='confirmed')
 )))
 WITH CHECK (brain.allowed(company_id,'engineer'));
GRANT SELECT,INSERT,DELETE ON brain.call_archive TO brain_app;
CREATE OR REPLACE FUNCTION brain.host_slots(c text) RETURNS TABLE(id text,kind text,account_id text,data jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,brain AS $$
 SELECT r.id,r.kind,r.account_id,r.data FROM brain.records r WHERE r.company_id=c
 AND brain.allowed(c) AND r.kind='appointment' AND r.data->>'status'='confirmed'
 AND r.data->>'host'=current_setting('brain.actor')
 AND brain.readable(c,r.account_id,current_setting('brain.actor'))
$$;
REVOKE ALL ON FUNCTION brain.host_slots(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION brain.host_slots(text) TO brain_app;
DROP POLICY IF EXISTS host_archive ON brain.call_archive;
CREATE POLICY host_archive ON brain.call_archive FOR SELECT USING (
 record_id IN (SELECT id FROM brain.host_slots(company_id))
);
