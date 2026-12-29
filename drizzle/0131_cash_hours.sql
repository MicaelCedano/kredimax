-- Horario de caja por empleado. Fuera de sus horas la caja queda cerrada sola: no se registran pagos,
-- iniciales ni reversos. El cuadre (contar y entregar el dinero) sigue disponible después de la hora.
-- Quien no tiene horario guardado no tiene límite, y los administradores nunca lo tienen.
-- Una prórroga abre la caja un rato fuera de horario y SIEMPRE pide la llave de seguridad, aunque la
-- exigencia general de security_key_policies esté apagada.
--
-- EMERGENCIA (horario mal puesto y nadie puede corregirlo): DELETE FROM public.cash_work_hours;
CREATE TABLE public.cash_work_hours (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- 1 = lunes … 7 = domingo. Un día sin fila es un día libre.
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  opens_at time NOT NULL,
  closes_at time NOT NULL,
  PRIMARY KEY (tenant_id,user_id,weekday),
  CONSTRAINT cash_work_hours_range CHECK (closes_at>opens_at)
);
--> statement-breakpoint
CREATE TABLE public.cash_extensions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  minutes integer NOT NULL CHECK (minutes BETWEEN 15 AND 240),
  reason text CHECK (char_length(reason)<=200),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  granted_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);
--> statement-breakpoint
CREATE INDEX cash_extensions_lookup_idx ON public.cash_extensions(tenant_id,user_id,ends_at DESC);
--> statement-breakpoint
ALTER TABLE public.cash_work_hours ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.cash_extensions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.cash_work_hours,public.cash_extensions FROM PUBLIC,anon,authenticated;
--> statement-breakpoint

-- Estado de la caja de una persona ahora mismo, en la hora de la empresa.
CREATE FUNCTION app_private.cash_access(p_tenant_id uuid,p_user_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_now timestamptz:=clock_timestamp(); v_zone text; v_local timestamp; v_today public.cash_work_hours%ROWTYPE;
  v_extension timestamptz; v_closes timestamptz; v_by_hours boolean;
BEGIN
  IF EXISTS(SELECT 1 FROM public.tenant_memberships WHERE tenant_id=p_tenant_id AND user_id=p_user_id AND role='tenant_admin')
    OR NOT EXISTS(SELECT 1 FROM public.cash_work_hours WHERE tenant_id=p_tenant_id AND user_id=p_user_id) THEN
    RETURN jsonb_build_object('limited',false,'open',true);
  END IF;
  SELECT timezone INTO v_zone FROM public.tenants WHERE id=p_tenant_id;
  v_local:=v_now AT TIME ZONE v_zone;
  SELECT * INTO v_today FROM public.cash_work_hours WHERE tenant_id=p_tenant_id AND user_id=p_user_id AND weekday=extract(isodow FROM v_local);
  v_by_hours:=COALESCE(v_local::time>=v_today.opens_at AND v_local::time<v_today.closes_at,false);
  v_closes:=(v_local::date+v_today.closes_at) AT TIME ZONE v_zone;
  SELECT max(ends_at) INTO v_extension FROM public.cash_extensions
    WHERE tenant_id=p_tenant_id AND user_id=p_user_id AND cancelled_at IS NULL AND starts_at<=v_now AND ends_at>v_now;
  RETURN jsonb_build_object('limited',true,'open',v_by_hours OR v_extension IS NOT NULL,
    'reason',CASE WHEN v_by_hours OR v_extension IS NOT NULL THEN NULL WHEN v_today.weekday IS NULL THEN 'day_off'
      WHEN v_local::time<v_today.opens_at THEN 'before' ELSE 'after' END,
    'opens',to_char(v_today.opens_at,'HH24:MI'),'closes',to_char(v_today.closes_at,'HH24:MI'),
    'until',CASE WHEN v_by_hours THEN GREATEST(v_closes,v_extension) ELSE v_extension END,
    'extended',v_extension IS NOT NULL);
END $$;
--> statement-breakpoint
-- AFTER: un reintento del mismo pago (ON CONFLICT DO NOTHING) no inserta y por eso no se bloquea.
CREATE FUNCTION app_private.guard_cash_hours() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT (app_private.cash_access(NEW.tenant_id,(SELECT auth.uid()))->>'open')::boolean THEN
    RAISE EXCEPTION 'CASH_OUTSIDE_HOURS' USING ERRCODE='42501';
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER cash_hours_payment AFTER INSERT ON public.payments
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_cash_hours();
--> statement-breakpoint
CREATE TRIGGER cash_hours_reversal AFTER UPDATE ON public.payments
  FOR EACH ROW WHEN (OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL) EXECUTE FUNCTION app_private.guard_cash_hours();
--> statement-breakpoint

-- p_hours: [{"day":1,"opens":"08:00","closes":"18:00"}, …]. Una lista vacía quita el límite.
CREATE FUNCTION app_private.write_cash_hours(p_tenant_id uuid,p_actor_id uuid,p_user_id uuid,p_hours jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_before jsonb;
BEGIN
  IF jsonb_typeof(p_hours) IS DISTINCT FROM 'array' OR jsonb_array_length(p_hours)>7 THEN RAISE EXCEPTION 'INVALID_CASH_HOURS' USING ERRCODE='22023'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('day',weekday,'opens',to_char(opens_at,'HH24:MI'),'closes',to_char(closes_at,'HH24:MI')) ORDER BY weekday),'[]')
    INTO v_before FROM public.cash_work_hours WHERE tenant_id=p_tenant_id AND user_id=p_user_id;
  DELETE FROM public.cash_work_hours WHERE tenant_id=p_tenant_id AND user_id=p_user_id;
  INSERT INTO public.cash_work_hours(tenant_id,user_id,weekday,opens_at,closes_at)
    SELECT p_tenant_id,p_user_id,h.day,h.opens,h.closes FROM jsonb_to_recordset(p_hours) AS h(day smallint,opens time,closes time);
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(p_tenant_id,p_actor_id,'cash_hours.updated','cash_hours',p_user_id,jsonb_build_object('before',v_before,'after',p_hours));
END $$;
--> statement-breakpoint
-- Cambiar el horario de alguien que ya existe cuenta como «usuarios y permisos» para la exigencia de la llave.
CREATE FUNCTION public.save_cash_hours(p_tenant_id uuid,p_user_id uuid,p_hours jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF app_private.require_active_member(p_tenant_id)<>'tenant_admin' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.tenant_memberships WHERE tenant_id=p_tenant_id AND user_id=p_user_id) THEN
    RAISE EXCEPTION 'MEMBER_NOT_FOUND' USING ERRCODE='22023';
  END IF;
  PERFORM app_private.require_security_key(p_tenant_id,'users.manage');
  PERFORM app_private.write_cash_hours(p_tenant_id,(SELECT auth.uid()),p_user_id,p_hours);
