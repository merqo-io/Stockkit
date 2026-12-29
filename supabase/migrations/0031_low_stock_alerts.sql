-- 0031_low_stock_alerts.sql
-- Telegram low-stock alerts, off by default. The database only records what has
-- to be sent; the app claims those rows and calls merqo. It never makes HTTP
-- calls itself. Apply before deploying the code that calls the three functions.
--
-- Lock order: a product row first, then its alert rows. A stock change holds the
-- product row FOR UPDATE while its trigger writes alert rows, so nothing that
-- holds an alert row may then lock a product. That includes the implicit lock of
-- a foreign key check, which Postgres repeats when one transaction updates the
-- same alert row twice: claim_stock_alerts and finish_stock_alert therefore
-- write each row once. claim_stock_alerts never waits for a lock at all.
--
-- Rollback: drop trigger products_queue_stock_alert, functions
-- stockkit.queue_stock_alert(), set_stock_alerts(boolean),
-- claim_stock_alerts(integer, uuid), finish_stock_alert(uuid, text, text),
-- stock_alert_is_due(stockkit.stock_alerts) and
-- stock_alert_level(numeric, numeric), tables stockkit.stock_alerts and
-- vendor_alert_settings, and column stockkit.products.alerts_muted.

ALTER TABLE stockkit.products ADD COLUMN alerts_muted boolean NOT NULL DEFAULT false;
GRANT UPDATE (alerts_muted) ON stockkit.products TO authenticated;

CREATE TABLE stockkit.vendor_alert_settings (
  vendor_id        uuid        PRIMARY KEY REFERENCES stockkit.vendors (id) ON DELETE CASCADE,
  telegram_enabled boolean     NOT NULL DEFAULT false,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stockkit.stock_alerts (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id  uuid        NOT NULL REFERENCES stockkit.vendors (id) ON DELETE CASCADE,
  product_id uuid        NOT NULL REFERENCES stockkit.products (id) ON DELETE CASCADE,
  level      text        NOT NULL CHECK (level IN ('low', 'out')),
  status     text        NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'sending', 'sent', 'skipped', 'failed')),
  attempts   integer     NOT NULL DEFAULT 0,
  -- Set for a low product that ran out, which the cooldown never holds back.
  escalated  boolean     NOT NULL DEFAULT false,
  claimed_at timestamptz,
  sent_at    timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Only 'pending' is unique: a worse level that arrives while a message is on its
-- way needs a row of its own.
CREATE UNIQUE INDEX stock_alerts_one_pending_per_product_idx
  ON stockkit.stock_alerts (product_id) WHERE status = 'pending';
CREATE INDEX stock_alerts_product_id_level_sent_at_idx
  ON stockkit.stock_alerts (product_id, level, sent_at);
CREATE INDEX stock_alerts_vendor_id_idx ON stockkit.stock_alerts (vendor_id);
CREATE INDEX stock_alerts_due_idx
  ON stockkit.stock_alerts (vendor_id, created_at) WHERE status IN ('pending', 'sending');

-- Only the definer functions below write. Grants bind service_role too, which
-- RLS does not.
ALTER TABLE stockkit.vendor_alert_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stockkit.vendor_alert_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON stockkit.vendor_alert_settings TO authenticated, service_role;
CREATE POLICY "vendor_alert_settings_owner_select"
  ON stockkit.vendor_alert_settings FOR SELECT TO authenticated
  USING (vendor_id = (SELECT auth.uid()));

ALTER TABLE stockkit.stock_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stockkit.stock_alerts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON stockkit.stock_alerts TO authenticated, service_role;
CREATE POLICY "stock_alerts_owner_select"
  ON stockkit.stock_alerts FOR SELECT TO authenticated
  USING (vendor_id = (SELECT auth.uid()));

-- NULL means ok. Same rule as stockStatusFor in src/lib/stock.ts.
CREATE FUNCTION stockkit.stock_alert_level(p_on_hand numeric, p_threshold numeric)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_on_hand <= 0 THEN 'out'
    WHEN p_on_hand <= p_threshold THEN 'low'
  END;
$$;
REVOKE ALL ON FUNCTION stockkit.stock_alert_level(numeric, numeric) FROM PUBLIC, anon, authenticated;

-- Definer rights because vendors can only read stock_alerts.
CREATE FUNCTION stockkit.queue_stock_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old text := stockkit.stock_alert_level(OLD.on_hand, OLD.low_stock_threshold);
  v_new text := stockkit.stock_alert_level(NEW.on_hand, NEW.low_stock_threshold);
