-- A calendar reassignment cannot transfer access to a previous recording.
-- Engineers still need to remove held copies when retention is revoked.
DROP POLICY IF EXISTS retained_host_copy ON brain.call_archive;
CREATE POLICY retained_host_copy ON brain.call_archive AS RESTRICTIVE FOR SELECT USING (
 brain.member_role(company_id,current_setting('brain.actor')) = 'engineer'
 OR record_id IN (
   SELECT id FROM brain.host_slots(company_id) WHERE data->>'retention' = 'stored'
 )
);

-- Older imports carried the stored flag forward on every booking revision.
-- Quarantine changed occurrences without deleting archived evidence or editing history.
WITH held AS (
 UPDATE brain.records r
 SET data = jsonb_set(data,'{retention}','"review"'), revision = revision + 1, updated_at = now()
 WHERE kind = 'appointment' AND data->>'retention' = 'stored'
 AND EXISTS (
   SELECT 1 FROM brain.versions v
   WHERE v.company_id = r.company_id AND v.record_id = r.id
   AND v.data->>'retention' = 'stored'
   AND (v.data->>'host', v.data->>'start', v.data->>'status') IS DISTINCT FROM
       (r.data->>'host', r.data->>'start', r.data->>'status')
 )
 RETURNING company_id,id,revision,data
), logged AS (
 INSERT INTO brain.versions(company_id,record_id,revision,actor,data)
 SELECT company_id,id,revision,'migration:005',data FROM held
 RETURNING company_id,record_id
)
INSERT INTO brain.changes(company_id,record_id) SELECT company_id,record_id FROM logged;
