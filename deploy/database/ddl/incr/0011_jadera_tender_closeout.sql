-- R3.3 additive business domain. Explicit migration only.

BEGIN;

CREATE TABLE IF NOT EXISTS proposal.requirement_relations(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,from_revision_id uuid NOT NULL,to_revision_id uuid NOT NULL,relation_kind character varying(32) NOT NULL,event_kind character varying(32) NOT NULL,prior_relation_id uuid,basis_revision_id uuid NOT NULL,condition_hash character varying(64) NOT NULL,reason text NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_requirement_relations PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='uidx_requirement_relations_0') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT uidx_requirement_relations_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='uidx_requirement_relations_1') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT uidx_requirement_relations_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='fk_requirement_relations_0') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT fk_requirement_relations_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='fk_requirement_relations_1') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT fk_requirement_relations_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.outline_lineage(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,from_outline_id uuid NOT NULL,from_node_id uuid NOT NULL,to_outline_id uuid NOT NULL,to_node_id uuid NOT NULL,operation character varying(32) NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_outline_lineage PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='uidx_outline_lineage_0') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT uidx_outline_lineage_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='uidx_outline_lineage_1') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT uidx_outline_lineage_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='fk_outline_lineage_0') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT fk_outline_lineage_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='fk_outline_lineage_1') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT fk_outline_lineage_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='fk_requirement_relations_2') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT fk_requirement_relations_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,from_revision_id) REFERENCES proposal.requirement_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='fk_requirement_relations_3') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT fk_requirement_relations_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,to_revision_id) REFERENCES proposal.requirement_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='fk_requirement_relations_4') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT fk_requirement_relations_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,basis_revision_id) REFERENCES proposal.basis_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='fk_requirement_relations_5') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT fk_requirement_relations_5 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,prior_relation_id) REFERENCES proposal.requirement_relations(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='chk_requirement_relations_0') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT chk_requirement_relations_0 CHECK(relation_kind IN ('equivalent','contains','related','conflict')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='chk_requirement_relations_1') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT chk_requirement_relations_1 CHECK(event_kind IN ('link','unlink')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='chk_requirement_relations_2') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT chk_requirement_relations_2 CHECK((event_kind='link' AND prior_relation_id IS NULL) OR (event_kind='unlink' AND prior_relation_id IS NOT NULL)); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='chk_requirement_relations_3') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT chk_requirement_relations_3 CHECK(from_revision_id<>to_revision_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='fk_outline_lineage_2') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT fk_outline_lineage_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,from_outline_id,from_node_id) REFERENCES proposal.outline_nodes(tenant_id,workspace_id,product_id,project_id,compilation_version_id,outline_revision_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='fk_outline_lineage_3') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT fk_outline_lineage_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,to_outline_id,to_node_id) REFERENCES proposal.outline_nodes(tenant_id,workspace_id,product_id,project_id,compilation_version_id,outline_revision_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='chk_outline_lineage_0') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT chk_outline_lineage_0 CHECK(operation IN ('split','merge')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='chk_outline_lineage_1') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT chk_outline_lineage_1 CHECK(from_outline_id<>to_outline_id AND from_node_id<>to_node_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='uidx_outline_lineage_2') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT uidx_outline_lineage_2 UNIQUE(tenant_id,workspace_id,product_id,from_node_id,to_node_id); END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.tender_decision_revisions(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,issue_id uuid NOT NULL,choice integer,resolution_kind character varying(32) NOT NULL,evidence jsonb NOT NULL,note text NOT NULL,effects jsonb NOT NULL,input_fingerprint character varying(64) NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_tender_decision_revisions PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='uidx_tender_decision_revisions_0') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT uidx_tender_decision_revisions_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='uidx_tender_decision_revisions_1') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT uidx_tender_decision_revisions_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='fk_tender_decision_revisions_0') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT fk_tender_decision_revisions_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='fk_tender_decision_revisions_1') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT fk_tender_decision_revisions_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='fk_tender_decision_revisions_2') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT fk_tender_decision_revisions_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,issue_id) REFERENCES proposal.tender_issues(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='chk_tender_decision_revisions_0') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT chk_tender_decision_revisions_0 CHECK(resolution_kind IN ('selection','source_warning','deferred')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='chk_tender_decision_revisions_1') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT chk_tender_decision_revisions_1 CHECK(choice >= 0 AND choice < 6); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='chk_tender_decision_revisions_2') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT chk_tender_decision_revisions_2 CHECK((resolution_kind='selection' AND choice IS NOT NULL) OR (resolution_kind<>'selection' AND choice IS NULL)); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='chk_requirement_relations_4') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT chk_requirement_relations_4 CHECK(condition_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.requirement_relations'::regclass AND conname='chk_requirement_relations_5') THEN ALTER TABLE proposal.requirement_relations ADD CONSTRAINT chk_requirement_relations_5 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.requirement_relations OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_requirement_relations_0 ON proposal.requirement_relations(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_requirement_relations_1 ON proposal.requirement_relations(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_requirement_relations_2 ON proposal.requirement_relations(tenant_id,workspace_id,product_id,project_id,compilation_version_id,from_revision_id);

CREATE INDEX IF NOT EXISTS idx_requirement_relations_3 ON proposal.requirement_relations(tenant_id,workspace_id,product_id,project_id,compilation_version_id,to_revision_id);

CREATE INDEX IF NOT EXISTS idx_requirement_relations_4 ON proposal.requirement_relations(tenant_id,workspace_id,product_id,project_id,compilation_version_id,basis_revision_id);

CREATE INDEX IF NOT EXISTS idx_requirement_relations_5 ON proposal.requirement_relations(tenant_id,workspace_id,product_id,project_id,compilation_version_id,prior_relation_id);

CREATE INDEX IF NOT EXISTS idx_requirement_relations_6 ON proposal.requirement_relations(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.requirement_relations;

CREATE POLICY scope_read ON proposal.requirement_relations FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.requirement_relations;

CREATE POLICY scope_insert ON proposal.requirement_relations FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.requirement_relations;

CREATE POLICY scope_update ON proposal.requirement_relations FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.requirement_relations ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.requirement_relations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.requirement_relations FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.requirement_relations TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.requirement_relations;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.requirement_relations FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.outline_lineage'::regclass AND conname='chk_outline_lineage_2') THEN ALTER TABLE proposal.outline_lineage ADD CONSTRAINT chk_outline_lineage_2 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.outline_lineage OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_outline_lineage_0 ON proposal.outline_lineage(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_outline_lineage_1 ON proposal.outline_lineage(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_outline_lineage_2 ON proposal.outline_lineage(tenant_id,workspace_id,product_id,project_id,compilation_version_id,from_outline_id,from_node_id);

CREATE INDEX IF NOT EXISTS idx_outline_lineage_3 ON proposal.outline_lineage(tenant_id,workspace_id,product_id,project_id,compilation_version_id,to_outline_id,to_node_id);

CREATE INDEX IF NOT EXISTS idx_outline_lineage_4 ON proposal.outline_lineage(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.outline_lineage;

CREATE POLICY scope_read ON proposal.outline_lineage FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.outline_lineage;

CREATE POLICY scope_insert ON proposal.outline_lineage FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.outline_lineage;

CREATE POLICY scope_update ON proposal.outline_lineage FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.outline_lineage ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.outline_lineage FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.outline_lineage FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.outline_lineage TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.outline_lineage;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.outline_lineage FOR EACH ROW EXECUTE FUNCTION execution.protect_row('L','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='chk_tender_decision_revisions_3') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT chk_tender_decision_revisions_3 CHECK(jsonb_typeof(evidence) IN ('object','array') AND octet_length(evidence::text)<=65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='chk_tender_decision_revisions_4') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT chk_tender_decision_revisions_4 CHECK(jsonb_typeof(effects) IN ('object','array') AND octet_length(effects::text)<=65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='chk_tender_decision_revisions_5') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT chk_tender_decision_revisions_5 CHECK(input_fingerprint ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.tender_decision_revisions'::regclass AND conname='chk_tender_decision_revisions_6') THEN ALTER TABLE proposal.tender_decision_revisions ADD CONSTRAINT chk_tender_decision_revisions_6 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.tender_decision_revisions OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_tender_decision_revisions_0 ON proposal.tender_decision_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_tender_decision_revisions_1 ON proposal.tender_decision_revisions(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_tender_decision_revisions_2 ON proposal.tender_decision_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,issue_id);

CREATE INDEX IF NOT EXISTS idx_tender_decision_revisions_3 ON proposal.tender_decision_revisions(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.tender_decision_revisions;

CREATE POLICY scope_read ON proposal.tender_decision_revisions FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.tender_decision_revisions;

CREATE POLICY scope_insert ON proposal.tender_decision_revisions FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.tender_decision_revisions;

CREATE POLICY scope_update ON proposal.tender_decision_revisions FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.tender_decision_revisions ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.tender_decision_revisions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.tender_decision_revisions FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.tender_decision_revisions TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.tender_decision_revisions;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.tender_decision_revisions FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

COMMIT;
