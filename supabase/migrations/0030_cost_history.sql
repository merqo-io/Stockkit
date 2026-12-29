-- 0030_cost_history.sql
-- Cost history cannot be rebuilt after the fact, so product costs are recorded
-- over time and every new stock movement carries a cost. Additive: rows that
-- already exist in stock_movements keep their cost, including NULL.
--
-- Rollback: drop triggers products_record_created_cost and
-- products_record_changed_cost, function stockkit.record_product_cost_change()
-- and table stockkit.product_cost_changes, then re-run the two function
-- definitions in 0019. Dropping the table loses the history, and product costs
-- already averaged by restocks stay as they are.

CREATE TABLE stockkit.product_cost_changes (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id       uuid        NOT NULL REFERENCES stockkit.vendors (id) ON DELETE CASCADE,
  -- A product with movements is already undeletable through their RESTRICT;
  -- one without movements has no history worth blocking a delete for.
  product_id      uuid        NOT NULL REFERENCES stockkit.products (id) ON DELETE CASCADE,
  unit_cost_cents integer     NOT NULL CHECK (unit_cost_cents >= 0),
  source          text        NOT NULL CHECK (source IN ('baseline', 'created', 'edit', 'restock')),
  -- Wall-clock time, so several changes in one transaction keep their order.
  changed_at      timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX product_cost_changes_product_id_changed_at_idx
  ON stockkit.product_cost_changes (product_id, changed_at);
CREATE INDEX product_cost_changes_vendor_id_idx
  ON stockkit.product_cost_changes (vendor_id);

-- Append-only: only the definer trigger writes. Grants bind service_role too,
-- which RLS does not.
ALTER TABLE stockkit.product_cost_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stockkit.product_cost_changes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON stockkit.product_cost_changes TO authenticated, service_role;
CREATE POLICY "product_cost_changes_owner_select"
  ON stockkit.product_cost_changes FOR SELECT TO authenticated
  USING (vendor_id = (SELECT auth.uid()));

CREATE FUNCTION stockkit.record_product_cost_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_source text := 'created';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- record_stock_movement flags its own UPDATE through this setting.
    v_source := CASE
      WHEN current_setting('stockkit.cost_change_source', true) = 'restock' THEN 'restock'
      ELSE 'edit'
    END;
  END IF;
  INSERT INTO stockkit.product_cost_changes (vendor_id, product_id, unit_cost_cents, source)
    VALUES (NEW.vendor_id, NEW.id, NEW.unit_cost_cents, v_source);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.record_product_cost_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER products_record_created_cost
  AFTER INSERT ON stockkit.products
  FOR EACH ROW EXECUTE FUNCTION stockkit.record_product_cost_change();
CREATE TRIGGER products_record_changed_cost
  AFTER UPDATE ON stockkit.products
  FOR EACH ROW WHEN (OLD.unit_cost_cents IS DISTINCT FROM NEW.unit_cost_cents)
  EXECUTE FUNCTION stockkit.record_product_cost_change();

-- After the triggers, so no product can slip between the two; the guard skips
-- one that the triggers have already logged.
INSERT INTO stockkit.product_cost_changes (vendor_id, product_id, unit_cost_cents, source)
  SELECT p.vendor_id, p.id, p.unit_cost_cents, 'baseline'
  FROM stockkit.products p
  WHERE NOT EXISTS (
    SELECT 1 FROM stockkit.product_cost_changes c WHERE c.product_id = p.id
  );

CREATE OR REPLACE FUNCTION stockkit.record_stock_movement(
  p_product_id uuid,
  p_delta numeric,
  p_reason text,
  p_note text DEFAULT NULL,
  p_unit_cost_cents integer DEFAULT NULL
) RETURNS stockkit.products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_product stockkit.products;
  v_new_cost integer;
  v_movement_cost integer;
  v_new_on_hand numeric;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_delta IS NULL OR p_delta = 0 OR p_delta::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_reason IS NULL OR p_reason NOT IN ('restock', 'waste', 'adjustment')
     OR (p_reason = 'restock' AND p_delta < 0)
     OR (p_reason = 'waste' AND p_delta > 0)
     OR length(p_note) > 500
     OR p_unit_cost_cents < 0 OR p_unit_cost_cents > 1000000 THEN
    RAISE EXCEPTION 'invalid stock movement' USING ERRCODE = '22023';
  END IF;

  -- Definer rights bypass RLS, so ownership is explicit and the row is locked
  -- until both quantity and ledger changes have committed or rolled back.
  SELECT * INTO v_product FROM stockkit.products
    WHERE id = p_product_id AND vendor_id = v_actor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'product not found or not owned by caller' USING ERRCODE = '42501';
  END IF;
  IF v_product.on_hand + p_delta < 0 THEN
    RAISE EXCEPTION 'stock movement would take % below zero', v_product.name;
  END IF;

  v_new_cost := v_product.unit_cost_cents;
  v_movement_cost := v_product.unit_cost_cents;
  IF p_reason = 'restock' AND p_unit_cost_cents IS NOT NULL THEN
    v_movement_cost := p_unit_cost_cents;
    IF p_unit_cost_cents <> v_product.unit_cost_cents THEN
      v_new_on_hand := v_product.on_hand + p_delta;
      -- Weighted average, rounded half up. Integer division of the doubled
      -- terms is exact, whereas rounding a numeric quotient first can carry a
      -- value just below .5 upwards and disagree with the form preview.
      v_new_cost := div(
        2 * (v_product.on_hand * v_product.unit_cost_cents + p_delta * p_unit_cost_cents)
          + v_new_on_hand,
        2 * v_new_on_hand
      );
    END IF;
  END IF;

  PERFORM set_config('stockkit.cost_change_source', 'restock', true);
  UPDATE stockkit.products
    SET on_hand = on_hand + p_delta, unit_cost_cents = v_new_cost
    WHERE id = p_product_id AND vendor_id = v_actor RETURNING * INTO v_product;
  -- A later plain edit in the same transaction must be logged as an edit.
  PERFORM set_config('stockkit.cost_change_source', '', true);

  INSERT INTO stockkit.stock_movements (vendor_id, product_id, delta, reason, note, unit_cost_cents)
    VALUES (v_actor, p_product_id, p_delta, p_reason, p_note, v_movement_cost);
  RETURN v_product;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.record_stock_movement(uuid, numeric, text, text, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION stockkit.record_stock_movement(uuid, numeric, text, text, integer)
  TO authenticated;

CREATE OR REPLACE FUNCTION stockkit.record_initial_stock_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.on_hand::text IN ('NaN', 'Infinity', '-Infinity') THEN
    RAISE EXCEPTION 'invalid opening balance' USING ERRCODE = '22023';
  END IF;
  IF NEW.on_hand > 0 THEN
    INSERT INTO stockkit.stock_movements (vendor_id, product_id, delta, reason, unit_cost_cents)
      VALUES (NEW.vendor_id, NEW.id, NEW.on_hand, 'initial', NEW.unit_cost_cents);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION stockkit.record_initial_stock_movement() FROM PUBLIC, anon, authenticated;
