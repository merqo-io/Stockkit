-- 0033_qkit_sales_deduction.sql
-- A completed QKit order lowers the vendor's linked stock products, and an
-- undone completion puts them back. Off until the vendor turns it on. Orders
-- arrive as rows in merqo.kit_events, which only a definer function can read;
-- where that table is absent everything here applies cleanly and does nothing.
-- A pg_cron job applies sales every five minutes where pg_cron is available.
-- The rule is per completion: an order moved back and completed again after the
-- switch goes on counts, even if it first completed before.
-- Needs 0030 (movement costs), 0031 (alert trigger on products) and 0032; apply
-- after them and before deploying the code that calls these functions.
--
-- Lock order: the advisory lock for a vendor, then product rows in id order,
-- then the alert rows that 0031's trigger writes (products before alerts).
--
-- Rollback: SELECT cron.unschedule('stockkit-apply-qkit-sales') where pg_cron
-- is installed; drop procedure stockkit.apply_all_qkit_sales(), functions
-- sync_my_qkit_sales(), apply_qkit_sales(uuid, integer),
-- set_qkit_sales(boolean), qkit_event_time(jsonb, timestamptz) and
-- qkit_uuid(text), tables stockkit.qkit_sale_shortfalls, qkit_sale_events,
-- qkit_item_links and qkit_sales_settings, and constraint products_id_vendor_id_key.
-- The ledger is append-only, so keep the widened reason check and the columns
-- order_id and reverses_movement_id once any sale has been recorded.

ALTER TABLE stockkit.stock_movements
  ADD COLUMN order_id uuid,
  ADD COLUMN reverses_movement_id uuid
    CONSTRAINT stock_movements_reverses_movement_id_key UNIQUE
    REFERENCES stockkit.stock_movements (id);
CREATE INDEX stock_movements_vendor_id_order_id_idx
  ON stockkit.stock_movements (vendor_id, order_id) WHERE order_id IS NOT NULL;

ALTER TABLE stockkit.stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_reason_check;
ALTER TABLE stockkit.stock_movements
  ADD CONSTRAINT stock_movements_reason_check
  CHECK (reason IN ('restock', 'waste', 'adjustment', 'initial', 'sale', 'sale_reversal'));

-- Lets a foreign key prove that a linked product belongs to the link's vendor,
-- which holds for every role, including those that bypass RLS.
ALTER TABLE stockkit.products
  ADD CONSTRAINT products_id_vendor_id_key UNIQUE (id, vendor_id);

CREATE TABLE stockkit.qkit_item_links (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id    uuid        NOT NULL REFERENCES stockkit.vendors (id) ON DELETE CASCADE,
  booth_id     uuid        NOT NULL,
  menu_item_id text        NOT NULL CHECK (length(menu_item_id) BETWEEN 1 AND 200),
  product_id   uuid        NOT NULL,
  qty_per_sale numeric     NOT NULL CHECK (qty_per_sale > 0 AND qty_per_sale <= 1000000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vendor_id, booth_id, menu_item_id, product_id),
  FOREIGN KEY (product_id, vendor_id)
    REFERENCES stockkit.products (id, vendor_id) ON DELETE CASCADE
);
CREATE INDEX qkit_item_links_product_id_vendor_id_idx
  ON stockkit.qkit_item_links (product_id, vendor_id);

CREATE TABLE stockkit.qkit_sales_settings (
  vendor_id  uuid        PRIMARY KEY REFERENCES stockkit.vendors (id) ON DELETE CASCADE,
  enabled    boolean     NOT NULL DEFAULT false,
  -- Completions from this moment on count: there is no backfill.
  enabled_at timestamptz
);

-- One row per processed event, which is what makes a repeat do nothing.
CREATE TABLE stockkit.qkit_sale_events (
  event_id     uuid        PRIMARY KEY,
  vendor_id    uuid        NOT NULL REFERENCES stockkit.vendors (id) ON DELETE CASCADE,
  -- NULL only when the payload had no usable order id.
  order_id     uuid,
  kind         text        NOT NULL CHECK (kind IN ('completed', 'uncompleted')),
  emitted_at   timestamptz NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  outcome      text        NOT NULL
    CHECK (outcome IN ('applied', 'stale', 'duplicate', 'test', 'no_items', 'failed')),
  unlinked     jsonb       NOT NULL DEFAULT '[]',
  error        text
);
CREATE INDEX qkit_sale_events_vendor_id_order_id_idx
  ON stockkit.qkit_sale_events (vendor_id, order_id);

