-- R3.4 additive writing/review domain. Explicit migration only.

BEGIN;

CREATE TABLE IF NOT EXISTS proposal.writing_workflows(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),revision bigint NOT NULL DEFAULT 0,updated_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,run_id uuid,goal_id uuid,handoff_hash character varying(64) NOT NULL,basis_revision_id uuid NOT NULL,window_no integer NOT NULL DEFAULT 0,policy jsonb NOT NULL,status character varying(32) NOT NULL DEFAULT 'ready'::character varying,CONSTRAINT pk_writing_workflows PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='uidx_writing_workflows_0') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT uidx_writing_workflows_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='uidx_writing_workflows_1') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT uidx_writing_workflows_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='fk_writing_workflows_0') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT fk_writing_workflows_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='fk_writing_workflows_1') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT fk_writing_workflows_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='chk_writing_workflows_0') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT chk_writing_workflows_0 CHECK(revision >= 0); END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.writing_bindings(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,logical_key character varying(64) NOT NULL,chapter_id uuid NOT NULL,CONSTRAINT pk_writing_bindings PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_bindings'::regclass AND conname='uidx_writing_bindings_0') THEN ALTER TABLE proposal.writing_bindings ADD CONSTRAINT uidx_writing_bindings_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_bindings'::regclass AND conname='uidx_writing_bindings_1') THEN ALTER TABLE proposal.writing_bindings ADD CONSTRAINT uidx_writing_bindings_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_bindings'::regclass AND conname='fk_writing_bindings_0') THEN ALTER TABLE proposal.writing_bindings ADD CONSTRAINT fk_writing_bindings_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_bindings'::regclass AND conname='fk_writing_bindings_1') THEN ALTER TABLE proposal.writing_bindings ADD CONSTRAINT fk_writing_bindings_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.writing_candidates(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,chapter_id uuid NOT NULL,unit_key character varying(100) NOT NULL,unit_index integer NOT NULL,unit_count integer NOT NULL,outline_revision_id uuid NOT NULL,outline_node_id uuid NOT NULL,base_revision_id uuid,artifact_id uuid NOT NULL,input_fingerprint character varying(64) NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_writing_candidates PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='uidx_writing_candidates_0') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT uidx_writing_candidates_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='uidx_writing_candidates_1') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT uidx_writing_candidates_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='fk_writing_candidates_0') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT fk_writing_candidates_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='fk_writing_candidates_1') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT fk_writing_candidates_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.writing_reviews(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,review_run_id uuid NOT NULL,candidate_id uuid,artifact_id uuid NOT NULL,review_kind character varying(32) NOT NULL,target_hash character varying(64) NOT NULL,CONSTRAINT pk_writing_reviews PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='uidx_writing_reviews_0') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT uidx_writing_reviews_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='uidx_writing_reviews_1') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT uidx_writing_reviews_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='fk_writing_reviews_0') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT fk_writing_reviews_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='fk_writing_reviews_1') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT fk_writing_reviews_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.writing_facts(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,file_version_id uuid NOT NULL,fact_kind character varying(32) NOT NULL,subject text NOT NULL,quote text NOT NULL,quote_hash character varying(64) NOT NULL,file_hash character varying(64) NOT NULL,requirements jsonb NOT NULL,valid_until timestamp with time zone,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_writing_facts PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='uidx_writing_facts_0') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT uidx_writing_facts_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='uidx_writing_facts_1') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT uidx_writing_facts_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='fk_writing_facts_0') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT fk_writing_facts_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='fk_writing_facts_1') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT fk_writing_facts_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.writing_evidence(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,candidate_id uuid NOT NULL,block_id character varying(64) NOT NULL,requirement_revision_id uuid NOT NULL,source_unit_id uuid,fact_id uuid,quote_hash character varying(64) NOT NULL,CONSTRAINT pk_writing_evidence PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='uidx_writing_evidence_0') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT uidx_writing_evidence_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='uidx_writing_evidence_1') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT uidx_writing_evidence_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='fk_writing_evidence_0') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT fk_writing_evidence_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='fk_writing_evidence_1') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT fk_writing_evidence_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.writing_drafts(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),revision bigint NOT NULL DEFAULT 0,updated_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,chapter_id uuid NOT NULL,base_revision_id uuid,content jsonb NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_writing_drafts PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='uidx_writing_drafts_0') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT uidx_writing_drafts_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='uidx_writing_drafts_1') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT uidx_writing_drafts_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='fk_writing_drafts_0') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT fk_writing_drafts_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='fk_writing_drafts_1') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT fk_writing_drafts_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='chk_writing_drafts_0') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT chk_writing_drafts_0 CHECK(revision >= 0); END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.writing_adoptions(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,candidate_id uuid NOT NULL,chapter_id uuid NOT NULL,unit_key character varying(100) NOT NULL,input_fingerprint character varying(64) NOT NULL,chapter_revision_id uuid,adoption_kind character varying(32) NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_writing_adoptions PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='uidx_writing_adoptions_0') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT uidx_writing_adoptions_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='uidx_writing_adoptions_1') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT uidx_writing_adoptions_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='fk_writing_adoptions_0') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT fk_writing_adoptions_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='fk_writing_adoptions_1') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT fk_writing_adoptions_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='uidx_writing_workflows_2') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT uidx_writing_workflows_2 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_bindings'::regclass AND conname='uidx_writing_bindings_2') THEN ALTER TABLE proposal.writing_bindings ADD CONSTRAINT uidx_writing_bindings_2 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,logical_key); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_bindings'::regclass AND conname='uidx_writing_bindings_3') THEN ALTER TABLE proposal.writing_bindings ADD CONSTRAINT uidx_writing_bindings_3 UNIQUE(tenant_id,workspace_id,product_id,chapter_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='uidx_writing_drafts_2') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT uidx_writing_drafts_2 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,actor_kind,actor_ref); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='uidx_writing_adoptions_2') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT uidx_writing_adoptions_2 UNIQUE(tenant_id,workspace_id,product_id,candidate_id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_bindings'::regclass AND conname='fk_writing_bindings_2') THEN ALTER TABLE proposal.writing_bindings ADD CONSTRAINT fk_writing_bindings_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id) REFERENCES proposal.chapters(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='fk_writing_candidates_2') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT fk_writing_candidates_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id) REFERENCES proposal.chapters(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='fk_writing_drafts_2') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT fk_writing_drafts_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id) REFERENCES proposal.chapters(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='fk_writing_adoptions_2') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT fk_writing_adoptions_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id) REFERENCES proposal.chapters(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='fk_writing_candidates_3') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT fk_writing_candidates_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,base_revision_id) REFERENCES proposal.chapter_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='fk_writing_drafts_3') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT fk_writing_drafts_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,base_revision_id) REFERENCES proposal.chapter_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='fk_writing_adoptions_3') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT fk_writing_adoptions_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,chapter_revision_id) REFERENCES proposal.chapter_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='fk_writing_candidates_4') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT fk_writing_candidates_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,outline_revision_id,outline_node_id) REFERENCES proposal.outline_nodes(tenant_id,workspace_id,product_id,project_id,compilation_version_id,outline_revision_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='fk_writing_candidates_5') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT fk_writing_candidates_5 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,artifact_id) REFERENCES execution.artifacts(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='fk_writing_reviews_2') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT fk_writing_reviews_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,artifact_id) REFERENCES execution.artifacts(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='fk_writing_workflows_2') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT fk_writing_workflows_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,run_id) REFERENCES execution.runs(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='fk_writing_workflows_3') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT fk_writing_workflows_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,goal_id) REFERENCES execution.goals(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='fk_writing_workflows_4') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT fk_writing_workflows_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,basis_revision_id) REFERENCES proposal.basis_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='fk_writing_reviews_3') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT fk_writing_reviews_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,review_run_id) REFERENCES proposal.review_runs(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='fk_writing_reviews_4') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT fk_writing_reviews_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,candidate_id) REFERENCES proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='fk_writing_evidence_2') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT fk_writing_evidence_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,candidate_id) REFERENCES proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='fk_writing_adoptions_4') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT fk_writing_adoptions_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,candidate_id) REFERENCES proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='fk_writing_facts_2') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT fk_writing_facts_2 FOREIGN KEY(tenant_id,workspace_id,product_id,file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='fk_writing_evidence_3') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT fk_writing_evidence_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,source_unit_id) REFERENCES proposal.source_units(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='fk_writing_evidence_4') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT fk_writing_evidence_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,fact_id) REFERENCES proposal.writing_facts(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='fk_writing_evidence_5') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT fk_writing_evidence_5 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,requirement_revision_id) REFERENCES proposal.requirement_revisions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='chk_writing_workflows_1') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT chk_writing_workflows_1 CHECK(status IN ('ready','running','waiting','completed','stale')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='chk_writing_workflows_2') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT chk_writing_workflows_2 CHECK(window_no >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='chk_writing_candidates_0') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT chk_writing_candidates_0 CHECK(unit_index >= 0 AND unit_count > 0 AND unit_index < unit_count); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='chk_writing_reviews_0') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT chk_writing_reviews_0 CHECK(review_kind IN ('chapter','recheck','global')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='chk_writing_facts_0') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT chk_writing_facts_0 CHECK(fact_kind IN ('enterprise','commitment')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='chk_writing_evidence_0') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT chk_writing_evidence_0 CHECK(num_nonnulls(source_unit_id,fact_id)=1); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='chk_writing_adoptions_0') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT chk_writing_adoptions_0 CHECK(adoption_kind IN ('automatic','user')); END IF; END $$;

CREATE TABLE IF NOT EXISTS proposal.writing_dispositions(id uuid NOT NULL DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,workspace_id uuid NOT NULL,product_id uuid NOT NULL,org_id uuid,created_at timestamp with time zone NOT NULL DEFAULT now(),project_id uuid NOT NULL,compilation_version_id uuid NOT NULL,finding_id uuid NOT NULL,action character varying(32) NOT NULL,basis_fingerprint character varying(64) NOT NULL,evidence_artifact_id uuid,note text NOT NULL,actor_kind character varying(32) NOT NULL,actor_ref character varying(200) NOT NULL,CONSTRAINT pk_writing_dispositions PRIMARY KEY(id));

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_dispositions'::regclass AND conname='uidx_writing_dispositions_0') THEN ALTER TABLE proposal.writing_dispositions ADD CONSTRAINT uidx_writing_dispositions_0 UNIQUE(tenant_id,workspace_id,product_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_dispositions'::regclass AND conname='uidx_writing_dispositions_1') THEN ALTER TABLE proposal.writing_dispositions ADD CONSTRAINT uidx_writing_dispositions_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_dispositions'::regclass AND conname='fk_writing_dispositions_0') THEN ALTER TABLE proposal.writing_dispositions ADD CONSTRAINT fk_writing_dispositions_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_dispositions'::regclass AND conname='fk_writing_dispositions_1') THEN ALTER TABLE proposal.writing_dispositions ADD CONSTRAINT fk_writing_dispositions_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id) REFERENCES proposal.compilation_versions(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_dispositions'::regclass AND conname='fk_writing_dispositions_2') THEN ALTER TABLE proposal.writing_dispositions ADD CONSTRAINT fk_writing_dispositions_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,compilation_version_id,finding_id) REFERENCES proposal.findings(tenant_id,workspace_id,product_id,project_id,compilation_version_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_dispositions'::regclass AND conname='fk_writing_dispositions_3') THEN ALTER TABLE proposal.writing_dispositions ADD CONSTRAINT fk_writing_dispositions_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,evidence_artifact_id) REFERENCES execution.artifacts(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_dispositions'::regclass AND conname='chk_writing_dispositions_0') THEN ALTER TABLE proposal.writing_dispositions ADD CONSTRAINT chk_writing_dispositions_0 CHECK(action IN ('fixed','accepted_risk','deferred','reopened')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='chk_writing_workflows_3') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT chk_writing_workflows_3 CHECK(handoff_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_workflows'::regclass AND conname='chk_writing_workflows_4') THEN ALTER TABLE proposal.writing_workflows ADD CONSTRAINT chk_writing_workflows_4 CHECK(jsonb_typeof(policy) IN ('object','array') AND octet_length(policy::text)<=65536); END IF; END $$;

