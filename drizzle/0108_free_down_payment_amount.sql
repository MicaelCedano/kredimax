-- Inicial escrito como monto en pesos (ej. RD$30,000 de un equipo de RD$45,000).
-- El monto manda: debe ser menor que el precio y al menos el mínimo (el del nivel del cliente, o 30% / el porcentaje configurado si es menor).
-- El porcentaje guardado en la solicitud es solo informativo (hasta 3 decimales), por eso se acepta una diferencia mínima entre el monto y el porcentaje.
DO $migration$
DECLARE
  v_signature regprocedure := 'app_private.create_credit_application(uuid,uuid,uuid,uuid,numeric,jsonb,uuid)'::regprocedure;
  v_source text := pg_get_functiondef(v_signature);
  v_old text; v_new text;
BEGIN
  v_old := '((coalesce((v_terms->>''programEnabled'')::boolean,false) AND ((p_quote_snapshot->>''downPaymentPercent'')::numeric < (v_terms->>''effectiveMinDownPaymentPercent'')::numeric OR (p_quote_snapshot->>''downPaymentPercent'')::numeric > 99.99)) OR (NOT coalesce((v_terms->>''programEnabled'')::boolean,false) AND (p_quote_snapshot->>''downPaymentPercent'')::numeric NOT IN (30.00,35.00,40.00,45.00,50.00,55.00,60.00,65.00,70.00,75.00,80.00,v_settings.down_payment_percent)))';
  v_new := '((p_quote_snapshot->>''downPayment'')::numeric >= v_sale_price OR (p_quote_snapshot->>''downPayment'')::numeric < CASE WHEN coalesce((v_terms->>''programEnabled'')::boolean,false) THEN coalesce((v_terms->>''minDownPayment'')::numeric,0) ELSE round(v_sale_price * least(30.00,v_settings.down_payment_percent) / 100,2) END)';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing down payment guard'; END IF;
  v_source := replace(v_source, v_old, v_new);

  v_old := 'v_down_payment := round(v_sale_price * (p_quote_snapshot->>''downPaymentPercent'')::numeric / 100,2);';
  v_new := 'v_down_payment := CASE WHEN abs((p_quote_snapshot->>''downPayment'')::numeric - round(v_sale_price * (p_quote_snapshot->>''downPaymentPercent'')::numeric / 100,2)) <= v_sale_price * 0.000005 + 0.01 THEN (p_quote_snapshot->>''downPayment'')::numeric ELSE round(v_sale_price * (p_quote_snapshot->>''downPaymentPercent'')::numeric / 100,2) END;';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing down payment calculation'; END IF;
  v_source := replace(v_source, v_old, v_new);
  EXECUTE v_source;
END $migration$;
