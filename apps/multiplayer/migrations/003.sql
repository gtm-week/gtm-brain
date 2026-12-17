-- Only active worker memberships are eligible for recovery.
CREATE OR REPLACE FUNCTION brain.worker_companies() RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, brain AS $$
 SELECT company_id FROM brain.memberships WHERE user_id='worker' AND role='worker' AND active
$$;
REVOKE ALL ON FUNCTION brain.worker_companies() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION brain.worker_companies() TO brain_app;

-- The same dependency graph gates current rows, historical versions and replays.
-- Source labels are not references. Explicit evidence (including scalar IDs) always is.
CREATE OR REPLACE FUNCTION brain.dependencies(c text, k text, d jsonb, u text, depth integer)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,brain AS $$
DECLARE dep text; refs jsonb:=coalesce(nullif(d->'evidence','null'), '[]');
BEGIN
 IF depth>10 THEN RETURN false; END IF;
 IF jsonb_typeof(refs)<>'array' THEN refs:=jsonb_build_array(refs); END IF;
 FOR dep IN
   SELECT jsonb_array_elements_text(refs)
   UNION SELECT d->>'source' WHERE k IN ('claim','case') AND d ? 'source'
   UNION SELECT d->>'lastOutcome' WHERE k='work' AND d ? 'lastOutcome'
   UNION SELECT d->>'work' WHERE k IN ('preference','escalation') AND d ? 'work'
   UNION SELECT d->>'submission' WHERE k='run' AND d ? 'submission'
   UNION SELECT d->>'latestSubmission' WHERE k='account' AND d ? 'latestSubmission'
   UNION SELECT jsonb_array_elements_text(d->'handoffs') WHERE k IN ('run','decision') AND jsonb_typeof(d->'handoffs')='array'
   UNION SELECT suggestion->>'workId' FROM jsonb_array_elements(CASE WHEN k='review' AND jsonb_typeof(d->'suggestions')='array' THEN d->'suggestions' ELSE '[]' END) AS suggestion
   UNION SELECT d->>'claim' WHERE k='case' AND d ? 'claim'
 LOOP
   IF dep IS NULL OR NOT brain.readable(c,dep,u,depth+1) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION brain.readable(c text, rid text, u text, depth integer DEFAULT 0)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,brain AS $$
DECLARE r brain.records; role_name text;
BEGIN
 IF depth>10 THEN RETURN false; END IF;
 role_name:=brain.member_role(c,u);
 IF role_name IS NULL THEN RETURN false; END IF;
 SELECT * INTO r FROM brain.records WHERE company_id=c AND id=rid;
 IF NOT FOUND OR NOT (r.visibility='shared' OR r.visibility='user:'||u OR
   (r.visibility='engineer' AND role_name='engineer')) THEN RETURN false; END IF;
 RETURN brain.dependencies(c,r.kind,r.data,u,depth);
END $$;
CREATE OR REPLACE FUNCTION brain.dependencies_readable(c text, kind text, data jsonb, u text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,brain AS $$
 SELECT brain.dependencies(c,kind,data,u,0)
$$;
REVOKE ALL ON FUNCTION brain.dependencies(text,text,jsonb,text,integer) FROM PUBLIC;
