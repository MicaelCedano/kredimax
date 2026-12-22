-- Llaves de seguridad (YubiKey / FIDO2) para acciones sensibles. La exigencia nace APAGADA:
-- sin una fila en security_key_policies con enforced=true, nada cambia para nadie.
--
-- Cómo funciona: el servidor verifica la firma de la llave y deja una autorización de un solo uso
-- (security_key_grants, 2 minutos). Los triggers de abajo la exigen y la gastan dentro de la misma
-- transacción de la acción, así que tampoco se puede saltar llamando a la API de datos directamente.
--
-- EMERGENCIA (todas las llaves perdidas), desde el SQL Editor de Supabase:
--   UPDATE public.security_key_policies SET enforced=false;
CREATE TABLE public.security_key_policies (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  enforced boolean NOT NULL DEFAULT false,
  actions text[] NOT NULL DEFAULT ARRAY['applications.approve','payments.reverse','payments.settle','settings.financing','users.manage','records.delete'],
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT security_key_policies_actions_known CHECK (actions <@ ARRAY[
    'applications.approve','payments.reverse','payments.settle','late_fees.waive','settings.financing','settings.levels','users.manage','records.delete'])
);
--> statement-breakpoint
CREATE TABLE public.security_key_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  credential_id text NOT NULL,
  public_key text NOT NULL,
  sign_count bigint NOT NULL DEFAULT 0,
  transports text[] NOT NULL DEFAULT '{}',
  -- Dominio al que queda ligada la llave: si cambia el dominio hay que registrarla de nuevo.
  rp_id text NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  UNIQUE (tenant_id, credential_id)
);
--> statement-breakpoint
CREATE INDEX security_key_credentials_user_idx ON public.security_key_credentials(tenant_id,user_id);
--> statement-breakpoint
CREATE TABLE public.security_key_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('register','authorize','test')),
  action text,
  challenge text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
--> statement-breakpoint
CREATE INDEX security_key_challenges_user_idx ON public.security_key_challenges(tenant_id,user_id);
--> statement-breakpoint
CREATE TABLE public.security_key_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  credential_id uuid REFERENCES public.security_key_credentials(id) ON DELETE SET NULL,
  action text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  consumed_xid xid8
);
--> statement-breakpoint
CREATE INDEX security_key_grants_lookup_idx ON public.security_key_grants(tenant_id,user_id,action);
--> statement-breakpoint
ALTER TABLE public.security_key_policies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.security_key_credentials ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.security_key_challenges ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.security_key_grants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Nadie toca estas tablas con su propia sesión: solo las funciones de abajo y el servidor.
REVOKE ALL ON public.security_key_policies,public.security_key_credentials,public.security_key_challenges,public.security_key_grants FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT SELECT ON public.security_key_credentials,public.security_key_challenges TO service_role;
--> statement-breakpoint

