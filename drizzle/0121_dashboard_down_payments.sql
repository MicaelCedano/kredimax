-- Separa los pagos iniciales de los cobros de cuotas en el inicio (claves downPayments e installmentPayments).
-- Ganancia devengada: el interés de cada financiamiento se reparte parejo por día, desde el día que se creó
-- hasta su última cuota (no cuando se cobra). Más la mora cobrada (100%) el día que se cobra.
-- "invested" sigue siendo el capital; el inicio muestra capital + interés generado.
CREATE OR REPLACE FUNCTION public.tenant_dashboard_extras(p_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_today date:=(now() AT TIME ZONE 'America/Santo_Domingo')::date; v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL THEN RAISE EXCEPTION 'INVALID_REPORT_RANGE' USING ERRCODE='22023'; END IF;
  IF NOT app_private.has_tenant_permission(p_tenant_id,'reports.read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;

  WITH ratio AS (
    SELECT l.id AS loan_id, l.customer_id, l.principal,
      (l.created_at AT TIME ZONE 'America/Santo_Domingo')::date AS start_d,
      greatest((l.created_at AT TIME ZONE 'America/Santo_Domingo')::date, max(i.due_date)) AS end_d,
      greatest(0, sum(i.amount_due)+coalesce(cr.extra,0)-l.principal) AS interest
    FROM public.loans l JOIN public.installments i ON i.tenant_id=l.tenant_id AND i.loan_id=l.id
    LEFT JOIN LATERAL (SELECT sum(r.extra_amount) AS extra FROM public.loan_capital_reductions r JOIN public.payments pr ON pr.id=r.payment_id AND pr.tenant_id=r.tenant_id
      WHERE r.tenant_id=l.tenant_id AND r.loan_id=l.id AND pr.reversed_at IS NULL) cr ON true
    WHERE l.tenant_id=p_tenant_id AND l.status IN ('active','paid_off')
    GROUP BY l.id,l.customer_id,l.principal,l.created_at,cr.extra
  ), accrual AS (
    SELECT g::date AS d, sum(r.interest/(r.end_d-r.start_d+1)) AS profit_full,
      sum(r.interest/(r.end_d-r.start_d+1)) * CASE WHEN g::date=v_today THEN (extract(hour FROM now() AT TIME ZONE 'America/Santo_Domingo')+1)/24.0 ELSE 1 END AS profit
    FROM ratio r CROSS JOIN LATERAL generate_series(r.start_d, least(r.end_d, v_today), interval '1 day') g
    GROUP BY 1
  ), fees AS (
    SELECT (p.received_at AT TIME ZONE 'America/Santo_Domingo')::date AS d,
      extract(hour FROM p.received_at AT TIME ZONE 'America/Santo_Domingo')::int AS h,
      p.amount AS collected, coalesce(lf.fee,0) AS fee
    FROM public.payments p JOIN ratio r ON r.loan_id=p.loan_id
    LEFT JOIN LATERAL (SELECT sum(a.amount) AS fee FROM public.payment_late_fee_allocations a WHERE a.tenant_id=p.tenant_id AND a.payment_id=p.id) lf ON true
    WHERE p.tenant_id=p_tenant_id AND p.reversed_at IS NULL AND p.payment_type='installment'
  ), daily AS (
    SELECT d, sum(collected) AS collected, sum(fee) AS fee FROM fees GROUP BY d
  ), merged AS (
    SELECT coalesce(a.d,f.d) AS d, coalesce(f.collected,0) AS collected, coalesce(a.profit,0)+coalesce(f.fee,0) AS profit
    FROM accrual a FULL JOIN daily f ON f.d=a.d
  ), hourly AS (
    SELECT hh AS h, coalesce((SELECT profit_full FROM accrual WHERE d=v_today),0)/24.0
      + coalesce((SELECT sum(fee) FROM fees WHERE d=v_today AND h=hh),0) AS profit
    FROM generate_series(0,23) hh
  ), od AS (
    SELECT l.customer_id, count(*) AS n
    FROM public.installments i JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
    WHERE i.tenant_id=p_tenant_id AND l.status='active' AND i.status<>'waived'
      AND i.due_date<v_today AND i.amount_paid<i.amount_due
    GROUP BY l.customer_id
  )
  SELECT jsonb_build_object(
    'downPayments', coalesce((SELECT sum(p.amount) FROM public.payments p WHERE p.tenant_id=p_tenant_id AND p.reversed_at IS NULL AND p.payment_type='down_payment'),0)::text,
    'installmentPayments', coalesce((SELECT sum(p.amount) FROM public.payments p WHERE p.tenant_id=p_tenant_id AND p.reversed_at IS NULL AND p.payment_type='installment'),0)::text,
    'invested', coalesce((SELECT sum(principal) FROM ratio),0)::text,
    'overdueCustomers', (SELECT count(*) FROM od),
    'overdueOne', (SELECT count(*) FROM od WHERE n=1),
    'overdueTwo', (SELECT count(*) FROM od WHERE n=2),
    'overdueThreePlus', (SELECT count(*) FROM od WHERE n>=3),
    'hours', coalesce((SELECT jsonb_agg(jsonb_build_object('h',h,'profit',round(profit,2)::text) ORDER BY h) FROM hourly),'[]'::jsonb),
    'earnings', coalesce((SELECT jsonb_agg(jsonb_build_object('d',d,'collected',round(collected,2)::text,'profit',round(profit,2)::text) ORDER BY d) FROM merged),'[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.tenant_dashboard_extras(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.tenant_dashboard_extras(uuid) TO authenticated;
