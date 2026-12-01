-- Avisos de WhatsApp pendientes: cada aviso se liga a un evento (cuota + tipo) y se confirma como enviado.
ALTER TABLE public.whatsapp_notices
  ADD COLUMN installment_id uuid,
  ADD COLUMN event_kind varchar(20) CHECK(event_kind IS NULL OR event_kind IN ('recordatorio','cuota_vencida','aviso_mora')),
  ADD COLUMN status varchar(10) NOT NULL DEFAULT 'opened' CHECK(status IN ('opened','sent')),
  ADD COLUMN sent_at timestamptz,
  ADD COLUMN sent_by_name text;
--> statement-breakpoint
CREATE INDEX whatsapp_notices_event_idx ON public.whatsapp_notices(tenant_id,event_kind,installment_id);
--> statement-breakpoint
CREATE INDEX whatsapp_notices_sent_idx ON public.whatsapp_notices(tenant_id,sent_at DESC) WHERE status='sent';
--> statement-breakpoint
-- La identidad sale de auth.uid(); el nombre se toma de Auth y no se acepta del cliente.
CREATE OR REPLACE FUNCTION app_private.stamp_whatsapp_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor uuid:=(SELECT auth.uid());
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.status:='opened'; NEW.sent_at:=NULL;
    IF v_actor IS NOT NULL THEN
      SELECT left(coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),u.email,'Usuario'),200)
        INTO NEW.sent_by_name FROM auth.users u WHERE u.id=v_actor;
    END IF;
    RETURN NEW;
  END IF;
  -- Solo se permite pasar de «abierto» a «enviado»; el resto es inmutable.
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.loan_id IS DISTINCT FROM OLD.loan_id OR NEW.template_key IS DISTINCT FROM OLD.template_key OR NEW.sent_by IS DISTINCT FROM OLD.sent_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.installment_id IS DISTINCT FROM OLD.installment_id
     OR NEW.event_kind IS DISTINCT FROM OLD.event_kind OR NEW.sent_by_name IS DISTINCT FROM OLD.sent_by_name OR NEW.sent_at IS DISTINCT FROM OLD.sent_at THEN
    RAISE EXCEPTION 'WHATSAPP_NOTICE_IMMUTABLE' USING ERRCODE='42501';
  END IF;
  IF OLD.status='sent' OR NEW.status<>'sent' THEN RAISE EXCEPTION 'WHATSAPP_NOTICE_STATUS_INVALID' USING ERRCODE='42501'; END IF;
  NEW.sent_at:=now();
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.stamp_whatsapp_notice() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE TRIGGER whatsapp_notices_stamp BEFORE INSERT OR UPDATE ON public.whatsapp_notices
  FOR EACH ROW EXECUTE FUNCTION app_private.stamp_whatsapp_notice();
--> statement-breakpoint
GRANT UPDATE(status) ON public.whatsapp_notices TO authenticated;
--> statement-breakpoint
CREATE POLICY whatsapp_notices_confirm ON public.whatsapp_notices FOR UPDATE TO authenticated
  USING(sent_by=(select auth.uid()) AND app_private.has_tenant_permission(tenant_id,'customers.read')
    AND EXISTS(SELECT 1 FROM public.customers c WHERE c.tenant_id=whatsapp_notices.tenant_id AND c.id=whatsapp_notices.customer_id))
  WITH CHECK(sent_by=(select auth.uid()) AND app_private.has_tenant_permission(tenant_id,'customers.read')
    AND EXISTS(SELECT 1 FROM public.customers c WHERE c.tenant_id=whatsapp_notices.tenant_id AND c.id=whatsapp_notices.customer_id));
--> statement-breakpoint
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
    v_meta:=jsonb_build_object('templateKey',NEW.template_key,'loanId',NEW.loan_id,'eventKind',NEW.event_kind,'installmentId',NEW.installment_id,'status',NEW.status);
  END IF;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_tenant,v_actor,v_type||'.'||lower(TG_OP),v_type,v_entity,v_meta);
  RETURN COALESCE(NEW,OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER whatsapp_notices_audit_update AFTER UPDATE ON public.whatsapp_notices
  FOR EACH ROW EXECUTE FUNCTION app_private.audit_whatsapp_activity();
