-- Un solo cuadre por persona y día: iniciales y cuotas juntas. Guardarlo ya no cierra la caja; si después
-- entra otro cobro o reverso ese día (por ejemplo, con una prórroga), se actualiza ese mismo cuadre.
-- Cuándo se puede cobrar lo decide el horario (0131), no el cuadre.

-- Los cierres separados que ya existan se suman en uno; los originales quedan completos en auditoría.
INSERT INTO public.audit_logs(tenant_id,branch_id,actor_id,action,entity_type,entity_id,metadata)
  SELECT c.tenant_id,c.branch_id,c.closed_by,'cash.closing_unified','cash_closing',c.id,jsonb_build_object('original',to_jsonb(c)) FROM public.cash_closings c;
--> statement-breakpoint
CREATE TEMP TABLE unified_closings ON COMMIT DROP AS
  SELECT (array_agg(id ORDER BY closed_at,id))[1] AS id,sum(expected_cash) AS ec,sum(expected_transfer) AS et,sum(expected_other) AS eo,
    sum(declared_cash) AS dc,sum(declared_transfer) AS dt,sum(declared_other) AS dother,left(string_agg(notes,' · ' ORDER BY closed_at,id),1000) AS notes,
    max(closed_at) AS closed_at,(array_agg(closed_by ORDER BY closed_at DESC,id DESC))[1] AS closed_by
  FROM public.cash_closings GROUP BY tenant_id,branch_id,seller_id,business_date;
--> statement-breakpoint
DELETE FROM public.cash_closings WHERE id NOT IN (SELECT id FROM unified_closings);
--> statement-breakpoint
UPDATE public.cash_closings c SET expected_cash=u.ec,expected_transfer=u.et,expected_other=u.eo,declared_cash=u.dc,declared_transfer=u.dt,
  declared_other=u.dother,notes=u.notes,closed_at=u.closed_at,closed_by=u.closed_by FROM unified_closings u WHERE u.id=c.id;
--> statement-breakpoint
DROP FUNCTION public.close_cash_day(uuid,uuid,uuid,date,text,numeric,numeric,numeric,text);
--> statement-breakpoint
DROP FUNCTION app_private.close_cash_day(uuid,uuid,uuid,date,text,numeric,numeric,numeric,text);
--> statement-breakpoint
DROP FUNCTION app_private.cash_day_rows(uuid,date);
--> statement-breakpoint
-- Quitar la columna también quita su índice único y su restricción.
ALTER TABLE public.cash_closings DROP COLUMN payment_type;
--> statement-breakpoint
CREATE UNIQUE INDEX cash_closings_drawer_uidx ON public.cash_closings(tenant_id,branch_id,seller_id,business_date);
--> statement-breakpoint
-- Ya no rechaza cobros después del cuadre; sigue fijando el día real de cada movimiento. Cobro y cuadre usan el
-- mismo candado, así que un cobro simultáneo queda completo antes o después, nunca a medias.
CREATE OR REPLACE FUNCTION app_private.guard_closed_cash() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.payment_id IS NULL OR NEW.entry_type NOT IN ('payment_received','payment_reversal') THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('cash:'||NEW.tenant_id::text,0));
 -- A receipt belongs to its actual received date; a compensating reversal belongs to today's drawer.
 IF NEW.entry_type='payment_received' THEN
  SELECT received_at INTO NEW.created_at FROM public.payments WHERE tenant_id=NEW.tenant_id AND id=NEW.payment_id;
 ELSIF auth.uid() IS NOT NULL THEN NEW.created_at:=clock_timestamp(); END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
