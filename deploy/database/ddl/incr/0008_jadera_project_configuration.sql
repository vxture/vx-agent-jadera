-- R3.1 approved project/version/source increment; no startup migrations.

BEGIN;

CREATE TABLE IF NOT EXISTS proposal.setup_drafts(id uuid NOT NULL DEFAULT gen_random_uuid(),
tenant_id uuid NOT NULL,
workspace_id uuid NOT NULL,
product_id uuid NOT NULL,
org_id uuid,
created_at timestamp with time zone NOT NULL DEFAULT now(),
revision bigint NOT NULL DEFAULT 0,
updated_at timestamp with time zone NOT NULL DEFAULT now(),
actor_kind character varying(32) NOT NULL DEFAULT 'user'::character varying,
actor_ref character varying(200) NOT NULL DEFAULT 'usr_fixture'::character varying,
draft_key character varying(200) NOT NULL DEFAULT 'creation'::character varying,
payload jsonb NOT NULL DEFAULT '{}'::jsonb,
status character varying(32) NOT NULL DEFAULT 'active'::character varying,
submitted_project_id uuid,
CONSTRAINT pk_setup_drafts PRIMARY KEY(id),
CONSTRAINT uidx_setup_drafts_0 UNIQUE(tenant_id,workspace_id,product_id,id));

ALTER TABLE proposal.setup_drafts OWNER TO bidproposal_domain_owner;

CREATE TABLE IF NOT EXISTS proposal.setup_command_receipts(id uuid NOT NULL DEFAULT gen_random_uuid(),
tenant_id uuid NOT NULL,
workspace_id uuid NOT NULL,
product_id uuid NOT NULL,
org_id uuid,
created_at timestamp with time zone NOT NULL DEFAULT now(),
revision bigint NOT NULL DEFAULT 0,
updated_at timestamp with time zone NOT NULL DEFAULT now(),
actor_kind character varying(32) NOT NULL DEFAULT 'user'::character varying,
actor_ref character varying(200) NOT NULL DEFAULT 'usr_fixture'::character varying,
operation character varying(200) NOT NULL DEFAULT 'create'::character varying,
idempotency_key character varying(200) NOT NULL DEFAULT gen_random_uuid()::text,
request_hash character varying(64) NOT NULL DEFAULT repeat('a'::text,64),
status character varying(32) NOT NULL DEFAULT 'accepted'::character varying,
result_ref jsonb NOT NULL DEFAULT '{}'::jsonb,
project_id uuid,
CONSTRAINT pk_setup_command_receipts PRIMARY KEY(id),
CONSTRAINT uidx_setup_command_receipts_0 UNIQUE(tenant_id,workspace_id,product_id,id));

ALTER TABLE proposal.setup_command_receipts OWNER TO bidproposal_domain_owner;

CREATE TABLE IF NOT EXISTS proposal.project_configuration_revisions(id uuid NOT NULL DEFAULT gen_random_uuid(),
tenant_id uuid NOT NULL,
workspace_id uuid NOT NULL,
product_id uuid NOT NULL,
org_id uuid,
created_at timestamp with time zone NOT NULL DEFAULT now(),
project_id uuid NOT NULL,
configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
actor_kind character varying(32) NOT NULL DEFAULT 'user'::character varying,
actor_ref character varying(200) NOT NULL DEFAULT 'usr_fixture'::character varying,
CONSTRAINT pk_project_configuration_revisions PRIMARY KEY(id),
CONSTRAINT uidx_project_configuration_revisions_0 UNIQUE(tenant_id,workspace_id,product_id,id),
CONSTRAINT uidx_project_configuration_revisions_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,id),
CONSTRAINT fk_project_configuration_revisions_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED);

ALTER TABLE proposal.project_configuration_revisions OWNER TO bidproposal_domain_owner;

CREATE TABLE IF NOT EXISTS proposal.version_configuration_revisions(id uuid NOT NULL DEFAULT gen_random_uuid(),
tenant_id uuid NOT NULL,
workspace_id uuid NOT NULL,
product_id uuid NOT NULL,
org_id uuid,
created_at timestamp with time zone NOT NULL DEFAULT now(),
project_id uuid NOT NULL,
compilation_version_id uuid NOT NULL,
configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
actor_kind character varying(32) NOT NULL DEFAULT 'user'::character varying,
actor_ref character varying(200) NOT NULL DEFAULT 'usr_fixture'::character varying,
project_configuration_revision_id uuid NOT NULL,
project_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
CONSTRAINT pk_version_configuration_revisions PRIMARY KEY(id),
CONSTRAINT uidx_version_configuration_revisions_0 UNIQUE(tenant_id,workspace_id,product_id,id),
CONSTRAINT uidx_version_configuration_revisions_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,id),
CONSTRAINT fk_version_configuration_revisions_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED,
CONSTRAINT fk_version_configuration_revisions_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED);

