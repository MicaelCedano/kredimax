-- Abono extra a capital: solo el 15 o el 30 (o el último día de febrero), junto con el pago de la cuota de esa quincena.
-- El abono baja el capital pendiente, quita el interés del tiempo que falta y recalcula las cuotas que quedan
-- (misma fecha final). Se guarda cuánto valía cada cuota antes y después para poder revertirlo.
CREATE TABLE public.loan_capital_reductions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  loan_id uuid NOT NULL,
  payment_id uuid NOT NULL,
  extra_amount numeric(14,2) NOT NULL CHECK(extra_amount>0),
  saved_interest numeric(14,2) NOT NULL CHECK(saved_interest>=0),
  remaining_before numeric(14,2) NOT NULL,
  remaining_after numeric(14,2) NOT NULL,
  adjusted jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(tenant_id,loan_id) REFERENCES public.loans(tenant_id,id),
  FOREIGN KEY(tenant_id,payment_id) REFERENCES public.payments(tenant_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX loan_capital_reductions_payment_uidx ON public.loan_capital_reductions(payment_id);
--> statement-breakpoint
CREATE INDEX loan_capital_reductions_loan_idx ON public.loan_capital_reductions(tenant_id,loan_id);
--> statement-breakpoint
ALTER TABLE public.loan_capital_reductions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.loan_capital_reductions FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT SELECT ON public.loan_capital_reductions TO authenticated;
--> statement-breakpoint
CREATE POLICY loan_capital_reductions_select ON public.loan_capital_reductions FOR SELECT TO authenticated
  USING(EXISTS(SELECT 1 FROM public.loans l WHERE l.tenant_id=loan_capital_reductions.tenant_id AND l.id=loan_capital_reductions.loan_id
    AND (app_private.has_branch_permission(l.tenant_id,l.branch_id,'payments.read')
      OR app_private.has_branch_permission(l.tenant_id,l.branch_id,'financing.read'))));
--> statement-breakpoint
-- 15 o 30 de cada mes; en febrero, el último día del mes cuenta como 30.
CREATE FUNCTION app_private.is_capital_payment_day(p_day date) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT extract(day FROM p_day) IN (15,30)
    OR (extract(month FROM p_day)=2 AND p_day=(date_trunc('month',p_day)+interval '1 month - 1 day')::date)
$$;
--> statement-breakpoint
CREATE FUNCTION app_private.record_loan_payment_with_capital(
  p_loan_id uuid,p_amount numeric,p_capital numeric,p_idempotency_key uuid,p_payment_method text,p_reference text,
  p_evidence_image bytea,p_signed_receipt_attested boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid:=(SELECT auth.uid()); v_tenant uuid; v_tz text; v_today date; v_payment uuid; v_existing uuid;
  v_rate numeric; v_ppm integer; v_gap integer; v_n integer; v_old_total numeric(14,2); v_new_target numeric(14,2);
  v_saved numeric(14,2); v_new_total numeric(14,2); v_min_new numeric(14,2); v_adjusted jsonb; v_branch uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_capital IS NULL OR p_capital<=0 OR p_capital<>round(p_capital,2) OR p_capital>999999999 OR p_amount IS NULL OR p_amount<=0 THEN
    RAISE EXCEPTION 'INVALID_CAPITAL_PAYMENT' USING ERRCODE='22023';
  END IF;
  SELECT l.tenant_id,l.interest_rate,l.branch_id,t.timezone INTO v_tenant,v_rate,v_branch,v_tz
    FROM public.loans l JOIN public.tenants t ON t.id=l.tenant_id WHERE l.id=p_loan_id FOR UPDATE OF l;
  IF NOT FOUND THEN RAISE EXCEPTION 'LOAN_NOT_FOUND' USING ERRCODE='23503'; END IF;
  IF NOT app_private.has_branch_permission(v_tenant,v_branch,'payments.record') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  -- Reintento con la misma llave: solo si es exactamente la misma solicitud (monto, abono, método, referencia, quien cobra y evidencia).
  SELECT p.id INTO v_existing FROM public.payments p WHERE p.tenant_id=v_tenant AND p.idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF NOT EXISTS(SELECT 1 FROM public.payments p JOIN public.loan_capital_reductions r ON r.payment_id=p.id
      WHERE p.id=v_existing AND p.loan_id=p_loan_id AND p.amount=p_amount+p_capital AND r.extra_amount=p_capital AND p.reversed_at IS NULL
        AND p.received_by=v_user AND p.payment_method=p_payment_method AND p.reference IS NOT DISTINCT FROM nullif(btrim(p_reference),'')
        AND (p_evidence_image IS NULL OR EXISTS(SELECT 1 FROM public.payment_evidence e WHERE e.payment_id=p.id AND e.image_sha256=encode(sha256(p_evidence_image),'hex')))) THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED' USING ERRCODE='22023';
    END IF;
    RETURN v_existing;
  END IF;
  v_today:=(now() AT TIME ZONE v_tz)::date;
  IF NOT app_private.is_capital_payment_day(v_today) THEN RAISE EXCEPTION 'CAPITAL_ONLY_ON_PAYDAY' USING ERRCODE='22023'; END IF;
  PERFORM app_private.validate_payment_evidence(p_payment_method,p_evidence_image,p_signed_receipt_attested);

  v_payment:=app_private.record_loan_payment(p_loan_id,p_amount,p_idempotency_key,p_payment_method,p_reference);
  PERFORM app_private.attach_payment_evidence(v_payment,p_evidence_image,p_signed_receipt_attested);

  -- La cuota de esta quincena (y las anteriores) deben quedar pagadas para poder abonar a capital.
  IF EXISTS(SELECT 1 FROM public.installments WHERE tenant_id=v_tenant AND loan_id=p_loan_id AND due_date<=v_today
      AND status NOT IN ('paid','waived') AND amount_paid<amount_due) THEN
    RAISE EXCEPTION 'CAPITAL_REQUIRES_CURRENT_PAID' USING ERRCODE='22023';
  END IF;
  -- Cuotas futuras sin pagos: son las que se recalculan.
  SELECT count(*),coalesce(sum(amount_due),0) INTO v_n,v_old_total FROM public.installments
    WHERE tenant_id=v_tenant AND loan_id=p_loan_id AND due_date>v_today AND status='pending' AND amount_paid=0;
  IF v_n=0 THEN RAISE EXCEPTION 'CAPITAL_NO_REMAINING_INSTALLMENTS' USING ERRCODE='22023'; END IF;
  SELECT coalesce((SELECT i2.due_date-i1.due_date FROM public.installments i1 JOIN public.installments i2
      ON i2.tenant_id=i1.tenant_id AND i2.loan_id=i1.loan_id AND i2.sequence=i1.sequence+1
    WHERE i1.tenant_id=v_tenant AND i1.loan_id=p_loan_id ORDER BY i1.sequence LIMIT 1),30) INTO v_gap;
  v_ppm:=CASE WHEN v_gap<=20 THEN 2 ELSE 1 END;
  -- Interés que se deja de cobrar: tasa simple por el tiempo que falta (cuotas restantes entre cuotas por mes).
  v_saved:=round(p_capital*v_rate/100*v_n::numeric/v_ppm/12,2);
  v_new_target:=v_old_total-p_capital-v_saved;
  IF v_new_target<=0 THEN RAISE EXCEPTION 'CAPITAL_TOO_LARGE' USING ERRCODE='22023'; END IF;

  WITH calc AS (
    SELECT id,amount_due AS before_amt,
      ceil((amount_due*v_new_target)/(v_old_total*50))*50 AS after_amt
    FROM public.installments
    WHERE tenant_id=v_tenant AND loan_id=p_loan_id AND due_date>v_today AND status='pending' AND amount_paid=0)
  SELECT sum(after_amt),min(after_amt),
    jsonb_agg(jsonb_build_object('id',id,'before',before_amt,'after',after_amt))
    INTO v_new_total,v_min_new,v_adjusted FROM calc;
  IF v_min_new<50 THEN RAISE EXCEPTION 'CAPITAL_TOO_LARGE' USING ERRCODE='22023'; END IF;
  -- El redondeo hacia arriba a RD$50 no puede dejar la deuda igual o mayor: el abono debe bajar la cuota.
  IF v_new_total>=v_old_total-p_capital THEN RAISE EXCEPTION 'CAPITAL_TOO_SMALL' USING ERRCODE='22023'; END IF;

  -- Lo que realmente se deja de cobrar, ya con el redondeo a RD$50.
  v_saved:=greatest(0,v_old_total-p_capital-v_new_total);
  UPDATE public.installments i SET amount_due=(e->>'after')::numeric
    FROM jsonb_array_elements(v_adjusted) e WHERE i.id=(e->>'id')::uuid AND i.tenant_id=v_tenant;
  INSERT INTO public.loan_capital_reductions(tenant_id,loan_id,payment_id,extra_amount,saved_interest,remaining_before,remaining_after,adjusted,created_by)
    VALUES(v_tenant,p_loan_id,v_payment,p_capital,v_saved,v_old_total,v_new_total,v_adjusted,v_user);
  -- El pago y su asiento contable incluyen el abono, para que la caja cuadre con lo recibido.
  UPDATE public.payments SET amount=amount+p_capital WHERE id=v_payment AND tenant_id=v_tenant;
  UPDATE public.ledger_entries SET amount=amount+p_capital WHERE payment_id=v_payment AND tenant_id=v_tenant AND entry_type='payment_received';
  INSERT INTO public.audit_logs(tenant_id,branch_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_tenant,v_branch,v_user,'payment.capital_reduction','payment',v_payment,
      jsonb_build_object('loanId',p_loan_id,'capital',p_capital,'savedInterest',v_saved,'remainingBefore',v_old_total,'remainingAfter',v_new_total,'installmentsAdjusted',v_n));
  RETURN v_payment;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.record_loan_payment_with_capital(uuid,numeric,numeric,uuid,text,text,bytea,boolean) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.record_loan_payment_with_capital(uuid,numeric,numeric,uuid,text,text,bytea,boolean) TO authenticated;
--> statement-breakpoint
CREATE FUNCTION public.record_loan_payment_with_capital(
  p_loan_id uuid,p_amount numeric,p_capital numeric,p_idempotency_key uuid,p_payment_method text,p_reference text,
  p_evidence_image bytea,p_signed_receipt_attested boolean
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT app_private.record_loan_payment_with_capital(p_loan_id,p_amount,p_capital,p_idempotency_key,p_payment_method,p_reference,p_evidence_image,p_signed_receipt_attested)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.record_loan_payment_with_capital(uuid,numeric,numeric,uuid,text,text,bytea,boolean) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.record_loan_payment_with_capital(uuid,numeric,numeric,uuid,text,text,bytea,boolean) TO authenticated;
--> statement-breakpoint
-- Reverso: un pago con abono a capital devuelve las cuotas a sus montos anteriores.
DO $migration$
DECLARE
  v_sig constant regprocedure := 'app_private.reverse_loan_payment(uuid,text)'::regprocedure;
  v_def text := pg_get_functiondef(v_sig);
  v_new text;
  v_old1 constant text := 'IF (SELECT coalesce(sum(amount),0) FROM public.payment_allocations WHERE payment_id=p_payment_id)+v_fee_alloc<>v_amount THEN';
  v_old2 constant text := 'FOR v_allocation IN SELECT installment_id,amount FROM public.payment_allocations';
BEGIN
  IF position(v_old1 IN v_def)=0 OR position(v_old2 IN v_def)=0 THEN RAISE EXCEPTION 'No se pudo parchar el reverso de pagos'; END IF;
  v_new:=replace(v_def,v_old1,
    'IF (SELECT coalesce(sum(amount),0) FROM public.payment_allocations WHERE payment_id=p_payment_id)+v_fee_alloc'
    ||'+coalesce((SELECT extra_amount FROM public.loan_capital_reductions WHERE payment_id=p_payment_id),0)<>v_amount THEN');
  v_new:=replace(v_new,v_old2,
    'FOR v_allocation IN SELECT (e->>''id'')::uuid AS installment_id,(e->>''before'')::numeric AS before_amt,(e->>''after'')::numeric AS after_amt'
    ||' FROM public.loan_capital_reductions r,jsonb_array_elements(r.adjusted) e WHERE r.tenant_id=v_tenant_id AND r.payment_id=p_payment_id'
    ||' LOOP UPDATE public.installments SET amount_due=v_allocation.before_amt WHERE id=v_allocation.installment_id AND tenant_id=v_tenant_id'
    ||' AND amount_due=v_allocation.after_amt AND amount_paid=0; IF NOT FOUND THEN RAISE EXCEPTION ''REVERSAL_BALANCE_CONFLICT'' USING ERRCODE=''23514''; END IF; END LOOP; '
    ||v_old2);
  EXECUTE v_new;
END
$migration$;
--> statement-breakpoint
-- Ganancias del inicio: el abono a capital no es ganancia, y el total del contrato incluye lo abonado a capital.
DO $migration$
DECLARE
  v_sig constant regprocedure := 'public.tenant_dashboard_extras(uuid)'::regprocedure;
  v_def text := pg_get_functiondef(v_sig);
  v_new text;
  v_a constant text := 'CASE WHEN sum(i.amount_due)>0 THEN greatest(0,(sum(i.amount_due)-l.principal)/sum(i.amount_due)) ELSE 0 END AS r';
  v_b constant text := 'FROM public.loans l JOIN public.installments i ON i.tenant_id=l.tenant_id AND i.loan_id=l.id';
  v_c constant text := 'GROUP BY l.id,l.customer_id,l.principal,l.status';
BEGIN
  IF position(v_a IN v_def)=0 OR position(v_b IN v_def)=0 OR position(v_c IN v_def)=0 THEN RAISE EXCEPTION 'No se pudo parchar las ganancias'; END IF;
  v_new:=replace(v_def,v_a,'CASE WHEN sum(i.amount_due)+cap.e>0 THEN greatest(0,(sum(i.amount_due)+cap.e-l.principal)/(sum(i.amount_due)+cap.e)) ELSE 0 END AS r');
  v_new:=replace(v_new,v_b,v_b||' LEFT JOIN LATERAL (SELECT coalesce(sum(r2.extra_amount),0) AS e FROM public.loan_capital_reductions r2 JOIN public.payments p2 ON p2.tenant_id=r2.tenant_id AND p2.id=r2.payment_id WHERE r2.tenant_id=l.tenant_id AND r2.loan_id=l.id AND p2.reversed_at IS NULL) cap ON true');
  v_new:=replace(v_new,v_c,v_c||',cap.e');
  EXECUTE v_new;
END
$migration$;
