-- Data foundation correction. Protected db-init only; no startup migration.

BEGIN;

ALTER TABLE proposal.projects ADD COLUMN IF NOT EXISTS created_by_kind character varying(32);

ALTER TABLE proposal.projects ADD COLUMN IF NOT EXISTS created_by_ref character varying(200);

ALTER TABLE proposal.projects ADD COLUMN IF NOT EXISTS owner_ref character varying(200);

ALTER TABLE proposal.projects ADD COLUMN IF NOT EXISTS access_level character varying(32) NOT NULL DEFAULT 'workspace_inherit'::character varying;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.projects'::regclass AND conname='chk_projects_3') THEN ALTER TABLE proposal.projects ADD CONSTRAINT chk_projects_3 CHECK((created_by_kind IS NULL) = (created_by_ref IS NULL)); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.projects'::regclass AND conname='chk_projects_4') THEN ALTER TABLE proposal.projects ADD CONSTRAINT chk_projects_4 CHECK(created_by_kind IS NULL OR created_by_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.projects'::regclass AND conname='chk_projects_5') THEN ALTER TABLE proposal.projects ADD CONSTRAINT chk_projects_5 CHECK(created_by_ref IS NULL OR length(btrim(created_by_ref)) BETWEEN 1 AND 200); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.projects'::regclass AND conname='chk_projects_6') THEN ALTER TABLE proposal.projects ADD CONSTRAINT chk_projects_6 CHECK(owner_ref IS NULL OR length(btrim(owner_ref)) BETWEEN 1 AND 200); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.projects'::regclass AND conname='chk_projects_7') THEN ALTER TABLE proposal.projects ADD CONSTRAINT chk_projects_7 CHECK(access_level = 'workspace_inherit'); END IF; END $$;

LOCK TABLE execution.artifacts IN ACCESS EXCLUSIVE MODE;

ALTER TABLE execution.artifacts ADD COLUMN IF NOT EXISTS compilation_version_id uuid;

ALTER TABLE execution.artifacts DISABLE TRIGGER protect_row;

UPDATE execution.artifacts a SET compilation_version_id=g.compilation_version_id FROM execution.runs r JOIN execution.goals g ON (g.tenant_id,g.workspace_id,g.product_id,g.project_id,g.id)=(r.tenant_id,r.workspace_id,r.product_id,r.project_id,r.goal_id) WHERE (a.tenant_id,a.workspace_id,a.product_id,a.project_id,a.run_id)=(r.tenant_id,r.workspace_id,r.product_id,r.project_id,r.id) AND a.compilation_version_id IS NULL;

ALTER TABLE execution.artifacts ENABLE TRIGGER protect_row;

ALTER TABLE execution.artifacts ALTER COLUMN compilation_version_id SET NOT NULL;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.artifacts'::regclass AND conname='fk_artifacts_5') THEN ALTER TABLE execution.artifacts ADD CONSTRAINT fk_artifacts_5 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.artifacts'::regclass AND conname='uidx_artifacts_3') THEN ALTER TABLE execution.artifacts ADD CONSTRAINT uidx_artifacts_3 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

CREATE OR REPLACE FUNCTION execution.bind_artifact_version() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE actual uuid;
BEGIN
 SELECT g.compilation_version_id INTO actual FROM execution.runs r JOIN execution.goals g ON (g.tenant_id,g.workspace_id,g.product_id,g.project_id,g.id)=(r.tenant_id,r.workspace_id,r.product_id,r.project_id,r.goal_id)
 WHERE (r.tenant_id,r.workspace_id,r.product_id,r.project_id,r.id)=(NEW.tenant_id,NEW.workspace_id,NEW.product_id,NEW.project_id,NEW.run_id);
 IF actual IS NOT NULL THEN
  IF NEW.compilation_version_id IS NOT NULL AND NEW.compilation_version_id<>actual THEN RAISE EXCEPTION 'Artifact version does not match its execution' USING ERRCODE='23514'; END IF;
  NEW.compilation_version_id:=actual;
 ELSIF TG_WHEN='AFTER' THEN
  RAISE EXCEPTION 'Artifact execution lineage is missing' USING ERRCODE='23503';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION execution.bind_artifact_version() OWNER TO jadera_domain_owner;

REVOKE ALL ON FUNCTION execution.bind_artifact_version() FROM PUBLIC;

DROP TRIGGER IF EXISTS bind_artifact_version ON execution.artifacts;

CREATE TRIGGER bind_artifact_version BEFORE INSERT ON execution.artifacts FOR EACH ROW EXECUTE FUNCTION execution.bind_artifact_version();

DROP TRIGGER IF EXISTS verify_artifact_version ON execution.artifacts;

