-- Mora (cláusula 7): configuración por tenant, cargo único por cuota vencida, perdón auditado.
ALTER TABLE public.financing_settings
  ADD COLUMN late_fee_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN late_fee_percent numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN late_fee_grace_days integer NOT NULL DEFAULT 0,
  ADD COLUMN late_fee_model text NOT NULL DEFAULT 'single_per_installment',
  ADD COLUMN late_fee_enabled_from date,
  ADD CONSTRAINT financing_settings_late_fee_percent_valid CHECK(late_fee_percent >= 0 AND late_fee_percent <= 100),
  ADD CONSTRAINT financing_settings_late_fee_grace_valid CHECK(late_fee_grace_days >= 0 AND late_fee_grace_days <= 365),
  ADD CONSTRAINT financing_settings_late_fee_model_valid CHECK(late_fee_model IN ('single_per_installment'));
--> statement-breakpoint
-- La mora solo aplica a cuotas que venzan desde la fecha en que se activa (sin retroactividad).
CREATE OR REPLACE FUNCTION app_private.set_late_fee_enabled_from() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.late_fee_enabled AND (TG_OP='INSERT' OR NOT OLD.late_fee_enabled OR NEW.late_fee_enabled_from IS NULL) THEN
    NEW.late_fee_enabled_from := (now() AT TIME ZONE 'America/Santo_Domingo')::date;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER financing_settings_late_fee_from BEFORE INSERT OR UPDATE ON public.financing_settings
  FOR EACH ROW EXECUTE FUNCTION app_private.set_late_fee_enabled_from();
--> statement-breakpoint
CREATE TABLE public.late_fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  loan_id uuid NOT NULL,
  installment_id uuid NOT NULL,
  base_amount numeric(14,2) NOT NULL CHECK(base_amount > 0),
  percent numeric(5,2) NOT NULL CHECK(percent > 0 AND percent <= 100),
  grace_days integer NOT NULL CHECK(grace_days >= 0),
  amount numeric(14,2) NOT NULL CHECK(amount > 0),
  amount_paid numeric(14,2) NOT NULL DEFAULT 0 CHECK(amount_paid >= 0),
  waived_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK(waived_amount >= 0),
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','paid','waived')),
  assessed_on date NOT NULL,
  waived_at timestamptz, waived_by uuid, waived_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT late_fees_balance_valid CHECK(amount_paid + waived_amount <= amount),
  CONSTRAINT late_fees_installment_uidx UNIQUE(installment_id),
  CONSTRAINT late_fees_tenant_id_uidx UNIQUE(tenant_id,id),
  CONSTRAINT late_fees_installment_tenant_fk FOREIGN KEY(tenant_id,installment_id) REFERENCES public.installments(tenant_id,id),
  CONSTRAINT late_fees_loan_tenant_fk FOREIGN KEY(tenant_id,loan_id) REFERENCES public.loans(tenant_id,id)
);
--> statement-breakpoint
CREATE INDEX late_fees_tenant_loan_idx ON public.late_fees(tenant_id,loan_id);
--> statement-breakpoint
CREATE TABLE public.payment_late_fee_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  payment_id uuid NOT NULL,
  late_fee_id uuid NOT NULL,
  loan_id uuid NOT NULL,
  amount numeric(14,2) NOT NULL CHECK(amount > 0),
  CONSTRAINT plfa_payment_fee_uidx UNIQUE(payment_id,late_fee_id),
  CONSTRAINT plfa_payment_tenant_fk FOREIGN KEY(tenant_id,payment_id) REFERENCES public.payments(tenant_id,id),
  CONSTRAINT plfa_fee_tenant_fk FOREIGN KEY(tenant_id,late_fee_id) REFERENCES public.late_fees(tenant_id,id)
);
--> statement-breakpoint
CREATE INDEX plfa_tenant_payment_idx ON public.payment_late_fee_allocations(tenant_id,payment_id);
--> statement-breakpoint
ALTER TABLE public.late_fees ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.payment_late_fee_allocations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.late_fees, public.payment_late_fee_allocations FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT SELECT ON public.late_fees, public.payment_late_fee_allocations TO authenticated;
--> statement-breakpoint
CREATE POLICY late_fees_select ON public.late_fees FOR SELECT TO authenticated
  USING(EXISTS(SELECT 1 FROM public.loans l WHERE l.tenant_id=late_fees.tenant_id AND l.id=late_fees.loan_id
    AND (app_private.has_branch_permission(l.tenant_id,l.branch_id,'payments.read')
      OR app_private.has_branch_permission(l.tenant_id,l.branch_id,'financing.read'))));
