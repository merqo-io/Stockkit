-- 0031_low_stock_alerts.sql
-- Telegram low-stock alerts, off by default. The database only records what has
-- to be sent; the app claims those rows and calls merqo. It never makes HTTP
-- calls itself. Apply before deploying the code that calls the three functions.
--
-- Rollback: drop trigger products_queue_stock_alert, functions
-- stockkit.queue_stock_alert(), set_stock_alerts(boolean),
-- claim_stock_alerts(integer, uuid), finish_stock_alert(uuid, text, text) and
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
      INSERT INTO stockkit.stock_alerts (vendor_id, product_id, level)
        VALUES (NEW.vendor_id, NEW.id, v_new)
        ON CONFLICT (product_id) WHERE status = 'pending'
        DO UPDATE SET level = EXCLUDED.level;
    END IF;
  ELSE
    -- An unsent alert must not overstate a product that has partly recovered.
    UPDATE stockkit.stock_alerts SET level = v_new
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
      DO UPDATE SET level = EXCLUDED.level;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.set_stock_alerts(boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION stockkit.set_stock_alerts(boolean) TO authenticated;

-- One row per vendor with all of that vendor's due alerts, so p_limit can never
-- split a vendor across two messages and the API row cap cannot truncate a claim.
CREATE FUNCTION stockkit.claim_stock_alerts(p_limit integer, p_vendor uuid DEFAULT NULL)
RETURNS TABLE (vendor uuid, items jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_stale constant interval := '10 minutes';
  v_cooldown constant interval := '12 hours';
  v_max_attempts constant integer := 5;
  v_ids uuid[];
BEGIN
  WITH due_vendors AS (
    SELECT a.vendor_id FROM stockkit.stock_alerts a
    WHERE (a.status = 'pending'
        OR (a.status = 'sending' AND a.claimed_at < now() - v_stale))
      AND (p_vendor IS NULL OR a.vendor_id = p_vendor)
    GROUP BY a.vendor_id
    ORDER BY min(a.created_at)
    LIMIT greatest(coalesce(p_limit, 0), 0)
  ),
  locked AS (
    SELECT a.id FROM stockkit.stock_alerts a
    WHERE a.vendor_id IN (SELECT d.vendor_id FROM due_vendors d)
      AND (a.status = 'pending'
        OR (a.status = 'sending' AND a.claimed_at < now() - v_stale))
    FOR UPDATE SKIP LOCKED
  )
  SELECT array_agg(l.id) INTO v_ids FROM locked l;

  -- Things may have changed since the row was written, above all for a retry.
  UPDATE stockkit.stock_alerts a SET status = 'skipped'
    FROM stockkit.products p
    WHERE a.id = ANY (v_ids) AND p.id = a.product_id
      AND (NOT p.is_active OR p.alerts_muted
        OR stockkit.stock_alert_level(p.on_hand, p.low_stock_threshold) IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM stockkit.vendor_alert_settings s
          WHERE s.vendor_id = a.vendor_id AND s.telegram_enabled
        ));

  -- A newer pending row carries the truer level than an abandoned one.
  UPDATE stockkit.stock_alerts a SET status = 'skipped'
    WHERE a.id = ANY (v_ids) AND a.status = 'sending'
      AND EXISTS (
        SELECT 1 FROM stockkit.stock_alerts n
        WHERE n.product_id = a.product_id AND n.status = 'pending'
      );

  UPDATE stockkit.stock_alerts a
    SET status = 'failed', last_error = coalesce(a.last_error, 'attempts exhausted')
    WHERE a.id = ANY (v_ids) AND a.status IN ('pending', 'sending')
      AND a.attempts >= v_max_attempts;

  UPDATE stockkit.stock_alerts a
    SET level = stockkit.stock_alert_level(p.on_hand, p.low_stock_threshold)
    FROM stockkit.products p
    WHERE a.id = ANY (v_ids) AND p.id = a.product_id AND a.status IN ('pending', 'sending');

  UPDATE stockkit.stock_alerts a SET status = 'skipped'
    WHERE a.id = ANY (v_ids) AND a.status IN ('pending', 'sending')
      AND EXISTS (
        SELECT 1 FROM stockkit.stock_alerts s
        WHERE s.product_id = a.product_id AND s.level = a.level
          AND s.status = 'sent' AND s.sent_at > now() - v_cooldown
      );

  RETURN QUERY
    WITH claimed AS (
      UPDATE stockkit.stock_alerts a
        SET status = 'sending', attempts = a.attempts + 1, claimed_at = now()
        WHERE a.id = ANY (v_ids) AND a.status IN ('pending', 'sending')
          -- The same message is already on its way; wait to see whether it lands.
          AND NOT EXISTS (
            SELECT 1 FROM stockkit.stock_alerts s
            WHERE s.product_id = a.product_id AND s.level = a.level AND s.id <> a.id
              AND s.status = 'sending' AND s.claimed_at >= now() - v_stale
          )
        RETURNING a.id, a.vendor_id, a.product_id, a.level
    )
    SELECT c.vendor_id,
      jsonb_agg(
        jsonb_build_object('id', c.id, 'level', c.level, 'name', p.name)
        ORDER BY c.level DESC, p.name, c.id
      )
    FROM claimed c
    JOIN stockkit.products p ON p.id = c.product_id
    GROUP BY c.vendor_id;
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
    UPDATE stockkit.stock_alerts
      SET status = CASE WHEN p_status = 'pending' AND attempts >= 5 THEN 'failed' ELSE p_status END,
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
