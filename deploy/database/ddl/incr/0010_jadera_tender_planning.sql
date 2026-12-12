-- R3.3 additive business domain. Explicit migration only.

BEGIN;

CREATE TABLE IF NOT EXISTS proposal.tender_workflows(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),revision bigint NOT NULL DEFAULT 0,updated_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,input_fingerprint character varying(64) NOT NULL,analysis_id uuid NOT NULL,basis_revision_id uuid NOT NULL,run_id uuid,baseline_id uuid,outline_revision_id uuid,policy jsonb NOT NULL DEFAULT '{}'::jsonb,CONSTRAINT pk_tender_workflows PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='uidx_tender_workflows_0') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT uidx_tender_workflows_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='uidx_tender_workflows_1') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT uidx_tender_workflows_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='fk_tender_workflows_0') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT fk_tender_workflows_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='fk_tender_workflows_1') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT fk_tender_workflows_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='chk_tender_workflows_0') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT chk_tender_workflows_0 CHECK(revision >= 0); END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.requirement_baselines(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,basis_revision_id uuid NOT NULL,analysis_id uuid NOT NULL,input_fingerprint character varying(64) NOT NULL,set_hash character varying(64) NOT NULL,policy jsonb NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_requirement_baselines PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_baselines'::regclass AND conname='uidx_requirement_baselines_0') THEN ALTER TABLE proposal.requirement_baselines ADD CONSTRAINT uidx_requirement_baselines_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_baselines'::regclass AND conname='uidx_requirement_baselines_1') THEN ALTER TABLE proposal.requirement_baselines ADD CONSTRAINT uidx_requirement_baselines_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_baselines'::regclass AND conname='fk_requirement_baselines_0') THEN ALTER TABLE proposal.requirement_baselines ADD CONSTRAINT fk_requirement_baselines_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_baselines'::regclass AND conname='fk_requirement_baselines_1') THEN ALTER TABLE proposal.requirement_baselines ADD CONSTRAINT fk_requirement_baselines_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.baseline_members(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,baseline_id uuid NOT NULL,requirement_id uuid NOT NULL,requirement_revision_id uuid NOT NULL,disposition character varying(32) NOT NULL,CONSTRAINT pk_baseline_members PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.baseline_members'::regclass AND conname='uidx_baseline_members_0') THEN ALTER TABLE proposal.baseline_members ADD CONSTRAINT uidx_baseline_members_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.baseline_members'::regclass AND conname='uidx_baseline_members_1') THEN ALTER TABLE proposal.baseline_members ADD CONSTRAINT uidx_baseline_members_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.baseline_members'::regclass AND conname='fk_baseline_members_0') THEN ALTER TABLE proposal.baseline_members ADD CONSTRAINT fk_baseline_members_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.baseline_members'::regclass AND conname='fk_baseline_members_1') THEN ALTER TABLE proposal.baseline_members ADD CONSTRAINT fk_baseline_members_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.tender_issues(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,analysis_id uuid NOT NULL,root_key character varying(64) NOT NULL,title text NOT NULL,detail text NOT NULL,affected_keys jsonb NOT NULL,options jsonb NOT NULL,CONSTRAINT pk_tender_issues PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_issues'::regclass AND conname='uidx_tender_issues_0') THEN ALTER TABLE proposal.tender_issues ADD CONSTRAINT uidx_tender_issues_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_issues'::regclass AND conname='uidx_tender_issues_1') THEN ALTER TABLE proposal.tender_issues ADD CONSTRAINT uidx_tender_issues_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_issues'::regclass AND conname='fk_tender_issues_0') THEN ALTER TABLE proposal.tender_issues ADD CONSTRAINT fk_tender_issues_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_issues'::regclass AND conname='fk_tender_issues_1') THEN ALTER TABLE proposal.tender_issues ADD CONSTRAINT fk_tender_issues_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.tender_decisions(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,issue_id uuid NOT NULL,choice integer,resolution_kind character varying(32) NOT NULL DEFAULT 'selection'::character varying,evidence jsonb NOT NULL DEFAULT '[]'::jsonb,note text NOT NULL,effects jsonb NOT NULL,input_fingerprint character varying(64) NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_tender_decisions PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='uidx_tender_decisions_0') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT uidx_tender_decisions_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='uidx_tender_decisions_1') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT uidx_tender_decisions_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='fk_tender_decisions_0') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT fk_tender_decisions_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='fk_tender_decisions_1') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT fk_tender_decisions_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='uidx_tender_workflows_2') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT uidx_tender_workflows_2 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_issues'::regclass AND conname='uidx_tender_issues_2') THEN ALTER TABLE proposal.tender_issues ADD CONSTRAINT uidx_tender_issues_2 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,analysis_id,root_key); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='uidx_tender_decisions_2') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT uidx_tender_decisions_2 UNIQUE(tenant_id,workspace_id,product_id,issue_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.baseline_members'::regclass AND conname='uidx_baseline_members_2') THEN ALTER TABLE proposal.baseline_members ADD CONSTRAINT uidx_baseline_members_2 UNIQUE(tenant_id,workspace_id,product_id,baseline_id,requirement_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='fk_tender_workflows_2') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT fk_tender_workflows_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,basis_revision_id) REFERENCES proposal.basis_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_baselines'::regclass AND conname='fk_requirement_baselines_2') THEN ALTER TABLE proposal.requirement_baselines ADD CONSTRAINT fk_requirement_baselines_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,basis_revision_id) REFERENCES proposal.basis_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='fk_tender_workflows_3') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT fk_tender_workflows_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,run_id) REFERENCES execution.runs(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='fk_tender_workflows_4') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT fk_tender_workflows_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,baseline_id) REFERENCES proposal.requirement_baselines(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='fk_tender_workflows_5') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT fk_tender_workflows_5 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,outline_revision_id) REFERENCES proposal.outline_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.baseline_members'::regclass AND conname='fk_baseline_members_2') THEN ALTER TABLE proposal.baseline_members ADD CONSTRAINT fk_baseline_members_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,baseline_id) REFERENCES proposal.requirement_baselines(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.baseline_members'::regclass AND conname='fk_baseline_members_3') THEN ALTER TABLE proposal.baseline_members ADD CONSTRAINT fk_baseline_members_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,requirement_id,requirement_revision_id) REFERENCES proposal.requirement_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,requirement_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='fk_tender_decisions_2') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT fk_tender_decisions_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,issue_id) REFERENCES proposal.tender_issues(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.baseline_members'::regclass AND conname='chk_baseline_members_0') THEN ALTER TABLE proposal.baseline_members ADD CONSTRAINT chk_baseline_members_0 CHECK(disposition IN ('included','excluded')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='chk_tender_decisions_0') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT chk_tender_decisions_0 CHECK(choice >= 0 AND choice < 6); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='chk_tender_decisions_1') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT chk_tender_decisions_1 CHECK(resolution_kind IN ('selection','source_warning','deferred')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='chk_tender_decisions_2') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT chk_tender_decisions_2 CHECK((resolution_kind='selection' AND choice IS NOT NULL) OR (resolution_kind<>'selection' AND choice IS NULL)); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='chk_tender_workflows_1') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT chk_tender_workflows_1 CHECK(input_fingerprint ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_workflows'::regclass AND conname='chk_tender_workflows_2') THEN ALTER TABLE proposal.tender_workflows ADD CONSTRAINT chk_tender_workflows_2 CHECK(jsonb_typeof(policy) IN ('object','array') AND octet_length(policy::text)<=65536); END IF; END $$;

ALTER TABLE proposal.tender_workflows OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_tender_workflows_0 ON proposal.tender_workflows(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_tender_workflows_1 ON proposal.tender_workflows(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_tender_workflows_2 ON proposal.tender_workflows(tenant_id,workspace_id,product_id,project_id,compilation_version_id,basis_revision_id);

CREATE INDEX IF NOT EXISTS idx_tender_workflows_3 ON proposal.tender_workflows(tenant_id,workspace_id,product_id,project_id,run_id);

CREATE INDEX IF NOT EXISTS idx_tender_workflows_4 ON proposal.tender_workflows(tenant_id,workspace_id,product_id,project_id,compilation_version_id,baseline_id);

CREATE INDEX IF NOT EXISTS idx_tender_workflows_5 ON proposal.tender_workflows(tenant_id,workspace_id,product_id,project_id,compilation_version_id,outline_revision_id);

CREATE INDEX IF NOT EXISTS idx_tender_workflows_6 ON proposal.tender_workflows(tenant_id,workspace_id,product_id,updated_at);

DROP POLICY IF EXISTS scope_read ON proposal.tender_workflows;

CREATE POLICY scope_read ON proposal.tender_workflows FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.tender_workflows;

CREATE POLICY scope_insert ON proposal.tender_workflows FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.tender_workflows;

CREATE POLICY scope_update ON proposal.tender_workflows FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.tender_workflows ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.tender_workflows FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.tender_workflows FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.tender_workflows TO bidproposal_svc;

GRANT UPDATE(revision,updated_at,input_fingerprint,analysis_id,basis_revision_id,run_id,baseline_id,outline_revision_id,policy) ON proposal.tender_workflows TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.tender_workflows;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.tender_workflows FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,input_fingerprint,analysis_id,basis_revision_id,run_id,baseline_id,outline_revision_id,policy');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_baselines'::regclass AND conname='chk_requirement_baselines_0') THEN ALTER TABLE proposal.requirement_baselines ADD CONSTRAINT chk_requirement_baselines_0 CHECK(input_fingerprint ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_baselines'::regclass AND conname='chk_requirement_baselines_1') THEN ALTER TABLE proposal.requirement_baselines ADD CONSTRAINT chk_requirement_baselines_1 CHECK(set_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_baselines'::regclass AND conname='chk_requirement_baselines_2') THEN ALTER TABLE proposal.requirement_baselines ADD CONSTRAINT chk_requirement_baselines_2 CHECK(jsonb_typeof(policy) IN ('object','array') AND octet_length(policy::text)<=65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_baselines'::regclass AND conname='chk_requirement_baselines_3') THEN ALTER TABLE proposal.requirement_baselines ADD CONSTRAINT chk_requirement_baselines_3 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.requirement_baselines OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_requirement_baselines_0 ON proposal.requirement_baselines(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_requirement_baselines_1 ON proposal.requirement_baselines(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_requirement_baselines_2 ON proposal.requirement_baselines(tenant_id,workspace_id,product_id,project_id,compilation_version_id,basis_revision_id);

CREATE INDEX IF NOT EXISTS idx_requirement_baselines_3 ON proposal.requirement_baselines(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.requirement_baselines;

CREATE POLICY scope_read ON proposal.requirement_baselines FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.requirement_baselines;

CREATE POLICY scope_insert ON proposal.requirement_baselines FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.requirement_baselines;

CREATE POLICY scope_update ON proposal.requirement_baselines FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.requirement_baselines ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.requirement_baselines FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.requirement_baselines FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.requirement_baselines TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.requirement_baselines;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.requirement_baselines FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

ALTER TABLE proposal.baseline_members OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_baseline_members_0 ON proposal.baseline_members(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_baseline_members_1 ON proposal.baseline_members(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_baseline_members_2 ON proposal.baseline_members(tenant_id,workspace_id,product_id,project_id,compilation_version_id,baseline_id);

CREATE INDEX IF NOT EXISTS idx_baseline_members_3 ON proposal.baseline_members(tenant_id,workspace_id,product_id,project_id,compilation_version_id,requirement_id,requirement_revision_id);

CREATE INDEX IF NOT EXISTS idx_baseline_members_4 ON proposal.baseline_members(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.baseline_members;

CREATE POLICY scope_read ON proposal.baseline_members FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.baseline_members;

CREATE POLICY scope_insert ON proposal.baseline_members FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.baseline_members;

CREATE POLICY scope_update ON proposal.baseline_members FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.baseline_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.baseline_members FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.baseline_members FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.baseline_members TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.baseline_members;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.baseline_members FOR EACH ROW EXECUTE FUNCTION execution.protect_row('L','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_issues'::regclass AND conname='chk_tender_issues_0') THEN ALTER TABLE proposal.tender_issues ADD CONSTRAINT chk_tender_issues_0 CHECK(jsonb_typeof(affected_keys) IN ('object','array') AND octet_length(affected_keys::text)<=65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_issues'::regclass AND conname='chk_tender_issues_1') THEN ALTER TABLE proposal.tender_issues ADD CONSTRAINT chk_tender_issues_1 CHECK(jsonb_typeof(options) IN ('object','array') AND octet_length(options::text)<=65536); END IF; END $$;

ALTER TABLE proposal.tender_issues OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_tender_issues_0 ON proposal.tender_issues(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_tender_issues_1 ON proposal.tender_issues(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_tender_issues_2 ON proposal.tender_issues(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.tender_issues;

CREATE POLICY scope_read ON proposal.tender_issues FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.tender_issues;

CREATE POLICY scope_insert ON proposal.tender_issues FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.tender_issues;

CREATE POLICY scope_update ON proposal.tender_issues FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.tender_issues ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.tender_issues FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.tender_issues FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.tender_issues TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.tender_issues;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.tender_issues FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='chk_tender_decisions_3') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT chk_tender_decisions_3 CHECK(jsonb_typeof(evidence) IN ('object','array') AND octet_length(evidence::text)<=65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='chk_tender_decisions_4') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT chk_tender_decisions_4 CHECK(jsonb_typeof(effects) IN ('object','array') AND octet_length(effects::text)<=65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='chk_tender_decisions_5') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT chk_tender_decisions_5 CHECK(input_fingerprint ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decisions'::regclass AND conname='chk_tender_decisions_6') THEN ALTER TABLE proposal.tender_decisions ADD CONSTRAINT chk_tender_decisions_6 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.tender_decisions OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_tender_decisions_0 ON proposal.tender_decisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_tender_decisions_1 ON proposal.tender_decisions(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_tender_decisions_2 ON proposal.tender_decisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,issue_id);

CREATE INDEX IF NOT EXISTS idx_tender_decisions_3 ON proposal.tender_decisions(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.tender_decisions;

CREATE POLICY scope_read ON proposal.tender_decisions FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.tender_decisions;

CREATE POLICY scope_insert ON proposal.tender_decisions FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.tender_decisions;

CREATE POLICY scope_update ON proposal.tender_decisions FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.tender_decisions ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.tender_decisions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.tender_decisions FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.tender_decisions TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.tender_decisions;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.tender_decisions FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

CREATE UNIQUE INDEX IF NOT EXISTS uidx_outline_logical_key ON proposal.outline_nodes(tenant_id,workspace_id,product_id,outline_revision_id,(section_spec->>'logicalKey')) WHERE section_spec ? 'logicalKey';

COMMIT;
