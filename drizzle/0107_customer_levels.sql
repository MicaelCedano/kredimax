-- Programa de niveles y fidelización de clientes.
-- Todo porcentaje, límite, plazo y regla vive en estas tablas (editable desde Configuración → Programa de niveles).
-- Los contratos existentes no se tocan: cada solicitud nueva guarda una copia de las condiciones aplicadas
-- en quote_snapshot.levelConditions.

CREATE TABLE IF NOT EXISTS public.customer_levels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  name varchar(40) NOT NULL CHECK (char_length(btrim(name)) >= 2),
  color varchar(7) NOT NULL CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon varchar(16) NOT NULL CHECK (icon IN ('medal','award','crown','gem','star','shield','trophy','sparkles')),
  sort_order integer NOT NULL,
  min_down_payment_percent numeric(5,2) NOT NULL CHECK (min_down_payment_percent >= 0 AND min_down_payment_percent <= 100),
  max_credit_limit numeric(14,2) NOT NULL CHECK (max_credit_limit >= 0),
  allowed_terms integer[] CHECK (allowed_terms IS NULL OR (cardinality(allowed_terms) > 0 AND allowed_terms <@ ARRAY[3,5,6,8,12])),
  required_completed_loans integer NOT NULL DEFAULT 0 CHECK (required_completed_loans >= 0 AND required_completed_loans <= 1000),
  required_on_time_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (required_on_time_percent >= 0 AND required_on_time_percent <= 100),
  perks text[] NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_levels_tenant_id_uidx UNIQUE (tenant_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS customer_levels_tenant_name_uidx ON public.customer_levels (tenant_id, lower(btrim(name)));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS customer_levels_tenant_order_idx ON public.customer_levels (tenant_id, sort_order);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.level_program_settings (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id),
  enabled boolean NOT NULL DEFAULT true,
  auto_promote boolean NOT NULL DEFAULT true,
  auto_demote boolean NOT NULL DEFAULT true,
  demote_overdue_installments integer NOT NULL DEFAULT 2 CHECK (demote_overdue_installments >= 1 AND demote_overdue_installments <= 100),
  demote_overdue_days integer NOT NULL DEFAULT 30 CHECK (demote_overdue_days >= 1 AND demote_overdue_days <= 3650),
  demote_cooldown_days integer NOT NULL DEFAULT 30 CHECK (demote_cooldown_days >= 0 AND demote_cooldown_days <= 3650),
  default_level_id uuid,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT level_program_default_level_fk FOREIGN KEY (tenant_id, default_level_id) REFERENCES public.customer_levels (tenant_id, id)
);
--> statement-breakpoint
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS level_id uuid,
  ADD COLUMN IF NOT EXISTS level_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS level_assigned_at timestamptz;
