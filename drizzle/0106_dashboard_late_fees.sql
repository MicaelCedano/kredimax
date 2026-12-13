-- Ganancia: interés de la parte de cuota de cada pago + mora cobrada (100%). Sin límite de antigüedad.
-- Ganancia diaria, capital invertido y clientes atrasados para el inicio.
-- Ganancia de un pago de cuota = monto * (total de cuotas - capital) / total de cuotas de su financiamiento.
CREATE OR REPLACE FUNCTION public.tenant_dashboard_extras(p_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_today date:=(now() AT TIME ZONE 'America/Santo_Domingo')::date; v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL THEN RAISE EXCEPTION 'INVALID_REPORT_RANGE' USING ERRCODE='22023'; END IF;
  IF NOT app_private.has_tenant_permission(p_tenant_id,'reports.read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;

  WITH ratio AS (
    SELECT l.id AS loan_id, l.customer_id, l.principal, l.status,
      CASE WHEN sum(i.amount_due)>0 THEN greatest(0,(sum(i.amount_due)-l.principal)/sum(i.amount_due)) ELSE 0 END AS r
    FROM public.loans l JOIN public.installments i ON i.tenant_id=l.tenant_id AND i.loan_id=l.id
    WHERE l.tenant_id=p_tenant_id AND l.status IN ('active','paid_off')
    GROUP BY l.id,l.customer_id,l.principal,l.status
  ), daily AS (
    SELECT (p.received_at AT TIME ZONE 'America/Santo_Domingo')::date AS d,
      sum(p.amount) AS collected, sum((p.amount-coalesce(lf.fee,0))*r.r+coalesce(lf.fee,0)) AS profit
    FROM public.payments p JOIN ratio r ON r.loan_id=p.loan_id
    LEFT JOIN LATERAL (SELECT sum(a.amount) AS fee FROM public.payment_late_fee_allocations a WHERE a.tenant_id=p.tenant_id AND a.payment_id=p.id) lf ON true
    WHERE p.tenant_id=p_tenant_id AND p.reversed_at IS NULL AND p.payment_type='installment'
    GROUP BY 1
  ), hourly AS (
    SELECT extract(hour FROM p.received_at AT TIME ZONE 'America/Santo_Domingo')::int AS h, sum((p.amount-coalesce(lf.fee,0))*r.r+coalesce(lf.fee,0)) AS profit
    FROM public.payments p JOIN ratio r ON r.loan_id=p.loan_id
    LEFT JOIN LATERAL (SELECT sum(a.amount) AS fee FROM public.payment_late_fee_allocations a WHERE a.tenant_id=p.tenant_id AND a.payment_id=p.id) lf ON true
    WHERE p.tenant_id=p_tenant_id AND p.reversed_at IS NULL AND p.payment_type='installment'
      AND (p.received_at AT TIME ZONE 'America/Santo_Domingo')::date=v_today
    GROUP BY 1
  ), od AS (
    SELECT l.customer_id, count(*) AS n
    FROM public.installments i JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
    WHERE i.tenant_id=p_tenant_id AND l.status='active' AND i.status<>'waived'
      AND i.due_date<v_today AND i.amount_paid<i.amount_due
    GROUP BY l.customer_id
  )
  SELECT jsonb_build_object(
    'invested', coalesce((SELECT sum(principal) FROM ratio),0)::text,
    'overdueCustomers', (SELECT count(*) FROM od),
    'overdueOne', (SELECT count(*) FROM od WHERE n=1),
    'overdueTwo', (SELECT count(*) FROM od WHERE n=2),
    'overdueThreePlus', (SELECT count(*) FROM od WHERE n>=3),
    'hours', coalesce((SELECT jsonb_agg(jsonb_build_object('h',h,'profit',round(profit,2)::text) ORDER BY h) FROM hourly),'[]'::jsonb),
    'earnings', coalesce((SELECT jsonb_agg(jsonb_build_object('d',d,'collected',round(collected,2)::text,'profit',round(profit,2)::text) ORDER BY d) FROM daily),'[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.tenant_dashboard_extras(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.tenant_dashboard_extras(uuid) TO authenticated;
