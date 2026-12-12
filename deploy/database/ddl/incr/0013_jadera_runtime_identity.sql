-- Owner-authorized active identity migration. Historical DDL remains immutable.
-- Renaming a role preserves its OID, password, memberships, object ownership,
-- policies and column grants. Never create a second privileged runtime role.
BEGIN;
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('bidproposal_svc','jadera_svc'),
    ('bidproposal_domain_owner','jadera_domain_owner')
  ) AS identity_names(old_name,new_name)
  LOOP
    IF EXISTS(SELECT FROM pg_roles WHERE rolname=item.old_name) THEN
      IF EXISTS(SELECT FROM pg_authid WHERE rolname=item.old_name AND rolpassword LIKE 'md5%') THEN
        RAISE EXCEPTION 'Legacy MD5 credential requires an explicit credential migration before role rename';
      END IF;
      IF EXISTS(SELECT FROM pg_roles WHERE rolname=item.new_name) THEN
        RAISE EXCEPTION 'Conflicting runtime role identities; explicit reconciliation required';
      END IF;
      EXECUTE format('ALTER ROLE %I RENAME TO %I',item.old_name,item.new_name);
    ELSIF NOT EXISTS(SELECT FROM pg_roles WHERE rolname=item.new_name) THEN
      RAISE EXCEPTION 'Runtime role identity is missing';
    END IF;
  END LOOP;
  -- Preserve the existing provisioning identity and sequence watermark. Starting
  -- another row would reset subscription state and permit stale lifecycle events.
  IF EXISTS(SELECT FROM vx_provision.app_instance old
      JOIN vx_provision.app_instance target USING(workspace_id)
      WHERE old.product_code='bidproposal' AND target.product_code='jadera')
     OR EXISTS(SELECT FROM vx_provision.provision_seq old
      JOIN vx_provision.provision_seq target USING(workspace_id)
      WHERE old.product_code='bidproposal' AND target.product_code='jadera') THEN
    RAISE EXCEPTION 'Conflicting provisioning identities; explicit reconciliation required';
  END IF;
  UPDATE vx_provision.app_instance SET product_code='jadera' WHERE product_code='bidproposal';
  UPDATE vx_provision.provision_seq SET product_code='jadera' WHERE product_code='bidproposal';
  IF EXISTS(SELECT FROM pg_roles WHERE rolname='jadera_svc' AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole))
     OR EXISTS(SELECT FROM pg_roles WHERE rolname='jadera_domain_owner' AND (rolcanlogin OR rolsuper OR rolbypassrls))
     OR pg_has_role('jadera_svc','jadera_domain_owner','MEMBER') THEN
    RAISE EXCEPTION 'Runtime role boundary is invalid';
  END IF;
END $$;
COMMIT;