-- Exige una autorización vigente y la gasta. Sin exigencia activa (o en procesos del servidor sin
-- usuario) no hace nada. Una misma transacción puede tocar varias filas con una sola autorización.
CREATE FUNCTION app_private.spend_security_key_grant(p_tenant_id uuid,p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid:=(SELECT auth.uid()); v_grant uuid; v_credential uuid;
BEGIN
  IF EXISTS(SELECT 1 FROM public.security_key_grants WHERE tenant_id=p_tenant_id AND user_id=v_user AND action=p_action
      AND consumed_xid=pg_current_xact_id()) THEN RETURN; END IF;
  UPDATE public.security_key_grants SET consumed_at=clock_timestamp(),consumed_xid=pg_current_xact_id()
    WHERE id=(SELECT id FROM public.security_key_grants WHERE tenant_id=p_tenant_id AND user_id=v_user AND action=p_action
      AND consumed_at IS NULL AND expires_at>clock_timestamp() ORDER BY expires_at LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id,credential_id INTO v_grant,v_credential;
  IF v_grant IS NULL THEN RAISE EXCEPTION 'SECURITY_KEY_REQUIRED:%',p_action USING ERRCODE='42501'; END IF;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(p_tenant_id,v_user,'security_key.used','security_key',v_credential,jsonb_build_object('action',p_action));
END $$;
--> statement-breakpoint
CREATE FUNCTION app_private.require_security_key(p_tenant_id uuid,p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RETURN; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.security_key_policies WHERE tenant_id=p_tenant_id AND enforced
      AND (p_action='security.manage' OR p_action=ANY(actions))) THEN RETURN; END IF;
  PERFORM app_private.spend_security_key_grant(p_tenant_id,p_action);
END $$;
--> statement-breakpoint
-- TG_ARGV[0] = acción. La condición de cuándo es sensible va en el WHEN de cada trigger.
CREATE FUNCTION app_private.guard_security_key() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM app_private.require_security_key(CASE WHEN TG_OP='DELETE' THEN OLD.tenant_id ELSE NEW.tenant_id END,TG_ARGV[0]);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER security_key_approve_insert AFTER INSERT ON public.credit_applications
  FOR EACH ROW WHEN (NEW.status='approved') EXECUTE FUNCTION app_private.guard_security_key('applications.approve');
--> statement-breakpoint
CREATE TRIGGER security_key_approve_update AFTER UPDATE ON public.credit_applications
  FOR EACH ROW WHEN (NEW.status='approved' AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION app_private.guard_security_key('applications.approve');
--> statement-breakpoint
CREATE TRIGGER security_key_reverse AFTER UPDATE ON public.payments
  FOR EACH ROW WHEN (OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL) EXECUTE FUNCTION app_private.guard_security_key('payments.reverse');
--> statement-breakpoint
CREATE TRIGGER security_key_waive AFTER UPDATE ON public.late_fees
  FOR EACH ROW WHEN (NEW.waived_amount>OLD.waived_amount) EXECUTE FUNCTION app_private.guard_security_key('late_fees.waive');
--> statement-breakpoint
CREATE TRIGGER security_key_financing AFTER INSERT OR UPDATE OR DELETE ON public.financing_settings
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_security_key('settings.financing');
--> statement-breakpoint
CREATE TRIGGER security_key_levels AFTER INSERT OR UPDATE OR DELETE ON public.customer_levels
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_security_key('settings.levels');
--> statement-breakpoint
CREATE TRIGGER security_key_level_program AFTER INSERT OR UPDATE OR DELETE ON public.level_program_settings
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_security_key('settings.levels');
--> statement-breakpoint
CREATE TRIGGER security_key_members AFTER INSERT OR UPDATE OR DELETE ON public.tenant_memberships
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_security_key('users.manage');
--> statement-breakpoint
-- Hoy la app no permite borrar clientes ni contratos; queda cubierto por si algún día se agrega.
CREATE TRIGGER security_key_delete_customer AFTER DELETE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_security_key('records.delete');
--> statement-breakpoint
CREATE TRIGGER security_key_delete_contract AFTER DELETE ON public.credit_contracts
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_security_key('records.delete');
--> statement-breakpoint
CREATE TRIGGER security_key_delete_loan AFTER DELETE ON public.loans
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_security_key('records.delete');
--> statement-breakpoint

CREATE FUNCTION app_private.require_active_member(p_tenant_id uuid) RETURNS public.member_role
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_role public.member_role;
BEGIN
  SELECT m.role INTO v_role FROM public.tenant_memberships m JOIN public.tenants t ON t.id=m.tenant_id AND t.status='active'
    WHERE m.tenant_id=p_tenant_id AND m.user_id=(SELECT auth.uid()) AND m.status='active' LIMIT 1;
  IF v_role IS NULL THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  RETURN v_role;
END $$;
--> statement-breakpoint
-- Para lo que el servidor hace con su propia credencial (crear usuarios) o que la base no distingue
-- (saldar es un pago normal por el total): la acción del servidor llama a esto antes.
CREATE FUNCTION public.authorize_sensitive_action(p_tenant_id uuid,p_action text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM app_private.require_active_member(p_tenant_id);
  PERFORM app_private.require_security_key(p_tenant_id,p_action);
END $$;
--> statement-breakpoint
-- El reto lo genera la base, nunca quien llama. Con la exigencia activa, registrar otra llave pide
-- primero una ya registrada: con solo la contraseña no se puede agregar una llave propia.
CREATE FUNCTION public.begin_security_key_ceremony(p_tenant_id uuid,p_purpose text,p_action text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid:=(SELECT auth.uid()); v_id uuid; v_challenge text;
BEGIN
  PERFORM app_private.require_active_member(p_tenant_id);
  IF p_purpose NOT IN ('register','authorize','test') OR (p_purpose='authorize') <> (p_action IS NOT NULL) OR length(p_action)>60 THEN
    RAISE EXCEPTION 'INVALID_CEREMONY' USING ERRCODE='22023';
  END IF;
  IF p_purpose='register' THEN PERFORM app_private.require_security_key(p_tenant_id,'security.manage'); END IF;
  DELETE FROM public.security_key_challenges WHERE tenant_id=p_tenant_id AND user_id=v_user AND expires_at<now();
  DELETE FROM public.security_key_grants WHERE tenant_id=p_tenant_id AND user_id=v_user AND expires_at<now()-interval '1 day';
  v_challenge:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  INSERT INTO public.security_key_challenges(tenant_id,user_id,purpose,action,challenge,expires_at)
    VALUES(p_tenant_id,v_user,p_purpose,p_action,v_challenge,now()+interval '5 minutes') RETURNING id INTO v_id;
  RETURN jsonb_build_object('id',v_id,'challenge',v_challenge);
END $$;
--> statement-breakpoint
-- Solo el servidor, después de verificar la firma de la llave.
CREATE FUNCTION public.complete_security_key_registration(p_challenge_id uuid,p_user_id uuid,p_credential_id text,p_public_key text,
  p_sign_count bigint,p_transports text[],p_rp_id text,p_name text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_tenant uuid; v_id uuid;
BEGIN
  UPDATE public.security_key_challenges SET used_at=now() WHERE id=p_challenge_id AND user_id=p_user_id AND purpose='register'
    AND used_at IS NULL AND expires_at>now() RETURNING tenant_id INTO v_tenant;
  IF v_tenant IS NULL THEN RAISE EXCEPTION 'CHALLENGE_EXPIRED' USING ERRCODE='22023'; END IF;
  INSERT INTO public.security_key_credentials(tenant_id,user_id,credential_id,public_key,sign_count,transports,rp_id,name)
    VALUES(v_tenant,p_user_id,p_credential_id,p_public_key,p_sign_count,COALESCE(p_transports,'{}'),p_rp_id,btrim(p_name)) RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_tenant,p_user_id,'security_key.registered','security_key',v_id,jsonb_build_object('name',btrim(p_name)));
  RETURN v_id;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.complete_security_key_assertion(p_challenge_id uuid,p_user_id uuid,p_credential uuid,p_sign_count bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_challenge public.security_key_challenges%ROWTYPE;
BEGIN
  UPDATE public.security_key_challenges SET used_at=now() WHERE id=p_challenge_id AND user_id=p_user_id AND purpose IN ('authorize','test')
    AND used_at IS NULL AND expires_at>now() RETURNING * INTO v_challenge;
  IF v_challenge.id IS NULL THEN RAISE EXCEPTION 'CHALLENGE_EXPIRED' USING ERRCODE='22023'; END IF;
  UPDATE public.security_key_credentials SET sign_count=p_sign_count,last_used_at=now()
    WHERE id=p_credential AND tenant_id=v_challenge.tenant_id AND user_id=p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'CREDENTIAL_NOT_FOUND' USING ERRCODE='22023'; END IF;
  IF v_challenge.purpose='authorize' THEN
    INSERT INTO public.security_key_grants(tenant_id,user_id,credential_id,action,expires_at)
      VALUES(v_challenge.tenant_id,p_user_id,p_credential,v_challenge.action,clock_timestamp()+interval '2 minutes');
  END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.security_key_overview(p_tenant_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_role public.member_role; v_user uuid:=(SELECT auth.uid()); v_result jsonb;
BEGIN
  v_role:=app_private.require_active_member(p_tenant_id);
  v_result:=jsonb_build_object(
    'enforced',COALESCE((SELECT enforced FROM public.security_key_policies WHERE tenant_id=p_tenant_id),false),
    'actions',(SELECT to_jsonb(actions) FROM public.security_key_policies WHERE tenant_id=p_tenant_id),
    'keys',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'rpId',rp_id,'createdAt',created_at,'lastUsedAt',last_used_at) ORDER BY created_at)
      FROM public.security_key_credentials WHERE tenant_id=p_tenant_id AND user_id=v_user),'[]'));
  IF v_role='tenant_admin' THEN
    v_result:=v_result||jsonb_build_object('team',COALESCE((SELECT jsonb_agg(jsonb_build_object('userId',m.user_id,'role',m.role,
        'name',COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'full_name'),''),u.email),
        'keys',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) ORDER BY c.created_at)
          FROM public.security_key_credentials c WHERE c.tenant_id=m.tenant_id AND c.user_id=m.user_id),'[]')) ORDER BY m.created_at)
      FROM public.tenant_memberships m JOIN auth.users u ON u.id=m.user_id WHERE m.tenant_id=p_tenant_id AND m.status='active'),'[]'));
  END IF;
  RETURN v_result;
