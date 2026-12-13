-- Dispositivos de la app móvil de solicitudes (token FCM para avisar de solicitudes nuevas).
CREATE TABLE IF NOT EXISTS public.mobile_push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL,
  platform text NOT NULL DEFAULT 'android',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mobile_push_tokens_token_uidx UNIQUE (token)
);
CREATE INDEX IF NOT EXISTS mobile_push_tokens_tenant_idx ON public.mobile_push_tokens (tenant_id);
CREATE INDEX IF NOT EXISTS mobile_push_tokens_user_idx ON public.mobile_push_tokens (user_id);

ALTER TABLE public.mobile_push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mobile_push_tokens FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mobile_push_tokens TO authenticated;

DROP POLICY IF EXISTS mobile_push_tokens_own ON public.mobile_push_tokens;
CREATE POLICY mobile_push_tokens_own ON public.mobile_push_tokens FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = mobile_push_tokens.tenant_id AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'));