ALTER TABLE proposal.version_configuration_revisions OWNER TO bidproposal_domain_owner;

CREATE TABLE IF NOT EXISTS proposal.source_relations(id uuid NOT NULL DEFAULT gen_random_uuid(),
tenant_id uuid NOT NULL,
workspace_id uuid NOT NULL,
product_id uuid NOT NULL,
org_id uuid,
created_at timestamp with time zone NOT NULL DEFAULT now(),
project_id uuid NOT NULL,
from_source_version_id uuid NOT NULL,
to_source_version_id uuid NOT NULL,
relation character varying(32) NOT NULL DEFAULT 'supplements'::character varying,
actor_kind character varying(32) NOT NULL DEFAULT 'user'::character varying,
actor_ref character varying(200) NOT NULL DEFAULT 'usr_fixture'::character varying,
CONSTRAINT pk_source_relations PRIMARY KEY(id),
CONSTRAINT uidx_source_relations_0 UNIQUE(tenant_id,workspace_id,product_id,id),
CONSTRAINT uidx_source_relations_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,id),
CONSTRAINT fk_source_relations_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED);

ALTER TABLE proposal.source_relations OWNER TO bidproposal_domain_owner;

CREATE TABLE IF NOT EXISTS proposal.change_events(id uuid NOT NULL DEFAULT gen_random_uuid(),
tenant_id uuid NOT NULL,
workspace_id uuid NOT NULL,
product_id uuid NOT NULL,
org_id uuid,
created_at timestamp with time zone NOT NULL DEFAULT now(),
project_id uuid NOT NULL,
compilation_version_id uuid,
kind character varying(200) NOT NULL DEFAULT 'configuration'::character varying,
change_hash character varying(64) NOT NULL DEFAULT repeat('a'::text,64),
details jsonb NOT NULL DEFAULT '{}'::jsonb,
actor_kind character varying(32) NOT NULL DEFAULT 'user'::character varying,
actor_ref character varying(200) NOT NULL DEFAULT 'usr_fixture'::character varying,
CONSTRAINT pk_change_events PRIMARY KEY(id),
CONSTRAINT uidx_change_events_0 UNIQUE(tenant_id,workspace_id,product_id,id),
CONSTRAINT uidx_change_events_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,id),
CONSTRAINT fk_change_events_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED);