END $$;
--> statement-breakpoint
-- Al crear un usuario el servidor guarda el horario ANTES de darle acceso: si algo falla, nunca queda sin límite.
CREATE FUNCTION public.provision_cash_hours(p_tenant_id uuid,p_actor_id uuid,p_user_id uuid,p_hours jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.tenant_memberships WHERE tenant_id=p_tenant_id AND user_id=p_actor_id AND role='tenant_admin' AND status='active') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user_id AND raw_app_meta_data->>'kredimax_created_for_tenant'=p_tenant_id::text
      AND raw_app_meta_data->>'kredimax_created_by'=p_actor_id::text) THEN
    RAISE EXCEPTION 'USER_NOT_PROVISIONED_FOR_TENANT' USING ERRCODE='42501';
  END IF;
  PERFORM app_private.write_cash_hours(p_tenant_id,p_actor_id,p_user_id,p_hours);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.cash_access_status(p_tenant_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM app_private.require_active_member(p_tenant_id);
  RETURN app_private.cash_access(p_tenant_id,(SELECT auth.uid()));
END $$;
--> statement-breakpoint
CREATE FUNCTION public.cash_hours_overview(p_tenant_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF app_private.require_active_member(p_tenant_id)<>'tenant_admin' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object(
    'hasKey',EXISTS(SELECT 1 FROM public.security_key_credentials WHERE tenant_id=p_tenant_id AND user_id=(SELECT auth.uid())),
    'team',COALESCE((SELECT jsonb_agg(jsonb_build_object('userId',m.user_id,'role',m.role,'status',m.status,
        'name',COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'full_name'),''),u.email),
        'access',app_private.cash_access(p_tenant_id,m.user_id),
        'hours',COALESCE((SELECT jsonb_agg(jsonb_build_object('day',h.weekday,'opens',to_char(h.opens_at,'HH24:MI'),'closes',to_char(h.closes_at,'HH24:MI')) ORDER BY h.weekday)
          FROM public.cash_work_hours h WHERE h.tenant_id=p_tenant_id AND h.user_id=m.user_id),'[]')) ORDER BY m.created_at)
      FROM public.tenant_memberships m JOIN auth.users u ON u.id=m.user_id
      WHERE m.tenant_id=p_tenant_id AND m.role IN ('branch_manager','sales','cashier','collections')),'[]'),
    'extensions',COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x."createdAt" DESC) FROM (
      SELECT e.id,COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'full_name'),''),u.email) AS "name",
        COALESCE(NULLIF(btrim(g.raw_user_meta_data->>'full_name'),''),g.email,'Usuario eliminado') AS "grantedBy",
        e.minutes,e.reason,e.ends_at AS "endsAt",e.created_at AS "createdAt",e.cancelled_at IS NOT NULL AS "cancelled",
        e.cancelled_at IS NULL AND e.ends_at>now() AS "active"
      FROM public.cash_extensions e JOIN auth.users u ON u.id=e.user_id LEFT JOIN auth.users g ON g.id=e.granted_by
      WHERE e.tenant_id=p_tenant_id ORDER BY e.created_at DESC LIMIT 20) x),'[]'));
