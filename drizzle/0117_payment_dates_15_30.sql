-- Todas las cuotas caen el 15 y el 30 (último día en febrero). La primera cuota cobra solo el interés
-- de los días desde la aprobación hasta el primer 15/30 (días/15 quincenal, días/30 mensual), redondeada
-- hacia arriba a RD$50. Solo cambia al aprobar la solicitud; los préstamos existentes no se tocan.
-- Debe coincidir con quoteDatesFromApproval en src/modules/financing/schedule-dates.ts.
CREATE OR REPLACE FUNCTION app_private.pay_day(p_year integer, p_month integer, p_half integer)
RETURNS date LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT make_date(p_year,p_month,CASE WHEN p_half=15 THEN 15 ELSE least(30, extract(day FROM (make_date(p_year,p_month,1)+interval '1 month - 1 day'))::int) END)
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.quote_dates_from_approval(p_quote jsonb, p_approval_date date)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  v_first date; v_half integer; v_due date; v_idx integer := 0; v_halves integer; v_start date;
  v_fort boolean; v_period numeric; v_days integer;
  v_schedule jsonb := '[]'::jsonb; v_row jsonb;
  v_int numeric; v_amt numeric; v_adj numeric; v_new_int numeric; v_raw numeric; v_new_amt numeric; v_new_adj numeric;
  v_quote jsonb;
BEGIN
  IF p_approval_date IS NULL OR p_quote->>'frequency' IS NULL
     OR p_quote->>'frequency' NOT IN ('monthly','fortnightly')
     OR jsonb_typeof(p_quote->'schedule') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_quote->'schedule')=0 THEN
    RAISE EXCEPTION 'INVALID_SCHEDULE' USING ERRCODE='22023';
  END IF;
  v_fort := p_quote->>'frequency'='fortnightly';
  v_period := CASE WHEN v_fort THEN 15 ELSE 30 END;
  IF app_private.pay_day(extract(year FROM p_approval_date)::int, extract(month FROM p_approval_date)::int, 15) > p_approval_date THEN
    v_first := app_private.pay_day(extract(year FROM p_approval_date)::int, extract(month FROM p_approval_date)::int, 15); v_half := 15;
  ELSIF app_private.pay_day(extract(year FROM p_approval_date)::int, extract(month FROM p_approval_date)::int, 30) > p_approval_date THEN
    v_first := app_private.pay_day(extract(year FROM p_approval_date)::int, extract(month FROM p_approval_date)::int, 30); v_half := 30;
  ELSE
    v_start := (date_trunc('month',p_approval_date)+interval '1 month')::date;
    v_first := app_private.pay_day(extract(year FROM v_start)::int, extract(month FROM v_start)::int, 15); v_half := 15;
  END IF;
  v_start := date_trunc('month',v_first)::date;
  v_days := v_first - p_approval_date;
  FOR v_row IN SELECT value FROM jsonb_array_elements(p_quote->'schedule') ORDER BY (value->>'sequence')::integer LOOP
    IF v_fort THEN
      v_halves := CASE WHEN v_half=15 THEN 0 ELSE 1 END + v_idx;
      v_due := app_private.pay_day(extract(year FROM (v_start + make_interval(months => v_halves/2)))::int,
                                   extract(month FROM (v_start + make_interval(months => v_halves/2)))::int,
                                   CASE WHEN v_halves%2=0 THEN 15 ELSE 30 END);
    ELSE
      v_due := app_private.pay_day(extract(year FROM (v_start + make_interval(months => v_idx)))::int,
                                   extract(month FROM (v_start + make_interval(months => v_idx)))::int, v_half);
    END IF;
    v_row := v_row || jsonb_build_object('dueDate',to_char(v_due,'YYYY-MM-DD'));
    IF v_idx=0 AND v_row ? 'amount' AND v_row ? 'interest' AND v_row ? 'proposedAdjustment' THEN
      v_int := (v_row->>'interest')::numeric; v_amt := (v_row->>'amount')::numeric; v_adj := (v_row->>'proposedAdjustment')::numeric;
      v_new_int := floor(v_int*v_days/v_period*100+0.5)/100;
      v_raw := v_amt - v_int + v_new_int;
      v_new_amt := ceil(v_raw/50)*50;
      v_new_adj := v_adj + (v_new_amt - v_raw);
      v_row := v_row || jsonb_build_object('interest',to_char(v_new_int,'FM999999999990.00'),
        'amount',to_char(v_new_amt,'FM999999999990.00'),'proposedAdjustment',to_char(v_new_adj,'FM999999999990.00'));
    END IF;
    v_schedule := v_schedule || jsonb_build_array(v_row);
    v_idx := v_idx + 1;
  END LOOP;
  v_quote := p_quote;
  IF v_new_int IS NOT NULL THEN
    IF v_quote ? 'baseInterest' THEN v_quote := v_quote || jsonb_build_object('baseInterest',to_char((v_quote->>'baseInterest')::numeric - v_int + v_new_int,'FM999999999990.00')); END IF;
    IF v_quote ? 'totalCustomerPays' THEN v_quote := v_quote || jsonb_build_object('totalCustomerPays',to_char((v_quote->>'totalCustomerPays')::numeric + v_new_amt - v_amt,'FM999999999990.00')); END IF;
    IF v_quote ? 'proposedAdjustment' THEN v_quote := v_quote || jsonb_build_object('proposedAdjustment',to_char((v_quote->>'proposedAdjustment')::numeric + v_new_adj - v_adj,'FM999999999990.00')); END IF;
  END IF;
  RETURN v_quote || jsonb_build_object('firstInstallmentDate',to_char(v_first,'YYYY-MM-DD'),
    'finalDueDate',to_char(v_due,'YYYY-MM-DD'),'schedule',v_schedule,
    'scheduleBasis','approval','scheduleAnchorDate',to_char(p_approval_date,'YYYY-MM-DD'));
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.pay_day(integer,integer,integer) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.quote_dates_from_approval(jsonb,date) FROM PUBLIC, anon, authenticated;
