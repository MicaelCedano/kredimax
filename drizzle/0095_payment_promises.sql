-- A promise records what a customer said they would pay. It never changes installments,
-- balances or collection status; kept/broken is always derived from real payments.
CREATE TABLE public.payment_promises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id uuid NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount>0),
  promised_date date NOT NULL,
  note text CHECK (length(note)<=500),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES auth.users(id),
  FOREIGN KEY (tenant_id,customer_id) REFERENCES public.customers(tenant_id,id),
  CHECK ((cancelled_at IS NULL) = (cancelled_by IS NULL))
);
CREATE INDEX payment_promises_customer_idx ON public.payment_promises(tenant_id,customer_id,created_at DESC);
ALTER TABLE public.payment_promises ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_promises FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.payment_promises TO authenticated;
CREATE POLICY payment_promises_read ON public.payment_promises FOR SELECT TO authenticated USING (
  EXISTS(SELECT 1 FROM public.customers c WHERE c.tenant_id=payment_promises.tenant_id AND c.id=payment_promises.customer_id
    AND app_private.has_branch_permission(c.tenant_id,c.branch_id,'payments.read'))
);
--> statement-breakpoint
-- Only installment payments made after the promise and up to the promised day count.
-- Reversed payments drop out, so a reversal reopens or breaks the promise.
CREATE VIEW public.payment_promise_status WITH (security_invoker=true) AS
SELECT p.*,paid.amount AS paid_amount,
  CASE WHEN p.cancelled_at IS NOT NULL THEN 'cancelled'
    WHEN paid.amount>=p.amount THEN 'kept'
    WHEN p.promised_date<(now() AT TIME ZONE 'America/Santo_Domingo')::date THEN 'broken'
    ELSE 'pending' END AS status
FROM public.payment_promises p
CROSS JOIN LATERAL (
  SELECT coalesce(sum(m.amount),0)::numeric(14,2) AS amount
  FROM public.loans l
  JOIN public.payments m ON m.tenant_id=l.tenant_id AND m.loan_id=l.id
  WHERE l.tenant_id=p.tenant_id AND l.customer_id=p.customer_id
    AND m.payment_type='installment' AND m.reversed_at IS NULL
    AND m.received_at>=p.created_at
    AND (m.received_at AT TIME ZONE 'America/Santo_Domingo')::date<=p.promised_date
) paid;
REVOKE ALL ON public.payment_promise_status FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.payment_promise_status TO authenticated;
--> statement-breakpoint
CREATE FUNCTION app_private.record_payment_promise(p_tenant_id uuid,p_customer_id uuid,p_amount numeric,p_date date,p_note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_branch uuid;
  v_balance numeric;
  v_name text;
  v_id uuid;
  v_today date := (now() AT TIME ZONE 'America/Santo_Domingo')::date;
BEGIN
  IF v_actor IS NULL THEN RETURN 'forbidden'; END IF;
  -- The customer row lock serializes two users recording a promise at the same time.
  SELECT c.branch_id INTO v_branch FROM public.customers c
  WHERE c.tenant_id=p_tenant_id AND c.id=p_customer_id
    AND app_private.has_branch_permission(c.tenant_id,c.branch_id,'payments.record')
  FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'forbidden'; END IF;
  IF p_date IS NULL OR p_date<v_today OR p_date>v_today+90 THEN RETURN 'invalid_date'; END IF;
  IF p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) THEN RETURN 'invalid_amount'; END IF;
  IF length(btrim(p_note))>500 THEN RETURN 'invalid_note'; END IF;

  SELECT coalesce(sum(greatest(0,i.amount_due-i.amount_paid)),0) INTO v_balance
  FROM public.loans l JOIN public.installments i ON i.tenant_id=l.tenant_id AND i.loan_id=l.id
  WHERE l.tenant_id=p_tenant_id AND l.customer_id=p_customer_id AND l.status='active' AND i.status<>'waived';
  -- Open late fees are collected by the same payments, so they can be promised too.
  SELECT v_balance+coalesce(sum(greatest(0,f.amount-f.amount_paid-f.waived_amount)),0) INTO v_balance
  FROM public.late_fees f JOIN public.loans l ON l.tenant_id=f.tenant_id AND l.id=f.loan_id
  WHERE l.tenant_id=p_tenant_id AND l.customer_id=p_customer_id AND l.status='active' AND f.status='open';
  IF v_balance<=0 THEN RETURN 'no_balance'; END IF;
  IF p_amount>v_balance THEN RETURN 'exceeds_balance'; END IF;

  -- A new promise replaces the pending one; kept and broken promises stay as history.
  UPDATE public.payment_promises SET cancelled_at=clock_timestamp(),cancelled_by=v_actor
  WHERE id IN (SELECT s.id FROM public.payment_promise_status s
    WHERE s.tenant_id=p_tenant_id AND s.customer_id=p_customer_id AND s.status='pending');

  SELECT left(coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),u.email,'Usuario registrado'),200)
    INTO v_name FROM auth.users u WHERE u.id=v_actor;
  INSERT INTO public.payment_promises(tenant_id,customer_id,amount,promised_date,note,created_by,created_by_name)
    VALUES(p_tenant_id,p_customer_id,p_amount,p_date,nullif(btrim(p_note),''),v_actor,coalesce(v_name,'Usuario registrado'))
    RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(tenant_id,branch_id,actor_id,action,entity_type,entity_id,metadata)
    VALUES(p_tenant_id,v_branch,v_actor,'payment_promise.recorded','payment_promise',v_id,
      jsonb_build_object('customerId',p_customer_id,'amount',p_amount,'promisedDate',p_date));
  RETURN 'saved';
