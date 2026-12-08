-- Collection log: what was done with a customer and when to follow up. It never changes money.
CREATE TABLE public.collection_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('call','whatsapp','visit','note')),
  note text NOT NULL CHECK (length(btrim(note)) BETWEEN 1 AND 500),
  follow_up_date date,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed_at timestamptz,
  FOREIGN KEY (tenant_id,customer_id) REFERENCES public.customers(tenant_id,id)
);
CREATE INDEX collection_activities_customer_idx ON public.collection_activities(tenant_id,customer_id,created_at DESC);
ALTER TABLE public.collection_activities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.collection_activities FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.collection_activities TO authenticated;
CREATE POLICY collection_activities_read ON public.collection_activities FOR SELECT TO authenticated USING (
  EXISTS(SELECT 1 FROM public.customers c WHERE c.tenant_id=collection_activities.tenant_id AND c.id=collection_activities.customer_id
    AND app_private.has_branch_permission(c.tenant_id,c.branch_id,'payments.read'))
);
--> statement-breakpoint
CREATE FUNCTION app_private.record_collection_activity(p_tenant_id uuid,p_customer_id uuid,p_kind text,p_note text,p_follow_up date)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_name text;
  v_today date := (now() AT TIME ZONE 'America/Santo_Domingo')::date;
BEGIN
  IF v_actor IS NULL THEN RETURN 'forbidden'; END IF;
  PERFORM 1 FROM public.customers c
  WHERE c.tenant_id=p_tenant_id AND c.id=p_customer_id
    AND app_private.has_branch_permission(c.tenant_id,c.branch_id,'payments.record')
  FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'forbidden'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('call','whatsapp','visit','note') THEN RETURN 'invalid_kind'; END IF;
  IF p_note IS NULL OR length(btrim(p_note)) NOT BETWEEN 1 AND 500 THEN RETURN 'invalid_note'; END IF;
  IF p_follow_up IS NOT NULL AND (p_follow_up<v_today OR p_follow_up>v_today+90) THEN RETURN 'invalid_date'; END IF;

  -- The newest entry decides what is pending, so earlier follow-ups are closed.
  UPDATE public.collection_activities SET closed_at=clock_timestamp()
  WHERE tenant_id=p_tenant_id AND customer_id=p_customer_id AND follow_up_date IS NOT NULL AND closed_at IS NULL;

  SELECT left(coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),u.email,'Usuario registrado'),200)
    INTO v_name FROM auth.users u WHERE u.id=v_actor;
  INSERT INTO public.collection_activities(tenant_id,customer_id,kind,note,follow_up_date,created_by,created_by_name)
    VALUES(p_tenant_id,p_customer_id,p_kind,btrim(p_note),p_follow_up,v_actor,coalesce(v_name,'Usuario registrado'));
  RETURN 'saved';
END $$;
CREATE FUNCTION public.record_collection_activity(p_tenant_id uuid,p_customer_id uuid,p_kind text,p_note text,p_follow_up date)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT app_private.record_collection_activity(p_tenant_id,p_customer_id,p_kind,p_note,p_follow_up);
$$;
REVOKE ALL ON FUNCTION app_private.record_collection_activity(uuid,uuid,text,text,date),
  public.record_collection_activity(uuid,uuid,text,text,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.record_collection_activity(uuid,uuid,text,text,date),
  public.record_collection_activity(uuid,uuid,text,text,date) TO authenticated;
--> statement-breakpoint
-- Same signature as 0095; adds the follow_up filter (due today or late) and the pending date per row.
CREATE OR REPLACE FUNCTION public.customer_collection_page(
  p_tenant_id uuid,p_search text DEFAULT '',p_status text DEFAULT '',p_branch_id uuid DEFAULT NULL,
  p_from date DEFAULT NULL,p_to date DEFAULT NULL,p_page integer DEFAULT 1,p_page_size integer DEFAULT 25,p_seller text DEFAULT ''
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR NOT app_private.has_tenant_permission(p_tenant_id,'payments.read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('','balance','current','due','overdue','settled','none','promise_today','promise_broken','follow_up')
    OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 100000 OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 100
    OR length(coalesce(p_search,''))>100 OR (p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to)
    THEN RAISE EXCEPTION 'INVALID_FILTER' USING ERRCODE='22023'; END IF;
  IF p_seller IS NULL OR (p_seller NOT IN ('','unassigned') AND p_seller !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'INVALID_SELLER' USING ERRCODE='22023';
  END IF;
  WITH scope AS MATERIALIZED (
    SELECT a.*,pr.status AS promise_status,pr.amount AS promise_amount,pr.promised_date,
      coalesce(a.balance>0 AND pr.status='pending' AND pr.promised_date=(now() AT TIME ZONE 'America/Santo_Domingo')::date,false) AS promise_today,
      coalesce(a.balance>0 AND pr.status='broken',false) AS promise_broken,
      fu.follow_up_date,
      coalesce(fu.follow_up_date<=(now() AT TIME ZONE 'America/Santo_Domingo')::date,false) AS follow_up_due
    FROM public.customer_collection_accounts a
    LEFT JOIN LATERAL (
      SELECT g.follow_up_date FROM public.collection_activities g
      WHERE g.tenant_id=a.tenant_id AND g.customer_id=a.customer_id AND g.follow_up_date IS NOT NULL AND g.closed_at IS NULL
      ORDER BY g.created_at DESC,g.id DESC LIMIT 1
    ) fu ON true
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
      OR (p_status='follow_up' AND follow_up_due)
  ), page_rows AS (
    SELECT * FROM filtered ORDER BY overdue_days DESC,balance DESC,full_name,customer_id LIMIT p_page_size OFFSET (p_page-1)*p_page_size
  )
  SELECT jsonb_build_object('count',(SELECT count(*) FROM filtered),'counts',
    (SELECT jsonb_build_object('all',count(*),'balance',count(*) FILTER(WHERE balance>0),
      'current',count(*) FILTER(WHERE collection_status='current'),'due',count(*) FILTER(WHERE collection_status='due'),
      'overdue',count(*) FILTER(WHERE collection_status='overdue'),'settled',count(*) FILTER(WHERE collection_status='settled'),
      'none',count(*) FILTER(WHERE collection_status='none'),
      'promise_today',count(*) FILTER(WHERE promise_today),'promise_broken',count(*) FILTER(WHERE promise_broken),
      'follow_up',count(*) FILTER(WHERE follow_up_due)) FROM scope),
    'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',customer_id,'name',full_name,'identity',identity_number,'phone',phone,
      'sellerId',created_by,'sellerName',created_by_name,'branch',branch_name,'photoUpdatedAt',photo_updated_at,'status',collection_status,'activeLoans',active_loans,'paidLoans',paid_loans,
      'balance',balance::text,'overdueBalance',overdue_balance::text,'todayBalance',today_balance::text,
      'pendingInstallments',pending_installments,'overdueInstallments',overdue_installments,'overdueDays',overdue_days,'nextDueDate',next_due_date,
      'promiseStatus',promise_status,'promiseAmount',promise_amount::text,'promiseDate',promised_date,'followUpDate',follow_up_date)
      ORDER BY overdue_days DESC,balance DESC,full_name,customer_id),'[]'::jsonb) FROM page_rows)) INTO v_result;
  RETURN v_result;
END $$;
