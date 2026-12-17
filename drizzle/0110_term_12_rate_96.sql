-- Plazo de 12 meses con tasa propia: 8% mensual = 96% anual simple (los demás plazos usan la tasa configurada).
-- Reemplaza en app_private.create_credit_application la validación de la tasa y el cálculo del interés.
DO $migration$
DECLARE
  v_sig constant regprocedure := 'app_private.create_credit_application(uuid,uuid,uuid,uuid,numeric,jsonb,uuid)'::regprocedure;
  v_def text := pg_get_functiondef(v_sig);
  v_new text;
BEGIN
  v_new := replace(v_def,
    '(p_quote_snapshot->>''annualRatePercent'')::numeric <> v_settings.annual_rate_percent',
    '(p_quote_snapshot->>''annualRatePercent'')::numeric <> (CASE WHEN (p_quote_snapshot->>''termMonths'')::integer = 12 THEN 96.000 ELSE v_settings.annual_rate_percent END)');
  v_new := replace(v_new,
    'v_interest := round(v_principal * v_settings.annual_rate_percent * ',
    'v_interest := round(v_principal * (CASE WHEN (p_quote_snapshot->>''termMonths'')::integer = 12 THEN 96.000 ELSE v_settings.annual_rate_percent END) * ');
  IF v_new = v_def OR position('THEN 96.000' in v_new) = 0 THEN RAISE EXCEPTION 'No se pudo aplicar la tasa del plazo de 12 meses'; END IF;
  EXECUTE v_new;
END
$migration$;

-- Habilitar el plazo de 12 meses.
UPDATE public.financing_settings SET allowed_terms = (SELECT array_agg(DISTINCT t ORDER BY t) FROM unnest(allowed_terms || 12) t) WHERE NOT (12 = ANY(allowed_terms));