ALTER TABLE proposal.writing_workflows OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_writing_workflows_0 ON proposal.writing_workflows(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_workflows_1 ON proposal.writing_workflows(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_writing_workflows_2 ON proposal.writing_workflows(tenant_id,workspace_id,product_id,project_id,run_id);

CREATE INDEX IF NOT EXISTS idx_writing_workflows_3 ON proposal.writing_workflows(tenant_id,workspace_id,product_id,project_id,goal_id);

CREATE INDEX IF NOT EXISTS idx_writing_workflows_4 ON proposal.writing_workflows(tenant_id,workspace_id,product_id,project_id,compilation_version_id,basis_revision_id);

CREATE INDEX IF NOT EXISTS idx_writing_workflows_5 ON proposal.writing_workflows(tenant_id,workspace_id,product_id,updated_at);

DROP POLICY IF EXISTS scope_read ON proposal.writing_workflows;

CREATE POLICY scope_read ON proposal.writing_workflows FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.writing_workflows;

CREATE POLICY scope_insert ON proposal.writing_workflows FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.writing_workflows;

CREATE POLICY scope_update ON proposal.writing_workflows FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.writing_workflows ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.writing_workflows FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.writing_workflows FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.writing_workflows TO bidproposal_svc;

GRANT UPDATE(revision,updated_at,run_id,goal_id,handoff_hash,basis_revision_id,window_no,policy,status) ON proposal.writing_workflows TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.writing_workflows;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.writing_workflows FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,run_id,goal_id,handoff_hash,basis_revision_id,window_no,policy,status');

ALTER TABLE proposal.writing_bindings OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_writing_bindings_0 ON proposal.writing_bindings(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_bindings_1 ON proposal.writing_bindings(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_writing_bindings_2 ON proposal.writing_bindings(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id);

CREATE INDEX IF NOT EXISTS idx_writing_bindings_3 ON proposal.writing_bindings(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.writing_bindings;

CREATE POLICY scope_read ON proposal.writing_bindings FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.writing_bindings;

CREATE POLICY scope_insert ON proposal.writing_bindings FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.writing_bindings;

CREATE POLICY scope_update ON proposal.writing_bindings FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.writing_bindings ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.writing_bindings FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.writing_bindings FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.writing_bindings TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.writing_bindings;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.writing_bindings FOR EACH ROW EXECUTE FUNCTION execution.protect_row('L','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='chk_writing_candidates_1') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT chk_writing_candidates_1 CHECK(input_fingerprint ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_candidates'::regclass AND conname='chk_writing_candidates_2') THEN ALTER TABLE proposal.writing_candidates ADD CONSTRAINT chk_writing_candidates_2 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.writing_candidates OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_writing_candidates_0 ON proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_candidates_1 ON proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_writing_candidates_2 ON proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id);

CREATE INDEX IF NOT EXISTS idx_writing_candidates_3 ON proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,base_revision_id);

CREATE INDEX IF NOT EXISTS idx_writing_candidates_4 ON proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id,compilation_version_id,outline_revision_id,outline_node_id);

CREATE INDEX IF NOT EXISTS idx_writing_candidates_5 ON proposal.writing_candidates(tenant_id,workspace_id,product_id,project_id,artifact_id);

CREATE INDEX IF NOT EXISTS idx_writing_candidates_6 ON proposal.writing_candidates(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.writing_candidates;

CREATE POLICY scope_read ON proposal.writing_candidates FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.writing_candidates;

CREATE POLICY scope_insert ON proposal.writing_candidates FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.writing_candidates;

CREATE POLICY scope_update ON proposal.writing_candidates FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.writing_candidates ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.writing_candidates FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.writing_candidates FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.writing_candidates TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.writing_candidates;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.writing_candidates FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_reviews'::regclass AND conname='chk_writing_reviews_1') THEN ALTER TABLE proposal.writing_reviews ADD CONSTRAINT chk_writing_reviews_1 CHECK(target_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

ALTER TABLE proposal.writing_reviews OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_writing_reviews_0 ON proposal.writing_reviews(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_reviews_1 ON proposal.writing_reviews(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_writing_reviews_2 ON proposal.writing_reviews(tenant_id,workspace_id,product_id,project_id,artifact_id);

CREATE INDEX IF NOT EXISTS idx_writing_reviews_3 ON proposal.writing_reviews(tenant_id,workspace_id,product_id,project_id,compilation_version_id,review_run_id);

CREATE INDEX IF NOT EXISTS idx_writing_reviews_4 ON proposal.writing_reviews(tenant_id,workspace_id,product_id,project_id,compilation_version_id,candidate_id);

CREATE INDEX IF NOT EXISTS idx_writing_reviews_5 ON proposal.writing_reviews(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.writing_reviews;

CREATE POLICY scope_read ON proposal.writing_reviews FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.writing_reviews;

CREATE POLICY scope_insert ON proposal.writing_reviews FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.writing_reviews;

CREATE POLICY scope_update ON proposal.writing_reviews FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.writing_reviews ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.writing_reviews FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.writing_reviews FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.writing_reviews TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.writing_reviews;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.writing_reviews FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='chk_writing_facts_1') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT chk_writing_facts_1 CHECK(quote_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='chk_writing_facts_2') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT chk_writing_facts_2 CHECK(file_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='chk_writing_facts_3') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT chk_writing_facts_3 CHECK(jsonb_typeof(requirements) IN ('object','array') AND octet_length(requirements::text)<=65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_facts'::regclass AND conname='chk_writing_facts_4') THEN ALTER TABLE proposal.writing_facts ADD CONSTRAINT chk_writing_facts_4 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.writing_facts OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_writing_facts_0 ON proposal.writing_facts(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_facts_1 ON proposal.writing_facts(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_writing_facts_2 ON proposal.writing_facts(tenant_id,workspace_id,product_id,file_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_facts_3 ON proposal.writing_facts(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.writing_facts;

CREATE POLICY scope_read ON proposal.writing_facts FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.writing_facts;

CREATE POLICY scope_insert ON proposal.writing_facts FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.writing_facts;

CREATE POLICY scope_update ON proposal.writing_facts FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.writing_facts ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.writing_facts FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.writing_facts FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.writing_facts TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.writing_facts;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.writing_facts FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_evidence'::regclass AND conname='chk_writing_evidence_1') THEN ALTER TABLE proposal.writing_evidence ADD CONSTRAINT chk_writing_evidence_1 CHECK(quote_hash ~ '^[0-9a-f]{64}$'); END IF; END $$;

ALTER TABLE proposal.writing_evidence OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_writing_evidence_0 ON proposal.writing_evidence(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_evidence_1 ON proposal.writing_evidence(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_writing_evidence_2 ON proposal.writing_evidence(tenant_id,workspace_id,product_id,project_id,compilation_version_id,candidate_id);

CREATE INDEX IF NOT EXISTS idx_writing_evidence_3 ON proposal.writing_evidence(tenant_id,workspace_id,product_id,project_id,source_unit_id);

CREATE INDEX IF NOT EXISTS idx_writing_evidence_4 ON proposal.writing_evidence(tenant_id,workspace_id,product_id,project_id,compilation_version_id,fact_id);

CREATE INDEX IF NOT EXISTS idx_writing_evidence_5 ON proposal.writing_evidence(tenant_id,workspace_id,product_id,project_id,compilation_version_id,requirement_revision_id);

CREATE INDEX IF NOT EXISTS idx_writing_evidence_6 ON proposal.writing_evidence(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.writing_evidence;

CREATE POLICY scope_read ON proposal.writing_evidence FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.writing_evidence;

CREATE POLICY scope_insert ON proposal.writing_evidence FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.writing_evidence;

CREATE POLICY scope_update ON proposal.writing_evidence FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.writing_evidence ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.writing_evidence FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.writing_evidence FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.writing_evidence TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.writing_evidence;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.writing_evidence FOR EACH ROW EXECUTE FUNCTION execution.protect_row('L','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='chk_writing_drafts_1') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT chk_writing_drafts_1 CHECK(jsonb_typeof(content) IN ('object','array') AND octet_length(content::text)<=65536); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_drafts'::regclass AND conname='chk_writing_drafts_2') THEN ALTER TABLE proposal.writing_drafts ADD CONSTRAINT chk_writing_drafts_2 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.writing_drafts OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_writing_drafts_0 ON proposal.writing_drafts(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_drafts_1 ON proposal.writing_drafts(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_writing_drafts_2 ON proposal.writing_drafts(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id);

CREATE INDEX IF NOT EXISTS idx_writing_drafts_3 ON proposal.writing_drafts(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,base_revision_id);

CREATE INDEX IF NOT EXISTS idx_writing_drafts_4 ON proposal.writing_drafts(tenant_id,workspace_id,product_id,updated_at);

DROP POLICY IF EXISTS scope_read ON proposal.writing_drafts;

CREATE POLICY scope_read ON proposal.writing_drafts FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_insert ON proposal.writing_drafts;

CREATE POLICY scope_insert ON proposal.writing_drafts FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

DROP POLICY IF EXISTS scope_update ON proposal.writing_drafts;

CREATE POLICY scope_update ON proposal.writing_drafts FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),''));

ALTER TABLE proposal.writing_drafts ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.writing_drafts FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.writing_drafts FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.writing_drafts TO bidproposal_svc;

GRANT UPDATE(revision,updated_at,base_revision_id,content) ON proposal.writing_drafts TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.writing_drafts;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.writing_drafts FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,base_revision_id,content');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='chk_writing_adoptions_1') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT chk_writing_adoptions_1 CHECK(input_fingerprint ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_adoptions'::regclass AND conname='chk_writing_adoptions_2') THEN ALTER TABLE proposal.writing_adoptions ADD CONSTRAINT chk_writing_adoptions_2 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.writing_adoptions OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_writing_adoptions_0 ON proposal.writing_adoptions(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_adoptions_1 ON proposal.writing_adoptions(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_writing_adoptions_2 ON proposal.writing_adoptions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id);

CREATE INDEX IF NOT EXISTS idx_writing_adoptions_3 ON proposal.writing_adoptions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,chapter_id,chapter_revision_id);

CREATE INDEX IF NOT EXISTS idx_writing_adoptions_4 ON proposal.writing_adoptions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,candidate_id);

CREATE INDEX IF NOT EXISTS idx_writing_adoptions_5 ON proposal.writing_adoptions(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.writing_adoptions;

CREATE POLICY scope_read ON proposal.writing_adoptions FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.writing_adoptions;

CREATE POLICY scope_insert ON proposal.writing_adoptions FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.writing_adoptions;

CREATE POLICY scope_update ON proposal.writing_adoptions FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.writing_adoptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.writing_adoptions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.writing_adoptions FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.writing_adoptions TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.writing_adoptions;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.writing_adoptions FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal.writing_dispositions'::regclass AND conname='chk_writing_dispositions_1') THEN ALTER TABLE proposal.writing_dispositions ADD CONSTRAINT chk_writing_dispositions_1 CHECK(actor_kind IN ('user','service','assistant')); END IF; END $$;

ALTER TABLE proposal.writing_dispositions OWNER TO bidproposal_domain_owner;

CREATE INDEX IF NOT EXISTS idx_writing_dispositions_0 ON proposal.writing_dispositions(tenant_id,workspace_id,product_id,project_id,compilation_version_id);

CREATE INDEX IF NOT EXISTS idx_writing_dispositions_1 ON proposal.writing_dispositions(tenant_id,workspace_id,product_id,project_id);

CREATE INDEX IF NOT EXISTS idx_writing_dispositions_2 ON proposal.writing_dispositions(tenant_id,workspace_id,product_id,project_id,compilation_version_id,finding_id);

CREATE INDEX IF NOT EXISTS idx_writing_dispositions_3 ON proposal.writing_dispositions(tenant_id,workspace_id,product_id,project_id,evidence_artifact_id);

CREATE INDEX IF NOT EXISTS idx_writing_dispositions_4 ON proposal.writing_dispositions(tenant_id,workspace_id,product_id,created_at);

DROP POLICY IF EXISTS scope_read ON proposal.writing_dispositions;

CREATE POLICY scope_read ON proposal.writing_dispositions FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON proposal.writing_dispositions;

CREATE POLICY scope_insert ON proposal.writing_dispositions FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON proposal.writing_dispositions;

CREATE POLICY scope_update ON proposal.writing_dispositions FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE proposal.writing_dispositions ENABLE ROW LEVEL SECURITY;

ALTER TABLE proposal.writing_dispositions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON proposal.writing_dispositions FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON proposal.writing_dispositions TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON proposal.writing_dispositions;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON proposal.writing_dispositions FOR EACH ROW EXECUTE FUNCTION execution.protect_row('H','');

COMMIT;
