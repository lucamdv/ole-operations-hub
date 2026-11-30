-- Manual, owner-only production step after approval of the deployment and database target.
BEGIN;
SET LOCAL lock_timeout = '2s';
LOCK TABLE public.policy_sync_runs IN SHARE ROW EXCLUSIVE MODE;

DO $activation$
BEGIN
  IF EXISTS (SELECT 1 FROM public.policy_sync_runs WHERE status = 'running') THEN
    RAISE EXCEPTION 'Wait for the current operational sync to finish before enabling Analytics history';
  END IF;
END;
$activation$;

ALTER TABLE public.policy_sync_runs ENABLE TRIGGER analytics_enqueue_history_after_run;
COMMIT;
