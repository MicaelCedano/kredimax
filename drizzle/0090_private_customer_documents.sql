-- Private customer documents (cedula, signed contract) in a private Supabase Storage bucket.
-- Consent is recorded on the application when the customer applies. Retention is configurable per tenant
-- (NULL = pending definition; it never blocks uploads).
ALTER TABLE public.tenants ADD COLUMN document_retention_months integer
  CHECK (document_retention_months IS NULL OR document_retention_months BETWEEN 1 AND 1200);--> statement-breakpoint
ALTER TABLE public.tenants ADD COLUMN require_registered_contract boolean NOT NULL DEFAULT false;--> statement-breakpoint
-- Tenants that already exist (production has no real data yet) enforce it from the start; test fixtures create tenants with false.
UPDATE public.tenants SET require_registered_contract=true;--> statement-breakpoint
ALTER TABLE public.credit_applications
  ADD COLUMN document_consent_at timestamptz,
  ADD COLUMN document_consent_by uuid REFERENCES auth.users(id),
  ADD COLUMN document_consent_version text,
  ADD CONSTRAINT credit_applications_document_consent_complete CHECK (
    (document_consent_at IS NULL AND document_consent_by IS NULL AND document_consent_version IS NULL)
    OR (document_consent_at IS NOT NULL AND document_consent_by IS NOT NULL AND document_consent_version IS NOT NULL));--> statement-breakpoint
ALTER TABLE public.customer_documents
  ADD COLUMN application_id uuid REFERENCES public.credit_applications(id),
  ADD COLUMN content_type text,
  ADD COLUMN size_bytes integer,
  ADD COLUMN uploaded_by uuid REFERENCES auth.users(id),
  ADD COLUMN consent_text_version text,
  ADD CONSTRAINT customer_documents_type_check CHECK (document_type IN ('cedula','contrato_firmado')),
  ADD CONSTRAINT customer_documents_storage_path_uidx UNIQUE (storage_path);--> statement-breakpoint
-- The legacy write policy stays but is inert: no write privileges remain for API roles (REVOKE below).
REVOKE INSERT,UPDATE,DELETE ON public.customer_documents FROM PUBLIC,anon,authenticated;--> statement-breakpoint

