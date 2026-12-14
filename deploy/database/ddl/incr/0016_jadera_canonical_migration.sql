-- Plan560 canonical migration. Explicit isolated db-init only.

BEGIN;

CREATE TABLE IF NOT EXISTS proposal.migration_batches(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),revision bigint NOT NULL DEFAULT 0,updated_at timestamp with time zone NOT NULL DEFAULT now(),source_fingerprint character varying(64) NOT NULL,export_hash character varying(64) NOT NULL,mapping_hash character varying(64) NOT NULL,importer_version character varying(64) NOT NULL,source_namespace character varying(64) NOT NULL,status character varying(32) NOT NULL DEFAULT 'prepared'::character varying,actor_kind character varying(32) NOT NULL DEFAULT 'service'::character varying,actor_ref character varying(200) NOT NULL,source_record_count integer NOT NULL,archive_file_version_id uuid NOT NULL,CONSTRAINT pk_migration_batches PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='uidx_migration_batches_0') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT uidx_migration_batches_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='uidx_migration_batches_1') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT uidx_migration_batches_1 UNIQUE(tenant_id,workspace_id,product_id,source_fingerprint); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='fk_migration_batches_0') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT fk_migration_batches_0 FOREIGN KEY(tenant_id,workspace_id,product_id,archive_file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='chk_migration_batches_0') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT chk_migration_batches_0 CHECK(revision >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='chk_migration_batches_1') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT chk_migration_batches_1 CHECK(status IN ('prepared','completed')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='chk_migration_batches_2') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT chk_migration_batches_2 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='chk_migration_batches_3') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT chk_migration_batches_3 CHECK(source_record_count >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='chk_migration_batches_4') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT chk_migration_batches_4 CHECK(source_fingerprint ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='chk_migration_batches_5') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT chk_migration_batches_5 CHECK(export_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='chk_migration_batches_6') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT chk_migration_batches_6 CHECK(mapping_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_batches'::regclass AND conname='chk_migration_batches_7') THEN ALTER TABLE proposal.migration_batches ADD CONSTRAINT chk_migration_batches_7 CHECK(source_namespace ~ '^[0-9a-f]{64}$'); END IF; END $$;

ALTER TABLE proposal.migration_batches OWNER TO jadera_domain_owner;

CREATE INDEX IF NOT EXISTS idx_migration_batches_0 ON proposal.migration_batches(tenant_id,workspace_id,product_id);

DROP POLICY IF EXISTS scope_read ON proposal.migration_batches;

CREATE POLICY scope_read ON proposal.migration_batches FOR SELECT TO jadera_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.migration_batches;

CREATE POLICY scope_insert ON proposal.migration_batches FOR INSERT TO jadera_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.migration_batches;

CREATE POLICY scope_update ON proposal.migration_batches FOR UPDATE TO jadera_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.migration_batches ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.migration_batches FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.migration_batches FROM PUBLIC,jadera_svc;

GRANT SELECT,INSERT ON proposal.migration_batches TO jadera_svc;

GRANT UPDATE(revision,updated_at,status) ON proposal.migration_batches TO jadera_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.migration_batches;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.migration_batches FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,status');

CREATE TABLE IF NOT EXISTS proposal.migration_items(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),visibility character varying(32) NOT NULL DEFAULT 'workspace'::character varying,owner_actor_ref character varying(200),batch_id uuid NOT NULL,container_key character varying(500) NOT NULL,source_key character varying(1000) NOT NULL,source_hash character varying(64) NOT NULL,category character varying(32) NOT NULL,disposition character varying(32) NOT NULL,reason_code character varying(100) NOT NULL,title character varying(500) NOT NULL,source_time timestamp with time zone,project_id uuid,compilation_version_id uuid,file_version_id uuid,body_text text,safe_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,CONSTRAINT pk_migration_items PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='uidx_migration_items_0') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT uidx_migration_items_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='uidx_migration_items_1') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT uidx_migration_items_1 UNIQUE(tenant_id,workspace_id,product_id,batch_id,container_key,source_key); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='fk_migration_items_0') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT fk_migration_items_0 FOREIGN KEY(tenant_id,workspace_id,product_id,batch_id) REFERENCES proposal.migration_batches(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='fk_migration_items_1') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT fk_migration_items_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='fk_migration_items_2') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT fk_migration_items_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='fk_migration_items_3') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT fk_migration_items_3 FOREIGN KEY(tenant_id,workspace_id,product_id,file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='chk_migration_items_0') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT chk_migration_items_0 CHECK(visibility IN ('workspace','private','operator')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='chk_migration_items_1') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT chk_migration_items_1 CHECK(category IN ('project','library','document','file','task','audit','journal','other')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='chk_migration_items_2') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT chk_migration_items_2 CHECK(disposition IN ('canonical','historical','quarantined','redacted')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='chk_migration_items_3') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT chk_migration_items_3 CHECK(jsonb_typeof(safe_metadata) = 'object' AND octet_length(safe_metadata::text) <= 8192); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='chk_migration_items_4') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT chk_migration_items_4 CHECK(body_text IS NULL OR octet_length(body_text) <= 262144); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.migration_items'::regclass AND conname='chk_migration_items_5') THEN ALTER TABLE proposal.migration_items ADD CONSTRAINT chk_migration_items_5 CHECK(source_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

ALTER TABLE proposal.migration_items OWNER TO jadera_domain_owner;

CREATE INDEX IF NOT EXISTS idx_migration_items_0 ON proposal.migration_items(tenant_id,workspace_id,product_id);

CREATE INDEX IF NOT EXISTS idx_migration_items_1 ON proposal.migration_items(tenant_id,workspace_id,product_id,container_key,category,created_at);

CREATE INDEX IF NOT EXISTS idx_migration_items_2 ON proposal.migration_items(tenant_id,workspace_id,product_id,project_id,category,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.migration_items;

CREATE POLICY scope_read ON proposal.migration_items FOR SELECT TO jadera_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND (visibility='workspace' OR visibility='private' AND owner_actor_ref=current_setting('jadera.actor_ref',true) OR current_setting('jadera.actor_kind',true)='service'));

DROP POLICY IF EXISTS scope_insert ON proposal.migration_items;

CREATE POLICY scope_insert ON proposal.migration_items FOR INSERT TO jadera_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.migration_items;

CREATE POLICY scope_update ON proposal.migration_items FOR UPDATE TO jadera_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.migration_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.migration_items FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.migration_items FROM PUBLIC,jadera_svc;

GRANT SELECT,INSERT ON proposal.migration_items TO jadera_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.migration_items;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.migration_items FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

COMMIT;