ALTER TABLE proposal.change_events OWNER TO bidproposal_domain_owner;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_drafts'::regclass AND conname='chk_setup_drafts_0') THEN ALTER TABLE proposal.setup_drafts ADD CONSTRAINT chk_setup_drafts_0 CHECK(revision >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_drafts'::regclass AND conname='chk_setup_drafts_1') THEN ALTER TABLE proposal.setup_drafts ADD CONSTRAINT chk_setup_drafts_1 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_drafts'::regclass AND conname='chk_setup_drafts_2') THEN ALTER TABLE proposal.setup_drafts ADD CONSTRAINT chk_setup_drafts_2 CHECK(jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_command_receipts'::regclass AND conname='chk_setup_command_receipts_0') THEN ALTER TABLE proposal.setup_command_receipts ADD CONSTRAINT chk_setup_command_receipts_0 CHECK(revision >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_command_receipts'::regclass AND conname='chk_setup_command_receipts_1') THEN ALTER TABLE proposal.setup_command_receipts ADD CONSTRAINT chk_setup_command_receipts_1 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_command_receipts'::regclass AND conname='chk_setup_command_receipts_2') THEN ALTER TABLE proposal.setup_command_receipts ADD CONSTRAINT chk_setup_command_receipts_2 CHECK(jsonb_typeof(result_ref) = 'object' AND octet_length(result_ref::text) <= 65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.project_configuration_revisions'::regclass AND conname='chk_project_configuration_revisions_0') THEN ALTER TABLE proposal.project_configuration_revisions ADD CONSTRAINT chk_project_configuration_revisions_0 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.project_configuration_revisions'::regclass AND conname='chk_project_configuration_revisions_1') THEN ALTER TABLE proposal.project_configuration_revisions ADD CONSTRAINT chk_project_configuration_revisions_1 CHECK(jsonb_typeof(configuration) = 'object' AND octet_length(configuration::text) <= 65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.version_configuration_revisions'::regclass AND conname='chk_version_configuration_revisions_0') THEN ALTER TABLE proposal.version_configuration_revisions ADD CONSTRAINT chk_version_configuration_revisions_0 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.version_configuration_revisions'::regclass AND conname='chk_version_configuration_revisions_1') THEN ALTER TABLE proposal.version_configuration_revisions ADD CONSTRAINT chk_version_configuration_revisions_1 CHECK(jsonb_typeof(configuration) = 'object' AND octet_length(configuration::text) <= 65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.version_configuration_revisions'::regclass AND conname='chk_version_configuration_revisions_2') THEN ALTER TABLE proposal.version_configuration_revisions ADD CONSTRAINT chk_version_configuration_revisions_2 CHECK(jsonb_typeof(project_snapshot) = 'object' AND octet_length(project_snapshot::text) <= 65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.source_relations'::regclass AND conname='chk_source_relations_0') THEN ALTER TABLE proposal.source_relations ADD CONSTRAINT chk_source_relations_0 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.change_events'::regclass AND conname='chk_change_events_0') THEN ALTER TABLE proposal.change_events ADD CONSTRAINT chk_change_events_0 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.change_events'::regclass AND conname='chk_change_events_1') THEN ALTER TABLE proposal.change_events ADD CONSTRAINT chk_change_events_1 CHECK(jsonb_typeof(details) = 'object' AND octet_length(details::text) <= 65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_drafts'::regclass AND conname='chk_setup_drafts_3') THEN ALTER TABLE proposal.setup_drafts ADD CONSTRAINT chk_setup_drafts_3 CHECK(status IN ('active','submitted','abandoned')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_drafts'::regclass AND conname='chk_setup_drafts_4') THEN ALTER TABLE proposal.setup_drafts ADD CONSTRAINT chk_setup_drafts_4 CHECK(status <> 'submitted' OR submitted_project_id IS NOT NULL); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_drafts'::regclass AND conname='uidx_setup_drafts_1') THEN ALTER TABLE proposal.setup_drafts ADD CONSTRAINT uidx_setup_drafts_1 UNIQUE(tenant_id,workspace_id,product_id,actor_kind,actor_ref,draft_key); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_command_receipts'::regclass AND conname='uidx_setup_command_receipts_1') THEN ALTER TABLE proposal.setup_command_receipts ADD CONSTRAINT uidx_setup_command_receipts_1 UNIQUE(tenant_id,workspace_id,product_id,actor_kind,actor_ref,operation,idempotency_key); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_command_receipts'::regclass AND conname='chk_setup_command_receipts_3') THEN ALTER TABLE proposal.setup_command_receipts ADD CONSTRAINT chk_setup_command_receipts_3 CHECK(status IN ('accepted','succeeded')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_command_receipts'::regclass AND conname='chk_setup_command_receipts_4') THEN ALTER TABLE proposal.setup_command_receipts ADD CONSTRAINT chk_setup_command_receipts_4 CHECK(request_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_command_receipts'::regclass AND conname='chk_setup_command_receipts_5') THEN ALTER TABLE proposal.setup_command_receipts ADD CONSTRAINT chk_setup_command_receipts_5 CHECK(status <> 'succeeded' OR project_id IS NOT NULL); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_drafts'::regclass AND conname='fk_setup_drafts_0') THEN ALTER TABLE proposal.setup_drafts ADD CONSTRAINT fk_setup_drafts_0 FOREIGN KEY(tenant_id,workspace_id,product_id,submitted_project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.setup_command_receipts'::regclass AND conname='fk_setup_command_receipts_0') THEN ALTER TABLE proposal.setup_command_receipts ADD CONSTRAINT fk_setup_command_receipts_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.version_configuration_revisions'::regclass AND conname='fk_version_configuration_revisions_2') THEN ALTER TABLE proposal.version_configuration_revisions ADD CONSTRAINT fk_version_configuration_revisions_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,project_configuration_revision_id) REFERENCES proposal.project_configuration_revisions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.source_relations'::regclass AND conname='fk_source_relations_1') THEN ALTER TABLE proposal.source_relations ADD CONSTRAINT fk_source_relations_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,from_source_version_id) REFERENCES proposal.source_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.source_relations'::regclass AND conname='fk_source_relations_2') THEN ALTER TABLE proposal.source_relations ADD CONSTRAINT fk_source_relations_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,to_source_version_id) REFERENCES proposal.source_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.source_relations'::regclass AND conname='chk_source_relations_1') THEN ALTER TABLE proposal.source_relations ADD CONSTRAINT chk_source_relations_1 CHECK(relation IN ('supplements','amends','supersedes')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.source_relations'::regclass AND conname='chk_source_relations_2') THEN ALTER TABLE proposal.source_relations ADD CONSTRAINT chk_source_relations_2 CHECK(from_source_version_id <> to_source_version_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.source_relations'::regclass AND conname='uidx_source_relations_2') THEN ALTER TABLE proposal.source_relations ADD CONSTRAINT uidx_source_relations_2 UNIQUE(tenant_id,workspace_id,product_id,project_id,from_source_version_id,to_source_version_id,relation); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.change_events'::regclass AND conname='fk_change_events_1') THEN ALTER TABLE proposal.change_events ADD CONSTRAINT fk_change_events_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

