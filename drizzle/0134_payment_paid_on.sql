-- «Fecha en que pagó»: el cliente pagó un día y el pago se apunta después.
--  * payments.paid_on es el día en que el cliente pagó. Solo se guarda cuando es anterior al registro;
--    NULL = pagó el mismo día en que se registró (todos los pagos existentes quedan igual).
--  * La mora, el historial de puntualidad, los niveles y las promesas usan ese día.
--  * La caja, el número de recibo, el libro contable y los reportes siguen usando received_at, que
--    siempre es el momento real del registro: un cuadre ya guardado nunca cambia.
--  * Solo administradores, hasta 7 días atrás, nunca antes del préstamo ni de su último pago, y queda en auditoría.
--    Para cambiar el límite: app_private.payment_backdate_max_days() y PAYMENT_BACKDATE_MAX_DAYS en src/modules/payments/paid-on.ts.
--  * No se combina con «Saldar deuda completa» ni con el abono a capital: esos siguen siendo del día.
-- late_fee_days_removed: días de mora diaria que quitó esa fecha, para devolverlos si el pago se revierte.
ALTER TABLE public.payments ADD COLUMN paid_on date,ADD COLUMN late_fee_days_removed integer;
--> statement-breakpoint
-- Un cargo que solo nació por el registro tardío puede quedar en cero sin perder los recibos revertidos que lo usaron.
ALTER TABLE public.late_fees DROP CONSTRAINT late_fees_amount_check, ADD CONSTRAINT late_fees_amount_check CHECK(amount>=0);
--> statement-breakpoint
INSERT INTO public.permissions(key,description) VALUES('payments.backdate','Registrar un pago con la fecha anterior en que pagó el cliente');
--> statement-breakpoint
INSERT INTO public.role_permissions(role_id,permission_id)
  SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p WHERE r.key='tenant_admin' AND p.key='payments.backdate'
  ON CONFLICT DO NOTHING;
