-- R2.1 explicit execution increment. No startup migrations.

BEGIN;

ALTER TABLE execution.runs ADD COLUMN IF NOT EXISTS concurrency_key character varying(64);

ALTER TABLE execution.runs ADD COLUMN IF NOT EXISTS active_slot boolean NOT NULL DEFAULT false;

ALTER TABLE execution.runs ADD COLUMN IF NOT EXISTS control_reason character varying(32);

ALTER TABLE execution.runs ADD COLUMN IF NOT EXISTS control_actor_ref character varying(200);

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.runs'::regclass AND conname='chk_runs_4') THEN ALTER TABLE execution.runs ADD CONSTRAINT chk_runs_4 CHECK (concurrency_key IS NULL OR concurrency_key ~ '^[0-9a-f]{64}$'); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.runs'::regclass AND conname='chk_runs_5') THEN ALTER TABLE execution.runs ADD CONSTRAINT chk_runs_5 CHECK (NOT active_slot OR concurrency_key IS NOT NULL); END IF; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uidx_runs_active_target ON execution.runs(tenant_id,workspace_id,product_id,project_id,concurrency_key) WHERE active_slot;

ALTER TABLE execution.steps ADD COLUMN IF NOT EXISTS handler_version character varying(32) NOT NULL DEFAULT '1'::character varying;

ALTER TABLE execution.steps ADD COLUMN IF NOT EXISTS validator_version character varying(32) NOT NULL DEFAULT '1'::character varying;

ALTER TABLE execution.steps ADD COLUMN IF NOT EXISTS current_attempt_id uuid;

ALTER TABLE execution.attempts ADD COLUMN IF NOT EXISTS execution_fence bigint NOT NULL DEFAULT 0;

ALTER TABLE execution.attempts ADD COLUMN IF NOT EXISTS resumed_from_attempt_id uuid;

ALTER TABLE execution.attempts ADD COLUMN IF NOT EXISTS text_chars bigint NOT NULL DEFAULT 0;

ALTER TABLE execution.attempts ADD COLUMN IF NOT EXISTS reasoning_chars bigint NOT NULL DEFAULT 0;

ALTER TABLE execution.attempts ADD COLUMN IF NOT EXISTS error_code character varying(64);

ALTER TABLE execution.attempts ADD COLUMN IF NOT EXISTS error_kind character varying(32);

ALTER TABLE execution.attempts ADD COLUMN IF NOT EXISTS ended_at timestamp with time zone;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.attempts'::regclass AND conname='chk_attempts_5') THEN ALTER TABLE execution.attempts ADD CONSTRAINT chk_attempts_5 CHECK (execution_fence >= 0 AND text_chars >= 0 AND reasoning_chars >= 0); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.attempts'::regclass AND conname='chk_attempts_6') THEN ALTER TABLE execution.attempts ADD CONSTRAINT chk_attempts_6 CHECK (error_kind IS NULL OR error_kind IN ('not_sent','known_failed','unknown','verification','authorization','stale')); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.steps'::regclass AND conname='fk_steps_2') THEN ALTER TABLE execution.steps ADD CONSTRAINT fk_steps_2 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,run_id,id,current_attempt_id) REFERENCES execution.attempts(tenant_id,workspace_id,product_id,project_id,run_id,step_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.attempts'::regclass AND conname='fk_attempts_3') THEN ALTER TABLE execution.attempts ADD CONSTRAINT fk_attempts_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,run_id,step_id,resumed_from_attempt_id) REFERENCES execution.attempts(tenant_id,workspace_id,product_id,project_id,run_id,step_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

ALTER TABLE execution.artifacts ADD COLUMN IF NOT EXISTS origin_attempt_id uuid;

ALTER TABLE execution.artifacts ADD COLUMN IF NOT EXISTS reused_from_artifact_id uuid;

ALTER TABLE execution.human_requests ADD COLUMN IF NOT EXISTS step_id uuid;

ALTER TABLE execution.human_requests ADD COLUMN IF NOT EXISTS allowed_choices jsonb;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.human_requests'::regclass AND conname='chk_human_requests_4') THEN ALTER TABLE execution.human_requests ADD CONSTRAINT chk_human_requests_4 CHECK (allowed_choices IS NULL OR (jsonb_typeof(allowed_choices) = 'array' AND jsonb_array_length(allowed_choices) BETWEEN 1 AND 8)); END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.human_requests'::regclass AND conname='fk_human_requests_3') THEN ALTER TABLE execution.human_requests ADD CONSTRAINT fk_human_requests_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,run_id,step_id) REFERENCES execution.steps(tenant_id,workspace_id,product_id,project_id,run_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.artifacts'::regclass AND conname='fk_artifacts_3') THEN ALTER TABLE execution.artifacts ADD CONSTRAINT fk_artifacts_3 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,run_id,step_id,origin_attempt_id) REFERENCES execution.attempts(tenant_id,workspace_id,product_id,project_id,run_id,step_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.artifacts'::regclass AND conname='fk_artifacts_4') THEN ALTER TABLE execution.artifacts ADD CONSTRAINT fk_artifacts_4 FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,reused_from_artifact_id) REFERENCES execution.artifacts(tenant_id,workspace_id,product_id,project_id,id) DEFERRABLE INITIALLY DEFERRED; END IF; END $$;

DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.checkpoints'::regclass AND conname='uidx_checkpoints_2') THEN ALTER TABLE execution.checkpoints ADD CONSTRAINT uidx_checkpoints_2 UNIQUE(tenant_id,workspace_id,product_id,run_id,step_id); END IF; END $$;

ALTER TABLE execution.outbox_entries ADD COLUMN IF NOT EXISTS claim_until timestamp with time zone;

ALTER TABLE execution.outbox_entries ADD COLUMN IF NOT EXISTS claim_owner character varying(200);

DROP TRIGGER IF EXISTS protect_row ON execution.runs;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON execution.runs FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,current_plan_revision_id,desired_state,observed_state,active_slot,control_reason,control_actor_ref');

GRANT UPDATE(revision,updated_at,current_plan_revision_id,desired_state,observed_state,active_slot,control_reason,control_actor_ref) ON execution.runs TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON execution.steps;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON execution.steps FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,status,next_run_at,current_attempt_id');

GRANT UPDATE(revision,updated_at,status,next_run_at,current_attempt_id) ON execution.steps TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON execution.attempts;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON execution.attempts FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,dispatch_state,provider_request_ref,result_artifact_id,outcome,last_model_data_at,last_commit_at,text_chars,reasoning_chars,error_code,error_kind,ended_at');

GRANT UPDATE(revision,updated_at,dispatch_state,provider_request_ref,result_artifact_id,outcome,last_model_data_at,last_commit_at,text_chars,reasoning_chars,error_code,error_kind,ended_at) ON execution.attempts TO bidproposal_svc;

DROP TRIGGER IF EXISTS protect_row ON execution.outbox_entries;

CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON execution.outbox_entries FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','revision,updated_at,status,attempt_count,next_attempt_at,published_at,claim_until,claim_owner');

GRANT UPDATE(revision,updated_at,status,attempt_count,next_attempt_at,published_at,claim_until,claim_owner) ON execution.outbox_entries TO bidproposal_svc;

CREATE OR REPLACE FUNCTION execution.protect_attempt() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.text_chars<OLD.text_chars OR NEW.reasoning_chars<OLD.reasoning_chars THEN RAISE EXCEPTION 'Progress cannot decrease' USING ERRCODE='23514'; END IF;
 IF OLD.dispatch_state='applied' AND NEW.dispatch_state<>'applied' THEN RAISE EXCEPTION 'Applied attempt cannot reopen' USING ERRCODE='23514'; END IF;
 IF OLD.outcome IN ('succeeded','failed') AND NEW.outcome<>OLD.outcome THEN RAISE EXCEPTION 'Terminal outcome cannot reopen' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION execution.protect_attempt() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION execution.protect_attempt() FROM PUBLIC;
DROP TRIGGER IF EXISTS protect_attempt ON execution.attempts;
CREATE TRIGGER protect_attempt BEFORE UPDATE ON execution.attempts FOR EACH ROW EXECUTE FUNCTION execution.protect_attempt();

COMMIT;