ALTER TABLE proposal.projects ADD COLUMN IF NOT EXISTS business_number character varying(200);

ALTER TABLE proposal.projects ADD COLUMN IF NOT EXISTS current_configuration_revision_id uuid;

ALTER TABLE proposal.compilation_versions ADD COLUMN IF NOT EXISTS display_version_no bigint;

ALTER TABLE proposal.compilation_versions ADD COLUMN IF NOT EXISTS current_configuration_revision_id uuid;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.projects'::regclass AND conname='uidx_projects_2') THEN ALTER TABLE proposal.projects ADD CONSTRAINT uidx_projects_2 UNIQUE(tenant_id,workspace_id,product_id,business_number); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.compilation_versions'::regclass AND conname='uidx_compilation_versions_3') THEN ALTER TABLE proposal.compilation_versions ADD CONSTRAINT uidx_compilation_versions_3 UNIQUE(tenant_id,workspace_id,product_id,project_id,display_version_no); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.compilation_versions'::regclass AND conname='chk_compilation_versions_4') THEN ALTER TABLE proposal.compilation_versions ADD CONSTRAINT chk_compilation_versions_4 CHECK(display_version_no IS NULL OR display_version_no > 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.projects'::regclass AND conname='fk_projects_1') THEN ALTER TABLE proposal.projects ADD CONSTRAINT fk_projects_1 FOREIGN KEY(tenant_id,workspace_id,product_id,id,current_configuration_revision_id) REFERENCES proposal.project_configuration_revisions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.version_configuration_revisions'::regclass AND conname='uidx_version_configuration_revisions_2') THEN ALTER TABLE proposal.version_configuration_revisions ADD CONSTRAINT uidx_version_configuration_revisions_2 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.compilation_versions'::regclass AND conname='fk_compilation_versions_3') THEN ALTER TABLE proposal.compilation_versions ADD CONSTRAINT fk_compilation_versions_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,id,current_configuration_revision_id) REFERENCES proposal.version_configuration_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

GRANT UPDATE(revision,updated_at,name,current_main_source_version_id,basis_locked_at,status,deleted_at,business_number,current_configuration_revision_id) ON proposal.projects TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.projects;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.projects FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,name,current_main_source_version_id,basis_locked_at,status,deleted_at,business_number,current_configuration_revision_id');

GRANT UPDATE(revision,updated_at,name,response_scope,current_basis_revision_id,current_outline_revision_id,status,current_configuration_revision_id) ON proposal.compilation_versions TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.compilation_versions;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.compilation_versions FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,name,response_scope,current_basis_revision_id,current_outline_revision_id,status,current_configuration_revision_id');

