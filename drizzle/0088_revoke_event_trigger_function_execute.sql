-- rls_auto_enable() is the body of the ensure_rls event trigger. Event triggers
-- run as the function owner, so API roles never need EXECUTE; leaving it open
-- exposed a SECURITY DEFINER function through /rest/v1/rpc.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
