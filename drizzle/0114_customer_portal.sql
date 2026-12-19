-- Portal de clientes (app "KrediMax Cliente"): el cliente entra con su cédula.
-- Clave inicial = últimos 4 dígitos; debe cambiarla en el primer ingreso. No usa auth.users:
-- todo pasa por el servidor con la llave de servicio; estas tablas no son visibles para anon/authenticated.
CREATE TABLE public.customer_portal_accounts (
  customer_id uuid PRIMARY KEY REFERENCES public.customers(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  password_hash text NOT NULL,
  must_change boolean NOT NULL DEFAULT true,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE TABLE public.customer_portal_sessions (
  token_hash text PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE INDEX customer_portal_sessions_customer_idx ON public.customer_portal_sessions(customer_id);
--> statement-breakpoint
ALTER TABLE public.customer_portal_accounts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.customer_portal_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.customer_portal_accounts FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
REVOKE ALL ON public.customer_portal_sessions FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE,DELETE ON public.customer_portal_accounts TO service_role;
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE,DELETE ON public.customer_portal_sessions TO service_role;
--> statement-breakpoint
-- Busca clientes por cédula ignorando guiones y espacios. Solo la llave de servicio puede llamarla.
CREATE FUNCTION public.portal_customers_by_identity(p_digits text)
RETURNS TABLE(id uuid, tenant_id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT c.id, c.tenant_id, c.full_name::text FROM public.customers c
  WHERE regexp_replace(coalesce(c.identity_number,''),'\D','','g')=p_digits
  ORDER BY c.created_at LIMIT 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.portal_customers_by_identity(text) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.portal_customers_by_identity(text) TO service_role;
