CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER audit_log_retention BEFORE DELETE ON audit_log
WHEN OLD.created_at > (unixepoch() - 31536000) * 1000
BEGIN
  SELECT RAISE(ABORT, 'audit_log entries are kept for one year');
END;