BEGIN
  IF NOT NEW.is_active OR NEW.alerts_muted OR v_new IS NULL THEN
    UPDATE stockkit.stock_alerts SET status = 'skipped'
      WHERE product_id = NEW.id AND status = 'pending';
    RETURN NEW;
  END IF;

  -- The vendor has just looked at a product they reactivate or unmute.
  IF NOT OLD.is_active OR OLD.alerts_muted THEN
    RETURN NEW;
  END IF;

  IF v_old IS NULL OR (v_old = 'low' AND v_new = 'out') THEN
    IF EXISTS (
      SELECT 1 FROM stockkit.vendor_alert_settings s
      WHERE s.vendor_id = NEW.vendor_id AND s.telegram_enabled
    ) THEN
      INSERT INTO stockkit.stock_alerts (vendor_id, product_id, level, escalated)
        VALUES (NEW.vendor_id, NEW.id, v_new, v_old IS NOT NULL)
        ON CONFLICT (product_id) WHERE status = 'pending'
        -- The level has got worse, so this is a new alert: it inherits neither
        -- the attempts nor the retry delay of the one it replaces.
        DO UPDATE SET level = EXCLUDED.level, escalated = EXCLUDED.escalated,
          attempts = 0, claimed_at = NULL;
    END IF;
  ELSE
    -- An unsent alert must not overstate a product that has partly recovered.
    UPDATE stockkit.stock_alerts SET level = v_new, escalated = false
      WHERE product_id = NEW.id AND status = 'pending' AND level <> v_new;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.queue_stock_alert()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER products_queue_stock_alert
  AFTER UPDATE OF on_hand, low_stock_threshold, is_active, alerts_muted ON stockkit.products
  FOR EACH ROW EXECUTE FUNCTION stockkit.queue_stock_alert();