-- Definer is needed for names from Auth and to include sellers with zero collections.
-- Scope is verified explicitly for every returned branch and drawer.
CREATE FUNCTION app_private.cash_day_rows(p_tenant uuid,p_day date)
RETURNS TABLE(seller_id uuid,seller_name text,branch_id uuid,branch_name text,
 cash numeric,transfer numeric,other numeric,down_payments numeric,installments numeric,movements bigint,closing jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH movements AS (
  SELECT p.received_by AS seller_id,l.branch_id,sum(e.amount) FILTER(WHERE p.payment_method='cash') AS cash,
   sum(e.amount) FILTER(WHERE p.payment_method='bank_transfer') AS transfer,
   sum(e.amount) FILTER(WHERE p.payment_method NOT IN ('cash','bank_transfer')) AS other,
   sum(e.amount) FILTER(WHERE p.payment_type='down_payment') AS down_payments,
   sum(e.amount) FILTER(WHERE p.payment_type<>'down_payment') AS installments,count(*) AS movements
  FROM public.ledger_entries e JOIN public.payments p ON p.tenant_id=e.tenant_id AND p.id=e.payment_id
  JOIN public.loans l ON l.tenant_id=p.tenant_id AND l.id=p.loan_id JOIN public.tenants t ON t.id=p.tenant_id
  WHERE e.tenant_id=p_tenant AND e.entry_type IN ('payment_received','payment_reversal')
   AND e.created_at >= (p_day::timestamp AT TIME ZONE t.timezone)
   AND e.created_at < ((p_day+1)::timestamp AT TIME ZONE t.timezone)
  GROUP BY p.received_by,l.branch_id
 ), drawers AS (
  SELECT m.user_id AS seller_id,m.branch_id FROM public.tenant_memberships m
   WHERE m.tenant_id=p_tenant AND m.status='active' AND m.role IN ('sales','cashier','collections') AND m.branch_id IS NOT NULL
  UNION SELECT seller_id,branch_id FROM movements
  UNION SELECT seller_id,branch_id FROM public.cash_closings WHERE tenant_id=p_tenant AND business_date=p_day
 )
 SELECT d.seller_id,coalesce(nullif(u.raw_user_meta_data->>'full_name',''),u.email,'Usuario')::text AS seller_name,
  d.branch_id,b.name::text,coalesce(v.cash,0),coalesce(v.transfer,0),coalesce(v.other,0),coalesce(v.down_payments,0),coalesce(v.installments,0),coalesce(v.movements,0),
  CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('id',c.id,'cash',c.declared_cash::text,'transfer',c.declared_transfer::text,
   'other',c.declared_other::text,'expectedCash',c.expected_cash::text,'expectedTransfer',c.expected_transfer::text,'expectedOther',c.expected_other::text,
   'notes',c.notes,'closedAt',c.closed_at,'closedBy',c.closed_by,
   'difference',((c.declared_cash-c.expected_cash)+(c.declared_transfer-c.expected_transfer)+(c.declared_other-c.expected_other))::text) END
 FROM drawers d LEFT JOIN movements v ON v.seller_id=d.seller_id AND v.branch_id IS NOT DISTINCT FROM d.branch_id
 LEFT JOIN auth.users u ON u.id=d.seller_id LEFT JOIN public.branches b ON b.tenant_id=p_tenant AND b.id=d.branch_id
 LEFT JOIN public.cash_closings c ON c.tenant_id=p_tenant AND c.branch_id=d.branch_id AND c.seller_id=d.seller_id AND c.business_date=p_day
 WHERE auth.uid() IS NOT NULL AND app_private.has_branch_permission(p_tenant,d.branch_id,'cash.read')
 AND (d.seller_id=auth.uid() OR app_private.has_branch_permission(p_tenant,d.branch_id,'cash.manage'))
 ORDER BY seller_name,d.seller_id,d.branch_id
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.cash_day_rows(uuid,date) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.cash_day_rows(uuid,date) TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.cash_day_report(p_tenant_id uuid,p_day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT app_private.has_tenant_permission(p_tenant_id,'cash.read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL THEN RAISE EXCEPTION 'INVALID_DAY' USING ERRCODE='22023'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('sellerId',r.seller_id,'sellerName',r.seller_name,'branchId',r.branch_id,'branchName',r.branch_name,
  'cash',r.cash::text,'transfer',r.transfer::text,'other',r.other::text,'downPayments',r.down_payments::text,'installments',r.installments::text,
  'movements',r.movements,'closing',r.closing)), '[]'::jsonb)
  FROM app_private.cash_day_rows(p_tenant_id,p_day) r);