--> statement-breakpoint
CREATE FUNCTION app_private.payment_backdate_max_days() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT 7 $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.payment_backdate_max_days() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
-- Devuelve la mora del préstamo a como estaba el día p_day. Supone que no hay pagos vigentes posteriores a ese día
-- (lo exige record_loan_payment), así que la cuota más antigua sin pagar es la misma que entonces.
-- Nunca baja de lo ya pagado o perdonado: un perdón posterior se respeta. Retrocede también el cursor
-- (accrued_through), por eso lo que siga atrasado después del pago vuelve a acumular sus días.
CREATE FUNCTION app_private.rewind_late_fees(p_tenant_id uuid,p_loan_id uuid,p_day date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE f public.late_fees%ROWTYPE; v_due date; v_daily numeric(14,2); v_days integer; v_through date;
BEGIN
  SELECT * INTO f FROM public.late_fees WHERE tenant_id=p_tenant_id AND loan_id=p_loan_id AND days_late IS NOT NULL FOR UPDATE;
  IF FOUND THEN
    SELECT min(due_date) INTO v_due FROM public.installments
      WHERE tenant_id=p_tenant_id AND loan_id=p_loan_id AND status NOT IN ('paid','waived') AND amount_paid<amount_due;
    v_through:=coalesce(f.accrued_through,f.assessed_on);
    v_daily:=round(f.base_amount*f.percent/100,2);
    v_days:=f.days_late-greatest(0,v_through-greatest(p_day,v_due+f.grace_days));
    IF v_daily>0 THEN v_days:=greatest(0,v_days,ceil((f.amount_paid+f.waived_amount)/v_daily)::integer); END IF;
    IF v_days<f.days_late THEN
      IF v_days=0 AND NOT EXISTS(SELECT 1 FROM public.payment_late_fee_allocations WHERE tenant_id=p_tenant_id AND late_fee_id=f.id) THEN
        DELETE FROM public.late_fees WHERE id=f.id;
      ELSE
        v_through:=v_through-(f.days_late-v_days);
        UPDATE public.late_fees SET days_late=v_days,amount=v_days*v_daily,accrued_through=v_through,assessed_on=v_through,
          status=CASE WHEN amount_paid+waived_amount>=v_days*v_daily THEN (CASE WHEN waived_amount>0 THEN 'waived' ELSE 'paid' END) ELSE 'open' END
          WHERE id=f.id;
      END IF;
    END IF;
  END IF;
  -- Modelo de cargo único: se quitan los cargos intactos de cuotas que ese día seguían en su período de gracia.
  -- Los que guardan el recibo de un pago revertido no se pueden borrar: quedan en cero.
  IF EXISTS(SELECT 1 FROM public.financing_settings WHERE tenant_id=p_tenant_id AND late_fee_model='single_per_installment') THEN
    DELETE FROM public.late_fees x USING public.installments i
      WHERE x.tenant_id=p_tenant_id AND x.loan_id=p_loan_id AND x.days_late IS NULL AND x.amount_paid=0 AND x.waived_amount=0
        AND i.tenant_id=x.tenant_id AND i.id=x.installment_id AND i.due_date+x.grace_days>=p_day
        AND NOT EXISTS(SELECT 1 FROM public.payment_late_fee_allocations a WHERE a.tenant_id=x.tenant_id AND a.late_fee_id=x.id);
    UPDATE public.late_fees x SET amount=0,status='paid' FROM public.installments i
      WHERE x.tenant_id=p_tenant_id AND x.loan_id=p_loan_id AND x.days_late IS NULL AND x.amount_paid=0 AND x.waived_amount=0
        AND i.tenant_id=x.tenant_id AND i.id=x.installment_id AND i.due_date+x.grace_days>=p_day;
  END IF;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.rewind_late_fees(uuid,uuid,date) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
-- Un cargo único dejado en cero vuelve si su cuota sigue (o queda otra vez) sin pagar: la evaluación normal no
-- lo recrea porque la cuota ya tiene su fila.
CREATE FUNCTION app_private.restore_single_late_fees(p_tenant_id uuid,p_loan_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  UPDATE public.late_fees x SET base_amount=i.amount_due-i.amount_paid,amount=round((i.amount_due-i.amount_paid)*x.percent/100,2),status='open'
    FROM public.installments i
    WHERE x.tenant_id=p_tenant_id AND x.loan_id=p_loan_id AND x.days_late IS NULL AND x.amount=0
      AND i.tenant_id=x.tenant_id AND i.id=x.installment_id AND i.status NOT IN ('paid','waived') AND i.amount_paid<i.amount_due
      AND i.due_date+x.grace_days<(now() AT TIME ZONE 'America/Santo_Domingo')::date
      AND round((i.amount_due-i.amount_paid)*x.percent/100,2)>0
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.restore_single_late_fees(uuid,uuid) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
-- Revertir un pago con fecha anterior devuelve la mora que esa fecha quitó. Si el cargo diario se borró por quedar
-- en cero no hay nada que sumar: la próxima evaluación lo crea completo.
CREATE FUNCTION app_private.restore_backdated_late_fees() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.late_fees SET days_late=days_late+NEW.late_fee_days_removed,
      amount=(days_late+NEW.late_fee_days_removed)*round(base_amount*percent/100,2),
      status=CASE WHEN amount_paid+waived_amount>=(days_late+NEW.late_fee_days_removed)*round(base_amount*percent/100,2)
        THEN (CASE WHEN waived_amount>0 THEN 'waived' ELSE 'paid' END) ELSE 'open' END
    WHERE tenant_id=NEW.tenant_id AND loan_id=NEW.loan_id AND days_late IS NOT NULL AND NEW.late_fee_days_removed>0;
  PERFORM app_private.restore_single_late_fees(NEW.tenant_id,NEW.loan_id);
  RETURN NULL;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.restore_backdated_late_fees() FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE TRIGGER payments_restore_late_fees AFTER UPDATE ON public.payments
  FOR EACH ROW WHEN (OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL AND NEW.paid_on IS NOT NULL)
  EXECUTE FUNCTION app_private.restore_backdated_late_fees();
--> statement-breakpoint
-- Cambia la firma: se reemplazan en vez de sobrecargarlas. Las llamadas sin p_paid_on siguen funcionando igual.
DROP FUNCTION app_private.record_loan_payment(uuid,numeric,uuid,text,text);
--> statement-breakpoint
CREATE FUNCTION app_private.record_loan_payment(
  p_loan_id uuid,p_amount numeric,p_idempotency_key uuid,
  p_payment_method text DEFAULT 'unspecified',p_reference text DEFAULT NULL,p_paid_on date DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user_id uuid:=(SELECT auth.uid()); v_tenant_id uuid; v_status public.financing_status; v_branch_id uuid; v_started date;
        v_payment_id uuid; v_account_id uuid; v_remaining numeric(14,2); v_outstanding numeric(14,2);
        v_due record; v_fee record; v_apply numeric(14,2); v_new_paid numeric(14,2); v_reference text;
        v_fee_total numeric(14,2):=0; v_today date:=(now() AT TIME ZONE 'America/Santo_Domingo')::date;
        v_paid_on date; v_fees_before numeric(14,2); v_fees_after numeric(14,2); v_days_before integer; v_days_removed integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_loan_id IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2)
      OR p_amount>999999999 OR p_idempotency_key IS NULL
      OR p_payment_method IS NULL OR p_payment_method NOT IN ('unspecified','cash','bank_transfer','card','other')
      OR (p_reference IS NOT NULL AND length(p_reference)>120) THEN
    RAISE EXCEPTION 'INVALID_PAYMENT' USING ERRCODE='22023';
  END IF;
  v_reference:=nullif(btrim(p_reference),'');
  SELECT tenant_id,status,branch_id,coalesce(delivered_at,(coalesce(activated_at,created_at) AT TIME ZONE 'America/Santo_Domingo')::date)
    INTO v_tenant_id,v_status,v_branch_id,v_started FROM public.loans WHERE id=p_loan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LOAN_NOT_FOUND' USING ERRCODE='23503'; END IF;
  IF NOT app_private.has_branch_permission(v_tenant_id,v_branch_id,'payments.record') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  SELECT id INTO v_payment_id FROM public.payments WHERE tenant_id=v_tenant_id AND idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF NOT EXISTS(SELECT 1 FROM public.payments WHERE id=v_payment_id AND loan_id=p_loan_id AND amount=p_amount
      AND received_by=v_user_id AND payment_method=p_payment_method AND reference IS NOT DISTINCT FROM v_reference
      AND coalesce(p_paid_on,(received_at AT TIME ZONE 'America/Santo_Domingo')::date)=coalesce(paid_on,(received_at AT TIME ZONE 'America/Santo_Domingo')::date)
      AND payment_type='installment' AND reversed_at IS NULL) THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED' USING ERRCODE='22023';
    END IF;
    RETURN v_payment_id;
  END IF;
  IF v_status<>'active' THEN RAISE EXCEPTION 'LOAN_NOT_ACTIVE' USING ERRCODE='22023'; END IF;
  IF p_paid_on IS NOT NULL AND p_paid_on<>v_today THEN
    IF NOT app_private.has_branch_permission(v_tenant_id,v_branch_id,'payments.backdate') THEN
      RAISE EXCEPTION 'PAID_ON_FORBIDDEN' USING ERRCODE='42501';
    END IF;
    IF p_paid_on>v_today THEN RAISE EXCEPTION 'PAID_ON_FUTURE' USING ERRCODE='22023'; END IF;
    IF p_paid_on<v_today-app_private.payment_backdate_max_days() THEN RAISE EXCEPTION 'PAID_ON_TOO_OLD' USING ERRCODE='22023'; END IF;
    IF p_paid_on<v_started THEN RAISE EXCEPTION 'PAID_ON_BEFORE_LOAN' USING ERRCODE='22023'; END IF;
    IF EXISTS(SELECT 1 FROM public.payments WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id AND reversed_at IS NULL
        AND coalesce(paid_on,(received_at AT TIME ZONE 'America/Santo_Domingo')::date)>p_paid_on) THEN
      RAISE EXCEPTION 'PAID_ON_BEFORE_LAST_PAYMENT' USING ERRCODE='22023';
    END IF;
    v_paid_on:=p_paid_on;
  END IF;
  PERFORM app_private.assess_late_fees(v_tenant_id,p_loan_id);
  IF v_paid_on IS NOT NULL THEN
    SELECT coalesce(sum(amount),0),coalesce(sum(days_late),0) INTO v_fees_before,v_days_before FROM public.late_fees WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id;
    PERFORM app_private.rewind_late_fees(v_tenant_id,p_loan_id,v_paid_on);
  END IF;
  SELECT coalesce(sum(amount_due-amount_paid),0) INTO v_outstanding FROM public.installments
    WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id AND status NOT IN ('paid','waived');
  SELECT v_outstanding+coalesce(sum(amount-amount_paid-waived_amount),0) INTO v_outstanding FROM public.late_fees
    WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id AND status='open';
  IF p_amount>v_outstanding THEN RAISE EXCEPTION 'PAYMENT_EXCEEDS_BALANCE' USING ERRCODE='22023'; END IF;
  IF v_outstanding<=0 THEN RAISE EXCEPTION 'NO_BALANCE_DUE' USING ERRCODE='22023'; END IF;

  INSERT INTO public.payments(tenant_id,loan_id,idempotency_key,amount,received_by,payment_method,reference,payment_type,paid_on)
    VALUES(v_tenant_id,p_loan_id,p_idempotency_key,p_amount,v_user_id,p_payment_method,v_reference,'installment',v_paid_on)
    ON CONFLICT(tenant_id,idempotency_key) DO NOTHING RETURNING id INTO v_payment_id;
  -- El préstamo está bloqueado: la misma llave solo puede chocar con un pago de otro préstamo.
  IF v_payment_id IS NULL THEN RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED' USING ERRCODE='22023'; END IF;

  INSERT INTO public.ledger_accounts(tenant_id,code,name,currency) VALUES(v_tenant_id,'CASH_RECEIPTS','Cobros recibidos','DOP')
    ON CONFLICT(tenant_id,code) DO NOTHING;
  SELECT id INTO v_account_id FROM public.ledger_accounts WHERE tenant_id=v_tenant_id AND code='CASH_RECEIPTS';
  v_remaining:=p_amount;
  FOR v_fee IN SELECT f.id,f.amount,f.amount_paid,f.waived_amount FROM public.late_fees f
    JOIN public.installments i ON i.tenant_id=f.tenant_id AND i.id=f.installment_id
    WHERE f.tenant_id=v_tenant_id AND f.loan_id=p_loan_id AND f.status='open'
    ORDER BY i.due_date,i.sequence FOR UPDATE OF f
  LOOP
    EXIT WHEN v_remaining<=0;
    v_apply:=least(v_remaining,v_fee.amount-v_fee.amount_paid-v_fee.waived_amount);
    INSERT INTO public.payment_late_fee_allocations(tenant_id,payment_id,late_fee_id,loan_id,amount)
      VALUES(v_tenant_id,v_payment_id,v_fee.id,p_loan_id,v_apply);
    UPDATE public.late_fees SET amount_paid=amount_paid+v_apply,
      status=CASE WHEN amount_paid+v_apply+waived_amount>=amount THEN 'paid' ELSE 'open' END WHERE id=v_fee.id;
    v_remaining:=v_remaining-v_apply; v_fee_total:=v_fee_total+v_apply;
  END LOOP;
  FOR v_due IN SELECT id,amount_due,amount_paid,due_date FROM public.installments
    WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id AND status NOT IN ('paid','waived') AND amount_paid<amount_due
    ORDER BY due_date,sequence FOR UPDATE
  LOOP
    EXIT WHEN v_remaining<=0;
    v_apply:=least(v_remaining,v_due.amount_due-v_due.amount_paid);
    v_new_paid:=v_due.amount_paid+v_apply;
    INSERT INTO public.payment_allocations(tenant_id,payment_id,installment_id,loan_id,amount)
      VALUES(v_tenant_id,v_payment_id,v_due.id,p_loan_id,v_apply);
    UPDATE public.installments SET amount_paid=v_new_paid,
      status=CASE WHEN v_new_paid>=v_due.amount_due THEN 'paid'::public.installment_status
        WHEN v_due.due_date<v_today THEN 'overdue'::public.installment_status
        ELSE 'partial'::public.installment_status END
      WHERE id=v_due.id AND tenant_id=v_tenant_id;
    v_remaining:=v_remaining-v_apply;
  END LOOP;
  IF v_remaining<>0 THEN RAISE EXCEPTION 'PAYMENT_ALLOCATION_FAILED' USING ERRCODE='23514'; END IF;
  INSERT INTO public.ledger_entries(tenant_id,account_id,payment_id,amount,entry_type,description,created_by)
    VALUES(v_tenant_id,v_account_id,v_payment_id,p_amount,'payment_received','Pago recibido y aplicado a mora y cuotas',v_user_id);
  IF v_paid_on IS NOT NULL THEN
    -- Lo que siga atrasado después de este pago acumula normalmente desde la fecha en que pagó hasta hoy.
    PERFORM app_private.restore_single_late_fees(v_tenant_id,p_loan_id);
    PERFORM app_private.assess_late_fees(v_tenant_id,p_loan_id);
    -- El cursor queda siempre en hoy: así un reverso suma exactamente los días quitados, sin contarlos dos veces.
    UPDATE public.late_fees SET accrued_through=v_today WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id AND days_late IS NOT NULL AND accrued_through<v_today;
    SELECT coalesce(sum(amount),0),v_days_before-coalesce(sum(days_late),0) INTO v_fees_after,v_days_removed FROM public.late_fees WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id;
    UPDATE public.payments SET late_fee_days_removed=v_days_removed WHERE id=v_payment_id;
    -- Quitar mora con una fecha anterior pide la misma llave que perdonarla.
    IF v_fees_after<v_fees_before THEN PERFORM app_private.require_security_key(v_tenant_id,'late_fees.waive'); END IF;
  END IF;
  UPDATE public.loans SET status='paid_off' WHERE id=p_loan_id AND tenant_id=v_tenant_id
    AND NOT EXISTS(SELECT 1 FROM public.installments WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id
      AND status<>'waived' AND amount_paid<amount_due)
    AND NOT EXISTS(SELECT 1 FROM public.late_fees WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id AND status='open');
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_tenant_id,v_user_id,'payment.recorded','payment',v_payment_id,
      jsonb_build_object('loanId',p_loan_id,'amount',p_amount,'currency','DOP','method',p_payment_method,'reference',v_reference,'paymentType','installment','lateFeeApplied',v_fee_total));
  IF v_paid_on IS NOT NULL THEN
    INSERT INTO public.audit_logs(tenant_id,branch_id,actor_id,action,entity_type,entity_id,metadata)
      VALUES(v_tenant_id,v_branch_id,v_user_id,'payment.backdated','payment',v_payment_id,
        jsonb_build_object('loanId',p_loan_id,'paidOn',v_paid_on,'recordedOn',v_today,'daysBack',v_today-v_paid_on,'lateFeeRemoved',v_fees_before-v_fees_after));
  END IF;
  RETURN v_payment_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.record_loan_payment(uuid,numeric,uuid,text,text,date) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
DROP FUNCTION public.record_loan_payment_with_evidence(uuid,numeric,uuid,text,text,bytea,boolean);
--> statement-breakpoint
DROP FUNCTION app_private.record_loan_payment_with_evidence(uuid,numeric,uuid,text,text,bytea,boolean);
--> statement-breakpoint
CREATE FUNCTION app_private.record_loan_payment_with_evidence(
  p_loan_id uuid,p_amount numeric,p_idempotency_key uuid,p_payment_method text,p_reference text,p_evidence_image bytea,p_signed_receipt_attested boolean,
  p_paid_on date DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_payment uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  PERFORM app_private.validate_payment_evidence(p_payment_method,p_evidence_image,p_signed_receipt_attested);
  v_payment:=app_private.record_loan_payment(p_loan_id,p_amount,p_idempotency_key,p_payment_method,p_reference,p_paid_on);
  PERFORM app_private.attach_payment_evidence(v_payment,p_evidence_image,p_signed_receipt_attested);
  RETURN v_payment;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.record_loan_payment_with_evidence(uuid,numeric,uuid,text,text,bytea,boolean,date) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.record_loan_payment_with_evidence(uuid,numeric,uuid,text,text,bytea,boolean,date) TO authenticated;
--> statement-breakpoint
CREATE FUNCTION public.record_loan_payment_with_evidence(
  p_loan_id uuid,p_amount numeric,p_idempotency_key uuid,p_payment_method text,p_reference text,p_evidence_image bytea,p_signed_receipt_attested boolean,
  p_paid_on date DEFAULT NULL
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT app_private.record_loan_payment_with_evidence(p_loan_id,p_amount,p_idempotency_key,p_payment_method,p_reference,p_evidence_image,p_signed_receipt_attested,p_paid_on)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.record_loan_payment_with_evidence(uuid,numeric,uuid,text,text,bytea,boolean,date) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.record_loan_payment_with_evidence(uuid,numeric,uuid,text,text,bytea,boolean,date) TO authenticated;
--> statement-breakpoint
-- Puntualidad del cliente y estadísticas de niveles: cuenta el día en que pagó, no el del registro.
DO $migration$
DECLARE v_function text; v_source text;
  v_old constant text:='max((p.received_at AT TIME ZONE ''America/Santo_Domingo'')::date)';
BEGIN
  FOREACH v_function IN ARRAY ARRAY['app_private.customer_level_metrics(uuid,uuid)','public.tenant_level_stats(uuid)'] LOOP
    v_source:=pg_get_functiondef(v_function::regprocedure);
    IF position(v_old IN v_source)=0 THEN RAISE EXCEPTION 'No se pudo parchar %',v_function; END IF;
    EXECUTE replace(v_source,v_old,'max(coalesce(p.paid_on,(p.received_at AT TIME ZONE ''America/Santo_Domingo'')::date))');
  END LOOP;
END $migration$;
--> statement-breakpoint
-- Promesas: cuenta lo pagado desde el día de la promesa hasta el prometido, aunque se registre después.
CREATE OR REPLACE VIEW public.payment_promise_status WITH (security_invoker=true) AS
SELECT p.*,paid.amount AS paid_amount,
  CASE WHEN p.cancelled_at IS NOT NULL THEN 'cancelled'
    WHEN paid.amount>=p.amount THEN 'kept'
    WHEN p.promised_date<(now() AT TIME ZONE 'America/Santo_Domingo')::date THEN 'broken'
    ELSE 'pending' END AS status
FROM public.payment_promises p
CROSS JOIN LATERAL (
  SELECT coalesce(sum(m.amount),0)::numeric(14,2) AS amount
  FROM public.loans l
  JOIN public.payments m ON m.tenant_id=l.tenant_id AND m.loan_id=l.id
  WHERE l.tenant_id=p.tenant_id AND l.customer_id=p.customer_id
    AND m.payment_type='installment' AND m.reversed_at IS NULL
    AND m.received_at>=p.created_at
    AND (m.paid_on IS NULL OR m.paid_on>=(p.created_at AT TIME ZONE 'America/Santo_Domingo')::date)
    AND coalesce(m.paid_on,(m.received_at AT TIME ZONE 'America/Santo_Domingo')::date)<=p.promised_date
) paid;