END $$;
--> statement-breakpoint
-- Dentro de la jornada, o con otra prórroga activa, el tiempo se suma al final; con la caja cerrada cuenta desde ahora.
CREATE FUNCTION public.grant_cash_extension(p_tenant_id uuid,p_user_id uuid,p_minutes integer,p_reason text DEFAULT NULL) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_access jsonb; v_now timestamptz; v_ends timestamptz; v_id uuid; v_reason text:=NULLIF(btrim(p_reason),'');
BEGIN
  IF app_private.require_active_member(p_tenant_id)<>'tenant_admin' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  IF p_minutes IS NULL OR p_minutes NOT BETWEEN 15 AND 240 OR length(v_reason)>200 THEN RAISE EXCEPTION 'INVALID_EXTENSION' USING ERRCODE='22023'; END IF;
  -- Bloquea la membresía para que dos prórrogas a la vez se sumen en orden.
  PERFORM 1 FROM public.tenant_memberships WHERE tenant_id=p_tenant_id AND user_id=p_user_id AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBER_NOT_FOUND' USING ERRCODE='22023'; END IF;
  v_access:=app_private.cash_access(p_tenant_id,p_user_id);
  IF NOT (v_access->>'limited')::boolean THEN RAISE EXCEPTION 'NOT_LIMITED' USING ERRCODE='22023'; END IF;
  PERFORM app_private.spend_security_key_grant(p_tenant_id,'cash.extend');
  v_now:=clock_timestamp();
  v_ends:=GREATEST(v_now,(v_access->>'until')::timestamptz)+make_interval(mins=>p_minutes);
  INSERT INTO public.cash_extensions(tenant_id,user_id,minutes,reason,starts_at,ends_at,granted_by)
    VALUES(p_tenant_id,p_user_id,p_minutes,v_reason,v_now,v_ends,(SELECT auth.uid())) RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(p_tenant_id,(SELECT auth.uid()),'cash_extension.granted','cash_extension',v_id,
      jsonb_build_object('targetUser',p_user_id,'minutes',p_minutes,'endsAt',v_ends,'reason',v_reason));
  RETURN v_ends;
END $$;
--> statement-breakpoint
-- Cortar una prórroga solo quita acceso: no pide la llave.
CREATE FUNCTION public.cancel_cash_extension(p_tenant_id uuid,p_extension_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid;
BEGIN
  IF app_private.require_active_member(p_tenant_id)<>'tenant_admin' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  UPDATE public.cash_extensions SET cancelled_at=clock_timestamp()
    WHERE id=p_extension_id AND tenant_id=p_tenant_id AND cancelled_at IS NULL AND ends_at>clock_timestamp() RETURNING user_id INTO v_user;
  IF v_user IS NULL THEN RAISE EXCEPTION 'EXTENSION_NOT_ACTIVE' USING ERRCODE='22023'; END IF;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(p_tenant_id,(SELECT auth.uid()),'cash_extension.cancelled','cash_extension',p_extension_id,jsonb_build_object('targetUser',v_user));
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.cash_access(uuid,uuid),app_private.guard_cash_hours(),app_private.write_cash_hours(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.save_cash_hours(uuid,uuid,jsonb),public.cash_access_status(uuid),public.cash_hours_overview(uuid),
  public.grant_cash_extension(uuid,uuid,integer,text),public.cancel_cash_extension(uuid,uuid) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.save_cash_hours(uuid,uuid,jsonb),public.cash_access_status(uuid),public.cash_hours_overview(uuid),
  public.grant_cash_extension(uuid,uuid,integer,text),public.cancel_cash_extension(uuid,uuid) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.provision_cash_hours(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.provision_cash_hours(uuid,uuid,uuid,jsonb) TO service_role;