--> statement-breakpoint
CREATE POLICY plfa_select ON public.payment_late_fee_allocations FOR SELECT TO authenticated
  USING(EXISTS(SELECT 1 FROM public.loans l WHERE l.tenant_id=payment_late_fee_allocations.tenant_id AND l.id=payment_late_fee_allocations.loan_id
    AND (app_private.has_branch_permission(l.tenant_id,l.branch_id,'payments.read')
      OR app_private.has_branch_permission(l.tenant_id,l.branch_id,'financing.read'))));
--> statement-breakpoint
-- Cálculo: cargo único por cuota vencida, sobre el saldo impago de la cuota al cumplirse los días de gracia.
CREATE OR REPLACE FUNCTION app_private.assess_late_fees(p_tenant_id uuid,p_loan_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer;
BEGIN
  WITH ins AS (
    INSERT INTO public.late_fees(tenant_id,loan_id,installment_id,base_amount,percent,grace_days,amount,assessed_on)
    SELECT i.tenant_id,i.loan_id,i.id,i.amount_due-i.amount_paid,s.late_fee_percent,s.late_fee_grace_days,
      round((i.amount_due-i.amount_paid)*s.late_fee_percent/100,2),
      (now() AT TIME ZONE 'America/Santo_Domingo')::date
    FROM public.installments i
    JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
    JOIN public.financing_settings s ON s.tenant_id=i.tenant_id
    WHERE i.tenant_id=p_tenant_id AND (p_loan_id IS NULL OR i.loan_id=p_loan_id)
      AND s.late_fee_enabled AND s.late_fee_percent>0 AND l.status='active'
      AND i.status NOT IN ('paid','waived') AND i.amount_paid<i.amount_due
      AND i.due_date>=s.late_fee_enabled_from
      AND i.due_date+s.late_fee_grace_days<(now() AT TIME ZONE 'America/Santo_Domingo')::date
      AND round((i.amount_due-i.amount_paid)*s.late_fee_percent/100,2)>0
    ON CONFLICT(installment_id) DO NOTHING
    RETURNING 1)
  SELECT count(*) INTO v_count FROM ins;
  RETURN v_count;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.assess_late_fees(uuid,uuid) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.refresh_late_fees(p_tenant_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR NOT (app_private.has_tenant_permission(p_tenant_id,'payments.read')
      OR app_private.has_tenant_permission(p_tenant_id,'financing.read')) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  RETURN app_private.assess_late_fees(p_tenant_id,NULL);
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.refresh_late_fees(p_tenant_id uuid) RETURNS integer
LANGUAGE sql SET search_path = '' AS $$ SELECT app_private.refresh_late_fees(p_tenant_id) $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.refresh_late_fees(uuid) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.refresh_late_fees(uuid) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.refresh_late_fees(uuid) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.refresh_late_fees(uuid) TO authenticated;
--> statement-breakpoint
-- Perdón de mora: solo administradores, con motivo y bitácora.
CREATE OR REPLACE FUNCTION app_private.waive_late_fee(p_late_fee_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid:=(SELECT auth.uid()); v_fee public.late_fees%ROWTYPE; v_remaining numeric(14,2);
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_late_fee_id IS NULL OR p_reason IS NULL OR length(btrim(p_reason))<5 OR length(p_reason)>500 THEN
    RAISE EXCEPTION 'INVALID_WAIVER' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_fee FROM public.late_fees WHERE id=p_late_fee_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LATE_FEE_NOT_FOUND' USING ERRCODE='23503'; END IF;
  IF NOT app_private.has_tenant_permission(v_fee.tenant_id,'settings.manage') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  v_remaining:=v_fee.amount-v_fee.amount_paid-v_fee.waived_amount;
  IF v_fee.status<>'open' OR v_remaining<=0 THEN RAISE EXCEPTION 'LATE_FEE_NOT_OPEN' USING ERRCODE='22023'; END IF;
  UPDATE public.late_fees SET waived_amount=waived_amount+v_remaining,status='waived',
    waived_at=now(),waived_by=v_user,waived_reason=btrim(p_reason) WHERE id=p_late_fee_id;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_fee.tenant_id,v_user,'late_fee.waived','late_fee',p_late_fee_id,
      jsonb_build_object('reason',btrim(p_reason),'waivedAmount',v_remaining,'loanId',v_fee.loan_id,'installmentId',v_fee.installment_id));
  RETURN p_late_fee_id;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.waive_late_fee(p_late_fee_id uuid,p_reason text) RETURNS uuid
LANGUAGE sql SET search_path = '' AS $$ SELECT app_private.waive_late_fee(p_late_fee_id,p_reason) $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.waive_late_fee(uuid,text) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.waive_late_fee(uuid,text) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.waive_late_fee(uuid,text) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.waive_late_fee(uuid,text) TO authenticated;
--> statement-breakpoint
-- Registro de pago: la mora vencida se cobra primero (cláusula 3.1), luego las cuotas.
CREATE OR REPLACE FUNCTION app_private.record_loan_payment(
  p_loan_id uuid,p_amount numeric,p_idempotency_key uuid,
  p_payment_method text DEFAULT 'unspecified',p_reference text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user_id uuid:=(SELECT auth.uid()); v_tenant_id uuid; v_status public.financing_status;
        v_payment_id uuid; v_account_id uuid; v_remaining numeric(14,2); v_outstanding numeric(14,2);
        v_due record; v_fee record; v_apply numeric(14,2); v_new_paid numeric(14,2); v_reference text;
        v_fee_total numeric(14,2):=0;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_loan_id IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2)
      OR p_amount>999999999 OR p_idempotency_key IS NULL
      OR p_payment_method IS NULL OR p_payment_method NOT IN ('unspecified','cash','bank_transfer','card','other')
      OR (p_reference IS NOT NULL AND length(p_reference)>120) THEN
    RAISE EXCEPTION 'INVALID_PAYMENT' USING ERRCODE='22023';
  END IF;
  v_reference:=nullif(btrim(p_reference),'');
  SELECT tenant_id,status INTO v_tenant_id,v_status FROM public.loans WHERE id=p_loan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LOAN_NOT_FOUND' USING ERRCODE='23503'; END IF;
  IF NOT app_private.has_branch_permission(v_tenant_id,(SELECT branch_id FROM public.loans WHERE id=p_loan_id),'payments.record') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  SELECT id INTO v_payment_id FROM public.payments WHERE tenant_id=v_tenant_id AND idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF NOT EXISTS(SELECT 1 FROM public.payments WHERE id=v_payment_id AND loan_id=p_loan_id AND amount=p_amount
      AND received_by=v_user_id AND payment_method=p_payment_method AND reference IS NOT DISTINCT FROM v_reference
      AND payment_type='installment' AND reversed_at IS NULL) THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED' USING ERRCODE='22023';
    END IF;
    RETURN v_payment_id;
  END IF;
  IF v_status<>'active' THEN RAISE EXCEPTION 'LOAN_NOT_ACTIVE' USING ERRCODE='22023'; END IF;
  PERFORM app_private.assess_late_fees(v_tenant_id,p_loan_id);
  SELECT coalesce(sum(amount_due-amount_paid),0) INTO v_outstanding FROM public.installments
    WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id AND status NOT IN ('paid','waived');
  SELECT v_outstanding+coalesce(sum(amount-amount_paid-waived_amount),0) INTO v_outstanding FROM public.late_fees
    WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id AND status='open';
  IF p_amount>v_outstanding THEN RAISE EXCEPTION 'PAYMENT_EXCEEDS_BALANCE' USING ERRCODE='22023'; END IF;
  IF v_outstanding<=0 THEN RAISE EXCEPTION 'NO_BALANCE_DUE' USING ERRCODE='22023'; END IF;

  INSERT INTO public.payments(tenant_id,loan_id,idempotency_key,amount,received_by,payment_method,reference,payment_type)
    VALUES(v_tenant_id,p_loan_id,p_idempotency_key,p_amount,v_user_id,p_payment_method,v_reference,'installment')
    ON CONFLICT(tenant_id,idempotency_key) DO NOTHING RETURNING id INTO v_payment_id;
  IF v_payment_id IS NULL THEN
    SELECT id INTO v_payment_id FROM public.payments WHERE tenant_id=v_tenant_id AND idempotency_key=p_idempotency_key;
    IF NOT EXISTS(SELECT 1 FROM public.payments WHERE id=v_payment_id AND loan_id=p_loan_id AND amount=p_amount
      AND received_by=v_user_id AND payment_method=p_payment_method AND reference IS NOT DISTINCT FROM v_reference
      AND payment_type='installment' AND reversed_at IS NULL) THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED' USING ERRCODE='22023';
    END IF;
    RETURN v_payment_id;
  END IF;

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
        WHEN v_due.due_date<(now() AT TIME ZONE 'America/Santo_Domingo')::date THEN 'overdue'::public.installment_status
        ELSE 'partial'::public.installment_status END
      WHERE id=v_due.id AND tenant_id=v_tenant_id;
    v_remaining:=v_remaining-v_apply;
  END LOOP;
  IF v_remaining<>0 THEN RAISE EXCEPTION 'PAYMENT_ALLOCATION_FAILED' USING ERRCODE='23514'; END IF;
  INSERT INTO public.ledger_entries(tenant_id,account_id,payment_id,amount,entry_type,description,created_by)
    VALUES(v_tenant_id,v_account_id,v_payment_id,p_amount,'payment_received','Pago recibido y aplicado a mora y cuotas',v_user_id);
  UPDATE public.loans SET status='paid_off' WHERE id=p_loan_id AND tenant_id=v_tenant_id
    AND NOT EXISTS(SELECT 1 FROM public.installments WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id
      AND status<>'waived' AND amount_paid<amount_due)
    AND NOT EXISTS(SELECT 1 FROM public.late_fees WHERE tenant_id=v_tenant_id AND loan_id=p_loan_id AND status='open');
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_tenant_id,v_user_id,'payment.recorded','payment',v_payment_id,
      jsonb_build_object('loanId',p_loan_id,'amount',p_amount,'currency','DOP','method',p_payment_method,'reference',v_reference,'paymentType','installment','lateFeeApplied',v_fee_total));
  RETURN v_payment_id;
END $$;
--> statement-breakpoint
-- Reverso: también restaura la mora cobrada por el pago.
CREATE OR REPLACE FUNCTION app_private.reverse_loan_payment(p_payment_id uuid, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user_id uuid:=(SELECT auth.uid()); v_tenant_id uuid; v_loan_id uuid;
        v_account_id uuid; v_reversal_id uuid; v_allocation record; v_entry_id uuid; v_amount numeric(14,2); v_type text; v_branch_id uuid;
        v_fee_alloc numeric(14,2);
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_payment_id IS NULL OR p_reason IS NULL OR length(btrim(p_reason))<5 OR length(p_reason)>500 THEN
    RAISE EXCEPTION 'INVALID_REVERSAL' USING ERRCODE='22023';
  END IF;
  SELECT p.tenant_id,p.loan_id,p.amount,p.payment_type,l.branch_id INTO v_tenant_id,v_loan_id,v_amount,v_type,v_branch_id
    FROM public.payments p JOIN public.loans l ON l.tenant_id=p.tenant_id AND l.id=p.loan_id
    WHERE p.id=p_payment_id FOR UPDATE OF p,l;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE='23503'; END IF;
  IF NOT app_private.has_branch_permission(v_tenant_id,v_branch_id,'payments.reverse') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM public.payments WHERE id=p_payment_id AND reversed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'PAYMENT_ALREADY_REVERSED' USING ERRCODE='22023';
  END IF;
  SELECT id INTO v_account_id FROM public.ledger_accounts WHERE tenant_id=v_tenant_id AND code='CASH_RECEIPTS';
  SELECT id INTO v_entry_id FROM public.ledger_entries WHERE payment_id=p_payment_id AND entry_type='payment_received';
  IF v_account_id IS NULL OR v_entry_id IS NULL THEN RAISE EXCEPTION 'PAYMENT_LEDGER_ENTRY_MISSING' USING ERRCODE='23503'; END IF;

  IF v_type='down_payment' THEN
    IF EXISTS(SELECT 1 FROM public.payments WHERE tenant_id=v_tenant_id AND loan_id=v_loan_id AND payment_type='installment' AND reversed_at IS NULL) THEN
      RAISE EXCEPTION 'REVERSE_INSTALLMENT_PAYMENTS_FIRST' USING ERRCODE='23514';
    END IF;
    IF (SELECT status FROM public.loans WHERE id=v_loan_id) NOT IN ('active','approved') THEN
      RAISE EXCEPTION 'INITIAL_PAYMENT_REVERSAL_STATUS' USING ERRCODE='23514';
    END IF;
  ELSE
    SELECT coalesce(sum(amount),0) INTO v_fee_alloc FROM public.payment_late_fee_allocations WHERE payment_id=p_payment_id;
    IF (SELECT coalesce(sum(amount),0) FROM public.payment_allocations WHERE payment_id=p_payment_id)+v_fee_alloc<>v_amount THEN
      RAISE EXCEPTION 'PAYMENT_ALLOCATION_MISMATCH' USING ERRCODE='23514';
    END IF;
    FOR v_allocation IN SELECT installment_id,amount FROM public.payment_allocations
      WHERE tenant_id=v_tenant_id AND payment_id=p_payment_id ORDER BY installment_id FOR UPDATE
    LOOP
      UPDATE public.installments SET amount_paid=amount_paid-v_allocation.amount,
        status=CASE WHEN amount_paid-v_allocation.amount=0 THEN
          CASE WHEN due_date<(now() AT TIME ZONE 'America/Santo_Domingo')::date
            THEN 'overdue'::public.installment_status ELSE 'pending'::public.installment_status END
          ELSE 'partial'::public.installment_status END
        WHERE id=v_allocation.installment_id AND tenant_id=v_tenant_id AND amount_paid>=v_allocation.amount;
      IF NOT FOUND THEN RAISE EXCEPTION 'REVERSAL_BALANCE_CONFLICT' USING ERRCODE='23514'; END IF;
    END LOOP;
    FOR v_allocation IN SELECT late_fee_id,amount FROM public.payment_late_fee_allocations
      WHERE tenant_id=v_tenant_id AND payment_id=p_payment_id ORDER BY late_fee_id
    LOOP
      UPDATE public.late_fees SET amount_paid=amount_paid-v_allocation.amount,
        status=CASE WHEN amount_paid-v_allocation.amount+waived_amount>=amount THEN (CASE WHEN waived_amount>0 THEN 'waived' ELSE 'paid' END) ELSE 'open' END
        WHERE id=v_allocation.late_fee_id AND tenant_id=v_tenant_id AND amount_paid>=v_allocation.amount;
      IF NOT FOUND THEN RAISE EXCEPTION 'REVERSAL_BALANCE_CONFLICT' USING ERRCODE='23514'; END IF;
    END LOOP;
    UPDATE public.loans SET status='active' WHERE id=v_loan_id AND tenant_id=v_tenant_id AND status='paid_off';
  END IF;

  UPDATE public.payments SET reversed_at=now(),reversed_by=v_user_id,reversal_reason=btrim(p_reason) WHERE id=p_payment_id;
  IF v_type='down_payment' THEN
    UPDATE public.loans SET status='approved' WHERE id=v_loan_id AND tenant_id=v_tenant_id;
  END IF;
  INSERT INTO public.ledger_entries(tenant_id,account_id,payment_id,amount,entry_type,reverses_entry_id,description,created_by)
    VALUES(v_tenant_id,v_account_id,p_payment_id,-v_amount,'payment_reversal',v_entry_id,'Reverso: '||btrim(p_reason),v_user_id)
    RETURNING id INTO v_reversal_id;
  INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_tenant_id,v_user_id,'payment.reversed','payment',p_payment_id,
      jsonb_build_object('reason',btrim(p_reason),'reversalLedgerEntryId',v_reversal_id,'paymentType',v_type));
  IF v_type='down_payment' THEN
    INSERT INTO public.audit_logs(tenant_id,actor_id,action,entity_type,entity_id,metadata)
      VALUES(v_tenant_id,v_user_id,'loan.activation_reversed','loan',v_loan_id,jsonb_build_object('reason',btrim(p_reason)));
  END IF;
  RETURN v_reversal_id;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.tenant_payment_reconciliation(
  p_tenant_id uuid,
  p_from_date date,
  p_to_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501';
  END IF;
  IF p_tenant_id IS NULL OR p_from_date IS NULL OR p_to_date IS NULL
    OR p_to_date < p_from_date OR p_to_date - p_from_date > 3660 THEN
    RAISE EXCEPTION 'INVALID_REPORT_RANGE' USING ERRCODE='22023';
  END IF;
  IF NOT app_private.has_tenant_permission(p_tenant_id,'reports.read')
    OR NOT app_private.has_tenant_permission(p_tenant_id,'payments.read') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;

  WITH scoped_payments AS (
    SELECT p.id,p.tenant_id,p.amount,p.payment_type,p.reversed_at
    FROM public.payments p
    WHERE p.tenant_id=p_tenant_id
      AND (p.received_at AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN p_from_date AND p_to_date
  ), ledger AS (
    SELECT le.payment_id,
      coalesce(sum(le.amount),0)::numeric AS ledger_net,
      count(*) FILTER (WHERE le.entry_type='payment_received')::integer AS receipt_count,
      coalesce(sum(le.amount) FILTER (WHERE le.entry_type='payment_received'),0)::numeric AS receipt_amount,
      count(*) FILTER (WHERE le.entry_type='payment_reversal')::integer AS reversal_count,
      coalesce(sum(le.amount) FILTER (WHERE le.entry_type='payment_reversal'),0)::numeric AS reversal_amount,
      count(*) FILTER (WHERE le.entry_type='payment_reversal' AND le.reverses_entry_id IS NOT NULL)::integer AS linked_reversal_count
    FROM public.ledger_entries le
    JOIN scoped_payments p ON p.id=le.payment_id AND p.tenant_id=le.tenant_id
    GROUP BY le.payment_id
  ), allocations AS (
    SELECT u.payment_id,coalesce(sum(u.amount),0)::numeric AS allocated_amount
    FROM (SELECT payment_id,tenant_id,amount FROM public.payment_allocations
          UNION ALL SELECT payment_id,tenant_id,amount FROM public.payment_late_fee_allocations) u
    JOIN scoped_payments p ON p.id=u.payment_id AND p.tenant_id=u.tenant_id
    GROUP BY u.payment_id
  ), checks AS (
    SELECT p.id,p.amount,p.payment_type,p.reversed_at,
      coalesce(l.ledger_net,0)::numeric AS ledger_net,
      coalesce(l.receipt_count,0)::integer AS receipt_count,
      coalesce(l.receipt_amount,0)::numeric AS receipt_amount,
      coalesce(l.reversal_count,0)::integer AS reversal_count,
      coalesce(l.reversal_amount,0)::numeric AS reversal_amount,
      coalesce(l.linked_reversal_count,0)::integer AS linked_reversal_count,
      coalesce(a.allocated_amount,0)::numeric AS allocated_amount
    FROM scoped_payments p
    LEFT JOIN ledger l ON l.payment_id=p.id
    LEFT JOIN allocations a ON a.payment_id=p.id
  )
  SELECT jsonb_build_object(
    'from',p_from_date,
    'to',p_to_date,
    'paymentCount',count(*),
    'activePaymentCount',count(*) FILTER (WHERE reversed_at IS NULL),
    'reversedPaymentCount',count(*) FILTER (WHERE reversed_at IS NOT NULL),
    'expectedLedgerNet',coalesce(sum(amount) FILTER (WHERE reversed_at IS NULL),0)::text,
    'actualLedgerNet',coalesce(sum(ledger_net),0)::text,
    'ledgerDifference',(coalesce(sum(ledger_net),0)-coalesce(sum(amount) FILTER (WHERE reversed_at IS NULL),0))::text,
    'receiptMismatchCount',count(*) FILTER (WHERE receipt_count<>1 OR receipt_amount<>amount),
    'allocationMismatchCount',count(*) FILTER (
      WHERE (payment_type='installment' AND allocated_amount<>amount)
        OR (payment_type='down_payment' AND allocated_amount<>0)
        OR payment_type NOT IN ('installment','down_payment')
    ),
    'reversalMismatchCount',count(*) FILTER (
      WHERE (reversed_at IS NOT NULL AND (reversal_count<>1 OR reversal_amount<>-amount OR linked_reversal_count<>1))
        OR (reversed_at IS NULL AND reversal_count<>0)
    ),
    'scope','Pagos visibles según los permisos RLS de la sucursal.',
    'interpretation','Conciliación interna del libro de pagos. No compara depósitos bancarios ni cierra caja.'
  ) INTO v_result
  FROM checks;

  RETURN v_result;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.tenant_payment_reconciliation(uuid,date,date) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.tenant_payment_reconciliation(uuid,date,date) TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.tenant_collections_summary(p_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'America/Santo_Domingo')::date;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR NOT app_private.has_tenant_permission(p_tenant_id,'payments.read') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  SELECT jsonb_build_object(
    'openInstallments', count(*) FILTER (WHERE i.amount_paid < i.amount_due),
    'openBalance', coalesce(sum(i.amount_due-i.amount_paid) FILTER (WHERE i.amount_paid < i.amount_due),0)::text,
    'overdueInstallments', count(*) FILTER (WHERE i.due_date < v_today AND i.amount_paid < i.amount_due),
    'overdueBalance', coalesce(sum(i.amount_due-i.amount_paid) FILTER (WHERE i.due_date < v_today AND i.amount_paid < i.amount_due),0)::text,
    'lateFeeBalance', (SELECT coalesce(sum(f.amount-f.amount_paid-f.waived_amount),0)::text FROM public.late_fees f
      JOIN public.loans fl ON fl.tenant_id=f.tenant_id AND fl.id=f.loan_id
      WHERE f.tenant_id=p_tenant_id AND f.status='open' AND fl.status='active')
  ) INTO v_result
  FROM public.installments i
  JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
  WHERE i.tenant_id=p_tenant_id AND l.status='active' AND i.status<>'waived';
  RETURN v_result;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.tenant_open_installment_page(p_tenant_id uuid,p_page integer DEFAULT 1,p_page_size integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_total integer; v_rows jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR p_page IS NULL OR p_page < 1 OR p_page > 100000
    OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION 'INVALID_PAGE' USING ERRCODE='22023';
  END IF;
  IF NOT app_private.has_tenant_permission(p_tenant_id,'payments.read') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  SELECT count(*) INTO v_total FROM public.installments i
  JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
  WHERE i.tenant_id=p_tenant_id AND l.status='active' AND i.status<>'waived' AND i.amount_paid<i.amount_due;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',q.id,'loanId',q.loan_id,'sequence',q.sequence,'dueDate',q.due_date,
    'amountDue',q.amount_due::text,'amountPaid',q.amount_paid::text,
    'loanBalance',q.loan_balance::text,'status',q.status,'customerId',q.customer_id,
    'customerName',q.full_name,'branchId',q.branch_id,'loanStatus',q.loan_status,
    'lateFeeId',q.late_fee_id,'lateFeeBalance',q.late_fee_balance::text
  ) ORDER BY q.due_date,q.sequence,q.id),'[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT i.id,i.loan_id,i.sequence,i.due_date,i.amount_due,i.amount_paid,i.status,
      l.customer_id,l.branch_id,l.status AS loan_status,c.full_name,
      (SELECT coalesce(sum(i2.amount_due-i2.amount_paid),0) FROM public.installments i2
        WHERE i2.tenant_id=i.tenant_id AND i2.loan_id=i.loan_id AND i2.status<>'waived')
      + (SELECT coalesce(sum(f2.amount-f2.amount_paid-f2.waived_amount),0) FROM public.late_fees f2
        WHERE f2.tenant_id=i.tenant_id AND f2.loan_id=i.loan_id AND f2.status='open') AS loan_balance,
      f.id AS late_fee_id,
      CASE WHEN f.status='open' THEN f.amount-f.amount_paid-f.waived_amount ELSE 0 END AS late_fee_balance
    FROM public.installments i
    JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
    JOIN public.customers c ON c.tenant_id=l.tenant_id AND c.id=l.customer_id
    LEFT JOIN public.late_fees f ON f.tenant_id=i.tenant_id AND f.installment_id=i.id AND f.status='open'
    WHERE i.tenant_id=p_tenant_id AND l.status='active' AND i.status<>'waived' AND i.amount_paid<i.amount_due
    ORDER BY i.due_date,i.sequence,i.id
    LIMIT p_page_size OFFSET ((p_page-1)*p_page_size)
  ) q;
  RETURN jsonb_build_object('count',v_total,'page',p_page,'pageSize',p_page_size,'rows',v_rows);
END $$;