-- The amount a sale could not take because the count was already too low.
CREATE TABLE stockkit.qkit_sale_shortfalls (
  event_id    uuid        NOT NULL
    REFERENCES stockkit.qkit_sale_events (event_id) ON DELETE CASCADE,
  vendor_id   uuid        NOT NULL REFERENCES stockkit.vendors (id) ON DELETE CASCADE,
  product_id  uuid        NOT NULL REFERENCES stockkit.products (id) ON DELETE CASCADE,
  qty         numeric     NOT NULL CHECK (qty > 0),
  reversed_at timestamptz,
  PRIMARY KEY (event_id, product_id)
);
CREATE INDEX qkit_sale_shortfalls_vendor_id_idx
  ON stockkit.qkit_sale_shortfalls (vendor_id);
CREATE INDEX qkit_sale_shortfalls_product_id_idx
  ON stockkit.qkit_sale_shortfalls (product_id);

-- Default grants are wider than intended, and grants bind service_role, which
-- RLS does not.
ALTER TABLE stockkit.qkit_item_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stockkit.qkit_item_links FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON stockkit.qkit_item_links TO authenticated;
GRANT SELECT ON stockkit.qkit_item_links TO service_role;
CREATE POLICY "qkit_item_links_owner_all"
  ON stockkit.qkit_item_links FOR ALL TO authenticated
  USING (vendor_id = (SELECT auth.uid()))
  WITH CHECK (vendor_id = (SELECT auth.uid()));

ALTER TABLE stockkit.qkit_sales_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stockkit.qkit_sales_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON stockkit.qkit_sales_settings TO authenticated, service_role;
CREATE POLICY "qkit_sales_settings_owner_select"
  ON stockkit.qkit_sales_settings FOR SELECT TO authenticated
  USING (vendor_id = (SELECT auth.uid()));

ALTER TABLE stockkit.qkit_sale_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stockkit.qkit_sale_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON stockkit.qkit_sale_events TO authenticated, service_role;
CREATE POLICY "qkit_sale_events_owner_select"
  ON stockkit.qkit_sale_events FOR SELECT TO authenticated
  USING (vendor_id = (SELECT auth.uid()));

ALTER TABLE stockkit.qkit_sale_shortfalls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stockkit.qkit_sale_shortfalls FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON stockkit.qkit_sale_shortfalls TO authenticated, service_role;
CREATE POLICY "qkit_sale_shortfalls_owner_select"
  ON stockkit.qkit_sale_shortfalls FOR SELECT TO authenticated
  USING (vendor_id = (SELECT auth.uid()));

