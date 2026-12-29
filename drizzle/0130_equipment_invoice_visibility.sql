-- La solicitud solo la ve quien la creó o un administrador (0080), pero el financiamiento lo ve toda la sucursal.
-- Sin esto, un vendedor vería «falta la factura» en financiamientos de otros aunque la factura exista.
-- La función solo responde sí o no, y solo a quien puede consultar ese financiamiento; no revela la solicitud.
CREATE FUNCTION app_private.loan_has_equipment_invoice(p_loan_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.loans l
    JOIN public.credit_application_events e ON e.tenant_id=l.tenant_id AND e.to_status='approved' AND e.metadata->>'loanId'=l.id::text
    JOIN public.customer_documents d ON d.tenant_id=l.tenant_id AND d.application_id=e.application_id AND d.document_type='factura_equipo'
    WHERE l.id=p_loan_id AND app_private.has_branch_permission(l.tenant_id,l.branch_id,'financing.read'))
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.loan_has_equipment_invoice(uuid) FROM PUBLIC,anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.loan_has_equipment_invoice(uuid) TO authenticated;
--> statement-breakpoint
-- application_id sigue saliendo solo para quien puede ver la solicitud.
CREATE OR REPLACE VIEW public.loan_equipment_invoices WITH (security_invoker=true) AS
  SELECT l.id AS loan_id,l.tenant_id,l.status,l.created_at,a.application_id,
    app_private.loan_has_equipment_invoice(l.id) AS has_invoice
  FROM public.loans l
  LEFT JOIN LATERAL (SELECT e.application_id FROM public.credit_application_events e
    WHERE e.tenant_id=l.tenant_id AND e.to_status='approved' AND e.metadata->>'loanId'=l.id::text
    ORDER BY e.created_at DESC LIMIT 1) a ON true;
