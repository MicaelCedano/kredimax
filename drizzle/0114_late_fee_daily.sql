-- Mora diaria según el monto financiado: pasados los días de gracia, cada día de atraso de una cuota impagada
-- cobra late_fee_percent % del capital financiado del préstamo (0.25% = RD$25 por cada RD$10,000).
ALTER TABLE public.financing_settings DROP CONSTRAINT financing_settings_late_fee_model_valid;
--> statement-breakpoint
ALTER TABLE public.financing_settings ADD CONSTRAINT financing_settings_late_fee_model_valid
  CHECK(late_fee_model IN ('single_per_installment','daily_per_financed'));
--> statement-breakpoint
ALTER TABLE public.late_fees ADD COLUMN days_late integer;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.assess_late_fees(p_tenant_id uuid,p_loan_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer:=0; v_added integer; v_today date:=(now() AT TIME ZONE 'America/Santo_Domingo')::date;
        v_model text;
BEGIN
  SELECT late_fee_model INTO v_model FROM public.financing_settings WHERE tenant_id=p_tenant_id;
  IF v_model='daily_per_financed' THEN
    WITH up AS (
      INSERT INTO public.late_fees(tenant_id,loan_id,installment_id,base_amount,percent,grace_days,amount,assessed_on,days_late)
      SELECT i.tenant_id,i.loan_id,i.id,l.principal,s.late_fee_percent,s.late_fee_grace_days,
        (v_today-(i.due_date+s.late_fee_grace_days))*round(l.principal*s.late_fee_percent/100,2),
        v_today,(v_today-(i.due_date+s.late_fee_grace_days))
      FROM public.installments i
      JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
      JOIN public.financing_settings s ON s.tenant_id=i.tenant_id
      WHERE i.tenant_id=p_tenant_id AND (p_loan_id IS NULL OR i.loan_id=p_loan_id)
        AND s.late_fee_enabled AND s.late_fee_percent>0 AND l.status='active'
        AND i.status NOT IN ('paid','waived') AND i.amount_paid<i.amount_due
        AND i.due_date>=s.late_fee_enabled_from
        AND i.due_date+s.late_fee_grace_days<v_today
        AND round(l.principal*s.late_fee_percent/100,2)>0
      ON CONFLICT(installment_id) DO UPDATE SET
        amount=EXCLUDED.amount,days_late=EXCLUDED.days_late,assessed_on=EXCLUDED.assessed_on,
        status=CASE WHEN public.late_fees.amount_paid+public.late_fees.waived_amount>=EXCLUDED.amount THEN 'paid' ELSE 'open' END
      WHERE public.late_fees.status<>'waived' AND EXCLUDED.amount>public.late_fees.amount
      RETURNING 1)
    SELECT count(*) INTO v_added FROM up;
    RETURN v_added;
  END IF;
  WITH ins AS (
    INSERT INTO public.late_fees(tenant_id,loan_id,installment_id,base_amount,percent,grace_days,amount,assessed_on)
    SELECT i.tenant_id,i.loan_id,i.id,i.amount_due-i.amount_paid,s.late_fee_percent,s.late_fee_grace_days,
      round((i.amount_due-i.amount_paid)*s.late_fee_percent/100,2),v_today
    FROM public.installments i
    JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
    JOIN public.financing_settings s ON s.tenant_id=i.tenant_id
    WHERE i.tenant_id=p_tenant_id AND (p_loan_id IS NULL OR i.loan_id=p_loan_id)
      AND s.late_fee_enabled AND s.late_fee_percent>0 AND l.status='active'
      AND i.status NOT IN ('paid','waived') AND i.amount_paid<i.amount_due
      AND i.due_date>=s.late_fee_enabled_from
      AND i.due_date+s.late_fee_grace_days<v_today
      AND round((i.amount_due-i.amount_paid)*s.late_fee_percent/100,2)>0
    ON CONFLICT(installment_id) DO NOTHING
    RETURNING 1)
  SELECT count(*) INTO v_count FROM ins;
  RETURN v_count;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.assess_late_fees(uuid,uuid) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
-- Operación: mora diaria, 3 días de gracia, 0.25% diario (RD$25 por cada RD$10,000 financiados).
UPDATE public.financing_settings SET late_fee_model='daily_per_financed',late_fee_percent=0.25,
  late_fee_grace_days=3,late_fee_enabled=true;
