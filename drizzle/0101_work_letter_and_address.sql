-- Work letter (carta de trabajo) as a private customer document, plus the customer's workplace address.
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS work_address text;--> statement-breakpoint
ALTER TABLE public.customer_documents DROP CONSTRAINT customer_documents_type_check;--> statement-breakpoint
ALTER TABLE public.customer_documents ADD CONSTRAINT customer_documents_type_check CHECK (document_type IN ('cedula','carta_trabajo','contrato_firmado'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.register_customer_document(
  p_application_id uuid,p_document_type text,p_storage_path text,p_content_type text,p_size_bytes integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid:=(SELECT auth.uid()); v_app public.credit_applications%ROWTYPE; v_months integer; v_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_document_type NOT IN ('cedula','carta_trabajo','contrato_firmado') OR p_storage_path IS NULL OR length(p_storage_path)>500
    OR p_content_type NOT IN ('application/pdf','image/jpeg','image/png','image/webp') OR p_size_bytes IS NULL OR p_size_bytes NOT BETWEEN 1 AND 10000000 THEN
    RAISE EXCEPTION 'INVALID_DOCUMENT' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_app FROM public.credit_applications WHERE id=p_application_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'APPLICATION_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  IF NOT app_private.has_branch_permission(v_app.tenant_id,v_app.branch_id,
      CASE WHEN p_document_type IN ('cedula','carta_trabajo') THEN 'customers.write' ELSE 'financing.activate' END) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF v_app.document_consent_at IS NULL THEN RAISE EXCEPTION 'CONSENT_REQUIRED' USING ERRCODE='22023'; END IF;
  IF split_part(p_storage_path,'/',1)<>v_app.tenant_id::text OR split_part(p_storage_path,'/',2)<>v_app.customer_id::text
    OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='customer-documents' AND o.name=p_storage_path) THEN
    RAISE EXCEPTION 'DOCUMENT_NOT_UPLOADED' USING ERRCODE='22023';
  END IF;
  SELECT document_retention_months INTO v_months FROM public.tenants WHERE id=v_app.tenant_id;
  INSERT INTO public.customer_documents(tenant_id,customer_id,application_id,storage_path,document_type,content_type,size_bytes,
      uploaded_by,consent_at,consent_text_version,retention_until)
    VALUES(v_app.tenant_id,v_app.customer_id,v_app.id,p_storage_path,p_document_type,p_content_type,p_size_bytes,
      v_user,v_app.document_consent_at,v_app.document_consent_version,
      CASE WHEN v_months IS NULL THEN NULL ELSE (current_date+make_interval(months=>v_months))::date END)
    RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(tenant_id,branch_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_app.tenant_id,v_app.branch_id,v_user,'customer_document.uploaded','customer_document',v_id,
      jsonb_build_object('applicationId',v_app.id,'documentType',p_document_type,'sizeBytes',p_size_bytes));
  RETURN v_id;
END $$;