CREATE INDEX IF NOT EXISTS idx_setup_drafts_0 ON proposal.setup_drafts(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON proposal.setup_drafts;

CREATE POLICY scope_read ON proposal.setup_drafts FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_insert ON proposal.setup_drafts;

CREATE POLICY scope_insert ON proposal.setup_drafts FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_update ON proposal.setup_drafts;

CREATE POLICY scope_update ON proposal.setup_drafts FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

ALTER TABLE proposal.setup_drafts ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.setup_drafts FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.setup_drafts FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.setup_drafts TO bidproposal_svc;

GRANT UPDATE(revision,updated_at,payload,status,submitted_project_id) ON proposal.setup_drafts TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.setup_drafts;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.setup_drafts FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,payload,status,submitted_project_id');

CREATE INDEX IF NOT EXISTS idx_setup_command_receipts_0 ON proposal.setup_command_receipts(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON proposal.setup_command_receipts;

CREATE POLICY scope_read ON proposal.setup_command_receipts FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_insert ON proposal.setup_command_receipts;

CREATE POLICY scope_insert ON proposal.setup_command_receipts FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_update ON proposal.setup_command_receipts;

CREATE POLICY scope_update ON proposal.setup_command_receipts FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

ALTER TABLE proposal.setup_command_receipts ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.setup_command_receipts FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.setup_command_receipts FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.setup_command_receipts TO bidproposal_svc;

GRANT UPDATE(revision,updated_at,status,result_ref,project_id) ON proposal.setup_command_receipts TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.setup_command_receipts;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.setup_command_receipts FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,status,result_ref,project_id');

CREATE INDEX IF NOT EXISTS idx_project_configuration_revisions_0 ON proposal.project_configuration_revisions(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON proposal.project_configuration_revisions;

CREATE POLICY scope_read ON proposal.project_configuration_revisions FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.project_configuration_revisions;

CREATE POLICY scope_insert ON proposal.project_configuration_revisions FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.project_configuration_revisions;

CREATE POLICY scope_update ON proposal.project_configuration_revisions FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.project_configuration_revisions ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.project_configuration_revisions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.project_configuration_revisions FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.project_configuration_revisions TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.project_configuration_revisions;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.project_configuration_revisions FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

CREATE INDEX IF NOT EXISTS idx_version_configuration_revisions_0 ON proposal.version_configuration_revisions(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON proposal.version_configuration_revisions;

CREATE POLICY scope_read ON proposal.version_configuration_revisions FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.version_configuration_revisions;

CREATE POLICY scope_insert ON proposal.version_configuration_revisions FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.version_configuration_revisions;

CREATE POLICY scope_update ON proposal.version_configuration_revisions FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.version_configuration_revisions ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.version_configuration_revisions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.version_configuration_revisions FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.version_configuration_revisions TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.version_configuration_revisions;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.version_configuration_revisions FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

CREATE INDEX IF NOT EXISTS idx_source_relations_0 ON proposal.source_relations(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON proposal.source_relations;

CREATE POLICY scope_read ON proposal.source_relations FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.source_relations;

CREATE POLICY scope_insert ON proposal.source_relations FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.source_relations;

CREATE POLICY scope_update ON proposal.source_relations FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.source_relations ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.source_relations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.source_relations FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.source_relations TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.source_relations;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.source_relations FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

CREATE INDEX IF NOT EXISTS idx_change_events_0 ON proposal.change_events(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON proposal.change_events;

CREATE POLICY scope_read ON proposal.change_events FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.change_events;

CREATE POLICY scope_insert ON proposal.change_events FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.change_events;

CREATE POLICY scope_update ON proposal.change_events FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.change_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.change_events FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.change_events FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.change_events TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.change_events;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.change_events FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

CREATE OR REPLACE FUNCTION proposal.protect_setup() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='setup_drafts' AND OLD.status<>'active' THEN RAISE EXCEPTION 'Draft is terminal' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='setup_command_receipts' AND OLD.status='succeeded' THEN RAISE EXCEPTION 'Receipt is terminal' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION proposal.protect_setup() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION proposal.protect_setup() FROM PUBLIC;

DROP TRIGGER IF EXISTS protect_setup ON proposal.setup_drafts;

CREATE TRIGGER protect_setup BEFORE UPDATE ON proposal.setup_drafts FOR EACH ROW EXECUTE FUNCTION proposal.protect_setup();

DROP TRIGGER IF EXISTS protect_setup ON proposal.setup_command_receipts;

CREATE TRIGGER protect_setup BEFORE UPDATE ON proposal.setup_command_receipts FOR EACH ROW EXECUTE FUNCTION proposal.protect_setup();

CREATE OR REPLACE FUNCTION proposal.protect_source_relation() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM id FROM proposal.projects WHERE id=NEW.project_id FOR UPDATE;
 IF EXISTS(WITH RECURSIVE reached(id) AS (SELECT NEW.to_source_version_id UNION SELECT r.to_source_version_id FROM proposal.source_relations r JOIN reached x ON r.from_source_version_id=x.id WHERE r.project_id=NEW.project_id) SELECT FROM reached WHERE id=NEW.from_source_version_id) THEN RAISE EXCEPTION 'Cyclic source relation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION proposal.protect_source_relation() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION proposal.protect_source_relation() FROM PUBLIC;
DROP TRIGGER IF EXISTS protect_source_relation ON proposal.source_relations;
CREATE TRIGGER protect_source_relation BEFORE INSERT ON proposal.source_relations FOR EACH ROW EXECUTE FUNCTION proposal.protect_source_relation();

COMMIT;
