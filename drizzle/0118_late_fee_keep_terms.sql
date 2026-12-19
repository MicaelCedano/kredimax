-- La mora diaria conserva los términos con que nació cada cargo (base, % y días de gracia):
-- cambiar la configuración después no reescribe lo acumulado ni detiene el cobro; solo aplica a cargos nuevos.
CREATE OR REPLACE FUNCTION app_private.assess_late_fees(p_tenant_id uuid,p_loan_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_count integer:=0; v_added integer:=0; v_updated integer:=0;
        v_today date:=(now() AT TIME ZONE 'America/Santo_Domingo')::date; v_model text;
BEGIN
  SELECT late_fee_model INTO v_model FROM public.financing_settings WHERE tenant_id=p_tenant_id;
  IF v_model='daily_per_financed' THEN
    WITH ins AS (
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
      ON CONFLICT(installment_id) DO NOTHING
      RETURNING 1)
    SELECT count(*) INTO v_added FROM ins;
    -- Cargos existentes: siguen acumulando con sus propios términos mientras la cuota esté impaga.
    WITH upd AS (
      UPDATE public.late_fees f SET
        amount=(v_today-(i.due_date+f.grace_days))*round(f.base_amount*f.percent/100,2),
        days_late=(v_today-(i.due_date+f.grace_days)),assessed_on=v_today,
        status=CASE WHEN f.amount_paid+f.waived_amount>=(v_today-(i.due_date+f.grace_days))*round(f.base_amount*f.percent/100,2)
          THEN 'paid' ELSE 'open' END
      FROM public.installments i
      JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
      WHERE f.tenant_id=p_tenant_id AND (p_loan_id IS NULL OR f.loan_id=p_loan_id)
        AND i.tenant_id=f.tenant_id AND i.id=f.installment_id AND l.status='active'
        AND f.days_late IS NOT NULL AND f.status<>'waived'
        AND i.status NOT IN ('paid','waived') AND i.amount_paid<i.amount_due
        AND (v_today-(i.due_date+f.grace_days))*round(f.base_amount*f.percent/100,2)>f.amount
      RETURNING 1)
    SELECT count(*) INTO v_updated FROM upd;
    RETURN v_added+v_updated;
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
