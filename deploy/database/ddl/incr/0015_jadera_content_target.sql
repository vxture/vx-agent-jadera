-- Plan620 B-E. Explicit migration only; preserve the historical restart FK.
BEGIN;
ALTER TABLE execution.runs ADD COLUMN IF NOT EXISTS content_parent_run_id uuid;
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='execution.runs'::regclass AND conname='fk_runs_4') THEN
  ALTER TABLE execution.runs ADD CONSTRAINT fk_runs_4
   FOREIGN KEY(tenant_id,workspace_id,product_id,project_id,content_parent_run_id)
   REFERENCES execution.runs(tenant_id,workspace_id,product_id,project_id,id)
   DEFERRABLE INITIALLY DEFERRED;
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_runs_3 ON execution.runs(tenant_id,workspace_id,product_id,project_id,content_parent_run_id);
COMMIT;
