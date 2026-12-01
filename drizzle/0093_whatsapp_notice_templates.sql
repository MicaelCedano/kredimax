-- Plantillas de avisos por WhatsApp (editables por empresa) e historial de avisos abiertos.
CREATE TABLE public.whatsapp_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  key varchar(40) NOT NULL CHECK(key ~ '^[a-z_]{3,40}$'),
  name varchar(80) NOT NULL CHECK(length(btrim(name)) > 0),
  body text NOT NULL CHECK(length(btrim(body)) > 0 AND length(body) <= 1000),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_templates_tenant_key_uidx UNIQUE(tenant_id,key)
);
--> statement-breakpoint
CREATE TABLE public.whatsapp_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id uuid NOT NULL,
  loan_id uuid,
  template_key varchar(40) NOT NULL,
  sent_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_notices_customer_fk FOREIGN KEY(tenant_id,customer_id) REFERENCES public.customers(tenant_id,id)
);
--> statement-breakpoint
CREATE INDEX whatsapp_notices_customer_idx ON public.whatsapp_notices(tenant_id,customer_id,created_at DESC);
--> statement-breakpoint
ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.whatsapp_notices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.whatsapp_templates, public.whatsapp_notices FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_templates TO authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.whatsapp_notices TO authenticated;
--> statement-breakpoint
CREATE POLICY whatsapp_templates_read ON public.whatsapp_templates FOR SELECT TO authenticated
  USING(app_private.has_tenant_permission(tenant_id,'customers.read') OR app_private.has_tenant_permission(tenant_id,'financing.read'));
--> statement-breakpoint
CREATE POLICY whatsapp_templates_manage ON public.whatsapp_templates FOR ALL TO authenticated
  USING(app_private.has_tenant_permission(tenant_id,'settings.manage'))
  WITH CHECK(app_private.has_tenant_permission(tenant_id,'settings.manage') AND updated_by=(select auth.uid()));
--> statement-breakpoint
CREATE POLICY whatsapp_notices_read ON public.whatsapp_notices FOR SELECT TO authenticated
  USING(app_private.has_tenant_permission(tenant_id,'customers.read')
    AND EXISTS(SELECT 1 FROM public.customers c WHERE c.tenant_id=whatsapp_notices.tenant_id AND c.id=whatsapp_notices.customer_id));
--> statement-breakpoint
CREATE POLICY whatsapp_notices_insert ON public.whatsapp_notices FOR INSERT TO authenticated
  WITH CHECK(app_private.has_tenant_permission(tenant_id,'customers.read') AND sent_by=(select auth.uid())
    AND EXISTS(SELECT 1 FROM public.customers c WHERE c.tenant_id=whatsapp_notices.tenant_id AND c.id=whatsapp_notices.customer_id));
--> statement-breakpoint
-- Auditoría de cambios de plantillas y de avisos abiertos.
CREATE OR REPLACE FUNCTION app_private.audit_whatsapp_activity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor uuid:=(SELECT auth.uid()); v_tenant uuid; v_entity uuid; v_type text; v_meta jsonb;
BEGIN
  IF v_actor IS NULL THEN RETURN COALESCE(NEW,OLD); END IF;
  IF TG_TABLE_NAME='whatsapp_templates' THEN
    v_type:='whatsapp_template';
    IF TG_OP='DELETE' THEN v_tenant:=OLD.tenant_id; v_entity:=OLD.id; v_meta:=jsonb_build_object('key',OLD.key);
    ELSE v_tenant:=NEW.tenant_id; v_entity:=NEW.id; v_meta:=jsonb_build_object('key',NEW.key); END IF;
  ELSE
    v_type:='whatsapp_notice'; v_tenant:=NEW.tenant_id; v_entity:=NEW.customer_id;
    v_meta:=jsonb_build_object('templateKey',NEW.template_key,'loanId',NEW.loan_id);
  END IF;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_tenant,v_actor,v_type||'.'||lower(TG_OP),v_type,v_entity,v_meta);
  RETURN COALESCE(NEW,OLD);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.audit_whatsapp_activity() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE TRIGGER whatsapp_templates_audit AFTER INSERT OR UPDATE OR DELETE ON public.whatsapp_templates
  FOR EACH ROW EXECUTE FUNCTION app_private.audit_whatsapp_activity();
--> statement-breakpoint
CREATE TRIGGER whatsapp_notices_audit AFTER INSERT ON public.whatsapp_notices
  FOR EACH ROW EXECUTE FUNCTION app_private.audit_whatsapp_activity();
