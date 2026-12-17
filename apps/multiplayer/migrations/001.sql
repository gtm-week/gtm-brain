-- The cluster and these roles belong only to this disposable demo.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'brain_app') THEN
    CREATE ROLE brain_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS brain;
REVOKE ALL ON SCHEMA brain FROM PUBLIC;
GRANT USAGE ON SCHEMA brain TO brain_app;
CREATE TABLE IF NOT EXISTS brain.companies (
  id text PRIMARY KEY, name text NOT NULL, timezone text NOT NULL DEFAULT 'Europe/Warsaw',
  clock timestamptz NOT NULL, settings jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS brain.identities (id text PRIMARY KEY, name text NOT NULL);
CREATE TABLE IF NOT EXISTS brain.memberships (
  company_id text REFERENCES brain.companies(id), user_id text REFERENCES brain.identities(id),
  role text NOT NULL CHECK(role IN ('rep','engineer','worker')), active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1, PRIMARY KEY(company_id,user_id)
);
CREATE TABLE IF NOT EXISTS brain.sessions (
  token_hash text PRIMARY KEY, user_id text REFERENCES brain.identities(id), expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS brain.records (
  company_id text REFERENCES brain.companies(id), id text NOT NULL, kind text NOT NULL,
  account_id text, business_key text, visibility text NOT NULL DEFAULT 'shared',
  revision integer NOT NULL DEFAULT 1, data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id,id), UNIQUE(company_id,kind,business_key),
  FOREIGN KEY(company_id,account_id) REFERENCES brain.records(company_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS brain.versions (
  company_id text, record_id text, revision integer NOT NULL, actor text NOT NULL,
  data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id,record_id,revision),
  FOREIGN KEY(company_id,record_id) REFERENCES brain.records(company_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS brain.commands (
  company_id text REFERENCES brain.companies(id), actor text NOT NULL, key text NOT NULL,
  digest text NOT NULL, status integer NOT NULL, result jsonb NOT NULL,
  PRIMARY KEY(company_id,actor,key)
);
CREATE TABLE IF NOT EXISTS brain.changes (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id text REFERENCES brain.companies(id), record_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(company_id,record_id) REFERENCES brain.records(company_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS brain.deliveries (
  company_id text REFERENCES brain.companies(id), connection_id text NOT NULL, event_id text NOT NULL,
  digest text NOT NULL, receipt jsonb NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id,connection_id,event_id)
);
CREATE TABLE IF NOT EXISTS brain.outbox (
  company_id text REFERENCES brain.companies(id), run_id text NOT NULL,
  runtime_id text, attempts integer NOT NULL DEFAULT 0, acknowledged boolean NOT NULL DEFAULT false,
  last_attempt timestamptz, PRIMARY KEY(company_id,run_id),
  FOREIGN KEY(company_id,run_id) REFERENCES brain.records(company_id,id) ON DELETE CASCADE
);
CREATE OR REPLACE FUNCTION brain.member_role(c text, u text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, brain AS $$
  SELECT role FROM brain.memberships WHERE company_id=c AND user_id=u AND active
$$;
CREATE OR REPLACE FUNCTION brain.allowed(c text, v text DEFAULT 'shared') RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT c = current_setting('brain.company',true) AND
    brain.member_role(c,current_setting('brain.actor',true)) IS NOT NULL AND
    (v='shared' OR v='user:'||current_setting('brain.actor',true) OR
      (v='engineer' AND brain.member_role(c,current_setting('brain.actor',true))='engineer'))
$$;
-- Deny stale derivatives at read time when a supporting source becomes private.
-- SECURITY DEFINER reads only to evaluate visibility; it returns no source data.
CREATE OR REPLACE FUNCTION brain.readable(c text, rid text, u text, depth integer DEFAULT 0) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, brain AS $$
DECLARE r brain.records; dep text; role_name text;
BEGIN
  IF depth>8 THEN RETURN false; END IF;
  role_name:=brain.member_role(c,u);
  IF role_name IS NULL THEN RETURN false; END IF;
  SELECT * INTO r FROM brain.records WHERE company_id=c AND id=rid;
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT (r.visibility='shared' OR r.visibility='user:'||u OR (r.visibility='engineer' AND role_name='engineer')) THEN RETURN false; END IF;
  IF r.kind='claim' AND r.data->>'source' IS NOT NULL AND NOT brain.readable(c,r.data->>'source',u,depth+1) THEN RETURN false; END IF;
  FOR dep IN SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(r.data->'evidence')='array' THEN r.data->'evidence' ELSE '[]'::jsonb END) LOOP
    IF EXISTS(SELECT 1 FROM brain.records WHERE company_id=c AND id=dep) AND NOT brain.readable(c,dep,u,depth+1) THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END $$;
CREATE OR REPLACE FUNCTION brain.dependencies_readable(c text, kind text, data jsonb, u text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, brain AS $$
DECLARE dep text;
BEGIN
  IF kind='claim' AND data->>'source' IS NOT NULL AND NOT brain.readable(c,data->>'source',u) THEN RETURN false; END IF;
  FOR dep IN SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(data->'evidence')='array' THEN data->'evidence' ELSE '[]'::jsonb END) LOOP
    IF EXISTS(SELECT 1 FROM brain.records WHERE company_id=c AND id=dep) AND NOT brain.readable(c,dep,u) THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END $$;
CREATE OR REPLACE FUNCTION brain.authenticate(h text) RETURNS TABLE(user_id text, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, brain AS $$
  SELECT i.id,i.name FROM brain.sessions s JOIN brain.identities i ON i.id=s.user_id
  WHERE s.token_hash=h AND s.expires_at>now()
$$;
CREATE OR REPLACE FUNCTION brain.my_companies(u text) RETURNS TABLE(id text,name text,role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, brain AS $$
  SELECT c.id,c.name,m.role FROM brain.companies c JOIN brain.memberships m ON m.company_id=c.id
  WHERE m.user_id=u AND m.active AND m.role <> 'worker'
$$;
-- Demo authentication is deliberately separate from a production identity provider.
CREATE OR REPLACE FUNCTION brain.demo_session(u text,h text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, brain AS $$
BEGIN
  IF u NOT IN ('jo','alex','riley') THEN RAISE EXCEPTION 'Unknown demo identity'; END IF;
  INSERT INTO brain.sessions VALUES(h,u,now()+interval '8 hours');
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA brain FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA brain TO brain_app;
GRANT SELECT,UPDATE ON brain.companies TO brain_app;
GRANT SELECT ON brain.identities,brain.memberships TO brain_app;
GRANT SELECT,INSERT,UPDATE ON brain.records,brain.commands,brain.deliveries,brain.outbox TO brain_app;
GRANT SELECT,INSERT ON brain.versions,brain.changes TO brain_app;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA brain TO brain_app;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['companies','memberships','records','versions','commands','changes','deliveries','outbox'] LOOP
    EXECUTE format('ALTER TABLE brain.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS tenant ON brain.%I',t);
  END LOOP;
END $$;
CREATE POLICY tenant ON brain.companies USING (brain.allowed(id));
CREATE POLICY tenant ON brain.memberships USING (brain.allowed(company_id));
CREATE POLICY tenant ON brain.records USING (brain.allowed(company_id,visibility) AND brain.dependencies_readable(company_id,kind,data,current_setting('brain.actor'))) WITH CHECK (brain.allowed(company_id,visibility));
CREATE POLICY tenant ON brain.versions USING (EXISTS(SELECT 1 FROM brain.records r WHERE r.company_id=versions.company_id AND r.id=record_id AND brain.dependencies_readable(versions.company_id,r.kind,versions.data,current_setting('brain.actor'))));
CREATE POLICY tenant ON brain.commands USING (brain.allowed(company_id) AND actor=current_setting('brain.actor',true));
CREATE POLICY tenant ON brain.changes USING (EXISTS(SELECT 1 FROM brain.records r WHERE r.company_id=changes.company_id AND r.id=record_id));
CREATE POLICY tenant ON brain.deliveries USING (brain.allowed(company_id));
CREATE POLICY tenant ON brain.outbox USING (brain.allowed(company_id));
CREATE INDEX IF NOT EXISTS records_kind ON brain.records(company_id,kind);
CREATE INDEX IF NOT EXISTS changes_company ON brain.changes(company_id,seq);
