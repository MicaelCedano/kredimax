-- Nivel del cliente para la app KrediMax Cliente. Solo la llave de servicio puede llamarla (el servidor
-- ya comprobó la sesión del cliente); no hay auth.uid(), por eso no usa customer_level_profile.
CREATE OR REPLACE FUNCTION public.portal_level_profile(p_customer_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_tenant uuid; v_terms jsonb; v_m jsonb; v_cur public.customer_levels%ROWTYPE; v_next public.customer_levels%ROWTYPE;
        v_completed integer; v_pct numeric; v_overdue integer; v_pending jsonb := '[]'; v_progress numeric; v_parts numeric[] := '{}';
BEGIN
  SELECT tenant_id INTO v_tenant FROM public.customers WHERE id=p_customer_id;
  IF v_tenant IS NULL THEN RETURN jsonb_build_object('programEnabled',false); END IF;
  v_terms := app_private.customer_financing_terms(v_tenant,p_customer_id,NULL);
  IF NOT COALESCE((v_terms->>'programEnabled')::boolean,false) THEN RETURN jsonb_build_object('programEnabled',false); END IF;
  v_m := app_private.customer_level_metrics(v_tenant,p_customer_id);
  SELECT * INTO v_cur FROM public.customer_levels WHERE tenant_id=v_tenant AND id=(v_terms->'level'->>'id')::uuid;
  SELECT * INTO v_next FROM public.customer_levels WHERE tenant_id=v_tenant AND active AND sort_order > v_cur.sort_order ORDER BY sort_order LIMIT 1;
  v_completed := (v_m->>'completedLoans')::integer; v_pct := (v_m->>'onTimePercent')::numeric; v_overdue := (v_m->>'overdueInstallments')::integer;
  IF v_next.id IS NOT NULL THEN
    IF v_next.required_completed_loans > 0 THEN
      v_parts := v_parts || least(1, v_completed::numeric / v_next.required_completed_loans);
      IF v_completed < v_next.required_completed_loans THEN
        v_pending := v_pending || to_jsonb(format('Completar %s financiamiento(s) más (llevas %s de %s)', v_next.required_completed_loans - v_completed, v_completed, v_next.required_completed_loans));
      END IF;
    END IF;
    IF v_next.required_on_time_percent > 0 THEN
      v_parts := v_parts || CASE WHEN v_pct IS NULL THEN 0 ELSE least(1, v_pct / v_next.required_on_time_percent) END;
      IF v_pct IS NULL OR v_pct < v_next.required_on_time_percent THEN
        v_pending := v_pending || to_jsonb(format('Llegar a %s%% de pagos puntuales (actual: %s)', v_next.required_on_time_percent::numeric(5,2), CASE WHEN v_pct IS NULL THEN 'sin historial' ELSE v_pct::numeric(5,2)::text||'%' END));
      END IF;
    END IF;
    IF v_overdue > 0 THEN v_pending := v_pending || to_jsonb(format('Ponerse al día: %s cuota(s) vencida(s)', v_overdue)); END IF;
    v_progress := CASE WHEN cardinality(v_parts)=0 THEN CASE WHEN v_overdue=0 THEN 100 ELSE 0 END
      ELSE round((SELECT avg(x) FROM unnest(v_parts) x) * 100) END;
  END IF;
  RETURN jsonb_build_object('programEnabled',true,'terms',v_terms,'metrics',v_m,
    'next', CASE WHEN v_next.id IS NULL THEN NULL ELSE jsonb_build_object(
      'level',jsonb_build_object('id',v_next.id,'name',v_next.name,'color',v_next.color,'icon',v_next.icon),
      'minDownPaymentPercent',v_next.min_down_payment_percent::numeric(6,2)::text,'creditLimit',v_next.max_credit_limit::numeric(14,2)::text,
      'progressPercent',v_progress,'pending',v_pending) END);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.portal_level_profile(uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.portal_level_profile(uuid) TO service_role;
