-- 0032_stock_value_report.sql
-- Read-only functions behind /dashboard/reports: the value of a vendor's stock
-- per Singapore day, and a stock list as at a date. Computed on read, with no
-- snapshots. Needs 0030 (cost history); apply after 0031.
--
-- Rollback: drop functions stockkit.stock_value_series(date, date),
-- stockkit.stock_list_as_at(date) and stockkit.my_plan_is_paid(), then index
-- stockkit.stock_movements_vendor_id_created_at_idx. No data changes.

CREATE INDEX stock_movements_vendor_id_created_at_idx
  ON stockkit.stock_movements (vendor_id, created_at);

-- vendor_is_paid (0025) takes any vendor id and stays revoked from client
-- roles. This wrapper answers only for the caller, so the report functions can
-- enforce the plan while running as the caller.
CREATE FUNCTION stockkit.my_plan_is_paid()
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = '' AS $$
  SELECT stockkit.vendor_is_paid(auth.uid());
$$;
REVOKE ALL ON FUNCTION stockkit.my_plan_is_paid() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION stockkit.my_plan_is_paid() TO authenticated;

-- Quantity at the end of a day is the live balance minus every later movement,
-- which stays right for products that have no opening movement. Cost is the
-- last one recorded by the end of that day, else the earliest, marked
-- estimated. Waste and restock costs are left unrounded so that a period total
-- is rounded once.
CREATE FUNCTION stockkit.stock_value_series(p_from date, p_to date)
RETURNS TABLE (
  day               date,
  value_cents       numeric,
  estimated         boolean,
  includes_archived boolean,
  waste_cents       numeric,
  waste_estimated   boolean,
  restock_cents     numeric,
  restock_estimated boolean
)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'Asia/Singapore')::date;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to OR p_to > v_today
     OR p_to - p_from >= 400 THEN
    RAISE EXCEPTION 'invalid date range' USING ERRCODE = '22023';
  END IF;
  -- Free covers the last 30 days, today included.
  IF p_from < v_today - 29 AND NOT stockkit.my_plan_is_paid() THEN
    RAISE EXCEPTION 'this range needs the Pro plan' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH days AS (
    SELECT p_from + n AS day FROM generate_series(0, p_to - p_from) AS n
  ),
  items AS (
    SELECT p.id, p.on_hand, p.unit_cost_cents, p.is_active,
           (p.created_at AT TIME ZONE 'Asia/Singapore')::date AS born
    FROM stockkit.products p
    WHERE p.vendor_id = v_actor
  ),
  moves AS (
    SELECT m.product_id, (m.created_at AT TIME ZONE 'Asia/Singapore')::date AS day,
           m.reason, m.delta, m.unit_cost_cents
    FROM stockkit.stock_movements m
    WHERE m.vendor_id = v_actor
      AND m.created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Singapore')
  ),
  daily AS (
    SELECT v.product_id, v.day, sum(v.delta) AS delta FROM moves v GROUP BY v.product_id, v.day
  ),
  beyond AS (
    SELECT l.product_id, sum(l.delta) AS delta FROM daily l WHERE l.day > p_to GROUP BY l.product_id
  ),
  changes AS (
    SELECT c.id, c.product_id, c.unit_cost_cents, c.changed_at,
           (c.changed_at AT TIME ZONE 'Asia/Singapore')::date AS day
    FROM stockkit.product_cost_changes c
    WHERE c.vendor_id = v_actor
  ),
  closing AS (
    SELECT DISTINCT ON (h.product_id, h.day) h.product_id, h.day, h.unit_cost_cents
    FROM changes h
    ORDER BY h.product_id, h.day, h.changed_at DESC, h.id DESC
  ),
  earliest AS (
    SELECT DISTINCT ON (h.product_id) h.product_id, h.unit_cost_cents
    FROM changes h
    ORDER BY h.product_id, h.changed_at, h.id
  ),
  spans AS (
    SELECT s.product_id, s.day, s.unit_cost_cents,
           lead(s.day) OVER (PARTITION BY s.product_id ORDER BY s.day) AS next_day
    FROM closing s
  ),
  -- One row per product and day with a recorded cost, so the join below is an
  -- equality join and not a range lookup per cell.
  known AS (
    SELECT s.product_id, p_from + n AS day, s.unit_cost_cents
    FROM spans s,
         generate_series(
           greatest(s.day, p_from) - p_from,
           least(coalesce(s.next_day - 1, p_to), p_to) - p_from
         ) AS n
  ),
  grid AS (
    SELECT i.id AS product_id, d.day, i.born, i.is_active,
           i.on_hand - coalesce(b.delta, 0) - coalesce(
             sum(l.delta) OVER (
               PARTITION BY i.id ORDER BY d.day DESC
               ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
             ), 0) AS quantity,
           coalesce(k.unit_cost_cents, e.unit_cost_cents, i.unit_cost_cents) AS cost,
           k.product_id IS NULL AS cost_estimated
    FROM items i
    CROSS JOIN days d
    LEFT JOIN daily l ON l.product_id = i.id AND l.day = d.day
    LEFT JOIN beyond b ON b.product_id = i.id
    LEFT JOIN known k ON k.product_id = i.id AND k.day = d.day
    LEFT JOIN earliest e ON e.product_id = i.id
  ),
  -- A negative rebuilt quantity means the ledger does not explain the balance:
  -- it counts as zero and marks the day.
  totals AS (
    SELECT g.day,
           sum(greatest(g.quantity, 0) * g.cost) AS value,
           bool_or(g.quantity < 0 OR (g.quantity > 0 AND g.cost_estimated)) AS estimated,
           bool_or(NOT g.is_active AND g.quantity > 0) AS includes_archived
    FROM grid g
    WHERE g.day >= g.born
    GROUP BY g.day
  ),
  flows AS (
    SELECT v.day,
           sum(abs(v.delta) * coalesce(v.unit_cost_cents, g.cost))
             FILTER (WHERE v.reason = 'waste') AS waste,
           bool_or(v.unit_cost_cents IS NULL) FILTER (WHERE v.reason = 'waste') AS waste_estimated,
           sum(abs(v.delta) * coalesce(v.unit_cost_cents, g.cost))
             FILTER (WHERE v.reason = 'restock') AS restock,
           bool_or(v.unit_cost_cents IS NULL)
             FILTER (WHERE v.reason = 'restock') AS restock_estimated
    FROM moves v
    JOIN grid g ON g.product_id = v.product_id AND g.day = v.day
    WHERE v.reason IN ('waste', 'restock')
    GROUP BY v.day
  )
  SELECT d.day,
         round(coalesce(t.value, 0)),
         coalesce(t.estimated, false),
         coalesce(t.includes_archived, false),
         coalesce(f.waste, 0),
         coalesce(f.waste_estimated, false),
         coalesce(f.restock, 0),
         coalesce(f.restock_estimated, false)
  FROM days d
  LEFT JOIN totals t ON t.day = d.day
  LEFT JOIN flows f ON f.day = d.day
  ORDER BY d.day;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.stock_value_series(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION stockkit.stock_value_series(date, date) TO authenticated;

CREATE FUNCTION stockkit.stock_list_as_at(p_day date)
RETURNS TABLE (
  id              uuid,
  name            text,
  unit            text,
  quantity        numeric,
  unit_cost_cents integer,
  value_cents     numeric,
  estimated       boolean
)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_actor uuid := auth.uid();
  v_end timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_day IS NULL OR p_day > (now() AT TIME ZONE 'Asia/Singapore')::date THEN
    RAISE EXCEPTION 'invalid date' USING ERRCODE = '22023';
  END IF;
  IF NOT stockkit.my_plan_is_paid() THEN
    RAISE EXCEPTION 'the stock list needs the Pro plan' USING ERRCODE = '42501';
  END IF;
  v_end := (p_day + 1)::timestamp AT TIME ZONE 'Asia/Singapore';

  RETURN QUERY
  WITH later AS (
    SELECT m.product_id, sum(m.delta) AS delta
    FROM stockkit.stock_movements m
    WHERE m.vendor_id = v_actor AND m.created_at >= v_end
    GROUP BY m.product_id
  ),
  held AS (
    SELECT p.id, p.name, p.unit, p.is_active, p.unit_cost_cents AS current_cost,
           p.on_hand - coalesce(l.delta, 0) AS quantity
    FROM stockkit.products p
    LEFT JOIN later l ON l.product_id = p.id
    WHERE p.vendor_id = v_actor AND p.created_at < v_end
  ),
  priced AS (
    SELECT h.id, h.name, h.unit, h.is_active, h.quantity,
           coalesce(c.unit_cost_cents, e.unit_cost_cents, h.current_cost) AS cost,
           c.unit_cost_cents IS NULL AS cost_estimated
    FROM held h
    LEFT JOIN LATERAL (
      SELECT x.unit_cost_cents FROM stockkit.product_cost_changes x
      WHERE x.product_id = h.id AND x.changed_at < v_end
      ORDER BY x.changed_at DESC, x.id DESC LIMIT 1
    ) c ON true
    LEFT JOIN LATERAL (
      SELECT x.unit_cost_cents FROM stockkit.product_cost_changes x
      WHERE x.product_id = h.id
      ORDER BY x.changed_at, x.id LIMIT 1
    ) e ON true
  )
  SELECT r.id, r.name, r.unit,
         greatest(r.quantity, 0),
         r.cost,
         round(greatest(r.quantity, 0) * r.cost),
         r.quantity < 0 OR (r.quantity > 0 AND r.cost_estimated)
  FROM priced r
  WHERE r.quantity <> 0 OR r.is_active
  ORDER BY r.name, r.id;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.stock_list_as_at(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION stockkit.stock_list_as_at(date) TO authenticated;
