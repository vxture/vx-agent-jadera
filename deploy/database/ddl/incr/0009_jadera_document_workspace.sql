-- R3.2 additive document workspace; never auto-run in application startup.

BEGIN;

CREATE TABLE IF NOT EXISTS document.asset_bindings(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),revision bigint NOT NULL DEFAULT 0,updated_at timestamp with time zone NOT NULL DEFAULT now(),asset_id uuid NOT NULL,initial_file_version_id uuid NOT NULL,context_hash character varying(64) NOT NULL,project_id uuid,compilation_version_id uuid,draft_id uuid,edit_owner_session_id uuid,edit_lease_expires_at timestamp with time zone,edit_fence bigint NOT NULL DEFAULT 0,actor_kind character varying(32) NOT NULL DEFAULT 'user'::character varying,actor_ref character varying(200) NOT NULL DEFAULT nullif(current_setting('jadera.actor_ref',true),''),CONSTRAINT pk_asset_bindings PRIMARY KEY(id),CONSTRAINT uidx_asset_bindings_0 UNIQUE(tenant_id,workspace_id,product_id,id));

CREATE TABLE IF NOT EXISTS document.document_operations(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),revision bigint NOT NULL DEFAULT 0,updated_at timestamp with time zone NOT NULL DEFAULT now(),binding_id uuid NOT NULL,office_session_id uuid,kind character varying(32) NOT NULL,idempotency_key character varying(200) NOT NULL,request_hash character varying(64) NOT NULL,base_file_version_id uuid NOT NULL,expected_revision bigint NOT NULL DEFAULT 0,candidate_file_version_id uuid,asset_version_id uuid,run_id uuid,status character varying(32) NOT NULL DEFAULT 'queued'::character varying,error_code character varying(64),actor_kind character varying(32) NOT NULL DEFAULT 'user'::character varying,actor_ref character varying(200) NOT NULL DEFAULT nullif(current_setting('jadera.actor_ref',true),''),CONSTRAINT pk_document_operations PRIMARY KEY(id),CONSTRAINT uidx_document_operations_0 UNIQUE(tenant_id,workspace_id,product_id,id));

CREATE TABLE IF NOT EXISTS document.file_derivations(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),revision bigint NOT NULL DEFAULT 0,updated_at timestamp with time zone NOT NULL DEFAULT now(),input_file_version_id uuid NOT NULL,operation_id uuid NOT NULL,output_file_version_id uuid NOT NULL,output_format character varying(32) NOT NULL,input_hash character varying(64) NOT NULL,output_hash character varying(64) NOT NULL,CONSTRAINT pk_file_derivations PRIMARY KEY(id),CONSTRAINT uidx_file_derivations_0 UNIQUE(tenant_id,workspace_id,product_id,id));

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS actor_kind character varying(32) NOT NULL DEFAULT 'user'::character varying;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS actor_ref character varying(200) NOT NULL DEFAULT 'legacy-unbound'::character varying;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS project_id uuid;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS compilation_version_id uuid;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS draft_id uuid;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS binding_id uuid;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS credential_ref character varying(200);

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS acl_hash character varying(64);

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS fetch_digest character varying(64);

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS remote_session_id uuid;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS lease_expires_at timestamp with time zone;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS edit_deadline timestamp with time zone;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS provider_expires_at timestamp with time zone;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS editor_config_ref character varying(200);

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS edit_fence bigint NOT NULL DEFAULT 0;

