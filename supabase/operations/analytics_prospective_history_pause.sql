-- Manual, owner-only production rollback. Preserve committed history and operational writes.
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE public.policy_sync_runs DISABLE TRIGGER analytics_enqueue_history_after_run;

UPDATE analytics_history_private.analytics_history_jobs
   SET status = 'gap', reason = 'capture_paused', lease_token = NULL, lease_expires_at = NULL
 WHERE status IN ('pending', 'leased');

COMMIT;
