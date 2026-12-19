-- Respuesta del cliente a un aviso de WhatsApp ya enviado: respondió / no respondió y una nota.
ALTER TABLE public.whatsapp_notices
  ADD COLUMN reply_status varchar(10) CHECK(reply_status IS NULL OR reply_status IN ('replied','no_reply')),
  ADD COLUMN reply_note text CHECK(reply_note IS NULL OR char_length(reply_note)<=500),
  ADD COLUMN reply_at timestamptz,
  ADD COLUMN reply_by_name text;
--> statement-breakpoint
CREATE INDEX whatsapp_notices_reply_idx ON public.whatsapp_notices(tenant_id,sent_at DESC) WHERE status='sent' AND (reply_status IS NULL OR reply_status='no_reply');
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.stamp_whatsapp_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor uuid:=(SELECT auth.uid());
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.status:='opened'; NEW.sent_at:=NULL;
    NEW.reply_status:=NULL; NEW.reply_note:=NULL; NEW.reply_at:=NULL; NEW.reply_by_name:=NULL;
    IF v_actor IS NOT NULL THEN
      SELECT left(coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),u.email,'Usuario'),200)
        INTO NEW.sent_by_name FROM auth.users u WHERE u.id=v_actor;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.loan_id IS DISTINCT FROM OLD.loan_id OR NEW.template_key IS DISTINCT FROM OLD.template_key OR NEW.sent_by IS DISTINCT FROM OLD.sent_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.installment_id IS DISTINCT FROM OLD.installment_id
     OR NEW.event_kind IS DISTINCT FROM OLD.event_kind OR NEW.sent_by_name IS DISTINCT FROM OLD.sent_by_name OR NEW.sent_at IS DISTINCT FROM OLD.sent_at THEN
    RAISE EXCEPTION 'WHATSAPP_NOTICE_IMMUTABLE' USING ERRCODE='42501';
  END IF;
  -- Aviso ya enviado: solo se puede registrar o corregir la respuesta del cliente.
  IF OLD.status='sent' AND NEW.status='sent' THEN
    IF NEW.reply_status IS NULL THEN RAISE EXCEPTION 'WHATSAPP_NOTICE_REPLY_INVALID' USING ERRCODE='42501'; END IF;
    NEW.reply_note:=nullif(btrim(NEW.reply_note),'');
    NEW.reply_at:=now();
    SELECT left(coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),u.email,'Usuario'),200)
      INTO NEW.reply_by_name FROM auth.users u WHERE u.id=v_actor;
    RETURN NEW;
  END IF;
  -- Solo se permite pasar de «abierto» a «enviado»; la respuesta no se toca antes.
  IF OLD.status='sent' OR NEW.status<>'sent'
     OR NEW.reply_status IS DISTINCT FROM OLD.reply_status OR NEW.reply_note IS DISTINCT FROM OLD.reply_note THEN
    RAISE EXCEPTION 'WHATSAPP_NOTICE_STATUS_INVALID' USING ERRCODE='42501';
  END IF;
  NEW.sent_at:=now();
  RETURN NEW;
END $$;
--> statement-breakpoint
GRANT UPDATE(reply_status,reply_note) ON public.whatsapp_notices TO authenticated;
--> statement-breakpoint
-- Cualquier usuario con permiso de clientes puede registrar la respuesta de un aviso ya enviado.
CREATE POLICY whatsapp_notices_reply ON public.whatsapp_notices FOR UPDATE TO authenticated
  USING(status='sent' AND app_private.has_tenant_permission(tenant_id,'customers.read')
    AND EXISTS(SELECT 1 FROM public.customers c WHERE c.tenant_id=whatsapp_notices.tenant_id AND c.id=whatsapp_notices.customer_id))
  WITH CHECK(status='sent' AND app_private.has_tenant_permission(tenant_id,'customers.read')
    AND EXISTS(SELECT 1 FROM public.customers c WHERE c.tenant_id=whatsapp_notices.tenant_id AND c.id=whatsapp_notices.customer_id));
--> statement-breakpoint
-- La auditoría del aviso incluye la respuesta.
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
    v_meta:=jsonb_build_object('templateKey',NEW.template_key,'loanId',NEW.loan_id,'eventKind',NEW.event_kind,'installmentId',NEW.installment_id,'status',NEW.status,'replyStatus',NEW.reply_status);
  END IF;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_tenant,v_actor,v_type||'.'||lower(TG_OP),v_type,v_entity,v_meta);
  RETURN COALESCE(NEW,OLD);
END $$;