ALTER TABLE document.office_sessions ADD COLUMN IF NOT EXISTS closing_at timestamp with time zone;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='chk_asset_bindings_0') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT chk_asset_bindings_0 CHECK(revision >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='chk_document_operations_0') THEN ALTER TABLE document.document_operations ADD CONSTRAINT chk_document_operations_0 CHECK(revision >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.file_derivations'::regclass AND conname='chk_file_derivations_0') THEN ALTER TABLE document.file_derivations ADD CONSTRAINT chk_file_derivations_0 CHECK(revision >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='chk_asset_bindings_1') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT chk_asset_bindings_1 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='chk_document_operations_1') THEN ALTER TABLE document.document_operations ADD CONSTRAINT chk_document_operations_1 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.office_sessions'::regclass AND conname='chk_office_sessions_5') THEN ALTER TABLE document.office_sessions ADD CONSTRAINT chk_office_sessions_5 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='chk_asset_bindings_2') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT chk_asset_bindings_2 CHECK((draft_id IS NOT NULL AND project_id IS NULL AND compilation_version_id IS NULL) OR (draft_id IS NULL AND project_id IS NOT NULL)); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='uidx_asset_bindings_1') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT uidx_asset_bindings_1 UNIQUE(tenant_id,workspace_id,product_id,asset_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='uidx_asset_bindings_2') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT uidx_asset_bindings_2 UNIQUE(tenant_id,workspace_id,product_id,context_hash,initial_file_version_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='fk_asset_bindings_0') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT fk_asset_bindings_0 FOREIGN KEY(tenant_id,workspace_id,product_id,asset_id) REFERENCES document.assets(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='fk_asset_bindings_1') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT fk_asset_bindings_1 FOREIGN KEY(tenant_id,workspace_id,product_id,initial_file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='fk_asset_bindings_2') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT fk_asset_bindings_2 FOREIGN KEY(tenant_id,workspace_id,product_id,draft_id) REFERENCES proposal.setup_drafts(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='fk_asset_bindings_3') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT fk_asset_bindings_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='fk_asset_bindings_4') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT fk_asset_bindings_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='fk_document_operations_0') THEN ALTER TABLE document.document_operations ADD CONSTRAINT fk_document_operations_0 FOREIGN KEY(tenant_id,workspace_id,product_id,binding_id) REFERENCES document.asset_bindings(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='fk_document_operations_1') THEN ALTER TABLE document.document_operations ADD CONSTRAINT fk_document_operations_1 FOREIGN KEY(tenant_id,workspace_id,product_id,office_session_id) REFERENCES document.office_sessions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='fk_document_operations_2') THEN ALTER TABLE document.document_operations ADD CONSTRAINT fk_document_operations_2 FOREIGN KEY(tenant_id,workspace_id,product_id,base_file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='fk_document_operations_3') THEN ALTER TABLE document.document_operations ADD CONSTRAINT fk_document_operations_3 FOREIGN KEY(tenant_id,workspace_id,product_id,candidate_file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='fk_document_operations_4') THEN ALTER TABLE document.document_operations ADD CONSTRAINT fk_document_operations_4 FOREIGN KEY(tenant_id,workspace_id,product_id,asset_version_id) REFERENCES document.asset_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='fk_document_operations_5') THEN ALTER TABLE document.document_operations ADD CONSTRAINT fk_document_operations_5 FOREIGN KEY(tenant_id,workspace_id,product_id,run_id) REFERENCES execution.runs(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='uidx_document_operations_1') THEN ALTER TABLE document.document_operations ADD CONSTRAINT uidx_document_operations_1 UNIQUE(tenant_id,workspace_id,product_id,actor_kind,actor_ref,kind,idempotency_key); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='chk_document_operations_2') THEN ALTER TABLE document.document_operations ADD CONSTRAINT chk_document_operations_2 CHECK(kind IN ('text_save','office_create','office_save','conversion')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='chk_document_operations_3') THEN ALTER TABLE document.document_operations ADD CONSTRAINT chk_document_operations_3 CHECK(status IN ('queued','receiving','candidate','succeeded','conflict','failed','unknown')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='chk_document_operations_4') THEN ALTER TABLE document.document_operations ADD CONSTRAINT chk_document_operations_4 CHECK(expected_revision >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='chk_document_operations_5') THEN ALTER TABLE document.document_operations ADD CONSTRAINT chk_document_operations_5 CHECK(status <> 'succeeded' OR asset_version_id IS NOT NULL OR kind='office_create'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.office_sessions'::regclass AND conname='fk_office_sessions_1') THEN ALTER TABLE document.office_sessions ADD CONSTRAINT fk_office_sessions_1 FOREIGN KEY(tenant_id,workspace_id,product_id,binding_id) REFERENCES document.asset_bindings(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.office_sessions'::regclass AND conname='uidx_office_sessions_2') THEN ALTER TABLE document.office_sessions ADD CONSTRAINT uidx_office_sessions_2 UNIQUE(tenant_id,workspace_id,product_id,remote_session_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.office_sessions'::regclass AND conname='uidx_office_sessions_3') THEN ALTER TABLE document.office_sessions ADD CONSTRAINT uidx_office_sessions_3 UNIQUE(tenant_id,workspace_id,product_id,actor_kind,actor_ref,provider_session_ref); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.office_sessions'::regclass AND conname='fk_office_sessions_2') THEN ALTER TABLE document.office_sessions ADD CONSTRAINT fk_office_sessions_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.office_sessions'::regclass AND conname='fk_office_sessions_3') THEN ALTER TABLE document.office_sessions ADD CONSTRAINT fk_office_sessions_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.office_sessions'::regclass AND conname='fk_office_sessions_4') THEN ALTER TABLE document.office_sessions ADD CONSTRAINT fk_office_sessions_4 FOREIGN KEY(tenant_id,workspace_id,product_id,draft_id) REFERENCES proposal.setup_drafts(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='fk_asset_bindings_5') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT fk_asset_bindings_5 FOREIGN KEY(tenant_id,workspace_id,product_id,edit_owner_session_id) REFERENCES document.office_sessions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='chk_asset_bindings_3') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT chk_asset_bindings_3 CHECK(edit_fence >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.office_sessions'::regclass AND conname='chk_office_sessions_6') THEN ALTER TABLE document.office_sessions ADD CONSTRAINT chk_office_sessions_6 CHECK(credential_ref IS NULL OR ((draft_id IS NOT NULL AND project_id IS NULL AND compilation_version_id IS NULL) OR (draft_id IS NULL AND project_id IS NOT NULL))); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.file_derivations'::regclass AND conname='fk_file_derivations_0') THEN ALTER TABLE document.file_derivations ADD CONSTRAINT fk_file_derivations_0 FOREIGN KEY(tenant_id,workspace_id,product_id,input_file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.file_derivations'::regclass AND conname='fk_file_derivations_1') THEN ALTER TABLE document.file_derivations ADD CONSTRAINT fk_file_derivations_1 FOREIGN KEY(tenant_id,workspace_id,product_id,output_file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.file_derivations'::regclass AND conname='fk_file_derivations_2') THEN ALTER TABLE document.file_derivations ADD CONSTRAINT fk_file_derivations_2 FOREIGN KEY(tenant_id,workspace_id,product_id,operation_id) REFERENCES document.document_operations(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.file_derivations'::regclass AND conname='uidx_file_derivations_1') THEN ALTER TABLE document.file_derivations ADD CONSTRAINT uidx_file_derivations_1 UNIQUE(tenant_id,workspace_id,product_id,operation_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.asset_bindings'::regclass AND conname='chk_asset_bindings_4') THEN ALTER TABLE document.asset_bindings ADD CONSTRAINT chk_asset_bindings_4 CHECK(context_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.document_operations'::regclass AND conname='chk_document_operations_6') THEN ALTER TABLE document.document_operations ADD CONSTRAINT chk_document_operations_6 CHECK(request_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.file_derivations'::regclass AND conname='chk_file_derivations_1') THEN ALTER TABLE document.file_derivations ADD CONSTRAINT chk_file_derivations_1 CHECK(input_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.file_derivations'::regclass AND conname='chk_file_derivations_2') THEN ALTER TABLE document.file_derivations ADD CONSTRAINT chk_file_derivations_2 CHECK(output_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

ALTER TABLE document.asset_bindings OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_asset_bindings_0 ON document.asset_bindings(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON document.asset_bindings;

CREATE POLICY scope_read ON document.asset_bindings FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND (draft_id IS NULL OR (actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''))));