CREATE CONSTRAINT TRIGGER verify_artifact_version AFTER INSERT ON execution.artifacts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION execution.bind_artifact_version();

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_revisions'::regclass AND conname='fk_chapter_revisions_5') THEN ALTER TABLE proposal.chapter_revisions ADD CONSTRAINT fk_chapter_revisions_5 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,artifact_id) REFERENCES execution.artifacts(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='fk_writing_candidates_6') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT fk_writing_candidates_6 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,artifact_id) REFERENCES execution.artifacts(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='fk_writing_reviews_5') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT fk_writing_reviews_5 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,artifact_id) REFERENCES execution.artifacts(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.findings'::regclass AND conname='fk_findings_4') THEN ALTER TABLE proposal.findings ADD CONSTRAINT fk_findings_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,evidence_artifact_id) REFERENCES execution.artifacts(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_dispositions'::regclass AND conname='fk_writing_dispositions_4') THEN ALTER TABLE proposal.writing_dispositions ADD CONSTRAINT fk_writing_dispositions_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,evidence_artifact_id) REFERENCES execution.artifacts(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='uidx_writing_candidates_2') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT uidx_writing_candidates_2 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='fk_writing_adoptions_5') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT fk_writing_adoptions_5 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,candidate_id) REFERENCES proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.deliveries'::regclass AND conname='uidx_deliveries_4') THEN ALTER TABLE document.deliveries ADD CONSTRAINT uidx_deliveries_4 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id,input_manifest_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.delivery_manifests'::regclass AND conname='fk_delivery_manifests_5') THEN ALTER TABLE document.delivery_manifests ADD CONSTRAINT fk_delivery_manifests_5 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,delivery_id,input_manifest_id) REFERENCES document.deliveries(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id,input_manifest_id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.delivery_manifests'::regclass AND conname='uidx_delivery_manifests_5') THEN ALTER TABLE document.delivery_manifests ADD CONSTRAINT uidx_delivery_manifests_5 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,delivery_id,id,manifest_hash); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document.formal_approvals'::regclass AND conname='fk_formal_approvals_4') THEN ALTER TABLE document.formal_approvals ADD CONSTRAINT fk_formal_approvals_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,delivery_id,delivery_manifest_id,manifest_hash) REFERENCES document.delivery_manifests(tenant_id,workspace_id,product_id,project_id,compilation_version_id,delivery_id,id,manifest_hash) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.chapter_resources(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,chapter_id uuid NOT NULL,chapter_revision_id uuid NOT NULL,file_version_id uuid NOT NULL,resource_key character varying(100) NOT NULL,resource_kind character varying(32) NOT NULL DEFAULT 'image'::character varying,usage character varying(32) NOT NULL DEFAULT 'prepared'::character varying,caption character varying(500) NOT NULL DEFAULT ''::character varying,alt_text character varying(2000) NOT NULL DEFAULT ''::character varying,sha256 character varying(64) NOT NULL,byte_size bigint NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_chapter_resources PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='uidx_chapter_resources_0') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT uidx_chapter_resources_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='uidx_chapter_resources_1') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT uidx_chapter_resources_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,chapter_revision_id,resource_key); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='fk_chapter_resources_0') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT fk_chapter_resources_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='fk_chapter_resources_1') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT fk_chapter_resources_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='fk_chapter_resources_2') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT fk_chapter_resources_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id) REFERENCES proposal.chapters(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='fk_chapter_resources_3') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT fk_chapter_resources_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,chapter_revision_id) REFERENCES proposal.chapter_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='fk_chapter_resources_4') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT fk_chapter_resources_4 FOREIGN KEY(tenant_id,workspace_id,product_id,file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='chk_chapter_resources_0') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT chk_chapter_resources_0 CHECK(resource_kind='image'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='chk_chapter_resources_1') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT chk_chapter_resources_1 CHECK(usage='prepared'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='chk_chapter_resources_2') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT chk_chapter_resources_2 CHECK(resource_key ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='chk_chapter_resources_3') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT chk_chapter_resources_3 CHECK(sha256 ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='chk_chapter_resources_4') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT chk_chapter_resources_4 CHECK(byte_size>0 AND byte_size<=20971520); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='chk_chapter_resources_5') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT chk_chapter_resources_5 CHECK(actor_kind IN ('user','service')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.chapter_resources'::regclass AND conname='chk_chapter_resources_6') THEN ALTER TABLE proposal.chapter_resources ADD CONSTRAINT chk_chapter_resources_6 CHECK(length(btrim(actor_ref)) BETWEEN 1 AND 200); END IF; END $$;

ALTER TABLE proposal.chapter_resources OWNER TO jadera_domain_owner;

CREATE INDEX IF NOT EXISTS idx_chapter_resources_0 ON proposal.chapter_resources(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,chapter_revision_id);

DROP POLICY IF EXISTS scope_read ON proposal.chapter_resources;

CREATE POLICY scope_read ON proposal.chapter_resources FOR SELECT TO jadera_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.chapter_resources;

CREATE POLICY scope_insert ON proposal.chapter_resources FOR INSERT TO jadera_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.chapter_resources;

CREATE POLICY scope_update ON proposal.chapter_resources FOR UPDATE TO jadera_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.chapter_resources ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.chapter_resources FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.chapter_resources FROM PUBLIC,jadera_svc;

GRANT SELECT,INSERT ON proposal.chapter_resources TO jadera_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.chapter_resources;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.chapter_resources FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

COMMIT;
