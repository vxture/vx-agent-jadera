-- R2.2 scoped provider ledger. Prior migrations remain immutable.

BEGIN;

CREATE TABLE IF NOT EXISTS execution.provider_calls(id uuid NOT NULL DEFAULT gen_random_uuid(),
tenant_id uuid NOT NULL,
workspace_id uuid NOT NULL,
product_id uuid NOT NULL,
org_id uuid,
created_at timestamp with time zone NOT NULL DEFAULT now(),
project_id uuid NOT NULL,
revision bigint NOT NULL DEFAULT 0,
updated_at timestamp with time zone NOT NULL DEFAULT now(),
run_id uuid NOT NULL,
step_id uuid NOT NULL,
attempt_id uuid NOT NULL,
provider character varying(200) NOT NULL DEFAULT 'fixture'::character varying,
operation character varying(200) NOT NULL DEFAULT 'fixture'::character varying,
binding_version character varying(200) NOT NULL DEFAULT 'fixture'::character varying,
slot character varying(200) NOT NULL DEFAULT 'fixture'::character varying,
query_semantics character varying(32) NOT NULL DEFAULT 'local_durable_only'::character varying,
effect_class character varying(32) NOT NULL DEFAULT 'read_or_inference'::character varying,
request_hash character varying(64) NOT NULL DEFAULT repeat('a'::text, 64),
request_ref uuid NOT NULL DEFAULT gen_random_uuid(),
execution_fence bigint NOT NULL DEFAULT 0,
input_limit bigint NOT NULL DEFAULT 0,
output_limit bigint NOT NULL DEFAULT 0,
status character varying(32) NOT NULL DEFAULT 'prepared'::character varying,
file_version_id uuid,
result_hash character varying(64),
provider_receipt_ref character varying(200),
usage jsonb,
error_code character varying(64),
CONSTRAINT pk_provider_calls PRIMARY KEY(id),
CONSTRAINT uidx_provider_calls_0 UNIQUE(tenant_id,workspace_id,product_id,id),
CONSTRAINT uidx_provider_calls_1 UNIQUE(tenant_id,workspace_id,product_id,project_id,id),
CONSTRAINT uidx_provider_calls_2 UNIQUE(tenant_id,workspace_id,product_id,attempt_id,slot),
CONSTRAINT chk_provider_calls_0 CHECK(status IN ('prepared','sent','succeeded','not_sent','failed','unknown')),
CONSTRAINT chk_provider_calls_1 CHECK(revision >= 0),
CONSTRAINT chk_provider_calls_2 CHECK(execution_fence >= 0 AND input_limit >= 0 AND output_limit >= 0),
CONSTRAINT chk_provider_calls_3 CHECK(request_hash ~ '^[0-9a-f]{64}$'),
CONSTRAINT chk_provider_calls_4 CHECK(result_hash IS NULL OR result_hash ~ '^[0-9a-f]{64}$'),
CONSTRAINT chk_provider_calls_5 CHECK((status = 'succeeded') = (file_version_id IS NOT NULL AND result_hash IS NOT NULL)));

