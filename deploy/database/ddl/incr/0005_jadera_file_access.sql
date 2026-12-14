-- R1.3 extends immutable upload metadata without rewriting the R1.2 baseline.
BEGIN;
ALTER TABLE document.upload_intents
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS mime_type varchar(200),
  ADD COLUMN IF NOT EXISTS origin_kind varchar(32),
  ADD COLUMN IF NOT EXISTS actor_kind varchar(32),
  ADD COLUMN IF NOT EXISTS actor_ref varchar(200);
ALTER TABLE document.file_versions ADD COLUMN IF NOT EXISTS upload_intent_id uuid;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='document.upload_intents'::regclass AND conname='chk_upload_intents_5') THEN
    ALTER TABLE document.upload_intents ADD CONSTRAINT chk_upload_intents_5 CHECK (
      num_nonnulls(display_name,mime_type,origin_kind,actor_kind,actor_ref) IN (0,5)
      AND (origin_kind IS NULL OR origin_kind IN ('external','generated','internal'))
      AND (actor_kind IS NULL OR actor_kind IN ('user','service')));
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='document.file_versions'::regclass AND conname='uidx_file_versions_2') THEN
    ALTER TABLE document.file_versions ADD CONSTRAINT uidx_file_versions_2 UNIQUE (tenant_id,workspace_id,product_id,upload_intent_id);
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='document.file_versions'::regclass AND conname='fk_file_versions_1') THEN
    ALTER TABLE document.file_versions ADD CONSTRAINT fk_file_versions_1 FOREIGN KEY (tenant_id,workspace_id,product_id,upload_intent_id)
      REFERENCES document.upload_intents (tenant_id,workspace_id,product_id,id) DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;
-- SELECT/INSERT table grants cover new columns; existing column UPDATE grants
-- and protect_row trigger keep new metadata and receipt link immutable.
CREATE OR REPLACE FUNCTION document.protect_upload() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status IN ('confirmed','expired','abandoned') OR
       NOT ((OLD.status='prepared' AND NEW.status IN ('uploaded','expired','abandoned')) OR
            (OLD.status='uploaded' AND NEW.status IN ('confirmed','expired','abandoned'))) THEN
      RAISE EXCEPTION 'Upload transition refused' USING ERRCODE='23514';
    END IF;
    IF NEW.status='confirmed' AND (NEW.expires_at <= statement_timestamp() OR NOT EXISTS (
      SELECT FROM document.file_versions v WHERE
      (v.tenant_id,v.workspace_id,v.product_id,v.upload_intent_id)=(NEW.tenant_id,NEW.workspace_id,NEW.product_id,NEW.id))) THEN
      RAISE EXCEPTION 'Upload receipt required before confirmation' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION document.protect_upload() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION document.protect_upload() FROM PUBLIC;
DROP TRIGGER IF EXISTS protect_upload ON document.upload_intents;
CREATE TRIGGER protect_upload BEFORE UPDATE ON document.upload_intents FOR EACH ROW EXECUTE FUNCTION document.protect_upload();
COMMIT;
