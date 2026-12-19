-- Corrección 0123: el rango de la próxima cuota cuenta solo cuotas con saldo (una cuota pagada con mora abierta no debe ocultar la siguiente).
CREATE OR REPLACE FUNCTION public.tenant_open_installment_page(p_tenant_id uuid,p_page integer DEFAULT 1,p_page_size integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_total integer; v_rows jsonb; v_today date := (now() AT TIME ZONE 'America/Santo_Domingo')::date;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE='42501'; END IF;
  IF p_tenant_id IS NULL OR p_page IS NULL OR p_page < 1 OR p_page > 100000
    OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION 'INVALID_PAGE' USING ERRCODE='22023';
  END IF;
  IF NOT app_private.has_tenant_permission(p_tenant_id,'payments.read') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  SELECT count(*) INTO v_total FROM (
    SELECT i.due_date,f.id AS fee_id,
      CASE WHEN i.amount_paid<i.amount_due THEN sum(CASE WHEN i.amount_paid<i.amount_due THEN 1 ELSE 0 END) OVER (PARTITION BY i.loan_id ORDER BY i.due_date,i.sequence,i.id) END AS rn
    FROM public.installments i
    JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
    LEFT JOIN public.late_fees f ON f.tenant_id=i.tenant_id AND f.installment_id=i.id AND f.status='open'
    WHERE i.tenant_id=p_tenant_id AND l.status='active' AND i.status<>'waived'
      AND (i.amount_paid<i.amount_due OR f.id IS NOT NULL)
  ) t WHERE t.rn=1 OR t.due_date<v_today OR t.fee_id IS NOT NULL;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',q.id,'loanId',q.loan_id,'sequence',q.sequence,'dueDate',q.due_date,
    'amountDue',q.amount_due::text,'amountPaid',q.amount_paid::text,
    'loanBalance',q.loan_balance::text,'status',q.status,'customerId',q.customer_id,
    'customerName',q.full_name,'branchId',q.branch_id,'loanStatus',q.loan_status,
    'lateFeeId',q.late_fee_id,'lateFeeBalance',q.late_fee_balance::text
  ) ORDER BY q.due_date,q.sequence,q.id),'[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT t.* FROM (
      SELECT i.id,i.loan_id,i.sequence,i.due_date,i.amount_due,i.amount_paid,i.status,
        l.customer_id,l.branch_id,l.status AS loan_status,c.full_name,
        (SELECT coalesce(sum(i2.amount_due-i2.amount_paid),0) FROM public.installments i2
          WHERE i2.tenant_id=i.tenant_id AND i2.loan_id=i.loan_id AND i2.status<>'waived')
        + (SELECT coalesce(sum(f2.amount-f2.amount_paid-f2.waived_amount),0) FROM public.late_fees f2
          WHERE f2.tenant_id=i.tenant_id AND f2.loan_id=i.loan_id AND f2.status='open') AS loan_balance,
        f.id AS late_fee_id,
        CASE WHEN f.status='open' THEN f.amount-f.amount_paid-f.waived_amount ELSE 0 END AS late_fee_balance,
        CASE WHEN i.amount_paid<i.amount_due THEN sum(CASE WHEN i.amount_paid<i.amount_due THEN 1 ELSE 0 END) OVER (PARTITION BY i.loan_id ORDER BY i.due_date,i.sequence,i.id) END AS rn
      FROM public.installments i
      JOIN public.loans l ON l.tenant_id=i.tenant_id AND l.id=i.loan_id
      JOIN public.customers c ON c.tenant_id=l.tenant_id AND c.id=l.customer_id
      LEFT JOIN public.late_fees f ON f.tenant_id=i.tenant_id AND f.installment_id=i.id AND f.status='open'
      WHERE i.tenant_id=p_tenant_id AND l.status='active' AND i.status<>'waived'
        AND (i.amount_paid<i.amount_due OR f.id IS NOT NULL)
    ) t
    WHERE t.rn=1 OR t.due_date<v_today OR t.late_fee_id IS NOT NULL
    ORDER BY t.due_date,t.sequence,t.id
    LIMIT p_page_size OFFSET ((p_page-1)*p_page_size)
  ) q;
  RETURN jsonb_build_object('count',v_total,'page',p_page,'pageSize',p_page_size,'rows',v_rows);
END $$;