-- The only write path for the switch, so it cannot drift from the first summary.
CREATE FUNCTION stockkit.set_stock_alerts(p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_was_enabled boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid alert setting' USING ERRCODE = '22023';
  END IF;

  -- Create then lock, so two concurrent calls cannot both write the summary.
  INSERT INTO stockkit.vendor_alert_settings (vendor_id) VALUES (v_actor)
    ON CONFLICT (vendor_id) DO NOTHING;
  SELECT telegram_enabled INTO v_was_enabled
    FROM stockkit.vendor_alert_settings WHERE vendor_id = v_actor FOR UPDATE;
  UPDATE stockkit.vendor_alert_settings
    SET telegram_enabled = p_enabled, updated_at = now() WHERE vendor_id = v_actor;

  IF NOT p_enabled THEN
    UPDATE stockkit.stock_alerts SET status = 'skipped'
      WHERE vendor_id = v_actor AND status = 'pending';
  ELSIF NOT v_was_enabled THEN
    INSERT INTO stockkit.stock_alerts (vendor_id, product_id, level)
      SELECT p.vendor_id, p.id, stockkit.stock_alert_level(p.on_hand, p.low_stock_threshold)
      FROM stockkit.products p
      WHERE p.vendor_id = v_actor AND p.is_active AND NOT p.alerts_muted
        AND stockkit.stock_alert_level(p.on_hand, p.low_stock_threshold) IS NOT NULL
      ON CONFLICT (product_id) WHERE status = 'pending'
      DO UPDATE SET level = EXCLUDED.level, escalated = false;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.set_stock_alerts(boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION stockkit.set_stock_alerts(boolean) TO authenticated;

-- Whether a claim may take this row. A function so that the row lock in
-- claim_stock_alerts tests the same rule again on a row changed under it.
CREATE FUNCTION stockkit.stock_alert_is_due(p_alert stockkit.stock_alerts)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT CASE p_alert.status
    -- Abandoned by a sender that never reported back.
    WHEN 'sending' THEN p_alert.claimed_at < now() - interval '10 minutes'
    -- A retry waits, so one outage cannot use up every attempt in seconds.
    WHEN 'pending' THEN
      (p_alert.claimed_at IS NULL OR p_alert.claimed_at <= now() - interval '5 minutes')
      -- The same message is already on its way; wait to see whether it lands.
      AND (p_alert.escalated OR NOT EXISTS (
        SELECT 1 FROM stockkit.stock_alerts s
        JOIN stockkit.products p ON p.id = s.product_id
        WHERE s.product_id = p_alert.product_id AND s.id <> p_alert.id
          AND s.status = 'sending' AND s.claimed_at >= now() - interval '10 minutes'
          AND s.level = stockkit.stock_alert_level(p.on_hand, p.low_stock_threshold)
      ))
    ELSE false
  END;
$$;
REVOKE ALL ON FUNCTION stockkit.stock_alert_is_due(stockkit.stock_alerts)
  FROM PUBLIC, anon, authenticated, service_role;

-- One row per vendor with all of that vendor's due alerts, so p_limit can never
-- split a vendor across two messages and the API row cap cannot truncate a claim.
-- A vendor whose due rows were all skipped comes back with no items, so a caller
-- draining the queue can tell that from an empty queue.
CREATE FUNCTION stockkit.claim_stock_alerts(p_limit integer, p_vendor uuid DEFAULT NULL)
RETURNS TABLE (vendor uuid, items jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cooldown constant interval := '12 hours';
  v_max_attempts constant integer := 5;
  v_ids uuid[];
BEGIN
  WITH due_vendors AS (
    SELECT a.vendor_id FROM stockkit.stock_alerts a
    WHERE a.status IN ('pending', 'sending')
      AND (p_vendor IS NULL OR a.vendor_id = p_vendor)
      AND stockkit.stock_alert_is_due(a)
    GROUP BY a.vendor_id
    ORDER BY min(a.created_at)
    LIMIT greatest(coalesce(p_limit, 0), 0)
  ),
  locked AS (
    SELECT a.id FROM stockkit.stock_alerts a
    WHERE a.vendor_id IN (SELECT d.vendor_id FROM due_vendors d)
      AND a.status IN ('pending', 'sending')
      AND stockkit.stock_alert_is_due(a)
    FOR UPDATE SKIP LOCKED
  )
  SELECT array_agg(l.id) INTO v_ids FROM locked l;

  -- Every outcome is decided first and written by one UPDATE: see the lock order
  -- at the top. Products are only read, never locked.
  RETURN QUERY
    WITH state AS (
      SELECT a.id, a.product_id, a.attempts, a.escalated, p.name,
        -- Things may have changed since the row was written, above all for a retry.
        stockkit.stock_alert_level(p.on_hand, p.low_stock_threshold) AS current_level,
        NOT p.is_active OR p.alerts_muted OR NOT EXISTS (
          SELECT 1 FROM stockkit.vendor_alert_settings s
          WHERE s.vendor_id = a.vendor_id AND s.telegram_enabled
        ) AS switched_off,
        -- Only the newest row of a product is sent, so it is listed once.
        row_number() OVER (PARTITION BY a.product_id ORDER BY a.created_at DESC, a.id) > 1
          OR (a.status = 'sending' AND EXISTS (
            SELECT 1 FROM stockkit.stock_alerts n
            WHERE n.product_id = a.product_id AND n.status = 'pending'
              AND n.created_at > a.created_at
          )) AS replaced
      FROM stockkit.stock_alerts a
      JOIN stockkit.products p ON p.id = a.product_id
      WHERE a.id = ANY (v_ids)
    ),
    decided AS (
      SELECT t.id, t.name, t.current_level,
        CASE
          WHEN t.switched_off OR t.current_level IS NULL OR t.replaced THEN 'skipped'
          WHEN t.attempts >= v_max_attempts THEN 'failed'
          WHEN NOT (t.escalated AND t.current_level = 'out') AND EXISTS (
            SELECT 1 FROM stockkit.stock_alerts s
            WHERE s.product_id = t.product_id AND s.level = t.current_level
              AND s.status = 'sent' AND s.sent_at > now() - v_cooldown
          ) THEN 'skipped'
          ELSE 'sending'
        END AS next_status
      FROM state t
    ),
    written AS (
      UPDATE stockkit.stock_alerts a
        SET status = d.next_status,
          level = coalesce(d.current_level, a.level),
          attempts = a.attempts + (d.next_status = 'sending')::integer,
          claimed_at = CASE WHEN d.next_status = 'sending' THEN now() ELSE a.claimed_at END,
          last_error = CASE
            WHEN d.next_status = 'failed' THEN coalesce(a.last_error, 'attempts exhausted')
            ELSE a.last_error
          END
        FROM decided d
        WHERE a.id = d.id
        RETURNING a.id, a.vendor_id, a.level, a.status, d.name
    )
    SELECT w.vendor_id,
      coalesce(
        jsonb_agg(
          jsonb_build_object('id', w.id, 'level', w.level, 'name', w.name)
          ORDER BY w.level DESC, w.name, w.id
        ) FILTER (WHERE w.status = 'sending'),
        '[]'::jsonb
      )
    FROM written w
    GROUP BY w.vendor_id;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.claim_stock_alerts(integer, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION stockkit.claim_stock_alerts(integer, uuid) TO service_role;

-- p_status 'pending' is a retryable failure.
CREATE FUNCTION stockkit.finish_stock_alert(p_id uuid, p_status text, p_error text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('sent', 'skipped', 'pending') THEN
    RAISE EXCEPTION 'invalid alert status' USING ERRCODE = '22023';
  END IF;

  BEGIN
    UPDATE stockkit.stock_alerts a
      SET status = CASE
          WHEN p_status <> 'pending' THEN p_status
          -- Nothing to retry once the product has recovered. A plain read: a
          -- product lock here would reverse the lock order.
          WHEN (
            SELECT stockkit.stock_alert_level(p.on_hand, p.low_stock_threshold)
            FROM stockkit.products p WHERE p.id = a.product_id
          ) IS NULL THEN 'skipped'
          WHEN a.attempts >= 5 THEN 'failed'
          ELSE 'pending'
        END,
        sent_at = CASE WHEN p_status = 'sent' THEN now() ELSE sent_at END,
        last_error = left(p_error, 500)
      WHERE id = p_id AND status = 'sending';
  EXCEPTION WHEN unique_violation THEN
    -- A newer pending row exists for this product and its level is the true one.
    UPDATE stockkit.stock_alerts SET status = 'skipped', last_error = left(p_error, 500)
      WHERE id = p_id AND status = 'sending';
  END;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.finish_stock_alert(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION stockkit.finish_stock_alert(uuid, text, text) TO service_role;