END $$;
--> statement-breakpoint
-- Guarda el cuadre del día o, si hubo movimientos después, actualiza el mismo. Sin movimientos nuevos es definitivo.
CREATE FUNCTION app_private.close_cash_day(p_tenant uuid,p_branch uuid,p_seller uuid,p_day date,
 p_cash numeric,p_transfer numeric,p_other numeric,p_notes text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_row record; v_id uuid; v_today date; v_existing public.cash_closings%ROWTYPE; v_notes text:=nullif(btrim(p_notes),'');
BEGIN
 IF auth.uid() IS NULL OR NOT app_private.has_branch_permission(p_tenant,p_branch,'cash.close')
  OR (p_seller IS DISTINCT FROM auth.uid() AND NOT app_private.has_branch_permission(p_tenant,p_branch,'cash.manage')) THEN
  RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
 END IF;
 SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO v_today FROM public.tenants WHERE id=p_tenant;
 IF p_day IS NULL OR p_day>v_today
  OR p_cash IS NULL OR p_transfer IS NULL OR p_other IS NULL
  OR p_cash::text IN ('NaN','Infinity','-Infinity') OR p_transfer::text IN ('NaN','Infinity','-Infinity') OR p_other::text IN ('NaN','Infinity','-Infinity')
  OR abs(p_cash)>999999999999.99 OR abs(p_transfer)>999999999999.99 OR abs(p_other)>999999999999.99
  OR p_cash<>round(p_cash,2) OR p_transfer<>round(p_transfer,2) OR p_other<>round(p_other,2)
  OR length(coalesce(p_notes,''))>1000 THEN RAISE EXCEPTION 'INVALID_CLOSING' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('cash:'||p_tenant::text,0));
 SELECT * INTO v_row FROM app_private.cash_day_rows(p_tenant,p_day) r WHERE r.seller_id=p_seller AND r.branch_id=p_branch;
 IF NOT FOUND THEN RAISE EXCEPTION 'DRAWER_NOT_FOUND' USING ERRCODE='22023'; END IF;
 SELECT * INTO v_existing FROM public.cash_closings WHERE tenant_id=p_tenant AND branch_id=p_branch AND seller_id=p_seller AND business_date=p_day;
 IF FOUND AND (v_existing.expected_cash,v_existing.expected_transfer,v_existing.expected_other)=(v_row.cash,v_row.transfer,v_row.other) THEN
  IF v_existing.declared_cash=p_cash AND v_existing.declared_transfer=p_transfer AND v_existing.declared_other=p_other
   AND v_existing.notes IS NOT DISTINCT FROM v_notes THEN RETURN v_existing.id; END IF;
  RAISE EXCEPTION 'CASH_ALREADY_CLOSED' USING ERRCODE='23514';
 END IF;
 IF (p_cash<>v_row.cash OR p_transfer<>v_row.transfer OR p_other<>v_row.other) AND length(coalesce(v_notes,''))<5 THEN
  RAISE EXCEPTION 'CLOSING_DIFFERENCE_REASON_REQUIRED' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.cash_closings AS c(tenant_id,branch_id,seller_id,business_date,expected_cash,expected_transfer,expected_other,
  declared_cash,declared_transfer,declared_other,notes,closed_by)
 VALUES(p_tenant,p_branch,p_seller,p_day,v_row.cash,v_row.transfer,v_row.other,p_cash,p_transfer,p_other,v_notes,auth.uid())
 ON CONFLICT(tenant_id,branch_id,seller_id,business_date) DO UPDATE SET expected_cash=EXCLUDED.expected_cash,expected_transfer=EXCLUDED.expected_transfer,
  expected_other=EXCLUDED.expected_other,declared_cash=EXCLUDED.declared_cash,declared_transfer=EXCLUDED.declared_transfer,declared_other=EXCLUDED.declared_other,
  notes=EXCLUDED.notes,closed_by=EXCLUDED.closed_by,closed_at=clock_timestamp()
 RETURNING c.id INTO v_id;
 INSERT INTO public.audit_logs(tenant_id,branch_id,actor_id,action,entity_type,entity_id,metadata)
 VALUES(p_tenant,p_branch,auth.uid(),CASE WHEN v_existing.id IS NULL THEN 'cash.closed' ELSE 'cash.closing_updated' END,'cash_closing',v_id,
  jsonb_build_object('sellerId',p_seller,'day',p_day,'expectedCash',v_row.cash,'expectedTransfer',v_row.transfer,'expectedOther',v_row.other,
   'declaredCash',p_cash,'declaredTransfer',p_transfer,'declaredOther',p_other,'notes',v_notes,'before',CASE WHEN v_existing.id IS NULL THEN NULL ELSE to_jsonb(v_existing) END));
 RETURN v_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.close_cash_day(uuid,uuid,uuid,date,numeric,numeric,numeric,text) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.close_cash_day(uuid,uuid,uuid,date,numeric,numeric,numeric,text) TO authenticated;
--> statement-breakpoint
CREATE FUNCTION public.close_cash_day(p_tenant_id uuid,p_branch_id uuid,p_seller_id uuid,p_day date,
 p_cash numeric,p_transfer numeric,p_other numeric,p_notes text) RETURNS uuid
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT app_private.close_cash_day(p_tenant_id,p_branch_id,p_seller_id,p_day,p_cash,p_transfer,p_other,p_notes)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.close_cash_day(uuid,uuid,uuid,date,numeric,numeric,numeric,text) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.close_cash_day(uuid,uuid,uuid,date,numeric,numeric,numeric,text) TO authenticated;
--> statement-breakpoint
-- p_type NULL = todos los movimientos del día; cada fila dice si es inicial o cuota.
DO $migration$
DECLARE v_source text; v_change text[];
BEGIN
 v_source:=pg_get_functiondef('app_private.cash_day_movements(uuid,uuid,uuid,date,text,integer)'::regprocedure);
 FOREACH v_change SLICE 1 IN ARRAY ARRAY[
  ['OR p_type IS NULL OR p_type NOT IN','OR p_type NOT IN'],
  ['AND p.payment_type=p_type','AND (p_type IS NULL OR p.payment_type=p_type)'],
  ['p.payment_method,p.reference,','p.payment_method,p.payment_type,p.reference,'],
  ['''method'',payment_method,','''method'',payment_method,''type'',payment_type,']] LOOP
  IF position(v_change[1] IN v_source)=0 THEN RAISE EXCEPTION 'Unexpected cash movements function: %',v_change[1]; END IF;
  v_source:=replace(v_source,v_change[1],v_change[2]);
 END LOOP;
 EXECUTE v_source;
END $migration$;