-- The only write path for the switch, so enabled_at is always the server's time.
CREATE FUNCTION stockkit.set_qkit_sales(p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid sales setting' USING ERRCODE = '22023';
  END IF;

  INSERT INTO stockkit.qkit_sales_settings AS s (vendor_id, enabled, enabled_at)
    VALUES (v_actor, p_enabled, CASE WHEN p_enabled THEN clock_timestamp() END)
    ON CONFLICT (vendor_id) DO UPDATE SET
      enabled = EXCLUDED.enabled,
      -- Turning on what is already on must not drop the orders still waiting.
      enabled_at = CASE
        WHEN EXCLUDED.enabled AND NOT s.enabled THEN EXCLUDED.enabled_at
        ELSE s.enabled_at
      END;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.set_qkit_sales(boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION stockkit.set_qkit_sales(boolean) TO authenticated;

-- A cast that cannot throw, because the event scan reads payloads that no
-- per-order error handler covers.
CREATE FUNCTION stockkit.qkit_uuid(p_value text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  RETURN p_value::uuid;
EXCEPTION WHEN data_exception THEN
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.qkit_uuid(text) FROM PUBLIC, anon, authenticated;

-- QKit's fallback payload carries no emitted_at, so the row's own time stands in.
CREATE FUNCTION stockkit.qkit_event_time(p_data jsonb, p_created_at timestamptz)
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_time timestamptz;
BEGIN
  v_time := (p_data ->> 'emitted_at')::timestamptz;
  RETURN CASE WHEN isfinite(v_time) THEN v_time ELSE p_created_at END;
EXCEPTION WHEN data_exception THEN
  RETURN p_created_at;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.qkit_event_time(jsonb, timestamptz)
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION stockkit.apply_qkit_sales(p_vendor uuid, p_limit integer DEFAULT 200)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_since     timestamptz;
  v_ids       uuid[];
  v_orders    uuid[];
  v_event     record;
  v_line      record;
  v_move      record;
  v_order     uuid;
  v_kind      text;
  v_emitted   timestamptz;
  v_outcome   text;
  v_unlinked  jsonb;
  v_items     jsonb;
  v_booth     uuid;
  v_on_hand   numeric;
  v_cost      integer;
  v_take      numeric;
  v_processed integer := 0;
BEGIN
  IF p_vendor IS NULL OR to_regclass('merqo.kit_events') IS NULL THEN
    RETURN 0;
  END IF;
  -- The try variant: a page load skips a busy vendor instead of waiting.
  IF NOT pg_try_advisory_xact_lock(
    hashtextextended('stockkit.qkit_sales:' || p_vendor::text, 0)
  ) THEN
    RETURN 0;
  END IF;
  SELECT s.enabled_at INTO v_since
    FROM stockkit.qkit_sales_settings s WHERE s.vendor_id = p_vendor AND s.enabled;
  IF v_since IS NULL THEN
    RETURN 0;
  END IF;

  -- Unprocessed events are found by anti-join, never by a time cursor:
  -- created_at is the start of QKit's transaction, so a row can appear after
  -- later ones. The same is why the created_at bound has an hour's slack.
  SELECT array_agg(b.id ORDER BY b.emitted_at, b.id),
         array_agg(b.order_id) FILTER (WHERE b.order_id IS NOT NULL)
    INTO v_ids, v_orders
    FROM (
      SELECT e.id,
             stockkit.qkit_event_time(e.event_data, e.created_at) AS emitted_at,
             stockkit.qkit_uuid(e.event_data ->> 'order_id') AS order_id
      FROM merqo.kit_events e
      WHERE e.vendor_id = p_vendor
        AND e.kit_name = 'qkit'
        AND e.event_type IN ('order_completed', 'order_uncompleted')
        AND e.created_at >= greatest(v_since - interval '1 hour', now() - interval '30 days')
        AND stockkit.qkit_event_time(e.event_data, e.created_at) >= v_since
        AND NOT EXISTS (
          SELECT 1 FROM stockkit.qkit_sale_events s WHERE s.event_id = e.id
        )
      ORDER BY emitted_at, e.id
      LIMIT least(greatest(coalesce(p_limit, 200), 1), 500)
    ) b;
  IF v_ids IS NULL THEN
    RETURN 0;
  END IF;

  -- Every product the batch can touch is locked now, in id order, so that no
  -- alert row is held while a later order takes another product.
  PERFORM 1 FROM stockkit.products p
    WHERE p.vendor_id = p_vendor AND (
      p.id IN (SELECT l.product_id FROM stockkit.qkit_item_links l WHERE l.vendor_id = p_vendor)
      OR p.id IN (
        SELECT m.product_id FROM stockkit.stock_movements m
        WHERE m.vendor_id = p_vendor AND m.order_id = ANY (v_orders)
      )
    )
    ORDER BY p.id
    FOR NO KEY UPDATE;

  FOR v_event IN
    SELECT e.id, e.event_type, e.event_data, e.created_at
    FROM unnest(v_ids) WITH ORDINALITY AS u(id, n)
    JOIN merqo.kit_events e ON e.id = u.id
    ORDER BY u.n
  LOOP
    v_order := stockkit.qkit_uuid(v_event.event_data ->> 'order_id');
    v_kind := CASE v_event.event_type
      WHEN 'order_completed' THEN 'completed' ELSE 'uncompleted' END;
    v_emitted := stockkit.qkit_event_time(v_event.event_data, v_event.created_at);
    BEGIN
      v_outcome := 'applied';
      v_unlinked := '[]';
      v_items := v_event.event_data -> 'items';
      IF v_order IS NULL THEN
        RAISE EXCEPTION 'order_id missing or invalid';
      END IF;

      IF coalesce((v_event.event_data ->> 'is_test')::boolean, false) THEN
        v_outcome := 'test';
      ELSIF EXISTS (
        SELECT 1 FROM stockkit.qkit_sale_events s
        WHERE s.vendor_id = p_vendor AND s.order_id = v_order AND s.emitted_at > v_emitted
      ) THEN
        v_outcome := 'stale';
      ELSIF v_kind = 'uncompleted' THEN
        -- Reversals copy the sale, so a link changed since cannot distort them.
        FOR v_move IN
          SELECT m.id, m.product_id, m.delta, m.unit_cost_cents
          FROM stockkit.stock_movements m
          WHERE m.vendor_id = p_vendor AND m.order_id = v_order AND m.reason = 'sale'
            AND NOT EXISTS (
              SELECT 1 FROM stockkit.stock_movements r WHERE r.reverses_movement_id = m.id
            )
          ORDER BY m.product_id
        LOOP
          UPDATE stockkit.products SET on_hand = on_hand - v_move.delta
            WHERE id = v_move.product_id;
          INSERT INTO stockkit.stock_movements
              (vendor_id, product_id, delta, reason, unit_cost_cents, order_id,
               reverses_movement_id, created_at)
            VALUES (p_vendor, v_move.product_id, -v_move.delta, 'sale_reversal',
                    v_move.unit_cost_cents, v_order, v_move.id, clock_timestamp());
        END LOOP;
        UPDATE stockkit.qkit_sale_shortfalls f SET reversed_at = clock_timestamp()
          FROM stockkit.qkit_sale_events s
          WHERE s.event_id = f.event_id AND s.vendor_id = p_vendor AND s.order_id = v_order
            AND f.reversed_at IS NULL;
      ELSIF v_items IS NULL OR jsonb_typeof(v_items) = 'null' THEN
        v_outcome := 'no_items';
      ELSIF EXISTS (
        SELECT 1 FROM stockkit.stock_movements m
        WHERE m.vendor_id = p_vendor AND m.order_id = v_order AND m.reason = 'sale'
          AND NOT EXISTS (
            SELECT 1 FROM stockkit.stock_movements r WHERE r.reverses_movement_id = m.id
          )
      ) OR EXISTS (
        SELECT 1 FROM stockkit.qkit_sale_shortfalls f
        JOIN stockkit.qkit_sale_events s ON s.event_id = f.event_id
        WHERE s.vendor_id = p_vendor AND s.order_id = v_order AND f.reversed_at IS NULL
      ) THEN
        v_outcome := 'duplicate';
      ELSE
        IF jsonb_typeof(v_items) <> 'array' THEN
          RAISE EXCEPTION 'items is not a list';
        END IF;
        v_booth := (v_event.event_data ->> 'booth_id')::uuid;
        IF jsonb_array_length(v_items) > 0 AND v_booth IS NULL THEN
          RAISE EXCEPTION 'booth_id missing';
        END IF;
        IF EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_items) AS i(item)
          WHERE i.item ->> 'menu_item_id' IS NULL
            OR coalesce((i.item ->> 'qty')::integer, 0) <= 0
        ) THEN
          RAISE EXCEPTION 'item without a menu_item_id or a positive qty';
        END IF;

        SELECT coalesce(jsonb_agg(jsonb_build_object(
                 'booth_id', v_booth, 'menu_item_id', x.menu_item_id, 'qty', x.qty
               ) ORDER BY x.menu_item_id), '[]')
          INTO v_unlinked
          FROM (
            SELECT i.item ->> 'menu_item_id' AS menu_item_id,
                   sum((i.item ->> 'qty')::integer) AS qty
            FROM jsonb_array_elements(v_items) AS i(item)
            GROUP BY 1
          ) x
          WHERE NOT EXISTS (
            SELECT 1 FROM stockkit.qkit_item_links l
            WHERE l.vendor_id = p_vendor AND l.booth_id = v_booth
              AND l.menu_item_id = x.menu_item_id
          );

        -- The event row goes first because shortfalls refer to it.
        INSERT INTO stockkit.qkit_sale_events
            (event_id, vendor_id, order_id, kind, emitted_at, outcome, unlinked)
          VALUES (v_event.id, p_vendor, v_order, v_kind, v_emitted, v_outcome, v_unlinked);

        FOR v_line IN
          SELECT l.product_id,
                 sum((i.item ->> 'qty')::integer * l.qty_per_sale) AS need
          FROM jsonb_array_elements(v_items) AS i(item)
          JOIN stockkit.qkit_item_links l
            ON l.vendor_id = p_vendor AND l.booth_id = v_booth
            AND l.menu_item_id = i.item ->> 'menu_item_id'
          GROUP BY l.product_id
          ORDER BY l.product_id
        LOOP
          SELECT p.on_hand, p.unit_cost_cents INTO v_on_hand, v_cost
            FROM stockkit.products p WHERE p.id = v_line.product_id FOR NO KEY UPDATE;
          v_take := least(v_on_hand, v_line.need);
          -- The ledger has no zero entries, and counts never go below zero.
          IF v_take > 0 THEN
            UPDATE stockkit.products SET on_hand = on_hand - v_take
              WHERE id = v_line.product_id;
            INSERT INTO stockkit.stock_movements
                (vendor_id, product_id, delta, reason, unit_cost_cents, order_id, created_at)
              -- The wall clock keeps a sale and its undo from one run in order.
              -- It is when on_hand changed, which the value report needs.
              VALUES (p_vendor, v_line.product_id, -v_take, 'sale', v_cost, v_order,
                      clock_timestamp());
          END IF;
          IF v_line.need > v_take THEN
            INSERT INTO stockkit.qkit_sale_shortfalls (event_id, vendor_id, product_id, qty)
              VALUES (v_event.id, p_vendor, v_line.product_id, v_line.need - v_take);
          END IF;
        END LOOP;
      END IF;

      INSERT INTO stockkit.qkit_sale_events
          (event_id, vendor_id, order_id, kind, emitted_at, outcome, unlinked)
        VALUES (v_event.id, p_vendor, v_order, v_kind, v_emitted, v_outcome, v_unlinked)
        ON CONFLICT (event_id) DO NOTHING;
      v_processed := v_processed + 1;
    EXCEPTION
      -- Errors in the order's own data repeat on every run, so they are recorded.
      WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN
        INSERT INTO stockkit.qkit_sale_events
            (event_id, vendor_id, order_id, kind, emitted_at, outcome, error)
          VALUES (v_event.id, p_vendor, v_order, v_kind, v_emitted, 'failed', SQLERRM);
        v_processed := v_processed + 1;
      -- Anything else (deadlock, lock timeout, serialization) may pass, so the
      -- event stays unprocessed for the next run.
      WHEN OTHERS THEN
        RAISE WARNING 'qkit sale event % left for the next run: %', v_event.id, SQLERRM;
    END;
  END LOOP;
  RETURN v_processed;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.apply_qkit_sales(uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION stockkit.apply_qkit_sales(uuid, integer) TO service_role;

CREATE FUNCTION stockkit.sync_my_qkit_sales()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  RETURN stockkit.apply_qkit_sales(v_actor);
END;
$$;
REVOKE ALL ON FUNCTION stockkit.sync_my_qkit_sales() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION stockkit.sync_my_qkit_sales() TO authenticated;

-- What pg_cron calls. Each vendor is committed on its own, so a timeout keeps
-- the vendors already done and no vendor's product locks outlast its turn.
-- COMMIT is refused under SECURITY DEFINER or a SET clause, hence neither here
-- and every name schema-qualified, and inside a block with an EXCEPTION clause,
-- hence the COMMIT after that block.
CREATE PROCEDURE stockkit.apply_all_qkit_sales()
LANGUAGE plpgsql
AS $$
DECLARE
  v_vendors uuid[];
  v_vendor  uuid;
BEGIN
  -- Random, because a statement timeout ends the CALL: in a fixed order one
  -- slow vendor would starve the same ones on every run.
  SELECT pg_catalog.array_agg(s.vendor_id ORDER BY pg_catalog.random()) INTO v_vendors
    FROM stockkit.qkit_sales_settings s WHERE s.enabled;
  FOREACH v_vendor IN ARRAY coalesce(v_vendors, '{}'::uuid[])
  LOOP
    BEGIN
      PERFORM stockkit.apply_qkit_sales(v_vendor);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'qkit sales for vendor % failed: %', v_vendor, SQLERRM;
    END;
    COMMIT;
  END LOOP;
END;
$$;
REVOKE ALL ON PROCEDURE stockkit.apply_all_qkit_sales()
  FROM PUBLIC, anon, authenticated, service_role;

-- Best effort: where pg_cron is unavailable or cannot be enabled, the daily
-- route and the vendor's own pages still apply sales, so the migration must not
-- fail over it. Scheduling a job name again replaces the job.
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    RAISE NOTICE 'pg_cron is not available: qkit sales are not scheduled';
    RETURN;
  END IF;
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule(
    'stockkit-apply-qkit-sales',
    '*/5 * * * *',
    'CALL stockkit.apply_all_qkit_sales()'
  );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'qkit sales were not scheduled: %', SQLERRM;
END
$do$;
