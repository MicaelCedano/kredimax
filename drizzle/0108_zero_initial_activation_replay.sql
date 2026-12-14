-- Reintento idempotente de una entrega con inicial en cero (nivel Diamante).
-- Una entrega con inicial 0 no crea pago, así que la llave de idempotencia no quedaba guardada en ningún sitio:
-- si la activación se confirmaba pero la respuesta se perdía, reintentar con la misma llave fallaba con
-- LOAN_NOT_APPROVED. Ahora la llave se guarda en el registro de auditoría de la activación y, al reintentar,
-- se valida contra lo ya hecho (mismas reglas que el reintento con pago) y se devuelve el mismo resultado.
-- Solo cambia la función de activación; no toca datos.
DO $migration$
DECLARE
  v_signature regprocedure := 'app_private.activate_approved_loan(uuid,text,text,uuid,text,boolean,date)'::regprocedure;
  v_source text := pg_get_functiondef(v_signature);
  v_old text; v_new text;
BEGIN
  -- 1) Guardar la llave en la auditoría de la activación sin inicial
  v_old := E'''deliveryDate'',p_delivery_date));\n    RETURN NULL;\n';
  v_new := E'''deliveryDate'',p_delivery_date,''idempotencyKey'',p_idempotency_key));\n    RETURN NULL;\n';
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing zero-initial audit anchor'; END IF;
  v_source := replace(v_source, v_old, v_new);

  -- 2) Reintento con la misma llave: devolver el resultado ya confirmado
  v_old := E'  IF v_loan.status<>''approved'' THEN RAISE EXCEPTION ''LOAN_NOT_APPROVED'' USING ERRCODE=''22023''; END IF;\n';
  v_new := E'  IF v_loan.down_payment=0 AND v_loan.status<>''approved'' AND EXISTS(SELECT 1 FROM public.audit_logs a\n'
    || E'      WHERE a.tenant_id=v_loan.tenant_id AND a.action=''loan.activated'' AND a.entity_type=''loan'' AND a.entity_id=p_loan_id\n'
    || E'        AND a.metadata->>''idempotencyKey''=p_idempotency_key::text) THEN\n'
    || E'    IF v_loan.status<>''active''\n'
    || E'      OR NOT EXISTS(SELECT 1 FROM public.credit_contracts c WHERE c.tenant_id=v_loan.tenant_id AND c.id=v_loan.contract_id\n'
    || E'        AND c.document_path=btrim(p_signed_document_path) AND c.signed_by=v_user_id\n'
    || E'        AND c.contract_evidence_attested AND c.contract_evidence_attested_by=v_user_id AND c.contract_evidence_attested_at IS NOT NULL)\n'
    || E'      OR v_loan.delivered_at<>p_delivery_date OR v_loan.delivered_by<>v_user_id THEN\n'
    || E'      RAISE EXCEPTION ''IDEMPOTENCY_KEY_REUSED'' USING ERRCODE=''22023'';\n'
    || E'    END IF;\n'
    || E'    RETURN NULL;\n'
    || E'  END IF;\n'
    || v_old;
  IF (length(v_source) - length(replace(v_source, v_old, ''))) <> length(v_old) THEN RAISE EXCEPTION 'Missing approved-status guard anchor'; END IF;
  v_source := replace(v_source, v_old, v_new);

  EXECUTE v_source;
END $migration$;
