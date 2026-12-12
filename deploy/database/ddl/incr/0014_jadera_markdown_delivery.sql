-- Plan610: lightweight content delivery; preserve the original immutable DDL.
-- No new relation, column, role or policy; existing full-Scope foreign keys apply.
ALTER TABLE document.delivery_entries
  DROP CONSTRAINT IF EXISTS chk_delivery_entries_0;
ALTER TABLE document.delivery_entries
  ADD CONSTRAINT chk_delivery_entries_0 CHECK (format IN ('md','docx','pdf'));