END $$;
CREATE FUNCTION public.record_payment_promise(p_tenant_id uuid,p_customer_id uuid,p_amount numeric,p_date date,p_note text)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT app_private.record_payment_promise(p_tenant_id,p_customer_id,p_amount,p_date,p_note);
$$;
REVOKE ALL ON FUNCTION app_private.record_payment_promise(uuid,uuid,numeric,date,text),
  public.record_payment_promise(uuid,uuid,numeric,date,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.record_payment_promise(uuid,uuid,numeric,date,text),
  public.record_payment_promise(uuid,uuid,numeric,date,text) TO authenticated;
--> statement-breakpoint
-- Same signature as 0077; adds the promise_today/promise_broken filters and the latest promise per row.
-- Only the latest non-cancelled promise counts, and only while the customer still owes money.
CREATE OR REPLACE FUNCTION public.customer_collection_page(
  p_tenant_id uuid,p_search text DEFAULT '',p_status text DEFAULT '',p_branch_id uuid DEFAULT NULL,
  p_from date DEFAULT NULL,p_to date DEFAULT NULL,p_page integer DEFAULT 1,p_page_size integer DEFAULT 25,p_seller text DEFAULT ''
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR NOT app_private.has_tenant_permission(p_tenant_id,'payments.read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('','balance','current','due','overdue','settled','none','promise_today','promise_broken')
    OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 100000 OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 100
    OR length(coalesce(p_search,''))>100 OR (p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to)
    THEN RAISE EXCEPTION 'INVALID_FILTER' USING ERRCODE='22023'; END IF;
  IF p_seller IS NULL OR (p_seller NOT IN ('','unassigned') AND p_seller !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'INVALID_SELLER' USING ERRCODE='22023';
  END IF;
  WITH scope AS MATERIALIZED (
    SELECT a.*,pr.status AS promise_status,pr.amount AS promise_amount,pr.promised_date,
      coalesce(a.balance>0 AND pr.status='pending' AND pr.promised_date=(now() AT TIME ZONE 'America/Santo_Domingo')::date,false) AS promise_today,
      coalesce(a.balance>0 AND pr.status='broken',false) AS promise_broken
    FROM public.customer_collection_accounts a
    LEFT JOIN LATERAL (
      SELECT s.status,s.amount,s.promised_date FROM public.payment_promise_status s
      WHERE s.tenant_id=a.tenant_id AND s.customer_id=a.customer_id AND s.cancelled_at IS NULL
      ORDER BY s.created_at DESC,s.id DESC LIMIT 1
    ) pr ON true
    WHERE a.tenant_id=p_tenant_id
      AND (p_seller='' OR (p_seller='unassigned' AND a.created_by IS NULL) OR a.created_by::text=lower(p_seller))
      AND (p_branch_id IS NULL OR a.branch_id=p_branch_id)
      AND (p_from IS NULL OR a.next_due_date>=p_from) AND (p_to IS NULL OR a.next_due_date<=p_to)
      AND (coalesce(btrim(p_search),'')='' OR a.full_name ILIKE '%'||btrim(p_search)||'%'
        OR a.identity_number ILIKE '%'||btrim(p_search)||'%' OR a.phone ILIKE '%'||btrim(p_search)||'%'
        OR (regexp_replace(p_search,'[^0-9]','','g')<>'' AND
          (regexp_replace(coalesce(a.identity_number,''),'[^0-9]','','g') LIKE '%'||regexp_replace(p_search,'[^0-9]','','g')||'%'
          OR regexp_replace(coalesce(a.phone,''),'[^0-9]','','g') LIKE '%'||regexp_replace(p_search,'[^0-9]','','g')||'%')))
  ), filtered AS (
    SELECT * FROM scope WHERE p_status='' OR (p_status='balance' AND balance>0) OR collection_status=p_status
      OR (p_status='promise_today' AND promise_today) OR (p_status='promise_broken' AND promise_broken)
  ), page_rows AS (
    SELECT * FROM filtered ORDER BY overdue_days DESC,balance DESC,full_name,customer_id LIMIT p_page_size OFFSET (p_page-1)*p_page_size
  )
  SELECT jsonb_build_object('count',(SELECT count(*) FROM filtered),'counts',
    (SELECT jsonb_build_object('all',count(*),'balance',count(*) FILTER(WHERE balance>0),
      'current',count(*) FILTER(WHERE collection_status='current'),'due',count(*) FILTER(WHERE collection_status='due'),
      'overdue',count(*) FILTER(WHERE collection_status='overdue'),'settled',count(*) FILTER(WHERE collection_status='settled'),
      'none',count(*) FILTER(WHERE collection_status='none'),
      'promise_today',count(*) FILTER(WHERE promise_today),'promise_broken',count(*) FILTER(WHERE promise_broken)) FROM scope),
    'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',customer_id,'name',full_name,'identity',identity_number,'phone',phone,
      'sellerId',created_by,'sellerName',created_by_name,'branch',branch_name,'photoUpdatedAt',photo_updated_at,'status',collection_status,'activeLoans',active_loans,'paidLoans',paid_loans,
      'balance',balance::text,'overdueBalance',overdue_balance::text,'todayBalance',today_balance::text,
      'pendingInstallments',pending_installments,'overdueInstallments',overdue_installments,'overdueDays',overdue_days,'nextDueDate',next_due_date,
      'promiseStatus',promise_status,'promiseAmount',promise_amount::text,'promiseDate',promised_date)
      ORDER BY overdue_days DESC,balance DESC,full_name,customer_id),'[]'::jsonb) FROM page_rows)) INTO v_result;
  RETURN v_result;
END $$;