DROP POLICY IF EXISTS scope_insert ON document.asset_bindings;

CREATE POLICY scope_insert ON document.asset_bindings FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND (draft_id IS NULL OR (actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''))));

DROP POLICY IF EXISTS scope_update ON document.asset_bindings;

CREATE POLICY scope_update ON document.asset_bindings FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND (draft_id IS NULL OR (actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')))) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND (draft_id IS NULL OR (actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''))));

ALTER TABLE document.asset_bindings ENABLE ROW LEVEL SECURITY;

ALTER TABLE document.asset_bindings FORCE ROW LEVEL SECURITY;

REVOKE ALL ON document.asset_bindings FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON document.asset_bindings TO bidproposal_svc;

GRANT UPDATE(revision,updated_at,context_hash,project_id,compilation_version_id,draft_id,edit_owner_session_id,edit_lease_expires_at,edit_fence) ON document.asset_bindings TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON document.asset_bindings;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON document.asset_bindings FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,context_hash,project_id,compilation_version_id,draft_id,edit_owner_session_id,edit_lease_expires_at,edit_fence');

ALTER TABLE document.document_operations OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_document_operations_0 ON document.document_operations(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON document.document_operations;

CREATE POLICY scope_read ON document.document_operations FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_insert ON document.document_operations;

CREATE POLICY scope_insert ON document.document_operations FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_update ON document.document_operations;

CREATE POLICY scope_update ON document.document_operations FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

ALTER TABLE document.document_operations ENABLE ROW LEVEL SECURITY;

ALTER TABLE document.document_operations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON document.document_operations FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON document.document_operations TO bidproposal_svc;

GRANT UPDATE(revision,updated_at,candidate_file_version_id,asset_version_id,run_id,status,error_code) ON document.document_operations TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON document.document_operations;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON document.document_operations FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,candidate_file_version_id,asset_version_id,run_id,status,error_code');

ALTER TABLE document.file_derivations OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_file_derivations_0 ON document.file_derivations(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON document.file_derivations;

CREATE POLICY scope_read ON document.file_derivations FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON document.file_derivations;

CREATE POLICY scope_insert ON document.file_derivations FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON document.file_derivations;

CREATE POLICY scope_update ON document.file_derivations FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE document.file_derivations ENABLE ROW LEVEL SECURITY;

ALTER TABLE document.file_derivations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON document.file_derivations FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON document.file_derivations TO bidproposal_svc;

GRANT UPDATE(revision,updated_at) ON document.file_derivations TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON document.file_derivations;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON document.file_derivations FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at');

DROP POLICY IF EXISTS scope_read ON document.office_sessions;

CREATE POLICY scope_read ON document.office_sessions FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_insert ON document.office_sessions;

CREATE POLICY scope_insert ON document.office_sessions FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_update ON document.office_sessions;

CREATE POLICY scope_update ON document.office_sessions FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

ALTER TABLE document.office_sessions ENABLE ROW LEVEL SECURITY;

ALTER TABLE document.office_sessions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON document.office_sessions FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON document.office_sessions TO bidproposal_svc;

GRANT UPDATE(revision,updated_at,status,credential_ref,remote_session_id,lease_expires_at,edit_deadline,provider_expires_at,closing_at) ON document.office_sessions TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON document.office_sessions;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON document.office_sessions FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,status,credential_ref,remote_session_id,lease_expires_at,edit_deadline,provider_expires_at,closing_at');

CREATE OR REPLACE FUNCTION document.protect_document_operation() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$ BEGIN
 IF TG_TABLE_NAME='document_operations' AND OLD.status IN ('succeeded','conflict') THEN RAISE EXCEPTION 'Document operation is terminal' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='office_sessions' THEN IF OLD.remote_session_id IS NOT NULL AND (NEW.remote_session_id IS DISTINCT FROM OLD.remote_session_id OR NEW.edit_deadline IS DISTINCT FROM OLD.edit_deadline OR NEW.provider_expires_at IS DISTINCT FROM OLD.provider_expires_at) THEN RAISE EXCEPTION 'Editor identity is immutable' USING ERRCODE='23514'; END IF; END IF;
 RETURN NEW; END $$;
ALTER FUNCTION document.protect_document_operation() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION document.protect_document_operation() FROM PUBLIC;

DROP TRIGGER IF EXISTS protect_document_operation ON document.document_operations;

CREATE TRIGGER protect_document_operation BEFORE UPDATE ON document.document_operations FOR EACH ROW EXECUTE FUNCTION document.protect_document_operation();

DROP TRIGGER IF EXISTS protect_document_operation ON document.office_sessions;

CREATE TRIGGER protect_document_operation BEFORE UPDATE ON document.office_sessions FOR EACH ROW EXECUTE FUNCTION document.protect_document_operation();

COMMIT;