--> statement-breakpoint
ALTER TABLE public.customers
  ADD CONSTRAINT customers_level_tenant_fk FOREIGN KEY (tenant_id, level_id) REFERENCES public.customer_levels (tenant_id, id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS customers_tenant_level_idx ON public.customers (tenant_id, level_id);
--> statement-breakpoint
-- Historial: un nivel con historial no se puede borrar (ON DELETE RESTRICT por defecto).
CREATE TABLE IF NOT EXISTS public.customer_level_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id uuid NOT NULL,
  from_level_id uuid,
  to_level_id uuid NOT NULL,
  from_level_name text,
  to_level_name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('initial','promotion','demotion','manual','automatic_mode')),
  reason text NOT NULL,
  changed_by uuid,
  changed_by_name text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT level_history_customer_fk FOREIGN KEY (tenant_id, customer_id) REFERENCES public.customers (tenant_id, id),
  CONSTRAINT level_history_from_fk FOREIGN KEY (tenant_id, from_level_id) REFERENCES public.customer_levels (tenant_id, id),
  CONSTRAINT level_history_to_fk FOREIGN KEY (tenant_id, to_level_id) REFERENCES public.customer_levels (tenant_id, id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS level_history_customer_idx ON public.customer_level_history (tenant_id, customer_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS level_history_tenant_idx ON public.customer_level_history (tenant_id, created_at DESC);
--> statement-breakpoint
ALTER TABLE public.customer_levels ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.level_program_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.customer_level_history ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.customer_levels, public.level_program_settings, public.customer_level_history FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.customer_levels, public.level_program_settings, public.customer_level_history TO authenticated;
--> statement-breakpoint
CREATE POLICY customer_levels_read ON public.customer_levels FOR SELECT TO authenticated USING (
  app_private.has_tenant_permission(tenant_id,'customers.read') OR app_private.has_tenant_permission(tenant_id,'reports.read')
  OR app_private.has_tenant_permission(tenant_id,'financing.read'));
--> statement-breakpoint
CREATE POLICY level_program_settings_read ON public.level_program_settings FOR SELECT TO authenticated USING (
  app_private.has_tenant_permission(tenant_id,'customers.read') OR app_private.has_tenant_permission(tenant_id,'reports.read')
  OR app_private.has_tenant_permission(tenant_id,'financing.read'));
--> statement-breakpoint
-- El historial sigue el alcance de lectura del cliente (RLS de customers por sucursal).
CREATE POLICY customer_level_history_read ON public.customer_level_history FOR SELECT TO authenticated USING (
  app_private.has_tenant_permission(tenant_id,'customers.read')
  AND EXISTS (SELECT 1 FROM public.customers c WHERE c.tenant_id=customer_level_history.tenant_id AND c.id=customer_level_history.customer_id));
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Auditoría de la configuración (quién cambió qué y los valores nuevos)
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.audit_level_config()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor uuid := (SELECT auth.uid()); v_tenant uuid; v_entity uuid; v_type text; v_fields text[]; v_before jsonb := '{}'; v_after jsonb;
BEGIN
  IF v_actor IS NULL THEN RETURN COALESCE(NEW,OLD); END IF;
  v_tenant := COALESCE(NEW.tenant_id,OLD.tenant_id);
  IF TG_TABLE_NAME='customer_levels' THEN v_type:='customer_level'; v_entity:=COALESCE(NEW.id,OLD.id);
  ELSE v_type:='level_program_settings'; v_entity:=v_tenant; END IF;
  IF TG_OP='DELETE' THEN
    v_after := '{}'; v_before := to_jsonb(OLD) - 'created_at' - 'updated_at';
    v_fields := ARRAY(SELECT jsonb_object_keys(v_before));
  ELSE
    v_after := to_jsonb(NEW) - 'created_at' - 'updated_at' - 'updated_by';
    IF TG_OP='UPDATE' THEN
      v_fields := ARRAY(SELECT n.key FROM jsonb_each(to_jsonb(NEW)) n LEFT JOIN jsonb_each(to_jsonb(OLD)) o ON o.key=n.key
        WHERE n.value IS DISTINCT FROM o.value AND n.key NOT IN ('updated_at','updated_by') ORDER BY n.key);
      IF cardinality(v_fields)=0 THEN RETURN NEW; END IF;
      SELECT COALESCE(jsonb_object_agg(k, to_jsonb(OLD)->k),'{}') INTO v_before FROM unnest(v_fields) k;
    ELSE
      v_fields := ARRAY(SELECT jsonb_object_keys(v_after));
    END IF;
  END IF;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_tenant,v_actor,v_type||'.'||lower(TG_OP),v_type,v_entity,
      jsonb_build_object('changedFields',to_jsonb(v_fields),'before',v_before,'after',v_after));
  RETURN COALESCE(NEW,OLD);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.audit_level_config() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER customer_levels_audit AFTER INSERT OR UPDATE OR DELETE ON public.customer_levels
  FOR EACH ROW EXECUTE FUNCTION app_private.audit_level_config();
--> statement-breakpoint
CREATE TRIGGER level_program_settings_audit AFTER INSERT OR UPDATE OR DELETE ON public.level_program_settings
  FOR EACH ROW EXECUTE FUNCTION app_private.audit_level_config();
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Niveles iniciales por empresa (configuración, no datos de prueba)
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.ensure_level_program(p_tenant_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_bronze uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.level_program_settings WHERE tenant_id=p_tenant_id) THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.customer_levels WHERE tenant_id=p_tenant_id) THEN
    INSERT INTO public.customer_levels(tenant_id,name,color,icon,sort_order,min_down_payment_percent,max_credit_limit,required_completed_loans,required_on_time_percent) VALUES
      (p_tenant_id,'Bronce','#CD7F32','medal',1,30,40000,0,0),
      (p_tenant_id,'Plata','#C0C0C0','award',2,25,80000,1,90),
      (p_tenant_id,'Oro','#E6B422','crown',3,15,150000,3,95),
      (p_tenant_id,'Diamante','#4FC3F7','gem',4,0,300000,5,98);
  END IF;
  SELECT id INTO v_bronze FROM public.customer_levels WHERE tenant_id=p_tenant_id ORDER BY sort_order LIMIT 1;
  INSERT INTO public.level_program_settings(tenant_id,default_level_id) VALUES(p_tenant_id,v_bronze);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.ensure_level_program(uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.seed_level_program_for_new_tenant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN PERFORM app_private.ensure_level_program(NEW.id); RETURN NEW; END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.seed_level_program_for_new_tenant() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER tenants_seed_level_program AFTER INSERT ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION app_private.seed_level_program_for_new_tenant();
--> statement-breakpoint
SELECT app_private.ensure_level_program(id) FROM public.tenants;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Los clientes sólo cambian de nivel mediante las funciones del programa
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.guard_customer_level()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_write boolean := COALESCE(current_setting('kredimax.level_write',true),'')='1'; v_default uuid;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NOT v_write THEN
      SELECT s.default_level_id INTO v_default FROM public.level_program_settings s WHERE s.tenant_id=NEW.tenant_id;
      NEW.level_id := v_default; NEW.level_manual := false;
      NEW.level_assigned_at := CASE WHEN v_default IS NULL THEN NULL ELSE now() END;
    END IF;
    RETURN NEW;
  END IF;
  IF NOT v_write AND (NEW.level_id IS DISTINCT FROM OLD.level_id OR NEW.level_manual IS DISTINCT FROM OLD.level_manual
      OR NEW.level_assigned_at IS DISTINCT FROM OLD.level_assigned_at) THEN
    RAISE EXCEPTION 'LEVEL_WRITE_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.guard_customer_level() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER customers_level_guard BEFORE INSERT OR UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_customer_level();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.record_initial_customer_level()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_name text;
BEGIN
  IF NEW.level_id IS NULL THEN RETURN NEW; END IF;
  SELECT name INTO v_name FROM public.customer_levels WHERE tenant_id=NEW.tenant_id AND id=NEW.level_id;
  INSERT INTO public.customer_level_history(tenant_id,customer_id,to_level_id,to_level_name,kind,reason)
    VALUES(NEW.tenant_id,NEW.id,NEW.level_id,v_name,'initial','Cliente nuevo: nivel inicial del programa');
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.record_initial_customer_level() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER customers_level_initial AFTER INSERT ON public.customers
  FOR EACH ROW EXECUTE FUNCTION app_private.record_initial_customer_level();
--> statement-breakpoint
-- Clientes existentes: comienzan en el nivel inicial (sin tocar contratos ni préstamos).
DO $backfill$
BEGIN
  PERFORM set_config('kredimax.level_write','1',true);
  UPDATE public.customers c SET level_id=s.default_level_id, level_manual=false, level_assigned_at=now()
    FROM public.level_program_settings s WHERE s.tenant_id=c.tenant_id AND c.level_id IS NULL AND s.default_level_id IS NOT NULL;
  INSERT INTO public.customer_level_history(tenant_id,customer_id,to_level_id,to_level_name,kind,reason)
    SELECT c.tenant_id,c.id,c.level_id,l.name,'initial','Cliente existente: nivel inicial al activar el programa'
    FROM public.customers c JOIN public.customer_levels l ON l.tenant_id=c.tenant_id AND l.id=c.level_id
    WHERE NOT EXISTS (SELECT 1 FROM public.customer_level_history h WHERE h.tenant_id=c.tenant_id AND h.customer_id=c.id);
  PERFORM set_config('kredimax.level_write','',true);
END $backfill$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Crédito utilizado y métricas de comportamiento
-- ---------------------------------------------------------------------------------------------
-- Capital aún por pagar de préstamos aprobados/activos (proporcional a lo cobrado) + solicitudes pendientes.
CREATE OR REPLACE FUNCTION app_private.customer_credit_usage(p_tenant_id uuid, p_customer_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT round(
    COALESCE((
      SELECT sum(CASE WHEN t.total > 0 THEN l.principal * greatest(t.total - t.paid, 0) / t.total ELSE l.principal END)
      FROM public.loans l
      LEFT JOIN LATERAL (
        SELECT sum(i.amount_due) AS total,
               sum(CASE WHEN i.status='waived' THEN i.amount_due ELSE least(i.amount_paid, i.amount_due) END) AS paid
        FROM public.installments i WHERE i.tenant_id=l.tenant_id AND i.loan_id=l.id) t ON true
      WHERE l.tenant_id=p_tenant_id AND l.customer_id=p_customer_id AND l.status IN ('approved','active')
    ),0)
    + COALESCE((SELECT sum(a.requested_amount) FROM public.credit_applications a
        WHERE a.tenant_id=p_tenant_id AND a.customer_id=p_customer_id AND a.status IN ('pending','documents_requested')),0)
  ,2)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.customer_credit_usage(uuid,uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.customer_level_metrics(p_tenant_id uuid, p_customer_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_today date := (now() AT TIME ZONE 'America/Santo_Domingo')::date; v_completed integer; r record;
BEGIN
  SELECT count(*) INTO v_completed FROM public.loans WHERE tenant_id=p_tenant_id AND customer_id=p_customer_id AND status='paid_off';
  SELECT
    count(*) FILTER (WHERE x.due_date < v_today OR x.amount_paid >= x.amount_due) AS evaluated,
    count(*) FILTER (WHERE x.amount_paid >= x.amount_due AND COALESCE(x.last_paid,x.due_date) <= x.due_date) AS on_time,
    count(*) FILTER (WHERE x.amount_paid >= x.amount_due AND COALESCE(x.last_paid,x.due_date) > x.due_date) AS late_paid,
    count(*) FILTER (WHERE x.due_date < v_today AND x.amount_paid < x.amount_due) AS overdue,
    COALESCE(max(v_today - x.due_date) FILTER (WHERE x.due_date < v_today AND x.amount_paid < x.amount_due),0) AS max_days
  INTO r
  FROM (
    SELECT i.due_date, i.amount_due, i.amount_paid,
      (SELECT max((p.received_at AT TIME ZONE 'America/Santo_Domingo')::date)
         FROM public.payment_allocations a JOIN public.payments p ON p.id=a.payment_id AND p.tenant_id=a.tenant_id
         WHERE a.tenant_id=i.tenant_id AND a.installment_id=i.id AND p.reversed_at IS NULL) AS last_paid
    FROM public.installments i JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
    WHERE l.tenant_id=p_tenant_id AND l.customer_id=p_customer_id AND l.status IN ('active','paid_off') AND i.status<>'waived'
  ) x;
  RETURN jsonb_build_object(
    'completedLoans', v_completed,
    'evaluatedInstallments', r.evaluated, 'onTimeInstallments', r.on_time, 'latePaidInstallments', r.late_paid,
    'onTimePercent', CASE WHEN r.evaluated > 0 THEN round(r.on_time * 100.0 / r.evaluated, 2) ELSE NULL END,
    'overdueInstallments', r.overdue, 'maxDaysOverdue', r.max_days);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.customer_level_metrics(uuid,uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Condiciones de financiamiento de un cliente (único cálculo; lo usan la pantalla y la validación final)
-- ---------------------------------------------------------------------------------------------
-- Inicial mínima efectiva = el mayor entre: % mínimo del nivel × precio, (precio − crédito disponible) y 0.
CREATE OR REPLACE FUNCTION app_private.customer_financing_terms(p_tenant_id uuid, p_customer_id uuid, p_sale_price numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_s public.level_program_settings%ROWTYPE; v_l public.customer_levels%ROWTYPE; v_tenant_terms integer[];
        v_terms integer[]; v_used numeric := 0; v_avail numeric; v_min_amount numeric; v_pct numeric; v_manual boolean := false;
        v_price numeric := CASE WHEN p_sale_price > 0 THEN p_sale_price ELSE NULL END;
BEGIN
  SELECT * INTO v_s FROM public.level_program_settings WHERE tenant_id=p_tenant_id;
  IF NOT FOUND OR NOT v_s.enabled THEN RETURN jsonb_build_object('programEnabled',false); END IF;
  IF p_customer_id IS NOT NULL THEN
    SELECT l.* INTO v_l FROM public.customers c
      JOIN public.customer_levels l ON l.tenant_id=c.tenant_id AND l.id=c.level_id
      WHERE c.id=p_customer_id AND c.tenant_id=p_tenant_id;
    SELECT c.level_manual INTO v_manual FROM public.customers c WHERE c.id=p_customer_id AND c.tenant_id=p_tenant_id;
    v_used := app_private.customer_credit_usage(p_tenant_id,p_customer_id);
  END IF;
  IF v_l.id IS NULL THEN
    SELECT * INTO v_l FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=v_s.default_level_id;
    v_manual := false;
  END IF;
  IF v_l.id IS NULL THEN RETURN jsonb_build_object('programEnabled',false); END IF;
  SELECT allowed_terms INTO v_tenant_terms FROM public.financing_settings WHERE tenant_id=p_tenant_id;
  v_terms := ARRAY(SELECT t FROM unnest(COALESCE(v_tenant_terms,ARRAY[3,5,6,8,12])) t
    WHERE t IN (3,5,6,8,12) AND (v_l.allowed_terms IS NULL OR t = ANY(v_l.allowed_terms)) ORDER BY t);
  v_avail := greatest(v_l.max_credit_limit - v_used, 0);
  IF v_price IS NULL THEN
    v_pct := v_l.min_down_payment_percent;
  ELSE
    v_min_amount := least(v_price, greatest(round(v_price * v_l.min_down_payment_percent / 100, 2), v_price - v_avail, 0));
    v_pct := least(100, ceil(v_min_amount * 10000 / v_price) / 100);
  END IF;
  RETURN jsonb_build_object(
    'programEnabled', true,
    'level', jsonb_build_object('id',v_l.id,'name',v_l.name,'color',v_l.color,'icon',v_l.icon,'sortOrder',v_l.sort_order),
    'manual', v_manual,
    'minDownPaymentPercent', v_l.min_down_payment_percent::numeric(6,2)::text,
    'effectiveMinDownPaymentPercent', v_pct::numeric(6,2)::text,
    'minDownPayment', CASE WHEN v_min_amount IS NULL THEN NULL ELSE v_min_amount::numeric(14,2)::text END,
    'creditLimit', v_l.max_credit_limit::numeric(14,2)::text,
    'usedCredit', v_used::numeric(14,2)::text,
    'availableCredit', v_avail::numeric(14,2)::text,
    'allowedTerms', to_jsonb(v_terms),
    'perks', to_jsonb(v_l.perks));
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.customer_financing_terms(uuid,uuid,numeric) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.customer_financing_terms(uuid,uuid,numeric) TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.customer_financing_terms(p_tenant_id uuid, p_customer_id uuid, p_sale_price numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF NOT (app_private.has_tenant_permission(p_tenant_id,'customers.read') OR app_private.has_tenant_permission(p_tenant_id,'financing.read')) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF p_customer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.id=p_customer_id AND c.tenant_id=p_tenant_id) THEN
    RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE='23503';
  END IF;
  RETURN app_private.customer_financing_terms(p_tenant_id,p_customer_id,p_sale_price);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.customer_financing_terms(uuid,uuid,numeric) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.customer_financing_terms(uuid,uuid,numeric) TO authenticated;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Cambio de nivel (único punto de escritura) y evaluación automática
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.apply_customer_level(p_tenant_id uuid, p_customer_id uuid, p_to_level uuid, p_kind text,
  p_reason text, p_actor uuid, p_manual boolean, p_metadata jsonb DEFAULT '{}')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_from uuid; v_manual_before boolean; v_branch uuid; v_from_name text; v_to_name text; v_actor_name text; v_audit_actor uuid;
BEGIN
  SELECT c.level_id, c.level_manual, c.branch_id INTO v_from, v_manual_before, v_branch
    FROM public.customers c WHERE c.id=p_customer_id AND c.tenant_id=p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE='23503'; END IF;
  SELECT name INTO v_to_name FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=p_to_level;
  IF v_to_name IS NULL THEN RAISE EXCEPTION 'LEVEL_NOT_FOUND' USING ERRCODE='23503'; END IF;
  IF v_from IS NOT DISTINCT FROM p_to_level AND v_manual_before = p_manual THEN RETURN; END IF;
  SELECT name INTO v_from_name FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=v_from;
  IF p_actor IS NOT NULL THEN
    SELECT left(COALESCE(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),u.email,'Usuario'),200)
      INTO v_actor_name FROM auth.users u WHERE u.id=p_actor;
  END IF;
  PERFORM set_config('kredimax.level_write','1',true);
  UPDATE public.customers SET level_id=p_to_level, level_manual=p_manual, level_assigned_at=now() WHERE id=p_customer_id AND tenant_id=p_tenant_id;
  PERFORM set_config('kredimax.level_write','',true);
  INSERT INTO public.customer_level_history(tenant_id,customer_id,from_level_id,to_level_id,from_level_name,to_level_name,kind,reason,changed_by,changed_by_name,metadata)
    VALUES(p_tenant_id,p_customer_id,v_from,p_to_level,v_from_name,v_to_name,p_kind,p_reason,p_actor,v_actor_name,COALESCE(p_metadata,'{}'));
  v_audit_actor := COALESCE(p_actor,(SELECT auth.uid()));
  IF v_audit_actor IS NOT NULL THEN
    INSERT INTO public.audit_logs(tenant_id,branch_id,actor_id,action,entity_type,entity_id,metadata)
      VALUES(p_tenant_id,v_branch,v_audit_actor,'customer.level_changed','customer',p_customer_id,
        jsonb_build_object('kind',p_kind,'from',v_from_name,'to',v_to_name,'reason',p_reason,'automatic',p_actor IS NULL,'manual',p_manual));
  END IF;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.apply_customer_level(uuid,uuid,uuid,text,text,uuid,boolean,jsonb) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.evaluate_customer_level(p_tenant_id uuid, p_customer_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_s public.level_program_settings%ROWTYPE; v_c record; v_cur public.customer_levels%ROWTYPE; v_target public.customer_levels%ROWTYPE;
        v_m jsonb; v_overdue integer; v_days integer; v_completed integer; v_pct numeric; v_last_demotion timestamptz; v_cooldown boolean;
BEGIN
  SELECT * INTO v_s FROM public.level_program_settings WHERE tenant_id=p_tenant_id;
  IF NOT FOUND OR NOT v_s.enabled THEN RETURN jsonb_build_object('changed',false,'reason','disabled'); END IF;
  SELECT c.id, c.level_id, c.level_manual INTO v_c FROM public.customers c WHERE c.id=p_customer_id AND c.tenant_id=p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('changed',false,'reason','not_found'); END IF;
  IF v_c.level_id IS NULL THEN
    IF v_s.default_level_id IS NULL THEN RETURN jsonb_build_object('changed',false,'reason','no_default'); END IF;
    PERFORM app_private.apply_customer_level(p_tenant_id,p_customer_id,v_s.default_level_id,'initial','Nivel inicial del programa',NULL,false);
    RETURN jsonb_build_object('changed',true,'kind','initial');
  END IF;
  IF v_c.level_manual THEN RETURN jsonb_build_object('changed',false,'reason','manual'); END IF;
  SELECT * INTO v_cur FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=v_c.level_id;
  v_m := app_private.customer_level_metrics(p_tenant_id,p_customer_id);
  v_overdue := (v_m->>'overdueInstallments')::integer; v_days := (v_m->>'maxDaysOverdue')::integer;
  v_completed := (v_m->>'completedLoans')::integer; v_pct := (v_m->>'onTimePercent')::numeric;
  SELECT max(created_at) INTO v_last_demotion FROM public.customer_level_history WHERE tenant_id=p_tenant_id AND customer_id=p_customer_id AND kind='demotion';
  v_cooldown := v_last_demotion IS NOT NULL AND v_last_demotion > now() - make_interval(days => v_s.demote_cooldown_days);

  IF v_s.auto_demote AND v_overdue >= 1 AND (v_overdue >= v_s.demote_overdue_installments OR v_days >= v_s.demote_overdue_days) THEN
    IF v_cooldown THEN RETURN jsonb_build_object('changed',false,'reason','cooldown'); END IF;
    SELECT * INTO v_target FROM public.customer_levels WHERE tenant_id=p_tenant_id AND active AND sort_order < v_cur.sort_order ORDER BY sort_order DESC LIMIT 1;
    IF v_target.id IS NULL THEN RETURN jsonb_build_object('changed',false,'reason','lowest'); END IF;
    PERFORM app_private.apply_customer_level(p_tenant_id,p_customer_id,v_target.id,'demotion',
      format('Mora: %s cuota(s) vencida(s) y hasta %s día(s) de atraso', v_overdue, v_days),NULL,false,v_m);
    RETURN jsonb_build_object('changed',true,'kind','demotion','to',v_target.name);
  END IF;

  IF v_s.auto_promote AND v_overdue = 0 AND NOT v_cooldown THEN
    SELECT * INTO v_target FROM public.customer_levels WHERE tenant_id=p_tenant_id AND active AND sort_order > v_cur.sort_order
      AND required_completed_loans <= v_completed
      AND (required_on_time_percent = 0 OR (v_pct IS NOT NULL AND v_pct >= required_on_time_percent))
      ORDER BY sort_order DESC LIMIT 1;
    IF v_target.id IS NOT NULL THEN
      PERFORM app_private.apply_customer_level(p_tenant_id,p_customer_id,v_target.id,'promotion',
        format('Cumplió los requisitos de %s: %s financiamiento(s) completado(s) y %s%% de pagos puntuales', v_target.name, v_completed, COALESCE(v_pct::text,'0')),NULL,false,v_m);
      RETURN jsonb_build_object('changed',true,'kind','promotion','to',v_target.name);
    END IF;
  END IF;
  RETURN jsonb_build_object('changed',false,'reason','no_change');
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.evaluate_customer_level(uuid,uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
-- Evaluación masiva (tarea diaria y botón del administrador). p_tenant_id NULL = todas las empresas.
CREATE OR REPLACE FUNCTION app_private.evaluate_all_levels(p_tenant_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record; v_changed integer := 0; v_result jsonb;
BEGIN
  FOR r IN
    SELECT c.id, c.tenant_id FROM public.customers c
    WHERE (p_tenant_id IS NULL OR c.tenant_id=p_tenant_id) AND NOT c.level_manual
      AND (c.level_id IS NULL OR EXISTS (SELECT 1 FROM public.loans l WHERE l.tenant_id=c.tenant_id AND l.customer_id=c.id AND l.status IN ('active','paid_off')))
  LOOP
    BEGIN
      v_result := app_private.evaluate_customer_level(r.tenant_id,r.id);
      IF (v_result->>'changed')::boolean THEN v_changed := v_changed + 1; END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'evaluate_customer_level failed for %: %', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN v_changed;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.evaluate_all_levels(uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
-- Al terminar de pagar un financiamiento se reevalúa al cliente. Un fallo aquí nunca bloquea el cobro.
CREATE OR REPLACE FUNCTION app_private.evaluate_level_on_loan_completed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  BEGIN
    PERFORM app_private.evaluate_customer_level(NEW.tenant_id,NEW.customer_id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'level evaluation after loan completion failed: %', SQLERRM;
  END;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.evaluate_level_on_loan_completed() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER loans_level_after_completed AFTER UPDATE OF status ON public.loans
  FOR EACH ROW WHEN (NEW.status = 'paid_off' AND OLD.status IS DISTINCT FROM 'paid_off')
  EXECUTE FUNCTION app_private.evaluate_level_on_loan_completed();
--> statement-breakpoint
-- Tarea diaria (04:00 hora de Santo Domingo = 08:00 UTC) si pg_cron está disponible.
DO $cron$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule('kredimax-evaluate-levels','0 8 * * *','SELECT app_private.evaluate_all_levels(NULL)');
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron no disponible; las evaluaciones se ejecutan al ver el perfil, al completar un financiamiento y desde Configuración: %', SQLERRM;
END $cron$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Administración (solo settings.manage): todo se valida aquí, no en la pantalla
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.require_level_admin(p_tenant_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF NOT app_private.has_tenant_permission(p_tenant_id,'settings.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  PERFORM app_private.ensure_level_program(p_tenant_id);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.require_level_admin(uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.save_level_program_settings(p_tenant_id uuid, p_enabled boolean, p_auto_promote boolean, p_auto_demote boolean,
  p_demote_installments integer, p_demote_days integer, p_cooldown_days integer, p_default_level_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM app_private.require_level_admin(p_tenant_id);
  IF p_enabled IS NULL OR p_auto_promote IS NULL OR p_auto_demote IS NULL
     OR p_demote_installments IS NULL OR p_demote_installments NOT BETWEEN 1 AND 100
     OR p_demote_days IS NULL OR p_demote_days NOT BETWEEN 1 AND 3650
     OR p_cooldown_days IS NULL OR p_cooldown_days NOT BETWEEN 0 AND 3650 THEN
    RAISE EXCEPTION 'INVALID_LEVEL_SETTINGS' USING ERRCODE='22023';
  END IF;
  IF p_default_level_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=p_default_level_id AND active) THEN
    RAISE EXCEPTION 'INVALID_DEFAULT_LEVEL' USING ERRCODE='22023';
  END IF;
  UPDATE public.level_program_settings SET enabled=p_enabled, auto_promote=p_auto_promote, auto_demote=p_auto_demote,
    demote_overdue_installments=p_demote_installments, demote_overdue_days=p_demote_days, demote_cooldown_days=p_cooldown_days,
    default_level_id=p_default_level_id, updated_by=auth.uid(), updated_at=now()
  WHERE tenant_id=p_tenant_id;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.save_customer_level(p_tenant_id uuid, p_level_id uuid, p_name text, p_color text, p_icon text,
  p_min_down numeric, p_max_credit numeric, p_allowed_terms integer[], p_required_completed integer, p_required_on_time numeric,
  p_perks text[], p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid := p_level_id; v_terms integer[]; v_perks text[]; v_default uuid;
BEGIN
  PERFORM app_private.require_level_admin(p_tenant_id);
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 40 THEN RAISE EXCEPTION 'INVALID_LEVEL_NAME' USING ERRCODE='22023'; END IF;
  IF p_color IS NULL OR p_color !~ '^#[0-9A-Fa-f]{6}$' THEN RAISE EXCEPTION 'INVALID_LEVEL_COLOR' USING ERRCODE='22023'; END IF;
  IF p_icon IS NULL OR p_icon NOT IN ('medal','award','crown','gem','star','shield','trophy','sparkles') THEN RAISE EXCEPTION 'INVALID_LEVEL_ICON' USING ERRCODE='22023'; END IF;
  IF p_min_down IS NULL OR p_min_down < 0 OR p_min_down > 100 OR p_min_down <> round(p_min_down,2) THEN RAISE EXCEPTION 'INVALID_LEVEL_DOWN_PAYMENT' USING ERRCODE='22023'; END IF;
  IF p_max_credit IS NULL OR p_max_credit < 0 OR p_max_credit > 999999999999 OR p_max_credit <> round(p_max_credit,2) THEN RAISE EXCEPTION 'INVALID_LEVEL_CREDIT_LIMIT' USING ERRCODE='22023'; END IF;
  IF p_required_completed IS NULL OR p_required_completed NOT BETWEEN 0 AND 1000 THEN RAISE EXCEPTION 'INVALID_LEVEL_REQUIREMENTS' USING ERRCODE='22023'; END IF;
  IF p_required_on_time IS NULL OR p_required_on_time < 0 OR p_required_on_time > 100 OR p_required_on_time <> round(p_required_on_time,2) THEN RAISE EXCEPTION 'INVALID_LEVEL_REQUIREMENTS' USING ERRCODE='22023'; END IF;
  v_terms := CASE WHEN p_allowed_terms IS NULL OR cardinality(p_allowed_terms)=0 THEN NULL
    ELSE ARRAY(SELECT DISTINCT t FROM unnest(p_allowed_terms) t ORDER BY t) END;
  IF v_terms IS NOT NULL AND NOT (v_terms <@ ARRAY[3,5,6,8,12]) THEN RAISE EXCEPTION 'INVALID_LEVEL_TERMS' USING ERRCODE='22023'; END IF;
  v_perks := ARRAY(SELECT left(btrim(x),120) FROM unnest(COALESCE(p_perks,'{}')) x WHERE btrim(x) <> '' LIMIT 8);
  IF p_active IS NULL THEN RAISE EXCEPTION 'INVALID_LEVEL_NAME' USING ERRCODE='22023'; END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.customer_levels(tenant_id,name,color,icon,sort_order,min_down_payment_percent,max_credit_limit,allowed_terms,
        required_completed_loans,required_on_time_percent,perks,active)
      VALUES(p_tenant_id,btrim(p_name),upper(p_color),p_icon,COALESCE((SELECT max(sort_order) FROM public.customer_levels WHERE tenant_id=p_tenant_id),0)+1,
        p_min_down,p_max_credit,v_terms,p_required_completed,p_required_on_time,v_perks,p_active)
      RETURNING id INTO v_id;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=v_id) THEN RAISE EXCEPTION 'LEVEL_NOT_FOUND' USING ERRCODE='23503'; END IF;
    SELECT default_level_id INTO v_default FROM public.level_program_settings WHERE tenant_id=p_tenant_id;
    IF NOT p_active THEN
      IF v_default = v_id THEN RAISE EXCEPTION 'LEVEL_IS_DEFAULT' USING ERRCODE='22023'; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id<>v_id AND active) THEN RAISE EXCEPTION 'LAST_ACTIVE_LEVEL' USING ERRCODE='22023'; END IF;
    END IF;
    UPDATE public.customer_levels SET name=btrim(p_name), color=upper(p_color), icon=p_icon, min_down_payment_percent=p_min_down,
      max_credit_limit=p_max_credit, allowed_terms=v_terms, required_completed_loans=p_required_completed,
      required_on_time_percent=p_required_on_time, perks=v_perks, active=p_active, updated_at=now()
    WHERE tenant_id=p_tenant_id AND id=v_id;
  END IF;
  RETURN v_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'LEVEL_NAME_TAKEN' USING ERRCODE='23505';
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.reorder_customer_levels(p_tenant_id uuid, p_level_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM app_private.require_level_admin(p_tenant_id);
  IF p_level_ids IS NULL OR cardinality(p_level_ids) <> (SELECT count(*) FROM public.customer_levels WHERE tenant_id=p_tenant_id)
     OR cardinality(p_level_ids) <> (SELECT count(DISTINCT x) FROM unnest(p_level_ids) x)
     OR EXISTS (SELECT 1 FROM unnest(p_level_ids) x WHERE NOT EXISTS (SELECT 1 FROM public.customer_levels l WHERE l.tenant_id=p_tenant_id AND l.id=x)) THEN
    RAISE EXCEPTION 'INVALID_LEVEL_ORDER' USING ERRCODE='22023';
  END IF;
  UPDATE public.customer_levels l SET sort_order=o.ord, updated_at=now()
    FROM unnest(p_level_ids) WITH ORDINALITY AS o(id,ord)
    WHERE l.tenant_id=p_tenant_id AND l.id=o.id AND l.sort_order <> o.ord;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.delete_customer_level(p_tenant_id uuid, p_level_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM app_private.require_level_admin(p_tenant_id);
  IF NOT EXISTS (SELECT 1 FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=p_level_id) THEN RAISE EXCEPTION 'LEVEL_NOT_FOUND' USING ERRCODE='23503'; END IF;
  IF EXISTS (SELECT 1 FROM public.level_program_settings WHERE tenant_id=p_tenant_id AND default_level_id=p_level_id) THEN RAISE EXCEPTION 'LEVEL_IS_DEFAULT' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.customers WHERE tenant_id=p_tenant_id AND level_id=p_level_id)
     OR EXISTS (SELECT 1 FROM public.customer_level_history WHERE tenant_id=p_tenant_id AND (to_level_id=p_level_id OR from_level_id=p_level_id)) THEN
    RAISE EXCEPTION 'LEVEL_HAS_HISTORY' USING ERRCODE='23503';
  END IF;
  DELETE FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=p_level_id;
END $$;
--> statement-breakpoint
-- p_level_id NULL = devolver al cliente al modo automático.
CREATE OR REPLACE FUNCTION public.assign_customer_level(p_tenant_id uuid, p_customer_id uuid, p_level_id uuid, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor uuid := auth.uid(); v_reason text := btrim(COALESCE(p_reason,''));
BEGIN
  PERFORM app_private.require_level_admin(p_tenant_id);
  IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id=p_customer_id AND tenant_id=p_tenant_id) THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE='23503'; END IF;
  IF char_length(v_reason) < 3 OR char_length(v_reason) > 300 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
  IF p_level_id IS NULL THEN
    PERFORM set_config('kredimax.level_write','1',true);
    UPDATE public.customers SET level_manual=false WHERE id=p_customer_id AND tenant_id=p_tenant_id AND level_manual;
    PERFORM set_config('kredimax.level_write','',true);
    INSERT INTO public.customer_level_history(tenant_id,customer_id,from_level_id,to_level_id,from_level_name,to_level_name,kind,reason,changed_by,changed_by_name)
      SELECT c.tenant_id,c.id,c.level_id,c.level_id,l.name,l.name,'automatic_mode','Vuelve a evaluación automática: '||v_reason,v_actor,
        (SELECT left(COALESCE(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),u.email,'Usuario'),200) FROM auth.users u WHERE u.id=v_actor)
      FROM public.customers c JOIN public.customer_levels l ON l.tenant_id=c.tenant_id AND l.id=c.level_id WHERE c.id=p_customer_id AND c.tenant_id=p_tenant_id;
    RETURN app_private.evaluate_customer_level(p_tenant_id,p_customer_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=p_level_id AND active) THEN RAISE EXCEPTION 'LEVEL_NOT_FOUND' USING ERRCODE='23503'; END IF;
  PERFORM app_private.apply_customer_level(p_tenant_id,p_customer_id,p_level_id,'manual','Asignación manual: '||v_reason,v_actor,true);
  RETURN jsonb_build_object('changed',true,'kind','manual');
END $$;
--> statement-breakpoint
-- Evaluación bajo demanda. Un cliente: cualquiera con acceso de lectura. Todos: sólo administradores.
CREATE OR REPLACE FUNCTION public.evaluate_customer_level(p_tenant_id uuid, p_customer_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF NOT app_private.has_tenant_permission(p_tenant_id,'customers.read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  PERFORM app_private.ensure_level_program(p_tenant_id);
  -- Debe ser un cliente visible para quien llama (RLS por sucursal).
  IF NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.id=p_customer_id AND c.tenant_id=p_tenant_id AND
     (app_private.has_branch_permission(c.tenant_id,c.branch_id,'customers.read'))) THEN
    RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE='23503';
  END IF;
  RETURN app_private.evaluate_customer_level(p_tenant_id,p_customer_id);
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.evaluate_tenant_levels(p_tenant_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM app_private.require_level_admin(p_tenant_id);
  RETURN app_private.evaluate_all_levels(p_tenant_id);
END $$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Perfil del cliente: nivel, beneficios, crédito, progreso e historial
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.customer_level_profile(p_tenant_id uuid, p_customer_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_terms jsonb; v_m jsonb; v_cur public.customer_levels%ROWTYPE; v_next public.customer_levels%ROWTYPE; v_s public.level_program_settings%ROWTYPE;
        v_completed integer; v_pct numeric; v_overdue integer; v_pending jsonb := '[]'; v_progress numeric; v_parts numeric[] := '{}';
        v_history jsonb; v_manual boolean; v_assigned timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF NOT app_private.has_tenant_permission(p_tenant_id,'customers.read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.id=p_customer_id AND c.tenant_id=p_tenant_id
      AND app_private.has_branch_permission(c.tenant_id,c.branch_id,'customers.read')) THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE='23503'; END IF;
  SELECT * INTO v_s FROM public.level_program_settings WHERE tenant_id=p_tenant_id;
  IF NOT FOUND OR NOT v_s.enabled THEN RETURN jsonb_build_object('programEnabled',false); END IF;
  v_terms := app_private.customer_financing_terms(p_tenant_id,p_customer_id,NULL);
  IF NOT (v_terms->>'programEnabled')::boolean THEN RETURN jsonb_build_object('programEnabled',false); END IF;
  v_m := app_private.customer_level_metrics(p_tenant_id,p_customer_id);
  SELECT c.level_manual, c.level_assigned_at INTO v_manual, v_assigned FROM public.customers c WHERE c.id=p_customer_id;
  SELECT * INTO v_cur FROM public.customer_levels WHERE tenant_id=p_tenant_id AND id=(v_terms->'level'->>'id')::uuid;
  SELECT * INTO v_next FROM public.customer_levels WHERE tenant_id=p_tenant_id AND active AND sort_order > v_cur.sort_order ORDER BY sort_order LIMIT 1;
  v_completed := (v_m->>'completedLoans')::integer; v_pct := (v_m->>'onTimePercent')::numeric; v_overdue := (v_m->>'overdueInstallments')::integer;
  IF v_next.id IS NOT NULL THEN
    IF v_next.required_completed_loans > 0 THEN
      v_parts := v_parts || least(1, v_completed::numeric / v_next.required_completed_loans);
      IF v_completed < v_next.required_completed_loans THEN
        v_pending := v_pending || to_jsonb(format('Completar %s financiamiento(s) más (llevas %s de %s)', v_next.required_completed_loans - v_completed, v_completed, v_next.required_completed_loans));
      END IF;
    END IF;
    IF v_next.required_on_time_percent > 0 THEN
      v_parts := v_parts || CASE WHEN v_pct IS NULL THEN 0 ELSE least(1, v_pct / v_next.required_on_time_percent) END;
      IF v_pct IS NULL OR v_pct < v_next.required_on_time_percent THEN
        v_pending := v_pending || to_jsonb(format('Llegar a %s%% de pagos puntuales (actual: %s)', v_next.required_on_time_percent::numeric(5,2), CASE WHEN v_pct IS NULL THEN 'sin historial' ELSE v_pct::numeric(5,2)::text||'%' END));
      END IF;
    END IF;
    IF v_overdue > 0 THEN v_pending := v_pending || to_jsonb(format('Ponerse al día: %s cuota(s) vencida(s)', v_overdue)); END IF;
    v_progress := CASE WHEN cardinality(v_parts)=0 THEN CASE WHEN v_overdue=0 THEN 100 ELSE 0 END
      ELSE round((SELECT avg(x) FROM unnest(v_parts) x) * 100) END;
  END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('at',h.created_at,'kind',h.kind,'from',h.from_level_name,'to',h.to_level_name,
      'reason',h.reason,'by',COALESCE(h.changed_by_name,'Sistema')) ORDER BY h.created_at DESC),'[]')
    INTO v_history FROM (SELECT * FROM public.customer_level_history WHERE tenant_id=p_tenant_id AND customer_id=p_customer_id ORDER BY created_at DESC LIMIT 30) h;
  RETURN jsonb_build_object('programEnabled',true,'terms',v_terms,'metrics',v_m,'manual',COALESCE(v_manual,false),'assignedAt',v_assigned,
    'autoPromote',v_s.auto_promote,'autoDemote',v_s.auto_demote,
    'next', CASE WHEN v_next.id IS NULL THEN NULL ELSE jsonb_build_object(
      'level',jsonb_build_object('id',v_next.id,'name',v_next.name,'color',v_next.color,'icon',v_next.icon),
      'minDownPaymentPercent',v_next.min_down_payment_percent::numeric(6,2)::text,'creditLimit',v_next.max_credit_limit::numeric(14,2)::text,
      'requiredCompletedLoans',v_next.required_completed_loans,'requiredOnTimePercent',v_next.required_on_time_percent::numeric(5,2)::text,
      'progressPercent',v_progress,'pending',v_pending) END,
    'history',v_history);
END $$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Estadísticas del dashboard (SECURITY INVOKER: respeta el alcance por sucursal)
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tenant_level_stats(p_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE v_today date := (now() AT TIME ZONE 'America/Santo_Domingo')::date; v_result jsonb; v_enabled boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL THEN RAISE EXCEPTION 'INVALID_REPORT_RANGE' USING ERRCODE='22023'; END IF;
  IF NOT app_private.has_tenant_permission(p_tenant_id,'reports.read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  SELECT enabled INTO v_enabled FROM public.level_program_settings WHERE tenant_id=p_tenant_id;
  IF v_enabled IS NOT TRUE THEN RETURN jsonb_build_object('enabled',false); END IF;
  WITH lv AS (
    SELECT id,name,color,icon,sort_order,active FROM public.customer_levels WHERE tenant_id=p_tenant_id
  ), cust AS (
    SELECT level_id, count(*) AS n FROM public.customers WHERE tenant_id=p_tenant_id GROUP BY level_id
  ), ln AS (
    SELECT c.level_id,
      COALESCE(sum(l.principal) FILTER (WHERE l.status IN ('active','paid_off')),0) AS financed,
      count(*) FILTER (WHERE l.status='active') AS active_loans,
      count(*) FILTER (WHERE l.status='paid_off') AS completed
    FROM public.loans l JOIN public.customers c ON c.tenant_id=l.tenant_id AND c.id=l.customer_id
    WHERE l.tenant_id=p_tenant_id GROUP BY c.level_id
  ), od AS (
    SELECT c.level_id, count(DISTINCT l.customer_id) AS customers, COALESCE(sum(i.amount_due-i.amount_paid),0) AS balance
    FROM public.installments i JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
    JOIN public.customers c ON c.tenant_id=l.tenant_id AND c.id=l.customer_id
    WHERE i.tenant_id=p_tenant_id AND l.status='active' AND i.status<>'waived' AND i.due_date<v_today AND i.amount_paid<i.amount_due
    GROUP BY c.level_id
  ), act AS (
    SELECT c.level_id, count(DISTINCT l.customer_id) AS customers
    FROM public.loans l JOIN public.customers c ON c.tenant_id=l.tenant_id AND c.id=l.customer_id
    WHERE l.tenant_id=p_tenant_id AND l.status='active' GROUP BY c.level_id
  ), pay AS (
    SELECT x.level_id, count(*) FILTER (WHERE x.due_date<v_today OR x.amount_paid>=x.amount_due) AS evaluated,
      count(*) FILTER (WHERE x.amount_paid>=x.amount_due AND COALESCE(x.last_paid,x.due_date)<=x.due_date) AS on_time
    FROM (
      SELECT c.level_id, i.due_date, i.amount_due, i.amount_paid,
        (SELECT max((p.received_at AT TIME ZONE 'America/Santo_Domingo')::date) FROM public.payment_allocations a
          JOIN public.payments p ON p.id=a.payment_id AND p.tenant_id=a.tenant_id
          WHERE a.tenant_id=i.tenant_id AND a.installment_id=i.id AND p.reversed_at IS NULL) AS last_paid
      FROM public.installments i JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
      JOIN public.customers c ON c.tenant_id=l.tenant_id AND c.id=l.customer_id
      WHERE i.tenant_id=p_tenant_id AND l.status IN ('active','paid_off') AND i.status<>'waived') x
    GROUP BY x.level_id
  ), mv AS (
    SELECT count(*) FILTER (WHERE kind='promotion' AND created_at > now()-interval '30 days') AS promo30,
           count(*) FILTER (WHERE kind='demotion' AND created_at > now()-interval '30 days') AS demo30,
           count(*) FILTER (WHERE kind='promotion') AS promo_total, count(*) FILTER (WHERE kind='demotion') AS demo_total,
           count(*) FILTER (WHERE kind='manual' AND created_at > now()-interval '30 days') AS manual30
    FROM public.customer_level_history WHERE tenant_id=p_tenant_id
  )
  SELECT jsonb_build_object(
    'enabled', true,
    'levels', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id',lv.id,'name',lv.name,'color',lv.color,'icon',lv.icon,'active',lv.active,
        'customers',COALESCE(cust.n,0),'financedCapital',round(COALESCE(ln.financed,0),2)::text,
        'activeLoans',COALESCE(ln.active_loans,0),'completedLoans',COALESCE(ln.completed,0),
        'overdueCustomers',COALESCE(od.customers,0),'overdueBalance',round(COALESCE(od.balance,0),2)::text,
        'delinquencyRate',CASE WHEN COALESCE(act.customers,0)>0 THEN round(COALESCE(od.customers,0)*100.0/act.customers,1) ELSE 0 END,
        'onTimePercent',CASE WHEN COALESCE(pay.evaluated,0)>0 THEN round(pay.on_time*100.0/pay.evaluated,1) ELSE NULL END,
        'evaluatedInstallments',COALESCE(pay.evaluated,0),'lateInstallments',COALESCE(pay.evaluated,0)-COALESCE(pay.on_time,0)) ORDER BY lv.sort_order)
      FROM lv LEFT JOIN cust ON cust.level_id=lv.id LEFT JOIN ln ON ln.level_id=lv.id LEFT JOIN od ON od.level_id=lv.id
      LEFT JOIN act ON act.level_id=lv.id LEFT JOIN pay ON pay.level_id=lv.id),'[]'),
    'withoutLevel', COALESCE((SELECT n FROM cust WHERE level_id IS NULL),0),
    'promotions30', (SELECT promo30 FROM mv), 'demotions30', (SELECT demo30 FROM mv), 'manual30', (SELECT manual30 FROM mv),
    'promotionsTotal', (SELECT promo_total FROM mv), 'demotionsTotal', (SELECT demo_total FROM mv),
    'completedLoans', COALESCE((SELECT sum(completed) FROM ln),0),
    'recent', COALESCE((SELECT jsonb_agg(jsonb_build_object('at',r.created_at,'kind',r.kind,'from',r.from_level_name,'to',r.to_level_name,
        'customer',r.full_name) ORDER BY r.created_at DESC)
      FROM (SELECT h.created_at,h.kind,h.from_level_name,h.to_level_name,c.full_name FROM public.customer_level_history h
        JOIN public.customers c ON c.tenant_id=h.tenant_id AND c.id=h.customer_id
        WHERE h.tenant_id=p_tenant_id AND h.kind IN ('promotion','demotion','manual') ORDER BY h.created_at DESC LIMIT 6) r),'[]')
  ) INTO v_result;
  RETURN v_result;
END $$;
--> statement-breakpoint

-- Permisos de ejecución de la API
REVOKE ALL ON FUNCTION public.save_level_program_settings(uuid,boolean,boolean,boolean,integer,integer,integer,uuid) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.save_customer_level(uuid,uuid,text,text,text,numeric,numeric,integer[],integer,numeric,text[],boolean) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.reorder_customer_levels(uuid,uuid[]) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.delete_customer_level(uuid,uuid) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.assign_customer_level(uuid,uuid,uuid,text) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.evaluate_customer_level(uuid,uuid) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.evaluate_tenant_levels(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.customer_level_profile(uuid,uuid) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.tenant_level_stats(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.save_level_program_settings(uuid,boolean,boolean,boolean,integer,integer,integer,uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.save_customer_level(uuid,uuid,text,text,text,numeric,numeric,integer[],integer,numeric,text[],boolean) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.reorder_customer_levels(uuid,uuid[]) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.delete_customer_level(uuid,uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.assign_customer_level(uuid,uuid,uuid,text) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.evaluate_customer_level(uuid,uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.evaluate_tenant_levels(uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.customer_level_profile(uuid,uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.tenant_level_stats(uuid) TO authenticated;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Integración con el financiamiento (sin tocar contratos existentes)
-- ---------------------------------------------------------------------------------------------
-- 1) Nueva solicitud: el servidor decide inicial mínima, crédito disponible y plazos según el nivel
--    y guarda una copia de las condiciones aplicadas en quote_snapshot.levelConditions.
DO $migration$
DECLARE
  v_signature regprocedure := 'app_private.create_credit_application(uuid,uuid,uuid,uuid,numeric,jsonb,uuid)'::regprocedure;
  v_source text := pg_get_functiondef(v_signature);
  v_old text; v_new text;
BEGIN
  -- Variable del nivel
  v_old := E'  v_six_amount numeric;\nBEGIN';
  v_new := E'  v_six_amount numeric;\n  v_terms jsonb;\nBEGIN';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing declaration anchor'; END IF;
  v_source := replace(v_source, v_old, v_new);

  -- Condiciones del nivel calculadas en el servidor (se descarta cualquier levelConditions enviado por el cliente)
  v_old := E'  IF p_quote_snapshot->>''currency'' <> ''DOP''';
  v_new := E'  PERFORM 1 FROM public.customers WHERE id=p_customer_id AND tenant_id=p_tenant_id FOR UPDATE;\n'
    || E'  v_terms := app_private.customer_financing_terms(p_tenant_id,p_customer_id,v_sale_price);\n'
    || E'  p_quote_snapshot := p_quote_snapshot - ''levelConditions'';\n'
    || E'  IF coalesce((v_terms->>''programEnabled'')::boolean,false) THEN\n'
    || E'    p_quote_snapshot := p_quote_snapshot || jsonb_build_object(''levelConditions'', (v_terms - ''programEnabled'')\n'
    || E'      || jsonb_build_object(''appliedDownPaymentPercent'',p_quote_snapshot->>''downPaymentPercent'',\n'
    || E'        ''evaluatedAt'',to_char(clock_timestamp() AT TIME ZONE ''America/Santo_Domingo'',''YYYY-MM-DD"T"HH24:MI:SS'')));\n'
    || E'  END IF;\n'
    || E'  IF p_quote_snapshot->>''currency'' <> ''DOP''';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing currency guard anchor'; END IF;
  v_source := replace(v_source, v_old, v_new);

  -- Inicial: con el programa activo manda el mínimo del nivel; sin programa, la lista de siempre
  v_old := '(p_quote_snapshot->>''downPaymentPercent'')::numeric NOT IN (30.00,35.00,40.00,45.00,50.00,55.00,60.00,65.00,70.00,75.00,80.00,v_settings.down_payment_percent)';
  v_new := '((coalesce((v_terms->>''programEnabled'')::boolean,false) AND ((p_quote_snapshot->>''downPaymentPercent'')::numeric < (v_terms->>''effectiveMinDownPaymentPercent'')::numeric OR (p_quote_snapshot->>''downPaymentPercent'')::numeric > 99.99)) OR (NOT coalesce((v_terms->>''programEnabled'')::boolean,false) AND (p_quote_snapshot->>''downPaymentPercent'')::numeric NOT IN (30.00,35.00,40.00,45.00,50.00,55.00,60.00,65.00,70.00,75.00,80.00,v_settings.down_payment_percent)))';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing down payment guard'; END IF;
  v_source := replace(v_source, v_old, v_new);

  -- Plazos autorizados por el nivel
  v_old := 'OR NOT ((p_quote_snapshot->>''termMonths'')::integer = ANY(v_settings.allowed_terms))';
  v_new := v_old || E'\n     OR (coalesce((v_terms->>''programEnabled'')::boolean,false) AND NOT ((v_terms->''allowedTerms'') @> to_jsonb((p_quote_snapshot->>''termMonths'')::integer)))';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing term guard'; END IF;
  v_source := replace(v_source, v_old, v_new);

  -- El capital financiado no puede superar el crédito disponible
  v_old := E'  v_principal := v_sale_price - v_down_payment;\n';
  v_new := v_old || E'  IF coalesce((v_terms->>''programEnabled'')::boolean,false) AND v_principal > (v_terms->>''availableCredit'')::numeric THEN\n'
    || E'    RAISE EXCEPTION ''CREDIT_LIMIT_EXCEEDED'' USING ERRCODE = ''22023'';\n  END IF;\n';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing principal anchor'; END IF;
  v_source := replace(v_source, v_old, v_new);

  EXECUTE v_source;
END $migration$;
--> statement-breakpoint

-- 2) Entrega con inicial en cero (nivel Diamante): no hay pago inicial que registrar.
DO $migration$
DECLARE
  v_signature regprocedure := 'app_private.activate_approved_loan(uuid,text,text,uuid,text,boolean,date)'::regprocedure;
  v_source text := pg_get_functiondef(v_signature);
  v_old text; v_new text;
BEGIN
  v_old := E'  IF v_loan.down_payment<=0 THEN RAISE EXCEPTION ''INITIAL_PAYMENT_REQUIRED'' USING ERRCODE=''22023''; END IF;\n';
  v_new := E'  IF v_loan.down_payment<0 THEN RAISE EXCEPTION ''INITIAL_PAYMENT_REQUIRED'' USING ERRCODE=''22023''; END IF;\n'
    || E'  IF v_loan.down_payment=0 THEN\n'
    || E'    UPDATE public.credit_contracts SET signed_at=clock_timestamp(),signed_by=v_user_id,document_path=btrim(p_signed_document_path),\n'
    || E'        contract_evidence_attested=true,contract_evidence_attested_by=v_user_id,contract_evidence_attested_at=clock_timestamp()\n'
    || E'      WHERE tenant_id=v_loan.tenant_id AND id=v_loan.contract_id;\n'
    || E'    UPDATE public.loans SET status=''active'',delivered_at=p_delivery_date,delivered_by=v_user_id,\n'
    || E'        activated_at=clock_timestamp(),activated_by=v_user_id\n'
    || E'      WHERE tenant_id=v_loan.tenant_id AND id=p_loan_id AND status=''approved'';\n'
    || E'    IF NOT FOUND THEN RAISE EXCEPTION ''LOAN_ACTIVATION_CONFLICT'' USING ERRCODE=''40001''; END IF;\n'
    || E'    INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)\n'
    || E'      VALUES(v_loan.tenant_id,v_user_id,''loan.activated'',''loan'',p_loan_id,\n'
    || E'        jsonb_build_object(''initialPaymentId'',NULL,''initialAmount'',0,''contractDocumentPath'',btrim(p_signed_document_path),''contractEvidenceAttested'',true,''deliveryDate'',p_delivery_date));\n'
    || E'    RETURN NULL;\n'
    || E'  END IF;\n';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing initial payment guard'; END IF;
  EXECUTE replace(v_source, v_old, v_new);
END $migration$;
--> statement-breakpoint
DO $migration$
DECLARE
  v_signature regprocedure := 'app_private.activate_approved_loan_with_evidence(uuid,text,text,uuid,text,boolean,date,bytea,boolean)'::regprocedure;
  v_source text := pg_get_functiondef(v_signature);
  v_old text; v_new text;
BEGIN
  v_old := E'  PERFORM app_private.validate_payment_evidence(p_payment_method,p_evidence_image,p_signed_receipt_attested);\n';
  v_new := E'  IF NOT EXISTS (SELECT 1 FROM public.loans WHERE id=p_loan_id AND down_payment=0) THEN\n'
    || E'    PERFORM app_private.validate_payment_evidence(p_payment_method,p_evidence_image,p_signed_receipt_attested);\n  END IF;\n';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing evidence validation anchor'; END IF;
  v_source := replace(v_source, v_old, v_new);
  v_old := E'  PERFORM app_private.attach_payment_evidence(v_payment,p_evidence_image,p_signed_receipt_attested);\n';
  v_new := E'  IF v_payment IS NOT NULL THEN\n    PERFORM app_private.attach_payment_evidence(v_payment,p_evidence_image,p_signed_receipt_attested);\n  END IF;\n';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing evidence attach anchor'; END IF;
  EXECUTE replace(v_source, v_old, v_new);
END $migration$;