CREATE FUNCTION public.record_application_document_consent(p_application_id uuid,p_version text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid:=(SELECT auth.uid()); v_app public.credit_applications%ROWTYPE; v_at timestamptz;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_version IS NULL OR length(btrim(p_version)) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'INVALID_CONSENT' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_app FROM public.credit_applications WHERE id=p_application_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'APPLICATION_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  IF NOT (app_private.has_branch_permission(v_app.tenant_id,v_app.branch_id,'financing.write')
       OR app_private.has_branch_permission(v_app.tenant_id,v_app.branch_id,'financing.activate')) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF v_app.document_consent_at IS NOT NULL THEN RETURN v_app.document_consent_at; END IF;
  v_at:=clock_timestamp();
  UPDATE public.credit_applications SET document_consent_at=v_at,document_consent_by=v_user,document_consent_version=btrim(p_version) WHERE id=v_app.id;
  INSERT INTO public.audit_logs(tenant_id,branch_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(v_app.tenant_id,v_app.branch_id,v_user,'application.document_consent_recorded','credit_application',v_app.id,
      jsonb_build_object('version',btrim(p_version)));
  RETURN v_at;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.record_application_document_consent(uuid,text) FROM PUBLIC,anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.record_application_document_consent(uuid,text) TO authenticated;--> statement-breakpoint

CREATE FUNCTION public.register_customer_document(
  p_application_id uuid,p_document_type text,p_storage_path text,p_content_type text,p_size_bytes integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid:=(SELECT auth.uid()); v_app public.credit_applications%ROWTYPE; v_months integer; v_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_document_type NOT IN ('cedula','contrato_firmado') OR p_storage_path IS NULL OR length(p_storage_path)>500
    OR p_content_type NOT IN ('application/pdf','image/jpeg','image/png','image/webp') OR p_size_bytes IS NULL OR p_size_bytes NOT BETWEEN 1 AND 10000000 THEN
    RAISE EXCEPTION 'INVALID_DOCUMENT' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_app FROM public.credit_applications WHERE id=p_application_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'APPLICATION_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  IF NOT app_private.has_branch_permission(v_app.tenant_id,v_app.branch_id,
      CASE WHEN p_document_type='cedula' THEN 'customers.write' ELSE 'financing.activate' END) THEN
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
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.register_customer_document(uuid,text,text,text,integer) FROM PUBLIC,anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.register_customer_document(uuid,text,text,text,integer) TO authenticated;--> statement-breakpoint

-- A contract's document reference must point to a registered signed-contract upload of the same customer,
-- so calling the activation RPC directly cannot skip the file upload.
CREATE FUNCTION app_private.require_registered_contract_document() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.document_path IS NOT NULL AND NEW.document_path IS DISTINCT FROM OLD.document_path
    AND EXISTS(SELECT 1 FROM public.tenants t WHERE t.id=NEW.tenant_id AND t.require_registered_contract)
    AND NOT EXISTS(SELECT 1 FROM public.customer_documents d WHERE d.tenant_id=NEW.tenant_id AND d.customer_id=NEW.customer_id
      AND d.document_type='contrato_firmado' AND d.storage_path=NEW.document_path) THEN
    RAISE EXCEPTION 'INVALID_ACTIVATION_EVIDENCE' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.require_registered_contract_document() FROM PUBLIC,anon,authenticated;--> statement-breakpoint
CREATE TRIGGER credit_contracts_require_registered_document BEFORE UPDATE OF document_path ON public.credit_contracts
  FOR EACH ROW EXECUTE FUNCTION app_private.require_registered_contract_document();--> statement-breakpoint

-- Storage objects exist only where the Supabase Storage service is installed (not in the minimal local stack).
DO $storage$
BEGIN
  IF to_regclass('storage.objects') IS NULL OR to_regclass('storage.buckets') IS NULL THEN RETURN; END IF;
  INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    VALUES('customer-documents','customer-documents',false,10000000,ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
    ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=10000000,allowed_mime_types=EXCLUDED.allowed_mime_types;
  EXECUTE $p$CREATE POLICY customer_documents_objects_read ON storage.objects FOR SELECT TO authenticated
    USING(bucket_id='customer-documents' AND EXISTS(SELECT 1 FROM public.customers c
      WHERE c.tenant_id::text=(storage.foldername(name))[1] AND c.id::text=(storage.foldername(name))[2]
        AND app_private.has_branch_permission(c.tenant_id,c.branch_id,'customers.read')))$p$;
  -- Uploads require an application of the same customer with recorded consent.
  EXECUTE $p$CREATE POLICY customer_documents_objects_insert ON storage.objects FOR INSERT TO authenticated
    WITH CHECK(bucket_id='customer-documents' AND owner_id=(SELECT auth.uid())::text AND EXISTS(SELECT 1 FROM public.credit_applications a
      WHERE a.tenant_id::text=(storage.foldername(name))[1] AND a.customer_id::text=(storage.foldername(name))[2]
        AND a.document_consent_at IS NOT NULL
        AND (app_private.has_branch_permission(a.tenant_id,a.branch_id,'customers.write')
          OR app_private.has_branch_permission(a.tenant_id,a.branch_id,'financing.activate'))))$p$;
  -- Lets the uploader remove an object whose registration failed; registered documents can never be deleted by API roles.
  EXECUTE $p$CREATE POLICY customer_documents_objects_delete_unregistered ON storage.objects FOR DELETE TO authenticated
    USING(bucket_id='customer-documents' AND owner_id=(SELECT auth.uid())::text
      AND NOT EXISTS(SELECT 1 FROM public.customer_documents d WHERE d.storage_path=name))$p$;
END
$storage$;