END $$;
--> statement-breakpoint
-- Activar siempre gasta una autorización fresca: prueba que la llave del administrador funciona
-- antes de exigirla. Con la exigencia activa, cambiar la lista o apagarla también la pide.
CREATE FUNCTION public.save_security_key_policy(p_tenant_id uuid,p_enforced boolean,p_actions text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_before public.security_key_policies%ROWTYPE;
BEGIN
  IF app_private.require_active_member(p_tenant_id)<>'tenant_admin' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  IF p_enforced IS NULL OR p_actions IS NULL OR (p_enforced AND cardinality(p_actions)=0) THEN RAISE EXCEPTION 'INVALID_POLICY' USING ERRCODE='22023'; END IF;
  INSERT INTO public.security_key_policies(tenant_id) VALUES(p_tenant_id) ON CONFLICT DO NOTHING;
  SELECT * INTO v_before FROM public.security_key_policies WHERE tenant_id=p_tenant_id FOR UPDATE;
  IF p_enforced OR v_before.enforced THEN PERFORM app_private.spend_security_key_grant(p_tenant_id,'security.manage'); END IF;
  UPDATE public.security_key_policies SET enforced=p_enforced,actions=p_actions,updated_by=(SELECT auth.uid()),updated_at=now() WHERE tenant_id=p_tenant_id;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(p_tenant_id,(SELECT auth.uid()),'security_key_policy.updated','security_key_policy',p_tenant_id,
      jsonb_build_object('before',jsonb_build_object('enforced',v_before.enforced,'actions',v_before.actions),'after',jsonb_build_object('enforced',p_enforced,'actions',p_actions)));
END $$;
--> statement-breakpoint
-- Cada quien borra las suyas; el administrador, las de cualquiera (llave perdida, empleado que se fue).
CREATE FUNCTION public.remove_security_key(p_tenant_id uuid,p_key_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_role public.member_role; v_key public.security_key_credentials%ROWTYPE; v_user uuid:=(SELECT auth.uid()); v_enforced boolean;
BEGIN
  v_role:=app_private.require_active_member(p_tenant_id);
  -- Bloquea la política para que dos borrados a la vez no dejen la empresa sin llaves.
  SELECT enforced INTO v_enforced FROM public.security_key_policies WHERE tenant_id=p_tenant_id FOR UPDATE;
  SELECT * INTO v_key FROM public.security_key_credentials WHERE id=p_key_id AND tenant_id=p_tenant_id FOR UPDATE;
  IF NOT FOUND OR (v_key.user_id<>v_user AND v_role<>'tenant_admin') THEN RAISE EXCEPTION 'KEY_NOT_FOUND' USING ERRCODE='22023'; END IF;
  IF COALESCE(v_enforced,false) AND NOT EXISTS(SELECT 1 FROM public.security_key_credentials c
      JOIN public.tenant_memberships m ON m.tenant_id=c.tenant_id AND m.user_id=c.user_id AND m.role='tenant_admin' AND m.status='active'
      WHERE c.tenant_id=p_tenant_id AND c.id<>p_key_id) THEN
    RAISE EXCEPTION 'LAST_ADMIN_KEY' USING ERRCODE='22023';
  END IF;
  PERFORM app_private.require_security_key(p_tenant_id,'security.manage');
  DELETE FROM public.security_key_credentials WHERE id=p_key_id;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(p_tenant_id,v_user,'security_key.removed','security_key',p_key_id,jsonb_build_object('name',v_key.name,'ownerId',v_key.user_id));
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.spend_security_key_grant(uuid,text),app_private.require_security_key(uuid,text),
  app_private.guard_security_key(),app_private.require_active_member(uuid) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.authorize_sensitive_action(uuid,text),public.begin_security_key_ceremony(uuid,text,text),public.security_key_overview(uuid),
  public.save_security_key_policy(uuid,boolean,text[]),public.remove_security_key(uuid,uuid) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.authorize_sensitive_action(uuid,text),public.begin_security_key_ceremony(uuid,text,text),public.security_key_overview(uuid),
  public.save_security_key_policy(uuid,boolean,text[]),public.remove_security_key(uuid,uuid) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.complete_security_key_registration(uuid,uuid,text,text,bigint,text[],text,text),
  public.complete_security_key_assertion(uuid,uuid,uuid,bigint) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.complete_security_key_registration(uuid,uuid,text,text,bigint,text[],text,text),
  public.complete_security_key_assertion(uuid,uuid,uuid,bigint) TO service_role;