ALTER TABLE execution.provider_calls OWNER TO bidproposal_domain_owner;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.provider_calls'::regclass AND conname='fk_provider_calls_0') THEN ALTER TABLE execution.provider_calls ADD CONSTRAINT fk_provider_calls_0 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id) REFERENCES proposal.projects(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.provider_calls'::regclass AND conname='fk_provider_calls_1') THEN ALTER TABLE execution.provider_calls ADD CONSTRAINT fk_provider_calls_1 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,run_id,step_id,attempt_id) REFERENCES execution.attempts(tenant_id,workspace_id,product_id,project_id,run_id,step_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.provider_calls'::regclass AND conname='fk_provider_calls_2') THEN ALTER TABLE execution.provider_calls ADD CONSTRAINT fk_provider_calls_2 FOREIGN KEY(tenant_id,workspace_id,product_id,file_version_id) REFERENCES document.file_versions(tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

CREATE INDEX IF NOT EXISTS idx_provider_calls_0 ON execution.provider_calls(tenant_id,workspace_id,product_id,project_id,run_id,step_id,attempt_id);

CREATE INDEX IF NOT EXISTS idx_provider_calls_1 ON execution.provider_calls(tenant_id,workspace_id,product_id,updated_at);

DROP POLICY IF EXISTS scope_read ON execution.provider_calls;

CREATE POLICY scope_read ON execution.provider_calls FOR SELECT TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_insert ON execution.provider_calls;

CREATE POLICY scope_insert ON execution.provider_calls FOR INSERT TO bidproposal_svc WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

DROP POLICY IF EXISTS scope_update ON execution.provider_calls;

CREATE POLICY scope_update ON execution.provider_calls FOR UPDATE TO bidproposal_svc USING(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid) WITH CHECK(tenant_id=nullif(current_setting('jadera.tenant_id',true),'')::uuid AND workspace_id=nullif(current_setting('jadera.workspace_id',true),'')::uuid AND product_id=nullif(current_setting('jadera.product_id',true),'')::uuid);

ALTER TABLE execution.provider_calls ENABLE ROW LEVEL SECURITY;

ALTER TABLE execution.provider_calls FORCE ROW LEVEL SECURITY;

REVOKE ALL ON execution.provider_calls FROM PUBLIC,bidproposal_svc;

GRANT SELECT,INSERT ON execution.provider_calls TO bidproposal_svc;

GRANT UPDATE(revision,updated_at,execution_fence,status,file_version_id,result_hash,provider_receipt_ref,usage,error_code) ON execution.provider_calls TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON execution.provider_calls;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON execution.provider_calls FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,execution_fence,status,file_version_id,result_hash,provider_receipt_ref,usage,error_code');

ALTER TABLE execution.attempts ADD COLUMN IF NOT EXISTS tool_calls bigint NOT NULL DEFAULT 0;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.attempts'::regclass AND conname='chk_attempts_7') THEN ALTER TABLE execution.attempts ADD CONSTRAINT chk_attempts_7 CHECK(tool_calls >= 0); END IF; END $$;

GRANT UPDATE(revision,updated_at,dispatch_state,provider_request_ref,result_artifact_id,outcome,last_model_data_at,last_commit_at,text_chars,reasoning_chars,error_code,error_kind,ended_at,tool_calls) ON execution.attempts TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON execution.attempts;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON execution.attempts FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,dispatch_state,provider_request_ref,result_artifact_id,outcome,last_model_data_at,last_commit_at,text_chars,reasoning_chars,error_code,error_kind,ended_at,tool_calls');

CREATE OR REPLACE FUNCTION execution.protect_provider_call() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.status IN ('prepared','sent') AND NEW.status=OLD.status AND (to_jsonb(NEW)-ARRAY['revision','updated_at'])=(to_jsonb(OLD)-ARRAY['revision','updated_at']) THEN RETURN NEW; END IF;
 IF OLD.status NOT IN ('prepared','sent') OR NEW.execution_fence<OLD.execution_fence THEN RAISE EXCEPTION 'Immutable provider outcome' USING ERRCODE='23514'; END IF;
 IF (OLD.status='prepared' AND NEW.status<>'sent') OR (OLD.status='sent' AND (NEW.status NOT IN ('succeeded','not_sent','failed','unknown') OR NEW.execution_fence<>OLD.execution_fence)) THEN RAISE EXCEPTION 'Invalid provider transition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION execution.protect_provider_call() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION execution.protect_provider_call() FROM PUBLIC;
DROP TRIGGER IF EXISTS protect_provider_call ON execution.provider_calls;
CREATE TRIGGER protect_provider_call BEFORE UPDATE ON execution.provider_calls FOR EACH ROW EXECUTE FUNCTION execution.protect_provider_call();

COMMIT;
