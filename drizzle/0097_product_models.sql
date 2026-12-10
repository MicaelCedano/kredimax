-- Catalog of product models so applications pick from a list instead of typing them.
-- Applications keep storing brand/model as plain text in the quote snapshot, so existing ones are untouched.
CREATE TABLE public.product_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  category text NOT NULL CHECK (category IN ('phone','tv','console','motor','other')),
  brand text NOT NULL CHECK (length(btrim(brand)) BETWEEN 1 AND 80),
  model text NOT NULL CHECK (length(btrim(model)) BETWEEN 1 AND 120),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX product_models_unique_idx ON public.product_models(tenant_id,category,lower(btrim(brand)),lower(btrim(model)));
ALTER TABLE public.product_models ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_models FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.product_models TO authenticated;
CREATE POLICY product_models_read ON public.product_models FOR SELECT TO authenticated
  USING(app_private.has_tenant_permission(tenant_id,'financing.read'));
CREATE POLICY product_models_insert ON public.product_models FOR INSERT TO authenticated
  WITH CHECK(app_private.has_tenant_permission(tenant_id,'settings.manage'));
CREATE POLICY product_models_update ON public.product_models FOR UPDATE TO authenticated
  USING(app_private.has_tenant_permission(tenant_id,'settings.manage'))
  WITH CHECK(app_private.has_tenant_permission(tenant_id,'settings.manage'));
--> statement-breakpoint
-- Non-phone products (TV, consoles, motors) are identified by a serial number instead of a 15-digit IMEI.
-- The application layer still requires 15 digits for phones.
CREATE OR REPLACE FUNCTION app_private.imei_is_valid(p_imei text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT btrim(p_imei) ~ '^[0-9A-Za-z-]{4,20}$';
$$;
