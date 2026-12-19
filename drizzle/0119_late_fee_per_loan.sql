-- Mora diaria: una sola por préstamo, acumulada. Cada día pasado el período de gracia con al menos una cuota
-- impagada suma una vez (tasa × capital financiado), sin importar cuántas cuotas estén vencidas.
-- Un solo cargo (fila) por préstamo; conserva los términos con que nació y un cursor (accrued_through).
ALTER TABLE public.late_fees ADD COLUMN accrued_through date;
--> statement-breakpoint
CREATE UNIQUE INDEX late_fees_daily_loan_uidx ON public.late_fees(tenant_id,loan_id) WHERE days_late IS NOT NULL;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.assess_late_fees(p_tenant_id uuid,p_loan_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer:=0; v_today date:=(now() AT TIME ZONE 'America/Santo_Domingo')::date;
        s public.financing_settings%ROWTYPE; v_loan record; v_fee public.late_fees%ROWTYPE;
        v_inst record; v_grace integer; v_start date; v_from date; v_add integer; v_days integer;
        v_daily numeric(14,2); v_amount numeric(14,2); v_found boolean;
BEGIN
  SELECT * INTO s FROM public.financing_settings WHERE tenant_id=p_tenant_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF s.late_fee_model='daily_per_financed' THEN
    IF NOT s.late_fee_enabled OR s.late_fee_percent<=0 THEN RETURN 0; END IF;
    FOR v_loan IN SELECT l.id,l.principal FROM public.loans l
      WHERE l.tenant_id=p_tenant_id AND l.status='active' AND (p_loan_id IS NULL OR l.id=p_loan_id)
    LOOP
      SELECT * INTO v_fee FROM public.late_fees
        WHERE tenant_id=p_tenant_id AND loan_id=v_loan.id AND days_late IS NOT NULL FOR UPDATE;
      v_found:=FOUND;
      v_grace:=CASE WHEN v_found THEN v_fee.grace_days ELSE s.late_fee_grace_days END;
      SELECT i.id,i.due_date INTO v_inst FROM public.installments i
        WHERE i.tenant_id=p_tenant_id AND i.loan_id=v_loan.id AND i.status NOT IN ('paid','waived')
          AND i.amount_paid<i.amount_due AND i.due_date>=s.late_fee_enabled_from
        ORDER BY i.due_date,i.sequence LIMIT 1;
      CONTINUE WHEN NOT FOUND;
      v_start:=v_inst.due_date+v_grace;
      IF NOT v_found THEN
        v_daily:=round(v_loan.principal*s.late_fee_percent/100,2);
        v_days:=v_today-v_start;
        CONTINUE WHEN v_days<=0 OR v_daily<=0;
        INSERT INTO public.late_fees(tenant_id,loan_id,installment_id,base_amount,percent,grace_days,amount,assessed_on,days_late,accrued_through)
          VALUES(p_tenant_id,v_loan.id,v_inst.id,v_loan.principal,s.late_fee_percent,s.late_fee_grace_days,v_days*v_daily,v_today,v_days,v_today);
        v_count:=v_count+1;
      ELSE
        v_from:=greatest(coalesce(v_fee.accrued_through,v_start),v_start);
        v_add:=v_today-v_from;
        CONTINUE WHEN v_add<=0;
        v_daily:=round(v_fee.base_amount*v_fee.percent/100,2);
        v_days:=v_fee.days_late+v_add;
        v_amount:=v_days*v_daily;
        UPDATE public.late_fees SET amount=v_amount,days_late=v_days,accrued_through=v_today,assessed_on=v_today,
          status=CASE WHEN amount_paid+waived_amount>=v_amount THEN (CASE WHEN waived_amount>0 THEN 'waived' ELSE 'paid' END) ELSE 'open' END
          WHERE id=v_fee.id;
        v_count:=v_count+1;
      END IF;
    END LOOP;
    RETURN v_count;
  END IF;
  WITH ins AS (
    INSERT INTO public.late_fees(tenant_id,loan_id,installment_id,base_amount,percent,grace_days,amount,assessed_on)
    SELECT i.tenant_id,i.loan_id,i.id,i.amount_due-i.amount_paid,s2.late_fee_percent,s2.late_fee_grace_days,
      round((i.amount_due-i.amount_paid)*s2.late_fee_percent/100,2),v_today
    FROM public.installments i
    JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
    JOIN public.financing_settings s2 ON s2.tenant_id=i.tenant_id
    WHERE i.tenant_id=p_tenant_id AND (p_loan_id IS NULL OR i.loan_id=p_loan_id)
      AND s2.late_fee_enabled AND s2.late_fee_percent>0 AND l.status='active'
      AND i.status NOT IN ('paid','waived') AND i.amount_paid<i.amount_due
      AND i.due_date>=s2.late_fee_enabled_from
      AND i.due_date+s2.late_fee_grace_days<v_today
      AND round((i.amount_due-i.amount_paid)*s2.late_fee_percent/100,2)>0
    ON CONFLICT(installment_id) DO NOTHING
    RETURNING 1)
  SELECT count(*) INTO v_count FROM ins;
  RETURN v_count;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.assess_late_fees(uuid,uuid) FROM PUBLIC,anon,authenticated;
