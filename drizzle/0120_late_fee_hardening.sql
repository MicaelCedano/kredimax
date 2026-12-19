-- Blindaje de la mora diaria por préstamo:
--  * Datos previos: cursor de acumulación desde la fecha de evaluación y un solo cargo diario por préstamo
--    (los demás pasan a cargos ya generados, sin acumular más; se conservan pagos y perdones).
--  * Nunca bloquear pagos: cada préstamo se evalúa en un sub-bloque; un fallo no interrumpe el cobro.
--  * Un cargo diario existente sigue acumulando con sus términos aunque se apague la mora o se reinicie enabled_from.
--  * Si la cuota más antigua ya tiene un cargo (p. ej. cargo único previo), el cargo diario se ancla a otra cuota libre.
UPDATE public.late_fees SET accrued_through=assessed_on WHERE days_late IS NOT NULL AND accrued_through IS NULL;
--> statement-breakpoint
DROP INDEX IF EXISTS public.late_fees_daily_loan_uidx;
--> statement-breakpoint
WITH ranked AS (
  SELECT id,row_number() OVER (PARTITION BY tenant_id,loan_id ORDER BY days_late DESC,created_at,id) AS rn
  FROM public.late_fees WHERE days_late IS NOT NULL)
UPDATE public.late_fees f SET days_late=NULL FROM ranked r WHERE f.id=r.id AND r.rn>1;
--> statement-breakpoint
CREATE UNIQUE INDEX late_fees_daily_loan_uidx ON public.late_fees(tenant_id,loan_id) WHERE days_late IS NOT NULL;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.assess_late_fees(p_tenant_id uuid,p_loan_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer:=0; v_today date:=(now() AT TIME ZONE 'America/Santo_Domingo')::date;
        s public.financing_settings%ROWTYPE; v_loan record; v_fee public.late_fees%ROWTYPE;
        v_inst record; v_anchor uuid; v_grace integer; v_start date; v_from date; v_add integer; v_days integer;
        v_daily numeric(14,2); v_amount numeric(14,2); v_found boolean;
BEGIN
  SELECT * INTO s FROM public.financing_settings WHERE tenant_id=p_tenant_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF s.late_fee_model='daily_per_financed' THEN
    FOR v_loan IN SELECT l.id,l.principal FROM public.loans l
      WHERE l.tenant_id=p_tenant_id AND l.status='active' AND (p_loan_id IS NULL OR l.id=p_loan_id)
    LOOP
      BEGIN
        SELECT * INTO v_fee FROM public.late_fees
          WHERE tenant_id=p_tenant_id AND loan_id=v_loan.id AND days_late IS NOT NULL FOR UPDATE;
        v_found:=FOUND;
        -- Cargos nuevos solo si la mora está activa; los existentes siguen con sus términos.
        CONTINUE WHEN NOT v_found AND (NOT s.late_fee_enabled OR s.late_fee_percent<=0);
        v_grace:=CASE WHEN v_found THEN v_fee.grace_days ELSE s.late_fee_grace_days END;
        SELECT i.id,i.due_date INTO v_inst FROM public.installments i
          WHERE i.tenant_id=p_tenant_id AND i.loan_id=v_loan.id AND i.status NOT IN ('paid','waived')
            AND i.amount_paid<i.amount_due AND (v_found OR i.due_date>=s.late_fee_enabled_from)
          ORDER BY i.due_date,i.sequence LIMIT 1;
        CONTINUE WHEN NOT FOUND;
        v_start:=v_inst.due_date+v_grace;
        IF NOT v_found THEN
          v_daily:=round(v_loan.principal*s.late_fee_percent/100,2);
          v_days:=v_today-v_start;
          CONTINUE WHEN v_days<=0 OR v_daily<=0;
          SELECT i.id INTO v_anchor FROM public.installments i
            WHERE i.tenant_id=p_tenant_id AND i.loan_id=v_loan.id AND i.status NOT IN ('paid','waived')
              AND i.amount_paid<i.amount_due
              AND NOT EXISTS(SELECT 1 FROM public.late_fees f2 WHERE f2.installment_id=i.id)
            ORDER BY i.due_date,i.sequence LIMIT 1;
          CONTINUE WHEN v_anchor IS NULL;
          INSERT INTO public.late_fees(tenant_id,loan_id,installment_id,base_amount,percent,grace_days,amount,assessed_on,days_late,accrued_through)
            VALUES(p_tenant_id,v_loan.id,v_anchor,v_loan.principal,s.late_fee_percent,s.late_fee_grace_days,v_days*v_daily,v_today,v_days,v_today);
          v_count:=v_count+1;
        ELSE
          v_from:=greatest(coalesce(v_fee.accrued_through,v_fee.assessed_on),v_start);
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
      EXCEPTION WHEN OTHERS THEN
        -- La mora nunca debe impedir registrar un pago: se omite este préstamo y se reintenta en la próxima evaluación.
        NULL;
      END;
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
